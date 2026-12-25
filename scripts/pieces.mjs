// Membuat public/pieces.css dan public/board.svg. Jalankan: node scripts/pieces.mjs
import { writeFileSync } from 'node:fs';
const T = {
  white: { f: '#f9f9f9', s: '#d3d2cf', o: '#3a3735', h: '#ffffff', e: '#3a3735' },
  black: { f: '#5a5957', s: '#454442', o: '#262422', h: '#85837f', e: '#1f1d1c' },
};
const BASE = 'M21 89.500V80Q21 74 28 73.500Q50 70.500 72 73.500Q79 74 79 80V89.500Z';
// body: siluet; shade: sisi kanan yang gelap; extra: detail di atasnya
const P = {
  pawn: { body: ['M37 56Q35 72 27 78Q23 82 23.500 89.500H76.500Q77 82 73 78Q65 72 63 56Z', 'M40 46L34 50Q33 56 38 56H62Q67 56 66 50L60 46Z', 'M50 21.500A13.700 13.700 0 1 1 49.900 21.500Z'],
    shade: ['M52 57H61.500Q63.500 72 72 79Q75.500 82 75 88H71Q70 70 52 57Z', 'M58 47L64.500 51Q65 54.500 61.500 54.500H50Z', 'M56 24A13 13 0 0 1 57 46Q64 36 56 24Z'] },
  rook: { body: ['M34 38L29 76H71L66 38Z', 'M25 18.500Q31 16.500 35.500 16.500L37.500 25H42.500L43.500 15.800Q50 15 56.500 15.800L57.500 25H62.500L64.500 16.500Q69 16.500 75 18.500L73 35Q71.500 40.500 66 40.500Q50 38 34 40.500Q28.500 40.500 27 35Z', BASE],
    shade: ['M53 41Q61 41 64.500 42L69 73H62Q63 52 53 41Z', 'M69 18.500L73.200 19.700L71.500 34.500Q70 39 65 39Q69 33 69 18.500Z'] },
  bishop: { body: ['M50 21C38 30 26 42 26 57Q26 68 34 76H66Q74 68 74 57Q74 47 62 33L52.500 52V56H47V50L57 27.500Q53.500 23.500 50 21Z', 'M50 8.500A7 7 0 1 1 49.900 8.500Z', BASE],
    shade: ['M63 37Q72.500 48 72.500 57Q72.500 67 66 73.500H57Q69 59 63 37Z'] },
  king: { body: ['M50 36C42 26 13 24 13 44C13 57 25 64 30 77H70C75 64 87 57 87 44C87 24 58 26 50 36Z', 'M45.500 34V21H39V13H45.500V7.500H54.500V13H61V21H54.500V34Z', BASE],
    hole: ['M44.500 59V46Q38 38 31.500 42Q26 47 34 54L39.500 59Z', 'M55.500 59V46Q62 38 68.500 42Q74 47 66 54L60.500 59Z'],
    shade: ['M74 32Q85.500 34 85.500 44C85.500 56 74 62 69 73.500H61Q66 64 74 56Q83 46 74 32Z'] },
  queen: { body: ['M19 35L31 77H69L81 35L64.500 52L60 20L50 46L40 20L35.500 52Z', 'M18.500 25.500A8 8 0 1 1 18.400 25.500Z', 'M39 9.500A8 8 0 1 1 38.900 9.500Z', 'M61 9.500A8 8 0 1 1 60.900 9.500Z', 'M81.500 25.500A8 8 0 1 1 81.400 25.500Z', BASE],
    shade: ['M78.500 41L69 74H60Q65 62 64.800 54.500Z'] },
  knight: { body: ['M39 10.500Q43 13 46 19Q72 21 78 46Q80 60 72 77H33Q31 66 42 57Q49 51 49 43Q43 50 35 50L28 57Q26 59.500 23 57.500Q14.500 57 15 50Q21 40 26 27Q29 21 36 18.500Q36 14 39 10.500Z', 'M23 89.500V80Q23 74.500 30 74Q52 71.500 74 74Q81 74.500 81 80V89.500Z'],
    shade: ['M57 23.500Q73 29 76.500 47Q78 60 71 74H58Q72 52 57 23.500Z'], extra: (c) => `<path d="M36 31.500Q40 25.500 43.500 29.500Q42 34 36 31.500Z" fill="${c.e}"/><path d="M20.500 51.500Q22 49 24 49.500" fill="none" stroke="${c.o}" stroke-width="2.200" stroke-linecap="round"/>` },
};
const svg = (name, c) => {
  const p = P[name], all = [...p.body], base = name !== 'pawn' ? all.pop() : null;
  const path = (d, a) => `<path d="${d}" ${a}/>`, line = `fill="${c.f}" stroke="${c.o}" stroke-width="3" stroke-linejoin="round"`;
  let s = all.map((d) => path(d, line)).join('');
  if (p.hole) s += p.hole.map((d) => path(d, `fill="${c.o}" fill-opacity=".72" stroke="${c.o}" stroke-width="3" stroke-linejoin="round"`)).join('');
  s += p.shade.map((d) => path(d, `fill="${c.s}"`)).join('') + (p.extra?.(c) ?? '');
  if (base) s += path(base, line) + path(name === 'knight' ? 'M28.500 77.500Q52 74.500 75.500 77.500' : 'M26.500 77Q50 74 73.500 77', `fill="none" stroke="${c.h}" stroke-width="2" stroke-linecap="round"`);
  else s += path('M28 87H72', `stroke="${c.s}" stroke-width="1.500"`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${s}</svg>`;
};
const uri = (s) => `url("data:image/svg+xml,${encodeURIComponent(s).replace(/%20/g, ' ').replace(/%3D/g, '=').replace(/%2F/g, '/').replace(/%22/g, "'")}")`;
let css = '/* Dibuat oleh scripts/pieces.mjs */\n';
for (const [n, c] of Object.entries(T)) for (const k in P) css += `:is(.cg-wrap piece,.cap).${k}.${n}{background-image:${uri(svg(k, c))}}\n`;
writeFileSync(new URL('../public/pieces.css', import.meta.url), css);

const sq = (x, y, k) => `<g transform="translate(${x} ${y})"><path d="M0 0h100v100H0z" fill="url(#${k}1)"/><path d="M0 36h100v64H0z" fill="url(#${k}2)"/><path d="M1 1h98v98H1z" fill="none" stroke="${k === 'l' ? '#dcebe9' : '#8d7f80'}" stroke-opacity=".45" stroke-width="2"/></g>`;
const gr = (id, a, b) => `<linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
writeFileSync(new URL('../public/board.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs>${gr('l1', '#a1a8a7', '#b3b4b4')}${gr('l2', '#bcbcbc', '#c8d1d0')}${gr('d1', '#524843', '#5a504b')}${gr('d2', '#635a56', '#766a6b')}</defs>${sq(0, 0, 'l')}${sq(100, 0, 'd')}${sq(0, 100, 'd')}${sq(100, 100, 'l')}</svg>`);
