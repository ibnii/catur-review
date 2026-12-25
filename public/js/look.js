// Panel Tampilan: memilih tema papan, background, atau foto sendiri.
import { $, $$, toast } from './util.js';
import { UI } from './icons.js';
import { BOARDS, BACKDROPS, look, photo, photoArt, setLook, resetLook, savePhoto, dropPhoto, readPhoto } from './theme.js';

export function bindLook(button) {
  let el = null;
  button.setAttribute('aria-haspopup', 'dialog'); button.setAttribute('aria-expanded', 'false');
  const item = (kind, { id, name }) => `<button class="lk" data-${kind}="${id}"><i></i><span>${name}</span></button>`;

  function draw() {
    const own = photo(), focus = document.activeElement?.closest?.('.look [data-board],.look [data-bg],.look [data-a]');
    const key = focus && ['board', 'bg', 'a'].filter((k) => focus.dataset[k]).map((k) => `[data-${k}="${focus.dataset[k]}"]`)[0];
    el.innerHTML = `<header><h2>Tampilan</h2><button class="x" data-a="close" aria-label="Tutup">${UI.close}</button></header>
<h3>Papan</h3><div class="looks boards">${BOARDS.map((b) => item('board', b)).join('')}</div>
<h3>Background</h3><div class="looks">${BACKDROPS.map((b) => item('bg', b)).join('')}${own ? item('bg', { id: 'foto', name: 'Foto sendiri' }) : ''}</div>
<div class="own"><label class="btn ghost"><input type="file" accept="image/*">${own ? 'Ganti foto' : 'Pakai foto sendiri'}</label>${own ? '<button class="linky" data-a="drop">Hapus foto</button>' : ''}</div>
<small>Foto hanya disimpan di browser ini.</small>
<button class="linky" data-a="reset">Kembali ke bawaan</button>`;
    $$('[data-board] i', el).forEach((i, n) => { i.style.background = BOARDS[n].art; });
    $$('[data-bg] i', el).forEach((i, n) => { i.style.background = BACKDROPS[n]?.art ?? photoArt(own); });
    mark();
    if (key) ($(key, el) ?? $('input', el)).focus();
  }
  function mark() {
    const s = look();
    for (const k of ['board', 'bg']) $$(`[data-${k}]`, el).forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] === s[k]));
  }
  function close(refocus = true) {
    if (!el) return;
    el.remove(); el = null; button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', escape, true);
    if (refocus) button.focus();
  }
  const outside = (e) => { if (!el.contains(e.target) && !button.contains(e.target)) close(false); };
  const escape = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  function open() {
    el = document.createElement('section'); el.className = 'look'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Tampilan');
    draw(); document.body.append(el); button.setAttribute('aria-expanded', 'true');
    // Panah dan spasi di panel tidak boleh ikut menggerakkan game di belakangnya.
    el.addEventListener('keydown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      const { board, bg, a } = b.dataset;
      if (board) setLook({ board }); else if (bg) setLook({ bg });
      else if (a === 'reset') resetLook(); else if (a === 'drop') { dropPhoto(); return draw(); } else return close();
      mark();
    });
    el.addEventListener('change', async (e) => {
      const file = e.target.files?.[0]; if (!file) return;
      try { savePhoto(await readPhoto(file)); } catch (x) { toast(x.message); }
      if (el) draw();
    });
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', escape, true);
    $('[data-board][aria-pressed=true]', el).focus();
  }
  button.addEventListener('click', () => (el ? close() : open()));
}
