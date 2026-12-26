// Label langkah ala Game Review. Ambang "expected points" mengikuti kriteria yang dipublikasikan chess.com:
// Excellent ≤ .02, Good ≤ .05, Inaccuracy ≤ .10, Mistake ≤ .20, Blunder > .20.
import { Chess } from 'chess.js';
import { findBook } from './book.js';

export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Label yang dihitung sebagai kesalahan. */
export const WRONG = ['inaccuracy', 'mistake', 'miss', 'blunder'];

/** Peluang menang Putih (0..1) dari satu baris engine. */
export function winWhite(line) {
  if (line.winner) return line.winner === 'w' ? 1 : 0;
  if (line.mate !== undefined) return line.mate > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-0.00368208 * line.cp));
}
const pov = (p, color) => (color === 'w' ? p : 1 - p);
const uci = (m) => m.from + m.to + (m.promotion ?? '');

/** Static exchange evaluation: keuntungan bersih pihak yang jalan bila mulai menangkap di `sq`. */
export function see(game, sq) {
  // Menyusun daftar langkah itu mahal, jadi cukup langkah dari buah yang menyerang petak ini.
  const caps = game.attackers(sq, game.turn()).flatMap((from) => game.moves({ square: from, verbose: true })).filter((m) => m.to === sq && m.captured);
  if (!caps.length) return 0;
  caps.sort((a, b) => VALUE[a.piece] - VALUE[b.piece]);
  const m = caps[0];
  game.move(m);
  const gain = VALUE[m.captured] - see(game, sq);
  game.undo();
  return Math.max(0, gain);
}

/** Perwira `color` yang bisa dimenangkan lawan pada giliran lawan. */
export function hangingPieces(fen, color) {
  const parts = fen.split(' ');
  if (parts[1] === color) { parts[1] = color === 'w' ? 'b' : 'w'; parts[3] = '-'; }
  let g;
  try { g = new Chess(parts.join(' ')); } catch { return []; }
  const out = [];
  for (const row of g.board()) for (const p of row) {
    if (!p || p.color !== color || p.type === 'k' || p.type === 'p') continue;
    const loss = see(g, p.square);
    if (loss >= 2) out.push({ square: p.square, piece: p.type, loss });
  }
  return out;
}

/** Perubahan material bersih untuk `color` sepanjang varian, diukur di titik tenang. */
export function materialSwing(fen, pv, color, max = 8) {
  const g = new Chess(fen);
  let net = 0, quiet = 0, firstWin = null;
  for (let i = 0; i < Math.min(pv.length, max); i++) {
    let m;
    try { m = g.move({ from: pv[i].slice(0, 2), to: pv[i].slice(2, 4), promotion: pv[i][4] }); } catch { break; }
    const gain = (m.captured ? VALUE[m.captured] : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0);
    net += m.color === color ? gain : -gain;
    if (gain && m.color === color && !firstWin) firstWin = { san: m.san, piece: m.captured, index: i };
    const next = pv[i + 1];
    if (!next || !g.get(next.slice(2, 4))) quiet = net;
  }
  return { net: quiet, firstWin };
}

/** Posisi yang sama dengan giliran dioper ke lawan: dipakai untuk melihat apa yang sedang diancam. */
export function passTurn(fen) {
  const p = fen.split(' ');
  p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
  return p.join(' ');
}

function isSacrifice(before, move) {
  const own = move.color;
  const was = new Set(hangingPieces(before, own).map((h) => h.square));
  const won = move.captured ? VALUE[move.captured] : 0;
  return hangingPieces(move.after, own).some((h) =>
    h.loss - won >= 2 && (h.square === move.to || !was.has(h.square)));
}

/** Peluang menang terendah sesudah korban yang masih disebut brilliant. Sedikit di bawah 0,5: skor posisi seimbang selalu goyang beberapa per seratus pion. */
const HOLDS = 0.45;

/** Baris review yang mungkin korban brilliant. Batasnya longgar karena skor dangkal sering salah menilai korban; kepastiannya dari hitungan yang lebih dalam. */
export const maybeBrilliant = (r) => r.label !== 'book' && r.label !== 'forced' && r.loss <= 0.1 && r.winAfter >= HOLDS - 0.1
  && isSacrifice(r.fenBefore, { color: r.color, to: r.to, captured: r.captured, after: r.fen });

export function classifyMove({ move, before, after, prev, isBook, legalCount, prevMove }) {
  const c = move.color;
  const top = pov(winWhite(before.lines[0]), c);
  const second = before.lines[1] ? pov(winWhite(before.lines[1]), c) : null;
  const isBest = uci(move) === before.lines[0].pv[0];
  const now = pov(winWhite(after.lines[0]), c);
  const loss = isBest || after.lines[0].winner === c ? 0 : Math.max(0, top - now);
  const res = (label) => ({ label, loss, winBefore: top, winAfter: isBest ? Math.max(now, 0) : now, isBest });

  if (isBook) return res('book');
  if (legalCount === 1) return res('forced');

  if (loss <= 0.02) {
    const alreadyWon = second !== null && second > 0.95;
    if (!alreadyWon && now >= HOLDS && after.over !== 'mate' && isSacrifice(move.before, move)) return res('brilliant');
    const recapture = prevMove?.captured && move.captured && prevMove.to === move.to;
    const freebie = move.captured && see(new Chess(move.before), move.to) >= 1;
    if (isBest && after.over !== 'mate' && second !== null && top - second >= 0.1 && now >= 0.4 && !recapture && !freebie) return res('great');
    return res(isBest ? 'best' : 'excellent');
  }
  if (loss <= 0.05) return res('good');

  // Miss: lawan baru saja salah, tapi kesempatannya dilewatkan (posisi kembali seperti sebelum lawan salah).
  const mateLost = before.lines[0].mate !== undefined && now < 0.95 && now >= 0.4;
  if (loss >= 0.1 && (mateLost || (prev?.loss >= 0.1 && now >= 1 - prev.winBefore - 0.08))) return res('miss');
  if (loss <= 0.1) return res('inaccuracy');
  if (loss <= 0.2) return res('mistake');
  return res('blunder');
}

export function phaseOf(fen, ply, bookPlies) {
  const pieces = fen.split(' ')[0].replace(/[^nbrqNBRQ]/g, '');
  const mat = [...pieces.toLowerCase()].reduce((s, p) => s + VALUE[p], 0);
  if (mat <= 26) return 'endgame';
  return ply <= Math.max(16, bookPlies) ? 'opening' : 'middlegame';
}

const moveAccuracy = (r) => Math.min(100, Math.max(0, 103.1668 * Math.exp(-4.354 * r.loss) - 3.1669));
export function accuracy(rows) {
  if (!rows.length) return null;
  const a = rows.map(moveAccuracy);
  const mean = a.reduce((s, x) => s + x, 0) / a.length;
  const harm = a.length / a.reduce((s, x) => s + 1 / Math.max(x, 5), 0);
  return Math.round(((mean + harm) / 2) * 10) / 10;
}

export function parseGame(pgn) {
  const g = new Chess();
  g.loadPgn(pgn);
  const moves = g.history({ verbose: true });
  const headers = g.getHeaders();
  const clocks = [...pgn.matchAll(/\[%clk (\d+):(\d+):([\d.]+)\]/g)].map((m) => +m[1] * 3600 + +m[2] * 60 + +m[3]);
  const fens = moves.length ? [moves[0].before, ...moves.map((m) => m.after)] : [g.fen()];
  return { moves, headers, clocks: clocks.length === moves.length ? clocks : null, fens };
}

/** Analisis lama bisa menyimpan langkah yang sama di baris 1 dan 2; baris kembar bukan pilihan kedua. */
const distinct = (e) => ({ ...e, lines: e.lines.filter((l, i) => !i || l.pv[0] !== e.lines[0].pv[0]) });

/** Gabungkan hasil engine per posisi menjadi review lengkap. `only` (Set indeks langkah): nilai langkah itu saja; baris lain kosong dan ringkasan per pihak tidak berlaku. */
export function buildReview(pgn, raw, timeControl = '', only = null) {
  const evals = raw.map(distinct);
  const { moves, clocks, fens } = parseGame(pgn);
  const book = findBook(fens);
  const [base, inc] = timeControl.includes('/') ? [null, 0] : timeControl.split('+').map(Number);
  const rows = [];
  moves.forEach((m, i) => {
    if (only && !only.has(i)) return;
    const r = classifyMove({
      move: m, before: evals[i], after: evals[i + 1], prev: rows[i - 1], prevMove: moves[i - 1],
      isBook: i < book.plies, legalCount: new Chess(m.before).moves().length,
    });
    // Rentetan tangkapan yang masih berjalan: negatif berarti pihak yang jalan sedang kehilangan material dan belum membalasnya.
    let owed = 0;
    for (let j = i - 1; j >= 0 && moves[j].captured; j--) owed += (moves[j].color === m.color ? 1 : -1) * VALUE[moves[j].captured];
    const clock = clocks?.[i] ?? null;
    const spent = clock !== null && base ? Math.max(0, (clocks[i - 2] ?? base) - clock + (inc || 0)) : null;
    rows[i] = {
      ply: i + 1, color: m.color, san: m.san, uci: uci(m), from: m.from, to: m.to, piece: m.piece,
      captured: m.captured ?? null, recapOn: moves[i - 1]?.captured ? moves[i - 1].to : null, owed, fenBefore: m.before, fen: m.after, clock, spent,
      phase: phaseOf(m.before, i + 1, book.plies), ...r, eval: strip(evals[i + 1].lines[0]),
      win: winWhite(evals[i + 1].lines[0]), depth: evals[i].depth, over: evals[i + 1].over ?? null,
      best: { ...strip(evals[i].lines[0]), uci: evals[i].lines[0].pv[0], san: sanLine(m.before, evals[i].lines[0].pv, 8), pv: evals[i].lines[0].pv, aim: aimRow(m.before, evals[i]) },
      second: evals[i].lines[1]?.pv?.[0] ? { ...strip(evals[i].lines[1]), san: sanLine(m.before, evals[i].lines[1].pv, 1)[0] } : null,
      reply: { san: sanLine(m.after, evals[i + 1].lines[0].pv, 8), pv: evals[i + 1].lines[0].pv, aim: aimRow(m.after, evals[i + 1]) },
      threat: threatRow(m.before, evals[i].threat),
    };
  });
  const side = (c) => {
    const own = rows.filter((r) => r.color === c);
    const counts = {};
    own.forEach((r) => (counts[r.label] = (counts[r.label] ?? 0) + 1));
    const phases = Object.fromEntries(['opening', 'middlegame', 'endgame'].map((p) => [p, accuracy(own.filter((r) => r.phase === p))]));
    return { accuracy: accuracy(own), counts, phases };
  };
  return { startFen: fens[0], opening: book.opening, rows, white: side('w'), black: side('b') };
}
const threatRow = (before, t) => { if (!t?.pv?.length) return null; const fen = passTurn(before); return { ...strip(t), fen, pv: t.pv, san: sanLine(fen, t.pv, 5) }; };
/** Posisi sesudah langkah `u` dengan giliran dioper kembali ke pelakunya: apa yang diancam langkah itu? Null kalau lawannya diskak atau game selesai. */
export function aimFen(fen, u) {
  const g = new Chess(fen);
  g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  return g.inCheck() || g.isGameOver() ? null : passTurn(g.fen());
}
/** Ancaman hanya berlaku untuk langkah terbaik yang ditanyakan waktu itu. */
const aimRow = (fen, { lines: [top], aim: t }) => {
  if (!t?.pv?.length || t.uci !== top.pv[0]) return null;
  const after = aimFen(fen, t.uci);
  return after && { ...strip(t), fen: after, pv: t.pv, san: sanLine(after, t.pv, 5) };
};
const strip = ({ cp, mate, winner }) => ({ cp, mate, winner });

export function sanLine(fen, pv, n = 6) {
  const g = new Chess(fen);
  const out = [];
  for (const u of pv.slice(0, n)) {
    try { out.push(g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); } catch { break; }
  }
  return out;
}
