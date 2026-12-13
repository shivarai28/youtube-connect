import { useEffect, useRef, useState } from 'react';
import { createRequestId, newSocket, pairController, rememberToken, savedToken } from '../services/connect.js';

export function useController() {
  const [token, setToken] = useState(savedToken);
  const [status, setStatus] = useState(token ? 'connecting' : 'disconnected');
  const [devices, setDevices] = useState([]);
  const [states, setStates] = useState({});
  const [selectedId, setSelectedId] = useState(null);
  const [pairing, setPairing] = useState(false);
  const [pairError, setPairError] = useState('');
  const [commandNotice, setCommandNotice] = useState(null);
  const connection = useRef(null);

  function disconnect() {
    rememberToken('');
    setToken('');
    setStatus('disconnected');
    setDevices([]);
    setStates({});
    setSelectedId(null);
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
        setPairError('Your session expired. Pair again with a fresh controller code.');
        return;
      }
      setStatus('reconnecting');
    });
    socket.on('device:list', (list) => {
      setDevices(list);
      setSelectedId((id) => list.some((device) => device.id === id)
        ? id
        : (list.find((device) => device.online) ?? list[0])?.id ?? null);
    });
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

  async function pair(code) {
    setPairError('');
    setPairing(true);
    try {
      const credential = await pairController(code);
      rememberToken(credential);
      setStatus('connecting');
      setToken(credential);
    } catch (error) {
      setPairError(error.message);
    } finally {
      setPairing(false);
    }
  }

  function select(id) {
    setSelectedId(id);
    setCommandNotice(null);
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

  const selected = devices.find(({ id }) => id === selectedId);
  return {
    paired: Boolean(token), status, devices, selected, media: states[selectedId],
    commandNotice: commandNotice?.deviceId === selectedId ? commandNotice : null,
    pairing, pairError, pair, disconnect, select, command, searchRequest,
  };
}
