import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseWatchLink } from './watchLink.js';

test('opens shared YouTube and YouTube Music links using only their video IDs', () => {
  const video = { platform: 'youtube', videoId: 'abcdefghijk' };
  assert.deepEqual(parseWatchLink(' https://youtu.be/abcdefghijk?si=ignored '), video);
  assert.deepEqual(parseWatchLink('youtube.com/watch?v=abcdefghijk&t=15'), video);
  assert.deepEqual(parseWatchLink('https://www.youtube.com/shorts/abcdefghijk'), video);
  assert.deepEqual(parseWatchLink('https://music.youtube.com/watch?v=abcdefghijk'), {
    ...video, platform: 'youtube-music',
  });
  for (const input of [
    'https://www.youtube.com.example.net/watch?v=abcdefghijk',
    'https://user@www.youtube.com/watch?v=abcdefghijk',
    'https://www.youtube.com/watch?v=abc',
    'https://www.youtube.com/playlist?list=abc',
    'some text',
  ]) assert.equal(parseWatchLink(input), null);
});
