// Server tetap benar saat ada yang rusak atau hilang: berkas progres, Stockfish, dan game dari bulan yang sudah lama.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const game = (n) => ({ uuid: uuid(n), rules: 'chess', pgn: '1. e4 e5 1-0', url: '', time_class: 'rapid', time_control: '600', end_time: n, eco: '',
  white: { username: 'murid', rating: 900, result: 'win' }, black: { username: 'lawan', rating: 900, result: 'resigned' } });
// Dua belas bulan tahun 2020, satu game tiap bulan: game 1 di Januari.
const MONTHS = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`2020/${String(i + 1).padStart(2, '0')}`, [game(i + 1)]]));
let fake, proc, dir; const asked = [];
const url = (path) => `http://localhost:${PORT}/api/${path}`;
const events = async (id) => (await (await fetch(url('analyze/' + id))).text()).split('\n\n').filter(Boolean).map((l) => JSON.parse(l.slice(6)));
const answer = (id, ok) => fetch(url('progress'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ok }) });
async function start() {
  if (proc) { proc.kill(); await once(proc, 'exit'); }
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, COACH: 'off', STOCKFISH: join(dir, 'tidak-ada'), CHESS_USER: 'murid', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
}
before(async () => {
  fake = http.createServer((req, res) => {
    asked.push(req.url);
    const m = req.url.match(/games\/(\d{4}\/\d{2})$/)?.[1];
    const data = req.url.endsWith('/stats') ? {} : req.url.endsWith('/games/archives') ? { archives: Object.keys(MONTHS).map((k) => `https://api.chess.com/pub/player/murid/games/${k}`) } : MONTHS[m] && { games: MONTHS[m] };
    res.writeHead(data ? 200 : 404).end(JSON.stringify(data || {}));
  }).listen(0, '127.0.0.1');
  await once(fake, 'listening'); dir = await mkdtemp(join(tmpdir(), 'catur-tahan-')); await start();
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('tautan ke game yang sudah lama tetap menemukan gamenya', async () => {
  const [first] = await events(uuid(1));
  assert.equal(first.type, 'start', first.message); assert.deepEqual(first.moves.map((m) => m.san), ['e4', 'e5']);
});
test('Stockfish yang hilang disampaikan dengan cara memasangnya', async () => {
  const last = (await events(uuid(12))).at(-1);
  assert.equal(last.type, 'fail'); assert.match(last.message, /Stockfish tidak ditemukan.*brew install stockfish/);
});
test('bulan yang sudah lewat dibaca dari simpanan, tanpa bertanya lagi ke chess.com', async () => {
  const count = () => asked.filter((u) => u.endsWith('/2020/03')).length, list = async () => (await (await fetch(url('games?month=2020/03'))).json()).map((g) => g.id);
  assert.deepEqual(await list(), [uuid(3)]); const n = count(); assert.ok(n > 0);
  await start(); assert.deepEqual(await list(), [uuid(3)]); assert.equal(count(), n);
});
test('progres latihan bertahan walau berkasnya rusak', async () => {
  const ids = [1, 2, 3, 4].map((n) => `${uuid(n)}:4`), file = join(dir, 'progress.json');
  for (const id of ids.slice(0, 3)) await answer(id, true);
  await writeFile(file, (await readFile(file, 'utf8')).slice(0, 60));
  assert.equal((await answer(ids[3], true)).status, 200);
  // Cadangan selalu satu langkah di belakang, jadi paling banyak satu jawaban terakhir yang hilang.
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, 'utf8'))), [ids[0], ids[1], ids[3]]);
});
