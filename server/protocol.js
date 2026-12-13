const commands = new Set([
  'PLAY', 'PAUSE', 'TOGGLE_PLAYBACK', 'NEXT', 'PREVIOUS', 'SEEK', 'SET_VOLUME', 'MUTE', 'UNMUTE',
]);

export const platformName = (value) => ['youtube', 'youtube-music'].includes(value) ? value : null;
const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value);
const inRange = (value, maximum) => Number.isFinite(value) && value >= 0 && value <= maximum;
const idPattern = /^[a-f0-9-]{36}$/i;
const validVideoId = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{11}$/.test(value);
const maxTime = 60 * 60 * 24 * 365;
const imageHosts = ['i.ytimg.com', 'i9.ytimg.com', 'img.youtube.com', 'yt3.ggpht.com', 'yt3.googleusercontent.com', 'lh3.googleusercontent.com'];
const text = (value, length) => typeof value === 'string' ? value.trim().slice(0, length) : '';

function validThumbnail(value) {
  try {
    const url = new URL(text(value, 2048));
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && imageHosts.includes(url.hostname)) {
      return url.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function parsePlayback(value) {
  if (value === null) return null;
  if (!isObject(value) || !platformName(value.platform) || !inRange(value.position, maxTime) ||
    (value.duration !== null && !inRange(value.duration, maxTime)) || !inRange(value.volume, 1) ||
    typeof value.playing !== 'boolean' || typeof value.muted !== 'boolean') return undefined;

  return {
    platform: value.platform,
    title: text(value.title, 300),
    artist: text(value.artist, 200),
    thumbnail: validThumbnail(value.thumbnail),
    videoId: validVideoId(value.videoId) ? value.videoId : null,
    position: value.duration === null ? value.position : Math.min(value.position, value.duration),
    duration: value.duration,
    playing: value.playing,
    buffering: value.buffering === true,
    playbackRate: inRange(value.playbackRate, 16) && value.playbackRate > 0 ? value.playbackRate : 1,
    volume: value.volume,
    muted: value.muted,
    capabilities: Array.isArray(value.capabilities)
      ? [...new Set(value.capabilities.filter((command) => commands.has(command)))]
      : [],
  };
}

export function parseCommand(payload) {
  if (!isObject(payload) || typeof payload.requestId !== 'string' || !idPattern.test(payload.requestId) ||
    typeof payload.deviceId !== 'string' || !idPattern.test(payload.deviceId) || !commands.has(payload.command)) {
    return null;
  }
  const { requestId, deviceId, command, value } = payload;
  if (command === 'SEEK' && !inRange(value, maxTime)) return null;
  if (command === 'SET_VOLUME' && !inRange(value, 1)) return null;
  if (command !== 'SEEK' && command !== 'SET_VOLUME' && value !== undefined) return null;
  return { requestId, deviceId, command, value };
}

export function parseSearch(payload, opening) {
  if (!isObject(payload) || typeof payload.deviceId !== 'string' || !idPattern.test(payload.deviceId) ||
    !platformName(payload.platform)) return null;
  const { deviceId, platform, videoId } = payload;
  if (opening) return validVideoId(videoId) ? { deviceId, platform, videoId } : null;
  const query = typeof payload.query === 'string' ? payload.query.trim() : '';
  return query && query.length <= 120 ? { deviceId, platform, query } : null;
}

export function parseSearchResults(input) {
  if (!Array.isArray(input)) return null;
  const results = new Map();
  for (const item of input.slice(0, 8)) {
    if (!validVideoId(item?.videoId) || results.has(item.videoId)) continue;
    const title = text(item.title, 220);
    if (!title) continue;
    results.set(item.videoId, { videoId: item.videoId, title, artist: text(item.artist, 120) });
  }
  return [...results.values()];
}
