// Main lawan Stockfish: aturan game, lalu alur lengkap lewat server sungguhan.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Versus, outcome, replay, undoCount } from '../server/versus.js';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), MATE = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
let proc, dir;
const get = async (path) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`); return { status: r.status, body: await r.json() }; };
const post = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-vs-'));
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: '2000', COACH: 'off', CHESS_API: 'http://127.0.0.1:1' }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
});
after(async () => { proc?.kill(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('hasil dibaca dari sudut pandang pemain', () => {
  assert.deepEqual(outcome(replay(MATE), 'w'), { result: 'loss', reason: 'skakmat' });
  assert.deepEqual(outcome(replay(MATE), 'b'), { result: 'win', reason: 'skakmat' });
  const back = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
  assert.equal(outcome(replay(back), 'w'), null);
  assert.deepEqual(outcome(replay([...back, ...back]), 'w'), { result: 'draw', reason: 'pengulangan' });
});
test('urungkan selalu kembali ke giliran pemain', () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => undoCount(n, 'w')), [0, 1, 2, 1]);
  assert.deepEqual([0, 1, 2, 3, 4].map((n) => undoCount(n, 'b')), [0, 0, 1, 2, 1]);
});
test('langkah pemain tetap tersimpan kalau engine gagal, dan balasan bisa diminta lagi', async () => {
  let broken = true;
  const vs = new Versus(dir, 'murid', async () => { if (broken) throw new Error('mati'); return 'e7e5'; }), { id } = await vs.create(1500, 'w');
  await vs.act(id, 'move', 'e2e4');
  await assert.rejects(vs.act(id, 'reply'), /mati/);
  assert.deepEqual((await vs.get(id)).san, ['e4']);
  broken = false;
  // Dua permintaan balasan sekaligus hanya menghasilkan satu langkah.
  await Promise.all([vs.act(id, 'reply'), vs.act(id, 'reply')]);
  assert.deepEqual((await vs.get(id)).san, ['e4', 'e5']);
  await vs.act(id, 'resign');
});
test('Elo dan warna di luar pilihan ditolak', async () => {
  for (const b of [{ elo: 1319, color: 'w' }, { elo: 3191, color: 'w' }, { elo: '1500\nquit', color: 'w' }, { elo: 1500, color: 'x' }]) assert.equal((await post('vs', b)).status, 400);
});
test('bermain, urungkan, menyerah, lalu direview tanpa masuk Pola', async () => {
  const { body: g } = await post('vs', { elo: 1320, color: 'w' }), at = 'vs/' + g.id;
  assert.equal((await post(at, { act: 'move', move: 'e2e5' })).status, 400);
  assert.equal((await post(at, { act: 'move', move: 'e2e4' })).body.turn, 'b');
  assert.equal((await post(at, { act: 'move', move: 'e7e5' })).status, 409, 'giliran Stockfish');
  assert.equal((await post(at, { act: 'reply' })).body.san.length, 2);
  assert.deepEqual((await post(at, { act: 'undo' })).body.san, []);
  await post(at, { act: 'move', move: 'd2d4' }); await post(at, { act: 'reply' });
  assert.equal((await get(at)).body.san[0], 'd4');
  const end = (await post(at, { act: 'resign' })).body;
  assert.equal(end.result, 'loss'); assert.equal((await post(at, { act: 'undo' })).status, 409);
  assert.match(await (await fetch(`http://localhost:${PORT}/api/analyze/${g.id}`)).text(), /"done"/);
  const { body: r } = await get('review/' + g.id);
  assert.equal(r.game.foe.rating, 1320); assert.equal(r.review.rows.length, 2);
  assert.equal((await get('insights')).body.games, 0);
  assert.notEqual((await get('vs')).body.find((x) => x.id === g.id).accuracy, null);
});
test('sebagai Hitam, Stockfish melangkah dulu; menyerah sebelum melangkah menghapus game', async () => {
  const { body: g } = await post('vs', { elo: 3190, color: 'b' }), at = 'vs/' + g.id;
  assert.equal((await post(at, { act: 'reply' })).body.turn, 'b');
  assert.deepEqual((await post(at, { act: 'resign' })).body, { gone: true });
  assert.equal((await get(at)).status, 404);
});
