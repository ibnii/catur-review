import { $, esc, api, toast, evalText } from './util.js';
import { icon, LABELS } from './icons.js';
import { play } from './sfx.js';
import { makeBoard, arrow, avatar, captured, Chess, sanMap, bindSan } from './board.js';
import { threatLines } from './san.js';
import { makeOwl } from './owl.js';
import { confetti } from './fx.js';

const TOP = {
  opening: { name: 'Opening', text: 'Dua belas langkah pertama: kembangkan buah dan hindari jebakan.' },
  middlegame: { name: 'Mid game', text: 'Taktik dan rencana saat papan masih ramai.' },
  endgame: { name: 'Endgame', text: 'Raja aktif, pion bebas, dan ketelitian saat buah tinggal sedikit.' },
};
/** Batas pencarian sekali jalan, supaya pola yang jarang muncul tidak membuat semua game dianalisis sekaligus. */
const TRIES = 5;
const parse = (u) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });

async function menu(view, alive) {
  const d = await api('drills');
  if (!alive()) return;
  const count = (x, fresh) => (x.ready ? `${x.ready} soal baru` : fresh) + (x.solved ? ` · ${x.solved} terpecahkan` : '');
  const card = (k, name, text, note) => `<a class="pick" href="#/latihan/${k}"><b>${name}</b><span>${text}</span><small>${note}</small></a>`;
  const redo = [...Object.entries(TOP).map(([k, t]) => [k, t.name]), ['saya', 'Game saya']].filter(([k]) => d[k].again);
  view.innerHTML = `<div class="picks"><header><h1>Mau latihan apa?</h1><p>Opening, Mid game, dan Endgame diambil dari partai pemain papan atas Chess.com. Temukan langkah yang mereka lewatkan.</p></header>
  ${Object.entries(TOP).map(([k, t]) => card(k, t.name, t.text, count(d[k], 'Soal dicari saat dibuka'))).join('')}
  ${card('saya', 'Berdasarkan game saya', 'Perbaiki kesalahan dari game yang sudah kamu analisis.', count(d.saya, 'Soal dicari dari game berikutnya'))}
  ${redo.length ? `<p class="redo"><span>Ulangi soal lama:</span>${redo.map(([k, name]) => `<a href="#/latihan/${k}/ulang">${name} (${d[k].again})</a>`).join('')}</p>` : ''}</div>`;
}

export default async function practice(view, { id: kind, sub, alive }) {
  if (kind !== 'saya' && !Object.hasOwn(TOP, kind ?? '')) return menu(view, alive);
  /** `ulang` mengulang soal yang pernah dicoba. Tanpa itu isinya selalu soal baru. */
  const top = TOP[kind], again = sub === 'ulang', { solved, again: old = [], puzzles: fresh } = await api(top ? `puzzles/${kind}` : 'puzzles');
  /** `#/latihan/saya/{pola}` hanya melatih satu pola kesalahan dari halaman Pola. */
  const only = !top && !again && sub, fits = (p) => !only || p.motif === only, puzzles = again ? old : fresh.filter(fits), missed = new Set(old.map((p) => p.id));
  if (!alive()) return;
  let hunt = null, spare = TRIES, dry = false;
  /** Cari soal baru: di partai pemain top, atau dengan menganalisis satu game user. Panggilan bersamaan menumpang pencarian yang sama. */
  const more = () => {
    if (!hunt) { spare--; hunt = api('drill', { phase: kind }).then((r) => { const known = new Set(puzzles.map((p) => p.id)); puzzles.push(...r.puzzles.filter((p) => fits(p) && !known.has(p.id))); }, (e) => { dry = e.code === 'habis'; throw e; }).finally(() => { hunt = null; }); }
    return hunt;
  };
  /** Cari terus sampai soal nomor `n` ada. */
  const dig = async (n) => {
    for (spare = TRIES; puzzles.length <= n && alive();) {
      if (spare <= 0 && !hunt) throw new Error(`Belum ada ${only ? 'kesalahan seperti ini' : 'soal baru'} di ${TRIES} game yang baru diperiksa.`);
      await more();
    }
  };
  const looking = top ? 'Stockfish sedang memeriksa partai pemain papan atas Chess.com. Biasanya cukup beberapa detik.' : 'Stockfish sedang menganalisis game Chess.com-mu yang belum pernah diperiksa. Satu game bisa butuh semenit atau lebih.';
  const redo = () => (missed.size ? `<a class="btn ghost" href="#/latihan/${kind}/ulang">Ulangi soal lama (${missed.size})</a>` : '');
  if (!puzzles.length && again) { view.innerHTML = `<div class="empty"><h1>Belum ada yang perlu diulang</h1><p>Soal yang meleset dan soal lama yang sudah waktunya diulang akan terkumpul di sini.</p><a class="btn" href="#/latihan/${kind}">Latih soal baru</a><a class="linky" href="#/latihan">Pilih materi lain</a></div>`; return; }
  if (!puzzles.length) {
    view.innerHTML = `<div class="empty"><h1>Mencari soal baru</h1><p>${looking}</p><div class="load small"><i></i><i></i><i></i></div></div>`;
    try { await dig(0); } catch (e) {
      if (alive()) view.innerHTML = `<div class="empty"><h1>Belum dapat soal baru</h1><p>${esc(e.message)}</p>${dry ? '' : '<button class="btn" onclick="location.reload()">Cari lagi</button>'}${redo()}<a class="linky" href="#/${only ? 'pola' : 'latihan'}">${only ? 'Kembali ke Pola' : 'Pilih materi lain'}</a></div>`;
      return;
    }
    if (!alive()) return;
  }
  let i = 0, combo = 0, best = +(localStorage.getItem('combo') || 0), done = solved, failed = false, busy = 0, locked = false, answered = false, stored = false;
  /** Papan bebas: [posisi soal, jawaban atau langkah yang salah, percobaan...]. Null selama menunggu jawaban. `answered` = jawabannya sudah ada. */
  let trail = null;
  view.innerHTML = `<section class="stage"><div class="player foe"></div><div class="boardhost"></div><div class="player me"></div></section>
  <aside class="panel"><div class="drillbar"><a class="linky" href="#/${only ? 'pola' : 'latihan'}">${only ? 'Kembali ke Pola' : 'Ganti materi'}</a><b class="kind"></b></div><div class="score"><div class="combo"><b>0</b><span>combo</span></div><div><b class="sv">${done}</b><span>terpecahkan</span></div><div><b class="lf">${puzzles.length}</b><span>${again ? 'tersisa' : 'siap'}</span></div></div><div class="coachbox"></div><div class="body"><div class="actions"></div></div></aside>`;
  const board = makeBoard($('.boardhost', view), { onMove }), owl = makeOwl($('.coachbox', view)), unbind = bindSan(view, board), act = $('.actions', view);
  const btns = (h) => (act.innerHTML = h);
  const left = () => { $('.lf', view).textContent = Math.max(0, puzzles.length - i); };
  /** Siapkan soal berikutnya di belakang layar. Menganalisis game user lebih lama, jadi dimulai lebih awal. Gagal di sini tidak apa-apa: dicoba lagi saat soalnya habis. */
  const ahead = () => { if (!again && !dry && spare > 0 && puzzles.length - i <= (top ? 2 : 4)) more().then(() => { if (alive()) { left(); ahead(); } }, () => {}); };
  const pro = (p) => (p.color === 'w' ? p.game.white : p.game.black).name;
  /** Tiap pemain ditulis di sisi papannya sendiri, seperti di chess.com. Tanda giliran ada di baris pihak yang jalan. */
  function players(fen) {
    const p = puzzles[i], turn = fen.split(' ')[1];
    const who = (c) => (top ? p.game[c === 'w' ? 'white' : 'black'] : { name: c === p.color ? 'Kamu' : p.foe });
    const row = (c) => `${avatar(c)}<div class="pinfo"><b>${esc(who(c).name)}</b> <small>${who(c).rating ?? ''}</small>${captured(fen, c)}</div>${c === turn ? `<span class="turn">Giliran ${c === 'w' ? 'Putih' : 'Hitam'}</span>` : ''}`;
    $('.player.me', view).innerHTML = row(board.side); $('.player.foe', view).innerHTML = row(board.side === 'w' ? 'b' : 'w');
  }
  function load(fresh = true) {
    const p = puzzles[i]; busy++; locked = answered = false; trail = null; if (fresh) { failed = stored = false; spare = TRIES; }
    if (board.side !== p.color) board.flip();
    board.show(p.fen, { movable: true, effects: false, sound: false, arrows: [arrow(p.playedUci, 'old')] }); board.evalBar(0.5, '?');
    players(p.fen); $('.kind', view).textContent = `${top ? top.name : only ? 'Satu pola' : 'Game saya'}${again ? ' (ulangan)' : ''} · ${top ? p.game.type : p.type}`;
    owl.say({ title: `${icon(p.label, 24)}<strong>${top ? 'Kalahkan pemain top' : 'Perbaiki kesalahanmu'}</strong>`, text: top ? `Di sini ${pro(p)} main ${p.played}. Temukan langkah yang lebih baik!` : `Waktu itu kamu main ${p.played}. Sekarang temukan langkah yang lebih baik!`, mood: 'think' });
    btns('<button class="btn ghost" data-a="hint">Petunjuk</button><button class="btn ghost" data-a="show">Lihat jawaban</button><button class="btn ghost" data-a="skip">Lewati</button>'); left(); ahead();
  }
  function setCombo(n) { combo = n; const c = $('.combo', view); $('b', c).textContent = n; c.classList.toggle('hot', n >= 3); c.classList.remove('bump'); void c.offsetWidth; if (n) c.classList.add('bump'); if (n > best) { best = n; localStorage.setItem('combo', n); } }
  const after = (p) => new Chess(p.fen).move({ from: p.playedUci.slice(0, 2), to: p.playedUci.slice(2, 4), promotion: p.playedUci[4] }).after;
  const mapOf = (p) => (p.map ??= sanMap([{ id: 'played', fen: p.fen, san: [p.played], kind: 'old' }, { id: 'best', fen: p.fen, san: p.best.san, mine: true }, { id: 'reply', fen: after(p), san: p.reply.san, mine: false }, ...threatLines(p)], [{ fen: p.fen, kind: 'old' }]));
  const save = (ok) => { const { id } = puzzles[i]; stored = true; missed[ok ? 'delete' : 'add'](id); return api('progress', { id, ok }).catch((e) => toast(e.message)); };
  /** Buka papan untuk kedua warna, sesudah jawaban ada atau sesudah langkah salah. `tell` mengulang penjelasannya saat kembali ke sini. */
  function unlock(p, node, tell, done = true) {
    trail = [{ fen: p.fen }, { ...node, tell }]; locked = false; answered = done; paint();
    tell();
    if (done && failed) owl.extra.innerHTML = '<span class="down">Soal ini tersimpan di Ulangi soal lama.</span>';
  }
  /** Langkah paling awal yang boleh dituju Urungkan. Sebelum terjawab, posisi soal hanya dicapai lewat Coba lagi. */
  const base = () => (answered ? 1 : 2);
  function paint(effects = false) {
    const n = trail.at(-1), p = puzzles[i], c = n.check;
    board.show(n.fen, { movable: true, move: n.move && { ...n.move, label: c?.label ?? n.label }, sound: false, effects, arrows: n.arrows ?? (c?.loss > 0.05 && c.reply.uci ? [arrow(c.reply.uci, 'threat')] : []) });
    players(n.fen);
    if (c) board.evalBar(c.win, evalText(c.eval));
    else { const my = busy; api('eval', { fen: n.fen }).then((r) => { if (my === busy && alive()) board.evalBar(r.win, evalText(r.eval)); }, () => {}); }
    if (!answered) return btns('<button class="btn" data-a="retry">Coba lagi</button>' + (trail.length > base() ? '<button class="btn ghost" data-a="undo">Urungkan</button>' : '') + '<button class="btn ghost" data-a="show">Lihat jawaban</button><button class="btn ghost" data-a="skip">Lewati</button>');
    btns('<button class="btn" data-a="skip">Soal berikutnya</button>' + (trail.length > 1 ? '<button class="btn ghost" data-a="undo">Urungkan</button><button class="btn ghost" data-a="reset">Kembali ke soal</button>' : '') + link(p));
  }
  function describe() {
    const n = trail.at(-1), c = n.check;
    if (n.tell) return n.tell();
    if (!n.move) return owl.say({ title: '<strong>Posisi soal</strong>', text: 'Coba langkah apa saja untuk kedua warna. Percobaan di sini tidak dihitung.', mood: 'calm' });
    const from = trail.at(-2).fen, go = c.reply.san.slice(0, 4).join(' ');
    owl.say({ title: `${icon(c.label, 24)}<strong style="color:${LABELS[c.label].color}">${esc(c.san)}</strong><span>percobaan</span><em>${evalText(c.eval)}</em>`,
      text: !go ? (c.eval.winner ? 'Skakmat! Permainan selesai.' : 'Permainan selesai, remis.') : c.loss > 0.05 ? `Balasan terkuatnya ${go}. Lebih baik ${c.best.san[0]}.` : `Boleh juga! Engine melanjutkan dengan ${go}.`, mood: c.label,
      map: sanMap([{ id: 'best', fen: from, san: c.best.san, mine: true }, { id: 'reply', fen: n.fen, san: c.reply.san, mine: false }]) });
  }
  async function attempt(u) {
    const my = ++busy, from = trail.at(-1).fen, m = new Chess(from).move(parse(u)), move = { from: m.from, to: m.to, san: m.san, captured: m.captured };
    board.show(m.after, { move });
    owl.say({ title: `<strong>${esc(m.san)}</strong>`, text: 'Hmm, kucek dulu…', mood: 'think' });
    let check; try { check = await api('check', { fen: from, move: u }); } catch (e) { if (my === busy && alive()) { toast(e.message); paint(); describe(); } return; }
    if (my !== busy || !alive()) return;
    trail.push({ fen: m.after, move, check }); paint(true); describe();
  }
  async function onMove(u) {
    if (trail) return attempt(u);
    if (locked) return; locked = true;
    const p = puzzles[i], my = ++busy, m = new Chess(p.fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    board.show(m.after, { move: { from: m.from, to: m.to, san: m.san, captured: m.captured } });
    owl.say({ title: `<strong>${esc(m.san)}</strong>`, text: 'Hmm, kucek dulu…', mood: 'think' });
    let c; try { c = await api('check', { fen: p.fen, move: u }); } catch (e) { if (my === busy && alive()) { toast(e.message); load(false); } return; }
    if (my !== busy || !alive()) return;
    const right = c.loss <= 0.04 && c.san !== p.played;
    board.show(m.after, { move: { ...m, label: c.label }, sound: false, arrows: c.loss > 0.04 && c.reply.uci ? [arrow(c.reply.uci, 'threat')] : [] }); board.evalBar(c.win, evalText(c.eval));
    if (right) {
      if (!failed) { setCombo(combo + 1); play('combo', combo); $('.sv', view).textContent = ++done; if (combo % 5 === 0) confetti(); }
      save(!failed);
      const mood = combo >= 3 ? 'wow' : 'happy';
      unlock(p, { fen: m.after, move: { from: m.from, to: m.to, san: m.san, captured: m.captured }, check: c }, () => owl.say({ title: `${icon(c.label, 24)}<strong>${esc(c.san)}, mantap!</strong>`, text: (c.san === p.best.san[0] ? '' : `${c.san} juga bekerja; pilihan utama Stockfish ${p.best.san[0]}. `) + why(p), tip: p.tip, by: p.by, map: mapOf(p), mood }));
    } else {
      play('wrong'); if (!failed) save(false); failed = true; setCombo(0);
      // Langkahnya dibiarkan di papan supaya akibatnya bisa dilihat dan dimainkan. Langkah terbaiknya tidak disebut.
      const go = c.reply.san.slice(0, 3).join(' '), same = c.san !== p.played ? '' : top ? `Itu langkah yang dimainkan ${pro(p)}. ` : 'Itu langkah yang sama seperti di gamemu. ';
      unlock(p, { fen: m.after, move: { from: m.from, to: m.to, san: m.san, captured: m.captured }, check: c, arrows: c.reply.uci ? [arrow(c.reply.uci, 'threat')] : [] }, () => owl.say({ title: `<strong>${esc(c.san)} belum tepat</strong><em>${evalText(c.eval)}</em>`,
        text: same + (go ? `Lawan bisa menjawab ${go}. Mainkan lanjutannya di papan untuk melihat akibatnya, atau coba lagi.` : 'Permainan langsung selesai, remis.'), mood: 'worry', map: sanMap([{ id: 'reply', fen: m.after, san: c.reply.san, mine: false }]) }), false);
    }
  }
  const why = (p) => (top ? `Di partainya, ${pro(p)} main ${p.played}. ` : '') + p.why;
  const link = (p) => { if (top) return /^https:\/\/www\.chess\.com\//.test(p.game.url) ? `<a class="btn ghost" href="${esc(p.game.url)}" target="_blank" rel="noopener">Buka di Chess.com</a>` : ''; const [g, n] = p.id.split(':'); return `<a class="btn ghost" href="#/review/${g}/${n}">Buka di game</a>`; };
  const bestOf = (p) => p.best;
  const ACT = {
    async hint() { const p = puzzles[i], my = busy; failed = true; const b = await bestOf(p); if (my === busy) { board.shapes([{ orig: b.uci.slice(0, 2), brush: 'green' }]); play('click'); owl.say({ title: '<strong>Petunjuk</strong>', text: `Coba gerakkan buah di ${b.uci.slice(0, 2)}.`, mood: 'think' }); } },
    async show() { const p = puzzles[i], my = ++busy; locked = true; if (!failed) save(false); failed = true; setCombo(0); const b = await bestOf(p); if (my !== busy) return; const m = new Chess(p.fen).move(parse(b.uci));
      unlock(p, { fen: m.after, move: { from: m.from, to: m.to, san: m.san, captured: m.captured }, label: 'best', arrows: [arrow(b.uci)] }, () => owl.say({ title: `${icon('best', 24)}<strong>${esc(b.san[0])}</strong>`, text: why(p), tip: p.tip, by: p.by, map: mapOf(p), mood: 'calm' })); },
    retry() { load(false); },
    undo() { if (trail?.length > base()) { busy++; trail.pop(); paint(); describe(); } },
    reset() { if (trail) { busy++; trail.length = 1; paint(); describe(); } },
    async skip() {
      // Yang dilewati ikut masuk ulangan, supaya tidak muncul lagi sebagai soal baru.
      if (!stored && !again) save(false);
      i++; left();
      if (i < puzzles.length) return load();
      if (again) { confetti(); play('fanfare'); board.destroy(); view.innerHTML = `<div class="empty"><h1>Ulangan selesai!</h1><p>Combo terbaikmu ${best}. Soal yang masih meleset bisa kamu ulangi lagi kapan saja.</p><a class="btn" href="#/latihan/${kind}">Latih soal baru</a><a class="linky" href="#/latihan">Pilih materi lain</a></div>`; return; }
      const my = ++busy; trail = null; locked = true; btns('');
      board.show(board.fen, { effects: false, sound: false });
      owl.say({ title: '<strong>Mencari soal baru</strong>', text: looking, mood: 'think' });
      try { await dig(i); } catch (e) {
        if (my !== busy || !alive()) return;
        i--; owl.say({ title: '<strong>Belum dapat soal baru</strong>', text: e.message, mood: 'worry' });
        return btns((dry ? '' : '<button class="btn" data-a="skip">Cari lagi</button>') + redo() + '<a class="btn ghost" href="#/latihan">Pilih materi lain</a>');
      }
      if (my === busy && alive()) load();
    },
  };
  const onClick = (e) => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a]()?.catch((x) => toast(x.message)); };
  view.addEventListener('click', onClick); load();
  return () => { busy++; unbind(); view.removeEventListener('click', onClick); board.destroy(); };
}
