(() => {
  const music = location.hostname === 'music.youtube.com' && location.pathname === '/search';
  const videos = location.hostname === 'www.youtube.com' && location.pathname === '/results';
  if (!music && !videos) return null;

  if (/browser is deprecated|browser.{0,30}not supported/i.test(document.title)) {
    return { error: 'This site says desktop Chrome is unsupported. Update Chrome or open a copied YouTube link.' };
  }
  if (document.querySelector('#captcha-form, form[action*="/sorry/"], form[action*="consent.youtube.com"]')) {
    return { error: 'The site needs you to complete a browser check. Open it in desktop Chrome, then try again.' };
  }

  const nodes = music
    ? 'ytmusic-responsive-list-item-renderer, ytmusic-card-shelf-renderer, ytmusic-two-row-item-renderer'
    : 'ytd-search ytd-video-renderer, ytd-search yt-lockup-view-model';
  const result = new Map();

  function displayText(value) {
    if (typeof value === 'string') return value;
    return value?.simpleText || value?.content ||
      (Array.isArray(value?.runs) ? value.runs.map((run) => run?.text).join('') : '');
  }

  function videoFromLink(href) {
    if (!href) return '';
    try {
      const url = new URL(href, location.origin);
      return url.origin === location.origin && url.pathname === '/watch' ? url.searchParams.get('v') : '';
    } catch {
      return '';
    }
  }

  function readText(element, fallback) {
    return (element?.textContent?.trim() || element?.getAttribute('title') || fallback || '').trim();
  }

  function add(videoId, title, artist = '') {
    if (typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(videoId) || result.has(videoId) ||
      typeof title !== 'string' || !title.trim()) return;
    result.set(videoId, {
      videoId, title: title.trim().slice(0, 220),
      artist: typeof artist === 'string' ? artist.trim().split(/\s*[•·]\s*/)[0].slice(0, 120) : '',
    });
  }

  function musicItem(data) {
    const columns = data?.flexColumns?.map?.((column) => column.musicResponsiveListItemFlexColumnRenderer?.text);
    const title = columns?.[0] ?? data?.title;
    const runs = Array.isArray(title?.runs) ? title.runs : [];
    const endpoint = runs.find((run) => run?.navigationEndpoint?.watchEndpoint)?.navigationEndpoint.watchEndpoint;
    return {
      videoId: endpoint?.videoId || data?.playlistItemData?.videoId ||
        data?.navigationEndpoint?.watchEndpoint?.videoId || data?.onTap?.watchEndpoint?.videoId,
      title: displayText(title),
      artist: displayText(columns?.[1] ?? data?.subtitle),
    };
  }

  function readInitialResults() {
    const contents = window.ytInitialData?.contents;
    const search = contents?.twoColumnSearchResultsRenderer?.primaryContents;
    const musicTabs = contents?.tabbedSearchResultsRenderer?.tabs ??
      contents?.singleColumnSearchResultsRenderer?.tabs;
    const sectionLists = music
      ? (Array.isArray(musicTabs) ? musicTabs.map((tab) => tab.tabRenderer?.content?.sectionListRenderer) : [])
      : [search?.sectionListRenderer];
    for (const sections of sectionLists) {
      for (const section of sections?.contents ?? []) {
        const items = section.itemSectionRenderer?.contents ?? section.musicShelfRenderer?.contents ?? [section];
        for (const item of items) {
          const video = item.videoRenderer;
          if (video) add(video.videoId, displayText(video.title), displayText(video.ownerText ?? video.longBylineText));
          const song = item.musicResponsiveListItemRenderer ?? item.musicCardShelfRenderer;
          if (song) {
            const { videoId, title, artist } = musicItem(song);
            add(videoId, title, artist);
          }
          const lockup = item.lockupViewModel;
          if (lockup?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
            add(lockup.contentId, displayText(lockup.metadata?.lockupMetadataViewModel?.title));
          }
          if (result.size >= 8) return;
        }
      }
    }
  }

  readInitialResults();
  if (result.size >= 8) return [...result.values()];

  for (const row of document.querySelectorAll(nodes)) {
    const title = row.querySelector(music
      ? '.title a, .title, a.yt-simple-endpoint.title'
      : '#video-title, a.yt-lockup-metadata-view-model__title');
    const watchLink = row.querySelector('a[href^="/watch?"], a[href^="' + location.origin + '/watch?"]');
    const item = music ? musicItem(row.data) : {};
    const videoId = videoFromLink(title?.href) || videoFromLink(watchLink?.href) || item.videoId;
    const byline = row.querySelector(music
      ? '.secondary-flex-columns a[href*="/channel/"], .subtitle a[href*="/channel/"], .subtitle, .secondary-flex-columns'
      : '#channel-name a, .yt-content-metadata-view-model__metadata-row a');
    add(videoId, readText(title, item.title), readText(byline, item.artist));
    if (result.size >= 8) break;
  }

  if (result.size) return [...result.values()];
  const empty = document.querySelector(music
    ? 'ytmusic-message-renderer'
    : 'ytd-search ytd-message-renderer');
  return empty?.textContent?.trim() ? [] : null;
})();
