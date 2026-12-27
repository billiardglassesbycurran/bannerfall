// Fighting by hand (hero view): the blows, dodges, blocks and parries of the unit you play as.
// The rules live here, apart from the controls (pov.js) and the picture (live.js), so that the host of an online game
// runs them for both players: the guest's own copy only starts the move and shows what it will probably hit.
import { animals, hurtAnimal } from './world.js';
import { angDiff, dist } from './util.js';

// wind = seconds from the tap to the moment the blow lands; pace = the whole move, in the weapon's own swing times (d.cd);
// dmg = times the unit's damage for the one aimed at, sweep = for the others it catches, arc = how far to each side it reaches (radians),
// reach = metres added to the weapon's own range, push = metres thrown back, daze = seconds staggered
export const MOVES = {
  cut:  { wind: .19, pace: .75, dmg: 1.25, sweep: 1, arc: 1.15, reach: .8 },
  last: { wind: .32, pace: 1.2, dmg: 2.1, sweep: 1.4, arc: 1.35, reach: .9, push: .9, daze: .5 },   // the blow that ends a combo
  leap: { wind: .42, pace: 1.5, dmg: 2.3, sweep: 1.5, arc: 1.5, reach: 1.1, push: .8, daze: .6 },   // running at an enemy
  kick: { wind: .2, pace: .8, dmg: .4, sweep: 0, arc: .9, reach: .5, push: 1.8, daze: 1.1 },        // out of the block: shoves him off
  shot: { wind: .1, pace: .75, dmg: 1.2 },
  heal: { wind: .25, pace: 1.2 },
};
const CHAIN = 1.25;        // a blow within this many seconds of the last one goes on with the combo
export const DODGE = { time: .3, speed: 9, safe: .34, wait: 1.1 }; // a quick step aside: seconds, metres a second, seconds out of harm's way, seconds until the next
export const PARRY = .26;  // a block raised this shortly before the blow turns it completely and opens the attacker up

/** How many blows a unit's combo has (the last one is the heavy one). */
export const comboOf = u => (u.d.hero ? 5 : 3);
/** The move a tap on Strike means right now (null = he can't). */
export function moveFor(u, kind) {
  if (u.d.heal) return 'heal'; if (!(u.d.dmg > 0)) return null; if (u.d.ranged || u.d.ship) return 'shot';
  return (kind === 'leap' || kind === 'kick') && !u.d.horse ? kind : 'cut';
}
const canAct = (g, u) => !!u?.alive && u.possessed && !u.cast && !(u.stunT > g.time);

/** Begin a blow. mark = the enemy, animal or building aimed at (or null). Returns the move's name, or false. */
export function strike(g, u, kind, mark, aim) {
  if (!canAct(g, u) || u.blow || u.cd > 0 || u.dodgeT > g.time) return false; let m = moveFor(u, kind); if (!m) return false;
  const T = g.time; if (m === 'cut') { u.combo = T - (u.blowT ?? -9) < CHAIN && u.combo >= 0 ? (u.combo + 1) % comboOf(u) : 0; if (u.combo === comboOf(u) - 1) m = 'last'; } else if (m !== 'shot') u.combo = -1; else u.combo = ((u.combo ?? -1) + 1) % 3;
  const M = MOVES[m], wind = m === 'shot' && (u.d.magic || u.d.pulse) ? .28 : M.wind; if (typeof mark !== 'object' || !mark?.alive) mark = null;
  u.blow = { m, t: mark, at: T + wind, aim: m === 'shot' && aim ? aim : null }; u.blowW = wind; u.blowN = (u.blowN | 0) + 1; u.lastMove = m; u.swingT = -wind; u.cd = Math.max(wind + .12, u.d.cd * M.pace); u.blocking = false;
  u.spec = m === 'leap' || m === 'kick' ? m : null; u.specAt = T + wind; g.onBlow?.(u, m, wind); return m;
}
/** Everything the blow catches where it lands: [who, damage factor], the one aimed at first. */
function caught(g, u, b) {
  const M = MOVES[b.m], reach = (u.d.rng || 1.35) + M.reach, out = [], rad = o => o.d?.rad ?? o.r ?? .5;
  const near = (o, arc) => { const dx = o.x - u.x, dz = o.z - u.z; return Math.hypot(dx, dz) - rad(o) <= reach && Math.abs(angDiff(u.yaw, Math.atan2(dx, dz))) < arc && !g.walled(u, o); };
  const t = b.t, live = t?.alive && (!t.animal || t.hp > 0); if (live && t.kind !== 'bld' && t.team !== u.team && near(t, 1.7)) out.push([t, M.dmg]);
  const most = u.d.hero ? (b.m === 'cut' ? 3 : 6) : b.m === 'last' ? 2 : 1; // the Commander's sword sweeps through several
  if (M.sweep || !out.length) g.unitsNear(u.x, u.z, reach + 1.5, e => { if (out.length < most && e.alive && e !== t && e.team !== u.team && !e.boarded && !e.d.fly && near(e, M.arc)) out.push([e, out.length ? M.sweep || .4 : M.dmg]); });
  if (out.length < most && M.sweep) for (const a of animals) if (out.length < most && a !== t && a.alive && a.hp > 0 && near(a, M.arc)) out.push([a, out.length ? M.sweep : M.dmg]);
  if (!out.length) { const B = t?.kind === 'bld' && live && t.team !== u.team ? t : g.blds.find(o => o.alive && o.team !== u.team && g.edgeDist(u, o) < reach && Math.abs(angDiff(u.yaw, Math.atan2(o.x - u.x, o.z - u.z))) < 1.3); if (B && g.edgeDist(u, B) < reach) out.push([B, 1]); }
  return out;
}
/** Called every step while a blow is under way: it lands when its time comes, unless he is stunned first. */
export function stepBlow(g, u) {
  const b = u.blow, T = g.time; if (!u.alive || !u.possessed || u.stunT > T) { u.blow = null; return; } if (T < b.at) return;
  u.blow = null; u.blowT = T; u.swingT = 0; const M = MOVES[b.m], real = !g.puppet, dmg = u.d.dmg * (1 + .1 * (u.vet || 0));
  if (b.m === 'heal') { let n = 0; g.unitsNear(u.x, u.z, 5.5, o => { if (n < 5 && o.alive && o.team === u.team && o !== u && o.hp < o.maxHp && !o.d.ship && dist(o, u) < 5.5) { n++; if (real) o.hp = Math.min(o.maxHp, o.hp + u.d.heal * 2.5); } }); if (n) g.onHeal?.(u); g.onLand?.(u, [], b.m); return; }
  if (b.m === 'shot') {
    if (b.aim) { if (real) g.shoot(u, { spot: 1, ...b.aim }, u.d.dmg * M.dmg); g.onLand?.(u, [], b.m); return; } // aimed by hand
    const t = b.t, live = t?.alive && (!t.animal || t.hp > 0), far = live ? (t.kind === 'bld' ? g.edgeDist(u, t) : dist(u, t) - (t.d?.rad ?? t.r ?? .5)) : 99;
    if (real && far <= u.d.rng + 5) { g.shoot(u, t, u.d.dmg * M.dmg); if (t.animal) { const s = g.shots[g.shots.length - 1]; if (s) s.hunt = t; } } g.onLand?.(u, [], b.m); return;
  }
  const rip = u.ripT > T ? 2 : 1, hits = caught(g, u, b); u.ripT = 0; // after a parry the next blow strikes home
  if (real) hits.forEach(([t, k], i) => {
    if (t.animal) { if (hurtAnimal(t, dmg * k, u, T)) g.onHunt?.(t); return; }
    g.damage(t, u.d.dmg * k * (i ? 1 : rip), u); if (t.kind === 'unit' && t.alive && M.daze && (i === 0 || b.m !== 'kick')) stagger(g, t, u, M.daze, M.push);
  });
  g.onLand?.(u, hits.map(h => h[0]), b.m);
}
/** Knock someone back and leave him reeling for a moment. Not siege engines, monsters or ships; riders keep their seat; nobody twice in a row. */
export function stagger(g, t, from, secs, push = 0) {
  const T = g.time; if (t.d.cls === 'siege' || t.d.ship || t.d.god || T < (t.dazeT || 0)) return; t.dazeT = T + 2.4;
  const dx = t.x - from.x, dz = t.z - from.z, l = Math.hypot(dx, dz) || 1, k = t.d.horse ? .3 : 1; if (push) g.step(t, dx / l * push * k, dz / l * push * k);
  if (!t.possessed) { t.stunT = Math.max(t.stunT || 0, T + secs * (t.d.hero ? .5 : 1) * (t.d.horse ? .5 : 1)); t.path = null; } t.flinchAt = T; t.flinchN = Math.random() * 8 | 0;
}
/** A quick step aside (x, z = the way to go). It breaks off his own blow, and nothing can hit him while it lasts. */
export function dodge(g, u, x, z) {
  const T = g.time, l = Math.hypot(x, z); if (!canAct(g, u) || u.d.horse || u.onShip || !(l > .01) || T < (u.dodgeT || -9) - DODGE.time + DODGE.wait) return false;
  u.blow = null; u.spec = null; u.dodgeT = T + DODGE.time; u.safeT = T + DODGE.safe; u.dashX = x / l; u.dashZ = z / l; u.cd = Math.min(Math.max(u.cd, .12), DODGE.time); if (u.swingT < 0) u.swingT = 9; g.onDodge?.(u); return true;
}
/** What gets through to the unit you play as: 1 = all of it, .3 = caught on the guard, 0 = nothing (dodged, or parried in the nick of time). */
export function guard(g, t, src) {
  const T = g.time; if ((src.kind === 'unit' || src.animal) && t.safeT > T) { g.onEvade?.(t); return 0; }
  if (!t.blocking || Math.abs(angDiff(t.yaw, Math.atan2(src.x - t.x, src.z - t.z))) > 1.25) return 1;
  if (src.kind === 'unit' && !src.d.ranged && T - (t.blockAt ?? -9) < PARRY) { stagger(g, src, t, 1.1, .5); t.ripT = T + 1.5; t.cd = Math.min(t.cd, .05); g.onParry?.(t, src); return 0; }
  g.onBlock?.(t, src); return .3;
}
/** Raise or lower the guard. A fresh block only counts as a parry if the guard was down for a moment before (no fluttering the button). */
export function setBlock(g, u, on) {
  on = !!on && !u.d.ranged && !u.d.beast && u.d.dmg > 0 && u.alive && !u.blow; if (on && !u.blocking && g.time - (u.blockOff ?? -9) > .4) u.blockAt = g.time; if (!on && u.blocking) u.blockOff = g.time; u.blocking = on;
}
