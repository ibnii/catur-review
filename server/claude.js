// Memanggil Claude Code CLI milik user. Tanpa tool, tanpa sesi tersimpan.
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';

const BIN = process.env.CLAUDE_BIN || 'claude';
/** free: permintaannya pasti tidak memakai kuota (CLI tidak ada, atau ditolak server sebelum dikerjakan). */
export class CoachError extends Error { constructor(code, message, free = ['access', 'missing'].includes(code)) { super(message); this.code = code; this.free = free; } }

// Paling banyak 3 proses Claude sekaligus, supaya Mac tetap ringan.
let active = 0; const waiting = [];
export async function slot(fn) {
  if (active >= 3) await new Promise((r) => waiting.push(r)); else active++;
  try { return await fn(); } finally { const next = waiting.shift(); if (next) next(); else active--; }
}

/** image: { type: 'image/jpeg', data: base64 }. CLI hanya menerima gambar lewat format stream-json. */
export function askClaude(system, prompt, { model, effort, image = null, timeout = 180000 }) {
  return new Promise((resolve, reject) => {
    const format = image ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json'];
    const p = spawn(BIN, ['-p', '--safe-mode', '--tools', '', '--no-session-persistence', '--model', model, '--effort', effort,
      '--system-prompt', system, ...format], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'ignore'] });
    let out = '';
    const timer = setTimeout(() => { p.kill(); reject(new CoachError('timeout', 'Claude terlalu lama menjawab. Coba lagi.')); }, timeout);
    p.stdout.setEncoding('utf8').on('data', (d) => (out += d));
    p.stdin.on('error', () => {});
    p.on('error', () => { clearTimeout(timer); reject(new CoachError('missing', 'Claude Code CLI tidak ditemukan.')); });
    p.on('close', () => {
      clearTimeout(timer);
      let r;
      try { r = image ? out.trim().split('\n').map((l) => JSON.parse(l)).findLast((x) => x.type === 'result') : JSON.parse(out); } catch { /* ditangani di bawah */ }
      if (!r) return reject(new CoachError('bad', 'Jawaban Claude tidak terbaca.'));
      if (r.is_error) {
        const billing = r.api_error_status === 403;
        return reject(new CoachError(billing ? 'access' : 'api', billing
          ? 'Akun Claude Code di terminal tidak punya akses langganan. Jalankan "claude auth login" di Terminal dan pilih akun yang langganannya aktif, lalu coba lagi.' : String(r.result).slice(0, 200), r.api_error_status >= 400));
      }
      resolve(r.result);
    });
    p.stdin.end(image ? JSON.stringify({ type: 'user', message: { role: 'user', content: [
      { type: 'image', source: { type: 'base64', media_type: image.type, data: image.data } }, { type: 'text', text: prompt }] } }) + '\n' : prompt);
  });
}
