// An original wide-body coupe, lofted from cross-sections. Local axes: +z forward, +y up, +x left. Metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, U } from './materials.js';

const curve = (pts) => { pts.sort((a, b) => a[0] - b[0]); return (z) => { // monotone-ish cubic through [z, v]
  const n = pts.length; if (z <= pts[0][0]) return pts[0][1]; if (z >= pts[n - 1][0]) return pts[n - 1][1];
  let i = 0; while (z > pts[i + 1][0]) i++; const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], h = x1 - x0, t = (z - x0) / h, d = (y1 - y0) / h;
  const sl = (k) => { if (k <= 0 || k >= n - 1) return d; const a = (pts[k][1] - pts[k - 1][1]) / (pts[k][0] - pts[k - 1][0]), b = (pts[k + 1][1] - pts[k][1]) / (pts[k + 1][0] - pts[k][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const m0 = sl(i), m1 = sl(i + 1), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * h * m1;
}; };
const W = curve([[-2.2, .845], [-2.1, .905], [-1.75, .965], [-1.3, .985], [-.75, .945], [0, .912], [.7, .925], [1.32, .968], [1.75, .945], [2.02, .86], [2.18, .70], [2.27, .50]]);
const YC = curve([[-2.2, .865], [-2.08, .945], [-1.9, .955], [-1.3, .945], [-.5, .90], [.6, .87], [1.0, .825], [1.5, .745], [1.9, .635], [2.15, .52], [2.27, .43]]);
const YS = curve([[-2.2, .82], [-2.05, .895], [-1.3, .935], [-.65, .83], [0, .785], [.7, .80], [1.28, .835], [1.7, .735], [2.05, .575], [2.27, .43]]);
const YB = curve([[-2.2, .43], [-2.05, .33], [-1.75, .18], [0, .135], [1.8, .135], [2.1, .165], [2.27, .25]]);
const YR = curve([[.98, .80], [.6, .985], [.25, 1.115], [-.1, 1.195], [-.45, 1.215], [-.85, 1.17], [-1.25, 1.065], [-1.6, .97], [-1.8, .935]]);
const GB = curve([[.98, .60], [.6, .735], [0, .795], [-.6, .785], [-1.2, .70], [-1.8, .56]]);
const GR = curve([[.98, .50], [.4, .565], [-.2, .60], [-.9, .55], [-1.8, .42]]);
const mix = (a, b, t) => a + (b - a) * t;
const lower = (z) => { const w = W(z), b = YB(z), s = YS(z), c = YC(z); return [[0, b], [w * .55, b], [w * .86, b + .005], [w * .955, b + .06], [w * .945, mix(b, s, .38)], [w * .985, mix(b, s, .66)], [w * .995, mix(b, s, .80)], [w * .955, s - .018], [w * .86, s + .006], [w * .62, mix(s, c, .55) - .008], [w * .3, c - .004], [0, c]]; };
const upper = (z) => { const g = GB(z), r = GR(z), y0 = YC(z) - .10, y1 = YR(z); return [[g + .035, y0], [g + .012, mix(y0, y1, .28)], [mix(g, r, .55), mix(y0, y1, .66)], [r + .035, mix(y0, y1, .90)], [r - .07, mix(y0, y1, .985)], [r * .5, y1 + .008], [0, y1 + .012]]; };
const cr = (p, u) => { const n = p.length - 1, f = Math.min(n - 1e-6, u * n), i = Math.floor(f), t = f - i, g = (k) => k < 0 ? [2 * p[0][0] - p[1][0], 2 * p[0][1] - p[1][1]] : k > n ? [-p[n - 1][0], p[n - 1][1]] : p[k], a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); return [0, 1].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)); };
export const bodyX = (z, y) => { const s = lower(z); let m = 0; let prev = cr(s, 0); for (let i = 1; i <= 90; i++) { const q = cr(s, i / 90); if ((prev[1] - y) * (q[1] - y) <= 0 && q[1] !== prev[1]) m = Math.max(m, mix(prev[0], q[0], (y - prev[1]) / (q[1] - prev[1]))); prev = q; } return m; };

function loft(sec, z0, z1, nz, nu, part, caps) {
  const pos = [], c = [], idx = [], w = nu * 2 + 1;
  for (let i = 0; i <= nz; i++) { const t = i / nz, z = mix(z0, z1, t + .06 * Math.sin(t * 6.2832) * -1), s = sec(z); for (let j = 0; j < w; j++) { const u = j <= nu ? j / nu : (w - 1 - j) / nu, q = cr(s, u); pos.push(j <= nu ? q[0] : -q[0], q[1], z); c.push(u, part); } }
  for (let i = 0; i < nz; i++) for (let j = 0; j < w - 1; j++) { const k = i * w + j; idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 2)); g.setIndex(idx); g.computeVertexNormals();
  // weld normals along the two centre seams
  const n = g.attributes.normal; for (let i = 0; i <= nz; i++) { for (const j of [0, w - 1]) { const k = i * w + j; if (part === 0) { n.setX(k, 0); const l = Math.hypot(n.getY(k), n.getZ(k)) || 1; n.setXYZ(k, 0, n.getY(k) / l, n.getZ(k) / l); } } }
  const out = [g];
  if (caps) for (const [i, dir] of [[0, -1], [nz, 1]]) { const p2 = [], c2 = [], n2 = [], id = []; let cy = 0; for (let j = 0; j < w; j++) cy += pos[(i * w + j) * 3 + 1] / w; p2.push(0, cy, pos[i * w * 3 + 2]); c2.push(.5, part); n2.push(0, 0, dir); for (let j = 0; j < w; j++) { const k = (i * w + j) * 3; p2.push(pos[k], pos[k + 1], pos[k + 2]); c2.push(.5, part); n2.push(0, 0, dir); if (j) dir > 0 ? id.push(0, j, j + 1) : id.push(0, j + 1, j); } const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(p2, 3)); q.setAttribute('aC', new THREE.Float32BufferAttribute(c2, 2)); q.setAttribute('normal', new THREE.Float32BufferAttribute(n2, 3)); q.setIndex(id); out.push(q); }
  return out;
}
const FW = 1.32, RW = -1.30, FR = .345, RR = .358; export const AXLES = { FW, RW, FR, RR };

/* parts carry their own colour, roughness and metalness per vertex so a whole car stays a handful of draw calls */
const part = (g, col, rough, metal) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); const n = g.attributes.position.count, c = new THREE.Color(col), a = new Float32Array(n * 3), m = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a.set([c.r, c.g, c.b], i * 3); m.set([rough, metal], i * 2); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aM', new THREE.BufferAttribute(m, 2)); return g; };
const both = (f) => [f(1), f(-1)];
const bx = (w, h, d, x, y, z, ry = 0, rx = 0, rz = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(rz).rotateX(rx).rotateY(ry).translate(x, y, z);
function tube(points, r, seg = 40, closed = false) { return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', .35), seg, r, 6, closed); }
function foil(width, chord, th, x, y, z, pitch) { const s = new THREE.Shape(), N = 14; for (let i = 0; i <= N; i++) { const t = i / N, yy = th * (2.97 * Math.sqrt(t) - 1.26 * t - 3.52 * t * t + 2.84 * t ** 3 - 1.03 * t ** 4) * .5; i ? s.lineTo(-t * chord, yy * .6) : s.moveTo(0, 0); } for (let i = N; i > 0; i--) { const t = i / N, yy = th * (2.97 * Math.sqrt(t) - 1.26 * t - 3.52 * t * t + 2.84 * t ** 3 - 1.03 * t ** 4) * .5; s.lineTo(-t * chord, -yy * 1.3); } const g = new THREE.ExtrudeGeometry(s, { depth: width, steps: 1, bevelEnabled: false }); g.translate(0, 0, -width / 2); g.rotateY(-Math.PI / 2); g.rotateX(pitch); g.translate(x, y, z); return g; }

let cache = null;
function geometry(detail) {
  const nz = detail ? 170 : 84, nu = detail ? 60 : 32;
  const body = [...loft(lower, -2.2, 2.27, nz, nu, 0, true), ...loft(upper, .97, -1.8, Math.round(nz * .7), Math.round(nu * .7), 1, false)].map((g, i) => { if (i === 3) { const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) [ix[k], ix[k + 1]] = [ix[k + 1], ix[k]]; g.computeVertexNormals(); } g = g.toNonIndexed ? g : g; return g; });
  // upper loft is swept backwards, so its triangles were flipped above
  const lip = (zw, yr, r) => { const s = [-1, 1].map((sd) => { const pos = [], idx = [], c = [], n = 48, pr = [[-.012, r], [.022, r + .002], [.034, r + .014], [.026, r + .032], [-.004, r + .05]]; for (let i = 0; i <= n; i++) { const a = mix(-.02, Math.PI + .02, i / n), cz = Math.cos(a), cy = Math.sin(a); for (const [o, q] of pr) { const z = zw + cz * q, y = yr + cy * q, x = bodyX(z, Math.max(YB(z) + .06, Math.min(y, YS(z) - .03))); pos.push(sd * (x + o), y, z); c.push(.5, 2); } } const w = pr.length; for (let i = 0; i < n; i++) for (let j = 0; j < w - 1; j++) { const k = i * w + j; sd > 0 ? idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w) : idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(c, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; }); return s; };
  body.push(...lip(FW, FR, .412), ...lip(RW, RR, .424));
  for (const s of [1, -1]) { const m = new THREE.SphereGeometry(1, 22, 14); m.scale(.105, .068, .062).translate(s * 1.0, .945, .50); m.deleteAttribute('uv'); m.setAttribute('aC', new THREE.Float32BufferAttribute(new Float32Array(m.attributes.position.count * 2).map((_, i) => i % 2 ? 2 : .5), 2)); body.push(m); }
  const paint = mergeGeometries(body.map((g) => g.index ? g.toNonIndexed() : g));

  const K = 0x0b0c0d, P = [];
  // floor and wheel wells
  P.push(part(bx(1.5, .03, 4.0, 0, .15, 0), K, .8, 0));
  for (const [z, r, y] of [[FW, .43, FR], [RW, .442, RR]]) for (const s of [1, -1]) { const g = new THREE.CylinderGeometry(r, r, .42, 28, 1, true, 0, Math.PI * 2).rotateZ(Math.PI / 2).translate(s * .70, y, z); const ix = g.index.array; for (let k = 0; k < ix.length; k += 3) [ix[k], ix[k + 1]] = [ix[k + 1], ix[k]]; const nn = g.attributes.normal; for (let k = 0; k < nn.count; k++) nn.setXYZ(k, -nn.getX(k), -nn.getY(k), -nn.getZ(k)); P.push(part(g, 0x050505, .95, 0), part(new THREE.CircleGeometry(r, 24).rotateY(s * Math.PI / 2).translate(s * .495, y, z), 0x050505, .95, 0)); }
  // splitter, skirts, diffuser
  { const sp = new THREE.Shape(); sp.moveTo(-.90, 0); sp.quadraticCurveTo(-.86, .42, -.5, .56); sp.quadraticCurveTo(0, .66, .5, .56); sp.quadraticCurveTo(.86, .42, .90, 0); P.push(part(new THREE.ExtrudeGeometry(sp, { depth: .016, bevelEnabled: false, curveSegments: 14 }).rotateX(Math.PI / 2).scale(.94, 1, .90).translate(0, .150, 1.735), 0x101112, .35, .1)); }
  P.push(...both((s) => part(bx(.11, .035, 1.72, s * .865, .145, .02), 0x101112, .35, .1)));
  P.push(part(bx(1.22, .015, .42, 0, .262, -1.985, 0, .30), 0x101112, .4, .1)); for (let i = -3; i <= 3; i++) P.push(part(bx(.012, .10, .42, i * .125, .285, -1.985, 0, .30), 0x0d0e0f, .4, .1));
  // rear fascia
  { const f = new THREE.Shape(), w = .765, h = .098, r = .07; f.moveTo(-w + r, -h); f.lineTo(w - r, -h); f.quadraticCurveTo(w, -h, w, -h + r); f.lineTo(w, h - r); f.quadraticCurveTo(w, h, w - r, h); f.lineTo(-w + r, h); f.quadraticCurveTo(-w, h, -w, h - r); f.lineTo(-w, -h + r); f.quadraticCurveTo(-w, -h, -w + r, -h); P.push(part(new THREE.ExtrudeGeometry(f, { depth: .012, bevelEnabled: true, bevelSize: .008, bevelThickness: .008, bevelSegments: 2 }).translate(0, .70, -2.222), 0x060607, .12, 0)); }
  P.push(part(bx(.54, .125, .012, 0, .515, -2.208), 0x0a0a0a, .5, 0), part(bx(.50, .10, .008, 0, .515, -2.217), 0xd9d6cc, .45, 0)); for (const [w, h, x, y] of [[.012, .06, -.055, .515], [.012, .034, -.012, .528], [.046, .012, .005, .513], [.012, .06, .022, .515]]) P.push(part(bx(w, h, .003, -x, y, -2.222), 0x17181a, .5, 0)); P.push(part(new THREE.TorusGeometry(.009, .0035, 6, 14).translate(-.052, .536, -2.222), 0x17181a, .5, 0)); // the plate reads 14 degrees
  // twin exhausts
  P.push(...both((s) => part(new THREE.CylinderGeometry(.064, .064, .2, 26, 1, true).rotateX(Math.PI / 2).translate(s * .47, .335, -2.10), 0x8d8880, .22, 1)), ...both((s) => part(new THREE.TorusGeometry(.064, .009, 8, 28).translate(s * .47, .335, -2.20), 0xa7a29a, .16, 1)), ...both((s) => part(new THREE.CylinderGeometry(.056, .056, .22, 22, 1, true).rotateX(Math.PI / 2).scale(-1, 1, 1).translate(s * .47, .335, -2.09), 0x15110e, .8, .5)), ...both((s) => part(new THREE.CircleGeometry(.056, 20).rotateY(Math.PI).translate(s * .47, .335, -2.05), 0x030303, 1, 0)));
  // mirrors, handles, wipers, tow hook
  P.push(...both((s) => part(bx(.14, .018, .035, s * .90, .90, .52, 0, 0, s * .25), K, .4, .1)), ...both((s) => part(bx(.012, .02, .16, s * (bodyX(-.28, .70) + .004), .70, -.28), 0x202224, .25, .6)));
  P.push(part(bx(.62, .012, .016, .28, .845, .90, .08), K, .6, 0), part(bx(.56, .012, .016, -.34, .845, .90, .08), K, .6, 0), part(new THREE.TorusGeometry(.028, .008, 8, 16).rotateY(Math.PI / 2).translate(-.42, .47, -2.235), 0xb3271b, .4, .2));
  // brakes
  for (const [z, y] of [[FW, FR], [RW, RR]]) for (const s of [1, -1]) P.push(part(new THREE.CylinderGeometry(.185, .185, .028, 36).rotateZ(Math.PI / 2).translate(s * .80, y, z), 0x77716a, .35, .9), part(new THREE.CylinderGeometry(.078, .078, .06, 20).rotateZ(Math.PI / 2).translate(s * .80, y, z), 0x2a2b2c, .5, .8), part(new THREE.TorusGeometry(.160, .035, 8, 12, 1.1).rotateY(Math.PI / 2).rotateX(z > 0 ? 2.6 : -.5).translate(s * .805, y, z), 0xc22a12, .35, .1));

  // light signatures
  const zf = (x) => -2.242 + .012 * Math.pow(Math.abs(x) / .74, 4), tl = [];
  for (const s of [1, -1]) { tl.push(tube([[0, .728], [s * .3, .728], [s * .6, .736], [s * .70, .728], [s * .728, .70], [s * .70, .668], [s * .58, .660], [s * .40, .660]].map(([x, y]) => [x, y, zf(x)]), .0105, 60)); for (let i = 0; i < 5; i++) tl.push(bx(.03, .018, .006, s * (.43 + i * .045), .694, zf(.5))); }
  tl.push(bx(.36, .012, .01, 0, 1.0, -1.66, 0, -.25));
  const hl = []; const hp = (t, off = 0) => { const x = mix(.44, .82, t), z = mix(2.165, 1.80, t * t * .7 + t * .3) + off, s = lower(z); let y = 0; for (let i = 0; i <= 90; i++) { const q = cr(s, i / 90); if (q[1] > y && Math.abs(q[0] - x) < .02) y = q[1]; } return [x, y + .006, z]; };
  for (const s of [1, -1]) { hl.push(tube([0, .25, .5, .75, 1].map((t) => { const q = hp(t, .02); return [s * q[0], q[1], q[2]]; }), .008, 30)); for (let i = 0; i < 3; i++) { const q = hp(.28 + i * .24, -.035); hl.push(new THREE.SphereGeometry(.026, 14, 10).scale(1, .5, 1).translate(s * q[0], q[1] - .002, q[2])); } }
  const strip = (g) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); return g; };

  const wing = { gt: [part(foil(1.62, .30, .045, 0, 1.17, -1.86, .10), 0x101112, .3, .1), part(foil(1.5, .10, .02, 0, 1.225, -2.12, .45), 0x101112, .3, .1), ...both((s) => part(bx(.012, .115, .33, s * .81, 1.165, -2.02), 0x101112, .3, .1)), ...both((s) => part(bx(.018, .27, .10, s * .42, 1.06, -1.98, 0, .25), 0x15171a, .4, .5))], duck: [part(foil(1.46, .20, .035, 0, .965, -2.02, .38), 0x101112, .3, .1)] };
  const parts = (w) => mergeGeometries([...P, ...wing[w]].map((g) => g));

  // wheel: tyre + rim barrel, spokes separate so they can dissolve into a spin-blurred disc
  const tp = [[.254, -.115], [.274, -.132], [.30, -.137], [.332, -.128], [.3445, -.108], [.345, -.062], [.338, -.060], [.338, -.050], [.345, -.048], [.345, -.006], [.337, -.005], [.337, .005], [.345, .006], [.345, .048], [.338, .050], [.338, .060], [.345, .062], [.3445, .108], [.332, .128], [.30, .137], [.274, .132], [.254, .115]].map(([r, x]) => new THREE.Vector2(r, x));
  const tyre = part(new THREE.LatheGeometry(tp, 56).rotateZ(-Math.PI / 2), 0x121213, .82, 0), blocks = []; for (let i = 0; i < 46; i++) for (const x of [-.094, .094]) { const g = new THREE.BoxGeometry(.034, .010, .024).translate(x, .3455, 0).rotateX(i / 46 * Math.PI * 2 + (x > 0 ? .07 : 0)); blocks.push(part(g, 0x161617, .85, 0)); }
  const lp = [[.236, -.112], [.243, -.118], [.236, -.10], [.215, -.085], [.205, .02], [.212, .088], [.234, .100], [.246, .116], [.238, .122], [.228, .110]].map(([r, x]) => new THREE.Vector2(r, x)); const lathe = new THREE.LatheGeometry(lp, 56).rotateZ(-Math.PI / 2).scale(1, 1.09, 1.09);
  const tg = [tyre, ...(detail ? blocks : [])], barrel = part(lathe, 0x4b4f54, .28, .95); const bb = part(lathe.clone().scale(1, 1, 1), 0x2a2c2f, .4, .9); { const p = bb.attributes; for (const k of Object.keys(p)) { const a = p[k].array, s = p[k].itemSize; for (let i = 0; i < p[k].count; i += 3) for (let q = 0; q < s; q++) { const t = a[(i + 1) * s + q]; a[(i + 1) * s + q] = a[(i + 2) * s + q]; a[(i + 2) * s + q] = t; } } }
  const spokes = []; for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; for (const o of [-.10, .10]) { const sh = new THREE.Shape(); sh.moveTo(-.013, .045); sh.lineTo(.013, .045); sh.lineTo(.0085, .236); sh.lineTo(-.0085, .236); const g = new THREE.ExtrudeGeometry(sh, { depth: .022, bevelEnabled: true, bevelSize: .003, bevelThickness: .004, bevelSegments: 1 }).rotateZ(o * .95); const pp = g.attributes.position; for (let k = 0; k < pp.count; k++) { const r = Math.hypot(pp.getX(k), pp.getY(k)); pp.setZ(k, pp.getZ(k) + .055 + .035 * Math.pow(r / .236, 1.6)); } g.computeVertexNormals(); g.rotateY(Math.PI / 2).rotateX(a); spokes.push(part(g, 0x6a6e73, .24, .95)); } }
  spokes.push(part(new THREE.CylinderGeometry(.05, .056, .05, 24).rotateZ(-Math.PI / 2).translate(.068, 0, 0), 0x2a2c2f, .3, .9), part(new THREE.CylinderGeometry(.022, .026, .02, 6).rotateZ(-Math.PI / 2).translate(.10, 0, 0), 0xb3271b, .3, .6)); for (let i = 0; i < 5; i++) spokes.push(part(new THREE.CylinderGeometry(.007, .007, .02, 6).rotateZ(-Math.PI / 2).translate(.096, .036, 0).rotateX(i * 1.2566), 0x9a9a9a, .3, 1));
  return { paint, parts, tail: mergeGeometries(tl.map(strip)), head: mergeGeometries(hl.map(strip)), wheel: mergeGeometries([...tg, barrel, bb]), spokes: mergeGeometries(spokes).scale(1, 1.09, 1.09), disc: new THREE.RingGeometry(.05, .259, 48, 1).rotateY(Math.PI / 2).translate(.088, 0, 0) };
}

/* ---------- materials ---------- */
const PAINT = {
  key: 'paint', vPars: 'attribute vec2 aC; varying vec2 vC; varying vec3 vL,vLN;', vMain: 'vC=aC; vL=position; vLN=normal;',
  pars: /* glsl */`varying vec2 vC; varying vec3 vL,vLN; float gap1_(float x){ return 1.-smoothstep(.0028,.0062+fwidth(x),abs(x)); } float bx_(vec2 p,vec2 c,vec2 h){ vec2 q=abs(p-c)-h; return step(max(q.x,q.y),0.); }
    float sg_(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }`,
  albedo: /* glsl */`
    vec3 l_=vL; float ax_=abs(l_.x); float pt_=1.,gls_=0.,cb_=0.,gap_=0.;
    if(vC.y<.5){
      if(ax_>.52&&(length(l_.yz-vec2(.345,1.32))<.414||length(l_.yz-vec2(.358,-1.30))<.426)) discard;
      float side_=smoothstep(.55,.72,abs(vLN.x));
      float df_=l_.z-(.66-(l_.y-.3)*.10), dr_=l_.z-(-.52-(l_.y-.5)*.30); float iy_=step(.27,l_.y)*step(l_.y,.86);
      gap_=max(gap_,side_*iy_*max(gap1_(df_),gap1_(dr_))); gap_=max(gap_,side_*gap1_(l_.y-.27)*step(l_.z,.66)*step(-.45,l_.z));
      float top_=smoothstep(.35,.6,vLN.y); gap_=max(gap_,top_*gap1_(ax_-(.665-.10*(l_.z-1.)*(l_.z-1.)))*step(1.0,l_.z)*step(l_.z,1.93)); gap_=max(gap_,top_*gap1_(l_.z-1.93-.10*(1.-ax_*ax_*3.))*step(ax_,.575));
      gap_=max(gap_,side_*gap1_(l_.z-1.785-.3*(l_.y-.6))*step(.42,l_.y)); gap_=max(gap_,side_*gap1_(l_.z+1.80)*step(.36,l_.y)*step(l_.y,.74)); gap_=max(gap_,gap1_(l_.y-.79)*step(l_.z,-1.80)*step(vLN.y,.7)); gap_=max(gap_,top_*gap1_(l_.z+1.70)*step(ax_,.62)+top_*gap1_(ax_-.62)*step(l_.z,-1.70));
      gap_=max(gap_,side_*(1.-smoothstep(.002,.007,abs(length(l_.zy-vec2(-.98,.80))-.062)))*step(0.,l_.x));            // fuel cap
      cb_=max(cb_,step(l_.y,.232)); cb_=max(cb_,step(l_.z,-2.02)*step(l_.y,.435)*step(ax_,.80));
      float gr_=step(2.0,l_.z)*bx_(vec2(ax_,l_.y),vec2(0.,.285),vec2(.60-.6*abs(l_.y-.30),.075)); gr_=max(gr_,step(1.86,l_.z)*bx_(vec2(ax_,l_.y),vec2(.78,.32),vec2(.085-.25*abs(l_.y-.32),.10)));
      gr_=max(gr_,top_*step(.2,ax_)*step(ax_,.44)*step(abs(l_.z-1.36+.35*(ax_-.3)),.045)); gr_=max(gr_,side_*step(abs(l_.z-.80-.12*(l_.y-.5)),.032)*step(abs(l_.y-.50),.13));
      cb_=max(cb_,gr_); gls_=max(gls_,(1.-smoothstep(.048,.052,sg_(vec2(ax_,l_.z),vec2(.44,2.14),vec2(.83,1.775))))*step(.40,l_.y)*step(1.6,l_.z)*step(.0,vLN.y+.2));
      cb_=max(cb_,top_*step(.925,l_.z)*step(l_.z,1.005)*step(ax_,.66));
    } else if(vC.y<1.5){ float u_=vC.x,z_=l_.z;
      float ws_=smoothstep(.565,.575,u_+.10*(z_-.6))*smoothstep(.22,.232,z_+.10*u_*0.), rw_=smoothstep(.60,.61,u_)*smoothstep(-.78,-.80,z_)*smoothstep(-1.66,-1.64,z_);
      float zf_=.70-(u_-.05)*1.15, zr_=-1.02+(u_-.05)*.75; float sw_=smoothstep(.075,.085,u_)*smoothstep(.475,.465,u_)*smoothstep(0.,.012,zf_-z_)*smoothstep(0.,.012,z_-zr_);
      sw_*=smoothstep(.016,.022,abs(z_+.46+u_*.15)); gls_=max(ws_,max(rw_,sw_));
      float trim_=smoothstep(.055,.065,u_)*smoothstep(.50,.49,u_)*smoothstep(-.03,-.018,zf_-z_)*smoothstep(-.03,-.018,z_-zr_)*(1.-sw_); cb_=max(cb_,trim_); cb_=max(cb_,smoothstep(.545,.555,u_+.10*(z_-.6))*smoothstep(.195,.207,z_)*(1.-ws_)); cb_=max(cb_,smoothstep(.58,.59,u_)*smoothstep(-.755,-.77,z_)*smoothstep(-1.70,-1.68,z_)*(1.-rw_));
    }
    gls_*=1.-cb_; pt_=(1.-gls_)*(1.-cb_); 
    float grime_=texture2D(uNoise,l_.zy*vec2(.23,.31)+l_.x*.2).g, gb_=texture2D(uNoise,l_.zy*1.3+l_.x).b; grime_=smoothstep(.55,.1,l_.y+.35*(.5-grime_))*.55*tNoise;
    vec3 base_=diffuseColor.rgb*mix(1.,.86+.28*texture2D(uNoise,l_.xz*.17+.3).r,tNoise*.6);
    float wv_=step(.5,fract((l_.z+l_.y+l_.x)*42.))*.5+step(.5,fract((l_.z-l_.y-l_.x)*42.))*.5;
    diffuseColor.rgb=base_*pt_+vec3(.006,.007,.008)*gls_+vec3(.012,.0125,.013)*(.6+.8*wv_)*cb_; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.085,.07)*(.5+gb_),grime_*(1.-gls_)*.6); diffuseColor.rgb*=1.-.94*gap_;`,
  rough: 'float mt_=metalness*pt_*(1.-gap_)*(1.-grime_); rough_=mix(mix(.34,.06,gls_),.38,cb_); rough_=mix(rough_,.8,grime_*.7); roughnessFactor=rough_;',
  normal: 'float fk_=1./(1.+.35*length(vViewPosition)*length(vViewPosition)); vec3 fl_=vec3(texture2D(uNoise,l_.xz*7.+l_.y*5.).b,texture2D(uNoise,l_.zy*7.+l_.x*3.).b,texture2D(uNoise,l_.xy*7.+l_.z*4.).b)-.5; normal=normalize(normal+fl_*.16*pt_*fk_*tNormal);',
  phys: 'material.clearcoat*=max(pt_*(1.-gap_)*(1.-grime_*.6),cb_*.55);',
  end: '',
};
const PARTS = { key: 'parts', vPars: 'attribute vec2 aM; varying vec2 vM;', vMain: 'vM=aM;', pars: 'varying vec2 vM;', albedo: 'float gm_=texture2D(uNoise,vWP.xz*.0+vec2(vWN.x+vWP.y*2.,vWN.y*.7+vWN.z)).g; diffuseColor.rgb*=mix(1.,.75+.5*gm_,tNoise);', rough: 'rough_=mix(vM.x,clamp(vM.x+(.5-gm_)*.2,.05,1.),tRough); roughnessFactor=rough_;' };

export function makeCar({ color = 0x8a1410, wing = 'gt', detail = true, rim = 0x6a6e73 } = {}) {
  cache ||= {}; const G = cache[detail] ||= geometry(detail); G.pm ||= {}; const partsG = G.pm[wing] ||= G.parts(wing);
  const delta = { value: new THREE.Matrix4() };
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.035 });
  patch(paint, { ...PAINT, delta, rough: PAINT.rough });
  { const base = paint.onBeforeCompile; paint.onBeforeCompile = (s) => { base(s); s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor=mt_;'); }; }
  const parts = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: 0 }), { ...PARTS, delta });
  { const base = parts.onBeforeCompile; parts.onBeforeCompile = (s) => { base(s); s.fragmentShader = s.fragmentShader.replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vM.y;'); }; }
  const tail = patch(new THREE.MeshStandardMaterial({ color: 0x200203, emissive: 0xff1408, emissiveIntensity: 5, roughness: .3 }), { key: 'lamp', delta });
  const head = patch(new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xdfeaff, emissiveIntensity: 7, roughness: .3 }), { key: 'lamp', delta });
  const discM = patch(new THREE.MeshStandardMaterial({ color: rim, metalness: .9, roughness: .4, transparent: true, opacity: .5, depthWrite: false }), { key: 'disc', delta, vPars: 'varying float vR_;', vMain: 'vR_=length(position.yz);', pars: 'varying float vR_;', albedo: 'diffuseColor.a*=mix(1.,.45,smoothstep(.07,.2,vR_))*(.8+.35*sin(vR_*120.)); ' });
  const group = new THREE.Group(), chassis = new THREE.Group(); group.add(chassis);
  const add = (g, m, sh = true, par = chassis) => { const o = new THREE.Mesh(g, m); o.castShadow = sh; o.receiveShadow = true; par.add(o); return o; };
  add(G.paint, paint); add(partsG, parts); add(G.tail, tail, false); add(G.head, head, false);
  const wheels = []; for (const [x, y, z] of [[.80, FR, FW], [-.80, FR, FW], [.80, RR, RW], [-.80, RR, RW]]) {
    const st = new THREE.Group(), sp = new THREE.Group(); st.position.set(x, y, z); if (z < 0) st.scale.setScalar(RR / FR); const fl = new THREE.Group(); fl.rotation.y = x > 0 ? 0 : Math.PI; st.add(fl); fl.add(sp); group.add(st);
    add(G.wheel, parts, true, sp); const s = add(G.spokes, parts, false, sp), d = add(G.disc, discM, false, fl); d.visible = false; wheels.push({ steer: st, spin: sp, spokes: s, disc: d, dir: x > 0 ? 1 : -1, front: z > 0, r: y });
  }
  // the "placeholder box" for switch 6
  const crude = new THREE.Group(), cm = patch(new THREE.MeshStandardMaterial({ color, roughness: .6 }), { key: 'crude', delta }), cd = patch(new THREE.MeshStandardMaterial({ color: 0x111111, roughness: .8 }), { key: 'crude', delta });
  add(new THREE.BoxGeometry(1.9, .6, 4.4).translate(0, .55, 0), cm, true, crude); add(new THREE.BoxGeometry(1.5, .4, 2).translate(0, 1.02, -.2), cd, true, crude); for (const [x, z] of [[.85, FW], [-.85, FW], [.85, RW], [-.85, RW]]) add(new THREE.CylinderGeometry(.35, .35, .25, 12).rotateZ(Math.PI / 2).translate(x, .35, z), cd, true, crude);
  crude.visible = false; group.add(crude);
  const prev = new THREE.Matrix4(), inv = new THREE.Matrix4();
  return {
    group, chassis, wheels, paint, tail, head, delta, crude, spin: 0,
    setCrude(b) { crude.visible = b; chassis.visible = !b; for (const w of wheels) w.steer.visible = !b; },
    setClear(b) { paint.clearcoat = b ? 1 : .0001; paint.roughness = .34; },
    animate(v, steer, brake, dt) {
      this.spin += v / FR * dt; const fast = Math.abs(v) > 11, f = Math.min(1, Math.max(0, (Math.abs(v) - 11) / 6));
      for (const w of wheels) { w.spin.rotation.x = this.spin * w.dir; if (w.front) w.steer.rotation.y = steer; w.disc.visible = fast; w.spokes.visible = f < 1; } discM.opacity = .62 * f; tail.emissiveIntensity = brake ? 16 : 4.5;
    },
    trackMotion() { group.updateMatrixWorld(); inv.copy(group.matrixWorld).invert(); delta.value.multiplyMatrices(prev, inv); prev.copy(group.matrixWorld); },
    resetMotion() { group.updateMatrixWorld(); prev.copy(group.matrixWorld); delta.value.identity(); },
    triangles: (G.paint.attributes.position.count + partsG.attributes.position.count + 4 * (G.wheel.attributes.position.count + G.spokes.attributes.position.count)) / 3,
  };
}
