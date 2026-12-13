import { randomInt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { openPairings, pairingRoles } from './pairings.js';
import { configuredControllerOrigin, localControllerOrigin, printPhoneQr } from './phone-pairing.js';
import { parseCommand, parsePlayback, parseSearch, parseSearchResults, platformName } from './protocol.js';

const fail = (code, error) => ({ ok: false, code, error });
const ok = { ok: true };

function rateLimit(max, windowMs) {
  let count = 0;
  let started = Date.now();
  return () => {
    if (Date.now() - started >= windowMs) {
      count = 0;
      started = Date.now();
    }
    return ++count <= max;
  };
}

function requestLimiter(max, windowMs) {
  const limits = new Map();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of limits) if (now >= entry.until) limits.delete(key);
  }, windowMs);
  cleanup.unref();

  return {
    check(key) {
      const now = Date.now();
      let entry = limits.get(key);
      if (!entry || now >= entry.until) {
        entry = { count: 0, until: now + windowMs };
        limits.set(key, entry);
      }
      return ++entry.count <= max;
    },
    close: () => clearInterval(cleanup),
  };
}

function trustedOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return true;
  try {
    const url = new URL(origin);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === origin && url.host === request.headers.host;
  } catch {
    return false;
  }
}

export function createConnectServer({
  pairingTtlMs = 300_000, pairingDirectory, onCode = () => {}, resetGraceMs = 20_000,
} = {}) {
  const sessions = openPairings(pairingDirectory);
  const app = express();
  app.disable('x-powered-by');
  const server = createServer(app);
  const pairingLimit = requestLimiter(12, 60_000);
  const connectionLimit = requestLimiter(60, 60_000);
  const io = new Server(server, {
    transports: ['websocket'],
    maxHttpBufferSize: 16_384,
    pingInterval: 15_000,
    pingTimeout: 12_000,
    serveClient: false,
    allowRequest: (request, accept) => {
      accept(null, trustedOrigin(request) && connectionLimit.check(request.socket.remoteAddress));
    },
  });

  const pairing = new Map();
  const devices = new Map();

  function renewCode(role) {
    const active = new Set([...pairing.values()].map(({ code }) => code));
    let code = String(randomInt(100_000, 1_000_000));
    while (active.has(code)) code = String(randomInt(100_000, 1_000_000));
    const entry = { code, expires: Date.now() + pairingTtlMs };
    pairing.set(role, entry);
    onCode(role, entry.code, entry.expires);
  }

  function renewCodes() {
    for (const role of pairingRoles) renewCode(role);
  }

  app.get('/health', (_request, response) => response.json({ status: 'ok' }));
  app.post('/api/pair', (request, response, next) => {
    response.set('Cache-Control', 'no-store');
    if (!trustedOrigin(request)) return response.status(403).json(fail('ORIGIN', 'Open YT Connect from its own address.'));
    if (!pairingLimit.check(request.ip)) {
      return response.status(429).json(fail('RATE_LIMIT', 'Too many attempts. Try again in a minute.'));
    }
    if (!request.is('application/json')) {
      return response.status(415).json(fail('INVALID_INPUT', 'Send a JSON pairing request.'));
    }
    next();
  }, express.json({ limit: '2kb' }), (request, response) => {
    const { code, role } = request.body ?? {};
    if (!pairingRoles.includes(role) || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      return response.status(400).json(fail('INVALID_INPUT', 'Enter a six-digit pairing code.'));
    }
    const entry = pairing.get(role);
    if (!entry || Date.now() >= entry.expires || !timingSafeEqual(Buffer.from(code), Buffer.from(entry.code))) {
      const hint = role === 'controller' ? 'Scan a fresh QR code from the server terminal.' : 'Check the server terminal.';
      return response.status(403).json(fail('PAIRING_CODE', 'This code is invalid, expired or already used. ' + hint));
    }
    let token;
    try {
      token = sessions.issue(role);
    } catch (error) {
      console.error('Could not save a pairing:', error.message);
      return response.status(503).json(fail('PAIRING_STORAGE', 'The server could not save this pairing. Try the same code again after checking the server terminal.'));
    }
    if (!token) return response.status(503).json(fail('SESSION_LIMIT', 'The local server has reached its session limit.'));
    renewCode(role);
    response.json({ ...ok, token });
  });

  const dist = fileURLToPath(new URL('../client/dist/', import.meta.url));
  app.use((_request, response, next) => {
    response.set('X-Content-Type-Options', 'nosniff');
    response.set('Referrer-Policy', 'no-referrer');
    response.set('Content-Security-Policy', [
      "default-src 'self'", "connect-src 'self' ws: wss:", "img-src 'self' https: data:",
      "style-src 'self' 'unsafe-inline'", "base-uri 'none'", "frame-ancestors 'none'",
    ].join('; '));
    next();
  });
  app.use(express.static(dist));
  app.use((_request, response) => response.status(404).type('text').send('Page not found. Run npm run build to serve the controller.'));
  app.use((error, _request, response, _next) => {
    response.status(error.status === 413 ? 413 : 400).json(fail('INVALID_INPUT', 'The request body is invalid or too large.'));
  });

  io.use((socket, next) => {
    const session = sessions.authenticate(socket.handshake.auth?.token);
    if (!session) {
      const error = new Error('Pair with this server to continue.');
      error.data = { code: 'UNAUTHORIZED' };
      return next(error);
    }
    socket.data.session = session;
    next();
  });

  function publicDevice({ id, name, platform, socket }) {
    return { id, name, platform, online: Boolean(socket) };
  }

  const deviceList = () => [...devices.values()].map(publicDevice);
  const broadcastList = () => io.to('controllers').emit('device:list', deviceList());
  function publishState(socket, device) {
    socket.emit('playback:state', { deviceId: device.id, state: device.state });
  }

  io.on('connection', (socket) => {
    const { id, role } = socket.data.session;
    const allowCommand = rateLimit(30, 10_000);
    const allowSearch = rateLimit(8, 30_000);
    const allowState = rateLimit(150, 10_000);
    const allowOther = rateLimit(30, 10_000);
    const pending = new Set();

    if (role === 'controller') {
      socket.join('controllers');
      socket.emit('device:list', deviceList());
      for (const device of devices.values()) publishState(socket, device);
    }

    function registered() {
      const device = devices.get(id);
      return role === 'device' && device?.socket === socket ? device : null;
    }

    function markOffline() {
      const device = registered();
      if (!device) return;
      device.socket = null;
      device.state = null;
      broadcastList();
      publishState(io.to('controllers'), device);
    }

    socket.on('device:register', (payload, reply) => {
      if (typeof reply !== 'function') return;
      if (role !== 'device') return reply(fail('FORBIDDEN', 'This session belongs to a controller.'));
      if (!allowOther()) return reply(fail('RATE_LIMIT', 'Too many device requests.'));
      const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
      if (!name || name.length > 60) return reply(fail('INVALID_INPUT', 'Enter a device name of up to 60 characters.'));
      const existing = devices.get(id);
      const device = {
        id, name, socket, platform: existing?.platform ?? null, state: existing?.state ?? null,
        searchVersion: payload.searchVersion === 2 ? 2 : 0,
      };
      devices.set(id, device);
      if (existing?.socket !== socket) existing?.socket?.disconnect(true);
      reply({ ...ok, deviceId: id });
      broadcastList();
    });

    socket.on('device:heartbeat', (reply) => {
      if (typeof reply !== 'function') return;
      if (!allowOther()) return reply(fail('RATE_LIMIT', 'Too many device requests.'));
      reply(registered() ? ok : fail('UNREGISTERED', 'Register this device first.'));
    });

    socket.on('device:disconnect', (reply) => {
      markOffline();
      if (typeof reply === 'function') reply(ok);
    });
    socket.on('disconnect', markOffline);

    socket.on('playback:state', (payload) => {
      const device = registered();
      if (!device || !allowState()) return;
      const state = parsePlayback(payload?.state);
      if (state === undefined) return;
      const platform = state?.platform ?? platformName(payload.platform);
      const platformChanged = device.platform !== platform;
      const shouldPublish = device.state !== null || state !== null;
      device.platform = platform;
      device.state = state;
      if (platformChanged) broadcastList();
      if (shouldPublish) publishState(io.to('controllers'), device);
    });

    socket.on('playback:command', async (payload, reply) => {
      if (typeof reply !== 'function') return;
      const send = (result) => {
        const requestId = typeof payload?.requestId === 'string' ? payload.requestId.slice(0, 36) : null;
        const message = { ...result, requestId };
        reply(message);
        socket.emit(result.ok ? 'playback:ack' : 'playback:error', message);
      };

      if (role !== 'controller') return send(fail('FORBIDDEN', 'Use a controller session to send commands.'));
      if (!allowCommand()) return send(fail('RATE_LIMIT', 'Too many commands. Try again shortly.'));
      const command = parseCommand(payload);
      if (!command) return send(fail('INVALID_COMMAND', 'This playback command is invalid.'));
      if (pending.has(command.requestId)) return send(fail('DUPLICATE', 'This command is already in progress.'));
      const device = devices.get(command.deviceId);
      if (!device?.socket) return send(fail('OFFLINE', 'This device is offline.'));
      if (!device.state?.capabilities.includes(command.command)) {
        return send(fail('UNSUPPORTED', 'This control is unavailable for the current media.'));
      }
      if (command.command === 'SEEK' && !(command.value <= device.state.duration)) {
        return send(fail('INVALID_POSITION', 'This position is outside the current media.'));
      }

      pending.add(command.requestId);
      try {
        const result = await device.socket.timeout(4500).emitWithAck('playback:command', command);
        send(result?.ok === true ? ok : fail('DEVICE_ERROR',
          typeof result?.error === 'string' ? result.error.slice(0, 200) : 'The device could not perform this command.'));
      } catch {
        send(fail('TIMEOUT', 'The device did not respond. Check its connection.'));
      } finally {
        pending.delete(command.requestId);
      }
    });

    function routeSearch(event, opening) {
      socket.on(event, async (payload, reply) => {
        if (typeof reply !== 'function') return;
        if (role !== 'controller') return reply(fail('FORBIDDEN', 'Use a controller session to search.'));
        if (!allowSearch()) return reply(fail('RATE_LIMIT', 'Too many search requests. Try again shortly.'));
        const request = parseSearch(payload, opening);
        if (!request) return reply(fail('INVALID_SEARCH', 'Enter a search or choose a valid result.'));
        const device = devices.get(request.deviceId);
        if (!device?.socket) return reply(fail('OFFLINE', 'This device is offline.'));
        if (!device.searchVersion) {
          return reply(fail('UPDATE_EXTENSION', 'Reload YT Connect in chrome://extensions on the desktop to use Search.'));
        }
        try {
          const result = await device.socket.timeout(opening ? 4500 : 18_000).emitWithAck(event, request);
          if (result?.ok !== true) {
            const error = typeof result?.error === 'string' ? result.error.slice(0, 200) : 'The desktop could not complete the request.';
            return reply(fail('DEVICE_ERROR', error));
          }
          if (opening) return reply(ok);
          const results = parseSearchResults(result.results);
          return reply(results ? { ...ok, results } : fail('DEVICE_ERROR', 'The desktop returned invalid search results.'));
        } catch {
          return reply(fail('TIMEOUT', 'The desktop did not respond. Check its connection and extension version.'));
        }
      });
    }

    routeSearch('search:query', false);
    routeSearch('search:open', true);

    // Give a newly connected device time to register before closing an idle socket.
    if (role === 'device') {
      const timer = setTimeout(() => {
        if (!registered()) socket.disconnect(true);
      }, resetGraceMs);
      timer.unref();
      socket.once('disconnect', () => clearTimeout(timer));
    }
  });

  server.once('close', () => {
    pairingLimit.close();
    connectionLimit.close();
  });
  renewCodes();
  return { server, io, renewCodes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try {
    loadEnvFile(fileURLToPath(new URL('./.env', import.meta.url)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  const ttl = Number(process.env.PAIRING_TTL_SECONDS || 300);
  if (!Number.isInteger(ttl) || ttl < 30 || ttl > 900) {
    throw new Error('PAIRING_TTL_SECONDS must be an integer between 30 and 900.');
  }

  const configuredOrigin = configuredControllerOrigin(process.env.CONTROLLER_URL);
  const startupCodes = new Map();
  let phoneOrigin;

  function showCode(role, code) {
    const label = role === 'device' ? 'Chrome extension' : 'Web controller';
    if (role === 'controller' && phoneOrigin) printPhoneQr(phoneOrigin, code, ttl);
    console.log(`${label} pairing code: ${code} (one use, ${ttl}s)`);
  }

  const { server, renewCodes } = createConnectServer({
    pairingTtlMs: ttl * 1000,
    pairingDirectory: process.env.PAIRING_DIRECTORY || fileURLToPath(new URL('./.data/pairings/', import.meta.url)),
    onCode(role, code) {
      if (phoneOrigin === undefined) startupCodes.set(role, code);
      else showCode(role, code);
    },
  });

  server.listen(port, host, () => {
    const boundPort = server.address().port;
    const controllerPort = process.argv.includes('--vite') ? 5173 : boundPort;
    phoneOrigin = configuredOrigin || localControllerOrigin(host, controllerPort);
    console.log(`YT Connect is listening on ${host}:${boundPort}`);
    if (!phoneOrigin) console.log('Set CONTROLLER_URL to a phone-accessible address to print a phone QR code.');
    for (const [role, code] of startupCodes) showCode(role, code);
    startupCodes.clear();
    console.log('Type p and press Enter to generate a fresh QR code and extension pairing code.');
  });

  if (process.stdin.isTTY || !process.stdin.isPaused()) {
    const terminal = createInterface({ input: process.stdin });
    terminal.on('line', (line) => {
      if (line.trim().toLowerCase() === 'p') renewCodes();
    });
  }
}
