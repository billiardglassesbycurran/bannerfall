// The stone bridge over the river: three low arches between two banks, piers with pointed breakwaters, wedge-shaped stones round every
// arch, a parapet with coping stones and squat pillars, and a cobbled roadway worn by carts. Built once, two draw calls.
// (Where people can walk is not decided here: that is `bridgeAt` in world.js, which also gives the height of the roadway.)
import * as THREE from 'three';
import { Builder, P, M, TEXMAT } from './geo.js';
import { A } from './assets.js';

const STONE = [0x9b958a, 0x8f8a80, 0xa39c8e, 0x88847c, 0x979086], BODY = 0x8d877c, WET = 0x5f5b50, CAP = 0xb3ab9c, MOSS = 0x66743a; for (const k of [...STONE, BODY, WET]) TEXMAT.set(k, 1); // (1 = the photo of a castle wall)
const HALF = 7.35, WIDE = 1.62, PIERS = [-2.45, 2.45], PIER = .46; // half its length, half the roadway, the middle of each pier, half a pier
/** at = { x, z, wl (water level), deck(u) → height of the roadway, u metres from the middle }; it runs from south-west to north-east. */
export function buildBridge(scene, shadows, { x, z, wl, deck }) {
  const b = new Builder(), D = u => deck(Math.max(-6.99, Math.min(6.99, u))), low = wl - 2.6; let s = 71; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const st = () => STONE[r() * STONE.length | 0], out = WIDE + .28, box = (hex, X, Y, Z, w, h, d, rx = 0, ry = 0, rz = 0) => b.add(P.box, hex, X, Y, Z, rx, ry, rz, w, h, d);
  // the arches: [from, to, height of the crown]; the outer ones are lower
  const arches = [[-5.35, PIERS[0] - PIER], [PIERS[0] + PIER, PIERS[1] - PIER], [PIERS[1] + PIER, 5.35]].map(([a, c]) => ({ a, c, m: (a + c) / 2, w: (c - a) / 2, y0: wl - .12, top: Math.min(D(a), D(c), D((a + c) / 2)) - .34 }));
  for (const e of arches) e.h = e.top - e.y0;
  const arc = (e, t, k = 0) => [e.m - Math.cos(t) * (e.w + k), e.y0 + Math.sin(t) * (e.h + k)]; // t from 0 (left foot) to pi
  // the body in one piece: its outline from the side, stretched across the river
  const sh = new THREE.Shape(); sh.moveTo(-HALF, low);
  for (const e of arches) { sh.lineTo(e.a, low); for (let i = 0; i <= 12; i++) sh.lineTo(...arc(e, i / 12 * Math.PI)); sh.lineTo(e.c, low); }
  sh.lineTo(HALF, low); for (let u = HALF; u >= -HALF - .01; u -= HALF / 12) sh.lineTo(u, D(u) - .05);
  b.add(new THREE.ExtrudeGeometry(sh, { depth: out * 2 - .12, bevelEnabled: false, curveSegments: 1 }), BODY, 0, 0, -out + .06);
  for (const side of [-1, 1]) {
    const Z = side * out;
    for (const e of arches) { const n = e.w > 1.6 ? 13 : 9; for (let i = 0; i < n; i++) { const t = (i + .5) / n * Math.PI, [X, Y] = arc(e, t, .13), [X1, Y1] = arc(e, t - .05, .13), [X2, Y2] = arc(e, t + .05, .13), key = i === n >> 1, len = Math.PI * Math.sqrt((e.w * e.w + e.h * e.h) / 2) / n * (.8 + .5 * Math.abs(Math.sin(t)) * (e.w / e.h - 1) * .4); box(key ? 0xb0a898 : st(), X, Y + (key ? .03 : 0), Z - side * .03, len * .94, key ? .36 : .28, .14 + (key ? .05 : 0), 0, 0, Math.atan2(Y2 - Y1, X2 - X1)); } }
    // a band of stone under the parapet, the parapet itself (stones of uneven length), coping stones on top
    for (let u = -HALF; u < HALF - .05;) {
      const w = Math.min(.62 + r() * .5, HALF - u), m = u + w / 2, y = D(m), a = Math.atan2(D(m + .2) - D(m - .2), .4) || 0;
      box(st(), m, y + .2, side * (WIDE + .16), w - .015, .5, .25, 0, 0, a); box(0xaaa294, m, y - .1, Z, w + .02, .1, .16, 0, 0, a); u += w;
    }
    for (let u = -HALF; u < HALF - .05;) { const w = Math.min(.5 + r() * .25, HALF - u), m = u + w / 2, a = Math.atan2(D(m + .2) - D(m - .2), .4) || 0; box(r() < .5 ? CAP : 0xa8a092, m, D(m) + .5, side * (WIDE + .16), w - .03, .12, .36, (r() - .5) * .03, 0, a + (r() - .5) * .03); u += w; }
    // pillars at the four corners and over the piers
    for (const u of [-HALF, ...PIERS, HALF]) {
      const end = Math.abs(u) > 6, y = D(u), w = end ? .56 : .46, h = end ? 1.05 : .82, zz = side * (WIDE + .2);
      box(st(), u, y + h / 2 - .2, zz, w, h, w); box(CAP, u, y + h - .18, zz, w + .12, .1, w + .12); b.add(P.cone(w * .72, end ? .34 : .24, 4), 0xa49c8e, u, y + h - .13 + (end ? .17 : .12), zz, 0, Math.PI / 4, 0);
    }
    // breakwaters: a point against the stream on both sides of each pier
    for (const u of PIERS) {
      const top = wl + .42; b.add(P.cyl(PIER * 1.3, PIER * 1.42, top - low, 4), BODY, u, (top + low) / 2, side * (out - .06), 0, 0, 0, 1, 1, 1.55); b.add(P.cone(PIER * 1.42, .42, 4), 0x9b9488, u, top + .2, side * (out - .06), 0, 0, 0, 1, 1, 1.5);
      b.add(P.cyl(PIER * 1.46, PIER * 1.5, .2, 4), WET, u, wl - .02, side * (out - .06), 0, 0, 0, 1, 1, 1.55); // the dark wet line
    }
  }
  // damp and moss: darker and greener towards the water, and here and there on top
  const body = b.build(), q = body.attributes.position, c = body.attributes.color, moss = new THREE.Color(MOSS), col0 = new THREE.Color();
  for (let i = 0; i < q.count; i++) { const X = q.getX(i), Y = q.getY(i), Z = q.getZ(i), n = Math.sin(X * 5.1 + Z * 3) * Math.sin(X * 2.3 - Y * 4) * .5 + .5, wet = Math.max(0, 1 - (Y - wl) / .7), k = Math.min(.75, wet * .8 * n + (n > .8 ? .3 : 0)); col0.fromBufferAttribute(c, i).multiplyScalar(1 - .35 * wet).lerp(moss, k); c.setXYZ(i, col0.r, col0.g, col0.b); }
  const put = g => g.rotateY(Math.PI / 4).translate(x, 0, z), add = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = shadows; o.receiveShadow = true; scene.add(o); return o; };
  add(put(body), M.stone);
  // the roadway: cobbles, a little higher in the middle, darker along the walls and in the two wheel tracks
  const nu = 28, V = [-WIDE - .06, -1.25, -.85, -.55, 0, .55, .85, 1.25, WIDE + .06], pos = [], uv = [], col = [], ix = [];
  for (let i = 0; i <= nu; i++) for (const v of V) {
    const u = -HALF + i / nu * HALF * 2, a = Math.abs(v), k = (a > 1.5 ? .5 : a > .5 && a < 1 ? .82 : 1.05) * (.92 + r() * .16) * (A.cobble ? 1.5 : .42); pos.push(u, D(u) + .045 * (1 - (v / WIDE) ** 2) - .01, v); uv.push(u * .42, v * .42); col.push(k, k * .97, k * .92);
    if (i < nu && v < WIDE) { const p = pos.length / 3 - 1, q = p + V.length; ix.push(p, p + 1, q, p + 1, q + 1, q); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(ix); g.computeVertexNormals();
  const road = M.pbr ? new THREE.MeshStandardMaterial({ map: A.cobble || null, normalMap: A.cobbleN || null, roughness: .95, metalness: 0, envMapIntensity: .4, vertexColors: true }) : new THREE.MeshLambertMaterial({ map: A.cobble || null, vertexColors: true });
  add(put(g), road);
}
