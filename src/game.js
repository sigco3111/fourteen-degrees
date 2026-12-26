// Driving model, rivals and race rules. Pure simulation: no rendering in here.
import { WALL, HALF } from './track.js';
export const GEARS = [0, 17, 30, 44, 59, 75, 104], LAPS = 3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Player {
  constructor(track) { this.t = track; this.loc = {}; this.ev = {}; }
  place(s, d) { const p = this.t.at(s, d); Object.assign(this, { x: p.x, z: p.z, h: p.h, vx: 0, vz: 0, yaw: 0, steer: 0, nitro: .5, boosting: false, drift: false, gear: 1, rpm: .15, shift: 0, laps: s > this.t.L / 2 ? -1 : 0, hit: 0, roll: 0, pitch: 0, slip: 0, vf: 0, vr: 0, half: true, driftT: 0, off: 0, draft: 0, wrong: 0 }); this.t.locate(p.x, p.z, s, this.loc); this.s = this.loc.s; this.d = d; this.prevS = this.s; }
  get progress() { return this.laps * this.t.L + this.s; }
  step(dt, inp) {
    const f = [Math.sin(this.h), Math.cos(this.h)], r = [-f[1], f[0]]; let vf = this.vx * f[0] + this.vz * f[1], vr = this.vx * r[0] + this.vz * r[1]; const sp = Math.hypot(vf, vr);
    // engine, brakes, nitro
    this.boosting = inp.nitro && this.nitro > .01 && inp.gas > .1 && vf > 4; if (this.boosting) this.nitro = Math.max(0, this.nitro - dt * .20);
    const vmax = this.boosting ? 98 : 79; let a = 0; this.shift = Math.max(0, this.shift - dt);
    if (inp.gas > 0) a += inp.gas * (this.boosting ? 21 : 14.5) * Math.max(0, 1 - Math.pow(Math.max(0, vf) / vmax, 2.2)) * (this.shift > 0 ? .25 : 1); if (vf > vmax) a -= (vf - vmax) * .6;
    this.braking = false; if (inp.brake > 0) { if (vf > .6) { a -= 30 * inp.brake; this.braking = true; } else if (vf > -11) a -= 8 * inp.brake; }
    a -= vf * .035 + Math.sign(vf) * Math.min(Math.abs(vf) * 2, .7); a += this.draft * 3; if (inp.hand) a -= Math.sign(vf) * 5;
    // steering
    this.steer += clamp(inp.steer - this.steer, -dt * 6.5, dt * 6.5) * (Math.abs(inp.steer) < Math.abs(this.steer) ? 1.6 : 1); const av = Math.abs(vf), st = this.steer;
    if (!this.drift && inp.hand && av > 12 && Math.abs(st) > .25) { this.drift = true; this.driftT = 0; }
    if (this.drift) { this.driftT += dt; if ((!inp.hand && Math.abs(this.slip) < .10 && this.driftT > .35) || av < 7) this.drift = false; }
    const cap = this.drift ? 34 : 33, tgt = st * Math.sign(vf || 1) * Math.min(av / 5.2, cap / Math.max(av, 1)) * (this.drift ? 1.28 : 1); this.yaw += (tgt - this.yaw) * Math.min(1, dt * (this.drift ? 5 : 12)); this.h -= this.yaw * dt;
    vf += a * dt; const f2 = [Math.sin(this.h), Math.cos(this.h)], r2 = [-f2[1], f2[0]], wx = f[0] * vf + r[0] * vr, wz = f[1] * vf + r[1] * vr; let nf = wx * f2[0] + wz * f2[1], nr = wx * r2[0] + wz * r2[1];
    const m0 = Math.hypot(nf, nr); nr *= Math.exp(-dt * (this.drift ? 1.7 : 11.5)); const keep = Math.sqrt(Math.max(0, m0 * m0 - nr * nr)) * Math.sign(nf || 1); nf += (keep - nf) * (this.drift ? .80 : .90);
    this.slip = Math.atan2(nr, Math.max(4, Math.abs(nf))); if (this.drift && Math.abs(this.slip) > .12) this.nitro = Math.min(1, this.nitro + dt * .17 * Math.min(1.6, Math.abs(this.slip) * 3)); this.nitro = Math.min(1, this.nitro + dt * (.012 + this.draft * .07));
    this.vx = f2[0] * nf + r2[0] * nr; this.vz = f2[1] * nf + r2[1] * nr; this.x += this.vx * dt; this.z += this.vz * dt;
    // walls
    this.hit = Math.max(0, this.hit - dt * 3); const L = this.t.locate(this.x, this.z, this.loc.s, this.loc), cw = 1.0 + .9 * Math.abs(Math.sin(wrap(this.h - Math.atan2(L.tx, L.tz)))), lim = WALL + (L.d < 0 ? .55 : .5) - cw;
    if (Math.abs(L.d) > lim) { const sd = Math.sign(L.d), nx = -L.tz * sd, nz = L.tx * sd, vn = this.vx * nx + this.vz * nz, over = Math.abs(L.d) - lim; this.x -= nx * over; this.z -= nz * over; if (vn > 0) { const k = 1.25; this.vx -= nx * vn * k; this.vz -= nz * vn * k; const loss = Math.min(.30, vn * .018); this.vx *= 1 - loss; this.vz *= 1 - loss; if (vn > 1.5) { this.hit = Math.min(1, vn / 12); this.ev.hit = Math.max(this.ev.hit || 0, vn); this.drift = false; } const al = Math.atan2(L.tx, L.tz), da = wrap(al - this.h); if (Math.abs(da) < 1.3) this.h += da * Math.min(1, dt * 5 + vn * .012); } if (sp > 6) this.ev.scrape = sd; this.t.locate(this.x, this.z, L.s, L); }
    this.off = Math.abs(L.d) > HALF + .3 ? 1 : 0; if (this.off) { const q = Math.exp(-dt * .28); this.vx *= q; this.vz *= q; }
    // laps
    this.s = L.s; this.d = L.d; const ds = this.s - this.prevS; if (ds < -this.t.L / 2) { this.laps++; this.ev.lap = true; } else if (ds > this.t.L / 2) this.laps--; this.prevS = this.s;
    this.vf = this.vx * f2[0] + this.vz * f2[1]; this.vr = nr; const facing = f2[0] * L.tx + f2[1] * L.tz; this.wrong = facing < -.35 && this.vf > 4 ? this.wrong + dt : 0;
    // gearbox for sound and the tachometer
    const v = Math.abs(this.vf); let g = this.gear; if (g < 6 && v > GEARS[g] * .97 && this.shift <= 0) { g++; this.shift = .16; this.ev.shift = true; } else if (g > 1 && v < GEARS[g - 1] * .74) g--; this.gear = g; const lo = g > 1 ? GEARS[g - 1] * .52 : 0; const rt = clamp(.16 + .84 * (v - lo) / (GEARS[g] - lo), .13, 1.02) + (this.drift ? .06 : 0); this.rpm += (Math.max(rt, inp.gas * .2 + .13) - this.rpm) * Math.min(1, dt * 12);
    // body motion
    const latA = this.yaw * this.vf; this.roll += (clamp(latA * .0021, -.06, .06) - this.roll) * Math.min(1, dt * 6); this.pitch += (clamp(-a * .0011, -.024, .034) - this.pitch) * Math.min(1, dt * 5);
  }
}

export class Rival {
  constructor(track, i, skill) { Object.assign(this, { t: track, i, skill, p: {}, q: {} }); }
  place(s, d) { Object.assign(this, { s, d, v: 0, laps: s > this.t.L / 2 ? -1 : 0, lane: d, dv: 0, h: 0, brake: false, finish: 0, nit: 0 }); this.pose(0); }
  get progress() { return this.laps * this.t.L + this.s; }
  pose() { const p = this.t.at(this.s, this.d, this.p); this.x = p.x; this.z = p.z; this.h = p.h - Math.atan2(this.dv, Math.max(8, this.v)) * 1.0; }
  step(dt, all, player, go) {
    if (!go) { this.pose(); return; } let vt = 77 * this.skill; const T = this.t;
    for (let q = 6; q < 40 + this.v * 1.9; q += 9) { const k = Math.abs(T.at(this.s + q, 0, this.q).k); const vc = Math.sqrt(21.5 * this.skill * this.skill / Math.max(k, .0012)); vt = Math.min(vt, Math.sqrt(vc * vc + 2 * 15 * Math.max(0, q - 8))); }
    const gap = player ? this.progress - player.progress : 0; vt *= 1 - clamp(gap / 260, -.07, .085); // keeps the pack within sight
    const k0 = T.at(this.s + this.v * .9 + 6, 0, this.q).k; let want = clamp(k0 * 420, -3.7, 3.7) + this.lane * .4;
    for (const o of [...all, player]) { if (!o || o === this) continue; let g = o.progress - this.progress; if (g > 0 && g < 8 + this.v * .45 && Math.abs(o.d - this.d) < 2.5) { want = o.d > 0 ? o.d - 3.1 : o.d + 3.1; if (g < 7.5 && Math.abs(o.d - this.d) < 2.0) vt = Math.min(vt, Math.max(0, (o.vf ?? o.v) - 1)); } }
    want = clamp(want, -5.3, 5.3); const a = clamp((vt - this.v) * 2, -26, 13.8 * (1 - Math.pow(this.v / 96, 2))); this.brake = a < -4; this.v = Math.max(0, this.v + a * dt); this.acc = a;
    const tv = clamp((want - this.d) * 1.3, -4.6, 4.6) * Math.min(1, this.v / 12); this.dv += (tv - this.dv) * Math.min(1, dt * 3.2); this.d += this.dv * dt; if (Math.abs(this.d) > 7.2) { this.d = 7.2 * Math.sign(this.d); this.dv = 0; }
    const kk = T.at(this.s, 0, this.q).k; this.s += this.v * dt / Math.max(.6, 1 - kk * this.d); if (this.s >= T.L) { this.s -= T.L; this.laps++; } this.pose();
  }
}
/** car-to-car contact in track space */
export function contacts(player, rivals, dt) {
  const all = [player, ...rivals]; let hit = 0; player.draft = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const A = all[i], B = all[j], ds = B.progress - A.progress, dd = B.d - A.d; if (A === player && ds > 5 && ds < 26 && Math.abs(dd) < 1.5 && player.vf > 25) player.draft = 1 - ds / 30;
    const ox = 4.45 - Math.abs(ds), oy = 1.98 - Math.abs(dd); if (ox <= 0 || oy <= 0) continue; const isP = A === player, L = player.loc;
    if (oy < ox * .8) { const sd = Math.sign(dd) || 1; if (isP) { player.x -= -L.tz * sd * oy * .5; player.z -= L.tx * sd * oy * .5; const rel = (player.vx * -L.tz + player.vz * L.tx - B.dv) * sd; if (rel > 0) { player.vx -= -L.tz * sd * rel * .7; player.vz -= L.tx * sd * rel * .7; B.dv += sd * rel * .7; hit = Math.max(hit, rel); } } else { A.d -= sd * oy * .5; A.dv -= sd * .8; } B.d += sd * oy * .5; }
    else { const sd = Math.sign(ds) || 1, va = isP ? player.vf : A.v, rel = (va - B.v) * sd; if (isP) { player.x -= L.tx * sd * ox * .5; player.z -= L.tz * sd * ox * .5; if (rel > 0) { player.vx -= L.tx * sd * rel * .62; player.vz -= L.tz * sd * rel * .62; hit = Math.max(hit, rel); } } else { A.s -= sd * ox * .5; if (rel > 0) A.v = Math.max(0, A.v - sd * rel * .6); } B.s += sd * ox * .5; if (rel > 0) B.v = Math.max(0, B.v + sd * rel * .6); }
  }
  if (hit > 1) player.ev.bump = hit;
}
