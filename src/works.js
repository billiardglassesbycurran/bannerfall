// The working buildings (barracks, stable, market ...) with real joinery, tools and goods, so that they hold up when you walk past them
// in the hero view: framed doors and windows (lit at night), beams, sacks, crates, a half-built catapult. Like every built-in building each
// one is a single shape in its people's own colours: no downloads and no extra draw calls. models.js (shapeGeo) calls workShape(); sizes are
// those of BD_SIZE there and are scaled up to the footprint afterwards. The front is +z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { P, TEXMAT, bake, jitter } from './geo.js';
import { CIV_LOOK, WINDOW } from './looks.js';

const IRON = 0x3b3d42, STEEL = 0xb4b9c0, GOLD = 0xd6a533, DARK = 0x1a130d, CUT = 0xb98d58, HAY = 0xc9a750, JUTE = 0xab9268, LINEN = 0xd8cba9, ROPE = 0x8d7650, ROCK = 0x8d8a83, COAL = 0x211c1a, EMBER = 0xd8480e, CLAY = 0xa35f3c, WHEAT = 0xd0a83e;
TEXMAT.set(HAY, 4); TEXMAT.set(JUTE, 2); TEXMAT.set(ROCK, 1); // (see geo.js: 1 masonry, 2 plaster, 4 thatch)
const PI = Math.PI, DISC = new THREE.CircleGeometry(1, 16), SACK = P.lathe([[.001, 0], [.15, 0], [.2, .09], [.19, .24], [.1, .34], [.045, .37], [.085, .43], [.001, .42]], 8), LUMP = P.ico(1), BALL = P.ball(1, 6, 4), HEAP = jitter(P.ball(1, 10, 6), .16, 3), BARREL = P.lathe([[.001, 0], [.2, 0], [.245, .18], [.255, .3], [.245, .42], [.2, .6], [.001, .6]], 10);

/** The joiner's kit: pieces placed on the Builder `b` in the people's colours `C`. */
function kit(b, C, tc) {
  const T = C.timber, box = (col, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => b.add(P.box, col, x, y, z, rx, ry, rz, w, h, d);
  /** Boxes on the wall that faces `ry` (0 front, PI/2 right, PI back, -PI/2 left): x along it, y up, z out from the middle of the building. */
  const wall = ry => { const c = Math.cos(ry), s = Math.sin(ry); return (col, x, y, z, w, h, d, rz = 0) => b.add(P.box, col, x * c + z * s, y, z * c - x * s, 0, ry, rz, w, h, d); };
  const post = (x, y, z, h, r = .06, col = T) => b.add(P.cyl(r * .92, r, h, 7), col, x, y + h / 2, z);
  /** A plank door in a heavy frame with iron bands and a doorstep; two leaves if `two`. */
  const door = (F, x, y, z, w, h, two = false) => {
    const n = Math.max(3, Math.round(w / .15)); F(DARK, x, y + h / 2, z, w, h, .03);
    for (let i = 0; i < n; i++) F(i & 1 ? C.wood : C.dwood, x - w / 2 + (i + .5) * w / n, y + h / 2, z + .025, w / n - .014, h - .02, .03);
    for (const q of [.2, .8]) F(IRON, x, y + h * q, z + .045, w * .94, .05, .014); if (two) F(DARK, x, y + h / 2, z + .045, .02, h, .02);
    for (const s of two ? [-1, 1] : [1]) F(IRON, x + s * (two ? .06 : w * .34), y + h * .5, z + .055, .035, .09, .02);
    for (const s of [-1, 1]) F(T, x + s * (w / 2 + .05), y + h / 2, z + .035, .1, h, .1); F(T, x, y + h + .05, z + .045, w + .3, .11, .13); F(C.dstone, x, y - .05, z + .15, w + .3, .12, .3);
  };
  /** A framed window: a pane that lights up at night, bars, lintel and sill; `shut` = the colour of its shutters. */
  const win = (F, x, y, z, w = .26, h = .36, shut = 0) => {
    F(WINDOW, x, y, z + .008, w, h, .02); F(T, x, y, z + .024, .024, h, .02); F(T, x, y + h * .1, z + .024, w, .022, .02); F(T, x, y + h / 2 + .03, z + .03, w + .14, .07, .07); F(T, x, y - h / 2 - .03, z + .045, w + .16, .055, .11);
    for (const s of [-1, 1]) { F(T, x + s * (w / 2 + .022), y, z + .025, .044, h, .05); if (shut) { F(shut, x + s * (w * .78 + .05), y, z + .035, w * .52, h + .02, .03); for (const q of [-.3, .3]) F(IRON, x + s * (w * .78 + .05), y + h * q, z + .054, w * .5, .024, .012); } }
  };
  /** A narrow slit for archers in a stone frame. */
  const slit = (F, x, y, z, h = .5) => { F(C.dstone, x, y, z, .24, h + .16, .06); F(WINDOW, x, y, z + .025, .08, h, .03); F(WINDOW, x, y + h * .12, z + .026, .2, .07, .03); };
  /** Timber framing on a plastered wall: plates, posts, and braces in the end bays. */
  const frame = (F, w, y, h, z, bays = 3, brace = true, o = 0) => {
    for (const q of [.05, h - .05]) F(T, o, y + q, z + .012, w, .1, .05); for (let i = 0; i <= bays; i++) F(T, o - w / 2 + .05 + i * (w - .1) / bays, y + h / 2, z + .012, .1, h, .055);
    if (brace) { const bw = (w - .1) / bays, a = Math.atan2(bw, h), l = Math.hypot(bw, h) * .9; for (const s of [-1, 1]) F(T, o + s * (w / 2 - .05 - bw / 2), y + h / 2, z + .008, .075, l, .045, s * a); }
  };
  /** Dressed corner stones on a stone block w x d (its middle at x, z). */
  const quoins = (w, d, y, h, x = 0, z = 0) => { const n = Math.max(2, Math.round(h / .3)); for (let i = 0; i < n; i++) for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = i & 1; box(C.dstone, x + sx * (w / 2 - (l ? .17 : .1) + .015), y + (i + .5) * h / n, z + sz * (d / 2 - (l ? .1 : .17) + .015), l ? .34 : .2, h / n - .035, l ? .2 : .34); } };
  /** Rafter ends under the two long eaves of a roof d deep. */
  const rafters = (w, d, y, n, x = 0, z = 0) => { for (let i = 0; i < n; i++) for (const s of [-1, 1]) box(T, x - w / 2 + (i + .5) * w / n, y - .045, z + s * (d / 2 - .13), .07, .08, .34, s * .32); };
  /** A post with braces up to the beam it carries, along x (dirs: which way the braces go). */
  const braced = (x, y, z, h, dirs = [-1, 1], r = .07) => { box(T, x, y + h / 2, z, r * 2, h, r * 2); box(C.dstone, x, y + .05, z, r * 3.4, .12, r * 3.4); for (const s of dirs) box(T, x + s * .17, y + h - .2, z, .07, .5, .07, 0, 0, -s * .8); };
  const sack = (x, y, z, s = 1, ry = 0, tilt = 0) => b.add(SACK, JUTE, x, y, z, tilt, ry, 0, s, s, s);
  const barrel = (x, y, z, s = 1) => { b.add(BARREL, C.wood, x, y, z, 0, x * 5, 0, s, s, s); for (const q of [.14, .46]) b.add(P.cyl(.25, .25, .035, 10, true), IRON, x, y + q * s, z, 0, 0, 0, s, s, s); };
  /** A slatted crate; with `goods` it is open and heaped with them (a colour and how many). */
  const crate = (x, y, z, w = .5, h = .34, d = .4, ry = 0, goods = 0, n = 7, r = .075) => {
    const c = Math.cos(ry), s = Math.sin(ry), at = (col, px, py, pz, sx, sy, sz) => b.add(P.box, col, x + px * c + pz * s, y + py, z - px * s + pz * c, 0, ry, 0, sx, sy, sz);
    at(goods ? DARK : C.wood, 0, h * .44, 0, w - .04, h * .88, d - .04); for (const q of [.16, .5, .84]) for (const e of [-1, 1]) { at(C.wood, 0, h * q, e * d / 2, w, h * .27, .025); at(C.wood, e * w / 2, h * q, 0, .025, h * .27, d); }
    for (const e of [-1, 1]) for (const f of [-1, 1]) at(C.dwood, e * (w / 2 - .03), h / 2, f * (d / 2 + .012), .055, h + .01, .025);
    for (let i = 0; goods && i < n; i++) { const a = i * 2.4 + ry, q = Math.sqrt((i + .3) / n), gx = Math.cos(a) * q * (w / 2 - r), gz = Math.sin(a) * q * (d / 2 - r); b.add(BALL, i % 3 ? goods : mix(goods, 0xffffff, .16), x + gx * c + gz * s, y + h * .9 + (1 - q) * r * .9, z - gx * s + gz * c, i, i * 2, 0, r, r * .94, r); }
  };
  /** Logs lying along x (or turned by ry) in a stack of `rows`, with pale cut ends. */
  const logs = (x, y, z, rows, base, len, r = .12, ry = 0) => { const c = Math.cos(ry), s = Math.sin(ry); for (let k = 0; k < rows; k++) for (let i = 0; i < base - k; i++) { const o = (i - (base - 1 - k) / 2) * r * 2.02, l = len * (1 - ((i * 7 + k * 3) % 4) * .03), X = x + o * s, Z = z + o * c, Y = y + r + k * r * 1.75; b.add(P.cyl(r, r, l, 8), C.dwood, X, Y, Z, 0, ry, PI / 2); b.add(P.cyl(r * .84, r * .84, l + .012, 8), CUT, X, Y, Z, 0, ry, PI / 2); } };
  const wheel = (x, y, z, r, ry = 0, tilt = 0) => { b.add(new THREE.TorusGeometry(r, r * .13, 5, 14), C.dwood, x, y, z, tilt, ry, 0, 1, 1, 1.2); b.add(P.cyl(r * .2, r * .2, r * .45, 7), C.wood, x, y, z, PI / 2 + tilt, 0, ry); for (let i = 0; i < 4; i++) b.addBaked(bake(P.box, C.wood, 0, 0, 0, 0, 0, i * PI / 4, r * 1.9, r * .13, r * .16).rotateX(tilt).rotateY(ry).translate(x, y, z)); };
  const ladder = (F, x, y, z, h, w = .3) => { for (const s of [-1, 1]) F(C.wood, x + s * w / 2, y + h / 2, z, .045, h, .045); const n = Math.round(h / .22); for (let i = 1; i < n; i++) F(C.wood, x, y + i * h / n, z, w, .035, .03); };
  const heap = (x, y, z, w, h, d, col = HAY) => b.add(HEAP, col, x, y, z, 0, x + z, 0, w / 2, h, d / 2);
  /** A row of spears, or of swords, leaning in a rack. */
  const rack = (F, x, y, z, w, n, swords = false) => { for (const s of [-1, 1]) F(C.dwood, x + s * w / 2, y + .32, z, .06, .64, .06); for (const q of [.22, .56]) F(C.wood, x, y + q, z + .02, w + .1, .05, .05); for (let i = 0; i < n; i++) { const X = x - w / 2 + (i + .5) * w / n; if (swords) { F(STEEL, X, y + .5, z + .055, .045, .62, .014, .06); F(GOLD, X - .02, y + .84, z + .055, .16, .03, .03, .06); F(C.dwood, X - .03, y + .91, z + .055, .03, .13, .03, .06); } else { F(C.wood, X, y + .62, z + .06, .026, 1.24, .026, .05); F(STEEL, X - .035, y + 1.32, z + .06, .05, .2, .015, .05); } } };
  const shield = (F, x, y, z, r, col = tc) => { for (let i = 0; i < 3; i++) F([IRON, col, GOLD][i], x, y, z + i * .012, [r * 2, r * 1.8, r * .5][i], [r * 1.5, r * 1.32, r * .5][i], .03); for (let i = 0; i < 2; i++) F([IRON, col][i], x, y - r * .55, z + i * .012, [r * 1.42, r * 1.24][i], [r * 1.42, r * 1.24][i], .03, PI / 4); };
  return { T, box, wall, post, door, win, slit, frame, quoins, rafters, braced, sack, barrel, crate, logs, wheel, ladder, heap, rack, shield };
}
const _a = new THREE.Color(), _b = new THREE.Color(), mix = (p, q, t) => _a.set(p).lerp(_b.set(q), t).getHex();
/** The four sails of a windmill, turning about z at the origin (cloth over a lattice). */
let SAILS = null;
export function sails() {
  if (SAILS) return SAILS; const out = [], add = (col, x, y, z, w, h, d, a) => out.push(bake(P.box, col, x, y, z, 0, 0, 0, w, h, d).rotateZ(a));
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + .4; add(0x5c3d22, 0, .82, 0, .07, 1.64, .05, a); add(LINEN, .19, .98, .03, .32, 1.2, .012, a); for (let j = 0; j < 7; j++) add(0x5c3d22, .17, .4 + j * .195, .012, .4, .025, .02, a); add(0x5c3d22, .37, .98, .012, .025, 1.2, .02, a); }
  out.push(bake(P.cyl(.1, .1, .12, 8), IRON, 0, 0, .03, PI / 2, 0, 0)); return SAILS = mergeGeometries(out);
}
/** One geometry with a whole field of wheat (rows at x = wheat[]) and cabbages; each blade is green at the foot and golden in the ear. */
function crops(wheat, green) {
  const pos = [], nor = [], col = [], g = new THREE.Color(0x6f8a34), y = new THREE.Color(WHEAT), c = new THREE.Color(), tri = (A, B, D, ca, cb, cd, up = .75) => { // both sides, lit from above like grass
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2], n = _n.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx).normalize(); for (const f of [1, -1]) { const N = [n.x * f * (1 - up), up + Math.abs(n.y) * (1 - up), n.z * f * (1 - up)]; for (const [p, q] of f > 0 ? [[A, ca], [B, cb], [D, cd]] : [[A, ca], [D, cd], [B, cb]]) { pos.push(...p); nor.push(...N); col.push(q.r, q.g, q.b); } } };
  const rnd = (a, q) => { const v = Math.sin(a * 127.1 + q * 311.7) * 43758.5453; return v - Math.floor(v); };
  wheat.forEach((x, i) => { for (let j = 0; j < 13; j++) for (let e = 0; e < 6; e++) {
    const s = i * 97 + j * 13 + e, a = rnd(s, 1) * 6.28, bx = x + (rnd(s, 2) - .5) * .17, z = -1.29 + j * .213 + (rnd(s, 3) - .5) * .2, h = .34 + rnd(s, 4) * .13, l = .05 + rnd(s, 5) * .06, dx = Math.cos(a), dz = Math.sin(a), top = [bx + dx * l, .08 + h, z + dz * l], w = .011, tip = c.clone().copy(g).lerp(y, .55 + rnd(s, 6) * .3), ear = y.clone().multiplyScalar(.82 + rnd(s, 7) * .3);
    tri([bx - dz * w, .07, z + dx * w], [bx + dz * w, .07, z - dx * w], top, g, g, tip); const q = .0135; // the ear: a slim spindle, nodding outward
    const m = [top[0] + dx * .022, top[1] + .05, top[2] + dz * .022], t = [top[0] + dx * .085, top[1] + .15, top[2] + dz * .085]; tri([m[0] - dz * q, m[1], m[2] + dx * q], [m[0] + dz * q, m[1], m[2] - dx * q], t, ear, ear, ear); tri([m[0] - dz * q, m[1], m[2] + dx * q], top, [m[0] + dz * q, m[1], m[2] - dx * q], ear, tip, ear);
  } });
  const dark = new THREE.Color(0x4f7a35), pale = new THREE.Color(0x9dba62);
  green.forEach((x, i) => { for (let j = 0; j < 9; j++) { const z = -1.2 + j * .3 + (rnd(j, i) - .5) * .05, r = .1 + rnd(j, i + 5) * .035; for (let k = 0; k < 7; k++) { const a = k * .9 + j, ro = k < 4 ? r : r * .62, h = k < 4 ? .07 : .15, w = ro * .62, dx = Math.cos(a), dz = Math.sin(a), A = [x, .07, z], T = [x + dx * ro, .07 + h, z + dz * ro]; tri(A, [x + dx * ro * .7 - dz * w, .07 + h * .75, z + dz * ro * .7 + dx * w], T, dark, pale, pale); tri(A, T, [x + dx * ro * .7 + dz * w, .07 + h * .75, z + dz * ro * .7 - dx * w], dark, pale, pale); } } });
  const n = pos.length / 3, o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); o.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); o.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2)); o.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); o.setAttribute('tm', new THREE.Float32BufferAttribute(new Float32Array(n), 1)); return o;
}
const _n = new THREE.Vector3();
const SIDES = [0, PI / 2, PI, -PI / 2];

const SHAPES = {
  /** Two storeys round a drill yard: stone below, timber framing above, weapon racks, a straw dummy; from the Iron Age a watch tower. */
  barracks(b, k, { C, tc, age, roof, flag, base, crenel, roofC }) {
    const { T, box, wall, door, win, frame, quoins, rafters, rack, shield, post, barrel } = k, F = wall(0), B = wall(PI), R = wall(PI / 2), L = wall(-PI / 2), cz = -.3;
    base(3.9, .22); const lo = age >= 1 ? C.stone : C.wood, y0 = .22, y1 = 1.42, y2 = 2.2;
    box(lo, 0, (y0 + y1) / 2, cz, 3.4, y1 - y0, 2.4); box(age >= 1 ? C.dstone : C.dwood, 0, y0 + .12, cz, 3.5, .24, 2.5); if (age >= 1) quoins(3.4, 2.4, y0 + .24, y1 - y0 - .24, 0, cz);
    box(C.plaster, 0, (y1 + y2) / 2, cz, 3.54, y2 - y1, 2.54); frame(F, 3.54, y1, y2 - y1, 1.27 + cz, 6); frame(B, 3.54, y1, y2 - y1, 1.27 - cz, 6); for (const S of [R, L]) frame(S, 2.54, y1, y2 - y1, 1.77, 3, false, S === R ? -cz : cz);
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) box(T, -1.55 + i * .443, y1 - .03, cz + s * 1.26, .09, .09, .2); // the joists the upper floor rests on
    roof(b, 3.95, 1.1, 3.05, roofC, 0, y2, cz); rafters(3.7, 3.05, y2, 9, 0, cz);
    door(F, 0, y0, 1.2 + cz, .8, 1.02, true); for (const s of [-1, 1]) { win(F, s * 1.36, .92, 1.2 + cz, .22, .34); win(F, s * .88, 1.83, 1.27 + cz, .26, .36, tc); win(B, s * .88, 1.83, 1.27 - cz, .26, .36); win(B, s * 1.1, .92, 1.2 - cz, .2, .3); }
    for (const S of [R, L]) win(S, S === R ? -cz : cz, 1.83, 1.77, .26, .36, tc);
    for (const s of [-1, 1]) { F(T, s * .84, 1.62, 1.36 + cz, .5, .05, .05); F(tc, s * .84, 1.22, 1.36 + cz, .42, .74, .02); F(GOLD, s * .84, .88, 1.365 + cz, .42, .05, .024); F(GOLD, s * .84, 1.24, 1.372 + cz, .16, .16, .012, PI / 4); }
    rack(F, -1.36, y0, 1.5, .8, 5); shield(F, 1.36, 1.24, 1.23 + cz, .14); shield(L, -.5, .95, 1.72, .2); shield(L, .2, .95, 1.72, .2);
    box(C.wood, .62, y0 + .3, 1.22, .7, .06, .24); for (const s of [-1, 1]) box(C.dwood, .62 + s * .26, y0 + .14, 1.22, .06, .28, .2); // a bench
    const x = 1.42, z = 1.45; post(x, y0, z, 1.15, .045, C.wood); box(C.wood, x, y0 + .86, z, .8, .06, .06); b.add(P.cyl(.17, .13, .56, 9), HAY, x, y0 + .74, z); for (const q of [.55, .92]) b.add(P.cyl(.165, .165, .035, 9, true), ROPE, x, y0 + q, z); // the dummy they hack at
    b.add(P.ball(.12, 8, 6), JUTE, x, y0 + 1.16, z); b.add(P.cone(.15, .17, 9), IRON, x, y0 + 1.3, z); box(tc, x + .36, y0 + .82, z + .05, .24, .3, .03); box(GOLD, x + .36, y0 + .82, z + .07, .05, .3, .01);
    if (age >= 2) { const X = -1.36, Z = -1.3, H = 3.75; box(C.stone, X, H / 2, Z, 1.05, H, 1.05); quoins(1.05, 1.05, .2, H - .3, X, Z); box(C.dstone, X, H - .02, Z, 1.22, .16, 1.22); crenel(b, X, H + .2, Z, 1.1, 1.1); for (const [S, u, w] of [[F, X, Z], [B, -X, -Z], [R, -Z, X], [L, Z, -X]]) for (const y of [1.7, 2.75]) k.slit(S, u, y, w + .53, .4); flag(b, tc, X, H, Z, 1.7); }
    barrel(1.66, y0, -1.78, .8); flag(b, tc, 1.72, .2, -1.72, 2.9);
  },
  /** A long shelter with bows on the wall, and straw butts bristling with arrows. */
  range(b, k, { C, tc, age, roof, flag, base }) {
    const { T, box, wall, frame, braced, rafters, heap, barrel, post } = k, F = wall(0), B = wall(PI), R = wall(PI / 2), L = wall(-PI / 2), y0 = .2, z0 = -1.62, z1 = -.3, H = 1.62;
    base(3.9, y0); box(age >= 2 ? C.stone : C.plaster, 0, y0 + H / 2, z0, 3.5, H, .1); if (age < 2) { frame(B, 3.5, y0, H, -z0 + .05, 5); frame(F, 3.5, y0, H, z0 + .05, 5, false); } else for (const S of [B]) for (const x of [-1.1, 0, 1.1]) k.slit(S, x, 1.1, -z0 + .05, .5);
    for (const [S, s] of [[R, 1], [L, -1]]) { box(C.wood, s * 1.72, y0 + .4, (z0 + z1) / 2, .07, .8, z1 - z0); S(T, -s * (z0 + z1) / 2, y0 + .82, 1.72, z1 - z0, .08, .12); } // half-high side walls
    for (const x of [-1.72, -.58, .58, 1.72]) braced(x, y0, z1, H, x < -1 ? [1] : x > 1 ? [-1] : [-1, 1]); box(T, 0, y0 + H - .02, z1, 3.7, .12, .12); roof(b, 3.95, .85, 1.95, age >= 2 ? C.tile : C.thatch, 0, y0 + H, (z0 + z1) / 2); rafters(3.7, 1.95, y0 + H, 9, 0, (z0 + z1) / 2);
    for (const x of [-1.15, -.35, .45]) { b.add(new THREE.TorusGeometry(.42, .02, 5, 10, 1.9), C.wood, x + .3, y0 + .98, z0 + .13, 0, 0, PI - .95); box(LINEN, x - .075, y0 + .98, z0 + .13, .008, .68, .008); } // bows on their pegs
    box(C.wood, .2, y0 + .36, z0 + .4, 2.4, .06, .34); for (const x of [-.85, .2, 1.25]) box(C.dwood, x, y0 + .17, z0 + .4, .07, .34, .28); for (let i = 0; i < 3; i++) box(CUT, -.4 + i * .5, y0 + .42, z0 + .4, .44, .03, .03, 0, i * .5, 0); // bench with bows in the making
    barrel(1.36, y0, z0 + .42, .85); for (let i = 0; i < 9; i++) { const a = i * 2.4, r = .02 + i * .013; box(CUT, 1.36 + Math.cos(a) * r, y0 + .62, z0 + .42 + Math.sin(a) * r, .014, .62, .014, Math.sin(a) * .14, 0, -Math.cos(a) * .14); box(i % 2 ? tc : LINEN, 1.36 + Math.cos(a) * r * 1.9, y0 + .9, z0 + .42 + Math.sin(a) * r * 1.9, .045, .12, .012, 0, a, 0); } // a barrel of arrows
    for (const [x, z, s] of [[-1.2, 1.28, 1], [0, 1.42, 1.1], [1.2, 1.28, 1]]) { // the butts, each on three legs
      const y = y0 + .72 * s, r = .4 * s; b.add(P.cyl(r, r, .2, 14), HAY, x, y, z, PI / 2 - .12, 0, 0); for (const q of [-1, 1]) box(C.wood, x + q * .22, y0 + .5, z - .06, .05, 1.12 * s, .05, -.12, 0, q * .12); box(C.wood, x, y0 + .5, z - .36, .05, 1.15 * s, .05, .42, 0, 0);
      [[.88, LINEN], [.66, tc], [.42, LINEN], [.2, 0xb3261c]].forEach(([q, col], i) => b.add(DISC, col, x, y + .012 * i, z + .108 + i * .004, -.12, 0, 0, r * q, r * q, 1));
      for (let i = 0; i < 4; i++) { const a = i * 2.1 + x * 3, q = r * (.12 + i * .17), X = x + Math.cos(a) * q, Y = y + Math.sin(a) * q; const t = .08 + i * .05, l = .34; box(CUT, X, Y - Math.sin(t) * l * .5, z + .1 + l * .5, .016, .016, l, t, 0, 0); for (const q of [0, 1]) box(i % 2 ? tc : LINEN, X, Y - Math.sin(t) * l * .88, z + .1 + l * .88, q ? .055 : .008, q ? .008 : .055, .08, t, 0, 0); }
    }
    for (const x of [-1.86, 1.86]) { for (const z of [.25, 1.75]) post(x, y0, z, .62, .04, C.wood); box(ROPE, x, y0 + .52, 1.0, .025, .025, 1.5); } heap(-.6, y0, .92, .7, .34, .46); flag(b, tc, 1.76, .2, -1.76, 2.5);
  },
  /** Board walls on a stone foot, stalls with half doors, a hay loft over the big doors, a rail to tie the horses to. */
  stable(b, k, { C, tc, age, roof, flag, base, prism }) {
    const { T, box, wall, rafters, heap, post, win } = k, F = wall(0), B = wall(PI), R = wall(PI / 2), L = wall(-PI / 2), cz = -.45, y0 = .2, H = 1.62, roofC = age >= 2 ? C.tile : C.thatch;
    base(3.9, y0); box(C.dstone, 0, y0 + .14, cz, 3.52, .28, 2.36); box(C.wood, 0, y0 + H / 2, cz, 3.4, H, 2.24);
    for (const [S, w, z] of [[F, 3.4, 1.12 + cz], [B, 3.4, 1.12 - cz], [R, 2.24, 1.7], [L, 2.24, 1.7]]) { const o = S === R ? -cz : S === L ? cz : 0, n = Math.round(w / .24); for (let i = 0; i <= n; i++) S(i % n ? C.dwood : T, o - w / 2 + i * w / n, y0 + .28 + (H - .28) / 2, z + .012, i % n ? .045 : .13, H - .28, i % n ? .03 : .07); S(T, o, y0 + H - .06, z + .02, w + .1, .12, .07); }
    roof(b, 3.95, 1.12, 2.9, roofC, 0, y0 + H, cz); rafters(3.7, 2.9, y0 + H, 9, 0, cz);
    // big doors with cross braces, one of them ajar
    const Z = 1.14 + cz; F(DARK, 0, y0 + .62, Z, 1.02, 1.24, .05); for (const s of [-1, 1]) { F(T, s * .57, y0 + .64, Z + .03, .12, 1.3, .1); const open = s > 0 ? .9 : 0, cx = s * .51 - s * .25 * Math.cos(open), dz = Math.sin(open) * .25; const leaf = (col, u, y, v, w, h, d, rz = 0) => { const c = Math.cos(-s * open), q = Math.sin(-s * open); b.add(P.box, col, cx + u * c + v * q, y, Z + .06 + dz - u * q + v * c, 0, -s * open, rz, w, h, d); }; for (let i = 0; i < 4; i++) leaf(i & 1 ? C.wood : C.dwood, -.18 + i * .12, y0 + .62, 0, .11, 1.2, .03); for (const q of [.1, 1.12]) leaf(T, 0, y0 + q, .025, .48, .08, .03); leaf(T, 0, y0 + .61, .025, .07, 1.08, .025, s * .4); }
    F(T, 0, y0 + 1.3, Z + .04, 1.34, .12, .14);
    for (const s of [-1, 1]) { const x = s * 1.14; F(DARK, x, y0 + .72, Z, .62, .96, .04); F(C.dwood, x, y0 + .5, Z + .03, .62, .5, .05); F(T, x, y0 + .76, Z + .05, .68, .06, .07); for (const q of [-1, 1]) F(T, x + q * .34, y0 + .72, Z + .03, .08, 1.02, .08); F(T, x, y0 + 1.23, Z + .04, .8, .09, .1); F(T, x, y0 + .5, Z + .06, .06, .66, .02, .85); F(HAY, x, y0 + .82, Z + .01, .5, .12, .04); } // stalls: the lower half shut, hay inside
    // the hay loft: a small gable over the doors with a hoist
    box(C.wood, 0, y0 + H + .32, cz + .98, .9, .66, .5); F(DARK, 0, y0 + H + .3, cz + 1.235, .5, .46, .02); heap(0, y0 + H + .1, cz + 1.2, .46, .22, .26); for (const s of [-1, 1]) F(T, s * .3, y0 + H + .3, cz + 1.25, .08, .56, .05); F(T, 0, y0 + H + .57, cz + 1.25, .74, .08, .06); b.add(prism(1.0, .4, 1.14), roofC, 0, y0 + H + .62, cz + .82, 0, PI / 2, 0); b.add(prism(1.012, .33, .98), C.wood, 0, y0 + H + .625, cz + .83, 0, PI / 2, 0); box(T, 0, y0 + H + .82, cz + 1.4, .07, .07, .56); box(ROPE, 0, y0 + H + .42, cz + 1.62, .02, .74, .02); b.add(P.cyl(.05, .05, .05, 7), IRON, 0, y0 + H + .04, cz + 1.62);
    win(R, -cz, y0 + 1.0, 1.72, .3, .3, tc); win(L, cz, y0 + 1.0, 1.72, .3, .3, tc); for (const x of [-1, 0, 1]) win(B, x, y0 + 1.02, 1.14 - cz, .3, .26);
    heap(-1.42, y0 - .02, 1.42, .9, .46, .8); for (let i = 0; i < 2; i++) box(C.wood, -1.24 + i * .08, y0 + .5, 1.5 - i * .1, .03, .95, .03, .2, 0, .25); // a hay heap with forks in it
    box(C.dwood, 1.2, y0 + .17, 1.62, 1.0, .3, .34); box(0x36505c, 1.2, y0 + .31, 1.62, .9, .03, .24); for (const s of [-1, 1]) post(1.2 + s * .62, y0, 1.32, .72, .05, C.wood); box(C.wood, 1.2, y0 + .66, 1.32, 1.5, .06, .06); // trough and hitching rail
    box(tc, 1.02, y0 + .7, 1.32, .4, .035, .2); for (const s of [-1, 1]) box(tc, 1.02, y0 + .57, 1.32 + s * .1, .4, .28, .025); box(0x5a3a22, 1.02, y0 + .75, 1.32, .24, .08, .16); // a saddle over the rail
    flag(b, tc, -1.76, .2, -1.74, 2.6);
  },
  /** An open work hall: a catapult takes shape inside, with a crane, timber and stone shot in the yard. */
  workshop(b, k, { C, tc, age, roof, flag, base }) {
    const { T, box, wall, braced, rafters, logs, wheel, ladder, win } = k, B = wall(PI), R = wall(PI / 2), L = wall(-PI / 2), y0 = .18, H = 1.95, z0 = -1.66, z1 = .62, m = (z0 + z1) / 2, D = z1 - z0;
    base(3.9, y0); box(C.dstone, 0, y0 + .14, z0, 3.5, .28, .18); box(C.wood, 0, y0 + H / 2, z0, 3.4, H, .1); for (const [S, s] of [[R, 1], [L, -1]]) { box(C.dstone, s * 1.7, y0 + .14, m, .18, .28, D); box(C.wood, s * 1.7, y0 + H / 2, m, .1, H, D); for (let i = 0; i <= 9; i++) S(i % 9 ? C.dwood : T, -s * m - D / 2 + i * D / 9, y0 + H / 2, 1.755, i % 9 ? .045 : .13, H, i % 9 ? .03 : .07); win(S, -s * m, y0 + 1.15, 1.76, .4, .36, 0); S(T, -s * m, y0 + H - .05, 1.77, D, .12, .07); }
    for (let i = 0; i <= 13; i++) B(i % 13 ? C.dwood : T, -1.7 + i * 3.4 / 13, y0 + H / 2, -z0 + .055, i % 13 ? .045 : .13, H, i % 13 ? .03 : .07); for (const x of [-.9, .9]) win(B, x, y0 + 1.2, -z0 + .06, .34, .34);
    for (const x of [-1.7, -.62, .62, 1.7]) braced(x, y0, z1, H, x < -1 ? [1] : x > 1 ? [-1] : [], .08); box(T, 0, y0 + H - .04, z1, 3.6, .16, .15); for (const x of [-.62, .62]) box(T, x, y0 + H - .02, m, .1, .14, D); roof(b, 3.95, 1.25, 2.95, age >= 1 ? C.tile : C.thatch, 0, y0 + H, m); rafters(3.7, 2.95, y0 + H, 9, 0, m);
    // the catapult on its trestles
    for (const s of [-1, 1]) { box(C.wood, s * .36, y0 + .42, -.42, .13, .16, 1.7); for (const z of [-1.0, .2]) wheel(s * .52, y0 + .3, z, .27, PI / 2); box(C.wood, s * .36, y0 + .82, -.3, .1, .74, .12); box(T, s * .36, y0 + .74, -.02, .07, .78, .07, -.72); } for (const z of [-1.16, .32]) box(C.dwood, 0, y0 + .42, z, .84, .13, .13); box(C.dwood, 0, y0 + 1.18, -.3, .92, .13, .15); b.add(P.cyl(.09, .09, .7, 8), ROPE, 0, y0 + .5, -.3, 0, 0, PI / 2); box(CUT, 0, y0 + .92, -.72, .09, .1, 1.25, .62); b.add(P.cyl(.16, .1, .1, 9), C.dwood, 0, y0 + 1.3, -1.22, .3, 0, 0);
    logs(-1.32, y0, 1.42, 3, 3, .95, .115, 0); for (const [x, y, z] of [[1.5, 0, 1.6], [1.24, 0, 1.68], [1.4, 0, 1.36], [1.38, .2, 1.55]]) b.add(P.dode(.14), ROCK, x, y0 + .13 + y, z, x * 9, z * 5, 0); // timber, and stones to throw
    for (const s of [-1, 1]) for (const q of [-1, 1]) box(C.dwood, .1 + s * .3, y0 + .22, 1.45 + q * .1, .05, .5, .05, q * .4, 0, 0); box(CUT, .1, y0 + .46, 1.45, 1.05, .06, .2); box(STEEL, .36, y0 + .56, 1.47, .5, .11, .012, 0, .1, .16); box(C.dwood, .64, y0 + .61, 1.47, .1, .14, .03, 0, .1, .16); // a plank on trestles, and the saw
    const x = 1.62, z = .98; box(T, x, y0 + 1.3, z, .14, 2.6, .14); box(T, x - .42, y0 + 2.52, z, 1.2, .12, .12); box(T, x - .28, y0 + 2.2, z, .08, .8, .08, 0, 0, -.85); box(ROPE, x - .92, y0 + 1.86, z, .022, 1.24, .022); b.add(P.cyl(.09, .09, .06, 9), C.dwood, x - .92, y0 + 2.46, z, PI / 2, 0, 0); b.add(new THREE.TorusGeometry(.07, .018, 4, 8, 4.4), IRON, x - .92, y0 + 1.17, z); b.add(P.cyl(.1, .1, .3, 8), ROPE, x, y0 + .8, z + .14, 0, 0, PI / 2); box(C.wood, x + .2, y0 + .8, z + .14, .04, .34, .04); // the crane
    wheel(-1.5, y0 + .33, .84, .32, .2, -.24); ladder(L, m - .5, .18, 1.86, 1.9); flag(b, tc, -1.74, .2, -1.78, 2.9);
  },
  /** Half forge, half open porch: a hearth with bellows, an anvil on its stump, swords fresh from the grindstone. */
  smith(b, k, { C, tc, roof, flag, base, roofC }) {
    const { T, box, wall, quoins, braced, rafters, rack, shield, win, barrel } = k, F = wall(0), B = wall(PI), R = wall(PI / 2), L = wall(-PI / 2), y0 = .2, H = 1.55, z0 = -1.32, z1 = .02;
    base(2.9, y0); box(C.stone, 0, y0 + H / 2, (z0 + z1) / 2, 2.5, H, z1 - z0); box(C.dstone, 0, y0 + .12, (z0 + z1) / 2, 2.6, .24, z1 - z0 + .1); quoins(2.5, z1 - z0, y0 + .24, H - .24, 0, (z0 + z1) / 2);
    for (const x of [-1.18, 1.18]) braced(x, y0, 1.12, H, [-Math.sign(x)]); box(T, 0, y0 + H - .04, 1.12, 2.7, .13, .13); for (const s of [-1, 1]) box(T, s * 1.18, y0 + H - .04, .56, .11, .13, 1.1); roof(b, 2.95, .98, 2.85, roofC, 0, y0 + H, -.08); rafters(2.7, 2.85, y0 + H, 7, 0, -.08);
    box(C.stone, .8, 2.35, -.8, .56, 2.7, .56); for (const y of [3.0, 3.66]) box(C.dstone, .8, y, -.8, .68, .1, .68); box(0x231a12, .8, 3.72, -.8, .4, .05, .4); // the chimney (looks.js CHIMNEY knows where it smokes)
    // the hearth: an arch of stones, a bed of coals
    F(COAL, -.05, y0 + .62, z1 + .01, .84, .96, .04); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) F(C.dstone, -.05 + s * .5, y0 + .12 + i * .25, z1 + .06, .2 + (i & 1) * .06, .235, .16); for (let i = 0; i < 5; i++) { const a = (i - 2) * .42; F(C.dstone, -.05 + Math.sin(a) * .56, y0 + .72 + Math.cos(a) * .52, z1 + .06, .24, .2, .16, -a); }
    box(C.dstone, -.05, y0 + .17, z1 + .16, .98, .34, .36); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = Math.sqrt(i / 16), x = -.05 + Math.cos(a) * r * .36, z = z1 + .17 + Math.sin(a) * r * .12; b.add(LUMP, i % 4 ? EMBER : COAL, x, y0 + .37 + (1 - r) * .08, z, i, a, 0, .07, .06, .07); }
    box(0x5a3a22, -.86, y0 + .5, z1 + .26, .34, .2, .4, 0, .5, 0); box(C.wood, -.86, y0 + .62, z1 + .26, .38, .04, .46, 0, .5, .1); box(C.wood, -.86, y0 + .38, z1 + .26, .38, .04, .46, 0, .5, 0); box(IRON, -.62, y0 + .42, z1 + .16, .3, .05, .05, 0, .5, 0); box(C.dwood, -.86, y0 + .18, z1 + .26, .3, .36, .3, 0, .5, 0); // bellows
    const ax = .42, az = .66; b.add(P.cyl(.17, .19, .34, 9), C.dwood, ax, y0 + .17, az); b.m(P.box, 0x5f6268, ax, y0 + .37, az, 0, .3, 0, .26, .07, .18); b.m(P.box, 0x5f6268, ax, y0 + .44, az, 0, .3, 0, .15, .09, .12); b.m(P.box, 0x6a6e75, ax, y0 + .525, az, 0, .3, 0, .42, .1, .18); b.m(P.cone(.075, .26, 7), 0x6a6e75, ax - .32, y0 + .53, az + .1, 0, .3, PI / 2); box(EMBER, ax + .04, y0 + .585, az, .3, .022, .04, 0, .9, 0); box(C.wood, ax + .1, y0 + .66, az + .05, .3, .03, .03, 0, -.5, .35); box(IRON, ax - .03, y0 + .61, az - .02, .07, .07, .14, 0, -.5, .35); // the anvil, a glowing blade, the hammer
    barrel(-.62, y0, 1.02, .72); box(0x36505c, -.62, y0 + .43, 1.02, .2, .015, .2); rack(F, 1.05, y0, z1 + .1, .34, 3, true); shield(F, .62, y0 + 1.12, z1 + .02, .15); // (tc)
    box(T, -1.1, y0 + 1.16, z1 + .05, .34, .05, .06); for (let i = 0; i < 4; i++) { box(IRON, -1.22 + i * .08, y0 + .98, z1 + .06, .02, .32, .02); box(IRON, -1.22 + i * .08, y0 + .84, z1 + .06, i & 1 ? .06 : .03, .06, .03); } // tongs and hammers on their rail
    b.add(P.cyl(.2, .2, .09, 14), ROCK, .98, y0 + .42, .98, 0, .4, PI / 2); for (const s of [-1, 1]) box(C.wood, .98 + s * .11, y0 + .22, .98 - s * .046, .04, .46, .3, 0, .4, 0); // grindstone
    win(B, -.6, y0 + .95, -z0, .3, .3); win(L, (z0 + z1) / 2, y0 + .95, 1.25, .26, .3); win(R, -(z0 + z1) / 2, y0 + .95, 1.25, .26, .3); box(IRON, 1.18, y0 + 1.28, 1.4, .04, .04, .46); box(C.dwood, 1.18, y0 + 1.04, 1.46, .035, .3, .34); b.add(new THREE.TorusGeometry(.085, .022, 5, 9, 4.6), STEEL, 1.205, y0 + 1.03, 1.46, 0, PI / 2, 2.35); // his sign: a horseshoe
    flag(b, tc, 1.32, .2, -1.3, 2.4);
  },
  /** An open barn stacked with what the villagers bring in. */
  store(b, k, { C, tc, age, roof, flag, base, roofC }) {
    const { T, box, wall, frame, braced, rafters, sack, crate, barrel, heap, wheel } = k, F = wall(0), B = wall(PI), y0 = .18, H = 1.72;
    base(2.8, y0); box(age >= 1 ? C.stone : C.plaster, 0, y0 + H / 2, -1.08, 2.3, H, .14); if (age < 1) frame(B, 2.3, y0, H, 1.15, 4); for (const s of [-1, 1]) box(T, s * 1.14, y0 + H / 2, -1.08, .15, H, .19); if (age >= 1) for (const x of [-.55, .55]) k.win(B, x, y0 + 1.1, 1.15, .24, .3);
    for (const s of [-1, 1]) { box(age >= 1 ? C.stone : C.wood, s * 1.12, y0 + .32, -.52, .12, .64, 1.0); box(C.wood, s * 1.12, y0 + .68, -.52, .16, .08, 1.06); braced(s * 1.12, y0, 1.0, H, [-s]); box(T, s * 1.12, y0 + H - .04, -.04, .11, .13, 2.1); } box(T, 0, y0 + H - .04, 1.0, 2.5, .13, .13); box(T, 0, y0 + H - .04, -.1, 2.3, .1, .1);
    roof(b, 2.8, .95, 2.75, roofC, 0, y0 + H, -.04); rafters(2.6, 2.75, y0 + H, 7, 0, -.04);
    crate(-.78, y0, -.72, .5, .4, .42, .08); crate(-.74, y0 + .41, -.74, .44, .34, .38, -.12); crate(-.24, y0, -.76, .46, .38, .4, -.05); crate(-.8, y0, -.2, .46, .32, .38, .1, 0xb33a2a, 8, .07); crate(.66, y0, .62, .46, .28, .36, -.3, 0x7f9a3a, 6, .085);
    for (const [x, z, s, r, t] of [[.18, -.74, 1, 0, 0], [.52, -.8, 1.05, 1, 0], [.86, -.72, 1, 2, 0], [.36, -.42, .98, 3, -.1], [.72, -.4, 1, 4, .1]]) sack(x, y0, z, s, r, t); sack(.5, y0 + .36, -.62, .95, 1, .1); for (const [x, z] of [[-.2, -.26], [.1, -.02]]) barrel(x, y0, z, .82);
    logs2(k, -.72, y0, .5); heap(.95, y0, .06, .6, .36, .7);
    F(C.dwood, 0, y0 + 1.36, 1.09, .9, .24, .04); for (const [x, col] of [[-.27, HAY], [0, C.wood], [.27, ROCK]]) F(col, x, y0 + 1.36, 1.12, .14, .12, .02); // its board: food, wood, stone
    box(C.wood, -.2, y0 + .28, 1.42, .86, .05, .44, 0, .3, .1); for (const s of [-1, 1]) box(C.wood, -.2 + s * .066, y0 + .36, 1.42 + s * .21, .86, .14, .03, 0, .3, .1); for (const s of [-1, 1]) box(C.wood, .42 + s * .05, y0 + .24, 1.23 + s * .16, .5, .035, .035, 0, .3, .1); for (const s of [-1, 1]) wheel(-.24 + s * .08, y0 + .2, 1.43 + s * .26, .2, .3); sack(-.36, y0 + .29, 1.46, .8, 1); sack(-.06, y0 + .33, 1.38, .8, 3); // a handcart
    flag(b, tc, -1.26, .2, 1.2, 2.2);
  },
  /** A windmill: stone foot, boarded tower, a gallery. Its sails turn (props.js) unless `plain`: then they are part of the shape. */
  mill(b, k, { C, age, look, base, roofC }) {
    const { T, box, wall, door, win, sack, post, ladder } = k, F = wall(0), y0 = .16;
    base(1.9, y0); b.add(P.cyl(.72, .8, .95, 8), C.stone, 0, y0 + .47, 0, 0, PI / 8, 0); b.add(P.cyl(.55, .72, 1.45, 8), age >= 1 ? C.plaster : C.wood, 0, y0 + 1.67, 0, 0, PI / 8, 0);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4, c = Math.cos(a), s = Math.sin(a); b.addBaked(bake(P.box, T, 0, 0, 0, -.115, 0, 0, .07, 1.47, .05).translate(0, y0 + 1.67, .66).rotateY(a + PI / 8)); box(T, s * .84, y0 + .93, c * .84, .05, .09, .3, 0, a, 0); post(s * .96, y0 + 1.0, c * .96, .3, .02); }
    b.add(P.cyl(1.0, 1.0, .05, 16), C.dwood, 0, y0 + .99, 0); b.add(new THREE.TorusGeometry(.96, .02, 4, 16), T, 0, y0 + 1.3, 0, PI / 2, 0, 0); // the gallery and its rail
    b.add(P.cyl(.66, .6, .12, 8), T, 0, y0 + 2.42, 0, 0, PI / 8, 0); b.add(P.cone(.78, .92, 8), roofC, 0, y0 + 2.94, 0, 0, PI / 8, 0); b.add(P.ball(.06, 7, 5), GOLD, 0, y0 + 3.43, 0);
    door(F, 0, y0, .78, .38, .72); win(F, 0, y0 + 1.42, .68, .2, .26); for (const a of [PI / 2, -PI / 2, PI]) { win(wall(a), 0, y0 + 1.75, .63, .18, .24); win(wall(a), 0, y0 + .52, .74, .16, .2); }
    for (const [x, z, s, r] of [[-.72, .72, .9, 0], [-.48, .86, .85, 2], [-.8, .42, .8, 4]]) sack(x, y0 - .02, z, s, r); b.add(P.cyl(.2, .2, .09, 14), ROCK, .74, y0 + .18, .62, PI / 2 - .35, 0, -.5); box(CUT, .62, y0 + .02, .78, .3, .04, .2, 0, .6, 0); ladder(wall(PI), .5, 0, .84, 1.18, .24);
    b.add(P.cyl(.07, .07, .34, 8), T, 0, 2.7, .72, PI / 2, 0, 0); if (look.plain) b.addBaked(sails().clone().translate(0, 2.7, .88)); k.barrel(.78, y0 - .02, -.55, .7);
  },
  /** Logs come in at one side and leave as planks. */
  lumber(b, k, { C, roof, base, roofC }) {
    const { T, box, braced, logs, rafters } = k, y0 = .14, H = 1.42;
    base(1.9, y0); for (const x of [-.8, .8]) for (const z of [-.72, .42]) braced(x, y0, z, H, [-Math.sign(x)], .055); for (const z of [-.72, .42]) box(T, 0, y0 + H - .04, z, 1.8, .1, .1); roof(b, 1.95, .5, 1.6, roofC, 0, y0 + H, -.15); rafters(1.8, 1.6, y0 + H, 5, 0, -.15);
    logs(0, y0, -.42, 4, 4, 1.24, .105, 0); for (const s of [-1, 1]) for (const z of [-.9, .06]) box(C.wood, s * .5, y0 + .3, z, .05, .62, .05); // the stack between its stakes
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) box(j + i & 1 ? CUT : 0xc7a170, -.6 + j * .13, y0 + .04 + i * .055, .52, .12, .04, .8, 0, (i & 1) * .06, 0); // sawn planks
    for (const s of [-1, 1]) for (const q of [-1, 1]) box(C.dwood, .42 + s * .24, y0 + .2, .5, .045, .54, .045, 0, 0, q * .62); b.add(P.cyl(.09, .09, .86, 8), C.dwood, .42, y0 + .36, .5, 0, 0, PI / 2); b.add(P.cyl(.076, .076, .872, 8), CUT, .42, y0 + .36, .5, 0, 0, PI / 2); box(STEEL, .4, y0 + .47, .5, .012, .13, .62, .12, 0, 0); for (const s of [-1, 1]) box(C.wood, .4, y0 + .5 - s * .035, .5 + s * .33, .03, .2, .03); // a log on the sawhorse, the two-man saw in it
    for (const [x, z] of [[.1, .72], [.34, .82], [.62, .78], [-.12, .84]]) box(CUT, x, y0 + .012, z, .09, .012, .05, 0, x * 9, 0);
  },
  /** The mouth of a shaft under a hoist, an ore cart on its rails, heaps of stone and glittering ore. */
  mining(b, k, { C, roof, base, roofC }) {
    const { T, box, braced, rafters, wheel } = k, y0 = .14, H = 1.5;
    base(1.9, y0); for (const x of [-.8, .8]) for (const z of [-.8, .3]) braced(x, y0, z, H, [-Math.sign(x)], .055); for (const z of [-.8, .3]) box(T, 0, y0 + H - .04, z, 1.8, .1, .1); roof(b, 1.95, .48, 1.55, roofC, 0, y0 + H, -.25); rafters(1.8, 1.55, y0 + H, 5, 0, -.25);
    box(DARK, -.2, y0 + .02, -.42, .74, .05, .62); for (const s of [-1, 1]) { box(T, -.2 + s * .4, y0 + .06, -.42, .1, .14, .78); box(T, -.2, y0 + .06, -.42 + s * .34, .8, .14, .1); box(T, -.2 + s * .42, y0 + .5, -.42, .08, .94, .08); } // the shaft
    b.add(P.cyl(.075, .075, .92, 8), C.wood, -.2, y0 + .94, -.42, 0, 0, PI / 2); b.add(P.cyl(.095, .095, .3, 8), ROPE, -.2, y0 + .94, -.42, 0, 0, PI / 2); box(IRON, .32, y0 + .86, -.42, .03, .2, .03); box(IRON, .38, y0 + .77, -.42, .14, .03, .03); box(ROPE, -.2, y0 + .52, -.35, .018, .84, .018); b.add(P.cyl(.1, .08, .14, 8), C.dwood, -.2, y0 + .18, -.35); // the windlass
    for (const s of [-1, 1]) box(IRON, .42 + s * .13, y0 + .05, .55, .03, .035, 1.0); for (let i = 0; i < 4; i++) box(C.dwood, .42, y0 + .02, .16 + i * .26, .44, .035, .08);
    box(C.wood, .42, y0 + .36, .5, .38, .3, .56); box(DARK, .42, y0 + .505, .5, .32, .02, .5); for (const q of [-1, 1]) { box(IRON, .42, y0 + .36, .5 + q * .2, .4, .31, .035); for (const s of [-1, 1]) wheel(.42 + s * .15, y0 + .14, .5 + q * .17, .085, PI / 2); }
    for (let i = 0; i < 11; i++) { const a = i * 2.4, q = Math.sqrt(i / 11); b.add(LUMP, i % 3 ? ROCK : GOLD, .42 + Math.cos(a) * q * .13, y0 + .53 + (1 - q) * .07, .5 + Math.sin(a) * q * .2, a, i, 0, .065, .055, .06); }
    for (let i = 0; i < 15; i++) { const a = i * 2.4, q = Math.sqrt(i / 15); b.add(LUMP, i % 5 ? ROCK : GOLD, -.5 + Math.cos(a) * q * .32, y0 + .05 + (1 - q) * .22, .5 + Math.sin(a) * q * .26, a, i, 0, .12 - q * .04, .1 - q * .03, .11 - q * .04); }
    for (const [x, a] of [[-.42, .1], [-.02, -.14]]) { box(C.wood, x, y0 + .36, .1, .035, .76, .035, -.42, 0, a); box(IRON, x - a * .4, y0 + .69, -.06, .34, .045, .04, -.42, 0, a); } // picks against the shaft's frame
  },
  /** Four stalls, each with its own trade, round the well: fruit, bread and cheese, cloth, pots. */
  market(b, k, { C, tc, roof, flag, base, roofC, L }) {
    const { T, box, crate, barrel, sack, post } = k, y0 = .16; base(3.8, y0);
    const stall = (X, Z, f, col, goods) => { // f = +1: opens to the front, -1: to the back
      const at = (c, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) => box(c, X + x, y0 + y, Z + z * f, w, h, d, rx * f, ry, rz);
      at(C.wood, 0, .46, .02, 1.42, .06, .62); for (let i = 0; i < 8; i++) at(i & 1 ? C.wood : C.dwood, -.61 + i * .175, .22, .3, .165, .42, .035); for (const s of [-1, 1]) at(C.dwood, s * .68, .22, 0, .04, .42, .56);
      for (const s of [-1, 1]) { for (const [z, h] of [[-.34, 1.62], [.42, 1.3]]) at(T, s * .7, h / 2, z, .06, h, .06); at(T, s * .7, 1.46, .04, .05, .05, .86, .4); } at(T, 0, 1.3, .42, 1.46, .05, .05); at(T, 0, 1.62, -.34, 1.46, .05, .05);
      for (let i = 0; i < 7; i++) { const c = i & 1 ? LINEN : col, x = -.66 + i * .22; at(c, x, 1.5, .09, .222, .022, 1.02, .4); at(c, x, 1.23, .56, .222, .16, .018); b.add(P.cyl(.111, .111, .018, 10), c, X + x, y0 + 1.15, Z + .56 * f, PI / 2, 0, 0); } // a striped awning with a scalloped edge
      goods((c, x, y, z, w, h, d, ry = 0) => at(c, x, .49 + y, z, w, h, d, 0, ry), (g, c, x, y, z, s = 1, sy = s, sz = s, ry = 0) => b.add(g, c, X + x, y0 + .49 + y, Z + z * f, 0, ry, 0, s, sy, sz), X, Z, f);
    };
    const ball = BALL, jar = P.lathe([[.001, 0], [.07, 0], [.12, .1], [.11, .19], [.055, .25], [.075, .29]], 9), trade = L ? L.trim : GOLD;
    stall(-1.1, -1.12, 1, tc, (p, g, X, Z, f) => [[-.45, 0xb3261c, 8, .055], [0, 0x7d9a38, 6, .075], [.45, 0xd08a26, 8, .055]].forEach(([x, col, n, r]) => crate(X + x, y0 + .49, Z + .04 * f, .4, .13, .42, 0, col, n, r)));
    stall(1.1, -1.12, 1, tc, (p, g) => { for (let i = 0; i < 6; i++) g(ball, i & 1 ? 0xb3793a : 0xc08a48, -.55 + (i % 3) * .17, .05 + (i > 2) * .07, .1 - (i > 2) * .1, .075, .055, .13, .4); for (const [x, y, z] of [[.12, 0, .08], [.36, 0, .02], [.24, .1, .05]]) g(P.cyl(.13, .13, .1, 12), 0xd8b04c, x, y + .05, z); g(new THREE.CylinderGeometry(.13, .13, .1, 8, 1, false, 0, 4.7), 0xd8b04c, .55, .05, .12); for (let i = 0; i < 3; i++) p(0x8a3b2a, .3 + i * .1, .72, -.3, .035, .26, .035); }); // loaves, cheeses, sausages on a hook
    stall(-1.1, 1.12, -1, tc, (p, g) => { [tc, trade, 0x7a2f4a, 0x3f6d4a, LINEN, 0xb06a24].forEach((c, i) => b.add(P.cyl(.065, .065, .52, 9), c, -1.1 - .5 + (i % 4) * .15 + (i > 3) * .07, y0 + .56 + (i > 3) * .11, 1.12, PI / 2, 0, 0)); p(0x7a2f4a, .38, .03, 0, .34, .05, .4, .1); p(trade, .38, .08, 0, .32, .05, .38, -.06); p(LINEN, .38, .13, 0, .33, .05, .36, .04); for (const [x, c] of [[-.4, trade], [0, tc], [.4, 0x3f6d4a]]) p(c, x, .72, -.3, .3, .74, .02); }); // bolts of cloth
    stall(1.1, 1.12, -1, tc, (p, g) => { for (let i = 0; i < 7; i++) g(jar, i % 3 ? CLAY : 0x6f8a8c, -.55 + (i % 4) * .3 + (i > 3) * .14, 0, i > 3 ? .16 : -.08, .85 + (i * 5 % 3) * .16, .85 + (i * 7 % 4) * .15, .85 + (i * 5 % 3) * .16); for (const x of [.42, .6]) g(P.cyl(.09, .07, .09, 9), JUTE, x, .05, .2); });
    b.add(P.cyl(.44, .5, .5, 12, true), C.stone, 0, y0 + .25, 0); b.add(new THREE.TorusGeometry(.44, .075, 5, 14), C.dstone, 0, y0 + .52, 0, PI / 2, 0, 0); b.add(P.cyl(.4, .4, .02, 12), 0x23333c, 0, y0 + .34, 0); for (const s of [-1, 1]) post(s * .45, y0 + .4, 0, .92, .045); b.add(P.cyl(.05, .05, .84, 8), C.wood, 0, y0 + 1.12, 0, 0, 0, PI / 2); box(ROPE, .08, y0 + .92, 0, .018, .4, .018); b.add(P.cyl(.09, .07, .13, 8), C.dwood, .08, y0 + .68, 0); roof(b, 1.2, .38, .8, roofC, 0, y0 + 1.3, 0); // the well
    for (const [X, Z] of [[-1.1, -.7], [1.1, -.7], [-1.1, .7], [1.1, .7]]) for (let i = 1; i < 6; i++) { const q = i / 6; b.add(P.cone(.07, .15, 3), [tc, trade, LINEN][i % 3], X * q, y0 + 1.72 - q * .14 - Math.sin(q * PI) * .16, Z * q, PI, Math.atan2(X, Z) + PI / 2, 0, 1, 1, .2); } // pennants from the well to the stalls
    barrel(-.1, y0, -1.5, .8); sack(.16, y0, -1.62, .95, 1); sack(-1.75, y0, .1, 1, 2); sack(-1.62, y0, -.16, .9, 4); crate(1.62, y0, 0, .4, .3, .36, .3); flag(b, tc, 1.76, .14, 1.76, 2.3);
  },
  /** A village church: a stone nave with buttresses and tall arched windows, an apse, and a bell tower with a shingled spire. */
  temple(b, k, { C, tc, age, flag, base, prism }) {
    const { T, box, wall, door } = k, F = wall(0);
    const y0 = .2, H = 1.45, z0 = -1.22, z1 = .5, m = (z0 + z1) / 2, arch = (S, x, y, z, w, h) => { S(C.plaster, x, y, z, w + .13, h + .02, .05); S(C.plaster, x, y - h / 2 - .04, z + .02, w + .2, .06, .1); S(WINDOW, x, y, z + .025, w, h, .02); };
    const lit = (ry, x, y, z, w, h) => { const c = Math.cos(ry), s = Math.sin(ry), S = wall(ry); arch(S, x, y, z, w, h); for (const [r, col, o] of [[w / 2 + .065, C.plaster, 0], [w / 2, WINDOW, .012]]) b.add(P.cyl(r, r, .05, 14), col, x * c + (z + o) * s, y + h / 2, (z + o) * c - x * s, PI / 2, 0, -ry); S(IRON, x, y + .02, z + .04, .02, h + w * .8, .012); for (const q of [-.3, 0, .3]) S(IRON, x, y + h * q, z + .04, w, .016, .012); };
    base(2.9, y0); box(C.stone, 0, y0 + H / 2, m, 1.7, H, z1 - z0); box(C.dstone, 0, y0 + .13, m, 1.82, .26, z1 - z0 + .1); b.add(prism(z1 - z0 + .2, 1.0, 2.05), C.tile, 0, y0 + H, m, 0, PI / 2, 0); b.add(prism(z1 - z0 + .21, .87, 1.78), C.stone, 0, y0 + H + .01, m, 0, PI / 2, 0); box(T, 0, y0 + H + 1.0, m, .1, .08, z1 - z0 + .24);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = z0 + .12 + i * (z1 - z0 - .24) / 3, S = wall(s * PI / 2); S(C.dstone, -s * z, y0 + .5, .93, .2, 1.0, .2); S(C.stone, -s * z, y0 + 1.12, .89, .17, .3, .12); b.addBaked(bake(P.box, C.dstone, 0, 0, 0, .6, 0, 0, .22, .05, .22).translate(0, y0 + 1.03, .94).rotateY(s * PI / 2).translate(0, 0, z)); if (i < 3) lit(s * PI / 2, -s * (z + (z1 - z0 - .24) / 6), y0 + .78, .85, .17, .56); }
    b.add(P.cyl(.56, .6, 1.1, 12), C.stone, 0, y0 + .55, z0, 0, 0, 0); b.add(P.cone(.68, .5, 12), C.tile, 0, y0 + 1.35, z0); for (const a of [PI - .7, PI, PI + .7]) { const S = wall(a), c = Math.cos(a), s = Math.sin(a), d = .56, x = z0 * -s, z = z0 * c + d; S(C.plaster, x, y0 + .62, z, .22, .48, .05); S(WINDOW, x, y0 + .62, z + .03, .12, .38, .02); } // the apse
    const tz = .86, th = age >= 2 ? 3.1 : 2.6; box(C.stone, 0, y0 + th / 2, tz, .92, th, .84); box(C.dstone, 0, y0 + .15, tz, 1.04, .3, .96); k.quoins(.92, .84, y0 + .3, th - .3, 0, tz); for (const y of [1.5, th]) box(C.dstone, 0, y0 + y, tz, 1.02, .09, .94); b.add(P.cone(.74, 1.35, 4), C.tile, 0, y0 + th + .7, tz, 0, PI / 4, 0); b.add(P.ball(.07, 8, 6), GOLD, 0, y0 + th + 1.4, tz); box(GOLD, 0, y0 + th + 1.62, tz, .045, .4, .045); box(GOLD, 0, y0 + th + 1.68, tz, .24, .045, .045); // the tower
    for (const a of SIDES) { const S = wall(a), d = a % PI ? .46 : a ? .42 - tz : .42 + tz, x = Math.abs(a) === PI / 2 ? -Math.sign(a) * tz : 0; if (a === PI) continue; S(DARK, x, y0 + th - .5, d + .005, .4, .56, .02); for (const s of [-1, 0, 1]) S(C.plaster, x + s * .21, y0 + th - .5, d + .02, .06, .58, .05); S(C.plaster, x, y0 + th - .2, d + .02, .5, .06, .05); S(GOLD, x, y0 + th - .56, d + .012, .2, .2, .02); } // the bell in its openings
    door(F, 0, y0, tz + .42, .44, .84, true); b.add(P.cyl(.3, .3, .06, 16), C.plaster, 0, y0 + 1.28, tz + .43, PI / 2, 0, 0); b.add(P.cyl(.23, .23, .06, 16), WINDOW, 0, y0 + 1.28, tz + .445, PI / 2, 0, 0); for (let i = 0; i < 4; i++) F(C.plaster, 0, y0 + 1.28, tz + .475, .035, .46, .015, i * PI / 4); // rose window
    for (const [x, z] of [[1.2, .9], [1.24, .35], [-1.24, .5]]) { box(ROCK, x, y0 + .16, z, .2, .34, .06, -.06, x * .2, 0); b.add(P.cyl(.1, .1, .06, 10), ROCK, x, y0 + .33, z, PI / 2 - .06, 0, x * .2); } flag(b, tc, -1.3, .18, 1.3, 2.0);
  },
  /** Wheat in the ear and a strip of cabbages on the ridges of the ploughed field (props.js lays the photo of the soil), rails round it, a scarecrow. */
  farm(b, k, { C, tc, flag, look }) {
    const { box, post } = k; box(C.dirt, 0, -.18, 0, 2.9, .5, 2.9); if (look.plain) for (let i = 0; i < 7; i++) box(0x4a3621, -1.22 + i * .405, .08, 0, .2, .05, 2.7);
    const xs = [-.43, -.285, -.14, 0, .13, .275, .425].map(x => x * 2.84); b.addBaked(crops(xs.slice(0, 5), xs.slice(5)));
    for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) { post(-1.45 + i * .58, 0, s * 1.45, .52 + (i * 7 % 3) * .03, .035, C.wood); post(s * 1.45, 0, -1.45 + i * .58, .52 + (i * 5 % 3) * .03, .035, C.wood); } for (const y of [.24, .43]) { box(C.dwood, 0, y, s * 1.45, 2.92, .045, .035); if (s > 0) box(C.dwood, 1.45, y, 0, .035, .045, 2.92); else for (const z of [-.92, .92]) box(C.dwood, -1.45, y, z, .035, .045, 1.08); } }
    post(.62, 0, -.2, 1.12, .025, C.wood); box(C.wood, .62, .82, -.2, .72, .035, .035); box(tc, .62, .7, -.2, .3, .36, .1); for (const s of [-1, 1]) { box(tc, .62 + s * .23, .8, -.2, .2, .11, .08); b.add(P.cone(.05, .13, 6), HAY, .62 + s * .37, .81, -.2, 0, 0, s * PI / 2); } b.add(P.ball(.095, 8, 6), JUTE, .62, 1.0, -.2); b.add(P.cone(.17, .16, 9), HAY, .62, 1.13, -.2, .08, 0, .1); // the scarecrow
    flag(b, tc, 1.45, 0, 1.45, 1.4);
  },
  /** The watch tower, its Guard Tower and Keep. */
  tower(b, k, { C, tc, look, flag, base, crenel }) {
    const { T, box, wall, door, slit, quoins, shield } = k, F = wall(0), keep = look.keep, g = look.guard, H = keep ? 6.3 : g ? 4.9 : 3.8, W = g ? 1.42 : 1.26, y0 = .18;
    base(1.9, y0);
    if (keep) { // round, with a hoarding of timber under the roof
      b.add(P.cyl(1.0, 1.12, .7, 16), C.dstone, 0, y0 + .35, 0); b.add(P.cyl(.88, .96, H - .7, 16), C.stone, 0, y0 + .7 + (H - .7) / 2, 0); for (const y of [2.6, 4.5]) b.add(P.cyl(.97, .97, .1, 16), C.dstone, 0, y0 + y, 0); b.add(P.cyl(1.1, .9, .3, 16), C.dstone, 0, y0 + H - .1, 0); b.add(P.cyl(1.1, 1.1, .12, 16), C.stone, 0, y0 + H + .1, 0);
      for (let i = 0; i < 12; i++) { const a = i * PI / 6; box(C.stone, Math.sin(a) * 1.02, y0 + H + .34, Math.cos(a) * 1.02, .28, .38, .2, 0, a, 0); } for (let i = 0; i < 6; i++) { const a = i * PI / 3 + PI / 6; box(T, Math.sin(a) * .8, y0 + H + .55, Math.cos(a) * .8, .09, .9, .09, 0, a, 0); }
      b.add(P.cone(1.2, 1.7, 16), C.tile, 0, y0 + H + 1.75, 0); for (let i = 0; i < 4; i++) for (const y of [1.9, 3.6, 5.3]) slit(wall(i * PI / 2 + (y === 3.6 ? PI / 4 : 0)), 0, y0 + y, .93 - y * .008, .52); door(F, 0, y0, 1.06, .5, .95); for (const s of [-1, 1]) shield(F, s * .42, y0 + 1.42, .97, .13); F(tc, 0, y0 + 4.45, .99, .44, 1.0, .03); F(GOLD, 0, y0 + 3.95, .995, .44, .06, .034); F(GOLD, 0, y0 + 4.5, 1.0, .18, .18, .02, PI / 4); flag(b, tc, 0, y0 + H + 2.5, 0, 1.4); return;
    }
    box(C.stone, 0, y0 + H / 2, 0, W, H, W); box(C.dstone, 0, y0 + .2, 0, W + .26, .4, W + .26); box(C.dstone, 0, y0 + .46, 0, W + .13, .14, W + .13); quoins(W, W, y0 + .53, H - .53); for (const y of g ? [1.95, 3.5] : [2.1]) box(C.dstone, 0, y0 + y, 0, W + .08, .09, W + .08);
    for (const a of SIDES) { const S = wall(a); for (let i = 0; i < 5; i++) S(C.dstone, -W / 2 + .1 + i * (W - .2) / 4, y0 + H - .12, W / 2 + .08, .13, .2, .2); for (const y of g ? [1.45, 2.75, 4.05] : [1.55, 2.9]) if (a || y > 1.6) slit(S, 0, y0 + y, W / 2 + .01, .44); } box(C.stone, 0, y0 + H + .06, 0, W + .4, .16, W + .4); crenel(b, 0, y0 + H + .28, 0, W + .2, W + .2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(T, sx * (W / 2 - .05), y0 + H + .62, sz * (W / 2 - .05), .09, 1.0, .09); } box(T, 0, y0 + H + 1.1, W / 2 - .05, W + .1, .09, .09); box(T, 0, y0 + H + 1.1, -W / 2 + .05, W + .1, .09, .09); b.add(P.cone(W * .92, g ? 1.35 : 1.0, 4), g ? C.tile : C.thatch, 0, y0 + H + 1.12 + (g ? .67 : .5), 0, 0, PI / 4, 0);
    box(C.dstone, 0, y0 + .5, W / 2 + .06, .74, 1.0, .16); door(F, 0, y0, W / 2 + .14, .44, .82); F(tc, 0, y0 + H - .85, W / 2 + .05, .42, .86, .025); F(GOLD, 0, y0 + H - 1.27, W / 2 + .055, .42, .05, .03); F(GOLD, 0, y0 + H - .8, W / 2 + .06, .16, .16, .02, PI / 4); if (g) for (const s of [-1, 1]) shield(F, s * .46, y0 + 1.05, W / 2 + .02, .13); flag(b, tc, 0, y0 + H + (g ? 2.3 : 2.0), 0, 1.2);
  },
  /** Curtain walls with a walk behind the battlements, four round towers, a gatehouse with a portcullis, and a great keep in the middle. */
  castle(b, k, { C, tc, flag, base, crenel }) {
    const { T, box, wall, slit, quoins, shield } = k, F = wall(0); base(6, .45);
    const teeth = (S, x, y, z, w, n) => { S(C.stone, x, y + .08, z, w, .16, .2); for (let i = 0; i < n; i++) { const X = x - w / 2 + (i + .5) * w / n; S(C.stone, X, y + .32, z, w / n * .58, .34, .2); S(C.dstone, X, y + .51, z, w / n * .66, .06, .26); } };
    SIDES.forEach((a, q) => { const S = wall(a), W = 4.0; S(C.stone, 0, 1.25, 2.55, W, 2.5, .5); S(C.dstone, 0, .55, 2.62, W, .4, .58); S(C.dstone, 0, .82, 2.58, W, .16, .55); S(C.dstone, 0, 2.2, 2.6, W, .1, .54); for (let i = 0; i < 9; i++) S(C.dstone, -W / 2 + .22 + i * (W - .44) / 8, 2.38, 2.86, .13, .22, .16); teeth(S, 0, 2.48, 2.84, W, 9); teeth(S, 0, 2.42, 2.34, W, 9);
      if (q) for (const x of [-1.35, -.45, .45, 1.35]) slit(S, x, 1.5, 2.81, .56); if (q) for (const x of [-.9, .9]) { S(C.dstone, x, .95, 2.9, .3, 1.5, .26); S(C.stone, x, 1.76, 2.84, .24, .3, .16); } });
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // round corner towers, a timber gallery under each roof
      const X = x * 2.5, Z = z * 2.5, H = 3.7, out = Math.atan2(x, z); b.add(P.cyl(.9, 1.06, .7, 16), C.dstone, X, .5, Z); b.add(P.cyl(.8, .88, H - .6, 16), C.stone, X, .7 + (H - .6) / 2, Z); for (const y of [1.9, 3.1]) b.add(P.cyl(.88, .88, .09, 16), C.dstone, X, y, Z); b.add(P.cyl(1.0, .82, .26, 16), C.dstone, X, H + .05, Z); b.add(P.cyl(1.0, 1.0, .5, 16), C.dwood, X, H + .42, Z); for (const q of [.2, .66]) b.add(P.cyl(1.03, 1.03, .07, 16), T, X, H + q, Z);
      for (let i = 0; i < 8; i++) { const a = i * PI / 4; box(DARK, X + Math.sin(a) * .985, H + .45, Z + Math.cos(a) * .985, .2, .16, .06, 0, a, 0); } b.add(P.cone(1.2, 1.55, 16), C.tile, X, H + 1.45, Z); flag(b, tc, X, H + 2.1, Z, 1.1);
      for (const [d, ys] of [[-.8, [1.35, 2.5]], [0, [1.6, 2.75]], [.8, [1.35, 2.5]]]) for (const y of ys) { const a = out + d, c = Math.cos(a), s = Math.sin(a), o = .87 - (y - .7) * .024; for (const [col, w, h, e] of [[C.dstone, .24, .62, 0], [WINDOW, .08, .46, .03], [WINDOW, .2, .07, .031]]) box(col, X + s * (o + e), y, Z + c * (o + e), w, h, .06, 0, a, 0); }
    }
    for (const s of [-1, 1]) { box(C.stone, s * 1.0, 1.85, 2.75, 1.0, 3.7, 1.05); quoins(1.0, 1.05, .5, 3.1, s, 2.75); box(C.dstone, s, .42, 2.78, 1.12, .4, 1.16); box(C.dstone, s, 3.66, 2.75, 1.16, .14, 1.2); crenel(b, s, 3.88, 2.75, 1.06, 1.1); slit(F, s * 1.0, 1.55, 3.28, .5); slit(F, s * 1.0, 3.1, 3.28, .46); F(tc, s * 1.0, 2.36, 3.3, .44, .92, .025); F(GOLD, s * 1.0, 1.9, 3.305, .44, .06, .03); F(GOLD, s * 1.0, 2.42, 3.312, .17, .17, .02, PI / 4); }
    box(0x231a12, 0, .95, 3.06, 1.1, 1.9, .1); box(C.stone, 0, 2.62, 2.8, 1.1, .95, .8); box(C.dstone, 0, 3.08, 2.82, 1.1, .1, .86); teeth(F, 0, 3.12, 3.14, 1.0, 3); for (let i = 0; i < 7; i++) { const a = (i - 3) * .4; F(C.dstone, Math.sin(a) * .56, 1.82 + Math.cos(a) * .42, 3.2, .24, .22, .14, -a); } shield(F, 0, 2.68, 3.22, .15); // the arch over the gate
    for (const sx of [-1, 1]) { for (let i = 0; i < 3; i++) box(i & 1 ? C.wood : C.dwood, sx * (.1 + i * .17), .76, 3.12, .16, 1.52, .06); for (const y of [.3, .78, 1.26]) box(IRON, sx * .27, y, 3.16, .5, .06, .02); box(IRON, sx * .07, .92, 3.17, .05, .14, .04); } for (let i = -2; i <= 2; i++) box(IRON, i * .22, 1.8, 3.12, .035, .56, .035); for (const y of [1.62, 1.84]) box(IRON, 0, y, 3.13, 1.1, .035, .035); // oak gates, and the raised portcullis
    // the keep: buttressed corners, two rows of windows on every side, a stair turret with its own roof
    box(C.stone, 0, 2.5, -.2, 2.5, 5.0, 2.5); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(C.dstone, sx * 1.22, 1.9, -.2 + sz * 1.22, .42, 3.8, .42); box(C.stone, sx * 1.22, 4.4, -.2 + sz * 1.22, .34, 1.3, .34); } for (const y of [2.05, 3.5, 4.98]) box(C.dstone, 0, y, -.2, 2.66, .1, 2.66); crenel(b, 0, 5.2, -.2, 2.6, 2.6);
    for (const a of SIDES) { const S = wall(a), o = a ? Math.abs(a) === PI / 2 ? 0 : .2 : -.2, x = a === PI / 2 ? .2 : a === -PI / 2 ? -.2 : 0; for (const y of [2.75, 4.2]) for (const s of [-.62, .62]) if (a || y > 4 || s) { S(C.dstone, x + s, y, 1.25 + o, .44, .82, .07); S(WINDOW, x + s, y, 1.29 + o, .26, .62, .03); S(IRON, x + s, y, 1.31 + o, .025, .62, .02); for (const q of [-.12, .14]) S(IRON, x + s, y + q, 1.31 + o, .26, .025, .02); } }
    F(tc, 0, 3.6, 1.08, .62, 2.0, .03); F(GOLD, 0, 2.6, 1.085, .62, .07, .035); F(GOLD, 0, 3.75, 1.095, .3, .3, .02, PI / 4); b.add(P.cyl(.46, .5, 6.3, 12), C.stone, 1.05, 3.15, -1.25); b.add(P.cyl(.56, .47, .2, 12), C.dstone, 1.05, 6.35, -1.25); b.add(P.cone(.64, 1.15, 12), C.tile, 1.05, 7.0, -1.25); flag(b, tc, 1.05, 7.4, -1.25, 1.5);
    for (const [y, a] of [[4.4, .8], [5.7, .3], [5.7, 2.4], [5.7, -1.6]]) box(WINDOW, 1.05 + Math.sin(a) * .47, y, -1.25 + Math.cos(a) * .47, .1, .4, .06, 0, a, 0);
  },
  /** A timber lookout on four braced legs, with a ladder up. */
  outpost(b, k, { C, tc, flag }) {
    const { T, box, wall, ladder, shield } = k; for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.add(P.cyl(.055, .085, 4.2, 7), C.wood, sx * .32, 2.1, sz * .32, -sz * .05, 0, sx * .05); box(C.dstone, sx * .42, .04, sz * .42, .24, .16, .24); }
    for (const a of SIDES) { const S = wall(a); for (const [y, w, z] of [[1.2, .78, .37], [2.6, .66, .3]]) S(C.dwood, 0, y, z, w, .07, .06); for (const s of [-1, 1]) S(C.dwood, 0, 1.9, .335, .05, 1.52, .035, s * .43); S(C.wood, 0, 4.42, .5, 1.04, .5, .05); S(T, 0, 4.69, .5, 1.1, .06, .1); for (let i = 0; i < 3; i++) S(T, -.35 + i * .35, 4.05, .44, .07, .09, .26); if (a !== PI) shield(S, 0, 4.42, .53, .14); }
    box(C.dwood, 0, 4.15, 0, 1.06, .1, 1.06); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(T, sx * .45, 4.85, sz * .45, .07, 1.0, .07); ladder(wall(PI), 0, 0, .47, 4.1, .28);
    b.add(P.cone(.9, .75, 4), C.thatch, 0, 5.68, 0, 0, PI / 4, 0); b.add(P.cyl(.06, .05, .14, 7), IRON, .36, 4.98, .36); b.add(P.ball(.045, 6, 4), EMBER, .36, 5.02, .36); flag(b, tc, 0, 6.0, 0, .7);
  },
  /** A round stone well under a shingled roof, its bucket on the rope. */
  well(b, k, { C }) {
    const { T, box } = k; box(C.dstone, 0, .03, 0, 2, .06, 2); for (let i = 0; i < 7; i++) { const a = i * .9; box(C.stone, Math.cos(a) * .92, .07, Math.sin(a) * .92, .26, .1, .2, 0, a, 0); }
    b.add(P.cyl(.6, .68, .74, 16, true), C.stone, 0, .37, 0); b.add(new THREE.TorusGeometry(.58, .09, 6, 18), C.dstone, 0, .76, 0, PI / 2, 0, 0, 1, 1, .8); b.add(P.cyl(.52, .52, .02, 16), 0x23343d, 0, .5, 0); b.add(P.cyl(.53, .53, .3, 16, true), DARK, 0, .64, 0, 0, 0, 0, -1, 1, 1);
    for (const s of [-1, 1]) { box(T, s * .6, 1.4, 0, .1, 1.5, .1); box(T, s * .6, 2.02, 0, .07, .07, 1.0); for (const q of [-1, 1]) box(T, s * .6, 1.85, q * .2, .06, .42, .06, q * .85); } b.add(P.cyl(.05, .05, 1.3, 8), C.dwood, 0, 1.72, 0, 0, 0, PI / 2); b.add(P.cyl(.085, .085, .34, 8), ROPE, .06, 1.72, 0, 0, 0, PI / 2); box(IRON, .72, 1.62, 0, .03, .22, .03); box(IRON, .79, 1.52, 0, .14, .03, .03);
    box(ROPE, .06, 1.42, .08, .018, .56, .018); b.add(P.cyl(.11, .085, .17, 9), C.dwood, .06, 1.1, .08); b.add(P.cyl(.115, .11, .025, 9, true), IRON, .06, 1.15, .08); for (const s of [-1, 1]) box(C.tile, 0, 2.3, s * .32, 1.55, .06, .82, s * .62, 0, 0); box(T, 0, 2.55, 0, 1.62, .08, .1); b.add(P.cyl(.12, .095, .17, 9), C.dwood, .8, .16, .5); box(C.wood, -.78, .16, .1, .3, .24, .7);
  },
  /** A plank quay on piles: a boat house, a crane, nets hung to dry, mooring posts with rope. */
  dock(b, k, { C, tc, age, roof, flag, roofC }) {
    const { T, box, wall, door, win, rafters, frame, barrel, crate, ladder } = k, F = wall(0), y0 = .41; for (let i = 0; i < 12; i++) box(i % 3 ? C.wood : C.dwood, -1.375 + i * .25, .36, 0, .235, .09, 3.0 + (i * 7 % 3) * .05); for (const z of [-1.3, 0, 1.3]) box(C.dwood, 0, .27, z, 3.0, .12, .14);
    for (const x of [-1.42, -.47, .47, 1.42]) for (const z of [-1.42, 0, 1.42]) { b.add(P.cyl(.085, .1, 2.3, 8), C.dwood, x, -.72, z); if (Math.abs(x) > 1 && z) { b.add(P.cyl(.09, .09, .42, 8), C.dwood, x, .6, z); b.add(new THREE.TorusGeometry(.105, .024, 4, 10), ROPE, x, .62, z, PI / 2, 0, 0); b.add(new THREE.TorusGeometry(.105, .024, 4, 10), ROPE, x, .67, z, PI / 2, .1, 0); } }
    const X = -.72, Z = -.7, W = 1.36, H = 1.12; box(age >= 1 ? C.plaster : C.wood, X, y0 + H / 2, Z, W, H, W); for (const [S, o, d] of [[F, X, Z], [wall(PI), -X, -Z], [wall(PI / 2), -Z, X], [wall(-PI / 2), Z, -X]]) frame(S, W, y0, H, W / 2 + d, 2, false, o); roof(b, 1.66, .7, 1.7, roofC, X, y0 + H, Z); rafters(1.5, 1.7, y0 + H, 4, X, Z); door(F, X + .22, y0, Z + W / 2 + .03, .42, .84); win(F, X - .36, y0 + .66, Z + W / 2 + .03, .2, .26); win(wall(PI / 2), -Z, y0 + .66, X + W / 2 + .03, .26, .28, tc); win(wall(PI), -X, y0 + .66, -Z + W / 2 + .03, .26, .28);
    box(T, .95, y0 + .95, .95, .13, 1.9, .13); box(T, .62, y0 + 1.84, .95, 1.0, .1, .1); box(T, .72, y0 + 1.6, .95, .07, .62, .07, 0, 0, -.85); box(ROPE, .2, y0 + 1.4, .95, .02, .8, .02); crate(.2, y0 + .74, .95, .36, .24, .3, .5); b.add(P.cyl(.07, .07, .22, 8), ROPE, .95, y0 + .6, 1.05, 0, 0, PI / 2); // a crane swings a crate over
    for (const x of [.42, 1.3]) box(C.wood, x, y0 + .55, -1.28, .06, 1.1, .06); box(C.wood, .86, y0 + 1.06, -1.28, 1.0, .05, .05); for (let i = 0; i < 9; i++) box(ROPE, .48 + i * .095, y0 + .72 + Math.abs(i - 4) * .02, -1.27, .012, .64, .012, 0, 0, .28); for (let i = 0; i < 9; i++) box(ROPE, .48 + i * .095, y0 + .72 + Math.abs(i - 4) * .02, -1.265, .012, .64, .012, 0, 0, -.28); for (let i = 0; i < 4; i++) b.add(P.ball(.045, 6, 4), CLAY, .5 + i * .25, y0 + .42, -1.25); // a net with its floats
    barrel(1.24, y0, -.72, .72); barrel(1.0, y0, -.46, .72); barrel(1.27, y0, -.3, .66); crate(.44, y0, -.5, .44, .16, .32, .2, 0x9fb0b8, 9, .05); for (const [r, y] of [[.17, .03], [.15, .08], [.12, .13]]) b.add(new THREE.TorusGeometry(r, .03, 5, 12), ROPE, -1.05, y0 + y, .85, PI / 2, 0, 0); // casks, fish, a coil of rope
    for (const s of [-1, 1]) box(C.wood, .1 + s * .07, y0 + .05, 1.38, .05, .04, 1.1, 0, s * .06, 0); ladder(F, -.1, -.75, 1.56, 1.2, .3); flag(b, tc, -1.42, .4, 1.42, 2.2);
  },
};
const logs2 = (k, x, y, z) => k.logs(x, y, z, 2, 3, .62, .085, 0);

/**
 * One cell of wall. conn: which neighbours (1 E, 2 S, 4 W, 8 N) it joins, so lines and corners connect. A palisade of sharpened logs; after Stone Walls
 * a curtain with battlements; after Castle Walls a tall one whose battlements stand out on corbels. Gates have pillars and an arch (the photo door is hung
 * by props.js, `plain` draws a simple one); wall towers look out over it all. alongX: the gate's run.
 */
export function wallShape(b, kind, conn, look, tc, C, crenel, alongX, plain) {
  const k = kit(b, C, tc), { T, box, wall, slit, quoins } = k, stone = look.stone || look.castle, castle = look.castle, DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]], arms = DIR.filter((_, i) => conn & (1 << i)), gate = kind === 'gate';
  if (kind !== 'gate' && !arms.length) arms.push([1, 0], [-1, 0]);
  const run = (dx, dz) => (col, u, y, v, l, h, w) => box(col, dx * u - dz * v, y, dz * u + dx * v, dx ? l : w, h, dx ? w : l), straight = arms.length === 2 && arms[0][0] === -arms[1][0] && arms[0][1] === -arms[1][1]; // u along the wall, v across it
  const curtain = (S, u, l) => { // a stretch of stone wall: footing, string course, a walk between two rows of battlements
    const h = castle ? 2.6 : 1.72, w = castle ? .82 : .54; S(C.stone, u, h / 2, 0, l, h, w); S(C.dstone, u, .12, 0, l, .34, w + .16); S(C.dstone, u, .36, 0, l, .14, w + .07); S(C.dstone, u, h - .16, 0, l, .08, w + .06);
    const n = Math.max(1, Math.round(l / .5)), o = castle ? .06 : 0; for (const v of [-1, 1]) { if (castle) { for (let i = 0; i < n * 2; i++) S(C.dstone, u - l / 2 + (i + .5) * l / n / 2, h - .06, v * (w / 2 + .05), .1, .16, .14); S(C.stone, u, h + .07, v * (w / 2 - .02 + o), l, .14, .2); }
      for (let i = 0; i < n; i++) { const U = u - l / 2 + (i + .5) * l / n, y = h + (castle ? .14 : 0); S(C.stone, U, y + .17, v * (w / 2 - .075 + o), .27, .34, .16); S(C.dstone, U, y + .36, v * (w / 2 - .075 + o), .31, .05, .22); } }
  };
  if (kind === 'walltower') {
    for (const [dx, dz] of arms) if (stone) curtain(run(dx, dz), .38, .24); else for (const t of [.44]) b.add(P.cyl(.085, .1, 1.8, 7), C.wood, dx * t, .9, dz * t);
    if (castle) { b.add(P.cyl(.66, .76, .5, 14), C.dstone, 0, .25, 0); b.add(P.cyl(.58, .64, 3.6, 14), C.stone, 0, 2.2, 0); for (const y of [1.5, 2.75]) b.add(P.cyl(.645, .645, .08, 14), C.dstone, 0, y, 0); b.add(P.cyl(.76, .6, .24, 14), C.dstone, 0, 4.0, 0); b.add(P.cyl(.76, .76, .1, 14), C.stone, 0, 4.16, 0); for (let i = 0; i < 9; i++) { const a = i * PI / 4.5; box(C.stone, Math.sin(a) * .68, 4.36, Math.cos(a) * .68, .25, .32, .16, 0, a, 0); }
      for (let i = 0; i < 4; i++) { const S = wall(i * PI / 2 + PI / 4); slit(S, 0, 2.15, .6, .46); slit(wall(i * PI / 2), 0, 3.35, .59, .42); box(T, Math.sin(i * PI / 2 + PI / 4) * .5, 4.6, Math.cos(i * PI / 2 + PI / 4) * .5, .08, .9, .08, 0, PI / 4, 0); } b.add(P.cone(.86, 1.15, 14), C.tile, 0, 5.55, 0); }
    else if (stone) { box(C.stone, 0, 1.45, 0, .9, 2.9, .9); box(C.dstone, 0, .16, 0, 1.06, .4, 1.06); quoins(.9, .9, .36, 2.3); box(C.dstone, 0, 1.95, 0, .98, .08, .98); for (const a of SIDES) { const S = wall(a); slit(S, 0, 2.35, .46, .4); for (let i = 0; i < 4; i++) S(C.dstone, -.33 + i * .22, 2.78, .5, .1, .16, .14); } box(C.stone, 0, 2.92, 0, 1.12, .12, 1.12); crenel(b, 0, 3.12, 0, 1.0, 1.0); }
    else { for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(P.cyl(.065, .085, 3.0, 7), C.wood, sx * .38, 1.5, sz * .38); for (const a of SIDES) { const S = wall(a); for (const s of [-1, 1]) S(C.dwood, 0, 1.5, .385, .045, 1.35, .03, s * .5); S(C.wood, 0, 2.6, .46, .98, .44, .05); S(T, 0, 2.84, .46, 1.04, .06, .09); S(T, 0, 2.2, .42, .9, .08, .08); } box(C.dwood, 0, 2.32, 0, .98, .1, .98); b.add(P.cone(.8, .62, 4), C.thatch, 0, 3.32, 0, 0, PI / 4, 0); }
    const S = wall(0), y = castle ? 2.75 : stone ? 1.5 : 1.45, z = castle ? .66 : stone ? .52 : .5; S(tc, 0, y - (castle ? .05 : 0), z, .36, .62, .025); S(GOLD, 0, y - .33, z + .005, .36, .05, .03); return;
  }
  if (!gate) {
    if (stone) {
      if (straight) curtain(run(...arms[0]), 0, 1); else { for (const [dx, dz] of arms) curtain(run(dx, dz), castle ? .47 : .4, castle ? .1 : .22); const w = castle ? .96 : .66, h = castle ? 2.86 : 1.92; box(C.stone, 0, h / 2, 0, w, h, w); box(C.dstone, 0, .16, 0, w + .16, .42, w + .16); quoins(w, w, .4, h - .5); box(C.dstone, 0, h, 0, w + .1, .1, w + .1); crenel(b, 0, h + .18, 0, w, w); } // a pier at corners, ends and crossings
      return;
    }
    const log = (x, z, h, r = .085) => { b.add(P.cyl(r, r + .015, h, 7), C.wood, x, h / 2, z); b.add(P.cone(r + .008, .22, 7), CUT, x, h + .11, z); }; log(0, 0, 2.0, .095);
    for (const [dx, dz] of arms) { for (const t of [.17, .335, .5]) log(dx * t + dz * (t > .2 && t < .4 ? .025 : -.025), dz * t + dx * (t > .2 && t < .4 ? -.025 : .025), 1.72 + ((t * 37) % 1) * .3, t > .45 ? .06 : .085); for (const y of [.5, 1.32]) { box(C.dwood, dx * .25 + dz * .09, y, dz * .25 + dx * .09, dx ? .52 : .06, .09, dz ? .52 : .06); box(ROPE, dx * .33 + dz * .09, y, dz * .33 + dx * .09, dx ? .05 : .085, .13, dz ? .05 : .085); } }
    return;
  }
  // a gate: two pillars and what spans them
  const G = alongX ? run(1, 0) : run(0, 1), ph = castle ? 3.2 : stone ? 2.5 : 2.3, y = ph - .3;
  if (stone) {
    const w = castle ? .92 : .66; for (const u of [-.41, .41]) { G(C.stone, u, ph / 2, 0, .2, ph, w); G(C.dstone, u, .16, 0, .22, .42, w + .14); for (let i = 0; i < 7; i++) G(C.dstone, Math.sign(u) * (i & 1 ? .345 : .365), .5 + i * (y - .7) / 7, 0, i & 1 ? .13 : .09, (y - .7) / 7 - .03, w + .05); }
    for (const v of [-1, 1]) for (let i = 0; i < 5; i++) { const a = (i - 2) * .55, c = Math.sin(a) * .34, h = y - .34 + Math.cos(a) * .32; if (alongX) box(C.dstone, c, h, v * w / 2, .2, .18, .1, 0, 0, -a); else box(C.dstone, v * w / 2, h, c, .1, .18, .2, a, 0, 0); }
    G(C.stone, 0, ph - .1, 0, 1.0, .34, w); G(C.dstone, 0, ph + .1, 0, 1.0, .09, w + .1); for (const v of [-1, 1]) for (const u of [-.36, 0, .36]) { G(C.stone, u, ph + .3, v * (w / 2 - .06), .22, .34, .15); G(C.dstone, u, ph + .49, v * (w / 2 - .06), .26, .05, .2); }
    for (const v of [-1, 1]) { G(tc, 0, ph + .06, v * (w / 2 + .06), .34, .5, .025); G(GOLD, 0, ph - .19, v * (w / 2 + .062), .34, .045, .03); } if (castle) for (const u of [-.2, -.07, .07, .2]) G(IRON, u, y - .12, .16, .03, .5, .03);
  } else { for (const u of [-.4, .4]) { G(C.wood, u, ph / 2, 0, .2, ph, .26); G(T, u, ph + .03, 0, .26, .08, .32); for (const h of [.5, 1.5]) G(IRON, u, h, 0, .21, .06, .27); } G(T, 0, ph - .16, 0, 1.06, .2, .24); G(C.dwood, 0, ph + .12, 0, 1.12, .1, .5); for (const v of [-1, 1]) G(tc, 0, ph - .16, v * .13, .42, .16, .02); }
  if (plain) for (const u of [-.15, .15]) { G(C.dwood, u, y / 2 - .05, 0, .29, y - .1, .08); for (const h of [.4, 1.2]) G(IRON, u, h, .045, .3, .07, .03); }
}

/** Draws `kind` in detail; false = it has no shape here. t = models.js helpers { roof, flag, base, prism, crenel, C, roofC }. */
export function workShape(b, kind, look, tc, t) {
  const f = SHAPES[kind]; if (!f) return false; f(b, kit(b, t.C, tc), { ...t, tc, age: look.age || 0, look, L: CIV_LOOK[look.civ] }); return true;
}
