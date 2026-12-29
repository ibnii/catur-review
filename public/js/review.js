import { $, $$, esc, api, toast, countUp, evalText, sleep } from './util.js';
import { icon, LABELS, ORDER, UI } from './icons.js';
import { play } from './sfx.js';
import { makeBoard, arrow, captured, avatar, Chess, sanMap, linkSan, bindSan } from './board.js';
import { waiting } from './waiting.js';
import { runLine } from './line.js';
import { threatLines } from './san.js';
import { makeOwl } from './owl.js';
import { makeTree, addMove, anchor, tip, movesHtml } from './tree.js';
import { confetti } from './fx.js';

const BAD = ['inaccuracy', 'mistake', 'miss', 'blunder'];
const PHASE = { opening: 'Opening', middlegame: 'Middlegame', endgame: 'Endgame' };
let coachDown = null;
// Fokus terakhir dipindahkan dengan Tab? `:focus-visible` tidak cukup: sesudah klik mouse ia ikut menyala begitu tombol keyboard ditekan.
let tabbed = false;
addEventListener('keydown', (e) => { if (e.key === 'Tab') tabbed = true; }, true);
addEventListener('pointerdown', () => { tabbed = false; }, true);

export default async function review(view, { id, ply, alive }) {
  let data = await api('review/' + id);
  if (!alive()) return;
  if (!data) { data = await waiting(view, id, alive); if (!alive() || !data) return; }
  return mount(view, data, ply, alive);
}

function mount(view, data, startPly, alive) {
  const { game, review } = data, rows = review.rows, me = game.color, foe = me === 'w' ? 'b' : 'w';
  const S = { w: review.white, b: review.black };
  // Game orang lain: tidak ada "kamu", jadi kedua pemain disebut namanya dan momen keduanya sama pentingnya.
  const guest = game.src === 'lain', nameOf = (c) => (c === me ? game.me : game.foe).name;
  let cur = 0, auto = null, mode = 'game', busy = 0, asking = false;
  // at = posisi yang sedang dilihat, di game maupun di variasi. cur = nomor langkah game tempat posisi itu berada atau bercabang.
  const tree = makeTree(review.startFen, rows);
  let at = tree.root;
  view.innerHTML = `<section class="stage"><div class="player foe"></div><div class="boardhost"></div><div class="player me"></div></section>
  <aside class="panel"><div class="mid"><div class="coachbox"></div><div class="body"></div></div>
  <div class="graph"></div>
  <div class="ctrl"><button data-a="first" aria-label="Awal">${UI.first}</button><button data-a="prev" aria-label="Mundur">${UI.prev}</button><button data-a="auto" aria-label="Putar otomatis" class="big">${UI.play}</button><button data-a="next" aria-label="Maju">${UI.next}</button><button data-a="last" aria-label="Akhir">${UI.last}</button><button data-a="flip">${UI.flip}<span></span></button></div></aside>`;
  const board = makeBoard($('.boardhost', view), { orientation: me, onMove }), owl = makeOwl($('.coachbox', view)), body = $('.body', view);

  const unbind = bindSan(view, board);
  /** Tombol balik menyebut sisi yang akan dituju. Teksnya terlihat di ringkasan; di deretan kontrol cukup ikonnya. */
  function flipLabel() {
    const b = $('[data-a=flip]', view), t = `Lihat dari sisi ${board.side === 'w' ? 'Hitam' : 'Putih'}`;
    $('span', b).textContent = t; b.setAttribute('aria-label', t); b.title = `${t} (F)`;
  }
  flipLabel();
  // Panah hijau = langkah yang seharusnya dimainkan; muncul di setiap langkah yang bukan pilihan terbaik.
  const shouldBe = (r) => (r && !r.isBest && !['book', 'forced'].includes(r.label) && r.over !== 'mate' && r.best.uci ? [arrow(r.best.uci)] : []);
  const mapOf = (r) => (r.map ??= sanMap([...(r.isBest ? [] : [{ id: 'played', fen: r.fenBefore, san: [r.san], kind: 'old' }]), { id: 'best', fen: r.fenBefore, san: r.best.san, mine: true }, { id: 'reply', fen: r.fen, san: r.reply.san, mine: false }, ...threatLines(r)], [{ fen: r.fenBefore, kind: 'old' }, { fen: r.fen, kind: 'threat' }]));
  const mapCheck = (c, from, after) => sanMap([{ id: 'reply', fen: after, san: c.reply.san, mine: false }, { id: 'best', fen: from, san: c.best.san, mine: true }, { id: 'played', fen: from, san: [c.san], kind: 'old' }]);

  function players() {
    const c = board.side, row = (color) => {
      const p = color === me ? game.me : game.foe, r = [...rows.slice(0, cur)].reverse().find((x) => x.color === color && x.clock !== null);
      return `${avatar(color)}<div class="pinfo"><b>${esc(p.name)}</b> <small>${p.rating ?? ''}</small>${captured(at.fen, color)}</div>${r ? `<time class="${r.clock < 30 ? 'low' : ''}">${Math.floor(r.clock / 60)}:${String(Math.floor(r.clock % 60)).padStart(2, '0')}</time>` : ''}`;
    };
    $('.player.me', view).innerHTML = row(c); $('.player.foe', view).innerHTML = row(c === 'w' ? 'b' : 'w');
  }

  // ---------- grafik ----------
  const W = 600, H = 92, X = (i) => (i / Math.max(1, rows.length)) * W, Y = (w) => H - w * H;
  const wins = [0.5, ...rows.map((r) => r.win)];
  $('.graph', view).innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Grafik peluang menang Putih"><path class="area" d="M0 ${H}${wins.map((w, i) => `L${X(i)} ${Y(w)}`).join('')}L${W} ${H}z"/><path class="mid" d="M0 ${H / 2}H${W}"/></svg>${rows.map((r) => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(r.label) ? `<i class="dot" style="left:${X(r.ply) / W * 100}%;top:${Y(r.win) / H * 100}%;background:${LABELS[r.label].color}"></i>` : '').join('')}<b class="cursor"></b>`;
  $('.graph', view).onclick = (e) => { const b = e.currentTarget.getBoundingClientRect(); startWalk(); go(Math.round(((e.clientX - b.left) / b.width) * rows.length)); };

  // ---------- ringkasan ----------
  function summary() {
    stop(); mode = 'summary'; busy++; at = tree.root; cur = 0; players();
    board.show(review.startFen, { effects: false }); board.evalBar(0.5, '0.0'); cursor();
    const mine = S[me], theirs = S[foe];
    const ring = (s, who) => `<div class="ringstat"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><circle class="v" cx="40" cy="40" r="34" pathLength="100" style="--v:${s.accuracy ?? 0}"/></svg><b data-n="${s.accuracy ?? 0}">0</b><span>${esc(who)}</span></div>`;
    const phase = Object.entries(PHASE).filter(([k]) => mine.phases[k] !== null || theirs.phases[k] !== null);
    body.innerHTML = `<div class="sum"><div class="rings">${ring(mine, guest ? nameOf(me) : 'Kamu')}<div class="vs"><small>Akurasi</small>${esc(review.opening?.name ?? game.opening)}</div>${ring(theirs, game.foe.name)}</div>
    <table class="tally"><tbody>${ORDER.filter((l) => l !== 'forced' || mine.counts[l] || theirs.counts[l]).map((l, i) => `<tr style="--i:${i}"><td><button data-l="${l}" data-c="${me}" ${mine.counts[l] ? '' : 'disabled'} style="color:${LABELS[l].color}">${mine.counts[l] ?? 0}</button></td><th>${icon(l, 24)}<span>${LABELS[l].name}</span></th><td><button data-l="${l}" data-c="${foe}" ${theirs.counts[l] ? '' : 'disabled'} style="color:${LABELS[l].color}">${theirs.counts[l] ?? 0}</button></td></tr>`).join('')}
    ${phase.map(([k, n]) => `<tr class="ph"><td>${mine.phases[k] ?? '–'}</td><th>${n}</th><td>${theirs.phases[k] ?? '–'}</td></tr>`).join('')}</tbody></table>
    <button class="btn wide" id="start">Mulai review</button></div>`;
    $$('[data-n]', body).forEach((e) => countUp(e, +e.dataset.n));
    $('#start', body).onclick = () => { startWalk(); go(1); };
    $$('.tally button', body).forEach((b) => (b.onclick = () => { const r = rows.find((x) => x.label === b.dataset.l && x.color === b.dataset.c); startWalk(); go(r.ply); }));
    const res = !game.result ? 'Hasil tidak tercatat' : guest && game.result !== 'draw' ? `${esc(nameOf(game.result === 'win' ? me : foe))} menang` : { win: 'Kamu menang', loss: 'Kamu kalah', draw: 'Hasilnya remis' }[game.result];
    owl.say({ title: `<strong>${res}</strong>`, by: data.summary ? 'claude' : null, mood: guest ? 'calm' : game.result === 'win' ? 'best' : game.result === 'loss' ? 'worry' : 'calm', text: data.summary ?? data.brief ?? `${res}.` }).then(() => coachChip());
    if (game.result === 'win' && !guest) setTimeout(() => alive() && mode === 'summary' && confetti(), 500);
  }
  function coachChip() {
    if (!alive()) return;
    if (asking) { owl.extra.innerHTML = '<div class="down">Menghubungi Claude…</div>'; return; }
    if (!coachDown && data.auto === false && !data.coached) { owl.extra.innerHTML = `<div class="down"><button class="linky" data-a="claude">${data.summary ? 'Perbarui penjelasan Claude' : 'Minta Claude menjelaskan game ini'}</button> (memakai kuota)</div>`; return; }
    if (!coachDown) return;
    owl.extra.innerHTML = `<div class="down"><b>Pelatih Claude belum aktif.</b> ${esc(coachDown)} Sementara ini penjelasan dibuat dari data Stockfish. <button class="linky">Coba lagi</button></div>`;
    $('.linky', owl.extra).onclick = () => { coachDown = null; askCoach(true); coachChip(); };
  }
  async function askCoach(retry = false) {
    if (data.coached || coachDown) return;
    asking = data.auto === false || retry;
    try {
      const r = await api('coach/' + game.id, { retry }).finally(() => { asking = false; }), texts = Object.values(r.moves); merge(r); data.coached = true;
      // Game tanpa momen penting tidak punya apa pun yang baru untuk ditampilkan.
      if (!alive() || !(texts.length || r.summary)) return;
      if (r.coached === false) toast('Sebagian penjelasan belum selesai. Dicoba lagi saat game ini dibuka lagi.');
      else if (texts.some((m) => m.by === 'claude')) toast('Penjelasan dari Claude sudah siap.');
      mode === 'summary' ? summary() : mode === 'game' && explain();
    }
    catch (e) { coachDown = e.message; if (alive() && mode === 'summary') coachChip(); }
  }
  const merge = (r) => { for (const k in r.moves) if (rows[k - 1]) rows[k - 1].coach = r.moves[k]; data.summary = r.summary; };

  // ---------- jalan langkah demi langkah ----------
  function startWalk() {
    if ($('.moves', body)) return;
    mode = 'game';
    body.innerHTML = '<div class="actions"></div><div class="lines"></div><ol class="moves tree"></ol>';
    $('.moves', body).onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { stop(); select(tree.nodes[+b.dataset.n]); } };
    list();
  }
  function list() { const box = $('.moves', body); if (box) { box.innerHTML = movesHtml(tree); cursor(); } }
  function cursor() {
    $('.cursor', view).style.left = X(cur) / W * 100 + '%';
    $$('.moves button', body).forEach((b) => b.classList.toggle('on', +b.dataset.n === at.id));
    const on = $('.moves .on', body), box = $('.moves', body);
    if (on) box.scrollTop += on.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + 16;
  }
  const go = (n) => select(tree.main[Math.max(0, Math.min(rows.length, n))]);
  const winOf = (n) => (n.main ? n.move : n.res);
  /** Gambar posisi di papan. Langkah variasi yang belum dinilai belum bisa dilanjutkan. */
  function paint(n, { effects = false, sound = false } = {}) {
    const r = winOf(n), arrows = n.main ? shouldBe(r) : r && r.label !== 'best' && r.best.uci ? [arrow(r.best.uci)] : [];
    board.show(n.fen, { move: n.move ?? undefined, movable: n.main || !!r, effects, sound, arrows });
    if (r) board.evalBar(r.win, evalText(r.eval)); else if (!n.parent) board.evalBar(0.5, '0.0');
  }
  function select(n) {
    const forward = n.parent === at, moved = n !== at; busy++;
    at = n; cur = anchor(n).ply; mode = n.main ? 'game' : 'explore'; players(); cursor();
    history.replaceState(null, '', `#/review/${game.id}${cur ? '/' + cur : ''}`);
    paint(n, { effects: forward, sound: moved }); $('.mid', view).scrollTop = 0;
    if (!n.main) return tried(n);
    const r = n.move; actions(r);
    if (!r) return owl.say({ title: 'Posisi awal', text: 'Tekan panah kanan untuk mulai, atau spasi untuk memutar otomatis.' });
    explain();
    if (r.san.includes('#') && (guest || r.color === me) && forward) confetti();
  }
  /** Langkah yang dicoba sendiri: dinilai Stockfish sekali, lalu hasilnya disimpan di cabangnya. */
  async function tried(n) {
    const my = busy, title = `<strong>${esc(n.move.san)}</strong>`;
    tools(n);
    if (!n.res) {
      owl.say({ title, text: 'Hmm, kucek dulu…', mood: 'think' });
      try { await judge(n); } catch (e) {
        if (my !== busy || !alive()) return;
        board.show(n.fen, { move: n.move, movable: true, effects: false, sound: false });
        return owl.say({ title, text: `Langkah ini belum bisa dinilai. ${e.message}`, mood: 'worry' });
      }
      if (!alive()) return;
      list();
      if (my !== busy) return;
      paint(n, { effects: true }); tools(n);
    }
    const c = n.res;
    owl.say({ title: `${icon(c.label, 24)}<strong style="color:${LABELS[c.label].color}">${esc(c.san)}</strong><span>variasi kamu</span><em>${evalText(c.eval)}</em>`, text: c.loss > 0.05 ? `Balasan terkuatnya ${c.reply.san.slice(0, 4).join(' ')}. Lebih baik ${c.best.san[0]}.` : `Boleh juga! ${c.reply.san.length ? `Engine melanjutkan dengan ${c.reply.san.slice(0, 4).join(' ')}.` : ''}`, mood: c.label, map: mapCheck(c, n.parent.fen, n.fen) });
  }
  const judge = (n) => (n.job ??= api('check', { fen: n.parent.fen, move: n.move.uci }).then((c) => { n.res = c; n.move.label = c.label; }).finally(() => { n.job = null; }));
  function tools(n) {
    const c = n.res, map = c && mapCheck(c, n.parent.fen, n.fen), row = (name, san, id) => (san.length ? `<div><small>${name}</small>${linkSan(esc(san.join(' ')), map, id)}</div>` : '');
    $('.actions', body).innerHTML = '<button class="btn" data-a="prev">Urungkan langkah</button><button class="btn ghost" data-a="back">Kembali ke game</button>';
    $('.lines', body).innerHTML = (c ? (c.label === 'best' ? '' : row('Terbaik di posisi ini', c.best.san, 'best')) + row(`Balasan setelah ${esc(c.san)}`, c.reply.san, 'reply') : '') + '<footer><button class="linky" data-a="sum">Ringkasan</button></footer>';
  }
  function explain() {
    const r = rows[cur - 1]; if (!r) return;
    owl.say({ title: `${icon(r.label, 24)}<strong style="color:${LABELS[r.label].color}">${esc(r.san)}</strong><span>${r.label === 'book' ? 'langkah teori' : LABELS[r.label].name}</span><em>${evalText(r.eval)}</em>`, text: r.coach.text, tip: r.coach.lesson, mood: r.label, by: r.coach.by, map: mapOf(r) });
  }
  function actions(r) {
    const a = $('.actions', body); if (!a) return;
    const more = rows.some((x) => x.ply > cur && key(x));
    a.innerHTML = (r && BAD.includes(r.label) ? `<button class="btn" data-a="retry">Cari langkah lebih baik</button>` : '')
      + (r?.reply.pv.length && BAD.includes(r.label) ? '<button class="btn ghost" data-a="punish">Lihat hukumannya</button>' : '')
      + (r && !r.isBest && r.label !== 'book' ? '<button class="btn ghost" data-a="best">Putar langkah terbaik</button>' : '')
      + (more ? '<button class="btn ghost" data-a="key">Momen penting berikutnya</button>' : '')
      + (r && data.claude !== false && r.coach.by !== 'claude' && r.label !== 'book' ? '<button class="btn ghost" data-a="ask">Tanya Claude</button>' : '');
    const l = $('.lines', body);
    l.innerHTML = r && !r.over ? `<div><small>Terbaik di posisi ini</small>${linkSan(esc(r.best.san.join(' ')), mapOf(r), 'best')}</div>${!r.isBest ? `<div><small>Balasan setelah ${esc(r.san)}</small>${linkSan(esc(r.reply.san.join(' ')), mapOf(r), 'reply')}</div>` : ''}<footer><span>Kedalaman ${r.depth}${r.spent !== null ? ` · dipikir ${r.spent < 10 ? r.spent.toFixed(1) : Math.round(r.spent)} dtk` : ''}</span><button class="linky" data-a="sum">Ringkasan</button></footer>` : '<footer><button class="linky" data-a="sum">Ringkasan</button></footer>';
  }
  const key = (r) => ['brilliant', 'great', 'miss', 'mistake', 'blunder'].includes(r.label) && (guest || r.color === me || r.label === 'blunder' || r.label === 'brilliant');

  // Memutar varian engine di papan, langkah demi langkah.
  async function playLine(fen, pv, title, text, last) {
    stop(); mode = 'line'; const my = ++busy;
    owl.say({ title: `<strong>${title}</strong>`, text, mood: 'think' });
    if (!await runLine(board, { fen, pv, last, running: () => my === busy && alive() })) return;
    owl.extra.innerHTML = '<button class="btn">Kembali ke game</button>'; $('.btn', owl.extra).onclick = () => select(at);
  }
  function retry() {
    const r = rows[cur - 1]; stop(); busy++; mode = 'retry';
    board.show(r.fenBefore, { movable: true, effects: false, arrows: [arrow(r.uci, 'old')] }); board.evalBar(0.5, '?');
    owl.say({ title: '<strong>Giliranmu lagi</strong>', text: `Di sini ${guest ? nameOf(r.color) : r.color === me ? 'kamu' : 'lawanmu'} main ${r.san}. Seret buah di papan dan temukan langkah yang lebih kuat.`, mood: 'think' });
    $('.actions', body).innerHTML = '<button class="btn ghost" data-a="hint">Beri petunjuk</button><button class="btn ghost" data-a="giveup">Tunjukkan jawabannya</button>'; $('.lines', body).innerHTML = '';
  }
  async function onMove(u) {
    const from = board.fen, my = ++busy, wasRetry = mode === 'retry'; stop();
    const m = new Chess(from).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }), was = rows[cur - 1];
    if (!wasRetry) { startWalk(); const size = tree.nodes.length, next = addMove(at, m); if (tree.nodes.length > size) list(); return select(next); }
    board.show(m.after, { move: { from: m.from, to: m.to, san: m.san, captured: m.captured } });
    owl.say({ title: `<strong>${esc(m.san)}</strong>`, text: 'Hmm, kucek dulu…', mood: 'think' });
    let c; try { c = await api('check', { fen: from, move: u }); } catch (e) { if (my === busy && alive()) { toast(e.message); select(at); } return; }
    if (my !== busy || !alive()) return;
    board.show(m.after, { move: { ...m, label: c.label }, sound: false, arrows: c.loss > 0.05 ? [arrow(c.reply.uci, 'threat')] : [] }); board.evalBar(c.win, evalText(c.eval));
    if (c.loss <= 0.05) { owl.say({ title: `${icon(c.label, 24)}<strong>${esc(c.san)}, betul!</strong>`, text: (c.san === was.best.san[0] ? '' : `${c.san} juga bekerja; pilihan utama Stockfish ${was.best.san[0]}. `) + was.coach.text, tip: was.coach.lesson, by: was.coach.by, map: mapOf(was), mood: 'best' }); $('.actions', body).innerHTML = '<button class="btn" data-a="next">Lanjut</button>'; }
    else { play('wrong'); owl.say({ title: `<strong>${esc(c.san)} belum tepat</strong>`, text: c.reply.san.length ? `Lawan punya ${c.reply.san.slice(0, 3).join(' ')}. Coba lagi!` : 'Coba cari ide lain.', mood: 'worry', map: mapCheck(c, from, m.after) }); await sleep(2200); if (my === busy && alive()) retry(); }
  }

  const stop = () => { clearInterval(auto); auto = null; const b = $('[data-a=auto]', view); if (b) { b.innerHTML = UI.play; b.setAttribute('aria-label', 'Putar otomatis'); } };
  const walking = () => mode === 'game' || mode === 'explore';
  const ACT = {
    first: () => { stop(); startWalk(); go(0); },
    // Selagi varian engine atau "coba lagi" tampil, mundur berarti kembali ke posisi yang sedang dilihat.
    prev: () => { stop(); const on = walking(); startWalk(); select(on && at.parent ? at.parent : at); },
    next: () => { stop(); const from = mode; startWalk(); if (from === 'line') return select(at); if (at.kids[0]) select(at.kids[0]); else if (!walking()) select(at); },
    last: () => { stop(); startWalk(); const end = tip(at); at.main || end === at ? go(rows.length) : select(end); },
    back: () => { stop(); select(anchor(at)); },
    auto: () => {
      if (auto) return stop(); startWalk();
      const next = () => (at.main ? tree.main[at.ply + 1] : at.kids[0]);
      if (!next()) at = at.main ? tree.root : anchor(at);
      if (!next()) return select(at);
      select(next()); auto = setInterval(() => (next() ? select(next()) : stop()), 2100); $('[data-a=auto]', view).innerHTML = UI.pause; $('[data-a=auto]', view).setAttribute('aria-label', 'Jeda');
    },
    flip: () => { board.flip(); flipLabel(); play('click'); if (mode === 'summary') { board.show(review.startFen, { effects: false }); board.evalBar(0.5, '0.0'); players(); } else if (walking()) { paint(at); players(); } else select(at); },
    key: () => { stop(); startWalk(); const r = rows.find((x) => x.ply > cur && key(x)); r ? go(r.ply) : toast('Tidak ada momen penting lagi.'); },
    claude: () => { askCoach(); coachChip(); },
    retry, sum: () => summary(), best: () => { const r = rows[cur - 1]; playLine(r.fenBefore, r.best.pv, `Ide ${esc(r.best.san[0])}`, `Seharusnya ${r.best.san.slice(0, 6).join(' ')}.`); },
    punish: () => { const r = rows[cur - 1]; playLine(r.fen, r.reply.pv, `Setelah ${esc(r.san)}`, `${guest ? nameOf(r.color === 'w' ? 'b' : 'w') : 'Lawan'} membalas ${r.reply.san.slice(0, 6).join(' ')}.`, r); },
    hint: () => { const r = rows[cur - 1]; board.shapes([{ orig: r.best.uci.slice(0, 2), brush: 'green' }]); play('click'); },
    giveup: () => ACT.best(),
    ask: async (b) => { const p = cur; b.disabled = true; b.textContent = 'Claude sedang berpikir…'; try { merge(await api('coach/' + game.id, { plies: [p] })); if (alive() && cur === p && mode === 'game') { explain(); actions(rows[p - 1]); } } catch (e) { toast(e.message); b.disabled = false; b.textContent = 'Tanya Claude'; } },
  };
  view.addEventListener('click', onClick);
  function onClick(e) { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a](b); }
  function onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT/.test(e.target.tagName)) return;
    // Tombol yang dipilih dengan Tab ditekan dengan Spasi, seperti di halaman lain. Sesudah klik mouse, Spasi tetap memutar game.
    if (e.key === ' ' && tabbed && e.target.matches('button, a')) return;
    const k = { ArrowRight: 'next', ArrowLeft: 'prev', ArrowUp: 'first', ArrowDown: 'last', ' ': 'auto', n: 'key', f: 'flip' }[e.key];
    if (k) { e.preventDefault(); ACT[k](); }
  }
  addEventListener('keydown', onKey);
  if (startPly) { startWalk(); const n = Math.min(rows.length, startPly); at = tree.main[n - 1] ?? tree.root; go(n); } else summary();
  if (data.auto !== false) askCoach();
  return () => { stop(); busy++; unbind(); removeEventListener('keydown', onKey); view.removeEventListener('click', onClick); board.destroy(); };
}
