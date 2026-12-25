// Memutar varian engine di papan, langkah demi langkah, sambil menggerakkan bar evaluasi.
import { api, evalText, sleep } from './util.js';
import { arrow, Chess } from './board.js';

/** last: langkah yang baru dimainkan lawan bila varian ini balasannya. running() = false menghentikan. Mengembalikan true bila sampai habis. */
export async function runLine(board, { fen, pv, last = null, running }) {
  const g = new Chess(fen), shown = pv.slice(0, 7), lead = (i) => (shown[i] ? [arrow(shown[i], (i % 2 === 0) === !last ? 'best' : 'threat')] : []);
  const moves = shown.map((u) => g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }));
  // Semua posisi dihitung sejak awal, supaya bar bergerak bersama langkahnya. Kalau gagal, bar diam saja.
  const scores = [fen, ...moves.map((m) => m.after)].map((f) => api('eval', { fen: f }).catch(() => null));
  let at = 0;
  const bar = (i) => { at = i; scores[i].then((s) => { if (s && at === i && running()) board.evalBar(s.win, evalText(s.eval)); }); };
  board.show(fen, { effects: false, move: last, sound: false, arrows: lead(0) }); bar(0);
  for (const [i, m] of moves.entries()) {
    await sleep(850); if (!running()) return false;
    board.show(m.after, { move: { from: m.from, to: m.to, san: m.san, captured: m.captured }, arrows: lead(i + 1) }); bar(i + 1);
  }
  return true;
}
