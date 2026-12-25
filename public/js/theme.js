// Tema papan dan background. CSS hanya membaca variabel yang ditulis applyLook(), jadi semua halaman ikut berubah.
import { shrink } from './util.js';

/** Dua kali dua petak, dimulai dari petak terang di kiri atas. over: tekstur di atasnya. */
const squares = (light, dark, over = '') => `${over}conic-gradient(${dark} 25%, ${light} 0 50%, ${dark} 0 75%, ${light} 0)`;
const GRAIN = 'repeating-linear-gradient(91deg, #5a2d0a14 0 2%, transparent 3% 7%, #5a2d0a0f 8% 9%, transparent 10% 14%), ';
const board = (id, name, light, dark, over) => ({ id, name, light, art: squares(light, dark, over) });
export const BOARDS = [
  { id: 'bawaan', name: 'Bawaan', light: '#bfc3c2', art: 'url(/board.svg)' },
  board('hijau', 'Hijau', '#e9ecd2', '#6f9453'),
  board('kayu', 'Kayu', '#ebcfa3', '#a8734a', GRAIN),
  board('biru', 'Biru', '#e3e9ef', '#5f87ad'),
  board('ungu', 'Ungu', '#e9e3f1', '#8570b0'),
  board('merahmuda', 'Merah muda', '#f7e6ea', '#d2869b'),
  board('pasir', 'Pasir', '#f0e6cf', '#b99a6b'),
  board('abu', 'Abu-abu', '#dcdddd', '#84888c'),
];
// Semuanya gelap, karena teks aplikasi terang.
const glow = (a, b, c) => `radial-gradient(120% 90% at 50% 0, ${a}, ${b} 55%, ${c})`;
export const BACKDROPS = [
  { id: 'catur', name: 'Bidak catur', art: 'linear-gradient(#19141659, #19141626 30%, #191416b3 66%, #191416 86%), url(/bg.webp) 50% 0/cover' },
  { id: 'polos', name: 'Polos gelap', art: 'linear-gradient(#211e1f, #211e1f)' },
  { id: 'hijau', name: 'Hijau', art: glow('#2f5a3c', '#1a3325', '#101c15') },
  { id: 'biru', name: 'Biru malam', art: glow('#24466e', '#14263f', '#0c1422') },
  { id: 'kayu', name: 'Kayu gelap', art: 'repeating-linear-gradient(90deg, #0000 0 158px, #0006 159px 160px), repeating-linear-gradient(91deg, #0000 0 9px, #0000001f 11px 13px, #0000 16px 27px), linear-gradient(#4a2f1f, #2c1b12)' },
  { id: 'senja', name: 'Senja', art: 'linear-gradient(#3b2350, #6b3048 45%, #3a2020 75%, #191214)' },
];
const DEFAULT = { board: 'bawaan', bg: 'catur' };
const read = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };

/** Foto sendiri: { url, dim }, atau null. */
export const photo = () => { const p = read('look-photo'); return typeof p?.url === 'string' && p.url.startsWith('data:image/') && p.dim >= 0 ? p : null; };
export function look() {
  const s = read('look') ?? {};
  return {
    board: BOARDS.some((b) => b.id === s.board) ? s.board : DEFAULT.board,
    bg: BACKDROPS.some((b) => b.id === s.bg) || (s.bg === 'foto' && photo()) ? s.bg : DEFAULT.bg,
  };
}
export const photoArt = ({ url, dim }) => { const c = `rgb(20 16 18 / ${dim})`; return `linear-gradient(${c}, ${c}), url("${url}") 50% 50%/cover`; };
export function applyLook(s = look()) {
  const b = BOARDS.find((x) => x.id === s.board), css = document.documentElement.style;
  css.setProperty('--board', b.art); css.setProperty('--light', b.light);
  css.setProperty('--backdrop', s.bg === 'foto' ? photoArt(photo()) : BACKDROPS.find((x) => x.id === s.bg).art);
}
export function setLook(patch) {
  const s = { ...look(), ...patch };
  // Kalau browser melarang penyimpanan, pilihannya tetap berlaku sampai halaman ditutup.
  try { localStorage.setItem('look', JSON.stringify(s)); } catch { /* tidak tersimpan */ }
  applyLook(s);
}
export const resetLook = () => setLook(DEFAULT);
export function savePhoto(p) {
  try { localStorage.setItem('look-photo', JSON.stringify(p)); } catch { throw new Error('Fotonya tidak bisa tersimpan di browser ini. Coba foto yang lebih kecil.'); }
  setLook({ bg: 'foto' });
}
export function dropPhoto() { localStorage.removeItem('look-photo'); setLook({}); }

/** Kadar gelap supaya bagian foto yang paling terang (0–255) tetap cukup gelap untuk teks. */
export const dimFor = (brightest) => Math.min(0.8, Math.max(0.35, 1 - 52 / Math.max(1, brightest)));
export async function readPhoto(file) {
  const cv = await shrink(file, 1920), n = 12, tiny = document.createElement('canvas');
  tiny.width = tiny.height = n;
  const c = tiny.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(cv, 0, 0, n, n);
  const px = c.getImageData(0, 0, n, n).data;
  let top = 0;
  for (let i = 0; i < px.length; i += 4) top = Math.max(top, 0.21 * px[i] + 0.72 * px[i + 1] + 0.07 * px[i + 2]);
  return { url: cv.toDataURL('image/jpeg', 0.8), dim: dimFor(top) };
}
