// Ringkasan per game: dihitung sekali lalu disimpan, supaya daftar game, Pola, dan Latihan tidak menyusun ulang semua review.
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReview } from '../server/classify.js';
import { Digests, digest, summarise } from '../server/digest.js';

let dir, built;
const build = async (id) => { built.push(id); return id === 'rusak' ? null : { id, end: +id.slice(1) }; };
const ids = async (d) => (await d.all()).map((x) => x.id);
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-ringkas-')); built = []; await mkdir(join(dir, 'analysis'));
  for (const id of ['g1', 'g2']) await writeFile(join(dir, 'analysis', `${id}.json`), '{}');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

test('dihitung sekali, juga sesudah server dinyalakan ulang', async () => {
  const d = new Digests(dir, build, 'v1');
  assert.deepEqual(await ids(d), ['g2', 'g1'], 'game terbaru dulu'); await d.all();
  assert.deepEqual(await ids(new Digests(dir, build, 'v1')), ['g2', 'g1']);
  assert.deepEqual(built.sort(), ['g1', 'g2']);
});
test('permintaan bersamaan tidak menghitung dua kali', async () => {
  const d = new Digests(dir, build, 'v1'); await Promise.all([d.all(), d.all()]);
  assert.equal(built.length, 2);
});
test('analisis yang ditulis ulang dan game baru dihitung lagi, yang lain tidak', async () => {
  const d = new Digests(dir, build, 'v1'); await d.all(); built = [];
  await utimes(join(dir, 'analysis', 'g1.json'), 1, 1); await writeFile(join(dir, 'analysis', 'g3.json'), '{}');
  assert.deepEqual(await ids(d), ['g3', 'g2', 'g1']); assert.deepEqual(built.sort(), ['g1', 'g3']);
});
test('aturan penilaian yang berubah membuat semua ringkasan dihitung lagi', async () => {
  await new Digests(dir, build, 'v1').all(); built = [];
  await new Digests(dir, build, 'v2').all(); assert.deepEqual(built.sort(), ['g1', 'g2']);
});
test('ringkasan rusak dihitung lagi, analisis yang tidak terbaca dilewati', async () => {
  await new Digests(dir, build, 'v1').all(); built = [];
  for (const f of await readdir(join(dir, 'ringkas'))) if (f.startsWith('g1')) await writeFile(join(dir, 'ringkas', f), '{"key"');
  await writeFile(join(dir, 'analysis', 'rusak.json'), '');
  assert.deepEqual(await ids(new Digests(dir, build, 'v1')), ['g2', 'g1']); assert.deepEqual(built.sort(), ['g1', 'rusak']);
});
test('belum ada analisis sama sekali', async () => {
  await rm(join(dir, 'analysis'), { recursive: true }); assert.deepEqual(await new Digests(dir, build, 'v1').all(), []);
});

// 1. e4 e5 2. Qh5 Ke7?? 3. Qxe5#, murid Hitam. Satu kesalahan: 2... Ke7 memberi skakmat.
const line = (cp, ...pv) => ({ cp, pv }), pos = (...lines) => ({ depth: 20, lines });
const EVALS = [pos(line(30, 'e2e4')), pos(line(30, 'e7e5')), pos(line(30, 'g1f3', 'b8c6')), pos(line(0, 'b8c6', 'f1c4', 'g7g6'), line(-5, 'g8f6')), pos({ mate: 1, pv: ['h5e5'] }), { depth: 0, over: 'mate', lines: [{ winner: 'w', pv: [] }] }];
const PGN = '1. e4 {[%clk 0:10:00]} e5 {[%clk 0:09:50]} 2. Qh5 {[%clk 0:09:58]} Ke7 {[%clk 0:01:00]} 3. Qxe5# {[%clk 0:09:50]} 1-0';
const game = (o) => ({ id: 'x', pgn: PGN, color: 'b', result: 'loss', tc: '600', type: 'rapid', end: 5, me: { name: 'aku' }, foe: { name: 'lawan' }, opening: '', ...o });
const make = (o) => { const g = game(o); return digest({ game: g, review: buildReview(g.pgn, EVALS, g.tc) }); };

test('ringkasan satu game memuat kesalahan murid saja', () => {
  const d = make(), [w] = d.wrong;
  assert.equal(d.wrong.length, 1); assert.deepEqual([w.id, w.ply, w.played, w.motif, w.best.san[0], w.last, w.drill], ['x:4', 4, 'Ke7', 'mate_allowed', 'Nc6', 'd1h5', true]);
  assert.ok(w.why.includes('Qxe5#')); assert.equal(w.by, 'engine');
  assert.deepEqual(d.counts, { book: 1, blunder: 1 });
  // Ke7 dipikir 8 menit 50 detik dan menyisakan 60 dari 600 detik.
  assert.deepEqual(d.phases.opening, { n: 1, bad: 1 }); assert.deepEqual(d.speed.slow, { n: 1, bad: 1 }); assert.deepEqual(d.clock, { low: { n: 1, bad: 1 }, normal: { n: 0, bad: 0 } });
});
test('Pola menjumlahkan ringkasan beberapa game', () => {
  const all = summarise([make({ id: 'b', end: 9 }), make({ id: 'a', end: 5 })]);
  assert.equal(all.games, 2); assert.deepEqual(all.history.map((h) => h.id), ['a', 'b'], 'riwayat dari yang terlama');
  assert.deepEqual(all.motifs.map((m) => [m.key, m.count, m.examples.length]), [['mate_allowed', 2, 2]]);
  assert.deepEqual(all.motifs[0].examples[0].best, { uci: 'b8c6', san: 'Nc6' });
  assert.deepEqual(all.phases.opening, { n: 2, bad: 2 }); assert.equal(all.openings[0].games, 2); assert.equal(all.openings[0].loss, 2);
});
test('Pola tanpa game tetap terbentuk', () => {
  const none = summarise([]); assert.equal(none.games, 0); assert.equal(none.accuracy, null); assert.deepEqual(none.motifs, []);
});
