// Panah ala chess.com: batang tebal, mulai dari tepi petak asal, dan berbentuk L untuk langkah kuda.
const COLOR = { best: '#7fb83a', threat: '#f0412c', old: '#ffaa00' };
const HEAD = 0.36, HALF = 0.27, WIDTH = 0.2, GAP = 0.36;

/** Titik-titik batang dan kepala panah, dalam satuan petak (0..8) dari kiri atas papan. */
export function arrowGeometry(uci, side) {
  const at = (sq) => { const f = sq.charCodeAt(0) - 97, r = 8 - +sq[1]; return side === 'b' ? [7.5 - f, 7.5 - r] : [f + 0.5, r + 0.5]; };
  const a = at(uci.slice(0, 2)), b = at(uci.slice(2, 4)), dx = b[0] - a[0], dy = b[1] - a[1];
  const knight = Math.abs(dx * dy) === 2;
  const pts = !knight ? [a, b] : Math.abs(dx) > Math.abs(dy) ? [a, [b[0], a[1]], b] : [a, [a[0], b[1]], b];
  const unit = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
  const s = unit(pts[0], pts[1]), e = unit(pts.at(-2), pts.at(-1)), n = [-e[1], e[0]];
  const base = [b[0] - e[0] * HEAD, b[1] - e[1] * HEAD];
  const line = [[a[0] + s[0] * GAP, a[1] + s[1] * GAP], ...pts.slice(1, -1), base];
  return { knight, line, head: [b, [base[0] + n[0] * HALF, base[1] + n[1] * HALF], [base[0] - n[0] * HALF, base[1] - n[1] * HALF]] };
}
const str = (p) => p.map((q) => q.map((v) => +v.toFixed(3)).join(',')).join(' ');
export function arrowsSvg(list, side) {
  return `<svg class="arrows" viewBox="0 0 8 8" aria-hidden="true">${list.map(({ uci, kind = 'best' }) => {
    const g = arrowGeometry(uci, side);
    return `<g class="arw" data-uci="${uci}" data-kind="${kind}" style="--c:${COLOR[kind]}"><polyline points="${str(g.line)}" pathLength="1" stroke-width="${WIDTH}"/><polygon points="${str(g.head)}"/></g>`;
  }).join('')}</svg>`;
}
