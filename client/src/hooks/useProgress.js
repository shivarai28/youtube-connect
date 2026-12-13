import { useEffect, useState } from 'react';

export function useProgress(media, enabled) {
  const [now, setNow] = useState(() => performance.now());
  const advancing = enabled && media?.playing && !media.buffering;

  useEffect(() => {
    if (!advancing) return;
    const timer = setInterval(() => setNow(performance.now()), 200);
    return () => clearInterval(timer);
  }, [advancing]);

  if (!media) return 0;
  const elapsed = advancing ? Math.max(0, now - media.receivedAt) / 1000 : 0;
  return Math.min(media.duration ?? Infinity, media.position + elapsed * media.playbackRate);
}
