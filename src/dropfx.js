// Everything about the Skyborn that moves and shines but is not a soldier (Skyfall mode): the light that marks where a building will land, its
// fall out of the clouds on four jets, the pieces that turn (a Sentry Gun's head, the ring of a Reactor), the robots' cutting beams, the dust
// under what hovers, and the Captain's Stasis Field and Orbital Strike. The rules behind it are in skyborn.js.
import * as THREE from 'three';
import { airFrom, dropAt, STRIKE_R } from './skyborn.js';
import { glows, movesOf, twinOf } from './skylooks.js';
import { RING_COL } from './models.js';
import { heightAt, WL } from './world.js';
import { sees } from './scenery.js';
import { clamp } from './util.js';

const TAU = Math.PI * 2, R = (a, b) => a + Math.random() * (b - a), ground = (x, z) => Math.max(heightAt(x, z), WL);
/** A shaft of light 1 m wide and 1 m high that fades toward the top (k: how bright at the foot). */
function shaft(top = 0, k = 1) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, .5, 0), p = g.attributes.position, c = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) c.set([1, 1, 1, p.getY(i) > .5 ? top : k], i * 4); g.setAttribute('color', new THREE.BufferAttribute(c, 4)); return g;
}
const light = (color, o = {}) => new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, ...o });
const RING = new THREE.RingGeometry(.93, 1, 48).rotateX(-Math.PI / 2), DISC = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), BEAMS = 48;

export class DropFX {
  constructor(app, g, scene, Q) {
    Object.assign(this, { app, g, scene, shadows: Q.shadow > 0, falls: new Map(), show: [], sets: new Map(), t: 0, dustT: 0, sparkT: 0, o: new THREE.Object3D(), v: new THREE.Vector3(), w: new THREE.Vector3() });
    this.geo = { shaft: shaft(), pillar: shaft(1, 1) };
    this.beam = new THREE.InstancedMesh(new THREE.CylinderGeometry(.035, .035, 1, 6, 1, true).translate(0, .5, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(.6, 2.1, 2.5) }), BEAMS);
    this.beam.count = 0; this.beam.frustumCulled = false; this.beam.userData.noAO = true; scene.add(this.beam);
    g.onDropVisual = b => this.look(b); g.onStrike = (s, hit) => this.strike(s, hit);
    g.onDrop = b => { if (!this.hidden(b)) app.sfx('drop', b.x, b.z, 1); };
  }
  /** One of each thing it draws, for warm.js. */
  list() {
    const l = [new THREE.Mesh(RING, light(0xffffff)), new THREE.Mesh(this.geo.shaft, light(0xffffff, { vertexColors: true })), new THREE.InstancedMesh(this.beam.geometry, this.beam.material, 1)];
    for (const kind of ['hall', 'reactor', 'sentry']) for (const p of movesOf(kind)) l.push(new THREE.InstancedMesh(p.geo, p.mat, 1)); return l;
  }
  hidden(b) { return b.team !== 0 && (b.fowHidden || this.app.feel.unseen(b.x, b.z)); }
  /** A site has been marked, or a building stands (also after loading a game). */
  look(b) {
    let e = this.falls.get(b);
    if (b.built) { b.mesh.visible = b.team === 0 || !b.fowHidden; if (e) { this.end(b, e); this.touchdown(b); } return; }
    b.mesh.visible = false; if (e || !b.alive) return;
    const col = RING_COL[b.team], S = b.size / 2 + .3, grp = new THREE.Group(); grp.position.set(b.x, b.y + .12, b.z);
    const ring = new THREE.Mesh(RING, light(col, { opacity: .95 })), pulse = new THREE.Mesh(RING, light(col)), disc = new THREE.Mesh(DISC, light(col, { opacity: .16 })), beam = new THREE.Mesh(this.geo.shaft, light(col, { vertexColors: true, opacity: .55 }));
    ring.scale.setScalar(S); disc.scale.setScalar(S); beam.scale.set(.09, 70, .09); const haze = new THREE.Mesh(this.geo.shaft, light(col, { vertexColors: true, opacity: .1 })); haze.scale.set(.34, 34, .34); grp.add(ring, pulse, disc, beam, haze); for (const m of grp.children) { m.renderOrder = 4; m.userData.noAO = true; m.frustumCulled = false; }
    this.scene.add(grp); this.falls.set(b, e = { grp, ring, pulse, disc, beam, S, ship: null, dust: 0 });
  }
  end(b, e) { e.grp.removeFromParent(); for (const m of e.grp.children) m.material.dispose(); e.ship?.removeFromParent(); this.falls.delete(b); }
  /** The ship itself, on its way down: a copy that shares the shapes of the building that will stand there. */
  ship(b) {
    const s = new THREE.Group(); s.position.copy(b.mesh.position); s.rotation.copy(b.mesh.rotation); const c = b.mesh.clone(); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.visible = true; s.add(c);
    c.traverse(o => { if (o.isMesh) { delete o.userData.solid; o.castShadow = this.shadows && !glows(o.material); o.frustumCulled = false; } }); this.scene.add(s); return s;
  }
  touchdown(b) {
    if (this.hidden(b)) return; const { app } = this, fx = app.fx, S = b.size, y = b.y;
    for (let k = 0; k < 2; k++) { const n = 14 + S * 5; for (let i = 0; i < n; i++) { const a = i / n * TAU + R(0, .2), v = R(3.5, 6.5) * (1 + S * .09) * (k ? .5 : 1); fx.soft.add(b.x + Math.cos(a) * S * .5, y + .3, b.z + Math.sin(a) * S * .5, Math.cos(a) * v, R(.3, 1.6), Math.sin(a) * v, R(1.4, 2.8), .8 + S * .08, 2.6 + S * .3, .58, .51, .41, .55, -.05, 1.7, R(0, 6.28)); } }
    fx.sparks(b.x, y + .5, b.z, 6 + S * 2); app.sfx('touchdown', b.x, b.z, Math.min(1, .5 + S * .08)); app.shake(.16 + S * .055, b.x, b.z);
    if (fx.hAt) { const Z = fx.zones || (fx.zones = []); while (Z.length > 24) fx.dropZone(Z.shift()); const r = S * .62 + .8; Z.push({ kind: 'scorch', x: b.x, z: b.z, y, r, t: 0, burn: 0, life: 45, op: .6, mesh: fx.patch(b.x, b.z, r, 0x15110c, .6) }); }
  }
  strike(s, hit) {
    const { app } = this, fx = app.fx; if (s.team !== 0 && app.feel.unseen(s.x, s.z)) return; const y = ground(s.x, s.z);
    if (!hit) { // where it will strike: two rings that close in
      const grp = new THREE.Group(), col = RING_COL[s.team]; grp.position.set(s.x, y + .15, s.z); for (const o of [.95, .7]) { const m = new THREE.Mesh(RING, light(col, { opacity: o, depthTest: false })); m.renderOrder = 6; grp.add(m); } const l = new THREE.Mesh(this.geo.shaft, light(col, { vertexColors: true, opacity: .8 })); l.scale.set(.06, 70, .06); grp.add(l); this.scene.add(grp);
      this.show.push({ grp, t: 0, T: Math.max(.2, s.at - this.g.time), step: (e, k) => { grp.children[0].scale.setScalar(STRIKE_R); grp.children[1].scale.setScalar(STRIKE_R * (1 - k) + .3); grp.rotation.y = k * 3; l.scale.x = l.scale.z = .06 + k * .16; } }); app.sfx('charge', s.x, s.z, .9); return;
    }
    const grp = new THREE.Group(); grp.position.set(s.x, y, s.z); const core = new THREE.Mesh(this.geo.pillar, light(new THREE.Color(1.6, 2.4, 2.8))), halo = new THREE.Mesh(this.geo.pillar, light(new THREE.Color(.25, 1, 1.5), { opacity: .5 })); for (const m of [core, halo]) { m.renderOrder = 6; m.frustumCulled = false; m.userData.noAO = true; grp.add(m); } this.scene.add(grp);
    this.show.push({ grp, t: 0, T: .75, step: (e, k) => { const w = (k < .12 ? k / .12 : 1 - (k - .12) / .88) ** .7; core.scale.set(1.2 * w + .02, 110, 1.2 * w + .02); halo.scale.set(3.1 * w + .05, 110, 3.1 * w + .05); halo.material.opacity = .5 * w; } });
    fx.surge(s.x, y + .8, s.z, y); fx.ring(s.x, y, s.z); for (let i = 0; i < 26; i++) { const a = R(0, TAU), v = R(2, 9); fx.glow.add(s.x, y + .5, s.z, Math.cos(a) * v, R(3, 13), Math.sin(a) * v, R(.6, 1.3), .26, .06, .7, 1.1, 1.3, 1, 11, .4); }
    fx.dust(s.x, y, s.z, 26, 4.5); app.sfx('strike', s.x, s.z, 1); app.shake(.8, s.x, s.z);
  }
  /** Time stands still in a dome round the Captain (skyborn.js: 5.5 m, 3.5 seconds). */
  stasis(x, z) {
    const y = ground(x, z), geo = this.geo.dome || (this.geo.dome = new THREE.SphereGeometry(1, 32, 12, 0, TAU, 0, Math.PI / 2)), dome = new THREE.Mesh(geo, light(0x2fc8e8, { opacity: .13 })), edge = new THREE.Mesh(RING, light(0x8df4ff)), grp = new THREE.Group(); grp.position.set(x, y + .1, z); grp.add(dome, edge); for (const m of grp.children) { m.renderOrder = 5; m.userData.noAO = true; } this.scene.add(grp);
    this.show.push({ grp, t: 0, T: 3.6, step: (e, k, dt) => { const s = 5.5 * Math.min(1, 1 - (1 - Math.min(1, e.t / .28)) ** 3), o = Math.min(1, (e.T - e.t) / .5); grp.scale.set(s, s * .8, s); dome.material.opacity = (.12 + .03 * Math.sin(e.t * 9)) * o; edge.material.opacity = .9 * o; if (Math.random() < dt * 26) { const a = R(0, TAU), r = 5.3 * Math.sqrt(Math.random()); this.app.fx.glow.add(x + Math.cos(a) * r, y + R(.2, 2.6), z + Math.sin(a) * r, 0, .12, 0, R(.6, 1.1), .16, .05, .4, .95, 1.1, .9, 0, 0); } } });
  }
  /** Four jets under a ship: bright at the nozzle, long while it is still falling fast. */
  jets(b, e, h, k, dt) {
    const fx = this.app.fx, S = b.size, y = b.y + h, n = Math.min(3, (e.jet = (e.jet || 0) + dt * 60) | 0); e.jet -= n; if (e.jet > 3) e.jet = 0; const long = .85 + h * .035;
    for (let q = 0; q < n; q++) for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const x = b.x + sx * S * .3 + R(-.1, .1), z = b.z + sz * S * .3 + R(-.1, .1), w = .35 + S * .11;
      fx.glow.add(x, y + .5, z, R(-.4, .4), -R(9, 15) * long, R(-.4, .4), R(.12, .26) * (h > 3 ? 1 : .5), w * 1.5, w * .8, .45, .95, 1.3, 1, 0, 0); if (q === 0) fx.glow.add(x, y + .35, z, 0, -R(5, 9) * long, 0, .1, w * .9, w * .3, 1.1, 1.25, 1.3, 1, 0, 0);
      if (h > 4 && Math.random() < .35) fx.soft.add(x, y + 1, z, R(-.5, .5), R(-3, 0), R(-.5, .5), R(1, 2), w * 1.2, w * 4, .72, .74, .76, .32, 0, .8, R(0, 6.28));
    }
    if (h < 16 && (e.dust += dt) > .05) { e.dust = 0; const m = 5 + S; for (let i = 0; i < m; i++) { const a = R(0, TAU), v = R(4, 7) * (1 - h / 18); fx.soft.add(b.x + Math.cos(a) * S * .35, b.y + .25, b.z + Math.sin(a) * S * .35, Math.cos(a) * v, R(.2, .9), Math.sin(a) * v, R(.9, 1.8), .6, 2.2 + S * .15, .58, .51, .41, .4 * (1 - h / 18), -.05, 1.4, R(0, 6.28)); } }
    if (h > 30 && Math.random() < dt * 40) fx.glow.add(b.x + R(-.4, .4) * S, y + R(.2, .8) * S, b.z + R(-.4, .4) * S, 0, R(4, 12), 0, R(.3, .6), S * .28, .2, 1.1, .55, .2, .55, 0, 0); // glowing from the air it tore through
  }
  update(dt) {
    const { g, app } = this; this.t += dt;
    for (const [b, e] of [...this.falls]) {
      if (!b.alive && this.t < .5) { this.end(b, e); continue; } // (a saved game has just been opened: the ship of its beginning is gone)
      if (!b.alive) { const { h, on } = dropAt(b), y = b.y + (on ? h : 0) + 1; if (!this.hidden(b)) { app.fx.sparks(b.x, y, b.z, 12); if (on) { app.fx.blast(b.x, y, b.z); app.sfx('boom', b.x, b.z, 1); } } this.end(b, e); continue; }
      const seen = !this.hidden(b), a = airFrom(b), { h, k, on } = dropAt(b), q = this.t % 1.1 / 1.1; b.mesh.visible = false; e.grp.visible = seen;
      e.pulse.scale.setScalar(e.S * (.15 + .85 * q)); e.pulse.material.opacity = .7 * (1 - q); e.beam.material.opacity = on ? .55 * (1 - k) : .4 + .15 * Math.sin(this.t * 5); e.ring.material.opacity = on ? 1 - k * .5 : .85; e.disc.material.opacity = .1 + .14 * clamp(b.progress / a, 0, 1);
      if (on) { if (!e.ship) e.ship = this.ship(b); e.ship.visible = seen; e.ship.position.y = b.y + .05 + h; e.ship.rotation.z = Math.sin(this.t * 2.3) * .012 * Math.min(1, h / 5); e.ship.rotation.x = Math.sin(this.t * 1.7 + 1) * .012 * Math.min(1, h / 5); if (seen && dt) this.jets(b, e, h, k, dt); }
    }
    for (let i = this.show.length - 1; i >= 0; i--) { const e = this.show[i]; e.t += dt; if (e.t >= e.T) { this.over(e); this.show.splice(i, 1); } else e.step(e, e.t / e.T, dt); }
    this.turn(dt); this.work(dt);
  }
  over(e) { e.grp.removeFromParent(); for (const m of e.grp.children) m.material.dispose(); }
  /** The turning pieces of all buildings the camera sees, one draw for each kind of piece. */
  turn(dt) {
    const { o } = this; for (const s of this.sets.values()) s.n = 0;
    for (const b of this.g.blds) {
      if (!b.alive || !b.d.sky) continue; const M = movesOf(b.type); if (!M.length) continue; const e = this.falls.get(b), up = b.built ? 0 : e?.ship?.visible ? e.ship.position.y - b.y - .05 : -1; if (up < 0 || (b.built && (!b.mesh.visible || !sees(b.x, b.y + b.size * .5, b.z, b.size)))) continue;
      const turn = b.mesh.rotation.y, c = Math.cos(turn), s = Math.sin(turn);
      M.forEach((p, i) => {
        const mat = twinOf(p.mat, b.team), key = mat === p.mat ? p.geo : p; let set = this.sets.get(key); if (!set) { const m = new THREE.InstancedMesh(p.geo, mat, 24); m.count = 0; m.frustumCulled = false; m.castShadow = this.shadows && !glows(mat); m.receiveShadow = true; this.scene.add(m); this.sets.set(key, set = { m, n: 0 }); } if (set.n >= 24) return;
        o.rotation.set(0, turn, 0); if (p.name.startsWith('Head')) o.rotation.y = this.aim(b, dt); else if (p.name.startsWith('Spin')) o.rotation.y = turn + this.t * .9 + b.id; else if (p.name.startsWith('Fan')) o.rotation.y = this.t * 7 + b.id; else if (p.name.startsWith('Scan')) o.rotation.y = turn + Math.sin(this.t * .5 + b.id) * 1.3; else if (p.name.startsWith('Bob')) o.rotation.y = turn - this.t * .5;
        o.position.set(b.x + p.at.x * c + p.at.z * s, b.y + .05 + up + p.at.y + (p.name.startsWith('Bob') ? Math.sin(this.t * 1.6 + b.id) * .12 : 0), b.z - p.at.x * s + p.at.z * c); o.scale.setScalar(1); o.updateMatrix(); set.m.setMatrixAt(set.n++, o.matrix);
      });
    }
    for (const { m, n } of this.sets.values()) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
  }
  /** Where a Sentry Gun looks: at whoever it shot at last, else slowly round. */
  aim(b, dt) {
    if (b.aimF !== this.t) { b.aimF = this.t; const T = this.g.time, hot = b.aimAt && T - b.aimT < 3, want = hot ? Math.atan2(b.aimAt.x - b.x, b.aimAt.z - b.z) : b.mesh.rotation.y + Math.sin(this.t * .35 + b.id) * 1.2; b.head ??= want; const d = ((want - b.head + Math.PI) % TAU + TAU) % TAU - Math.PI; b.head += d * Math.min(1, dt * (hot ? 14 : 2)); }
    return b.head;
  }
  /** Robots at work: a beam from the cutter to the rock, and sparks where it bites. Dust under everything that hovers low and fast. */
  work(dt) {
    const { g, o, v, w } = this, fx = this.app.fx, zoom = this.app.mode === 'pov' ? 20 : this.app.rts.dist, sp = (this.sparkT += dt) > .07, du = (this.dustT += dt) > .08; if (sp) this.sparkT = 0; if (du) this.dustT = 0; let n = 0;
    for (const u of g.units) {
      if (!u.alive || !u.d.sky || !u.d.hover || u.boarded || u.fowHidden || !sees(u.x, u.y + 1, u.z, 3)) continue;
      if (du && zoom < 60 && u.speedNow > 3 && u.d.cls !== 'civ' && u.y > WL) { const bx = u.x - Math.sin(u.yaw) * u.d.rad, bz = u.z - Math.cos(u.yaw) * u.d.rad; fx.soft.add(bx + R(-.3, .3), u.y + .15, bz + R(-.3, .3), R(-.6, .6), R(.3, .8), R(-.6, .6), R(.7, 1.4), .4, 1.7, .58, .51, .41, .3, 0, 1.2, R(0, 6.28)); }
      const k = u.task, t = u.type === 'peasant' && u.speedNow < .2 && n < BEAMS && (k.type === 'gather' && u.work ? k.res : k.type === 'repair' && g.edgeDist(u, k.b) < 2.4 ? k.b : null); if (!t || !t.alive) continue;
      const c = Math.cos(u.yaw), s = Math.sin(u.yaw), rep = t.kind === 'bld', wob = Math.sin(this.t * 9 + u.id) * .22; v.set(u.x + s * .93 - c * .5, u.y + u.d.hover + .27, u.z + c * .93 + s * .5);
      if (rep) { const d = Math.hypot(t.x - u.x, t.z - u.z) || 1, e = Math.max(.6, d - t.size * .42); w.set(u.x + (t.x - u.x) / d * e + wob * c, t.y + 1.2 + wob, u.z + (t.z - u.z) / d * e - wob * s); } else { const d = Math.hypot(t.x - u.x, t.z - u.z) || 1, e = Math.max(.4, d - (t.r || .8) * .55); w.set(u.x + (t.x - u.x) / d * e + wob * c, ground(t.x, t.z) + .55 + Math.sin(this.t * 5 + u.id * 2) * .2, u.z + (t.z - u.z) / d * e - wob * s); }
      o.position.copy(v); o.lookAt(w); o.scale.set(R(.7, 1.3), R(.7, 1.3), v.distanceTo(w)); o.updateMatrix(); this.beam.setMatrixAt(n++, o.matrix);
      if (sp && zoom < 70) { fx.glow.add(w.x, w.y, w.z, 0, 0, 0, .1, .7, .3, .5, 1, 1.2, .8, 0, 0); if (Math.random() < .5) fx.glow.add(w.x, w.y, w.z, R(-1.5, 1.5), R(.8, 2.8), R(-1.5, 1.5), R(.25, .5), .11, .03, 1.2, .8, .4, 1, 9, .5); }
    }
    this.beam.count = n; this.beam.visible = n > 0; if (n) this.beam.instanceMatrix.needsUpdate = true;
  }
  /** A burst from a rifle: thin bolts one after the other (the first one is the shot that counts, drawn by game.js). */
  burst(src, f, t) {
    const { app } = this, fx = app.fx, n = src.d.rifle || 2, own = app.mode === 'pov' && src.possessed, y1 = t.kind === 'bld' ? t.y + 1.6 : (t.y ?? f.y) + 1 + (t.air || 0) + (t.d?.hover || 0), L = Math.hypot(t.x - f.x, y1 - f.y, t.z - f.z) || 1; app.sfx('rifle', f.x, f.z, own ? 1 : .7);
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (this.gone || app.paused) return; const dx = (t.x - f.x) / L, dy = (y1 - f.y) / L, dz = (t.z - f.z) / L, w = R(-.02, .02), v = 62; fx.glow.add(f.x + dx * .15, f.y + dy * .15, f.z + dz * .15, 0, 0, 0, .07, R(.6, .85), .25, .5, 1, 1.2, 1, 0, 0);
      if (i) for (let k = 0; k < 5; k++) fx.glow.add(f.x + dx * k * .22, f.y + dy * k * .22, f.z + dz * k * .22, (dx + w) * v, dy * v, (dz - w) * v, L / v, .2 - k * .02, .14, .4, 1.05, 1.3, 1, 0, 0);
    }, i * 75);
  }
  /** Two jets of fire at close range. */
  flame(src, f, t) {
    const { app } = this, fx = app.fx, y1 = t.kind === 'bld' ? t.y + 1.3 : (t.y ?? f.y) + .8, dx = t.x - f.x, dy = y1 - f.y, dz = t.z - f.z, d = Math.hypot(dx, dy, dz) || 1, px = -dz / d, pz = dx / d, sp = 13; app.sfx('jet', f.x, f.z, .8);
    const jet = n => { if (this.gone || app.paused) return; for (let i = 0; i < n; i++) { const s = i % 2 ? .36 : -.36, q = R(0, Math.min(.5, .09 * sp / d)), k = R(.9, 1.1), w = R(.6, 1), x = f.x + px * s + dx * q, y = f.y + dy * q, z = f.z + pz * s + dz * q, vx = dx / d * sp * k + R(-.6, .6), vy = dy / d * sp * k + R(-.2, .8), vz = dz / d * sp * k + R(-.6, .6), l = Math.max(.14, (d + .8) / sp) * R(.8, 1.05);
      fx.soft.add(x, y, z, vx, vy, vz, l, .3 * w, 1.05 * w, 1, R(.34, .5), .06, .8, -.4, 0, R(0, 6.28)); fx.glow.add(x, y, z, vx, vy, vz, l * .8, .24 * w, .7 * w, 1.2, R(.5, .8), R(.1, .25), .9, 0, 0); } };
    jet(16); for (const ms of [80, 160, 240, 320, 400]) setTimeout(() => jet(14), ms); if (Math.random() < .5) fx.fire(t.x + R(-.5, .5), (t.y ?? y1 - .8) + .1, t.z + R(-.5, .5), .8); if (Math.random() < .3) fx.smoke(t.x, y1 + .4, t.z, .2, .7);
  }
  /** The white tail of a rocket, and its burst. */
  wake(p, was) {
    const fx = this.app.fx, dx = p.x - was.x, dy = p.y - was.y, dz = p.z - was.z, l = Math.hypot(dx, dy, dz), n = Math.min(8, Math.ceil(l / .3)); fx.glow.add(p.x, p.y, p.z, 0, 0, 0, .06, .9, .4, 1.3, .7, .3, 1, 0, 0);
    for (let i = 0; i < n; i++) { const k = i / n; fx.soft.add(was.x + dx * k, was.y + dy * k, was.z + dz * k, R(-.2, .2), R(-.1, .3), R(-.2, .2), R(.5, 1), .22, .8, .86, .87, .88, .5, 0, .6, R(0, 6.28)); }
  }
  burstAt(x, y, z) {
    const fx = this.app.fx, h = ground(x, z); fx.glow.add(x, y, z, 0, 0, 0, .14, 2.6, 1, 1.3, .8, .4, 1, 0, 0); for (let i = 0; i < 14; i++) { const a = R(0, TAU), v = R(1, 4.5); fx.glow.add(x, y, z, Math.cos(a) * v, R(0, 3.5), Math.sin(a) * v, R(.25, .5), .8, .15, 1.1, R(.4, .7), .12, 1, 1, 2.5); }
    for (let i = 0; i < 3; i++) fx.smoke(x, y, z, .22, .9); if (y - h < 1.8) fx.dust(x, h, z, 8, 1.8); fx.sparks(x, y, z, 6); this.app.sfx('boom', x, z, .7); this.app.shake(.18, x, z);
  }
  /** Everything that is on its way down is gone without a bang (an online guest starts from an empty field). */
  forget() { for (const [b, e] of [...this.falls]) this.end(b, e); }
  clear() { this.gone = true; for (const [b, e] of [...this.falls]) this.end(b, e); for (const e of this.show) this.over(e); this.show = []; for (const { m } of this.sets.values()) { m.removeFromParent(); m.dispose(); } this.beam.removeFromParent(); this.beam.dispose(); for (const k in this.geo) this.geo[k].dispose(); }
}

