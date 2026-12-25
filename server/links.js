// Membaca isian kotak "Buka game atau pemain lain": link game, link profil, atau username chess.com.
const bad = (message) => Object.assign(new Error(message), { status: 400 });
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
/** Huruf yang boleh dipakai username chess.com. */
export const NAME = /^[a-z0-9_-]{2,30}$/i;
// Nomor game live dan daily bisa sama untuk dua game yang berbeda, jadi jenisnya ikut dibaca dari link.
const GAME = new RegExp(`/(?:game/(live|daily)|(live|daily)/game|game)/(\\d+|${UUID})(?=/|$)`, 'i');
const PLAYER = /^\/(?:member|games\/archive|stats\/[a-z]+(?:\/[a-z0-9]+)?)\/([^/]+)/i;

/** { kind: 'game', type: 'live'|'daily'|null, id } atau { kind: 'player', user }. Isian lain melempar galat berstatus 400. */
export function readTarget(text) {
  const said = String(text ?? '').trim();
  if (!said) throw bad('Tempel link game, link profil, atau ketik username chess.com.');
  // Teks "bagikan" dari chess.com memuat link di tengah kalimat.
  const link = said.match(/(?:https?:\/\/|www\.|\b[\w-]+(?:\.[\w-]+)+\/)\S*/i)?.[0];
  if (!link) {
    const user = said.replace(/^@/, '');
    if (!NAME.test(user)) throw bad('Itu bukan link atau username chess.com. Username hanya berisi huruf, angka, garis bawah, dan tanda hubung.');
    return { kind: 'player', user: user.toLowerCase() };
  }
  let url = null;
  try { url = new URL(/^https?:/i.test(link) ? link : `https://${link}`); } catch { /* dijelaskan di bawah */ }
  if (!url || !/(?:^|\.)chess\.com$/i.test(url.hostname)) throw bad('Yang bisa dibuka hanya link dari chess.com.');
  const path = url.pathname.replace(/[.,;)]+$/, ''), game = path.match(GAME);
  if (game) return { kind: 'game', type: (game[1] ?? game[2])?.toLowerCase() ?? null, id: game[3].toLowerCase() };
  const user = path.match(PLAYER)?.[1];
  if (user && NAME.test(user)) return { kind: 'player', user: user.toLowerCase() };
  throw bad('Link chess.com ini bukan link game atau profil. Contohnya chess.com/game/live/123 atau chess.com/member/nama.');
}
