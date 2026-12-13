import assert from 'node:assert/strict';
import { test } from 'node:test';
import { configuredControllerOrigin, localControllerOrigin } from './phone-pairing.js';

test('uses the reachable Wi-Fi or explicitly advertised address for the QR link', () => {
  const interfaces = {
    lo: [{ family: 'IPv4', address: '127.0.0.1', internal: true }],
    docker0: [{ family: 'IPv4', address: '172.17.0.1' }],
    eth0: [{ family: 'IPv4', address: '192.168.1.10' }],
    wlp2s0: [{ family: 'IPv4', address: '192.168.1.23' }],
  };
  assert.equal(localControllerOrigin('0.0.0.0', 3000, interfaces), 'http://192.168.1.23:3000');
  assert.equal(localControllerOrigin('0.0.0.0', 5173, interfaces), 'http://192.168.1.23:5173');
  assert.equal(localControllerOrigin('192.168.1.10', 3000, interfaces), 'http://192.168.1.10:3000');
  assert.equal(localControllerOrigin('127.0.0.1', 3000, interfaces), '');
  assert.equal(configuredControllerOrigin('http://100.64.0.10:3000/'), 'http://100.64.0.10:3000');
  assert.throws(() => configuredControllerOrigin('https://user@example.com/page'));
});
