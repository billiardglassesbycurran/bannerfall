// The horses: a living coat (dark legs, white socks, a blaze, the play of the muscles), a mane and tail that hang in strands, and tack
// that fits: saddle cloths and the knights' long trappers are cut from the horse's own skin and the straps run round it, so they move with it.
// anim.js asks for horseGeo (the shape, in the rest pose) and horseMap (one picture per side: coat, hair and cloths together).
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const W = 512, H = 1024, R = .55, BEND = R * (Math.PI / 2 - 1); // R: about half a horse's width
const AREA = { coat: [0, 14, 512, 440], hair: [0, 462, 512, 128], plain: [2, 598, 164, 108], steppe: [174, 598, 164, 108], rich: [346, 598, 164, 108], knight: [0, 714, 512, 150], cross: [0, 872, 512, 150] }; // where things are in the picture: x, y, width, height
const COATS = {
  bay: { base: 0x5c2e16, light: 0x8a5429, dark: 0x351a0c, legs: 0x17100c, hair: 0x18120e, nose: 0x2b1d17, socks: [0, 0, 0, .62], blaze: .55 },
  chestnut: { base: 0x643519, light: 0x92602f, dark: 0x3f2110, legs: 0x57301a, hair: 0xb79468, nose: 0x5e3d2e, socks: [.75, 0, .95, 1.0], blaze: 1 },
  black: { base: 0x2b1f19, light: 0x453429, dark: 0x140e0b, legs: 0x0f0b0a, hair: 0x0e0b0a, nose: 0x1c1512, socks: [0, 0, .6, 0], blaze: .35 },
  grey: { base: 0xa39f97, light: 0xc9c5bc, dark: 0x8a8781, legs: 0x64615d, hair: 0xb4b1aa, nose: 0x4a4440, socks: [0, 0, 0, 0], blaze: 0, dapple: 2.2 },
  white: { base: 0xe6e1d6, light: 0xf6f3ec, dark: 0xc4bdb0, legs: 0xb8b0a4, hair: 0xf7f2e4, nose: 0x7d6f68, socks: [0, 0, 0, 0], blaze: 0 },
};
const LEATHER = 0x3b2415, STEEL = 0xd6dbe1, BRASS = 0xb08a4a;
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const bow = n => { n = Math.max(-1, Math.min(1, n)); return R * (Math.asin(n) - n); }; // how much longer the way round a flank is than the straight line
const long = v => v.z + bow(v.nz), high = v => v.y + bow(v.ny); // places on the skin: along the horse, and up its side
const face = v => ({ t: ((v.z - 2.45) * .747 - (v.y - 4.35) * .664) / 1.2, q: (v.y - 4.35) * .747 + (v.z - 2.45) * .664 }); // on the head: t = 0 between the ears .. 1 at the nose, q = how far forward of its middle

// ---------- the skin as loose triangles ----------
/** Corners know where they are, which way they face and which bones carry them. */
function skin(parts, names) {
  const out = [];
  for (const p of parts) {
    if (names && !names.includes(p.material.name)) continue;
    const g = p.geometry.clone().applyMatrix4(p.bindMatrix), P = g.attributes.position, N = g.attributes.normal, I = g.attributes.skinIndex, Q = g.attributes.skinWeight, ix = g.index; let tri = [];
    for (let i = 0; i < (ix ? ix.count : P.count); i++) {
      const v = ix ? ix.getX(i) : i, w = []; for (let k = 0; k < 4; k++) if (Q.getComponent(v, k) > .001) w.push([I.getComponent(v, k), Q.getComponent(v, k)]);
      tri.tail = p.material.name === 'Hair'; tri.push({ x: P.getX(v), y: P.getY(v), z: P.getZ(v), nx: N.getX(v), ny: N.getY(v), nz: N.getZ(v), w }); if (tri.length === 3) { out.push(tri); tri = []; }
    }
  }
  return out;
}
function between(a, b, t) {
  const v = {}, w = {}; for (const k of ['x', 'y', 'z', 'nx', 'ny', 'nz']) v[k] = a[k] + (b[k] - a[k]) * t;
  const l = Math.hypot(v.nx, v.ny, v.nz) || 1; v.nx /= l; v.ny /= l; v.nz /= l;
  for (const [s, k] of [[a, 1 - t], [b, t]]) for (const [i, x] of s.w) w[i] = (w[i] || 0) + x * k;
  v.w = Object.entries(w).map(([i, x]) => [+i, x]).sort((p, q) => q[1] - p[1]).slice(0, 4); return v;
}
/** The part of the skin where every one of these measures is above zero, with clean edges. */
function cut(tris, keep) {
  const out = [];
  for (let poly of tris) {
    for (const f of keep) { const next = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], p = f(a), q = f(b); if (p >= 0) next.push(a); if ((p >= 0) !== (q >= 0)) next.push(between(a, b, p / (p - q))); } poly = next; if (poly.length < 3) break; }
    for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]);
  }
  return out;
}
/** Triangles to geometry. to(v) gives the corner's new place, spot(v) its place in the picture (none = plain colour), col its colour. */
function sew(tris, to, spot, col, metal) {
  const n = tris.length * 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2).fill(2 / W), C = new Float32Array(n * 3), I = new Float32Array(n * 4), Q = new Float32Array(n * 4), c = new THREE.Color(col ?? 0xffffff); let i = 0;
  for (const t of tris) for (const v of t) {
    P.set(to(v), i * 3); N.set([v.nx, v.ny, v.nz], i * 3); C.set([c.r, c.g, c.b], i * 3); if (spot) T.set(spot(v), i * 2); else { T[i * 2 + 1] = 2 / H; if (metal) T[i * 2 + 1] = -1; }
    const s = v.w.reduce((a, e) => a + e[1], 0) || 1; v.w.forEach((e, k) => { I[i * 4 + k] = e[0]; Q[i * 4 + k] = e[1] / s; }); i++;
  }
  const g = new THREE.BufferGeometry(), A = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s)); A('position', P, 3); A('normal', N, 3); A('uv', T, 2); A('color', C, 3); A('aSkinI', I, 4); A('aSkinW', Q, 4); return mergeVertices(g, 1e-4);
}
const out = (v, d) => [v.x + v.nx * d, v.y + v.ny * d, v.z + v.nz * d];
/** A strap: where a plane cuts the skin, a flat band that hugs it. */
function strap(tris, [ox, oy, oz], [ax, ay, az], w, lift, keep) {
  const f = v => (v.x - ox) * ax + (v.y - oy) * ay + (v.z - oz) * az, res = [];
  for (const t of tris) {
    const d = t.map(f), e = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if ((d[i] >= 0) !== (d[j] >= 0)) e.push(between(t[i], t[j], d[i] / (d[i] - d[j]))); }
    if (e.length !== 2 || (keep && !e.every(keep))) continue;
    const side = (v, s) => { const k = ax * v.nx + ay * v.ny + az * v.nz, x = ax - v.nx * k, y = ay - v.ny * k, z = az - v.nz * k, l = (Math.hypot(x, y, z) || 1) / (w / 2 * s), p = out(v, lift); return { ...v, x: p[0] + x / l, y: p[1] + y / l, z: p[2] + z / l }; };
    let [a, b] = e; const A = side(a, 1), B = side(b, 1), C = side(b, -1), D = side(a, -1);
    const nx = (B.y - A.y) * (D.z - A.z) - (B.z - A.z) * (D.y - A.y), ny = (B.z - A.z) * (D.x - A.x) - (B.x - A.x) * (D.z - A.z), nz = (B.x - A.x) * (D.y - A.y) - (B.y - A.y) * (D.x - A.x);
    if (nx * a.nx + ny * a.ny + nz * a.nz > 0) res.push([A, B, D], [B, C, D]); else res.push([A, D, B], [B, D, C]);
  }
  return res;
}
const same = v => [v.x, v.y, v.z];

// ---------- the coat ----------
function hollows(geos) { // how hollow (+) or round (-) the skin is at each corner: shades the muscles
  const m = new Map(), key = (P, i) => `${Math.round(P.getX(i) * 400)},${Math.round(P.getY(i) * 400)},${Math.round(P.getZ(i) * 400)}`;
  for (const g of geos) { const P = g.attributes.position, I = g.index; for (let i = 0; i < (I ? I.count : P.count); i += 3) for (let k = 0; k < 3; k++) { const a = I ? I.getX(i + k) : i + k, K = key(P, a), e = m.get(K) || m.set(K, [0, 0, 0, 0]).get(K); for (const j of [1, 2]) { const b = I ? I.getX(i + (k + j) % 3) : i + (k + j) % 3; e[0] += P.getX(b); e[1] += P.getY(b); e[2] += P.getZ(b); e[3]++; } } }
  return (P, N, i) => { const e = m.get(key(P, i)), x = e[0] / e[3] - P.getX(i), y = e[1] / e[3] - P.getY(i), z = e[2] / e[3] - P.getZ(i); return (x * N.getX(i) + y * N.getY(i) + z * N.getZ(i)) / (Math.hypot(x, y, z) * .4 + .06); };
}
function paint(g, name, coat, hollow) {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, T = g.attributes.uv, c = new THREE.Color(), K = {}; for (const k of ['base', 'light', 'dark', 'legs', 'hair', 'nose']) K[k] = new THREE.Color(coat[k]);
  const white = new THREE.Color(0xd6cfc2), hoof = new THREE.Color(0x352c25), pale = new THREE.Color(0x8d7c66);
  for (let i = 0; i < P.count; i++) {
    const v = { x: P.getX(i), y: P.getY(i), z: P.getZ(i), nx: N.getX(i), ny: N.getY(i), nz: N.getZ(i) }, { x, y, z } = v, sock = coat.socks[(z > 0 ? 0 : 2) + (x > 0 ? 0 : 1)];
    if (/Eye/.test(name)) { c.set(name === 'Eye_Black' ? 0x050302 : 0x2c1a0f); T.setXY(i, 2 / W, 2 / H); }
    else if (name === 'Hair') {
      const tail = z < -1, k = tail ? (3.35 - y) / 2 : (4.65 - y) / 1.4; c.copy(K.hair).multiplyScalar(tail ? 1.15 - .5 * k : .8 + .3 * k);
      T.setXY(i, x * .9 + z * .55 + y * .06, (AREA.hair[1] + 4 + Math.min(1, Math.max(0, k)) * 46) / H);
    } else {
      const { t, q } = face(v), head = z > 2.35 && y > 3.2, leg = 1 - ss(1.05, 1.95, y), n = Math.sin(x * 3.1 + z * 1.7) * Math.sin(y * 2.7 - z * 2.3) + .5 * Math.sin(x * 7.3 - y * 5.1) * Math.sin(z * 6.7 + y * 3);
      c.copy(K.base).lerp(K.light, .55 * ss(.35, .95, Math.abs(v.nx)) * ss(1.9, 2.5, y) + .2 * n).lerp(K.dark, .6 * ss(.55, 1, v.ny) * ss(2.2, 3, y)).lerp(K.legs, leg);
      if (name === 'Hooves') c.copy(sock ? pale : hoof);
      else {
        if (sock) c.lerp(white, 1 - ss(sock - .1, sock + .06, y));
        if (head) { c.lerp(K.nose, ss(.74, .95, t)); if (coat.blaze) c.lerp(white, (1 - ss(.045 * coat.blaze + .02, .075 * coat.blaze + .05, Math.abs(x))) * ss(.12, .22, q) * ss(.12, .2, t) * (1 - ss(.55 + .3 * coat.blaze, .65 + .3 * coat.blaze, t))); }
        const inner = Math.abs(x) > .08 ? ss(.1, .9, -Math.sign(x) * v.nx) * (1 - ss(2, 2.5, y)) : 0;
        c.multiplyScalar((1 - Math.max(-.22, Math.min(.42, hollow(P, N, i) * .6))) * (1 - .35 * inner) * (1 - .4 * ss(.35, .95, -v.ny) * ss(1.5, 1.8, y)) * (1 + n * .05 * (coat.dapple || 1)));
      }
      const [, ay, , ah] = AREA.coat; T.setXY(i, long(v) / 2.8, (ay + 2 + (high(v) + .4) / 5.9 * (ah - 4)) / H);
    }
    C.setXYZ(i, c.r, c.g, c.b);
  }
}

// ---------- the whole horse ----------
/** The line of the back and the crest of the neck (from the detailed model, whichever is being dressed). */
function backOf(rig) {
  if (rig.ridge) return rig.ridge;
  const top = Array(48).fill(-9); for (const t of skin(rig.parts, ['Main', 'Hair'])) for (let e = 0; e < 3; e++) for (let k = 0; k < 6; k++) { const a = t[e], b = t[(e + 1) % 3], f = k / 6, x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f, z = a.z + (b.z - a.z) * f, i = Math.round((z + 2.1) * 10); if (Math.abs(x) < .14 && y > 2.4 && i >= 0 && i < 48 && (z > .9 || !t.tail)) top[i] = Math.max(top[i], y); }
  let last = top.find(y => y > 0) || 3.3; for (let i = 0; i < 48; i++) { if (top[i] < 0) top[i] = last; last = top[i]; } const soft = top.map((y, i) => (top[Math.max(0, i - 1)] + y * 2 + top[Math.min(47, i + 1)]) / 4);
  return (rig.ridge = z => { const f = Math.min(46.99, Math.max(0, (z + 2.1) * 10)), i = f | 0; return soft[i] + (soft[i + 1] - soft[i]) * (f - i); });
}
export function horseGeo(rig, def, team, light, withAttrs) {
  const parts = light ? rig.lod : rig.parts, coat = COATS[def.coat] || COATS.bay, list = [], B = rig.boneIdx, top = backOf(rig);
  const geos = parts.map(p => p.geometry.clone().applyMatrix4(p.bindMatrix)), hollow = hollows(geos);
  parts.forEach((p, i) => { const g = withAttrs(geos[i], geos[i].attributes.skinIndex, geos[i].attributes.skinWeight, 0xffffff); paint(g, p.material.name, coat, hollow); list.push(g); });
  const body = skin(parts, ['Main']), all = light ? null : skin(parts, ['Main', 'Main_Dark', 'Main_Light', 'Muzzle']), add = (tris, to, spot, col, metal) => { if (tris.length) list.push(sew(tris, to, spot, col, metal)); };
  const trapper = def.tack === 'knight' || def.tack === 'cross', outer = v => (Math.abs(v.x) < .14 ? 1 : Math.sign(v.x) * v.nx + .4);

  // a saddle cloth, or the long cloth of a knight's horse
  const [ax, ay, aw, ah] = AREA[def.tack] || AREA.plain, [z0, z1] = trapper ? [-2.16, 2.32] : [-.66, .98], reach = 1.02, E = 1.72;
  const down = trapper ? v => 1 - (high(v) - E) / (top(v.z) + BEND - E) : v => (top(v.z) + BEND - high(v)) / reach, D = v => Math.min(1, Math.max(0, down(v)));
  const cloth = cut(body, [v => long(v) - z0, v => z1 - long(v), v => 1 - down(v), outer]), flare = trapper ? .15 : .05, lift = light ? .06 : .035;
  add(cloth, v => { const d = D(v), k = lift + flare * d * d, l = Math.hypot(v.nx, v.nz) || 1; return [v.x + v.nx * lift + v.nx / l * (k - lift), v.y + v.ny * lift, v.z + v.nz * lift + v.nz / l * (k - lift)]; }, v => [(ax + (long(v) - z0) / (z1 - z0) * aw) / W, (ay + D(v) * ah) / H]);

  // the saddle: a leather seat, high in front and behind
  const seat = [], sv = (s, t) => { const z = -.42 + t * 1.12, up = .1 + .3 * Math.pow(Math.abs(t * 2 - 1), 3) * (1 - .25 * Math.abs(s)); return { x: s * .5, y: top(z) + up - .3 * s * s, z, nx: s * .8, ny: .8, nz: 0, w: [[B.Torso2, 1]] }; }, m = light ? 3 : 8;
  const rows = [[-.02, -.25], ...Array.from({ length: m + 1 }, (_, i) => [i / m, 0]), [1.02, -.25]]; // (the first and last row fold down: the backs of the two horns)
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < (light ? 2 : 6); i++) { const k = light ? 2 : 6, c = (a, b) => { const v = sv(a / k * 2 - 1, rows[b][0]); v.y += rows[b][1]; if (rows[b][1]) v.nz = b ? 1 : -1; return v; }, a = c(i, j), b = c(i + 1, j), d = c(i, j + 1), e = c(i + 1, j + 1); seat.push([a, d, b], [b, d, e]); }
  add(seat, same, null, LEATHER);
  if (!light) for (const [t, z] of [[1, .7], [0, -.42]]) { const rim = new THREE.TorusGeometry(.42, .03, 4, 12, Math.PI * .62).rotateZ(Math.PI * .19).translate(0, sv(0, t).y - .42, z); list.push(withAttrs(rim, B.Torso2, 1, def.tack === 'plain' || def.tack === 'steppe' ? 0x5a3a22 : BRASS)); }

  // hair: the mane falls to one side, the tail and the forelock in strands (cards with loose tips)
  const [, hy, , hh] = AREA.hair, near = (x, y, z) => { let b = null, d = 1e9; for (const t of body) for (const v of t) { const e = (v.x - x) ** 2 + (v.y - y) ** 2 + (v.z - z) ** 2; if (e < d) { d = e; b = v; } } return b; };
  const hang = (grid, u0, u1) => { const tris = [], c = new THREE.Color(coat.hair), n = grid.length - 1; // grid[i][j]: across, and from root to tip
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < grid[i].length; j++) { const p = (a, b) => ({ ...grid[a][b], u: u0 + (u1 - u0) * a / n, v: (hy + 3 + b / (grid[a].length - 1) * (hh - 6)) / H }), A = p(i, j), Q = p(i + 1, j), C = p(i, j + 1), F = p(i + 1, j + 1); for (const t of [[A, C, Q], [Q, C, F]]) tris.push(t, [t[0], t[2], t[1]]); }
    add(tris, same, v => [v.u, v.v], c); };
  if (!trapper) {
    const n = light ? 4 : 9, m = light ? 2 : 4, grid = []; // the mane
    for (let i = 0; i <= n; i++) { const z = 1.05 + i / n * 1.4, y = top(z) + .02, row = [], L = .62 + .12 * Math.sin(i * 2.1) - .2 * Math.abs(i / n * 2 - 1) ** 3; for (let j = 0; j <= m; j++) { const w = j / m, p = { x: -.03 - .3 * ss(0, .7, w), y: y + .05 * Math.sin(w * 3) - L * w * 1.25, z: z + .1 * w }, b = near(p.x, p.y, p.z), d = (p.x - b.x) * b.nx + (p.y - b.y) * b.ny + (p.z - b.z) * b.nz, k = Math.max(0, .045 - d); p.x += b.nx * k; p.y += b.ny * k; p.z += b.nz * k; p.nx = -.8; p.ny = .55 - .3 * w; p.nz = .1; p.w = b.w; row.push(p); } grid.push(row); }
    hang(grid, 0, 1.4);
  }
  if (!light) {
    const path = [[3.2, -1.62], [3.24, -1.84], [2.95, -2.03], [2.5, -2.1], [2.0, -2.1], [1.5, -2.12], [1.05, -2.16]], bone = [B.Tail1, B.Tail2, B.Tail3, B.Tail4, B.Tail5, B.Tail6, B.Tail7];
    for (const [k, a] of [0, 1.05, 2.1].entries()) hang([-1, 0, 1].map(s => path.map(([y, z], j) => { const w = .05 + .2 * ss(0, 4, j), x = Math.cos(a) * w * s, d = Math.sin(a) * w * s; return { x, y, z: z + d, nx: Math.sign(x || .1) * .6, ny: .4, nz: -.6, w: [[bone[j], 1]] }; })), k * .3, k * .3 + .28);
    const lock = [[4.62, 2.62], [4.5, 2.86], [4.3, 3.02], [4.1, 3.12]]; hang([-1, 0, 1].map(s => lock.map(([y, z], j) => ({ x: s * (.12 - .02 * j), y, z: z - .03 * Math.abs(s), nx: s * .3, ny: .6, nz: .7, w: [[B.Head, 1]] }))), .1, .4);

    // bridle: a noseband, cheek straps, a strap behind the ears, the bit and the reins
    const head = all.filter(t => t.some(v => v.z > 2.2 && v.y > 3.1)), dir = [0, -.664, .747], at = t => [0, 4.35 - .664 * 1.2 * t, 2.45 + .747 * 1.2 * t], red = def.tack === 'plain' ? LEATHER : team, H1 = [[B.Head, 1]];
    const nose = strap(head, at(.6), dir, .075, .022); add(nose, same, null, red); add(strap(head, [0, 4.4, 2.43], [0, -.06, 1], .07, .022, v => v.y > 3.45), same, null, red);
    add(strap(head, [0, 4.35 - .1, 2.45 - .06], [0, .747, .664], .06, .024, v => { const { t } = face(v); return t > .16 && t < .6 && Math.abs(v.nx) > .45; }), same, null, red);
    for (const s of [-1, 1]) list.push(withAttrs(new THREE.CircleGeometry(.013, 6).rotateY(s * Math.PI / 2).translate(s * .292, 4.162, 2.945), B.Head, 1, 0xffffff)); // a glint in the eye
    let bx = 0, by = 0, bz = 0; for (const t of nose) for (const v of t) if (v.x > bx) { bx = v.x; by = v.y; bz = v.z; }
    for (const s of [-1, 1]) {
      list.push(withAttrs(new THREE.TorusGeometry(.055, .015, 5, 10).rotateY(Math.PI / 2).translate(s * (bx + .012), by - .05, bz), B.Head, 1, STEEL));
      const pts = [[s * (bx + .02), by - .07, bz, H1], [s * .33, 3.42, 2.45, [[B.Head, .45], [B.Neck3, .55]]], [s * .37, 3.3, 1.95, [[B.Neck2, .6], [B.Neck1, .4]]], [s * .33, 3.42, 1.4, [[B.Neck1, .4], [B.Torso3, .6]]], [s * .12, sv(0, 1).y - .02, .74, [[B.Torso2, 1]]]], r = [], w = .02;
      const way = []; for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < 3; k++) { const [a, b, f] = [pts[i], pts[i + 1], k / 3], p = between({ x: a[0], y: a[1] - .05 * Math.sin(f * 3.14), z: a[2], nx: 0, ny: 1, nz: 0, w: a[3] }, { x: b[0], y: b[1] - .05 * Math.sin(f * 3.14), z: b[2], nx: 0, ny: 1, nz: 0, w: b[3] }, f), q = near(p.x, p.y, p.z), d = i ? Math.max(0, .04 - (p.x - q.x) * q.nx - (p.y - q.y) * q.ny - (p.z - q.z) * q.nz) : 0; way.push([p.x + q.nx * d, p.y + q.ny * d, p.z + q.nz * d, p.w]); } way.push(pts[pts.length - 1]); // (never through the neck)
      for (let i = 0; i + 1 < way.length; i++) for (let k = 0; k < 3; k++) { const c = (j, q) => { const p = way[j], a = q * 2.094; return { x: p[0] + Math.cos(a) * w, y: p[1] + Math.sin(a) * w, z: p[2], nx: Math.cos(a), ny: Math.sin(a), nz: 0, w: p[3] }; }, a = c(i, k), b = c(i, k + 1), d = c(i + 1, k), e = c(i + 1, k + 1); r.push([a, d, b], [b, d, e]); }
      add(r.flatMap(t => [t, [t[0], t[2], t[1]]]), same, null, LEATHER);
    }
    if (trapper) { // a steel plate over a knight's horse's face
      const plate = cut(head, [v => face(v).t - .06, v => .8 - face(v).t, v => face(v).q - .85 * Math.abs(v.x) - .02, v => v.ny + v.nz - .35]); add(plate, v => out(v, .035), null, STEEL, true);
    } else { // girth, breast strap and the strap round the haunches
      const trunk = body.filter(t => t.every(v => v.y > 1.6)); add(strap(trunk, [0, 0, .3], [0, 0, 1], .13, .02), same, null, LEATHER);
      add(strap(trunk, [0, 2.98, .8], [0, .975, .22], .09, .024, v => v.z > .75), same, null, red); add(strap(trunk, [0, 3.0, -.5], [0, .99, -.14], .075, .024, v => v.z < -.5), same, null, red);
    }
  }
  return list;
}

// ---------- the picture ----------
const css = (c, a = 1) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${a})`;
export function horseMap(team) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const tc = new THREE.Color(team).convertLinearToSRGB(), T = (k = 1, a = 1) => css({ r: Math.min(1, tc.r * k), g: Math.min(1, tc.g * k), b: Math.min(1, tc.b * k) }, a), gold = '#c9a045', deep = '#7a5a20', area = (k, f) => { const [a, b, w, h] = AREA[k]; x.save(); x.beginPath(); x.rect(a, b, w, h); x.clip(); x.translate(a, b); f(w, h); x.restore(); };
  area('coat', (w, h) => { // soft patches and the lie of the hair
    x.fillStyle = '#e4e4e4'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 170; i++) { const a = r() * w, b = r() * h, q = 8 + r() * 42, d = r() < .5 ? '0,0,0' : '255,255,255'; for (const o of [0, -w, w]) { const g = x.createRadialGradient(a + o, b, 0, a + o, b, q); g.addColorStop(0, `rgba(${d},.09)`); g.addColorStop(1, `rgba(${d},0)`); x.fillStyle = g; x.fillRect(a + o - q, b - q, q * 2, q * 2); } }
    x.lineWidth = 1; for (let i = 0; i < 8000; i++) { const a = r() * w, b = r() * h, l = 6 + r() * 18; x.strokeStyle = r() < .5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.06)'; x.beginPath(); x.moveTo(a, b); x.lineTo(a - l, b + l * (.1 + r() * .25)); x.stroke(); }
  });
  area('hair', (w, h) => { x.fillStyle = '#a0a0a0'; x.fillRect(0, 0, w, h * .5); for (let i = 0; i < 900; i++) { const a = r() * w, e = h * (.55 + .45 * r()), k = 135 + r() * 120 | 0; x.strokeStyle = `rgb(${k},${k},${k})`; x.lineWidth = .8 + r() * 2; x.beginPath(); x.moveTo(a, -2); x.quadraticCurveTo(a + r() * 8 - 4, e * .5, a + r() * 16 - 8, e); x.stroke(); } });
  const weave = (w, h) => { x.globalAlpha = 1; for (let i = 0; i < w; i += 2) { x.fillStyle = `rgba(0,0,0,${.03 + r() * .05})`; x.fillRect(i, 0, 1, h); } for (let i = 0; i < 9; i++) { const a = r() * w, q = w * (.03 + r() * .05), g = x.createLinearGradient(a - q, 0, a + q, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(0,0,0,.16)'); g.addColorStop(.6, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(a - q, 0, q * 2, h); } };
  const trim = (w, h, b, c = gold) => { x.lineWidth = b; x.strokeStyle = c; x.strokeRect(b / 2, -b, w - b, h + b * .5 - 1); x.lineWidth = 1.5; x.strokeStyle = deep; x.strokeRect(b + 1, -b, w - b * 2 - 2, h - 1); };
  const cross = (cx, cy, q, c) => { x.fillStyle = c; x.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, p = (u, v) => [cx + (Math.cos(a) * u - Math.sin(a) * v) * q, cy + (Math.sin(a) * u + Math.cos(a) * v) * q]; x.moveTo(cx, cy); x.lineTo(...p(.2, .1)); x.lineTo(...p(1, .42)); x.lineTo(...p(1, -.42)); x.lineTo(...p(.2, -.1)); } x.fill(); };
  area('plain', (w, h) => { x.fillStyle = T(.92); x.fillRect(0, 0, w, h); weave(w, h); trim(w, h, 7); });
  area('steppe', (w, h) => { x.fillStyle = '#5b2a1e'; x.fillRect(0, 0, w, h); x.fillStyle = T(.95); x.fillRect(20, 0, w - 40, h - 20); weave(w, h); x.strokeStyle = '#d9c39a'; x.lineWidth = 2.5; x.beginPath(); for (let i = 0; i <= w; i += 8) x.lineTo(i, h - 10 + (i / 8 % 2 ? 5 : -5)); x.stroke(); for (const e of [10, w - 10]) { x.beginPath(); for (let i = 0; i <= h; i += 8) x.lineTo(e + (i / 8 % 2 ? 5 : -5), i); x.stroke(); } });
  area('rich', (w, h) => { x.fillStyle = T(.8); x.fillRect(0, 0, w, h); x.strokeStyle = T(1.35, .55); x.lineWidth = 1.5; for (let i = -h; i < w; i += 18) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.moveTo(i + h, 0); x.lineTo(i, h); x.stroke(); } weave(w, h); trim(w, h, 10); cross(30, h - 34, 13, gold); });
  const dags = (w, h, n, c) => { const q = w / n, d = h * .11; x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.beginPath(); x.moveTo(0, -1); x.lineTo(0, h - d); for (let i = 0; i < n; i++) x.quadraticCurveTo((i + .5) * q, h + d * .95, (i + 1) * q, h - d); x.lineTo(w, -1); x.fill(); x.globalCompositeOperation = 'source-over'; for (const [k, b] of [[c, 9], [deep, 1.5]]) { x.strokeStyle = k; x.lineWidth = b; x.beginPath(); x.moveTo(0, h - d - (b < 3 ? 6 : 1)); for (let i = 0; i < n; i++) x.quadraticCurveTo((i + .5) * q, h + d * .95 - (b < 3 ? 9 : 4), (i + 1) * q, h - d - (b < 3 ? 6 : 1)); x.stroke(); } };
  area('knight', (w, h) => { x.fillStyle = T(.88); x.fillRect(0, 0, w, h); for (let i = 0; i < 32; i++) for (let j = 0; j < 10; j++) if (!(i % 2) && !(j % 2)) { const a = i * 16 + 8, b = j * 16; x.fillStyle = T(.62); x.beginPath(); x.moveTo(a, b - 16); x.lineTo(a + 16, b); x.lineTo(a, b + 16); x.lineTo(a - 16, b); x.fill(); } else if (i % 2 && j % 2) { x.fillStyle = gold; x.beginPath(); x.arc(i * 16 + 8, j * 16, 2.6, 0, 7); x.fill(); } weave(w, h); dags(w, h, 15, gold); });
  area('cross', (w, h) => { x.fillStyle = '#d5ccb8'; x.fillRect(0, 0, w, h); for (const [a, b] of [[88, .45], [250, .55], [396, .52]]) cross(a, h * b, 25, T(.95)); weave(w, h); dags(w, h, 15, T(1)); });
  x.fillStyle = '#fff'; x.fillRect(0, 0, 10, 10); // a white corner: leather and metal are coloured corner by corner instead
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
