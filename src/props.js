// Town clutter (v0.52): photo-scanned Poly Haven props (assets/nature/props.glb, CC0) that make towns look lived-in.
// Barrels, crates and buckets stand round the buildings, a camp fire burns by the Town Hall, a hatchet is stuck in the chopping
// block at Lumber Camps, a pickaxe leans on Mining Camps, gates get a plank-and-iron door, farms a ploughed field, and the Town
// Hall and Castle a cobbled yard. Everything is scenery only (it never blocks movement), drawn instanced (one draw call per kind
// of prop) and rebuilt only when the set of finished, visible buildings changes.
import * as THREE from 'three';
import { NAT } from './nature.js';
import { A } from './assets.js';
import { modelFor, fitK } from './gltfmodels.js';
import { M, Builder, P as SHAPE } from './geo.js';
import { heightAt, WL, SIZE } from './world.js';
import { hash2 } from './util.js';
import { gateAlongX, growOf, TEAM } from './models.js';
import { CHIMNEY } from './looks.js';
import { sails } from './works.js';

// [prop, side of the building (F front = door side, B back, L, R), place along that side (-1..1), metres out from the wall, size, lean]
const LAYOUT = {
  hall: [['torch', 'F', -.42, .55], ['torch', 'F', .42, .55], ['firepit', 'F', -1.2, 1.1], ['barrel', 'L', .45, .85], ['barrel', 'L', .15, .9, .9], ['crate', 'R', .5, .95, 1.25], ['bucket', 'R', .1, .8, 1.2]],
  store: [['torch', 'F', .8, .4], ['barrel', 'L', .4, .45], ['barrel', 'L', -.05, .5, .9], ['crate', 'R', .3, .5, 1.25], ['crate', 'B', .3, .45, 1.1], ['bucket', 'F', -.85, .35, 1.2]],
  market: [['torch', 'F', -.95, .1], ['torch', 'B', .95, .1], ['crate', 'L', .3, .5, 1.25], ['barrel', 'R', .4, .45], ['barrel', 'B', -.4, .45, .9], ['crate', 'B', .5, .5, 1.1]],
  mill: [['barrel', 'L', .2, .4, .9], ['crate', 'R', -.2, .45, 1.1]],
  lumber: [['chop', 'F', .75, .8], ['bucket', 'L', -.3, .35, 1.2]],
  mining: [['pick', 'R', .3, .16, 1, .3], ['bucket', 'L', .3, .35, 1.2], ['crate', 'B', 0, .45, 1.1]],
  barracks: [['torch', 'F', -.38, .5], ['torch', 'F', .38, .5], ['shield', 'F', -.72, .1, .8, .2], ['barrel', 'L', .3, .45], ['crate', 'R', -.2, .5, 1.25]],
  range: [['torch', 'F', .95, .3], ['barrel', 'R', .3, .45], ['crate', 'L', -.3, .5, 1.2]],
  stable: [['torch', 'F', -.95, .3], ['bucket', 'F', .78, .35, 1.25], ['bucket', 'L', .2, .35, 1.2], ['barrel', 'R', -.3, .45]],
  smith: [['bucket', 'F', -.78, .35, 1.25], ['barrel', 'L', .1, .45], ['crate', 'R', .3, .45, 1.1]],
  workshop: [['torch', 'F', -.95, .3], ['crate', 'L', .3, .5, 1.25], ['barrel', 'R', .2, .45], ['crate', 'B', -.3, .5, 1.1]],
  temple: [['torch', 'F', -.45, .4], ['torch', 'F', .45, .4]],
  tower: [['torch', 'F', .7, .35]],
  castle: [['torch', 'F', -.3, .5, 1.2], ['torch', 'F', .3, .5, 1.2], ['barrel', 'F', -.62, .5], ['barrel', 'F', -.76, .6, .9], ['crate', 'F', .66, .55, 1.25], ['shield', 'F', .42, .1, .8, .2]],
};
const HOUSE = [[['bucket', 'L', .3, .3, 1.2]], [['barrel', 'R', -.2, .4, .9]], [['crate', 'B', .2, .4, 1.1]], []]; // houses differ; some have nothing
// buildings are drawn smaller than life next to the soldiers, so the props shrink a little too (real sizes: barrel .92 m tall, crate .83 m long)
const BASE = { barrel: .74, crate: .78, bucket: .95, firepit: .85, pick: .82, shield: .76 };
const OUT = { F: 0, R: Math.PI / 2, B: Math.PI, L: -Math.PI / 2 };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

/** The building model's walls in its own space: [x0, x1, z0, z1] (custom models are fitted exactly as gltfmodels.js buildingParts does). */
function walls(b, civ) {
  const m = modelFor(b.type, civ), s = b.size;
  if (!m) { const h = s * (b.type === 'castle' ? .52 : .44); return [-h, h, -h, h]; }
  const g = growOf(b.type), k = fitK(m, s / g, g);
  return [m.box.min.x * k, m.box.max.x * k, m.box.min.z * k, m.box.max.z * k];
}

// ---------------- where a building burns and smokes ----------------
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), spots = new Map();
/** Six spots measured on the building's own model, as [dx, dy, dz] from its middle: four spread over the roof, two on the front wall. Measured once per kind of building. */
export function firePoints(b) {
  const key = (b.mesh.isMesh ? b.mesh.geometry.uuid : b.type + b.team + TEAM[b.team]) + b.mesh.rotation.y.toFixed(1); let r = spots.get(key); if (r) return r;
  const parts = b.mesh.isMesh ? [b.mesh] : b.mesh.children.filter(o => !o.userData.extra), n = 7, hits = []; b.mesh.updateMatrixWorld(true); // (not on its banner)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + .5) / n - .5) * b.size * .92, z = ((j + .5) / n - .5) * b.size * .92; ray.set(_v.set(b.x + x, b.y + 40, b.z + z), DOWN);
    const h = ray.intersectObjects(parts, false)[0]; if (h) hits.push([x, h.point.y - b.y, z]);
  }
  hits.sort((p, q) => q[1] - p[1]); const top = hits.length ? hits[hits.length >> 3][1] : 1, roof = hits.filter(h => h[1] <= top + .01 && h[1] > top * .5); // not the flags and spires, not the yard
  r = roof.length ? [roof[0]] : [[0, .3, 0]];
  while (r.length < 4 && r.length < roof.length) { let best = null, bd = -1; for (const h of roof) { const d = Math.min(...r.map(q => Math.hypot(q[0] - h[0], q[2] - h[2]))); if (d > bd) { bd = d; best = h; } } r.push(best); }
  if (!b.d.wall && b.size > 1) { const s = Math.cos(b.mesh.rotation.y); for (const x of [-.24, .24]) { ray.set(_v.set(b.x + x * b.size, b.y + top * .34, b.z + s * b.size), new THREE.Vector3(0, 0, -s)); const h = ray.intersectObjects(parts, false)[0]; if (h && Math.abs(h.point.z - b.z) < b.size * .55) r.push([x * b.size, top * .34, h.point.z - b.z + s * .12]); } }
  if (spots.size > 200) spots.clear(); spots.set(key, r); return r;
}
/** The top of the building's chimney or smoke hole ([dx, dy, dz] from its middle), or null. */
export function chimneyOf(b, civ) { const p = CHIMNEY[b.type]?.[civ] || CHIMNEY[b.type]?.any; if (!p) return null; const k = growOf(b.type), s = Math.cos(b.mesh.rotation.y); return [p[0] * k * s, p[1] * k, p[2] * k * s]; }

export class Clutter {
  constructor(scene, shadows, pbr) {
    this.scene = scene; this.shadows = shadows; this.sig = -1; this.fires = []; this.lamps = []; this.mills = []; this.sets = new Map(); this.yards = new Map();
    const P = NAT.props || {}; this.on = !!NAT.props;
    this.pieces = { ...P }; if (NAT.stump) this.pieces.stump = [NAT.stump];
    // torches by the doors, and the warm pool of light each throws on the ground after dark (glowing patches that follow the ground, one draw call for all: real lamps would cost far too much)
    this.pieces.torch = [{ geo: new Builder().add(SHAPE.cyl(.03, .045, 1.5, 6), 0x3b2a1b, 0, .75, 0).add(SHAPE.cyl(.15, .07, .2, 8), 0x2b2826, 0, 1.55, 0).add(SHAPE.cyl(.12, .12, .05, 8), 0x140d08, 0, 1.65, 0).build(), mat: M.vc }];
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d'), gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [k, a] of [[0, 1], [.2, .62], [.5, .2], [.8, .04], [1, 0]]) gr.addColorStop(k, `rgba(255,255,255,${a})`); c.fillStyle = gr; c.fillRect(0, 0, 64, 64);
    this.pool = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), color: 0xff8630, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, defines: { FOW_FADE: '' } }));
    this.pool.visible = false; this.pool.frustumCulled = false; this.pool.renderOrder = 2; scene.add(this.pool);
    const tm = (map, nor, o) => { const m = pbr ? new THREE.MeshStandardMaterial({ map, normalMap: nor || null, roughness: .95, metalness: 0, envMapIntensity: .4, ...o }) : new THREE.MeshLambertMaterial({ map, ...o }); return m; };
    if (A.furrows) { this.pieces.furrow = [{ geo: new THREE.PlaneGeometry(2.84, 2.84).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), mat: tm(A.furrows, A.furrowsN, { color: 0xffffff }) }]; this.pieces.furrow[0].mat.color.setScalar(1.5); } // the photo is of dark wet soil (it is optional: the game must start without it)
    this.yardMat = A.cobble ? tm(A.cobble, A.cobbleN, { vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }) : null;
    if (this.pieces.stump) { const g = this.pieces.stump[0].geo; g.computeBoundingBox(); this.stumpH = g.boundingBox.max.y; }
  }
  /** The sails of the finished mills go round, now faster, now slower, as the wind blows. */
  turn(t) {
    const m = this.sails; if (!m) return; m.visible = m.count > 0; if (!m.count) return;
    this.mills.forEach(([x, y, z, ry, k], i) => m.setMatrixAt(i, _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(0, ry, -t * .55 - Math.sin(t * .23 + x) * .9 - i * 1.7, 'YXZ')), _s.set(k, k, k)))); m.instanceMatrix.needsUpdate = true;
  }
  /** Call every frame: cheap unless a building was finished, destroyed, discovered or hidden by the fog. */
  sync(g) {
    if (!this.on && !this.pieces.furrow && !this.yardMat) return;
    let sig = 7;
    for (const b of g.blds) if (b.alive && b.built && !b.fowHidden && (LAYOUT[b.type] || b.d.gate || b.type === 'farm' || b.type === 'house')) sig = (Math.imul(sig, 31) + b.id * 16 + (b.d.gate ? g.wallConn(b) : 0)) | 0;
    if (sig === this.sig) return; this.sig = sig;
    const lists = new Map(), put = name => { if (!this.pieces[name]) return; let l = lists.get(name); if (!l) lists.set(name, l = []); l.push(_m.clone()); };
    const yards = new Set(); this.fires.length = this.lamps.length = this.mills.length = 0;
    for (const b of g.blds) {
      if (!b.alive || !b.built || b.fowHidden) continue;
      const ry = b.mesh.rotation.y, c = Math.cos(ry), s = Math.sin(ry);
      // lx, lz: place in the building's own space; ground: stand on the terrain there (else on the building's floor)
      const place = (name, lx, lz, yaw, sx, sy = sx, tilt = 0, dy = 0, ground = true) => {
        const x = b.x + lx * c + lz * s, z = b.z - lx * s + lz * c, gy = ground ? heightAt(x, z) : b.y + .05;
        if (ground && gy < WL + .08) return null; // nothing floats on the water beside a shore building
        _m.compose(_v.set(x, gy + dy, z), _q.setFromEuler(_e.set(tilt, yaw + ry, 0, 'YXZ')), _s.set(sx, sy, sx)); put(name); return _v;
      };
      if (b.d.gate) { // one plank-and-iron door leaf fills the opening (wood 2.3 m posts, stone 2.5, castle 3.2: see wallPiece)
        const L = g.look(b.team), ph = L.castle ? 3.2 : L.stone ? 2.5 : 2.3;
        place('leaf', 0, 0, gateAlongX(g.wallConn(b)) ? 0 : Math.PI / 2, .6, (ph - .3) / 2.79, 0, 0, false); continue;
      }
      if (b.type === 'farm') { const k = growOf('farm'); _m.compose(_v.set(0, .085 * k, 0).applyQuaternion(b.mesh.quaternion).add(b.mesh.position), b.mesh.quaternion, _s.set(k, 1, k)); put('furrow'); continue; }
      if (b.type === 'mill') { const k = growOf('mill'); this.mills.push([b.x + .88 * k * s, b.y + 2.7 * k, b.z + .88 * k * c, ry, k]); }
      if (b.type === 'smith') { const k = growOf('smith'), lz = .17 * k; this.fires.push([b.x - .05 * k * c + lz * s, b.y + .62 * k, b.z + .05 * k * s + lz * c, .2]); } // the hearth
      if (b.d.sky) continue; // (no barrels and no cobbles round what came from the sky)
      const slots = b.type === 'house' ? HOUSE[b.id % HOUSE.length] : LAYOUT[b.type]; if (!slots) continue;
      if (this.yardMat && (b.type === 'hall' || b.type === 'castle')) { const k = [b.id, b.x, b.z].join(); yards.add(k); if (!this.yards.has(k)) this.yards.set(k, this.yard(b)); } // (the place too: a saved game brings its own numbers)
      if (!this.on) continue;
      const [x0, x1, z0, z1] = walls(b, g.look(b.team).civ);
      slots.forEach(([name, side, t, off, sz = 1, lean = 0], i) => {
        const size = sz * (BASE[name] || 1);
        const h1 = hash2(b.id * 1.37 + i, i * 7.1 + 2), h2 = hash2(i * 3.3 + 1, b.id * .73 + 5), fb = side === 'F' || side === 'B';
        const along = (fb ? x0 + (x1 - x0) * (t + 1) / 2 : z0 + (z1 - z0) * (t + 1) / 2) + (lean ? 0 : (h1 - .5) * .25);
        const lx = side === 'L' ? x0 - off : side === 'R' ? x1 + off : along, lz = side === 'B' ? z0 - off : side === 'F' ? z1 + off : along;
        if (name === 'chop') { // chopping block: a stump with a hatchet sunk into it
          const k = .5, hs = 1.6, top = (this.stumpH || 1) * k * 1.1, yaw = h2 * 6.28, len = .29 * hs, tilt = 2.5;
          if (!place('stump', lx, lz, yaw, k, k * 1.1, 0, -.03)) return;
          place('hatchet', lx - Math.sin(yaw) * Math.sin(tilt) * len * .86, lz - Math.cos(yaw) * Math.sin(tilt) * len * .86, yaw, hs, hs, tilt, top - Math.cos(tilt) * len * .86 - .05);
          return;
        }
        const p = place(name, lx, lz, lean ? OUT[side] : h2 * 6.28, size, size, -lean, name === 'crate' || name === 'firepit' ? -.02 : 0);
        if (p && name === 'firepit') this.fires.push([p.x, p.y + .16, p.z]);
        if (p && name === 'torch') this.lamps.push([p.x, p.y + 1.66 * size, p.z]);
      });
    }
    for (const [id, mesh] of this.yards) if (!yards.has(id)) { mesh.removeFromParent(); mesh.geometry.dispose(); this.yards.delete(id); }
    for (const name of new Set([...lists.keys(), ...this.sets.keys()])) this.fill(name, lists.get(name) || []);
    if (this.mills.length > (this.sails ? this.sails.instanceMatrix.count : 0)) { this.sails?.removeFromParent(); this.sails?.dispose(); this.sails = new THREE.InstancedMesh(sails(), M.stoneI, this.mills.length + 3); this.sails.castShadow = this.shadows; this.sails.receiveShadow = true; this.scene.add(this.sails); }
    if (this.sails) { this.sails.count = this.mills.length; this.turn(0); if (this.sails.count) { this.sails.computeBoundingSphere(); this.sails.boundingSphere.radius += .5; } }
    const pos = [], uv = [], idx = [];
    [...this.fires, ...this.lamps].forEach(([x, , z], k) => {
      const r = k < this.fires.length ? 5.5 : 4, x0 = Math.floor(x - r), z0 = Math.floor(z - r), n = Math.ceil(r * 2) + 2, at = pos.length / 3; // on the terrain's own 1 m grid, so it lies snug on slopes
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const px = x0 + i, pz = z0 + j; pos.push(px, heightAt(px, pz) + .05, pz); uv.push((px - x) / r / 2 + .5, (pz - z) / r / 2 + .5); if (i < n - 1 && j < n - 1) { const p = at + j * n + i; idx.push(p, p + n, p + n + 1, p, p + n + 1, p + 1); } }
    });
    const g2 = this.pool.geometry; g2.dispose(); g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g2.setIndex(idx); this.pool.userData.n = idx.length;
  }
  /** Firelight: k = 0 by day .. 1 at night (with a slight flicker). */
  night(k, t) { this.turn(t); this.pool.visible = k > .02 && this.pool.userData.n > 0; this.pool.material.opacity = k * (.46 + .05 * Math.sin(t * 11) + .04 * Math.sin(t * 17.3)); }
  fill(name, list) {
    let set = this.sets.get(name);
    if (!set || set.cap < list.length) { // grow: new instanced meshes with room to spare
      set?.meshes.forEach(m => { m.removeFromParent(); m.dispose(); });
      const cap = Math.max(16, Math.ceil(list.length * 1.5));
      set = { cap, meshes: this.pieces[name].map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, cap); m.castShadow = this.shadows && name !== 'furrow'; m.receiveShadow = true; this.scene.add(m); return m; }) };
      this.sets.set(name, set);
    }
    for (const m of set.meshes) { list.forEach((mt, i) => m.setMatrixAt(i, mt)); m.count = list.length; m.visible = list.length > 0; m.instanceMatrix.needsUpdate = true; if (list.length) m.computeBoundingSphere(); }
  }
  /** A cobbled yard: a patch that follows the ground exactly (same grid as the terrain), fading out with a ragged edge. */
  yard(b) {
    const R = 3, x0 = Math.max(1, b.cx - R), z0 = Math.max(1, b.cz - R), x1 = Math.min(SIZE - 1, b.cx + b.size + R), z1 = Math.min(SIZE - 1, b.cz + b.size + R), w = x1 - x0 + 1, h = z1 - z0 + 1;
    const pos = new Float32Array(w * h * 3), uv = new Float32Array(w * h * 2), col = new Float32Array(w * h * 4), idx = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, x = x0 + i, z = z0 + j, y = heightAt(x, z);
      const d = Math.hypot(Math.max(b.cx - x, 0, x - b.cx - b.size), Math.max(b.cz - z, 0, z - b.cz - b.size)) + (hash2(x * 1.7, z * 2.9) - .5) * 1.1;
      const a = y < WL + .25 ? 0 : 1 - Math.min(1, Math.max(0, (d - .9) / 1.5)), t = .82 + hash2(x * 3.1, z * 1.3) * .22;
      pos.set([x, y, z], k * 3); uv.set([x * .31, z * .31], k * 2); col.set([t, t, t, a * a * (3 - 2 * a)], k * 4);
    }
    for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const p = j * w + i, q = p + 1, r = p + w, s = r + 1; if (col[p * 4 + 3] + col[q * 4 + 3] + col[r * 4 + 3] + col[s * 4 + 3] > 0) idx.push(p, r, s, p, s, q); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.yardMat); mesh.receiveShadow = true; mesh.renderOrder = -1; this.scene.add(mesh); return mesh;
  }
  dispose() {
    for (const set of this.sets.values()) set.meshes.forEach(m => { m.removeFromParent(); m.dispose(); });
    for (const mesh of this.yards.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); }
    this.sets.clear(); this.yards.clear(); this.fires.length = this.lamps.length = this.mills.length = 0; if (this.sails) { this.sails.count = 0; this.sails.visible = false; } this.pool.userData.n = 0; this.pool.visible = false; this.sig = -1;
  }
}
