import test from 'node:test';
import assert from 'node:assert/strict';
import { Pool, parseInfo } from '../server/engine.js';
import { buildReview } from '../server/classify.js';

// Stockfish berhenti di tengah kedalaman 17: urutan sudah bertukar, tapi baris kedua yang baru cuma batas atas.
const cut = ['info depth 16 multipv 1 score cp 54 nodes 1 pv f1e1 h7h6', 'info depth 16 multipv 2 score cp 52 nodes 1 pv d2e3 h7h6',
  'info depth 17 multipv 1 score cp 55 nodes 1 pv d2e3 h7h6 g5f6', 'info depth 17 multipv 2 score cp 41 upperbound nodes 1 pv f1e1 h7h6', 'bestmove d2e3'];

test('pencarian yang terpotong tidak menghasilkan dua baris dengan langkah pertama yang sama', () => {
  assert.deepEqual(parseInfo(cut, 1), { depth: 17, lines: [{ cp: 55, pv: ['d2e3', 'h7h6', 'g5f6'] }, { cp: 54, pv: ['f1e1', 'h7h6'] }] });
});
test('pilihan kedua diambil dari kedalaman terbaru, bukan dari langkah yang sudah lama tersisih', () => {
  const old = ['info depth 3 multipv 1 score cp 90 nodes 1 pv a2a3', 'info depth 3 multipv 2 score cp 10 nodes 1 pv b2b3'];
  assert.deepEqual(parseInfo([...old, ...cut.slice(0, 2)], 1).lines.map((l) => l.pv[0]), ['f1e1', 'd2e3']);
});
test('analisis lama yang barisnya kembar dibaca tanpa pilihan kedua', () => {
  const twin = { depth: 9, lines: [{ cp: 20, pv: ['e2e4'] }, { cp: 19, pv: ['e2e4', 'e7e5'] }] };
  assert.equal(buildReview('1. d4 *', [twin, { depth: 9, lines: [{ cp: 10, pv: ['d7d5'] }] }]).rows[0].second, null);
});
test('permintaan dari layar didahulukan dari antrean analisis', async () => {
  const pool = new Pool(1, 1, 16), order = [], fens = ['k7/8/8/8/8/8/4R3/4K3 w - - 0 1', 'k7/8/8/8/8/8/4Q3/4K3 w - - 0 1', 'k7/3r4/8/8/8/8/8/4K3 b - - 0 1'];
  try {
    await Promise.all(fens.map((fen, i) => pool.analyse(fen, { nodes: 1000, multipv: 1, first: i === 2 }).then(() => order.push(i))));
  } finally { pool.close(); }
  assert.deepEqual(order, [0, 2, 1]);
});
