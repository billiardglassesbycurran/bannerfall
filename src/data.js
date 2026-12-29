// Game data: units, buildings, civilizations, difficulty, modes. Base balance ported from the prototype.
// cls: unit class used by civilization bonuses — civ (peasant), inf, arch, cav, siege, ship, hero.
import { SKY_UD, SKY_IRONCLAD, SKY_BD, SKY_BUILD, SKY_AGES, SKY_TECH, SKY_CIV } from './skydata.js';
/** Mark a table's entries as the Skyborn's own. */
const theirs = o => Object.fromEntries(Object.entries(o).map(([k, d]) => [k, { ...d, sky: 1 }]));
export { SKY_BUILD, SKY_AGES };
const COMMANDER = { name: 'Commander', plural: 'Commanders', cls: 'hero', hp: 620, spd: 4.6, dmg: 28, rng: 1.6, cd: .85, arm: 4, cost: null, time: 0, rad: .5, acq: 10, hero: 1, melee: 1, scale: 1.15, desc: 'Your hero. Soldiers near the Commander fight harder and rally' };
export const UD = {
  peasant:   { name: 'Peasant', plural: 'Peasants', cls: 'civ', hp: 45, spd: 3.1, dmg: 4, rng: 1.2, cd: 1.3, arm: 0, cost: { f: 50 }, time: 9, rad: .38, acq: 0, desc: 'Gathers food, wood, gold and stone. Builds.' },
  sword:     { name: 'Swordsman', plural: 'Swordsmen', cls: 'inf', hp: 125, spd: 2.9, dmg: 12, rng: 1.35, cd: 1.0, arm: 2, cost: { f: 60, g: 20 }, time: 13, rad: .42, acq: 9, melee: 1, desc: 'Sturdy all-rounder. Breaks buildings faster than spears and arrows do' },
  spear:     { name: 'Spearman', plural: 'Spearmen', cls: 'inf', hp: 105, spd: 3.0, dmg: 9, rng: 1.95, cd: 1.1, arm: 1, cost: { f: 35, w: 25 }, time: 11, rad: .42, acq: 9, vsHorse: 3, melee: 1, desc: '3× damage vs cavalry. Standing still, they brace and blunt charges' },
  archer:    { age: 1, name: 'Archer', plural: 'Archers', cls: 'arch', hp: 65, spd: 3.0, dmg: 11, rng: 9.5, cd: 1.6, arm: 0, pierce: 1, cost: { w: 25, g: 45 }, time: 13, rad: .4, acq: 11, ranged: 1, desc: 'Shoots from range. Weak up close' },
  crossbow:  { age: 2, name: 'Crossbowman', plural: 'Crossbowmen', cls: 'arch', hp: 75, spd: 2.7, dmg: 18, rng: 9, cd: 2.3, arm: 1, pierce: 3, cost: { w: 35, g: 50 }, time: 15, rad: .4, acq: 10, ranged: 1, bolt: 1, desc: 'Slow, hard-hitting bolts that punch through armour' },
  knight:    { age: 2, name: 'Knight', plural: 'Knights', cls: 'cav', hp: 230, spd: 5.0, dmg: 16, rng: 1.75, cd: 1.15, arm: 3, cost: { f: 60, g: 75 }, time: 20, rad: .7, acq: 10, horse: 1, melee: 1, desc: 'Fast heavy cavalry' },
  lightcav:  { age: 1, name: 'Light Cavalry', plural: 'Light Cavalry', cls: 'cav', hp: 120, spd: 5.8, dmg: 8, rng: 1.6, cd: 1.0, arm: 1, cost: { f: 80 }, time: 14, rad: .7, acq: 11, horse: 1, melee: 1, vsArch: 2.2, desc: 'Cheap, very fast raiders. 2× damage vs archers' },
  horsearcher: { age: 2, name: 'Horse Archer', plural: 'Horse Archers', cls: 'cav', hp: 130, spd: 5.0, dmg: 12, rng: 7.5, cd: 1.7, arm: 1, pierce: 1, cost: { f: 40, g: 55 }, time: 18, rad: .7, acq: 10, horse: 1, ranged: 1, desc: 'Mounted archer: shoot and run' },
  catapult:  { age: 2, name: 'Catapult', plural: 'Catapults', cls: 'siege', hp: 170, spd: 1.6, dmg: 60, rng: 15, cd: 5.5, arm: 4, cost: { w: 160, g: 120 }, time: 28, rad: .95, acq: 15, ranged: 1, stone: 1, vsBld: 2.25, splash: 2.4, desc: 'Hurls rocks: wrecks buildings and packed troops' },
  // elite troops (Castle Age, trained at the Castle) and the gunpowder bombard (Siege Workshop)
  guard:     { age: 3, name: 'Royal Guard', plural: 'Royal Guards', cls: 'inf', hp: 360, spd: 3.0, dmg: 27, rng: 1.6, cd: 1.15, arm: 5, cost: { f: 80, g: 95 }, time: 22, rad: .45, acq: 10, melee: 1, scale: 1.06, desc: 'Elite: polished steel and a great sword. Hits very hard, shrugs off blows' },
  halberd:   { age: 3, name: 'Halberdier', plural: 'Halberdiers', cls: 'inf', hp: 240, spd: 3.0, dmg: 21, rng: 2.0, cd: 1.1, arm: 3, cost: { f: 60, w: 30, g: 25 }, time: 18, rad: .42, acq: 10, melee: 1, vsHorse: 1, desc: 'Elite: a long axe-spear. Long reach; ×3 damage vs cavalry' },
  bombard:   { age: 3, name: 'Bombard', plural: 'Bombards', cls: 'siege', hp: 200, spd: 1.3, dmg: 100, rng: 17, cd: 7, arm: 4, cost: { w: 180, g: 220 }, time: 32, rad: 1.0, acq: 17, ranged: 1, cannon: 1, vsBld: 3, splash: 2.2, desc: 'Gunpowder cannon: smashes walls and castles from long range. Slow to reload' },
  // unique units (one per civilization)
  legion:    { age: 2, name: 'Crestguard', plural: 'Crestguards', cls: 'inf', hp: 170, spd: 2.8, dmg: 14, rng: 1.35, cd: 1.0, arm: 3, cost: { f: 60, g: 40 }, time: 15, rad: .42, acq: 9, melee: 1, desc: 'Only the Ironcrest have them: heavily armoured shield wall infantry' },
  repeater:  { age: 2, name: 'Repeater', plural: 'Repeaters', cls: 'arch', hp: 60, spd: 2.9, dmg: 7, rng: 8, cd: .7, arm: 0, pierce: 1, cost: { w: 35, g: 45 }, time: 14, rad: .4, acq: 10, ranged: 1, bolt: 1, desc: 'Only the Sunlantern have them: repeating crossbow, a hail of light bolts (Fletching and Bodkin Arrows add half as much attack)' },
  berserker: { age: 2, name: 'Berserker', plural: 'Berserkers', cls: 'inf', hp: 145, spd: 3.6, dmg: 15, rng: 1.3, cd: .9, arm: 1, regen: 1.5, cost: { f: 65, g: 30 }, time: 14, rad: .42, acq: 10, melee: 1, desc: 'Only the Grimfjord have them: fast axe fighter that heals over time' },
  khanguard: { age: 2, name: 'Storm Rider', plural: 'Storm Riders', cls: 'cav', hp: 165, spd: 5.0, dmg: 14, rng: 8, cd: 1.5, arm: 2, pierce: 1, cost: { f: 55, g: 70 }, time: 20, rad: .7, acq: 10, horse: 1, ranged: 1, desc: 'Only the Swiftmane have them: armoured horse archer' },
  crusader:  { age: 2, name: 'High Knight', plural: 'High Knights', cls: 'cav', hp: 235, spd: 4.8, dmg: 17, rng: 1.8, cd: 1.1, arm: 4, cost: { f: 70, g: 85 }, time: 22, rad: .7, acq: 10, horse: 1, melee: 1, desc: 'Only the Valeguard have them: elite armoured knight' },
  // ships (v0.6)
  fishboat:  { name: 'Fishing Boat', plural: 'Fishing Boats', cls: 'ship', hp: 80, spd: 3.3, dmg: 0, rng: 0, cd: 1, arm: 0, cost: { w: 60 }, time: 12, rad: 1.15, scale: 1.25, acq: 0, ship: 1, fisher: 1, desc: 'Catches fish and brings it to a Dock' },
  transport: { name: 'Transport Ship', plural: 'Transport Ships', cls: 'ship', hp: 160, spd: 3.5, dmg: 0, rng: 0, cd: 1, arm: 1, cost: { w: 100 }, time: 16, rad: 1.7, scale: 1.35, acq: 0, ship: 1, carry: 10, desc: 'Carries up to 10 units across water' },
  warship:   { age: 1, name: 'Warship', plural: 'Warships', cls: 'ship', hp: 230, spd: 3.3, dmg: 9, rng: 9.5, cd: 1.5, arm: 2, cost: { w: 120, g: 50 }, time: 22, rad: 1.7, scale: 1.35, acq: 11, ship: 1, ranged: 1, desc: 'Archers on a fast galley; attacks ships and the shore' },
  fireship:  { age: 1, name: 'Fire Ship', plural: 'Fire Ships', cls: 'ship', hp: 190, spd: 4.1, dmg: 12, rng: 4, cd: 1.1, arm: 1, cost: { w: 90, g: 45 }, time: 18, rad: 1.6, scale: 1.35, acq: 10, ship: 1, ranged: 1, fire: 1, splash: 1.6, vsShip: 2, desc: 'Fast and fierce: sprays fire that sets enemy ships ablaze. Get close!' },
  galleon:   { age: 2, name: 'Cannon Galleon', plural: 'Cannon Galleons', cls: 'ship', hp: 460, spd: 2.6, dmg: 30, rng: 15, cd: 4.0, arm: 3, cost: { w: 220, g: 130 }, time: 32, rad: 2.2, scale: 1.3, acq: 16, ship: 1, ranged: 1, cannon: 1, splash: 1.7, vsBld: 2.5, desc: 'A great gun ship: cannon broadsides smash ships, troops and coastal buildings from far away' },
  cog:       { age: 2, name: 'War Cog', plural: 'War Cogs', cls: 'ship', hp: 420, spd: 3.1, dmg: 0, rng: 0, cd: 1, arm: 3, cost: { w: 180, g: 40 }, time: 24, rad: 2.1, scale: 1.35, acq: 0, ship: 1, carry: 20, desc: 'A big armoured transport: carries 20 troops for a landing' },
  healer:    { age: 1, name: 'Healer', plural: 'Healers', cls: 'civ', hp: 45, spd: 2.8, dmg: 0, rng: 0, cd: 1, arm: 0, cost: { g: 90 }, time: 16, rad: .4, acq: 0, heal: 4, desc: 'Heals wounded troops near them (4 hit points a second)' },
  hero:      COMMANDER,
  // God mode only (spawned from the God panel, never trained). fly: over everything, alt metres up (one that fights with its claws comes down to strike); jaw = how far above and in front of that the fire comes out; beast = teeth and claws, no steel
  dragon:    { name: 'Dragon', plural: 'Dragons', cls: 'monster', hp: 1600, spd: 5.2, dmg: 48, rng: 8, cd: 1.3, arm: 6, cost: null, time: 0, rad: 1.4, acq: 13, ranged: 1, fire: 1, splash: 2.6, vsBld: 2.5, fly: 1, alt: 4, jaw: [2.7, 2.9], god: 1, desc: 'Flies over everything and breathes fire on troops and buildings' },
  griffon:   { name: 'Griffon', plural: 'Griffons', cls: 'monster', hp: 900, spd: 6.2, dmg: 44, rng: 2.4, cd: 1.25, arm: 4, cost: null, time: 0, rad: 1.1, acq: 13, melee: 1, fly: 1, alt: 3.6, beast: 1, god: 1, desc: 'Half eagle, half lion: flies over walls and water and stoops on its prey with beak and claws' },
  centaur:   { name: 'Centaur', plural: 'Centaurs', cls: 'monster', hp: 380, spd: 5.6, dmg: 24, rng: 10, cd: 1.5, arm: 2, pierce: 1, cost: null, time: 0, rad: .8, acq: 12, ranged: 1, horse: 1, god: 1, desc: 'Half man, half horse: an archer as fast as any rider. Spears are his weak spot' },
  barghest:  { name: 'Barghest', plural: 'Barghests', cls: 'monster', hp: 300, spd: 6.0, dmg: 24, rng: 1.7, cd: .95, arm: 2, cost: null, time: 0, rad: .6, acq: 12, melee: 1, beast: 1, god: 1, desc: 'A hellhound the size of a pony. Summon a pack of them' },
  ironclad:  { name: 'Ironclad', plural: 'Ironclads', cls: 'monster', hp: 600, spd: 2.0, dmg: 60, rng: 17, cd: 3.4, arm: 3, pierce: 3, cost: null, time: 0, rad: .8, acq: 18, ranged: 1, pulse: 1, gun: [-.51, .977, 1.0], splash: 1.7, vsBld: .8, scale: 1.5, god: 1, desc: 'A walking suit of armour from an age to come. His cannon strikes from far away, but he is slow, and lost once they surround him' }, // gun = where its muzzle is (to his left, up, ahead; before scale)
  troll:     { name: 'Troll', plural: 'Trolls', cls: 'monster', hp: 950, spd: 3.0, dmg: 46, rng: 2.3, cd: 1.6, arm: 5, cost: null, time: 0, rad: .9, acq: 10, melee: 1, scale: 1.85, god: 1, desc: 'A hulking brute with a giant axe' },
  demon:     { name: 'Demon', plural: 'Demons', cls: 'monster', hp: 1150, spd: 3.4, dmg: 40, rng: 2.5, cd: 1.3, arm: 6, cost: null, time: 0, rad: 1.0, acq: 11, melee: 1, scale: 2.1, god: 1, desc: 'A towering horned beast with savage claws' },
  skeleton:  { name: 'Skeleton', plural: 'Skeletons', cls: 'inf', hp: 70, spd: 3.2, dmg: 10, rng: 1.35, cd: 1.0, arm: 1, cost: null, time: 0, rad: .42, acq: 9, melee: 1, god: 1, desc: 'Risen dead: weak alone, frightening in numbers' },
  warwagon:  { name: 'War Wagon', plural: 'War Wagons', cls: 'siege', hp: 650, spd: 4.0, dmg: 16, rng: 9, cd: 1.1, arm: 6, cost: null, time: 0, rad: 1.1, acq: 11, ranged: 1, bolt: 1, god: 1, desc: 'An armoured cart with a mounted ballista' },
  battlecar: { name: 'Battle Car', plural: 'Battle Cars', cls: 'siege', hp: 520, spd: 7.5, dmg: 6, rng: 10, cd: .2, arm: 4, cost: null, time: 0, rad: 1.0, acq: 12, ranged: 1, bolt: 1, god: 1, desc: 'A very fast car with a rapid-fire crossbow gun. Not exactly medieval' },
  wizard:    { name: 'Wizard', plural: 'Wizards', cls: 'hero', hp: 340, spd: 3.6, dmg: 20, rng: 10, cd: 1.5, arm: 1, cost: null, time: 0, rad: .5, acq: 12, hero: 1, ranged: 1, magic: 1, scale: 1.12, desc: 'Your hero, a battle mage: magic bolts from range and fire, frost and lightning spells. Only about half the Commander\'s health and little armour: keep him behind your soldiers' },
  herohorse: { name: 'Commander', plural: 'Commanders', cls: 'hero', hp: 620, spd: 5.6, dmg: 28, rng: 1.9, cd: .85, arm: 4, cost: null, time: 0, rad: .7, acq: 10, hero: 1, melee: 1, horse: 1, scale: 1.1, desc: 'Your Commander on horseback' },
  // the villains of the campaign (boss: 1): they fight like a Commander, look like nobody else (KINDS in anim.js), and are in no list
  ...Object.fromEntries([['blackknight', 'Black Knight'], ['warlord', 'Warlord'], ['chief', 'Bandit Chief']].map(([k, name]) => [k, { ...COMMANDER, name, plural: name + 's', boss: 1, desc: 'An enemy leader' }])),
  ...theirs(SKY_UD), // the people of the Skyfall mode (skydata.js)
};
Object.assign(UD.ironclad, SKY_IRONCLAD);

export const MAX_POP = 150; // people a side can have, however many Houses it builds
export const BD = {
  hall:     { name: 'Town Hall', hp: 2400, size: 8, cost: {}, time: 60, trains: ['peasant'], pop: 15, drop: 1, atk: { dmg: 7, rng: 9, cd: 2 }, arm: 3, one: 1, desc: 'Trains peasants, stores everything, +15 population. Only one per side' },
  house:    { name: 'House', hp: 320, size: 4, cost: { w: 30 }, time: 12, pop: 10, arm: 1, desc: `+10 population (up to ${MAX_POP})` },
  mill:     { name: 'Mill', hp: 420, size: 3, cost: { w: 100 }, time: 16, drop: 'f', arm: 1, desc: 'Drop-off for food. Build it by berry bushes and farms' },
  lumber:   { name: 'Lumber Camp', hp: 420, size: 3, cost: { w: 100 }, time: 16, drop: 'w', arm: 1, desc: 'Drop-off for wood. Build it at the edge of a forest' },
  mining:   { name: 'Mining Camp', hp: 420, size: 3, cost: { w: 100 }, time: 16, drop: 'gs', arm: 1, desc: 'Drop-off for gold and stone. Build it by a mine or quarry' },
  market:   { age: 1, name: 'Market', hp: 800, size: 6, cost: { w: 175 }, time: 26, arm: 2, market: 1, desc: 'Trade: buy and sell food, wood and stone for gold' },
  temple:   { age: 1, name: 'Temple', hp: 700, size: 5, cost: { w: 120, s: 60 }, time: 24, trains: ['healer'], arm: 2, desc: 'Trains healers, who mend your wounded troops' },
  farm:     { name: 'Farm', hp: 200, size: 4, cost: { w: 60 }, time: 12, walk: 1, food: 300, arm: 0, desc: 'One peasant grows food on it. When the soil is worked out he sows it again for another 60 wood' },
  store:    { name: 'Storehouse', hp: 450, size: 5, cost: { w: 100 }, time: 18, drop: 1, arm: 1, desc: 'Drop-off for everything: food, wood, gold and stone' },
  barracks: { name: 'Barracks', hp: 850, size: 6, cost: { w: 150 }, time: 24, trains: ['sword', 'spear'], arm: 2, desc: 'Trains swordsmen and spearmen' },
  range:    { age: 1, name: 'Archery Range', hp: 750, size: 6, cost: { w: 150 }, time: 24, trains: ['archer', 'crossbow'], arm: 2, desc: 'Trains archers and crossbowmen' },
  stable:   { age: 1, name: 'Stable', hp: 750, size: 6, cost: { w: 150, g: 50 }, time: 26, trains: ['lightcav', 'knight', 'horsearcher'], req: 'barracks', arm: 2, desc: 'Trains cavalry (needs a Barracks)' },
  workshop: { age: 2, name: 'Siege Workshop', hp: 700, size: 6, cost: { w: 200, g: 60 }, time: 28, trains: ['catapult', 'bombard'], req: 'range', arm: 2, desc: 'Builds catapults, and bombards in the Castle Age (needs an Archery Range)' },
  smith:    { age: 1, name: 'Blacksmith', hp: 650, size: 5, cost: { w: 120 }, time: 22, arm: 2, desc: 'Researches better weapons and armour' },
  wall:     { name: 'Wall', hp: 420, size: 1, cost: { w: 4 }, time: 3, arm: 6, wall: 1, desc: 'Blocks enemies. Press and drag to draw a whole line (or tap the start, then the end)' },
  fence:    { name: 'Fence', hp: 140, size: 1, cost: { w: 2 }, time: 1.5, arm: 2, wall: 1, fence: 1, desc: 'Cheap wooden fence: slows raiders and pens in your fields. Press and drag to draw a line' },
  outpost:  { name: 'Outpost', hp: 300, size: 1, cost: { w: 25 }, time: 10, arm: 2, desc: 'Tall wooden lookout: sees very far through the fog of war. No attack' },
  well:     { name: 'Well', hp: 450, size: 2, cost: { w: 40, s: 40 }, time: 18, arm: 4, mend: 8, desc: 'Fresh water for the town: your buildings within 8 tiles slowly repair themselves' },
  walltower: { age: 1, name: 'Wall Tower', hp: 900, size: 1, cost: { w: 20, s: 60 }, time: 14, arm: 7, wall: 1, wtower: 1, atk: { dmg: 8, rng: 10, cd: 1.6 }, desc: 'A tower in your wall line that shoots arrows. Place it on your own wall (or open ground)' },
  gate:     { name: 'Gate', hp: 700, size: 1, cost: { w: 25 }, time: 8, arm: 6, wall: 1, gate: 1, desc: 'Your troops pass, enemies can\'t. Place it on your own wall' },
  castle:   { age: 3, name: 'Castle', hp: 5000, size: 10, cost: { w: 400, s: 650, g: 300 }, time: 90, trains: ['knight', 'crossbow', 'guard', 'halberd'], pop: 15, drop: 0, atk: { dmg: 18, rng: 13, cd: .9 }, arm: 8, one: 1, desc: 'The mightiest building: 5000 hit points, rains arrows, trains Royal Guards, Halberdiers, your unique unit, knights and crossbowmen. One per side' },
  tower:    { age: 1, name: 'Watchtower', hp: 600, size: 2, cost: { w: 50, s: 100 }, time: 20, atk: { dmg: 11, rng: 11, cd: 1.4 }, arm: 4, desc: 'Shoots arrows at enemies' },
  dock:     { name: 'Dock', hp: 900, size: 4, cost: { w: 150 }, time: 22, trains: ['fishboat', 'transport', 'warship', 'fireship', 'cog', 'galleon'], drop: 1, dock: 1, arm: 2, desc: 'Build on the shore. Builds ships, stores fish' },
  ...theirs(SKY_BD),
};
export const BUILD_LIST = ['house', 'farm', 'store', 'barracks', 'range', 'stable', 'workshop', 'smith', 'tower', 'dock'];
export const BUILD_ECO = ['house', 'farm', 'mill', 'lumber', 'mining', 'store', 'dock', 'market', 'smith', 'well'];
export const BUILD_MIL = ['barracks', 'range', 'stable', 'workshop', 'temple', 'castle'];
export const BUILD_DEF = ['wall', 'fence', 'gate', 'walltower', 'tower', 'outpost'];

// ---------------- ages & technologies ----------------
export const AGES = ['Stone Age', 'Bronze Age', 'Iron Age', 'Castle Age'];
// at: building that researches it · age: age needed · req: tech needed first · eff: what it does (applied in game.js)
export const TECH = {
  feudal:    { name: 'Bronze Age', at: 'hall', cost: { f: 400 }, time: 40, age: 0, toAge: 1, desc: 'Advance! Bronze weapons and armour. Unlocks Archery Range, Stable, Blacksmith, Watchtower, warships and new upgrades' },
  castleage: { name: 'Castle Age', at: 'hall', req: 'kingdom', cost: { f: 1000, g: 600, s: 300 }, time: 70, age: 2, toAge: 3, desc: 'Advance! Polished steel, and the mighty Castle. Unlocks the Castle and the last, strongest upgrades' },
  kingdom:   { name: 'Iron Age', at: 'hall', cost: { f: 700, g: 250 }, time: 55, age: 1, toAge: 2, desc: 'Advance! Iron weapons and armour. Unlocks Siege Workshop, knights, crossbows, horse archers, your unique unit, top upgrades' },
  watch:     { name: 'Town Watch', at: 'hall', cost: { f: 60 }, time: 15, age: 0, eff: { cls: { civ: { hpAdd: 15 } } }, desc: 'Peasants +15 hit points' },
  wheelbarrow: { name: 'Wheelbarrow', at: 'hall', cost: { f: 150, w: 60 }, time: 25, age: 1, eff: { gatherAll: 1.15, carry: 4 }, desc: 'Peasants gather 15% faster and carry more' },
  handcart:  { name: 'Handcart', at: 'hall', req: 'wheelbarrow', cost: { f: 300, w: 150 }, time: 35, age: 2, eff: { gatherAll: 1.15, carry: 4 }, desc: 'Peasants gather another 15% faster and carry more' },
  masonry:   { name: 'Masonry', at: 'hall', cost: { w: 100, s: 150 }, time: 30, age: 1, eff: { bldHp: 1.25 }, desc: 'All buildings +25% hit points' },
  stonewalls: { name: 'Stone Walls', at: 'smith', cost: { w: 100, s: 200 }, time: 35, age: 1, eff: { wallUp: 1 }, desc: 'Wooden walls, gates and wall towers become stone: ×2.5 hit points' },
  fortresswalls: { name: 'Castle Walls', at: 'smith', req: 'stonewalls', cost: { w: 150, s: 400 }, time: 45, age: 3, eff: { wallUp2: 1 }, desc: 'Walls, gates and wall towers become tall, thick castle walls: ×2 hit points again, wall towers +4 attack' },
  keeps:     { name: 'Keeps', at: 'tower', req: 'guardtower', cost: { s: 300, g: 150 }, time: 45, age: 3, eff: { towerUp2: 1 }, desc: 'Guard Towers become great stone Keeps: +60% hit points, +4 attack, +1 range' },
  fortify:   { name: 'Fortified Hall', at: 'hall', cost: { w: 150, s: 250, g: 100 }, time: 40, age: 2, eff: { hallUp: 1 }, desc: 'Town Hall: +50% hit points, stronger arrows, stone keep' },
  axe:       { name: 'Double-Bit Axe', at: 'store', cost: { f: 100, w: 50 }, time: 20, age: 1, eff: { gather: { w: 1.2 } }, desc: 'Wood chopping +20%' },
  goldmining:{ name: 'Gold Mining', at: 'store', cost: { f: 100, w: 75 }, time: 20, age: 1, eff: { gather: { g: 1.2 } }, desc: 'Gold mining +20%' },
  plough:    { name: 'Heavy Plough', at: 'store', cost: { f: 125, w: 75 }, time: 25, age: 1, eff: { farm: 1.4, gather: { f: 1.1 } }, desc: 'Farms hold +40% food, food gathering +10%' },
  gillnets:  { name: 'Gillnets', at: 'dock', cost: { f: 100, w: 100 }, time: 25, age: 1, eff: { fish: 1.3 }, desc: 'Fishing boats catch 30% more' },
  careening: { name: 'Careening', at: 'dock', cost: { f: 150, g: 100 }, time: 30, age: 2, eff: { cls: { ship: { arm: 1, hpMul: 1.2 } } }, desc: 'Ships +1 armour and +20% hit points' },
  forging:   { name: 'Forging', at: 'smith', cost: { f: 150 }, time: 25, age: 1, eff: { melee: 2 }, desc: 'Infantry and cavalry +2 attack' },
  ironcast:  { name: 'Iron Casting', at: 'smith', req: 'forging', cost: { f: 220, g: 120 }, time: 35, age: 2, eff: { melee: 2 }, desc: 'Infantry and cavalry +2 more attack' },
  fletching: { name: 'Fletching', at: 'smith', cost: { f: 100, g: 50 }, time: 25, age: 1, eff: { ranged: 2, rangedRng: 1, unit: { repeater: { dmg: -1 } } }, desc: 'Archers, crossbows, towers and ships +2 attack and +1 range' },
  bodkin:    { name: 'Bodkin Arrows', at: 'smith', req: 'fletching', cost: { f: 200, g: 100 }, time: 35, age: 2, eff: { ranged: 2, rangedRng: 1, pierce: 1, unit: { repeater: { dmg: -1 } } }, desc: 'Armour-piercing arrows: +2 more attack, +1 range' },
  chainmail: { name: 'Chain Mail', at: 'smith', cost: { f: 100, g: 40 }, time: 25, age: 1, eff: { armor: 1 }, desc: 'Infantry and cavalry +1 armour' },
  plate:     { name: 'Plate Armour', at: 'smith', req: 'chainmail', cost: { f: 200, g: 120 }, time: 40, age: 2, eff: { armor: 2 }, desc: 'Infantry and cavalry +2 more armour' },
  veterans:  { name: 'Veteran Infantry', at: 'barracks', cost: { f: 120, g: 60 }, time: 30, age: 1, eff: { unit: { sword: { hp: 1.2, dmg: 2 }, spear: { hp: 1.2, dmg: 1 } } }, desc: 'Swordsmen and spearmen +20% hit points and more attack' },
  pikemen:   { name: 'Pikemen', at: 'barracks', cost: { f: 150, g: 90 }, time: 35, age: 2, eff: { unit: { spear: { hp: 1.15, dmg: 2 } } }, desc: 'Spearmen +15% hit points and +2 attack' },
  marksmen:  { name: 'Marksmen', at: 'range', cost: { w: 120, g: 90 }, time: 30, age: 1, eff: { unit: { archer: { hp: 1.2, dmg: 2 }, crossbow: { hp: 1.2, dmg: 3 }, horsearcher: { hp: 1.2, dmg: 2 } } }, desc: 'Archers, horse archers and crossbowmen +20% hit points and more attack' },
  chivalry:  { name: 'Chivalry', at: 'stable', cost: { f: 200, g: 150 }, time: 40, age: 2, eff: { unit: { knight: { hp: 1.2 }, lightcav: { hp: 1.25, dmg: 2 } } }, desc: 'Knights and light cavalry tougher and stronger' },
  elite:     { name: 'Elite Guard', at: 'unique', cost: { f: 300, g: 250 }, time: 45, age: 2, eff: { elite: 1 }, desc: 'Your unique unit +25% hit points and attack' },
  champions: { name: 'Champions', at: 'barracks', req: 'pikemen', cost: { f: 300, g: 200 }, time: 45, age: 3, eff: { unit: { sword: { hp: 1.2, dmg: 3 }, spear: { hp: 1.1, dmg: 1 } } }, desc: 'Swordsmen +20% hit points and +3 attack; spearmen a little stronger too' },
  paladins:  { name: 'Paladins', at: 'stable', req: 'chivalry', cost: { f: 350, g: 250 }, time: 50, age: 3, eff: { unit: { knight: { hp: 1.3, dmg: 4 }, lightcav: { hp: 1.2, dmg: 2 }, crusader: { hp: 1.1, dmg: 2 } } }, desc: 'Knights +30% hit points and +4 attack; light cavalry stronger, High Knights a little stronger too' },
  royalbows: { name: 'Royal Bowmen', at: 'range', req: 'marksmen', cost: { w: 250, g: 200 }, time: 45, age: 3, eff: { unit: { archer: { hp: 1.25, dmg: 3 }, crossbow: { hp: 1.25, dmg: 4 }, horsearcher: { hp: 1.25, dmg: 3 }, repeater: { hp: 1.2, dmg: 1 } } }, desc: 'Archers, horse archers and crossbowmen +25% hit points and much more attack; Repeaters a little stronger too' },
  blastfurnace: { name: 'Blast Furnace', at: 'smith', req: 'ironcast', cost: { f: 300, g: 220 }, time: 45, age: 3, eff: { melee: 2, armor: 1 }, desc: 'Infantry and cavalry +2 attack and +1 armour' },
  guardtower:{ name: 'Guard Towers', at: 'tower', cost: { s: 150, g: 80 }, time: 35, age: 2, eff: { towerUp: 1 }, desc: 'Watchtowers become stone Guard Towers: +60% hit points, +4 attack, +2 range' },
  ...theirs(SKY_TECH),
};
/** What a side calls the steps of its growth. */
export const ageNames = civ => (CIVS[civ]?.sky ? SKY_AGES : AGES);
/** What its goods are called (`g` is ore and `f` energy for the Skyborn). */
const GOODS = { f: 'food', w: 'wood', g: 'gold', s: 'stone' }, SKY_GOODS = { f: 'energy', w: 'wood', g: 'ore', s: 'ore' };
export const goods = civ => (CIVS[civ]?.sky ? SKY_GOODS : GOODS);
export const RES = { f: 'Food', w: 'Wood', g: 'Gold' };

// ---------------- civilizations ----------------
// mods: per-class multipliers. hp/dmg/spd/cost multiply; arm/rng add. bld: building HP. build: construction speed.
// gather: {f,w,g} rate multipliers; farm: food per farm; style: how their soldiers look.
export const CIVS = {
  franks: {
    name: 'Valeguard', motto: 'Knights of the green vale, and rich farmland.', unique: { type: 'crusader', at: 'stable' },
    pros: ['Cavalry +15% hit points', 'Farms hold +25% food'], cons: ['Archers cost +5%'],
    mods: { cav: { hp: 1.15 }, arch: { cost: 1.05 } }, farm: 1.25, style: 'franks',
  },
  romans: {
    name: 'Ironcrest', motto: 'Shield walls that never break, and walls of stone.', unique: { type: 'legion', at: 'barracks' },
    pros: ['Infantry +8% hit points', 'Buildings +25% hit points', 'Peasants build 25% faster'], cons: ['Cavalry cost +10%', 'Archers −1 range'],
    mods: { inf: { hp: 1.08 }, cav: { cost: 1.1 }, arch: { rng: -1 } }, bld: 1.25, build: 1.25, style: 'romans',
  },
  chinese: {
    name: 'Sunlantern', motto: 'Masters of the crossbow and of golden fields.', unique: { type: 'repeater', at: 'range' },
    pros: ['Archers +1 range and +10% damage', 'Farms hold +50% food', 'Catapults +20% damage'], cons: ['Infantry −5% hit points'],
    mods: { arch: { rng: 1, dmg: 1.1 }, siege: { dmg: 1.2 }, inf: { hp: .95 } }, farm: 1.5, style: 'chinese',
  },
  norse: {
    name: 'Grimfjord', motto: 'Raiders of river and sea.', unique: { type: 'berserker', at: 'barracks' },
    pros: ['Infantry move 15% faster and hit 10% harder', 'Ships +20% hit points, −20% cost', 'Wood chopping +15%'], cons: ['Cavalry cost +10%'],
    mods: { inf: { spd: 1.15, dmg: 1.1 }, ship: { hp: 1.2, cost: .8 }, cav: { cost: 1.1 } }, gather: { w: 1.15 }, style: 'norse',
  },
  mongols: {
    name: 'Swiftmane', motto: 'Riders of the wide grass, born in the saddle.', unique: { type: 'khanguard', at: 'stable' },
    pros: ['Cavalry 15% faster', 'Horse archers −10% cost', 'Food gathered 20% faster'], cons: ['Buildings −20% hit points', 'Peasants build 10% slower'],
    mods: { cav: { spd: 1.15 } }, unitCost: { horsearcher: .9 }, bld: .8, build: .9, gather: { f: 1.2 }, style: 'mongols',
  },
  skyborn: SKY_CIV, // only in the Skyfall mode
};
/** The five peoples to choose from (the Skyborn have a mode of their own). */
export const CIV_LIST = Object.keys(CIVS).filter(k => !CIVS[k].sky);

// The computer opponent (ai.js). gather = how fast its villagers work compared with yours; peas = villagers: [at the start, one more every … s, at most];
// army = soldiers it keeps: [from the start, one more every … s, at most]; bar = first Barracks (s); a1-a3 = when it saves up for the Bronze, Iron and Castle Age;
// first / every = earliest first attack and the pause between attacks (s); bold = how strong it wants to be, compared with you, before it attacks;
// share = how much of the army goes along; nerve = it falls back when its attackers are weaker than this share of the defenders; press = how many of its soldiers go for you at once in hero view;
// feat = shortest time between two special attacks of its hero (s, 0 = never); back = how long he stays away when he has fallen (s); sky = other numbers when the Skyborn are the enemy;
// mix = the army it aims for; waveMul = size of Survival waves; desc / field / quest = what the setup page says about it (field: in Battle mode, quest: in the campaign).
export const DIFF = [
  { name: 'Squire', gather: .9, peas: [7, 40, 22], army: [3, 130, 20], bar: 190, a1: 330, a2: 840, a3: 1700, first: 450, every: 230, bold: 1, share: .6, nerve: .5, towers: 1, feat: 0, back: 90, press: 2, mix: { inf: .5, arch: .3, cav: .2, siege: 0 }, waveMul: .45,
    desc: 'Grows at your pace; small war parties from about minute 8.', field: 'Far fewer fresh men than you get; its riders simply charge.', quest: 'Smaller bands and weaker leaders: the right place to start.' },
  { name: 'Knight', gather: .91, peas: [8, 40, 26], army: [1, 50, 30], bar: 155, a1: 270, a2: 600, a3: 1200, first: 450, every: 180, bold: 1.3, share: .7, nerve: .7, towers: 1, feat: 26, back: 145, sky: { gather: .95, first: 420, feat: 15, back: 90 }, press: 3, mix: { inf: .4, arch: .3, cav: .25, siege: .05 }, waveMul: .95,
    desc: 'A real rival. A new war plan every match; attacks from minute 6.', field: 'As many fresh men as you get; its riders hunt your archers.', quest: 'The missions as they are meant to be.' },
  { name: 'Warlord', gather: 1, peas: [10, 26, 36], army: [3, 24, 56], bar: 125, a1: 210, a2: 450, a3: 900, first: 300, every: 120, bold: 1.05, share: .9, nerve: .6, towers: 2, feat: 8, back: 60, press: 5, mix: { inf: .35, arch: .3, cav: .25, siege: .1 }, waveMul: 1.35,
    desc: 'Never rests: strikes again and again, from minute 5.', field: 'More fresh men than you get; its riders hunt your archers.', quest: 'Bigger bands, stronger towers and tougher leaders.' },
];
/** Soldiers in the n-th of the ten Survival waves (they grow the way the defender's army does: slowly at first, then faster). */
export const waveSize = (diff, n) => Math.round((3 + n * 1.6 + n * n * .35) * DIFF[diff].waveMul);

export const MODES = {
  tutorial: { name: 'Tutorial', desc: 'New to Bannerfall? A guided first game: gather, build, train, fight, and ride into battle. The enemy waits until you are ready.' },
  castle:   { name: 'Castle', desc: 'Reach the Castle Age and hold a Castle for 5 minutes, or wipe the enemy out. You start in the Bronze Age with extra resources.' },
  campaign: { name: 'Campaign', desc: 'Seven missions, one after another. Each teaches a new part of the game, from your first farms to the last battle.' },
  online: { name: 'Online', desc: 'Play against a friend over the internet: one of you hosts and gets a code, the other joins with it. Skirmish rules.' },
  skirmish: { name: 'Skirmish', desc: 'Build a town, gather food, wood and gold, raise an army and burn down the enemy Town Hall.' },
  sky:      { name: 'Skyfall', desc: 'Knights against starships: lead the Skyborn who fall from the sky, or defend the Middle Ages against them.' },
  battle:   { name: 'Battle', desc: 'No building: two armies meet in the field. Hold all three banners and the enemy breaks. Command from above or ride in with your hero.' },
  survival: { name: 'Survival', desc: 'Build up and hold your town against 10 ever-larger raiding waves.' },
};
