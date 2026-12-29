// Memecah teks PGN menjadi game. Dipakai halaman (memilih game dan sisi) dan server (memeriksa isinya).
const TAG = /^\s*\[\s*(\w+)\s+"((?:\\.|[^"\\])*)"\s*\]/;

/** Satu entri per game: `pgn` yang sudah dirapikan, dan `headers` apa adanya. */
export function splitGames(text) {
  const out = [];
  let game = null, note = false;
  for (let line of String(text ?? '').replace(/[\uFEFF\u200B]/g, '').replace(/\u00A0/g, ' ').split(/\r\n?|\n/)) {
    if (!note && line.startsWith('%')) continue;
    for (let tag; !note && (tag = line.match(TAG)); line = line.slice(tag[0].length)) {
      if (!game || game.moves.length) out.push(game = { headers: {}, moves: [] });
      // chess.js tidak mengenal tanda kutip di dalam nilai.
      game.headers[tag[1]] = tag[2].replace(/\\?"/g, "'").replace(/\\\\?/g, '').trim();
    }
    if (!line.trim()) continue;
    if (!game) out.push(game = { headers: {}, moves: [] });
    // Hanya teks di luar komentar yang dirapikan. Komentar kurung kurawal bisa berlanjut ke baris berikutnya.
    let said = '';
    for (let rest = line; rest;) {
      const cut = rest.search(note ? /\}/ : /[{;]/), part = cut < 0 ? rest : rest.slice(0, cut), mark = cut < 0 ? '' : rest[cut];
      said += (note ? part : part.replace(/[–—]/g, '-').replace(/\s*\be\.p\./g, '')) + mark;
      rest = cut < 0 ? '' : rest.slice(cut + 1);
      if (mark === ';') { said += rest; break; }
      if (mark) note = !note;
    }
    game.moves.push(said);
  }
  return out.map(({ headers, moves }) => ({ headers, pgn: `${Object.entries(headers).map(([k, v]) => `[${k} "${v}"]\n`).join('')}\n${moves.join('\n')}` }));
}
/** Sisi yang dimainkan `user` menurut nama di PGN; 'lain' kalau namanya tidak ada. */
export function sideOf(headers, user) {
  const is = (name) => name?.trim().toLowerCase() === user?.toLowerCase();
  return !user ? 'lain' : is(headers.White) ? 'w' : is(headers.Black) ? 'b' : 'lain';
}
