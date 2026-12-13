if (location.hostname === 'music.youtube.com') {
  const shared = globalThis.YTConnect;
  const bar = () => document.querySelector('ytmusic-player-bar');
  const selection = {
    NEXT: '.next-button, tp-yt-paper-icon-button.next-button',
    PREVIOUS: '.previous-button, tp-yt-paper-icon-button.previous-button',
  };

  shared.adapter = {
    platform: 'youtube-music',
    media: () => document.querySelector('#movie_player video, ytmusic-player video'),
    adPlaying: () => Boolean(document.querySelector('#movie_player.ad-showing, #movie_player.ad-interrupting')),
    control: (_video, command) => shared.button(bar(), selection[command]),
    metadata() {
      const playerBar = bar();
      const titleLink = playerBar?.querySelector('a.title[href*="/watch?"], .title a[href*="/watch?"]');
      const videoId = shared.videoIdFromHref(titleLink?.href) || shared.videoIdFromHref(location.href);
      const session = navigator.mediaSession?.metadata;
      const title = playerBar?.querySelector('.title.ytmusic-player-bar, yt-formatted-string.title');
      const byline = playerBar?.querySelector('.byline.ytmusic-player-bar, yt-formatted-string.byline');
      const artistLinks = [...(byline?.querySelectorAll('a[href*="/channel/"], a[href*="/artist/"]') ?? [])];
      const artwork = playerBar?.querySelector('.thumbnail-image-wrapper img, yt-img-shadow img, img.image');
      const thumbnail = artwork?.currentSrc || artwork?.src || session?.artwork?.at(-1)?.src;
      return {
        videoId,
        title: shared.text(title) || session?.title || '',
        artist: artistLinks.map(shared.text).filter(Boolean).join(', ') || session?.artist ||
          shared.text(byline).split(/\s*[•·]\s*/)[0],
        thumbnail: thumbnail || (videoId ? 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' : ''),
      };
    },
  };
}
