// Baca dan tulis berkas JSON di data/.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

let count = 0;
/** Ditulis ke berkas sementara dulu, supaya server yang mati di tengah jalan tidak meninggalkan berkas setengah jadi. */
async function put(file, text) {
  const tmp = `${file}.${process.pid}-${++count}.tmp`;
  await mkdir(dirname(file), { recursive: true }); await writeFile(tmp, text); await rename(tmp, file);
}
const raw = (file) => readFile(file, 'utf8').catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
const parse = (text) => { try { return { value: JSON.parse(text) }; } catch { return null; } };

/** Untuk data yang bisa dibuat ulang: yang tidak terbaca dianggap belum ada. */
export const readJson = async (file, empty) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return empty; } };
export const writeJson = (file, value) => put(file, JSON.stringify(value));

/** Untuk data yang tidak bisa dibuat ulang (progres, setelan): berkas rusak dibaca dari cadangannya. */
export async function readSafe(file, empty) {
  const text = await raw(file);
  if (text === null) return empty;
  const good = parse(text) ?? parse(await raw(file + '.bak'));
  return good?.value ?? empty;
}
/** Versi sebelumnya disimpan sebagai cadangan. Kalau versi itu rusak, isinya disisihkan supaya masih bisa diselamatkan. */
export async function writeSafe(file, value) {
  const old = await raw(file);
  if (old !== null) await (parse(old) ? put(file + '.bak', old) : rename(file, `${file}.rusak-${Date.now()}`));
  await writeJson(file, value);
}
