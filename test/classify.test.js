import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { classifyMove, hangingPieces, see, winWhite, accuracy, buildReview } from '../server/classify.js';
import { findBook } from '../server/book.js';
import { parseInfo } from '../server/engine.js';

const mv = (fen, san) => new Chess(fen).move(san);
const ev = (...l) => ({ depth: 18, lines: l.map(([cp, pv]) => ({ cp, pv: [pv] })) });
const MID = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const label = (o) => classifyMove({ isBook: false, legalCount: 20, ...o }).label;

test('peluang menang simetris', () => {
  assert.equal(winWhite({ cp: 0 }), 0.5);
  assert.ok(Math.abs(winWhite({ cp: 200 }) + winWhite({ cp: -200 }) - 1) < 1e-9);
  assert.equal(winWhite({ mate: -3 }), 0);
  assert.equal(winWhite({ mate: 0, winner: 'w' }), 1);
});
test('ambang label berdasarkan expected points', () => {
  const move = mv(MID, 'a3'), before = ev([0, 'f1b5'], [0, 'b1c3']);
  const at = (cp) => label({ move, before, after: ev([cp, 'a7a6']) });
  assert.equal(at(0), 'excellent');
  assert.equal(at(-40), 'good');
  assert.equal(at(-90), 'inaccuracy');
  assert.equal(at(-180), 'mistake');
  assert.equal(at(-400), 'blunder');
});
test('best, book, forced, great', () => {
  const move = mv(MID, 'Bb5');
  const flat = ev([30, 'f1b5'], [25, 'f1c4']);
  const after = ev([30, 'a7a6']);
  assert.equal(label({ move, before: flat, after }), 'best');
  assert.equal(label({ move, before: flat, after, isBook: true }), 'book');
  assert.equal(label({ move, before: flat, after, legalCount: 1 }), 'forced');
  assert.equal(label({ move, before: ev([30, 'f1b5'], [-200, 'f1c4']), after }), 'great');
});
test('miss: kesalahan lawan tidak dihukum', () => {
  const move = mv(MID, 'a3');
  const o = { move, before: ev([400, 'f1b5'], [0, 'b1c3']), after: ev([0, 'a7a6']) };
  assert.equal(label({ ...o, prev: { loss: 0.3, winBefore: 0.5 } }), 'miss');
  assert.equal(label(o), 'blunder');
});
test('SEE dan perwira menggantung', () => {
  assert.equal(see(new Chess('4k3/8/8/3p4/4N3/8/8/4K3 b - - 0 1'), 'e4'), 3);
  assert.equal(see(new Chess('4k3/8/8/3p4/4N3/3P4/8/4K3 b - - 0 1'), 'e4'), 2);
  assert.deepEqual(hangingPieces('4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', 'w').map((h) => h.square), ['e4']);
  assert.deepEqual(hangingPieces('4k3/3q4/8/8/3R4/3K4/8/8 b - - 0 1', 'w'), []);
});
test('brilliant: korban perwira yang benar, bukan tukar biasa', () => {
  const fen = 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/1b1P4/2NBPN2/PPP2PPP/R1BQK2R w KQ - 0 7';
  const move = mv(fen, 'Bxh7+');
  const o = { move, before: ev([250, 'd3h7'], [20, 'e1g1']), after: ev([250, 'f6h7']) };
  assert.equal(label(o), 'brilliant');
  assert.equal(label({ ...o, before: ev([1500, 'd3h7'], [1400, 'e1g1']), after: ev([1500, 'f6h7']) }), 'best');
});
test('brilliant: korban di posisi seimbang tetap dihitung, korban yang membuat kalah tidak', () => {
  // Firouzja vs Sindarov, 12... Nd4: kudanya bisa dimakan pion c3.
  const move = mv('4kb1r/p1q2ppp/2n2n2/1p2p1N1/6b1/2P3Q1/PP1P1PPP/RNB1K2R b KQk - 2 12', 'Nd4');
  const at = (cp) => label({ move, before: ev([cp, 'c6d4'], [cp + 14, 'g4f5']), after: ev([cp, 'b1a3']) });
  assert.equal(at(-10), 'brilliant'); assert.equal(at(22), 'brilliant', 'selisih seperlima pion masih seimbang');
  assert.equal(at(100), 'best');
});
test('sudut pandang hitam', () => {
  const fen = MID.replace(' w ', ' b ');
  assert.equal(label({ move: mv(fen, 'a6'), before: ev([0, 'g8f6'], [0, 'd7d6']), after: ev([400, 'f3e5']) }), 'blunder');
});
test('book mengenali opening', () => {
  const g = new Chess(); const fens = [g.fen()];
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bb5']) { g.move(m); fens.push(g.fen()); }
  const b = findBook(fens);
  assert.equal(b.plies, 5); assert.match(b.opening.name, /Ruy Lopez|Spanish/);
});
test('parser UCI membalik skor hitam dan mengabaikan bound', () => {
  const r = parseInfo(['info depth 9 multipv 1 score cp 50 nodes 1 pv e7e5', 'info depth 10 multipv 1 score cp 99 lowerbound nodes 1 pv a7a6', 'bestmove e7e5'], -1);
  assert.deepEqual(r, { depth: 9, lines: [{ cp: -50, pv: ['e7e5'] }] });
});
test('akurasi 100 bila tanpa kerugian; mat di akhir game', () => {
  assert.equal(accuracy([{ loss: 0 }, { loss: 0 }]), 100);
  const pgn = '1. f3 e5 2. g4 Qh4# 0-1';
  const e = [ev([0, 'e2e4'], [0, 'd2d4']), ev([-50, 'e7e5'], [0, 'd7d5']), ev([-60, 'e2e4'], [-70, 'd2d3']),
    { depth: 20, lines: [{ mate: -1, pv: ['d8h4'] }, { cp: 0, pv: ['d7d5'] }] }, { depth: 0, over: 'mate', lines: [{ mate: 0, winner: 'b', pv: [] }] }];
  const r = buildReview(pgn, e, '600');
  assert.equal(r.rows[3].winAfter, 1); assert.equal(r.rows[3].loss, 0);
  assert.equal(r.rows[2].label === 'blunder' || r.rows[2].label === 'book', true);
});
test('pertukaran dihitung dari buah yang menyerang petaknya saja', () => {
  // Menyusun seluruh langkah legal di tiap petak membuat daftar game butuh beberapa detik.
  const real = Chess.prototype.moves; let made = 0;
  Chess.prototype.moves = function (o) { const r = real.call(this, o); made += r.length; return r; };
  // dxe4 menang kuda. Nxe4 hanya mengambil pion lalu kudanya dimakan Nf6, jadi Putih tidak membalas.
  try { assert.equal(see(new Chess('r3k2r/pp3ppp/2n1bn2/3p4/4N3/2N1B3/PP3PPP/R3K2R b KQkq - 0 1'), 'e4'), 3); } finally { Chess.prototype.moves = real; }
  assert.ok(made < 40, `${made} langkah disusun`);
});
test('penyerang yang terpaku tidak bisa menangkap, en passant bisa', () => {
  assert.equal(see(new Chess('4k3/8/8/4n3/8/3B4/8/4RK2 b - - 0 1'), 'd3'), 0, 'kuda e5 terpaku ke raja');
  assert.equal(see(new Chess('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'), 'd6'), 1);
});
