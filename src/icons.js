// Button pictures. Buildings and units get a small portrait rendered from their real 3D model (so the picture always
// matches the game, made once and cached); actions and upgrades get small drawn symbols (inline SVG).
import * as THREE from 'three';
import { buildingMesh, figureGroup, TEAM } from './models.js';
import { ANIM } from './anim.js';
import { UD } from './data.js';
import { CHAMP_ABIL } from './champions.js';
import { GM, modelFor } from './gltfmodels.js';

let R = null, scene = null, cam = null, rt = null;
const cache = new Map(), PX = 160; // sharp on a phone's dense screen, where a button picture is about 40-50 CSS px wide
let hemi = null, sun = null;
export function initIcons(renderer) {
  R = renderer;
  scene = new THREE.Scene();
  hemi = new THREE.HemisphereLight(0xeef4ff, 0x7a6a50, 1.6); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff0d8, 2.6); sun.position.set(3, 6, 5); scene.add(sun);
  cam = new THREE.PerspectiveCamera(28, 1, .1, 200);
  rt = new THREE.WebGLRenderTarget(PX, PX, { samples: 4 }); rt.texture.colorSpace = THREE.SRGBColorSpace;
}
/** Its model has only just arrived: take a new picture the next time. */
export const newPortrait = key => { for (const k of [...cache.keys()]) if (k.startsWith(key + '|')) cache.delete(k); };
export const iconStage = () => ({ scene, cam, rt });
// a building's picture changes with its upgrades only if it is one of the built-in shapes (the 3D models and the people always look the same)
const name = (key, team, style, look) => `${key}|${style}|${key[0] === 'b' && !modelFor(key.slice(2), look.civ || style) ? Object.values(look).join('.') : ''}|${TEAM[team] ?? team}`; // team: 0, 1 or a colour
// The 3D models' photos are 1000 pixels wide: far too much for a button, and sending them to the graphics card makes the game stop for a
// moment. So the small pictures use plain materials with photos of 128 pixels, shrunk in the background.
const tiny = new Map(), small = new Map(), T = 128;
const bitmap = async img => { try { return await createImageBitmap(img, { resizeWidth: T, resizeHeight: T, resizeQuality: 'medium' }); } catch { return shrink(img); } };
const shrink = img => { const cv = document.createElement('canvas'); cv.width = cv.height = T; const cx = cv.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, T, T); return cv; };
/** The plain copy of a model's material; img: its photo at button size. */
function plainMat(m, img) {
  let t = tiny.get(m); if (t) return t; let map = null;
  if (m.map) { map = small.get(m.map.source); if (!map && img) { map = m.map.clone(); map.source = new THREE.Source(img); map.anisotropy = 1; map.needsUpdate = true; small.set(m.map.source, map); } }
  tiny.set(m, t = new THREE.MeshLambertMaterial({ map, color: m.color, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side })); t.forceSinglePass = true; if (m._userObc) t.onBeforeCompile = m._userObc; return t; // (the last: a people's own colours, see paint in looks.js)
}
const photos = type => Object.keys(GM).filter(k => k === type || k.startsWith(type + '@')).flatMap(k => GM[k].parts.map(p => p.mat)).filter(m => !tiny.has(m));
/** Creatures: where the head is and how much of them fits in the picture (x, y, z, radius); dark coats need more light. */
const FACE = { dragon: [0, 1.5, 2, 1.9], griffon: [0, 1.5, .6, 1.15], barghest: [0, .72, .4, .72], ironclad: [0, 1.3, .2, .62], trooper: [0, 1.42, .05, .52], scorcher: [0, 1.38, .02, .56], captain: [0, 1.46, .02, .54], miner: [0, .66, .05, .74], skimmer: [0, .66, .05, 1.28], hovertank: [0, .85, .1, 1.75], gunship: [0, .72, 0, 1.55], admiral: [0, 1.5, .02, .58], blackknight: [0, 1.6, .04, .46], warlord: [0, 1.56, .04, .42], chief: [0, 1.52, .04, .42] };
const rigOf = type => ANIM.rigs[ANIM.kinds?.[type]?.model ?? type];
/** Draw the model into `rt`. */
/** A creature of God mode, or one of the Skyborn: its model may still be on its way, so ask again later. */
const late = (key, style) => { const t = key.slice(2); return !!UD[t]?.god || style === 'skyborn' || !!UD[t]?.sky; };
function draw(key, team, style, look) {
  const [kind, type] = key.split(':'); if (style === 'skyborn' && (kind === 'b' ? !modelFor(type, style) : (type === 'peasant' || UD[type].sky) && !rigOf(type === 'peasant' ? 'miner' : type))) throw 0; // (no picture of the stand-in)
  const obj = kind === 'u' ? figureGroup(team, type, style) : buildingMesh(type, team, false, { civ: style, ...look, plain: 1 });
  for (const m of photos(type)) plainMat(m, m.map && shrink(m.map.image)); // (not prepared: a picture that could not wait)
  obj.traverse(o => { if (o.isMesh && (tiny.has(o.material) || small.has(o.material.map?.source))) o.material = plainMat(o.material); });
  const feet = kind === 'b' && style === 'skyborn'; if (feet) obj.traverse(o => { if (o.isMesh) { const p = (o.geometry = o.geometry.clone()).attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, 0); } }); // (what is made to stand in the ground)
  scene.add(obj); hemi.intensity = kind === 'b' ? 2.5 : 1.9; sun.intensity = kind === 'b' ? 3.6 : 2.8; // dark timber needs more light to read at this size
  const box = new THREE.Box3().setFromObject(obj); let c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
  let r = Math.max(s.x, s.y * 1.05, s.z) * .5;
  const ud = kind === 'u' && UD[type]; if (ud?.fly) r *= .75; // (wings may run out of the picture)
  if (ud && !ud.ship && !ud.fly && ud.cls !== 'siege' && type !== 'warwagon' && type !== 'battlecar') { const horse = ud.horse; c = new THREE.Vector3(0, horse ? 1.75 : 1.2, 0); r = horse ? 1.05 : .62; } // frame the body, not the spear tip
  const who = style === 'skyborn' && type === 'peasant' ? 'miner' : type, face = kind === 'u' && FACE[who]; if (face && (UD[who]?.sky || UD[who]?.boss ? rigOf(who) : ANIM.rigs.mdragon)) { c.set(...face); r = face[3]; const k = UD[who]?.sky && who !== 'ironclad' ? .9 : 1.7; hemi.intensity *= k; sun.intensity *= k; }
  const d = r / Math.tan(THREE.MathUtils.degToRad(14)) * (kind === 'u' ? 1.12 : 1.05);
  const dir = kind === 'u' ? new THREE.Vector3(.5, .32, 1) : new THREE.Vector3(.75, .7, 1); dir.normalize();
  cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld();
  const prevT = R.getRenderTarget(), prevC = R.getClearColor(new THREE.Color()), prevA = R.getClearAlpha(), prevTone = R.toneMapping, prevFog = scene.fog;
  R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(scene, cam);
  R.setRenderTarget(prevT); R.setClearColor(prevC, prevA); R.toneMapping = prevTone; scene.fog = prevFog;
  scene.remove(obj); obj.traverse(o => { if (o.isMesh && o.geometry && (kind === 'u' || feet)) o.geometry.dispose(); });
}
function toCanvas(buf) {
  const cv = document.createElement('canvas'); cv.width = cv.height = PX; const cx = cv.getContext('2d', { willReadFrequently: true }), img = cx.createImageData(PX, PX); // (in ordinary memory: from the graphics card toBlob would have to wait until it has drawn everything else)
  for (let y = 0; y < PX; y++) img.data.set(buf.subarray((PX - 1 - y) * PX * 4, (PX - y) * PX * 4), y * PX * 4); // WebGL rows are upside down
  cx.putImageData(img, 0, 0); return cv;
}
/** A portrait of a unit ('u:sword') or building ('b:barracks') as an image URL, at once (the game waits for it). */
export function portrait(key, team = 0, style = 'franks', look = { age: 1 }) {
  const id = name(key, team, style, look); if (cache.has(id)) return cache.get(id);
  if (!R) return null;
  try { draw(key, team, style, look); } catch { if (!late(key, style)) cache.set(id, null); return null; } // (a God-mode creature may still be loading: ask again later)
  const buf = new Uint8Array(PX * PX * 4); R.readRenderTargetPixels(rt, 0, 0, PX, PX, buf);
  const url = toCanvas(buf).toDataURL('image/png'); cache.set(id, url); return url;
}
/** The same without the wait: { url } when the picture is there, else { id, url: a stand-in } and it is drawn soon, one at a time between frames, and put into
 * every <img data-pic="id">. ahead: nobody looks at it yet, so the others go first. */
export function portraitSoon(key, team = 0, style = 'franks', look = { age: 1 }, ahead = false) {
  const id = name(key, team, style, look); if (cache.has(id)) { const url = cache.get(id); return url ? { url } : null; }
  if (!R) return null; const l = ahead ? idle : jobs; if (!l.some(j => j.id === id)) l.push({ id, a: [key, team, style, look] });
  if (!busy) { busy = true; setTimeout(work, 0); }
  return { id, url: old.get(key + style + team) || standIn(key[0] === 'u' ? 'helmet' : 'house') };
}
/** Puts the picture of a unit or building into an <img>: at once if it is there, else as soon as it has been drawn. Returns false if there is none. */
export function picture(img, key, team, style, look) {
  const p = portraitSoon(key, team, style, look), k = p && (p.id || p.url); if (!p) return false;
  if (img.dataset.k !== k) { img.src = p.url; img.dataset.k = k; if (p.id) img.dataset.pic = p.id; else delete img.dataset.pic; }
  return true;
}
const jobs = [], idle = [], old = new Map(), stand = {}; let busy = false;
const standIn = k => stand[k] || (stand[k] = 'data:image/svg+xml,' + encodeURIComponent(svg(k).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('currentColor', '#8d7a50')));
async function work() {
  for (let j; (j = jobs.shift() || idle.shift());) {
    if (!cache.has(j.id) && j.id === name(...j.a)) try { // (unless the side changed its colours meanwhile)
      for (const m of photos(j.a[0].slice(2))) plainMat(m, m.map && (small.get(m.map.source)?.image || await bitmap(m.map.image)));
      draw(...j.a);
      const buf = new Uint8Array(PX * PX * 4), gl = R.getContext(), read = R.readRenderTargetPixelsAsync(rt, 0, 0, PX, PX, buf); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); // the graphics card hands it over when it is done; nothing waits
      await read;
      const blob = await new Promise(ok => toCanvas(buf).toBlob(ok)), url = blob && URL.createObjectURL(blob); cache.set(j.id, url); if (url) old.set(j.a[0] + j.a[2] + j.a[1], url);
    } catch { if (!late(j.a[0], j.a[2])) cache.set(j.id, null); } // (no picture then: the stand-in stays)
    const url = cache.get(j.id); if (url) for (const el of document.querySelectorAll('img[data-pic]')) if (el.dataset.pic === j.id) { el.src = url; if (el.dataset.k) el.dataset.k = url; delete el.dataset.pic; }
    await new Promise(ok => setTimeout(ok, jobs.length ? 20 : 120));
  }
  busy = false;
}

// ---------- drawn symbols (24×24, drawn in the button's text colour) ----------
const P = {
  sword: '<path d="M18 3l3 3-10 10-3-3z"/><path d="M6 14l4 4M5 19l3-3M4 20l1 1"/>',
  attack: '<path d="M14 3l7 0 0 7-9 9-3-3zM10 3H3v7l9 9 3-3z" fill="none"/><path d="M5 17l2 2M17 17l2 2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>',
  bow: '<path d="M6 3c8 3 8 15 0 18M6 3v18"/><path d="M4 12h15M16 9l3 3-3 3"/>',
  horse: '<path d="M7 21v-6l-3-3 4-6 4-3 3 1 4 4-2 2-3-1-1 3 2 9"/>',
  hammer: '<path d="M5 9l6-6 4 4-2 2 7 7-2 2-7-7-2 2z"/>',
  house: '<path d="M3 11l9-7 9 7M5 10v10h14V10"/><path d="M10 20v-5h4v5"/>',
  tower: '<path d="M7 21V8h10v13M6 8V4h2v2h2V4h4v2h2V4h2v4"/><path d="M11 21v-4h2v4"/>',
  wall: '<path d="M3 20V9h3V7h3v2h3V7h3v2h3V7h3v13z"/><path d="M3 14h18M9 9v5M15 9v5M6 14v6M12 14v6M18 14v6"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M10 10h3a1.5 1.5 0 010 3h-2a1.5 1.5 0 000 3h3"/>',
  wheat: '<path d="M12 21V8M12 8c-3-1-3-4 0-5 3 1 3 4 0 5zM12 12c-3-1-4-3-3-5M12 12c3-1 4-3 3-5M12 16c-3-1-4-3-3-5M12 16c3-1 4-3 3-5"/>',
  wood: '<path d="M4 15l12-8 4 3-12 8z"/><circle cx="6" cy="16.5" r="2.5"/><path d="M16 7l2-4 2 2-1 4"/>',
  pick: '<path d="M4 8c5-5 11-5 16 0M12 5l-7 16"/>',
  stone: '<path d="M3 19l3-7 5-1 3 3 7 1-2 4z"/><path d="M8 11l2-5 5 1 1 4"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  flag: '<path d="M6 21V3M6 4h11l-3 4 3 4H6"/>',
  bell: '<path d="M6 17V11a6 6 0 0112 0v6l2 2H4z"/><path d="M10 21h4"/>',
  star: '<path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/>',
  patrol: '<path d="M4 9h13l-3-3M20 15H7l3 3"/>',
  cancel: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  horn: '<path d="M4 14c4 0 11-5 13-9l3 2c-2 4-6 11-12 12-2 0-4-2-4-5z"/>',
  heart: '<path d="M12 20s-8-5-8-11a4 4 0 018-1 4 4 0 018 1c0 6-8 11-8 11z"/>',
  up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
  scales: '<path d="M12 4v16M7 20h10M4 7h16M6 7l-3 7h6zM18 7l-3 7h6z"/>',
  helm1: '<path d="M6 15c0-5 2.6-8 6-8s6 3 6 8"/><path d="M2.5 15.5c3 2.2 16 2.2 19 0"/><path d="M12 7V5"/>',
  helm2: '<path d="M6 20V10a6 6 0 0112 0v10z"/><path d="M7.5 13h3.5M13 13h3.5M12 15v5"/><circle cx="9" cy="17" r=".4"/><circle cx="15" cy="17" r=".4"/>',
  helm3: '<path d="M6.5 21v-8a5.5 5.5 0 0111 0v8z"/><path d="M6.5 14.5h11M12 14.5V21"/><path d="M7 11C4 10 2.5 6.5 3 3c1 3 2.6 4.6 5 5M17 11c3-1 4.5-4.5 4-8-1 3-2.6 4.6-5 5"/><path d="M9.5 7.5L12 5l2.5 2.5"/>',
  hunt: '<path d="M12 21v-6M9.5 15h5l-1 4h-3z"/><path d="M10 13C7 11 6 8 6 4M6.5 8L4 7M7 6l2-2M14 13c3-2 4-5 4-9M17.5 8l2.5-1M17 6l-2-2"/>',
  fish: '<path d="M3 12c4-5 11-5 14 0-3 5-10 5-14 0zM17 12l4-3v6z"/><circle cx="8" cy="11" r=".9"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M7 11h10M5 15c1 4 4 6 7 6s6-2 7-6"/>',
  demolish: '<path d="M4 20h16M7 20l2-8 4 3 3-6 2 11"/><path d="M14 4l2 2M18 3v3M10 3l1 2"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  crown: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/>',
  box: '<rect x="4" y="4" width="16" height="16" rx="1" stroke-dasharray="3 2.5"/>',
  zzz: '<path d="M5 6h6l-6 6h6M13 12h5l-5 5h5"/>',
  helmet: '<path d="M5 15a7 7 0 0114 0v3H5zM12 8v10M9 15h-4M19 15h-4"/>',
  people: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 20c0-4 2-6 5-6s5 2 5 6M11 20c0-4 2-6 5-6s5 2 5 6"/>',
  ship: '<path d="M3 15h18l-3 5H6zM12 15V3l7 9h-7"/>',
  unload: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  stance: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  swords: '<path d="M4 3l9 9M3 4l1-1M14 13l-2 2M11 13l-1 4-2-2M20 3l-9 9M21 4l-1-1M10 13l2 2M13 13l1 4 2-2M6 19l2-2M18 19l-2-2"/>',
  castle: '<path d="M3 21V9h3V6h2v3h3V5h2v4h3V6h2v3h3v12z"/><path d="M10 21v-5h4v5M3 12h18"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  book: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1z"/><path d="M12 6v14"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 015 .5c0 1.6-2.5 2-2.5 3.5M12 17h.01"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  // hero view
  dodge: '<path d="M4 20c1-7 5-11 12-11"/><path d="M12 4.5L17 9l-4.5 5"/><path d="M4 6h3M3 10h3"/>',
  spin: '<path d="M4 12a8 8 0 0113.6-5.7"/><path d="M20 12a8 8 0 01-13.6 5.7"/><path d="M18 2.5v4.3h-4.3M6 21.5v-4.3h4.3"/>',
  quake: '<path d="M12 2v8M8.5 7L12 10.5 15.5 7"/><path d="M2.5 15l4-1 2.5 3 3-4 3 4 2.5-3 4 1"/><path d="M5 20.5h14"/>',
  throw: '<path d="M4 20L16 8"/><path d="M14 4h6v6l-4-2z"/><path d="M4 13l2.5-2.5M11 20l2.5-2.5"/>',
  fire: '<path d="M12 2.5c1 4 5.5 5.5 5.5 11a5.5 5.5 0 01-11 0c0-2.2 1-3.5 2.2-4.6 0 2.2 1 3.3 2.1 3.3C12.4 9.8 11 6.5 12 2.5z"/>',
  frost: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
  bolt: '<path d="M13.5 2L5 13.5h6L10 22l9-12h-6z"/>',
  charge: '<path d="M10 4l5-1.500 6 1.500v7c0 4-2.500 7-6 9-3.200-1.800-5-4.500-5-9z"/><path d="M15 7v8M12 10h6M2 7h5M1.500 12h5M3 17h5"/>',
  dawn: '<circle cx="12" cy="13" r="4.500"/><path d="M12 2.500v3M12 20.500V23M2 13h3M19 13h3M5 6l2.200 2.200M19 6l-2.200 2.200M5 20l2-2M19 20l-2-2M12 11v4M10 13h4"/>',
  sunfall: '<path d="M8.500 1.500L7 15M15.500 1.500L17 15M12 3v9"/><ellipse cx="12" cy="17" rx="8.500" ry="3.500"/><path d="M3 12.500l1.500 1M21 12.500l-1.500 1"/>',
  hammerfall: '<path d="M4 8.500L11 3l5.500 6.500-7 5.500zM13 6l7.500-4"/><path d="M3 20l3-2 2 2.500 3-3.500 3 3.500 2.500-2.500 4.500 2"/>',
  rampart: '<path d="M3 21V8h3v3h3V8h6v3h3V8h3v13z"/><path d="M12 13v5M9.500 15.500h5M5 5.500C7 3.500 9.500 2.500 12 2.500s5 1 7 3"/>',
  fault: '<path d="M2 20l5-4 2 2.500 3.500-6 2 2.500L18 9l1 2.500L22 6"/><path d="M7 11c0-3 2.500-3.500 2.500-7 2 1.500 3 3.500 2.500 6M15 5c1-1 1-2 1-3 1.500 1 2 2.500 1.500 4"/>',
  ember: '<path d="M4 20L18.500 5.500 20.500 3l.5 4L6.500 21.500z"/><path d="M2 12c3 0 4-2 3.500-5C8 9 9 11 7.500 14M14 20c3 1 6-1 6.500-4"/>',
  lanterns: '<path d="M12 1.500V5M9 5h6M8 7.500C5.500 9.500 5.500 14.500 8 17h8c2.500-2.500 2.500-7.500 0-9.500zM9 19.500h6M12 19.500V23M12 7.500V17"/>',
  fan: '<path d="M12 21L5 7l1-5 3 4zM12 21l0-16 1.500-3.500L15 5zM12 21l8-12 .5-5-4 2.500z"/>',
  axethrow: '<path d="M7 21L15.500 6.500M11 3c-1.500 2.500-1 5 1.500 7M18 7.500c-2.500 1.500-5 1-7-1.500M12 3.500L18.500 7"/><path d="M20.500 12a9 9 0 01-7 9M13.500 21l3-3M13.500 21l3.500 1.500"/>',
  clap: '<path d="M12.500 1.500L8.500 9h3.500l-1.500 6 5-8H12zM5.500 9L2 14.500h2.500L3 20M18.500 9l3.500 4.500h-2.500L21.500 19"/><path d="M7 20.500c3 2 7 2 10 0"/>',
  rage: '<path d="M7 9V7.500C7 5 9 3.500 12 3.500s5 1.500 5 4V9l-1 7-4 5-4-5z"/><path d="M7 8C4 8 2.500 5.500 3 2.500M17 8c3 0 4.500-2.500 4-5.500M9 11l2 1M15 11l-2 1"/>',
  volley: '<path d="M8 2L5 13M5 13l-1-3M5 13l2.200-2.300M14 5l-3 12M11 17l-1-3M11 17l2.200-2.300M20 3l-3 12M17 15l-1-3M17 15l2.200-2.300M3 20.500h18"/>',
  gale: '<path d="M2 12h17M19 12l-4-3M19 12l-4 3M3 7.500c4 0 6 1 8-1.500 1-1.500-.5-3-2-2.500M3 16.500c5 0 7-1 9 1.500 1 1.500-.5 3-2 2.500"/>',
  tailwind: '<path d="M2 9h11c3 0 4-2 3-4s-4-1.500-4 .5M2 13h16c3.500 0 4 4.500 1 5-1.500.2-2.500-.8-2.500-2M2 17h8c2.500 0 3 3.500.5 4"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  rotl: '<path d="M5.5 14a7 7 0 107-8.5H6"/><path d="M9.5 2L6 5.5 9.5 9"/>',
  rotr: '<path d="M18.5 14a7 7 0 11-7-8.5H18"/><path d="M14.5 2L18 5.5 14.5 9"/>',
  door: '<path d="M12 4h7v16h-7M3 12h11M10 8l4 4-4 4"/>',
  // the Skyborn
  drop: '<path d="M7 9l5-4 5 4v5l-2 2H9l-2-2z"/><path d="M9 16l-2 4M15 16l2 4M12 17v3M4 5V2M20 5V2M12 2v.01"/>',
  ore: '<path d="M8 3l4 5-2 13H6L4 9z"/><path d="M12 8l5-3 3 6-3 10h-7M4 9l8-1M12 8l5 13"/>',
  rocket: '<path d="M14 10c0-4 2-6 7-7-1 5-3 7-7 7zM14 10l-6 1-3 4 4 .5M14 10l-1 6-4 3-.5-4M8.5 15.500l-4 4M12 14l-2-2"/>',
  stasis: '<circle cx="12" cy="12" r="9"/><path d="M8.500 6.500h7M8.500 17.500h7M9.500 6.500c0 4 5 7 5 11M14.500 6.500c0 4-5 7-5 11"/>',
  strike: '<path d="M10 2v13M14 2v13M12 2v11"/><path d="M4 17c2 5 14 5 16 0M7.500 14c-2 .5-3.500 1.600-3.500 3M16.500 14c2 .5 3.500 1.600 3.500 3"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[k] || P.star}</svg>`;
/** Symbol for an upgrade, by what it does. */
export function techSymbol(key, t) {
  if (t.toAge) return 'star'; const e = t.eff || {}; if (t.sky) return { drills: 'pick', drills2: 'pick', overcharge: 'bolt', fastdrop: 'drop', hulls: 'house', suits: 'heart', thrusters: 'dodge', plates: 'shield', plates2: 'shield', coils: 'fire', coils2: 'fire', sights: 'eye' }[key] || 'up';
  if (e.melee || key === 'forging' || key === 'veterans' || key === 'pikemen' || key === 'champions') return 'sword';
  if (e.armor) return 'shield'; if (e.ranged || key === 'marksmen' || key === 'royalbows') return 'bow';
  if (key === 'chivalry' || key === 'paladins') return 'horse'; if (e.gather?.w) return 'wood'; if (e.gather?.g) return 'pick';
  if (e.farm) return 'wheat'; if (e.fish) return 'fish'; if (e.wallUp || e.wallUp2) return 'wall'; if (e.towerUp || e.towerUp2 || e.hallUp) return 'tower';
  if (e.gatherAll || e.carry) return 'up'; if (e.bldHp) return 'house'; if (e.elite) return 'crown'; if (e.cls?.ship) return 'anchor';
  return 'up';
}
/** Symbol for an action button, by its label. */
export function actionSymbol(label, sub = '') {
  const L = label.replace(/<[^>]*>|&#\d+;/g, '').trim(), S = sub.replace(/<[^>]*>/g, '');
  const m = [[/^Attack/, 'attack'], [/^Patrol/, 'patrol'], [/^Stop/, 'stop'], [/^(Aggressive|Defensive|Hold)/, 'stance'], [/^Food/, 'wheat'], [/^Hunt/, 'hunt'], [/^Wood/, 'wood'], [/^Gold/, 'coin'], [/^Stone/, 'stone'],
    [/^Build/, /econ/.test(S) ? 'house' : /milit/.test(S) ? 'sword' : 'wall'], [/^Economy/, 'house'], [/^Military/, 'sword'], [/^Defences/, 'wall'], [/^Repair/, 'hammer'], [/^Return/, 'unload'], [/^(Mount|Dismount)/, 'horse'], [/^Whirlwind/, 'spin'], [/^Earthshaker/, 'quake'], [/^Spear Throw/, 'throw'], [/^Fireball/, 'fire'], [/^Frost Nova/, 'frost'], [/^Chain Lightning/, 'bolt'], ...Object.entries(CHAMP_ABIL).map(([k, a]) => [new RegExp('^' + a.name), k]), [/^Charge/, 'horse'],
    [/^Rally$/, /point/.test(S) ? 'flag' : 'heart'], [/^Rally/, 'flag'], [/^Follow/, 'flag'], [/Bell|All Clear/, 'bell'], [/^(Demolish|Sure)/, 'demolish'], [/^Buy/, 'coin'], [/^Sell/, 'scales'], [/^Fish/, 'fish'],
    [/^Unload/, 'unload'], [/^Land/, 'anchor'], [/^Fireball/, 'fire'], [/^Frost Nova/, 'frost'], [/^Chain Lightning/, 'bolt'], [/^Board/, 'ship'], [/^\+\d/, 'people'], [/^(Peasant|Robot) ×/, 'people'], [/^Call down/, 'drop'], [/^Dig ore/, 'ore'], [/^Rocket/, 'rocket'], [/^Stasis/, 'stasis'], [/^Orbital/, 'strike']];
  for (const [re, k] of m) if (re.test(L)) return k;
  if (/back/.test(S) || /^◀/.test(L)) return 'back'; if (/cancel/.test(S)) return 'cancel';
  return null;
}
/** HTML for a button picture: a portrait <img> or a drawn symbol. */
export function iconHtml(ic) {
  if (!ic) return '';
  if (ic.url) return `<img class="bi"${ic.id ? ` data-pic="${ic.id}"` : ''} src="${ic.url}" alt="">`;
  if (ic.sym) return `<span class="bi sym">${svg(ic.sym)}</span>`;
  return '';
}
// Hero view: the pictures on the medals and the plate, drawn in gilt, steel and enamel (48 x 48; their colours are in DEFS, `var(--team)` = your people's colour).
const ln = (id, ...s) => `<linearGradient id="${id}" x1="0" y1="0" x2=".35" y2="1">${s.map((c, i) => `<stop offset="${(i / (s.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const DEFS = ln('mGilt', '#fff3c4', '#e9bd55', '#a8701f', '#e2b352') + ln('mSteel', '#ffffff', '#c3d0de', '#7b8a9c', '#d3dde8') + ln('mWood', '#b98447', '#5d3714') + ln('mFire', '#ffd75e', '#ff8a24', '#d2340f') + ln('mCore', '#fffbe0', '#ffd45a') + ln('mIce', '#ffffff', '#a8e4ff', '#3f9fd8') + ln('mBolt', '#ffffff', '#d9c4ff', '#8f62f0') + ln('mRock', '#cfc6b4', '#7d7364', '#4c4438') + ln('mRed', '#ff9a7a', '#d8361f', '#7e130a');
const O = 'stroke="#120c05" stroke-width="1.7" stroke-linejoin="round"', G = `fill="url(#mGilt)" ${O}`, L = `fill="url(#mSteel)" ${O}`, W = `fill="url(#mWood)" ${O}`, TC = `style="fill:var(--team2,#d8402a)" ${O}`;
const MEDAL = {
  sword: `<g transform="rotate(45 24 24)"><path d="M24-3l4.2 7v28h-8.4V4z" ${L}/><path d="M24 4v27" stroke="#5b6a7c" stroke-width="1.3"/><path d="M22 37h4v8h-4z" ${W}/><path d="M12 31.5h24l1.5 2.8-2 2.7h-23l-2-2.7z" ${G}/><circle cx="24" cy="47.5" r="3.4" ${G}/></g>`,
  shield: `<path d="M24 3l17 5.5V23c0 11-7 18.5-17 22.5C14 41.5 7 34 7 23V8.5z" ${G}/><path d="M24 7.5l13 4.2V23c0 8.7-5.2 14.5-13 18-7.8-3.5-13-9.3-13-18V11.7z" ${TC}/><path d="M21.8 8.3h4.4v9.5h10.7v4.4H26.2v18l-2.2 1-2.2-1v-18H11.1v-4.4h10.7z" ${L} stroke-width="1"/>`,
  dodge: `<path d="M19 5h13v18c0 3.5 3 4.7 7 6.8 4 2 6 4.4 6 8.2v4H19z" ${W}/><path d="M19 42h26v3.5H19zM18 4h15v5.5H18zM19 25.5h13.3M27 34l5-4.5M31.5 36.5l4.5-4" ${G}/><path d="M3 14h11M6 23h9M2 32h12M7 41h8" stroke="#ffe9ae" stroke-width="2.6" stroke-linecap="round"/>`,
  spin: `<g><path d="M5.5 27C5 14 14 5.5 25 5.8c5.5.2 9.6 2.2 12.5 5L42.5 6l1.7 15.5-15.4-1.7 4.5-4.4c-2-1.9-4.8-3-8.3-3.1C16.5 12 10 17.5 5.5 27z" ${L}/></g><path d="M42.5 21C43 34 34 42.5 23 42.2c-5.5-.2-9.6-2.2-12.5-5L5.5 42 3.8 26.5l15.4 1.7-4.5 4.4c2 1.9 4.8 3 8.3 3.1C31.5 36 38 30.5 42.5 21z" ${G}/>`,
  quake: `<path d="M20 2h8v17h7L24 31 13 19h7z" ${L}/><path d="M2 37l9-5 5 6 8-8 8 8 5-6 9 5-6 9H8z" ${G}/><path d="M24 31v6l-4 3 2 5M33 37l-3 3 2 5M14 37l2 4-3 4" stroke="#120c05" stroke-width="1.7" fill="none"/><path d="M7 27L3 22M41 27l4-5M12 24l-2-6M36 24l2-6" stroke="#ffe9ae" stroke-width="2.2" stroke-linecap="round"/>`,
  throw: `<g transform="rotate(45 24 24)"><path d="M22.3 14h3.4v36h-3.4z" ${W}/><path d="M24-5c5.5 6 6 12 0 20.5C18 7 18.5 1 24-5z" ${L}/><path d="M24 0v12" stroke="#5b6a7c" stroke-width="1.2"/><path d="M20.5 14.5h7v4h-7z" ${G}/><path d="M15 22v14M33 22v14M11.5 30v9M36.5 30v9" stroke="#ffe9ae" stroke-width="2.2" stroke-linecap="round"/></g>`,
  fire: `<path d="M25 1c2.5 8.5 14.5 13 14.5 27.5C39.5 39 32.5 46 24 46S8.5 39 8.5 29.5c0-7 4-10.5 6-17 2.6 3 4 5.2 4.7 8.2C23.5 16 25.5 9 25 1z" fill="url(#mFire)" ${O}/><path d="M24.5 21c1 5 7 7.5 7 14.5 0 5-3.3 8-7.5 8s-7.5-3-7.5-7.7c0-5.3 6-8.3 8-14.8z" fill="url(#mCore)"/>`,
  frost: `<g fill="url(#mIce)" ${O}><path d="M11 13l8 9 1 22-8-8z"/><path d="M37 13l-8 9-1 22 8-8z"/><path d="M24 1l7 12-3.5 31-3.5 3-3.5-3L17 13z"/></g><path d="M24 4v38M18 13.5h12M13 16l3 21M35 16l-3 21" stroke="#fff" stroke-opacity=".75" stroke-width="1.2" fill="none"/><path d="M5 27l4 2M43 27l-4 2M7 40l3-1M41 40l-3-1" stroke="#dff5ff" stroke-width="2" stroke-linecap="round"/>`,
  bolt: `<path d="M29 0L9 26.5h11.5L14 48l25-29.5H26.5L36 0z" fill="url(#mBolt)" ${O}/><path d="M7 11l5 4-3 4 5 3M42 28l-4 3 3 4-5 4" stroke="#e2d2ff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  cast: `<g transform="rotate(40 24 24)"><path d="M22.4 17h3.2v34h-3.2z" ${W}/><path d="M14 6c-2 8 3 13 10 13S36 14 34 6c5 9 0 18-10 18S9 15 14 6z" ${G}/><path d="M20.5 22h7v5h-7z" ${G}/><path d="M24-4l6 9-6 11-6-11z" fill="url(#mIce)" ${O}/><path d="M24-4v20M18 5h12" stroke="#2f82ab" stroke-opacity=".6" stroke-width="1.1"/></g><path d="M43 24l3 1M33 37l2 3M12 6l-3-2M22 2l-1-3" stroke="#dff5ff" stroke-width="2.4" stroke-linecap="round"/>`,
  auto: `<circle cx="24" cy="24" r="21" ${G}/><circle cx="24" cy="24" r="16.500" fill="#f4ecd8" ${O}/><circle cx="24" cy="24" r="11" ${TC}/><circle cx="24" cy="24" r="5" fill="#f4ecd8" stroke="#120c05" stroke-width="1.200"/><path d="M24 24L41 7" stroke="#120c05" stroke-width="5"/><path d="M24 24L41 7" stroke="#b98447" stroke-width="2.600"/><path d="M36 5l7-6 1 6 6 1-6 7-7-1z" ${L}/>`,
  charge: `<path d="M27 4l16 4v14c0 11-6 18-16 22-9-4-14-10-14-20V8z" ${G}/><path d="M27 8.500l12 3v11c0 8.500-4.500 14-12 17.300-6.800-3.300-10-8-10-15.800V11.500z" ${TC}/><path d="M27 13l2.500 6 6 .6-4.500 4 1.400 6-5.400-3.200-5.400 3.200 1.400-6-4.500-4 6-.6z" fill="url(#mCore)" ${O} stroke-width="1"/><path d="M1 14h8M0 23h9M3 32h9" stroke="#ffe9ae" stroke-width="3" stroke-linecap="round"/>`,
  dawn: `<path d="M24-1l3.500 9L35 2.500l-.5 9.500 9-2-5 8 9.500 3-9 4.500 6 7-9.500 0 1.500 9.500-8-5.500L25 46l-4.500-8.500-8 5.500 1-9.500-9.500-.5 6.500-7L1 21l9-3-4.500-8 9 2.500L14 3l7.500 5z" ${G}/><circle cx="24" cy="23" r="11.500" fill="url(#mCore)" ${O}/><path d="M21.500 16h5v4.500H31v5h-4.500V30h-5v-4.500H17v-5h4.500z" ${TC} stroke-width="1.200"/>`,
  sunfall: `<path d="M13-2h22l6 37H7z" fill="url(#mCore)" fill-opacity=".55"/><path d="M18-2h12l3 36H15z" fill="url(#mCore)" stroke="#e2901c" stroke-width="1.200"/><ellipse cx="24" cy="36" rx="20" ry="8" fill="url(#mFire)" ${O}/><ellipse cx="24" cy="35" rx="11" ry="4" fill="#fffbe0"/><path d="M5 27l-3-5M12 24L9 17M43 27l3-5M36 24l3-7" stroke="#ffd75e" stroke-width="2.600" stroke-linecap="round"/>`,
  hammerfall: `<path d="M28 13L45-3l4 4-16 16z" ${W}/><path d="M7 14L23 0l12 14-16 14z" ${L}/><path d="M4 17l5-4.500L21.500 27 16.500 31.500z" ${G}/><path d="M20-2.500l5-4L38 8.500l-4.500 4.500z" ${G}/><path d="M1 42l8-5 4 4 6-9 6 8 6-5 5 6 11-3-7 8H6z" fill="url(#mFire)" ${O}/><path d="M3 32l-3-4M12 33l-1-4M33 29l4-5M41 34l5-3" stroke="#ffd75e" stroke-width="2.600" stroke-linecap="round"/>`,
  rampart: `<path d="M4 13h8v5h6v-5h12v5h6v-5h8v32H4z" fill="url(#mRock)" ${O}/><path d="M4 26h9M18 26h5M35 26h9M4 36h7M37 36h7" stroke="#241e15" stroke-opacity=".6" stroke-width="1.600"/><path d="M24 18l11 3.500v9c0 7-4.500 11-11 14-6.500-3-11-7-11-14v-9z" ${G}/><path d="M24 22l7.500 2.400v6.400c0 4.700-3 7.500-7.500 9.700-4.500-2.200-7.500-5-7.500-9.700v-6.400z" ${TC}/><path d="M6 8C11 3 17 1 24 1s13 2 18 7" stroke="#ffd45a" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  fault: `<path d="M0 34l10-8 7 3 7-9 8 4 6-8 10-2v34H0z" fill="url(#mRock)" ${O}/><path d="M1 47l11-11-1-5 9-1 2-8 8 3 7-9 9-3-6 9-1 7-9 1-2 8-9 1-3 8z" fill="url(#mFire)" ${O}/><path d="M6 45l9-8 7-2 3-7 7-1 7-9" stroke="#fffbe0" stroke-width="2" fill="none"/><path d="M12 17c-1-6 4-7 3-14 5 4 6 9 4 14M30 9c0-4 2-5 2-9 4 3 5 7 3 11" fill="url(#mFire)" ${O} stroke-width="1.200"/>`,
  ember: `<path d="M3 44C1 27 8 10 27 3c-5 7-4 11 1 14 2-4 5-5 8-5-3 4-1 8 3 10-13-1-22 5-27 22z" fill="url(#mFire)" ${O}/><path d="M9 45C16 30 28 16 46 2c-3 18-15 32-31 43z" ${L}/><path d="M13 42C22 32 33 20 43 7" stroke="#5b6a7c" stroke-width="1.300" fill="none"/><path d="M4 38l11 9-3 4L0 42z" ${G}/>`,
  lanterns: `<path d="M22.500-1h3v8h-3z" ${W}/><path d="M15 6h18l2 5H13z" ${G}/><path d="M13 11h22c8 6 8 18 0 24H13C5 29 5 17 13 11z" fill="url(#mFire)" ${O}/><ellipse cx="24" cy="23" rx="8" ry="9" fill="url(#mCore)"/><path d="M17 11c-5 7-5 17 0 24M31 11c5 7 5 17 0 24" stroke="#8c1f0a" stroke-width="1.500" fill="none"/><path d="M13 35h22l-2 5H15z" ${G}/><path d="M24 40v8M19 40v5M29 40v5" stroke="#e9bd55" stroke-width="2.400" stroke-linecap="round"/>`,
  fan: `<path d="M22 42L3 16 2 4l11 8 12 28z" ${L}/><path d="M26 42l19-26L46 4l-11 8-12 28z" ${L}/><path d="M20 41V9l4-11 4 11v32z" ${L}/><path d="M24 3v32M7 11l14 24M41 11L27 35" stroke="#5b6a7c" stroke-width="1.300"/><path d="M5 19l14 20M43 19L29 39" stroke="#ff8a24" stroke-width="2.200"/><circle cx="24" cy="41" r="6.500" ${G}/><circle cx="24" cy="41" r="2.800" ${TC}/>`,
  axethrow: `<path d="M44 21A21 21 0 0117 44" fill="none" stroke="#120c05" stroke-width="7"/><path d="M44 21A21 21 0 0117 44" fill="none" stroke="url(#mIce)" stroke-width="3.600"/><path d="M11 40l10-3-1 10z" fill="url(#mIce)" ${O} stroke-width="1.200"/><g transform="rotate(38 22 22)"><path d="M20.200-2h3.600v46h-3.600z" ${W}/><path d="M20 4C15 5 9 3 6-2c-3 9-3 18 0 26 3-5 9-7 14-6zM24 4c5 1 11-1 14-6 3 9 3 18 0 26-3-5-9-7-14-6z" ${L}/><path d="M18.500 2h7v18h-7z" ${G}/></g>`,
  clap: `<path d="M27-2L13 21h9l-5 20 18-25h-9l7-18z" fill="url(#mBolt)" ${O}/><path d="M11 10L0 27h6L2 42l12-19H8zM38 10l10 16h-6l5 15-13-19h6z" fill="url(#mIce)" ${O}/><path d="M6 45c11 4 25 4 36 0" stroke="#dff5ff" stroke-width="3" fill="none" stroke-linecap="round"/>`,
  rage: `<path d="M11 17C3 17-1 9 2-1c3 7 7 9 12 9zM37 17c8 0 12-8 9-18-3 7-7 9-12 9z" fill="#f4ecd8" ${O}/><path d="M24 2c9 0 14 6 14 15v8l-4 13-10 9-10-9-4-13v-8C10 8 15 2 24 2z" ${L}/><path d="M9.500 15h29v5h-29z" ${G}/><path d="M22 4h4v26l-2 4-2-4z" ${G}/><path d="M12.500 23l8.500 4v3l-7-1zM35.500 23L27 27v3l7-1z" fill="url(#mIce)" ${O} stroke-width="1.200"/><path d="M17 37l3 4 1.500-4 2.500 5 2.500-5 1.500 4 3-4" fill="none" stroke="#120c05" stroke-width="1.700"/>`,
  volley: `<g><path d="M17-3l3 .8-6.500 25-3-.8z" ${W}/><path d="M9 32l-1-12 8 2z" ${L}/><path d="M15-5l8 2-3 7-6-1.500z" ${TC}/></g><g transform="translate(12 11)"><path d="M17-3l3 .8-6.500 25-3-.8z" ${W}/><path d="M9 32l-1-12 8 2z" ${L}/><path d="M15-5l8 2-3 7-6-1.500z" ${TC}/></g><g transform="translate(23 -2)"><path d="M17-3l3 .8-6.500 25-3-.8z" ${W}/><path d="M9 32l-1-12 8 2z" ${L}/><path d="M15-5l8 2-3 7-6-1.500z" ${TC}/></g><path d="M2 40c6-4 10-4 12 0M28 38c6-4 12-4 17 1" stroke="#ffe9ae" stroke-width="2.600" fill="none" stroke-linecap="round"/>`,
  gale: `<path d="M3 13c11 0 16 3 22-3 4-5-2-11-7-8M5 35c12 0 16-3 22 3 4 5-2 11-7 8" stroke="#120c05" stroke-width="6.500" fill="none" stroke-linecap="round"/><path d="M3 13c11 0 16 3 22-3 4-5-2-11-7-8M5 35c12 0 16-3 22 3 4 5-2 11-7 8" stroke="url(#mIce)" stroke-width="3.400" fill="none" stroke-linecap="round"/><path d="M4 22.300h33v3.400H4z" ${W}/><path d="M48 24l-15-8 4 8-4 8z" ${L}/><path d="M0 17l9 5v4L0 31l3-7z" ${TC}/>`,
  tailwind: `<path d="M5 40C2 24 12 8 45 3c-3 5-7 7-11 8 3 0 6 0 9-1-3 5-8 7-13 8 3 .5 6 .3 9-.5-4 5-9 7-14 7 2 .8 5 .8 7 .3-5 6-14 6-19 8-3 1.500-5 4-8 7z" ${L}/><path d="M10 32c4-10 13-17 26-22M13 31c5-6 11-9 19-12M16 29c4-3 8-4 12-5" stroke="#5b6a7c" stroke-width="1.300" fill="none"/><path d="M3 44l5-12 6 4z" ${G}/><path d="M21 38h14c5 0 6 5 3 7M17 45h12" stroke="#c9f0ff" stroke-width="2.800" fill="none" stroke-linecap="round"/>`,
  hand: `<circle cx="24" cy="24" r="16" fill="none" stroke="#120c05" stroke-width="7"/><circle cx="24" cy="24" r="16" fill="none" stroke="url(#mSteel)" stroke-width="3.800"/><path d="M22-1h4v15h-4zM22 34h4v15h-4zM-1 22h15v4H-1zM34 22h15v4H34z" ${G}/><circle cx="24" cy="24" r="3" fill="#ff5a45" stroke="#120c05" stroke-width="1.200"/>`,
  bow: `<path d="M15.5 3L10 24l5.5 21" stroke="#f4ecd8" stroke-width="1.5" fill="none"/><path d="M14 2c21 4 27 15 27 22s-6 18-27 22c1.5-2.5 1.5-2.5 3-3.8C31 38 34.5 30 34.5 24S31 10 17 5.8C15.5 4.5 15.5 4.5 14 2z" ${G}/><path d="M35 19.5h5.5v9H35z" ${W}/><path d="M4 22.6h34v2.8H4z" ${W}/><path d="M48 24l-11-5 2.5 5-2.5 5z" ${L}/><path d="M2 18l7 4.6v2.8L2 30l2-6z" ${TC}/>`,
  heart: `<path d="M24 44C10 34 4 27 4 17.5 4 11 8.7 6.5 14.5 6.5c4 0 7.5 2 9.5 5.5 2-3.5 5.5-5.5 9.5-5.5C39.3 6.5 44 11 44 17.5 44 27 38 34 24 44z" fill="url(#mRed)" ${O}/><path d="M21 14h6v7h7v6h-7v8h-6v-8h-7v-6h7z" ${G}/>`,
  stone: `<path d="M13 9l15-5 13 9 3 16-11 14-18 2L4 32l1-14z" fill="url(#mRock)" ${O}/><path d="M13 9l9 11 19-7M22 20l-3 13-15-1M19 33l14 10M22 20l11 8 11 1M33 28v15" stroke="#241e15" stroke-opacity=".65" stroke-width="1.5" fill="none"/>`,
  horn: `<path d="M3 9l8-3c2 11 11 19 25 17l8-8 2 27-9-6C18 39 5 27 3 9z" ${G}/><path d="M9.5 21.5l7-4.5M20 31l4.5-8M32 35l1.5-12" stroke="#6b4312" stroke-width="2.6"/><path d="M44 15l2 27" stroke="#fff3c4" stroke-width="3" stroke-linecap="round"/>`,
  people: `<path d="M10 3h4v43h-4z" ${W}/><path d="M14 6h31l-7 9.5L45 25H14z" ${TC}/><path d="M14 6h31l-1.7 2.4H14zM14 22.6h29.3L45 25H14z" ${G} stroke-width="1"/><circle cx="12" cy="3.5" r="3" ${G}/><path d="M20 46c0-8 3-11 7-11s7 3 7 11zM33 46c0-7 2-9.5 5.5-9.5S45 39 45 46z" ${L}/><circle cx="27" cy="31.5" r="4" ${L}/><circle cx="38.7" cy="33.5" r="3.4" ${L}/>`,
  horse: `<path d="M13 46c-1-10 5-14 7-21-3.5 3-6 6.5-10 5.5C6 29.5 5 25.5 7 22c2-3.5 5-5 7-9 1.8-3.6 5-5.5 9-6l2-5 5 5.5C39.5 11 44 22 41 46z" ${L}/><path d="M29 7c9 4 14 16 12 39h-6c1.5-16-1-27-9-35z" ${G}/><circle cx="19.5" cy="16" r="1.9" fill="#120c05"/><path d="M8.5 25.5l3 1.5M15 21l9 6 10 3" stroke="#120c05" stroke-width="1.6" fill="none"/>`,
  eye: `<path d="M1.5 24C7 13.5 15 8.5 24 8.5S41 13.5 46.5 24C41 34.5 33 39.5 24 39.5S7 34.5 1.5 24z" ${G}/><path d="M7 24c4.5-7 10.5-10.5 17-10.5S36.5 17 41 24c-4.5 7-10.5 10.5-17 10.5S11.5 31 7 24z" fill="#f4ecd8" stroke="#120c05" stroke-width="1"/><circle cx="24" cy="24" r="8.3" ${TC}/><circle cx="24" cy="24" r="3.6" fill="#120c05"/><circle cx="21" cy="20.7" r="2" fill="#fff"/>`,
  map: `<path d="M3 10l14-5v33L3 43z" fill="#f0dfb4" ${O}/><path d="M17 5l14 5v33l-14-5z" fill="#cdb279" ${O}/><path d="M31 10l14-5v33l-14 5z" fill="#f0dfb4" ${O}/><path d="M8 34c3-8 8-3 11-9s8-2 12-8" stroke="#a62419" stroke-width="2.4" stroke-dasharray="3.5 2.6" fill="none"/><path d="M34 11l6 6M40 11l-6 6" stroke="#a62419" stroke-width="2.8" stroke-linecap="round"/>`,
  pause: `<path d="M11 6h9v3l-1.5 2v26l1.5 2v3h-9v-3l1.5-2V11L11 9zM28 6h9v3l-1.5 2v26l1.5 2v3h-9v-3l1.5-2V11L28 9z" ${G}/>`,
  gun: `<g transform="rotate(-24 24 24)"><path d="M2 17h23l3 3h14v3h4v5h-4v3H27l-3 4h-6l-2 9h-8l2-10-8-2z" ${L}/><path d="M6 20.500h16v5H6z" ${G}/><path d="M29 24.200h12" stroke="#5fe6ff" stroke-width="2.600"/><path d="M12 11h13v5H12z" ${G}/></g><path d="M41 6l4-3M44 12h4M36 4l1-4" stroke="#c8f8ff" stroke-width="2.600" stroke-linecap="round"/>`,
  rocket: `<g transform="rotate(45 24 24)"><path d="M24-4c6 5 8 12 8 19v16H16V15c0-7 2-14 8-19z" ${L}/><path d="M16 21L9 31v7l7-5zM32 21l7 10v7l-7-5z" ${TC}/><path d="M16 27h16v5H16z" ${G}/><circle cx="24" cy="14" r="4.200" fill="#5fe6ff" ${O}/><path d="M18.500 33h11L24 50z" fill="url(#mFire)" ${O}/></g>`,
  stasis: `<circle cx="24" cy="24" r="21" fill="#12384a" ${O}/><path d="M24 3a21 21 0 0121 21h-3.500A17.500 17.500 0 0024 6.500zM24 45A21 21 0 013 24h3.500A17.500 17.500 0 0024 41.500z" ${G}/><path d="M13 10h22v4c0 6-7 7-7 10s7 4 7 10v4H13v-4c0-6 7-7 7-10s-7-4-7-10z" fill="url(#mIce)" ${O}/><path d="M12 8.500h24v4H12zM12 35.500h24v4H12z" ${G}/><path d="M24 21v13" stroke="#fff" stroke-width="2" stroke-dasharray="2 2.500"/>`,
  strike: `<path d="M17-2h14l3 33H14z" fill="url(#mIce)" ${O}/><path d="M22-2h4l1 33h-6z" fill="#fff"/><ellipse cx="24" cy="35" rx="21" ry="9.500" fill="none" stroke="#120c05" stroke-width="6"/><ellipse cx="24" cy="35" rx="21" ry="9.500" fill="none" stroke="url(#mGilt)" stroke-width="3.400"/><path d="M10 32l-6-7M38 32l6-7M14 28l-3-8M34 28l3-8" stroke="#c8f8ff" stroke-width="2.600" stroke-linecap="round"/><ellipse cx="24" cy="34" rx="9" ry="4" fill="#fff"/>`,
  door: `<path d="M7 46V21C7 10 14 3 24 3s17 7 17 18v25z" fill="url(#mRock)" ${O}/><path d="M12 46V22c0-8.5 5-14 12-14s12 5.5 12 14v24z" ${W}/><path d="M24 8v38M12 22h24M12 35h24" stroke="#2c1806" stroke-width="1.6"/><circle cx="28.5" cy="29" r="2.5" ${G}/>`,
};
/** A picture for the hero view (falls back to the plain symbol). */
export function medal(k) {
  if (!document.getElementById('mdefs')) document.body.insertAdjacentHTML('beforeend', `<svg id="mdefs" width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${DEFS}</defs></svg>`);
  return MEDAL[k] ? `<span class="bi med"><svg viewBox="-2 -3 52 53" aria-hidden="true">${MEDAL[k]}</svg></span>` : symbolHtml(k);
}
export const symbolHtml = k => `<span class="bi sym">${svg(k)}</span>`;
/** The same symbol as a picture address (for an <img>). */
export const symbolUrl = k => 'data:image/svg+xml,' + encodeURIComponent(svg(k).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('currentColor', '#ffe7a6'));
