// Campaign: seven missions with their own goals, set-ups and maps (the first ones ported from the original prototype's campaign).
// Each mission teaches one part of the game: economy, walls, the hero view, ships, siege, the Castle; the last one uses it all.
// Missions unlock one after another; progress is kept on this device.
import { BD } from './data.js';
import { MAP, SIZE, cellWalk, navCell } from './world.js';
import { findPath, reachable } from './path.js';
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
/** The point `far` metres short of our Town Hall on the way they will come from (x, z). */
function wayIn(g, x, z, far) {
  const h = hall(g, 0), L = [{ x, z }, ...findPath(x, z, h.x, h.z, 6)];
  for (let i = L.length - 1; i > 0; i--) { const a = L[i], b = L[i - 1], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z)); for (let k = 0; k <= n; k++) { const p = { x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }; if (Math.hypot(p.x - h.x, p.z - h.z) >= far) return p; } }
  return { x, z };
}
/** A band of enemies: swordsmen, every third one an archer. They march on the town at once, unless they are told to wait. */
function band(g, n, x, z, wait) {
  const h = hall(g, 0), L = []; for (let i = 0; i < n; i++) { const u = g.spawnUnit(1, i % 3 === 2 ? 'archer' : 'sword', x + i % 4, z + (i >> 2)); if (h && !wait) g.amove(u, h.x + i % 3 - 1, h.z); L.push(u); }
  g.recount(); return L;
}
/** Where the enemy only waits for you (missions I, III, IV), bands come to your town now and then. Small ones at first, but who does nothing at all is overrun in the end. */
const raid = (g, every, send) => { const m = g.ms; if (g.time < m.next || !hall(g, 0)) return; m.next = g.time + every; m.raids++; send(some(g, Math.min(15, 3 + (m.raids * m.raids / 5 | 0)))); };
/** The enemy's strength, chosen on the campaign page: Squire, Knight or Warlord. by() picks a number, some() makes a band smaller or bigger. */
const by = (g, ...v) => v[g.diff], some = (g, n) => Math.max(1, Math.round(n * by(g, .75, 1, 1.35)));
const ageTo = (g, t, age) => { if (age >= 1) g.applyTech(t, 'feudal'); if (age >= 2) g.applyTech(t, 'kingdom'); };

export const MISSIONS = [
  {
    name: 'I. The Muster', learn: 'Farms, a Barracks and your first soldiers', map: 'riverlands', aiOff: true,
    brief: 'Bandits have built a camp across the river and raid our farms. Gather food, build a Barracks and advance to the Bronze Age. Then raise an army, cross the bridge and burn their camp.',
    won: 'The bandit camp is burnt, and the farms are safe.', star: ['Won within 12 minutes', g => g.time <= 720],
    tip: 'Build the Barracks in the first minutes and always keep a few soldiers at home: the bandits come back, and more of them every time.',
    goals: [
      { t: 'Build a Barracks', done: g => has(g, 0, 'barracks') },
      { t: 'Advance to the Bronze Age', done: g => g.T[0].age >= 1 },
      { t: 'Train 5 soldiers', done: g => g.ms.trained >= 5, n: g => [g.ms.trained, 5] },
      { t: 'Destroy the bandit camp', done: g => g.ms.camp.every(b => !b.alive), n: g => gone(g.ms.camp), at: g => g.ms.camp },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 250, w: 320, g: 150 }); clearTeam(g, 1);
      g.ms = { trained: 0, camp: [], next: 300, raids: 0 };
      const c = put(g, 1, 'barracks', ...C(92, 40)); if (c) { c.maxHp = c.hp = 600; g.ms.camp.push(c); }
      const t = put(g, 1, 'tower', ...C(86, 46)); if (t) g.ms.camp.push(t);
      const [cx, cz] = C(88, 44); for (let i = some(g, 4); i--;) g.spawnUnit(1, 'sword', cx + i, cz);
      for (let i = by(g, 1, 2, 3); i--;) g.spawnUnit(1, 'archer', cx + 1 + i, cz + 2);
      g.onTrained2 = u => { if (u.team === 0 && u.type !== 'peasant') g.ms.trained++; };
    },
    tick(g) { // while their Barracks stands, a raid now and then keeps you on your toes
      if (g.ms.camp.some(b => b.alive && b.type === 'barracks')) raid(g, 180, n => { band(g, n, ...C(96, 30)); g.onAlert?.(...C(96, 30), 'danger', 'Bandits are on their way to raid your village!', 2, 5); });
    },
  },
  {
    name: 'II. Hold the Ford', learn: 'Towers and walls against raiders', map: 'riverlands', aiOff: true,
    brief: 'The Warlord\'s raiders cross the river in waves. The gold arrow shows the way they come: put Watchtowers and a wall there, with your soldiers behind it. Keep your Town Hall standing until the relief army arrives in 8 minutes.',
    won: 'The relief army is here. The ford is held!', star: ['Town Hall hardly touched', g => hall(g, 0)?.hp >= hall(g, 0)?.maxHp * .75],
    tip: 'Put two Watchtowers where the gold arrow points and a Barracks behind them. Train Spearmen and Archers without a break, and send your men at the catapults first.',
    goals: [
      { t: 'Survive until relief arrives', done: g => g.time >= 480, timer: g => Math.max(0, 480 - g.time), at: g => g.ms.way },
      { t: 'Keep your Town Hall standing', done: g => !!hall(g, 0), keep: 1 },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 400, w: 700, g: 350, s: 400 }); clearTeam(g, 1); ageTo(g, 0, 1);
      const h = hall(g, 0); put(g, 0, 'barracks', h.x + 9, h.z - 6);
      for (let i = 0; i < 3; i++) g.spawnUnit(0, 'sword', h.x + 9 + i, h.z - 10);
      for (let i = 0; i < 4; i++) g.spawnUnit(0, 'peasant', h.x - 6 + i, h.z + 7);
      g.ms = { next: 80, wave: 0, way: wayIn(g, ...C(108, 30), 27) };
    },
    tick(g) {
      if (g.time >= g.ms.next && g.time < 470) {
        const h = hall(g, 0); if (!h) return;
        g.ms.wave++; g.ms.next = g.time + 60;
        const n = Math.round((2.4 + g.ms.wave * 1.45) * by(g, .9, 1, 1.35)), spawns = [C(108, 30), C(96, 14), C(114, 48)];
        for (let i = 0; i < n; i++) {
          const s = spawns[i % 3], r = Math.random(), ty = g.ms.wave >= 5 && r < .2 ? 'knight' : r < .5 ? 'sword' : r < .75 ? 'spear' : 'archer';
          const u = g.spawnUnit(1, ty, s[0] + (i % 2), s[1] + (i / 3 | 0)); g.amove(u, h.x + (Math.random() - .5) * 6, h.z + (Math.random() - .5) * 6);
        }
        if (g.ms.wave === 6) { const c = g.spawnUnit(1, 'hero', ...C(108, 26)); g.amove(c, h.x, h.z); }
        if (g.ms.wave > 2 && g.ms.wave < 6) g.amove(g.spawnUnit(1, 'catapult', ...C(104, 30)), h.x, h.z); // (slow: they get there for the last three minutes)
        g.recount(); g.onAlert?.(spawns[0][0], spawns[0][1], 'danger', `Raiders cross the river! Wave ${g.ms.wave} (${n} soldiers)`, 2, 3);
      }
      if (g.time >= 466 && !g.ms.relief) { g.ms.relief = 1; const h = hall(g, 0); if (h) for (let i = 0; i < 8; i++) g.amove(g.spawnUnit(0, 'knight', h.x - 6 + i, h.z + 8), g.ms.way.x + i - 4, g.ms.way.z); g.onAlert?.(h?.x ?? SIZE / 2, h?.z ?? SIZE / 2, 'good', 'The relief army has arrived!', 3, 3); }
    },
  },
  {
    name: 'III. The Commander\'s Road', learn: 'Fight in person, in hero view', map: 'forest', aiOff: true,
    brief: 'A bandit chief camps deep in the woods, and his men watch the road. This time you fight in person: press the Play as button with the crown to step into your hero, call your troops with Orders, clear the road, use your special attacks, and cut the chief down.',
    won: 'The bandit chief is beaten, and the road is open.', star: ['Won within 6 minutes', g => g.time <= 360],
    tip: 'Don\'t wait too long: bands of bandits come to your town now and then. Take all your men along, press Orders and Follow, and strike first.',
    goals: [
      { t: 'Play as your hero (the button with the crown)', done: g => g.ms.led, glow: () => 'bLead' },
      { t: 'Give your troops an order from there (Orders)', done: g => g.ms.ord, glow: (g, a) => a.mode === 'pov' ? 'bOrders' : 'bLead' },
      { t: 'Clear the guards off the road', done: g => g.ms.posts.every(P => P.every(u => !u.alive)), n: g => [g.ms.posts.filter(P => P.every(u => !u.alive)).length, g.ms.posts.length], at: g => g.ms.posts.flat() },
      { t: 'Use one of your hero\'s special attacks', done: g => g.ms.abil, at: g => g.ms.boss },
      { t: 'Defeat the bandit chief', done: g => g.ms.chief, at: g => g.ms.boss },
    ],
    setup(g, app) {
      Object.assign(g.T[0], { f: 300, w: 300, g: 200 }); clearTeam(g, 1); ageTo(g, 0, 1);
      const h = hall(g, 0), l = Math.hypot(SIZE / 2 - h.x, SIZE / 2 - h.z), dx = (SIZE / 2 - h.x) / l, dz = (SIZE / 2 - h.z) / l;
      for (let i = 0; i < 8; i++) g.spawnUnit(0, i < 5 ? 'sword' : 'spear', h.x + dx * 9 + i, h.z + dz * 9);
      for (let i = 0; i < 4; i++) g.spawnUnit(0, 'archer', h.x + dx * 7 + i, h.z + dz * 7 - 2);
      // three guard posts along the forest road, too far apart to help each other, then the chief's camp in a clearing
      const [cx, cz] = [SIZE * .64, SIZE * .36], at = far => { const p = wayIn(g, cx, cz, far); return [p.x, p.z]; };
      g.ms = { pov: app.pov, hud: app.pvh, at: [cx, cz], posts: [band(g, some(g, 3), ...at(32), 1), band(g, some(g, 5), ...at(64), 1), band(g, some(g, 6), ...at(112), 1)], next: 480, raids: 0 }; app.pvh.ordered = false;
      put(g, 1, 'outpost', ...at(70)); put(g, 1, 'outpost', ...at(118)); put(g, 1, 'house', cx + 6, cz - 3); put(g, 1, 'house', cx - 2, cz - 8);
      const boss = g.spawnUnit(1, 'hero', cx, cz); boss.hp = boss.maxHp = by(g, 850, 1100, 1450); g.ms.boss = boss;
      for (let i = some(g, 7); i--;) g.spawnUnit(1, ['sword', 'spear', 'archer'][i % 3], cx + Math.cos(i) * 3, cz + Math.sin(i) * 3);
      g.onDeath2 = u => { if (u === g.ms.boss) { g.ms.chief = true; g.toast('The bandit chief has fallen!', 3); } };
    },
    tick(g) {
      const m = g.ms, me = g.units.find(u => u.possessed && u.team === 0);
      if (me) m.led = true;
      if (me && (m.pov?.followers?.length || m.hud?.ordered)) m.ord = true;
      if (!m.abil) for (const u of g.units) if (u.team === 0 && u.d.hero && u.abil && Object.values(u.abil).some(t => t > g.time)) m.abil = true;
      if (g.hero && !g.hero.alive) m.fell = true;
      else if (m.fell && g.hero) { // back on his feet, and hardly anyone left to lead: some of the town come along
        m.fell = false; const h = hall(g, 0), men = g.units.filter(u => u.alive && u.team === 0 && u.d.acq && !u.d.hero).length;
        if (h && men < 4) { for (let i = by(g, 6, 5, 4); i--;) g.spawnUnit(0, i % 3 === 2 ? 'archer' : i % 2 ? 'spear' : 'sword', h.x + 5 + i % 3, h.z + 5 + (i / 3 | 0)); g.recount(); g.toast('Men of the town take up arms to follow you. Call them: Orders, Follow.', 4); }
      }
      if (m.boss.alive) raid(g, 180, n => { band(g, n + 1, ...m.at); g.onAlert?.(...m.at, 'danger', 'The chief sends his men to raid your town!', 2, 5); });
    },
  },
  {
    name: 'IV. The Pirate Isle', learn: 'A Dock, warships and a landing', map: 'sea', aiOff: true,
    brief: 'Pirates hold the island in the middle of the sea and their galleys sink our fishermen. Build a Dock on the shore and a fleet of Warships, sink the pirates, then land soldiers with a Transport Ship (or shoot from the water) and tear down their lookout.',
    won: 'The pirates are at the bottom of the sea, and our boats can fish again.', star: ['Won within 10 minutes', g => g.time <= 600],
    tip: 'The pirates land on your shore now and then. Keep some Archers and a Watchtower at home while your ships are out.',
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
      const bay = app.ai.findDockSpot(h); g.ms = { ships: 0, fleet: [], hold: [], shore: bay && { x: bay[0] + BD.dock.size / 2, z: bay[1] + BD.dock.size / 2 }, next: 400, raids: 0, party: [], boat: null, beach: null };
      for (let r = 26, d = 1e9; r < 60 && !g.ms.beach; r += 3) for (let k = 0; k < 64; k++) { // where pirates land: a beach near the town, but not right at the Dock
        const x = h.x + Math.cos(k / 64 * 6.283) * r, z = h.z + Math.sin(k / 64 * 6.283) * r, off = bay ? Math.hypot(x - bay[0], z - bay[1]) : 99; if (off < 15 || !cellWalk(x | 0, z | 0)) continue;
        const q = reachable(cellWalk, h.x + h.size, h.z, x, z); if (Math.hypot(q.x - x, q.z - z) > 1) continue; let sea = 0; for (let i = 0; i < 8; i++) if (navCell(x + Math.cos(i * .785) * 3.5 | 0, z + Math.sin(i * .785) * 3.5 | 0)) sea++;
        if (sea > 1 && off < d) { d = off; g.ms.beach = { x, z }; }
      }
      const t = put(g, 1, 'outpost', c - 2, c + 2); if (t) g.ms.hold.push(t);
      for (let i = some(g, 4); i--;) g.spawnUnit(1, i < 3 ? 'sword' : 'archer', c + Math.cos(i * 1.3) * 3, c + Math.sin(i * 1.3) * 3);
      for (let i = 0; i < by(g, 2, 2, 3); i++) { const a = i * 3.1 + 2.2, u = g.spawnUnit(1, 'warship', c + Math.cos(a) * 27, c + Math.sin(a) * 27); if (u) { u.maxHp = u.hp = by(g, 170, 210, 260); g.ms.fleet.push(u); } } // out of the tower's reach, toward each town
      setTimeout(() => g.onAlert?.(c, c, 'info'), 1500);
      g.onTrained2 = u => { if (u.team === 0 && u.type === 'warship') g.ms.ships++; };
    },
    tick(g) { // landing parties: they can be met on the beach, or their ship sunk on the way
      const m = g.ms, h = hall(g, 0), c = SIZE / 2; if (!h || !m.beach) return;
      if (m.hold.some(b => b.alive)) raid(g, 160, n => {
        const s = m.boat?.alive && m.boat.d.carry >= n ? m.boat : g.spawnUnit(1, n > 10 ? 'cog' : 'transport', c - 14, c + 14); m.boat = s; for (const u of band(g, n, s.x, s.z, 1)) { u.boarded = s; s.cargo.push(u); m.party.push(u); }
        g.setTask(s, { type: 'unload', x: m.beach.x, z: m.beach.z }); g.onAlert?.(s.x, s.z, 'danger', 'Pirates are coming ashore to raid your town!', 2, 5);
      });
      m.party = m.party.filter(u => u.alive); for (const u of m.party) if (!u.boarded && u.task.type === 'idle') g.amove(u, h.x, h.z);
      if (m.boat?.alive && !m.boat.cargo.length && m.boat.task.type === 'idle' && Math.hypot(m.boat.x - c + 14, m.boat.z - c - 14) > 8) g.moveTo(m.boat, c - 14, c + 14); // back to the island
    },
  },
  {
    name: 'V. The Highland Pass', learn: 'Catapults against towers', map: 'highland',
    brief: 'Watchtowers guard the mountain passes. Build catapults at your Siege Workshop, smash the towers from range, then march on the Warlord\'s Town Hall.',
    won: 'The pass is open, and the Warlord has lost his town.', star: ['Won within 16 minutes', g => g.time <= 960],
    tip: 'Build two or three Catapults first: they break towers from further away than the towers can shoot. Keep your soldiers in front of them, and buy the upgrades of the Blacksmith before you march.',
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
        for (const [ox, oz] of by(g, [[5, -2]], [[5, -2], [2, -5]], [[5, -2], [2, -5]])) { const t = put(g, 1, 'tower', px + ox, pz + oz); if (t) g.ms.towers.push(t); }
        for (let i = some(g, 3); i--;) g.spawnUnit(1, i ? 'spear' : 'archer', px + 6, pz - 6);
      }
      app.ai.setStyle('outpost'); app.ai.nextAttack = 420; // (he has his towers: his army is smaller than in a free game)
    },
  },
  {
    name: 'VI. The King\'s Castle', learn: 'The Castle Age and Royal Guards', map: 'riverlands', aiOff: true,
    brief: 'The Warlord marches on the capital. Advance to the Castle Age, raise a Castle and train Royal Guards, then hold the Castle against his assault until he gives up.',
    won: 'The Castle stands. The Warlord gives up the siege!', star: ['Castle hardly touched', g => { const b = g.blds.find(o => o.alive && o.team === 0 && o.type === 'castle'); return b?.hp >= b?.maxHp * .75; }],
    tip: 'Walls and towers win you time while you save for the Castle. Send your men out against the catapults: nothing else can break your walls so fast.',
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
      const aim = g.blds.find(b => b.alive && b.team === 0 && b.type === 'castle') || h, n = some(g, Math.min(16, 3 + m.wave * 1.5 + (up ? 3 : 0))), spawns = [C(108, 30), C(96, 14), C(114, 48)];
      for (let i = 0; i < n; i++) {
        const s = spawns[i % 3], r = Math.random(), ty = up && r < .2 ? 'knight' : r < .5 ? 'sword' : r < .7 ? 'spear' : r < .9 ? 'archer' : 'crossbow';
        const u = g.spawnUnit(1, ty, s[0] + (i % 2), s[1] + (i / 3 | 0)); g.amove(u, aim.x + (Math.random() - .5) * 8, aim.z + (Math.random() - .5) * 8);
      }
      if (up && m.wave % 2 === 0) { const c = g.spawnUnit(1, 'catapult', ...C(104, 20)); g.amove(c, aim.x, aim.z); }
      g.recount(); g.onAlert?.(spawns[0][0], spawns[0][1], 'danger', up ? `The Warlord storms the Castle! (${n} soldiers)` : `Raiders test your defences (${n} soldiers)`, 2, 3);
    },
  },
  {
    name: 'VII. Bannerfall', learn: 'Everything you have learned', map: 'forest',
    brief: 'The final battle. The Warlord waits beyond the forest, and everybody who came through the war with you stands at your side. Defeat him in battle and burn his Town Hall, and the valley is free.',
    won: 'The Warlord is beaten, and the valley is free!', star: ['Won within 25 minutes', g => g.time <= 1500],
    tip: 'Don\'t march with less than 25 soldiers, and buy the upgrades of the Blacksmith first. Catapults bring down his Town Hall, your men keep them safe.',
    goals: [
      { t: 'Defeat the Warlord (the enemy Commander)', done: g => g.ms.warlord, at: g => g.units.find(u => u.alive && u.team === 1 && u.d.hero && !u.fowHidden) || hall(g, 1) },
      { t: 'Destroy the Warlord\'s Town Hall', done: g => !hall(g, 1), at: g => hall(g, 1) },
    ],
    setup(g, app) { // (the whole Warlord this time, so you begin with the men and women who came through the war with you)
      Object.assign(g.T[0], { f: 500, w: 500, g: 300, s: 150 }); ageTo(g, 0, 1); const h = hall(g, 0); put(g, 0, 'barracks', h.x + 9, h.z - 6);
      for (let i = 0; i < 5; i++) g.spawnUnit(0, 'peasant', h.x - 6 + i, h.z + 7);
      for (let i = 0; i < 6; i++) g.spawnUnit(0, ['sword', 'spear', 'archer'][i % 3], h.x + 9 + i, h.z - 10);
      app.ai.setStyle(by(g, 'outpost', 'outpost', 'balanced')); g.ms = { warlord: false }; g.onDeath2 = u => { if (u.team === 1 && u.d.hero) { g.ms.warlord = true; g.toast('The Warlord has fallen!', 3); } };
    },
  },
];
for (const m of MISSIONS) m.check = g => !hall(g, 0) ? 'lose' : m.goals.every(x => x.done(g)) ? 'win' : null;

// Progress = how many missions are won. v0.56 put three new missions in between, so it has a new key; old progress carries over.
const KEY = 'bf.campaign2', OLD = [0, 1, 2, 2, MISSIONS.length];
export function progress() {
  try { const v = localStorage.getItem(KEY); if (v != null) return Math.min(MISSIONS.length, Math.max(0, +v || 0)); return OLD[+(localStorage.getItem('bf.campaign') || 0)] || 0; } catch { return 0; }
}
export function saveProgress(n) { try { localStorage.setItem(KEY, String(Math.max(progress(), n))); } catch { /* ignore */ } }

// Stars: one for winning, one if the hero never fell, and one of the mission's own (star). The best result of each mission is kept on this device.
const STARS = 'bf.stars';
export const starsOf = g => [['Mission won', true], [`Your ${g.heroType(0) === 'wizard' ? 'Wizard' : 'Commander'} never fell`, !g.T[0].sum?.hero], [g.mission.star[0], !!g.mission.star[1](g)]];
export function stars() { let l = null; try { l = JSON.parse(localStorage.getItem(STARS)); } catch { /* ignore */ } return MISSIONS.map((m, i) => Math.min(3, Math.max(0, (Array.isArray(l) && l[i] | 0) || 0))); }
export function saveStars(i, n) { const l = stars(); l[i] = Math.max(l[i], n); try { localStorage.setItem(STARS, JSON.stringify(l)); } catch { /* ignore */ } }
