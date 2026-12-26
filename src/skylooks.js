// What the Skyborn look like: loads their buildings (assets/sky/*.glb, made by tools/blender/skybase.py) and, through anim.js, their troops.
// They are only fetched when a Skyfall match begins. A building file has a 'Body' (painted metal), a 'Glow' (shines by itself) and pieces that
// turn on their own axis, 'Move…' and 'MoveGlow…' (dropfx.js turns them). Until they are here, and where they cannot be loaded, plain shapes stand in.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Builder, M, P } from './geo.js';
import { GM } from './gltfmodels.js';
import { ANIM, loadLazy } from './anim.js';
import { file } from './util.js';

export const SKY = 'skyborn';
/** The file of each building. */
const FILES = { hall: 'lander', reactor: 'reactor', silo: 'silo', dropbay: 'dropbay', hoverbay: 'hoverbay', lab: 'lab', sentry: 'sentry', pod: 'pod' };
const slot = kind => (kind === 'hall' ? 'hall@' + SKY : kind);
/** n, done: files wanted and here; here: all of them; tell: called after each; twin: both sides are Skyborn. */
export const SKYM = { n: 0, done: 0, here: false, tell: null, twin: false };
/** Light that needs no lamp. Stronger than white, so that it blooms. */
export const GLOWMAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(.34, 1.5, 1.95) });
const GLOW2 = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.15, .5, 1.95) }), glow = new Set([GLOWMAT, GLOW2]), twins = new Map();
export const glows = m => glow.has(m);
/** Two friends who both lead the Skyborn (online): the other one's buildings are painted violet instead of teal. main.js sets `twin`. */
export const twinOf = (mat, team) => {
  if (!SKYM.twin || !team) return mat; if (glows(mat)) return GLOW2; let t = twins.get(mat); if (t) return t; t = mat.clone(); twins.set(mat, t);
  const im = mat.map?.image; if (im?.width) try {
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const D = x.getImageData(0, 0, c.width, c.height), d = D.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], g = d[i + 1], b = d[i + 2]; if (Math.min(g, b) - r > 14 + Math.max(g, b) * .12) { d[i] = (r + g * 1.25) / 2; d[i + 1] = r; d[i + 2] = Math.min(255, b * 1.1); } } // (what is clearly more green and blue than red is the paint)
    x.putImageData(D, 0, 0); const T = t.map = new THREE.CanvasTexture(c); T.colorSpace = mat.map.colorSpace; T.flipY = mat.map.flipY; T.wrapS = mat.map.wrapS; T.wrapT = mat.map.wrapT; T.anisotropy = mat.map.anisotropy; T.channel = mat.map.channel;
  } catch { /* this browser won't let us at the picture: then both are teal */ }
  return t;
};
let coming = null;
export function loadSky(pbr) {
  return coming || (coming = (async () => {
    const V = window.BF_VERSION || 'dev', loader = new GLTFLoader(), names = Object.keys(FILES); SKYM.n = names.length + 1;
    const tick = () => { SKYM.done++; SKYM.tell?.(); };
    await Promise.all([...names.map(async kind => {
      try { GM[slot(kind)] = take(await loader.parseAsync(await file(`assets/sky/${FILES[kind]}.glb?v=${V}`), 'assets/sky/'), pbr); } catch (e) { console.warn('Could not load', FILES[kind], e); }
      tick();
    }), loadLazy('sky').then(tick, tick)]);
    SKYM.here = true;
  })());
}
/** One shape for each material; what turns keeps its own axis. */
function take(gltf, pbr) {
  gltf.scene.updateMatrixWorld(true); const still = new Map(), moves = [], mats = new Map(), box = new THREE.Box3(), _m = new THREE.Matrix4();
  const mat = m => {
    if (/glow/i.test(m.name)) return GLOWMAT; let t = mats.get(m); if (t) return t;
    if (m.map) m.map.anisotropy = 4; t = pbr ? m : new THREE.MeshLambertMaterial({ map: m.map, color: m.color, name: m.name }); if (pbr) { m.envMapIntensity = 1.1; }
    mats.set(m, t); return t;
  };
  gltf.scene.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry.clone(), move = o.name.startsWith('Move') || o.parent?.name.startsWith('Move'), nm = o.name.startsWith('Move') ? o.name : o.parent?.name || '';
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const at = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld); _m.copy(o.matrixWorld); if (move) _m.setPosition(0, 0, 0); g.applyMatrix4(_m); g.computeBoundingBox();
    if (move) { moves.push({ name: nm.replace(/^Move(Glow)?_?/, '').replace(/[._]?\d+$/, ''), geo: g, mat: mat(o.material), at }); return; }
    box.union(g.boundingBox); const k = mat(o.material); if (!still.has(k)) still.set(k, []); still.get(k).push(g);
  });
  return { info: {}, box, moves, parts: [...still].map(([m, l]) => ({ geo: l.length > 1 ? mergeGeometries(l) : l[0], mat: m })) };
}
/** The turning pieces of a building ([] = none). */
export const movesOf = kind => GM[slot(kind)]?.moves || [];

/** A building as it stands. still: with its turning pieces fixed on (button pictures and the preview under your finger). */
export function skyMesh(kind, shadows, still, team = 0) {
  const m = GM[slot(kind)]; if (!m) { const o = new THREE.Mesh(skyGeo(kind), M.stone); o.castShadow = shadows; o.receiveShadow = true; return o; }
  const g = new THREE.Group(); g.userData.glb = true;
  for (const p of m.parts) { const o = new THREE.Mesh(p.geo, twinOf(p.mat, team)); o.castShadow = shadows && p.mat !== GLOWMAT; o.receiveShadow = true; g.add(o); }
  if (still) for (const p of m.moves) { const o = new THREE.Mesh(p.geo, twinOf(p.mat, team)); o.position.copy(p.at); g.add(o); }
  return g;
}
export function skyGhost(kind, mat) {
  const o = skyMesh(kind, false, true); o.traverse(c => { if (c.isMesh) c.material = mat; }); if (!o.isMesh) o.userData.ghost = true; return o;
}
// ---------- stand-ins ----------
const HULL = 0xaab4bd, DARK = 0x3a434c, TEAL = 0x19a7ba, LAMP = 0x2a2018, plain = new Map(), box = (b, c, x, y, z, w, h, d, ry = 0) => b.add(P.box, c, x, y, z, 0, ry, 0, w, h, d);
export function skyGeo(kind) {
  let g = plain.get(kind); if (g) return g; const b = new Builder(), legs = (r, h) => { for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { box(b, DARK, x * r, h / 2, z * r, .35, h, .35); box(b, DARK, x * r, .08, z * r, .8, .16, .8); } };
  if (kind === 'hall') { legs(2.6, 1.6); box(b, HULL, 0, 2.6, 0, 6.2, 2.2, 5.2); box(b, TEAL, 0, 3.8, 0, 5.2, .3, 4.2); box(b, HULL, 0, 4.6, -.4, 3.4, 1.6, 3); box(b, LAMP, 0, 4.9, 1.12, 2.6, .5, .1); for (const x of [-3.2, 3.2]) b.add(P.cyl(.8, .9, 3.4, 12), DARK, x, 2.4, -.6); }
  else if (kind === 'reactor') { b.add(P.cyl(1.5, 1.7, 1, 12), HULL, 0, .5, 0); b.add(P.cyl(.7, .7, 3, 12), LAMP, 0, 2.2, 0); b.add(P.cyl(1.1, 1.1, .4, 12), TEAL, 0, 3.8, 0); for (let i = 0; i < 4; i++) box(b, DARK, Math.cos(i * 1.57 + .78) * 1.2, 2, Math.sin(i * 1.57 + .78) * 1.2, .25, 3.4, .25); }
  else if (kind === 'silo') { box(b, DARK, 0, .3, 0, 3.4, .6, 3.4); b.add(P.cyl(1.2, 1.2, 2.4, 14), HULL, 0, 1.8, 0); b.add(P.cone(1.25, .9, 14), TEAL, 0, 3.4, 0); }
  else if (kind === 'dropbay') { legs(2, .8); box(b, HULL, 0, 1.9, -.3, 5, 2.6, 4); box(b, DARK, 0, 1.4, 1.75, 2.4, 1.9, .2); box(b, TEAL, 0, 3.3, -.3, 4.4, .3, 3.4); }
  else if (kind === 'hoverbay') { legs(2.1, .7); box(b, HULL, 0, 1.7, -1.4, 5.2, 2.2, 2.2); box(b, DARK, 0, .7, .9, 4.4, .4, 2.6); for (const x of [-2.3, 2.3]) box(b, TEAL, x, 1.8, .9, .4, 2, 2.6); }
  else if (kind === 'lab') { b.add(P.cyl(1.9, 2.1, 1.4, 8), HULL, 0, .7, 0); b.add(P.ball(1.5, 14, 10), LAMP, 0, 1.6, 0); box(b, TEAL, 1.6, 2.6, -1, .3, 3, .3); }
  else if (kind === 'pod') { for (const a of [1.05, 3.14, 5.24]) box(b, TEAL, Math.sin(a) * .85, .7, Math.cos(a) * .85, .3, 1.4, .5, a); b.add(P.cyl(.72, .62, 1.6, 8), HULL, 0, 1.2, 0); b.add(P.cone(.72, .9, 8), TEAL, 0, 2.4, 0); box(b, LAMP, 0, 1.2, .68, .5, .9, .1); }
  else { b.add(P.cyl(.6, .8, 1, 10), DARK, 0, .5, 0); box(b, HULL, 0, 1.5, 0, .9, .7, 1); box(b, DARK, -.25, 1.5, 1, .16, .16, 1.4); box(b, DARK, .25, 1.5, 1, .16, .16, 1.4); }
  plain.set(kind, g = b.build()); return g;
}
/** Are their figures here? (dropfx.js draws beams from the robots' arms) */
export const figuresHere = () => !!ANIM.rigs.miner;
