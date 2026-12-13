import { io } from 'socket.io-client';

const tokenKey = 'yt-connect:controller';
const deviceKey = 'yt-connect:remembered-device';

export function takePairingCode({ location, history } = window) {
  if (!location.hash.startsWith('#pair=')) return '';
  const code = /^#pair=(\d{6})$/.exec(location.hash)?.[1] || '';
  history.replaceState(history.state, '', location.pathname + location.search);
  return code;
}

export const savedToken = () => localStorage.getItem(tokenKey) || '';
export function rememberToken(token) {
  if (token) localStorage.setItem(tokenKey, token);
  else localStorage.removeItem(tokenKey);
}

export function savedDevice() {
  try {
    const device = JSON.parse(localStorage.getItem(deviceKey));
    if (typeof device?.id === 'string' && typeof device.name === 'string') return device;
  } catch {
    return null;
  }
  return null;
}

export function rememberDevice(device) {
  if (device) {
    const { id, name, platform } = device;
    localStorage.setItem(deviceKey, JSON.stringify({ id, name, platform }));
  } else {
    localStorage.removeItem(deviceKey);
  }
}

export function newSocket(token) {
  return io({
    auth: { token },
    transports: ['websocket'],
    autoConnect: false,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 6000,
    timeout: 7000,
  });
}

export async function pairController(code) {
  let response;
  try {
    response = await fetch('/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'controller', code }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error('Could not reach the server. Check your Wi-Fi connection.');
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.token) throw new Error(result.error || 'The server could not pair this controller.');
  return result.token;
}

export function createRequestId() {
  // randomUUID is unavailable on a phone visiting the laptop over plain HTTP.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
