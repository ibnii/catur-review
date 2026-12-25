// Kesimpulan di halaman Pola, dipisah dari tampilannya supaya bisa diuji.
export const pct = (o) => Math.round((o.bad / o.n) * 100);
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
/** Di bawah ini persentasenya terlalu mudah goyah untuk dijadikan kesimpulan. */
export const ENOUGH = 20, CLEAR = 5;

/** Kelompok yang paling sering salah, atau null kalau datanya sedikit atau bedanya tipis. */
export function weakest(groups) {
  const ok = groups.filter((g) => g.n >= ENOUGH).sort((a, b) => b.bad / b.n - a.bad / a.n);
  return ok.length > 1 && pct(ok[0]) - pct(ok[1]) >= CLEAR ? ok[0] : null;
}
/** Kebalikannya: satu kelompok yang jauh lebih aman daripada semua yang lain. */
export function safest(groups) {
  const ok = groups.filter((g) => g.n >= ENOUGH).sort((a, b) => a.bad / a.n - b.bad / b.n);
  return ok.length > 2 && pct(ok[1]) - pct(ok[0]) >= CLEAR ? ok[0] : null;
}
/** Bandingkan lima game terakhir dengan game sebelumnya. */
export function trend(acc) {
  if (acc.length < 10) return 'Akurasi tiap game';
  const d = mean(acc.slice(-5)) - mean(acc.slice(0, -5));
  return d >= 3 ? 'Lima game terakhirmu lebih akurat' : d <= -3 ? 'Lima game terakhirmu kurang akurat' : 'Akurasimu masih stabil';
}
