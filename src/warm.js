// The graphics driver builds a shader the first time something needs it, and the game stands still meanwhile: a second or more on a phone
// for the first catapult or the first castle. So it gets the whole list ahead of time, bit by bit, and builds them in the background.
import * as THREE from 'three';
import { M } from './geo.js';
import { GM } from './gltfmodels.js';
import { NAT } from './nature.js';
import { ANIM, unitMaterial, shadowMaterial, ghostMaterial } from './anim.js';
import { shadeMaterials } from './scenery.js';
import { paint } from './looks.js';
import { hullMat } from './models.js';

const geo = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(3 * n, n)); // (never drawn)
const one = m => new THREE.Mesh(geo, m), many = (m, tinted) => { const o = new THREE.InstancedMesh(geo, m, 1); if (tinted) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); return o; };
const cast = (d, m) => { d.side = [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side]; d.map = m.map || null; d.alphaTest = m.alphaTest; return d; }; // set up as three.js does for the shadow picture
const photo = () => GM.house?.parts[0].mat.map || NAT.rocks?.[0]?.mat.map || null; // (any picture will do)
const models = () => Object.values(GM).flatMap(m => m.parts.map(p => paint(p.mat, 'romans'))); // (all peoples' colours are drawn by the same shader)

/** Everything that may turn up later in a match, as stand-ins, and what those things cast their shadows with. color: my side's colour.
 * more: only the models that were still on their way at the start. */
export function later(color, shadows, more) {
  const solid = [], cut = [], add = m => { solid.push(many(m)); if (m.alphaTest && !m.transparent) cut.push(many(cast(shadeMaterials(m)[1], m))); };
  if (more) { models().forEach(add); return [solid, shadows ? cut : []]; }
  const l = [one(M.stone), one(M.vc), many(M.stone), many(M.vc), many(M.cloth), many(M.metal, true), one(new THREE.MeshBasicMaterial()), one(new THREE.MeshBasicMaterial({ transparent: true })), one(new THREE.MeshBasicMaterial({ transparent: true, map: photo() }))];
  l.push(one(new THREE.MeshStandardMaterial({ color: 0x222222 }))); if (!M.pbr) l.push(one(new THREE.MeshLambertMaterial())); // cannonballs; the things in your hands
  // the mark of an order, the building you are placing and the squares under it, scorched ground, ships and engines of planks, the cloak and what you hold in hero view
  const map = photo(), soft = geo.clone().setAttribute('color', new THREE.Float32BufferAttribute(12, 4)), L = o => new THREE.MeshLambertMaterial(o), S = o => (M.pbr ? new THREE.MeshStandardMaterial(o) : L(o)), planks = hullMat();
  for (const m of [L({ transparent: true, fog: false }), L({ transparent: true, fog: false, vertexColors: true }), new THREE.MeshBasicMaterial({ transparent: true, fog: false, vertexColors: true }), new THREE.MeshBasicMaterial({ transparent: true, fog: false }), S({ map }), S({ map, normalMap: M.pbr ? map : null, vertexColors: true }), S({ side: THREE.BackSide }), S({ side: THREE.DoubleSide }), S({ vertexColors: true })]) l.push(one(m));
  l.push(new THREE.Mesh(soft, L({ transparent: true, vertexColors: true })), many(planks), new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true })));
  const dark = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const d = [false, true].map(tinted => many(cast(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), M.cloth), tinted)); d.push(one(cast(dark(), M.cloth)), one(cast(dark(), { map, side: THREE.FrontSide, alphaTest: 0 })), many(cast(dark(), { map, side: THREE.FrontSide, alphaTest: 0 })), many(cast(dark(), planks)));
  for (const m of [...models(), ...Object.values(NAT.props || {}).flat().map(p => p.mat), ...(NAT.stump ? [NAT.stump.mat] : [])]) add(m); l.push(...solid); d.push(...cut);
  const seen = new Set(); for (const k in ANIM.kinds) { // one unit for each sort of figure (with or without a picture, a relief picture, cut-out hair...)
    const def = ANIM.kinds[k], rig = ANIM.rigs[def.model], sort = rig && [!!rig.map, !!rig.nmap, !!rig.mr, rig.alphaTest, rig.double].join(); if (!rig || seen.has(sort)) continue; seen.add(sort);
    const m = unitMaterial(rig, def, color); l.push(many(m)); d.push(many(cast(shadowMaterial(rig), m)));
    if (seen.size === 1) l.push(many(ghostMaterial(rig, color))); // (soldiers behind trees)
    l.push(one(unitMaterial(rig, def, color, { bones: { value: null }, tool: { value: 0 } }))); // (the same one when you play as him: live.js)
  }
  const def = ANIM.kinds.hero, rig = ANIM.rigs[def.model]; if (rig) { const live = { bones: { value: null }, tool: { value: 0 } }, m = unitMaterial(rig, def, color, live); l.push(one(m)); d.push(one(cast(shadowMaterial(rig, live), m))); } // the figure you play as (live.js)
  return [l, shadows ? d : []];
}
/** What the button pictures are drawn with (icons.js). */
export function pictures() {
  const l = [one(M.stone), one(M.cloth), one(M.metal)], seen = new Set(), map = photo(); l.push(one(hullMat())); if (ANIM.on) for (const alphaTest of [0, .5]) l.push(one(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest })));
  for (const { alphaTest, side, transparent, map: pic, _userObc: own } of models()) { const k = [!!pic, alphaTest > 0, side, transparent, !!own].join(); if (!seen.has(k)) { seen.add(k); const m = new THREE.MeshLambertMaterial({ map: pic && map, alphaTest, side, transparent }); if (own) m.onBeforeCompile = own; l.push(one(m)); } }
  return l;
}
/** Order the shaders for these jobs ({ list, scene, camera, target: what it will be drawn into }), a few milliseconds' worth at a time.
 * The answer's `ordered` turns true once all of them are being built. */
export function warm(renderer, jobs) {
  const state = { ordered: false }, g = new THREE.Group(); // (its children are only lent to it: nothing is taken out of the scene)
  renderer.compile(g, jobs[0].camera, jobs[0].scene); // (counts the lights: else the very first shadow picture is drawn with shaders for none, and they are all built a second time)
  const step = () => {
    for (const end = performance.now() + 4; jobs.length && performance.now() < end;) {
      const j = jobs[0]; if (!j.list.length) { jobs.shift(); continue; }
      const was = renderer.getRenderTarget(); g.children = [j.list.shift()]; renderer.setRenderTarget(j.target); renderer.compile(g, j.camera, j.scene); renderer.setRenderTarget(was);
    }
    if (jobs.length) setTimeout(step, 40); else state.ordered = true;
  };
  setTimeout(step, 300); return state;
}
