// A building goes down: its model sinks and leans while dust rolls out over the whole footprint and blocks and beams tumble out of it.
// A heap of rubble stays on a dark patch of ground for a while and then sinks away. All of it is only for the eye: the ground is free at once.
import * as THREE from 'three';
import { bake, jitter, M, P } from './geo.js';
import { WL, SIZE } from './world.js';
import { bldAt } from './game.js';

const R = (a, b) => a + Math.random() * (b - a);
const KINDS = { rock: [0x6d675d, 320], beam: [0x4a3018, 260], slab: [0x54402c, 140], plate: [0x50545a, 150], hull: [0x143f4a, 110] }; // colour and how many can lie about on the whole map
const LIE = 45, SINK = 4; // seconds the rubble stays, and how long it takes to go
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class Ruins {
  constructor(scene, fx, shadows = true) { this.scene = scene; this.fx = fx; this.shadows = shadows; this.falls = []; this.heaps = []; this.sets = null; }
  /** The pieces of all heaps together are three instanced meshes. */
  build() {
    const geo = { rock: jitter(new THREE.DodecahedronGeometry(.5, 0), .22, 3), beam: P.box, slab: P.box, plate: P.box, hull: P.box }; this.sets = {};
    for (const [k, [hex, cap]] of Object.entries(KINDS)) { const m = new THREE.InstancedMesh(bake(geo[k], hex), M.stoneI, cap); m.count = 0; m.frustumCulled = false; m.castShadow = this.shadows; m.receiveShadow = true; this.scene.add(m); this.sets[k] = { m, list: [], dirty: false }; }
  }
  /** Building b has just been destroyed; its model is out of the scene already (town.js draws the standing ones; `userData.falls` tells it to keep its hands off this one). burning = it was knocked down, not pulled down by its owner; look = Game.look(). */
  fall(b, burning, look = {}) {
    const o = b.mesh; if (!o || o.visible === false) return; // (never seen by the player)
    const S = b.size, d = b.d, fx = this.fx, wet = fx.hAt(b.x, b.z) < WL;
    if (d.walk) { o.userData.falls = true; this.scene.add(o); this.falls.push({ b, o, q: o.quaternion.clone(), y: o.position.y, h: .6, t: 0, T: .7, lean: 0, ax: new THREE.Vector3(1, 0, 0), puff: 0 }); fx.dust(b.x, b.y, b.z, 8, S * .5, [.46, .38, .26]); return; } // a field: the crop goes down, that is all
    o.updateMatrixWorld(true); const box = new THREE.Box3().setFromObject(o.isMesh ? o : o.children[0] || o), H = Math.min(14, Math.max(.8, box.max.y - o.position.y)) || 3, a = R(0, 6.28), quick = d.wall || !b.built;
    for (const m of [o, b.scaffold]) if (m) { m.userData.falls = true; this.scene.add(m); this.falls.push({ b, o: m, q: m.quaternion.clone(), y: m.position.y, h: H * 1.03, t: 0, T: quick ? .5 : .75 + S * .07, lean: Math.min(.32, .07 + H / S * .045) * R(.7, 1.2), ax: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), puff: 0, dust: m === o, burning: m === o && burning && !quick }); }
    // the pieces start somewhere inside the building and tumble down onto the heap, highest in the middle
    if (!this.sets) this.build();
    const T = quick ? .35 : .55 + S * .05, stony = !d.fence && !d.dock && b.type !== 'outpost' && (!d.wall || look.stone || look.castle || d.wtower), n = d.wall || S === 1 ? 4 : Math.round(b.built ? 10 + S * S * .7 + H * 1.5 : 3 + S), rad = S * .5 + Math.min(1.5, H * .11) * (quick ? .3 : 1), up = quick ? .1 : .2 + S * .06, heap = { x: b.x, z: b.z, r: S / 2, t: 0, look: 1, ids: [] };
    for (let i = 0; i < n; i++) {
      const u = Math.random(), r = rad * Math.pow(u, .8), w = R(0, 6.28), x = b.x + Math.cos(w) * r, z = b.z + Math.sin(w) * r, kind = d.sky ? (Math.random() < .4 ? 'hull' : 'plate') : !stony || u > .55 && Math.random() < .5 ? 'beam' : Math.random() < .3 && S > 2 ? 'slab' : 'rock';
      const g = fx.hAt(x, z); if (g < WL - .3 && kind !== 'beam') continue; // (it went under)
      const big = kind === 'rock' ? (.32 + .5 * Math.random() ** 2) * (d.wall ? .85 : 1.1 + S * .05) : 1, sc = kind === 'rock' ? [big, big * R(.6, .9), big * R(.7, 1.1)] : kind === 'beam' ? [R(.9, 1.5) * (1 + S * .06), R(.11, .17), R(.13, .2)] : d.sky ? [R(.7, 1.7), R(.08, .2), R(.4, 1)] : [R(.5, 1.1), .08, R(.25, .6)], lie = kind === 'rock' ? 9 : d.sky ? .9 : .2 + (1 - r / rad) * .4;
      const y1 = Math.max(g, WL) + (1 - r / rad) * up + sc[1] * .35, r0 = r * R(.3, .8);
      this.piece(kind, { heap, x0: b.x + Math.cos(w) * r0, y0: b.y + H * R(.25, .75), z0: b.z + Math.sin(w) * r0, x, y: y1, z, sc, rx: R(-lie, lie), ry: R(0, 6.28), rz: R(-lie, lie), spin: R(-4, 4), wait: R(0, T * .6), T: R(.45, .7), t: 0, down: g < WL ? R(5, 9) : 0 });
    }
    if (S > 1 && !wet && !quick) heap.mark = fx.patch(b.x, b.z, S * .66, 0x241d15, 0);
    this.heaps.push(heap); while (this.heaps.length > 24) this.drop(0);
    if (wet) for (let i = 0; i < 4; i++) fx.splash(b.x + R(-.5, .5) * S, WL, b.z + R(-.5, .5) * S, 12);
    this.roll(b, quick ? 5 : 8 + S * 2, S * .5, quick ? .5 : 1);
    if (d.sky && b.built) for (let i = 0; i < (S > 3 ? 3 : 1); i++) { const x = b.x + R(-.25, .25) * S, y = b.y + H * R(.2, .6), z = b.z + R(-.25, .25) * S; fx.blast(x, y, z); fx.sparks(x, y, z, 10); } // (a reactor goes up with a bang)
  }
  piece(kind, p) { const s = this.sets[kind]; if (s.list.length >= KINDS[kind][1]) s.list.shift(); s.list.push(p); s.dirty = true; }
  /** Dust rolling outward from the edge of the footprint, n puffs. */
  roll(b, n, r, k = 1) {
    const c = this.fx.soft;
    for (let i = 0; i < n; i++) { const a = (i + Math.random()) / n * 6.283, v = R(.8, 2.2) * k, g = R(.42, .54), x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r;
      c.add(x, Math.max(this.fx.hAt(x, z), WL) + R(.2, .7), z, Math.cos(a) * v, R(.15, .7), Math.sin(a) * v, R(1.6, 3), (1.2 + b.size * .16) * k, (2.8 + b.size * .4) * k, g, g * .92, g * .8, .5, -.05, 1.1, R(0, 6.28)); }
  }
  update(dt) {
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i], b = f.b; f.t += dt; const k = Math.min(1, f.t / f.T), o = f.o;
      if (k >= 1) { o.removeFromParent(); if (o === b.mesh) b.raise?.drop(); this.falls.splice(i, 1); if (f.dust && !b.d.wall) { this.roll(b, 8 + b.size * 2, b.size * .3, .9); for (let n = 0; n < b.size; n++) this.fx.soft.add(b.x + R(-.35, .35) * b.size, b.y + .5, b.z + R(-.35, .35) * b.size, R(-.3, .3), R(.7, 1.5), R(-.3, .3), R(2, 3.4), 1.4 + b.size * .16, 3 + b.size * .4, .5, .46, .4, .5, 0, .6, R(0, 6.28)); if (f.burning) for (let n = 0; n < 5; n++) this.fx.smoke(b.x + R(-.3, .3) * b.size, b.y + .4, b.z + R(-.3, .3) * b.size, .2, 1.3); } continue; }
      const e = k * k, shake = f.lean ? (1 - k) * .05 : 0; // slowly at first, then all at once
      o.position.set(b.x + R(-shake, shake), f.y - f.h * e, b.z + R(-shake, shake)); if (f.lean) o.quaternion.copy(_q.setFromAxisAngle(f.ax, f.lean * k * k)).multiply(f.q);
      if (f.dust) for (f.puff += dt * (b.d.wall ? 14 : 16 + b.size * 5); f.puff > 1; f.puff--) { // dust bursts from the walls wherever they are breaking
        const a = R(0, 6.28), r = b.size * R(.25, .55), g = R(.4, .52); this.fx.soft.add(b.x + Math.cos(a) * r, b.y + R(.2, f.h * (1 - e) * .7 + .5), b.z + Math.sin(a) * r, Math.cos(a) * R(.3, 1.4), R(-.2, .7), Math.sin(a) * R(.3, 1.4), R(1.1, 2.2), .9, 2 + b.size * .28, g, g * .92, g * .8, .5, 0, 1, a);
        if (f.burning && Math.random() < .5) this.fx.ember(b.x + Math.cos(a) * r, b.y + R(.5, 2), b.z + Math.sin(a) * r);
      }
    }
    for (let i = this.heaps.length - 1; i >= 0; i--) {
      const h = this.heaps[i]; h.t += dt;
      if ((h.look -= dt) < 0) { h.look = .5; if (h.t < LIE - 1 && this.taken(h)) h.t = LIE - 1; } // somebody builds here: the ground is cleared
      if (h.t > LIE) { this.drop(i); continue; }
      if (h.mark) h.mark.material.opacity = .62 * Math.min(1, h.t / 1.2, (LIE - h.t) / SINK);
      if (h.r > .5 && h.t > 1 && h.t < 12 && Math.random() < dt * 1.6 * (1 - h.t / 12)) this.fx.smoke(h.x + R(-.6, .6) * h.r, this.fx.hAt(h.x, h.z) + .4, h.z + R(-.6, .6) * h.r, .42, .55 + h.r * .12); // it goes on smoking for a little
    }
    if (this.sets) for (const k in this.sets) this.lay(this.sets[k], dt);
  }
  lay(s, dt) {
    const L = s.list; if (!L.length && !s.dirty) return; let n = 0, moving = s.dirty; s.dirty = false;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], left = LIE - p.heap.t, low = left < SINK || (p.down && p.heap.t > p.down); if (p.heap.gone || (p.down && p.heap.t > p.down + 3)) { moving = true; continue; }
      if (p.t < p.wait + p.T || low) moving = true; p.t += dt; L[n++] = p;
    }
    if (L.length !== n) L.length = n; if (!moving) return;
    for (let i = 0; i < n; i++) {
      const p = L[i], k = Math.min(1, Math.max(0, (p.t - p.wait) / p.T)), left = LIE - p.heap.t; let y = k ? p.y0 + (p.y - p.y0) * k * k : -60; // (still inside the walls: kept out of sight, below the ground)
      if (left < SINK) y -= (1 - left / SINK) * .9; if (p.down && p.heap.t > p.down) y -= (p.heap.t - p.down) * .35;
      _p.set(p.x0 + (p.x - p.x0) * k, y, p.z0 + (p.z - p.z0) * k); const t = (1 - k) * p.spin;
      s.m.setMatrixAt(i, _m.compose(_p, _q.setFromEuler(_e.set(p.rx + t, p.ry, p.rz + t * .6)), _s.set(p.sc[0], p.sc[1], p.sc[2])));
    }
    s.m.count = n; s.m.instanceMatrix.needsUpdate = true;
  }
  taken(h) { const r = h.r * .6; for (let i = 0; i < 5; i++) { const x = h.x + (i ? (i & 1 ? r : -r) : 0) | 0, z = h.z + (i ? (i & 2 ? r : -r) : 0) | 0; if (bldAt[z * SIZE + x]) return true; } return false; }
  drop(i) { const h = this.heaps[i]; h.gone = true; if (h.mark) { h.mark.removeFromParent(); h.mark.geometry.dispose(); h.mark.material.dispose(); } this.heaps.splice(i, 1); }
  clear() { for (const f of this.falls) f.o.removeFromParent(); this.falls = []; while (this.heaps.length) this.drop(0); if (this.sets) for (const s of Object.values(this.sets)) { s.m.removeFromParent(); s.m.geometry.dispose(); s.m.dispose(); } this.sets = null; }
}
