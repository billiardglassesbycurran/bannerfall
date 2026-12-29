// The five power heroes: every people has one that nobody else can call (`champ` in CIVS). Their numbers, their special attacks (mixed into ABIL in
// game.js) and the rules of those attacks. Runs without graphics. What they wear: champlooks.js; the light, the lanterns and the flying axe: champfx.js.
//   franks  Dawnwarden   white and gold, a mace like the sun   shield charge, healing light, a pillar of sun
//   romans  Hammerlord   a walking fortress                     leaps on you, shields the army, splits the ground
//   chinese Emberdancer  two burning blades, a lantern hat      dances through a row of enemies, lanterns, flying blades
//   norse   Thunderaxe   a giant with a rune axe                the axe that comes back, thunder, a storm in the blood
//   mongols Galerider    an archer on a white horse             a rain of arrows, an arrow of wind, a tailwind for the army
// In ABIL: reach = how far an attack can be aimed (m); free = in hero view it also goes straight ahead with nobody in reach; low = never at flyers;
// late = seconds from the moment it is let loose to the blow itself (a leap). u.marks = the spots an attack went through, for the picture and the guest.
import { UD, CIVS } from './data.js';
import { animals, hurtAnimal, heightAt, WL, blocked, N } from './world.js'; import { pieceAt } from './path.js';
import { stagger } from './duel.js';
import { dist } from './util.js';

const HERO = { cls: 'hero', cost: null, time: 0, rad: .5, acq: 10, hero: 1, champ: 1 };
Object.assign(UD, {
  dawnwarden: { ...HERO, name: 'Dawnwarden', plural: 'Dawnwardens', abil: 'dawnwarden', hp: 650, spd: 4.4, dmg: 27, rng: 1.6, cd: .9, arm: 4, melee: 1, scale: 1.15, motto: 'charge, heal, holy fire', desc: 'The hero of the Valeguard, a knight of the morning sun: charges behind a shield, heals the army with light and calls down a pillar of fire from the sky' },
  hammerlord: { ...HERO, name: 'Hammerlord', plural: 'Hammerlords', abil: 'hammerlord', hp: 660, spd: 4.0, dmg: 29, rng: 1.7, cd: 1.15, arm: 4.5, rad: .55, melee: 1, scale: 1.2, motto: 'leap, guard, split the earth', desc: 'The hero of Ironcrest, a fortress on two legs: leaps into the enemy, makes the whole army hard to hurt and splits the ground with one blow' },
  emberdancer: { ...HERO, name: 'Emberdancer', plural: 'Emberdancers', abil: 'emberdancer', hp: 560, spd: 5.0, dmg: 23, rng: 1.5, cd: .62, arm: 3, melee: 1, scale: 1.1, motto: 'quick blades and fire', desc: 'The hero of the Sunlantern, quick as a flame: dances through a row of enemies, lets burning lanterns fall and throws a fan of glowing blades' },
  thunderaxe: { ...HERO, name: 'Thunderaxe', plural: 'Thunderaxes', abil: 'thunderaxe', hp: 610, spd: 4.6, dmg: 28, rng: 1.7, cd: 1.02, arm: 2.5, rad: .55, melee: 1, scale: 1.22, motto: 'flying axe and thunder', desc: 'The hero of the Grimfjord, a giant with a storm in the blood: throws an axe that comes back, claps thunder out of the sky and strikes twice as fast in a rage' },
  galerider: { ...HERO, name: 'Galerider', plural: 'Galeriders', abil: 'galerider', hp: 560, spd: 6.2, dmg: 23, rng: 10, cd: 1.05, arm: 2.5, rad: .7, acq: 12, ranged: 1, horse: 1, scale: 1.1, motto: 'bow, wind, white horse', desc: 'The hero of the Swiftmane, an archer on a white horse: a rain of arrows, an arrow of wind that goes through everybody, and a tailwind that carries the army' },
});
Object.entries({ franks: 'dawnwarden', romans: 'hammerlord', chinese: 'emberdancer', norse: 'thunderaxe', mongols: 'galerider' }).forEach(([c, h]) => { CIVS[c].champ = h; });
export const CHAMPS = ['dawnwarden', 'hammerlord', 'emberdancer', 'thunderaxe', 'galerider'];

const A = (who, name, key, cd, wind, desc, more) => ({ who, name, key, cd, wind, desc, ...more });
export const CHAMP_ABIL = {
  charge: A('dawnwarden', 'Shield Charge', 'R', 14, .15, 'A rush of up to 11 m behind the shield: whoever stands in the way is hurt and thrown aside, the last one is stunned', { reach: 11, free: 1, low: 1 }),
  dawn: A('dawnwarden', 'Dawnlight', 'T', 24, .5, 'Light heals your people within 9 m by a quarter of their strength and gives them heart; enemies within 6 m are dazzled'),
  sunfall: A('dawnwarden', 'Sunfall', 'Y', 18, .5, 'A pillar of burning light comes down on an enemy up to 16 m away and hits everybody within 3 m', { reach: 16 }),
  hammerfall: A('hammerlord', 'Hammerfall', 'R', 16, .12, 'A leap of up to 13 m: the hammer comes down, hurts everyone within 3 m and stuns them', { reach: 13, free: 1, low: 1, late: .62 }),
  rampart: A('hammerlord', 'Iron Rampart', 'T', 28, .4, 'For 8 seconds your people within 9 m take only half of every blow (heroes two thirds)'),
  fault: A('hammerlord', 'Faultline', 'Y', 17, .55, 'The ground splits open in a line of 12 m: everyone on it is hurt and staggers, and the crack keeps burning', { reach: 12, free: 1, low: 1 }),
  ember: A('emberdancer', 'Ember Step', 'R', 12, .1, 'A dance of blades through up to five enemies, one after the other: nothing can hit the Emberdancer on the way', { reach: 9, low: 1 }),
  lanterns: A('emberdancer', 'Lantern Rain', 'T', 20, .5, 'Burning lanterns fall on an enemy up to 16 m away and set the ground on fire', { reach: 16, low: 1 }),
  fan: A('emberdancer', 'Fan of Blades', 'Y', 11, .25, 'Glowing blades fly at up to seven enemies ahead, up to 11 m away', { reach: 11 }),
  axethrow: A('thunderaxe', 'Thunder Throw', 'R', 11, .28, 'The axe flies 15 m, comes back to the hand and hits everybody on its way, there and back', { reach: 15, free: 1, low: 1 }),
  clap: A('thunderaxe', 'Thunderclap', 'T', 20, .5, 'Lightning strikes all round: enemies within 5 m are hurt and stunned for 2 seconds'),
  rage: A('thunderaxe', 'Storm Rage', 'Y', 28, .35, 'For 8 seconds the Thunderaxe strikes almost twice as fast, and every blow heals'),
  volley: A('galerider', 'Arrow Storm', 'R', 17, .45, 'A rain of arrows for almost 3 seconds round an enemy up to 20 m away', { reach: 20 }),
  gale: A('galerider', 'Gale Arrow', 'T', 13, .4, 'An arrow of wind goes 20 m straight through everybody and throws them back', { reach: 20, free: 1, low: 1 }),
  tailwind: A('galerider', 'Tailwind', 'Y', 26, .3, 'For 8 seconds your people within 12 m are faster and hit harder; enemies close by are blown away'),
};
/** Seconds: how long a rampart, a rage and a tailwind last. */
export const LASTS = 8;
/** What the axe does: metres, metres a second. */
export const AXE = { far: 15, v: 24 };
const RUSH = { charge: 18, ember: 26 }; // metres a second

const near = (o, x, z, r) => Math.hypot(o.x - x, o.z - z) - (o.d?.rad ?? o.r ?? .4) <= r;
const can = (g, u, o) => g.foeOf(u, o) && !g.walled(u, o), free = (g, o) => o.alive && !(o.safeT > g.time);
const hold = (g, o, secs) => { if (free(g, o) && !o.d.god) { o.stunT = Math.max(o.stunT || 0, g.time + secs * (o.d.hero ? .7 : 1)); o.path = null; } };
const round = (g, u, x, z, r, f) => g.unitsNear(x, z, r + 1.5, o => { if (g.foeOf(u, o) && near(o, x, z, r)) f(o, Math.hypot(o.x - x, o.z - z)); });
const beasts = (g, u, x, z, r, dmg) => { for (const a of animals) if (a.alive && a.hp > 0 && near(a, x, z, r) && hurtAnimal(a, dmg, u, g.time)) g.onHunt?.(a); };
const friends = (g, u, r, f) => g.unitsNear(u.x, u.z, r + 1, o => { if (o.alive && o.team === u.team && !o.boarded && !o.d.ship && Math.hypot(o.x - u.x, o.z - u.z) <= r) f(o); });
/** The way to somebody (or straight ahead), no longer than `far`: [x, z, dx, dz, length]. */
const line = (u, t, far, past = 0) => { let dx = t ? t.x - u.x : Math.sin(u.yaw), dz = t ? t.z - u.z : Math.cos(u.yaw); const l = Math.hypot(dx, dz) || 1, n = t ? Math.min(far, l + past) : far; dx /= l; dz /= l; return [u.x + dx * n, u.z + dz * n, dx, dz, n]; };
/** Everybody on a strip from a to b, `w` metres to each side, the nearest first: f(who). */
function strip(g, u, ax, az, bx, bz, w, f) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, on = o => { const k = ((o.x - ax) * dx + (o.z - az) * dz) / l; return k > -.6 && k < l + .5 && Math.abs((o.x - ax) * dz - (o.z - az) * dx) / l < w + (o.d?.rad ?? o.r ?? .4) ? k : null; }, hit = [];
  g.unitsNear((ax + bx) / 2, (az + bz) / 2, l / 2 + w + 1, o => { if (g.foeOf(u, o)) { const k = on(o); if (k !== null) hit.push([k, o]); } }); hit.sort((p, q) => p[0] - q[0]).forEach(h => f(h[1]));
  return on;
}
/** How far a straight way is open for him (walls, water, cliffs); over = what he goes through or over: 2 trees, 3 and 6 rocks and bushes. */
const open = (g, u, x, z, over = []) => {
  const wk = g.walkFor(u), l = Math.hypot(x - u.x, z - u.z), n = Math.ceil(l / .4) || 1, home = pieceAt(wk, u.x, u.z); let k = 0;
  for (let i = 1; i <= n; i++) { const px = u.x + (x - u.x) * i / n, pz = u.z + (z - u.z) * i / n; if (wk(px | 0, pz | 0)) { if (!over.length || pieceAt(wk, px, pz) === home) k = i / n; } else if (!over.includes(blocked[(pz | 0) * N + (px | 0)])) break; }
  return [u.x + (x - u.x) * k, u.z + (z - u.z) * k];
};

/** A champion's special attack lands (see landAbility in game.js). t = the enemy it is aimed at, or null: straight ahead. */
export function championDoes(g, u, k, t, dmg) {
  const T = g.time; u.marks = null;
  switch (k) {
    case 'charge': { const [x, z] = line(u, t, 11, 1), p = open(g, u, x, z, [2]); u.marks = [p]; rush(g, u, k, dmg, RUSH.charge); break; }
    case 'hammerfall': { const [x, z] = line(u, t, 13, -.9), p = open(g, u, x, z, [2, 3, 6]); u.marks = [p]; rush(g, u, k, dmg, Math.max(3, Math.hypot(p[0] - u.x, p[1] - u.z) / CHAMP_ABIL.hammerfall.late)); break; }
    case 'ember': { // from one to the next, always the nearest one not yet touched; the dance ends behind the last
      const hit = [t.alive ? t : null].filter(Boolean); if (!hit.length) round(g, u, u.x, u.z, 9, o => { if (!hit.length) hit.push(o); }); if (!hit.length) return;
      while (hit.length < 5) { const c = hit[hit.length - 1]; let n = null, nd = 6; round(g, u, c.x, c.z, 6, (o, d) => { if (!hit.includes(o) && d < nd && !g.walled(c, o)) { nd = d; n = o; } }); if (!n) break; hit.push(n); }
      const l = hit[hit.length - 1], a = hit.length > 1 ? hit[hit.length - 2] : u, d = Math.hypot(l.x - a.x, l.z - a.z) || 1, end = open(g, l, l.x + (l.x - a.x) / d * 1.5, l.z + (l.z - a.z) / d * 1.5);
      u.marks = [...hit.map(o => [o.x, o.z]), end]; rush(g, u, k, dmg, RUSH.ember, hit); break;
    }
    case 'dawn':
      friends(g, u, 9, o => { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * (o === u ? .12 : .25)); if (o.morale !== undefined) { o.morale = Math.min(100, o.morale + 45); o.routed = 0; } });
      round(g, u, u.x, u.z, 6, o => { g.damage(o, dmg * .9, u); hold(g, o, 1.1); }); break;
    case 'sunfall': {
      if (!t.alive) round(g, u, t.x, t.z, 5, o => { if (!t.alive) t = o; }); const { x, z } = t; u.marks = [[x, z]];
      g.unitsNear(x, z, 4.5, o => { if (o.alive && o.team !== u.team && !o.boarded && near(o, x, z, 3)) g.damage(o, dmg * (o === t ? 3 : 2.1), u); }); beasts(g, u, x, z, 3, dmg * 2);
      for (const b of g.blds) if (b.alive && b.team !== u.team && g.edgeDist({ x, z }, b) < 2) g.damage(b, dmg * 2, u); g.addZone('fire', x, z, 2.2, 3, u, dmg * .15); break;
    }
    case 'rampart': break; // (championShows)
    case 'fault': {
      const [x, z, dx, dz] = line(u, t, 12, 99), hurt = o => { g.damage(o, dmg * 2.2, u); if (free(g, o)) stagger(g, o, u, .8, .4); }; strip(g, u, u.x, u.z, x, z, 1.1, hurt); u.marks = [[u.x + dx, u.z + dz], [x, z]];
      for (const l of [3, 6.2, 9.4]) if (heightAt(u.x + dx * l, u.z + dz * l) > WL + .05) g.addZone('fire', u.x + dx * l, u.z + dz * l, 1.7, 5, u, dmg * .13);
      for (const b of g.blds) if (b.alive && b.team !== u.team && [2, 5, 8, 11].some(l => g.edgeDist({ x: u.x + dx * l, z: u.z + dz * l }, b) < .8)) g.damage(b, dmg * 2, u); break;
    }
    case 'lanterns': u.marks = [[t.x, t.z]]; (g.rain || (g.rain = [])).push({ at: T + .7, x: t.x, z: t.z, src: u, team: u.team, dmg }); break;
    case 'fan': {
      const L = []; g.unitsNear(u.x, u.z, 12, o => { if (o.alive && o.team !== u.team && !o.boarded && !o.d.ship) { const dx = o.x - u.x, dz = o.z - u.z, d = Math.hypot(dx, dz) || 1; if (o === t || (d < 11.5 && (dx * Math.sin(u.yaw) + dz * Math.cos(u.yaw)) / d > .62)) L.push([o === t ? -1 : d, o]); } });
      L.sort((a, b) => a[0] - b[0]).slice(0, 7).forEach(([, o]) => g.shoot(u, o, dmg * 1.8, null, 'blade')); break;
    }
    case 'axethrow': { const [x, z] = line(u, t, AXE.far, 99), to = [x, z]; u.marks = [[u.x, u.z], to]; (g.axes || (g.axes = [])).push({ src: u, team: u.team, dmg, x: u.x, z: u.z, tx: to[0], tz: to[1], hit: new Set(), back: false }); break; }
    case 'clap': round(g, u, u.x, u.z, 5, o => { g.damage(o, dmg * 1.7, u); hold(g, o, 2); }); beasts(g, u, u.x, u.z, 5, dmg * 1.7); { const m = []; round(g, u, u.x, u.z, 5, o => { if (m.length < 6) m.push([o.x, o.z]); }); for (let i = 0; m.length < 5; i++) m.push([u.x + Math.sin(i * 2.4) * 3.4, u.z + Math.cos(i * 2.4) * 3.4]); u.marks = m; } break;
    case 'rage': u.hp = Math.min(u.maxHp, u.hp + u.maxHp * .05); break;
    case 'volley': u.marks = [[t.x, t.z]]; g.addZone('arrows', t.x, t.z, 4, 2.9, u, dmg * .75); break;
    case 'gale': { const [x, z, dx, dz] = line(u, t, 20, 99); u.marks = [[u.x + dx, u.z + dz], [x, z]]; strip(g, u, u.x, u.z, x, z, .9, o => { g.damage(o, dmg * 2.6, u); if (free(g, o)) stagger(g, o, u, .5, 1.3); }); break; }
    case 'tailwind': round(g, u, u.x, u.z, 5, o => { g.damage(o, dmg * .6, u); if (free(g, o)) stagger(g, o, u, .7, 2.6); }); break;
  }
  championShows(g, u, k);
}
/** The part of it that lasts a while; the guest of an online game does this too, so that he sees who is shielded, angry or fast. */
export function championShows(g, u, k) {
  const till = g.time + LASTS;
  if (k === 'rampart') friends(g, u, 9, o => { o.wardT = till; }); else if (k === 'hammerfall') u.arcT = g.time; else if (k === 'rage') u.rageT = till; else if (k === 'tailwind') friends(g, u, 12, o => { o.hasteT = till; o.cryT = till; });
}

/** He is off: along u.marks at v metres a second. hits = whom he is going for (the Emberdancer's list); real = false: only the way (a guest's own hero). */
export function rush(g, u, k, dmg, v, hits = null, real = true) {
  u.dash = { k, v, dmg, hits, i: 0, pts: u.marks.map(p => [...p]), met: new Set(), x0: u.x, z0: u.z, t: 0, T: Math.max(.05, u.marks.reduce(([s, x, z], p) => [s + Math.hypot(p[0] - x, p[1] - z), ...p], [0, u.x, u.z])[0] / v), real }; u.path = null; u.blow = null; u.safeT = g.time + u.dash.T + .1; u.specAt = g.time + (k === 'hammerfall' ? CHAMP_ABIL.hammerfall.late : k === 'charge' ? u.dash.T : 0); u.dashT = g.time + u.dash.T + .4;
}
/** The rush for a guest's own hero: the host has said where it goes. */
export const rushSeen = (g, u, k) => { if (u.marks?.length) rush(g, u, k, 0, k === 'hammerfall' ? Math.max(3, Math.hypot(u.marks[0][0] - u.x, u.marks[0][1] - u.z) / CHAMP_ABIL.hammerfall.late) : RUSH[k], null, false); };
export const RUSHES = ['charge', 'hammerfall', 'ember'];
/** One step of a rush. */
export function stepRush(g, u, dt) {
  const D = u.dash; if (!dt) return; if (!u.alive || u.stunT > g.time) { u.dash = null; u.yOver = null; return; }
  let left = D.v * dt; D.t += dt; u.cd = Math.max(u.cd, .2);
  while (left > 1e-4 && D.i < D.pts.length) {
    const [x, z] = D.pts[D.i], dx = x - u.x, dz = z - u.z, l = Math.hypot(dx, dz), s = Math.min(l, left); if (l > .02) { u.yaw = Math.atan2(dx, dz); u.x += dx / l * s; u.z += dz / l * s; } left -= s;
    if (l - s < .05) { const o = D.hits?.[D.i]; if (o && D.real && o.alive && near(o, u.x, u.z, 2.2)) { g.damage(o, D.dmg * 1.9, u); if (free(g, o)) stagger(g, o, u, .5, .3); g.onRush?.(u, o); } D.i++; }
  }
  u.speedNow = D.v; u.gs = D.v; u.vx = u.vz = 0;
  if (D.k === 'charge' && D.real) round(g, u, u.x + Math.sin(u.yaw) * .5, u.z + Math.cos(u.yaw) * .5, 1.15, o => { if (D.met.has(o) || g.walled(u, o)) return; D.met.add(o); D.last = o; g.damage(o, D.dmg * 1.5, u); g.onRush?.(u, o); const s = (o.x - u.x) * Math.cos(u.yaw) - (o.z - u.z) * Math.sin(u.yaw) > 0 ? 1 : -1; if (free(g, o) && !o.d.horse) { g.step(o, Math.cos(u.yaw) * s * 1.3, -Math.sin(u.yaw) * s * 1.3); stagger(g, o, u, .8); } });
  if (D.i < D.pts.length && D.t < D.T + .3) return;
  u.dash = null; u.speedNow = 0; u.swingT = 0; if (!D.real) return;
  if (!g.walkFor(u)(u.x | 0, u.z | 0)) { u.x = D.x0; u.z = D.z0; } // (never left standing in a pond or a wall)
  if (D.k === 'charge' && D.last?.alive) { g.damage(D.last, D.dmg * .9, u); hold(g, D.last, 1.4); }
  if (D.k === 'hammerfall') {
    const x = u.x + Math.sin(u.yaw) * .9, z = u.z + Math.cos(u.yaw) * .9; let m = null, md = 9; round(g, u, x, z, 3, (o, d) => { if (d < md) { md = d; m = o; } });
    round(g, u, x, z, 3, o => { g.damage(o, D.dmg * (o === m ? 2.8 : 1.5), u); hold(g, o, 1.2); }); beasts(g, u, x, z, 3, D.dmg * 1.6);
    for (const b of g.blds) if (b.alive && b.team !== u.team && g.edgeDist({ x, z }, b) < 1.4) { g.damage(b, D.dmg * 2, u); break; } u.slamAt = { x, z }; g.onRush?.(u, null);
  }
}
/** Every step: the axes in the air and the lanterns on their way down. */
export function stepChampions(g, dt) {
  const L = g.axes; if (L) for (let i = L.length - 1; i >= 0; i--) {
    const a = L[i], s = a.src, ax = a.x, az = a.z, tx = a.back ? s.x : a.tx, tz = a.back ? s.z : a.tz, l = Math.hypot(tx - ax, tz - az), st = Math.min(l, AXE.v * dt); if (l > .01) { a.x += (tx - ax) / l * st; a.z += (tz - az) / l * st; }
    if (st > 0) strip(g, { team: a.team, x: ax, z: az }, ax, az, a.x, a.z, .9, o => { if (a.hit.has(o)) return; a.hit.add(o); g.damage(o, a.dmg * (a.back ? 1.1 : 1.8), s); });
    if (l - st < .1) { if (a.back || !s.alive) L.splice(i, 1); else { a.back = true; a.hit.clear(); } }
  }
  const R = g.rain; if (R) for (let i = R.length - 1; i >= 0; i--) if (g.time >= R[i].at) {
    const { x, z, src, team, dmg } = R.splice(i, 1)[0], s = src.alive ? src : { d: src.d, team, alive: false, x, z }; g.unitsNear(x, z, 5.5, o => { if (o.alive && o.team !== team && !o.boarded && !o.d.ship && !o.d.fly && near(o, x, z, 3.8)) g.damage(o, dmg * 1.6, s); });
    for (const b of g.blds) if (b.alive && b.team !== team && g.edgeDist({ x, z }, b) < 2.5) { g.damage(b, dmg * 2.4, s); } if (heightAt(x, z) > WL + .05) g.addZone('fire', x, z, 3.6, 6, s, dmg * .3);
  }
}
/** The computer's champion picks an attack: use(k) starts one if it can. close = enemies within 3 m, near = metres to the nearest, busy = in a fight. */
export function champTactics(g, h, use, close, nearest, busy) {
  let own = 0, hurt = 0; g.unitsNear(h.x, h.z, 9, o => { if (o.alive && o.team === h.team && o.d.acq && dist(o, h) < 9) { own++; if (o.hp < o.maxHp * .65) hurt++; } });
  if (!busy) return; const weak = h.hp < h.maxHp * .55;
  switch (h.d.abil) {
    case 'dawnwarden': if (weak || hurt >= 3 || close >= 3) use('dawn'); if (nearest < 15) use('sunfall'); if (nearest > 3 && nearest < 10) use('charge'); break;
    case 'hammerlord': if (nearest < 5 && (own >= 4 || weak)) use('rampart'); if (nearest > 3 && nearest < 12) use('hammerfall'); if (nearest < 8) use('fault'); break;
    case 'emberdancer': if (nearest < 14) use('lanterns'); if (nearest < 9) use('fan'); if (nearest < 8) use('ember'); break;
    case 'thunderaxe': if (close >= 2) use('clap'); if (nearest < 3 && (weak || close >= 1)) use('rage'); if (nearest < 13) use('axethrow'); break;
    case 'galerider': if (close >= 2 || (own >= 5 && nearest < 12)) use('tailwind'); if (nearest < 18) { use('volley'); use('gale'); } break;
  }
}
