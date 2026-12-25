// Halaman sungguhan di jsdom, disambungkan ke server sungguhan dengan chess.com dan Claude palsu.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEEP_VERSION } from '../server/deepen.js';
import { openDom, press, until } from '../scripts/dom.mjs';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const remote = (n, pgn) => ({ uuid: uuid(n), rules: 'chess', pgn, url: '', time_class: 'rapid', time_control: '600', end_time: n, eco: '',
  white: { username: 'murid', rating: 900, result: 'win' }, black: { username: `lawan${n}`, rating: 900, result: 'resigned' } });
// Game 3 catatannya rusak: analisisnya pasti gagal.
const GAMES = [remote(2, '1. e4 e5 1-0'), remote(3, '1. e4 e5 2. Ke5 1-0')];
let fake, proc, dir;
const $ = (s) => document.querySelector(s), toast = () => $('#toast').textContent;
const open = async (hash, ready) => { location.hash = hash; return until(() => $(ready), `${hash} (${ready})`); };
const calls = async () => (await readFile(join(dir, 'calls'), 'utf8').catch(() => '')).split('\n').filter(Boolean);

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-halaman-')); await mkdir(join(dir, 'analysis'));
  fake = http.createServer((req, res) => {
    const data = req.url.endsWith('/stats') ? { chess_rapid: { last: { rating: 900 }, best: { rating: 950 } } } : req.url.endsWith('/games/archives') ? { archives: ['https://api.chess.com/pub/player/murid/games/2026/12'] } : req.url.endsWith('/2026/12') && { games: GAMES };
    res.writeHead(data ? 200 : 404).end(JSON.stringify(data || {}));
  }).listen(0, '127.0.0.1');
  await once(fake, 'listening');
  // 1. e4 e5 2. Qh5 Ke7?? 3. Qxe5#, murid Hitam: satu momen penting di ply 4.
  const line = (cp, ...pv) => ({ cp, pv }), pos = (...lines) => ({ depth: 20, lines }), side = { name: 'x', rating: 900 };
  const evals = [pos(line(30, 'e2e4')), pos(line(30, 'e7e5')), pos(line(30, 'g1f3', 'b8c6')), pos(line(0, 'b8c6', 'f1c4', 'g7g6'), line(-5, 'g8f6')), pos({ mate: 1, pv: ['h5e5'] }), { depth: 0, over: 'mate', lines: [{ winner: 'w', pv: [] }] }];
  for (const n of [8, 9]) await writeFile(join(dir, 'analysis', `${uuid(n)}.json`), JSON.stringify({ game: { id: uuid(n), pgn: '1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0', color: 'b', result: 'loss', tc: '600', type: 'rapid', end: n, me: side, foe: side, opening: '', reason: 'skakmat' }, nodes: 1, evals, deep: DEEP_VERSION }));
  const claude = join(dir, 'claude'), move = JSON.stringify({ moves: { 4: { text: 'Rajamu ke e7, lalu Qxe5# langsung skakmat.', lesson: '' } } });
  await writeFile(claude, `#!${process.execPath}
const sys = process.argv[process.argv.indexOf('--system-prompt') + 1];
process.stdin.resume().on('end', () => { require('fs').appendFileSync(${JSON.stringify(join(dir, 'calls'))}, 'x\\n'); console.log(JSON.stringify({ is_error: false, result: sys.includes('inti pelajaran game') ? '{"summary":"Awas Qxe5#."}' : ${JSON.stringify(move)} })); });
`, { mode: 0o755 });
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 5000, COACH: '', CLAUDE_BIN: claude, CHESS_USER: 'murid', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
  await openDom({ server: `http://localhost:${PORT}`, hash: '#/' });
  await import('../public/js/app.js');
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); window.close(); });

test('menu menandai halaman yang sedang dibuka untuk pembaca layar', async () => {
  await until(() => $('.game'), 'daftar game');
  const now = () => [...document.querySelectorAll('#nav [aria-current]')].map((a) => [a.dataset.k, a.getAttribute('aria-current')]);
  assert.deepEqual(now(), [['home', 'page']]);
  await open('#/pola', '.part'); assert.deepEqual(now(), [['pola', 'page']]);
});
test('analisis banyak game melaporkan yang gagal, bukan menyebut semuanya selesai', async () => {
  await open('#/', '.game'); $('#many').click();
  await until(() => $('#many').textContent === 'Analisis 10 terbaru' && toast(), 'analisis selesai');
  assert.match(toast(), /1 game selesai/); assert.match(toast(), /1 gagal/);
  await until(() => document.querySelectorAll('.game .acc b').length === 1, 'akurasi tampil');
});
test('Spasi menekan tombol yang dipilih dengan Tab, tetapi sesudah klik mouse tetap memutar game', async () => {
  const auto = () => $('[data-a=auto]').getAttribute('aria-label');
  await open(`#/review/${uuid(9)}/2`, '.actions [data-a=key]');
  const key = () => $('.actions [data-a=key]');
  press('Tab'); key().focus();
  assert.equal(press(' '), true, 'browser boleh menekan tombolnya'); assert.equal(auto(), 'Putar otomatis');
  // Klik mouse meninggalkan fokus di tombolnya. Browser menganggapnya :focus-visible begitu ada tombol keyboard yang ditekan.
  key().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })); key().focus();
  assert.equal(press(' '), false); assert.equal(auto(), 'Jeda'); press(' ');
});
test('Claude otomatis dimatikan: game dibuka tanpa memakai kuota, dan bisa diminta', async () => {
  await until(async () => (await calls()).length === 3, 'Claude selesai di test sebelumnya');
  $('#ai').click(); await until(() => $('#ai').getAttribute('aria-pressed') === 'false', 'setelan tersimpan');
  await open(`#/review/${uuid(8)}`, '.extra [data-a=claude]'); await new Promise((r) => setTimeout(r, 200));
  assert.equal((await calls()).length, 3, 'tidak ada panggilan baru');
  $('.extra [data-a=claude]').click();
  await until(() => /Awas Qxe5#/.test($('.say').textContent), 'ringkasan Claude'); assert.equal((await calls()).length, 6);
});
