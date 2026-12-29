// Panel Import PGN di halaman Game, dibuka di jsdom dengan server sungguhan.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDom, until } from '../scripts/dom.mjs';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), $ = (s) => document.querySelector(s), text = (s) => $(s)?.textContent ?? '';
const one = (w, b, moves = '1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0') => `[White "${w}"]\n[Black "${b}"]\n[Result "1-0"]\n\n${moves}\n\n`;
const side = () => $('.import .chip[aria-pressed=true]').dataset.v, submit = () => $('.import form .btn:not(.ghost)').click();
const paste = (s) => { $('#pgn').value = s; $('#pgn').dispatchEvent(new window.Event('input')); };
let fake, proc, dir;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-impor-'));
  fake = http.createServer((req, res) => res.end(JSON.stringify(req.url.endsWith('/stats') ? {} : req.url.endsWith('/archives') ? { archives: ['https://x/pub/player/murid/games/2026/12'] } : { games: [] }))).listen(0, '127.0.0.1');
  await once(fake, 'listening');
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, NODES: 5000, COACH: 'off', CHESS_USER: 'murid', CHESS_SITE: '', CHESS_API: `http://localhost:${fake.address().port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
  await once(proc.stdout, 'data');
  const w = await openDom({ server: `http://localhost:${PORT}` }); globalThis.EventSource = class { constructor() {} close() {} }; w.EventSource = globalThis.EventSource;
  await import('../public/js/app.js'); await until(() => $('.import'), 'panel import');
});
after(async () => { proc?.kill(); fake?.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); window.close(); });

test('sisi mengikuti nama di PGN, dan memilih game lain menebak ulang', () => {
  assert.equal(side(), 'lain'); assert.equal($('.which').hidden, true); assert.equal(text('.imported'), '');
  paste(one('Ani', 'Murid')); assert.equal(side(), 'b'); assert.match(text('.import .note'), /ikut dihitung/);
  paste(one('Ani', 'Budi') + one('Murid', '<b>Cici</b>')); assert.equal(side(), 'lain'); assert.equal($('.which').hidden, false);
  assert.deepEqual([...$('#pgn-game').options].map((o) => o.textContent), ['1. Ani – Budi, 1-0', '2. Murid – <b>Cici</b>, 1-0']);
  $('#pgn-game').value = '1'; $('#pgn-game').dispatchEvent(new window.Event('change')); assert.equal(side(), 'w');
});
test('file Windows-1252 terbaca', async () => {
  const bytes = Uint8Array.from(one('Jos\u00e9', 'Budi'), (c) => c.charCodeAt(0));
  Object.defineProperty($('.import input[type=file]'), 'files', { value: [{ size: bytes.length, arrayBuffer: async () => bytes.buffer }], configurable: true });
  $('.import input[type=file]').dispatchEvent(new window.Event('change')); await until(() => /José/.test($('#pgn').value), 'isi file');
});
test('PGN salah dijelaskan tanpa menghapus isian; yang benar membuka review dan masuk daftar', async () => {
  paste('1. e4 e5 2. Ke3'); submit(); await until(() => /Ke3/.test(text('.import .warn')), 'pesan'); assert.equal($('#pgn').value, '1. e4 e5 2. Ke3');
  for (const n of [1, 2, 3, 4]) {
    paste(one('Murid', `Lawan${n}`)); submit(); await until(() => location.hash.startsWith('#/review/'), 'review');
    location.hash = '#/'; await until(() => $('.imported .game') && $('#pgn').value === '', 'daftar');
  }
  assert.equal(document.querySelectorAll('.imported .game').length, 3); assert.match(text('.imported .game'), /Lawan4.*Menang/s);
  $('.imported .more').click(); assert.equal(document.querySelectorAll('.imported .game').length, 4); assert.equal($('.imported .more'), null);
});
