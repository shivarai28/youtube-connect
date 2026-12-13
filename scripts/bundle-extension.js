import { copyFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const source = dirname(require.resolve('socket.io-client/package.json'));
const directory = new URL('../extension/vendor/', import.meta.url);
await mkdir(directory, { recursive: true });
await Promise.all(['socket.io.min.js', 'socket.io.min.js.map'].map((file) =>
  copyFile(join(source, 'dist', file), new URL(file, directory)),
));
console.log('Bundled the local Socket.IO client in extension/vendor.');
