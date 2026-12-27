// Guided first game: one lesson at a time. A gold arrow stands over what it is about (guide.js), the button to press glows, and a lesson ends when
// you have done it. There is never any hurry: the enemy stays peaceful, what a lesson costs is given if you ran out, and the raiders wait for you.
import { walkable, resources } from './world.js';
import { dist, angDiff } from './util.js';

const $ = id => document.getElementById(id);
/** The button in the panel with exactly this name on it. */
export const panel = name => [...document.querySelectorAll('#card .btn')].find(b => b.querySelector('.bl')?.textContent.trim() === name);
const mine = (g, f) => g.units.filter(u => u.team === 0 && u.alive && f(u)), own = (g, type) => g.blds.find(b => b.team === 0 && b.alive && b.type === type);
const pea = u => u.type === 'peasant', idle = u => pea(u) && u.task.type === 'idle' && !u.boarded, fights = u => u.d.acq && !u.d.ship;
const picked = (a, f) => a.sel.some(e => e.kind === 'unit' && e.team === 0 && e.alive && f(e));
const Tap = a => (a.isTouch ? 'Tap' : 'Click'), order = a => (a.isTouch ? 'tap' : 'right-click');
const works = (g, rt) => g.units.some(u => u.team === 0 && u.alive && pea(u) && ((u.task.type === 'gather' && u.task.res?.rt === rt) || (u.task.type === 'return' && u.carry?.rt === rt) || (rt === 'f' && u.task.type === 'farm')));
/** A new peasant is on his way. */
const training = g => !!own(g, 'hall')?.queue.some(q => q.type === 'peasant');
/** The nearest tree (w) or berry bush (f) you can see, and tap. */
const nearest = (g, rt) => { const p = mine(g, idle)[0] || mine(g, pea)[0] || own(g, 'hall'); let best = null, bd = 1e9; if (p) for (const r of resources) if (r.alive && r.rt === rt && !r.animal && !r.fish && !r.fowHidden) { const d = dist(r, p); if (d < bd) { bd = d; best = r; } } return best; };
/** Somebody to select first: a peasant with nothing to do, or else any of them. */
const helper = (g, a) => (picked(a, pea) ? null : mine(g, idle)[0] || mine(g, pea)[0]);
/** Putting up a building goes in three taps. Say only the next one, and light its button. */
const place = (a, page, name, price) => a.pending ? (a.pending.ok === false ? `Red means that something is in the way. ${a.isTouch ? 'Drag' : 'Move'} the ${name} to free ground, where it turns green.` : a.isTouch ? `Drag the green ${name} to a free spot, then press ✓.` : `Move the green ${name} to a free spot and click.`) : !picked(a, pea) ? `First select a peasant${mine(a.game, idle).length ? ': the Idle button finds one with nothing to do' : ' (gold arrow)'}.` : panel(name) ? `Now press ${name}. It costs ${price} wood.` : `Now press ${page}.`;
const placeGlow = (a, page, name) => a.pending ? (a.isTouch ? $('pok') : null) : panel(name) || (picked(a, pea) ? panel(page) : mine(a.game, idle).length ? $('bIdle') : null);
/** A building site: does anybody work on it? If he was called away, say how to go on. */
const hands = (g, b) => g.units.some(u => u.team === 0 && u.alive && u.task.type === 'build' && u.task.b === b);
const site = (a, g, b, words) => hands(g, b) ? words : picked(a, pea) ? `Nobody is building it any more. Now ${order(a)} the building site (gold arrow).` : 'Nobody is building it any more. First select a peasant (gold arrow).';
const siteAt = (g, a, b) => (hands(g, b) ? b : helper(g, a) || b);
/** Swordsmen you have, with those in training. */
const swords = g => mine(g, u => u.type === 'sword').length + (own(g, 'barracks')?.queue.filter(q => q.type === 'sword').length || 0);
/** An open spot r0 to r1 metres from p that can be walked to in a straight line, `clear` metres from all your fighters and archers' towers.
 *  The one closest to the direction `yaw` is taken. */
function openSpot(g, p, r0, r1, clear, yaw) {
  let best = null, bs = 1e9; const foes = [...mine(g, u => fights(u) && u !== p), ...g.blds.filter(b => b.team === 0 && b.alive)], trees = resources.filter(r => r.alive && r.rt === 'w' && dist(r, p) < r1 + 5);
  for (let r = r0; r <= r1; r++) for (let i = 0; i < 32; i++) {
    const an = yaw + i / 16 * Math.PI, sx = Math.sin(an), sz = Math.cos(an), x = p.x + sx * r, z = p.z + sz * r; if (foes.some(f => dist(f, { x, z }) < clear + (f.size || 0) / 2) || trees.some(t => dist(t, { x, z }) < clear / 2.8)) continue; // (nor behind a tree)
    let ok = true; for (let d = (p.size || 0) * .75 + 1; d <= r + 1.5 && ok; d += .7) ok = walkable(p.x + sx * d, p.z + sz * d) && walkable(p.x + sx * d + sz * .8, p.z + sz * d - sx * .8) && walkable(p.x + sx * d - sz * .8, p.z + sz * d + sx * .8);
    const s = Math.abs(angDiff(yaw, an)) * 4 + Math.abs(r - (r0 + r1) / 2) * .3; if (ok && s < bs) { bs = s; best = { x, z }; }
  }
  return best || (clear > 4 ? openSpot(g, p, r0, r1, clear - 3, yaw) : null);
}
/** A raider who stands and waits (the enemy's army leaves him alone: see ai.js, raider). */
const raider = (g, x, z) => { const u = g.spawnUnit(1, 'sword', x, z); u.hp = u.maxHp = 60; u.stance = 'hold'; u.raider = true; return u; };
const up = a => a.mode === 'pov' && a.pov.unit?.d.hero, hero = a => a.game.hero?.d.name || 'Commander';

// say: the words (they follow what you are doing); mark: what the gold arrow points at; glow: the button to press; need: what it costs, given if it is
// missing; once: runs only the first time, not when a saved game is opened again; field: a lesson in the hero view; read: it ends by itself, but not
// before there was time to read it.
export const STEPS = [
  { id: 'look', say: a => a.isTouch ? 'Welcome, Commander! Drag one finger over the map to look around. Two fingers zoom in and out.' : 'Welcome, Commander! Look around with W A S D or the arrow keys, and zoom with the mouse wheel.',
    start: (g, a, s) => { s.x = a.rts.focus.x; s.z = a.rts.focus.z; s.d = a.rts.distT; }, done: (g, a, s) => Math.hypot(a.rts.focus.x - s.x, a.rts.focus.z - s.z) > 4 || Math.abs(a.rts.distT - s.d) > 3 },
  { id: 'pick', say: a => `${Tap(a)} your peasant: he stands under the gold arrow. (The Idle button also finds whoever has nothing to do.)`, mark: g => mine(g, idle)[0] || mine(g, pea)[0], glow: () => $('bIdle'), done: (g, a) => picked(a, pea) },
  { id: 'wood', say: a => picked(a, pea) ? `Good. Now ${order(a)} the tree under the gold arrow, or press Wood. He chops it and carries the wood home by himself.` : `${Tap(a)} your peasant again, then a tree.`,
    mark: (g, a) => picked(a, pea) ? nearest(g, 'w') : mine(g, pea)[0], glow: (g, a) => picked(a, pea) ? panel('Wood') : $('bIdle'), done: g => works(g, 'w') },
  { id: 'train', need: { f: 50 }, say: (a, g) => a.sel.includes(own(g, 'hall')) ? 'Press Peasant to train a second one. He costs 50 food; what you have is counted at the top.' : `He works on his own now. Next, ${a.isTouch ? 'tap' : 'click'} your Town Hall, the big house: new people come from there.`,
    start: (g, a, s) => { s.n = mine(g, pea).length; }, mark: (g, a) => a.sel.includes(own(g, 'hall')) ? null : own(g, 'hall'), glow: () => panel('Peasant'), done: (g, a, s) => training(g) || mine(g, pea).length > s.n },
  { id: 'food', read: 1, say: (a, g) => training(g) ? 'He will be ready in a few seconds, and then picks berries by himself: new people need food. (Other work for somebody? Select him, then tap it.)' : picked(a, pea) ? `New people need food. Now ${order(a)} the berry bushes under the gold arrow, or press Food.` : `New people need food. Select a peasant${mine(g, idle).length ? ': press Idle' : ' (gold arrow)'}, then send him to the berries.`,
    mark: (g, a) => training(g) ? null : picked(a, pea) ? nearest(g, 'f') : mine(g, idle)[0] || mine(g, pea)[0], glow: (g, a) => training(g) ? null : picked(a, pea) ? panel('Food') : mine(g, idle).length ? $('bIdle') : null, done: g => works(g, 'f') },
  { id: 'house', need: { w: 30 }, say: a => (a.pending ? '' : 'Your village needs a House: it makes room for 10 more people. ') + place(a, 'Economy', 'House', 30), mark: (g, a) => helper(g, a), glow: (g, a) => placeGlow(a, 'Economy', 'House'), done: g => !!own(g, 'house') },
  { id: 'wait', read: 1, say: (a, g) => site(a, g, own(g, 'house'), `Your peasant is building it. Two are twice as fast: select the other one too, then ${order(a)} the building site.`), mark: (g, a) => siteAt(g, a, own(g, 'house')), done: g => !own(g, 'house') || g.blds.some(b => b.team === 0 && b.type === 'house' && b.built) },
  { id: 'barracks', read: 1, need: g => (own(g, 'barracks') ? null : { w: 150 }), say: (a, g) => own(g, 'barracks') ? site(a, g, own(g, 'barracks'), `The Barracks takes a little while. More peasants are faster: select one, then ${order(a)} the building site.`) : (a.pending ? '' : 'Time for soldiers! They come from a Barracks. ') + place(a, 'Military', 'Barracks', 150),
    mark: (g, a) => own(g, 'barracks') ? siteAt(g, a, own(g, 'barracks')) : helper(g, a), glow: (g, a) => own(g, 'barracks') ? null : placeGlow(a, 'Military', 'Barracks'), done: g => g.blds.some(b => b.team === 0 && b.type === 'barracks' && b.built) },
  { id: 'soldiers', read: 1, need: g => (swords(g) < 3 ? { f: 60, g: 20 } : null), say: (a, g) => { const b = own(g, 'barracks'), n = swords(g); return n >= 3 ? 'They are being trained, one after the other. ' + (!mine(g, idle).length ? 'It takes only a few seconds.' : picked(a, idle) ? 'Meanwhile give this peasant work: press Wood or Food.' : 'Meanwhile somebody has nothing to do: press Idle to find him.') : a.sel.includes(b) ? `Press Swordsman three times (${n} of 3). Each costs 60 food and 20 gold.` : `${Tap(a)} your Barracks.`; },
    mark: (g, a) => swords(g) >= 3 || a.sel.includes(own(g, 'barracks')) ? null : own(g, 'barracks'), glow: (g, a) => swords(g) < 3 ? panel('Swordsman') : !mine(g, idle).length ? null : picked(a, idle) ? panel('Wood') : $('bIdle'), done: g => mine(g, u => u.type === 'sword').length >= 3 },
  { id: 'raid', once: true, say: a => !picked(a, fights) ? 'Raiders, at the edge of your village! Press Army: it selects all your soldiers.' : `Now ${order(a)} a raider (gold arrow). Your men march there and fight.`,
    start: (g, a, s) => { const h = own(g, 'hall'), p = openSpot(g, h, 20, 27, 14, Math.atan2(1, -1)) || { x: h.x + 18, z: h.z - 18 }; s.men = [0, 1, 2].map(i => raider(g, p.x + (i - 1) * 1.6, p.z + (i % 2) * 1.2)); s.at = p; g.recount(); a.rts.lookAt(p.x - Math.sin(a.rts.yaw) * 2.5, p.z - Math.cos(a.rts.yaw) * 2.5); },
    always: (g, a, s) => { g.fow.eyes.push({ x: s.at.x, z: s.at.z, r: 7 }); }, mark: (g, a, s) => picked(a, fights) ? s.men.find(u => u.alive) : null, glow: (g, a) => picked(a, fights) ? null : $('bAll'), done: (g, a, s) => s.men.every(u => !u.alive) },
  { id: 'lead', field: 1, say: a => `Well fought! Now the best part: press the button with the crown and step into the battle yourself, as ${hero(a)}.`, glow: () => $('bLead'), done: (g, a) => up(a) },
  { id: 'walk', field: 1, say: a => a.isTouch ? 'You are the Commander now. Your left thumb walks, your right thumb looks around. Go to the gold arrow.' : 'You are the Commander now. Click the picture, then look with the mouse and walk with W A S D. Go to the gold arrow.',
    start: (g, a, s) => { const u = g.hero; s.at = openSpot(g, u, 12, 16, 11, u.yaw) || { x: u.x + Math.sin(u.yaw) * 6, z: u.z + Math.cos(u.yaw) * 6 }; }, mark: (g, a, s) => s.at, done: (g, a, s) => up(a) && dist(g.hero, s.at) < 2.6 },
  { id: 'strike', field: 1, once: true, say: a => a.isTouch ? 'One raider is left! Run up to him and press Strike until he falls.' : 'One raider is left! Run up to him and click to strike until he falls.',
    start: (g, a, s) => { const u = g.hero, p = openSpot(g, u, 8, 11, 11, a.pov.yaw) || { x: u.x + Math.sin(a.pov.yaw) * 5, z: u.z + Math.cos(a.pov.yaw) * 5 }; s.men = [raider(g, p.x, p.z)]; s.men[0].yaw = Math.atan2(u.x - p.x, u.z - p.z); g.recount(); }, mark: (g, a, s) => s.men[0], glow: (g, a, s) => dist(g.hero, s.men[0]) < 5 ? $('bStrike') : null, done: (g, a, s) => !s.men[0].alive },
  { id: 'back', say: a => `Splendid! You can be any of your men this way: select him and press "Play as". Now press Command${a.isTouch ? '' : ' (or the Tab key)'} to go back up.`, glow: () => $('bExit'), done: (g, a) => a.mode === 'rts' },
  { id: 'end', last: true, say: () => 'That is all you need to know! Mission I is made for you: your first real battle. Or play on here, and burn down the enemy Town Hall in the far corner of the map.', done: () => false },
];

export class Tutorial {
  constructor(app) {
    this.a = app; this.i = -1; this.s = {}; this.box = $('tutor'); this.done = false; this.look = 0; this.gt = 0;
    $('bTutGo').onclick = e => { e.stopPropagation(); app.toMission(0); };
    this.next();
  }
  next() {
    const g = this.a.game, a = this.a; this.unglow(); g.fow && (g.fow.eyes.length = 0);
    do { this.i++; this.s = {}; const st = STEPS[this.i]; if (!st) return this.finish(); if (!st.last && !st.start && !st.field && st.done(g, a, this.s)) continue; break; } while (true); // (what you have already done by yourself is not taught again)
    const st = STEPS[this.i]; st.start?.(g, a, this.s); st.always?.(g, a, this.s); this.show();
  }
  show() {
    const st = STEPS[this.i], box = this.box; box.classList.remove('hide', 'new'); void box.offsetWidth; box.classList.add('new'); this.words = '';
    box.querySelector('.tn').textContent = st.last ? 'Tutorial complete' : `Lesson ${this.i + 1} of ${STEPS.length - 1}`; $('bTutGo').classList.toggle('hide', !st.last); $('bTutSkip').textContent = st.last ? 'Play on here' : 'Skip tutorial'; this.speak(); this.a.sfx?.(st.last ? 'ready' : 'chime');
  }
  /** In the wrong view? Then the button that leads to the right one (aside). */
  where() {
    const a = this.a, st = STEPS[this.i], lost = a.mode === 'pov' && (st.field ? !up(a) : st.id !== 'back' && !st.last), down = st.field && st.id !== 'lead' && a.mode !== 'pov';
    this.aside = lost ? 'bExit' : down ? 'bLead' : null;
  }
  /** The words follow what the player is doing. In the wrong view they first say how to get to the right one. */
  speak() {
    this.where(); const a = this.a, st = STEPS[this.i], h = a.game.hero, lost = this.aside === 'bExit', down = this.aside === 'bLead';
    const w = lost ? `You are in the hero view. Press Command${a.isTouch ? '' : ' (Tab)'} to go back up: the lesson goes on there.` : st.field && !h?.alive ? 'Your Commander has fallen. Wait a moment: he comes back at the Town Hall.' : down ? `Press the button with the crown to go back down: the lesson goes on there.` : st.say(a, a.game, this.s);
    if (w !== this.words) { this.words = w; this.since = performance.now(); this.box.querySelector('.tt').textContent = w; }
  }
  /** What the gold arrow points at (guide.js). */
  mark() { return this.done || this.aside ? null : STEPS[this.i].mark?.(this.a.game, this.a, this.s); }
  unglow() { this.glowEl?.classList.remove('glow'); this.glowEl = null; }
  /** For a saved game (save.js): which lesson, and what it remembers. */
  save() { return this.done ? { done: 1 } : { k: STEPS[this.i].id, s: this.s }; }
  load(d) {
    const i = STEPS.findIndex(s => s.id === d.k); if (i < 0) { this.done = true; this.box.classList.add('hide'); this.unglow(); return; } // (finished; or saved by an older version with other lessons)
    const st = STEPS[this.i = i], g = this.a.game; this.s = d.s || {}; if (!st.once) st.start?.(g, this.a, this.s); g.fow.eyes.length = 0; st.always?.(g, this.a, this.s); this.show();
  }
  skip() {
    if (STEPS[this.i].last) return this.finish();
    this.a.ask('Skip the tutorial?', 'You can start it again from the main menu at any time.', [['Go on learning', null, 'go'], ['Skip it', () => this.finish()]]);
  }
  /** From here on it is a real game: the enemy wakes up, and takes back the raiders who are still waiting. */
  finish() {
    if (this.done) return; const a = this.a, g = a.game; this.done = true; this.box.classList.add('hide'); this.unglow(); if (g.fow) g.fow.eyes.length = 0;
    for (const u of g.units) if (u.team === 1 && u.stance === 'hold') { u.stance = undefined; u.raider = false; }
    a.ai.nextAttack = g.time + 300; a.toast('From now on the enemy is awake. Build up your village and your army!', 5);
  }
  update() {
    if (this.done) return; const now = performance.now(), a = this.a, g = a.game, T = g.T[0];
    const dt = Math.max(0, Math.min(.2, g.time - this.gt)); this.gt = g.time; for (const b of g.blds) if (b.team === 0 && b.alive && b.queue[0]?.type && b.queue[0].t < .98) b.queue[0].t += dt / g.stat(0, b.queue[0].type).time; // (people train twice as fast here: less waiting)
    if (now < this.look || a.paused) return; this.look = now + 150;
    const st = STEPS[this.i], need = typeof st.need === 'function' ? st.need(g) : st.need; if (need && !st.done(g, a, this.s)) for (const k in need) if (T[k] < need[k]) T[k] = need[k];
    if (!mine(g, pea).length && !own(g, 'hall')?.queue.length) { const h = own(g, 'hall'); if (h) { g.spawnUnit(0, 'peasant', h.x + h.size / 2 + 2, h.z); g.recount(); } } // (a bear got him: the lessons need one)
    if (st.id === 'soldiers' && !own(g, 'barracks')) { this.i -= 2; this.next(); return; } // (pulled down: build another)
    this.where(); if (!this.aside && st.done(g, a, this.s)) { if (!st.read || now - this.since > this.words.split(' ').length * 290) this.next(); return; }
    this.speak(); const el = this.aside ? $(this.aside) : st.glow?.(g, a, this.s) || null; if (el !== this.glowEl) { this.unglow(); this.glowEl = el; } if (el && !el.classList.contains('glow')) el.classList.add('glow');
  }
}
