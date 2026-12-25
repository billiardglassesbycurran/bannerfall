// The map: heightfield, walkability grid, resources (trees, berries, gold), decoration, water and sky.
import * as THREE from 'three';
import { clamp, lerp, smooth, fbm, vnoise, hash2, mulberry32, segDist, TAU, angDiff } from './util.js';
import { buildBridge as stoneBridge } from './bridge.js';
import { buildPeaks } from './peaks.js';
import { Builder, P, M, U, bake, jitter, shadeAO } from './geo.js';
import { tileFbm, cloudTexture } from './textures.js';
import { GM } from './gltfmodels.js';
import { NAT } from './nature.js';
import { FOW } from './fow.js';
import { plant, thin, simplify, sees } from './scenery.js';
export const CLOUDS = { value: null };

// The maps are laid out on a 128-wide "design" grid and stretched by K to the real size (256 = four times the land).
// Things that belong to a town (its first wood, berries, gold, stone, deer) stay the same distance from it: see `home`.
export const SIZE = 256, N = SIZE, HN = SIZE + 1, K = SIZE / 128;
export const WL = -0.45;
export const BASES = [{ x: 24 * K, z: 104 * K }, { x: 104 * K, z: 24 * K }];
// A river winds between the two bases (bridge in the middle, shallow fords near each end) — layout from the prototype.
export const BRIDGE = { x: SIZE / 2, z: SIZE / 2 };
/** Design point → map point (stretched). */
const sc = ([x, z, r]) => r === undefined ? [x * K, z * K] : [x * K, z * K, r * KR];
const KR = Math.sqrt(K) * 1.15; // groves, ponds and clearings grow a bit (their count grows with the map too)
/** Design point near the first town (24, 104) → the same offset from the real town, so home resources stay close. */
const home = (x, z) => [BASES[0].x + x - 24, BASES[0].z + z - 104];
const roads = rs => rs.map(r => r.map(p => sc(p)));
const RIVER_ROADS = roads([[[24, 104], [44, 76], [64, 64], [84, 52], [104, 24]], [[24, 104], [18, 62], [37, 33], [66, 20], [104, 24]], [[24, 104], [62, 110], [91, 95], [110, 62], [104, 24]]]);
const RIDGE_ROADS = roads([[[24, 104], [44, 76], [64, 64], [84, 52], [104, 24]], [[24, 104], [20, 62], [39, 41], [66, 22], [104, 24]], [[24, 104], [62, 106], [89, 87], [108, 62], [104, 24]]]);
// two extra woods by each town (the big forests are further out now), then the open-country groves
const HOME_GROVES = [[...home(30, 86), 4.5], [...home(10, 112), 4]];
const grovesOf = (gs, extra = []) => [...HOME_GROVES, ...gs.map(sc), ...extra.map(sc)];
// more woods to fill the wider land (design coordinates; mirrored onto the other half)
const WILD = [[30, 56, 6], [52, 104, 6], [8, 100, 5], [36, 72, 4], [56, 80, 5], [76, 120, 5]];
const RIVER_GROVES = grovesOf([[12, 72, 7], [46, 120, 6], [30, 84, 3.5], [44, 62, 6], [68, 98, 6], [18, 44, 7], [86, 118, 6], [64, 22, 5]], WILD);
const passes = ps => ps.map(([x, z, r]) => [x * K, z * K, r * 1.4]);
// Inland Sea: open water between the two kingdoms (land only round the far corners), islands in the middle,
// and a bay reaching close to each town so warships can raid the shore.
const C0 = SIZE / 2, inward = (b, d) => { const l = Math.hypot(C0 - b.x, C0 - b.z); return [b.x + (C0 - b.x) / l * d, b.z + (C0 - b.z) / l * d]; };
const SEA = { w: 17 * K, len: 50 * K, bays: BASES.map(b => [C0, C0, ...inward(b, 40), 13]), isles: [[C0, C0, 10], [C0 - 28, C0 - 28, 8.5], [C0 + 28, C0 + 28, 8.5]] };
const SEA_ROADS = [[[BASES[0].x, BASES[0].z], [40, 130], [52, 52], [130, 40], [BASES[1].x, BASES[1].z]], [[BASES[0].x, BASES[0].z], [126, 216], [204, 204], [216, 126], [BASES[1].x, BASES[1].z]]];
/** How far inside the sea (x, z) is: above 0 is water, below 0 is land. */
function seaIn(x, z) {
  const S = MAP.sea, n = (vnoise(x * .045 + 3, z * .045) - .5) * 14 + (vnoise(x * .16, z * .16) - .5) * 4;
  let k = Math.min(S.w - Math.abs(x - z) / Math.SQRT2, S.len - Math.abs((x + z) / Math.SQRT2 - C0 * Math.SQRT2)) + n;
  for (const [ax, az, bx, bz, br] of S.bays) k = Math.max(k, br - segDist(x, z, ax, az, bx, bz) + n * .5);
  for (const [ix, iz, ir] of S.isles) k = Math.min(k, Math.hypot(x - ix, z - iz) - ir + n * .3);
  return k;
}
// ---------------- maps ----------------
// The map is built once when the page loads; picking another map on the title screen reloads the page.
export const MAP_LIST = {
  riverlands: { name: 'Riverlands', desc: 'A winding river splits the land: one bridge and two shallow fords. Docks, fishing and warships.' },
  highland: { name: 'Highland Pass', desc: 'A mountain ridge with three narrow passes. Hold the high ground; gold in the hills, no sea.' },
  forest: { name: 'Forest Valley', desc: 'Thick forest everywhere: winding paths, clearings, two ponds. Lots of wood; easy to ambush, hard to scout.' },
  sea: { name: 'Inland Sea', desc: 'Lots of water: a wide sea between the kingdoms with islands of gold, and a bay right by each town. Build a navy, raid the coast, or march the long way round.' },
  random: { name: 'Random', desc: 'A new land every game: river, ridge, inland sea or forest lakes, with hills and woods in new places.' },
};
function pickMap() {
  let id = 'riverlands', seed = 1;
  try {
    const h = /map=(\w+)(?:,(\d+))?/.exec(location.hash);
    if (h) { id = h[1]; seed = +h[2] || 1; } else { id = localStorage.getItem('bf.map') || id; seed = +localStorage.getItem('bf.mapSeed') || 1; }
  } catch { /* ignore */ }
  return MAP_LIST[id] ? { id, seed } : { id: 'riverlands', seed: 1 };
}
function makeMap({ id, seed }) {
  const A = K * K; // tree counts grow with the land
  const fords = [sc([37.2, 32.8]), sc([90.8, 95.2])];
  const base = { id, seed, name: MAP_LIST[id].name, sea: null, river: false, bridge: false, fords: [], roads: RIVER_ROADS, groves: RIVER_GROVES, scatter: 170 * A, hills: 7, off: 0, ridge: null, ponds: [], clear: [] };
  if (id === 'riverlands') return { ...base, river: true, bridge: true, fords };
  if (id === 'highland') return { ...base, hills: 10, off: 23, scatter: 110 * A, roads: RIDGE_ROADS,
    ridge: { h: 11, w: 8, passes: passes([[39, 41, 4.5], [64, 64, 6], [89, 87, 4.5]]) }, groves: grovesOf([[12, 72, 6], [46, 120, 5], [30, 84, 3], [18, 44, 6], [86, 118, 5], [70, 100, 4]], WILD.slice(0, 4)), hillGold: true };
  if (id === 'forest') return { ...base, off: 51, hills: 5, scatter: 330 * A, ponds: [[44, 44, 6.5], [84, 84, 6.5], [26, 70, 4.5], [102, 58, 4.5]].map(sc),
    groves: grovesOf([[12, 72, 9], [46, 120, 8], [44, 62, 8], [68, 98, 8], [18, 44, 9], [86, 118, 8], [64, 22, 7], [64, 106, 7], [22, 64, 7]], WILD), clear: [[46, 82, 9], [82, 46, 9], [64, 64, 7]].map(sc) };
  if (id === 'sea') return { ...base, hills: 6, off: 77, scatter: 150 * A, roads: SEA_ROADS, sea: SEA, groves: grovesOf([[12, 72, 7], [46, 120, 6], [18, 44, 7], [86, 118, 6], [30, 84, 3.5]], WILD) };
  // random: seeded, mirrored so both sides are fair
  const r = mulberry32(seed * 7919 + 13), kind = r() < .35 ? 'river' : r() < .4 ? 'ridge' : r() < .5 ? 'sea' : 'ponds';
  const gs = []; for (let i = 0; i < 16; i++) { const x = 8 + r() * 70, z = 30 + r() * 90; if (z > 128 - x + 10) continue; gs.push([x, z, 4 + r() * 5]); }
  const m = { ...base, off: 100 + seed % 997, hills: 5 + r() * 6, scatter: (110 + r() * 200 | 0) * A, groves: grovesOf(gs), clear: [[46, 82, 8], [82, 46, 8], [64, 64, 6]].map(sc) };
  if (kind === 'river') Object.assign(m, { river: true, bridge: true, fords });
  else if (kind === 'sea') Object.assign(m, { sea: SEA, roads: SEA_ROADS });
  else if (kind === 'ridge') Object.assign(m, { ridge: { h: 8 + r() * 5, w: 7 + r() * 2, passes: passes([[39, 41, 4.5], [64, 64, 5 + r() * 2], [89, 87, 4.5]]) }, roads: RIDGE_ROADS, hillGold: true });
  else { const a = 30 + r() * 20, pr = 5 + r() * 3, pr2 = 5 + r() * 3; m.ponds = [sc([a, a, pr]), sc([128 - a, 128 - a, pr2])]; }
  m.name += ` (${kind === 'river' ? 'river' : kind === 'ridge' ? 'mountains' : kind === 'sea' ? 'sea' : 'lakes'} #${seed})`;
  return m;
}
export const MAP = makeMap(pickMap());
export const FORDS = MAP.fords;
/** Where Battle mode's armies meet: the middle of the map, or the dry land by a corner on the sea map. */
export const FIELD = MAP.sea ? { x: 52, z: 52 } : { x: SIZE / 2, z: SIZE / 2 };
const ROADS = MAP.roads;
/** How far (x, z) is from the river's centre line (also the frontier the mountain ridge follows). Wider bends on bigger maps. */
export function riverDist(x, z) { return Math.abs((x - z) / Math.SQRT2 + Math.sin((x + z - SIZE) / K * .045) * 6 * K); }
/** Height of the bridge deck at (x,z), or -99 if not on the bridge. */
export function bridgeAt(x, z) {
  if (!MAP.bridge) return -99;
  const u = ((x - BRIDGE.x) - (z - BRIDGE.z)) / Math.SQRT2, v = ((x - BRIDGE.x) + (z - BRIDGE.z)) / Math.SQRT2;
  return Math.abs(u) < 7 && Math.abs(v) < 1.6 ? WL + .75 + .45 * (1 - (u / 7) ** 2) : -99;
}

// ---------------- heights ----------------
function distToRoad(x, z) {
  let best = 1e9;
  for (const r of ROADS) for (let i = 0; i < r.length - 1; i++) best = Math.min(best, segDist(x, z, r[i][0], r[i][1], r[i + 1][0], r[i + 1][1]));
  return best + (vnoise(x * .15, z * .15) - .5) * 1.2;
}
function rawH(x, z) {
  let h = 1.0 + (fbm(x * .022 + 11 + MAP.off, z * .022 + MAP.off * .7) - .5) * MAP.hills + (fbm(x * .09 + 40 + MAP.off, z * .09) - .5) * 1.4;
  const e = Math.min(x, z, SIZE - x, SIZE - z);
  if (e < 14) { const k = (14 - e) / 14; h += k * k * 20 * (.55 + .9 * fbm(x * .06 + 7, z * .06)) * (MAP.river ? lerp(.12, 1, smooth(clamp((riverDist(x, z) - 6) / 24, 0, 1))) : 1); } // (the hills along the border sink towards a river that runs out between them)
  for (const b of BASES) { const d = Math.hypot(x - b.x, z - b.z); if (d < 20) h = lerp(h, 1.0, smooth(clamp((20 - d) / 8, 0, 1))); }
  h = Math.max(h, WL + .4);
  const rd = distToRoad(x, z); if (rd < 4) h = lerp(h, h * .7 + .35, smooth((4 - rd) / 4) * .7);
  if (MAP.ridge) { // mountain ridge along the frontier, cut by passes
    const R = MAP.ridge, d = riverDist(x, z) + (vnoise(x * .2, z * .2) - .5) * 2.5;
    let pass = 1; for (const [px, pz, pr] of R.passes) pass = Math.min(pass, smooth(clamp((Math.hypot(x - px, z - pz) - pr) / 5, 0, 1)));
    h += R.h * (.75 + .5 * fbm(x * .08 + 3, z * .08)) * smooth(clamp((R.w - d) / (R.w * .7), 0, 1)) * pass;
  }
  if (MAP.sea) { const k = seaIn(x, z); if (k > -4) h = Math.min(h, lerp(h, WL - 2.8, smooth(clamp((k + 4) / 10, 0, 1)))); }
  for (const [px, pz, pr] of MAP.ponds) { const d = Math.hypot(x - px, z - pz) + (vnoise(x * .3, z * .3) - .5) * 1.5; if (d < pr + 2.5) h = Math.min(h, lerp(h, WL - 1.6, smooth(clamp((pr + 2.5 - d) / 3, 0, 1)))); }
  if (!MAP.river) return h;
  // river: deep channel, shallow at the two fords
  const d = riverDist(x, z) + (vnoise(x * .3, z * .3) - .5) * 1.2;
  let depth = 2.4 * smooth(clamp((6 - d) / 3.5, 0, 1));
  for (const f of FORDS) { const fd = Math.hypot(x - f[0], z - f[1]); depth = lerp(depth, Math.min(depth, .6), smooth(clamp((6.5 - fd) / 3, 0, 1))); }
  if (depth > 0) h = Math.min(h, lerp(h, WL + .45 - depth, smooth(clamp((6.5 - d) / 2.5, 0, 1))));
  return h;
}
export const hgt = new Float32Array(HN * HN);
for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) hgt[j * HN + i] = rawH(i, j);

export function heightAt(x, z) {
  x = clamp(x, 0, SIZE - .001); z = clamp(z, 0, SIZE - .001);
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j;
  const h00 = hgt[j * HN + i], h10 = hgt[j * HN + i + 1], h01 = hgt[(j + 1) * HN + i], h11 = hgt[(j + 1) * HN + i + 1];
  if (fz >= fx) return h00 + (h11 - h01) * fx + (h01 - h00) * fz;
  return h00 + (h10 - h00) * fx + (h11 - h10) * fz;
}

// ---------------- grid ----------------
// 0 free · 1 cliff/water/edge · 2 tree · 3 gold · 4 building · 6 berries · 7 farm (walkable)
export const blocked = new Uint8Array(N * N);
export const resCell = new Array(N * N).fill(null);
export const opened = []; // squares that became free since the route finder (path.js) last looked: felled trees, emptied mines
export const cidx = (x, z) => (z | 0) * N + (x | 0);
export const cellWalk = (cx, cz) => cx >= 0 && cz >= 0 && cx < N && cz < N && (blocked[cz * N + cx] === 0 || blocked[cz * N + cx] === 7);
export const walkable = (x, z) => cellWalk(x | 0, z | 0);
/** Where units stand: the ground, or the bridge deck above the river. */
export const groundY = (x, z) => Math.max(heightAt(x, z), bridgeAt(x, z));
/** Water deep enough for boats (fords are shallow but boats can still pass). */
export const water = new Uint8Array(N * N);
export const navCell = (cx, cz) => cx >= 0 && cz >= 0 && cx < N && cz < N && water[cz * N + cx] === 1 && !navBlock[cz * N + cx];
export const navBlock = new Uint8Array(N * N); // docks
export const navWalk = (x, z) => navCell(x | 0, z | 0);
export const isLand = (cx, cz) => cx >= 0 && cz >= 0 && cx < N && cz < N && blocked[cz * N + cx] !== 1;
for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
  const e = Math.min(x + .5, z + .5, SIZE - .5 - x, SIZE - .5 - z);
  const h = [hgt[z * HN + x], hgt[z * HN + x + 1], hgt[(z + 1) * HN + x], hgt[(z + 1) * HN + x + 1]];
  const sl = Math.max(...h) - Math.min(...h), avg = (h[0] + h[1] + h[2] + h[3]) / 4;
  if (e < 4.5 || sl > 1.15 || avg < WL - .25) blocked[z * N + x] = 1;
  if (bridgeAt(x + .5, z + .5) > -50 && e >= 4.5) blocked[z * N + x] = 0; // the bridge is walkable
  if (e >= 4 && Math.max(...h) < WL - .1) water[z * N + x] = 1;
}

// ---------------- resources ----------------
export const resources = [];
let nextResId = 1;
const R = mulberry32(20261110);
const rr = (a, b) => a + (b - a) * R();
function nearBase(x, z, d) { return BASES.some(b => Math.hypot(x - b.x, z - b.z) < d); }
function addRes(rt, x, z, amt, cells, r) {
  const res = { id: nextResId++, kind: 'res', rt, x, z, amt, max: amt, r, cells, alive: true };
  for (const c of cells) { blocked[c] = rt === 'w' ? 2 : rt === 'g' ? 3 : 6; resCell[c] = res; }
  resources.push(res); return res;
}
const cellFree0 = (cx, cz) => cx >= 0 && cz >= 0 && cx < N && cz < N && blocked[cz * N + cx] === 0;
function addTree(x, z) {
  const cx = x | 0, cz = z | 0; if (!cellFree0(cx, cz) || heightAt(cx + .5, cz + .5) < WL + .5 || heightAt(cx + .5, cz + .5) > 12) return;
  if (distToRoad(cx + .5, cz + .5) < 3 || MAP.clear.some(([px, pz, pr]) => Math.hypot(x - px, z - pz) < pr)) return;
  addRes('w', cx + .5 + (hash2(cx, cz) - .5) * .3, cz + .5 + (hash2(cz, cx) - .5) * .3, 100, [cz * N + cx], .45);
}
function addBerry(x, z) {
  const cx = x | 0, cz = z | 0; if (!cellFree0(cx, cz) || heightAt(cx + .5, cz + .5) < WL + .5) return false;
  addRes('f', cx + .5, cz + .5, 125, [cz * N + cx], .55); return true;
}
/** A stone quarry: a 3x3 heap of grey rock (rt 's'). */
function addQuarry(x, z, amt) {
  const cx = x | 0, cz = z | 0, cells = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!cellFree0(cx + dx, cz + dz)) return; cells.push((cz + dz) * N + cx + dx); }
  const res = addRes('s', cx + .5, cz + .5, amt, cells, 1.5); for (const c of cells) blocked[c] = 3; return res;
}
/** A small herd of deer that wander near (x, z). Peasants hunt them for meat (food). */
export const animals = [];
function addHerd(x, z, n) {
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU + rr(0, 1), d = rr(.8, 2.5), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!cellFree0(px | 0, pz | 0)) continue;
    const res = { id: nextResId++, kind: 'res', rt: 'f', animal: true, x: px, z: pz, hx: x, hz: z, amt: 140, max: 140, r: .55, cells: [], alive: true, hp: 8, maxHp: 8, yaw: rr(0, TAU), wT: rr(0, 4), tx: px, tz: pz, fleeT: 0 };
    resources.push(res); animals.push(res);
  }
}
/** Farm animals grazing by each town: cows (more meat, they kick) and sheep. Tame: they barely run when hunted. */
const FARM = { cow: { hp: 14, amt: 220, r: .85 }, sheep: { hp: 6, amt: 110, r: .5 } };
function addFarm(x, z, kind, n) {
  const F = FARM[kind];
  for (let i = 0, t = 0; i < n && t < 40; t++) {
    const a = rr(0, TAU), d = rr(.5, 2.5), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
    if (!cellFree0(px | 0, pz | 0)) continue;
    const res = { id: nextResId++, kind: 'res', rt: 'f', animal: true, farm: kind, x: px, z: pz, hx: x, hz: z, amt: F.amt, max: F.amt, r: F.r, cells: [], alive: true, hp: F.hp, maxHp: F.hp, yaw: rr(0, TAU), wT: rr(0, 6), tx: px, tz: pz, fleeT: 0 };
    resources.push(res); animals.push(res); i++;
  }
}
/** Wild beasts that fight back (a.bear = true, a.sp = which one). sense: how close you can get before it charges
 *  (0 = only when hurt); calm: how far from home it gives up a chase; bite: damage to [peasants, soldiers]; run/walk: speeds; roam: wander radius. */
export const BEASTS = {
  bear: { name: 'Bear', hp: 110, amt: 400, r: .8, sense: 4.5, calm: 22, bite: [9, 14], gap: 1.6, run: 4.4, walk: .7, roam: 7, h: 1.4 },
  wolf: { name: 'Wolf', hp: 26, amt: 110, r: .55, sense: 7, calm: 30, bite: [6, 8], gap: 1.1, run: 6, walk: 1.1, roam: 9, h: .9 },
  boar: { name: 'Wild boar', hp: 45, amt: 220, r: .6, sense: 0, calm: 14, bite: [7, 10], gap: 1.3, run: 5, walk: .6, roam: 4, h: .9 },
};
/** A bear, wolf or boar: lots of meat, but it charges (bears and wolves: anyone who comes close; boars: whoever hurts it). */
function addBear(x, z, sp = 'bear') {
  if (!cellFree0(x | 0, z | 0)) return;
  const W = BEASTS[sp], res = { id: nextResId++, kind: 'res', rt: 'f', animal: true, bear: true, sp, x, z, hx: x, hz: z, amt: W.amt, max: W.amt, r: W.r, cells: [], alive: true, hp: W.hp, maxHp: W.hp, yaw: rr(0, TAU), wT: rr(0, 4), tx: x, tz: z, fleeT: 0, biteAt: -9 };
  resources.push(res); animals.push(res);
}
/** Wolves hunt together: when one goes for someone, the rest of its pack nearby joins in. */
export function packJoin(a, target) {
  if (a.sp !== 'wolf') return;
  for (const o of animals) if (o !== a && o.sp === 'wolf' && o.hp > 0 && !o.angry && Math.hypot(o.x - a.x, o.z - a.z) < 12) o.angry = target;
}
/** A fox: quick and shy, a small meal (it runs like an elk when hunted). */
function addFox(x, z) {
  if (!cellFree0(x | 0, z | 0)) return;
  const res = { id: nextResId++, kind: 'res', rt: 'f', animal: true, sp: 'fox', x, z, hx: x, hz: z, amt: 60, max: 60, r: .4, cells: [], alive: true, hp: 5, maxHp: 5, yaw: rr(0, TAU), wT: rr(0, 5), tx: x, tz: z, fleeT: 0 };
  resources.push(res); animals.push(res);
}
function addMine(x, z, amt) {
  const cx = x | 0, cz = z | 0, cells = [];
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { if (!cellFree0(cx + dx, cz + dz)) return; cells.push((cz + dz) * N + cx + dx); }
  addRes('g', cx + .5, cz + .5, amt, cells, 1.5);
}
const mirror = (fn, x, z, ...a) => { fn(x, z, ...a); fn(SIZE - x, SIZE - z, ...a); };
function berryPatch(x, z, n) { let k = 0; for (let t = 0; t < 60 && k < n; t++) { const a = t * 2.4, d = .6 + t * .09; if (addBerry(x + Math.cos(a) * d, z + Math.sin(a) * d)) k++; } }
// per-base starting resources (mirrored so it's fair)
const H = (fn, x, z, ...a) => mirror(fn, ...home(x, z), ...a), F = (fn, x, z, ...a) => mirror(fn, ...sc([x, z]), ...a);
H(addMine, 36, 112, 2500); H(addMine, 14, 90, 2000);
for (const [x, z] of [home(33, 96)]) { berryPatch(x, z, 7); berryPatch(SIZE - x, SIZE - z, 7); }
F(addMine, 66, 44, 3000); F(addMine, 20, 38, 2500); F(addMine, 46, 84, 2500); F(addMine, 84, 112, 3000);
for (const [x, z] of [home(52, 92), sc([46, 70])]) { berryPatch(x, z, 6); berryPatch(SIZE - x, SIZE - z, 6); }
// stone quarries: one by each town, more out in the field
H(addQuarry, 44, 114, 1500); F(addQuarry, 12, 70, 1800); F(addQuarry, 72, 96, 2200); F(addQuarry, 30, 46, 2000);
const groves = MAP.groves;
if (MAP.hillGold) { F(addMine, 50, 28, 2500); F(addMine, 28, 50, 2000); } // extra gold up in the hills
if (MAP.sea) for (const [ix, iz, ir] of MAP.sea.isles) { mirror(addMine, ix + ir * .3, iz - ir * .3, 3500); if (ir < 10) mirror(addQuarry, ix - ir * .35, iz + ir * .35, 2500); } // rich islands: worth a fleet
// gold, stone, berries and deer all over the land, so gatherers have to venture out (sometimes close to the enemy).
// Every spot is mirrored onto the other half, so both sides get the same chances.
{
  const spots = [], far = (x, z) => !nearBase(x, z, 24) && !nearBase(SIZE - x, SIZE - z, 24) && distToRoad(x, z) > 4 && Math.hypot(x - (SIZE - x), z - (SIZE - z)) > 16;
  for (const [kind, n, amt] of [['g', 10, 2200], ['s', 9, 1800], ['f', 12, 6], ['d', 6, 3]]) for (let k = 0, t = 0; k < n && t < 600; t++) {
    const x = rr(16, SIZE - 16), z = rr(16, SIZE - 16);
    if (!far(x, z) || !cellFree0(x | 0, z | 0) || !cellFree0(SIZE - x | 0, SIZE - z | 0) || heightAt(x, z) > 9) continue;
    if (spots.some(([a, b]) => Math.min(Math.hypot(x - a, z - b), Math.hypot(SIZE - x - a, SIZE - z - b)) < 20)) continue;
    spots.push([x, z]); k++;
    if (kind === 'g') mirror(addMine, x, z, amt); else if (kind === 's') mirror(addQuarry, x, z, amt);
    else if (kind === 'f') { berryPatch(x, z, amt); berryPatch(SIZE - x, SIZE - z, amt); } else mirror(addHerd, x, z, amt);
  }
}
for (const [gx, gz, gr] of groves) for (let k = 0; k < gr * gr * 1.7; k++) {
  const a = R() * TAU, d = Math.sqrt(R()) * gr, x = gx + Math.cos(a) * d, z = gz + Math.sin(a) * d;
  if (!nearBase(x, z, 13) && !nearBase(SIZE - x, SIZE - z, 13)) mirror(addTree, x, z);
}
for (let k = 0; k < MAP.scatter; k++) { const x = rr(6, SIZE - 6), z = rr(6, SIZE - 6); if (z > SIZE - x) continue; if (!nearBase(x, z, 14) && !nearBase(SIZE - x, SIZE - z, 14)) mirror(addTree, x, z); }
// fish shoals along the river (only fishing boats can catch them; they don't block boats)
for (const [px, pz, pr] of MAP.ponds) for (let k = 0; k < 2; k++) resources.push({ id: nextResId++, kind: 'res', rt: 'f', fish: true, x: px + (k ? .35 : -.35) * pr, z: pz + (k ? -.3 : .3) * pr, amt: 250, max: 250, r: 1.2, cells: [], alive: true });
if (MAP.river) for (const s0 of [40, 52, 72, 92, 108, 148, 164, 184, 204, 216]) { // s0 = x + z along the river (design units)
  const sv = s0 * K, dxz = -Math.SQRT2 * Math.sin((sv - SIZE) / K * .045) * 6 * K, x = (sv + dxz) / 2, z = (sv - dxz) / 2;
  resources.push({ id: nextResId++, kind: 'res', rt: 'f', fish: true, x, z, amt: 250, max: 250, r: 1.2, cells: [], alive: true });
}
// deer: a herd near each town, more roaming the wilds (mirrored so it's fair)
H(addHerd, 40, 92, 4); H(addHerd, 16, 86, 3); F(addHerd, 50, 72, 4); H(addHerd, 30, 120, 3); F(addHerd, 24, 58, 4); F(addHerd, 70, 112, 4); F(addHerd, 40, 32, 3);
// farm animals: a few cows and sheep grazing close to each town (an easy first meal)
H(addFarm, 15, 109.5, 'cow', 3); H(addFarm, 22.5, 113.5, 'sheep', 4); // behind the town, ~10 m from the middle of the (8 m wide) Town Hall, inside its sight
// bears: a few out in the wilds, well away from both towns (mirrored so it's fair)
for (let k = 0, t = 0; k < 4 && t < 900; t++) {
  const x = rr(20, SIZE - 20), z = rr(20, SIZE - 20);
  if (nearBase(x, z, 45) || nearBase(SIZE - x, SIZE - z, 45) || distToRoad(x, z) < 6 || heightAt(x, z) > 9 || !cellFree0(x | 0, z | 0) || !cellFree0(SIZE - x | 0, SIZE - z | 0)) continue;
  if (Math.hypot(x - (SIZE - x), z - (SIZE - z)) < 30 || animals.some(a => a.bear && Math.hypot(a.x - x, a.z - z) < 40)) continue;
  mirror(addBear, x, z); k++;
}
// wolf packs, wild boars and foxes out in the wilds (mirrored so it's fair); wolves keep well away from the towns
const wildSpot = (far, apart, kind) => {
  for (let t = 0; t < 900; t++) {
    const x = rr(20, SIZE - 20), z = rr(20, SIZE - 20);
    if (nearBase(x, z, far) || nearBase(SIZE - x, SIZE - z, far) || distToRoad(x, z) < 5 || heightAt(x, z) > 9 || !cellFree0(x | 0, z | 0) || !cellFree0(SIZE - x | 0, SIZE - z | 0)) continue;
    if (Math.hypot(x - (SIZE - x), z - (SIZE - z)) < 24 || animals.some(a => a.sp === kind && Math.hypot(a.x - x, a.z - z) < apart)) continue;
    return [x, z];
  }
  return null;
};
for (let k = 0; k < 2; k++) { const p = wildSpot(50, 45, 'wolf'); if (p) for (let i = 0; i < 3; i++) mirror(addBear, p[0] + (i - 1) * 1.6, p[1] + (i % 2) * 1.4, 'wolf'); }
for (let k = 0; k < 3; k++) { const p = wildSpot(32, 30, 'boar'); if (p) mirror(addBear, p[0], p[1], 'boar'); }
for (let k = 0; k < 4; k++) { const p = wildSpot(22, 25, 'fox'); if (p) mirror(addFox, p[0], p[1]); }
/** Old runestones standing out in the wilds (scenery only: main.js draws them if the models are there). [x, z, yaw, variant] */
export const RUNESTONES = [];
for (let k = 0, t = 0; k < 7 && t < 700; t++) {
  const x = rr(18, SIZE - 18), z = rr(18, SIZE - 18), yaw = rr(0, TAU), v = k % 3;
  if (nearBase(x, z, 26) || nearBase(SIZE - x, SIZE - z, 26) || distToRoad(x, z) < 4 || heightAt(x, z) < WL + .8 || heightAt(x, z) > 9) continue;
  if (!cellFree0(x | 0, z | 0) || !cellFree0(SIZE - x | 0, SIZE - z | 0) || RUNESTONES.some(([a, b]) => Math.hypot(a - x, b - z) < 22)) continue;
  RUNESTONES.push([x, z, yaw, v], [SIZE - x, SIZE - z, yaw + Math.PI, v]); k++;
}
if (MAP.sea) for (let k = 0, t = 0; k < 16 && t < 800; t++) { // fish all over the sea
  const x = rr(20, SIZE - 20), z = rr(20, SIZE - 20); if (heightAt(x, z) > WL - 1.4 || heightAt(SIZE - x, SIZE - z) > WL - 1.4) continue;
  if (resources.some(r => r.fish && Math.hypot(r.x - x, r.z - z) < 14)) continue; k++;
  for (const [fx, fz] of [[x, z], [SIZE - x, SIZE - z]]) resources.push({ id: nextResId++, kind: 'res', rt: 'f', fish: true, x: fx, z: fz, amt: 300, max: 300, r: 1.2, cells: [], alive: true });
}
for (const r of resources) r.y = r.fish ? WL : heightAt(r.x, r.z);
/** Deer graze and wander; a hunted deer bolts away from the hunter. Dead deer lie still until eaten.
 *  Bears amble about; an angry bear (a.angry = the unit it is after) charges, but gives up once dragged far from home. */
export function updateAnimals(dt, t) {
  for (const a of animals) {
    if (!a.alive || a.hp <= 0) continue;
    if (a.bear && a.angry) {
      const e = a.angry;
      if (!e.alive || e.boarded || Math.hypot(a.x - a.hx, a.z - a.hz) > BEASTS[a.sp || 'bear'].calm) { a.angry = null; a.tx = a.hx; a.tz = a.hz; a.wT = 6; a.calmT = t + 6; }
      else { a.tx = e.x; a.tz = e.z; }
    }
    // wander: rest a while, pick a spot nearby, walk there (turning smoothly), rest again; flee, charge or head home when needed
    const fleeing = a.fleeT > t, charging = a.bear && a.angry, homing = a.bear && a.calmT > t;
    const W = a.bear && BEASTS[a.sp || 'bear'], fox = a.sp === 'fox';
    const sp = charging ? W.run : homing ? 2.2 : fleeing ? (a.farm ? 2.4 : fox ? 9 : 8) : W ? W.walk : a.farm ? .6 : fox ? 1.4 : 1.3;
    if (!fleeing && !charging && !homing && !a.going && (a.wT -= dt) <= 0) {
      const ang = Math.random() * TAU, d = 1.5 + Math.random() * (W ? W.roam : a.farm ? 2.5 : fox ? 6 : 4);
      a.tx = a.hx + Math.cos(ang) * d; a.tz = a.hz + Math.sin(ang) * d; a.going = true; a.goT = 12;
    }
    const dx = a.tx - a.x, dz = a.tz - a.z, l = Math.hypot(dx, dz), stop = charging ? 1.5 : .3, active = fleeing || charging || homing || a.going;
    if (active && l > stop) {
      const diff = angDiff(a.yaw, Math.atan2(dx, dz)), turn = (charging || fleeing ? 7 : a.bear ? 1.8 : 2.4) * dt;
      a.yaw += clamp(diff, -turn, turn);
      const k = .2 + .8 * Math.max(0, Math.cos(diff)), step = sp * k * dt, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw); // slow down while turning sharply
      const nx = a.x + fx * step, nz = a.z + fz * step;
      const crops = a.farm && !fleeing && blocked[cidx(nx, nz)] === 7 && blocked[cidx(a.x, a.z)] !== 7; // cows and sheep keep out of the fields
      if (cellWalk(nx | 0, nz | 0) && !crops) { a.x = nx; a.z = nz; a.moving = true; a.spd = sp * k; }
      else if (charging && cellWalk(nx | 0, a.z | 0)) { a.x = nx; a.moving = true; } else if (charging && cellWalk(a.x | 0, nz | 0)) { a.z = nz; a.moving = true; } // a charging bear slides round trees
      else if (charging) { const s = Math.sign(Math.sin(t * .7 + a.id)) || 1, px = a.x - fz * s * step, pz = a.z + fx * s * step; if (cellWalk(px | 0, pz | 0)) { a.x = px; a.z = pz; a.moving = true; } }
      else { a.going = false; a.wT = .5 + Math.random() * 1.5; a.tx = a.x; a.tz = a.z; a.moving = false; } // something in the way: pause, then try another way
      if (a.going && (a.goT -= dt) <= 0) a.going = false;
    } else {
      a.moving = false;
      if (a.going) { a.going = false; a.wT = 3 + Math.random() * (a.farm ? 9 : 6); } // arrived: graze a while
      if (charging && l > .01) { const diff = angDiff(a.yaw, Math.atan2(dx, dz)), turn = 7 * dt; a.yaw += clamp(diff, -turn, turn); } // face the one it's mauling
    }
    a.y = heightAt(a.x, a.z);
  }
}
/** Hit a deer (hunting). Returns true when it falls. */
export function hurtAnimal(a, dmg, from, t) {
  if (a.hp <= 0) return false; a.hp -= dmg; a.hurtAt = t; // main.js plays its cry
  if (a.hp <= 0) { a.hp = 0; a.moving = false; a.deadAt = t; return true; }
  if (a.bear) { if (from?.kind === 'unit' && from.alive && !from.d?.ship) { a.angry = from; packJoin(a, from); } return false; } // bears, wolves and boars turn on the hunter
  if (a.farm !== 'sheep' && a.sp !== 'fox' && from?.kind === 'unit' && from.alive && Math.hypot(a.x - from.x, a.z - from.z) < 2.6) a.kick = from; // an elk or cow lashes out at whoever hits it up close (Game.bears), then runs
  const run = a.farm ? 3 : 10, dx = a.x - from.x, dz = a.z - from.z, l = Math.hypot(dx, dz) || 1; a.tx = a.x + dx / l * run; a.tz = a.z + dz / l * run; a.fleeT = t + (a.farm ? 1.3 : 2.2); return false;
}

// ---------------- terrain mesh ----------------
// Each vertex gets blend weights for 4 ground textures (grass, dirt, rock, sand) plus a colour tint.
let FOREST = null; // how wooded each terrain vertex is (0..1): the floor under trees is shaded and littered with needles/leaves
function forestDensity() {
  const f = new Float32Array(HN * HN);
  for (const t of resources) {
    if (t.rt !== 'w') continue;
    for (let j = Math.max(0, (t.z | 0) - 3); j <= Math.min(HN - 1, (t.z | 0) + 4); j++) for (let i = Math.max(0, (t.x | 0) - 3); i <= Math.min(HN - 1, (t.x | 0) + 4); i++) {
      const d = Math.hypot(i - t.x, j - t.z); if (d < 3.2) f[j * HN + i] += (1 - d / 3.2) * .55;
    }
  }
  for (let k = 0; k < f.length; k++) f[k] = smooth(clamp(f[k], 0, 1));
  return f;
}
function groundMix(i, j) {
  const h = hgt[j * HN + i];
  const sl = Math.hypot(hgt[j * HN + Math.min(i + 1, HN - 1)] - hgt[j * HN + Math.max(i - 1, 0)], hgt[Math.min(j + 1, HN - 1) * HN + i] - hgt[Math.max(j - 1, 0) * HN + i]) / 2;
  const n = fbm(i * .07, j * .07, 3), n2 = vnoise(i * .4, j * .4);
  let g = 1, d = 0, r = 0, s = 0;
  const dry = smooth(clamp((fbm(i * .03 + 50, j * .03) - .5) * 3, 0, 1)) * .35;
  d = Math.max(d, dry * (.5 + .5 * n2));
  const rd = distToRoad(i, j); if (rd < 2.8) d = Math.max(d, smooth(clamp((2.8 - rd) / 1.4, 0, 1)) * (.8 + .2 * n2));
  for (const bs of BASES) { const dd = Math.hypot(i - bs.x, j - bs.z); if (dd < 9) d = Math.max(d, smooth(clamp((9 - dd) / 4, 0, 1)) * .6 * (.6 + .4 * n2)); }
  const fo = FOREST ? FOREST[j * HN + i] : 0; if (fo > 0) d = Math.max(d, fo * (.55 + .3 * n2));
  if (h < WL + .9) s = clamp((WL + .9 - h) / .7, 0, 1);
  if (sl > .45) r = clamp((sl - .45) / .45, 0, 1);
  if (h > 9) r = Math.max(r, clamp((h - 9) / 3, 0, 1));
  g = Math.max(0, 1 - d - r - s); const tot = g + d + r + s || 1;
  const tint = (.86 + .24 * n) * (1 - fo * .4), snow = h > 12.5 ? clamp((h - 12.5) / 3, 0, 1) : 0;
  return { w: [g / tot, d / tot, r / tot, s / tot], tint: [tint * (1 + snow * 1.3), tint * (1 + snow * 1.35), tint * (1 + snow * 1.5)] };
}
const AVG = [[86, 100, 46], [118, 94, 66], [120, 116, 110], [186, 170, 132]];
export function buildTerrain(Q, tex) {
  FOREST = forestDensity();
  const pos = new Float32Array(HN * HN * 3), col = new Float32Array(HN * HN * 3), spl = new Float32Array(HN * HN * 4), fst = new Float32Array(HN * HN);
  const leaves = !!(tex.photo && tex.leaves && M.pbr); // fallen leaves and twigs under the trees (Poly Haven forest_leaves_02)
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
    const k = j * HN + i; pos[k * 3] = i; pos[k * 3 + 1] = hgt[k]; pos[k * 3 + 2] = j;
    const { w, tint } = groundMix(i, j);
    col[k * 3] = tint[0]; col[k * 3 + 1] = tint[1]; col[k * 3 + 2] = tint[2];
    spl.set(w, k * 4);
    if (leaves && FOREST[k] > 0) fst[k] = FOREST[k] * clamp((distToRoad(i, j) - 1.6) / 1.6, 0, 1); // roads through the woods stay bare earth
  }
  const idx = new Uint32Array(SIZE * SIZE * 6); let p = 0;
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const a = j * HN + i, b = a + 1, cc = a + HN, d = cc + 1;
    idx[p++] = a; idx[p++] = cc; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('splat', new THREE.BufferAttribute(spl, 4));
  if (leaves) geo.setAttribute('forest', new THREE.BufferAttribute(fst, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeVertexNormals();
  const mat = M.pbr ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .96, metalness: 0 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  mat.defines = { ...mat.defines, FOW_LAND: '', FOW_RELIEF: '', FOW_RIM: 'fowRim(vFowW)' }; // unexplored: an old map lies over it, spot by spot; in hero view its cliffs are pale shapes (fow.js)
  const bump = !!(tex.photo && tex.grassN && M.pbr); // ground normal maps (Medium/High): pebbles, cracks and tufts catch the sun
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { tG: { value: tex.grass }, tD: { value: tex.dirt }, tR: { value: tex.rock }, tS: { value: tex.sand }, tCloud: CLOUDS, uTime: U.time });
    if (leaves) sh.uniforms.tL = { value: tex.leaves };
    if (bump) Object.assign(sh.uniforms, { tGN: { value: tex.grassN }, tDN: { value: tex.dirtN }, tRN: { value: tex.rockN }, tSN: { value: tex.sandN } });
    sh.vertexShader = (leaves ? 'attribute float forest; varying float vFo;\n' : '') + 'attribute vec4 splat; varying vec4 vSplat; varying vec2 vXZ;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSplat = splat; vXZ = position.xz;' + (leaves ? ' vFo = forest;' : ''));
    sh.fragmentShader = (leaves ? '#define BF_LEAVES\nuniform sampler2D tL; varying float vFo;\n' : '') + (bump ? '#define BF_BUMP\nuniform sampler2D tGN, tDN, tRN, tSN;\n' : '') + 'uniform sampler2D tG, tD, tR, tS, tCloud; uniform float uTime; varying vec4 vSplat; varying vec2 vXZ;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      ${tex.photo ? `
      vec2 r2 = vec2(vXZ.y, -vXZ.x);
      vec3 gN = texture2D(tG, vXZ * 0.13).rgb, dN = texture2D(tD, vXZ * 0.32).rgb, rN = texture2D(tR, vXZ * 0.085).rgb, sN = texture2D(tS, vXZ * 0.25).rgb;
      vec3 cg = mix(gN, texture2D(tG, r2 * 0.047 + 0.37).rgb, 0.45) * vec3(0.72, 0.96, 0.6);
      vec3 cd = mix(dN, texture2D(tD, r2 * 0.11 + 0.2).rgb, 0.35) * mix(vec3(1.35, 1.24, 1.05), vec3(2.05, 1.8, 1.45), smoothstep(0.45, 0.95, vSplat.y)); // dry earth, trodden pale in the middle of the road (the photo is of dark, wet soil)
      vec3 cr = mix(rN, texture2D(tR, r2 * 0.031 + 0.5).rgb, 0.4) * vec3(0.78, 0.78, 0.84);
      vec3 cs = mix(sN, texture2D(tS, r2 * 0.09).rgb, 0.3) * mix(vec3(1.02, 0.94, 0.78), vec3(1.34, 1.18, 0.9), smoothstep(0.3, 0.7, texture2D(tCloud, vXZ * 0.021 + 0.7).r)); // warm sand, damp and dry
      // height blending: where two grounds meet, the higher detail (stones, tufts) shows through instead of a blurry fade
      const vec3 LUM = vec3(0.3, 0.55, 0.15);
      vec4 sw = vSplat + vec4(dot(gN, LUM), dot(dN, LUM), dot(rN, LUM), dot(sN, LUM)) * 0.55;
      float swm = max(max(sw.x, sw.y), max(sw.z, sw.w));
      vec4 bw = max(sw - swm + 0.22, 0.0) * step(0.002, vSplat); bw /= max(dot(bw, vec4(1.0)), 1e-4);
      // big meadow patches (tens of metres): lush dark green in places, sun-dried olive/straw in others, so the grass never looks tiled
      float meadow = smoothstep(0.25, 0.75, texture2D(tCloud, r2 * 0.0042 + 0.31).r);
      cg *= mix(vec3(0.86, 1.0, 0.82), vec3(1.14, 1.06, 0.74), meadow);
      // close to the camera, a finer copy of the grass adds crisp blades and clover instead of a soft smear
      float nearK = 1.0 - smoothstep(6.0, 28.0, length(vViewPosition));
      if (nearK > 0.0) { float mL = dot(textureLod(tG, vec2(0.5), 12.0).rgb, LUM); float fL = dot(texture2D(tG, r2 * 0.57 + 0.13).rgb, LUM);
        cg *= mix(1.0, clamp(fL / max(mL, 0.03), 0.55, 1.5), 0.45 * nearK); }
      vec3 ground = cg * bw.x + cd * bw.y + cr * bw.z + cs * bw.w;
      #ifdef BF_LEAVES
      float fo = smoothstep(0.1, 0.55, vFo) * (1.0 - bw.z - bw.w); // leaf litter under the trees, not on bare rock or sand
      if (fo > 0.0) ground = mix(ground, mix(texture2D(tL, vXZ * 0.23).rgb, texture2D(tL, r2 * 0.071 + 0.4).rgb, 0.3) * vec3(1.12, 1.08, 0.95), fo * 0.9);
      #endif
      diffuseColor.rgb *= ground * 1.4;
      float cloudSh = texture2D(tCloud, vXZ * 0.0075 + vec2(uTime * 0.0035, uTime * 0.0018) * 0.9).r; diffuseColor.rgb *= 1.0 - 0.3 * smoothstep(0.5, 0.75, cloudSh); // cloud shadows` : `
      vec2 u1 = vXZ * 0.3, u2 = vec2(vXZ.y, -vXZ.x) * 0.083 + 0.37;
      vec3 cg = mix(texture2D(tG, u1).rgb, texture2D(tG, u2).rgb, 0.4);
      vec3 cd = mix(texture2D(tD, u1 * 0.9).rgb, texture2D(tD, u2).rgb, 0.35);
      vec3 cr = mix(texture2D(tR, u1 * 0.5).rgb, texture2D(tR, u2).rgb, 0.4);
      vec3 cs = texture2D(tS, u1).rgb;
      float macro = 0.6 + 0.4 * texture2D(tG, vXZ * 0.013).g / 0.13;
      vec3 ground = cg * vSplat.x + cd * vSplat.y + cr * vSplat.z + cs * vSplat.w;
      diffuseColor.rgb *= ground * clamp(macro, 0.75, 1.25) * 1.9;`}`);
    // earth and grass hardly shine: the sky mirrored in them turned every shaded road navy blue
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor *= 0.25; material.specularF90 = 0.25;');
    if (bump) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { // ground bumps: the normal maps use the same tiling as the near colour layers; tangents run along world x and z
        vec3 nG = texture2D(tGN, vXZ * 0.13).xyz * 2.0 - 1.0, nD = texture2D(tDN, vXZ * 0.32).xyz * 2.0 - 1.0;
        vec3 nR = texture2D(tRN, vXZ * 0.085).xyz * 2.0 - 1.0, nS = texture2D(tSN, vXZ * 0.25).xyz * 2.0 - 1.0;
        vec3 tn = nG * bw.x + nD * bw.y + nR * bw.z + nS * bw.w; tn.xy *= 1.35; tn = normalize(tn);
        vec3 tX = (viewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz, tZ = (viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
        tX = normalize(tX - normal * dot(normal, tX)); tZ = normalize(tZ - normal * dot(normal, tZ) - tX * dot(tX, tZ));
        normal = normalize(tX * tn.x + tZ * tn.y + normal * tn.z);
      }`);
  };
  mat.customProgramCacheKey = () => 'terrain' + !!tex.photo + bump + leaves;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true; mesh.name = 'terrain';
  return mesh;
}
export function minimapColors() {
  const out = new Uint8ClampedArray(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, h = heightAt(i + .5, j + .5);
    if (h < WL) { out[k] = 52; out[k + 1] = 92; out[k + 2] = 118; }
    else { const { w, tint } = groundMix(i, j); for (let c = 0; c < 3; c++) out[k + c] = (AVG[0][c] * w[0] + AVG[1][c] * w[1] + AVG[2][c] * w[2] + AVG[3][c] * w[3]) * Math.min(tint[c], 1.8); }
    if (blocked[j * N + i] === 2) { out[k] = 34; out[k + 1] = 58; out[k + 2] = 30; }
    out[k + 3] = 255;
  }
  return out;
}

// ---------------- water ----------------
function waterNormals() {
  // ripples from tiling fractal noise (no visible stripes or repeats)
  const s = 256, h = tileFbm(s, 6, 5, 77), cv = document.createElement('canvas'); cv.width = cv.height = s;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(s, s), H = (x, y) => h[((y + s) % s) * s + ((x + s) % s)];
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1), k = (y * s + x) * 4;
    const nx = -dx * 9, ny = -dy * 9, l = Math.hypot(nx, ny, 1);
    img.data[k] = (nx / l * .5 + .5) * 255; img.data[k + 1] = (ny / l * .5 + .5) * 255; img.data[k + 2] = (1 / l * .5 + .5) * 255; img.data[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const WAKES = 12;
export function buildWater(Q) {
  const geo = new THREE.PlaneGeometry(SIZE * 4, SIZE * 4); geo.rotateX(-Math.PI / 2);
  const nm = waterNormals(); nm.repeat.set(1, 1);
  // how deep the water is at each cell (for shallow/deep colour and shoreline foam)
  const dd = new Uint8Array(N * N);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) dd[z * N + x] = clamp((WL - heightAt(x + .5, z + .5)) / 3, 0, 1) * 255;
  const depthTex = new THREE.DataTexture(dd, N, N, THREE.RedFormat, THREE.UnsignedByteType);
  depthTex.magFilter = depthTex.minFilter = THREE.LinearFilter; depthTex.needsUpdate = true; U.depth.value = depthTex;
  const uniforms = {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uTime: U.time, tNormal: { value: nm }, tDepth: { value: depthTex }, tReflect: { value: null }, uReflect: { value: 0 }, uTexMat: { value: new THREE.Matrix4() },
    top: SKY.top, mid: SKY.mid, bot: SKY.bot, sunDir: SKY.sun, sunCol: { value: new THREE.Color(0xfff0d0) },
    // boat wakes: per moving ship (x, z, forward x, forward z) and (speed, length, half-width, 0)
    uWA: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uWB: { value: Array.from({ length: WAKES }, () => new THREE.Vector4()) }, uWN: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, fog: true, depthWrite: false, defines: { FOW_LAND: '', FOW_RIM: 'rim' },
    vertexShader: `uniform mat4 uTexMat; varying vec3 vWP; varying vec4 vRefl;
      #include <fog_pars_vertex>
      void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vWP = wp.xyz; vRefl = uTexMat * wp;
        vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uReflect; uniform sampler2D tNormal, tDepth, tReflect; uniform vec3 top, mid, bot, sunDir, sunCol;
      uniform vec4 uWA[${WAKES}], uWB[${WAKES}]; uniform int uWN;
      varying vec3 vWP; varying vec4 vRefl;
      #include <common>
      #include <fog_pars_fragment>
      vec3 sky(vec3 d) { float y = d.y; vec3 c = mix(mid, top, pow(clamp(y * 1.6, 0.0, 1.0), .8)); return mix(bot, c, smoothstep(-0.02, 0.18, y)); }
      void main() {
        vec2 p = vWP.xz;
        vec2 n1 = texture2D(tNormal, p * 0.045 + vec2(uTime * 0.010, uTime * 0.007)).xy * 2.0 - 1.0;
        vec2 n2 = texture2D(tNormal, p * 0.13 + vec2(-uTime * 0.016, uTime * 0.012)).xy * 2.0 - 1.0;
        vec2 n3 = texture2D(tNormal, p * 0.41 + vec2(uTime * 0.03, -uTime * 0.022)).xy * 2.0 - 1.0;
        vec2 nxy = n1 * 0.5 + n2 * 0.35 + n3 * 0.22;
        vec3 V = cameraPosition - vWP; float far = length(V); V /= far; far = smoothstep(8.0, 80.0, far);
        float day = clamp(dot(mid, vec3(0.55)) + 0.12, 0.3, 1.0); // how light it is (the water has no colour of its own at night)
        vec3 N = normalize(vec3(nxy.x, 1.0 / mix(0.5, 0.16, far), nxy.y)); // (far away the small waves blend into an even sheet)
        float fres = 0.02 + 0.98 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float ry = R.y + 0.05 + (n2.x + n3.y) * 0.03; // the hills all round stand in the water as a dark band below the reflected sky
        vec3 refl = mix(vec3(0.07, 0.1, 0.055) * day, sky(normalize(R + vec3(0.0, 0.1, 0.0))), smoothstep(0.0, 0.34, ry));
        if (uReflect > 0.5) { vec4 rp = vRefl; rp.xy += nxy * 0.03 * rp.w; refl = texture2DProj(tReflect, rp).rgb; }
        float sd = max(dot(R, sunDir), 0.0);
        vec3 glint = sunCol * (pow(sd, 700.0) * 8.0 + pow(sd, 80.0) * 0.3);
        // sun sparkle: tiny wavelets catch the sun as glittering points (bloom makes them glow)
        vec2 n4 = texture2D(tNormal, p * 1.35 + vec2(uTime * 0.05, -uTime * 0.04)).xy * 2.0 - 1.0;
        vec3 N2 = normalize(vec3((nxy.x + n4.x) * 0.9, 1.0, (nxy.y + n4.y) * 0.9));
        glint += sunCol * pow(max(dot(reflect(-V, N2), sunDir), 0.0), 1400.0) * 26.0 * smoothstep(0.0, 0.15, sunDir.y);
        vec2 duv = vWP.xz / ${SIZE.toFixed(1)};
        float inside = min(min(p.x, p.y), min(${SIZE.toFixed(1)} - p.x, ${SIZE.toFixed(1)} - p.y)), depth = texture2D(tDepth, clamp(duv, 0.002, 0.998)).r, bank = depth; // (metres inside the border of the map)
        if (inside < 0.0) depth = mix(max(depth, 0.35), 1.0, smoothstep(0.0, 30.0, -inside)); // a river runs on beyond it and gets deeper
        vec3 shallow = vec3(0.1, 0.27, 0.22), teal = vec3(0.018, 0.1, 0.115), deep = vec3(0.008, 0.045, 0.08);
        float big = texture2D(tNormal, p * 0.011 + uTime * 0.0006).x - 0.5; // wide patches of greener and bluer water
        vec3 body = mix(mix(shallow, teal, smoothstep(0.0, 0.34, depth)), deep, clamp(smoothstep(0.25, 1.0, depth) + big * 0.9, 0.0, 1.0));
        // from above: the sides of the waves that face the sun are lighter, and here and there a crest breaks white
        float lit = dot(n1 * 0.45 + n2 * 0.5 + n3 * 0.35, normalize(sunDir.xz + 1e-4)); body *= 1.0 + clamp(lit, -0.6, 0.9) * 0.9;
        float crest = smoothstep(0.5, 0.78, n2.x * 0.5 + n1.y * 0.45 + n3.y * 0.3) * smoothstep(0.35, 0.9, depth) * (1.0 - far * 0.5); body += vec3(0.16, 0.2, 0.19) * crest;
        body *= day;
        // clear shallows: rippling light on the bottom (caustics) where the water is only knee-deep
        vec2 cp = p * 0.9 + nxy * 0.6;
        float caus = (0.5 + 0.5 * sin(cp.x * 3.1 + sin(cp.y * 2.3 + uTime * 0.9) * 1.6 + uTime * 0.7)) * (0.5 + 0.5 * sin(cp.y * 2.9 + sin(cp.x * 2.1 - uTime * 0.8) * 1.6 - uTime * 0.6));
        body += vec3(0.45, 0.55, 0.4) * pow(caus, 3.0) * 0.32 * smoothstep(0.0, 0.03, depth) * (1.0 - smoothstep(0.08, 0.3, depth));
        vec3 col = mix(body, refl, fres) + glint;
        // boat wakes: foamy churn straight behind the hull and two arms spreading in a V (about 20 degrees each side)
        float wake = 0.0;
        for (int i = 0; i < ${WAKES}; i++) {
          if (i >= uWN) break;
          vec4 a = uWA[i], b = uWB[i]; vec2 rel = p - a.xy;
          float s = -dot(rel, a.zw), d = dot(rel, vec2(a.w, -a.z)), len = b.y;
          if (s < -b.z * 2.5 || s > len) continue;
          float fade = 1.0 - clamp(s / len, 0.0, 1.0), k = clamp(b.x / 2.0, 0.0, 1.0);
          float churn = smoothstep(b.z * 0.8 + max(s, 0.0) * 0.05, 0.0, abs(d)) * step(0.0, s) * fade * fade;
          float arm = abs(abs(d) - b.z - max(s, 0.0) * 0.36);
          float arms = smoothstep(0.18 + s * 0.03, 0.0, arm) * fade * fade * smoothstep(-b.z * 2.5, 0.0, s);
          wake = max(wake, (churn * 0.8 + arms * fade * 0.5) * k);
        }
        wake *= smoothstep(0.35, 0.85, 0.5 + 0.5 * n3.y + 0.3 * n2.x + 0.2 * n4.x); // broken up into patches of foam
        col = mix(col, vec3(0.86, 0.9, 0.88) * mix(0.35, 1.0, day), clamp(wake, 0.0, 1.0) * 0.85);
        // foam that laps at the shore
        float wave = sin(uTime * 1.3 - depth * 90.0 + nxy.x * 4.0) * 0.5 + 0.5;
        float foam = smoothstep(0.07, 0.0, depth) * smoothstep(0.35, 0.95, wave * (0.6 + 0.5 * n3.y + 0.4));
        col = mix(col, vec3(0.78, 0.8, 0.78) * mix(0.3, 1.0, day), clamp(foam, 0.0, 1.0) * 0.75);
        float alpha = mix(0.32, 0.97, smoothstep(0.0, 0.3, depth));
        alpha = max(alpha, fres * 0.95); alpha = max(alpha, foam * 0.8); alpha = max(alpha, wake * 0.9);
        // round the edge of the world there is only the old map (fow.js): at once where hills stand along the border, little by little where a river runs out
        float rim = inside < 16.0 ? (1.0 - fowK.y) * max((1.0 - smoothstep(0.0, 0.012, bank)) * smoothstep(16.0, 14.0, inside), smoothstep(-5.0, 15.0, -inside)) : 0.0;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat); m.position.set(SIZE / 2, WL, SIZE / 2); m.renderOrder = 1;
  // High quality: real mirror reflections of the trees, hills and units (rendered at half resolution)
  if (Q.reflect) {
    const rt = new THREE.WebGLRenderTarget(256, 256, { type: THREE.HalfFloatType }), cam = new THREE.PerspectiveCamera();
    const clip = new THREE.Plane(), near = new THREE.Vector4(), q = new THREE.Vector4(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    uniforms.tReflect.value = rt.texture; uniforms.uReflect.value = 1;
    m.userData.reflect = (renderer, scene, camera, fogCam) => {
      const k = Q.ultra ? .75 : .5, w = Math.max(1, renderer.domElement.width * k | 0), h = Math.max(1, renderer.domElement.height * k | 0); // half resolution (Ultra: three quarters)
      if (rt.width !== w || rt.height !== h) rt.setSize(w, h);
      camera.updateMatrixWorld();
      const cp = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      if (cp.y < WL + .05) return;
      const dir = new THREE.Vector3(0, 0, -1).transformDirection(camera.matrixWorld), up = new THREE.Vector3(0, 1, 0).transformDirection(camera.matrixWorld);
      cam.position.set(cp.x, 2 * WL - cp.y, cp.z); cam.up.set(up.x, -up.y, up.z);
      cam.lookAt(cam.position.x + dir.x, cam.position.y - dir.y, cam.position.z + dir.z);
      cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
      cam.layers.set(0); cam.updateMatrixWorld(); fogCam?.value.copy(cam.matrixWorld); // (the fog of war works out places on the map from the camera that draws)
      uniforms.uTexMat.value.copy(bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
      // what is under the water must not show: tilt this camera's near plane onto the water (Lengyel's oblique projection). A clipping plane would do it too, but then every material needs a second shader
      clip.normal.set(0, 1, 0); clip.constant = .02 - WL; clip.applyMatrix4(cam.matrixWorldInverse); near.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant);
      const e = cam.projectionMatrix.elements; q.set((Math.sign(near.x) + e[8]) / e[0], (Math.sign(near.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); near.multiplyScalar(2 / near.dot(q));
      e[2] = near.x; e[6] = near.y; e[10] = near.z + 1; e[14] = near.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const prevT = renderer.getRenderTarget();
      m.visible = false; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
      renderer.setRenderTarget(prevT); m.visible = true;
    };
  }
  /** ships: [{ x, z, yaw, spd, len }] of the moving ones (nearest to the camera first) */
  m.userData.update = (t, ships) => {
    const n = Math.min(WAKES, ships?.length || 0); uniforms.uWN.value = n;
    for (let i = 0; i < n; i++) { const sh = ships[i]; uniforms.uWA.value[i].set(sh.x, sh.z, Math.sin(sh.yaw), Math.cos(sh.yaw)); uniforms.uWB.value[i].set(sh.spd, 2 + sh.len * .75 + sh.spd * 1.3, .2 + sh.len * .07, 0); }
  };
  return m;
}

// ---------------- sky ----------------
export const SKY = { top: { value: new THREE.Color(0x3d78c4) }, mid: { value: new THREE.Color(0x9cc3e6) }, bot: { value: new THREE.Color(0xdfe6e3) }, sun: { value: new THREE.Vector3(-.5, .62, .35).normalize() }, glow: { value: new THREE.Color(1, .9, .7) }, dim: { value: 1 }, tCloud: CLOUDS, uTime: U.time };
export function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: SKY,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position.z = gl_Position.w; }',
    fragmentShader: `uniform vec3 top, mid, bot, sun, glow; uniform float dim; uniform sampler2D tCloud; uniform float uTime; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float y = d.y; vec3 c = y > 0.0 ? mix(mid, top, pow(clamp(y*1.6,0.0,1.0), .8)) : bot;
        c = mix(bot, c, smoothstep(-0.02, 0.18, y));
        float s = max(dot(d, sun), 0.0), night = 1.0 - smoothstep(0.08, 0.32, dot(mid, vec3(0.55))); c += glow * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * .25) * (1.0 - night * 0.85);
        if (night > 0.01 && y > 0.0) { // stars and the moon
          vec3 q = d * 85.0, k = floor(q), h = fract(k * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yxz + 33.33); float r = fract((h.x + h.y) * h.z), r2 = fract(r * 91.7);
          c += vec3(0.8, 0.88, 1.0) * step(0.965, r) * smoothstep(0.2 + r2 * 0.12, 0.03, length(fract(q) - 0.5)) * (0.35 + 0.65 * r2) * (0.75 + 0.25 * sin(uTime * (1.0 + r2 * 3.0) + r * 60.0)) * night * smoothstep(0.02, 0.3, y);
          float disc = smoothstep(0.99925, 0.99945, s); c = mix(c, vec3(0.95, 0.97, 1.0) * (0.82 + 0.18 * sin(d.x * 170.0) * sin(d.z * 140.0 + 1.0)), disc * night);
        }
        // drifting clouds projected on a high dome, lit from the sun side
        if (y > 0.0) {
          vec2 uv = d.xz / (y + 0.12) * 0.32 + vec2(uTime * 0.0035, uTime * 0.0018);
          float n = texture2D(tCloud, uv).r * 0.65 + texture2D(tCloud, uv * 2.7 + 0.3).r * 0.35;
          float cl = smoothstep(0.48, 0.78, n) * smoothstep(0.0, 0.25, y);
          vec3 cc = mix(vec3(0.62, 0.66, 0.72), vec3(1.05, 1.02, 0.98), smoothstep(0.5, 0.95, n) * 0.6 + pow(s, 4.0) * 0.4);
          cc *= mix(vec3(1.0), glow, 0.42) * mix(1.0, 0.16, night); cc += glow * pow(s, 9.0) * 0.4 * night; // (warm at dawn and dusk, dark at night with a silver edge round the moon)
          c = mix(c, cc * dim, cl * 0.9);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(320, 24, 12), mat);
  m.frustumCulled = false; m.renderOrder = -1; m.position.set(SIZE / 2, 0, SIZE / 2); // the camera always stays inside the dome
  return m;
}

// ---------------- distant mountains (so the world doesn't end at the map edge) ----------------
export const buildDistant = scene => buildPeaks(scene, SIZE, SKY, mulberry32(31));

// ---------------- bridge & fish ----------------
export const buildBridge = (scene, shadows) => stoneBridge(scene, shadows, { x: BRIDGE.x, z: BRIDGE.z, wl: WL, deck: u => bridgeAt(BRIDGE.x + u * Math.SQRT1_2, BRIDGE.z - u * Math.SQRT1_2) });
const fishGeo = new THREE.SphereGeometry(.12, 8, 6).scale(.7, .5, 2.2);
export function buildFish(scene) {
  shoals = resources.filter(r => r.fish); if (!shoals.length) return;
  fishMesh = new THREE.InstancedMesh(fishGeo, new THREE.MeshStandardMaterial({ color: 0x3a4a4a, roughness: .4, metalness: .3 }), shoals.length * 5); fishMesh.frustumCulled = false; scene.add(fishMesh);
}
let shoals = [], fishMesh = null; const _fm = new THREE.Matrix4();
export function updateFish(t) { // five fish circle in every shoal; all that are on screen are drawn in one go
  let n = 0;
  for (const r of shoals) if (r.alive && sees(r.x, WL, r.z, 5)) for (let i = 0; i < 5; i++) {
    const p = i * 1.26, rad = .4 + i * .15, a = p + t * (.6 + rad * .3), rr = rad * (r.amt / r.max * .5 + .5);
    fishMesh.setMatrixAt(n++, _fm.makeRotationY(-a).setPosition(r.x + Math.cos(a) * rr, WL - .18 + Math.sin(t * 2 + p) * .04, r.z + Math.sin(a) * rr));
  }
  if (fishMesh) { fishMesh.count = n; fishMesh.visible = n > 0; fishMesh.instanceMatrix.needsUpdate = n > 0; }
}

// ---------------- trees, berries, gold, decor ----------------
function pineGeo(seed, hi) {
  const b = new Builder(), r = mulberry32(seed);
  b.add(P.cyl(.045, .17, 4.6, 8), 0x4a3424, 0, 2.3, 0);
  const tiers = 9;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = 1.1 + k * 3.5, rad = 1.35 * (1 - k * .8) + .1, h = .85 - k * .25;
    const g = P.cone(rad, h, hi ? 14 : 9, hi ? 2 : 1, true);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) { // ragged, drooping branch tips
      const x = pos.getX(i), yy = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x), rim = (yy + h / 2) / h;
      const spike = 1 + .22 * Math.sin(a * 7 + t * 1.7) * (1 - rim) + (r() - .5) * .1;
      pos.setXYZ(i, x * spike, yy - (1 - rim) * (1 - rim) * .25 * spike, z * spike);
    }
    g.computeVertexNormals();
    const col = new THREE.Color().setHSL(.29 + r() * .03, .42 + r() * .1, .1 + k * .06 + r() * .02).getHex();
    b.addBaked(shadeAO(bake(g, col, 0, y, 0, 0, r() * 3, 0), -h / 2 + y - .25, h / 2 + y, .4));
  }
  return b.build();
}
/** Point every vertex normal away from a centre: makes a pile of leaf clumps shade like one soft canopy. */
function canopyNormals(g, cx, cy, cz, sy = 1) {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), o = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - cx, (p.getY(i) - cy) / sy, p.getZ(i) - cz).normalize();
    o.set(n.getX(i), n.getY(i), n.getZ(i)); v.lerp(o, .25).normalize(); n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
function leafClumps(b, seed, cx, cy, cz, rx, ry, rz, n, size, hue = .23, det = 1) {
  const r = mulberry32(seed), g = new Builder();
  for (let i = 0; i < n; i++) {
    const u = r() * 2 - 1, a = r() * TAU, rr = Math.sqrt(1 - u * u), d = .55 + r() * .45;
    const x = cx + Math.cos(a) * rr * rx * d, y = cy + u * ry * d, z = cz + Math.sin(a) * rr * rz * d, s = size * (.7 + r() * .6);
    const col = new THREE.Color().setHSL(hue + r() * .05, .4 + r() * .15, .17 + r() * .07 + (u + 1) * .025).getHex();
    g.addBaked(shadeAO(bake(jitter(P.ico(s, det), s * .25, seed * 31 + i), col, x, y, z, r() * 3, r() * 3, 0), cy - ry, cy + ry * .9, .42, cx, cz, Math.max(rx, rz)));
  }
  b.addBaked(canopyNormals(g.build(), cx, cy, cz, ry / Math.max(rx, rz)));
}
function oakGeo(seed, hi) {
  const b = new Builder(), r = mulberry32(seed);
  b.add(P.cyl(.11, .21, 2.1, 8), 0x524030, 0, 1.05, 0);
  for (let i = 0; i < 5; i++) { const a = i / 5 * 6.28 + r(); b.add(P.cyl(.035, .075, 1.2, 6), 0x524030, Math.cos(a) * .35, 2.1, Math.sin(a) * .35, Math.sin(a) * .75, 0, -Math.cos(a) * .75); }
  leafClumps(b, seed, 0, 2.85, 0, 1.35, .95, 1.35, hi ? 26 : 20, hi ? .48 : .52, .23, hi ? 1 : 0);
  return b.build();
}
function bushGeo() {
  const b = new Builder(), r = mulberry32(3);
  leafClumps(b, 8, 0, .38, 0, .5, .32, .45, 12, .2, .26);
  for (let i = 0; i < 18; i++) { const a = r() * TAU, y = .2 + r() * .4; b.add(P.ball(.045, 6, 4), r() < .7 ? 0xb01e30 : 0x5a1a50, Math.cos(a) * .48, y, Math.sin(a) * .44); }
  return b.build();
}
function quarryGeo(seed) { // big pale blocks of building stone, some already cut square
  const b = new Builder(), r = mulberry32(seed + 7);
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * 1.15, s = .4 + r() * .5; b.addBaked(shadeAO(bake(jitter(P.ico(s, 1), s * .18, seed + i), i % 2 ? 0xa8a49a : 0x8e8a82, Math.cos(a) * d, .12, Math.sin(a) * d, r() * 3, r() * 3, 0, 1, .75 + r() * .3, 1), -.3, 1, .55)); }
  for (let i = 0; i < 5; i++) { const a = r() * TAU, d = .5 + r() * .9; b.add(P.box, 0xc8c2b4, Math.cos(a) * d, .6 + r() * .3, Math.sin(a) * d, 0, r() * 3, 0, .4, .3, .3); }
  return b.split();
}
function blocksGeo(seed) { // five squared blocks round the foot of a quarry
  const b = new Builder(), r = mulberry32(seed * 13 + 5);
  for (let i = 0; i < 5; i++) { const a = r() * TAU, d = .75 + r() * .6; b.add(P.box, 0x8a8375, Math.cos(a) * d, .16, Math.sin(a) * d, 0, r() * 3, 0, .42, .3, .3); }
  return b.build();
}
function mineGeo(seed) {
  const b = new Builder(), r = mulberry32(seed);
  for (let i = 0; i < 8; i++) { const a = r() * TAU, d = r() * 1.1, s = .45 + r() * .45; b.addBaked(shadeAO(bake(jitter(P.ico(s, 1), s * .2, seed + i), 0x777169, Math.cos(a) * d, .15, Math.sin(a) * d, r() * 3, r() * 3, 0, 1, .7 + r() * .4, 1), -.3, 1, .55)); }
  for (let i = 0; i < 18; i++) { const a = r() * TAU, d = r() * 1.25; b.m(P.dode(.08 + r() * .12), 0xf0c040, Math.cos(a) * d, .25 + r() * .55, Math.sin(a) * d, r() * 3, r() * 3, 0); }
  return b.split();
}
/** Nuggets of raw gold lying together on a rock face that looks up, half sunk in it (the veins themselves are painted into the stone: nature.js). */
function seamGeo(seed) {
  const b = new Builder(), r = mulberry32(seed * 17 + 5), GOLD = [0xf5ad24, 0xffc23c, 0xdd8f1a, 0xeda122];
  for (let i = 0; i < 9; i++) { const s = i < 3 ? .035 + r() * .025 : .012 + r() * .02, a = r() * TAU, d = i < 3 ? .03 + i * .035 : .06 + r() * .13; b.m(jitter(P.ico(s, 1), s * .42, seed * 9 + i), GOLD[r() * 4 | 0], Math.cos(a) * d, s * .15, Math.sin(a) * d, r() * 3, r() * 3, 0, 1.3, .75, 1); }
  return b.build();
}
/** Where the seams lie: on the boulders of a heap, on faces that look outwards, not buried in the next boulder. */
function seams(heap, want, r) {
  const out = [], p = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3(), up = new THREE.Quaternion(), inv = new THREE.Matrix4();
  const inside = h => { const g = NAT.rocks[h.rock].geo; if (!g.boundingBox) g.computeBoundingBox(); const { min, max } = g.boundingBox; w.copy(n).multiplyScalar(.05).add(p).applyMatrix4(inv.copy(h.m).invert()); return ((w.x * 2 - min.x - max.x) / (max.x - min.x)) ** 2 + ((w.y * 2 - min.y - max.y) / (max.y - min.y)) ** 2 + ((w.z * 2 - min.z - max.z) / (max.z - min.z)) ** 2 < .8; };
  for (let k = 0; k < 400 && out.length < want; k++) {
    const o = heap[r() * heap.length | 0], g = NAT.rocks[o.rock].geo, i = r() * g.attributes.position.count | 0; p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(o.m); if (p.y < .16) continue;
    o.m.decompose(_v, _q, _s); n.fromBufferAttribute(g.attributes.normal, i).divide(_s).applyQuaternion(_q).normalize();
    if (n.y < .15 || (n.y < .75 && n.x * p.x + n.z * p.z < .12) || out.some(q => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < .26) || heap.some(h => h !== o && inside(h))) continue;
    const s = (n.y > .6 ? 1.35 : .9) + r() * .6; out.push({ set: null, x: p.x, y: p.y, z: p.z, m: new THREE.Matrix4().compose(p, up.setFromUnitVectors(UP, n).multiply(_q.setFromAxisAngle(UP, r() * TAU)), _s.set(s, s, s)) });
  }
  return out;
}
/** A flat sheet of rock with its edges bent back, so that its middle stands out of a hillside while the edge is under the grass. lean = the slope it was made for. */
function domed(geo, lean) {
  const g = geo.clone(), p = g.attributes.position; g.computeBoundingBox(); const { min, max } = g.boundingBox, c = new THREE.Vector3().addVectors(min, max).multiplyScalar(.5), ny = Math.cos(lean), nz = Math.sin(lean), hx = (max.x - min.x) / 2; let ht = .01;
  for (let i = 0; i < p.count; i++) ht = Math.max(ht, Math.abs((p.getY(i) - c.y) * nz - (p.getZ(i) - c.z) * ny));
  for (let i = 0; i < p.count; i++) { const u = (p.getX(i) - c.x) / hx, v = ((p.getY(i) - c.y) * nz - (p.getZ(i) - c.z) * ny) / ht, d = smooth(clamp((Math.hypot(u, v) - .35) / .65, 0, 1)) * .42 - .1; p.setY(i, p.getY(i) - ny * d); p.setZ(i, p.getZ(i) - nz * d); }
  g.computeVertexNormals(); return g;
}
/** The points along the open edge of a sheet of rock (a corner may be stored more than once, so they are matched by place). */
function rim(geo) {
  const p = geo.attributes.position, ix = geo.index?.array, n = ix ? ix.length : p.count, ids = new Map(), at = [], edges = new Map(), on = new Set();
  const id = t => { const i = ix ? ix[t] : t, k = p.getX(i).toFixed(3) + ' ' + p.getY(i).toFixed(3) + ' ' + p.getZ(i).toFixed(3); let v = ids.get(k); if (v === undefined) { ids.set(k, v = at.length); at.push(i); } return v; };
  for (let t = 0; t < n; t += 3) { const c = [id(t), id(t + 1), id(t + 2)]; for (let e = 0; e < 3; e++) { const a = c[e], b = c[(e + 1) % 3], k = Math.min(a, b) * 65536 + Math.max(a, b); edges.set(k, (edges.get(k) || 0) + 1); } }
  for (const [k, c] of edges) if (c === 1) { on.add(k / 65536 | 0); on.add(k % 65536); }
  const l = [...on], step = Math.max(1, l.length / 48); return Array.from({ length: Math.min(48, l.length) }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, at[l[i * step | 0]]));
}
function tuftGeo(blades, seed, flowers = 0) {
  const pos = [], col = [], r = mulberry32(seed), c0 = new THREE.Color(), c1 = new THREE.Color();
  const FLOWER = [[0xf0c21c, 0x9a6a10, 5], [0xefece0, 0xe0a81c, 7], [0x7d5bc4, 0xe8d27a, 5], [0xc8281e, 0x1c1210, 4]]; // buttercup, daisy, bellflower, poppy: petals, heart, how many petals (triangles show from both sides: M.grass)
  for (let f = 0; f < flowers; f++) { // a stalk and an open flower that looks up and a little to one side
    const ox = (r() - .5) * .24, oz = (r() - .5) * .24, h = .12 + r() * .17, [hp, hh, n] = FLOWER[seed % FLOWER.length], s = (n === 4 ? .042 : .031) * (.8 + r() * .5), way = r() * TAU, tilt = .25 + r() * .5, spin = r() * TAU;
    const ux = Math.cos(way), uz = Math.sin(way), ct = Math.cos(tilt), st = Math.sin(tilt), at = (a, d, up = 0) => { const p = Math.cos(a) * d, q = Math.sin(a) * d; return [ox + ux * (p * ct + up * st) - uz * q, h - p * st + up * ct, oz + uz * (p * ct + up * st) + ux * q]; };
    c0.setHSL(.24, .4, .2); pos.push(ox - .005, 0, oz, ox + .005, 0, oz, ox, h, oz); for (let k = 0; k < 3; k++) col.push(c0.r, c0.g, c0.b);
    c0.setHex(hh); c1.setHex(hp); const cup = s * (n === 4 ? .5 : .25); // (the tips of the petals stand up a little)
    for (let k = 0; k < n; k++) {
      const a = spin + k / n * TAU, w = Math.PI / n * (n === 4 ? 1.15 : .92), l = at(a - w * .8, s * .72, cup * .7), m = at(a + w * .8, s * .72, cup * .7); pos.push(...at(0, 0), ...l, ...m, ...l, ...at(a, s * 1.12, cup), ...m);
      for (const q of [.35, .92, .92, .92, 1.06, .92]) col.push(c1.r * q, c1.g * q, c1.b * q);
    }
    pos.push(...at(spin, s * .34, s * .2), ...at(spin + 2.1, s * .34, s * .2), ...at(spin + 4.2, s * .34, s * .2)); for (let k = 0; k < 3; k++) col.push(c0.r, c0.g, c0.b);
  }
  for (let i = 0; i < blades; i++) {
    const a = r() * TAU, d = Math.sqrt(r()) * .17, w = .014 + r() * .014, h = (.2 + r() * .3) * (1.15 - d * 2), ox = Math.cos(a) * d, oz = Math.sin(a) * d, turn = r() * Math.PI; // short and leaning outward at the rim, upright in the middle
    const ca = Math.cos(turn) * w, sa = Math.sin(turn) * w, lean = .03 + d * 1.1 * r();
    // the meadow's own green (as in buildTerrain): in shade at the foot, sunlit at the tip; a few blades are straw
    c0.setRGB(.095, .125, .016); const l = 1.05 + r() * .6; if (r() < .1) c1.setRGB(.36 * l, .29 * l, .08 * l); else c1.setRGB((.15 + r() * .07) * l, .26 * l, .036 * l);
    pos.push(ox - ca, 0, oz - sa, ox + ca, 0, oz + sa, ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean); col.push(c0.r, c0.g, c0.b, c0.r, c0.g, c0.b, c1.r, c1.g, c1.b);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const nrm = new Float32Array(pos.length); for (let i = 0; i < nrm.length; i += 3) nrm[i + 1] = 1; g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  return g;
}

/** Trees thin out between you and the camera in hero view (fow.js, FOW.cut), so a wood never hides your own hero. */
const seeThrough = m => { if (m.defines?.SEE_THROUGH === undefined) { m.defines = { ...m.defines, SEE_THROUGH: '' }; m.needsUpdate = true; } };
// ---- photo-leaf trees: bark trunk + "cards" (flat quads textured with leafy branches) ----
const _mm = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _vv = new THREE.Vector3(), _ss = new THREE.Vector3();
function uvScale(g, su, sv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv); return g; }
const bakeM = (geo, hex, m) => bake(geo, hex).applyMatrix4(m);
/** Light every card as part of one soft, rounded crown. */
function crownNormals(g, cx, cy, cz, up = .35) {
  const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i) - cx, p.getY(i) - cy, p.getZ(i) - cz).normalize(); v.y += up; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}
function barkGeo(parts) { const b = new Builder(); for (const [geo, x, y, z, rx, ry, rz] of parts) b.add(geo, 0xb0a090, x, y, z, rx, ry, rz); return b.build(); }
/** Lighter copies for a distance (keep: share of the leaf cards, grow: how much bigger the ones that stay are) and for the shadow. Leaf cards hang from their trunk side (au, av). */
const lighter = (t, far, far2, shade, au, av, tail) => ({ far: [t.thinBark, thin(t.leaves, ...far, au, av, tail, .7)], far2: [t.thinBark, thin(t.leaves, ...far2, au, av, tail, .4)], shade: [t.thinBark, thin(t.leaves, ...shade, au, av, tail, .4)] }); // tail: that many cards at the end (a pine's tip) keep their size
function cardPine(seed) {
  const r = mulberry32(seed), leaves = new Builder();
  const bark = barkGeo([[uvScale(P.cyl(.04, .19, 4.4, 8), 2, 4.4), 0, 2.2, 0, 0, 0, 0]]);
  const tiers = 15;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = .85 + k * 4.05, len = 1.8 * (1 - k * .82) + .3, n = Math.round(9 - k * 4);
    for (let i = 0; i < n; i++) {
      const a = (i + r() * .6) / n * TAU + t * .9, droop = .32 + .25 * (1 - k) + (r() - .5) * .15;
      const g = new THREE.PlaneGeometry(len, len * .5); g.translate(len / 2, 0, 0);
      // lay the branch nearly flat, droop the tip, then swing it round the trunk
      _qq.setFromEuler(new THREE.Euler(Math.PI / 2 - .35 + (r() - .5) * .5, 0, -droop, 'YZX'));
      _q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); _q2.multiply(_qq);
      _mm.compose(_vv.set(Math.cos(a) * .08, y, Math.sin(a) * .08), _q2, _ss.set(1, 1, 1));
      const col = new THREE.Color().setHSL(.3 + r() * .03, .25 + r() * .1, .4 + k * .14 + r() * .08).getHex();
      leaves.addBaked(bakeM(g, col, _mm));
    }
  }
  for (let t = 0; t < 7; t++) { // a dark inner layer close to the trunk, so you can't see through the tree
    const k = t / 6, y = 1.1 + k * 3.2, len = .9 * (1 - k * .7) + .2;
    for (let i = 0; i < 4; i++) {
      const a = (i + .5) / 4 * TAU + t * 1.3, g = new THREE.PlaneGeometry(len, len * .7); g.translate(len / 2, 0, 0);
      _qq.setFromEuler(new THREE.Euler(Math.PI / 2 - .9, 0, -.25, 'YZX')); _q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a); _q2.multiply(_qq);
      _mm.compose(_vv.set(0, y, 0), _q2, _ss.set(1, 1, 1));
      leaves.addBaked(bakeM(g, new THREE.Color().setHSL(.31, .3, .3).getHex(), _mm));
    }
  }
  for (let i = 0; i < 9; i++) { // the tip: small sprigs pointing up more and more, then the leading shoot (two upright cards, crossed); all taper to a point
    const k = i / 6, lead = i > 6, L = lead ? .62 : .6 - k * .3, g = new THREE.PlaneGeometry(L, lead ? .3 : L * .55), p = g.attributes.position; g.translate(L / 2, 0, 0);
    for (let q = 0; q < 4; q++) if (p.getX(q) > L / 2) p.setY(q, p.getY(q) * (lead ? .12 : .5));
    if (lead) _q2.setFromEuler(new THREE.Euler(0, i * TAU / 4 + .4, Math.PI / 2)); else { _qq.setFromEuler(new THREE.Euler(Math.PI / 2 - .35, 0, .3 + k * .75, 'YZX')); _q2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.4); _q2.multiply(_qq); }
    _mm.compose(_vv.set(0, lead ? 4.9 : 4.5 + k * .5, 0), _q2, _ss.set(1, 1, 1)); leaves.addBaked(bakeM(g, 0x93a884, _mm));
  }
  const lg = leaves.build(); shadeAO(lg, .8, 4.6, .5, 0, 0, 1.6);
  const t = { bark, leaves: crownNormals(lg, 0, 2.2, 0, .25), thinBark: barkGeo([[uvScale(P.cyl(.05, .19, 4.4, 4, true), 2, 4.4), 0, 2.2, 0, 0, 0, 0]]) };
  t.lod = lighter(t, [.5, 1.2, 1.55], [.25, 1.45, 2.2], [.34, 1.3, 1.9], 0, .5, 9); return t;
}
function cardOak(seed) {
  const r = mulberry32(seed), leaves = new Builder(), barkParts = [[uvScale(P.cyl(.12, .22, 2.3, 9), 2, 2.5), 0, 1.15, 0, 0, 0, 0]];
  const thinParts = [[uvScale(P.cyl(.12, .22, 2.3, 5, true), 2, 2.5), 0, 1.15, 0, 0, 0, 0]];
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + r(), at = [Math.cos(a) * .42, 2.3, Math.sin(a) * .42, Math.sin(a) * .8, 0, -Math.cos(a) * .8]; barkParts.push([uvScale(P.cyl(.035, .08, 1.4, 6), 1, 1.5), ...at]); if (i % 2 === 0) thinParts.push([uvScale(P.cyl(.04, .09, 1.4, 3, true), 1, 1.5), ...at]); }
  // the crown is 3-4 lobes (big boughs), each a cloud of smaller leaf clusters, so the outline is lumpy like a real oak
  const cx = 0, cy = 3.05, R = [1.65, 1.2, 1.65], lobes = [[0, .35, 0, 1]];
  for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + r(); lobes.push([Math.cos(a) * .85, -.1 + r() * .3, Math.sin(a) * .85, .78]); }
  for (let i = 0; i < 104; i++) {
    const [lx, ly, lz, ls] = lobes[i % lobes.length], u = r() * 2 - 1, a = r() * TAU, rr = Math.sqrt(1 - u * u), d = .45 + r() * .55, inner = i % 6 === 0;
    const off = new THREE.Vector3(lx + Math.cos(a) * rr * R[0] * .62 * ls * d, ly + u * R[1] * .7 * ls * d, lz + Math.sin(a) * rr * R[2] * .62 * ls * d);
    if (inner) off.multiplyScalar(.45);
    const out = off.clone().normalize(); out.y += .35; out.normalize();
    const sz = (inner ? 1.1 : .8) + r() * .45, g = new THREE.PlaneGeometry(sz, sz); g.translate(0, sz / 2 - .15, 0);
    _qq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out); _q2.setFromAxisAngle(out, r() * TAU); _q2.multiply(_qq);
    _mm.compose(_vv.set(cx + off.x * .7, cy + off.y * .7 - .2, cz0 + off.z * .7), _q2, _ss.set(1, 1, 1));
    const col = new THREE.Color().setHSL(.25 + r() * .04, .35 + r() * .1, inner ? .2 : .3 + (u + 1) * .07 + r() * .06).getHex();
    leaves.addBaked(bakeM(g, col, _mm));
  }
  const lg = leaves.build(); shadeAO(lg, 1.9, 4.3, .42, 0, 0, 1.7);
  const t = { bark: barkGeo(barkParts), leaves: crownNormals(lg, cx, cy, 0, .4), thinBark: barkGeo(thinParts) };
  t.lod = lighter(t, [.5, 1.36, 1.36], [.25, 1.8, 1.8], [.34, 1.55, 1.55], .5, .15); return t;
}
const cz0 = 0;
function cardBush() {
  const r = mulberry32(5), leaves = new Builder();
  for (let i = 0; i < 16; i++) {
    const a = r() * TAU, out = new THREE.Vector3(Math.cos(a), .5 + r() * .8, Math.sin(a)).normalize(), sz = .55 + r() * .3;
    const g = new THREE.PlaneGeometry(sz, sz); g.translate(0, sz / 2 - .05, 0);
    _qq.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out); _q2.setFromAxisAngle(out, r() * TAU); _q2.multiply(_qq);
    _mm.compose(_vv.set(Math.cos(a) * .12, .05, Math.sin(a) * .12), _q2, _ss.set(1, 1, 1));
    leaves.addBaked(bakeM(g, new THREE.Color().setHSL(.26, .4, .34 + r() * .1).getHex(), _mm));
  }
  const lg = crownNormals(shadeAO(leaves.build(), 0, .7, .5), 0, .2, 0, .5);
  const berries = new Builder(), few = new Builder();
  const RIPE = [0xb01e30, 0xc42a38, 0x961628], DARK = [0x3c1236, 0x2f0e30, 0x4a173e]; // berries hang in small bunches, one colour each
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4 + r() * .6, y = .2 + r() * .36, d = .26 + r() * .16, kind = r() < .7 ? RIPE : DARK, x = Math.cos(a) * d, z = Math.sin(a) * d, n = 3 + (r() * 2 | 0);
    for (let k = 0; k < n; k++) { const q = k * 2.2 + a; berries.add(P.ball(.029 + r() * .009, 5, 3), kind[k % 3], x + Math.cos(q) * .03, y - k * .02, z + Math.sin(q) * .03); }
    few.add(new THREE.OctahedronGeometry(.07, 0), kind[0], x, y - .03, z);
  }
  return { bark: berries.build(), leaves: lg, lod: { far: [few.build(), thin(lg, .6, 1.25, 1.25, .5, .1)], shade: [null, thin(lg, .5, 1.35, 1.35, .5, .1)] } };
}

// fern fronds in assets/tex/fern_color.jpg: [left, top, right, bottom] as fractions of the image (stem at the bottom)
const FROND = [[.543, .027, .66, .5], [.316, .031, .457, .766], [.09, .113, .234, .879], [.719, .113, .84, .832], [.516, .512, .629, .953]];
/** A fern: 7-9 photo fronds arching out from the centre, each a bent strip of 3 quads. */
function fernGeo(seed, seg = 3) {
  const r = mulberry32(seed), pos = [], uv = [], nrm = [], col = [], idx = [];
  const n = 7 + (r() * 3 | 0);
  for (let f = 0; f < n; f++) {
    const [u0, v0, u1, v1] = FROND[(r() * FROND.length) | 0], a = f / n * TAU + r() * .6, len = .5 + r() * .35;
    const w = len * (u1 - u0) / (v1 - v0) * 1.15, lift = .8 + r() * .45, base = pos.length / 3, shade = .75 + r() * .3;
    const ca = Math.cos(a), sa = Math.sin(a), sx = -sa * w / 2, sz = ca * w / 2;
    for (let s = 0; s <= seg; s++) {
      const t = s / seg, out = t * len * .92, y = Math.sin(t * 2.2) * len * .5 * lift - t * t * len * .2;
      pos.push(ca * out - sx, y, sa * out - sz, ca * out + sx, y, sa * out + sz);
      const vv = 1 - (v1 - t * (v1 - v0)); uv.push(u0, vv, u1, vv);
      const nx = ca * (.35 - t * .5), l = Math.hypot(nx, 1); for (let k = 0; k < 2; k++) { nrm.push(nx / l * ca, 1 / l, nx / l * sa); col.push(shade * (.7 + t * .3), shade * (.75 + t * .3), shade * (.7 + t * .3)); }
      if (s) { const b = base + (s - 1) * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
/** Stumps are left where trees are cut down (plus a few where the first settlers cleared the land). */
let stumps = null;
function addStump(x, z, seed) {
  if (!stumps) return;
  const h = hash2(x * 7.3, z * 3.1), s = .5 + h * .25;
  _q.setFromAxisAngle(UP, seed * 2.4 + h * 9); _m.compose(_v.set(x, heightAt(x, z) - .04, z), _q, _s.set(s, s * (1.5 + h * .5), s));
  stumps.add(_m);
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
// ---------------- deer ----------------
function deerGeo() {
  const b = new Builder(), fur = 0x8a5a34, pale = 0xd8c6a4, dark = 0x3a2a1c;
  b.add(P.ball(1, 10, 8), fur, 0, .78, 0, 0, 0, 0, .3, .32, .62);            // body
  b.add(P.ball(1, 8, 6), pale, 0, .66, .05, 0, 0, 0, .24, .2, .5);           // pale belly
  b.add(P.cyl(.08, .11, .5, 6), fur, 0, 1.02, .45, -.75, 0, 0);              // neck
  b.add(P.ball(1, 8, 6), fur, 0, 1.24, .62, .3, 0, 0, .11, .12, .2);         // head
  b.add(P.ball(1, 6, 4), dark, 0, 1.2, .8, 0, 0, 0, .04, .04, .04);          // nose
  for (const s of [-1, 1]) {
    b.add(P.cone(.05, .16, 4), fur, s * .09, 1.38, .58, 0, 0, s * .7);        // ears
    b.add(P.cyl(.012, .018, .3, 4), 0xc8b090, s * .06, 1.48, .58, -.2, 0, s * .4); // antlers
    b.add(P.cyl(.012, .015, .14, 4), 0xc8b090, s * .12, 1.56, .64, .6, 0, s * .9);
    for (const z of [-.42, .4]) b.add(P.cyl(.035, .03, .62, 5), dark, s * .14, .32, z); // legs
  }
  b.add(P.ball(1, 6, 4), 0xf4eee0, 0, .9, -.6, 0, 0, 0, .07, .09, .05);       // white tail
  return b.build();
}
let deerMesh = null; const _dq = new THREE.Quaternion(), _de = new THREE.Euler(), _dv = new THREE.Vector3(), _ds = new THREE.Vector3(1, 1, 1), _dm = new THREE.Matrix4();
/** Write the deer into their instanced mesh (walking bob; fallen deer lie on their side). */
let animatedDeer = false;
/** The animated deer (anim.js) take over drawing; hide the simple built-in ones. */
export function useAnimatedDeer() { animatedDeer = true; if (deerMesh) deerMesh.visible = false; }
export function syncAnimals(t) {
  if (!deerMesh || animatedDeer) return;
  animals.forEach((a, i) => {
    if (!a.alive) { _dm.makeScale(0, 0, 0); deerMesh.setMatrixAt(i, _dm); return; }
    const dead = a.hp <= 0, bob = a.moving ? Math.abs(Math.sin(t * 9 + i)) * .05 : 0;
    _dq.setFromEuler(_de.set(dead ? 0 : (a.moving ? 0 : Math.sin(t * .7 + i) * .05), a.yaw, dead ? Math.PI / 2 * .95 : 0, 'YXZ'));
    _dm.compose(_dv.set(a.x, (a.y ?? heightAt(a.x, a.z)) + bob + (dead ? .32 : 0), a.z), _dq, _ds); deerMesh.setMatrixAt(i, _dm);
  });
  deerMesh.instanceMatrix.needsUpdate = true;
}
export function buildResources(scene, Q) {
  if (animals.length) { deerMesh = new THREE.InstancedMesh(deerGeo(), M.vc, animals.length); deerMesh.castShadow = Q.shadow > 0; deerMesh.frustumCulled = false; scene.add(deerMesh); syncAnimals(0); }
  const shadows = Q.shadow > 0, sets = new Map(), take = (name, ms, kind, o) => { ms = ms.filter(m => { m.name = name; if (!m.count) m.removeFromParent(); return m.count; }); if (ms.length) sets.set(ms[0], plant(ms, kind, o)); }; // hand a finished set over to scenery.js, which draws only what the camera sees
  const light = (g, k) => simplify(g, k, !!g.attributes.uv), models = ms => ({ far: ms.map(m => light(m.geometry, .4)), shade: ms.map(m => simplify(m.geometry, .25)) }); // lighter copies of solid models
  const trees = resources.filter(r => r.rt === 'w'), berries = resources.filter(r => r.rt === 'f' && !r.fish);
  if (M.photo) {
    // photo-leaf trees: each species is a pair of instanced meshes (bark + leaves) that share placements
    const mk = (src, cap) => { const pair = [new THREE.InstancedMesh(src.bark, src.barkMat || M.bark, cap), new THREE.InstancedMesh(src.leaves, src.leafMat, cap)]; pair.lod = src.lod; for (const m of pair) { m.count = 0; m.castShadow = shadows; m.receiveShadow = shadows; scene.add(m); } return pair; };
    // a custom model (tools/models.py) replaces the built-in tree: one instanced mesh per material
    const mkGM = (slot, cap) => { const ms = GM[slot].parts.map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, cap); m.count = 0; m.castShadow = shadows; m.receiveShadow = shadows; scene.add(m); return m; }); ms.lod = models(ms); return ms; };
    const pineA = GM.tree_pine ? mkGM('tree_pine', trees.length) : null, oakA = GM.tree_oak ? mkGM('tree_oak', trees.length) : null;
    const kinds = [pineA || mk({ ...cardPine(1), leafMat: M.needles }, trees.length), pineA || mk({ ...cardPine(2), leafMat: M.needles }, trees.length),
      oakA || mk({ ...cardOak(3), leafMat: M.leaves }, trees.length), oakA || mk({ ...cardOak(4), leafMat: M.leaves }, trees.length)];
    kinds.flat().forEach(m => seeThrough(m.material));
    for (const t of trees) {
      const h = hash2(t.x * 3.1, t.z * 1.7), oak = t.y < 4.5 && h < .45, pair = kinds[(oak ? 2 : 0) + (hash2(t.z, t.x * 2) < .5 ? 0 : 1)];
      const i = pair[0].count; for (const m of pair) m.count = i + 1;
      const sc = .7 + hash2(t.z, t.x) * .45;
      _q.setFromAxisAngle(UP, h * 40); _m.compose(_v.set(t.x, t.y - .1, t.z), _q, _s.set(sc, sc * (.85 + h * .35), sc));
      _c.setHSL(.06 * (hash2(t.x, 5) - .5), .2 * hash2(t.z, 7), .85 + hash2(t.x, 9) * .3);
      for (const m of pair) { m.setMatrixAt(i, _m); m.setColorAt(i, _c); }
      t.inst = { in: pair[0], i };
    }
    for (const pair of new Set(kinds)) take('trees', pair, 'tree', pair.lod);
    const bpair = GM.bush ? mkGM('bush', berries.length) : mk({ ...cardBush(), barkMat: M.vcI, leafMat: M.leaves }, berries.length); seeThrough(M.leaves); seeThrough(M.vcI);
    berries.forEach((b, i) => { _q.setFromAxisAngle(UP, i * 2.1); _m.compose(_v.set(b.x, b.y - .05, b.z), _q, _s.set(1, 1, 1)); for (const m of bpair) { m.setMatrixAt(i, _m); m.count = berries.length; } b.inst = { in: bpair[0], i }; });
    take('bushes', bpair, 'low', bpair.lod);
  } else {
  // two shapes of each species so forests don't look copy-pasted
    seeThrough(M.foliage);
    const hi = Q.grass > 5000, kinds = [pineGeo(1, hi), pineGeo(2, hi), oakGeo(3, hi), oakGeo(4, hi)].map(g => { const m = new THREE.InstancedMesh(g, M.foliage, trees.length); m.count = 0; return m; });
    for (const t of trees) {
      const h = hash2(t.x * 3.1, t.z * 1.7), oak = t.y < 4.5 && h < .45, mesh = kinds[(oak ? 2 : 0) + (hash2(t.z, t.x * 2) < .5 ? 0 : 1)];
      const i = mesh.count++, sc = .7 + hash2(t.z, t.x) * .45;
      _q.setFromAxisAngle(UP, h * 40); _v.set(t.x, t.y - .1, t.z); _s.set(sc, sc * (.85 + h * .35), sc);
      _m.compose(_v, _q, _s); mesh.setMatrixAt(i, _m);
      _c.setHSL(.1 * (hash2(t.x, 5) - .5), .15 * hash2(t.z, 7), .82 + hash2(t.x, 9) * .3); mesh.setColorAt(i, _c);
      t.inst = { in: mesh, i };
    }
    const bushes = new THREE.InstancedMesh(bushGeo(), M.foliage, berries.length);
    berries.forEach((b, i) => { _q.setFromAxisAngle(UP, i * 2.1); _m.compose(_v.set(b.x, b.y - .05, b.z), _q, _s.set(1, 1, 1)); bushes.setMatrixAt(i, _m); b.inst = { in: bushes, i }; });
    for (const m of [...kinds, bushes]) { m.castShadow = shadows; m.receiveShadow = shadows; scene.add(m); take(m === bushes ? 'bushes' : 'trees', [m], m === bushes ? 'low' : 'tree', models([m])); }
  }
  for (const t of [...trees, ...berries]) t.inst = { set: sets.get(t.inst.in), i: t.inst.i };
  // stone quarries and gold mines: a heap of photo-scanned boulders (pale for stone, dark for gold) with cut blocks / gold nuggets
  // (the boulders are drawn together with the loose rocks further down: same shapes, their own tint)
  const heaps = resources.filter(r => r.rt === 'g' || r.rt === 's'), KINDS = 4, bits = new Map(); // bits: nuggets and cut blocks, a few arrangements of each
  const place = (g, set, y, ry, sx, sy, sz, x = 0, z = 0) => { _q.setFromAxisAngle(UP, ry); return { set, x, y, z, m: new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)) }; };
  for (const g of heaps) {
    const k = g.rt + g.id % KINDS, pr = mulberry32(g.id * 13 + 5), add = (name, geo, o) => { if (!geo) return; let b = bits.get(name); if (!b) bits.set(name, b = { geo, list: [] }); b.list.push([g, o]); };
    g.heap = [];
    if (NAT.ok) {
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * TAU + pr(), d = i ? .55 + pr() * .6 : 0, s = (i ? .95 + pr() * .55 : 1.75) * (g.rt === 's' ? 1.05 : 1), ry = pr() * TAU;
        g.heap.push({ rock: (g.id + i) % NAT.rocks.length, ...place(g, null, -.08 * s, ry, s, s * (1.05 + pr() * .55), s, Math.cos(a) * d, Math.sin(a) * d) });
      }
      if (g.rt === 'g') seams(g.heap, 11, pr).forEach((o, i) => { const n = 'g' + (g.id + i) % KINDS; add(n, bits.get(n)?.geo || seamGeo((g.id + i) % KINDS), o); }); // gold in the rock
      else add(k, bits.get(k)?.geo || blocksGeo(g.id % KINDS), place(g, null, 0, pr() * TAU, 1, 1, 1));
    } else {
      const { c, m } = bits.has(k) ? { c: bits.get(k).geo, m: bits.get(k + 'm')?.geo } : (g.rt === 's' ? quarryGeo : mineGeo)(g.id % KINDS), ry = pr() * TAU;
      add(k, c, place(g, null, 0, ry, 1, 1, 1)); add(k + 'm', m, place(g, null, 0, ry, 1, 1, 1));
    }
  }
  for (const [name, { geo, list }] of bits) {
    const im = new THREE.InstancedMesh(geo, NAT.ok && name[0] === 'g' ? M.gold : M.stoneI, list.length); im.castShadow = shadows && !NAT.ok; im.receiveShadow = true; im.name = 'mines';
    list.forEach(([g, o], i) => { o.id = i; im.setMatrixAt(i, heapPiece(g, o, 1)); }); const set = plant([im], 'low', models([im])); for (const [g, o] of list) { o.set = set; g.heap.push(o); }
  }
  // decoration: rocks, grass, ferns, fallen logs and stumps (not obstacles)
  const rimmed = (...mats) => { for (const m of mats) if (m && !m.defines?.FOW_RIM) { m.defines = { ...m.defines, FOW_RIM: 'fowRim(vFowW)' }; m.needsUpdate = true; } }; // not drawn where the land gives way to the old map at the edge of the world (fow.js)
  rimmed(M.grass, M.fern, NAT.log?.mat, ...NAT.rocks.map(p => p.mat));
  const r = mulberry32(99), rocks = [], tufts = [];
  for (let k = 0; k < 320 * K * K; k++) {
    const x = 5 + r() * (SIZE - 10), z = 5 + r() * (SIZE - 10), h = heightAt(x, z);
    if (h < WL + .3 || nearBase(x, z, 10) || distToRoad(x, z) < 2.5) continue; rocks.push([x, z, .12 + r() * r() * .7]);
  }
  const want = Q.grass * K * K; // the same thickness of grass on a bigger map (only the tiles on screen are drawn)
  for (let k = 0; k < want * 3 && tufts.length < want; k++) {
    const x = 4 + r() * (SIZE - 8), z = 4 + r() * (SIZE - 8), h = heightAt(x, z), cx = x | 0, cz = z | 0;
    if (h < WL + .6 || h > 9 || blocked[cz * N + cx] === 1 || distToRoad(x, z) < 2.2 || nearBase(x, z, 6)) continue;
    if (FOREST && FOREST[cz * HN + cx] > .55 && r() < .7) continue; // shady forest floor: ferns instead of meadow grass
    tufts.push([x, z]);
  }
  if (NAT.ok) {
    // photo-scanned mossy rocks: six shapes, plus a few more tucked among the trees
    for (const t of trees) if (hash2(t.x * 5.7, t.z * 2.3) < .12) { const a = r() * TAU, d = .8 + r(); rocks.push([t.x + Math.cos(a) * d, t.z + Math.sin(a) * d, .2 + r() * .3]); }
    const rm = NAT.rocks.map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, rocks.length + heaps.length * 7); m.count = 0; m.castShadow = shadows; m.receiveShadow = true; scene.add(m); return m; });
    rocks.forEach(([x, z, s], k) => {
      const m = rm[k % rm.length], i = m.count++, sc = s * 1.9;
      _q.setFromAxisAngle(UP, r() * TAU); _m.compose(_v.set(x, heightAt(x, z) - sc * .12, z), _q, _s.set(sc, sc * (.8 + r() * .5), sc * (.85 + r() * .3)));
      m.setMatrixAt(i, _m); _c.setHSL(.1, .05 + r() * .1, .8 + r() * .3); m.setColorAt(i, _c);
    });
    for (const g of heaps) for (const o of g.heap) if (o.rock !== undefined) { const m = rm[o.rock]; o.id = m.count++; m.setMatrixAt(o.id, heapPiece(g, o, 1)); if (g.rt === 's') _c.setRGB(1.35, 1.3, 1.2); else _c.setRGB(.74, .7, -.66); m.setColorAt(o.id, _c); }
    for (const m of rm) take('rocks', [m], 'low', models([m]));
    for (const g of heaps) for (const o of g.heap) if (o.rock !== undefined) o.set = sets.get(rm[o.rock]);
    // fallen logs lying at the edge of the woods
    const logs = [];
    for (const t of trees) if (hash2(t.z * 4.1, t.x * 6.3) < .035) { const a = r() * TAU, d = 1.3 + r() * .8, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (heightAt(x, z) > WL + .4 && distToRoad(x, z) > 2.5) logs.push([x, z, r() * TAU]); }
    const lm = new THREE.InstancedMesh(NAT.log.geo, NAT.log.mat, Math.max(1, logs.length)); lm.count = logs.length;
    logs.forEach(([x, z, yaw], i) => {
      const s = .7 + r() * .35, th = 2.1 + r() * .6, dx = Math.cos(yaw) * 1.2 * s, dz = -Math.sin(yaw) * 1.2 * s, tilt = Math.atan2(heightAt(x + dx, z + dz) - heightAt(x - dx, z - dz), 2.4 * s);
      _q.setFromEuler(new THREE.Euler(0, yaw, tilt, 'YXZ')); _m.compose(_v.set(x, heightAt(x, z) - .06, z), _q, _s.set(s, s * th, s * th)); lm.setMatrixAt(i, _m);
    });
    lm.castShadow = shadows; lm.receiveShadow = true; scene.add(lm); take('logs', [lm], 'low', models([lm]));
    // stumps: one for every tree that gets cut down, and a few where the land round each town was cleared
    const sm = new THREE.InstancedMesh(NAT.stump.geo, NAT.stump.mat, 1); sm.count = 0; sm.name = 'stumps'; sm.castShadow = shadows; sm.receiveShadow = true;
    stumps = plant([sm], 'low', { ...models([sm]), spare: trees.length + 40 });
    for (const b of BASES) for (let k = 0, n = 0; k < 60 && n < 8; k++) {
      const a = r() * TAU, d = 10 + r() * 4, x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d, cx = x | 0, cz = z | 0;
      if (cellFree0(cx, cz) && distToRoad(x, z) > 2.5 && heightAt(x, z) > WL + .5) { addStump(x, z, k); n++; }
    }
  }
  if (NAT.cliffs?.face && NAT.cliffs.cliff && NAT.cliffs.boulder) {
    // v0.52: photo-scanned rock outcrops and boulders on hillsides too steep to walk (scenery only), thickest along mountain ridges.
    // The two rock sheets face +z and lean back 45 and 76 degrees: each is turned downhill and tilted to lie on its slope.
    const rc = mulberry32(4242), spots = [], cap = Math.round((M.pbr ? 130 : 60) * K), steep = (x, z) => blocked[(z | 0) * N + (x | 0)] === 1 && heightAt(x, z) > WL + 1;
    for (let k = 0; k < 9000 * K && spots.length < cap; k++) {
      const x = 2 + rc() * (SIZE - 4), z = 2 + rc() * (SIZE - 4); if (!steep(x, z) || vnoise(x * .07 + 9, z * .07) < .42) continue; // (in groups, with bare slope between them)
      const gx = (heightAt(x + 1, z) - heightAt(x - 1, z)) / 2, gz = (heightAt(x, z + 1) - heightAt(x, z - 1)) / 2, sl = Math.hypot(gx, gz);
      if (sl < 1 || distToRoad(x, z) < 4 || nearBase(x, z, 12) || spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 4.5)) continue;
      spots.push([x, z, -gx / sl, -gz / sl, sl]);
    }
    const mk = (name, lean) => { const p = NAT.cliffs[name][0], m = new THREE.InstancedMesh(lean ? domed(p.geo, lean) : p.geo, p.mat, Math.max(1, spots.length)); m.count = 0; m.castShadow = shadows; m.receiveShadow = true; scene.add(m); return m; };
    const face = mk('face', .785), cliff = mk('cliff', 1.33), boulder = mk('boulder'), eu = new THREE.Euler(), up = new THREE.Vector3(), edge = new Map([face, cliff].map(m => [m, rim(m.geometry)])), some = new Map([face, cliff].map(m => { const p = m.geometry.attributes.position; return [m, Array.from({ length: 60 }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i * p.count / 60 | 0))]; })), w = new THREE.Vector3();
    for (const [x, z, dx, dz, sl] of spots) {
      const wall = sl > 1.5, m = wall ? cliff : face, th = Math.atan(sl), hy = wall ? .99 : .73, wide = 1 + rc() * .3; let S = (wall ? 6 : 5) + rc() * 4, fits = false;
      _q.setFromEuler(eu.set(th - (wall ? 1.33 : .785), Math.atan2(dx, dz) + (rc() - .5) * .5, 0, 'YXZ'));
      // the sheet's middle sits on the ground; then it is pushed into the hill until its edge is under the grass, and made smaller where the hill is
      // too small for it (on a narrow ridge it used to stand out against the sky like a flake). None at all if it still does not fit.
      const off = (list = edge.get(m)) => list.reduce((g, e) => (w.copy(e).applyMatrix4(_m), Math.max(g, w.x < 1 || w.z < 1 || w.x > SIZE - 1 || w.z > SIZE - 1 ? 0 : w.y - heightAt(w.x, w.z))), -9);
      for (let k = 0; k < 5 && !fits; k++, S *= .8) {
        up.set(0, hy * S / 2, 0).applyQuaternion(_q); _s.set(S * wide, S, S); _v.set(x - up.x, heightAt(x, z) - up.y, z - up.z); _m.compose(_v, _q, _s);
        const d = clamp(off() + .1, 0, S * .2) * Math.cos(th); _v.x -= dx * Math.sin(th) * d; _v.z -= dz * Math.sin(th) * d; _v.y -= Math.cos(th) * d; _m.compose(_v, _q, _s); fits = off() < .35 && off(some.get(m)) * Math.cos(th) < S * .22;
      }
      if (fits) { m.setMatrixAt(m.count, _m); const t = .78 + rc() * .2; _c.setRGB(t * 1.06, t, t * .84); m.setColorAt(m.count++, _c); }
      const bx = x + dx * (S * .5 + rc() * 2), bz = z + dz * (S * .5 + rc() * 2); // a boulder that came to rest below it
      const lie = Math.hypot(heightAt(bx + 1, bz) - heightAt(bx - 1, bz), heightAt(bx, bz + 1) - heightAt(bx, bz - 1)) / 2;
      if (rc() < .6 && lie < 1.3 && steep(bx, bz)) { // (not on a sheer cliff, where it would hang in the air)
        const s = 1.6 + rc() * rc() * 2.4; _q.setFromAxisAngle(UP, rc() * TAU); _m.compose(_v.set(bx, heightAt(bx, bz) - s * .14, bz), _q, _s.set(s, s * (.8 + rc() * .4), s)); boulder.setMatrixAt(boulder.count, _m); const t2 = .8 + rc() * .2; _c.setRGB(t2 * 1.04, t2, t2 * .88); boulder.setColorAt(boulder.count++, _c); }
    }
    rimmed(face.material, cliff.material, boulder.material); // (they go with their hill)
    for (const m of [face, cliff, boulder]) take('cliffs', [m], 'big', models([m]));
  }
  // ferns on the forest floor, round the foot of the trees
  if (M.fern && want > 0) {
    const ferns = [], per = want > 5000 ? 2.2 : 1.3;
    for (const t of trees) {
      const n = Math.floor(hash2(t.x * 1.3, t.z * 8.7) * per + .45);
      for (let k = 0; k < n; k++) {
        const a = r() * TAU, d = .7 + r() * 1.1, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
        if (heightAt(x, z) > WL + .5 && distToRoad(x, z) > 2.2) ferns.push([x, z]);
      }
    }
    const kinds = [fernGeo(11), fernGeo(12), fernGeo(13)].map((g, k) => { const m = new THREE.InstancedMesh(g, M.fern, ferns.length); m.count = 0; m.receiveShadow = shadows; scene.add(m); return m; });
    ferns.forEach(([x, z], k) => {
      const m = kinds[k % 3], i = m.count++, s = .8 + r() * .7;
      _q.setFromAxisAngle(UP, r() * TAU); _m.compose(_v.set(x, heightAt(x, z) - .02, z), _q, _s.set(s, s * (.8 + r() * .4), s)); m.setMatrixAt(i, _m);
      _c.setHSL(.06 * (r() - .5), .25 * r(), .78 + r() * .35); m.setColorAt(i, _c);
    });
    kinds.forEach((m, k) => take('ferns', [m], 'low', { far: [fernGeo(11 + k, 1)] }));
  }
  if (!NAT.ok) {
    const rockGeo = shadeAO(bake(jitter(P.ico(1, 1), .18, 5), 0x8a857c), -.6, .8, .6);
    const rockMesh = new THREE.InstancedMesh(rockGeo, M.stoneI, rocks.length);
    rocks.forEach(([x, z, s], i) => { _q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, 0)); _m.compose(_v.set(x, heightAt(x, z) - s * .15, z), _q, _s.set(s, s * .55, s * (.8 + r() * .4))); rockMesh.setMatrixAt(i, _m); _c.setHSL(.08, .05 + r() * .08, .75 + r() * .35); rockMesh.setColorAt(i, _c); });
    rockMesh.castShadow = shadows; rockMesh.receiveShadow = true; scene.add(rockMesh); take('rocks', [rockMesh], 'low', {});
  }
  if (tufts.length) {
    // every 8th tuft is in flower (4 colours)
    const nf = Math.ceil(tufts.length / 8), plain = new THREE.InstancedMesh(tuftGeo(Q.grass > 5000 ? 18 : 12, 7), M.grass, Math.max(1, tufts.length - nf));
    const fl = [0, 1, 2, 3].map(k => new THREE.InstancedMesh(tuftGeo(10, 20 + k, 6), M.grass, Math.ceil(nf / 4)));
    for (const m of [plain, ...fl]) m.count = 0;
    tufts.forEach(([x, z], i) => {
      const m = i % 8 === 0 ? fl[(i >> 3) % 4] : plain, s = .6 + r() * .9;
      _q.setFromAxisAngle(UP, r() * 6); _m.compose(_v.set(x, heightAt(x, z) - .03, z), _q, _s.set(s, s * (.7 + r() * .6), s)); m.setMatrixAt(m.count++, _m);
    });
    for (const m of [plain, ...fl]) { m.receiveShadow = shadows; m.layers.set(1); scene.add(m); take('grass', [m], 'grass'); }
  }
}

/** Where one boulder of a heap of gold or stone lies, with the whole heap shrunk to k. */
function heapPiece(g, o, k) { _m.copy(o.m).scale(_s.setScalar(k)); return _m.setPosition(g.x + o.x * k, heightAt(g.x, g.z) + o.y * k, g.z + o.z * k); }
/** Take amount from a resource; removes it from the map when empty. Returns amount taken. */
export function takeRes(res, amt) {
  const got = Math.min(amt, res.amt); res.amt -= got;
  if (res.amt <= 0 && res.alive) {
    res.alive = false;
    for (const c of res.cells) { blocked[c] = 0; resCell[c] = null; opened.push(c); }
    if (res.rt === 'w') addStump(res.x, res.z, res.id);
    res.inst?.set.remove(res.inst.i);
    if (res.heap) for (const o of res.heap) o.set?.remove(o.id);
    res.onDeplete?.();
  } else if (res.heap) { // the heap gets smaller as it is dug away (in steps too small to see)
    const k = Math.round((.6 + .4 * res.amt / res.max) * 200) / 200; if (k !== res.heapK) { res.heapK = k; for (const o of res.heap) o.set?.move(o.id, heapPiece(res, o, k)); }
  }
  return got;
}
