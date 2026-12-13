import assert from 'node:assert/strict';
import { test } from 'node:test';
import './device.js';
import './settings.js';

const { chooseTab } = globalThis.YTConnectDevice;
const { serverUrl, permission } = globalThis.YTConnectSettings;

test('multiple tabs prioritize playback, then most recent activity', () => {
  const tabs = new Map();
  const paused = { state: { playing: false }, activity: 2 };
  const playing = { state: { playing: true }, activity: 1 };
  const ad = { state: null, activity: 3, holding: true };
  assert.equal(chooseTab(tabs), undefined);
  tabs.set(1, paused).set(2, playing);
  assert.equal(chooseTab(tabs), playing);
  playing.state.playing = false;
  assert.equal(chooseTab(tabs), paused);
  tabs.set(3, ad);
  assert.equal(chooseTab(tabs), ad);
  tabs.delete(3);
  paused.state = null;
  assert.equal(chooseTab(tabs), playing);
});

test('optional permissions are scoped to the configured server host', () => {
  const url = serverUrl('192.168.1.23:3000');
  assert.equal(url.origin, 'http://192.168.1.23:3000');
  assert.equal(permission(url), 'http://192.168.1.23/*');
  for (const input of ['file:///tmp', 'https://example.com/remote', 'https://me@example.com', 'https://example.com/?code=3']) {
    assert.throws(() => serverUrl(input));
  }
});
