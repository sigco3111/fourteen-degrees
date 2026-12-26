// Procedural noise: CPU noise for terrain, GPU-baked tileable textures for surfaces.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const P = new Uint8Array(512);
{ const r = rng(1407), p = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
const G = [1, 1, -1, 1, 1, -1, -1, -1, 1.4, 0, -1.4, 0, 0, 1.4, 0, -1.4];
export function perlin(x, y) {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, a = X & 255, b = Y & 255;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const g = (h, dx, dy) => { const i = (h & 7) * 2; return G[i] * dx + G[i + 1] * dy; };
  const n0 = g(P[P[a] + b], fx, fy), n1 = g(P[P[a + 1] + b], fx - 1, fy);
  const n2 = g(P[P[a] + b + 1], fx, fy - 1), n3 = g(P[P[a + 1] + b + 1], fx - 1, fy - 1);
  return n0 + u * (n1 - n0) + v * (n2 - n0 + u * (n3 - n2 - n1 + n0));
}
export function fbm(x, y, oct = 5) { let s = 0, a = 0.5; for (let i = 0; i < oct; i++) { s += a * perlin(x, y); x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5; } return s; }
export function ridged(x, y, oct = 5) { let s = 0, a = 0.5, w = 1; for (let i = 0; i < oct; i++) { let n = 1 - Math.abs(perlin(x, y)); n *= n * w; w = Math.min(1, n * 1.8); s += n * a; x = x * 2.07 + 31.7; y = y * 2.07 + 5.3; a *= 0.5; } return s; }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const TILE = /* glsl */`
precision highp float;
varying vec2 vUv;
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p,float per,float s){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  vec2 a=mod(i,per)+s,b=mod(i+1.,per)+s;
  return mix(mix(h1(a),h1(vec2(b.x,a.y)),f.x),mix(h1(vec2(a.x,b.y)),h1(b),f.x),f.y); }
float fb(vec2 uv,float per,int oct,float s){ float v=0.,a=.5,n=0.; for(int i=0;i<oct;i++){ v+=a*vn(uv*per,per,s+float(i)*19.7); n+=a; a*=.5; per*=2.; } return v/n; }
vec3 wor(vec2 uv,float per,float s){ vec2 p=uv*per,i=floor(p),f=fract(p); float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per)+s; vec2 r=g+h2(c)*.86+.07-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h1(c+7.);} else if(d<b)b=d; }
  return vec3(sqrt(a),sqrt(b),id); }
`;
const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export function bakeTextures(renderer) {
  const size = 1024, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const quad = new FullScreenQuad();
  const rt = (type, mip) => {
    const t = new THREE.WebGLRenderTarget(size, size, { type, depthBuffer: false, generateMipmaps: mip, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
    t.texture.anisotropy = mip ? aniso : 1; return t;
  };
  const run = (frag, target, uniforms = {}) => {
    const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: TILE + frag, uniforms, depthTest: false, depthWrite: false });
    quad.material = m; renderer.setRenderTarget(target); quad.render(renderer); renderer.setRenderTarget(null); m.dispose();
  };
  // R big soft patches, G medium patches, B fine grain, A crack distance
  const noise = rt(THREE.UnsignedByteType, true);
  run(`void main(){ vec2 w=vec2(fb(vUv,6.,4,3.),fb(vUv,6.,4,91.))-.5;
    vec3 c=wor(fract(vUv+w*.09),7.,5.);
    float grain=.6*vn(vUv*512.,512.,2.)+.4*vn(vUv*256.,256.,8.);
    gl_FragColor=vec4(smoothstep(.22,.78,fb(vUv+w*.04,4.,6,11.)),smoothstep(.2,.8,fb(vUv+w*.02,14.,5,47.)),grain,clamp((c.y-c.x)*2.2,0.,1.)); }`, noise);

  // height in R, tint in G -> normal.xy, height, tint
  const toNormal = `uniform sampler2D h; uniform float k; void main(){ vec2 e=vec2(1./${size}.,0.);
    float l=texture2D(h,vUv-e.xy).r,r=texture2D(h,vUv+e.xy).r,d=texture2D(h,vUv-e.yx).r,u=texture2D(h,vUv+e.yx).r; vec4 c=texture2D(h,vUv);
    vec3 n=normalize(vec3((l-r)*k,(d-u)*k,1.)); gl_FragColor=vec4(n.xy*.5+.5,c.r,c.g); }`;
  const tmp = rt(THREE.HalfFloatType, false);
  const asphalt = rt(THREE.UnsignedByteType, true);
  run(`void main(){ vec3 a=wor(vUv,86.,3.),b=wor(vUv+.37,150.,60.); vec2 w=vec2(fb(vUv,9.,5,3.),fb(vUv,9.,5,71.))-.5;
    vec3 c=wor(fract(vUv+w*.16),3.,21.); float crack=smoothstep(.0,.035,c.y-c.x); float cm=smoothstep(.45,.62,fb(vUv,3.,3,55.)); crack=mix(1.,crack,cm);
    float st=max(smoothstep(.62,.1,a.x)*(.6+.4*a.z),.75*smoothstep(.6,.1,b.x)*b.z);
    float h=st*.55+.18*fb(vUv,40.,3,9.); h=mix(-.35,h,crack);
    float tint=.35+.5*st*(.4+.9*a.z); tint=mix(.08,tint,crack);
    gl_FragColor=vec4(h,tint,0.,1.); }`, tmp);
  run(toNormal, asphalt, { h: { value: tmp.texture }, k: { value: 3.2 } });
  const rock = rt(THREE.UnsignedByteType, true);
  run(`void main(){ vec2 w=vec2(fb(vUv,5.,6,3.),fb(vUv,5.,6,71.))-.5; vec2 q=fract(vUv+w*.34);
    vec3 c=wor(q,4.,21.),d=wor(fract(vUv+w*.2),11.,8.); float cm=smoothstep(.40,.66,fb(vUv,4.,4,13.)),cn=smoothstep(.42,.6,fb(vUv+.5,5.,4,29.)); float e1=mix(1.,smoothstep(0.,.10,c.y-c.x),cm),e2=mix(1.,smoothstep(0.,.11,d.y-d.x),cn);
    float f=fb(vUv+w*.05,8.,7,31.); float ri=1.-abs(2.*fb(vUv+w*.1,6.,6,44.)-1.);
    float h=c.z*.55+d.z*.22*e1+f*.8+ri*.35; h*=mix(.55,1.,e1)*mix(.82,1.,e2);
    float tint=clamp(.25+.35*f+.3*c.z*e1+.18*d.z,0.,1.)*mix(.35,1.,e1)*mix(.7,1.,e2);
    gl_FragColor=vec4(h*.6,tint,0.,1.); }`, tmp);
  run(toNormal, rock, { h: { value: tmp.texture }, k: { value: 9 } });
  tmp.dispose();
  const px = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(noise, 0, 0, size, size, px); // the game asks this copy where the puddles are
  return { px, size, noise: noise.texture, asphalt: asphalt.texture, rock: rock.texture };
}
