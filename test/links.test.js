// Isian kotak "Buka game atau pemain lain": link game, link profil, atau username.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readTarget } from '../server/links.js';

const game = (type, id) => ({ kind: 'game', type, id }), player = (user) => ({ kind: 'player', user });

test('semua bentuk link game dikenali beserta jenisnya', () => {
  for (const [text, type] of [
    ['https://www.chess.com/game/live/188409266312', 'live'], ['https://www.chess.com/live/game/188409266312', 'live'],
    ['https://www.chess.com/analysis/game/live/188409266312?tab=review', 'live'], ['https://www.chess.com/analysis/game/live/188409266312/review', 'live'],
    ['chess.com/game/live/188409266312', 'live'], ['http://chess.com/game/live/188409266312#0', 'live'], ['  https://www.chess.com/game/live/188409266312?username=hikaru  ', 'live'],
    ['https://www.chess.com/game/daily/188409266312', 'daily'], ['https://www.chess.com/daily/game/188409266312', 'daily'], ['https://www.chess.com/game/188409266312', null],
  ]) assert.deepEqual(readTarget(text), game(type, '188409266312'), text);
  assert.deepEqual(readTarget('https://www.chess.com/game/live/23DEAEAB-ed0d-11f1-9aae-3c219501000f'), game('live', '23deaeab-ed0d-11f1-9aae-3c219501000f'));
});
test('link di tengah teks "bagikan" dari chess.com tetap ketemu', () => {
  assert.deepEqual(readTarget('Check out this #chess game: theloyalwolf vs Hikaru - https://www.chess.com/game/live/188409266312.'), game('live', '188409266312'));
});
test('link profil, arsip, dan username menunjuk pemain', () => {
  for (const text of ['https://www.chess.com/member/Hikaru', 'www.chess.com/member/Hikaru/', 'https://www.chess.com/member/Hikaru/games', 'https://www.chess.com/games/archive/Hikaru?gameType=live', 'https://www.chess.com/stats/live/rapid/Hikaru', 'Hikaru', ' @Hikaru '])
    assert.deepEqual(readTarget(text), player('hikaru'), text);
  assert.deepEqual(readTarget('a_b-9'), player('a_b-9'));
});
test('isian lain ditolak dengan sebab yang jelas', () => {
  for (const [text, why] of [['', /Tempel link/], ['   ', /Tempel link/], ['https://lichess.org/abcdefgh', /hanya link dari chess\.com/i], ['https://evilchess.com/game/live/1', /hanya link dari chess\.com/i], ['https://chess.com.evil.id/game/live/1', /hanya link dari chess\.com/i],
    ['https://www.chess.com/news', /bukan link game atau profil/], ['https://www.chess.com', /bukan link game atau profil/], ['https://www.chess.com/game/computer/12345', /bukan link game atau profil/], ['Magnus Carlsen', /username/i], ['a'.repeat(31), /username/i]])
    assert.throws(() => readTarget(text), (e) => e.status === 400 && why.test(e.message), text);
});
