export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export async function api(path, data) {
  let r;
  try { r = await fetch('/api/' + path, data ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) } : {}); }
  catch { throw new Error('Server lokal tidak merespons. Jalankan lagi npm start.'); }
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error), { code: j.code });
  return j;
}
let timer;
export function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(timer); timer = setTimeout(() => t.classList.remove('on'), 4200); }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function countUp(el, to, digits = 1) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = to.toFixed(digits); return; }
  const t0 = performance.now(), step = (t) => { const k = Math.min(1, (t - t0) / 1100), e = 1 - (1 - k) ** 4; el.textContent = (to * e).toFixed(digits); if (k < 1 && el.isConnected) requestAnimationFrame(step); };
  el.textContent = (0).toFixed(digits);
  requestAnimationFrame(step);
}
export const evalText = (e) => e.winner ? '#' : e.mate !== undefined ? `M${Math.abs(e.mate)}` : `${e.cp > 0 ? '+' : e.cp < 0 ? '−' : ''}${Math.abs(e.cp / 100).toFixed(1)}`;
/** Di bar, sisi yang unggul sudah terlihat dari letak angkanya, jadi tandanya dibuang. */
export const barText = (t) => t.replace(/^[+−]/, '');
