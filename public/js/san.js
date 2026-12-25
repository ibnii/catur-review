// Menghubungkan notasi di teks dengan langkah yang tepat di varian engine.
const SAN = /\b(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?)[+#]?/g;
const bare = (s) => s.replace(/[+#!?]/g, '');
/**
 * Kamus notasi ke semua kemunculannya; notasi yang sama bisa berarti langkah berbeda (Nxe4 lalu Nxe4).
 * lines: [{id, fen, san:[], mine, kind}], fen = posisi sebelum langkah pertama. fens: posisi cadangan untuk langkah lain.
 */
export function sanMap(Chess, lines, fens = []) {
  const map = new Map(), add = (san, e) => map.set(bare(san), [...(map.get(bare(san)) ?? []), e]);
  for (const l of lines) {
    const g = new Chess(l.fen);
    for (const [i, s] of l.san.entries()) {
      let m; try { m = g.move(s); } catch { break; }
      add(s, { line: l.id, i, uci: m.lan, fen: m.before, kind: l.kind ?? ((i % 2 === 0) === l.mine ? 'best' : 'threat') });
    }
  }
  for (const { fen, kind } of fens) for (const m of new Chess(fen).moves({ verbose: true })) if (!map.has(bare(m.san))) add(m.san, { line: null, i: 0, uci: m.lan, fen, kind });
  return map;
}
/** Varian yang baru berupa ancaman: dari lawan sebelum langkah itu, dari langkah terbaik, dan dari balasan lawan. */
export const threatLines = ({ threat, best, reply }) => [['threat', threat, false], ['aim', best.aim, true], ['press', reply.aim, false]]
  .filter(([, t]) => t).map(([id, t, mine]) => ({ id, fen: t.fen, san: t.san, mine }));
/** Pilih langkah untuk tiap notasi sesuai urutan dibaca. line: id varian bila teksnya memang satu varian utuh. */
export function resolve(tokens, map, line) {
  let last = line ? { line, i: -1 } : null;
  const opts = tokens.map((t) => map?.get(bare(t)) ?? []);
  const follows = (e, k) => { let n = 0; while (e.line && opts[k + n + 1]?.some((x) => x.line === e.line && x.i === e.i + n + 1)) n++; return n; };
  return opts.map((all, k) => {
    if (!all.length) return null;
    const same = all.filter((e) => last?.line && e.line === last.line && e.i > last.i);
    let pick = same.find((e) => e.i === last.i + 1);
    if (!pick) {
      const n = all.map((e) => follows(e, k)), top = Math.max(...n);
      pick = top ? all[n.indexOf(top)] : all.find((e) => e.line === 'played') ?? same[0] ?? all[0];
    }
    return (last = pick);
  });
}
/** Ubah notasi dalam teks (sudah di-escape) menjadi tombol yang menunjukkan langkahnya di papan. */
export function linkSan(html, map, line) {
  const found = resolve(html.match(SAN) ?? [], map, line); let k = 0;
  return html.replace(SAN, (s) => { const e = found[k++]; return e ? `<button class="san ${e.kind}" data-uci="${e.uci}" data-kind="${e.kind}" data-fen="${e.fen}">${s}</button>` : s; });
}
