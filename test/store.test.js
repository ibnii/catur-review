// Data yang tidak bisa dibuat ulang (progres, setelan) tidak boleh hilang karena satu berkas rusak.
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readSafe, writeJson, writeSafe } from '../server/store.js';

let dir, file;
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'catur-simpan-')); file = join(dir, 'progress.json'); });
afterEach(() => rm(dir, { recursive: true, force: true }));

test('berkas yang belum ada dibaca sebagai isi awal', async () => {
  assert.deepEqual(await readSafe(file, {}), {});
});
test('berkas rusak dibaca dari cadangan, bukan dianggap kosong', async () => {
  await writeSafe(file, { a: 1 }); await writeSafe(file, { a: 1, b: 2 });
  await writeFile(file, '{"a":1,"b"');
  assert.deepEqual(await readSafe(file, {}), { a: 1 });
});
test('menyimpan di atas berkas rusak menyisihkan isinya dan tidak merusak cadangan', async () => {
  await writeSafe(file, { a: 1 }); await writeSafe(file, { a: 1, b: 2 });
  await writeFile(file, '{"a":1,"b"');
  await writeSafe(file, { ...await readSafe(file, {}), c: 3 });
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { a: 1, c: 3 });
  const aside = (await readdir(dir)).filter((f) => f.includes('.rusak-'));
  assert.equal(aside.length, 1); assert.equal(await readFile(join(dir, aside[0]), 'utf8'), '{"a":1,"b"');
  await writeFile(file, 'x'); assert.deepEqual(await readSafe(file, {}), { a: 1 }, 'cadangan tetap versi baik terakhir');
});
test('berkas yang dihapus user tidak dihidupkan lagi dari cadangan', async () => {
  await writeSafe(file, { a: 1 }); await writeSafe(file, { a: 2 }); await rm(file);
  assert.deepEqual(await readSafe(file, {}), {});
});
test('gagal membaca karena sebab lain disampaikan, tidak dianggap kosong', async () => {
  await assert.rejects(readSafe(dir, {}), { code: 'EISDIR' });
});
test('dua penyimpanan bersamaan ke berkas yang sama sama-sama selesai', async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => writeJson(file, { i })));
  assert.ok(Number.isInteger(JSON.parse(await readFile(file, 'utf8')).i)); assert.deepEqual(await readdir(dir), ['progress.json']);
});
