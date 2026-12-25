/** Pergeseran besar yang layak dikomentari: 'slip' = pemain memberi peluang, 'gift' = lawannya. `before` dan `after` = peluang menang Putih. */
export function turning(before, after, mover, me) {
  const loss = mover === 'w' ? before - after : after - before;
  return loss < 0.15 ? null : mover === me ? 'slip' : 'gift';
}
