// The graphics driver builds a shader the first time something needs it, and the game stands still meanwhile: a second or more on a phone
// for the first catapult or the first castle. So it gets the whole list ahead of time, bit by bit, and builds them in the background.
import * as THREE from 'three';
import { M } from './geo.js';
import { GM } from './gltfmodels.js';
import { NAT } from './nature.js';
import { ANIM, unitMaterial, shadowMaterial } from './anim.js';
import { shadeMaterials } from './scenery.js';

const geo = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) geo.setAttribute(k, new THREE.Float32BufferAttribute(3 * n, n)); // (never drawn)
const one = m => new THREE.Mesh(geo, m), many = (m, tinted) => { const o = new THREE.InstancedMesh(geo, m, 1); if (tinted) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3), 3); return o; };
const cast = (d, m) => { d.side = [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][m.side]; d.map = m.map || null; d.alphaTest = m.alphaTest; return d; }; // set up as three.js does for the shadow picture
const models = () => Object.values(GM).flatMap(m => m.parts.map(p => p.mat));

/** Everything that may turn up later in a match, as stand-ins, and what those things cast their shadows with. color: my side's colour. */
export function later(color, shadows) {
  const l = [one(M.stone), one(M.vc), many(M.stone), many(M.vc), many(M.cloth), many(M.metal, true), one(new THREE.MeshBasicMaterial()), one(new THREE.MeshBasicMaterial({ transparent: true })), one(new THREE.MeshBasicMaterial({ transparent: true, map: M.vc.map || GM.house?.parts[0].mat.map || null }))];
  l.push(one(new THREE.MeshStandardMaterial({ color: 0x222222 }))); if (!M.pbr) l.push(one(new THREE.MeshLambertMaterial())); // cannonballs; the things in your hands
  l.push(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ transparent: true }))); // rain
  const d = [false, true].map(tinted => many(cast(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), M.cloth), tinted));
  for (const m of [...models(), ...Object.values(NAT.props || {}).flat().map(p => p.mat), ...(NAT.stump ? [NAT.stump.mat] : [])]) { l.push(many(m)); if (m.alphaTest && !m.transparent) d.push(many(cast(shadeMaterials(m)[1], m))); }
  const seen = new Set(); for (const k in ANIM.kinds) { // one unit for each sort of figure (with or without a picture, a relief picture, cut-out hair...)
    const def = ANIM.kinds[k], rig = ANIM.rigs[def.model], sort = rig && [!!rig.map, !!rig.nmap, rig.alphaTest, rig.double].join(); if (!rig || seen.has(sort)) continue; seen.add(sort);
    const m = unitMaterial(rig, def, color); l.push(many(m)); d.push(many(cast(shadowMaterial(rig), m)));
  }
  const def = ANIM.kinds.hero, rig = ANIM.rigs[def.model]; if (rig) { const live = { bones: { value: null }, tool: { value: 0 } }, m = unitMaterial(rig, def, color, live); l.push(one(m)); d.push(one(cast(shadowMaterial(rig, live), m))); } // the figure you play as (live.js)
  return [l, shadows ? d : []];
}
/** What the button pictures are drawn with (icons.js). */
export function pictures() {
  const l = [one(M.stone), one(M.cloth), one(M.metal)], seen = new Set(), map = GM.house?.parts[0].mat.map || null; if (ANIM.on) l.push(one(new THREE.MeshStandardMaterial({ map, vertexColors: true })));
  for (const { alphaTest, side, transparent, map: photo } of models()) { const k = [!!photo, alphaTest > 0, side, transparent].join(); if (!seen.has(k)) { seen.add(k); l.push(one(new THREE.MeshLambertMaterial({ map: photo && map, alphaTest, side, transparent }))); } }
  return l;
}
/** Order the shaders for these jobs ({ list, scene, camera, target: what it will be drawn into }), a few milliseconds' worth at a time. */
export function warm(renderer, jobs) {
  const g = new THREE.Group(); // (its children are only lent to it: nothing is taken out of the scene)
  renderer.compile(g, jobs[0].camera, jobs[0].scene); // (counts the lights: else the very first shadow picture is drawn with shaders for none, and they are all built a second time)
  const step = () => {
    for (const end = performance.now() + 4; jobs.length && performance.now() < end;) {
      const j = jobs[0]; if (!j.list.length) { jobs.shift(); continue; }
      const was = renderer.getRenderTarget(); g.children = [j.list.shift()]; renderer.setRenderTarget(j.target); renderer.compile(g, j.camera, j.scene); renderer.setRenderTarget(was);
    }
    if (jobs.length) setTimeout(step, 40);
  };
  setTimeout(step, 300);
}
