// Fakta taktis per langkah + penjelas cadangan (tanpa AI) dalam bahasa Indonesia.
import { Chess } from 'chess.js';
import { VALUE, WRONG, hangingPieces, materialSwing, see, sanLine, winWhite } from './classify.js';
import { NAME, aims, changes, patterns, perpetual, pinned, reach, threat, verdict } from './ground.js';
import { SIDE, isGuest } from './voice.js';

/** Sasaran bernilai yang diserang sekaligus oleh buah yang baru mendarat di `sq`. */
function forkTargets(fen, sq) {
  const g = new Chess(fen);
  const p = g.get(sq);
  if (!p) return [];
  const enemy = p.color === 'w' ? 'b' : 'w';
  const out = [];
  for (const row of g.board()) for (const t of row) {
    if (!t || t.color !== enemy || t.type === 'p') continue;
    if (!g.attackers(t.square, p.color).includes(sq)) continue;
    if (t.type === 'k' || VALUE[t.type] > VALUE[p.type] || !g.attackers(t.square, enemy).length) out.push(t.type);
  }
  return out.length >= 2 ? out : [];
}

const firstMove = (fen, pv) => {
  if (!pv?.length) return null;
  try { return new Chess(fen).move({ from: pv[0].slice(0, 2), to: pv[0].slice(2, 4), promotion: pv[0][4] }); } catch { return null; }
};

/** Buah `color` di `sq` beserta namanya, mis. "pion di f5". */
const at = (g, sq) => `${NAME[g.get(sq).type]} di ${sq}`;

/** Tugas jaga yang ditinggalkan: petak yang tadinya dijaga buah yang melangkah, lalu langsung ditangkap lawan. */
function droppedGuard(r, reply) {
  if (!reply?.captured || reply.to === r.uci.slice(2, 4)) return null;
  const from = r.uci.slice(0, 2), to = r.uci.slice(2, 4), was = new Chess(r.fenBefore), now = new Chess(r.fen);
  if (!was.get(reply.to) || !was.attackers(reply.to, r.color).includes(from) || now.attackers(reply.to, r.color).includes(to)) return null;
  return { piece: NAME[was.get(from).type], from, target: at(was, reply.to), sq: reply.to };
}
/** Buah lawan yang diserang langkah `m`: nilainya lebih tinggi dari penyerang, atau tidak dijaga. */
function attacked(m) {
  if (!m) return [];
  const g = new Chess(m.after), foe = m.color === 'w' ? 'b' : 'w', out = [];
  for (const row of g.board()) for (const t of row) {
    if (!t || t.color !== foe || t.type === 'k' || t.type === 'p') continue;
    if (g.attackers(t.square, m.color).includes(m.to) && (VALUE[t.type] > VALUE[g.get(m.to).type] || !g.attackers(t.square, foe).length)) out.push(`${NAME[t.type]} di ${t.square}`);
  }
  return out;
}
/** Buah sendiri yang tadinya diserang tanpa penjaga, dan sekarang dijaga oleh langkah `m`. */
function newlyGuarded(m) {
  const was = new Chess(m.before), now = new Chess(m.after), foe = m.color === 'w' ? 'b' : 'w';
  for (const row of was.board()) for (const t of row) {
    if (!t || t.color !== m.color || t.type === 'k' || t.square === m.from) continue;
    if (was.attackers(t.square, foe).length && !was.attackers(t.square, m.color).length && now.attackers(t.square, m.color).includes(m.to)) return `${NAME[t.type]} di ${t.square}`;
  }
  return null;
}

/** Hal konkret yang dilakukan langkah `m`, dibaca dari papan. Kosong kalau tidak ada yang bisa dibuktikan. */
function deed(r, m) {
  if (!m) return '';
  if (m.captured) return `${r.recapOn === m.to ? 'merebut kembali' : 'memakan'} ${NAME[m.captured]} di ${m.to}`;
  if (m.isKingsideCastle() || m.isQueensideCastle()) return 'mengamankan raja dan menghidupkan benteng';
  if (m.san.includes('+')) return 'memberi skak';
  const loose = (fen, sq) => hangingPieces(fen, m.color).some((h) => h.square === sq);
  if (loose(m.before, m.from) && !loose(m.after, m.to)) return `menyelamatkan ${NAME[m.piece]} yang sedang terancam`;
  const guard = newlyGuarded(m), hits = see(new Chess(m.after), m.to) > 0 ? [] : attacked(m);
  if (guard) return `menjaga ${guard} yang sedang diserang tanpa penjaga`;
  const c = changes(m.before, m.from + m.to + (m.promotion ?? '')), relief = relieves(c);
  if (relief) return relief;
  if (hits.length) return `menyerang ${list(hits)}`;
  if ('nb'.includes(m.piece) && m.from[1] === (m.color === 'w' ? '1' : '8')) return `mengembangkan ${NAME[m.piece]} ke ${m.to}`;
  return see(new Chess(m.after), m.to) > 0 ? '' : improves(c);
}

/** Beban buah sendiri yang diringankan: garis serangannya ditutup, atau penjaganya ditambah padahal sebelumnya belum lebih dari penyerangnya. */
function relieves({ m, b, list: all }) {
  const own = all.filter((p) => p.own).sort((x, y) => VALUE[y.type] - VALUE[x.type]);
  for (const p of own) {
    const shut = p.foes[0].find((s) => !p.foes[1].includes(s) && s !== m.to);
    if (shut && !p.foes[1].length && p.type !== 'p') return `menutup serangan ${at(b, shut)} ke ${at(b, p.square)}`;
  }
  const help = own.find((p) => p.foes[1].length && p.guards[1].length > p.guards[0].length && p.guards[0].length <= p.foes[1].length);
  return help ? `menambah penjaga ${at(b, help.square)} (${count(help)})` : '';
}
const count = (p) => `${p.guards[1].length} penjaga, ${p.foes[1].length} penyerang`;
/** Yang membaik karena langkah yang aman: buah lawan yang diserang, pion yang ditantang, lajur terbuka, jalan yang terbuka. */
function improves({ m, a, b, list: all }) {
  const prey = all.filter((p) => !p.own && p.foes[1].includes(m.to)), hit = prey.find((p) => p.type !== 'p');
  if (hit) return `menyerang ${at(b, hit.square)}`;
  if (m.piece === 'p' && prey.length) return `menantang ${at(b, prey[0].square)}`;
  if (m.piece === 'r' && m.from[0] !== m.to[0] && !b.board().flat().some((p) => p?.type === 'p' && p.square[0] === m.to[0])) return `menaruh benteng di lajur ${m.to[0]} yang terbuka`;
  const way = lanes({ m, a, b, list: all }).find(([, was, now]) => was <= 3 && now - was >= 3);
  return way ? `membuka jalan ${at(b, way[0].square)} (dari ${way[1]} petak jadi ${way[2]})` : '';
}
/** Buah berjarak jauh milik pelaku yang jalannya berubah: [buah, petak sebelum, petak sesudah]. */
const lanes = ({ a, b, list: all }) => all.filter((p) => p.own && 'brq'.includes(p.type)).map((p) => [p, reach(a, p.square), reach(b, p.square)]);

/** Sebab posisi memburuk tanpa kehilangan material: [kalimat, pelajaran]. Null kalau tidak ada yang bisa dibuktikan. */
function strain(r, f, foe) {
  const own = (c) => (c?.list ?? []).filter((p) => p.type !== 'k').sort((x, y) => VALUE[y.type] - VALUE[x.type]);
  // Langkah yang menskak menunda penangkapan, tapi buahnya tetap tanpa penjaga.
  const now = new Chess(r.fen), after = hangingPieces(r.fen, r.color), theirs = r.color === 'w' ? 'b' : 'w';
  const still = hangingPieces(r.fenBefore, r.color).find(({ square: q }) => now.get(q)?.color === r.color && (after.some((h) => h.square === q) || (now.attackers(q, theirs).length && !now.attackers(q, r.color).length)));
  if (still) return [`${cap(at(now, still.square))} sedang terancam, dan ${r.san} tidak mengurusnya.`, TIP.loose];
  const { played: did, reply } = f, trade = (a, b) => (a === b ? '' : ` dengan ${NAME[b]}`);
  if (reply?.captured && reply.to === did.to && r.recapOn !== did.to) {
    if (did.captured && VALUE[did.piece] !== VALUE[did.captured]) {
      const line = [r.san, ...r.reply.san], end = line.findIndex((x) => !x.includes('x'));
      return [`${did.san} memulai rentetan tangkapan: ${line.slice(0, end < 0 ? line.length : end).join(' ')}.${f.netAfterReply ? '' : ' Hitungan materialnya impas.'}`, ''];
    }
    if (did.captured) return [`${did.san} menukar ${NAME[did.piece]}${trade(did.piece, did.captured)}: ${foe} memakan balik lewat ${reply.san}.`, ''];
    if (r.reply.pv[1]?.slice(2, 4) === did.to) return [`${did.san} membiarkan ${NAME[did.piece]} itu ditukar${trade(did.piece, reply.piece)}: ${r.reply.san.slice(0, 2).join(' ')}.`, ''];
  }
  const played = changes(r.fenBefore, r.uci), next = r.reply.pv[0] ? changes(r.fen, r.reply.pv[0]) : null;
  if (f.aim.reply) return [`Setelah ${r.san}, balasan ${reply.san} ${menace(f.aim.reply)}.`, TIP.next];
  const press = own(next).find((p) => !p.own && p.foes[1].length > p.foes[0].length && p.foes[1].length > p.guards[1].length);
  if (press) return [`Setelah ${r.san}, balasan ${f.reply.san} menambah penyerang ke ${at(next.b, press.square)} (${press.foes[1].length} penyerang, ${press.guards[1].length} penjaga).`, TIP.count];
  const shut = lanes(played).find(([, was, now]) => was - now >= 3 && now <= 2);
  if (shut) return [`${r.san} menutup jalan ${at(played.b, shut[0].square)} (dari ${shut[1]} petak jadi ${shut[2]}).`, TIP.lane];
  const loose = own(played).find((p) => p.own && p.foes[1].length && p.guards[1].length < p.guards[0].length && p.guards[1].length <= p.foes[1].length);
  if (loose) return [`${r.san} melepas satu penjaga ${at(played.b, loose.square)} (tinggal ${count(loose)}).`, TIP.count];
  return f.aim.best ? [`${r.san} melewatkan langkah yang membuat ancaman.`, TIP.tempo] : null;
}
const TIP = {
  count: 'Hitung penyerang dan penjaga tiap buahmu yang sedang diserang sebelum melangkah.',
  loose: 'Sebelum memilih langkah, cek dulu buahmu yang sedang diserang dan belum cukup dijaga.',
  line: 'Sebelum melangkah, cek garis lurus dan diagonal lawan: buahmu yang mana yang segaris dengan raja atau menterimu?',
  chase: 'Sebelum menaruh atau membiarkan buah di suatu petak, cek: bisakah pion lawan mengusirnya?',
  next: 'Setelah memilih langkah, bayangkan balasan terkuat lawan, lalu tanya: apa yang dia ancam sesudah itu?',
  tempo: 'Sebelum memilih langkah tenang, cari dulu langkah yang sekaligus membuat ancaman, supaya lawan yang harus menjawab.',
  seek: 'Cari buah lawan yang segaris dengan raja atau menterinya. Buah itu bisa dipaku atau ditusuk.',
  lane: 'Sebelum melangkah, cek apakah langkah itu menutup jalan buahmu sendiri.',
};

const PIECE = Object.values(NAME).join('|');
/** Pola taktik yang tercipta karena langkah `u`, tanpa notasinya: "memaku kudamu di c6 ke rajamu di e8". Kosong kalau tidak ada.
 *  Pion yang terpaku jarang jadi inti masalah, jadi dilewati supaya tidak menutupi sebab yang lebih penting. */
function tactic(fen, u, student, neutral) {
  const first = (u ? patterns(fen, u, student) : []).find((x) => !x.includes(' memaku pion'));
  return first ? first.slice(first.indexOf(' ') + 1).replace(new RegExp(`(${PIECE}) ([a-h][1-8]) (murid|lawan)`, 'g'), (_, name, sq, who) => `${name}${neutral ? ` ${SIDE[(who === 'murid') === (student === 'w') ? 'w' : 'b']}` : who === 'murid' ? 'mu' : ' lawan'} di ${sq}`) : '';
}
/** Buah yang sedang menskak pihak yang jalan, mis. "gajah di b4". Kosong kalau tidak diskak. */
function checkedBy(fen) {
  const g = new Chess(fen), us = g.turn();
  if (!g.inCheck()) return '';
  const king = g.board().flat().find((p) => p?.type === 'k' && p.color === us);
  return list(g.attackers(king.square, us === 'w' ? 'b' : 'w').map((sq) => at(g, sq)));
}
/** Buah yang dikorbankan langkah `r`, dan kenapa pemakannya tidak bebas memakan. */
function sacrifice(r) {
  const g = new Chess(r.fen), pins = pinned(g), hung = hangingPieces(r.fen, r.color), bait = hung.find((h) => h.square === r.uci.slice(2, 4)) ?? hung[0];
  if (!bait) return null;
  const pin = g.moves({ verbose: true }).filter((m) => m.to === bait.square && m.captured).map((m) => pins.find((p) => p.square === m.from)).find(Boolean);
  return { square: bait.square, why: pin ? ` ${cap(at(g, bait.square))} bisa dimakan, tapi ${at(g, pin.square)} terpaku ${at(g, pin.by)}, dan di belakangnya ada ${at(g, pin.behind.square)}.` : '' };
}

export function facts(r) {
  const c = r.color, sign = c === 'w' ? 1 : -1;
  // Dihitung dari posisi sebelum langkah, supaya pertukaran tidak dianggap kehilangan buah.
  const lostTo = materialSwing(r.fenBefore, [r.uci, ...r.reply.pv], c, 9);
  const missed = materialSwing(r.fenBefore, r.best.pv, c), hurt = materialSwing(r.fenBefore, [r.uci, ...r.reply.pv], c === 'w' ? 'b' : 'w', 9);
  const reply = firstMove(r.fen, r.reply.pv);
  const best = firstMove(r.fenBefore, r.best.pv);
  const f = {
    mateAllowed: r.eval.mate !== undefined && r.eval.mate * sign < 0 ? Math.abs(r.eval.mate) : null,
    mateMissed: !r.isBest && r.best.mate !== undefined && r.best.mate * sign > 0 && !(r.eval.mate * sign > 0) && r.over !== 'mate' ? Math.abs(r.best.mate) : null,
    netAfterReply: lostTo.net, netIfBest: missed.net, winAt: missed.firstWin?.index ?? 0, lossAt: hurt.firstWin?.index ?? 0,
    drawBest: perpetual(r.fenBefore, r.best), drawReply: perpetual(r.fen, { cp: r.eval.cp, pv: r.reply.pv }),
    hanging: hangingPieces(r.fen, c).map((h) => ({ ...h, name: NAME[h.piece] })),
    replyFork: reply ? forkTargets(reply.after, reply.to) : [],
    bestFork: best ? forkTargets(best.after, best.to) : [],
    dropped: droppedGuard(r, reply), hits: attacked(reply),
    reply, best, played: firstMove(r.fenBefore, [r.uci]), risk: threat(r), aim: aims(r),
  };
  const immediate = reply?.captured && lostTo.net <= -2 && VALUE[reply.captured] >= 3;
  const gap = missed.net - lostTo.net;
  f.motif = f.mateAllowed ? 'mate_allowed' : f.mateMissed ? 'mate_missed'
    : f.drawBest && !r.isBest && r.winAfter <= 0.44 ? 'draw_missed' : f.drawReply && r.winBefore >= 0.56 ? 'draw_allowed'
    : f.risk?.played ? 'ignored' : f.dropped && gap >= 1 ? 'guard'
    : immediate ? 'hanging' : f.replyFork.length && lostTo.net <= -1 ? 'fork'
    : gap >= 2 && missed.net >= 2 && missed.net > -lostTo.net ? 'missed_win'
    : lostTo.net <= -2 ? 'tactic' : gap >= 1 && missed.net >= 1 ? 'missed_win' : lostTo.net <= -1 ? 'pawn' : 'positional';
  return f;
}

export const MOTIF = {
  mate_allowed: ['Ancaman skakmat lawan tidak terlihat', 'Sebelum melangkah, cek semua skak yang dimiliki lawan.'],
  mate_missed: ['Skakmat di depan mata terlewat', 'Saat raja lawan terbuka, hitung semua skak sampai habis sebelum memilih langkah lain.'],
  draw_missed: ['Kesempatan remis terlewat saat kalah', 'Saat posisimu kalah, hitung semua skak dulu. Skak yang bisa diulang terus menyelamatkan setengah poin.'],
  draw_allowed: ['Lawan diberi jalan remis saat kamu unggul', 'Saat sudah unggul, cek dulu: bisakah lawan menskak rajamu terus-menerus?'],
  ignored: ['Ancaman lawan tidak dijawab', 'Sebelum memilih langkah, tanya: kalau aku diam saja, apa yang akan lawan mainkan?'],
  guard: ['Buah penjaga dipindahkan', 'Sebelum memindahkan buah, tanya: apa yang sedang dia jaga?'],
  hanging: ['Buah dibiarkan ditangkap gratis', 'Setelah memilih langkah, tanya: buah mana yang sekarang bisa ditangkap gratis?'],
  fork: ['Dua buah diserang sekaligus', 'Perhatikan petak tempat kuda atau menteri lawan bisa menyerang dua buah sekaligus.'],
  missed_win: ['Kesempatan menang buah terlewat', 'Setiap giliran, periksa berurutan: skak, tangkapan, ancaman.'],
  tactic: ['Kena taktik beberapa langkah ke depan', 'Hitung balasan paling memaksa dari lawan minimal dua langkah ke depan.'],
  pawn: ['Pion hilang', 'Hitung jumlah penyerang dan pembela pada pion yang ditekan.'],
  positional: ['Posisi memburuk pelan-pelan', 'Sebelum melangkah, bayangkan balasan terkuat lawan untuk dua langkah calonmu, lalu bandingkan.'],
};

/** Pelajaran saat yang salah adalah lawan: apa yang bisa murid manfaatkan. */
const PUNISH = {
  mate_allowed: 'Setiap kali lawan selesai melangkah, cek dulu semua skak yang kamu punya.',
  draw_allowed: 'Saat kamu tertinggal, cari skak yang bisa kamu ulang terus.',
  ignored: 'Kalau lawan tidak menjawab ancamanmu, hitung sekali lagi lalu jalankan.',
  guard: 'Setelah lawan melangkah, tanya: apa yang tadi dijaga buah itu dan sekarang tidak?',
  hanging: 'Setelah lawan melangkah, cek buah mana yang sekarang bisa kamu tangkap gratis.',
  fork: 'Cari petak tempat kuda atau menterimu bisa menyerang dua buah sekaligus.',
  tactic: 'Setelah lawan salah, cari balasan yang paling memaksa: skak, tangkapan, lalu ancaman.',
  pawn: 'Hitung penyerang dan penjaga tiap pion lawan. Yang kurang dijaga bisa kamu ambil.',
};

const list = (a) => (a.length > 1 ? a.slice(0, -1).join(', ') + ' dan ' + a.at(-1) : a[0]);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const pts = (n) => `${n} poin material`;
/** Ancaman dalam kata: "mengancam Bg4 (untung sekitar 6 poin material)". */
const menace = ({ san, net, mate }) => `mengancam ${mate ? `skakmat ${mate > 1 ? `dalam ${mate} langkah, mulai dari` : 'lewat'} ${san[0]}` : `${san[0]} (untung sekitar ${pts(net)})`}`;
const loop = ({ line, again }) => `${line.join(' ')}, lalu ${again} lagi`;

function ideaOf(f, r) {
  const m = f.best;
  if (!m) return '';
  const mate = f.mateMissed ?? f.mateFound;
  if (mate) return `${m.san} memulai skakmat paksa dalam ${mate} langkah.`;
  if (f.drawBest) return `${m.san} mengamankan remis${f.motif === 'draw_missed' ? '' : ' lewat skak berulang'}: ${loop(f.drawBest)}.`;
  if (r.recapOn === m.to && m.captured) {
    const keeps = f.dropped && new Chess(m.after).attackers(f.dropped.sq, m.color).length;
    return `${m.san} ${r.isBest ? '' : 'juga '}merebut kembali ${NAME[m.captured]} di ${m.to}${keeps ? `, tapi ${f.dropped.target} tetap terjaga` : ''}.`;
  }
  if (f.bestFork.length) return `${m.san} ${f.idea.includes('sekaligus') ? f.idea : `menyerang ${list([...new Set(f.bestFork)].map((t) => NAME[t]))} sekaligus`}.`;
  const owed = Math.min(0, r.owed ?? 0), sum = f.netIfBest + owed;
  if (owed && f.netIfBest >= 1) return `${m.san} mengambil kembali material di pertukaran ini: ${r.best.san.slice(0, 5).join(' ')}. Hitungan akhirnya ${sum > 0 ? `untung ${pts(sum)}` : sum ? `masih kurang ${pts(-sum)}` : 'impas'}.`;
  // Varian dikutip sampai langkah yang mengambil materialnya.
  const wins = `${m.san} memenangkan sekitar ${pts(f.netIfBest)}: ${r.best.san.slice(0, Math.max(5, f.winAt + 1)).join(' ')}.`;
  if (f.netIfBest >= 2) return wins;
  if (m.captured && f.netIfBest < 1 && r.best.pv[1]?.slice(2, 4) === m.to) return f.netIfBest <= -2
    ? `${m.san} tetap yang terbaik walau ${NAME[m.piece]} itu dimakan balik: ${r.best.san.slice(0, 5).join(' ')}.`
    : `${m.san} memakan ${NAME[m.captured]} di ${m.to}. Kalau dimakan balik, lanjutannya ${r.best.san.slice(1, 5).join(' ')}.`;
  if (m.captured && f.netIfBest >= 1 && r.best.pv[1]?.slice(2, 4) === m.to) return wins;
  if (m.captured) return f.netIfBest >= 1 ? `${m.san} memenangkan ${NAME[m.captured]} dengan aman.` : `${m.san} menukar ${NAME[m.piece]} dengan ${NAME[m.captured]}, lanjutannya ${r.best.san.slice(0, 5).join(' ')}.`;
  if (f.netIfBest >= 1) return wins;
  const does = [f.idea || deed(r, m), f.aim.best && menace(f.aim.best)].filter(Boolean).join(' dan '), next = r.best.san.slice(1, 5).join(' ');
  return `${m.san} ${does || (r.isBest ? 'pilihan utama Stockfish di sini' : 'lebih kuat')}${next ? `, dengan lanjutan ${next}` : ''}.`;
}

/** Penjelasan tanpa AI: sebab, akibat, lalu kenapa langkah terbaik lebih baik. Tiap kalimat berasal dari hitungan papan atau varian Stockfish.
 *  `mine`: true = langkah murid, false = langkah lawannya, null = game orang lain, jadi pemainnya disebut Putih dan Hitam. */
export function fallback(r, mine) {
  const { text, lesson } = study(r, mine);
  return { text, lesson };
}
/** `why`: bagian teks yang menjelaskan apa yang salah, tanpa langkah terbaiknya. Hanya ada untuk kesalahan. */
function study(r, mine) {
  if (r.over === 'mate') return { text: `${r.san}, skakmat! Permainan selesai.`, lesson: '' };
  if (r.label === 'book') return { text: `${r.san} masih langkah teori. Langkah ini sudah dikenal dan sering dimainkan di opening ini.`, lesson: '' };
  const neutral = mine === null, [us, them] = r.color === 'w' ? ['w', 'b'] : ['b', 'w'], student = neutral || mine ? us : them, sign = r.color === 'w' ? 1 : -1;
  const f = { ...facts(r), idea: r.isBest || WRONG.includes(r.label) ? tactic(r.fenBefore, r.best.pv?.[0], student, neutral) : '', hit: WRONG.includes(r.label) ? tactic(r.fen, r.reply.pv[0], student, neutral) : '' };
  if (r.isBest && r.best.mate * sign > 0) f.mateFound = Math.abs(r.best.mate);
  const who = neutral ? SIDE[us] : mine ? 'kamu' : 'lawanmu', Who = cap(who), checker = checkedBy(r.fenBefore);
  const said = judge(r, f, { mine: neutral || mine, who, Who, pos: neutral ? `posisi ${who}` : mine ? 'posisimu' : 'posisi lawanmu', foe: neutral ? SIDE[them] : mine ? 'lawan' : 'kamu', other: neutral ? SIDE[them] : 'lawan', line: r.reply.san.slice(0, 5).join(' ') });
  return checker ? { ...said, text: `${Who} sedang diskak ${checker}. ${said.text}` } : said;
}

function judge(r, f, { mine, who, Who, pos, foe, other, line }) {
  switch (r.label) {
    case 'forced': return { text: `${r.san} adalah satu-satunya langkah legal di posisi ini.`, lesson: '' };
    case 'brilliant': {
      const bait = sacrifice(r), taken = !bait || f.reply?.to === bait.square;
      return { text: `${Who} mengorbankan material dengan ${r.san}, dan korbannya benar!${bait?.why ?? ''} ${taken ? `Kalau diterima, lanjutannya ${line || 'tetap menguntungkan'}.` : `${cap(foe)} lebih baik menolaknya dengan ${f.reply.san}.`}`, lesson: 'Korban bagus selalu punya alasan konkret: serangan, tempo, atau material kembali.' };
    }
    case 'great': {
      const does = f.idea || deed(r, f.played), side = r.second && (r.color === 'w' ? winWhite(r.second) : 1 - winWhite(r.second)), then = r.second && verdict(side);
      const plan = f.mateFound || f.drawBest ? ` ${ideaOf(f, r)}` : does ? ` Langkah ini ${does}.` : '';
      return { text: `${r.san} satu-satunya langkah yang benar-benar bekerja di sini.${plan} ${r.second ? `Pilihan kedua, ${r.second.san},` : 'Pilihan lain'} ${then && then !== verdict(r.winAfter) ? `membuat ${pos} ${then}` : 'jauh lebih buruk'}.`, lesson: '' };
    }
    case 'best': case 'excellent': case 'good': {
      if (r.isBest) return { text: ideaOf({ ...f, mateMissed: null }, r) || `${r.san} langkah yang solid.`, lesson: '' };
      const does = deed(r, f.played), idea = deed(r, f.best), better = idea === does ? '' : idea, own = `${r.san} ${does || 'tidak merugikan posisi'}.`;
      return { text: r.label === 'good' ? `${own} Sedikit lebih baik ${r.best.san[0]}${better ? `, yang ${better}` : ''}.` : `${own} Nilainya hampir sama dengan pilihan utama Stockfish, ${r.best.san[0]}.`, lesson: '' };
    }
  }
  let why, tip = '', lead = '';
  const harm = f.netAfterReply <= -1 ? ` Akibatnya ${who} rugi sekitar ${pts(-f.netAfterReply)}.` : '', hitTip = f.hit.includes('sekaligus') ? MOTIF.fork[1] : TIP.line;
  if (f.mateAllowed) why = `Setelah ${r.san}, ${foe} punya skakmat paksa dalam ${f.mateAllowed} langkah, mulai dari ${r.reply.san[0]}.`;
  else if (f.mateMissed) why = `${Who} melewatkan skakmat dalam ${f.mateMissed} langkah.`;
  else if (f.motif === 'draw_missed') why = `${r.san} melewatkan remis lewat skak berulang.`;
  else if (f.motif === 'draw_allowed') why = `Setelah ${r.san}, ${foe} bisa mengamankan remis lewat skak berulang: ${loop(f.drawReply)}.`;
  else if (f.motif === 'ignored') why = `Sebelum ${r.san}, ${foe} sudah mengancam ${f.risk.san[0]}, dan langkah ini tidak menjawabnya.${harm}${f.hit ? ` ${f.reply.san} ${f.hit}.` : ''}`;
  else if (f.motif === 'hanging') why = `${r.san} membiarkan ${NAME[f.reply.captured]} di ${f.reply.to} ditangkap: ${f.reply.san} merugikan ${who} sekitar ${pts(-f.netAfterReply)}.`;
  else if (f.motif === 'fork') why = `${r.san} mengizinkan ${f.reply.san}, yang ${f.hit.includes('sekaligus') ? f.hit : `menyerang ${list([...new Set(f.replyFork)].map((t) => NAME[t]))} sekaligus`}.`;
  else if (f.dropped) why = `${cap(f.dropped.piece)} di ${f.dropped.from} sedang menjaga ${f.dropped.target}. Begitu pindah lewat ${r.san}, ${foe} bisa main ${f.reply.san}.`;
  // Kesempatan yang terlewat tidak boleh menutupi taktik yang baru saja diberikan ke lawan.
  else if (f.motif === 'missed_win' && f.hit && harm) why = `Setelah ${r.san}, ${foe} punya ${f.reply.san} yang ${f.hit}.${harm}`, lead = hitTip;
  else if (f.motif === 'missed_win') why = `${r.san} melewatkan kesempatan memenangkan material.${f.hit ? ` ${cap(foe)} juga jadi punya ${f.reply.san} yang ${f.hit}.` : ''}`;
  else if (f.netAfterReply <= -1) why = `Setelah ${r.san}, varian ${r.reply.san.slice(0, Math.max(5, f.lossAt)).join(' ')} merugikan ${who} sekitar ${pts(-f.netAfterReply)}.${f.hit ? ` ${f.reply.san} ${f.hit}.` : ''}`;
  else if (f.reply?.captured && r.recapOn !== f.reply.to && f.reply.to !== r.uci.slice(2, 4)) why = `${r.san} membiarkan ${f.reply.san}, yang menangkap ${NAME[f.reply.captured]} di ${f.reply.to}.`, tip = TIP.count;
  else if (f.hit) why = `Setelah ${r.san}, balasan ${f.reply.san} ${f.hit}.`, tip = hitTip;
  else if (f.hits.length) why = `Setelah ${r.san}, ${foe} punya ${f.reply.san} yang langsung menyerang ${list(f.hits)}.`, tip = f.reply.piece === 'p' ? TIP.chase : '';
  else {
    const [was, now] = [verdict(r.winBefore), verdict(r.winAfter)];
    const cause = strain(r, f, other), shift = was === now ? '' : ` ${cap(pos)} berubah dari ${was} jadi ${now}.`, reply = r.reply.san[0] ?? other;
    if (cause) { why = cause[0] + shift; tip = cause[1]; }
    else why = `${r.san} tidak kehilangan material. ${shift ? `${shift.trim().slice(0, -1)} setelah ${line || 'balasan terbaik'}.` : `${cap(pos)} masih ${now}, ${r.winAfter <= 0.44 ? `dan balasan ${reply} makin` : `tapi balasan ${reply} sedikit`} memperburuknya.`}`;
  }
  if (!tip && /memaku|menusuk/.test(f.idea)) tip = TIP.seek;
  const kind = f.dropped && f.motif !== 'ignored' ? 'guard' : f.motif;
  const text = `${why} ${ideaOf(f, r)}`.trim();
  // Kesempatan yang terlewat baru jelas kalau langkah terbaiknya ikut disebut.
  return { why: f.motif === 'missed_win' || tip === TIP.tempo ? text : why, text, lesson: kind === 'positional' ? (mine ? tip : '') : mine ? lead || MOTIF[kind][1] : PUNISH[kind] ?? '' };
}

const lower = (s) => s[0].toLowerCase() + s.slice(1);
const spot = (r) => `${Math.ceil(r.ply / 2)}${r.color === 'w' ? '.' : '...'} ${r.san}`;
/** PGN boleh tidak mencatat hasil. */
const NO_RESULT = 'Hasil game ini tidak tercatat.';
const ENDED = {
  win: { menyerah: 'karena lawan menyerah', 'waktu habis': 'karena waktu lawan habis', ditinggalkan: 'karena lawan meninggalkan game' },
  loss: { 'waktu habis': 'karena waktumu habis', ditinggalkan: 'karena kamu meninggalkan game' },
  draw: { 'sepakat remis': 'lewat kesepakatan' },
};
const costliest = (list) => list.reduce((a, b) => (b.loss > a.loss ? b : a));
/** Pola yang paling sering berulang di antara kesalahan `wrong`, beserta langkahnya. */
function habitOf(wrong) {
  const groups = {}, cost = (list) => list.reduce((s, r) => s + r.loss, 0);
  for (const r of wrong) (groups[facts(r).motif] ??= []).push(r);
  delete groups.positional;
  const [habit, same = []] = Object.entries(groups).sort(([, a], [, b]) => b.length - a.length || cost(b) - cost(a))[0] ?? [];
  return { habit, same };
}
/** Ringkasan game orang lain: hasil, kesalahan kedua pemain, titik terbesarnya, dan satu hal yang bisa dipelajari. `result` dari sudut pandang Putih. */
function recapBoth(review, { result, reason }) {
  const [won, lost] = result === 'loss' ? [SIDE.b, SIDE.w] : [SIDE.w, SIDE.b], how = result === 'draw' ? ENDED.draw[reason] : ENDED.win[reason]?.replace('lawan', lost);
  const head = !result ? NO_RESULT : `${result === 'draw' ? 'Hasilnya remis' : `${won} menang`}${reason ? ` ${how ?? `karena ${reason}`}` : ''}.`;
  const wrong = review.rows.filter((r) => WRONG.includes(r.label));
  if (!wrong.length) return `${head} Kedua pemain bermain bersih tanpa kesalahan berarti!`;
  const sides = ['w', 'b'].map((c) => ({ c, list: wrong.filter((r) => r.color === c) })).sort((a, b) => b.list.length - a.list.length);
  const told = sides.map(({ c, list: own }) => {
    if (!own.length) return `${SIDE[c]} bermain bersih.`;
    const { habit, same } = habitOf(own);
    return `${SIDE[c]} membuat ${own.length} kesalahan${same.length > 1 ? `, dan ${same.length} di antaranya polanya sama: ${lower(MOTIF[habit][0]).replace('kamu', SIDE[c])} (${same.length > 4 ? 'antara lain ' : ''}${list(same.slice(0, 4).map(spot))})` : ''}.`;
  });
  const worst = costliest(wrong), { why, lesson } = study(worst, null);
  return `${head} ${told.join(' ')} Titik terbesarnya ${spot(worst)} dari ${SIDE[worst.color]}. ${why}${lesson ? ` Yang bisa dipelajari: ${lower(lesson)}` : ''}`;
}
/** Ringkasan game tanpa AI: pola kesalahan murid yang berulang, titik terbesarnya, dan satu hal untuk dilatih. */
export function recap(review, game) {
  if (isGuest(game)) return recapBoth(review, game);
  const { color, result, reason } = game;
  const head = !result ? NO_RESULT : `${{ win: 'Kamu menang', loss: 'Kamu kalah', draw: 'Hasilnya remis' }[result]}${reason ? ` ${ENDED[result][reason] ?? `karena ${reason}`}` : ''}.`;
  const wrong = review.rows.filter((r) => r.color === color && WRONG.includes(r.label));
  if (!wrong.length) return `${head} Kamu bermain bersih tanpa kesalahan berarti!`;
  const { habit, same } = habitOf(wrong), worst = costliest(wrong), { why, lesson } = study(worst, true), repeats = same.length > 1;
  const count = repeats ? `${same.length} dari ${wrong.length} kesalahanmu polanya sama: ${lower(MOTIF[habit][0])} (${same.length > 4 ? 'antara lain ' : ''}${list(same.slice(0, 4).map(spot))}).` : `Ada ${wrong.length} langkahmu yang perlu dibahas.`;
  const train = repeats ? MOTIF[habit][1] : lesson;
  return `${head} ${count} Titik terbesarnya ${spot(worst)}. ${why}${train ? ` Latih satu hal ini: ${lower(train)}` : ''}`;
}
export { sanLine, materialSwing };
