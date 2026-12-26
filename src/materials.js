// Shared uniforms and the patch that turns every Three.js material into a G-buffer writer
// (HDR colour + bloom mask in target 0, screen velocity + view normal in target 1).
import * as THREE from 'three';

export const U = {
  uTime: { value: 0 }, uVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
  uNoise: { value: null }, uAsphalt: { value: null }, uRock: { value: null },
  uField: { value: null }, uFieldInfo: { value: new THREE.Vector4() },          // terrain field: x0, z0, 1/size
  uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color() },
  uPlanar: { value: null }, uPlanarMat: { value: new THREE.Matrix4() }, uPlanarSize: { value: new THREE.Vector2(1, 1) },
  uTanSun: { value: 0.25 }, uShadowInfo: { value: new THREE.Vector4(120, 400, 0.021, 0) }, // width m, depth m, sun softness
  uWet: { value: 0.55 }, uRip: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -99, 0)) }, // wheel ripples: x, z, start time, strength
  // the twelve switches that live inside materials
  tNoise: { value: 1 }, tNormal: { value: 1 }, tRough: { value: 1 }, tShadow: { value: 1 }, tPlanar: { value: 1 },
};
const IDENT = { value: new THREE.Matrix4() };

export const COMMON = /* glsl */`
uniform sampler2D uNoise,uAsphalt,uRock,uField,uPlanar; uniform vec4 uFieldInfo,uShadowInfo; uniform vec3 uSun; uniform mat4 uPlanarMat; uniform vec2 uPlanarSize;
uniform float uTime,uTanSun,uWet,tNoise,tNormal,tRough,tShadow,tPlanar;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec4 fieldAt(vec2 xz){ return texture2D(uField,(xz-uFieldInfo.xy)*uFieldInfo.z); } // height, sun-shadow height, roof cover
float terrainSun(vec3 p,vec4 f){ return smoothstep(-1.6,1.6,p.y-f.g); }
// two offset copies blended by low noise: no visible repeat
vec4 noTile(sampler2D t,vec2 uv){ float k=texture2D(uNoise,uv*.037).r*8.,i=floor(k),f=k-i; vec2 oa=sin(vec2(3.1,7.3)*i),ob=sin(vec2(3.1,7.3)*(i+1.));
  vec2 dx=dFdx(uv),dy=dFdy(uv); vec4 a=textureGrad(t,uv+oa,dx,dy),b=textureGrad(t,uv+ob,dx,dy); return mix(a,b,smoothstep(.2,.8,f-.15*(a.b-b.b))); }
`;

// Contact-hardening soft shadow: blocker search, then a disk that widens with distance to the blocker.
const SHADOW = /* glsl */`
	float getShadow( sampler2D shadowMap, vec2 shadowMapSize, float shadowIntensity, float shadowBias, float shadowRadius, vec4 shadowCoord ) {
		if(tShadow<.5) return 1.;
		vec4 fld=fieldAt(vWP.xz); float terr=terrainSun(vWP,fld); if(terr<=.001) return 0.;
		shadowCoord.xyz/=shadowCoord.w; vec3 sx_=dFdx(shadowCoord.xyz),sy_=dFdy(shadowCoord.xyz); float det_=sx_.x*sy_.y-sx_.y*sy_.x; // follow the receiver's own slope: no acne under wide filters
		vec2 gz=abs(det_)<1e-14?vec2(0.):clamp(vec2(sy_.y*sx_.z-sx_.y*sy_.z,sx_.x*sy_.z-sy_.x*sx_.z)/det_,-1.6,1.6); float z=shadowCoord.z+shadowBias; vec2 uv=shadowCoord.xy;
		vec2 edge=min(uv,1.-uv); float fade=smoothstep(0.,.04,min(edge.x,edge.y)); if(fade<=0.||z>1.) return terr;
		float a0=ign(gl_FragCoord.xy)*6.2832, bl=0.,bn=0.; float R=1.5/uShadowInfo.x;
		for(int i=0;i<10;i++){ float r=sqrt(float(i)/10.)*R,a=float(i)*2.39996+a0; vec2 o=r*vec2(cos(a),sin(a)); float d=unpackRGBAToDepth(texture2D(shadowMap,uv+o)); if(d<z+dot(o,gz)-.0008){bl+=d;bn+=1.;} }
		float pen=(bn<.5?.05:clamp((z-bl/bn)*uShadowInfo.y*uShadowInfo.z,.035,1.3))/uShadowInfo.x, s=0.;
		for(int i=0;i<16;i++){ float r=sqrt((float(i)+.5)/16.)*pen,a=float(i)*2.39996+a0; vec2 o=r*vec2(cos(a),sin(a)); float zz=z+dot(o,gz)-r*.12; s+=smoothstep(-.0009,.0003,unpackRGBAToDepth(texture2D(shadowMap,uv+o))-zz); }
		return terr*mix(1.,s/16.,fade);
	}
`;
{
  const src = THREE.ShaderChunk.shadowmap_pars_fragment, i = src.indexOf('float getShadow(');
  // keep everything after getShadow (point-light helpers), swap only that function
  let depth = 0, k = src.indexOf('{', i); do { if (src[k] === '{') depth++; if (src[k] === '}') depth--; k++; } while (depth);
  THREE.ShaderChunk.shadowmap_pars_fragment = src.slice(0, i) + SHADOW + src.slice(k);
}

const V_PARS = `varying vec3 vWP; varying vec3 vWN; varying vec4 vCurC; varying vec4 vPrevC; uniform mat4 uVP,uPrevVP,uDelta;`;
const V_MAIN = /* glsl */`
{ vec4 wp_=vec4(transformed,1.); vec3 wn_=objectNormal;
#ifdef USE_INSTANCING
 wp_=instanceMatrix*wp_; wn_=mat3(instanceMatrix)*wn_;
#endif
 wp_=modelMatrix*wp_; vWP=wp_.xyz; vWN=mat3(modelMatrix)*wn_; vCurC=uVP*wp_; vPrevC=uPrevVP*(uDelta*wp_); }`;
export const F_OUT = /* glsl */`
layout(location=1) out highp vec4 gAux;
vec2 octE(vec3 n){ n/=abs(n.x)+abs(n.y)+abs(n.z); vec2 o=n.xy; if(n.z<0.) o=(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.); return o; }`;

/** Patch a standard/physical material. o: {delta, vPars, vMain, pars, albedo, rough, normal, emissive, env, glass} */
export function patch(mat, o = {}) {
  const delta = o.delta || IDENT, uniforms = o.uniforms || {};
  if (mat.transparent) { mat.blending = THREE.CustomBlending; mat.blendSrc = o.add ? THREE.OneFactor : THREE.SrcAlphaFactor; mat.blendDst = o.add ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; }
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { uDelta: delta }, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + V_PARS + (o.vPars || ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vMain || ''))
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + V_MAIN);
    let f = s.fragmentShader;
    f = f.replace('#include <common>', '#include <common>\n' + F_OUT + 'varying vec3 vWP; varying vec3 vWN; varying vec4 vCurC; varying vec4 vPrevC;\n' + COMMON + (o.pars || ''));
    f = f.replace('#include <map_fragment>', '#include <map_fragment>\n vec4 fld_=fieldAt(vWP.xz); float vis_=mix(1.,.22,fld_.b*step(vWP.y,6.3)); vec3 wN_=normalize(vWN); float rough_=roughness; vec3 nW_=wN_; bool bump_=false;\n' + (o.albedo || ''));
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (o.rough || ''));
    f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (o.normal || '') + '\n if(bump_) normal=normalize((viewMatrix*vec4(nW_,0.)).xyz);');
    f = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + (o.emissive || ''));
    f = f.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n' + (o.phys || ''));
    f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n iblIrradiance*=vis_; radiance*=vis_;\n#ifdef USE_CLEARCOAT\n clearcoatRadiance*=vis_;\n#endif\n' + (o.env || ''));
    f = f.replace('#include <dithering_fragment>', mat.transparent
      ? (o.end || '') + ' gAux=vec4(0.);'
      : (o.end || '') + ' vec2 vel_=(vCurC.xy/vCurC.w-vPrevC.xy/vPrevC.w)*.5; gAux=vec4(vel_,octE(normal)); gl_FragColor.a=clamp(max(totalEmissiveRadiance.r,max(totalEmissiveRadiance.g,totalEmissiveRadiance.b))-1.,0.,1.);');
    s.fragmentShader = f;
  };
  const key = [o.key || '', mat.transparent, o.albedo, o.rough, o.normal, o.env, o.emissive, o.vMain, o.end, o.phys].join('|');
  mat.customProgramCacheKey = () => key;
  mat.envMapIntensity = o.envI ?? 1;
  return mat;
}

// Triplanar rock with normal mapping, used by terrain and boulders.
export const TRI = /* glsl */`
vec4 tri_(sampler2D t,vec3 p,vec3 n,float sc,out vec3 nw){ vec3 w=pow(abs(n),vec3(5.)); w/=w.x+w.y+w.z; p*=sc;
  vec4 x=noTile(t,p.zy),y=noTile(t,p.xz),z=noTile(t,p.xy); vec2 nx=x.xy*2.-1.,ny=y.xy*2.-1.,nz=z.xy*2.-1.;
  nw=normalize(n+w.x*vec3(0.,nx.y,nx.x)+w.y*vec3(ny.x,0.,ny.y)+w.z*vec3(nz.x,nz.y,0.)); return x*w.x+y*w.y+z*w.z; }
`;
/** Painted metal / concrete with layered dirt so no surface is one flat colour. */
export function surface(color, { rough = 0.7, metal = 0, scale = 0.35, dirt = 0.5, bump = 0, emissive, eI = 1, side, wet = 0, delta, envI } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, side: side ?? THREE.FrontSide });
  if (emissive) { m.emissive.set(emissive); m.emissiveIntensity = eI; }
  return patch(m, {
    key: 'surf' + scale + dirt + bump + wet, delta, envI, pars: TRI,
    albedo: `vec3 tn_; vec4 tr_=tri_(uRock,vWP,wN_,${scale.toFixed(3)},tn_); float sd_=texture2D(uNoise,vWP.xz*.07+vWP.y*.11).r; float gr_=texture2D(uNoise,(vWP.xz+vWP.yy)*.9).b;
      float streak_=texture2D(uNoise,vec2((vWP.x+vWP.z)*.21,vWP.y*.03)).g;
      diffuseColor.rgb*=mix(1.,mix(1.,(.45+.6*sd_)*(.55+.6*tr_.a)*(.85+.3*gr_)*(.6+.5*streak_)*1.5,${dirt.toFixed(2)}),tNoise);`,
    rough: `rough_=mix(roughness,clamp(roughness+(.5-sd_)*.35+${(-wet).toFixed(2)}*streak_,.05,1.),tRough); roughnessFactor=rough_;`,
    normal: bump ? `nW_=normalize(mix(wN_,tn_,${bump.toFixed(2)}*tNormal)); bump_=true;` : '',
  });
}
