const mainHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);
const alternatePaths = new Set(['shorts', 'live']);

export function parseWatchLink(value) {
  try {
    const input = value.trim();
    const withScheme = /^(?:(?:www\.|m\.|music\.)?youtube\.com|youtu\.be)\//i.test(input)
      ? 'https://' + input : input;
    const url = new URL(withScheme);
    const music = url.hostname === 'music.youtube.com';
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port ||
      (!music && !mainHosts.has(url.hostname))) return null;
    const [, path, pathId] = url.pathname.split('/');
    const videoId = url.hostname === 'youtu.be' ? path :
      url.pathname === '/watch' ? url.searchParams.get('v') :
        !music && alternatePaths.has(path) ? pathId : null;
    return typeof videoId === 'string' && /^[A-Za-z0-9_-]{11}$/.test(videoId)
      ? { videoId, platform: music ? 'youtube-music' : 'youtube' } : null;
  } catch {
    return null;
  }
}
