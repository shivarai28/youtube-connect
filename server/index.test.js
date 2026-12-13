import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { io as client } from 'socket.io-client';
import { createConnectServer } from './index.js';

function waitFor(socket, event, match) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error('Timed out waiting for ' + event));
    }, 2500);
    function handler(payload) {
      if (!match(payload)) return;
      clearTimeout(timeout);
      socket.off(event, handler);
      resolve(payload);
    }
    socket.on(event, handler);
  });
}

test('pairing, authorized routing, device lists and reconnection', async (t) => {
  const codes = new Map();
  const { server, io, renewCodes } = createConnectServer({ onCode: (role, code) => codes.set(role, code) });
  const clients = [];
  t.after(async () => {
    for (const socket of clients) socket.disconnect();
    await io.close();
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  function socket(token) {
    const instance = client(url, {
      auth: { token }, transports: ['websocket'], autoConnect: false,
      reconnectionDelay: 50, reconnectionDelayMax: 100, timeout: 1000,
    });
    clients.push(instance);
    return instance;
  }
  const emit = (ws, event, ...args) => ws.timeout(1500).emitWithAck(event, ...args);
  const pair = (role, code, headers) => fetch(url + '/api/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ role, code }),
  });

  assert.deepEqual(await (await fetch(url + '/health')).json(), { status: 'ok' });
  const stranger = socket();
  const rejected = once(stranger, 'connect_error');
  stranger.connect();
  assert.equal((await rejected)[0].data.code, 'UNAUTHORIZED');

  const old = codes.get('controller');
  renewCodes();
  assert.notEqual(codes.get('controller'), old);
  assert.equal((await pair('controller', old)).status, 403);
  assert.equal((await pair('controller', codes.get('device'))).status, 403);
  assert.equal((await pair('controller', codes.get('controller'), { Origin: 'https://example.net' })).status, 403);

  const oneUse = codes.get('device');
  const deviceCredential = await (await pair('device', oneUse)).json();
  assert.equal((await pair('device', oneUse)).status, 403);
  const secondCredential = await (await pair('device', codes.get('device'))).json();
  const controllerCredential = await (await pair('controller', codes.get('controller'))).json();

  const controller = socket(controllerCredential.token);
  const firstList = waitFor(controller, 'device:list', () => true);
  controller.connect();
  assert.deepEqual(await firstList, []);

  const device = socket(deviceCredential.token);
  const second = socket(secondCredential.token);
  device.connect();
  second.connect();
  await Promise.all([once(device, 'connect'), once(second, 'connect')]);
  assert.equal((await emit(controller, 'device:register', { name: 'Pretender' })).code, 'FORBIDDEN');
  const { deviceId } = await emit(device, 'device:register', { name: 'Laptop' });
  const twoDevices = waitFor(controller, 'device:list', (list) => list.length === 2);
  const secondDevice = await emit(second, 'device:register', { name: 'Desktop', searchVersion: 2 });
  assert.notEqual(secondDevice.deviceId, deviceId);
  assert.deepEqual((await twoDevices).map(({ name, online }) => [name, online]), [['Laptop', true], ['Desktop', true]]);
  assert.equal((await emit(device, 'device:heartbeat')).ok, true);

  const query = { deviceId: secondDevice.deviceId, platform: 'youtube-music', query: '  test song ' };
  assert.equal((await emit(device, 'search:query', query)).code, 'FORBIDDEN');
  assert.equal((await emit(controller, 'search:query', { ...query, deviceId })).code, 'UPDATE_EXTENSION');
  assert.equal((await emit(controller, 'search:query', { ...query, platform: 'example.com' })).code, 'INVALID_SEARCH');
  assert.equal((await emit(controller, 'search:query', { ...query, query: ' '.repeat(5) })).code, 'INVALID_SEARCH');
  second.once('search:query', (request, reply) => {
    assert.deepEqual(request, { ...query, query: 'test song' });
    reply({
      ok: true,
      results: [
        { videoId: 'abcdefghijk', title: ' Test song ', artist: ' Test artist ', url: 'https://example.com' },
        { videoId: 'abcdefghijk', title: 'Duplicate' },
        { videoId: 'https://example.com', title: 'Invalid' },
      ],
    });
  });
  assert.deepEqual((await emit(controller, 'search:query', query)).results, [
    { videoId: 'abcdefghijk', title: 'Test song', artist: 'Test artist' },
  ]);

  const open = { deviceId: secondDevice.deviceId, platform: 'youtube-music', videoId: 'abcdefghijk' };
  assert.equal((await emit(controller, 'search:open', { ...open, videoId: 'https://example.com' })).code, 'INVALID_SEARCH');
  second.once('search:open', (request, reply) => {
    assert.deepEqual(request, open);
    reply({ ok: true });
  });
  assert.deepEqual(await emit(controller, 'search:open', open), { ok: true });

  const playback = {
    title: 'Example video', artist: 'Example channel', platform: 'youtube',
    thumbnail: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg', videoId: 'abcdefghijk',
    position: 12, duration: 90, playing: true, buffering: false, playbackRate: 1,
    volume: 0.5, muted: false, capabilities: ['PAUSE', 'SEEK', 'SET_VOLUME'],
  };
  const manual = waitFor(controller, 'playback:state', ({ state }) => state?.playing);
  device.emit('playback:state', { state: playback });
  assert.deepEqual((await manual).state, playback);

  const message = (command, value) => ({ requestId: randomUUID(), deviceId, command, value });
  assert.equal((await emit(device, 'playback:command', message('PAUSE'))).code, 'FORBIDDEN');
  const bad = message('SET_VOLUME', 2);
  const errorEvent = waitFor(controller, 'playback:error', ({ requestId }) => requestId === bad.requestId);
  assert.equal((await emit(controller, 'playback:command', bad)).code, 'INVALID_COMMAND');
  assert.equal((await errorEvent).code, 'INVALID_COMMAND');
  assert.equal((await emit(controller, 'playback:command', message('NEXT'))).code, 'UNSUPPORTED');
  assert.equal((await emit(controller, 'playback:command', message('SEEK', 112))).code, 'INVALID_POSITION');

  device.once('playback:command', ({ command }, reply) => {
    assert.equal(command, 'PAUSE');
    device.emit('playback:state', { state: { ...playback, playing: false } });
    reply({ ok: true });
  });
  const pause = message('PAUSE');
  const actual = waitFor(controller, 'playback:state', ({ state }) => state?.playing === false);
  const ackEvent = waitFor(controller, 'playback:ack', ({ requestId }) => requestId === pause.requestId);
  assert.equal((await emit(controller, 'playback:command', pause)).ok, true);
  assert.equal((await actual).state.playing, false);
  assert.equal((await ackEvent).ok, true);

  const offline = waitFor(controller, 'device:list', (list) => list.some((item) => item.id === deviceId && !item.online));
  device.disconnect();
  await offline;
  assert.equal((await emit(controller, 'search:query', { ...query, deviceId })).code, 'OFFLINE');
  assert.equal((await emit(controller, 'playback:command', message('PAUSE'))).code, 'OFFLINE');

  const online = waitFor(controller, 'device:list', (list) => list.some((item) => item.id === deviceId && item.online));
  device.connect();
  await once(device, 'connect');
  assert.equal((await emit(device, 'device:register', { name: 'Laptop' })).deviceId, deviceId);
  await online;

  const refreshed = waitFor(controller, 'device:list', (list) => list.length === 2);
  controller.io.engine.close();
  assert.equal((await refreshed).length, 2);
});
