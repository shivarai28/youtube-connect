(() => {
  const adapter = globalThis.YTConnect?.adapter;
  if (!adapter) return;

  const mediaEvents = [
    'play', 'playing', 'pause', 'ended', 'loadeddata', 'emptied', 'durationchange',
    'seeked', 'volumechange', 'ratechange', 'waiting', 'stalled', 'canplay',
  ];
  let video;
  let syncTimer;
  let playingBefore = false;
  let trackBefore = '';
  let buffered = false;

  function refresh() {
    const current = adapter.media();
    if (current !== video) {
      for (const event of mediaEvents) video?.removeEventListener(event, onMediaEvent);
      video = current;
      buffered = false;
      for (const event of mediaEvents) video?.addEventListener(event, onMediaEvent);
    }
    if (!video || !video.currentSrc || video.readyState === 0 || adapter.adPlaying()) return null;

    const metadata = adapter.metadata(video);
    const duration = Number.isFinite(video.duration) ? video.duration : null;
    const capabilities = ['PLAY', 'PAUSE', 'TOGGLE_PLAYBACK', 'SET_VOLUME', 'MUTE', 'UNMUTE'];
    if (duration > 0 && video.seekable.length) capabilities.push('SEEK');
    for (const command of ['PREVIOUS', 'NEXT']) {
      if (adapter.control(video, command)) capabilities.push(command);
    }
    return {
      ...metadata,
      platform: adapter.platform,
      position: video.currentTime,
      duration,
      playing: !video.paused && !video.ended,
      buffering: buffered || video.seeking || video.readyState < 3,
      playbackRate: video.playbackRate,
      volume: video.volume,
      muted: video.muted,
      capabilities,
    };
  }

  function report() {
    clearTimeout(syncTimer);
    syncTimer = null;
    const state = refresh();
    // An ad can have its own video or share the normal player. Keep that tab selected
    // while it plays, with controls unavailable until the site resumes its content.
    const holding = Boolean(video && !video.paused && !video.ended && adapter.adPlaying());
    const playing = Boolean(state?.playing || holding);
    const track = state ? (state.videoId || state.title) : trackBefore;
    const activity = (playing && !playingBefore) || Boolean(track && track !== trackBefore);
    playingBefore = playing;
    trackBefore = track;
    return chrome.runtime.sendMessage({
      type: 'media:report', state, activity, holding,
    }).catch(() => {});
  }

  function scheduleReport() {
    syncTimer ??= setTimeout(report, 140);
  }

  function onMediaEvent(event) {
    if (event.type === 'waiting') buffered = true;
    if (['playing', 'canplay', 'pause', 'emptied', 'loadeddata'].includes(event.type)) buffered = false;
    scheduleReport();
  }

  async function execute({ command, value }) {
    const state = refresh();
    if (!state?.capabilities.includes(command)) {
      throw new Error('This control is unavailable for the current media.');
    }
    switch (command) {
      case 'PLAY': await video.play(); break;
      case 'PAUSE': video.pause(); break;
      case 'TOGGLE_PLAYBACK': if (state.playing) video.pause(); else await video.play(); break;
      case 'SEEK': {
        if (!Number.isFinite(value) || value < 0 || value > state.duration + 1) {
          throw new Error('This position is outside the current media.');
        }
        video.currentTime = Math.min(value, state.duration);
        break;
      }
      case 'SET_VOLUME':
        if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Invalid volume.');
        video.volume = value;
        break;
      case 'MUTE': video.muted = true; break;
      case 'UNMUTE': video.muted = false; break;
      case 'PREVIOUS':
      case 'NEXT': {
        const control = adapter.control(video, command);
        if (!control) throw new Error('This control is unavailable for the current media.');
        control.click();
        break;
      }
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (sender.id !== chrome.runtime.id) return false;
    if (message?.type === 'media:refresh') {
      report();
      return false;
    }
    if (message?.type !== 'media:command') return false;
    execute(message).then(async () => {
      await report();
      reply({ ok: true });
    }, async (error) => {
      await report();
      reply({ ok: false, error: error.message });
    });
    return true;
  });

  function observe() {
    const relevant = 'video, #movie_player, ytd-watch-flexy, ytd-reel-video-renderer, ytmusic-player-bar';
    const observer = new MutationObserver((records) => {
      if (records.some(({ target, addedNodes, removedNodes }) =>
        target.closest?.('ytmusic-player-bar, ytd-watch-metadata') ||
        [...addedNodes, ...removedNodes].some((node) =>
          node.matches?.(relevant) || node.querySelector?.(relevant)
        )
      )) scheduleReport();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  document.addEventListener('yt-navigate-finish', scheduleReport);
  document.addEventListener('yt-page-data-updated', scheduleReport);
  document.addEventListener('visibilitychange', scheduleReport);
  window.addEventListener('pageshow', scheduleReport);
  setInterval(report, 4000);
  observe();
  report();
})();
