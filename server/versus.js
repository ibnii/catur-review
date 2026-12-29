// Game melawan Stockfish. Keadaan game disimpan sebagai daftar langkah UCI; semua hal lain diturunkan darinya.
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { findBook } from './book.js';

/** Rentang UCI_Elo Stockfish. */
export const ELO = { min: 1320, max: 3190 };
const fail = (status, message) => Object.assign(new Error(message), { status });
const parse = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

export function replay(moves) {
  const g = new Chess();
  moves.forEach((u) => g.move(parse(u)));
  return g;
}
/** Hasil dari sudut pandang `color`, atau null kalau game masih berjalan. */
export function outcome(g, color) {
  if (g.isCheckmate()) return { result: g.turn() === color ? 'loss' : 'win', reason: 'skakmat' };
  const reason = g.isStalemate() ? 'stalemate' : g.isInsufficientMaterial() ? 'material kurang' : g.isThreefoldRepetition() ? 'pengulangan' : g.isDrawByFiftyMoves() ? 'aturan 50 langkah' : null;
  return reason && { result: 'draw', reason };
}
/** Banyaknya langkah yang dibuang supaya pemain bisa mengulang langkah terakhirnya. */
export function undoCount(n, color) {
  const mine = color === 'w' ? 0 : 1;
  const back = n % 2 === mine ? 2 : 1;
  return n - back >= mine ? back : 0;
}

export class Versus {
  /** `think(moves, elo)` mengembalikan langkah UCI. */
  constructor(dir, user, think) { Object.assign(this, { dir: join(dir, 'vs'), user, think, locks: new Map() }); }
  file(id) { return join(this.dir, `${id}.json`); }
  async load(id) {
    let s;
    try { s = await readFile(this.file(id), 'utf8'); } catch (e) { if (e.code === 'ENOENT') throw fail(404, 'Game tidak ditemukan'); throw e; }
    return JSON.parse(s);
  }
  async save(d) {
    const f = this.file(d.id);
    await mkdir(this.dir, { recursive: true });
    await writeFile(f + '.tmp', JSON.stringify(d)); await rename(f + '.tmp', f);
  }
  view(d) {
    const g = replay(d.moves), h = g.history({ verbose: true }), m = h.at(-1);
    return { id: d.id, elo: d.elo, color: d.color, result: d.result, reason: d.reason, fen: g.fen(), turn: g.turn(), san: h.map((x) => x.san),
      last: m ? { from: m.from, to: m.to, san: m.san, captured: m.captured ?? null } : null, canUndo: !d.result && undoCount(d.moves.length, d.color) > 0 };
  }
  async create(elo, color) {
    if (!Number.isInteger(elo) || elo < ELO.min || elo > ELO.max) throw fail(400, `Elo harus antara ${ELO.min} dan ${ELO.max}`);
    if (!['w', 'b'].includes(color)) throw fail(400, 'Warna tidak valid');
    const d = { id: randomUUID(), elo, color, moves: [], result: null, reason: null, end: Math.floor(Date.now() / 1000) };
    await this.save(d);
    return this.view(d);
  }
  async get(id) { return this.view(await this.load(id)); }
  /** Aksi pada game yang sama diantrekan, supaya dua tab tidak saling menimpa. */
  act(id, what, move) {
    const p = (this.locks.get(id) ?? Promise.resolve()).catch(() => {}).then(() => this.run(id, what, move));
    this.locks.set(id, p);
    p.catch(() => {}).finally(() => { if (this.locks.get(id) === p) this.locks.delete(id); });
    return p;
  }
  async run(id, what, move) {
    const d = await this.load(id);
    if (d.result) throw fail(409, 'Game sudah selesai');
    const g = replay(d.moves), mine = g.turn() === d.color;
    if (what === 'move') {
      if (!mine) throw fail(409, 'Bukan giliranmu');
      this.push(d, g, move);
    } else if (what === 'reply') {
      if (mine) return this.view(d);
      this.push(d, g, await this.think(d.moves, d.elo));
    } else if (what === 'undo') {
      const n = undoCount(d.moves.length, d.color);
      if (!n) throw fail(409, 'Belum ada langkah yang bisa diurungkan');
      d.moves.splice(-n);
    } else if (what === 'resign') {
      if (d.moves.length <= (d.color === 'w' ? 0 : 1)) { await rm(this.file(id)); return { gone: true }; }
      Object.assign(d, { result: 'loss', reason: 'menyerah' });
    } else throw fail(400, 'Aksi tidak dikenal');
    d.end = Math.floor(Date.now() / 1000);
    await this.save(d);
    return this.view(d);
  }
  push(d, g, u) {
    try { g.move(parse(u)); } catch { throw fail(400, 'Langkah tidak legal'); }
    d.moves.push(u);
    Object.assign(d, outcome(g, d.color));
  }
  /** Bentuk yang sama dengan game chess.com, supaya bisa dianalisis dan direview. */
  async game(id) {
    const d = await this.load(id);
    if (!d.result) throw fail(409, 'Game belum selesai');
    const g = replay(d.moves), names = [this.user, `Stockfish ${d.elo}`], white = d.color === 'w';
    g.setHeader('White', names[white ? 0 : 1]); g.setHeader('Black', names[white ? 1 : 0]);
    g.setHeader('Result', d.result === 'draw' ? '1/2-1/2' : (d.result === 'win') === white ? '1-0' : '0-1');
    return { id: d.id, src: 'stockfish', url: null, color: d.color, result: d.result, reason: d.reason, type: 'latihan', tc: '', end: d.end,
      me: { name: this.user, rating: null }, foe: { name: 'Stockfish', rating: d.elo }, opening: opening(g), pgn: g.pgn() };
  }
  async list() {
    const files = (await readdir(this.dir).catch(() => [])).filter((f) => f.endsWith('.json'));
    const all = await Promise.all(files.map((f) => this.load(f.slice(0, -5))));
    return all.sort((a, b) => b.end - a.end).map(({ moves, ...d }) => ({ ...d, moves: Math.ceil(moves.length / 2), opening: opening(replay(moves)) }));
  }
}
export function opening(g) {
  const h = g.history({ verbose: true });
  return h.length ? findBook([h[0].before, ...h.map((m) => m.after)]).opening?.name ?? '' : '';
}
