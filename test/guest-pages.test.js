// Halaman game orang lain dan baris pemain di Latihan, dibuka di jsdom dengan server sungguhan dan chess.com palsu.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEEP_VERSION } from '../server/deepen.js';
import { openDom, until } from '../scripts/dom.mjs';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`, PGN = '1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0';
const raw = (n, white, black) => ({ uuid: uuid(n), rules: 'chess', pgn: PGN, url: `https://www.chess.com/game/live/${n}`, time_class: 'blitz', time_control: '180', end_time: Date.UTC(2026, 11, 5) / 1000, eco: '', white: { username: white, rating: 2000, result: 'win' }, black: { username: black, rating: 2100, result: 'checkmated' } });
const GAMES = { hikaru: [raw(1, 'Alfa', 'Hikaru'), raw(2, 'Hikaru', 'Bravo')], murid: [raw(3, 'Alfa', 'Murid')], kosong: null };
let fake, proc, dir;
const $ = (s) => document.querySelector(s), text = (s) => $(s)?.textContent ?? '';
const go = async (hash, ready) => { location.hash = hash; return until(() => $(ready), `${hash} (${ready})`); };
const open = (value) => { $('#target').value = value; $('.open button').click(); };

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-tamu-')); await mkdir(join(dir, 'analysis'));
  fake = http.createServer((req, res) => {
    const [, no] = req.url.match(/^\/callback\/live\/game\/(\d+)$/) ?? [], [, name, rest] = req.url.match(/^\/pub\/player\/([^/]+)\/?(.*)$/) ?? [];
    const list = GAMES[name], data = no === '1' ? { game: { uuid: uuid(1), type: 'chess', isFinished: true, endTime: raw(1).end_time, pgnHeaders: { White: 'Alfa', Black: 'Hikaru' } } }
      : list === undefined ? null : !rest ? { url: `https://www.chess.com/member/${name[0].toUpperCase()}${name.slice(1)}` } : rest === 'stats' ? { chess_blitz: { last: { rating: 2100 }, best: { rating: 2200 } } }
      : rest === 'games/archives' ? { archives: list ? [`https://api.chess.com/pub/player/${name}/games/2026/12`] : [] } : { games: list };
    res.writeHead(data ? 200 : 404).end(JSON.stringify(data ?? {}));
  }).listen(0, '127.0.0.1');
  await once(fake, 'listening');
  const line = (cp, ...pv) => ({ cp, pv }), pos = (...lines) => ({ depth: 20, lines });
  const evals = [pos(line(30, 'e2e4')), pos(line(30, 'e7e5')), pos(line(30, 'g1f3', 'b8c6')), pos(line(0, 'b8c6', 'f1c4', 'g7g6'), line(-5, 'g8f6')), pos({ mate: 1, pv: ['h5e5'] }), { depth: 0, over: 'mate', lines: [{ winner: 'w', pv: [] }] }];
  await writeFile(join(dir, 'analysis', `${uuid(1)}.json`), JSON.stringify({ game: { src: 'lain', id: uuid(1), pgn: PGN, color: 'w', result: 'win', tc: '180', type: 'blitz', end: 1, me: { name: 'Alfa', rating: 2000 }, foe: { name: 'Hikaru', rating: 2100 }, opening: '', reason: 'skakmat' }, nodes: 1, evals, deep: DEEP_VERSION }));
  // Soal mid game: Hitam yang jalan, dan pemain top yang memegang Hitam adalah Hikaru.
  const fen = '4k3/3n3p/8/8/8/8/4B3/4K3 b - - 0 1';
  await writeFile(join(dir, 'top.json'), JSON.stringify({ games: [], puzzles: [{ id: `${uuid(9)}:30`, phase: 'middlegame', fen, color: 'b', played: 'h6', playedUci: 'h7h6', threat: null, label: 'mistake', why: 'Sebab.', tip: '', by: 'engine', best: { uci: 'e8e7', san: ['Ke7'], pv: ['e8e7'], aim: null }, reply: { san: ['Bb5'], pv: ['e2b5'], aim: null }, loss: 0.2,
    game: { url: 'https://www.chess.com/game/live/9', type: 'blitz', tc: '180', end: 1, white: { name: 'Alfa', rating: 2700 }, black: { name: 'Hikaru', rating: 3400 } } }] }));
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 5000, COACH: 'off', CHESS_USER: 'murid', CHESS_SITE: '', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
  await openDom({ server: `http://localhost:${PORT}`, hash: '#/' });
  await import('../public/js/app.js');
  await until(() => $('.game'), 'daftar game');
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); window.close(); });

test('isian yang salah dijelaskan di bawah kotaknya, dan isinya tidak hilang', async () => {
  open('https://lichess.org/abc'); await until(() => /chess\.com/.test(text('.open .warn')), 'pesan salah');
  assert.equal($('#target').value, 'https://lichess.org/abc'); assert.equal($('.open button').disabled, false); assert.equal(location.hash, '#/');
  open('tidak-ada'); await until(() => /tidak-ada.*tidak ditemukan/.test(text('.open .warn')), 'pemain tidak ada');
});
test('link game membuka review netral: nama tiap pemain di sisi papannya, dan ikut pindah saat papan dibalik', async () => {
  open('Lihat game ini https://www.chess.com/game/live/1'); await until(() => $('.sum'), 'review');
  assert.equal(location.hash, `#/review/${uuid(1)}`);
  const sides = () => [text('.player.foe b'), text('.player.me b')];
  assert.deepEqual(sides(), ['Hikaru', 'Alfa'], 'Hitam di atas, Putih di bawah');
  assert.ok($('.player.foe .ava.b') && $('.player.me .ava.w'));
  assert.deepEqual([...document.querySelectorAll('.ringstat span')].map((x) => x.textContent), ['Alfa', 'Hikaru']);
  await until(() => /Alfa menang/.test(text('.coachbox .head')) && /Hikaru membuat 1 kesalahan/.test(text('.say')), 'ringkasan');
  assert.doesNotMatch($('#view').textContent, /\bkamu\b/i);
  const flip = $('[data-a=flip]'), label = () => [flip.textContent.trim(), flip.getAttribute('aria-label'), flip.title];
  assert.deepEqual(label(), ['Lihat dari sisi Hitam', 'Lihat dari sisi Hitam', 'Lihat dari sisi Hitam (F)']);
  flip.click(); assert.deepEqual(sides(), ['Alfa', 'Hikaru']); assert.equal(label()[0], 'Lihat dari sisi Putih'); assert.equal(label()[1], 'Lihat dari sisi Putih');
  flip.click(); assert.deepEqual(sides(), ['Hikaru', 'Alfa']); assert.equal(label()[0], 'Lihat dari sisi Hitam');
  await go(`#/review/${uuid(1)}/4`, '.actions [data-a=retry]'); assert.match(text('.say'), /Alfa/); assert.doesNotMatch(text('.say'), /\bkamu|lawanmu|\bHitam\b/i);
  $('.actions [data-a=retry]').click(); await until(() => /Di sini Hikaru main Ke7/.test(text('.say')), 'coba lagi');
});
test('username membuka daftar game pemain itu dari sudut pandangnya', async () => {
  await go('#/', '.open'); open('Hikaru'); await until(() => /Hikaru/.test(text('h1')) && $('.game'), 'halaman pemain');
  assert.equal(location.hash, '#/pemain/hikaru'); assert.equal($('#refresh'), null); assert.equal($('#many'), null);
  const rows = [...document.querySelectorAll('.game')].map((g) => [g.querySelector('.disc').className, g.querySelector('.who b').textContent, g.querySelector('.res').firstChild.textContent]);
  assert.deepEqual(rows, [['disc w', 'Bravo', 'Menang'], ['disc b', 'Alfa', 'Kalah']]);
  assert.match($('.disc').title, /^Hikaru main putih/); assert.equal($('#nav [aria-current]').dataset.k, 'home');
  await go('#/pemain/kosong', '.empty'); assert.match(text('.empty'), /belum punya game/i);
});
test('username sendiri tidak membuka halaman pemain lain', async () => {
  await go('#/', '#many'); open('murid'); await until(() => /akunmu/.test(text('#toast')), 'pesan'); assert.equal(location.hash, '#/');
});
test('Latihan: nama pemain di sisi warnanya, dan tanda giliran di baris yang jalan', async () => {
  await go('#/latihan/middlegame', '.player.me .pinfo');
  assert.match(text('.player.me'), /Hikaru 3400/); assert.match(text('.player.foe'), /Alfa 2700/);
  assert.ok($('.player.me .ava.b') && $('.player.foe .ava.w'));
  assert.equal(text('.player.me .turn'), 'Giliran Hitam'); assert.equal($('.player.foe .turn'), null); assert.match(text('.drillbar'), /blitz/);
  $('[data-a=show]').click(); await until(() => $('.player.foe .turn'), 'giliran berpindah');
  assert.equal(text('.player.foe .turn'), 'Giliran Putih'); assert.equal($('.player.me .turn'), null);
});
