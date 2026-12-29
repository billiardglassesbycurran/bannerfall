// Bannerfall — entry point: renderer, lighting, menus, game modes, input routing and the main loop.
import { START, setHash } from './start.js'; // must come first: it says which map the world is built for
import * as THREE from 'three';
import { FOW, FogOfWar, PAPER, inkMap } from './fow.js'; // must load before any material is made
import { hgt, MAP, MAP_LIST, SIZE, BASES, FIELD, WL, RUNESTONES, SKY, syncAnimals, animals, resources, useAnimatedDeer, CLOUDS, buildDistant, buildTerrain, buildWater, buildSky, buildResources, buildBridge, buildFish, updateFish, heightAt } from './world.js';
import { BD, DIFF, MODES, CIVS, CIV_LIST, UD, TECH, ageNames, waveSize } from './data.js';
import { FX, BloodPools } from './effects.js';
import { SWINGS, Swings, Waves } from './swings.js';
import { ChampFX } from './champfx.js';
import { Ruins } from './ruins.js';
import { Tutorial } from './tutorial.js';
import { Guide } from './guide.js';
import { Summary, why } from './summary.js';
import { Story } from './story.js';
import { Moments } from './moments.js';
import { missionCards, showMissions } from './missions.js';
import { Field } from './battle.js';
import { Atmosphere, isNight, DAY } from './sky.js';
import { Online } from './online.js';
import { initIcons, iconStage, iconHtml, symbolHtml, portraitSoon, newPortrait } from './icons.js';
import { hang, backdrop, stands, ahead, covers } from './art.js';
import { shoo } from './missionkit.js';
import { MISSIONS, CHAPTERS, chapterOf, progress, saveWon, isOpen, nextIn } from './campaign.js';
import { initSession, cleanCfg, cleanSettings } from './session.js';
import { Sound } from './audio.js';
import { Feel } from './feel.js';
import { Figures, ghostObject, RINGS, COLORS, CIV_COLOR, setTeamColors, SHIP_LEN, TEAM } from './models.js';
const ALIKE = new Set(['redorange', 'yelloworange', 'blueteal']); // (colours too near each other for two armies in a melee: then the enemy wears purple)
import { Game, ABIL, abilsOf, HERO_KINDS, CASTLE_HOLD } from './game.js';
import { AI } from './ai.js';
import { SkyAI } from './skyai.js';
import { arrive } from './skyborn.js';
import { DropFX } from './dropfx.js';
import { SKYM, loadSky } from './skylooks.js';
import { RTSView } from './rts.js';
import { POVView } from './pov.js';
import { PovHud } from './povhud.js';
import { Rooms } from './rooms.js';
import { HUD, RN, useGoods } from './hud.js';
import { initMaterials, U, M } from './geo.js';
import { runestone } from './looks.js';
import { oops, SIDE } from './util.js';
import { groundTextures } from './textures.js';
import { loadAssets } from './assets.js';
import { loadModels, loadRest, MODELS, GM } from './gltfmodels.js';
import { loadAnim, loadLazy, ANIM, AnimBatch, setView, XRAY } from './anim.js';
import { loadNature } from './nature.js';
import { Clutter, firePoints, chimneyOf } from './props.js';
import { paintGhost, Footprint, spotOK, freeSpot, whyNot } from './place.js';
import { Tips } from './tips.js';
import { Turn } from './turn.js';
import { RallyFlag, jobAt } from './rally.js';
import { Groups } from './groups.js';
import { Help } from './help.js';
import { Town } from './town.js';
import { warm, later, pictures } from './warm.js';
import { Pace } from './pace.js';
import { Stage } from './stage.js';
import { Meadow } from './meadow.js';
import { initScenery, initGround, plant, simplify, hookShadows, cullScenery, shadeScenery, aimSun, waterInView, mirrorScenery, showMirror } from './scenery.js';
import { cloudTexture } from './textures.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

// The version lives in index.html (window.BF_VERSION) — bump it there on every change you publish.
export const VERSION = window.BF_VERSION || 'dev';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k), $ = id => document.getElementById(id);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

// ---------------- quality ----------------
const QUALITY = {
  // blades: the meadow at your feet (meadow.js): blades on a square metre and how far they reach (metres)
  // man: how tall a soldier must be on screen (pixels) to be drawn with the detailed model; mix: how near (metres) moves are blended smoothly (anim.js setView)
  low:  { dpr: 1,   shadow: 0,    grass: 0,    aa: false, man: 110, mix: 0 },
  med:  { dpr: 1.5, shadow: 1024, grass: 2500, blades: [130, 34], aa: false, man: 80, mix: 45 },
  high: { dpr: 2,   shadow: 2048, grass: 6500, blades: [220, 50], aa: true, reflect: true, man: 55, mix: 80 },
  // Ultra (powerful phones and PCs): sharper shadows over a wider area, thicker grass, sharper reflections, longer view in hero view
  ultra: { dpr: 2,  shadow: 4096, grass: 11000, blades: [320, 64], aa: true, reflect: true, ultra: true, box: 62, man: 35, mix: 110 },
};
let qLevel = 'med'; try { qLevel = localStorage.getItem('bf.quality') || (isTouch ? 'med' : 'high'); } catch { /* storage blocked */ }
if (!QUALITY[qLevel]) qLevel = 'med';
const Q = QUALITY[qLevel], HI = qLevel === 'high' || qLevel === 'ultra';

// ---------------- renderer / scene ----------------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.aa, powerPreference: 'high-performance' });
const pace = new Pace(), sharpness = () => pace.sharp(Math.min(devicePixelRatio || 1, Q.dpr)); renderer.setPixelRatio(sharpness()); // (it gets softer by itself while the device cannot keep up: pace.js)
renderer.debug.checkShaderErrors = !!navigator.webdriver || /[?&]debug/.test(location.search); // asking after every shader makes the browser wait for it: only in tests, or with ?debug in the address
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = .95;
/** For the loading screen (boot.js): what is being done now. The short wait lets the browser draw it before a long piece of work. */
const step = async (text, at) => { window.BF_STEP?.(text, at); await new Promise(r => setTimeout(r, 30)); };
ANIM.ground = heightAt; // (machine crews stand on the land)
const arriving = [ // all at the same time
  loadModels(qLevel !== 'low', !!START.resume || /[#&](play|mission)=/.test(location.hash)), // custom Tripo/Blender models from assets/models (if any)
  loadNature(qLevel !== 'low'), // photo-scanned rocks, stumps and fallen logs (assets/nature)
  /play=sky|[=,]skyborn/.test(location.hash) || START.sky || MISSIONS[/mission=(\d+)/.exec(location.hash)?.[1]]?.sky ? loadSky(qLevel !== 'low') : null, // straight into a game with the Skyborn: their models (skylooks.js)
  loadAnim(qLevel !== 'low'),   // animated soldiers: skeleton + clips, baked for instancing
];
const A = await loadAssets(renderer.capabilities.getMaxAnisotropy()); // photo textures (falls back to painted ones)
initMaterials(qLevel !== 'low', A); await Promise.all(arriving);
await step('Shaping the land…', .85);
renderer.shadowMap.enabled = Q.shadow > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xd5e0e2, 110, 380);
CLOUDS.value = cloudTexture();
const camera = new THREE.PerspectiveCamera(48, 1, .2, 900); camera.layers.enable(1); // layer 1 = grass (skipped in reflections)
// sky reflections: render the sky once into an environment map that lights and reflects off every surface
let envRT = null, envScene = null;
function buildEnv() {
  if (qLevel === 'low') return; if (!envScene) { envScene = new THREE.Scene(); envScene.add(buildSky()); scene.environmentIntensity = .75; }
  const pmrem = new THREE.PMREMGenerator(renderer), old = envRT; envRT = pmrem.fromScene(envScene, .04, .1, 1000); scene.environment = envRT.texture; pmrem.dispose(); old?.dispose();
}
buildEnv();
// Phones sometimes take the graphics memory away for a moment. three.js brings everything back by itself except this reflection map, which
// was only ever painted on the graphics chip: without painting it again the world came back dark and yellowish.
let glGone = 0; // (a timer: says so when the picture doesn't come back)
canvas.addEventListener('webglcontextlost', () => {
  clearTimeout(glGone); glGone = setTimeout(() => { try { app.toast?.('The picture did not come back. Reload the page: your game is saved.', 60); } catch { /* still loading */ } }, 6000);
  try { if (!app.multi) app.hold = true; session.keep(); app.toast?.('Restoring the picture…', 4); } catch { /* still loading */ }
});
canvas.addEventListener('webglcontextrestored', () => setTimeout(() => {
  clearTimeout(glGone); let rooms = null; try { if (!app.multi) app.hold = false; rooms = app.rooms; } catch { /* still loading */ }
  try { buildEnv(); rooms?.env(); renderer.shadowMap.needsUpdate = true; } catch (e) { oops(e); }
}, 0));
const hemi = new THREE.HemisphereLight(0xd6e6ff, 0x6a5838, qLevel === 'low' ? 1.2 : .58); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffecd0, qLevel === 'low' ? 2.8 : 3.3);
const SUN_DIR = new THREE.Vector3(-.5, .62, .35).normalize();
sun.castShadow = Q.shadow > 0;
if (Q.shadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); Object.assign(sun.shadow.camera, { left: -(Q.box || 45), right: Q.box || 45, top: Q.box || 45, bottom: -(Q.box || 45), near: 5, far: 220 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; }
scene.add(sun, sun.target);

const painted = groundTextures(qLevel === 'low' ? 256 : 512, renderer.capabilities.getMaxAnisotropy());
U.detail.value = painted.rock;
initScenery(scene, SIZE, hgt, WL, !!Q.reflect); // trees, rocks, grass and the ground are drawn square by square, only where the camera looks
const terrain = buildTerrain(Q, A.ok ? { grass: A.grass, dirt: A.dirt, rock: A.rock, sand: A.sand, grassN: A.grassN, dirtN: A.dirtN, rockN: A.rockN, sandN: A.sandN, leaves: A.leaves, photo: true } : painted);
initGround(terrain, hgt, heightAt); hookShadows(renderer);
const meadow = Q.blades && A.ok ? new Meadow(scene, ...Q.blades, terrain, hgt, WL, A.grass, CLOUDS, SKY.sun) : null;
const water = buildWater(Q);
scene.add(buildSky(), terrain, water);
await step('Planting the forests…', .9);
buildResources(scene, Q);
{ // old runestones, where the ground is level enough for one to have stood this long
  for (let v = 0; v < 3; v++) {
    const low = (x, z, r) => { let a = 99, b = -99; for (let i = 0; i < 8; i++) { const h = heightAt(x + Math.cos(i * .785) * r, z + Math.sin(i * .785) * r); a = Math.min(a, h); b = Math.max(b, h); } return [a, b - a]; };
    const spots = RUNESTONES.filter(s => s[3] === v && low(s[0], s[1], 1.5)[1] < .5); if (!spots.length) continue;
    const im = new THREE.InstancedMesh(runestone(v), M.stoneI, spots.length), mt = new THREE.Matrix4(); im.castShadow = Q.shadow > 0; im.receiveShadow = true; im.name = 'runes';
    spots.forEach(([x, z, yaw], i) => im.setMatrixAt(i, mt.makeRotationY(yaw).setPosition(x, low(x, z, .6)[0], z)));
    plant([im], 'low', { far: [simplify(im.geometry, .4, true)], shade: [simplify(im.geometry, .2)] });
  }
}
if (MAP.bridge) buildBridge(scene, Q.shadow > 0);
buildDistant(scene);
buildFish(scene);
await step('Calling the people…', .95);
const figures = new Figures(scene, Q.shadow > 0);
// deer: animated when the animated models are on
// bears get their own animated batch (WildMesh bear, CC BY)
// cows and sheep (farm animals by each town) too: one batch per kind of animal
const SPECIES = ['deer', 'bear', 'cow', 'sheep', 'wolf', 'boar', 'fox'].map(k => ({ k, list: animals.filter(a => (a.sp || a.farm || 'deer') === k) })).filter(s => s.list.length);
const animalsAnimated = ANIM.on && SPECIES.every(s => ANIM.rigs[s.k]);
for (const s of SPECIES) s.batch = animalsAnimated ? new AnimBatch(scene, 0, s.k, s.list.length, Q.shadow > 0, 0) : null;
// eagles: a few circling high over the land (scenery only: not part of the game)
const EAGLES = [];
if (ANIM.on && ANIM.rigs.eagle) {
  for (let k = 0, t = 0; k < 6 && t < 200; t++) {
    const cx = 30 + Math.random() * (SIZE - 60), cz = 30 + Math.random() * (SIZE - 60);
    if (EAGLES.some(e => Math.hypot(e.cx - cx, e.cz - cz) < 50)) continue;
    const R = 14 + Math.random() * 16; let top = WL; for (let a = 0; a < 6.28; a += .8) top = Math.max(top, heightAt(cx + Math.cos(a) * R, cz + Math.sin(a) * R));
    EAGLES.push({ cx, cz, R, h: top + 11 + Math.random() * 5, w: (Math.random() < .5 ? -1 : 1) * (5.5 + Math.random() * 2) / R, ph: Math.random() * 6.28 }); k++;
  }
}
const eagleBatch = EAGLES.length ? new AnimBatch(scene, 0, 'eagle', EAGLES.length, false, 0) : null;
if (eagleBatch) EAGLES.forEach(() => eagleBatch.alloc());
if (animalsAnimated) { useAnimatedDeer(); for (const s of SPECIES) s.list.forEach(() => s.batch.alloc()); }

// ---------------- film look: bloom, ambient-occlusion (PC), colour grading ----------------
const GRADE = {
  uniforms: { tDiffuse: { value: null }, uVig: { value: .26 }, uSat: { value: 1.08 }, uTime: U.time, uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) }, uSharp: { value: .35 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uVig, uSat, uTime, uSharp; uniform vec2 uTexel; varying vec2 vUv;
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      // sharpening (like AMD's CAS): crisper textures, limited to the neighbours' range so edges don't ring
      vec3 n = texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb;
      vec3 e = texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb;
      vec3 lo = min(c.rgb, min(min(n, s), min(e, w))), hi = max(c.rgb, max(max(n, s), max(e, w)));
      c.rgb = clamp(c.rgb + uSharp * (4.0 * c.rgb - n - s - e - w), lo, hi);
      float l = dot(c.rgb, vec3(.2126,.7152,.0722));
      c.rgb = mix(vec3(l), c.rgb, uSat);                                   // a touch more colour
      c.rgb *= mix(vec3(.96,.98,1.04), vec3(1.05,1.0,.94), smoothstep(.05,.8,l)); // cool shadows, warm highlights
      c.rgb += .017 * (1.0 - smoothstep(0.0, .22, l));                     // light in the shadows (the tone mapping after this takes about as much away, and dark things went black)
      vec2 d = vUv - .5; c.rgb *= 1.0 - uVig * dot(d, d) * 1.6;             // soft vignette
      float gr = fract(sin(dot(vUv * 913.0 + uTime, vec2(12.9898,78.233))) * 43758.5453); c.rgb += (gr - .5) * .012; // fine film grain
      gl_FragColor = c; }`,
};
let composer = null, bloomPass = null, aoPass = null, fxaaPass = null;
/** Contact shadows (screen-space ambient occlusion): soft darkening where things meet. High quality only; a Settings switch. */
function setAO(on) {
  if (!composer || !HI) return;
  if (on && !aoPass) try { aoPass = new GTAOPass(scene, camera, innerWidth, innerHeight); aoPass.blendIntensity = .8;
    const far = 'vec3 viewNormal = getViewNormal(vUv);'; Object.assign(aoPass.gtaoMaterial.uniforms, PAPER.uniforms, { aoFar: { value: 90 } });
    aoPass.gtaoMaterial.fragmentShader = 'uniform float aoFar;\n' + PAPER.glsl + aoPass.gtaoMaterial.fragmentShader.replace(far, 'float paper = fowPaper(viewPos); if (viewPos.z < -aoFar || paper > 0.99) { discard; return; }\n' + far).replace('ao = pow(ao, scale);', 'ao = mix(pow(ao, scale), 1.0, max(paper, smoothstep(aoFar * 0.5, aoFar, -viewPos.z)));'); // far away the depth is too coarse: it drew a dotted pattern on the mountains (in hero view already on a cliff 40 m off)
    aoPass.updateGtaoMaterial?.({ radius: .5, distanceExponent: 1.5, thickness: 1, scale: 1 });
    // it reads the depth of the picture just drawn (instead of drawing the whole scene a second time, which cost half the frame and put animated figures in the wrong pose), at half size
    const draw = aoPass.render, size = aoPass.setSize; aoPass.normalRenderTarget.dispose(); aoPass.setGBuffer(composer.renderTarget1.depthTexture);
    aoPass.render = function (r, write, read, ...more) { this.gtaoMaterial.uniforms.aoFar.value = app.mode === 'pov' ? 34 : 90; this.gtaoMaterial.uniforms.tDepth.value = this.pdMaterial.uniforms.tDepth.value = read.depthTexture; draw.call(this, r, write, read, ...more); };
    aoPass.setSize = function (w, h) { size.call(this, w >> 1, h >> 1); };
    composer.insertPass(aoPass, 1); composer.setSize(innerWidth, innerHeight); } catch (e) { console.warn('AO unavailable', e); }
  if (aoPass) aoPass.enabled = !!on;
}
if (qLevel !== 'low') {
  const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.aa ? 4 : 0 }); if (HI) rt.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); // (contact shadows read it)
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), .18, .5, .92); composer.addPass(bloomPass);
  const gradePass = new ShaderPass(GRADE); GRADE.uniforms = gradePass.uniforms; GRADE.uniforms.uTime = U.time; composer.addPass(gradePass); // ShaderPass copies the uniforms: keep its own so Settings changes reach it
  composer.addPass(new OutputPass());
  if (!Q.aa) { fxaaPass = new ShaderPass(FXAAShader); composer.addPass(fxaaPass); } // Medium: smooth jagged edges cheaply (High uses 4x multisampling)
}

// ---------------- app state ----------------
document.body.classList.toggle('touch', isTouch);
const app = {
  isTouch, low: qLevel === 'low', canvas, camera, terrain, keys: {}, sel: [], pending: null, mode: 'menu', game: null, ai: null, paused: false,
  cfg: { mode: 'skirmish', diff: 1, civ: 'franks' },
};
app.scene = scene; app.renderer = renderer; app.pace = pace;
initIcons(renderer); // button pictures are rendered from the real models
for (const el of document.querySelectorAll('#home [data-sym], #title [data-sym]')) el.innerHTML = symbolHtml(el.dataset.sym); // menu button pictures
{ const v = document.getElementById('homever'); if (v) v.textContent = 'v' + (window.BF_VERSION || ''); }
{ const e = document.querySelector('#home .embers'); if (e) for (let i = 0; i < 26; i++) { const s = document.createElement('i'); s.style.left = (Math.random() * 100).toFixed(1) + '%'; s.style.animationDelay = (-Math.random() * 14).toFixed(1) + 's'; s.style.animationDuration = (9 + Math.random() * 9).toFixed(1) + 's'; s.style.setProperty('--dx', ((Math.random() - .5) * 120).toFixed(0) + 'px'); s.style.setProperty('--sz', (2 + Math.random() * 3).toFixed(1) + 'px'); e.appendChild(s); } } // rising embers
for (const [id, k] of [['bAll', 'helmet'], ['bIdle', 'zzz'], ['bBox', 'box'], ['bLead', 'crown']]) { const el = $(id); if (el) el.innerHTML = symbolHtml(k) + el.innerHTML.replace(/^(&#\d+;|[\u2500-\u2bff\u{1F300}-\u{1FAFF}])\s*/u, ''); }
for (const [id, k] of [['bMap', 'map'], ['bPause', 'pause'], ['bGod', 'bolt'], ['bRotL', 'rotl'], ['bRotR', 'rotr']]) { const el = $(id); if (el) el.innerHTML = symbolHtml(k); } // (drawn, so that every phone shows the same)
const fx = new FX(scene), sound = new Sound(); fx.pools = new BloodPools(scene); fx.hAt = heightAt; fx.ruins = new Ruins(scene, fx, Q.shadow > 0); SWINGS.now = new Swings(scene); fx.waves = new Waves(scene); const champ = new ChampFX(app, scene, fx);
const clutter = app.clutter = new Clutter(scene, Q.shadow > 0, qLevel !== 'low'); // barrels, crates, camp fires, gate doors, farm fields, cobbled yards (props.js)
const atmo = new Atmosphere({ scene, sun, hemi, renderer, base: { sun: sun.intensity * 1.12, hemi: hemi.intensity * 1.45 }, low: qLevel === 'low', sound });
// ---------------- player settings (saved on this device) ----------------
const SET_DEFAULT = { look: 1, cam: 1, vol: .7, music: true, mus: .7, voice: true, big: false, auto: true, fog: true, mapBot: false, mapOff: false, cycle: true, animOn: true,
  bright: 1, sat: 1, haze: 1, bloom: 1, mist: 1, film: false, ao: !isTouch, rings: true, xray: true, gore: false, full: true, pace: true, manual: false }; // the last row is the Look panel (+ team rings, blood & gore)
app.settings = { ...SET_DEFAULT }; try { app.settings = cleanSettings(localStorage.getItem('bf.settings'), SET_DEFAULT); } catch { /* storage blocked */ }
app.setSetting = (k, v) => { app.settings[k] = v; try { localStorage.setItem('bf.settings', JSON.stringify(app.settings)); } catch { /* ignore */ } }; // (one that needs nothing else done)
function applySettings() {
  sound.setMusic?.(app.settings.music === false ? 0 : app.settings.mus); sound.voiceOn = app.settings.voice !== false;
  document.body.classList.toggle('bigui', !!app.settings.big); sound.setVolume?.(app.settings.vol);
  const mw = document.getElementById('miniw'); mw.classList.toggle('bottom', !!app.settings.mapBot); mw.classList.toggle('off', !!app.settings.mapOff); document.getElementById('bMap').classList.toggle('on', !app.settings.mapOff);
  // Look panel: brightness / colour / haze / bloom / valley mist, Film look (cinematic ACES tone curve), contact shadows
  const S = app.settings; atmo.look = S;
  renderer.toneMapping = S.film ? THREE.ACESFilmicToneMapping : THREE.NeutralToneMapping;
  GRADE.uniforms.uSat.value = 1.2 * (S.sat ?? 1) * (S.film ? 1.04 : 1); GRADE.uniforms.uVig.value = S.film ? .5 : .14;
  if (bloomPass) bloomPass.strength = .18 * (S.bloom ?? 1) * (S.film ? 1.3 : 1);
  setAO(S.ao); RINGS.on = S.rings !== false; if (!S.gore) fx.pools.clear();
  pace.set(S.pace !== false && (!navigator.webdriver || /[?&]pace/.test(location.search))); // (test pictures must not depend on how busy the machine is: there only with ?pace)
  try { localStorage.setItem('bf.settings', JSON.stringify(app.settings)); } catch { /* ignore */ }
}
app.fx = fx; app.sound = sound; app.figures = figures;
// sound volume falls off with distance from what you're looking at
const earDist = (x, z) => { const f = app.mode === 'pov' && pov.unit ? pov.unit : rts.focus; return Math.hypot(x - f.x, z - f.z); };
/** Blood & gore: who bleeds (people, horses, beasts; not ships, siege engines or war machines). */
const bleeds = u => !u.d.ship && !u.d.mech && u.d.cls !== 'siege' && !['warwagon', 'battlecar', 'skeleton', 'ironclad'].includes(u.type);
/** Animal calls: louder the closer they are, and panned left/right by where they are on screen. */
const earPan = (x, z) => { const f = app.mode === 'pov' && pov.unit ? pov.unit : rts.focus, e = camera.matrixWorld.elements, dx = x - f.x, dz = z - f.z; return (dx * e[0] + dz * e[2]) / Math.max(8, Math.hypot(dx, dz)); };
app.call = (name, x, z, vol = 1) => { const R = app.mode === 'pov' ? 55 : 45 + rts.dist, k = Math.max(0, 1 - earDist(x, z) / R); sound.animal(name, vol * k * k * 1.4, earPan(x, z)); };
/** Now and then an animal near the camera calls out (so you hear the cows before you see them); hurt animals cry out. */
const CALL_EVERY = { cow: 22, sheep: 18, bear: 30, elk: 60 }, CALL_GAP = { cow: 4, sheep: 3, bear: 3, elk: 14, eagle: 9 };
function animalCalls(dt) {
  const g = app.game; if (!g || app.paused || !sound.on || (app.callT = (app.callT || 0) - dt) > 0) return; app.callT = .25;
  const now = g.time, last = app.callLast || (app.callLast = {}), R = app.mode === 'pov' ? 55 : 45 + rts.dist, ok = sp => now - (last[sp] ?? -99) > CALL_GAP[sp];
  for (const a of animals) {
    if (!a.alive || a.fowHidden) continue;
    const sp = a.sp || a.farm || 'elk';
    if (a.hurtAt > (a.heard ?? -1)) { a.heard = a.hurtAt; if (app.settings.gore) { const y = (a.y ?? 0) + (a.farm === 'sheep' ? .5 : .9); fx.blood(a.x, y, a.z, 0, 0, 7); if (a.hp <= 0) fx.pools.add(a.x, a.y ?? 0, a.z, a.bear || a.farm === 'cow' ? 1.1 : .8); } if (now - (last[sp + 'h'] ?? -99) > .8) { last[sp + 'h'] = now; app.call(sp, a.x, a.z, 1.2); } continue; } // a cry of pain (or its last one)
    if (a.hp <= 0 || !CALL_EVERY[sp] || earDist(a.x, a.z) > R || !ok(sp)) continue; // no recordings for wolves, boars, foxes yet
    const every = a.bear && a.angry ? 2.5 : CALL_EVERY[sp];
    if (Math.random() < .25 / every) { last[sp] = now; app.call(sp, a.x, a.z, a.bear && a.angry ? 1.2 : 1); }
  }
  if (eagleBatch && ok('eagle')) { const et = app.eagleT || 0; for (const e of EAGLES) { const an = e.ph + et * e.w, x = e.cx + Math.cos(an) * e.R, z = e.cz + Math.sin(an) * e.R; if (earDist(x, z) < R && Math.random() < .25 / 25) { last.eagle = now; app.call('eagle', x, z, .8); break; } } }
}
/** Any other sound: without a place it is heard everywhere, else softer with distance and from its own side, left or right. */
app.sfx = (name, x, z, vol = 1) => { if (x === undefined) { sound.play(name, vol); return; } const k = 1 - earDist(x, z) / (app.mode === 'pov' ? 45 : 30 + rts.dist); if (k > 0) sound.play(name, vol * k * k, earPan(x, z) * .7); };
for (const e of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(e, () => sound.init(), { capture: true }); // (a phone allows music only once the finger lifts)
document.addEventListener('visibilitychange', () => document.hidden ? sound.sleep() : sound.wake()); addEventListener('pagehide', () => sound.sleep()); addEventListener('pageshow', () => { if (!document.hidden) sound.wake(); }); // no music in your pocket
const rts = new RTSView(app), pov = new POVView(app), hud = new HUD(app); app.tips = new Tips(app); const rally = app.rally = new RallyFlag(app), groups = app.groups = new Groups(app);
Object.assign(app, { rts, pov, hud });
app.toast = (m, s, at, who) => hud.toast(m, s, at, who); const an = n => (/^[AEIOU]/i.test(n) ? 'an ' : 'a ') + n;
app.story = new Story(app); // what people say in the campaign (story.js)
app.moments = new Moments(app); // a new age, the next wave ... in big letters (moments.js)
app.guide = new Guide(app); // the gold arrow: where a lesson or a mission wants you to go
const feel = app.feel = new Feel(app); // warnings, music mood, vibration, the sound of blows and deaths (feel.js)

// destination marker
// a ring that closes in on the spot you tapped (bigger when zoomed out), or locks onto the enemy, tree or animal you picked, sized to it
const marker = new THREE.Mesh(new THREE.RingGeometry(.3, .45, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf3d78a, transparent: true, depthWrite: false }));
marker.visible = false; marker.frustumCulled = false; scene.add(marker); let markerT = 0, markerOn = null, markerR = 1;
const ringXZ = marker.geometry.attributes.position.array.slice(), top = (x, z) => Math.max(heightAt(x, z), WL);
/** Lays the ring over the ground as it is: along slopes, over bumps, and on the water rather than on the sea bed. */
function drapeMarker() { const p = marker.geometry.attributes.position, { x, z } = marker.position, s = marker.scale.x, y = top(x, z); for (let i = 0; i < p.count; i++) p.setY(i, (top(x + ringXZ[i * 3] * s, z + ringXZ[i * 3 + 2] * s) - y) / s); p.needsUpdate = true; }
function showMarker(x, z, col = 0xf3d78a, on = null) {
  markerOn = on && on.kind ? on : null; marker.material.color.set(col); marker.position.set(x, top(x, z) + .08, z); marker.visible = true; markerT = 0;
  markerR = markerOn ? ((markerOn.kind === 'bld' ? markerOn.size * .72 : markerOn.d?.rad ?? markerOn.r ?? .5) + .6) / .45 : Math.max(1.3, rts.dist / 14);
}
app.showMarker = showMarker;
// screen shake for big impacts near what you're looking at (Settings: "Screen shake"); the loop adds it just for the render
let trauma = 0; const shakeOff = new THREE.Vector3();
app.shake = (amt, x, z) => {
  if (app.settings.shake === false || !app.game) return;
  const f = app.mode === 'pov' && pov.unit ? pov.unit : rts.focus, k = x === undefined || !f ? 1 : Math.max(0, 1 - Math.hypot(x - f.x, z - f.z) / 45);
  trauma = Math.min(1, trauma + amt * k);
};

// ---------------- selection & orders ----------------
app.select = (list, add = false) => {
  list = list.filter(Boolean);
  if (add) { const base = app.sel.filter(e => e.kind === 'unit' && e.team === 0 && e.alive); list = [...new Set([...base, ...list.filter(e => e.kind === 'unit' && e.team === 0)])]; }
  for (const e of app.sel) e.selected = false;
  const fresh = list.find(e => e.kind === 'unit' && e.team === 0 && !e.selected);
  app.sel = list; for (const e of list) e.selected = true;
  if (fresh && app.mode === 'rts') speak(fresh, 'select');
  hud.selT = 0; hud.cardT = 0; hud.sig = '';
};
// unit voices: short replies when you select or command them (uses the device's speech voices)
const LINES = {
  civ: { select: ['Yes?', 'Ready to work.', 'What is it?'], move: ['Right away.', 'On my way.'], gather: ['Back to work.', 'Aye.'], build: ['I will build it.', 'Hammer and nails!'], attack: ['If I must!', 'Must I?'] },
  mil: { select: ['Yes, my lord?', 'Orders?', 'Ready.', 'Sir?'], move: ['At once!', 'Moving out.', 'As you command.'], attack: ['Attack!', 'For glory!', 'Charge them!', 'To arms!'], gather: ['Yes, my lord.'], build: ['Yes, my lord.'] },
  hero: { select: ['I am ready.', 'The banner stands.'], move: ['Onward.', 'Ride on.'], attack: ['Follow me!', 'With me!'], gather: ['Onward.'], build: ['Onward.'] },
};
const ACCENT = { franks: 'fr', romans: 'it', norse: 'nb' };
/** Which recorded voice a unit has. */
function voiceRole(u) {
  if (u.d.sky) return null; if (u.d.hero) return 'commander'; if (u.type === 'peasant') return 'villager'; if (u.type === 'dragon') return 'dragon'; if (u.type === 'troll') return 'troll';
  if (u.type === 'demon') return 'demon'; if (u.type === 'skeleton') return 'undead'; if (u.type === 'battlecar') return 'car';
  if (u.d.horse) return 'knight'; if (u.d.ranged && !u.d.ship && u.d.cls !== 'siege') return 'archer'; if (u.d.ship) return null;
  return 'soldier'; // infantry, and the crews of catapults and war wagons
}
function speak(u, kind) {
  if (!u || !app.settings.voice) return;
  if (u.d.sky && u.type !== 'ironclad') { app.sfx(u.d.hover || u.d.fly ? 'chirp' : 'radio', u.x, u.z); return; }
  if (u.type === 'griffon') { app.call('eagle', u.x, u.z); return; } if (u.type === 'barghest') { app.sfx('growl', u.x, u.z); return; } if (u.type === 'ironclad') { app.sfx('servo', u.x, u.z); return; }
  const role = voiceRole(u); if (role && sound.voice(role, kind)) return; // recorded voices; the device's speech is the fallback
  if (u.d.god) return; // never a human voice for creatures
  const set = u.d.hero ? LINES.hero : u.type === 'peasant' || u.d.ship ? LINES.civ : LINES.mil, list = set[kind] || set.select;
  sound.say(list[Math.random() * list.length | 0], { pitch: u.d.hero ? .7 : u.type === 'peasant' ? 1.15 : .85, lang: ACCENT[app.game?.civKeys[0]] });
}
app.speak = speak;
app.order = (ent, x, z) => {
  const units = app.sel.filter(e => e.kind === 'unit' && e.team === 0 && e.alive);
  if (!units.length) return;
  const r = app.game.command(units, ent, x, z);
  speak(units.find(u => u.d.hero) || units[0], r === 'attack' ? 'attack' : r === 'gather' ? 'gather' : r === 'build' ? 'build' : 'move');
  const on = ent && (r === 'attack' || r === 'gather' || r === 'build') ? ent : null;
  showMarker(on ? on.x : x, on ? on.z : z, r === 'attack' ? 0xff6a4a : r === 'gather' || r === 'build' ? 0x9dff8a : 0xf3d78a, on);
};
app.setPending = p => {
  app.pending = p; document.body.classList.add('aim'); hud.sig = ''; hud.updateCard(); $('place').classList.remove('hide'); $('pok').classList.toggle('hide', !(p.type === 'place' && isTouch));
  $('ptxt').classList.remove('bad'); $('pok').classList.remove('dis'); offerAnother(null);
  $('ptxt').textContent = p.type === 'place' && LINE[p.btype] ? (isTouch ? `Press and drag to draw the ${p.btype} (or tap the start, then ✓)` : `Drag to draw the ${p.btype} (or click the start, then the end)`) : p.type === 'place' ? placeHelp(p) : p.type === 'amove' ? `${isTouch ? 'Tap' : 'Click'} where to attack` : p.type === 'patrol' ? `${isTouch ? 'Tap' : 'Click'} the far end of the patrol` : p.type === 'repair' ? `${isTouch ? 'Tap' : 'Click'} a damaged building` : p.type === 'unload' ? `${isTouch ? 'Tap' : 'Click'} the shore to land your troops` : p.type === 'spawn' ? `${isTouch ? 'Tap' : 'Click'} the map to summon ${godN > 1 ? godN + (p.foe ? ' enemy ' : ' ') + UD[p.unit].plural : p.foe ? 'an enemy ' + UD[p.unit].name : an(UD[p.unit].name)} · ✕ when done` : `${isTouch ? 'Tap' : 'Click'} where new ${p.b.d.dock ? 'ships' : 'troops'} should gather`;
};
/** One step back (the panel's ✕ button and Esc): stop placing, leave a build page, or deselect. */
app.back = () => { if (app.pending) app.cancelPending(); else if (hud.page) { hud.page = null; hud.sig = ''; hud.updateCard(); } else app.select([]); };
app.cancelPending = () => { clearLineGhosts(); squares.hide(); app.pending = null; document.body.classList.remove('aim'); if (ghost) { ghost.removeFromParent(); ghost = null; } $('place').classList.add('hide'); hud.sig = ''; hud.updateCard(); };

let ghost = null;
const squares = new Footprint(scene); // the ground it will stand on
marker.material.fog = false; // orders must also show over land nobody has seen (the fog of war hides what has scene fog)
app.startPlace = type => {
  app.setPending({ type: 'place', btype: type });
  ghost = ghostObject(type, app.game.look(0), marker.material); paintGhost(ghost, true); if (app.game.puppet && !BD[type].wall) ghost.rotation.y = Math.PI; scene.add(ghost);
  ghostHome();
};
const placeHelp = p => p.btype === 'gate' || p.btype === 'walltower' ? (isTouch ? 'Tap a piece of your wall (or open ground), then ✓' : 'Click a piece of your wall (or open ground)') : isTouch ? `Drag the ${BD[p.btype].name} where you want it, then ✓` : BD[p.btype].sky ? 'Click where it shall land (Shift: several)' : 'Click to place (Shift: place several)';
/** Is this spot in plain view: on the screen and not under the bars? */
const _sv = new THREE.Vector3(), inView = (x, z, m = 24) => { const s = rts.toScreen(x, heightAt(x, z), z, _sv); return !!s && s[0] > m && s[0] < innerWidth - m && s[1] > 36 + m && s[1] < innerHeight - 48 - m; };
/** Bring the preview to the middle of the view, onto the nearest spot where the building fits. */
function ghostHome() {
  const p = app.pending, c = rts.pickGround(innerWidth / 2, innerHeight * .45) || rts.focus; if (!p) return;
  moveGhost(c.x, c.z); if (p.ok) return;
  let x0 = p.cx, z0 = p.cz; if (BD[p.btype].sky) { const s = BD[p.btype].size / 2, h = app.game.blds.find(b => b.alive && !b.team && b.type === 'hall' && Math.max(Math.abs(b.x - x0 - s), Math.abs(b.z - z0 - s)) < b.size / 2 + s); if (h) { const [fx, fz] = rts.fwd(), k = h.size / 2 + s + 1; x0 = Math.round(h.x - fz * k - s); z0 = Math.round(h.z + fx * k - s); } } // (beside the ship, not hidden behind it)
  const f = freeSpot(app.game, p.btype, x0, z0, 16, (x, z) => inView(x, z, 50)); if (f) { const s = BD[p.btype].size / 2; moveGhost(f[0] + s, f[1] + s); }
}
/** The line beside the ✓: how to place it, or in red what is wrong. Also when wood runs short while you are looking for a spot. */
function placeSays() {
  const p = app.pending; if (p?.type !== 'place' || LINE[p.btype]) return;
  const T = app.game.T[0], c = BD[p.btype].cost, poor = ['f', 'w', 'g', 's'].find(k => (c[k] || 0) > (T[k] || 0)), bad = !p.ok ? whyNot(app.game, p.btype, p.cx, p.cz) : poor ? `Not enough ${RN[poor]}: it costs ${c[poor]}.` : '';
  $('ptxt').textContent = bad || placeHelp(p); $('ptxt').classList.toggle('bad', !!bad); $('pok').classList.toggle('dis', !!bad); p.bad = !!bad;
}
app.placeSays = placeSays;
/** Dragging the preview: a finger that starts on it takes it along (rts.js). grab = how far from its middle you took hold of it; null = the finger is not on it. */
app.ghostGrab = (sx, sy, touch) => {
  const p = app.pending; if (!p) return rally.grab(sx, sy, touch); if (!touch) return null; if (p?.type !== 'place' || LINE[p.btype] || !ghost) return null; const g = ghost.position, s = BD[p.btype].size;
  if (rts.hitScore(sx, sy, g.x, g.y, g.z, s * .6, s * .5, 34, new THREE.Vector3(), new THREE.Vector3()) > 1) return null;
  const at = rts.pickGround(sx, sy); return at ? { x: g.x - at.x, z: g.z - at.z } : null;
};
app.ghostTo = (sx, sy, grab) => { if (grab.flag) { rally.drag(sx, sy, grab); return; } const at = rts.pickGround(sx, sy); if (at) moveGhost(at.x + grab.x, at.z + grab.z, 1.5); };
/** The view moved and left the preview behind: bring it back into sight (called when the map has come to rest). */
app.ghostBack = () => { const p = app.pending; if (p?.type === 'place' && !p.a && ghost && isTouch && !inView(ghost.position.x, ghost.position.z, 4)) ghostHome(); };
/** You often want more than one house or farm: a button for the next one, for a few seconds (with a mouse, Shift does it). */
const AGAIN = { house: 1, farm: 1, reactor: 1 }; let againT;
function offerAnother(type) {
  const b = $('bAnother'); clearTimeout(againT); b.classList.toggle('hide', !type); if (!type) return;
  b.innerHTML = iconHtml(portraitSoon('b:' + type, 0, app.game.civKeys[0], app.game.look(0))) + `<span>Another ${BD[type].name}</span>`; b.onclick = e => { e.stopPropagation(); app.sfx('click'); app.startPlace(type); };
  againT = setTimeout(() => offerAnother(null), 6000);
}
const LINE = { wall: 1, fence: 1 }; // buildings drawn as a line (press and drag, or tap start + end)
/** Cells of a wall line from a to b, stepping only sideways or forwards so there are no diagonal gaps. */
function wallCells(a, b) {
  const out = [[a.cx, a.cz]], ldx = b.cx - a.cx, ldz = b.cz - a.cz, L = Math.hypot(ldx, ldz) || 1, n = Math.abs(ldx) + Math.abs(ldz);
  const off = ([cx, cz]) => Math.abs((cx - a.cx) * ldz - (cz - a.cz) * ldx) / L; // distance from the straight line
  let x = a.cx, z = a.cz;
  for (let i = 0; i < n && out.length < 80; i++) {
    const c = []; if (x !== b.cx) c.push([x + Math.sign(ldx), z]); if (z !== b.cz) c.push([x, z + Math.sign(ldz)]);
    [x, z] = c.length > 1 && off(c[1]) < off(c[0]) ? c[1] : c[0]; out.push([x, z]);
  }
  return out;
}
let lineGhosts = [];
function clearLineGhosts() { for (const m of lineGhosts) m.removeFromParent(); lineGhosts = []; }
function showWallLine(p) {
  clearLineGhosts(); if (!p.a) return;
  const cells = wallCells(p.a, { cx: p.cx, cz: p.cz }); p.cells = cells;
  let w = app.game.T[0].w; const cost = BD[p.btype].cost.w, on = [], at = new Set(cells.map(c => c.join()));
  const conn = (x, z) => (at.has(`${x + 1},${z}`) | at.has(`${x},${z + 1}`) << 1 | at.has(`${x - 1},${z}`) << 2 | at.has(`${x},${z - 1}`) << 3) || 5; // which neighbours it joins (as game.js wallConn)
  for (const [cx, cz] of cells) {
    const ok = app.game.canPlace(p.btype, cx, cz) && w >= cost; if (ok) w -= cost; on.push([cx, cz, ok]);
    const m = ghostObject(p.btype, { ...app.game.look(0), conn: conn(cx, cz) }, marker.material); paintGhost(m, ok); m.position.set(cx + .5, heightAt(cx + .5, cz + .5) + .05, cz + .5); scene.add(m); lineGhosts.push(m);
  }
  squares.line(on);
  const n = on.filter(o => o[2]).length; $('ptxt').textContent = `${n} ${p.btype} piece${n === 1 ? '' : 's'} · ${n * cost} wood` + (p.drag ? ' · let go to build' : isTouch ? ' · tap to move the end, then ✓' : ' · click to build');
}
/** Put the preview at (x, z). snap = how many squares it may slip aside by itself onto a spot where the building fits (for fingers). */
function moveGhost(x, z, snap = 0) {
  const p = app.pending; if (!p || p.type !== 'place' || !ghost) return;
  const s = BD[p.btype].size; p.cx = Math.round(x - s / 2); p.cz = Math.round(z - s / 2);
  ghost.position.set(p.cx + s / 2, BD[p.btype].dock ? WL + .02 : heightAt(p.cx + s / 2, p.cz + s / 2) + .05, p.cz + s / 2);
  p.ok = spotOK(app.game, p.btype, p.cx, p.cz);
  if (!p.ok && snap && !LINE[p.btype] && !BD[p.btype].dock) { const f = freeSpot(app.game, p.btype, p.cx, p.cz, Math.ceil(snap), (fx, fz) => Math.hypot(fx - x, fz - z) < snap + .8); if (f) { [p.cx, p.cz] = f; p.ok = true; ghost.position.set(p.cx + s / 2, heightAt(p.cx + s / 2, p.cz + s / 2) + .05, p.cz + s / 2); } }
  if (!p.ok && BD[p.btype].dock) { // docks snap onto the nearest bit of shore, so a tap near (or on) the water is enough
    let best = null, bd = 1e9;
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) { const d = dx * dx + dz * dz; if (d < bd && app.game.canPlace(p.btype, p.cx + dx, p.cz + dz)) { bd = d; best = [p.cx + dx, p.cz + dz]; } }
    if (best) { [p.cx, p.cz] = best; p.ok = true; ghost.position.set(p.cx + s / 2, WL + .02, p.cz + s / 2); }
  }
  if (LINE[p.btype]) { ghost.visible = !p.a; if (p.a) showWallLine(p); }
  paintGhost(ghost, p.ok); if (!p.a) squares.show(p.cx, p.cz, s, p.ok); placeSays();
}
function confirmPlace(keep) {
  const p = app.pending; if (!p || p.type !== 'place') return;
  const builders = app.sel.filter(e => e.kind === 'unit' && e.type === 'peasant' && e.alive);
  const d = BD[p.btype];
  if (LINE[p.btype]) { // first tap = start of the line, second = build the whole line (or press, drag and let go)
    if (!p.a) { p.a = { cx: p.cx, cz: p.cz }; showWallLine(p); return; }
    const cells = p.cells || [[p.cx, p.cz]], made = [];
    for (const [cx, cz] of cells) { const b = app.game.startBuilding(0, p.btype, cx, cz, []); if (b) made.push(b); }
    if (!made.length) { app.toast(app.game.afford(0, d.cost) ? `Can't build a ${p.btype} there.` : 'Not enough wood.', 2); app.refuse(); clearLineGhosts(); p.a = null; p.cells = null; if (ghost) ghost.visible = true; app.setPending(p); return; }
    builders.forEach((u, i) => app.game.build(u, made[Math.min(made.length - 1, Math.floor(i * made.length / Math.max(1, builders.length)))]));
    app.toast(`${made.length} ${p.btype} piece${made.length > 1 ? 's' : ''} placed${made.length < cells.length ? ` (${cells.length - made.length} skipped: blocked or not enough wood)` : ''}.`, 3);
    feel.placed(made[0]); clearLineGhosts(); p.a = null; p.cells = null; if (!keep) app.cancelPending(); else { ghost.visible = true; app.setPending(p); }
    return;
  }
  if (isTouch && !inView(ghost.position.x, ghost.position.z, 0)) { ghostHome(); return; } // never build where you are not looking
  placeSays(); if (p.bad) { const t = $('ptxt'); t.classList.remove('nudge'); void t.offsetWidth; t.classList.add('nudge'); app.refuse(); return; } // the red line says why
  const b = app.game.startBuilding(0, p.btype, p.cx, p.cz, builders);
  if (!b) { app.toast("Can't build there.", 2); app.refuse(); return; } feel.placed(b);
  if (!keep) app.cancelPending(); if (isTouch && AGAIN[p.btype]) offerAnother(p.btype);
}
app.pendingAt = (x, z, ent, shift) => {
  const p = app.pending, g = app.game;
  if (p.type === 'place') { moveGhost(x, z, isTouch ? 3 : 1); if (!isTouch) confirmPlace(shift); return; }
  if (p.type === 'amove') {
    const units = g.heed(app.sel.filter(e => e.kind === 'unit' && e.team === 0 && e.alive && e.type !== 'peasant'));
    g.formation(units, x, z, true);
    showMarker(x, z, 0xff6a4a);
  } else if (p.type === 'patrol') {
    const units = g.heed(app.sel.filter(e => e.kind === 'unit' && e.team === 0 && e.alive && e.type !== 'peasant'));
    for (const u of units) g.setTask(u, { type: 'patrol', a: { x: u.x, z: u.z }, b: { x, z }, leg: true }); showMarker(x, z, 0xffb04a);
  } else if (p.type === 'repair') {
    const peas = app.sel.filter(e => e.kind === 'unit' && e.type === 'peasant' && e.alive);
    if (ent && ent.kind === 'bld' && ent.team === 0 && ent.built && ent.hp < ent.maxHp) { for (const u of peas) g.setTask(u, { type: 'repair', b: ent }); showMarker(x, z, 0x9dff8a); }
    else app.toast('Pick one of your damaged buildings.', 2);
  } else if (p.type === 'spawn') { const t = p.unit, n = godN, side = p.foe && !g.pvp ? 1 : 0; loadLazy().then(() => app.game === g && g.cheatSpawn(side, t, x, z, n)); showMarker(x, z, side ? 0xff6a4a : 0xffe066); app.sfx('horn'); return; // keep summoning until ✕
  } else if (p.type === 'unload') { g.setTask(p.ship, { type: 'unload', x, z }); showMarker(x, z, 0x8ab4ff);
  } else if (p.type === 'rally') { if (!rally.set(p.b, x, z, ent)) return; }
  app.cancelPending();
};
/** Press-and-drag line building (walls, fences): 'start' where the finger/mouse went down, 'move' while dragging, 'end' on release. */
app.lineDrag = (phase, sx, sy) => {
  const p = app.pending; if (!p || p.type !== 'place' || !LINE[p.btype]) return false;
  if (phase === 'cancel') { clearLineGhosts(); p.a = p.cells = null; p.drag = false; if (ghost) ghost.visible = true; app.setPending(p); return true; }
  if (phase === 'pause') { p.drag = false; showWallLine(p); return true; } // a second finger came down: the line stays; a tap moves its end, ✓ builds it
  const g = rts.pickGround(sx, sy);
  if (phase === 'start') { if (!g) return false; moveGhost(g.x, g.z); p.a = { cx: p.cx, cz: p.cz }; p.drag = true; showWallLine(p); return true; }
  if (phase === 'move') { if (g) moveGhost(g.x, g.z); return true; }
  if (g) moveGhost(g.x, g.z); p.drag = false;
  confirmPlace(true); // stay in drawing mode so you can draw the next stretch; ✕ (or Esc / right-click) when done
  return true;
};
app.hoverAt = (sx, sy) => { if (!app.pending) { const on = rally.over(sx, sy, 10); if (on !== canvas.flagged) { canvas.flagged = on; canvas.style.cursor = on ? 'grab' : ''; } } if (app.pending?.type === 'place') { const p = rts.pickGround(sx, sy); if (p) moveGhost(p.x, p.z, 1); } };
$('pok').addEventListener('click', e => { e.stopPropagation(); confirmPlace(false); });
$('pno').addEventListener('click', e => { e.stopPropagation(); app.cancelPending(); });

app.resClick = res => {
  const g = app.game; if (!g || g.mode === 'battle' || res.fish || (g.civ[0].sky && res.rt !== 'g' && res.rt !== 's')) return;
  if (app.sel.some(e => e.kind === 'unit' && e.type === 'peasant' && e.alive)) return;
  if (res.bear && res.hp > 0) return; // nobody goes alone to a bear, a wolf or a boar
  let u = null, bd = 1e9; for (const p of hud.idle()) { const d = Math.hypot(p.x - res.x, p.z - res.z); if (d < bd) { bd = d; u = p; } } if (!u) return; // everyone has work: the +1 / +3 / +5 buttons take people off it, a look at a tree does not
  g.gather(u, res); if (g.farT === g.time) return; // (told already that nobody can get there)
  app.toast(`A ${hud.folk(1)} is on the way to ${jobAt(res)}.`, 2); showMarker(res.x, res.z, 0x9dff8a, res);
};
/** Survival: the line under the top bar (hud.js). */
app.waveText = () => {
  const g = app.game, ai = app.ai; if (g?.mode !== 'survival') return ''; let n = 0; for (const u of g.units) if (u.alive && u.team === 1) n++;
  const s = Math.max(0, Math.ceil(ai.nextWave - g.time)), left = n ? ` · ${n} raider${n > 1 ? 's' : ''} left` : '';
  return ai.wave >= 10 ? `<b>The last wave</b>${left}` : (ai.wave ? `Wave <b>${ai.wave}</b> of 10${left} · next` : 'The first of 10 waves comes') + ` in <b>${s / 60 | 0}:${String(s % 60).padStart(2, '0')}</b>`;
};
app.infoText = () => {
  const g = app.game; if (!g) return '';
  if (g.mode === 'battle') { const n = t => g.units.filter(u => u.alive && u.team === t).length; return `${g.civ[0].name} ${n(0)} · ${g.civ[1].name} ${n(1)}` + envIcon(g); }
  if (innerHeight < 501) return ageNames(g.civKeys[0])[g.T[0].age] + (app.campaign || g.tutorial ? '' : ` · vs ${g.pvp ? 'your friend' : g.civ[1].name}`) + envIcon(g); // (a phone has less room up there)
  return `${ageNames(g.civKeys[0])[g.T[0].age]} · ${g.civ[0].name} vs ${g.civ[1].name}` + ` (${g.pvp ? 'your friend' : DIFF[g.diff].name})` + envIcon(g);
};
const envIcon = g => !g.cycle ? '' : ' · ' + (isNight(g.env) ? '🌙 Night' : '☀ Day') + ({ rain: ' · 🌧 Rain', mist: ' · 🌫 Mist', cloudy: ' · ☁' }[g.env.weather] || '');
app.hint = () => {
  const g = app.game, hero = UD[g.heroType(0)].name;
  if (g.mode === 'battle') return isTouch ? `Tap <b>Army</b>, then an enemy or the ground. The <b>crown</b> puts you in the fight as ${hero}.` : `Ctrl+A selects your army; right-click enemies to attack. H = play as your ${hero}.`;
  if (g.civ[0].sky) return isTouch ? 'Tap the <b>Command Ship</b> for robots and new buildings, or a robot, then the ore.' : 'Click the <b>Command Ship</b> for robots and new buildings, or a robot, then right-click the ore.';
  return isTouch ? 'Tap a peasant, then a tree, bush or gold mine. Tap a building to train people.' : 'Click a peasant to gather and build, or a building to train people. Right-click gives orders.';
};

// ---------------- modes ----------------
function setupGame(mode, diff, civ = 'franks', enemyCiv, god, heroes) {
  if (!app.multi) online.cancel(); // (still waiting for a friend in the lobby? then nobody may drop into this game)
  const tut = mode === 'tutorial'; if (tut) { mode = 'skirmish'; diff = 0; }
  const mis = mode === 'campaign' ? MISSIONS[app.missionId || 0] : null; if (mis) { mode = 'skirmish'; civ = mis.me || (CIV_LIST.includes(civ) ? civ : app.cfg.civ); enemyCiv = mis.foe || (CIV_LIST.includes(enemyCiv) ? enemyCiv : undefined); }
  const sky = v => own(CIVS, v) && !!CIVS[v].sky, saga = mode === 'sky' || (mode === 'skirmish' && !tut && (sky(civ) || sky(enemyCiv))); // Skyfall: one side came from the stars (online, both may). For the engine it is a Skirmish
  if (saga) { mode = 'skirmish'; if (!sky(civ)) enemyCiv = 'skyborn'; } else { if (sky(civ)) civ = 'franks'; if (sky(enemyCiv)) enemyCiv = null; } SKYM.twin = sky(civ) && sky(enemyCiv);
  if (god === undefined) god = !!app.cfg.god && !tut && !mis; // God mode: never in the tutorial or campaign
  app.campaign = null; app.slot = null; stage?.strike(); stage = null;
  app.game?.fow?.dispose(); app.game?.rings?.dispose(); fx.pools.clear(); fx.clearZones(); champ.clear(); clutter.dispose();
  if (app.game?.field) for (const f of app.game.field.flags) f.mesh.removeFromParent();
  app.tut = null; document.getElementById('tutor').classList.add('hide');
  if (!own(CIVS, civ)) civ = 'franks';
  if (!own(CIVS, enemyCiv)) { const others = CIV_LIST.filter(c => c !== civ); enemyCiv = others[Math.floor(Math.random() * others.length)]; }
  figures.styles = [CIVS[civ].style, CIVS[enemyCiv].style];
  { const mine = CIV_COLOR[civ] || 'blue', his = CIV_COLOR[enemyCiv] || 'red', theirs = his === mine || ALIKE.has(mine + his) || ALIKE.has(his + mine) ? 'purple' : his;
    if (setTeamColors(mine, theirs)) figures.reset(); } // each people fights under its own colour: banners, shields, tabards, rings, minimap
  document.body.classList.toggle('sky', sky(civ)); useGoods(civ); drops?.clear(); drops = null;
  const g = new Game({ scene, figures, Q, mode, diff, civs: [civ, enemyCiv] }); if (saga) drops = new DropFX(app, g, scene, Q); app.drops = drops;
  app.game = g; g.bold = BOLD; g.toast = (m, s, at) => hud.toast(m, s, at); feel.reset(); app.story.close();
  g.god.on = !!god; godReset();
  { // which hero each side plays with: mine from the setup screen (the tutorial teaches the Commander); the computer brings the power hero of its people
    const ok = k => (HERO_KINDS.includes(k) ? k : 'own'), mine = tut ? 'hero' : ok(app.cfg.hero);
    g.heroKind = heroes ? heroes.map(ok) : [mine, tut || mis ? 'hero' : 'own']; }
  if (saga) loadSky(qLevel !== 'low').then(() => { if (app.game === g) { g.newModels(GM); g.refreshFigures(); } });
  if (god) loadLazy().then(() => { if (ANIM.lazy && !ANIM.rigs.mdragon) UD.dragon.jaw = undefined; app.game?.refreshFigures(); }); // the creatures' models (only God-mode games download them); the free dragon's jaws are elsewhere
  g.onEnd = res => { if (app.campaign && res === 'win') saveWon(app.campaign.id); app.end.over(res); session.ended(); feel.ended(res); lastLook(g, res); }; // (progress is kept at once: the page may be closed before the end screen is up)
  g.onSay = (id, at, kind) => app.story.say(id, at, kind); app.fell = [null, null]; const fell = o => { app.fell[o.team] = o; o.fellT = g.time; }; app.moments.clear(); g.big = (title, o) => app.moments.show(title, o); // (a line of the story: lines.js)
  g.onUnitDeath = u => {
    feel.death(u); if (u.d.hero || u.d.ship || mode === 'battle' || mode === 'survival') fell(u);
    if (app.settings.gore && bleeds(u)) { fx.blood(u.x, u.y + .8, u.z, 0, 0, 10); fx.pools.add(u.x, u.y, u.z, (u.d.horse ? 1.1 : .75) * (u.scale || 1)); }
    if (u.d.cls === 'siege') { for (let i = 0; i < 4; i++) fx.smoke(u.x, u.y + .8, u.z, .2, 1); app.shake(.2, u.x, u.z); } // a machine breaks up (its crash and dust: feel.js)
    if (app.sel.includes(u)) app.select(app.sel.filter(e => e !== u));
    if (pov.unit === u) { app.slow(.7, .3); app.pvh.fallen(u); }
  };
  g.onBear = (a, u) => { if (u.team !== 0) return; hud.ping(a.x, a.z, 'danger', false); if (performance.now() - (app.lastBear || 0) > 12000) { app.lastBear = performance.now(); feel.alert(a.x, a.z, 'danger', a.sp === 'wolf' ? 'Wolves are attacking your people! Send soldiers or run.' : a.sp === 'boar' ? 'A wild boar is charging your people!' : 'A bear is charging your people! Send soldiers or run.', 2, 3, false); sound.voice('troll', 'attack'); } };
  g.onAlert = (...a) => feel.alert(...a); // (x, z, kind, text, importance, seconds)
  g.onHit = (t, src, amt) => {
    feel.hit(t, src, amt); const y = t.y + 1.1 + (t.air || 0);
    if (app.mode === 'pov' && pov.unit) { // you feel it when you are hit (the red edges: povhud.js), and see what your own blows do
      if (src === pov.unit && t.kind) app.pvh.number(t, amt, src.lastMove === 'last' || src.lastMove === 'leap' || src.headAt === g.time || amt > src.d.dmg * 2.2);
      if (t === pov.unit) { app.shake(Math.min(.5, .2 + amt / 60)); app.pvh.src = src; app.buzz?.(amt > 14 ? 45 : 25); }
    }
    if (app.settings.gore && t.kind === 'unit' && bleeds(t)) { const dx = t.x - (src?.x ?? t.x), dz = t.z - (src?.z ?? t.z), l = Math.hypot(dx, dz) || 1; fx.blood(t.x, y, t.z, dx / l, dz / l, Math.min(14, 3 + amt / 3 | 0)); if (amt > 12 && Math.random() < .5) fx.pools.add(t.x + dx / l * .6, t.y, t.z + dz / l * .6, .3); }
  };
  g.onShoot = (src, kind, f, t) => {
    if (src.team && t?.team !== 0 && feel.unseen(src.x, src.z)) return; // (nobody hears what the fog of war hides)
    if (kind === 'tracer' && f) { drops?.burst(src, f, t); return; } // rifles and sentry guns
    if (kind === 'fire' && src.d.flame && f) { drops?.flame(src, f, t); return; } // the Scorcher's two jets
    if (kind === 'rocket' && f) { fx.muzzle(f.x, f.y, f.z, -Math.sin(src.yaw), -Math.cos(src.yaw)); app.sfx('missile', f.x, f.z, 1); return; }
    if (kind === 'fire' && f && t) { fx.breath(f.x, f.y, f.z, t.x, (t.y ?? f.y - 6) + 1 + (t.air || 0), t.z); app.sfx('breath', src.x, src.z, .6); if (src.type === 'dragon' && src.team === 0 && Math.random() < .5) sound.voice('dragon', 'attack'); return; } // dragon / fire-ship fire (and a roar)
    if (kind === 'cannon') app.shake(.2, src.x, src.z);
    if (kind === 'cannon' && f && !src.d.ship) { fx.muzzle(f.x, f.y, f.z, Math.sin(src.yaw), Math.cos(src.yaw)); app.sfx('cannon', f.x, f.z, 1); return; } // bombard: flash and smoke from the muzzle
    if (kind === 'cannon' && f) { fx.muzzle(f.x, f.y, f.z, Math.sign((t.x - src.x) * Math.cos(src.yaw) - (t.z - src.z) * Math.sin(src.yaw)) * Math.cos(src.yaw), Math.sign((t.x - src.x) * Math.cos(src.yaw) - (t.z - src.z) * Math.sin(src.yaw)) * -Math.sin(src.yaw)); app.sfx('cannon', f.x, f.z, 1); return; } // BOOM: flash and smoke from the gun port
    if (kind === 'pulse' && f) { const l = Math.hypot(t.x - f.x, t.z - f.z) || 1; app.shake(.1, src.x, src.z); if (!(src === pov.unit && pov.first)) fx.pulse(f.x, f.y, f.z, (t.x - f.x) / l, (t.z - f.z) / l); app.sfx('pulse', f.x, f.z, 1); return; }
    if (kind === 'magic') { app.sfx('zap', src.x, src.z, .7); if (f) fx.trail(f.x, f.y, f.z); return; }
    if (kind === 'stone') app.sfx('thud', src.x, src.z, .6); else if (Math.random() < .5) app.sfx('arrow', src.x, src.z, .5);
  };
  g.onTrail = (kind, p, was) => kind === 'pulse' ? fx.pulseTrail(p, was) : kind === 'rocket' ? drops?.wake(p, was) : fx.trail(p.x, p.y, p.z, kind === 'fireball');
  g.onSplash = (x, z, kind, y) => { if (kind === 'rocket') { drops?.burstAt(x, Math.max(Math.max(heightAt(x, z), WL) + .3, y ?? 0), z); return; } if (kind === 'fire' && drops) return; if (kind === 'pulse') { const h = Math.max(heightAt(x, z), WL); app.shake(.3, x, z); fx.surge(x, Math.max(h + .5, y ?? 0), z, h); app.sfx('surge', x, z, 1); return; } app.shake(kind === 'fireball' ? .45 : kind === 'cannon' ? .35 : .25, x, z); if (kind === 'fireball') { const h = Math.max(heightAt(x, z), WL); fx.blast(x, h, z); fx.ring(x, h, z); fx.waves.add(x, h, z, 4.6, 0xff7a1e, .6); app.sfx('boom', x, z, 1); return; } const h = heightAt(x, z); if (h < WL) { fx.splash(x, WL, z, kind === 'cannon' ? 26 : 16); app.sfx('splash', x, z); } else { fx.dust(x, h, z, 14, 2.2); app.sfx('stone', x, z); } if (kind === 'cannon' && h >= WL) { fx.sparks(x, h + .4, z, 6); for (let i = 0; i < 3; i++) fx.smoke(x, h + .3, z, .2, 1); } };
  g.onDestroyed = b => { if (!b.d.wall || b.d.gate) fell(b); fx.ruins.fall(b, g.time - (b.hitT ?? -99) < 8, g.look(b.team)); feel.down(b); app.shake(b.d.walk ? 0 : .12 + b.size * .05, b.x, b.z); };
  g.onDeposit = (u, b, rt, n) => { if (u.team === 0 && n > 0) hud.float(b.x, b.y + (b.size || 2) * .9 + 1, b.z, rt, n, b.id); };
  g.onBuilt = b => { if (b.d.sky) { if (b.team === 0) setTimeout(() => app.sfx('chime'), 500); return; } fx.dust(b.x, b.y, b.z, 16, b.size * .6); if (b.team === 0) { if (b.d.wall && !b.d.gate) app.sfx('knock', b.x, b.z); else app.sfx('chime'); } };
  g.onWork = (u, kind) => { if (kind && kind !== 'dig' && !feel.unseen(u.x, u.z)) app.sfx(kind, u.x, u.z, .45); };
  g.onTrained = u => feel.trained(u); g.onHeal = u => feel.healed(u); g.onRefuse = () => feel.refuse();
  g.onTech = (team, key) => {
    const t = TECH[key]; if (!g.time) return; // (what a mission or Castle mode starts with is no news)
    const an = ageNames(g.civKeys[team])[t.toAge];
    if (team === 0) { if (t.toAge) { hud.prep(); const hall = g.blds.find(b => b.alive && b.team === 0 && b.type === 'hall'); app.moments.show(an, { sub: 'New: ' + (/Unlocks (?:the )?(.*)/.exec(t.desc)?.[1] || 'buildings, units and upgrades') + '.', pic: 'b:hall', secs: 4.5, sfx: 'fanfare' });
      for (const b of g.blds) if (b.alive && b.team === 0) fx.dust(b.x, b.y, b.z, 6, b.size * .5); if (hall) for (let i = 0; i < 26; i++) { const w = i / 26 * 6.283, r = hall.size * (.45 + .2 * Math.random()); setTimeout(() => app.game === g && fx.glints(hall.x + Math.cos(w) * r, hall.y + Math.random() * 3, hall.z + Math.sin(w) * r, 3), i * 45); } } else { app.toast(`${t.name} researched.`, 2.5); app.sfx('chime'); } }
    else if (t.toAge) app.toast(`The enemy has reached ${g.civ[team].sky ? '' : 'the '}${an}.`, 3);
  };
  g.onZone = z => { if (!feel.unseen(z.x, z.z)) if (z.kind === 'arrows') champ.rain(z); else fx.zone(z); };
  g.onBlock = t => { t.blockHitT = g.time; if (g.time - (t.blockFx ?? -9) < .25) return; t.blockFx = g.time; if (t === pov.unit) { app.shake(.18); app.buzz?.(18); } fx.sparks(t.x + Math.sin(t.yaw) * .5, t.y + 1.2, t.z + Math.cos(t.yaw) * .5, 7); app.sfx('clang', t.x, t.z, .9); };
  // fighting by hand (duel.js): the sound of the swing, the weight of the hit, and a word when you dodge or parry
  g.onPose = (u, o, dt) => pov.pose(u, o, dt); g.muzzle = u => pov.muzzle(u);
  g.onBlow = (u, m, wind) => { if (m === 'shot' || m === 'heal') return; setTimeout(() => { if (u.alive) app.sfx(m === 'cut' ? 'swing' : m === 'kick' ? 'dodge' : 'heavy', u.x, u.z, .75); }, Math.max(0, wind - .13) * 1000); };
  g.onLand = (u, hits, m) => {
    if (m === 'kick' && hits.length) app.sfx('kick', u.x, u.z, .9); if (u !== pov.unit) return; const big = m === 'last' || m === 'leap'; if (!hits.length) return;
    app.pvh.tick(); app.buzz?.(big ? 30 : 14); app.shake(big ? .4 : m === 'kick' ? .3 : .18); app.slow(big ? .1 : .05); if (big) fx.dust(hits[0].x, hits[0].y ?? u.y, hits[0].z, 6, .8);
  };
  g.onParry = (t, src) => { fx.sparks(t.x + Math.sin(t.yaw) * .7, t.y + 1.35, t.z + Math.cos(t.yaw) * .7, 16); app.sfx('parry', t.x, t.z, 1); if (t === pov.unit) { app.pvh.word('Parried!'); app.slow(.38, .28); app.shake(.3); app.buzz?.(40); } };
  g.onHead = (src, t) => { if (src !== pov.unit) return; src.headAt = g.time; app.pvh.word('Headshot!'); app.buzz?.(30); };
  g.onEvade = t => { if (t === pov.unit && g.time - (t.evT ?? -9) > .5) { t.evT = g.time; app.pvh.word('Dodged', 'cold'); } };
  g.onDodge = u => { app.sfx('dodge', u.x, u.z, .7); fx.dust(u.x, u.y, u.z, 5, .6); };
  g.onCast = (u, k, wind) => { if (u.d.champ) champ.cast(u, k, wind); else if (u.d.abil) app.sfx('ready', u.x, u.z, .6); else if (u.d.magic) app.sfx('cast', u.x, u.z, .8); else setTimeout(() => app.sfx('heavy', u.x, u.z, .8), Math.max(0, wind - .15) * 1000); };
  g.onRush = (u, o) => { if (!o || u.fowHidden) return; fx.sparks(o.x, o.y + 1.1, o.z, 7); app.sfx(u.dash?.k === 'ember' ? 'swing' : 'thud', o.x, o.z, .9); if (u === pov.unit) { app.pvh.tick(); app.buzz?.(18); app.shake(.2); } };
  g.onAbility = (u, k) => {
    if (u.d.champ) { if (!u.fowHidden) champ.show(u, k); return; }
    if (k === 'spin') { fx.waves.add(u.x, u.y, u.z, 4.2, 0xffc24a, .5, .9); fx.dust(u.x, u.y, u.z, 16, 3); fx.sparks(u.x, u.y + 1.1, u.z, 10); app.sfx('clang', u.x, u.z, 1); setTimeout(() => app.sfx('clang', u.x, u.z, .8), 180); }
    if (k === 'slam') { const p = u.slamAt || u; app.shake(.6, p.x, p.z); fx.waves.add(p.x, u.y, p.z, 5.5, 0xff9a2e, .6); fx.waves.add(p.x, u.y, p.z, 3, 0xffd98a, .8, .7); fx.dust(p.x, u.y, p.z, 24, 3.5, [.5, .44, .36]); fx.sparks(p.x, u.y + .3, p.z, 12); app.sfx('stone', p.x, p.z, 1); }
    if (k === 'spear') app.sfx('arrow', u.x, u.z, 1);
    if (k === 'fireball') app.sfx('whoosh', u.x, u.z, 1);
    if (k === 'frost') { fx.frost(u.x, u.y, u.z, 5); fx.waves.add(u.x, u.y, u.z, 7, 0x4fc3ff, .7); app.sfx('freeze', u.x, u.z, 1); for (const o of g.units) if (o.frozenT > g.time && Math.hypot(o.x - u.x, o.z - u.z) < 6.5) fx.ice(o.x, o.y, o.z); }
    if (k === 'stasis') { drops?.stasis(u.x, u.z); app.sfx('stasis', u.x, u.z, 1); }
    if (k === 'chain' && u.boltPts) { fx.lightning(u.boltPts); for (const [x, y, z] of u.boltPts.slice(1)) fx.waves.add(x, y - .9, z, 1.6, 0x6fc4ff, .4); app.sfx('crack', u.x, u.z, 1); }
    if (u.team === 0) { const say = { spin: 'Whirlwind!', slam: 'Earthshaker! Enemies around the blow are stunned.', frost: 'Frost Nova! Enemies nearby are frozen.', chain: 'Chain Lightning!', stasis: 'Stasis Field! Time stands still around you.', strike: 'Orbital Strike! Keep clear of the light.' }[k]; if (say) app.toast(say, 1.6); }
  };
  g.onPromote = u => { if (u.team === 0) app.sfx('chime', u.x, u.z, .7); };
  g.onCharge = (u, e) => { fx.dust(e.x, e.y, e.z, 8, .8); app.sfx('thud', e.x, e.z, 1); };
  g.onHero = h => feel.alert(h.x, h.z, 'good', '', 3); // your hero is back (the view stays where you are working; the message leads to him)
  const [B0] = BASES;
  if (mode === 'battle') {
    const army = (team, cx, cz, mul) => {
      const s = team === 0 ? 1 : -1, uq = g.civ[team].unique.type;
      const rows = [['knight', 3], ['lightcav', 3], [uq, 5], ['sword', 8], ['spear', 7], ['archer', 6], ['crossbow', 4], ['horsearcher', 2], ['catapult', 1]];
      // ranks run along the line x+z = const, facing the enemy
      rows.forEach(([type, n0], r) => {
        const n = Math.round(n0 * mul);
        for (let i = 0; i < n; i++) { const along = (i - (n - 1) / 2) * 1.15, back = r * 1.4; g.spawnUnit(team, type, cx + (along - back * s) * .707, cz + (along + back * s) * .707); }
      });
    };
    const cx = FIELD.x - 64, cz = FIELD.z - 64; // the battlefield (the middle of the map, or by a corner on the sea map)
    army(0, cx + 46, cz + 82, 1); army(1, cx + 82, cz + 46, [.75, 1, 1.3][diff]);
    g.hero = g.spawnUnit(0, g.heroType(0), cx + 40, cz + 88); g.spawnUnit(1, g.heroType(1), cx + 88, cz + 40);
    for (const u of g.units) u.yaw = u.team === 0 ? Math.PI * .75 : -Math.PI * .25;
    g.field = new Field(g, scene, [130, [90, 130, 150][diff]]);
    rts.lookAt(cx + 45, cz + 83); rts.dist = rts.distT = 40;
  } else {
    const HS = BD.hall.size, hh = HS >> 1, down = t => arrive(g, t, t ? SIZE - B0.x - BD.lander.size + (BD.lander.size >> 1) : B0.x - (BD.lander.size >> 1), t ? SIZE - B0.z - BD.lander.size + (BD.lander.size >> 1) : B0.z - (BD.lander.size >> 1)), ho = HS / 2 + 1.5; // the Town Hall sits centred on the town's spot; the first people stand just outside it
    const hall = g.civ[0].sky ? down(0) : g.placeBuilding(0, 'hall', B0.x - hh, B0.z - hh, true);
    // every game starts with one villager standing by the Town Hall: what to do first (and how many more to train) is up to the player
    // (on the side the first view shows, clear of the roof: see rts.yaw below)
    if (!g.civ[0].sky) { g.spawnUnit(0, 'peasant', hall.x + ho + 1.7, hall.z - 1.2); g.hero = g.spawnUnit(0, g.heroType(0), hall.x + ho + 2.1, hall.z + 1.6); } // (the Skyborn's come down with their ship)
    if (g.civ[1].sky) down(1);
    else if (mode === 'skirmish' || mode === 'castle') {
      const eh = g.placeBuilding(1, 'hall', SIZE - B0.x - HS + hh, SIZE - B0.z - HS + hh, true);
      g.spawnUnit(1, 'peasant', eh.x - ho - 1.7, eh.z + 1.2); // the enemy starts the same way
      g.spawnUnit(1, g.heroType(1), eh.x - ho - 2.1, eh.z - 1.6);
      if (mode === 'castle') { // a head start: Bronze Age and more resources, so the race to the Castle is on
        for (const t of [0, 1]) { g.applyTech(t, 'feudal'); Object.assign(g.T[t], { f: 700, w: 700, g: 450, s: 450 }); }
      }
    } else {
      Object.assign(g.T[0], { f: 300, w: 350, g: 150, age: 1 }); g.refreshLooks(0); figures.setAge(0, 1);
      for (let i = 0; i < 3; i++) g.spawnUnit(0, 'sword', hall.x + 6 + i, hall.z - 6);
      for (let i = 0; i < 2; i++) g.spawnUnit(0, 'archer', hall.x + 5 + i, hall.z - 7.5);
    }
    rts.lookAt(hall.x + 6, hall.z - 6); rts.dist = rts.distT = 30;
  }
  g.recount();
  app.ai = g.civ[1].sky ? new SkyAI(g, 1) : new AI(g, 1); app.end.begin(g);
  g.cycle = app.settings.cycle !== false && !tut; // the tutorial stays sunny
  inkMap(true); g.fow = new FogOfWar(g, mode !== 'battle' && (!!app.multi || app.settings.fog !== false), resources); // (online both players have fog, whatever their settings)
  if (tut) { g.tutorial = true; app.ai.nextAttack = 1e9; app.tut = new Tutorial(app); }
  if (mis) { app.campaign = { id: app.missionId || 0 }; g.mission = mis; mis.setup(g, app); shoo(g); g.recount(); } // (its story and goals: goals.js)
  rts.yaw = rts.home = -Math.PI / 4; rts.pitch = .92; rts.yawGoal = null; rts.vel.x = rts.vel.y = 0; // (the title screen's camera flies low)
  app.mode = 'rts'; app.select([]); groups.clear();
  pace.fresh(); setTimeout(() => { if (app.game === g) hud.prep(); }, 1500);
  $('title').classList.add('hide'); $('home').classList.add('hide'); $('hud').classList.remove('hide');
  for (const k of 'fwgs') $('r' + k).parentElement.classList.toggle('hide', mode === 'battle' || (!!g.civ[0].sky && 'ws'.includes(k))); // (nothing to pay for in a battle)
  if (!tut && !mis && !app.opening) app.moments.begin([[g.civ[0].name, SIDE[0].dot], [' against '], [g.civ[1].name, SIDE[1].dot]], { secs: 4.6, sub: app.multi ? `Your friend leads the ${g.civ[1].name}. Destroy their ${g.bd(1, 'hall').name}!`
    : saga ? (g.civ[0].sky ? 'Your ship is coming down. Destroy the enemy Town Hall!' : 'Something is falling from the sky, far beyond the hills. Destroy their Command Ship!') : { skirmish: 'Raise an army and destroy the enemy Town Hall!', castle: 'Reach the Castle Age, build a Castle and hold it for 5:00!', battle: 'Hold all three banners, or wipe out the enemy army!', survival: 'Ten waves of raiders are coming for your town. Build and hold out!' }[mode] });
  if (!app.opening) session.begun(app.multi ? null : tut ? 'tut' : mis ? 'mission' : 'solo'); // from now on a reload comes back to this game
}
let drops = null; // buildings on their way down, their beacons, beams and turning parts (dropfx.js)
/** The match is decided: the camera looks at what decided it, then the page with the results. */
function lastLook(g, res) {
  const win = res === 'win', t = win ? 1 : 0, own = (type, team) => g.blds.find(b => b.alive && b.team === team && b.type === type); let at = app.fell[t]; if (!win && at && g.time - at.fellT > 12) at = null; // (a mission can be lost for other reasons)
  if (g.mode === 'castle' && g.castleHold?.[1 - t] >= CASTLE_HOLD) at = own('castle', 1 - t) || at; else if (g.field?.broken === t) at = g.field.flags[1]; else if (g.T[t].hallLost && at?.type !== 'hall') at = feel.fell || at;
  app.moments.clear(); app.story.finish(at, () => showEnd(res), [win ? 'Victory' : 'Defeat', why(g, win, Math.max(1, app.ai?.wave | 0)), !win]);
}
/** The page after a match, a moment after it is decided. */
function showEnd(res) {
  session.ended(); // (an online match leaves the game behind "Continue" alone)
  if (app.mode === 'pov') exitPOV();
  app.end.show(res); // (why, the numbers, stars or a tip, what next: summary.js)
}
const reloadTo = hash => session.go(hash);
const onMap = (id, seed) => `&map=${id},${seed || 1}`; // (the map is built while the page loads: world.js reads it from the address)
const misHash = (i, civ, diff) => `mission=${i},${CIV_LIST.includes(civ) ? civ : app.cfg.civ},${diff}${onMap(MISSIONS[i].map)}`;
/** The address that starts this same game again. */
const playHash = (diff = app.game.diff) => { const g = app.game; return app.campaign ? misHash(app.campaign.id, g.civKeys[0], diff) : `play=${g.tutorial ? 'tutorial' : g.sky ? 'sky' : g.mode},${diff},${g.civKeys[0]},${g.civKeys[1]}${onMap(MAP.id, MAP.seed)}&god=${g.god.on ? 1 : 0}&hero=${g.heroType(0)}`; };
app.end = new Summary(app, { again: d => reloadTo(playHash(d)), mission: (i, d) => reloadTo(misHash(i, app.game.civKeys[0], d)) });
app.toMission = i => { session.ended(); reloadTo(misHash(i, app.game?.civKeys[0] || app.cfg.civ, 0)); }; // (from the end of the tutorial: a newcomer starts on Squire)
function startMission(i, civ) {
  const m = MISSIONS[i]; if (!m) return;
  if (m.map !== MAP.id) { reloadTo(misHash(i, civ, app.cfg.diff)); return; }
  app.missionId = i; setupGame('campaign', app.cfg.diff, civ);
}

// ---------------- 1st/3rd person ----------------
function enterPOV(unit) {
  if (!unit || !unit.alive) return;
  const at = unit.boarded, sh = at?.d?.ship && at.alive && at.cargo.includes(unit) && !at.possessed ? at : null; // aboard a ship: up on deck, to the helm
  if (at && !sh) { app.toast((at.d.sky && !at.built) || (app.game.puppet && app.game.blds.some(b => b.alive && !b.team && !b.built && b.type === 'hall')) ? 'Your ship is still on its way down.' : `Your ${unit.d.name} is inside: let him out first.`, 2.5); return; }
  if (sh) { sh.cargo.splice(sh.cargo.indexOf(unit), 1); unit.boarded = null; }
  rts.cancel(); if (app.pending) app.cancelPending();
  app.mode = 'pov'; pov.enter(unit); app.pvh.enter(unit); if (sh) pov.board(sh);
  if (!app.tut || app.tut.done) app.toast(`You are now playing as ${unit.d.hero ? 'your ' + unit.d.name : (/^[AEIOU]/.test(unit.d.name) ? 'an ' : 'a ') + unit.d.name}.`, 2.5);
}
function exitPOV() {
  if (app.mode !== 'pov') return; const u = pov.unit; pov.leave(); app.mode = 'rts'; app.pvh.leave();
  if (u) rts.lookAt(u.x, u.z);
}
Object.assign(app, { enterPOV, exitPOV, setPause: v => setPause(v) });
const session = initSession(app, { setupGame, exitPOV, applySettings, setPause: v => setPause(v), showHome: () => showHome(), godShow: d => godShow(d) }); // saved games, full screen, the Back gesture (session.js)
const FOV0 = camera.fov; // the lens of the command view; the hero view has a wider one (0 = back to the command view's)
app.setFov = v => { v = v || FOV0; if (Math.abs(camera.fov - v) < .04) return; camera.fov = v; camera.updateProjectionMatrix(); fx.setScale(innerHeight * renderer.getPixelRatio() / (2 * Math.tan(v * Math.PI / 360))); };
// weight: time holds its breath for a blink when a heavy blow lands (not in online games, where both clocks must agree)
let slowT = 0, slowK = 1; app.slow = (secs, k = .05) => { if (app.multi) { pov.fig?.bite(secs); return; } if (secs > slowT) { slowT = secs; slowK = k; } };
app.onStep = (u, foot) => { if (app.mode !== 'pov' || u.onShip) return; app.sfx(u.d.horse ? 'hoof' : 'step', u.x, u.z, Math.min(.5, .12 + u.speedNow * .05)); if (u.speedNow > 5) fx.dust(u.x, u.y, u.z, u.d.horse ? 4 : 2, .5); };

const rideTarget = () => app.sel.find(e => e.kind === 'unit' && e.team === 0 && e.alive) || (app.game.hero?.alive ? app.game.hero : null);

// ---------------- buttons ----------------
const onBtn = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); fn(); });
for (const el of document.querySelectorAll('#hud .btn, #pov .btn, #bottom, #top')) el.addEventListener('pointerdown', e => e.stopPropagation());
onBtn('bAll', () => { // your fighting troops on land (healers march along); your warships if nobody is on land. Fishing boats and transports are left alone
  const own = app.game.units.filter(u => u.alive && u.team === 0 && u.type !== 'peasant' && !u.possessed && !u.boarded && (u.d.dmg > 0 || u.d.heal) && !u.d.fisher), land = own.filter(u => !u.d.ship), l = land.length ? land : own;
  if (l.length) app.select(l); else app.toast(app.game.civ[0].sky ? 'You have no troops yet: call down a Drop Bay and train some there.' : 'You have no soldiers yet: train some at a Barracks.', 2.5);
});
let idleIx = 0;
function selectIdle() {
  const idle = hud.idle();
  if (!idle.length) { app.toast(`No idle ${hud.folk()}.`, 2); return; }
  const u = idle[idleIx++ % idle.length]; app.select([u]); rts.lookAt(u.x, u.z);
}
onBtn('bIdle', selectIdle);
onBtn('bClose', () => { app.back(); hud.updateSel(); });
onBtn('bRotL', () => rts.rotateBy(Math.PI / 4));
onBtn('bRotR', () => rts.rotateBy(-Math.PI / 4));
onBtn('bNorth', () => rts.resetView());
for (const id of ['bRotL', 'bRotR', 'bNorth']) $(id).addEventListener('pointerdown', e => e.stopPropagation());
onBtn('bBox', () => { rts.setBoxMode(!rts.boxMode); app.toast(rts.boxMode ? 'Drag a box around your troops.' : 'Dragging moves the map again.', 2.5); });
if (!isTouch) $('bBox').classList.add('hide');
onBtn('bRide', () => { const u = rideTarget(); if (u) enterPOV(u); else app.toast('Select one of your units first.', 2); });
onBtn('bLead', () => { if (app.game.hero?.alive) enterPOV(app.game.hero); else app.toast(`Your ${UD[app.game.heroType(0)].name} will return soon.`, 2); });
/** Use a hero's special attack, saying why when it can't. */
app.useAbility = (u, k, mark) => {
  if (app.game.useAbility(u, k, mark)) return true;
  app.toast(app.game.abilityLeft(u, k) > 0 ? `Recharging: ${Math.ceil(app.game.abilityLeft(u, k))}s` : u.stunT > app.game.time ? 'Stunned!' : `No enemy close enough for ${ABIL[k].name}.`, 1.2); return false;
};
onBtn('bPause', () => setPause(true));
onBtn('bMap', () => { app.settings.mapOff = !app.settings.mapOff; applySettings(); });
$('miniw').addEventListener('pointerdown', e => e.stopPropagation());
onBtn('bResume', () => { goFullscreen(); setPause(false); });
session.sure('bRestart', () => { if (app.slot === 'online') session.replace('solo', () => reloadTo(playHash())); else reloadTo(playHash()); });
session.sure('bQuit', () => (app.multi ? online.leave() : session.toMenu()), () => app.multi || !app.kept); // (a game that can't be kept is not left by a slip of the thumb)
onBtn('bReplay', () => { if (app.multi) online.again(true); else reloadTo(playHash()); });
onBtn('bNext', () => app.end.next[1]()); onBtn('bEase', () => app.end.ease[1]());
onBtn('bMenu', () => reloadTo(''));
onBtn('bLook', () => $('end').classList.add('hide'));
onBtn('bFs', () => session.toggleFull());
onBtn('bSound', () => { $('bSound').textContent = sound.toggle() ? 'Sound: on' : 'Sound: off'; });
$('bSound').textContent = sound.on ? 'Sound: on' : 'Sound: off';
function setPause(v) { // (online the battle goes on behind the menu)
  app.paused = v && !app.multi; if (v && document.pointerLockElement) document.exitPointerLock(); if (v) online.menu(); sound.setPaused(app.paused); $('pause').classList.toggle('hide', !v); for (const e of $('toasts').children) e.classList.toggle('wait', !!v); if (!v) return; // (messages from the battle wait behind the menu)
  $('pauseV').textContent = 'v' + VERSION; app.kept = !!app.multi || !!session.keep(); $('pauseS').textContent = app.multi ? 'The battle goes on while this menu is open.' : app.kept ? 'Your game is saved. In the main menu, Continue brings it back.' : 'This one is not saved: if you leave, it starts again from the beginning.';
}
const goFullscreen = () => session.full(); // (phones only; not when the player has switched it off)

new Turn(app, () => { if (!document.fullscreenElement) goFullscreen(); else screen.orientation?.lock?.('landscape').catch(() => {}); });

// title menu
const modesEl = $('modes');
for (const [k, m] of Object.entries(MODES)) { const b = document.createElement('button'); b.className = 'btn tile'; b.dataset.mode = k; b.innerHTML = '<span class="nm"></span>'; b.lastChild.textContent = m.name; modesEl.appendChild(b); }
const civsEl = $('civs');
for (const k of ['skyborn', ...CIV_LIST]) { const star = !!CIVS[k].sky, b = document.createElement('button'); b.className = 'btn tile'; b.dataset.civ = k; b.innerHTML = '<span class="nm"></span>'; b.lastChild.textContent = CIVS[k].name; b.title = star ? CIVS[k].motto : 'Unique unit: ' + UD[CIVS[k].unique.type].name; civsEl.appendChild(b); b.addEventListener('click', () => { if (app.cfg.mode === 'sky') app.cfg.sky = star; else if (app.cfg.mode === 'online') app.cfg.osky = star; if (!star) app.cfg.civ = k; refreshMenu(); try { localStorage.setItem('bf.cfg', JSON.stringify(app.cfg)); } catch { /* ignore */ } }); } // (kept at once: an online match may load the page for another map)
for (const b of document.querySelectorAll('[data-civ]')) b.style.setProperty('--sw', '#' + COLORS[CIV_COLOR[b.dataset.civ]].c.toString(16).padStart(6, '0')); // each people's colour
/** Whom you play: in the Skyfall mode and online it may be the Skyborn. */
const playAs = () => (app.cfg.mode === 'campaign' ? MISSIONS[app.cfg.mission]?.me || app.cfg.civ : (app.cfg.mode === 'sky' && app.cfg.sky !== false) || (app.cfg.mode === 'online' && app.cfg.osky) ? 'skyborn' : app.cfg.civ);
function refreshMenu() {
  if (!CIV_LIST.includes(app.cfg.civ)) app.cfg.civ = 'franks';
  const camp = app.cfg.mode === 'campaign'; if (camp && !(MISSIONS[app.cfg.mission] && isOpen(app.cfg.mission))) app.cfg.mission = nextIn(chapterOf(app.cfg.mission | 0));
  const me = playAs(), c = CIVS[me];
  for (const b of document.querySelectorAll('[data-civ]')) { b.classList.toggle('on', b.dataset.civ === me); const star = !!CIVS[b.dataset.civ].sky, only = app.cfg.mode === 'campaign' && !!c.sky; b.classList.toggle('hide', star ? !only && app.cfg.mode !== 'sky' && app.cfg.mode !== 'online' : only); } // (some missions put you at the head of the Skyborn)
  $('civInfo').innerHTML = (c.sky ? c.motto : `${c.motto} Unique: <b>${UD[c.unique.type].name}</b>`) + '<br>' + c.pros.map(p => `<span class="pro">+ ${p}</span>`).join(' · ') + ' · ' + c.cons.map(p => `<span class="con">− ${p}</span>`).join(' · ');
  for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('on', b.dataset.mode === app.cfg.mode);
  $('godRow').classList.toggle('hide', app.cfg.mode === 'campaign' || app.cfg.mode === 'tutorial'); $('godOn').checked = !!app.cfg.god;
  for (const b of document.querySelectorAll('[data-d]')) b.classList.toggle('on', +b.dataset.d === app.cfg.diff);
  const dk = app.cfg.diff, dm = app.cfg.mode; $('diffDesc').textContent = dm === 'survival' ? `The first wave has ${waveSize(dk, 1)} soldiers, the tenth and last ${waveSize(dk, 10)}.` : DIFF[dk][{ battle: 'field', campaign: 'quest' }[dm] || 'desc'];
  for (const b of document.querySelectorAll('[data-hero]')) b.classList.toggle('on', b.dataset.hero === app.cfg.hero);
  { const q = UD[CIVS[app.cfg.civ].champ], t = document.querySelector('[data-hero=own]'); t.querySelector('b').textContent = q.name; t.querySelector('small').textContent = q.motto; } // (the power hero of the people chosen)
  $('heroes').classList.toggle('hide', app.cfg.mode === 'tutorial' || !!c.sky);
  for (const b of document.querySelectorAll('[data-q]')) b.classList.toggle('on', b.dataset.q === qLevel);
  $('modeDesc').textContent = MODES[app.cfg.mode].desc;
  const dry = app.cfg.mode === 'sky' || (app.cfg.mode === 'online' && app.cfg.osky); if (dry && app.cfg.map === 'sea') app.cfg.map = 'riverlands'; // (no ships in Skyfall)
  for (const b of document.querySelectorAll('[data-map]')) b.classList.toggle('hide', dry && b.dataset.map === 'sea');
  for (const b of document.querySelectorAll('[data-map]')) b.classList.toggle('on', b.dataset.map === (app.cfg.map || 'riverlands'));
  $('mapDesc').textContent = MAP_LIST[app.cfg.map || 'riverlands'].desc.replace(dry ? / Docks[^.]*\./ : '', ''); $('maps').classList.toggle('four', dry);
  for (const b of document.querySelectorAll('[data-hero]')) hang(b, `${b.dataset.hero}_${app.cfg.civ}`);
  if (app.cfg.mode !== 'tutorial') backdrop(camp ? 'camp' + chapterOf(app.cfg.mission) : app.cfg.mode);
  const onl = app.cfg.mode === 'online'; $('online').classList.toggle('hide', !onl); $('bStart').classList.toggle('hide', onl); $('diffSec').classList.toggle('hide', onl);
  $('misSec').classList.toggle('hide', !camp); $('mapSec').classList.toggle('hide', camp);
  document.querySelector('.setup').classList.toggle('camp', camp); $('chaps').classList.toggle('hide', !camp); if (camp) { showMissions(app.cfg.mission); $('modeDesc').textContent = MISSIONS[app.cfg.mission].brief; }
  const hero = app.cfg.mode === 'tutorial' ? null : UD[c.hero || (app.cfg.hero === 'own' ? c.champ : app.cfg.hero)].name; // one line under the choices: what you're about to play
  $('setupSum').textContent = [camp ? MISSIONS[app.cfg.mission]?.name : MODES[app.cfg.mode].name, camp ? null : MAP_LIST[app.cfg.map || 'riverlands'].name, c.name, hero, onl ? null : DIFF[dk].name + ' enemy'].filter(Boolean).join(' · ');
}
try { app.cfg = cleanCfg(JSON.parse(localStorage.getItem('bf.cfg') || 'null')); } catch { /* unreadable: the usual choices */ }
missionCards(app, i => { app.cfg.mission = i; refreshMenu(); });
for (const [k, m] of Object.entries(MAP_LIST)) { const b = document.createElement('button'); b.className = 'btn tile'; b.dataset.map = k; b.innerHTML = '<span class="nm"></span>'; b.lastChild.textContent = m.name; $('maps').appendChild(b); b.addEventListener('click', () => { app.cfg.map = k; refreshMenu(); }); }
for (const b of document.querySelectorAll('[data-mode]')) b.addEventListener('click', () => { app.cfg.mode = b.dataset.mode; refreshMenu(); });
for (const b of document.querySelectorAll('[data-d]')) b.addEventListener('click', () => { app.cfg.diff = +b.dataset.d; refreshMenu(); });
for (const b of document.querySelectorAll('[data-hero]')) b.addEventListener('click', () => { app.cfg.hero = b.dataset.hero; refreshMenu(); try { localStorage.setItem('bf.cfg', JSON.stringify(app.cfg)); } catch { /* ignore */ } { const q = UD[CIVS[app.cfg.civ].champ]; app.toast?.(b.dataset.hero === 'own' ? `${q.name}: ${q.desc}.` : b.dataset.hero === 'wizard' ? 'Wizard: magic bolts, Fireball, Frost Nova and Chain Lightning, but only about half the Commander\'s health.' : 'Commander: a heavily armoured great-sword fighter with Whirlwind, Earthshaker and Spear Throw.', 4); } });
for (const b of document.querySelectorAll('[data-q]')) b.addEventListener('click', () => {
  const no = why => app.ask('The graphics can\'t be changed now', why, [['OK', null, 'go']]), store = 'This browser stores nothing (a private window, or no space left), so ';
  if (b.dataset.q === qLevel) return; if (app.multi) return no('It reloads the page. You can do it after the match.');
  if (session.keep() === null) return no(store + 'your game would be lost.');
  try { localStorage.setItem('bf.quality', b.dataset.q); localStorage.setItem('bf.cfg', JSON.stringify(app.cfg)); } catch { return no(store + 'it would forget the choice at once.'); }
  reloadTo(''); // (a running game comes back by itself, with the new graphics)
});
onBtn('bTutSkip', () => app.tut?.skip());
app.loadSky = () => loadSky(qLevel !== 'low'); const help = new Help(app); onBtn('bHelp', () => help.open()); onBtn('bHelp2', () => help.open());
// ---------------- main menu → setup ----------------
/** The title page's paintings; once they hang, the setup page's are fetched, so that it opens with its pictures. */
function homeArt() {
  stands(app.cfg.civ, app.cfg.hero); for (const [id, n] of [['bContinue', 'on'], ['hPlay', 'play'], ['hCamp', 'camp'], ['hOnline', 'online'], ['hTut', 'learn']]) hang($(id), 'go_' + n);
  setTimeout(() => { if (app.game || homeArt.done) return; homeArt.done = true; ahead(['back_' + (SOLO.includes(app.cfg.mode) ? app.cfg.mode : 'skirmish'), ...SOLO.map(m => 'mode_' + m), ...Object.keys(MAP_LIST).map(m => 'map_' + m), ...['skyborn', ...CIV_LIST].map(c => 'people_' + c), 'own_' + app.cfg.civ, 'hero_' + app.cfg.civ, 'wizard_' + app.cfg.civ]); }, 4000);
}
const showHome = () => { if (app.game) return; session.refreshContinue(); homeArt(); $('title').classList.add('hide'); $('home').classList.remove('hide'); };
/** The paintings of the setup page: every button has one (art.js); the heroes wear the colours of the people chosen. */
const PEOPLE = document.querySelectorAll('#civs [data-civ]');
function setupArt() {
  for (const b of document.querySelectorAll('#modes [data-mode]')) if (SOLO.includes(b.dataset.mode)) hang(b, 'mode_' + b.dataset.mode);
  for (const b of document.querySelectorAll('[data-map]')) hang(b, 'map_' + b.dataset.map);
  for (const b of PEOPLE) hang(b, 'people_' + b.dataset.civ);
  for (const b of document.querySelectorAll('[data-ch]')) hang(b, 'mode_camp' + b.dataset.ch);
  for (const b of document.querySelectorAll('[data-mis]')) hang(b, 'mission_' + b.dataset.mis);
}
const SOLO = ['skirmish', 'sky', 'battle', 'survival', 'castle']; // what you can play by yourself
function showSetup(mode) {
  if (mode) app.cfg.mode = mode;
  $('setupT').textContent = { campaign: 'Campaign', online: 'Online' }[app.cfg.mode] || 'New game';
  $('modes').classList.toggle('hide', ['campaign', 'online', 'tutorial'].includes(app.cfg.mode));
  for (const b of document.querySelectorAll('[data-mode]')) b.classList.toggle('hide', !SOLO.includes(b.dataset.mode));
  setupArt(); refreshMenu(); $('home').classList.add('hide'); $('title').classList.remove('hide');
}
onBtn('hPlay', () => showSetup(SOLO.includes(app.cfg.mode) ? app.cfg.mode : 'skirmish'));
onBtn('hCamp', () => showSetup('campaign'));
onBtn('hOnline', () => showSetup('online'));
onBtn('hTut', () => session.replace('tut', () => { try { localStorage.setItem('bf.tutSeen', '1'); } catch { /* ignore */ } goFullscreen(); app.withTown(() => setupGame('tutorial', 0, app.cfg.civ)); }));
onBtn('bBack', () => { online.cancel(); showHome(); });
const openSettings = () => {
  const S = app.settings; $('sLook').value = S.look; $('sCam').value = S.cam; $('sVol').value = S.vol; $('sMusic').value = S.music === false ? 0 : S.mus; $('sVoice').checked = S.voice; $('sBig').checked = S.big; $('sAuto').checked = S.auto; $('sManual').checked = !!S.manual; $('sFog').checked = S.fog; $('sMapBot').checked = S.mapBot; $('sCycle').checked = S.cycle; $('sAnim').checked = S.animOn !== false;
  for (const k of ['bright', 'sat', 'haze', 'bloom', 'mist']) $('s_' + k).value = S[k] ?? 1; $('s_film').checked = !!S.film; $('s_rings').checked = S.rings !== false; $('s_xray').checked = S.xray !== false; $('s_gore').checked = !!S.gore; $('s_shake').checked = S.shake !== false; $('s_buzz').checked = S.buzz !== false; $('s_nudge').checked = S.nudge !== false; $('rowBuzz').classList.toggle('hide', !isTouch || !navigator.vibrate); $('s_ao').checked = !!S.ao; $('s_ao').disabled = !HI;
  $('s_pace').checked = S.pace !== false;
  if ($('settings').classList.contains('hide')) { $('settings').classList.remove('hide'); document.querySelector('[data-set=controls]').click(); }
};
$('s_pace').addEventListener('input', e => { app.settings.pace = e.target.checked; applySettings(); });
onBtn('bSettings', openSettings); onBtn('bSettings2', openSettings);
onBtn('bSetBack', () => { $('settings').classList.add('hide'); });
for (const [id, key, num] of [['sLook', 'look', 1], ['sCam', 'cam', 1], ['sVol', 'vol', 1], ['sVoice', 'voice'], ['sBig', 'big'], ['sAuto', 'auto'], ['sManual', 'manual'], ['sFog', 'fog'], ['sMapBot', 'mapBot'], ['sCycle', 'cycle'], ['sAnim', 'animOn'],
  ['s_bright', 'bright', 1], ['s_sat', 'sat', 1], ['s_haze', 'haze', 1], ['s_bloom', 'bloom', 1], ['s_mist', 'mist', 1], ['s_film', 'film'], ['s_ao', 'ao'], ['s_rings', 'rings'], ['s_xray', 'xray'], ['s_gore', 'gore'], ['s_shake', 'shake'], ['s_buzz', 'buzz'], ['s_nudge', 'nudge']])
  $(id).addEventListener('input', e => { app.settings[key] = num ? +e.target.value : e.target.checked; applySettings(); });
$('sMusic').addEventListener('input', e => { const S = app.settings; S.mus = +e.target.value; S.music = S.mus > 0; applySettings(); }); // (off = all the way to the left)
$('sAnim').addEventListener('change', () => { if (!app.game) location.reload(); else app.toast('Animated soldiers: applies after you return to the main menu.', 3); }); // models load at start-up
onBtn('s_reset', () => { Object.assign(app.settings, { bright: 1, sat: 1, haze: 1, bloom: 1, mist: 1, film: false, ao: !isTouch }); applySettings(); openSettings(); });
$('sBig').addEventListener('change', () => resize()); // bigger panels: centre the picture again
applySettings();
// auto-pause when the app goes to the background (phone call, switching apps)
document.addEventListener('visibilitychange', () => { if (document.hidden && app.settings.auto && app.game && !app.game.over && !app.multi) setPause(true); });
// "Install app" (Android Chrome offers this; on iPhone use Share → Add to Home Screen)
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('bInstall').classList.remove('hide'); });
onBtn('bInstall', async () => { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; $('bInstall').classList.add('hide'); });
onBtn('bHelpBack', () => { $('help').classList.add('hide'); });
onBtn('bStart', () => {
  try { localStorage.setItem('bf.cfg', JSON.stringify(app.cfg)); } catch { /* ignore */ }
  session.replace(app.cfg.mode === 'campaign' ? 'mission' : 'solo', begin);
});
/** The first visit, and the player is quicker than the download: the loading screen comes back until the buildings are there. (After 30 s the built-in shapes will do.) */
const loadingPage = $('loading');
app.town = () => Promise.race([loadRest().town, new Promise(ok => setTimeout(ok, 30000))]);
app.withTown = (fn, stars) => { // stars: a game with the Skyborn, whose models only come when somebody plays with them
  if (MODELS.here && (!stars || SKYM.here)) { fn(); return; } if (loadingPage.isConnected) return;
  document.body.prepend(loadingPage); (MODELS.tell = SKYM.tell = () => { const n = MODELS.n + (stars ? SKYM.n : 0); window.BF_STEP?.(MODELS.here ? 'Calling down the ships…' : 'Raising the town…', n ? (MODELS.done + (stars ? SKYM.done : 0)) / n : 1); })();
  Promise.all([app.town(), stars && Promise.race([loadSky(qLevel !== 'low'), new Promise(ok => setTimeout(ok, 30000))])]).then(() => { MODELS.tell = SKYM.tell = null; loadingPage.remove(); fn(); });
};
function begin() {
  goFullscreen();
  if (app.cfg.mode === 'campaign') { const i = app.cfg.mission || 0; app.withTown(() => startMission(i, app.cfg.civ), MISSIONS[i].sky && MISSIONS[i].map === MAP.id); return; }
  const want = MAP_LIST[app.cfg.map] ? app.cfg.map : 'riverlands', seed = want === 'random' ? 1 + Math.random() * 99998 | 0 : 1;
  if (want === 'random' || want !== MAP.id) { // maps are built when the page loads: reload, straight into the chosen game
    try { localStorage.setItem('bf.map', want); if (want === 'random') localStorage.setItem('bf.mapSeed', String(seed)); } catch { /* ignore */ }
    reloadTo(`play=${app.cfg.mode},${app.cfg.diff},${playAs()}${onMap(want, seed)}&god=${app.cfg.god ? 1 : 0}&hero=${app.cfg.hero}`); return;
  }
  app.withTown(() => setupGame(app.cfg.mode, app.cfg.diff, playAs()), app.cfg.mode === 'sky');
}
refreshMenu();

// ---------------- God mode (cheats; see Game.cheat*) ----------------
const GOD_UNITS = ['ironclad', 'dragon', 'griffon', 'centaur', 'barghest', 'troll', 'demon', 'skeleton', 'warwagon', 'battlecar', 'knight', 'sword', 'archer', 'catapult', 'crusader', 'legion'];
app.godUI = {}; let godN = 1, godSide = 0; // how many, and for whom: 0 = you, 1 = the enemy (to stage a fight; not in online games)
const godFor = s => { godSide = s; for (const b of document.querySelectorAll('#godFor [data-side]')) b.classList.toggle('on', +b.dataset.side === s); };
function godReset() {
  app.godUI = {}; godN = 1; godFor(0); const on = !!app.game?.god?.on;
  $('bGod').classList.toggle('hide', !on); $('godp').classList.add('hide');
  for (const el of document.querySelectorAll('[data-cheat]')) el.checked = false;
  for (const b of document.querySelectorAll('#godN [data-n]')) b.classList.toggle('on', b.dataset.n === '1');
  if (on) app.toast?.('⚡ God mode is on. Tap ⚡ at the top for cheats.', 3);
}
function godUnits() {
  const box = $('godU'); box.innerHTML = '';
  for (const t of app.game?.sky ? [...GOD_UNITS.slice(0, 1), ...Object.keys(UD).filter(k => UD[k].sky && UD[k].cost && !UD[k].mech && !GOD_UNITS.includes(k)), ...GOD_UNITS.slice(1)] : GOD_UNITS) {
    if (ANIM.lazy && ANIM.kinds[t]?.need && !ANIM.rigs[ANIM.kinds[t].model]) continue; // (a bought creature whose model is not here)
    const b = document.createElement('button'); b.className = 'btn'; const p = portraitSoon('u:' + t, godSide, app.game?.civKeys?.[godSide] || 'franks', app.game?.look ? app.game.look(godSide) : { age: 2 });
    b.innerHTML = iconHtml(p) + `<span>${UD[t].name}</span>`; b.title = UD[t].desc || '';
    b.addEventListener('click', e => { e.stopPropagation(); app.setPending({ type: 'spawn', unit: t, foe: godSide }); $('godp').classList.add('hide'); });
    box.appendChild(b);
  }
}
onBtn('bGod', () => { const p = $('godp'); const show = p.classList.contains('hide'); p.classList.toggle('hide', !show); if (show) { $('godFor').classList.toggle('hide', !!app.game?.pvp); godUnits(); } });
onBtn('godX', () => $('godp').classList.add('hide'));
$('godp').addEventListener('pointerdown', e => e.stopPropagation());
for (const el of document.querySelectorAll('[data-cheat]')) el.addEventListener('change', () => {
  const k = el.dataset.cheat, g = app.game; if (!g?.god?.on) return; app.godUI[k] = el.checked;
  if (k === 'reveal') { reveal(el.checked); return; }
  g.cheat(0, k, el.checked);
  app.toast(`${el.parentElement.textContent.trim()}: ${el.checked ? 'on' : 'off'}`, 1.5);
});
/** Lift the fog of war: only your own view (in online games too). */
function reveal(on) { const F = app.game?.fow; if (!F) return; if (on) { F.was = F.on; F.on = false; F.dispose(); } else if (F.was) { F.on = true; F.was = false; FOW.on.value = 1; F.refresh(); } }
/** A saved game comes back with its cheats: tick their boxes again. */
function godShow(d) {
  if (!d || !app.game?.god?.on) return; if (d.reveal) reveal(true);
  for (const el of document.querySelectorAll('[data-cheat]')) { const k = el.dataset.cheat; app.godUI[k] = el.checked = k === 'reveal' ? !!d.reveal : !!app.game.god.T[0][k]; }
}
onBtn('godAge', () => { if (app.game?.god?.on) app.game.cheatAge(0); });
for (const b of document.querySelectorAll('#godN [data-n]')) b.addEventListener('click', e => { e.stopPropagation(); godN = +b.dataset.n; for (const o of document.querySelectorAll('#godN [data-n]')) o.classList.toggle('on', o === b); });
for (const b of document.querySelectorAll('#godFor [data-side]')) b.addEventListener('click', e => { e.stopPropagation(); godFor(+b.dataset.side); godUnits(); });
$('godOn').addEventListener('change', e => { app.cfg.god = e.target.checked; try { localStorage.setItem('bf.cfg', JSON.stringify(app.cfg)); } catch { /* ignore */ } });

// ---------------- online play (lobby, waiting for a friend, coming back: online.js; what travels between the two: net.js) ----------------
const online = app.online = new Online(app, { setupGame, showEnd, reloadTo, goFullscreen, showSetup, isTouch, begun: s => session.begun(s), otherVersion: app.otherVersion });

app.pvh = new PovHud(app, pov);

// ---------------- input ----------------
const view = () => (app.mode === 'pov' ? pov : app.mode === 'rts' ? rts : null);
canvas.addEventListener('pointerdown', e => view()?.down(e));
addEventListener('pointermove', e => view()?.move(e));
addEventListener('pointerup', e => view()?.up(e));
addEventListener('pointercancel', e => { const v = view(); if (v?.abort) v.abort(e); else v?.up(e); }); // interrupted: never a tap or an order
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) { pov.holding = pov.blockHeld = false; } });
canvas.addEventListener('wheel', e => { e.preventDefault(); view()?.wheel(e); }, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { app.keys = {}; rts.cancel(); pov.cancel(); });
addEventListener('keydown', e => {
  const shut = $('pause').classList.contains('hide'), combo = e.ctrlKey || e.metaKey; if (shut && !combo) app.keys[e.code] = true; // (Ctrl+A must not move the view, and a Mac never says when a letter pressed with Command is let go)
  if (app.mode === 'menu' || e.repeat || app.hold) return;
  if (app.story.on && shut) { e.preventDefault(); app.keys = {}; if (e.code === 'Escape') app.story.stop(); else if (e.code === 'Space' || e.code === 'Enter') app.story.next(); return; }
  if ((e.code === 'KeyP' && !combo) || (e.code === 'Escape' && !shut)) { setPause(shut); return; }
  if (!shut || (combo && !/^(Digit|KeyA)/.test(e.code))) return; // (the pause page is in front: the game behind it hears nothing; and the browser's own shortcuts are not ours)
  if (e.code === 'Tab') { e.preventDefault(); app.mode === 'pov' ? exitPOV() : enterPOV(rideTarget()); return; }
  if (app.mode === 'rts') {
    if (e.code === 'Escape') { app.back(); return; }
    if ((e.code === 'KeyA' && (e.ctrlKey || e.metaKey)) || e.code === 'F2') { e.preventDefault(); $('bAll').click(); return; }
    if (e.code === 'KeyH') { $('bLead').click(); return; }
    if (e.code === 'Space') { e.preventDefault(); const at = app.lastAlert || hud.lastAt; if (at) hud.goTo(at); else app.toast('Nothing to report yet.', 1.5); return; } // to where something last happened
    if (e.code === 'KeyI') { selectIdle(); return; }
    if (e.code === 'Home') { rts.resetView(); return; }
    const dig = /^Digit([1-9])$/.exec(e.code);
    if (dig) { // control groups: Ctrl+number saves the selection, number recalls it (twice = jump to it)
      const n = +dig[1];
      if (e.ctrlKey || e.metaKey) { e.preventDefault(); groups.keep(n); } else groups.call(n);
      return;
    }
    if (hud.hotkey(e.code)) e.preventDefault();
  } else {
    if (e.code === 'KeyV') pov.setFirst(!pov.first);
    if (e.code === 'KeyF') pov.toggleFollow();
    if (e.code === 'KeyO') app.pvh.orders($('povord').classList.contains('hide'));
    { const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code); if (i >= 0) app.pvh.order(['follow', 'guard', 'attack', 'charge', 'hold'][i]); }
    if (e.code === 'KeyG') pov.act();
    if (e.code === 'KeyM') pov.toggleMount();
    if (pov.unit?.d.hero) { const i = abilsOf(pov.unit).findIndex(k => 'Key' + ABIL[k].key === e.code); if (i >= 0) app.pvh.ability(i); }
    if (e.code === 'Space') { e.preventDefault(); pov.dodge(); }
    if (e.code === 'KeyC' && !e.repeat) pov.toggleAim(); // (C is Block for everybody who has no bow)
    if (e.code === 'KeyJ' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat || !pov.draws) pov.trigger(true); }
  }
});
addEventListener('keyup', e => { if (e.key === 'Meta') app.keys = {}; app.keys[e.code] = false; if ((e.code === 'KeyJ' || e.code === 'Enter') && pov.holding) pov.trigger(false); });
document.addEventListener('mouseleave', () => { rts.mouse.in = false; });
addEventListener('blur', () => { rts.mouse.in = false; });

function resize() { renderer.setSize(innerWidth, innerHeight, false); fx.setScale(innerHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360))); if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); } { const tx = 1 / (innerWidth * renderer.getPixelRatio()), ty = 1 / (innerHeight * renderer.getPixelRatio()); GRADE.uniforms.uTexel.value.set(tx, ty); if (fxaaPass) fxaaPass.material.uniforms.resolution.value.set(tx, ty); } camera.aspect = innerWidth / innerHeight; viewOff = -1; panelH = null; updateViewOffset(); hud.resize(); }
// In command view, centre the picture in the space between the top bar and the panels (counted even while they are hidden, so the picture never jumps when you select something).
let viewOff = -1, panelH = null;
function updateViewOffset() {
  if (app.mode === 'rts' && panelH === null) panelH = Math.round(($('bottom').getBoundingClientRect().height - $('top').getBoundingClientRect().height) / 2);
  const off = app.mode === 'rts' ? panelH : 0;
  if (off === viewOff) return; viewOff = off;
  if (off > 0) camera.setViewOffset(innerWidth, innerHeight + off * 2, 0, off * 2, innerWidth, innerHeight); else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

// ---------------- what to draw of the land ----------------
// Hero view looks across the whole map from the ground: there grass is drawn only near the camera, and low things (rocks, ferns) out
// to `far`; beyond it they are tiny and deep in haze. lod: how far away trees and rocks get by with their lighter models.
const LAND = Q.ultra ? { far: 240, grass: 110, lod: [160, 130] } : HI ? { far: 170, grass: 80, lod: [85, 62] } : { far: 130, grass: 55, lod: [48, 32] };
app.land = LAND; const town = app.drawn = new Town(scene, Q.shadow > 0), NONE = [];
const seenPos = new THREE.Vector3(1e9, 0, 0), seenDir = new THREE.Vector3(), nowDir = new THREE.Vector3(); let shadeT = 0, mirrorT = 0;
function drawLand(f, real) {
  const hero = app.mode === 'pov', px = innerHeight * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
  const less = pace.light, blades = hero ? LAND.grass * (less ? .5 : 1) : less ? rts.dist * 1.2 : 1e5; U.grassFar.value = blades; // less: the device cannot keep up (pace.js)
  cullScenery(camera, hero ? LAND.far : 1e9, blades, LAND.lod[hero ? 1 : 0], px);
  if (meadow) { const grow = hero ? (pov.room ? 0 : 1) : app.mode === 'rts' ? Math.min(1, Math.max(0, (32 - rts.dist) / 12)) : 0; meadow.update(camera, grow > 0 ? (less ? .5 : 1) : 0, grow, px, real, app.game, hero ? pov.unit : f); } // (from above: only once you zoom in)
  town.update(app.game ? app.game.blds : stage?.on ? stage.blds : NONE, water.userData.reflect ? WL : undefined);
  if (water.userData.reflect && waterInView() && !(less && ++mirrorT % 2)) { mirrorScenery(px); showMirror(true); water.userData.reflect(renderer, scene, camera, FOW.cam); showMirror(false); } // mirror image for the water (High quality)
  if (!Q.shadow) { aimSun(sun, f.x, f.z, SUN_DIR, 1); return; }
  // Medium draws the shadow picture every second frame (every third when it cannot keep up; High every second then), and at once when the view jumps or turns quickly
  camera.getWorldDirection(nowDir); const jump = seenPos.distanceToSquared(camera.position) > 9 || seenDir.dot(nowDir) < .998;
  if (!jump && ++shadeT % ((HI ? 1 : 2) + (less ? 1 : 0))) return;
  shadeT = 0; seenPos.copy(camera.position); seenDir.copy(nowDir);
  aimSun(sun, f.x, f.z, SUN_DIR, 2 * (Q.box || 45) / Q.shadow); shadeScenery(); town.shade(); renderer.shadowMap.needsUpdate = true;
}

// The rooms you can step into in hero view: a small world of their own (rooms.js). land: draws the view out of their door.
app.rooms = new Rooms(app, { shadow: Q.shadow, hi: HI, low: qLevel === 'low', sun, sky: hemi, sunFull: sun.intensity, skyFull: hemi.intensity, sunDir: SUN_DIR, target: () => (composer ? composer.readBuffer : null), land: (rd, rt) => { drawLand(pov.unit, 0); rd.setRenderTarget(rt); rd.clear(); rd.render(scene, camera); } });

// ---------------- loop ----------------
const clock = new THREE.Clock(), ANIMAL = { scale: 1 }; // (ANIMAL: one pose object, reused)
let menuYaw = 0, stage = null;
const BOLD = 1.32; // how much larger than life everybody is drawn from above
const MENU_ENV = { tod: DAY * .683, weather: 'clear', cloud: .15, rain: 0, mist: .35 }; // sunset: the first windows are lit, a little mist over the river
// A fault must never stop the game: each step that could fail is caught and reported once (oops), and if a frame still breaks off
// halfway, the picture is drawn anyway. (Three.js only asks for the next frame when this one comes back without an error.)
let drawn = false;
renderer.setAnimationLoop(now => {
  drawn = false; pace.begin(now);
  try { frame(); } catch (e) { oops(e); if (!drawn) try { renderer.shadowMap.needsUpdate = false; renderer.render(scene, camera); } catch (e2) { oops(e2); } }
  pace.end();
});
function frame() {
  if (renderer.getPixelRatio() !== sharpness()) { renderer.setPixelRatio(sharpness()); resize(); }
  const real = Math.min(clock.getDelta(), 1 / 20), dt = app.paused || app.hold || (app.turned && !app.multi) ? 0 : real * (slowT > 0 ? slowK : 1), t = clock.elapsedTime; if (slowT > 0 && !app.paused) slowT -= real;
  const g = app.game;
  if (g) try { g.update(dt); } catch (e) { oops(e); }
  if (g) try { app.multi?.sync?.update(dt); if (app.multi) { /* the other side is a person */ } else if (!app.tut || app.tut.done) app.ai.update(dt); else if ((app.tutAi = (app.tutAi || 0) + dt) > 1) { app.tutAi = 0; app.ai.update(1.01); app.ai.nextAttack = 1e9; } app.tut?.update(); } catch (e) { oops(e); }
  updateViewOffset(); if (g) app.moments.update(real);
  if (app.mode === 'pov') { pov.update(dt); if (app.story.on) app.story.update(real); }
  else if (app.mode === 'rts' && app.story.on) app.story.update(app.paused || app.hold ? 0 : real);
  else if (app.mode === 'rts') rts.update($('pause').classList.contains('hide') ? real : 0); // (the map stands still behind the pause page)
  else { // main menu: a slow, low cinematic sweep over the valley at golden hour
    if (stage?.on) stage.fly(dt, camera, rts.focus); // (stage.js: a castle town at golden hour)
    else {
      menuYaw += real * .035; rts.yawGoal = null; rts.yaw = menuYaw + Math.PI * .25; rts.pitch = .6; rts.dist = rts.distT = 46;
      rts.lookAt(SIZE / 2 + Math.cos(menuYaw * .7) * 16, SIZE / 2 + Math.sin(menuYaw * .7) * 16); rts.update(real);
    }
  }
  setView(camera, innerHeight * renderer.getPixelRatio(), Q.man, Q.mix); // which figures the camera can see, and how closely
  if (g) g.bold += ((app.mode === 'rts' ? BOLD : 1) - g.bold) * Math.min(1, real * 7); // from above everybody is drawn larger than life, or the men would be lost among their own houses; beside the hero they have their true size
  if (g) g.syncVisuals(dt, pov.first && pov.unit ? pov.unit.id : -1); else if (stage?.on) stage.people(dt);
  if (animalsAnimated) {
    // animals far from the camera are too small to see (and deep in haze) but cost the most triangles of anything: skip them
    const fo = app.mode === 'pov' ? camera.position : rts.focus, cx = fo.x, cz = fo.z, farA = ((app.mode === 'pov' ? 110 : 130) * (Q.ultra ? 1.4 : 1)) ** 2;
    const gt = g ? g.time : t, o = ANIMAL;
    for (const s of SPECIES) {
      s.list.forEach((a, i) => {
        o.hidden = !a.alive || (a.fowHidden && app.mode !== 'pov') || (!g && stage?.away.has(a)) || (a.x - cx) ** 2 + (a.z - cz) ** 2 > farA; if (!o.hidden) { o.x = a.x; o.y = a.y ?? heightAt(a.x, a.z); o.z = a.z; o.yaw = a.yaw; o.dt = dt; o.spd = a.moving ? Math.max(.25, a.spd || .9) : 0; o.dead = a.hp <= 0; o.dT = o.dead ? gt - (a.deadAt ?? gt - 9) : 0; o.swT = a.bear ? gt - a.biteAt : 9; }
        s.batch.set(i, o);
      });
      s.batch.flush();
    }
  }
  animalCalls(real);
  if (eagleBatch) { const et = (app.eagleT = (app.eagleT || 0) + dt); EAGLES.forEach((e, i) => { const a = e.ph + et * e.w, s = Math.sign(e.w); eagleBatch.set(i, { x: e.cx + Math.cos(a) * e.R, y: e.h + Math.sin(a * 2.3) * 1.5, z: e.cz + Math.sin(a) * e.R, yaw: Math.atan2(-Math.sin(a) * s, Math.cos(a) * s), scale: 1.5, dt, spd: 1 }); }); eagleBatch.flush(); }
  if (!animalsAnimated) syncAnimals(t);
  { // boat wakes (the water shader draws up to 12, nearest the camera first), measured from each moving ship's stern
    const ws = app.wakes || (app.wakes = []); ws.length = 0;
    if (g) for (const u of g.units) if (u.alive && u.d.ship && u.speedNow > 0 && !u.fowHidden) { const L = SHIP_LEN[u.type] || 3.2, fx_ = Math.sin(u.yaw), fz_ = Math.cos(u.yaw); ws.push({ x: u.x - fx_ * L * .45, z: u.z - fz_ * L * .45, yaw: u.yaw, spd: u.speedNow, len: L, d: (u.x - camera.position.x) ** 2 + (u.z - camera.position.z) ** 2 }); }
    if (ws.length > 12) ws.sort((a, b) => a.d - b.d);
    water.userData.update(t, ws);
  }
  U.time.value = t; updateFish(t);
  if (g || stage?.on) try { emitEffects(dt, g || stage); } catch (e) { oops(e); }
  if (drops) try { drops.update(dt); } catch (e) { oops(e); }
  fx.update(dt); champ.update(dt, app.game); SWINGS.now.update(dt); fx.waves.update(dt);
  const f = app.mode === 'pov' && pov.unit ? pov.unit : rts.focus; // keep the sharp-shadow area centred on the action
  feel.update(real);
  XRAY.on = app.mode === 'rts' && !!g && app.settings.xray !== false && !app.story.on; RINGS.hide = app.story.on && app.mode === 'rts'; RINGS.w = app.mode === 'rts' ? Math.min(.28, Math.max(.07, rts.dist * .0046)) : .07;
  atmo.update(dt, app.mode === 'rts' || app.mode === 'pov' ? (g?.cycle ? g.env : null) : MENU_ENV, camera, f); SUN_DIR.copy(atmo.dir);
  if (marker.visible) {
    markerT += real; const life = markerOn ? 1.1 : .8, k = markerT / life;
    if (markerOn) { marker.position.set(markerOn.x, (markerOn.kind === 'res' || markerOn.y === undefined ? Math.max(heightAt(markerOn.x, markerOn.z), markerOn.fish ? WL : -99) : markerOn.y) + .08, markerOn.z); marker.scale.setScalar(markerR * (1 + .1 * Math.sin(markerT * 15))); }
    else marker.scale.setScalar(markerR * (1 + 1.3 * Math.max(0, 1 - markerT / .22)));
    drapeMarker(); marker.material.opacity = Math.min(1, 2.5 * (1 - k)); if (k >= 1 || markerOn?.alive === false) marker.visible = false;
  }
  if (trauma > 0) { trauma = Math.max(0, trauma - real * 1.6); const s = trauma ** 1.5 * (app.mode === 'pov' ? .35 : rts.dist * .026), q = t * 47; shakeOff.set(Math.sin(q) * s, Math.sin(q * 1.31 + 1) * s * .6, Math.cos(q * 1.13) * s); } else shakeOff.set(0, 0, 0);
  camera.position.add(shakeOff);
  try { hud.update(real); } catch (e) { oops(e); }
  camera.updateMatrixWorld(); const room = app.mode === 'pov' ? pov.room : null, inRoom = room?.ready, dark = (room && !inRoom && room.dark) || (!g && covers()); app.rooms.first(); if (!inRoom && !dark) drawLand(f, real); // (dark: on the threshold the picture is black for a blink, while the room is being put together)
  FOW.cam.value.copy(camera.matrixWorld); FOW.turn.value = Math.cos(rts.home + Math.PI / 4) < 0 ? -1 : 1; { const k = FOW.k.value; k.y += ((app.mode === 'pov' ? 1 : 0) - k.y) * Math.min(1, real * 3); } // (hero view: unexplored land fades into haze)
  if (inRoom) app.rooms.draw(composer, real); else if (dark) ; else if (composer) composer.render(real); else renderer.render(scene, camera);
  camera.position.sub(shakeOff); drawn = true;
}

// ---------------- ambient effects: smoke & fire from damaged buildings, chimneys, forges, ship spray ----------------
let emitT = 0;
function emitEffects(dt, g) {
  if (!dt || (emitT += dt) < .1) return; emitT = 0;
  for (const b of g.blds) {
    if (!b.alive || !b.built) continue;
    const f = b.hp / b.maxHp;
    if (f < .6) { // smoke, then flames, from spots measured on the building's own roof and front wall
      const P = firePoints(b), p = P[Math.random() * Math.min(P.length, f < .35 ? 4 : 2) | 0]; for (let i = f < .35 ? 2 : 1; i--;) if (Math.random() < .75) fx.smoke(b.x + p[0], b.y + p[1] + .5, b.z + p[2], .12, 1 + b.size * .14);
      if (f < .35) { for (const q of P) if (Math.random() < .8) fx.fire(b.x + q[0], b.y + q[1] - .08, b.z + q[2], .75 + b.size * .11); if (Math.random() < .5) fx.ember(b.x + p[0], b.y + p[1] + .5, b.z + p[2]); }
    }
    const c = b.type === 'smith' ? .35 : b.type === 'house' || b.type === 'hall' ? .14 : 0;
    if (c && Math.random() < c) { const p = !b.d.sky && chimneyOf(b, g.civKeys?.[b.team]); if (p) fx.chimney(b.x + p[0], b.y + p[1], b.z + p[2]); }
  }
  for (const u of g.units) if (u.alive && u.d.ship && u.speedNow > 0 && Math.random() < .5) { const fxx = Math.sin(u.yaw), fz = Math.cos(u.yaw), L = (SHIP_LEN[u.type] || 3.2) / 2; fx.splash(u.x + fxx * L, WL, u.z + fz * L, 2); }
  for (const u of g.units) if (u.dead && u.d.cls === 'siege' && u.deathT < 14 && !u.fowHidden && Math.random() < .5 * (1 - u.deathT / 14)) { fx.smoke(u.x, u.y + .9, u.z, .16, .8); if (u.deathT < 6 && Math.random() < .5) fx.fire(u.x, u.y + .5, u.z, .5); } // a wreck smoulders
  for (const u of g.units) if (u.type === 'fireship' && u.alive && !u.fowHidden && Math.random() < .35) fx.fire(u.x + Math.sin(u.yaw) * 1.55, WL + .75, u.z + Math.cos(u.yaw) * 1.55, .45); // the bow brazier burns
  clutter.sync(g); for (const [x, y, z, s] of clutter.fires) if (Math.random() < .4) fx.fire(x, y, z, s || .42); // town props; the camp fire by each Town Hall burns
  clutter.night(U.glow.value, U.time.value); if (U.glow.value > .3) for (const [x, y, z] of clutter.lamps) if (Math.abs(x - rts.focus.x) + Math.abs(z - rts.focus.z) < 110 && Math.random() < .7) fx.fire(x, y, z, .24); // torches are lit at night
}

// ---------------- boot ----------------
$('ver').textContent = 'v' + VERSION;
{ try { if (!localStorage.getItem('bf.tutSeen') && !session.any()) $('hTut').classList.add('first'); } catch { /* ignore */ } const won = CHAPTERS.reduce((n, c, i) => n + progress(i), 0); $('campInfo').textContent = won >= MISSIONS.length ? `all ${MISSIONS.length} missions won!` : won ? `${won} of ${MISSIONS.length} missions won` : `${CHAPTERS.length} stories, ${MISSIONS.length} missions`; }
onBtn('bContinue', () => session.continueGame());
{ // what this page load is for (see start.js). The address is cleared first: a reload comes back to the running game instead of starting it over
  const h = location.hash, all = location.href, mh = /mission=(\d+)(?:,(\w+))?(?:,(\d))?/.exec(h), m = /play=(\w+),(\d)(?:,(\w+))?(?:,(\w+))?/.exec(h), hero = /[?&#]hero=(\w+)/.exec(all)?.[1];
  app.bootSetup = !START.resume && online.boot(); // an invite link, or back into an online match after a reload
  if (!app.bootSetup) setHash('');
  if (START.resume) session.open(START.resume, true); // paused: loading takes a while, and the tap on Resume also brings back full screen and sound
  else if (app.bootSetup) { /* online.js has taken over */ }
  else if (mh && MISSIONS[+mh[1]]) { app.cfg = cleanCfg({ ...app.cfg, mode: 'campaign', mission: +mh[1], civ: mh[2] || app.cfg.civ, diff: +(mh[3] ?? app.cfg.diff) }); startMission(+mh[1], app.cfg.civ); }
  else if (m && own(MODES, m[1])) {
    app.cfg = cleanCfg({ mode: m[1], diff: +m[2], civ: m[3] === 'skyborn' ? app.cfg.civ : m[3], sky: m[3] === 'skyborn', map: MAP.id, god: /[?&#]god=0/.test(all) ? false : app.cfg.god || /[?&#]god/.test(all), hero: /[?&#]wizard/.test(all) ? 'wizard' : HERO_KINDS.includes(hero) ? hero : app.cfg.hero, own: true });
    setupGame(m[1], app.cfg.diff, m[3], m[4]);
  }
}
if (!app.game && !app.bootSetup) showHome(); // (never on top of a game)
session.notes();
$('loading').remove();
/** Have the shaders for everything that is not on screen yet built in the background (warm.js). more: only for the models that came after the start. */
function warmUp(more) {
  const target = composer ? composer.readBuffer : null, i = iconStage(), [seen, cast] = later(TEAM[0], Q.shadow > 0, more), dark = new THREE.Scene(); if (meadow && !more) seen.push(meadow.sets[0].m); if (!more) seen.push(...SWINGS.now.list, ...fx.waves.list, ...champ.list()); if (drops && !more) seen.push(...drops.list()); if (cast.length && !more) cast.push(app.rooms.shade()); if (!more) { if (!rally.g) rally.build(); rally.g.visible = false; seen.push(atmo.rain, ...rally.g.children); } dark.children = [hemi, sun]; // (the shadow picture knows no haze)
  return warm(renderer, [{ list: pictures(), scene: i.scene, camera: i.cam, target: i.rt }, { list: seen, scene, camera, target }, ...(more ? [] : [{ list: app.rooms.list(), scene: app.rooms.scene, camera, target }]), { list: cast, scene: dark, camera, target }]);
}
const shaders = warmUp(false); setTimeout(inkMap, 1500);
if (!app.game && !app.bootSetup) { // the castle town behind the title: built bit by bit while the menu is already there, and shown once it is complete
  const s = stage = new Stage({ figures, shadows: Q.shadow > 0, civ: app.cfg.civ }), it = s.raise(), t0 = performance.now(), home = $('home'); home.classList.add('dark');
  const next = () => {
    if (stage !== s) return; let left; try { left = !it.next().done; } catch (e) { oops(e); stage = null; home.classList.remove('dark'); return; }
    if (left) setTimeout(next, 25); else { const wait = () => { if (stage !== s) return; if (!(shaders.ordered && renderer.info.programs.every(p => p.isReady())) && performance.now() - t0 < 7000) { setTimeout(wait, 100); return; } s.on = true; setTimeout(() => home.classList.remove('dark'), 120); }; wait(); }
  };
  setTimeout(next, 50);
}
/** The rest of the models, while the menu is up: whatever has been built in the meantime changes from the built-in shape into the real thing.
 *  (boot.js waits for this before it puts everything away for starts without a signal.) */
export const settled = MODELS.ships ? MODELS.ships : loadRest().town.then(() => { (app.game || stage)?.newModels(GM); warmUp(true); return MODELS.ships; })
  .then(() => { for (const k in GM) if (UD[k]) { newPortrait('u:' + k); figures.renew(k, (app.game || stage)?.units || []); } else newPortrait('b:' + k); warmUp(true); });
app.eagles = EAGLES; window.bannerfall = app; // handy for debugging in the browser console
