import { $, $$, esc, api, toast } from './util.js';
import { UI } from './icons.js';
import { play } from './sfx.js';
import { makeBoard, captured, avatar, Chess } from './board.js';
import { makeOwl } from './owl.js';
import { confetti } from './fx.js';
import { profile } from './app.js';

const MIN = 1320, MAX = 3190, RES = { win: 'Menang', loss: 'Kalah', draw: 'Remis' };
const SIDE = [['w', 'Putih'], ['b', 'Hitam'], ['r', 'Acak']];
const clamp = (n) => Math.max(MIN, Math.min(MAX, Math.round(n / 10) * 10));
const saved = () => { try { return JSON.parse(localStorage.getItem('versus')) ?? {}; } catch { return {}; } };
const level = (e) => e < 1500 ? 'Pemain klub pemula' : e < 1800 ? 'Pemain klub' : e < 2100 ? 'Pemain klub kuat' : e < 2400 ? 'Setingkat master' : e < 2700 ? 'Setingkat grandmaster' : 'Di atas manusia terbaik';

async function start(elo, side) {
  const g = await api('vs', { elo, color: side === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : side });
  location.hash = '#/main/' + g.id;
}

export default async function versus(view, { id, alive }) {
  if (id) { const g = await api('vs/' + id); return alive() ? match(view, g, alive) : undefined; }
  const mem = saved(), rapid = mem.elo ? null : (await profile.catch(() => null))?.rapid?.now, games = await api('vs');
  if (!alive()) return;
  let elo = clamp(mem.elo ?? rapid ?? 1500), side = SIDE.some(([k]) => k === mem.side) ? mem.side : 'w';
  view.innerHTML = `<header class="top"><div><h1>Lawan Stockfish</h1><p>Pilih kekuatannya, lalu main tanpa jam. Setelah selesai, gamenya bisa langsung direview.</p></div></header>
  <form class="versus"><div class="elo"><label for="elo">Elo Stockfish</label><output for="elo"><b></b><span></span></output>
  <input type="range" id="elo" min="${MIN}" max="${MAX}" step="10" value="${elo}"><div class="ends" aria-hidden="true"><span>${MIN}</span><span>${MAX}</span></div>
  <p>Skala Elo Stockfish tidak sama persis dengan rating chess.com. Geser kalau terasa terlalu mudah atau sulit.</p></div>
  <div><span class="cap-t" id="side-t">Kamu main sebagai</span><div class="chips" role="group" aria-labelledby="side-t">${SIDE.map(([k, n]) => `<button type="button" class="chip" data-v="${k}" aria-pressed="${k === side}">${n}</button>`).join('')}</div></div>
  <button class="btn wide">Mulai main</button></form>
  <section class="past"><h2>Game sebelumnya</h2><div class="games">${games.map((g, i) => `<a class="game ${g.result ?? ''}" href="#/${g.result ? 'review' : 'main'}/${g.id}" style="--i:${Math.min(i, 14)}">
    <span class="disc ${g.color}" title="Kamu main ${g.color === 'w' ? 'putih' : 'hitam'}"></span>
    <span class="who"><b>Stockfish</b> <small>${g.elo}</small><em>${esc(g.opening || 'Opening tidak dikenal')}</em></span>
    <span class="res">${g.result ? RES[g.result] : 'Berjalan'}<small>${esc(g.reason ?? 'belum selesai')}</small></span>
    <span class="meta">${g.moves}<small>langkah</small></span>
    <span class="date">${new Date(g.end * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}<small>${new Date(g.end * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</small></span>
    <span class="acc">${!g.result ? '<i>Lanjutkan</i>' : g.accuracy !== null ? `<b>${g.accuracy}</b><small>akurasi</small>` : '<i>Review</i>'}</span></a>`).join('') || '<p class="none">Belum ada. Game pertamamu akan muncul di sini.</p>'}</div></section>`;
  const range = $('#elo', view);
  const show = () => { elo = +range.value; $('output b', view).textContent = elo; $('output span', view).textContent = level(elo); range.style.setProperty('--v', (elo - MIN) / (MAX - MIN)); range.setAttribute('aria-valuetext', `${elo}, ${level(elo)}`); };
  range.oninput = show; show();
  $$('.chip', view).forEach((b) => (b.onclick = () => { side = b.dataset.v; $$('.chip', view).forEach((x) => x.setAttribute('aria-pressed', x === b)); }));
  $('form', view).onsubmit = async (e) => {
    e.preventDefault();
    const b = $('.btn.wide', view); b.disabled = true;
    localStorage.setItem('versus', JSON.stringify({ elo, side }));
    try { await start(elo, side); } catch (x) { toast(x.message); b.disabled = false; }
  };
}

function match(view, first, alive) {
  let g = first, busy = false, sure = null, stuck = false;
  view.classList.add('duel');
  view.innerHTML = `<section class="stage"><div class="player foe"></div><div class="boardhost"></div><div class="player me"></div></section>
  <aside class="panel"><div class="mid"><div class="coachbox"></div><div class="body"><ol class="moves" aria-label="Daftar langkah"></ol></div></div><div class="actions"></div></aside>`;
  const board = makeBoard($('.boardhost', view), { orientation: g.color, onMove }), owl = makeOwl($('.coachbox', view)), list = $('.moves', view), acts = $('.actions', view);
  const at = 'vs/' + g.id, mine = () => !g.result && g.turn === g.color;

  function draw({ effects = false, sound = false } = {}) {
    board.show(g.fen, { move: g.last, movable: mine() && !busy, effects, sound });
    panel();
  }
  function panel() {
    const row = (c) => `${avatar(c)}<div class="pinfo"><b>${c === g.color ? 'Kamu' : 'Stockfish'}</b> <small>${c === g.color ? '' : g.elo}</small>${captured(g.fen, c)}</div>`;
    $('.player.me', view).innerHTML = row(board.side); $('.player.foe', view).innerHTML = row(board.side === 'w' ? 'b' : 'w');
    const pairs = []; g.san.forEach((s, i) => (pairs[i >> 1] ??= []).push(s));
    list.innerHTML = pairs.map((p, n) => `<li><span>${n + 1}.</span>${p.map((s, i) => `<b class="${n * 2 + i === g.san.length - 1 ? 'on' : ''}">${esc(s)}</b>`).join('')}</li>`).join('');
    list.scrollTop = list.scrollHeight;
    const off = busy ? 'disabled' : '', flip = '<button class="btn ghost" data-a="flip">Balik papan</button>';
    acts.innerHTML = g.result ? `${g.san.length ? `<a class="btn" href="#/review/${g.id}">Review game ini</a>` : ''}<button class="btn ghost" data-a="again">Main lagi</button><a class="btn ghost" href="#/main">Ganti Elo</a>${flip}`
      : `${stuck ? '<button class="btn" data-a="retry">Coba lagi</button>' : ''}<button class="btn ghost" data-a="undo" ${g.canUndo ? off : 'disabled'}>Urungkan</button>${flip}<button class="btn ghost" data-a="resign" ${off}>${sure ? 'Yakin menyerah?' : 'Menyerah'}</button>`;
  }
  function talk() {
    if (g.result) {
      const t = { win: 'Kamu menang!', loss: 'Kamu kalah', draw: 'Remis' }[g.result];
      return owl.say({ title: `<strong>${t}</strong>`, text: `${g.reason === 'menyerah' ? 'Kamu menyerah' : `Game berakhir karena ${g.reason}`}. Buka review untuk melihat momen yang menentukan.`, mood: { win: 'wow', loss: 'worry', draw: 'calm' }[g.result] });
    }
    const last = g.san.at(-1);
    if (mine()) owl.say({ title: '<strong>Giliranmu</strong>', text: last ? `Stockfish main ${last}.` : 'Kamu mulai duluan. Seret buah di papan.' });
    else owl.say({ title: '<strong>Stockfish berpikir…</strong>', text: last ? `Kamu main ${last}.` : 'Stockfish memegang Putih, jadi dia mulai duluan.', mood: 'think' });
  }
  function finished() { if (g.result === 'win') confetti(); if (g.result) play(g.result === 'win' ? 'fanfare' : 'click'); }
  /** Meminta langkah Stockfish. Dipakai juga saat membuka lagi game yang tertutup sebelum dibalas. */
  async function reply() {
    busy = true; stuck = false; panel(); talk();
    try {
      const next = await api(at, { act: 'reply' });
      if (!alive()) return;
      g = next; busy = false; draw({ effects: true, sound: true }); talk(); finished();
    } catch (e) {
      if (!alive()) return;
      busy = false; stuck = true; panel(); owl.say({ title: '<strong>Stockfish tidak menjawab</strong>', text: `${e.message} Langkahmu sudah tersimpan.`, mood: 'worry' });
    }
  }
  async function onMove(u) {
    if (busy || !mine()) return draw();
    const m = new Chess(g.fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    busy = true; sure = clearTimeout(sure);
    board.show(m.after, { move: { from: m.from, to: m.to, san: m.san, captured: m.captured } });
    try { const next = await api(at, { act: 'move', move: u }); if (!alive()) return; g = next; }
    catch (e) { return alive() && restore(e); }
    if (g.result) { busy = false; draw(); talk(); finished(); } else await reply();
  }
  /** Server memegang keadaan yang benar; kalau ada yang ditolak, papan disamakan lagi. */
  async function restore(e) {
    toast(e.message);
    try { const next = await api(at); if (alive()) g = next; } catch { /* server mati: papan kembali ke posisi terakhir */ }
    if (!alive()) return;
    busy = false; stuck = !g.result && !mine(); draw(); talk();
  }
  const ACT = {
    flip: () => { board.flip(); draw(); },
    retry: reply,
    again: () => { const s = saved(); return start(g.elo, s.side ?? g.color); },
    async undo() { busy = true; stuck = false; sure = clearTimeout(sure); panel(); try { const next = await api(at, { act: 'undo' }); if (!alive()) return; g = next; busy = false; draw(); talk(); } catch (e) { if (alive()) await restore(e); } },
    async resign() {
      if (!sure) { sure = setTimeout(() => { sure = null; if (alive()) panel(); }, 4000); return panel(); }
      sure = clearTimeout(sure); busy = true; panel();
      try { const next = await api(at, { act: 'resign' }); if (!alive()) return; if (next.gone) { location.hash = '#/main'; return; } g = next; busy = false; draw(); talk(); finished(); }
      catch (e) { if (alive()) await restore(e); }
    },
  };
  const onClick = (e) => { const b = e.target.closest('[data-a]'); if (b) ACT[b.dataset.a]()?.catch?.((x) => toast(x.message)); };
  const onKey = (e) => { if (e.key === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey) ACT.flip(); };
  view.addEventListener('click', onClick); addEventListener('keydown', onKey);
  draw(); g.result || mine() ? talk() : reply();
  return () => { clearTimeout(sure); view.removeEventListener('click', onClick); removeEventListener('keydown', onKey); view.classList.remove('duel'); board.destroy(); };
}
