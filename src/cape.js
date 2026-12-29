// Cloaks. The hero you play as wears real cloth: a small net of points that hangs from his shoulders, swings and trails as he runs,
// flaps in the wind and lies over his back, his legs and the rump of his horse (Cape, worked out on the processor for this one figure).
// Everyone else's cloak is a fixed shape carried by back, hips and thighs (capeGeo, part of the figure anim.js draws).
import * as THREE from 'three';

const C = 9, R = 12, F = 2; // the net: columns, rows; F = how much finer the drawn cloth is
const LONG = 1.42, ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BACK = [[.4, .13], [.3, .2], [.15, .235], [0, .2], [-.2, .2], [-.4, .27], [-.62, .2], [-1.4, .2]]; // how far the armour stands out behind the spine, by height (measured from the breastbone up)
const deep = y => { for (let i = 0; i + 1 < BACK.length; i++) { const [a, p] = BACK[i], [b, q] = BACK[i + 1]; if (y >= b) return y >= a ? p : q + (p - q) * (y - b) / (a - b); } return .2; };
/** The cloak at rest, in the space of the breastbone (x left, y up, z forward; before the figure is scaled). u across 0..1, v down 0..1. */
function shape(u, v, riding, out) {
  const s = u * 2 - 1, y = .34 - .05 * s * s * (1 - v) - LONG * v, w = .25 + .25 * v ** .8; let z = -deep(y) - .03 - .06 * v - .042 * Math.cos(u * Math.PI * 5) * ss(.08, .6, v) + .12 * s * s * (1 - v) * (1 - v), h = y;
  if (riding && v > .27) { const a = (Math.min(v, .5) - .27) * LONG, b = Math.max(0, v - .5) * LONG; h = .34 - LONG * .27 - a * .1 - b * .5; z = -.29 - a - b * .86; } // over the high back of the saddle, and down over the horse's
  return out.set(s * w, h, z);
}
/** Would this point (in the space of the breastbone) stick out behind the hanging cloak? */
export const behindCape = p => { const v = Math.max(0, (.34 - p.y) / LONG), s = p.x / (.25 + .25 * v ** .8); return p.y < .36 && v < .5 && Math.abs(s) < 1.12 && p.z < .025 - deep(p.y) - .06 * v + .12 * s * s * (1 - v) * (1 - v); };
/** How dark the wool is dyed (dark yellow would be green). */
const dye = c => (c.r > .3 && c.g > c.r * .4 ? .84 : .56);
/** How much light a fold of the cloth catches, across the cloak. */
const fold = u => .5 + .5 * Math.cos(u * Math.PI * 10);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

/** The fixed cloak, ready to be merged into a figure: M = breastbone space to the figure's rest pose, idx = its bone numbers. */
/** long: 1 = down to the calves (the heroes), less = a soldier's short cloak. */
export function capeGeo(M, idx, team, riding, light, long = 1) {
  const U = light ? [0, .06, .06, .5, .94, .94, 1] : [0, .05, .05, .16, .27, .38, .5, .62, .73, .84, .95, .95, 1], V = light ? (long < 1 ? [0, .4, .9, .9, 1] : [0, .25, .5, .75, .96, .96, 1]) : long < 1 ? [0, .2, .45, .7, .92, .92, 1] : [0, .08, .18, .28, .38, .48, .58, .68, .78, .87, .955, .955, 1]; // (a line that comes twice: the hem's sharp edge)
  const nu = U.length - 1, nv = V.length - 1, n = (nu + 1) * (nv + 1), P = new Float32Array(n * 3), col = new Float32Array(n * 3), I = new Float32Array(n * 4), W = new Float32Array(n * 4), ix = [], tint = new THREE.Color(team), cloth = tint.clone().multiplyScalar(dye(tint) + .06), gold = new THREE.Color(0xb98f3a);
  const id = k => idx['mixamorig' + k];
  for (let j = 0, i = 0; j <= nv; j++) for (let k = 0; k <= nu; k++, i++) {
    const u = U[k], v = V[j], rim = k < 2 || k > nu - 2 || j > nv - 2; shape(riding && long < 1 ? .5 + (u - .5) * .86 : u, riding ? v * long : v * .84 * long, riding, _v).applyMatrix4(M).toArray(P, i * 3); // (a little shorter than the real one: the legs must not come through)
    const c = rim ? gold : cloth, f = rim ? 1 : (.62 + .5 * fold(u)) * (1 - .22 * v * v); col.set([c.r * f, c.g * f, c.b * f], i * 3);
    const low = ss(.15, .55, v * long), leg = riding ? 0 : .5 * ss(.5, 1, v * long) * low; I.set([id('Spine2'), id('Hips'), id('LeftUpLeg'), id('RightUpLeg')], i * 4); W.set([1 - low, low - leg, leg * u, leg * (1 - u)], i * 4);
    if (j < nv && k < nu && U[k + 1] > u && V[j + 1] > v) { const a = i, b = i + 1, d = i + nu + 1, e = d + 1; ix.push(a, b, d, b, e, d); }
  }
  const make = (flip, dark) => { const g = new THREE.BufferGeometry(), A = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s)); A('position', P.slice(), 3); A('uv', new Float32Array(n * 2).map((_, i) => (i & 1 ? 2 / 256 : -1)), 2); A('color', dark ? col.map(x => x * .4) : col, 3); A('aSkinI', I.slice(), 4); A('aSkinW', W.slice(), 4); g.setIndex(flip ? ix.slice().reverse() : ix); g.computeVertexNormals(); return g; };
  return [make(false, false), make(true, true)];
}

const looks = new Map();
/** The cloth: wool in the side's colour with a woven gold border and the people's sign. */
export function capeMaterials(team, civ, pbr) {
  const key = team + civ + pbr; if (looks.has(key)) return looks.get(key);
  const w = 256, h = 384, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), t = new THREE.Color(team), css = k => '#' + t.clone().multiplyScalar(k).getHexString(); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = css(dye(t)); x.fillRect(0, 0, w, h); for (let i = 0; i < w; i++) { const f = fold(i / w) - .5; x.fillStyle = f > 0 ? `rgba(255,255,255,${f * .16})` : `rgba(0,0,0,${-f * .42})`; x.fillRect(i, 0, 1, h); } for (let i = 0; i < w; i += 2) { x.fillStyle = `rgba(0,0,0,${r() * .08})`; x.fillRect(i, 0, 1, h); } for (let i = 0; i < h; i += 2) { x.fillStyle = `rgba(255,255,255,${r() * .035})`; x.fillRect(0, i, w, 1); }
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.3)'); g.addColorStop(.35, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.36)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  const gold = '#b98f3a', dark = '#59401a', E = 11, B = 19; x.fillStyle = gold; x.fillRect(0, 0, E, h); x.fillRect(w - E, 0, E, h); x.fillRect(0, h - B, w, B); x.fillStyle = dark; for (const e of [E + 3, w - E - 5]) x.fillRect(e, 0, 2, h - B - 3); x.fillRect(E + 3, h - B - 5, w - 2 * E - 6, 2);
  for (let i = 0; i < h; i += 10) for (const e of [3, w - 8]) x.fillRect(e, i, 5, 4); for (let i = 4; i < w; i += 12) { x.beginPath(); x.moveTo(i, h - 10); x.lineTo(i + 4, h - 15); x.lineTo(i + 8, h - 10); x.lineTo(i + 4, h - 5); x.fill(); }
  x.save(); x.translate(w / 2, h * .53); x.scale(.8, .8); x.fillStyle = x.strokeStyle = t.r > .3 && t.g > t.r * .15 ? '#33200f' : gold; x.lineWidth = 7; const ring = (rad, a = 0, b = 7) => { x.beginPath(); x.arc(0, 0, rad, a, b); x.stroke(); }, poly = (...p) => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); };
  if (civ === 'romans') { poly([0, -46], [10, -30], [10, 26], [0, 44], [-10, 26], [-10, -30]); for (const e of [-1, 1]) { poly([e * 8, -20], [e * 58, -40], [e * 50, -16], [e * 40, -4], [e * 28, 8], [e * 8, 12]); } x.lineWidth = 6; ring(66, .7, 2.44); }
  else if (civ === 'chinese') { ring(50); x.lineWidth = 5; ring(38, .4, 5.4); poly([0, -26], [24, 0], [0, 26], [-24, 0]); x.fillStyle = css(dye(t)); poly([0, -11], [11, 0], [0, 11], [-11, 0]); }
  else if (civ === 'norse') { // a longship under sail
    x.beginPath(); x.moveTo(-56, -14); x.quadraticCurveTo(-50, 38, 0, 38); x.quadraticCurveTo(50, 38, 56, -14); x.quadraticCurveTo(38, 14, 0, 14); x.quadraticCurveTo(-38, 14, -56, -14); x.closePath(); x.fill(); // the hull
    for (const s of [-1, 1]) { x.beginPath(); x.arc(s * 49, -18, 8, 0, 7); x.stroke(); } // the curled heads
    x.beginPath(); x.moveTo(0, 14); x.lineTo(0, -64); x.stroke(); x.beginPath(); x.moveTo(-32, -54); x.quadraticCurveTo(0, -46, 32, -54); x.quadraticCurveTo(42, -28, 30, -4); x.quadraticCurveTo(0, 6, -30, -4); x.quadraticCurveTo(-42, -28, -32, -54); x.closePath(); x.stroke(); }
  else if (civ === 'mongols') { x.beginPath(); x.arc(0, -22, 19, 0, 7); x.fill(); x.lineWidth = 9; x.beginPath(); x.arc(0, -14, 40, .35, 2.79); x.stroke(); poly([0, -76], [9, -56], [0, -46], [-9, -56]); }
  else for (let i = 0; i < 4; i++) { x.rotate(Math.PI / 2); poly([-7, -8], [-20, -56], [20, -56], [7, -8]); }
  x.restore();
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const S = o => (pbr ? new THREE.MeshStandardMaterial({ roughness: .86, metalness: 0, ...o }) : new THREE.MeshLambertMaterial(o)), l = [S({ map }), S({ color: t.clone().multiplyScalar(.2), side: THREE.BackSide })]; looks.set(key, l); return l;
}

export class Cape {
  constructor(scene, team, civ, pbr, shadows, riding, ground) {
    this.ground = ground;
    const nu = (C - 1) * F + 1, nv = (R - 1) * F + 1, g = this.g = new THREE.BufferGeometry(), uv = new Float32Array(nu * nv * 2), ix = [];
    this.nu = nu; this.nv = nv; this.riding = riding; this.pos = new THREE.BufferAttribute(new Float32Array(nu * nv * 3), 3).setUsage(THREE.DynamicDrawUsage); this.nor = new THREE.BufferAttribute(new Float32Array(nu * nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    for (let j = 0, i = 0; j < nv; j++) for (let k = 0; k < nu; k++, i++) { uv[i * 2] = k / (nu - 1); uv[i * 2 + 1] = 1 - j / (nv - 1); if (j < nv - 1 && k < nu - 1) ix.push(i, i + 1, i + nu, i + 1, i + nu + 1, i + nu); }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(ix);
    this.meshes = capeMaterials(team, civ, pbr).map((m, i) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.castShadow = shadows && !i; o.receiveShadow = !i; o.renderOrder = 2; /* (with the men: anim.js) */ scene.add(o); return o; });
    const n = C * R; this.P = new Float32Array(n * 3); this.O = new Float32Array(n * 3); this.rest = new Float32Array(n * 3); this.floor = new Float32Array(n); this.X = new THREE.Matrix4(); this.k = 0; this.t = 0; this.h0 = 1 / 60;
    for (let j = 0, i = 0; j < R; j++) for (let c = 0; c < C; c++, i++) shape(c / (C - 1), j / (R - 1), riding, _v).toArray(this.rest, i * 3);
    // threads: [point, point, length, give]
    this.L = []; const tie = (a, b, s) => { const A = this.rest, x = A[a * 3] - A[b * 3], y = A[a * 3 + 1] - A[b * 3 + 1], z = A[a * 3 + 2] - A[b * 3 + 2]; this.L.push([a, b, Math.hypot(x, y, z), s]); };
    for (let j = 0; j < R; j++) for (let c = 0; c < C; c++) { const i = j * C + c; if (j + 1 < R) tie(i, i + C, .5); if (c + 1 < C) tie(i, i + 1, .5); if (j + 1 < R && c + 1 < C) { tie(i, i + C + 1, .2); tie(i + 1, i + C, .2); } if (j + 2 < R) tie(i, i + 2 * C, .22); if (c + 2 < C) tie(i, i + 2, .2); }
  }
  dispose() { for (const m of this.meshes) m.removeFromParent(); this.g.dispose(); }
  /** After the figure is posed. sk = its skeleton, mesh = the figure, yaw = the way it faces, on = is it to be seen. */
  update(dt, sk, mesh, yaw, on) {
    for (const m of this.meshes) m.visible = on; if (!on) { this.k = 0; return; }
    const id = sk.id.mixamorigSpine2, W = mesh.matrixWorld, X = this.X.compose(sk.at('mixamorigSpine2', _a), _q.fromArray(sk.wq, id * 4), _b.setScalar(sk.sc)).premultiply(W), k = _v.setFromMatrixColumn(X, 0).length(), { P, O, rest, L } = this, n = C * R;
    const ax = X.elements[12], ay = X.elements[13], az = X.elements[14], far = Math.hypot(ax - this.ax, ay - this.ay, az - this.az); this.ax = ax; this.ay = ay; this.az = az;
    if (!this.k || far > 1.3 || Math.abs(k / this.k - 1) > .05) { this.k = k; for (let i = 0; i < n; i++) _v.fromArray(rest, i * 3).applyMatrix4(X).toArray(P, i * 3); O.set(P); }
    const top = []; for (let c = 0; c < C * 2; c++) top.push(_v.fromArray(rest, c * 3).applyMatrix4(X).clone()); // the seam at the shoulders, and the row below it (half held)
    // what it lies on: his back, his arms and legs, his horse
    const J = (name, o) => sk.at('mixamorig' + name, o).applyMatrix4(W).clone(), caps = [], limb = (a, b, r) => caps.push([a, b, r * k]); for (const s of ['Left', 'Right']) { const h = J(s + 'UpLeg', _c), q = J(s + 'Leg', _c), f = J(s + 'Foot', _c); if (!this.riding) { limb(h, q, .15); limb(q, f, .155); } limb(J(s + 'Arm', _c), J(s + 'ForeArm', _c), .1); limb(J(s + 'ForeArm', _c), J(s + 'Hand', _c), .08); }
    const hip = J('Hips', _c); if (this.riding) { const e = mesh.scale.x, fx = Math.sin(yaw), fz = Math.cos(yaw), at = (z, y, x = 0) => new THREE.Vector3(hip.x + (fx * z + fz * x) * e, hip.y + y * e, hip.z + (fz * z - fx * x) * e); caps.push([at(-1.08, -.35), at(.2, -.46), .39 * e], [at(-.4, .06, -.25), at(-.4, .06, .25), .11 * e]); } // the horse's back, and the high back of the saddle
    const chest = new THREE.Vector3(ax, ay, az), up = _w.subVectors(chest, hip).normalize().clone(), back = _v.setFromMatrixColumn(X, 2).normalize().multiplyScalar(-1).clone(); if (Math.hypot(back.x, back.z) < .3) back.set(-Math.sin(yaw), 0, -Math.cos(yaw)); const side = _w.crossVectors(up, back).normalize().clone();
    for (let i = C * 5; i < n; i++) this.floor[i] = this.ground(P[i * 3], P[i * 3 + 2]) + .03;
    const steps = dt > 1 / 45 ? 2 : 1, h = Math.min(1 / 45, Math.max(1 / 240, dt / steps));
    for (let q = 0; q < steps && dt > 0; q++) {
      this.t += h; const keep = Math.exp(-h * 3) * h / this.h0; this.h0 = h; const T = this.t, gust = 1.1 + .9 * Math.sin(T * .7) + .5 * Math.sin(T * 1.9 + 1), hh = h * h;
      for (let i = C; i < n; i++) { const a = i * 3, x = P[a], y = P[a + 1], z = P[a + 2], w = gust * (1 + .8 * Math.sin(T * 3.1 + x * 2.3 + (i / C | 0) * .6)); P[a] = x + (x - O[a]) * keep + w * .8 * hh; P[a + 1] = y + (y - O[a + 1]) * keep + (-13 + w * .3 * Math.sin(T * 4.3 + z * 3)) * hh; P[a + 2] = z + (z - O[a + 2]) * keep + w * .6 * hh; O[a] = x; O[a + 1] = y; O[a + 2] = z; }
      for (let c = 0; c < C; c++) { top[c].toArray(P, c * 3); const a = (C + c) * 3, e = top[C + c]; P[a] += (e.x - P[a]) * .5; P[a + 1] += (e.y - P[a + 1]) * .5; P[a + 2] += (e.z - P[a + 2]) * .5; }
      for (let i = C * 2; i < n; i++) { // every thread finds its way back to its own place (a cloak thrown over itself falls open again), and none flies above the shoulders for long
        const a = i * 3, d = (rest[a] * k + (P[a] - ax) * side.x + (P[a + 1] - ay) * side.y + (P[a + 2] - az) * side.z) * .07, e = Math.max(0, P[a + 1] - ay - .3 * k) * .12; for (const V of [P, O]) { V[a] -= side.x * d; V[a + 1] -= side.y * d + e; V[a + 2] -= side.z * d; }
        const x = P[a] - O[a], y = P[a + 1] - O[a + 1], z = P[a + 2] - O[a + 2], l = Math.sqrt(x * x + y * y + z * z), m = 9 * h; if (l > m) { const s = m / l; O[a] = P[a] - x * s; O[a + 1] = P[a + 1] - y * s; O[a + 2] = P[a + 2] - z * s; } // (cloth is never quicker than 9 m a second)
      }
      for (let it = 0; it < 5; it++) {
        for (const [a, b, l0, give] of L) { const A = a * 3, B = b * 3, x = P[B] - P[A], y = P[B + 1] - P[A + 1], z = P[B + 2] - P[A + 2], l = Math.sqrt(x * x + y * y + z * z) || 1, d = (l - l0 * k) / l * give, fa = a < C ? 0 : b < C ? 2 : 1, fb = b < C ? 0 : a < C ? 2 : 1; P[A] += x * d * fa; P[A + 1] += y * d * fa; P[A + 2] += z * d * fa; P[B] -= x * d * fb; P[B + 1] -= y * d * fb; P[B + 2] -= z * d * fb; }
        for (let i = C; i < n; i++) { // it does not stretch: never farther from the seam than its own length
          const a = i * 3, t = (i % C) * 3, l = (i / C | 0) / (R - 1) * LONG * k * 1.04, x = P[a] - P[t], y = P[a + 1] - P[t + 1], z = P[a + 2] - P[t + 2], d = Math.sqrt(x * x + y * y + z * z); if (d > l) { const e = l / d; P[a] = P[t] + x * e; P[a + 1] = P[t + 1] + y * e; P[a + 2] = P[t + 2] + z * e; }
        }
        if (it > 2) for (let i = C; i < n; i++) {
          const a = i * 3; let x = P[a], y = P[a + 1], z = P[a + 2]; const dx = x - chest.x, dy = y - chest.y, dz = z - chest.z, hi = (dx * up.x + dy * up.y + dz * up.z) / k, sd = Math.abs(dx * side.x + dy * side.y + dz * side.z) / k, bk = dx * back.x + dy * back.y + dz * back.z;
          if (hi > -.62 && sd < .42) { const need = (deep(hi) + .02 - (sd > .28 ? (sd - .28) * 1.2 : 0)) * k - bk; if (need > 0) { x += back.x * need; y += back.y * need; z += back.z * need; } }
          for (const [p, e, r] of caps) { const ex = e.x - p.x, ey = e.y - p.y, ez = e.z - p.z, t = Math.min(1, Math.max(0, ((x - p.x) * ex + (y - p.y) * ey + (z - p.z) * ez) / (ex * ex + ey * ey + ez * ez || 1))), cx = x - p.x - ex * t, cy = y - p.y - ey * t, cz = z - p.z - ez * t, d2 = cx * cx + cy * cy + cz * cz; if (d2 < r * r) { const d = Math.sqrt(d2) || .001, m = (r - d) / d; x += cx * m; y += cy * m; z += cz * m; if (cx * back.x + cz * back.z < 0 && !this.riding) { x += back.x * r * .5; z += back.z * r * .5; } } }
          if (i >= C * 5 && y < this.floor[i]) y = this.floor[i];
          O[a] += (x - P[a]) * .85; O[a + 1] += (y - P[a + 1]) * .85; O[a + 2] += (z - P[a + 2]) * .85; P[a] = x; P[a + 1] = y; P[a + 2] = z; // (being pushed aside gives it no speed)
        }
      }
    }
    this.draw();
  }
  /** The drawn cloth: a smooth surface through the net. */
  draw() {
    const { P, nu, nv } = this, Q = this.pos.array, N = this.nor.array, cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), row = this.row || (this.row = new Float32Array(R * nu * 3));
    for (let j = 0; j < R; j++) for (let i = 0; i < nu; i++) { const c = Math.min(C - 2, i / F | 0), t = i / F - c, o = (j * nu + i) * 3, a = (j * C + Math.max(0, c - 1)) * 3, b = (j * C + c) * 3, d = b + 3, e = (j * C + Math.min(C - 1, c + 2)) * 3; for (let k = 0; k < 3; k++) row[o + k] = cr(P[a + k], P[b + k], P[d + k], P[e + k], t); }
    for (let j = 0; j < nv; j++) { const c = Math.min(R - 2, j / F | 0), t = j / F - c, A = Math.max(0, c - 1) * nu * 3, B = c * nu * 3, D = B + nu * 3, E = Math.min(R - 1, c + 2) * nu * 3; for (let i = 0; i < nu * 3; i++) Q[j * nu * 3 + i] = cr(row[A + i], row[B + i], row[D + i], row[E + i], t); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const o = (j * nu + i) * 3, l = (j * nu + Math.max(0, i - 1)) * 3, r = (j * nu + Math.min(nu - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * nu + i) * 3, d = (Math.min(nv - 1, j + 1) * nu + i) * 3, ax = Q[r] - Q[l], ay = Q[r + 1] - Q[l + 1], az = Q[r + 2] - Q[l + 2], bx = Q[u] - Q[d], by = Q[u + 1] - Q[d + 1], bz = Q[u + 2] - Q[d + 2], x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, m = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[o] = x * m; N[o + 1] = y * m; N[o + 2] = z * m;
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }
}
