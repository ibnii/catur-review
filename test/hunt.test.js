// Pencarian soal di partai pemain top: hemat hitungan, satu soal dikirim begitu lolos, dan partai berikutnya sudah siap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseGame } from '../server/classify.js';
import { findBook } from '../server/book.js';
import { TopGames, findRows } from '../server/top.js';

const TRAP = '1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1';
const { fens } = parseGame(TRAP), at = new Map(fens.map((f, i) => [f, i]));
/** Engine palsu: 4. Nxe5 (langkah ke-7) satu-satunya kesalahan; sesudahnya Putih kalah. */
const line = (cp, u) => ({ cp, pv: [u] });
const engine = (asked = []) => async (fen, { nodes, multipv }) => {
  const i = at.get(fen); asked.push({ i, nodes, multipv });
  if (i === undefined) return { depth: 9, lines: [line(0, 'a7a6')] };
  if (i === fens.length - 1) return { depth: 0, over: 'mate', lines: [{ mate: 0, winner: 'b', pv: [] }] };
  return { depth: 9, lines: i < 7 ? [line(0, i % 2 ? 'a7a6' : 'c2c3'), line(-5, i % 2 ? 'h7h6' : 'd2d3')] : [line(-600, i % 2 ? 'h7h6' : 'h2h3'), line(-600, i % 2 ? 'a7a6' : 'a2a3')] };
};
const GAME = { id: 'a', pgn: TRAP, tc: '180' };
const rowsOf = async (analyse) => { const out = []; for await (const r of findRows(GAME, 'opening', analyse, { nodes: 100000 })) out.push(r); return out; };

test('kesalahan ditemukan tanpa menghitung posisi yang masih langkah buku', async () => {
  const asked = [], rows = await rowsOf(engine(asked)), book = findBook(fens).plies;
  assert.deepEqual(rows.map((r) => [r.ply, r.san]), [[7, 'Nxe5']]);
  assert.ok(book > 1); assert.ok(asked.every((a) => a.i === undefined || a.i >= book), 'posisi buku dilewati');
  assert.ok(rows[0].best.aim, 'ancaman untuk penjelasan tetap dihitung');
});
test('soal selalu lolos hitungan dalam, bukan hanya penyaringan cepat', async () => {
  const asked = []; await rowsOf(engine(asked));
  for (const i of [6, 7]) assert.ok(asked.some((a) => a.i === i && a.nodes === 200000 && a.multipv === 2), `posisi ${i} dihitung dalam`);
  const real = engine(), shallow = async (fen, o) => (o.nodes < 200000 ? real(fen, o) : { depth: 20, lines: [line(0, 'a2a3'), line(0, 'b2b3')] });
  assert.deepEqual(await rowsOf(shallow), [], 'calon yang gugur di hitungan dalam dibuang');
});

/** Dua kesalahan: 4. Nxe5 kecil, 5. Nxf7 besar. */
const two = (asked = []) => async (fen, { nodes, multipv }) => {
  const i = at.get(fen), w = i % 2 === 0, cp = i === undefined || i < 7 ? 0 : i < 9 ? -110 : -500;
  asked.push({ i, nodes, multipv }); return { depth: 9, lines: [line(cp, w ? 'h2h3' : 'h7h6'), line(cp + (w ? -90 : 90), w ? 'a2a3' : 'a7a6')] };
};
test('kesalahan terbesar dikirim dulu, dan sisanya belum dihitung sampai diminta', async () => {
  const asked = [], rows = findRows(GAME, 'opening', two(asked), { nodes: 100000 }), deep = () => [...new Set(asked.filter((a) => a.nodes === 200000).map((a) => a.i))].sort((a, b) => a - b);
  assert.equal((await rows.next()).value.san, 'Nxf7'); assert.deepEqual(deep(), [8, 9]);
  assert.equal((await rows.next()).value.san, 'Nxe5'); assert.deepEqual(deep(), [6, 7, 8, 9]);
  assert.ok((await rows.next()).done);
});

/** chess.com palsu: tiap arsip berisi `count` partai baru yang sama isinya. */
async function setup(t, { analyse = engine(), count = 12 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'catur-hunt-')), log = [], who = { username: 'P', rating: 2800 }; let made = 0;
  t.after(() => rm(dir, { recursive: true, force: true }));
  const game = (n) => ({ uuid: `g${n}`, rules: 'chess', pgn: TRAP, time_class: 'blitz', time_control: '180', white: who, black: who });
  const top = new TopGames(dir, { nodes: 100000, analyse, make: (g, r) => ({ id: `${g.id}:${r.ply}` }),
    fetchJson: async (p) => { log.push(p); return p === 'leaderboards' ? { live_blitz: [who] } : p.endsWith('archives') ? { archives: ['x/2026/12'] } : { games: Array.from({ length: count }, () => game(made++)) }; } });
  return { top, log };
}
test('sisa calon di partai yang sama dipakai sebelum mengambil partai baru, tanpa soal kembar', async (t) => {
  const { top } = await setup(t, { analyse: two() }), ids = [];
  for (let k = 0; k < 3; k++) { const got = await top.find('opening'); assert.equal(got.length, 1); ids.push(got[0].id); }
  assert.deepEqual(ids.map((x) => x.split(':')[1]), ['9', '7', '9']); assert.equal(ids[0].split(':')[0], ids[1].split(':')[0]); assert.notEqual(ids[1].split(':')[0], ids[2].split(':')[0]);
  assert.deepEqual((await top.list('opening')).map((p) => p.id), ids);
});
test('permintaan bersamaan menumpang satu pencarian', async (t) => {
  const { top } = await setup(t), [a, b] = await Promise.all([top.find('opening'), top.find('opening')]);
  assert.equal(a, b); assert.equal((await top.list('opening')).length, 1);
});
test('partai berikutnya diunduh sebelum antreannya habis, satu unduhan pada satu waktu', async (t) => {
  const { top, log } = await setup(t);
  await Promise.all([top.warm(), top.warm()]); assert.equal(log.length, 3); assert.equal(top.queue.length, 12);
  await top.warm(); assert.equal(log.length, 3, 'antrean masih penuh');
  for (let k = 0; k < 8; k++) await top.next();
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(log.length, 5, 'papan peringkat tidak diunduh ulang'); assert.equal(top.queue.length, 16);
});
test('galat disampaikan, dan percobaan berikutnya mulai dari awal', async (t) => {
  const { top } = await setup(t), { fetchJson, analyse } = top;
  top.fetchJson = async () => { throw new Error('putus'); }; await assert.rejects(top.find('opening'), /putus/);
  top.fetchJson = fetchJson; top.analyse = async () => { throw new Error('mesin mati'); }; await assert.rejects(top.find('opening'), /mesin mati/);
  top.analyse = analyse; assert.equal((await top.find('opening')).length, 1);
});
