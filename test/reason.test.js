// Fakta sebab-akibat: ancaman yang sudah ada, pola taktik, dan efek balasan.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { ground, audit, patterns, threat, effects, aims } from '../server/ground.js';
import { sanLine, passTurn } from '../server/classify.js';
import { explainMoves } from '../server/coach.js';

const row = (fenBefore, uci, { best, reply, threat: t, ...o }) => {
  const g = new Chess(fenBefore), m = g.move({ from: uci.slice(0, 2), to: uci.slice(2, 4) });
  return { ply: 1, color: m.color, san: m.san, uci, label: 'blunder', phase: 'middlegame', isBest: false, fenBefore, fen: m.after, recapOn: null, winBefore: 0.5, winAfter: 0.2, eval: { cp: 0 }, spent: 3, over: null, second: null,
    best: { cp: 0, uci: best[0], pv: best, san: sanLine(fenBefore, best) }, reply: { pv: reply, san: sanLine(m.after, reply) },
    threat: t ? { fen: passTurn(fenBefore), san: sanLine(passTurn(fenBefore), t.pv), ...t } : null, ...o };
};
// 20. b3?? Bg5: dua benteng Putih di f4 dan c1 segaris.
const TWO_ROOKS = '5r1k/3q4/5b2/5p2/5R2/5Q2/1P6/2R4K w - - 0 1';
const b3 = row(TWO_ROOKS, 'b2b3', { best: ['f4f5'], reply: ['f6g5', 'f4d4', 'g5c1'], threat: { cp: -300, pv: ['f6g5', 'f4d4', 'g5c1'] } });

test('tusukan: buah di belakang ikut kena kalau yang depan pergi', () => {
  const g = new Chess(TWO_ROOKS); g.move('b3');
  assert.deepEqual(patterns(g.fen(), 'f6g5', 'w'), ['Bg5 menusuk benteng f4 murid: di belakangnya, segaris, ada benteng c1 murid']);
});
test('garisnya terhalang atau sasarannya tidak rugi: bukan tusukan', () => {
  assert.deepEqual(patterns('5r1k/3q4/5b2/5p2/5R2/4PQ2/8/2R4K b - - 0 1', 'f6g5', 'w'), []);
  assert.deepEqual(patterns('6k1/8/5q2/8/5N2/6P1/3B4/4K3 b - - 0 1', 'f6g5', 'w'), []);
});
test('paku, garpu, dan serangan terbuka dari buah yang tidak bergerak', () => {
  assert.match(patterns('4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', 'f1b5', 'w').join(), /Bb5 memaku kuda c6 lawan ke raja e8 lawan/);
  assert.match(patterns('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7', 'w').join(), /Nc7\+ menyerang dua sasaran sekaligus: benteng a8 lawan, raja e8 lawan/);
  assert.match(patterns('4k3/8/5q2/8/3N4/8/1B6/4K3 w - - 0 1', 'd4b3', 'w').join(), /Nb3 membuka serangan gajah b2 murid ke menteri f6 lawan/);
});
test('garpu di petak yang bisa dimakan dengan untung bukan garpu', () => {
  assert.doesNotMatch(patterns('r2qk3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'd5c7', 'w').join(), /dua sasaran/);
});
test('skakmat tidak perlu pola tambahan', () => {
  assert.deepEqual(patterns('n5k1/5ppp/8/8/8/8/8/K3R3 w - - 0 1', 'e1e8', 'w'), []);
});
test('ancaman nyata: menang material kalau pelaku diam, dan dijalankan sebagai balasan', () => {
  assert.deepEqual(threat(b3), { san: ['Bg5', 'Rd4', 'Bxc1'], net: 5, mate: null, played: true });
  assert.equal(threat({ ...b3, reply: { pv: ['h8g8'], san: ['Kg8'] } }).played, false);
});
test('kehilangan tempo saja bukan ancaman', () => {
  assert.equal(threat({ ...b3, threat: { ...b3.threat, pv: ['h8g8'], san: ['Kg8'] } }), null, 'tidak ada material yang hilang');
  assert.equal(threat({ ...b3, threat: { ...b3.threat, cp: -5 } }), null, 'peluang menang nyaris tidak berubah');
  assert.equal(threat({ ...b3, threat: null }), null);
});
test('ancaman skakmat selalu dihitung', () => {
  assert.equal(threat({ ...b3, threat: { ...b3.threat, cp: undefined, mate: -2 } }).mate, 2);
  assert.equal(threat({ ...b3, threat: { ...b3.threat, pv: ['h8g8'], san: ['Kg8'], cp: undefined, mate: 2 } }), null, 'mat milik pelaku sendiri bukan ancaman lawan');
});
// Ancaman yang diciptakan langkah terbaik (e5 menyerang kuda f6) atau balasan lawan.
const after = (fen, u) => { const g = new Chess(fen); g.move({ from: u.slice(0, 2), to: u.slice(2, 4) }); return passTurn(g.fen()); };
const aimed = (r, side, score, line, o = {}) => { const fen = after(side === 'best' ? r.fenBefore : r.fen, r[side].pv[0]); return { ...r, ...o, [side]: { ...r[side], aim: { ...score, fen, pv: line, san: sanLine(fen, line) } } }; };
const PUSH = row('4k3/7p/3p1n2/8/4P3/8/6P1/4K3 w - - 0 1', 'g2g3', { best: ['e4e5', 'e8e7'], reply: ['f6e4', 'e1e2'], winBefore: 0.6, winAfter: 0.4 });
test('ancaman ciptaan: menang material atau skakmat kalau dibiarkan', () => {
  assert.deepEqual(aims(aimed(PUSH, 'best', { cp: 500 }, ['e5f6', 'e8f7'])), { best: { san: ['exf6', 'Kf7'], net: 3, mate: null }, reply: null });
  assert.equal(aims(aimed(PUSH, 'best', { mate: 3 }, ['e1e2'])).best.mate, 3);
  assert.deepEqual(aims(PUSH), { best: null, reply: null });
});
test('ancaman ciptaan disaring: tidak berarti, terlalu jauh, atau skakmat milik lawan', () => {
  assert.equal(aims(aimed(PUSH, 'best', { cp: 130 }, ['e5f6', 'e8f7'])).best, null, 'peluang menang nyaris tidak berubah');
  assert.equal(aims(aimed(PUSH, 'best', { cp: 500 }, ['e1e2', 'h7h6', 'e2e1', 'h6h5', 'e5f6'])).best, null, 'baru menang di langkah ketiga');
  assert.equal(aims(aimed(PUSH, 'best', { mate: -3 }, ['e1e2'])).best, null);
  assert.equal(aims(aimed(PUSH, 'best', { mate: 7 }, ['e1e2'])).best, null, 'skakmat yang terlalu jauh');
});
test('ancaman yang sudah ada sebelum langkahnya bukan ciptaan langkah itu', () => {
  // Rxd8 sudah bisa dimainkan sebelum g3.
  const r = row('3n2k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'h2h3', { best: ['g2g3', 'h7h6'], reply: ['h7h6'], winBefore: 0.6 });
  assert.equal(aims(aimed(r, 'best', { cp: 900 }, ['d1d8', 'g8h7'])).best, null);
});
test('balasan yang sama terhadap langkah terbaik bukan pembeda', () => {
  const r = row('4k3/7p/3p1n2/8/4P3/3P4/6P1/4K3 w - - 0 1', 'g2g3', { best: ['g2g4', 'f6g4'], reply: ['h7h5', 'e1e2'], winBefore: 0.6, winAfter: 0.5 });
  const t = (x) => aims(aimed(x, 'reply', { cp: -500 }, ['h5h4', 'e1e2', 'h4g3'])).reply;
  assert.ok(t(r)); assert.equal(t({ ...r, best: { ...r.best, pv: ['g2g4', 'h7h5'] } }), null);
});

test('DATA memuat ancaman, pola, dan efek balasan', () => {
  const { data } = ground(b3, 'w');
  assert.match(data.ancaman_sebelum_langkah.varian[0], /Bg5 \(lawan\)/);
  assert.equal(data.ancaman_sebelum_langkah.dijalankan_sebagai_balasan, true);
  assert.match(data.ancaman_sebelum_langkah.akibat, /lawan untung 5 poin material/);
  assert.match(data.pola_balasan.join(), /menusuk benteng f4 murid/);
  assert.match(data.efek_balasan.join(), /benteng f4 murid dapat penyerang baru/);
});
test('efek menyebut pemilik buah sebagai murid atau lawan, siapa pun yang melangkah', () => {
  assert.match(effects(b3.fen, 'f6g5', 'w').join(), /benteng f4 murid/);
  assert.match(effects(b3.fen, 'f6g5', 'b').join(), /benteng f4 lawan/);
});
test('material di semua varian dihitung dari posisi sebelum langkah', () => {
  // Bxc6 memakan kuda (+3), lalu dimakan balik (-3): impas, bukan rugi 3.
  const r = row('4k3/1p6/2n5/1B6/8/8/8/4K3 w - - 0 1', 'b5c6', { best: ['b5c6', 'b7c6'], reply: ['b7c6'] });
  assert.match(ground(r, 'w').data.balasan_terkuat[0], /material murid 0$/);
});
test('kata menusuk hanya lolos kalau memang ada tusukan', () => {
  assert.deepEqual(audit('Bg5 menusuk dua bentengmu.', ground(b3, 'w')), []);
  const calm = { ...b3, reply: { pv: ['h8g8'], san: ['Kg8'] }, threat: null };
  assert.match(audit('Kg8 menusuk dua bentengmu.', ground(calm, 'w')).join(), /menyebut tusukan/);
});
test('langkah dari varian ancaman boleh disebut, langkah karangan tetap ditolak', () => {
  const r = { ...b3, reply: { pv: ['h8g8'], san: ['Kg8'] } }, g = ground(r, 'w');
  assert.deepEqual(audit('Lawan mengancam Bg5.', g), []);
  assert.match(audit('Lawan mengancam Bh4.', g)[0], /tidak ada di varian/);
});
test('penulis dan pemeriksa sama-sama menerima ancaman dan pola', async () => {
  const seen = [], reply = JSON.stringify({ moves: { 1: { text: 'Bg5 menusuk dua bentengmu.', lesson: '' } } });
  const { moves } = await explainMoves({ rows: [b3], opening: null }, 'w', [1], 'kalah', { summary: false, ask: async (system, prompt) => { seen.push({ system, prompt }); return reply; } });
  assert.equal(moves[1].text, 'Bg5 menusuk dua bentengmu.');
  assert.equal(seen.length, 2);
  for (const { system, prompt } of seen) { assert.match(prompt, /"dijalankan_sebagai_balasan":true/); assert.match(prompt, /Bg5 menusuk benteng f4 murid/); assert.match(system, /ancaman_sebelum_langkah/); assert.match(system, /pola_/); }
});
