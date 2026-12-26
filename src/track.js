// The circuit: a closed clockwise loop around an island. Sea on the left (d < 0), mountain on the right (d > 0).
export const HALF = 6.5, WALL = 8.3;
export function buildTrack() {
  const r = (a) => 392 + 74 * Math.sin(2 * a + 0.6) + 46 * Math.sin(3 * a + 2.1) + 31 * Math.sin(5 * a + 0.7) + 15.5 * Math.sin(8 * a + 1.2);
  const raw = []; const M = 6000;
  for (let i = 0; i <= M; i++) { const a = (i / M) * Math.PI * 2, R = r(a); raw.push([Math.cos(a) * R, Math.sin(a) * R]); }
  let L = 0; const cum = [0];
  for (let i = 1; i <= M; i++) { L += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); cum.push(L); }
  const N = Math.round(L / 2), step = L / N, x = new Float32Array(N), z = new Float32Array(N);
  for (let i = 0, j = 0; i < N; i++) { const s = i * step; while (cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j]); x[i] = raw[j][0] + t * (raw[j + 1][0] - raw[j][0]); z[i] = raw[j][1] + t * (raw[j + 1][1] - raw[j][1]); }
  // rotate the start to the longest straight
  const curv = (i) => { const a = (i - 6 + N) % N, b = (i + 6) % N; const h0 = Math.atan2(x[i] - x[a], z[i] - z[a]), h1 = Math.atan2(x[b] - x[i], z[b] - z[i]); let d = h0 - h1; d = Math.atan2(Math.sin(d), Math.cos(d)); return d / (6 * step); };
  let best = 1e9, off = 0; const W = 75;
  for (let i = 0; i < N; i += 3) { let m = 0; for (let j = -W * 0.4; j < W; j += 5) m = Math.max(m, Math.abs(curv((i + Math.round(j) + N) % N))); if (m < best) { best = m; off = i; } }
  const X = new Float32Array(N), Z = new Float32Array(N), TX = new Float32Array(N), TZ = new Float32Array(N), K = new Float32Array(N);
  for (let i = 0; i < N; i++) { const j = (i + off) % N, a = (j - 1 + N) % N, b = (j + 1) % N; X[i] = x[j]; Z[i] = z[j]; const dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz); TX[i] = dx / l; TZ[i] = dz / l; K[i] = curv(j); }
  const at = (s, d = 0, out = {}) => {
    s = ((s % L) + L) % L; const f = s / step, i = Math.floor(f) % N, j = (i + 1) % N, t = f - Math.floor(f);
    let tx = TX[i] + t * (TX[j] - TX[i]), tz = TZ[i] + t * (TZ[j] - TZ[i]); const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    out.tx = tx; out.tz = tz; out.k = K[i] + t * (K[j] - K[i]); out.x = X[i] + t * (X[j] - X[i]) - tz * d; out.z = Z[i] + t * (Z[j] - Z[i]) + tx * d; out.h = Math.atan2(tx, tz); out.s = s; return out;
  };
  const locate = (px, pz, hint, out = {}) => {
    let bi = 0, bd = 1e12; const test = (i) => { i = ((i % N) + N) % N; const q = (X[i] - px) ** 2 + (Z[i] - pz) ** 2; if (q < bd) { bd = q; bi = i; } };
    if (hint == null) for (let i = 0; i < N; i++) test(i); else { const c = Math.round(hint / step); for (let i = -14; i <= 14; i++) test(c + i); }
    const ex = px - X[bi], ez = pz - Z[bi], al = ex * TX[bi] + ez * TZ[bi];
    out.s = (((bi * step + al) % L) + L) % L; out.d = ex * -TZ[bi] + ez * TX[bi]; out.tx = TX[bi]; out.tz = TZ[bi]; out.k = K[bi]; return out;
  };
  return { N, L, step, X, Z, TX, TZ, K, at, locate };
}
