// Button pictures. Buildings and units get a small portrait rendered from their real 3D model (so the picture always
// matches the game, made once and cached); actions and upgrades get small drawn symbols (inline SVG).
import * as THREE from 'three';
import { buildingMesh, figureGroup, TEAM } from './models.js';
import { UD } from './data.js';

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
/** A portrait of a unit ('u:sword') or building ('b:barracks') as an image URL. */
export function portrait(key, team = 0, style = 'franks', look = { age: 1 }) {
  const ck = key + '|' + style + '|' + (look.age || 0) + '|' + TEAM[team]; if (cache.has(ck)) return cache.get(ck);
  if (!R) return null;
  const [kind, type] = key.split(':'); let obj;
  try { obj = kind === 'u' ? figureGroup(team, type, style) : buildingMesh(type, team, false, { ...look, plain: 1 }); } catch { if (!UD[type]?.god) cache.set(ck, null); return null; } // (a God-mode creature may still be loading: ask again later)
  scene.add(obj); hemi.intensity = kind === 'b' ? 2.5 : 1.9; sun.intensity = kind === 'b' ? 3.6 : 2.8; // dark timber needs more light to read at this size
  const box = new THREE.Box3().setFromObject(obj); let c = box.getCenter(new THREE.Vector3()); const s = box.getSize(new THREE.Vector3());
  let r = Math.max(s.x, s.y * 1.05, s.z) * .5;
  const ud = kind === 'u' && UD[type]; if (ud?.fly) r *= .75; // (wings may run out of the picture)
  if (ud && !ud.ship && !ud.fly && ud.cls !== 'siege' && type !== 'warwagon' && type !== 'battlecar') { const horse = ud.horse; c = new THREE.Vector3(0, horse ? 1.75 : 1.2, 0); r = horse ? 1.05 : .62; } // frame the body, not the spear tip
  const d = r / Math.tan(THREE.MathUtils.degToRad(14)) * (kind === 'u' ? 1.12 : 1.05);
  const dir = kind === 'u' ? new THREE.Vector3(.5, .32, 1) : new THREE.Vector3(.75, .7, 1); dir.normalize();
  cam.position.copy(c).addScaledVector(dir, d); cam.lookAt(c); cam.updateMatrixWorld();
  const prevT = R.getRenderTarget(), prevC = R.getClearColor(new THREE.Color()), prevA = R.getClearAlpha(), prevTone = R.toneMapping, prevFog = scene.fog;
  R.setRenderTarget(rt); R.setClearColor(0x000000, 0); R.clear(); R.render(scene, cam);
  const buf = new Uint8Array(PX * PX * 4); R.readRenderTargetPixels(rt, 0, 0, PX, PX, buf);
  R.setRenderTarget(prevT); R.setClearColor(prevC, prevA); R.toneMapping = prevTone; scene.fog = prevFog;
  scene.remove(obj); obj.traverse(o => { if (o.isMesh && o.geometry && kind === 'u') o.geometry.dispose(); });
  const cv = document.createElement('canvas'); cv.width = cv.height = PX; const cx = cv.getContext('2d'), img = cx.createImageData(PX, PX);
  for (let y = 0; y < PX; y++) img.data.set(buf.subarray((PX - 1 - y) * PX * 4, (PX - y) * PX * 4), y * PX * 4); // WebGL rows are upside down
  cx.putImageData(img, 0, 0);
  const url = cv.toDataURL('image/png'); cache.set(ck, url); return url;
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
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  rotl: '<path d="M5.5 14a7 7 0 107-8.5H6"/><path d="M9.5 2L6 5.5 9.5 9"/>',
  rotr: '<path d="M18.5 14a7 7 0 11-7-8.5H18"/><path d="M14.5 2L18 5.5 14.5 9"/>',
  door: '<path d="M12 4h7v16h-7M3 12h11M10 8l4 4-4 4"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[k] || P.star}</svg>`;
/** Symbol for an upgrade, by what it does. */
export function techSymbol(key, t) {
  if (t.toAge) return 'star'; const e = t.eff || {};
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
    [/^Build/, /econ/.test(S) ? 'house' : /milit/.test(S) ? 'sword' : 'wall'], [/^Economy/, 'house'], [/^Military/, 'sword'], [/^Defences/, 'wall'], [/^Repair/, 'hammer'], [/^Return/, 'unload'], [/^(Mount|Dismount)/, 'horse'], [/^Whirlwind/, 'swords'], [/^Earthshaker/, 'stone'], [/^Spear Throw/, 'attack'], [/^Charge/, 'horse'],
    [/^Rally$/, /point/.test(S) ? 'flag' : 'heart'], [/^Rally/, 'flag'], [/^Follow/, 'flag'], [/Bell|All Clear/, 'bell'], [/^(Demolish|Sure)/, 'demolish'], [/^Buy/, 'coin'], [/^Sell/, 'scales'], [/^Fish/, 'fish'],
    [/^Unload/, 'unload'], [/^Board/, 'ship'], [/^\+\d/, 'people'], [/^Peasant ×/, 'people']];
  for (const [re, k] of m) if (re.test(L)) return k;
  if (/back/.test(S) || /^◀/.test(L)) return 'back'; if (/cancel/.test(S)) return 'cancel';
  return null;
}
/** HTML for a button picture: a portrait <img> or a drawn symbol. */
export function iconHtml(ic) {
  if (!ic) return '';
  if (ic.url) return `<img class="bi" src="${ic.url}" alt="">`;
  if (ic.sym) return `<span class="bi sym">${svg(ic.sym)}</span>`;
  return '';
}
export const symbolHtml = k => `<span class="bi sym">${svg(k)}</span>`;
/** The same symbol as a picture address (for an <img>). */
export const symbolUrl = k => 'data:image/svg+xml,' + encodeURIComponent(svg(k).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace('currentColor', '#ffe7a6'));
