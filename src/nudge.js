// Gentle reminders for somebody who is new (the Squire's strength, and mission I): when something has stood still for a while, the line at the bottom
// (#hint) says so, and a tap on it does it or selects the right thing. One at a time and with long pauses. One you have let pass twice stays away
// for the rest of the game, and what you have done in three games you know: it never comes again. Settings, Game: "Reminders".
import { BD, UD, TECH, AGES, MAX_POP } from './data.js';
import { panel } from './tutorial.js';

const $ = id => document.getElementById(id), KEY = 'bf.known', ENOUGH = 3, STAY = 14, NEXT = ['feudal', 'kingdom', 'castleage'];
const verb = a => (a.isTouch ? 'Tap' : 'Click'), order = a => (a.isTouch ? 'tap' : 'right-click'), many = (n, one, more) => (n === 1 ? one : `${n} ${more}`);
const has = (S, t, site) => S.blds.find(b => b.type === t && (site || b.built)), quiet = b => b && !b.queue.length;
/** Pick somebody to build it (whoever has nothing to do, or else the nearest to the Town Hall) and hold the building ready to be put down. */
const build = (a, S, t) => { const u = S.idle[0] || S.peas.sort((p, q) => S.far(p) - S.far(q))[0]; if (!u) return; a.select([u]); a.rts.lookAt(S.hall.x, S.hall.z); a.rts.update(0); a.camera.updateMatrixWorld(); a.startPlace(t); }; // (the camera first: the preview looks for a spot in view)
const pick = (a, b) => { a.select([b]); a.rts.lookAt(b.x, b.z); };

// wait = for how long (seconds) it has to be so; when; say = [what is the matter, what to do]; act = the tap; lit = the button it is about (it glows
// while the line is up), after = the one to press next
const KINDS = [
  { id: 'idle', wait: 12, when: S => S.idle.length, say: (S, a) => [many(S.idle.length, 'A peasant has', 'peasants have') + ' nothing to do.', `${verb(a)} here to ${S.idle.length === 1 ? 'find him' : 'choose them all'}, then ${order(a)} a tree, a bush or a gold mine.`], act: (a, S) => { const u = S.idle[0]; a.select(S.idle); a.rts.lookAt(u.x, u.z); }, lit: () => $('bIdle') },
  { id: 'room', wait: 5, when: (S, g) => S.T.pop + S.coming >= S.T.cap - 1 && S.T.cap < MAX_POP && !S.blds.some(b => b.type === 'house' && !b.built) && g.afford(0, BD.house.cost), say: (S, a) => ['There is no room for more people.', `${verb(a)} here to build a House (${BD.house.cost.w} wood).`], act: (a, S) => build(a, S, 'house') },
  { id: 'people', wait: 16, when: (S, g) => quiet(S.hall) && S.peas.length < 16 && S.T.pop < S.T.cap && g.afford(0, UD.peasant.cost), say: (S, a) => ['Nobody is being trained.', `${verb(a)} here, then on Peasant: more hands bring in more.`], act: (a, S) => pick(a, S.hall), after: () => panel('Peasant') },
  { id: 'barracks', wait: 12, when: (S, g) => !has(S, 'barracks', 1) && S.peas.length > 3 && g.time > 60 && g.afford(0, BD.barracks.cost), say: (S, a) => ['Nobody protects your town yet.', `${verb(a)} here to build a Barracks (${BD.barracks.cost.w} wood).`], act: (a, S) => build(a, S, 'barracks') },
  { id: 'soldiers', wait: 20, when: (S, g) => quiet(has(S, 'barracks')) && S.men.length < 10 && S.T.pop < S.T.cap && g.afford(0, UD.spear.cost), say: (S, a) => ['Your Barracks stands idle.', `${verb(a)} here, then on Swordsman or Spearman.`], act: (a, S) => pick(a, has(S, 'barracks')), after: () => panel('Spearman') },
  { id: 'age', wait: 15, when: (S, g) => S.T.age < 2 && S.hall.queue.length < 2 && !S.blds.some(b => b.queue?.some(q => TECH[q.tech]?.toAge)) && S.men.length > 1 && g.afford(0, TECH[NEXT[S.T.age]].cost), say: (S, a) => [`You can advance to the ${AGES[S.T.age + 1]}!`, `Better weapons, new buildings. ${verb(a)} here, then on the button with the star.`], act: (a, S) => pick(a, S.hall), after: (a, S) => star(AGES[S.T.age + 1]) },
  { id: 'smith', wait: 20, when: (S, g) => S.T.age > 0 && !has(S, 'smith', 1) && S.men.length > 7 && g.afford(0, BD.smith.cost), say: (S, a) => ['A Blacksmith makes all your soldiers stronger.', `${verb(a)} here to build one (${BD.smith.cost.w} wood).`], act: (a, S) => build(a, S, 'smith') },
  { id: 'army', wait: 40, when: (S, g, a) => S.men.length >= (g.mission ? 7 : 12) && S.men.filter(u => u.task.type === 'idle').length > S.men.length * .8 && (S.aim = aim(g, a)), say: (S, a) => [`Your ${S.men.length} soldiers are waiting for you.`, `${verb(a)} here to choose them all, then ${order(a)} where the gold arrow points.`], act: (a, S, N) => { $('bAll').click(); N.to = S.aim; N.toT = a.game.time + 40; }, lit: () => $('bAll') },
];
const star = age => [...document.querySelectorAll('#card .btn:not(.dis)')].find(b => b.textContent.includes(age.split(' ')[0])) || null;
/** Whom an army should go for: the place the mission points at, if it is the enemy's; in a free game his town. */
const aim = (g, a) => { const m = g.mission ? a.guide.goals.mark() : g.mode === 'survival' ? null : g.blds.find(b => b.alive && b.team === 1 && b.type === 'hall'); return m && m.team === 1 && !(m.d.ship) ? m : null; };

export class Nudge {
  constructor(app) {
    this.a = app; this.g = null; this.t = 0; this.cur = this.lit = this.next = this.to = null; this.el = $('hint'); this.known = {};
    try { const k = JSON.parse(localStorage.getItem(KEY)); for (const { id } of KINDS) this.known[id] = +k?.[id] || 0; } catch { /* unreadable: start afresh */ }
    this.el.addEventListener('pointerdown', e => { if (this.cur) e.stopPropagation(); });
    this.el.addEventListener('click', e => { const k = this.cur; if (!k) return; e.stopPropagation(); app.sfx?.('click'); const S = this.S; this.end(true); k.act(app, S, this); if (k.after) this.next = { f: () => k.after(app, S), t: app.game.time + 9 }; this.glow(); });
  }
  /** Only for beginners, from above, in a quiet moment. */
  ok(g) { const a = this.a; return a.settings.nudge !== false && (g.diff === 0 || (g.mission && a.campaign?.id === 0)) && g.mode !== 'battle' && !g.over && !a.multi && !g.puppet && !(a.tut && !a.tut.done) && a.mode === 'rts' && !a.paused && !a.hold && !a.pending; }
  survey(g) {
    const S = { T: g.T[0], blds: [], peas: [], idle: [], men: [], hall: null, coming: 0, foe: false };
    for (const b of g.blds) if (b.alive && b.team === 0) { S.blds.push(b); if (b.type === 'hall' && b.built) S.hall = b; if (b.queue) S.coming += b.queue.filter(q => q.type).length; }
    const h = S.hall; if (!h) return null; S.far = u => Math.hypot(u.x - h.x, u.z - h.z);
    for (const u of g.units) if (u.alive && !u.boarded) { if (u.team) { if (!u.fowHidden && u.d.dmg && S.far(u) < 32) S.foe = true; } else if (u.type === 'peasant') { S.peas.push(u); if (u.task.type === 'idle' && !u.possessed) S.idle.push(u); } else if (u.d.dmg > 0 && !u.d.ship && !u.d.hero) S.men.push(u); }
    return S;
  }
  /** Twice a second (guide.js). */
  update(dt) {
    if ((this.t -= dt) > 0) return; this.t = .5; const g = this.a.game;
    if (this.g !== g) { this.g = g; this.since = {}; this.pass = {}; this.did = {}; this.free = 25; this.next = this.to = null; this.end(null); } if (!g) return;
    if (this.to && (g.time > this.toT || !this.to.alive)) this.to = null; if (this.next && g.time > this.next.t) this.next = null;
    const S = this.ok(g) ? this.survey(g) : null; if (!S || S.foe) { if (this.cur) this.end(null); this.glow(); return; }
    this.S = S; for (const k of KINDS) if (!k.when(S, g, this.a)) this.since[k.id] = null; else this.since[k.id] ??= g.time;
    const c = this.cur; if (c) { if (this.since[c.id] === null) this.end(true); else if (g.time > this.until) this.end(false); else this.write(c); } // (done meanwhile, without the tap: just as good)
    else if (g.time > this.free) { const k = KINDS.find(k => this.since[k.id] !== null && g.time - this.since[k.id] >= k.wait && (this.known[k.id] < ENOUGH || this.did[k.id]) && !(this.pass[k.id] > 1)); if (k) this.show(k); }
    this.glow();
  }
  show(k) { this.cur = k; this.until = this.g.time + STAY; this.el.className = 'ask'; this.el.setAttribute('role', 'button'); this.was = ''; this.write(k); }
  write(k) { const [head, rest] = k.say(this.S, this.a); if (this.was === head + rest) return; this.was = head + rest; const b = document.createElement('b'); b.textContent = head; this.el.replaceChildren(b, ' ' + rest); }
  end(done) {
    const k = this.cur; if (!k) return; this.cur = null; this.el.className = 'gone'; this.el.removeAttribute('role'); this.free = this.g ? this.g.time + (done === false ? 60 : done ? 30 : 10) : 0; if (done === null) return; // (null: the moment was wrong, nobody let it pass)
    if (!done) { this.pass[k.id] = (this.pass[k.id] || 0) + 1; return; } this.pass[k.id] = 0; if (this.did[k.id]) return;
    this.did[k.id] = true; this.known[k.id]++; try { localStorage.setItem(KEY, JSON.stringify(this.known)); } catch { /* storage blocked */ }
  }
  /** The button it is about, or the one to press next. */
  glow() { const e = this.cur ? this.cur.lit?.() || null : this.next?.f() || null; if (e !== this.lit) { this.lit?.classList.remove('glow'); this.lit = e; } if (e && !e.classList.contains('glow')) e.classList.add('glow'); }
}
