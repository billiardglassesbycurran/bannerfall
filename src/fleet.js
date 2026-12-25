// Room for ships: a hull is 4 to 12 m long, so every ship gets her own stretch of water, clear of the shore, the docks and the other
// ships. Used for the place a fleet is sent to and for ships that have just been built.
import { navCell, cellWalk } from './world.js';
import { pieceAt } from './path.js';
import { SHIP_LEN } from './models.js';
import { clamp } from './util.js';

const TURNS = [0, .4, -.4, .8, -.8, 1.2, -1.2, 1.57], ALONG = [-1, -.5, 0, .5, 1];
/** How fast a ship can turn (radians a second): a boat in a moment, a great ship in three seconds from bow to stern. */
export const helm = u => (u.d.fisher ? 24 : 12) / (SHIP_LEN[u.type] || 4);
/** A berth: where a hull lies, its heading, half its length and half its width (with a little air). */
const lie = (u, x, z, a) => ({ x, z, a, s: Math.sin(a), c: Math.cos(a), h: (SHIP_LEN[u.type] || 4) * .43, w: u.d.rad * .95, fish: u.d.fisher });
const afloat = (p, m) => ALONG.every(k => navCell((p.x + p.s * p.h * k * m) | 0, (p.z + p.c * p.h * k * m) | 0));
const off = (x, z, q) => { x -= q.x; z -= q.z; const t = clamp(x * q.s + z * q.c, -q.h, q.h); return Math.hypot(x - q.s * t, z - q.c * t) - q.w; }; // from a point to a hull
const touch = (p, q) => Math.hypot(p.x - q.x, p.z - q.z) < p.h + q.h + p.w + q.w && ALONG.some(k => off(p.x + p.s * p.h * k, p.z + p.c * p.h * k, q) < p.w);
/** How much of her keel would lie on land there (0: all of her afloat)? Steering her by hand never makes it more, so she can't be run up a beach. */
export const aground = (u, x, z, a) => { const p = lie(u, x, z, a); return ALONG.reduce((n, k) => n + (navCell((p.x + p.s * p.h * k) | 0, (p.z + p.c * p.h * k) | 0) ? 0 : 1), 0); };
/** From a point to a ship's side (not to her middle: a great ship is 12 m long). */
export const toHull = (u, x, z) => off(x, z, lie(u, u.x, u.z, u.yaw));
/** The free berth nearest to (x, z), its heading as near to a as the water allows (in a river she lies along it, not across). B: the berths already taken (the new one is added). ok: only places that pass this. */
export function berth(u, x, z, a, B, ok) {
  const sea = pieceAt(navCell, u.x, u.z), w = u.d.rad * .95;
  for (let r = Math.max(0, (B.ring || 0) - 5); r <= 40; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx += Math.abs(dz) === r ? 1 : 2 * r) {
    const px = x + dx, pz = z + dz; if (!navCell(px | 0, pz | 0) || pieceAt(navCell, px, pz) !== sea || (ok && !ok(px, pz)) || B.some(q => off(px, pz, q) < w)) continue;
    for (const m of [1.8, 1]) for (const t of TURNS) { const p = lie(u, px, pz, a + t); if (afloat(p, m) && !B.some(q => touch(p, q))) { B.push(p); return p; } }
  }
  return null;
}
/** Where the other ships near (x, z) lie, or are bound for. */
const others = (g, but, x, z) => g.units.filter(o => o.alive && o.d.ship && !but.includes(o)).map(o => { const t = o.task, go = (t.type === 'move' || t.type === 'amove') && o.team === but[0].team; return lie(o, go ? t.x : o.x, go ? t.z : o.z, (go && t.face) ?? o.yaw); }).filter(p => Math.hypot(p.x - x, p.z - z) < 60);
/** Send ships to one place: the nearest gets the nearest berth, so nobody has to cross. */
export function sailTo(g, ships, x, z, a, fight) {
  const B = others(g, ships, x, z); ships.sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
  for (const u of ships) { const p = berth(u, x, z, a, B); if (p) B.ring = Math.max(Math.abs(p.x - x), Math.abs(p.z - z)) | 0; g.moveTo(u, p ? p.x : x, p ? p.z : z); if (p) u.task.face = p.a; if (fight) u.task.type = 'amove'; }
}
/** A ship at anchor that has drifted (or was pushed) with bow or stern on the bank finds herself a proper berth. */
export function afresh(g, u) {
  if (afloat(lie(u, u.x, u.z, u.yaw), 1)) return; const p = berth(u, u.x, u.z, u.yaw, others(g, [u], u.x, u.z)); if (p) { g.moveTo(u, p.x, p.z); u.task.face = p.a; }
}
/** A new ship: she lies beside the dock, bow out, and (unless she has somewhere to go) sails clear of it, so the next one has room. */
export function launch(g, b, u, stay) {
  const near = others(g, [u], b.x, b.z), a = Math.atan2(u.x - b.x, u.z - b.z), p = berth(u, u.x, u.z, a, near.filter(q => !q.fish)); if (!p) return; // (fishing boats at the dock make way)
  u.x = u.px = p.x; u.z = u.pz = p.z; u.yaw = p.a; if (!stay) return;
  const R = u.d.rad + 2.4, shore = (x, z) => { for (let i = 0; i < 12; i++) if (cellWalk((x + Math.sin(i * .5236) * R) | 0, (z + Math.cos(i * .5236) * R) | 0)) return true; return false; }; // near enough to step aboard
  near.push({ x: b.x, z: b.z, a: 0, s: 0, c: 1, h: 0, w: 9 }); const q = berth(u, p.x, p.z, p.a, near, shore) || berth(u, p.x, p.z, p.a, near); if (q) { g.moveTo(u, q.x, q.z); u.task.face = q.a; }
}
