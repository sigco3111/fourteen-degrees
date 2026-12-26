// Island, road, sea, sky and roadside dressing.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, perlin, fbm, ridged, smooth } from './noise.js';
import { U, patch, surface, TRI, COMMON, F_OUT } from './materials.js';
import { HALF } from './track.js';

export const SEA = -7.5, SUN_ELEV = 14 * Math.PI / 180;
const SIZE = 1320, RES = 512, CELL = SIZE / RES;

/* ---------- sun: fixed 14 degrees up, a little left of the start straight ---------- */
export function placeSun(track) {
  const p = track.at(30), az = p.h + 0.30;                        // left of the heading
  U.uSun.value.set(Math.sin(az) * Math.cos(SUN_ELEV), Math.sin(SUN_ELEV), Math.cos(az) * Math.cos(SUN_ELEV));
  U.uTanSun.value = Math.tan(SUN_ELEV); U.uSunCol.value.setRGB(1, 0.66, 0.36).multiplyScalar(11);
}

/* ---------- height field ---------- */
export function buildField(track, gallery) {
  const n = RES + 1, D = new Float32Array(n * n).fill(1e9), S = new Float32Array(n * n), x0 = -SIZE / 2, z0 = -SIZE / 2;
  for (let i = 0; i < track.N; i++) {
    const px = track.X[i], pz = track.Z[i], R = 100, a0 = Math.max(0, Math.ceil((px - R - x0) / CELL)), a1 = Math.min(RES, Math.floor((px + R - x0) / CELL)), b0 = Math.max(0, Math.ceil((pz - R - z0) / CELL)), b1 = Math.min(RES, Math.floor((pz + R - z0) / CELL));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) {
      const ex = x0 + a * CELL - px, ez = z0 + b * CELL - pz, q = Math.hypot(ex, ez), k = b * n + a;
      if (q < Math.abs(D[k])) { D[k] = (ex * -track.TZ[i] + ez * track.TX[i]) >= 0 ? q : -q; S[k] = i * track.step; }
    }
  }
  // cells far from the road: inside or outside of the loop
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const k = b * n + a; if (D[k] > 1e8) { const x = x0 + a * CELL, z = z0 + b * CELL, l = track.locate(x, z, null); D[k] = l.d >= 0 ? 100 : -100; S[k] = l.s; } if (a % 2 === 0 && 0) break; }
  const H = new Float32Array(n * n), C = new Float32Array(n * n);
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    const k = b * n + a, x = x0 + a * CELL, z = z0 + b * CELL, d = D[k]; let h;
    const inGal = S[k] > gallery.s0 - 14 && S[k] < gallery.s1 + 14;
    if (d < 0) {
      const t = -d - 12.6; if (t <= 0) h = -0.09; else {
        const rough = ridged(x * 0.021, z * 0.021, 5), drop = smooth(0, 20 + 26 * rough, t);
        h = -0.09 - drop * 15 + (rough * 9 - 2) * smooth(3, 14, t) * (1 - 0.6 * smooth(40, 90, t)) + fbm(x * 0.11, z * 0.11, 3) * 1.6 * smooth(1, 6, t);
        const st = smooth(0.30, 0.42, perlin(x * 0.012 + 9, z * 0.012 - 4)) * smooth(34, 52, t) * (1 - smooth(74, 87, t)); h += st * (15 + 16 * ridged(x * 0.04, z * 0.04, 4));
      }
    } else {
      const t = d - 12.6; if (t <= 0) h = -0.09; else {
        const cliff = smooth(-0.12, 0.22, perlin(x * 0.011 + 3, z * 0.011)), rd = ridged(x * 0.0052 + 2, z * 0.0052 + 7, 6), dome = smooth(0, 100, t);
        const cen = smooth(420, 60, Math.hypot(x, z));
        h = (3 + 9 * cliff) * smooth(0, 5 + 9 * (1 - cliff), t) + dome * (6 + 52 * rd * rd + 34 * cen * rd) + ridged(x * 0.03, z * 0.03, 5) * 7 * smooth(1, 16, t) + fbm(x * 0.13, z * 0.13, 3) * 1.8 * smooth(0, 4, t);
        if (inGal) h = Math.max(h, 8.5 * smooth(0, 3, t) + h * 0.35);
      }
    }
    H[k] = h;
    if (S[k] > gallery.s0 && S[k] < gallery.s1 && d > -9.6 && d < 12) C[k] = 1;
  }
  // long terrain shadows: for each cell, the height below which the 14 degree sun is hidden by the mountain
  const sh = new Float32Array(n * n), sx = U.uSun.value.x, sz = U.uSun.value.z, sl = Math.hypot(sx, sz), dx = sx / sl, dz = sz / sl, tan = U.uTanSun.value;
  for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) {
    let m = -50; for (let q = 2; q < 170; q += q < 40 ? 1.5 : 3) { const fa = a + dx * q, fb = b + dz * q; if (fa < 0 || fb < 0 || fa > RES || fb > RES) break; const v = H[(Math.round(fb)) * n + Math.round(fa)] - q * CELL * tan; if (v > m) m = v; }
    sh[b * n + a] = m;
  }
  const data = new Uint16Array(n * n * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < n * n; i++) { data[i * 4] = hf(H[i]); data[i * 4 + 1] = hf(sh[i]); data[i * 4 + 2] = hf(C[i]); data[i * 4 + 3] = hf(1); }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
  U.uField.value = tex; U.uFieldInfo.value.set(x0 - CELL / 2, z0 - CELL / 2, 1 / (n * CELL), 0);
  const height = (x, z) => { const fx = Math.min(RES - 0.001, Math.max(0, (x - x0) / CELL)), fz = Math.min(RES - 0.001, Math.max(0, (z - z0) / CELL)), a = fx | 0, b = fz | 0, u = fx - a, v = fz - b, k = b * n + a; return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v; };
  const lit = (x, z, y = 0.5) => { const a = Math.round((x - x0) / CELL), b = Math.round((z - z0) / CELL); return y > sh[b * n + a]; };
  return { H, D, S, n, x0, z0, height, lit };
}

/* ---------- terrain ---------- */
const ROCK = {
  key: 'terrain', pars: '#define GRASS_ 1.\n' + TRI,
  albedo: /* glsl */`
    float big_=texture2D(uNoise,vWP.xz*.0091).r, mid_=texture2D(uNoise,vWP.xz*.047+.3).g, fine_=texture2D(uNoise,vWP.xz*.6).b;
    vec3 tnA,tnB; vec4 tA=tri_(uRock,vWP+vec3(0.,big_*3.,0.),wN_,.115,tnA); vec4 tB=tri_(uRock,vWP,wN_,.43,tnB);
    float t_=mix(tA.a,tB.a,.4), strata_=.5+.5*sin(vWP.y*1.35+big_*9.+mid_*3.);
    vec3 rock_=mix(vec3(.105,.088,.078),vec3(.36,.285,.215),t_)*mix(.72,1.18,big_); rock_=mix(rock_,rock_*vec3(1.12,.93,.78),strata_*.55);
    float flat_=smoothstep(.76,.93,wN_.y+(mid_-.5)*.34+(tA.b-.35)*.5)*GRASS_;
    float tuft_=texture2D(uNoise,vWP.xz*.21).g,blade_=texture2D(uNoise,vWP.xz*1.7).b; vec3 grass_=mix(vec3(.085,.078,.03),vec3(.27,.205,.085),mid_)*mix(.35,1.35,tuft_)*mix(.5,1.35,fine_*.5+blade_*.5); grass_=mix(grass_,vec3(.05,.066,.024)*mix(.5,1.6,tuft_),smoothstep(.35,.7,big_)*.8);
    vec3 grav_=mix(vec3(.12,.105,.09),vec3(.3,.26,.21),fine_*tB.a*1.4);
    float road_=1.-smoothstep(.0,.55,abs(vWP.y+.09)); 
    diffuseColor.rgb=mix(vec3(.24,.2,.15),mix(mix(rock_,grass_,flat_),grav_,road_*.75),tNoise);
    float sea_=1.-smoothstep(-7.2,-4.6-1.2*mid_,vWP.y); diffuseColor.rgb*=mix(1.,.34,sea_);
    float crev_=mix(1.,.45+.75*tA.b,1.-flat_); diffuseColor.rgb*=mix(1.,crev_,tNoise);`,
  rough: `rough_=mix(.8,mix(mix(.72,.95,flat_)+(.5-tB.a)*.2,.25,sea_),tRough); roughnessFactor=rough_;`,
  normal: `vec2 gr2_=vec2(texture2D(uNoise,vWP.xz*.21+.01).g-tuft_,texture2D(uNoise,vWP.xz*.21+vec2(0.,.01)).g-tuft_)*2.2*flat_; nW_=normalize(mix(wN_,normalize(tnA*1.15+tnB*.85-vec3(gr2_.x,0.,gr2_.y)),tNormal*mix(1.,.6,flat_))); bump_=true;`,
};
function terrain(field) {
  const g = new THREE.Group(), { n, H, x0, z0, D } = field, mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), ROCK), C = 32;
  for (let cb = 0; cb < RES; cb += C) for (let ca = 0; ca < RES; ca += C) {
    let top = -99; for (let b = cb; b <= cb + C; b += 2) for (let a = ca; a <= ca + C; a += 2) top = Math.max(top, H[b * n + a]); if (top < SEA - 1) continue;
    const pos = [], nor = [], idx = [], w = C + 1;
    for (let b = cb; b <= cb + C; b++) for (let a = ca; a <= ca + C; a++) {
      const k = b * n + a, hx = H[b * n + Math.min(RES, a + 1)] - H[b * n + Math.max(0, a - 1)], hz = H[Math.min(RES, b + 1) * n + a] - H[Math.max(0, b - 1) * n + a], l = Math.hypot(hx, 2 * CELL, hz);
      pos.push(x0 + a * CELL, H[k], z0 + b * CELL); nor.push(-hx / l, 2 * CELL / l, -hz / l);
    }
    for (let b = 0; b < C; b++) for (let a = 0; a < C; a++) { const i = b * w + a; if (((a + b) & 1) === 0) idx.push(i, i + w, i + 1, i + 1, i + w, i + w + 1); else idx.push(i, i + w, i + w + 1, i, i + w + 1, i + 1); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setIndex(idx);
    const m = new THREE.Mesh(q, mat); m.receiveShadow = true; m.matrixAutoUpdate = false; g.add(m);
  }
  return g;
}

/* ---------- road ---------- */
export const ROAD = {
  key: 'road', vPars: 'attribute vec2 aRd; varying vec2 vRd;', vMain: 'vRd=aRd;', uniforms: { uRip: U.uRip },
  pars: /* glsl */`varying vec2 vRd; uniform vec4 uRip[16];
  vec2 rip_(vec2 p){ vec2 o=vec2(0.); for(int i=0;i<16;i++){ float t=uTime-uRip[i].z; if(t>1.8) continue; vec2 d=p-uRip[i].xy; float l=length(d),e=l-.25-t*2.1; if(abs(e)>1.2) continue; o+=d/max(l,.05)*sin(e*15.)*exp(-e*e*5.-t*2.2)*uRip[i].w; } return o; }
  float line_(float x,float w,float a){ return smoothstep(w+a,w-a,abs(x)); }
  vec3 planar_(vec3 n,float r){ vec4 q=uPlanarMat*vec4(vWP.x,0.,vWP.z,1.); vec2 uv=q.xy/q.w; float ds=1./(1.+.06*length(vViewPosition)); uv+=vec2(n.x*.35,n.z*.35)*(.12+.5*ds)*(1.-r*.5);
    float lod=clamp(r*8.,0.,6.5),a0=ign(gl_FragCoord.xy)*6.2832,rad=exp2(lod)*.65; vec3 s=vec3(0.);
    for(int i=0;i<5;i++){ float k=sqrt((float(i)+.5)/5.)*rad,a=float(i)*2.39996+a0; s+=min(textureLod(uPlanar,uv+vec2(cos(a),sin(a)*1.7)*k/uPlanarSize,max(0.,lod-.6)).rgb,vec3(24.)); } return s/5.; }`,
  albedo: /* glsl */`
    vec2 p_=vWP.xz; float d_=vRd.x,s_=vRd.y; float px_=fwidth(d_)+.002;
    float bigA=texture2D(uNoise,p_*.0163).r, bigB=texture2D(uNoise,p_*.0067+.4).r, med_=texture2D(uNoise,p_*.071+.2).g, fin_=texture2D(uNoise,p_*.53).b, crk_=texture2D(uNoise,p_*.021+.7).a;
    vec4 as_=noTile(uAsphalt,p_/1.55), as2_=noTile(uAsphalt,p_/7.9+.31);
    vec3 col_=mix(vec3(.046,.045,.047),vec3(.150,.143,.135),as_.a)*mix(.62,1.32,bigA)*mix(.8,1.22,med_)*mix(.9,1.1,fin_);
    float track_=line_(abs(d_)-3.25,.75,.65); col_*=1.-.24*track_*(.5+.8*med_);                        // rubber in the lanes
    float seam_=(1.-smoothstep(.0,.05,crk_))*smoothstep(.45,.7,bigB); col_*=1.-.65*seam_;               // tar-sealed cracks
    float patchId=step(.80,texture2D(uNoise,vec2(floor(s_/9.)*.137,floor((d_+6.5)/3.25)*.31)).g); col_*=1.-.3*patchId;
    float wear_=smoothstep(.22,.55,as_.a*.6+med_*.55+.12);
    float dash_=line_(d_,.075,px_)*smoothstep(.0,.04,.36-abs(fract(s_/12.)-.5)), edge_=line_(abs(d_)-6.12,.085,px_);
    float grid_=0.; { float q=mod(s_+4.,1e5); if(s_<1.&&s_>-1.) grid_=0.; }
    float ck_=step(-1.2,s_)*step(s_,1.2)*mod(floor(s_/.6)+floor((d_+20.)/.6),2.)*step(abs(d_),6.1);
    float paint_=max(max(dash_,edge_),ck_)*wear_; col_=mix(col_,vec3(.62,.60,.55)*mix(.75,1.,fin_),paint_*.9);
    float shoulder_=smoothstep(6.45,7.1,abs(d_)+(med_-.5)*1.1); vec3 grv_=mix(vec3(.075,.066,.055),vec3(.24,.205,.165),fin_*as2_.a*1.7)*mix(.8,1.2,bigA); col_=mix(col_,grv_,shoulder_);
    // wetness mask: big noise, plus water running to the edges and sitting in low aggregate
    float wm_=bigB*.62+bigA*.30+med_*.16+.10*smoothstep(2.,6.4,abs(d_))+.05*track_+(uWet-.55)*.9;
    float wet_=smoothstep(.50,.68,wm_), pud_=smoothstep(.70,.755,wm_-as2_.b*.05)*(1.-.6*shoulder_)*(1.-fld_.b);
    wet_*=1.-.85*fld_.b; col_*=mix(1.,.46,wet_); col_=mix(col_,col_*vec3(.55,.58,.6),pud_);
    diffuseColor.rgb=mix(vec3(.105,.102,.1),col_,tNoise);`,
  rough: `rough_=mix(.85+.08*(fin_-.5),.2+.1*(as_.b-.4),wet_); rough_=mix(rough_,.78,paint_*(1.-wet_)*.5); rough_=mix(rough_,.025,pud_); rough_=mix(.6,rough_,tRough); roughnessFactor=rough_;`,
  normal: /* glsl */`{ vec2 a_=as_.xy*2.-1.,b_=as2_.xy*2.-1.; float far_=1./(1.+.018*length(vViewPosition)); float st_=mix(1.,.38,wet_)*(1.-.97*pud_);
    vec2 rp_=(texture2D(uNoise,p_*.35+uTime*.03).rg+texture2D(uNoise,p_*.31-uTime*.024).gr-1.)*.012*pud_; if(pud_>.03) rp_+=rip_(p_)*.16*pud_;
    vec2 nn_=(a_*.62+b_*.10)*st_*far_*tNormal+rp_; nW_=normalize(vec3(nn_.x,1.,nn_.y)); bump_=true; }`,
  env: `{ vec3 pl_=planar_(nW_,rough_)*mix(1.,.8,fld_.b); float k_=tPlanar*(1.-smoothstep(.55,.95,rough_)*.6); radiance=mix(radiance,pl_,k_); }`,
};
function road(track) {
  const g = new THREE.Group(), mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), ROAD), cols = [-10.6, -6.5, -3, 0, 3, 6.5, 10.6], per = 60;
  for (let c = 0; c < track.N; c += per) {
    const e = Math.min(track.N, c + per), pos = [], rd = [], nor = [], idx = [], w = cols.length, p = {};
    for (let i = c; i <= e; i++) for (const d of cols) { track.at(i * track.step, d, p); pos.push(p.x, 0, p.z); rd.push(d, i * track.step); nor.push(0, 1, 0); }
    for (let i = 0; i < e - c; i++) for (let j = 0; j < w - 1; j++) { const k = i * w + j; idx.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); q.setAttribute('aRd', new THREE.Float32BufferAttribute(rd, 2)); q.setIndex(idx);
    const m = new THREE.Mesh(q, mat); m.receiveShadow = true; m.layers.set(1); g.add(m);
  }
  return g;
}

/* ---------- sweeps: guard rail, barrier, gallery roof ---------- */
function sweep(track, prof, s0, s1, mat, { stepM = 2, per = 60, cast = true, layer = 0, caps = false } = {}) {
  const g = new THREE.Group(), n = Math.round((s1 - s0) / stepM), p = {};
  for (let c = 0; c < n; c += per) {
    const e = Math.min(n, c + per), pos = [], idx = []; let v = 0;
    for (let j = 0; j < prof.length - 1; j++) { const base = v; for (let i = c; i <= e; i++) { for (const q of [prof[j], prof[j + 1]]) { track.at(s0 + (s1 - s0) * i / n, q[0], p); pos.push(p.x, q[1], p.z); v++; } } for (let i = 0; i < e - c; i++) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); } }
    const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); q.setIndex(idx); q.computeVertexNormals();
    const m = new THREE.Mesh(q, mat); m.castShadow = cast; m.receiveShadow = true; m.layers.set(layer); g.add(m);
  }
  return g;
}
function instanced(geo, mat, list, { cast = true, layer = 0, chunk = 0, track } = {}) {
  const g = new THREE.Group(), groups = new Map();
  for (const it of list) { const k = chunk ? Math.floor((it.s ?? 0) / chunk) : 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); }
  const o = new THREE.Object3D(), c = new THREE.Color();
  for (const arr of groups.values()) {
    const m = new THREE.InstancedMesh(geo, mat, arr.length);
    arr.forEach((it, i) => { o.position.set(it.x, it.y, it.z); o.rotation.set(it.rx || 0, it.ry || 0, it.rz || 0, 'YXZ'); if (Array.isArray(it.sc)) o.scale.set(...it.sc); else o.scale.setScalar(it.sc || 1); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (it.c) m.setColorAt(i, c.setRGB(...it.c)); });
    m.castShadow = cast; m.receiveShadow = true; m.layers.set(layer); m.computeBoundingSphere(); g.add(m);
  }
  return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/* ---------- vegetation ---------- */
function needleTexture() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'), r = rng(9);
  x.lineCap = 'round'; x.strokeStyle = '#3a2c1c'; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 64); x.quadraticCurveTo(120, 58, 246, 70); x.stroke();
  for (let i = 0; i < 1500; i++) { const t = Math.pow(r(), 0.8), px = t * 244, w = 50 * Math.pow(1 - t, 0.55) * (0.55 + 0.45 * Math.abs(Math.sin(t * 21))) + 5, s = r() < 0.5 ? -1 : 1, l = w * (0.35 + 0.65 * r()), st = r() * w * 0.4; const g = 40 + r() * 62; x.strokeStyle = `rgb(${g * 0.72 | 0},${g | 0},${g * 0.42 | 0})`; x.lineWidth = 1.1 + r() * 1.1; x.beginPath(); x.moveTo(px, 64 + s * st); x.lineTo(px + 7 + r() * 12, 64 + s * (st + l * 0.75)); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function pineGeometry(seed) {
  const r = rng(seed), parts = [], H = 9.5; const trunk = new THREE.CylinderGeometry(0.05, 0.2, H, 7, 5); trunk.translate(0, H / 2, 0);
  const tp = trunk.attributes.position; for (let i = 0; i < tp.count; i++) tp.setX(i, tp.getX(i) + 0.12 * Math.sin(tp.getY(i) * 0.7 + seed)); trunk.computeVertexNormals();
  const pos = [], uv = [], nor = [], idx = []; let a = r() * 6;
  for (let i = 0; i < 74; i++) {
    const t = i / 74, y = 1.7 + t * (H - 1.7), len = (2.65 * Math.pow(1 - t, 0.72) + 0.35) * (0.7 + 0.45 * r()); a += 2.4 + r() * 0.5;
    const dx = Math.cos(a), dz = Math.sin(a), droop = -0.30 + 0.75 * t + (r() - 0.5) * 0.25, w = len * 0.42, tw = (r() - 0.5) * 0.8, b = pos.length / 3;
    for (let k = 0; k <= 2; k++) { const u = k / 2, x = dx * len * u, z = dz * len * u, yy = y + len * u * droop - len * u * u * 0.18; for (const s of [-1, 1]) { pos.push(x - dz * w * s, yy + tw * s * w * 0.6, z + dx * w * s); uv.push(u, s * 0.5 + 0.5); const nx = dx * 0.5 + r() * 0.1, ny = 0.75, nz = dz * 0.5, l = Math.hypot(nx, ny, nz); nor.push(nx / l, ny / l, nz / l); } }
    for (let k = 0; k < 2; k++) { const q = b + k * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
  }
  const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); f.setIndex(idx);
  return { trunk, foliage: f };
}
function grassGeometry() {
  const r = rng(4), pos = [], nor = [], col = []; 
  for (let i = 0; i < 26; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * 0.42, x = Math.cos(a) * q, z = Math.sin(a) * q, h = 0.28 + r() * 0.42, b = r() * 6.28, w = 0.011 + r() * 0.009, lx = Math.cos(b) * h * 0.45, lz = Math.sin(b) * h * 0.45, wx = -Math.sin(b) * w, wz = Math.cos(b) * w;
    const mx = x + lx * 0.35, mz = z + lz * 0.35, my = h * 0.6;
    pos.push(x - wx, 0, z - wz, x + wx, 0, z + wz, mx + wx * 0.7, my, mz + wz * 0.7, x - wx, 0, z - wz, mx + wx * 0.7, my, mz + wz * 0.7, mx - wx * 0.7, my, mz - wz * 0.7, mx - wx * 0.7, my, mz - wz * 0.7, mx + wx * 0.7, my, mz + wz * 0.7, x + lx, h, z + lz);
    const t = 0.7 + r() * 0.5; for (let k = 0; k < 9; k++) { nor.push(0, 1, 0); const y = pos[pos.length - 27 + k * 3 + 1] / 0.7; col.push(t * (0.35 + 0.8 * y), t * (0.35 + 0.72 * y), t * (0.3 + 0.55 * y)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}
// light passing through thin leaves when the sun is behind them
const BACKLIT = 'float bk_=pow(max(dot(normalize(vWP-cameraPosition),uSun),0.),3.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.62,.3)*bk_*2.6*terrainSun(vWP,fld_);';

function boulder(seed, detail = 4) {
  let g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.attributes.position, v = new THREE.Vector3(), r = rng(seed), pl = [];
  for (let i = 0; i < 17; i++) { const a = r() * 6.28, y = r() * 2 - 1, q = Math.sqrt(1 - y * y); pl.push([q * Math.cos(a), y, q * Math.sin(a), 0.56 + r() * 0.34]); }
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); let m = 1; for (const q of pl) { const d = v.x * q[0] + v.y * q[1] + v.z * q[2]; if (d > 0) m = Math.min(m, q[3] / d); } m *= 1 + 0.16 * fbm(v.x * 2.3 + seed, v.y * 2.3 + v.z * 1.9, 4); p.setXYZ(i, v.x * m, v.y * m, v.z * m); }
  g.computeVertexNormals(); return g;
}

/* ---------- sky ---------- */
const SKY = /* glsl */`
uniform vec3 uSun; uniform sampler2D uNoise; varying vec3 vDir;
float cf(vec2 p){ return texture2D(uNoise,p).r*.5+texture2D(uNoise,p*2.13+.31).r*.27+texture2D(uNoise,p*4.7+.17).g*.15+texture2D(uNoise,p*11.3).g*.08; }
vec3 skyCol(vec3 d){ float mu=dot(d,uSun),h=max(d.y,0.); vec2 a=normalize(d.xz),b=normalize(uSun.xz); float az=dot(a,b)*.5+.5;
  vec3 zen=vec3(.085,.17,.36),mid=mix(vec3(.30,.34,.47),vec3(.62,.50,.42),az*az),hor=mix(vec3(.46,.36,.40),vec3(1.55,.78,.34),pow(az,3.));
  vec3 c=mix(hor,mid,1.-exp(-h*7.)); c=mix(c,zen,1.-exp(-h*2.3)); float m=max(mu,0.);
  c+=vec3(1.7,.72,.24)*pow(m,10.)*.55+vec3(3.4,1.8,.75)*pow(m,110.); return c; }`;
function skyMaterial(frag, uniforms) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...uniforms, uSun: U.uSun, uNoise: U.uNoise }, vertexShader: 'varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: SKY + frag });
}
export function buildSky(renderer) {
  const cube = new THREE.WebGLCubeRenderTarget(1024, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const sc = new THREE.Scene(), cam = new THREE.CubeCamera(0.1, 100, cube), geo = new THREE.SphereGeometry(10, 48, 32);
  sc.add(new THREE.Mesh(geo, skyMaterial(/* glsl */`
    void main(){ vec3 d=normalize(vDir); vec3 c=skyCol(d); float up=max(d.y,0.);
      if(d.y>.004){ vec2 p=d.xz/(d.y+.09)*.055; vec2 ls=normalize(uSun.xz)*.016;
        float n=cf(p+.13),n2=cf(p+.13+ls),cov=smoothstep(.50,.78,n+.05*sin(d.x*3.)); float lit=clamp((n-n2)*7.+.52,0.,1.);
        float mu=max(dot(d,uSun),0.); vec3 cl=mix(vec3(.20,.20,.29),vec3(1.65,.86,.44),lit)*(.75+1.9*pow(mu,5.)); cl+=vec3(2.,1.05,.5)*pow(mu,26.)*(1.-cov)*.9;
        c=mix(c,cl,cov*smoothstep(.01,.13,d.y)*.88);
        vec2 q=vec2(atan(d.x,d.z)*2.2,d.y*26.); float ci=texture2D(uNoise,q*vec2(.21,.09)+.5).g*texture2D(uNoise,q*vec2(.05,.05)).r; c+=vec3(.55,.32,.2)*smoothstep(.3,.75,ci)*exp(-up*9.)*.5; }
      // distant headlands sinking into haze
      float a=atan(d.x,d.z); for(int i=0;i<3;i++){ float fi=float(i); float r=texture2D(uNoise,vec2(a/6.2831853*(2.+fi)+fi*.37,.21+fi*.13)).r; float h=(r-.42)*(.10-.024*fi)+.004; h*=smoothstep(.40,.58,texture2D(uNoise,vec2(a/6.2831853+fi*.21,.71)).r);
        vec3 hz=skyCol(normalize(vec3(d.x,.012,d.z))); c=mix(c,mix(vec3(.07,.075,.11),hz,.62-.17*fi),smoothstep(h+.0016,h-.0004,d.y)*step(0.,d.y)*step(.004,h)); }
      if(d.y<0.){ vec3 hz=skyCol(normalize(vec3(d.x,.01,d.z))); c=mix(hz*.8,vec3(.055,.06,.07),smoothstep(0.,.22,-d.y)); }
      gl_FragColor=vec4(c,1.); }`)));
  cam.update(renderer, sc);
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromCubemap(cube.texture).texture; pm.dispose();
  const u = { uCube: { value: cube.texture }, uDisk: { value: 1 }, uVPs: U.uVP, uPrevVPs: U.uPrevVP };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { ...u, uSun: U.uSun },
    vertexShader: 'varying vec3 vDir; varying vec4 vA,vB; uniform mat4 uVPs,uPrevVPs; void main(){ vDir=position; vA=uVPs*vec4(position,0.); vB=uPrevVPs*vec4(position,0.); vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
    fragmentShader: F_OUT + `uniform samplerCube uCube; uniform vec3 uSun; uniform float uDisk; varying vec3 vDir; varying vec4 vA,vB;
      void main(){ vec3 d=normalize(vDir); vec3 c=textureCube(uCube,d).rgb; float mu=dot(d,uSun); float r=acos(clamp(mu,-1.,1.)); float s=smoothstep(.0128,.0112,r)*uDisk; c+=vec3(1.,.72,.42)*(s*70.+uDisk*3.2*exp(-r*46.));
        gl_FragColor=vec4(c,s); gAux=vec4((vA.xy/max(vA.w,1e-3)-vB.xy/max(vB.w,1e-3))*.5,0.,0.); }` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 20), m); mesh.frustumCulled = false; mesh.renderOrder = 5;
  return { mesh, env, disk: u.uDisk };
}

/* ---------- sea ---------- */
function sea() {
  const m = patch(new THREE.MeshStandardMaterial({ color: 0x0a1a20, roughness: 0.12 }), {
    key: 'sea', albedo: `vec2 q_=vWP.xz; vec2 w1=texture2D(uNoise,q_*.0071+vec2(uTime*.0022,uTime*.0012)).rg,w2=texture2D(uNoise,q_*.019-vec2(uTime*.0031,-uTime*.002)).rg,w3=texture2D(uNoise,q_*.061+uTime*.006).gr,w4=texture2D(uNoise,q_*.17-uTime*.011).gr;
      float dep_=${SEA.toFixed(1)}-fld_.r; vec2 uvf=(q_-uFieldInfo.xy)*uFieldInfo.z; float inn_=step(0.,uvf.x)*step(uvf.x,1.)*step(0.,uvf.y)*step(uvf.y,1.);
      float sh_=(1.-smoothstep(0.,2.6,dep_))*inn_; float fo_=sh_*smoothstep(.42,.72,w3.x*.6+w4.y*.45+sh_*.25+.12*sin(dep_*5.-uTime*1.1)); diffuseColor.rgb=mix(mix(vec3(.006,.018,.024),vec3(.03,.065,.06),sh_),vec3(.75),fo_);`,
    rough: 'rough_=mix(.10+.1*smoothstep(60.,700.,length(vViewPosition)),.9,fo_); roughnessFactor=rough_;',
    normal: 'float fr_=1./(1.+.0035*length(vViewPosition)); vec2 nn_=((w1-.5)*.16+(w2-.5)*.22+((w3-.5)*.26+(w4-.5)*.22)*fr_)*tNormal; nW_=normalize(vec3(nn_.x,1.,nn_.y)); bump_=true;',
  });
  const s = new THREE.Mesh(new THREE.CircleGeometry(4200, 64).rotateX(-Math.PI / 2), m); s.position.y = SEA; s.receiveShadow = true; s.layers.set(1); return s;
}

/* ---------- signs ---------- */
function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

/* ---------- everything together ---------- */
export function buildWorld(scene, track, field, gallery) {
  const r = rng(77), p = {};
  scene.add(terrain(field), road(track), sea());

  // guard rail on the sea side, concrete barrier on the mountain side
  const steel = surface(0x9aa0a4, { rough: 0.42, metal: 0.85, scale: 0.9, dirt: 0.55, side: THREE.DoubleSide, bump: 0.15 });
  const rail = []; for (let i = 0; i <= 12; i++) { const t = i / 12; rail.push([-9.05 + 0.045 * Math.cos(t * Math.PI * 4), 0.46 + t * 0.32]); }
  scene.add(sweep(track, rail, 0, track.L, steel));
  const posts = []; for (let s = 2; s < track.L; s += 4) { track.at(s, -9.2, p); posts.push({ x: p.x, y: 0.36, z: p.z, ry: p.h, s }); }
  scene.add(instanced(box(0.1, 0.86, 0.14), surface(0x7d8285, { rough: 0.5, metal: 0.8 }), posts, { chunk: 120 }));
  const refl = []; for (let s = 2; s < track.L; s += 16) { track.at(s, -9.0, p); refl.push({ x: p.x, y: 0.86, z: p.z, ry: p.h, s }); }
  scene.add(instanced(box(0.09, 0.12, 0.03), surface(0x301008, { emissive: 0xff5a1f, eI: 1.0, rough: 0.3 }), refl, { chunk: 240, cast: false, layer: 1 }));
  const conc = surface(0x9b9384, { rough: 0.86, scale: 0.5, dirt: 0.95, bump: 0.35, wet: 0.2 });
  scene.add(sweep(track, [[9.0, 0], [9.0, 0.09], [9.2, 0.34], [9.27, 0.82], [9.31, 0.86], [9.43, 0.86], [9.47, 0.82], [9.55, 0.3], [9.7, 0]], 0, track.L, conc));

  // rock-shed gallery: roof slab, back wall, sea-side columns throwing long bars of light
  const gc = surface(0xa29a8b, { rough: 0.9, scale: 0.28, dirt: 1, bump: 0.5, side: THREE.DoubleSide });
  scene.add(sweep(track, [[14, 7.2], [-10.2, 7.2], [-10.3, 7.1], [-10.3, 6.2], [-9.4, 6.05], [-9.4, 6.35], [10.6, 6.35], [10.6, 0]], gallery.s0, gallery.s1, gc));
  const col = [], beams = [], lamps = []; for (let s = gallery.s0 + 1; s < gallery.s1; s += 9) { track.at(s, -9.85, p); col.push({ x: p.x, y: 3.1, z: p.z, ry: p.h, s }); track.at(s, 0.3, p); beams.push({ x: p.x, y: 6.12, z: p.z, ry: p.h, s }); track.at(s + 4.5, 3.4, p); lamps.push({ x: p.x, y: 6.2, z: p.z, ry: p.h, s }); }
  scene.add(instanced(box(0.8, 6.4, 1.0), gc, col), instanced(box(20, 0.5, 0.55), gc, beams), instanced(box(0.16, 0.1, 2.2), surface(0x222222, { emissive: 0xffd9a0, eI: 7 }), lamps, { cast: false }));

  // street lamps along the sea side
  const lp = [], lh = [], armG = mergeGeometries([new THREE.CylinderGeometry(0.05, 0.1, 8, 10).translate(0, 4, 0), box(1.9, 0.07, 0.09, -0.92, 7.95, 0), box(0.62, 0.09, 0.24, -1.95, 7.93, 0)].map((g) => g.toNonIndexed()));
  for (let s = 30; s < track.L - 10; s += 46) { if (s > gallery.s0 - 12 && s < gallery.s1 + 12) continue; track.at(s, -10.1, p); if (p.k < -0.012) continue; lp.push({ x: p.x, y: -0.1, z: p.z, ry: p.h, s }); track.at(s, -8.15, p); lh.push({ x: p.x, y: 7.77, z: p.z, ry: p.h, s }); }
  scene.add(instanced(armG, surface(0x3c4144, { rough: 0.45, metal: 0.7, dirt: 0.4 }), lp, { chunk: 400 }), instanced(box(0.46, 0.03, 0.18), surface(0x222222, { emissive: 0xffc27a, eI: 9 }), lh, { cast: false }));

  // chevrons before the tight corners
  const chev = canvasTex(256, 128, (x, w, h) => { x.fillStyle = '#16181a'; x.fillRect(0, 0, w, h); x.fillStyle = '#e8e4d8'; for (let i = 0; i < 3; i++) { const q = 20 + i * 80; x.beginPath(); x.moveTo(q, 12); x.lineTo(q + 30, 12); x.lineTo(q + 66, 64); x.lineTo(q + 30, 116); x.lineTo(q, 116); x.lineTo(q + 36, 64); x.fill(); } });
  const chevM = patch(new THREE.MeshStandardMaterial({ map: chev, roughness: 0.4 }), { key: 'chev', albedo: 'diffuseColor.rgb*=.6+.5*texture2D(uNoise,vWP.xz*.8+vWP.y).g;' }), sgn = [], sp = [];
  for (let s = 20; s < track.L; s += 13) { track.at(s, 0, p); const k = p.k; if (Math.abs(k) < 0.0085 || (s > gallery.s0 - 10 && s < gallery.s1 + 10)) continue; const out = k > 0 ? -10.4 : 10.6; track.at(s, out, p); sgn.push({ x: p.x, y: 1.75, z: p.z, ry: p.h + Math.PI + (k > 0 ? -0.35 : 0.35), sc: [k > 0 ? 1 : 1, 1, 1], rz: k > 0 ? 0 : Math.PI, s }); sp.push({ x: p.x, y: 0.9, z: p.z, s }); }
  if (sgn.length) scene.add(instanced(new THREE.PlaneGeometry(1.7, 0.85), chevM, sgn), instanced(box(0.07, 1.8, 0.07).translate(0, 0, 0), steel, sp));
  chevM.side = THREE.DoubleSide;

  // start gantry
  const st = track.at(0), gan = new THREE.Group(), dark = surface(0x24282b, { rough: 0.5, metal: 0.6, dirt: 0.3 }); gan.position.set(st.x, 0, st.z); gan.rotation.y = st.h;
  const truss = []; for (const y of [6.5, 7.6]) for (const z of [-0.35, 0.35]) truss.push(box(20.6, 0.09, 0.09, 0, y, z)); for (const x of [-10.1, 10.1]) for (const a of [-0.35, 0.35]) for (const z of [-0.35, 0.35]) truss.push(box(0.1, 7.6, 0.1, x + a * 0.8, 3.8, z));
  for (let i = -13; i <= 13; i++) for (const z of [-0.35, 0.35]) truss.push(new THREE.BoxGeometry(0.05, 1.3, 0.05).rotateZ(i % 2 ? 0.6 : -0.6).translate(i * 0.75, 7.05, z)); for (const x of [-10.1, 10.1]) for (let i = 0; i < 8; i++) truss.push(new THREE.BoxGeometry(0.04, 1.0, 0.04).rotateX(i % 2 ? 0.75 : -0.75).translate(x + 0.28, 0.5 + i * 0.85, 0));
  const tm = new THREE.Mesh(mergeGeometries(truss), dark); tm.castShadow = tm.receiveShadow = true;
  const ban = canvasTex(1024, 96, (x, w, h) => { x.fillStyle = '#d8d2c4'; x.fillRect(0, 0, w, h); x.fillStyle = '#b3271b'; x.fillRect(0, 0, 210, h); x.fillRect(w - 210, 0, 210, h); x.fillStyle = '#15171a'; x.font = 'italic 800 70px "Saira Extra Condensed", Impact, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FOURTEEN DEGREES', w / 2, h / 2 + 4); });
  const bm = patch(new THREE.MeshStandardMaterial({ map: ban, roughness: 0.7 }), { key: 'ban', albedo: 'diffuseColor.rgb*=.65+.45*texture2D(uNoise,vWP.xy*.4).g;', emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*.18;' });
  const b1 = new THREE.Mesh(new THREE.PlaneGeometry(13, 1.22), bm); b1.position.set(0, 7.05, -0.44); b1.rotation.y = Math.PI; gan.add(tm, b1);
  const lightsG = []; const startMats = []; for (let i = 0; i < 3; i++) { const m = surface(0x180404, { emissive: 0xff2010, eI: 0, rough: 0.3 }); startMats.push(m); for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 20).rotateX(Math.PI / 2), m); l.position.set(s * (2.4 - i * 0.55), 6.1, -0.46); gan.add(l); } }
  const hb = new THREE.Mesh(mergeGeometries([box(1.75, 0.5, 0.12, 1.85, 6.1, -0.36), box(1.75, 0.5, 0.12, -1.85, 6.1, -0.36)]), dark); gan.add(hb); scene.add(gan);

  // boulders
  const rockM = patch(new THREE.MeshStandardMaterial({ color: 0xffffff }), { ...ROCK, key: 'boulder', pars: '#define GRASS_ .25\n' + TRI }), bl = [[], [], []];
  const put = (s, d, sc, sink = 0.35) => { track.at(s, d, p); const y = field.height(p.x, p.z); if (y < SEA - 2 || Math.hypot(field.height(p.x + 1.5, p.z) - y, field.height(p.x, p.z + 1.5) - y) > 1.15) return; bl[(r() * 3) | 0].push({ x: p.x, y: y - sc * sink + 0.1, z: p.z, ry: r() * 6.3, rx: r() * 0.6, rz: r() * 0.6, sc: [sc * (0.8 + r() * 0.6), sc * (0.7 + r() * 0.5), sc * (0.8 + r() * 0.6)], s }); };
  for (let s = 0; s < track.L; s += 3.4) { if (r() < 0.75) put(s + r() * 3, 12.8 + r() * r() * 5, 0.25 + r() * r() * 1.9); if (r() < 0.6) put(s, 15 + r() * 26, 0.6 + r() * r() * 3.2); if (r() < 0.55) put(s, -(13 + r() * 5), 0.25 + r() * 1.1); if (r() < 0.7) put(s, -(17 + r() * 26), 0.8 + r() * r() * 3.6); }
  bl.forEach((b, i) => scene.add(instanced(boulder(i * 13 + 2, 5), rockM, b, { chunk: 260 })));

  // pines on the slopes
  const tex = needleTexture(), leaf = patch(new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85 }), { key: 'leaf', albedo: 'diffuseColor.rgb*=.8+.9*texture2D(uNoise,vWP.xz*.05).r;', emissive: BACKLIT }), bark = surface(0x4a3627, { rough: 0.95, scale: 0.9, dirt: 0.9, bump: 0.6 });
  for (let v = 0; v < 3; v++) {
    const list = []; for (let i = 0; i < 520; i++) { const s = r() * track.L, d = r() < 0.86 ? 15 + r() * r() * 62 : -(13.4 + r() * 5); track.at(s, d, p); const y = field.height(p.x, p.z), y2 = field.height(p.x + 2, p.z), y3 = field.height(p.x, p.z + 2); if (y < -1.5 || Math.hypot(y2 - y, y3 - y) > 2.1 || perlin(p.x * 0.016, p.z * 0.016) < -0.12) continue; if (s > gallery.s0 - 6 && s < gallery.s1 + 6 && d < 20) continue; const sc = 0.62 + r() * 0.75; list.push({ x: p.x, y: y - 0.25, z: p.z, ry: r() * 6.3, rx: (r() - 0.5) * 0.09, rz: (r() - 0.5) * 0.09, sc: [sc, sc * (0.9 + r() * 0.3), sc], s }); }
    const g = pineGeometry(v * 5 + 3); scene.add(instanced(g.foliage, leaf, list, { chunk: 220 }), instanced(g.trunk, bark, list, { chunk: 220 }));
  }
  // dry grass on both verges, lit from behind
  const gm = patch(new THREE.MeshStandardMaterial({ color: 0xb08a48, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }), { key: 'grass', emissive: BACKLIT, vMain: '#ifdef USE_INSTANCING\n vec3 ip_=instanceMatrix[3].xyz; transformed.xz+=(sin(uTime_*1.9+ip_.x*.7+ip_.z*.5)*.09+.05)*transformed.y*transformed.y*2.;\n#endif\n', vPars: 'uniform float uTime_;', uniforms: { uTime_: U.uTime } }), gl = [];
  for (let s = 0; s < track.L; s += 0.42) { const side = r() < 0.55 ? 1 : -1, d = side > 0 ? 9.85 + r() * r() * 7 : -(9.4 + r() * r() * 6); if (s > gallery.s0 - 2 && s < gallery.s1 + 2) continue; track.at(s, d, p); if (perlin(p.x * 0.05, p.z * 0.05) < -0.08) continue; const y = field.height(p.x, p.z); if (y < -3 || Math.hypot(field.height(p.x + 1, p.z) - y, field.height(p.x, p.z + 1) - y) > .75) continue; gl.push({ x: p.x, y: Math.max(y, -0.05) - 0.02, z: p.z, ry: r() * 6.3, sc: 0.75 + r() * 1.0, s, c: [0.75 + r() * 0.4, 0.8 + r() * 0.35, 0.7 + r() * 0.4] }); }
  scene.add(instanced(grassGeometry(), gm, gl, { chunk: 90, cast: false, layer: 1 }));

  return { startMats };
}
