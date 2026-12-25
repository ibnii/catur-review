// Kumpulan proses Stockfish (UCI). Semua skor dikembalikan dari sudut pandang Putih.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { Chess } from 'chess.js';

const BIN = process.env.STOCKFISH || 'stockfish';

class Engine {
  constructor(threads, hash) {
    this.waiters = [];
    this.dead = null;
    this.proc = spawn(BIN, [], { stdio: ['pipe', 'pipe', 'ignore'] });
    const die = (e) => {
      this.dead = e?.code === 'ENOENT' ? new Error('Stockfish tidak ditemukan. Pasang dengan: brew install stockfish') : e instanceof Error ? e : new Error('Stockfish berhenti tiba-tiba');
      this.waiters.splice(0).forEach((w) => w.reject(this.dead));
    };
    this.proc.on('error', die);
    this.proc.on('exit', die);
    this.proc.stdin.on('error', () => {});
    createInterface({ input: this.proc.stdout }).on('line', (l) => this.onLine(l));
    this.ready = this.run(['uci'], 'uciok').then(() =>
      this.run([`setoption name Threads value ${threads}`, `setoption name Hash value ${hash}`, 'isready'], 'readyok'));
    this.ready.catch(() => {});
  }
  onLine(line) {
    const w = this.waiters[0];
    if (!w) return;
    w.lines.push(line);
    if (line.startsWith(w.until)) { this.waiters.shift(); w.resolve(w.lines); }
  }
  run(cmds, until) {
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((resolve, reject) => {
      this.waiters.push({ until, lines: [], resolve, reject });
      this.proc.stdin.write(cmds.join('\n') + '\n');
    });
  }
  async analyse(fen, { nodes, multipv, movetime }) {
    await this.ready;
    const lines = await this.run(
      [`setoption name MultiPV value ${multipv}`, `position fen ${fen}`, `go nodes ${nodes}${movetime ? ` movetime ${movetime}` : ''}`], 'bestmove');
    return parseInfo(lines, fen.split(' ')[1] === 'w' ? 1 : -1);
  }
  /** Satu langkah dengan kekuatan dibatasi. Seluruh riwayat dikirim supaya pengulangan posisi dikenali. */
  async play(moves, { elo, movetime }) {
    await this.ready;
    const lines = await this.run(['setoption name UCI_LimitStrength value true', `setoption name UCI_Elo value ${elo}`,
      `position startpos${moves.length ? ` moves ${moves.join(' ')}` : ''}`, `go movetime ${movetime}`], 'bestmove');
    return lines.at(-1).split(' ')[1];
  }
  kill() { this.proc.kill(); }
}

export function parseInfo(lines, sign) {
  // Pencarian bisa berhenti di tengah kedalaman, jadi baris 1 dan 2 bisa berasal dari kedalaman berbeda dan memuat
  // langkah yang sama. Simpan skor pasti terakhir per langkah pertama, lalu pilih langkah yang berbeda-beda.
  const last = new Map();
  let top = null, depth = 0, width = 1;
  for (const l of lines) {
    if (!l.startsWith('info ') || !l.includes(' pv ') || / (lower|upper)bound /.test(l)) continue;
    const pv = l.split(' pv ')[1].trim().split(/\s+/);
    const k = +(l.match(/ multipv (\d+)/)?.[1] ?? 1);
    const [, type, val] = l.match(/ score (cp|mate) (-?\d+)/);
    const d = +l.match(/ depth (\d+)/)[1];
    const e = { d, k, line: { [type]: +val * sign || 0, pv: pv.slice(0, 12) } };
    if (k === 1) { depth = d; top = e; }
    width = Math.max(width, k);
    last.set(pv[0], e);
  }
  if (!top) return { depth, lines: [] };
  const rest = [...last.values()].filter((e) => e.line.pv[0] !== top.line.pv[0]).sort((a, b) => b.d - a.d || a.k - b.k);
  return { depth, lines: [top, ...rest].slice(0, width).map((e) => e.line) };
}

export class Pool {
  constructor(size, threads, hash) {
    Object.assign(this, { size, threads, hash, engines: [], idle: [], queue: [] });
  }
  /** `first`: didahulukan dari antrean, untuk jawaban yang sedang ditunggu di layar. */
  async analyse(fen, { first, ...opts }) {
    const g = new Chess(fen);
    if (g.isCheckmate()) return { depth: 0, over: 'mate', lines: [{ mate: 0, winner: g.turn() === 'w' ? 'b' : 'w', pv: [] }] };
    if (g.isStalemate() || g.isInsufficientMaterial()) return { depth: 0, over: 'draw', lines: [{ cp: 0, pv: [] }] };
    const e = await this.take(first);
    try { return await e.analyse(fen, opts); } finally { this.give(e); }
  }
  async play(moves, opts) {
    const e = await this.take();
    try { return await e.play(moves, opts); } finally { this.give(e); }
  }
  take(first) {
    const e = this.idle.pop();
    if (e) return e;
    if (this.engines.length < this.size) {
      const n = new Engine(this.threads, this.hash);
      this.engines.push(n);
      return n;
    }
    return new Promise((r) => (first ? this.queue.unshift(r) : this.queue.push(r)));
  }
  give(e) {
    if (e.dead) {
      this.engines = this.engines.filter((x) => x !== e);
      const next = this.queue.shift();
      if (next) next(this.take());
      return;
    }
    const next = this.queue.shift();
    next ? next(e) : this.idle.push(e);
  }
  close() { this.engines.forEach((e) => e.kill()); }
}
