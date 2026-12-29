// The heroes' own gear, so that nobody mistakes them for troopers. The Commander: a closed helm of blackened steel edged in gold, with a mane of
// horsehair in his side's colour, a wolf's fur over his shoulders and a broad sword. The Wizard: further down. Every piece is [slot, shape, colour, place] like
// the rest of the soldiers' gear (GEAR in anim.js), in metres.
import * as THREE from 'three';

export const IRON = 0x3a3e48, GOLD = 0xc99a3c, SOOT = 0x17181d, DULL = 0x5b5f69; // (polished: anim.js gives them a metal sheen)
const FUR = [0x2b241e, 0x40362c, 0x5e5143];
export const VOID = 0x07080a, here = () => new THREE.Matrix4();
export const geo = (p, ix) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; };
export const wool = g => { g.userData.cloth = 1; return g; };

// ---------- the helm ----------
const COL = [0, .1, .3, .52, .76, 1.05, 1.45, 1.9, 2.3, 2.75, Math.PI], ROW = [-.135, -.07, .036, .07, .118, .16, .198, .224, .24], WIDE = [1, 1, 1, 1, .99, .93, .77, .5, 0];
/** A point of the shell: a = the way round from the nose (0) to the neck (pi), j = its row (may lie between two), out = this far off the metal. */
function shell(a, j, out = 0) {
  const i = Math.min(ROW.length - 2, j | 0), t = j - i, w = WIDE[i] + (WIDE[i + 1] - WIDE[i]) * t, low = Math.max(0, 1 - j), back = Math.max(0, Math.min(1, (a - 1.3) / 1.2)), c = Math.cos(a), s = Math.sin(a), eye = Math.max(0, 1 - Math.abs(j - 2.5) / 1.5) * Math.min(a, .76) * .052;
  const y = ROW[i] + (ROW[i + 1] - ROW[i]) * t + eye + low * back * .03, r = w * (1 + low * back * .26 - Math.max(0, Math.min(1, 1.9 - j)) * (1 - back) * (.1 + .13 * Math.min(1, a))), nose = .03 * Math.exp(-((a / .42) ** 2)) * w * (j < 1 ? .6 + .4 * j : 1);
  return new THREE.Vector3(s * (r * .127 + out), y + (j > 6 ? out : 0), .006 + c * (r * (c > 0 ? .142 : .15) + out) + nose);
}
const GAP = (i, j) => (i === 0 && j < 2) || (i < 4 && j === 2); // the slit he looks through, and the one he breathes through
export function helm() {
  const out = [], both = (color, f, m = g => g) => { for (const s of [1, -1]) { const p = [], ix = []; f(v => p.push(v.x * s, v.y, v.z) / 3 - 1, (a, b, c) => (s > 0 ? ix.push(a, b, c) : ix.push(a, c, b))); out.push(['head', m(geo(p, ix)), color, here()]); } };
  both(IRON, (pt, tri) => { const n = COL.length, id = []; for (let j = 0; j < ROW.length; j++) for (const a of COL) id.push(pt(shell(a, j))); for (let j = 0; j + 1 < ROW.length; j++) for (let i = 0; i + 1 < n; i++) if (!GAP(i, j)) { const a = id[j * n + i], b = a + 1, c = a + n, d = c + 1; tri(a, b, c); tri(b, d, c); } });
  both(VOID, (pt, tri) => { const A = [0, .4, .8, 1.2], id = []; for (const j of [0, 1, 2, 3, 4]) for (const a of A) { const v = shell(a, j, -.014); id.push(pt(v)); } for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) { const a = j * 4 + i; tri(a, a + 1, a + 4); tri(a + 1, a + 5, a + 4); } }, wool); // darkness behind the slits
  // gold: along both slits, round the lower rim, a circlet over the brow and the ridge from brow to neck
  const strip = (path, up) => both(GOLD, (pt, tri) => { path.forEach(([a, j, a2, j2]) => { pt(shell(a, j, .0005)); pt(shell((a + a2) / 2, (j + j2) / 2, up)); pt(shell(a2, j2, .0005)); }); for (let i = 0; i + 1 < path.length; i++) { const k = i * 3; for (const q of [0, 1]) { tri(k + q, k + 3 + q, k + 1 + q); tri(k + 3 + q, k + 4 + q, k + 1 + q); } } });
  const turn = g => { const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } g.computeVertexNormals(); return g; };
  strip([[.1, 0, .2, 0], [.1, 1, .2, 1], [.1, 1.98, .2, 1.8], [.3, 1.98, .32, 1.8], [.52, 1.98, .54, 1.8], [.76, 2, .86, 1.8], [.76, 3, .86, 3.25], [.52, 3, .54, 3.25], [.3, 3, .32, 3.25], [0, 3, 0, 3.25]], .007);
  strip(COL.slice(1).map(a => [a, .16, a, 0]), .006); strip(COL.map(a => [a, 4.75, a, 4.2]), .008);
  const mid = [[0, 3.2], [0, 4], [0, 5], [0, 6], [0, 7], [0, 8], [Math.PI, 7], [Math.PI, 6], [Math.PI, 5], [Math.PI, 4], [Math.PI, 2.5], [Math.PI, 1], [Math.PI, .1]].map(([a, j]) => [shell(a, j), shell(a, j, .013)]);
  both(GOLD, (pt, tri) => { mid.forEach(([p, q]) => { pt(p.clone().setX(.012)); pt(q.clone().setX(0)); }); for (let i = 0; i + 1 < mid.length; i++) { const k = i * 2; tri(k, k + 2, k + 1); tri(k + 2, k + 3, k + 1); } });
  for (const p of out) { const g = p[1], P = g.attributes.position, N = g.attributes.normal; let s = 0; for (let i = 0; i < P.count; i++) s += P.getX(i) * N.getX(i) + (P.getY(i) - .05) * N.getY(i) + P.getZ(i) * N.getZ(i); if (s < 0) turn(g); } // (every plate faces outwards)
  const f = shell(0, 4.45, .012); out.push(['head', new THREE.OctahedronGeometry(.017).scale(.8, 1.15, .7), 'team', here().setPosition(f)]);
  // rivets, and the pin his cheek plates turn on
  for (const s of [-1, 1]) { const v = shell(1.32, 3.1, .003); out.push(['head', new THREE.SphereGeometry(.017, 7, 5), GOLD, here().setPosition(v.x * s, v.y, v.z)]); }
  return [...out, ...mane()];
}
/** The mane: horsehair standing up from the ridge and falling down his neck. */
function mane() {
  const at = [[.098, .2, .128, .236], [.06, .232, .078, .3], [.005, .243, .005, .333], [-.055, .234, -.078, .325], [-.105, .2, -.155, .285], [-.136, .15, -.215, .215], [-.15, .09, -.25, .125], [-.158, .03, -.268, .03], [-.172, -.03, -.276, -.07], [-.196, -.09, -.274, -.165], [-.224, -.15, -.262, -.25]];
  const cat = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t), n = 33, L = at.length - 1, pos = [[], []], ix = [[], []];
  const ring = k => { const u = Math.min(L - .0001, k / n * L), i = u | 0, t = u - i, q = j => at[Math.max(0, Math.min(L, j))], v = [0, 1, 2, 3].map(e => cat(q(i - 1)[e], q(i)[e], q(i + 1)[e], q(i + 2)[e], t)), jag = k % 2 ? .93 : 1.05, z = v[0] + (v[2] - v[0]) * jag, y = v[1] + (v[3] - v[1]) * jag, w = .013 + .012 * Math.sin(Math.PI * Math.min(1, k / n * 1.15)); return [[-w * .7, v[1], v[0]], [-w, (v[1] + y) / 2, (v[0] + z) / 2], [-w * .35, y, z], [w * .35, y, z], [w, (v[1] + y) / 2, (v[0] + z) / 2], [w * .7, v[1], v[0]]]; };
  for (let k = 0; k < n; k++) { const s = k % 3 === 1 ? 1 : 0, P = pos[s], I = ix[s], o = P.length / 3; for (const r of [ring(k), ring(k + 1)]) for (const v of r) P.push(...v); for (let e = 0; e < 5; e++) I.push(o + e, o + e + 1, o + e + 6, o + e + 1, o + e + 7, o + e + 6); if (k === n - 1) for (const [a, b, c] of [[6, 7, 11], [7, 10, 11], [7, 8, 10], [8, 9, 10]]) I.push(o + a, o + b, o + c); if (!k) for (const [a, b, c] of [[0, 5, 1], [1, 5, 4], [1, 4, 2], [2, 4, 3]]) I.push(o + a, o + b, o + c); }
  return pos.map((p, s) => ['head', wool(geo(p, ix[s])), s ? 'team-' : 'team', here()]);
}

// ---------- the wolf's fur over his shoulders ----------
export function mantle() {
  const out = [], P = FUR.map(() => []), I = FUR.map(() => []); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), e = new THREE.Vector3(), f = new THREE.Vector3();
  const way = u => { const a = (u * 2 - 1) * 2.25, c = Math.cos(a); return [Math.sin(a) * .245, .335 + .025 * c - (Math.abs(a) > 1.5 ? (Math.abs(a) - 1.5) * .09 : 0), -.07 - c * .125]; }; // round the back of his neck, from collarbone to collarbone
  const lock = (at, dir, len, w, k) => { const o = P[k].length / 3; e.crossVectors(dir, up).normalize().multiplyScalar(w); f.crossVectors(e, dir).normalize().multiplyScalar(w * .7); for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) P[k].push(at[0] + e.x * a + f.x * b, at[1] + e.y * a + f.y * b, at[2] + e.z * a + f.z * b); P[k].push(at[0] + dir.x * len, at[1] + dir.y * len - len * .12, at[2] + dir.z * len); for (let i = 0; i < 4; i++) I[k].push(o + i, o + (i + 1) % 4, o + 4, o + i, o + 4, o + (i + 1) % 4); };
  for (const [layer, n, lift, down, len] of [[0, 19, -.02, -1.6, .19], [1, 18, .015, -.8, .16], [2, 17, .035, .05, .12], [0, 15, .03, .8, .085]]) for (let i = 0; i < n; i++) { const u = (i + .5 + (r() - .5) * .5) / n, q = way(u), a = (u * 2 - 1) * 2.25; q[1] += lift; d.set(Math.sin(a) + (r() - .5) * .5, down + (r() - .5) * .35, -Math.cos(a) + (r() - .5) * .3).normalize(); lock(q, d, len * (.8 + r() * .45), .036 + r() * .012, (layer + (r() < .3 ? 1 : 0)) % 3); }
  P.forEach((p, k) => out.push(['chest', wool(geo(p, I[k])), FUR[k], here()]));
  for (const x of [-1, 1]) { const q = way(x > 0 ? 1 : 0), m = here().makeRotationX(Math.PI / 2 - .35).setPosition(q[0], q[1] - .02, q[2] + .035); out.push(['chest', new THREE.CylinderGeometry(.034, .038, .016, 12), GOLD, m], ['chest', new THREE.CylinderGeometry(.017, .02, .02, 8), 'team', m.clone()]); } // the clasps
  return out;
}

// ---------- the sword ----------
/** A broad blade with a groove down the middle: [silver edges, dark groove]. */
function broad(y, len, w, th) {
  const p = [], ix = [], q = [], iq = []; const R = [[0, 1], [.06, .9], [.55, .84], [.84, .74], [1, 0]];
  for (const s of [1, -1]) { const o = p.length / 3; for (const [t, k] of R) { const h = y + len * t; p.push(-w * k, h, 0, -w * .3 * k, h, th * s * (k ? 1 : 0), w * .3 * k, h, th * s * (k ? 1 : 0), w * k, h, 0); } for (let i = 0; i + 1 < R.length; i++) for (let e = 0; e < 3; e++) { const a = o + i * 4 + e, b = a + 1, c = a + 4, d = c + 1; if (s > 0) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); } const v = q.length / 3; for (const [t, k] of [[0, 1], [.62, .8], [.72, 0]]) q.push(-w * .24 * k, y + len * t, (th + .0025) * s, w * .24 * k, y + len * t, (th + .0025) * s); if (s > 0) iq.push(v, v + 1, v + 2, v + 1, v + 3, v + 2, v + 2, v + 3, v + 4); else iq.push(v, v + 2, v + 1, v + 1, v + 2, v + 3, v + 2, v + 4, v + 3); }
  const flat = geo(p, ix).toNonIndexed(); flat.computeVertexNormals(); flat.setIndex([...Array(flat.attributes.position.count).keys()]); return [flat, geo(q, iq)];
}
function kingsword(steel) {
  const [edge, groove] = broad(.21, 1.24, .056, .014), at = (x, y, z, rz = 0) => new THREE.Matrix4().makeRotationZ(rz).setPosition(x, y, z), h = (g, c, m = here()) => ['handslotr', g, c, m];
  const out = [h(edge, steel), h(groove, IRON), h(new THREE.CylinderGeometry(.021, .025, .3, 8), 0x1d1512, at(0, .03, 0)), h(new THREE.CylinderGeometry(.026, .026, .012, 8), GOLD, at(0, .03, 0)), h(new THREE.CylinderGeometry(.036, .036, .03, 10).rotateX(Math.PI / 2), GOLD, at(0, -.145, 0)), h(new THREE.OctahedronGeometry(.022).scale(1, 1, 1.05), 'team', at(0, -.145, 0)), h(new THREE.BoxGeometry(.085, .06, .046), GOLD, at(0, .195, 0)), h(new THREE.OctahedronGeometry(.02).scale(1, 1.3, 1.5), 'team', at(0, .198, 0))];
  for (const s of [-1, 1]) out.push(h(new THREE.CylinderGeometry(.013, .02, .15, 6), GOLD, at(s * .108, .205, 0, s * -1.45)), h(new THREE.CylinderGeometry(.017, .013, .055, 6), GOLD, at(s * .196, .228, 0, s * -.85)), h(new THREE.SphereGeometry(.017, 6, 5), GOLD, at(s * .216, .247, 0)));
  return out;
}

// ---------- the Wizard: a deep hood with burning eyes, a cowl, a silver beard and a staff that carries a star ----------
const STAR = 0x7fe4ff, SILVER = [0xa9b2bf, 0x808b9b], DUSK = 0x171a26; // (STAR shines by itself, day and night: `shine`)
/** Marks a shape that shines by itself (see patch in anim.js). */
export const shine = g => { g.userData.glow = 1; return g; };
/** A sheet of cloth through rows of points, seen from outside (o) or from inside. */
export const sheet = (rows, o) => { const n = rows[0].length, ix = []; for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) { const a = j * n + i, b = a + 1, c = a + n, d = c + 1; if (o) ix.push(a, b, c, b, d, c); else ix.push(a, c, b, b, c, d); } return wool(geo(rows.flat(2), ix)); };
/** A flat band of gold along a row of points, a little proud of the cloth on both sides. */
export const band = (row, off, w) => { const p = [], ix = []; row.forEach((v, i) => { const q = off(v, i), r = [0, 1, 2].map(k => q[k] - v[k]), l = Math.hypot(...r) || 1; p.push(v[0] - r[0] / l * .004, v[1] - r[1] / l * .004, v[2] - r[2] / l * .004, v[0] + r[0] / l * w, v[1] + r[1] / l * w, v[2] + r[2] / l * w); if (i) { const a = i * 2; ix.push(a - 2, a - 1, a, a - 1, a + 1, a, a - 2, a, a - 1, a - 1, a, a + 1); } }); const g = geo(p, ix).toNonIndexed(); g.computeVertexNormals(); g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
const ARCH = [[-.8, -1], [-.93, -.62], [-1, -.2], [-.98, .22], [-.84, .6], [-.52, .88], [0, 1], [.52, .88], [.84, .6], [.98, .22], [1, -.2], [.93, -.62], [.8, -1]]; // the opening of the hood, from collar to collar
const HOOD = [[.172, .112, .238, -.115, .085], [.168, .134, .262, -.13, .085], [.1, .15, .286, -.135, .06], [.01, .156, .289, -.14, .02], [-.08, .15, .266, -.14, -.01], [-.15, .126, .214, -.14, -.02], [-.2, .086, .13, -.14, -.01], [-.222, .035, .03, -.14, 0]]; // from the brim to the back of the head: z, half its width, its top, its foot, how far the foot lies behind the top
const ring = ([z, w, top, foot, lean], grow = 0) => ARCH.map(([x, y]) => { const m = (top + foot) / 2, h = (top - foot) / 2 + grow; return [x * (w + grow), m + y * h, z - lean * (1 - y) / 2 + (Math.abs(x) < .1 && y > 0 ? .012 : 0)]; });
function hood() {
  const out = [], rows = HOOD.map(r => ring(r)), H = (g, c, m = here()) => out.push(['head', g, c, m]);
  H(sheet(rows, true), 'team-'); H(sheet(HOOD.map(r => ring(r, -.007)), false), VOID); // the cloth, and the dark inside it
  H(band(rows[0], (v, i) => rows[1][i], .024), GOLD);
  for (const s of [-1, 1]) H(shine(new THREE.OctahedronGeometry(.0135).scale(1.5, .62, .7).rotateZ(s * .3)), STAR, here().setPosition(s * .034, .083, .118));
  H(new THREE.OctahedronGeometry(.024).scale(.8, 1.25, .5), GOLD, here().setPosition(0, .243, .184)); H(shine(new THREE.OctahedronGeometry(.0165).scale(.8, 1.25, .8)), STAR, here().setPosition(0, .243, .19));
  // the beard: locks of silver hair from cheek to cheek, longest at the chin
  const P = [[], []], I = [[], []], f = new THREE.Vector3(), e = new THREE.Vector3();
  for (let i = 0; i < 9; i++) { const u = (i - 4) / 4, k = i % 2, len = .3 - .17 * Math.abs(u) ** 1.3 - k * .05, a = [u * .07, .02 + .05 * u * u, .122 - .05 * u * u], t = [u * .055, a[1] - len, a[2] + .115 - .05 * Math.abs(u)], w = .025, o = P[k].length / 3; e.set(1, 0, -u * .7).normalize(); f.set(u * .7, 0, 1).normalize(); for (const [q, r] of [[0, .8], [.45, 1]]) for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) P[k].push(a[0] + (t[0] - a[0]) * q + (e.x * x + f.x * z) * w * r, a[1] + (t[1] - a[1]) * q, a[2] + (t[2] - a[2]) * q + .03 * Math.sin(q * 3) + (e.z * x + f.z * z) * w * r); P[k].push(...t); for (let c = 0; c < 4; c++) { const d = (c + 1) % 4; I[k].push(o + c, o + c + 4, o + d, o + d, o + c + 4, o + d + 4, o + c + 4, o + 8, o + d + 4); } }
  P.forEach((p, k) => { const g = geo(p, I[k]).toNonIndexed(); g.computeVertexNormals(); g.setIndex([...Array(g.attributes.position.count).keys()]); H(wool(g), SILVER[k]); });
  return out;
}
/** The cowl: cloth in folds round his neck and shoulders, with a hem of gold and a clasp that shines. */
function cowl() {
  const n = 28, R = [[.1, .095, .235], [.145, .13, .24], [.195, .15, .2], [.225, .165, .13], [.24, .175, .05]], rows = R.map(([x, z, y], j) => [...Array(n + 1)].map((_, i) => { const a = i / n * Math.PI * 2 - Math.PI, c = Math.cos(a), s = Math.sin(a), f = 1 + (j / 4) * .055 * Math.cos(a * 9), tip = j === 4 ? .07 * Math.max(0, c) ** 3 + .1 * Math.max(0, -c) ** 3 : 0; return [s * x * f, y - tip - (4 - j) * .02 * Math.max(0, c) ** 2 - (j === 4 ? .012 * Math.cos(a * 9) : 0), (c > 0 ? .02 : -.045) + c * z * f]; }));
  const last = rows[4], c = last[n >> 1];
  return [['chest', sheet(rows, false), 'team-', here()], ['chest', sheet(rows.map(r => r.map(([x, y, z]) => [x * .97, y - .006, z * .97])), true), DUSK, here()], ['chest', band(last, (v, i) => rows[3][i], .024), GOLD, here()],
    ['chest', new THREE.OctahedronGeometry(.046).scale(.8, 1.1, .4), GOLD, here().setPosition(0, .1, c[2] + .004)], ['chest', shine(new THREE.OctahedronGeometry(.031).scale(.8, 1.15, .7)), STAR, here().setPosition(0, .1, c[2] + .014)]];
}
/** The staff: dark wood bound in gold, two horns of gold at its head, and between them a crystal with splinters round it. */
function archstaff() {
  const WOOD = 0x2a1d16, out = [], h = (g, c, m = here()) => out.push(['handslotl', g, c, m]), at = (x, y, z, rz = 0, ry = 0) => new THREE.Matrix4().makeRotationY(ry).multiply(new THREE.Matrix4().makeRotationZ(rz)).setPosition(x, y, z);
  h(new THREE.CylinderGeometry(.021, .018, 1.72, 7), WOOD, at(0, -.2, 0)); h(new THREE.ConeGeometry(.02, .1, 7).rotateX(Math.PI), GOLD, at(0, -1.08, 0));
  for (const y of [-.98, -.14, .14, .6]) h(new THREE.CylinderGeometry(.026, .026, .022, 8), GOLD, at(0, y, 0)); h(new THREE.CylinderGeometry(.045, .024, .075, 8), GOLD, at(0, .665, 0));
  const horn = new THREE.CatmullRomCurve3([[.02, .68], [.1, .73], [.142, .83], [.118, .94], [.05, 1.03]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  for (let i = 0; i < 3; i++) { const g = new THREE.TubeGeometry(horn, 9, .017, 5), P = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3(); for (let j = 0; j < P.count; j++) { const t = (j / 6 | 0) / 9; horn.getPointAt(Math.min(1, t), c); v.fromBufferAttribute(P, j).sub(c).multiplyScalar(1.15 - t * 1.1).add(c); P.setXYZ(j, v.x, v.y, v.z); } h(g, GOLD, at(0, 0, 0, 0, i * 2.094)); }
  h(shine(new THREE.OctahedronGeometry(.062).scale(.8, 1.75, .8)), STAR, at(0, .87, 0)); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 1.05; h(shine(new THREE.OctahedronGeometry(.017).scale(.7, 1.7, .7)), STAR, at(Math.sin(a) * .088, .82 + i * .055, Math.cos(a) * .088, .3)); }
  return out;
}

// ---------- the villains of the campaign: nobody may take them for one more Commander ----------
const EMBER = 0xff3b1c, SUNGOLD = 0xe8b54a;
/** A horn: a tube along these points that ends in a tip. */
export const horn = (pts, r) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = 10, g = new THREE.TubeGeometry(c, n, r, 6), P = g.attributes.position, v = new THREE.Vector3(), o = new THREE.Vector3(); for (let j = 0; j < P.count; j++) { const t = (j / 7 | 0) / n; c.getPointAt(Math.min(1, t), o); v.fromBufferAttribute(P, j).sub(o).multiplyScalar(1.04 - t).add(o); P.setXYZ(j, v.x, v.y, v.z); } g.computeVertexNormals(); return g; };
export const repaint = (list, dye) => list.map(([b, g, c, m]) => [b, g, dye.has(c) ? dye.get(c) : c, m]);
/** The Black Knight: the closed helm in soot and dull iron, two bull's horns, and a glow behind the slit. */
function dreadhelm() {
  const out = repaint(helm().filter(p => p[2] !== 'team' && p[2] !== 'team-'), new Map([[IRON, SOOT], [GOLD, DULL]]));
  for (const s of [-1, 1]) {
    out.push(['head', horn([[s * .1, .16, .01], [s * .2, .17, .02], [s * .29, .25, .05], [s * .3, .38, .1], [s * .25, .47, .15]], .034), 0x2b2622, here()], ['head', new THREE.CylinderGeometry(.043, .046, .03, 9).rotateZ(Math.PI / 2), DULL, here().setPosition(s * .115, .162, .01)]);
    const e = shell(.3, 2.55, -.006); out.push(['head', shine(new THREE.OctahedronGeometry(.017).scale(1.7, .55, .6).rotateZ(s * .28)), EMBER, here().setPosition(e.x * s, e.y, e.z)]);
  }
  return out;
}
/** His sword: a dark blade with a seam of embers down the middle. */
const darksword = () => { const out = repaint(kingsword(0x3c3f49), new Map([[GOLD, DULL], [IRON, EMBER]])); shine(out[1][1]); return out; };
/** The Warlord: the same closed helm under a crown of gold spikes. */
function warhelm() {
  const out = helm(); for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, s = i ? 1 : 1.5, q = shell(Math.min(a, Math.PI * 2 - a), 4.5, .006), x = a > Math.PI ? -q.x : q.x; out.push(['head', new THREE.ConeGeometry(.02, .1 * s, 4).translate(0, .05 * s, 0), GOLD, here().makeRotationFromEuler(new THREE.Euler(Math.cos(a) * .22, 0, -Math.sin(a) * .22)).setPosition(x, q.y, q.z)]); }
  return out;
}
/** The Admiral: a comb of gold on the helmet, a high collar behind it, gold on both shoulders and a short cloak down the back. (In the bones of the Captain's suit.) */
function admiral() {
  const out = [], C = (g, c, m = here()) => out.push(['chest', g, c, m]), H = (g, c, m = here()) => out.push(['head', g, c, m]);
  for (const [x, h, l] of [[0, .2, .34], [-.055, .12, .26], [.055, .12, .26]]) { const g = new THREE.CylinderGeometry(.001, l / 2, h, 3, 1).scale(.09, 1, 1).translate(0, h / 2, 0); H(g, SUNGOLD, here().makeRotationX(-.35).setPosition(x, .25, -.02)); }
  const n = 9, col = [[], []]; for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 2.5, s = Math.sin(a), c = Math.cos(a), t = .2 + .1 * c; for (const [k, r, y] of [[0, .27, .3], [1, .35, .3 + t + .1]]) col[k].push([s * r, y, -.06 - c * r * .8]); }
  C(sheet([col[1], col[0]], true), 'team-'); C(sheet([col[1], col[0]], false), SOOT); C(band(col[1], (v, i) => col[0][i], .03), SUNGOLD);
  const R = [[.29, .34, -.33], [.34, .12, -.42], [.38, -.12, -.47], [.42, -.38, -.52], [.44, -.62, -.56]], m = 14, rows = R.map(([w, y, z], j) => [...Array(m + 1)].map((_, i) => { const u = i / m * 2 - 1; return [u * w, y - (j === 4 ? .05 * (1 - u * u) : 0), z + .07 * u * u + Math.cos(u * 11) * .013 * j]; }));
  C(sheet(rows, false), 'team'); C(sheet(rows.map(r => r.map(([x, y, z]) => [x, y, z + .008])), true), 'team-'); C(band(rows[4], (v, i) => rows[3][i], .035), SUNGOLD);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) C(new THREE.BoxGeometry(.16 - i * .03, .018, .3 - i * .05), SUNGOLD, here().makeRotationZ(-s * .28).setPosition(s * (.37 + i * .012), .49 + i * .022, 0));
  return out;
}

/** The pieces, for GEAR in anim.js. */
export const REGALIA = { helm, mantle, kingsword: () => kingsword(0xd6dbe1), hood, cowl, archstaff, dreadhelm, darksword, warhelm, admiral };
