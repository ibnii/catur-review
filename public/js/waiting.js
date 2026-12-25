// Layar tunggu analisis: game diputar ulang di papan mengikuti posisi yang sudah dihitung, dan Owi mengomentari grafiknya.
import { $, $$, esc, api, evalText } from './util.js';
import { play } from './sfx.js';
import { makeBoard, captured, avatar } from './board.js';
import { makeOwl } from './owl.js';
import { calm } from './fx.js';
import { turning } from './swing.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const TIPS = [
  'Sambil menunggu: ingat-ingat, di langkah berapa kamu paling ragu? Nanti kita cocokkan.',
  'Sebelum melangkah, cek tiga hal: skak, tangkapan, dan ancaman. Punyamu dan punya lawan.',
  'Coba tebak akurasimu di game ini. Sebentar lagi ketahuan!',
  'Kalau sedang unggul material, tukar perwira. Kalau tertinggal, simpan perwiramu.',
  'Menurutmu siapa yang lebih banyak salah, kamu atau lawanmu?',
];
/** Untuk game orang lain: pembaca menonton, bukan bermain. */
const GUEST_TIPS = [TIPS[3], 'Coba tebak akurasi kedua pemain. Sebentar lagi ketahuan!', 'Menurutmu siapa yang lebih banyak salah di game ini?', 'Sambil menonton, tebak dulu langkah berikutnya sebelum muncul di papan.'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export function waiting(view, id, alive) {
  view.innerHTML = `<section class="stage"><div class="player foe"></div><div class="boardhost"></div><div class="player me"></div></section>
  <aside class="panel wait"><div class="coachbox"></div><div class="eqbox"><div class="now" aria-hidden="true"></div><div class="eq" aria-hidden="true"></div><div class="prog"><i></i></div><p class="num">Menyiapkan Stockfish…</p></div></aside>`;
  const board = makeBoard($('.boardhost', view)), owl = makeOwl($('.coachbox', view)), eq = $('.eq', view), num = $('.num', view), bar = $('.prog i', view);
  let game = null, moves = [], pos = [], count = 0, at = 0, timer, spoke = 0, over = false, tips = [], probe = [];
  board.show(START, { effects: false, sound: false }); board.evalBar(0.5, '0.0');
  owl.say({ title: 'Sebentar ya', text: 'Aku putar ulang gamemu bersama Stockfish. Batang naik kalau Putih unggul. Merah berarti kamu terpeleset, hijau berarti lawanmu.', mood: 'think' }); spoke = Date.now() + 1500;

  const guest = () => game?.src === 'lain';
  const moveName = (ply) => `${Math.ceil(ply / 2)}${ply % 2 ? '.' : '…'} ${moves[ply - 1].san}`;
  function say(title, text, mood) { spoke = Date.now(); owl.say({ title: `<strong>${title}</strong>`, text, mood }); }
  function begin(e) {
    ({ game, moves } = e);
    if (game.color === 'b') board.flip();
    if (guest()) { owl.say({ title: 'Sebentar ya', text: `Aku putar ulang game ${game.me.name} lawan ${game.foe.name} bersama Stockfish. Batang naik kalau Putih unggul. Merah berarti salah satu pemain terpeleset.`, mood: 'think' }); spoke = Date.now() + 1500; }
    eq.innerHTML = Array.from({ length: e.total }, (_, i) => `<i style="--i:${i}"></i>`).join('');
    draw(0);
  }
  function draw(ply, quiet) {
    const m = moves[ply - 1], fen = m?.fen ?? START, p = pos[ply];
    board.show(fen, { move: m, effects: !quiet && !calm.matches, sound: false });
    if (p) board.evalBar(p.win, evalText(p.eval));
    const row = (c) => { const who = c === game.color ? game.me : game.foe; return `${avatar(c)}<div class="pinfo"><b>${esc(who.name)}</b> <small>${who.rating ?? ''}</small>${captured(fen, c)}</div>`; };
    $('.player.me', view).innerHTML = row(board.side); $('.player.foe', view).innerHTML = row(board.side === 'w' ? 'b' : 'w');
    $('.now', view).textContent = ply ? moveName(ply) : 'Posisi awal';
    $$('.on', eq).forEach((x) => x.classList.remove('on')); eq.children[ply]?.classList.add('on');
  }
  /** Komentar hanya dari angka yang sudah dihitung; labelnya baru pasti setelah analisis selesai. */
  function react(ply) {
    const t = turning(pos[ply - 1].win, pos[ply].win, ply % 2 ? 'w' : 'b', guest() ? (ply % 2 ? 'w' : 'b') : game.color);
    if (!t) return;
    eq.children[ply].classList.add(t === 'slip' ? 'bad' : 'good');
    if (Date.now() - spoke < 2600) return;
    const san = esc(moveName(ply));
    if (guest()) { const who = (ply % 2 ? game.me : game.foe).name; return say(san, pick([`${who} terpeleset di sini. Kamu lihat kenapa?`, `Grafiknya berbalik setelah langkah ${who} ini. Nanti kita bedah.`, `Ada yang lepas dari ${who} di sini. Kucatat dulu.`]), 'worry'); }
    if (t === 'slip') say(san, pick(['Aduh, grafiknya bergeser ke arah lawan. Nanti kita bedah kenapa.', 'Hmm, di sini posisimu goyah. Kucatat dulu.', 'Oh! Ada yang terlepas di sini. Kamu sadar waktu itu?']), 'worry');
    else say(san, pick(['Lawanmu terpeleset! Kamu lihat peluangnya waktu itu?', 'Wah, langkah lawan ini menguntungkanmu.', 'Nah, pintunya terbuka buatmu di sini.']), 'happy');
  }
  function tip() {
    if (Date.now() - spoke < 6500) return;
    if (!tips.length) tips = [...(guest() ? GUEST_TIPS : TIPS)].sort(() => Math.random() - 0.5);
    say('Sambil menunggu', tips.pop(), 'think');
  }
  // Pemutaran mengejar hitungan: makin jauh tertinggal, makin cepat. Setelah habis, papan menyorot momen yang sedang diperiksa lebih dalam.
  function tick() {
    if (over || !alive()) return;
    let wait = 250;
    if (game && at < moves.length && pos[at] && pos[at + 1]) {
      draw(++at); react(at); play('tick', at / moves.length);
      let ready = at; while (pos[ready + 1]) ready++;
      wait = calm.matches ? 700 : Math.max(150, 460 - (ready - at) * 22);
    } else if (game && at >= moves.length && probe.length) {
      const i = probe.at(-1); probe = [];
      draw(i, true); scan(i); wait = 1300;
    }
    tip();
    timer = setTimeout(tick, wait);
  }
  function scan(i) {
    const w = board.wrap; w.classList.remove('scan'); void w.offsetWidth; w.classList.add('scan');
    eq.children[i]?.classList.add('probe');
    if (Date.now() - spoke > 4200) say(i ? esc(moveName(i)) : 'Posisi awal', pick(['Yang ini menarik. Kuhitung empat kali lebih dalam.', 'Tunggu, aku mau pastikan yang ini.', 'Apa yang sebenarnya diancam di sini? Kuperiksa lagi.']), 'think');
  }
  function close() { over = true; clearTimeout(timer); board.destroy(); }
  timer = setTimeout(tick, 600);

  return new Promise((res, rej) => {
    const es = new EventSource('/api/analyze/' + id);
    const end = (f, v) => { es.close(); close(); f(v); };
    es.onmessage = async (m) => {
      if (over) return;
      if (!alive()) return end(res, null);
      const e = JSON.parse(m.data);
      if (e.type === 'start') begin(e);
      if (e.type === 'pos') {
        pos[e.i] = e; count++;
        const b = eq.children[e.i]; b.style.setProperty('--h', Math.max(0.03, e.win)); b.classList.add('in');
        bar.style.transform = `scaleX(${count / eq.children.length})`; num.textContent = `Tahap 1 dari 2: ${count} dari ${eq.children.length} posisi`;
      }
      if (e.type === 'deep') {
        if (Number.isInteger(e.i)) probe.push(e.i);
        bar.style.transform = `scaleX(${e.n / e.total})`; num.textContent = `Tahap 2 dari 2: memeriksa momen penting, ${e.n} dari ${e.total}`;
      }
      if (e.type === 'fail') end(rej, new Error(e.message));
      if (e.type === 'done') { es.close(); play('fanfare'); try { const r = await api('review/' + id); close(); res(r); } catch (x) { close(); rej(x); } }
    };
    es.onerror = () => { if (!over) end(rej, new Error('Koneksi ke server lokal terputus saat analisis.')); };
  });
}
