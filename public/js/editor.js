// Papan yang buahnya bebas diatur, untuk membetulkan hasil baca foto.
import { Chessground } from '/vendor/chessground/dist/chessground.js';

const ROLE = [['king', 'Raja'], ['queen', 'Menteri'], ['rook', 'Benteng'], ['bishop', 'Gajah'], ['knight', 'Kuda'], ['pawn', 'Bidak']];
const long = { w: 'white', b: 'black' };
const other = (c) => (c === 'w' ? 'b' : 'w');

/** onChange(placement) dipanggil tiap kali buah berubah. */
export function makeEditor(host, { placement, side, last = null, onChange }) {
  const row = (c, erase) => `<div class="tools" role="group" aria-label="Buah ${c === 'w' ? 'putih' : 'hitam'}">${ROLE.map(([r, n]) => `<button data-tool="${long[c]} ${r}" aria-pressed="false" aria-label="${n} ${c === 'w' ? 'putih' : 'hitam'}" title="${n} ${c === 'w' ? 'putih' : 'hitam'}"><i class="cap ${r} ${long[c]}"></i></button>`).join('')}${erase ? '<button data-tool="erase" aria-pressed="false">Hapus</button>' : ''}</div>`;
  host.innerHTML = `${row(other(side))}<div class="boardhost"><div class="evalbar off"></div><div class="boardwrap editing"><div class="cg"></div></div></div>${row(side, true)}`;
  const wrap = host.querySelector('.boardwrap'), el = host.querySelector('.cg');
  let tool = null;
  const changed = () => onChange(cg.getFen());
  const cg = Chessground(el, {
    fen: placement, orientation: long[side], lastMove: last ?? undefined, coordinates: true, animation: { enabled: true, duration: 200 },
    movable: { free: true, color: 'both', showDests: false }, draggable: { deleteOnDropOff: true }, premovable: { enabled: false }, drawable: { enabled: false },
    highlight: { lastMove: true, check: false }, events: { change: changed },
  });
  const ro = new ResizeObserver(() => cg.redrawAll()); ro.observe(wrap);
  // Selama ada buah terpilih, sentuhan di papan menaruh buah itu, bukan menyeret buah yang sudah ada.
  const stamp = (e) => {
    if (!tool) return;
    e.preventDefault(); e.stopPropagation();
    const at = e.touches?.[0] ?? e, key = cg.getKeyAtDomPos([at.clientX, at.clientY]); if (!key) return;
    const [color, role] = tool.split(' '), now = cg.state.pieces.get(key);
    cg.setPieces(new Map([[key, tool === 'erase' || (now?.color === color && now.role === role) ? undefined : { color, role }]]));
    changed();
  };
  for (const k of ['mousedown', 'touchstart']) wrap.addEventListener(k, stamp, { capture: true, passive: false });
  host.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tool]'); if (!b) return;
    tool = tool === b.dataset.tool ? null : b.dataset.tool; cg.selectSquare(null); wrap.classList.toggle('stamping', !!tool);
    host.querySelectorAll('[data-tool]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.tool === tool));
  });
  return { set(p, l = null) { cg.set({ fen: p, lastMove: l ?? undefined }); }, destroy() { ro.disconnect(); cg.destroy(); } };
}
