// Tahap kedua analisis: momen penting dan calon korban dihitung ulang lebih dalam, lalu dicari apa yang diancam: oleh lawan sebelum langkah itu, oleh langkah terbaik, dan oleh balasannya.
import { Chess } from 'chess.js';
import { WRONG, aimFen, buildReview, maybeBrilliant, parseGame, passTurn } from './classify.js';
import { keyPlies } from './coach.js';
import { studentOf } from './voice.js';

/** Naikkan bila tahap ini berubah: analisis lama dilengkapi saat gamenya dibuka. */
export const DEEP_VERSION = 3;

/** analyse(fen, { nodes, multipv }) mengembalikan evaluasi. Hasilnya evaluasi baru; `evals` tidak diubah.
 *  `from` = versi tahap ini yang sudah tersimpan: sejak versi 1 momen penting tidak perlu dihitung ulang, cukup korban dan ancamannya dilengkapi. */
export async function deepen(game, evals, analyse, { nodes, from = 0, step = () => {} }) {
  const out = [...evals], { fens } = parseGame(game.pgn), done = new Set(), asked = new Set(), offers = new Set();
  let finished = 0, total = 0;
  // `i` = posisi yang baru selesai diperiksa, supaya layar tunggu bisa menyorotnya.
  const track = async (i, job) => { total++; await job(); step(++finished, total, i); };
  // Skor baru bisa memunculkan momen penting lain di sebelahnya, jadi daftar momen disusun ulang sampai tenang.
  for (let round = 0; round < 3; round++) {
    const { rows } = buildReview(game.pgn, out, game.tc);
    // Korban dinilai dari selisih dua posisi, jadi keduanya harus sama dalam, walau labelnya sejauh ini biasa saja.
    rows.filter(maybeBrilliant).forEach((r) => offers.add(r.ply));
    const keys = keyPlies(rows, studentOf(game)).filter((p) => !from || offers.has(p));
    const deep = [...new Set([...keys, ...offers].flatMap((p) => [p - 1, p]))].filter((i) => !done.has(i) && !out[i].over);
    const idle = keys.map((p) => p - 1).filter((i) => !asked.has(i) && !out[i].threat && !new Chess(fens[i]).inCheck());
    if (!deep.length && !idle.length) break;
    const threats = new Map();
    await Promise.all([
      ...deep.map((i) => { done.add(i); return track(i, async () => { out[i] = { ...out[i], ...await analyse(fens[i], { nodes, multipv: 2 }) }; }); }),
      ...idle.map((i) => { asked.add(i); return track(i, async () => { const e = await analyse(passTurn(fens[i]), { nodes: Math.round(nodes / 4), multipv: 1 }); threats.set(i, e.lines[0]); }); }),
    ]);
    for (const [i, t] of threats) out[i] = { ...out[i], threat: t };
  }
  // Tiap kesalahan butuh dua posisi: sebelum langkahnya (langkah terbaik) dan sesudahnya (balasan lawan).
  const wrong = buildReview(game.pgn, out, game.tc).rows.filter((r) => WRONG.includes(r.label));
  await Promise.all([...new Set(wrong.flatMap((r) => [r.ply - 1, r.ply]))].map((i) => {
    const uci = out[i].lines[0].pv[0], fen = uci && out[i].aim?.uci !== uci && aimFen(fens[i], uci);
    return fen && track(i, async () => { const [line] = (await analyse(fen, { nodes: Math.round(nodes / 8), multipv: 1 })).lines; out[i] = { ...out[i], aim: { ...line, uci } }; });
  }));
  return out;
}
