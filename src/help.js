// The help pages: short cards with pictures, only the controls of the device in your hands, and every soldier and building
// with its price and what it is good against (built from the game's own numbers). Also the tabs of the Settings page.
import { AGES, BD, BUILD_DEF, BUILD_ECO, BUILD_MIL, CIVS, CIV_LIST, SKY_BUILD, UD, ageNames } from './data.js';
import { costHtml } from './hud.js';
import { SKYM } from './skylooks.js';
import { COLORS, CIV_COLOR } from './models.js';
import { picture, symbolHtml } from './icons.js';
import { versus } from './tips.js';

const $ = id => document.getElementById(id);
const card = ([sym, title, text]) => `<div class="hc">${symbolHtml(sym)}<div><b>${title}</b><p>${text}</p></div></div>`;
const pages = touch => ({
  basics: [
    ['eye', 'Look around', touch ? 'Drag with one finger, pinch to zoom, turn two fingers to turn the view. N straightens it. Tap the map to jump there.' : 'Move with W A S D, the arrow keys or the edge of the screen. The wheel zooms, Q and E turn, drag with the right button to tilt. Click the map to jump there.'],
    ['box', 'Select', touch ? 'Tap a peasant, a soldier or a building. Tap a soldier twice for all of his kind that you see. For a box hold your finger still for a moment, then drag.' : 'Click a peasant, a soldier or a building. Drag a box for several, Shift adds more, a double click takes all of that kind that you see.'],
    ['flag', 'Give orders', `With people selected, ${touch ? 'tap' : 'right-click'} where they should go, whom they should fight or what they should gather: a tree, a bush, an animal, gold or stone.`],
    ['house', 'Build', touch ? 'Tap a peasant, then Economy, Military or Defences. Drag the green building to its place and press ✓.' : 'Click a peasant, then Economy, Military or Defences, then the place. Shift places several, right-click or Esc stops.'],
    ['people', 'Train', `${touch ? 'Tap' : 'Click'} a building: its buttons train people and research upgrades. The flag shows where new people gather, and you can drag it.`],
    ['wheat', 'Grow', 'Peasants bring in food, wood, gold and stone all by themselves once they have work. Houses make room for more people. The ★ button in the Town Hall leads to the next Age, with better soldiers and buildings.'],
    ['help', 'What does this do?', touch ? 'Hold your finger on any button and a card explains it. A short tap works as always.' : 'Rest the mouse on any button and a card explains it.'],
    ['castle', 'How to win', '<i>Skirmish:</i> destroy the enemy Town Hall. <i>Castle:</i> keep a Castle standing for 5 minutes. <i>Battle:</i> hold the three banners. <i>Survival:</i> live through 10 waves. <i>Skyfall:</i> knights against people from the stars.'],
    ['globe', 'Play with a friend', 'Choose Online. One of you presses Host a game and reads out the five letters, the other types them in and presses Join.'],
    ['crown', 'Peoples', 'The Valeguard, Ironcrest, Sunlantern, Grimfjord and Swiftmane each have their strengths, a weakness and a special soldier of their own.'],
  ],
  fight: [
    ['helmet', 'The right soldiers', `Spearmen stop riders. Riders run down archers. Archers and swordsmen beat spearmen. ${touch ? 'Hold' : 'Point at'} a soldier's button to see his strong and weak sides.`],
    ['people', 'Yours or theirs?', 'Green rings, green bars and green dots on the map are always yours. Red rings with thorns, red bars and red diamonds are always the enemy, whatever people you play.'],
    ['attack', 'Attack or march', `Press Attack, then a place: they fight everything on the way. ${touch ? 'A plain tap' : 'A right-click'} on the ground only marches them there.`],
    ['up', 'Side, back and hill', 'Blows from the side or from behind hurt more, and so do blows from higher ground.'],
    ['heart', 'Courage', 'Troops who see too many friends fall will run. Keep your hero close: soldiers near him fight harder, and those who flee come back.'],
    ['bell', 'Alarm!', `A red message tells you where something happens: ${touch ? 'tap it' : 'click it or press the space bar'} to look there. The Bell in the Town Hall hides your peasants inside.`],
    ['wall', 'Walls', 'Draw a wall in one stroke and add a Gate only your people can pass. No sword reaches past a wall, but archers behind it shoot over it.'],
    ['hammer', 'Take a town', 'Arrows hardly scratch a building, and swords take their time. Catapults from the Siege Workshop, and later the Bombard, bring down walls and castles.'],
    ['people', 'Groups', touch ? 'Three buttons under the map keep groups. Select troops and tap an empty one to store them, tap it later to call them, once more to look at them. Hold it to change the group.' : 'Ctrl and a number keep the selected troops as a group. The number calls them, twice looks at them.'],
  ],
  sky: [
    ['drop', 'The people from the stars', 'In the mode <i>Skyfall</i> one side has come from the sky. Play as the Skyborn, or pick one of the five peoples and stand against them. Destroy the enemy\'s main building to win. The campaign has a story about them, and you can lead them against a friend online.'],
    ['house', 'Buildings fall from the sky', `Choose the Command Ship or a robot, then a building under Call down${touch ? ', drag it to its place and press ✓' : ', then the place'}. It lands all by itself. Somebody of yours must be near, and not too close to the enemy.`],
    ['ore', 'Ore', 'Robots dig it from gold veins and grey stone. Put an Ore Silo beside a vein that lies far away.'],
    ['bolt', 'Energy', 'Comes by itself, every second. Each Reactor makes more of it, and room for 15 more troops.'],
    ['star', 'Grow', 'The ★ button in the Command Ship leads to Foothold (Skimmers, Sentry Guns, the Lab) and then to Full Power (Ironclads, Hover Tanks, Gunships).'],
    ['strike', 'The Captain', `Your hero has a rocket, a field that stops time and a ship in orbit${touch ? '' : ' (R T Y)'}. Press the button with the crown${touch ? '' : ' (H)'} to fight in that armour yourself.`],
    ['swords', 'Against them', 'Riders reach their riflemen fastest. Gunships fly too high for blades: send archers. Catapults break their buildings.'],
  ],
  hero: [
    ['eye', 'Step into the battle', `Press the button with the crown${touch ? '' : ' (H)'} to be your hero, or select anyone and press Play as${touch ? '' : ' (Tab)'}. Your people carry on without you. Command${touch ? '' : ' (Tab)'} takes you back up.`],
    ['play', 'Walk and look', touch ? 'Your left thumb walks, further out it runs. Your right thumb looks around. The view button changes between his eyes and over his shoulder.' : 'W A S D walks, Shift runs, the mouse looks around (click the picture first, Esc lets go). V changes between his eyes and over his shoulder.'],
    ['sword', 'Strike', `${touch ? 'Tap Strike' : 'Click'} for one blow, keep it pressed for one after the other: the last of a row hits hardest. Run at an enemy and strike to leap at him.`],
    ['shield', 'Block and dodge', `Hold Block${touch ? '' : ' (right button or C)'} against blows from the front. Raise it just before a blow lands and the enemy staggers. Dodge${touch ? '' : ' (space bar)'} jumps out of the way.`],
    ['bow', 'Bows, guns and spells', touch ? 'Auto aim: Shoot finds an enemy near you; tap an enemy to pick him. Tap the button beside Shoot for Manual: hold Shoot, slide your thumb to aim, let go. A shot into the head hurts most.' : 'Auto aim: a click finds an enemy near you, or the one you look at. C changes to manual: hold the button, aim, let go. A shot into the head hurts most.'],
    ['spin', 'Special attacks', `Your hero has three${touch ? ', on the round buttons' : ' (R T Y)'}: every people\'s own hero has a set of their own, the Commander whirls, shakes the ground and throws a spear, the Wizard casts fire, frost and lightning. They need a while to come back.`],
    ['horn', 'Lead your troops', `Orders${touch ? '' : ' (O)'}: choose who, then follow, protect, attack, charge or hold. Follow me${touch ? '' : ' (F)'} calls everyone near you.`],
    ['horse', 'Ride, sail, go inside', `The Commander has a horse${touch ? '' : ' (M)'}. Walk up to a ship or a door and a button appears${touch ? '' : ' (G)'}.`],
    ['heart', 'If you fall', 'Your hero comes back to the Town Hall after half a minute. Until then you can play as anyone else.'],
  ],
});
const KEYS = [['W A S D, arrows', 'move the view'], ['Q  E', 'turn the view'], ['Wheel, R  F', 'zoom'], ['Home', 'straighten the view'], ['Z X C V B N M , .', 'the buttons of the panel, in order'], ['Esc', 'one step back'], ['Space', 'look where something last happened'], ['I', 'next idle peasant'], ['Ctrl+A or F2', 'the whole army'],
  ['Ctrl+1 to 9', 'keep a group'], ['1 to 9', 'call a group (twice: look at it)'], ['H', 'play as your hero'], ['Tab', 'play as the one you selected, and back'], ['P', 'pause'], ['Shift', 'add to the selection, place several buildings'], ['Ctrl+click', 'all of that kind that you see']];

export class Help {
  constructor(app) {
    this.a = app; if (app.isTouch) document.querySelector('[data-help=keys]').remove();
    const tabs = (sel, fn) => { const L = [...document.querySelectorAll(sel)]; for (const b of L) b.addEventListener('click', () => { for (const o of L) { o.classList.toggle('on', o === b); o.setAttribute('aria-selected', o === b); } fn(b); }); };
    tabs('[data-help]', b => this.show(b.dataset.help)); tabs('[data-set]', b => { for (const s of document.querySelectorAll('[data-sec]')) s.classList.toggle('hide', s.dataset.sec !== b.dataset.set); $('settings').querySelector('.bbody').scrollTop = 0; });
    for (const id of ['help', 'settings']) $(id).addEventListener('click', e => { if (e.target === $(id)) $(id).classList.add('hide'); }); // a tap beside the page closes it
    // while a page is open the keys belong to it (Esc closes, arrows and space scroll), not to the game behind
    addEventListener('keydown', e => { const el = ['help', 'settings'].map($).find(x => !x.classList.contains('hide')); if (!el) return; e.stopImmediatePropagation(); if (e.code === 'Escape' || e.code === 'KeyP') el.classList.add('hide'); }, true);
  }
  open() { $('help').classList.remove('hide'); document.querySelector('[data-help=basics]').click(); }
  show(k) {
    const P = pages(this.a.isTouch), el = $('helpBody'); el.scrollTop = 0;
    el.innerHTML = P[k] ? P[k].map(card).join('') : k === 'keys' ? `<table class="keys">${KEYS.map(([a, b]) => `<tr><td><kbd>${a}</kbd></td><td>${b}</td></tr>`).join('')}</table>` : k === 'troops' ? this.troops() : this.houses(); if (k === 'sky') el.innerHTML += this.stars();
    // the pictures are drawn one at a time, so the page opens at once
    const g = this.a.game, civ = k === 'sky' ? 'skyborn' : CIV_LIST.includes(g?.civKeys?.[0]) ? g.civKeys[0] : this.a.cfg?.civ || 'franks', L = [...el.querySelectorAll('[data-p]')]; const draw = () => { for (const i of L) if (i.isConnected) picture(i, i.dataset.p, k === 'sky' ? COLORS[CIV_COLOR.skyborn].c : 0, civ, g?.look?.(0)); }; draw();
    if (k === 'sky' && !SKYM.here) this.a.loadSky().then(draw); // (they are only fetched for a game with them, or for this page)
  }
  entry(key, d, from, cost, vs) {
    return `<div class="hc"><img class="bi" alt="" data-p="${key}"><div><b>${d.name}</b><div class="cost">${costHtml(cost)}</div>${from ? `<small>${from}</small>` : ''}<p>${d.desc}${/[.!?]$/.test(d.desc) ? '' : '.'}</p>`
      + (vs?.good.length ? `<div class="vs good">&#9650; ${vs.good.join(', ')}</div>` : '') + (vs?.bad.length ? `<div class="vs bad">&#9660; ${vs.bad.join(', ')}</div>` : '') + '</div></div>';
  }
  troops() {
    const g = this.a.game, from = (k, d) => {
      const c = Object.values(CIVS).find(x => x.unique?.type === k || x.champ === k), b = UD[k].champ ? null : c ? BD[c.unique.at] : Object.values(BD).find(x => x.trains?.includes(k)); // (special soldiers: only one people has them)
      return [b?.name, d.age ? AGES[d.age] : '', c && `${c.name} only`].filter(Boolean).join(' · ');
    };
    return `<p class="lead">&#9650; good against &nbsp; &#9660; weak against</p>` + Object.entries(UD).filter(([k, d]) => !d.god && !d.sky && !d.boss && k !== 'herohorse').map(([k, d]) => this.entry('u:' + k, d, from(k, d), d.cost && (g && !g.civ[0].sky ? g.stat(0, k).cost : d.cost), versus(k))).join('');
  }
  /** The Skyborn's troops and buildings. */
  stars() {
    const AN = ageNames('skyborn'), late = d => (d.age ? AN[d.age] : ''), at = k => Object.values(BD).find(b => b.sky && b.trains?.includes(k))?.name;
    return `<p class="lead">&#9650; good against &nbsp; &#9660; weak against</p><div class="skc">` + ['miner', 'trooper', 'scorcher', 'ironclad', 'skimmer', 'hovertank', 'gunship', 'captain'].map(k => this.entry('u:' + k, UD[k], [k === 'miner' ? BD.lander.name : at(k), late(UD[k])].filter(Boolean).join(' · '), UD[k].cost, versus(k))).join('')
      + ['lander', ...SKY_BUILD].map(k => this.entry('b:' + (k === 'lander' ? 'hall' : k), BD[k], late(BD[k]), BD[k].cost)).join('') + '</div>';
  }
  houses() { return ['hall', ...BUILD_ECO, ...BUILD_MIL, ...BUILD_DEF].map(k => this.entry('b:' + k, BD[k], BD[k].age ? AGES[BD[k].age] : '', BD[k].cost)).join(''); }
}
