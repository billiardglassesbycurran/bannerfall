// The still landscape (trees, bushes, rocks, grass, ferns, logs, stumps, cliffs, runestones, heaps of gold and stone, the ground),
// drawn with as little work as possible. The map is cut into 8 m squares. Every frame `cullScenery` finds the squares the camera sees:
// near ones get the full model, further ones a lighter one. `shadeScenery` finds the squares that can throw a shadow into the picture,
// `mirrorScenery` the ones reflected in the water. Only when such a list changes are the plants of those squares packed together
// (nearest first) and sent to the graphics card, so a whole forest is a handful of draw calls and nothing off screen is drawn.
// Squares just outside the picture (SLACK metres) are packed along with it, so a gliding view sends new lists only every few frames.
import * as THREE from 'three';

const CELL = 8, GC = 16, SLACK = 5; // size of a square of plants, and of a square of ground
// h: how high things stand, w: how far they reach out of their square, d: how deep they start. lod: at what share of the tree
// distance the lighter model takes over (none = one model for all distances), lod2: the lightest one, for the horizon.
const KIND = { grass: { h: 1, w: .6 }, low: { h: 2.4, w: 2.6, lod: .6 }, tree: { h: 7.5, w: 2.8, lod: 1, lod2: 2.4 }, big: { h: 9, w: 9, d: 7, lod: 1.5 } };
const KINDS = Object.values(KIND), SHADE = [], MIRROR = [], MAIN = []; // meshes drawn only into the shadow picture / only into the water's mirror image / hidden from it
const ALL = new THREE.Sphere(new THREE.Vector3(128, 0, 128), 400), P = new Float32Array(24), eye = new THREE.Vector3(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4();
let CN = 0, NC = 0, X, Z, wet, WL = 0, SZ = 0, keys, reflect = false, scene = null, ground = null;

/** Set up the grid once the land's shape is known. hgt: heights at every metre, (size + 1) per row; wl: water level. */
export function initScenery(sc, size, hgt, wl, mirror) {
  scene = sc; SZ = size; WL = wl; reflect = mirror; CN = Math.ceil(size / CELL); NC = CN * CN; const H = size + 1;
  X = new Float32Array(NC); Z = new Float32Array(NC); wet = new Uint8Array(NC); keys = new Uint32Array(NC);
  const lo = new Float32Array(NC).fill(1e9), hi = new Float32Array(NC).fill(-1e9);
  for (let c = 0; c < NC; c++) {
    const i0 = c % CN * CELL, j0 = (c / CN | 0) * CELL; X[c] = i0 + CELL / 2; Z[c] = j0 + CELL / 2;
    for (let j = j0; j <= Math.min(size, j0 + CELL); j++) for (let i = i0; i <= Math.min(size, i0 + CELL); i++) { const h = hgt[j * H + i]; if (h < lo[c]) lo[c] = h; if (h > hi[c]) hi[c] = h; }
    wet[c] = lo[c] < wl ? 1 : 0;
  }
  for (const K of KINDS) {
    Object.assign(K, { sets: [], dirty: true, any: new Uint8Array(NC), y: new Float32Array(NC), r: new Float32Array(NC), view: new Uint8Array(NC), shade: new Uint8Array(NC), mirror: new Uint8Array(NC), lists: [0, 1, 2].map(() => new Uint16Array(NC)), n: [0, 0, 0], shadeDirty: true, mirrorDirty: true });
    for (let c = 0; c < NC; c++) { const a = lo[c] - (K.d || .6), b = hi[c] + K.h; K.y[c] = (a + b) / 2; K.r[c] = Math.hypot((CELL / 2 + K.w) * Math.SQRT2, (b - a) / 2); }
  }
}
const cellOf = (x, z) => Math.min(CN - 1, Math.max(0, z / CELL | 0)) * CN + Math.min(CN - 1, Math.max(0, x / CELL | 0));

// ---------- lighter copies of a model ----------
/** Leaf cards (6 corners each): keep a share of them, evenly picked, and stretch those (su along the picture's u, sv along v, away from the point au, av) so the crown
 * stays as full. The last `tail` cards (a pine's pointed top) keep their size; tailKeep = the share of them that stays. */
export function thin(g, keep, su, sv, au = .5, av = .5, tail = 0, tailKeep = 1) {
  const n = g.attributes.position.count / 6, sel = [], o = new THREE.BufferGeometry(); let acc = .5;
  for (let i = 0; i < n; i++) { acc += i < n - tail ? keep : tailKeep; if (acc >= 1) { acc -= 1; sel.push(i); } }
  for (const k in g.attributes) {
    const s = g.attributes[k], z = s.itemSize, d = new Float32Array(sel.length * 6 * z);
    sel.forEach((c, j) => { for (let q = 0; q < 6 * z; q++) d[j * 6 * z + q] = s.array[c * 6 * z + q]; });
    o.setAttribute(k, new THREE.BufferAttribute(d, z));
  }
  const p = o.attributes.position.array, u = o.attributes.uv.array, a = new THREE.Vector3(), eu = new THREE.Vector3(), ev = new THREE.Vector3(), v = new THREE.Vector3(), at = (t, i) => t.set(p[i], p[i + 1], p[i + 2]);
  sel.forEach((c, j) => {
    if (c >= n - tail) return; const b = j * 18, uv = j * 12; // corner 0 is the picture's top left, 1 bottom left, 2 top right
    at(a, b + 3); at(eu, b + 6).sub(at(v, b)); at(ev, b).sub(a);
    for (let q = 0; q < 6; q++) { const U = u[uv + q * 2] > .5 ? 1 : 0, V = u[uv + q * 2 + 1] > .5 ? 1 : 0; v.copy(a).addScaledVector(eu, au + (U - au) * su).addScaledVector(ev, av + (V - av) * sv); p[b + q * 3] = v.x; p[b + q * 3 + 1] = v.y; p[b + q * 3 + 2] = v.z; }
  });
  return o;
}
/** A solid model with about `ratio` of its triangles: corners that fall into the same small cube become one. `uvs`: keep patches of the photo apart (for the picture; a shadow needs only the shape). */
export function simplify(g, ratio, uvs = false) {
  const p = g.attributes.position, n = p.count, src = g.index ? g.index.array : null, tri = (src ? src.length : n) / 3, uv = uvs && g.attributes.uv;
  if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox, size = Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
  let best = null, lo = size / 400, hi = size / 3; const rep = new Uint32Array(n);
  for (let k = 0; k < 8; k++) {
    const cell = Math.sqrt(lo * hi), map = new Map(), out = [], seen = new Set();
    for (let i = 0; i < n; i++) {
      let key = Math.round((p.getX(i) - b.min.x) / cell) + 512 * Math.round((p.getY(i) - b.min.y) / cell) + 262144 * Math.round((p.getZ(i) - b.min.z) / cell);
      if (uv) key = key * 100 + (Math.floor(uv.getX(i) * 4) & 7) + 10 * (Math.floor(uv.getY(i) * 4) & 7);
      let q = map.get(key); if (q === undefined) map.set(key, q = i); rep[i] = q;
    }
    for (let i = 0; i < tri * 3; i += 3) {
      const A = rep[src ? src[i] : i], B = rep[src ? src[i + 1] : i + 1], C = rep[src ? src[i + 2] : i + 2]; if (A === B || B === C || A === C) continue;
      const m = Math.min(A, B, C), M = Math.max(A, B, C), key = m * n * n + (A + B + C - m - M) * n + M; if (seen.has(key)) continue; seen.add(key); out.push(A, B, C); // (two layers that now coincide: one is enough)
    }
    if (out.length / 3 > tri * ratio) lo = cell; else { hi = cell; best = out; }
  }
  if (!best || !best.length) return g;
  const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
  o.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(best, 1) : new THREE.Uint16BufferAttribute(best, 1)); return o;
}

// ---------- sets of plants ----------
// Things that only cast a shadow need no colours: one plain stand-in for everything solid, one per picture for cut-out leaves. They
// are used by instanced meshes only (three.js rebuilds a material's settings whenever plain and instanced objects take turns with it).
const solid = {}, cut = new Map(), depth = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
let solidDepth = null;
export function shadeMaterials(mat) {
  if (!mat.alphaTest || !mat.map) return [solid[mat.side] || (solid[mat.side] = new THREE.MeshBasicMaterial({ side: mat.side })), solidDepth || (solidDepth = depth())];
  let c = cut.get(mat.map); if (!c) cut.set(mat.map, c = [new THREE.MeshBasicMaterial({ map: mat.map, alphaTest: mat.alphaTest, side: mat.side }), depth()]); return c;
}
/** Draw this mesh only into the shadow picture. */
export function shadowOnly(m) { m.castShadow = true; m.visible = false; SHADE.push(m); return m; }
export function forget(m) { const i = SHADE.indexOf(m); if (i >= 0) SHADE.splice(i, 1); }

class Plants {
  constructor(meshes, K, n, spare) {
    const cap = n + spare; this.K = K; this.n = n; this.home = new Uint16Array(cap); this.order = new Uint32Array(cap); this.start = new Uint32Array(NC + 1); this.live = new Uint16Array(NC); this.gone = new Uint8Array(cap); this.sorted = false;
    this.mat = new Float32Array(cap * 16); this.mat.set(meshes[0].instanceMatrix.array.subarray(0, n * 16));
    this.col = new Float32Array(cap * 3).fill(1); const c = meshes.find(m => m.instanceColor); if (c) this.col.set(c.instanceColor.array.subarray(0, n * 3));
    for (let i = 0; i < n; i++) this.home[i] = cellOf(this.mat[i * 16 + 12], this.mat[i * 16 + 14]);
  }
  /** One instance buffer shared by the meshes of a layer (bark and leaves of the same trees). */
  layer(meshes, geos, only) {
    const cap = this.home.length, dyn = (z, a = new THREE.InstancedBufferAttribute(new Float32Array(cap * z), z)) => a.setUsage(THREE.DynamicDrawUsage), L = { iM: dyn(16), iC: only === SHADE ? null : dyn(3), meshes: [], only };
    meshes.forEach((s, i) => {
      if (!geos[i]) return; const m = new THREE.InstancedMesh(geos[i], s.material, 0); m.instanceMatrix = L.iM; m.instanceColor = L.iC; m.count = 0; m.visible = false; m.frustumCulled = false; m.boundingSphere = ALL; m.matrixAutoUpdate = false;
      m.receiveShadow = s.receiveShadow; m.layers.mask = s.layers.mask; m.renderOrder = s.renderOrder; m.name = s.name;
      if (only === SHADE) { [m.material, m.customDepthMaterial] = shadeMaterials(s.material); m.castShadow = true; }
      (only || MAIN).push(m); scene.add(m); L.meshes.push(m);
    });
    return L;
  }
  /** Put the plants in order of their squares. */
  sort() {
    this.sorted = true; this.start.fill(0); this.live.fill(0); const s = this.start;
    for (let i = 0; i < this.n; i++) if (!this.gone[i]) this.live[this.home[i]]++;
    for (let c = 0; c < NC; c++) { s[c + 1] = s[c] + this.live[c]; if (this.live[c]) this.K.any[c] = 1; }
    const at = s.slice(); for (let i = 0; i < this.n; i++) if (!this.gone[i]) this.order[at[this.home[i]]++] = i;
  }
  pack(L, list, n) {
    if (!L) return; if (!this.sorted) this.sort();
    const A = L.iM.array, C = L.iC?.array, S = this.mat, D = this.col; let k = 0;
    for (let i = 0; i < n; i++) { const c = list[i]; for (let q = this.start[c], e = q + this.live[c]; q < e; q++, k++) {
      const id = this.order[q]; for (let j = 0, o = id * 16, t = k * 16; j < 16; j++) A[t + j] = S[o + j];
      if (C) { C[k * 3] = D[id * 3]; C[k * 3 + 1] = D[id * 3 + 1]; C[k * 3 + 2] = D[id * 3 + 2]; } } }
    if (k) { L.iM.clearUpdateRanges(); L.iM.addUpdateRange(0, k * 16); L.iM.needsUpdate = true; if (C) { L.iC.clearUpdateRanges(); L.iC.addUpdateRange(0, k * 3); L.iC.needsUpdate = true; } }
    for (const m of L.meshes) { m.count = k; if (!L.only) m.visible = k > 0; }
  }
  touch() { this.K.dirty = this.K.shadeDirty = this.K.mirrorDirty = true; }
  /** A tree was felled, a heap used up. */
  remove(id) { if (this.gone[id]) return; this.gone[id] = 1; this.sorted = false; this.touch(); }
  add(m4) { if (this.n >= this.home.length) return -1; const id = this.n++; m4.toArray(this.mat, id * 16); this.home[id] = cellOf(m4.elements[12], m4.elements[14]); this.sorted = false; this.touch(); return id; }
  move(id, m4) { m4.toArray(this.mat, id * 16); this.touch(); }
}
/** Take over instanced meshes that share their places (bark + leaves of the same trees). `far`, `far2`: lighter models (one per mesh) for a distance and for the horizon;
 * `shade`: the models that cast the shadow (null = that part casts none; left out = the far ones). `spare`: room for more later. Plants keep the number they had in the mesh. */
export function plant(meshes, kind, { far, far2, shade, spare = 0 } = {}) {
  const K = KIND[kind], S = new Plants(meshes, K, meshes[0].count, spare), geos = meshes.map(m => m.geometry), cast = meshes[0].castShadow;
  S.near = S.layer(meshes, geos); S.far = far ? S.layer(meshes, far) : null; S.far2 = far2 ? S.layer(meshes, far2) : null;
  if (cast) S.shade = S.layer(meshes, shade || far || geos, SHADE);
  if (reflect && meshes[0].layers.mask & 1) S.mirror = S.layer(meshes, far || geos, MIRROR);
  for (const m of meshes) m.removeFromParent();
  S.sort(); K.sets.push(S); S.touch(); return S;
}

// ---------- the ground: one sheet in 16 m squares ----------
/** Split the ground sheet: only the squares on screen are handed over, and far, even ones at half detail (their rims stay whole, so no cracks show). */
export function initGround(mesh, hgt, heightAt) {
  const n = SZ / GC, H = SZ + 1, F = GC * GC * 6, full = new Uint32Array(n * n * F), half = [], at = (i, j) => j * H + i, G = { n, F, full, rows: [mesh], x: [], y: [], z: [], r: [], err: [], state: new Uint8Array(n * n), mstate: new Uint8Array(n * n), dirty: true };
  // what leaving out corner m, between a and b, would change: the height, and how sharp the edge of a road or a shore is (a full change of ground counts as .8 m)
  const soft = ['color', 'splat', 'forest'].map(k => mesh.geometry.attributes[k]).filter(Boolean), off = (m, a, b) => { let e = Math.abs(hgt[m] - (hgt[a] + hgt[b]) / 2); for (const t of soft) for (let q = 0, z = t.itemSize, v = t.array; q < z; q++) e = Math.max(e, Math.abs(v[m * z + q] - (v[a * z + q] + v[b * z + q]) / 2) * .8); return e; };
  for (let b = 0; b < n * n; b++) {
    const i0 = b % n * GC, j0 = (b / n | 0) * GC; let p = b * F, lo = 1e9, hi = -1e9, err = 0;
    for (let j = j0; j < j0 + GC; j++) for (let i = i0; i < i0 + GC; i++) { const a = at(i, j), c = a + H; full[p++] = a; full[p++] = c; full[p++] = c + 1; full[p++] = a; full[p++] = c + 1; full[p++] = a + 1; }
    for (let j = j0; j <= j0 + GC; j++) for (let i = i0; i <= i0 + GC; i++) { const h = hgt[at(i, j)]; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    for (let j = j0; j < j0 + GC; j += 2) for (let i = i0; i < i0 + GC; i += 2) {
      const A = at(i, j), B = at(i + 2, j), C = at(i, j + 2), D = at(i + 2, j + 2), M = at(i + 1, j + 1), L = i === i0, R = i + 2 === i0 + GC, T = j === j0, U = j + 2 === j0 + GC;
      err = Math.max(err, off(M, A, D), off(at(i + 1, j), A, B), off(at(i, j + 1), A, C));
      if (!L && !R && !T && !U) { half.push(A, C, D, A, D, B); continue; }
      const rim = [A]; if (L) rim.push(at(i, j + 1)); rim.push(C); if (U) rim.push(at(i + 1, j + 2)); rim.push(D); if (R) rim.push(at(i + 2, j + 1)); rim.push(B); if (T) rim.push(at(i + 1, j)); // a fan round the middle that uses every corner on the rim
      for (let k = 0; k < rim.length; k++) half.push(M, rim[k], rim[(k + 1) % rim.length]);
    }
    G.x.push(i0 + GC / 2); G.z.push(j0 + GC / 2); G.y.push((lo + hi) / 2); G.r.push(Math.hypot(GC / 2 * Math.SQRT2, (hi - lo) / 2)); G.err.push(err);
  }
  G.half = new Uint32Array(half); G.HF = half.length / (n * n);
  const own = m => { const g = m.geometry, o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(new Uint32Array(full.length), 1).setUsage(THREE.DynamicDrawUsage)); o.boundingSphere = ALL; o.setDrawRange(0, 0); return o; };
  mesh.geometry = own(mesh); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; MAIN.push(mesh); G.mesh = mesh;
  if (reflect) { G.mirror = new THREE.Mesh(own(mesh), mesh.material); G.mirror.frustumCulled = false; G.mirror.matrixAutoUpdate = false; G.mirror.receiveShadow = mesh.receiveShadow; G.mirror.visible = false; MIRROR.push(G.mirror); scene.add(G.mirror); }
  mesh.raycast = pick(mesh, heightAt, Math.min(...G.y.map((y, i) => y - G.r[i])), Math.max(...G.y.map((y, i) => y + G.r[i]))); ground = G;
}
/** Where does a ray (a tap) hit the ground? Walk along it over the height map: exact whatever is on screen, and far quicker than trying every triangle. */
function pick(mesh, heightAt, lo, hi) {
  const at = new THREE.Vector3();
  return (rc, hits) => {
    const { origin: o, direction: d } = rc.ray; let t = rc.near, end = Math.min(rc.far, 2000);
    for (const [p, v, a, b] of [[o.x, d.x, 0, SZ], [o.y, d.y, lo - 1, hi + 1], [o.z, d.z, 0, SZ]]) { // only the stretch over the map, between its lowest and highest ground
      if (Math.abs(v) < 1e-9) { if (p < a || p > b) return; continue; }
      const s = (a - p) / v, e = (b - p) / v; t = Math.max(t, Math.min(s, e)); end = Math.min(end, Math.max(s, e));
    }
    const above = k => { rc.ray.at(k, at); return at.y - heightAt(at.x, at.z); };
    if (t > end || above(t) < 0) return;
    for (let was = t; ; was = t) {
      t = Math.min(end, t + .3); if (above(t) > 0) { if (t >= end) return; continue; }
      for (let i = 0; i < 14; i++) { const m = (was + t) / 2; if (above(m) > 0) was = m; else t = m; }
      rc.ray.at(t, at); hits.push({ distance: t, point: at.clone(), object: mesh }); return;
    }
  };
}
/** wy: 0 = the camera's own view, else the water level (what the mirror image shows). lod: beyond this distance even squares go to half detail; px: pixels per metre at 1 m. */
function cullGround(mesh, state, wy, lod, px) {
  const G = ground; let ch = G.dirty, v;
  const need = (b, slack) => {
    if (!sees(G.x[b], wy === null ? G.y[b] : 2 * wy - G.y[b], G.z[b], G.r[b] + slack)) return 0;
    const d = Math.sqrt((G.x[b] - eye.x) ** 2 + (G.y[b] - eye.y) ** 2 + (G.z[b] - eye.z) ** 2), k = state[b] === 2 ? .92 : 1.08; return d > lod * k && G.err[b] * px / d < 1.45 / k ? 2 : 1;
  };
  for (let b = 0; b < state.length && !ch; b++) if ((v = need(b, 0)) && v !== state[b]) ch = true;
  if (!ch) return; for (let b = 0; b < state.length; b++) state[b] = need(b, SLACK);
  const ix = mesh.geometry.index, A = ix.array; let k = 0;
  for (let b = 0; b < state.length; b++) if (state[b]) { const s = state[b] === 1 ? G.full : G.half, c = state[b] === 1 ? G.F : G.HF, o = b * c; for (let i = 0; i < c; i++) A[k++] = s[o + i]; }
  ix.clearUpdateRanges(); ix.addUpdateRange(0, k); ix.needsUpdate = true; mesh.geometry.setDrawRange(0, k);
}

// ---------- once a frame ----------
function look(camera) {
  _fr.setFromProjectionMatrix(_pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); eye.setFromMatrixPosition(camera.matrixWorld);
  for (let i = 0; i < 6; i++) { const p = _fr.planes[i]; P[i * 4] = p.normal.x; P[i * 4 + 1] = p.normal.y; P[i * 4 + 2] = p.normal.z; P[i * 4 + 3] = p.constant; }
}
/** Can the camera see a ball of radius r here? */
export function sees(x, y, z, r) { for (let i = 0; i < 24; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z + P[i + 3] < -r) return false; return true; }

let away = 0;
/** Which model square c needs: 0 none (off screen or too far), 1 full, 2 lighter, 3 lightest. */
function tier(K, c, lim, l1, l2, slack) {
  const x = X[c], y = K.y[c], z = Z[c], d = away = Math.sqrt((x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2), was = K.view[c];
  if (d - K.r[c] > lim + slack || !sees(x, y, z, K.r[c] + slack)) return 0;
  return d > l2 * (was === 3 ? .95 : 1.05) ? 3 : d > l1 * (was > 1 ? .95 : 1.05) ? 2 : 1; // (a square on the border does not flip to and fro)
}
/** What the camera sees. far: how far low things (rocks, ferns, bushes) are drawn, grass: how far grass is; lod: distance at which trees switch to the lighter model; px: pixels per metre at 1 m. */
export function cullScenery(camera, far, grass, lod, px) {
  look(camera);
  for (const K of KINDS) {
    if (!K.sets.length) continue; const lim = K === KIND.grass ? grass : K === KIND.low ? far : 1e9, l1 = lod * (K.lod || 1e6), l2 = lod * (K.lod2 || 1e6); let ch = K.dirty, n = 0, v;
    for (let c = 0; c < NC && !ch; c++) if (K.any[c] && (v = tier(K, c, lim, l1, l2, 0)) && v !== K.view[c]) ch = true;
    if (!ch) continue; K.dirty = false;
    for (let c = 0; c < NC; c++) if (K.any[c] && (K.view[c] = tier(K, c, lim, l1, l2, SLACK))) keys[n++] = (away < 1000 ? away | 0 : 1000) * 4096 + c;
    keys.subarray(0, n).sort(); K.n[0] = K.n[1] = K.n[2] = 0; // nearest first: what stands in front hides the rest before it is painted
    for (let i = 0; i < n; i++) { const c = keys[i] & 4095, v = K.view[c] - 1; K.lists[v][K.n[v]++] = c; }
    for (const S of K.sets) {
      if (S.far) { S.pack(S.near, K.lists[0], K.n[0]); if (S.far2) { S.pack(S.far, K.lists[1], K.n[1]); S.pack(S.far2, K.lists[2], K.n[2]); } else S.pack(S.far, K.both(1), K.nb); }
      else S.pack(S.near, K.both(0), K.nb);
    }
  }
  if (ground) { cullGround(ground.mesh, ground.state, null, lod * 1.3, px); ground.dirty = false; }
}
const both = new Uint16Array(4096);
for (const K of KINDS) { K.nb = 0; K.both = i => { let k = 0; for (let v = i; v < 3; v++) for (let q = 0; q < K.n[v]; q++) both[k++] = K.lists[v][q]; K.nb = k; return both; }; } // sets with fewer models than distances

// ---------- shadows ----------
/** The sharp-shadow box: t = its middle, r / u = the light's right and up, d = toward the sun, B = half its width. */
export const BOX = { t: new THREE.Vector3(), r: new THREE.Vector3(1, 0, 0), u: new THREE.Vector3(), d: new THREE.Vector3(0, 1, 0), B: 45, near: 5, far: 220, back: 110 };
/** Aim the sun at (x, z). The box moves in whole shadow pixels (px = metres per pixel), so the edges of shadows hold still while the view glides. */
export function aimSun(sun, x, z, dir, px) {
  const b = BOX; b.d.copy(dir); b.r.set(dir.z, 0, -dir.x).normalize(); b.u.crossVectors(dir, b.r); // the same axes three.js gives the shadow camera
  const dx = x - Math.round(x / 32) * 32, dz = z - Math.round(z / 32) * 32, p = dx * b.r.x + dz * b.r.z, q = dx * b.u.x + dz * b.u.z; // measured from a fixed point close by: the slow turn of the sun then hardly moves the grid
  b.t.set(x, 0, z).addScaledVector(b.r, Math.round(p / px) * px - p).addScaledVector(b.u, Math.round(q / px) * px - q);
  sun.target.position.copy(b.t); sun.position.copy(b.t).addScaledVector(dir, b.back);
}
const EDGE = 4; // the shadow picture may be a frame old: a little more than the camera sees
/** Can something this big throw a shadow into the box, onto anything the camera sees? */
export function shades(x, y, z, r) {
  const b = BOX, dx = x - b.t.x, dy = y - b.t.y, dz = z - b.t.z, c = dx * b.d.x + dy * b.d.y + dz * b.d.z, w = b.B + r;
  if (Math.abs(dx * b.r.x + dy * b.r.y + dz * b.r.z) > w || Math.abs(dx * b.u.x + dy * b.u.y + dz * b.u.z) > w || c > b.back - b.near + r || c < b.back - b.far - r) return false;
  const l = Math.min(90, (y + r + 6) / Math.max(.08, b.d.y)), ex = x - b.d.x * l, ey = y - b.d.y * l, ez = z - b.d.z * l; // the shadow falls along this line, down to the lowest ground
  for (let i = 0; i < 24; i += 4) { const k = P[i + 3] + r + EDGE; if (P[i] * x + P[i + 1] * y + P[i + 2] * z + k < 0 && P[i] * ex + P[i + 1] * ey + P[i + 2] * ez + k < 0) return false; }
  return true;
}
/** Which squares cast a shadow (after `cullScenery`, on frames that redraw the shadows). */
export function shadeScenery() {
  for (const K of KINDS) {
    if (!K.sets.length || K === KIND.grass) continue; let ch = K.shadeDirty, n = 0;
    for (let c = 0; c < NC && !ch; c++) if (K.any[c] && !K.shade[c] && shades(X[c], K.y[c], Z[c], K.r[c])) ch = true;
    if (!ch) continue; K.shadeDirty = false;
    for (let c = 0; c < NC; c++) if (K.any[c] && (K.shade[c] = shades(X[c], K.y[c], Z[c], K.r[c] + SLACK) ? 1 : 0)) both[n++] = c;
    for (const S of K.sets) S.pack(S.shade, both, n);
  }
}
/** Shadow-only meshes are switched on just while three.js draws the shadow picture. */
export function hookShadows(renderer) {
  const sm = renderer.shadowMap, draw = sm.render;
  sm.render = (lights, sc, cam) => { if (!sm.needsUpdate || sc !== scene) return draw.call(sm, lights, sc, cam); for (const m of SHADE) m.visible = m.count !== 0; draw.call(sm, lights, sc, cam); for (const m of SHADE) m.visible = false; };
}

// ---------- the mirror image in the water (High and Ultra) ----------
/** Is any water on screen? (Then nothing needs mirroring.) The sea also goes on beyond the edge of the map. */
export function waterInView() {
  for (let c = 0; c < NC; c++) if (wet[c] && sees(X[c], WL, Z[c], CELL * .8)) return true;
  for (let i = -3; i < 7; i++) for (let j = -3; j < 7; j++) if ((i < 0 || j < 0 || i > 3 || j > 3) && sees(i * SZ / 4 + SZ / 8, WL, j * SZ / 4 + SZ / 8, SZ / 5.5)) return true;
  return false;
}
/** Get the lighter models of everything that is mirrored ready (the mirror shows a point where its twin below the water would be). */
export function mirrorScenery(px) {
  for (const K of KINDS) {
    if (!K.sets.length || K === KIND.grass) continue; let ch = K.mirrorDirty, n = 0;
    const need = (c, slack) => (X[c] - eye.x) ** 2 + (Z[c] - eye.z) ** 2 < (170 + slack) ** 2 && sees(X[c], 2 * WL - K.y[c], Z[c], K.r[c] + slack);
    for (let c = 0; c < NC && !ch; c++) if (K.any[c] && !K.mirror[c] && need(c, 0)) ch = true;
    if (!ch) continue; K.mirrorDirty = false;
    for (let c = 0; c < NC; c++) if (K.any[c] && (K.mirror[c] = need(c, SLACK) ? 1 : 0)) both[n++] = c;
    for (const S of K.sets) S.pack(S.mirror, both, n);
  }
  cullGround(ground.mirror, ground.mstate, WL, 0, px * .5);
}
const was = [];
/** Swap the meshes for the mirror image in (on) and out again. */
export function showMirror(on) {
  if (on) { MAIN.forEach((m, i) => { was[i] = m.visible; m.visible = false; }); for (const m of MIRROR) m.visible = m.count !== 0; }
  else { MAIN.forEach((m, i) => { m.visible = was[i]; }); for (const m of MIRROR) m.visible = false; }
}
