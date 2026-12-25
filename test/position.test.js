import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { toPlacement, rotate, pieceAt, castles, cleanLast, guessTurn, issues, buildFen, verdict } from '../public/js/position.js';

const FOTO1 = '2krr3/1p2q3/p1b1p1p1/3pQ1Np/5B2/3P3P/PP3PP1/1K5R';
const FOTO2 = 'r1b2b1r/pppk1q1p/2n1pnp1/1B1pN1B1/3P4/7Q/PPPK1PPP/RN5R';
const FOTO3 = '6k1/5p1p/p2p2p1/1p1P4/6n1/PPB5/1P2r1PP/1B5K';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
const rows1 = ['..krr...', '.p..q...', 'p.b.p.p.', '...pQ.Np', '.....B..', '...P...P', 'PP...PP.', '.K.....R'];

test('baris gambar jadi FEN, dari sisi mana pun papan dilihat', () => {
  assert.equal(toPlacement(rows1, 'w'), FOTO1);
  const upside = [...rows1].reverse().map((r) => [...r].reverse().join(''));
  assert.equal(toPlacement(upside, 'b'), FOTO1);
  assert.equal(rotate(rotate(FOTO2)), FOTO2);
  assert.throws(() => toPlacement(rows1.slice(1), 'w'));
  assert.throws(() => toPlacement([...rows1.slice(1), '.K....R'], 'w'));
  assert.throws(() => toPlacement([...rows1.slice(1), '.K....XR'], 'w'));
});

test('buah di satu petak', () => {
  assert.equal(pieceAt(FOTO1, 'f4'), 'B'); assert.equal(pieceAt(FOTO1, 'c8'), 'k'); assert.equal(pieceAt(FOTO1, 'a1'), null);
});

test('langkah terakhir hanya dipakai kalau cocok dengan papan', () => {
  assert.deepEqual(cleanLast(FOTO1, ['d2', 'f4']), ['d2', 'f4']);
  assert.deepEqual(cleanLast(FOTO1, ['f4', 'd2']), ['d2', 'f4']); // arah tertukar
  assert.equal(cleanLast(FOTO1, ['c8', 'f4']), null);
  assert.equal(cleanLast(FOTO1, ['d2', 'z9']), null);
  assert.equal(cleanLast(FOTO1, []), null);
  assert.equal(cleanLast(FOTO1, undefined), null);
});

test('giliran jalan dari langkah terakhir, petunjuk, lalu skak', () => {
  assert.equal(guessTurn(Chess, FOTO1, ['d2', 'f4'], null), 'b');
  assert.equal(guessTurn(Chess, FOTO2, ['f3', 'e5'], 'w'), 'b'); // sorotan mengalahkan tebakan
  assert.equal(guessTurn(Chess, FOTO3, ['h6', 'g4'], null), 'w');
  assert.equal(guessTurn(Chess, FOTO3, null, 'b'), 'b');
  assert.equal(guessTurn(Chess, FOTO2, null, null), 'b'); // raja hitam diskak kuda e5
  assert.equal(guessTurn(Chess, FOTO2, null, 'w'), 'b');
  assert.equal(guessTurn(Chess, START, null, null), 'w');
  assert.equal(guessTurn(Chess, '8/8/8/8/8/8/8/8', null, null), 'w');
});

test('posisi mustahil dijelaskan', () => {
  for (const [p, t] of [[FOTO1, 'b'], [FOTO2, 'b'], [FOTO3, 'w'], [START, 'w']]) assert.deepEqual(issues(Chess, p, t), []);
  assert.match(issues(Chess, FOTO2, 'w')[0], /Raja hitam sedang diskak/);
  assert.match(issues(Chess, '8/8/8/8/8/8/8/K7', 'w')[0], /satu raja hitam/);
  assert.match(issues(Chess, 'kk6/8/8/8/8/8/8/K7', 'w')[0], /satu raja hitam/);
  assert.match(issues(Chess, 'k6P/8/8/8/8/8/8/K7', 'w')[0], /baris 1 atau 8/);
  assert.match(issues(Chess, 'k7/8/8/P7/PPPP4/PPPP4/8/K7', 'w')[0], /Bidak putih terlalu banyak/);
  assert.match(issues(Chess, 'k7/8/8/8/8/QQQQQQQQ/QQQQQQQQ/K7', 'w')[0], /Buah putih terlalu banyak/);
  assert.match(issues(Chess, 'kK6/8/8/8/8/8/8/8', 'w')[0], /Kedua raja/);
});

test('FEN lengkap: rokade yang mungkin dan en passant', () => {
  assert.equal(castles(START), 'KQkq'); assert.equal(castles(FOTO2), ''); assert.equal(castles('4k2r/8/8/8/8/8/8/R3K3'), 'Qk');
  assert.equal(buildFen({ placement: START, turn: 'w', castling: 'KQkq' }), START + ' w KQkq - 0 1');
  assert.equal(buildFen({ placement: FOTO1, turn: 'b', castling: 'KQkq', last: ['d2', 'f4'] }), FOTO1 + ' b - - 0 1');
  const ep = '4k3/8/8/8/3pP3/8/8/4K3';
  assert.equal(buildFen({ placement: ep, turn: 'b', castling: '', last: ['e2', 'e4'] }), ep + ' b - e3 0 1');
  assert.equal(buildFen({ placement: ep, turn: 'w', castling: '', last: ['e2', 'e4'] }), ep + ' w - - 0 1');
  assert.equal(new Chess(buildFen({ placement: ep, turn: 'b', castling: '', last: ['e2', 'e4'] })).moves().includes('dxe3'), true);
});

test('penilaian dalam kata-kata', () => {
  assert.match(verdict({ cp: 10 }), /seimbang/i);
  assert.match(verdict({ cp: 90 }), /^Putih sedikit lebih baik/);
  assert.match(verdict({ cp: -250 }), /^Hitam unggul jelas/);
  assert.match(verdict({ cp: -640 }), /^Hitam unggul telak/);
  assert.match(verdict({ mate: 3 }), /^Putih .*skakmat dalam 3 langkah/);
  assert.match(verdict({ mate: -1 }), /^Hitam .*skakmat dalam 1 langkah/);
  assert.match(verdict({ mate: 0, winner: 'b' }), /^Skakmat.*Hitam menang/);
});
