// Pemilih buah promosi di papan: bisa dibatalkan, dan tidak tertinggal saat posisinya berganti.
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { openDom, press, until } from '../scripts/dom.mjs';

await openDom();
const { makeBoard } = await import('../public/js/board.js');
const FEN = '7k/P7/8/8/8/8/8/1K6 w - - 0 1', NEXT = '7k/P7/8/8/8/8/1K6/8 b - - 1 1';
let board, moves, host;
const picker = () => host.querySelector('.promo'), pause = () => new Promise((r) => setTimeout(r, 40));
const promote = async () => { board.cg.selectSquare('a7'); board.cg.selectSquare('a8'); return until(picker, 'pemilih promosi'); };
beforeEach(() => {
  moves = []; host = document.createElement('div'); document.body.append(host);
  board = makeBoard(host, { onMove: (u) => moves.push(u) }); board.show(FEN, { movable: true });
});
afterEach(() => { board.destroy(); host.remove(); });

test('memilih buah menjalankan promosi', async () => {
  (await promote()).querySelector('[data-k=n]').click(); await pause();
  assert.deepEqual(moves, ['a7a8n']); assert.equal(picker(), null);
});
test('Escape membatalkan promosi dan pion kembali ke petaknya', async () => {
  await promote(); press('Escape'); await pause();
  assert.equal(picker(), null); assert.deepEqual(moves, []); assert.equal(board.cg.getFen(), '7k/P7/8/8/8/8/8/1K6');
  (await promote()).querySelector('[data-k=q]').click(); await pause(); assert.deepEqual(moves, ['a7a8q'], 'bisa dicoba lagi');
});
test('klik di luar pilihan membatalkan promosi', async () => {
  (await promote()).click(); await pause();
  assert.equal(picker(), null); assert.deepEqual(moves, []); assert.equal(board.cg.getFen(), '7k/P7/8/8/8/8/8/1K6');
});
test('pindah posisi menutup pemilih tanpa memainkan apa pun', async () => {
  await promote(); board.show(NEXT, { movable: true }); await pause();
  assert.equal(picker(), null); assert.deepEqual(moves, []); assert.equal(board.cg.getFen(), '7k/P7/8/8/8/8/1K6/8');
});
