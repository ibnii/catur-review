// Lencana label langkah, digambar sebagai SVG.
const bang = (x) => `<path d="M${x - 1.9} 4.600h3.800l-.65 7.900h-2.500z"/><circle cx="${x}" cy="15.600" r="1.750"/>`;
const ask = (x) => `<path d="M${x - 3.1} 7.700C${x - 2.9} 5.300 ${x - 1.400} 4.200 ${x + .2} 4.200c2 0 3.300 1.200 3.300 2.900 0 2.800-2.600 2.700-2.600 5.200" fill="none" stroke="#fff" stroke-width="2.300" stroke-linecap="round"/><circle cx="${x + .7}" cy="15.700" r="1.500"/>`;
export const LABELS = {
  brilliant: { name: 'Brilliant', color: '#26c2a3', g: bang(7) + bang(13) },
  great: { name: 'Great', color: '#749bbf', g: bang(10) },
  best: { name: 'Best', color: '#81b64c', g: '<path d="M10 3.300l2 4.300 4.700.6-3.500 3.200.9 4.700L10 13.800l-4.100 2.300.9-4.700L3.300 8.200 8 7.600z"/>' },
  excellent: { name: 'Excellent', color: '#81b64c', g: '<path d="M4 9h2.700v7H4zM7.700 9.200 10.200 4c1.400 0 2 .9 1.800 2.100L11.600 8.300h3.300c1 0 1.600.9 1.300 1.800l-1.500 4.900c-.2.600-.7 1-1.400 1H9.500l-1.800-.8z"/>' },
  good: { name: 'Good', color: '#95b776', g: '<path d="M4.800 10.400l3.500 3.500 7-7.500" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>' },
  book: { name: 'Book', color: '#d5a47d', g: '<path d="M9.500 6.200C8 5 5.900 4.700 3.800 5v9.300c2.100-.3 4.200 0 5.700 1.200zM10.500 6.200C12 5 14.100 4.700 16.200 5v9.300c-2.100-.3-4.200 0-5.700 1.200z"/>' },
  inaccuracy: { name: 'Inaccuracy', color: '#f7c631', g: ask(6.300) + bang(14.300) },
  mistake: { name: 'Mistake', color: '#ffa459', g: ask(9.700) },
  miss: { name: 'Miss', color: '#ff7769', g: '<path d="M6 6l8 8M14 6l-8 8" fill="none" stroke="#fff" stroke-width="2.700" stroke-linecap="round"/>' },
  blunder: { name: 'Blunder', color: '#fa412d', g: ask(5.900) + ask(13.600) },
  forced: { name: 'Forced', color: '#96af8b', g: '<path d="M4 8.300h6V5l6.300 5-6.300 5v-3.300H4z"/>' },
};
export const ORDER = Object.keys(LABELS);
export const icon = (label, size = 22) => {
  const l = LABELS[label];
  return `<svg class="lab" width="${size}" height="${size}" viewBox="0 0 20 20" role="img" aria-label="${l.name}"><circle cx="10" cy="10" r="10" fill="${l.color}"/><g fill="#fff">${l.g}</g></svg>`;
};
const ui = (d, extra = '') => `<svg class="ui" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;
export const UI = {
  first: ui('<path d="M18 6l-7 6 7 6zM6 6v12"/>'), prev: ui('<path d="M15 5l-7 7 7 7"/>'), next: ui('<path d="M9 5l7 7-7 7"/>'), last: ui('<path d="M6 6l7 6-7 6zM18 6v12"/>'),
  play: ui('<path d="M7 5l12 7-12 7z" fill="currentColor"/>'), pause: ui('<path d="M8 5v14M16 5v14" stroke-width="3.500"/>'),
  refresh: ui('<path d="M20 11a8 8 0 10-2.300 6.200M20 4.500V11h-6.500"/>'),
  flip: ui('<path d="M7 4v14l-3-3M17 20V6l3 3"/>'), sound: ui('<path d="M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 010 6M19 6.500a8 8 0 010 11"/>'), mute: ui('<path d="M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5"/>'),
  voice: ui('<path d="M12 3a3 3 0 013 3v5a3 3 0 01-6 0V6a3 3 0 013-3zM5.500 11a6.500 6.500 0 0013 0M12 17.500V21"/>'), games: ui('<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 12h16M12 4v16"/>'),
  spark: ui('<path d="M11 4l2 5.500 5.500 2-5.500 2-2 5.500-2-5.500-5.500-2 5.500-2zM19 16.500v4M17 18.500h4"/>'),
  look: ui('<path d="M12 3.500a8.500 8.500 0 100 17c1.600 0 2-1 1.600-2.100-.6-1.700.4-2.900 2-2.900h2.200c1.700 0 2.700-1.200 2.700-3C20.500 7.300 16.700 3.500 12 3.500zM7.500 12h.01M9.500 8h.01M14.500 8h.01"/>'), close: ui('<path d="M6 6l12 12M18 6L6 18"/>'),
  versus: ui('<circle cx="12" cy="7" r="3.500"/><path d="M9 11h6M10.500 11c0 3-1 5-3 6.500h9c-2-1.500-3-3.500-3-6.500M6 20.500h12"/>'),
  camera: ui('<path d="M4 8h3l1.600-2.500h6.800L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
  target: ui('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 12h.01"/>'), chart: ui('<path d="M5 20v-7M12 20V4M19 20v-11"/>'), back: ui('<path d="M19 12H5M11 6l-6 6 6 6"/>'), link: ui('<path d="M9 5H5v14h14v-4M14 4h6v6M20 4l-9 9"/>'),
};
