// Skeleton maths for the realistic (Mixamo) characters: reads motion-capture clips, mixes them, makes a few moves the packs
// lack, and turns bone rotations into the matrices the graphics card needs. Plain numbers, no three.js scene objects, so
// every clip of every character is prepared in a blink, and the unit you play as can be posed bone by bone every frame (live.js).
//
// Clip names can be mixes:
//   seat+main   legs and hips held still as in `seat`, the upper body from `main` (riders, relaxed stances)
//   a>b@3       a jog: walk a and run b blended, foot by foot, so that it covers 3 metres a second
//   main*arms   main's legs and back with the arms of `arms`        ...|left   and the left arm from `left`
//   ~name       a move made here (SYNTH)            chair       the pack's sitting pose as it is (`sit` is changed to sit astride a horse)
//   ...%low     the weapon carried low at his side, pointing ahead and a little down, whatever the arm is doing (at ease)
//   ...&R &L &LR an empty arm (right, left, both) swings loosely in step with the legs
//   ...&P       both hands out in front: pushing a machine, on a steering wheel, on the grips of a gun
import * as THREE from 'three';

export const FPS = 30;
export const LOOP = /idle|walk|run|carry|^sit$/i; // clips played on the spot: their forward drift is taken out (and measured as the clip's pace)
const BLOW = /slash|over|leap|plant|kick|spin|atk|attack|bolt|fire|nova|chain|thrust/i, KEEP = .14; // blows: the body's own lunge is taken out (all but this much), or a soldier would jump back when the clip ends
const UPPER = /Spine|Neck|Head|Shoulder|Arm|Hand|Sword|Shield|arch|arrow/; // bones a rider's fighting clip drives; the rest stay seated
const ARMS = /Shoulder|Arm|Hand|Sword|Shield|arch|arrow/; // 'a*b' mixes: only the arms come from b (its back is often hunched over the weapon)

// ... and what the left hand holds: a bow at ease or a staff (hand = where [to his left, up, ahead, metres], dir = which way the weapon's top points; swing = how far it goes along with his steps).
// cast = the arm does what the clip says, and the staff leans the way the forearm goes instead of lying along it
const LEFT = { bow: { hand: [.31, .97, .2], dir: [.12, .82, .56] }, staff: { hand: [.36, 1.1, .3], dir: [.03, 1, .05] }, stride: { hand: [.35, 1.1, .3], dir: [.05, 1, .14], swing: .1 }, trail: { hand: [.33, 1.02, .16], dir: [.1, .72, .69], swing: .16 }, cast: {} };
const CARRY = { low: [-.3, -.58, .76], side: [-.68, -.48, .55], // the weapon's direction (x = to his left, y = up, z = ahead)
  // ... and with the arm put in its place too (hand, as in LEFT; swing = how far it goes along with his steps, bob = how far it rises and falls; pole = where the elbow points)
  drag: { hand: [-.46, .92, -.1], dir: [-.72, -.3, -.62], swing: .1, pole: [-.6, -.2, -.8] } };
/** 'seat+a>b@pace*arms|left%carry&swinging arms' → its parts. */
export function parseClip(n) {
  const m = /^(?:([^+*|>@%&]+)\+)?([^+*|>@%&]+)(?:>([^+*|>@%&]+)@([\d.]+))?(?:\*([^+*|%&]+))?(?:\|([^+*|%&]+))?(?:%(\w+))?(?:&([LRP]+))?$/.exec(n) || [];
  return { seat: m[1], main: m[2], to: m[3], pace: +m[4] || 0, arms: m[5], left: m[6], carry: CARRY[m[7]], hold: LEFT[m[7]], free: m[8] && [m[8].includes('L') && 'Left', m[8].includes('R') && 'Right'].filter(Boolean), reach: m[8] === 'P' };
}

// ---------- moves made here: the packs have no spear work, so the spear arm is placed joint by joint over the sword-and-shield stance ----------
// at(t) → hand position (x = to the character's left, y = up, z = forward, metres for a 1.75 m body), the weapon's direction, and how far the chest turns and leans
const ease = (a, b, t) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const SPEAR_REST = { hand: [-.3, 1.02, .1], dir: [.05, .2, 1], turn: -.12, lean: .04 };
const mixPose = (a, b, k) => ({ hand: a.hand.map((v, i) => v + (b.hand[i] - v) * k), dir: a.dir.map((v, i) => v + (b.dir[i] - v) * k), turn: a.turn + (b.turn - a.turn) * k, lean: a.lean + (b.lean - a.lean) * k });
const stab = (draw, hit) => t => t < .28 ? mixPose(SPEAR_REST, draw, ease(0, .28, t)) : t < .42 ? mixPose(draw, hit, ease(.27, .42, t)) : mixPose(hit, SPEAR_REST, ease(.52, .92, t));
// both hands on a crossbow: hand + dir = where its grip is and where it points, top = which way its upper side faces, left = the other hand
const XBOW = {
  up: { hand: [-.17, 1.34, .3], dir: [.1, .02, 1], top: [0, 1, 0], left: [.03, 1.36, .62], turn: -.35, lean: .02, nod: 0 },
  down: { hand: [-.06, .86, .36], dir: [.02, -1, .2], top: [0, .2, 1], left: [.12, .74, .5], turn: 0, lean: .5, nod: .5 },
  hook: { hand: [-.05, .8, .38], dir: [0, -1, .14], top: [0, .14, 1], left: [.08, .5, .5], turn: 0, lean: .82, nod: .5 },
  haul: { hand: [-.05, .86, .33], dir: [0, -1, .16], top: [0, .16, 1], left: [.05, .86, .44], turn: 0, lean: .3, nod: .6 },
  bolt: { hand: [-.12, 1.04, .34], dir: [.3, -.3, 1], top: [0, 1, .3], left: [.3, .92, -.06], turn: .1, lean: .12, nod: .45 },
  lay: { hand: [-.14, 1.14, .34], dir: [.24, -.08, 1], top: [0, 1, .1], left: [.02, 1.24, .54], turn: -.1, lean: .12, nod: .35 },
};
const mixHands = (a, b, k) => ({ ...mixPose(a, b, k), nod: a.nod + (b.nod - a.nod) * k, top: a.top.map((v, i) => v + (b.top[i] - v) * k), left: a.left.map((v, i) => v + (b.left[i] - v) * k) });
const keys = L => t => { let i = 0; while (i < L.length - 2 && t > L[i + 1][0]) i++; const [a, p] = L[i], [b, q] = L[i + 1]; return mixHands(p, q, ease(a, b, t)); };
export const SYNTH = {
  '~spear_idle': { base: 'ss_idle', dur: 2.5, at: t => { const s = Math.sin(t / 2.5 * Math.PI * 2); return { ...SPEAR_REST, hand: [-.3, 1.02 + s * .012, .1 + s * .01] }; } },
  '~spear_thrust': { base: 'ss_idle', dur: .95, at: stab({ hand: [-.36, 1.08, -.22], dir: [.08, .06, 1], turn: -.55, lean: 0 }, { hand: [-.1, 1.2, .62], dir: [.06, -.02, 1], turn: .5, lean: .26 }) },
  // a crossbow spanned: its nose goes down, both hands haul the string up to the nut, a bolt comes from the quiver, and up it goes again
  '~xb_load': { base: 'xb_idle', dur: 1.5, at: keys([[0, XBOW.up], [.24, XBOW.down], [.36, XBOW.hook], [.66, XBOW.haul], [.74, XBOW.haul], [.95, XBOW.bolt], [1.02, XBOW.bolt], [1.2, XBOW.lay], [1.5, XBOW.up]]) },
  '~spear_high': { base: 'ss_idle', dur: .95, at: stab({ hand: [-.34, 1.5, -.12], dir: [.06, -.12, 1], turn: -.5, lean: -.04 }, { hand: [-.12, 1.42, .6], dir: [.06, -.34, 1], turn: .45, lean: .24 }) },
};

// the archer's hands (hand bones: fingers along +Y, the palm faces +Z, centimetres): where the string lies in the drawing fingers, where the arrow passes his bow fist,
// the middle of the string at rest, how an arrow sticks out of his drawing hand before it lies on the string; and the moments of bow_draw (s)
const HOOK = [0, 11.5, 5], REST = [-5.2, 8.8, 2.6], STRING = [.8, -7.3, 5.3], HELD = [.35, -.25, .9], NOCK = { take: .37, on: .6, full: .84 };
const UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Quaternion(), _h = new THREE.Vector3(), _g = new THREE.Vector3(), _y = new THREE.Vector3(), _p1 = new THREE.Vector3();
const _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _va = new THREE.Vector3(), _vc = new THREE.Vector3(), _vd = new THREE.Vector3(), _ve = new THREE.Vector3(), _mb = new THREE.Matrix4();
/** Bend an arm (or leg) so its end reaches a point: a = shoulder, b = elbow, c = wrist positions, t = the target (pulled into reach), pole = which way the elbow points. Returns the new elbow. */
export function bend(a, b, c, t, pole, out) {
  const l1 = a.distanceTo(b), l2 = b.distanceTo(c), dir = _vd.copy(t).sub(a); let d = dir.length() || 1e-4; dir.divideScalar(d);
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), (l1 + l2) * .999); t.copy(a).addScaledVector(dir, d);
  const cos = Math.min(1, Math.max(-1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), p = _ve.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  return out.copy(a).addScaledVector(dir, l1 * cos).addScaledVector(p, l1 * Math.sqrt(Math.max(0, 1 - cos * cos)));
}

/** A character's skeleton as plain numbers. */
export class Skel {
  constructor(bones, inverses, clipHips) {
    const n = this.n = bones.length, id = this.id = {}; bones.forEach((b, i) => { id[b.name] = i; });
    this.names = bones.map(b => b.name); this.par = new Int16Array(n); this.pos = new Float32Array(n * 3); this.q0 = new Float32Array(n * 4); this.inv = inverses;
    this.hips = id.mixamorigHips; const root = bones[this.hips].parent; root.updateWorldMatrix(true, false);
    root.matrixWorld.decompose(this.baseP = new THREE.Vector3(), this.baseQ = new THREE.Quaternion(), _va); this.s = _va.x;
    bones.forEach((b, i) => { this.par[i] = id[b.parent?.name] ?? -1; this.pos.set([b.position.x, b.position.y, b.position.z], i * 3); this.q0.set([b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], i * 4); });
    this.hipsK = bones[this.hips].position.length() / clipHips; // the clips were made on another Mixamo body: scale the hip motion to this one
    this.m = bones[this.hips].position.length() * this.s; // about one metre on this body (the hips stand 1 m up on a 1.75 m figure)
    this.order = []; const seen = new Set(), add = i => { if (seen.has(i)) return; if (this.par[i] >= 0) add(this.par[i]); seen.add(i); this.order.push(i); }; for (let i = 0; i < n; i++) add(i);
    this.up = new Uint8Array(n); this.arm = new Uint8Array(n); this.larm = new Uint8Array(n);
    this.names.forEach((nm, i) => { this.up[i] = UPPER.test(nm); this.arm[i] = ARMS.test(nm); this.larm[i] = ARMS.test(nm) && /Left/.test(nm); });
    this.wq = new Float32Array(n * 4); this.wp = new Float32Array(n * 3); // where every bone is, after solve()
    this.R = {}; this.I = {}; this.none = -1; this.sc = 1; // readers and loop measurements by clip; sc = body → game size (set once the body has been measured)
  }
  /** Rotation and place of every bone from its local rotations q and the hips' place hp. scale = game units per rest unit. */
  solve(q, hp, scale = this.s) {
    const { wq, wp, par, pos, baseQ: B } = this;
    for (const i of this.order) {
      const p = par[i], o = i * 4, ax = p < 0 ? B.x : wq[p * 4], ay = p < 0 ? B.y : wq[p * 4 + 1], az = p < 0 ? B.z : wq[p * 4 + 2], aw = p < 0 ? B.w : wq[p * 4 + 3], bx = q[o], by = q[o + 1], bz = q[o + 2], bw = q[o + 3];
      wq[o] = ax * bw + aw * bx + ay * bz - az * by; wq[o + 1] = ay * bw + aw * by + az * bx - ax * bz; wq[o + 2] = az * bw + aw * bz + ax * by - ay * bx; wq[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
      if (p < 0) { wp[i * 3] = hp[0]; wp[i * 3 + 1] = hp[1]; wp[i * 3 + 2] = hp[2]; continue; }
      const x = pos[i * 3] * scale, y = pos[i * 3 + 1] * scale, z = pos[i * 3 + 2] * scale, tx = 2 * (ay * z - az * y), ty = 2 * (az * x - ax * z), tz = 2 * (ax * y - ay * x);
      wp[i * 3] = wp[p * 3] + x + aw * tx + ay * tz - az * ty; wp[i * 3 + 1] = wp[p * 3 + 1] + y + aw * ty + az * tx - ax * tz; wp[i * 3 + 2] = wp[p * 3 + 2] + z + aw * tz + ax * ty - ay * tx;
    }
  }
  /** After solve(): turn a set of bones (a joint and everything below it) about a point. */
  spin(set, pivot, q) {
    const W = this.wq;
    for (const i of set) {
      const o = i * 4, bx = W[o], by = W[o + 1], bz = W[o + 2], bw = W[o + 3], { x, y, z, w } = q;
      W[o] = x * bw + w * bx + y * bz - z * by; W[o + 1] = y * bw + w * by + z * bx - x * bz; W[o + 2] = z * bw + w * bz + x * by - y * bx; W[o + 3] = w * bw - x * bx - y * by - z * bz;
      _vc.fromArray(this.wp, i * 3).sub(pivot).applyQuaternion(q).add(pivot).toArray(this.wp, i * 3);
    }
  }
  /** A joint and everything below it. */
  below(name) { const k = this._b || (this._b = {}); if (k[name]) return k[name]; const L = new Set([this.id[name]]); for (const i of this.order) if (L.has(this.par[i])) L.add(i); return (k[name] = [...L]); }
  at(name, out) { return out.fromArray(this.wp, this.id[name] * 3); }
  /** Local rotation of bone i from the solved ones. */
  local(i, out) { const p = this.par[i]; _qa.fromArray(this.wq, i * 4); (p < 0 ? _qb.copy(this.baseQ) : _qb.fromArray(this.wq, p * 4)).invert(); _qb.multiply(_qa).toArray(out, i * 4); }
  /** An archer's bow, string and arrow, set on the posed body (after solve and the finishing touches): t = how far he is in bow_draw (s), -1 = he is not shooting.
   *  He takes an arrow from the quiver, lays it on the string and draws: the string follows his fingers, the arrow points from them past his fist, and the bow turns square to it. */
  bow(t, scale = this.s) {
    const id = this.id, L = id.mixamorigLeftHand, R = id.mixamorigRightHand, s = id.mixamorigLeft_arch2, a = id.mixamorigarrow; this.none = -1; if (s === undefined || a === undefined) return;
    const { wp, wq } = this, on = (i, p, out) => out.fromArray(p).multiplyScalar(scale).applyQuaternion(_qa.fromArray(wq, i * 4)).add(_va.fromArray(wp, i * 3)), H = on(R, HOOK, _h), k = ease(NOCK.on, NOCK.full, t);
    H.toArray(wp, a * 3); if (t < NOCK.take) { this.none = a; return; } // (no arrow in his hand yet)
    if (k > 0) for (let i = 0; i < 2; i++) { // (twice: the fist moves a little as the wrist turns)
      const d = on(L, REST, _g).sub(H).normalize(), y = _y.set(0, 1, 0).applyQuaternion(_qa.fromArray(wq, L * 4)); this.spin(this.below('mixamorigLeftHand'), _p1.fromArray(wp, L * 3), _qc.setFromUnitVectors(y, d).slerp(ONE, 1 - k)); H.toArray(wp, a * 3);
    }
    const m = ease(NOCK.on - .05, NOCK.on, t); if (m > 0) { _va.fromArray(wp, s * 3).add(_y.copy(H).sub(on(L, STRING, _g)).multiplyScalar(m)).toArray(wp, s * 3); }
    const hold = _y.fromArray(HELD).normalize().applyQuaternion(_qa.fromArray(wq, R * 4)), to = on(L, REST, _g).sub(H).normalize(); _qc.setFromUnitVectors(UP, hold.lerp(to, ease(NOCK.take + .08, NOCK.on, t)).normalize()).toArray(wq, a * 4);
  }
  /** The matrices the graphics card needs (3 rows of 4 numbers per bone), written into out from offset o. */
  write(out, o, scale = this.s) {
    const { wq, wp, inv, n, none } = this;
    for (let i = 0; i < n; i++) {
      if (i === none) { out.fill(0, o + i * 12, o + i * 12 + 12); for (let c = 0; c < 3; c++) out[o + i * 12 + c * 4 + 3] = wp[i * 3 + c]; continue; } // something that is not there: shrunk to nothing in his hand
      const x = wq[i * 4], y = wq[i * 4 + 1], z = wq[i * 4 + 2], w = wq[i * 4 + 3], e = inv[i].elements;
      const r00 = (1 - 2 * (y * y + z * z)) * scale, r01 = 2 * (x * y - w * z) * scale, r02 = 2 * (x * z + w * y) * scale, r10 = 2 * (x * y + w * z) * scale, r11 = (1 - 2 * (x * x + z * z)) * scale, r12 = 2 * (y * z - w * x) * scale, r20 = 2 * (x * z - w * y) * scale, r21 = 2 * (y * z + w * x) * scale, r22 = (1 - 2 * (x * x + y * y)) * scale;
      const k = o + i * 12;
      for (let c = 0; c < 4; c++) { const a = e[c * 4], b = e[c * 4 + 1], d = e[c * 4 + 2]; out[k + c] = r00 * a + r01 * b + r02 * d; out[k + 4 + c] = r10 * a + r11 * b + r12 * d; out[k + 8 + c] = r20 * a + r21 * b + r22 * d; }
      out[k + 3] += wp[i * 3]; out[k + 7] += wp[i * 3 + 1]; out[k + 11] += wp[i * 3 + 2];
    }
  }
  /** The hips' place in the character's own space from a clip's hip track value. */
  hipAt(loc, out) { _va.fromArray(loc).multiplyScalar(this.s * this.hipsK).applyQuaternion(this.baseQ).add(this.baseP).toArray(out); return out; }
}

/** One clip's tracks, ready to be read at any moment. */
function reader(sk, all, name) {
  if (sk.R[name]) return sk.R[name]; const clip = all[name === 'chair' ? 'sit' : name], rot = []; let hip = null;
  for (const t of clip.tracks) { const [bn, prop] = t.name.split('.'), i = sk.id[bn]; if (i === undefined) continue; if (prop === 'quaternion') rot.push([i, t]); else if (prop === 'position' && i === sk.hips) hip = t; }
  const at = (t, time, size, out, o) => { // keys are evenly spaced, so the right one is found directly (and nudged when they aren't)
    const T = t.times, V = t.values, m = T.length; if (m === 1 || time <= T[0]) { for (let k = 0; k < size; k++) out[o + k] = V[k]; return; }
    let i = Math.min(m - 2, Math.max(0, (time - T[0]) * (m - 1) / (T[m - 1] - T[0]) | 0)); while (i < m - 2 && T[i + 1] <= time) i++; while (i > 0 && T[i] > time) i--;
    const f = Math.min(1, Math.max(0, (time - T[i]) / (T[i + 1] - T[i]))), a = i * size, b = a + size; let s = 1; if (size === 4 && V[a] * V[b] + V[a + 1] * V[b + 1] + V[a + 2] * V[b + 2] + V[a + 3] * V[b + 3] < 0) s = -1;
    let l = 0; for (let k = 0; k < size; k++) { const v = V[a + k] * (1 - f) + V[b + k] * f * s; out[o + k] = v; l += v * v; } if (size === 4) { l = 1 / Math.sqrt(l || 1); for (let k = 0; k < 4; k++) out[o + k] *= l; }
  };
  return (sk.R[name] = { dur: clip.duration, pose(time, q, mask) { for (const [i, t] of rot) if (!mask || mask[i]) at(t, time, 4, q, i * 4); }, hip(time, out) { if (hip) at(hip, time, 3, out, 0); else out.set(sk.pos.subarray(sk.hips * 3, sk.hips * 3 + 3)); return out; } });
}
const _hp = new Float32Array(3);
/** A looping clip measured: how far it travels in one cycle, and when in the cycle the left foot carries the weight (0..1), so different gaits can be blended in step. */
export function gait(sk, all, name) {
  if (sk.I[name]) return sk.I[name]; const r = reader(sk, all, name), N = 24, end = Math.max(1e-3, r.dur - 1e-4), a = new Float32Array(3), b = new Float32Array(3), q = new Float32Array(sk.n * 4);
  sk.hipAt(r.hip(0, _hp), a); sk.hipAt(r.hip(end, _hp), b); const dx = b[0] - a[0], dz = b[2] - a[2], L = sk.id.mixamorigLeftFoot * 3 + 1, R = sk.id.mixamorigRightFoot * 3 + 1; let sn = 0, cs = 0;
  for (let i = 0; i < N; i++) { const t = i / N; q.set(sk.q0); r.pose(t * end, q); sk.solve(q, a); const d = sk.wp[R] - sk.wp[L]; sn += d * Math.sin(t * 6.28319); cs += d * Math.cos(t * 6.28319); } // the right foot is in the air while the left one carries
  return (sk.I[name] = { dur: r.dur, dx, dz, stride: Math.hypot(dx, dz), phase: (Math.atan2(sn, cs) / 6.28319 + 1) % 1, swing: Math.hypot(sn, cs) / N / sk.m });
}
const nlerp = (q, p, k, n) => { for (let i = 0; i < n * 4; i += 4) { const s = q[i] * p[i] + q[i + 1] * p[i + 1] + q[i + 2] * p[i + 2] + q[i + 3] * p[i + 3] < 0 ? -k : k; let l = 0; for (let j = i; j < i + 4; j++) { q[j] = q[j] * (1 - k) + p[j] * s; l += q[j] * q[j]; } l = 1 / Math.sqrt(l || 1); for (let j = i; j < i + 4; j++) q[j] *= l; } };
export { nlerp };

/** Can this clip (or mix) be made from the clips we have? */
export function hasClip(all, name) { const P = parseClip(name), ok = n => n === undefined || n === 'chair' || !!all[n] || !!SYNTH[n]; return !!P.main && ok(P.seat) && ok(P.main) && ok(P.to) && ok(P.arms) && ok(P.left); }
/** Read a clip or mix at 30 frames a second: every bone's local rotation (q) and the hips' place (h) per frame, for this body.
 *  Loops are taken in place; `pace` is the ground speed their legs were made for. */
export function sample(sk, all, name) {
  const P = parseClip(name), S = SYNTH[P.main], nB = sk.n, base = S ? S.base : P.main, main = reader(sk, all, base), to = P.to && reader(sk, all, P.to), arms = P.arms && reader(sk, all, P.arms), left = P.left && reader(sk, all, P.left), seat = P.seat && reader(sk, all, P.seat);
  const loop = LOOP.test(P.main), still = !loop || seat || S, A = still ? null : gait(sk, all, base), B = to ? gait(sk, all, P.to) : null; let k = 0, dur = S ? S.dur : main.dur, pace = 0;
  if (A) {
    const stride = k => A.stride + ((B?.stride ?? 0) - A.stride) * k, len = k => A.dur + ((B?.dur ?? 0) - A.dur) * k;
    if (B) { let lo = 0, hi = 1; for (let i = 0; i < 18; i++) { k = (lo + hi) / 2; if (stride(k) / len(k) * sk.sc < P.pace) lo = k; else hi = k; } dur = len(k); }
    pace = stride(k) / len(k) * sk.sc; if (pace < .1) pace = 0;
  }
  const n = Math.max(2, Math.round(dur * FPS) + 1), D = (n - 1) / FPS, q = new Float32Array(n * nB * 4), h = new Float32Array(n * 3), Q = new Float32Array(nB * 4), T = new Float32Array(nB * 4), H = new Float32Array(3), H2 = new Float32Array(3), h0 = new Float32Array(3), frac = v => v - Math.floor(v);
  const mate = (r, nm, u) => (A && LOOP.test(nm) && !/idle/i.test(nm) ? frac(u - A.phase + gait(sk, all, nm).phase) : frac(u)) * r.dur; // the arms of another gait swing in step with these legs
  const seatQ = new Float32Array(nB * 4), seatH = new Float32Array(3); if (seat) { seatQ.set(sk.q0); seat.pose(0, seatQ); sk.hipAt(seat.hip(0, _hp), seatH); }
  sk.hipAt(main.hip(0, _hp), h0); if (P.seat === 'sit') astride(sk, seatQ, seatH);
  for (let f = 0; f < n; f++) {
    const u = f / (n - 1), tm = S ? frac(u * S.dur / main.dur) * main.dur : Math.min(u * main.dur, main.dur - 1e-4);
    Q.set(sk.q0); main.pose(tm, Q); sk.hipAt(main.hip(tm, _hp), H);
    if (A) { H[0] -= A.dx * tm / main.dur; H[2] -= A.dz * tm / main.dur; } // take out only the steady travel (a straight line), keeping the hips' natural sway and bob
    if (to) { const ut = frac(u - A.phase + B.phase), t2 = Math.min(ut * to.dur, to.dur - 1e-4); T.set(sk.q0); to.pose(t2, T); sk.hipAt(to.hip(t2, _hp), H2); H2[0] -= B.dx * t2 / to.dur; H2[2] -= B.dz * t2 / to.dur; nlerp(Q, T, k, nB); for (let i = 0; i < 3; i++) H[i] += (H2[i] - H[i]) * k; }
    if (seat) { for (let i = 0; i < nB; i++) if (!sk.up[i]) for (let j = i * 4; j < i * 4 + 4; j++) Q[j] = seatQ[j]; H.set(seatH); }
    else if (!loop && BLOW.test(P.main)) { H[0] = h0[0] + (H[0] - h0[0]) * KEEP; H[2] = h0[2] + (H[2] - h0[2]) * KEEP; }
    if (arms) arms.pose(mate(arms, P.arms, u), Q, sk.arm); if (left) left.pose(mate(left, P.left, u), Q, sk.larm);
    if (loop && !S && !(seat && P.seat !== 'idle')) upright(sk, Q, H, pace ? (P.carry?.hand ? .04 + .03 * pace : Math.min(.07 + .055 * pace, .32)) : seat ? .07 : .2);
    if (pace && (P.carry?.hand || P.hold?.swing)) level(sk, Q, H);
    if (P.main === 'sit') astride(sk, Q, H);
    if (P.reach) { sk.solve(Q, H); reach(sk, seat ? 0 : .3); for (const i of sk.order) sk.local(i, Q); }
    else if (P.free) { sk.solve(Q, H); const g = Math.min(1, Math.max(0, (pace - 1.3) / 2.8)), s = Math.cos((u - A.phase + .25) * 6.28319); for (const side of P.free) swingArm(sk, side, side === 'Left' ? -s : s, g); for (const i of sk.order) if (sk.arm[i]) sk.local(i, Q); }
    if (P.hold) { sk.solve(Q, H); holdLeft(sk, P.hold, P.hold.swing ? Math.cos((u - A.phase + .25) * 6.28319) * P.hold.swing : 0, !!seat); for (const i of sk.order) if (sk.larm[i]) sk.local(i, Q); }
    if (/^xb_/.test(P.arms || P.main)) { sk.solve(Q, H); brace(sk); for (const i of sk.order) if (sk.larm[i]) sk.local(i, Q); }
    if (P.carry?.hand) { sk.solve(Q, H); const c = P.carry, a = (u - A.phase + .25) * 6.28319; holdRight(sk, c, -Math.cos(a) * (c.swing || 0), Math.cos(a * 2) * (c.bob || 0)); for (const i of sk.order) if (sk.arm[i] && !sk.larm[i]) sk.local(i, Q); }
    else if (P.carry) { sk.solve(Q, H); aimHand(sk, P.carry); sk.local(sk.id.mixamorigRightHand, Q); }
    if (S) { sk.solve(Q, H); place(sk, S.at(u * S.dur), !!seat); for (const i of sk.order) sk.local(i, Q); }
    q.set(Q, f * nB * 4); h.set(H, f * 3);
  }
  if (A && pace && !P.reach) tall(sk, q, h, n, pace);
  return { name, n, dur: D, loop: loop || !!seat && LOOP.test(P.main), q, h, pace, phase: A ? A.phase : 0 };
}
/** The packs' people walk, run and stand bent double over their weapons: raise the back to a natural lean (radians), the eyes still ahead. */
function upright(sk, q, h, want) {
  sk.solve(q, h); const V = () => new THREE.Vector3(), n = sk.at('mixamorigNeck', V()).sub(sk.at('mixamorigSpine', V())), d = Math.atan2(n.z, n.y) - want; if (d < .02) return;
  for (const [b, k] of [['Spine', -.6], ['Spine1', -.4], ['Head', 1]]) { sk.spin(sk.below('mixamorig' + b), sk.at('mixamorig' + b, V()), _qc.setFromAxisAngle(_ve.set(1, 0, 0), d * k).clone()); sk.local(sk.id['mixamorig' + b], q); }
}
/** The heroes hold their heads up on the march: the chin comes up until he looks (almost) straight ahead. */
function level(sk, q, h) {
  const i = sk.id.mixamorigHead, V = () => new THREE.Vector3(); if (!sk.ahead) { sk.solve(sk.q0, h); sk.ahead = V().set(0, 0, 1).applyQuaternion(_qa.fromArray(sk.wq, i * 4).invert()); } // which way the face looks, seen from the head bone
  sk.solve(q, h); const f = sk.ahead.clone().applyQuaternion(_qa.fromArray(sk.wq, i * 4)), d = Math.atan2(-f.y, Math.hypot(f.x, f.z)) - .06; if (d < .02) return;
  sk.spin(sk.below('mixamorigHead'), sk.at('mixamorigHead', V()), _qc.setFromAxisAngle(V().set(f.z, 0, -f.x).normalize(), -d).clone()); sk.local(i, q);
}
/** The packs' people creep along with bent knees, ready to fight. On the march they stand tall: the hips come up until the leg that carries
 *  the weight is almost straight (a runner's stays a little bent), while both feet stay exactly where they were. */
function tall(sk, q, h, n, pace) {
  const N = sk.n * 4, m = n - 1, V = () => new THREE.Vector3(), part = f => q.subarray(f * N, f * N + N), hip = f => h.subarray(f * 3, f * 3 + 3), names = ['Left', 'Right'].map(s => ['UpLeg', 'Leg', 'Foot'].map(b => `mixamorig${s}${b}`));
  const long = pace > 2.6 ? .955 : .988, room = new Float32Array(m), a = V(), b = V(), c = V(), was = [];
  for (let f = 0; f < m; f++) {
    sk.solve(part(f), hip(f)); const L = names.map(([u, l, t]) => { sk.at(u, a); sk.at(l, b); sk.at(t, c); const len = (a.distanceTo(b) + b.distanceTo(c)) * long, d = Math.hypot(c.x - a.x, c.z - a.z); return { y: c.y, free: Math.sqrt(Math.max(0, len * len - d * d)) - (a.y - c.y), foot: c.clone(), turn: new THREE.Quaternion().fromArray(sk.wq, sk.id[t] * 4) }; });
    was.push(L); const low = Math.min(L[0].y, L[1].y); room[f] = Math.min(.13 * sk.m, Math.max(0, Math.min(...L.filter(l => l.y < low + .03 * sk.m).map(l => l.free)))); // (only a leg that stands on the ground sets the limit)
  }
  let up = room.map((_, f) => Math.min(...[-2, -1, 0, 1, 2].map(k => room[(f + k + m) % m]))); for (let i = 0; i < 3; i++) up = up.map((v, f) => (up[(f + m - 1) % m] + v * 2 + up[(f + 1) % m]) / 4); // smooth: no jerk in his step
  for (let f = 0; f < n; f++) {
    const Q = part(f), H = hip(f), k = f % m; H[1] += up[k]; sk.solve(Q, H);
    names.forEach(([u, l, t], s) => {
      const w = was[k][s]; sk.at(u, a); sk.at(l, b); sk.at(t, c); const knee = bend(a, b, c, w.foot.clone(), b.clone().sub(a.clone().add(c).multiplyScalar(.5)), V()), foot = w.foot.clone();
      sk.spin(sk.below(u), a.clone(), new THREE.Quaternion().setFromUnitVectors(b.sub(a).normalize(), knee.clone().sub(a).normalize())); const b2 = sk.at(l, V()), c2 = sk.at(t, V());
      sk.spin(sk.below(l), b2, new THREE.Quaternion().setFromUnitVectors(c2.sub(b2).normalize(), foot.sub(b2).normalize())); const c3 = sk.at(t, V()); sk.spin(sk.below(t), c3, w.turn.clone().multiply(new THREE.Quaternion().fromArray(sk.wq, sk.id[t] * 4).invert()));
      for (const j of [u, l, t]) sk.local(sk.id[j], Q);
    });
  }
}
/** The packs only have a chair pose: spread the thighs round a horse and let the boots hang by its sides. */
function astride(sk, q, h) {
  sk.solve(q, h); const p = new THREE.Vector3();
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    sk.spin(sk.below(`mixamorig${side}UpLeg`), sk.at(`mixamorig${side}UpLeg`, p), _qc.setFromEuler(new THREE.Euler(.52, s * .62, s * .1, 'YXZ')).clone());
    sk.spin(sk.below(`mixamorig${side}Leg`), sk.at(`mixamorig${side}Leg`, p), _qc.setFromEuler(new THREE.Euler(-.3, 0, -s * .1, 'YXZ')).clone());
  }
  for (const i of sk.order) if (!sk.up[i]) sk.local(i, q);
}
/** Put the weapon hand where a SYNTH move wants it: turn and lean the chest, bend the arm, point the weapon. */
function place(sk, o, seated) {
  const m = sk.m, V = () => new THREE.Vector3(), hy = sk.wp[sk.hips * 3 + 1], q = _qc.setFromEuler(new THREE.Euler(o.lean, o.turn, 0)).clone();
  sk.spin(sk.below('mixamorigSpine'), sk.at('mixamorigSpine', V()), q); sk.spin(sk.below('mixamorigNeck'), sk.at('mixamorigNeck', V()), q.clone().invert()); // the head keeps looking ahead
  if (o.nod) sk.spin(sk.below('mixamorigNeck'), sk.at('mixamorigNeck', V()), _qb.setFromAxisAngle(_ve.set(1, 0, 0), o.nod).clone()); // or down at his hands
  const tgt = new THREE.Vector3(o.hand[0] * m + sk.wp[sk.hips * 3], o.hand[1] * m + (seated ? hy - m : 0), o.hand[2] * m + sk.wp[sk.hips * 3 + 2]);
  const a = sk.at('mixamorigRightArm', V()), b = sk.at('mixamorigRightForeArm', V()), c = sk.at('mixamorigRightHand', V()), nb = bend(a, b, c, tgt, new THREE.Vector3(-.55, -.35, -.9), V());
  sk.spin(sk.below('mixamorigRightArm'), a, new THREE.Quaternion().setFromUnitVectors(b.clone().sub(a).normalize(), nb.clone().sub(a).normalize()));
  const b2 = sk.at('mixamorigRightForeArm', V()), c2 = sk.at('mixamorigRightHand', V()); sk.spin(sk.below('mixamorigRightForeArm'), b2, new THREE.Quaternion().setFromUnitVectors(c2.sub(b2).normalize(), tgt.clone().sub(b2).normalize()));
  if (!o.top) { aimHand(sk, o.dir); return; }
  // held like a gun: it runs along the fingers, its upper side is the back of the thumb (see MXG in anim.js); the left hand goes where it is told
  const Y = new THREE.Vector3(...o.dir).normalize(), X = new THREE.Vector3(...o.top); X.addScaledVector(Y, -Y.dot(X)).normalize(); _qa.setFromRotationMatrix(_mb.makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))).toArray(sk.wq, sk.id.mixamorigRightHand * 4);
  const L = new THREE.Vector3(o.left[0] * m + sk.wp[sk.hips * 3], o.left[1] * m + (seated ? hy - m : 0), o.left[2] * m + sk.wp[sk.hips * 3 + 2]), la = sk.at('mixamorigLeftArm', V()), lb = sk.at('mixamorigLeftForeArm', V()), le = bend(la, lb, sk.at('mixamorigLeftHand', V()), L, new THREE.Vector3(.7, -.5, -.6), V());
  sk.spin(sk.below('mixamorigLeftArm'), la, new THREE.Quaternion().setFromUnitVectors(lb.clone().sub(la).normalize(), le.clone().sub(la).normalize()));
  const l2 = sk.at('mixamorigLeftForeArm', V()), h2 = sk.at('mixamorigLeftHand', V()); sk.spin(sk.below('mixamorigLeftForeArm'), l2, new THREE.Quaternion().setFromUnitVectors(h2.sub(l2).normalize(), L.clone().sub(l2).normalize()));
  const f = L.clone().sub(l2).normalize(), P = new THREE.Vector3(-1, -.35, -.25); P.addScaledVector(f, -f.dot(P)).normalize(); _qa.setFromRotationMatrix(_mb.makeBasis(new THREE.Vector3().crossVectors(f, P), f, P)).toArray(sk.wq, sk.id.mixamorigLeftHand * 4); // the wrist straight, the palm toward the crossbow
}
/** The left hand round a bow or a staff (LEFT): the arm brings it there, the wrist turns until the thumb (the bone's -X) points up the weapon. s = how far forward it swings with this step. */
function holdLeft(sk, o, s, seated) {
  const m = sk.m, V = () => new THREE.Vector3(), A = 'mixamorigLeftArm', F = 'mixamorigLeftForeArm', W = 'mixamorigLeftHand', turn = (n, from, to) => sk.spin(sk.below(n), sk.at(n, V()), new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()));
  if (o.hand) {
    const hy = sk.wp[sk.hips * 3 + 1], t = new THREE.Vector3(o.hand[0] * m + sk.wp[sk.hips * 3], o.hand[1] * m + (seated ? hy - m : 0), (o.hand[2] + s) * m + sk.wp[sk.hips * 3 + 2]), a = sk.at(A, V()), b = sk.at(F, V()), e = bend(a, b, sk.at(W, V()), t, new THREE.Vector3(.5, -.6, -.7), V());
    turn(A, b.clone().sub(a), e.clone().sub(a)); const b2 = sk.at(F, V()); turn(F, sk.at(W, V()).sub(b2), t.clone().sub(b2));
  }
  const f = sk.at(W, V()).sub(sk.at(F, V())).normalize(), X = o.dir ? new THREE.Vector3(...o.dir) : new THREE.Vector3(f.x * .7, 1 + f.y * .4, f.z * .7); X.normalize().negate();
  f.addScaledVector(X, -X.dot(f)); if (f.lengthSq() < .02) f.set(0, 0, 1).addScaledVector(X, -X.z); f.normalize(); _qa.setFromRotationMatrix(_mb.makeBasis(X, f, new THREE.Vector3().crossVectors(X, f))).toArray(sk.wq, sk.id[W] * 4);
}
/** The right arm with a weapon carried on the run (CARRY): the hand goes to its place beside the chest, which moves with the body. */
function holdRight(sk, o, s, bob) {
  const m = sk.m, V = () => new THREE.Vector3(), A = 'mixamorigRightArm', F = 'mixamorigRightForeArm', W = 'mixamorigRightHand', turn = (n, from, to) => sk.spin(sk.below(n), sk.at(n, V()), new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()));
  const c = sk.at('mixamorigSpine2', V()), t = new THREE.Vector3(c.x + o.hand[0] * m, c.y + (o.hand[1] - 1.3 + bob) * m, c.z + (o.hand[2] + s) * m), a = sk.at(A, V()), b = sk.at(F, V()), e = bend(a, b, sk.at(W, V()), t, new THREE.Vector3(...o.pole), V());
  turn(A, b.clone().sub(a), e.clone().sub(a)); const b2 = sk.at(F, V()); turn(F, sk.at(W, V()).sub(b2), t.clone().sub(b2)); aimHand(sk, o.dir);
}
/** A crossbow lies on the palm of the left hand, a forearm's length ahead of the right one (which holds its handle: +X = its top side, +Y = where it points). */
function brace(sk) {
  const V = () => new THREE.Vector3(), R = _qa.fromArray(sk.wq, sk.id.mixamorigRightHand * 4).clone(), ax = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(R), Z = ax(1, 0, 0), Y = ax(0, .55, -.84).normalize(), c = sk.m * .01;
  const W = sk.at('mixamorigRightHand', V()).add(ax(8.6, 41, 3.7).multiplyScalar(c)).addScaledVector(Y, -9.5 * c).addScaledVector(Z, -5 * c), A = 'mixamorigLeftArm', F = 'mixamorigLeftForeArm', H = 'mixamorigLeftHand', a = sk.at(A, V()), b = sk.at(F, V()), e = bend(a, b, sk.at(H, V()), W, new THREE.Vector3(.7, -.8, -.1), V());
  const turn = (n, from, to) => sk.spin(sk.below(n), sk.at(n, V()), new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())); turn(A, b.clone().sub(a), e.clone().sub(a)); const b2 = sk.at(F, V()); turn(F, sk.at(H, V()).sub(b2), W.clone().sub(b2));
  _qa.setFromRotationMatrix(_mb.makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)).toArray(sk.wq, sk.id[H] * 4);
}
/** An empty arm swings as people walk and run: forward with the opposite leg, the elbow bent more the faster he goes. s = -1 (back) .. 1 (forward), g = 0 (strolling) .. 1 (running). */
function swingArm(sk, side, s, g) {
  const V = () => new THREE.Vector3(), out = side === 'Left' ? 1 : -1, th = -.04 - .16 * g + s * (.3 + .32 * g), el = .24 + 1.12 * g + s * (.1 + .2 * g), arm = `mixamorig${side}Arm`, fore = `mixamorig${side}ForeArm`;
  const a = sk.at(arm, V()), b = sk.at(fore, V()); sk.spin(sk.below(arm), a, new THREE.Quaternion().setFromUnitVectors(b.sub(a).normalize(), new THREE.Vector3(out * .2, -Math.cos(th), Math.sin(th)).normalize()));
  const e = sk.at(fore, V()), h = sk.at(`mixamorig${side}Hand`, V()); sk.spin(sk.below(fore), e, new THREE.Quaternion().setFromUnitVectors(h.sub(e).normalize(), new THREE.Vector3(-out * (.04 + .3 * g * Math.max(0, .4 + s)), -Math.cos(th + el), Math.sin(th + el)).normalize()));
}
/** Both hands out in front of the chest, elbows a little bent, palms forward; `lean` = how far he puts his weight into it. */
function reach(sk, lean) {
  const V = () => new THREE.Vector3(), aim = (bone, tip, dir) => { const a = sk.at(bone, V()); sk.spin(sk.below(bone), a, new THREE.Quaternion().setFromUnitVectors(sk.at(tip, V()).sub(a).normalize(), dir.normalize())); };
  if (lean) { const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, 0)); sk.spin(sk.below('mixamorigSpine'), sk.at('mixamorigSpine', V()), q); sk.spin(sk.below('mixamorigNeck'), sk.at('mixamorigNeck', V()), q.clone().invert()); }
  for (const [side, out] of [['Left', 1], ['Right', -1]]) {
    aim(`mixamorig${side}Arm`, `mixamorig${side}ForeArm`, new THREE.Vector3(out * .16, -Math.cos(.95), Math.sin(.95))); aim(`mixamorig${side}ForeArm`, `mixamorig${side}Hand`, new THREE.Vector3(-out * .12, -.02, 1));
    const h = `mixamorig${side}Hand`, Y = new THREE.Vector3(0, .85, .5).normalize(), Z = new THREE.Vector3(0, -.5, .85).normalize(); _qa.setFromRotationMatrix(_mb.makeBasis(new THREE.Vector3().crossVectors(Y, Z), Y, Z)).toArray(sk.wq, sk.id[h] * 4); // fingers up, palm ahead
  }
}
/** Turn the right hand so that its weapon points along dir: the weapon runs along the bone's +X (see MXR in anim.js), the fingers (+Y) as near to the forearm's line as they can be. */
function aimHand(sk, dir) {
  const V = () => new THREE.Vector3(), X = new THREE.Vector3(...dir).normalize(), Y = sk.at('mixamorigRightHand', V()).sub(sk.at('mixamorigRightForeArm', V())).normalize(); Y.addScaledVector(X, -Y.dot(X)); if (Y.lengthSq() < .01) Y.set(0, -1, 0).addScaledVector(X, X.y); Y.normalize();
  _qa.setFromRotationMatrix(_mb.makeBasis(X, Y, new THREE.Vector3().crossVectors(X, Y))).toArray(sk.wq, sk.id.mixamorigRightHand * 4);
}
