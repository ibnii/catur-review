import test from 'node:test';
import assert from 'node:assert/strict';
import { evalText, barText } from '../public/js/util.js';
test('angka di bar tanpa tanda, seperti chess.com; di teks tetap bertanda', () => {
  assert.equal(evalText({ cp: -640 }), '−6.4'); assert.equal(barText(evalText({ cp: -640 })), '6.4');
  assert.equal(barText(evalText({ cp: 390 })), '3.9'); assert.equal(barText(evalText({ mate: -3 })), 'M3');
  assert.equal(barText('0.0'), '0.0'); assert.equal(barText('?'), '?');
});
