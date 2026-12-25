// Partikel dan guncangan. Semuanya mati bila sistem meminta "reduce motion".
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
const cv = document.getElementById('fx'), c = cv.getContext('2d');
let parts = [], raf = 0, prev = 0;
function size() { const d = devicePixelRatio || 1; cv.width = innerWidth * d; cv.height = innerHeight * d; c.setTransform(d, 0, 0, d, 0, 0); }
addEventListener('resize', size); size();

const DRAW = {
  dot: (p) => { c.beginPath(); c.arc(0, 0, p.r, 0, 7); c.fill(); },
  rect: (p) => c.fillRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2),
  spark: (p) => { const r = p.r * 2; c.beginPath(); for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4, l = i % 2 ? r * 0.22 : r; c.lineTo(Math.cos(a) * l, Math.sin(a) * l); } c.fill(); },
  shard: (p) => { c.beginPath(); c.moveTo(-p.r, p.r); c.lineTo(p.r * 1.3, p.r * 0.2); c.lineTo(-p.r * 0.2, -p.r * 1.3); c.fill(); },
};
function loop(t) {
  const dt = Math.min(0.04, (t - prev) / 1000 || 0.016); prev = t;
  c.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => (p.life -= dt) > 0);
  for (const p of parts) {
    if ((p.wait -= dt) > 0) { p.life += dt; continue; }
    p.vy += p.g * dt; p.vx *= p.drag; p.vy *= p.drag; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.spin * dt;
    c.save(); c.globalAlpha = Math.min(1, p.life / (p.max * 0.5)); c.fillStyle = p.color; c.translate(p.x, p.y); c.rotate(p.rot); DRAW[p.shape](p); c.restore();
  }
  raf = parts.length ? requestAnimationFrame(loop) : 0;
}
export function burst(x, y, { n = 24, colors = ['#fff'], shape = 'dot', speed = 260, g = 300, life = 0.8, r = 4, up = 0, wait = 0, drag = 0.97 } = {}) {
  if (calm.matches) return;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 7, s = speed * (0.3 + Math.random() * 0.8), l = life * (0.6 + Math.random() * 0.6);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - up, g, drag, r: r * (0.5 + Math.random()), life: l, max: l, wait: wait * Math.random(), color: colors[i % colors.length], rot: a, spin: (Math.random() - 0.5) * 12, shape });
  }
  if (!raf) { prev = performance.now(); raf = requestAnimationFrame(loop); }
}
export function clearFx() { parts = []; c.clearRect(0, 0, innerWidth, innerHeight); }
export function confetti() {
  const colors = ['#81b64c', '#26c2a3', '#f7c631', '#fa412d', '#749bbf', '#fff'];
  for (const [x, k] of [[0.2, 1], [0.8, 1], [0.5, 1.2]]) burst(innerWidth * x, innerHeight * 0.65, { n: 60, colors, shape: 'rect', speed: 420 * k, up: 480, g: 700, life: 2.2, r: 5, wait: 0.25, drag: 0.985 });
}
export function shake(el, power = 8) {
  if (calm.matches) return;
  el.animate(Array.from({ length: 9 }, (_, i) => { const k = power * (1 - i / 8); return { transform: `translate(${(i % 2 ? 1 : -1) * k}px, ${(i % 3 - 1) * k * 0.6}px) rotate(${(i % 2 ? 1 : -1) * k * 0.06}deg)` }; }), { duration: 480, easing: 'ease-out' });
}
/** Efek untuk label langkah pada petak (rect). */
export function labelFx(label, rect, boardEl) {
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  boardEl.querySelectorAll('.ring').forEach((r) => r.remove());
  const ring = (color, n = 1) => { if (calm.matches) return; for (let i = 0; i < n; i++) { const d = document.createElement('i'); const b = boardEl.getBoundingClientRect(); d.className = 'ring'; d.style.cssText = `--c:${color};left:${x - b.left}px;top:${y - b.top}px;animation-delay:${i * 130}ms`; d.onanimationend = () => d.remove(); boardEl.append(d); } };
  if (label === 'brilliant') { ring('#26c2a3', 3); burst(x, y, { n: 60, colors: ['#26c2a3', '#8ff5e0', '#fff'], shape: 'spark', speed: 420, g: 60, life: 1.3, r: 6, wait: 0.15 }); }
  else if (label === 'great') { ring('#749bbf', 2); burst(x, y, { n: 26, colors: ['#749bbf', '#cfe3f7'], shape: 'spark', speed: 280, g: 80, r: 5 }); }
  else if (label === 'best') { ring('#81b64c'); burst(x, y, { n: 10, colors: ['#b5e082', '#81b64c'], shape: 'spark', speed: 170, g: 120, life: 0.6, r: 4 }); }
  else if (label === 'blunder') { shake(boardEl, 11); ring('#fa412d'); burst(x, y, { n: 40, colors: ['#fa412d', '#8f1d12', '#ffb3aa'], shape: 'shard', speed: 380, g: 900, up: 120, life: 1, r: 7 }); boardEl.classList.remove('hit'); void boardEl.offsetWidth; boardEl.classList.add('hit'); }
  else if (label === 'mistake' || label === 'miss') { shake(boardEl, 5); burst(x, y, { n: 14, colors: [label === 'miss' ? '#ff7769' : '#ffa459'], shape: 'shard', speed: 220, g: 600, r: 5 }); }
  else if (label === 'book') burst(x, y, { n: 8, colors: ['#d5a47d', '#f3dfcc'], shape: 'rect', speed: 120, g: 90, life: 0.9, r: 5 });
}
export const captureFx = (rect) => burst(rect.left + rect.width / 2, rect.top + rect.height / 2, { n: 12, colors: ['#d8c7a8', '#8b7a5e'], speed: 170, g: 500, life: 0.45, r: 3 });
