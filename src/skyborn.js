// The rules only the Skyborn play by (Skyfall mode; their numbers are in skydata.js): energy and ore that come by themselves, buildings that
// are called down from orbit instead of being built, and the Captain's special attacks. Runs without graphics, like game.js.
// What it looks like: dropfx.js. How the computer plays them: skyai.js.
import { BD } from './data.js';

/** Seconds from the moment a building breaks through the clouds until it stands. */
export const FALL_T = 3.8;
/** How near one of your own people or buildings must be to guide it down, and how far from the enemy's buildings it has to stay. */
const GUIDE = 24, KEEP_OFF = 20;
/** From this share of the waiting time on it is in the air. */
export const airFrom = b => 1 - Math.min(.9, FALL_T / b.d.time);
/** How high above its place it is right now (m), and how fast it goes: a long fall, then the engines catch it. */
export function dropAt(b) {
  const a = airFrom(b), k = Math.max(0, Math.min(1, (b.progress - a) / (1 - a))); if (b.built) return { h: 0, k: 1, on: true };
  const r = 1 - k; return { h: 95 * r * r * (.25 + .75 * r) , k, on: b.progress >= a };
}
/** Seconds until it lands. */
export function dropLeft(g, b) { const a = airFrom(b), T = b.d.time; return Math.max(0, a - b.progress) * T * (g.T[b.team].dropK || 1) + (1 - Math.max(a, b.progress)) * T; }
/** Why nothing can be called down here ('' = it can). The ground itself is checked by canPlace. */
export function dropWhy(g, team, type, cx, cz) {
  const d = BD[type], x = cx + d.size / 2, z = cz + d.size / 2, near = (o, r) => Math.abs(o.x - x) < r && Math.abs(o.z - z) < r && Math.hypot(o.x - x, o.z - z) < r;
  if (!g.blds.some(b => b.alive && b.team === team && b.built && near(b, GUIDE + b.size / 2)) && !g.units.some(u => u.alive && u.team === team && !u.boarded && near(u, GUIDE))) return 'Too far away: one of your people has to be near to guide it down.';
  if (g.blds.some(b => b.alive && b.team !== team && near(b, KEEP_OFF + b.size / 2))) return 'Too close to the enemy: they would shoot it out of the sky.';
  return '';
}
/** One step of a building on its way: first it is only a light on the ground (the enemy can put it out), then it falls. */
export function stepDrop(g, b, dt) {
  const T = g.T[b.team], a = airFrom(b), was = b.progress, k = was < a ? (g.cheatOn(b.team, 'build') ? 40 : 1) / (T.dropK || 1) : 1;
  b.progress = Math.min(was < a ? Math.max(a, 1e-6) : 1, was + dt * k / b.d.time); b.hp = Math.min(b.maxHp, b.hp + (b.progress - was) * .75 * b.maxHp);
  if (was < a && b.progress >= a) g.onDrop?.(b);
  if (b.progress >= 1) land(g, b);
}
function land(g, b) {
  b.built = true; g.setBuildVisual(b);
  g.unitsNear(b.x, b.z, b.size / 2 + 4, u => { // the heat of its engines, for every enemy who stands too close
    if (!u.alive || u.team === b.team || u.d.fly || u.d.ship) return; const dx = u.x - b.x, dz = u.z - b.z, l = Math.hypot(dx, dz) || 1; if (g.edgeDist(u, b) > 2.2) return;
    g.damage(u, 60, { d: { ranged: 1, pierce: 9 }, team: b.team, alive: false, x: b.x, z: b.z }); if (u.alive) g.step(u, dx / l * 1.6, dz / l * 1.6);
  });
  g.onBuilt?.(b); g.recount(); if (b.cargo?.length) g.ungarrison(b);
  if (b.team === 0) g.toast(`${b.d.name} has landed.`);
}
/** Every step of a game with Skyborn in it. */
export function stepSkyborn(g, dt) {
  for (const t of [0, 1]) {
    if (!g.civ[t].sky) continue; const T = g.T[t]; let f = 0, o = 0;
    for (const b of g.blds) if (b.alive && b.built && b.team === t) { f += b.d.power || 0; o += b.d.ore || 0; }
    const m = g.gatherMul(t); T.flow = f * (T.power || 1) * m; T.drip = o * m; T.f += T.flow * dt; T.g += T.drip * dt;
  }
  const S = g.strikes; if (S?.length) for (let i = S.length - 1; i >= 0; i--) if (g.time >= S[i].at) { const s = S.splice(i, 1)[0]; burn(g, s); }
}
/** The beam of the Orbital Strike comes down: everything in the circle, most in the middle, buildings too. */
export const STRIKE_R = 3.5;
export const STRIKE_WAIT = 1.3;
function burn(g, s) {
  const src = s.src.alive ? s.src : { d: s.src.d, team: s.team, alive: false, x: s.x, z: s.z };
  g.unitsNear(s.x, s.z, STRIKE_R + 1.5, u => { if (!u.alive || u.team === s.team || u.boarded) return; const d = Math.hypot(u.x - s.x, u.z - s.z) - (u.d.rad || .4); if (d < STRIKE_R) g.damage(u, s.dmg * (1 - Math.max(0, d) / STRIKE_R * .5), src); });
  for (const b of g.blds) if (b.alive && b.team !== s.team && g.edgeDist(s, b) < STRIKE_R * .7) g.damage(b, s.dmg * 1.6, src);
  g.addZone('fire', s.x, s.z, STRIKE_R * .7, 4, src, s.dmg * .04); g.onStrike?.(s, true);
}
/** The Captain's special attacks land (see ABIL and landAbility in game.js). */
export function captainDoes(g, u, k, t, dmg) {
  const T = g.time;
  if (k === 'rocket') g.shoot(u, t, dmg * 2.6, null, 'rocket');
  if (k === 'stasis') g.unitsNear(u.x, u.z, 7, o => { // time stands still for everybody close by
    if (!g.foeOf(u, o) || Math.hypot(o.x - u.x, o.z - u.z) - (o.d.rad || .4) > 5.5) return; g.damage(o, dmg * .8, u); if (o.alive && !(o.safeT > T)) { o.stunT = o.frozenT = T + 3.5; o.path = null; }
  });
  if (k === 'strike') { const s = { x: t.x, z: t.z, at: T + STRIKE_WAIT, src: u, team: u.team, dmg: dmg * 4 }; (g.strikes || (g.strikes = [])).push(s); g.onStrike?.(s, false); }
}
/** The match begins: their Command Ship is on its way down with the first robot and the Captain aboard; it stands about six seconds later. */
export function arrive(g, team, cx, cz) {
  const b = g.placeBuilding(team, 'hall', cx, cz, false); b.progress = Math.max(1e-6, airFrom(b) - 2 / b.d.time); b.hp = b.maxHp;
  for (const type of ['peasant', g.heroType(team)]) { const u = g.spawnUnit(team, type, b.x + b.size / 2 + 1.5, b.z + b.size / 2 + 1); u.boarded = b; b.cargo.push(u); if (u.d.hero && team === 0) g.hero = u; }
  g.recount(); return b;
}
