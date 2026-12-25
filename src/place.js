// Placing buildings: the see-through preview (green = you can build here, red = you can't) and the squares of ground it
// will stand on. The taps and clicks themselves are handled in main.js and rts.js.
import * as THREE from 'three';
import { N, WL, blocked, heightAt } from './world.js';

// Two looks per colour: the built-in shapes carry their own colours per corner, the loaded models have none (asking for them would draw those black).
const MATS = [[0x86ec90, 0x0f5a18, .58], [0xff7460, 0x7a1208, .62]].map(([color, emissive, opacity]) => [true, false].map(vertexColors =>
  new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: vertexColors ? .5 : 1, opacity, vertexColors, transparent: true, fog: false }))); // fog: false = as bright at night and over unexplored land
/** Colour a preview (one shape or a group of parts) green or red. */
export function paintGhost(obj, ok) {
  const m = MATS[ok ? 0 : 1]; obj.traverse(o => { if (o.isMesh) o.material = m[o.geometry.attributes.color ? 0 : 1]; });
}

const MAXC = 100, GREEN = [.25, .95, .32], RED = [1, .16, .1], FREE = [.62, .5, .32]; // FREE: room here, but not for the whole building
export const cellFree = (x, z) => x >= 4 && z >= 4 && x < N - 4 && z < N - 4 && blocked[z * N + x] === 0;
/** The squares a building will cover, lying on the ground: red ones show what is in the way. */
export class Footprint {
  constructor(scene) {
    const ix = []; for (let i = 0; i < MAXC; i++) { const k = i * 4; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    const g = this.geo = new THREE.BufferGeometry(); g.setIndex(ix);
    for (const k of ['position', 'color']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(MAXC * 12), 3));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .5, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false; scene.add(this.mesh);
  }
  put(n, x, z, col) {
    const P = this.geo.attributes.position, C = this.geo.attributes.color;
    for (let k = 0; k < 4; k++) { const vx = x + (k & 1 ? .95 : .05), vz = z + (k & 2 ? .95 : .05), i = n * 4 + k; P.setXYZ(i, vx, Math.max(heightAt(vx, vz), WL) + .07, vz); C.setXYZ(i, col[0], col[1], col[2]); }
  }
  done(n) { this.geo.setDrawRange(0, n * 6); this.geo.attributes.position.needsUpdate = this.geo.attributes.color.needsUpdate = true; this.mesh.visible = true; }
  /** s × s squares from (cx, cz), all green when the spot is allowed. If not, the taken squares are red (every square when it is the slope or an enemy). */
  show(cx, cz, s, ok) {
    let any = false, n = 0; if (!ok) for (let i = 0; i < s * s && !any; i++) any = !cellFree(cx + i % s, cz + (i / s | 0));
    for (let z = cz; z < cz + s; z++) for (let x = cx; x < cx + s && n < MAXC; x++) this.put(n++, x, z, ok ? GREEN : any && cellFree(x, z) ? FREE : RED);
    this.done(n);
  }
  /** The squares under a wall or fence line: [[x, z, allowed], ...] */
  line(cells) { let n = 0; for (const [x, z, ok] of cells) if (n < MAXC) this.put(n++, x, z, ok ? GREEN : RED); this.done(n); }
  hide() { this.mesh.visible = false; }
}
