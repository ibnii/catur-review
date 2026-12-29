// Game dari PGN: diperiksa, lalu disimpan dalam bentuk yang sama dengan game chess.com supaya bisa dianalisis dan direview.
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Chess, DEFAULT_POSITION } from 'chess.js';
import { splitGames } from '../public/js/pgn.js';
import { parseGame } from './classify.js';
import { SIDE } from './voice.js';
import { opening, outcome } from './versus.js';
import { readJson, writeJson } from './store.js';

const fail = (status, message) => Object.assign(new Error(message), { status });
const known = (s) => (s && !/^[?\s.-]*$/.test(s) ? s : null);
const POINTS = { '1-0': 'w', '0-1': 'b', '1/2-1/2': 'draw' };

/** Detik UTC, atau null kalau tanggalnya tidak lengkap atau mustahil. */
function endOf(h) {
  const [date, time] = known(h.UTCDate) ? [h.UTCDate, h.UTCTime] : [h.Date, null];
  const [, y, m, d] = date?.match(/^(\d{4})[.\/-](\d\d?)[.\/-](\d\d?)$/) ?? [];
  if (!y) return null;
  const [, hh = 0, mm = 0, ss = 0] = time?.match(/^(\d\d?):(\d\d):(\d\d)/) ?? [], at = new Date(Date.UTC(+y, m - 1, +d, +hh, +mm, +ss));
  return at.getUTCMonth() === m - 1 && at.getUTCDate() === +d ? at.getTime() / 1000 : null;
}
/** Jenis game dari lamanya, dengan batas yang sama seperti chess.com. */
function speedOf(tc) {
  if (!tc) return 'PGN';
  const [base, inc = 0] = tc.split('+').map(Number), total = base + 40 * inc;
  return total < 180 ? 'bullet' : total < 600 ? 'blitz' : 'rapid';
}

/** `side`: warna user, atau 'lain' untuk game orang lain. Yang tidak bisa direview melempar galat berisi sebabnya. */
export function readPgn(text, side, user) {
  if (!['w', 'b', 'lain'].includes(side)) throw fail(400, 'Pilih dulu kamu main sebagai siapa.');
  const list = splitGames(text), [one] = list;
  if (!one) throw fail(400, 'Tempel PGN atau pilih file dulu.');
  if (list.length > 1) throw fail(400, 'Pilih satu game saja.');
  const variant = known(one.headers.Variant);
  if (variant && !/^(standard|chess|from position)$/i.test(variant)) throw fail(422, `Ini game ${variant}. Yang bisa dianalisis hanya catur standar.`);
  const g = new Chess();
  try { g.loadPgn(one.pgn); } catch (e) {
    const san = e.message.match(/Invalid move in PGN: (\S+)/)?.[1];
    throw fail(400, san ? `Langkah "${san}" di PGN ini tidak legal. Cek lagi salinannya.` : 'PGN ini tidak terbaca. Pastikan tersalin utuh dan langkahnya memakai notasi Inggris, misalnya 1. e4 e5 2. Nf3.');
  }
  const moves = g.history({ verbose: true }), h = one.headers;
  if (!moves.length) throw fail(400, 'Belum ada langkah di PGN ini.');
  if (moves[0].before !== DEFAULT_POSITION) throw fail(422, 'Game ini mulai dari posisi khusus. Yang bisa direview hanya game dari posisi awal catur.');

  const guest = side === 'lain', color = guest ? 'w' : side, ended = outcome(g, color), won = POINTS[g.getHeaders().Result];
  const player = (c) => ({ name: (known(c === 'w' ? h.White : h.Black) ?? (guest ? SIDE[c] : c === color ? user : 'Lawan')).slice(0, 60), rating: +(c === 'w' ? h.WhiteElo : h.BlackElo) || null });
  const uci = moves.map((m) => m.lan).join(' '), hash = createHash('sha1').update([known(h.White), known(h.Black), h.UTCDate ?? h.Date, uci].join('|')).digest('hex');
  const tc = /^\d+(\+\d+)?$/.test(h.TimeControl ?? '') ? h.TimeControl : '';
  return { id: hash.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*$/, '$1-$2-$3-$4-$5'), src: guest ? 'lain' : 'pgn', url: null, color,
    result: ended?.result ?? (!won ? null : won === 'draw' ? 'draw' : won === color ? 'win' : 'loss'), reason: ended?.reason ?? '',
    type: speedOf(tc), tc, end: endOf(h), me: player(color), foe: player(color === 'w' ? 'b' : 'w'), opening: opening(g) || known(h.Opening) || '', pgn: g.pgn() };
}

export class Imports {
  constructor(dir) { this.dir = join(dir, 'pgn'); }
  file(id) { return join(this.dir, `${id}.json`); }
  find(id) { return readJson(this.file(id), null); }
  /** Urutan daftar mengikuti saat pertama kali diimpor. */
  async save(game) { await writeJson(this.file(game.id), { game, moves: Math.ceil(parseGame(game.pgn).moves.length / 2), added: (await readJson(this.file(game.id), null))?.added ?? Date.now() }); }
  /** Terbaru diimpor dulu. */
  async list() {
    const files = (await readdir(this.dir).catch(() => [])).filter((f) => f.endsWith('.json'));
    const all = (await Promise.all(files.map((f) => readJson(join(this.dir, f), null)))).filter(Boolean);
    return all.sort((a, b) => b.added - a.added).map(({ game: { pgn, ...g }, moves }) => ({ ...g, moves }));
  }
}
