import { $, esc, api } from './util.js';
import { UI } from './icons.js';
import { makeBoard, arrow } from './board.js';
import { ENOUGH, pct, safest, trend, weakest } from './verdict.js';

const num = (x) => x.toFixed(1).replace('.', ',');
const where = (e) => `<a href="#/review/${e.id}/${e.ply}">Langkah ${Math.ceil(e.ply / 2)}, ${esc(e.san)}</a> lawan ${esc(e.foe)}`;

function slip(m, max) {
  return `<details><summary><span><b>${esc(m.name)}</b><small>${m.count} kali</small></span><div class="meter hot"><i style="--v:${(m.lost / max) * 100}%"></i></div>${UI.next}</summary>
  <div class="more-in"><p>${esc(m.tip)}</p><ul>${m.examples.map((e) => `<li>${where(e)}</li>`).join('')}</ul><a href="#/latihan/saya/${m.key}">Latih kesalahan ini</a></div></details>`;
}

function group(groups, { title, same, note = () => '' }) {
  const worst = weakest(groups), safe = !worst && safest(groups), weak = worst ? [worst] : safe ? groups.filter((g) => g !== safe && g.n >= ENOUGH) : [], text = weak.length ? note(weak) : '', top = Math.max(...groups.filter((g) => g.n).map(pct), 1);
  const row = (g) => `<div class="rate"><div><span>${g.name}</span><b>${g.n ? pct(g) + '%' : 'Belum ada'}</b></div><div class="meter ${weak.includes(g) ? 'hot' : ''}"><i style="--v:${g.n ? (pct(g) / top) * 100 : 0}%"></i></div><small>${g.n ? `${g.bad} dari ${g.n} langkah` : ''}</small></div>`;
  return `<div><h3>${worst ? title(worst) : safe ? `${safe.name} paling aman, ${weak.map((g) => g.name.toLowerCase()).join(' dan ')} perlu dilatih` : same}</h3>${groups.map(row).join('')}${text && `<p>${text}</p>`}</div>`;
}

const PHASES = [['opening', 'Opening'], ['middlegame', 'Mid game'], ['endgame', 'Endgame']];

export default async function insights(view, { alive }) {
  const d = await api('insights');
  if (!alive()) return;
  if (!d.games) { view.innerHTML = '<div class="empty"><h1>Belum ada pola</h1><p>Analisis minimal satu game dulu. Halaman ini akan menunjukkan kesalahan yang paling sering merugikanmu dan cara melatihnya.</p><a class="btn" href="#/">Pilih game</a></div>'; return; }

  const [first, ...others] = d.motifs, rest = others.sort((a, b) => b.lost - a.lost), often = rest.filter((m) => m.count > 1), once = rest.filter((m) => m.count === 1);
  const max = Math.max(...rest.map((m) => m.lost), 0.01), ex = first?.examples[0];
  const phase = PHASES.map(([key, name]) => ({ key, name, ...d.phases[key] }));
  const speed = [{ key: 'fast', name: 'Kurang dari 3 detik', ...d.speed.fast }, { key: 'mid', name: '3 sampai 15 detik', ...d.speed.mid }, { key: 'slow', name: 'Lebih dari 15 detik', ...d.speed.slow }];
  const clock = [{ key: 'low', name: 'Sisa di bawah 15%', ...d.clock.low }, { key: 'normal', name: 'Waktu masih cukup', ...d.clock.normal }];
  const hist = d.history.filter((h) => h.accuracy !== null), shown = hist.slice(-20);
  const openings = d.openings.filter((o) => o.games > 1), tried = d.openings.filter((o) => o.games === 1);
  const result = (o) => [[o.win, 'menang'], [o.draw, 'remis'], [o.loss, 'kalah']].filter(([n]) => n).map(([n, t]) => `${n} ${t}`).join(', ');

  view.innerHTML = `<header class="top"><div><h1>Pola kesalahanmu</h1><p>Dirangkum dari ${d.games} game yang sudah kamu analisis.${d.games < 10 ? ' Datanya masih sedikit, jadi anggap ini gambaran awal. Hasilnya lebih bisa dipercaya setelah 10 game.' : ''}</p></div></header>
  ${first ? `<section class="part fix"><div class="boardhost" role="img" aria-label="Contoh posisi: kamu main ${esc(ex.san)}, lebih baik ${esc(ex.best.san)}"></div><div>
    <h2>Perbaiki ini dulu: ${esc(first.name[0].toLowerCase() + first.name.slice(1))}</h2>
    <p>Terjadi ${first.count} kali. ${rest.length ? 'Dari kesalahan yang polanya jelas, ini yang paling banyak mengurangi peluang menangmu.' : ''}</p>
    <p class="habit">${esc(first.tip)}</p>
    <p class="case">Contoh di papan: kamu main <b class="was">${esc(ex.san)}</b>, padahal lebih baik <b class="better">${esc(ex.best.san)}</b>.</p>
    <div class="actions"><a class="btn" href="#/latihan/saya/${first.key}">Latih kesalahan ini</a><a href="#/review/${ex.id}/${ex.ply}">Buka game contohnya</a></div></div></section>`
    : '<section class="part"><h2>Tidak ada kesalahan besar</h2><p>Belum ada kesalahan yang perlu dilatih dari game-game ini. Keren!</p></section>'}
  ${rest.length ? `<section class="part"><h2>Kesalahan lain</h2><p>Buka salah satu untuk melihat contoh dan cara menghindarinya.</p><div class="slips"><div class="lead"><span></span><span>Pengaruh ke peluang menang</span><span></span></div>${often.map((m) => slip(m, max)).join('')}${once.length ? `<details><summary><span><b>Baru terjadi sekali</b><small>${once.length} kesalahan</small></span><span></span>${UI.next}</summary><div class="more-in"><ul>${once.map((m) => `<li>${esc(m.name)}: ${where(m.examples[0])}</li>`).join('')}</ul></div></details>` : ''}</div></section>` : ''}
  <section class="part"><h2>Kapan kamu paling sering salah</h2><p>Persentase langkahmu yang berupa kesalahan besar. Makin panjang batangnya, makin sering salah.</p><div class="when">
    ${group(phase, { title: (w) => `Paling sering salah di ${w.name.toLowerCase()}`, same: 'Bagian game: belum ada yang menonjol', note: (weak) => weak.map((g) => `<a href="#/latihan/${g.key}">Latih ${g.name.toLowerCase()}</a>`).join(' ') })}
    ${group(speed, { title: (w) => ({ fast: 'Paling sering salah saat bergerak terlalu cepat', mid: 'Paling sering salah saat berpikir 3 sampai 15 detik', slow: 'Paling sering salah saat berpikir lama' })[w.key], same: 'Lama berpikir: belum ada yang menonjol', note: ([w, more]) => (more ? '' : w.key === 'slow' ? 'Posisi sulit memang butuh waktu lebih lama, jadi ini bukan tanda kamu harus main lebih cepat.' : w.key === 'fast' ? 'Coba berhenti sebentar sebelum melangkah.' : '') })}
    ${group(clock, { title: (w) => (w.key === 'low' ? 'Lebih sering salah saat waktu hampir habis' : 'Lebih sering salah saat waktu masih cukup'), same: 'Sisa waktu: belum ada yang menonjol' })}
  </div></section>
  <div class="duo"><section class="part"><h2>${trend(hist.map((h) => h.accuracy))}</h2><p>Rata-rata akurasimu ${d.accuracy === null ? 'belum ada' : num(d.accuracy) + ' dari 100'}. Game terbaru ada di kanan.</p><div class="hist">${shown.map((h) => { const r = { win: 'menang', loss: 'kalah', draw: 'remis' }[h.result] ?? 'tanpa hasil'; return `<a href="#/review/${h.id}" class="${h.result ?? ''}" style="--h:${h.accuracy}%" title="Akurasi ${num(h.accuracy)}, ${r}" aria-label="Akurasi ${num(h.accuracy)}, ${r}">${shown.length <= 14 ? Math.round(h.accuracy) : ''}</a>`; }).join('')}</div><p class="key"><i class="win"></i>Menang <i class="loss"></i>Kalah <i class="draw"></i>Remis</p></section>
  <section class="part"><h2>Hasil per opening</h2>${openings.length ? `<table class="op"><thead><tr><th>Opening</th><th>Hasil</th><th>Akurasi</th></tr></thead><tbody>${openings.map((o) => `<tr><td>${esc(o.name)}</td><td>${result(o)}</td><td>${o.accuracy === null ? '–' : num(o.accuracy)}</td></tr>`).join('')}</tbody></table>` : ''}${tried.length ? `<p>Baru dimainkan sekali: ${tried.map((o) => esc(o.name)).join(', ')}.</p>` : ''}</section></div>`;
  if (!first) return;
  const board = makeBoard($('.fix .boardhost', view), { orientation: ex.color });
  board.show(ex.fen, { effects: false, sound: false, arrows: [arrow(ex.uci, 'old'), arrow(ex.best.uci)] });
  return () => board.destroy();
}
