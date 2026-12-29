// Hero view: you play as one unit, the hero or any soldier, in 1st or 3rd person. This file is the controls and the camera.
// The rules of fighting by hand are in duel.js, the body in live.js, the hands you see in 1st person in held.js, the buttons and
// markers on the screen in povhud.js, and the heroes' special attacks in game.js (ABIL).
import * as THREE from 'three';
import { heightAt, groundY, N, WL, animals } from './world.js';
import { nearestWalkable } from './path.js';
import { bldAt } from './game.js';
import { SHIP_LEN, TEAM } from './models.js';
import { ENTERABLE } from './rooms.js';
import { clamp, angDiff, dist } from './util.js';
import { setBlock, DODGE } from './duel.js';
import { aground, toHull } from './fleet.js';
import { LiveFigure, canLive } from './live.js';
import { HeldWeapon } from './held.js';
import { FOW } from './fow.js';

const JOY_R = 55, NEAR = 2.2, FAR = 9; // the stick's reach (pixels); how close and how far the camera can go
const FOV = { third: 54, first: 66 };
const NAME = a => { const n = a.farm || a.sp || 'elk'; return n[0].toUpperCase() + n.slice(1); };
const _d = new THREE.Vector3(), _w = new THREE.Vector3(), _h = new THREE.Vector3(), _a = new THREE.Vector3();
let ghostMat = null;

const deckY = sh => WL + ({ transport: .14, cog: .3, galleon: .28, warship: .03, fireship: .82 }[sh.type] ?? .02) * sh.scale; // how high the deck is
/** 1st person on a ship: amidships the sail would fill the view, so you stand at the bow. [how far forward (of her length), how much higher, metres to the right]. */
const BOW = { transport: [.225, .35, .7], warship: [.24, .4, .5], fireship: [.18, .35, -.6], galleon: [.34, .6, 1.2], cog: [.24, .4, .5] };
export class POVView {
  constructor(app) {
    this.a = app; this.unit = null; this.first = false; this.yaw = 0; this.pitch = -.2; this.camDist = 5;
    this.joy = null; this.look = null; this.pinch = null; this.stick = { x: 0, y: 0 }; this.vx = this.vz = 0;
    this.joyEl = document.getElementById('joy'); this.knob = document.getElementById('knob'); this.joyIdle = document.getElementById('joyIdle');
    this.camPos = new THREE.Vector3(); this.piv = new THREE.Vector3(); this.followers = []; this.target = null; this.holding = false; this.ghosts = new Set();
    this.mark = new THREE.Mesh(new THREE.RingGeometry(.56, .64, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff4a32, transparent: true, opacity: .8, depthWrite: false })); this.mark.visible = false; app.scene.add(this.mark);
    this.held = new HeldWeapon(app); this.view = { yaw: 0, pitch: 0, first: false };
  }
  get g() { return this.a.game; }
  get heldKind() { return this.held.kind; }
  /** Where your own shots and spells leave from: the tip of the staff; in 1st person just ahead of your eyes, so they never fill the view. */
  muzzle(u) {
    if (u !== this.unit || u.d.ship || u.d.fly || u.d.cls === 'siege') return null; const cam = this.a.camera; let p = null;
    if (this.first) p = cam.getWorldDirection(new THREE.Vector3()).multiplyScalar(u.d.magic ? 2.1 : 1.1).add(new THREE.Vector3(u.d.pulse ? .3 : u.d.magic ? .3 : u.d.sky ? .2 : .08, u.d.pulse ? -.27 : u.d.magic ? .1 : -.12, 0).applyQuaternion(cam.quaternion)).add(cam.position);
    else if (this.fig && u.d.magic) p = this.fig.hold(.87, new THREE.Vector3());
    return p && Math.hypot(p.x - u.x, p.z - u.z) < 4 ? p : null; // (never from where he stood before he was moved somewhere else)
  }
  /** Who does the fighting: you, or the ship you are steering when it carries weapons. */
  get fighter() { const u = this.unit, s = u?.onShip; return s ? (s.alive && s.d.dmg > 0 ? s : null) : u; }
  enter(unit) {
    this.unit = unit; unit.possessed = true; this.g.setTask(unit, { type: 'idle' }); this.yaw = unit.yaw; this.pitch = -.16; this.snap = true; this.followers = []; this.vx = this.vz = 0; this.fell = 0; this.queued = 0; this.turnTo = this.lunge = null;
    this.body(); this.setFirst(this.first); this.updateFollowBtn();
  }
  /** The figure on the screen that follows your every move (made anew when you mount or dismount). */
  body() { const u = this.unit, F = this.g.figures; this.fig?.dispose(); const type = u && (u.d.fig || u.type); this.fig = u && canLive(type) ? new LiveFigure(this.a.scene, type, TEAM[u.team] ?? 0x888888, F.shadows, this.g.civKeys?.[u.team]) : null; if (this.fig) { this.fig.onStep = s => this.a.onStep?.(u, s); } this.bodyType = u?.type; }
  /** Called instead of drawing this unit among the others (game.syncVisuals). Riders: the horse is still drawn with the other horses. */
  pose(u, o, dt) {
    if (u !== this.unit) return false; if (u.type !== this.bodyType) this.body(); const f = this.fig, T = this.g.time; if (!f) return false;
    if (f.mounted) { const h = o.hidden; o.hidden = false; o.rider = true; u.batch.set(u.slot, o); o.rider = false; o.hidden = h; f.pose(o, u, dt, this.view, T, u.batch.saddle(u.slot)); } else { f.pose(o, u, dt, this.view, T, 0); o.hidden = true; u.batch.set(u.slot, o); }
    return true;
  }
  leave() {
    const u = this.unit; if (!u) return;
    if (this.room) this.exitRoom();
    if (u.onShip && !u.alive) this.getOff(u.onShip); // (he fell on deck: no passenger)
    if (u.onShip) { if (!this.disembark(true)) { const sh = u.onShip; if (sh.cargo && sh.cargo.length < sh.d.carry) { this.getOff(sh); u.boarded = sh; sh.cargo.push(u); } else { const p = nearestWalkable(sh.x, sh.z, 30); if (p) { u.x = p.x; u.z = p.z; } this.getOff(sh); } } }
    u.aimHold = false; u.blocking = false; u.blow = null; if (u.swingT < 0) u.swingT = 9; this.mark.visible = false; this.held.drop(); this.target = null; for (const b of this.ghosts) this.ghost(b, false); this.ghosts.clear(); FOW.cut.value.w = 0;
    this.fig?.dispose(); this.fig = null; u.possessed = false; u.speedNow = 0;
    for (const f of this.followers) if (f.alive && f.task.type === 'follow') this.g.setTask(f, { type: 'idle' });
    this.followers = []; this.unit = null; this.cancel(); this.a.setFov?.(0);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  setFirst(v) { this.first = v; this.snap = true; this.a.pvh?.view(v); }

  // ---------- ships, buildings, horses ----------
  /** What the Act button (G) would do right now: { label, sub, run } or null. */
  action() {
    const u = this.unit, g = this.g; if (!u || !u.alive) return null; if (this.room) return this.room.ready ? { label: 'Go outside', sub: 'or use the door', run: () => this.exitRoom(true) } : null;
    if (u.onShip) return { label: 'Go ashore', sub: this.landNear(u.onShip) ? 'step off' : 'sail closer', run: () => this.disembark() };
    if (u.d.ship) return null; let best = null, bd = 1e9;
    for (const s of g.units) if (s.alive && s.team === u.team && s.d.ship && !s.possessed) { const d = toHull(s, u.x, u.z); if (d < 3.2 && d < bd) { bd = d; best = s; } }
    if (best) return { label: 'Board', sub: best.d.name.replace(' Ship', ''), run: () => this.board(best) };
    if (u.d.horse || u.d.cls === 'siege' || u.d.cls === 'monster' || g.time - (u.hitT ?? -9) < 4) return null;
    for (const b of g.blds) if (b.alive && b.built && b.team === u.team && ENTERABLE[b.type] && !b.d.sky && g.edgeDist(u, b) < 1.6 && !b.d.wall) { this.a.rooms.prepare(b); return { label: 'Go inside', sub: b.d.name, run: () => this.enterRoom(b) }; }
    return null;
  }
  landNear(sh) { const r = Math.max(6.5, (SHIP_LEN[sh.type] || 4) / 2 + 2.6), p = nearestWalkable(sh.x, sh.z, Math.ceil(r)); return p && Math.hypot(p.x - sh.x, p.z - sh.z) < r ? p : null; }
  board(sh) {
    const u = this.unit; u.onShip = sh; sh.possessed = true; this.g.setTask(sh, { type: 'idle' }); sh.path = null; this.yaw = u.yaw = sh.yaw; this.pitch = Math.min(this.pitch, -.12); this.snap = true; // (he looks out over the bow)
    this.camDist0 = this.camDist; this.camDist = Math.max(this.camDist, 6.5); this.a.toast(`You steer the ${sh.d.name}: ${this.a.isTouch ? 'push the stick forward to sail, sideways to turn' : 'W and S to sail, A and D to turn, G to go ashore'}.`, 4); this.a.sfx?.('knock');
  }
  getOff(sh) { const u = this.unit; u.onShip = null; u.yOver = null; sh.possessed = false; sh.speedNow = 0; if (this.camDist0) { this.camDist = this.camDist0; this.camDist0 = 0; } }
  disembark(quiet) {
    const u = this.unit, sh = u.onShip; if (!sh) return false;
    const p = this.landNear(sh); if (!p) { if (!quiet) this.a.toast('Sail closer to the shore to step off.', 2); return false; }
    this.getOff(sh); u.x = p.x; u.z = p.z; this.snap = true; return true;
  }
  /** Walk through the open door of one of your buildings to go inside (or press Go inside anywhere along its walls). */
  autoEnter(dx, dz) {
    const u = this.unit, g = this.g; if (g.time < (this.noEnterT || 0) || g.time - (u.hitT ?? -9) < 4 || u.d.horse || u.d.cls === 'siege' || u.d.cls === 'monster') return;
    for (const b of g.blds) {
      if (!b.alive || !b.built || b.team !== u.team || !ENTERABLE[b.type] || b.d.sky || g.edgeDist(u, b) > 1.3) continue;
      const ry = b.mesh.rotation.y, s = b.size / 2, fx = Math.sin(ry), fz = Math.cos(ry); if (dx * fx + dz * fz > -.6) continue; // walking straight at the front
      if (Math.hypot(u.x - (b.x + fx * s), u.z - (b.z + fz * s)) < 1.5) { this.enterRoom(b); return; }
    }
  }
  /** Step through the door into a lit, furnished room (rooms.js). It opens once it is built, a blink later. */
  enterRoom(b) {
    if (this.room) return; for (const x of this.ghosts) this.ghost(x, false); this.ghosts.clear(); this.vx = this.vz = 0; this.lunge = this.target = null; this.queued = 0; this.mark.visible = false;
    this.room = this.a.rooms.enter(b); this.a.sfx?.('knock'); this.roomsSeen = (this.roomsSeen || 0) + 1; this.a.toast(`Inside the ${ENTERABLE[b.type]}.` + (this.roomsSeen < 3 ? ` ${this.a.isTouch ? 'Tap Go outside' : 'Press G'} or walk through the door to leave.` : ''), this.roomsSeen < 3 ? 3 : 2);
  }
  /** Out again, in front of the door. thrown: the house is coming down or no longer yours; he looks back at it. */
  exitRoom(walkOut, thrown) {
    const r = this.room; if (!r) return; const u = this.unit;
    this.a.rooms.leave(this, thrown); this.room = null; if (u) { u.yOver = null; u.indoors = false; } this.noEnterT = this.g.time + 1.2;
    if (u && walkOut !== false) { const s = r.b.size / 2 + (thrown ? 3.2 : .9), wx = r.b.x + Math.sin(r.ry) * s, wz = r.b.z + Math.cos(r.ry) * s, p = nearestWalkable(wx, wz, 6) || { x: wx, z: wz }; u.x = p.x; u.z = p.z; u.yaw = this.yaw = thrown ? Math.atan2(r.b.x - p.x, r.b.z - p.z) : r.ry; this.pitch = thrown ? .06 : -.12; this.vx = this.vz = 0; this.snap = true; }
  }
  toggleMount() {
    const u = this.unit; if (!u || !u.d.hero || u.onShip || this.room || u.blow || u.cast) return;
    if (this.g.setMount(u, !u.d.horse)) { this.a.fx?.dust(u.x, u.y, u.z, 10, 1.2); this.a.sfx?.('thud'); this.a.toast(u.d.horse ? 'Mounted! Faster, and you strike from the saddle.' : 'Dismounted.', 2); }
  }
  /** Buildings between the camera and you turn to faint glass, so a wall never hides your own hero. */
  ghost(b, on) {
    if (!b.mesh) return; if (!ghostMat) ghostMat = new THREE.MeshBasicMaterial({ color: 0xcdbb98, transparent: true, opacity: .07, depthWrite: false });
    b.mesh.traverse(o => { if (!o.isMesh) return; if (on) { if (!o.userData.solid) { o.userData.solid = o.material; o.material = ghostMat; } } else if (o.userData.solid) { o.material = o.userData.solid; o.userData.solid = null; } });
  }
  /** Which buildings stand in the way of the camera (its place and yours known)? */
  seeThrough(from, to) {
    const g = this.g, L = from.distanceTo(to), dx = (to.x - from.x) / L, dy = (to.y - from.y) / L, dz = (to.z - from.z) / L, hit = this._hit || (this._hit = new Set()); hit.clear();
    if (!this.first && !this.room) for (const b of g.blds) {
      if (!b.alive || !b.mesh?.visible) continue; const r = b.size * .75 + 2, mx = b.x - from.x, mz = b.z - from.z; if (mx * mx + mz * mz > (r + L) ** 2) continue;
      if (!b.box || b.boxAt !== b.mesh) { b.box = new THREE.Box3().setFromObject(b.mesh).expandByScalar(-.12); b.boxAt = b.mesh; } const B = b.box; let t0 = 0, t1 = L - .7; // the line from your head to the camera against the building's box
      for (const [p, d, lo, hi] of [[from.x, dx, B.min.x, B.max.x], [from.y, dy, B.min.y, B.max.y], [from.z, dz, B.min.z, B.max.z]]) { if (Math.abs(d) < 1e-6) { if (p < lo || p > hi) t1 = -1; continue; } const a = (lo - p) / d, c = (hi - p) / d; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c)); }
      if (t1 > t0) hit.add(b);
    }
    for (const b of hit) if (!this.ghosts.has(b)) { this.ghost(b, true); this.ghosts.add(b); } for (const b of this.ghosts) if (!hit.has(b)) { this.ghost(b, false); this.ghosts.delete(b); }
  }

  // ---------- shooting ----------
  // Auto aim (the usual way): somebody near is always marked, all round you; Shoot turns you to him. A tap on an enemy, or a look at him, picks him.
  // Aiming by hand: hold Shoot and slide to aim, let go and the arrow flies exactly where the cross points (rifles and flames fire as long as you hold).
  /** You are somebody who shoots, on your own feet: archers, wizards, riflemen, siege engines; not ships and healers. */
  get shooter() { const u = this.unit; return !!u && u === this.fighter && !!u.d.ranged && !u.d.ship && !u.d.heal; }
  get manual() { return !!this.a.settings?.manual && this.shooter; }
  get draws() { const d = this.unit?.d; return this.manual && !d.rifle && !d.flame; } // (he draws while you hold, and lets fly when you let go)
  toggleAim() {
    if (!this.shooter) return; const m = !this.a.settings.manual, touch = this.a.isTouch; this.a.setSetting('manual', m); this.locked = null; this.holding = false; this.queued = 0; this.a.sfx?.('click');
    this.a.toast(!m ? `Auto aim: ${touch ? 'Shoot finds the enemy. Tap an enemy to pick him.' : 'a click finds the enemy.'}` : this.draws ? `Manual aim: hold ${touch ? 'Shoot, slide your thumb' : 'the button, move the mouse'} to aim, let go to shoot.` : `Manual aim: hold ${touch ? 'Shoot and slide your thumb' : 'the button and move the mouse'}.`, 4);
  }
  /** Shoot or Strike is pressed (true) or let go. */
  trigger(on) {
    const was = this.holding; this.holding = on; if (!on) this.sliding = false;
    if (this.draws ? !on && was : on) this.strike();
  }
  far(e) { const u = this.unit; return e.kind === 'bld' ? Math.max(0, this.g.edgeDist(u, e)) : Math.hypot(e.x - u.x, e.z - u.z) - (e.d?.rad ?? e.r ?? .5); }
  inSight(e) { return Math.abs(angDiff(this.yaw, Math.atan2(e.x - this.unit.x, e.z - this.unit.z))) < .45; }
  /** Auto aim: whom you picked, whom you are looking at right now, or whoever is the greatest worry round you. */
  autoAim() {
    const u = this.unit, g = this.g, R = u.d.rng + 4, near = this.findTarget(), foe = e => e.alive && e.team !== u.team && !e.boarded && !e.fowHidden && !e.indoors, L = this.locked;
    if (L && foe(L) && this.far(L) <= R) return L; this.locked = null; if (this.lookT > 0 && near) return near;
    let best = null, bs = -1e9; const see = (e, k) => { const d = this.far(e); if (d > R) return; const s = -d / R + (this.inSight(e) ? .35 : 0) + (e === this.target ? .4 : 0) + k; if (s > bs) { bs = s; best = e; } };
    g.unitsNear(u.x, u.z, R + 3, e => { if (foe(e)) see(e, e.task?.t === u ? .5 : e.d.dmg > 0 ? 0 : -.4); }); for (const a of animals) if (a.alive && a.hp > 0 && a.angry === u) see(a, .5);
    return best && !(u.d.vsBld && near?.kind === 'bld') ? best : near;
  }
  /** Aiming by hand: what the middle of the picture points at: { x, y, z, t: who or which building (or null) }. */
  sight() {
    const u = this.unit, cam = this.a.camera, R = u.d.rng + 4; cam.getWorldDirection(_a); const back = this.first ? .4 : Math.max(0, (u.x - cam.position.x) * _a.x + (this.piv.y - cam.position.y) * _a.y + (u.z - cam.position.z) * _a.z) + .7;
    const from = cam.position.clone().addScaledVector(_a, back), to = from.clone().addScaledVector(_a, R), h = this.g.meets(u.team, from, to, true); if (h) return h;
    const x = clamp(to.x, 1, N - 1), z = clamp(to.z, 1, N - 1); return { x, y: heightAt(x, z), z, t: null, far: true }; // (too far: it comes down there)
  }
  /** A quick tap on the picture: this enemy, please (auto aim). */
  pick(x, y) {
    if (!this.shooter || this.manual || this.room) return; const u = this.unit, R = u.d.rng + 4; let best = null, bd = 46;
    const see = (e, h) => { if (!e.alive || e.team === u.team || e.boarded || e.fowHidden) return; _a.set(e.x, (e.y ?? 0) + h + (e.air || 0), e.z).project(this.a.camera); if (_a.z > 1) return; const d = Math.hypot((_a.x + 1) / 2 * innerWidth - x, (1 - _a.y) / 2 * innerHeight - y); if (d < bd) { bd = d; best = e; } };
    for (const e of this.g.units) see(e, 1); if (!best) { bd = 80; for (const b of this.g.blds) see(b, 1.5); } if (!best) return;
    if (this.far(best) > R) { this.a.toast('Too far away: go closer.', 1.5); return; } this.locked = this.target = best; this.a.sfx?.('click');
  }

  // ---------- fighting ----------
  /** The enemy your next blow or shot will hit (marked with a red ring). yaw = the way you mean: where you look, or where you push the stick. */
  findTarget(yaw = this.yaw) {
    const u = this.fighter, g = this.g; if (!u || !u.alive || (u.d.ship && !(u.d.dmg > 0))) return null;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), ranged = u.d.ranged || u.d.ship, maxD = ranged ? u.d.rng + 4 : u.d.rng + (this.running ? 4.6 : 1.9), first = this.first && yaw === this.yaw;
    const eye = u.d.ship || u.d.fly ? this.piv.y : (u.yOver ?? groundY(u.x, u.z)) + 1.62 * u.scale * (u.d.horse ? 1.55 : 1), tp = Math.tan(this.pitch); let best = null, bs = -1e9;
    // 3rd person: whoever is nearest to straight ahead. 1st person: what the crosshair is on (its body is a foot-to-top line),
    // so you hit what you look at, and looking down picks the sheep at your feet, not the soldier behind it
    const see = (e, rad, y, h, bias) => {
      const dx = e.x - u.x, dz = e.z - u.z, l = Math.hypot(dx, dz) || 1, d = l - rad; if (d > maxD || (!ranged && d < 3 && g.walled(u, e))) return; // (no sword reaches through a wall)
      const dot = (dx * fx + dz * fz) / l; if (dot < (ranged ? .9 : first ? .55 : d < 1.6 ? .1 : .5)) return;
      let sc = dot * 2 - d / maxD * (ranged ? 1 : 1.6) + bias; if (e === this.target) sc += .25; // don't flicker between two that are equally good
      if (first) { const ah = Math.max(0, Math.acos(Math.min(1, dot)) - Math.atan2(rad, l)), av = Math.atan2(clamp(eye + tp * l, y, y + h) - eye, l) - this.pitch; sc = -Math.hypot(ah, av) * 4 - d / maxD + bias * .3; }
      if (sc > bs) { bs = sc; best = e; }
    };
    for (const e of g.units) if (e.alive && e.team !== u.team && !e.boarded && !e.fowHidden) see(e, e.d.rad, e.y + (e.air || 0), 1.8 * e.scale * (e.d.horse ? 1.4 : 1), 0);
    const men = best && !u.d.vsBld;
    for (const a of animals) if (a.alive && a.hp > 0) see(a, a.r || .5, a.y ?? heightAt(a.x, a.z), a.farm === 'sheep' || a.sp === 'fox' ? .7 : 1.3, a.angry === u ? 0 : -.5); // an enemy comes before a cow
    // buildings: the one you face, measured to its body (the middle of a big one may be well aside). Soldiers come first, except for siege engines; a cow standing beside the house doesn't
    if (!men) for (const b of g.blds) {
      const d = b.alive && b.team !== u.team && !b.fowHidden ? Math.max(0, g.edgeDist(u, b)) : 99; if (d >= (ranged ? maxD : u.d.rng + 1.2)) continue;
      const dx = b.x - u.x, dz = b.z - u.z, off = Math.max(0, Math.acos(clamp((dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1), -1, 1)) - Math.atan2(b.size / 2, d + b.size / 2)); if (off > (ranged ? .45 : .6)) continue;
      const bias = u.d.vsBld ? .6 : -.4, sc = (first ? -off * 4 - d / maxD + bias * .3 : Math.cos(off) * 2 - d / maxD * (ranged ? 1 : 1.6) + bias) + (b === this.target ? .25 : 0); if (sc > bs) { bs = sc; best = b; }
    }
    return best;
  }
  /** A blow: the next one of the combo, a leap when running at an enemy, a kick out of the block. A tap that comes a little early is remembered. */
  strike(kind) {
    const u = this.fighter, g = this.g, t = this.target, man = this.manual; if (!u || !u.alive || this.room) return; this.queued = 0; const ship = !!u.d.ship;
    if (this.shooter && !man) { this.swingT = .7; if (t && !this.inSight(t)) this.lookT = 0; }
    if ((u.d.ranged || ship) && !t && !man) { if (g.time - (this.noAimT ?? -9) > 4) { this.noAimT = g.time; this.a.toast(ship ? 'Nothing in your sights: aim at an enemy or an animal.' : 'No enemy in range.', 1.5); } return; }
    const far = !t ? 99 : t.kind === 'bld' ? g.edgeDist(u, t) : dist(t, u) - (t.d?.rad ?? t.r ?? .5); if (!kind) kind = u.blocking ? 'kick' : this.running && t && t.kind !== 'bld' && far > u.d.rng + .9 && far < 6 ? 'leap' : null;
    const P = man ? this.sight() : null, m = P ? g.povStrike(u, kind, null, P.x, P.y, P.z) : g.povStrike(u, kind, t); if (!m) { this.queued = performance.now(); return; } if (ship) return;
    this.faceT = .7; const wind = u.blow ? u.blow.at - g.time : .2;
    if (t && m !== 'shot' && m !== 'heal') { // step into the blow, and turn to face the one aimed at (in 1st person the view stays where you aim it)
      const dx = t.x - u.x, dz = t.z - u.z, d = Math.hypot(dx, dz) || 1, gap = Math.min(far - u.d.rng * .75, m === 'leap' ? 4.6 : 1.1);
      if (gap > .05) this.lunge = { x: dx / d * gap / wind, z: dz / d * gap / wind, t: wind };
      if (!this.first) this.turnTo = { yaw: Math.atan2(dx, dz), t: .3 }; else u.yaw = this.yaw;
    } else if (!this.first) u.yaw += angDiff(u.yaw, t && this.shooter && !man ? Math.atan2(t.x - u.x, t.z - u.z) : this.yaw) * .6;
  }
  /** A quick step aside: where you push the stick, or backwards. */
  dodge() {
    const u = this.unit; if (!u?.alive || u.onShip || this.room) return; const { x, y } = this.wish(), l = Math.hypot(x, y), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), [mx, my] = l > .25 ? [x, y] : [0, -1];
    if (this.g.povDodge(u, fx * my - fz * mx, fz * my + fx * mx)) { this.lunge = this.turnTo = null; this.queued = 0; }
  }
  /** What the keys and the stick ask for: x = right, y = forward (length at most 1). */
  wish() {
    const k = this.a.keys; let x = this.stick.x, y = this.stick.y; if (k.KeyW || k.ArrowUp) y += 1; if (k.KeyS || k.ArrowDown) y -= 1; if (k.KeyD) x += 1; if (k.KeyA) x -= 1;
    const l = Math.hypot(x, y); return l > 1 ? { x: x / l, y: y / l } : { x, y };
  }
  /** Your side's fighting troops for an order. who: 'near' (within 30 m) | 'all' | 'arch' | 'foot' | 'cav' (those three: within 70 m). */
  troops(who) {
    const u = this.unit;
    return this.g.units.filter(e => e.alive && e.team === u.team && e !== u && !e.possessed && !e.routed && !e.boarded && !e.d.hero && !e.d.ship && e.d.dmg > 0 && e.type !== 'peasant' &&
      (who === 'all' || dist(e, u) < (who === 'near' ? 30 : 70)) && (who === 'arch' ? e.d.ranged && e.d.cls !== 'siege' : who === 'foot' ? !e.d.ranged && !e.d.horse && e.d.cls !== 'siege' : who === 'cav' ? !!e.d.horse : true));
  }
  /** Whom an order to attack is about: the one you are fighting, or else the enemy you look at, however far (your sword is short, your voice is not). */
  ahead() {
    const u = this.unit, t = this.target, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); if (t && !t.animal) return t; let best = null, bs = .88;
    for (const L of [this.g.units, this.g.blds]) { for (const e of L) if (e.alive && e.team !== u.team && !e.boarded && !e.fowHidden) { const dx = e.x - u.x, dz = e.z - u.z, d = Math.hypot(dx, dz) || 1, s = (dx * fx + dz * fz) / d - d * .002; if (d < 45 && s > bs) { bs = s; best = e; } } if (best) break; }
    return best;
  }
  /** An order from the hero view to the chosen troops (`this.who`): follow | guard | attack | charge | hold. */
  order(what) {
    const u = this.unit, g = this.g; if (!u || !u.alive) return;
    const who = this.who || 'near', list = this.troops(who).sort((a, b) => dist(a, u) - dist(b, u)).slice(0, 80), n = list.length;
    const many = { near: 'soldiers nearby', all: 'soldiers', arch: 'archers', foot: 'foot soldiers', cav: 'riders' }[who], name = n === 1 ? many.replace(/s( |$)/, '$1') : many;
    if (!n) { this.a.toast(`No ${many} to command.`, 2); return; }
    const t = what === 'attack' ? this.ahead() : this.target;
    if (what === 'attack' && !t) { this.a.toast('Look at an enemy first, then order the attack.', 2); return; }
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
    const u = this.unit; if (!u?.alive) return;
    const g = this.g, afloat = !!(u.onShip || u.d.ship), can = e => e.alive && e !== u && e !== u.onShip && e.team === u.team && e.type !== 'peasant' && e.type !== 'fishboat' && !e.boarded && !!e.d.ship === afloat; // (from a ship: your other ships)
    if (this.followers.some(f => f.alive && f.task.type === 'follow' && f.task.leader === u)) {
      for (const f of this.followers) if (f.alive && f.task.type === 'follow') g.setTask(f, { type: 'idle' });
      this.followers = []; this.a.toast('Your troops hold their ground.', 2);
    } else {
      const sel = this.a.sel.filter(e => e.kind === 'unit' && can(e));
      const near = sel.length ? sel : g.units.filter(e => can(e) && dist(e, u) < 30);
      near.sort((a, b) => dist(a, u) - dist(b, u));
      this.followers = near.slice(0, 40);
      this.followers.forEach((f, i) => {
        const row = Math.floor(i / 6) + 1, col = (i % 6) - 2.5;
        g.setTask(f, { type: 'follow', leader: u, off: { a: Math.atan2(col * 1.2, row * 1.4), d: Math.hypot(col * 1.2, row * 1.4) } });
      });
      this.a.toast(this.followers.length ? `${this.followers.length} ${afloat ? 'ship' : 'soldier'}${this.followers.length > 1 ? 's rally' : ' rallies'} to you!` : `No ${afloat ? 'ships' : 'soldiers'} nearby to follow you.`, 2);
    }
    this.updateFollowBtn();
  }
  updateFollowBtn() { document.getElementById('bFollow').classList.toggle('on', this.followers.length > 0); }


  // ---------- every frame ----------
  update(dt) {
    const u = this.unit, g = this.g, keys = this.a.keys; if (!u) return; { const r = this.room, b = r?.b; if (r && (!b.alive || b.team !== u.team)) { this.exitRoom(true, true); this.a.toast(b.alive ? `The ${ENTERABLE[b.type]} is no longer yours: you are outside again.` : `The ${ENTERABLE[b.type]} came down! You got out just in time.`, 4); } this.a.rooms.step(this, dt); } const T = g.time, sh = u.onShip || (u.d.ship ? u : null), turnK = dt * 2.4, yaw0 = this.yaw, pitch0 = this.pitch;
    if (keys.ArrowLeft || keys.KeyQ) this.yaw += turnK; if (keys.ArrowRight || keys.KeyE) this.yaw -= turnK;
    if (keys.KeyZ || keys.PageUp) this.pitch = clamp(this.pitch + dt * 1.2, -1.2, .9); if (keys.KeyX || keys.PageDown) this.pitch = clamp(this.pitch - dt * 1.2, -1.2, .9);
    const { x: mx, y: my } = this.wish(), len = Math.hypot(mx, my), fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), wx = fx * my - fz * mx, wz = fz * my + fx * mx; // (wx, wz: the way you want to go)
    const sprint = keys.ShiftLeft || keys.ShiftRight || Math.hypot(this.stick.x, this.stick.y) > .95; this.running = sprint && len > .3 && !u.blocking;
    setBlock(g, u, (this.blockHeld || keys.KeyC || keys.KeyB) && !u.onShip && !this.room); // guard up: blows from the front glance off, but you walk slowly
    const t = this.target, foe = t && t.kind === 'unit' && t.alive && dist(t, u) < 6.5 && !u.d.ranged && !u.d.horse, stance = foe && !this.running && (u.blocking || T - (u.hitT ?? -9) < 4 || T - (u.blowT ?? -9) < 4 || dist(t, u) < 4); // squared up to an enemy: you circle him instead of turning your back
    let pace = u.blocking ? .45 : u.blow || u.cast ? .55 : this.running ? 1.45 : 1; if (stance && !u.blow && !u.blocking) { const a = len > .1 ? Math.abs(angDiff(Math.atan2(t.x - u.x, t.z - u.z), Math.atan2(wx, wz))) : 0; pace *= a > 2.2 ? .7 : a > .9 ? .85 : 1; }
    if (u.dash) { this.vx = this.vz = 0; this.lunge = this.turnTo = null; } // (rushing at somebody: champions.js moves him)
    const sp = u.dash ? 0 : u.d.spd * pace * len * (u.stunT > T ? 0 : 1) * (u.alive ? 1 : 0) * (u.hasteT > T ? 1.3 : 1); let moved = false; // (ice slows him in Game.step, like everybody)
    if (sh?.alive) { // steering a ship, from its deck or as the ship itself
      const L = SHIP_LEN[sh.type] || 4, v = sh.d.spd * (my > 0 ? my : my * .4) * dt, dry = aground(sh, sh.x, sh.z, sh.yaw); let turn = -mx * dt * .9 * (my < 0 ? -1 : 1); if (turn && aground(sh, sh.x, sh.z, sh.yaw + turn) > dry) turn = 0; sh.yaw += turn; this.yaw += turn;
      const sx = Math.sin(sh.yaw) * v, sz = Math.cos(sh.yaw) * v, ok = v && aground(sh, sh.x + sx, sh.z + sz, sh.yaw) <= dry && g.step(sh, sx, sz); sh.speedNow = ok ? Math.abs(v) / (dt || 1) : 0; if (sh !== u) { u.x = sh.x - Math.sin(sh.yaw) * L * .14; u.z = sh.z - Math.cos(sh.yaw) * L * .14; u.speedNow = 0;
      u.yOver = deckY(sh) + Math.sin(T * 1.6 + sh.id) * .04; }
    } else {
      // a body has weight: it takes a moment to get going and a shorter one to stop
      const ux = len > .01 ? wx / len * sp : 0, uz = len > .01 ? wz / len * sp : 0, k = 1 - Math.exp(-dt * (len > .01 ? 11 : 15)); this.vx += (ux - this.vx) * k; this.vz += (uz - this.vz) * k; let vx = this.vx, vz = this.vz;
      if (this.lunge) { vx = vx * .3 + this.lunge.x; vz = vz * .3 + this.lunge.z; if ((this.lunge.t -= dt) <= 0) this.lunge = null; } // stepping into a blow
      if (u.dodgeT > T) { const q = Math.min(1, (u.dodgeT - T) / DODGE.time * 1.6); vx = u.dashX * DODGE.speed * q; vz = u.dashZ * DODGE.speed * q; }
      if (u.d.horse && !this.room) { // a horse is long: its head stops short of a wall instead of going through it, and it turns along it
        const wk = g.walkFor(u), l = 1.25 / (Math.hypot(vx, vz) || 1), wall = (x, z) => { const cx = u.x + x * l | 0, cz = u.z + z * l | 0; return !!bldAt[cz * N + cx] && !wk(cx, cz); };
        if (wall(vx, vz)) { if (!wall(vx, 0)) vz = 0; else if (!wall(0, vz)) vx = 0; else vx = vz = 0; }
      }
      const v = Math.hypot(vx, vz), x0 = u.x, z0 = u.z;
      if (this.room) { // walking around inside a building
        const r = this.room; if (v > .05 && r.ready) { moved = r.walk(vx * .7 * dt, vz * .7 * dt); if (moved === 'out') this.exitRoom(true); else r.put(u); }
      } else if (v > .05 && u.alive) { moved = u.d.fly ? (u.x = clamp(u.x + vx * dt, 2, N - 2), u.z = clamp(u.z + vz * dt, 2, N - 2), true) : g.step(u, vx * dt, vz * dt); if (!moved) this.vx = this.vz = 0; if (!u.d.ship && len > .3) this.autoEnter(wx / len, wz / len); }
      if (!u.dash) u.speedNow = !moved ? 0 : this.room ? v * .7 : Math.min(v, Math.hypot(u.x - x0, u.z - z0) / (dt || 1)); // (the legs go as fast as he really gets along: pushing against a wall he stands)
    }
    if (u.onShip && !u.onShip.alive) this.getOff(u.onShip); if (this.camDist0 && !u.onShip) { this.camDist = this.camDist0; this.camDist0 = 0; } // his ship is gone (Game.kill lets him go): the view comes in again
    const man = this.manual, auto = this.shooter && !man, busy = this.holding || this.faceT > 0 || this.swingT > 0; this.lookT = Math.max(0, (this.lookT || 0) - dt); this.swingT = Math.max(0, (this.swingT || 0) - dt);
    u.aimHold = !!(u.d.ranged && (man ? busy : auto ? t && (busy || this.inSight(t)) : t)); this.aimK = (this.aimK || 0) + ((this.draws && this.holding ? 1 : 0) - (this.aimK || 0)) * Math.min(1, dt * 9);
    // which way he faces: where you look (1st person, aiming, right after a blow), at the enemy he is squared up to, or simply where he walks
    this.faceT = Math.max(0, (this.faceT || 0) - dt);
    if (this.turnTo) { u.yaw += angDiff(u.yaw, this.turnTo.yaw) * Math.min(1, dt * 18); if ((this.turnTo.t -= dt) <= 0) this.turnTo = null; }
    else if (u.alive && !(u.dodgeT > T) && !u.dash && sh !== u) { const want = auto && t && u.aimHold ? Math.atan2(t.x - u.x, t.z - u.z) : this.first || u.onShip || (u.d.ranged && !auto && (t || busy)) ? this.yaw : stance ? Math.atan2(t.x - u.x, t.z - u.z) : u.blocking || this.faceT > 0 ? this.yaw : moved && len > .1 ? Math.atan2(wx, wz) : u.yaw; u.yaw += angDiff(u.yaw, want) * Math.min(1, dt * (stance ? 14 : 11)); }
    // auto aim: while you shoot the view swings to him, unless you are looking round yourself
    if (auto && t?.alive && u.alive && !this.room && !(this.lookT > 0) && (this.holding || this.swingT > 0)) {
      const dx = t.x - u.x, dz = t.z - u.z, k = Math.min(1, dt * 7); this.yaw += clamp(angDiff(this.yaw, Math.atan2(dx, dz)), -1.3, 1.3) * k;
      if (this.first) this.pitch += (clamp(Math.atan2((t.y ?? heightAt(t.x, t.z)) + 1.1 + (t.air || 0) - this.piv.y, Math.hypot(dx, dz) || 1), -1.2, .9) - this.pitch) * k; else if (t.air > 2) this.pitch += (.12 - this.pitch) * k;
    }
    // on a phone the view helps along: it swings gently toward the way you run, and keeps an enemy you are fighting in the picture
    if (this.a.isTouch && !this.look && !this.sliding && !(this.shooter && busy) && !this.first && u.alive && !sh && !this.room) { if (stance) this.yaw += clamp(angDiff(this.yaw, Math.atan2(t.x - u.x, t.z - u.z)), -1, 1) * dt * 1.9; else if (len > .3 && my > -.5) this.yaw -= mx * dt * .75; }
    this.camera(dt); if (this.room?.ready) this.a.rooms.update(this, dt); this.view.yaw = this.yaw; this.view.pitch = this.pitch; this.view.first = this.first;
    const aim = !this.first && !u.d.ranged && len > .4 ? Math.atan2(wx, wz) : this.yaw; this.aimAt = man && !this.room && u.alive ? this.sight() : null; if (this.aimAt) this.target = this.aimAt.t; else if (auto && !this.room) this.target = u.alive ? this.autoAim() : null; else this.target = this.room ? null : this.findTarget(aim) || (aim !== this.yaw ? this.findTarget() : null);
    { const o = this.target; if (o && !this.first) { const r = o.kind === 'bld' ? o.size * .75 : (o.d?.rad ?? o.r ?? .5) * 1.6 + .2; this.mark.position.set(o.x, heightAt(o.x, o.z) + .07, o.z); this.mark.scale.setScalar(r / .6); this.mark.visible = true; } else this.mark.visible = false; }
    const f = this.fighter; if (f?.alive && f.cd <= 0 && !f.blow && !f.cast && ((this.holding && !this.draws) || (this.queued && performance.now() - this.queued < (this.draws ? 1100 : 350)))) this.strike();
    this.held.update(dt, u, this.first && !sh, angDiff(yaw0, this.yaw), this.pitch - pitch0); this.a.pvh?.update(dt);
  }
  camera(dt) {
    if (this.room?.ready) return this.room.look(this, dt);
    const u = this.unit, cam = this.a.camera, sc = u.scale * (u.d.horse ? 1.55 : u.d.beast && !u.d.fly ? .72 : 1), first = this.first && u.alive, sh = u.onShip || (u.d.ship ? u : null), base = u.d.ship ? WL + .6 * u.scale : u.d.fly ? u.y + (u.air || 5) - .6 : u.yOver ?? groundY(u.x, u.z);
    if (!u.alive) { this.fell += dt; this.yaw += dt * .22; this.pitch += (-.5 - this.pitch) * Math.min(1, dt * 1.2); } // fallen: the camera draws back and circles slowly
    const cp = Math.cos(this.pitch); _d.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp); const duck = u.dodgeT > this.g.time ? .22 : 0;
    _h.set(u.x, base + (u.alive ? 1.62 * sc - (first ? duck : 0) : .7), u.z); // the pivot follows him softly, the view turns at once
    const at = first && sh && BOW[sh.type]; if (at) { const L = SHIP_LEN[sh.type] || 4, s = Math.sin(sh.yaw), c = Math.cos(sh.yaw); _h.set(sh.x + s * L * at[0] - c * at[2], (u.yOver ?? deckY(sh)) + 1.62 + at[1], sh.z + c * L * at[0] + s * at[2]); }
    if (this.snap) { this.piv.copy(_h); this.snap = false; } else { const k = 1 - Math.exp(-dt * (first ? 45 : 14)), ky = 1 - Math.exp(-dt * (first ? 22 : 9)); this.piv.x += (_h.x - this.piv.x) * k; this.piv.z += (_h.z - this.piv.z) * k; this.piv.y += (_h.y - this.piv.y) * ky; }
    this.fovK = (this.fovK || 0) + ((this.running && Math.hypot(this.vx, this.vz) > u.d.spd ? 1 : 0) - (this.fovK || 0)) * Math.min(1, dt * 4); this.a.setFov?.((first ? FOV.first : FOV.third) + this.fovK * 5 - (this.aimK || 0) * 15);
    if (first) { this.bob = (this.bob || 0) + (u.speedNow || 0) * dt * 2.1; const b = Math.min(1, (u.speedNow || 0) / 5); _w.copy(this.piv).addScaledVector(_d, .22); _w.y += -Math.abs(Math.cos(this.bob)) * .035 * b; cam.position.copy(_w); cam.lookAt(_w.add(_d)); FOW.cut.value.w = 0; this.seeThrough(this.piv, cam.position); return; }
    const want = (sh ? Math.max(this.camDist, (SHIP_LEN[sh.type] || 4) * 1.3 + 3) : this.camDist * (1 - .3 * (this.aimK || 0)) * (u.d.fly ? (u.d.melee ? 2 : 2.9) : u.d.cls === 'siege' ? 1.35 : u.d.horse ? 1.25 : Math.max(1, u.scale * .85))) + (u.alive ? 0 : 2), L = this.dist = this.dist === undefined ? want : this.dist + (want - this.dist) * Math.min(1, dt * 6);
    // over his right shoulder, so that he never covers what he is fighting
    const side = sh ? 0 : .5 * Math.min(1, L / 4) * sc; _w.copy(this.piv).addScaledVector(_d, -L); _w.x -= Math.cos(this.yaw) * side; _w.z += Math.sin(this.yaw) * side; _w.y += .32 + L * .045; _w.y = Math.max(_w.y, heightAt(_w.x, _w.z) + .45, sh ? WL + 1.2 : -99);
    cam.position.copy(_w); const gap = _w.distanceTo(this.piv); _h.copy(this.piv); _h.x -= Math.cos(this.yaw) * side; _h.z += Math.sin(this.yaw) * side; _h.y += .2; cam.lookAt(_h.addScaledVector(_d, 6));
    this.seeThrough(this.piv, cam.position); const C = FOW.cut.value; C.set(this.piv.x, this.piv.y - .3, this.piv.z, Math.min(1.5, gap * .28)); // leaves in between are thinned out
  }
  act() { const a = this.action(); if (a) a.run(); }
  turn(dxPx, dyPx, k) { k *= (this.a.settings?.look || 1) * (1 - .45 * (this.aimK || 0)); if (Math.abs(dxPx) + Math.abs(dyPx) > .8) { this.lookT = 1.1; this.locked = null; } if (this.a.isTouch) k *= Math.min(1.3, Math.max(.7, 900 / innerWidth)); this.yaw -= dxPx * k; this.pitch = clamp(this.pitch - dyPx * k * .8, -1.2, .9); }

  // ---------- fingers, mouse and trackpad ----------
  // Touch: left thumb moves, right thumb looks, two fingers on the right zoom. Mouse: the first click takes hold of the pointer
  // (Esc lets go): then moving looks, left strikes, right blocks. Where that isn't possible, dragging looks and a click strikes.
  down(e) {
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement) { if (e.button === 0) this.trigger(true); else if (e.button === 2) this.blockHeld = true; return; }
      this.drag = { x: e.clientX, y: e.clientY, btn: e.button, moved: 0 }; if (e.button === 0) this.lockMouse(); return;
    }
    if (e.clientX < innerWidth * .45 && !this.joy) {
      this.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, at: performance.now() }; this.joyEl.style.left = e.clientX + 'px'; this.joyEl.style.top = e.clientY + 'px';
      this.joyEl.classList.remove('hide'); this.knob.style.transform = ''; this.joyIdle.classList.add('hide');
    } else if (!this.look) this.look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, at: performance.now() };
    else if (!this.pinch && e.clientX > innerWidth * .45) this.pinch = { id: e.pointerId, x: e.clientX, y: e.clientY, d: Math.hypot(e.clientX - this.look.x, e.clientY - this.look.y), from: this.camDist };
  }
  move(e) {
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement) { if (Math.abs(e.movementX) < 300 && Math.abs(e.movementY) < 300) this.turn(e.movementX, e.movementY, .0025); } // (browsers sometimes report one wild jump)
      else if (this.drag) { const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y; this.drag.moved += Math.abs(dx) + Math.abs(dy); this.drag.x = e.clientX; this.drag.y = e.clientY; this.turn(dx, dy, .005); }
      return;
    }
    if (this.joy && e.pointerId === this.joy.id) {
      let dx = e.clientX - this.joy.x0, dy = e.clientY - this.joy.y0; const d = Math.hypot(dx, dy); if (d > JOY_R) { dx *= JOY_R / d; dy *= JOY_R / d; }
      this.knob.style.transform = `translate(${dx}px,${dy}px)`; const v = Math.min(1, d / JOY_R), k = v < .12 ? 0 : (v - .12) / .88 / (v || 1); this.stick.x = dx / JOY_R * k; this.stick.y = -dy / JOY_R * k; // (a small dead spot in the middle)
      return;
    }
    const P = this.pinch; if (P && (e.pointerId === P.id || e.pointerId === this.look?.id)) {
      const o = e.pointerId === P.id ? P : this.look; o.x = e.clientX; o.y = e.clientY; const d = Math.hypot(P.x - this.look.x, P.y - this.look.y); if (!this.first && P.d > 20) this.camDist = clamp(P.from * P.d / Math.max(20, d), NEAR, FAR);
    } else if (this.look && e.pointerId === this.look.id) { this.turn(e.clientX - this.look.x, e.clientY - this.look.y, .0055); this.look.x = e.clientX; this.look.y = e.clientY; }
  }
  up(e) {
    if (e.pointerType === 'mouse') {
      if (e.button === 0 && this.holding) this.trigger(false); if (e.button === 2) this.blockHeld = false;
      if (this.drag && this.drag.moved < 5 && this.drag.btn === 0 && e.type === 'pointerup') this.strike(); this.drag = null; // a click (not a drag) strikes
      return;
    }
    for (const o of [this.joy, this.look]) if (o && o.id === e.pointerId && e.type === 'pointerup' && performance.now() - o.at < 280 && Math.hypot(e.clientX - o.x0, e.clientY - o.y0) < 12) this.pick(e.clientX, e.clientY);
    if (this.joy && e.pointerId === this.joy.id) { this.joy = null; this.stick.x = this.stick.y = 0; this.joyEl.classList.add('hide'); this.joyIdle.classList.remove('hide'); }
    if (this.pinch && (e.pointerId === this.pinch.id || e.pointerId === this.look?.id)) { if (e.pointerId === this.look?.id) this.look = { id: this.pinch.id, x: this.pinch.x, y: this.pinch.y }; this.pinch = null; }
    else if (this.look && e.pointerId === this.look.id) this.look = null;
  }
  cancel() { this.drag = this.joy = this.look = this.pinch = null; this.stick.x = this.stick.y = 0; this.holding = this.blockHeld = this.sliding = false; this.queued = this.aimK = this.swingT = this.lookT = 0; this.locked = this.aimAt = null; this.joyEl.classList.add('hide'); if (this.unit && this.a.isTouch) this.joyIdle.classList.remove('hide'); }
  wheel(e) { // vertical scroll or trackpad pinch = zoom; sideways two-finger swipe = turn
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) { this.yaw -= e.deltaX * .004; return; }
    if (!this.first) this.camDist = clamp(this.camDist * Math.exp(e.deltaY * (e.ctrlKey ? .01 : .001)), NEAR, FAR);
  }
  lockMouse() { if (this.a.isTouch || document.pointerLockElement) return; try { this.a.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* not allowed here: dragging still looks around */ } }
}
export { NAME };
