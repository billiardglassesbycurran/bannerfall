// Elbow room (v0.59): nobody stands inside anybody else, people who meet step aside for each other (both to their right), and a crowd sent to one
// spot settles round it instead of jostling for the middle. Works on a fine grid that is refilled every step without making any garbage.
import { N } from './world.js';
import { SHIP_LEN } from './models.js';

const C = 2, W = N / C, head = new Int32Array(W * W).fill(-1), L = [];
let cap = 0, next, px, pz, side, going, hard;
function room(n) { cap = Math.max(256, n * 2); next = new Int32Array(cap); px = new Float32Array(cap); pz = new Float32Array(cap); side = new Float32Array(cap); going = new Uint8Array(cap); hard = new Uint8Array(cap); }
/** How easily somebody is pushed: walkers most, then those standing about; people at work or in a fight hold their ground, big and heavy ones too. */
const give = (u, go) => u.possessed || u.dash ? 0 : (go ? 1 : u.task.type === 'idle' ? .7 : .3) * .42 / u.d.rad;
/** A hull is long and narrow (an oval): half its length towards bow and stern, half its width abeam. */
const long = u => (u.d.fisher ? u.d.rad : Math.max(u.d.rad, (SHIP_LEN[u.type] || 4) * .43)), hull = (u, dx, dz) => { const k = Math.sin(u.yaw) * dx + Math.cos(u.yaw) * dz, l = long(u), w = u.d.rad; return l * w / Math.sqrt(w * w * k * k + l * l * Math.max(0, 1 - k * k)); };

export function crowd(g, dt) { layer(g, dt, false); layer(g, dt, true); }
function layer(g, dt, ship) { // people and boats never touch each other
  const T = g.time; let n = 0, R = 0; if (g.units.length > cap) room(g.units.length);
  for (const u of g.units) if (u.alive && !u.boarded && !u.d.fly && !u.onShip && !!u.d.ship === ship) {
    const c = Math.max(0, Math.min(W - 1, u.z / C | 0)) * W + Math.max(0, Math.min(W - 1, u.x / C | 0)); L[n] = u; next[n] = head[c]; head[c] = n; px[n] = pz[n] = side[n] = hard[n] = 0; going[n] = u.mvT === T && u.path ? 1 : 0; const w = ship ? long(u) : u.d.rad; if (w > R) R = w; n++;
  }
  for (let i = 0; i < n; i++) {
    const u = L[i], gu = going[i], r = ((ship ? long(u) : u.d.rad) + R) * 1.71 + .6, x0 = Math.max(0, (u.x - r) / C | 0), x1 = Math.min(W - 1, (u.x + r) / C | 0), z0 = Math.max(0, (u.z - r) / C | 0), z1 = Math.min(W - 1, (u.z + r) / C | 0);
    for (let cz = z0; cz <= z1; cz++) for (let cx = x0; cx <= x1; cx++) for (let j = head[cz * W + cx]; j > i; j = next[j]) { // (the lists run from the last one down, so every pair comes up once)
      const o = L[j]; let dx = o.x - u.x, dz = o.z - u.z, d = dx * dx + dz * dz, rr = u.d.rad + o.d.rad; if (ship) { const q = Math.sqrt(d) || 1; rr = hull(u, dx / q, dz / q) + hull(o, dx / q, dz / q); }
      rr *= .95; const far = rr * 1.8 + .6; if (d > far * far) continue;
      const go = going[j]; d = Math.sqrt(d); if (d < 1e-3) { dx = Math.sin(u.id); dz = Math.cos(u.id); d = 1e-3; } else { dx /= d; dz /= d; }
      const pals = u.team === o.team; if (pals && (u.slipT > T || o.slipT > T)) continue; // stuck for a while: allowed to squeeze through
      if (d < rr) {
        const a = give(u, gu), b = give(o, go), s = a + b; if (!s) continue; if (!a) hard[j] = 1; if (!b) hard[i] = 1; const k = (rr - d) / s;
        px[i] -= dx * k * a; pz[i] -= dz * k * a; px[j] += dx * k * b; pz[j] += dz * k * b;
        const v = (gu ? u.vx * dx + u.vz * dz : 0) - (go ? o.vx * dx + o.vz * dz : 0); // walking into each other: stop pushing
        if (v > 0) { if (gu && a) { u.vx -= dx * v * a / s; u.vz -= dz * v * a / s; } if (go && b) { o.vx += dx * v * b / s; o.vz += dz * v * b / s; } }
        if (pals && gu !== go) settle(gu ? u : o, gu ? o : u);
      }
      if (pals && (gu || go)) { const w = 1 - Math.max(0, d - rr) / (far - rr); if (gu) side[i] += turn(u, o, go, dx, dz, w); if (go) side[j] += turn(o, u, gu, -dx, -dz, w); }
    }
  }
  const ks = 1 - Math.exp(-9 * dt);
  for (let i = 0; i < n; i++) {
    const u = L[i]; L[i] = null; head[Math.max(0, Math.min(W - 1, u.z / C | 0)) * W + Math.max(0, Math.min(W - 1, u.x / C | 0))] = -1;
    u.side += (Math.max(-1.1, Math.min(1.1, side[i])) - u.side) * ks;
    const k = 1 - Math.exp((hard[i] ? -60 : -14) * dt), most = (hard[i] ? 7 : 2.6) * dt; let x = px[i] * k, z = pz[i] * k; const l = Math.hypot(x, z); if (l < 1e-4) continue;
    if (l > most) { x *= most / l; z *= most / l; }
    g.step(u, x, z); if (!going[i] && u.task.type === 'idle' && u.alive) u.speedNow = Math.max(u.speedNow, Math.min(l, most) / dt); // moved aside: with a step, not a slide
  }
}
/** How far u should turn (right is +) to walk round o. */
function turn(u, o, go, dx, dz, w) {
  const v = Math.hypot(u.vx, u.vz); if (v < .3) return 0; const hx = u.vx / v, hz = u.vz / v, ahead = hx * dx + hz * dz; if (ahead < .25) return 0;
  const closing = (u.vx - (go ? o.vx : 0)) * dx + (u.vz - (go ? o.vz : 0)) * dz; if (closing < .3) return 0;
  const lat = dz * hx - dx * hz; return (lat > .12 ? -1 : 1) * w * ahead * Math.min(1, closing / v) * .9;
}
/** u bumps into somebody who already stands where u is going (a rally point): that will do, stop here. */
function settle(u, o) { const t = u.task, P = u.path; if ((t.type === 'move' || t.type === 'amove') && o.task.type === 'idle' && Math.abs(o.atX - P.x) + Math.abs(o.atZ - P.z) < .9 && Math.hypot(P.x - u.x, P.z - u.z) < 9) u.there = true; }
