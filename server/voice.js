// Sebutan pemain dalam penjelasan. Di game sendiri ada murid: "kamu" dan "lawan". Di game orang lain tidak ada,
// jadi teksnya disusun dengan "Putih" dan "Hitam", lalu diganti nama pemain tepat sebelum dikirim ke halaman.
// Dengan begitu pemeriksa klaim dan Claude tidak pernah melihat username, yang bisa mirip notasi langkah.
export const SIDE = { w: 'Putih', b: 'Hitam' };
export const isGuest = (game) => game.src === 'lain';
/** Warna murid, atau null kalau game ini milik orang lain. */
export const studentOf = (game) => (isGuest(game) ? null : game.color);
/** Pasang nama pemain di teks game orang lain. "putih" dan "hitam" berhuruf kecil adalah warna petak, jadi dibiarkan. */
export const named = (text, game) => (text && isGuest(game) ? text.replace(/\b(?:Putih|Hitam)\b/g, (s) => (s === SIDE.w ? game.me : game.foe).name) : text);
/** Ganti label "murid" dan "lawan" di DATA atau prompt dengan sebutan netral. Murid dihitung sebagai Putih. */
export const neutral = (text) => text.replace(/(?<![a-z])murid(?![a-z])/gi, SIDE.w).replace(/(?<![a-z])lawan(?![a-z])/gi, SIDE.b);
