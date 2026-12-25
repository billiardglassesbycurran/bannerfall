// Buildings, walls and gates, drawn in batches. Every building still owns its model (`b.mesh`): where it stands, what a tap hits, what
// the fog hides, what a room switches off. But that model is kept out of the scene; equal pieces of all the buildings the camera sees
// are drawn together, so a wall of forty pieces costs a few draw calls. A building whose own pieces were given another material (they
// carry `userData.solid`, see `ghost` in pov.js) goes back into the scene and is drawn by itself: that is the one way to fade or tint a
// single building. Shadows come from one plain shape per kind of building.
import * as THREE from 'three';
import { M, twin } from './geo.js';
import { sees, shades, shadowOnly, forget, shadeMaterials } from './scenery.js';

const ALL = new THREE.Sphere(new THREE.Vector3(128, 0, 128), 400), box = new THREE.Box3(), ball = new THREE.Sphere(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _i = new THREE.Matrix4();

/** The shadow of a whole building as one shape: its pieces joined corner to corner; sheets that show from both sides count both ways. */
const shapes = new WeakMap();
function shadowShape(m, parts, own) {
  let s = own ? null : shapes.get(parts[0].geo); if (s) return s;
  const at = new Map(), pos = [], idx = [], t = [0, 0, 0]; _i.copy(m.matrixWorld).invert();
  for (const { o, geo, mat } of parts) {
    const p = geo.attributes.position, ix = geo.index && geo.index.array, n = ix ? ix.length : p.count, both = mat.side === THREE.DoubleSide; _m.multiplyMatrices(_i, o.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      for (let k = 0; k < 3; k++) {
        _v.fromBufferAttribute(p, ix ? ix[i + k] : i + k).applyMatrix4(_m);
        const key = (Math.round(_v.x * 200) + 4000) + 8000 * ((Math.round(_v.y * 200) + 4000) + 8000 * (Math.round(_v.z * 200) + 4000)); // corners within half a centimetre are one
        let q = at.get(key); if (q === undefined) { at.set(key, q = pos.length / 3); pos.push(_v.x, _v.y, _v.z); } t[k] = q;
      }
      if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue; idx.push(t[0], t[1], t[2]); if (both) idx.push(t[0], t[2], t[1]);
    }
  }
  s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); s.setIndex(idx); if (!own) shapes.set(parts[0].geo, s); return s;
}

/** All copies of one piece (shape + material), or of one shadow shape. */
class Batch {
  constructor(town, geo, mat, shade) { Object.assign(this, { town, geo, mat, shade, refs: 0, n: 0, ch: false, mesh: null }); this.grow(4); }
  grow(cap) {
    const old = this.mesh, m = new THREE.InstancedMesh(this.geo, this.mat, cap); m.name = 'bld'; m.count = 0; m.visible = false; m.frustumCulled = false; m.boundingSphere = ALL; m.matrixAutoUpdate = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (old) { m.instanceMatrix.array.set(old.instanceMatrix.array); this.drop(); }
    if (this.shade) { [m.material, m.customDepthMaterial] = shadeMaterials(this.mat); shadowOnly(m); } else m.receiveShadow = true;
    this.cap = cap; this.ch = true; this.mesh = m; this.town.scene.add(m);
  }
  drop() { forget(this.mesh); this.mesh.removeFromParent(); this.mesh.dispose(); }
  put(mt) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const a = this.mesh.instanceMatrix.array, e = mt.elements, o = this.n++ * 16; for (let i = 0; i < 16; i++) if (a[o + i] !== e[i]) { const f = Math.fround(e[i]); if (a[o + i] !== f) { a[o + i] = f; this.ch = true; } }
  }
  done() { const m = this.mesh; m.count = this.n; if (!this.shade) m.visible = this.n > 0; if (this.ch && this.n) { this.ch = false; m.instanceMatrix.needsUpdate = true; } }
}

export class Town {
  constructor(scene, shadows) { Object.assign(this, { scene, shadows, of: new Map(), sets: new Map(), tick: 0, stone: twin(M.stone) }); }
  batch(geo, mat, shade) {
    let l = this.sets.get(geo); if (!l) this.sets.set(geo, l = []);
    let s = l.find(s => s.mat === mat && s.shade === shade); if (!s) l.push(s = new Batch(this, geo, mat, shade)); s.refs++; return s;
  }
  release(list, own) { for (const { set } of list) if (--set.refs <= 0) { set.drop(); if (own) set.geo.dispose(); const l = this.sets.get(set.geo); l.splice(l.indexOf(set), 1); if (!l.length) this.sets.delete(set.geo); } }
  adopt(m) {
    const e = { m, sy: m.scale.y, stage: m.userData.stage, glass: false, view: false, cast: false, tick: 0, parts: [], shade: [] };
    m.scale.y = 1; m.updateMatrixWorld(true); box.setFromObject(m).getBoundingSphere(ball); e.x = ball.center.x; e.y = ball.center.y; e.z = ball.center.z; e.r = ball.radius;
    m.traverse(o => { if (o.isMesh) { const mat = o.userData.solid || o.material; e.parts.push({ o, geo: o.geometry, mat, set: this.batch(o.geometry, mat === M.stone ? this.stone : mat, false) }); o.castShadow = false; } });
    if (this.shadows) this.cast(e);
    m.scale.y = e.sy; m.updateMatrixWorld(true); m.removeFromParent(); this.of.set(m, e); return e;
  }
  /** The shapes its shadow is made of (a building that is going up has its own, which grow with it). */
  cast(e) {
    const { m, parts, stage } = e, solid = parts.filter(p => !p.mat.transparent && !p.mat.alphaTest); if (solid.length) e.shade.push({ o: m, set: this.batch(shadowShape(m, solid, stage !== undefined), M.stone, true) });
    if (stage === undefined) for (const p of parts) if (p.mat.alphaTest && !p.mat.transparent && p.geo.attributes.position.count > 300) e.shade.push({ o: p.o, set: this.batch(p.geo, p.mat, true) }); // cut-out cloth and sails (a window pane's shadow is never seen)
  }
  drop(e) { this.release(e.parts); this.release(e.shade, e.stage !== undefined); }
  /** Every frame, once the camera stands still. wl: the water level if the water mirrors the buildings. */
  update(blds, wl) {
    const t = ++this.tick; let ch = false, n = 0;
    for (const b of blds) {
      if (!b.alive) continue; const m = b.mesh; let e = this.of.get(m); n++;
      if (e && e.parts[0].o.geometry !== e.parts[0].geo) { this.drop(e); e = null; ch = true; } // new looks: an upgrade, a wall piece that joined another, a building that was finished
      else if (e && m.userData.stage !== e.stage) { this.release(e.shade, true); e.shade = []; e.stage = m.userData.stage; if (this.shadows) { this.cast(e); ch = true; } } // (see raise.js)
      if (!e) { e = this.adopt(m); ch = true; } e.tick = t;
      if (m.scale.y !== e.sy) { e.sy = m.scale.y; m.updateMatrixWorld(true); ch = true; } // still being built
      const glass = !!e.parts[0].o.userData.solid; if (glass !== e.glass) { e.glass = glass; if (glass) this.scene.add(m); else m.removeFromParent(); }
      const v = m.visible && !glass && (sees(e.x, e.y, e.z, e.r) || (wl !== undefined && sees(e.x, 2 * wl - e.y, e.z, e.r))); if (v !== e.view) { e.view = v; ch = true; }
    }
    if (n !== this.of.size) for (const [m, e] of this.of) if (e.tick !== t) { this.drop(e); if (!m.userData.falls) m.removeFromParent(); this.of.delete(m); ch = true; } // torn down (while it comes crashing down, ruins.js draws it)
    if (ch) { this.stale = true; this.pack('parts', 'view'); }
  }
  /** The buildings that throw a shadow into the picture (on frames that redraw the shadows, after `update`). */
  shade() {
    let ch = this.stale; for (const e of this.of.values()) { const v = e.m.visible && shades(e.x, e.y, e.z, e.r); if (v !== e.cast) { e.cast = v; ch = true; } }
    if (ch) { this.stale = false; this.pack('shade', 'cast'); }
  }
  pack(list, on) {
    const shade = list === 'shade'; for (const l of this.sets.values()) for (const s of l) if (s.shade === shade) s.n = 0;
    for (const e of this.of.values()) if (e[on]) for (const p of e[list]) p.set.put(p.o.matrixWorld);
    for (const l of this.sets.values()) for (const s of l) if (s.shade === shade) s.done();
  }
}
