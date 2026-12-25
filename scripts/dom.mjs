// Membuka halaman sungguhan di dalam jsdom, untuk test tampilan. Panggilan /api/ diteruskan ke server yang ditunjuk.
import { readFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { JSDOM } from 'jsdom';

const ROOT = new URL('../', import.meta.url), VENDOR = { '/vendor/chessground/': 'node_modules/@lichess-org/chessground/', '/vendor/chess.js/': 'node_modules/chess.js/dist/esm/' };
registerHooks({ resolve(name, ctx, next) {
  for (const k in VENDOR) if (name.startsWith(k)) return next(new URL(VENDOR[k] + name.slice(k.length), ROOT).href, ctx);
  return next(name, ctx);
} });

/** Siapkan `window` dan kawan-kawan. Panggil sebelum mengimpor berkas dari public/js/. */
export async function openDom({ server = 'http://localhost', hash = '#/' } = {}) {
  const { window } = new JSDOM(await readFile(new URL('public/index.html', ROOT), 'utf8'), { url: 'http://localhost/' + hash, pretendToBeVisual: true });
  // Yang tidak dimiliki jsdom. Gerakan dianggap dikurangi, supaya teks langsung tampil utuh.
  window.matchMedia = () => ({ matches: true, addEventListener() {} });
  window.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
  window.ResizeObserver = class { observe() {} disconnect() {} };
  window.scrollTo = () => {};
  for (const k of ['window', 'document', 'location', 'history', 'localStorage', 'matchMedia', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame', 'scrollTo', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'HTMLElement', 'Node', 'KeyboardEvent', 'MouseEvent', 'getComputedStyle'])
    Object.defineProperty(globalThis, k, { value: k === 'window' ? window : typeof window[k] === 'function' && !/^[A-Z]/.test(k) ? window[k].bind(window) : window[k], configurable: true, writable: true });
  for (const k of ['addEventListener', 'removeEventListener']) globalThis[k] = window[k].bind(window);
  const real = globalThis.fetch;
  globalThis.fetch = (url, o) => real(new URL(url, server), o);
  return window;
}
/** Tunggu sampai `test()` mengembalikan sesuatu. */
export async function until(test, what = 'halaman', ms = 10000) {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 15))) { const v = await test(); if (v) return v; }
  throw new Error(`Terlalu lama menunggu ${what}`);
}
/** Tekan tombol keyboard di elemen yang sedang fokus. Mengembalikan false kalau halaman membatalkan perilaku bawaannya. */
export const press = (key) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
