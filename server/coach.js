// Pelatih Claude: menulis dan memeriksa penjelasan langkah.
import { askClaude, slot, CoachError } from './claude.js';
import { ground, audit, auditSummary } from './ground.js';
import { SIDE, neutral } from './voice.js';

const MODEL = process.env.COACH_MODEL || 'opus';
const EFFORT = process.env.COACH_EFFORT || 'medium';
/** Naikkan bila aturan penjelasan berubah: penjelasan versi lama ditulis ulang saat gamenya dibuka. */
export const COACH_VERSION = 3;

const RULES = `DATA adalah hasil hitungan program dan Stockfish, dan satu-satunya sumber kebenaran:
- "balasan_terkuat" dimulai SESUDAH langkah yang dimainkan. "varian_terbaik" dimulai dari posisi SEBELUM langkah itu, menggantikannya.
- Tiap baris varian menyebut buah yang pindah, yang dimakan, yang diserang, siapa yang legal memakannya, dan selisih material murid dibanding posisi SEBELUM langkah yang dibahas. Acuannya sama di semua varian, jadi angkanya bisa langsung dibandingkan.
- "penilaian_untuk_murid" adalah arti evaluasi. "efek_..." mencatat penjaga dan penyerang yang berubah. "terpaku" mencatat pin. "Bisa dimakan" bukan berarti rugi: lihat keterangan untungnya.
- "ancaman_sebelum_langkah" (bisa null) adalah hal yang sudah mengancam sebelum pelaku melangkah: varian kalau pelaku melewatkan giliran. Itu pengandaian, bukan kejadian di game. "dijalankan_sebagai_balasan" true berarti langkah pelaku tidak menjawab ancaman itu dan lawannya bisa langsung menjalankannya.
- "pola_..." adalah taktik yang tercipta karena satu langkah: menusuk (dua buah segaris; kalau yang depan pergi, yang belakang kena), memaku, menyerang beberapa sasaran sekaligus, atau membuka serangan buah lain.
Aturan kebenaran:
1. Hanya sebut langkah yang ada di DATA. Kutip urutan langkah persis seperti di DATA. Jangan mengarang langkah alternatif, juga jangan untuk contoh.
2. Hanya sebut serangan, penjagaan, pin, atau tangkapan yang tertulis di DATA. "Memaksa" atau "terpaksa" hanya bila jawaban legalnya memang satu.
3. Material: hitung sampai akhir pertukaran, bukan satu tangkapan. Buah yang dimakan lalu dimakan balik adalah pertukaran, bukan kemenangan buah.
4. Besar masalah harus cocok dengan penilaian. Seimbang jangan disebut menang atau kalah; kalau langkah terbaik pun hanya menyelamatkan keadaan jadi seimbang, katakan begitu.
5. Kalau tidak ada taktik atau material yang berubah, jangan mengarang taktik. Sebutkan perbedaan nyata yang tertulis (buah mana yang diserang, dijaga, atau pindah ke mana) dan katakan ini soal posisi.
6. Jangan pakai kata kosong tanpa bukti seperti "lebih aktif", "lebih solid", "menekan", "menguasai pusat" kecuali langsung disusul petak atau buah konkretnya.`;
const SYSTEM = `Kamu pelatih catur yang hangat dan lugas. Muridmu sekitar 950 blitz / 1500 rapid di chess.com dan ingin cepat naik Elo.
Tulis bahasa Indonesia santai dan mudah dicerna. Murid = "kamu", lawannya = "lawan". Notasi SAN tetap Inggris (Nf3, Bxe5), nama buah bahasa Indonesia.
${RULES}
Untuk tiap langkah:
- "text": 2-4 kalimat pendek, paling banyak 380 karakter. Tentukan dulu jenis sebabnya: ancaman yang sudah ada tapi tidak dijawab ("dijalankan_sebagai_balasan" true), masalah baru yang dibuat langkah itu sendiri ("pola_balasan", "efek_..."), atau kesempatan yang terlewat ("varian_terbaik", "pola_langkah_terbaik"). Kalau ada pola yang menjelaskan akibatnya, jadikan pola itu inti penjelasan. Urutannya: (a) sebab utama langkah itu salah atau bagus, dengan buah dan petaknya; (b) akibat konkretnya lewat balasan terkuat; (c) kenapa langkah terbaik mengatasi masalah yang sama. Pilih SATU ide paling penting, jangan daftar semuanya. Jelaskan idenya dengan kata-kata dan kutip langkah seperlunya, biasanya tidak lebih dari 5. Jangan sebut angka evaluasi, "DATA", atau "penilaian".
- "lesson": satu kebiasaan yang, kalau dilakukan, akan mencegah kesalahan INI. Harus cocok dengan sebab di "text". Isi "" kalau hanya akan jadi nasihat umum. Kalau pelakunya lawan, tulis apa yang bisa murid manfaatkan.
Sebelum menjawab, periksa ulang tiap kalimat terhadap DATA dan buang yang tidak punya bukti.
Balas HANYA JSON valid: {"moves":{"<ply>":{"text":"...","lesson":"..."}}}`;
const REVIEW = `Kamu pemeriksa fakta catur yang teliti dan skeptis. Kamu menerima DATA dan DRAF penjelasan dari pelatih lain. Tugasmu menemukan klaim yang salah, bukan memuji.
${RULES}
Untuk tiap langkah, pecah draf jadi klaim satu per satu (siapa menyerang atau menjaga apa, urutan langkah, siapa yang untung, seberapa besar, sebab-akibat, kecocokan pelajaran) dan cocokkan dengan DATA. "peringatan" berisi temuan program; anggap benar dan wajib diperbaiki.
Periksa juga: apakah sebab yang disebut memang sebab utamanya menurut ancaman_sebelum_langkah, pola, balasan_terkuat, dan varian_terbaik? Ancaman yang tidak dijawab atau pola yang menentukan tapi tidak disebut juga termasuk salah sebab. Kalau bukan, ganti dengan sebab yang benar.
Kalau semua benar, kembalikan teksnya tanpa diubah. Kalau ada yang salah, tulis ulang dengan gaya yang sama (santai, 2-4 kalimat pendek, paling banyak 380 karakter, murid = "kamu"), tanpa menyebut proses pemeriksaan.
Balas HANYA JSON valid: {"moves":{"<ply>":{"text":"...","lesson":"...","salah":"klaim yang diperbaiki, atau kosong"}}}`;
const SUMMARY = `Kamu pelatih catur yang hangat dan lugas. Dari penjelasan yang sudah diperiksa ini, tulis inti pelajaran game dalam 2-3 kalimat pendek bahasa Indonesia santai, murid = "kamu".
Sebut pola kesalahan murid yang benar-benar berulang atau paling mahal, dengan contoh langkahnya, lalu satu hal untuk dilatih. Jangan menambah klaim catur baru. Balas HANYA JSON valid: {"summary":"..."}`;

/** Prompt untuk game orang lain: tidak ada murid yang bermain, jadi kedua pemain disebut Putih dan Hitam. */
const BOTH = (() => {
  const call = 'Sebut kedua pemain "Putih" dan "Hitam", selalu berhuruf besar, juga di belakang nama buah ("kuda Putih di f3"). Jangan menyapa pemain dengan "kamu".', rules = neutral(RULES);
  const swap = (text, pairs) => pairs.reduce((s, [a, b]) => { if (!s.includes(a)) throw new Error(`Prompt pelatih berubah: "${a}" tidak ada`); return s.replace(a, () => b); }, text);
  return {
    system: swap(SYSTEM, [[RULES, rules], ['ingin cepat naik Elo.', 'sedang belajar dari game orang lain.'], ['Murid = "kamu", lawannya = "lawan".', call],
      ['Kalau pelakunya lawan, tulis apa yang bisa murid manfaatkan.', 'Tulis untuk pembaca, tanpa menyebut Putih atau Hitam.']]),
    review: swap(REVIEW, [[RULES, rules], ['murid = "kamu")', 'pemain = "Putih" dan "Hitam")']]),
    summary: swap(SUMMARY, [['murid = "kamu".', 'untuk pembaca yang tidak ikut bermain. ' + call], ['Sebut pola kesalahan murid yang benar-benar berulang atau paling mahal', 'Sebut kesalahan yang paling menentukan atau berulang dari pemain mana pun']]),
  };
})();
const OWN = { system: SYSTEM, review: REVIEW, summary: SUMMARY };

const askCoach = (system, prompt) => slot(() => askClaude(system, prompt, { model: MODEL, effort: EFFORT }));

export function parseReply(text) {
  const t = String(text ?? ''), s = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  let j;
  try { j = JSON.parse(s); } catch { throw new CoachError('bad', 'Jawaban Claude tidak terbaca.'); }
  const moves = {}, salah = {};
  for (const [k, v] of Object.entries(j.moves ?? {})) {
    if (!/^\d+$/.test(k) || typeof v?.text !== 'string' || !v.text.trim()) continue;
    moves[k] = { text: v.text, lesson: typeof v.lesson === 'string' ? v.lesson : '', by: 'claude' };
    if (typeof v.salah === 'string' && v.salah.trim()) salah[k] = v.salah.trim();
  }
  return { summary: typeof j.summary === 'string' && j.summary.trim() ? j.summary : null, moves, salah };
}

/** Langkah yang layak dijelaskan otomatis: semua momen penting murid, plus kesalahan besar lawan. Tanpa murid (`color` null), momen penting kedua pemain. */
export function keyPlies(rows, color, max = 14) {
  const weight = { blunder: 6, miss: 5, mistake: 4, brilliant: 7, great: 3, inaccuracy: 1 };
  return rows.filter((r) => weight[r.label] && (!color || r.color === color || ['blunder', 'brilliant'].includes(r.label)))
    .sort((a, b) => (weight[b.label] + b.loss * 4 + (b.color === color ? 2 : 0)) - (weight[a.label] + a.loss * 4 + (a.color === color ? 2 : 0)))
    .slice(0, max).map((r) => r.ply).sort((a, b) => a - b);
}

const chunk = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const hard = (m, g) => [...(g.neutral && /\b(?:kamu|murid)\b/i.test(m.text) ? ['menyapa pemain dengan "kamu" atau "murid": sebut "Putih" atau "Hitam"'] : []), ...audit(m.text, g), ...audit(m.lesson, { ...g, mated: true })];

/** Bertanya ke Claude dengan satu jatah ulang untuk seluruh kelompok, bukan per panggilan, supaya kuota terjaga. */
function asker(ask) {
  let spare = true;
  return async (system, prompt, read = parseReply) => {
    for (;;) {
      try { return read(await ask(system, prompt)); } catch (e) {
        // CLI yang hilang atau akun tanpa akses tidak akan sembuh dengan diulang.
        if (!spare || ['access', 'missing'].includes(e.code)) throw e;
        spare = false;
      }
    }
  };
}

/** Tulis, periksa dengan program, periksa dengan Claude kedua. Langkah yang tidak ada di `moves` maupun `rejected` berarti belum terjawab.
 *  rejected: terbukti salah setelah selesai diperiksa (pemanggil memakai teks dari fakta engine). salah: klaim yang diperbaiki pemeriksa. */
async function explainGroup(head, items, ask, prompts) {
  const out = { moves: {}, rejected: {}, salah: {}, error: null }, tell = asker(ask);
  let todo = [];
  try {
    const draft = (await tell(prompts.system, `${head}\nJelaskan ${items.length} langkah ini.\nDATA:\n${JSON.stringify(items.map((x) => x.g.data))}`)).moves;
    todo = items.filter((x) => draft[x.ply]).map((x) => ({ ...x, draft: draft[x.ply], now: draft[x.ply], checked: false }));
    for (let round = 0; round < 2 && todo.length; round++) {
      for (const x of todo) x.checked = false;
      const drafts = Object.fromEntries(todo.map((x) => [x.ply, { text: x.now.text, lesson: x.now.lesson, peringatan: hard(x.now, x.g) }]));
      const fixed = await tell(prompts.review, `${head}\nDATA:\n${JSON.stringify(todo.map((x) => x.g.data))}\nDRAF:\n${JSON.stringify(drafts)}`);
      for (const x of todo) {
        if (fixed.salah[x.ply]) out.salah[x.ply] = [...new Set([...(out.salah[x.ply] ?? []), fixed.salah[x.ply]])];
        if (!fixed.moves[x.ply]) continue;
        x.now = fixed.moves[x.ply]; x.checked = true;
        if (!hard(x.now, x.g).length) out.moves[x.ply] = x.now;
      }
      todo = todo.filter((x) => !out.moves[x.ply]);
    }
  } catch (e) { out.error = e; }
  for (const x of todo) {
    // Versi pemeriksa gagal, tapi draf awalnya lolos: pakai draf itu.
    if (x.now !== x.draft && !hard(x.draft, x.g).length) out.moves[x.ply] = x.draft;
    else if (x.checked) out.rejected[x.ply] = hard(x.now, x.g);
  }
  return out;
}

/** Inti pelajaran game dari penjelasan yang sudah lolos. Ringkasan yang menyebut langkah karangan dianggap gagal. */
function summarize(head, review, color, moves, ask) {
  const told = Object.keys(moves).map((p) => ({ r: review.rows[p - 1], text: moves[p].text }));
  const data = told.map(({ r, text }) => ({ langkah: `${Math.ceil(r.ply / 2)}${r.color === 'w' ? '.' : '...'} ${r.san}`, pelaku: !color ? SIDE[r.color] : r.color === color ? 'murid' : 'lawan', label: r.label, penjelasan: text }));
  return asker(ask)((color ? OWN : BOTH).summary, `${head}\n${JSON.stringify(data)}`, (reply) => {
    const { summary } = parseReply(reply);
    if (!summary) throw new CoachError('bad', 'Jawaban Claude tidak terbaca.');
    if (auditSummary(summary, told.map((x) => x.r), told.map((x) => x.text), review.rows).length) throw new CoachError('bad', 'Ringkasan Claude menyebut langkah yang tidak ada di game ini.');
    return summary;
  });
}

/** Menjelaskan `plies`, lalu meringkas game. Kegagalan tidak dilempar: yang berhasil selalu dikembalikan.
 *  `color` = warna murid, atau null untuk game orang lain; `result` dari sudut pandang murid, atau Putih.
 *  known: penjelasan tersimpan yang ikut diringkas. final: percobaan terakhir, jadi ringkas saja yang ada.
 *  left: belum terjawab, layak ditanyakan lagi. done: tidak ada yang perlu ditanyakan lagi. spent: ada kuota yang terpakai. */
export async function explainMoves(review, color, plies, result, { summary = true, ask = askCoach, known = {}, final = false } = {}) {
  const items = plies.map((ply) => ({ ply, g: ground(review.rows[ply - 1], color) }));
  const head = `Hasil game: ${color ? 'murid' : SIDE.w} ${result}. Opening: ${review.opening?.name ?? 'tidak dikenal'}.${color ? ` Murid main ${color === 'w' ? 'putih' : 'hitam'}.` : ''}`;
  let spent = false;
  const tell = async (...a) => { try { const r = await ask(...a); spent = true; return r; } catch (e) { spent ||= !e.free; throw e; } };
  const groups = await Promise.all(chunk(items, 5).map((c) => explainGroup(head, c, tell, color ? OWN : BOTH)));
  const [moves, rejected, salah] = ['moves', 'rejected', 'salah'].map((k) => Object.assign({}, ...groups.map((g) => g[k])));
  const left = plies.filter((p) => !moves[p] && !rejected[p]), told = { ...known, ...moves };
  let error = groups.find((g) => g.error)?.error ?? null, text = null;
  // Tanpa penjelasan tidak ada yang bisa diringkas: Claude hanya akan mengarang. Halaman punya teks bawaan untuk itu.
  const need = summary && Object.keys(told).length > 0;
  if (need && (!left.length || final)) try { text = await summarize(head, review, color, told, tell); } catch (e) { error ??= e; }
  return { summary: text, moves, rejected, salah, left, done: !left.length && (!need || !!text), spent, error };
}

/** Berapa kali satu game boleh dilanjutkan otomatis saat dibuka. Sesudah itu yang belum terjawab dibiarkan; tombol di halaman tetap bisa meminta. */
export const MAX_TRIES = 3;
const current = (x) => x?.v === COACH_VERSION;
const tried = (store) => (current(store.tries) ? store.tries.n : 0);

/** Apa yang masih perlu ditanyakan ke Claude; null kalau tidak ada. `plies` = permintaan satu langkah dari user, `retry` = user menekan "Coba lagi".
 *  Isi data/coach: `v` terisi versi sekarang berarti game selesai. moves[ply].v = versi teks itu, rejected = terbukti salah, tries = percobaan yang belum tuntas. */
export function planCoach(store, rows, color, { plies = null, retry = false } = {}) {
  const open = (list) => [...new Set(list)].filter((p) => rows[p - 1] && !current(store.moves[p])).sort((a, b) => a - b);
  if (plies) { const want = open(plies); return want.length ? { plies: want, summary: false } : null; }
  if (current(store) && !retry) return null;
  return {
    plies: open([...keyPlies(rows, color), ...Object.keys(store.moves).map(Number)]).filter((p) => !current(store.rejected?.[p])),
    known: Object.fromEntries(Object.entries(store.moves).filter(([p, m]) => rows[p - 1] && current(m))), summary: true, final: tried(store) + 1 >= MAX_TRIES,
  };
}

/** Gabungkan hasil explainMoves ke isi data/coach. Yang belum terjawab tidak disentuh, jadi teks lamanya bertahan. */
export function mergeCoach(store, res, { summary: auto }) {
  const out = { ...store, moves: { ...store.moves }, rejected: { ...store.rejected }, salah: { ...store.salah, ...res.salah } };
  for (const p in res.moves) { out.moves[p] = { ...res.moves[p], v: COACH_VERSION }; delete out.rejected[p]; }
  for (const p in res.rejected) {
    // Selama proses ini berjalan, user bisa sudah mendapat jawaban lewat tombol di langkahnya.
    if (current(out.moves[p])) continue;
    delete out.moves[p]; out.rejected[p] = { v: COACH_VERSION, why: res.rejected[p] };
  }
  if (auto) {
    if (res.done || res.summary) out.summary = res.summary;
    const n = tried(store) + (res.spent ? 1 : 0);
    if (res.done) delete out.tries; else if (n) out.tries = { v: COACH_VERSION, n };
    if (res.done || n >= MAX_TRIES) out.v = COACH_VERSION;
  }
  for (const k of ['rejected', 'salah']) if (!Object.keys(out[k]).length) delete out[k];
  return out;
}
