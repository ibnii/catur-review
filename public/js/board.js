import { Chessground } from '/vendor/chessground/dist/chessground.js';
import { Chess } from '/vendor/chess.js/chess.js';
import { icon, LABELS } from './icons.js';
import { captureFx, labelFx } from './fx.js';
import { moveSound, play } from './sfx.js';
import { arrowsSvg } from './arrows.js';
import { barText } from './util.js';
import { sanMap as buildMap, linkSan } from './san.js';
export { Chess, linkSan };

const long = { w: 'white', b: 'black' };
export function makeBoard(host, { orientation = 'w', onMove } = {}) {
  host.innerHTML = '<div class="evalbar"><i></i><b></b></div><div class="boardwrap"><div class="cg"></div><div class="over"></div></div>';
  const wrap = host.querySelector('.boardwrap'), over = host.querySelector('.over'), bar = host.querySelector('.evalbar');
  let side = orientation, fen = null, base = [], state = null, peeking = false, fall, closePicker = null;
  const cg = Chessground(host.querySelector('.cg'), {
    orientation: long[side], coordinates: true, animation: { enabled: true, duration: 230 },
    movable: { free: false, color: undefined, showDests: true, events: { after: async (from, to) => {
      const g = new Chess(fen), opts = g.moves({ verbose: true }).filter((m) => m.from === from && m.to === to);
      const promo = opts.length > 1 ? await askPromotion(opts[0].color) : '';
      if (promo !== null) onMove?.(from + to + promo);
    } } },
    premovable: { enabled: false }, drawable: { enabled: true }, highlight: { lastMove: true, check: true },
  });
  const ro = new ResizeObserver(() => cg.redrawAll()); ro.observe(wrap);

  const xy = (sq) => { let f = sq.charCodeAt(0) - 97, r = 8 - +sq[1]; if (side === 'b') { f = 7 - f; r = 7 - r; } return [f, r]; };
  const rect = (sq) => { const b = wrap.getBoundingClientRect(), s = b.width / 8, [f, r] = xy(sq); return { left: b.left + f * s, top: b.top + r * s, width: s, height: s }; };
  /** Buah pilihan user, atau null kalau batal: lewat Escape, klik di luar pilihan, atau posisinya keburu berganti. */
  function askPromotion(color) {
    return new Promise((res) => {
      const d = document.createElement('div'); d.className = 'promo cg-wrap';
      d.innerHTML = [['q', 'queen', 'Menteri'], ['r', 'rook', 'Benteng'], ['b', 'bishop', 'Gajah'], ['n', 'knight', 'Kuda']].map(([k, n, t]) => `<button data-k="${k}" aria-label="${t}"><piece class="${long[color]} ${n}"></piece></button>`).join('');
      closePicker = (choice = null) => { closePicker = null; d.remove(); removeEventListener('keydown', onKey, true); res(choice); };
      // Pionnya sudah digeser di papan, jadi posisinya dipulihkan.
      const cancel = () => { closePicker(); cg.set(state); draw(base); };
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } };
      d.onclick = (e) => { const b = e.target.closest('button'); if (b) closePicker(b.dataset.k); else cancel(); };
      addEventListener('keydown', onKey, true);
      wrap.append(d); d.querySelector('button').focus();
    });
  }
  const api = {
    wrap, rect, cg, get side() { return side; }, get fen() { return fen; },
    /** Tampilkan posisi. move: {from,to,san,captured,label}, sound/fx opsional. */
    show(next, { move, movable = false, arrows = [], effects = true, sound = true } = {}) {
      closePicker?.(); fen = next; peeking = false; wrap.classList.remove('peek'); standUp();
      const g = new Chess(fen), dests = new Map();
      if (movable) for (const m of g.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) ?? []), m.to]);
      const label = move?.label;
      state = { fen, turnColor: long[g.turn()], lastMove: move ? [move.from, move.to] : undefined, check: g.inCheck(), orientation: long[side], movable: { color: movable ? long[g.turn()] : undefined, dests } };
      cg.set(state); cg.setAutoShapes([]);
      over.innerHTML = '';
      api.arrows(arrows);
      wrap.style.setProperty('--hl', label ? LABELS[label].color : '#ff5252');
      if (move && sound) moveSound(move.san, move.captured);
      if (label) api.badge(move.to, label, effects);
      if (move && effects) {
        if (move.captured) captureFx(rect(move.to));
        if (label) setTimeout(() => { if (fen === next) { play(move.san.includes('#') ? '' : label); labelFx(label, rect(move.to), wrap); } }, 190);
        if (move.san.includes('#')) toppleKing(g.turn());
      }
    },
    badge(sq, label, pop = true) {
      const [f, r] = xy(sq), d = document.createElement('div');
      d.className = 'badge' + (pop ? ' pop' : '') + (f === 7 ? ' edge' : '') + (r === 0 ? ' top' : '');
      d.style.cssText = `left:${(f + 1) * 12.5}%;top:${r * 12.5}%`; d.innerHTML = icon(label, 40); over.append(d);
    },
    shapes: (s) => cg.setAutoShapes(s),
    /** Panah tetap untuk posisi ini: [{uci, kind: best|threat|old}]. */
    arrows(list) { base = list.filter((a) => a.uci); draw(base); },
    /** Intip satu langkah varian: papan pindah ke posisi sebelum langkah itu, dengan satu panah. null = kembali. */
    peek(a) {
      if (!a) { if (peeking) { peeking = false; wrap.classList.remove('peek'); cg.set(state); draw(base); } return; }
      const g = new Chess(a.fen); peeking = true; wrap.classList.add('peek'); standUp();
      cg.set({ fen: a.fen, turnColor: long[g.turn()], lastMove: undefined, check: g.inCheck(), movable: { color: undefined, dests: new Map() } });
      draw([a]);
    },
    flip() { side = side === 'w' ? 'b' : 'w'; },
    evalBar(win, text) {
      bar.style.setProperty('--w', Math.max(0.03, Math.min(0.97, win))); bar.classList.toggle('flip', side === 'b');
      const b = bar.querySelector('b'); b.textContent = barText(text); b.classList.toggle('low', side === 'w' ? win < 0.5 : win >= 0.5); b.classList.toggle('dark', win >= 0.5);
    },
    destroy() { closePicker?.(); ro.disconnect(); cg.destroy(); },
  };
  function draw(list) {
    over.querySelector('.arrows')?.remove();
    if (list.length) over.insertAdjacentHTML('afterbegin', arrowsSvg(list, side));
  }
  function toppleKing(color) {
    fall = setTimeout(() => { const k = host.querySelector(`piece.king.${long[color]}`); if (!k) return;
      // rotate diterapkan di luar translate milik chessground, jadi titik putarnya harus di petak raja, bukan di pojok papan.
      const [f, r] = xy(new Chess(fen).findPiece({ type: 'k', color })[0]);
      k.style.transformOrigin = `${f * 100 + 50}% ${r * 100 + 50}%`; k.classList.add('fallen');
    }, 260);
  }
  // Elemen buah dipakai ulang antarposisi, jadi efek tumbang harus dilepas sebelum posisi lain tampil.
  function standUp() { clearTimeout(fall); host.querySelectorAll('.fallen').forEach((k) => { k.classList.remove('fallen'); k.style.transformOrigin = ''; }); }
  return api;
}
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 }, VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 }, NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen' };
/** Buah lawan yang sudah dimakan oleh `color`, plus selisih materi, seperti di bawah nama pemain chess.com. */
export function captured(fen, color) {
  const count = (c, k) => fen.split(' ')[0].split(c === 'w' ? k.toUpperCase() : k).length - 1, foe = color === 'w' ? 'b' : 'w';
  const total = (c) => Object.keys(VAL).reduce((s, k) => s + VAL[k] * count(c, k), 0), lead = total(color) - total(foe);
  const html = Object.keys(VAL).map((k) => Array.from({ length: Math.max(0, START[k] - count(foe, k)) }, (_, i) => `<i class="cap ${NAME[k]} ${long[foe]}${i ? '' : ' gap'}"></i>`).join('')).join('');
  return `<div class="caps">${html}${lead > 0 ? `<b>+${lead}</b>` : ''}</div>`;
}
export const avatar = (color) => `<span class="ava ${color}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="34" r="22"/><path d="M8 100Q8 60 50 60T92 100Z"/></svg></span>`;
export const arrow = (uci, kind = 'best') => ({ uci, kind });

export const sanMap = (lines, fens) => buildMap(Chess, lines, fens);
/** Sentuh, fokus, atau arahkan kursor ke notasi untuk melihat langkahnya di papan. */
export function bindSan(view, board) {
  let t;
  const hit = (e) => e.target.closest?.('.san');
  const on = (e) => { const b = hit(e); if (b) { clearTimeout(t); board.peek({ ...arrow(b.dataset.uci, b.dataset.kind), fen: b.dataset.fen }); } };
  // Jeda singkat supaya papan tidak bolak-balik saat kursor pindah ke notasi sebelahnya.
  const off = (e) => { if (hit(e)) { clearTimeout(t); t = setTimeout(() => board.peek(null), 140); } };
  const away = (e) => { if (!hit(e)) { clearTimeout(t); board.peek(null); } };
  const all = [['pointerover', on], ['focusin', on], ['click', on], ['pointerout', off], ['focusout', off]];
  all.forEach(([k, f]) => view.addEventListener(k, f)); view.addEventListener('pointerdown', away, true);
  return () => { clearTimeout(t); all.forEach(([k, f]) => view.removeEventListener(k, f)); view.removeEventListener('pointerdown', away, true); };
}
