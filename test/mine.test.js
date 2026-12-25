// Soal baru dari game sendiri: game yang belum dianalisis diperiksa satu per satu, terbaru dulu.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const TRAP = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
const game = (n, pgn = TRAP) => ({ uuid: uuid(n), rules: 'chess', pgn, url: `https://www.chess.com/game/live/${n}`, time_class: 'blitz', time_control: '180', end_time: n, eco: '',
  white: { username: 'murid', rating: 900, result: 'checkmated' }, black: { username: `lawan${n}`, rating: 900, result: 'win' } });
// Game 4 rusak: dilewati, bukan menghentikan pencarian selamanya.
const MONTHS = { '2026/11': [game(1)], '2026/12': [game(2), game(3), game(4, '1. e4 e5 2. Ke5 1-0')] };
let fake, proc, dir;
const get = async (path) => (await fetch(`http://localhost:${PORT}/api/${path}`)).json();
const post = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };
const drill = () => post('drill', { phase: 'saya' });

before(async () => {
  fake = http.createServer((req, res) => {
    const m = req.url.match(/games\/(\d{4}\/\d{2})$/)?.[1];
    const data = req.url.endsWith('/stats') ? {} : req.url.endsWith('/games/archives') ? { archives: Object.keys(MONTHS).map((k) => `https://api.chess.com/pub/player/murid/games/${k}`) } : MONTHS[m] && { games: MONTHS[m] };
    res.writeHead(data ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(data || {}));
  });
  await new Promise((ok) => fake.listen(0, '127.0.0.1', ok));
  dir = await mkdtemp(join(tmpdir(), 'catur-mine-'));
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 60000, COACH: 'off', CHESS_USER: 'murid', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('game terbaru yang belum dianalisis jadi soal; permintaan bersamaan menumpang', async () => {
  const [a, b] = await Promise.all([drill(), drill()]);
  assert.equal(a.status, 200); assert.deepEqual(a.body, b.body);
  assert.ok(a.body.puzzles.length); assert.ok(a.body.puzzles.every((p) => p.id.startsWith(uuid(3) + ':') && p.motif && p.foe === 'lawan3'));
  assert.deepEqual((await readdir(join(dir, 'analysis'))), [`${uuid(3)}.json`], 'satu game per permintaan, dan game rusak dilewati');
});
test('soal yang sudah dicoba pindah ke ulangan, tidak tercampur dengan soal baru', async () => {
  const [p, q] = (await get('puzzles')).puzzles, n = (await get('puzzles')).puzzles.length;
  await post('progress', { id: p.id, ok: false }); await post('progress', { id: q.id, ok: true });
  const now = await get('puzzles');
  assert.equal(now.puzzles.length, n - 2); assert.ok(now.puzzles.every((x) => x.id !== p.id && x.id !== q.id));
  assert.deepEqual(now.again.map((x) => x.id), [p.id], 'yang meleset boleh langsung diulang, yang benar menunggu jadwal');
  assert.deepEqual((await get('drills')).saya, { ready: n - 2, again: 1, solved: 1, waiting: 1 });
});
test('lanjut ke game dan bulan sebelumnya, lalu bilang kalau sudah habis', async () => {
  for (const n of [2, 1]) assert.ok((await drill()).body.puzzles.every((p) => p.id.startsWith(uuid(n) + ':')));
  const { status, body } = await drill();
  assert.equal(status, 404); assert.equal(body.code, 'habis');
});
