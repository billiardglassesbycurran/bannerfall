// 1st/3rd-person control of one unit (the hero or any possessed unit): move, look, strike, lead troops (the Commander's special attacks are ABIL in game.js).
import * as THREE from 'three';
import { heightAt, groundY, blocked, N, WL, cellWalk, animals } from './world.js';
import { nearestWalkable } from './path.js';
import { ENTERABLE, interiorGeo, SHIP_LEN } from './models.js';
import { NAT } from './nature.js';
import { M } from './geo.js';
import { ANIM, gearGeo } from './anim.js';
import { clamp, angDiff, dist } from './util.js';
import { setBlock, DODGE } from './duel.js';

const JOY_R = 55;
// The weapon you see in 1st person: where the hand holds it in the camera's space (x right, y up, z toward you) and how it rests
const HELD = {
  greatsword: { at: [.3, -.44, -.62], rot: [-.5, 0, .32] }, bigaxe: { at: [.3, -.44, -.62], rot: [-.5, 0, .32] }, axe: { at: [.28, -.36, -.56], rot: [-.5, 0, .3] },
  spear: { at: [.3, -.5, -.5], rot: [-1.15, 0, .08], stab: 1 }, halberd: { at: [.3, -.5, -.5], rot: [-1.05, 0, .1], stab: 1 },
  staff: { at: [.36, -1.02, -.72], rot: [-.1, 0, .1], cast: 1 }, bow: { at: [-.2, -.2, -.66], rot: [0, 1.57, .12], cast: 1, left: 1 }, xbow: { at: [.2, -.34, -.5], rot: [-1.45, 0, 0], cast: 1 },
};
/** The sword you hold in 1st person: a tapered blade with a ridge down the middle (so its facets catch the light), a fuller,
 *  a down-swept brass guard, a leather grip with rings and a pommel. Grip at the origin, +Y up the blade. */
function swordView(pbr) {
  const pos = [], col = [], C = new THREE.Color(), tri = (a, b, c, hex) => { C.set(hex); pos.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) col.push(C.r, C.g, C.b); };
  const Y = [.2, .5, .85, 1.12, 1.27], Wd = [.036, .034, .03, .024, .016], Th = [.011, .01, .008, .006, .004], ring = i => [[Wd[i], Y[i], 0], [0, Y[i], Th[i]], [-Wd[i], Y[i], 0], [0, Y[i], -Th[i]]];
  for (let i = 0; i < Y.length - 1; i++) { const A = ring(i), B = ring(i + 1); for (let k = 0; k < 4; k++) { const n = (k + 1) % 4, hex = k % 2 ? 0xc3cad3 : 0xe9eef3; tri(A[k], A[n], B[n], hex); tri(A[k], B[n], B[k], hex); } }
  { const A = ring(Y.length - 1), tip = [0, 1.4, 0]; for (let k = 0; k < 4; k++) tri(A[k], A[(k + 1) % 4], tip, k % 2 ? 0xc3cad3 : 0xe9eef3); }
  const metal = new THREE.BufferGeometry(); metal.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); metal.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); metal.computeVertexNormals();
  const mm = pbr ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .9, roughness: .28, envMapIntensity: 1.3 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  const brass = pbr ? new THREE.MeshStandardMaterial({ color: 0xb8923c, metalness: .85, roughness: .38 }) : new THREE.MeshLambertMaterial({ color: 0xa8873c });
  const dark = new THREE.MeshLambertMaterial({ color: 0x2c1c12 }), g = new THREE.Group(), add = (geo, mat, x, y, z, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.z = rz; g.add(m); return m; };
  add(metal, mm, 0, 0, 0);
  add(new THREE.BoxGeometry(.012, .5, .004), new THREE.MeshLambertMaterial({ color: 0x8d949c }), 0, .47, .0085).rotation.x = -.012; // the fuller (groove), one each side
  add(new THREE.BoxGeometry(.012, .5, .004), new THREE.MeshLambertMaterial({ color: 0x8d949c }), 0, .47, -.0085).rotation.x = .012;
  add(new THREE.BoxGeometry(.11, .034, .04), brass, 0, .185, 0); // guard: a block and two arms sweeping down to knobs
  for (const sd of [-1, 1]) { add(new THREE.CylinderGeometry(.013, .017, .13, 7), brass, sd * .115, .176, 0, sd * 1.42); add(new THREE.SphereGeometry(.022, 8, 6), brass, sd * .182, .164, 0); }
  add(new THREE.CylinderGeometry(.02, .024, .3, 8), dark, 0, .02, 0); // leather grip with three binding rings
  for (const y of [-.07, .02, .11]) add(new THREE.TorusGeometry(.024, .005, 4, 10).rotateX(Math.PI / 2), brass, 0, y, 0);
  add(new THREE.SphereGeometry(.036, 10, 8).scale(1, .8, 1), brass, 0, -.155, 0);
  return g;
}
const NAME = a => { const n = a.farm || a.sp || 'elk'; return n[0].toUpperCase() + n.slice(1); };
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _e = new THREE.Euler();

export class POVView {
  constructor(app) {
    this.a = app; this.unit = null; this.first = false;
    this.yaw = 0; this.pitch = -.2; this.camDist = 5;
    this.joy = null; this.look = null; this.stick = { x: 0, y: 0 };
    this.joyEl = document.getElementById('joy'); this.knob = document.getElementById('knob');
    this.camPos = new THREE.Vector3(); this.followers = []; this.target = null; this.holding = false;
    this.mark = new THREE.Mesh(new THREE.RingGeometry(.5, .66, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, opacity: .85, depthWrite: false }));
    this.mark.visible = false; app.scene.add(this.mark);
    this.joyIdle = document.getElementById('joyIdle');
  }
  get g() { return this.a.game; }
  /** 1st person: your weapon and forearm in front of the camera, swinging in time with your blows. */
  heldWeapon(dt) {
    const u = this.unit, d = u.d, cam = this.a.camera;
    const kind = !this.first || !u.alive || d.ship || d.fly || !(ANIM.kinds[u.type] || ANIM.mounts?.[u.type] || d.hero) ? '' : (ANIM.kinds[u.type]?.gear || []).find(n => HELD[n]) || (d.ranged ? 'bow' : 'greatsword');
    if (kind !== this.heldKind) { // build it when you take over another kind of soldier
      this.held?.removeFromParent(); this.held?.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.held = null; this.heldKind = kind;
      if (kind) {
        const mat = new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xcfcfcf }), skin = new THREE.MeshLambertMaterial({ color: 0x4a3626 });
        const g = this.held = new THREE.Group(); g.w = kind === 'greatsword' ? swordView(!!M.pbr) : new THREE.Mesh(gearGeo(kind), mat); g.w.scale.setScalar(ANIM.kinds[u.type]?.gear?.includes(kind) ? 1 : .85);
        g.w.add(new THREE.Mesh(new THREE.SphereGeometry(.062, 8, 6), skin)); // the gloved fist round the grip
        g.arm = new THREE.Mesh(new THREE.CylinderGeometry(.05, .062, 1, 7).translate(0, .5, 0), skin); g.add(g.w, g.arm); this.a.scene.add(g);
      }
    }
    const g = this.held; if (!g) return;
    if (u.swingT < this.heldT) { this.heldSide = -(this.heldSide || -1); } this.heldT = u.swingT; // a new blow: sweep the other way
    const H = HELD[kind], p = Math.min(1, u.swingT / (H.cast ? .5 : .42)), a = Math.sin(p * Math.PI), side = this.heldSide || 1, sd = H.left ? -1 : 1;
    const bob = u.speedNow > .1 ? Math.sin(this.g.time * 9) * .012 : 0;
    g.position.copy(cam.position); g.quaternion.copy(cam.quaternion);
    if (H.cast) { g.w.position.set(H.at[0], H.at[1] + bob + a * .06, H.at[2] - a * .16); g.w.rotation.set(H.rot[0] - a * .35, H.rot[1], H.rot[2]); } // thrust the staff / loose the bow
    else if (H.stab) { g.w.position.set(H.at[0] - a * .12, H.at[1] + bob + a * .1, H.at[2] - a * .5); g.w.rotation.set(H.rot[0] - a * .2, H.rot[1], H.rot[2]); }
    else if (u.blocking) { g.w.position.set(.05, -.3 + bob, -.55); g.w.rotation.set(-.25, 0, 1.25); } // guard: the blade held across your body
    else { // a slash: wind up, sweep across the view, come back (the next blow goes the other way)
      const K = (r, w, c) => { const [f, t, k] = p < .2 ? [r, w, p / .2] : p < .6 ? [w, c, (p - .2) / .4] : [c, r, (p - .6) / .4]; return f + (t - f) * k * k * (3 - 2 * k); }, R = side > 0;
      g.w.position.set(K(H.at[0], R ? .4 : .08, R ? -.08 : .42), K(H.at[1], H.at[1] + .14, H.at[1] + .2) + bob, H.at[2]);
      g.w.rotation.set(K(H.rot[0], -.3, -1.2), 0, K(H.rot[2], R ? -.7 : 1.3, R ? 1.3 : -.8));
    }
    _a.copy(g.w.position); _b.set(sd * .46, -.8, -.12).sub(_a); const l = _b.length(); // the forearm runs from the fist to an elbow below the screen
    g.arm.position.copy(_a); g.arm.quaternion.setFromUnitVectors(_up, _b.divideScalar(l)); g.arm.scale.set(1, l, 1);
  }
  enter(unit) {
    this.unit = unit; unit.possessed = true; this.g.setTask(unit, { type: 'idle' });
    this.yaw = unit.yaw; this.pitch = -.2; this.snap = true; this.followers = [];
    this.setFirst(this.first); this.updateFollowBtn();
  }
  leave() {
    const u = this.unit; if (!u) return;
    if (this.room) this.exitRoom();
    if (u.onShip) { if (!this.disembark(true)) { const sh = u.onShip; if (sh.cargo && sh.cargo.length < sh.d.carry) { this.getOff(sh); u.boarded = sh; sh.cargo.push(u); } else { const p = nearestWalkable(sh.x, sh.z, 30); if (p) { u.x = p.x; u.z = p.z; } this.getOff(sh); } } }
    u.aimHold = false; u.blocking = false; this.blockHeld = false;
    this.mark.visible = false; this.holding = false; this.held?.removeFromParent(); this.held = null; this.heldKind = ''; this.tgtKey = null;
    document.getElementById('pvtgt').classList.add('hide');
    u.possessed = false; u.speedNow = 0;
    for (const f of this.followers) if (f.alive && f.task.type === 'follow') this.g.setTask(f, { type: 'idle' });
    this.followers = []; this.unit = null; this.cancel();
    if (document.pointerLockElement) document.exitPointerLock();
  }
  setFirst(v) {
    this.first = v;
    document.getElementById('xhair').classList.toggle('hide', !v);
    document.getElementById('bView').innerHTML = v ? '3rd<small>person</small>' : '1st<small>person</small>';
  }

  // ---------- walk onto ships / into buildings / mount ----------
  /** What the Act button (G) would do right now: { label, run } or null. */
  action() {
    const u = this.unit, g = this.g; if (!u || !u.alive) return null;
    if (this.room) return null; // walk out through the door to leave
    if (u.onShip) return { label: 'Go ashore', sub: this.landNear(u.onShip) ? 'step off' : 'sail closer', run: () => this.disembark() };
    if (u.d.ship) return null;
    let best = null, bd = 1e9;
    for (const s of g.units) if (s.alive && s.team === u.team && s.d.ship && !s.possessed) { const d = Math.hypot(s.x - u.x, s.z - u.z) - s.d.rad; if (d < 3.2 && d < bd) { bd = d; best = s; } }
    if (best) return { label: 'Board', sub: best.d.name.replace(' Ship', ''), run: () => this.board(best) };
    return null;
  }
  landNear(sh) { const p = nearestWalkable(sh.x, sh.z, 6); return p && Math.hypot(p.x - sh.x, p.z - sh.z) < 6.5 ? p : null; }
  board(sh) {
    const u = this.unit; u.onShip = sh; sh.possessed = true; this.g.setTask(sh, { type: 'idle' }); sh.path = null;
    this.camDist0 = this.camDist; this.camDist = Math.max(this.camDist, 6.5); this.a.toast(`Aboard the ${sh.d.name}: W/S sail, A/D steer. Act button to go ashore.`, 4); this.a.sfx?.('knock');
  }
  getOff(sh) { const u = this.unit; u.onShip = null; u.yOver = null; sh.possessed = false; sh.speedNow = 0; if (this.camDist0) this.camDist = this.camDist0; }
  disembark(quiet) {
    const u = this.unit, sh = u.onShip; if (!sh) return false;
    const p = this.landNear(sh); if (!p) { if (!quiet) this.a.toast('Sail closer to the shore to step off.', 2); return false; }
    this.getOff(sh); u.x = p.x; u.z = p.z; this.snap = true; return true;
  }
  /** Walk into one of your buildings to go inside: straight through the door, or by pushing against its walls. */
  autoEnter(dx, dz, moved, dt) {
    const u = this.unit, g = this.g; if (this.g.time < (this.noEnterT || 0)) return;
    for (const b of g.blds) {
      if (!b.alive || !b.built || b.team !== u.team || !ENTERABLE[b.type] || g.edgeDist(u, b) > 1.3) continue;
      const tx = b.x - u.x, tz = b.z - u.z, tl = Math.hypot(tx, tz) || 1, toward = (dx * tx + dz * tz) / tl; if (toward < .35) continue;
      const ry = b.mesh.rotation.y, s = b.size / 2, door = Math.hypot(u.x - (b.x + Math.sin(ry) * s), u.z - (b.z + Math.cos(ry) * s));
      if (door < 1.6) { this.enterRoom(b); return; }
      if (!moved || g.edgeDist(u, b) < .5) { this.pushT = (this.pushT || 0) + dt; if (this.pushT > .35) { this.pushT = 0; this.enterRoom(b); } return; }
    }
    this.pushT = 0;
  }
  /** Step through the door into a lit, furnished room. */
  enterRoom(b) {
    const u = this.unit, it = interiorGeo(b.type, b.team), grp = new THREE.Group();
    const m = new THREE.Mesh(it.geo, M.stone); m.receiveShadow = true; grp.add(m);
    for (const [name, x, y, z, yaw, sx, sy = sx] of it.props) for (const pc of NAT.props?.[name] || []) { const o = new THREE.Mesh(pc.geo, pc.mat); o.position.set(x, y, z); o.rotation.y = yaw; o.scale.set(sx, sy, sx); o.receiveShadow = true; grp.add(o); }
    for (const [x, y, z] of it.lights) { const l = new THREE.PointLight(0xffc890, 3.2, 8, 1.6); l.position.set(x, y, z); grp.add(l); }
    grp.position.copy(b.mesh.position); grp.rotation.y = b.mesh.rotation.y; this.a.scene.add(grp);
    b.mesh.visible = false; this.room = { b, grp, it, ry: b.mesh.rotation.y };
    this.setLocal(0, it.D / 2 - .7); u.yaw = this.room.ry + Math.PI; this.yaw = u.yaw; this.pitch = -.1; this.snap = true;
    this.a.sfx?.('knock'); this.a.toast(`Inside the ${ENTERABLE[b.type]}.`, 2);
  }
  exitRoom(walkOut) {
    const r = this.room; if (!r) return; const u = this.unit;
    r.grp.removeFromParent(); r.b.mesh.visible = true; this.room = null; u.yOver = null; this.noEnterT = this.g.time + 1.2;
    if (u && walkOut !== false) { const s = r.b.size / 2 + .9, wx = r.b.x + Math.sin(r.ry) * s, wz = r.b.z + Math.cos(r.ry) * s, p = nearestWalkable(wx, wz, 6) || { x: wx, z: wz }; u.x = p.x; u.z = p.z; u.yaw = r.ry; this.yaw = r.ry; this.snap = true; }
  }
  local() { const r = this.room, u = this.unit, dx = u.x - r.b.x, dz = u.z - r.b.z, c = Math.cos(r.ry), s = Math.sin(r.ry); return [dx * c - dz * s, dx * s + dz * c]; }
  setLocal(lx, lz) { const r = this.room, u = this.unit, c = Math.cos(r.ry), s = Math.sin(r.ry); u.x = r.b.x + lx * c + lz * s; u.z = r.b.z - lx * s + lz * c; }
  toggleMount() {
    const u = this.unit; if (!u || !u.d.hero || u.onShip || this.room) return;
    if (this.g.setMount(u, !u.d.horse)) { this.a.fx?.dust(u.x, u.y, u.z, 10, 1.2); this.a.sfx?.('thud'); this.a.toast(u.d.horse ? 'Mounted! Faster, and you strike from the saddle.' : 'Dismounted.', 2); }
  }

  // ---------- actions ----------
  /** The enemy your next strike/shot will hit (shown with a red ring). */
  findTarget() {
    const u = this.unit, g = this.g; if (!u || !u.alive) return null;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ranged = u.d.ranged, maxD = ranged ? u.d.rng + 4 : u.d.rng + 1.6;
    const eye = (u.yOver ?? groundY(u.x, u.z)) + 1.62 * u.scale * (u.d.horse ? 1.55 : 1), tp = Math.tan(this.pitch);
    let best = null, bs = -1e9;
    // 3rd person: whoever is nearest to straight ahead. 1st person: what the crosshair is on (its body is a foot-to-top line),
    // so you hit what you look at, and looking down picks the sheep at your feet, not the soldier behind it
    const see = (e, rad, y, h, bias) => {
      const dx = e.x - u.x, dz = e.z - u.z, l = Math.hypot(dx, dz) || 1, d = l - rad; if (d > maxD) return;
      const dot = (dx * fx + dz * fz) / l; if (dot < (ranged ? .9 : .55)) return;
      let sc = dot * 2 - d / maxD + bias;
      if (this.first) { const ah = Math.max(0, Math.acos(Math.min(1, dot)) - Math.atan2(rad, l)), av = Math.atan2(clamp(eye + tp * l, y, y + h) - eye, l) - this.pitch; sc = -Math.hypot(ah, av) * 4 - d / maxD + bias * .3; }
      if (sc > bs) { bs = sc; best = e; }
    };
    for (const e of g.units) if (e.alive && e.team !== u.team && !e.boarded) see(e, e.d.rad, e.y, 1.8 * e.scale * (e.d.horse ? 1.4 : 1), 0);
    for (const a of animals) if (a.alive && a.hp > 0) see(a, a.r || .5, a.y ?? heightAt(a.x, a.z), a.farm === 'sheep' || a.sp === 'fox' ? .7 : 1.3, a.angry === u ? 0 : -.5); // an enemy comes before a cow
    if (!best) for (const b of g.blds) if (b.alive && b.team !== u.team && g.edgeDist(u, b) < maxD) { const dx = b.x - u.x, dz = b.z - u.z; if ((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1) > .5) best = b; }
    return best;
  }
  /** A blow: the next one of the combo, a leap when running at an enemy, a kick out of the block. A tap that comes a little early is remembered. */
  strike(kind) {
    const u = this.unit, g = this.g, t = this.target; if (!u || !u.alive || u.onShip || this.room) return; this.queued = 0;
    if (u.d.ranged && !t) { if (g.time - (this.noAimT ?? -9) > 3) { this.noAimT = g.time; this.a.toast('Nothing in your sights: aim at an enemy or an animal.', 1.5); } return; }
    const far = t && t.kind !== 'bld' ? dist(t, u) - (t.d?.rad ?? t.r ?? .5) : 99;
    if (!kind) kind = u.blocking ? 'kick' : this.running && far > u.d.rng + .9 && far < 5.5 ? 'leap' : null;
    const m = g.povStrike(u, kind, t); if (!m) { this.queued = performance.now(); return; }
    this.faceT = .7; const wind = u.blow ? u.blow.at - g.time : .2;
    if (t && t.kind !== 'bld' && m !== 'shot' && m !== 'heal') { // step into the blow, and turn to face the one aimed at (in 1st person the view stays where you aim it)
      const dx = t.x - u.x, dz = t.z - u.z, d = Math.hypot(dx, dz) || 1, gap = Math.min(far - u.d.rng * .75, m === 'leap' ? 4.2 : 1);
      if (gap > .05) this.lunge = { x: dx / d * gap / wind, z: dz / d * gap / wind, t: wind };
      if (!this.first) this.turnTo = { yaw: Math.atan2(dx, dz), t: .3 }; else u.yaw = this.yaw;
    } else if (!this.first) u.yaw += angDiff(u.yaw, this.yaw) * .6;
  }
  /** Your side's fighting troops for an order. who: 'near' (within 30 m) | 'all' | 'arch' | 'foot' | 'cav' (those three: within 70 m). */
  troops(who) {
    const u = this.unit;
    return this.g.units.filter(e => e.alive && e.team === u.team && e !== u && !e.possessed && !e.boarded && !e.d.hero && !e.d.ship && e.d.dmg > 0 && e.type !== 'peasant' &&
      (who === 'all' || dist(e, u) < (who === 'near' ? 30 : 70)) && (who === 'arch' ? e.d.ranged && e.d.cls !== 'siege' : who === 'foot' ? !e.d.ranged && !e.d.horse && e.d.cls !== 'siege' : who === 'cav' ? !!e.d.horse : true));
  }
  /** An order from the hero view to the chosen troops (`this.who`): follow | guard | attack | charge | hold. */
  order(what) {
    const u = this.unit, g = this.g; if (!u || !u.alive) return;
    const who = this.who || 'near', list = this.troops(who).sort((a, b) => dist(a, u) - dist(b, u)).slice(0, 80), n = list.length;
    const many = { near: 'soldiers nearby', all: 'soldiers', arch: 'archers', foot: 'foot soldiers', cav: 'riders' }[who], name = n === 1 ? many.replace(/s( |$)/, '$1') : many;
    if (!n) { this.a.toast(`No ${many} to command.`, 2); return; }
    const t = this.target;
    if (what === 'attack' && (!t || t.animal)) { this.a.toast('Aim at an enemy first, then order the attack.', 2); return; }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), S = N - 3, cx = clamp(u.x + fx * 26, 3, S), cz = clamp(u.z + fz * 26, 3, S);
    list.forEach((f, i) => {
      if (what === 'follow') { const row = Math.floor(i / 6) + 1, col = (i % 6) - 2.5; g.setTask(f, { type: 'follow', leader: u, off: { a: Math.atan2(col * 1.2, row * 1.4), d: Math.hypot(col * 1.2, row * 1.4) } }); }
      else if (what === 'guard') { const ring = Math.floor(i / 8), k = Math.min(8, n - ring * 8); g.setTask(f, { type: 'follow', leader: u, off: { a: (i % 8) / k * 6.283 + ring * .4, d: 2.2 + ring * 1.3 } }); } // a ring round you: they fight whatever comes near and return
      else if (what === 'attack') g.attack(f, t);
      else if (what === 'charge') g.amove(f, clamp(cx + ((i % 6) - 2.5) * 1.3, 3, S), clamp(cz + (Math.floor(i / 6) - 1) * 1.3, 3, S));
      else g.setTask(f, { type: 'idle' });
    });
    if (what === 'follow' || what === 'guard') this.followers = list; else this.followers = this.followers.filter(f => !list.includes(f));
    this.updateFollowBtn(); this.a.sfx?.('horn');
    this.a.toast(`${n} ${name}: ${{ follow: 'follow you', guard: 'protect you', attack: 'attack the ' + (t?.d?.name || 'enemy'), charge: 'charge ahead!', hold: 'hold here' }[what]}`, 2);
  }
  toggleFollow() {
    const u = this.unit; if (!u) return;
    const g = this.g;
    if (this.followers.some(f => f.alive && f.task.type === 'follow' && f.task.leader === u)) {
      for (const f of this.followers) if (f.alive && f.task.type === 'follow') g.setTask(f, { type: 'idle' });
      this.followers = []; this.a.toast('Your troops hold their ground.', 2);
    } else {
      const sel = this.a.sel.filter(e => e.kind === 'unit' && e.alive && e !== u && e.type !== 'peasant' && e.team === u.team);
      const near = sel.length ? sel : g.units.filter(e => e.alive && e.team === u.team && e !== u && e.type !== 'peasant' && dist(e, u) < 30);
      near.sort((a, b) => dist(a, u) - dist(b, u));
      this.followers = near.slice(0, 40);
      this.followers.forEach((f, i) => {
        const row = Math.floor(i / 6) + 1, col = (i % 6) - 2.5;
        g.setTask(f, { type: 'follow', leader: u, off: { a: Math.atan2(col * 1.2, row * 1.4), d: Math.hypot(col * 1.2, row * 1.4) } });
      });
      this.a.toast(this.followers.length ? `${this.followers.length} soldiers rally to you!` : 'No soldiers nearby to follow you.', 2);
    }
    this.updateFollowBtn();
  }
  updateFollowBtn() { document.getElementById('bFollow').classList.toggle('on', this.followers.length > 0); }

  update(dt) {
    const u = this.unit, keys = this.a.keys; if (!u) return;
    // movement: W/S or ↑/↓ forward/back, A/D strafe; turning: ←/→ or Q/E, or drag with the mouse
    let mx = this.stick.x, my = this.stick.y;
    if (keys.KeyW || keys.ArrowUp) my += 1; if (keys.KeyS || keys.ArrowDown) my -= 1;
    if (keys.KeyD) mx += 1; if (keys.KeyA) mx -= 1;
    const turnK = dt * 2.4;
    if (keys.ArrowLeft || keys.KeyQ) this.yaw += turnK; if (keys.ArrowRight || keys.KeyE) this.yaw -= turnK;
    if (keys.KeyZ || keys.PageUp) this.pitch = clamp(this.pitch + dt * 1.2, -1.2, .9); if (keys.KeyX || keys.PageDown) this.pitch = clamp(this.pitch - dt * 1.2, -1.2, .9);
    const len = Math.hypot(mx, my); if (len > 1) { mx /= len; my /= len; }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    const sprint = keys.ShiftLeft || keys.ShiftRight || Math.hypot(this.stick.x, this.stick.y) > .95;
    setBlock(this.g, u, (this.blockHeld || keys.KeyB || keys.ControlLeft) && !u.onShip && !this.room); // guard up: blows from the front mostly glance off, but you walk slowly and can't strike
    const sp = u.d.spd * (u.blocking ? .45 : u.blow || u.cast ? .55 : sprint ? 1.45 : 1) * Math.min(1, Math.hypot(mx, my));
    let moved = false, mdx = 0, mdz = 0; this.running = sprint && my > .3;
    if (this.lunge) { this.g.step(u, this.lunge.x * dt, this.lunge.z * dt); if ((this.lunge.t -= dt) <= 0) this.lunge = null; } // stepping into a blow
    if (u.dodgeT > this.g.time) this.g.step(u, u.dashX * DODGE.speed * dt, u.dashZ * DODGE.speed * dt);
    if (this.turnTo) { const k = Math.min(1, dt * 9); this.yaw += angDiff(this.yaw, this.turnTo.yaw) * k * .6; u.yaw += angDiff(u.yaw, this.turnTo.yaw) * Math.min(1, k * 2); if ((this.turnTo.t -= dt) <= 0) this.turnTo = null; }
    if (u.onShip && u.onShip.alive) { // steering a ship from its deck
      const sh = u.onShip, L = SHIP_LEN[sh.type] || 4, turn = -mx * dt * .9 * (my < 0 ? -1 : 1), v = sh.d.spd * (my > 0 ? my : my * .4);
      sh.yaw += turn; this.yaw += turn;
      const ok = v && this.g.step(sh, Math.sin(sh.yaw) * v * dt, Math.cos(sh.yaw) * v * dt); sh.speedNow = ok ? Math.abs(v) : 0;
      u.x = sh.x - Math.sin(sh.yaw) * L * .14; u.z = sh.z - Math.cos(sh.yaw) * L * .14;
      u.yOver = WL + ({ transport: .14, cog: .3, galleon: .28, warship: .03, fireship: .03 }[sh.type] ?? .02) + Math.sin(this.g.time * 1.6 + sh.id) * .04;
    } else if (this.room) { // walking around inside a building
      const r = this.room, [lx, lz] = this.local();
      if (sp > 0) { mdx = fx * my + rx * mx; mdz = fz * my + rz * mx; const dl = Math.hypot(mdx, mdz) || 1, c = Math.cos(r.ry), sn = Math.sin(r.ry);
        const wx = mdx / dl * sp * .7 * dt, wz = mdz / dl * sp * .7 * dt, nlx = lx + wx * c - wz * sn, nlz = lz + wx * sn + wz * c;
        if (nlz > r.it.D / 2 - .3 && Math.abs(nlx) < .55) { this.exitRoom(true); moved = true; }
        else { this.setLocal(clamp(nlx, -r.it.W / 2 + .3, r.it.W / 2 - .3), clamp(nlz, -r.it.D / 2 + .3, r.it.D / 2 - .35)); moved = true; } }
      if (this.room) u.yOver = r.b.mesh.position.y;
    } else if (sp > 0 && u.alive) {
      mdx = fx * my + rx * mx; mdz = fz * my + rz * mx; const dl = Math.hypot(mdx, mdz) || 1;
      moved = this.g.step(u, mdx / dl * sp * dt, mdz / dl * sp * dt);
      if (!u.onShip && !u.d.ship) this.autoEnter(mdx / dl, mdz / dl, moved, dt);
    } else this.pushT = 0;
    if (u.onShip && !u.onShip.alive) this.getOff(u.onShip);
    u.speedNow = moved ? sp * (this.room ? .7 : 1) : 0;
    u.aimHold = !!(u.d.ranged && this.target);
    // in 3rd person the Commander turns to face where he walks (so you can turn around and run toward the camera);
    // while fighting, in 1st person, or standing still he faces where you look
    this.faceT = Math.max(0, (this.faceT || 0) - dt);
    if (u.alive && !this.turnTo) { const want = this.first || u.blocking || this.faceT > 0 || u.onShip ? this.yaw : moved ? Math.atan2(mdx, mdz) : u.yaw; u.yaw += angDiff(u.yaw, want) * Math.min(1, dt * 10); }
    if (u.onShip) u.speedNow = 0;
    const cam = this.a.camera, sc = u.scale * (u.d.horse ? 1.55 : 1), cp = Math.cos(this.pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
    const head = new THREE.Vector3(u.x, (u.yOver ?? groundY(u.x, u.z)) + 1.62 * sc, u.z);
    let want;
    if (this.first) want = head.clone().addScaledVector(dir, .25);
    else {
      // pull the camera in if a tree is between it and you
      let dist = this.camDist * (u.d.horse ? 1.3 : 1) * (this.room ? .45 : 1);
      for (let t = .8; t < dist; t += .3) { const px = head.x - dir.x * t, pz = head.z - dir.z * t; const bv = blocked[(pz | 0) * N + (px | 0)]; if (bv === 2 || (bv === 4 && !this.room)) { dist = Math.max(1.4, t - .6); break; } } // trees and buildings
      want = head.clone().addScaledVector(dir, -dist); want.y += .9 * dist / this.camDist; want.y = Math.max(want.y, heightAt(want.x, want.z) + .4);
    }
    if (this.room) { // keep the camera inside the room
      const r = this.room, c = Math.cos(r.ry), sn = Math.sin(r.ry), dx = want.x - r.b.x, dz = want.z - r.b.z;
      const lx = clamp(dx * c - dz * sn, -r.it.W / 2 + .2, r.it.W / 2 - .2), lz = clamp(dx * sn + dz * c, -r.it.D / 2 + .2, r.it.D / 2 - .25);
      want.x = r.b.x + lx * c + lz * sn; want.z = r.b.z - lx * sn + lz * c; want.y = clamp(want.y, r.b.mesh.position.y + .5, r.b.mesh.position.y + r.it.H - .2);
    }
    if (this.snap) { this.camPos.copy(want); this.snap = false; } else this.camPos.lerp(want, Math.min(1, dt * (this.first ? 32 : 14))); // 1st person: quick, but a lunge doesn't jolt the view
    cam.position.copy(this.camPos);
    cam.lookAt(head.addScaledVector(dir, this.first ? 5 : 3));
    document.getElementById('pvhp').style.width = Math.max(0, u.hp / u.maxHp * 100) + '%';
    this.target = this.findTarget();
    if (this.target) { const t = this.target, r = t.kind === 'bld' ? t.size * .75 : (t.d?.rad ?? t.r ?? .5) * 1.6 + .2; this.mark.position.set(t.x, heightAt(t.x, t.z) + .07, t.z); this.mark.scale.setScalar(r / .6); this.mark.visible = true; }
    else this.mark.visible = false;
    { // what you are aiming at and how much life it has left (top of the screen); the crosshair turns red when a blow would land
      const t = this.target, hp = t ? Math.max(0, Math.round(t.hp / t.maxHp * 20)) : -1, key = t ? t.id + ':' + hp : '';
      if (key !== this.tgtKey) { this.tgtKey = key; const el = document.getElementById('pvtgt'); el.classList.toggle('hide', !t); document.getElementById('xhair').classList.toggle('on', !!t);
        if (t) { document.getElementById('pvtn').textContent = t.animal ? NAME(t) : t.d.name; document.getElementById('pvth').style.width = hp * 5 + '%'; } }
    }
    this.heldWeapon(dt);
    if (u.cd <= 0 && !u.blow && (this.holding || (this.queued && performance.now() - this.queued < 350))) this.strike();
    if (this.room && !this.room.b.alive) this.exitRoom(true);
    // context buttons
    const act = this.action(), key = act ? act.label + act.sub : '';
    if (key !== this.actKey) { this.actKey = key; const el = document.getElementById('bAct'); el.classList.toggle('hide', !act); if (act) el.innerHTML = `${act.label}<small>${act.sub}</small>`; }
    const bk = !u.d.ranged && !u.d.ship && !u.d.fly && u.d.dmg > 0; if (bk !== this.blockKey) { this.blockKey = bk; document.getElementById('bBlock').classList.toggle('hide', !bk); } document.getElementById('bBlock').classList.toggle('on', !!u.blocking);
    const mk = u.d.hero && !u.d.magic && !u.onShip && !this.room ? (u.d.horse ? 'Dismount' : 'Mount') : '';
    if (mk !== this.mountKey) { this.mountKey = mk; const el = document.getElementById('bMount'); el.classList.toggle('hide', !mk); if (mk) el.innerHTML = `${mk}<small>horse</small>`; }
  }
  act() { const a = this.action(); if (a) a.run(); }
  turn(dxPx, dyPx, k) {
    k *= this.a.settings?.look || 1;
    if (this.a.isTouch) k *= Math.min(1.3, Math.max(.7, 900 / innerWidth)); this.yaw -= dxPx * k; this.pitch = clamp(this.pitch - dyPx * k * .8, -1.2, .9); }

  // ---------- pointer events ----------
  // Mouse/trackpad: drag (either button) to look around, click to strike, double-click for full mouse-look (Esc to release).
  down(e) {
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement) { if (e.button === 0) { this.holding = true; this.strike(); } return; }
      this.drag = { x: e.clientX, y: e.clientY, btn: e.button, moved: 0, t: performance.now() };
      return;
    }
    if (e.clientX < innerWidth * .45 && !this.joy) {
      this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY };
      this.joyEl.style.left = e.clientX + 'px'; this.joyEl.style.top = e.clientY + 'px';
      this.joyEl.classList.remove('hide'); this.knob.style.transform = ''; this.joyIdle.classList.add('hide');
    } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
  }
  move(e) {
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement) this.turn(e.movementX, e.movementY, .0025);
      else if (this.drag) { const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; this.drag.moved += Math.abs(dx) + Math.abs(dy); this.drag.x = e.clientX; this.drag.y = e.clientY; this.turn(dx, dy, .005); }
      return;
    }
    if (this.joy && e.pointerId === this.joy.id) {
      let dx = e.clientX - this.joy.x0, dy = e.clientY - this.joy.y0; const d = Math.hypot(dx, dy);
      if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
      this.stick.x = dx / JOY_R; this.stick.y = -dy / JOY_R;
    } else if (this.look && e.pointerId === this.look.id) {
      this.turn(e.clientX - this.look.x, e.clientY - this.look.y, .0055);
      this.look.x = e.clientX; this.look.y = e.clientY;
    }
  }
  up(e) {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) this.holding = false;
      if (this.drag && this.drag.moved < 5 && this.drag.btn === 0) this.strike(); // a click (not a drag) strikes
      this.drag = null;
    }
    if (this.joy && e.pointerId === this.joy.id) { this.joy = null; this.stick.x = this.stick.y = 0; this.joyEl.classList.add('hide'); this.joyIdle.classList.remove('hide'); }
    if (this.look && e.pointerId === this.look.id) this.look = null;
  }
  cancel() { this.drag = null; this.joy = this.look = null; this.stick.x = this.stick.y = 0; this.joyEl.classList.add('hide'); }
  wheel(e) {
    // vertical scroll / trackpad pinch = zoom; sideways two-finger swipe = turn
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) { this.yaw -= e.deltaX * .004; return; }
    if (!this.first) this.camDist = clamp(this.camDist * Math.exp(e.deltaY * (e.ctrlKey ? .01 : .001)), 2.2, 9);
  }
  lockMouse() { if (!this.a.isTouch && !document.pointerLockElement) this.a.canvas.requestPointerLock?.(); }
}
