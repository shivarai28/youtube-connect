import { useState } from 'react';
import {
  CircleAlert, Disc3, Headphones, MonitorPlay, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX,
} from 'lucide-react';
import { useProgress } from '../hooks/useProgress.js';
import Range from './Range.jsx';

export const platformText = {
  youtube: 'YouTube',
  'youtube-music': 'YouTube Music',
};

function time(seconds) {
  if (seconds == null) return '–:––';
  const whole = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(whole / 60) % 60, whole % 60].map((part) => String(part).padStart(2, '0'));
  const hours = Math.floor(whole / 3600);
  if (hours) return hours + ':' + parts.join(':');
  return Number(parts[0]) + ':' + parts[1];
}

function Artwork({ media }) {
  const [failed, setFailed] = useState(false);
  const artwork = media?.thumbnail && !failed;
  return <div className={'artwork ' + (artwork ? 'has-art' : '') + (media?.platform === 'youtube-music' ? ' music-art' : '')}>
    <div className="art-rings" aria-hidden="true"><i /><i /><i /><i /><i /></div>
    {artwork
      ? <img src={media.thumbnail} alt="Now playing artwork" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : <div className="art-icon"><MonitorPlay size={49} strokeWidth={1.3} aria-hidden="true" /></div>}
  </div>;
}

export default function Playback({ selected, media, status, command, commandNotice }) {
  const [transportPending, setTransportPending] = useState(false);
  const ready = status === 'connected' && selected?.online && Boolean(media);
  const progress = useProgress(media, ready);
  const supports = (action) => Boolean(ready && media.capabilities.includes(action));
  const volumeAction = media?.muted ? 'UNMUTE' : 'MUTE';
  const playAction = media?.playing ? 'PAUSE' : 'PLAY';
  const playLabel = media?.playing ? 'Pause' : 'Play';
  const muteLabel = media?.muted ? 'Unmute' : 'Mute';

  async function transport(action) {
    setTransportPending(true);
    try {
      await command(action);
    } finally {
      setTransportPending(false);
    }
  }

  let emptyTitle = 'Nothing playing yet';
  let emptyText = 'Playback will appear here when a desktop device starts playing.';
  if (selected && !selected.online) {
    emptyTitle = 'Device offline';
    emptyText = 'Playback controls will return when this device reconnects.';
  } else if (selected?.online) {
    emptyText = 'Play a video or song on this device to use the remote.';
  }

  return <section className="panel playback" aria-label="Now playing">
    <Artwork key={media?.thumbnail} media={media} />
    <div className="playback-body">
      <div className="track-text">
        {media?.platform && <span className="platform-badge">
          {media.platform === 'youtube-music' ? <Disc3 size={13} /> : <Play size={13} />}
          {platformText[media.platform]}
        </span>}
        <h2>{media ? media.title || 'Untitled media' : emptyTitle}</h2>
        <p>{media ? media.artist || platformText[media.platform] : emptyText}</p>
      </div>
      <div className="progress-group">
        <Range label="Playback position" value={progress} max={media?.duration || 0} step="0.1"
          formatValue={time} disabled={!supports('SEEK')} onCommit={(value) => command('SEEK', value)} />
        <div className="times"><span>{time(progress)}</span><span>{time(media?.duration)}</span></div>
      </div>
      <div className="transport" aria-label="Playback controls">
        <button className="skip-button" type="button" disabled={!supports('PREVIOUS') || transportPending}
          aria-label="Previous" title={ready && !supports('PREVIOUS') ? 'Previous is unavailable for this media' : 'Previous'}
          onClick={() => transport('PREVIOUS')}><SkipBack size={24} fill="currentColor" /></button>
        <button className="play-button" type="button" disabled={!supports(playAction) || transportPending}
          aria-label={playLabel} title={playLabel} onClick={() => transport(playAction)}>
          {media?.playing ? <Pause size={26} fill="currentColor" /> : <Play size={25} fill="currentColor" />}
        </button>
        <button className="skip-button" type="button" disabled={!supports('NEXT') || transportPending}
          aria-label="Next" title={ready && !supports('NEXT') ? 'Next is unavailable for this media' : 'Next'}
          onClick={() => transport('NEXT')}><SkipForward size={24} fill="currentColor" /></button>
      </div>
      <div className="volume">
        <button className="volume-icon" type="button" disabled={!supports(volumeAction)} aria-label={muteLabel}
          title={muteLabel} onClick={() => command(volumeAction)}>
          {media?.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
        </button>
        <div className="volume-slider">
          <Range label="Volume" value={media?.volume ?? 0} max={1} step="0.01"
            formatValue={(value) => Math.round(value * 100) + '%'}
            disabled={!supports('SET_VOLUME')} onCommit={(value) => command('SET_VOLUME', value)} />
        </div>
        <span>{media ? Math.round(media.volume * 100) + '%' : '—'}</span>
      </div>
      {ready && (!supports('PREVIOUS') || !supports('NEXT') || !supports('SEEK')) && (
        <p className="control-note"><Headphones size={14} />
          {['PREVIOUS', 'NEXT', 'SEEK'].filter((action) => !supports(action))
            .map((action) => ({ PREVIOUS: 'Previous', NEXT: 'Next', SEEK: 'seeking' })[action]).join(', ')} unavailable for this media.
        </p>
      )}
      {commandNotice && <div className="notice" role="alert"><CircleAlert size={17} />
        <div><strong>{commandNotice.title}</strong><p>{commandNotice.detail}</p></div>
      </div>}
    </div>
  </section>;
}
