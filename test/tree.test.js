import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { makeTree, addMove, anchor, tip, movesHtml, figure } from '../public/js/tree.js';

const START = new Chess().fen();
const game = (...sans) => { const g = new Chess(); return makeTree(START, sans.map((s, i) => { const m = g.move(s); return { ply: i + 1, san: m.san, uci: m.lan, fen: m.after, from: m.from, to: m.to, label: 'best' }; })); };
const add = (node, ...sans) => sans.reduce((n, s) => addMove(n, new Chess(n.fen).move(s)), node);
/** Teks yang terbaca, tanpa tag; tiap blok variasi diapit kurung siku. */
const read = (html) => html.replace(/<div class="var">/g, '[').replace(/<\/div>/g, ']').replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\uFE0E/g, '').replace(/\s+/g, ' ').trim();

test('mundur di dalam variasi berhenti di tiap langkah sebelum sampai ke game', () => {
  const t = game('e4', 'e5', 'Nf3'), end = add(t.main[1], 'c5', 'Nc3', 'Nc6');
  assert.deepEqual([end, end.parent, end.parent.parent].map((n) => n.move.san), ['Nc6', 'Nc3', 'c5']);
  assert.equal(end.parent.parent.parent, t.main[1]); assert.equal(anchor(end), t.main[1]); assert.equal(end.ply, 4);
});
test('langkah yang sudah ada dipakai ulang, langkah lain menjadi cabang baru', () => {
  const t = game('e4', 'e5');
  assert.equal(add(t.main[1], 'e5'), t.main[2]);
  const a = add(t.main[1], 'c5'); assert.equal(add(t.main[1], 'c5'), a);
  add(t.main[1], 'e6'); assert.deepEqual(t.main[1].kids.map((n) => n.move.san), ['e5', 'c5', 'e6']);
  add(a, 'Nf3', 'd6'); assert.equal(tip(a).move.san, 'd6');
});
test('variasi tampil di bawah nomor langkah yang digantikan', () => {
  const t = game('e4', 'e5', 'Nf3', 'Nc6'); add(t.main[1], 'c5', 'Nf3', 'd6');
  assert.match(read(movesHtml(t)), /^1\. e4 e5 \[ ?1… c5 2\. ♞ f3 d6 ?\] 2\. ♞ f3 ♘ c6$/);
});
test('cabang bersarang, lalu memakai kurung mulai tingkat keempat', () => {
  const t = game('e4', 'e5'), a = add(t.main[1], 'c5');
  add(a, 'Nf3'); const b = add(a, 'Nc3'); add(b, 'd6'); const c = add(b, 'Nc6'); add(c, 'f4', 'g6'); add(c, 'g3');
  assert.match(read(movesHtml(t)), /\[ ?1… c5 \[ ?2\. ♞ f3 ?\] ?\[ ?2\. ♞ c3 \[ ?2… d6 ?\] ?\[ ?2… ♘ c6 3\. f4 \( 3\. g3 \) 3… g6 ?\] ?\] ?\]/);
});
test('variasi sesudah langkah terakhir dan sebelum langkah pertama ikut tampil', () => {
  const t = game('e4', 'e5'); add(t.main[2], 'd4'); add(t.root, 'd4');
  assert.match(read(movesHtml(t)), /^1\. e4 e5 \[ ?1\. d4 ?\] \[ ?2\. d4 ?\]$/);
});
test('buah ditulis sebagai gambar: penuh untuk Putih, garis untuk Hitam', () => {
  const plain = (s) => read(s).replace(/ /g, '');
  assert.equal(plain(figure('Nxe4+', 'w')), '♞xe4+'); assert.equal(plain(figure('Rh5', 'b')), '♖h5');
  assert.equal(plain(figure('O-O', 'w')), 'O-O'); assert.equal(plain(figure('bxa8=Q', 'w')), 'bxa8=♛');
});
