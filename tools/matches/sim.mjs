// One headless match: node sim.mjs '{"map":"riverlands","diff":1,"bot":"human1",...}'  → JSON on stdout (or run([...]) from batch.mjs)
import { SRC } from './hooks.mjs';
import fs from 'node:fs';
const cfg = { map: 'riverlands', diff: 1, bot: 'human1', style: null, civ: 'franks', eciv: 'romans', mode: 'skirmish', until: 2400, seed: 1, every: 60, opt: {}, ...JSON.parse(process.argv[2] || '{}') };
globalThis.window = globalThis; globalThis.location = { hash: '#map=' + cfg.map }; const store = new Map(); globalThis.localStorage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
globalThis.setTimeout = () => 0;
cfg.v2 = 1;
const G = await import(SRC + 'game.js'), W = await import(SRC + 'world.js'), A = await import(SRC + 'ai.js'), D = await import(SRC + 'data.js'), Old = await import('./hands.mjs'), Champ = await import(SRC + 'champions.js');
if (process.env.TWEAK) Object.assign(D.DIFF[cfg.diff], JSON.parse(process.env.TWEAK)[cfg.diff] || {});
if (process.env.STWEAK) for (const [k, v] of Object.entries(JSON.parse(process.env.STWEAK))) Object.assign(A.STYLES[k], v);
let s = cfg.seed * 7919 + 17 | 0; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
for (let i = 0; i < 5; i++) Math.random();
const Mis = cfg.mission === undefined ? null : (await import(SRC + 'campaign.js')).MISSIONS[cfg.mission]; if (Mis) { if (Mis.me) cfg.civ = Mis.me; if (Mis.foe) cfg.eciv = Mis.foe; }
let slot = 0; const batch = { free: [], used: 0, cap: 1e9, alloc: () => slot++, release() {}, set() {} }, figures = { get: () => batch, setAge() {}, flush() {}, reset() {} };
const scene = { add() {}, remove() {} };
const Sky = [cfg.civ, cfg.eciv].includes('skyborn') ? { ...await import(SRC + 'skyborn.js'), ...await import(SRC + 'skyai.js') } : null; // Skyfall: one of the two fell from the sky
const g = new G.Game({ scene, figures, Q: { shadow: 0 }, mode: cfg.mode, diff: cfg.diff, civs: [cfg.civ, cfg.eciv] });
{ const r = Math.random(), F = process.env.HEROES?.split(','); g.heroKind = cfg.heroes || F || [r < .5 ? 'own' : r < .8 ? 'hero' : 'wizard', 'own']; } // (the computer always brings the hero of its people; HEROES=own,hero sets both)
{ // (as setupGame in main.js)
  const { BASES, SIZE } = W, [B0] = BASES, HS = D.BD.hall.size, hh = HS >> 1, ho = HS / 2 + 1.5;
  const LS = Sky && D.BD.lander.size, down = t => Sky.arrive(g, t, t ? SIZE - B0.x - LS + (LS >> 1) : B0.x - (LS >> 1), t ? SIZE - B0.z - LS + (LS >> 1) : B0.z - (LS >> 1));
  const hall = g.civ[0].sky ? down(0) : g.placeBuilding(0, 'hall', B0.x - hh, B0.z - hh, true); if (!g.civ[0].sky) { g.spawnUnit(0, 'peasant', hall.x + ho + 1.7, hall.z - 1.2); g.hero = g.spawnUnit(0, g.heroType(0), hall.x + ho + 2.1, hall.z + 1.6); }
  if (g.civ[1].sky) down(1); else if (cfg.mode === 'skirmish' || cfg.mode === 'castle') {
    const eh = g.placeBuilding(1, 'hall', SIZE - B0.x - HS + hh, SIZE - B0.z - HS + hh, true); g.spawnUnit(1, 'peasant', eh.x - ho - 1.7, eh.z + 1.2); g.spawnUnit(1, g.heroType(1), eh.x - ho - 2.1, eh.z - 1.6);
    if (cfg.mode === 'castle') for (const t of [0, 1]) { g.applyTech(t, 'feudal'); Object.assign(g.T[t], { f: 700, w: 700, g: 450, s: 450 }); }
  } else { Object.assign(g.T[0], { f: 300, w: 350, g: 150, age: 1 }); g.refreshLooks(0); for (let i = 0; i < 3; i++) g.spawnUnit(0, 'sword', hall.x + 6 + i, hall.z - 6); for (let i = 0; i < 2; i++) g.spawnUnit(0, 'archer', hall.x + 5 + i, hall.z - 7.5); }
}
g.recount(); const ai = g.civ[1].sky ? new Sky.SkyAI(g, 1) : new A.AI(g, 1); g.cycle = true; globalThis.bannerfall = { game: g, ai, hud: { update() {} }, paused: true };
(0, eval)(fs.readFileSync(new URL('./harness.js', import.meta.url), 'utf8')); const H = globalThis.H; H.F = await import(SRC + 'path.js'); (0, eval)(fs.readFileSync(new URL('./people.js', import.meta.url), 'utf8'));
H.W = W; H.D = D; H.champ = Champ.champTactics; H.Old = Old.AI; H.New = A.AI; H.SkyAI = Sky?.SkyAI; g.syncVisuals = () => {};
if (Mis) { g.heroKind = ['hero', 'hero']; g.mission = Mis; Mis.setup(g, { ai, game: g, pov: {}, pvh: {} }); (await import(SRC + 'missionkit.js')).shoo(g); g.recount(); }
H.tally(g); H.setup(cfg.bot, cfg.style, cfg.opt || {});
const t0 = performance.now(); while (true) { const r = H.run(Math.min(cfg.until, g.time + 300), cfg.every); if (r.over || r.err || r.t >= cfg.until - .1) break; }
const rep = H.report(); rep.kw = cfg; rep.real = Math.round(performance.now() - t0); rep.heroKind = g.heroKind;
if (cfg.out) fs.writeFileSync(cfg.out, JSON.stringify(rep)); else console.log(JSON.stringify(rep));
process.exit(0);
