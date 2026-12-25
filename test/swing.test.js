import test from 'node:test';
import assert from 'node:assert/strict';
import { turning } from '../public/js/swing.js';

test('pergeseran grafik dikaitkan dengan pihak yang melangkah', () => {
  assert.equal(turning(0.6, 0.3, 'w', 'w'), 'slip'); assert.equal(turning(0.6, 0.3, 'w', 'b'), 'gift');
  assert.equal(turning(0.3, 0.6, 'b', 'b'), 'slip'); assert.equal(turning(0.3, 0.6, 'b', 'w'), 'gift');
  assert.equal(turning(0.5, 0.45, 'w', 'w'), null); assert.equal(turning(0.3, 0.6, 'w', 'w'), null, 'skor naik setelah langkah sendiri bukan kesalahan');
});
