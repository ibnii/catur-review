// Aturan posisi bebas (dari foto atau susunan sendiri), dipakai server dan browser. placement = bagian pertama FEN.
const COLOR = { w: 'putih', b: 'hitam' }, NAME = { w: 'Putih', b: 'Hitam' };
const other = (c) => (c === 'w' ? 'b' : 'w');
const colorOf = (p) => (p === p.toUpperCase() ? 'w' : 'b');
const SQ = /^[a-h][1-8]$/;
const expand = (placement) => placement.replace(/\d/g, (n) => '.'.repeat(+n)).replaceAll('/', '');

/** 8 baris seperti terlihat di gambar ('.' = kosong) menjadi placement dari sudut pandang Putih. */
export function toPlacement(rows, bottom) {
  if (!Array.isArray(rows) || rows.length !== 8 || !rows.every((r) => /^[KQRBNPkqrbnp.]{8}$/.test(r))) throw new Error('Baris papan tidak lengkap');
  const p = rows.map((r) => r.replace(/\.+/g, (m) => m.length)).join('/');
  return bottom === 'b' ? rotate(p) : p;
}
/** Putar papan 180 derajat. Tiap angka cuma satu digit, jadi cukup dibalik. */
export const rotate = (placement) => [...placement].reverse().join('');
export function pieceAt(placement, sq) {
  const p = expand(placement)[(8 - +sq[1]) * 8 + sq.charCodeAt(0) - 97];
  return p === '.' ? null : p;
}
/** Hak rokade yang mungkin: raja dan bentengnya masih di petak awal. */
export function castles(placement) {
  const at = (sq, p) => pieceAt(placement, sq) === p;
  return [['K', 'e1', 'K', 'h1', 'R'], ['Q', 'e1', 'K', 'a1', 'R'], ['k', 'e8', 'k', 'h8', 'r'], ['q', 'e8', 'k', 'a8', 'r']]
    .filter(([, ks, k, rs, r]) => at(ks, k) && at(rs, r)).map((x) => x[0]).join('');
}
/** Petak langkah terakhir hanya dipercaya kalau asalnya kosong dan tujuannya berisi. */
export function cleanLast(placement, last) {
  if (!Array.isArray(last) || last.length !== 2 || !last.every((s) => SQ.test(s))) return null;
  const [a, b] = last.map((s) => pieceAt(placement, s));
  return !a && b ? [...last] : a && !b ? [last[1], last[0]] : null;
}
const count = (placement, re) => (placement.match(re) ?? []).length;
const oneKingEach = (placement) => count(placement, /K/g) === 1 && count(placement, /k/g) === 1;
function checked(Chess, placement) {
  const g = new Chess(`${placement} w - - 0 1`, { skipValidation: true });
  return ['w', 'b'].filter((c) => g.isAttacked(g.findPiece({ type: 'k', color: c })[0], other(c)));
}
/** Urutan bukti: langkah terakhir yang disorot, petunjuk lain di gambar, raja yang diskak, lalu Putih. */
export function guessTurn(Chess, placement, last, hint) {
  const inCheck = oneKingEach(placement) ? checked(Chess, placement) : [];
  const turn = last ? other(colorOf(pieceAt(placement, last[1]))) : hint === 'w' || hint === 'b' ? hint : inCheck[0] ?? 'w';
  return inCheck.length === 1 ? inCheck[0] : turn;
}
/** Alasan posisi tidak bisa dianalisis; kosong berarti aman untuk Stockfish. */
export function issues(Chess, placement, turn) {
  const out = [];
  for (const c of ['w', 'b']) {
    const only = placement.replace(c === 'w' ? /[^A-Z]/g : /[^a-z]/g, '').toLowerCase();
    if (count(only, /k/g) !== 1) out.push(`Harus ada tepat satu raja ${COLOR[c]}.`);
    if (count(only, /p/g) > 8) out.push(`Bidak ${COLOR[c]} terlalu banyak (paling banyak 8).`);
    else if (only.length > 16) out.push(`Buah ${COLOR[c]} terlalu banyak (paling banyak 16).`);
  }
  const ranks = placement.split('/');
  if (/p/i.test(ranks[0] + ranks[7])) out.push('Bidak tidak mungkin ada di baris 1 atau 8.');
  if (out.length) return out;
  const inCheck = checked(Chess, placement);
  if (inCheck.length === 2) return ['Kedua raja tidak bisa diskak bersamaan.'];
  if (inCheck[0] === other(turn)) return [`Raja ${COLOR[inCheck[0]]} sedang diskak, jadi gilirannya harus ${NAME[inCheck[0]]}.`];
  return out;
}
export function buildFen({ placement, turn, castling = '', last = null }) {
  const can = castles(placement), rights = [...can].filter((c) => castling.includes(c)).join('') || '-';
  let ep = '-';
  if (last) {
    const [from, to] = last, p = pieceAt(placement, to), ranks = turn === 'b' ? ['2', '4', '3'] : ['7', '5', '6'];
    if (p === (turn === 'b' ? 'P' : 'p') && from[0] === to[0] && from[1] === ranks[0] && to[1] === ranks[1]) ep = to[0] + ranks[2];
  }
  return `${placement} ${turn} ${rights} ${ep} 0 1`;
}
/** Arti evaluasi (sudut pandang Putih) dalam satu kalimat. */
export function verdict(e) {
  if (e.winner) return `Skakmat, ${NAME[e.winner]} menang.`;
  if (e.mate !== undefined) return `${NAME[e.mate > 0 ? 'w' : 'b']} bisa memaksa skakmat dalam ${Math.abs(e.mate)} langkah.`;
  const a = Math.abs(e.cp), who = NAME[e.cp > 0 ? 'w' : 'b'];
  return a < 50 ? 'Posisinya kira-kira seimbang.' : a < 150 ? `${who} sedikit lebih baik.` : a < 400 ? `${who} unggul jelas.` : `${who} unggul telak.`;
}
