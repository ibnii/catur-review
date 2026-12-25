// Ketahanan pelatih: Claude yang gagal, melewatkan langkah, atau salah tidak boleh menghilangkan penjelasan yang sudah jadi.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { explainMoves, planCoach, mergeCoach, COACH_VERSION as V, MAX_TRIES } from '../server/coach.js';
import { CoachError } from '../server/claude.js';
import { sanLine } from '../server/classify.js';
import { auditSummary } from '../server/ground.js';

// 47...Nxe4?? 48.Qh4#; seharusnya Nf1+.
const fenBefore = '8/1R5p/6pk/4p3/4P3/7P/1R1n1QPK/2q5 b - - 8 47', played = new Chess(fenBefore); played.move('Nxe4');
const pv = ['d2f1', 'f2f1', 'c1f1', 'g2g3'];
const row = { color: 'b', san: 'Nxe4', uci: 'd2e4', label: 'blunder', loss: 0.5, phase: 'endgame', isBest: false, fenBefore, fen: played.fen(), winBefore: 0.5, winAfter: 0, eval: { mate: 1 }, spent: 3, over: null,
  best: { cp: 0, uci: pv[0], pv, san: sanLine(fenBefore, pv) }, second: null, reply: { pv: ['f2h4'], san: ['Qh4#'] } };
const game = (n) => ({ rows: Array.from({ length: n }, (_, i) => ({ ...row, ply: i + 1 })), opening: null });
const plies = (n) => Array.from({ length: n }, (_, i) => i + 1);
const GOOD = 'Qh4# langsung skakmat.', BAD = 'Nf1+ memaksa Qxf1.', SUM = 'Awas Qh4#, latih cek skak lawan.';
const said = (text, o = {}) => (list) => JSON.stringify({ moves: Object.fromEntries(list.map((p) => [p, { text, lesson: '', ...o }])) });

/** Claude tiruan. Tiap peran (draft, review, summary) menerima daftar ply dan nomor panggilannya, lalu mengembalikan teks atau melempar. */
function claude({ draft = said(GOOD), review = said(GOOD), summary = () => JSON.stringify({ summary: SUM }) } = {}) {
  const calls = { draft: [], review: [], summary: [] };
  const ask = async (system, prompt) => {
    const role = system.includes('pemeriksa fakta') ? 'review' : system.includes('inti pelajaran game') ? 'summary' : 'draft';
    const list = [...prompt.matchAll(/"ply":(\d+)/g)].map((m) => +m[1]);
    calls[role].push(role === 'summary' ? prompt : list);
    return { draft, review, summary }[role](list, calls[role].length);
  };
  return { ask, calls };
}
const run = (n, c, o) => explainMoves(game(n), 'w', plies(n), 'menang', { ask: c.ask, ...o });
const timeout = () => { throw new CoachError('timeout', 'Claude terlalu lama menjawab. Coba lagi.'); };

// ---------- 1. satu kelompok gagal ----------
test('kelompok yang gagal sekali dicoba lagi, lalu lengkap', async () => {
  for (const fail of [timeout, () => '{"moves": rusak']) {
    let failed = false;
    const c = claude({ draft: (list) => (list.includes(6) && !failed ? (failed = true, fail()) : said(GOOD)(list)) });
    const r = await run(7, c, { summary: false });
    assert.deepEqual(Object.keys(r.moves).map(Number), plies(7));
    assert.deepEqual(c.calls.draft, [[1, 2, 3, 4, 5], [6, 7], [6, 7]]);
  }
});
test('kelompok yang tetap gagal tidak menghilangkan kelompok lain', async () => {
  const c = claude({ draft: (list) => (list.includes(6) ? timeout() : said(GOOD)(list)) });
  const r = await run(7, c, { summary: false });
  assert.deepEqual(Object.keys(r.moves).map(Number), [1, 2, 3, 4, 5]);
  assert.deepEqual(r.left, [6, 7]);
  assert.equal(r.error.code, 'timeout');
  assert.equal(c.calls.draft.filter((l) => l.includes(6)).length, 2, 'diulang tepat sekali');
});
test('jatah ulang satu per kelompok, bukan satu per panggilan', async () => {
  const c = claude({ draft: (list, n) => (n === 1 ? 'rusak' : said(GOOD)(list)), review: () => 'rusak' });
  const r = await run(2, c, { summary: false });
  assert.deepEqual([c.calls.draft.length, c.calls.review.length], [2, 1]);
  assert.deepEqual(r.left, [1, 2]);
});
test('akun tanpa akses atau CLI yang hilang tidak diulang', async () => {
  for (const code of ['access', 'missing']) {
    const c = claude({ draft: () => { throw new CoachError(code, 'x'); } });
    assert.equal((await run(1, c, { summary: false })).error.code, code);
    assert.equal(c.calls.draft.length, 1);
  }
});
test('putaran kedua yang gagal tidak menghilangkan langkah yang sudah lolos di putaran pertama', async () => {
  const c = claude({ draft: said(BAD), review: (list, n) => (n === 1 ? JSON.stringify({ moves: { 1: { text: GOOD }, 2: { text: BAD } } }) : timeout()) });
  const r = await run(2, c, { summary: false });
  assert.equal(r.moves[1].text, GOOD);
  assert.deepEqual(r.left, [2]);
});

// ---------- 3a. belum terjawab atau terbukti salah ----------
test('langkah yang dilewatkan Claude dibedakan dari yang terbukti salah', async () => {
  const c = claude({ draft: () => JSON.stringify({ moves: { 1: { text: GOOD }, 2: { text: BAD }, 4: { text: '  ' } } }), review: (list) => JSON.stringify({ moves: Object.fromEntries(list.map((p) => [p, { text: p === 1 ? GOOD : BAD }])) }) });
  const r = await run(4, c, { summary: false });
  assert.deepEqual(Object.keys(r.moves), ['1']);
  assert.deepEqual(Object.keys(r.rejected), ['2']);
  assert.match(r.rejected[2][0], /tidak dipaksa/);
  assert.deepEqual(r.left, [3, 4]);
});
test('draf yang tidak pernah dijawab pemeriksa ditanyakan lagi, lalu dianggap belum terjawab', async () => {
  const c = claude({ review: (list) => said(GOOD)(list.filter((p) => p !== 2)) });
  const r = await run(2, c, { summary: false });
  assert.deepEqual(c.calls.review, [[1, 2], [2]]);
  assert.deepEqual([Object.keys(r.moves), r.left, r.rejected], [['1'], [2], {}]);
});
test('langkah yang tidak ditanyakan tidak ikut masuk', async () => {
  const c = claude({ draft: () => said(GOOD)([1, 9]), review: () => said(GOOD)([1, 9]) });
  assert.deepEqual(Object.keys((await run(1, c, { summary: false })).moves), ['1']);
});

// ---------- 4. draf yang lolos ----------
test('draf yang lolos dipakai kalau versi pemeriksa malah gagal', async () => {
  const ok = 'Qh4# skakmat, draf awal.', c = claude({ draft: said(ok), review: said(BAD) });
  const r = await run(1, c, { summary: false });
  assert.equal(r.moves[1].text, ok);
  assert.deepEqual([r.rejected, r.left], [{}, []]);
});
test('perbaikan pemeriksa yang lolos di putaran kedua tetap didahulukan dari draf', async () => {
  const c = claude({ draft: said('Qh4# skakmat, draf awal.'), review: (list, n) => said(n === 1 ? BAD : GOOD)(list) });
  assert.equal((await run(1, c, { summary: false })).moves[1].text, GOOD);
});

// ---------- 7. klaim yang salah ----------
test('klaim yang diperbaiki pemeriksa dicatat dari semua putaran, terpisah dari teks untuk halaman', async () => {
  const c = claude({ review: (list, n) => JSON.stringify({ moves: { 1: { text: n === 1 ? BAD : GOOD, salah: `klaim ${n}` }, ...(n === 1 ? { 2: { text: GOOD, salah: '' } } : {}) } }) });
  const r = await run(2, c, { summary: false });
  assert.deepEqual(r.salah, { 1: ['klaim 1', 'klaim 2'] });
  assert.deepEqual(r.moves[1], { text: GOOD, lesson: '', by: 'claude' });
});
test('klaim salah tetap dicatat walau penjelasannya ditolak', async () => {
  const c = claude({ draft: said(BAD), review: said(BAD, { salah: 'Qxf1 tidak dipaksa' }) });
  assert.deepEqual((await run(1, c, { summary: false })).salah, { 1: ['Qxf1 tidak dipaksa'] });
});

// ---------- 2. ringkasan gagal ----------
test('ringkasan yang gagal tidak membuang penjelasan, dan dicoba sekali lagi', async () => {
  for (const fail of [timeout, () => 'rusak', () => '{"summary":""}']) {
    const c = claude({ summary: fail }), r = await run(2, c);
    assert.deepEqual(Object.keys(r.moves), ['1', '2']);
    assert.deepEqual([r.summary, r.done, r.left, c.calls.summary.length], [null, false, [], 2]);
    assert.ok(r.error);
  }
  const once = claude({ summary: (_, n) => (n === 1 ? timeout() : JSON.stringify({ summary: SUM })) }), r = await run(1, once);
  assert.deepEqual([r.summary, r.done, r.error], [SUM, true, null]);
});
test('ringkasan yang tertunda bisa ditulis dari penjelasan tersimpan tanpa menulis ulang penjelasannya', async () => {
  const c = claude(), r = await explainMoves(game(2), 'w', [], 'menang', { ask: c.ask, known: { 1: { text: GOOD }, 2: { text: 'Qh4# mengakhiri game.' } } });
  assert.deepEqual([r.summary, r.done], [SUM, true]);
  assert.deepEqual([c.calls.draft.length, c.calls.review.length, c.calls.summary.length], [0, 0, 1]);
  assert.match(c.calls.summary[0], /Qh4# langsung skakmat.*Qh4# mengakhiri game/);
});
test('ringkasan menunggu semua momen terjawab, kecuali di percobaan terakhir', async () => {
  const parts = () => claude({ draft: (list) => (list.includes(6) ? timeout() : said(GOOD)(list)) });
  const wait = parts(), r = await run(7, wait);
  assert.deepEqual([r.summary, r.done, wait.calls.summary.length], [null, false, 0]);
  const last = parts(), f = await run(7, last, { final: true });
  assert.deepEqual([f.summary, f.done, f.left], [SUM, false, [6, 7]]);
});

// ---------- 5. tidak ada yang bisa diringkas ----------
test('game tanpa momen penting selesai tanpa memanggil Claude', async () => {
  const c = claude(), r = await explainMoves(game(1), 'w', [], 'menang', { ask: c.ask });
  assert.deepEqual([r.summary, r.done, r.moves], [null, true, {}]);
  assert.deepEqual(c.calls, { draft: [], review: [], summary: [] });
});
test('semua penjelasan ditolak atau tidak terjawab: ringkasan tidak diminta', async () => {
  const wrong = claude({ draft: said(BAD), review: said(BAD) }), a = await run(1, wrong, { final: true });
  assert.deepEqual([a.summary, a.done, wrong.calls.summary.length], [null, true, 0]);
  const mute = claude({ draft: timeout }), b = await run(1, mute, { final: true });
  assert.deepEqual([b.summary, b.done, mute.calls.summary.length], [null, false, 0]);
});

// ---------- 6. ringkasan diperiksa program ----------
test('pemeriksa ringkasan menolak notasi yang tidak ada di penjelasan atau varian', () => {
  const rows = [{ ...row, second: { san: 'Kg7' }, threat: { san: ['Rxd2'] } }], check = (t, texts = []) => auditSummary(t, rows, texts);
  assert.deepEqual(check('Yang paling mahal 47... Nxe4, padahal Nf1+ lalu Qxf1 aman. Kg7 dan Rxd2 juga ada, dan Qh4 menutupnya.'), []);
  assert.match(check('Latih Bb5 lebih sering.')[0], /Bb5/);
  assert.deepEqual(check('Bb5 menang.', ['Harusnya Bb5.']), [], 'disebut di penjelasan');
  assert.match(check('Di 15. e6 kamu lengah.')[0], /e6/, 'langkah pion bernomor pasti langkah');
  assert.match(check('Di 9... axb5 kamu lengah.')[0], /axb5/);
  assert.deepEqual(check('Pion e4 dan petak d5 kurang dijaga.'), [], 'nama petak bukan langkah');
});
test('langkah yang dimainkan di game boleh disebut walau bukan momen yang dijelaskan', async () => {
  const review = game(2); review.rows[1] = { ...review.rows[1], san: 'Qxf7#' };
  const c = claude({ summary: () => JSON.stringify({ summary: 'Kamu menang lewat Qxf7#.' }) });
  assert.equal((await explainMoves(review, 'w', [1], 'menang', { ask: c.ask })).summary, 'Kamu menang lewat Qxf7#.');
});
test('ringkasan yang mengarang langkah ditulis ulang sekali, lalu ditunda', async () => {
  const lie = JSON.stringify({ summary: 'Kamu melewatkan Bb5 yang menang.' });
  const c = claude({ summary: (_, n) => (n === 1 ? lie : JSON.stringify({ summary: SUM })) });
  assert.equal((await run(1, c)).summary, SUM);
  const bad = claude({ summary: () => lie }), r = await run(1, bad);
  assert.deepEqual([r.summary, r.done, bad.calls.summary.length, Object.keys(r.moves)], [null, false, 2, ['1']]);
});

// ---------- 3b. apa yang ditanyakan lagi, dan berapa kali ----------
const old = (n, v = V - 1) => ({ summary: 'Ringkasan lama.', v, moves: Object.fromEntries(plies(n).map((p) => [p, { text: `lama ${p}`, lesson: '', by: 'claude', v }])) });
/** Satu kali game dibuka: rencana, tanya Claude, gabungkan. Sama dengan yang dilakukan server. */
async function open(store, n, c, o) {
  const plan = planCoach(store, game(n).rows, 'w', o);
  if (!plan) return store;
  return mergeCoach(store, await explainMoves(game(n), 'w', plan.plies, 'menang', { ...plan, ask: c.ask }), plan);
}

test('data lama yang sudah selesai tidak ditanyakan lagi; versi lama ditulis ulang semua', () => {
  assert.equal(planCoach(old(3, V), game(3).rows, 'w'), null);
  const plan = planCoach(old(2), game(3).rows, 'w');
  assert.deepEqual([plan.plies, plan.known, plan.summary, plan.final], [[1, 2, 3], {}, true, false]);
  assert.deepEqual(planCoach({ summary: null, moves: {} }, game(2).rows, 'w').plies, [1, 2]);
});
test('belum terjawab: teks lama bertahan dan hanya itu yang ditanyakan lagi', async () => {
  const c = claude({ draft: (list) => said(GOOD)(list.filter((p) => p !== 2)) });
  const s = await open(old(3), 3, c);
  assert.deepEqual([s.moves[1].text, s.moves[1].v, s.moves[2].text, s.moves[2].v], [GOOD, V, 'lama 2', V - 1]);
  assert.deepEqual([s.v, s.tries, s.summary], [V - 1, { v: V, n: 1 }, 'Ringkasan lama.']);
  const next = claude(), t = await open(s, 3, next);
  assert.deepEqual([next.calls.draft, next.calls.summary.length], [[[2]], 1]);
  assert.deepEqual([t.moves[2].text, t.v, t.tries, t.summary], [GOOD, V, undefined, SUM]);
  assert.equal(planCoach(t, game(3).rows, 'w'), null);
});
test('terbukti salah: teks lama dihapus, dicatat, dan tidak ditanyakan lagi', async () => {
  const c = claude({ draft: said(BAD), review: (list) => JSON.stringify({ moves: Object.fromEntries(list.map((p) => [p, { text: p === 2 ? BAD : GOOD, salah: 'x' }])) }) });
  const s = await open(old(3), 3, c);
  assert.deepEqual(Object.keys(s.moves), ['1', '3']);
  assert.equal(s.rejected[2].v, V); assert.match(s.rejected[2].why[0], /tidak dipaksa/);
  assert.deepEqual(s.salah[2], ['x']);
  assert.deepEqual([s.v, planCoach(s, game(3).rows, 'w')], [V, null]);
});
test('ringkasan yang gagal saja: penjelasan disimpan, berikutnya hanya ringkasan yang diminta', async () => {
  const s = await open({ summary: null, moves: {} }, 2, claude({ summary: timeout }));
  assert.deepEqual([Object.keys(s.moves), s.summary, s.v], [['1', '2'], null, undefined]);
  const c = claude(), t = await open(s, 2, c);
  assert.deepEqual([c.calls.draft.length, c.calls.summary.length, t.summary, t.v], [0, 1, SUM, V]);
});
test('game yang terus gagal berhenti ditanyakan setelah batas percobaan', async () => {
  const c = claude({ draft: timeout });
  let s = old(2);
  for (let i = 0; i < 10; i++) s = await open(s, 2, c);
  assert.equal(c.calls.draft.length, MAX_TRIES * 2, 'tiap percobaan diulang sekali');
  assert.deepEqual([s.v, s.moves[1].text, s.summary], [V, 'lama 1', 'Ringkasan lama.']);
});
test('percobaan terakhir meringkas penjelasan yang ada', async () => {
  const c = claude({ draft: (list) => said(GOOD)(list.filter((p) => p !== 2)) });
  let s = { summary: null, moves: {} };
  for (let i = 0; i < 10; i++) s = await open(s, 2, c);
  assert.deepEqual([c.calls.draft.length, c.calls.summary.length, s.summary, s.v], [MAX_TRIES, 1, SUM, V]);
});
test('kegagalan yang tidak memakai kuota tidak menghabiskan jatah percobaan', async () => {
  let s = { summary: null, moves: {} };
  for (let i = 0; i < 5; i++) s = await open(s, 1, claude({ draft: () => { throw new CoachError('api', 'Batas pemakaian tercapai.', true); } }));
  assert.equal((await open(s, 1, claude())).summary, SUM);
  const half = await open({ summary: null, moves: {} }, 1, claude({ review: () => { throw new CoachError('api', 'x', true); } }));
  assert.deepEqual(half.tries, { v: V, n: 1 }, 'drafnya sudah memakai kuota');
});
test('tombol Coba lagi melewati batas percobaan', async () => {
  let s = { summary: null, moves: {} };
  for (let i = 0; i < 5; i++) s = await open(s, 1, claude({ draft: timeout }));
  assert.equal(planCoach(s, game(1).rows, 'w'), null);
  assert.deepEqual((await open(s, 1, claude(), { retry: true })).moves[1].text, GOOD);
});
test('Tanya Claude untuk satu langkah tidak mengubah ringkasan atau jatah percobaan', async () => {
  const s = await open(old(2, V), 3, claude(), { plies: [3, 1, 99] });
  assert.deepEqual([s.moves[3].text, s.moves[1].text, s.summary, s.v, s.tries], [GOOD, 'lama 1', 'Ringkasan lama.', V, undefined]);
  assert.equal(planCoach(s, game(3).rows, 'w', { plies: [3] }), null, 'yang sudah ada tidak ditulis ulang');
  const no = { ...old(1, V), moves: {}, rejected: { 1: { v: V, why: ['x'] } } };
  const t = await open(no, 1, claude(), { plies: [1] });
  assert.deepEqual([t.moves[1].text, t.rejected], [GOOD, undefined], 'yang ditolak boleh dicoba lagi atas permintaan user');
});
test('game tanpa penjelasan yang bisa diringkas selesai dengan ringkasan bawaan', async () => {
  const none = await open({ summary: null, moves: {} }, 0, claude());
  assert.deepEqual([none.v, none.summary], [V, null]);
  const s = await open(old(1), 1, claude({ draft: said(BAD), review: said(BAD) }));
  assert.deepEqual([s.v, s.summary, s.moves], [V, null, {}], 'ringkasan lama membahas penjelasan yang sudah dibuang');
});
test('penjelasan yang ditulis lewat tombol selama proses berjalan tidak tertimpa penolakan', () => {
  const store = { summary: null, moves: { 1: { text: GOOD, lesson: '', by: 'claude', v: V } } };
  const res = { summary: null, moves: {}, rejected: { 1: ['x'] }, salah: {}, left: [], done: true, spent: true };
  assert.equal(mergeCoach(store, res, { summary: true }).moves[1].text, GOOD);
});
