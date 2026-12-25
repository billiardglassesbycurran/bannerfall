// How a building goes up: from the ground, course by course, instead of being stretched. While it is unfinished its model is drawn from
// a copy of its shapes in which nothing stands higher than the work has got: pieces that begin above that line are not there yet, the
// others end at it. Each copy belongs to one building and is thrown away when that is finished (`mesh.userData.stage` tells town.js).
import * as THREE from 'three';

const plans = new WeakMap(), STAGES = 12;
/** Of one shape: its corners, how low the piece each corner belongs to begins (a beam, a wall, a roof), and how high it nearly all reaches. */
function plan(geo) {
  let p = plans.get(geo); if (p) return p;
  const P = geo.attributes.position, n = P.count, I = geo.index, m = I ? I.count : n, up = new Int32Array(n), src = new Float32Array(n * 3), at = new Map();
  const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[b] = a; };
  for (let i = 0; i < n; i++) {
    up[i] = i; const x = src[i * 3] = P.getX(i), y = src[i * 3 + 1] = P.getY(i), z = src[i * 3 + 2] = P.getZ(i);
    const k = (Math.round(x * 200) + 4000) + 8000 * ((Math.round(y * 200) + 4000) + 8000 * (Math.round(z * 200) + 4000)), o = at.get(k); // corners within half a centimetre belong together
    if (o === undefined) at.set(k, i); else join(o, i);
  }
  const tri = (t, k) => (I ? I.getX(t + k) : t + k); for (let t = 0; t < m; t += 3) { join(tri(t, 0), tri(t, 1)); join(tri(t, 0), tri(t, 2)); }
  const low = new Float32Array(n).fill(Infinity), lo = new Float32Array(n); for (let i = 0; i < n; i++) { const r = root(i); low[r] = Math.min(low[r], src[i * 3 + 1]); } for (let i = 0; i < n; i++) lo[i] = low[root(i)];
  const bins = new Float64Array(200), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let all = 0; // how much there is to build at each height (10 cm steps)
  for (let t = 0; t < m; t += 3) { a.fromArray(src, tri(t, 0) * 3); b.fromArray(src, tri(t, 1) * 3).sub(a); c.fromArray(src, tri(t, 2) * 3).sub(a); const s = b.clone().cross(c).length(); all += s; bins[Math.min(199, Math.max(0, Math.round((a.y + (b.y + c.y) / 3) * 10)))] += s; }
  let top = 199, left = all * .012; while (top > 5 && (left -= bins[top]) > 0) top--; // (flagpoles and spires do not count)
  p = { src, lo, top: top / 10 + .1 }; plans.set(geo, p); return p;
}

export class Raise {
  constructor(mesh) { this.mesh = mesh; this.parts = []; this.k = -1; }
  copy(o) {
    const g = o.geometry, geo = g.clone(), n = g.attributes.position.count, p = plan(g); if (!g.boundingBox) g.computeBoundingBox(); if (!g.boundingSphere) g.computeBoundingSphere();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); geo.boundingBox = g.boundingBox.clone(); geo.boundingSphere = g.boundingSphere.clone();
    if (this.mesh.userData.glb && !o.userData.extra) { // the bought models are open shells: as long as they have no roof you see the walls from inside, too
      const a = g.index ? g.index.array : null, m = a ? a.length : n, ix = new (n > 65535 ? Uint32Array : Uint16Array)(m * 2); for (let i = 0; i < m; i += 3) for (let k = 0; k < 3; k++) { ix[i + k] = a ? a[i + k] : i + k; ix[m + i + k] = a ? a[i + 2 - k] : i + 2 - k; }
      geo.setIndex(new THREE.BufferAttribute(ix, 1));
    }
    o.geometry = geo; return { o, whole: g, geo, plan: p };
  }
  /** k: how far the work has got (0 to 1). */
  to(k) {
    const list = this.parts; let i = 0, fresh = false, top = 0;
    this.mesh.traverse(o => { if (!o.isMesh) return; const p = list[i]; if (!p || p.geo !== o.geometry) { p?.geo.dispose(); list[i] = this.copy(o); fresh = true; } i++; }); // (a wall tower gets a new shape when its neighbours change)
    if (!fresh && Math.abs(k - this.k) < .008) return; this.k = k; this.mesh.userData.stage = Math.floor(k * STAGES);
    for (const { o, plan } of list) if (!o.userData.extra) top = Math.max(top, o.position.y + plan.top * o.scale.y); const y = .1 + (top - .1) * (.04 + .96 * k);
    for (const { o, geo, plan: { src, lo } } of list) {
      const P = geo.attributes.position, a = P.array, h = (y - o.position.y) / o.scale.y;
      for (let v = 0, j = 0; v < lo.length; v++, j += 3) if (lo[v] >= h) a[j] = a[j + 1] = a[j + 2] = 0; else { a[j] = src[j]; a[j + 1] = Math.min(src[j + 1], h); a[j + 2] = src[j + 2]; }
      P.needsUpdate = true;
    }
  }
  /** Finished: the building gets its own shapes back. */
  done() { for (const p of this.parts) if (p.o.geometry === p.geo) p.o.geometry = p.whole; this.drop(); }
  drop() { for (const p of this.parts) p.geo.dispose(); this.parts = []; delete this.mesh.userData.stage; }
}
