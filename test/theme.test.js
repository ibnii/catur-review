// Tema papan, background, dan panel Tampilan di jsdom.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDom, press, until } from '../scripts/dom.mjs';

const window = await openDom();
const T = await import('../public/js/theme.js'), { bindLook } = await import('../public/js/look.js');
const $ = (s) => document.querySelector(s), css = (k) => document.documentElement.style.getPropertyValue(k);
const art = (list, id) => list.find((x) => x.id === id).art;
const FOTO = { url: 'data:image/jpeg;base64,AAAA', dim: 0.5 };
/** Jalankan f dengan penyimpanan browser yang penuh. */
function full(f) {
  const real = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => { throw new Error('QuotaExceededError'); };
  try { return f(); } finally { window.Storage.prototype.setItem = real; }
}
beforeEach(() => { document.dispatchEvent(new window.MouseEvent('pointerdown', { bubbles: true })); localStorage.clear(); T.applyLook(); });

test('tanpa pilihan, tampilannya bawaan', () => {
  assert.deepEqual(T.look(), { board: 'bawaan', bg: 'catur' });
  assert.match(css('--board'), /board\.svg/); assert.match(css('--backdrop'), /bg\.webp/);
});
test('pilihan langsung berlaku dan tersimpan', () => {
  T.setLook({ board: 'biru' }); T.setLook({ bg: 'senja' });
  assert.equal(css('--board'), art(T.BOARDS, 'biru')); assert.equal(css('--backdrop'), art(T.BACKDROPS, 'senja'));
  assert.deepEqual(JSON.parse(localStorage.getItem('look')), { board: 'biru', bg: 'senja' });
});
test('data tersimpan yang rusak atau tidak dikenal kembali ke bawaan', () => {
  for (const bad of ['{', 'null', '3', '{"board":"x","bg":"y"}', '{"bg":"foto"}']) {
    localStorage.setItem('look', bad); localStorage.setItem('look-photo', '{');
    assert.deepEqual(T.look(), { board: 'bawaan', bg: 'catur' }, bad); T.applyLook();
  }
});
test('foto dipakai, lalu dihapus', () => {
  T.savePhoto(FOTO);
  assert.equal(T.look().bg, 'foto'); assert.ok(css('--backdrop').includes(FOTO.url));
  T.dropPhoto();
  assert.equal(T.photo(), null); assert.equal(T.look().bg, 'catur'); assert.match(css('--backdrop'), /bg\.webp/);
});
test('penyimpanan penuh: foto ditolak dengan pesan jelas dan tampilan lama tetap', () => {
  T.setLook({ bg: 'hijau' });
  assert.throws(() => full(() => T.savePhoto(FOTO)), /tersimpan/);
  assert.equal(T.look().bg, 'hijau'); assert.equal(css('--backdrop'), art(T.BACKDROPS, 'hijau'));
});
test('foto terang digelapkan lebih kuat daripada foto gelap', () => {
  assert.ok(T.dimFor(255) >= 0.74); assert.equal(T.dimFor(40), 0.35); assert.equal(T.dimFor(0), 0.35);
});

test('panel: buka, pilih, reset, lalu Escape mengembalikan fokus', () => {
  document.body.insertAdjacentHTML('beforeend', '<button id="opener"></button>');
  const b = $('#opener'); bindLook(b); b.focus(); b.click();
  assert.equal(b.getAttribute('aria-expanded'), 'true');
  assert.equal(document.querySelectorAll('.look [data-board]').length, 8);
  assert.equal(document.querySelectorAll('.look [data-bg]').length, 6);
  $('.look [data-board=kayu]').click(); $('.look [data-bg=biru]').click();
  assert.deepEqual(T.look(), { board: 'kayu', bg: 'biru' });
  assert.equal($('.look [data-board=kayu]').getAttribute('aria-pressed'), 'true');
  assert.equal($('.look [data-board=bawaan]').getAttribute('aria-pressed'), 'false');
  $('.look [data-a=reset]').click();
  assert.deepEqual(T.look(), { board: 'bawaan', bg: 'catur' });
  let leaked = 0; const spy = () => leaked++; addEventListener('keydown', spy);
  $('.look [data-board=biru]').focus(); press('ArrowRight'); press(' '); press('Escape'); removeEventListener('keydown', spy);
  assert.equal(leaked, 0, 'tombol di panel tidak boleh menggerakkan game');
  assert.equal($('.look'), null); assert.equal(document.activeElement, b); assert.equal(b.getAttribute('aria-expanded'), 'false');
});
test('panel: berkas yang bukan gambar memberi pesan dan tidak mengubah tampilan', async () => {
  globalThis.createImageBitmap = async () => { throw new Error('rusak'); };
  $('#opener').click();
  const input = $('.look input[type=file]');
  Object.defineProperty(input, 'files', { value: [new Blob(['x'])] });
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
  await until(() => /tidak bisa dibuka/.test($('#toast').textContent), 'pesan galat');
  assert.equal(T.look().bg, 'catur');
});
