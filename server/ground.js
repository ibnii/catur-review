// Fakta posisi yang dihitung program (bukan tebakan AI) + pemeriksa klaim di teks penjelasan.
import { Chess } from 'chess.js';
import { VALUE, materialSwing, see, winWhite } from './classify.js';
import { neutral } from './voice.js';

export const NAME = { p: 'pion', n: 'kuda', b: 'gajah', r: 'benteng', q: 'menteri', k: 'raja' };
const FILES = [...'abcdefgh'], RANKS = [...'12345678'];
const other = (c) => (c === 'w' ? 'b' : 'w');
const pieces = (g) => g.board().flat().filter(Boolean);
const label = (p) => `${NAME[p.type]} ${p.square}`;
const move = (g, u) => { try { return g.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return null; } };
const material = (g, c) => pieces(g).reduce((s, p) => s + (p.color === c ? 1 : -1) * VALUE[p.type], 0);

/** Arti evaluasi dalam kata, dari sudut pandang satu pihak (p = peluang menang 0..1). */
export function verdict(p) {
  return p >= 0.88 ? 'menang' : p >= 0.68 ? 'jelas unggul' : p >= 0.56 ? 'sedikit unggul' : p > 0.44 ? 'seimbang' : p > 0.32 ? 'sedikit tertinggal' : p > 0.12 ? 'jelas tertinggal' : 'kalah';
}

/** Buah yang kalau pindah membuka serangan ke raja (mutlak) atau ke menteri di belakangnya (boleh pindah, tapi ada harganya). */
export function pinned(g) {
  const out = [];
  for (const p of pieces(g)) {
    if (p.type === 'k') continue;
    const foe = other(p.color), t = new Chess(g.fen()); t.remove(p.square);
    for (const v of pieces(g)) {
      if (v.color !== p.color || !'kq'.includes(v.type) || v.square === p.square) continue;
      const was = g.attackers(v.square, foe), by = t.attackers(v.square, foe).find((s) => !was.includes(s));
      if (by && (v.type === 'k' || VALUE[g.get(by).type] < VALUE.q)) out.push({ ...p, by, behind: v });
    }
  }
  return out;
}
export function passedPawns(g) {
  const all = pieces(g).filter((p) => p.type === 'p');
  return all.filter((p) => !all.some((q) => q.color !== p.color && Math.abs(q.square.charCodeAt(0) - p.square.charCodeAt(0)) <= 1 && (p.color === 'w' ? q.square[1] > p.square[1] : q.square[1] < p.square[1])));
}

/** Sasaran yang diserang buah di `sq`: raja, perwira, dan pion tak terjaga. */
function targets(g, sq) {
  const me = g.get(sq), foe = other(me.color);
  return pieces(g).filter((t) => t.color === foe && g.attackers(t.square, me.color).includes(sq))
    .map((t) => ({ ...t, guarded: g.attackers(t.square, foe).length > 0 })).filter((t) => t.type !== 'p' || !t.guarded);
}

/** Putar ulang varian dan catat apa yang benar-benar terjadi di tiap langkah. `from` = posisi acuan hitungan material. */
export function replay(fen, pv, student, max = 8, from = fen) {
  const g = new Chess(fen), start = material(new Chess(from), student), out = [];
  for (const u of pv.slice(0, max)) {
    const options = g.moves().length, m = move(g, u);
    if (!m) break;
    const replies = g.moves({ verbose: true });
    out.push({
      san: m.san, color: m.color, piece: m.piece, from: m.from, to: m.to, captured: m.captured, options, before: m.before, after: m.after,
      hits: targets(g, m.to), takers: replies.filter((x) => x.to === m.to && x.captured).map((x) => ({ type: x.piece, square: x.from })),
      guards: g.attackers(m.to, m.color).length, trade: see(new Chess(m.after), m.to), check: g.inCheck(), replies: g.inCheck() ? replies.map((x) => x.san) : null, mate: g.isCheckmate(), net: material(g, student) - start,
    });
  }
  return out;
}
const say = (s, i, student) => `${i + 1}. ${s.san} (${s.color === student ? 'murid' : 'lawan'}): ${NAME[s.piece]} ${s.from}→${s.to}`
  + (s.captured ? ` memakan ${NAME[s.captured]}` : '') + (s.options === 1 ? '; satu-satunya langkah legal' : '')
  + (s.mate ? '; SKAKMAT' : s.check ? `; skak, jawaban legal: ${s.replies.join(', ')}` : '')
  + (s.hits.length ? `; menyerang ${s.hits.map((t) => label(t) + (t.guarded || t.type === 'k' ? '' : ' (tak terjaga)')).join(', ')}` : '')
  + (s.takers.length ? `; bisa dimakan oleh ${s.takers.map(label).join(', ')}, ${s.guards ? `tapi petaknya dijaga ${s.guards} buah` : 'dan petaknya tidak dijaga'} (${s.trade > 0 ? `pemakan untung ${s.trade}` : 'memakannya tidak untung'})` : '')
  + `; material murid ${s.net > 0 ? '+' : ''}${s.net}`;

const owned = (p, student) => `${label(p)} ${p.color === student ? 'murid' : 'lawan'}`;

/** Pola taktik yang tercipta karena satu langkah: tusukan, paku, sasaran ganda, dan serangan terbuka. */
export function patterns(fen, u, student) {
  const a = new Chess(fen), b = new Chess(fen), m = move(b, u), out = [];
  if (!m || b.isCheckmate()) return out;
  const me = m.color, foe = other(me), foes = pieces(b).filter((p) => p.color === foe), who = (p) => owned(p, student);
  const cost = VALUE[b.get(m.to).type], safe = see(new Chess(m.after), m.to) <= 0;
  // Sasaran yang benar-benar rugi kalau dimakan: raja, buah yang lebih mahal dari penyerangnya, atau yang tidak dijaga.
  const worth = (g, t, by) => t.type === 'k' || VALUE[t.type] > by || !g.attackers(t.square, foe).length;
  const hit = foes.filter((t) => b.attackers(t.square, me).includes(m.to));
  if (safe && 'brq'.includes(b.get(m.to).type)) for (const front of hit) {
    const x = new Chess(m.after); x.remove(front.square);
    const back = foes.find((v) => v.square !== front.square && !hit.includes(v) && x.attackers(v.square, me).includes(m.to));
    if (!back || back.type === 'p') continue;
    if (back.type === 'k') out.push(`${m.san} memaku ${who(front)} ke ${who(back)}`);
    else if (front.type !== 'k' && VALUE[front.type] < VALUE[back.type]) { if (VALUE[back.type] > cost) out.push(`${m.san} memaku ${who(front)} ke ${who(back)} (masih boleh pindah, tapi ${label(back)} jadi kena)`); }
    else if (front.type !== 'p' && worth(b, front, cost) && worth(x, back, cost)) out.push(`${m.san} menusuk ${who(front)}: di belakangnya, segaris, ada ${who(back)}`);
  }
  const prey = hit.filter((t) => t.type !== 'p' && worth(b, t, cost));
  if (safe && prey.length > 1) out.push(`${m.san} menyerang ${prey.length === 2 ? 'dua' : prey.length} sasaran sekaligus: ${prey.map(who).join(', ')}`);
  for (const t of foes) for (const s of t.type === 'p' ? [] : b.attackers(t.square, me)) {
    if (s === m.to || a.attackers(t.square, me).includes(s) || !worth(b, t, VALUE[b.get(s).type])) continue;
    out.push(`${m.san} membuka serangan ${who({ ...b.get(s), square: s })} ke ${who(t)}`);
  }
  return out;
}

/** Ancaman nyata yang sudah ada sebelum langkah: kalau pelaku diam, lawannya menang material atau skakmat. */
export function threat(r) {
  const t = r.threat;
  if (!t?.pv?.length) return null;
  const foe = other(r.color), mate = t.mate && (t.mate > 0) === (foe === 'w') ? Math.abs(t.mate) : null, net = materialSwing(t.fen, t.pv, foe).net;
  const idle = r.color === 'w' ? winWhite(t) : 1 - winWhite(t);
  // Melewatkan giliran selalu rugi tempo; itu bukan ancaman.
  if (!mate && (net < 1 || r.winBefore - idle < 0.08)) return null;
  return { san: t.san, net, mate, played: r.reply.pv[0] === t.pv[0] };
}

/** Ancaman yang diciptakan langkah terbaik (`best`) dan balasan lawan (`reply`): yang dimenangkan pelakunya kalau dibiarkan. Null kalau tidak layak disebut. */
export function aims(r) {
  const made = (fen, color, base, a) => {
    if (!a) return null;
    const mate = a.mate && (a.mate > 0) === (color === 'w') && Math.abs(a.mate) <= 4 ? Math.abs(a.mate) : null, { net, firstWin } = materialSwing(a.fen, a.pv, color);
    if (mate) return { san: a.san, net, mate };
    // Harus terasa di papan dalam dua langkah, mengubah peluang menang, dan bukan tangkapan yang sudah tersedia sebelum langkah ini.
    const gain = (color === 'w' ? winWhite(a) : 1 - winWhite(a)) - base;
    const old = firstWin?.index === 0 && materialSwing(fen, a.pv, color).net >= net;
    return net >= 1 && firstWin.index <= 2 && gain >= 0.08 && !old ? { san: a.san, net, mate: null } : null;
  };
  return {
    best: made(r.fenBefore, r.color, r.winBefore, r.best.aim),
    // Balasan yang sama juga menjawab langkah terbaik, jadi ancamannya bukan pembeda.
    reply: r.best.pv[1] === r.reply.pv[0] ? null : made(r.fen, other(r.color), 1 - r.winAfter, r.reply.aim),
  };
}

/** Remis lewat skak berulang: tiap langkah pihak yang jalan adalah skak, dan posisinya kembali terulang.
 *  Mengembalikan putarannya (`line`) dan skak yang mengulanginya (`again`). Null kalau tidak terbukti. */
export function perpetual(fen, { cp, pv }) {
  if (cp === undefined || Math.abs(cp) > 5 || !pv?.length) return null;
  const g = new Chess(fen), me = g.turn(), at = new Map(), line = [], key = (x) => x.fen().split(' ').slice(0, 4).join(' ');
  for (const u of pv.slice(0, 9)) {
    const m = move(g, u);
    if (!m) return null;
    if (at.has(key(g))) return { line, again: m.san };
    if (m.color === me && !g.inCheck()) return null;
    at.set(key(g), m.san); line.push(m.san);
  }
  if (g.turn() !== me) return null;
  // Stockfish berhenti begitu posisinya terulang, jadi skak yang menutup putarannya dicari sendiri.
  for (const m of g.moves({ verbose: true })) if (m.san.endsWith('+') && at.has(key(new Chess(m.after)))) return { line, again: m.san };
  return null;
}

/** Penjaga dan penyerang tiap buah yang tidak ikut melangkah (raja tidak dihitung), sebelum dan sesudah langkah `u`: daftar petaknya. Null kalau tidak legal. */
export function changes(fen, u) {
  const a = new Chess(fen), b = new Chess(fen), m = move(b, u);
  if (!m) return null;
  const around = (p, c) => [a, b].map((g) => g.attackers(p.square, c));
  return { m, a, b, list: pieces(b).filter((p) => p.square !== m.to && p.type !== 'k' && a.get(p.square)).map((p) => ({ ...p, own: p.color === m.color, guards: around(p, p.color), foes: around(p, other(p.color)) })) };
}
/** Jumlah petak yang bisa dicapai buah di `sq`, tidak termasuk petak yang ditempati buah sendiri. */
export function reach(g, sq) {
  const { color } = g.get(sq);
  return FILES.flatMap((f) => RANKS.map((r) => f + r)).filter((t) => g.get(t)?.color !== color && g.attackers(t, color).includes(sq)).length;
}

/** Apa yang berubah di papan karena satu langkah: penjaga yang hilang atau bertambah, serangan baru. */
export function effects(fen, u, student) {
  const out = [], c = changes(fen, u);
  if (!c) return out;
  const { m, b } = c;
  for (const p of c.list) {
    const [g0, g1] = p.guards.map((x) => x.length), [x0, x1] = p.foes.map((x) => x.length), { own } = p, who = owned(p, student);
    if (own && g1 < g0) out.push(`${who} kehilangan penjaga (${g0}→${g1} penjaga, ${x1} penyerang)`);
    if (own && g1 > g0 && x1) out.push(`${who} dapat tambahan penjaga (${g0}→${g1} penjaga, ${x1} penyerang)`);
    if (x1 > x0 && (p.type !== 'p' || x1 > g1)) out.push(`${who} dapat penyerang baru (${x0}→${x1} penyerang, ${g1} penjaga)`);
    if (own && x1 < x0) out.push(`${who} berkurang penyerangnya (${x0}→${x1})`);
  }
  const risk = b.moves({ verbose: true }).filter((x) => x.to === m.to && x.captured);
  if (risk.length) out.push(`${NAME[m.piece]} ${m.color === student ? 'murid' : 'lawan'} yang baru mendarat di ${m.to} bisa dimakan oleh ${risk.map((x) => `${NAME[x.piece]} ${x.from}`).join(', ')}; penjaganya ${b.attackers(m.to, m.color).length}`);
  return out;
}

function scene(fen, student) {
  const g = new Chess(fen), side = (c) => pieces(g).filter((p) => p.color === c).sort((x, y) => VALUE[y.type] - VALUE[x.type]).map(label).join(', ');
  const who = (c) => (c === student ? 'murid' : 'lawan'), pin = pinned(g), free = passedPawns(g);
  const hit = pieces(g).filter((p) => p.type !== 'k' && g.attackers(p.square, other(p.color)).length)
    .map((p) => `${label(p)} ${who(p.color)}: ${g.attackers(p.square, other(p.color)).length} penyerang (${g.attackers(p.square, other(p.color)).join(',')}), ${g.attackers(p.square, p.color).length} penjaga`);
  return {
    buah_murid: side(student), buah_lawan: side(other(student)), selisih_material_murid: material(g, student), sedang_skak: g.inCheck(), buah_yang_diserang: hit,
    terpaku: pin.map((p) => `${label(p)} ${who(p.color)} oleh ${NAME[g.get(p.by).type]} ${p.by}, di belakangnya ${label(p.behind)}${p.behind.type === 'q' ? ' (masih boleh pindah)' : ''}`), pion_bebas: free.map((p) => `${p.square} ${who(p.color)}`),
  };
}

/** Semua fakta satu langkah: `data` untuk prompt, sisanya untuk pemeriksa klaim. `student` null: game orang lain, jadi pemainnya disebut Putih dan Hitam. */
export function ground(r, student) {
  if (student) return factsFor(r, student);
  const g = factsFor(r, 'w');
  return { ...g, neutral: true, data: JSON.parse(neutral(JSON.stringify(g.data))) };
}
function factsFor(r, student) {
  const mine = r.color === student, pov = (p) => (mine ? p : 1 - p);
  const best = replay(r.fenBefore, r.best.pv, student), reply = replay(r.fen, r.reply.pv, student, 8, r.fenBefore), played = replay(r.fenBefore, [r.uci], student);
  const sideWin = r.second ? (student === 'w' ? winWhite(r.second) : 1 - winWhite(r.second)) : null;
  const mate = (e) => (e?.mate ? `${(e.mate > 0) === (student === 'w') ? 'murid' : 'lawan'} punya skakmat paksa dalam ${Math.abs(e.mate)} langkah` : null);
  const risk = threat(r), idle = risk ? replay(r.threat.fen, r.threat.pv, student, 5) : [], foeName = mine ? 'lawan' : 'murid';
  const reaction = r.reply.pv.length ? patterns(r.fen, r.reply.pv[0], student) : [], idea = patterns(r.fenBefore, r.best.uci, student);
  const data = {
    ply: r.ply, pelaku: mine ? 'murid' : 'lawan', langkah: r.san, label: r.label, fase: r.phase,
    penilaian_untuk_murid: { sebelum: verdict(pov(r.winBefore)), sesudah: verdict(pov(r.winAfter)) },
    skakmat_paksa: { jika_langkah_terbaik: mate(r.best), sesudah_langkah_ini: mate(r.eval) },
    posisi_sebelum: scene(r.fenBefore, student),
    ancaman_sebelum_langkah: risk && { arti: `yang akan dimainkan ${foeName} kalau pelaku diam saja`, varian: idle.map((s, i) => say(s, i, student)),
      akibat: risk.mate ? `${foeName} skakmat dalam ${risk.mate} langkah` : `${foeName} untung ${risk.net} poin material`, dijalankan_sebagai_balasan: risk.played },
    efek_langkah_dimainkan: [say(played[0], 0, student).slice(3), ...effects(r.fenBefore, r.uci, student)], pola_langkah_dimainkan: patterns(r.fenBefore, r.uci, student),
    balasan_terkuat: reply.map((s, i) => say(s, i, student)), pola_balasan: reaction, efek_balasan: r.reply.pv.length ? effects(r.fen, r.reply.pv[0], student) : [],
    ...(r.isBest ? {} : { efek_langkah_terbaik: effects(r.fenBefore, r.best.uci, student), pola_langkah_terbaik: idea }), varian_terbaik: best.map((s, i) => say(s, i, student)),
    pilihan_kedua: r.second ? { langkah: r.second.san, penilaian_untuk_murid: verdict(sideWin) } : null,
    detik_berpikir: r.spent === null ? null : Math.round(r.spent),
  };
  return { data, skewer: [reaction, idea, data.pola_langkah_dimainkan].flat().some((x) => x.includes('menusuk')), lines: [played.concat(reply), best, idle], second: r.second?.san ?? null, mated: !!(r.best.mate || r.eval.mate || r.over === 'mate') };
}

const SAN = /\b(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][1-8](?:=[QRBN])?)[+#]?/g;
const bare = (s) => s.replace(/[+#]/g, '');
const KIND = Object.fromEntries(Object.entries(NAME).map(([k, v]) => [v, k]));
const PIECE = '(pion|kuda|gajah|benteng|menteri|raja)(?:mu|nya)?(?: (?:lawan|putih|hitam))?';

/** Klaim di teks yang bertentangan dengan papan. Kosong = lolos. */
export function audit(text, g) {
  const out = [], steps = g.lines.flat(), known = new Set([...steps.map((s) => bare(s.san)), g.second && bare(g.second)]);
  const boards = [...new Set(steps.flatMap((s) => [s.before, s.after]))].map((f) => new Chess(f));
  const chain = (list) => g.lines.some((l) => l.some((_, i) => list.every((t, k) => l[i + k] && bare(l[i + k].san) === t)));
  for (const [t] of text.matchAll(SAN)) if (/[A-Zx]/.test(t[0] + t[1]) && !known.has(bare(t))) out.push(`${t} tidak ada di varian engine`);
  for (const [t] of text.matchAll(new RegExp(`${SAN.source}(?: ${SAN.source})+`, 'g'))) {
    const list = [...t.matchAll(SAN)].map((x) => bare(x[0]));
    if (list.some((x) => /[A-Zx]/.test(x)) && !chain(list)) out.push(`urutan "${t}" tidak ada di varian engine`);
  }
  for (const [all, p, sq] of text.matchAll(new RegExp(`\\b${PIECE} (?:di |petak )?([a-h][1-8])\\b`, 'gi')))
    if (!boards.some((b) => b.get(sq)?.type === KIND[p.toLowerCase()])) out.push(`"${all}": tidak pernah ada ${p} di ${sq}`);
  for (const [all, p, sq] of text.matchAll(new RegExp(`\\b${PIECE} (?:\\w+ )?ke (?:petak )?([a-h][1-8])\\b`, 'gi')))
    if (!steps.some((s) => s.to === sq && s.piece === KIND[p.toLowerCase()])) out.push(`"${all}": tidak ada langkah itu di varian`);
  for (const [all, t] of text.matchAll(new RegExp(`\\b(?:memaksa|dipaksa|terpaksa|harus|satu-satunya)\\b[^.;!?]{0,28}?(${SAN.source})`, 'gi'))) {
    const hit = steps.filter((s) => bare(s.san) === bare(t));
    if (/[A-Zx]/.test(t) && hit.length && hit.every((s) => s.options > 1)) out.push(`"${all}": tidak dipaksa, ada ${Math.min(...hit.map((s) => s.options))} langkah legal`);
  }
  if (/\b(?:skakmat|mat)\b/i.test(text) && !g.mated && !steps.some((s) => s.mate)) out.push('menyebut skakmat padahal tidak ada skakmat di varian');
  if (/pion bebas/i.test(text) && !boards.some((b) => passedPawns(b).length)) out.push('menyebut pion bebas padahal tidak ada');
  if (/\b(?:terpaku|terpin|di-?pin)\b/i.test(text) && !boards.some((b) => pinned(b).length)) out.push('menyebut buah terpaku padahal tidak ada');
  if (/\b(?:garpu|serangan ganda)\b/i.test(text) && !steps.some((s) => s.hits.length > 1)) out.push('menyebut serangan ganda padahal tidak ada');
  if (/\b(?:menusuk|ditusuk|tertusuk|tusukan)\b/i.test(text) && !g.skewer) out.push('menyebut tusukan padahal tidak ada dua buah segaris yang diserang');
  return [...new Set(out)];
}

/** Notasi di teks yang pasti langkah: menyebut buah atau tangkapan, atau diawali nomor langkah. "e4" saja bisa berarti petak. */
const cited = (text) => [...text.matchAll(new RegExp(`(\\d+\\.(?:\\.\\.|…)?\\s*)?(${SAN.source})`, 'g'))].filter(([, no, t]) => no || /[A-Zx]/.test(t)).map((m) => bare(m[2]));
/** Langkah di ringkasan yang tidak pernah dimainkan di `game` dan tidak ada di varian atau penjelasan momen yang diringkas. Kosong = lolos. */
export function auditSummary(text, moments, texts, game = moments) {
  const lines = moments.flatMap((r) => [...r.best.san, ...r.reply.san, ...(r.threat?.san ?? []), r.second?.san]);
  const known = new Set([...[...game.map((r) => r.san), ...lines].filter(Boolean).map(bare), ...texts.flatMap(cited)]);
  return [...new Set(cited(text))].filter((t) => !known.has(t)).map((t) => `${t} tidak ada di penjelasan maupun varian game ini`);
}
