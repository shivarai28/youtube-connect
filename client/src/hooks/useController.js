import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createRequestId, newSocket, pairController, rememberDevice, rememberToken, savedDevice, savedToken, takePairingCode,
} from '../services/connect.js';

export function useController(pairingCode) {
  const initialCode = useRef(pairingCode);
  const [token, setToken] = useState(() => pairingCode ? '' : savedToken());
  const [status, setStatus] = useState(token || pairingCode ? 'connecting' : 'disconnected');
  const [devices, setDevices] = useState([]);
  const [states, setStates] = useState({});
  const [remembered, setRemembered] = useState(savedDevice);
  const [pairing, setPairing] = useState(Boolean(pairingCode));
  const [pairError, setPairError] = useState('');
  const [commandNotice, setCommandNotice] = useState(null);
  const connection = useRef(null);
  const pairingInFlight = useRef(false);

  function disconnect() {
    rememberToken('');
    setToken('');
    setStatus('disconnected');
    setDevices([]);
    setStates({});
    rememberDevice(null);
    setRemembered(null);
    setCommandNotice(null);
    setPairError('');
  }

  useEffect(() => {
    if (!token) return;
    const socket = newSocket(token);
    connection.current = socket;

    socket.on('connect', () => {
      setStatus('connected');
      setStates({});
    });
    socket.on('disconnect', (reason) => {
      setStatus('reconnecting');
      if (reason === 'io server disconnect') socket.connect();
    });
    socket.on('connect_error', (error) => {
      if (error.data?.code === 'UNAUTHORIZED') {
        disconnect();
        setPairError('This pairing is no longer saved on the server. Scan a fresh QR code to pair again.');
        return;
      }
      setStatus('reconnecting');
    });
    socket.on('device:list', setDevices);
    socket.on('playback:state', ({ deviceId, state }) => {
      setStates((previous) => ({
        ...previous, [deviceId]: state ? { ...state, receivedAt: performance.now() } : null,
      }));
    });
    socket.connect();

    return () => {
      connection.current = null;
      socket.removeAllListeners();
      socket.disconnect();
    };
  }, [token]);

  const pair = useCallback(async (code) => {
    if (pairingInFlight.current) return;
    pairingInFlight.current = true;
    setPairError('');
    setPairing(true);
    setStatus('connecting');
    try {
      const credential = await pairController(code);
      rememberToken(credential);
      setToken(credential);
    } catch (error) {
      setPairError(error.message);
      setStatus('disconnected');
    } finally {
      pairingInFlight.current = false;
      setPairing(false);
    }
  }, []);

  useEffect(() => {
    function pairFromScan(code) {
      if (!code || connection.current?.connected || pairingInFlight.current) return;
      setToken('');
      pair(code);
    }

    pairFromScan(initialCode.current);
    initialCode.current = '';
    const onScan = () => pairFromScan(takePairingCode());
    window.addEventListener('hashchange', onScan);
    return () => window.removeEventListener('hashchange', onScan);
  }, [pair]);

  const registered = remembered
    ? devices.find((device) => device.id === remembered.id)
    : devices.find((device) => device.online) ?? devices[0];
  const waiting = remembered && !registered ? { ...remembered, online: false } : null;
  const selected = registered ?? waiting;
  const selectedId = selected?.id;

  const saveSelection = useCallback((device) => {
    const { id, name, platform } = device;
    rememberDevice(device);
    setRemembered({ id, name, platform });
  }, []);

  useEffect(() => {
    if (registered && (registered.id !== remembered?.id ||
      registered.name !== remembered.name || registered.platform !== remembered.platform)) {
      saveSelection(registered);
    }
  }, [registered, remembered, saveSelection]);

  function select(id) {
    const device = devices.find((item) => item.id === id);
    if (!device) return;
    saveSelection(device);
    setCommandNotice(null);
  }

  function reconnect() {
    const socket = connection.current;
    if (!socket || socket.connected) return;
    socket.disconnect().connect();
  }

  async function command(name, value) {
    const socket = connection.current;
    if (!socket?.connected || !selectedId) return;
    setCommandNotice(null);
    try {
      const ack = await socket.timeout(6500).emitWithAck('playback:command', {
        requestId: createRequestId(),
        deviceId: selectedId,
        command: name,
        value,
      });
      if (!ack?.ok) {
        setCommandNotice({
          deviceId: selectedId,
          title: ack?.code === 'UNSUPPORTED' ? 'Control unavailable' : 'Command failed',
          detail: ack?.error ?? 'The server did not acknowledge the command.',
        });
      }
    } catch {
      setCommandNotice({ deviceId: selectedId, title: 'Command timed out', detail: 'Check the connection and try again.' });
    }
  }

  async function searchRequest(event, fields) {
    const socket = connection.current;
    if (!socket?.connected || !selectedId) throw new Error('Select a connected desktop first.');
    let reply;
    try {
      reply = await socket.timeout(event === 'search:query' ? 20_000 : 6500).emitWithAck(event, { ...fields, deviceId: selectedId });
    } catch {
      throw new Error('The connection dropped or the desktop timed out. Try again.');
    }
    if (!reply?.ok) throw new Error(reply?.error || 'The desktop could not complete the request.');
    return reply;
  }

  return {
    paired: Boolean(token), status, devices: waiting ? [waiting, ...devices] : devices, selected,
    media: status === 'connected' ? states[selectedId] : null,
    commandNotice: commandNotice?.deviceId === selectedId ? commandNotice : null,
    pairing, pairError, pair, disconnect, reconnect, select, command, searchRequest,
  };
}
