// Riwayat langkah sebagai pohon: jalur game, plus cabang dari langkah yang dicoba sendiri.
import { icon, LABELS } from './icons.js';
import { esc } from './util.js';

const LOUD = ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'];
const node = (tree, parent, fen, move, main) => {
  const n = { id: tree.nodes.length, tree, parent, fen, move, main, ply: parent ? parent.ply + 1 : 0, kids: [], res: null };
  tree.nodes.push(n); parent?.kids.push(n);
  return n;
};
/** nodes: semua posisi menurut id. main: posisi di jalur game menurut nomor ply (0 = awal). */
export function makeTree(startFen, rows) {
  const tree = { nodes: [], main: [] };
  tree.main.push(tree.root = node(tree, null, startFen, null, true));
  for (const r of rows) tree.main.push(node(tree, tree.main.at(-1), r.fen, r, true));
  return tree;
}
/** m = langkah dari chess.js. Langkah yang sudah pernah ada tidak dibuat dua kali. */
export function addMove(parent, m) {
  return parent.kids.find((k) => k.move.uci === m.lan)
    ?? node(parent.tree, parent, m.after, { uci: m.lan, san: m.san, from: m.from, to: m.to, captured: m.captured }, false);
}
/** Posisi game tempat cabang ini bermula. */
export const anchor = (n) => { while (!n.main) n = n.parent; return n; };
export const tip = (n) => { while (n.kids[0]) n = n.kids[0]; return n; };

const GLYPH = { w: { K: '♚', Q: '♛', R: '♜', B: '♝', N: '♞' }, b: { K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘' } };
/** Notasi dengan gambar buah. U+FE0E mencegahnya berubah menjadi emoji. */
export const figure = (san, color) => esc(san).replace(/[KQRBN]/g, (k) => `<i class="fig">${GLYPH[color][k]}\uFE0E</i>`);

const colorOf = (n) => (n.ply % 2 ? 'w' : 'b'), number = (n) => Math.ceil(n.ply / 2);
function button(n, badge) {
  const l = n.move.label, loud = LOUD.includes(l);
  return `<button data-n="${n.id}" aria-label="${esc(n.move.san)}${l ? ', ' + LABELS[l].name : ''}"${loud ? ` style="color:${LABELS[l].color}"` : ''}>${badge ? `<span class="tag">${loud || l === 'book' ? icon(l, 18) : ''}</span>` : ''}<span class="san-t">${figure(n.move.san, colorOf(n))}</span></button>`;
}
const DEEP = 3;
/** Satu cabang mulai dari n. Percabangan di dalamnya menjadi blok sendiri; yang sudah terlalu dalam ditulis dalam kurung. */
function branch(n, depth) {
  let html = '', first = true;
  const put = (x) => { const w = colorOf(x) === 'w'; html += `<span class="mv">${w || first ? `<i class="no">${number(x)}${w ? '.' : '…'}</i>` : ''}${button(x)}</span> `; first = false; };
  put(n);
  while (n.kids.length) {
    if (n.kids.length > 1 && depth < DEEP) return html + n.kids.map((k) => block(k, depth + 1)).join('');
    const [next, ...others] = n.kids;
    put(next);
    for (const o of others) { html += `<span class="alt">( ${branch(o, depth + 1)})</span> `; first = true; }
    n = next;
  }
  return html;
}
const block = (n, depth) => `<div class="var">${branch(n, depth)}</div>`;

/** Isi daftar langkah: satu baris per nomor, dengan variasi di bawah langkah yang digantikannya. */
export function movesHtml({ main }) {
  let html = '';
  const vars = (list) => { if (list.length) html += `<li class="vars">${list.map((n) => block(n, 1)).join('')}</li>`; };
  const tries = (n) => n?.kids.filter((k) => !k.main) ?? [];
  for (let p = 1; p < main.length; p += 2) {
    html += `<li class="row${p % 4 === 1 ? ' odd' : ''}"><span class="num">${number(main[p])}.</span>${button(main[p], true)}${main[p + 1] ? button(main[p + 1], true) : ''}</li>`;
    vars([...tries(main[p - 1]), ...tries(main[p])]);
  }
  if (main.length % 2) vars(tries(main.at(-1)));
  return html;
}
