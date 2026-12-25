// Menguji server sungguhan dengan Stockfish lokal, data sementara, dan Claude palsu.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort(), FOTO3 = '6k1/5p1p/p2p2p1/1p1P4/6n1/PPB5/1P2r1PP/1B5K w - - 0 1';
let proc, dir;
const post = async (path, data) => { const r = await fetch(`http://localhost:${PORT}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-'));
  const fake = join(dir, 'claude'), rows = ['......k.', '.....p.p', 'p..p..p.', '.p.P....', '......n.', 'PPB.....', '.P..r.PP', '.B.....K'];
  const reply = JSON.stringify({ type: 'result', is_error: false, result: JSON.stringify({ board: 'full', rows, bottom: 'w', last: ['h6', 'g4'], turn: null }) });
  // Claude palsu menolak kalau gambar tidak sampai utuh.
  await writeFile(fake, `#!${process.execPath}\nlet s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>{const b=JSON.parse(s).message.content[0];console.log('{"type":"system"}');console.log(b.source.data.length>=300000&&b.source.media_type==='image/jpeg'?${JSON.stringify(reply)}:'{"type":"result","is_error":true,"result":"gambar rusak"}');});\n`, { mode: 0o755 });
  proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, PORT, DATA_DIR: dir, CLAUDE_BIN: fake }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
});
after(async () => { proc?.kill(); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });

test('posisi bebas: tiga langkah terbaik dan evaluasi dari sisi Putih', async () => {
  const { status, body } = await post('position', { fen: FOTO3 });
  assert.equal(status, 200); assert.equal(body.lines.length, 3); assert.equal(new Set(body.lines.map((l) => l.uci)).size, 3);
  assert.ok(body.win < 0.25, 'Hitam unggul'); assert.ok(body.eval.cp < 0 || body.eval.mate < 0);
  assert.ok(body.lines[0].san.length > 1); assert.equal(body.over, null);
  assert.ok(body.lines[1].win >= body.lines[2].win, 'pilihan lain urut untuk Putih yang jalan');
});
test('mencoba langkah memberi posisi baru, label, dan evaluasi', async () => {
  const { body } = await post('position', { fen: FOTO3, move: 'h1g1' });
  assert.equal(body.move.san, 'Kg1'); assert.equal(body.fen.split(' ')[1], 'b'); assert.ok(body.move.label); assert.ok(body.lines.length);
});
test('skakmat tampil tanpa langkah', async () => {
  const { status, body } = await post('position', { fen: 'R5k1/5ppp/8/8/8/8/8/K7 b - - 0 1' });
  assert.equal(status, 200); assert.equal(body.over, 'mate'); assert.deepEqual(body.lines, []); assert.equal(body.win, 1);
});
test('posisi mustahil dan langkah ilegal ditolak sebelum sampai Stockfish', async () => {
  for (const fen of ['', 'x', '8/8/8/8/8/8/8/K7 w - - 0 1', 'r1b2b1r/pppk1q1p/2n1pnp1/1B1pN1B1/3P4/7Q/PPPK1PPP/RN5R w - - 0 1', 'k7/8/8/8/8/QQQQQQQQ/QQQQQQQQ/K7 w - - 0 1']) assert.equal((await post('position', { fen })).status, 400, fen);
  assert.equal((await post('position', { fen: FOTO3, move: 'h1h5' })).status, 400);
  assert.equal((await post('eval', { fen: 'x' })).status, 400);
});
test('evaluasi cepat untuk memutar varian', async () => {
  const { body } = await post('eval', { fen: FOTO3 }); assert.ok(body.win < 0.3); assert.ok('cp' in body.eval || 'mate' in body.eval);
});
test('foto lebih besar dari 100 KB sampai ke Claude dan dibaca', async () => {
  const { status, body } = await post('photo', { type: 'image/jpeg', data: 'A'.repeat(300000) });
  assert.equal(status, 200); assert.equal(body.placement, FOTO3.split(' ')[0]); assert.equal(body.turn, 'w'); assert.deepEqual(body.last, ['h6', 'g4']);
});
test('kiriman yang bukan foto ditolak', async () => {
  assert.equal((await post('photo', { type: 'image/svg+xml', data: 'AAAA' })).status, 415);
  assert.equal((await post('photo', { type: 'image/jpeg', data: '<svg>' })).status, 400);
  assert.equal((await post('check', { fen: 'A'.repeat(200000), move: '' })).status, 413);
});
