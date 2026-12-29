// The five peoples' Town Halls: what every match begins with, so each is a small fortress nobody can mistake for a house.
// Valeguard: a pale castle with blue spires. Ironcrest: a domed citadel behind a columned front. Sunlantern: a palace of three sweeping roofs between two pavilions.
// Grimfjord: a dragon-headed mead hall behind a stockade. Swiftmane: a great white tent under a golden crown, with horse heads at the gate.
// Drawn at the size BD_SIZE.hall (5 m square, front +z) and scaled to the plot afterwards (models.js). look.age 2 and 3 add gold and height, look.fort (Fortified Hall) taller towers and a wall.
import { P, TEXMAT, bake } from './geo.js';
import { CIV_LOOK, WINDOW, LANTERN, FELT, MARBLE, box, cut, DRAGON, ger, sweep4 } from './looks.js';

const PALE = 0xc3beb3, PALED = 0x9a9588, GILT = 0xe0a934, OAK = 0x5b3b20, OAKD = 0x3d2614, IRON = 0x3b3d42, ROYAL = 0x36588f, PI = Math.PI;
TEXMAT.set(PALE, 1); TEXMAT.set(PALED, 1); TEXMAT.set(OAK, 5); TEXMAT.set(OAKD, 5); TEXMAT.set(ROYAL, 3);
const HORSE = [[-.2, -.5], [.12, -.5], [.16, -.2], [.2, -.02], [.42, -.14], [.5, -.06], [.46, .06], [.3, .2], [.17, .32], [.13, .46], [.06, .36], [-.06, .28], [-.17, .08], [-.23, -.2]]; // a horse's head and neck, cut from a board

const cyl = (b, col, x, y, z, rt, rb, h, n = 14) => b.add(P.cyl(rt, rb, h, n), col, x, y + h / 2, z);
/** A long cloth hung from a gilt rod, in the side's colour, with a gilt hem that ends in a point. */
function drape(b, tc, x, y, z, w, h, ry = 0) {
  const s = Math.sin(ry), c = Math.cos(ry), at = (dx, dy, dz, col, sx, sy, sz, rz = 0) => box(b, col, x + dx * c + dz * s, y + dy, z - dx * s + dz * c, sx, sy, sz, 0, ry, rz);
  at(0, 0, 0, GILT, w + .16, .05, .05); at(0, -h / 2, 0, tc, w, h, .025); at(0, -h, 0, tc, w * .707, w * .707, .024, PI / 4); at(0, -h - w * .02, -.004, GILT, w * .707 + .06, w * .707 + .06, .018, PI / 4);
  for (const e of [-1, 1]) at(e * w * .46, -h / 2, .006, GILT, w * .07, h, .024); at(0, -h * .42, .016, GILT, w * .32, w * .32, .02, PI / 4); at(0, -h * .42, .022, tc, w * .17, w * .17, .02, PI / 4);
}
/** A three-cornered pennant on a spire. */
const PENNANT = [[0, 0], [0, -.34], [.8, -.12]];
const pennant = (b, tc, x, y, z, k = 1) => { cyl(b, OAKD, x, y, z, .02, .03, .75 * k, 5); b.add(cut(PENNANT, .025), tc, x + .02, y + .72 * k, z, 0, 0, 0, k, k, 1); b.add(P.ball(.05 * k, 6, 4), GILT, x, y + .77 * k, z); };
/** A round tower: broad foot, corbelled gallery with teeth, and a steep spire with a gilt point (tile 0 = no spire). */
function tower(b, S, D, tile, tc, x, z, r, h, { spire = 1.5, face = 0 } = {}) {
  cyl(b, D, x, -.4, z, r * 1.16, r * 1.3, .75); cyl(b, S, x, 0, z, r, r * 1.1, h); cyl(b, D, x, h * .55, z, r * 1.07, r * 1.07, .07); cyl(b, D, x, h - .1, z, r * 1.24, r, .24); cyl(b, S, x, h + .13, z, r * 1.24, r * 1.24, .2);
  for (let i = 0; i < 8; i++) { const a = i * PI / 4 + PI / 8; box(b, S, x + Math.sin(a) * r * 1.13, h + .44, z + Math.cos(a) * r * 1.13, r * .52, .26, r * .24, 0, a, 0); }
  cyl(b, S, x, h + .3, z, r * .86, r * .86, .3); b.add(P.cone(r * 1.06, spire, 14), tile, x, h + .58 + spire / 2, z); cyl(b, GILT, x, h + .56, z, r * 1.08, r * 1.08, .06); b.add(P.ball(r * .16, 7, 5), GILT, x, h + .6 + spire, z); pennant(b, tc, x, h + .62 + spire, z, Math.min(1.1, r * 1.9));
  for (const [a, y] of [[face - .55, .36], [face + .55, .36], [face, .74]]) { const X = x + Math.sin(a) * r * 1.03, Z = z + Math.cos(a) * r * 1.03; box(b, D, X, h * y, Z, .2, .48, .07, 0, a, 0); box(b, WINDOW, X + Math.sin(a) * .03, h * y, Z + Math.cos(a) * .03, .1, .36, .05, 0, a, 0); }
}
/** A tall arched window with a stone frame, on a front wall. */
const arch = (b, D, x, y, z, w = .26, h = .6) => { box(b, D, x, y, z, w + .12, h, .06); b.add(P.cyl(w / 2 + .06, w / 2 + .06, .06, 12), D, x, y + h / 2, z, PI / 2, 0, 0); box(b, WINDOW, x, y, z + .02, w, h, .05); b.add(P.cyl(w / 2, w / 2, .05, 12), WINDOW, x, y + h / 2, z + .02, PI / 2, 0, 0); box(b, IRON, x, y + .05, z + .05, .03, h + w * .7, .015); };
/** Twin doors of iron-bound oak under a round arch. */
function gate(b, D, x, y, z, w, h) {
  box(b, D, x, y + h / 2, z, w + .3, h, .1); b.add(P.cyl(w / 2 + .15, w / 2 + .15, .1, 18), D, x, y + h, z, PI / 2, 0, 0); box(b, OAKD, x, y + h / 2, z + .04, w, h, .06); b.add(P.cyl(w / 2, w / 2, .06, 18), OAKD, x, y + h, z + .04, PI / 2, 0, 0);
  for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) box(b, OAK, x + s * w * (.09 + i * .16), y + h * .5, z + .08, w * .14, h * .98, .04); for (const q of [.22, .74]) box(b, GILT, x + s * w * .26, y + h * q, z + .105, w * .42, .05, .02); b.add(P.ball(.045, 6, 4), GILT, x + s * w * .08, y + h * .48, z + .12); }
}
/** Broad steps up to a door (from the ground to height y, the top one at depth z). */
const stairs = (b, col, w, y, z, n = 4) => { for (let i = 0; i < n; i++) { const t = y * (1 - i / n); box(b, col, 0, t / 2 - .12, z + .09 + i * .17, w + i * .16, t + .24, .19); } };
/** The outer wall of a Fortified Hall: a low toothed wall round the sides and the back. */
function ring(b, S, D, X, Z, h) {
  for (const [x, z, w, d] of [[-X, 0, .26, Z * 2], [X, 0, .26, Z * 2], [0, -Z, X * 2, .26]]) {
    box(b, S, x, h / 2 - .1, z, w, h + .2, d); box(b, D, x, .22, z, w + .1, .3, d + .1); box(b, D, x, h, z, w + .1, .08, d + .1); const n = Math.round(Math.max(w, d) / .46); for (let i = 0; i < n; i++) { const t = (i + .5) / n - .5; box(b, S, x + (w > d ? t * w : 0), h + .18, z + (d > w ? t * d : 0), w > d ? .25 : .3, .3, d > w ? .25 : .3); }
  }
}

const HALLS = {
  /** The Vale Keep: gatehouse and round towers in front, the great keep behind, blue spires over everything. */
  franks(b, L, tc, { age, fort, base, crenel, roof }) {
    const T = ROYAL, up = fort ? .8 : 0, more = age >= 2 ? .7 : 0; base(4.85, .4, PALED);
    box(b, PALE, 0, 1.55, 1.55, 3.4, 2.5, .55); box(b, PALED, 0, .55, 1.6, 3.5, .5, .62); box(b, PALED, 0, 2.62, 1.57, 3.5, .1, .62); crenel(b, 0, 2.92, 1.57, 3.3, .5, PALE); // the curtain between the front towers
    for (const s of [-1, 1]) { box(b, PALE, s * 1.95, 1.2, -.1, .42, 2.0, 3.2); box(b, PALED, s * 1.95, 2.18, -.1, .5, .1, 3.2); for (let i = 0; i < 5; i++) box(b, PALE, s * 1.95, 2.38, -1.4 + i * .62, .42, .3, .32); }
    box(b, PALE, 0, 1.75, 1.85, 1.5, 3.1, .7); box(b, PALED, 0, 3.28, 1.85, 1.62, .12, .82); crenel(b, 0, 3.5, 1.85, 1.5, .68, PALE); gate(b, PALED, 0, .4, 2.21, .92, 1.15); stairs(b, PALED, 1.3, .4, 2.24, 3); // the gatehouse
    for (const s of [-1, 1]) { box(b, PALED, s * .68, 1.7, 2.22, .16, 2.9, .1); drape(b, tc, s * 1.22, 2.45, 1.86, .4, 1.15); }
    b.add(P.cyl(.26, .26, .08, 6), GILT, 0, 2.62, 2.24, PI / 2, 0, 0); b.add(P.cyl(.2, .2, .1, 6), tc, 0, 2.62, 2.25, PI / 2, 0, 0); box(b, GILT, 0, 2.62, 2.31, .06, .28, .03); box(b, GILT, 0, 2.66, 2.31, .22, .06, .03);
    // the keep
    box(b, PALE, .1, 2.4, -.7, 2.7, 4.2, 1.9); for (const x of [-1.22, 1.42]) for (const z of [-1.62, .22]) box(b, PALED, x, 2.3, z, .26, 4.0, .26); for (const y of [2.75, 4.45]) box(b, PALED, .1, y, -.7, 2.84, .1, 2.04); roof(b, 3.0, 1.55, 2.25, T, .1, 4.5, -.7);
    for (const x of [-.55, .1, .75]) arch(b, PALED, x, 3.45, .27, .24, .62); for (const x of [-.42, .62]) { box(b, PALE, x, 4.95, .24, .56, .8, .5); b.add(P.cone(.5, .62, 4), T, x, 5.62, .2, 0, PI / 4, 0); arch(b, PALED, x, 4.9, .5, .16, .3); }
    for (const s of [-1, 1]) for (const z of [-1.15, -.3]) { box(b, PALED, .1 + s * 1.36, 3.4, z, .06, .8, .36); box(b, WINDOW, .1 + s * 1.38, 3.4, z, .06, .66, .22); }
    for (const s of [-1, 1]) tower(b, PALE, PALED, T, tc, s * 1.92, 1.68, .54, 2.75 + up, { spire: 1.75, face: s * .35 }); tower(b, PALE, PALED, T, tc, -1.85, -1.72, .48, 3.5 + up, { spire: 1.6, face: -.4 });
    tower(b, PALE, PALED, T, tc, 1.62, -1.6, .62, 5.0 + more + up * .6, { spire: 2.2, face: .3 }); // the great tower
    if (fort) ring(b, PALE, PALED, 2.38, 2.36, 1.25);
  },
  /** The Citadel: steps, six red-footed columns under a gilt pediment, square towers, and the bronze dome behind. */
  romans(b, L, tc, { age, fort, base, crenel, prism, col }) {
    const T = L.tile, up = fort ? .9 : 0; base(4.85, .45); box(b, PALE, 0, .5, 0, 4.7, .4, 4.4); stairs(b, MARBLE, 2.5, .7, 2.12, 4);
    box(b, MARBLE, 0, 1.85, -.35, 3.6, 2.3, 3.3); box(b, L.trim, 0, 1.0, -.35, 3.66, .55, 3.36); box(b, PALED, 0, 3.02, -.35, 3.8, .16, 3.5); crenel(b, 0, 3.24, -.35, 3.6, 3.3, MARBLE);
    for (const x of [-1.1, -.66, -.24, .24, .66, 1.1]) { col(x, .7, 1.86, 2.1, .13); cyl(b, L.trim, x, .78, 1.86, .135, .14, .5, 10); } box(b, MARBLE, 0, 2.92, 1.6, 2.7, .26, .95); box(b, GILT, 0, 2.92, 2.08, 2.6, .1, .03); // the front
    b.add(prism(1.2, .78, 2.9), T, 0, 3.05, 1.58, 0, PI / 2, 0); b.add(prism(1.23, .64, 2.45), MARBLE, 0, 3.06, 1.58, 0, PI / 2, 0); b.add(P.ball(.15, 8, 6), GILT, 0, 3.32, 2.2, 0, 0, 0, 1, 1, .5); for (const s of [-1, 1]) box(b, GILT, s * .3, 3.36, 2.2, .46, .11, .05, 0, 0, s * .38); // an eagle in the gable
    gate(b, PALED, 0, .7, 1.32, .86, 1.25); for (const s of [-1, 1]) drape(b, tc, s * .87, 2.62, 1.36, .4, 1.2);
    for (const s of [-1, 1]) for (const [z, h] of [[1.62, 3.3], [-1.75, 3.7]]) { // square towers with open arches at the top
      const x = s * 1.92, H = h + up; box(b, PALE, x, H / 2, z, .95, H, .95); box(b, PALED, x, .5, z, 1.08, .6, 1.08); box(b, L.trim, x, 1.05, z, .98, .4, .98); box(b, PALED, x, H - .85, z, 1.05, .1, 1.05); box(b, PALED, x, H, z, 1.12, .14, 1.12); arch(b, MARBLE, x, H - .48, z + .48, .3, .34); box(b, WINDOW, x + s * .48, H - .42, z, .04, .5, .32);
      b.add(P.cone(.9, .62, 4), T, x, H + .38, z, 0, PI / 4, 0); b.add(P.ball(.09, 7, 5), GILT, x, H + .74, z); if (z > 0) { drape(b, tc, x, H - 1.0, z + .5, .5, 1.0); pennant(b, tc, x, H + .76, z, 1); }
    }
    cyl(b, MARBLE, 0, 3.1, -.45, 1.28, 1.34, .8, 24); for (let i = 0; i < 12; i++) { const a = i * PI / 6, X = Math.sin(a) * 1.3, Z = -.45 + Math.cos(a) * 1.3; if (i & 1) cyl(b, L.trim, X, 3.12, Z, .06, .06, .74, 8); else box(b, WINDOW, X, 3.52, Z, .3, .42, .06, 0, a, 0); } cyl(b, PALED, 0, 3.86, -.45, 1.42, 1.42, .12, 24); // the drum
    b.add(P.lathe([[1.36, 0], [1.33, .3], [1.18, .68], [.92, 1.0], [.56, 1.24], [.2, 1.34], [.001, 1.35]], 24), age >= 1 ? GILT : 0xb77b3e, 0, 3.98, -.45);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; for (const [r0, y0, r1, y1] of [[1.38, .02, 1.2, .7], [1.2, .7, .58, 1.26]]) b.addBaked(bake(P.box, L.trim, 0, (y0 + y1) / 2, (r0 + r1) / 2, Math.atan2(y1 - y0, r0 - r1), 0, 0, .07, .04, Math.hypot(r0 - r1, y1 - y0)).rotateY(a).translate(0, 3.98, -.45)); }
    cyl(b, MARBLE, 0, 5.28, -.45, .2, .24, .34, 10); b.add(P.ball(.2, 9, 7), GILT, 0, 5.78, -.45); for (const s of [-1, 1]) { box(b, GILT, s * .3, 5.98, -.45, .52, .13, .07, 0, 0, s * .5); box(b, GILT, s * .46, 6.12, -.45, .3, .1, .06, 0, 0, s * .8); } box(b, GILT, 0, 6.02, -.42, .12, .3, .14); // the eagle over all
    if (age >= 2) for (const s of [-1, 1]) { box(b, PALED, s * 1.5, .85, 2.3, .34, .5, .34); b.add(P.ball(.17, 8, 6), GILT, s * 1.5, 1.25, 2.3); } if (fort) ring(b, PALE, PALED, 2.4, 2.38, 1.3);
  },
  /** The Lantern Palace: red columns under three sweeping roofs, a pavilion on either side, lanterns and gold. */
  chinese(b, L, tc, { age, fort, base, roof, door, win }) {
    const T = L.tile, R = L.timber, up = fort ? .8 : 0; base(4.85, .45, PALED); box(b, PALE, 0, .55, 0, 4.6, .5, 4.3); box(b, MARBLE, 0, .82, 0, 4.7, .08, 4.4); stairs(b, MARBLE, 1.5, .8, 2.14, 5);
    for (const s of [-1, 1]) { for (const x of [1.05, 1.5, 1.95]) box(b, MARBLE, s * x, 1.0, 2.14, .08, .34, .08); box(b, MARBLE, s * 1.5, 1.14, 2.14, 1.0, .06, .06); }
    const posts = (X, Z, y, h, n) => { for (let i = 0; i < n; i++) for (const z of [Z, -Z]) cyl(b, R, -X + i * 2 * X / (n - 1), y, z, .085, .1, h, 9); };
    box(b, L.plaster, 0, 1.6, -.2, 2.9, 1.6, 2.2); posts(1.62, 1.36, .84, 1.7, 6); box(b, R, 0, 2.5, 0, 3.5, .18, 2.95); box(b, GILT, 0, 2.5, 1.5, 3.4, .07, .03); roof(b, 4.1, 1.3, 3.7, T, 0, 2.58, 0);
    box(b, L.plaster, 0, 3.75, 0, 2.2, 1.0, 1.4); posts(1.12, .74, 3.3, .95, 4); box(b, R, 0, 4.26, 0, 2.5, .14, 1.75); box(b, GILT, 0, 4.26, .89, 2.4, .05, .03); for (const x of [-.72, 0, .72]) win(x, 3.82, .72, .34, .44); roof(b, 2.95, 1.05, 2.35, T, 0, 4.32, 0);
    box(b, L.plaster, 0, 5.35, 0, 1.1, .85, .9); box(b, R, 0, 5.78, 0, 1.3, .12, 1.1); win(0, 5.4, .46, .4, .4); b.add(sweep4(2.05, .95, .34), T, 0, 5.84, 0); cyl(b, GILT, 0, 6.5, 0, .1, .16, .3, 8); b.add(P.ball(.17, 9, 7), GILT, 0, 6.95, 0); b.add(P.cone(.06, age >= 2 ? .8 : .5, 7), GILT, 0, 7.3, 0); // the lantern room at the top
    for (const s of [-1, 1]) { // the pavilions
      const x = s * 1.95, h = 1.75 + up; box(b, PALE, x, .8 + h / 2, -1.25, .8, h, .8); for (const dx of [-1, 1]) for (const dz of [-1, 1]) cyl(b, R, x + dx * .42, .8, -1.25 + dz * .42, .05, .06, h, 7); box(b, R, x, .82 + h, -1.25, 1.0, .1, 1.0); b.add(sweep4(1.7, .75, .3), T, x, .88 + h, -1.25); b.add(P.ball(.1, 7, 5), GILT, x, 1.55 + h, -1.25); box(b, WINDOW, x, .8 + h * .6, -.84, .3, .5, .05);
      drape(b, tc, s * .72, 2.36, 1.48, .36, 1.0); for (const [X, Y] of [[1.95, 2.2], [1.3, 2.18]]) { b.add(P.ball(.17, 9, 7), LANTERN, s * X, Y, 1.62, 0, 0, 0, 1, 1.2, 1); for (const e of [-1, 1]) cyl(b, GILT, s * X, Y - .03 + e * .19, 1.62, .08, .08, .05, 8); cyl(b, GILT, s * X, Y - .5, 1.62, .012, .05, .25, 5); }
      box(b, PALED, s * 1.18, .95, 2.42, .4, .7, .4); b.add(P.ball(.2, 9, 7), GILT, s * 1.18, 1.52, 2.42, 0, 0, 0, 1, .95, 1.15); b.add(P.ball(.14, 8, 6), GILT, s * 1.18, 1.75, 2.54); // guardians by the steps
      cyl(b, R, s * 2.2, .3, 2.05, .05, .07, 3.4 + up, 7); drape(b, tc, s * 2.2, 3.62 + up, 2.08, .44, 1.7); b.add(P.ball(.09, 7, 5), GILT, s * 2.2, 3.78 + up, 2.05);
    }
    door(0, .84, .92, .95, 1.35); box(b, GILT, 0, 2.28, .96, .8, .2, .04); if (fort) ring(b, PALE, PALED, 2.42, 2.4, 1.4);
  },
  /** The Dragon Hall: a high double roof with dragon heads over log walls on stone, a dragon's prow over the door, a stockade and two watch-posts. */
  norse(b, L, tc, { age, fort, base, roof, prism, C }) {
    const W = 0x7d5a38, up = fort ? .9 : 0; base(4.85, .45); box(b, C.dstone, 0, .55, -.15, 4.1, .6, 3.5); box(b, C.stone, 0, .88, -.15, 4.2, .1, 3.6);
    box(b, OAK, 0, 1.7, -.25, 3.7, 1.6, 2.8); for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) cyl(b, OAKD, i * .6, .9, -.25 + s * 1.42, .1, .11, 1.6, 8); roof(b, 4.5, 1.55, 4.1, L.tile, 0, 2.35, -.25);
    box(b, OAK, 0, 4.1, -.25, 2.7, .9, 1.35); for (const x of [-.9, -.3, .3, .9]) box(b, WINDOW, x, 4.3, .44, .24, .32, .04); roof(b, 3.3, 1.35, 2.3, L.tile, 0, 4.35, -.25); // the raised middle
    const beast = (x, y, z, k, ry, rz = .5) => { b.add(cut(DRAGON, .1), GILT, x, y, z, 0, ry, rz, k, k, 1); }; for (const e of [-1, 1]) beast(e * 1.72, 6.0, -.25, 1.5, e > 0 ? 0 : PI, .55);
    // the porch, with a longship's prow rearing over it
    box(b, OAK, 0, 1.8, 1.5, 1.5, 1.9, .9); b.add(prism(1.35, 1.35, 2.1), L.tile, 0, 2.65, 1.55, 0, PI / 2, 0); b.add(prism(1.37, 1.17, 1.8), W, 0, 2.66, 1.55, 0, PI / 2, 0); gate(b, L.trim, 0, .75, 1.98, .84, 1.1); stairs(b, C.dstone, 1.4, .75, 2.02, 4);
    b.add(P.lathe([[.17, 0], [.15, .5], [.11, 1.0], [.09, 1.3]], 8), L.trim, 0, 3.55, 2.05, .35, 0, 0); b.add(cut(DRAGON, .13), GILT, 0, 4.75, 2.5, 0, -PI / 2, .2, 2.1, 2.1, 1); for (const s of [-1, 1]) { cyl(b, L.trim, s * .82, .75, 2.12, .11, .14, 2.3, 8); beast(s * .82, 3.15, 2.12, .9, -PI / 2, .5); }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = s * (1.0 + i * .33); b.add(P.cyl(.21, .21, .05, 14), i & 1 ? GILT : tc, x, 1.55, 1.24, PI / 2, 0, 0); b.add(P.cyl(.13, .13, .06, 12), i & 1 ? tc : L.trim, x, 1.55, 1.25, PI / 2, 0, 0); b.add(P.ball(.06, 6, 4), 0xb8bcc2, x, 1.55, 1.29); }
    const stake = (x, z, i) => { const h = 1.15 + (i & 1) * .12 + up * .4; cyl(b, i & 1 ? OAK : OAKD, x, 0, z, .12, .13, h, 7); b.add(P.cone(.12, .28, 7), W, x, h + .14, z); };
    for (const s of [-1, 1]) { // the watch-posts and the stockade
      const x = s * 2.05, z = 1.95, h = 2.9 + up; for (const dx of [-1, 1]) for (const dz of [-1, 1]) cyl(b, OAKD, x + dx * .3, 0, z + dz * .3, .055, .075, h + .95, 7); box(b, OAK, x, h, z, .85, .1, .85); for (const [dx, dz, w, d] of [[0, .4, .85, .05], [0, -.4, .85, .05], [.4, 0, .05, .85], [-.4, 0, .05, .85]]) box(b, W, x + dx, h + .26, z + dz, w, .34, d);
      b.add(P.cone(.78, .75, 4), L.tile, x, h + 1.3, z, 0, PI / 4, 0); drape(b, tc, x, h - .06, z + .45, .5, 1.25); pennant(b, tc, x, h + 1.64, z, .9); for (let i = 0; i < (fort ? 9 : 7); i++) stake(s * 2.3, -2.2 + i * .42, i);
    }
    for (let i = 0; i < 11; i++) stake(-2.1 + i * .42, -2.25, i);
    box(b, C.stone, 1.2, 4.7, -.95, .45, 1.6, .45); box(b, C.dstone, 1.2, 5.5, -.95, .55, .1, .55); if (age >= 2) { box(b, OAK, -1.25, 4.5, -1.0, .8, 1.9, .8); roof(b, 1.3, .95, 1.3, L.tile, -1.25, 5.4, -1.0); box(b, WINDOW, -1.25, 5.0, -.58, .24, .34, .04); }
  },
  /** The Golden Tent: a great white tent in two storeys under a gilt crown on a stone-footed deck, small tents about it, horse heads at the gate. */
  mongols(b, L, tc, { age, fort, base }) {
    const up = fort ? .8 : 0; base(4.85, .4, PALED); box(b, OAKD, 0, .35, 0, 4.7, .35, 4.5); for (let i = 0; i < 9; i++) box(b, i % 2 ? OAK : OAKD, -2.08 + i * .52, .54, 0, .5, .05, 4.5); stairs(b, OAK, 1.6, .56, 2.24, 3);
    ger(b, L, 1.78, 1.5, .95, 0, .56, -.45, tc); for (const y of [.9, 1.5]) cyl(b, GILT, 0, y, -.45, 1.815, 1.82, .05, 24); // the lower tent, girded with gold
    cyl(b, FELT, 0, 2.75, -.45, .98, 1.02, .8, 20); cyl(b, tc, 0, 3.3, -.45, 1.03, 1.03, .2, 20); for (let i = 0; i < 8; i++) { const a = i * PI / 4; box(b, WINDOW, Math.sin(a) * .99, 3.05, -.45 + Math.cos(a) * .99, .2, .3, .05, 0, a, 0); }
    b.add(P.lathe([[1.24, -.06], [1.2, .02], [.72, .5], [.3, 1.0], [.12, 1.35], [.001, 1.36]], 20), tc, 0, 3.55, -.45);
    for (let i = 0; i < 10; i++) for (const [r0, y0, r1, y1] of [[1.22, .02, .74, .52], [.74, .52, .3, 1.02]]) b.addBaked(bake(P.box, i & 1 ? GILT : MARBLE, 0, (y0 + y1) / 2 + .012, (r0 + r1) / 2, Math.atan2(y1 - y0, r0 - r1), 0, 0, .06, .025, Math.hypot(r0 - r1, y1 - y0)).rotateY(i * PI / 5).translate(0, 3.55, -.45));
    b.add(P.lathe([[.34, 0], [.42, .12], [.3, .3], [.12, .42], [.1, .6], [.001, .62]], 12), GILT, 0, 4.72, -.45); for (const s of [-1, 1]) b.add(cut(HORSE, .1), GILT, s * .16, 5.62, -.45, 0, s > 0 ? 0 : PI, 0, .85, .85, 1); // the crown: two horse heads back to back
    box(b, tc, 0, 2.2, 1.72, 1.7, .06, 1.0, .2); box(b, GILT, 0, 2.08, 2.22, 1.72, .07, .04); for (const s of [-1, 1]) { cyl(b, L.timber, s * .8, .56, 2.12, .055, .065, 1.62, 8); b.add(P.ball(.08, 7, 5), GILT, s * .8, 2.2, 2.12); } // the awning
    for (const s of [-1, 1]) { // small tents, the gate posts with their horse heads, tall standards
      ger(b, L, .7, .85, .55, s * 1.62, .56, 1.12, tc); ger(b, L, .72, .85 + up * .5, .6, s * 1.62, .56, -1.62, tc); for (const z of [1.12, -1.62]) b.add(P.ball(.12, 8, 6), GILT, s * 1.62, 2.1 + (z < 0 ? up * .5 + .05 : 0), z);
      cyl(b, OAKD, s * 1.08, 0, 2.34, .12, .15, 1.75, 8); cyl(b, GILT, s * 1.08, 1.4, 2.34, .16, .16, .1, 10); b.add(cut(HORSE, .16), GILT, s * 1.08, 2.2, 2.34, 0, -PI / 2 + s * .35, 0, 1, 1, 1);
      const x = s * 2.2, h = 4.1 + up; cyl(b, L.timber, x, 0, 2.0, .05, .07, h, 7); cyl(b, GILT, x, h - .05, 2.0, .18, .18, .07, 12); b.add(P.cone(.24, .7, 10, 1, true), 0x1d1712, x, h - .4, 2.0); b.add(P.cone(.06, .35, 7), GILT, x, h + .2, 2.0); drape(b, tc, x, h - .85, 2.05, .46, 1.5);
    }
    if (age >= 2) for (let i = 0; i < 12; i++) { const a = i * PI / 6 + .26; if (Math.cos(a) < .8) b.add(P.ball(.07, 6, 4), GILT, Math.sin(a) * 1.86, 2.08, -.45 + Math.cos(a) * 1.86); }
    if (fort) ring(b, PALE, PALED, 2.4, 2.38, 1.35);
  },
};
/** Draws the Town Hall of this people; false = there is none. t = looks.js: { age, fort, base, roof, prism, crenel, C, door, win, col }. */
export function palace(b, civ, tc, t) { const f = HALLS[civ]; if (!f) return false; f(b, CIV_LOOK[civ], tc, t); return true; }
