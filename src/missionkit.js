// What the missions of the campaign are made of (campaign.js, skymissions.js): places, bands of enemies, drop pods, the chosen strength.
import { BD } from './data.js';
import { SIZE, cellWalk } from './world.js';
import { findPath, reachable } from './path.js';

/** A point given round the old 128-wide map's middle (64, 64) → the same spot round the middle of today's bigger map. */
export const C = (x, z) => [SIZE / 2 + x - 64, SIZE / 2 + z - 64];

export const hall = (g, t) => g.blds.find(b => b.alive && b.team === t && b.type === 'hall');
/** How many of these have fallen, of how many. */
export const gone = L => [L.filter(e => !e.alive).length, L.length];
export const has = (g, t, type) => g.blds.some(b => b.alive && b.team === t && b.type === type && b.built);
/** Remove a team's starting town (used by missions that set up their own enemy). */
export function clearTeam(g, t) {
  for (let i = g.units.length - 1; i >= 0; i--) { const u = g.units[i]; if (u.team !== t) continue; u.batch.release(u.slot); u.alive = false; g.units.splice(i, 1); }
  for (let i = g.blds.length - 1; i >= 0; i--) { const b = g.blds[i]; if (b.team !== t) continue; g.unplace(b); g.blds.splice(i, 1); }
  g.T[t].hallLost = false; g.recount();
}
/** First free spot for a building near (x, z). */
export function spotNear(g, type, x, z) {
  const s = BD[type].size;
  for (let r = 0; r < 18; r++) for (let a = 0; a < 16; a++) { const cx = Math.round(x + Math.cos(a / 16 * 6.283) * r - s / 2), cz = Math.round(z + Math.sin(a / 16 * 6.283) * r - s / 2); if (g.canPlace(type, cx, cz)) return [cx, cz]; }
  return null;
}
export const put = (g, team, type, x, z) => { const p = spotNear(g, type, x, z); return p ? g.placeBuilding(team, type, p[0], p[1], true) : null; };
/** The point `far` metres short of our Town Hall on the way they will come from (x, z). */
export function wayIn(g, x, z, far) {
  const h = hall(g, 0), L = [{ x, z }, ...findPath(x, z, h.x, h.z, 6)];
  for (let i = L.length - 1; i > 0; i--) { const a = L[i], b = L[i - 1], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let k = 0; k <= n; k++) { const p = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }; if (Math.hypot(p.x - h.x, p.z - h.z) >= far) return p; } }
  return { x, z };
}
/** A band of enemies: swordsmen, every third one an archer. They march on the town at once, unless they are told to wait. */
export function band(g, n, x, z, wait) {
  const h = hall(g, 0), L = []; for (let i = 0; i < n; i++) { const u = g.spawnUnit(1, i % 3 === 2 ? 'archer' : 'sword', x + i % 4, z + (i >> 2)); if (h && !wait) g.amove(u, h.x + i % 3 - 1, h.z); L.push(u); }
  g.recount(); return L;
}
/** Where the enemy only waits for you (missions I, III, IV), bands come to your town now and then. Small ones at first, but who does nothing at all is overrun in the end. */
export const raid = (g, every, send) => { const m = g.ms; if (g.time < m.next || !hall(g, 0)) return; m.next = g.time + every; m.raids++; send(some(g, Math.min(15, 3 + (m.raids * m.raids / 5 | 0)))); };
/** The enemy's strength, chosen on the campaign page: Squire, Knight or Warlord. by() picks a number, some() makes a band smaller or bigger. */
export const by = (g, ...v) => v[g.diff], some = (g, n) => Math.max(1, Math.round(n * by(g, .75, 1, 1.35)));
export const ageTo = (g, t, age) => { if (age >= 1) g.applyTech(t, 'feudal'); if (age >= 2) g.applyTech(t, 'kingdom'); };

// ---------- the Skyborn (the chapter Skyfall) ----------
/** A drop pod comes down near (x, z) with these people aboard. They step out when it has landed; aim = where they go then (pods() sends them). */
export function pod(g, team, x, z, types, aim, landed) {
  const p = spotNear(g, 'pod', x, z); if (!p) return null; const b = g.placeBuilding(team, 'pod', p[0], p[1], !!landed);
  for (const t of types) { const u = g.spawnUnit(team, t, b.x + 1.6, b.z + 1.6); u.boarded = b; b.cargo.push(u); }
  g.recount(); const o = { b, L: [...b.cargo], aim: aim || null, out: 0 }; (g.ms.pods || (g.ms.pods = [])).push(o); return o;
}
/** Every step: whoever has stepped out goes where he is wanted, and the enemy's empty pods burn out after a while. Everybody sees a falling star, wherever it comes down. */
export function pods(g) {
  const L = g.ms.pods; if (g.fow) g.fow.eyes = L ? L.filter(o => o.b.alive && o.b.team === 1 && (!o.out || g.time - o.out < 8)).map(o => ({ x: o.b.x, z: o.b.z, r: 11 })) : []; if (!L?.length) return;
  for (let i = L.length - 1; i >= 0; i--) {
    const o = L[i], b = o.b; if (b.alive && (!b.built || b.cargo.length)) continue;
    if (!o.out) { o.out = g.time; if (o.aim) for (const u of o.L) if (u.alive) g.amove(u, o.aim.x + (Math.random() - .5) * 6, o.aim.z + (Math.random() - .5) * 6); }
    if (b.alive && b.team === 1 && g.time - o.out > 40) g.kill(b); if (!b.alive) L.splice(i, 1);
  }
}
/** A place for a pod: open ground round (x, z), between r0 and r1 metres away, on the same land and not too near anybody's buildings. */
export function drop(g, x, z, r0, r1, from) {
  for (let i = 0; i < 60; i++) {
    const a = from === undefined ? Math.random() * 6.283 : from + (Math.random() - .5) * (.5 + i * .05), r = r0 + Math.random() * (r1 - r0), px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
    if (px < 8 || pz < 8 || px > SIZE - 8 || pz > SIZE - 8 || !cellWalk(px | 0, pz | 0) || g.blds.some(b => b.alive && b.team === 0 && Math.hypot(b.x - px, b.z - pz) < 15 + b.size / 2)) continue;
    const h = hall(g, 0), q = h && reachable(cellWalk, h.x + h.size, h.z, px, pz); if (q && Math.hypot(q.x - px, q.z - pz) > 1.5) continue; return { x: px, z: pz };
  }
  return null;
}
/** From which side something comes, in words. (North is up on the small map.) */
export const side = (g, p) => { const h = hall(g, 0) || p, a = Math.atan2(p.x - h.x, h.z - p.z), i = Math.round(a / (Math.PI / 4)) & 7; return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][i]; };
/** Those of their guards who are left, sent home when they have nothing to do. */
export const homeward = (g, L, at, far = 12) => { for (const u of L) if (u.alive && u.task.type === 'idle' && Math.hypot(u.x - at.x, u.z - at.z) > far) g.amove(u, at.x + (Math.random() - .5) * 6, at.z + (Math.random() - .5) * 6); };
