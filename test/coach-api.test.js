// Pelatih lewat server sungguhan: data sementara dan CLI Claude palsu, tanpa kuota.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, readFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COACH_VERSION as V, MAX_TRIES } from '../server/coach.js';
import { DEEP_VERSION } from '../server/deepen.js';
import { freePort } from '../scripts/port.mjs';

const PORT = await freePort();
const OFF = await freePort();
let procs = [], dir;
const uuid = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const file = (kind, id) => join(dir, kind, `${id}.json`);
const stored = async (id) => JSON.parse(await readFile(file('coach', id), 'utf8'));
const get = async (id, port = PORT) => (await fetch(`http://localhost:${port}/api/review/${id}`)).json();
const ask = async (id, data = {}, port = PORT) => { const r = await fetch(`http://localhost:${port}/api/coach/${id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };
/** Atur jawaban Claude palsu dan kosongkan catatan panggilannya. */
const claude = async (o) => { await writeFile(join(dir, 'reply.json'), JSON.stringify(o)); await writeFile(join(dir, 'calls'), ''); };
const calls = async () => (await readFile(join(dir, 'calls'), 'utf8')).trim().split('\n').filter(Boolean);

// 1. e4 e5 2. Qh5 Ke7?? 3. Qxe5#, murid Hitam. Satu momen penting: ply 4.
const line = (cp, ...pv) => ({ cp, pv }), pos = (...lines) => ({ depth: 20, lines });
const EVALS = [pos(line(30, 'e2e4')), pos(line(30, 'e7e5')), pos(line(30, 'g1f3', 'b8c6')), pos(line(0, 'b8c6', 'f1c4', 'g7g6'), line(-5, 'g8f6')), pos({ mate: 1, pv: ['h5e5'] }), { depth: 0, over: 'mate', lines: [{ winner: 'w', pv: [] }] }];
const GOOD = 'Rajamu ke e7, lalu Qxe5# langsung skakmat.', BAD = 'Harusnya Bb4 dulu.';
async function game(n, { pgn = '1. e4 e5 2. Qh5 Ke7 3. Qxe5# 1-0', evals = EVALS, coach } = {}) {
  const id = uuid(n), side = { name: 'x', rating: 900 };
  await writeFile(file('analysis', id), JSON.stringify({ game: { id, pgn, color: 'b', result: 'loss', tc: '600', type: 'rapid', end: n, me: side, foe: side, opening: '', reason: 'skakmat' }, nodes: 1, evals, deep: DEEP_VERSION }));
  if (coach) await writeFile(file('coach', id), JSON.stringify(coach));
  return id;
}
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'catur-pelatih-'));
  for (const d of ['analysis', 'coach']) await mkdir(join(dir, d));
  const fake = join(dir, 'claude');
  await writeFile(fake, `#!${process.execPath}
const fs = require('fs'), sys = process.argv[process.argv.indexOf('--system-prompt') + 1];
const role = sys.includes('pemeriksa fakta') ? 'review' : sys.includes('inti pelajaran game') ? 'summary' : 'draft';
process.stdin.resume().on('end', () => { fs.appendFileSync(${JSON.stringify(join(dir, 'calls'))}, role + '\\n'); console.log(JSON.stringify({ is_error: false, result: JSON.parse(fs.readFileSync(${JSON.stringify(join(dir, 'reply.json'))}, 'utf8'))[role] })); });
`, { mode: 0o755 });
  await Promise.all([[PORT, {}], [OFF, { COACH: 'off' }]].map(async ([port, env]) => {
    const proc = spawn(process.execPath, [new URL('../server/index.js', import.meta.url).pathname], { env: { ...process.env, COACH: '', PORT: port, DATA_DIR: dir, CLAUDE_BIN: fake, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
    procs.push(proc);
    await new Promise((ok, no) => { proc.stdout.once('data', ok); proc.once('exit', () => no(new Error('server tidak menyala'))); });
  }));
});
after(async () => { procs.forEach((p) => p.kill()); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); });
const say = (text, o) => JSON.stringify({ moves: { 4: { text, lesson: '', ...o } } });

test('penjelasan disimpan walau ringkasan gagal, lalu hanya ringkasannya yang dilanjutkan', async () => {
  const id = await game(1);
  assert.deepEqual([(await get(id)).keys, (await get(id)).coached], [[4], false]);
  assert.match((await get(id)).brief, /^Kamu kalah karena skakmat\. .*2\.\.\. Ke7/, 'ringkasan tanpa Claude selalu tersedia');
  await claude({ draft: say(GOOD), review: say(GOOD, { salah: 'klaim rahasia' }), summary: 'rusak' });
  const { status, body } = await ask(id);
  assert.deepEqual([status, body.moves[4].text, body.summary, body.coached], [200, GOOD, null, false]);
  assert.deepEqual(await calls(), ['draft', 'review', 'summary', 'summary']);
  assert.deepEqual((await stored(id)).salah, { 4: ['klaim rahasia'] });
  await claude({ summary: '{"summary":"Latih cek skak: Qxe5# datang setelah 2... Ke7."}' });
  assert.equal((await ask(id)).body.coached, true);
  assert.deepEqual(await calls(), ['summary']);
  const page = await get(id);
  assert.deepEqual([page.coached, page.review.rows[3].coach.text], [true, GOOD]);
  assert.match(page.summary, /Latih cek skak/);
  assert.doesNotMatch(JSON.stringify([body, page]), /klaim rahasia|"salah"/, 'catatan klaim salah tidak dikirim ke halaman');
});
test('penjelasan yang ditolak langsung diganti teks engine di jawaban, tanpa alasan penolakannya', async () => {
  const id = await game(2, { coach: { summary: 'Lama.', v: V - 1, moves: { 4: { text: 'Teks lama.', lesson: '', by: 'claude', v: V - 1 } } } });
  assert.equal((await get(id)).review.rows[3].coach.text, 'Teks lama.', 'format lama terbaca');
  await claude({ draft: say(BAD), review: say(BAD) });
  const { body } = await ask(id);
  assert.deepEqual([body.moves[4].by, body.summary, body.coached], ['engine', null, true]);
  assert.notEqual(body.moves[4].text, 'Teks lama.');
  assert.deepEqual(await calls(), ['draft', 'review', 'review']);
  assert.doesNotMatch(JSON.stringify([body, await get(id)]), /rejected|Bb4/);
});
test('kegagalan total dilaporkan, teks lama bertahan, dan berhenti setelah batas percobaan', async () => {
  const id = await game(3, { coach: { summary: 'Lama.', v: V - 1, moves: { 4: { text: 'Teks lama.', lesson: '', by: 'claude', v: V - 1 } } } });
  await claude({ draft: 'rusak' });
  for (let i = 0; i < MAX_TRIES; i++) {
    assert.equal((await get(id)).coached, false);
    const { status, body } = await ask(id);
    assert.deepEqual([status, body.code], [502, 'bad']);
  }
  const page = await get(id);
  assert.deepEqual([page.coached, page.summary, page.review.rows[3].coach.text], [true, 'Lama.', 'Teks lama.']);
  await ask(id); assert.equal((await calls()).length, MAX_TRIES * 2, 'tidak ada panggilan baru');
  await claude({ draft: say(GOOD), review: say(GOOD), summary: '{"summary":"Awas Qxe5#."}' });
  assert.equal((await ask(id, { retry: true })).body.summary, 'Awas Qxe5#.', 'permintaan user tetap dilayani');
});
test('game tanpa momen penting: Claude tidak dipanggil dan halaman berhenti meminta', async () => {
  const id = await game(4, { pgn: '1. e4 e5 1/2-1/2', evals: EVALS.slice(0, 3) });
  await claude({});
  assert.deepEqual([(await get(id)).keys, (await get(id)).coached], [[], false]);
  const { status, body } = await ask(id);
  assert.deepEqual([status, body.summary, body.moves, body.coached], [200, null, {}, true]);
  assert.deepEqual([await calls(), (await get(id)).coached], [[], true]);
});
test('COACH=off: Claude tidak pernah dipanggil, teks tersimpan tetap tampil, dan bisa dinyalakan lagi', async () => {
  const id = await game(5, { coach: { summary: 'Lama.', v: V - 1, moves: { 4: { text: 'Teks lama.', lesson: '', by: 'claude', v: V - 1 } } } }), fresh = await game(6);
  await claude({ draft: say(GOOD), review: say(GOOD), summary: '{"summary":"Awas Qxe5#."}' });
  const page = await get(id, OFF), bare = await get(fresh, OFF);
  assert.deepEqual([page.coached, page.claude, page.summary, page.review.rows[3].coach.text], [true, false, 'Lama.', 'Teks lama.']);
  assert.deepEqual([bare.summary, bare.review.rows[3].coach.by], [null, 'engine']); assert.match(bare.brief, /Titik terbesarnya 2\.\.\. Ke7/);
  assert.deepEqual([(await ask(id, {}, OFF)).status, (await ask(id, { retry: true }, OFF)).status], [200, 200]);
  const one = await ask(fresh, { plies: [4] }, OFF);
  assert.equal(one.status, 409); assert.match(one.body.error, /COACH=off/);
  assert.deepEqual([await calls(), (await stored(id)).v], [[], V - 1], 'tidak ada yang ditandai selesai');
  assert.deepEqual([(await get(id)).coached, (await get(id)).claude], [false, true]);
  assert.equal((await ask(id)).body.summary, 'Awas Qxe5#.');
});
test('penjelasan otomatis bisa dimatikan, dan permintaan user tetap dilayani', async () => {
  const id = await game(7), at = (port) => `http://localhost:${port}/api/settings`;
  const save = async (data, port = PORT) => { const r = await fetch(at(port), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); return { status: r.status, body: await r.json() }; };
  const read = async (port) => (await fetch(at(port))).json();
  assert.deepEqual([await read(PORT), (await get(id)).auto], [{ claude: true, auto: true }, true], 'bawaannya menyala');
  assert.deepEqual(await save({ auto: false }), { status: 200, body: { claude: true, auto: false } });
  assert.deepEqual([await read(PORT), (await get(id)).auto, (await get(id)).claude], [{ claude: true, auto: false }, false, true]);
  await claude({ draft: say(GOOD), review: say(GOOD), summary: '{"summary":"Awas Qxe5#."}' });
  assert.equal((await ask(id)).body.summary, 'Awas Qxe5#.');
  assert.equal((await save({ auto: 'ya' })).status, 400);
  assert.deepEqual(await read(OFF), { claude: false, auto: false });
  assert.equal((await save({ auto: true }, OFF)).status, 409, 'COACH=off tidak bisa dikalahkan dari halaman');
  await save({ auto: true }); assert.equal((await get(id)).auto, true);
});
