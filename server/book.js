import { createRequire } from 'node:module';
const { eco } = createRequire(import.meta.url)('chess-openings/dist/chess/openings/eco.js');
const key = (fen) => fen.split(' ').slice(0, 3).join(' ');
const book = new Map(Object.entries(eco).map(([fen, v]) => [key(fen), { eco: v.eco, name: v.name }]));
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

/** fens[0] = posisi awal. Mengembalikan jumlah langkah teori dan opening terakhir yang dikenal. */
export function findBook(fens) {
  if (key(fens[0]) !== key(START)) return { plies: 0, opening: null };
  for (let i = Math.min(fens.length - 1, 36); i > 0; i--) {
    const hit = book.get(key(fens[i]));
    if (hit) return { plies: i, opening: hit };
  }
  return { plies: 0, opening: null };
}
