import assert from 'node:assert/strict';
import { test } from 'node:test';
import { takePairingCode } from './connect.js';

test('reads a scanned one-time code and strips it from the browser URL', () => {
  const replacements = [];
  const browser = {
    location: { hash: '#pair=123456', pathname: '/', search: '?view=mobile' },
    history: { state: { view: 'mobile' }, replaceState: (...args) => replacements.push(args) },
  };
  assert.equal(takePairingCode(browser), '123456');
  assert.deepEqual(replacements, [[{ view: 'mobile' }, '', '/?view=mobile']]);

  browser.location.hash = '#pair=invalid';
  assert.equal(takePairingCode(browser), '');
  assert.equal(replacements.length, 2);

  browser.location.hash = '#devices';
  assert.equal(takePairingCode(browser), '');
  assert.equal(replacements.length, 2);
});
