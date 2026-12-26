// What people say in the campaign, and the scenes a mission opens and ends with (story.js plays them).
// WHO: name, whose picture, which side's colours. LINES: who says it, the words; tools/voices.py reads this file and records each line
// as assets/voices/story_<name>.m4a, so run it again after changing any words. Keep every line on a row of its own, in single quotes.
import { SIZE } from './world.js';
import { C, hall } from './missionkit.js';

export const WHO = {
  marshal: ['The Marshal', 'guard', 0], scout: ['The Scout', 'archer', 0], pilot: ['The Pilot', 'trooper', 0], crew: ['Lost crew', 'scorcher', 0], captain: ['The Captain', 'captain', 0],
  chief: ['The Bandit Chief', 'chief', 1], warlord: ['The Warlord', 'warlord', 1], blackknight: ['The Black Knight', 'blackknight', 1], admiral: ['The Admiral', 'admiral', 1],
};
export const LINES = {
  muster1: ['scout', 'There, across the river. That smoke comes from their camp.'],
  muster2: ['marshal', 'We have a peasant and a few axes. Give me a Barracks, and I will make soldiers of them.'],
  muster3: ['marshal', 'Their camp burns. Tonight the farms can sleep.'],
  ford1: ['scout', 'This is the way they come. And they drag catapults along.'],
  ford2: ['marshal', 'Eight minutes until the relief army. Towers first, then a wall. Nobody gets past.'],
  ford3: ['marshal', 'Riders on the hill! It is over. We held.'],
  road1: ['scout', 'His men watch the road. Small groups, too far apart to help each other.'],
  road2: ['chief', 'Let them come. My axe is bored.'],
  road3: ['chief', 'So you are the one. Come closer!'],
  road4: ['marshal', 'The chief is down, and his men are running. The road is ours.'],
  isle1: ['scout', 'Their lookout stands in the middle of the sea. Nothing sails past it.'],
  isle2: ['marshal', 'Then we go to them. A Dock here, two Warships, and enough brave fools to board.'],
  isle3: ['scout', 'The sea is quiet. Listen, the fishermen are singing.'],
  pass1: ['scout', 'Towers in every pass. They shoot further than any archer of ours.'],
  pass2: ['warlord', 'Climb all you like. These mountains have buried better armies.'],
  pass3: ['marshal', 'They do not shoot further than a catapult. Build two, and keep our men in front of them.'],
  pass4: ['marshal', 'The pass is open. He ran for the forest with what he has left.'],
  castle1: ['warlord', 'Build your walls. I will sleep in your hall tonight.'],
  castle2: ['marshal', 'He is coming with everything. We need stone, gold, and a Castle before he is here.'],
  castle3: ['warlord', 'Enough! Back to the forest. This is not over.'],
  fall1: ['warlord', 'So you have come to my door at last.'],
  fall2: ['marshal', 'Every banner we have flies here today. Take his down.'],
  fall3: ['marshal', 'His banner has fallen. Go home, all of you. The valley is free.'],
  stars1: ['scout', 'They fell out of the sky last night. Iron men, and guns that never sleep.'],
  stars2: ['scout', 'See the glowing towers? Whenever one flickers, the guns blink too.'],
  stars3: ['marshal', 'Then we break the towers first. Gather twenty, and march round the camp.'],
  stars4: ['scout', 'The light is out. Their guns are blind!'],
  stars5: ['marshal', 'The camp is broken. But look up. There are more of them.'],
  night1: ['marshal', 'The sun goes down, and they know where we live.'],
  night2: ['scout', 'No sword reaches what flies. We need archers, and towers on every side.'],
  night3: ['scout', 'Gunships! Archers, shoot at the ones that fly!'],
  night4: ['marshal', 'The sun! Look at it. We are still here.'],
  strand1: ['pilot', 'Hold on, Captain! We are going down!'],
  strand2: ['pilot', 'People with torches, beyond the river. They think we are demons.'],
  strand3: ['pilot', 'There is ore in this ground. Send out the robots, and we can call down what we need.'],
  strand4: ['pilot', 'The camp is empty, Captain. Maybe now somebody will listen.'],
  crews1: ['crew', 'Mayday, mayday. We are alive, but they are all around us.'],
  crews2: ['blackknight', 'What falls into my forest is mine.'],
  crews3: ['pilot', 'Four pods, Captain. The ship in orbit fires where you point. Bring them home.'],
  crews4: ['crew', 'Captain! We thought nobody was coming.'],
  crews5: ['crew', 'That was the last pod. Everybody is out!'],
  crews6: ['blackknight', 'Take off that helmet, stranger. I want to see who I bury.'],
  crews7: ['pilot', 'He is down. All crews on board. Thank you, Captain.'],
  worlds1: ['admiral', 'This valley belongs to the fleet. Burn what stands in the way.'],
  worlds2: ['captain', 'Not all of us follow him. My people fight on your side today.'],
  worlds3: ['marshal', 'Knights and iron men in one line. I never thought I would see that.'],
  worlds4: ['captain', 'My pods are on the way down. Make some room!'],
  worlds5: ['admiral', 'You would stand with them, Captain? With farmers?'],
  worlds6: ['captain', 'It is over. We will not need the ship any more. We live here now.'],
};

const from = (p, side) => ({ ...p, side }); // (side: seen from another side, radians)
const at = (o, dist = 24, turn = .16) => o && { x: o.x, z: o.z, dist, turn, who: o.kind === 'unit' ? o : null }, spot = (x, z, dist, turn) => at({ x, z }, dist, turn), home = (g, dist = 27) => { const h = hall(g, 0); return h && spot(h.x + 5, h.z - 5, dist, -.14); }, foe = g => at(hall(g, 1), 27), men = (g, types) => { const L = g.units.filter(u => u.alive && u.team === 0 && !u.boarded && types.includes(u.type)); return L.length ? from(spot(L.reduce((s, u) => s + u.x, 0) / L.length, L.reduce((s, u) => s + u.z, 0) / L.length, 16), 2.5) : home(g); };
/** By the number of the mission (MISSIONS in campaign.js). open = where the camera looks and what is said there; end = the last words, and where to look (left out: where the last enemy fell). */
export const SCENES = [
  { open: g => [[at(g.ms.camp[0]), 'muster1'], [home(g), 'muster2']], end: ['muster3'] },
  { open: g => [[at(g.ms.way, 26), 'ford1'], [home(g), 'ford2']], end: ['ford3', g => home(g, 24)] },
  { open: g => [[at(g.ms.posts[1][0], 18), 'road1'], [at(g.ms.boss, 13), 'road2']], end: ['road4'] },
  { open: g => [[spot(SIZE / 2, SIZE / 2, 34), 'isle1'], [at(g.ms.shore, 26) || home(g), 'isle2']], end: ['isle3'] },
  { open: g => [[at(g.ms.towers[0], 22), 'pass1'], [foe(g), 'pass2'], [home(g), 'pass3']], end: ['pass4'] },
  { open: g => [[g.ms.host?.length ? at(g.ms.host[1], 15) : spot(...C(104, 30), 30), 'castle1'], [home(g), 'castle2']], end: ['castle3', g => at(g.blds.find(b => b.alive && b.team === 0 && b.type === 'castle'), 28)] },
  { open: g => [[at(g.units.find(u => u.team === 1 && u.d.hero), 15), 'fall1'], [men(g, ['sword', 'spear', 'archer']), 'fall2']], end: ['fall3'] },
  { open: g => [[at(g.ms.bay[0], 28), 'stars1'], [at(g.ms.cells[0], 17), 'stars2'], [men(g, ['sword', 'archer']), 'stars3']], end: ['stars5'] },
  { open: g => [[home(g, 30), 'night1'], [at(g.blds.find(b => b.team === 0 && b.type === 'tower'), 18), 'night2']], end: ['night4', g => home(g, 30)] },
  { open: g => [[home(g, 34), 'strand1'], [at(g.ms.camp[0], 24), 'strand2'], [home(g, 24), 'strand3']], end: ['strand4'] },
  { open: g => [[at(g.ms.lost[0].b, 15), 'crews1'], [at(g.ms.boss, 11), 'crews2'], [men(g, ['trooper', 'scorcher']), 'crews3']], end: ['crews7'] },
  { open: g => [[foe(g), 'worlds1'], [men(g, ['trooper', 'scorcher']), 'worlds2'], [men(g, ['sword', 'spear', 'archer']), 'worlds3']], end: ['worlds6'] },
];
