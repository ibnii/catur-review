// Semua suara disintesis langsung dengan Web Audio, tanpa file.
let ctx, out;
export const prefs = Object.assign({ sound: true, voice: false }, JSON.parse(localStorage.getItem('prefs') || '{}'));
export const savePrefs = () => localStorage.setItem('prefs', JSON.stringify(prefs));

function ready() {
  if (!prefs.sound) return false;
  if (!ctx) {
    ctx = new AudioContext();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = 0.55;
    out.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}
function tone(f, { t = 0, d = 0.2, v = 0.3, type = 'sine', to, a = 0.004 } = {}) {
  const at = ctx.currentTime + t, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, at);
  if (to) o.frequency.exponentialRampToValueAtTime(to, at + d);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  o.connect(g).connect(out); o.start(at); o.stop(at + d + 0.02);
}
function noise({ t = 0, d = 0.06, v = 0.5, f = 1800, q = 1, type = 'bandpass', to } = {}) {
  const at = ctx.currentTime + t, n = Math.ceil(ctx.sampleRate * d), b = ctx.createBuffer(1, n, ctx.sampleRate), x = b.getChannelData(0);
  for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 2;
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; fl.type = type; fl.frequency.setValueAtTime(f, at); fl.Q.value = q; if (to) fl.frequency.exponentialRampToValueAtTime(to, at + d);
  g.gain.value = v; s.connect(fl).connect(g).connect(out); s.start(at);
}
// Karakter kalem: ketukan kayu berlapis kain dan nada sinus pendek. Tanpa gergaji, kotak, atau desis tinggi.
const wood = (t = 0, p = 1, v = 1) => { noise({ t, d: 0.05, f: 620 * p, q: 0.6, type: 'lowpass', v: 0.6 * v }); tone(165 * p, { t, d: 0.08, v: 0.23 * v, to: 115 * p, a: 0.006 }); };
const soft = (notes, step = 0.11, v = 0.06, d = 0.7) => notes.forEach((f, i) => tone(f, { t: 0.05 + i * step, d, v, a: 0.03 }));

const S = {
  move: () => wood(),
  capture: () => { wood(0, 0.85, 1.15); wood(0.05, 0.7, 0.5); },
  check: () => { wood(); soft([587], 0, 0.06, 0.45); },
  castle: () => { wood(); wood(0.13, 0.9, 0.8); },
  promote: () => { wood(); soft([392, 523, 659]); },
  mate: () => { wood(0, 0.75, 1.1); soft([262, 330, 392, 523], 0.16, 0.07, 1.2); },
  brilliant: () => soft([523, 659, 784, 1047], 0.1, 0.065, 1.1),
  great: () => soft([523, 784], 0.11, 0.06, 0.8),
  book: () => noise({ d: 0.16, f: 900, to: 450, type: 'lowpass', v: 0.14 }),
  inaccuracy: () => soft([392, 349], 0.13, 0.05, 0.5),
  mistake: () => soft([349, 294], 0.15, 0.06, 0.6),
  miss: () => soft([370, 294], 0.15, 0.06, 0.6),
  blunder: () => { tone(98, { d: 0.5, v: 0.17, to: 62, a: 0.015 }); soft([311, 262, 208], 0.17, 0.06, 0.75); },
  // best, excellent, good, dan forced sengaja hening: cukup bunyi buahnya saja.
  click: () => noise({ d: 0.025, f: 700, type: 'lowpass', v: 0.12 }),
  tick: (p = 0) => tone(260 + p * 180, { d: 0.05, v: 0.018, a: 0.01 }),
  fanfare: () => soft([392, 523, 659], 0.12, 0.06, 0.9),
  wrong: () => soft([262, 220], 0.13, 0.07, 0.4),
  combo: (n = 1) => { const r = 2 ** (Math.min(n, 12) / 12); soft([440 * r, 554 * r], 0.09, 0.06, 0.5); },
};
export const play = (name, arg) => { try { if (S[name] && ready()) S[name](arg); } catch { /* audio opsional */ } };
export function moveSound(san, captured) {
  play(san.includes('#') ? 'mate' : san.includes('+') ? 'check' : san.includes('=') ? 'promote' : san.startsWith('O-O') ? 'castle' : captured || san.includes('x') ? 'capture' : 'move');
}
export function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  if (!prefs.voice || !text) return;
  const u = new SpeechSynthesisUtterance(text), v = speechSynthesis.getVoices().find((x) => x.lang.replace('_', '-').startsWith('id'));
  if (v) u.voice = v;
  u.lang = 'id-ID'; u.rate = 1.08;
  speechSynthesis.speak(u);
}
