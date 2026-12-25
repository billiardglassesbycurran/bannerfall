// Campaign: seven missions with their own goals, set-ups and maps (the first ones ported from the original prototype's campaign).
// Each mission teaches one part of the game: economy, walls, the hero view, ships, siege, the Castle; the last one uses it all.
// Missions unlock one after another; progress is kept on this device.
import { BD } from './data.js';
import { MAP, SIZE } from './world.js';
// A goal: t = its words, done(g); and if it helps n(g) = [so many, of so many], timer(g) = seconds left, at(g) = where (a place, somebody, a building, or
// a list: the nearest one that is left), glow = the button it is about, keep = a condition: nothing to tick off (goals.js, guide.js).
/** A point given round the old 128-wide map's middle (64, 64) → the same spot round the middle of today's bigger map. */
const C = (x, z) => [SIZE / 2 + x - 64, SIZE / 2 + z - 64];

const hall = (g, t) => g.blds.find(b => b.alive && b.team === t && b.type === 'hall');
/** How many of these have fallen, of how many. */
const gone = L => [L.filter(e => !e.alive).length, L.length];
const has = (g, t, type) => g.blds.some(b => b.alive && b.team === t && b.type === type && b.built);
/** Remove a team's starting town (used by missions that set up their own enemy). */
function clearTeam(g, t) {
  for (let i = g.units.length - 1; i >= 0; i--) { const u = g.units[i]; if (u.team !== t) continue; u.batch.release(u.slot); u.alive = false; g.units.splice(i, 1); }
  for (let i = g.blds.length - 1; i >= 0; i--) { const b = g.blds[i]; if (b.team !== t) continue; g.unplace(b); g.blds.splice(i, 1); }
  g.T[t].hallLost = false; g.recount();
}
/** First free spot for a building near (x, z). */
function spotNear(g, type, x, z) {
  const s = BD[type].size;
  for (let r = 0; r < 18; r++) for (let a = 0; a < 16; a++) { const cx = Math.round(x + Math.cos(a / 16 * 6.283) * r - s / 2), cz = Math.round(z + Math.sin(a / 16 * 6.283) * r - s / 2); if (g.canPlace(type, cx, cz)) return [cx, cz]; }
  return null;
}
const put = (g, team, type, x, z) => { const p = spotNear(g, type, x, z); return p ? g.placeBuilding(team, type, p[0], p[1], true) : null; };
const ageTo = (g, t, age) => { if (age >= 1) g.applyTech(t, 'feudal'); if (age >= 2) g.applyTech(t, 'kingdom'); };

export const MISSIONS = [
  {
    name: 'I. The Muster', map: 'riverlands', diff: 0, aiOff: true,
    brief: 'Bandits have built a camp across the river and raid our farms. Gather food, build a Barracks and advance to the Bronze Age. Then raise an army, cross the bridge and burn their camp.',
    goals: [
      { t: 'Build a Barracks', done: g => has(g, 0, 'barracks') },
      { t: 'Advance to the Bronze Age', done: g => g.T[0].age >= 1 },
      { t: 'Train 5 soldiers', done: g => g.ms.trained >= 5, n: g => [g.ms.trained, 5] },
      { t: 'Destroy the bandit camp', done: g => g.ms.camp.every(b => !b.alive), n: g => gone(g.ms.camp), at: g => g.ms.camp },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 250, w: 320, g: 150 }); clearTeam(g, 1);
      g.ms = { trained: 0, camp: [] };
      const c = put(g, 1, 'barracks', ...C(92, 40)); if (c) { c.maxHp = c.hp = 600; g.ms.camp.push(c); }
      const t = put(g, 1, 'tower', ...C(86, 46)); if (t) g.ms.camp.push(t);
      const [cx, cz] = C(88, 44); for (let i = 0; i < 4; i++) g.spawnUnit(1, 'sword', cx + i, cz);
      for (let i = 0; i < 2; i++) g.spawnUnit(1, 'archer', cx + 1 + i, cz + 2);
      g.onTrained2 = u => { if (u.team === 0 && u.type !== 'peasant') g.ms.trained++; };
    },
    tick(g) { // a small raid now and then keeps you on your toes
      if (!g.ms.raid && g.time > 300) { g.ms.raid = 1; const h = hall(g, 0); if (h) for (let i = 0; i < 3; i++) { const [rx, rz] = C(96, 30), u = g.spawnUnit(1, 'sword', rx + i, rz); g.amove(u, h.x, h.z); } g.onAlert?.(...C(96, 30), 'danger', 'Bandits are raiding your village!', 2, 3); }
    },
  },
  {
    name: 'II. Hold the Ford', map: 'riverlands', diff: 1, aiOff: true,
    brief: 'The Warlord\'s raiders cross the river in waves. Build walls, gates and towers, and keep your Town Hall standing until the relief army arrives in 8 minutes.',
    goals: [
      { t: 'Survive until relief arrives', done: g => g.time >= 480, timer: g => Math.max(0, 480 - g.time) },
      { t: 'Keep your Town Hall standing', done: g => !!hall(g, 0), keep: 1 },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 400, w: 700, g: 350, s: 400 }); clearTeam(g, 1); ageTo(g, 0, 1);
      const h = hall(g, 0); put(g, 0, 'barracks', h.x + 9, h.z - 6);
      for (let i = 0; i < 3; i++) g.spawnUnit(0, 'sword', h.x + 9 + i, h.z - 10);
      g.ms = { next: 50, wave: 0 };
    },
    tick(g) {
      if (g.time >= g.ms.next && g.time < 470) {
        const h = hall(g, 0); if (!h) return;
        g.ms.wave++; g.ms.next = g.time + 60;
        const n = Math.round(2 + g.ms.wave * 1.6), spawns = [C(108, 30), C(96, 14), C(114, 48)];
        for (let i = 0; i < n; i++) {
          const s = spawns[i % 3], r = Math.random(), ty = g.ms.wave >= 4 && r < .2 ? 'knight' : r < .5 ? 'sword' : r < .75 ? 'spear' : 'archer';
          const u = g.spawnUnit(1, ty, s[0] + (i % 2), s[1] + (i / 3 | 0)); g.amove(u, h.x + (Math.random() - .5) * 6, h.z + (Math.random() - .5) * 6);
        }
        if (g.ms.wave === 6) { const c = g.spawnUnit(1, 'hero', ...C(108, 26)); g.amove(c, h.x, h.z); }
        if (g.ms.wave >= 7) { const c = g.spawnUnit(1, 'catapult', ...C(104, 20)); g.amove(c, h.x, h.z); }
        g.recount(); g.onAlert?.(spawns[0][0], spawns[0][1], 'danger', `Raiders cross the river! Wave ${g.ms.wave} (${n} soldiers)`, 2, 3);
      }
      if (g.time >= 480 && !g.ms.relief) { g.ms.relief = 1; const h = hall(g, 0); if (h) for (let i = 0; i < 8; i++) g.spawnUnit(0, 'knight', h.x - 6 + i, h.z + 8); g.onAlert?.(h?.x ?? SIZE / 2, h?.z ?? SIZE / 2, 'good', 'The relief army has arrived!', 3, 3); }
    },
  },
  {
    name: 'III. The Commander\'s Road', map: 'forest', diff: 0, aiOff: true,
    brief: 'A bandit chief camps in the woods. This time you fight in person: press the Play as button with the crown and step into your hero, call your troops with Orders, use a special attack, and cut the chief down.',
    goals: [
      { t: 'Play as your hero (the button with the crown)', done: g => g.ms.led, glow: () => 'bLead' },
      { t: 'Give your troops an order from there (Orders)', done: g => g.ms.ord, glow: (g, a) => a.mode === 'pov' ? 'bOrders' : 'bLead' },
      { t: 'Use one of your hero\'s special attacks', done: g => g.ms.abil, at: g => g.ms.boss },
      { t: 'Defeat the bandit chief', done: g => g.ms.chief, at: g => g.ms.boss },
    ],
    setup(g, app) {
      Object.assign(g.T[0], { f: 300, w: 300, g: 200 }); clearTeam(g, 1); ageTo(g, 0, 1);
      const h = hall(g, 0), l = Math.hypot(SIZE / 2 - h.x, SIZE / 2 - h.z), dx = (SIZE / 2 - h.x) / l, dz = (SIZE / 2 - h.z) / l;
      for (let i = 0; i < 6; i++) g.spawnUnit(0, i < 4 ? 'sword' : 'spear', h.x + dx * 9 + i, h.z + dz * 9);
      for (let i = 0; i < 4; i++) g.spawnUnit(0, 'archer', h.x + dx * 7 + i, h.z + dz * 7 - 2);
      const cx = h.x + dx * 52, cz = h.z + dz * 52; g.ms = { pov: app.pov, at: [cx, cz] };
      const boss = g.spawnUnit(1, 'hero', cx, cz); g.ms.boss = boss;
      for (let i = 0; i < 6; i++) g.spawnUnit(1, i < 4 ? 'sword' : 'archer', cx + Math.cos(i) * 3, cz + Math.sin(i) * 3);
      g.onDeath2 = u => { if (u === g.ms.boss) { g.ms.chief = true; g.toast('The bandit chief has fallen!', 3); } };
      setTimeout(() => g.onAlert?.(cx, cz, 'info'), 1500);
    },
    tick(g) {
      const m = g.ms, me = g.units.find(u => u.possessed && u.team === 0);
      if (me) m.led = true;
      if (me && m.pov?.followers?.length) m.ord = true;
      if (!m.abil) for (const u of g.units) if (u.team === 0 && u.d.hero && u.abil && Object.values(u.abil).some(t => t > g.time)) m.abil = true;
    },
  },
  {
    name: 'IV. The Pirate Isle', map: 'sea', diff: 0, aiOff: true,
    brief: 'Pirates hold the island in the middle of the sea and their galleys sink our fishermen. Build a Dock on the shore and a fleet of Warships, sink the pirates, then land soldiers with a Transport Ship (or shoot from the water) and tear down their lookout.',
    goals: [
      { t: 'Build a Dock on the shore', done: g => has(g, 0, 'dock'), at: g => g.blds.find(b => b.alive && b.team === 0 && b.type === 'dock') || g.ms.shore },
      { t: 'Build 2 Warships', done: g => g.ms.ships >= 2, n: g => [g.ms.ships, 2] },
      { t: 'Sink the pirate galleys', done: g => g.ms.fleet.every(u => !u.alive), n: g => gone(g.ms.fleet), at: g => g.ms.fleet },
      { t: 'Destroy the pirate lookout on the island', done: g => g.ms.hold.every(b => !b.alive), at: g => g.ms.hold },
    ],
    setup(g, app) {
      Object.assign(g.T[0], { f: 500, w: 900, g: 450, s: 100 }); clearTeam(g, 1); ageTo(g, 0, 1);
      const h = hall(g, 0), c = SIZE / 2; put(g, 0, 'barracks', h.x + 9, h.z - 6);
      for (let i = 0; i < 2; i++) g.spawnUnit(0, 'peasant', h.x + 5 + i, h.z + 6);
      const bay = app.ai.findDockSpot(h); g.ms = { ships: 0, fleet: [], hold: [], shore: bay && { x: bay[0] + BD.dock.size / 2, z: bay[1] + BD.dock.size / 2 } };
      const t = put(g, 1, 'outpost', c - 2, c + 2); if (t) g.ms.hold.push(t);
      for (let i = 0; i < 4; i++) g.spawnUnit(1, i < 3 ? 'sword' : 'archer', c + Math.cos(i * 1.3) * 3, c + Math.sin(i * 1.3) * 3);
      for (let i = 0; i < 2; i++) { const a = i * 3.1 + 2.2, u = g.spawnUnit(1, 'warship', c + Math.cos(a) * 27, c + Math.sin(a) * 27); if (u) { u.maxHp = u.hp = 170; g.ms.fleet.push(u); } } // out of the tower's reach, toward each town
      setTimeout(() => g.onAlert?.(c, c, 'info'), 1500);
      g.onTrained2 = u => { if (u.team === 0 && u.type === 'warship') g.ms.ships++; };
    },
  },
  {
    name: 'V. The Highland Pass', map: 'highland', diff: 1,
    brief: 'Watchtowers guard the mountain passes. Build catapults at your Siege Workshop, smash the towers from range, then march on the Warlord\'s Town Hall.',
    goals: [
      { t: 'Destroy the pass towers', done: g => g.ms.towers.every(b => !b.alive), n: g => gone(g.ms.towers), at: g => g.ms.towers },
      { t: 'Destroy the Warlord\'s Town Hall', done: g => !hall(g, 1), at: g => hall(g, 1) },
    ],
    setup(g, app) {
      Object.assign(g.T[0], { f: 600, w: 700, g: 550, s: 300 }); ageTo(g, 0, 2); ageTo(g, 1, 2);
      const h = hall(g, 0), eh = hall(g, 1);
      for (const [ty, dx, dz] of [['barracks', 9, -5], ['smith', 1, -10], ['workshop', 10, 4]]) put(g, 0, ty, h.x + dx, h.z + dz);
      put(g, 1, 'barracks', eh.x - 8, eh.z + 3);
      g.ms = { towers: [] };
      for (const [px, pz] of (MAP.ridge?.passes || [C(40, 40), C(64, 64), C(88, 88)])) {
        for (const [ox, oz] of [[5, -2], [2, -5]]) { const t = put(g, 1, 'tower', px + ox, pz + oz); if (t) g.ms.towers.push(t); }
        for (let i = 0; i < 3; i++) g.spawnUnit(1, i ? 'spear' : 'archer', px + 6, pz - 6);
      }
      app.ai.setStyle('balanced'); app.ai.nextAttack = 420;
    },
  },
  {
    name: 'VI. The King\'s Castle', map: 'riverlands', diff: 1, aiOff: true,
    brief: 'The Warlord marches on the capital. Advance to the Castle Age, raise a Castle and train Royal Guards, then hold the Castle against his assault until he gives up.',
    goals: [
      { t: 'Advance to the Castle Age', done: g => g.T[0].age >= 3 },
      { t: 'Build a Castle', done: g => has(g, 0, 'castle') },
      { t: 'Train 3 Royal Guards at the Castle', done: g => g.ms.guards >= 3, n: g => [g.ms.guards, 3] },
      { t: 'Hold the Castle for 4 minutes', done: g => g.ms.held >= 240, timer: g => has(g, 0, 'castle') ? Math.max(0, 240 - g.ms.held) : 240, at: g => g.blds.find(b => b.alive && b.team === 0 && b.type === 'castle') },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 1600, w: 1100, g: 1300, s: 1100 }); clearTeam(g, 1); ageTo(g, 0, 2);
      const h = hall(g, 0);
      for (const [ty, dx, dz] of [['barracks', 10, -6], ['smith', 1, -11], ['range', 11, 5]]) put(g, 0, ty, h.x + dx, h.z + dz);
      for (let i = 0; i < 5; i++) g.spawnUnit(0, 'peasant', h.x + 5 + i % 3, h.z + 6 + (i / 3 | 0));
      for (let i = 0; i < 6; i++) g.spawnUnit(0, i < 3 ? 'sword' : 'archer', h.x + 9 + i, h.z - 11);
      g.ms = { guards: 0, held: 0, next: 150, wave: 0 };
      g.onTrained2 = u => { if (u.team === 0 && u.type === 'guard') g.ms.guards++; };
    },
    tick(g, dt) {
      const m = g.ms, up = has(g, 0, 'castle'), h = hall(g, 0); if (!h) return;
      if (up) { if (!m.held) { g.toast('The Castle stands! The Warlord throws everything at it.', 4); m.next = Math.min(m.next, g.time + 15); } m.held += dt; }
      if (g.time < m.next || m.held >= 235) return;
      m.wave++; m.next = g.time + (up ? 45 : 110);
      const aim = g.blds.find(b => b.alive && b.team === 0 && b.type === 'castle') || h, n = Math.min(16, Math.round(3 + m.wave * 1.5 + (up ? 3 : 0))), spawns = [C(108, 30), C(96, 14), C(114, 48)];
      for (let i = 0; i < n; i++) {
        const s = spawns[i % 3], r = Math.random(), ty = up && r < .2 ? 'knight' : r < .5 ? 'sword' : r < .7 ? 'spear' : r < .9 ? 'archer' : 'crossbow';
        const u = g.spawnUnit(1, ty, s[0] + (i % 2), s[1] + (i / 3 | 0)); g.amove(u, aim.x + (Math.random() - .5) * 8, aim.z + (Math.random() - .5) * 8);
      }
      if (up && m.wave % 2 === 0) { const c = g.spawnUnit(1, 'catapult', ...C(104, 20)); g.amove(c, aim.x, aim.z); }
      g.recount(); g.onAlert?.(spawns[0][0], spawns[0][1], 'danger', up ? `The Warlord storms the Castle! (${n} soldiers)` : `Raiders test your defences (${n} soldiers)`, 2, 3);
    },
  },
  {
    name: 'VII. Bannerfall', map: 'forest', diff: 2,
    brief: 'The final battle. The Warlord waits beyond the forest. Defeat him in battle and burn his Town Hall, and the valley is free.',
    goals: [
      { t: 'Defeat the Warlord (the enemy Commander)', done: g => g.ms.warlord, at: g => g.units.find(u => u.alive && u.team === 1 && u.d.hero && !u.fowHidden) || hall(g, 1) },
      { t: 'Destroy the Warlord\'s Town Hall', done: g => !hall(g, 1), at: g => hall(g, 1) },
    ],
    setup(g, app) { Object.assign(g.T[0], { f: 300, w: 300, g: 150 }); app.ai.setStyle('balanced'); g.ms = { warlord: false }; g.onDeath2 = u => { if (u.team === 1 && u.d.hero) { g.ms.warlord = true; g.toast('The Warlord has fallen!', 3); } }; },
  },
];
for (const m of MISSIONS) m.check = g => !hall(g, 0) ? 'lose' : m.goals.every(x => x.done(g)) ? 'win' : null;

// Progress = how many missions are won. v0.56 put three new missions in between, so it has a new key; old progress carries over.
const KEY = 'bf.campaign2', OLD = [0, 1, 2, 2, MISSIONS.length];
export function progress() {
  try { const v = localStorage.getItem(KEY); if (v != null) return Math.min(MISSIONS.length, Math.max(0, +v || 0)); return OLD[+(localStorage.getItem('bf.campaign') || 0)] || 0; } catch { return 0; }
}
export function saveProgress(n) { try { localStorage.setItem(KEY, String(Math.max(progress(), n))); } catch { /* ignore */ } }
