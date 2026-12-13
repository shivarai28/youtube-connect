import { useState } from 'react';
import { ArrowRight, Check, CircleAlert, Laptop, LoaderCircle, QrCode, RotateCw, Unplug } from 'lucide-react';
import { platformText } from './Playback.jsx';

function PairForm({ pair, pairing, pairError }) {
  const [code, setCode] = useState('');
  return <form onSubmit={(event) => {
    event.preventDefault();
    if (code.length === 6 && !pairing) pair(code);
  }}>
    <div className="device-empty-icon"><QrCode size={23} aria-hidden="true" /></div>
    <h3>Pair this controller</h3>
    <p className="side-description">Scan the QR code in the server terminal to pair automatically, or enter the manual code below.</p>
    <label htmlFor="pairing-code">Pairing code</label>
    <input id="pairing-code" type="text" inputMode="numeric" autoComplete="one-time-code"
      pattern="[0-9]{6}" maxLength={6} placeholder="000000" value={code} disabled={pairing}
      required aria-describedby={pairError ? 'pairing-error' : undefined}
      onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
    {pairError && <p id="pairing-error" className="pair-error" role="alert"><CircleAlert size={16} />{pairError}</p>}
    <button className="pair-button" type="submit" disabled={pairing || code.length !== 6}>
      {pairing ? 'Pairing…' : 'Pair controller'}
      {pairing ? <LoaderCircle size={17} className="spin" /> : <ArrowRight size={17} />}
    </button>
  </form>;
}

function DeviceList({ devices, selected, select, status }) {
  if (!devices.length) {
    return <>
      <div className="device-empty-icon"><Laptop size={23} aria-hidden="true" /></div>
      <h3>No devices available</h3>
      <p className="side-description">
        {status === 'connected' ? 'Connect the YT Connect extension on your desktop to add a playback device.'
          : 'Your playback devices will appear when the controller connects.'}
      </p>
    </>;
  }

  return <div className="device-list" aria-label="Playback devices">
    {devices.map((device) => {
      const online = device.online && status === 'connected';
      const active = device.id === selected?.id;
      return <button className="device-button" key={device.id} type="button" aria-pressed={active}
        onClick={() => select(device.id)}>
        <span className="device-icon"><Laptop size={20} /></span>
        <span className="device-details">
          <strong>{device.name}</strong>
          <small>{platformText[device.platform] || 'Chrome'} <span aria-hidden="true">·</span> {online ? 'Online' : 'Offline'}</small>
        </span>
        {active ? <Check size={18} /> : <span className={'device-dot ' + (online ? 'online' : '')} aria-hidden="true" />}
      </button>;
    })}
  </div>;
}

export default function Devices(props) {
  return <aside className="devices-section">
    <div className="section-heading">
      <h2>Devices</h2>
      {props.paired && <span>{props.devices.filter((device) => device.online && props.status === 'connected').length} online</span>}
    </div>
    <section className="panel devices" aria-label="Devices and pairing">
      {props.paired ? <>
        <DeviceList {...props} />
        {props.status === 'reconnecting' && <button className="disconnect-button" type="button" onClick={props.reconnect}>
          <RotateCw size={15} /> Reconnect
        </button>}
        <button className="disconnect-button" type="button" onClick={props.disconnect}>
          <Unplug size={15} /> Disconnect controller
        </button>
      </> : <PairForm {...props} />}
    </section>
    {(!props.paired || !props.devices.length) && <section className="setup" aria-labelledby="setup-heading">
      <h3 id="setup-heading"><Laptop size={17} /> Desktop setup</h3>
      <ol>
        <li>Open the YT Connect extension in Chrome.</li>
        <li>Use the extension code from the server terminal, then play something on YouTube or YouTube Music.</li>
      </ol>
    </section>}
  </aside>;
}
