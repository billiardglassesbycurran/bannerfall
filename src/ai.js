// The computer opponent, for each mode. Skirmish and Castle mode: a town that grows, an army that defends it, marches together,
// attacks when it is strong enough and falls back when it is losing. The numbers per difficulty are in data.js (DIFF).
import { BD, TECH, UD, waveSize } from './data.js';
import { clamp, dist } from './util.js';
import { BASES, blocked, N, SIZE, MAP, navCell, walkable, resources, isLand } from './world.js';
import { champTactics } from './champions.js';
import { nearestWalkable, findPath, canReach, pieceAt } from './path.js';

/** The nearest boat-deep water within r of (x, z), or null. */
function waterNear(x, z, r) {
  let best = null, bd = 1e9;
  for (let cz = Math.max(0, z - r | 0); cz <= Math.min(N - 1, z + r | 0); cz++) for (let cx = Math.max(0, x - r | 0); cx <= Math.min(N - 1, x + r | 0); cx++) {
    if (!navCell(cx, cz)) continue; const d = Math.hypot(cx + .5 - x, cz + .5 - z); if (d < bd) { bd = d; best = { x: cx + .5, z: cz + .5 }; }
  }
  return best;
}

// v0.55: on Knight and Warlord every match the enemy follows one of five plans, so no two games open the same way.
// Each plan bends the difficulty's numbers: first / every = times the attack timing, peas = extra villagers, a = times how late it advances an age,
// bar = times how late its first Barracks comes, army = times how many soldiers it keeps, mix = its army, towers = extra towers, raids = riders keep hunting your workers.
export const STYLES = {
  balanced: {},
  rusher: { first: .7, a: 1.1, bar: .6, bold: .8, army: 1.2, share: 1, mix: { inf: .65, arch: .25, cav: .1, siege: 0 }, barracks: 2 },   // foot soldiers at your door early, thin economy
  boomer: { first: 1.5, every: 1.1, peas: 3, a: .82, bar: 1.3, towers: 1, mix: { inf: .3, arch: .25, cav: .3, siege: .15 } },             // big economy, quick ages, a late heavy army
  raider: { first: 1.1, bar: .9, army: .85, mix: { inf: .25, arch: .15, cav: .55, siege: .05 }, raids: 1 },                                // riders, and constant raids on your workers (fewer men: every one of them rides)
  fortress: { first: 1.35, every: 1.15, bar: 1.1, towers: 3, mix: { inf: .3, arch: .45, cav: .05, siege: .2 } },                           // towers, archers and siege
  outpost: { peas: -9, army: .6 },                                                                                                         // (campaign only) holds what it has: a smaller town and army
};
// what each people is best at: it fields more of it (times the plan's mix)
const LEAN = { franks: { cav: 1.6, arch: .8 }, romans: { inf: 1.5, cav: .7, arch: .8 }, chinese: { arch: 1.7, siege: 1.4, inf: .8 }, norse: { inf: 1.5, arch: .7, cav: .8 }, mongols: { cav: 1.8, inf: .7 } };
const RATE = { f: .9, w: .75, g: .65, s: .6 }, KINDS = ['f', 'w', 'g', 's']; // how fast a villager gathers each (as in game.js)
const CAMP = { w: 'lumber', f: 'mill', g: 'mining', s: 'mining' };
const MARCH = 14;   // how far ahead of itself the army sends its men while marching (short hops: nobody searches the whole map for a way)
/** Is b on the same land as a, with no sea between them? (Walls, houses and trees don't count: those can be broken or walked round.) */
const sameLand = (a, b) => pieceAt(isLand, a.x, a.z) === pieceAt(isLand, b.x, b.z);
const near2 = (a, b, r) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2 < r * r;
const mid = l => { let x = 0, z = 0; for (const u of l) { x += u.x; z += u.z; } return { x: x / (l.length || 1), z: z / (l.length || 1) }; };
/** What one fighter is worth in a melee, about 1 for a spearman (square root of hit points times blows: two are worth twice one). */
const might = u => { const d = u.d; if (!(d.dmg > 0) || u.type === 'peasant') return 0; return Math.sqrt(u.hp / 100 * Math.max(1, d.dmg * .5 - (d.pierce ? .5 : 1.5)) / d.cd) * (d.ranged ? 1.25 : 1) * .62 * (u.possessed ? 1.5 : 1); };

export class AI {
  constructor(game, team = 1, style) {
    this.g = game; this.team = team; this.t = 0; this.bands = []; this.scare = []; this.lastPeas = []; this.keep = { f: 0, w: 0, g: 0, s: 0 }; this.want = null;
    this.setStyle(style || (game.diff >= 1 && (game.mode === 'skirmish' || game.mode === 'castle') && !game.mission ? Object.keys(STYLES)[Math.random() * 5 | 0] : 'balanced'));
    this.nextAttack = this.D.first; this.wave = 0; this.nextWave = 75;
  }
  setStyle(k) {
    const S = STYLES[k] || STYLES.balanced, B = this.g.diffD, a = S.a || 1; this.style = STYLES[k] ? k : 'balanced'; this.S = S;
    this.D = { ...B, first: B.first * (S.first || 1), every: B.every * (S.every || 1), peas: [B.peas[0] + (S.peas || 0), B.peas[1], B.peas[2] + (S.peas || 0)], bar: B.bar * (S.bar || 1), a1: B.a1 * a, a2: B.a2 * a, a3: B.a3 * a, bold: B.bold * (S.bold || 1), army: [B.army[0] * (S.army || 1), B.army[1] / (S.army || 1), B.army[2] * Math.min(1, S.army || 1)], share: S.share || B.share, towers: B.towers + (S.towers || 0), mix: S.mix || B.mix };
  }
  /** "Continue": the plans have been read back (save.js); every man finds his band again, and the men sent after the army the band they are to join. */
  resume() {
    this.awake = true; this.setStyle(this.style); const main = this.bands.find(b => b.main);
    for (const b of this.bands) { b.units = (b.units || []).filter(u => u?.alive); for (const u of b.units) u.band = b; if (b.join) b.join = b === main ? null : main; }
    if (this.land) for (const u of this.land.units) u.band = this;
  }
  my(fn) { return this.g.units.filter(u => u.alive && u.team === this.team && !(u.waitT > this.g.time) && (!fn || fn(u))); }
  /** In the middle of a fight, running away, or waiting his turn in front of the one you play as: leave him alone. */
  busy(u) { const T = this.g.time, k = u.task; return u.routed || u.stunT > T || u.waitT > T || (k.type === 'attack' && k.t.alive && k.t.kind === 'unit' && dist(u, k.t) < 14); }
  /** Is the main army out attacking? */
  get attacking() { return this.bands.some(b => b.main); }
  set attacking(v) { if (!v) { for (const b of this.bands) for (const u of b.units) u.band = null; this.bands.length = 0; } }
  get target() { return this.bands.find(b => b.main)?.target; }
  update(dt) {
    if (this.g.over) return; if ((this.pressT = (this.pressT || 0) + dt) > .25) { this.pressT = 0; this.press(); }
    this.t += dt; if (this.t < 1) return; this.t = 0;
    if (!this.awake) { // its first thought. In the middle of a match it takes over from a friend who left: the men heed it, no rush any more, and you get a moment's peace
      this.awake = true; if (this.g.time > 60) { for (const u of this.my()) u.stance = undefined; this.setStyle('balanced'); this.nextAttack = Math.max(this.nextAttack, this.g.time + 90); }
    }
    this.heroTactics();
    if (this.g.mission?.aiOff) { // campaign missions that script the enemy: troops only defend themselves and charge what they see
      for (const u of this.my(u => u.task.type === 'idle' && u.d.acq && !u.routed)) { let t = null, bd = 22; for (const f of this.g.units) if (f.alive && f.team !== this.team && !f.boarded) { const d = dist(f, u); if (d < bd) { bd = d; t = f; } } if (t) this.g.amove(u, t.x, t.z); }
      return;
    }
    if (this.g.mode === 'skirmish' || this.g.mode === 'castle') this.skirmish();
    else if (this.g.mode === 'battle') this.battle();
    else this.survival();
  }

  // ---------- the enemy Commander uses Whirlwind, Earthshaker and Spear Throw too ----------
  heroTactics() {
    const g = this.g, D = this.D; if (!D.feat) return; // Easy: no abilities
    for (const h of this.my(u => u.d.hero)) {
      if (g.time < (h.featT || 0)) continue; const use = k => g.time >= (h.featT || 0) && g.useAbility(h, k) && (h.featT = g.time + D.feat); // (one at a time, and not all the time)
      let close = 0, near = 1e9;
      g.unitsNear(h.x, h.z, 16, o => { if (!o.alive || o.team === this.team || o.d.ship) return; const d = dist(o, h); if (d < 3.2) close++; if (o.d.acq || o.d.hero) near = Math.min(near, d); });
      if (h.d.champ) { champTactics(g, h, use, close, near, h.task.type === 'attack'); continue; } // the power hero of a people
      if (h.d.magic) { // the Wizard: freeze whoever gets close, otherwise burn and shock from range
        if (close >= 2) use('frost');
        if (near < 17 && h.task.type === 'attack') { use('fireball'); use('chain'); }
        continue;
      }
      if (close >= 3) use('spin');
      else if (close >= 1 && h.task.type === 'attack') use('slam');
      if (near > 5 && near < 14 && h.task.type === 'attack') use('spear');
    }
  }

  // ---------- hero view: a fight you can read ----------
  /** Everybody close comes for the one you play as, but only a few press him at a time (data.js DIFF: press). The rest take on his comrades or
   *  circle him with their weapons up and step in by turns; whoever he strikes strikes back. Archers stay well back. Four times a second. */
  press() {
    const g = this.g, T = g.time, P = g.units.find(u => u.possessed && u.alive && u.team !== this.team); if (!P || P.boarded || P.d.ship || P.d.fly) return;
    const lv = g.diff, call = [10, 14, 17][lv], K = this.near || (this.near = []); K.length = 0; let cx = 0, cz = 0;
    g.unitsNear(P.x, P.z, call, e => {
      if (!e.alive || e.team !== this.team || e.boarded || e.routed || e.stunT > T || !e.d.acq || e.d.ship || e.d.god || e.d.cls === 'siege') return;
      const k = e.task, d = dist(e, P); if (d > call || (k.type === 'move' && !(e.waitT > T)) || (k.type === 'attack' && k.t !== P && k.t.alive && k.t.kind === 'unit' && dist(e, k.t) < 7)) return;
      e.pd = d; K.push(e); cx += e.x - P.x; cz += e.z - P.z;
    });
    if (!K.length) return;
    const foot = this.D.press, bows = [1, 2, 4][lv], late = e => e.turnT > T ? 0 : e.restT > T ? 2 : 1; let nf = 0, nb = 0, W = 0;
    K.sort((a, b) => (a.d.hero ? 0 : 1) - (b.d.hero ? 0 : 1) || late(a) - late(b) || a.pd - b.pd);
    for (const e of K) {
      const far = !!e.d.ranged, hit = T - (e.hitT ?? -9) < .5; // (struck: he answers, whoever's turn it is)
      if (e.d.hero || hit || (far ? nb < bows : nf < foot)) {
        far ? nb++ : nf++; if (hit) e.turnT = T + 2.5; else if (!(e.turnT > T)) e.turnT = T + 3 + Math.random() * 3; e.restT = e.turnT + 2.5; e.waitT = 0;
        if (e.task.type !== 'attack' || e.task.t !== P) { g.attack(e, P); e.engT = -9; }
      } else K[W++] = e;
    }
    K.length = W; if (!W) return;
    let n = 0; for (const e of K) { // somebody else to fight close by?
      let o = null, bd = 8; g.unitsNear(e.x, e.z, 8, u => { if (u !== P && u.alive && u.team !== this.team && !u.d.ship && !u.boarded && u.type !== 'peasant') { const d = dist(u, e); if (d < bd) { bd = d; o = u; } } });
      if (o) { e.waitT = 0; g.attack(e, o); } else K[n++] = e;
    }
    K.length = n; if (!n) return;
    // the others stand round him: on Squire in a loose half circle in front, on Warlord on every side
    const a0 = Math.atan2(cx, cz) + Math.sin(T * .3) * .4, wide = [1.1, 1.9, 2.9][lv]; for (const e of K) e.pa = ((Math.atan2(e.x - P.x, e.z - P.z) - a0 + Math.PI * 5) % (Math.PI * 2)) - Math.PI;
    K.sort((a, b) => a.pa - b.pa); const gap = Math.min(wide * 2 / Math.max(1, n - 1), [.42, .6, .8][lv]), row = gap < .3 ? Math.ceil(.3 / gap) : 1;
    K.forEach((e, i) => {
      const a = a0 + (i - (n - 1) / 2) * gap, R = (e.d.ranged ? 8.6 : e.d.horse ? 7.2 : 4.4) + (i % row) * 1.5, x = P.x + Math.sin(a) * R, z = P.z + Math.cos(a) * R, face = Math.atan2(P.x - e.x, P.z - e.z);
      e.waitT = T + .6; e.think = .8; e.engT = T - 1.6; // (engT: weapon up, but the first blow still has to be raised)
      if (Math.hypot(x - e.x, z - e.z) > 1.3 && walkable(x | 0, z | 0)) { if (e.task.type !== 'move' || Math.hypot(e.task.x - x, e.task.z - z) > .8) g.setTask(e, { type: 'move', x, z, face }); }
      else { if (e.task.type !== 'idle') g.setTask(e, { type: 'idle' }); e.faceYaw = face; }
    });
  }

  // ---------- helpers ----------
  findSpot(type, near, rMin = 6, rMax = 24) {
    const s = BD[type].size, g = this.g;
    const ringOK = (cx, cz, n) => { for (let z = cz; z < cz + n; z++) for (let x = cx; x < cx + n; x++) { if (x > cx && x < cx + n - 1 && z > cz && z < cz + n - 1) continue; const v = blocked[z * N + x]; if (v === 4 || v === 3) return false; } return true; };
    for (let r = rMin; r <= rMax; r += 1) for (let a = 0; a < 24; a++) {
      const ang = a / 24 * Math.PI * 2 + r * .7, cx = Math.round(near.x + Math.cos(ang) * r - s / 2), cz = Math.round(near.z + Math.sin(ang) * r - s / 2);
      if (g.canPlace(type, cx, cz) && ringOK(cx - 1, cz - 1, s + 2)) return [cx, cz];
    }
    return null;
  }
  /** Nearest spot on the river bank (to our Town Hall) where a Dock fits. */
  findDockSpot(hall) {
    let best = null, bd = 1e9;
    for (let cz = 4; cz < SIZE - 4; cz++) for (let cx = 4; cx < SIZE - 4; cx++) {
      const d = Math.hypot(cx - hall.x, cz - hall.z); if (d >= bd || d > 70) continue;
      if (this.g.canPlace('dock', cx, cz)) { bd = d; best = [cx, cz]; }
    }
    return best;
  }
  /** Can we pay for it without touching what we're saving up for? */
  can(cost) { const T = this.g.T[this.team]; for (const k in cost) if (cost[k] && (T[k] || 0) - this.keep[k] < cost[k]) return false; return true; }
  /** Put up a building near a place, with the nearest villagers. */
  raise(type, at, rMin, rMax, hands = 2) {
    const spot = this.findSpot(type, at, rMin, rMax); if (!spot) return false;
    const c = { x: spot[0] + BD[type].size / 2, z: spot[1] + BD[type].size / 2 };
    const crew = this.s.peas.filter(u => !u.boarded && u.task.type !== 'build').sort((a, b) => dist(a, c) - dist(b, c)).slice(0, hands);
    const b = crew.length ? this.g.startBuilding(this.team, type, spot[0], spot[1], crew) : null;
    if (b) { this.s.nb[type] = (this.s.nb[type] || 0) + 1; this.s.np[type] = (this.s.np[type] || 0) + 1; } return !!b;
  }
  tryBuild(type, hall, hands) { // (a crowded town builds further out)
    const g = this.g; if (!g.ageOK(this.team, BD[type]) || (BD[type].req && !g.has(this.team, BD[type].req)) || !this.can(BD[type].cost)) return false;
    return this.raise(type, hall, 6, 24, hands) || this.raise(type, hall, 18, 38, hands);
  }
  power(list) { let p = 0; for (const u of list) if (u.alive) p += might(u); return p; }
  /** How much the towers, halls and castles of a side add to a fight at (x, z). */
  guns(team, x, z, r = 12) { let p = 0; for (const b of this.g.blds) if (b.alive && b.built && b.team === team && b.d.atk && Math.hypot(b.x - x, b.z - z) < r + b.size / 2) p += b.type === 'castle' ? 9 : 2 + (b.cargo?.length || 0) / 4; return p; }

  // ---------- skirmish ----------
  /** Once a second: who and what there is. */
  look() {
    const g = this.g, s = { peas: [], mil: [], heroes: [], fleet: [], boats: [], healers: [], foes: [], foePeas: [], blds: [], foeB: [], nb: {}, np: {} };
    for (const u of g.units) {
      if (!u.alive) continue; const d = u.d;
      if (u.team === this.team) (d.ship ? (d.acq ? s.fleet : s.boats) : u.type === 'peasant' ? s.peas : d.hero ? s.heroes : d.heal ? s.healers : s.mil).push(u);
      else if (u.type === 'peasant') s.foePeas.push(u); else if (d.acq && !d.ship) s.foes.push(u);
    }
    for (const b of g.blds) if (b.alive) { if (b.team !== this.team) s.foeB.push(b); else { s.blds.push(b); s.nb[b.type] = (s.nb[b.type] || 0) + 1; if (!b.built) s.np[b.type] = (s.np[b.type] || 0) + 1; } }
    // villagers were killed: nobody works there for a while
    for (const p of this.lastPeas) if (!p.alive) this.scare.push({ x: p.x, z: p.z, until: g.time + 60 });
    this.lastPeas = s.peas; if (this.scare.length) this.scare = this.scare.filter(c => c.until > g.time);
    return this.s = s;
  }
  skirmish() {
    const s = this.look(), hall = s.blds.find(b => b.type === 'hall'); if (!hall) return this.lastStand(s);
    const danger = this.defend(hall, s);
    this.economy(hall, s, danger);
    this.produce(hall, s, danger);
    this.army(hall, s, danger);
    if (this.g.diff >= 1) { this.raid(hall, s); this.scout(hall, s); }
    this.navy(s); if (MAP.sea && this.g.diff >= 1) this.landing(hall, s);
  }
  /** Castle mode, Town Hall lost: everyone who can fight goes for the nearest thing of yours; with nobody left to fight, they give up. */
  lastStand(s) {
    const g = this.g; for (const u of [...s.mil, ...s.heroes]) if (u.task.type === 'idle') { const t = this.nearestThing(u); if (t) g.amove(u, t.x, t.z); }
    if (!s.mil.length && !s.heroes.length && !s.fleet.length && !s.blds.some(b => b.d.trains) && !g.over) { g.toast('The enemy lays down their arms. The day is yours!', 4); g.over = 'win'; g.onEnd('win'); }
  }
  nearestThing(from) { let best = null, bd = 1e9; for (const l of [this.s.foeB, this.s.foes, this.s.foePeas]) { for (const b of l) { const d = dist(b, from); if (d < bd && sameLand(from, b)) { bd = d; best = b; } } if (best) return best; } return best; }

  // ---------- the town ----------
  /** Where to gather: the places closest to one of our drop-offs, away from the enemy. Looked up again every few seconds. */
  sites(hall, s) {
    const g = this.g, n = s.blds.reduce((k, b) => k + (b.built ? 1001 : 1), 0); if (this.siteAt > g.time && this.siteN === n) return this.site; this.siteAt = g.time + 4; this.siteN = n; // (looked at afresh as soon as a building is finished: a camp that has just opened makes its own work near)
    const drops = {}, out = { f: [], w: [], g: [], s: [] }; for (const k of KINDS) drops[k] = s.blds.filter(b => b.built && b.d.drop && (typeof b.d.drop !== 'string' || b.d.drop.includes(k)));
    const guns = s.foeB.filter(b => b.d.atk), far = {}, wk = g.walkFor({ d: {}, team: this.team }); // far = the next vein to open once everything near is used up
    for (const r of resources) {
      const ore = r.rt === 'g' || r.rt === 's', R = ore ? 130 : 72; if (!r.alive || r.fish || Math.abs(r.x - hall.x) > R || Math.abs(r.z - hall.z) > R) continue;
      if (r.animal && r.hp > 0 && !r.farm) continue; // tame animals and fallen game only: a chase through the woods isn't worth it
      let d = 1e9; for (const b of drops[r.rt]) { const e = g.edgeDist(r, b); if (e < d) d = e; }
      if ((d > 45 && !(ore && d < (far[r.rt]?.d || 120))) || guns.some(b => near2(b, r, 16)) || this.scare.some(c => near2(c, r, 14))) continue;
      if (d <= 45) out[r.rt].push({ r, d, n: 0 }); else if (canReach(wk, hall.x, hall.z, r.x, r.z, 2)) far[r.rt] = { r, d, n: 0 };
    }
    for (const k in far) if (!out[k].length) out[k].push(far[k]);
    for (const k of KINDS) { out[k].sort((a, b) => a.d - b.d); if (out[k].length > 60) out[k].length = 60; }
    return this.site = out;
  }
  /** Enemy soldiers in the town, close to this place? */
  unsafe(p) { if (this.g.diff && this.guests) for (const f of this.guests) if (f.alive && near2(f, p, 14)) return true; return false; }
  /** Send a villager to gather rt; false if there's nothing sensible. */
  sendTo(p, rt, hall, s) {
    const g = this.g, L = this.sites(hall, s)[rt], room = rt === 'w' ? 2 : rt === 'f' ? 3 : 7; let best = null, bs = 1e9;
    for (const c of L) { if (!c.r.alive || c.n >= room || (rt === 'f' && c.d > 13) || this.unsafe(c.r)) continue; const v = c.d * 1.5 + dist(p, c.r) * .5 + c.n * 1.5; if (v < bs) { bs = v; best = c; } }
    if (rt === 'f' && !best) {
      const farm = s.blds.find(b => b.built && b.type === 'farm' && (!b.farmer || !b.farmer.alive || b.farmer.task.b !== b) && !this.unsafe(b)); if (farm && g.farm(p, farm)) return true;
      if ((s.np.farm || 0) < 3 && g.afford(this.team, BD.farm.cost)) { // fields lie by the Town Hall or the Mill
        const at = s.blds.filter(b => b.built && (b.type === 'hall' || b.type === 'mill')).sort((a, b) => dist(a, p) - dist(b, p));
        for (const m of at) { const sp = this.findSpot('farm', m, m.size / 2 + 2.5, 13); if (sp && g.startBuilding(this.team, 'farm', sp[0], sp[1], [p])) { s.np.farm = (s.np.farm || 0) + 1; return true; } }
      }
      best = L.find(c => c.r.alive && c.n < 3 && !this.unsafe(c.r));
    }
    if (!best) return false; best.n++; g.gather(p, best.r); return true;
  }
  economy(hall, s, danger) {
    const g = this.g, T = g.T[this.team], D = this.D, time = g.time, peas = s.peas, n = peas.length, castleMode = g.mode === 'castle', nOf = k => s.nb[k] || 0, half = k => s.np[k] || 0;
    const wantPeas = Math.min(D.peas[0] + time / D.peas[1], D.peas[2], g.diff ? 1e9 : Math.max(9, s.foePeas.length * .8 + 3)) | 0; this.wantPeas = wantPeas; // (a Squire's town grows about as fast as yours)
    // ---- the next age (or, in Castle mode, the Castle): save up for it
    const ageKey = ['feudal', 'kingdom', 'castleage'][T.age] || null, queued = ageKey && g.queuedTech(this.team, ageKey);
    const ageAt = castleMode ? [0, 200, 480][T.age] * (1.6 - g.diff * .3) : [D.a1, D.a2, D.a3][T.age] * (g.diff || g.T[1 - this.team].age > T.age ? 1 : 1.7); // (nor is it ahead of you for long)
    const needCastle = T.age >= 3 && !nOf('castle') && (castleMode || time > D.a3 + 300);
    const goal = needCastle ? BD.castle.cost : ageKey && !queued ? TECH[ageKey].cost : null, saving = !!goal && !danger && !(g.diff && T.age && this.power(s.mil) < this.power(s.foes) * .7) && (needCastle || (time > ageAt && n >= [9, 15, 20][T.age])); // (soldiers first while the other side's army is far bigger)
    for (const k of KINDS) this.keep[k] = saving ? goal[k] || 0 : 0;
    if (saving && g.afford(this.team, goal)) { if (!needCastle) g.research(hall, ageKey); else { this.keep = { f: 0, w: 0, g: 0, s: 0 }; this.tryBuild('castle', hall, 5); } }
    // ---- villagers come first: until there are enough, soldiers may not eat up the food for the next one
    const short = n < wantPeas && !danger, hurry = n < 8;
    if (short && hall.queue.length < 2 && T.pop < T.cap && (hurry || T.f - (saving && n >= [11, 18, 26][T.age] ? this.keep.f : 0) >= 50)) g.train(hall, 'peasant');
    if (short && hall.queue.length < 2) this.keep.f += 50;
    // ---- what will the next minute or so cost? Villagers go where it is needed
    const need = { f: 0, w: 0, g: 0, s: 0 }, add = (c, k = 1) => { for (const r in c) need[r] += c[r] * k; };
    add({ f: 50 }, clamp(wantPeas - n, 0, 7)); if (goal && !danger && time > ageAt - 70) add(goal);
    if (T.pop + 14 > T.cap) add({ w: 60 }); const site = this.sites(hall, s), wild = site.f.reduce((a, c) => a + (c.d < 13 ? c.r.amt : 0), 0); if (wild < n * 45) add({ w: 60 }, 2);
    const next = this.nextBuilding(hall, s, danger); if (next) add(BD[next].cost);
    if (this.nextTech) add(TECH[this.nextTech].cost);
    if (s.mil.length < this.wantArmy()) for (const b of s.blds) if (b.built && b.d.trains && b.type !== 'hall' && b.type !== 'dock') { const l = this.choices(b); let w = 0; for (const o of l) w += o[1]; for (const [t, v] of l) add(g.stat(this.team, t).cost, v / (w || 1) * 70 / UD[t].time); }
    if (n < 6) add({ f: 300 }); const st = this.want; this.want = { f: 0, w: 0, g: 0, s: 0 }; let sum = 0;
    for (const k of KINDS) sum += this.want[k] = Math.max(0, need[k] - (T[k] || 0) * .8) / RATE[k];
    if (sum > 0) for (const k of KINDS) this.want[k] /= sum; else this.want = { f: .4, w: .3, g: .2, s: .1 };
    if (st) for (const k of KINDS) this.want[k] = this.want[k] * .4 + st[k] * .6; // (no running back and forth)
    // ---- who does what
    const count = { f: 0, w: 0, g: 0, s: 0 }, idle = [];
    for (const k of KINDS) for (const c of site[k]) c.n = 0;
    for (const p of peas) {
      if (p.boarded) continue; const k = p.task, r = k.type === 'gather' ? k.res : k.type === 'return' ? k.back?.res : null;
      if (r) { count[r.rt]++; const c = site[r.rt].find(c => c.r === r); if (c) c.n++; } else if (k.type === 'farm' || (k.type === 'return' && k.back?.type === 'farm') || (k.type === 'build' && k.b.type === 'farm')) count.f++; else if (k.type === 'idle') idle.push(p);
    }
    const worst = skip => KINDS.filter(k => this.want[k] > .02 && !skip.includes(k)).sort((a, b) => (count[a] / n - this.want[a]) - (count[b] / n - this.want[b]))[0];
    for (const p of idle) { const skip = []; for (let i = 0; i < 4; i++) { const k = worst(skip) || (skip.includes('w') ? null : 'w'); if (!k) break; if (this.sendTo(p, k, hall, s)) { count[k]++; break; } skip.push(k); } }
    if ((this.shiftT = (this.shiftT || 0) + 1) % 7 === 0 && n > 8) { // too many on one thing, too few on another: a few change over
      const gap = k => count[k] / n - this.want[k], over = KINDS.reduce((a, b) => gap(a) > gap(b) ? a : b), under = KINDS.reduce((a, b) => gap(a) < gap(b) ? a : b);
      if (gap(over) > .1 && gap(under) < -.07) { let k = Math.ceil(n * .08); for (const p of peas) { if (!k) break; const t = p.task; if (p.boarded || p.carry || !((t.type === 'gather' && t.res.rt === over) || (over === 'f' && t.type === 'farm'))) continue; const f = t.type === 'farm' ? t.b : null; if (!this.sendTo(p, under, hall, s)) break; if (f && f.farmer === p) f.farmer = null; k--; } }
    }
    // ---- buildings
    if (danger && danger.bad) return;
    let left = 0, sites = 0; for (const b of s.blds) if (!b.built) { sites++; if (!peas.some(p => p.task.type === 'build' && p.task.b === b)) left = b; } // the builder died or was called away: someone else finishes it
    if (left) { const p = peas.filter(u => !u.boarded && u.task.type !== 'build').sort((a, b) => dist(a, left) - dist(b, left))[0]; if (p) g.build(p, left); }
    let roof = 0, inQ = 0, yards = 0; for (const b of s.blds) { if (b.d.pop) roof += b.d.pop; if (b.built && b.d.trains) yards++; inQ += b.queue.length; }
    if (T.pop + Math.max(inQ, yards * 2) + 3 > roof && half('house') < (n > 20 ? 2 : 1) && !(T.cap < roof - half('house') * 10) && g.afford(this.team, BD.house.cost)) this.raise('house', hall, 8, 30, 1); // (T.cap below what the houses hold = the limit is reached)
    if (sites >= (n > 16 ? 3 : 2)) return;
    for (const k of ['w', 'f', 'g', 's']) { // a Lumber Camp by the woods, a Mill by the berries, a Mining Camp by the gold and stone: short walks
      const kind = CAMP[k]; if (half(kind) || nOf(kind) >= 9 || count[k] < (k === 'w' ? 3 : 4) || !this.can(BD[kind].cost)) continue;
      const L = k === 'f' ? site.f.filter(c => !c.r.animal) : site[k], best = L[0]; if (!best || best.d < (k === 'f' ? 5 : 7) || s.blds.filter(b => b.type === kind && L.some(c => near2(c.r, b, 14))).length >= (k === 'w' ? 4 : k === 'f' ? 2 : 3)) continue; // (camps with nothing left around them don't count)
      const rich = L.filter(c => c.d < best.d + 14).map(c => [c, L.reduce((a, o) => a + (near2(o.r, c.r, 6) ? Math.min(o.r.amt, k === 'g' || k === 's' ? 1500 : 200) : 0), 0)]).sort((a, b) => b[1] - b[0].d * 25 - a[1] + a[0].d * 25)[0]; // the thickest stand of trees (or the fullest patch) nearby
      if (rich[1] < 300) continue;
      if (this.raise(kind, rich[0].r, 2, 9, 2)) return;
    }
    if (next && this.can(BD[next].cost)) { if (next === 'tower') this.buildTower(hall, s); else this.tryBuild(next, hall); }
    // ---- mend what the last raid broke (a Squire doesn't: what you broke in one attack is still broken in the next)
    if (g.diff && !danger && T.w > 120 && (this.mendT = (this.mendT || 0) + 1) % 5 === 0) { const b = s.blds.find(b => b.built && !b.d.walk && !b.d.wall && b.hp < b.maxHp * .8); if (b && peas.filter(p => p.task.type === 'repair').length < 2) { const p = peas.filter(u => !u.boarded && (u.task.type === 'gather' || u.task.type === 'idle')).sort((x, y) => dist(x, b) - dist(y, b))[0]; if (p) g.setTask(p, { type: 'repair', b }); } }
    this.research(hall, s, saving);
    if (g.diff >= 1 && nOf('market') > half('market')) { const rich = ['s', 'w', 'f'].find(k => (T[k] || 0) - this.keep[k] > (T.g < 100 ? 350 : 700)), poor = ['f', 'w'].find(k => T[k] < 80); if (rich && T.g < 500) g.trade(this.team, rich, false); else if (poor && T.g > 500) g.trade(this.team, poor, true); }
    if (nOf('dock') > half('dock')) { const dock = s.blds.find(b => b.built && b.type === 'dock'); this.ships(dock, s, T); }
  }
  /** What to build next (null = nothing for now). */
  nextBuilding(hall, s, danger) {
    const g = this.g, T = g.T[this.team], D = this.D, time = g.time, n = s.peas.length, nOf = k => s.nb[k] || 0, mix = this.mix();
    if (!nOf('barracks')) return (time > D.bar && n >= 7) || danger ? 'barracks' : null;
    if (this.S.barracks && nOf('barracks') < this.S.barracks && n >= 8) return 'barracks';
    const yards = nOf('barracks') + nOf('range') + nOf('stable'), room = Math.floor(n / 8); // one yard for every eight villagers can be kept busy
    if (T.age >= 1) {
      const first = mix.cav > mix.arch ? ['stable', 'range'] : ['range', 'stable'];
      for (const k of first) if (!nOf(k) && room > yards - 1 && (k === 'range' ? mix.arch : mix.cav) > .08) return k;
      if ((g.diff || time > 900) && nOf('tower') < Math.min(D.towers, 1 + (time - D.a1) / 150) && s.mil.length >= 4) return 'tower';
      if (!nOf('smith') && s.mil.length >= 7 && g.diff + n / 10 >= 2) return 'smith';
      if (T.age >= 2 && !nOf('workshop') && nOf('range') && (mix.siege > 0 || s.foeB.some(b => b.d.wall || b.type === 'tower')) && g.diff >= 1) return 'workshop';
      if (g.diff >= 1 && !nOf('dock') && !this.noDock && time > (MAP.sea ? 260 : 420) && n >= 14) { if (this.dockSpot === undefined) this.dockSpot = this.findDockSpot(hall); if (!this.dockSpot) this.noDock = true; else return 'dock'; }
      if (g.diff >= 1 && !nOf('market') && n >= 20 && Math.max(T.f, T.w, T.s) > 600) return 'market';
      if (T.age >= 2 && !nOf('temple') && s.mil.length >= 14 && g.diff >= 1) return 'temple';
    }
    if (yards < room && Math.min(T.f, T.w + 60) > 160) { const k = [['barracks', mix.inf], ['range', T.age ? mix.arch : 0], ['stable', T.age ? mix.cav : 0]].sort((a, b) => b[1] / (nOf(b[0]) + 1) - a[1] / (nOf(a[0]) + 1))[0][0]; return k; }
    return null;
  }
  buildTower(hall, s) { // by the gold, and on the road the enemy comes along
    const g = this.g, k = s.nb.tower || 0, mine = this.site.g[0]?.r, R = this.rally(hall), at = k % 3 === 1 && mine ? mine : k % 3 === 2 ? hall : { x: hall.x + (R.x - hall.x) * .75, z: hall.z + (R.z - hall.z) * .75 };
    return this.raise('tower', at, 2, 14, 3);
  }
  /** Upgrades: first the ones the army we have can use. */
  research(hall, s, saving) {
    const g = this.g, T = g.T[this.team]; this.nextTech = null; if (saving) return;
    const you = g.T[1 - this.team].techs.size; let n = T.techs.size; for (const b of s.blds) for (const q of b.queue) if (q.tech) n++; // (a Squire learns about as much as you do; a Knight is an upgrade or two ahead of somebody who doesn't care for them, a Warlord three or four)
    if (n > (g.diff ? you + g.diff * 2 - 1 : Math.max(you, g.time / 500))) return;
    let foot = 0, bows = 0, ride = 0; for (const u of s.mil) u.d.cls === 'cav' ? ride++ : u.d.ranged ? bows++ : foot++; const melee = foot + ride;
    const v = { wheelbarrow: 9, handcart: 7, axe: 5, plough: 4, goldmining: 3, forging: melee, chainmail: melee * .9, fletching: bows * 1.2, veterans: foot * .8, ironcast: melee, plate: melee, bodkin: bows, pikemen: foot * .4, marksmen: bows, chivalry: ride, elite: 5, masonry: 2, guardtower: (s.nb.tower || 0) * 2, champions: foot, paladins: ride, royalbows: bows, blastfurnace: melee, gillnets: s.boats.length, careening: s.fleet.length, watch: 1 };
    let best = null, bb = null, bv = 2.5;
    for (const b of s.blds) if (b.built && (b.type === 'hall' || b.queue.length < 3)) for (const k of g.techsFor(b)) { const x = (v[k] || 0) * (b.type === 'hall' && s.peas.length < this.wantPeas ? .5 : 1); if (x > bv && (TECH[k].age || 0) <= T.age && !TECH[k].toAge) { bv = x; best = k; bb = b; } }
    if (!best) return; this.nextTech = best; if (this.can(TECH[best].cost)) g.research(bb, best);
  }

  // ---------- soldiers ----------
  mix() { // the plan's army, bent toward what our people do best
    if (this.mixC) return this.mixC; const m = { ...this.D.mix }, L = LEAN[this.g.civKeys?.[this.team]] || {}; let t = 0; for (const k in m) t += m[k] *= L[k] || 1; for (const k in m) m[k] /= t; return this.mixC = m;
  }
  /** How many soldiers to keep. A Squire takes its measure from you: a handful against a beginner, up to two for every three of somebody who arms
   *  quickly; and after twenty minutes it slowly grows tired of the war. */
  wantArmy() {
    const A = this.D.army, t = this.g.time, n = (A[0] + t / A[1]) * (this.g.sky && this.g.diff === 1 ? .7 : 1); if (this.g.diff) return Math.min(n, A[2] + Math.max(0, t - 1500) / 40); // (no match drags on for ever)
    const f = this.s.foes.length, q = f / clamp(t / 60 * 4 - 4, 4, 48); return Math.min(Math.max(n, f * clamp((q - .7) * 2.2, .1, .67)), A[2] - clamp((t - 1200) / 60, 0, A[2] - 7));
  }
  /** What a building could train now, each with how much we want it. */
  choices(b) {
    const g = this.g, uq = g.civ[this.team].unique?.type, mix = this.mix(), out = [];
    for (const t of g.trainsFor(b)) { const d = UD[t]; if (d.heal || !g.ageOK(this.team, d)) continue;
      let w = mix[d.cls] || 0; if (d.cls === 'siege') { const w2 = this.s.foeB.reduce((a, o) => a + (o.d.wall ? .01 : o.type === 'tower' || o.type === 'castle' ? .05 : 0), 0); w = Math.min(.3, w + w2 + this.late * .1); }
      if (t === uq) w *= 2.5; else if (d.age >= 2) w *= 1.4; if (g.diff >= 1) w *= this.counterW(t); if (w > 0) out.push([t, w]); }
    return out;
  }
  produce(hall, s, danger) {
    const g = this.g, T = g.T[this.team]; if (T.pop >= T.cap) return;
    let total = s.mil.length; for (const b of s.blds) if (b.type !== 'hall' && b.type !== 'dock') for (const q of b.queue) if (q.type) total++; // (with those in training)
    const most = this.wantArmy() * (danger && g.diff ? 1.25 : 1) + (g.diff ? clamp((T.f + T.w + T.g - 1200) / 60, 0, 25) : 0); // (nor do its stores lie full for long)
    // how far each kind of soldier is behind its share of the army decides what the next one is
    const yards = s.blds.filter(b => b.built && b.d.trains && b.type !== 'hall' && b.type !== 'dock'), share = {}, have = {}; let sum = 0;
    for (const b of yards) for (const [t, w] of this.choices(b)) if (share[t] === undefined) sum += share[t] = w;
    for (const u of s.mil) have[u.type] = (have[u.type] || 0) + 1; for (const b of yards) for (const q of b.queue) if (q.type) have[q.type] = (have[q.type] || 0) + 1;
    const rich = T.f > 500 && T.g > 200, bare = T.g < 60 && T.f > 250, k0 = this.keep; // (bare: no gold to be had, so rather more spearmen and light riders than nobody)
    if (danger) this.keep = { f: 0, w: 0, g: 0, s: 0 };
    for (const b of yards) {
      if (total >= most) break; if (b.queue.length >= (rich ? 4 : 2)) continue;
      if (b.type === 'temple') { if (s.healers.length < 1 + g.diff && !b.queue.length && total >= 12 && this.can(UD.healer.cost)) g.train(b, 'healer'); continue; }
      const l = this.choices(b).map(([t]) => [t, share[t] / sum - (have[t] || 0) / (total + 4) + Math.random() * .08]).sort((x, y) => y[1] - x[1]);
      for (const [t, lack] of l) { if (lack < -.12 && !rich && !danger && !bare) break; if (this.can(g.stat(this.team, t).cost) && g.train(b, t) === 'ok') { have[t] = (have[t] || 0) + 1; total++; break; } }
    }
    this.keep = k0;
  }
  /** Favour units that beat what the player is fielding (spears vs riders, light cavalry vs archers, ...). */
  counterW(t) {
    if (!this.mixT || this.g.time - this.mixT > 10) { // what the player's army is made of, refreshed every 10 s
      const f = this.s.foes, n = f.length || 1, c = { cav: 0, arch: 0, sword: 0, spear: 0, siege: 0, air: 0 };
      for (const u of f) { if (u.d.high) c.air++; else if (u.d.stone) c.siege++; else if (u.d.horse && !u.d.hero) c.cav++; else if (u.d.ranged) c.arch++; else if (u.d.vsHorse) c.spear++; else c.sword++; }
      for (const k in c) c[k] /= n; this.foeMix = c; this.mixT = this.g.time;
    }
    const c = this.foeMix, d = UD[t]; let m = 1;
    if (d.vsHorse) m += c.cav * 3;                                     // spears stop cavalry
    if (d.horse && !d.ranged) m += c.arch * 2.2 + c.siege * 2;         // riders run down archers and catapults
    if (d.ranged && !d.horse) m += c.sword * 1.4 + c.spear * 1.6;       // arrows thin out slow infantry
    if (!d.ranged && !d.horse && !d.vsHorse) m += c.spear * 1.6;        // swordsmen beat spearmen
    if (d.ranged && !d.horse) m -= c.cav * .5;                          // archers fear cavalry
    if (c.air) m *= d.ranged && !d.stone ? 1 + c.air * 4 : 1 - c.air * .6; // only arrows reach a gunship
    return Math.max(.25, m);
  }

  // ---------- the army ----------
  /** The way from our town to theirs (looked up once): where the army gathers and marches. */
  road(hall, s) {
    const e = s.foeB.find(b => b.type === 'hall') || s.foeB[0]; if (!e) return null;
    if (!this.roadP || this.roadTo !== e) { this.roadTo = e; const w = nearestWalkable(hall.x + Math.sign(e.x - hall.x) * 6, hall.z + Math.sign(e.z - hall.z) * 6, 10) || hall; this.roadP = [w, ...findPath(w.x, w.z, e.x, e.z, e.size / 2 + 2, 60000, this.g.walkFor({ d: {}, team: this.team }))]; }
    return this.roadP;
  }
  rally(hall) { // the gathering place: a little way down the road the enemy would come along
    if (this.rallyP && this.rallyH === hall) return this.rallyP; this.rallyH = hall;
    const P = this.road(hall, this.s) || [hall, { x: SIZE / 2, z: SIZE / 2 }]; let left = 19, p = P[0];
    for (let i = 1; i < P.length; i++) { const d = dist(P[i], P[i - 1]); if (d >= left) { p = { x: P[i - 1].x + (P[i].x - P[i - 1].x) * left / d, z: P[i - 1].z + (P[i].z - P[i - 1].z) * left / d }; break; } left -= d; p = P[i]; }
    return this.rallyP = walkable(p.x, p.z) ? p : nearestWalkable(p.x, p.z, 20) || { x: hall.x, z: hall.z + 7 };
  }
  /** Enemies near the town: who, how strong, and what to do about it. Returns null when all is quiet. */
  defend(hall, s) {
    const g = this.g, near = s.foes.filter(f => !f.boarded && (near2(f, hall, 30) || s.blds.some(b => !b.d.wall && near2(b, f, 13 + b.size / 2)))); // (nobody runs to arms for men who are still aboard their ship)
    const guests = near.filter(f => near2(f, hall, 34) || f.task.type === 'attack' || f.possessed || near.length > 2);
    this.guests = guests; if (!guests.length) return this.danger = null;
    let lead = guests[0], bd = 1e9; for (const f of guests) { const d = dist(f, hall); if (d < bd) { bd = d; lead = f; } }
    const home = s.mil.filter(u => !u.band && !u.raider && !u.scout && !u.routed), team = [...home, ...s.heroes.filter(h => !h.band && h.hp > h.maxHp * .25)];
    const pT = this.power(guests), pH = this.power(team), help = this.guns(this.team, lead.x, lead.z), bad = pT > pH + help;
    // too strong to meet in the open? Then fight by the Town Hall, under its arrows, instead of running at them one by one
    const hold = pT > (pH + help) * 1.5 && bd > 15 && pH > 0, post = hold ? { x: hall.x + Math.sign(lead.x - hall.x) * (hall.size / 2 + 2), z: hall.z + Math.sign(lead.z - hall.z) * (hall.size / 2 + 2) } : lead;
    team.sort((a, b) => dist(a, lead) - dist(b, lead)); let sent = 0;
    for (const u of team) {
      if (!this.busy(u) && !(u.d.hero && u.hp < u.maxHp * .4 && bd > 14)) { if (!hold) g.amove(u, lead.x, lead.z); else if (!near2(u, post, 6)) g.moveTo(u, post.x + (Math.random() - .5) * 5, post.z + (Math.random() - .5) * 5); }
      sent += might(u); if (sent > (g.diff ? pT * 2.2 + 2 : pT * 1.2 + .5)) break; // a lone rider doesn't draw out the whole army
    }
    if (bad) for (const b of this.bands) if (!(b.stage === 'fight' && b.target?.type === 'hall' && b.target.hp < b.target.maxHp * .5)) this.goHome(b); // the attack can wait: the town is in trouble
    // villagers: whoever has an enemy at his elbow runs, into the Town Hall while there is room, else to its far side; when the hall itself is attacked, some
    // more go in to shoot from the windows. Everybody else goes on working, where it is safe. (On Squire only those who are hit run: callHelp in game.js)
    if (g.diff) {
      const hot = bad && bd < 18 && pT > 4, run = []; let room = 15 - (hall.cargo?.length || 0);
      for (const p of s.peas) { if (p.boarded) continue; if (p.task.type === 'garrison') { room--; continue; } let c = 1e9; for (const f of guests) { const d = (f.x - p.x) ** 2 + (f.z - p.z) ** 2; if (d < c) c = d; } if (c < 80 || (hot && near2(p, hall, 24))) run.push([p, c]); }
      run.sort((a, b) => a[1] - b[1]); for (const [p, c] of run) if (room-- > 0) g.shelter(p, hall); else if (c < 80 && p.task.type !== 'move') { const k = (hall.size / 2 + 3) / (bd || 1); g.moveTo(p, hall.x + (hall.x - lead.x) * k + Math.random() * 3 - 1.5, hall.z + (hall.z - lead.z) * k + Math.random() * 3 - 1.5); }
    }
    return this.danger = { x: lead.x, z: lead.z, d: bd, pT, pH, bad, n: guests.length };
  }
  goHome(b) { b.stage = 'home'; b.route = null; b.until = this.g.time + 40; }
  /** 0 until minute 20, then up to 1 at minute 35: time to bring the war to an end (everybody marches, siege engines, straight at the Town Hall). */
  get late() { return clamp((this.g.time - 1200) / 900, 0, 1); }
  /** Castle mode: the other side's Castle, while its clock runs. Nothing else counts then. */
  prize(s) { const g = this.g; return g.mode === 'castle' && g.castleHold?.[1 - this.team] > 0 ? s.foeB.find(b => b.type === 'castle' && b.built) : null; }
  /** The player's most exposed building: far from their soldiers and towers, near our army's path. */
  weakSpot(hall, s, from = hall) {
    const K = this.prize(s); if (K && pieceAt(isLand, from.x, from.z) === pieceAt(isLand, K.x, K.z)) return K;
    const g = this.g, end = 4 + this.late * 9, at = nearestWalkable(from.x, from.z, 8) || from; let best = null, bs = 1e9;
    for (const b of s.foeB) if (!b.d.wall && b.type !== 'farm' && sameLand(at, b)) {
      let def = 0; for (const f of s.foes) if (near2(f, b, 14)) def += might(f);
      def += this.guns(b.team, b.x, b.z) * 1.2;
      const sc = def * 2 + Math.hypot(b.x - from.x, b.z - from.z) / 9 - (b.type === 'hall' ? end : b.d.trains || b.type === 'castle' ? 1.5 : 0);
      if (sc < bs) { bs = sc; best = b; }
    }
    return best || s.foeB[0] || this.nearestThing(from);
  }
  /** Gather by the road, attack when the time is right, keep the attack supplied. */
  army(hall, s, danger) {
    const g = this.g, time = g.time, D = this.D, R = this.rally(hall);
    for (const b of this.bands) { b.units = b.units.filter(u => u.alive && u.band === b); if (!b.units.length) b.gone = true; } this.bands = this.bands.filter(b => !b.gone);
    const home = s.mil.filter(u => !u.band && !u.raider && !u.scout && !u.boarded), hero = s.heroes.find(h => !h.band);
    if (!danger) {
      const back = { x: hall.x * 2 - R.x, z: hall.z * 2 - R.z }; // (a Squire splits its guard: half of it stands behind the Town Hall)
      for (const u of home) { const Q = !g.diff && u.id % 2 && walkable(back.x | 0, back.z | 0) ? back : R; if (u.task.type === 'idle' && !this.busy(u) && !near2(u, Q, 8)) g.amove(u, Q.x + (Math.random() - .5) * 8, Q.z + (Math.random() - .5) * 8); }
      if (hero && hero.task.type === 'idle') { const q = hero.hp < hero.maxHp * .5 ? { x: hall.x + 6, z: hall.z + 6 } : R; if (!near2(hero, q, 5)) g.moveTo(hero, q.x + 1.5, q.z + 1.5); } // a wounded hero stays by the hall
      for (const h of s.healers) if (h.task.type === 'idle' && !near2(h, R, 5)) g.moveTo(h, R.x, R.z);
    }
    for (const b of this.bands) this.march(b, hall, s);
    if (danger) return;
    if (!s.foePeas.length && s.foes.length < 4 && time > 300 && this.nextAttack < 1e8 && home.length >= 3 && !this.bands.some(b => b.main)) return void this.launch([...home, ...(hero ? [hero] : [])], this.weakSpot(hall, s)); // they have nobody left to rebuild with: finish it
    const K = this.prize(s); if (K) { if (this.siege !== K) { this.siege = K; this.nextAttack = Math.min(this.nextAttack, time); for (const b of this.bands) if (b.stage !== 'home') { b.target = K; b.route = null; } } this.nextAttack = Math.min(this.nextAttack, time + 30); }
    if (time < this.nextAttack) return;
    const main = this.bands.find(b => b.main && b.stage !== 'home'), P = this.power(home), Q = this.power(s.foes), old = this.bands.some(b => b.stage === 'home');
    if (main) { // send the men trained meanwhile after them, as a group, never one by one
      if (g.diff >= 1 && home.length >= 6 - g.diff && time > (this.sentAt || 0) + 45) { this.sentAt = time; this.band(home, main.target, { main: false, join: main }); }
      return;
    }
    if (old || home.length < 4) return;
    if (g.diff === 0) return this.party(hall, s, home, P, Q);
    const ready = hero && hero.hp > hero.maxHp * .55 && (this.wave >= 1 || g.diff >= 2 || this.S.share), mine = P + (ready ? might(hero) : 0), full = g.T[this.team].pop >= g.T[this.team].cap - 2 && home.length >= 20;
    const wait = time - (this.readyAt || (this.readyAt = time)); // the longer it waits, the bolder it gets
    if (mine < Q * (D.bold - wait / 600) && !full && !K) return;
    this.readyAt = 0; const men = home.filter(u => !this.wantRaiders || !(u.type === 'lightcav' && home.filter(o => o.type === 'lightcav').indexOf(u) < 3)); if (men.length < 4) return;
    if (!full && !K) { const at = this.weakSpot(hall, s); men.sort((a, b) => dist(a, at) - dist(b, at)); men.length = Math.max(4, Math.ceil(men.length * (D.share + (1 - D.share) * this.late))); } // (somebody has to mind the town)
    this.launch(ready ? [...men, hero] : men, this.weakSpot(hall, s)); this.nextAttack = time + D.every;
    g.toast(this.wave === 1 && this.style === 'rusher' ? 'The enemy rushes at you before your walls are up!' : 'The enemy army is marching on you!');
  }
  launch(men, target) { if (++this.wave === 2 && this.style === 'rusher') this.setStyle('balanced'); return this.band(men, target, { main: true }); } // (a rush that was beaten off is over: from then on it builds and arms like anybody else)
  band(units, target, o = {}) { const b = { units: [...units], target, stage: 'march', born: this.g.time, size: units.length, k: 0, ...o }; for (const u of units) u.band = b; this.bands.push(b); return b; }
  /** Squire: a small party, in proportion to what the player has to meet it with, sent at the edge of the town. It turns back after a while.
   *  Somebody who has just lost his army is left alone to recover; only after 35 minutes does everybody come at once, with a warning. */
  party(hall, s, home, P, Q) {
    const g = this.g, time = g.time, all = time > 2100; if (!all && Q < 3 && s.foes.length < 4) { this.nextAttack = time + 45; return; }
    if (all && !this.warned) { this.warned = true; this.nextAttack = time + 90; g.toast('Your scouts report: the enemy is gathering everyone for one great attack!', 6); return; }
    const ask = all ? 1e9 : clamp(Q * (.5 + time / 4500), 3, 4 + time / 90), men = []; let p = 0;
    for (const u of home.sort((a, b) => (a.d.stone ? 1 : 0) - (b.d.stone ? 1 : 0))) { if (p >= ask || (!all && men.length >= home.length * .6)) break; men.push(u); p += might(u); }
    if (men.length < 3) { this.nextAttack = time + 30; return; }
    const hero = s.heroes.find(h => !h.band && h.hp > h.maxHp * .6); if (hero && (all || this.wave >= 3)) men.push(hero);
    let t = null, bs = 1e9; // the outlying buildings; the Town Hall only in the great attack
    for (const b of s.foeB) if (!b.d.wall && (all || b.type !== 'hall') && sameLand(hall, b)) { const v = dist(b, hall) * .12 - (all && b.type === 'hall' ? 40 : 0) + this.guns(b.team, b.x, b.z) * 2; if (v < bs) { bs = v; t = b; } }
    t = this.prize(s) || t; const b = this.launch(men, t || s.foeB[0]); b.stay = all ? 1e9 : 50 + time / 40; this.nextAttack = time + this.D.every; g.toast(all ? 'The whole enemy army is marching on you!' : 'A small enemy war party is on its way to your town.');
  }
  /** Moves one band of men: along the road together, into the fight, and home again when it goes badly. */
  march(b, hall, s) {
    const g = this.g, time = g.time, U = b.units, R = this.rally(hall), tick = b.tick = (b.tick || 0) + 1;
    const foot = U.filter(u => !u.d.horse && !u.d.hero && !u.routed), M = foot.length ? foot : U, A = mid(M); let C = M[0], cd = 1e9; for (const u of M) { const d = (u.x - A.x) ** 2 + (u.z - A.z) ** 2; if (d < cd) { cd = d; C = u; } } // the man in the middle
    const busy = u => this.busy(u);
    if (b.join) { const m = b.join; if (m.gone || m.stage === 'home') { b.join = null; if (m.stage === 'home') return this.goHome(b); b.main = !this.bands.some(o => o.main); } else { b.target = m.target; if (near2(C, mid(m.units), 16)) { for (const u of U) { u.band = m; m.units.push(u); } m.size += U.length; b.units = []; return; } } }
    // ---- going home
    if (b.stage === 'home') {
      if (near2(C, R, 16) || time > b.until) { for (const u of U) { u.band = null; if (!u.routed && u.task.type === 'move') g.setTask(u, { type: 'idle' }); } b.units = []; return; }
      if (tick % 3 === 1) for (const u of U) if (!u.routed) { const away = !this.s.foes.some(f => near2(f, u, 9)); const way = this.hop(b, u, R, away ? 30 : 20); if (this.danger && near2(u, this.danger, 25)) g.amove(u, this.danger.x, this.danger.z); else g.moveTo(u, way.x + (Math.random() - .5) * 4, way.z + (Math.random() - .5) * 4); }
      return;
    }
    // ---- losing? Fall back in time to fight another day
    const near = s.foes.filter(f => near2(f, C, 17)), pN = this.power(near) + this.guns(1 - this.team, C.x, C.z, 11), pU = this.power(U.filter(u => near2(u, C, 26)));
    if (b.stay && b.stage === 'fight' && !b.until) b.until = time + b.stay; // (a Squire's party calls it a day after a while)
    if (g.diff === 0 ? U.length < b.size * .4 || (b.until && time > b.until) : near.length >= 3 && pU < pN * this.D.nerve) { // (a Squire's men don't count heads first: they fight till most have fallen)
      if (b.main) { this.nextAttack = Math.max(this.nextAttack, time + 40); if (this.team === 1 && near.length) g.toast(b.stay < 1e9 ? 'The war party has had enough and goes home.' : 'The enemy falls back to regroup!', 2.5); } return this.goHome(b);
    }
    for (const h of U) if (h.d.hero && h.hp < h.maxHp * .3 && pU < pN * 1.6) { h.band = null; g.moveTo(h, hall.x + 5, hall.z + 5); } // a badly wounded hero leaves the field
    if (!b.target?.alive) { b.target = this.weakSpot(hall, s, C); b.route = null; if (!b.target) return this.goHome(b); }
    const E = b.target, dE = dist(C, E) - (E.size || 1) / 2;
    const foes = near.some(f => f.d.high) && !U.some(u => u.d.ranged) ? near.filter(f => !f.d.high) : near; // (what flies out of everybody's reach holds nobody up)
    if (foes.length) { // enemies: fight them here, together
      b.stage = 'fight'; let f0 = foes[0], fd = 1e9; for (const f of foes) { const d = dist(f, C); if (d < fd) { fd = d; f0 = f; } }
      for (const u of U) if (!busy(u)) { if (u.d.hero && (u.d.magic || u.d.champ && u.d.ranged) && fd < 5) { const l = dist(u, f0) || 1; g.moveTo(u, u.x + (u.x - f0.x) / l * 5, u.z + (u.z - f0.z) / l * 5); } else g.amove(u, f0.x, f0.z); }
      return;
    }
    if (dE < 15) { // at the target: soldiers tear it down, archers cover them
      b.stage = 'fight'; const gun = s.foeB.find(o => o.built && o.d.atk && o !== E && near2(o, C, 14)); // a tower shooting at us goes first
      for (const u of U) if (!busy(u) && !(u.task.type === 'attack' && u.task.t.alive)) { const t = gun && u.d.melee ? gun : E; g.attack(u, t); }
      return;
    }
    // ---- on the march
    b.stage = 'march';
    if (!b.route || b.routeFor !== E || time > b.routeAt + 60) { b.route = [{ x: C.x, z: C.z }, ...findPath(C.x, C.z, E.x, E.z, (E.size || 1) / 2 + 2, 60000, g.walkFor(C))]; b.routeFor = E; b.routeAt = time; b.k = 0; b.at = 0; b.still = 0; }
    const P = b.route; let bi = b.k, bt = 0, bd = 1e9; // where along the road are we?
    for (let i = b.k; i < P.length - 1 && i < b.k + 6; i++) { const q = P[i], r = P[i + 1], dx = r.x - q.x, dz = r.z - q.z, l2 = dx * dx + dz * dz || 1, t = clamp(((C.x - q.x) * dx + (C.z - q.z) * dz) / l2, 0, 1), d = Math.hypot(C.x - q.x - dx * t, C.z - q.z - dz * t); if (d < bd - .01) { bd = d; bi = i; bt = t; } }
    const moved = bi > b.k || bt > (b.at || 0) + .02; b.k = bi; b.at = bt; b.still = moved ? 0 : (b.still || 0) + 1;
    if (bd > 22 || b.still > 25) { b.route = null; if (b.still > 25 && dE < 60) for (const u of U) if (!busy(u)) g.amove(u, E.x, E.z); b.still = 0; return; } // off the road or stuck (a wall?): straight at it, they'll break through
    const straggle = U.filter(u => !u.routed && !near2(u, C, u.d.stone ? 26 : 15)).length / U.length; b.waited = straggle > .3 && (b.waited || 0) < 14 ? (b.waited || 0) + 1 : straggle > .3 ? b.waited : 0; const wait = straggle > .3 && b.waited < 14;
    if (tick % 3 !== 1 && !U.some(u => u.task.type === 'idle' && !busy(u))) return;
    // the point a little further along the road, and the line of men around it
    let left = wait ? 2 : MARCH, i = bi, x = P[bi].x + ((P[bi + 1] || P[bi]).x - P[bi].x) * bt, z = P[bi].z + ((P[bi + 1] || P[bi]).z - P[bi].z) * bt, dx = 0, dz = 1;
    while (i < P.length - 1) { const l = Math.hypot(P[i + 1].x - x, P[i + 1].z - z); if (l > .01) { dx = (P[i + 1].x - x) / l; dz = (P[i + 1].z - z) / l; } if (l >= left) { x += dx * left; z += dz * left; break; } left -= l; x = P[i + 1].x; z = P[i + 1].z; i++; }
    this.line(U.filter(u => !busy(u)), x, z, dx, dz, g.walkFor(C));
  }
  /** One step of a way home for a man: straight when that's possible, else along the road he came by. */
  hop(b, u, to, r) { if (near2(u, to, r)) return to; const P = this.roadP; if (!P) return to; let k = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const d = dist(P[i], u); if (d < bd) { bd = d; k = i; } } let left = r; while (k > 0 && left > 0) { left -= dist(P[k], P[k - 1]); k--; } return P[k]; }
  /** A battle line round (x, z) facing (dx, dz): infantry in front, archers behind, siege at the back, riders on the wings, the hero in the second row. */
  line(men, x, z, dx, dz, walk) {
    const g = this.g, px = -dz, pz = dx, rows = [[], [], [], [], []]; for (const u of men) rows[u.d.hero ? 4 : u.d.stone || u.d.cannon || (u.d.hover && u.d.pulse) ? 2 : u.d.horse || u.type === 'skimmer' ? 3 : u.d.ranged && !u.d.flame && u.type !== 'ironclad' ? 1 : 0].push(u);
    const put = (u, side, back) => { let tx = x + px * side - dx * back, tz = z + pz * side - dz * back; if (!walk(tx | 0, tz | 0)) { tx = x - dx * back * .5 + (Math.random() - .5) * 2; tz = z - dz * back * .5 + (Math.random() - .5) * 2; if (!walk(tx | 0, tz | 0)) { tx = x; tz = z; } } g.amove(u, tx, tz); };
    [[0, 1.3], [4, 1.3], [9, 2.4]].forEach(([back, gap], r) => { const L = rows[r], w = Math.max(5, Math.ceil(L.length / 2)); L.sort((a, b) => (a.x - b.x) * px + (a.z - b.z) * pz); L.forEach((u, i) => put(u, (i % w - (Math.min(w, L.length) - 1) / 2) * gap, back + (i / w | 0) * 1.4)); });
    const wing = Math.max(3, Math.ceil(rows[0].length / 2)) * .65 + 2; rows[3].forEach((u, i) => put(u, (i % 2 ? -1 : 1) * (wing + (i >> 1) * 1.4), 1)); rows[4].forEach((u, i) => put(u, i * 2, u.d.ranged ? 6 : 2.4));
  }

  // ---------- raids, scouts, ships ----------
  /** Fast riders hit the player's woodcutters and miners, then run before soldiers arrive. */
  raid(hall, s) {
    const g = this.g, time = g.time, raider = u => u.type === 'lightcav' || u.type === 'skimmer' || u.type === 'horsearcher' || (this.S.raids && u.d.horse);
    this.wantRaiders = this.nextAttack < 1e8 && time > 240;
    const R = s.mil.filter(u => u.raider);
    if (R.length) {
      const L = R[0], prey = this.prey?.alive && !this.prey.boarded ? this.prey : (this.prey = this.softPeasant(L, s)), there = prey && near2(L, prey, 24);
      if (there && !this.raidEnd) this.raidEnd = time + 28 + g.diff * 4; // (the clock starts when they arrive, not when they set out)
      const foes = s.foes.filter(f => near2(f, L, 13)), caught = this.power(foes) + this.guns(1 - this.team, L.x, L.z, 8) > this.power(R) * .8;
      if (!prey || caught || (this.raidEnd && time > this.raidEnd) || time > this.raidOut + 150 || R.length < 2) { for (const u of R) { u.raider = false; g.moveTo(u, hall.x + 6, hall.z + 6); } this.nextRaid = time + (this.S.raids ? 50 : 110) - g.diff * 10; return; }
      for (const u of R) if (u.hp < u.maxHp * .35) { u.raider = false; g.moveTo(u, hall.x + 6, hall.z + 6); } else if (u.task.type === 'idle' || (u.task.type === 'attack' && (!u.task.t.alive || u.task.t.kind === 'bld')) || (there && u.task.type === 'move')) { let p = prey, bd = 14; if (there) for (const o of s.foePeas) { const d = dist(o, u); if (d < bd && !o.boarded) { bd = d; p = o; } } g.attack(u, p); }
      return;
    }
    if (!this.wantRaiders || this.danger || time < (this.nextRaid ?? (this.S.raids ? 260 : 330))) return;
    const fast = s.mil.filter(u => raider(u) && !u.scout && !u.band && u.hp > u.maxHp * .7);
    if (fast.length < 3) { this.nextRaid = time + 15; return; }
    const group = fast.slice(0, this.S.raids ? 4 + g.diff * 2 : 2 + g.diff), first = this.softPeasant(group[0], s);
    if (!first) { this.nextRaid = time + 40; return; }
    for (const u of group) { u.raider = true; g.attack(u, first); } this.prey = first; this.raidEnd = 0; this.raidOut = time;
  }
  /** A player peasant working far from any soldier or tower. */
  softPeasant(from, s) {
    let best = null, bs = 1e9;
    for (const p of s.foePeas) if (!p.boarded && sameLand(from, p)) {
      let guard = 0; for (const f of s.foes) if (near2(f, p, 12)) guard++; for (const b of s.foeB) if (b.built && b.d.atk && near2(b, p, 11)) guard += 3;
      const sc = guard * 25 + dist(p, from) * .3; if (sc < bs) { bs = sc; best = p; }
    }
    return best;
  }
  /** Send one rider round the player's town early on, to see what they're building. */
  scout(hall, s) {
    const g = this.g, r = s.mil.find(u => u.scout);
    if (r) { if (r.task.type === 'idle') { const wp = this.scoutPath?.shift(); if (wp) g.moveTo(r, wp.x, wp.z); else { r.scout = false; g.moveTo(r, hall.x, hall.z); } } return; }
    if (this.scouted || this.nextAttack > 1e8) return;
    const q = s.mil.find(u => u.d.horse && !u.d.ranged && !u.band && !u.raider); if (!q) return;
    const e = s.foeB.find(b => b.type === 'hall'); if (!e) return;
    this.scouted = true; q.scout = true;
    this.scoutPath = [0, 1, 2, 3, 4].map(i => { const a = Math.atan2(hall.z - e.z, hall.x - e.x) + (i - 2) * .9; return { x: clamp(e.x + Math.cos(a) * 24, 8, SIZE - 8), z: clamp(e.z + Math.sin(a) * 24, 8, SIZE - 8) }; });
  }
  ships(dock, s, T) {
    const g = this.g; if (dock.queue.length || T.pop >= T.cap || this.danger) return;
    if (MAP.sea && g.diff >= 1 && g.time > 420 && s.mil.length >= 10 && !s.boats.some(u => u.d.carry)) { const k = T.age >= 2 && g.diff === 2 ? 'cog' : 'transport'; if (this.can(UD[k].cost)) g.train(dock, k); return; } // first a ship to carry soldiers
    const nf = s.boats.filter(u => u.type === 'fishboat').length, nw = s.fleet.length;
    if (nf < 2 + g.diff && this.can(UD.fishboat.cost)) g.train(dock, 'fishboat');
    else if (nw < g.diff + (MAP.sea ? 4 : 0) && this.can({ w: 150, g: 100 })) { const r = Math.random(); g.train(dock, T.age >= 2 && T.g > 160 && r < .45 ? 'galleon' : T.age >= 1 && r > .7 ? 'fireship' : 'warship'); } // a mixed fleet
  }
  /** Inland Sea: a shipload of soldiers is put ashore by the player's town, away from the towers, while the fleet keeps the ships there busy. */
  landing(hall, s) {
    const g = this.g, time = g.time, L = this.land;
    if (L) {
      const S = L.ship, on = S.alive ? S.cargo.length : 0; L.units = L.units.filter(u => u.alive);
      if (!S.alive || !L.units.length || (L.stage === 'board' && this.danger?.bad)) { if (S.alive && on) g.unloadAt(S, S.x, S.z); for (const u of L.units) { u.band = null; if (u.task.type === 'board') g.setTask(u, { type: 'idle' }); } this.land = null; return; }
      if (L.stage === 'board') {
        const late = L.units.filter(u => !u.boarded); if (late.length && S.task.type === 'idle' && time > (L.call || 0)) { L.call = time + 12; g.fetch(S, late); } // she comes to the beach where they stand
        for (const u of late) if (u.task.type === 'idle') g.setTask(u, { type: 'board', ship: S });
        if (!late.length || time > L.t0 + 50) {
          for (const u of late) { u.band = null; g.setTask(u, { type: 'idle' }); } L.units = L.units.filter(u => u.boarded); if (L.units.length < 4) { if (on) g.unloadAt(S, S.x, S.z); for (const u of L.units) u.band = null; this.land = null; return; }
          L.stage = 'sail'; g.setTask(S, { type: 'unload', x: L.at.x, z: L.at.z }); this.navyT = 0;
        }
      } else if (!on) { // ashore: from here they are a band like any other
        const near = Math.hypot(S.x - L.at.x, S.z - L.at.z) < 12; for (const u of L.units) u.band = null; if (near) { g.toast('Enemies are landing on your shore!'); this.band(L.units, this.weakSpot(hall, s, L.at)); } g.moveTo(S, L.from.x, L.from.z); this.land = null;
      } else if (S.task.type === 'idle') { if (time > L.t0 + 200) g.unloadAt(S, S.x, S.z); else g.setTask(S, { type: 'unload', x: L.at.x, z: L.at.z }); }
      return;
    }
    if (time < (this.nextLand || 540) || this.danger || this.nextAttack > 1e8) return; const ship = s.boats.find(u => u.d.carry && u.task.type === 'idle' && !u.cargo.length); if (!ship) return;
    const men = s.mil.filter(u => !u.band && !u.raider && !u.scout && !u.boarded && !u.d.stone && u.hp > u.maxHp * .6); this.nextLand = time + 20; if (men.length < 9 + g.diff * 2) return;
    const at = this.beach(s); if (!at) { this.nextLand = 1e9; return; } men.sort((a, b) => dist(a, ship) - dist(b, ship)); men.length = Math.min(men.length, ship.d.carry, 6 + g.diff * 2 + (time / 300 | 0));
    for (const u of men) { u.band = this; g.setTask(u, { type: 'board', ship }); } this.land = { ship, units: men, at, from: { x: ship.x, z: ship.z }, stage: 'board', t0: time }; this.nextLand = time + 240 - g.diff * 40;
  }
  /** A stretch of shore near the player's town, out of reach of their towers, from where one can walk to it. */
  beach(s) {
    const e = s.foeB.find(b => b.type === 'hall') || s.foeB[0]; if (!e) return null; let best = null, bs = 1e9;
    for (let z = Math.max(3, e.z - 62 | 0); z < Math.min(SIZE - 3, e.z + 62); z += 3) for (let x = Math.max(3, e.x - 62 | 0); x < Math.min(SIZE - 3, e.x + 62); x += 3) {
      const d = Math.hypot(x - e.x, z - e.z); if (d < 20 || !navCell(x, z) || !nearestWalkable(x, z, 4)) continue; const v = d + this.guns(1 - this.team, x, z, 13) * 8 + Math.random() * 10; if (v < bs) { bs = v; best = { x: x + .5, z: z + .5 }; }
    }
    if (!best) return null; const a = nearestWalkable(best.x, best.z, 4), P = findPath(a.x, a.z, e.x, e.z, e.size / 2 + 2, 30000), q = P[P.length - 1]; return q && Math.hypot(q.x - e.x, q.z - e.z) < e.size / 2 + 5 ? best : null; // (not on an island)
  }
  /** Warships go raiding: off to the enemy shore nearest them (docks, ships, buildings by the water) to shoot it up. */
  navy(s) {
    const g = this.g, ships = s.fleet.filter(u => u.task.type === 'idle');
    if (ships.length < (MAP.sea ? 3 : 4) || g.time < (this.navyT || 0) || this.nextAttack > 1e8) return;
    this.navyT = g.time + 45;
    const s0 = ships[0]; let best = null, bd = 1e9;
    for (const t of [...g.blds, ...g.units]) { // their docks and ships first
      if (!t.alive || t.team === this.team || !(t.d.ship || t.d.dock)) continue;
      const d = Math.hypot(t.x - s0.x, t.z - s0.z); if (d >= bd) continue;
      const w = waterNear(t.x, t.z, 8); if (w) { bd = d; best = w; }
    }
    const eh = s.foeB.find(b => b.type === 'hall');
    if (!best && eh) best = waterNear(eh.x, eh.z, 45); // otherwise sail as close to their town as the water goes and shoot what's in reach
    if (best) g.formation(ships, best.x, best.z, true); // (every ship gets her own berth)
  }

  // ---------- battle: real tactics ----------
  // Infantry hold a line and advance on the banners, archers stay behind the line, cavalry ride around the flank to
  // hit the enemy's archers, siege stays at the back, the Commander rides just behind the line to inspire it.
  battle() {
    const g = this.g, F = g.field, mine = this.my(u => u.d.acq && !u.d.ship), foes = g.units.filter(u => u.alive && u.team !== this.team && u.d.acq && !u.d.ship);
    if (!mine.length || !foes.length) return;
    const ctr = l => ({ x: l.reduce((s, u) => s + u.x, 0) / l.length, z: l.reduce((s, u) => s + u.z, 0) / l.length });
    const C = ctr(mine), near = (p, l) => { let b = null, bd = 1e9; for (const u of l) { const d = dist(u, p); if (d < bd) { bd = d; b = u; } } return b; };
    if (!this.engaged && (foes.some(f => dist(f, C) < 26) || g.time > 40)) { this.engaged = true; g.toast('The enemy advances!'); }
    const busy = u => this.busy(u);
    if (!this.engaged) return;
    if ((this.tick = (this.tick || 0) + 1) % 4) { for (const u of mine) if (u.task.type === 'idle' && !u.routed) { const f = near(u, foes); if (f && dist(f, u) < 25) g.amove(u, f.x, f.z); } return; }
    const role = u => u.d.hero ? 'hero' : u.d.stone ? 'siege' : u.d.horse ? 'cav' : u.d.ranged ? 'ranged' : 'melee';
    const R = { melee: [], ranged: [], cav: [], siege: [], hero: [] }; for (const u of mine) R[role(u)].push(u);
    const M = R.melee.length ? ctr(R.melee) : C;
    let obj = ctr(foes);
    if (F) { const want = F.flags.filter(f => f.own !== this.team).sort((a, b) => dist(a, M) - dist(b, M))[0]; if (want) obj = want; }
    const nf = near(M, foes); if (nf && dist(nf, M) < 20) obj = nf; // the enemy is close: fight them, not the flag
    let dx = obj.x - M.x, dz = obj.z - M.z; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; const px = -dz, pz = dx;
    const step = Math.min(10, L), fx = M.x + dx * step, fz = M.z + dz * step;
    const line = (list, back) => {
      const free = list.filter(u => !busy(u)).sort((a, b) => ((a.x - M.x) * px + (a.z - M.z) * pz) - ((b.x - M.x) * px + (b.z - M.z) * pz));
      const per = Math.max(8, Math.ceil(free.length / 2));
      free.forEach((u, i) => { const c = i % per - (Math.min(per, free.length) - 1) / 2, r = i / per | 0; g.amove(u, fx + px * c * 1.25 - dx * (back + r * 1.4), fz + pz * c * 1.25 - dz * (back + r * 1.4)); });
    };
    line(R.melee, 0); line(R.ranged, 4.5); line(R.siege, 10);
    for (const h of R.hero) if (!busy(h)) g.amove(h, fx - dx * 2.5, fz - dz * 2.5);
    // cavalry: go around the side and hunt archers (on Easy they just charge in)
    const archers = foes.filter(f => f.d.ranged && !f.d.horse);
    const side = this.flankSide || (this.flankSide = Math.random() < .5 ? 1 : -1);
    for (const u of R.cav) {
      if (busy(u)) continue;
      if (!archers.length || g.diff === 0) { const f = near(u, foes); g.amove(u, f.x, f.z); continue; }
      const A = ctr(archers), wx = A.x + px * side * 13 - dx * 4, wz = A.z + pz * side * 13 - dz * 4;
      if (dist(u, A) > 11 && Math.hypot(u.x - wx, u.z - wz) > 5) g.moveTo(u, wx, wz); else g.attack(u, near(u, archers));
    }
  }

  // ---------- survival: waves ----------
  attackTarget(from) {
    const g = this.g; let best = null, bd = 1e9;
    for (const b of g.blds) if (b.alive && b.team !== this.team) { const d = dist(b, from); if (d < bd && sameLand(from, b)) { bd = d; best = b; } }
    if (!best) for (const u of g.units) if (u.alive && u.team !== this.team) { const d = dist(u, from); if (d < bd && sameLand(from, u)) { bd = d; best = u; } }
    return best;
  }
  survival() {
    const g = this.g;
    if (this.wave < 10 && g.time >= this.nextWave) {
      this.wave++; this.nextWave = g.time + 70 + this.wave * 4;
      const n = waveSize(g.diff, this.wave), w = Math.max(6, Math.ceil(Math.sqrt(n * 1.6))), B = BASES[1], A = BASES[0];
      const S = nearestWalkable(B.x + (A.x - B.x) * .35, B.z + (A.z - B.z) * .35, 12) || B; // waves start part-way over (the map is big)
      for (let i = 0; i < n; i++) {
        const r = Math.random(); let type = 'sword';
        if (this.wave >= 2 && r < .3) type = 'spear'; if (this.wave >= 3 && r > .62) type = r > .75 ? 'crossbow' : 'archer';
        if (this.wave >= 4 && r > .82) type = r > .9 ? 'lightcav' : 'horsearcher'; if (this.wave >= 6 && r > .92) type = 'knight';
        if (this.wave >= 5 && i < this.wave - 4 && i < 3) type = g.civ[this.team].unique.type;
        if (this.wave >= 7 && i === n - 1) type = 'catapult';
        const u = g.spawnUnit(this.team, type, S.x + (i % w - w / 2) * 1.1, S.z + Math.floor(i / w) * 1.1);
        const t = this.attackTarget(u); if (t) g.amove(u, t.x, t.z);
      }
      if (this.wave === 5 || this.wave === 10) { const h = g.spawnUnit(this.team, g.heroType(this.team), B.x, B.z - 2); const t = this.attackTarget(h); if (t) g.amove(h, t.x, t.z); }
      g.recount();
      g.big(this.wave === 10 ? 'The last wave' : `Wave ${this.wave} of 10`, { sub: this.wave === 10 ? 'Everything they have left is coming. Hold the line!' : this.wave === 5 ? 'Their hero leads them.' : 'Raiders are marching on your town.', kind: 'bad', pic: this.wave % 5 ? null : 'u:' + g.heroType(this.team), team: 1, sfx: 'horn' });
      if (this.wave === 10) g.wavesDone = true;
    }
    for (const u of this.my(u => u.task.type === 'idle')) { const t = this.attackTarget(u); if (t) g.amove(u, t.x, t.z); }
    if (g.wavesDone) g.checkEnd();
  }
}
