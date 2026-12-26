// The unit you play as (hero view), posed bone by bone on the processor: the legs go the way he really moves while the upper
// body strikes, blocks or aims; he leans into turns, looks where you look, sets his feet on the slope, reels when hit, and his
// blade leaves a trail. Everyone else is posed by the graphics card from ready-made rows (anim.js); this one figure is worth
// the extra work because it fills the screen. Moves and their timing come from duel.js and the unit tables in anim.js.
import * as THREE from 'three';
import { ANIM, LOADED, unitGeo, unitMaterial, shadowMaterial } from './anim.js';
import { sample, bend, nlerp, hasClip } from './rig.js';
import { Cape } from './cape.js';
import { groundY } from './world.js';
import { angDiff, clamp } from './util.js';

const LEGS = { b: ['walk_b', 'run_b'], l: ['walk_l', 'run_l'], r: ['walk_r', 'run_r'] }; // backwards and sideways: the same legs for everybody
const EXTRA = { kick: ['gs_kick', .75, 1.35, 1.7], leap: ['gs_leap', 1.16, 1.95, 1.5] }; // moves any soldier can make in hero view
const BLADE = { greatsword: [.45, 1.42], kingsword: [.45, 1.43], longsword: [.35, .99], gladius: [.28, .75], spear: [1.1, 1.56], halberd: [1.15, 1.9], bigaxe: [.6, 1.1], axe: [.45, .85], hammer: [.2, .45] }; // where along the weapon the trail starts and ends
const step01 = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const V = () => new THREE.Vector3(), Qn = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _t = V(), _p = V(), _n = V(), _o = V(), _q = Qn(), _q2 = Qn(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), UP = new THREE.Vector3(0, 1, 0);

/** Can this kind of unit be posed this way? (People and riders on the realistic skeleton; not ships, engines or the dragon.) */
export function canLive(type) { const k = ANIM.mounts[type]?.[1] || type, d = ANIM.kinds[k]; return ANIM.on && !!d && !!ANIM.rigs[d.model]?.sk; }

export class LiveFigure {
  constructor(scene, type, color, shadows, civ) {
    this.type = type; this.mounted = !!ANIM.mounts[type]; const def = this.def = ANIM.kinds[ANIM.mounts[type]?.[1] || type], rig = this.rig = ANIM.rigs[def.model], sk = this.sk = rig.sk, n = this.n = sk.n;
    this.size = def.size || 1; this.S = sk.s * sk.sc; this.buf = new Float32Array(n * 12); // three rows of the picture per bone
    this.tex = new THREE.DataTexture(this.buf, n * 3, 1, THREE.RGBAFormat, THREE.FloatType); this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter; this.tex.generateMipmaps = false;
    const live = this.live = { bones: { value: this.tex }, tool: { value: 0 } }, m = this.mesh = new THREE.Mesh(unitGeo(rig, def, color, false, true), unitMaterial(rig, def, color, live));
    m.frustumCulled = false; m.castShadow = shadows; if (shadows) m.customDepthMaterial = shadowMaterial(rig, live); scene.add(m);
    for (const k of ['Q', 'B', 'A', 'F', 'W']) this[k] = new Float32Array(n * 4); // output, base pose, action pose, the pose faded from, work
    this.H = new Float32Array(3); this.HB = new Float32Array(3); this.HA = new Float32Array(3); this.HF = new Float32Array(3); this.HW = new Float32Array(3);
    const c = def.clips, one = k => (c[k] ? this.clip(c[k]) : null);
    this.idle = one('idle'); this.guard = one('guard') || this.idle; this.walk = one('walk'); this.gaits = { f: ['walk', 'jog', 'run', 'sprint'].map(one).filter((g, i, l) => g && g.pace > .3 && l.indexOf(g) === i).sort((a, b) => a.pace - b.pace) }; for (const d in LEGS) this.gaits[d] = LEGS[d].map(x => this.clip(x)).filter(Boolean);
    this.block = one('block') || this.clip('gs_guard_idle'); this.weapon = [...(def.gear || []), ...(def.tools || [])].find(g => BLADE[g]) || (def.model === 'brute' && !def.hide ? 'axe' : null);
    this.ph = 0; this.tm = 0; this.move = 0; this.fight = 0; this.vx = this.vz = 0; this.fade = 0; this.fadeT = .1; this.lean = 0; this.roll = 0; this.w = 0; this.sink = 0; this.foot = [0, 0]; this.jolt = [0, 0, 0, 0]; this.look = [0, 0]; this.lag = 0; this.up = 0; this.key = '';
    this.trail = this.weapon ? new Trail(scene) : null; this.first = true; this.cape = def.cape ? new Cape(scene, color, civ, ANIM.pbr, shadows, this.mounted, groundY) : null;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.customDepthMaterial?.dispose(); this.tex.dispose(); this.trail?.dispose(); this.cape?.dispose(); }
  /** A clip read for this body (kept for the next time you take over someone of this kind). */
  clip(name) { const L = this.rig.live || (this.rig.live = {}); return L[name] !== undefined ? L[name] : (L[name] = hasClip(ANIM.clips, name) ? sample(this.sk, ANIM.clips, name) : null); }
  /** The clip's pose at a moment (seconds), written to q and h; mixed in by weight k when k < 1. */
  read(c, t, q, h, k = 1) {
    const n = this.n, f = clamp(t * 30, 0, c.n - 1), a = f | 0, b = Math.min(a + 1, c.n - 1), w = f - a, A = a * n * 4, B = b * n * 4, X = c.q;
    for (let i = 0; i < n * 4; i += 4) {
      const s = X[A + i] * X[B + i] + X[A + i + 1] * X[B + i + 1] + X[A + i + 2] * X[B + i + 2] + X[A + i + 3] * X[B + i + 3] < 0 ? -w : w; let x = X[A + i] * (1 - w) + X[B + i] * s, y = X[A + i + 1] * (1 - w) + X[B + i + 1] * s, z = X[A + i + 2] * (1 - w) + X[B + i + 2] * s, v = X[A + i + 3] * (1 - w) + X[B + i + 3] * s;
      if (k < 1) { const g = q[i] * x + q[i + 1] * y + q[i + 2] * z + q[i + 3] * v < 0 ? -k : k, j = 1 - k; x = q[i] * j + x * g; y = q[i + 1] * j + y * g; z = q[i + 2] * j + z * g; v = q[i + 3] * j + v * g; }
      const l = 1 / Math.sqrt(x * x + y * y + z * z + v * v || 1); q[i] = x * l; q[i + 1] = y * l; q[i + 2] = z * l; q[i + 3] = v * l;
    }
    for (let i = 0; i < 3; i++) { const v = c.h[a * 3 + i] * (1 - w) + c.h[b * 3 + i] * w; h[i] = k < 1 ? h[i] * (1 - k) + v * k : v; }
  }
  /** Mix pose p/hp into q/h by k, only the bones of a mask (all when there is none). */
  mix(q, h, p, hp, k, mask) { if (k <= 0) return; for (let b = 0; b < this.n; b++) { if (mask && !mask[b]) continue; const i = b * 4, s = q[i] * p[i] + q[i + 1] * p[i + 1] + q[i + 2] * p[i + 2] + q[i + 3] * p[i + 3] < 0 ? -k : k; let l = 0; for (let j = i; j < i + 4; j++) { q[j] = q[j] * (1 - k) + p[j] * s; l += q[j] * q[j]; } l = 1 / Math.sqrt(l || 1); for (let j = i; j < i + 4; j++) q[j] *= l; } if (hp) for (let i = 0; i < 3; i++) h[i] += (hp[i] - h[i]) * k; }
  /** One way of going (f, b, l, r) at a speed: the two gaits whose own pace is nearest, in step. Returns how far one cycle carries him. */
  gait(L, v, q, h, k) {
    let i = 0; while (i < L.length - 1 && L[i + 1].pace < v) i++; const a = L[i], b = L[Math.min(i + 1, L.length - 1)], r = a === b ? 0 : clamp((v - a.pace) / (b.pace - a.pace), 0, 1), at = c => { const u = this.ph + c.phase; return (u - Math.floor(u)) * c.dur; };
    if (r > .001 && r < .999) { const { W, HW } = this; this.read(a, at(a), W, HW); this.read(b, at(b), W, HW, r); if (k < 1) this.mix(q, h, W, HW, k); else { q.set(W); h.set(HW); } } else this.read(r >= .999 ? b : a, at(r >= .999 ? b : a), q, h, k);
    return a.pace * a.dur * (1 - r) + b.pace * b.dur * r;
  }

  /** What the upper body (or all of him) is doing right now: { key, c, t, full, fade } or null. */
  action(o, u, now) {
    const D = this.def, blow = (h, key, sw, wind) => { const [n, at, end, rate = 1] = h, c = this.clip(n); if (!c) return null; const t = sw < 0 ? at - Math.min(at, .34 * rate) * Math.min(1, -sw / wind) : at + sw * rate; return t < Math.min(end, c.dur) ? { key, c, t, fade: sw < 0 ? .08 : .1 } : null; };
    if (o.dead) { const L = (D.deaths || [['d_back', 1.32, 1.15, 'f'], ['d_fwd', 1.3, 1.15, 'b'], ['d_left', .95, 1.1, 'r'], ['d_right', 1.2, 1.1, 'l']]), d = L.find(d => d[3] === (o.fell || 'f')) || L[0], c = this.clip(d[0]); return c && { key: 'dead', c, t: Math.min(c.dur, d[1] + (o.dT || 0) * d[2]), full: 1, fade: .16 }; }
    if (o.spec) { const h = D.spec?.[o.spec] || EXTRA[o.spec], a = h && blow(h, 'spec' + u.specAt, (o.specT || 0) - (o.specT > 0 ? this.lag : 0), Math.max(.1, u.blowW || .4)); if (a) { a.full = o.spec === 'leap' || o.spec === 'kick' || o.spec === 'slam'; return a; } }
    if (D.ranged) { // draw while you aim, loose, draw again
      const bow = D.ranged === 'bow', c = this.clip(D.clips.aim); if (o.swT >= 0 && o.swT < .3) return { key: 'loose', c, t: Math.min(c.dur, (bow ? .08 : .12) + o.swT * 1.2), fade: .05 };
      const L = D.clips.load && o.aim > .3 && (o.draw || 0) < LOADED && this.clip(D.clips.load); if (L) return { key: 'load', c: L, t: Math.max(0, ((o.draw || 0) - .13) / (LOADED - .13)) * L.dur, fade: .12 };
      if (o.aim > .3) return { key: 'aim', c, t: bow ? Math.min(c.dur, .15 + (o.draw || 0) * (c.dur - .2)) : now % c.dur, fade: .2 };
    } else if (D.hits?.length && o.swT < 1.2) { const a = blow(D.hits[Math.max(0, u.combo || 0) % D.hits.length], 'blow' + (u.blowN || 0), o.swT > 0 ? Math.max(0, o.swT - this.lag) : o.swT, u.blowW || .2); if (a) return a; }
    if (o.block && this.block) return { key: 'block', c: this.block, t: now % this.block.dur, fade: .09 };
    if (o.hurt < .7 && D.hurts?.length && this.move < .4) { const [n, from, to] = D.hurts[(o.hurtN || 0) % D.hurts.length], c = this.clip(n), t = from + o.hurt * 1.15; if (c && t < to) return { key: 'hurt' + (u.flinchAt || 0), c, t, fade: .06 }; }
    return null;
  }

  /** Pose him. o = the pose the game made (game.syncVisuals), u = the unit, view = { yaw, pitch, first } of the camera, seat = height of the saddle (riders). */
  pose(o, u, dt, view, now, seat = 0) {
    const { sk, n, Q, H, B, HB, A, HA, F, HF, def } = this, s = o.scale * this.size, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw); this.tm += dt; if (this.lagT > 0) { this.lagT -= dt; this.lag += dt; } else this.lag = Math.max(0, this.lag - dt * .6);
    // how he moves, seen from his own body (measured, so stepping aside, being shoved and running into a wall all look right)
    if (this.first) { this.px = o.x; this.pz = o.z; this.yaw0 = o.yaw; }
    if (dt > 0) {
      let vx = (o.x - this.px) / dt, vz = (o.z - this.pz) / dt; if (Math.hypot(vx, vz) > 16) vx = vz = 0; const k = 1 - Math.exp(-dt * 13), ax = vx - this.vx, az = vz - this.vz; this.vx += ax * k; this.vz += az * k;
      const w = clamp(angDiff(this.yaw0, o.yaw) / dt, -9, 9); this.w += (w - this.w) * k; this.px = o.x; this.pz = o.z; this.yaw0 = o.yaw; const e = 1 - Math.exp(-dt * 8), spd = Math.hypot(this.vx, this.vz);
      this.lean += (clamp((ax * sy + az * cy) * .035, -.12, .12) - this.lean) * e; this.roll += (clamp(-this.w * spd * .012 - (ax * cy - az * sy) * .03, -.16, .16) - this.roll) * e;
    }
    this.first = false; const vf = (this.vx * sy + this.vz * cy) / s, vl = (this.vx * cy - this.vz * sy) / s, sp = Math.hypot(vf, vl), riding = this.mounted, shuffle = Math.abs(this.w) > .9 && sp < .4 ? Math.min(.45, Math.abs(this.w) * .16) : 0; // turning on the spot: small steps
    this.move += ((riding || o.dead ? 0 : step01(.12, .9, Math.max(sp, shuffle * 1.6))) - this.move) * (1 - Math.exp(-dt * 14)); this.fight += ((o.fight || view.first || o.block ? 1 : 0) - this.fight) * (1 - Math.exp(-dt * 5)); const m = this.move, G = this.fight;
    // standing: at ease, or on guard when an enemy is near
    this.read(this.idle, this.tm % this.idle.dur, Q, H); if (G > .01 && this.guard !== this.idle) this.read(this.guard, this.tm % this.guard.dur, Q, H, G);
    if (m > .004) { // legs: the ways of going around the compass, mixed by direction
      const v = Math.max(sp, shuffle, .4), l = Math.max(.001, sp), f = sp > .15 ? vf / l : 0, d = sp > .15 ? vl / l : Math.sign(this.w) || 1, wf = Math.max(0, f), wb = Math.max(0, -f), wl = Math.max(0, d), wr = Math.max(0, -d); let sum = 0, far = 0;
      for (const [k, w] of [['f', wf], ['b', wb], ['l', wl], ['r', wr]]) { if (w < .03 || !this.gaits[k]?.length) continue; sum += w; const e = w / sum; far += (this.gait(this.gaits[k], v, B, HB, e) - far) * e; }
      if (sum > 0) {
        const p0 = this.ph; this.ph = (this.ph + v * dt / (far * Math.max(.45, m) || 1)) % 1; if (sp > .8 && ((p0 < .5) !== (this.ph < .5))) this.onStep?.(this.ph < .5 ? 0 : 1); const side = 1 - wf / sum, arms = Math.max(G, 0); // sideways and backwards the arms come from his own stance
        if (side > .02 && G < .98) { this.read(this.walk, ((this.ph + this.walk.phase) % 1) * this.walk.dur, this.W, this.HW); this.mix(B, HB, this.W, null, side * (1 - G), sk.arm); }
        if (arms > .02) { this.read(this.guard, this.tm % this.guard.dur, this.W, this.HW); this.mix(B, HB, this.W, null, arms * (1 - step01(3.6, 5, v) * .75), sk.arm); }
        this.mix(Q, H, B, HB, m);
      }
    }
    // what he is doing: the whole body when he stands, the upper body over running legs when he moves
    const act = this.action(o, u, this.tm), key = act?.key || ''; if (key !== this.key) { this.key = key; if (this.was) { F.set(this.was); HF.set(this.hwas); this.fade = this.fadeT = act ? act.fade : .22; } }
    if (act) {
      this.read(act.c, act.t, A, HA); const legs = riding ? 0 : act.full ? 1 : 1 - m, h = sk.hips * 4, sp0 = sk.id.mixamorigSpine * 4; _q.set(Q[h], Q[h + 1], Q[h + 2], Q[h + 3]); _q2.set(A[h], A[h + 1], A[h + 2], A[h + 3]);
      if (legs > 0) { for (let b = 0; b < n; b++) if (!sk.up[b]) { const i = b * 4; const g = Q[i] * A[i] + Q[i + 1] * A[i + 1] + Q[i + 2] * A[i + 2] + Q[i + 3] * A[i + 3] < 0 ? -legs : legs; let l = 0; for (let j = i; j < i + 4; j++) { Q[j] = Q[j] * (1 - legs) + A[j] * g; l += Q[j] * Q[j]; } l = 1 / Math.sqrt(l || 1); for (let j = i; j < i + 4; j++) Q[j] *= l; } for (let i = 0; i < 3; i++) H[i] += (HA[i] - H[i]) * legs; _q.set(Q[h], Q[h + 1], Q[h + 2], Q[h + 3]); }
      for (let b = 0; b < n; b++) if (sk.up[b]) { const i = b * 4; Q[i] = A[i]; Q[i + 1] = A[i + 1]; Q[i + 2] = A[i + 2]; Q[i + 3] = A[i + 3]; }
      _q.invert().multiply(_q2).multiply(_q2.set(A[sp0], A[sp0 + 1], A[sp0 + 2], A[sp0 + 3])); Q[sp0] = _q.x; Q[sp0 + 1] = _q.y; Q[sp0 + 2] = _q.z; Q[sp0 + 3] = _q.w; // the chest turns as the blow needs, whatever the hips are doing
    }
    if (this.fade > 0) { this.fade -= dt; const k = step01(0, 1, clamp(this.fade / this.fadeT, 0, 1)); this.mix(Q, H, F, HF, k); }
    (this.was || (this.was = new Float32Array(n * 4))).set(Q); (this.hwas || (this.hwas = new Float32Array(3))).set(H);
    // from here on in game units, with the finishing touches made on the posed skeleton
    const hp = this.HW; for (let i = 0; i < 3; i++) hp[i] = H[i] * sk.sc; hp[1] += sk.lift; sk.solve(Q, hp, this.S); const id = b => sk.id['mixamorig' + b];
    if (o.dead) { let low = 9; for (const b of ['Hips', 'Spine2', 'Head', 'LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg']) low = Math.min(low, sk.wp[id(b) * 3 + 1]); this.up += (Math.max(0, .1 - low) - this.up) * Math.min(1, dt * 20); }
    else {
      this.up = 0; this.touch(o, u, dt, view, act, s, sy, cy, riding);
    }
    for (let i = 0; i < n; i++) sk.wp[i * 3 + 1] += this.up + seat; if (def.ranged === 'bow') sk.bow(key === 'aim' ? act.t : -1, this.S); sk.write(this.buf, 0, this.S); this.tex.needsUpdate = true; this.live.tool.value = def.tools ? 1 : 0;
    const M = this.mesh; M.position.set(o.x, o.y, o.z); if (riding) M.position.set(o.x + sy * .05 * s, o.y, o.z + cy * .05 * s); const dash = u.dodgeT > now ? 1 : 0; M.scale.setScalar(s);
    M.quaternion.setFromEuler(_e.set(o.dead ? 0 : this.lean + dash * .2 * (vf > 0 ? 1 : -1) * Math.min(1, Math.abs(vf) / 4), o.yaw, o.dead ? 0 : this.roll - dash * .24 * clamp(vl / 5, -1, 1), 'YXZ')); M.updateMatrix(); M.updateMatrixWorld(true);
    const mat = M.material, see = !view.first && !o.hidden; if (mat.colorWrite !== see) { mat.colorWrite = mat.depthWrite = see; } // 1st person: only his shadow
    this.cape?.update(dt, sk, M, o.yaw, see);
    if (this.trail) { const sw = o.swT, on = see && !o.dead && (u.blowT !== undefined || u.blow) && sw > -.12 && sw < .13 && !def.ranged && !u.d.magic; if (on) { this.blade(_a, _b); this.trail.add(_a, _b, u.lastMove !== 'cut'); } this.trail.update(dt); }
  }
  /** Head, aim, flinch and feet. */
  touch(o, u, dt, view, act, s, sy, cy, riding) {
    const sk = this.sk, ease = 1 - Math.exp(-dt * 9), dy = clamp(angDiff(o.yaw, view.yaw), -1.15, 1.15), far = Math.abs(angDiff(o.yaw, view.yaw)) > 2, busy = act && act.key !== 'aim' && act.key !== 'block';
    // aim: bows and spells point where you look, up or down; swordsmen follow a little
    const aim = clamp(view.pitch, -.7, .6) * (this.def.ranged || u.d.magic ? (act && act.key !== 'load' ? .85 : .15) : act && !act.full ? .4 : .1), turn = act && act.key === 'aim' ? dy : 0; this.aimP = (this.aimP || 0) + (aim - (this.aimP || 0)) * ease; this.aimY = (this.aimY || 0) + (turn - (this.aimY || 0)) * ease;
    // a jolt when he is hit: a push away from the blow that springs back
    const J = this.jolt; if (o.hurt < dt * 1.5 + .001 && u.flinchAt !== this.fl0) { this.fl0 = u.flinchAt; const k = 2.6; J[2] += (o.fell === 'b' ? 1 : o.fell === 'f' ? -1 : 0) * k; J[3] += (o.fell === 'l' ? -1 : o.fell === 'r' ? 1 : 0) * k; } // (hit in the front: thrown back; from his left: thrown to his right)
    for (const i of [0, 1]) { J[i + 2] += (-J[i] * 130 - J[i + 2] * 13) * dt; J[i] += J[i + 2] * dt; }
    if (Math.abs(this.aimP) + Math.abs(this.aimY) + Math.abs(J[0]) + Math.abs(J[1]) > .003) sk.spin(sk.below('mixamorigSpine1'), sk.at('mixamorigSpine1', _p), _q.setFromEuler(_e.set(J[0] - this.aimP, this.aimY, J[1], 'YXZ')));
    // the head turns to where you look
    const L = this.look; L[0] += ((busy || far ? 0 : dy * .75) - this.aimY - L[0]) * ease * .8; L[1] += ((busy ? 0 : clamp(view.pitch, -.6, .5) * .6) - L[1]) * ease * .8;
    if (Math.abs(L[0]) + Math.abs(L[1]) > .01) sk.spin(sk.below('mixamorigNeck'), sk.at('mixamorigNeck', _p), _q.setFromEuler(_e.set(-L[1], L[0], 0, 'YXZ')));
    // feet on the ground: on a slope or a step each foot finds its own height, and the hips sink so that the lower one can reach
    if (riding) return; const flat = u.yOver != null, F = this.foot, H = [0, 0], sides = ['Left', 'Right']; let low = 0;
    for (const i of [0, 1]) { sk.at(`mixamorig${sides[i]}Foot`, _a); const x = o.x + (_a.x * cy + _a.z * sy) * s, z = o.z + (-_a.x * sy + _a.z * cy) * s, d = flat ? 0 : clamp((groundY(x, z) - o.y) / s, -.38, .38); F[i] += (d - F[i]) * (1 - Math.exp(-dt * 16)); H[i] = F[i]; low = Math.min(low, F[i]); }
    if (Math.abs(F[0]) + Math.abs(F[1]) < .012) return; this.sink += (low - this.sink) * (1 - Math.exp(-dt * 14)); for (let i = 0; i < this.n; i++) sk.wp[i * 3 + 1] += this.sink;
    for (const i of [0, 1]) {
      const nm = `mixamorig${sides[i]}`, a = sk.at(nm + 'UpLeg', _a), b = sk.at(nm + 'Leg', _b), c = sk.at(nm + 'Foot', _c), lift = H[i] - this.sink; if (Math.abs(lift) < .004) continue;
      _t.copy(c); _t.y += lift; _d.copy(b).addScaledVector(_n.copy(a).add(c).multiplyScalar(.5), -1); if (_d.lengthSq() < 1e-4) _d.set(0, 0, 1); const knee = bend(a, b, c, _t, _d, _o).clone(), foot = sk.id[nm + 'Foot'] * 4, keep = _q2.fromArray(sk.wq, foot).clone();
      sk.spin(sk.below(nm + 'UpLeg'), a.clone(), Qn().setFromUnitVectors(V().subVectors(b, a).normalize(), V().subVectors(knee, a).normalize())); const b2 = sk.at(nm + 'Leg', V()), c2 = sk.at(nm + 'Foot', V());
      sk.spin(sk.below(nm + 'Leg'), b2, Qn().setFromUnitVectors(c2.sub(b2).normalize(), V().subVectors(_t, b2).normalize())); const back = keep.multiply(_q.fromArray(sk.wq, foot).invert()); sk.spin(sk.below(nm + 'Foot'), sk.at(nm + 'Foot', V()), back); // the sole keeps its own angle
    }
  }
  /** A point on the staff in his left hand, d metres up from the grip, in the world. */
  hold(d, out) { const sk = this.sk, i = sk.id.mixamorigLeftHand, q = _q.fromArray(sk.wq, i * 4); _p.fromArray(sk.wp, i * 3); return out.set(-d, .085, .035).applyQuaternion(q).add(_p).applyMatrix4(this.mesh.matrixWorld); }
  /** Both ends of the cutting edge in the world. */
  blade(base, tip) {
    const sk = this.sk, i = sk.id.mixamorigRightHand, [a0, b] = BLADE[this.weapon], a = a0 + (b - a0) * .3, q = _q.fromArray(sk.wq, i * 4); _p.fromArray(sk.wp, i * 3); _n.set(1, 0, 0).applyQuaternion(q); _o.set(0, .085, .035).applyQuaternion(q).add(_p);
    base.copy(_o).addScaledVector(_n, a).applyMatrix4(this.mesh.matrixWorld); tip.copy(_o).addScaledVector(_n, b).applyMatrix4(this.mesh.matrixWorld);
  }
  /** A blow has landed on someone: the weapon hangs for a blink, which is what makes a hit feel heavy. */
  bite(secs) { this.lagT = Math.max(this.lagT || 0, secs); }
}

// ---------- the trail behind the blade ----------
const N = 12, SUB = 4;
class Trail {
  constructor(scene) {
    const n = (N * SUB + 1) * 2, g = this.g = new THREE.BufferGeometry(); this.P = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.C = new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.P); g.setAttribute('color', this.C);
    const idx = []; for (let i = 0; i < N * SUB; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })); this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 5; scene.add(this.m); this.L = [];
  }
  dispose() { this.m.removeFromParent(); this.g.dispose(); this.m.material.dispose(); }
  add(base, tip, strong) { const e = this.L.length >= N ? this.L.pop() : { a: V(), b: V(), t: 0 }; e.a.copy(base); e.b.copy(tip); e.t = 0; this.L.unshift(e); this.strong = strong; }
  update(dt) {
    const L = this.L; for (const e of L) e.t += dt; while (L.length && L[L.length - 1].t > .17) L.pop(); this.m.visible = L.length > 2; if (!this.m.visible) return;
    const P = this.P.array, C = this.C.array, last = L.length - 1, cr = (p0, p1, p2, p3, t) => .5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t), col = this.strong ? [1, .82, .5] : [.82, .9, 1]; let k = 0;
    for (let i = 0; i < last; i++) for (let j = 0; j < (i === last - 1 ? SUB + 1 : SUB); j++, k++) { // a smooth curve through the places the blade has been
      const t = j / SUB, tail = 1 - (i + t) / last, e0 = L[Math.max(0, i - 1)], e1 = L[i], e2 = L[i + 1], e3 = L[Math.min(last, i + 2)], age = 1 - (e1.t + (e2.t - e1.t) * t) / .17, al = Math.max(0, age) ** 1.4 * tail * (this.strong ? .55 : .36);
      for (const [o, key] of [[0, 'a'], [1, 'b']]) { const w = (k * 2 + o) * 3; P[w] = cr(e0[key].x, e1[key].x, e2[key].x, e3[key].x, t); P[w + 1] = cr(e0[key].y, e1[key].y, e2[key].y, e3[key].y, t); P[w + 2] = cr(e0[key].z, e1[key].z, e2[key].z, e3[key].z, t); const c = (k * 2 + o) * 4; C[c] = col[0]; C[c + 1] = col[1]; C[c + 2] = col[2]; C[c + 3] = o ? al : 0; }
    }
    this.g.setDrawRange(0, (k - 1) * 6); this.P.needsUpdate = this.C.needsUpdate = true;
  }
}
