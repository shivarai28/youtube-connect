import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

export function configuredControllerOrigin(value) {
  if (!value) return '';
  const url = URL.parse(value);
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('CONTROLLER_URL must be a phone-accessible HTTP or HTTPS origin.');
  }
  return url.origin;
}

export function localControllerOrigin(host, port, interfaces = networkInterfaces()) {
  if (host === 'localhost' || host === '::1' || host.startsWith('127.')) return '';
  if (!['0.0.0.0', '::'].includes(host)) {
    return `http://${host.includes(':') ? '[' + host + ']' : host}:${port}`;
  }

  const addresses = Object.entries(interfaces).flatMap(([name, entries]) =>
    entries.filter((entry) => entry.family === 'IPv4' && !entry.internal)
      .map(({ address }) => ({ name, address }))
  );
  // Prefer a Wi-Fi address on laptops with both Ethernet and Wi-Fi connected.
  const selected = addresses.find(({ name }) => /^wl|^wifi/i.test(name)) ??
    addresses.find(({ name }) => /^en|^eth/i.test(name)) ??
    addresses.find(({ name }) => !/^(docker|veth|virbr|br-)/i.test(name));
  return selected ? `http://${selected.address}:${port}` : '';
}

export function printPhoneQr(origin, code, ttl) {
  const link = new URL(origin);
  link.hash = 'pair=' + code;
  QRCode.toString(link.href, { type: 'utf8', margin: 4 }, (error, qr) => {
    if (error) {
      console.error('Could not draw the phone QR code. Use the manual controller code.');
      return;
    }
    console.log(`Scan to pair your phone at ${origin} (one use, ${ttl}s)`);
    console.log(qr.split('\n').map((line) => '\x1b[30;47m' + line + '\x1b[0m').join('\n'));
  });
}
