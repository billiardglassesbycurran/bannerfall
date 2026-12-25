// The machines: catapult, bombard, war wagon and (God mode) battle car. Beams and boards with real wood grain, spoked wheels
// that turn as the machine rolls, team pennants. Their crews are in anim.js (CREWS). Everything faces +Z; metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, P } from './geo.js';

const WOOD = 0xd8c8b0, DARK = 0x9a8a74, IRON = 0x5f6268, BLACK = 0x3a3836, ROPE = 0xc4b48e, LEATHER = 0x3c2612, STONE = 0x7a766e, PI = Math.PI;
const box = (b, col, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => b.add(P.box, col, x, y, z, rx, ry, rz, sx, sy, sz);

/** Timber: pieces for the planks texture (8 boards of 10 cm to a tile, the grain along u). */
class Timber {
  constructor() { this.b = new Builder(); this.n = 0; }
  /** A box whose grain runs along its longest side. A beam's faces are one board each; `boards` = made up of 10 cm boards. */
  beam(x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, tone = WOOD, boards = false) {
    const g = new THREE.BoxGeometry(sx, sy, sz), p = g.attributes.position, nr = g.attributes.normal, uv = g.attributes.uv, S = [sx, sy, sz], L = S.indexOf(Math.max(...S)), k = this.n++ % 8, off = this.n * .37;
    for (let i = 0; i < p.count; i++) {
      const c = [p.getX(i), p.getY(i), p.getZ(i)], N = [nr.getX(i), nr.getY(i), nr.getZ(i)].map(Math.abs), face = N.indexOf(Math.max(...N)), ax = [0, 1, 2].filter(a => a !== face), al = ax.includes(L) ? L : ax[0], ac = ax[0] === al ? ax[1] : ax[0];
      uv.setXY(i, c[al] / 1.7 + off, boards ? c[ac] / .8 + k / 8 : (k + .5 + c[ac] / S[ac] * .8) / 8);
    }
    this.b.add(g, tone, x, y, z, rx, ry, rz); return this;
  }
  /** A beam from one point to another. */
  strut(a, c, w, h = w, tone = WOOD) { const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2], l = Math.hypot(dx, dy, dz); return this.beam((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, w, h, l, -Math.asin(dy / l), Math.atan2(dx, dz), 0, tone); }
  /** A round pole or drum lying across (along x) or standing (up). */
  pole(x, y, z, r, len, up = false, tone = WOOD, seg = 10) { const g = new THREE.CylinderGeometry(r, r, len, seg), uv = g.attributes.uv, k = this.n++ % 8; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * len / 1.7, (k + .1 + (uv.getX(i) * 4 % 1) * .8) / 8); this.b.add(g, tone, x, y, z, 0, 0, up ? 0 : PI / 2); return this; }
  geo() { return this.b.build(); }
}
/** Two spoked wheels on an axle, built round the axle's middle so that they can turn. */
function axle(r, half, w, spokes, mat, tone = WOOD) {
  const t = new Timber(), b = new Builder(); t.pole(0, 0, 0, .05, half * 2, false, DARK, 6);
  for (const s of [-1, 1]) {
    const g = new THREE.TorusGeometry(r - .045, .05, 5, 20), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 6.28 / 1.7, (2.1 + uv.getY(i) * .8) / 8); t.b.add(g, tone, s * half, 0, 0, 0, PI / 2, 0, 1, 1, w / .1);
    for (let i = 0; i < spokes / 2; i++) t.beam(s * half, 0, 0, .045, .06, r * 2 - .1, i * PI * 2 / spokes, 0, 0, tone); t.pole(s * half, 0, 0, .1, w * 2, false, DARK, 8);
    b.m(P.cyl(r + .012, r + .012, w * .92, 20, true), IRON, s * half, 0, 0, 0, 0, PI / 2); b.m(P.cyl(.055, .055, w * 2.3, 8), IRON, s * half, 0, 0, 0, 0, PI / 2); // iron tyre and hub cap
  }
  return { ...b.split(), extra: [{ geo: t.geo(), mat }], pivot: [0, r, 0], anim: 'wheel', r };
}
const at = (part, z) => ({ ...part, pivot: [0, part.r, z] }), again = (part, z) => ({ c: part.c, m: part.m && part.m.clone(), extra: part.extra.map(e => ({ geo: e.geo.clone(), mat: e.mat })), pivot: [0, part.r, z], anim: 'wheel', r: part.r });
function pennant(b, t, tc, x, y, z, h) { t.pole(x, y + h / 2, z, .025, h, true, DARK, 6); box(b, tc, x - .25, y + h - .18, z, .46, .3, .02); }
const done = (b, t, mat) => ({ ...b.split(), extra: [{ geo: t.geo(), mat }], pivot: [0, 0, 0], anim: null });

export function catapultParts(tc, mat) {
  const b = new Builder(), t = new Timber(), a = new Builder(), at2 = new Timber();
  for (const s of [-1, 1]) {
    t.beam(s * .5, .5, 0, .15, .2, 2.5); t.beam(s * .5, 1.2, .3, .15, 1.25, .16); t.strut([s * .5, .58, 1.12], [s * .5, 1.7, .4], .1, .13); t.strut([s * .5, .58, -.62], [s * .5, 1.55, .22], .1, .13);
    b.m(P.cyl(.2, .2, .05, 14), IRON, s * .6, .74, .05, 0, 0, PI / 2); b.m(P.box, IRON, s * .5, 1.74, .3, 0, 0, 0, .19, .05, .2); b.m(P.box, IRON, s * .5, .5, 1.18, 0, 0, 0, .18, .23, .05); b.m(P.box, IRON, s * .5, .5, -1.18, 0, 0, 0, .18, .23, .05);
    t.beam(s * .5, .78, -1.02, .1, .4, .14); for (const r of [0, PI / 2]) t.beam(s * .68, .9, -1.02, .05, .52, .05, r + .4, 0, 0, DARK); // the winch and its handles
  }
  for (const z of [-1.16, -.42, .42, 1.16]) t.beam(0, .5, z, .9, .15, .15); for (let i = 0; i < 4; i++) t.beam(0, .615, .56 + i * .165, .98, .035, .155);
  t.beam(0, 1.84, .3, 1.34, .16, .17); t.pole(0, .9, -1.02, .065, 1.3); b.add(P.cyl(.13, .13, .62, 12), LEATHER, 0, 1.8, .24, 0, 0, PI / 2); for (const x of [-.24, 0, .24]) b.add(P.cyl(.138, .138, .04, 12), ROPE, x, 1.8, .24, 0, 0, PI / 2); // the padded bar the arm strikes
  b.add(P.cyl(.13, .13, 1.12, 12), ROPE, 0, .74, .05, 0, 0, PI / 2); for (let i = -4; i <= 4; i++) if (i) b.add(P.cyl(.147, .147, .05, 12), i & 1 ? 0xa89870 : ROPE, i * .115, .74, .05, .1, 0, PI / 2); // twisted ropes drive the arm
  for (const [x, y, z, r] of [[-.25, .75, .72, .13], [.06, .75, .78, .14], [.32, .74, .68, .12], [-.05, .95, .74, .12]]) b.add(P.ico(r, 1), STONE, x, y, z, x * 9, z * 7, 0);
  pennant(b, t, tc, .5, .6, -1.16, 1.75);
  at2.beam(0, 0, -.72, .15, .15, 1.7); for (const z of [-.12, -.62, -1.15]) a.add(P.cyl(.115, .115, .1, 8), ROPE, 0, 0, z, PI / 2, PI / 8, 0); // the throwing arm
  a.add(P.lathe([[0, -.1], [.12, -.08], [.2, .02], [.22, .08], [.19, .07], [.1, -.03], [0, -.05]], 12), 0x4a3018, 0, .05, -1.68); a.add(P.ico(.155, 1), STONE, 0, .12, -1.68); a.m(P.box, IRON, 0, 0, -1.45, 0, 0, 0, .17, .17, .06);
  const w = axle(.34, .67, .1, 8, mat);
  return [done(b, t, mat), { ...a.split(), extra: [{ geo: at2.geo(), mat }], pivot: [0, .74, .05], anim: 'cat' }, at(w, .8), again(w, -.8)];
}

/** A gunpowder cannon: a fat iron-banded barrel on a heavy two-wheeled carriage, its tail on the ground. */
export function bombardParts(tc, mat) {
  const b = new Builder(), t = new Timber(), up = PI / 2 - .08;
  for (const s of [-1, 1]) { t.strut([s * .32, .82, .72], [s * .28, .16, -1.55], .11, .32); b.m(P.box, IRON, s * .315, .86, .3, .28, 0, 0, .13, .05, .5); b.m(P.box, IRON, s * .29, .3, -1.25, .28, 0, 0, .13, .36, .08); }
  t.beam(0, .62, .3, .6, .16, .4); t.beam(0, .42, -.75, .58, .14, .2); t.beam(0, .2, -1.45, .6, .16, .24); t.beam(0, .74, -.55, .3, .16, .24, .1); // cross pieces and the wedge under the breech
  b.m(P.cyl(.24, .3, 1.9, 16), BLACK, 0, 1.0, .35, up, 0, 0); for (const z of [-.42, -.05, .32, .69, 1.06]) b.m(P.cyl(.325, .325, .08, 16), 0x23211f, 0, 1.0 + z * .08, z + .35, up, 0, 0); // barrel and hoops
  b.m(P.cyl(.3, .26, .14, 16), BLACK, 0, 1.075, 1.24, up, 0, 0); b.m(P.cyl(.17, .17, .03, 14), 0x070606, 0, 1.082, 1.315, up, 0, 0); b.m(P.ball(.27, 12, 8), 0x2e2c2a, 0, .925, -.6); b.m(P.ball(.09, 8, 6), 0x2e2c2a, 0, .9, -.88); // muzzle, breech
  for (const [x, z] of [[-.13, -1.05], [.02, -1.1], [.15, -1.02]]) b.m(P.ball(.11, 10, 8), 0x1c1b1a, x, .56, z); t.beam(0, .43, -1.08, .5, .05, .34, .1);
  t.strut([.42, .62, .75], [.42, .34, -1.3], .045, .045, DARK); b.add(P.cyl(.09, .09, .2, 8), 0xcfc2a2, .42, .635, .84, up - .02, 0, 0); // the rammer
  pennant(b, t, tc, -.42, .3, -1.3, 1.75);
  return [done(b, t, mat), at(axle(.56, .58, .12, 10, mat), .25)];
}

/** God mode: an armoured cart with a ballista on a post; drawn by a horse. */
export function warwagonParts(tc, mat) {
  const b = new Builder(), t = new Timber();
  t.beam(0, .74, 0, 1.5, .08, 2.7, 0, 0, 0, WOOD, true); for (const z of [-1.0, 0, 1.0]) t.beam(0, .64, z, 1.3, .12, .14, 0, 0, 0, DARK);
  for (const s of [-1, 1]) {
    t.beam(s * .76, 1.1, 0, .06, .62, 2.7, 0, 0, 0, WOOD, true); t.beam(s * .78, 1.44, 0, .12, .09, 2.8); for (const z of [-1.3, -.45, .45, 1.3]) t.beam(s * .8, 1.08, z, .07, .7, .1, 0, 0, 0, DARK);
    for (const z of [-.88, 0, .88]) { b.add(P.cyl(.25, .25, .05, 16), tc, s * .84, 1.12, z, 0, 0, PI / 2); b.m(new THREE.TorusGeometry(.25, .022, 5, 16), IRON, s * .86, 1.12, z, 0, PI / 2, 0); b.m(P.ball(.07, 8, 6), 0xb8bcc2, s * .87, 1.12, z); } // shields along the sides
  }
  for (const z of [-1.33, 1.33]) { t.beam(0, 1.04, z, 1.5, .5, .06, 0, 0, 0, WOOD, true); t.beam(0, 1.32, z, 1.56, .08, .1); b.m(P.box, IRON, 0, 1.04, z + Math.sign(z) * .035, 0, 0, 0, 1.5, .06, .02); }
  t.pole(0, 1.2, .25, .08, .9, true, DARK); t.beam(0, 1.7, .35, .15, .13, 1.75); b.m(P.box, IRON, 0, 1.7, .95, 0, 0, 0, .19, .17, .22); // the ballista
  for (const s of [-1, 1]) { t.strut([s * .08, 1.7, 1.0], [s * .82, 1.72, .72], .07, .1, DARK); b.m(P.cyl(.035, .035, .1, 6), IRON, s * .82, 1.72, .72); const l = Math.hypot(.82, .95); b.add(P.cyl(.01, .01, l, 4), ROPE, s * .41, 1.76, .245, PI / 2, Math.atan2(s * .82, .95), 0); } // bow arms and string
  t.beam(0, 1.79, .42, .035, .035, 1.35, 0, 0, 0, DARK); b.m(P.cone(.05, .2, 6), 0xb8bcc2, 0, 1.79, 1.18, PI / 2, 0, 0); for (const s of [-1, 1]) box(b, tc, s * .04, 1.8, -.2, .07, .012, .18); // the bolt
  for (const s of [-1, 1]) t.strut([s * .42, .72, 1.3], [s * .4, .98, 3.15], .07, .07, DARK); t.beam(0, .72, 1.42, 1.0, .1, .1, 0, 0, 0, DARK); // the shafts for the horse
  pennant(b, t, tc, -.62, .78, -1.2, 2.0);
  const w = axle(.44, .84, .12, 10, mat); return [done(b, t, mat), at(w, .92), again(w, -.92)];
}

/** God mode: a modern open-top car with a rapid-fire crossbow gun on a roll bar. Deliberately out of place. */
export function battlecarParts(tc, mat) {
  const b = new Builder(), t = new Timber(), w = new Builder(), tyre = 0x1c1c1c;
  box(b, tc, 0, .62, 0, 1.5, .32, 3.0); box(b, tc, 0, .86, 1.02, 1.46, .2, .95, .06); for (const s of [-1, 1]) { box(b, tc, s * .7, .86, -.3, .1, .26, 1.75); for (const z of [-1, 1]) box(b, tc, s * .82, .86, z, .26, .07, .95); } box(b, tc, 0, .84, -1.42, 1.5, .3, .1); // body, mudguards
  box(b, 0x222428, 0, .62, 1.53, 1.3, .26, .06); for (let i = -4; i <= 4; i++) b.m(P.box, 0x8a8e94, i * .13, .62, 1.565, 0, 0, 0, .03, .2, .02); for (const s of [-1, 1]) { b.add(P.cyl(.11, .11, .06, 12), 0xffe9a0, s * .56, .72, 1.56, PI / 2, 0, 0); b.m(new THREE.TorusGeometry(.115, .02, 5, 12), 0xb8bcc2, s * .56, .72, 1.58); } // grille, lamps
  b.m(P.box, 0x8a8e94, 0, .44, 1.62, 0, 0, 0, 1.6, .1, .08); b.m(P.box, 0x8a8e94, 0, .44, -1.55, 0, 0, 0, 1.6, .1, .08);
  box(b, 0x9fb4c4, 0, 1.14, .5, 1.3, .4, .03, -.45, 0, 0); for (const s of [-1, 1]) b.m(P.cyl(.02, .02, .48, 5), 0x3a3836, s * .66, 1.14, .5, -.45, 0, 0); b.m(new THREE.TorusGeometry(.16, .02, 5, 14), 0x2a2a2a, .38, 1.12, .28, -.5, 0, 0); // windscreen, steering wheel
  for (const s of [-1, 1]) { box(b, 0x2a2a2a, s * .38, .86, -.12, .5, .12, .5); box(b, 0x2a2a2a, s * .38, 1.12, -.38, .5, .46, .1, -.15); b.m(P.cyl(.035, .035, 1.0, 8), 0x3a3836, s * .66, 1.35, -.62); } b.m(P.cyl(.035, .035, 1.36, 8), 0x3a3836, 0, 1.85, -.62, 0, 0, PI / 2);
  b.m(P.box, 0x3a3836, 0, 2.0, -.5, 0, 0, 0, .2, .2, .7); t.beam(0, 1.98, -.05, .12, .1, 1.1); for (const s of [-1, 1]) { t.strut([s * .05, 2.0, .42], [s * .5, 2.0, .22], .05, .07, DARK); b.m(P.cyl(.03, .03, .34, 6), 0x3a3836, s * .1, 1.96, -.92, PI / 2, 0, 0); } b.m(P.cyl(.13, .13, .14, 10), 0x2a2a2a, .17, 2.0, -.45, 0, 0, PI / 2); // the crossbow gun and its drum
  for (const s of [-1, 1]) { w.add(P.cyl(.4, .4, .3, 18), tyre, s * .78, 0, 0, 0, 0, PI / 2); w.m(P.cyl(.23, .23, .31, 14), 0xb8bcc2, s * .78, 0, 0, 0, 0, PI / 2); for (let i = 0; i < 5; i++) w.add(P.cyl(.045, .045, .32, 6), 0x222428, s * .78, Math.sin(i * PI * .4) * .14, Math.cos(i * PI * .4) * .14, 0, 0, PI / 2); }
  const ax = { ...w.split(), extra: [], r: .4, anim: 'wheel' };
  return [done(b, t, mat), at(ax, 1.0), again(ax, -1.0)];
}
