// Frame: sun shadows -> mirrored reflection -> HDR scene + velocity/normals -> AO -> fog -> motion blur -> bloom -> ACES.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { U, COMMON } from './materials.js';

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const HF = THREE.HalfFloatType;
const REC = /* glsl */`uniform sampler2D tDepth; uniform mat4 iProj,iView; varying vec2 vUv; uniform vec2 px;
float dep(vec2 u){ return texture2D(tDepth,u).r; }
vec3 viewPos(vec2 u,float d){ vec4 p=iProj*vec4(vec3(u,d)*2.-1.,1.); return p.xyz/p.w; }
vec3 octD(vec2 e){ vec3 n=vec3(e,1.-abs(e.x)-abs(e.y)); if(n.z<0.) n.xy=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); return normalize(n); }`;

export const QUALITY = {
  low:    { scale: .6,  dpr: 1,   shadow: 1024, planar: .3,  ao: 6,  fog: 10, mb: 7,  msaa: 0 },
  medium: { scale: .8,  dpr: 1,   shadow: 2048, planar: .4,  ao: 8,  fog: 14, mb: 9,  msaa: 0 },
  high:   { scale: 1,   dpr: 1.25, shadow: 2048, planar: .5, ao: 12, fog: 20, mb: 12, msaa: 0 },
  ultra:  { scale: 1,   dpr: 2,   shadow: 4096, planar: .6,  ao: 16, fog: 28, mb: 16, msaa: 4 },
};

export class Pipeline {
  constructor(renderer, scene, camera, sun, sky) {
    Object.assign(this, { renderer, scene, camera, sun, sky }); this.quad = new FullScreenQuad(); this.fx = { ao: 1, planar: 1, fog: 1, blur: 1, bloom: 1, aces: 1 };
    this.dyn = 1; this.exposure = .9; this.boost = 0; this.pv = new THREE.Matrix4(); this.first = true;
    this.mirror = new THREE.PerspectiveCamera(); this.mirror.layers.set(0);
    renderer.toneMapping = THREE.NoToneMapping; renderer.autoClear = false; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
    this.setQuality('high');
  }
  mat(frag, uniforms, defines) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false }); }
  setQuality(name) {
    const q = this.q = QUALITY[name]; this.qName = name; if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; } this.sun.shadow.mapSize.set(q.shadow, q.shadow);
    this.build(); this.resize();
  }
  build() {
    const q = this.q, D = { tDepth: { value: null }, iProj: { value: new THREE.Matrix4() }, iView: { value: new THREE.Matrix4() }, px: { value: new THREE.Vector2() } }; this.D = D;
    for (const m of Object.values(this.m || {})) m.dispose();
    this.m = {
      ao: this.mat(REC + `uniform sampler2D tAux; uniform mat4 proj; float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
        void main(){ float d=dep(vUv); if(d>=1.){ gl_FragColor=vec4(1.); return; } vec3 p=viewPos(vUv,d),n=octD(texture2D(tAux,vUv).zw); float a0=ign(gl_FragCoord.xy)*6.2832,o=0.; float R=mix(.55,2.4,smoothstep(8.,60.,-p.z));
          vec2 k=vec2(proj[0][0],proj[1][1])*.5/-p.z;
          for(int i=0;i<N;i++){ float r=(float(i)+.6)/float(N); float a=float(i)*2.39996+a0; vec2 u=vUv+vec2(cos(a),sin(a))*r*r*R*k; float ds=dep(u); vec3 v=viewPos(u,ds)-p; float l=length(v); o+=max(0.,dot(n,v/max(l,1e-4))-.12)*smoothstep(R*1.5,R*.2,l); }
          float a=clamp(1.-o*2.3/float(N),0.,1.); gl_FragColor=vec4(a*a*.55+a*.45,-p.z/400.,0.,1.); }`, { ...D, tAux: { value: null }, proj: { value: new THREE.Matrix4() } }, { N: q.ao }),
      aoBlur: this.mat(`uniform sampler2D t; uniform vec2 dir; varying vec2 vUv; void main(){ vec2 c=texture2D(t,vUv).rg; float s=c.r,w=1.; for(int i=-3;i<=3;i++){ if(i==0)continue; vec2 v=texture2D(t,vUv+dir*float(i)).rg; float k=exp(-abs(v.g-c.g)*400./(c.g*40.+.15))*(1.-abs(float(i))*.2); s+=v.r*k; w+=k; } gl_FragColor=vec4(s/w,c.g,0.,1.); }`, { t: { value: null }, dir: { value: new THREE.Vector2() } }),
      // height fog marched against the real shadow map and the long terrain shadows, so gaps in the rock throw rays
      fog: this.mat(`#include <packing>\nvarying vec3 vWP;\n` + REC + COMMON + `uniform sampler2D tShadowMap; uniform mat4 shadowM; uniform vec3 camP,uSunCol; uniform float dens;
        float den(vec3 p){ float h=max(p.y+7.5,0.); float n=texture2D(uNoise,p.xz*.0045+uTime*.0015+p.y*.004).r; return dens*(exp(-h/9.5)*(.35+1.5*n)+.07*exp(-h/60.)); }
        void main(){ float d=dep(vUv); vec3 vp=viewPos(vUv,min(d,.99999)); float vl=length(vp); vec3 dir=normalize((iView*vec4(vp,0.)).xyz); float L=d>=1.?1500.:min(vl,1500.);
          float j=ign(gl_FragCoord.xy); float mu=dot(dir,uSun); float g=.62,g2=g*g; float ph=(1.-g2)/(12.566*pow(1.+g2-2.*g*mu,1.5))*.17+.016; vec3 T=vec3(1.),S=vec3(0.); float tp=0.;
          vec3 amb=mix(vec3(.17,.17,.225),vec3(.62,.34,.17),pow(mu*.5+.5,2.)); 
          for(int i=0;i<N;i++){ float f=(float(i)+1.)/float(N),t=L*f*f*(.35+.65*f); float dt=t-tp, tm=tp+dt*j; tp=t; vec3 p=camP+dir*tm; float k=den(p); if(k<1e-6) continue;
            vec4 fl=fieldAt(p.xz); float s=tShadow>.5?terrainSun(p,fl):1.; if(s>.01&&tm<140.&&tShadow>.5){ vec4 c=shadowM*vec4(p,1.); vec3 q=c.xyz/c.w; if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.) s*=step(q.z-.002,unpackRGBAToDepth(texture2D(tShadowMap,q.xy))); }
            float cov=fl.b*step(p.y,6.3); vec3 L_=uSunCol*ph*s+amb*(1.-.7*cov); float e=exp(-k*dt); S+=T*L_*(1.-e); T*=e; }
          gl_FragColor=vec4(S,T.x); }`, { ...D, ...pick(['uNoise', 'uField', 'uFieldInfo', 'uSun', 'uSunCol', 'uTime', 'uTanSun', 'tShadow', 'uShadowInfo']), tShadowMap: { value: null }, shadowM: { value: new THREE.Matrix4() }, camP: { value: new THREE.Vector3() }, dens: { value: .0066 } }, { N: q.fog }),
      fogBlur: this.mat(`uniform sampler2D t,tDepth; uniform vec2 dir; uniform float zn; varying vec2 vUv; float ld(vec2 u){ return zn/max(1.-texture2D(tDepth,u).r,1e-6); } void main(){ float c=ld(vUv); vec4 s=texture2D(t,vUv); float w=1.; for(int i=-3;i<=3;i++){ if(i==0)continue; vec2 u=vUv+dir*float(i); float k=exp(-abs(ld(u)-c)/(c*.12+.2))*(1.-abs(float(i))*.16); s+=texture2D(t,u)*k; w+=k; } gl_FragColor=s/w; }`, { t: { value: null }, tDepth: D.tDepth, dir: { value: new THREE.Vector2() }, zn: { value: .15 } }),
      comp: this.mat(`uniform sampler2D tC,tAO,tF; uniform float kAO,kF; varying vec2 vUv; void main(){ vec4 c=texture2D(tC,vUv); c.rgb=min(max(c.rgb,0.),vec3(400.)); float ao=mix(1.,texture2D(tAO,vUv).r,kAO); float lum=dot(c.rgb,vec3(.3,.6,.1)); ao=mix(ao,1.,clamp(max(c.a,smoothstep(.6,3.,lum)*.65),0.,1.)); c.rgb*=ao; vec4 f=mix(vec4(0.,0.,0.,1.),texture2D(tF,vUv),kF); gl_FragColor=vec4(c.rgb*f.a+f.rgb,c.a*f.a); }`, { tC: { value: null }, tAO: { value: null }, tF: { value: null }, kAO: { value: 1 }, kF: { value: 1 } }),
      // gather along each pixel's own velocity; sharp foreground pixels (the car) neither smear nor leak into the road
      blur: this.mat(`uniform sampler2D tC,tAux,tDepth; uniform float amt,zn; uniform vec2 res; varying vec2 vUv; float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); } float ld(vec2 u){ return zn/max(1.-texture2D(tDepth,u).r,1e-6); }
        void main(){ vec2 v=texture2D(tAux,vUv).xy*amt; float l=length(v*res); vec4 c=texture2D(tC,vUv); if(l<.75){ gl_FragColor=c; return; } float m=res.y*.075; if(l>m){ v*=m/l; l=m; } float z=ld(vUv),j=ign(gl_FragCoord.xy)-.5; vec4 s=c; float w=1.;
          for(int i=0;i<N;i++){ float t=(float(i)+.5+j)/float(N)-.5; if(abs(t)<.001) continue; vec2 u=vUv+v*t; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) continue; float zs=ld(u),ls=length(texture2D(tAux,u).xy*amt*res); float k=mix(1.,clamp(ls/(abs(t)*l+1.),0.,1.),smoothstep(-.02,-.10,(zs-z)/z)); s+=texture2D(tC,u)*k; w+=k; } gl_FragColor=s/w; }`, { tC: { value: null }, tAux: { value: null }, tDepth: D.tDepth, amt: { value: 1 }, zn: { value: .15 }, res: { value: new THREE.Vector2() } }, { N: q.mb }),
      // only pixels the scene marked as brighter-than-white emitters feed the glow
      bright: this.mat(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; vec3 g(vec2 o){ vec4 c=texture2D(t,vUv+o*px); vec3 q=min(c.rgb,vec3(30.))*smoothstep(.02,.6,c.a); return q/(1.+max(q.r,max(q.g,q.b))*.06); } void main(){ gl_FragColor=vec4((g(vec2(-.5))+g(vec2(.5,-.5))+g(vec2(-.5,.5))+g(vec2(.5)))*.25,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }),
      down: this.mat(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; vec3 g(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; } void main(){ vec3 c=g(0.,0.)*.125; c+=(g(-2.,2.)+g(2.,2.)+g(-2.,-2.)+g(2.,-2.))*.03125; c+=(g(0.,2.)+g(-2.,0.)+g(2.,0.)+g(0.,-2.))*.0625; c+=(g(-1.,1.)+g(1.,1.)+g(-1.,-1.)+g(1.,-1.))*.125; gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } }),
      up: this.mat(`uniform sampler2D t,b; uniform vec2 px; uniform float k; varying vec2 vUv; vec3 g(float x,float y){ return texture2D(t,vUv+vec2(x,y)*px).rgb; } void main(){ vec3 c=g(0.,0.)*4.+(g(-1.,0.)+g(1.,0.)+g(0.,1.)+g(0.,-1.))*2.+g(-1.,1.)+g(1.,1.)+g(-1.,-1.)+g(1.,-1.); gl_FragColor=vec4(texture2D(b,vUv).rgb+c/16.*k,1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .8 } }),
      // ACES is the last colour operation. Edges are smoothed on tone-mapped values so HDR highlights do not alias.
      final: this.mat(`uniform sampler2D tC,tB; uniform vec2 px; uniform float kB,kA,ex,time,boost; varying vec2 vUv;
        vec3 aces(vec3 c){ c*=ex/.6; c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; c=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
        vec3 enc(vec3 c){ return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c)); }
        vec3 T(vec2 u){ vec3 c=texture2D(tC,u).rgb+texture2D(tB,u).rgb*kB; float v=dot(u-.5,u-.5); c*=1.-v*.72; float l=dot(c,vec3(.25,.6,.15)); c=mix(vec3(l),c,1.24); c*=mix(.80,1.,smoothstep(0.,.55,l)); c*=mix(vec3(.93,1.,1.07),vec3(1.03,1.,.96),smoothstep(.02,.7,l)); return enc(kA>.5?aces(c):clamp(c*ex,0.,1.)); }
        float L(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
        void main(){ vec2 u=vUv; vec3 m=T(u),a=T(u+vec2(-1.,-1.)*px),b=T(u+vec2(1.,-1.)*px),c=T(u+vec2(-1.,1.)*px),d=T(u+vec2(1.,1.)*px); float lm=L(m),la=L(a),lb=L(b),lc=L(c),ld=L(d); float mn=min(lm,min(min(la,lb),min(lc,ld))),mx=max(lm,max(max(la,lb),max(lc,ld)));
          vec3 o=m; if(mx-mn>max(.035,mx*.10)){ vec2 q=vec2(-((la+lb)-(lc+ld)),(la+lc)-(lb+ld)); float r=max((la+lb+lc+ld)*.03125,.0078),i=1./(min(abs(q.x),abs(q.y))+r); q=clamp(q*i,-8.,8.)*px; vec3 A=.5*(T(u+q*(1./3.-.5))+T(u+q*(2./3.-.5))),B=A*.5+.25*(T(u-q*.5)+T(u+q*.5)); float lB=L(B); o=(lB<mn||lB>mx)?A:B; }
          else { o=clamp(m+(m-(a+b+c+d)*.25)*.22,0.,1.); }
          float n=fract(sin(dot(gl_FragCoord.xy+fract(time)*91.7,vec2(12.9898,78.233)))*43758.5453)-.5; gl_FragColor=vec4(o+n*.014,1.); }`, { tC: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() }, kB: { value: .055 }, kA: { value: 1 }, ex: { value: 1 }, time: { value: 0 }, boost: { value: 0 } }),
    };
  }
  resize() {
    const w = innerWidth, h = innerHeight, r = this.renderer, q = this.q, dpr = Math.min(devicePixelRatio || 1, q.dpr) * q.scale * this.dyn;
    r.setPixelRatio(1); r.setSize(Math.max(2, Math.round(w * dpr)), Math.max(2, Math.round(h * dpr)), false); const W = this.W = r.domElement.width, H = this.H = r.domElement.height;
    for (const t of this.rts || []) t.dispose();
    const T = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: HF, depthBuffer: false, ...o });
    this.main = new THREE.WebGLRenderTarget(W, H, { type: HF, count: 2, samples: q.msaa, depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) }); this.main.textures[1].minFilter = this.main.textures[1].magFilter = THREE.NearestFilter;
    this.planar = T(W * q.planar, H * q.planar, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.ao1 = T(W / 2, H / 2); this.ao2 = T(W / 2, H / 2); const fs = this.qName === 'ultra' ? 2 : 3; this.f1 = T(W / fs, H / fs); this.f2 = T(W / fs, H / fs); this.hdr = T(W, H); this.hdr2 = T(W, H);
    this.bl = []; let bw = W / 2, bh = H / 2; for (let i = 0; i < 6 && bw > 4 && bh > 4; i++) { this.bl.push([T(bw, bh), T(bw, bh)]); bw /= 2; bh /= 2; }
    this.rts = [this.main, this.planar, this.ao1, this.ao2, this.f1, this.f2, this.hdr, this.hdr2, ...this.bl.flat()]; this.first = true;
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); U.uPlanarSize.value.set(this.planar.width, this.planar.height);
  }
  pass(m, target) { this.quad.material = m; this.renderer.setRenderTarget(target); this.quad.render(this.renderer); }
  reflect() { // camera mirrored below the road plane, near plane bent onto the road so nothing under it shows
    const c = this.camera, v = this.mirror, p = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), f = new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), u = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    const t = p.clone().add(f); p.y *= -1; t.y *= -1; u.y *= -1; v.position.copy(p); v.up.copy(u); v.lookAt(t); v.near = c.near; v.far = c.far; v.updateMatrixWorld(); v.projectionMatrix.copy(c.projectionMatrix);
    // lookAt with a reflected up vector gives a left-right flipped image; undo it when sampling
    U.uPlanarMat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.02).applyMatrix4(v.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = v.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    U.uPlanar.value = null; this.sky.disk.value = 0; this.renderer.setRenderTarget(this.planar); this.renderer.clear(); this.renderer.render(this.scene, v); this.sky.disk.value = 1; U.uPlanar.value = this.planar.texture;
  }
  render(dt) {
    const { renderer: r, camera: c, m, D, fx } = this; r.info.reset(); c.updateMatrixWorld(); const V = c.matrixWorldInverse;
    U.uVP.value.multiplyMatrices(c.projectionMatrix, V); if (this.first) { this.pv.copy(U.uVP.value); this.first = false; } U.uPrevVP.value.copy(this.pv);
    r.shadowMap.needsUpdate = true;
    if (fx.planar) this.reflect(); else if (!U.uPlanar.value) U.uPlanar.value = this.planar.texture;
    r.setRenderTarget(this.main); r.clear(); r.render(this.scene, c); this.pv.copy(U.uVP.value);
    D.tDepth.value = this.main.depthTexture; D.iProj.value.copy(c.projectionMatrixInverse); D.iView.value.copy(c.matrixWorld);
    const [tc, ta] = this.main.textures;
    if (fx.ao) { m.ao.uniforms.tAux.value = ta; m.ao.uniforms.proj.value.copy(c.projectionMatrix); this.pass(m.ao, this.ao1); const b = m.aoBlur.uniforms; b.t.value = this.ao1.texture; b.dir.value.set(1 / this.ao1.width, 0); this.pass(m.aoBlur, this.ao2); b.t.value = this.ao2.texture; b.dir.value.set(0, 1 / this.ao1.height); this.pass(m.aoBlur, this.ao1); }
    if (fx.fog) { const f = m.fog.uniforms; f.tShadowMap.value = this.sun.shadow.map?.texture || null; f.shadowM.value.copy(this.sun.shadow.matrix); f.camP.value.setFromMatrixPosition(c.matrixWorld); this.pass(m.fog, this.f1); const b = m.fogBlur.uniforms; b.zn.value = c.near; for (const k of [1, 2]) { b.t.value = this.f1.texture; b.dir.value.set(k / this.f1.width, 0); this.pass(m.fogBlur, this.f2); b.t.value = this.f2.texture; b.dir.value.set(0, k / this.f1.height); this.pass(m.fogBlur, this.f1); } }
    { const u = m.comp.uniforms; u.tC.value = tc; u.tAO.value = this.ao1.texture; u.tF.value = this.f1.texture; u.kAO.value = fx.ao; u.kF.value = fx.fog; this.pass(m.comp, this.hdr); }
    let src = this.hdr;
    if (fx.blur && dt > 0) { const u = m.blur.uniforms; u.tC.value = this.hdr.texture; u.tAux.value = ta; u.zn.value = c.near; u.res.value.set(this.W, this.H); u.amt.value = Math.min(2, (1 / 60) / Math.max(dt, 1 / 240)) * .85; this.pass(m.blur, this.hdr2); src = this.hdr2; }
    if (fx.bloom) { const B = this.bl; m.bright.uniforms.t.value = src.texture; m.bright.uniforms.px.value.set(1 / this.W, 1 / this.H); this.pass(m.bright, B[0][0]); for (let i = 1; i < B.length; i++) { m.down.uniforms.t.value = B[i - 1][0].texture; m.down.uniforms.px.value.set(1 / B[i - 1][0].width, 1 / B[i - 1][0].height); this.pass(m.down, B[i][0]); } let up = B[B.length - 1][0]; for (let i = B.length - 2; i >= 0; i--) { const u = m.up.uniforms; u.t.value = up.texture; u.b.value = B[i][0].texture; u.px.value.set(1 / up.width, 1 / up.height); this.pass(m.up, B[i][1]); up = B[i][1]; } m.final.uniforms.tB.value = up.texture; }
    { const u = m.final.uniforms; u.tC.value = src.texture; u.px.value.set(1 / this.W, 1 / this.H); u.kB.value = fx.bloom ? .13 : 0; u.kA.value = fx.aces; u.ex.value = this.exposure; u.time.value = U.uTime.value; this.pass(m.final, null); }
  }
}
function pick(keys) { return Object.fromEntries(keys.map((k) => [k, U[k]])); }
