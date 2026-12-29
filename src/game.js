// Core simulation: units, buildings, economy, combat, projectiles, win/lose.
import * as THREE from 'three';
import { UD, BD, DIFF, CIVS, TECH, MAX_POP, ageNames, goods } from './data.js';
import { N, SIZE, WL, heightAt, groundY, blocked, resCell, cellWalk, navCell, navBlock, water, resources, takeRes, BASES, updateAnimals, hurtAnimal, animals, BEASTS, packJoin } from './world.js';
import { route, look, regrid, pathTick, nearestWalkable, reachable, pieceAt, canReach, overWater, freeWay, wayOut } from './path.js';
import { crowd } from './crowd.js';
import { helm, sailTo, launch, afresh } from './fleet.js';
import { buildingMesh, buildingGeo, arrowGeo, boltGeo, stoneGeo, ringGeo, wakeMaterial, SHIP_LEN, scaffoldGeo, TeamRings } from './models.js';
import { Raise } from './raise.js';
import { M } from './geo.js';
import { stepEnv, isNight } from './sky.js';
import { angDiff, clamp, dist, oops } from './util.js';
import { strike, stepBlow, dodge, guard } from './duel.js';
import { stepSkyborn, stepDrop, dropWhy, captainDoes } from './skyborn.js';
import { CHAMP_ABIL, championDoes, stepChampions, stepRush } from './champions.js';

const CARRY = 10, RATE = { f: .9, w: .75, g: .65, s: .6 };
/** A thin line on the ground round a building's plot. */
function plotLine(b) {
  const a = b.size / 2 + .18, n = b.size * 2, P = [], I = [], m = 4 * n, w = .1 + b.size * .012;
  for (let s = 0; s < 4; s++) for (let i = 0; i < n; i++) for (const r of [a, a + w]) { const u = (-1 + 2 * i / n) * r, [x, z] = [[u, -r], [r, u], [-u, r], [-r, -u]][s]; P.push(b.x + x, Math.max(WL, heightAt(b.x + x, b.z + z)) + .16, b.z + z); }
  for (let i = 0; i < m; i++) { const p = i * 2, q = (i + 1) % m * 2; I.push(p, q, p + 1, p + 1, q, q + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); return g;
}
const ringMats = [0xfff2b0, 0xff4a38].map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
export const bldAt = new Array(N * N).fill(null);
const wakeGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

let nextId = 1;
/** A saved game gives everybody his old number back (save.js; a friend's page knows them by it). Returns the first number after all of these. */
export const numbers = { above: ids => Math.max(nextId, ...ids.map(i => i + 1)), next: id => { nextId = id; } };
/** The heroes' special attacks: name, cooldown (s), what it does. wind = seconds from the order to the moment it lands (the swing or the casting gesture before it); reach = how far
 *  away the enemy may be it is aimed at (without it: all round the hero). The five power heroes' are in champions.js. */
export const ABIL = {
  spin: { who: 'hero', name: 'Whirlwind', key: 'R', cd: 16, wind: 0.2, desc: 'A spinning great-sword sweep: hits every enemy within 3 m hard and throws them back' },
  slam: { who: 'hero', name: 'Earthshaker', key: 'T', cd: 20, wind: 0.6, desc: 'A crushing overhead blow: four times the damage to the enemy in front; everyone close by is hurt and stunned for 2 s' },
  spear: { who: 'hero', name: 'Spear Throw', key: 'Y', cd: 9, wind: 0.2, reach: 16, desc: 'Hurl a spear at an enemy up to 16 m away for heavy damage' },
  // the Wizard's spells
  fireball: { who: 'wizard', name: 'Fireball', key: 'R', cd: 12, wind: 0.4, reach: 18, desc: 'Hurl a ball of fire at an enemy up to 18 m away: it bursts and burns everyone within 3 m' },
  frost: { who: 'wizard', name: 'Frost Nova', key: 'T', cd: 18, wind: 0.5, desc: 'A blast of ice around the Wizard: enemies within 5 m are hurt and frozen solid for 3 s' },
  chain: { who: 'wizard', name: 'Chain Lightning', key: 'Y', cd: 14, wind: 0.38, reach: 16, desc: 'Lightning strikes an enemy up to 16 m away and leaps to up to 4 more close by' },
  // the Captain of the Skyborn (skyborn.js)
  rocket: { who: 'captain', name: 'Rocket', key: 'R', cd: 11, wind: 0.3, reach: 18, desc: 'A rocket at an enemy up to 18 m away: it bursts and hurts everyone within 3 m' },
  stasis: { who: 'captain', name: 'Stasis Field', key: 'T', cd: 20, wind: 0.4, desc: 'Time stops for every enemy within 5 m: for more than 3 seconds they can neither move nor strike' },
  strike: { who: 'captain', name: 'Orbital Strike', key: 'Y', cd: 28, wind: 0.5, reach: 22, desc: 'A ship in orbit fires at an enemy up to 22 m away: a moment later a column of light burns everything around him, buildings too' },
  ...CHAMP_ABIL,
};
/** The special attacks a hero has: the Commander's (Whirlwind, Earthshaker, Spear Throw), the Wizard's spells, the Captain's machines or a power hero's own. */
export const abilsOf = u => Object.keys(ABIL).filter(k => ABIL[k].who === (u?.d?.abil || (u?.d?.magic ? 'wizard' : 'hero')));
/** Which hero a side plays with: 'own' (the power hero of its people: `champ` in CIVS), 'hero' (the Commander) or 'wizard'. */
export const HERO_KINDS = ['own', 'hero', 'wizard'];
/** Working villagers: seconds from one stroke of the axe, pick, hammer or hoe to the next (sound, chips and the animation all follow it). */
export const WORK_BEAT = 1.15;
const WINDUP = .28, WINDUP_BOW = .45; // a soldier who has just come into reach needs this long to raise his weapon / draw before the first blow
export const RANKS = ['', 'Veteran', 'Elite', 'Champion'];
export const CASTLE_HOLD = 300; // seconds a Castle must stand to win Castle mode
const PACE = .5, TAU = Math.PI * 2;
const RAZE = .34; // blades do little to timber and stone (a hero's and your own in hero view, except against a Town Hall, and any against a wall: .6): a town must not be gone before its owner has turned round, and siege engines are made for it
/** Rock-paper-scissors bonuses on top of spearmen's 3x vs horses. */
const cannonMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: .4, metalness: .7 }); // iron cannonballs
const orbGeo = new THREE.SphereGeometry(.13, 10, 8), orbMat = { magic: new THREE.MeshBasicMaterial({ color: 0x9fdcff }), fireball: new THREE.MeshBasicMaterial({ color: 0xffa030 }), pulse: new THREE.MeshBasicMaterial({ color: 0xe6fcff }), tracer: new THREE.MeshBasicMaterial({ color: 0xc8f6ff }), rocket: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), blade: new THREE.MeshBasicMaterial({ color: 0xffb347 }) }; // the Wizard's bolts and fireballs glow, and what the Ironclad's cannon fires
/** Where the muzzle of a figure with a gun is (`gun` in data.js). */
const gunTip = u => { const [l, h, a] = u.d.gun, k = u.big || u.scale || 1, s = Math.sin(u.yaw) * k, c = Math.cos(u.yaw) * k; if (u.d.twin && (u.side = !u.side)) return new THREE.Vector3(u.x - c * l + s * a, u.y + (h + (u.d.hover || 0)) * k + (u.air || 0), u.z + s * l + c * a); return new THREE.Vector3(u.x + c * l + s * a, u.y + (h + (u.d.hover || 0)) * k + (u.air || 0), u.z - s * l + c * a); };
const foot = u => u.d.ship ? WL : groundY(u.x, u.z); // how high somebody stands (u.y is only for drawing)
export function counterMul(a, t) {
  let m = 1;
  if (a.horse && !a.ranged && t.cls === 'arch') m *= a.vsArch || 1.6;              // cavalry run down archers
  if (a.ranged && (a.cls === 'arch' || a.cls === 'cav')) m *= t.cls === 'inf' ? (t.vsHorse ? 2.1 : 1.9) : t.horse && !t.ranged ? (a.bolt ? 1.2 : 1.4) : 1; // arrows and bolts bite deep into men on foot, less into armoured riders
  if (a.cls === 'inf' && !a.vsHorse && t.vsHorse) m *= 1.3;                        // swordsmen get inside the spears
  if (a.skim && t.cls === 'arch') m *= a.skim;                                     // Skimmers hunt archers
  if (t.flame && a.ranged && a.cls === 'arch') m *= 2;                           // an arrow in the tank on a Scorcher's back
  if (a.vsShip && t.ship) m *= a.vsShip;                                           // fire ships burn other ships
  if (a.cannon && t.ship) m *= 1.4;                                                // cannonballs hole hulls
  return m;
}
/** Which side of t the other one is on: 'f' in front, 'b' behind, 'l' or 'r'. */
export function sideOf(t, s) { if (!s || s === t || s.x === undefined) return ''; const a = angDiff(t.yaw, Math.atan2(s.x - t.x, s.z - t.z)); return Math.abs(a) < .8 ? 'f' : Math.abs(a) > 2.35 ? 'b' : a > 0 ? 'l' : 'r'; }
const POSE = {}, JOB = { w: 'chop', g: 'mine', s: 'mine', f: 'berries' }; // (one pose object, reused: syncVisuals runs for every unit every frame)
/** Seconds a flying creature takes to hit the ground (its 'Crash' in anim.js is cut to the same time). */
export const FALL = .9;
export class Game {
  constructor({ scene, figures, Q, mode, diff, civs = ['franks', 'franks'] }) {
    this.bold = 1; // how much larger than life everybody is drawn (main.js: from above; nothing in the rules knows of it)
    this.landWalk = [];
    this.env = { tod: 110, weather: 'clear', wT: 150, cloud: 0, rain: 0, mist: 0 }; this.cycle = true;
    this.civKeys = civs; this.civ = civs.map(k => CIVS[k]); this.statCache = new Map();
    Object.assign(this, { scene, figures, Q, mode, diff }); this.diffD = DIFF[diff] || DIFF[1];
    this.units = []; this.blds = []; this.shots = []; this.sky = this.civ.some(c => c.sky); if (this.civ[1]?.sky && this.diffD.sky) this.diffD = { ...this.diffD, ...this.diffD.sky }; // (the Skyfall mode: skyborn.js)
    this.T = [0, 1].map(() => ({ f: 200, w: 200, g: 100, s: 100, pop: 0, cap: 0, hallLost: false, age: mode === 'battle' ? 2 : 0, techs: new Set(), carry: 10, gm: { f: 1, w: 1, g: 1, s: 1 }, fish: 1, farm: 1, bldHp: 1 }));
    for (const t of [0, 1]) { if (this.civ[t].sky) Object.assign(this.T[t], { f: 200, g: 220, w: 0, s: 0, power: 1, dropK: 1, guns: 0, gunRng: 0 }); this.figures?.setAge?.(t, this.T[t].age); }
    this.time = 0; this.over = null; this.hero = null; this.heroRespawn = 0; this.heroKind = ['hero', 'hero']; // per side: one of HERO_KINDS (setup screen)
    this.god = { on: false, T: [{}, {}] }; // God mode: cheats (only when chosen on the setup screen; online, only if every player agreed)
    this.toast = () => {}; this.big = () => {}; this.onEnd = () => {};
    this.hash = new Map();
  }

  // ---------------- civilization-adjusted stats ----------------
  /** Unit stats for a team, with that team's civilization bonuses/penalties applied. */
  stat(team, type) {
    const key = team + type; let d = this.statCache.get(key); if (d) return d;
    const civ = this.civ[team], as = civ.as?.[type], base = as ? { ...UD[type], ...UD[as] } : UD[type], m = civ.mods[base.cls] || {};
    d = { ...base, type };
    if (m.hp) d.hp = Math.round(base.hp * m.hp); if (m.dmg) d.dmg = base.dmg * m.dmg; if (m.spd) d.spd = base.spd * m.spd;
    if (m.arm) d.arm = base.arm + m.arm; if (m.rng && base.ranged) d.rng = base.rng + m.rng;
    // researched technologies
    for (const k of this.T[team].techs) {
      const e = TECH[k].eff || {}, c = e.cls?.[base.cls], un = e.unit?.[type];
      if (c) { if (c.hpAdd) d.hp += c.hpAdd; if (c.hpMul) d.hp = Math.round(d.hp * c.hpMul); if (c.arm) d.arm += c.arm; }
      if (un) { if (un.hp) d.hp = Math.round(d.hp * un.hp); if (un.dmg) d.dmg += un.dmg; }
      const melee = base.melee && base.cls !== 'civ', ranged = base.ranged && !base.stone;
      if (e.melee && melee) d.dmg += e.melee;
      if (e.ranged && ranged) d.dmg += e.ranged; if (e.rangedRng && ranged) d.rng += e.rangedRng; if (e.pierce && ranged) d.pierce = (d.pierce || 0) + e.pierce;
      if (e.armor && (base.cls === 'inf' || base.cls === 'cav' || base.cls === 'hero')) d.arm += e.armor;
      if (e.elite && civ.unique?.type === type) { d.hp = Math.round(d.hp * 1.25); d.dmg *= 1.25; }
      const y = e.sky; if (y && base.sky && base.cls !== 'civ' && (!y.only || y.only.includes(type))) { if (y.hp) d.hp = Math.round(d.hp * y.hp); if (y.dmg) d.dmg *= y.dmg; if (y.spd) d.spd *= y.spd; if (y.arm) d.arm += y.arm; if (y.rng) d.rng += base.rng < 5 ? .4 : y.rng; }
    }
    const cm = (m.cost || 1) * (civ.unitCost?.[type] || 1);
    if (base.cost && cm !== 1) d.cost = Object.fromEntries(Object.entries(base.cost).map(([k, v]) => [k, Math.round(v * cm)]));
    this.statCache.set(key, d); return d;
  }
  /** A building's numbers for this side (the Skyborn's hall is a ship: `as` in skydata.js). */
  bd(team, type) { const as = this.civ[team].as?.[type]; return as ? (this.laid || (this.laid = {}))[as] || (this.laid[as] = { ...BD[type], ...BD[as] }) : BD[type]; }
  /** What a building can train for this team (its civilization's unique unit included). */
  trainsFor(b) { const list = [...(b.d.trains || [])], u = this.civ[b.team].unique; if (u && (u.at === b.type || b.type === 'castle')) list.push(u.type); return list; }
  castleText() {
    if (this.mode !== 'castle' || !this.castleHold) return '';
    const f = s => `${Math.max(0, CASTLE_HOLD - s) / 60 | 0}:${String(Math.max(0, CASTLE_HOLD - s) % 60 | 0).padStart(2, '0')}`;
    const [a, b] = this.castleHold; if (!a && !b) return '🏰 Build a Castle (Castle Age) and hold it 5:00 to win';
    return (a ? `🏰 Your Castle: <b>${f(a)}</b> to victory` : '') + (a && b ? ' · ' : '') + (b ? `<span style="color:#ff8a7a">Enemy Castle: <b>${f(b)}</b> — destroy it!</span>` : '');
  }
  ageOK(team, def) { return (def.age || 0) <= this.T[team].age; }
  queuedTech(team, key) { return this.blds.some(b => b.alive && b.team === team && b.queue.some(q => q.tech === key)); }
  /** Technologies this building offers right now (age reached, prerequisite researched, not done or queued). */
  techsFor(b) {
    const T = this.T[b.team], uq = this.civ[b.team].unique?.at;
    return Object.keys(TECH).filter(k => { const t = TECH[k]; return !t.sky === !this.civ[b.team].sky && (t.at === b.type || (t.at === 'unique' && uq === b.type)) && !T.techs.has(k) && (!t.req || T.techs.has(t.req)) && !this.queuedTech(b.team, k) && !(t.toAge && T.age >= t.toAge); });
  }
  research(b, key) {
    const t = TECH[key]; if (!b.built || !this.techsFor(b).includes(key)) return 'no';
    if ((t.age || 0) > this.T[b.team].age) return 'age';
    if (t.toAge && this.blds.some(o => o.alive && o.team === b.team && o.queue.some(q => TECH[q.tech]?.toAge))) return 'no';
    if (b.queue.length >= 5) return 'full'; if (!this.afford(b.team, t.cost)) return 'cost';
    this.pay(b.team, t.cost); b.queue.push({ tech: key, t: 0 }); return 'ok';
  }
  /** Apply a finished technology to the team (and to every existing unit/building). */
  // ---------- God mode ----------
  cheatOn(team, key) { return !!this.god?.on && !!this.god.T[team]?.[key]; }
  /** Switch a cheat on/off for a side: res (infinite resources), build (instant building & training), pop (no population limit), hero (invincible Commander). */
  cheat(team, key, val) {
    if (!this.god?.on || !this.god.T[team]) return;
    this.god.T[team][key] = !!val;
    if (key === 'res' && val) for (const r of ['f', 'w', 'g', 's']) this.T[team][r] = Math.max(this.T[team][r] || 0, 99999);
  }
  /** Jump to the next age at once. */
  cheatAge(team) {
    if (!this.god?.on) return; const T = this.T[team], k = Object.keys(TECH).find(k => TECH[k].toAge === T.age + 1 && !TECH[k].sky === !this.civ[team].sky);
    if (k) { this.applyTech(team, k); if (team === 0) this.toast(`Advanced: ${ageNames(this.civKeys[0])[T.age]}!`); }
  }
  /** Drop n units of any type (including dragons and war machines) at a spot. */
  cheatSpawn(team, type, x, z, n = 1) {
    if (!this.god?.on || !UD[type]) return 0; let k = 0;
    let goal = null, bd = 1e9; if (team && !this.pvp) for (const o of [...this.units, ...this.blds]) if (o.alive && o.team !== team && !o.boarded && (o.kind === 'unit' || o.type === 'hall')) { const d = Math.hypot(o.x - x, o.z - z); if (d < bd) { bd = d; goal = o; } }
    for (let i = 0; i < n; i++) { const a = i * 2.4, d = n > 1 ? .8 + i * .25 : 0, u = this.spawnUnit(team, type, x + Math.cos(a) * d, z + Math.sin(a) * d); if (!u) continue; k++; if (goal) { u.waitT = this.time + 45; if (u.d.acq) this.amove(u, goal.x, goal.z); } } // (summoned as an enemy: he goes for the nearest of your men at once; the computer calls him to its army later)
    this.recount?.(); return k;
  }
  applyTech(team, key) {
    const t = TECH[key], e = t.eff || {}, T = this.T[team]; T.techs.add(key);
    if (t.toAge) { T.age = t.toAge; this.figures?.setAge?.(team, T.age); }
    if (e.gatherAll) for (const r of ['f', 'w', 'g', 's']) T.gm[r] = (T.gm[r] || 1) * e.gatherAll;
    if (e.gather) for (const [r, v] of Object.entries(e.gather)) T.gm[r] *= v;
    if (e.carry) T.carry += e.carry; if (e.fish) T.fish *= e.fish;
    if (e.power) T.power *= e.power; if (e.drop) T.dropK *= e.drop; if (e.guns) T.guns += e.guns; if (e.gunRng) T.gunRng += e.gunRng; // (the Skyborn's)
    if (e.farm) { T.farm *= e.farm; for (const b of this.blds) if (b.alive && b.team === team && b.type === 'farm') b.food *= e.farm; }
    const scaleB = (b, k) => { b.maxHp *= k; b.hp *= k; };
    if (e.bldHp) { T.bldHp *= e.bldHp; for (const b of this.blds) if (b.alive && b.team === team) scaleB(b, e.bldHp); }
    if (e.hallUp) for (const b of this.blds) if (b.alive && b.team === team && b.type === 'hall') scaleB(b, 1.5);
    if (e.wallUp) for (const b of this.blds) if (b.alive && b.team === team && b.d.wall) scaleB(b, 2.5);
    if (e.towerUp) for (const b of this.blds) if (b.alive && b.team === team && b.type === 'tower') scaleB(b, 1.6);
    if (e.towerUp2) for (const b of this.blds) if (b.alive && b.team === team && b.type === 'tower') scaleB(b, 1.6);
    if (e.wallUp2) for (const b of this.blds) if (b.alive && b.team === team && b.d.wall) scaleB(b, 2); // (buildings placed later get the same through bldMul)
    this.statCache.clear();
    for (const u of this.units) if (u.alive && u.team === team) { const nd = this.stat(team, u.type), hp = nd.hp * (1 + .1 * (u.vet || 0)); u.hp = u.hp * hp / u.maxHp; u.maxHp = hp; u.d = nd; } // (veterans keep the extra health of their rank)
    if (t.toAge || e.hallUp || e.towerUp || e.towerUp2 || e.wallUp || e.wallUp2) this.refreshLooks(team);
    this.onTech?.(team, key);
  }
  look(team) { const T = this.T[team]; return { civ: this.civKeys?.[team], age: T.age, fort: T.techs.has('fortify'), guard: T.techs.has('guardtower'), keep: T.techs.has('keeps'), stone: T.techs.has('stonewalls'), castle: T.techs.has('fortresswalls') }; }
  /** Buildings change style with each age / upgrade. */
  refreshLooks(team) {
    const look = this.look(team);
    for (const b of this.blds) if (b.alive && b.team === team && b.built) { if (b.mesh.isMesh) b.mesh.geometry = buildingGeo(b.type, team, { ...look, conn: this.wallConn(b) }); else if (b.type === 'hall' && !!look.fort !== !!b.mesh.userData.fort) this.newMesh(b); } // (a bought hall only changes when it is fortified)
  }
  /** Which sides (1 E, 2 S, 4 W, 8 N) of a wall/gate join another wall or gate of the same team. */
  wallConn(b) { if (!b.d.wall) return 0; let m = 0; [[1, 0], [0, 1], [-1, 0], [0, -1]].forEach(([dx, dz], k) => { const o = bldAt[(b.cz + dz) * N + b.cx + dx]; if (o && o !== b && o.alive && o.d.wall && o.team === b.team && b.cx + dx >= 0 && b.cx + dx < N) m |= 1 << k; }); return m; }
  /** Re-shape a wall piece and its neighbours so the line joins up. */
  joinWalls(b) { for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1]]) { const o = bldAt[(b.cz + dz) * N + b.cx + dx]; if (o && o.alive && o.d.wall && o.mesh.isMesh) o.mesh.geometry = buildingGeo(o.type, o.team, { ...this.look(o.team), conn: this.wallConn(o) }); } }
  /** The Commander calls his horse (or gets down). Swaps the model, keeps his health share. */
  setMount(u, on) {
    const nt = on ? 'herohorse' : 'hero'; if (!u.alive || (u.type !== 'hero' && u.type !== 'herohorse') || u.type === nt) return false; // the Wizard and the Captain walk
    const f = u.hp / u.maxHp; u.batch.release(u.slot);
    u.type = nt; u.d = this.stat(u.team, nt); u.batch = this.figures.get(u.team, nt); u.slot = u.batch.alloc();
    u.maxHp = u.d.hp * (1 + .1 * (u.vet || 0)); u.hp = f * u.maxHp; u.scale = u.d.scale || 1; this.onMount?.(u, on); return true;
  }
  /** Send the nearest available peasants (idle first) to gather a resource. Returns how many went. */
  sendPeasants(team, res, n = 1) {
    const peas = this.units.filter(u => u.alive && u.team === team && u.type === 'peasant' && !u.boarded && !u.possessed && !(u.task.type === 'gather' && u.task.res === res) && u.task.type !== 'build' && u.task.type !== 'repair');
    peas.sort((a, b) => ((a.task.type === 'idle' ? 0 : 40) + dist(a, res)) - ((b.task.type === 'idle' ? 0 : 40) + dist(b, res)));
    let k = 0; for (const u of peas) if (k < n && this.gather(u, res) !== false) k++; return k; // (somebody who can't get there stays at his work)
  }
  /** Town bell: peasants near the Town Hall hide inside it (more arrows) and stay there until it rings again for the all clear. */
  ringBell(team) {
    const T = this.T[team], halls = this.blds.filter(b => b.alive && b.built && b.team === team && b.type === 'hall'); if (!halls.length) return 0;
    if (T.bell && this.units.some(u => u.alive && u.team === team && u.task.type === 'garrison')) { for (const h of halls) this.ungarrison(h); return -1; }
    let n = 0;
    for (const u of this.units) if (u.alive && u.team === team && u.type === 'peasant' && !u.possessed) {
      if (u.task.type === 'garrison') { n++; continue; } if (u.boarded) continue; // (some have run for it already; those at sea stay aboard)
      let h = halls[0], bd = 1e9; for (const o of halls) { const d = dist(o, u); if (d < bd) { bd = d; h = o; } }
      if (bd < 45) { this.shelter(u, h); n++; }
    }
    T.bell = n > 0; return n;
  }
  /** A peasant runs for the Town Hall and remembers what he was doing (any new order on the way makes him forget it). */
  shelter(u, h) { if (u.task.type === 'garrison') return; const t = u.task; this.setTask(u, { type: 'garrison', b: h }); u.bellTask = t; }
  /** In through the door; what he carries goes into the store. His task stays 'garrison' while he is inside. */
  enterHall(u, h) {
    if (u.carry) { const got = Math.floor(u.carry.amt + .001); if (got) { this.T[u.team][u.carry.rt] += got; this.onDeposit?.(u, h, u.carry.rt, got); } u.carry = null; }
    u.path = null; u.selected = false; u.boarded = h; h.cargo.push(u); h.calm = 0;
  }
  /** All clear: everybody comes out and goes back to work, also those who were still running or found the hall full. */
  ungarrison(b) {
    const out = b.cargo || []; b.cargo = []; if (b.type !== 'pod') this.T[b.team].bell = false;
    out.forEach((u, i) => {
      const a = i / Math.max(1, out.length) * TAU, p = nearestWalkable(b.x + Math.cos(a) * (b.size / 2 + 1), b.z + Math.sin(a) * (b.size / 2 + 1), 6) || { x: b.x, z: b.z + b.size };
      u.x = p.x; u.z = p.z; u.boarded = null; this.resumeWork(u);
    });
    for (const u of this.units) if (u.alive && u.task.type === 'garrison' && u.task.b === b) this.resumeWork(u);
  }
  /** Back to what a sheltering peasant was doing before. */
  resumeWork(u) {
    let t = u.bellTask; if (t?.type === 'return' && !u.carry) t = t.back; // (his goods are in the store)
    this.setTask(u, { type: 'idle' }); if (!t || t.type === 'garrison' || t.type === 'attack') return;
    if (t.type !== 'farm') this.setTask(u, t); // (a felled tree, a finished or a lost building: those tasks look for the next one themselves)
    else if (!t.b.alive || !this.farm(u, t.b)) { const r = this.nearestRes(t.b.x, t.b.z, 'f', 20); if (r) this.gather(u, r); } // his field is gone or taken
  }

  // ---------------- spawning ----------------
  walkFor(u) { return u.d.ship ? navCell : this.landWalk[u.team] || (this.landWalk[u.team] = (cx, cz) => cellWalk(cx, cz) || (cx >= 0 && cz >= 0 && cx < N && cz < N && blocked[cz * N + cx] === 8 && bldAt[cz * N + cx]?.team === u.team)); }
  /** God-mode creatures may be on the field before their models have loaded (a saved or online game): swap the stand-ins. */
  refreshFigures() { for (const u of this.units) if (u.batch.standIn) { const b = this.figures.get(u.team, u.d.fig || u.type); if (b !== u.batch) { u.batch = b; u.slot = b.alloc(); } } }
  spawnUnit(team, type, x, z) {
    const p = nearestWalkable(x, z, UD[type].ship ? 14 : 10, UD[type].ship ? navCell : cellWalk) || { x, z };
    const d = this.stat(team, type), batch = this.figures.get(team, d.fig || type);
    if (!batch.free.length && batch.used >= 300) { const old = this.units.find(o => o.dead && o.batch === batch); if (old) { batch.release(old.slot); this.units.splice(this.units.indexOf(old), 1); } } // make room: clear the oldest body
    const u = {
      id: nextId++, kind: 'unit', type, team, d, x: p.x, z: p.z, y: heightAt(p.x, p.z), yaw: team === 0 ? Math.PI * .75 : -Math.PI * .25,
      hp: d.hp, maxHp: d.hp, task: { type: 'idle' }, path: null, carry: null, cd: 0, swingT: 1, phase: Math.random() * 6, speedNow: 0,
      batch, slot: batch.alloc(), alive: true, cargo: d.carry ? [] : null, boarded: null, dead: false, deathT: 0, selected: false, possessed: false, scale: d.scale || 1, think: Math.random() * .5, morale: 100, routed: 0, run: 0, px: p.x, pz: p.z, gs: 0, vx: 0, vz: 0, slipT: 0, side: 0, there: false, atX: NaN, atZ: NaN, out: null,
    };
    this.units.push(u); return u;
  }
  canPlace(type, cx, cz, team = 0) {
    const s = BD[type].size; let lo = 1e9, hi = -1e9;
    if (BD[type].dock) { // docks sit on the shoreline: part on the bank, part over the water, with boat-deep water alongside
      let w = 0, l = 0;
      for (let z = cz; z < cz + s; z++) for (let x = cx; x < cx + s; x++) {
        if (x < 4 || z < 4 || x >= N - 4 || z >= N - 4) return false;
        const i = z * N + x, v = blocked[i];
        if (navBlock[i] || bldAt[i]) return false;
        const low = Math.min(heightAt(x, z), heightAt(x + 1, z), heightAt(x, z + 1), heightAt(x + 1, z + 1));
        if (v === 0) { l++; if (low < WL + .05) w++; } // a bank cell that dips into the water counts for both
        else if (v === 1 && low < WL + .15) w++;           // the water and the muddy edge (not a cliff)
        else return false;                                  // trees, rocks, buildings, cliffs
      }
      if (w < 2 || l < 1) return false;
      for (let z = cz - 2; z < cz + s + 2; z++) for (let x = cx - 2; x < cx + s + 2; x++) if (navCell(x, z)) return true; // ships can reach it
      return false;
    }
    for (let z = cz; z < cz + s; z++) for (let x = cx; x < cx + s; x++) {
      if (x < 4 || z < 4 || x >= N - 4 || z >= N - 4 || blocked[z * N + x] !== 0) return false;
      const h = heightAt(x + .5, z + .5); lo = Math.min(lo, h); hi = Math.max(hi, h);
    }
    if (hi - lo > 1.3) return false;
    for (const u of this.units) if (u.alive && !BD[type].walk && u.x > cx - .3 && u.x < cx + s + .3 && u.z > cz - .3 && u.z < cz + s + .3 && u.team !== team) return false; // (your own people step aside)
    return true;
  }
  /** How much stronger than the plain one a side's new building is: its people, Masonry, and the wall, tower and Town Hall upgrades it has researched. */
  bldMul(team, type) {
    const T = this.T[team], up = (k, v) => (T.techs.has(k) ? v : 1);
    return (this.civ[team].bld || 1) * T.bldHp * (BD[type].wall ? up('stonewalls', 2.5) * up('fortresswalls', 2) : type === 'tower' ? up('guardtower', 1.6) * up('keeps', 1.6) : type === 'hall' ? up('fortify', 1.5) : 1);
  }
  /** How much food a freshly sown field holds. */
  farmFood(team) { return BD.farm.food * (this.civ[team].farm || 1) * this.T[team].farm; }
  placeBuilding(team, type, cx, cz, built = false) {
    const d = this.bd(team, type), s = d.size, maxHp = Math.round(d.hp * this.bldMul(team, type)), x = cx + s / 2, z = cz + s / 2;
    let y = 1e9; for (let k = 0; k <= s; k++) y = Math.min(y, heightAt(cx + k, cz), heightAt(cx + k, cz + s), heightAt(cx, cz + k), heightAt(cx + s, cz + k));
    if (d.dock) y = WL + .02;
    if (d.sky) { let up = y; for (let j = 0; j <= s; j++) for (let i = 0; i <= s; i++) up = Math.max(up, heightAt(cx + i, cz + j)); y = Math.min(up - .04, y + .7); } // (their feet reach .8 m into the ground)
    const mesh = buildingMesh(type, team, this.Q.shadow > 0, this.look(team)); mesh.position.set(x, y + .05, z);
    mesh.rotation.y = (team === 0) !== !!this.puppet || d.wall ? 0 : Math.PI; this.scene.add(mesh); // (an online guest looks from the other side: the same fronts for both players)
    if (type === 'farm') { // a field lies on the slope as the land does
      const q = s / 2, f = Math.cos(mesh.rotation.y), gx = (heightAt(x + q, z) - heightAt(x - q, z)) / s, gz = (heightAt(x, z + q) - heightAt(x, z - q)) / s; let up = -1e9;
      for (let j = 0; j <= s; j++) for (let i = 0; i <= s; i++) up = Math.max(up, heightAt(cx + i, cz + j) - gx * (cx + i - x) - gz * (cz + j - z));
      y = up - .06; mesh.rotation.set(-Math.atan(gz) * f, mesh.rotation.y, Math.atan(gx) * f, 'YXZ'); mesh.position.y = y + .05;
    }
    const b = { id: nextId++, kind: 'bld', type, team, d, x, z, y, cx, cz, size: s, hp: built ? maxHp : d.sky ? maxHp * .25 : 1, maxHp, built, progress: built ? 1 : 0, queue: [], rally: null, mesh, alive: true, atkCd: 1, food: d.food ? this.farmFood(team) : 0, farmer: null, cargo: type === 'hall' || type === 'pod' ? [] : null, selected: false };
    b.prev = [];
    for (let zz = cz; zz < cz + s; zz++) for (let xx = cx; xx < cx + s; xx++) { const i = zz * N + xx; b.prev.push([i, blocked[i]]); blocked[i] = d.walk ? 7 : d.gate ? 8 : 4; bldAt[i] = b; if (d.dock) navBlock[i] = 1; }
    regrid(b.prev);
    // push units out of the footprint
    if (!d.walk) for (const u of this.units) if (u.alive && bldAt[(u.z | 0) * N + (u.x | 0)] === b) { const p = nearestWalkable(u.x, u.z, 6); if (p) { u.x = p.x; u.z = p.z; u.path = null; } }
    if (!d.walk) for (const a of animals) if (a.alive && bldAt[(a.z | 0) * N + (a.x | 0)] === b) { const p = nearestWalkable(a.x, a.z, 8); if (p) { a.x = p.x; a.z = p.z; a.going = false; } }
    this.setBuildVisual(b);
    this.blds.push(b); if (d.wall) { if (d.gate) for (const u of this.units) if (u.alive && u.team === team) u.path = null; this.joinWalls(b); } this.recount(); return b;
  }
  /** Remove a building without rubble or events (used when loading a save). */
  unplace(b) { b.alive = false; b.raise?.drop(); b.mesh.removeFromParent(); b.scaffold?.removeFromParent(); b.ring?.removeFromParent(); for (const [i, v] of b.prev) { blocked[i] = v; bldAt[i] = null; navBlock[i] = 0; } regrid(b.prev); if (b.d.wall) this.joinWalls(b); }
  /** The 3D models (`has`: by type) came after the game had begun, on a very slow first visit: put them in the place of the built-in shapes. */
  newModels(has) {
    for (const b of this.blds) if (b.alive && b.mesh.isMesh && has[b.type]) this.newMesh(b);
  }
  /** Draw a building afresh, standing where it stood. */
  newMesh(b) { b.raise?.drop(); b.raise = null; const o = b.mesh, m = b.mesh = buildingMesh(b.type, b.team, this.Q.shadow > 0, this.look(b.team)); m.position.copy(o.position); m.rotation.copy(o.rotation); m.visible = o.visible; o.removeFromParent(); this.scene.add(m); this.setBuildVisual(b); }
  setBuildVisual(b) {
    if (b.d.sky) { this.onDropVisual?.(b); return; } // (it falls from the sky: dropfx.js)
    const site = !b.built && b.type !== 'farm' && (!b.d.wall || b.d.wtower); // (fields and walls are too low for a scaffold: they just grow)
    if (site) { if (!b.raise) b.raise = new Raise(b.mesh); b.raise.to(b.progress); } else if (b.raise) { b.raise.done(); b.raise = null; }
    b.mesh.scale.set(1, b.built || site ? 1 : .12 + .88 * b.progress, 1);
    if (site && !b.scaffold) {
      const box = new THREE.Box3().setFromObject(b.mesh), h = Math.round(Math.min(9, Math.max(2.2, (box.max.y - box.min.y) * .72)) * 2) / 2;
      b.scaffold = new THREE.Mesh(scaffoldGeo(b.size, h), M.vc); b.scaffold.position.copy(b.mesh.position); b.scaffold.castShadow = true; this.scene.add(b.scaffold); }
    if (b.built && b.scaffold) { b.scaffold.removeFromParent(); b.scaffold = null; }
  }

  // ---------------- queries ----------------
  enemiesOf(t) { return t === 0 ? 1 : 0; }
  rebuildHash() {
    for (const l of this.hash.values()) l.length = 0; // (the lists are used again: no garbage)
    for (const u of this.units) { u.onMe = 0; if (u.alive && !u.boarded && !u.indoors) { const k = ((u.x / 8) | 0) + ((u.z / 8) | 0) * 32; let l = this.hash.get(k); if (!l) this.hash.set(k, l = []); l.push(u); } }
    for (const u of this.units) if (u.alive && u.task.type === 'attack' && u.task.t.kind === 'unit' && dist(u, u.task.t) < u.d.rng + 8) u.task.t.onMe++; // how many are after him
  }
  /** How many can get at this one: round a man on foot there is room for five, round a horse or a hero for more; archers can stand behind. */
  room(e, by) { return Math.max(e.d.hero ? 9 : 5 * Math.max(1, e.d.rad / .42), e.hp / 30) + (by.d?.ranged ? 4 : 0); }
  taken(e, by) { return (e.onMe || 0) >= this.room(e, by); }
  unitsNear(x, z, r, fn) {
    const G = SIZE / 8 - 1, x0 = Math.max(0, ((x - r) / 8) | 0), x1 = Math.min(G, ((x + r) / 8) | 0), z0 = Math.max(0, ((z - r) / 8) | 0), z1 = Math.min(G, ((z + r) / 8) | 0); // 8 m cells over the whole map
    for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) { const l = this.hash.get(gx + gz * 32); if (l) for (const u of l) fn(u); }
  }
  /** spread: leave the ones alone who have their hands full already (1 = unless there is nobody else, 2 = always). An army doesn't run after one man. */
  nearestEnemy(src, r, inclBld = true, armed = false, spread = 0) {
    let best = null, bd = r, any = null, ad = r;
    const landMelee = src.d?.melee && !src.d?.ship;
    this.unitsNear(src.x, src.z, r, u => { if (u.team !== src.team && u.alive && !(landMelee && u.d.ship) && (!armed || u.d.acq)) { const d = dist(u, src); if (d < bd && !(u.d.high && landMelee && !src.d.fly)) { if ((spread && this.taken(u, src)) || (landMelee && d < 3 && this.walled(src, u))) { if (d < ad) { ad = d; any = u; } } else { bd = d; best = u; } } } });
    if (!best && spread < 2) best = any; // (nobody else but one with his hands full, or one behind a wall)
    if (!best && inclBld) for (const b of this.blds) if (b.alive && b.team !== src.team && !b.quiet) { const d = this.edgeDist(src, b); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  edgeDist(p, b) { const h = b.size / 2, dx = Math.max(Math.abs(p.x - b.x) - h, 0), dz = Math.max(Math.abs(p.z - b.z) - h, 0); return Math.hypot(dx, dz); }
  /** Does a wall, a gate or a wall tower stand between these two? No blade gets past it (a fence is low enough to strike over). */
  walled(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, n = Math.ceil(Math.hypot(dx, dz) / .25), ca = (a.z | 0) * N + (a.x | 0), cb = (b.z | 0) * N + (b.x | 0);
    for (let i = 1; i < n; i++) { const c = (a.z + dz * i / n | 0) * N + (a.x + dx * i / n | 0), w = c === ca || c === cb ? null : bldAt[c]; if (w && w.alive && w.d.wall && w.type !== 'fence' && (w.built || w.progress > .4)) return true; }
    return false;
  }
  reachDist(u, t) { return t.kind === 'bld' ? this.edgeDist(u, t) : dist(u, t) - (t.d?.rad ?? t.r ?? .5) - u.d.rad * .5; }
  nearestDrop(u) { let best = null, bd = 1e9, any = null, ad = 1e9; for (const b of this.blds) if (b.alive && b.built && b.team === u.team && b.d.drop && (typeof b.d.drop !== 'string' || !u.carry || b.d.drop.includes(u.carry.rt)) && (!u.d.ship || b.d.dock)) { const d = this.edgeDist(u, b); if (d < bd && (u.boarded || canReach(this.walkFor(u), u.x, u.z, b.x, b.z, b.size / 2 + (u.d.ship ? 1.6 : .9)))) { bd = d; best = b; } else if (d < ad) { ad = d; any = b; } } return best || any; }
  /** Bears, wolves and boars: notice anyone who wanders close (boars only when hurt), and maul whoever they are chasing. */
  bears(dt) {
    if ((this.bearT = (this.bearT || 0) + dt) > .5) { this.bearT = 0; for (const a of animals) if (a.bear && a.alive && a.hp > 0 && !a.angry && !(a.calmT > this.time) && BEASTS[a.sp || 'bear'].sense) { let best = null, bd = BEASTS[a.sp || 'bear'].sense; this.unitsNear(a.x, a.z, bd, u => { if (u.alive && !u.d.ship && !u.d.fly && !u.boarded) { const d = Math.hypot(u.x - a.x, u.z - a.z); if (d < bd) { bd = d; best = u; } } }); if (best) { a.angry = best; packJoin(a, best); this.onBear?.(a, best); } } }
    for (const a of animals) {
      if (a.kick) { const k = a.kick; a.kick = null; if (a.hp > 0 && k.alive && Math.hypot(k.x - a.x, k.z - a.z) < 2.8) this.damage(k, 4, k.possessed ? a : null); } // an elk's kick
      const e = a.bear && a.hp > 0 && a.angry; if (!e || !e.alive) continue;
      const W = BEASTS[a.sp || 'bear'];
      if (Math.hypot(e.x - a.x, e.z - a.z) < 2 && this.time - a.biteAt > W.gap && !this.walled(a, e)) {
        a.biteAt = this.time; this.damage(e, W.bite[e.type === 'peasant' ? 0 : 1], e.possessed ? a : null); // (hero view: the guard and the dodge count, and you see where it came from)
        if (e.alive && e.type !== 'peasant' && e.d.dmg > 0 && !e.possessed && (e.task.type === 'idle' || e.task.type === 'move' && !e.task.forced)) this.attack(e, a); // soldiers fight back
      }
    }
  }
  nearestRes(x, z, rt, r = 18, fish = false, by = null, not = null) { let best = null, bd = r; for (const s of resources) if (s.alive && s.rt === rt && !!s.fish === fish && !(s.bear && s.hp > 0)) { const d = Math.hypot(s.x - x, s.z - z); if (d < bd && s !== not && (!by || this.reaches(by, s))) { bd = d; best = s; } } return best; }
  recount() {
    for (const t of this.T) { t.pop = 0; t.cap = 0; }
    for (const u of this.units) if (u.alive) this.T[u.team].pop++;
    for (const b of this.blds) if (b.alive && (b.built || (b.d.sky && b.type === 'hall')) && b.d.pop) this.T[b.team].cap += b.d.pop;
    for (const t of this.T) t.cap = Math.min(MAX_POP, t.cap);
  }
  /** No room for one more person? */
  full(team) { const T = this.T[team]; return T.pop >= T.cap && !this.cheatOn(team, 'pop'); }
  afford(team, cost) { const t = this.T[team]; return (t.f >= (cost.f || 0)) && (t.w >= (cost.w || 0)) && (t.g >= (cost.g || 0)) && ((t.s || 0) >= (cost.s || 0)); }
  pay(team, cost, sign = 1) { const t = this.T[team]; t.f -= sign * (cost.f || 0); t.w -= sign * (cost.w || 0); t.g -= sign * (cost.g || 0); t.s = (t.s || 0) - sign * (cost.s || 0); }
  /** Market: buy or sell 100 food, wood or stone for gold. Prices move with every trade. */
  trade(team, rt, buy) {
    const T = this.T[team], P = T.price || (T.price = { f: 100, w: 100, s: 100 }), p = Math.round(P[rt] * (buy ? 1.3 : .7));
    if (!this.blds.some(b => b.alive && b.built && b.team === team && b.d.market)) return 'no';
    if (buy) { if (T.g < p) return 'cost'; T.g -= p; T[rt] += 100; P[rt] = Math.min(400, P[rt] * 1.04); }
    else { if (T[rt] < 100) return 'cost'; T[rt] -= 100; T.g += p; P[rt] = Math.max(25, P[rt] * .96); }
    return 'ok';
  }
  tradePrice(team, rt, buy) { const P = this.T[team].price || { f: 100, w: 100, s: 100 }; return Math.round(P[rt] * (buy ? 1.3 : .7)); }
  has(team, type) { return this.blds.some(b => b.alive && b.built && b.team === team && b.type === type); }

  // ---------------- orders ----------------
  setTask(u, task) {
    if (u.task.type === 'garrison') { if (!u.boarded) u.bellTask = null; else { if (task.type !== 'idle') u.bellTask = task; return; } } // inside the Town Hall: he'll do it when he comes out
    if (task.type !== 'idle') u.faceYaw = null; if (task.type === 'return' && task.back?.type === 'farm') task.b = task.back.b; // (carrying its food home: the field stays his)
    u.task = task; u.path = null; u.repath = 0;
  }
  moveTo(u, x, z) { this.setTask(u, { type: 'move', x, z }); }
  /** Can he get at it at all? A gunship flies too high for any blade. */
  canHit(u, e) { return !e.d?.high || !!u.d.ranged || !!u.d.fly; }
  attack(u, t, resume) { if (!this.canHit(u, t)) { if (u.team === 0 && !resume && this.time - (this.lastHigh ?? -9) > 6) { this.lastHigh = this.time; this.toast(`${t.d.plural} fly too high for blades. Send archers, or lure them over your towers.`, 3.5); } return; } this.setTask(u, { type: 'attack', t, resume }); }
  amove(u, x, z) { this.setTask(u, { type: 'amove', x, z }); }
  /** Where a building sends its new units: a spot, or something to gather. */
  setRally(b, x, z, res) { b.rally = res ? { x, z, res } : { x, z }; }
  /** How eagerly troops chase: 'aggressive', 'defensive' or 'hold'. (Orders are methods, so that an online guest's buttons can send them: net.js.) */
  setStance(units, s) { for (const u of units) u.stance = s; }
  /** Pull down one of your own buildings (never the last Town Hall). */
  demolish(b) { if (b.type === 'hall' && !this.blds.some(o => o !== b && o.alive && o.team === b.team && o.type === 'hall')) return false; this.kill(b); return true; }
  /** Everything a mining robot digs is ore. */
  goodOf(u, r) { return this.civ[u.team].sky && r.rt === 's' ? 'g' : r.rt; }
  gather(u, res) {
    if (res.fish ? !u.d.fisher : u.type !== 'peasant') return this.moveTo(u, res.x, res.z);
    if (this.civ[u.team].sky && res.rt !== 'g' && res.rt !== 's') { if (u.team === 0 && this.time - (this.lastOre ?? -9) > 8) { this.lastOre = this.time; this.toast('Robots only dig ore: send them to a gold vein or to grey stone.', 3); } this.moveTo(u, res.x, res.z); return false; }
    if (!this.reaches(u, res)) { // in the middle of a wood: the tree beside it will do. Nothing there either: a player's villagers carry on with what they were doing
      const q = this.nearestRes(res.x, res.z, res.rt, 6, !!res.fish, u) || (u.team === 0 || this.pvp ? null : this.nearestRes(u.x, u.z, res.rt, 40, !!res.fish, u));
      if (!q) { this.cantReach(u, res.x, res.z); return false; } res = q;
    }
    this.setTask(u, { type: 'gather', res });
  }
  /** Can u walk (or sail) to where this can be gathered? (Animals move about, so they always count as within reach.) */
  reaches(u, r) { return !!(u.boarded || (r.animal && r.hp > 0)) || canReach(this.walkFor(u), u.x, u.z, r.x, r.z, r.r + (u.d.ship ? 1.6 : .95)); }
  /** Nothing of that kind is left nearby: the people wait for new work, and their lord is told (once in a while). */
  usedUp(u, r) {
    const D = this.dryT || (this.dryT = {}); if (u.team !== 0 || this.time - (D[r.rt] ?? -99) < 45) return; D[r.rt] = this.time;
    this.onAlert?.(r.x, r.z, 'info', r.fish ? 'The fish here are gone: your boats need new waters.' : `The ${goods(this.civKeys[0])[r.rt]} here is used up: your ${u.d.plural.toLowerCase()} need new work.`, 1, 4);
  }
  /** Still can't get at it after a while: something else of the kind near by, or stop. */
  otherRes(u, r) { const q = this.nearestRes(u.x, u.z, r.rt, 25, !!r.fish, u, r) || this.oreBy(u, r); if (q) this.gather(u, q); else this.setTask(u, { type: 'idle' }); }
  /** A robot's vein is empty: the other kind of ore near by will do as well. */
  oreBy(u, r, d = 26) { return this.civ[u.team].sky ? this.nearestRes(r.x, r.z, r.rt === 'g' ? 's' : 'g', d, false, u) : null; }
  cantReach(u, x, z) { if (u.team === 0) this.farT = this.time; if (u.team === 0 && !u.d.ship && this.time - (this.lastFar ?? -9) > 5) { this.lastFar = this.time; const past = ok => freeWay((cx, cz) => { const b = bldAt[cz * N + cx]; return cellWalk(cx, cz) || !!b && ok(b); }, u.x, u.z, x, z), mine = b => b.team === u.team;
    this.toast(past(() => false) ? 'They can\'t get close enough to it: there is no room to stand beside it.' : past(b => mine(b) && b.d.wall) ? 'Your own walls are in the way. Build a Gate so your people can get through.' : past(mine) ? 'One of your own buildings blocks the way there.' : past(b => b.d.wall) ? 'Walls are in the way. Attack them to break through.' : overWater(this.walkFor(u), x, z) ? 'They can\'t walk there. Build a Dock and take them over the water in a Transport Ship.' : 'They can\'t get there: something is in the way.', 4); } }
  /** A free place to work at, round a mine, a bush or a tree: the nearest one nobody else has taken (null = all taken). */
  seat(u, r) {
    const R = r.r + .75, n = Math.max(6, Math.round(R * 6.6)), S = r.seats || (r.seats = []), wk = this.walkFor(u); let best = null, bi = 0, bd = 1e9;
    for (let i = 0; i < n; i++) {
      const o = S[i]; if (o && o !== u && o.alive && o.task.res === r && o.task.at === i) continue;
      const x = r.x + Math.sin(i / n * 6.283) * R, z = r.z + Math.cos(i / n * 6.283) * R, d = Math.hypot(x - u.x, z - u.z); if (d < bd && wk(x | 0, z | 0)) { bd = d; bi = i; best = { x, z }; }
    }
    if (best) { S[bi] = u; u.task.at = bi; } return best;
  }
  /** Game for a villager Hunt order: fallen animals with meat left come first, then deer, foxes and farm animals. Never a living bear, wolf or boar
   *  (tap one yourself to take it on). */
  huntTarget(x, z, r = 70) { let best = null, bd = r; for (const a of animals) if (a.alive && a.amt > 0 && !(a.bear && a.hp > 0)) { const d = Math.hypot(a.x - x, a.z - z) - (a.hp <= 0 ? 8 : 0); if (d < bd) { bd = d; best = a; } } return best; }
  /** Villager Hunt order: like gathering, but when the meat runs out they go after the next animal instead of the nearest bush. */
  hunt(u, a) { if (!a?.animal) return; this.gather(u, a); if (u.task.type === 'gather') u.task.hunt = 1; }
  /** Send a transport to the water's edge nearest the units waiting to board. */
  fetch(ship, units) {
    const cx = units.reduce((a, u) => a + u.x, 0) / units.length, cz = units.reduce((a, u) => a + u.z, 0) / units.length;
    const p = nearestWalkable(cx, cz, 30, navCell); if (p) this.moveTo(ship, p.x, p.z);
  }
  /** Land everyone on board at the shore nearest (x,z). */
  unloadAt(ship, x, z) {
    let spot = nearestWalkable(x, z, 6);
    if (!spot || Math.hypot(spot.x - ship.x, spot.z - ship.z) > 7) spot = nearestWalkable(ship.x, ship.z, 6);
    if (!spot || Math.hypot(spot.x - ship.x, spot.z - ship.z) > 7) { if (ship.team === 0) this.toast('Sail closer to the shore to land troops.', 2); return false; }
    ship.cargo.forEach((u, i) => {
      const p = nearestWalkable(spot.x + (i % 4 - 1.5) * .9, spot.z + Math.floor(i / 4) * .9, 6) || spot;
      u.x = p.x; u.z = p.z; u.boarded = null; this.setTask(u, { type: 'idle' });
    });
    ship.cargo = []; return true;
  }
  build(u, b) { if (u.type !== 'peasant') return; this.setTask(u, { type: 'build', b }); }
  farm(u, b) { if (b.farmer && b.farmer !== u && b.farmer.alive && b.farmer.task.b === b) return false; b.farmer = u; this.setTask(u, { type: 'farm', b }); return true; }
  /** The nearest field to b that has no farmer yet. */
  freeFarm(u, b) { let best = null, bd = 32; for (const f of this.blds) if (f.alive && f.built && f.type === 'farm' && f.team === u.team && !(f.farmer && f.farmer !== u && f.farmer.alive && f.farmer.task.b === f)) { const d = dist(f, b); if (d < bd && this.reaches(u, { x: f.x, z: f.z, r: f.size / 2 })) { bd = d; best = f; } } return best; }
  /** Those who still obey: men in flight don't (and says so when nobody is left to listen). */
  heed(sel) { if (sel.length && sel.every(u => u.routed)) this.toast('They are fleeing and won\'t listen!' + this.rallyHint()); return sel.filter(u => !u.routed); }
  /** Right-click / tap command for a group. tgt is a unit, building, resource or null (ground). */
  command(sel, tgt, x, z) {
    sel = sel.filter(u => u.alive && !u.possessed);
    if (sel[0]?.team === 0) sel = this.heed(sel); if (!sel.length) return;
    if (tgt && tgt.team !== undefined && tgt.team !== sel[0].team) {
      const pace = this.pace(sel); let mates = false, n = 0; if (tgt.kind === 'unit' && sel.length > 5) this.unitsNear(tgt.x, tgt.z, 9, o => { if (o !== tgt && o.alive && o.team === tgt.team && o.d.acq && !o.d.ship === !tgt.d.ship && dist(o, tgt) < 9) mates = true; });
      for (const u of mates ? [...sel].sort((a, b) => dist(a, tgt) - dist(b, tgt)) : sel) { // a whole army sent at one man takes on his comrades as well
        this.attack(u, tgt); if (mates && n++ >= this.room(tgt, u)) u.task.loose = true; if (pace) u.task.pace = pace; }
      return 'attack'; }
    // God-mode creatures and machines attack whatever they're pointed at, even your own side
    const gods = sel.filter(u => u.d.god && u !== tgt);
    if (tgt && tgt.team === sel[0].team && (tgt.kind === 'unit' || tgt.kind === 'bld') && gods.length && gods.length === sel.length) { for (const u of gods) this.attack(u, tgt); return 'attack'; }
    // any troop can hunt: soldiers, archers, riders, monsters and dragons go for the animal itself (peasants still gather the meat)
    if (tgt && tgt.animal && tgt.hp > 0) { const hunters = sel.filter(u => u.type !== 'peasant' && !u.d.ship && u.d.dmg > 0); for (const u of hunters) this.attack(u, tgt); if (hunters.length === sel.length) return 'attack'; sel = sel.filter(u => !hunters.includes(u)); }
    if (tgt && tgt.kind === 'unit' && tgt.d.carry && tgt.team === sel[0].team) { // board a transport ship
      const land = sel.filter(u => !u.d.ship);
      if (land.length) { for (const u of land) this.setTask(u, { type: 'board', ship: tgt }); this.fetch(tgt, land); return 'build'; }
    }
    if (tgt && tgt.kind === 'res') {
      const pick = u => tgt.fish ? u.d.fisher : u.type === 'peasant', gat = sel.filter(pick);
      for (const u of gat) this.gather(u, tgt); this.formation(sel.filter(u => !pick(u)), x, z); return gat.length ? 'gather' : 'move';
    }
    if (tgt && tgt.kind === 'bld' && tgt.team === sel[0].team) {
      const peas = sel.filter(u => u.type === 'peasant'), rest = sel.filter(u => u.type !== 'peasant');
      for (const u of peas) {
        if (!tgt.built) this.build(u, tgt);
        else if (tgt.hp < tgt.maxHp && tgt.type !== 'farm') this.setTask(u, { type: 'repair', b: tgt });
        else if (tgt.type === 'farm') { if (!this.farm(u, tgt)) { const f = this.freeFarm(u, tgt); if (f) this.farm(u, f); else { this.moveTo(u, x, z); if (u.team === 0 && this.time - (this.lastFull ?? -9) > 6) { this.lastFull = this.time; this.toast('Each field feeds one farmer. Build more Farms for the others.', 3); } } } }
        else if (tgt.d.drop && u.carry) this.setTask(u, { type: 'return', drop: tgt, back: u.task.type === 'gather' || u.task.type === 'farm' ? u.task : u.task.back }); // (then back to the same work)
        else this.moveTo(u, x, z);
      }
      this.formation(rest, x, z); return peas.length ? 'build' : 'move';
    }
    this.formation(sel, x, z); return 'move';
  }
  /** The spot itself, or as near to it as those who get nearest can walk (or sail); says so when that is far off. */
  asNear(sel, x, z) {
    let to = null, off = 1e9, lead = null; const seen = new Set(); // (asked once for each island or shore they stand on)
    for (const u of sel) if (!u.d.fly) {
      const wk = this.walkFor(u), k = pieceAt(wk, u.x, u.z) * (u.d.ship ? -1 : 1); if (seen.has(k)) continue; seen.add(k);
      const p = reachable(wk, u.x, u.z, x, z), d = Math.hypot(p.x - x, p.z - z); if (d < off) { off = d; to = p; lead = u; }
    }
    if (to && off > 4 && cellWalk(x | 0, z | 0)) this.cantReach(lead, x, z); return to && off > .8 ? to : { x, z };
  }
  /** An army on its way to attack goes at the pace of its slowest man (until about 25 m from the goal, or an enemy shows up), so the riders don't get there alone. Ships, dragons and siege engines keep their own. */
  pace(sel) { let p = 1e9, n = 0; for (const u of sel) if (!u.d.ship && !u.d.fly && !u.d.stone && !u.d.cannon) { n++; if (u.d.spd < p) p = u.d.spd; } return n > 3 ? p : 0; }
  formation(sel, x, z, fight) { // fight: attack whatever they meet on the way
    if (!sel.length) return;
    ({ x, z } = this.asNear(sel, x, z)); const taken = new Set();
    const cx = sel.reduce((s, u) => s + u.x, 0) / sel.length, cz = sel.reduce((s, u) => s + u.z, 0) / sel.length;
    const a = Math.atan2(x - cx, z - cz), fx = Math.sin(a), fz = Math.cos(a), rx = -fz, rz = fx;
    const ships = sel.filter(u => u.d.ship); if (ships.length) { sailTo(this, ships, x, z, a, fight); if (!(sel = sel.filter(u => !u.d.ship)).length) return; } // (a hull needs more room than a man)
    const sp = 1.15;
    sel.sort((p, q) => ((p.x - cx) * rx + (p.z - cz) * rz) - ((q.x - cx) * rx + (q.z - cz) * rz));
    // battle line: infantry in front, archers behind, siege at the back, cavalry out on the wings; all face the march direction
    const cav = sel.filter(u => (u.d.horse || (u.d.hover && u.d.cls === 'cav')) && !u.d.hero && !u.d.ship), front = u => !u.d.ranged || u.d.flame || u.type === 'ironclad', back = u => u.d.cls === 'siege' || (u.d.hover && u.d.pulse), foot = sel.filter(u => !cav.includes(u));
    const ordered = [...foot.filter(u => front(u) && !back(u)), ...foot.filter(u => !front(u) && !back(u)), ...foot.filter(back)];
    const fcols = Math.max(1, Math.min(ordered.length, cav.length ? Math.ceil(Math.sqrt(ordered.length * 3)) : Math.ceil(Math.sqrt(ordered.length * 2.2))));
    const slots = ordered.map((u, i) => [u, i % fcols - (fcols - 1) / 2, Math.floor(i / fcols)]);
    cav.forEach((u, i) => slots.push([u, (i % 2 ? -1 : 1) * ((fcols - 1) / 2 + 1.6 + Math.floor(i / 2) % 3 * 1.3), Math.floor(i / 6) * 1.2]));
    const pace = fight ? this.pace(sel) : 0;
    slots.forEach(([u, c, r]) => {
      const csp = u.d.horse ? 1 : sp;
      let tx = x + rx * c * csp - fx * r * sp, tz = z + rz * c * csp - fz * r * sp;
      if (!u.d.fly) ({ x: tx, z: tz } = reachable(this.walkFor(u), u.x, u.z, tx, tz, taken));
      this.moveTo(u, tx, tz); u.task.face = a; if (fight) { u.task.type = 'amove'; if (pace) u.task.pace = pace; }
    });
  }
  train(b, type) {
    const d = this.stat(b.team, type); if (!b.built || !this.trainsFor(b).includes(type)) return 'no';
    if (!this.ageOK(b.team, d)) return 'age';
    if (b.queue.length >= 5) return 'full';
    if (!this.afford(b.team, d.cost)) return 'cost';
    this.pay(b.team, d.cost); b.queue.push({ type, t: 0 }); return 'ok';
  }
  cancelTrain(b, i) { const q = b.queue.splice(i, 1)[0]; if (q) this.pay(b.team, q.tech ? TECH[q.tech].cost : this.stat(b.team, q.type).cost, -1); }
  /** A gate can go on an empty cell or replace a piece of your own wall. */
  gateSpot(team, cx, cz) { const o = bldAt[cz * N + cx]; return o && o.alive && o.team === team && (o.type === 'wall' || o.type === 'fence') ? o : null; } // gates and wall towers can replace a wall piece
  startBuilding(team, type, cx, cz, builders) {
    const d = BD[type]; if (!d.sky !== !this.civ[team].sky) return null; // (each side its own buildings)
    if (d.max && this.blds.filter(b => b.alive && b.team === team && b.type === type).length >= d.max) return null;
    if (d.sky && dropWhy(this, team, type, cx, cz)) return null;
    if (d.one && this.blds.some(b => b.alive && b.team === team && b.type === type)) return null; // only one Castle each
    if (type === 'house' && this.T[team].cap >= MAX_POP) return null; // one more would be wasted wood
    if (!this.afford(team, d.cost) || !this.ageOK(team, d) || (d.req && !this.has(team, d.req))) return null;
    const w = type === 'gate' || type === 'walltower' ? this.gateSpot(team, cx, cz) : null; // takes the place of this piece of your own wall (nobody can stand in it, so an enemy beside it doesn't matter)
    if (w) { this.unplace(w); this.blds.splice(this.blds.indexOf(w), 1); } else if (!this.canPlace(type, cx, cz, this.pvp ? team : 0)) return null; // (the computer looks for its spots the way it always has: ai.js findSpot)
    this.pay(team, d.cost); const b = this.placeBuilding(team, type, cx, cz, false); if (d.sky) return b; // (nobody has to build it)
    if (w) b.hp = Math.min(b.maxHp, w.hp); // no weak spot while it's being built: it starts as strong as the wall was
    for (const u of builders) if (u.type === 'peasant') this.build(u, b);
    return b;
  }

  /** Path blocked by an enemy wall? Attack the piece of wall that's in the way (then carry on). */
  breach(u, tx, tz) {
    if (!u.d.acq || u.d.ship) return false;
    let best = null, bs = 1e9; const l = Math.hypot(tx - u.x, tz - u.z) || 1;
    for (const b of this.blds) if (b.alive && b.d.wall && b.team !== u.team) {
      const d = Math.hypot(b.x - u.x, b.z - u.z); if (d > 6) continue;
      const toward = ((b.x - u.x) * (tx - u.x) + (b.z - u.z) * (tz - u.z)) / (d * l || 1); // prefer the wall between us and the target
      const sc = d - toward * 2 + (b.d.gate ? -.5 : 0); if (sc < bs) { bs = sc; best = b; }
    }
    if (!best) return false;
    this.attack(u, best, u.task.type === 'attack' || u.task.type === 'amove' ? u.task : null); return true;
  }
  /** How far troops see right now: less at night and in mist. */
  sightMul() { if (!this.cycle) return 1; return (isNight(this.env) ? .7 : 1) * (1 - .25 * this.env.mist); }
  envNews() {
    if (!this.cycle) return;
    const n = isNight(this.env), w = this.env.weather;
    if (this.wasNight !== undefined && n !== this.wasNight) this.toast(n ? 'Night falls. Your troops can\'t see as far.' : 'Dawn breaks.', 3);
    if (this.wasW !== undefined && w !== this.wasW) { const m = { rain: 'Rain is coming: bows and crossbows are weaker in the wet.', mist: 'Mist rolls in: it\'s hard to see far.', clear: 'The sky clears.' }[w]; if (m) this.toast(m, 3); }
    this.wasNight = n; this.wasW = w;
  }
  // ---------------- morale ----------------
  /** What brings fleeing men back: the hero close by, or (when he has fallen) a few seconds' rest. */
  rallyHint() { return this.hero?.alive ? ` Bring your ${UD[this.heroType(0)].name} close to rally them.` : ' They turn back once they have caught their breath.'; }
  /** Lower a soldier's morale; at zero they break and flee. Commanders, peasants, ships and siege never rout. */
  shake(u, amt) {
    if (!u.alive || u.d.hero || !u.d.acq || u.d.ship || u.d.cls === 'siege' || u.d.mech || u.possessed || u.routed) return;
    u.morale -= amt;
    if (u.morale <= 0) {
      u.morale = 0; u.routed = this.time + 7; u.path = null;
      const e = this.nearestEnemy(u, 14), home = this.homeOf(u.team);
      let ax = home.x - u.x, az = home.z - u.z; if (e) { ax = u.x - e.x + ax * .02; az = u.z - e.z + az * .02; }
      const l = Math.hypot(ax, az) || 1, p = nearestWalkable(u.x + ax / l * 14, u.z + az / l * 14, 8) || home;
      this.setTask(u, { type: 'move', x: p.x, z: p.z }); this.onRout?.(u);
      if (u.team === 0 && this.time - (this.lastRoutWarn || 0) > 8) { this.lastRoutWarn = this.time; this.onAlert?.(u.x, u.z, 'danger', `Your ${u.d.plural} are fleeing!` + this.rallyHint(), 2); }
    }
  }
  homeOf(team) { const h = this.blds.find(b => b.alive && b.team === team && b.type === 'hall'); return h ? { x: h.x, z: h.z } : this.field ? this.field.spawn[team] : BASES[team]; }
  /** Once a second: morale recovers out of combat, faster near your Commander (who also inspires and rallies). */
  moraleTick() {
    const heroes = this.units.filter(u => u.alive && u.d.hero);
    for (const u of this.units) {
      if (!u.alive || u.morale === undefined) continue;
      const h = heroes.find(h => h.team === u.team && Math.hypot(h.x - u.x, h.z - u.z) < 11);
      u.inspired = !!h && !u.d.hero;
      if (u.routed) { if (this.time > u.routed || (h && this.time > u.routed - 5)) { u.routed = 0; u.morale = h ? 60 : 40; if (u.task.type === 'move') this.setTask(u, { type: 'idle' }); } continue; }
      const calm = this.time - (u.hitT || -99) > 4;
      u.morale = Math.min(100, u.morale + (calm ? 5 : .5) + (h ? 4 : 0));
    }
  }
  // ---------------- damage ----------------
  damage(t, dmg, src) {
    if (!t.alive || t.boarded || t.indoors) return; // (whoever is inside a building or a ship is safe until it falls)
    if (t.d?.hero && this.cheatOn(t.team, 'hero')) return; // God mode: invincible Commander
    if (t.dash?.k === 'ember') return; // (nothing can hit the Emberdancer in her step)
    let m = 1; if (src?.d?.vsHorse && t.d.horse) m = 3;
    if (t.kind === 'bld' && src?.d?.ranged) m = src.d.vsBld || src.d.raze || .3;
    if (t.kind === 'unit' && src?.d?.vsBld) m = .7; // catapults are clumsy against single soldiers
    if (t.possessed && src && src !== t) { const k = guard(this, t, src); if (!k) return; m *= k; } // hero view: dodged, parried or caught on the guard
    let rear = false;
    if (t.kind === 'unit' && src?.kind === 'unit') {
      if (!src.possessed && !(t.possessed && t.d.hero && !t.d.magic)) m *= PACE; // fights last longer, so manoeuvre matters (but not what a played Commander takes: his own blows land in full too, and halved ones hardly scratched him)
      m *= counterMul(src.d, t.d);
      if (!src.d.ranged && !t.d.ship) { // flanking: hits from the side or behind hurt more
        let df = Math.abs(((Math.atan2(src.x - t.x, src.z - t.z) - t.yaw) % TAU + TAU * 1.5) % TAU - Math.PI);
        if (df > 2.2) { m *= 1.5; rear = true; } else if (df > 1.25) m *= 1.2;
      }
      const dh = foot(src) - foot(t), hill = .25 + dist(src, t) * .1; if (dh > hill) m *= 1.25; else if (dh < -hill) m *= .85; // high ground: a slope you can see, an arm's length away or a bowshot
      if (src.d.ranged && !src.d.sky && this.env.rain > .5) m *= .85; // wet bowstrings
      if (t.routed) m *= 1.3; if (src.inspired) m *= 1.12; if (src.cryT > this.time) m *= 1.25; if (t.wardT > this.time) m *= t.d.hero ? .67 : .5; if (src.vet) m *= 1 + .1 * src.vet; if (t.braced && src.d.horse && !src.d.ranged) m *= .6;
    }
    const arm = Math.max(0, (t.d.arm || 0) - (t.kind === 'bld' && src?.d?.ranged ? Math.min(4, (src.d.pierce || 0) + 3) : src?.d?.pierce || 0)); // (arrows stick in timber and thatch; the stone of walls and castles shrugs them off)
    const amt = Math.max(1, (dmg * m - arm) * (t.kind === 'bld' && src?.kind === 'unit' && !src.d.ranged && !src.d.god ? (src.d.hero || src.possessed) && t.type !== 'hall' || t.d.wall ? .6 : RAZE : 1));
    if (t.kind === 'unit' && t.morale !== undefined) this.shake(t, amt / t.maxHp * 55 + (rear ? 6 : 0));
    if (src?.rageT > this.time && src.alive && t.kind === 'unit') src.hp = Math.min(src.maxHp, src.hp + Math.min(amt, t.hp) * .2); // (Storm Rage)
    t.hp -= amt; t.hitT = this.time; if (t.d.alt && src?.kind === 'unit' && !src.d.ranged && !src.d.fly) t.downT = this.time; this.onHit?.(t, src, amt);
    if (t.kind === 'unit') { t.fell = sideOf(t, src); if (amt > t.maxHp * .03 && this.time - (t.flinchAt ?? -9) > 1.1) { t.flinchAt = this.time; t.flinchN = Math.random() * 8 | 0; } } // reel from a real blow now and then; fall away from the last one
    if (t.team === 0 && src?.team !== 0 && (t.type !== 'peasant' || src?.kind === 'unit')) this.warn(t); // (wild animals: onBear)
    if (t.kind === 'unit' && src && src.alive && !t.possessed) {
      const busy = t.task.type === 'attack' && t.task.t.alive && t.task.t.kind === 'unit';
      if (t.d.acq && !busy && (t.task.type !== 'move' || t.task.post) && !(t.stance === 'hold' && this.reachDist(t, src) > t.d.rng)) { 
        const k = t.task; if (k.type === 'idle' || k.post) this.joinIn(t, src); else if (k.type !== 'attack') this.attack(t, src, k);
        else if (src.kind === 'unit' || k.auto || k.resume) this.turnOn(t, src); // (a tower's arrows don't make him forget the building he was sent to)
      }
    }
    if (src?.alive && src.d && src.team !== t.team && this.time - (t.helpT ?? -9) > 1) { t.helpT = this.time; this.callHelp(t, src); }
    if (t.hp <= 0) { if (src?.kind === 'unit' && src.alive && t.kind === 'unit' && t.team !== src.team) { src.kills = (src.kills || 0) + 1; this.promote(src); } this.kill(t); }
  }
  /** Something of yours is under attack: tell the player where, but not at every blow. Buildings, villagers and soldiers have a clock each,
   *  and something more important breaks in at once (a fence that is hit must not hide an attack on the Town Hall). */
  warn(t) {
    const b = t.kind === 'bld', k = b ? 2 : t.type === 'peasant' ? 1 : 0, pri = b ? (t.d.one ? 3 : t.d.wall ? 1 : 2) : k === 1 ? 2 : 0, W = this.warned || (this.warned = []), w = W[k];
    if (t.possessed || (w && this.time - w.t < (b ? 12 : k ? 10 : 6) && pri <= w.pri)) return; W[k] = { t: this.time, pri };
    this.onAlert?.(t.x, t.z, 'danger', k === 1 ? `Your ${t.d.plural.toLowerCase()} are under attack!` : `Your ${b || t.d.hero ? t.d.name + ' is' : t.d.ship ? 'ships are' : 'soldiers are'} under attack!`, pri);
  }
  /** Busy with a building when soldiers come: they are more urgent. Then back to the march, or to the building he was told to take. */
  turnOn(u, e) { if (!this.canHit(u, e)) return; const k = u.task; this.setTask(u, { type: 'attack', t: e, resume: k.auto || k.resume || !k.t.alive ? k.resume : k, auto: k.auto, home: k.home }); }
  /** An idle soldier (or one on the way back to his post) takes on an enemy without being told; his place is remembered. */
  joinIn(u, e) { if (!this.canHit(u, e)) return; const k = u.task; this.setTask(u, { type: 'attack', t: e, auto: true, home: k.post ? { x: k.x, z: k.z } : { x: u.x, z: u.z } }); }
  /** Somebody has been hit: idle soldiers close by join in (not those told to hold their ground), and villagers at work run for the Town Hall. */
  callHelp(t, src) {
    const r = t.kind === 'bld' ? 11 + t.size / 2 : 14;
    this.unitsNear(t.x, t.z, r, o => { // (unitsNear hands over whole 8 m squares, so the distance is checked here)
      const k = o.task; if (o.team !== t.team || o === t || !o.d.acq || o.possessed || o.routed || o.stance === 'hold' || (k.type !== 'idle' && !k.post) || dist(o, t) > r) return;
      if (!o.d.ranged && (src.d.ship || t.d.wall)) return; // no swimming after ships, no running out through the gate
      this.joinIn(o, src.kind === 'unit' && this.taken(src, o) ? this.nearestEnemy(o, o.d.acq, false, false, 1) || src : src);
    });
    if (t.type !== 'peasant' || src.kind !== 'unit') return;
    const h = this.blds.find(b => b.alive && b.built && b.team === t.team && b.type === 'hall'); if (!h || dist(h, t) > 32) return;
    this.unitsNear(t.x, t.z, 6, o => { const k = o.task.type; if (o.team === t.team && o.type === 'peasant' && !o.possessed && (k === 'gather' || k === 'farm' || k === 'return' || k === 'idle') && dist(o, t) < 6) this.shelter(o, h); });
  }
  /** Veteran ranks: 3 kills Veteran, 7 Elite, 15 Champion; each rank +10% damage and hit points. */
  promote(u) {
    const r = u.kills >= 15 ? 3 : u.kills >= 7 ? 2 : u.kills >= 3 ? 1 : 0, v = u.vet || 0; if (r <= v || u.d.ship || u === this.ms?.boss) return; // (a mission's chief stays as strong as he was made)
    const k = (1 + .1 * r) / (1 + .1 * v); u.maxHp *= k; u.hp = Math.min(u.maxHp, u.hp * k + u.maxHp * .1); u.vet = r; this.onPromote?.(u);
    if (u.team === 0 && this.time - (this.lastPromo || -9) > 4) { this.lastPromo = this.time; this.toast(`${u.d.hero ? 'Your ' + u.d.name : (/^[AEIOU]/.test(u.d.name) ? 'An ' : 'A ') + u.d.name} is now ${r === 1 ? 'a Veteran' : r === 2 ? 'Elite' : 'a Champion'} ${'★'.repeat(r)}`, 2.5); }
  }
  /** The hero type a side plays with ('hero', 'wizard' or the power hero of its people). */
  heroType(team) { const c = this.civ[team], k = this.heroKind?.[team]; return c.hero || (k === 'own' ? c.champ : k === 'wizard' ? k : null) || 'hero'; }
  abilityLeft(u, k) { return Math.max(0, (u.abil?.[k] || 0) - this.time); }
  /** Can a hero's special attack hit this one? */
  foeOf(u, o) { return o.alive && o.team !== u.team && !o.d.ship && !o.boarded && !o.d.fly; }
  /** The Commander's special attacks (ABIL). Starts the swing (or the casting gesture); landAbility() does the rest when it lands.
   *  mark = the enemy the player is aiming at. Returns false when recharging, or (thrown things) when no enemy is in range. */
  useAbility(u, k, mark) {
    if (!u?.alive || !u.d.hero || !Object.prototype.hasOwnProperty.call(ABIL, k) || !abilsOf(u).includes(k) || this.abilityLeft(u, k) > 0 || u.stunT > this.time || u.cast || u.dash) return false;
    const T = this.time, fx = Math.sin(u.yaw), fz = Math.cos(u.yaw), Q = ABIL[k], R = Q.reach, foe = o => this.foeOf(u, o) || (R && !Q.low && o.alive && o.team !== u.team && !!o.d.fly && !o.boarded); let t = null; // (what is thrown reaches flyers too)
    if (R) { // the one aimed at, or being fought, or else the enemy most nearly in front
      const cur = u.task?.type === 'attack' && u.task.t?.kind === 'unit' ? u.task.t : null, ok = o => o?.kind === 'unit' && foe(o) && dist(u, o) <= R;
      if (ok(mark)) t = mark; else if (ok(cur)) t = cur;
      else { let bs = -1e9; this.unitsNear(u.x, u.z, R, o => { if (!foe(o)) return; const dx = o.x - u.x, dz = o.z - u.z, d = Math.hypot(dx, dz), cos = (dx * fx + dz * fz) / (d || 1); if (d > R || (u.possessed && cos < .6 && d > 2.5)) return; const s = cos * 10 - d; if (s > bs) { bs = s; t = o; } }); }
      if (!t && !(Q.free && u.possessed)) return false;
    }
    (u.abil || (u.abil = {}))[k] = T + ABIL[k].cd;
    const wind = ABIL[k].wind || 0; u.cast = { k, t, at: T + wind }; u.blowW = wind; u.spec = k === 'spear' ? null : k; u.specAt = T + wind + (Q.late || 0); u.cd = Math.max(u.cd, wind + .55); u.path = null;
    if (k === 'spear' || u.d.horse) u.swingT = -wind; // (an ordinary overhand blow; in the saddle he has no other)
    this.onCast?.(u, k, wind); return true;
  }
  /** Counts down a hero's special attack; it lands even if he is walking, but a stun breaks it off. */
  stepCast(u, dt) {
    const c = u.cast; if (u.stunT > this.time) { u.cast = null; u.spec = null; return; }
    if (c.t) this.face(u, Math.atan2(c.t.x - u.x, c.t.z - u.z), dt * 1.5);
    if (this.time >= c.at) { u.cast = null; this.landAbility(u, c.k, c.t); }
  }
  landAbility(u, k, spear) {
    const T = this.time, fx = Math.sin(u.yaw), fz = Math.cos(u.yaw), dmg = u.d.dmg * (1 + .1 * (u.vet || 0)), foe = o => this.foeOf(u, o); u.swingT = 0;
    const beasts = (x, z, r, k) => { for (const a of animals) if (a.alive && a.hp > 0 && Math.hypot(a.x - x, a.z - z) - (a.r || .5) <= r && hurtAnimal(a, dmg * k, u, T)) this.onHunt?.(a); }; // the blows that hit all round catch animals too
    if (k === 'spin') { // Whirlwind: everyone within 3 m is hit and thrown back
      this.unitsNear(u.x, u.z, 4.5, o => { if (!foe(o)) return; const dx = o.x - u.x, dz = o.z - u.z, d = Math.hypot(dx, dz) || 1; if (d - (o.d.rad || .4) > 3 || this.walled(u, o)) return; this.damage(o, dmg * 2.2, u); if (o.alive && !o.d.horse && !(o.safeT > T)) this.step(o, dx / d * 1.4, dz / d * 1.4); }); // (safeT: the player dodged it)
      beasts(u.x, u.z, 3, 2.2);
    }
    if (k === 'slam') { // Earthshaker: triple damage in front, splash and a 2 s stun around the blow
      const cx = u.x + fx * 1.6, cz = u.z + fz * 1.6; let main = null, md = 2.6, hit = 0;
      this.unitsNear(cx, cz, 4, o => { if (!foe(o)) return; const d = Math.hypot(o.x - cx, o.z - cz); if (d < md) { md = d; main = o; } });
      this.unitsNear(cx, cz, 4, o => { if (!foe(o) || Math.hypot(o.x - cx, o.z - cz) - (o.d.rad || .4) > 2.8) return; this.damage(o, o === main ? dmg * 4 : dmg * 1.5, u); hit++; if (o.alive && !(o.safeT > T)) { o.stunT = T + 2; o.path = null; } });
      beasts(cx, cz, 2.8, 2.5);
      if (!hit) { const b = this.blds.find(b => b.alive && b.team !== u.team && this.edgeDist({ x: cx, z: cz }, b) < 1.5); if (b) this.damage(b, dmg * 2, u); }
      u.slamAt = { x: cx, z: cz };
    }
    if (k === 'fireball') { // a slow ball of fire that bursts where it lands
      this.shoot(u, spear, dmg * 3.2, null, 'fireball');
    }
    if (k === 'frost') { // Frost Nova: everyone within 5 m is hurt and frozen
      this.unitsNear(u.x, u.z, 6.5, o => { if (!foe(o)) return; const d = Math.hypot(o.x - u.x, o.z - u.z); if (d - (o.d.rad || .4) > 5) return; this.damage(o, dmg * 1.6, u); if (o.alive && !(o.safeT > T)) { o.stunT = T + 3; o.frozenT = T + 3; o.path = null; } });
      this.addZone('ice', u.x, u.z, 5, 8, u); // the ground stays frozen: enemies crossing it are slowed
      beasts(u.x, u.z, 5, 1.6);
    }
    if (k === 'chain') { // Chain Lightning: strikes the target, then leaps to the nearest enemy not yet hit (up to 5 in all)
      if (!spear.alive) this.unitsNear(spear.x, spear.z, 6, o => { if (foe(o) && (!spear.alive || dist(o, u) < dist(spear, u))) spear = o; }); // the target fell first: the next one takes it
      const hit = [spear], pts = [[u.x, u.y + 1.7 * (u.scale || 1), u.z]]; let cur = spear, d = dmg * 2.6;
      while (cur) {
        pts.push([cur.x, cur.y + 1, cur.z]); this.damage(cur, d, u); d *= .8;
        if (hit.length >= 5) break;
        let next = null, nd = 6; this.unitsNear(cur.x, cur.z, 6, o => { if (!foe(o) || hit.includes(o)) return; const dd = Math.hypot(o.x - cur.x, o.z - cur.z); if (dd < nd) { nd = dd; next = o; } });
        if (next) hit.push(next); cur = next;
      }
      u.boltPts = pts; for (const o of hit) this.addZone('scorch', o.x, o.z, .9, 0, u);
    }
    if (u.d.abil === 'captain') captainDoes(this, u, k, spear, dmg); else if (CHAMP_ABIL[k]) championDoes(this, u, k, spear, dmg);
    if (k === 'spear') { this.shoot(u, spear, dmg * 3); const s = this.shots[this.shots.length - 1]; if (s) { s.mesh.scale.set(1.4, 1.4, 2.6); s.spear = true; } }
    this.onAbility?.(u, k);
  }
  // ---------- fighting by hand (hero view: duel.js) ----------
  /** x, y, z: the spot a shot is aimed at by hand (manual aim); without them it goes for `mark`. */
  povStrike(u, kind, mark, x, y, z) { return strike(this, u, kind, mark, x === undefined ? null : { x, y, z }); }
  povDodge(u, x, z) { return dodge(this, u, x, z); }
  kill(t) {
    t.alive = false; t.hp = 0;
    if (t.kind === 'unit') {
      if (t.cargo?.length) { for (const c of t.cargo) { c.boarded = null; c.x = t.x; c.z = t.z; this.kill(c); } t.cargo = []; }
      for (const o of this.units) if (o.onShip === t) { const p = nearestWalkable(t.x, t.z, 30); if (p) { o.x = p.x; o.z = p.z; } o.onShip = null; o.yOver = null; this.onShipLost?.(o); }
      if (t.d.acq) this.unitsNear(t.x, t.z, 9, o => { if (o.alive && o !== t && o.morale !== undefined) { if (o.team === t.team) this.shake(o, t.d.hero ? 30 : 7); else o.morale = Math.min(100, o.morale + 3); } });
      if (t.d.hero) for (const o of this.units) if (o.alive && o.team === t.team && o !== t) this.shake(o, 14);
      t.dead = true; t.deathT = 0; t.selected = false; if (t.ring) { t.ring.removeFromParent(); t.ring = null; }
      if (t === this.hero) { this.heroRespawn = this.mode === 'battle' || !this.blds.some(b => b.alive && b.team === 0 && b.type === 'hall') ? 0 : 30; const n = t.d.name; if (!t.possessed) this.toast(this.heroRespawn ? `Your ${n} has fallen! Back in 30s.` : `Your ${n} has fallen!`, undefined, { x: t.x, z: t.z, kind: 'danger', pri: 2 }); }
      this.onUnitDeath?.(t); this.onDeath2?.(t);
    } else {
      if (t.cargo) this.ungarrison(t);
      t.mesh.removeFromParent(); t.scaffold?.removeFromParent(); t.selected = false; if (t.ring) { t.ring.removeFromParent(); t.ring = null; }
      this.onDestroyed?.(t); // (from here on its model belongs to the ruins)
      for (const [i, v] of t.prev) { blocked[i] = v; bldAt[i] = null; navBlock[i] = 0; } regrid(t.prev);
      if (t.d.wall) { this.joinWalls(t); for (const u of this.units) if (u.alive) u.path = null; } // a breach: everyone re-plans
      if (t.type === 'hall') { const more = this.blds.some(b => b.alive && b.team === t.team && b.type === 'hall'); if (!more) this.T[t.team].hallLost = true; this.toast(t.team === 0 ? (more ? `One of your ${t.d.name}s has fallen!` : `Your ${t.d.name} has fallen!`) : (more ? `An enemy ${t.d.name} burns!` : `The enemy ${t.d.name} burns!`), undefined, { x: t.x, z: t.z, kind: t.team === 0 ? 'danger' : 'good', pri: 3 }); }
    }
    this.recount(); this.checkEnd();
  }
  /** Who is left of a side: everybody except empty, unarmed boats. */
  remnant(t) { return this.units.filter(u => u.alive && u.team === t && (u.d.dmg > 0 || !u.d.ship)); }
  checkEnd() {
    if (this.over) return;
    const alive = t => this.units.some(u => u.alive && u.team === t);
    let res = null;
    if (this.mission) res = this.mission.check(this);
    else if (this.mode === 'battle') {
      for (const t of [0, 1]) if (!alive(t) && this.field?.reserves[t] > 0 && !this.over) this.field.lastStand(t); // reserves rush in before the end
      if (!alive(1) || this.field?.broken === 1) res = 'win'; else if (!alive(0) || this.field?.broken === 0) res = 'lose';
    }
    else if (this.mode === 'castle') { // Castle mode: hold a Castle for 5 minutes, or wipe the other side out
      const gone = t => !this.remnant(t).length && !this.blds.some(b => b.alive && b.built && b.team === t && b.d.trains); // (no need to hunt for its last farm or fishing boat)
      if (gone(1) || this.castleHold?.[0] >= CASTLE_HOLD) res = 'win'; else if (gone(0) || this.castleHold?.[1] >= CASTLE_HOLD) res = 'lose';
    }
    else {
      if (this.T[0].hallLost) res = 'lose';
      else if (this.mode === 'skirmish' && this.T[1].hallLost) res = 'win';
      else if (this.mode === 'survival' && this.wavesDone && !alive(1)) res = 'win';
    }
    if (res) { this.over = res; this.onEnd(res); }
  }

  // ---------------- projectiles ----------------
  shoot(src, t, dmg, from, as) {
    const kind = as === 'fireball' || as === 'rocket' || as === 'blade' ? as : src?.d?.fire ? 'fire' : src?.d?.cannon ? 'cannon' : src?.d?.stone ? 'stone' : src?.d?.bolt ? 'bolt' : src?.d?.magic ? 'magic' : src?.d?.pulse ? 'pulse' : src?.d?.rocket ? 'rocket' : src?.d?.rifle || (src?.kind === 'bld' && src.d.sky) ? 'tracer' : 'arrow';
    const f = from || (src.possessed && this.muzzle?.(src)) || (src.d?.gun && gunTip(src)) || new THREE.Vector3(src.x, src.y + (src.d?.fly ? (src.air || 5) + (src.d.jaw?.[0] ?? .6) : src.d?.horse ? 2.4 : src.d?.cannon ? .9 : src.d?.ship ? 1.8 : 1.5) * (src.scale || 1), src.z);
    if (kind === 'fire' && !src.d.gun) f.addScaledVector(new THREE.Vector3(Math.sin(src.yaw), 0, Math.cos(src.yaw)), src.d.ship ? 3 : src.d.jaw?.[1] ?? 2.2); // from the dragon's jaws / the fire ship's bow
    if (kind === 'cannon' && !src.d.ship) { f.x += Math.sin(src.yaw) * 1.5; f.z += Math.cos(src.yaw) * 1.5; } // a bombard: out of the muzzle
    else if (kind === 'cannon') { const sx = Math.cos(src.yaw), sz = -Math.sin(src.yaw), side = (t.x - src.x) * sx + (t.z - src.z) * sz > 0 ? 1 : -1, al = (Math.random() - .5) * 4; f.x += sx * side * 1.5 + Math.sin(src.yaw) * al; f.z += sz * side * 1.5 + Math.cos(src.yaw) * al; } // a gun port on the side facing the target
    this.onShoot?.(src, kind, f, t.spot ? { ...t, y: t.y - 1 } : t); // (they all look a metre above the feet)
    const orb = kind === 'magic' || kind === 'fireball' || kind === 'pulse' || kind === 'tracer' || kind === 'rocket' || kind === 'blade';
    const mesh = new THREE.Mesh(orb ? orbGeo : kind === 'stone' || kind === 'fire' || kind === 'cannon' ? stoneGeo : kind === 'bolt' ? boltGeo : arrowGeo, orb ? orbMat[kind] : kind === 'cannon' ? cannonMat : M.vc); mesh.castShadow = kind === 'stone'; mesh.visible = kind !== 'fire'; if (kind === 'cannon') mesh.scale.setScalar(.45); if (kind === 'fireball') mesh.scale.setScalar(2.2); if (kind === 'pulse') mesh.scale.set(.5, .5, 5); if (kind === 'tracer') mesh.scale.set(.22, .22, 4.5); if (kind === 'rocket') mesh.scale.set(.7, .7, 2.2); if (kind === 'blade') mesh.scale.set(1.1, .3, 3.4); this.scene.add(mesh);
    const d = Math.hypot(t.x - f.x, t.z - f.z), speed = kind === 'stone' ? 13 : kind === 'fire' ? 24 : kind === 'cannon' ? 28 : kind === 'bolt' ? 30 : kind === 'pulse' ? 36 : kind === 'tracer' ? 60 : kind === 'rocket' ? 19 : kind === 'fireball' ? 14 : kind === 'magic' ? 20 : kind === 'blade' ? 26 : 22;
    const miss = kind === 'cannon' ? (Math.random() - .5) * 1.6 : 0; // cannons aren't sniper rifles
    this.shots.push({ any: !!src?.d?.god && t.team === src.team, navy: !!src?.d?.ship, mesh, f, t, kind, free: !!t.spot, homing: !t.spot && kind !== 'stone' && kind !== 'fire' && kind !== 'cannon' && kind !== 'fireball' && kind !== 'pulse', tx: t.x + miss, tz: t.z - miss, ty: t.spot ? t.y : (t.kind === 'bld' ? t.y + 1.5 : t.y + 1.0 + (t.air || 0)), k: 0, dur: Math.max(kind === 'tracer' ? .08 : .25, d / speed), r: as === 'rocket' ? 3 : 0, dmg, src, team: src.team, arc: d * (kind === 'stone' ? .35 : kind === 'fire' || kind === 'tracer' ? 0 : kind === 'cannon' ? .08 : kind === 'pulse' ? 0 : kind === 'bolt' ? .04 : orb || t.spot ? .03 : .12) });
  }
  /** What a straight line from a to b meets first, for a shot (or the eye) of side `team`: { t: who or which building, head, x, y, z }; `ground` = the land stops it too. */
  meets(team, a, b, ground) {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / .35)); let hit = null;
    for (let i = 1; i <= n && !hit; i++) {
      const k = i / n, x = a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k, z = a.z + (b.z - a.z) * k; if (x < 0 || z < 0 || x >= SIZE || z >= SIZE) break;
      this.unitsNear(x, z, 2.6, e => { if (hit || !e.alive || e.team === team || e.boarded || e.indoors || e.fowHidden) return; const y0 = e.y + (e.air || e.d.hover || 0), h = (e.d.ship ? 3 : e.d.horse ? 2.6 : 1.85) * (e.scale || 1); if (Math.hypot(e.x - x, e.z - z) < e.d.rad + .16 && y > y0 - .3 && y < y0 + h + .1) hit = { t: e, head: !e.d.ship && e.d.cls !== 'siege' && y > y0 + h * .8 }; });
      if (!hit) for (const o of animals) if (o.alive && o.hp > 0 && Math.abs(o.x - x) < 1.5 && Math.abs(o.z - z) < 1.5 && Math.hypot(o.x - x, o.z - z) < (o.r || .5) + .16) { const y0 = o.y ?? heightAt(o.x, o.z); if (y > y0 - .3 && y < y0 + 1.6) { hit = { t: o }; break; } }
      if (!hit) { const o = bldAt[(z | 0) * N + (x | 0)]; if (o?.alive && o.team !== team && y < o.y + (o.d.wall ? 2.2 : o.size * .6 + 1)) hit = { t: o }; else if (ground && heightAt(x, z) > y) hit = { t: null }; }
      if (hit) Object.assign(hit, { x, y, z });
    }
    return hit;
  }
  /** Catapult stone lands: hurts everything nearby (friendly fire excluded) and any building it hits. */
  splash(s) {
    const r = s.kind === 'fireball' ? 3 : s.r || s.src?.d?.splash || 1.8, src = s.src && s.src.alive ? s.src : { d: UD.catapult, team: s.team, alive: false };
    this.unitsNear(s.tx, s.tz, r + 1, u => { if (u.alive && (u.team !== s.team || s.any) && u !== s.src && (!u.d.ship || s.navy || s.kind === 'cannon')) { const d = Math.hypot(u.x - s.tx, u.z - s.tz); if (d < r) this.damage(u, s.dmg * (1 - d / r * .5), src); } });
    for (const b of this.blds) if (b.alive && (b.team !== s.team || s.any) && this.edgeDist({ x: s.tx, z: s.tz }, b) < .6) { this.damage(b, s.dmg, src); break; }
    if (s.kind === 'fire' || s.kind === 'fireball') for (const a of animals) if (a.alive && a.hp > 0 && Math.hypot(a.x - s.tx, a.z - s.tz) < r) hurtAnimal(a, s.dmg, src, this.time); // dragon fire catches deer too
    if (s.kind === 'fireball' && heightAt(s.tx, s.tz) > WL + .05) this.addZone('fire', s.tx, s.tz, 2.6, 6, src, s.dmg * .1); // the grass keeps burning
    this.onSplash?.(s.tx, s.tz, s.kind, s.ty);
  }
  updateShots(dt) {
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.k += dt / s.dur;
      if (s.t.alive && s.homing) { s.tx = s.t.x; s.tz = s.t.z; s.ty = s.t.kind === 'bld' ? s.t.y + 1.5 : s.t.y + 1.0 + (s.t.air || 0); }
      const k = Math.min(1, s.k), arc = Math.sin(k * Math.PI) * s.arc;
      p.set(s.f.x + (s.tx - s.f.x) * k, s.f.y + (s.ty - s.f.y) * k + arc, s.f.z + (s.tz - s.f.z) * k);
      const k2 = Math.min(1, k + .02); q.set(s.f.x + (s.tx - s.f.x) * k2, s.f.y + (s.ty - s.f.y) * k2 + Math.sin(k2 * Math.PI) * s.arc, s.f.z + (s.tz - s.f.z) * k2);
      if (s.free && !s.visual) { // aimed by hand: it hits whoever is in its way
        const h = this.meets(s.team, s.at || s.f, p); s.at = p.clone();
        if (h) { if (h.t.animal) s.hunt = h.t; else if (s.kind === 'arrow' || s.kind === 'bolt' || s.kind === 'magic' || s.kind === 'tracer') { if (h.head) this.onHead?.(s.src, h.t); this.damage(h.t, s.dmg * (h.head ? 1.6 : 1), s.src); } s.tx = h.x; s.tz = h.z; s.ty = h.y; s.k = 1; }
      }
      if (s.kind === 'magic' || s.kind === 'fireball' || s.kind === 'pulse' || s.kind === 'rocket' || s.kind === 'blade') this.onTrail?.(s.kind, p, s.mesh.position); s.mesh.position.copy(p); s.mesh.lookAt(q);
      if (s.k >= 1) {
        if (s.hunt) { if (!s.visual && hurtAnimal(s.hunt, s.dmg, s.src, this.time)) this.onHunt?.(s.hunt); } else if (s.visual) { if (!s.homing || s.kind === 'rocket') this.onSplash?.(s.tx, s.tz, s.kind, s.ty); } else if (s.kind === 'stone' || s.kind === 'fire' || s.kind === 'cannon' || s.kind === 'fireball' || s.kind === 'pulse' || s.kind === 'rocket') this.splash(s); else if (s.t.alive) this.damage(s.t, s.dmg, s.src);
        s.mesh.removeFromParent(); this.shots.splice(i, 1);
      }
    }
  }

  // ---------------- movement ----------------
  /** Walk (or sail) to within `reach` of a place; true = arrived, or as near as one can get. `ease`: how late to slow down for the last steps. */
  goTo(u, x, z, reach, dt, ease = 5) {
    if (u.d.fly) { // dragons fly straight over walls, woods and water
      const dx = x - u.x, dz = z - u.z, d = Math.hypot(dx, dz); if (d <= (reach || .3) + .05) { u.path = null; return true; }
      const sp = u.d.spd * dt; if (d <= sp) { u.x = x; u.z = z; } else { u.x += dx / d * sp; u.z += dz / d * sp; }
      u.x = Math.max(1, Math.min(SIZE - 1, u.x)); u.z = Math.max(1, Math.min(SIZE - 1, u.z));
      u.speedNow = u.d.spd; this.face(u, Math.atan2(dx, dz), dt); return false;
    }
    const pace = u.task.pace, sp = (pace < u.d.spd && Math.hypot(x - u.x, z - u.z) > 25 ? pace : u.d.spd) * (u.hasteT > this.time ? 1.3 : 1), wk = this.walkFor(u), T = this.time; if (T - (u.mvT ?? -9) > dt * 1.5) u.vx = u.vz = 0; u.mvT = T; // (setting off from standing)
    if (!u.path) u.there = false; // (a new order)
    if (u.there || (reach && Math.hypot(x - u.x, z - u.z) <= reach)) return this.arrive(u, x, z);
    if (u.out && Math.hypot(u.out.x - u.x, u.out.z - u.z) < .3) u.out = null;
    if (u.out || !wk(u.x | 0, u.z | 0)) { const p = u.out || nearestWalkable(u.x, u.z, 5, wk); if (p) { const dx = p.x - u.x, dz = p.z - u.z, d = Math.hypot(dx, dz) || 1, k = Math.min(1, sp * dt / d); u.x += dx * k; u.z += dz * k; u.speedNow = sp; this.face(u, Math.atan2(dx, dz), dt); return false; } } // inside something: out by the nearest side
    let R = u.path; u.repath -= dt;
    if (R) { // has the goal moved (an enemy on the run, the leader)? In plain sight simply keep after it, else find the way again now and then. A place that can't be walked to stays so until a building goes up or down
      const m = Math.abs(R.x - x) + Math.abs(R.z - z);
      if (R.reach !== reach || (R.short && R.v !== R.G.v)) R = null;
      else if (m && !R.c.length && m < 2) { R.ax = R.ex += x - R.x; R.az = R.ez += z - R.z; R.x = x; R.z = z; R.best = 1e9; }
      else if (m > 1.5 || (m && u.repath <= 0)) R = null;
    }
    if (!R) {
      R = route(wk, u.x, u.z, x, z, reach); if ((R === null || R.short > 1) && (u.out = wayOut(wk, u.x, u.z))) return false; // (shut in between trees: squeeze out)
      if (R === null) return this.arrive(u, x, z);
      if (R) { u.path = R; u.lookT = 0; u.repath = 3; u.atX = u.atZ = NaN; } else R = u.path; // (the search has to wait for the next step: carry on as before)
    }
    let wx = u.vx, wz = u.vz, want = sp, a = u.side, left = 1e9; const ship = u.d.ship, big = ship && !u.d.fisher; if (big) ease = 1.4;
    if (R) {
      const near = Math.hypot(R.ax - u.x, R.az - u.z), j = R.j;
      if ((u.lookT -= dt) <= 0 || (near < .5 && j < R.c.length)) { u.lookT = .25 + u.id % 8 * .02; if (!look(R, u.x, u.z, u.id * .618 % 1)) u.path = null; else if (R.j === j && near < .5) R.tight = true; }
      const d = Math.hypot(wx = R.ax - u.x, wz = R.az - u.z), togo = (R.c.length - R.j) * 1.42 + d, last = R.j >= R.c.length;
      if (togo < R.best - .25) { R.best = togo; R.t = T; } else if (T - R.t > 1.2 && !last) { R.t = T; u.slipT = T + (ship ? 2.5 : 1); } // wedged in a gateway or a crowd: squeeze through for a moment
      if (last) { if (d < Math.max(.07, Math.hypot(u.vx, u.vz) * dt * .6) || ((reach <= 1.6 || R.short) && d < 3 && T - R.t > .7)) return this.arrive(u, x, z); if (reach <= .6 || R.short) want = Math.min(sp, d * ease + .2); a *= Math.min(1, d / 2); left = d; } // near enough when others stand there; slow down for the last step
    }
    // speed and direction change smoothly, so the legs always match the ground
    const l = Math.hypot(wx, wz) || 1, c = Math.cos(a) * want / l, s = Math.sin(a) * want / l; let tx = wx * c - wz * s, tz = wz * c + wx * s;
    if (ship && left > .8) { const o = angDiff(u.yaw, Math.atan2(tx, tz)), v = Math.hypot(tx, tz) * Math.max(big ? .12 : .5, Math.cos(o)); this.face(u, u.yaw + o, dt); tx = Math.sin(u.yaw) * v; tz = Math.cos(u.yaw) * v; if (R && Math.abs(o) > 1.2) R.t = T; } // the bow comes round first, then she gathers way: no hull slides sideways
    const ax = tx - u.vx, az = tz - u.vz, k = Math.min(1, sp * (big ? 1.8 : 7) * dt / (Math.hypot(ax, az) || 1)); u.vx += ax * k; u.vz += az * k;
    if (!this.step(u, u.vx * dt, u.vz * dt)) { u.vx = u.vz = 0; u.lookT = 0; }
    u.speedNow = Math.max(.02, Math.min(sp * 1.2, u.gs)); if (!ship && Math.abs(u.vx) + Math.abs(u.vz) > .3) this.face(u, Math.atan2(u.vx, u.vz), dt);
    return false;
  }
  arrive(u, x, z) { u.path = null; u.there = false; u.atX = x; u.atZ = z; return true; }
  step(u, dx, dz) {
    if (u.chillT > this.time) { dx *= .5; dz *= .5; } // wading through a Frost Nova's ice
    const wk = this.walkFor(u), n = Math.ceil((Math.abs(dx) + Math.abs(dz)) / .7) || 1; let ok = false;
    for (let i = 0; i < n; i++) { // (somebody thrown back by a blow covers metres at once: a bit at a time, so never through a wall)
      const nx = u.x + dx / n, nz = u.z + dz / n, cx = nx | 0, cz = nz | 0, ox = u.x | 0, oz = u.z | 0;
      if (wk(cx, cz) && (cx === ox || cz === oz || wk(cx, oz) || wk(ox, cz))) { u.x = nx; u.z = nz; } // never slantwise between two trees or walls that touch
      else if (wk(cx, oz)) u.x = nx; else if (wk(ox, cz)) u.z = nz; else return ok;
      ok = true;
    }
    return ok;
  }
  /** The fight is over: a soldier who left his place without being told walks back to it, so one rider can't draw an army away (the computer places its own). */
  toPost(u, t) { const h = t.home; this.setTask(u, h && (u.team === 0 || this.pvp) && Math.hypot(u.x - h.x, u.z - h.z) > 3 ? { type: 'move', x: h.x, z: h.z, post: true } : { type: 'idle' }); }
  /** In reach of the enemy: the first blow of a fight needs a moment to be raised (after that, blows follow at the weapon's own pace, even while chasing). */
  engage(u) { if (this.time - (u.engT ?? -9) > 1.5) u.cd = Math.max(u.cd, u.d.ranged ? WINDUP_BOW : WINDUP); u.engT = this.time; u.spec = u.cast ? u.spec : null; }
  face(u, a, dt) { const d = angDiff(u.yaw, a); u.yaw += u.d.ship ? clamp(d * Math.min(1, dt * 5), -helm(u) * dt, helm(u) * dt) : d * Math.min(1, dt * 10); } // (a hull swings round slowly)

  // ---------------- per-unit AI ----------------
  updateUnit(u, dt) {
    u.cd -= dt * (u.rageT > this.time ? 1.7 : 1); u.swingT += dt; u.speedNow = 0; u.think -= dt;
    if (dt) { const mv = Math.hypot(u.x - u.px, u.z - u.pz); u.gs += (mv / dt - u.gs) * Math.min(1, dt * 12); u.px = u.x; u.pz = u.z; u.run = mv > u.d.spd * dt * .55 ? Math.min(20, u.run + mv) : Math.max(0, u.run - dt * 5); }
    if (u.dash) return stepRush(this, u, dt); // off like an arrow (champions.js)
    if (u.blow) stepBlow(this, u);
    if (u.cast) { this.stepCast(u, dt); if (u.cast && !u.possessed) return; } // in the middle of a special attack
    if (u.stunT > this.time && !u.possessed) { u.path = null; return; } // stunned (Earthshaker): reeling, can't move or fight
    u.braced = u.d.vsHorse && u.task.type !== 'move' && u.run < .5;
    if (u.d.regen && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.d.regen * dt);
    if (u.d.heal && !u.possessed) { // healers mend wounded friends nearby, and walk to the nearest wounded one when idle
      if ((u.healT = (u.healT || 0) - dt) <= 0) {
        u.healT = 1; let n = 0, far = null, fd = 14;
        this.unitsNear(u.x, u.z, 14, o => { if (!o.alive || o.team !== u.team || o === u || o.hp >= o.maxHp || o.d.ship) return; const d = Math.hypot(o.x - u.x, o.z - u.z); if (d < 4.5 && n < 4) { o.hp = Math.min(o.maxHp, o.hp + u.d.heal); n++; } else if (d < fd) { fd = d; far = o; } });
        if (n) { if (u.swingT > 1.9) u.swingT = 0; this.onHeal?.(u); } else if (far && u.task.type === 'idle') this.moveTo(u, far.x, far.z);
      }
    }
    if (u.possessed) return;
    const t = u.task;
    switch (t.type) {
      case 'idle':
        if (u.faceYaw != null) { this.face(u, u.faceYaw, dt); if (Math.abs(angDiff(u.yaw, u.faceYaw)) < .05) u.faceYaw = null; }
        else if (u.d.ship && !u.d.fisher && (u.moorT = (u.moorT || 0) - dt) <= 0) { u.moorT = 2; afresh(this, u); if (u.task !== t) break; }
        if (u.d.acq && u.think <= 0 && !u.routed) {
          u.think = .4; const st = u.stance || 'aggressive', e = this.nearestEnemy(u, st === 'hold' ? u.d.rng + 1 : u.d.acq, true, false, 1);
          if (e) this.joinIn(u, e);
        }
        break;
      case 'move': if (this.goTo(u, t.x, t.z, 0, dt)) { this.setTask(u, { type: 'idle' }); u.faceYaw = t.face; } break;
      case 'amove': case 'follow': {
        if (u.d.acq && u.think <= 0) { u.think = .4; const e = this.nearestEnemy(u, u.d.acq, t.type === 'amove', false, 2); if (e) { this.attack(u, e, t); break; } }
        if (t.type === 'follow') {
          const L = t.leader; if (!L.alive) { this.setTask(u, { type: 'idle' }); break; }
          const ox = Math.sin(L.yaw + Math.PI + t.off.a) * t.off.d, oz = Math.cos(L.yaw + Math.PI + t.off.a) * t.off.d;
          const tx = L.x + ox, tz = L.z + oz;
          if (Math.hypot(tx - u.x, tz - u.z) > (u.path ? .2 : 1.1)) { u.repath = Math.min(u.repath || 0, .5); this.goTo(u, tx, tz, .15, dt, 2.8); } else u.path = null; // (once on the way he keeps pace right up to his place, instead of stopping and starting)
        } else if (this.goTo(u, t.x, t.z, 1.5, dt)) { if (Math.hypot(u.x - t.x, u.z - t.z) < 4 || !this.breach(u, t.x, t.z)) this.setTask(u, { type: 'idle' }); }
        break;
      }
      case 'attack': {
        const e = t.t;
        if (e.animal && e.kind === 'res') { // hunting an animal (any troop)
          if (!e.alive || e.hp <= 0) { this.setTask(u, { type: 'idle' }); break; }
          if (this.reachDist(u, e) <= u.d.rng + (u.d.ranged ? 0 : .3)) {
            this.engage(u); u.path = null; this.face(u, Math.atan2(e.x - u.x, e.z - u.z), dt);
            if (u.cd <= 0) { u.cd = u.d.cd; u.swingT = 0; if (u.d.ranged) { this.shoot(u, e, u.d.dmg); this.shots[this.shots.length - 1].hunt = e; } else if (hurtAnimal(e, u.d.dmg, u, this.time)) this.onHunt?.(e); }
          } else { u.repath = Math.min(u.repath || 0, .6); this.goTo(u, e.x, e.z, Math.max(u.d.rng * .8, .9), dt); }
          break;
        }
        if (!e.alive || e.boarded || e.indoors) { if (t.resume) this.setTask(u, t.resume); else { const n = (u.d.acq || t.loose) && !u.routed && u.stance !== 'hold' ? this.nearestEnemy(u, (u.d.acq || 9) + 4, true, false, 1) : null; if (n) this.setTask(u, { type: 'attack', t: n, auto: true, home: t.home || { x: u.x, z: u.z } }); else if (t.loose && u.d.acq && !e.alive && !u.routed && u.stance !== 'hold') this.amove(u, e.x, e.z); else this.toPost(u, t); } u.think = 0; break; } // target down (or gone inside a building or a ship): take on the next enemy nearby
        if (t.resume && e.d?.ship && u.d.melee && !u.d.ship && !u.d.fly) { this.setTask(u, t.resume); break; } // on the march: no stopping for ships that can't be reached on foot
        const rng = u.d.rng;
        if (e.kind === 'bld' && u.think <= 0 && u.d.acq && !u.d.vsBld && u.stance !== 'hold') { // (whoever was sent to this very building looks up only when soldiers are close)
          u.think = .4; const free = t.resume || t.auto, n = this.nearestEnemy(u, free ? u.d.acq : 7, false, !free, 2); if (n && ((dist(u, n) <= rng && !this.walled(u, n)) || canReach(this.walkFor(u), u.x, u.z, n.x, n.z, rng + .6))) { this.turnOn(u, n); break; }
        }
        const past = !u.d.ranged && !u.d.fly && e.kind === 'unit' && this.reachDist(u, e) <= rng && this.walled(u, e); // he stands behind a wall: go round it, or through it
        if (u.stance === 'hold' && (past || this.reachDist(u, e) > rng)) { this.setTask(u, { type: 'idle' }); break; } // hold ground: never chase
        if (t.loose && u.think <= 0 && (!u.d.horse || dist(u, e) < 3)) { u.think = .4; const n = this.nearestEnemy(u, u.d.acq || 9, false, false, 2); if (n && n !== e) { this.attack(u, n, t); break; } } // no room beside him: his comrades (riders look for them only once they are there)
        if (u.stance === 'defensive' && t.auto && t.home && Math.hypot(u.x - t.home.x, u.z - t.home.z) > 9) { this.moveTo(u, t.home.x, t.home.z); break; }
        if (!past && this.reachDist(u, e) <= rng) {
          t.late = 0; this.engage(u); u.path = null; this.face(u, Math.atan2(e.x - u.x, e.z - u.z), dt);
          if (u.cd <= 0) {
            u.cd = u.d.cd; u.swingT = 0;
            if (u.d.ranged) { this.shoot(u, e, u.d.dmg); if (e.kind === 'unit' && !e.d.ranged && dist(u, e) < 2.2 && !u.d.horse) u.cd *= 1.7; } // archers are clumsy up close
            else {
              const charge = u.d.horse && u.run > 6 && e.kind === 'unit'; // cavalry charge: a running start hits twice as hard and shakes the line
              this.damage(e, u.d.dmg * (charge ? 2 : 1), u); if (charge) { u.run = 0; this.shake(e, 15); this.onCharge?.(u, e); }
            }
          }
        } else {
          // chase; whoever took this enemy on by himself gives up when it gets away or leads him too far from his post
          if (e.kind === 'unit' && t.resume && dist(u, e) > (u.d.acq || 8) * 1.8) { this.setTask(u, t.resume); break; } // (on the march: he is not worth running after)
          if (e.kind === 'unit' && !t.resume && t.auto && (dist(u, e) > (u.d.acq || 8) * 2.2 || (t.home && Math.hypot(u.x - t.home.x, u.z - t.home.z) > Math.max(16, e.d.rng + 5)))) { this.toPost(u, t); break; }
          const reach = e.kind === 'bld' ? e.size / 2 + rng * .8 : Math.max(rng * .8, .9);
          u.repath = Math.min(u.repath || 0, e.kind === 'unit' ? .8 : 99);
          if (this.goTo(u, e.x, e.z, reach, dt)) { if (e.d?.ship && !u.d.ranged) this.setTask(u, { type: 'idle' }); /* can't reach a boat on foot */
            else if (!((past || this.reachDist(u, e) > rng + 1.5) && this.breach(u, e.x, e.z)) && this.time - (t.late = t.late || this.time) > 4) { this.setTask(u, t.resume || { type: 'idle' }); if (!t.auto && !t.resume) this.cantReach(u, e.x, e.z); } } // can't be got at (across the water, up on a rock, or his friends are in the way): don't stand there for ever
        }
        break;
      }
      case 'patrol': {
        if (u.d.acq && u.think <= 0) { u.think = .4; const e = this.nearestEnemy(u, u.d.acq, true, false, 2); if (e) { this.attack(u, e, t); break; } }
        const P = t.leg ? t.b : t.a; if (this.goTo(u, P.x, P.z, 1.2, dt)) { t.leg = !t.leg; u.path = null; }
        break;
      }
      case 'garrison': {
        const h = t.b; if (!h.alive || !h.cargo) { this.resumeWork(u); break; }
        const d = this.edgeDist(u, h);
        if (h.cargo.length >= 15) { if (d < 4) u.path = null; else this.goTo(u, h.x, h.z, h.size / 2 + 2, dt); break; } // full: wait by the wall, under its arrows, until there's room or the all clear
        if (d <= 1.2 || (this.goTo(u, h.x, h.z, h.size / 2 + .8, dt) && d < 3.2)) this.enterHall(u, h);
        break;
      }
      case 'repair': {
        const b = t.b, T = this.T[u.team];
        if (!b.alive || b.hp >= b.maxHp) { this.setTask(u, { type: 'idle' }); break; }
        if (this.edgeDist(u, b) <= (b.d.dock ? 2.4 : 1.0) || (u.near === b && this.edgeDist(u, b) < 3.2)) {
          u.path = null; this.face(u, Math.atan2(b.x - u.x, b.z - u.z), dt); if (u.swingT > WORK_BEAT) { u.swingT = 0; this.onWork?.(u, u.d.mech ? 'beam' : 'knock'); }
          const rk = this.civ[u.team].sky ? 'g' : 'w', add = Math.min(b.maxHp - b.hp, b.maxHp / ((b.d.sky ? Math.max(15, b.d.time) : b.d.time) * 3) * dt / (1 + .25 * Math.max(0, (b.nb || 1) - 1))), cost = add * .08; // (many hands get in each other's way: a crowd of peasants can't outdo an army)
          if (T[rk] < cost) { if (u.team === 0 && this.time - (this.lastRepWarn || 0) > 8) { this.lastRepWarn = this.time; this.toast(`Not enough ${goods(this.civKeys[0])[rk]} to repair.`, 2); } this.setTask(u, { type: 'idle' }); break; }
          T[rk] -= cost; b.hp += add; b.nbNow = (b.nbNow || 0) + 1;
        } else if (this.goTo(u, b.x, b.z, b.size / 2 + (b.d.dock ? 1.8 : .6), dt)) { if (this.edgeDist(u, b) < 3.2) u.near = b; else { this.setTask(u, { type: 'idle' }); this.cantReach(u, b.x, b.z); } }
        break;
      }
      case 'board': {
        const sh = t.ship;
        if (!sh.alive || sh.cargo.length >= sh.d.carry) { this.setTask(u, { type: 'idle' }); break; }
        if (dist(u, sh) <= sh.d.rad + 2.8) { u.boarded = sh; sh.cargo.push(u); u.selected = false; this.setTask(u, { type: 'idle' }); this.onBoard?.(u); break; }
        u.repath = Math.min(u.repath || 0, 1); if (this.goTo(u, sh.x, sh.z, sh.d.rad + 2.4, dt)) u.path = null;
        break;
      }
      case 'unload': {
        if (!u.cargo?.length) { this.setTask(u, { type: 'idle' }); break; }
        if (this.goTo(u, t.x, t.z, 3.5, dt) || Math.hypot(u.x - t.x, u.z - t.z) < 4.5) { this.unloadAt(u, t.x, t.z); this.setTask(u, { type: 'idle' }); }
        break;
      }
      case 'gather': {
        let r = t.res;
        if (!r.alive) { r = (t.hunt && this.huntTarget(r.x, r.z, 40)) || this.nearestRes(r.x, r.z, r.rt, r.fish ? 40 : 15, !!r.fish) || this.oreBy(u, r, 20); if (!r) { this.usedUp(u, t.res); if (u.carry) this.setTask(u, { type: 'return' }); else this.setTask(u, { type: 'idle' }); break; } t.res = r; u.path = null; }
        const good = this.goodOf(u, r); if (u.carry && (u.carry.rt !== good || u.carry.amt >= this.T[u.team].carry)) { this.setTask(u, { type: 'return', back: t }); break; }
        if (r.animal && r.hp > 0) { // hunting: walk up and strike with the peasant's own weapon and stats (big animals fight back: see bears())
          const reach = (u.d.rng || 1.2) + (r.r || .5);
          if (Math.hypot(u.x - r.x, u.z - r.z) <= reach) { this.engage(u); u.path = null; this.face(u, Math.atan2(r.x - u.x, r.z - u.z), dt); t.late = 0; if (u.cd <= 0) { u.cd = u.d.cd || 1.3; u.swingT = 0; if (hurtAnimal(r, u.d.dmg, u, this.time)) this.onHunt?.(r); } }
          else { u.repath = Math.min(u.repath || 0, .6); if (this.goTo(u, r.x, r.z, reach * .8, dt) && this.time - (t.late = t.late || this.time) > 3) this.otherRes(u, r); }
          break;
        }
        const by = Math.hypot(u.x - r.x, u.z - r.z) <= r.r + (u.d.ship ? 1.9 : .95);
        if (t.seatOf !== r && !u.d.ship) { t.seatOf = r; t.on = false; t.seat = this.seat(u, r); t.late = 0;
          if (!t.seat && !(r.animal && r.hp > 0)) { // no room left at this tree: take the one beside it. Can't be reached at all (built round, or on an island): something else of the kind, or stop
            const ok = this.reaches(u, r), q = ok && (t.moves = (t.moves || 0) + 1) > 3 ? null : this.nearestRes(r.x, r.z, r.rt, ok ? 6 : 25, false, u, r); if (q) { t.res = q; break; }
            if (!ok) { this.setTask(u, { type: 'idle' }); this.cantReach(u, r.x, r.z); break; }
          }
        }
        if (by && (t.on || !t.seat)) {
          u.path = null; this.face(u, Math.atan2(r.x - u.x, r.z - u.z), dt);
          const got = takeRes(r, RATE[r.rt] * (r.animal ? 1.4 : 1) * dt * this.gatherMul(u.team) * (this.civ[u.team].gather?.[r.rt] || 1) * this.T[u.team].gm[r.rt] * (r.fish ? this.T[u.team].fish : 1));
          u.carry = u.carry || { rt: good, amt: 0 }; u.carry.amt += got; u.work = true;
          if (u.swingT > WORK_BEAT) { u.swingT = 0; this.onWork?.(u, u.d.mech ? 'beam' : r.rt === 'w' ? 'chop' : r.rt === 'g' || r.rt === 's' ? 'stone' : null); }
        } else if (t.seat ? this.goTo(u, t.seat.x, t.seat.z, .25, dt) : this.goTo(u, r.x, r.z, r.r + (u.d.ship ? 1.6 : .92), dt)) {
          if (by) t.on = true; else if (t.seat) t.seat = null; // his place is walled in or taken: simply get as near as he can
          else if (this.time - (t.late = t.late || this.time) > 2) this.otherRes(u, r);
          else { const dx = r.x - u.x, dz = r.z - u.z, l = Math.hypot(dx, dz) || 1, sp = Math.min(u.d.spd * dt, l); this.step(u, dx / l * sp, dz / l * sp); this.face(u, Math.atan2(dx, dz), dt); } // the path ended just short (a carcass or bush off the cell grid): walk straight in
        }
        break;
      }
      case 'farm': {
        const b = t.b; if (!b.alive) { this.setTask(u, { type: u.carry ? 'return' : 'idle' }); break; }
        if (u.carry && (u.carry.rt !== 'f' || u.carry.amt >= this.T[u.team].carry)) { this.setTask(u, { type: 'return', back: t }); break; }
        if (Math.hypot(u.x - b.x, u.z - b.z) < 1.3) {
          const got = Math.min(b.food, RATE.f * .85 * dt * this.gatherMul(u.team) * (this.civ[u.team].gather?.f || 1) * this.T[u.team].gm.f); b.food -= got;
          u.carry = u.carry || { rt: 'f', amt: 0 }; u.carry.amt += got; if (u.swingT > WORK_BEAT) { u.swingT = 0; this.onWork?.(u, 'dig'); }
          if (b.food <= 0) { // the field is worked out: sow it again for the price of a new one, or give it up if there's no wood
            if (this.afford(u.team, b.d.cost)) { this.pay(u.team, b.d.cost); b.food = this.farmFood(u.team); if (u.team === 0 && this.time - (this.lastSow ?? -99) > 60) { this.lastSow = this.time; this.toast(`A field was worked out and sown again (${b.d.cost.w} wood).`, 2.5); } }
            else { this.kill(b); if (u.team === 0) this.toast(`A farm is worked out, and there is no wood (${b.d.cost.w}) to sow it again.`); }
          }
        } else if (this.goTo(u, b.x + .3, b.z + .3, .4, dt) && this.time - (t.late = t.late || this.time) > 3) { this.setTask(u, { type: 'idle' }); this.cantReach(u, b.x, b.z); } // (a closed fence round it)
        break;
      }
      case 'return': {
        const drop = (t.drop && t.drop.alive) ? t.drop : this.nearestDrop(u);
        if (!drop || !u.carry) { this.setTask(u, (drop && t.back) || { type: 'idle' }); break; } // (nowhere to bring it: wait)
        t.drop = drop;
        if (this.edgeDist(u, drop) <= (u.d.ship || drop.d.dock ? 2.4 : 1.0) || (u.near === drop && this.edgeDist(u, drop) < 3.2)) {
          const got = Math.floor(u.carry.amt + .001); this.T[u.team][u.carry.rt] += got; this.onDeposit?.(u, drop, u.carry.rt, got); u.carry = null;
          this.setTask(u, t.back || { type: 'idle' });
        } else if (this.goTo(u, drop.x, drop.z, drop.size / 2 + (u.d.ship ? 1.6 : .7), dt)) { if (this.edgeDist(u, drop) < 3.2) u.near = drop; else { t.drop = this.nearestDrop(u); if (t.drop === drop) { this.setTask(u, { type: 'idle' }); this.cantReach(u, drop.x, drop.z); } } }
        break;
      }
      case 'build': {
        const b = t.b; if (!b.alive) { this.setTask(u, { type: 'idle' }); break; }
        if (b.built) {
          if (b.type === 'farm' && this.farm(u, b)) break;
          let next = null, nd = 16; for (const o of this.blds) if (o.alive && !o.built && o.team === u.team) { const dd = dist(o, u); if (dd < nd) { nd = dd; next = o; } }
          if (next) this.build(u, next);
          else if (b.d.drop) { const r = this.workAt(b, u); if (!r || (r.kind === 'bld' ? this.farm(u, r) : this.gather(u, r)) === false) this.setTask(u, { type: 'idle' }); }
          else this.setTask(u, { type: 'idle' });
          break;
        }
        if (this.edgeDist(u, b) <= (b.d.dock ? 2.4 : 1.0) || (u.near === b && this.edgeDist(u, b) < 3.2)) {
          u.path = null; this.face(u, Math.atan2(b.x - u.x, b.z - u.z), dt); if (u.swingT > WORK_BEAT) { u.swingT = 0; this.onWork?.(u, 'knock'); }
          b.nbNow = (b.nbNow || 0) + 1; // every builder adds their share, so more builders finish faster
          const add = dt / b.d.time * (this.civ[u.team].build || 1) * (this.cheatOn(u.team, 'build') ? 40 : 1); b.progress = Math.min(1, b.progress + add); b.hp = Math.min(b.maxHp, b.hp + add * b.maxHp);
          if (b.progress >= 1) { b.built = true; if (b.mesh.isMesh) b.mesh.geometry = buildingGeo(b.type, b.team, { ...this.look(b.team), conn: this.wallConn(b) }); this.onBuilt?.(b); this.recount(); if (b.team === 0 && (!b.d.wall || b.d.gate)) this.toast(`${b.d.name} complete.`); }
          this.setBuildVisual(b);
        } else if (this.goTo(u, b.x, b.z, b.size / 2 + (b.d.dock ? 1.8 : .6), dt)) { if (this.edgeDist(u, b) < 3.2) u.near = b; else { this.setTask(u, { type: 'idle' }); this.cantReach(u, b.x, b.z); } } // as close as we can get
        break;
      }
    }
  }
  /** The next job for whoever built a drop-off: the nearest thing it stores (a Mining Camp: gold or stone, a Mill: food or a free field, a Storehouse: anything). */
  workAt(b, by = null) {
    const D = b.d.dock ? 'wf' : b.d.drop === 1 ? 'wgsf' : b.d.drop; let best = null, bd = 14;
    for (const k of D) { const r = this.nearestRes(b.x, b.z, k, bd, false, by); if (r && !(D.length > 2 && r.animal && r.hp > 0)) { bd = dist(r, b); best = r; } } // (a Storehouse's builder doesn't run after a passing deer)
    return best || (D.includes('f') && this.blds.find(o => o.alive && o.built && o.team === b.team && o.type === 'farm' && dist(o, b) < 20 && !(o.farmer?.alive && o.farmer.task.b === o))) || null;
  }
  gatherMul(team) { return team === 1 && !this.pvp && (this.mode === 'skirmish' || this.mode === 'castle') ? this.diffD.gather : 1; }

  /** Its name: the Guard Towers and Keeps upgrades change what a Watchtower is. */
  bldName(b) { const t = b.type === 'tower' ? this.T[b.team].techs : null; return t?.has('keeps') ? 'Keep' : t?.has('guardtower') ? 'Guard Tower' : b.d.name; }
  /** What a building of this kind shoots with, upgrades included (its info card says the same). */
  bldAtk(team, type) {
    const d = this.bd(team, type), t = this.T[team].techs, n = (k, v) => t.has(k) ? v : 0, tw = type === 'tower';
    return { dmg: d.atk.dmg + n('fletching', 2) + n('bodkin', 2) + (tw ? n('guardtower', 4) + n('keeps', 4) : 0) + (type === 'hall' ? n('fortify', 3) : 0) + (d.wtower ? n('fortresswalls', 4) : 0) + (d.sky ? this.T[team].guns : 0), rng: d.atk.rng + n('fletching', 1) + n('bodkin', 1) + (tw ? n('guardtower', 2) + n('keeps', 1) : 0) + (d.sky ? this.T[team].gunRng : 0) };
  }

  updateBuilding(b, dt) {
    if (!b.built) { if (b.d.sky) stepDrop(this, b, dt); return; }
    if (b.d.mend && ((b.mendT = (b.mendT || 0) - dt) <= 0)) { // a well: nearby buildings of the same side slowly mend
      b.mendT = 1; for (const o of this.blds) if (o.alive && o.built && o.team === b.team && o.hp < o.maxHp && Math.hypot(o.x - b.x, o.z - b.z) < b.d.mend + o.size / 2) o.hp = Math.min(o.maxHp, o.hp + Math.max(2, o.maxHp * .004));
    }
    if (b.d.atk && (b.atkCd -= dt) <= 0) {
      const atk = this.bldAtk(b.team, b.type); b.atkCd = .5; const e = this.nearestEnemy({ x: b.x, z: b.z, team: b.team }, atk.rng + b.size / 2, false);
      if (e) {
        const T = this.T[b.team], guard = b.type === 'tower' && T.techs.has('guardtower'), fort = b.type === 'hall' && T.techs.has('fortify');
        const keep = b.type === 'tower' && T.techs.has('keeps');
        const arrows = 1 + (b.cargo ? Math.min(5, Math.floor(b.cargo.length / 3)) : 0) + (fort ? 1 : 0); // (there are windows for fifteen)
        b.atkCd = b.d.atk.cd; b.aimAt = e; b.aimT = this.time;
        for (let i = 0; i < arrows; i++) this.shoot(b, e, atk.dmg, new THREE.Vector3(b.x + (i - arrows / 2) * .4, b.y + (b.type === 'tower' ? (keep ? 6.6 : guard ? 5.6 : 4.6) : b.d.wtower ? 2.8 : b.type === 'sentry' ? 2.3 : b.d.sky ? 6 : 3), b.z));
      }
    }
    if (b.cargo && this.time >= (b.lookT || 0)) {
      b.lookT = this.time + 1; const T = this.T[b.team];
      if (T.bell && !this.units.some(u => u.alive && u.team === b.team && u.task.type === 'garrison')) T.bell = false; // nobody left who heeds it
      if (b.cargo.length && (!T.bell || (b.team === 1 && !this.pvp))) { // whoever ran inside by himself comes out when it has been quiet for a while (your own bell waits for your all clear)
        let foe = false; this.unitsNear(b.x, b.z, 22, u => { if (u.team !== b.team && u.d.acq) foe = true; });
        if ((b.calm = foe ? 0 : (b.calm || 0) + 1) > 4) this.ungarrison(b);
      }
      if (b.team === 1 && !this.razeTold && !this.pvp) { // your men are at his Town Hall, but with the wrong weapons: say so, once
        let n = 0, slow = 0, engine = false; for (const u of this.units) if (u.alive && u.team === 0 && u.task.type === 'attack' && u.task.t === b) { if (u.d.vsBld || u.d.god) engine = true; else if (this.reachDist(u, b) <= u.d.rng + 1) { n++; if (u.d.ranged || u.d.vsHorse > 1) slow++; } }
        this.razeN = !engine && n > 4 && slow > n / 2 ? (this.razeN || 0) + 1 : 0;
        if (this.razeN > 7) { this.razeTold = true; this.toast(this.civ[0].sky ? 'Rifles are slow work against a Town Hall. Scorchers burn it faster, Hover Tanks (Hover Bay) fastest of all.' : `Arrows and spears are slow work against a ${b.d.name}. Swordsmen and Knights break it faster, Catapults (Siege Workshop) fastest of all.`, 7); }
      }
    }
    let q = b.queue[0];
    if (q) {
      const fast = this.cheatOn(b.team, 'build') ? 40 : 1;
      if (!q.tech && q.t >= 1 && this.full(b.team)) { // ready, but there is no room for one more: he waits, and research queued behind him goes ahead
        if (!q.told) { q.told = 1; if (b.team === 0 && this.time - (this.fullT ?? -99) > (this.T[0].cap >= MAX_POP ? 60 : 15)) this.fullT = this.time, this.toast(this.T[0].cap >= MAX_POP ? `Your people can't grow beyond ${MAX_POP}: the next ${this.stat(0, q.type).name} is waiting.` : `The next ${this.stat(0, q.type).name} is waiting${this.civ[0].sky ? ': you need another Reactor' : ' for a place to live: build a House'}.`, 4); }
        if (!(q = b.queue.find(o => o.tech))) return;
      }
      if (q.tech) { q.t += dt / TECH[q.tech].time * fast; if (q.t >= 1) { b.queue.splice(b.queue.indexOf(q), 1); this.applyTech(b.team, q.tech); } return; }
      if (q.t < 1) q.t += dt / this.stat(b.team, q.type).time * fast;
      if (q.t >= 1) {
        if (!this.full(b.team)) {
          b.queue.shift();
          const side = b.team === 0 ? 1 : -1;
          const u = this.spawnUnit(b.team, q.type, b.x + side * (b.size / 2 + .8), b.z + side * (b.size / 2 + .8));
          const fish = u.d.fisher && !b.rally && this.nearestRes(u.x, u.z, 'f', 60, true); if (u.d.ship) launch(this, b, u, !b.rally && !fish); if (fish) this.gather(u, fish);
          this.recount();
          if (b.rally) {
            const o = b.rally.res, q = o && !o.alive && this.nearestRes(o.x, o.z, o.rt, o.fish ? 40 : 15, !!o.fish, u); if (q) this.setRally(b, q.x, q.z, q); else if (o && !o.alive) this.usedUp(u, o); // (that tree has been felled: on to the next one)
            if (b.rally.res?.alive && (b.rally.res.fish ? u.d.fisher : u.type === 'peasant')) this.gather(u, b.rally.res);
            else if (u.d.ship) this.formation([u], b.rally.x, b.rally.z); else this.moveTo(u, b.rally.x, b.rally.z);
          } else if (u.type === 'peasant' && (b.team === 0 || this.pvp)) { const r = this.civ[u.team].sky ? this.nearestRes(u.x, u.z, 'g', 34, false, u) || this.nearestRes(u.x, u.z, 's', 34, false, u) : this.nearestRes(u.x, u.z, 'f', 14) || this.nearestRes(u.x, u.z, 'w', 20); if (r) this.gather(u, r); }
          this.onTrained?.(u, b); this.onTrained2?.(u, b);
        }
      }
    }
  }

  /** What a spell leaves on the ground (v0.53): 'fire' keeps burning the caster's enemies (and animals) that stand in it, 'ice' slows
   *  them, 'scorch' is only a mark. The caster's own side is never touched. main.js draws it (onZone). */
  addZone(kind, x, z, r, life, src, dmg = 0) {
    const zn = { kind, x, z, r, life, until: this.time + life, team: src?.team ?? -1, src, dmg, tick: .5 };
    if (kind !== 'scorch') (this.zones || (this.zones = [])).push(zn); this.onZone?.(zn);
  }
  stepZones(dt) {
    const Z = this.zones; if (!Z?.length) return;
    for (let i = Z.length - 1; i >= 0; i--) {
      const z = Z[i]; if (this.time >= z.until) { Z.splice(i, 1); continue; }
      if ((z.tick -= dt) > 0) continue; z.tick = .5; const src = z.src?.alive ? z.src : { d: UD.wizard, team: z.team, alive: false, x: z.x, z: z.z };
      this.unitsNear(z.x, z.z, z.r + 1, u => { if (!u.alive || u.team === z.team || u.d.ship || u.d.fly || u.boarded || Math.hypot(u.x - z.x, u.z - z.z) > z.r) return; if (z.kind === 'ice') u.chillT = this.time + .7; else this.damage(u, z.dmg, src); });
      if (z.kind === 'fire') for (const a of animals) if (a.alive && a.hp > 0 && Math.hypot(a.x - z.x, a.z - z.z) < z.r && hurtAnimal(a, z.dmg, src, this.time)) this.onHunt?.(a);
    }
  }
  update(dt) {
    if (this.sky && !this.puppet) try { stepSkyborn(this, dt); } catch (e) { oops(e); this.strikes = null; }
    if (this.axes?.length || this.rain?.length) try { stepChampions(this, dt); } catch (e) { oops(e); this.axes = this.rain = null; }
    try { this.stepZones(dt); } catch (e) { oops(e); this.zones = null; } // (every part below is guarded on its own: one fault must not stop the rest of the game)
    if (this.puppet) return this.puppetUpdate(dt);
    if (this.over && this.over !== 'continue') { /* keep animating */ }
    this.time += dt;
    if (this.god?.on) for (const t of [0, 1]) if (this.god.T[t].res) for (const r of ['f', 'w', 'g', 's']) if (this.T[t][r] < 50000) this.T[t][r] = 99999;
    this.rebuildHash(); pathTick();
    if ((this.moraleT = (this.moraleT || 0) + dt) >= 1) { this.moraleT = 0; this.moraleTick(); this.envNews(); }
    if (this.cycle) stepEnv(this.env, dt);
    try { updateAnimals(dt, this.time); this.bears(dt); } catch (e) { oops(e); }
    try { this.field?.update(dt); this.fow?.update(dt); if (this.mission && !this.over) { this.mission.tick?.(this, dt); if ((this.misT = (this.misT || 0) + dt) > 1) { this.misT = 0; this.checkEnd(); } } } catch (e) { oops(e); }
    for (const b of this.blds) b.nbNow = 0;
    for (const u of this.units) if (u.alive) { if (u.boarded) { u.x = u.boarded.x; u.z = u.boarded.z; continue; } try { this.updateUnit(u, dt); } catch (e) { oops(e); u.task = { type: 'idle' }; u.path = null; u.blow = u.cast = null; } } // (whatever it was doing, it stops)
    try { crowd(this, dt); } catch (e) { oops(e); } // elbow room
    for (const b of this.blds) { b.nb = b.nbNow || 0; if (b.alive) try { this.updateBuilding(b, dt); } catch (e) { oops(e); } }
    try { this.updateShots(dt); } catch (e) { oops(e); this.shots.pop()?.mesh.removeFromParent(); }
    if (this.hero && !this.hero.alive && this.heroRespawn > 0 && !this.over) {
      this.heroRespawn -= dt;
      if (this.heroRespawn <= 0) { const hall = this.blds.find(b => b.alive && b.team === 0 && b.type === 'hall'); if (hall) { this.hero = this.spawnUnit(0, this.heroType(0), hall.x + 3.5, hall.z + 3.5); this.recount(); this.toast(`Your ${this.hero.d.name} has returned.`, undefined, { x: this.hero.x, z: this.hero.z, kind: 'good', pri: 2 }); this.onHero?.(this.hero); } }
    }
    // the enemy Commander returns too (45 s after falling, 90 s on Squire; a friend's as fast as yours), as long as their Town Hall stands
    if (this.mode === 'skirmish' || this.mode === 'castle') { // (online, this brings back the friend's Commander)
      const eh = this.units.find(u => u.alive && u.team === 1 && u.d.hero);
      if (eh) { this.eHeroSeen = true; this.eHeroT = 0; }
      else if (this.eHeroSeen && (this.eHeroT = (this.eHeroT || 0) + dt) > (this.pvp ? 30 : this.diffD.back)) { const h = this.blds.find(b => b.alive && b.team === 1 && b.type === 'hall'); if (h) { this.spawnUnit(1, this.heroType(1), h.x - 3.5, h.z - 3.5); this.recount(); if (this.time > 60) this.toast(`The enemy ${UD[this.heroType(1)].name} has returned.`, 2.5); } this.eHeroT = 0; }
    }
    // Castle mode: each side's castle clock
    if (this.mode === 'castle' && !this.over) {
      this.castleHold = this.castleHold || [0, 0];
      for (const t of [0, 1]) {
        const c = this.blds.find(b => b.alive && b.built && b.team === t && b.type === 'castle');
        if (c) { if (this.castleHold[t] === 0) { this.onAlert?.(c.x, c.z, t === 0 ? 'good' : 'danger', '', 3); this.big(t === 0 ? 'Your Castle stands' : 'An enemy Castle stands', { sub: t === 0 ? 'Keep it standing for 5:00 to win.' : 'Destroy it within 5:00 or you lose!', kind: t === 0 ? 'good' : 'bad', pic: 'b:castle', team: t, secs: 4 }); } this.castleHold[t] += dt; }
        else if (this.castleHold[t] > 0) { this.big(t === 0 ? 'Your Castle has fallen' : 'The enemy Castle has fallen', { sub: t === 0 ? 'The clock is set back. Build another!' : 'Their clock is set back.', kind: t === 0 ? 'bad' : 'good' }); this.castleHold[t] = 0; }
      }
      if ((this.castleCheck = (this.castleCheck || 0) + dt) > .5) {
        this.castleCheck = 0; this.checkEnd(); const left = this.over || this.blds.some(b => b.alive && b.built && b.team === 1 && b.d.trains) ? 0 : this.remnant(1).length, was = this.lastFoes; this.lastFoes = left > 0 && left < 5; // the last few have nowhere left to hide
        if (this.lastFoes && !was) this.toast(left > 1 ? `Only ${left} enemies are left. They are marked on your map: hunt them down!` : 'Only one enemy is left, marked on your map: hunt him down!', 5);
      }
    }
    // dead unit cleanup
    for (let i = this.units.length - 1; i >= 0; i--) { const u = this.units[i]; if (u.dead && (u.deathT += dt) > (u.d.ship ? 4 : 40)) { u.batch.release(u.slot); this.units.splice(i, 1); } } // the fallen stay on the field for a while
    this.blds = this.blds.filter(b => b.alive);
  }

  /** Online guest: the host runs the real game; here we only animate what it sends (see net.js). */
  puppetUpdate(dt) {
    this.time += dt; this.rebuildHash(); pathTick(); this.fow?.update(dt); this.updateShots(dt);
    if ((this.moraleT = (this.moraleT || 0) + dt) >= 1) { this.moraleT = 0; this.envNews(); }
    for (const u of this.units) { u.swingT += dt; u.cd -= dt * (u.rageT > this.time ? 1.7 : 1); if (u.dash) stepRush(this, u, dt); if (u.blow) stepBlow(this, u); if (u.dead) u.deathT += dt; }
    this.blds = this.blds.filter(b => b.alive);
  }
  /** An arrow/bolt/stone for show only (online guest): flies, but hurts nobody. */
  shootVisual(src, t, as, from) { (this._shoot || this.shoot.bind(this))(src, t, 0, from, as); this.shots[this.shots.length - 1].visual = true; }
  /** Write every unit's pose into the instanced meshes. */
  syncVisuals(dt, hideId) {
    if (!this.rings && this.scene) this.rings = new TeamRings(this.scene);
    for (const u of this.units) try {
      u.y = u.d.ship ? WL : groundY(u.x, u.z);
      const k = Math.min(1, u.speedNow / 3); u.phase += dt * (4 + u.speedNow * 2.2);
      const sw = u.swingT < .35 ? u.swingT / .35 : 0;
      let tilt = 0, roll = 0, y = u.y;
      if (u.d.ship) { tilt = Math.sin(this.time * 1.1 + u.id) * .035; y += Math.sin(this.time * 1.6 + u.id) * .04 - (u.type === 'fishboat' ? .12 : u.type === 'galleon' || u.type === 'cog' ? .34 : .28) * u.scale; if (u.dead) { tilt += u.deathT * .2; y -= u.deathT * .7 * u.scale; } } // rocking / sinking
      else if (u.dead && u.d.cls === 'siege') { const w = Math.min(1, u.deathT * 3); tilt = .14 * w; roll = (u.id & 1 ? .4 : -.4) * w * (1.25 - .25 * w); y -= .14 * w + Math.max(0, u.deathT - 37) * .6; } // a wrecked machine slumps on a broken wheel
      else if (u.dead) { tilt = -Math.min(1, u.deathT * 2.5) * Math.PI / 2 * .95; y -= .12 * Math.min(1, u.deathT) + Math.max(0, u.deathT - 37) * .6; }
      if (u.d.mech && !u.d.arch && u.dead) { tilt = 0; y = u.y + (u.d.hover || 0) * u.scale * Math.max(0, 1 - (u.deathT / .45) ** 2) - Math.max(0, u.deathT - 37) * .6; } // (a machine crashes in its own way: its clip)
      else if (u.d.hover) y += (u.d.hover + Math.sin(this.time * 2.1 + u.id) * .06) * u.scale;
      if (u.arcT !== undefined) { const q = (this.time - u.arcT) / ABIL.hammerfall.late; if (q < 1) y += Math.sin(Math.PI * q) * 1.7; else u.arcT = undefined; } // (the Hammerlord's leap)
      if (u.yOver != null) y = u.yOver; // standing on a ship's deck or a building floor
      if (u.d.fly) { // in the air, u.air metres up: claws come down to their prey, and a slain creature drops like a stone (FALL seconds, as its clip has it)
        const alt = u.d.alt || 5, q = u.task, low = this.time - (u.downT ?? -9) < 1.6 || (u.d.melee && (u.swingT < .8 || (q.type === 'attack' && q.t?.alive && this.reachDist(u, q.t) < u.d.rng + 2))); /* (or men with swords have got at him) */ if (!u.dead) u.air = (u.air ?? alt) + ((low ? alt * .3 : alt) - (u.air ?? alt)) * Math.min(1, dt * 3.5);
        y = u.y + (u.dead ? Math.max(0, u.air * (1 - (u.deathT / FALL) ** 2)) : u.air + Math.sin(this.time * 1.7 + u.id) * .3); tilt = u.dead ? Math.min(1, u.deathT) * .6 : 0; if (u.dead && u.d.mech) y -= Math.max(0, u.deathT - 37) * .6;
      }
      if (u.d.ranged && !u.d.ship) { // archers raise the bow while engaging and draw in time with their shots
        const t = u.task, engaged = u.aimHold || (t.type === 'attack' && t.t.alive && this.reachDist(u, t.t) <= u.d.rng + .5);
        u.aimK = (u.aimK || 0) + ((engaged ? 1 : 0) - (u.aimK || 0)) * Math.min(1, dt * 6);
        u.drawK = clamp(1 - u.cd / u.d.cd, 0, 1);
      }
      const T = this.time, held = u.frozenT > T, tk = u.task, o = POSE, job = u.type !== 'peasant' ? null : tk.type === 'gather' ? (tk.res?.animal ? (tk.res.hp > 0 ? 'hunt' : 'butcher') : JOB[tk.res?.rt]) : tk.type === 'farm' ? 'farm' : tk.type === 'build' || tk.type === 'repair' ? 'build' : null;
      o.x = u.x; o.y = y; o.z = u.z; o.yaw = u.yaw; o.scale = u.big = u.scale * (u.d.ship || u.d.fly ? 1 : u.d.cls === 'siege' ? 1 + (this.bold - 1) * .5 : this.bold); o.s = Math.sin(u.phase) * .7 * k; o.swing = sw; o.tilt = tilt; o.roll = roll; if (u.d.cls === 'siege') o.odo = u.odo = (u.odo || 0) + (held ? 0 : u.speedNow) * dt; o.hidden = u.id === hideId || !!u.boarded || (u.fowHidden = u.team !== 0 && !!this.fow && !this.lastFoes && !this.fow.see(u.x, u.z));
      o.aim = u.aimK || 0; o.draw = u.drawK || 0; o.fl = u.d.fly ? T * (u.speedNow > .1 ? 6 : 3.5) + u.id : 0; o.dt = held ? 0 : dt; o.spd = held ? 0 : u.speedNow; // frozen by Frost Nova: held still
      o.away = u.awayT > T; o.swT = u.swingT; o.wind = u.engT > T - (this.puppet ? .25 : .06) && (!u.d.ranged || (u.d.pulse && u.aimK > .5)) ? u.cd : 99; o.spec = u.spec; o.specT = T - (u.specAt || 0); o.dead = u.dead; o.flies = !!u.d.fly; o.dT = u.deathT; o.fell = u.fell; o.hurt = T - (u.flinchAt ?? -99); o.hurtN = u.flinchN; o.block = u.blocking;
      o.fight = T - (u.engT ?? -99) < 2.5 || T - (u.hitT ?? -99) < 3; o.job = job; o.work = !!job && job !== 'hunt' && u.speedNow === 0; o.beat = WORK_BEAT; o.load = tk.type === 'return' ? u.carry?.rt : null;
      if (!u.possessed || !this.onPose?.(u, o, dt)) u.batch.set(u.slot, o); // (the unit you play as is posed bone by bone: live.js)
      if (u.d.ship) {
        if (!u.wake && u.alive) { u.wake = new THREE.Mesh(wakeGeo, wakeMaterial().clone()); this.scene.add(u.wake); }
        if (u.wake) {
          if (!u.alive) { u.wake.removeFromParent(); u.wake = null; }
          else {
            u.wakeK = (u.wakeK || 0) + ((u.speedNow > 0 ? 1 : 0) - (u.wakeK || 0)) * Math.min(1, dt * 2);
            const L = SHIP_LEN[u.type] || 4, len = 2 + 5 * u.wakeK, fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
            u.wake.position.set(u.x - fx * (len / 2 + L * .32), WL + .03, u.z - fz * (len / 2 + L * .32)); u.wake.rotation.y = u.yaw;
            u.wake.scale.set(L * .32 + .4, 1, len); u.wake.material.opacity = .15 + .6 * u.wakeK;
          }
        }
      }
      if (u.selected && u.alive && !u.possessed) {
        if (!u.ring) { u.ring = new THREE.Mesh(ringGeo, ringMats[u.team]); this.scene.add(u.ring); }
        u.ring.position.set(u.x, u.y + .06, u.z); u.ring.scale.setScalar(u.d.rad / .45 * 1.1);
      } else if (u.ring) { u.ring.removeFromParent(); u.ring = null; }
    } catch (e) { oops(e); }
    for (const b of this.blds) {
      if (b.selected) {
        if (!b.ring) { b.ring = new THREE.Mesh(b.plot || (b.plot = plotLine(b)), ringMats[b.team]); this.scene.add(b.ring); }
      } else if (b.ring) { b.ring.removeFromParent(); b.ring = null; }
    }
    this.rings?.update(this.units);
    this.figures.flush();
  }
}
export { BASES, SIZE };
