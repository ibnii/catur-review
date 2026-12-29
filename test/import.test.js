// Import PGN di server sungguhan, dengan chess.com palsu di komputer ini.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), OWN = '00000000-0000-0000-0000-000000000003';
const MOVES = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3#';
const pgn = (white, black, tail = '0-1', more = '') => `[White "${white}"]\n[Black "${black}"]\n${more}\n${MOVES} ${tail}`;
let fake, proc, dir;
const call = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}); return { status: r.status, body: await r.json() }; };
const add = async (text, side) => { const r = await call('pgn', { text, side }); assert.equal(r.status, 200, r.body.error); return r.body.id; };
const analyse = async (id) => (await (await fetch(`http://localhost:${PORT}/api/analyze/${id}`)).text()).trim().split('\n\n').map((l) => JSON.parse(l.slice(6)));
const review = async (id) => { assert.equal((await analyse(id)).at(-1).type, 'done'); return (await call('review/' + id)).body; };
const counted = async () => [(await call('insights')).body.games, (await call('puzzles')).body.puzzles.length > 0];
async function start() {
  if (proc) { proc.kill(); await once(proc, 'exit'); }
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 20000, COACH: 'off', CHESS_USER: 'murid', CHESS_SITE: '', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
}
before(async () => {
  const end = Date.UTC(2026, 11, 5) / 1000, own = { uuid: OWN, rules: 'chess', pgn: pgn('Alfa', 'Murid'), url: '', time_class: 'blitz', time_control: '180', end_time: end, eco: '', white: { username: 'Alfa', rating: 1, result: 'checkmated' }, black: { username: 'Murid', rating: 1, result: 'win' } };
  fake = http.createServer((req, res) => {
    const data = req.url === '/callback/live/game/503' ? { game: { uuid: OWN, type: 'chess', isFinished: true, endTime: end, pgnHeaders: { White: 'Alfa', Black: 'Murid' } } } : req.url === '/pub/player/murid/games/2026/12' ? { games: [own] } : null;
    res.writeHead(data ? 200 : 404).end(JSON.stringify(data ?? {}));
  }).listen(0, '127.0.0.1');
  await once(fake, 'listening'); dir = await mkdtemp(join(tmpdir(), 'catur-pgn-')); await start();
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('game orang lain netral dan tidak dihitung; ganti sisi memindahkannya ke Pola dan Latihan, bukan menggandakan', async () => {
  const id = await add(pgn('Alfa', 'Bravo'), 'lain'), r = await review(id);
  assert.deepEqual([r.game.src, r.game.me.name, r.game.result, r.review.rows.length], ['lain', 'Alfa', 'loss', 14]);
  assert.match(r.brief, /^Bravo menang karena skakmat/); assert.deepEqual(await counted(), [0, false]);
  await mkdir(join(dir, 'coach'), { recursive: true }); await writeFile(join(dir, 'coach', `${id}.json`), '{"summary":"lama","moves":{}}');
  assert.equal(await add(pgn('Alfa', 'Bravo'), 'w'), id);
  await assert.rejects(access(join(dir, 'coach', `${id}.json`)), 'penjelasan untuk sisi lama dibuang');
  const mine = await review(id);
  assert.deepEqual([mine.game.src, mine.game.color, mine.summary], ['pgn', 'w', null]); assert.match(mine.brief, /^Kamu kalah/);
  assert.deepEqual(await counted(), [1, true]);
  const { body } = await call('pgn'); assert.equal(body.length, 1); assert.deepEqual([body[0].moves, body[0].pgn, typeof body[0].accuracy], [7, undefined, 'number']);
  await add(pgn('Alfa', 'Bravo'), 'lain'); await review(id); assert.deepEqual(await counted(), [0, false]);
});
test('hasil dan tanggal yang kosong tidak merusak review atau Pola', async () => {
  const guest = await review(await add('1. e4 e5 2. Nf3', 'lain')); assert.match(guest.brief, /^Hasil game ini tidak tercatat\./);
  const mine = await review(await add('1. d4 d5 2. c4', 'w')); assert.equal(mine.game.result, null); assert.match(mine.brief, /^Hasil game ini tidak tercatat\./);
  const { body } = await call('insights'); assert.equal(body.games, 1); assert.deepEqual([body.openings[0].win, body.openings[0].draw, body.openings[0].loss], [0, 0, 0]);
});
test('PGN chess.com milik sendiri membuka game aslinya; kalau chess.com gagal, tetap diimpor', async () => {
  assert.equal(await add(pgn('Alfa', 'Murid', '0-1', '[Link "https://www.chess.com/game/live/503"]\n'), 'b'), OWN);
  const id = await add(pgn('Alfa', 'Murid', '0-1', '[Link "https://www.chess.com/game/live/999"]\n'), 'b');
  assert.notEqual(id, OWN); assert.equal((await call('pgn')).body[0].id, id);
});
test('game import yang belum dianalisis tetap ada sesudah server dinyalakan ulang', async () => {
  const id = await add('1. c4 e5 *', 'lain'); await start(); assert.equal((await review(id)).game.id, id);
});
test('PGN yang salah dijelaskan', async () => {
  const { status, body } = await call('pgn', { text: '1. e4 e5 2. Ke3', side: 'w' }); assert.equal(status, 400); assert.match(body.error, /Ke3/);
  assert.equal((await call('pgn', { text: '1. e4' })).status, 400); assert.equal((await call('pgn', {})).status, 400);
});
