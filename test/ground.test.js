import test from 'node:test';
import assert from 'node:assert/strict';
import { ground, audit, pinned, passedPawns, verdict } from '../server/ground.js';
import { explainMoves } from '../server/coach.js';
import { sanLine } from '../server/classify.js';
import { Chess } from 'chess.js';

// 47...Nxe4?? 48.Qh4#; seharusnya Nf1+, yang TIDAK memaksa Qxf1 (Kg1 dan Kh1 juga legal).
const fenBefore = '8/1R5p/6pk/4p3/4P3/7P/1R1n1QPK/2q5 b - - 8 47', fen = new Chess(fenBefore); fen.move('Nxe4');
const pv = ['d2f1', 'f2f1', 'c1f1', 'g2g3'];
const row = { ply: 1, color: 'b', san: 'Nxe4', uci: 'd2e4', label: 'blunder', phase: 'endgame', isBest: false, fenBefore, fen: fen.fen(), winBefore: 0.5, winAfter: 0, eval: { mate: 1 }, spent: 3, over: null,
  best: { cp: 0, uci: pv[0], pv, san: sanLine(fenBefore, pv) }, second: null, reply: { pv: ['f2h4'], san: ['Qh4#'] } };
const g = ground(row, 'w');

test('fakta varian: skak, jawaban legal, material akhir', () => {
  assert.match(g.data.varian_terbaik[0], /jawaban legal: .*Kg1/);
  assert.match(g.data.varian_terbaik[2], /material murid -6/);
  assert.match(g.data.balasan_terkuat[0], /SKAKMAT/);
  assert.deepEqual(g.data.penilaian_untuk_murid, { sebelum: 'seimbang', sesudah: 'menang' });
});
test('pemeriksa menolak klaim yang bertentangan dengan papan', () => {
  assert.deepEqual(audit('Qh4# langsung skakmat. Harusnya Nf1+, lalu Qxf1 Qxf1 menukar kuda dengan menteri f2.', g), []);
  assert.match(audit('Nf1+ memaksa Qxf1.', g)[0], /tidak dipaksa/);
  assert.match(audit('Lebih baik Qd8 saja.', g)[0], /tidak ada di varian/);
  assert.match(audit('Main Qxf1 Nf1+ dulu.', g)[0], /urutan/);
  assert.match(audit('Gajah di c4 diserang.', g)[0], /tidak pernah ada/i);
  assert.match(audit('Ini berujung skakmat.', { ...g, mated: false, lines: [g.lines[1]] }).join(), /menyebut skakmat/);
});
test('pin ke raja dan menteri, pion bebas, arti evaluasi', () => {
  assert.deepEqual(pinned(new Chess('4k3/4n3/8/8/8/8/8/4RK2 b - - 0 1')).map((p) => p.square), ['e7']);
  assert.equal(pinned(new Chess('3qk3/8/5n2/6B1/8/8/8/4K3 b - - 0 1'))[0].behind.type, 'q');
  assert.deepEqual(passedPawns(new Chess('4k3/p7/8/3P4/8/8/P7/4K3 w - - 0 1')).map((p) => p.square), ['d5']);
  assert.equal(verdict(0.5), 'seimbang');
});
test('draf yang tetap salah setelah diperiksa tidak pernah ditampilkan', async () => {
  const bad = JSON.stringify({ moves: { 1: { text: 'Nf1+ memaksa Qxf1.', lesson: '' } } }), good = JSON.stringify({ moves: { 1: { text: 'Qh4# langsung skakmat.', lesson: '' } } });
  const run = async (replies) => { let n = 0; const r = await explainMoves({ rows: [row], opening: null }, 'w', [1], 'menang', { summary: false, ask: async () => replies[n++] }); return [n, r.moves]; };
  assert.deepEqual(await run([bad, bad, bad]), [3, {}]);
  assert.equal((await run([bad, good]))[1][1].text, 'Qh4# langsung skakmat.');
});
