// Exhaust flames, sparks, tyre smoke and road spray.
import * as THREE from 'three';
import { U, F_OUT } from './materials.js';

export function makeFlames(car) {
  const u = { uP: { value: 0 }, uTime: U.uTime, uSeed: { value: Math.random() * 9 } };
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 24, true).translate(0, .5, 0).rotateX(-Math.PI / 2);
  const mk = (core) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, uniforms: u, defines: core ? { CORE: 1 } : {},
    vertexShader: `uniform float uP,uTime,uSeed; varying float vT,vF; varying vec2 vQ; void main(){ float t=-position.z; vT=t; vQ=vec2(atan(position.x,position.y),t);
      #ifdef CORE
        float r=.034*(1.-t*.55)*(.85+.2*sin(t*26.-uTime*60.)); float L=.62*uP;
      #else
        float r=(.048+.055*sin(min(t*2.6,3.14)))*(1.-t*t*.82); float L=1.5*uP;
      #endif
      vec3 p=vec3(position.xy*r,-t*L); float w=t*t; p.x+=w*.05*sin(uTime*47.+t*9.+uSeed); p.y+=w*(.045*sin(uTime*39.+t*7.)+.05*uP); vec4 mv=modelViewMatrix*vec4(p,1.); vec3 n=normalize(normalMatrix*vec3(position.xy,.001)); vF=abs(dot(n,normalize(-mv.xyz))); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: F_OUT + `uniform sampler2D uNoise; uniform float uP,uTime; varying float vT,vF; varying vec2 vQ; void main(){ float n=texture2D(uNoise,vec2(vQ.x*.159,vQ.y*.35+uTime*2.6)).g; float a=smoothstep(.0,.75,vF)*smoothstep(1.,.25,vT+(n-.5)*.75)*min(1.,uP*1.6);
      #ifdef CORE
        vec3 c=mix(vec3(9.,13.,30.),vec3(26.,15.,9.),vT)*a;
      #else
        vec3 c=mix(vec3(2.2,3.4,14.),mix(vec3(26.,9.,2.),vec3(12.,2.2,.4),vT),smoothstep(.05,.42,vT))*a*(.55+.7*n);
      #endif
      gl_FragColor=vec4(c,min(1.,a*1.6)); gAux=vec4(0.); }`,
  });
  u.uNoise = U.uNoise; const outer = mk(false), core = mk(true), grp = new THREE.Group();
  for (const s of [1, -1]) for (const m of [outer, core]) { const o = new THREE.Mesh(g, m); o.position.set(s * .47, .335, -2.14); o.frustumCulled = false; o.renderOrder = 20; grp.add(o); }
  grp.visible = false; car.chassis.add(grp);
  return { set(p) { u.uP.value = p; grp.visible = p > .02; } };
}

export class Particles {
  constructor(scene, n, spark) {
    this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ l: 0 })); const g = new THREE.InstancedBufferGeometry(); g.index = new THREE.PlaneGeometry(1, 1).index; g.setAttribute('position', new THREE.PlaneGeometry(1, 1).attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.instanceCount = n; this.spark = spark;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: spark ? THREE.OneFactor : THREE.SrcAlphaFactor, blendDst: spark ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: spark ? THREE.OneFactor : THREE.ZeroFactor, blendDstAlpha: spark ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, uniforms: { uNoise: U.uNoise, uSun: U.uSun },
      vertexShader: spark ? `attribute vec4 aA,aB; varying vec2 vQ; varying float vA; void main(){ vQ=position.xy*2.; vA=aA.w; vec4 c=viewMatrix*vec4(aA.xyz,1.),e=viewMatrix*vec4(aA.xyz-aB.xyz*.028,1.); vec2 d=normalize(e.xy-c.xy+1e-4); vec2 s=vec2(-d.y,d.x)*.011; c=mix(c,e,position.x+.5); c.xy+=s*position.y*2.; gl_Position=projectionMatrix*c; if(aA.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`
        : `attribute vec4 aA,aB; varying vec2 vQ,vN; varying float vA; varying vec3 vP; void main(){ vQ=position.xy*2.; vA=aB.y; vN=vec2(aB.z,aB.w); vec4 c=viewMatrix*vec4(aA.xyz,1.); float a=aB.z*6.28,s=sin(a),k=cos(a); c.xy+=mat2(k,s,-s,k)*position.xy*aB.x; vP=aA.xyz; gl_Position=projectionMatrix*c; if(aA.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: F_OUT + (spark ? `varying vec2 vQ; varying float vA; void main(){ float f=1.-abs(vQ.y); f*=1.-smoothstep(.2,1.,abs(vQ.x)); gl_FragColor=vec4(vec3(30.,13.,3.5)*f*min(1.,vA*2.),f); gAux=vec4(0.); }`
        : `uniform sampler2D uNoise; uniform vec3 uSun; varying vec2 vQ,vN; varying float vA; varying vec3 vP; void main(){ float r=length(vQ); float n=texture2D(uNoise,vQ*.13+vN).g; float a=smoothstep(1.,.15,r+(n-.5)*.7)*vA; float b=pow(max(dot(normalize(vP-cameraPosition),uSun),0.),6.); vec3 c=mix(vec3(.30,.27,.27),vec3(.46,.46,.50),vN.y)+vec3(1.9,1.05,.5)*b; gl_FragColor=vec4(c,a); gAux=vec4(0.); }`),
    });
    const o = this.mesh = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = spark ? 22 : 18; o.layers.set(spark ? 0 : 1); scene.add(o);
  }
  emit(x, y, z, vx, vy, vz, life, size = .3, grow = 1, alpha = .3, kind = 0) { const p = this.p[this.i = (this.i + 1) % this.n]; Object.assign(p, { x, y, z, vx, vy, vz, l: life, L: life, size, grow, alpha, kind, r: Math.random() }); }
  update(dt) {
    const A = this.a.array, B = this.b.array;
    for (let i = 0; i < this.n; i++) { const p = this.p[i], k = i * 4; if (p.l > 0) { p.l -= dt; if (this.spark) { p.vy -= 13 * dt; if (p.y < .02 && p.vy < 0) p.vy *= -.4; } else { const d = Math.exp(-2.2 * dt); p.vx *= d; p.vz *= d; p.vy = p.vy * d + .15 * dt; p.size += p.grow * dt; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; } const t = p.l > 0 ? p.l / p.L : 0; A[k] = p.x || 0; A[k + 1] = p.y || 0; A[k + 2] = p.z || 0; A[k + 3] = t; if (this.spark) { B[k] = p.vx; B[k + 1] = p.vy; B[k + 2] = p.vz; } else { B[k] = p.size; B[k + 1] = p.alpha * t * Math.min(1, (1 - t) * 8); B[k + 2] = p.r; B[k + 3] = p.kind; } }
    this.a.needsUpdate = this.b.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.l = 0; }
}

/* ---------- water ---------- */
// CPU copy of the wetness formula in the road shader, read from the same baked noise, so splashes happen exactly where water is drawn.
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function makeWater(px, size, gallery) {
  const tex = (u, v, c) => { u = (u - Math.floor(u)) * size - .5; v = (v - Math.floor(v)) * size - .5; const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, g = (x, y) => px[(((y + size) % size) * size + (x + size) % size) * 4 + c] / 255; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b; };
  return (x, z, d, s, out) => {
    const q = Math.abs(d), track = 1 - ss(.1, 1.4, Math.abs(q - 3.25));
    const m = tex(x * .0067 + .4, z * .0067 + .4, 0) * .62 + tex(x * .0163, z * .0163, 0) * .30 + tex(x * .071 + .2, z * .071 + .2, 1) * .16 + .10 * ss(2, 6.4, q) + .05 * track + (U.uWet.value - .55) * .9;
    const dry = s > gallery.s0 && s < gallery.s1 ? 1 : 0; out.wet = ss(.50, .68, m) * (1 - .85 * dry); out.pud = ss(.70, .755, m - .02) * (1 - .6 * ss(6.45, 7.1, q)) * (1 - dry); return out;
  };
}

// Velocity-aligned water: "drops" are motion-streaked beads, "sheets" are ragged films that tear into holes as they thin out.
class WaterPool {
  constructor(scene, n, sheet, camV) {
    this.n = n; this.i = 0; this.sheet = sheet; this.p = Array.from({ length: n }, () => ({ l: 0 })); const q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry(); g.index = q.index; g.setAttribute('position', q.attributes.position);
    for (const k of ['A', 'B', 'C']) { this[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * (k === 'C' ? 2 : 4)), k === 'C' ? 2 : 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('a' + k, this[k]); } g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, defines: sheet ? { SHEET: 1 } : {},
      uniforms: { uNoise: U.uNoise, uSun: U.uSun, uField: U.uField, uFieldInfo: U.uFieldInfo, uCamV: { value: camV } },
      vertexShader: /* glsl */`attribute vec4 aA,aB; attribute vec2 aC; uniform vec3 uCamV,uSun; uniform sampler2D uField; uniform vec4 uFieldInfo; varying vec2 vQ,vS; varying float vA,vL,vY,vB; 
        void main(){ vQ=position.xy*2.; vL=aA.w; vS=vec2(aC.x,aC.x*7.3); vec4 c=viewMatrix*vec4(aA.xyz,1.); float sz=aB.w; vec3 e=normalize(aA.xyz-cameraPosition);
          float sun=smoothstep(-1.,1.,aA.y-texture2D(uField,(aA.xz-uFieldInfo.xy)*uFieldInfo.z).g); vB=sun*(.22+1.5*pow(max(dot(e,uSun),0.),5.));
        #ifdef SHEET
          vec3 v=mat3(viewMatrix)*aB.xyz; vec2 d=v.xy+vec2(0.,.4); float l=length(d); d/=max(l,1e-3); float st=1.+.55*l/(l+4.);
          vec2 o=d*position.x*sz*st+vec2(-d.y,d.x)*position.y*sz;
        #else
          vec3 v=mat3(viewMatrix)*(aB.xyz-uCamV)*.0085; vec2 d=v.xy; float l=length(d); d=l>1e-4?d/l:vec2(0.,1.); vec2 o=d*position.x*(sz+min(l,.55))+vec2(-d.y,d.x)*position.y*max(sz,-c.z*.0016);
        #endif
          c.xy+=o; vec3 w=aA.xyz+(vec4(o,0.,0.)*viewMatrix).xyz; vY=w.y; vA=aC.y*mix(.12,1.,smoothstep(2.2,6.2,-c.z))*smoothstep(.6,1.6,-c.z); // thin out beside the camera so the road stays readable
          gl_Position=projectionMatrix*c; if(aA.w<=0.) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: F_OUT + /* glsl */`uniform sampler2D uNoise; varying vec2 vQ,vS; varying float vA,vL,vY,vB;
        void main(){ float r=length(vQ); if(r>1.) discard;
        #ifdef SHEET
          vec2 u=vQ*vec2(.055,.10)+vS; float n=texture2D(uNoise,u).g*.62+texture2D(uNoise,u*3.7+.3).g*.38, n2=texture2D(uNoise,u+vec2(.006,.011)).g; float th=mix(.74,.20,smoothstep(0.,.8,vL));
          float a=smoothstep(th,th+.13,n+.30*(1.-r*r)-.08); float rim=a*(1.-a)*4.; float glint=smoothstep(.02,.10,n-n2);
          vec3 c=mix(vec3(.20,.225,.26),vec3(.52,.55,.60),rim*.7+glint*.5)+vec3(1.,.66,.36)*vB*(.55+1.6*rim+2.2*glint); a*=.30+.62*rim+.3*glint; a*=smoothstep(1.,.62,r);
        #else
          float k=1.-abs(vQ.y); float a=smoothstep(0.,.55,k)*(1.-smoothstep(.55,1.,abs(vQ.x))); vec3 c=vec3(.42,.46,.52)+vec3(1.,.70,.42)*vB*(1.2+2.6*k*k);
        #endif
          gl_FragColor=vec4(c,clamp(a*vA*smoothstep(-.02,.10,vY),0.,1.)); gAux=vec4(0.); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = sheet ? 17 : 19; scene.add(o);
  }
  emit(x, y, z, vx, vy, vz, life, size, grow, alpha) { const p = this.p[this.i = (this.i + 1) % this.n]; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.l = p.L = life; p.size = size; p.grow = grow; p.alpha = alpha; p.r = Math.random(); }
  update(dt) {
    const A = this.A.array, B = this.B.array, C = this.C.array, dr = Math.exp(-dt * (this.sheet ? 1.7 : .9));
    for (let i = 0; i < this.n; i++) { const p = this.p[i], k = i * 4; if (!(p.l > 0)) { A[k + 3] = 0; continue; } p.l -= dt; p.vy -= 9.81 * dt; p.vx *= dr; p.vz *= dr; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.size += p.grow * dt; if (p.y < (this.sheet ? -p.size * .3 : 0) && p.vy < 0) p.l = 0; const t = Math.max(0, p.l / p.L); A[k] = p.x; A[k + 1] = p.y; A[k + 2] = p.z; A[k + 3] = t; B[k] = p.vx; B[k + 1] = p.vy; B[k + 2] = p.vz; B[k + 3] = p.size; C[i * 2] = p.r; C[i * 2 + 1] = p.alpha * Math.min(1, t * 4); }
    this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
  }
  clear() { for (const p of this.p) p.l = 0; }
}

const WHEELS = [[.82, 1.32, 1], [-.82, 1.32, 1], [.84, -1.30, 0], [-.84, -1.30, 0]];
export class Splash {
  constructor(scene, water, soft) { this.camV = new THREE.Vector3(); this.water = water; this.soft = soft; this.sheets = new WaterPool(scene, 520, true, this.camV); this.drops = new WaterPool(scene, 1500, false, this.camV); this.o = {}; this.rip = 0; }
  /** o: x z h vx vz d s. st keeps each wheel's last water depth. Returns {level, hit} for sound. */
  car(o, st, dt, lod = 1) {
    const v = Math.hypot(o.vx, o.vz), fx = Math.sin(o.h), fz = Math.cos(o.h), R = Math.random; let level = 0, hit = 0; st.p ||= [0, 0, 0, 0]; st.a ||= [0, 0, 0, 0]; st.m ||= 0; st.r = (st.r || 0) + v * dt; const ux = v > .5 ? o.vx / v : fx, uz = v > .5 ? o.vz / v : fz;
    for (let i = 0; i < 4; i++) {
      const [side, along, front] = WHEELS[i], x = o.x + fz * side + fx * along, z = o.z - fx * side + fz * along, w = this.water(x, z, o.d - side, o.s, this.o), pud = w.pud, sg = Math.sign(side), lx = fz * sg, lz = -fx * sg, k = pud * Math.min(1, Math.max(0, (v - 1.5) / 34)), entry = pud > .3 && st.p[i] < .3 && v > 5; st.p[i] = pud; level += k / 4;
      // damp road: fine mist only
      if (!front && w.wet > .25 && v > 14) { st.m += dt * v * .55 * w.wet * lod; while (st.m > 1) { st.m--; this.soft.emit(x + (R() - .5) * .3, .12, z + (R() - .5) * .3, o.vx * .62 + (R() - .5) * 2, .5 + R() * 1.1, o.vz * .62 + (R() - .5) * 2, .45, .22, 2.1, .12 * w.wet * Math.min(1, v / 45), 1); } }
      if (pud < .12 || v < 1.5) continue;
      if (st.r > (lod < 1 ? 5 : Math.max(.7, v * .05)) && front) { U.uRip.value[this.rip = (this.rip + 1) % 16].set(x, z, U.uTime.value, Math.min(1, .3 + v * .04)); if (i === 1) st.r = 0; }
      const step = v * dt, burst = entry ? 1 : 0; if (burst) hit = Math.max(hit, k); st.a[i] += (step * (front ? 1 : .6) + burst * 2.2) * lod * pud; const n = Math.min(4, Math.floor(st.a[i])), rest = st.a[i] - Math.floor(st.a[i]); st.a[i] = rest;
      for (let j = 0; j < n * 2; j++) { // the film pushed aside by the tyre
        const q = R(), e = 1 + burst * .35, b = R() * step, out = (1 + v * (front ? .15 : .07) * (.55 + .6 * q)) * e, up = (.7 + v * (front ? .058 : .066) * (.55 + .7 * R())) * e, f = v * (.58 + .26 * R());
        this.sheets.emit(x - ux * b + lx * .14, .06, z - uz * b + lz * .14, ux * f + lx * out, up, uz * f + lz * out, .32 + .30 * R() + k * .12, .14 + .26 * k * (.6 + R()), .9 + 2.5 * k, .55 + .45 * k); }
      for (let j = 0; j < n * 7; j++) { // beads torn off it, some falling inwards
        const q = R(), inw = R() < .16 ? -.5 : 1, b = R() * step, out = (.4 + v * (front ? .23 : .11) * q * q + v * .03) * inw, up = .6 + v * (.02 + .125 * R() * R() + .03 * R()) * (1 + burst * .3), f = v * (.40 + .48 * R());
        this.drops.emit(x - ux * b + lx * .12, .05 + R() * .1, z - uz * b + lz * .12, ux * f + lx * out, up, uz * f + lz * out, .5 + .55 * R(), .012 + .022 * R() * R(), 0, .45 + .5 * R()); }
      if (k > .25) for (let j = 0; j < n; j++) this.soft.emit(x, .22, z, ux * v * .6 + lx * v * .07 + (R() - .5) * 2, .8 + v * .03 * R(), uz * v * .6 + lz * v * .07 + (R() - .5) * 2, .6 + .4 * R(), .35, 3.2, .17 * k, 1);
    }
    return { level, hit };
  }
  update(dt) { this.sheets.update(dt); this.drops.update(dt); }
  clear() { this.sheets.clear(); this.drops.clear(); for (const r of U.uRip.value) r.z = -99; }
}
