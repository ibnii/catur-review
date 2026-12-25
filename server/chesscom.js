import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeJson } from './store.js';

export const USER = (process.env.CHESS_USER || 'ibniandarta').toLowerCase();
const PUB = `${process.env.CHESS_API || 'https://api.chess.com'}/pub`, API = `${PUB}/player/${encodeURIComponent(USER)}`;
const ask = (url) => fetch(url, { headers: { 'User-Agent': 'chess-review-local' }, signal: AbortSignal.timeout(15000) });
/** Data publik pemain lain: tidak disimpan ke disk karena arsipnya besar. */
export async function publicJson(path) {
  try {
    const res = await ask(`${PUB}/${path}`);
    if (!res.ok) throw new Error(`chess.com membalas ${res.status}`);
    return await res.json();
  } catch (e) { throw new Error(`Gagal mengambil data chess.com: ${e.message}`); }
}
const DRAWS = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const REASON = { checkmated: 'skakmat', resigned: 'menyerah', timeout: 'waktu habis', abandoned: 'ditinggalkan', agreed: 'sepakat remis', repetition: 'pengulangan', stalemate: 'stalemate', insufficient: 'material kurang', '50move': 'aturan 50 langkah', timevsinsufficient: 'waktu vs material kurang' };

export class ChessCom {
  constructor(dir) { this.dir = join(dir, 'archive'); this.games = new Map(); this.mem = new Map(); }
  file(url) { return join(this.dir, createHash('sha1').update(url).digest('hex') + '.json'); }
  /** Data terakhir yang tersimpan, tanpa jaringan. */
  async saved(url) { try { return JSON.parse(await readFile(this.file(url), 'utf8')); } catch { return null; } }
  /** `fresh`: selalu tanya chess.com, dan gagal kalau tidak terjangkau alih-alih diam-diam memakai data lama. */
  async get(url, fresh = false) {
    const hit = this.mem.get(url);
    if (!fresh && hit && Date.now() - hit.at < 60000) return hit.data;
    try {
      const res = await ask(url);
      if (!res.ok) throw new Error(`chess.com membalas ${res.status}`);
      const data = await res.json();
      await writeJson(this.file(url), data);
      this.mem.set(url, { at: Date.now(), data });
      return data;
    } catch (e) {
      const old = fresh ? null : await this.saved(url);
      if (old) return old;
      throw new Error(`Gagal mengambil data chess.com: ${e.message}`);
    }
  }
  /** Ambil ulang rating dan game terbaru. `added` = ID game yang belum ada di simpanan. */
  async refresh() {
    const names = (a) => (a?.archives ?? []).map((u) => u.split('/').slice(-2).join('/'));
    const last = names(await this.saved(`${API}/games/archives`)).at(-1);
    const [arch] = await Promise.all([this.get(`${API}/games/archives`, true), this.get(`${API}/stats`, true)]), months = names(arch);
    // Sejak bulan terakhir yang dikenal, supaya game di akhir bulan lalu tidak terlewat saat bulan berganti.
    const added = [];
    for (const m of months.slice(months.indexOf(last))) {
      const url = `${API}/games/${m}`, known = new Set((await this.saved(url))?.games.map((g) => g.uuid));
      await this.get(url, true);
      added.push(...(await this.month(m)).map((g) => g.id).filter((id) => !known.has(id)));
    }
    return { profile: await this.profile(), added };
  }
  async profile() {
    const [stats, arch] = await Promise.all([this.get(`${API}/stats`), this.get(`${API}/games/archives`)]);
    const pick = (k) => stats[k] && { now: stats[k].last?.rating, best: stats[k].best?.rating, record: stats[k].record };
    return { user: USER, rapid: pick('chess_rapid'), blitz: pick('chess_blitz'), bullet: pick('chess_bullet'),
      months: arch.archives.map((u) => u.split('/').slice(-2).join('/')).reverse() };
  }
  /** Arsip bulan yang sudah lewat tidak berubah lagi, jadi simpanannya dipakai kalau diambil sesudah bulan itu habis.
   *  Diberi jeda sehari karena data chess.com bisa telat. */
  async settled(url, m) {
    const [y, mo] = m.split('/').map(Number), at = await stat(this.file(url)).catch(() => null);
    return at && at.mtimeMs > Date.UTC(y, mo, 2) ? this.saved(url) : null;
  }
  async month(m) {
    if (!/^\d{4}\/\d{2}$/.test(m)) throw Object.assign(new Error('Bulan tidak valid'), { status: 400 });
    const url = `${API}/games/${m}`, { games } = await this.settled(url, m) ?? await this.get(url);
    const list = games.filter((g) => g.rules === 'chess' && g.pgn).map((g) => this.shape(g)).reverse();
    list.forEach((g) => this.games.set(g.id, { ...g, month: m }));
    return list;
  }
  shape(g) {
    const color = g.white.username.toLowerCase() === USER ? 'w' : 'b';
    const me = color === 'w' ? g.white : g.black, foe = color === 'w' ? g.black : g.white;
    const result = me.result === 'win' ? 'win' : DRAWS.includes(me.result) ? 'draw' : 'loss';
    return { id: g.uuid, url: g.url, color, result, reason: REASON[result === 'win' ? foe.result : me.result] ?? '', type: g.time_class, tc: g.time_control,
      end: g.end_time, me: { name: me.username, rating: me.rating }, foe: { name: foe.username, rating: foe.rating },
      opening: decodeURIComponent((g.eco ?? '').split('/').pop()).replace(/-/g, ' ').replace(/\s?\d+\..*$/, ''), pgn: g.pgn };
  }
}
