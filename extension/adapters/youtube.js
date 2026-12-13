if (location.hostname === 'www.youtube.com') {
  const shared = globalThis.YTConnect;
  const selection = {
    NEXT: '.ytp-next-button',
    PREVIOUS: '.ytp-prev-button',
  };

  function media() {
    if (location.pathname.startsWith('/shorts/')) {
      const short = document.querySelector('ytd-reel-video-renderer[is-active] video, ytd-reel-video-renderer[active] video') ||
        [...document.querySelectorAll('ytd-reel-video-renderer video')].find((video) =>
          !video.paused && video.getClientRects().length
        );
      if (short) return short;
    }
    return document.querySelector('#movie_player video.html5-main-video, #movie_player video');
  }

  shared.adapter = {
    platform: 'youtube',
    media,
    adPlaying: () => Boolean(media()?.closest('.ad-showing, .ad-interrupting')),
    control: (video, command) => shared.button(video.closest('#movie_player'), selection[command]),
    metadata(video) {
      const url = new URL(location.href);
      const player = video.closest('#movie_player');
      const playerTitle = player?.querySelector('.ytp-title-link');
      const playerId = shared.videoIdFromHref(playerTitle?.getAttribute('href'));
      const isShort = url.pathname.startsWith('/shorts/');
      const videoId = playerId || shared.videoId(url.searchParams.get('v') ?? url.pathname.split('/')[2]);
      const watch = document.querySelector('ytd-watch-flexy[video-id="' + videoId + '"]');
      const short = video.closest('ytd-reel-video-renderer');
      const session = navigator.mediaSession?.metadata;
      const watchTitle = watch?.querySelector('h1.ytd-watch-metadata yt-formatted-string, #title h1');
      const canUseDocumentTitle = url.pathname === '/watch' && url.searchParams.get('v') === videoId;
      return {
        videoId,
        title: shared.text(watchTitle) ||
          (isShort && shared.text(short?.querySelector('h2, #video-title'))) ||
          shared.text(playerTitle) || session?.title ||
          (canUseDocumentTitle && document.title.replace(/\s+-\s+YouTube$/, '')) || '',
        artist: shared.text(watch?.querySelector('ytd-video-owner-renderer #channel-name a, #owner #channel-name')) ||
          shared.text(short?.querySelector('yt-reel-channel-bar-view-model a, #channel-name a, ytd-channel-name a')) ||
          session?.artist || '',
        thumbnail: videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : '',
      };
    },
  };
}
