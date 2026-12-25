import { $, $$, esc, api, toast, evalText } from './util.js';
import { icon, LABELS, UI } from './icons.js';
import { play } from './sfx.js';
import { clearFx } from './fx.js';
import { makeBoard, arrow, captured, avatar, Chess, sanMap, linkSan, bindSan } from './board.js';
import { makeEditor } from './editor.js';
import { makeOwl } from './owl.js';
import { runLine } from './line.js';
import { rotate, castles, cleanLast, pieceAt, issues, buildFen, verdict } from './position.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR', EMPTY = '8/8/8/8/8/8/8/8';
const NAME = { w: 'Putih', b: 'Hitam' }, BAD = ['inaccuracy', 'mistake', 'blunder'];
const RIGHTS = { K: 'Putih O-O', Q: 'Putih O-O-O', k: 'Hitam O-O', q: 'Hitam O-O-O' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const turnSquare = (sq) => String.fromCharCode(201 - sq.charCodeAt(0)) + (9 - +sq[1]);

/** Perkecil dan tulis ulang gambar: lebih cepat dikirim, dan metadata seperti lokasi ikut hilang. */
async function shrink(file) {
  const img = await createImageBitmap(file).catch(() => { throw new Error('Gambar ini tidak bisa dibuka. Coba format JPG, PNG, atau WebP.'); });
  const k = Math.min(1, 1600 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/jpeg', 0.92);
}

export default async function photo(view, { alive }) {
  let busy = 0, picks = 0, off = null, shot = null; // shot: foto sebagai data URL
  const stage = (html) => { busy++; off?.(); off = null; clearFx(); view.innerHTML = html; scrollTo(0, 0); };
  const address = (tail = '') => history.replaceState(null, '', '#/foto' + tail);

  // ---------- pilih foto ----------
  function upload() {
    address(); shot = null;
    stage(`<section class="upload"><header class="top"><div><h1>Analisis posisi dari foto</h1><p>Tangkapan layar dari YouTube, stream, chess.com, Lichess, atau aplikasi lain. Pastikan ke-64 petaknya terlihat.</p></div></header>
    <label class="drop"><input type="file" accept="image/*">${UI.camera}<b>Seret gambar ke sini, atau klik untuk memilih</b><span>Bisa juga langsung tempel dengan ⌘V</span></label>
    <p class="note">Foto dibaca oleh Claude lewat akunmu. Analisisnya tetap dihitung Stockfish di Mac ini. <button class="linky" data-a="manual">Susun posisi sendiri</button></p></section>`);
    $('input', view).onchange = (e) => read(e.target.files[0]);
  }
  async function read(file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) return toast('Itu bukan gambar. Pakai JPG, PNG, atau WebP.');
    // Penghitung sendiri: gambar yang gagal dibuka tidak boleh membatalkan analisis yang sedang tampil.
    const pick = ++picks;
    let url; try { url = await shrink(file); } catch (e) { return toast(e.message); }
    if (pick !== picks || !alive()) return;
    address(); shot = url;
    stage(`<section class="upload reading"><div class="coachbox"></div><img class="shot" src="${shot}" alt="Foto yang sedang dibaca" draggable="false"></section>`);
    const my = busy, owl = makeOwl($('.coachbox', view));
    owl.say({ title: '<strong>Kubaca dulu papannya</strong>', text: 'Kucocokkan ke-64 petaknya satu per satu. Biasanya cuma beberapa detik.', mood: 'think' });
    owl.extra.innerHTML = '<button class="btn ghost" data-a="upload">Batal</button>';
    try {
      const r = await api('photo', { type: 'image/jpeg', data: shot.split(',')[1] });
      if (my === busy && alive()) check({ ...r, side: r.bottom, fresh: true });
    } catch (e) {
      if (my !== busy || !alive()) return;
      play('wrong');
      owl.say({ title: '<strong>Belum berhasil</strong>', text: e.message, mood: 'worry' });
      owl.extra.innerHTML = '<button class="btn" data-a="upload">Pilih foto lain</button><button class="btn ghost" data-a="copy">Susun sendiri dari foto ini</button>';
    }
  }

  // ---------- cek hasil baca ----------
  function check({ placement, side = 'w', turn = 'w', last = null, castling = castles(placement), fresh = false }) {
    address();
    stage(`<section class="stage"></section><aside class="panel"><div class="mid"><div class="coachbox"></div>${shot ? `<img class="shot" src="${shot}" alt="Foto papan yang kamu kirim" draggable="false">` : ''}
      <div class="setup"></div></div><p class="warn" role="alert"></p><div class="actions"><button class="btn" data-a="go">Analisis posisi ini</button><button class="btn ghost" data-a="upload">${shot ? 'Foto lain' : 'Pakai foto'}</button></div></aside>`);
    const owl = makeOwl($('.coachbox', view));
    let editor;
    const draw = () => {
      const can = castles(placement), why = issues(Chess, placement, turn);
      $('.setup', view).innerHTML = `<div><small>Giliran jalan</small><div class="chips">${['w', 'b'].map((c) => `<button class="chip" data-turn="${c}" aria-pressed="${turn === c}">${NAME[c]}</button>`).join('')}</div></div>
      ${can ? `<div><small>Masih boleh rokade</small><div class="chips">${[...can].map((c) => `<button class="chip" data-right="${c}" aria-pressed="${castling.includes(c)}">${RIGHTS[c]}</button>`).join('')}</div></div>` : ''}
      <div class="links"><button class="linky" data-a="turnover">Papan terbalik? Putar 180°</button><button class="linky" data-a="clear">Kosongkan papan</button></div>`;
      $('.warn', view).textContent = why[0] ?? ''; $('[data-a=go]', view).disabled = !!why.length;
    };
    const mount = () => {
      editor?.destroy();
      editor = makeEditor($('.stage', view), { placement, side, last, onChange: (p) => {
        const before = castles(placement); placement = p; last = cleanLast(p, last);
        // Raja dan benteng yang baru kembali ke petak awal dianggap masih boleh rokade; pilihan user yang lain tetap.
        castling = [...castles(p)].filter((c) => castling.includes(c) || !before.includes(c)).join(''); draw();
      } });
      draw();
    };
    actions.go = () => {
      const moved = last && pieceAt(placement, last[1]), prior = moved && (moved === moved.toUpperCase() ? 'w' : 'b') === other(turn) ? last : null;
      analyse(buildFen({ placement, turn, castling, last: prior }), { side, last: prior });
    };
    actions.turnover = () => { placement = rotate(placement); side = other(side); last = last?.map(turnSquare) ?? null; castling = castles(placement); mount(); };
    actions.clear = () => { placement = EMPTY; last = null; castling = ''; mount(); };
    const pick = (e) => {
      const t = e.target.closest('[data-turn]'), r = e.target.closest('[data-right]');
      if (t) turn = t.dataset.turn; else if (r) castling = castling.includes(r.dataset.right) ? castling.replace(r.dataset.right, '') : castling + r.dataset.right; else return;
      draw(); $(t ? `[data-turn=${turn}]` : `[data-right=${r.dataset.right}]`, view).focus();
    };
    $('.setup', view).addEventListener('click', pick);
    mount(); off = () => editor.destroy();
    if (fresh) play('fanfare');
    owl.say({ title: `<strong>${fresh ? 'Sudah kebaca!' : 'Atur posisinya'}</strong>`, mood: fresh ? 'happy' : 'calm',
      text: `${fresh ? 'Cocokkan dulu dengan fotomu. Kalau ada yang salah, seret' : 'Seret'} buah ke petak yang benar, atau ke luar papan untuk menghapus. Untuk menambah, pilih buah di tepi papan lalu klik petaknya.` });
  }

  // ---------- analisis ----------
  function analyse(fen, { side = 'w', last = null } = {}) {
    stage(`<section class="stage"><div class="player foe"></div><div class="boardhost"></div><div class="player me"></div></section>
    <aside class="panel"><div class="mid"><div class="coachbox"></div><div class="body"><div class="actions"></div><div class="top3"></div></div></div></aside>`);
    address(`/${encodeURIComponent(fen)}/${side}`);
    const board = makeBoard($('.boardhost', view), { orientation: side, onMove }), owl = makeOwl($('.coachbox', view)), unbind = bindSan(view, board);
    // Jejak posisi: foto di awal, lalu tiap langkah yang dicoba. res = hasil Stockfish untuk posisi itu.
    const trail = [{ fen, move: last && { from: last[0], to: last[1], san: '' }, res: null }];
    const top = () => trail.at(-1);
    let turned = side;

    function players() {
      const turn = top().fen.split(' ')[1], row = (c) => `${avatar(c)}<div class="pinfo"><b>${NAME[c]}</b>${turn === c && !top().res?.over ? ' <small>giliran jalan</small>' : ''}${captured(top().fen, c)}</div>`;
      $('.player.me', view).innerHTML = row(turned); $('.player.foe', view).innerHTML = row(other(turned));
    }
    function draw({ effects = false, sound = false } = {}) {
      const t = top(), r = t.res;
      board.show(t.fen, { move: t.move, movable: !r?.over, effects, sound, arrows: r?.lines.length ? [arrow(r.lines[0].uci)] : [] });
      if (!t.move?.label) board.wrap.style.setProperty('--hl', '#f7c631');
      if (r) board.evalBar(r.win, evalText(r.eval));
      players(); buttons();
    }
    function buttons() {
      const r = top().res;
      $('.actions', view).innerHTML = (r?.lines.length ? '<button class="btn" data-a="line" data-i="0">Putar langkah terbaik</button>' : '')
        + (trail.length > 1 ? '<button class="btn ghost" data-a="undo">Mundur</button>' : '') + (trail.length > 2 ? '<button class="btn ghost" data-a="first">Ke posisi awal</button>' : '')
        + '<button class="btn ghost" data-a="flip">Balik papan</button><button class="btn ghost" data-a="edit">Betulkan posisi</button><button class="btn ghost" data-a="upload">Foto baru</button>';
      if (!r) return;
      const map = sanMap(r.lines.map((l, i) => ({ id: 'l' + i, fen: top().fen, san: l.san, mine: true })), []);
      $('.top3', view).innerHTML = r.lines.length ? `<h2>Langkah terbaik untuk ${NAME[top().fen.split(' ')[1]]}</h2><ol>${r.lines.map((l, i) => `<li><b class="${l.win >= 0.5 ? 'w' : 'b'}">${evalText(l.eval)}</b><span>${linkSan(esc(l.san.join(' ')), map, 'l' + i)}</span><button data-a="line" data-i="${i}" aria-label="Putar ${esc(l.san[0])} di papan" title="Putar di papan">${UI.play}</button></li>`).join('')}</ol><small>Stockfish, kedalaman ${r.depth}. Geser buah di papan untuk mencoba langkahmu sendiri.</small>` : '';
    }
    function talk() {
      const { res: r, move: m, fen: f } = top(), turn = NAME[f.split(' ')[1]], l = r.lines, prev = trail.at(-2)?.res;
      const next = r.over ? '' : ` ${m?.label ? `${turn} paling kuat membalas dengan` : `Giliran ${turn}, langkah terkuatnya`} ${l[0].san[0]}.${l[1] && Math.abs(l[0].win - l[1].win) > 0.15 ? ' Pilihan lain jauh lebih lemah.' : ''}`;
      const said = r.over === 'draw' ? 'Remis: tidak ada lagi yang bisa menang dari posisi ini.' : verdict(r.eval);
      const better = m?.label && BAD.includes(m.label) && prev ? ` Lebih baik ${prev.lines[0].san[0]}.` : '';
      const map = sanMap([{ id: 'reply', fen: f, san: l[0]?.san ?? [], mine: !m?.label }, ...(prev ? [{ id: 'best', fen: trail.at(-2).fen, san: prev.lines[0]?.san ?? [], mine: true }] : [])], []);
      owl.say({ title: m?.label ? `${icon(m.label, 24)}<strong style="color:${LABELS[m.label].color}">${esc(m.san)}</strong><span>${LABELS[m.label].name}</span><em>${evalText(r.eval)}</em>` : `<strong>${said.replace(/\.$/, '')}</strong><em>${evalText(r.eval)}</em>`,
        text: (m?.label ? said + better : '') + next || said, by: 'engine', mood: m?.label ?? 'calm', map });
    }
    async function onMove(u) {
      const from = top(), my = ++busy, m = new Chess(from.fen).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      const step = { fen: m.after, move: { from: m.from, to: m.to, san: m.san, captured: m.captured }, res: null };
      trail.push(step); $('.top3', view).innerHTML = ''; draw({ effects: true, sound: true });
      owl.say({ title: `<strong>${esc(m.san)}</strong>`, text: 'Hmm, kucek dulu…', mood: 'think' });
      try { step.res = await api('position', { fen: from.fen, move: u }); } catch (e) { if (my === busy && alive()) { toast(e.message); trail.pop(); draw(); if (top().res) talk(); } return; }
      if (my !== busy || !alive()) return;
      step.move.label = step.res.move.label; draw({ effects: true }); talk();
    }
    async function first() {
      const my = busy; draw(); board.evalBar(0.5, '…');
      owl.say({ title: '<strong>Sebentar ya</strong>', text: 'Stockfish sedang menghitung posisinya…', mood: 'think' });
      let r; try { r = await api('position', { fen }); } catch (e) {
        if (my === busy && alive()) { owl.say({ title: '<strong>Posisi ini tidak bisa dianalisis</strong>', text: e.message, mood: 'worry' }); }
        return;
      }
      trail[0].res = r; if (my === busy && alive()) { draw(); talk(); }
    }
    /** Kembali ke posisi terakhir di jejak yang sudah selesai dihitung. */
    const back = (n) => { busy++; trail.length = Math.max(1, n); while (trail.length > 1 && !top().res) trail.pop(); if (!top().res) return first(); draw(); talk(); };
    Object.assign(actions, {
      undo: () => back(trail.length - 1), first: () => back(1),
      flip: () => { busy++; board.flip(); turned = board.side; address(`/${encodeURIComponent(fen)}/${turned}`); play('click'); back(trail.length); },
      edit: () => { const [placement, turn, rights] = top().fen.split(' '), m = top().move; check({ placement, turn, side: turned, last: m ? [m.from, m.to] : null, castling: rights.replace('-', '') }); },
      line: async (b) => {
        const my = ++busy, l = top().res.lines[+b.dataset.i];
        owl.say({ title: `<strong>Ide ${esc(l.san[0])}</strong>`, text: `Kira-kira lanjutannya ${l.san.slice(0, 7).join(' ')}.`, mood: 'think' });
        if (await runLine(board, { fen: top().fen, pv: l.pv, running: () => my === busy && alive() })) { owl.extra.innerHTML = '<button class="btn" data-a="stay">Kembali ke posisi</button>'; }
      },
      stay: () => back(trail.length),
    });
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); actions.undo(); } if (e.key === 'f') actions.flip();
    };
    addEventListener('keydown', onKey);
    off = () => { removeEventListener('keydown', onKey); unbind(); board.destroy(); };
    first();
  }

  const actions = { upload, manual: () => check({ placement: START }), copy: () => check({ placement: EMPTY }) };
  const onClick = (e) => { const b = e.target.closest('[data-a]'); if (b) Promise.resolve(actions[b.dataset.a](b)).catch((x) => toast(x.message)); };
  const image = (files) => [...(files ?? [])].find((f) => f.type.startsWith('image/'));
  const onPaste = (e) => { const f = image(e.clipboardData?.files); if (f) { e.preventDefault(); read(f); } else toast('Yang kamu salin bukan gambar.'); };
  const drag = (on) => (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); view.classList.toggle('over', on); };
  const onDrop = (e) => { if (!e.dataTransfer?.files.length) return; e.preventDefault(); view.classList.remove('over'); read(image(e.dataTransfer.files) ?? e.dataTransfer.files[0]); };
  const over = drag(true), out = drag(false), all = [['paste', onPaste], ['dragover', over], ['dragleave', out], ['drop', onDrop]];
  view.addEventListener('click', onClick); all.forEach(([k, f]) => addEventListener(k, f));

  const [, , saved, bottom] = location.hash.split('/');
  let fen = null; try { fen = saved && new Chess(decodeURIComponent(saved)).fen(); } catch { toast('Posisi di alamat ini tidak valid.'); }
  if (fen) analyse(fen, { side: bottom === 'b' ? 'b' : 'w' }); else upload();
  return () => { busy++; off?.(); view.removeEventListener('click', onClick); all.forEach(([k, f]) => removeEventListener(k, f)); };
}
