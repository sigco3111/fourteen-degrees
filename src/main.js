import * as THREE from 'three';
import { bakeTextures } from './noise.js';
import { U } from './materials.js';
import { buildTrack } from './track.js';
import { placeSun, buildField, buildSky, buildWorld } from './world.js';
import { makeCar } from './car.js';
import { Pipeline, QUALITY } from './pipeline.js';
import { makeFlames, makeWater, Particles, Splash } from './fx.js';
import { Player, Rival, contacts, LAPS } from './game.js';
import { Sound } from './audio.js';

const $ = (id) => document.getElementById(id), store = { get(k, d) { try { return JSON.parse(localStorage.getItem('fd.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('fd.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const tick = () => new Promise((r) => setTimeout(r, 16)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const PAINTS = [['Ember red', 0x9a0f0a], ['Deep teal', 0x03454f], ['Bone', 0xb9b2a2], ['Ultramarine', 0x0b1c86], ['Signal yellow', 0xc98a04], ['Graphite', 0x24272b]];
const RIVALS = [['Okoro', 0x0b2f7a, 'duck'], ['Lindqvist', 0xc4c0b6, 'gt'], ['Marchetti', 0xb8860b, 'duck'], ['Sato', 0x0d4a3a, 'gt'], ['Varga', 0x57135a, 'duck']];

async function boot() {
  const canvas = $('view'), say = async (t, p) => { $('loadText').textContent = t; $('loadBar').style.width = p + '%'; await tick(); };
  let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); if (!renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) throw new Error('no float targets'); } catch (e) { $('loadText').textContent = 'This game needs WebGL 2 with graphics acceleration. Turn on hardware acceleration in your browser settings and reload.'; $('loadBar').parentElement.hidden = true; return; }
  await say('Baking noise, asphalt and rock', 12); const tex = bakeTextures(renderer); U.uNoise.value = tex.noise; U.uAsphalt.value = tex.asphalt; U.uRock.value = tex.rock;
  await say('Shaping the island', 28); const track = buildTrack(); placeSun(track); const gallery = pickGallery(track), field = buildField(track, gallery);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(58, 1, .15, 5200); camera.layers.enable(1);
  await say('Lighting the sky', 46); const sky = buildSky(renderer); scene.environment = sky.env; scene.add(sky.mesh);
  const sun = new THREE.DirectionalLight(0xffffff, 1); sun.color.copy(U.uSunCol.value); sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 401 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; scene.add(sun, sun.target);
  const flash = new THREE.PointLight(0xff8a3c, 0, 9, 2); scene.add(flash);
  await say('Laying the road', 60); const world = buildWorld(scene, track, field, gallery);
  await say('Building the cars', 78); const car = makeCar({ color: PAINTS[store.get('paint', 0)][1], wing: 'gt' }); scene.add(car.group); const flames = makeFlames(car);
  const rivals = RIVALS.map(([name, color, wing], i) => { const c = makeCar({ color, wing, detail: false }); scene.add(c.group); return { name, car: c, ai: new Rival(track, i, .835 + i * .02), flames: makeFlames(c) }; });
  const soft = new Particles(scene, 300, false), sparks = new Particles(scene, 160, true), splash = new Splash(scene, makeWater(tex.px, tex.size, gallery), soft);
  await say('Warming up the shaders', 90);
  const pipe = new Pipeline(renderer, scene, camera, sun, sky), player = new Player(track), snd = new Sound(); let qual = store.get('quality', null) || (matchMedia('(pointer:coarse)').matches ? 'low' : 'high'); pipe.setQuality(qual);

  /* ---------- state ---------- */
  const S = { mode: 'menu', t: 0, count: 0, race: true, lap0: 0, laps: [], pos: 6, cam: 0, orbit: 2.55, orbitY: .16, orbitR: 6.6, dragging: false, shake: 0, over: null };
  const cam = { p: new THREE.Vector3(), l: new THREE.Vector3(), fov: 58, h: 0 };
  const keys = {}, touch = { l: 0, r: 0, gas: 0, brake: 0, nitro: 0, hand: 0 };
  function grid() { player.place(track.L - 9 - 5 * 8, 2.7); player.nitro = .5; rivals.forEach((r, i) => r.ai.place(track.L - 9 - i * 8, i % 2 ? 2.7 : -2.7)); syncCars(0); car.resetMotion(); rivals.forEach((r) => r.car.resetMotion()); soft.clear(); sparks.clear(); splash.clear(); }
  function start(race) { snd.start(); S.race = race; grid(); rivals.forEach((r) => { r.car.group.visible = race; }); S.mode = 'count'; S.count = 3.6; S.t = 0; S.laps = []; S.lap0 = 0; S.over = null; cam.h = player.h; ui('drive'); pipe.first = true; snapCam(); }
  function pause(b) { if (b && (S.mode === 'race' || S.mode === 'count')) { S.resume = S.mode; S.mode = 'pause'; S.orbit = Math.PI + .5; S.orbitY = .14; S.orbitR = 6.4; ui('pause'); } else if (!b && S.mode === 'pause') { S.mode = S.resume; ui('drive'); snapCam(); pipe.first = true; } }
  function menu() { S.mode = 'menu'; S.orbit = .62; S.orbitY = .13; S.orbitR = 6.9; grid(); player.place(track.L - 14, -.8); rivals.forEach((r) => { r.car.group.visible = false; }); syncCars(0); car.resetMotion(); ui('menu'); pipe.first = true; }
  function finish() { S.mode = 'done'; const rank = order(), me = rank.findIndex((o) => o === player) + 1, best = Math.min(...S.laps), old = store.get('best', null), rec = !old || best < old; if (rec) store.set('best', best); $('doneTitle').textContent = me === 1 ? 'You won' : `You finished ${ord(me)}`; $('doneRows').replaceChildren(...rank.map((o, i) => { const d = document.createElement('div'), n = o === player ? 'You' : rivals.find((r) => r.ai === o).name; d.className = o === player ? 'me' : ''; const gap = o === player ? fmt(S.t) : o.progress > player.progress ? `ahead by ${Math.round(o.progress - player.progress)} m` : `${Math.round(player.progress - o.progress)} m behind`; for (const t of [i + 1, n, gap]) { const s = document.createElement('span'); s.textContent = t; d.append(s); } return d; })); $('doneBest').textContent = `Best lap ${fmt(best)}${rec ? ', a new record' : `. Record ${fmt(old)}`}`; S.orbit = 2.5; S.orbitY = .16; S.orbitR = 7.2; ui('done'); }
  const order = () => [player, ...(S.race ? rivals.map((r) => r.ai) : [])].sort((a, b) => b.progress - a.progress), ord = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th'), fmt = (t) => t == null || !isFinite(t) ? '0:00.00' : `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;

  /* ---------- interface ---------- */
  function ui(v) { document.body.dataset.v = v; for (const id of ['menu', 'pause', 'done']) $(id).hidden = v !== id; $('hud').hidden = v !== 'drive'; $('pads').hidden = v !== 'drive' || !matchMedia('(pointer:coarse)').matches; $('lab').hidden = !(v === 'pause' || S.lab); const f = document.querySelector(`#${v} button`); if (f && !matchMedia('(pointer:coarse)').matches) f.focus({ preventScroll: true }); }
  $('go').onclick = () => start(true); $('free').onclick = () => start(false); $('resume').onclick = () => pause(false); $('restart').onclick = () => start(S.race); $('quit').onclick = menu; $('again').onclick = () => start(S.race); $('back').onclick = menu; $('pauseBtn').onclick = () => pause(true);
  PAINTS.forEach(([n, c], i) => { const b = document.createElement('button'); b.className = 'sw'; b.style.setProperty('--c', '#' + new THREE.Color(c).getHexString()); b.setAttribute('aria-label', n); b.title = n; b.onclick = () => { car.paint.color.set(c); store.set('paint', i); mark(); }; $('paints').append(b); }); const mark = () => [...$('paints').children].forEach((b, i) => b.setAttribute('aria-pressed', store.get('paint', 0) === i)); { const p0 = store.get('paint', 0); mark(); if (!$('paints').querySelector('[aria-pressed=true]')) $('paints').children[p0]?.setAttribute('aria-pressed', true); }
  document.querySelectorAll('[data-q]').forEach((b) => { b.onclick = () => { qual = b.dataset.q; store.set('quality', qual); pipe.dyn = 1; pipe.setQuality(qual); qmark(); }; }); const qmark = () => document.querySelectorAll('[data-q]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.q === qual)); qmark();
  const LAB = [
    ['Procedural noise', (b) => { U.tNoise.value = b; }], ['Normal maps', (b) => { U.tNormal.value = b; }], ['Roughness mask', (b) => { U.tRough.value = b; }], ['Ambient occlusion', (b) => { pipe.fx.ao = b; }], ['Soft sun shadows', (b) => { U.tShadow.value = b; }], ['Detailed car', (b) => { for (const c of [car, ...rivals.map((r) => r.car)]) c.setCrude(!b); }],
    ['Clear coat', (b) => { for (const c of [car, ...rivals.map((r) => r.car)]) c.setClear(b); }], ['Planar reflection', (b) => { pipe.fx.planar = b; U.tPlanar.value = b; }], ['Volumetric fog', (b) => { pipe.fx.fog = b; }], ['Motion blur', (b) => { pipe.fx.blur = b; }], ['Emissive bloom', (b) => { pipe.fx.bloom = b; }], ['ACES tone mapping', (b) => { pipe.fx.aces = b; }]];
  const labOn = LAB.map(() => 1), labKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=']; const labSet = (i, v) => { labOn[i] = v; LAB[i][1](v); $('labRows').children[i].setAttribute('aria-pressed', !!v); };
  LAB.forEach(([n], i) => { const b = document.createElement('button'), k = document.createElement('kbd'), t = document.createElement('span'); k.textContent = labKeys[i]; t.textContent = n; b.append(k, t); b.setAttribute('aria-pressed', true); b.onclick = () => labSet(i, labOn[i] ? 0 : 1); $('labRows').append(b); }); $('labAll').onclick = () => { const v = labOn.every(Boolean) ? 0 : 1; LAB.forEach((_, i) => labSet(i, v)); $('labAll').textContent = v ? 'Turn all off' : 'Turn all on'; };
  addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; const k = e.key.toLowerCase(); if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k) && document.body.dataset.v === 'drive') e.preventDefault(); if (e.repeat) return; keys[k] = 1; if (k === 'shift') keys.shift = 1; const i = labKeys.indexOf(k); if (i >= 0) labSet(i, labOn[i] ? 0 : 1); if (k === 'escape' || k === 'p') pause(S.mode !== 'pause'); if (k === 'c' && document.body.dataset.v === 'drive') { S.cam = (S.cam + 1) % 3; snapCam(); } if (k === 'm') { snd.mute(!snd.muted); toast(snd.muted ? 'Sound off' : 'Sound on'); } if (k === 'r' && S.mode === 'race') respawn(); });
  addEventListener('keyup', (e) => { delete keys[e.key.toLowerCase()]; }); addEventListener('blur', () => { for (const k in keys) delete keys[k]; pause(true); }); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
  function respawn() { const s = player.s, l = player.laps, n = player.nitro; player.place(s, 0); player.laps = l; player.nitro = n; car.resetMotion(); snapCam(); pipe.first = true; }
  document.querySelectorAll('[data-t]').forEach((b) => { const k = b.dataset.t, on = (v) => (e) => { e.preventDefault(); touch[k] = v; }; b.addEventListener('pointerdown', on(1)); for (const e of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(e, on(0)); b.addEventListener('contextmenu', (e) => e.preventDefault()); });
  canvas.addEventListener('pointerdown', (e) => { if (S.mode === 'race' || S.mode === 'count') return; S.dragging = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', (e) => { if (!S.dragging) return; S.orbit -= (e.clientX - S.dragging[0]) * .006; S.orbitY = clamp(S.orbitY + (e.clientY - S.dragging[1]) * .004, .03, 1.1); S.dragging = [e.clientX, e.clientY]; }); for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { S.dragging = false; }); canvas.addEventListener('wheel', (e) => { if (S.mode === 'race' || S.mode === 'count') return; e.preventDefault(); S.orbitR = clamp(S.orbitR * Math.exp(e.deltaY * .001), 3.6, 16); }, { passive: false });
  let toastT = 0; function toast(t, l = 1.6) { $('toast').textContent = t; $('toast').classList.add('on'); toastT = l; }
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { pipe.resize(); mapInit(); }, 120); });

  function input() {
    const k = (...a) => a.some((x) => keys[x]) ? 1 : 0; let steer = k('arrowright', 'd') - k('arrowleft', 'a') + touch.r - touch.l, gas = Math.max(k('arrowup', 'w'), touch.gas), brake = Math.max(k('arrowdown', 's'), touch.brake), nitro = k('shift', 'n') || touch.nitro, hand = k(' ') || touch.hand;
    const g = navigator.getGamepads?.()[0]; if (g) { const x = Math.abs(g.axes[0]) > .12 ? g.axes[0] : 0; if (x) steer = x; gas = Math.max(gas, g.buttons[7]?.value || 0); brake = Math.max(brake, g.buttons[6]?.value || 0); nitro ||= g.buttons[0]?.pressed; hand ||= g.buttons[1]?.pressed; }
    return { steer: clamp(steer, -1, 1), gas, brake, nitro: !!nitro, hand: !!hand };
  }
  function syncCars(dt) {
    const g = car.group; g.position.set(player.x, 0, player.z); g.rotation.y = player.h; car.chassis.rotation.set(player.pitch, 0, player.roll); car.chassis.position.y = -.012 - Math.abs(player.roll) * .15;
    for (const r of rivals) { const a = r.ai; r.car.group.position.set(a.x, 0, a.z); r.car.group.rotation.y = a.h; r.car.chassis.rotation.set(clamp(-(a.acc || 0) * .0011, -.02, .03), 0, clamp((a.dv || 0) * .006, -.04, .04)); if (dt) r.car.animate(a.v, clamp(-(track.at(a.s, 0).k) * 6, -.4, .4), a.brake, dt); }
  }

  /* ---------- camera ---------- */
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), look = new THREE.Vector3(), CAMS = [{ r: 5.5, y: 1.62, ly: .98, f: 60 }, { r: -.35, y: 1.08, ly: .95, f: 68 }, { r: 8.6, y: 2.7, ly: .9, f: 56 }];
  function snapCam() { cam.h = player.h; cam.snap = true; }
  function updateCam(dt) {
    if (S.mode === 'menu' || S.mode === 'pause' || S.mode === 'done') { const a = player.h + S.orbit, y = S.orbitY; if (!S.dragging && S.mode !== 'pause') S.orbit += dt * .045; const side = S.mode === 'menu' && innerWidth > 900 ? -1.35 : 0; look.set(player.x, .62, player.z); tmp.set(Math.sin(a) * Math.cos(y), Math.sin(y), Math.cos(a) * Math.cos(y)).multiplyScalar(S.orbitR).add(look); tmp.y = Math.max(.28, tmp.y); { const l = track.locate(tmp.x, tmp.z, player.s); if (Math.abs(l.d) > 8.6) { const o = Math.abs(l.d) - 8.6, s = Math.sign(l.d); tmp.x += l.tz * s * o; tmp.z -= l.tx * s * o; } } look.x += Math.cos(a) * side; look.z -= Math.sin(a) * side; camera.position.copy(tmp); camera.lookAt(look); cam.fov = 42; }
    else {
      const C = CAMS[S.cam], v = Math.abs(player.vf), sp = v / 80, vel = v > 6 ? Math.atan2(player.vx, player.vz) : player.h; let dh = Math.atan2(Math.sin(vel - player.h), Math.cos(vel - player.h)); if (Math.abs(dh) > 1.5) dh = 0; const th = player.h + dh * .55; let e = Math.atan2(Math.sin(th - cam.h), Math.cos(th - cam.h)); cam.h += cam.snap ? e : e * (1 - Math.exp(-dt * (S.cam === 1 ? 40 : 7.5))); const h = S.cam === 1 ? player.h : cam.h;
      cam.pull = cam.snap ? 0 : damp(cam.pull || 0, player.boosting ? 1 : 0, 3, dt); const r = C.r + (S.cam === 1 ? 0 : sp * .5 + cam.pull * .55), sh = (S.shake * .09 + (player.boosting ? .010 : 0) + sp * sp * .005) * (S.cam === 1 ? .5 : 1), t = U.uTime.value;
      camera.position.set(player.x - Math.sin(h) * r + Math.sin(t * 71) * sh, C.y - sp * .18 + Math.sin(t * 93) * sh, player.z - Math.cos(h) * r + Math.sin(t * 83) * sh); const ah = S.cam === 1 ? 12 : 4.5; camera.lookAt(player.x + Math.sin(h) * ah, C.ly, player.z + Math.cos(h) * ah); camera.rotateZ(S.cam === 1 ? 0 : player.yaw * -.018 * Math.min(1, sp * 2));
      cam.fov = cam.snap ? C.f : damp(cam.fov, C.f + sp * 13 + cam.pull * 9, 4, dt); cam.snap = false;
    }
    if (Math.abs(camera.fov - cam.fov) > .01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
  }
  const sunR = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), U.uSun.value).normalize(), sunU = new THREE.Vector3().crossVectors(U.uSun.value, sunR);
  function updateSun() { camera.getWorldDirection(tmp); tmp.y = 0; tmp.normalize().multiplyScalar(40); const c = look.set(camera.position.x + tmp.x, 0, camera.position.z + tmp.z), px = 120 / pipe.q.shadow, a = c.dot(sunR), b = c.dot(sunU); c.addScaledVector(sunR, Math.round(a / px) * px - a).addScaledVector(sunU, Math.round(b / px) * px - b); sun.target.position.copy(c); sun.position.copy(c).addScaledVector(U.uSun.value, 200); sun.target.updateMatrixWorld(); sun.updateMatrixWorld(); }

  /* ---------- effects driven by the simulation ---------- */
  let spray = 0; const R = (a) => (Math.random() - .5) * a;
  function effects(dt, inp) {
    const p = player, f = [Math.sin(p.h), Math.cos(p.h)], l = [f[1], -f[0]], v = Math.abs(p.vf), at = (x, z) => [p.x + l[0] * x + f[0] * z, p.z + l[1] * x + f[1] * z];
    if (p.drift && Math.abs(p.slip) > .1) { spray += dt * 60; while (spray > 1) { spray--; const [x, z] = at(Math.random() < .5 ? .82 : -.82, -1.55); soft.emit(x, .18, z, p.vx * .35 + R(1.6), .5 + Math.random() * .7, p.vz * .35 + R(1.6), .9, .5, 2.6, .30, 0); } }
    const w = splash.car(p, p.wst ||= {}, dt); p.water = w.level; S.wetT = Math.max(0, (S.wetT || 0) - dt); if (w.hit > .12 && S.wetT <= 0) { snd.splash(Math.min(1, .3 + w.hit)); S.wetT = .28; }
    if (S.race) for (const r of rivals) { const a = r.ai; if (Math.abs(a.x - p.x) + Math.abs(a.z - p.z) < 130) splash.car({ x: a.x, z: a.z, h: a.h, d: a.d, s: a.s, vx: Math.sin(a.h) * a.v, vz: Math.cos(a.h) * a.v }, a.wst ||= {}, dt, .5); }
    if (p.ev.scrape) { const s = p.ev.scrape; for (let i = 0; i < 3; i++) { const [x, z] = at(-s * 1.0, R(3.4)); sparks.emit(x, .35 + Math.random() * .3, z, p.vx * .75 + R(4), 1 + Math.random() * 3, p.vz * .75 + R(4), .35 + Math.random() * .4); } }
    if (p.ev.hit) { S.shake = Math.min(1, S.shake + p.ev.hit * .07); snd.hit(clamp(p.ev.hit / 14, .15, 1)); } if (p.ev.bump) { S.shake = Math.min(1, S.shake + p.ev.bump * .05); snd.hit(clamp(p.ev.bump / 14, .15, .8)); for (let i = 0; i < 8; i++) sparks.emit(p.x + R(2), .5, p.z + R(2), p.vx + R(6), 2 + Math.random() * 2, p.vz + R(6), .4); }
    if (p.ev.shift && inp.gas > .5) S.pop = .11; S.pop = Math.max(0, (S.pop || 0) - dt); const fl = p.boosting ? .85 + .15 * Math.sin(U.uTime.value * 50) : S.pop > 0 ? .42 : 0; S.fl = damp(S.fl || 0, fl, p.boosting ? 14 : 30, dt); flames.set(S.fl); flash.intensity = S.fl * 7; const [fx, fz] = at(0, -2.75); flash.position.set(fx, .42, fz);
    for (const r of rivals) { const a = r.ai; a.nit = S.race && S.mode === 'race' && a.v > 55 && !a.brake && Math.sin(S.t * .45 + a.i * 1.7) > .72 ? damp(a.nit, .85, 8, dt) : damp(a.nit || 0, 0, 14, dt); r.flames.set(a.nit); }
    S.shake = Math.max(0, S.shake - dt * 2.6); soft.update(dt); sparks.update(dt); splash.update(dt); p.ev = {};
  }

  /* ---------- HUD ---------- */
  const map = $('map'), mx = map.getContext('2d'); let mp; function mapInit() { const d = Math.min(2, devicePixelRatio || 1); map.width = map.height = 150 * d; let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (let i = 0; i < track.N; i++) { a = Math.min(a, track.X[i]); b = Math.max(b, track.X[i]); c = Math.min(c, track.Z[i]); e = Math.max(e, track.Z[i]); } const k = 128 * d / Math.max(b - a, e - c); mp = { k, x: 75 * d - (a + b) / 2 * k, z: 75 * d - (c + e) / 2 * k, d }; }
  mapInit(); let hudT = 0; const tach = $('tach'), arc = $('arc'), AL = arc.getTotalLength(); arc.style.strokeDasharray = AL;
  function hud(dt) {
    const p = player; arc.style.strokeDashoffset = AL * (1 - clamp(p.rpm, 0, 1)); tach.classList.toggle('red', p.rpm > .93); $('nos').style.transform = `scaleX(${p.nitro.toFixed(3)})`; hudT -= dt; if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.remove('on'); } if (hudT > 0) return; hudT = .06;
    $('kmh').textContent = Math.round(Math.abs(p.vf) * 3.6); $('gear').textContent = p.vf < -.5 ? 'R' : p.gear; const o = order(); S.pos = o.indexOf(p) + 1; $('pos').textContent = S.pos; $('posOf').textContent = '/' + o.length; $('posWrap').hidden = !S.race; $('lap').textContent = S.race ? `Lap ${clamp(p.laps + 1, 1, LAPS)} of ${LAPS}` : `Lap ${Math.max(1, p.laps + 1)}`; $('time').textContent = fmt(S.t - S.lap0); const b = store.get('best', null); $('bestT').textContent = b ? 'Best ' + fmt(b) : 'No best lap yet'; if (p.wrong > 1) toast('Wrong way. Press R to reset', .3);
    mx.clearRect(0, 0, map.width, map.height); mx.lineJoin = 'round'; mx.beginPath(); for (let i = 0; i <= track.N; i += 6) { const j = i % track.N; mx.lineTo(mp.x + track.X[j] * mp.k, mp.z + track.Z[j] * mp.k); } mx.closePath(); mx.strokeStyle = 'rgba(10,12,16,.55)'; mx.lineWidth = 7 * mp.d; mx.stroke(); mx.strokeStyle = '#f3efe6'; mx.lineWidth = 2.6 * mp.d; mx.stroke(); const dot = (x, z, r, c) => { mx.beginPath(); mx.arc(mp.x + x * mp.k, mp.z + z * mp.k, r * mp.d, 0, 7); mx.fillStyle = c; mx.fill(); }; if (S.race) for (const r of rivals) dot(r.ai.x, r.ai.z, 3, '#8fb4c9'); dot(p.x, p.z, 5, '#fff'); dot(p.x, p.z, 3.6, '#e8341c');
  }

  /* ---------- loop ---------- */
  let lights = -1; function startLights(n) { if (n === lights) return; lights = n; world.startMats.forEach((m, i) => { m.emissive.set(n === 9 ? 0x28ff5a : 0xff2010); m.emissiveIntensity = n === 9 || i < n ? 9 : 0; }); if (n > 0) snd.beep(n === 9 ? 990 : 495, n === 9 ? .5 : .16); }
  function advance(dt) {
    U.uTime.value += dt; const drive = S.mode === 'race', inp = drive ? input() : { steer: 0, gas: S.mode === 'count' ? input().gas : 0, brake: 0, hand: false };
    if (S.mode === 'count') { const c0 = S.count; S.count -= dt; const n = Math.ceil(S.count); if (S.count > 0) { startLights(clamp(4 - n, 0, 3)); if (n <= 3 && Math.ceil(c0) !== n) toast(String(n), .8); player.rpm = damp(player.rpm, .15 + inp.gas * .6, 6, dt); } else { S.mode = 'race'; startLights(9); toast('Go', 1); } }
    if (S.mode === 'race' || S.mode === 'done') { const ai = S.mode === 'done' ? { steer: clamp(-((player.d) * .03), -.2, .2), gas: 0, brake: .25, hand: false } : inp; if (S.mode === 'race') S.t += dt; const n = Math.ceil(dt * 120), h = dt / n; for (let i = 0; i < n; i++) { if (S.mode === 'race') player.step(h, ai); else if (player.vf > .7) player.step(h, ai); if (S.race) { for (const r of rivals) r.ai.step(h, rivals.map((q) => q.ai), player, true); contacts(player, rivals.map((r) => r.ai), h); } }
      if (player.ev.lap && S.mode === 'race' && player.laps > 0) { const lt = S.t - S.lap0; if (player.laps > S.laps.length) { S.laps.push(lt); S.lap0 = S.t; if (S.race && player.laps >= LAPS) finish(); else { const b = store.get('best', null); if (!b || lt < b) { store.set('best', lt); toast('Best lap ' + fmt(lt), 2.6); } else toast('Lap ' + fmt(lt), 2.2); } } } if (S.t > 3) startLights(0); }
    if (S.mode !== 'pause') { syncCars(dt); car.animate(player.vf, -player.steer * .42 / (1 + Math.abs(player.vf) * .03) + (player.drift ? player.slip * .5 : 0), player.braking || S.mode !== 'race', dt); effects(dt, inp); car.trackMotion(); for (const r of rivals) r.car.trackMotion(); } else { car.resetMotion(); for (const r of rivals) r.car.resetMotion(); }
    snd.update(player, inp.gas, S.mode === 'race' || S.mode === 'count'); tmp2.copy(camera.position); updateCam(dt); splash.camV.copy(camera.position).sub(tmp2).divideScalar(dt); if (splash.camV.lengthSq() > 2e4) splash.camV.set(0, 0, 0); updateSun(); if (S.mode === 'race' || S.mode === 'count') hud(dt);
  }
  let last = 0, slow = 0, fast = 0, avg = 16; function frame(now) {
    if (window.__stop) return; requestAnimationFrame(frame); const raw = now - last; last = now; const dt = clamp(raw / 1000, .001, .05); advance(dt); pipe.render(dt);
    // hold the frame rate by trimming resolution, then give it back when there is room
    if (raw < 200) avg += (raw - avg) * .05; if (avg > 23) { slow += dt; fast = 0; } else if (avg < 14.5) { fast += dt; slow = 0; } else slow = fast = 0; if (slow > 1.6 && pipe.dyn <= .5 && qual !== 'low') { qual = qual === 'ultra' ? 'high' : qual === 'high' ? 'medium' : 'low'; pipe.dyn = .8; pipe.setQuality(qual); qmark(); slow = 0; avg = 17; } else if (slow > 1.2 && pipe.dyn > .5) { pipe.dyn = Math.max(.5, pipe.dyn - .12); pipe.resize(); slow = 0; avg = 17; } if (fast > 9 && pipe.dyn < 1) { pipe.dyn = Math.min(1, pipe.dyn + .08); pipe.resize(); fast = 0; avg = 17; }
  }
  menu(); advance(.001); pipe.render(0); await say('Ready', 100); document.body.classList.add('ready');
  window.__game = { S, player, rivals, track, field, gallery, pipe, U, car, advance, camera, keys, start, menu, pause, labSet, renderer, scene, snapCam, updateCam, updateSun, soft, splash };
  if (!window.__stop) requestAnimationFrame((t) => { last = t; frame(t); });
}
// the rock shed goes where the sun comes in from the side, on a stretch that is not too tight
function pickGallery(track) { const L = 126; let best = -9, s0 = 700; for (let s = 260; s < track.L - 420; s += 20) { let k = 0, a = 0; for (let q = 0; q <= L; q += 14) { const p = track.at(s + q); k = Math.max(k, Math.abs(p.k)); a += (p.tz * U.uSun.value.x - p.tx * U.uSun.value.z) / 10; } const v = a - k * 40; if (v > best) { best = v; s0 = s; } } return { s0, s1: s0 + L }; }
boot().catch((e) => { console.error(e); $('loadText').textContent = 'The game could not start: ' + e.message; });
