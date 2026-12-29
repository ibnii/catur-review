// Panel Import PGN dan daftar Game import di halaman Game.
import { $, $$, esc, api } from './util.js';
import { splitGames, sideOf } from './pgn.js';

const SIDES = [['w', 'Putih'], ['b', 'Hitam'], ['lain', 'Bukan saya']];
const RES = { win: 'Menang', loss: 'Kalah', draw: 'Remis' }, SCORE = { win: '1–0', loss: '0–1', draw: '½–½' };
const MAX = 2e6, SHORT = 3;
const name = (s) => (s && !/^[?\s]*$/.test(s) ? s : null);
const title = ({ headers: h }, i) => `${i + 1}. ${name(h.White) ?? 'Putih'} – ${name(h.Black) ?? 'Hitam'}${[name(h.Date)?.replace(/\.\?\?/g, ''), h.Result === '*' ? null : name(h.Result)].filter(Boolean).map((x) => `, ${x}`).join('')}`;

export const IMPORT = `<details class="import"><summary>Import PGN</summary><form>
  <label for="pgn">PGN dari Lichess, turnamen, atau aplikasi lain</label>
  <textarea id="pgn" rows="6" spellcheck="false" autocomplete="off" autocapitalize="none" aria-describedby="pgn-why" placeholder="Tempel PGN di sini"></textarea>
  <div class="row"><button type="button" class="btn ghost" data-a="file">Pilih file .pgn</button><input type="file" accept=".pgn,.txt" hidden></div>
  <div class="which" hidden><label for="pgn-game"></label><select id="pgn-game"></select></div>
  <div><span class="cap-t" id="pgn-side">Saya main</span><div class="chips" role="group" aria-labelledby="pgn-side">${SIDES.map(([v, t]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === 'lain'}">${t}</button>`).join('')}</div>
  <p class="note"></p></div>
  <p class="warn" id="pgn-why" role="alert"></p><button class="btn">Review game ini</button></form></details><section class="imported"></section>`;
const NOTE = { lain: 'Penjelasannya memakai nama kedua pemain. Tidak dihitung di Pola dan Latihan.', own: 'Kesalahanmu di game ini ikut dihitung di Pola dan Latihan.' };

/** File lama sering memakai Windows-1252, bukan UTF-8. */
async function readText(file) {
  if (file.size > MAX) throw new Error('File ini terlalu besar (batasnya 2 MB). Pecah dulu, atau tempel satu game saja.');
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

export function bindImport(view, alive, user) {
  const form = $('.import form', view), area = $('textarea', form), file = $('input[type=file]', form), which = $('.which', form), pick = $('select', form), why = $('.warn', form), go = $('.btn:not(.ghost)', form);
  let games = [], side = 'lain';
  const setSide = (v) => { side = v; $$('.chip', form).forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === v)); $('.note', form).textContent = NOTE[v] ?? NOTE.own; };
  const chosen = () => games[pick.value || 0];
  const guess = () => setSide(sideOf(chosen()?.headers ?? {}, user));
  function read() {
    why.textContent = ''; games = splitGames(area.value);
    which.hidden = games.length < 2;
    $('label', which).textContent = `Pilih game (ada ${games.length})`;
    pick.innerHTML = games.length < 2 ? '' : games.map((g, i) => `<option value="${i}">${esc(title(g, i))}</option>`).join('');
    guess();
  }
  setSide(side);
  area.oninput = read; pick.onchange = () => { why.textContent = ''; guess(); };
  $$('.chip', form).forEach((b) => (b.onclick = () => setSide(b.dataset.v)));
  $('[data-a=file]', form).onclick = () => file.click();
  file.onchange = async () => {
    const [f] = file.files; if (!f) return;
    try { area.value = await readText(f); read(); if (!games.length) why.textContent = 'File ini kosong.'; } catch (e) { why.textContent = e.message; }
    // Dikosongkan supaya file yang sama bisa dipilih lagi sesudah diperbaiki.
    file.value = '';
  };
  form.onsubmit = async (e) => {
    e.preventDefault(); why.textContent = ''; go.disabled = true;
    try { const { id } = await api('pgn', { text: chosen()?.pgn ?? '', side }); if (alive()) location.hash = `#/review/${id}`; }
    catch (x) { why.textContent = x.message; }
    finally { go.disabled = false; }
  };
  api('pgn').then((list) => alive() && past($('.imported', view), list), (e) => { if (alive()) $('.imported', view).innerHTML = `<p class="warn">Daftar game import tidak terbuka. ${esc(e.message)}</p>`; });
}

function past(box, list, all = false) {
  if (!list.length) return;
  const day = (end) => { const d = new Date(end * 1000); return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}<small>${d.getFullYear()}</small>`; };
  box.innerHTML = `<h2>Game import</h2><div class="games">${(all ? list : list.slice(0, SHORT)).map((g, i) => {
    const guest = g.src === 'lain', res = (guest ? SCORE : RES)[g.result];
    return `<a class="game ${guest ? '' : g.result ?? ''}" href="#/review/${g.id}" style="--i:${Math.min(i, 14)}">
      ${guest ? '<span></span>' : `<span class="disc ${g.color}" title="Kamu main ${g.color === 'w' ? 'putih' : 'hitam'}"></span>`}
      <span class="who"><b>${esc(guest ? `${g.me.name} – ${g.foe.name}` : g.foe.name)}</b> <small>${guest ? '' : g.foe.rating ?? ''}</small><em>${esc(g.opening || 'Opening tidak dikenal')}</em></span>
      <span class="res">${res ?? 'Tanpa hasil'}<small>${esc(g.reason)}</small></span>
      <span class="meta">${esc(g.type)}<small>${g.moves} langkah</small></span>
      <span class="date">${g.end === null ? '' : day(g.end)}</span>
      <span class="acc">${g.accuracy !== null && !guest ? `<b>${g.accuracy}</b><small>akurasi</small>` : '<i>Review</i>'}</span></a>`;
  }).join('')}${!all && list.length > SHORT ? `<button class="btn ghost more">Tampilkan ${list.length - SHORT} lagi</button>` : ''}</div>`;
  $('.more', box)?.addEventListener('click', () => past(box, list, true));
}
