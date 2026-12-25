// Game orang lain lewat link atau username, di server sungguhan dengan chess.com palsu di komputer ini.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const TRAP = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
const at = (y, m, d) => Date.UTC(y, m - 1, d) / 1000;
/** Satu game: `n` = UUID, `no` = nomor di link. */
const game = (n, no, white, black, { type = 'live', end = at(2026, 12, 5), pgn = TRAP, rules = 'chess' } = {}) => ({ uuid: uuid(n), rules, pgn, url: `https://www.chess.com/game/${type}/${no}`, time_class: type === 'daily' ? 'daily' : 'blitz', time_control: type === 'daily' ? '1/86400' : '180', end_time: end, eco: '',
  white: { username: white, rating: 2000, result: 'checkmated' }, black: { username: black, rating: 2100, result: 'win' } });
const A = game(1, 501, 'Alfa', 'Bravo'), B = game(2, 501, 'Alfa', 'Charlie', { type: 'daily', end: at(2026, 11, 7) }), MINE = game(3, 503, 'Alfa', 'Murid'), VAR = game(4, 504, 'Alfa', 'Bravo', { rules: 'chess960' });
// 505 masih berjalan, 506 baru selesai dan belum masuk arsip, 507 arsipnya ditutup untuk Putih.
const LATE = game(6, 506, 'Alfa', 'Bravo', { end: at(2026, 12, 20) }), HALF = game(7, 507, 'Hilang', 'Bravo');
const ARCHIVE = { alfa: { '2026/11': [B], '2026/12': [A, MINE, VAR] }, bravo: { '2026/12': [A, HALF] }, murid: { '2026/12': [MINE] }, kosong: {} };
const SITE = [[A, 'live'], [B, 'daily'], [MINE, 'live'], [VAR, 'live'], [LATE, 'live'], [HALF, 'live']];
let fake, proc, dir, asked = [], down = false;
const call = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}); return { status: r.status, body: await r.json() }; };
const open = (text) => call('open', { text });
const analyse = async (id) => (await (await fetch(`http://localhost:${PORT}/api/analyze/${id}`)).text()).trim().split('\n\n').map((l) => JSON.parse(l.slice(6)));

function reply(url) {
  const [, kind, no] = url.match(/^\/callback\/(live|daily)\/game\/(.+)$/) ?? [];
  if (kind) {
    if (no === '505') return { game: { id: 505, uuid: uuid(5), type: 'chess', typeName: 'Standard Chess', isFinished: false, pgnHeaders: { White: 'Alfa', Black: 'Bravo' } } };
    const [g] = SITE.find(([g, k]) => k === kind && (g.url.endsWith('/' + no) || g.uuid === no)) ?? [];
    return g && { game: { id: +no, uuid: g.uuid, type: g.rules, typeName: g.rules === 'chess' ? 'Standard Chess' : 'Chess960', isFinished: true, endTime: g.end_time, pgnHeaders: { White: g.white.username, Black: g.black.username } } };
  }
  const [, name, rest] = url.match(/^\/pub\/player\/([^/]+)\/?(.*)$/) ?? [], months = ARCHIVE[name];
  if (!months) return null;
  if (!rest) return { username: name, url: `https://www.chess.com/member/${name[0].toUpperCase()}${name.slice(1)}` };
  if (rest === 'stats') return { chess_blitz: { last: { rating: 2000 }, best: { rating: 2050 } } };
  if (rest === 'games/archives') return { archives: Object.keys(months).map((m) => `https://api.chess.com/pub/player/${name}/games/${m}`) };
  return months[rest.replace('games/', '')] && { games: months[rest.replace('games/', '')] };
}
async function start() {
  if (proc) { proc.kill(); await once(proc, 'exit'); }
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 20000, COACH: 'off', CHESS_USER: 'murid', CHESS_SITE: '', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
}
before(async () => {
  fake = http.createServer((req, res) => {
    asked.push(req.url);
    if (down && req.url.startsWith('/callback/')) return res.writeHead(403).end('<html>');
    const data = reply(req.url); res.writeHead(data ? 200 : 404).end(JSON.stringify(data ?? {}));
  }).listen(0, '127.0.0.1');
  await once(fake, 'listening'); dir = await mkdtemp(join(tmpdir(), 'catur-lain-')); await start();
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('nomor yang sama bisa dua game berbeda: jenis di link yang menentukan', async () => {
  assert.deepEqual(await open('https://www.chess.com/game/live/501'), { status: 200, body: { kind: 'game', id: uuid(1) } });
  assert.deepEqual((await open('https://www.chess.com/game/daily/501')).body, { kind: 'game', id: uuid(2) });
});
test('game orang lain direview netral: Putih di bawah, dan kesalahan kedua pemain ikut dihitung', async () => {
  const [first, ...rest] = await analyse(uuid(1)); assert.equal(rest.at(-1).type, 'done');
  assert.deepEqual(first.game, { src: 'lain', color: 'w', me: { name: 'Alfa', rating: 2000 }, foe: { name: 'Bravo', rating: 2100 } });
  const { game: g, review } = (await call('review/' + uuid(1))).body;
  assert.deepEqual([g.src, g.color, g.me.name, g.foe.name, g.result], ['lain', 'w', 'Alfa', 'Bravo', 'loss']);
  assert.ok(review.rows.length === 14 && review.rows.every((r) => r.coach.text));
});
test('game orang lain tidak masuk Pola dan Latihan; game sendiri lewat link tetap masuk', async () => {
  assert.deepEqual([(await call('insights')).body.games, (await call('puzzles')).body.puzzles], [0, []]);
  assert.deepEqual((await open('https://www.chess.com/game/live/503')).body, { kind: 'game', id: uuid(3) });
  await analyse(uuid(3));
  const { game: g } = (await call('review/' + uuid(3))).body;
  assert.deepEqual([g.src, g.color, g.me.name, g.result], [undefined, 'b', 'Murid', 'win']);
  assert.equal((await call('insights')).body.games, 1);
});
test('daftar game pemain lain memakai sudut pandang pemain itu, dengan akurasinya', async () => {
  assert.deepEqual((await open('https://www.chess.com/member/Bravo')).body, { kind: 'player', user: 'bravo', own: false });
  assert.deepEqual((await open('MURID')).body, { kind: 'player', user: 'murid', own: true });
  const { body: p } = await call('player/bravo');
  assert.deepEqual([p.user, p.blitz.now, p.months], ['Bravo', 2000, ['2026/12']]);
  const mine = (await call('games?month=2026/12&user=bravo')).body.find((g) => g.id === uuid(1)), his = (await call('games?month=2026/12&user=alfa')).body.find((g) => g.id === uuid(1));
  assert.deepEqual([mine.color, mine.result, mine.foe.name], ['b', 'win', 'Alfa']); assert.deepEqual([his.color, his.result, his.foe.name], ['w', 'loss', 'Bravo']);
  const { review } = (await call('review/' + uuid(1))).body;
  assert.deepEqual([his.accuracy, mine.accuracy], [review.white.accuracy, review.black.accuracy]);
  assert.deepEqual((await readdir(join(dir, 'archive'))).length, 1, 'arsip pemain lain tidak disimpan ke disk, hanya arsip user sendiri');
});
test('yang tidak bisa dibuka dijelaskan sebabnya', async () => {
  for (const [text, status, why] of [['https://www.chess.com/game/live/505', 409, /belum selesai/], ['https://www.chess.com/game/live/504', 422, /Chess960/], ['https://www.chess.com/game/live/506', 409, /beberapa menit lagi/], ['https://www.chess.com/game/live/999', 404, /Game tidak ditemukan/], ['tidak-ada', 404, /tidak-ada.*tidak ditemukan/], ['https://lichess.org/x', 400, /chess\.com/]]) {
    const { status: s, body } = await open(text); assert.equal(s, status, text); assert.match(body.error, why);
  }
  down = true; const { status, body } = await open('https://www.chess.com/game/live/501'); down = false;
  assert.equal(status, 502); assert.match(body.error, /username/, 'jalan lain disebutkan');
});
test('arsip Putih tidak ada: gamenya diambil dari arsip Hitam', async () => {
  assert.deepEqual((await open('https://www.chess.com/game/live/507')).body, { kind: 'game', id: uuid(7) });
});
test('review yang belum dianalisis tetap terbuka sesudah server dinyalakan ulang', async () => {
  await start();
  const [first] = await analyse(uuid(2)); assert.equal(first.type, 'start', first.message); assert.equal(first.game.foe.name, 'Charlie');
  assert.equal((await analyse(uuid(99)))[0].message, 'Game tidak ditemukan di chess.com. Cek lagi linknya.');
});
