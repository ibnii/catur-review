import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeJson } from './store.js';

export const USER = (process.env.CHESS_USER || 'ibniandarta').toLowerCase();
const PUB = `${process.env.CHESS_API || 'https://api.chess.com'}/pub`, API = `${PUB}/player/${encodeURIComponent(USER)}`;
/** Situsnya sendiri, hanya untuk mengenali link game. Alamat ini tidak resmi, jadi bisa berubah sewaktu-waktu. */
const SITE = process.env.CHESS_SITE || process.env.CHESS_API || 'https://www.chess.com';
const fail = (status, message) => Object.assign(new Error(message), { status });
const ask = (url) => fetch(url, { headers: { 'User-Agent': 'chess-review-local' }, signal: AbortSignal.timeout(15000) });
/** Data publik pemain lain: tidak disimpan ke disk karena arsipnya besar. */
export async function publicJson(path) {
  try {
    const res = await ask(`${PUB}/${path}`);
    if (!res.ok) throw Object.assign(new Error(`chess.com membalas ${res.status}`), { remote: res.status });
    return await res.json();
  } catch (e) { throw Object.assign(new Error(`Gagal mengambil data chess.com: ${e.message}`), { remote: e.remote }); }
}
const isMe = (p) => p.username.toLowerCase() === USER;
const monthOf = (sec) => { const d = new Date(sec * 1000); return `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const DRAWS = ['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'];
const REASON = { checkmated: 'skakmat', resigned: 'menyerah', timeout: 'waktu habis', abandoned: 'ditinggalkan', agreed: 'sepakat remis', repetition: 'pengulangan', stalemate: 'stalemate', insufficient: 'material kurang', '50move': 'aturan 50 langkah', timevsinsufficient: 'waktu vs material kurang' };

export class ChessCom {
  constructor(dir) { this.dir = join(dir, 'archive'); this.games = new Map(); this.mem = new Map(); this.guests = new Map(); }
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
  /** Data pemain lain: hanya di memori dan hanya beberapa yang terakhir, karena arsipnya bisa sangat besar. */
  async guest(user, rest = '') {
    const path = `player/${encodeURIComponent(user)}${rest}`, hit = this.guests.get(path);
    if (hit && Date.now() - hit.at < 60000) return hit.data;
    let data;
    try { data = await publicJson(path); } catch (e) { throw e.remote === 404 ? fail(404, `Pemain "${user}" tidak ditemukan di chess.com.`) : e; }
    this.guests.delete(path); this.guests.set(path, { at: Date.now(), data });
    if (this.guests.size > 12) this.guests.delete(this.guests.keys().next().value);
    return data;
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
  async profile(user = USER) {
    const own = user === USER;
    const [stats, arch, who] = await Promise.all(own ? [this.get(`${API}/stats`), this.get(`${API}/games/archives`)] : [this.guest(user, '/stats'), this.guest(user, '/games/archives'), this.guest(user)]);
    const pick = (k) => stats[k] && { now: stats[k].last?.rating, best: stats[k].best?.rating, record: stats[k].record };
    // Huruf besar-kecil username yang benar hanya ada di alamat profilnya.
    return { user: own ? USER : who.url?.split('/').pop() || user, rapid: pick('chess_rapid'), blitz: pick('chess_blitz'), bullet: pick('chess_bullet'),
      months: arch.archives.map((u) => u.split('/').slice(-2).join('/')).reverse() };
  }
  /** Arsip bulan yang sudah lewat tidak berubah lagi, jadi simpanannya dipakai kalau diambil sesudah bulan itu habis.
   *  Diberi jeda sehari karena data chess.com bisa telat. */
  async settled(url, m) {
    const [y, mo] = m.split('/').map(Number), at = await stat(this.file(url)).catch(() => null);
    return at && at.mtimeMs > Date.UTC(y, mo, 2) ? this.saved(url) : null;
  }
  /** Game standar satu bulan, terbaru dulu, dari sudut pandang `user`. */
  async month(m, user = USER) {
    if (!/^\d{4}\/\d{2}$/.test(m)) throw fail(400, 'Bulan tidak valid');
    const url = `${API}/games/${m}`, { games } = user === USER ? await this.settled(url, m) ?? await this.get(url) : await this.guest(user, `/games/${m}`);
    const list = games.filter((g) => g.rules === 'chess' && g.pgn).reverse();
    list.forEach((g) => this.games.set(g.uuid, this.record(g)));
    return list.map((g) => this.shape(g, user));
  }
  /** Bentuk yang disimpan dan direview. Game orang lain tidak punya "kamu": `me` adalah Putih, dan `color` hanya menentukan arah papan. */
  record(g) { return isMe(g.white) || isMe(g.black) ? this.shape(g) : { src: 'lain', ...this.shape(g, g.white.username.toLowerCase()) }; }
  /** Cari game dari nomor di link, atau dari UUID. Situsnya hanya ditanya siapa pemainnya dan kapan selesainya; isi gamenya tetap dari arsip publik. */
  async lookup(id, type = null) {
    let info = null;
    for (const t of type ? [type] : ['live', 'daily']) {
      const res = await ask(`${SITE}/callback/${t}/game/${encodeURIComponent(id)}`).catch((e) => ({ status: e.message }));
      if (res.status === 404) continue;
      info = res.ok ? (await res.json().catch(() => null))?.game : null;
      if (!info?.uuid || !info.pgnHeaders) throw fail(502, `Link game sedang tidak bisa dibaca (${typeof res.status === 'number' ? `chess.com membalas ${res.status}` : res.status}). Coba lagi, atau cari gamenya lewat username pemainnya.`);
      break;
    }
    if (!info) throw fail(404, 'Game tidak ditemukan di chess.com. Cek lagi linknya.');
    if (!info.isFinished) throw fail(409, 'Game ini belum selesai. Coba lagi setelah gamenya berakhir.');
    if (info.type !== 'chess') throw fail(422, `Ini game ${info.typeName ?? 'varian'}. Yang bisa dianalisis hanya catur standar.`);
    const names = [info.pgnHeaders.White, info.pgnHeaders.Black].map((n) => String(n).toLowerCase());
    // Batas bulan arsip belum tentu tepat tengah malam UTC.
    const months = [...new Set([0, -43200, 43200].map((gap) => monthOf(info.endTime + gap)))];
    let error = null;
    for (const m of months) for (const user of names.includes(USER) ? [USER] : names) {
      try { await this.month(m, user); } catch (e) { error = e; continue; }
      if (this.games.has(info.uuid)) return this.games.get(info.uuid);
    }
    if (error && error.status !== 404) throw error;
    throw fail(409, 'Game ini belum masuk arsip chess.com. Kalau baru selesai, coba lagi beberapa menit lagi.');
  }
  shape(g, user = USER) {
    const color = g.white.username.toLowerCase() === user ? 'w' : 'b';
    const me = color === 'w' ? g.white : g.black, foe = color === 'w' ? g.black : g.white;
    const result = me.result === 'win' ? 'win' : DRAWS.includes(me.result) ? 'draw' : 'loss';
    return { id: g.uuid, url: g.url, color, result, reason: REASON[result === 'win' ? foe.result : me.result] ?? '', type: g.time_class, tc: g.time_control,
      end: g.end_time, me: { name: me.username, rating: me.rating }, foe: { name: foe.username, rating: foe.rating },
      opening: decodeURIComponent((g.eco ?? '').split('/').pop()).replace(/-/g, ' ').replace(/\s?\d+\..*$/, ''), pgn: g.pgn };
  }
}
