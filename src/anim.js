// Animated soldiers: real skeleton animation (march, guard, cut, block, flinch, fall, work...) for whole armies at once.
//
// How it works: characters (assets/anim/) are loaded once and every frame of every clip is "baked" into one texture per
// character (a row of bone positions per frame; rig.js reads and mixes the clips). Each unit type is then a single instanced
// mesh, and the graphics card poses every soldier itself by reading that soldier's current row, blended with a second row
// (the next frame, or the move he is coming out of) so nothing snaps. So 200 animated swordsmen still cost one draw call.
// Only units the camera can see are drawn; small ones, and every shadow, use the light model <file>_lo.glb (tools/blender/lod.py).
// The unit you play as in hero view is posed bone by bone on the processor instead (live.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FPS, LOOP, Skel, sample, hasClip } from './rig.js';
import { horseGeo, horseMap } from './horse.js';
import { capeGeo, behindCape } from './cape.js';
import { REGALIA, IRON, GOLD, shine } from './regalia.js';
import { CHAMP_GEAR } from './champlooks.js';
import { clamp, file, smooth, SIDE } from './util.js';
import { STEPS, SWINGS, lit } from './swings.js';

export const ANIM_DEFAULT = true; // used when the player has never touched the Settings switch
// Character files. team: which colours of the character's palette are repainted in the team colour: [hue from, hue to, min saturation, max lightness, shade]
const DYED = [.78, .88, .45, 1, 1]; // the magenta that tools/blender/mixamo.py --dress paints on cloth meant for the team colour
const SKYM = (id, height) => ({ file: `sky_${id}.glb`, animal: 1, lazy: 'sky', height, maps: 1, team: [[.7, .985, .1, 1, 1]] });
const MODELS = {
  // realistic characters from Mixamo (Adobe; free for use inside games): realistic proportions, motion-captured clips (mx_clips.glb)
  paladin: { file: 'mx_paladin.glb', mixamo: 1, bright: 2.7, bold: 1, team: [[.62, .9, .12, .5, 1], [.05, .15, .35, .9, 1]] }, // purple tabard and sash; gilt trim
  mxarcher: { file: 'mx_archer.glb', mixamo: 1, bold: 2, team: [DYED, [.74, .95, .14, .97, .92]] }, // leather tunic and boots; hood, tabard and sash dyed
  mxpeasant: { file: 'mx_peasant.glb', mixamo: 1, bold: 2, team: [[.03, .1, .35, .62, .85]] },              // striped trousers
  // God mode only: loaded when a God-mode game starts (lazy), so ordinary players never download them
  warrok: { file: 'mx_warrok.glb', mixamo: 1, lazy: 1, height: 1.74, team: [] },        // troll
  demon: { file: 'mx_demon.glb', mixamo: 1, lazy: 1, height: 1.74, team: [] },          // demon
  skeleton: { file: 'mx_skeleton.glb', mixamo: 1, lazy: 1, team: [] },    // skeleton warriors
  // the creatures of God mode: bought models (private, see assets/paid); without them the free dragon flies and the others stay away
  mdragon: { file: '../paid/creature_mdragon.glb', animal: 1, lazy: 1, optional: 1, height: 3.4, fall: 1 }, griffon: { file: '../paid/creature_griffon.glb', animal: 1, lazy: 1, optional: 1, height: 2.5, fall: 1 },
  centaur: { file: '../paid/creature_centaur.glb', animal: 1, lazy: 1, optional: 1, height: 2.45 }, barghest: { file: '../paid/creature_barghest.glb', animal: 1, lazy: 1, optional: 1, height: 1.35 },
  ironclad: { file: 'creature_ironclad.glb', animal: 1, lazy: [1, 'sky'], height: 1.92, maps: 1, team: [[.7, .985, .1, 1, 1]] }, // the walking suit of armour (tools/blender/ironclad.py). maps: it brings its own pictures of relief and shine
  // the Skyborn (Skyfall mode; tools/blender/skyborn.py): the same, and only loaded for that mode
  miner: SKYM('miner', 1.35), trooper: SKYM('trooper', 1.86), scorcher: SKYM('scorcher', 1.95), captain: SKYM('captain', 1.95), skimmer: SKYM('skimmer', 1.5), hovertank: SKYM('hovertank', 2.1), gunship: SKYM('gunship', 1.7),
  dragon: { file: 'creature_dragon.glb', animal: 1, lazy: 1, height: 4.0, spare: 'mdragon' }, // "Animated Dragon Three Motion Loops" by LasquetiSpice (CC-BY)
  brute: { file: 'mx_brute.glb', mixamo: 1, bold: 2, team: [DYED] },    // bare-chested, tattooed; trousers dyed
  cguard1: { file: 'mx_guard01.glb', mixamo: 1, bold: 1, bright: 1.15, team: [[.95, 1.035, .3, .7, 1], [.53, .7, .15, .8, .7]] },  // Castle Guard 01: great helm; red tabard and blue padding dyed
  cguard2: { file: 'mx_guard02.glb', mixamo: 1, bold: 1, bright: 1.15, team: [] },
  uriel: { file: 'mx_uriel.glb', mixamo: 1, bright: 1.35, team: [[.95, 1.04, .4, .6, 1]] },  // the Commander (Mixamo "Uriel A Plotexia"): ornate bronze-and-gold armour; red gloves and tassels dyed
  ganfaul: { file: 'mx_wizard.glb', mixamo: 1, bright: 1.5, team: [[.55, .7, .12, .6, .85], [.96, 1.04, .35, .8, 1]] },  // the Wizard (Mixamo "Ganfaul"): long blue-grey coat and red cords dyed                             // Castle Guard 02: kettle helm, leather and mail
  // animals (CC0, Quaternius): their own skeleton and clips, flat colours instead of a texture
  horse: { file: 'animal_horse.glb', animal: true, height: 2.3 },
  deer: { file: 'animal_elk.glb', animal: true, height: 1.72, calm: .62 }, // realistic elk (WildMesh 3D, Sketchfab, CC BY) with its own texture and clips; calm: how much of its (bright orange) colour is left
  eagle: { file: 'animal_eagle.glb', animal: true, height: .9 }, // "White Eagle Animation Fast Fly" by GremorySaiyan (Sketchfab, CC BY)
  cow: { file: 'animal_cow.glb', animal: true, height: 1.5, fit: 1, rot: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] },   // "Animated-cow" by emptypen2477 (Sketchfab, CC BY)
  sheep: { file: 'animal_sheep.glb', animal: true, height: .95, fit: 1, graze: ['kopf_017', 'maul_018'] }, // "Sheep anim" by blam (Sketchfab, CC BY)
  // licensed wild animals (Animal Variety Pack, Fab): in the private assets/paid folder, so `optional` (skipped if missing)
  wolf: { file: '../paid/animal_wolf.glb', animal: true, height: .9, optional: 1, coat: 2.9 }, // coat: how much lighter than its (very dark) photo
  boar: { file: '../paid/animal_boar.glb', animal: true, height: .85, optional: 1, coat: 1.6 },
  fox: { file: '../paid/animal_fox.glb', animal: true, height: .55, optional: 1, coat: 2.6 },
  bear: { file: 'animal_bear.glb', animal: true, height: 1.5, bright: .82 }, // realistic brown bear (WildMesh 3D, Sketchfab, CC BY)
};
// Every Mixamo character shares one skeleton, so they share these clips (mx_magic: spell casting; mx_combat: guards, blows, flinches, falls, sidesteps: tools/combat_clips.py)
const MX_CLIPS = ['mx_clips.glb', 'mx_magic.glb', 'mx_combat.glb'];
// Unit types: which character, which of its pieces show (parts / hide), extra gear, and which clip plays for what (clip names: see rig.js).
// idle = at ease, guard = an enemy is close, jog = the marching pace of foot soldiers (about 3 m/s).
// hits = blows taken in turn: [clip, the moment the weapon lands, end, speed] (seconds in the clip); hurts = flinches: [clip, from, to];
// deaths = [clip, from, speed, which side the blow came from: f(ront) b(ack) l r]; spec = the heroes' special moves, like hits.
const SH = '|ss_idle'; // the left arm keeps the shield up
const CUT = ['gs_slash*gs_slash' + SH, .7, 1.16, 1.25], CHOP = ['gs_over*gs_over' + SH, .98, 1.52, 1.35], WHIRL = ['ss_atk2', .63, 1.2, 1.25], LOW = ['ss_atk3', .8, 1.38, 1.3];
const G1 = ['gs_slash', .7, 1.18, 1.25], G2 = ['gs_slash2', .93, 1.36, 1.25], G3 = ['gs_slash2', 1.79, 2.24, 1.25], G4 = ['gs_slash2', 2.7, 3.15, 1.25], GO = ['gs_over', .98, 1.6, 1.3];
const FALLS = [['d_back', 1.32, 1.15, 'f'], ['gs_death', .35, 1.25, 'f'], ['gs_death2', .3, 1.2, 'f'], ['ss_death', .1, 1.2, 'f'], ['d_fwd', 1.3, 1.15, 'b'], ['d_left', .95, 1.1, 'r'], ['d_right', 1.2, 1.1, 'l']];
const SHURT = [['ss_guardup', .12, .6], ['gs_hit2*gs_hit2' + SH, .16, .72]], GHURT = [['gs_hit1', .14, .78], ['gs_hit2', .16, .8]];
const JOG = 'ss_walk>ss_run@3', UPJOG = 'm_walk>m_run@3'; // (UPJOG: upright, for those who carry a staff)
const SS = { idle: 'idle|ss_idle%low', guard: 'ss_idle', walk: 'ss_walk', jog: JOG, run: 'ss_run', block: 'ss_block' }, GS = { idle: 'idle+gs_idle', guard: 'gs_idle', walk: 'gs_walk', jog: JOG + '*gs_run', run: 'ss_run*gs_run', block: 'gs_guard_idle' };
const BOW = { idle: 'idle%bow', guard: 'bow_idle', walk: 'ss_walk*bow_run&R', jog: JOG + '*bow_run', run: 'ss_run*bow_run', aim: 'bow_draw', shoot: 'bow_draw' }, XB = { idle: 'idle+xb_idle', guard: 'xb_idle', walk: 'xb_walk', jog: JOG + '*xb_walk', run: 'ss_run*xb_walk', aim: 'xb_fire', shoot: 'xb_fire' };
const quick = (hits, r) => hits.map(h => [h[0], h[1], h[2], r]);
const KINDS = {
  sword: { model: 'paladin', cape: 3, parts: ['Body', 'Helmet', 'Shield'], gear: ['longsword', 'plume'], clips: SS, hits: [CUT, WHIRL, CHOP, LOW], hurts: SHURT },
  spear: { model: 'paladin', parts: ['Body', 'Helmet', 'Shield'], gear: ['spear', 'plume'], clips: { ...SS, guard: '~spear_idle' }, hits: [['~spear_thrust', .42, .95, 1.15], ['~spear_high', .42, .95, 1.15]], hurts: SHURT },
  legion: { model: 'paladin', cape: 3, look: 'bronze', parts: ['Body', 'Helmet', 'Shield'], gear: ['gladius', 'plume'], clips: SS, hits: [CUT, LOW, WHIRL, CHOP], hurts: SHURT },
  // (the villains of the campaign, below: `dye` = their own colour in place of their side's)
  // out of a fight the heroes look relaxed: sword held low / staff upright, free arm loose (the pack stances held the blade up in guard, the wizard's hand up)
  hero: { model: 'uriel', look: 'regal', cape: 1, helm: 1, gear: ['kingsword', 'helm', 'mantle'], clips: { idle: 'idle%side', guard: 'gs_idle', walk: 'm_walk%drag&L', jog: 'm_run%drag&L', run: 'sprint_run%drag&L', block: 'gs_guard_idle' },
    // a five-blow combo: the single slash, the three cuts of the great-sword combo clip, and an overhead finish
    hits: [G1, G2, G3, G4, GO], inTurn: 1, hurts: GHURT, size: 1.04, spec: { spin: ['gs_spin', .45, 1.62, 1.35], slam: ['gs_plant', 2.45, 3.5, 2.3], leap: ['gs_leap', 1.16, 1.95, 1.5], kick: ['gs_kick', .75, 1.35, 1.7] } },
  wizard: { model: 'ganfaul', look: 'arcane', cape: 1, hood: 1, gear: ['archstaff', 'hood', 'cowl'], clips: { idle: 'idle%staff', guard: 'm_idle%cast', walk: 'm_walk*idle%stride&R', jog: UPJOG + '*idle%trail&R', run: 'm_run*idle%trail&R', sprint: 'sprint_run*idle%trail&R', block: 'm_guard_idle%cast' },
    hits: [['m_bolt%cast', .93, 1.7, 1.45], ['m_bolt2%cast', .85, 1.6, 1.45], ['m_bolt3%cast', .95, 1.75, 1.45]], inTurn: 1, hurts: [['h_front', .05, .7], ['h_left', .05, .7]], spec: { fireball: ['m_fire%cast', .9, 2, 1.5], frost: ['m_nova%cast', .9, 2, 1.5], chain: ['m_chain%cast', .9, 2, 1.5] }, size: 1.02 },
  guard: { model: 'cguard1', cape: 3, look: 'steel', gear: ['greatsword', 'tallcrest'], clips: GS, hits: [G1, G2, GO, G3], hurts: GHURT, size: 1.06 },
  halberd: { model: 'cguard2', look: 'black', gear: ['halberd', 'crest'], clips: GS, hits: [GO, G1, G2], hurts: GHURT },
  berserker: { model: 'brute', clips: GS, hits: quick([G2, G3, G4, G1, GO], 1.45), hurts: GHURT },
  archer: { model: 'mxarcher', parts: ['Body', 'Helmet', 'Extra', 'Bow'], gear: ['shaft'], ranged: 'bow', clips: BOW, hurts: GHURT },
  crossbow: { model: 'mxarcher', parts: ['Body', 'Helmet', 'Extra'], gear: ['xbow', 'xgrip'], ranged: 'xbow', clips: { ...XB, load: '~xb_load' }, hurts: GHURT },
  repeater: { model: 'mxarcher', look: 'lacquer', parts: ['Body', 'Helmet', 'Extra'], gear: ['xbow', 'xgrip', 'magazine'], ranged: 'xbow', clips: XB, hurts: GHURT },
  healer: { model: 'mxpeasant', gear: ['staff'], clips: { idle: 'idle%staff', walk: 'm_walk*idle%stride&R', jog: UPJOG + '*idle%trail&R' }, hits: [['m_bolt2%cast', .85, 1.5, 1.2]], hurts: [['h_front', .05, .7]] },
  // people you meet in the rooms (rooms.js): a palace guard at ease with his halberd upright, townsfolk with empty hands, a priest leaning on his staff
  watch: { model: 'cguard1', look: 'steel', gear: ['pole', 'tallcrest'], clips: { idle: 'idle%staff' }, size: 1.06 },
  folk: { model: 'mxpeasant', clips: { idle: 'idle' } }, priest: { model: 'mxpeasant', gear: ['staff'], clips: { idle: 'idle%staff' } },
  // villagers: a tool and a move for every job (tools = pieces shown only while they are in use: see TOOL)
  peasant: { model: 'brute', hide: ['Weapon'], tools: ['axe', 'pick', 'hammer', 'hoe', 'logs', 'sack', 'basket'],
    clips: { idle: 'idle', guard: 'gs_idle', walk: 'ss_walk*idle&LR', jog: JOG + '*idle&LR', run: 'ss_run*idle&LR', carry: JOG + '*xb_walk', berries: 'f_pull', butcher: 'f_dig' },
    // stroke jobs: [clip, the moment the tool lands, from, to]: one stroke per work beat of the game, so sound, chips and tool agree
    work: { chop: ['gs_slash', .72, .2, 1.24], mine: ['gs_over', .98, .32, 1.62], build: ['idle+ss_atk4', .52, .1, .98], farm: ['gs_over', .98, .32, 1.62] }, hits: [G1, GO], hurts: GHURT },
};
// God mode monsters
// the Skyborn: soldiers in suits, and machines that glide (their one gait leans into the way they go)
const SUIT = model => ({ model, need: 1, ranged: 'gun', clips: { idle: 'Idle', guard: 'Guard', walk: 'Walk', run: 'Run', portrait: 'Guard', death: 'DeathFall' }, hits: [['Shoot', .3, 1, 1]], hurts: [['Hurt', .02, .5]], pace: { walk: 1.35, run: 3.1, runAt: 2.1 }, minRate: .6 });
const HOVER = (model, v) => ({ model, need: 1, ranged: 'gun', clips: { idle: 'Idle', walk: 'Fly', run: 'Fly', portrait: 'Idle', death: 'Death' }, hits: [['Shoot', .1, .9, 1]], hurts: [['Hurt', .02, .5]], pace: { walk: v, run: v * 2, runAt: v * 1.9 }, minRate: .9 });
Object.assign(KINDS, {
  blackknight: { ...KINDS.hero, look: 'dread', dye: 0x4a1014, gear: ['darksword', 'dreadhelm', 'mantle'], size: 1.1 },
  warlord: { ...KINDS.hero, dye: 0x9a1b1e, gear: ['kingsword', 'warhelm', 'mantle'], size: 1.08 },
  chief: { ...KINDS.berserker, dye: 0x6a2a1a, gear: ['bigaxe', 'mantle'], hits: [G1, G2, G3, GO], inTurn: 1, spec: KINDS.hero.spec, size: 1.14 },
  // the five power heroes (champions.js; what they wear: champlooks.js)
  dawnwarden: { model: 'paladin', look: 'dawn', cape: 1, helm: 1, parts: ['Body', 'Shield'], gear: ['sunmace', 'dawnhelm', 'dawnplate'], clips: SS, hits: [CUT, LOW, WHIRL, CHOP], inTurn: 1, hurts: SHURT, size: 1.04,
    spec: { charge: ['ss_run*ss_block', .6, .9, 1], dawn: ['gs_cheer|ss_idle', .9, 2, 1.4], sunfall: ['gs_over*gs_over' + SH, .98, 1.6, 1.3], leap: ['gs_leap', 1.16, 1.95, 1.5], kick: ['gs_kick', .75, 1.35, 1.7] } },
  hammerlord: { model: 'cguard1', look: 'anvil', cape: 1, gear: ['warhammer', 'ironcrest', 'bulwark'], clips: GS, hits: [G1, G2, GO, G3], inTurn: 1, hurts: GHURT, size: 1.06,
    spec: { hammerfall: ['gs_leap', 1.16, 1.95, 1.5], rampart: ['gs_plant', 2.45, 3.5, 2.3], fault: ['gs_over', .98, 1.6, 1.3], leap: ['gs_leap', 1.16, 1.95, 1.5], kick: ['gs_kick', .75, 1.35, 1.7] } },
  emberdancer: { model: 'mxarcher', look: 'ember', parts: ['Body', 'Extra'], gear: ['emberblade', 'emberleft', 'lanternhat', 'silks'], clips: { ...SS, idle: 'idle%side', walk: 'm_walk%drag&L', jog: 'm_run%drag&L', run: 'sprint_run%drag&L' }, hits: quick([CUT, WHIRL, LOW, CHOP], 1.7), inTurn: 1, hurts: SHURT, size: 1.02,
    spec: { ember: ['ss_atk2', .63, 1.5, 1.2], lanterns: ['m_fire', .9, 2, 1.5], fan: ['ss_atk3', .8, 1.38, 1.5], leap: ['gs_leap', 1.16, 1.95, 1.7], kick: ['gs_kick', .75, 1.35, 1.8] } },
  thunderaxe: { model: 'brute', look: 'storm', hide: ['Weapon'], cape: 1, gear: ['stormhelm', 'wolfpelt'], tools: ['runeaxe'], throws: 1, // (throws: his weapon can be out of his hand)
    clips: { ...GS, idle: 'idle%side', walk: 'm_walk%drag&L', jog: 'm_run%drag&L', run: 'sprint_run%drag&L' }, hits: [G1, G2, G3, G4, GO], inTurn: 1, hurts: GHURT, size: 1.05,
    spec: { axethrow: ['gs_slash', .7, 1.18, 1.25], clap: ['gs_plant', 2.45, 3.5, 2.3], rage: ['gs_cheer', .9, 2, 1.3], leap: ['gs_leap', 1.16, 1.95, 1.5], kick: ['gs_kick', .75, 1.35, 1.7] } },
  troll: { model: 'warrok', gear: ['bigaxe'], clips: GS, hits: quick([GO, G1, G2], 1.05) },
  demon: { model: 'demon', clips: GS, hits: quick([G2, G3, G1, GO], 1.15) },
  skeleton: { model: 'skeleton', gear: ['axe'], clips: { ...SS, guard: 'gs_idle' }, hits: [G1, WHIRL, GO], hurts: GHURT },
  dragon: { model: 'mdragon', clips: { idle: 'Hover', walk: 'Fly', run: 'Glide', portrait: 'Idle', death: 'Crash' }, hits: [['HoverFire', .62, 1.55, 1.1]], hurts: [['HoverHit', .05, .6]], pace: { walk: 5, run: 7, runAt: 6.6 }, minRate: .85 }, // (flying fast it glides)
  griffon: { model: 'griffon', need: 1, clips: { idle: 'Hover', walk: 'Fly', run: 'Glide', portrait: 'Idle', death: 'Crash' }, hits: [['Claws', .36, 1, 1.05]], hurts: [['FlyHit', .05, .6]], pace: { walk: 6, run: 9, runAt: 7.8 }, minRate: .85 },
  centaur: { model: 'centaur', need: 1, ranged: 'bow', clips: { idle: 'Rest', guard: 'Idle', walk: 'Walk', run: 'Gallop', portrait: 'Idle', death: 'Death' }, hits: [['Shoot', .12, 1.16, .77]], hurts: [['Hurt', .05, .6]], pace: { walk: 1, run: 3.9, runAt: 2.2 } }, // (looses, then takes the next arrow and draws)
  ironclad: { model: 'ironclad', need: 1, ranged: 'gun', clips: { idle: 'Idle', guard: 'Guard', walk: 'Walk', run: 'Run', portrait: 'Guard', death: 'DeathFall' }, hits: [['Shoot', .3, 1.2, 1]], hurts: [['Hurt', .02, .58]], pace: { walk: 1.13, run: 1.97, runAt: 1.62 }, minRate: .6 },
  miner: { model: 'miner', need: 1, clips: { idle: 'Idle', walk: 'Fly', run: 'Fly', carry: 'Haul', portrait: 'Idle', death: 'Death' }, work: { mine: ['Mine', .2, 0, 1.2], build: ['Mine', .2, 0, 1.2] }, hits: [['Strike', .25, .8, 1]], hurts: [['Hurt', .02, .5]], pace: { walk: 3, run: 9, runAt: 8 }, minRate: .8 },
  trooper: SUIT('trooper'), scorcher: SUIT('scorcher'), captain: { ...SUIT('captain'), spec: { rocket: ['Rocket', .3, 1, 1], stasis: ['Stasis', .4, 1.2, 1], strike: ['Point', .5, 1.3, 1] } },
  admiral: { ...SUIT('captain'), size: 1.15, dye: 0xb3202c, gear: ['admiral'], spec: { rocket: ['Rocket', .3, 1, 1], stasis: ['Stasis', .4, 1.2, 1], strike: ['Point', .5, 1.3, 1] } },
  skimmer: HOVER('skimmer', 6.4), hovertank: HOVER('hovertank', 2.6), gunship: HOVER('gunship', 5.4),
  barghest: { model: 'barghest', need: 1, clips: { idle: 'Idle', guard: 'Guard', walk: 'Walk', run: 'Run', death: 'Death' }, hits: [['Bite', .3, .78, 1], ['Leap', .46, .98, 1.15]], hurts: [['Hurt', .05, .6]], pace: { walk: 1.07, run: 4.8, runAt: 2.4 } },
  dragon0: { model: 'dragon', clips: { idle: 'Flying', walk: 'Flying', run: 'Flying', death: 'Flying' }, pace: { walk: 2.6, run: 99, runAt: 99 } },
});
// animals: pace = ground speed each clip was made for, runAt = speed where walking turns into a gallop
const BEAST = { idle: 'Idle', walk: 'Walk', run: 'Gallop', death: 'Death' };
const HORSE = { model: 'horse', clips: BEAST, pace: { walk: 1.9, run: 6.2, runAt: 3.2 } }; // coat and tack: horse.js
Object.assign(KINDS, {
  deer: { model: 'deer', clips: { idle: 'Eat', walk: 'Walk', run: 'Run', death: 'Death' }, pace: { walk: 1.3, run: 5.5, runAt: 2.4 }, minRate: .6 }, // grazes when standing
  bear: { model: 'bear', clips: { idle: 'Eat', walk: 'Walk', run: 'Run', death: 'Death' }, hits: [['Attack', .2, 1.52, 1.2]], pace: { walk: 1.1, run: 5, runAt: 1.8 }, minRate: .6 },
  cow: { model: 'cow', clips: { idle: 'Idle', walk: 'Walk', run: 'Run', death: 'Death' }, pace: { walk: 1.2, run: 4.5, runAt: 1.8 } },
  sheep: { model: 'sheep', clips: { idle: 'Eat', walk: 'Walk', run: 'Run', death: 'Death' }, pace: { walk: .9, run: 3.5, runAt: 1.6 } }, // grazes when standing
  eagle: { model: 'eagle', clips: { idle: 'Fly', walk: 'Fly', run: 'Fly', death: 'Fly' }, pace: { walk: 1, run: 99, runAt: 99 } },
  wolf: { model: 'wolf', clips: { idle: 'Idle', walk: 'Walk', run: 'Run', death: 'Death' }, hits: [['Attack', .15, .99, 1.4]], pace: { walk: 1.3, run: 6, runAt: 2.6 }, minRate: .6 },
  boar: { model: 'boar', clips: { idle: 'Idle', walk: 'Walk', run: 'Run', death: 'Death' }, hits: [['Attack', .15, 1.19, 1.3]], pace: { walk: .9, run: 5, runAt: 2 }, minRate: .6 },
  fox: { model: 'fox', clips: { idle: 'Idle', walk: 'Walk', run: 'Run', death: 'Death' }, pace: { walk: 1, run: 6.5, runAt: 2.4 }, minRate: .6 },
  h_knight: { ...HORSE, coat: 'bay', tack: 'knight' },
  h_cross: { ...HORSE, coat: 'grey', tack: 'cross' },
  h_light: { ...HORSE, coat: 'chestnut', tack: 'plain' },
  h_dark: { ...HORSE, coat: 'black', tack: 'steppe' },
  h_hero: { ...HORSE, coat: 'grey', tack: 'rich' },
  h_gale: { ...HORSE, coat: 'white', tack: 'rich' },
  h_cart: { ...HORSE, coat: 'bay', tack: 'plain' },
});
// riders: seated lower body, with the fighting clips played on the upper body only ("seat+clip")
const SIT = 'sit', RIDE = { idle: SIT, walk: SIT, run: SIT }, RFALL = [['d_left', 1.5, 1.2, ''], ['ss_death', .6, 1.2, '']], ride = hits => hits.map(h => [SIT + '+' + h[0], h[1], h[2], h[3]]);
Object.assign(KINDS, {
  r_knight: { model: 'paladin', cape: 2, parts: ['Body', 'Helmet', 'Shield'], gear: ['longsword', 'plume'], clips: RIDE, hits: ride([CUT, CHOP]), deaths: RFALL },
  r_hero: { model: 'uriel', look: 'regal', cape: 2, helm: 1, gear: ['kingsword', 'helm', 'mantle'], clips: RIDE, hits: ride([G1, G2, GO]), inTurn: 1, deaths: RFALL },
  r_light: { model: 'cguard2', gear: ['spear', 'cloak'], clips: { ...RIDE, guard: SIT + '+~spear_idle' }, hits: ride([['~spear_thrust', .42, .95, 1.15]]), deaths: RFALL },
  r_archer: { model: 'mxarcher', parts: ['Body', 'Helmet', 'Extra', 'Bow'], gear: ['shaft'], ranged: 'bow', clips: { ...RIDE, aim: SIT + '+bow_draw', shoot: SIT + '+bow_draw' }, deaths: RFALL },
  r_gale: { model: 'mxarcher', cape: 2, parts: ['Body', 'Extra', 'Bow'], gear: ['shaft', 'eaglehelm', 'pennants'], ranged: 'bow', clips: { ...RIDE, aim: SIT + '+bow_draw', shoot: SIT + '+bow_draw' }, deaths: RFALL,
    spec: { volley: [SIT + '+bow_draw', 1.05, 1.3, 1.9], gale: [SIT + '+bow_draw', 1.05, 1.3, 2], tailwind: [SIT + '+gs_cheer', .9, 2, 1.4] } },
});
// mounted unit types: [horse, rider]
const MOUNTS = { knight: ['h_knight', 'r_knight'], crusader: ['h_cross', 'r_knight'], lightcav: ['h_light', 'r_light'], horsearcher: ['h_dark', 'r_archer'], khanguard: ['h_dark', 'r_archer'], herohorse: ['h_hero', 'r_hero'], galerider: ['h_gale', 'r_gale'] };
// the men who work the machines: each has a place [to the left, height, ahead] while it rolls and while it stands or shoots
const HEAVE = { idle: 'idle', guard: 'idle', walk: 'ss_walk&P', jog: JOG + '&P', run: 'ss_run&P', berries: 'f_pull' };
Object.assign(KINDS, {
  c_crew: { model: 'brute', hide: ['Weapon'], clips: HEAVE },
  c_driver: { model: 'mxarcher', parts: ['Body', 'Helmet'], clips: { idle: 'chair+idle&P', walk: 'chair+idle&P', run: 'chair+idle&P' } },
  c_gunner: { model: 'mxarcher', parts: ['Body', 'Helmet'], clips: { idle: 'idle+idle&P', walk: 'idle+idle&P', run: 'idle+idle&P' } },
});
const CREWS = {
  catapult: [{ k: 'c_crew', roll: [.46, 0, -1.5], rest: [1.12, 0, -.75], face: -.5 }, { k: 'c_crew', roll: [-.46, 0, -1.5], rest: [-1.12, 0, -.35], face: .6 }],
  bombard: [{ k: 'c_crew', roll: [.42, 0, -1.75], rest: [1.05, 0, -.9], face: -.3 }, { k: 'c_crew', roll: [-.42, 0, -1.75], rest: [-1.05, 0, -.7], face: .3 }],
  warwagon: [{ k: 'h_cart', roll: [0, 0, 2.5], on: 1 }, { k: 'c_gunner', roll: [0, .78, -.62], on: 1 }],
  battlecar: [{ k: 'c_driver', roll: [.38, .5, -.18], on: 1 }, { k: 'c_gunner', roll: [0, .78, -1.12], on: 1 }],
};
export const ANIM = { on: false, ready: false, kinds: KINDS, mounts: MOUNTS, crews: CREWS, rigs: {}, pbr: true, ground: null }; // ground(x, z) = height of the land (set by main.js)

/** Are animated soldiers switched on? (Settings, or ?anim=1 / ?anim=0 in the address) */
export function animWanted() {
  if (/[?&#]anim=1/.test(location.href)) return true; if (/[?&#]anim=0/.test(location.href)) return false;
  try { const v = JSON.parse(localStorage.getItem('bf.settings') || '{}').animOn; return v === undefined ? ANIM_DEFAULT : !!v; } catch { return ANIM_DEFAULT; }
}


const deathsOf = def => def.deaths || (MODELS[def.model].mixamo ? FALLS : def.clips.death ? [[def.clips.death, 0, 1, '']] : []);
/** Every clip a unit type can play. */
const clipsOf = def => [...Object.values(def.clips), ...[def.hits, def.hurts, deathsOf(def), Object.values(def.work || {}), Object.values(def.spec || {})].flatMap(l => (l || []).map(h => h[0]))];
const namesFor = id => [...new Set(Object.values(KINDS).filter(k => k.model === id).flatMap(clipsOf))];
/** The light model that goes with a character file (none = the detailed one is used everywhere). */
const loOf = (get, id) => id === 'dragon' ? null : get(MODELS[id].file.replace('.glb', '_lo.glb')).catch(() => null);
const LAZY = {};
const inGroup = (id, g) => [].concat(MODELS[id].lazy || []).includes(g);
let begun; /** Settled once loadAnim has done its work. */ const started = new Promise(ok => { begun = ok; });
/** Load and bake the models that few games need, the first time one does. group 1: the creatures of God mode; 'sky': the troops of the Skyborn. */
export function loadLazy(group = 1) {
  return LAZY[group] || (LAZY[group] = started.then(async () => {
    if (!ANIM.on || !LAZY.get) return false;
    const got = {}, load = id => LAZY.get(MODELS[id].file).then(m => (got[id] = m)).catch(e => { if (!MODELS[id].optional) console.warn('Model missing', id, e); return null; }), all = Object.keys(MODELS).filter(id => inGroup(id, group) && !ANIM.rigs[id]);
    await Promise.all(all.filter(id => !MODELS[id].spare).map(load)); await Promise.all(all.filter(id => MODELS[id].spare && !got[MODELS[id].spare]).map(load)); if (group === 1 && !got.mdragon) KINDS.dragon = KINDS.dragon0; // (a spare is only fetched when the better one is not here)
    const ids = all.filter(id => got[id]), models = ids.map(id => got[id]), lows = await Promise.all(ids.map(id => loOf(LAZY.get, id)));
    ids.forEach((id, i) => { if (models[i] && !ANIM.rigs[id]) try { makeRig(id, models[i], lows[i]); } catch (e) { console.warn('Could not prepare', id, e); } });
    if (group === 1) ANIM.lazy = 1; return true;
  }));
}
function makeRig(id, model, lo) {
  const M = MODELS[id], rig = M.animal ? bakeAnimal(model, namesFor(id), M) : bakeMixamo(model, LAZY.all, namesFor(id), M, LAZY.hips); rig.id = id;
  if (!rig.map) { rig.parts = rounded(rig.parts); rig.alphaTest = .45; } // (the horse: painted here, hair and the edges of the cloths are cut out)
  if (lo) try { rig.lod = lodParts(lo, rig); if (!rig.map) rig.lod = rounded(rig.lod); } catch (e) { console.warn('No light model for', id, e); }
  ANIM.rigs[id] = rig;
}
/** Load the characters + clips and bake them. Safe to call when switched off (does nothing). */
export async function loadAnim(pbr) {
  ANIM.pbr = pbr; if (!animWanted()) return begun();
  try {
    const loader = new GLTFLoader(), v = window.BF_VERSION || '', base = new URL('../assets/anim/', import.meta.url).href.split('?')[0];
    const cache = {}, get = f => cache[f] || (cache[f] = file(`${base}${f}?v=${v}`).then(b => loader.parseAsync(b, base)));
    const need = [...new Set(Object.values(KINDS).map(k => k.model))].filter(id => !MODELS[id].lazy);
    const [clips, models, lows] = await Promise.all([Promise.all(MX_CLIPS.map(get)), Promise.all(need.map(id => get(MODELS[id].file).catch(e => { if (!MODELS[id].optional) throw e; console.info('Optional model not here:', id); return null; }))), Promise.all(need.map(id => loOf(get, id)))]);
    const hipsOf = f => f?.scene.getObjectByName('mixamorigHips')?.position.length() || 1, hips = hipsOf(clips[0]), all = {}; // hip height of the body the clips were made on
    for (const f of clips) { const k = hips / hipsOf(f); for (const c of f.animations) { if (Math.abs(k - 1) > 1e-4) for (const tr of c.tracks) if (tr.name === 'mixamorigHips.position') for (let i = 0; i < tr.values.length; i++) tr.values[i] *= k; all[c.name] = c; } } // clips made on another body: hip motion rescaled to the first file's
    Object.assign(LAZY, { get, all, hips }); ANIM.clips = all;
    need.forEach((id, i) => { if (models[i]) makeRig(id, models[i], lows[i]); }); // (an optional model may not be on this server)
    ANIM.on = ANIM.ready = true;
  } catch (e) { console.warn('Animated soldiers could not load; using the built-in figures.', e); ANIM.on = false; }
  begun();
}

// ---------- baking ----------
// Bone positions are stored as half-precision numbers (accurate to about a millimetre), 3 texels per bone.
const HB = new Uint16Array(512), HS = new Uint8Array(512);
for (let i = 0; i < 256; i++) { const e = i - 127, [b, s] = e < -27 ? [0, 24] : e < -14 ? [0x400 >> (-e - 14), -e - 1] : e <= 15 ? [(e + 15) << 10, 13] : [0x7c00, e < 128 ? 24 : 13]; HB[i] = b; HB[i | 256] = b | 0x8000; HS[i] = HS[i | 256] = s; }
function toHalf(f32, out, o) { const u = new Uint32Array(f32.buffer, f32.byteOffset, f32.length); for (let i = 0; i < u.length; i++) { const f = u[i], e = f >>> 23; out[o + i] = HB[e] + ((f & 0x7fffff) >> HS[e]); } }
const fromHalf = THREE.DataUtils.fromHalfFloat;
/** What bakeMixamo and bakeAnimal have in common: the pieces of the figure, its texture, and the finished bone texture. */
function rigOf(gltf, parts, skel, table, half, rows, more) {
  const nB = skel.bones.length, W = nB * 3, boneIdx = {}; skel.bones.forEach((b, i) => { boneIdx[b.name] = i; });
  const tex = new THREE.DataTexture(half, W, rows, THREE.RGBAFormat, THREE.HalfFloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const mt = parts[0].material, bind = skel.boneInverses.map(m => m.clone().invert()); // where each bone sits in the rest pose
  const rig = { parts, table, uBones: { value: tex }, boneIdx, bind, map: mt.map || null, alphaTest: mt.alphaTest || 0, double: mt.side === THREE.DoubleSide, nscale: mt.normalScale?.clone() || new THREE.Vector2(1, 1), teamMaps: {}, nB, W, rows, ...more };
  /** The matrix of a bone in a baked row. */
  rig.mat = (row, b, m) => { const o = (row * W + b * 3) * 4, v = i => fromHalf(half[o + i]); return m.set(v(0), v(1), v(2), v(3), v(4), v(5), v(6), v(7), v(8), v(9), v(10), v(11), 0, 0, 0, 1); };
  /** Height of a bone's joint in a baked row (game units). */
  rig.jointY = (bone, row) => { const b = boneIdx[bone]; if (b === undefined) return 0; const o = (row * W + b * 3) * 4 + 4, e = bind[b].elements; return fromHalf(half[o]) * e[12] + fromHalf(half[o + 1]) * e[13] + fromHalf(half[o + 2]) * e[14] + fromHalf(half[o + 3]); };
  return rig;
}
const skinned = root => { const parts = []; root.traverse(o => { if (o.isSkinnedMesh) parts.push(o); }); return parts; };
/** Walk over the posed vertices (every third is plenty to measure a figure). data = 12 numbers per bone. */
function measure(parts, data, o, each, every = 3) {
  const v = new THREE.Vector3();
  for (const mesh of parts) {
    const g = mesh.geometry, P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    for (let i = 0; i < P.count; i += every) {
      v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix); let x = 0, y = 0, z = 0;
      for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (!w) continue; const b = o + SI.getComponent(i, k) * 12; x += w * (data[b] * v.x + data[b + 1] * v.y + data[b + 2] * v.z + data[b + 3]); y += w * (data[b + 4] * v.x + data[b + 5] * v.y + data[b + 6] * v.z + data[b + 7]); z += w * (data[b + 8] * v.x + data[b + 9] * v.y + data[b + 10] * v.z + data[b + 11]); }
      each(x, y, z);
    }
  }
}
function bakeMixamo(gltf, all, names, M, clipHips) {
  const root = gltf.scene; root.updateMatrixWorld(true); const parts = skinned(root), skel = parts[0].skeleton, sk = new Skel(skel.bones, skel.boneInverses, clipHips), nB = sk.n, buf = new Float32Array(nB * 12);
  // measure the figure standing upright, then scale it to soldier height (everybody's neck at the same height, whatever they wear on their head) with the feet on the ground
  const at = sample(sk, all, 'idle'); sk.solve(at.q, at.h); sk.write(buf, 0); let lo = 1e9, hi = -1e9;
  const body = parts.filter(p => !/^(Sword|Shield|Bow|Arrow|Weapon)/.test(p.name)); measure(body, buf, 0, (x, y) => { lo = Math.min(lo, y); hi = Math.max(hi, y); });
  const sc = sk.sc = M.height ? M.height / (hi - lo) : 1.52 / (sk.wp[sk.id.mixamorigHead * 3 + 1] - lo), lift = sk.lift = -lo * sc, S = sk.s * sc, hp = [0, 0, 0], table = {}; let rows = 0;
  const clips = names.filter(n => hasClip(all, n) || console.warn('No clip', n)).map(n => sample(sk, all, n)); for (const c of clips) { table[c.name] = { name: c.name, start: rows, n: c.n, dur: c.dur, loop: c.loop, pace: c.pace, phase: c.phase }; rows += c.n; }
  const half = new Uint16Array(rows * nB * 12); let r = 0;
  for (const c of clips) {
    const fall = /death|^d_|^f_dig/.test(c.name); let up = 0; // people lying or kneeling on the ground: lifted by whatever part of them would sink into it
    for (let f = 0; f < c.n; f++, r++) {
      for (let k = 0; k < 3; k++) hp[k] = c.h[f * 3 + k] * sc; hp[1] += lift + up; sk.solve(c.q.subarray(f * nB * 4), hp, S); sk.bow(/bow_draw$/.test(c.name) ? f / FPS : -1, S); sk.write(buf, 0, S);
      if (fall && f % 3 === 0) { let low = 0; measure(body, buf, 0, (x, y) => { if (y < low) low = y; }, 9); if (low < -.01) { up -= low; for (let b = 0; b < nB; b++) buf[b * 12 + 7] -= low; } else up *= .97; }
      toHalf(buf, half, r * nB * 12);
    }
  }
  return rigOf(gltf, parts, skel, table, half, rows, { sk, sc, mixamo: true, hips: 'mixamorigHips', nmap: parts[0].material.normalMap || null });
}
/** The sheep's grazing is one single pose: let it nibble, and look up now and then (its head as in the walk). bones = head and muzzle. */
function graze(clips, bones) {
  const D = 10, step = 1 / 6, T = Array.from({ length: D / step + 1 }, (_, i) => i * step), at = (c, b) => { const t = c.tracks.find(t => t.name === b + '.quaternion'); return t && new THREE.Quaternion().fromArray(t.values); }, q = new THREE.Quaternion(), S = (a, b, t) => smooth(clamp((t - a) / (b - a), 0, 1));
  return new THREE.AnimationClip('Eat', D, clips.Eat.tracks.map(t => {
    const b = bones.find(b => t.name === b + '.quaternion'), a = b && at(clips.Eat, b), w = b && at(clips.Walk, b); if (!w) return t; const v = [];
    for (const s of T) { const up = S(5.6, 6.5, s) - S(8.2, 9.2, s); q.slerpQuaternions(a, w, up + (1 - up) * .1 * Math.sin(s * 2 * Math.PI) * (.55 + .45 * Math.sin(s * .4 * Math.PI))).toArray(v, v.length); }
    return new THREE.QuaternionKeyframeTrack(t.name, T, v);
  }));
}
const FALL = [['ToFall', 0, .4], ['Falling', 0, .5], ['Ground', 0, 99]]; // clip, from, to (seconds)
function bakeAnimal(gltf, names, M) {
  const root = gltf.scene; root.updateMatrixWorld(true); const parts = skinned(root), skel = parts[0].skeleton, bones = skel.bones, nB = bones.length, B = nB * 12, all = {}; for (const c of gltf.animations) all[c.name] = c; if (M.graze) all.Eat = graze(all, M.graze);
  const crash = M.fall && names.includes('Crash') && FALL.every(([n]) => all[n]); if (crash) names = [...names, ...FALL.map(f => f[0])]; names = [...new Set(names)].filter(n => all[n]); const table = {}; let rows = 0;
  for (const n of names) { const k = Math.max(2, Math.round(all[n].duration * FPS) + 1); table[n] = { name: n, start: rows, n: k, dur: (k - 1) / FPS, loop: !/death|attack/i.test(n), pace: 0, phase: 0 }; rows += k; }
  if (crash) { const k = FALL.reduce((s, [n, a, z]) => s + Math.min(table[n].n, Math.round(z * FPS)) - Math.round(a * FPS), 0); table.Crash = { name: 'Crash', start: rows, n: k, dur: (k - 1) / FPS, loop: false, pace: 0, phase: 0 }; rows += k; }
  const data = new Float32Array(rows * B), mixer = new THREE.AnimationMixer(root), m = new THREE.Matrix4(), R = M.rot && new THREE.Matrix4().makeBasis(...M.rot.map(a => new THREE.Vector3(...a))); // models exported lying on their side: rot = where the model's x, y and z axes should point
  const rest = bones.map(b => [b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
  for (const n of names) {
    bones.forEach((b, i) => { b.position.copy(rest[i][0]); b.quaternion.copy(rest[i][1]); b.scale.copy(rest[i][2]); }); const c = all[n], t = table[n], act = mixer.clipAction(c); act.play();
    for (let f = 0; f < t.n; f++) { mixer.setTime(Math.min(f / FPS, Math.max(0, c.duration - 1e-4))); root.updateMatrixWorld(true); for (let b = 0; b < nB; b++) { m.multiplyMatrices(bones[b].matrixWorld, skel.boneInverses[b]); if (R) m.premultiply(R); const e = m.elements, o = (t.start + f) * B + b * 12; for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) data[o + r * 4 + k] = e[k * 4 + r]; } }
    act.stop(); mixer.uncacheClip(c);
  }
  const idle = table[names.find(n => /^Idle/.test(n)) || names.find(n => /idle/i.test(n)) || names[0]]; let lo = 1e9, hi = -1e9, back = -1e9, wide = 0;
  measure(parts, data, idle.start * B, (x, y, z) => { lo = Math.min(lo, y); hi = Math.max(hi, y); if (z > -.2 && z < .6) { if (Math.abs(x) < .3) back = Math.max(back, y); wide = Math.max(wide, Math.abs(x)); } }); // (and where a saddle sits)
  const sc = (M.height || 1.74) / (hi - lo); for (let i = 0; i < data.length; i++) data[i] *= sc; for (let i = 7; i < data.length; i += 12) data[i] -= lo * sc;
  // `fit`: a file whose clips stand metres beside their own middle, sink or hop. Each is put over the spot where the game has the animal, with its feet on the ground (a gallop may leave it).
  if (M.fit) for (const n of names) {
    const t = table[n], low = []; let mx, mz, f = 0;
    for (; f < t.n; f++) { if (f && M.graze && n === 'Eat') { low.push(low[0]); continue; } let a = 1e9, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; measure(parts, data, (t.start + f) * B, (x, y, z) => { a = Math.min(a, y); if (f) return; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }, f ? 7 : 1); low.push(a); if (!f) { mx = (x0 + x1) / 2; mz = (z0 + z1) / 2 - .08 * M.height; } }
    const least = Math.min(...low); for (f = 0; f < t.n; f++) for (let b = 0; b < nB; b++) { const o = (t.start + f) * B + b * 12; data[o + 3] -= mx; data[o + 7] -= /run/i.test(n) ? least : low[f]; data[o + 11] -= mz; }
  }
  // some walk/run clips travel forward (then jump back when they loop): take the travel out, and measure the stride
  const pb = bones.findIndex(b => /pelvis|hips/i.test(b.name)), bi = Math.max(0, pb);
  for (const n of names) {
    const t = table[n]; if (!/walk|run|gallop|trot/i.test(n) || t.n < 3) continue;
    const o0 = t.start * B + bi * 12, o1 = (t.start + t.n - 1) * B + bi * 12, dx = data[o1 + 3] - data[o0 + 3], dz = data[o1 + 11] - data[o0 + 11], D = Math.hypot(dx, dz); if (D < .05 * (M.height || 1)) continue;
    for (let f = 0; f < t.n; f++) { const k = f / (t.n - 1); for (let b = 0; b < nB; b++) { const o = (t.start + f) * B + b * 12; data[o + 3] -= dx * k; data[o + 11] -= dz * k; } } t.pace = D / t.dur;
  }
  if (crash) { let o = table.Crash.start; for (const [n, a, z] of FALL) { const t = table[n], f0 = Math.round(a * FPS), f1 = Math.min(t.n, Math.round(z * FPS)); data.copyWithin(o * B, (t.start + f0) * B, (t.start + f1) * B); o += f1 - f0; } } // shot out of the sky: three clips in a row
  const half = new Uint16Array(data.length); toHalf(data, half, 0);
  const mt = parts[0].material; return rigOf(gltf, parts, skel, table, half, rows, { sc, raw: { back, wide }, seatY: (back - lo) * sc, nmap: M.maps && mt.normalMap || null, mr: M.maps && mt.roughnessMap || null });
}
/** The pieces of a light model, fitted to the detailed one's skeleton: same bones in the same order, two influences per point at most. */
function lodParts(gltf, rig) {
  gltf.scene.updateMatrixWorld(true); const parts = skinned(gltf.scene), sk = parts[0].skeleton, to = sk.bones.map(b => rig.boneIdx[b.name]), fit = b => rig.bind[to[b]].clone().multiply(sk.boneInverses[b]);
  if (to.some(b => b === undefined)) throw new Error('its skeleton is different');
  const C = fit(0), C2 = fit(to.length - 1); if (C.elements.some((v, i) => Math.abs(v - C2.elements[i]) > .02 * (1 + Math.abs(v)))) throw new Error('its rest pose is different'); // where its rest space lies in the detailed file's
  return parts.map(p => {
    const g = p.geometry.clone().applyMatrix4(p.bindMatrix).applyMatrix4(C), SI = p.geometry.attributes.skinIndex, SW = p.geometry.attributes.skinWeight, n = SI.count, I = new Float32Array(n * 4), Wt = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { const w = [0, 1, 2, 3].map(k => [SW.getComponent(i, k), to[SI.getComponent(i, k)]]).sort((a, b) => b[0] - a[0]), s = w[0][0] + w[1][0] || 1; I.set([w[0][1], w[1][1], 0, 0], i * 4); Wt.set([w[0][0] / s, w[1][0] / s, 0, 0], i * 4); }
    g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(Wt, 4)); return { name: p.name, geometry: g, material: p.material, bindMatrix: new THREE.Matrix4() };
  });
}

/** Animals coloured by part (horses): one smooth skin over all the parts instead of flat facets. */
function rounded(parts) {
  const sum = new Map(), key = (P, i) => `${Math.round(P.getX(i) * 2e3)},${Math.round(P.getY(i) * 2e3)},${Math.round(P.getZ(i) * 2e3)}`, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const geos = parts.map(p => { const g = p.geometry.clone(), P = g.attributes.position, I = g.index; for (let i = 0; i < (I ? I.count : P.count); i += 3) { const t = [0, 1, 2].map(k => (I ? I.getX(i + k) : i + k)); a.fromBufferAttribute(P, t[0]); b.fromBufferAttribute(P, t[1]).sub(a); c.fromBufferAttribute(P, t[2]).sub(a); b.cross(c); for (const v of t) { const k = key(P, v), n = sum.get(k); if (n) n.add(b); else sum.set(k, b.clone()); } } return g; });
  return parts.map((p, j) => { const g = geos[j], P = g.attributes.position, N = new Float32Array(P.count * 3); for (let i = 0; i < P.count; i++) a.copy(sum.get(key(P, i)) || a.set(0, 1, 0)).normalize().toArray(N, i * 3); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return { name: p.name, geometry: g, material: p.material, bindMatrix: p.bindMatrix.clone() }; });
}

// ---------- team colours: repaint parts of the character's palette in the team colour ----------
/** Repaints the pixels d in plain arithmetic: with three.js's Color objects the game stood still for a tenth of a second, half a second on a phone, for each new kind of soldier. */
function recolour(d, th, rules, look, mixamo, bright, calm, size, bold) {
  const hue = (p, q, t) => { if (t < 0) t += 1; else if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * 6 * (2 / 3 - t) : p; };
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255, hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, e = hi - lo;
    const s = e === 0 ? 0 : l <= .5 ? e / (hi + lo) : e / (2 - hi - lo), h = e === 0 ? 0 : (hi === r ? (g - b) / e + (g < b ? 6 : 0) : hi === g ? (b - r) / e + 2 : (r - g) / e + 4) / 6;
    let H = -1, S = s, L = l, made = false; // what it becomes (H below 0: it stays as it is; made: already as light as it should be)
    for (let k = 0; k < rules.length; k++) {
      const R = rules[k], shade = R[4], minL = R[5] || 0; if (!((h >= R[0] && h < R[1]) || (h + 1 >= R[0] && h + 1 < R[1])) || s < R[2] || l > R[3]) continue;
      H = th.h; S = shade === 1 ? s * (.55 + th.s * .6) : th.s * (minL ? .62 : .85); L = Math.max(minL + l * .6, l * (.6 + th.l) * shade); break;
    }
    if (look === 'regal' || look === 'dread') { // the Commander: gilt edges on blackened steel, dark gloves, and only the small enamel in his side's colour
      const px = (i / 4) % size / size, py = (i / 4 / size | 0) / size, glove = px > .73 && px < .86 && py > .63 && py < .87, plate = ((px - .5) / .1) ** 2 + ((py - .447) / .053) ** 2 < 1 || (py < .184 && (px > .15 || py < .035) && px < .28), gilt = glove || h > .152 ? 0 : clamp((e - (plate ? .56 : h > .125 ? .4 : .27)) / .13, 0, 1);
      if (glove || H < 0) { const g0 = .115, s0 = .66, l0 = Math.min(.74, l * 1.3 + .03), l1 = glove ? l * .55 + .02 : Math.min(.62, l * 1.25 + .035), k = gilt * gilt * (3 - 2 * gilt); H = k > .5 ? g0 : .6; S = k > .5 ? s0 * (k * 2 - 1) : .12 * (1 - k * 2); L = l1 + (l0 - l1) * k; made = true; if (look === 'dread') { H = .62; S = .06; L = l1 * .42 + k * .16; } }
    } else if (look === 'arcane') { // the Wizard: robes like the night sky with gilt seams, a sash in his side's colour, gems that burn blue
      const px = (i / 4) % size / size, py = (i / 4 / size | 0) / size, red = H >= 0 && s > .4, at = (a, b, c, f) => px > a && px < b && py > c && py < f; made = true;
      if (red && (at(.08, .12, .52, .57) || (px > .86 && py > .8))) { H = .53; S = .9; L = Math.min(.8, l * 1.5 + .12); } // gems
      else if (red && (at(.355, .6, .375, .6) || at(.19, .37, 0, .1))) L *= 1.1; // the sash (already dyed)
      else if (px < .2 && py < .225) { H = h; S = s * .5; L = l * .62; } // his face, in the shadow of the hood
      else if (at(0, .2, .225, .58) && !(py > .51 && px > .04 && px < .16)) { H = .64; S = .3; L = l * .26 + .01; } // a dark tunic over the bare chest
      else if (red) { H = .112; S = .62; L = Math.min(.6, l * 1.5 + .1); }
      else if (at(.19, .46, .08, .35)) { H = .58; S = .32; L = l * .8; } // the claw
      else if (at(.1, .28, .69, .86) && s < .4) { H = .115; S = .42; L = Math.min(.8, l * 1.45 + .04); } // the skull on his shoulder: old gold
      else if (h > .5 && h < .72 && s > .1) { H = .65; S = .4; L = l * .85 + .02; }
      else if (s < .25 && !at(.36, .83, 0, .175)) { H = .62; S = .12; L = Math.min(.8, l * 1.15 + .02); }
      else { H = h; S = s * .9; L = Math.min(.9, l * (s < .25 ? 1.6 : 1.05)); }
    } else if (H < 0 && look) {
      if (look === 'dawn') { if (s < .3 && l > .035 && l < .9) { H = .1; S = .13; L = Math.min(.86, l * 2.1 + .2); made = true; } } // the Dawnwarden's: ivory
      if (look === 'gold') { if (s < .25 && l > (mixamo ? .05 : .22) && l < .85) { H = .115; S = .62; L = Math.min(.78, mixamo ? l * 1.7 + .08 : l * 1.05); } } // the Commander's gilded armour
      else if (look === 'steel') { if (s < .2 && l > .06 && l < .85) { H = .6; S = .05; L = Math.min(.86, l * 1.55 + .14); } } // the Royal Guard's polished plate
      else if (look === 'black') { if (s < .2 && l > .1) { H = .62; S = .08; L = l * .42 + .03; } } // blackened steel
      else if (look === 'bronze') { if (s < .3 && l > .035 && l < .85) { H = .082; S = .46; L = Math.min(.6, l * 1.75 + .07); made = true; } } // Roman bronze
      else if (look === 'lacquer') { if (l < .3 && s < .5) { H = .01; S = .55; L = l * .9 + .04; } } // red-lacquered leather
      else if (look === 'raider') { if (s < .25 && l > .5) { H = .07; S = .35; L = l * .55; } } // weathered: no pale cloth, darker hair
    }
    if (look === 'storm') { if (H >= 0) { S *= .8; L *= .52; made = true; } else if ((h < .055 || h > .96) && s > .36 && l > .2 && l < .72) { H = .55; S = .62; L = l * .82; made = true; } } // the Thunderaxe: trousers dark as a fir wood, tattoos blue as lightning
    else if (look === 'ember') { if (H >= 0) { H = .99; S = .62; L = Math.min(.34, L * .72); made = true; } else if (l < .34 && s < .6) { H = .02; S = .3; L = l * .55 + .02; made = true; } } // the Emberdancer: crimson silk over dark leather
    else if (look === 'anvil' && H < 0) { H = s > .25 && l < .5 ? .08 : .6; S = s > .25 && l < .5 ? .3 : .1; L = l * .46 + .03; made = true; } // the Hammerlord: iron from the forge, gloves and all
    if (bright && s < .3 && !made) { if (H < 0) H = h; L = Math.min(.9, Math.min(1, L) * bright); } // lift very dark textures
    if (calm) { H = h; S = s * calm; L = l * .94; }
    if (bold) { // seen from far above: shining steel, warm leather, and cloth in the full colour of the side
      if (bold === 1 && s < .3 && !made && H === h) { H = .6; S = .07; L = Math.min(.8, L * 1.1 + .07); } // (steel, already lifted)
      else if (H < 0) { H = h; if (s < .3 && bold === 1) { S = s * .8; L = Math.min(.86, l * 1.5 + .05); } else { S = Math.min(1, s * 1.25 + .04); L = Math.min(.82, l * 1.3 + .02); } } else if (!made && (s >= .3 || S > .5) && !look) { const up = bold === 1 ? 1.35 : 1.1; S = Math.min(1, S * 1.15); L = Math.min(.56, L * up + .03); } else if (look === 'bronze') L = Math.min(.68, L * 1.12);
    }
    if (H < 0) continue;
    S = Math.min(1, S); L = Math.min(1, L); const q = L <= .5 ? L * (1 + S) : L + S - L * S, p = 2 * L - q;
    d[i] = hue(p, q, H + 1 / 3) * 255; d[i + 1] = hue(p, q, H) * 255; d[i + 2] = hue(p, q, H - 1 / 3) * 255;
  }
}
function teamMap(rig, teamColor, look) {
  if (rig.id === 'horse') return rig.teamMaps[teamColor] || (rig.teamMaps[teamColor] = horseMap(teamColor));
  if (!rig.map?.image) return rig.map;
  const key = teamColor + (look || ''); if (rig.teamMaps[key]) return rig.teamMaps[key];
  const S = MODELS[rig.id]?.animal ? Math.min(1024, rig.map.image.width) : rig.map.image.width >= 1024 ? 512 : 256, coat = MODELS[rig.id]?.coat, calm = MODELS[rig.id]?.calm, cv = document.createElement('canvas'); cv.width = cv.height = S; const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(rig.map.image, 0, 0, S, S); const img = cx.getImageData(0, 0, S, S), d = img.data;
  if (coat) { for (let i = 0; i < d.length; i++) if (i % 4 < 3) d[i] = 255 * (1 - (1 - d[i] / 255) ** coat) * .8; } // (lifts the dark fur, keeps its pattern)
  else recolour(d, new THREE.Color(teamColor).getHSL({}, THREE.SRGBColorSpace), MODELS[rig.id]?.team || [], look, rig.mixamo, MODELS[rig.id]?.bright, calm, S, MODELS[rig.id]?.bold);
  cx.putImageData(img, 0, 0);
  cx.fillStyle = '#fff'; cx.fillRect(0, 0, 8, 8); // a white corner: extra gear (spear, bow...) samples it and is coloured per vertex instead
  const t = new THREE.CanvasTexture(cv); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  return (rig.teamMaps[key] = t);
}

// ---------- geometry: the body and the gear made here ----------
/** tool = this piece is only drawn while the unit carries that tool (kept as a negative second bone weight). */
function withAttrs(g, skinI, skinW, color, tool = 0) {
  const n = g.attributes.position.count, out = new THREE.BufferGeometry();
  out.setAttribute('position', g.attributes.position.clone());
  if (!g.attributes.normal) g.computeVertexNormals(); out.setAttribute('normal', g.attributes.normal.clone());
  const uv = color == null && g.attributes.uv ? g.attributes.uv.clone() : new THREE.BufferAttribute(new Float32Array(n * 2).fill(2 / 256), 2); // gear: the white corner (metal pieces: marked by a coordinate below the picture, see patch)
  if (color === STEEL || color === BRASS || color === IRON || color === GOLD) for (let i = 0; i < n; i++) uv.setY(i, -1);
  if (g.userData.glow) for (let i = 0; i < n; i++) uv.setY(i, -3); // it shines by itself
  if (g.userData.cloth) for (let i = 0; i < n; i++) uv.setX(i, -1); // wool: never shiny (marked by a coordinate to the left of the picture)
  out.setAttribute('uv', uv);
  const col = new Float32Array(n * 3).fill(1); if (color != null) { const c = new THREE.Color(color); for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3); }
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const I = new Float32Array(n * 4), Wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    if (skinI?.isBufferAttribute) { let s = 0; for (let k = 0; k < 4; k++) { I[i * 4 + k] = skinI.getComponent(i, k); Wt[i * 4 + k] = skinW.getComponent(i, k); s += Wt[i * 4 + k]; } for (let k = 0; k < 4; k++) Wt[i * 4 + k] /= s || 1; }
    else { I[i * 4] = skinI; Wt[i * 4] = 1; Wt[i * 4 + 1] = -tool; }
  }
  out.setAttribute('aSkinI', new THREE.BufferAttribute(I, 4)); out.setAttribute('aSkinW', new THREE.BufferAttribute(Wt, 4));
  out.setIndex(g.index ? g.index.clone() : [...Array(n).keys()]);
  return out;
}
const T = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
// Extra gear the pack doesn't have, modelled in a bone's own space (hand slots: +Y is "up the weapon", +Z is away from the palm).
// Each piece: [bone, geometry, colour, placement]
const WOOD = 0x6b4a2c, STEEL = 0xd6dbe1, BRASS = 0xb08a4a, DARK = 0x3a2c20;
/** A tapered blade with a ridge down the middle (so its facets catch the light): from y up to y + len, w wide, th thick. */
function blade(y, len, w, th, tip = .16) {
  const at = [[0, 1], [.6, .9], [1 - tip, .72], [1, .04]], pos = [], idx = []; at.forEach(([k, s]) => { const Y = y + len * k, a = w / 2 * s, b = th / 2 * Math.max(.25, s); pos.push(a, Y, 0, 0, Y, b, -a, Y, 0, 0, Y, -b); });
  for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) { const a = r * 4 + i, b = r * 4 + (i + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
  let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g = g.toNonIndexed(); g.computeVertexNormals(); g.setIndex([...Array(g.attributes.position.count).keys()]); return g;
}
/** A curved axe blade: a wedge that widens to its edge. */
function axeHead(h, d, th) { const g = new THREE.BoxGeometry(th, h * .5, d, 1, 2, 1), P = g.attributes.position; for (let i = 0; i < P.count; i++) if (P.getZ(i) > 0) { P.setX(i, P.getX(i) * .15); P.setY(i, P.getY(i) * 2); if (Math.abs(P.getY(i)) < .01) P.setZ(i, d * .62); } g.computeVertexNormals(); return g; }
/** A helmet's crest: n tufts of horsehair fanned out over the head, from r0 out to r1, w thick, from the neck (angle a0) to the brow (a1). half: only every other tuft (they have two shades). */
function brush(r0, r1, w, a0, a1, n, half = -1) {
  const pos = [], at = (a, r, x) => [x, Math.cos(a) * r, Math.sin(a) * r], quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < n; i++) if (half < 0 || i % 2 === half) {
    const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n, t = (i + .5) / n, R = r0 + (r1 - r0) * (.5 + .5 * Math.sin(Math.PI * Math.min(1, .16 + t * .8))) * (n > 1 && i % 2 ? .9 : 1), v = w * .6;
    const A = at(a, r0, -w), B = at(b, r0, -w), C = at(b, R, -v), D = at(a, R, -v), A2 = at(a, r0, w), B2 = at(b, r0, w), C2 = at(b, R, v), D2 = at(a, R, v);
    quad(A, B, C, D); quad(A2, D2, C2, B2); quad(D, C, C2, D2); quad(A, D, D2, A2); quad(B, B2, C2, C);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.setIndex([...Array(pos.length / 3).keys()]); return g;
}
const GEAR = {
  staff: () => [['handslotl', new THREE.CylinderGeometry(.024, .03, 1.78, 6), WOOD, T(0, -.2, 0)], ['handslotl', new THREE.TorusGeometry(.07, .018, 4, 8), DARK, T(0, .75, 0)], ['handslotl', shine(new THREE.OctahedronGeometry(.06)), 0x8fd6ff, T(0, .75, 0)]], // the Wizard's staff with a glowing crystal
  spear: () => [['handslotr', new THREE.CylinderGeometry(.026, .03, 2.2, 6), WOOD, T(0, .1, 0)], ['handslotr', blade(1.2, .36, .1, .035, .5), STEEL, T(0, 0, 0)], ['handslotr', new THREE.CylinderGeometry(.034, .04, .14, 6), STEEL, T(0, 1.15, 0)], ['handslotr', new THREE.ConeGeometry(.032, .12, 6).rotateX(Math.PI), STEEL, T(0, -1.05, 0)]],
  axe: () => [['handslotr', new THREE.CylinderGeometry(.03, .035, .95, 6), WOOD, T(0, .32, 0)], ['handslotr', axeHead(.3, .24, .05), STEEL, T(0, .68, .13)], ['handslotr', new THREE.BoxGeometry(.07, .13, .1), DARK, T(0, .68, -.01)]],
  bow: () => {
    const R = .62, arc = 2.0, limb = new THREE.TorusGeometry(R, .026, 5, 14, arc); limb.rotateZ(-arc / 2); limb.rotateY(-Math.PI / 2); limb.translate(0, 0, -R);
    const zs = R * Math.cos(arc / 2) - R, len = 2 * R * Math.sin(arc / 2);
    return [['handslotl', limb, WOOD, T(0, 0, .04)], ['handslotl', new THREE.CylinderGeometry(.008, .008, len, 4), 0xe8e2d0, T(0, 0, zs + .04)], ['handslotl', new THREE.CylinderGeometry(.04, .04, .16, 6), DARK, T(0, 0, .04)]];
  },
  bigaxe: () => [['handslotr', new THREE.CylinderGeometry(.03, .036, 1.25, 6), WOOD, T(0, .35, 0)], ['handslotr', new THREE.CylinderGeometry(.24, .24, .035, 10, 1, false, 0, 2.2).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), STEEL, T(0, .82, .05)], ['handslotr', new THREE.BoxGeometry(.06, .14, .1), DARK, T(0, .86, -.03)]],
  shaft: () => [['arrow', new THREE.CylinderGeometry(.0065, .0065, .74, 5), 0xc9a870, T(0, .37, 0)], ['arrow', new THREE.ConeGeometry(.013, .06, 4), STEEL, T(0, .77, 0)], ...[0, 1, 2].map(i => ['arrow', new THREE.BoxGeometry(.004, .11, .03).translate(0, .07, .019).rotateY(i * 2.0944), i ? 0xe6ddc8 : 'team', T(0, 0, 0)])], // the arrow an archer draws (Skel.bow in rig.js moves it)
  // a crossbow (+Z is its top side): tiller with a shoulder end, a steel bow with its string pulled back to the nut, a bolt in the groove, a stirrup and a trigger
  xbow: () => {
    const R = .36, arc = 1.8, y0 = .47, tx = R * Math.sin(arc / 2), ty = y0 - R + R * Math.cos(arc / 2), nut = .13, out = [], add = (g, c, m = T(0, 0, 0)) => out.push(['gripr', g, c, m]);
    const taper = (g, k, f) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) f(p, i, (p.getY(i) / k + .5)); g.computeVertexNormals(); return g; };
    add(taper(new THREE.BoxGeometry(.05, .56, .06), .56, (p, i, t) => { p.setX(i, p.getX(i) * (1.05 - t * .25)); if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) * (1.15 - t * .4)); }), WOOD, T(0, .22, .035)); // tiller
    add(taper(new THREE.BoxGeometry(.05, .24, .06), .24, (p, i, t) => { if (p.getZ(i) < 0) p.setZ(i, p.getZ(i) - (1 - t) * .055); }), WOOD, T(0, -.18, .035)); // shoulder end, deeper towards the back
    add(new THREE.TorusGeometry(R, .015, 5, 12, arc).rotateZ(Math.PI / 2 - arc / 2).scale(1, 1, 1.7), STEEL, T(0, y0 - R, .055)); add(new THREE.BoxGeometry(.07, .06, .075), DARK, T(0, y0 - .005, .04)); // the bow and its binding
    for (const s of [-1, 1]) { const dx = s * tx, dy = ty - nut, l = Math.hypot(dx, dy); add(new THREE.CylinderGeometry(.0055, .0055, l, 4), 0xe8e2d0, T(dx / 2, nut + dy / 2, .068, 0, 0, -Math.atan2(dx, dy))); }
    add(new THREE.CylinderGeometry(.018, .018, .034, 6).rotateZ(Math.PI / 2), STEEL, T(0, nut - .012, .066)); add(new THREE.TorusGeometry(.045, .009, 4, 7, Math.PI), STEEL, T(0, y0 + .02, .035)); // nut, stirrup
    add(new THREE.CylinderGeometry(.008, .008, .36, 5), 0xc9a870, T(0, nut + .18, .075)); add(new THREE.ConeGeometry(.015, .06, 4), STEEL, T(0, nut + .39, .075)); add(new THREE.BoxGeometry(.045, .07, .004), 0xb03a2a, T(0, nut + .045, .075)); // bolt
    add(new THREE.BoxGeometry(.014, .17, .012), STEEL, T(0, -.03, -.035, .35)); return out;
  },
  xgrip: () => [['gripr', new THREE.BoxGeometry(.034, .05, .12), WOOD, T(0, -.004, -.05, -.18)]], // the handle under it (the crossbow stands on his fist)
  magazine: () => [['gripr', new THREE.BoxGeometry(.05, .22, .07), 0x7a1f1a, T(0, .25, .11)], ['gripr', new THREE.BoxGeometry(.058, .018, .078), BRASS, T(0, .355, .11)], ['gripr', new THREE.BoxGeometry(.058, .018, .078), BRASS, T(0, .145, .11)]], // the repeating crossbow's box of bolts
  // villagers' tools and loads (each shown only while it is in use)
  pick: () => [['handslotr', new THREE.CylinderGeometry(.026, .03, .95, 6), WOOD, T(0, .32, 0)], ['handslotr', new THREE.ConeGeometry(.034, .36, 5).rotateX(Math.PI / 2 + .28), STEEL, T(0, .74, .2)], ['handslotr', new THREE.ConeGeometry(.034, .3, 5).rotateX(-Math.PI / 2 - .28), STEEL, T(0, .75, -.17)], ['handslotr', new THREE.BoxGeometry(.06, .09, .1), DARK, T(0, .77, .01)]],
  hammer: () => [['handslotr', new THREE.CylinderGeometry(.02, .024, .5, 6), WOOD, T(0, .12, 0)], ['handslotr', new THREE.BoxGeometry(.075, .08, .2), STEEL, T(0, .37, .01)]],
  hoe: () => [['handslotr', new THREE.CylinderGeometry(.022, .026, 1.35, 6), WOOD, T(0, .42, 0)], ['handslotr', new THREE.BoxGeometry(.17, .03, .2), STEEL, T(0, 1.06, .11, .35, 0, 0)], ['handslotr', new THREE.BoxGeometry(.04, .09, .05), DARK, T(0, 1.08, 0)]],
  logs: () => [[-.08, .28], [-.06, .45], [.07, .36]].map(([y, z], i) => ['chest', new THREE.CylinderGeometry(.078, .086, .82 - i * .07, 8).rotateZ(Math.PI / 2), i === 2 ? 0x7a5836 : 0x5d4128, T(i * .03 - .03, y - .24, z)]),
  sack: () => [['chest', new THREE.SphereGeometry(.22, 9, 7).scale(1.1, .95, .85), 0x9a7f55, T(0, -.16, .36)], ['chest', new THREE.ConeGeometry(.09, .16, 7), 0x8a7048, T(0, .07, .36)]],
  basket: () => [['chest', new THREE.CylinderGeometry(.24, .18, .24, 10, 1, true), 0x8a6a3c, T(0, -.2, .38)], ['chest', new THREE.CylinderGeometry(.17, .17, .02, 10), 0x6b4a2c, T(0, -.31, .38)], ['chest', new THREE.SphereGeometry(.22, 9, 5, 0, 6.3, 0, 1.4).scale(1, .5, 1), 0xb03a2a, T(0, -.12, .38)]],
  // elite weapons and trim
  greatsword: () => [['handslotr', new THREE.CylinderGeometry(.026, .03, .3, 6), DARK, T(0, .02, 0)], ['handslotr', new THREE.SphereGeometry(.045, 6, 4), BRASS, T(0, -.15, 0)],
    ['handslotr', new THREE.BoxGeometry(.4, .045, .05), BRASS, T(0, .19, 0)], ['handslotr', blade(.2, 1.22, .088, .026), STEEL, T(0, 0, 0)]],
  longsword: () => [['handslotr', new THREE.CylinderGeometry(.02, .022, .16, 6), DARK, T(0, .03, 0)], ['handslotr', new THREE.SphereGeometry(.034, 6, 4), BRASS, T(0, -.07, 0)], ['handslotr', new THREE.BoxGeometry(.24, .035, .04), BRASS, T(0, .12, 0)], ['handslotr', blade(.13, .86, .07, .022), STEEL, T(0, 0, 0)]],
  gladius: () => [['handslotr', new THREE.CylinderGeometry(.02, .022, .14, 6), WOOD, T(0, .03, 0)], ['handslotr', new THREE.SphereGeometry(.04, 6, 4), BRASS, T(0, -.06, 0)], ['handslotr', new THREE.SphereGeometry(.05, 6, 3).scale(1.3, .5, .8), BRASS, T(0, .12, 0)], ['handslotr', blade(.13, .62, .085, .024, .28), STEEL, T(0, 0, 0)]],
  halberd: () => [['handslotr', new THREE.CylinderGeometry(.027, .032, 2.4, 6), WOOD, T(0, .5, 0)], ['handslotr', new THREE.ConeGeometry(.045, .38, 6), STEEL, T(0, 1.88, 0)],
    ['handslotr', new THREE.CylinderGeometry(.21, .21, .028, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), STEEL, T(0, 1.5, .03)],
    ['handslotr', new THREE.BoxGeometry(.03, .05, .2), STEEL, T(0, 1.56, -.12, -.35, 0, 0)], ['handslotr', new THREE.BoxGeometry(.05, .34, .05), DARK, T(0, 1.42, 0)]],
  pole: () => GEAR.halberd().map(([, ...r]) => ['handslotl', ...r]), // the same, held upright at his side
  crest: (y = .14, r = .19) => [0, 1].map(k => ['head', brush(r, r + .17, .03, -1.3, 1.0, 11, k), k ? 'team-' : 'team', T(0, y, 0)]).concat([['head', brush(r - .01, r + .015, .036, -1.25, .95, 1), DARK, T(0, y, 0)]]),
  tallcrest: () => GEAR.crest(.21, .17), // for the flat top of a great helm
  plume: () => [0, 1].map(k => ['head', brush(.105, .225, .026, -1.95, 1.0, 13, k), k ? 'team-' : 'team', T(0, .085, .01)]).concat([['head', brush(.1, .122, .032, -1.9, .95, 4), DARK, T(0, .085, .01)]]), // on the soldiers' closed helmets: whose man he is, seen from above
  cloak: () => { const g = new THREE.PlaneGeometry(1, 1, 6, 6), P = g.attributes.position; g.userData.cloth = 1; // a short riding cloak over the shoulders, blown back a little
    for (let i = 0; i < P.count; i++) { const u = P.getX(i) * 2, v = .5 - P.getY(i), w = .2 + .15 * v; P.setXYZ(i, -u * w, .33 - .05 * u * u * (1 - v) - .56 * v, -.17 - .1 * (1 - u * u) * (1 - v * .5) - .3 * v * v + .02 * Math.sin(u * 7) * v); }
    g.computeVertexNormals(); const back = g.clone(), I = back.index.array, N = back.attributes.normal; for (let i = 0; i < I.length; i += 3) { const t = I[i]; I[i] = I[i + 1]; I[i + 1] = t; } for (let i = 0; i < N.count * 3; i++) N.array[i] *= -1; return [['chest', g, 'team', T(0, 0, 0)], ['chest', back, 0x4a3a30, T(0, 0, 0)]]; },
  ...REGALIA, ...CHAMP_GEAR,
  quiver: () => [['chest', new THREE.CylinderGeometry(.09, .075, .6, 7), DARK, T(.1, .1, -.3, 0, 0, -.45)], ['chest', new THREE.CylinderGeometry(.07, .07, .12, 5), 0xd8d2c0, T(.25, .42, -.3, 0, 0, -.45)]],
};
/** One GEAR weapon as a single vertex-coloured shape (grip at the origin, +Y up the weapon): the weapon you see in 1st person (pov.js). */
export function gearGeo(name, more) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [, geo, color, mat] of [...GEAR[name]?.() || [], ...GEAR[more]?.() || []]) {
    const g = geo.toNonIndexed().applyMatrix4(mat); c.set(color === 'team' ? 0x8a8a8a : color);
    for (const v of g.attributes.position.array) pos.push(v); for (const v of g.attributes.normal.array) nor.push(v);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
// Mixamo hands: fingers run along the bone's +Y and the palm faces +Z. A slot maps the gear's own space (+Y up the weapon,
// +Z away from the palm, as on the KayKit hand slots) onto the bone, gripped in the palm. [bone, slot→bone matrix]
const MXR = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)).setPosition(0, .085, .035);
const MXL = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)).setPosition(0, .085, .035);
// a gun-style grip (crossbows on the rifle clips): the stock runs along the fingers' direction
const MXG = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).setPosition(0, .085, .035); // (a crossbow's top side is the back of the thumb)
// a staff held loosely in the left hand: it runs along the fingers, the top past the wrist (so it rises overhead when the arm is raised)
const MXS = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1)).setPosition(0, .07, .045);
const MX_SLOT = { stafl: ['mixamorigLeftHand', MXS], handslotr: ['mixamorigRightHand', MXR], handslotl: ['mixamorigLeftHand', MXL], gripr: ['mixamorigRightHand', MXG], arrow: ['mixamorigarrow', new THREE.Matrix4()], chest: ['mixamorigSpine2', new THREE.Matrix4()], head: ['mixamorigHead', new THREE.Matrix4()] };
/** The packs' hands came open and flat. Where a fist would close, in the hand bone's own space (fingers along +Y, the palm faces +Z): k = the knuckles, R = its half width. */
function handOf(rig, bone) {
  const all = rig.hands || (rig.hands = {}), bi = rig.boneIdx[bone]; if (bone in all || bi === undefined) return all[bone];
  const inv = rig.bind[bi].clone().invert(), v = new THREE.Vector3(), P = [];
  for (const m of rig.parts) if (!/^(Weapon|Sword|Shield|Bow)/.test(m.name)) { const { position: p, skinIndex: I, skinWeight: W } = m.geometry.attributes; for (let i = 0; i < p.count; i++) for (let j = 0; j < 4; j++) if (I.getComponent(i, j) === bi && W.getComponent(i, j) > .8) P.push(v.fromBufferAttribute(p, i).applyMatrix4(m.bindMatrix).applyMatrix4(inv).toArray()); }
  const L = Math.max(0, ...P.map(p => p[1])), F = P.filter(p => p[1] > L * .7).map(p => p[2]).sort((a, b) => a - b);
  return all[bone] = F.length ? { bi, inv, z: F[F.length >> 1], k: L * .46, L: L * .54 } : null;
}
/** How far a man's fingers are bent, [right hand, left hand], in radians from the knuckles to their tips: a closed fist round a haft, fingers hooked on a string, a hand under a crossbow, a loose hand. */
function grasp(def) {
  const has = r => (def.gear || []).some(n => r.test(n));
  return def.ranged === 'bow' ? [2.5, 3.7] : def.ranged === 'xbow' ? [3.7, 2.1] : def.tools || has(/sword|spear|gladius|halberd|axe|mace|hammer|blade/) ? [3.7, 3.7] : has(/staff|pole/) ? [1.5, 3.7] : def.model === 'demon' ? null : [1.4, 1.4];
}
/** Winds the fingers of a hand round what it holds. */
function fist(g, h) {
  const { position: p, normal: N, skinIndex: I, skinWeight: W } = g.attributes, v = new THREE.Vector3(), back = h.inv.clone().invert(), ax = new THREE.Vector3().setFromMatrixColumn(back, 0).normalize();
  for (let i = 0; i < p.count; i++) {
    let w = 0; for (let j = 0; j < 4; j++) if (I.getComponent(i, j) === h.bi) w += W.getComponent(i, j); v.fromBufferAttribute(p, i).applyMatrix4(h.inv); if (w < .8 || v.y <= h.k) continue;
    const a = (v.y - h.k) / h.R, r = h.R - Math.min(v.z - h.z, h.R * .5); v.set(v.x, h.k + r * Math.sin(a), h.z + h.R - r * Math.cos(a)).applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z);
    if (N) { v.fromBufferAttribute(N, i).applyAxisAngle(ax, a); N.setXYZ(i, v.x, v.y, v.z); }
  }
}
/** Leaves out the triangles whose three corners are all `gone` (1), or one of them for certain (3). */
function without(g, gone) {
  const n = g.attributes.position.count, off = [...Array(n).keys()].map(gone), a = g.index ? [...g.index.array] : [...Array(n).keys()], out = [];
  for (let i = 0; i < a.length; i += 3) if (+off[a[i]] + +off[a[i + 1]] + +off[a[i + 2]] < 3) out.push(a[i], a[i + 1], a[i + 2]);
  if (out.length < a.length) g.setIndex(out);
}
/** What a helm, a hood or a cloak hides or would let through. Under a closed helm there is no face (hair would come through the steel); under a hood no scalp, no horn and no tip of a shoulder plate; nothing sticks out behind the cloak. */
function undress(g, rig, def) {
  const { skinIndex: I, skinWeight: W, position: P } = g.attributes, by = (i, b) => { let w = 0; for (let j = 0; j < 4; j++) if (I.getComponent(i, j) === b) w += W.getComponent(i, j); return w > .6; }, head = rig.boneIdx.mixamorigHead;
  if (def.helm) without(g, i => by(i, head)); if (!def.hood) return;
  const H = metres(rig, 'mixamorigHead'), C = metres(rig, 'mixamorigSpine2'), v = new THREE.Vector3(), horn = rig.boneIdx.L_horn;
  without(g, i => { v.fromBufferAttribute(P, i).applyMatrix4(H); return by(i, horn) || (by(i, head) ? v.y > .165 : Math.abs(v.x) < .21 && v.y > -.06 && v.z < .2 && (v.y > .1 ? 3 : 1)) || behindCape(v.fromBufferAttribute(P, i).applyMatrix4(C)) * 3; });
}
/** Weapons and tools are drawn broader than life above the hand, and a little longer, or nobody would see them from the air. */
const LONGER = 1.1, heavy = geo => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > .13) p.setXYZ(i, p.getX(i) * 1.4, y * LONGER, p.getZ(i) * 1.4); } };
/** Where along each weapon the light of a swing starts and ends (metres from the hand). */
export const BLADE = { greatsword: [.45, 1.42], kingsword: [.45, 1.43], longsword: [.35, .99], gladius: [.28, .75], spear: [1.1, 1.56], halberd: [1.15, 1.9], bigaxe: [.6, 1.1], axe: [.45, .85], hammer: [.2, .45], darksword: [.45, 1.43], sunmace: [.5, .92], warhammer: [.85, 1.3], emberblade: [.25, .9], runeaxe: [.72, 1.22] }; for (const k in BLADE) BLADE[k] = BLADE[k].map(v => v * LONGER);
export const weaponOf = def => [...(def.gear || []), ...(def.tools || [])].find(g => BLADE[g]) || (def.model === 'brute' && !def.hide ? 'axe' : null);
/** From the rest pose of a figure to the space of one of its bones, in metres. */
const metres = (rig, bone) => { const b = rig.bind[rig.boneIdx[bone]], s = new THREE.Vector3().setFromMatrixScale(b).x; return new THREE.Matrix4().makeScale(s, s, s).multiply(b.clone().invert()); };
const horses = new Map(), GLOW = { Glow: 0x3fd8ff };
/** light = the light model; bare = without the cloak (live.js hangs a real one on him). */
export function unitGeo(rig, def, teamColor = 0x888888, light = false, bare = false) {
  teamColor = def.dye ?? teamColor;
  if (def.tack) { const k = [def.tack, def.coat, teamColor, light].join(); let g = horses.get(k); if (!g) horses.set(k, g = mergeGeometries(horseGeo(rig, def, teamColor, light, withAttrs), false)); return g.clone(); } // (sewing one takes a while: once for the button's picture and the horse itself)
  const list = [], is = (m, names) => names.some(n => m.name.startsWith(n)), grip = {};
  const close = rig.mixamo && grasp(def); if (close) ['mixamorigRightHand', 'mixamorigLeftHand'].forEach((b, i) => { const h = handOf(rig, b); if (h) grip[b] = { ...h, R: h.L / close[i] }; });
  for (const m of light ? rig.lod : rig.parts) {
    if ((def.parts && !is(m, def.parts)) || (def.hide && is(m, def.hide))) continue;
    const g = m.geometry.clone(); g.applyMatrix4(m.bindMatrix); if (def.helm || def.hood) undress(g, rig, def); for (const b in grip) fist(g, grip[b]);
    if (m.name === 'Glow') g.userData.glow = 1; // (lamps and coils: they shine by themselves)
    list.push(withAttrs(g, g.attributes.skinIndex, g.attributes.skinWeight, rig.map && !g.userData.glow ? null : GLOW[m.name] || m.material.color.clone()));
    if (rig.mixamo && m.name.startsWith('Shield')) { const c = list[list.length - 1].attributes.color, t = lit(teamColor).lerp(new THREE.Color(teamColor), .55); for (let i = 0; i < c.count; i++) c.setXYZ(i, t.r, t.g, t.b); } // (a painted shield: whose man he is, from far away)
  }
  const add = (name, tool) => {
    for (const [bone, geo, color, mat] of GEAR[name]()) {
      const slot = rig.mixamo && MX_SLOT[bone], bi = rig.boneIdx[slot ? slot[0] : bone]; if (bi === undefined) continue; geo.applyMatrix4(mat); if (bone === 'handslotr') heavy(geo);
      if (slot) { const s = new THREE.Vector3().setFromMatrixScale(rig.bind[bi]).x; const h = grip[slot[0]]; geo.applyMatrix4(h ? slot[1].clone().setPosition(bone === 'gripr' ? .058 : 0, h.k * s, (h.z + h.R) * s) : slot[1]).applyMatrix4(new THREE.Matrix4().makeScale(1 / s, 1 / s, 1 / s)); }
      list.push(withAttrs(geo.applyMatrix4(rig.bind[bi]), bi, 1, color === 'team' ? teamColor : color === 'team-' ? new THREE.Color(teamColor).multiplyScalar(.62) : color, tool));
    }
  };
  if (def.cape && (!bare || def.cape === 3)) { const b = rig.bind[rig.boneIdx.mixamorigSpine2], s = 1 / new THREE.Vector3().setFromMatrixScale(b).x; list.push(...capeGeo(b.clone().multiply(new THREE.Matrix4().makeScale(s, s, s)), rig.boneIdx, teamColor, def.cape === 2, light, def.cape === 3 ? .6 : def.helm ? 1 : .78)); }
  for (const name of def.gear || []) add(name, 0); (def.tools || []).forEach((name, i) => add(name, i + 1));
  return mergeGeometries(list, false);
}

/** One arm of a figure on its own, for 1st person: the triangles that hang on these bones, as they stand in the file (metres), and what it is painted with. */
export function limb(kind, teamColor, bones) {
  const def = KINDS[kind], rig = ANIM.rigs[def.model]; if (!rig) return null; teamColor = def.dye ?? teamColor; const g = unitGeo(rig, def, teamColor), I = g.attributes.aSkinI, uv = g.attributes.uv, X = g.index, on = new Set(bones.map(b => rig.boneIdx[b])), body = [], glow = [];
  for (let i = 0; i < X.count; i += 3) { const a = X.getX(i); if (on.has(I.getX(a))) (uv.getY(a) < -2 ? glow : body).push(a, X.getX(i + 1), X.getX(i + 2)); }
  g.deleteAttribute('aSkinI'); g.deleteAttribute('aSkinW'); const part = l => { const h = g.clone(); h.setIndex(l); return h; };
  return { body: part(body), glow: part(glow), map: teamMap(rig, teamColor, def.look), nmap: rig.nmap, mr: rig.mr, nscale: rig.nscale };
}

/** A still copy of an animated unit standing idle (for button portraits and the Unity export). */
export function animFigure(kind, teamColor) {
  if (MOUNTS[kind]) { // horse + rider
    const [hk, rk] = MOUNTS[kind], grp = new THREE.Group(), h = animFigure(hk, teamColor), r = animFigure(rk, teamColor), hr = ANIM.rigs.horse, rr = ANIM.rigs[KINDS[rk].model];
    r.position.set(0, hr.seatY - rr.jointY(rr.hips, rr.table[KINDS[rk].clips.idle].start) + .1, .05); grp.add(h, r); grp.name = kind; return grp;
  }
  const def = KINDS[kind], rig = ANIM.rigs[def.model], g = unitGeo(rig, def, teamColor = def.dye ?? teamColor), P = g.attributes.position, Nn = g.attributes.normal, I = g.attributes.aSkinI, Wt = g.attributes.aSkinW;
  const row = (rig.table[def.clips.portrait || def.clips.idle] || Object.values(rig.table)[0]).start, M = new Float64Array(rig.nB * 16), one = new THREE.Matrix4(), W = Wt.array, J = I.array;
  for (let b = 0; b < rig.nB; b++) M.set(rig.mat(row, b, one).elements, b * 16);
  for (let i = 0; i < P.count; i++) { // (thousands of corners: in plain numbers, so the game does not stop for a picture)
    if (W[i * 4 + 1] < -1.5) { P.setXYZ(i, 0, 1, 0); continue; } // villagers: the picture shows the axe
    let a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g1 = 0, h = 0, j = 0, tx = 0, ty = 0, tz = 0;
    for (let k = i * 4; k < i * 4 + 4; k++) { const w = W[k]; if (w > 0) { const o = J[k] * 16; a += M[o] * w; b += M[o + 1] * w; c += M[o + 2] * w; d += M[o + 4] * w; e += M[o + 5] * w; f += M[o + 6] * w; g1 += M[o + 8] * w; h += M[o + 9] * w; j += M[o + 10] * w; tx += M[o + 12] * w; ty += M[o + 13] * w; tz += M[o + 14] * w; } }
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), nx = Nn.getX(i), ny = Nn.getY(i), nz = Nn.getZ(i), X = a * nx + d * ny + g1 * nz, Y = b * nx + e * ny + h * nz, Z = c * nx + f * ny + j * nz, l = Math.hypot(X, Y, Z) || 1;
    P.setXYZ(i, a * x + d * y + g1 * z + tx, b * x + e * y + h * z + ty, c * x + f * y + j * z + tz); Nn.setXYZ(i, X / l, Y / l, Z / l);
  }
  g.deleteAttribute('aSkinI'); g.deleteAttribute('aSkinW'); g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: teamMap(rig, teamColor, def.look), vertexColors: true, roughness: .62, metalness: .08, alphaTest: rig.alphaTest })); mesh.name = kind; return mesh;
}

// ---------- shader: pose each figure from its rows of the bone texture ----------
// aPose = (row, second row, how much of the second, tool in hand). LIVE figures have a one-row texture of their own (live.js).
const HEAD = `attribute vec4 aSkinI; attribute vec4 aSkinW; uniform highp sampler2D uBones; mat4 gSkin;
#ifdef LIVE
uniform float uTool;
#define TOOL uTool
#else
attribute vec4 aPose;
#define TOOL aPose.w
#endif
mat4 boneM(float b, int r) { int x = int(b + .5) * 3; vec4 a = texelFetch(uBones, ivec2(x, r), 0), c = texelFetch(uBones, ivec2(x + 1, r), 0), d = texelFetch(uBones, ivec2(x + 2, r), 0); return mat4(a.x, c.x, d.x, 0., a.y, c.y, d.y, 0., a.z, c.z, d.z, 0., a.w, c.w, d.w, 1.); }
mat4 poseM(int r) { mat4 m = aSkinW.x * boneM(aSkinI.x, r); if (aSkinW.y > 0.) m += aSkinW.y * boneM(aSkinI.y, r); if (aSkinW.z > 0.) m += aSkinW.z * boneM(aSkinI.z, r); if (aSkinW.w > 0.) m += aSkinW.w * boneM(aSkinI.w, r); return m; }
mat4 animM() {
  if (aSkinW.y < 0. && abs(aSkinW.y + TOOL) > .5) return mat4(0.); // a tool that is not in use
#ifdef LIVE
  return poseM(0);
#else
  mat4 m = poseM(int(aPose.x + .5));
#ifndef PLAIN
  if (aPose.z > .004) m = m * (1. - aPose.z) + poseM(int(aPose.y + .5)) * aPose.z;
#endif
  return m;
#endif
}
`;
/** Teach a material to pose the figure. depth = the shadow version (no blending: nobody sees it in a shadow); live = { bones, tool } uniforms of a single figure. */
export function patch(mat, depth, rig, live) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uBones = live ? live.bones : rig.uBones; if (live) sh.uniforms.uTool = live.tool;
    let v = sh.vertexShader;
    if (!depth) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n gSkin = animM(); objectNormal = mat3(gSkin) * objectNormal;');
    v = v.replace('#include <begin_vertex>', (depth ? 'gSkin = animM();\n' : '') + '#include <begin_vertex>\n transformed = (gSkin * vec4(transformed, 1.0)).xyz;');
    if (!depth) { // weapons are polished metal whatever the figure wears (marked in withAttrs)
      v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n vMetal = uv.y < -2. ? 3. : step(uv.y, -.5) - step(uv.x, -.5);').replace('void main() {', 'varying float vMetal;\nvoid main() {');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vMetal;\nvoid main() {').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n if (vMetal > 2.) { totalEmissiveRadiance += diffuseColor.rgb * 1.5; diffuseColor.rgb *= .3; }').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (vMetal < 2.) roughnessFactor = mix(roughnessFactor, vMetal > 0. ? .3 : 1., abs(vMetal)); if (vMetal < 2.) metalnessFactor = mix(metalnessFactor, vMetal > 0. ? .8 : 0., abs(vMetal));');
    }
    sh.vertexShader = (live ? '#define LIVE\n' : depth ? '#define PLAIN\n' : '') + HEAD + v;
  };
  mat.customProgramCacheKey = () => 'bfanim' + (depth ? 'D' : 'C') + (live ? 'L' : '');
  return mat;
}
/** The look of a unit type: the character's own texture in the team colour, with steel, bronze or cloth sheen. */
export function unitMaterial(rig, def, teamColor, live) {
  teamColor = def.dye ?? teamColor; const map = teamMap(rig, teamColor, def.look), look = { gold: [.42, .45], regal: [.38, .55], dread: [.36, .6], arcane: [.55, .22], dawn: [.4, .3], bronze: [.5, .35], steel: [.32, .6], black: [.45, .45], anvil: [.4, .5] }[def.look] || (def.tack ? [.5, 0] : [.62, .08]);
  return patch(ANIM.pbr ? new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: look[0], metalness: look[1], ...(rig.alphaTest ? { alphaTest: rig.alphaTest, side: rig.double ? THREE.DoubleSide : THREE.FrontSide } : {}), ...(rig.nmap ? { normalMap: rig.nmap, normalScale: rig.nscale.clone().multiplyScalar(.9) } : {}), ...(rig.mr ? { roughnessMap: rig.mr, metalnessMap: rig.mr, roughness: 1, metalness: 1 } : {}) }) : new THREE.MeshLambertMaterial({ map, vertexColors: true }), false, rig, live);
}
export const shadowMaterial = (rig, live) => (live ? patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), true, rig, live) : rig.depthMat || (rig.depthMat = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), true, rig)));

// ---------- soldiers behind a tree or a house: a faint shape in the colour of their side (only from above; main.js sets XRAY.on) ----------
export const XRAY = { on: false, gap: 1.3 }; // gap: metres between a man and what hides him (else every tuft of grass would count)
/** Drawn after the land and the houses and before the soldiers, wherever something stands in front. The dead and whatever flies are left out (aPose.w, see AnimBatch.set). */
export const ghostMaterial = (rig, color) => new THREE.ShaderMaterial({ uniforms: { uBones: rig.uBones, uCol: { value: new THREE.Color(color).lerp(new THREE.Color(0xffffff), .02) }, uGap: { value: XRAY.gap } }, depthFunc: THREE.GreaterDepth, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false, toneMapped: false,
  vertexShader: '#define PLAIN\nuniform float uGap;\n' + HEAD + 'void main() { if (aPose.w > 32.) { gl_Position = vec4(2., 2., 2., 1.); return; } vec4 p = modelViewMatrix * instanceMatrix * vec4((animM() * vec4(position, 1.)).xyz, 1.); p.xyz *= 1. - uGap / max(uGap * 2., length(p.xyz)); gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform vec3 uCol; void main() { gl_FragColor = vec4(uCol, .55);\n#include <colorspace_fragment>\n}' });

// ---------- what the camera sees (main.js sets it once a frame) ----------
export const VIEW = { on: false, near2: 1e9, mix2: 1e9, cam: new THREE.Vector3(), fr: new THREE.Frustum(),
  sees(x, y, z, r) { for (const p of this.fr.planes) { const n = p.normal; if (n.x * x + n.y * y + n.z * z + p.constant < -r) return false; } return true; } };
const _pv = new THREE.Matrix4();
/** px = how tall (in screen pixels) a soldier must be to get the detailed model; mix = how near (metres) moves are blended smoothly; h = picture height in pixels. */
export function setView(camera, h, px, mix) {
  camera.updateMatrixWorld(); VIEW.fr.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); VIEW.cam.setFromMatrixPosition(camera.matrixWorld);
  VIEW.on = true; VIEW.near2 = (h / (2 * Math.tan(camera.fov * Math.PI / 360)) * 1.8 / px) ** 2; VIEW.mix2 = mix * mix;
}

const WIND = .3; // a blow starts this long before it lands
export const LOADED = .84; // a crossbowman has his weapon up again when this much of the wait for the next shot is over
const TOOL = { chop: 1, mine: 2, build: 3, farm: 4, hunt: 1 }, LOAD = { w: 5, g: 6, s: 6, f: 7 }; // villagers: which of KINDS.peasant.tools is in use, by job and by what is being carried home
const FADE = { blow: .1, hurt: .07, dead: .16, rest: .28, move: .17 }; // seconds to blend into each kind of move
let _c = null, _t = 0, _f = .1, _b = null; // pick()'s answer: the clip, the moment in it, how long to blend into it, the blow it is (or null)

/** All units of one kind on one side: one instanced, animated mesh (two with the light model). Same interface as the built-in FigureBatch in models.js. */
export class AnimBatch {
  constructor(scene, team, kind, cap, shadows, teamColor) {
    const def = this.def = KINDS[kind], rig = this.rig = ANIM.rigs[def.model]; this.kind = kind; this.color = def.dye ?? teamColor; this.cap = cap; this.used = 0; this.free = []; this.metal = []; this.parts = []; this.anim = true;
    this.size = def.size || 1; this.R = Math.max(1.6, (MODELS[def.model].height || 0) * 1.5); const mat = unitMaterial(rig, def, teamColor);
    const layer = (geo, sh) => {
      const m = new THREE.InstancedMesh(geo, mat, cap); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = sh; m.receiveShadow = false; m.renderOrder = 2; if (sh) m.customDepthMaterial = shadowMaterial(rig);
      this.room(m, cap); scene.add(m); return m;
    };
    this.near = layer(unitGeo(rig, def, teamColor), shadows && !rig.lod); this.far = rig.lod ? layer(unitGeo(rig, def, teamColor, true), shadows) : null; this.meshes = this.far ? [this.near, this.far] : [this.near]; // (renderOrder: the land and the houses first, then the shapes behind them, then the men)
    const G = this.ghost = new THREE.InstancedMesh((this.far || this.near).geometry, ghostMaterial(rig, (SIDE[team] || SIDE[1]).ring), 0); G.count = 0; G.visible = false; G.frustumCulled = false; G.renderOrder = 1; G.layers.set(1); scene.add(G); this.ghosts = [G]; // (layer 1: not in the mirror of the water)
    if (this.far && shadows) { const f = this.far; f.onBeforeShadow = () => { f.count = f.all; }; f.onAfterShadow = () => { f.count = f.some; }; } // near units are at the end of the light mesh's list: they only cast their shadow there
    // the clips by use
    const T = rig.table, c = n => T[def.clips[n]] || null, idle = c('idle') || Object.values(T)[0], blow = ([n, at, end, rate = 1]) => T[n] && { c: T[n], at, end: Math.min(end, T[n].dur), rate, from: Math.max(0, at - WIND * rate) }, list = l => (l || []).map(blow).filter(Boolean);
    this.C = { idle, guard: c('guard') || idle, walk: c('walk') || idle, jog: c('jog'), run: c('run') || c('jog') || c('walk') || idle, carry: c('carry'), block: c('block'), aim: c('aim'), shoot: c('shoot'), load: c('load'), berries: c('berries'), butcher: c('butcher') };
    this.H = list(def.hits); this.S = {}; for (const k in def.spec || {}) { const b = blow(def.spec[k]); if (b) this.S[k] = b; }
    this.hurts = (def.hurts || []).filter(h => T[h[0]]).map(([n, from, to]) => ({ c: T[n], from, to })); this.W = {}; for (const k in def.work || {}) { const [n, at, from, to] = def.work[k]; if (T[n]) this.W[k] = { c: T[n], at, from, to: Math.min(to, T[n].dur) }; }
    const D = deathsOf(def).filter(d => T[d[0]]).map(([n, from, rate, side]) => ({ c: T[n], from, rate, side })); this.D = {}; for (const s of ['f', 'b', 'l', 'r', '']) { const l = D.filter(d => d.side === s); this.D[s] = l.length ? l : D; }
    // which gait for which speed: the one whose own pace is nearest (animals: walk below runAt, run above)
    const P = def.pace; this.G = [this.C.walk, this.C.jog, this.C.run].filter((g, i, l) => g && l.indexOf(g) === i).map(g => ({ c: g, v: g.pace || (P ? (g === this.C.walk ? P.walk : P.run) : 2.4) }));
    this.runAt = P?.runAt || 0;
    const n = cap; this.S1 = { M: new Float32Array(n * 16), P: new Float32Array(n * 4), vis: new Uint8Array(n), cur: new Int32Array(n).fill(-1), t: new Float32Array(n), lt: new Float32Array(n), row: new Float32Array(n), fr: new Float32Array(n), ft: new Float32Array(n), fd: new Float32Array(n), ci: new Uint16Array(n), ph: new Uint8Array(n), sw: new Uint8Array(n), lsw: new Float32Array(n), lh: new Float32Array(n) }; Object.assign(this, this.S1);
  }
  /** Buffers for n instances of a mesh. */
  room(m, n) { m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16).setUsage(THREE.DynamicDrawUsage); m.pose = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('aPose', m.pose); }
  /** More units than expected: twice the room. */
  grow() { const n = this.cap * 2; for (const m of this.meshes) { m.dispose(); this.room(m, n); } for (const k in this.S1) { const a = this[k], b = new a.constructor(a.length * 2); b.set(a); this[k] = b; } this.cap = n; }
  setTint() { /* gear colours are part of the model */ }
  alloc() { const i = this.free.length ? this.free.pop() : this.used++; if (i >= this.cap) this.grow(); this.vis[i] = 0; this.cur[i] = -1; this.ci[i] = (i * 7) % 11; this.ph[i] = 0; this.lsw[i] = this.lh[i] = 99; return i; }
  release(i) { this.vis[i] = 0; this.free.push(i); }
  /** The next blow: heroes go through their combo (a pause starts it over), soldiers take one at random, never the same twice in a row. */
  next(i, o) { const n = this.H.length; if (n < 2) return; if (this.def.inTurn) this.ci[i] = o.swT > 2.2 ? 0 : (this.ci[i] + 1) % n; else this.ci[i] = (this.ci[i] + 1 + (Math.random() * (n - 1) | 0)) % n; }
  /** What this unit is doing right now → _c (clip), _t (seconds into it), _f (blend time). Returns true for one-off moves, false for loops. */
  pick(i, o) {
    const C = this.C, swT = o.swT ?? 99, wind = o.wind ?? 99, spd = (o.spd || 0) / (o.scale * this.size), H = this.H; _b = null; // (speed in the figure's own size: a big man covers more ground with every step)
    if (o.dead) { const L = this.D[o.fell || ''], d = L[(i * 5 + this.ci[i]) % L.length]; _f = FADE.dead; if (!d) { _c = C.idle; _t = 0; return true; } _c = d.c; _t = Math.min(d.c.dur, d.from + (o.dT || 0) * d.rate); return true; }
    const s = o.spec && this.S[o.spec]; if (s) { const t = s.at + (o.specT || 0) * s.rate; if (t < s.end) { _c = s.c; _t = Math.max(0, t); _f = FADE.blow; _b = s; return true; } } // a special attack plays its own clip
    if (C.aim && (o.aim || 0) > .35 && spd < .15) { // archers: draw in time with the reload, loose when the game shoots
      const bow = this.def.ranged === 'bow'; _f = FADE.blow; if (C.shoot && swT < .32) { _c = C.shoot; _t = Math.min(_c.dur, (bow ? .08 : .12) + swT * 1.2); } else if (C.load && o.draw < LOADED) { _c = C.load; _t = Math.max(0, (o.draw - .13) / (LOADED - .13)) * _c.dur; } else { _c = C.aim; _t = bow ? Math.min(_c.dur, .15 + (o.draw || 0) * (_c.dur - .2)) : (this.t[i] += o.dt || 0) % _c.dur; } return true;
    }
    if (H.length && !o.work) { // blows: the weapon goes up just before the game says the blow lands, and follows through after it
      if (wind < WIND && !o.block) { if (this.ph[i] !== 1) { this.next(i, o); this.ph[i] = 1; } const h = H[this.ci[i] % H.length]; this.lsw[i] = swT; _c = h.c; _t = Math.max(h.from, h.at - wind * h.rate); _f = FADE.blow; _b = h; return true; }
      if (swT + .001 < this.lsw[i]) { if (this.ph[i] !== 1) this.next(i, o); this.ph[i] = 2; } this.lsw[i] = swT;
      if (this.ph[i]) { const h = H[this.ci[i] % H.length], t = h.at + swT * h.rate; if (t < h.end) { _c = h.c; _t = t; _f = FADE.blow; _b = h; return true; } this.ph[i] = 0; }
    }
    if (o.block && C.block) return this.loop(i, C.block, 1, o, FADE.blow);
    if (o.hurt < 1 && spd < .15 && this.hurts.length) { // a flinch
      if (o.hurt < this.lh[i]) this.lt[i] = -9; const L = this.hurts, h = L[(o.hurtN || 0) % L.length], t = h.from + o.hurt * 1.15; this.lh[i] = o.hurt; if (t < h.to) { _c = h.c; _t = t; _f = FADE.hurt; return true; }
    } else this.lh[i] = 99;
    if (spd <= .15 && o.work) { // villagers at work
      const w = this.W[o.job]; if (w) { const span = w.to - w.from; let t = w.at + Math.min(1, swT / (o.beat || 1)) * span; if (t > w.to) t -= span; _c = w.c; _t = t; _f = .12; return true; }
      if (C[o.job]) return this.loop(i, C[o.job], 1, o, FADE.rest);
    }
    if (spd <= .15) return this.loop(i, o.fight ? C.guard : C.idle, 1, o, FADE.rest);
    let g = this.G[0]; if (this.runAt) { if (spd > this.runAt) g = this.G[this.G.length - 1]; } else { let b = 9; for (const x of this.G) { const e = Math.abs(Math.log(spd / x.v)); if (e < b) { b = e; g = x; } } }
    if (o.load && C.carry) return this.loop(i, C.carry, spd / (C.carry.pace || 3), o, FADE.move);
    return this.loop(i, g.c, Math.max(this.def.minRate || 0, spd / g.v), o, FADE.move);
  }
  loop(i, c, rate, o, fade) {
    const was = this.cur[i]; if (was !== c.start) { const p = this.was?.[i]; this.t[i] = p && p.pace && c.pace ? ((this.t[i] / p.dur - p.phase + c.phase) % 1 + 1) % 1 * c.dur : ((i * .37) % 1) * c.dur; } // from walk to run in step; else out of step with the neighbours
    (this.was || (this.was = []))[i] = c; this.t[i] = (this.t[i] + (o.dt || 0) * rate) % c.dur; _c = c; _t = this.t[i]; _f = fade; return false;
  }
  /** pose: { x, y, z, yaw, scale, hidden, dt, spd (ground speed), swT (time since the last blow or shot), wind (time to the next one), spec + specT (special move, time since it landed),
   *  dead, dT, fell (side the last blow came from), hurt (time since a flinch), hurtN, block, fight (enemy close), job (what a villager is on), work (at it right now), beat (time from stroke to stroke), load (what he carries home), aim, draw } */
  set(i, o) {
    const s = o.scale * this.size, near = !VIEW.on || !this.far;
    if (o.hidden || (VIEW.on && !VIEW.sees(o.x, o.y + s, o.z, this.R * s + 2.5))) { this.vis[i] = 0; this.cur[i] = -1; this.ft[i] = 0; return; } // (2.5 m: its shadow may still be in the picture)
    const d2 = VIEW.on ? (o.x - VIEW.cam.x) ** 2 + (o.y - VIEW.cam.y) ** 2 + (o.z - VIEW.cam.z) ** 2 : 0, blend = d2 < VIEW.mix2, dt = o.dt || 0;
    this.vis[i] = near || d2 < VIEW.near2 * s * s ? 2 : 1;
    const was = this.cur[i], held = this.pick(i, o), P = this.P, p = i * 4, f = Math.min(_c.n - 1, _t * FPS), jump = held && was === _c.start && (_t < this.lt[i] - .05 || _t > this.lt[i] + .35);
    if (blend && was >= 0 && (was !== _c.start || jump)) { this.fr[i] = this.row[i]; this.ft[i] = this.fd[i] = _f; } else if (!blend) this.ft[i] = 0;
    this.cur[i] = _c.start; this.lt[i] = _t; if (_b && SWINGS.now) this.arc(i, o, _b, s, d2); else this.sw[i] = 0;
    if (this.ft[i] > 0) { const w = smooth(this.ft[i] / this.fd[i]); this.ft[i] -= dt; P[p] = _c.start + Math.round(f); P[p + 1] = this.fr[i]; P[p + 2] = w; this.row[i] = w > .5 ? this.fr[i] : P[p]; }
    else if (blend) { const a = f | 0; P[p] = _c.start + a; P[p + 1] = _c.start + Math.min(a + 1, _c.n - 1); P[p + 2] = f - a; this.row[i] = P[p]; }
    else { P[p] = this.row[i] = _c.start + Math.round(f); P[p + 2] = 0; }
    P[p + 3] = o.dead || o.flies ? 64 : this.def.throws ? +!o.away : this.def.tools ? LOAD[o.load] || (o.fight ? 1 : TOOL[o.job] || 0) : 0;
    const M = this.M, m = i * 16, cy = Math.cos(o.yaw) * s, sy = Math.sin(o.yaw) * s; M[m] = cy; M[m + 1] = 0; M[m + 2] = -sy; M[m + 3] = 0; M[m + 4] = 0; M[m + 5] = s; M[m + 6] = 0; M[m + 7] = 0; M[m + 8] = sy; M[m + 9] = 0; M[m + 10] = cy; M[m + 11] = 0; M[m + 12] = o.x; M[m + 13] = o.y; M[m + 14] = o.z; M[m + 15] = 1;
  }
  /** The light a blade leaves in the air: once for each blow, as the weapon comes round. */
  arc(i, o, b, s, d2) {
    if (b.way === undefined) b.way = this.way(b); const w = b.way; if (!w || _t < w.t0) { this.sw[i] = 0; return; } if (this.sw[i]) return; this.sw[i] = 1; if (_t > w.t1 || d2 > 8100) return;
    SWINGS.now.add(w, o.x, o.y, o.z, o.yaw, s, this.color, (_t - w.t0) / b.rate, (w.t1 - w.t0) / b.rate, w.strong);
  }
  /** Where the edge goes in this blow: pairs of points (inner end, tip) from just before it lands to just after, read from the baked clip. */
  way(b) {
    const { rig, def } = this, w = weaponOf(def), bi = rig.boneIdx.mixamorigRightHand; if (!w || bi === undefined || def.ranged || def.clips.idle?.includes('%staff')) return null;
    const spec = Object.values(this.S).includes(b), big = !!def.inTurn, t0 = Math.max(0, b.at - (spec ? .3 : big ? .2 : .17) * b.rate), t1 = Math.min(b.end, b.at + (spec ? .24 : big ? .16 : .12) * b.rate), P = new Float32Array((STEPS + 1) * 6), m = new THREE.Matrix4(), s = new THREE.Vector3().setFromMatrixScale(rig.bind[bi]).x;
    const L = rig.bind[bi].clone().multiply(new THREE.Matrix4().makeScale(1 / s, 1 / s, 1 / s)).multiply(MX_SLOT.handslotr[1]), [y0, y1] = BLADE[w], thrust = w === 'spear', a = new THREE.Vector3(0, thrust ? y1 : y0 + (y1 - y0) * (big ? .1 : .25), 0).applyMatrix4(L), e = new THREE.Vector3(0, y1 * (big ? 1.08 : 1.03), 0).applyMatrix4(L), v = new THREE.Vector3();
    const top = b.c.n - 1, F = STEPS * 4, fine = [], far = [0], W = new Float32Array(STEPS + 1);
    for (let i = 0; i <= F; i++) { // first in small steps of time, on a smooth curve through the frames …
      const f = Math.min(top - .001, (t0 + (t1 - t0) * i / F) * FPS), r = f | 0, x = f - r, g = [new THREE.Vector3(), new THREE.Vector3()];
      for (const [row, w] of [[r - 1, ((2 - x) * x - 1) * x / 2], [r, ((3 * x - 5) * x * x + 2) / 2], [r + 1, ((4 - 3 * x) * x + 1) * x / 2], [r + 2, (x - 1) * x * x / 2]]) { rig.mat(b.c.start + clamp(row, 0, top), bi, m); [a, e].forEach((p, k) => g[k].addScaledVector(v.copy(p).applyMatrix4(m), w)); }
      fine.push(g); if (i) far.push(far[i - 1] + g[1].distanceTo(fine[i - 1][1]));
    }
    for (let i = 0, k = 0; i <= STEPS; i++) { // … then spaced evenly along the way (a blade is slow, then very fast: even steps of time made corners)
      const want = far[F] * i / STEPS; while (k < F - 1 && far[k + 1] < want) k++; const x = clamp((want - far[k]) / Math.max(1e-6, far[k + 1] - far[k]), 0, 1); W[i] = (k + x) / F; for (const n of [0, 1]) v.copy(fine[k][n]).lerp(fine[k + 1][n], x).toArray(P, i * 6 + n * 3);
    }
    if (thrust) for (let i = 0; i <= STEPS; i++) { P[i * 6] -= .1; P[i * 6 + 3] = P[i * 6] + .16; P[i * 6 + 1] = P[i * 6 + 4]; P[i * 6 + 2] = P[i * 6 + 5]; } // (a thrust goes along the spear: a narrow streak instead of a fan)
    return { P, W, t0, t1, strong: spec ? 1.15 : big ? 1 : .7 };
  }
  /** Pack the units the camera sees into the meshes. */
  flush() {
    const { vis, near, far, used, M, P } = this, put = (mesh, k, i) => { const A = mesh.instanceMatrix.array, B = mesh.pose.array; for (let j = 0; j < 16; j++) A[k * 16 + j] = M[i * 16 + j]; for (let j = 0; j < 4; j++) B[k * 4 + j] = P[i * 4 + j]; };
    const send = (mesh, n) => { mesh.visible = n > 0; for (const [a, k] of [[mesh.instanceMatrix, 16], [mesh.pose, 4]]) { a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * k); a.needsUpdate = true; } } };
    let a = 0, b = 0; if (far) for (let i = 0; i < used; i++) if (vis[i] === 1) put(far, b++, i); const some = b;
    for (let i = 0; i < used; i++) if (vis[i] === 2) { put(near, a++, i); if (far && (far.castShadow || XRAY.on)) put(far, b++, i); }
    near.count = a; send(near, a); if (far) { far.count = far.some = some; far.all = b; send(far, b); }
    const g = this.ghost, n = far ? b : a; g.visible = XRAY.on && n > 0; if (g.visible) { g.count = n; g.instanceMatrix = (far || near).instanceMatrix; }
  }
  /** Dev tools (tools/animsheet.html): show slot i in an exact baked row. */
  raw(i, mtx, row, tool = 0) { this.vis[i] = 2; this.M.set(mtx.elements, i * 16); this.P.set([row, row, 0, tool], i * 4); }
}

/** A rider on a horse: two animated meshes moved together. The rider sits at the saddle and rises and falls with the horse's back. */
export class MountBatch {
  constructor(scene, team, kind, cap, shadows, teamColor) {
    const [hk, rk] = MOUNTS[kind]; this.h = new AnimBatch(scene, team, hk, cap, shadows, teamColor); this.r = new AnimBatch(scene, team, rk, cap, shadows, teamColor);
    this.meshes = [...this.h.meshes, ...this.r.meshes]; this.ghosts = [this.h.ghost, this.r.ghost]; this.metal = []; this.parts = []; this.anim = true;
    const hr = ANIM.rigs.horse, rr = ANIM.rigs[KINDS[rk].model];
    this.hr = hr; this.back0 = hr.jointY('Torso2', hr.table.Idle.start);
    this.seat = hr.seatY - rr.jointY(rr.hips, rr.table[KINDS[rk].clips.idle].start) + .1; // lift the rider so the hips rest on the saddle
  }
  get used() { return this.h.used; } get free() { return this.h.free; } get cap() { return this.h.cap; }
  setTint() {}
  alloc() { this.r.alloc(); return this.h.alloc(); }
  release(i) { this.h.release(i); this.r.release(i); }
  /** How high the horse's back carries the rider right now (above the ground, before scaling). */
  saddle(i) { const P = this.h.P, k = i * 4, a = this.hr.jointY('Torso2', P[k]); return this.seat - this.back0 + (P[k + 2] > .004 ? a + (this.hr.jointY('Torso2', P[k + 1]) - a) * P[k + 2] : a); }
  set(i, o) {
    this.h.set(i, o); const r = Object.assign(this.o || (this.o = {}), o), s = o.scale; if (o.hidden || !this.h.vis[i]) { r.hidden = true; this.r.set(i, r); return; }
    if (o.dead) { r.x = o.x + Math.cos(o.yaw) * .9 * s; r.z = o.z - Math.sin(o.yaw) * .9 * s; } // thrown clear as the horse falls
    else { r.y = o.y + this.saddle(i) * s; r.x = o.x + Math.sin(o.yaw) * .05 * s; r.z = o.z + Math.cos(o.yaw) * .05 * s; r.spd = 0; r.hidden = !!o.rider; }
    this.r.set(i, r);
  }
  flush() { this.h.flush(); this.r.flush(); }
}
/** A machine (catapult, bombard, wagon, car) and its crew: the men push it along, stand clear when it stops, reload it after each shot, and fall with it. */
export class CrewBatch {
  constructor(inner, scene, team, kind, cap, shadows, teamColor) {
    this.m = inner; this.crew = CREWS[kind].map(c => ({ ...c, b: new AnimBatch(scene, team, c.k, cap, shadows, teamColor), at: new Float32Array(inner.cap * 2).fill(NaN) }));
    this.meshes = [...inner.meshes, ...this.crew.flatMap(c => c.b.meshes)]; this.ghosts = this.crew.map(c => c.b.ghost); this.parts = inner.parts || []; this.metal = inner.metal || []; this.anim = true;
  }
  get used() { return this.m.used; } get free() { return this.m.free; } get cap() { return this.m.cap; }
  setTint(hex) { this.m.setTint(hex); }
  alloc() { const i = this.m.alloc(); for (const c of this.crew) { c.b.alloc(); if (i * 2 >= c.at.length) { const a = new Float32Array(this.m.cap * 2).fill(NaN); a.set(c.at); c.at = a; } c.at[i * 2] = NaN; } return i; }
  release(i) { this.m.release(i); for (const c of this.crew) c.b.release(i); }
  set(i, o) {
    this.m.set(i, o); const r = this.o || (this.o = {}), s = o.scale, cy = Math.cos(o.yaw), sy = Math.sin(o.yaw), dt = o.dt || 0, rolling = (o.spd || 0) > .15;
    for (const c of this.crew) {
      Object.assign(r, o, { tilt: 0, roll: 0, swT: 99, wind: 99, aim: 0, draw: 0, hurt: 99, block: false, spec: null, job: null, work: false, load: null, fight: false }); const p = c.on || rolling ? c.roll : c.rest, k = i * 2, at = c.at;
      if (Number.isNaN(at[k]) || c.on || !dt) { at[k] = p[0]; at[k + 1] = p[2]; } // (else they walk to their place)
      else if (!o.dead) { const dx = p[0] - at[k], dz = p[2] - at[k + 1], d = Math.hypot(dx, dz), step = Math.min(d, dt * (1.6 + (rolling ? o.spd * .6 : 0))); if (d > 1e-3) { at[k] += dx / d * step; at[k + 1] += dz / d * step; } if (d > .12) { r.spd = Math.max(o.spd || 0, 1.5); if (!rolling) r.yaw = o.yaw + Math.atan2(dx, dz); } else if (!rolling) { r.yaw = o.yaw + c.face; if (o.aim > .4 && o.swT < 3.4 && o.swT > .5) { r.job = 'berries'; r.work = true; r.yaw = o.yaw - Math.sign(p[0]) * 1.35; } } }
      const lx = at[k] * s, lz = at[k + 1] * s; r.x = o.x + cy * lx + sy * lz; r.z = o.z - sy * lx + cy * lz; r.y = c.on && c.roll[1] ? o.y + c.roll[1] * s : ANIM.ground ? ANIM.ground(r.x, r.z) : o.y;
      if (c.on && c.roll[1]) r.spd = 0; if (o.dead) { r.y -= Math.max(0, (o.dT || 0) - 37) * .6; r.dT = Math.max(0, (o.dT || 0) - .15); if (c.on && c.roll[1]) r.y = Math.max(ANIM.ground ? ANIM.ground(r.x, r.z) : 0, r.y - (o.dT || 0) * 3); }
      c.b.set(i, r);
    }
  }
  flush() { this.m.flush(); for (const c of this.crew) c.b.flush(); }
}
