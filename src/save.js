// Save & resume: the running game is kept on this device (localStorage) and can be continued after a reload, a phone call or another game.
// Every kind of game has its own place (SLOTS in start.js). What is stored is plain data: a soldier, building or resource inside it is written as its
// number, so orders, rally points, the enemy's plans and a mission's own notes all come back pointing at the right one.
import { resources, takeRes, cellWalk, MAP } from './world.js';
import { nearestWalkable } from './path.js';
import { UD, BD, CIVS, MODES, TECH } from './data.js';
import { SLOTS, readSlot } from './start.js';
import { numbers } from './game.js';

const round = v => Math.round(v * 100) / 100, own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** The saved games on this device, the newest first (without the ones that can't be read). */
export function savedGames() {
  return Object.keys(SLOTS).map(slot => { const d = readSlot(slot); return d && { slot, mode: d.mode, mission: d.mission ?? null, step: d.tut?.i, civs: d.civs, time: +d.time || 0, map: d.map, seed: d.seed | 0 || 1, when: +d.when || 0 }; })
    .filter(Boolean).sort((a, b) => b.when - a.when);
}
export function clearSave(slot) { try { localStorage.removeItem(SLOTS[slot]); } catch { /* ignore */ } }
/** A saved game that can't be opened is put aside, so it is never in the way again. */
export function badSave(slot) { try { const s = localStorage.getItem(SLOTS[slot]); localStorage.removeItem(SLOTS[slot]); if (s) localStorage.setItem('bf.save.bad', s); } catch { /* ignore */ } }

// ---------------- plain data ----------------
const GONE = () => ({ alive: false, gone: true, hp: 0, x: 0, z: 0 }); // stands in for somebody who had fallen when the game was saved
/** Anything the game remembers → plain data. Models, functions and other things that can't be stored are left out. */
function enc(v, ix, deep = 0) {
  if (typeof v === 'number') return Number.isFinite(v) ? round(v) : null;
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
  if (typeof v !== 'object' || deep > 6) return undefined;
  if (v.kind === 'unit' || v.kind === 'bld') return v.alive && ix.has(v) ? { $: v.kind[0], i: ix.get(v) } : { $: 'x' };
  if (v.kind === 'res') return { $: 'r', i: v.id };
  if (Array.isArray(v)) return v.map(e => enc(e, ix, deep + 1) ?? null);
  const p = Object.getPrototypeOf(v); if (p !== Object.prototype && p !== null) return undefined; if (v.gone) return { $: 'x' };
  const o = {}; for (const k in v) { const e = enc(v[k], ix, deep + 1); if (e !== undefined) o[k] = e; } return o;
}
function dec(v, at) {
  if (!v || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(e => dec(e, at));
  if (own(v, '$')) return (v.$ === 'u' ? at.units[v.i] : v.$ === 'b' ? at.blds[v.i] : v.$ === 'r' ? at.res.get(v.i) : null) || GONE();
  const o = {}; for (const k of Object.keys(v)) if (k !== '__proto__') o[k] = dec(v[k], at); return o;
}
/** An order read back: if the one it was about is gone, go on with what came before it. */
function order(t, at) {
  t = dec(t, at); for (let n = 0; t && n < 5; n++) { if (typeof t.type === 'string' && !['t', 'b', 'res', 'leader', 'ship'].some(k => t[k]?.gone)) break; t = t.resume || t.back; }
  if (!t || typeof t.type !== 'string') return null; if (t.drop?.gone) delete t.drop; return t;
}
const AI_SKIP = ['g', 'D', 'S', 'team', 't', 'tick', 's', 'site', 'siteAt', 'siteN', 'lastPeas', 'near', 'guests', 'danger', 'mixC', 'mixT', 'foeMix', 'pressT']; // (what the enemy looks up again by itself)
const FLAGS = ['raider', 'scout', 'inArmy', 'routed', 'stunT', 'frozenT', 'chillT', 'faceYaw', 'wardT', 'rageT', 'hasteT', 'cryT']; // times are the game's own clock, which is saved too

// ---------------- write ----------------
/** Keeps the running game. Returns false when there is nothing to keep, null when the browser refuses to store it.
 *  `match`: an online match is kept by its own rules, under the name that online play gives it. */
export function saveGame(app, match) {
  const g = app.game, key = match || (!app.multi && app.slot && SLOTS[app.slot]); if (!g || g.over || !key) return false;
  const B = g.blds.filter(b => b.alive), U = g.units.filter(u => u.alive), ix = new Map(); B.forEach((b, i) => ix.set(b, i)); U.forEach((u, i) => ix.set(u, i));
  const E = v => enc(v, ix), pv = app.mode === 'pov' ? app.pov.unit : null, F = g.fow, reveal = !!(F && !F.on && F.was);
  let fow = null; if (F) { const on = F.on; F.on = on || reveal; fow = F.save(); F.on = on; } // (God mode's Reveal hides the fog, it doesn't forget it)
  const data = {
    v: 2, when: Date.now(), ver: globalThis.BF_VERSION, mode: g.mode, diff: g.diff, civs: g.civKeys, map: MAP.id, seed: MAP.seed, time: round(g.time), mission: g.mission ? app.campaign?.id ?? 0 : null,
    T: g.T.map(T => ({ ...E({ ...T, techs: 0 }), f: Math.floor(T.f), w: Math.floor(T.w), g: Math.floor(T.g), s: Math.floor(T.s || 0), techs: [...T.techs] })),
    // the land: only what has been used up; animals wander, so all of them
    res: resources.filter(r => r.animal || !r.alive || r.amt < r.max).map(r => [r.id, r.alive ? Math.max(1, Math.round(r.amt)) : 0, round(r.x), round(r.z), ...(r.animal ? [r.hp, round(r.yaw)] : [])]),
    blds: B.map(b => ({ id: b.id, type: b.type, team: b.team, cx: b.cx, cz: b.cz, built: b.built, progress: round(b.progress), hp: round(b.hp), maxHp: round(b.maxHp), food: Math.round(b.food || 0), queue: E(b.queue), rally: E(b.rally) })),
    units: U.map(u => {
      const on = u.boarded || u.onShip, s = { id: u.id, type: u.type, team: u.team, x: round(on ? on.x : u.x), z: round(on ? on.z : u.z), yaw: round(u.yaw), hp: Math.max(.1, round(u.hp)), maxHp: round(u.maxHp), task: E(u.task) };
      if (on) s.in = E(on); if (u === g.hero) s.hero = true; if (u.carry) s.carry = E(u.carry); if (u.stance) s.stance = u.stance; if (u.vet) s.vet = u.vet; if (u.kills) s.kills = u.kills;
      if (u.morale < 100) s.morale = round(u.morale); if (u.bellTask) s.bell = E(u.bellTask); if (u.abil) s.abil = E(u.abil); for (const k of FLAGS) if (u[k]) s[k] = E(u[k]); return s;
    }),
    ai: app.ai ? E(Object.fromEntries(Object.entries(app.ai).filter(([k]) => !AI_SKIP.includes(k)))) : null,
    heroRespawn: round(g.heroRespawn || 0), heroKind: g.heroKind, eHeroT: round(g.eHeroT || 0), eHeroSeen: !!g.eHeroSeen, castleHold: g.castleHold ? g.castleHold.map(round) : null, wavesDone: !!g.wavesDone,
    god: g.god?.on ? { T: g.god.T, reveal } : null, ms: g.ms ? E(g.ms) : null, tut: app.tut?.save ? E(app.tut.save()) : null, groups: app.groups ? E(app.groups.g) : null,
    field: g.field ? g.field.save() : null, fog: !!(F && (F.on || reveal)), fow, env: g.env, cycle: g.cycle,
    strikes: g.strikes?.length ? g.strikes.map(s => [round(s.x), round(s.z), s.team, round(s.dmg), round(Math.max(.1, s.at - g.time))]) : undefined,
    cam: app.story?.on && app.story.was && !pv ? { x: round(app.story.was.x), z: round(app.story.was.z), yaw: round(app.story.was.yaw), dist: round(app.story.was.dist) } : { x: round(pv ? pv.x : app.rts.focus.x), z: round(pv ? pv.z : app.rts.focus.z), yaw: round(app.rts.yaw), dist: round(app.rts.distT ?? app.rts.dist) }, // (not where a scene of the story is looking)
  };
  try { localStorage.setItem(key, JSON.stringify(data)); return true; } catch { return null; }
}

// ---------------- read ----------------
/** The saved game in a slot, checked roughly; throws when it can't be used. (An online match, asked for by its name, is null then.) */
export function loadSave(slot) {
  if (!own(SLOTS, slot)) { try { return usable(JSON.parse(localStorage.getItem(slot))); } catch { return null; } }
  const d = readSlot(slot); if (!d) throw new Error('no saved game'); return usable(d);
}
function usable(d) {
  const ok = Array.isArray(d.T) && d.T.length === 2 && Array.isArray(d.units) && Array.isArray(d.blds) && Array.isArray(d.res);
  if (!ok || !own(MODES, d.mode) || !Array.isArray(d.civs) || !d.civs.every(c => own(CIVS, c)) || !Number.isFinite(d.time)) throw new Error('unreadable saved game'); return d;
}

/** Rebuild a saved game into a freshly created Game (same map, same peoples). Copes with saves of older versions, which know less. */
export function applySave(app, d) {
  const g = app.game, num = v => Number.isFinite(v), old = d.v === 1, at = { units: [], blds: [], res: new Map(resources.map(r => [r.id, r])) };
  // what grows and lies on the land (looked up by place too: a newer version may count the trees differently)
  const spot = new Map(resources.filter(r => !r.animal).map(r => [r.rt + (r.x | 0) + ',' + (r.z | 0), r]));
  for (const [id, a, x, z, hp, yaw] of d.res) {
    let r = at.res.get(id); if (r && !r.animal && num(x) && Math.hypot(r.x - x, r.z - z) > 1) r = spot.get(r.rt + (x | 0) + ',' + (z | 0)); if (!r || !num(a)) continue;
    if (r.animal && num(z)) { r.x = r.tx = x; r.z = r.tz = z; if (num(hp)) r.hp = hp; if (num(yaw)) r.yaw = yaw; }
    if (a <= 0) { if (r.alive) takeRes(r, r.amt + 1); } else if (a < r.amt) takeRes(r, r.amt - a);
  }
  // clear away what the start of a new game has set up, then rebuild everything from the save
  for (const u of g.units) { u.batch.release(u.slot); u.alive = false; } g.units.length = 0; g.hero = { alive: false };
  for (const b of [...g.blds]) g.unplace(b); g.blds.length = 0;
  d.T.forEach((T, i) => {
    const t = g.T[i], techs = new Set((Array.isArray(T.techs) ? T.techs : []).filter(k => own(TECH, k))); for (const k of Object.keys(T)) if (k !== 'techs' && k !== '__proto__' && typeof T[k] === (t[k] === undefined ? typeof T[k] : typeof t[k])) t[k] = T[k];
    t.techs = techs; if (old && techs.has('stonewalls')) t.wallHp = techs.has('fortresswalls') ? 5 : 2.5; g.figures?.setAge?.(i, t.age);
  });
  g.statCache.clear(); g.time = d.time;
  const nr = s => (Number.isSafeInteger(s?.id) && s.id > 0 && s.id < 1e8 ? s.id : 0), used = new Set(); let top = numbers.above([...d.blds, ...d.units].map(nr)); // everybody keeps his number (older saves have none; nobody gets one twice)
  const number = s => { const id = nr(s) && !used.has(s.id) ? s.id : top++; used.add(id); numbers.next(id); };
  at.blds = d.blds.map(s => {
    if (!own(BD, s.type) || !g.T[s.team] || !num(s.cx) || !num(s.cz)) return null;
    number(s); const b = g.placeBuilding(s.team, s.type, s.cx, s.cz, !!s.built); b.progress = num(s.progress) ? s.progress : 1; b.hp = num(s.hp) ? Math.max(1, s.hp) : b.hp; b.maxHp = s.maxHp || Math.max(b.maxHp, b.hp); if (num(s.food)) b.food = s.food;
    b.queue = (Array.isArray(s.queue) ? s.queue : []).filter(q => q && (q.tech ? own(TECH, q.tech) : own(UD, q.type))); g.setBuildVisual(b); return b;
  });
  at.units = d.units.map(s => {
    if (!own(UD, s.type) || !g.T[s.team] || !num(s.x) || !num(s.z)) return null;
    number(s); const u = g.spawnUnit(s.team, s.type, s.x, s.z); if (u.d.fly) { u.x = s.x; u.z = s.z; } u.maxHp = s.maxHp || u.maxHp * (1 + .1 * (s.vet || 0)); u.hp = Math.min(num(s.hp) ? s.hp : u.maxHp, u.maxHp); u.yaw = +s.yaw || 0;
    u.stance = s.stance || undefined; u.vet = s.vet || 0; u.kills = s.kills || 0; if (s.carry) u.carry = s.carry; if (num(s.morale)) u.morale = s.morale; if (s.abil) u.abil = s.abil; if (s.hero) g.hero = u; return u;
  });
  numbers.next(top);
  // now that everybody is there: who is on board or indoors, and what each of them was doing
  d.blds.forEach((s, i) => { const b = at.blds[i], r = b && dec(s.rally, at); if (r && num(r.x)) { b.rally = r; if (r.res?.gone) delete r.res; } });
  d.units.forEach((s, i) => {
    const u = at.units[i]; if (!u) return; const h = s.in && dec(s.in, at);
    if (h?.cargo) { u.boarded = h; h.cargo.push(u); u.x = h.x; u.z = h.z; } else if (h?.kind) { const p = nearestWalkable(h.x, h.z, 60, cellWalk); if (p) { u.x = p.x; u.z = p.z; } } // (he stood on the deck of a ship without room: ashore)
    const T = s.task && old ? { ...s.task, ...(num(s.task.res) && { res: { $: 'r', i: s.task.res } }), ...(num(s.task.b) && { b: { $: 'b', i: s.task.b } }) } : s.task; // (version 1 wrote plain numbers)
    const t = order(T, at); if (t && t.type !== 'idle') { g.setTask(u, t); if (t.type === 'farm') t.b.farmer = u; } // (only his own farm, taken when he got the order)
    if (s.bell) u.bellTask = order(s.bell, at); for (const k of FLAGS) if (s[k]) u[k] = s[k];
  });
  if (d.field && g.field) g.field.load(d.field);
  if (d.env) Object.assign(g.env, d.env); if (d.cycle !== undefined) g.cycle = d.cycle;
  g.heroRespawn = +d.heroRespawn || 0; g.eHeroT = +d.eHeroT || 0; g.eHeroSeen = !!d.eHeroSeen; if (d.castleHold) g.castleHold = d.castleHold;
  g.wavesDone = !!d.wavesDone;
  if (old) { // version 1 forgot that the last wave had come (the game could then never be won) and lost a fallen hero for good
    if (g.mode === 'survival' && d.ai?.wave >= 10) g.wavesDone = true;
    if (g.mode !== 'battle') { if (!g.hero.alive && g.heroRespawn <= 0) g.heroRespawn = 5; g.eHeroSeen = g.time > 5; }
  }
  if (Array.isArray(d.heroKind)) g.heroKind = d.heroKind.map(k => (k === 'wizard' || k === 'own' ? k : 'hero')); // the same hero comes back after falling (the Skyborn always have their Captain)
  if (d.god && g.god.on) g.god.T = [0, 1].map(i => ({ ...d.god.T?.[i] }));
  for (const t of [0, 1]) g.refreshLooks(t);
  if (d.ai && app.ai) { Object.assign(app.ai, dec(d.ai, at)); app.ai.resume(); }
  if (d.ms && g.ms) Object.assign(g.ms, dec(d.ms, at)); if (d.tut && app.tut?.load) app.tut.load(dec(d.tut, at));
  if (d.groups && app.groups) for (const k of Object.keys(d.groups)) if (Array.isArray(d.groups[k])) app.groups.g[k] = dec(d.groups[k], at).filter(u => u.alive);
  if (Array.isArray(d.strikes) && g.sky) g.strikes = d.strikes.filter(s => Array.isArray(s) && s.every(num)).map(([x, z, team, dmg, left]) => ({ x, z, team: team ? 1 : 0, dmg, at: g.time + left, src: g.units.find(u => u.alive && u.team === (team ? 1 : 0) && u.d.hero) || { d: UD.captain, alive: false } })); // (an Orbital Strike on its way down)
  g.recount(); if (d.fow && g.fow) g.fow.load(d.fow);
  if (d.cam && num(d.cam.x)) { app.rts.lookAt(d.cam.x, d.cam.z); app.rts.yaw = +d.cam.yaw || 0; app.rts.dist = app.rts.distT = +d.cam.dist || 30; }
}
