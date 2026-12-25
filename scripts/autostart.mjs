// Menyalakan server otomatis setiap login Mac lewat LaunchAgent. Pakai: npm run autostart:on / autostart:off
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const LABEL = 'local.catur-review';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLIST = join(homedir(), 'Library/LaunchAgents', `${LABEL}.plist`);
const LOG = join(homedir(), 'Library/Logs/catur-review.log');
const DOMAIN = `gui/${process.getuid?.()}`;
const PORT = +(process.env.PORT || 4321);
// Setelan yang sedang dipakai saat memasang ikut disimpan, misalnya: COACH=off npm run autostart:on
const SETTINGS = ['CHESS_USER', 'PORT', 'NODES', 'COACH', 'COACH_EFFORT', 'COACH_MODEL', 'PHOTO_MODEL', 'PHOTO_EFFORT', 'DATA_DIR', 'STOCKFISH', 'CLAUDE_BIN'];

const launchctl = (...args) => execFileSync('launchctl', args, { encoding: 'utf8', stdio: 'pipe' });
const loaded = () => { try { launchctl('print', `${DOMAIN}/${LABEL}`); return true; } catch { return false; } };
// Jalur dari PATH, bukan process.execPath: jalur Cellar Homebrew hilang begitu Node di-upgrade.
const which = (bin) => process.env.PATH.split(delimiter).filter((d) => !d.includes('node_modules')).map((d) => join(d, bin)).find(existsSync);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const portOpen = () => new Promise((done) => {
  const s = connect(PORT, '127.0.0.1');
  s.on('connect', () => { s.destroy(); done(true); }).on('error', () => done(false));
});
async function until(test, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await test()) return true;
  return false;
}
function fail(msg) { console.error(msg); process.exit(1); }

async function stop() {
  if (!loaded()) return;
  launchctl('bootout', `${DOMAIN}/${LABEL}`);
  if (!await until(() => !loaded())) fail('Server lama belum berhenti. Coba lagi sebentar lagi.');
}

async function on() {
  const node = which('node') ?? process.execPath;
  const tools = { stockfish: which('stockfish'), claude: which('claude') };
  if (!tools.stockfish && !process.env.STOCKFISH) fail('Stockfish tidak ditemukan. Pasang dulu: brew install stockfish');
  if (!tools.claude && !process.env.CLAUDE_BIN) console.warn('Claude CLI tidak ditemukan; penjelasan hanya dari data engine.');
  await stop();
  if (await portOpen()) fail(`Port ${PORT} sedang dipakai. Tutup dulu server yang jalan di terminal, lalu ulangi.`);

  const path = [...new Set([node, tools.stockfish, tools.claude].filter(Boolean).map((p) => dirname(p)).concat('/usr/bin', '/bin', '/usr/sbin', '/sbin'))];
  const env = { PATH: path.join(delimiter), ...Object.fromEntries(SETTINGS.filter((k) => process.env[k]).map((k) => [k, process.env[k]])) };
  mkdirSync(dirname(PLIST), { recursive: true });
  mkdirSync(dirname(LOG), { recursive: true });
  writeFileSync(PLIST, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${esc(node)}</string><string>${esc(join(ROOT, 'server/index.js'))}</string></array>
  <key>WorkingDirectory</key><string>${esc(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env).map(([k, v]) => `    <key>${k}</key><string>${esc(v)}</string>`).join('\n')}
  </dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardOutPath</key><string>${esc(LOG)}</string>
  <key>StandardErrorPath</key><string>${esc(LOG)}</string>
</dict>
</plist>
`);
  launchctl('bootstrap', DOMAIN, PLIST);
  if (!await until(portOpen)) fail(`Server belum menyala. Lihat log: ${LOG}`);
  console.log(`Catur Review menyala di http://localhost:${PORT} dan akan menyala sendiri setiap login.`);
}

async function off() {
  await stop();
  rmSync(PLIST, { force: true });
  console.log('Autostart dicabut dan server dimatikan.');
}

if (process.platform !== 'darwin') fail('Autostart hanya untuk macOS.');
const run = { on, off }[process.argv[2]];
if (!run) fail('Pakai: npm run autostart:on atau npm run autostart:off');
await run();
