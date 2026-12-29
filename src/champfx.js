// The light and the thunder of the five power heroes (champions.js has the rules): the pillar of sun, shields of light, the crack in the ground, falling
// lanterns, the axe that flies out and back, a rain of arrows, an arrow of wind. Everything many times over is one instanced mesh, and all of it is only for
// the eye: it begins with game.onAbility / onZone (an online guest gets those too) and reads u.marks, the spots an attack went through.
import * as THREE from 'three';
import { heightAt, WL } from './world.js';
import { gearGeo } from './anim.js';
import { AXE, CHAMP_ABIL } from './champions.js';
import { ABIL } from './game.js';

const TAU = Math.PI * 2, R = (a, b) => a + Math.random() * (b - a), ground = (x, z) => Math.max(heightAt(x, z), WL), _o = new THREE.Object3D(), _c = new THREE.Color(), _c2 = new THREE.Color();
const SUN = 0xffc04a, AMBER = 0xffa63a, FIRE = 0xff7a1e, STORM = 0x7fd4ff, WIND = 0xc9f0ff;
const lit = `gl_FragColor = vec4(gl_FragColor.rgb, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * .3); }`, SOFT = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };
/** Light that has no hard edge: rim 0 = a beam, bright in its middle; 1 = a bubble, bright at its rim. */
const soft = rim => new THREE.ShaderMaterial({ ...SOFT, uniforms: { rim: { value: rim } },
  vertexShader: `attribute vec4 color; varying vec3 vN, vP; varying float vA; varying vec3 vC; void main() { vec4 p = vec4(position, 1.); mat4 m = modelViewMatrix;
    #ifdef USE_INSTANCING
     m = m * instanceMatrix;
    #endif
    #ifdef USE_INSTANCING_COLOR
     vC = instanceColor;
    #else
     vC = vec3(1.);
    #endif
    vec3 s = vec3(dot(m[0].xyz, m[0].xyz), dot(m[1].xyz, m[1].xyz), dot(m[2].xyz, m[2].xyz)); vN = mat3(m) * (normal / s); p = m * p; vP = p.xyz; vA = color.a; gl_Position = projectionMatrix * p; }`,
  fragmentShader: `uniform float rim; varying vec3 vN, vP; varying float vA; varying vec3 vC; void main() { float d = abs(dot(normalize(vN), normalize(vP))), a = vA * (rim > .5 ? .12 + pow(1. - d, 2.) * 1.1 : d * d * 1.25); float l = max(max(vC.r, vC.g), vC.b); a *= min(1., l); gl_FragColor.rgb = vC / max(l, .001) * (1. + .5 * a); ` + lit });
const glow = () => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexColors: true });
/** Paints a shape from bright at its foot to nothing at its top. */
const fade = (g, f) => { const p = g.attributes.position, c = new Float32Array(p.count * 4); for (let i = 0; i < p.count; i++) c.set([1, 1, 1, f(p.getX(i), p.getY(i), p.getZ(i))], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g; };
/** A paper lantern: glowing in the middle, red at its ends, with a dark cap and foot. */
const lampion = () => { const P = [[.05, -.52], [.16, -.5], [.17, -.42], [.3, -.3], [.4, -.02], [.36, .22], [.18, .4], [.17, .48], [.05, .5]].map(p => new THREE.Vector2(...p)), g = new THREE.LatheGeometry(P, 10).toNonIndexed(), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 - Math.min(1, Math.abs(y + .02) / .42); _c.set(Math.abs(y) > .43 ? 0x2a0f08 : 0xb01c08).lerp(_c2.set(0xffb640), Math.abs(y) > .43 ? 0 : k); c.set([_c.r, _c.g, _c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
/** Many copies of one shape: put(x, y, z, sx, sy, sz, colour, strength, turn) between begin() and end(). */
class Many {
  constructor(scene, geo, mat, n) { const m = this.m = new THREE.InstancedMesh(geo, mat, n); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3); m.count = 0; m.visible = false; m.frustumCulled = false; m.renderOrder = 5; m.userData.noAO = true; this.max = n; scene.add(m); }
  begin() { this.n = 0; }
  put(x, y, z, sx, sy, sz, hex, k = 1, ry = 0, rx = 0, rz = 0) { if (this.n >= this.max) return; _o.position.set(x, y, z); _o.rotation.set(rx, ry, rz); _o.scale.set(sx, sy, sz); _o.updateMatrix(); this.m.setMatrixAt(this.n, _o.matrix); this.m.setColorAt(this.n++, _c.set(hex).multiplyScalar(k)); }
  end() { const m = this.m; m.count = this.n; m.visible = this.n > 0; if (this.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; } }
}

export class ChampFX {
  constructor(app, scene, fx) {
    Object.assign(this, { app, scene, fx, jobs: [], axes: [], drops: [], arrows: [], rains: [], T: 0 });
    this.shafts = new Many(scene, fade(new THREE.CylinderGeometry(1, 1, 1, 24, 6, true).translate(0, .5, 0), (x, y) => (1 - y) ** 1.4), soft(0), 48);
    this.rings = new Many(scene, fade(new THREE.CylinderGeometry(1.12, 1, .5, 24, 2, true).translate(0, .25, 0), (x, y) => (1 - y * 2) ** 2 * .9), glow(), 160); // light round somebody's feet
    this.domes = new Many(scene, fade(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, Math.PI * .5), (x, y) => .45 + .55 * (1 - y) ** 2), soft(1), 120); // a shield of light over somebody
    this.lamps = new Many(scene, lampion(), new THREE.MeshBasicMaterial({ vertexColors: true }), 24);
    this.shots = new Many(scene, new THREE.BoxGeometry(.045, 1.5, .045), new THREE.MeshBasicMaterial({ color: 0xffffff }), 150);
    this.sets = [this.shafts, this.rings, this.domes, this.lamps, this.shots];
    this.axeMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2c4a63 }); this.crackMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
  }
  /** One of each thing it draws, for warm.js. */
  list() { return [...this.sets.map(s => s.m), new THREE.Mesh(fade(new THREE.BoxGeometry(), () => 1), this.crackMat), new THREE.Mesh(fade(new THREE.BoxGeometry(), () => 1), this.axeMat)]; }
  clear() { for (const a of this.axes) a.m.removeFromParent(); for (const j of this.jobs) j.end?.(); this.axes = []; this.jobs = []; this.drops = []; this.arrows = []; this.rains = []; }
  job(T, f, end) { this.jobs.push({ t: 0, T, f, end }); }
  after(s, f) { this.jobs.push({ t: 0, T: s, f: null, end: f }); }
  /** A beam that shoots up, stands and thins out. */
  pillar(x, z, r, hex, secs = .9, h = 34) { const y = ground(x, z); this.job(secs, k => { const w = r * (k < .12 ? k / .12 : 1 - .75 * ((k - .12) / .88) ** 2), a = (1 - k) ** .8; this.shafts.put(x, y, z, w, h, w, hex, .85 * a); this.shafts.put(x, y, z, w * .45, h, w * .45, 0xfff3cf, 1.2 * a); }); }

  cast(u, k, wind) {
    const { app } = this, heavy = { charge: 1, hammerfall: 1, fault: 1, ember: 1, fan: 1, axethrow: 1, clap: 1, rampart: 1 }[k];
    if (k === 'volley' || k === 'gale') return app.sfx('cast', u.x, u.z, .5); if (!heavy) return app.sfx('cast', u.x, u.z, .8); setTimeout(() => app.sfx('heavy', u.x, u.z, .8), Math.max(0, wind - .15) * 1000);
  }
  /** An attack lands or sets off. */
  show(u, k) {
    const { app, fx } = this, W = fx.waves, M = u.marks || [], y = u.y, sfx = (n, x, z, v) => app.sfx(n, x, z, v), at = (s, f) => this.after(s, f);
    switch (k) {
      case 'charge': { sfx('whoosh', u.x, u.z, 1); W.add(u.x, y, u.z, 2.4, SUN, .4); const T = M[0] ? Math.hypot(M[0][0] - u.x, M[0][1] - u.z) / 18 : .5; this.job(T + .05, () => { const f = [Math.sin(u.yaw), Math.cos(u.yaw)]; this.domes.put(u.x + f[0] * .45, u.y + .1, u.z + f[1] * .45, 1.05, 1.9, 1.05, SUN, .9); this.trail(u, 1, .75, .3); if (Math.random() < .5) fx.dust(u.x, u.y, u.z, 1, .8); }, () => { W.add(u.x + Math.sin(u.yaw), u.y, u.z + Math.cos(u.yaw), 3, SUN, .4); app.shake(.3, u.x, u.z); sfx('clang', u.x, u.z, 1); }); break; }
      case 'dawn': W.add(u.x, y, u.z, 9.5, SUN, .9); W.add(u.x, y, u.z, 5, 0xfff0c0, .6, .8); this.pillar(u.x, u.z, 1.1, SUN, 1.1); sfx('chime', u.x, u.z, 1); sfx('bells', u.x, u.z, .35); for (const o of app.game.units) if (o.alive && o.team === u.team && !o.fowHidden && Math.hypot(o.x - u.x, o.z - u.z) < 9) { fx.glints(o.x, o.y + .3, o.z, 5); this.pillar(o.x, o.z, .34, SUN, .8, 5); } break;
      case 'sunfall': for (const [x, z] of M) { const h = ground(x, z); this.pillar(x, z, 2.7, SUN, 1); fx.ring(x, h, z); fx.blast(x, h, z); W.add(x, h, z, 5.5, SUN, .6); app.shake(.55, x, z); sfx('boom', x, z, 1); sfx('chime', x, z, .5); } break;
      case 'hammerfall': fx.dust(u.x, y, u.z, 12, 2.4); sfx('whoosh', u.x, u.z, .9); at(CHAMP_ABIL.hammerfall.late, () => { const x = u.x + Math.sin(u.yaw) * .9, z = u.z + Math.cos(u.yaw) * .9, h = ground(x, z); app.shake(.75, x, z); W.add(x, h, z, 5.4, FIRE, .6); W.add(x, h, z, 3, 0xffd98a, .8, .8); fx.dust(x, h, z, 26, 3.6, [.5, .44, .36]); fx.sparks(x, h + .3, z, 18); sfx('stone', x, z, 1); sfx('clang', x, z, .7); this.crack(x, z, 5, 3); }); break;
      case 'rampart': W.add(u.x, y, u.z, 9.5, AMBER, .8); W.add(u.x, y, u.z, 4, 0xffe2b0, .6); fx.dust(u.x, y, u.z, 14, 2.6); app.shake(.35, u.x, u.z); sfx('clang', u.x, u.z, 1); sfx('stone', u.x, u.z, .7); break;
      case 'fault': if (M.length > 1) { const [[x0, z0], [x1, z1]] = M, l = Math.hypot(x1 - x0, z1 - z0) || 1; this.split(x0, z0, x1, z1); app.shake(.6, u.x, u.z); sfx('stone', u.x, u.z, 1); sfx('boom', (x0 + x1) / 2, (z0 + z1) / 2, .6); for (let d = 0; d < l; d += 1.3) at(d / 40, () => { const x = x0 + (x1 - x0) * d / l, z = z0 + (z1 - z0) * d / l, h = ground(x, z); fx.dust(x, h, z, 4, 1.4, [.42, .36, .3]); fx.sparks(x, h + .2, z, 5); fx.fire(x, h + .2, z, 1.2); W.add(x, h, z, 1.7, FIRE, .35, .7); }); } break;
      case 'ember': { let l = 0, p = [u.x, u.z]; M.forEach(q => { l += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; const [x, z] = q; at(l / 26, () => { fx.sparks(x, ground(x, z) + 1.1, z, 9); W.add(x, ground(x, z), z, 1.9, FIRE, .3); sfx('swing', x, z, .9); }); }); this.job(l / 26 + .06, () => { this.trail(u, 1, .5, .12, 2); fx.fire(u.x, u.y + .5, u.z, .8); this.rings.put(u.x, u.y + .05, u.z, 1, 2.4, 1, FIRE, 1); }); sfx('whoosh', u.x, u.z, 1); break; }
      case 'lanterns': for (const [x, z] of M) { for (let i = 0; i < 9; i++) { const a = i * 2.4, r = i ? 1.1 + i * .28 : 0; this.drops.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, h: R(9, 12), t: -i * .035, T: .7, n: i }); } sfx('whoosh', x, z, .8); at(.7, () => { const h = ground(x, z); fx.ring(x, h, z); fx.blast(x, h, z); W.add(x, h, z, 5, FIRE, .6); app.shake(.5, x, z); sfx('boom', x, z, 1); }); } break;
      case 'fan': W.add(u.x + Math.sin(u.yaw), y + .6, u.z + Math.cos(u.yaw), 2, FIRE, .3); sfx('whoosh', u.x, u.z, 1); sfx('swing', u.x, u.z, .8); break;
      case 'axethrow': if (M.length > 1) { this.throw(u, M[1]); sfx('whoosh', u.x, u.z, 1); sfx('crack', u.x, u.z, .4); } break;
      case 'clap': W.add(u.x, y, u.z, 6.5, STORM, .6); W.add(u.x, y, u.z, 3.4, 0xe8f7ff, .45); app.shake(.6, u.x, u.z); sfx('thunder', u.x, u.z, 1); sfx('crack', u.x, u.z, 1); M.forEach(([x, z], i) => at(i * .035, () => this.bolt(x, z))); break;
      case 'rage': this.bolt(u.x, u.z); W.add(u.x, y, u.z, 4, STORM, .5); sfx('growl', u.x, u.z, 1); sfx('thunder', u.x, u.z, .6); break;
      case 'volley': sfx('arrow', u.x, u.z, 1); for (let i = 0; i < 9; i++) this.arrows.push({ x: u.x + R(-.5, .5), y: y + 2, z: u.z + R(-.5, .5), v: -34, dx: Math.sin(u.yaw) * R(5, 9), dz: Math.cos(u.yaw) * R(5, 9), up: 1, t: 0 }); break;
      case 'gale': if (M.length > 1) this.gust(M[0], M[1]); sfx('whoosh', u.x, u.z, 1); sfx('arrow', u.x, u.z, .8); break;
      case 'tailwind': W.add(u.x, y, u.z, 12.5, WIND, 1); W.add(u.x, y, u.z, 6, 0xffffff, .5, .8); sfx('whoosh', u.x, u.z, 1); sfx('horn', u.x, u.z, .5); fx.dust(u.x, y, u.z, 20, 5); break;
    }
    if (u.team === 0) app.toast(ABIL[k].name + '!', 1.4);
  }
  trail(u, r, g, b, n = 1) { for (let i = 0; i < n; i++) this.fx.glow.add(u.x + R(-.35, .35), u.y + R(.2, 1.8), u.z + R(-.35, .35), R(-.4, .4), R(0, .8), R(-.4, .4), R(.25, .45), .75, .12, r, g, b, .9, 0, 1.5); }
  /** A bolt out of the sky. */
  bolt(x, z) { const { fx } = this, y = ground(x, z); fx.lightning([[x + R(-1.5, 1.5), y + 15, z + R(-1.5, 1.5)], [x, y + .2, z]]); fx.sparks(x, y + .3, z, 8); fx.waves.add(x, y, z, 1.7, STORM, .35); this.pillar(x, z, .22, STORM, .3, 14); }
  /** A crack that glows in the ground from a to b and cools down. */
  split(x0, z0, x1, z1, w = .42) {
    const l = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / l, dz = (z1 - z0) / l, n = Math.max(6, l * 2 | 0), p = [], c = [], ix = [];
    for (let i = 0; i <= n; i++) { const t = i / n, off = i && i < n ? R(-.32, .32) : 0, h = w * Math.sin(Math.PI * Math.min(1, t * 1.15 + .06)) * R(.6, 1.2), x = x0 + dx * l * t + dz * off, z = z0 + dz * l * t - dx * off; for (const s of [-1, -.42, .42, 1]) { const a = x + dz * h * s, b = z - dx * h * s; p.push(a, ground(a, b) + .07, b); c.push(...(Math.abs(s) < 1 ? [1.5, .62, .16, 1] : [.1, .03, .015, .85])); } if (i) for (let e = 0; e < 3; e++) { const q = i * 4 + e; ix.push(q - 4, q, q - 3, q - 3, q, q + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setIndex(ix); const m = new THREE.Mesh(g, this.crackMat.clone()); m.renderOrder = 2; m.userData.noAO = true; this.scene.add(m);
    this.job(5, k => { m.material.opacity = Math.min(1, (1 - k) * 2); g.setDrawRange(0, Math.ceil(Math.min(1, k * 16) * n) * 18); m.material.color.setScalar((1 - k) ** 1.5 * (.9 + .1 * Math.sin(this.T * 18)) + .06); }, () => { m.removeFromParent(); g.dispose(); m.material.dispose(); });
  }
  crack(x, z, n, r) { const a0 = R(0, TAU); for (let i = 0; i < n; i++) { const a = a0 + i * TAU / n + R(-.2, .2); this.split(x, z, x + Math.sin(a) * r, z + Math.cos(a) * r, .2); } }
  /** The axe flies out, turns round and comes back to his hand, wherever he is by then. */
  throw(u, to) {
    if (!this.axeGeo) this.axeGeo = gearGeo('runeaxe').translate(0, -.75, 0).scale(1.35, 1.35, 1.35); const m = new THREE.Mesh(this.axeGeo, this.axeMat); m.frustumCulled = false; this.scene.add(m); u.awayT = this.app.game.time + 9; this.axes.push({ u, m, x: u.x, z: u.z, tx: to[0], tz: to[1], back: false, t: 0 });
  }
  /** An arrow of wind on its way. */
  gust([x0, z0], [x1, z1]) {
    const { fx } = this, l = Math.hypot(x1 - x0, z1 - z0) || 1, dx = (x1 - x0) / l, dz = (z1 - z0) / l; let was = 0, ring = 0;
    this.job(l / 46, k => { for (const d = k * l; was < d; was += .35) { const x = x0 + dx * was, z = z0 + dz * was, y = ground(x, z) + 1.1, a = was * 1.9, s = Math.cos(a) * .75, h = Math.sin(a) * .75; for (const q of [1, -1]) fx.glow.add(x + dz * s * q, y + h * q, z - dx * s * q, dx * 5 + dz * s * q * 2, h * q * 1.4, dz * 5 - dx * s * q * 2, R(.35, .6), .7, .15, .55, .85, 1, .85, 0, 2); if (Math.random() < .5) fx.soft.add(x, y, z, dx * 6 + R(-1, 1), R(-.3, .8), dz * 6 + R(-1, 1), R(.5, .9), .5, 1.7, .86, .93, .97, .34, 0, 2); if (was >= ring) { ring += 3.2; fx.waves.add(x, y - 1.1, z, 1.9, WIND, .4, .8); } } });
  }
  /** A rain of arrows (a zone of the rules). */
  rain(z) { this.rains.push({ x: z.x, z: z.z, r: z.r, t: 0, life: z.life, acc: 0, snd: 0 }); this.fx.waves.add(z.x, ground(z.x, z.z), z.z, z.r, 0xffc07a, .5, .7); }

  update(dt, g) {
    this.T += dt; const { fx, app } = this, sh = this.shots, L = this.jobs; for (const s of this.sets) s.begin();
    for (let i = 0; i < L.length; i++) { const j = L[i]; if (j.f) j.f(Math.min(1, j.t / j.T)); if (dt && j.t >= j.T) { L.splice(i--, 1); j.end?.(); } else j.t += dt; }
    for (let i = this.axes.length - 1; i >= 0; i--) {
      const a = this.axes[i], tx = a.back ? a.u.x : a.tx, tz = a.back ? a.u.z : a.tz, l = Math.hypot(tx - a.x, tz - a.z), s = Math.min(l, AXE.v * dt); if (l > .01) { a.x += (tx - a.x) / l * s; a.z += (tz - a.z) / l * s; } a.t += dt; const y = ground(a.x, a.z) + 1.25;
      a.m.position.set(a.x, y, a.z); a.m.rotation.set(Math.PI / 2, 0, -a.t * 24, 'XYZ'); if (dt) for (let n = 0; n < 2; n++) fx.glow.add(a.x + R(-.5, .5), y + R(-.15, .15), a.z + R(-.5, .5), R(-.3, .3), R(-.2, .5), R(-.3, .3), R(.2, .4), .7, .1, .4, .78, 1, .9, 0, 1); this.rings.put(a.x, y - .1, a.z, 1.25, .7, 1.25, STORM, .8, a.t * 9);
      if (l - s < .15 && dt) { if (a.back) { a.m.removeFromParent(); this.axes.splice(i, 1); a.u.awayT = 0; if (a.u.alive) app.sfx('knock', a.u.x, a.u.z, .6); } else { a.back = true; fx.sparks(a.x, y, a.z, 8); fx.waves.add(a.x, y - 1.2, a.z, 2, STORM, .35); } } else if (a.t > 4) { a.m.removeFromParent(); this.axes.splice(i, 1); a.u.awayT = 0; }
    }
    for (let i = this.drops.length - 1; i >= 0; i--) { const d = this.drops[i]; d.t += dt; if (d.t >= d.T) { this.drops.splice(i, 1); continue; } const k = Math.max(0, d.t / d.T), y = ground(d.x, d.z) + d.h * (1 - k * k) + .4, s = Math.min(1, .3 + k * 3); this.lamps.put(d.x, y, d.z, s, s, s, 0xffffff, 1, d.t * 3); if (dt) { if (Math.random() < .7) fx.ember(d.x, y + .3, d.z); fx.glow.add(d.x, y, d.z, 0, 0, 0, .07, 2.4, 2.2, .9, .34, .08, .5, 0, 0); } }
    for (let i = this.rains.length - 1; i >= 0; i--) { const z = this.rains[i]; z.t += dt; if (z.t >= z.life) { this.rains.splice(i, 1); continue; } z.acc += dt * 46; if ((z.snd -= dt) < 0) { z.snd = .22; app.sfx('arrow', z.x, z.z, .7); } while (z.acc >= 1) { z.acc--; const a = R(0, TAU), r = z.r * Math.sqrt(Math.random()); this.arrows.push({ x: z.x + Math.cos(a) * r - 3, z: z.z + Math.sin(a) * r, y: ground(z.x, z.z) + 14, v: 30, dx: 6.4, dz: 0, t: 0 }); } }
    for (let i = this.arrows.length - 1; i >= 0; i--) { const a = this.arrows[i]; a.t += dt; const h = ground(a.x, a.z); if (a.stuck || (!a.up && a.y - a.v * dt <= h + .5)) { if (!a.stuck) { a.stuck = 1; a.t = 0; a.y = h + .45; fx.puff(a.x, h + .1, a.z, 1); } if (a.t > .7) { this.arrows.splice(i, 1); continue; } } else { a.y -= a.v * dt; a.x += a.dx * dt; a.z += a.dz * dt; if (a.t > 1.2) { this.arrows.splice(i, 1); continue; } } sh.put(a.x, a.y, a.z, 1, 1, 1, a.stuck ? 0x8a6a44 : 0xffd9a0, a.stuck ? .8 : 1.5, 0, a.dz / 34, -a.dx / 34 * (a.up ? 1 : -1)); }
    if (g) for (const u of g.units) { // shields of light, light feet, a storm in the blood
      const w = u.wardT - g.time, h = u.hasteT - g.time, r = u.rageT - g.time; if (!(w > 0 || h > 0 || r > 0) || !u.alive || u.fowHidden || u.boarded || u.indoors) continue; const s = (u.d.rad || .45) * 1.7 * g.bold, y = u.y + .06, own = u.possessed ? .35 : 1;
      if (w > 0) { const k = Math.min(1, w * 1.5) * own; this.domes.put(u.x, u.y, u.z, s * 1.25, (u.d.horse ? 2.7 : 2.05) * (u.scale || 1) * g.bold, s * 1.25, AMBER, .5 * k + .07 * Math.sin(this.T * 5 + u.id)); this.rings.put(u.x, y, u.z, s * 1.25, .5, s * 1.25, AMBER, .9 * k); }
      if (h > 0) { const k = Math.min(1, h * 1.5); this.rings.put(u.x, y, u.z, s * 1.05, 1, s * 1.05, WIND, .6 * k); if (dt && u.speedNow > 1 && Math.random() < .25) fx.glow.add(u.x + R(-.4, .4), y + R(.1, 1.3), u.z + R(-.4, .4), -Math.sin(u.yaw) * 2, .1, -Math.cos(u.yaw) * 2, .35, .3, .08, .6, .88, 1, .8, 0, 1); }
      if (r > 0) { const k = Math.min(1, r * 1.5) * own; this.rings.put(u.x, y, u.z, s * 1.4, 2, s * 1.4, STORM, k); if (dt && Math.random() < dt * 5) { const a = R(0, TAU); fx.lightning([[u.x + Math.cos(a) * .9, u.y + R(1.4, 2.4), u.z + Math.sin(a) * .9], [u.x - Math.cos(a) * .6, u.y + R(.2, .9), u.z - Math.sin(a) * .6]], true); } if (dt) this.trail(u, .4, .75, 1, Math.random() < .4 ? 1 : 0); }
    }
    for (const s of this.sets) s.end();
  }
}
