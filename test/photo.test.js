import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePhoto, readPhoto } from '../server/photo.js';

const rows = ['..krr...', '.p..q...', 'p.b.p.p.', '...pQ.Np', '.....B..', '...P...P', 'PP...PP.', '.K.....R'];
const good = JSON.stringify({ board: 'full', rows, bottom: 'w', last: ['d2', 'f4'], turn: null });

test('jawaban lengkap jadi posisi, giliran dihitung dari langkah terakhir', () => {
  assert.deepEqual(parsePhoto('Ini hasilnya:\n```json\n' + good + '\n```'), { placement: '2krr3/1p2q3/p1b1p1p1/3pQ1Np/5B2/3P3P/PP3PP1/1K5R', bottom: 'w', last: ['d2', 'f4'], turn: 'b' });
});
test('Hitam di bawah diputar ke sudut pandang Putih', () => {
  const upside = [...rows].reverse().map((r) => [...r].reverse().join(''));
  const r = parsePhoto(JSON.stringify({ board: 'full', rows: upside, bottom: 'b', last: ['d2', 'f4'], turn: null }));
  assert.equal(r.placement, '2krr3/1p2q3/p1b1p1p1/3pQ1Np/5B2/3P3P/PP3PP1/1K5R'); assert.equal(r.bottom, 'b'); assert.equal(r.turn, 'b');
});
test('gambar tanpa papan utuh ditolak dengan pesan yang bisa ditindaklanjuti', () => {
  assert.throws(() => parsePhoto('{"board":"none"}'), { code: 'noboard' });
  assert.throws(() => parsePhoto('{"board":"partial"}'), { code: 'partial' });
  assert.throws(() => parsePhoto(JSON.stringify({ board: 'full', rows: Array(8).fill('........'), bottom: 'w' })), { code: 'noboard' });
  for (const t of ['', 'maaf', '{"board":"full","rows":["..."]}', '{"board":"full"}']) assert.throws(() => parsePhoto(t), { code: 'bad' });
});
test('jawaban rusak dicoba sekali lagi, papan terpotong tidak', async () => {
  const run = (...replies) => { let n = 0; return { ask: async () => replies[n++], count: () => n }; };
  const a = run('rusak', good); assert.equal((await readPhoto({}, a)).turn, 'b'); assert.equal(a.count(), 2);
  const b = run('rusak', 'rusak', good); await assert.rejects(readPhoto({}, b), { code: 'bad' }); assert.equal(b.count(), 2);
  const c = run('{"board":"partial"}', good); await assert.rejects(readPhoto({}, c), { code: 'partial' }); assert.equal(c.count(), 1);
});
