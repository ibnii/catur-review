import test from 'node:test';
import assert from 'node:assert/strict';
import { arrowGeometry, arrowsSvg } from '../public/js/arrows.js';
test('panah kuda berbentuk L, kaki panjang dulu', () => {
  const g = arrowGeometry('f3e5', 'w');
  assert.ok(g.knight); assert.deepEqual(g.line[1], [5.5, 3.5]); assert.deepEqual(g.head[0], [4.5, 3.5]);
});
test('panah lurus dan papan terbalik', () => {
  assert.equal(arrowGeometry('d1f3', 'w').line.length, 2);
  assert.deepEqual(arrowGeometry('d1f3', 'b').head[0], [2.5, 2.5]);
  assert.match(arrowsSvg([{ uci: 'e2e4', kind: 'threat' }], 'w'), /data-kind="threat"/);
});
