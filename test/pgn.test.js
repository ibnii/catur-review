// Memecah dan memeriksa PGN, tanpa server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { splitGames, sideOf } from '../public/js/pgn.js';
import { readPgn } from '../server/pgn.js';

const read = (text, side = 'lain') => readPgn(text, side, 'murid');
const FULL = `[Event "Kejurnas"]
[White "Murid"]
[Black "Budi"]
[Result "0-1"]
[WhiteElo "1500"]
[BlackElo "?"]
[UTCDate "2026.12.05"]
[UTCTime "10:30:00"]
[TimeControl "300+3"]

1. e4 {[%clk 0:05:00]} (1. d4 {[%clk 0:04:00]} d5) 1... e5 {bagus [%clk 0:04:58]} 2. Nf3 $1 {[%clk 0:04:50]} 0-1`;

test('satu file berisi banyak game dipecah, dan tanda di dalam komentar tidak mengecoh', () => {
  const list = splitGames(`${FULL}\n\n[White "C"]\n[Black "D"]\n\n1. d4 {catatan\n[White "palsu"]\n} d5 *\n\n\n[White "E"]\n\n1. c4 ; {tidak ditutup\n*\n[White "F"]\n1. b3 *`);
  assert.deepEqual(list.map((g) => g.headers.White), ['Murid', 'C', 'E', 'F']);
  list.forEach((g) => read(g.pgn));
  assert.deepEqual(splitGames(' \n '), []);
});
test('salinan yang kotor tetap terbaca', () => {
  assert.equal(read('\uFEFF[White "Budi \\"Kuda\\" S"] [Black "Ani"]\r\n1.\u00a0e4 e5 1–0').me.name, "Budi 'Kuda' S");
  assert.match(read('1. e4 a6 2. e5 d5 3. exd6 e.p. *').pgn, /exd6/);
});
test('sisi dikenali dari username', () => {
  assert.deepEqual([{ White: 'MURID' }, { Black: ' murid ' }, { White: 'muridku' }, {}].map((h) => sideOf(h, 'murid')), ['w', 'b', 'lain', 'lain']);
});
test('game sendiri: sudut pandang, hasil, jam, dan tanggal', () => {
  const w = read(FULL, 'w'), b = read(FULL, 'b');
  assert.deepEqual([w.src, w.color, w.result, w.me, w.foe], ['pgn', 'w', 'loss', { name: 'Murid', rating: 1500 }, { name: 'Budi', rating: null }]);
  assert.deepEqual([b.color, b.result, b.me.name], ['b', 'win', 'Budi']);
  assert.deepEqual([w.tc, w.type, w.end], ['300+3', 'blitz', Date.UTC(2026, 11, 5, 10, 30) / 1000]);
  assert.equal(w.pgn.match(/%clk/g).length, 3, 'jam di variasi tidak ikut');
  assert.equal(w.id, b.id); assert.match(w.id, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
  assert.notEqual(w.id, read(FULL.replace('Budi', 'Ani')).id);
});
test('data yang tidak ada tidak dikarang', () => {
  const g = read('1. e4 e5'), mine = read('1. e4 e5', 'b');
  assert.deepEqual([g.src, g.me.name, g.foe.name, g.result, g.end, g.tc, g.me.rating], ['lain', 'Putih', 'Hitam', null, null, '', null]);
  assert.deepEqual([mine.me.name, mine.foe.name], ['murid', 'Lawan']);
  assert.equal(read('[Date "1972.??.??"]\n\n1. e4 *').end, null); assert.equal(read('[Date "2026.02.31"]\n\n1. e4 *').end, null);
  assert.equal(read('[TimeControl "40/7200:3600"]\n\n1. e4 *').tc, '');
});
test('skakmat menentukan hasil walau tidak ditulis', () => {
  const g = read('1. f3 e5 2. g4 Qh4# *', 'b'); assert.deepEqual([g.result, g.reason], ['win', 'skakmat']);
});
test('yang tidak bisa direview dijelaskan sebabnya', () => {
  for (const [text, status, why] of [['', 400, /tempel/i], ['halo dunia', 400, /tidak terbaca|halo/], ['1. e4 e5 2. Ke3', 400, /Ke3.*tidak legal/], ['[White "a"]\n\n*', 400, /belum ada langkah/i],
    ['[Variant "Chess960"]\n\n1. e4 *', 422, /Chess960/], ['[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4 *', 422, /posisi awal/], ['1. e4 *\n\n[White "b"]\n\n1. d4 *', 400, /satu game/]])
    assert.throws(() => read(text), (e) => e.status === status && why.test(e.message), text);
  assert.throws(() => read('1. e4', 'x'), { status: 400 });
});
