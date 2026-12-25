// Penjelasan game orang lain: kedua pemain disebut setara, tanpa "kamu" dan "lawanmu", baik dari data engine maupun dari Claude.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { fallback, recap } from '../server/explain.js';
import { ground, audit, replay } from '../server/ground.js';
import { explainMoves, keyPlies } from '../server/coach.js';
import { named, studentOf } from '../server/voice.js';
import { passTurn, sanLine } from '../server/classify.js';

const make = (fenBefore, uci, { best = [uci], reply = [], threat = null, ...o } = {}) => {
  const m = new Chess(fenBefore).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return { ply: 9, color: m.color, san: m.san, uci, label: 'inaccuracy', phase: 'middlegame', spent: null, isBest: best[0] === uci, fenBefore, fen: m.after, recapOn: null, owed: 0, winBefore: 0.55, winAfter: 0.45, loss: 0.1, eval: { cp: 0 }, over: null, second: null,
    best: { cp: 0, uci: best[0], pv: best, san: sanLine(fenBefore, best) }, reply: { pv: reply, san: sanLine(m.after, reply) },
    threat: threat && { ...threat, fen: passTurn(fenBefore), san: sanLine(passTurn(fenBefore), threat.pv) }, ...o };
};
/** Teks netral, setelah dipastikan tidak menyapa pemain dan lolos pemeriksa klaim. */
const tell = (r) => {
  const t = fallback(r, null), g = ground(r, null);
  for (const a of [r.best.aim, r.reply.aim]) if (a) g.lines.push(replay(a.fen, a.pv, 'w'));
  assert.doesNotMatch(t.text, /\b(?:kamu|lawan|lawanmu|murid)\b|(?:pion|kuda|gajah|benteng|menteri|raja|posisi)mu\b/i, t.text);
  assert.deepEqual([...audit(t.text, g), ...audit(t.lesson, { ...g, mated: true })], [], t.text);
  return t;
};
const b3 = make('5r1k/3q4/5b2/5p2/5R2/5Q2/1P6/2R4K w - - 0 1', 'b2b3', { label: 'blunder', best: ['f4f5'], reply: ['f6g5', 'f4d4', 'g5c1'], threat: { cp: -300, pv: ['f6g5', 'f4d4', 'g5c1'] } });
const pin = make('4k3/3n3p/8/8/8/8/4B3/4K3 b - - 0 1', 'h7h6', { best: ['e8e7'], reply: ['e2b5'] });
const mated = make('8/1R5p/6pk/4p3/4P3/7P/1R1n1QPK/2q5 b - - 8 47', 'd2e4', { label: 'blunder', best: ['d2f1', 'f2f1', 'c1f1', 'g2g3'], reply: ['f2h4'], eval: { mate: 1 }, winAfter: 0, loss: 0.5 });

test('kesalahan dijelaskan dengan sebutan Putih dan Hitam, dari sisi pelakunya', () => {
  assert.match(tell(b3).text, /Hitam sudah mengancam Bg5.*Bg5 menusuk benteng Putih di f4: di belakangnya, segaris, ada benteng Putih di c1/);
  assert.match(tell(pin).text, /balasan Bb5 memaku kuda Hitam di d7 ke raja Hitam di e8/);
  assert.match(tell(mated).text, /Setelah Nxe4, Putih punya skakmat paksa dalam 1 langkah, mulai dari Qh4#/);
});
test('kesalahan kedua warna sama-sama diberi pelajaran, bukan saran memanfaatkan lawan', () => {
  assert.equal(tell(mated).lesson, fallback(mated, true).lesson);
  assert.equal(tell(b3).lesson, fallback(b3, true).lesson);
});
test('semua label lain juga netral', () => {
  const great = make('r2q1rk1/pppPp2p/8/3P1p2/2Pb1p2/2N5/PP2Q1PP/2R2RK1 w - - 1 17', 'g1h1', { label: 'great', best: ['g1h1', 'd8d7', 'c1e1'], reply: ['d8d7', 'f1f4'], second: { cp: -434, san: 'Rf2' }, winAfter: 0.54 });
  assert.match(tell(great).text, /^Putih sedang diskak gajah di d4\..*membuat posisi Putih jelas tertinggal/);
  const gift = make('3r1rk1/ppp1qppp/2n1bn2/2b5/2P5/P1NP1N2/1P2BPPP/R1BQ1RK1 b - - 4 10', 'e6c4', { label: 'brilliant', best: ['e6c4', 'c1g5'], reply: ['b2b4', 'c5b6', 'd3c4', 'd8d1', 'f1d1'], winAfter: 0.52 });
  assert.match(tell(gift).text, /^Hitam mengorbankan material.*Putih lebih baik menolaknya dengan b4/);
  for (const label of ['best', 'excellent', 'good', 'book', 'forced', 'inaccuracy', 'mistake', 'miss']) for (const r of [b3, pin, mated, great]) tell({ ...r, label });
  // Pertukaran: pemakan baliknya disebut namanya.
  assert.match(tell(make('4k3/8/2p5/3n4/8/2N5/8/4K3 w - - 0 1', 'c3d5', { best: ['e1e2'], reply: ['c6d5'] })).text, /Nxd5 menukar kuda: Hitam memakan balik lewat cxd5/);
});

const row = (r, ply, o = {}) => ({ ...r, ply, ...o });
test('ringkasan menyebut pemenang dan kesalahan kedua pemain', () => {
  const rows = [row(b3, 9), row(mated, 10), row(mated, 12)], other = { src: 'lain', color: 'w', me: { name: 'theloyalwolf' }, foe: { name: 'Hikaru' } };
  const text = recap({ rows }, { ...other, result: 'win', reason: 'menyerah' });
  assert.match(text, /^Putih menang karena Hitam menyerah\. /); assert.match(text, /Hitam membuat 2 kesalahan/); assert.match(text, /Putih membuat 1 kesalahan/); assert.match(text, /Titik terbesarnya 5\.\.\. Nxe4 dari Hitam\./);
  assert.doesNotMatch(text, /\bkamu|kesalahanmu|lawanmu/i);
  const head = (result, reason) => recap({ rows: [] }, { ...other, result, reason });
  assert.match(head('loss', 'waktu habis'), /^Hitam menang karena waktu Putih habis\. Kedua pemain bermain bersih/);
  assert.match(head('loss', 'skakmat'), /^Hitam menang karena skakmat\./); assert.match(head('win', 'ditinggalkan'), /^Putih menang karena Hitam meninggalkan game\./);
  assert.match(head('draw', 'sepakat remis'), /^Hasilnya remis lewat kesepakatan\./); assert.match(head('draw', 'pengulangan'), /^Hasilnya remis karena pengulangan\./);
  assert.equal(named(head('win', 'menyerah'), other).split('.')[0], 'theloyalwolf menang karena Hikaru menyerah');
});
test('nama pemain hanya dipasang di game orang lain', () => {
  const own = { color: 'b', me: { name: 'aku' }, foe: { name: 'dia' } };
  assert.equal(named('Putih unggul, kuda Hitam di c6, petak putih.', { src: 'lain', color: 'w', me: { name: 'A$&' }, foe: { name: 'B' } }), 'A$& unggul, kuda B di c6, petak putih.');
  assert.equal(named('Putih unggul.', own), 'Putih unggul.'); assert.equal(named(null, { ...own, src: 'lain' }), null);
  assert.deepEqual([studentOf(own), studentOf({ ...own, src: 'stockfish' }), studentOf({ ...own, src: 'lain' })], ['b', 'b', null]);
});

// ---------- Claude ----------
test('momen penting diambil dari kedua pemain dengan bobot yang sama', () => {
  const rows = [row(b3, 1, { label: 'mistake', color: 'w' }), row(mated, 2, { label: 'mistake', color: 'b' }), row(b3, 3, { label: 'best' }), row(mated, 4, { label: 'great', color: 'b' })];
  assert.deepEqual(keyPlies(rows, null), [1, 2, 4]); assert.deepEqual(keyPlies(rows, 'w'), [1]);
});
test('DATA untuk Claude memakai Putih dan Hitam', () => {
  const own = JSON.stringify(ground(b3, 'w').data), text = JSON.stringify(ground(b3, null).data);
  assert.doesNotMatch(text, /murid|(?<![a-z])lawan(?![a-z])/); assert.match(own, /murid/);
  const { data } = ground(mated, null);
  assert.deepEqual([data.pelaku, Object.keys(data).includes('penilaian_untuk_Putih'), data.skakmat_paksa.sesudah_langkah_ini], ['Hitam', true, 'Putih punya skakmat paksa dalam 1 langkah']);
  assert.match(data.posisi_sebelum.buah_Hitam, /menteri c1/);
});
const run = async (say, { summary = 'Awas Qh4#.' } = {}) => {
  const seen = [], ask = async (system, prompt) => { seen.push([system, prompt]); return system.includes('inti pelajaran game') ? JSON.stringify({ summary }) : JSON.stringify({ moves: { 1: { text: say, lesson: 'Cek dulu semua skak sebelum kamu melangkah.' } } }); };
  return { seen, res: await explainMoves({ rows: [row(mated, 1)], opening: null }, null, [1], 'kalah', { ask }) };
};
test('prompt Claude netral: tidak ada murid yang bermain, dan username tidak ikut dikirim', async () => {
  const { seen, res } = await run('Hitam memakan pion di e4, lalu Qh4# dari Putih langsung skakmat.');
  assert.equal(res.moves[1].by, 'claude'); assert.equal(res.summary, 'Awas Qh4#.'); assert.equal(seen.length, 3);
  for (const [system, prompt] of seen) {
    assert.match(system, /"Putih" dan "Hitam"/); assert.doesNotMatch(system, /[Mm]urid = "kamu"|untuk_murid/);
    assert.doesNotMatch(prompt, /[Mm]urid|(?<![a-z])lawan(?![a-z])/); assert.match(prompt, /^Hasil game: Putih kalah\./);
  }
});
test('draf yang tetap menyapa pemain dengan "kamu" ditolak', async () => {
  const { seen, res } = await run('Kamu memakan pion di e4, lalu Qh4# langsung skakmat.');
  assert.deepEqual(Object.keys(res.moves), []); assert.match(res.rejected[1][0], /Putih.*Hitam/);
  assert.match(seen[1][1], /"peringatan":\[".*Putih/, 'pemeriksa diberi tahu');
});
