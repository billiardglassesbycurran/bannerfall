// Custom 3D models (made with Tripo / cleaned by Blender, see tools/models.py) listed in assets/models/manifest.json.
// Each model is flattened into one merged geometry per material so it can be instanced (trees) or placed cheaply.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paint, ownShape, SKIP } from './looks.js';

const V = window.BF_VERSION || 'dev';
/** slot -> { info (manifest entry), parts: [{ geo, mat }], box: Box3 } */
export const GM = {};
/** The window-glass materials: lit from inside at night (sky.js). */
export const GLASS = [];

function flatten(root, pbr, bright = 1) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  root.traverse(o => {
    if (!o.isMesh) return;
    for (const [gi, mat] of (Array.isArray(o.material) ? o.material : [o.material]).entries()) {
      let g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      if (Array.isArray(o.material)) { const grp = o.geometry.groups[gi]; if (!grp) continue; g = g.index ? g.toNonIndexed() : g; } // rare multi-material meshes
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.attributes.normal) g.computeVertexNormals();
      if (g.index) g = g.toNonIndexed();
      const key = mat.uuid; if (!byMat.has(key)) byMat.set(key, { mat, geos: [] }); byMat.get(key).geos.push(g);
    }
  });
  const parts = [];
  for (const { mat, geos } of byMat.values()) {
    let m = mat;
    if (!pbr) m = new THREE.MeshLambertMaterial({ map: mat.map || null, color: mat.color || 0xffffff, transparent: mat.transparent, alphaTest: mat.alphaTest || 0, side: mat.side, name: mat.name });
    // glTF 'blend' materials (e.g. the caravel ship) are see-through and don't write depth, so the water (drawn after) covered
    // the whole hull. Fully opaque-looking ones become solid; cut-out edges (leaves, rigging) keep a hard alpha cut instead.
    if (m.transparent && (m.opacity ?? 1) > .98) { m.transparent = false; m.depthWrite = true; m.alphaTest = Math.max(m.alphaTest || 0, .5); m.needsUpdate = true; }
    if (m.map) m.map.anisotropy = 4;
    if (bright !== 1 && m.color) m.color.multiplyScalar(bright); // some packs bake their textures darker than the game's light
    if (/^MI_(glass|window)/.test(m.name) && m.emissive) { m.emissive.set(0xffb04a); m.emissiveIntensity = 0; GLASS.push(m); }
    parts.push({ geo: mergeGeometries(geos), mat: m });
  }
  return parts;
}

export async function loadModels(pbr) {
  // assets/models = free (CC) models in this repo; assets/paid = licensed models from the private bannerfall-paid repo,
  // copied in only when the website is built (absent elsewhere, so the free ones are used). Paid ones win.
  const manifest = {};
  for (const dir of ['assets/models', 'assets/paid']) {
    try {
      const r = await fetch(`${dir}/manifest.json?v=${V}`); if (!r.ok) continue;
      for (const [slot, info] of Object.entries(await r.json()))
        if (!SKIP.has(slot) && info && typeof info.file === 'string' && /^[\w@-]+\.glb$/.test(info.file)) manifest[slot] = { ...info, dir };
    } catch { /* no models there */ }
  }
  const loader = new GLTFLoader(), all = Object.entries(manifest), get = async ([slot, info]) => {
    try {
      const gltf = await loader.loadAsync(`${info.dir}/${info.file}?v=${V}`);
      const parts = flatten(gltf.scene, pbr, Math.min(2, Math.max(.5, +info.bright || 1))), box = new THREE.Box3();
      for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
      GM[slot] = { info, parts, box };
    } catch (e) { console.warn('Could not load custom model', slot, e); }
  };
  ships = () => Promise.all(all.filter(([slot]) => LATE.includes(slot)).map(get)); await Promise.all(all.filter(([slot]) => !LATE.includes(slot)).map(get));
  return GM;
}
/** Nobody sails in the first minute, and the ships are a large part of all there is to download: they are fetched while the menu is already up. */
export const LATE = ['fishboat', 'transport', 'warship', 'fireship', 'cog', 'galleon'];
let ships = null, shipsP = null;
export const loadShips = () => shipsP || (shipsP = ships ? ships() : Promise.resolve());

/** Parts for a building, scaled so the model sits inside its footprint. A people's own look ('barracks@chinese') wins over the shared one. */
export const fitK = (m, size, grow = 1) => { // `size`: the footprint the model was prepared for; `grow`: how much bigger the building stands in the game
  const w = Math.max(m.box.max.x - m.box.min.x, m.box.max.z - m.box.min.z);
  return Math.min(1, (size * (size <= 2 ? 1.45 : 1.02)) / Math.max(w, .01)) * grow * (size <= 2 ? .82 : 1);
};
/** The model a people uses for a building, or null = the built-in shape (looks.js decides). */
export const modelFor = (kind, civ) => (civ && GM[kind + '@' + civ]) || (ownShape(kind, civ) ? null : GM[kind]) || null;
const TALL = { hall: 1.2 }; // long, low models stand a little taller, so the doors are not too small for a soldier
export function buildingParts(kind, size, civ, grow = 1) {
  const m = modelFor(kind, civ); if (!m) return null;
  // fit the footprint; small buildings (houses) may spill over it a little so they aren't dwarfed by the soldiers
  const k = fitK(m, size, grow), tall = TALL[kind] || 1;
  return m.parts.map(p => ({ geo: k === 1 && tall === 1 ? p.geo : p.geo.clone().scale(k, k * tall, k), mat: paint(p.mat, civ) }));
}
