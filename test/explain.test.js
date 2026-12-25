import test from 'node:test';
import assert from 'node:assert/strict';
import { materialSwing, fallback } from '../server/explain.js';
import { parseReply } from '../server/coach.js';
test('pertukaran seimbang bukan kehilangan material', () => {
  assert.equal(materialSwing('3qk3/8/8/8/8/8/3Q4/4K3 w - - 0 1', ['e1e2', 'd8d2', 'e2d2'], 'w').net, 0);
  assert.equal(materialSwing('3qk3/8/8/8/8/8/3Q4/6K1 w - - 0 1', ['g1h1', 'd8d2'], 'w').net, -9);
  assert.equal(materialSwing('3qk3/8/8/8/8/8/3Q4/4K3 w - - 0 1', ['d2d8', 'e8d8'], 'w').net, 0);
  assert.equal(materialSwing('3qk3/8/8/8/8/8/3Q4/4K3 b - - 0 1', ['d8d2', 'e1d2'], 'w').net, 0);
});
test('jawaban Claude: buang teks pembungkus, tolak JSON rusak', () => {
  const r = parseReply('```json\n{"summary":"ok","moves":{"3":{"text":"a"},"x":{"text":"b"}}}\n```');
  assert.deepEqual(r.moves, { 3: { text: 'a', lesson: '', by: 'claude' } });
  assert.throws(() => parseReply('maaf'), /tidak terbaca/);
});
test('bxc6: menjelaskan penjaga yang ditinggalkan, bukan nasihat umum', () => {
  const r = { color: 'b', san: 'Bxc6', uci: 'd7c6', label: 'mistake', isBest: false, recapOn: 'c6', eval: { cp: 80 },
    fenBefore: 'r2qk2r/pppb2pp/2Bb1n2/3p1p2/3N4/1P2P3/PBPP1PPP/RN1QK2R b KQkq - 0 9', fen: 'r2qk2r/ppp3pp/2bb1n2/3p1p2/3N4/1P2P3/PBPP1PPP/RN1QK2R w KQkq - 0 10',
    best: { cp: -20, uci: 'b7c6', san: ['bxc6'], pv: ['b7c6'] }, reply: { san: ['Nxf5'], pv: ['d4f5'] } };
  const { text, lesson } = fallback(r, true);
  assert.match(text, /Gajah di d7 sedang menjaga pion di f5/);
  assert.match(text, /Nxf5/);
  assert.match(text, /bxc6 juga merebut kembali gajah di c6, tapi pion di f5 tetap terjaga/);
  assert.match(lesson, /dia jaga/);
});

// ---------- teks cadangan dan kategori Pola ----------
import { Chess } from 'chess.js';
import { facts, MOTIF } from '../server/explain.js';
import { buildReview, passTurn, sanLine } from '../server/classify.js';

const make = (fenBefore, uci, { best = [uci], reply = [], threat = null, ...o } = {}) => {
  const m = new Chess(fenBefore).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { ply: 9, color: m.color, san: m.san, uci, label: 'best', isBest: best[0] === uci, fenBefore, fen: m.after, recapOn: null, owed: 0, winBefore: 0.5, winAfter: 0.5, eval: { cp: 0 }, over: null, second: null,
    best: { cp: 0, uci: best[0], pv: best, san: sanLine(fenBefore, best) }, reply: { pv: reply, san: sanLine(m.after, reply) },
    threat: threat && { ...threat, fen: passTurn(fenBefore), san: sanLine(passTurn(fenBefore), threat.pv) }, ...o };
};
const flat = (cp, ...pv) => ({ depth: 9, lines: [{ cp, pv }] });

test('utang pertukaran: tangkapan beruntun sebelum langkah ini dihitung', () => {
  const pgn = '1. e4 d5 2. exd5 Qxd5 3. Nc3 *';
  const rows = buildReview(pgn, [flat(0, 'e2e4'), flat(0, 'd7d5'), flat(0, 'e4d5'), flat(0, 'd8d5'), flat(0, 'b1c3'), flat(0, 'd5a5')]).rows;
  assert.deepEqual(rows.map((r) => r.owed), [0, 0, 0, -1, 0]);
});
test('melunasi pertukaran tidak disebut memenangkan material', () => {
  // Hitam memakan benteng di d1 setelah kehilangan benteng: impas, bukan untung 5.
  const fen = '3r2k1/8/8/8/8/8/8/3R2K1 b - - 0 1';
  const text = fallback(make(fen, 'd8d1', { owed: -5 }), true).text;
  assert.doesNotMatch(text, /memenangkan/); assert.match(text, /mengambil kembali material/); assert.match(text, /impas/);
  assert.match(fallback(make(fen, 'd8d1'), true).text, /memenangkan sekitar 5 poin/);
});
test('langkah terbaik yang sudah dimainkan tidak disebut "lebih kuat"', () => {
  const text = fallback(make('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'e2e3', { best: ['e2e3', 'e8e7'] }), true).text;
  assert.doesNotMatch(text, /lebih kuat/); assert.match(text, /pilihan utama Stockfish/);
});
test('langkah bagus dijelaskan dari yang terjadi di papan', () => {
  const start = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
  assert.match(fallback(make(start, 'b1c3', { best: ['f1b5'], label: 'excellent' }), true).text, /Nc3 mengembangkan kuda ke c3.*Bb5/);
  assert.match(fallback(make('4k3/8/8/3r4/8/8/4B3/4K3 w - - 0 1', 'e2f3', { best: ['e2c4'], label: 'good' }), true).text, /Bf3 menyerang benteng di d5.*Bc4/);
});
test('buah yang keluar dari petak asal lawan bukan pengembangan', () => {
  assert.doesNotMatch(fallback(make('2k2N2/8/8/8/8/8/8/4K3 w - - 0 1', 'f8g6', { best: ['e1e2'], label: 'excellent' }), true).text, /mengembangkan/);
});

const BAD = { label: 'mistake', winBefore: 0.6, winAfter: 0.4 };
test('Pola: ancaman yang sudah ada lalu dijalankan', () => {
  // Rd1 tidak menjawab ancaman Qxa3.
  const r = make('4k3/8/8/q7/8/B7/8/5RK1 w - - 0 1', 'f1d1', { ...BAD, best: ['a3b2'], reply: ['a5a3'], threat: { cp: -400, pv: ['a5a3'] } });
  assert.equal(facts(r).motif, 'ignored'); assert.ok(MOTIF.ignored);
  const { text, lesson } = fallback(r, true);
  assert.match(text, /sudah mengancam Qxa3/); assert.match(lesson, /kalau aku diam/);
});
test('Pola: penjaga yang pergi dan material yang terlewat bukan "posisi memburuk"', () => {
  const guard = make('r2qk2r/pppb2pp/2Bb1n2/3p1p2/3N4/1P2P3/PBPP1PPP/RN1QK2R b KQkq - 0 9', 'd7c6', { ...BAD, best: ['b7c6'], reply: ['d4f5'], recapOn: 'c6' });
  assert.equal(facts(guard).motif, 'guard'); assert.ok(MOTIF.guard);
  // Kd1 melewatkan pion d5 yang gratis.
  const pawn = make('4k3/8/8/3p4/8/1B6/8/4K3 w - - 0 1', 'e1d1', { ...BAD, best: ['b3d5'], reply: ['e8e7'] });
  assert.equal(facts(pawn).motif, 'missed_win');
});
test('Pola: kehilangan perwira tetap diutamakan daripada pion yang terlewat', () => {
  const r = make('4k3/8/8/q2p4/8/BB6/8/4K3 w - - 0 1', 'e1e2', { ...BAD, best: ['b3d5'], reply: ['a5a3'] });
  assert.equal(facts(r).motif, 'hanging');
});
