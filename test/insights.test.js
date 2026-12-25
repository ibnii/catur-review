// Kesimpulan di halaman Pola: hanya boleh muncul kalau datanya cukup dan bedanya jelas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { safest, trend, weakest } from '../public/js/verdict.js';

const g = (key, bad, n) => ({ key, bad, n });

test('satu kelompok disebut terlemah hanya kalau bedanya jelas', () => {
  assert.equal(weakest([g('a', 9, 100), g('b', 31, 100)]).key, 'b');
  assert.equal(weakest([g('a', 21, 100), g('b', 23, 100)]), null);
});
test('data yang sedikit tidak dijadikan kesimpulan', () => {
  assert.equal(weakest([g('a', 5, 100), g('b', 9, 10)]), null);
  assert.equal(weakest([g('a', 0, 0), g('b', 0, 0)]), null);
});
test('satu fase aman dan dua fase lemah tetap terbaca', () => {
  const phases = [g('opening', 2, 77), g('middlegame', 51, 245), g('endgame', 14, 60)];
  assert.equal(weakest(phases), null); assert.equal(safest(phases).key, 'opening');
  assert.equal(safest([g('a', 10, 100), g('b', 11, 100), g('c', 12, 100)]), null);
});
test('arah akurasi butuh minimal 10 game', () => {
  assert.equal(trend([50, 90]), 'Akurasi tiap game');
  assert.match(trend([...Array(5).fill(60), ...Array(5).fill(80)]), /lebih akurat/);
  assert.match(trend([...Array(5).fill(80), ...Array(5).fill(60)]), /kurang akurat/);
  assert.match(trend(Array(12).fill(75)), /stabil/);
});
