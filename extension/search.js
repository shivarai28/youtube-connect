(() => {
  const sites = new Map([
    ['youtube', { origin: 'https://www.youtube.com', path: '/results', parameter: 'search_query' }],
    ['youtube-music', { origin: 'https://music.youtube.com', path: '/search', parameter: 'q' }],
  ]);
  let searching = false;
  let searchTabId;

  async function readResults(id, site) {
    const start = Date.now();
    const deadline = start + 15_000;
    let reachedSearchPage = false;
    while (Date.now() < deadline) {
      const tab = await chrome.tabs.get(id);
      const url = tab.url && new URL(tab.url);
      if (url && url.origin === site.origin && url.pathname === site.path) {
        reachedSearchPage = true;
        // The main world can also read the site's initial search results before the layout renders.
        const [response] = await chrome.scripting.executeScript({
          target: { tabId: id },
          world: 'MAIN',
          injectImmediately: true,
          files: ['search-results.js'],
        }).catch(() => []);
        if (Array.isArray(response?.result)) return response.result;
        if (response?.result?.error) throw new Error(response.result.error);
      } else if (tab.status === 'complete' && Date.now() - start > 2_000) {
        throw new Error('Search was redirected. Open the site in desktop Chrome to check for a consent or sign-in screen.');
      }
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    throw new Error(reachedSearchPage
      ? 'The site opened and returned no readable search results. Try a YouTube link or another search.'
      : 'The search page did not load. Check that the site opens in desktop Chrome.');
  }

  globalThis.YTConnectSearch = {
    ownsTab: (id) => searchTabId === id,
    async query({ query, platform }) {
      const site = sites.get(platform);
      if (!site || typeof query !== 'string' || !query.trim() || query.length > 120) {
        throw new Error('Enter a valid search.');
      }
      if (searching) throw new Error('This desktop is already searching. Try again in a moment.');
      searching = true;
      const url = new URL(site.path, site.origin);
      url.searchParams.set(site.parameter, query);
      try {
        if (!await chrome.permissions.contains({ origins: [site.origin + '/*'] })) {
          throw new Error('Allow YT Connect to access this site in the extension’s Chrome settings.');
        }
        const tab = await chrome.tabs.create({ url: url.href, active: false });
        searchTabId = tab.id;
        return await readResults(tab.id, site);
      } finally {
        if (searchTabId !== undefined) await chrome.tabs.remove(searchTabId).catch(() => {});
        searchTabId = undefined;
        searching = false;
      }
    },
    async open({ platform, videoId }, tabId) {
      const site = sites.get(platform);
      if (!site || typeof videoId !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
        throw new Error('Choose a valid result.');
      }
      const url = new URL('/watch', site.origin);
      url.searchParams.set('v', videoId);
      const tab = tabId === undefined ? null : await chrome.tabs.get(tabId).catch(() => null);
      const existing = [...sites.values()].some(({ origin }) => tab?.url?.startsWith(origin + '/'));
      if (existing) {
        const updated = await chrome.tabs.update(tab.id, { url: url.href, active: true }).catch(() => null);
        if (updated) return;
      }
      await chrome.tabs.create({ url: url.href, active: true });
    },
  };
})();
