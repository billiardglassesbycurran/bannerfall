// Gentle reminders for somebody who is new (the Squire's strength, and mission I): when something has stood still for a while, the line at the bottom
// (#hint) says so, and a tap on it does it or selects the right thing. One at a time and with long pauses. One you have let pass twice stays away
// for the rest of the game, and what you have done in three games you know: it never comes again. Settings, Game: "Reminders".
import { BD, UD, TECH, AGES, SKY_AGES, MAX_POP } from './data.js';
import { panel } from './tutorial.js';

const $ = id => document.getElementById(id), KEY = 'bf.known', ENOUGH = 3, STAY = 14, NEXT = ['feudal', 'kingdom', 'castleage'];
const verb = a => (a.isTouch ? 'Tap' : 'Click'), order = a => (a.isTouch ? 'tap' : 'right-click'), many = (n, one, more) => (n === 1 ? one : `${n} ${more}`);
const has = (S, t, site) => S.blds.find(b => b.type === t && (site || b.built)), quiet = b => b && !b.queue.length;
/** Pick somebody to build it (whoever has nothing to do, or else the nearest to the Town Hall) and hold the building ready to be put down. */
const build = (a, S, t) => { const u = S.idle[0] || S.peas.sort((p, q) => S.far(p) - S.far(q))[0]; if (!u) return; a.select([u]); a.rts.lookAt(S.hall.x, S.hall.z); a.rts.update(0); a.camera.updateMatrixWorld(); a.startPlace(t); }; // (the camera first: the preview looks for a spot in view)
const pick = (a, b) => { a.select([b]); a.rts.lookAt(b.x, b.z); };
/** What a peasant brings home, and what the town has run out of while nobody fetches it. */
const brings = u => { const t = u.task.type === 'return' ? u.task.back : u.task; return t?.type === 'farm' ? 'f' : t?.type === 'gather' ? t.res?.rt : u.carry?.rt; };
const lacks = S => (S.peas.length > 2 && ['w', 'f'].find(k => S.T[k] < 60 && !S.peas.some(u => brings(u) === k))) || null;
/** Two peasants go and fetch it, as near to the Town Hall as it can be had: those with nothing to do first, then whoever is closest. */
const send = (a, S) => {
  const g = a.game, h = S.hall, r = g.nearestRes(h.x, h.z, S.lack, 80, false, S.peas[0]); if (!r) return; const off = u => (u.task.type === 'idle' ? 0 : 1e3) + Math.hypot(u.x - r.x, u.z - r.z);
  const two = S.peas.sort((p, q) => off(p) - off(q)).slice(0, 2); for (const u of two) g.gather(u, r); a.select(two); a.rts.lookAt(two[0].x, two[0].z); a.showMarker?.(r.x, r.z, 0x9dff8a, r);
};

// wait = for how long (seconds) it has to be so; when; say = [what is the matter, what to do]; act = the tap; lit = the button it is about (it glows
// while the line is up), after = the one to press next
const KINDS = [
  { id: 'idle', wait: 12, when: S => S.idle.length, say: (S, a) => [many(S.idle.length, 'A peasant has', 'peasants have') + ' nothing to do.', `${verb(a)} here to ${S.idle.length === 1 ? 'find him' : 'choose them all'}, then ${order(a)} a tree, a bush or a gold mine.`], act: (a, S) => { const u = S.idle[0]; a.select(S.idle); a.rts.lookAt(u.x, u.z); }, lit: () => $('bIdle') },
  { id: 'room', wait: 5, when: (S, g) => S.T.pop + S.coming >= S.T.cap - 1 && S.T.cap < MAX_POP && !S.blds.some(b => b.type === 'house' && !b.built) && g.afford(0, BD.house.cost), say: (S, a) => ['There is no room for more people.', `${verb(a)} here to build a House (${BD.house.cost.w} wood).`], act: (a, S) => build(a, S, 'house') },
  { id: 'short', wait: 10, when: S => (S.lack = lacks(S)), say: (S, a) => [S.lack === 'w' ? 'Your wood is running out, and nobody is chopping.' : 'Your food is running out, and nobody is gathering any.', `${verb(a)} here to send two peasants.`], act: send },
  { id: 'people', wait: 16, when: (S, g) => quiet(S.hall) && S.peas.length < (g.mission ? 10 : 16) && S.T.pop < S.T.cap && g.afford(0, UD.peasant.cost), say: (S, a) => ['Nobody is being trained.', S.five ? `${verb(a)} here, then on Peasant ×5: five of them, one after the other.` : `${verb(a)} here, then on Peasant: more hands bring in more.`], act: (a, S) => pick(a, S.hall), after: (a, S) => panel(S.five ? 'Peasant ×5' : 'Peasant') },
  { id: 'barracks', wait: 12, when: (S, g) => !has(S, 'barracks', 1) && S.peas.length > 3 && g.time > 60 && g.afford(0, BD.barracks.cost), say: (S, a) => ['Nobody protects your town yet.', `${verb(a)} here to build a Barracks (${BD.barracks.cost.w} wood).`], act: (a, S) => build(a, S, 'barracks') },
  { id: 'soldiers', wait: 20, when: (S, g) => quiet(has(S, 'barracks')) && S.men.length < 10 && S.T.pop < S.T.cap && g.afford(0, UD.spear.cost), say: (S, a) => ['Your Barracks stands idle.', `${verb(a)} here, then on Swordsman or Spearman.`], act: (a, S) => pick(a, has(S, 'barracks')), after: () => panel('Spearman') },
  { id: 'age', wait: 15, when: (S, g) => S.T.age < 2 && S.hall.queue.length < 2 && !S.blds.some(b => b.queue?.some(q => TECH[q.tech]?.toAge)) && S.men.length > 1 && g.afford(0, TECH[NEXT[S.T.age]].cost), say: (S, a) => [`You can advance to the ${AGES[S.T.age + 1]}!`, `Better weapons, new buildings. ${verb(a)} here, then on the button with the star.`], act: (a, S) => pick(a, S.hall), after: (a, S) => star(AGES[S.T.age + 1]) },
  { id: 'smith', wait: 20, when: (S, g) => S.T.age > 0 && !has(S, 'smith', 1) && S.men.length > 7 && g.afford(0, BD.smith.cost), say: (S, a) => ['A Blacksmith makes all your soldiers stronger.', `${verb(a)} here to build one (${BD.smith.cost.w} wood).`], act: (a, S) => build(a, S, 'smith') },
  { id: 'army', wait: 40, when: (S, g, a) => S.men.length >= (g.mission ? 7 : 12) && S.men.filter(u => u.task.type === 'idle').length > S.men.length * .8 && (S.aim = aim(g, a)), say: (S, a) => [`Your ${S.men.length} soldiers are waiting for you.`, `${verb(a)} here to choose them all, then ${order(a)} where the gold arrow points.`], act: (a, S, N) => { $('bAll').click(); N.to = S.aim; N.toT = a.game.time + 40; }, lit: () => $('bAll') },
];
// the same for the Skyborn
const orders = S => S.blds.some(b => b.queue?.some(q => TECH[q.tech]?.toAge));
const down = (a, S, t) => { a.select([S.hall]); a.rts.lookAt(S.hall.x, S.hall.z); a.rts.update(0); a.camera.updateMatrixWorld(); a.startPlace(t); };
const SKY_KINDS = [
  { id: 'sIdle', wait: 12, when: S => S.idle.length, say: (S, a) => [many(S.idle.length, 'A robot has', 'robots have') + ' nothing to do.', `${verb(a)} here to ${S.idle.length === 1 ? 'find it' : 'choose them all'}, then ${order(a)} a gold vein or a grey rock.`], act: (a, S) => { const u = S.idle[0]; a.select(S.idle); a.rts.lookAt(u.x, u.z); }, lit: () => $('bIdle') },
  { id: 'sPower', wait: 6, when: (S, g) => (S.T.pop + S.coming >= S.T.cap - 2 || S.T.f < 40 || (g.time > 40 && !has(S, 'reactor', 1))) && S.T.cap < MAX_POP && S.blds.filter(b => b.type === 'reactor').length < BD.reactor.max && !S.blds.some(b => b.type === 'reactor' && !b.built) && g.afford(0, BD.reactor.cost), say: (S, a) => [S.T.pop + S.coming >= S.T.cap - 2 ? 'There is no room for more troops.' : 'You need more energy.', `${verb(a)} here to call down a Reactor (${BD.reactor.cost.g} ore).`], act: (a, S) => down(a, S, 'reactor') },
  { id: 'sPeople', wait: 16, when: (S, g) => quiet(S.hall) && S.peas.length < 14 && S.T.pop < S.T.cap && g.afford(0, g.stat(0, 'peasant').cost), say: (S, a) => ['No robots are being built.', `${verb(a)} here, then on Robot: more robots dig more ore.`], act: (a, S) => pick(a, S.hall), after: () => panel('Robot') },
  { id: 'sBay', wait: 12, when: (S, g) => !has(S, 'dropbay', 1) && S.peas.length > 2 && g.time > 45 && g.afford(0, BD.dropbay.cost), say: (S, a) => ['Nobody protects your ship yet.', `${verb(a)} here to call down a Drop Bay (${BD.dropbay.cost.g} ore).`], act: (a, S) => down(a, S, 'dropbay') },
  { id: 'sMen', wait: 20, when: (S, g) => quiet(has(S, 'dropbay')) && S.men.length < 10 && S.T.pop < S.T.cap && g.afford(0, UD.trooper.cost), say: (S, a) => ['Your Drop Bay stands idle.', `${verb(a)} here, then on Trooper.`], act: (a, S) => pick(a, has(S, 'dropbay')), after: () => panel('Trooper') },
  { id: 'sAge', wait: 15, when: (S, g) => S.T.age < 2 && S.hall.queue.length < 2 && !orders(S) && S.men.length > 1 && g.afford(0, TECH[['foothold', 'fullpower'][S.T.age]].cost), say: (S, a) => [`You are ready for ${SKY_AGES[S.T.age + 1]}!`, `New troops and buildings. ${verb(a)} here, then on the button with the star.`], act: (a, S) => pick(a, S.hall), after: (a, S) => star(SKY_AGES[S.T.age + 1]) },
  { id: 'sLab', wait: 20, when: (S, g) => S.T.age > 0 && !has(S, 'lab', 1) && S.men.length > 6 && g.afford(0, BD.lab.cost), say: (S, a) => ['A Lab makes all your troops stronger.', `${verb(a)} here to call one down (${BD.lab.cost.g} ore, ${BD.lab.cost.f} energy).`], act: (a, S) => down(a, S, 'lab') },
  { id: 'sArmy', wait: 40, when: (S, g, a) => S.men.length >= 9 && S.men.filter(u => u.task.type === 'idle').length > S.men.length * .8 && (S.aim = aim(g, a)), say: (S, a) => [`Your ${S.men.length} troops are waiting for you.`, `${verb(a)} here to choose them all, then ${order(a)} where the gold arrow points.`], act: (a, S, N) => { $('bAll').click(); N.to = S.aim; N.toT = a.game.time + 40; }, lit: () => $('bAll') },
];
const star = age => [...document.querySelectorAll('#card .btn:not(.dis)')].find(b => b.textContent.includes(age.split(' ')[0])) || null;
/** Whom an army should go for: the place the mission points at, if it is the enemy's; in a free game his town. */
const aim = (g, a) => { const m = g.mission ? a.guide.goals.mark() : g.mode === 'survival' ? null : g.blds.find(b => b.alive && b.team === 1 && b.type === 'hall'); return m && m.team === 1 && !(m.d.ship) ? m : null; };

export class Nudge {
  constructor(app) {
    this.a = app; this.g = null; this.t = 0; this.cur = this.lit = this.next = this.to = null; this.el = $('hint'); this.known = {};
    try { const k = JSON.parse(localStorage.getItem(KEY)); for (const { id } of [...KINDS, ...SKY_KINDS]) this.known[id] = +k?.[id] || 0; } catch { /* unreadable: start afresh */ }
    this.el.addEventListener('pointerdown', e => { if (this.cur) e.stopPropagation(); });
    this.el.addEventListener('click', e => { const k = this.cur; if (!k) return; e.stopPropagation(); app.sfx?.('click'); const S = this.S; this.end(true); k.act(app, S, this); if (k.after) this.next = { f: () => k.after(app, S), t: app.game.time + 9 }; this.glow(); });
  }
  /** Only for beginners, from above, in a quiet moment. */
  ok(g) { const a = this.a; return a.settings.nudge !== false && (g.diff === 0 || (g.mission && a.campaign?.id === 0)) && g.mode !== 'battle' && !g.over && !a.multi && !g.puppet && !(a.tut && !a.tut.done) && a.mode === 'rts' && !a.paused && !a.hold && !a.pending; }
  survey(g) {
    const S = { T: g.T[0], blds: [], peas: [], idle: [], men: [], hall: null, coming: 0, foe: false };
    for (const b of g.blds) if (b.alive && b.team === 0) { S.blds.push(b); if (b.type === 'hall' && b.built) S.hall = b; if (b.queue) S.coming += b.queue.filter(q => q.type).length; }
    S.five = this.did.people && S.T.f >= UD.peasant.cost.f * 5 && S.T.cap - S.T.pop > 4; // (who has done it once learns the quicker way)
    const h = S.hall; if (!h) return null; S.far = u => Math.hypot(u.x - h.x, u.z - h.z);
    for (const u of g.units) if (u.alive && !u.boarded) { if (u.team) { if (!u.fowHidden && u.d.dmg && S.far(u) < 32) S.foe = true; } else if (u.type === 'peasant') { S.peas.push(u); if (u.task.type === 'idle' && !u.possessed) S.idle.push(u); } else if (u.d.dmg > 0 && !u.d.ship && !u.d.hero) S.men.push(u); }
    return S;
  }
  /** Twice a second (guide.js). */
  update(dt) {
    if (this.next && !this.lit) this.glow(); if ((this.t -= dt) > 0) return; this.t = .5; const g = this.a.game; // (the button to press next: as soon as the panel shows it)
    if (this.g !== g) { this.g = g; this.since = {}; this.pass = {}; this.did = {}; this.last = {}; this.free = 25; this.busy = 0; this.heard = this.a.lastAlert; this.next = this.to = null; this.end(null); } if (!g) return;
    const L = this.a.lastAlert; if (L !== this.heard) { this.heard = L; if (L.kind === 'danger' && L.pri > 0) this.busy = g.time + 25; } // (a raid, or something at home is hit: no moment for advice)
    if (this.to && (g.time > this.toT || !this.to.alive)) this.to = null; if (this.next && g.time > this.next.t) this.next = null;
    const S = this.ok(g) ? this.survey(g) : null; if (!S || S.foe || g.time < this.busy) { if (this.cur) this.end(null); this.glow(); return; }
    const kinds = g.civ[0].sky ? SKY_KINDS : KINDS; this.S = S; for (const k of kinds) if (!k.when(S, g, this.a)) this.since[k.id] = null; else this.since[k.id] ??= g.time;
    const c = this.cur; if (c) { if (this.since[c.id] === null) this.end(true); else if (g.time > this.until) this.end(false); else this.write(c); } // (done meanwhile, without the tap: just as good)
    else if (g.time > this.free) { // of all that is due: what has not come up yet in this game, then what came up longest ago
      let k = null; for (const o of kinds) if (this.since[o.id] !== null && g.time - this.since[o.id] >= o.wait && (this.known[o.id] < ENOUGH || this.did[o.id]) && !(this.pass[o.id] > 1) && !(g.time - this.last[o.id] < 45) && (!k || (this.last[o.id] ?? 0) < (this.last[k.id] ?? 0))) k = o; if (k) this.show(k); }
    this.glow();
  }
  show(k) { this.cur = k; this.last[k.id] = this.g.time; this.until = this.g.time + STAY; this.el.className = 'ask'; this.el.setAttribute('role', 'button'); this.was = ''; this.write(k); }
  write(k) { const [head, rest] = k.say(this.S, this.a); if (this.was === head + rest) return; this.was = head + rest; const b = document.createElement('b'); b.textContent = head; this.el.replaceChildren(b, ' ' + rest); }
  end(done) {
    const k = this.cur; if (!k) return; this.cur = null; this.el.className = 'gone'; this.el.removeAttribute('role'); this.free = this.g ? this.g.time + (done === false ? 60 : done ? 30 : 10) : 0; if (done === null) return; // (null: the moment was wrong, nobody let it pass)
    if (!done) { this.pass[k.id] = (this.pass[k.id] || 0) + 1; return; } this.pass[k.id] = 0; if (this.did[k.id]) return;
    this.did[k.id] = true; this.known[k.id]++; try { localStorage.setItem(KEY, JSON.stringify(this.known)); } catch { /* storage blocked */ }
  }
  /** The button it is about, or the one to press next. */
  glow() { const e = this.cur ? this.cur.lit?.() || null : this.next?.f() || null; if (e !== this.lit) { this.lit?.classList.remove('glow'); this.lit = e; } if (e && !e.classList.contains('glow')) e.classList.add('glow'); }
}
