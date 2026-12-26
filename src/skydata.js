// The Skyborn: the people from an age to come (the Skyfall mode). Only their numbers and words; data.js mixes them into the tables of the
// game, skyborn.js has the rules that are theirs alone (energy, buildings that fall from the sky, the Orbital Strike).
// They dig one thing, ore, and live on one other, energy: in the engine ore is `g` (where the others keep gold) and energy is `f` (food).
// The digger and the ship keep the names of the parts they play in the engine, 'peasant' and 'hall': UD.miner and BD.lander are laid over those two.
// Our own design, names included: nothing of Blizzard's or Games Workshop's.

// fig: which figure to draw · hover: metres above the ground (it glides, no steps) · high: flies so high that no blade reaches it ·
// mech: a machine, never afraid · raze: damage against buildings (plain shots .3) · gun: where the muzzle is [to his left, up, ahead]
export const SKY_UD = {
  miner:     { name: 'Mining Robot', plural: 'Mining Robots', cls: 'civ', hp: 60, spd: 3.3, dmg: 4, rng: 1.6, cd: 1.3, arm: 1, cost: { f: 50 }, time: 9, rad: .45, acq: 0, fig: 'miner', hover: .5, mech: 1, scale: 1, desc: 'Hovers to the ore, cuts it loose with a beam and carries it home. Also repairs' },
  trooper:   { name: 'Trooper', plural: 'Troopers', cls: 'arch', hp: 100, spd: 2.8, dmg: 9.5, rng: 8.5, cd: 1.35, arm: 1, pierce: 2, cost: { g: 50, f: 25 }, time: 12, rad: .5, acq: 11, ranged: 1, rifle: 3, raze: .45, gun: [-.14, 1.22, .91], desc: 'A soldier in a suit of armour with a rifle. Good at everything, best in numbers. Riders who reach them are trouble' },
  scorcher:  { name: 'Scorcher', plural: 'Scorchers', cls: 'inf', hp: 235, spd: 2.7, dmg: 8, rng: 3.6, cd: .5, arm: 2, cost: { g: 65, f: 55 }, time: 15, rad: .55, acq: 9, ranged: 1, fire: 1, flame: 1, splash: 1.4, raze: .7, gun: [0, 1.16, .45], desc: 'Two jets of fire at close range: burns whole crowds and wooden houses. Archers are his weak spot' },
  skimmer:   { age: 1, name: 'Skimmer', plural: 'Skimmers', cls: 'cav', hp: 155, spd: 6.4, dmg: 12.5, rng: 7, cd: 1.2, arm: 1, pierce: 1, cost: { g: 70, f: 65 }, time: 16, rad: .8, acq: 11, ranged: 1, rifle: 2, skim: 1.6, hover: .55, mech: 1, gun: [0, .19, 1.7], desc: 'A hover bike with two guns, the fastest thing on the field. Hunts archers and peasants' },
  hovertank: { age: 2, name: 'Hover Tank', plural: 'Hover Tanks', cls: 'mech', hp: 430, spd: 2.6, dmg: 50, rng: 14, cd: 4.6, arm: 4, pierce: 3, cost: { g: 170, f: 190 }, time: 28, rad: 1.2, acq: 15, ranged: 1, pulse: 1, splash: 2, vsBld: 2.2, hover: .45, mech: 1, gun: [0, 1.3, 2.38], desc: 'Glides over the ground and breaks walls and halls from far away. Riders who reach it are its undoing' },
  gunship:   { age: 2, name: 'Gunship', plural: 'Gunships', cls: 'mech', hp: 220, spd: 5.4, dmg: 20, rng: 7.5, cd: 1.9, arm: 2, pierce: 1, cost: { g: 150, f: 210 }, time: 26, rad: 1.1, acq: 12, ranged: 1, rocket: 1, splash: 1.3, raze: 1, fly: 1, alt: 5.5, high: 1, mech: 1, gun: [.79, .33, .5], twin: 1, desc: 'Flies over walls and water and fires rockets. No sword or lance reaches it: only arrows, towers and magic do' },
  captain:   { name: 'Captain', plural: 'Captains', cls: 'hero', hp: 560, spd: 4.2, dmg: 21, rng: 9.5, cd: 1.15, arm: 3, pierce: 2, cost: null, time: 0, rad: .55, acq: 12, hero: 1, ranged: 1, rifle: 3, abil: 'captain', gun: [-.14, 1.21, .98], scale: 1.12, desc: 'Your hero: rifle, rockets, a field that freezes time, and a ship in orbit that fires where the Captain points' },
  admiral:   { name: 'Admiral', plural: 'Admirals', cls: 'hero', hp: 700, spd: 4.2, dmg: 21, rng: 9.5, cd: 1.15, arm: 3, pierce: 2, cost: null, time: 0, rad: .6, acq: 12, hero: 1, ranged: 1, rifle: 3, abil: 'captain', gun: [-.16, 1.4, 1.13], scale: 1.12, boss: 1, desc: 'An enemy leader' }, // (the last mission of Skyfall)
};
/** The Ironclad of God mode is one of theirs: this is what he costs them. */
export const SKY_IRONCLAD = { age: 2, sky: 1, mech: 1, cost: { g: 200, f: 250 }, time: 34 };

// power: energy a second · ore: ore a second it drills by itself · max: how many a side may have
export const SKY_BD = {
  lander:   { name: 'Command Ship', hp: 2600, size: 8, cost: {}, time: 9, trains: ['peasant'], pop: 15, drop: 1, atk: { dmg: 8, rng: 10, cd: 1.5 }, arm: 4, one: 1, power: .9, desc: 'Your home. Builds mining robots, stores the ore, gives a little energy and calls down new buildings. Lose it and you lose the match' },
  reactor:  { name: 'Reactor', hp: 480, size: 4, cost: { g: 60 }, time: 10, pop: 15, power: .7, max: 7, arm: 2, desc: 'Makes energy all by itself and feeds 15 more troops. At most seven' },
  silo:     { name: 'Ore Silo', hp: 520, size: 4, cost: { g: 70 }, time: 9, drop: 'g', ore: .2, max: 5, arm: 2, desc: 'Robots bring their ore here: drop it beside a vein. A small drill of its own never runs dry. At most five' },
  dropbay:  { name: 'Drop Bay', hp: 950, size: 6, cost: { g: 150 }, time: 13, trains: ['trooper', 'scorcher', 'ironclad'], arm: 3, desc: 'Troopers, Scorchers and Ironclads step out of here' },
  hoverbay: { age: 1, name: 'Hover Bay', hp: 850, size: 6, cost: { g: 160, f: 80 }, time: 15, trains: ['skimmer', 'hovertank', 'gunship'], req: 'dropbay', arm: 3, desc: 'Builds everything that floats: Skimmers, Hover Tanks and Gunships (needs a Drop Bay)' },
  lab:      { age: 1, name: 'Lab', hp: 650, size: 5, cost: { g: 110, f: 60 }, time: 13, arm: 2, desc: 'Researches better armour, stronger shots and longer sights' },
  sentry:   { age: 1, name: 'Sentry Gun', hp: 560, size: 2, cost: { g: 100, f: 50 }, time: 11, atk: { dmg: 11, rng: 11, cd: 1.25 }, arm: 4, desc: 'A gun on a turning mount. Shoots at whatever comes near, day and night' },
  pod:      { name: 'Drop Pod', hp: 260, size: 2, cost: {}, time: 6, arm: 1, pop: 4, desc: 'Brings four fighters down from orbit in one go. Only in the campaign' },
};
export const SKY_BUILD = ['reactor', 'silo', 'dropbay', 'sentry', 'hoverbay', 'lab'];

export const SKY_AGES = ['Landfall', 'Foothold', 'Full Power', 'Full Power'];
// eff.sky: for all fighting units, or only those in `only`: hp, dmg, spd multiply, arm and rng add
export const SKY_TECH = {
  foothold:  { name: 'Foothold', at: 'hall', cost: { g: 180, f: 260 }, time: 38, age: 0, toAge: 1, desc: 'The next step! Unlocks the Hover Bay with its Skimmers, the Lab, Sentry Guns and new upgrades' },
  fullpower: { name: 'Full Power', at: 'hall', cost: { g: 480, f: 620 }, time: 58, age: 1, toAge: 2, desc: 'The last step! Unlocks Ironclads, Hover Tanks, Gunships and the strongest upgrades' },
  drills:    { name: 'Diamond Drills', at: 'hall', cost: { g: 80, f: 120 }, time: 25, age: 1, eff: { gather: { g: 1.25, s: 1.25 }, carry: 4 }, desc: 'Robots dig 25% faster and carry more' },
  drills2:   { name: 'Plasma Drills', at: 'hall', req: 'drills', cost: { g: 180, f: 240 }, time: 35, age: 2, eff: { gather: { g: 1.25, s: 1.25 }, carry: 4 }, desc: 'Robots dig another 25% faster and carry more' },
  overcharge:{ name: 'Overcharge', at: 'hall', cost: { g: 160 }, time: 30, age: 1, eff: { power: 1.3 }, desc: 'Reactors and the Command Ship make 30% more energy' },
  fastdrop:  { name: 'Fast Drops', at: 'hall', cost: { g: 100, f: 100 }, time: 25, age: 1, eff: { drop: .5 }, desc: 'New buildings arrive from the sky in half the time' },
  hulls:     { name: 'Thick Hulls', at: 'hall', cost: { g: 150, f: 100 }, time: 30, age: 1, eff: { bldHp: 1.3 }, desc: 'All buildings +30% hit points' },
  suits:     { name: 'Heavy Suits', at: 'dropbay', cost: { g: 100, f: 80 }, time: 28, age: 1, eff: { sky: { hp: 1.2, only: ['trooper', 'scorcher'] } }, desc: 'Troopers and Scorchers +20% hit points' },
  thrusters: { name: 'Hot Thrusters', at: 'hoverbay', cost: { g: 160, f: 160 }, time: 32, age: 2, eff: { sky: { hp: 1.15, spd: 1.12, only: ['skimmer', 'hovertank', 'gunship'] } }, desc: 'Everything that floats: 12% faster, +15% hit points' },
  plates:    { name: 'Hard Plates', at: 'lab', cost: { g: 100, f: 80 }, time: 28, age: 1, eff: { sky: { hp: 1.12 } }, desc: 'All troops +12% hit points' },
  plates2:   { name: 'Ceramic Plates', at: 'lab', req: 'plates', cost: { g: 220, f: 200 }, time: 40, age: 2, eff: { sky: { arm: 1 } }, desc: 'All troops +1 armour: weak blows hardly scratch them' },
  coils:     { name: 'Hot Coils', at: 'lab', cost: { g: 80, f: 140 }, time: 28, age: 1, eff: { sky: { dmg: 1.15 }, guns: 2 }, desc: 'All troops +15% attack, Sentry Guns +2 attack' },
  coils2:    { name: 'Star Coils', at: 'lab', req: 'coils', cost: { g: 200, f: 300 }, time: 40, age: 2, eff: { sky: { dmg: 1.2 }, guns: 3 }, desc: 'All troops +20% more attack, Sentry Guns +3 attack' },
  sights:    { name: 'Long Sights', at: 'lab', cost: { g: 150, f: 150 }, time: 32, age: 2, eff: { sky: { rng: 1 }, gunRng: 1 }, desc: 'All troops and Sentry Guns shoot 1 m further (Scorchers a little)' },
};

export const SKY_CIV = {
  name: 'Skyborn', motto: 'They fell from the stars, and they are staying.', sky: 1, as: { peasant: 'miner', hall: 'lander' }, hero: 'captain', unique: null,
  pros: ['Buildings drop from the sky: nobody has to build them', 'Every soldier shoots; tanks and gunships float', 'Energy comes by itself'], cons: ['Few, dear troops', 'Only ore to dig: robots leave wood and food alone', 'No walls'],
  mods: {}, gather: { g: 1.3, s: 1.3 }, style: 'skyborn',
};
