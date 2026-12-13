import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const pairingRoles = ['device', 'controller'];
const tokenPattern = /^[a-f0-9]{64}$/;
const sessionFilePattern = /^[a-f0-9]{64}\.json$/;
const deviceIdPattern = /^[a-f0-9-]{36}$/i;
const sessionLimit = 128;

function digest(token) {
  return createHash('sha256').update(token).digest('hex');
}

function writeSession(directory, name, session) {
  const temporary = join(directory, '.' + randomUUID() + '.tmp');
  try {
    writeFileSync(temporary, JSON.stringify(session), { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temporary, join(directory, name));
  } finally {
    rmSync(temporary, { force: true });
  }
}

export function openPairings(directory) {
  const sessions = new Map();
  if (directory) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    for (const name of readdirSync(directory)) {
      if (!sessionFilePattern.test(name)) continue;
      const { id, role } = JSON.parse(readFileSync(join(directory, name), 'utf8'));
      if (typeof id !== 'string' || !deviceIdPattern.test(id) || !pairingRoles.includes(role)) {
        throw new Error('Invalid saved pairing in ' + join(directory, name));
      }
      sessions.set(name, { id, role });
    }
  }

  return {
    issue(role) {
      if (sessions.size >= sessionLimit) return null;
      const token = randomBytes(32).toString('hex');
      const name = digest(token) + '.json';
      const session = { id: randomUUID(), role };
      if (directory) writeSession(directory, name, session);
      sessions.set(name, session);
      return token;
    },
    authenticate(token) {
      if (typeof token !== 'string' || !tokenPattern.test(token)) return undefined;
      return sessions.get(digest(token) + '.json');
    },
  };
}
