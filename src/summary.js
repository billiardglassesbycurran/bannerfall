// The end of a match. While you play, a small tally is kept for both sides (T.sum: who fell, what was torn down, what was brought home; it is saved
// with the game like everything else in T). When it is decided, this page says why, compares the two sides, gives the stars of a mission or, after a
// defeat, one tip drawn from the numbers, and the gold button is what most people will want next.
import { AGES, ageNames, CIVS, DIFF, TECH, UD } from './data.js';
import { MISSIONS, CHAPTERS, chapterOf, progress, nextIn, starsOf, saveStars } from './campaign.js';
import { TEAM_CSS } from './models.js';
import { portrait } from './icons.js';

const $ = id => document.getElementById(id), WHO = Object.keys(UD), num = v => (Number.isFinite(v) ? v : 0);
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const clock = s => `${s / 60 | 0}:${String((s | 0) % 60).padStart(2, '0')}`;
/** Counts as a soldier: everybody but peasants, heroes, and boats that only fish or carry. */
const soldier = u => u.type !== 'peasant' && !u.d.hero && !(u.d.ship && !(u.d.dmg > 0));
/** men, pea, hero = soldiers, peasants and heroes that fell; bld = buildings the other side tore down; got = goods brought home; best, who = the most kills of somebody who fell. */
const blank = () => ({ men: 0, pea: 0, hero: 0, bld: 0, got: 0, best: 0, who: '' });

/** Start counting (setupGame, once the game's own listeners are in place). */
export function tally(g) {
  const { onUnitDeath: dead, onDestroyed: down, onDeposit: home } = g; for (const T of g.T) T.sum = blank();
  g.onUnitDeath = u => { const s = g.T[u.team].sum; if (u.d.hero) s.hero++; else if (u.type === 'peasant') s.pea++; else if (soldier(u)) s.men++; if ((u.kills || 0) > s.best) { s.best = u.kills; s.who = u.type; } dead?.(u); };
  g.onDestroyed = b => { if (b.hitT === g.time && (!b.d.wall || b.d.gate || b.d.rng)) g.T[b.team].sum.bld++; down?.(b); }; // (not what its owner pulls down, not a worked-out field, not every piece of a wall)
  g.onDeposit = (u, b, rt, n) => { if (u.kind) g.T[u.team].sum.got += n; home?.(u, b, rt, n); };
}
/** Both sides in plain numbers, the player's own first. Soldiers = who is left and who fell, so it doesn't matter whether they were trained, came with a mission or as reinforcements. */
function numbers(g) {
  const N = [0, 1].map(t => { const T = g.T[t], s = T.sum || {}, men = num(s.men), pea = num(s.pea), hero = num(s.hero); return { men, pea, hero, out: men + pea + hero, bld: num(s.bld), got: Math.round(num(s.got)), ups: [...T.techs].filter(k => !TECH[k]?.toAge).length, age: T.age | 0, best: num(s.best), who: UD[s.who] ? s.who : '' }; });
  for (const u of g.units) if (u.alive) { const n = N[u.team]; if (u.type === 'peasant') n.pea++; else if (soldier(u)) n.men++; if ((u.kills || 0) > n.best) { n.best = u.kills; n.who = u.type; } }
  return N;
}
// an online guest only sees pictures of the battle: the host sends the numbers along (checked here: they come from the other player's page)
const KEYS = ['men', 'pea', 'hero', 'out', 'bld', 'got', 'ups', 'age', 'best'], pack = n => [...KEYS.map(k => n[k]), WHO.indexOf(n.who)];
const unpack = l => (Array.isArray(l) && l.length === KEYS.length + 1 && l.every(v => Number.isInteger(v) && v >= -1 && v < 1e7) ? { ...Object.fromEntries(KEYS.map((k, i) => [k, Math.max(0, l[i])])), age: Math.min(3, Math.max(0, l[7])), who: WHO[l[9]] || '' } : null);

/** One sentence: why it is over. */
export function why(g, win, wave) {
  const m = g.mission, foe = g.pvp ? 'Your friend\'s' : 'The enemy', f = g.field; if (win && m) return m.won;
  if (g.mode === 'battle') return win ? (f?.broken === 1 ? 'You held all three banners, and the enemy army broke.' : 'The last enemy on the field has fallen.') : f?.broken === 0 ? 'The enemy held all three banners, and your army broke.' : 'The last of your soldiers has fallen.';
  if (g.mode === 'survival') return win ? 'All ten waves are beaten and your town still stands.' : `Your Town Hall fell in wave ${wave} of 10.`;
  if (g.mode === 'castle') return g.castleHold?.[win ? 0 : 1] >= 300 ? (win ? 'Your Castle stood for five minutes. The realm is yours!' : 'The enemy Castle stood for five minutes. The realm is theirs.') : win ? 'The enemy is wiped out. The realm is yours!' : 'Your people have been wiped out.';
  return win ? (g.puppet || g.T[1].hallLost ? `${foe} ${g.bd(1, 'hall').name} has fallen.` : 'The enemy has laid down their arms.') : `Your ${g.bd(0, 'hall').name} has fallen.`;
}
/** The same for the Skyborn. */
function skyTip(g, me, foe, min, left) {
  const n = t => g.blds.filter(b => b.team === 0 && b.type === t).length;
  if (me.men < 4) return 'You had hardly any troops. Call down a Drop Bay in the first two minutes and train Troopers there without a break.';
  if (min > 5 && me.pea < 7) return `You had only ${me.pea} mining robot${me.pea === 1 ? '' : 's'}. Keep building them in the Command Ship until there are about 14: ore pays for everything.`;
  if (n('reactor') < 3 && min > 6) return 'You had too few Reactors. Energy comes from nowhere else: call down a new one whenever you have 60 ore to spare in the first ten minutes.';
  if (left > 1200) return `There were still ${left.toLocaleString('en')} goods in your store. Spend them: a second Drop Bay, a Hover Bay, upgrades in the Lab.`;
  if (me.age < 1) return 'Press the ★ button in the Command Ship sooner: Foothold brings Skimmers, Sentry Guns and the Lab.';
  if (!n('sentry')) return 'Not one Sentry Gun guarded your ship. Two of them beside it shoot at every raid, day and night.';
  if (me.men < foe.men * .5) return `The enemy had ${foe.men} soldiers, you had ${me.men}. Order several at once, so that your Drop Bay never stands idle.`;
  return 'Keep your Captain in the fight: Stasis holds a whole charge still, and the Orbital Strike empties the spot where they stand.';
}
/** After a defeat: the one thing that would have helped most, by the numbers. */
function tip(g, [me, foe]) {
  const min = g.time / 60, T = g.T[0], rich = foe.got > 0, left = Math.round(T.f + T.w + T.g + T.s);
  if (g.mode === 'battle') return me.men < foe.men * .8 ? 'Every banner you hold brings you more men. Take the two nearest ones first, then stand there and let the enemy come to you.' : 'Hit the enemy from the side or from behind: that hurts half as much again. Swords in front, archers behind them, riders round the flank.';
  if (g.civ[0].sky) return skyTip(g, me, foe, min, left);
  if (g.civ[1].sky && me.men >= foe.men && me.out > foe.out) return 'Their rifles win from far away. Riders reach them fastest, archers bring down the Gunships, and Catapults break their buildings.';
  if (me.men < 4) return 'You had hardly any soldiers. Build a Barracks in the first few minutes and train Spearmen or Swordsmen there without a break.';
  if (min > 5 && me.pea < 8) return `You had only ${me.pea} peasant${me.pea === 1 ? '' : 's'}${rich && foe.pea > me.pea ? `, the enemy had ${foe.pea}` : ''}. Keep training them at the Town Hall until there are about 15: they bring in what everything else costs.`;
  if (g.mission?.tip) return g.mission.tip;
  if (rich && me.age < foe.age) return `The enemy had reached the ${AGES[foe.age]}, you were in the ${AGES[me.age]}. Advance at the Town Hall (the buttons with the star): every age makes all your soldiers stronger.`;
  if (rich && foe.ups >= me.ups + 3) return `The enemy had bought ${foe.ups} upgrades, you ${me.ups || 'none'}. Build a Blacksmith: each upgrade there helps every soldier you have, and all who follow.`;
  if (left > 1200) return `There were still ${left.toLocaleString('en')} goods in your store. Spend them: a second Barracks, an Archery Range, upgrades.`;
  if (me.men < foe.men * .7) return `The enemy had ${foe.men} soldiers, you had ${me.men}. Order several at once, so that your Barracks never stands idle.`;
  if (!g.blds.some(b => b.team === 0 && b.d.rng)) return 'Not one tower guarded your town. Two Watchtowers beside the Town Hall shoot at every raid, day and night.';
  if (me.out > foe.out) return 'Send the right soldiers: Spearmen stop riders, riders run down archers, archers wear down Swordsmen. And keep the army together.';
  return 'Your hero is worth ten soldiers: play as your hero in the big fights, and keep your men close behind you.';
}

export class Summary {
  /** h: again(strength) = the same game afresh, mission(number, strength) = open that mission (main.js) */
  constructor(app, h) { this.a = app; this.h = h; this.N = this.res = this.ease = this.next = null; }
  /** A new game begins (setupGame). */
  begin(g) { tally(g); this.N = this.res = this.stars = null; if (g === this.a.game && this.a.multi) this.a.online.link?.on('sum', m => this.take(m)); }
  /** The match is decided: the numbers as they are now, the stars kept at once (the page may be closed before the end screen is up). */
  over(res) {
    const a = this.a, g = a.game, c = a.campaign; if (g.puppet) return; this.N = numbers(g); this.stars = null;
    if (c && res === 'win') { this.stars = starsOf(g); saveStars(c.id, this.stars.filter(s => s[1]).length); }
    if (a.multi) a.online.link?.send({ k: 'sum', t: [pack(this.N[1]), pack(this.N[0])] });
  }
  /** Guest: the host's numbers have come. */
  take(m) { const N = Array.isArray(m?.t) && m.t.length === 2 ? m.t.map(unpack) : []; if (!this.a.game?.puppet || !N[0] || !N[1]) return; this.N = N; if (this.res) this.draw(); }

  show(res) {
    const a = this.a, g = a.game, win = res === 'win', c = a.campaign, on = !!a.multi, d = g.diff, ch = c ? chapterOf(c.id) : 0, last = !!c && c.id === CHAPTERS[ch].from + CHAPTERS[ch].n - 1, more = last && CHAPTERS.findIndex((x, i) => i !== ch && progress(i) < x.n); this.res = res; if (!this.N && !g.puppet) this.over(res);
    $('endT').textContent = win ? (c ? last ? 'STORY COMPLETE' : 'MISSION COMPLETE' : 'VICTORY') : 'DEFEAT'; $('end').classList.toggle('lost', !win); $('endS').textContent = why(g, win, Math.max(1, a.ai?.wave | 0));
    this.next = g.tutorial ? ['Start mission I', () => a.toMission(0)] : win && c && !last ? ['Next mission', () => this.h.mission(c.id + 1, d)] : win && last && more >= 0 ? [`On to: ${CHAPTERS[more].name}`, () => this.h.mission(nextIn(more), d)] : win && !on && d < 2 ? [`Harder: ${DIFF[d + 1].name}`, () => this.h.again(d + 1)] : null;
    this.ease = !win && !on && !g.tutorial && d > 0 ? [`Easier: ${DIFF[d - 1].name}`, () => this.h.again(d - 1)] : null;
    const put = (id, x) => { $(id).classList.toggle('hide', !x); if (x) $(id).textContent = x[0]; }; put('bNext', this.next); if (this.next) $('bNext').append(' ▶'); put('bEase', this.ease);
    $('bReplay').classList.toggle('go', !this.next); if (!on) $('bReplay').textContent = win ? 'Play again' : 'Try again';
    this.draw(); $('end').classList.remove('hide');
  }
  draw() {
    const a = this.a, g = a.game, N = this.N, win = this.res === 'win', box = $('endN'), side = el('div', 'eside'); box.replaceChildren(); if (N) box.append(this.table(g, N));
    if (this.stars) side.append(el('div', 'estars', ...this.stars.map(([t, ok]) => el('div', ok ? 'ok' : '', el('i', '', '★'), t))));
    const [me] = N || []; if (me?.best > 1 && UD[me.who]) { // the best fighter, with a picture
      const p = el('p', 'ehero', el('span', '', el('b', '', 'Hero of the day'), `${UD[me.who].hero ? 'Your ' : ''}${UD[me.who].name}: ${me.best} enemies defeated.`)), url = portrait('u:' + me.who, 0, g.civKeys[0], g.look(0)); if (url) { const i = el('img'); i.src = url; i.alt = ''; p.prepend(i); } side.append(p);
    }
    if (N && !win && !g.pvp && !g.tutorial) side.append(el('p', 'etip', el('b', '', 'Next time'), tip(g, N)));
    if (side.childElementCount) box.append(side); box.classList.toggle('hide', !box.childElementCount);
  }
  /** Both sides next to each other; a row that says nothing in this kind of game is left out, the better number is gold. */
  table(g, N) {
    const [me, foe] = N, eco = N.map(n => n.got > 0 || n.pea > 0), war = g.mode === 'battle', F = g.field, rows = [];
    const sky = g.sky, row = (label, k, both, say = v => v.toLocaleString('en')) => { const v = N.map((n, t) => (both || eco[t] ? k(n, t) : null)); if (v.every(x => !x)) return; rows.push([label, ...v.map((x, t) => [x === null ? '–' : say(x, t), x !== null && v[1 - t] !== null && x > v[1 - t]])]); };
    if (!war) row(sky ? 'Peasants, robots' : 'Peasants', n => n.pea); row('Soldiers', n => n.men, 1); row('Enemies defeated', (n, t) => N[1 - t].out, 1); row('Buildings destroyed', (n, t) => N[1 - t].bld, 1);
    if (war && F) row('Banners held', (n, t) => F.held(t), 1); if (!war) { row('Goods gathered', n => n.got); row('Upgrades', n => n.ups); row('Age', n => n.age + 1, 0, (v, t) => ageNames(g.civKeys[t])[v - 1].replace(' Age', '')); }
    const head = (t, s) => { const i = el('i'); i.style.background = TEAM_CSS[t].map; return el('th', '', i, s, el('small', '', CIVS[g.civKeys[t]]?.name || '')); };
    const T = el('table', '', el('tr', '', el('td', 'etime', clock(g.time)), head(0, 'You'), head(1, g.pvp ? 'Friend' : 'Enemy'))); for (const [l, ...v] of rows) T.append(el('tr', '', el('td', '', l), ...v.map(([s, top]) => el('td', top ? 'top' : '', s)))); return T;
  }
}
