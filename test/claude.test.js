// Galat CLI Claude: mana yang pasti tidak memakai kuota.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'catur-cli-')), bin = join(dir, 'claude');
process.env.CLAUDE_BIN = bin;
const { askClaude } = await import('../server/claude.js');
after(() => rmSync(dir, { recursive: true, force: true }));
const reply = (r) => { writeFileSync(bin, `#!${process.execPath}\nprocess.stdin.resume().on('end',()=>console.log(${JSON.stringify(JSON.stringify(r))}));\n`, { mode: 0o755 }); return askClaude('s', 'p', { model: 'm', effort: 'low' }); };

test('galat ditandai gratis hanya kalau permintaannya ditolak sebelum dikerjakan', async () => {
  await assert.rejects(askClaude('s', 'p', { model: 'm', effort: 'low' }), { code: 'missing', free: true });
  await assert.rejects(reply({ is_error: true, api_error_status: 403, result: 'x' }), { code: 'access', free: true });
  await assert.rejects(reply({ is_error: true, api_error_status: 429, result: 'Batas tercapai' }), { code: 'api', free: true, message: 'Batas tercapai' });
  await assert.rejects(reply({ is_error: true, result: 'x' }), { code: 'api', free: false });
  assert.equal(await reply({ is_error: false, result: 'ok' }), 'ok');
});
test('CLI yang mati tanpa jawaban dihitung memakai kuota', async () => {
  writeFileSync(bin, `#!${process.execPath}\nprocess.stdin.resume().on('end',()=>process.exit(1));\n`, { mode: 0o755 });
  await assert.rejects(askClaude('s', 'p', { model: 'm', effort: 'low' }), { code: 'bad', free: false });
});
