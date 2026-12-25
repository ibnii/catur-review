// Tombol refresh lewat server sungguhan, dengan chess.com palsu di komputer ini.
import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort();
const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const game = (n, rules = 'chess') => ({ uuid: uuid(n), rules, pgn: '1. e4 e5 1-0', url: '', time_class: 'rapid', time_control: '600', end_time: n, eco: '',
  white: { username: 'murid', rating: 900, result: 'win' }, black: { username: 'lawan', rating: 900, result: 'resigned' } });
let fake, proc, dir, remote;
const get = async (path) => (await fetch(`http://localhost:${PORT}/api/${path}`)).json();
const ids = async (month) => (await get('games?month=' + month)).map((g) => g.id);
const refresh = async () => { const r = await fetch(`http://localhost:${PORT}/api/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); return { status: r.status, body: await r.json() }; };

before(async () => {
  fake = http.createServer((req, res) => {
    const base = '/pub/player/murid', host = `http://localhost:${fake.address().port}`, m = req.url.match(/games\/(\d{4}\/\d{2})$/)?.[1];
    const data = req.url === base + '/stats' ? { chess_rapid: { last: { rating: remote.rating } } }
      : req.url === base + '/games/archives' ? { archives: Object.keys(remote.months).sort().map((k) => `${host}/pub/player/${remote.name}/games/${k}`) }
      : remote.months[m] && { games: remote.months[m] };
    res.writeHead(remote.down ? 503 : data ? 200 : 404, { 'Content-Type': 'application/json' }).end(JSON.stringify(data ?? {}));
  });
  await new Promise((ok) => fake.listen(0, '127.0.0.1', ok));
});
// Tiap test mulai dari server dan simpanan baru, dengan satu game yang sudah pernah tampil.
beforeEach(async () => {
  proc?.kill(); if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  remote = { name: 'murid', rating: 900, down: false, months: { '2026/12': [game(1)] } };
  dir = await mkdtemp(join(tmpdir(), 'catur-refresh-'));
  if (proc && proc.exitCode === null && proc.signalCode === null) await new Promise((ok) => proc.once('exit', ok));
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, CHESS_USER: 'murid', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
  assert.equal((await get('profile')).rapid.now, 900); assert.deepEqual(await ids('2026/12'), [uuid(1)]);
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('game dan rating baru langsung terambil walau data lama belum semenit', async () => {
  remote.months['2026/12'].push(game(2)); remote.rating = 912;
  assert.deepEqual(await ids('2026/12'), [uuid(1)], 'tanpa refresh masih data lama');
  const { status, body } = await refresh();
  assert.equal(status, 200); assert.deepEqual(body.added, [uuid(2)]); assert.equal(body.profile.rapid.now, 912);
  assert.deepEqual(await ids('2026/12'), [uuid(2), uuid(1)]);
});
test('tidak ada game baru', async () => {
  assert.deepEqual((await refresh()).body.added, []);
});
test('varian catur tidak dihitung, karena tidak tampil di daftar', async () => {
  remote.months['2026/12'].push(game(2, 'chess960'));
  assert.deepEqual((await refresh()).body.added, []);
});
test('pergantian bulan: game di akhir bulan lama ikut terhitung', async () => {
  remote.months['2026/12'].push(game(2)); remote.months['2027/01'] = [game(3)];
  const { body } = await refresh();
  assert.deepEqual(body.added.sort(), [uuid(2), uuid(3)]); assert.equal(body.profile.months[0], '2027/01');
});
test('alamat bulan dari chess.com boleh beda penulisan, misalnya huruf besar di username', async () => {
  remote.name = 'Murid'; remote.months['2026/12'].push(game(2));
  assert.deepEqual((await refresh()).body.added, [uuid(2)]);
  assert.deepEqual(await ids('2026/12'), [uuid(2), uuid(1)]);
});
test('chess.com gagal: disampaikan sebagai galat, dan daftar lama tetap ada', async () => {
  remote.down = true;
  const { status, body } = await refresh();
  assert.equal(status, 502); assert.match(body.error, /chess\.com/);
  assert.deepEqual(await ids('2026/12'), [uuid(1)]);
});
