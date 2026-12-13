importScripts('vendor/socket.io.min.js', 'settings.js', 'device.js', 'search.js');

const ALARM = 'yt-connect-reconnect';
const YOUTUBE_TABS = ['https://www.youtube.com/*', 'https://music.youtube.com/*'];
const tabs = new Map();
const { chooseTab } = globalThis.YTConnectDevice;
const browserSearch = globalThis.YTConnectSearch;
const { serverUrl, permission } = globalThis.YTConnectSettings;
let activity = 0;
let socket;
let registered = false;
let heartbeat;
let status = { state: 'disconnected' };
let settings = { address: '', name: '', token: '', enabled: false };

const ready = Promise.all([
  chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }),
  chrome.storage.local.get('connection'),
]).then(([, stored]) => {
  Object.assign(settings, stored.connection);
});
let operations = ready;
function queue(operation) {
  const result = operations.then(operation);
  operations = result.catch(() => {});
  return result;
}

function reportState() {
  if (!registered || !socket?.connected) return;
  const selected = chooseTab(tabs);
  socket.emit('playback:state', {
    state: selected?.state ?? null,
    platform: selected?.platform ?? null,
  });
}

function stopSocket() {
  clearInterval(heartbeat);
  heartbeat = undefined;
  registered = false;
  const current = socket;
  socket = undefined;
  if (current?.connected) current.emit('device:disconnect');
  current?.disconnect();
}

async function save(changes) {
  const next = { ...settings, ...changes };
  await chrome.storage.local.set({ connection: next });
  settings = next;
}

async function refreshTabs() {
  const openTabs = await chrome.tabs.query({ url: YOUTUBE_TABS });
  await Promise.allSettled(openTabs.map(({ id }) => chrome.tabs.sendMessage(id, { type: 'media:refresh' })));
}

async function openSocket() {
  if (!settings.enabled || socket || !settings.token) return;
  await chrome.alarms.create(ALARM, { periodInMinutes: 0.5 });
  status = { state: 'connecting' };
  const current = globalThis.io(settings.address, {
    auth: { token: settings.token },
    transports: ['websocket'],
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    timeout: 7000,
    autoConnect: false,
  });
  socket = current;

  current.on('connect', async () => {
    try {
      const result = await current.timeout(4000).emitWithAck('device:register', {
        name: settings.name, searchVersion: 2,
      });
      if (socket !== current || !current.connected) return;
      if (!result?.ok) throw new Error(result?.error || 'Could not register this device.');
      registered = true;
      status = { state: 'connected' };
      reportState();
      refreshTabs().catch(() => {});
      clearInterval(heartbeat);
      heartbeat = setInterval(() => {
        if (!registered || !current.connected) return;
        current.timeout(5000).emitWithAck('device:heartbeat').then((reply) => {
          if (!reply?.ok && socket === current) restart();
        }, () => {
          if (socket === current) restart();
        });
      }, 20_000);
    } catch {
      if (socket === current && current.connected) restart();
    }
  });

  function restart() {
    status = { state: 'reconnecting' };
    registered = false;
    clearInterval(heartbeat);
    current.disconnect().connect();
  }

  current.on('disconnect', (reason) => {
    if (socket !== current) return;
    clearInterval(heartbeat);
    registered = false;
    status = { state: 'reconnecting' };
    if (reason === 'io server disconnect') current.connect();
  });

  current.on('connect_error', (error) => {
    if (socket !== current) return;
    if (error.data?.code !== 'UNAUTHORIZED') {
      status = { state: 'reconnecting', error: 'Waiting for the server.' };
      return;
    }
    queue(async () => {
      if (socket !== current) return;
      stopSocket();
      await save({ enabled: false, token: '' });
      await chrome.alarms.clear(ALARM);
      status = { state: 'disconnected', error: 'Pair again with a fresh extension code.' };
    }).catch(console.warn);
  });

  current.on('playback:command', async (message, reply) => {
    const target = chooseTab(tabs);
    if (!target?.state) return reply({ ok: false, error: 'Open media on YouTube or YouTube Music.' });
    try {
      const result = await chrome.tabs.sendMessage(target.id, { ...message, type: 'media:command' });
      reply(result ?? { ok: false, error: 'The YouTube tab did not respond.' });
    } catch {
      reply({ ok: false, error: 'The YouTube tab changed. Try again once it loads.' });
    }
  });
  current.on('search:query', async (request, reply) => {
    try {
      reply({ ok: true, results: await browserSearch.query(request) });
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  });

  current.on('search:open', async (request, reply) => {
    try {
      await browserSearch.open(request, chooseTab(tabs)?.id);
      reply({ ok: true });
    } catch (error) {
      reply({ ok: false, error: error.message });
    }
  });
  current.connect();
}

async function connect({ address, name, code }) {
  let url;
  try {
    url = serverUrl(address);
  } catch {
    throw new Error('Enter a server address such as http://192.168.1.10:3000.');
  }
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 60) {
    throw new Error('Enter a device name of up to 60 characters.');
  }
  if (!await chrome.permissions.contains({ origins: [permission(url)] })) {
    throw new Error('Allow access to the server address to connect.');
  }

  let token = settings.address === url.origin && !code ? settings.token : '';
  if (!token) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      throw new Error('Enter the six-digit Chrome extension code from the server terminal.');
    }
    let response;
    try {
      response = await fetch(url.origin + '/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
        body: JSON.stringify({ role: 'device', code }),
      });
    } catch {
      throw new Error('Could not reach the server. Check its address and Wi-Fi connection.');
    }
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.token) throw new Error(result.error || 'This address did not return a pairing credential.');
    token = result.token;
  }

  await save({ address: url.origin, name: name.trim(), token, enabled: true });
  stopSocket();
  await openSocket();
}

function forgetTab(id) {
  if (tabs.delete(id)) reportState();
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return false;
  if (message?.type === 'media:report') {
    if (sender.frameId !== 0 || !sender.tab || sender.documentLifecycle === 'prerender') return false;
    const platform = sender.url?.startsWith('https://music.youtube.com/') ? 'youtube-music'
      : sender.url?.startsWith('https://www.youtube.com/') ? 'youtube' : null;
    if (!platform) return false;
    const id = sender.tab.id;
    if (browserSearch.ownsTab(id)) return false;
    const previous = tabs.get(id);
    tabs.set(id, {
      id,
      platform,
      state: message.state,
      holding: message.holding === true,
      activity: message.activity ? ++activity : previous?.activity ?? 0,
    });
    reportState();
    reply({ ok: true });
    return false;
  }
  if (sender.url !== chrome.runtime.getURL('popup.html')) return false;
  queue(async () => {
    if (message?.type === 'connection:connect') await connect(message);
    if (message?.type === 'connection:disconnect') {
      await save({ enabled: false });
      stopSocket();
      await chrome.alarms.clear(ALARM);
      status = { state: 'disconnected' };
    }
    return { ...status, name: settings.name, address: settings.address, paired: Boolean(settings.token) };
  }).then(reply, (error) => reply({ ...status, error: error.message }));
  return true;
});

chrome.tabs.onRemoved.addListener(forgetTab);
chrome.tabs.onReplaced.addListener((_added, removed) => forgetTab(removed));
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.discarded || change.status === 'loading' || (change.url && !YOUTUBE_TABS.some((url) => change.url.startsWith(url.slice(0, -1))))) {
    forgetTab(id);
  }
});
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === ALARM) queue(openSocket).catch(console.warn);
});
chrome.runtime.onStartup.addListener(() => queue(openSocket).catch(console.warn));
queue(openSocket).catch(console.warn);
