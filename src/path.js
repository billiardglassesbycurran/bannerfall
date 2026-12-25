// Finding the way (v0.59). Every place somebody is sent to gets a "distance map": the walking distance from that place is spread outwards over
// the squares, once, and everybody going there walks downhill on it. A whole map takes about a millisecond, so a hundred soldiers cost no more
// than one. The squares are also grouped into connected pieces (the mainland, each island, a walled yard), so a place nobody can walk to is
// swapped for the nearest one they can reach before any searching is done.
import { N, cellWalk, opened, water, blocked } from './world.js';

const NN = N * N, FAR = 65535, KEEP = 10, WORK = 60000; // WORK = squares searched per game step before the next one has to wait for the next step
const NONE = [], stack = new Int32Array(NN), grids = new Map(); // walk function -> its grid (each side's land: only your own gates let you through; and the water)
let left = WORK, turn = 0;
const cellOf = (x, z) => Math.max(1, Math.min(N - 2, z | 0)) * N + Math.max(1, Math.min(N - 2, x | 0));

/** The distances to one goal. It only spreads as far as somebody needs it, and carries on from there for the next one. */
class Spread {
  constructor() { this.d = new Uint16Array(NN); this.q = Array.from({ length: 8 }, () => []); }
  start(G, tx, tz, reach, pc) {
    const d = this.d, q0 = this.q[0], P = G.piece; d.fill(FAR); for (const b of this.q) b.length = 0;
    this.G = G; this.v = G.v; this.tx = tx; this.tz = tz; this.reach = reach; this.pc = pc; this.at = 0; left -= 800;
    // the squares to end up on: any within reach, else the ones nearest to the goal that can be walked to
    let r = reach > .7 ? reach : 0, c = cellOf(tx, tz), n = 0; if (!r && P[c] === pc) { d[c] = 0; q0.push(c); }
    for (let k = 0; k < 2 && !q0.length; k++) {
      if (k || !r) { c = G.close(tx, tz, pc); r = Math.hypot(c % N + .5 - tx, (c / N | 0) + .5 - tz) + (reach > .7 ? .6 : .01); }
      const x0 = Math.max(1, tx - r | 0), x1 = Math.min(N - 2, tx + r | 0), z0 = Math.max(1, tz - r | 0), z1 = Math.min(N - 2, tz + r | 0);
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (P[z * N + x] === pc && (x + .5 - tx) ** 2 + (z + .5 - tz) ** 2 <= r * r) { d[z * N + x] = 0; q0.push(z * N + x); }
    }
    n = q0.length; this.open = n; return this;
  }
  /** Spread until square c has its distance (5 per square, 7 on the slant). */
  grow(c) {
    const d = this.d, p = this.G.p, q = this.q; let at = this.at, open = this.open, n = 0;
    while (open && d[c] > at) {
      const b = q[at & 7]; if (!b.length) { at++; continue; }
      const i = b.pop(); open--; if (d[i] !== at) continue; n++;
      const e = p[i + 1], w = p[i - 1], s = p[i + N], o = p[i - N], a = at + 5, g = at + 7, A = q[a & 7], B = q[g & 7];
      if (e && d[i + 1] > a) { d[i + 1] = a; A.push(i + 1); open++; } if (w && d[i - 1] > a) { d[i - 1] = a; A.push(i - 1); open++; }
      if (s && d[i + N] > a) { d[i + N] = a; A.push(i + N); open++; } if (o && d[i - N] > a) { d[i - N] = a; A.push(i - N); open++; }
      if (e && s && p[i + N + 1] && d[i + N + 1] > g) { d[i + N + 1] = g; B.push(i + N + 1); open++; } if (w && s && p[i + N - 1] && d[i + N - 1] > g) { d[i + N - 1] = g; B.push(i + N - 1); open++; }
      if (e && o && p[i - N + 1] && d[i - N + 1] > g) { d[i - N + 1] = g; B.push(i - N + 1); open++; } if (w && o && p[i - N - 1] && d[i - N - 1] > g) { d[i - N - 1] = g; B.push(i - N - 1); open++; }
    }
    this.at = at; this.open = open; left -= n; return d[c] !== FAR;
  }
  /** The squares from c (left out) down to the goal. */
  down(c) {
    const d = this.d, p = this.G.p, out = [];
    for (let v = d[c]; v > 0; v = d[c]) {
      const a = v - 5, g = v - 7;
      if (d[c + 1] === a) c++; else if (d[c - 1] === a) c--; else if (d[c + N] === a) c += N; else if (d[c - N] === a) c -= N;
      else if (d[c + N + 1] === g && p[c + 1] && p[c + N]) c += N + 1; else if (d[c + N - 1] === g && p[c - 1] && p[c + N]) c += N - 1;
      else if (d[c - N + 1] === g && p[c + 1] && p[c - N]) c -= N - 1; else if (d[c - N - 1] === g && p[c - 1] && p[c - N]) c -= N + 1;
      else return null; // a building went up on the way
      out.push(c);
    }
    return out;
  }
}

/** Which squares one kind of walker can use, and which connected piece each square belongs to. */
class Grid {
  constructor(walk) { this.walk = walk; this.p = new Uint8Array(NN); this.piece = new Uint16Array(NN); this.size = []; this.v = 0; this.maps = []; for (let c = 0; c < NN; c++) this.p[c] = walk(c % N, c / N | 0) ? 1 : 0; this.name(); }
  name() {
    const p = this.p, P = this.piece, S = this.size; P.fill(0); S.length = 1; this.stale = false;
    for (let i = 0, n = 0; i < NN; i++) if (p[i] && !P[i]) {
      let k = 0; n++; S[n] = 0; stack[k++] = i; P[i] = n;
      while (k) { const c = stack[--k]; S[n]++; if (p[c + 1] && !P[c + 1]) { P[c + 1] = n; stack[k++] = c + 1; } if (p[c - 1] && !P[c - 1]) { P[c - 1] = n; stack[k++] = c - 1; } if (p[c + N] && !P[c + N]) { P[c + N] = n; stack[k++] = c + N; } if (p[c - N] && !P[c - N]) { P[c - N] = n; stack[k++] = c - N; } }
    }
  }
  /** Look at one square again. Opening one beside a single piece (a felled tree) simply adds it to that piece. */
  set(c) {
    const p = this.walk(c % N, c / N | 0) ? 1 : 0, P = this.piece; if (p === this.p[c]) return false;
    this.p[c] = p; if (!p) { P[c] = 0; this.stale = true; return true; }
    const e = P[c + 1], w = P[c - 1], s = P[c + N], o = P[c - N], a = e || w || s || o;
    if (!a || (e && e !== a) || (w && w !== a) || (s && s !== a) || (o && o !== a)) this.stale = true; else P[c] = a;
    return true;
  }
  /** The square of piece pc nearest to a point (leaving out the ones in `taken`). */
  close(tx, tz, pc, taken) {
    const P = this.piece, cx = tx | 0, cz = tz | 0; let best = -1, bd = 1e9, r = 0;
    const look = (x, z) => { if (x > 0 && z > 0 && x < N - 1 && z < N - 1 && P[z * N + x] === pc && !(taken && taken.has(z * N + x))) { const d = (x + .5 - tx) ** 2 + (z + .5 - tz) ** 2; if (d < bd) { bd = d; best = z * N + x; } } };
    for (; r < N && (r - 1) * (r - 1) < bd; r++) { for (let k = -r; k <= r; k++) { look(cx + k, cz - r); if (r) look(cx + k, cz + r); } for (let k = 1 - r; k < r; k++) { look(cx - r, cz + k); look(cx + r, cz + k); } }
    left -= r * r >> 2; return best;
  }
  /** The distance map for a goal: the one made for it before, for a long march one made for a place close by (soldiers of one army), or a new one. */
  map(tx, tz, reach, pc, end, far) {
    let M = null; const t = this.uses = (this.uses || 0) + 1;
    for (const m of this.maps) if (m.v === this.v && m.pc === pc && Math.abs(m.tx - tx) < .02 && Math.abs(m.tz - tz) < .02 && Math.abs(m.reach - reach) < .02) M = m;
    if (!M && far > 26 && end >= 0) for (const m of this.maps) if (m.v === this.v && m.pc === pc && m.reach <= 1.6) { const s = Math.hypot(m.tx - tx, m.tz - tz); if (s < 16 && m.d[end] < 5 * (1.6 * s + 6)) { M = m; break; } }
    if (!M && left <= 0) return null;
    if (!M) { if (this.maps.length < KEEP) this.maps.push(M = new Spread()); else { M = this.maps[0]; for (const m of this.maps) if (m.used < M.used) M = m; } M.start(this, tx, tz, reach, pc); }
    M.used = t; return M;
  }
}
function gridOf(walk) { let G = grids.get(walk); if (!G) { if (grids.size > 5) grids.clear(); grids.set(walk, G = new Grid(walk)); } if (G.stale) G.name(); return G; }

/** Once per game step: a new ration of searching, and the squares freed since then (felled trees, emptied mines). A few squares are also compared
 *  with the real map every step, so that nothing that forgets to call regrid() can leave a wrong picture for long. */
export function pathTick() {
  left = WORK; turn = (turn + 512) % NN;
  for (const G of grids.values()) { for (const c of opened) G.set(c); for (let c = turn; c < turn + 512; c++) if (G.set(c)) G.v++; }
  opened.length = 0;
}
/** A building went up or came down on these squares ([square, before] pairs): old distance maps are no good any more. */
export function regrid(prev) { for (const G of grids.values()) { let n = 0; for (const [c] of prev) if (G.set(c)) n++; if (n) G.v++; } }

/** Can this straight line be walked? Checks every square it touches (and writes them down in `list`). */
function clear(p, ax, az, bx, bz, list) {
  let x = ax | 0, z = az | 0; const ex = bx | 0, ez = bz | 0, dx = bx - ax, dz = bz - az, sx = dx > 0 ? 1 : -1, sz = dz > 0 ? N : -N;
  const tx = dx ? Math.abs(1 / dx) : 1e9, tz = dz ? Math.abs(1 / dz) : 1e9; let mx = dx ? (dx > 0 ? x + 1 - ax : ax - x) * tx : 1e9, mz = dz ? (dz > 0 ? z + 1 - az : az - z) * tz : 1e9, c = z * N + x;
  for (let n = Math.abs(ex - x) + Math.abs(ez - z); n > 0; n--) {
    if (Math.abs(mx - mz) < 1e-7) { if (!p[c + sx] || !p[c + sz]) return false; c += sx + sz; mx += tx; mz += tz; n--; } // exactly over a corner: both sides must be free
    else if (mx < mz) { c += sx; mx += tx; } else { c += sz; mz += tz; }
    if (!p[c]) return false; if (list) list.push(c);
  }
  return true;
}
/** Straight-line walkable check. */
export function lineWalk(ax, az, bx, bz, walk = cellWalk) {
  const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / .3);
  for (let i = 1; i <= n; i++) { const t = i / n; if (!walk((ax + (bx - ax) * t) | 0, (az + (bz - az) * t) | 0)) return false; }
  return true;
}

/** The way from (sx,sz) to within `reach` metres of (tx,tz), or as near as one can walk (then .short = metres missing).
 *  null = already there; false = this step's searching is used up, ask again in the next step. Follow it with look(). */
export function route(walk, sx, sz, tx, tz, reach = 0, own = false) {
  const G = gridOf(walk), p = G.p, d0 = Math.hypot(tx - sx, tz - sz); if (d0 <= Math.max(reach, .04)) return null;
  let s = cellOf(sx, sz); if (!p[s]) { const f = nearestWalkable(sx, sz, 5, walk); if (!f) return null; s = cellOf(f.x, f.z); }
  const R = { G, v: G.v, x: tx, z: tz, reach, c: NONE, j: -1, ex: tx, ez: tz, ax: tx, az: tz, short: 0, tight: false, best: 1e9, t: 0 }, pc = G.piece[s];
  { const k = (d0 - Math.max(0, reach - .05)) / d0, ex = sx + (tx - sx) * k, ez = sz + (tz - sz) * k; if (p[cellOf(ex, ez)] && clear(p, sx, sz, ex, ez)) { if (reach && !clear(p, ex, ez, tx, tz)) { R.ex = R.ax = ex; R.ez = R.az = ez; } return R; } } // in plain sight: straight there (to the edge of a building, not into it)
  let end = cellOf(tx, tz); if (G.piece[end] !== pc) end = -1;
  const M = G.map(tx, tz, reach, pc, end, own ? 0 : d0); if (!M || (M.d[s] > M.at && left <= 0)) return false; if (!M.grow(s)) { M.start(G, tx, tz, reach, pc); if (!M.grow(s)) return null; } // (standing where a tree was felled after the map was made)
  const c = M.down(s); if (!c) { G.v++; return false; } left -= 100 + c.length;
  if (Math.abs(M.tx - tx) + Math.abs(M.tz - tz) > .05) { // walking with others: leave them as soon as our own place is in sight
    let k = 0; const at = i => clear(p, c[i] % N + .5, (c[i] / N | 0) + .5, tx, tz);
    while (k < c.length && !(Math.abs(c[k] % N - tx) < 40 && Math.abs((c[k] / N | 0) - tz) < 40 && at(k))) k += 3;
    if (k < c.length) { c.length = k + 1; clear(p, c[k] % N + .5, (c[k] / N | 0) + .5, tx, tz, c); } else {
      M.grow(end); const b = M.down(end) || [], A = c.length ? c[c.length - 1] : s, B = b.length ? b[b.length - 1] : end;
      if (A !== B && !clear(p, A % N + .5, (A / N | 0) + .5, B % N + .5, (B / N | 0) + .5, c)) return own ? null : route(walk, sx, sz, tx, tz, reach, true); // the two ways end on different sides of something
      for (let i = b.length - 2; i >= 0; i--) c.push(b[i]); c.push(end);
    }
  }
  R.c = c; const e = c.length ? c[c.length - 1] : s; if (reach || e !== end) { R.ex = e % N + .5; R.ez = (e / N | 0) + .5; }
  R.short = Math.max(0, Math.hypot(R.ex - tx, R.ez - tz) - reach); if (!c.length && Math.hypot(R.ex - sx, R.ez - sz) < .3) return null;
  return R;
}
/** Choose the point to head for next (.ax, .az): the farthest one along the route that can be seen from here. lane 0-1: where to pass when there is
 *  room beside it, so an army uses the whole width of a bridge. false = the route is lost (pushed off it, or something was built): plan again. */
export function look(R, x, z, lane = .5) {
  const p = R.G.p, c = R.c, n = c.length, j0 = R.j;
  if (clear(p, x, z, R.ex, R.ez)) { R.j = n; R.ax = R.ex; R.az = R.ez; return true; }
  if (!n) return false; if (R.j >= n) R.j = n - 1;
  for (let i = Math.max(0, R.j), m = Math.min(n, i + 48); i < m; i++) if (!p[c[i]]) return false; // a building has gone up across it
  const see = j => clear(p, x, z, c[j] % N + .5, (c[j] / N | 0) + .5); let j = -1;
  for (let k = 40; k; k = k * 5 >> 3) { const i = Math.min(n - 1, R.j + k); if (i > R.j && see(i)) { j = i; break; } }
  if (j < 0) { if (R.j >= 0 && see(R.j)) j = R.j; else for (let k = 1; k <= R.j; k <<= 1) if (see(R.j - k)) { j = R.j - k; break; } if (j < 0) return false; }
  R.tight = R.tight && j === j0; R.j = j; const mx = c[j] % N + .5, mz = (c[j] / N | 0) + .5, dx = mx - x, dz = mz - z, d = Math.hypot(dx, dz) || 1; R.ax = mx; R.az = mz; if (R.tight || lane < 0 || d < 1) return true;
  let a = 0, b = 0; const free = k => p[(mz + dx / d * k | 0) * N + (mx - dz / d * k | 0)]; // room to the left and right of that point
  while (a < 2.4 && free(-a - .5)) a += .5; while (b < 2.4 && free(b + .5)) b += .5;
  for (let o = lane * (a + b) - a, k = 0; k < 2; k++, o *= .5) { const ax = mx - dz / d * o, az = mz + dx / d * o; if (clear(p, x, z, ax, az)) { R.ax = ax; R.az = az; break; } }
  return true;
}

/** Path from (sx,sz) to within `reach` metres of (tx,tz) as a list of points [{x,z},...] (as near as one can get if it can't be reached). */
export function findPath(sx, sz, tx, tz, reach = 0, _ = 0, walk = cellWalk) {
  const keep = left, out = []; left = 1e9; const R = route(walk, sx, sz, tx, tz, reach); left = keep; if (!R) return out;
  if (!R.c.length) { const d = Math.hypot(tx - sx, tz - sz), k = Math.max(0, d - Math.max(0, reach - .05)) / d; return [{ x: sx + (tx - sx) * k, z: sz + (tz - sz) * k }]; } // in plain sight: straight up to it (its middle may be a house)
  for (let x = sx, z = sz, n = 0; n < 500 && look(R, x, z, -1); n++) { const same = Math.hypot(R.ax - x, R.az - z) < .01; if (!same) out.push({ x: x = R.ax, z: z = R.az }); if (R.j >= R.c.length || same) break; }
  return out;
}

/** Nearest walkable cell centre to (x,z), searching outward. */
export function nearestWalkable(x, z, maxR = 8, walk = cellWalk) {
  if (walk(x | 0, z | 0)) return { x, z };
  for (let r = 1; r <= maxR; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const cx = (x | 0) + dx, cz = (z | 0) + dz; if (walk(cx, cz)) return { x: cx + .5, z: cz + .5 };
  }
  return null;
}
/** Which connected piece of land (or water) somebody at (x,z) stands on. */
export const pieceAt = (walk, x, z) => gridOf(walk).piece[cellOf(x, z)];
/** The spot nearest to (x,z) that somebody standing at (sx,sz) can get to on their own feet (or keel). `taken` = squares given to others already. */
export function reachable(walk, sx, sz, x, z, taken) {
  const G = gridOf(walk); let s = cellOf(sx, sz); if (!G.p[s]) { const f = nearestWalkable(sx, sz, 5, walk); if (!f) return { x, z }; s = cellOf(f.x, f.z); }
  let c = cellOf(x, z); if (G.piece[c] === G.piece[s] && !(taken && taken.has(c))) { taken?.add(c); return { x, z }; }
  c = G.close(x, z, G.piece[s], taken); if (c < 0) return { x, z }; taken?.add(c); return { x: c % N + .5, z: (c / N | 0) + .5 };
}
/** For somebody shut in on a few squares between trees, bushes, rocks and houses: the nearest open place he can squeeze out to, past the plants or rocks only (null = not shut in, or walls hold him). */
export function wayOut(walk, x, z) {
  const G = gridOf(walk), pc = G.piece[cellOf(x, z)]; if (!pc || G.size[pc] > 24) return null;
  let best = null, bd = 5;
  for (let cz = Math.max(1, z - 4 | 0); cz <= Math.min(N - 2, z + 4 | 0); cz++) for (let cx = Math.max(1, x - 4 | 0); cx <= Math.min(N - 2, x + 4 | 0); cx++) {
    const q = G.piece[cz * N + cx], d = Math.hypot(cx + .5 - x, cz + .5 - z); if (!q || q === pc || d >= bd || G.size[q] < 400) continue; let ok = true;
    for (let i = 1, n = Math.ceil(d / .2); i < n && ok; i++) { const b = blocked[(z + (cz + .5 - z) * i / n | 0) * N + (x + (cx + .5 - x) * i / n | 0)]; ok = b !== 1 && b !== 4 && b !== 8; }
    if (ok) { bd = d; best = { x: cx + .5, z: cz + .5 }; }
  }
  return best;
}
/** Is the place at (x,z) across the water (a big enough piece of land with a shore), rather than shut in by rocks, trees or walls? */
export function overWater(walk, x, z) {
  const P = gridOf(walk).piece, q = nearestWalkable(x, z, 4, walk), pc = q ? P[cellOf(q.x, q.z)] : 0; let n = 0, shore = 0;
  if (pc) for (let c = N * 3; c < NN - N * 3; c++) if (P[c] === pc) { n++; if (water[c + 3] || water[c - 3] || water[c + N * 3] || water[c - N * 3]) shore++; }
  return n > 60 && shore > 8;
}
/** Could one walk there if `free` cells were all there is to it? (Asked only for a message: with the walls taken away.) */
export function freeWay(free, sx, sz, tx, tz) {
  const seen = new Uint8Array(NN), q = [cellOf(sx, sz)], t = cellOf(tx, tz); seen[q[0]] = 1;
  while (q.length) { const c = q.pop(); if (Math.abs(c % N - t % N) < 3 && Math.abs((c / N | 0) - (t / N | 0)) < 3) return true; for (const n of [c + 1, c - 1, c + N, c - N]) if (n >= 0 && n < NN && !seen[n] && free(n % N, n / N | 0)) { seen[n] = 1; q.push(n); } }
  return false;
}
/** Can somebody standing at (sx,sz) walk to within `reach` metres of (tx,tz)? Only compares the pieces of land, so it costs next to nothing. */
export function canReach(walk, sx, sz, tx, tz, reach = 0) {
  const G = gridOf(walk), r = Math.max(reach, .75), x0 = Math.max(1, tx - r | 0), x1 = Math.min(N - 2, tx + r | 0), z1 = Math.min(N - 2, tz + r | 0); let s = cellOf(sx, sz);
  if (!G.p[s]) { const f = nearestWalkable(sx, sz, 5, walk); if (!f) return false; s = cellOf(f.x, f.z); } const pc = G.piece[s];
  for (let z = Math.max(1, tz - r | 0); z <= z1; z++) for (let x = x0; x <= x1; x++) if (G.piece[z * N + x] === pc && (x + .5 - tx) ** 2 + (z + .5 - tz) ** 2 <= r * r) return true;
  return false;
}
