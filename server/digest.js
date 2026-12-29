// Ringkasan kecil per game untuk daftar game, Pola, dan Latihan. Menyusun review dari evaluasi mentah itu mahal,
// jadi hasilnya disimpan di data/ringkas/ dan hanya dihitung lagi kalau analisis atau aturan penilaiannya berubah.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { MOTIF, facts, fallback } from './explain.js';
import { readJson, writeJson } from './store.js';

/** Sidik jari kode yang menentukan isi ringkasan, supaya aturan bisa diubah tanpa menaikkan nomor versi sendiri. */
const RULES = createHash('sha1').update(['classify', 'book', 'ground', 'explain', 'digest'].map((f) => readFileSync(new URL(`./${f}.js`, import.meta.url), 'utf8')).join()).digest('hex').slice(0, 12);
const SERIOUS = ['mistake', 'miss', 'blunder'];

/** Bentuk soal yang dipakai halaman Latihan. */
export const quiz = (gameId, r, why) => ({ id: `${gameId}:${r.ply}`, fen: r.fenBefore, color: r.color, played: r.san, playedUci: r.uci, threat: r.threat, label: r.label, why: why.text, tip: why.lesson, by: why.by,
  best: { uci: r.best.uci, san: r.best.san, pv: r.best.pv, aim: r.best.aim }, reply: r.reply, loss: r.loss });

const none = (...keys) => Object.fromEntries(keys.map((k) => [k, { n: 0, bad: 0 }]));
/** `wrong`: kesalahan besar murid dalam bentuk soal. `drill`: posisinya belum kalah, jadi layak dilatih. */
export function digest({ game, review }) {
  const { accuracy, counts } = game.color === 'w' ? review.white : review.black, base = +game.tc.split('+')[0];
  const phases = none('opening', 'middlegame', 'endgame'), speed = none('fast', 'mid', 'slow'), clock = none('low', 'normal'), wrong = [];
  for (const r of review.rows) {
    if (r.color !== game.color) continue;
    const bad = SERIOUS.includes(r.label), add = (o) => { o.n++; if (bad) o.bad++; };
    if (bad) wrong.push({ ...quiz(game.id, r, { ...fallback(r, true), by: 'engine' }), motif: facts(r).motif, foe: game.foe.name, type: game.type, last: review.rows[r.ply - 2]?.uci ?? null, ply: r.ply, drill: r.winBefore >= 0.15 });
    if (r.label === 'book' || r.label === 'forced') continue;
    add(phases[r.phase]);
    if (r.spent !== null) { add(speed[r.spent < 3 ? 'fast' : r.spent < 15 ? 'mid' : 'slow']); add(clock[r.clock < base * 0.15 ? 'low' : 'normal']); }
  }
  return { id: game.id, src: game.src, end: game.end, type: game.type, result: game.result, opening: (review.opening?.name || game.opening || 'Lainnya').split(':')[0], accuracy, counts, sides: { w: pick(review.white), b: pick(review.black) }, phases, speed, clock, wrong };
}
const pick = ({ accuracy, counts }) => ({ accuracy, counts });

export class Digests {
  /** `build(id)` menyusun ringkasan dari analisis yang tersimpan, atau null kalau tidak terbaca. */
  constructor(dir, build, rules = RULES) { Object.assign(this, { dir, build, rules, mem: new Map(), jobs: new Map() }); }
  /** Semua game yang sudah dianalisis, terbaru dulu. */
  async all() {
    const files = (await readdir(join(this.dir, 'analysis')).catch(() => [])).filter((f) => f.endsWith('.json')), out = [];
    for (const f of files) { const d = await this.one(f.slice(0, -5)); if (d) out.push(d); }
    return out.sort((a, b) => b.end - a.end);
  }
  async one(id) {
    const s = await stat(join(this.dir, 'analysis', `${id}.json`)).catch(() => null);
    if (!s) return null;
    const key = `${this.rules}:${s.mtimeMs}:${s.size}`, job = `${id}|${key}`;
    if (this.mem.get(id)?.key === key) return this.mem.get(id).data;
    if (!this.jobs.has(job)) this.jobs.set(job, this.make(id, key).finally(() => this.jobs.delete(job)));
    return this.jobs.get(job);
  }
  async make(id, key) {
    const file = join(this.dir, 'ringkas', `${id}.json`);
    let kept = await readJson(file, null);
    if (kept?.key !== key) {
      const data = await this.build(id);
      if (!data) return null;
      kept = { key, data }; await writeJson(file, kept);
    }
    this.mem.set(id, kept);
    return kept.data;
  }
}

const mean = (a) => (a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 10) / 10 : null);
/** Isi halaman Pola dari ringkasan semua game. */
export function summarise(list) {
  const motifs = {}, openings = {}, phases = none('opening', 'middlegame', 'endgame'), speed = none('fast', 'mid', 'slow'), clock = none('low', 'normal');
  const pour = (into, from) => { for (const k in into) { into[k].n += from[k].n; into[k].bad += from[k].bad; } };
  for (const g of list) {
    const o = (openings[g.opening] ??= { games: 0, win: 0, draw: 0, loss: 0, acc: [] });
    o.games++; if (g.result) o[g.result]++; if (g.accuracy !== null) o.acc.push(g.accuracy);
    pour(phases, g.phases); pour(speed, g.speed); pour(clock, g.clock);
    for (const w of g.wrong) {
      const m = (motifs[w.motif] ??= { count: 0, lost: 0, examples: [] });
      m.count++; m.lost += w.loss; m.examples.push({ id: g.id, ply: w.ply, san: w.played, loss: w.loss, foe: w.foe, fen: w.fen, color: w.color, uci: w.playedUci, best: { uci: w.best.uci, san: w.best.san[0] } });
    }
  }
  return { games: list.length, history: list.map(({ id, accuracy, result, end, type }) => ({ id, accuracy, result, end, type })).reverse(), accuracy: mean(list.map((g) => g.accuracy).filter((x) => x !== null)),
    phases,
    motifs: Object.entries(motifs).map(([k, m]) => ({ key: k, name: MOTIF[k][0], tip: MOTIF[k][1], count: m.count, lost: m.lost, examples: m.examples.sort((a, b) => b.loss - a.loss).slice(0, 3) })).sort((a, b) => (a.key === 'positional') - (b.key === 'positional') || b.lost - a.lost),
    speed, clock,
    openings: Object.entries(openings).map(([name, o]) => ({ name, games: o.games, win: o.win, draw: o.draw, loss: o.loss, accuracy: mean(o.acc) })).sort((a, b) => b.games - a.games).slice(0, 8) };
}
