// The five peoples' own building style: roof, wall and timber colours, banners, and the buildings that are wholly their own
// (Roman villas, curved Chinese roofs, Norse longhouses, Mongol felt tents). models.js draws every built-in building in these colours;
// the bought models get them through paint(). No downloads and no extra draw calls: it is all part of the building's own shape.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { P, TEXMAT, bake } from './geo.js';

/** tile / thatch = roofs, plaster = walls, timber = beams; `roofK` = how steep the roofs are; `trim` = small painted details. */
export const CIV_LOOK = {
  franks: { tile: 0x5c6673, thatch: 0xb09450, plaster: 0xd8ccb0, timber: 0x5c3d22, trim: 0xd6a533, roofK: 1.1 },
  romans: { tile: 0x9c5a3e, thatch: 0xb8975a, plaster: 0xe4d8c0, timber: 0x7d5c3a, trim: 0xa8321f, roofK: .72 },
  chinese: { tile: 0x4a7060, thatch: 0x9d8d52, plaster: 0xe0d6c0, timber: 0x9e2d1e, trim: 0xd6a533, roofK: 1.05 },
  norse: { tile: 0x646a40, thatch: 0x74754a, plaster: 0x8d6a45, timber: 0x4c331f, trim: 0xb8965f, roofK: 1.35 },
  mongols: { tile: 0xb8955f, thatch: 0xc9ab70, plaster: 0xded2b6, timber: 0xa9551f, trim: 0x2f74ad, roofK: .85 },
};
const FELT = 0xded2ba, MARBLE = 0xd6cfbf;
export const WINDOW = 0x2a2018, LANTERN = 0xd23a22; // both glow after dark (geo.js)
const RED = 0xc8371f; // cloth: does not glow
for (const [k, L] of Object.entries(CIV_LOOK)) { TEXMAT.set(L.tile, 3); TEXMAT.set(L.thatch, 4); TEXMAT.set(L.plaster, k === 'norse' ? 5 : 2); TEXMAT.set(L.timber, 5); }
TEXMAT.set(CIV_LOOK.norse.trim, 5); // carved oak
TEXMAT.set(FELT, 2); TEXMAT.set(MARBLE, 2); TEXMAT.set(WINDOW, 6); TEXMAT.set(LANTERN, 7); TEXMAT.set(0xd8480e, 7); // (the smithy's hearth glows too)

// ---------------- bought models in the people's colours ----------------
// [material name, what of the look it takes, how much its dark photo has to be lifted so the colour comes out as chosen, brightness]
const PAINT = [[/^MI_roof_tiles/, 'tile', 45, 1], [/^MI__roof/, 'tile', 6, 1], [/^MI_wood_plank/, 'timber', 15, 1], [/^MI_wall_02/, 'plaster', 2.9, .6]];
const painted = new Map();
export function paint(mat, civ) {
  const L = CIV_LOOK[civ], rule = L && PAINT.find(r => r[0].test(mat.name)); if (!rule || !mat.map) return mat;
  const key = mat.uuid + civ; let m = painted.get(key); if (m) return m;
  m = mat.clone(); const uCol = { value: new THREE.Color(L[rule[1]]).multiplyScalar(rule[3]) }, uLift = { value: rule[2] };
  m.onBeforeCompile = sh => { // (the values are uniforms, so all these materials share one compiled shader)
    sh.uniforms.uCol = uCol; sh.uniforms.uLift = uLift;
    sh.fragmentShader = 'uniform vec3 uCol; uniform float uLift;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      diffuseColor.rgb = uCol * clamp(0.35 + dot(diffuseColor.rgb, vec3(0.6, 0.35, 0.05)) * uLift, 0.3, 2.0);`);
  };
  painted.set(key, m); return m;
}

// ---------------- shared pieces ----------------
const box = (b, col, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => b.add(P.box, col, x, y, z, rx, ry, rz, sx, sy, sz);
const LACQUER = 0x7d3a2b; TEXMAT.set(LACQUER, 5); // the boarded gable ends of Chinese roofs (bare plaster looked like a roof without tiles)
/** A roof that sweeps down in a curve and turns up at the four corners. Ridge along x, eaves at y = 0. */
function sweep(w, h, d, lift) {
  const nx = 8, nt = 5, W = w / 2, D = d / 2, L = Math.hypot(h, D), v = [], uv = [];
  const rise = t => h * (.42 * t + .58 * t * t), IN = .82, SKIRT = .5; // (how far in the gable wall stands; how far up the slope the skirt reaches)
  const pt = (s, i, j, drop) => { const u = i / nx * 2 - 1, t = j / nt, c = Math.abs(u) ** 4 * (1 - t) ** 2; return [u * W * (1 + .06 * c), rise(t) + lift * c - drop, s * D * (1 - t) * (1 + .06 * c)]; };
  const tri = (a, b, c, ua, ub, uc) => { v.push(...a, ...b, ...c); uv.push(...ua, ...ub, ...uc); };
  for (const s of [1, -1]) for (let i = 0; i < nx; i++) for (let j = 0; j < nt; j++) for (const drop of j ? [0] : [0, .07]) { // (the lowest row also gets an underside)
    const a = pt(s, i, j, drop), b = pt(s, i + 1, j, drop), c = pt(s, i + 1, j + 1, drop), e = pt(s, i, j + 1, drop), m = (k, l) => [k / nx * w, l / nt * L];
    if ((s > 0) === !drop) { tri(a, b, c, m(i, j), m(i + 1, j), m(i + 1, j + 1)); tri(a, c, e, m(i, j), m(i + 1, j + 1), m(i, j + 1)); }
    else { tri(b, a, c, m(i + 1, j), m(i, j), m(i + 1, j + 1)); tri(a, e, c, m(i, j), m(i, j + 1), m(i + 1, j + 1)); }
  }
  const make = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v.splice(0), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.splice(0), 2)); g.computeVertexNormals(); return g; };
  const slopes = make();
  for (const e of [1, -1]) for (let i = 0; i < nx; i++) for (let j = 0; j < 3; j++) for (const drop of j ? [0] : [0, .07]) { // a skirt of tiles across each end, joined to the slopes at the corners
    const at = (i, j) => { const u = i / nx * 2 - 1, k = j / 3, c = u ** 4, lo = [W * (1 + .06 * c), lift * c, D * (1 + .06 * c) * u], f = k * (.75 + .25 * k); return [e * (lo[0] + (IN * W - lo[0]) * k), lo[1] * (1 - k) ** 2 + rise(SKIRT) * f - drop, lo[2] + (D * (1 - SKIRT) * u - lo[2]) * k]; };
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), f = at(i, j + 1), m = (k, l) => [k / nx * d, l / 3 * .7];
    if ((e < 0) === !drop) { tri(a, b, c, m(i, j), m(i + 1, j), m(i + 1, j + 1)); tri(a, c, f, m(i, j), m(i + 1, j + 1), m(i, j + 1)); }
    else { tri(b, a, c, m(i + 1, j), m(i, j), m(i + 1, j + 1)); tri(a, f, c, m(i, j), m(i, j + 1), m(i + 1, j + 1)); }
  }
  const skirts = make();
  for (const e of [1, -1]) for (let j = 0; j < nt; j++) { // the gable walls, a little way in
    const X = e * W * IN, y0 = rise(j / nt), y1 = rise((j + 1) / nt), z0 = D * (1 - j / nt), z1 = D * (1 - (j + 1) / nt), q = [[X, y0, z0], [X, y0, -z0], [X, y1, -z1], [X, y1, z1]], o = [0, 0];
    if (e < 0) q.reverse(); tri(q[0], q[1], q[2], o, o, o); tri(q[0], q[2], q[3], o, o, o);
  }
  return [slopes, skirts, make(), [...Array(nt + 1).keys()].map(j => pt(1, nx, j, 0))]; // (last: the edge of a slope, for the boards along it)
}
// outlines cut from a board: a dragon's head with open jaws, and Odin's raven
const DRAGON = [[0, -.052], [.13, -.06], [.2, -.15], [.36, -.21], [.27, -.1], [.45, -.1], [.42, .01], [.29, .06], [.2, .19], [.15, .07], [0, .052]];
const RAVEN = [[.2, .015], [.13, .06], [.07, .035], [.05, .12], [-.03, .22], [-.05, .1], [-.13, .17], [-.12, .03], [-.24, -.02], [-.21, -.08], [-.08, -.06], [.05, -.05], [.12, -.01]];
const cut = (pts, thick) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: thick, bevelEnabled: false }).translate(0, 0, -thick / 2);
/** The people's touch on a gable roof (ridge along x, w wide, d deep, eaves at y). Returns true when it drew the whole roof itself. */
export function roofStyle(b, civ, w, h, d, col, x, y, z, gable) {
  const L = CIV_LOOK[civ]; if (!L || w < .9) return false;
  const k = Math.min(1.2, Math.max(.4, w / 3)), D = d / 2;
  if (civ === 'chinese') {
    const [slopes, skirts, ends, edge] = sweep(w * 1.06, h, d * 1.1, .3 * k); b.add(slopes, col, x, y, z); b.add(skirts, col, x, y, z); b.add(ends, LACQUER, x, y, z);
    for (const e of [-1, 1]) for (const s of [-1, 1]) for (let j = 0; j + 1 < edge.length; j++) { // red boards along the edges of the roof
      const p = edge[j], q = edge[j + 1], dy = q[1] - p[1], dz = q[2] - p[2]; box(b, L.timber, x + e * ((p[0] + q[0]) / 2 - .03), y + (p[1] + q[1]) / 2 - .05 * k, z + s * (p[2] + q[2]) / 2, .07 * k, .15 * k, Math.hypot(dy, dz) * 1.04, s * Math.atan2(dy, -dz));
    }
    for (const e of [-1, 1]) { const X = x + e * w * .53 * .82; box(b, L.trim, X + e * .03, y + h * .55, z, .05, .2 * k, .2 * k, Math.PI / 4); box(b, L.trim, x + e * w * .53, y + h - .2 * k, z, .06, .3 * k, .12 * k); } // a gilt lozenge on the gable, a pendant under the ridge
    box(b, L.trim, x, y + h + .03, z, w * .96, .1 * k, .12 * k); // gilded ridge, its ends turned up like fish tails
    for (const e of [-1, 1]) { box(b, L.trim, x + e * w * .47, y + h + .14 * k, z, .1 * k, .3 * k, .13 * k, 0, 0, -e * .5); b.add(P.ball(.09 * k, 6, 5), LANTERN, x + e * w * .36, y - .22 * k, z + D * .98, 0, 0, 0, 1, 1.25, 1); box(b, L.trim, x + e * w * .36, y - .08 * k, z + D * .98, .05 * k, .05 * k, .05 * k); }
    return true;
  }
  if (civ === 'norse') { // gable boards that cross above the ridge and end in dragon heads
    const a = Math.atan2(h, D), len = Math.hypot(h, D) + .4 * k;
    for (const e of [-1, 1]) for (const s of [-1, 1]) {
      const at = l => [x + e * (w / 2 + .03), y + Math.sin(a) * l + .05, z + s * (D - Math.cos(a) * l)];
      box(b, L.trim, ...at(len / 2), .055, .105 * k, len, s * a); b.add(cut(DRAGON, .06), L.trim, ...at(len - .02 * k), 0, s * Math.PI / 2, a, k, k, 1);
    }
    for (const e of [-1, 1]) b.add(P.cyl(.09 * k, .09 * k, .09, 10), L.timber, x + e * (w / 2 + .03), y + h + .08 * k, z, 0, 0, Math.PI / 2);
  } else if (civ === 'romans') { // painted end tiles along the eaves, a shell on each end of the ridge
    box(b, MARBLE, x, y - .015, z + D - .01, w, .05, .05); const n = Math.max(3, Math.round(w / .27)); for (let i = 0; i < n; i++) box(b, i % 3 === 1 ? L.trim : MARBLE, x - w / 2 + (i + .5) * w / n, y + .05, z + D - .01, .15, .12, .035);
    for (const e of [-1, 1]) b.add(P.cyl(.15 * k, .15 * k, .05, 10), MARBLE, x + e * w / 2, y + h + .1 * k, z, 0, 0, Math.PI / 2);
  } else if (civ === 'mongols') { // little flags strung along the eaves
    const n = Math.round(w / .3); for (let i = 0; i < n; i++) b.add(P.cone(.07, .2, 3), [L.trim, MARBLE, L.timber][i % 3], x - w / 2 + (i + .5) * w / n, y - .1, z + D + .02, Math.PI, 0, 0, 1, 1, .15);
  } else for (const e of [-1, 1]) { b.add(P.cyl(.02, .035, .42 * k, 5), 0x39465c, x + e * w / 2, y + h + .2 * k, z); b.add(P.ball(.055 * k, 6, 4), L.trim, x + e * w / 2, y + h + .43 * k, z); } // Franks: gilt spikes on the ridge
  return false;
}
/** The banner in the shape each people flies it (tc = the side's colour). */
export function banner(b, civ, tc, x, y, z, h) {
  const pole = (top = .03) => b.add(P.cyl(.04, .05, h, 5), 0x6b4a2c, x, y + h / 2, z).add(P.ball(.07, 6, 4), 0xd6a533, x, y + h + top, z);
  if (civ === 'romans') { // vexillum: a square cloth hung from a crossbar, gold fringe, an eagle on top
    b.add(P.cyl(.035, .045, h, 5), 0x6b4a2c, x, y + h / 2, z); box(b, 0xd6a533, x, y + h - .12, z, .78, .05, .05); box(b, tc, x, y + h - .45, z + .02, .66, .62, .02); box(b, 0xd6a533, x, y + h - .78, z + .02, .66, .06, .025);
    box(b, 0xd6a533, x, y + h + .1, z, .1, .2, .08); for (const s of [-1, 1]) box(b, 0xd6a533, x + s * .15, y + h + .16, z, .24, .07, .04, 0, 0, s * .5);
  } else if (civ === 'chinese') { // a tall narrow standard with a bright border
    pole(); box(b, 0xd6a533, x + .24, y + h - .06, z, .46, .04, .04); box(b, tc, x + .24, y + h - .72, z, .36, 1.26, .02); box(b, RED, x + .44, y + h - .72, z, .05, 1.26, .022); box(b, 0xf0e6c8, x + .23, y + h - .5, z, .17, .17, .03, 0, 0, .785);
  } else if (civ === 'norse') { // the raven banner: a triangle
    pole(); const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, -.72), new THREE.Vector2(.35, -.56), new THREE.Vector2(.92, 0)]);
    b.add(new THREE.ExtrudeGeometry(s, { depth: .02, bevelEnabled: false }), tc, x + .04, y + h - .04, z - .01); b.add(cut(RAVEN, .034), 0x17130f, x + .33, y + h - .3, z);
  } else if (civ === 'mongols') { // tug: a ring of dark horsehair under a gilt point, a swallow-tailed flag below
    pole(.1); b.add(P.cyl(.13, .13, .05, 10), 0xd6a533, x, y + h - .02, z); b.add(P.cone(.17, .5, 9, 1, true), 0x1d1712, x, y + h - .27, z); for (const s of [0, 1]) box(b, tc, x + .36, y + h - .72 - s * .24, z, .66 - s * .12, .2, .02, 0, 0, s ? -.12 : .06);
  } else { pole(); box(b, tc, x + .4, y + h - .3, z, .75, .5, .02); box(b, 0xe8c04a, x + .4, y + h - .3, z, .06, .34, .03); box(b, 0xe8c04a, x + .4, y + h - .26, z, .26, .06, .03); }
}
/** A felt tent (ger): round wall, low roof, smoke ring, rope bands, a painted door on the +z side. */
function ger(b, L, r, wall, top, x, y, z, tc) {
  b.add(P.cyl(r, r * 1.02, wall, 22), FELT, x, y + wall / 2, z);
  b.add(P.lathe([[r * 1.07, -.05], [r * 1.06, .03], [r * .6, top * .6], [r * .19, top * .96], [r * .19, top * 1.04], [.001, top * 1.04]], 22), FELT, x, y + wall, z);
  b.add(P.cyl(r * .2, r * .2, .07, 12, true), L.timber, x, y + wall + top * 1.02, z);
  for (const f of [.3, .68]) b.add(P.cyl(r + .012, r + .022, .045, 22, true), 0x8a6a44, x, y + wall * f, z);
  b.add(P.cyl(r * 1.035, r * 1.03, .15 * r, 22, true), tc, x, y + wall - .07 * r, z); // the side's colour round the top of the wall
  for (let i = 0; i < 8; i++) for (const [r0, y0, r1, y1] of [[1.05, .04, .6, top * .6], [.6, top * .6, .22, top * .945]]) { // bands of blue felt down the roof
    const dr = (r0 - r1) * r, dy = y1 - y0; b.addBaked(bake(P.box, L.trim, 0, (y0 + y1) / 2 + .012, (r0 + r1) / 2 * r, Math.atan2(dy, dr), 0, 0, .075 * r, .02, Math.hypot(dr, dy)).rotateY(i / 8 * 6.283 + .39).translate(x, y + wall, z));
  }
  const dw = Math.min(.72, r * .62), dh = Math.min(wall * .92, 1.05); box(b, L.timber, x, y + dh / 2, z + r * .985, dw, dh, .09); box(b, L.trim, x, y + dh * .5, z + r * .985 + .04, dw * .7, dh * .78, .03); box(b, 0xd6a533, x, y + dh * .5, z + r * .985 + .055, .035, dh * .78, .02);
}
const lamp = (b, x, y, z) => { box(b, 0x3a3230, x, y + .15, z, .13, .04, .13); box(b, LANTERN, x, y, z, .1, .24, .1); };

/** Chimney tops and smoke holes, at the size the shapes are drawn below (props.js chimneyOf). */
export const CHIMNEY = { house: { franks: [.35, 2.62, -.45], norse: [-.35, 2.42, 0], mongols: [0, 1.46, 0] }, hall: { franks: [.38, 4.12, -.19], norse: [1.2, 4.92, 0], mongols: [0, 3.1, -.35] }, smith: { any: [.8, 3.75, -.8] } };

// ---------------- buildings that are wholly a people's own ----------------
/** Kinds each people has in its own shape below, or as the shared built-in shape, even though there is a model for them. */
const OWN = { romans: ['house', 'hall'], chinese: ['house', 'hall', 'temple'], norse: ['house', 'hall', 'temple'], mongols: ['house', 'hall', 'temple'], franks: ['temple'] };
/** Models that are not used at all: their files lost textures or look alike, and the built-in shapes tell you at a glance what the building is for. */
export const SKIP = new Set(['rune0', 'rune1', 'rune2', 'mill', 'market', 'range', 'stable', 'workshop', 'smith', 'store', 'barracks', 'lumber', 'mining', 'outpost', 'dock', 'tower', 'castle']);
export const ownShape = (kind, civ) => SKIP.has(kind) || !!OWN[civ]?.includes(kind);

/** The Fortified Hall's four corner towers at (+-X, +-Z), h high, with the two banners flying from those at the front. */
export function towers(b, C, X, Z, h, banner) {
  for (const [x, z] of [[-X, -Z], [X, -Z], [-X, Z], [X, Z]]) { b.add(P.cyl(.4, .46, h, 10), C.stone, x, h / 2, z); b.add(P.cyl(.47, .47, .16, 10), C.dstone, x, h, z); b.add(P.cone(.54, .8, 10), C.tile, x, h + .48, z); if (z > 0) banner(x, h + .7, z); }
}
/** Draws `kind` in the people's own shape; false = there is none. t = models.js helpers { roof, flag, base, walls, C }. */
export function peopleShape(b, kind, civ, look, tc, t) {
  const L = CIV_LOOK[civ], age = look.age || 0, { roof, flag, base, C } = t; if (!L || !['house', 'hall', 'temple'].includes(kind)) return false;
  const door = (x, y, z, w, h, col = C.dwood) => { box(b, L.timber, x, y + h / 2, z, w + .14, h + .08, .06); box(b, col, x, y + h / 2, z + .03, w, h, .05); };
  const win = (x, y, z, w = .26, h = .34) => { box(b, L.timber, x, y, z, w + .1, h + .1, .05); box(b, WINDOW, x, y, z + .02, w, h, .05); box(b, L.timber, x, y, z + .045, .03, h, .02); box(b, L.timber, x, y, z + .045, w, .03, .02); };
  const side = (x, y, z, w = .26, h = .34) => { const s = Math.sign(x); box(b, L.timber, x, y, z, .05, h + .1, w + .1); box(b, WINDOW, x + s * .02, y, z, .05, h, w); box(b, L.timber, x + s * .045, y, z, .02, h, .03); };
  const col = (x, y, z, h, r = .1, c = MARBLE) => { b.add(P.cyl(r * .86, r, h, 10), c, x, y + h / 2, z); box(b, c, x, y + .04, z, r * 2.6, .08, r * 2.6); box(b, c, x, y + h - .04, z, r * 2.6, .09, r * 2.6); };
  const steps = w => { for (const [top, z] of [[.6, 2.07], [.5, 2.2], [.27, 2.5], [.14, 2.62]]) box(b, MARBLE, 0, top - .3, z, w, .6, .15); }; // up from the ground, and up to the raised floor
  /** A hall's two banners: on poles before it (at xl and xr), or, once it is a Fortified Hall, on its towers. */
  const banners = (xl, xr, y, z, tall, X, Z, h) => { if (look.fort) towers(b, C, X, Z, h, (x, y1, z1) => flag(b, tc, x, y1, z1, 1.5)); else for (const x of [xl, xr]) flag(b, tc, x, y, z, tall); };
  if (civ === 'romans') {
    if (kind === 'house') { // villa: white walls on a red foot, low tiled roofs, a little porch
      base(1.95, .22); box(b, C.plaster, 0, .82, -.12, 1.64, 1.3, 1.36); box(b, L.trim, 0, .3, -.12, 1.67, .34, 1.39); roof(b, 1.86, .62, 1.72, C.tile, 0, 1.47, -.12);
      if (age >= 2) { box(b, C.plaster, -.34, 1.85, -.2, .8, .6, .9); roof(b, 1.0, .42, 1.16, C.tile, -.34, 2.15, -.2); win(-.34, 1.9, .26, .2, .22); }
      door(.3, .12, .57, .36, .92); for (const x of [.02, .58]) col(x, .1, .84, .98, .06); roof(b, .92, .3, .62, C.tile, .3, 1.1, .74); win(-.42, .86, .57); side(.83, .9, -.15); side(-.83, .9, -.15); box(b, tc, -.42, .5, .59, .34, .2, .02);
      return true;
    }
    if (kind !== 'hall') return false;
    base(4.85, .4); box(b, C.stone, 0, .55, 0, 4.4, .3, 4.0); steps(2.6); // the forum hall: steps, a columned front, gilt eagle
    box(b, C.plaster, 0, 1.7, -.5, 3.9, 2.0, 2.6); box(b, L.trim, 0, .95, -.5, 3.94, .5, 2.64); roof(b, 4.4, 1.3, 3.1, C.tile, 0, 2.7, -.5);
    for (const x of [-1.05, -.35, .35, 1.05]) col(x, .7, 1.75, 2.0, .15); box(b, MARBLE, 0, 2.78, 1.4, 2.7, .22, 1.0); b.add(t.prism(1.5, .72, 3.0), C.tile, 0, 2.88, 1.35, 0, Math.PI / 2, 0); b.add(t.prism(1.53, .6, 2.5), C.plaster, 0, 2.89, 1.35, 0, Math.PI / 2, 0); b.add(P.ball(.16, 8, 6), 0xd6a533, 0, 3.12, 2.12, 0, 0, 0, 1, 1, .4);
    door(0, .7, .83, .8, 1.5); for (const x of [-.7, .7]) box(b, tc, x, 1.7, .84, .42, 1.3, .03); for (const x of [-1.55, 1.55]) win(x, 1.85, .82, .3, .5); for (const z of [-1.2, 0]) for (const s of [-1, 1]) side(s * 1.96, 1.9, z, .3, .5);
    if (age >= 2) { box(b, C.plaster, 0, 3.75, -.75, 1.5, 1.6, 1.3); roof(b, 1.8, .62, 1.62, C.tile, 0, 4.55, -.75); for (const x of [-.4, 0, .4]) win(x, 4.05, -.09, .2, .4); }
    banners(-2.1, 2.1, .3, 2.2, 3.0, 2.15, 1.95, 3.0); return true;
  }
  if (civ === 'chinese') {
    const posts = (X, Z, y, h, n, r = .06) => { for (let i = 0; i < n; i++) for (const z of [Z, -Z]) b.add(P.cyl(r, r, h, 8), L.timber, -X + i * 2 * X / (n - 1), y + h / 2, z); };
    if (kind === 'house') {
      base(1.95, .26); box(b, C.plaster, 0, .78, 0, 1.5, 1.1, 1.16); posts(.8, .66, .2, 1.12, 4); box(b, L.timber, 0, 1.3, 0, 1.72, .1, 1.42); roof(b, 1.95, .85, 1.85, C.tile, 0, 1.36, 0);
      if (age >= 2) { box(b, C.plaster, 0, 2.05, 0, .95, .55, .66); box(b, L.timber, 0, 2.33, 0, 1.05, .07, .76); roof(b, 1.3, .6, 1.12, C.tile, 0, 2.36, 0); for (const x of [-.25, .25]) win(x, 2.06, .34, .2, .26); }
      door(0, .2, .59, .42, .92); win(-.5, .85, .59, .24, .4); win(.5, .85, .59, .24, .4); side(.76, .85, 0, .4, .4); side(-.76, .85, 0, .4, .4); box(b, tc, -.24, .72, .68, .1, .62, .02); box(b, tc, .24, .72, .68, .1, .62, .02);
      return true;
    }
    if (kind === 'temple') { // a pagoda
      base(2.9, .4, C.dstone); const n = age >= 2 ? 4 : 3; let y = .3;
      for (let i = 0; i < n; i++) { const s = 1.75 - i * .3, h = i ? .62 : 1.0; box(b, C.plaster, 0, y + h / 2, 0, s, h, s); for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(P.cyl(.055, .055, h, 7), L.timber, x * s / 2, y + h / 2, z * s / 2); box(b, L.timber, 0, y + h, 0, s + .16, .08, s + .16); if (i) for (const x of [-.22, .22]) win(x * s, y + h * .5, s / 2, .16, .26); y += h; b.add(sweep4(s + .95, .5, .26), C.tile, 0, y, 0); y += .3; }
      b.add(P.cyl(.02, .09, .9, 7), 0xd6a533, 0, y + .55, 0); for (let i = 0; i < 3; i++) b.add(P.cyl(.13 - i * .03, .13 - i * .03, .05, 9), 0xd6a533, 0, y + .42 + i * .16, 0);
      door(0, .3, .88, .5, .82); lamp(b, -.62, 1.05, 1.08); lamp(b, .62, 1.05, 1.08); flag(b, tc, -1.5, 0, 1.55, 2.8); return true; // (the banners stand clear of the roof corners)
    }
    base(4.85, .4); box(b, C.stone, 0, .55, 0, 4.5, .3, 4.0); steps(1.7); // the governor's hall: red columns under two sweeping roofs
    box(b, C.plaster, 0, 1.55, -.1, 3.5, 1.7, 2.3); posts(1.95, 1.5, .7, 1.75, 6, .1); box(b, L.timber, 0, 2.45, 0, 4.2, .16, 3.3); roof(b, 4.6, 1.35, 4.1, C.tile, 0, 2.5, 0);
    const y2 = 3.35; box(b, C.plaster, 0, y2 + .45, 0, 2.5, .95, 1.5); box(b, L.timber, 0, y2 + .95, 0, 2.75, .12, 1.75); roof(b, 3.3, 1.2, 2.6, C.tile, 0, y2 + .98, 0); for (const x of [-.8, 0, .8]) win(x, y2 + .5, .76, .34, .42);
    if (age >= 2) for (const s of [-1, 1]) { b.add(P.ball(.2, 8, 6), 0xd6a533, s * 1.15, .95, 2.05); box(b, C.stone, s * 1.15, .7, 2.05, .4, .3, .4); } // gilt guardians by the steps
    door(0, .7, 1.06, .8, 1.35); for (const x of [-1.2, 1.2]) win(x, 1.6, 1.06, .5, .6); for (const s of [-1, 1]) { side(s * 1.76, 1.6, -.1, .6, .6); box(b, tc, s * .72, 1.55, 1.62, .3, 1.2, .02); lamp(b, s * 1.95, 1.95, 1.68); }
    banners(-2.3, 2.0, 0, 2.5, 3.6, 2.15, 1.95, 3.0); return true;
  }
  if (civ === 'norse') {
    const shields = (n, X, y, z, r) => { for (let i = 0; i < n; i++) { const x = -X + i * 2 * X / (n - 1); b.add(P.cyl(r, r, .04, 12), i % 2 ? L.trim : tc, x, y, z, Math.PI / 2, 0, 0); b.add(P.ball(r * .28, 6, 4), 0xb8bcc2, x, y, z + .03); } };
    if (kind === 'house') { // longhouse: turf roof almost down to the ground
      base(1.95, .2); box(b, C.plaster, 0, .55, 0, 1.6, .9, 1.2); roof(b, 1.9, 1.02, 1.95, C.thatch, 0, .78, 0); box(b, C.plaster, 0, .62, .72, .62, 1.02, .5); b.add(t.prism(.86, .42, .8), C.thatch, 0, 1.13, .72, 0, Math.PI / 2, 0); b.add(t.prism(.88, .34, .64), C.plaster, 0, 1.13, .72, 0, Math.PI / 2, 0);
      door(0, .12, .96, .38, .88); shields(2, .62, .62, .64, .15); for (const s of [-1, 1]) side(s * .8, 1.3, 0, .24, .24); box(b, C.stone, -.35, 2.2, 0, .24, .4, .24); return true;
    }
    if (kind === 'temple') { // stave church: steep roofs stacked on one another
      base(2.9, .35, C.dstone); box(b, C.plaster, 0, .95, 0, 2.2, 1.3, 1.7); roof(b, 2.6, 1.0, 2.6, C.tile, 0, 1.5, 0); box(b, C.plaster, 0, 2.3, 0, 1.3, .9, .9); roof(b, 1.65, .8, 1.5, C.tile, 0, 2.7, 0); box(b, C.plaster, 0, 3.75, 0, .5, .6, .5); b.add(P.cone(.5, 1.1, 4), C.tile, 0, 4.55, 0, 0, Math.PI / 4, 0);
      door(0, .3, .87, .5, .98); win(-.7, 1.0, .86, .2, .4); win(.7, 1.0, .86, .2, .4); for (const x of [-.35, .35]) win(x, 2.35, .46, .16, .3); for (const s of [-1, 1]) b.add(P.cyl(.07, .1, 1.5, 6), L.trim, s * .5, .95, 1.1); flag(b, tc, -1.3, .35, 1.3, 2.2); return true;
    }
    base(4.85, .35); box(b, C.dstone, 0, .5, 0, 4.4, .4, 3.0); box(b, C.plaster, 0, 1.25, 0, 4.2, 1.4, 2.7); for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) box(b, L.timber, i * .52, 1.25, s * 1.37, .1, 1.4, .07); // the jarl's mead hall
    roof(b, 4.8, 2.05, 4.0, C.thatch, 0, 1.75, 0); box(b, C.plaster, 0, 1.35, 1.75, 1.3, 1.7, .9); b.add(t.prism(1.9, 1.15, 1.75), C.thatch, 0, 2.15, 1.8, 0, Math.PI / 2, 0); b.add(t.prism(1.92, .98, 1.5), C.plaster, 0, 2.15, 1.8, 0, Math.PI / 2, 0);
    door(0, .4, 2.21, .74, 1.4); for (const s of [-1, 1]) { b.add(P.cyl(.1, .13, 2.5, 6), L.trim, s * .78, 1.35, 2.35); b.add(P.cone(.13, .5, 4), L.trim, s * .78, 2.75, 2.42, .5, 0, 0); win(s * .78 * 2.2, 1.45, 1.38, .3, .3); } shields(8, 1.95, 1.0, 1.44, .2);
    if (age >= 2) { box(b, C.plaster, -1.3, 4.4, 0, .9, 1.2, .9); roof(b, 1.35, .8, 1.35, C.tile, -1.3, 4.9, 0); win(-1.3, 4.5, .46, .24, .34); } box(b, C.stone, 1.2, 4.55, 0, .5, .7, .5);
    banners(-2.15, 2.15, .3, 2.15, 3.0, 2.2, 1.8, 3.0); return true;
  }
  if (civ === 'mongols') {
    if (kind === 'house') { ger(b, L, .88, .78, .62, 0, .02, 0, tc); box(b, 0x8a6a44, .95, .12, .55, .3, .24, .3); b.add(P.cyl(.02, .02, .9, 5), L.timber, -.95, .45, .5); b.add(P.cone(.09, .3, 7, 1, true), 0x1d1712, -.95, .85, .5); return true; }
    if (kind === 'temple') { // a white shrine tent with a gilt crown, prayer flags round it
      b.add(P.cyl(1.42, 1.5, .4, 20), C.stone, 0, .1, 0); ger(b, L, 1.05, 1.05, .85, 0, .3, 0, tc); b.add(P.cyl(.24, .3, .4, 10), FELT, 0, 2.4, 0); b.add(P.ball(.26, 10, 7), 0xd6a533, 0, 2.72, 0); b.add(P.cone(.09, .55, 8), 0xd6a533, 0, 3.15, 0);
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .785, X = Math.sin(a) * 1.75, Z = Math.cos(a) * 1.75; b.add(P.cyl(.03, .04, 2.0, 5), L.timber, X, 1.0, Z); for (let k = 1; k < 7; k++) { const q = k / 7; box(b, [L.trim, MARBLE, RED][k % 3], X * (1 - q), 1.95 + q * .75 - Math.sin(q * 3.14) * .22, Z * (1 - q), .14, .16, .02, 0, a, 0); }
        const at = q => [1.75 * (1 - q), 2.03 + q * .75 - Math.sin(q * 3.14) * .22]; for (let k = 0; k < 7; k++) { const [r0, y0] = at(k / 7), [r1, y1] = at((k + 1) / 7); b.addBaked(bake(P.box, L.timber, 0, (y0 + y1) / 2, (r0 + r1) / 2, Math.atan2(y1 - y0, r0 - r1), 0, 0, .016, .016, Math.hypot(r0 - r1, y1 - y0) + .01).rotateY(a)); } } // the cord they hang on
      flag(b, tc, -1.3, .35, 1.3, 2.2); return true;
    }
    box(b, C.wood, 0, .12, 0, 4.8, .5, 4.6); for (let i = 0; i < 9; i++) box(b, i % 2 ? C.dwood : C.wood, -2.13 + i * .533, .39, 0, .5, .04, 4.6); box(b, C.wood, 0, .15, 2.45, 1.4, .24, .4); // the khan's great tent on a timber deck, two smaller tents beside it
    ger(b, L, 1.62, 1.45, 1.25, 0, .4, -.35, tc); b.add(P.cyl(.4, .46, .34, 12), FELT, 0, 3.2, -.35); b.add(P.ball(.2, 8, 6), 0xd6a533, 0, 3.5, -.35); b.add(P.cone(.07, .5, 6), 0xd6a533, 0, 3.85, -.35);
    for (const s of [-1, 1]) { ger(b, L, .62, .72, .5, s * 1.72, .4, 1.35, tc); b.add(P.cyl(.05, .06, 1.7, 6), L.timber, s * .55, 1.2, 1.62); } box(b, tc, 0, 2.05, 1.42, 1.3, .05, .7, .16); // an awning over the door
    if (age >= 2) { ger(b, L, .7, .8, .55, 1.55, .4, -1.6, tc); ger(b, L, .7, .8, .55, -1.55, .4, -1.6, tc); }
    banners(-2.2, 2.2, .3, 2.25, 3.4, 2.25, 2.1, 2.6); return true;
  }
  return false;
}
/** A square roof with four curved, corner-lifted sides (pagodas). */
function sweep4(s, h, lift) {
  const n = 6, m = 3, W = s / 2, v = [], uv = [], T = [];
  const pt = (i, j) => { const u = i / n * 2 - 1, t = j / m, k = 1 - t * .72, c = Math.abs(u) ** 4 * (1 - t) ** 2; return [u * W * k * (1 + .06 * c), h * (.4 * t + .6 * t * t) + lift * c, W * k * (1 + .06 * c)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]; T.push(...q); if (!j) T.push(...[...q].reverse().map(p => [...p, .06])); }
  for (let r = 0; r < 4; r++) { const c = Math.cos(r * Math.PI / 2), z = Math.sin(r * Math.PI / 2); for (const [i, j, d = 0] of T) { const p = pt(i, j); v.push(p[0] * c + p[2] * z, p[1] - d, -p[0] * z + p[2] * c); uv.push(i / n * s, j / m * W); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}

// ---------------- runestones (scenery) ----------------
const MENHIR = 0x827f78, RUNE = 0x9c3a26, MOSS = 0x5d6f2e; TEXMAT.set(MENHIR, 2); // (the plaster photo's soft mottling reads as one weathered rock; the masonry photo made it a piece of wall)
/** An old runestone: a standing slab with a band of red-painted runes, moss at its foot and on its shoulders. v 0..2: broad, tall and leaning, with a corner broken off. */
export function runestone(v) {
  const [w, h, lean, cut] = [[1.15, 2.3, .05, 0], [.82, 2.6, -.1, 0], [1.35, 1.95, .03, .5]][v], d = .4, out = [];
  const top = x => h - h * .16 * (2 * x / w) ** 2 - cut * Math.max(0, x / w + .1), g = new THREE.BoxGeometry(w, 1, d, 12, 24, 5), p = g.attributes.position;
  const rough = (x, y, z) => Math.sin(x * 7.3 + y * 4.1 + v * 2) * Math.sin(y * 6.2 - z * 9 + x * 3) * .5 + Math.sin(x * 17 - y * 13 + z * 21) * Math.sin(y * 19 + x * 8 + v) * .3 + Math.sin(x * 41 + y * 37 + z * 29) * .2; // big dents, small dents, grit
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + .5, a = p.getX(i) / (w / 2), b = p.getZ(i) / (d / 2), round = Math.max(0, Math.abs(a) - .75) * Math.max(0, Math.abs(b) - .3) * .55; // (rounded corners)
    let x = p.getX(i) * (1.06 - .2 * t) * (1 - round * .5), z = p.getZ(i) * (1 - round * 1.6); const y = -.4 + t * (top(x) + .4), n = rough(x, y, z), face = b > .8 && Math.abs(a) < .85; // (the front stays flat for the carving)
    if (Math.abs(a) > .9) x += Math.sign(a) * n * .055; z += face ? 0 : b < 0 ? n * .07 - (1 - a * a) * .06 : n * .04; p.setXYZ(i, x, y + (t > .85 ? n * .06 - Math.abs(b) * .07 : 0), z);
  }
  g.computeVertexNormals(); const slab = bake(g, MENHIR), q = slab.attributes.position, c = slab.attributes.color, moss = new THREE.Color(MOSS), pale = new THREE.Color(0xb9b392), rust = new THREE.Color(0xa8763a), col = new THREE.Color(); out.push(slab);
  for (let i = 0; i < q.count; i++) { // weather stains, spots of lichen, and green creeping up from the grass and over the top
    const x = q.getX(i), y = q.getY(i), z = q.getZ(i), n = Math.sin(x * 9 + y * 5 + v) * Math.sin(y * 7 - x * 4) * .5 + .5, s = Math.sin(x * 23 + y * 11 + z * 9) * Math.sin(y * 29 - x * 13 + v * 3), green = Math.max(0, .75 - y * .95, (y - top(x) + .34) * 2.6, z < -.1 ? .25 : 0) * (.3 + n * .8);
    col.fromBufferAttribute(c, i).multiplyScalar(.66 + n * .4 + rough(x, y, z) * .22); if (s > .72) col.lerp(s > .9 ? rust : pale, .55); col.lerp(moss, Math.min(.92, green)); c.setXYZ(i, col.r, col.g, col.b);
  }
  const line = (x0, y0, x1, y1, wd = .028) => { const mx = (x0 + x1) / 2, my = (y0 + y1) / 2; if (Math.max(y0, y1) > top(mx) - .1) return; out.push(bake(new THREE.PlaneGeometry(1, 1), RUNE, mx, my, d / 2 + .012, 0, 0, Math.atan2(y1 - y0, x1 - x0), Math.hypot(x1 - x0, y1 - y0) + wd * .5, wd)); };
  // the band runs up one side, over the top and down the other
  const a = w * .33, y0 = .4, ys = h * .6, up = ys - y0, L = 2 * up + Math.PI * a, at = (s, o) => s < up ? [-a - o, y0 + s] : s < L - up ? [-Math.cos((s - up) / a) * (a + o), ys + Math.sin((s - up) / a) * (a + o)] : [a + o, y0 + L - s];
  for (const o of [-.075, .075]) for (let i = 0, n = 22; i < n; i++) line(...at(L * i / n, o), ...at(L * (i + 1) / n, o));
  for (let s = .09, i = v * 3; s < L - .06; s += .125, i++) { line(...at(s, -.055), ...at(s, .055), .024); const k = i * 7 % 5; if (k & 1) line(...at(s, .05), ...at(s + .05, .01), .02); if (k > 1) line(...at(s, .005), ...at(s + (k > 3 ? -.05 : .05), -.035), .02); }
  const cy = h * .47, r = a * .5; for (let i = 0; i < 12; i++) { const q = i * Math.PI / 6, e = q + Math.PI / 6; line(Math.cos(q) * r, cy + Math.sin(q) * r, Math.cos(e) * r, cy + Math.sin(e) * r); } line(-r * 1.5, cy, r * 1.5, cy); line(0, cy - r * 1.9, 0, cy + r * 1.5); // a wheel cross in the middle
  for (let i = 0; i < 7; i++) { const q = i * .9 + v, x = Math.cos(q) * w * .55, z = Math.sin(q) * d * .85; out.push(bake(i % 3 ? P.ball(.2, 10, 7) : P.ball(.17, 6, 4), i % 3 ? MOSS : MENHIR, x, i % 3 ? -.03 : .02, z, 0, q, 0, 1 + (i % 2) * .5, i % 3 ? .42 : .6, .8)); }
  const all = mergeGeometries(out); out.forEach(o => o.dispose()); return all.rotateZ(lean).rotateX(-.05);
}
