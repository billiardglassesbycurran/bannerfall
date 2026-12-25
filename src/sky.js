// Day & night and weather. The clock and weather live in the game (game.env) so they also run in headless tests
// and are saved; this file turns them into light, sky colour, fog, rain streaks, lightning and rain sound.
import * as THREE from 'three';
import { SKY } from './world.js';
import { FOW } from './fow.js';
import { U } from './geo.js';
import { GLASS } from './gltfmodels.js';

export const DAY = 600; // seconds for a full day (dawn → day → dusk → night)
const K = (h, o) => ({ top: new THREE.Color(h[0]), mid: new THREE.Color(h[1]), bot: new THREE.Color(h[2]), fog: new THREE.Color(h[3]), sun: new THREE.Color(h[4]), glow: new THREE.Color(h[5]), veil: new THREE.Color(h[6]), ...o }); // veil: the mist over land nobody has seen yet, as it should look on the screen (an old map's faded parchment by day, moonlit slate by night)
const DAWN = K(['#5a6e9c', '#e8b08a', '#dcc0a8', '#cdbfb2', '#ffbe80', '#ffb070', '#877c70'], { sunK: .72, hemiK: .95, env: .8, exp: 1.08 });
const NOON = K(['#3d78c4', '#9cc3e6', '#dfe6e3', '#d5e0e2', '#ffecd0', '#fff0d8', '#938c7a'], { sunK: 1, hemiK: 1, env: .9, exp: 1.04 });
const DUSK = K(['#3a4676', '#e88f62', '#cc9e86', '#bca596', '#ffa060', '#ff9a50', '#7f7265'], { sunK: .72, hemiK: .95, env: .8, exp: 1.1 });
const NIGHT = K(['#081129', '#1a2846', '#222d46', '#1b2438', '#9ab0e0', '#b8ccff', '#3e4658'], { sunK: .52, hemiK: 1.15, env: .42, exp: 1.2 });
// time of day 0..1 → [key, key, mix]
const TRACK = [[0, DAWN], [.07, NOON], [.6, NOON], [.68, DUSK], [.75, NIGHT], [.95, NIGHT], [1, DAWN]];
const tmp = {}; const c1 = new THREE.Color(), c2 = new THREE.Color();
const VEIL_WET = new THREE.Color('#6c7074');
function sample(p) {
  let i = 0; while (i < TRACK.length - 2 && p > TRACK[i + 1][0]) i++;
  const [p0, a] = TRACK[i], [p1, b] = TRACK[i + 1], k = p1 > p0 ? (p - p0) / (p1 - p0) : 0;
  for (const key of ['top', 'mid', 'bot', 'fog', 'sun', 'glow', 'veil']) (tmp[key] || (tmp[key] = new THREE.Color())).copy(a[key]).lerp(b[key], k);
  for (const key of ['sunK', 'hemiK', 'env', 'exp']) tmp[key] = a[key] + (b[key] - a[key]) * k;
  return tmp;
}
/** Sun (by day) or moon (by night) direction for a time of day. */
export function lightDir(p, out) {
  if (p < .73) { const a = p / .73 * Math.PI, e = Math.sin(a) * .62 + .12; out.set(-Math.cos(a) * .8 - .1, e, .35 + Math.sin(a) * .28); } // (never straight overhead: shadows give the land its shape)
  else out.set(.4, .7, -.45); // the moon
  return out.normalize();
}

export class Atmosphere {
  constructor({ scene, sun, hemi, renderer, base, low, sound }) {
    Object.assign(this, { scene, sun, hemi, renderer, base, low, sound }); this.flash = 0;
    this.rain = rainStreaks(scene, low ? 900 : 1900);
    this.look = {};
    if (!low) this.motes = dustMotes(scene);
  }
  update(dt, env, cam, focus) {
    const L = this.look || {};
    const p = env ? (env.tod % DAY) / DAY : .3, s = sample(p), rain = env?.rain || 0, mist = env?.mist || 0, cloud = Math.max(rain, env?.cloud || 0);
    const grey = c1.setRGB(.55, .58, .62);
    SKY.top.value.copy(s.top).lerp(grey, cloud * .55 * s.sunK); SKY.mid.value.copy(s.mid).lerp(grey, cloud * .6 * s.sunK); SKY.bot.value.copy(s.bot).lerp(grey, cloud * .4 * s.sunK);
    SKY.glow && SKY.glow.value.copy(s.glow).multiplyScalar(1 - cloud * .8); if (SKY.dim) SKY.dim.value = 1 - cloud * .45 - (1 - s.sunK) * .5;
    lightDir(p, SKY.sun.value); this.dir = SKY.sun.value;
    this.flash = Math.max(0, this.flash - dt * 3);
    if (rain > .6 && Math.random() < dt * .04) { this.flash = 1; setTimeout(() => this.sound?.play('thunder', .9), 400 + Math.random() * 1600); }
    this.sun.color.copy(s.sun); this.sun.intensity = this.base.sun * s.sunK * (1 - cloud * .55) + this.flash * 2.5;
    this.hemi.intensity = this.base.hemi * s.hemiK * (1 - cloud * .15) + this.flash * .6;
    this.scene.fog.color.copy(s.fog).lerp(grey.setRGB(.6, .63, .66).multiplyScalar(Math.min(1, .2 + s.fog.g * 1.3)), cloud * .6); // (a cloud's grey is only as bright as the hour: rain at night must not turn the distance white)
    const hz = L.haze ?? 1; // Look panel: distance haze
    this.scene.fog.near = (110 - mist * 85 - rain * 40) / hz; this.scene.fog.far = (380 - mist * 250 - rain * 130) / Math.sqrt(hz);
    // valley mist: thickest around dawn and in misty weather, a faint layer in the hollows otherwise
    const dawn = p < .12 ? 1 - p / .12 : p > .93 ? (p - .93) / .07 : 0;
    FOW.mist.value = this.low ? 0 : (L.mist ?? 1) * Math.min(.85, .1 + dawn * .45 + mist * .55 + rain * .12); FOW.mistTop.value = 1.2 + mist * 2 + dawn * .8;
    { // unexplored land (fow.js): on Low the fog shader works in finished screen colours, on the others before exposure and tone mapping
      const v = FOW.veil.value, c = c2.copy(s.veil).lerp(c1.copy(VEIL_WET).multiplyScalar(s.sunK), cloud * .6);
      if (this.low) { c.convertLinearToSRGB(); v.set(c.r, c.g, c.b, .42); } else v.set((c.r + .04) / s.exp, (c.g + .04) / s.exp, (c.b + .04) / s.exp, .95);
      FOW.k.value.z = U.time.value; FOW.k.value.w = this.low ? .74 : .5;
    }
    { const n = U.glow.value = env ? Math.min(1, Math.max(0, p < .5 ? (.055 - p) / .03 : (p - .655) / .05)) * (this.low ? .8 : 1) : 0; for (const m of GLASS) m.emissiveIntensity = n * 2.6; } // lamps are lit from sunset to sunrise
    if (this.scene.environment) this.scene.environmentIntensity = s.env * (1 - cloud * .4);
    this.renderer.toneMappingExposure = s.exp * (L.bright ?? 1) * (L.film ? 1.15 : 1);
    if (this.motes) { const m = this.motes.material.uniforms; m.uDay.value = s.sunK * (1 - rain * .9) * (1 - .8 * U.glow.value); m.uSun.value.copy(s.sun); if (focus) m.uFocus.value.set(focus.x, focus.y ?? 0, focus.z); }
    const show = rain > .03; this.rain.visible = show; this.sound?.setRain?.(rain);
    if (show) {
      const u = this.rain.material.uniforms, box = RAIN.box, near = FOW.k.value.y, l = (this.low ? .95 : .62) * (.45 + .55 * s.sunK); this.fall = (this.fall || 0) + dt; // near: 1 in hero view, where rain must not hide the fight
      cam.getWorldDirection(u.uAt.value).multiplyScalar(17 - near * 5).add(cam.position); // the box of rain hangs between you and what you look at
      u.uOff.value.set(RAIN.v.x * this.fall % box.x, RAIN.v.y * this.fall % box.y, RAIN.v.z * this.fall % box.z);
      u.uPix.value = 2 * Math.tan(cam.fov * Math.PI / 360) / innerHeight; u.uCol.value.set(.8 * l, .9 * l, l, rain * (.6 - near * .1));
    }
  }
}

const RAIN = { box: new THREE.Vector3(46, 38, 46), v: new THREE.Vector3(3.4, -27, 1.4) };
/** Rain: thin strips turned to the camera (plain lines are a hair's breadth on a sharp phone screen). They fall in a box that travels with the view; all the motion is in the shader. */
function rainStreaks(scene, n) {
  const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), idx = new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) { const p = [Math.random(), Math.random(), Math.random()]; for (let k = 0; k < 4; k++) { pos.set(p, (i * 4 + k) * 3); corner.set([k & 1 ? 1 : -1, k >> 1], (i * 4 + k) * 2); } idx.set([0, 1, 2, 2, 1, 3].map(v => v + i * 4), i * 6); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('corner', new THREE.BufferAttribute(corner, 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  const vec = v => `vec3(${v.toArray().map(x => x.toFixed(2)).join(', ')})`;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uAt: { value: new THREE.Vector3() }, uOff: { value: new THREE.Vector3() }, uPix: { value: .002 }, uCol: { value: new THREE.Vector4() } }, // uPix = how wide a pixel is, a metre away
    vertexShader: `attribute vec2 corner; uniform vec3 uAt, uOff; uniform float uPix; varying vec2 vC; varying float vA;
      void main() {
        vec3 box = ${vec(RAIN.box)}, p = mod(position * box + uOff - uAt, box) + uAt - box * 0.5, dir = normalize(${vec(RAIN.v)}), eye = p - cameraPosition; float d = length(eye);
        vC = corner; vA = smoothstep(1.5, 6.0, d) * smoothstep(46.0, 16.0, d);
        p += normalize(cross(dir, eye)) * corner.x * max(0.011, d * uPix * 0.7) - dir * corner.y * (1.2 + position.x * 0.8);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec4 uCol; varying vec2 vC; varying float vA;
      void main() { gl_FragColor = vec4(uCol.rgb, uCol.a * vA * (1.0 - vC.x * vC.x) * (1.0 - vC.y)); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.renderOrder = 6; scene.add(m); return m;
}

/** Dust, pollen and the odd leaf drifting in the air round the view, catching the sun. All the motion is in the shader. None over the sea or over land nobody has seen. */
function dustMotes(scene) {
  const n = 420, pos = new Float32Array(n * 3), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { pos[i * 3] = Math.random() * 56; pos[i * 3 + 1] = Math.random() * 7; pos[i * 3 + 2] = Math.random() * 56; seed[i] = Math.random(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uFocus: { value: new THREE.Vector3() }, uDay: { value: 1 }, uSun: { value: new THREE.Color(1, .93, .8) }, uDepth: U.depth, fowMap: FOW.map, fowOn: FOW.on, fowK: FOW.k },
    vertexShader: `attribute float seed; uniform float uTime, fowOn; uniform vec3 uFocus; uniform vec4 fowK; uniform sampler2D fowMap, uDepth; varying float vA; varying float vLeaf; varying vec2 vTurn;
      void main() {
        vLeaf = step(0.93, seed);                                  // 7% are leaves: bigger, slower, tumbling
        vec3 drift = vec3(0.55 + seed * 0.4, -0.05 - vLeaf * 0.35 + sin(uTime * 0.7 + seed * 40.0) * 0.12, 0.25) * uTime;
        vec3 p = mod(position + drift - uFocus + vec3(28.0, 0.0, 28.0), vec3(56.0, 7.0, 56.0)) + uFocus - vec3(28.0, 0.0, 28.0);
        p.x += sin(uTime * (0.9 + seed) + seed * 17.0) * 0.4; p.z += cos(uTime * (0.7 + seed) + seed * 9.0) * 0.4;
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        float d = -mv.z; vA = smoothstep(90.0, 30.0, d) * (0.55 + 0.45 * sin(uTime * 2.0 + seed * 60.0));
        vec2 at = clamp(p.xz / 256.0, 0.002, 0.998); vA *= 1.0 - smoothstep(0.03, 0.2, textureLod(uDepth, at, 0.0).r);
        if (fowOn > 0.5) { vec4 f = textureLod(fowMap, at, 0.0); vA *= smoothstep(0.5, 1.0, max(mix(f.b, f.r, fowK.x), fowK.y)); }
        float turn = uTime * (0.8 + seed) + seed * 50.0; vTurn = vec2(cos(turn), sin(turn));
        gl_PointSize = clamp((vLeaf > 0.5 ? 140.0 : 45.0) / d, 1.2, vLeaf > 0.5 ? 9.0 : 3.5);
      }`,
    fragmentShader: `uniform float uDay; uniform vec3 uSun; varying float vA; varying float vLeaf; varying vec2 vTurn;
      void main() {
        vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0;
        if (vLeaf > 0.5) { q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x); r = abs(q.y) / (0.24 * (1.0 - 4.0 * q.x * q.x) + 0.001); } // a small pointed leaf, tumbling
        if (r > 1.0) discard;
        vec3 c = vLeaf > 0.5 ? vec3(0.42, 0.36, 0.12) * (0.1 + 0.9 * uDay) : uSun * 1.25;
        gl_FragColor = vec4(c, (vLeaf > 0.5 ? 0.85 : (1.0 - r) * 0.55 * uDay) * vA);
      }`,
    transparent: true, depthWrite: false,
  });
  const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
  return pts;
}

/** Advance the game's clock and weather (called from Game.update). */
export function stepEnv(env, dt, rnd = Math.random) {
  env.tod += dt;
  if ((env.wT -= dt) <= 0) { // pick the next weather: mostly fair, sometimes rain or mist
    const r = rnd(); env.weather = r < .45 ? 'clear' : r < .7 ? 'cloudy' : r < .9 ? 'rain' : 'mist';
    env.wT = 90 + rnd() * 150;
  }
  const want = { clear: [0, 0, 0], cloudy: [.6, 0, 0], rain: [.7, 1, 0], mist: [.3, 0, 1] }[env.weather] || [0, 0, 0];
  const k = Math.min(1, dt * .08);
  env.cloud += (want[0] - env.cloud) * k; env.rain += (want[1] - env.rain) * k; env.mist += (want[2] - env.mist) * k;
}
export const isNight = env => !!env && (env.tod % DAY) / DAY > .73 && (env.tod % DAY) / DAY < .97;
