import { Radio } from 'lucide-react';
import Devices from './components/Devices.jsx';
import Playback from './components/Playback.jsx';
import { useController } from './hooks/useController.js';

const statusLabels = {
  connecting: 'Connecting',
  connected: 'Connected',
  disconnected: 'Disconnected',
  reconnecting: 'Reconnecting',
};

export default function App() {
  const controller = useController();
  return <>
    <header className="site-header">
      <div className="shell header-inner">
        <div className="brand">
          <img src="/icon.png" width="39" height="39" alt="" />
          <div><strong>YT Connect</strong><span>Playback remote</span></div>
        </div>
        <div className={'connection-status ' + controller.status} role="status">
          <span aria-hidden="true" />{statusLabels[controller.status]}
        </div>
      </div>
    </header>
    <main className="shell dashboard" data-needs-setup={!controller.paired || !controller.devices.length}>
      <div className="player-section">
        <div className="section-heading"><h1>Now playing</h1></div>
        <Playback key={controller.selected?.id || 'none'} {...controller} />
      </div>
      <Devices {...controller} />
    </main>
    <footer className="shell footer"><Radio size={15} /> Local network remote for YouTube and YouTube Music</footer>
  </>;
}
