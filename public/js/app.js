import { $, $$, esc, api, toast } from './util.js';
import { UI } from './icons.js';
import { prefs, savePrefs, play, speak } from './sfx.js';
import { clearFx } from './fx.js';
import { applyLook } from './theme.js';
import { bindLook } from './look.js';
import home from './home.js';
import review from './review.js';
import practice from './practice.js';
import insights from './insights.js';
import photo from './photo.js';
import versus from './versus.js';

applyLook();
const nav = $('#nav'), view = $('#view');
export let profile = api('profile');
nav.innerHTML = `<a class="logo" href="#/"><img src="/favicon.svg" alt=""><span>Catur Review</span></a>
<a href="#/" data-k="home">${UI.games}<span>Game</span></a><a href="#/main" data-k="main">${UI.versus}<span>Main</span></a><a href="#/foto" data-k="foto">${UI.camera}<span>Foto</span></a><a href="#/latihan" data-k="latihan">${UI.target}<span>Latihan</span></a><a href="#/pola" data-k="pola">${UI.chart}<span>Pola</span></a>
<div class="ratings"></div><div class="tog"><button id="snd"></button><button id="vox"></button><button id="look" aria-label="Tampilan" title="Tema papan dan background"></button><button id="ai" hidden></button></div>`;
$('#look').innerHTML = UI.look; bindLook($('#look'));
const toggles = () => {
  $('#snd').innerHTML = prefs.sound ? UI.sound : UI.mute; $('#snd').setAttribute('aria-label', prefs.sound ? 'Matikan suara' : 'Nyalakan suara'); $('#snd').title = 'Suara (M)';
  $('#vox').innerHTML = UI.voice; $('#vox').setAttribute('aria-pressed', prefs.voice); $('#vox').setAttribute('aria-label', 'Bacakan penjelasan'); $('#vox').title = 'Bacakan penjelasan dengan suara';
};
const mute = () => { prefs.sound = !prefs.sound; savePrefs(); toggles(); play('move'); };
$('#snd').onclick = mute;
$('#vox').onclick = () => { prefs.voice = !prefs.voice; savePrefs(); toggles(); speak(prefs.voice ? 'Siap, aku bacakan penjelasannya.' : ''); };
toggles();
/** Claude menjelaskan sendiri tiap game yang dibuka, atau hanya kalau diminta. Tetap tersembunyi kalau server dijalankan dengan COACH=off. */
const ai = $('#ai');
const showAi = ({ claude, auto }) => {
  ai.hidden = !claude; ai.innerHTML = UI.spark; ai.setAttribute('aria-pressed', auto); ai.setAttribute('aria-label', 'Penjelasan otomatis dari Claude');
  ai.title = auto ? 'Claude menjelaskan tiap game yang dibuka. Klik untuk mematikan.' : 'Claude hanya menjawab kalau diminta. Klik untuk menyalakan.';
};
api('settings').then(showAi, () => {});
ai.onclick = () => api('settings', { auto: ai.getAttribute('aria-pressed') !== 'true' })
  .then((s) => { showAi(s); toast(s.auto ? 'Claude akan menjelaskan tiap game yang dibuka.' : 'Claude hanya menjawab kalau kamu minta.'); }, (e) => toast(e.message));
const ratings = (p) => { $('.ratings').innerHTML = [['Rapid', p.rapid], ['Blitz', p.blitz]].filter((x) => x[1]).map(([n, r]) => `<div><small>${n}</small><b>${r.now}</b><em>puncak ${r.best ?? '–'}</em></div>`).join(''); };
profile.then(ratings).catch((e) => toast(e.message));
/** Setelah refresh: rating di menu dan daftar bulan ikut data baru. */
export const setProfile = (p) => { profile = Promise.resolve(p); ratings(p); };

let leave = null, token = 0;
async function route() {
  const my = ++token;
  leave?.(); leave = null; speak(''); clearFx();
  const [, page = '', id, ply] = location.hash.split('/');
  const fn = page === 'review' && id ? review : page === 'latihan' ? practice : page === 'pola' ? insights : page === 'main' ? versus : page === 'foto' ? photo : page === 'pemain' && id ? (v, o) => home(v, { ...o, who: id }) : home;
  $$('a[data-k]', nav).forEach((a) => (a.dataset.k === (['review', 'pemain'].includes(page) ? 'home' : page || 'home') ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  view.className = 'enter ' + (page || 'home'); view.innerHTML = '<div class="load"><i></i><i></i><i></i></div>';
  scrollTo(0, 0);
  try { const off = await fn(view, { id, ply: +ply || null, sub: ply, alive: () => my === token }); if (my === token) leave = off; else off?.(); }
  catch (e) { if (my === token) { console.error(e); view.innerHTML = `<div class="empty"><h1>Ada yang macet</h1><p>${esc(e.message)}</p><button class="btn" onclick="location.reload()">Coba lagi</button></div>`; } }
}
addEventListener('hashchange', route);
addEventListener('keydown', (e) => { if (e.key === 'm' && !e.metaKey && !e.ctrlKey && !/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) mute(); });
document.addEventListener('click', (e) => { if (e.target.closest('a,.btn,.chip')) play('click'); });
route();
