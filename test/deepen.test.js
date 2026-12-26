import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { deepen } from '../server/deepen.js';
import { buildReview, passTurn } from '../server/classify.js';

const PGN = '1. a3 a6 2. h3 h6 3. Nc3 Nc6 *', game = { pgn: PGN, tc: '600', color: 'w' };
const fens = (() => { const g = new Chess(); g.loadPgn(PGN); const h = g.history({ verbose: true }); return [h[0].before, ...h.map((m) => m.after)]; })();
const legal = (fen, n = 0) => new Chess(fen).moves({ verbose: true })[n].lan;
const line = (fen, cp) => ({ depth: 15, lines: [{ cp, pv: [legal(fen)] }, { cp: cp - 1, pv: [legal(fen, 1)] }] });
// Dangkal: 3. Nc3 (ply 5) terlihat blunder. Skor lain datar.
const shallow = () => fens.map((f, i) => line(f, i >= 5 ? -300 : 0));

/** Engine tiruan: mencatat permintaan, menjawab skor per indeks posisi. */
const engine = (score) => { const calls = []; return { calls, run: async (fen, o) => { calls.push({ fen, ...o }); const i = fens.indexOf(fen); return { ...line(fen, i < 0 ? -200 : score(i)), depth: 22 }; } }; };

test('hanya posisi di sekitar momen penting yang dihitung ulang, dengan node lebih banyak', async () => {
  const e = engine((i) => (i >= 5 ? -300 : 0)), out = await deepen(game, shallow(), e.run, { nodes: 4000 });
  const deep = e.calls.filter((c) => c.nodes === 4000).map((c) => fens.indexOf(c.fen)).sort();
  assert.deepEqual(deep, [4, 5]);
  assert.deepEqual(out.map((x) => x.depth), [15, 15, 15, 15, 22, 22, 15]);
});
test('ancaman lawan dicari di posisi sebelum momen penting', async () => {
  const e = engine((i) => (i >= 5 ? -300 : 0)), out = await deepen(game, shallow(), e.run, { nodes: 4000 });
  assert.equal(out[4].threat.cp, -200);
  assert.equal(e.calls.filter((c) => c.fen === passTurn(fens[4])).length, 1);
  assert.equal(buildReview(PGN, out, '600').rows[4].threat.fen, passTurn(fens[4]));
  assert.equal(out.filter((x) => x.threat).length, 1);
});
test('kesalahan yang ternyata bukan kesalahan kehilangan labelnya', async () => {
  const out = await deepen(game, shallow().map((x, i) => (i === 6 ? line(fens[6], 0) : x)), engine(() => 0).run, { nodes: 4000 });
  assert.equal(buildReview(PGN, out, '600').rows[4].loss, 0);
});
test('momen baru yang muncul setelah hitung ulang ikut dihitung', async () => {
  // Dalam: posisi 5 ternyata seimbang, jadi giliran ply 6 yang sekarang tampak aneh dan harus diperiksa juga.
  const e = engine((i) => (i === 6 ? 400 : 0)), black = { ...game, color: 'b' };
  const start = fens.map((f, i) => line(f, i === 5 ? 300 : i === 6 ? 400 : 0));
  await deepen(black, start, e.run, { nodes: 4000 });
  assert.ok(e.calls.some((c) => c.fen === fens[6] && c.nodes === 4000));
});
test('posisi yang sudah selesai tidak dihitung', async () => {
  const start = '7k/8/6K1/8/8/8/8/5Q2 w - - 0 1', end = new Chess(start); end.move('Qf7'); // stalemate
  const pgn = `[SetUp "1"]\n[FEN "${start}"]\n\n1. Qf7 1/2-1/2`, asked = [];
  const evals = [{ depth: 15, lines: [{ mate: 1, pv: ['f1f8'] }, { mate: 2, pv: ['f1a1'] }] }, { depth: 0, over: 'draw', lines: [{ cp: 0, pv: [] }] }];
  const out = await deepen({ pgn, tc: '600', color: 'w' }, evals, async (fen) => { asked.push(fen); return fen === start ? evals[0] : { depth: 9, lines: [{ cp: 0, pv: [legal(fen)] }] }; }, { nodes: 4000 });
  assert.ok(asked.includes(start)); assert.ok(!asked.includes(end.fen())); assert.equal(out[1].over, 'draw');
});
test('saat diskak tidak ada ancaman yang dicari', async () => {
  const pgn = '1. e4 e5 2. Bc4 d6 3. Bxf7+ Ke7 *', g = new Chess(); g.loadPgn(pgn);
  const h = g.history({ verbose: true }), f = [h[0].before, ...h.map((m) => m.after)], asked = [];
  const out = await deepen({ pgn, tc: '600', color: 'b' }, f.map((x, i) => line(x, i === 6 ? 300 : -200)), async (fen) => { asked.push(fen); return line(fen, f.indexOf(fen) === 6 ? 300 : -200); }, { nodes: 4000 });
  assert.ok(asked.includes(f[5])); assert.ok(!asked.includes(passTurn(f[5]))); assert.equal(out[5].threat, undefined);
});
/** Posisi sesudah langkah terbaik di posisi `i`, dengan giliran dioper kembali ke pelakunya. */
const quietly = (i, u = legal(fens[i])) => { const g = new Chess(fens[i]); g.move({ from: u.slice(0, 2), to: u.slice(2, 4) }); return passTurn(g.fen()); };
test('untuk tiap kesalahan, ancaman langkah terbaik dan ancaman balasan lawan ikut dicari', async () => {
  const e = engine((i) => (i >= 5 ? -300 : 0)), out = await deepen(game, shallow(), e.run, { nodes: 4000 });
  assert.deepEqual(e.calls.filter((c) => c.nodes === 500).map((c) => c.fen).sort(), [quietly(4), quietly(5)].sort());
  assert.deepEqual(out.map((x) => !!x.aim), [false, false, false, false, true, true, false]);
  const { best, reply } = buildReview(PGN, out, '600').rows[4];
  assert.equal(best.aim.fen, quietly(4)); assert.equal(reply.aim.fen, quietly(5)); assert.equal(best.aim.cp, -200); assert.equal(best.aim.san.length, 1);
});
test('ancaman untuk langkah terbaik yang sudah berganti tidak dipakai', async () => {
  const out = await deepen(game, shallow(), engine((i) => (i >= 5 ? -300 : 0)).run, { nodes: 4000 });
  const other = legal(fens[4], 3); out[4] = { ...out[4], lines: [{ cp: 0, pv: [other] }] };
  assert.equal(buildReview(PGN, out, '600').rows[4].best.aim, null);
});
test('game yang sudah diperdalam cukup dilengkapi ancamannya, dan tidak bertanya dua kali', async () => {
  const e = engine((i) => (i >= 5 ? -300 : 0)), out = await deepen(game, shallow(), e.run, { nodes: 4000, from: 1 });
  assert.deepEqual(e.calls.map((c) => c.nodes), [500, 500]);
  const again = engine(() => 0); await deepen(game, out, again.run, { nodes: 4000, from: 1 });
  assert.equal(again.calls.length, 0);
});
test('langkah terbaik yang menskak tidak punya giliran untuk dioper', async () => {
  const pgn = '1. e4 f5 2. a3 g5 *', g = new Chess(); g.loadPgn(pgn);
  const h = g.history({ verbose: true }), f = [h[0].before, ...h.map((m) => m.after)], asked = [];
  // 2... g5 blunder karena Qh5#; di posisi terakhir langkah terbaiknya skakmat.
  const evals = f.map((x, i) => (i === 4 ? { depth: 9, lines: [{ cp: 900, pv: ['d1h5'] }] } : line(x, 0)));
  const out = await deepen({ pgn, tc: '600', color: 'b' }, evals, async (fen) => { asked.push(fen); return line(fen, 0); }, { nodes: 4000, from: 1 });
  assert.equal(out[4].aim, undefined); assert.ok(out[3].aim); assert.equal(asked.length, 1);
});
test('kemajuan dilaporkan sampai selesai', async () => {
  const seen = []; await deepen(game, shallow(), engine((i) => (i >= 5 ? -300 : 0)).run, { nodes: 4000, step: (n, total) => seen.push([n, total]) });
  assert.deepEqual(seen.at(-1), [5, 5]);
});

// 3. Bxf7+ mengorbankan gajah. Dangkal: rugi sedikit, jadi labelnya cuma "good" dan bukan momen penting.
const SAC = '1. e4 e5 2. Bc4 d6 3. Bxf7+ Ke7 *', sac = { pgn: SAC, tc: '600', color: 'b' };
const sacFens = (() => { const g = new Chess(); g.loadPgn(SAC); const h = g.history({ verbose: true }); return [h[0].before, ...h.map((m) => m.after)]; })();
const sacShallow = () => sacFens.map((f, i) => line(f, i >= 5 ? -40 : 0));
const sacEngine = (score) => { const calls = []; return { calls, run: async (fen, o) => { const i = sacFens.indexOf(fen); calls.push({ i, fen, ...o }); return { ...line(fen, i < 0 ? 0 : score(i)), depth: 22 }; } }; };
const deepOnes = (e) => e.calls.filter((c) => c.nodes === 4000).map((c) => c.i).sort();
test('calon korban dihitung ulang sebelum dan sesudah langkahnya, walau labelnya biasa saja', async () => {
  assert.equal(buildReview(SAC, sacShallow(), '600').rows[4].label, 'good');
  const e = sacEngine(() => 0), out = await deepen(sac, sacShallow(), e.run, { nodes: 4000 });
  assert.deepEqual(deepOnes(e), [4, 5]);
  assert.equal(buildReview(SAC, out, '600').rows[4].label, 'brilliant');
  assert.ok(out[4].threat, 'begitu jadi momen penting, ancaman lawannya ikut dicari');
});
test('analisis lama ikut memeriksa korbannya, dan ancaman yang sudah tersimpan tidak hilang', async () => {
  const old = sacShallow(), threat = { cp: 7, pv: ['d8h4'] }; old[4].threat = threat;
  const e = sacEngine(() => 0), out = await deepen(sac, old, e.run, { nodes: 4000, from: 2 });
  assert.deepEqual(deepOnes(e), [4, 5]); assert.equal(out[4].threat, threat); assert.equal(out[4].depth, 22);
  assert.equal(e.calls.length, 2, 'ancamannya tidak ditanyakan lagi');
});
test('korban yang jelas merugikan tidak dihitung ulang di analisis lama', async () => {
  const e = sacEngine(() => 0); await deepen(sac, sacFens.map((f, i) => line(f, i >= 5 ? -400 : 0)), e.run, { nodes: 4000, from: 2 });
  assert.deepEqual(deepOnes(e), []);
});
