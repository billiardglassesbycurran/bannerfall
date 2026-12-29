// The info card: hold a finger on any button, or rest the mouse on it, and it says what the thing does, what it costs and
// what it is good against. It never gets in the way: a normal tap works as always, taps go through the card, and the next touch closes it.
import { UD, BD, TECH, MAX_POP } from './data.js';
import { counterMul } from './game.js';
import { costHtml, missing } from './hud.js';

const $ = id => document.getElementById(id);
const SEL = '#card .btn, #selq .qi, #selpic, #seltxt, #bClose, #quick .btn, #groups .btn, #top .btn, #top .res, #minib .cbtn';

// ---- good and bad match-ups, worked out from the game's own damage rules so the card is never out of date ----
const FOES = [['cavalry', ['knight', 'lightcav']], ['archers', ['archer', 'crossbow']], ['spearmen', ['spear', 'halberd']], ['swordsmen', ['sword', 'guard']], ['ships', ['warship', 'transport']]];
/** The Skyborn's troops: measured (tools/balance.py), as their weapons follow no such simple rules. */
const VS = { trooper: { good: ['spearmen', 'archers'], bad: ['cavalry'] }, scorcher: { good: ['crowds on foot', 'light cavalry', 'wooden buildings'], bad: ['archers', 'knights'] }, ironclad: { good: ['spearmen', 'archers'], bad: ['cavalry'] }, skimmer: { good: ['archers', 'peasants'], bad: ['swordsmen', 'towers'] }, hovertank: { good: ['buildings', 'packed troops'], bad: ['cavalry'] }, gunship: { good: ['swordsmen', 'cavalry', 'buildings'], bad: ['archers', 'towers'] } };
const mul = (a, t) => counterMul(a, t) * (a.vsHorse && t.horse ? 3 : 1);
export function versus(type) {
  const d = UD[type], good = [], bad = []; if (!d || d.hero || (d.god && !d.sky) || d.cls === 'civ') return { good, bad };
  if (VS[type]) return VS[type];
  if (d.dmg > 0) for (const [n, l] of FOES) if (l.every(t => mul(d, UD[t]) >= 1.25)) good.push(n);
  for (const [n, l] of FOES) if (n !== 'ships' && l.every(t => mul(UD[t], d) >= 1.25)) bad.push(n);
  if (d.ship) bad.push(...['fireship', 'galleon'].filter(t => t !== type).map(t => UD[t].plural));
  if (d.vsBld > 1) good.push('buildings'); else if (d.ranged && !d.ship) bad.push('buildings');
  if (d.cls === 'siege') { good.push('packed troops'); bad.push('anyone who gets close'); }
  return { good: good.filter(n => !bad.includes(n)), bad }; // (arrows do hurt riders, but a charge hurts archers far more)
}

// ---- what the plain buttons do ----
const STANCE = 'What they do when an enemy comes near. Aggressive: chase them. Defensive: chase a little, then come back. Hold: stand their ground. Tap to change.';
const BELL = 'Raiders! Peasants nearby hide in the Town Hall until you tap this again.';
const DO = {
  Food: 'The nearest food: a free farm first, then berry bushes.', Wood: 'Chop the nearest trees.', Gold: 'Dig at the nearest gold mine.', Stone: 'Break stone at the nearest quarry.',
  Economy: 'Houses, farms, drop-offs, the Market and the Dock.', Military: 'Barracks, stables and everything else for soldiers.', Defences: 'Walls, gates and towers.',
  Repair: 'Then pick a damaged building: these peasants mend it.', Return: 'Bring in what they carry, then go back to work.',
  Attack: 'Then pick a place: they march there and fight everything on the way.', Patrol: 'Then pick a place: they walk back and forth and attack what they meet.', Aggressive: STANCE, Defensive: STANCE, Hold: STANCE,
  Mount: 'On horseback the Commander is faster and reaches further.', Dismount: 'Back on foot.', Follow: 'They stay round your hero, wherever that is.', Stop: 'Stop and wait here.',
  Unload: 'Then pick a shore: the ship sails there and lands the troops.', Land: 'Everyone gets off right here, if there is land beside the ship.', Fish: 'Sail to the nearest shoal of fish.',
  Bell: BELL, 'All Clear': BELL, Rally: 'Then pick a place: new troops gather there, and a flag marks it. You can also drag the flag. Pick a tree or a mine and new peasants start work at once.', Demolish: 'Pull this building down. You get nothing back for it.', 'Sure?': 'Tap again to pull it down.',
  'Robot ×5': 'Five robots in a row, or as many as fit in the queue.', 'Dig ore': 'The nearest vein or rock: robots dig both.', 'Call down': 'Choose a building and a place, and it falls from the sky all by itself.',
  'Peasant ×5': 'Five peasants in a row, or as many as fit in the queue.', Back: 'One step back.',
};
const FIXED = {
  bAll: ['Army', 'Select all your soldiers. To pick one kind only, tap one of them twice (three times: wherever they are).'], bIdle: ['Idle peasants', 'Jump to the next peasant with nothing to do. The number says how many there are.'], bBox: ['Box', 'Then drag a box round the troops you want. Quicker: hold a finger on the map for a moment, then drag.'],
  bRide: ['Play as this one', 'Walk, look round and fight as this unit yourself. The rest of your people carry on.'], bLead: ['Play as your hero', 'Walk, ride and fight as your hero. Soldiers near him fight harder, and you can give orders from there too.'],
  bMap: ['Minimap', 'Show or hide the small map.'], bPause: ['Pause', 'Stop the clock: settings, restart or leave.'], bGod: ['God mode', 'Free resources, fast building, dragons and other creatures.'],
  bRotL: ['Turn the view', 'On a phone two fingers turning on the map do the same.'], bRotR: ['Turn the view', 'On a phone two fingers turning on the map do the same.'], bNorth: ['Reset the view', 'Back to the usual angle and height.'], bClose: ['One step back', 'Leave the build page, or let go of what you have selected.'],
  rf: ['Food', 'From berry bushes, farms, hunting and fishing. Feeds new peasants and soldiers.'], rw: ['Wood', 'From trees. For buildings, ships and bows.'], rg: ['Gold', 'From gold mines, or sell goods at a Market. For the better soldiers and upgrades.'], rs: ['Stone', 'From quarries. For towers, strong walls and the Castle.'],
  rp: ['Population', `How many people you have, and how many you have room for. Build Houses for more room (up to ${MAX_POP}).`],
};
/** The same for the Skyborn, where it differs. */
const SKY = {
  Bell: 'Raiders! Robots nearby hide in the Command Ship until you tap this again.', 'All Clear': 'Raiders! Robots nearby hide in the Command Ship until you tap this again.', Repair: 'Then pick a damaged building: these robots mend it for a little ore.', Return: 'Bring in the ore, then go back to work.', Follow: 'They stay round your Captain.',
  Rally: 'Then pick a place: new troops gather there, and a flag marks it. Pick a vein of ore and new robots start work at once.',
  bIdle: ['Idle robots', 'Jump to the next robot with nothing to do. The number says how many there are.'], rf: ['Energy', 'Comes by itself, every second: a little from the Command Ship, the rest from your Reactors. Call down more of them for more.'], rg: ['Ore', 'Robots dig it from gold veins and grey rocks. For troops, buildings and upgrades.'],
  rp: ['Population', `How many troops and robots you have, and how many your Reactors can feed (up to ${MAX_POP}).`],
};
const hudFolk = a => a.hud.folk();
const secs = s => `${Math.round(s)} s`, num = v => Math.round(v * 10) / 10, cap = s => s[0].toUpperCase() + s.slice(1);

export class Tips {
  constructor(app) {
    this.a = app; this.el = $('tip'); this.cur = null; this.eat = false;
    const at = e => e.target.closest?.(SEL);
    addEventListener('pointerdown', e => {
      this.hide(); this.eat = false; if (e.pointerType === 'mouse') return;
      const el = at(e); if (el) { this.px = e.clientX; this.py = e.clientY; this.wait(el, 420, true); }
    }, true);
    addEventListener('pointermove', e => { if (e.pointerType !== 'mouse' && this.held && Math.hypot(e.clientX - this.px, e.clientY - this.py) > 12) this.stop(); }, true);
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if (e.pointerType !== 'mouse') this.stop(); }, true);
    addEventListener('click', e => { if (this.eat) { this.eat = false; e.stopPropagation(); e.preventDefault(); } }, true); // the finger was asking, not pressing
    const hud = $('hud');
    hud.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || e.buttons) return; const el = at(e); if (el && el !== this.cur) this.wait(el, this.cur ? 60 : 300); });
    hud.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse') return; const el = at(e); if (el && !el.contains(e.relatedTarget)) { this.stop(); this.hide(); } });
  }
  stop() { clearTimeout(this.t); this.held = false; }
  wait(el, ms, held = false) {
    this.stop(); this.held = held;
    this.t = setTimeout(() => { this.held = false; if (!el.isConnected || !el.offsetWidth) return; if (((held && el.hold?.()) || this.show(el)) && held) { this.eat = true; try { navigator.vibrate?.(12); } catch { /* ignore */ } } }, ms);
  }
  hide() { if (!this.cur) return; this.cur = null; clearTimeout(this.t2); this.el.classList.add('hide'); }
  /** Called a few times a second: the thing it is about may have gone. */
  check() { if (this.cur && (!this.cur.isConnected || !this.cur.offsetWidth)) this.hide(); }
  show(el) {
    const html = this.about(el); if (!html) return false;
    const t = this.el, r = el.getBoundingClientRect(), box = el.closest('#card, #selp, #quick, #groups')?.getBoundingClientRect() || r, W = innerWidth, H = innerHeight; t.innerHTML = html; t.classList.remove('hide'); this.cur = el;
    const w = t.offsetWidth, h = t.offsetHeight, side = el.closest('#quick, #minib'); // beside the shortcuts and the map buttons, above the panels, under the top bar
    let x = r.left + r.width / 2 - w / 2, y = r.top < H * .4 ? r.bottom + 8 : box.top - h - 8;
    if (side) { x = r.left > W / 2 ? box.left - w - 8 : r.right + 8; y = r.top + r.height / 2 - h / 2; }
    t.style.left = Math.round(Math.max(8, Math.min(W - w - 8, x))) + 'px'; t.style.top = Math.round(Math.max(4, Math.min(H - h - 4, y))) + 'px';
    clearTimeout(this.t2); this.t2 = setTimeout(() => this.hide(), 12000); return true;
  }
  // ---- what the card says ----
  about(el) {
    const a = this.a, hud = a.hud;
    const i = hud.els.indexOf(el); if (i >= 0) return this.button(hud.buttons[i], el);
    if (el.classList.contains('qi')) { const k = hud.rowIds?.[[...el.parentNode.children].indexOf(el)], key = k?.tech ? 't:' + k.tech : 'u:' + (k?.type || k); return this.thing(key, el, k?.type || k?.tech ? 'Tap to cancel it: everything it cost comes back.' : 'Tap to pick only these.'); }
    if (el.id === 'selpic' || el.id === 'seltxt') { const e = a.sel[0]; return !e || e.kind === 'res' ? '' : this.thing((e.kind === 'unit' ? 'u:' : 'b:') + e.type, null, '', e); }
    if (el.parentNode.id === 'groups') { const n = el.firstChild.textContent, touch = a.isTouch; return this.html({ name: `Group ${n}`, text: el.classList.contains('empty') ? `Select some troops, then tap here to keep them as group ${n}.` : `${touch ? 'Tap' : `Click, or press ${n},`} to call these troops, once more to look at them. ${touch ? 'To change the group, select others and hold this button' : `Ctrl+${n} keeps what you have selected`}.` }); }
    const id = el.querySelector('span[id]')?.id, sky = a.game.civ[0].sky && (SKY[el.id] || SKY[id]), f = sky || FIXED[el.id] || FIXED[id]; return f ? this.html({ name: f[0], text: f[1] }) : '';
  }
  button(b, el) {
    if (!b) return ''; const T = this.a.game.T[0], need = b.dis && b.cost && missing(T, b.cost), no = b.dis ? b.why || (need ? `You need ${need}.` : '') : '';
    if (b.ic) return this.thing(b.ic, el, '', null, no);
    const l = b.label.replace(/<[^>]*>|&[^;]*;/g, '').trim(), m = /^(Buy|Sell) (\w+)/.exec(l);
    const sky = this.a.game.civ[0].sky, text = b.tip || (sky && SKY[l]) || DO[l] || (/^\+\d/.test(l) ? `Send the nearest free ${hudFolk(this.a)} here to gather.` : m ? (m[1] === 'Buy' ? `Buy 100 ${m[2].toLowerCase()} with gold. Each time you buy, the price goes up.` : `Sell 100 ${m[2].toLowerCase()} for gold. Each time you sell, you get a little less.`) : '');
    return text ? this.html({ el, name: l, text, no }) : '';
  }
  /** A unit ('u:sword'), building ('b:house') or upgrade ('t:forging'); e = the one that is selected. */
  thing(key, el, foot = '', e = null, no = '') {
    const g = this.a.game, k = key.slice(2), st = [];
    if (key[0] === 't') { const t = TECH[k]; return t ? this.html({ el, name: t.name, cost: t.cost, time: `${secs(t.time)} to research`, text: t.desc, foot, no }) : ''; }
    if (key[0] === 'u') {
      const d = e?.d || g.stat(0, k); if (!UD[k]) return '';
      st.push(['Health', Math.round(d.hp)]); if (d.dmg > 0) st.push(['Attack', num(d.dmg)]); st.push(['Armour', d.arm]); if (d.ranged) st.push(['Range', num(d.rng)]); if (d.heal) st.push(['Heals', `${d.heal}/s`]); if (d.carry) st.push(['Carries', d.carry]); st.push(['Speed', num(d.spd)]);
      return this.html({ el, name: d.name, cost: e ? null : d.cost, time: !e && d.time ? `${secs(d.time)} to train` : '', text: d.desc, st, vs: versus(k), foot, no });
    }
    const d = BD[k] && g.bd(e?.team || 0, k); if (!d) return ''; const hp = e ? e.maxHp : d.hp * g.bldMul(0, k);
    st.push(['Health', Math.round(hp)]); const s = d.atk && g.bldAtk(e?.team || 0, k); if (s) st.push(['Attack', s.dmg], ['Range', s.rng]); if (d.pop) st.push(['Room for', `+${d.pop}`]); if (d.power) st.push(['Energy', `+${num(d.power * (g.T[e?.team || 0].power || 1))}/s`]); if (d.ore) st.push(['Ore', `+${d.ore}/s`]);
    return this.html({ el, name: e ? g.bldName(e) : d.name, cost: e ? null : d.cost, time: e ? '' : d.sky ? `lands in ${secs(d.time)}` : `${secs(d.time)} to build`, text: d.desc, st, foot, no });
  }
  html({ el, name, cost, time, text, st, vs, foot, no }) {
    if (!this.a.isTouch) [text, foot] = [text, foot].map(s => s && s.replace(/\btap\b/g, 'click').replace(/\bTap\b/g, 'Click')); // (a mouse clicks)
    const pic = el?.querySelector('.bi')?.outerHTML || '', line = [cost && costHtml(cost, this.a.game.T[0]), time].filter(Boolean).join(' &middot; ');
    return `<div class="th">${pic}<div><b>${name}</b>${line ? `<div class="cost">${line}</div>` : ''}</div></div>${text ? `<p>${text}${/[.!?]$/.test(text) ? '' : '.'}</p>` : ''}`
      + (st?.length ? `<div class="st">${st.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</div>` : '')
      + (vs?.good.length ? `<div class="vs good">&#9650; Good against ${vs.good.join(', ')}</div>` : '') + (vs?.bad.length ? `<div class="vs bad">&#9660; Weak against ${vs.bad.join(', ')}</div>` : '')
      + (foot ? `<p class="ft">${foot}</p>` : '') + (no ? `<p class="no">${cap(no)}</p>` : '');
  }
}
