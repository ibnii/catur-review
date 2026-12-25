// Soal latihan dari partai pemain papan peringkat chess.com: cari kesalahan mereka di fase tertentu, lalu jadikan soal.
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { Chess } from 'chess.js';
import { findBook } from './book.js';
import { aimFen, buildReview, parseGame, passTurn, phaseOf, winWhite } from './classify.js';

export const PHASES = ['opening', 'middlegame', 'endgame'];
const SERIOUS = ['mistake', 'miss', 'blunder'];
/** Pemain top jarang salah di 8 langkah pertama, jadi opening di sini sampai langkah ke-12. */
const OPENING_PLIES = 24;
export const drillPhase = (fen, ply) => phaseOf(fen, ply, OPENING_PLIES);
const EMPTY = { depth: 0, lines: [{ cp: 0, pv: [] }] };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** Baris review yang layak jadi soal: salah, belum kalah, dan bukan sekadar menangkap balik.
 *  Di opening pemain top jarang salah besar dan langkah bagusnya sering lebih dari satu, jadi syaratnya lebih longgar. */
function worthy(r, second, phase) {
  if (r.winBefore < 0.3 || !second || r.recapOn === r.best.uci.slice(2, 4)) return false;
  if (phase === 'opening') return r.label !== 'book' && r.loss >= 0.07;
  return SERIOUS.includes(r.label) && r.winBefore - (r.color === 'w' ? winWhite(second) : 1 - winWhite(second)) > 0.04;
}

/** Soal fase `phase` di satu partai, satu per satu begitu lolos, mulai dari kesalahan yang tampak paling besar.
 *  Penyaringan cepat dulu, lalu tiap calon dihitung ulang lebih dalam. Tidak ada yang dihitung sebelum soal berikutnya diminta. */
export async function* findRows(game, phase, analyse, { nodes }) {
  const { fens } = parseGame(game.pgn), evals = fens.map(() => EMPTY), book = findBook(fens).plies;
  // Langkah buku tidak pernah jadi soal, jadi posisinya tidak perlu dihitung.
  const inPhase = new Set(fens.slice(0, -1).flatMap((fen, i) => (i >= book && drillPhase(fen, i + 1) === phase ? [i] : [])));
  const win = (i) => { const p = winWhite(evals[i].lines[0]); return fens[i].split(' ')[1] === 'w' ? p : 1 - p; };
  const drop = (i) => win(i) - (1 - win(i + 1)), least = phase === 'opening' ? 0.07 : 0.1;
  const maybe = (i) => win(i) >= 0.3 && drop(i) >= least;
  // Menilai seluruh partai itu mahal: cukup langkah ini, dan langkah sebelumnya untuk label "miss".
  const row = (i) => buildReview(game.pgn, evals, game.tc, new Set(inPhase.has(i - 1) ? [i - 1, i] : [i])).rows[i];
  const line = async (fen, n) => (await analyse(fen, { nodes: Math.round(n), multipv: 1 })).lines[0];
  await Promise.all([...new Set([...inPhase].flatMap((i) => [i, i + 1]))].map(async (i) => { evals[i] = await analyse(fens[i], { nodes: Math.round(nodes / 10), multipv: 1 }); }));
  const deep = new Set();
  for (const i of [...inPhase].filter(maybe).sort((a, b) => drop(b) - drop(a))) {
    await Promise.all([i, i + 1].filter((k) => !deep.has(k)).map(async (k) => { deep.add(k); evals[k] = await analyse(fens[k], { nodes: nodes * 2, multipv: 2 }); }));
    if (!maybe(i) || !worthy(row(i), evals[i].lines[1], phase)) continue;
    // Ancaman hanya dibutuhkan penjelasan, jadi dihitung untuk yang lolos saja.
    const aim = async (k) => { const uci = evals[k].lines[0].pv[0], fen = uci && aimFen(fens[k], uci); if (fen) { const l = await line(fen, nodes / 4); evals[k] = { ...evals[k], aim: { ...l, uci } }; } };
    const threat = async () => { if (!new Chess(fens[i]).inCheck()) { const l = await line(passTurn(fens[i]), nodes / 2); evals[i] = { ...evals[i], threat: l }; } };
    await Promise.all([threat(), aim(i), aim(i + 1)]);
    yield row(i);
  }
}

/** Sisa antrean partai yang memicu unduhan berikutnya. */
const LOW = 4;

export class TopGames {
  /** fetchJson(path) membaca API publik chess.com. make(game, row) menyusun soal untuk halaman. */
  constructor(dir, { fetchJson, analyse, make, nodes }) {
    Object.assign(this, { file: join(dir, 'top.json'), fetchJson, analyse, make, nodes, queue: [], jobs: new Map(), open: new Map(), lock: Promise.resolve() });
  }
  async load() {
    this.store ??= readFile(this.file, 'utf8').then(JSON.parse).catch((e) => { if (e.code === 'ENOENT') return { games: [], puzzles: [] }; this.store = null; throw e; });
    return this.store;
  }
  save(data) {
    return (this.lock = this.lock.catch(() => {}).then(async () => {
      await mkdir(dirname(this.file), { recursive: true });
      await writeFile(this.file + '.tmp', JSON.stringify(data)); await rename(this.file + '.tmp', this.file);
    }));
  }
  async list(phase) { return (await this.load()).puzzles.filter((p) => p.phase === phase); }
  async has(id) { return (await this.load()).puzzles.some((p) => p.id === id); }

  /** Tambah antrean dari satu arsip bulanan pemain acak. Satu unduhan pada satu waktu, supaya chess.com tidak dibebani. */
  refill() { return (this.filling ??= this.download().finally(() => { this.filling = null; })); }
  async download() {
    if (!this.players) { const b = await this.fetchJson('leaderboards'), names = [...new Set([...(b.live_blitz ?? []), ...(b.live_rapid ?? [])].map((p) => p.username))]; if (!names.length) return; this.players = names; }
    const user = encodeURIComponent(this.players[Math.floor(Math.random() * this.players.length)]);
    const { archives = [] } = await this.fetchJson(`player/${user}/games/archives`), recent = archives.slice(-6);
    if (!recent.length) return;
    const month = recent[Math.floor(Math.random() * recent.length)].split('/').slice(-2).join('/');
    const { games = [] } = await this.fetchJson(`player/${user}/games/${month}`);
    const fit = games.filter((g) => g.rules === 'chess' && g.pgn && ['blitz', 'rapid'].includes(g.time_class) && !/\[SetUp "1"\]/.test(g.pgn) && Math.min(g.white.rating, g.black.rating) >= 2200);
    this.queue.unshift(...shuffle(fit).slice(0, 12));
  }
  /** Isi antrean di belakang layar, supaya pencarian tidak menunggu unduhan. Gagal di sini tidak apa-apa: next() mencoba lagi. */
  async warm() { if (this.queue.length <= LOW) await this.refill().catch(() => {}); }

  /** Partai acak berikutnya. */
  async next() {
    for (let tries = 0; !this.queue.length && tries < 8; tries++) await this.refill();
    const g = this.queue.pop();
    if (!g) throw new Error('Belum menemukan partai pemain top di chess.com. Coba lagi sebentar lagi.');
    this.warm();
    const who = (p) => ({ name: p.username, rating: p.rating });
    return { id: g.uuid, url: g.url, type: g.time_class, tc: g.time_control, end: g.end_time, white: who(g.white), black: who(g.black), pgn: g.pgn };
  }

  /** Cari satu soal baru di fase ini. Permintaan bersamaan menumpang pencarian yang sama. */
  find(phase, max = 30) {
    if (!this.jobs.has(phase)) this.jobs.set(phase, this.search(phase, max).finally(() => this.jobs.delete(phase)));
    return this.jobs.get(phase);
  }
  async search(phase, max) {
    const data = await this.load();
    for (let n = 0; n < max; n++) {
      // Partai yang masih punya calon dilanjutkan dulu sebelum mengambil partai baru.
      if (!this.open.has(phase)) {
        const game = await this.next();
        if (data.games.includes(`${phase}:${game.id}`)) continue;
        this.open.set(phase, { game, rows: findRows(game, phase, this.analyse, { nodes: this.nodes }) });
      }
      const { game, rows } = this.open.get(phase), key = `${phase}:${game.id}`;
      let step;
      try { step = await rows.next(); }
      catch (e) { this.open.delete(phase); if (/PGN|Invalid move/i.test(e.message)) continue; throw e; }
      if (step.done) this.open.delete(phase);
      if (!data.games.includes(key)) data.games.push(key);
      if (step.done) continue;
      const puzzle = { ...this.make(game, step.value), phase };
      data.puzzles.push(puzzle); await this.save(data);
      return [puzzle];
    }
    await this.save(data);
    throw new Error('Belum menemukan soal yang pas. Coba lagi untuk mencari di partai lain.');
  }
}
