import { $, $$, esc, analyse, api, toast } from './util.js';
import { icon, UI } from './icons.js';
import { play } from './sfx.js';
import { profile, setProfile } from './app.js';
import { IMPORT, bindImport } from './import.js';

/** Filter diingat per pemain; kunci kosong = game user sendiri. */
const states = new Map();
const RES = { win: 'Menang', loss: 'Kalah', draw: 'Remis' };
const monthName = (m) => new Date(m.replace('/', '-') + '-15').toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

/** Kotak untuk membuka game atau pemain lain. Alasan gagal ditulis di bawahnya, supaya isiannya bisa langsung dibetulkan. */
const OPEN = `<form class="open"><label for="target">Buka game atau pemain lain</label><div><input id="target" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" aria-describedby="target-why" placeholder="Link game, link profil, atau username chess.com"><button class="btn">Buka</button></div><p class="warn" id="target-why" role="alert"></p></form>`;
function bindOpen(view, alive, who) {
  const form = $('.open', view), btn = $('button', form), why = $('.warn', form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    why.textContent = ''; btn.disabled = true; btn.textContent = 'Mencari…';
    try {
      const r = await api('open', { text: $('input', form).value });
      if (!alive()) return;
      if (r.kind === 'game') location.hash = `#/review/${r.id}`;
      else if (r.own ? !who : r.user === who) toast(r.own ? 'Itu akunmu sendiri. Daftar gamenya sudah ada di sini.' : 'Daftar game pemain ini sudah terbuka.');
      else location.hash = r.own ? '#/' : `#/pemain/${r.user}`;
    } catch (x) { why.textContent = x.message; }
    finally { btn.disabled = false; btn.textContent = 'Buka'; }
  };
}

/** Daftar game user, atau game pemain `who`. */
export default async function home(view, { alive, who = null }) {
  who &&= who.toLowerCase();
  if (who && (await profile.catch(() => null))?.user === who) who = null;
  let p = await (who ? api('player/' + encodeURIComponent(who)) : profile);
  const state = states.get(who) ?? { month: null, type: 'all', result: 'all' }; states.set(who, state);
  state.month ??= p.months[0];
  let games = [], limit = 30, busy = false;
  if (!alive()) return;
  const months = () => p.months.map((m) => `<option value="${m}" ${m === state.month ? 'selected' : ''}>${monthName(m)}</option>`).join('');
  const chips = (k, o) => `<div class="chips" role="group">${o.map(([v, t]) => `<button class="chip" data-k="${k}" data-v="${v}" aria-pressed="${state[k] === v}">${t}</button>`).join('')}</div>`;
  const rated = [['Rapid', p.rapid], ['Blitz', p.blitz], ['Bullet', p.bullet]].filter(([, r]) => r?.now).map(([n, r]) => `${n} ${r.now}`).join(', ');
  const head = who ? `<header class="top"><div><h1>Game ${esc(p.user)}</h1><p>${rated ? `${rated}. ` : ''}Game di sini tidak dihitung di Pola dan Latihan.</p></div><div class="acts"><a class="btn ghost" href="#/">Kembali ke game saya</a></div></header>`
    : `<header class="top"><div><h1>Mau bedah game yang mana?</h1><p>Game ${esc(p.user)} dari chess.com, dianalisis Stockfish di Mac kamu.</p></div>
  <div class="acts"><button class="btn ghost" id="refresh" title="Ambil game terbaru dari chess.com">${UI.refresh}<span>Refresh</span></button><button class="btn ghost" id="many">Analisis 10 terbaru</button></div></header>`;
  if (who && !p.months.length) { view.innerHTML = `${head}${OPEN}<div class="empty"><p>${esc(p.user)} belum punya game di chess.com.</p></div>`; return bindOpen(view, alive, who); }
  view.innerHTML = `${head}${OPEN}${who ? '' : IMPORT}
  <div class="filters"><select id="month" aria-label="Bulan">${months()}</select>
  ${chips('type', [['all', 'Semua'], ['rapid', 'Rapid'], ['blitz', 'Blitz'], ['bullet', 'Bullet']])}${chips('result', [['all', 'Semua hasil'], ['win', 'Menang'], ['loss', 'Kalah'], ['draw', 'Remis']])}</div><div id="list" class="games"></div>`;
  bindOpen(view, alive, who);
  if (!who) bindImport(view, alive, p.user);
  const list = $('#list', view);
  const shown = () => games.filter((g) => (state.type === 'all' || g.type === state.type) && (state.result === 'all' || g.result === state.result));
  function draw() {
    const all = shown();
    list.innerHTML = all.slice(0, limit).map((g, i) => `<a class="game ${g.result}" href="#/review/${g.id}" style="--i:${Math.min(i, 14)}">
      <span class="disc ${g.color}" title="${who ? esc(p.user) : 'Kamu'} main ${g.color === 'w' ? 'putih' : 'hitam'}"></span>
      <span class="who"><b>${esc(g.foe.name)}</b> <small>${g.foe.rating}</small><em>${esc(g.opening || 'Opening tidak dikenal')}</em></span>
      <span class="res">${RES[g.result]}<small>${esc(g.reason)}</small></span>
      <span class="meta">${g.type}<small>${g.moves ? g.moves + ' langkah' : ''}</small></span>
      <span class="date">${new Date(g.end * 1000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}<small>${new Date(g.end * 1000).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</small></span>
      <span class="acc">${g.accuracy !== null ? `<b>${g.accuracy}</b><small>${['brilliant', 'blunder'].filter((l) => g.counts[l]).map((l) => icon(l, 15) + g.counts[l]).join(' ') || 'akurasi'}</small>` : '<i>Review</i>'}</span></a>`).join('')
      + (all.length > limit ? `<button class="btn ghost more">Tampilkan ${Math.min(30, all.length - limit)} lagi</button>` : '') || '<div class="empty"><p>Tidak ada game dengan filter ini. Coba bulan atau jenis lain.</p></div>';
    $('.more', list)?.addEventListener('click', () => { limit += 30; draw(); });
  }
  async function load(quiet) {
    if (!quiet) list.innerHTML = '<div class="load"><i></i><i></i><i></i></div>';
    const m = state.month, got = await api(`games?month=${m}${who ? `&user=${encodeURIComponent(who)}` : ''}`);
    if (alive() && m === state.month) { games = got; draw(); }
  }
  $('#month', view).onchange = (e) => { state.month = e.target.value; limit = 30; load().catch((x) => toast(x.message)); };
  $$('.chip', view).forEach((b) => (b.onclick = () => { state[b.dataset.k] = b.dataset.v; $$(`.chip[data-k=${b.dataset.k}]`, view).forEach((x) => x.setAttribute('aria-pressed', x === b)); limit = 30; draw(); }));
  if (who) return load();
  $('#refresh', view).onclick = async (e) => {
    const btn = e.currentTarget, label = $('span', btn);
    btn.disabled = true; label.textContent = 'Mengecek…';
    try {
      const { profile: fresh, added } = await api('refresh', {});
      setProfile(fresh);
      if (!alive()) return;
      p = fresh;
      if (added.length) { state.month = p.months[0]; limit = 30; }
      $('#month', view).innerHTML = months();
      await load(true);
      const hidden = added.length && !shown().some((g) => added.includes(g.id));
      toast(added.length ? `${added.length} game baru.${hidden ? ' Tidak terlihat karena filter.' : ''}` : 'Belum ada game baru. Data chess.com bisa telat, coba lagi beberapa menit lagi.');
    } catch (x) { if (alive()) toast(x.message); }
    finally { btn.disabled = false; label.textContent = 'Refresh'; }
  };
  $('#many', view).onclick = async (e) => {
    if (busy) return; busy = true;
    const todo = shown().filter((g) => g.accuracy === null).slice(0, 10), btn = e.currentTarget; let ok = 0, bad = 0, why = '';
    for (let i = 0; i < todo.length && alive(); i++) {
      btn.textContent = `Menganalisis ${i + 1} dari ${todo.length}…`;
      try { await analyse(todo[i].id); ok++; } catch (x) { bad++; why = x.message; if (x.offline) break; }
      play('tick', i / 10);
    }
    busy = false;
    if (!alive()) return;
    btn.textContent = 'Analisis 10 terbaru'; play(bad ? 'wrong' : 'fanfare');
    toast(!todo.length ? 'Semua game di daftar ini sudah dianalisis.' : !bad ? `${ok} game selesai. Lihat halaman Pola.` : ok ? `${ok} game selesai, ${bad} gagal: ${why}` : `Analisis gagal: ${why}`);
    if (ok) await load();
  };
  await load();
}
