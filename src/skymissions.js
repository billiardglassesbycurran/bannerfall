// The second chapter of the campaign, Skyfall: five missions about the Skyborn, told from both sides. They need nothing of the first chapter.
// me: 'skyborn' = you lead them (the Captain), foe: 'skyborn' = they are the enemy. Everything else is explained in campaign.js; what the
// missions have in common (drop pods, bands, the chosen strength) is in missionkit.js.
import { SIZE } from './world.js';
import { DAY } from './sky.js';
import { C, hall, gone, has, clearTeam, put, wayIn, band, raid, by, some, ageTo, near, leader, promote, pod, pods, drop, side, homeward } from './missionkit.js';

/** Everybody who can fight for you right now, the hero too. */
const army = g => g.units.reduce((n, u) => n + (u.alive && u.team === 0 && u.d.acq && u.type !== 'peasant' && !u.d.ship ? 1 : 0), 0);
/** n of them for a raid: Troopers, every fourth one a Scorcher. */
const squad = n => Array.from({ length: n }, (_, i) => (i % 4 === 3 ? 'scorcher' : 'trooper'));
/** Pods with these people come down round your town, four in each; they go for it at once. from = which way (an angle), undefined = from anywhere. */
function starfall(g, types, r0, r1, from) {
  const h = hall(g, 0); let at = null; for (let i = 0; i < types.length; i += 4) { const p = drop(g, h.x, h.z, r0, r1, at ? Math.atan2(at.x - h.x, at.z - h.z) : from); if (!p) continue; pod(g, 1, p.x, p.z, types.slice(i, i + 4), h); at = at || p; }
  return at;
}
/** Guards who wait at a place. */
const guards = (g, types, x, z) => types.map((t, i) => g.spawnUnit(1, t, x + Math.cos(i * 2.4) * (1.5 + i * .3), z + Math.sin(i * 2.4) * (1.5 + i * .3))).filter(Boolean);
/** The hour of the day (0 morning, .5 afternoon, .73 to .97 night), whatever the settings say, and a clear sky. */
const hour = (g, k) => { g.cycle = true; Object.assign(g.env, { tod: k * DAY, weather: 'clear', wT: 99 }); };

export const SKY_MISSIONS = [
  {
    name: 'I. Falling Stars', learn: 'Meet the Skyborn: cut their power', map: 'riverlands', foe: 'skyborn', aiOff: true,
    brief: 'Last night the stars fell on the valley. Strangers in iron suits have landed across the river, and their guns shoot at everybody who comes near. But the guns live on the glowing Reactors around the camp. Gather an army, break the Reactors, and the guns go dark. Then tear down the Drop Bay.',
    won: 'The camp is broken. But that was only the first ship.', star: ['Won within 12 minutes', g => g.time <= 720],
    tip: 'Keep away from the Sentry Guns until the last Reactor is broken: walk round the camp from one Reactor to the next. Swordsmen are quick to break them, Archers keep the Troopers busy.',
    goals: [
      { t: 'Gather an army of 20', done: g => g.ms.men >= 20, n: g => [g.ms.men, 20] },
      { t: 'Break the Reactors: the guns go dark', done: g => g.ms.cells.every(b => !b.alive), n: g => gone(g.ms.cells), at: g => g.ms.cells },
      { t: 'Tear down the Drop Bay', done: g => g.ms.bay.every(b => !b.alive), at: g => g.ms.bay },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 450, w: 450, g: 280, s: 120 }); clearTeam(g, 1); ageTo(g, 0, 1); const h = hall(g, 0);
      put(g, 0, 'barracks', h.x + 9, h.z - 6); put(g, 0, 'range', h.x + 11, h.z + 5); put(g, 0, 'house', h.x - 8, h.z - 2);
      for (let i = 0; i < 5; i++) g.spawnUnit(0, 'peasant', h.x - 6 + i, h.z + 7);
      for (let i = 0; i < 8; i++) g.spawnUnit(0, i < 4 ? 'sword' : 'archer', h.x + 8 + i % 4, h.z - 11 - (i >> 2) * 1.5);
      const m = g.ms = { men: 0, cells: [], bay: [], guns: [], dark: 0, next: by(g, 230, 170, 130), raids: 0, pods: [], left: [] }, add = (L, ty, x, z) => { const b = put(g, 1, ty, ...C(x, z)); if (b) L.push(b); return b; };
      add(m.bay, 'dropbay', 95, 33); for (const [x, z] of [[85, 38], [95, 45], [88, 28]].slice(0, by(g, 2, 3, 3))) add(m.guns, 'sentry', x, z);
      for (const [x, z] of [[72, 22], [110, 50], [112, 20]]) { const b = add(m.cells, 'reactor', x, z); if (b) guards(g, squad(by(g, 2, 3, 5)), b.x - 3, b.z + 3); }
      guards(g, squad(some(g, 8)), ...C(92, 38));
    },
    tick(g) {
      const m = g.ms; m.men = Math.max(m.men, army(g)); pods(g);
      if (!m.dark && m.cells.every(b => !b.alive)) { m.dark = 1; const b = m.guns.find(b => b.alive) || m.bay[0]; if (g.onSay) g.onSay('stars4', b, 'good'); else g.onAlert?.(b.x, b.z, 'good', 'No more power: their guns have gone dark!', 3, 5); }
      if (m.dark) for (const b of m.guns) b.atkCd = 2; // (a gun without power never gets to its next shot)
      else if (m.bay.some(b => b.alive)) raid(g, by(g, 170, 130, 110), n => { const p = starfall(g, squad(n), 40, 54); if (p) g.onAlert?.(p.x, p.z, 'danger', `A star falls in the ${side(g, p)}! Raiders are coming out of it.`, 2, 5); });
    },
  },
  {
    name: 'II. The Long Night', learn: 'Towers and Archers against what falls and flies', map: 'forest', foe: 'skyborn', aiOff: true,
    brief: 'They know where we live now. The sun is going down, and when it is dark their pods will fall all around the town. No sword reaches what flies: build Watchtowers and train Archers. Hold the Town Hall until the sun comes up.',
    won: 'The sun is up, and the sky is empty. The town still stands!', star: ['Town Hall hardly touched', g => hall(g, 0)?.hp >= hall(g, 0)?.maxHp * .75],
    tip: 'Two Watchtowers on each side of the Town Hall see the whole night through. Train Archers against the Gunships and keep Spearmen or Swordsmen beside them: the Troopers come from another side each time.',
    goals: [
      { t: 'Hold out until sunrise', done: g => g.time >= 480, timer: g => Math.max(0, 480 - g.time) },
      { t: 'Keep your Town Hall standing', done: g => !!hall(g, 0), keep: 1 },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 600, w: 800, g: 450, s: 600 }); clearTeam(g, 1); ageTo(g, 0, 1); const h = hall(g, 0);
      for (const [ty, dx, dz] of [['barracks', 9, -7], ['range', 11, 5], ['house', -9, -3], ['house', -9, 3], ['tower', 6, -13]]) put(g, 0, ty, h.x + dx, h.z + dz);
      for (let i = 0; i < 7; i++) g.spawnUnit(0, 'peasant', h.x - 6 + i, h.z + 8);
      for (let i = 0; i < 8; i++) g.spawnUnit(0, ['sword', 'archer', 'spear', 'archer'][i % 4], h.x + 6 + i % 4, h.z - 9 - (i >> 2) * 1.5);
      g.ms = { next: 70, wave: 0, pods: [], turn: Math.random() * 6 }; hour(g, .71);
    },
    tick(g) {
      const m = g.ms, h = hall(g, 0); hour(g, .71 + Math.min(1, g.time / 480) * .285); pods(g); if (!h || g.time < m.next || g.time > 440) return; // (the last ones at 7:10)
      const w = ++m.wave; m.next = g.time + 56; m.turn += 1.9 + Math.random() * 1.6; // another side each time
      const from = m.turn, foot = squad(some(g, by(g, 1.6, 2, 2) + w * by(g, .8, 1.4, 1.2))), air = [], far = { x: h.x + Math.sin(from) * 70, z: h.z + Math.cos(from) * 70 }; if (w > 2) for (let i = some(g, w * by(g, .45, .6, .5)); i--;) air.push('skimmer'); if (w > 3) for (let i = some(g, (w - 2) * by(g, .4, .6, .5)); i--;) air.push('gunship'); if (w > 4) air.push(...Array(by(g, 1, 2, 2)).fill('ironclad'));
      const p = starfall(g, foot, 38, 48, from), q = wayIn(g, Math.min(SIZE - 12, Math.max(12, far.x)), Math.min(SIZE - 12, Math.max(12, far.z)), 58);
      for (const [i, t] of air.entries()) { const u = g.spawnUnit(1, t, q.x + i % 3 * 2, q.z + (i / 3 | 0) * 2); if (u) g.amove(u, h.x, h.z); } g.recount();
      if (air.includes('gunship')) g.onSay?.('night3'); const o = p || q; g.onAlert?.(o.x, o.z, 'danger', `Stars fall in the ${side(g, o)}! Wave ${w}${air.includes('gunship') ? ': Gunships' : ''}`, 2, 5);
    },
  },
  {
    name: 'III. Stranded', learn: 'Lead the Skyborn: ore, energy, drops', map: 'riverlands', me: 'skyborn', aiOff: true,
    brief: 'Now see it with their eyes. A burning ship falls out of the sky with the last of the crew, and you are their Captain. You never wanted a war, but the people of this valley come with torches. Dig ore with your robots, call down Reactors and a Drop Bay, and drive the hunters out of their camp.',
    won: 'The hunters are gone, and the ship can be repaired in peace.', star: ['Won within 12 minutes', g => g.time <= 720],
    tip: 'Robots first: four or five of them on the ore, then Reactors for energy. Eight Troopers with two Scorchers in front of them are enough for the camp, with the Captain at their head.',
    goals: [
      { t: 'Put 4 Mining Robots to work', done: g => g.ms.bots >= 4, n: g => [g.ms.bots, 4] },
      { t: 'Call down a Reactor', done: g => g.ms.cell || has(g, 0, 'reactor') },
      { t: 'Call down a Drop Bay', done: g => g.ms.bay || has(g, 0, 'dropbay') },
      { t: 'Train 6 Troopers or Scorchers', done: g => g.ms.trained >= 6, n: g => [g.ms.trained, 6] },
      { t: 'Destroy the hunters\' camp', done: g => g.ms.camp.every(b => !b.alive), n: g => gone(g.ms.camp), at: g => g.ms.camp },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 240, g: 260 }); clearTeam(g, 1);
      const m = g.ms = { bots: 1, cell: false, bay: false, trained: 0, camp: [], next: by(g, 260, 210, 180), raids: 0 };
      for (const [ty, x, z] of [['barracks', 92, 40], ['tower', 85, 46], ['tower', 97, 47]].slice(0, by(g, 2, 3, 3))) { const b = put(g, 1, ty, ...C(x, z)); if (b) m.camp.push(b); } if (m.camp[0]) m.camp[0].hp = m.camp[0].maxHp = 900;
      const [x, z] = C(89, 45); band(g, some(g, 11), x, z, 1); for (let i = by(g, 0, 2, 4); i--;) g.spawnUnit(1, 'knight', x - 2 - i * 2, z - 3);
      g.onTrained2 = u => { if (u.team === 0 && u.type !== 'peasant') m.trained = g.ms.trained = g.ms.trained + 1; };
    },
    tick(g) {
      const m = g.ms; m.bots = Math.max(m.bots, g.units.reduce((n, u) => n + (u.alive && u.team === 0 && u.type === 'peasant' ? 1 : 0), 0)); m.cell = m.cell || has(g, 0, 'reactor'); m.bay = m.bay || has(g, 0, 'dropbay');
      if (m.camp.some(b => b.alive && b.type === 'barracks')) raid(g, by(g, 175, 140, 120), n => { band(g, n, ...C(98, 32)); g.onAlert?.(...C(98, 32), 'danger', 'Hunters with torches are on their way to your ship!', 2, 5); });
    },
  },
  {
    name: 'IV. The Lost Crews', learn: 'Fight as the Captain, with the ship above you', map: 'forest', me: 'skyborn', aiOff: true,
    brief: 'Four pods went down in the great forest, and nobody came back from them. The Black Knight and his men hunt whoever is still alive. Take your squad, go in person (the button with the crown), find the crews and bring them home. Your ship in orbit is with you: point, and it strikes.',
    won: 'The crews are safe, and the Black Knight hunts nobody any more.', star: ['Won within 9 minutes', g => g.time <= 540],
    tip: 'Every crew you find fights at your side, so fetch the nearest one first. Use the Orbital Strike where they stand close together, and the Stasis Field when they are all around you.',
    goals: [
      { t: 'Play as the Captain (the button with the crown)', done: g => g.ms.led, glow: () => 'bLead' },
      { t: 'Find the lost crews', done: g => g.ms.lost.every(o => o.found), n: g => [g.ms.lost.filter(o => o.found).length, g.ms.lost.length], at: g => g.ms.lost.filter(o => !o.found).map(o => o.b) },
      { t: 'Call an Orbital Strike', done: g => g.ms.struck || g.ms.beaten, glow: (g, a) => (a.mode === 'pov' ? null : 'bLead') },
      { t: 'Defeat the Black Knight', done: g => g.ms.beaten, at: g => g.ms.boss, boss: g => g.ms.boss },
    ],
    setup(g) {
      Object.assign(g.T[0], { f: 200, g: 200 }); clearTeam(g, 1); const h = hall(g, 0); h.progress = .985; // (the ship touches down as the story begins)
      const l = Math.hypot(SIZE / 2 - h.x, SIZE / 2 - h.z), dx = (SIZE / 2 - h.x) / l, dz = (SIZE / 2 - h.z) / l; for (let i = 0; i < 5; i++) g.spawnUnit(0, i < 4 ? 'trooper' : 'scorcher', h.x + dx * 11 + i * 1.6 - 3, h.z + dz * 11 + i * 1.6 - 3);
      const [cx, cz] = [SIZE * .66, SIZE * .34], m = g.ms = { lost: [], pods: [], led: false, struck: false, beaten: false, boss: null, next: 420, raids: 0, at: [cx, cz] };
      // the pods lie to the left and to the right of the road through the forest, each with hunters around it
      [[42, 1, ['trooper', 'trooper', 'scorcher'], 3], [78, -1, ['scorcher', 'scorcher', 'trooper'], 4], [112, 1, ['trooper', 'trooper', 'trooper', 'scorcher'], 6], [0, 0, ['ironclad', 'ironclad'], 7]].forEach(([far, s, crew, n]) => {
        const p = far ? wayIn(g, cx, cz, far) : { x: cx, z: cz }, q = drop(g, p.x + dz * s * 18, p.z - dx * s * 18, 0, 9) || drop(g, p.x, p.z, 3, 14) || p, o = pod(g, 0, q.x, q.z, crew, null, true); if (!o) return; o.b.hp = o.b.maxHp = 4000; m.lost.push({ b: o.b, L: o.L, found: false, men: band(g, some(g, n), o.b.x + 3, o.b.z - 4, 1) });
      });
      m.pods = []; const boss = m.boss = g.spawnUnit(1, 'blackknight', cx + 4, cz - 3); boss.hp = boss.maxHp = by(g, 900, 1200, 1600);
      g.onDeath2 = u => { if (u === g.ms.boss) { g.ms.beaten = true; g.toast('The Black Knight has fallen!', 3); } };
    },
    tick(g) {
      const m = g.ms; if (g.units.some(u => u.possessed && u.d.hero && u.team === 0)) m.led = true; if (near(m.boss, g.hero, 22)) g.onSay?.('crews6'); if (g.strikes?.some(s => s.team === 0) || g.hero?.abil?.strike > g.time) m.struck = true;
      for (const o of m.lost) {
        o.b.quiet = true; // (the hunters watch it and wait for who comes out)
        if (!o.found && (!o.b.alive || !o.b.cargo?.length || g.units.some(u => u.alive && u.team === 0 && !u.boarded && Math.hypot(u.x - o.b.x, u.z - o.b.z) < 9))) { // the hatch opens
          o.found = true; if (o.b.alive && o.b.cargo?.length) g.ungarrison(o.b); const hero = g.hero?.alive ? g.hero : null; for (const u of o.L) if (u.alive) { u.boarded = null; if (hero && Math.hypot(hero.x - u.x, hero.z - u.z) < 40) g.amove(u, hero.x + (Math.random() - .5) * 5, hero.z + (Math.random() - .5) * 5); }
          const n = m.lost.filter(o => !o.found).length; g.onAlert?.(o.b.x, o.b.z, 'good', n ? `You have found a crew: ${o.L.length} more for your squad. ${n} to go.` : 'That was the last crew. Now for the Black Knight!', 2, 4); g.onSay?.(n ? 'crews4' : 'crews5');
        }
        if (o.b.alive) homeward(g, o.men, o.b, 16);
      }
      if (m.boss.alive) raid(g, 190, n => { band(g, n, ...m.at); g.onAlert?.(...m.at, 'danger', 'The Black Knight sends hunters to your ship!', 2, 5); });
    },
  },
  {
    name: 'V. Two Worlds', learn: 'Knights and Skyborn, side by side', map: 'highland', foe: 'skyborn',
    brief: 'Not everybody who fell from the sky wants peace. The Admiral has landed with the whole fleet and wants the valley for himself. The Captain has seen enough, and brings all who will follow to your gate: knights and Troopers, one army. Bring the Admiral down, and his ship with him.',
    won: 'The Admiral has fallen. Two peoples share the valley, and the stars stay where they belong.', star: ['Won within 25 minutes', g => g.time <= 1500],
    tip: 'Your friends from the stars come down three times: after 2, 5 and 9 minutes. March with them, never alone, take Archers against the Gunships and a few Catapults for his ship.',
    goals: [
      { t: 'Defeat the Admiral', done: g => g.ms.admiral, boss: g => (g.ms.admiral ? null : leader(g)), at: g => g.units.find(u => u.alive && u.team === 1 && u.d.hero && !u.boarded && !u.fowHidden) || hall(g, 1) },
      { t: 'Destroy his Command Ship', done: g => !hall(g, 1), at: g => hall(g, 1) },
    ],
    setup(g, app) {
      Object.assign(g.T[0], { f: 550, w: 550, g: 350, s: 200 }); ageTo(g, 0, 1); const h = hall(g, 0); for (const [ty, dx, dz] of [['barracks', 9, -6], ['range', 11, 5], ['house', -9, -3], ['house', -9, 3]]) put(g, 0, ty, h.x + dx, h.z + dz);
      for (let i = 0; i < 5; i++) g.spawnUnit(0, 'peasant', h.x - 6 + i, h.z + 8);
      for (let i = 0; i < 6; i++) g.spawnUnit(0, ['sword', 'spear', 'archer'][i % 3], h.x + 8 + i % 3, h.z - 11 - (i / 3 | 0) * 1.5);
      for (let i = 0; i < 4; i++) g.spawnUnit(0, i < 3 ? 'trooper' : 'scorcher', h.x + 13 + i % 2 * 1.6, h.z - 11 - (i >> 1) * 1.6);
      promote(g, 'admiral'); const s = hall(g, 1); s.progress = .985; Object.assign(g.T[1], { f: 300, g: 400 }); // (he has been here for a while)
      for (const [ty, dx, dz] of [['reactor', 12, 8], ['reactor', 6, 13], ['dropbay', -12, 6], ['sentry', -11, 14], ['hoverbay', 8, -12], ['sentry', -16, -2], ['sentry', 0, 18]].slice(0, by(g, 4, 7, 6))) put(g, 1, ty, s.x + dx, s.z + dz);
      for (let i = by(g, 1, 4, 4); i--;) g.spawnUnit(1, 'peasant', s.x + 3 + i, s.z + 9); guards(g, squad(by(g, 3, 9, 10)), s.x - 9, s.z + 11);
      g.ms = { admiral: false, pods: [], help: 0 }; app.ai.extra = by(g, 5, 30, 14); g.onDeath2 = u => { if (u.team === 1 && u.d.hero) { g.ms.admiral = true; g.toast('The Admiral has fallen!', 3); } };
    },
    tick(g) {
      const m = g.ms, h = hall(g, 0), A = leader(g), HELP = [[150, ['trooper', 'trooper', 'scorcher']], [330, ['ironclad', 'trooper', 'trooper']], [540, ['ironclad', 'ironclad', 'scorcher']]]; pods(g); if (!m.admiral && A && A.hp < A.maxHp * .5) g.onSay?.('worlds5'); if (!h || !HELP[m.help] || g.time < HELP[m.help][0]) return;
      const p = drop(g, h.x + 14, h.z - 14, 0, 12) || drop(g, h.x, h.z, 14, 34); if (!p || !pod(g, 0, p.x, p.z, HELP[m.help][1])) return; m.help++; if (m.help === 1 && g.onSay) g.onSay('worlds4', p, 'good'); else g.onAlert?.(p.x, p.z, 'good', 'The Captain keeps the promise: friends are coming down to you!', 2, 5);
    },
  },
];
