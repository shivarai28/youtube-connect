import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { createConnectServer } from './index.js';

test('both paired browsers reconnect with the same device ID after a server restart', async (t) => {
  const pairingDirectory = await mkdtemp(join(tmpdir(), 'yt-connect-pairings-'));
  const sockets = [];
  let running;
  t.after(async () => {
    for (const socket of sockets) socket.disconnect();
    await running?.io.close();
    await rm(pairingDirectory, { recursive: true, force: true });
  });

  const codes = new Map();
  async function start(port) {
    running = createConnectServer({ pairingDirectory, onCode: (role, code) => codes.set(role, code) });
    const ready = once(running.server, 'listening');
    running.server.listen(port, '127.0.0.1');
    await ready;
    return running.server.address().port;
  }

  const port = await start(0);
  const origin = 'http://127.0.0.1:' + port;
  async function pair(role) {
    const response = await fetch(origin + '/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: codes.get(role), role }),
    });
    assert.equal(response.status, 200);
    const { token } = await response.json();
    const digest = createHash('sha256').update(token).digest('hex');
    const record = join(pairingDirectory, digest + '.json');
    const document = await readFile(record, 'utf8');
    assert.equal(document.includes(token), false);
    assert.equal(JSON.parse(document).role, role);
    assert.equal((await stat(record)).mode & 0o777, 0o600);
    return token;
  }

  function socket(token) {
    const instance = connect(origin, {
      auth: { token }, transports: ['websocket'], autoConnect: false,
      reconnectionDelay: 100, reconnectionDelayMax: 100, timeout: 1000,
    });
    sockets.push(instance);
    return instance;
  }

  const controller = socket(await pair('controller'));
  const device = socket(await pair('device'));
  const signal = AbortSignal.timeout(8000);
  const initial = [once(controller, 'connect', { signal }), once(device, 'connect', { signal })];
  controller.connect();
  device.connect();
  await Promise.all(initial);
  const registration = { name: 'Music laptop', searchVersion: 2 };
  const { deviceId } = await device.timeout(1500).emitWithAck('device:register', registration);

  const disconnected = [once(controller, 'disconnect', { signal }), once(device, 'disconnect', { signal })];
  const restored = [once(controller, 'connect', { signal }), once(device, 'connect', { signal })];
  await running.io.close();
  await Promise.all(disconnected);
  await start(port);
  await Promise.all(restored);

  const list = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The saved device did not come online.')), 2000);
    controller.on('device:list', (devices) => {
      if (!devices.some(({ id, online }) => id === deviceId && online)) return;
      clearTimeout(timer);
      resolve(devices);
    });
  });
  assert.equal((await device.timeout(1500).emitWithAck('device:register', registration)).deviceId, deviceId);
  assert.deepEqual(await list, [{ id: deviceId, name: 'Music laptop', platform: null, online: true }]);

  const unknown = socket('f'.repeat(64));
  const denied = once(unknown, 'connect_error', { signal });
  unknown.connect();
  assert.equal((await denied)[0].data.code, 'UNAUTHORIZED');
});
