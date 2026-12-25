// Latihan dari partai pemain top, lewat server sungguhan dengan Stockfish lokal dan chess.com palsu.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drillPhase } from '../server/top.js';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const TRAP = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
const game = (n, o = {}) => ({ uuid: uuid(n), rules: 'chess', pgn: TRAP, url: `https://www.chess.com/game/live/${n}`, time_class: 'blitz', time_control: '180', end_time: n,
  white: { username: 'Putih', rating: 3000 }, black: { username: 'Hitam', rating: 2900 }, ...o });
const GAMES = [game(1), game(2, { rules: 'chess960' }), game(3, { time_class: 'bullet' }), game(4, { black: { username: 'Pemula', rating: 900 } })];
let fake, proc, dir;
const get = async (path) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`); return { status: r.status, body: await r.json() }; };
const post = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };

before(async () => {
  fake = http.createServer((req, res) => {
    const data = req.url === '/pub/leaderboards' ? { live_blitz: [{ username: 'Putih' }], live_rapid: [] }
      : req.url === '/pub/player/Putih/games/archives' ? { archives: ['https://api.chess.com/pub/player/putih/games/2026/12'] }
      : req.url === '/pub/player/Putih/games/2026/12' && { games: GAMES };
    res.writeHead(data ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(data || {}));
  });
  await new Promise((ok) => fake.listen(0, '127.0.0.1', ok));
  dir = await mkdtemp(join(tmpdir(), 'catur-top-'));
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 250000, CHESS_USER: 'murid', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('fase: opening sampai langkah 12, endgame menurut sisa buah', () => {
  const full = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  assert.equal(drillPhase(full, 24), 'opening'); assert.equal(drillPhase(full, 25), 'middlegame'); assert.equal(drillPhase('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1', 10), 'endgame');
});
test('soal opening dibuat dari kesalahan, disimpan, dan punya progres sendiri', async () => {
  const { status, body } = await post('drill', { phase: 'opening' });
  assert.equal(status, 200);
  const p = body.puzzles.find((x) => x.played === 'Nxf7');
  assert.ok(p, 'Nxf7 kesalahan terbesar, jadi dikirim pertama'); assert.equal(p.color, 'w'); assert.notEqual(p.best.san[0], 'Nxf7');
  assert.ok(p.why.length > 10); assert.equal(p.by, 'engine'); assert.equal(p.game.white.name, 'Putih'); assert.equal(p.game.pgn, undefined);
  assert.ok(body.puzzles.every((x) => x.id.startsWith(uuid(1))), 'varian, bullet, dan pemain lemah dilewati');

  const n = body.puzzles.length;
  assert.equal((await get('puzzles/opening')).body.puzzles.length, n);
  assert.equal((await get('puzzles/middlegame')).body.puzzles.length, 0);
  assert.equal((await post('progress', { id: p.id, ok: true })).status, 200);
  const d = (await get('drills')).body;
  assert.deepEqual(d.opening, { ready: n - 1, again: 0, solved: 1, waiting: 1 }); assert.deepEqual(d.saya, { ready: 0, again: 0, solved: 0, waiting: 0 });
  assert.ok(JSON.parse(await readFile(join(dir, 'progress-top.json'), 'utf8'))[p.id]);
  await assert.rejects(access(join(dir, 'progress.json')), 'progres game sendiri tidak tersentuh');
  assert.equal((await get('insights')).body.games, 0);
});
test('tidak ada soal di fase itu: disampaikan sebagai galat', async () => {
  const { status, body } = await post('drill', { phase: 'endgame' });
  assert.equal(status, 502); assert.match(body.error, /Belum menemukan soal/);
});
test('materi yang tidak dikenal ditolak', async () => {
  assert.equal((await post('drill', { phase: 'x' })).status, 400); assert.equal((await get('puzzles/x')).status, 400);
});
