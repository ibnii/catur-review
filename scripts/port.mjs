import { createServer } from 'node:net';
import { once } from 'node:events';

/** Port kosong pilihan sistem, untuk server di test. Port tebakan bisa sedang dipakai, atau termasuk yang diblokir fetch (misalnya 6665–6669). */
export async function freePort() {
  const s = createServer().listen(0, '127.0.0.1');
  await once(s, 'listening');
  const { port } = s.address();
  s.close(); await once(s, 'close');
  return port;
}
