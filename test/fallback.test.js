// Penjelasan tanpa Claude: tiap kalimat harus punya sebab konkret dari papan, dan lolos pemeriksa klaim yang sama dengan teks Claude.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { facts, fallback, recap, MOTIF } from '../server/explain.js';
import { ground, audit, auditSummary, replay } from '../server/ground.js';
import { passTurn, sanLine } from '../server/classify.js';

const make = (fenBefore, uci, { best = [uci], reply = [], threat = null, ...o } = {}) => {
  const m = new Chess(fenBefore).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { ply: 9, color: m.color, san: m.san, uci, label: 'inaccuracy', phase: 'middlegame', spent: null, isBest: best[0] === uci, fenBefore, fen: m.after, recapOn: null, owed: 0, winBefore: 0.55, winAfter: 0.45, eval: { cp: 0 }, over: null, second: null,
    best: { cp: 0, uci: best[0], pv: best, san: sanLine(fenBefore, best) }, reply: { pv: reply, san: sanLine(m.after, reply) },
    threat: threat && { ...threat, fen: passTurn(fenBefore), san: sanLine(passTurn(fenBefore), threat.pv) }, ...o };
};
/** Teks cadangan, setelah dipastikan lolos pemeriksa. */
const tell = (r, mine = true) => {
  const t = fallback(r, mine), g = ground(r, mine === (r.color === 'w') ? 'w' : 'b');
  // Ancaman hasil pertanyaan tambahan tidak ada di DATA Claude, tapi tetap varian Stockfish yang harus bisa diputar ulang.
  for (const a of [r.best.aim, r.reply.aim]) if (a) g.lines.push(replay(a.fen, a.pv, 'w'));
  assert.deepEqual([...audit(t.text, g), ...audit(t.lesson, { ...g, mated: true })], [], t.text);
  return t;
};

// ---------- pola taktik ----------
const b3 = make('5r1k/3q4/5b2/5p2/5R2/5Q2/1P6/2R4K w - - 0 1', 'b2b3', { label: 'blunder', best: ['f4f5'], reply: ['f6g5', 'f4d4', 'g5c1'], threat: { cp: -300, pv: ['f6g5', 'f4d4', 'g5c1'] } });
const e6 = make('r1bqkbnr/pp2pppp/2n5/2ppP3/8/2P2N2/PP1P1PPP/RNBQKB1R b KQkq - 0 4', 'e7e6', { best: ['c8g4', 'f1b5', 'd8b6', 'h2h3'], reply: ['d2d4', 'd8b6', 'a2a3', 'c5c4'] });

test('ancaman yang dibiarkan dijelaskan lewat pola taktiknya', () => {
  assert.match(tell(b3).text, /sudah mengancam Bg5.*Bg5 menusuk bentengmu di f4: di belakangnya, segaris, ada bentengmu di c1/);
  assert.match(tell(b3, false).text, /Bg5 menusuk benteng lawan di f4/, 'dari sisi lawan, bentengnya milik lawan');
});
test('pola dari langkah terbaik jadi alasan kenapa langkah itu lebih baik', () => {
  assert.match(tell(e6).text, /Bg4 memaku kuda lawan di f3 ke menteri lawan di d1/);
});
test('pola dari balasan jadi alasan walau tidak ada material yang hilang', () => {
  const pin = make('4k3/3n3p/8/8/8/8/4B3/4K3 b - - 0 1', 'h7h6', { best: ['e8e7'], reply: ['e2b5'] });
  assert.match(tell(pin).text, /balasan Bb5 memaku kudamu di d7 ke rajamu di e8/);
  const off = make('4k3/3n4/8/8/8/8/4B3/4K3 b - - 0 1', 'e8d8', { best: ['e8e7'], reply: ['e2b5'] });
  assert.doesNotMatch(tell(off).text, /memaku/, 'raja di d8 tidak segaris');
});

// ---------- keadaan sebelum langkah ----------
test('satu-satunya langkah bagus: sebut skaknya dan akibat pilihan kedua', () => {
  const r = make('r2q1rk1/pppPp2p/8/3P1p2/2Pb1p2/2N5/PP2Q1PP/2R2RK1 w - - 1 17', 'g1h1', { label: 'great', best: ['g1h1', 'd8d7', 'c1e1'], reply: ['d8d7', 'f1f4'], second: { cp: -434, san: 'Rf2' }, winAfter: 0.54 });
  const { text } = tell(r);
  assert.match(text, /^Kamu sedang diskak gajah di d4\. Kh1 satu-satunya langkah yang benar-benar bekerja/);
  assert.match(text, /Pilihan kedua, Rf2, membuat posisimu jelas tertinggal/);
  assert.match(tell(r, false).text, /^Lawanmu sedang diskak.*membuat posisi lawanmu jelas tertinggal/);
});
test('langkah terbaik yang memulai skakmat paksa disebut skakmat', () => {
  const r = make('r6r/2q1Nppk/7p/3Q4/2p1Pb2/8/PP3PP1/3R3K w - - 2 29', 'd5f5', { label: 'great', best: ['d5f5', 'g7g6', 'f5f7'], reply: ['g7g6', 'f5f7'], second: { cp: -717, san: 'Qxf7' }, winBefore: 1, winAfter: 1, eval: { mate: 1 } });
  r.best = { ...r.best, cp: undefined, mate: 2 };
  assert.match(tell(r).text, /Qf5\+ memulai skakmat paksa dalam 2 langkah/);
  assert.match(tell({ ...r, label: 'best' }).text, /Qf5\+ memulai skakmat paksa dalam 2 langkah/);
});
test('korban yang benar: sebut kenapa tidak bisa dimakan begitu saja', () => {
  const r = make('3r1rk1/ppp1qppp/2n1bn2/2b5/2P5/P1NP1N2/1P2BPPP/R1BQ1RK1 b - - 4 10', 'e6c4', { label: 'brilliant', best: ['e6c4', 'c1g5'], reply: ['b2b4', 'c5b6', 'd3c4', 'd8d1', 'f1d1'], winAfter: 0.52 });
  const { text } = tell(r);
  assert.match(text, /pion di d3 terpaku benteng di d8, dan di belakangnya ada menteri di d1/);
  assert.match(text, /menolaknya dengan b4/, 'balasan terkuat tidak memakan korbannya');
  assert.doesNotMatch(text, /Kalau diterima/);
  const taken = { ...r, reply: { pv: ['d3c4', 'd8d1', 'f1d1'], san: sanLine(r.fen, ['d3c4', 'd8d1', 'f1d1']) } };
  assert.match(tell(taken).text, /Kalau diterima, lanjutannya dxc4 Rxd1 Rxd1/);
});
test('kesalahan saat sedang diskak menyebut skaknya', () => {
  const r = make('4k3/8/8/8/1b6/8/3P4/4K1N1 w - - 0 1', 'e1d1', { best: ['e1e2'], reply: ['b4d2'] });
  assert.doesNotMatch(tell(r).text, /diskak/, 'gajah terhalang pion d2');
  const check = make('4k3/8/8/8/1b6/8/8/R3K1N1 w - - 0 1', 'e1d1', { best: ['e1e2'], reply: ['b4c5'] });
  assert.match(tell(check).text, /^Kamu sedang diskak gajah di b4\./);
});

// ---------- pelajaran dari sisi murid ----------
test('kesalahan lawan memberi pelajaran untuk memanfaatkannya, bukan nasihat untuk lawan', () => {
  assert.match(tell(b3).lesson, /kalau aku diam saja/);
  const { lesson } = tell(b3, false);
  assert.doesNotMatch(lesson, /kalau aku diam/); assert.match(lesson, /ancamanmu/);
});

// ---------- posisi memburuk: apa yang berubah di papan ----------
const QUIET = { winBefore: 0.6, winAfter: 0.5 };
test('langkah yang menutup jalan buah sendiri disebut sebagai sebabnya', () => {
  const { text, lesson } = tell({ ...e6, ...QUIET });
  assert.match(text, /^e6 menutup jalan gajah di c8 \(dari 5 petak jadi 1\)\./);
  assert.match(text, /Posisimu berubah dari sedikit unggul jadi seimbang/);
  assert.match(lesson, /menutup jalan buahmu sendiri/);
});
test('balasan yang menambah penyerang ke buah yang kurang dijaga', () => {
  const r = make('4k3/1p6/2n5/8/3N4/8/8/R3K3 b - - 0 1', 'e8f8', { ...QUIET, best: ['e8d7'], reply: ['a1c1'] });
  const { text, lesson } = tell(r);
  assert.match(text, /^Setelah Kf8, balasan Rc1 menambah penyerang ke kuda di c6 \(2 penyerang, 1 penjaga\)/);
  assert.match(text, /Kd7 menambah penjaga kuda di c6 \(2 penjaga, 1 penyerang\)/);
  assert.match(lesson, /Hitung penyerang dan penjaga/);
});
test('langkah yang melepas penjaga buah yang sedang diserang', () => {
  const r = make('8/1p1k4/2n5/8/3N4/8/8/4K3 b - - 0 1', 'd7e7', { ...QUIET, best: ['d7d6'], reply: ['e1e2'] });
  assert.match(tell(r).text, /^Ke7 melepas satu penjaga kuda di c6 \(tinggal 1 penjaga, 1 penyerang\)/);
});
test('langkah terbaik: menutup serangan, menantang pion, lajur terbuka, membuka jalan', () => {
  const best = (fen, uci, u) => tell(make(fen, uci, { ...QUIET, best: [u], reply: ['e8f8'] })).text;
  assert.match(best('4k3/6b1/8/8/4PP2/2N5/1P6/4K3 w - - 0 1', 'e1f1', 'e4e5'), /e5 menutup serangan gajah di g7 ke kuda di c3/);
  assert.match(best('4k3/2p5/3p4/8/1PP5/8/8/4K3 w - - 0 1', 'e1f1', 'c4c5'), /c5 menantang pion di d6/);
  assert.match(best('4k3/p7/8/8/8/8/P7/R3K3 w - - 0 1', 'e1f1', 'a1d1'), /Rd1 menaruh benteng di lajur d yang terbuka/);
  assert.match(best('4k3/p7/8/8/8/8/P1PPP1PP/4KBN1 w - - 0 1', 'h2h3', 'e2e4'), /e4 membuka jalan gajah di f1 \(dari 0 petak jadi 5\)/);
  assert.match(best('4k3/p1p5/3b4/8/8/2N5/P7/4K3 w - - 0 1', 'e1f1', 'c3e4'), /Ne4 menyerang gajah di d6/, 'buah senilai yang dijaga tetap disebut diserang');
});
test('pion yang bisa dimakan gratis tidak disebut menantang', () => {
  assert.doesNotMatch(tell(make('4k3/2p5/3p4/8/2P5/8/8/4K3 w - - 0 1', 'e1f1', { ...QUIET, best: ['c4c5'], reply: ['e8f8'] })).text, /menantang/);
});
test('tanpa perubahan yang bisa dibuktikan, teksnya tidak mengarang sebab', () => {
  const r = make('4k3/p7/8/8/8/8/P7/4K3 w - - 0 1', 'e1f1', { ...QUIET, best: ['e1e2'], reply: ['e8e7'] });
  const { text, lesson } = tell(r);
  assert.match(text, /tidak kehilangan material/); assert.equal(lesson, '');
  // Pion baru ditukar di ujung varian: tidak ada yang hilang, jadi variannya cukup dikutip pendek.
  const long = make('4k3/8/4p3/8/3P4/4P3/8/4K3 w - - 0 1', 'e1f1', { ...QUIET, best: ['e1e2'], reply: pv('e8e7 f1e1 e7e8 e1e2 e6e5 e2e1 e5d4 e3d4') });
  long.reply.san = sanLine(long.fen, long.reply.pv, 8);
  assert.match(tell(long).text, /setelah Ke7 Ke1 Ke8 Ke2 e5\./);
});

test('paku pada pion tidak menutupi serangan ke buah yang lebih mahal', () => {
  // Rg5 menyerang menteri c5 sekaligus "memaku" pion g2 ke raja.
  const hit = make('6k1/6r1/7p/2Q5/8/8/6P1/4R1K1 w - - 0 1', 'e1e2', { ...QUIET, best: ['c5c8'], reply: ['g7g5'] });
  const { text, lesson } = tell(hit);
  assert.match(text, /lawan punya Rg5 yang langsung menyerang menteri di c5/); assert.doesNotMatch(text, /memaku/); assert.equal(lesson, '');
});
test('buah yang diusir pion dan buah yang terpaku punya pelajaran yang cocok', () => {
  const kicked = make('4k3/5p2/8/8/8/3B4/8/4K3 w - - 0 1', 'd3e4', { ...QUIET, best: ['d3c4'], reply: ['f7f5'] });
  assert.match(tell(kicked).text, /f5 yang langsung menyerang gajah di e4/); assert.match(tell(kicked).lesson, /pion lawan mengusirnya/);
  const pin = make('4k3/3n3p/8/8/8/8/4B3/4K3 b - - 0 1', 'h7h6', { ...QUIET, best: ['e8e7'], reply: ['e2b5'] });
  assert.match(tell(pin).lesson, /segaris/);
});
test('menang satu poin disebut lengkap dengan langkah yang mengambilnya', () => {
  // Qe7 baru memenangkan pion d3 di langkah kelima.
  const r = make('3k4/8/8/8/8/3p4/8/R3K3 w - - 0 1', 'e1f1', { ...QUIET, best: ['e1d2', 'd8d7', 'd2d3'], reply: ['d8d7'] });
  assert.match(tell(r).text, /melewatkan kesempatan memenangkan material\. Kd2 memenangkan sekitar 1 poin material: Kd2 Kd7 Kxd3/);
});
test('pertukaran senilai disebut pertukaran', () => {
  const took = make('4k3/4b3/5n2/6B1/8/8/8/4K3 w - - 0 1', 'g5f6', { ...QUIET, best: ['g5e3'], reply: ['e7f6'] });
  assert.match(tell(took).text, /^Bxf6 menukar gajah dengan kuda: lawan memakan balik lewat Bxf6\./);
  const gave = make('4k3/8/8/2n5/8/8/2Q5/4KB2 w - - 0 1', 'f1d3', { ...QUIET, best: ['f1e2'], reply: ['c5d3', 'c2d3'] });
  assert.match(tell(gave).text, /^Bd3 membiarkan gajah itu ditukar dengan kuda: Nxd3\+ Qxd3\./);
});
test('buah yang sudah terancam dan tidak diurus jadi sebabnya', () => {
  // Ba3 diserang Qa5; Ra8-e8 tidak mengurusnya, tapi Hitam mendahulukan langkah lain.
  const r = make('4k3/7p/8/q7/8/B7/8/3R2K1 w - - 0 1', 'd1e1', { ...QUIET, best: ['a3b2'], reply: ['e8f7'] });
  const { text, lesson } = tell(r);
  assert.match(text, /^Gajah di a3 sedang terancam, dan Re1\+ tidak mengurusnya\./); assert.match(lesson, /buahmu yang sedang diserang/);
});
test('tidak mengklaim alasan korban yang tidak terbukti, dan tidak bertele-tele saat sudah kalah', () => {
  const r = make('3rk3/8/8/3p4/8/8/8/K2Q4 w - - 0 1', 'a1a2', { ...QUIET, best: ['d1d5', 'd8d5'], reply: ['e8e7'] });
  assert.doesNotMatch(tell(r).text, /membuka serangan/); assert.match(tell(r).text, /Qxd5 tetap yang terbaik walau menteri itu dimakan balik: Qxd5 Rxd5/);
  const lost = make('4k3/p7/8/8/8/8/P7/4K3 w - - 0 1', 'e1f1', { winBefore: 0.25, winAfter: 0.18, best: ['e1e2'], reply: ['e8e7'] });
  assert.match(tell(lost).text, /Posisimu masih jelas tertinggal, dan balasan Ke7 makin memperburuknya/);
});
test('rentetan tangkapan yang nilainya berbeda ditulis lengkap, bukan disebut pertukaran dua buah', () => {
  const r = make('5rk1/5p2/8/4N3/2B5/8/8/4K3 w - - 0 1', 'e5f7', { ...QUIET, best: ['e5d3'], reply: ['f8f7', 'c4f7', 'g8f7', 'e1e2'] });
  const { text } = tell(r);
  assert.match(text, /^Nxf7 memulai rentetan tangkapan: Nxf7 Rxf7 Bxf7\+ Kxf7\. Hitungan materialnya impas\./); assert.doesNotMatch(text, /dengan pion/);
});

// ---------- sebab yang paling merugikan ----------
const pv = (s) => s.split(' ');
test('kehilangan material tidak disebut "melewatkan material"', () => {
  // 44. Kg1: lawan menskak terus sampai menteri lepas dengan ganti seekor kuda. Kh2 tidak memenangkan apa-apa.
  const r = make('8/1R5p/6pk/4p3/4Pq2/6nP/1R3QP1/7K w - - 1 44', 'h1g1', { label: 'blunder', winBefore: 0.97, winAfter: 0.51, best: pv('h1h2 g3f1 h2g1 f1g3 f2e1'), reply: pv('f4c1 g1h2 g3f1 f2f1 c1f1 b7d7 f1f4') });
  const { text } = tell(r);
  assert.doesNotMatch(text, /melewatkan/); assert.match(text, /Setelah Kg1, varian Qc1\+ Kh2 Nf1\+ Qxf1 Qxf1 merugikan kamu sekitar 6 poin material/);
});
test('kalau yang hilang lebih besar daripada yang dilewatkan, kehilangannya yang jadi sebab', () => {
  // Kf1 melewatkan pion d5, tapi juga membiarkan kuda e4 terdesak dan hilang beberapa langkah kemudian.
  const r = make('4k3/8/5p2/3p4/4N3/8/8/4K3 w - - 0 1', 'e1f1', { label: 'blunder', winAfter: 0.2, best: pv('e4f6 e8e7 f6d5'), reply: pv('e8e7 f1e1 d5e4') });
  assert.equal(facts(r).motif, 'tactic'); assert.doesNotMatch(tell(r).text, /melewatkan/);
});
test('varian yang merugikan dikutip sampai materialnya hilang', () => {
  const r = make('4k3/8/8/8/7r/8/P7/4K2N w - - 0 1', 'e1e2', { label: 'mistake', best: ['h1g3'], reply: pv('e8e7 e2e3 e7e6 e3e2 e6e5 e2e1 h4h1') });
  r.reply.san = sanLine(r.fen, r.reply.pv, 8);
  assert.match(tell(r).text, /varian Ke7 Ke3 Ke6 Ke2 Ke5 Ke1 Rxh1\+ merugikan/);
});
// 20. Qd5: Nxd4 menang 3 poin, tapi Rg5 juga memaku kuda f5 ke menteri.
const pinToo = make('r5rk/ppp5/2n5/2Q2N1p/3pp1q1/6P1/PPP2P1P/4RRK1 w - - 0 20', 'c5d5', { label: 'blunder', winBefore: 0.9, winAfter: 0.31, best: pv('f5d4 a8e8 d4c6 b7c6 c5c6 e8e6 c6c7'), reply: pv('g8g5 d5b3 c6a5 b3d5 g5f5 d5d4 g4g7 d4e4') });
test('taktik balasan yang menghilangkan material disebut lebih dulu daripada kesempatan yang terlewat', () => {
  const { text, lesson } = tell(pinToo);
  assert.match(text, /^Setelah Qd5, lawan punya Rg5 yang memaku kudamu di f5 ke menterimu di d5.*Akibatnya kamu rugi sekitar 1 poin material\. Nxd4 memenangkan sekitar 3 poin material/);
  assert.match(lesson, /segaris/);
  assert.match(tell(pinToo, false).text, /^Setelah Qd5, kamu punya Rg5 yang memaku kuda lawan/);
});
test('taktik balasan tetap disebut walau materialnya belum hilang', () => {
  const r = make('r4rk1/ppp2p2/2n1bq1p/2bp3Q/3p3N/1B6/PPP2PPP/RN3RK1 w - - 2 13', 'b1d2', { label: 'miss', winBefore: 0.47, winAfter: 0.24, best: pv('b3d5 e6d5 h5d5 c5b6 h4f3'), reply: pv('f6g5 h5g5 h6g5 h4f3 g5g4') });
  assert.match(tell(r).text, /^Nd2 melewatkan kesempatan memenangkan material\. Lawan juga jadi punya Qg5 yang menyerang dua sasaran sekaligus/);
});
test('"dengan aman" hanya kalau buahnya tidak langsung dimakan balik', () => {
  const r = make('r1bq1rk1/ppp2p2/2n2n1p/2bpP1p1/3p3B/1B3N2/PPP2PPP/RN1Q1RK1 w - - 0 10', 'e5f6', { winBefore: 0.4, winAfter: 0.31, best: pv('h4g5 h6g5 e5f6 c8f5 b1d2'), reply: pv('g5h4 f3e1 d8f6') });
  const { text } = tell(r);
  assert.doesNotMatch(text, /dengan aman/); assert.match(text, /Bxg5 memenangkan sekitar 1 poin material: Bxg5 hxg5 exf6/);
});

// ---------- skak berulang ----------
const LOST = '4r1kr/2q2ppp/2N5/2Q5/2p1Pb2/8/PP3PP1/3R3K w - - 4 27', saves = pv('c6e7 g8f8 e7c8 f8g8');
const missedDraw = make(LOST.replace('4r1kr', 'r5kr'), 'c5d5', { label: 'blunder', winBefore: 0.5, winAfter: 0.07, best: saves, reply: pv('a8e8 g2g3 h7h5 g3f4 c7f4') });
test('remis lewat skak berulang yang terlewat', () => {
  const { text, lesson } = tell(missedDraw);
  assert.match(text, /^Qd5 melewatkan remis lewat skak berulang\. Ne7\+ mengamankan remis: Ne7\+ Kf8 Nc8\+ Kg8, lalu Ne7\+ lagi\./);
  assert.equal(facts(missedDraw).motif, 'draw_missed'); assert.ok(MOTIF.draw_missed); assert.match(lesson, /skak/);
});
const letDraw = make('8/6pk/8/8/4q3/8/P4PP1/1R4K1 w - - 0 1', 'b1b7', { label: 'blunder', winBefore: 0.9, winAfter: 0.5, best: ['b1c1'], reply: pv('e4e1 g1h2 e1e5 h2g1 e5e1') });
test('membiarkan lawan menskak berulang', () => {
  const { text, lesson } = tell(letDraw);
  assert.match(text, /^Setelah Rb7, lawan bisa mengamankan remis lewat skak berulang: Qe1\+ Kh2 Qe5\+ Kg1, lalu Qe1\+ lagi\./);
  assert.equal(facts(letDraw).motif, 'draw_allowed'); assert.ok(MOTIF.draw_allowed); assert.notEqual(lesson, '');
  assert.match(tell(letDraw, false).text, /^Setelah Rb7, kamu bisa mengamankan remis/);
});
test('langkah yang menyelamatkan remis dijelaskan sebagai skak berulang', () => {
  const r = make(LOST.replace('4r1kr', 'r5kr'), 'c6e7', { label: 'great', winBefore: 0.5, winAfter: 0.5, best: saves, reply: saves.slice(1), second: { cp: -700, san: 'Qd5' } });
  assert.match(tell({ ...r, second: null }).text, /Ne7\+ mengamankan remis/);
});
test('skak yang tidak berulang, atau skor yang tidak seimbang, bukan remis', () => {
  assert.doesNotMatch(tell({ ...letDraw, eval: { cp: -300 } }).text, /remis/);
  const quiet = make('8/6pk/8/8/4q3/8/P4PP1/1R4K1 w - - 0 1', 'b1b7', { label: 'blunder', winBefore: 0.9, winAfter: 0.5, best: ['b1c1'], reply: pv('e4e1 g1h2 e1e7 h2g1 e7e1') });
  assert.doesNotMatch(tell(quiet).text, /berulang/, 'Qe7 bukan skak, jadi lawannya bebas memilih langkah lain');
});

// ---------- ancaman yang diciptakan sebuah langkah ----------
/** Tempelkan ancaman ke langkah terbaik atau balasannya, seperti yang dilakukan buildReview. */
const aim = (r, side, score, line) => {
  const g = new Chess(side === 'best' ? r.fenBefore : r.fen), u = r[side].pv[0]; g.move({ from: u.slice(0, 2), to: u.slice(2, 4) });
  const fen = passTurn(g.fen()); return { ...r, [side]: { ...r[side], aim: { ...score, fen, pv: pv(line), san: sanLine(fen, pv(line), 5) } } };
};
// 12. Qh5 Ne5: kuda membuka jalan Bg4, yang memburu menteri h5.
const loose = make('r1b2rk1/ppp2p2/2n2q1p/2bp4/3p3N/1B6/PPP2PPP/RN1Q1RK1 w - - 0 12', 'd1h5', { winBefore: 0.31, winAfter: 0.22, best: pv('h4f3 c8e6 f1e1'), reply: pv('c6e5 b1d2') });
test('balasan yang tampak tenang dijelaskan lewat ancamannya', () => {
  const r = aim(loose, 'reply', { cp: -900 }, 'c8g4 h5e5 f6e5 b1d2'), { text, lesson } = tell(r);
  assert.match(text, /^Setelah Qh5, balasan Ne5 mengancam Bg4 \(untung sekitar 6 poin material\)\./);
  assert.doesNotMatch(text, /tidak kehilangan material/); assert.match(lesson, /balasan terkuat lawan/);
  assert.equal(facts(r).motif, 'positional', 'materialnya belum hilang, jadi kategori Pola tidak berubah');
});
test('langkah terbaik dijelaskan lewat ancaman yang dibuatnya', () => {
  const base = make('4k3/8/5n2/8/4P3/8/5PP1/4K3 w - - 0 1', 'g2g3', { ...QUIET, best: pv('e4e5 f6g8 e1e2'), reply: ['e8e7'] });
  assert.match(tell(aim(base, 'best', { cp: 400 }, 'e5f6 e8f7')).text, /e5 menyerang kuda di f6 dan mengancam exf6 \(untung sekitar 3 poin material\)/);
  const bare = make('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'h2h3', { ...QUIET, best: pv('g2g3 h7h6'), reply: ['h7h6'] });
  assert.match(tell(aim(bare, 'best', { mate: 1 }, 'd1d8')).text, /g3 mengancam skakmat lewat Rd8#/);
});
test('melewatkan langkah yang mengancam jadi sebabnya kalau tidak ada sebab lain', () => {
  const r = aim(make('4k3/8/5n2/8/4P3/8/5PP1/4K3 w - - 0 1', 'g2g3', { ...QUIET, best: pv('e4e5 f6g8 e1e2'), reply: ['e8e7'] }), 'best', { cp: 400 }, 'e5f6 e8f7');
  const { text, lesson } = tell(r);
  assert.match(text, /^g3 melewatkan langkah yang membuat ancaman\. Posisimu berubah dari sedikit unggul jadi seimbang\. e5 menyerang kuda di f6/);
  assert.match(lesson, /ancaman/); assert.equal(tell(r, false).lesson, '');
  assert.match(recap({ rows: [{ ...r, loss: 0.1 }] }, { color: 'w', result: 'loss', reason: '' }), /melewatkan langkah yang membuat ancaman\..*mengancam exf6/, 'ringkasan ikut menyebut langkah yang terlewat');
});
test('tanpa ancaman yang lolos saringan, teksnya tetap seperti semula', () => {
  assert.equal(tell(aim(loose, 'reply', { cp: -230 }, 'c8g4 h5e5 f6e5 b1d2')).text, tell(loose).text);
});

// ---------- ringkasan game ----------
const at = (r, ply, loss) => ({ ...r, ply, loss });
const sum = (rows, o) => {
  const text = recap({ rows }, { color: 'w', result: 'loss', reason: 'menyerah', ...o });
  assert.deepEqual(auditSummary(text, rows, []), [], text);
  return text;
};
const calm = make('4k3/p7/8/8/8/8/P7/4K3 w - - 0 1', 'e1f1', { ...QUIET, best: ['e1e2'], reply: ['e8e7'] });
const fine = make('4k3/p7/8/8/8/8/P7/4K3 w - - 0 1', 'e1f1', { label: 'best' });

test('ringkasan menyebut pola yang berulang, langkahnya, titik terbesar, dan yang dilatih', () => {
  const text = sum([at(fine, 1, 0), at(b3, 29, 0.12), at(calm, 33, 0.06), at(b3, 39, 0.3)]);
  assert.match(text, /^Kamu kalah karena menyerah\. 2 dari 3 kesalahanmu polanya sama: ancaman lawan tidak dijawab \(15\. b3 dan 20\. b3\)\./);
  assert.match(text, /Titik terbesarnya 20\. b3\. Sebelum b3, lawan sudah mengancam Bg5/);
  assert.match(text, /Latih satu hal ini: sebelum memilih langkah, tanya: kalau aku diam saja/);
});
test('tanpa pola berulang, ringkasan hanya membahas titik terbesar', () => {
  const text = sum([at(calm, 9, 0.06), at(b3, 39, 0.3)]);
  assert.doesNotMatch(text, /polanya sama/); assert.match(text, /Ada 2 langkahmu yang perlu dibahas\. Titik terbesarnya 20\. b3\./);
  const vague = sum([at(calm, 9, 0.06), at(calm, 11, 0.07)]);
  assert.doesNotMatch(vague, /polanya sama|Latih/, '"posisi memburuk" bukan pola yang bisa dilatih');
});
test('kesalahan lawan tidak dihitung, dan game bersih dipuji', () => {
  const text = sum([at(fine, 1, 0), at(e6, 8, 0.2)], { result: 'win', reason: 'skakmat' });
  assert.equal(text, 'Kamu menang karena skakmat. Kamu bermain bersih tanpa kesalahan berarti!');
  assert.match(sum([at(fine, 1, 0)], { result: 'draw', reason: '' }), /^Hasilnya remis\. /);
});
test('sebab berakhirnya game ditulis dari sisi murid', () => {
  const head = (result, reason) => sum([at(fine, 1, 0)], { result, reason }).split('.')[0];
  assert.equal(head('win', 'menyerah'), 'Kamu menang karena lawan menyerah');
  assert.equal(head('win', 'waktu habis'), 'Kamu menang karena waktu lawan habis');
  assert.equal(head('win', 'ditinggalkan'), 'Kamu menang karena lawan meninggalkan game');
  assert.equal(head('loss', 'waktu habis'), 'Kamu kalah karena waktumu habis');
  assert.equal(head('loss', 'ditinggalkan'), 'Kamu kalah karena kamu meninggalkan game');
  assert.equal(head('draw', 'sepakat remis'), 'Hasilnya remis lewat kesepakatan');
  assert.equal(head('draw', 'pengulangan'), 'Hasilnya remis karena pengulangan');
});
test('kesempatan yang terlewat di titik terbesar disebut lengkap di ringkasan', () => {
  const r = make('4k3/8/8/3p4/8/1B6/8/4K3 w - - 0 1', 'e1d1', { ...QUIET, best: ['b3d5'], reply: ['e8e7'] });
  assert.match(sum([at(r, 39, 0.3)]), /melewatkan kesempatan memenangkan material\. Bxd5 memenangkan pion dengan aman/);
});
