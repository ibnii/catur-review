import http from 'node:http';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join, extname, normalize, dirname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cpus } from 'node:os';
import { Chess } from 'chess.js';
import { Pool } from './engine.js';
import { ChessCom, USER, publicJson } from './chesscom.js';
import { buildReview, parseGame, winWhite, sanLine } from './classify.js';
import { fallback, recap } from './explain.js';
import { Digests, digest, quiz, summarise } from './digest.js';
import { readJson, writeJson, readSafe, writeSafe } from './store.js';
import { explainMoves, planCoach, mergeCoach, keyPlies, COACH_VERSION } from './coach.js';
import { deepen, DEEP_VERSION } from './deepen.js';
import { Versus } from './versus.js';
import { readPhoto } from './photo.js';
import { TopGames, PHASES } from './top.js';
import { NAME, readTarget } from './links.js';
import { Imports, readPgn } from './pgn.js';
import { sideOf, splitGames } from '../public/js/pgn.js';
import { named, studentOf } from './voice.js';
import { issues } from '../public/js/position.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = process.env.DATA_DIR || join(ROOT, 'data');
const PORT = +(process.env.PORT || 4321);
const NODES = +(process.env.NODES || 350000);
/** COACH=off: penjelasan hanya dari data engine, tanpa memakai kuota Claude. Yang sudah tersimpan tetap tampil. */
const CLAUDE = !/^(off|0|false)$/i.test(process.env.COACH ?? '');
const batch = new Pool(Math.max(1, Math.min(6, cpus().length - 3)), 1, 64);
const live = new Pool(1, 3, 128);
// Pencarian soal menunggu satu jawaban, bukan ratusan: sedikit engine dengan banyak utas menjawab lebih cepat, dan bar evaluasi tidak ikut mengantre.
const hunt = new Pool(2, Math.max(1, Math.floor(Math.min(6, cpus().length - 3) / 2)), 64);
// Lawan main punya proses sendiri: batas Elo adalah setelan engine, dan tidak boleh terbawa ke analisis.
const rival = new Pool(1, 1, 64);
const cc = new ChessCom(DATA);
const imports = new Imports(DATA);
const vs = new Versus(DATA, USER, (moves, elo) => rival.play(moves, { elo, movetime: 700 }));

const ID = /^[0-9a-f-]{36}$/i;
const path = (kind, id) => join(DATA, kind, `${id}.json`);
class Http extends Error { constructor(s, m, c) { super(m); this.status = s; this.code = c; } }

async function findGame(id) {
  if (!ID.test(id)) throw new Http(400, 'ID game tidak valid');
  if (cc.games.has(id)) return cc.games.get(id);
  const saved = await readJson(path('analysis', id));
  if (saved) return saved.game;
  const kept = await imports.find(id);
  if (kept) return kept.game;
  try { return await vs.game(id); } catch (e) { if (e.status !== 404) throw e; }
  for (const m of (await cc.profile()).months) { await cc.month(m); if (cc.games.has(id)) return cc.games.get(id); }
  return cc.lookup(id);
}
/** Isian kotak di halaman Game. Pemainnya dipastikan ada dulu, supaya salah ketik ketahuan sebelum halamannya berpindah. */
async function openTarget(text) {
  const t = readTarget(text);
  if (t.kind === 'game') return { kind: 'game', id: (await cc.lookup(t.id, t.type)).id };
  const own = t.user === USER;
  if (!own) await cc.guest(t.user);
  return { ...t, own };
}
/** PGN chess.com dari game user sendiri: pakai game aslinya, supaya tidak terhitung dua kali di Pola. */
async function original({ headers }) {
  const link = [headers.Link, headers.Site].find((s) => /chess\.com\/.*\d/i.test(s ?? ''));
  if (!link || sideOf(headers, USER) === 'lain') return null;
  try { const t = readTarget(link), g = t.kind === 'game' && await cc.lookup(t.id, t.type); return g && !g.src ? g.id : null; } catch { return null; }
}
/** Mengimpor ulang dengan sisi lain memindahkan game itu ke sisi baru; hitungan Stockfish-nya dipakai lagi. */
async function importPgn(text, side) {
  const game = readPgn(text, side, USER), { id } = game, [one] = splitGames(text), own = await original(one);
  if (own) return { id: own };
  const same = (g) => g.src === game.src && g.color === game.color, old = await imports.find(id), saved = await readJson(path('analysis', id));
  if (old && same(old.game) && (!saved || same(saved.game))) return { id };
  if (running.has(id) || [...coaching.keys()].some((k) => k.startsWith(`${id}|`))) throw new Http(409, 'Game ini sedang dianalisis. Tunggu sampai selesai, lalu ganti sisinya.');
  await imports.save(game);
  if (saved) {
    // Penjelasan lama ditulis untuk sisi yang lain, dan momen pentingnya bisa berbeda.
    await rm(path('coach', id), { force: true });
    await writeJson(path('analysis', id), { game, nodes: saved.nodes, evals: saved.evals });
  }
  memo.delete(id);
  return { id };
}
const playerIn = (name) => { if (!NAME.test(name ?? '')) throw new Http(400, 'Username tidak valid'); return name.toLowerCase(); };

// Review disusun ulang dari evaluasi mentah, jadi aturan label bisa diubah tanpa menghitung ulang.
const memo = new Map();
async function loadReview(id) {
  if (memo.has(id)) return memo.get(id);
  const saved = await readJson(path('analysis', id));
  if (!saved) return null;
  const out = { game: saved.game, review: buildReview(saved.game.pgn, saved.evals, saved.game.tc), deep: saved.deep === DEEP_VERSION };
  memo.set(id, out);
  return out;
}
const settingsFile = join(DATA, 'settings.json');
/** `auto`: Claude menjelaskan sendiri saat game dibuka. Kalau mati, Claude hanya menjawab yang diminta user. */
const settings = async () => ({ claude: CLAUDE, auto: CLAUDE && (await readSafe(settingsFile, {})).auto !== false });
async function saveSettings({ auto }) {
  if (typeof auto !== 'boolean') throw new Http(400, 'Setelan tidak valid');
  if (!CLAUDE) throw new Http(409, 'Claude sedang dimatikan (COACH=off).');
  await writeSafe(settingsFile, { auto });
  return settings();
}
const loadCoach = (id) => readJson(path('coach', id), { summary: null, moves: {} });
// Teks tanpa AI dihitung sekali per langkah selama review-nya masih di memori.
const plain = new WeakMap();
function engineText(row, student) {
  if (!plain.has(row)) plain.set(row, { ...fallback(row, student && row.color === student), by: 'engine' });
  return plain.get(row);
}
function textFor(row, coach, game) {
  const t = coach.moves[row.ply] ?? engineText(row, studentOf(game));
  return { ...t, text: named(t.text, game), lesson: named(t.lesson, game) };
}
async function payload(id) {
  const r = await loadReview(id);
  // Analisis lama dilengkapi dulu lewat halaman analisis, supaya label dan penjelasan memakai hitungan yang sama.
  if (!r?.deep) return null;
  const coach = await loadCoach(id), { game, review } = r;
  const rows = review.rows.map((row) => ({ ...row, coach: textFor(row, coach, game) }));
  const { pgn, ...g } = game;
  return { game: g, review: { ...review, rows }, summary: named(coach.summary, game), brief: named(recap(review, game), game), keys: keyPlies(review.rows, studentOf(game)), coached: !CLAUDE || coach.v === COACH_VERSION, ...await settings() };
}

const running = new Map();
function analyse(id) {
  if (running.has(id)) return running.get(id);
  const job = { listeners: new Set(), events: [] };
  const emit = (e) => { job.events.push(e); job.listeners.forEach((l) => l(e)); };
  job.promise = (async () => {
    const saved = await readJson(path('analysis', id)), game = saved?.game ?? await findGame(id), nodes = saved?.nodes ?? NODES;
    const { fens, moves } = parseGame(game.pgn), evals = saved?.evals ?? [];
    // Langkahnya ikut dikirim supaya game bisa diputar ulang di layar tunggu.
    const pos = (i) => { const { cp, mate, winner } = evals[i].lines[0]; emit({ type: 'pos', i, win: winWhite(evals[i].lines[0]), eval: { cp, mate, winner } }); };
    emit({ type: 'start', total: fens.length, game: { src: game.src, color: game.color, me: game.me, foe: game.foe },
      moves: moves.map((m) => ({ from: m.from, to: m.to, san: m.san, captured: m.captured ?? null, fen: m.after })) });
    if (saved) evals.forEach((_, i) => pos(i));
    else {
      await Promise.all(fens.map(async (fen, i) => {
        evals[i] = await batch.analyse(fen, { nodes, multipv: 2 });
        pos(i);
      }));
      await writeJson(path('analysis', id), { game, nodes, evals });
      memo.delete(id);
    }
    const deep = await deepen(game, evals, (fen, o) => batch.analyse(fen, o), { nodes: NODES * 4, from: saved?.deep ?? 0, step: (n, total, i) => emit({ type: 'deep', n, total, i }) });
    await writeJson(path('analysis', id), { game, nodes, evals: deep, deep: DEEP_VERSION });
    memo.delete(id);
  })().finally(() => running.delete(id));
  running.set(id, job);
  return job;
}

const coaching = new Map();
/** Permintaan yang sama (halaman dibuka dua kali, tombol ditekan ulang) menumpang proses yang sedang jalan. */
function coach(id, plies, retry) {
  const k = `${id}|${plies ?? ''}`;
  if (!coaching.has(k)) coaching.set(k, coachNow(id, plies, retry).finally(() => coaching.delete(k)));
  return coaching.get(k);
}
async function coachNow(id, plies, retry) {
  const r = await loadReview(id);
  if (!r) throw new Http(409, 'Game belum dianalisis');
  const { review, game } = r, student = studentOf(game);
  // Catatan internal (klaim salah, alasan penolakan) tidak ikut dikirim. Yang ditolak dikirim sebagai teks dari fakta engine.
  const reply = (c) => ({ summary: named(c.summary, game), coached: c.v === COACH_VERSION,
    moves: Object.fromEntries(Object.keys({ ...c.rejected, ...c.moves }).filter((p) => review.rows[p - 1]).map((p) => [p, textFor(review.rows[p - 1], c, game)])) });
  if (!CLAUDE && plies) throw new Http(409, 'Claude sedang dimatikan (COACH=off).');
  const store = await loadCoach(id), plan = CLAUDE && planCoach(store, review.rows, student, { plies, retry });
  if (!plan) return reply(store);
  const res = await explainMoves(review, student, plan.plies, { win: 'menang', loss: 'kalah', draw: 'remis' }[game.result] ?? '(hasil tidak tercatat)', plan);
  if (res.error && !res.error.code) console.error(res.error);
  const got = res.done || res.summary || Object.keys({ ...res.moves, ...res.rejected }).length > 0;
  const now = mergeCoach(await loadCoach(id), res, plan);
  if (got || res.spent) await writeJson(path('coach', id), now);
  // Tidak ada hasil sama sekali: sampaikan sebabnya ke halaman.
  if (!got && res.error) throw res.error;
  return reply(now);
}

/** Dibaca langsung dari berkas, bukan dari review di memori: penandanya mengikuti berkas itu. */
const digests = new Digests(DATA, async (id) => {
  const saved = await readJson(path('analysis', id));
  try { return saved && digest({ game: saved.game, review: buildReview(saved.game.pgn, saved.evals, saved.game.tc) }); } catch (e) { console.error(`Analisis ${id} tidak terbaca:`, e.message); return null; }
});
// Pola menggambarkan game user melawan orang, dari chess.com atau PGN; game lawan Stockfish dan game orang lain tidak ikut dihitung.
const insights = async () => summarise((await digests.all()).filter((g) => !g.src || g.src === 'pgn'));

const progressFile = join(DATA, 'progress.json'), topProgress = join(DATA, 'progress-top.json');
const DAY = 86400000, STEPS = [1, 3, 7, 21];
/** `puzzles` hanya soal yang belum pernah dicoba. Yang pernah dicoba dan sudah boleh diulang ada di `again`, supaya soal lama tidak muncul tanpa diminta. */
function schedule(list, prog) {
  const now = Date.now(), done = Object.values(prog);
  return { puzzles: list.filter((p) => !prog[p.id]), again: list.filter((p) => prog[p.id]?.due <= now), solved: done.filter((p) => p.level > 0).length, waiting: done.filter((p) => p.due > now).length };
}
async function puzzles() {
  const out = [];
  for (const { id, src, wrong } of await digests.all()) {
    if (src === 'lain') continue;
    const told = (await readJson(path('coach', id), { moves: {} })).moves;
    for (const { ply, drill, ...p } of wrong) if (drill) out.push({ ...p, ...(told[ply] && { why: told[ply].text, tip: told[ply].lesson, by: told[ply].by }) });
  }
  return schedule(out.sort((a, b) => b.loss - a.loss), await readSafe(progressFile, {}));
}
/** Soal baru dari game sendiri: analisis satu game terbaru yang belum pernah dianalisis. Permintaan bersamaan menumpang. */
let mining = null;
const broken = new Set();
const mine = () => (mining ??= mineGame().finally(() => { mining = null; }));
async function mineGame() {
  const known = new Set((await readdir(join(DATA, 'analysis')).catch(() => [])).map((f) => f.replace(/\.json$/, '')));
  for (const month of (await cc.profile()).months) for (const { id } of await cc.month(month)) {
    if (known.has(id) || broken.has(id)) continue;
    // Game yang catatannya rusak dilewati; galat lain (misalnya Stockfish mati) disampaikan.
    try { await analyse(id).promise; } catch (e) { if (!/PGN|Invalid move/i.test(e.message)) throw e; broken.add(id); continue; }
    return (await puzzles()).puzzles.filter((p) => p.id.startsWith(`${id}:`));
  }
  throw new Http(404, 'Semua game-mu sudah dianalisis. Main lagi di Chess.com, lalu kembali ke sini.', 'habis');
}
/** Partai pemain top punya simpanan dan progres sendiri, supaya tidak tercampur dengan game user. */
const top = new TopGames(DATA, { fetchJson: publicJson, analyse: (fen, o) => hunt.analyse(fen, o), nodes: NODES,
  make: ({ pgn, id, ...game }, r) => ({ ...quiz(id, r, engineText(r, r.color)), game }) });
async function topPuzzles(phase) {
  top.warm();
  const list = await top.list(phase), ids = new Set(list.map((p) => p.id)), prog = await readSafe(topProgress, {});
  return schedule(list, Object.fromEntries(Object.entries(prog).filter(([id]) => ids.has(id))));
}
async function drills() {
  const brief = ({ puzzles, again, solved, waiting }) => ({ ready: puzzles.length, again: again.length, solved, waiting });
  return Object.fromEntries([['saya', brief(await puzzles())], ...await Promise.all(PHASES.map(async (k) => [k, brief(await topPuzzles(k))]))]);
}
const phaseIn = (k) => { if (!PHASES.includes(k)) throw new Http(400, 'Materi tidak dikenal'); return k; };
let progLock = Promise.resolve();
async function saveProgress(id, ok) {
  const progressAt = await top.has(id) ? topProgress : progressFile;
  return (progLock = progLock.catch(() => {}).then(async () => {
    const prog = await readSafe(progressAt, {});
    const p = prog[id] ?? { level: 0, tries: 0 };
    p.tries++; p.level = ok ? Math.min(p.level + 1, STEPS.length) : 0; p.due = ok ? Date.now() + STEPS[p.level - 1] * DAY : 0;
    prog[id] = p;
    await writeSafe(progressAt, prog);
    return p;
  }));
}

// Cache kecil untuk papan interaktif, supaya percobaan ulang di posisi yang sama terasa instan.
const seen = new Map();
async function quick(fen, multipv, { nodes = 600000, movetime = 900 } = {}) {
  const k = `${multipv}|${fen}`;
  if (!seen.has(k)) {
    if (seen.size > 500) seen.delete(seen.keys().next().value);
    const p = live.analyse(fen, { nodes, multipv, movetime });
    seen.set(k, p); p.catch(() => seen.delete(k));
  }
  return seen.get(k);
}
function play(fen, move) {
  try { return new Chess(fen).move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] }); } catch { throw new Http(400, 'Langkah tidak legal'); }
}
function judge(before, after, color, isBest) {
  const side = (p) => (color === 'w' ? p : 1 - p);
  const loss = isBest || after.over === 'mate' ? 0 : Math.max(0, side(winWhite(before.lines[0])) - side(winWhite(after.lines[0])));
  return { loss, label: loss <= 0.0001 || isBest ? 'best' : loss <= 0.02 ? 'excellent' : loss <= 0.05 ? 'good' : loss <= 0.1 ? 'inaccuracy' : loss <= 0.2 ? 'mistake' : 'blunder' };
}
/** Menilai langkah bebas user: dipakai variasi, "coba lagi", dan latihan. */
async function check(fen, move) {
  const m = play(fen, move);
  const before = await quick(fen, 1);
  const after = await quick(m.after, 1);
  const pv = before.lines[0].pv, { loss, label } = judge(before, after, m.color, pv[0] === move);
  return { san: m.san, fen: m.after, label, loss, win: winWhite(after.lines[0]), eval: after.lines[0], best: { uci: pv[0], san: sanLine(fen, pv, 6) }, reply: { uci: after.lines[0].pv[0], san: sanLine(m.after, after.lines[0].pv, 6) } };
}
/** FEN dari luar diperiksa dan dirapikan dulu: Stockfish bisa mati kalau diberi posisi mustahil. */
function legalFen(fen) {
  let g;
  try { g = new Chess(fen); } catch { throw new Http(400, 'Posisi tidak valid'); }
  const why = issues(Chess, g.fen().split(' ')[0], g.turn());
  if (why.length) throw new Http(400, why[0]);
  return g.fen();
}
const LOOK = { nodes: 5e6, movetime: 1800 };
/** Posisi bebas (dari foto): tiga langkah terbaik. Dengan `move`, yang dianalisis posisi sesudah langkah itu. */
async function position(raw, move) {
  let fen = legalFen(raw), played = null;
  if (move) {
    const m = play(fen, move), before = await quick(fen, 3, LOOK), after = await quick(m.after, 3, LOOK);
    played = { san: m.san, from: m.from, to: m.to, captured: m.captured ?? null, ...judge(before, after, m.color, before.lines[0].pv[0] === move) };
    fen = m.after;
  }
  const r = await quick(fen, 3, LOOK), score = ({ cp, mate, winner }) => ({ cp, mate, winner });
  // Pilihan kedua dan ketiga bisa berasal dari kedalaman berbeda, jadi diurutkan lagi untuk pihak yang jalan.
  const sign = fen.split(' ')[1] === 'w' ? 1 : -1, [first, ...rest] = r.lines;
  return { fen, over: r.over ?? null, depth: r.depth, win: winWhite(first), eval: score(first), move: played,
    lines: [first, ...rest.sort((x, y) => sign * (winWhite(y) - winWhite(x)))].filter((l) => l.pv.length).map((l) => ({ uci: l.pv[0], pv: l.pv, san: sanLine(fen, l.pv, 8), win: winWhite(l), eval: score(l) })) };
}
/** Satu angka untuk bar saat varian diputar. Memakai kumpulan engine besar, dan didahulukan dari analisis game yang sedang berjalan. */
async function evaluate(raw) {
  const { pv, ...score } = (await batch.analyse(legalFen(raw), { nodes: 150000, multipv: 1, first: true })).lines[0];
  return { win: winWhite(score), eval: score };
}
async function photo(type, data) {
  if (!/^image\/(jpeg|png|webp)$/.test(type)) throw new Http(415, 'Pakai gambar JPG, PNG, atau WebP');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Http(400, 'Gambar tidak valid');
  try { return await readPhoto({ type, data }); } catch (e) { throw ['noboard', 'partial', 'bad'].includes(e.code) ? new Http(422, e.message, e.code) : e; }
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.map': 'application/json' };
const MOUNT = { '/vendor/chessground/': 'node_modules/@lichess-org/chessground/', '/vendor/chess.js/': 'node_modules/chess.js/dist/esm/' };
async function serveFile(url, res) {
  let base = 'public', rel = url === '/' ? 'index.html' : url.slice(1);
  for (const k in MOUNT) if (url.startsWith(k)) { base = MOUNT[k]; rel = url.slice(k.length); }
  const dir = join(ROOT, base), file = normalize(join(dir, rel));
  if (!file.startsWith(normalize(dir + sep))) throw new Http(403, 'Ditolak');
  const body = await readFile(file).catch(() => { throw new Http(404, 'Tidak ditemukan'); });
  res.writeHead(200, { 'Content-Type': (TYPES[extname(file)] ?? 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': 'no-cache' }).end(body);
}
async function body(req, max) {
  if (!/^application\/json/.test(req.headers['content-type'] ?? '')) throw new Http(415, 'Harus JSON');
  let s = '';
  for await (const c of req) { s += c; if (s.length > max) throw new Http(413, 'Terlalu besar'); }
  try { return JSON.parse(s); } catch { throw new Http(400, 'JSON tidak valid'); }
}

const server = http.createServer(async (req, res) => {
  const send = (v, s = 200) => res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify(v));
  try {
    // Hanya terima akses dari localhost (menangkal DNS rebinding dari situs lain).
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) throw new Http(403, 'Hanya localhost');
    const u = new URL(req.url, 'http://localhost'), p = decodeURIComponent(u.pathname);
    const [, , kind, id] = p.split('/');
    if (!p.startsWith('/api/')) return await serveFile(p, res);
    if (req.method === 'GET') {
      if (kind === 'profile') return send(await cc.profile());
      if (kind === 'player') return send(await cc.profile(playerIn(id)));
      if (kind === 'games') {
        const acc = new Map((await digests.all()).map((d) => [d.id, d])), user = u.searchParams.get('user');
        return send((await cc.month(u.searchParams.get('month') ?? '', user ? playerIn(user) : USER)).map(({ pgn, ...g }) => ({ ...g, moves: Math.ceil((pgn.match(/\[%clk/g) ?? []).length / 2), ...(acc.get(g.id)?.sides[g.color] ?? { accuracy: null, counts: null }) })));
      }
      if (kind === 'review') { if (!ID.test(id)) throw new Http(400, 'ID tidak valid'); return send(await payload(id)); }
      if (kind === 'vs') {
        if (id) { if (!ID.test(id)) throw new Http(400, 'ID tidak valid'); return send(await vs.get(id)); }
        const acc = new Map((await digests.all()).map((d) => [d.id, d]));
        return send((await vs.list()).map((g) => ({ ...g, accuracy: acc.get(g.id)?.accuracy ?? null })));
      }
      if (kind === 'pgn') {
        const acc = new Map((await digests.all()).map((d) => [d.id, d]));
        return send((await imports.list()).map((g) => ({ ...g, accuracy: acc.get(g.id)?.accuracy ?? null })));
      }
      if (kind === 'insights') return send(await insights());
      if (kind === 'puzzles') return send(id ? await topPuzzles(phaseIn(id)) : await puzzles());
      if (kind === 'drills') return send(await drills());
      if (kind === 'settings') return send(await settings());
      if (kind === 'analyze') {
        if (!ID.test(id)) throw new Http(400, 'ID tidak valid');
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
        const write = (e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
        if ((await loadReview(id))?.deep) { write({ type: 'done' }); return res.end(); }
        const job = analyse(id);
        job.events.forEach(write); job.listeners.add(write);
        req.on('close', () => job.listeners.delete(write));
        try { await job.promise; write({ type: 'done' }); } catch (e) { write({ type: 'fail', message: e.message }); }
        return res.end();
      }
    }
    if (req.method === 'POST') {
      const b = await body(req, kind === 'photo' ? 12e6 : kind === 'pgn' ? 1e6 : 1e5);
      if (kind === 'refresh') return send(await cc.refresh());
      if (kind === 'open') return send(await openTarget(b.text));
      if (kind === 'pgn') return send(await importPgn(String(b.text ?? ''), b.side));
      if (kind === 'settings') return send(await saveSettings(b));
      if (kind === 'check') return send(await check(String(b.fen), String(b.move)));
      if (kind === 'position') return send(await position(String(b.fen), b.move ? String(b.move) : null));
      if (kind === 'eval') return send(await evaluate(String(b.fen)));
      if (kind === 'vs') {
        if (!id) return send(await vs.create(b.elo, b.color));
        if (!ID.test(id)) throw new Http(400, 'ID tidak valid');
        return send(await vs.act(id, String(b.act), String(b.move ?? '')));
      }
      if (kind === 'photo') return send(await photo(String(b.type), String(b.data)));
      if (kind === 'coach') { if (!ID.test(id)) throw new Http(400, 'ID tidak valid'); return send(await coach(id, Array.isArray(b.plies) ? b.plies.map(Number).filter(Number.isInteger).slice(0, 14) : null, b.retry === true)); }
      if (kind === 'drill') return send({ puzzles: b.phase === 'saya' ? await mine() : await top.find(phaseIn(String(b.phase))) });
      if (kind === 'progress') { if (!/^[0-9a-f-]{36}:\d+$/i.test(b.id)) throw new Http(400, 'ID tidak valid'); return send(await saveProgress(b.id, !!b.ok)); }
    }
    throw new Http(404, 'Tidak ditemukan');
  } catch (e) {
    if (res.headersSent) return res.end();
    if (!e.status && !e.code) console.error(e);
    send({ error: e.message, code: e.code ?? null }, e.status ?? 502);
  }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} sedang dipakai. Jalankan: PORT=4322 npm start` : e); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => console.log(`Catur Review siap di http://localhost:${PORT}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { batch.close(); live.close(); rival.close(); hunt.close(); process.exit(0); });
