// Placing buildings: the see-through preview (green = you can build here, red = you can't) and the squares of ground it
// will stand on. The taps and clicks themselves are handled in main.js and rts.js.
import * as THREE from 'three';
import { N, WL, blocked, heightAt } from './world.js';
import { bldAt } from './game.js';
import { BD } from './data.js';
import { dropWhy } from './skyborn.js';

// Two looks per colour: the built-in shapes carry their own colours per corner, the loaded models have none (asking for them would draw those black).
const MATS = [[0x86ec90, 0x0f5a18, .58], [0xff7460, 0x7a1208, .62]].map(([color, emissive, opacity]) => [true, false].map(vertexColors =>
  new THREE.MeshLambertMaterial({ color, emissive, emissiveIntensity: vertexColors ? .5 : 1, opacity, vertexColors, transparent: true, fog: false }))); // fog: false = as bright at night and over unexplored land
/** Colour a preview (one shape or a group of parts) green or red. */
export function paintGhost(obj, ok) {
  const m = MATS[ok ? 0 : 1]; obj.traverse(o => { if (o.isMesh) o.material = m[o.geometry.attributes.color ? 0 : 1]; });
}

const onWall = t => t === 'gate' || t === 'walltower'; // these may also replace a piece of your own wall
export const spotOK = (g, type, cx, cz) => (g.canPlace(type, cx, cz) && !(BD[type].sky && dropWhy(g, 0, type, cx, cz))) || (onWall(type) && !!g.gateSpot(0, cx, cz));
/** The allowed spot nearest to (cx, cz), at most `far` squares away, that the player can see (seen(x, z) of its middle). Gates look for your wall first. */
export function freeSpot(g, type, cx, cz, far, seen) {
  const s = BD[type].size;
  for (const test of onWall(type) ? [(x, z) => g.gateSpot(0, x, z), spotOK.bind(null, g, type)] : [spotOK.bind(null, g, type)]) {
    let best = null, bd = 1e9;
    for (let r = 0; r <= far && !(best && r * r > bd); r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : Math.max(1, 2 * r)) {
      const d = dx * dx + dz * dz; if (d < bd && test(cx + dx, cz + dz) && seen(cx + dx + s / 2, cz + dz + s / 2)) { bd = d; best = [cx + dx, cz + dz]; }
    }
    if (best) return best;
  }
  return null;
}
/** Why you can't build here, in a few words. */
export function whyNot(g, type, cx, cz) {
  const s = BD[type].size, n = {}; let lo = 1e9, hi = -1e9;
  if (cx < 4 || cz < 4 || cx + s > N - 4 || cz + s > N - 4) return 'Too close to the edge of the map.';
  if (BD[type].dock) return 'A Dock goes on the shore: half on land, half on deep water.';
  for (let z = cz; z < cz + s; z++) for (let x = cx; x < cx + s; x++) {
    const v = blocked[z * N + x], h = heightAt(x + .5, z + .5); lo = Math.min(lo, h); hi = Math.max(hi, h);
    const k = bldAt[z * N + x] ? 'A building is' : v === 2 ? 'Trees are' : v === 3 ? 'Rocks are' : v === 6 ? 'Berry bushes are' : v === 1 ? h < WL + .1 ? 'Water is' : 'A cliff is' : v ? 'Something is' : ''; if (k) n[k] = (n[k] || 0) + 1;
  }
  const worst = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; if (worst) return worst + ' in the way.';
  if (hi - lo > 1.3) return 'The ground is too steep here.';
  return (BD[type].sky && g.canPlace(type, cx, cz) && dropWhy(g, 0, type, cx, cz)) || 'Enemies are standing here.';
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
