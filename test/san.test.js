import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { sanMap, resolve, linkSan, threatLines } from '../public/js/san.js';

const before = 'r1bqr1k1/1pp2pbp/p2p1np1/2nPp1B1/2P1P3/2N2N2/PP1QBPPP/R4RK1 w - - 0 11';
const g = new Chess(before); g.move('b4');
const map = sanMap(Chess, [
  { id: 'played', fen: before, san: ['b4'], kind: 'old' },
  { id: 'best', fen: before, san: ['Qe3', 'h6', 'Bxf6', 'Qxf6', 'b4'], mine: true },
  { id: 'reply', fen: g.fen(), san: ['Ncxe4', 'Nxe4', 'Nxe4', 'Bxd8', 'Nxd2', 'Nxd2', 'Rxd8'], mine: false },
]);

test('notasi kembar menunjuk langkah yang berbeda sesuai urutan', () => {
  const r = resolve(['b4', 'Ncxe4', 'Nxe4', 'Nxe4', 'Qe3', 'b4'], map);
  assert.deepEqual(r.map((e) => e.uci), ['b2b4', 'c5e4', 'c3e4', 'f6e4', 'd2e3', 'b2b4']);
  assert.equal(new Chess(r[3].fen).get('e4').color, 'w'); // papan sudah maju: yang dimakan kuda putih
  assert.deepEqual(resolve(['Ncxe4', 'Nxe4', 'Nxe4', 'Bxd8', 'Nxd2', 'Nxd2'], map, 'reply').slice(4).map((e) => e.uci), ['e4d2', 'f3d2']);
});

test('langkah pertama dipilih dari varian yang diteruskan teksnya', () => {
  const fen = 'r1bqr1k1/pppnppbp/3p1np1/8/2PPP3/2N2N2/PP2BPPP/R1BQ1RK1 w - - 1 8', prev = 'r1bq1rk1/pppnppbp/3p1np1/8/2PPP3/2N2N2/PP2BPPP/R1BQ1RK1 b - - 0 7';
  const m = sanMap(Chess, [{ id: 'best', fen: prev, san: ['e5', 'Be3'], mine: true }, { id: 'reply', fen, san: ['e5', 'dxe5', 'dxe5', 'Ng4', 'e6'], mine: false }]);
  assert.deepEqual(resolve(['e5', 'dxe5', 'dxe5', 'Ng4', 'e6', 'e5'], m).map((e) => e.uci), ['e4e5', 'd6e5', 'd4e5', 'f6g4', 'e5e6', 'e7e5']);
});

test('langkah yang baru berupa ancaman menunjuk papan sesudah langkah yang menciptakannya', () => {
  // d4 mengancam dxc3; dxc3 belum legal sebelum pionnya sampai di d4.
  const fen = '4k3/8/8/3p4/8/2N5/8/4K3 b - - 0 1', then = '4k3/8/8/8/3p4/2N5/8/4K3 b - - 0 2';
  const r = { best: { san: ['d4', 'Nb5'], aim: { fen: then, san: ['dxc3', 'Kd1'] } }, reply: { san: [], aim: null }, threat: null };
  const m = sanMap(Chess, [{ id: 'best', fen, san: r.best.san, mine: true }, ...threatLines(r)], [{ fen, kind: 'old' }]);
  const [, hit, next] = resolve(['d4', 'dxc3', 'Nb5'], m);
  assert.deepEqual([hit.uci, hit.fen, hit.kind, next.line], ['d4c3', then, 'best', 'best']);
  assert.deepEqual(threatLines({ best: {}, reply: { aim: { fen: 'x', san: ['Bg4'] } }, threat: { fen: 'y', san: ['Bg5'] } }).map((l) => [l.fen, l.mine]), [['y', false], ['x', false]]);
});

test('teks tanpa kamus tetap apa adanya', () => assert.equal(linkSan('main Nxe4 saja', undefined), 'main Nxe4 saja'));
