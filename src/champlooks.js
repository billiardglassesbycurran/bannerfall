// What the five power heroes wear and carry (champions.js has their rules, KINDS in anim.js their bodies and moves). Each must be known from high above by
// his outline alone: wings of light, a wall of iron with a crest from shoulder to shoulder, a broad hat with lights, horns and an axe as wide as a man, two
// long pennants in the wind. Pieces as in regalia.js: [slot, shape, colour, place] in metres. Our own designs, made here, from nobody's pictures.
import * as THREE from 'three';
import { GOLD, IRON, SOOT, DULL, VOID, here, geo, wool, shine, sheet, band, horn, helm, mantle, repaint } from './regalia.js';

const SUN = 0xd08a10, IVORY = 0xdcd6c8, EMBER = 0xb84202, LAVA = 0xa82402, STORM = 0x5cc4ff, SKY = 0xbfeaff, LACQUER = 0x7d1712, HAFT = 0x3a2417;
const E3 = new THREE.Euler(), at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(E3.set(rx, ry, rz)).setPosition(x, y, z);
const flat = g => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); f.setIndex([...Array(f.attributes.position.count).keys()]); return f; };
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), rod = (r0, r1, h, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n), gem = (r, x = 1, y = 1, z = 1) => new THREE.OctahedronGeometry(r).scale(x, y, z);
/** A thin plate with sharp edges from an outline of points [x, y], thickest in its middle. */
function plate(pts, th) {
  let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; } const p = [], ix = [], n = pts.length;
  for (const s of [1, -1]) { const o = p.length / 3; p.push(cx, cy, th * s); for (const [x, y] of pts) p.push(x, y, 0); for (let i = 0; i < n; i++) { const a = o + 1 + i, b = o + 1 + (i + 1) % n; if (s > 0) ix.push(o, a, b); else ix.push(o, b, a); } }
  return flat(geo(p, ix));
}
/** A long narrow strip of cloth through points, w wide at its start and k * w at its end, seen from both sides. */
function ribbon(pts, w, k, colour, slot = 'chest', side = [1, 0, 0]) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = 9, rows = [...Array(n + 1)].map((_, i) => { const t = i / n, v = c.getPointAt(t), h = w * (1 + (k - 1) * t) / 2; return [[v.x - side[0] * h, v.y - side[1] * h, v.z - side[2] * h], [v.x + side[0] * h, v.y + side[1] * h, v.z + side[2] * h]]; });
  return [[slot, sheet(rows, true), colour, here()], [slot, sheet(rows.map(r => r.map(([x, y, z]) => [x + .002, y, z + .002])), false), colour, here()]];
}

// ---------- the Dawnwarden: ivory and gold, wings on the helm and the morning sun behind it ----------
function dawnhelm() {
  const out = repaint(helm().filter(p => p[2] !== 'team-' && !(p[2] === 'team' && p[1].userData.cloth)), new Map([[IRON, IVORY], ['team', SUN]])), H = (g, c, m = here()) => out.push(['head', g, c, m]);
  for (const s of [-1, 1]) { // six feathers a side, fanned out from the temple: up, out and back
    for (let i = 0; i < 6; i++) { const l = .4 - i * .045, a = .3 + i * .27, w = 1 - i * .06, g = plate([[-.02 * w, 0], [-.042 * w, l * .5], [-.02, l * .92], [.008, l], [.036 * w, l * .72], [.03 * w, l * .15]], .008); H(g, i % 2 ? GOLD : IVORY, at(s * (.128 + i * .004), .1 + .03 - i * .014, -.02 - i * .012, 0, s * .75, 0).multiply(at(0, 0, 0, 0, 0, -s * a))); }
    H(new THREE.SphereGeometry(.036, 9, 7).scale(.55, 1, 1), GOLD, at(s * .137, .125, .005));
  }
  // the sun behind his head: a ring of light with rays
  const ring = shine(new THREE.TorusGeometry(.215, .0105, 6, 30)); H(ring, SUN, at(0, .2, -.19, -.12)); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; if (Math.abs(a - Math.PI * 1.5) < .5) continue; const r = i % 2 ? .3 : .335; H(shine(gem(.021, .62, (r - .225) / .036, .5)), SUN, at(0, .2, -.19, -.12).multiply(at(Math.cos(a) * (r + .225) / 2, Math.sin(a) * (r + .225) / 2, 0, 0, 0, a - Math.PI / 2))); }
  return out;
}
function dawnplate() { // round pauldrons with gold rims, a sun on the chest
  const out = [], C = (g, c, m = here()) => out.push(['chest', g, c, m]);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const r = .118 - i * .008, m = at(s * (.205 + i * .035), .205 - i * .058, -.02, 0, 0, -s * (.35 + i * .3)); C(new THREE.SphereGeometry(r, 14, 6, 0, Math.PI * 2, 0, Math.PI * .36).scale(1.12, .8, 1.16), IVORY, m); C(new THREE.CircleGeometry(r * Math.sin(Math.PI * .36), 16).rotateX(Math.PI / 2).scale(1.12, 1, 1.16).translate(0, r * .8 * Math.cos(Math.PI * .36) + .012, 0), SOOT, m.clone()); C(new THREE.TorusGeometry(r * Math.sin(Math.PI * .36), .0085, 5, 20).rotateX(Math.PI / 2).scale(1.12, 1, 1.16).translate(0, r * .8 * Math.cos(Math.PI * .36), 0), GOLD, m.clone()); }
  C(rod(.062, .062, .016, 16).rotateX(Math.PI / 2), GOLD, at(0, .05, .176, -.1)); C(shine(new THREE.SphereGeometry(.036, 10, 7).scale(1, 1, .5)), SUN, at(0, .05, .184, -.1)); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; C(gem(.017, .6, 2, .4), GOLD, at(Math.sin(a) * .076, .05 + Math.cos(a) * .076, .176 - Math.cos(a) * .008, 0, 0, -a)); }
  return out;
}
function sunmace() {
  const out = [], h = (g, c, m) => out.push(['handslotr', g, c, m]); h(rod(.018, .021, .78), IVORY, at(0, .24, 0)); h(rod(.026, .026, .16), HAFT, at(0, .01, 0)); for (const y of [-.1, .1, .3, .5]) h(rod(.028, .028, .02), GOLD, at(0, y, 0)); h(gem(.032), SUN, at(0, -.15, 0));
  h(shine(new THREE.SphereGeometry(.078, 14, 10)), SUN, at(0, .73, 0)); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; h(plate([[.045, -.13], [.1, -.07], [.142, 0], [.1, .075], [.05, .15], [.062, 0]], .01), GOLD, at(0, .73, 0, 0, a, 0)); } h(new THREE.ConeGeometry(.026, .13, 6), GOLD, at(0, .9, 0)); return out;
}

// ---------- the Hammerlord: plates over plates, a crest from shoulder to shoulder, a hammer like an anvil ----------
function ironcrest() {
  const out = [], H = (g, c, m = here()) => out.push(['head', g, c, m]); const n = 15; // the crest stands across the helm, not along it
  for (const k of [0, 1]) { const p = [], ix = []; for (let i = 0; i <= n; i++) { const a = -1.42 + 2.84 * i / n, r0 = .15, r1 = (i + k) % 2 ? .335 : .365, w = .03; for (const [r, z] of [[r0, -w], [r1, -w * .5], [r1, w * .5], [r0, w]]) p.push(Math.sin(a) * r * 1.02, .12 + Math.cos(a) * r, z - .012); if (i % 2 === k && i < n) for (let e = 0; e < 3; e++) { const q = i * 4 + e; ix.push(q, q + 1, q + 4, q + 1, q + 5, q + 4); } } H(wool(flat(geo(p, ix))), k ? 'team-' : 'team'); }
  H(new THREE.TorusGeometry(.158, .017, 5, 22, 2.9).rotateZ(Math.PI / 2 - 1.45), GOLD, at(0, .118, -.012)); for (const s of [-1, 1]) H(horn([[s * .135, .1, .03], [s * .185, .09, .1], [s * .17, .11, .2]], .022), DULL);
  for (const s of [-1, 1]) H(shine(gem(.0145, 1.9, .6, .7)), LAVA, at(s * .042, .095, .182)); H(wool(box(.13, .3, .02)), VOID, at(0, .06, .165)); return out;
}
function bulwark() { // shoulders like a gatehouse, a furnace in the breastplate
  const out = [], C = (g, c, m = here()) => out.push(['chest', g, c, m]);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) { const r = .225 - i * .014, a0 = -.55 + i * .55, a1 = a0 + .86, z = .36 - i * .035, p = [], arc = (q, a) => [s * (.215 + Math.sin(a) * q * 1.08), .175 + Math.cos(a) * q]; for (let k = 0; k <= 5; k++) p.push(arc(r, a0 + (a1 - a0) * k / 5)); for (let k = 5; k >= 0; k--) p.push(arc(r - .035, a0 + (a1 - a0) * k / 5)); const ex = q => new THREE.ExtrudeGeometry(new THREE.Shape(q.map(v => new THREE.Vector2(...v))), { depth: 1, bevelEnabled: false }).translate(0, 0, -.5); C(ex(p).scale(1, 1, z), i % 2 ? SOOT : IRON, at(0, 0, -.015)); C(ex([arc(r + .009, a1 - .11), arc(r + .009, a1 + .02), arc(r - .042, a1 + .02), arc(r - .042, a1 - .11)]).scale(1, 1, z + .014), GOLD, at(0, 0, -.015)); /* lames bent over the shoulder, one under the other */ }
    for (const z of [-.09, 0, .09]) C(new THREE.ConeGeometry(.03, .19, 5), DULL, at(s * .27, .46, z - .015, z * 2.2, 0, -s * .3));
  }
  C(plate([[-.13, .12], [0, .17], [.13, .12], [.1, -.05], [0, -.15], [-.1, -.05]], .03), SOOT, at(0, .06, .215, -.1)); C(shine(gem(.045, .8, 1.35, .5)), LAVA, at(0, .07, .24, -.1)); for (const s of [-1, 1]) C(gem(.024, .7, 2.8, .5), GOLD, at(s * .062, .07, .234, -.1, 0, s * .22)); return out;
}
function warhammer() {
  const out = [], h = (g, c, m) => out.push(['handslotr', g, c, m]); h(rod(.022, .025, 1.45), HAFT, at(0, .42, 0)); for (const y of [-.24, .16, .55, .84]) h(rod(.031, .031, .035), GOLD, at(0, y, 0)); h(gem(.045, 1, 1.4, 1), DULL, at(0, -.33, 0));
  const Y = 1.12; h(box(.13, .19, .36), IRON, at(0, Y, 0)); for (const s of [-1, 1]) { h(rod(.128, .1, .085, 8).rotateX(s * Math.PI / 2), SOOT, at(0, Y, s * .222)); h(rod(.135, .135, .026, 8).rotateX(Math.PI / 2), GOLD, at(0, Y, s * .182)); h(shine(rod(.062, .062, .012, 8).rotateX(Math.PI / 2)), LAVA, at(0, Y, s * .268)); h(shine(box(.008, .028, .22)), LAVA, at(s * .067, Y, 0)); }
  h(new THREE.ConeGeometry(.042, .19, 4), DULL, at(0, Y + .185, 0)); return out;
}

// ---------- the Emberdancer: a broad hat hung with lights, a veil, two curved blades with burning edges ----------
function lanternhat() {
  const out = [], H = (g, c, m = here()) => out.push(['head', g, c, m]), R = .37, Y = .155, tip = .235;
  const cone = (r, y0, h, o) => { const n = 20, rows = [0, .35, .7, 1].map(t => [...Array(n + 1)].map((_, i) => { const a = i / n * Math.PI * 2; return [Math.sin(a) * r * t, y0 + h * (1 - t) ** 1.25 + (t === 1 ? .008 * Math.cos(a * 10) : 0), Math.cos(a) * r * t]; })); return sheet(rows, o); };
  H(cone(R, Y, tip, false), 'team', at(0, 0, 0, .06)); H(cone(R - .004, Y - .012, tip - .012, true), LACQUER, at(0, 0, 0, .06)); H(new THREE.TorusGeometry(R, .011, 5, 30).rotateX(Math.PI / 2), GOLD, at(0, Y, 0, .06)); H(new THREE.TorusGeometry(R * .55, .0075, 4, 24).rotateX(Math.PI / 2), LACQUER, at(0, Y + tip * .4, 0, .06)); H(gem(.03, .8, 1.7, .8), GOLD, at(0, Y + tip + .03, .02));
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + .52, x = Math.sin(a) * R * .97, z = Math.cos(a) * R * .97, y = Y - z * .06; H(rod(.003, .003, .05, 4), HAFT, at(x, y - .03, z)); H(shine(new THREE.SphereGeometry(.024, 8, 6).scale(1, 1.2, 1)), EMBER, at(x, y - .078, z)); H(rod(.013, .013, .01, 6), GOLD, at(x, y - .047, z)); }
  const n = 9, veil = [[.11, .068], [.112, .02], [.1, -.05], [.09, -.12]].map(([r, y], j) => [...Array(n + 1)].map((_, i) => { const a = (i / n - .5) * 2.7; return [Math.sin(a) * (r - .008 * j), y - (j === 3 ? .05 * Math.cos(a) : 0), .02 + Math.cos(a) * (r + .018)]; })); H(sheet(veil, false), LACQUER); H(sheet(veil.map(r => r.map(([x, y, z]) => [x * .97, y, z - .004])), true), VOID); return out;
}
function silks() { // a gold collar, a sash across the chest and two long tails of silk flying behind
  const out = [], C = (g, c, m = here()) => out.push(['chest', g, c, m]), n = 22, rows = [[.1, .25, .115], [.17, .235, .165], [.235, .165, .2]].map(([x, y, z]) => [...Array(n + 1)].map((_, i) => { const a = i / n * Math.PI * 2 - Math.PI, c = Math.cos(a); return [Math.sin(a) * x, y - .045 * Math.max(0, c) ** 2 + .008 * Math.cos(a * 11), -.02 + c * z]; }));
  C(sheet(rows, false), LACQUER); C(sheet(rows.map(r => r.map(([x, y, z]) => [x * .98, y - .005, z * .98])), true), LACQUER); C(band(rows[2], (v, i) => rows[1][i], .02), GOLD); C(shine(gem(.03, .8, 1.2, .5)), EMBER, at(0, .1, .19));
  for (const s of [-1, 1]) out.push(...ribbon([[s * .09, .19, -.15], [s * .15, .06, -.32], [s * .23, -.05, -.55], [s * .22, -.24, -.74], [s * .33, -.32, -1.0]], .1, .55, s > 0 ? 'team' : 'team-')); return out;
}
/** A curved blade 0.8 m long: dark steel, its outer edge a line of fire. */
function emberblade(slot) {
  const out = [], k = slot === 'handslotl' ? 1.4 : 1, h = (g, c, m = here()) => out.push([slot, g, c, m]), n = 9, C = t => [.17 * t * t * k, .1 + .8 * t], p = [], f = []; // (heavy() in anim.js broadens what the right hand holds; the left one is made as broad here)
  for (let i = 0; i <= n; i++) { const t = i / n, [x, y] = C(t), w = (.034 + .02 * Math.sin(t * 2.6)) * (t > .8 ? (1 - t) / .2 : 1) * k; p.push([x - w, y, x + w * .5]); f.push([x + w * .5, y, x + w * 1.05 + .001]); }
  const strip = L => { const v = [], ix = []; for (const s of [1, -1]) { const o = v.length / 3; L.forEach(([a, y, b]) => v.push(a, y, .009 * s * k, b, y, .002 * s)); for (let i = 0; i < n; i++) { const q = o + i * 2; if (s > 0) ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); else ix.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } } return flat(geo(v, ix)); };
  h(strip(p), 0x4a4650); h(strip(f), EMBER); shine(out[1][1]); h(rod(.019, .021, .17), LACQUER, at(0, .01, 0)); h(rod(.055 * k, .055 * k, .016, 12), GOLD, at(0, .1, 0)); h(gem(.026), GOLD, at(0, -.09, 0)); return out;
}

// ---------- the Thunderaxe: horns, a wolf's fur, runes that burn blue ----------
function stormhelm() {
  const out = [], H = (g, c, m = here()) => out.push(['head', g, c, m]); H(new THREE.SphereGeometry(.156, 18, 9, 0, Math.PI * 2, 0, Math.PI * .52).scale(1, 1.1, 1.16), IRON, at(0, .122, .012)); H(new THREE.TorusGeometry(.158, .017, 5, 24).rotateX(Math.PI / 2).scale(1, 1, 1.16), GOLD, at(0, .117, .012)); H(new THREE.TorusGeometry(.171, .012, 4, 18, Math.PI).scale(1.05, 1, 1).rotateY(Math.PI / 2), GOLD, at(0, .122, .012));
  H(new THREE.CylinderGeometry(.153, .143, .1, 14, 1, true, -1.15, 2.3).scale(1, 1, 1.16), IRON, at(0, .072, .012)); H(plate([[-.017, .06], [.017, .06], [.024, -.03], [0, -.075], [-.024, -.03]], .016), GOLD, at(0, .07, .192)); for (const s of [-1, 1]) { H(plate([[-.05, .004], [.05, .012], [.052, -.006], [-.05, -.018]].map(([x, y]) => [x * s, y]), .02), GOLD, at(s * .068, .098, .176, 0, s * .4, s * .2)); H(plate([[-.032, -.006], [.03, .012], [.032, -.006], [-.02, -.013]].map(([x, y]) => [x * s, y]), .008), VOID, at(s * .06, .072, .177, 0, s * .36)); H(shine(plate([[-.024, -.005], [.022, .007], [.023, -.003], [-.015, -.009]].map(([x, y]) => [x * s, y]), .01)), STORM, at(s * .06, .072, .179, 0, s * .36));
    H(horn([[s * .12, .16, 0], [s * .24, .15, .02], [s * .33, .24, .05], [s * .335, .39, .04], [s * .27, .52, -.02]], .046), 0xd9cdb2); H(rod(.053, .058, .045, 10).rotateZ(Math.PI / 2), GOLD, at(s * .135, .16, 0)); H(rod(.047, .049, .02, 10).rotateZ(Math.PI / 2 - s * .25), GOLD, at(s * .215, .15, .015)); }
  // a braided beard down to the chest
  for (let i = 0; i < 13; i++) { const u = (i % 7 - 3) / 3 * (i > 6 ? .75 : 1), b = i > 6 ? .018 : 0, l = 1 - Math.abs(u) ** 1.6; H(wool(horn([[u * .086, .035 - .035 * l, .095 + .035 * l + b], [u * .08, -.05, .115 + .04 * l + b], [u * .05, -.13 - .05 * l, .135 + .03 * l + b], [u * .018, -.2 - .13 * l, .15 + b]], .024)), [0x6e3a18, 0x8a4c22, 0x5a2e12][i % 3]); } for (const s of [-1, 1]) H(wool(horn([[0, .02, .158], [s * .045, .005, .152], [s * .085, -.05, .13]], .016)), 0x8a4c22);
  H(rod(.026, .03, .032, 8), GOLD, at(0, -.225, .165)); return out;
}
function runeaxe() {
  const out = [], h = (g, c, m = here()) => out.push(['handslotr', g, c, m]), Y = .98; h(rod(.02, .024, 1.42), HAFT, at(0, .4, 0)); for (const y of [-.25, .2, .5, .78]) h(rod(.029, .029, .03), GOLD, at(0, y, 0)); h(gem(.04, 1, 1.4, 1), IRON, at(0, -.35, 0)); h(box(.075, .2, .1), IRON, at(0, Y, 0)); h(new THREE.ConeGeometry(.03, .19, 5), DULL, at(0, Y + .19, 0));
  for (const s of [-1, 1]) { const m = at(0, Y, 0, 0, s > 0 ? -Math.PI / 2 : Math.PI / 2, 0), g = plate([[.03, -.055], [.12, -.1], [.2, -.235], [.262, -.12], [.28, 0], [.262, .12], [.2, .235], [.12, .1], [.03, .055]], .024); h(g, 0x59616e, m); h(plate([[.2, -.235], [.262, -.12], [.28, 0], [.262, .12], [.2, .235], [.232, .1], [.242, 0], [.232, -.1]], .013), 0xdfe6ee, m.clone()); // (edge)
    for (const q of [-1, 1]) { h(shine(box(.012, .13, .006)), STORM, m.clone().multiply(at(.135, 0, q * .021))); for (const e of [-1, 1]) h(shine(box(.011, .07, .006)), STORM, m.clone().multiply(at(.155, e * .04, q * .02, 0, 0, e * .8))); } }
  return out;
}

/** The fur, and a harness of broad straps with a rune in its boss. */
function wolfpelt() {
  const out = mantle().filter(p => p[2] !== GOLD && p[2] !== 'team').map(([b, g, c, m]) => [b, g, c, at(0, -.035, .02).multiply(m)]), C = (g, c, m) => out.push(['chest', g, c, m]);
  for (const s of [-1, 1]) { out.push(...ribbon([[s * .17, .25, .03], [s * .15, .2, .135], [s * .07, .1, .2], [0, .02, .215]], .055, .9, 0x3a2213, 'chest', [.7, s * .7, 0]), ...ribbon([[0, .02, .215], [s * .1, -.05, .195], [s * .19, -.09, .11], [s * .215, -.1, -.02]], .05, 1, 0x3a2213, 'chest', [.2, 1, 0])); }
  C(rod(.062, .066, .02, 14).rotateX(Math.PI / 2), GOLD, at(0, .02, .22)); C(rod(.045, .045, .02, 12).rotateX(Math.PI / 2), IRON, at(0, .02, .227)); C(shine(box(.01, .055, .006)), STORM, at(0, .02, .239)); for (const s of [-1, 1]) C(shine(box(.01, .035, .006)), STORM, at(s * .01, .028, .239, 0, 0, s * .8)); return out;
}

// ---------- the Galerider: an eagle's plumes, a collar of fur and two long pennants ----------
/** Tufts of fur along a line of places: f(0..1) = [x, y, z, dx, dy, dz] (where, and which way they lie). */
function tufts(slot, f, n, len, w, dyes) {
  const P = dyes.map(() => []), I = dyes.map(() => []), up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(), e = new THREE.Vector3(), q = new THREE.Vector3(); let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) { const [x, y, z, a, b, c] = f((i + .5) / n), k = i % dyes.length, o = P[k].length / 3, l = len * (.75 + r() * .5); d.set(a + (r() - .5) * .5, b + (r() - .5) * .5, c + (r() - .5) * .5).normalize(); e.crossVectors(d, up).normalize().multiplyScalar(w); q.crossVectors(e, d).normalize().multiplyScalar(w * .8); for (const [m, h] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) P[k].push(x + e.x * m + q.x * h, y + e.y * m + q.y * h, z + e.z * m + q.z * h); P[k].push(x + d.x * l, y + d.y * l, z + d.z * l); for (let j = 0; j < 4; j++) I[k].push(o + j, o + (j + 1) % 4, o + 4, o + j, o + 4, o + (j + 1) % 4); }
  return dyes.map((c, k) => [slot, wool(geo(P[k], I[k])), c, here()]);
}
const FOXFUR = [0x6d543a, 0x8f744f, 0x543e2a];
function eaglehelm() {
  const out = [], H = (g, c, m = here()) => out.push(['head', g, c, m]); H(new THREE.SphereGeometry(.136, 14, 8, 0, Math.PI * 2, 0, Math.PI * .5).scale(1, 1.22, 1.1), 0xcfd6dd, at(0, .1, 0)); H(new THREE.ConeGeometry(.03, .15, 7), GOLD, at(0, .33, 0));
  for (const [y, dy, n] of [[.085, -.5, 26], [.115, .1, 26], [.14, .7, 22]]) out.push(...tufts('head', u => { const a = u * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); return [x * .13, y - Math.max(0, -z) * .03, z * .142, x, dy, z]; }, n, .062, .026, FOXFUR));
  H(plate([[-.03, .04], [.03, .04], [.018, -.03], [0, -.065], [-.018, -.03]], .016), GOLD, at(0, .16, .15, .35)); for (const s of [-1, 1]) { H(shine(gem(.01, 1.3, .8, .6)), SKY, at(s * .02, .178, .158)); for (let i = 0; i < 4; i++) { const l = .42 - i * .055; H(plate([[-.014, 0], [-.036, l * .5], [-.02, l * .92], [.006, l], [.034, l * .6], [.016, .05]], .006), i % 2 ? 'team' : 0xf1ece0, at(s * (.1 + i * .01), .2 - i * .025, -.03 - i * .03, -.75 - i * .26, 0, -s * (.34 + i * .1)).multiply(at(0, 0, 0, 0, s * .9, 0))); } }
  return out;
}
function pennants() {
  const out = [], C = (g, c, m = here()) => out.push(['chest', g, c, m]); for (const [r, y, dy, n] of [[1, .235, -.9, 26], [.86, .25, -.1, 24]]) out.push(...tufts('chest', u => { const a = (u - .5) * 5, x = Math.sin(a), z = -Math.cos(a); return [x * .19 * r, y - Math.max(0, z) * .07, -.02 + z * .125 * r, x, dy, z]; }, n, .1, .036, FOXFUR));
  for (const s of [-1, 1]) { const x = s * .15; C(rod(.011, .014, .95, 6), HAFT, at(x + s * .1, .5, -.25, -.22, 0, -s * .2)); C(new THREE.ConeGeometry(.026, .12, 5), GOLD, at(x + s * .2, 1.0, -.36, -.22, 0, -s * .2)); out.push(...ribbon([[x + s * .175, .79, -.32], [x + s * .26, .83, -.55], [x + s * .17, .74, -.82], [x + s * .29, .76, -1.12]], .32, .22, s > 0 ? 'team' : 'team-', 'chest', [s * .25, 1, 0])); }
  return out;
}

/** The pieces, for GEAR in anim.js. */
export const CHAMP_GEAR = { dawnhelm, dawnplate, sunmace, ironcrest, bulwark, warhammer, lanternhat, silks, emberblade: () => emberblade('handslotr'), emberleft: () => emberblade('handslotl'), stormhelm, runeaxe, wolfpelt, eaglehelm, pennants };
