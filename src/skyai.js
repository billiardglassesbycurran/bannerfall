// The computer as commander of the Skyborn (Skyfall mode). Its army fights as every other army does (ai.js: bands that march together, defend,
// raid and fall back); only the camp behind it is run in another way: robots, Reactors, buildings called down from the sky.
import { AI } from './ai.js';
import { BD, TECH, UD } from './data.js';
import { resources } from './world.js';
import { clamp, dist } from './util.js';

/** How much of each kind it wants, before it looks at who it is up against. */
const LIKE = { trooper: .5, scorcher: .24, skimmer: .2, ironclad: .42, hovertank: .22, gunship: .26 };
/** What is worth researching first. */
const WORTH = { drills: 3, overcharge: 3, coils: 2.6, plates: 2.6, suits: 2.2, drills2: 2, coils2: 2.4, plates2: 2.4, sights: 1.8, thrusters: 1.2, fastdrop: .8, hulls: .7 };

export class SkyAI extends AI {
  constructor(game, team = 1) { super(game, team, 'balanced'); }
  skirmish() { const h = this.g.blds.find(b => b.alive && b.team === this.team && b.type === 'hall'); if (!h || h.built) super.skirmish(); } // (still in the air)
  wantArmy() { return super.wantArmy() * [.5, .28 + Math.min(.36, this.g.time / 8000), .62][this.g.diff] + (this.extra || 0); } // (few, but dear; extra = a mission wants more of them)
  /** Ore, the nearest to a drop-off first; looked up again every few seconds. */
  ore(hall, s) {
    const g = this.g, n = s.blds.reduce((k, b) => k + (b.built ? 101 : 1), 0); if (this.oreAt > g.time && this.oreN === n) return this.oreL; this.oreAt = g.time + 4; this.oreN = n;
    const drops = s.blds.filter(b => b.built && b.d.drop), guns = s.foeB.filter(b => b.d.atk), out = [];
    for (const r of resources) {
      if (!r.alive || (r.rt !== 'g' && r.rt !== 's') || Math.abs(r.x - hall.x) > 95 || Math.abs(r.z - hall.z) > 95 || guns.some(b => Math.hypot(b.x - r.x, b.z - r.z) < 17) || this.scare.some(c => Math.hypot(c.x - r.x, c.z - r.z) < 14)) continue;
      let d = 1e9; for (const b of drops) d = Math.min(d, g.edgeDist(r, b)); out.push({ r, d, n: 0 });
    }
    out.sort((a, b) => a.d - b.d); if (out.length > 40) out.length = 40; return this.oreL = out;
  }
  /** Call a building down near a place. */
  call(type, at, rMin, rMax) {
    const g = this.g, s = this.s; if (!g.ageOK(this.team, BD[type]) || (BD[type].req && !g.has(this.team, BD[type].req)) || !this.can(BD[type].cost)) return false;
    const spot = this.findSpot(type, at, rMin, rMax), b = spot && g.startBuilding(this.team, type, spot[0], spot[1], []);
    if (b) { s.nb[type] = (s.nb[type] || 0) + 1; s.np[type] = (s.np[type] || 0) + 1; s.blds.push(b); } return !!b;
  }
  economy(hall, s, danger) {
    const g = this.g, T = g.T[this.team], D = this.D, lv = g.diff, time = g.time, peas = s.peas.filter(p => !p.boarded), n = s.peas.length, nOf = k => s.nb[k] || 0, half = k => s.np[k] || 0;
    const want = this.wantPeas = Math.min([3, 4, 5][lv] + time / [75, 58, 38][lv], [8, 11, 17][lv]) | 0;
    // ---- the next step up: save for it, but never without anybody on guard
    const key = ['foothold', 'fullpower'][T.age], going = key && g.queuedTech(this.team, key), at = [D.a1 * 1.05, D.a2 * 1.35][T.age] * (lv || g.T[1 - this.team].age > T.age ? 1 : 1.6);
    const saving = !!key && !going && !danger && time > at * .85 && n >= [4, 7][T.age] && nOf('dropbay') > half('dropbay') && !(lv && T.age && this.power(s.mil) < this.power(s.foes) * .7);
    for (const k of ['f', 'g', 'w', 's']) this.keep[k] = saving ? TECH[key].cost[k] || 0 : 0;
    if (saving && g.afford(this.team, TECH[key].cost)) { g.research(hall, key); this.keep.f = this.keep.g = 0; }
    if (n < want && !danger?.bad && hall.queue.length < 2 && T.pop < T.cap && T.f - (n >= 6 ? this.keep.f : 0) >= 50) g.train(hall, 'peasant');
    // ---- who digs where
    const L = this.ore(hall, s); for (const c of L) c.n = 0; const idle = [];
    for (const p of peas) { const k = p.task, r = k.type === 'gather' ? k.res : k.type === 'return' ? k.back?.res : null; if (r) { const c = L.find(c => c.r === r); if (c) c.n++; } else if (k.type === 'idle') idle.push(p); }
    for (const p of idle) {
      let best = null, bs = 1e9; for (const c of L) { if (!c.r.alive || c.n >= 5 || this.unsafe(c.r) || !g.reaches(p, c.r)) continue; const v = c.d * 1.6 + dist(p, c.r) * .4 + c.n * 1.5 + (c.r.rt === 's' ? 2 : 0); if (v < bs) { bs = v; best = c; } }
      if (best) { best.n++; g.gather(p, best.r); }
    }
    if (danger && danger.bad) return;
    // ---- what comes down next
    const coming = s.blds.reduce((k, b) => k + !b.built, 0), out = { x: hall.x + (hall.x - 128) * .08, z: hall.z + (hall.z - 128) * .08 }; let room = 0, inQ = 0, yards = 0; // (out: the side away from the enemy)
    for (const b of s.blds) { room += b.d.pop || 0; if (b.built && b.d.trains) yards++; for (const q of b.queue) if (q.type) inQ += UD[q.type].pop || 1; }
    const flow = 1 + time / 75, cells = nOf('reactor');
    if (half('reactor') < (lv ? 2 : 1) && cells < BD.reactor.max && (T.pop + inQ + yards * 2 + 2 > room || cells < Math.min(flow, [4, 5, 7][lv])) && g.afford(this.team, BD.reactor.cost) && this.call('reactor', out, 6, 26)) return;
    if (coming >= (lv ? 3 : 2)) return;
    if (!nOf('dropbay')) { if (time > D.bar * .55 || danger) { this.keep.g = Math.max(this.keep.g, 0); this.call('dropbay', this.rally(hall), 2, 16) || this.call('dropbay', hall, 7, 26); } return; }
    if (!half('silo') && nOf('silo') < BD.silo.max && n >= 4) { // a Silo by the vein that is worth the most and lies too far off
      const far = L.filter(c => c.d > 9 && c.d < 60 && c.r.amt > 200).map(c => [c, L.reduce((a, o) => a + (dist(o.r, c.r) < 7 ? Math.min(o.r.amt, 1500) : 0), 0) - c.d * 30]).sort((a, b) => b[1] - a[1])[0], close = L.reduce((a, c) => a + (c.d <= 9 ? c.r.amt : 0), 0);
      if (far && (close < n * 260 || n > 9 + nOf('silo') * 5)) { const c = far[0].r; if (this.can(BD.silo.cost)) { if (this.call('silo', c, 2, 8)) return; if (!this.scoutT || time > this.scoutT) { this.scoutT = time + 25; const p = peas.sort((a, b) => dist(a, c) - dist(b, c))[0]; if (p) g.gather(p, c); } } } // (too far from everybody: send a robot ahead to guide it down)
    }
    if (T.age >= 1) {
      if (!nOf('hoverbay') && this.can(BD.hoverbay.cost)) { this.call('hoverbay', hall, 7, 28); return; }
      if (!nOf('lab') && s.mil.length >= 5 && lv + n / 8 >= 1.5 && this.can(BD.lab.cost)) { this.call('lab', out, 6, 28); return; }
      const guns = nOf('sentry'); if (guns < Math.min(D.towers - .5 + (time - D.a1) / [900, 700, 240][lv], [1, 2, 6][lv]) && s.mil.length >= 3 && this.can(BD.sentry.cost)) { const at = guns % 2 ? s.blds.find(b => b.type === 'silo' && b.built) || hall : this.rally(hall); if (this.call('sentry', at, 2, 12)) return; }
    }
    if (yards - 1 < Math.min(n / 5, [2, 3, 5][lv]) && T.g > 380 + this.keep.g) this.call(T.age >= 1 && nOf('hoverbay') < nOf('dropbay') ? 'hoverbay' : 'dropbay', hall, 8, 32);
    // ---- mend what is broken, and learn something new
    if (lv && !danger && T.g > 120 && (this.mendT = (this.mendT || 0) + 1) % 5 === 0) { const b = s.blds.find(b => b.built && b.hp < b.maxHp * .8), p = b && peas.filter(p => p.task.type === 'repair').length < 2 && peas.filter(p => p.task.type === 'gather').sort((a, c) => dist(a, b) - dist(c, b))[0]; if (p) g.setTask(p, { type: 'repair', b }); }
    if (saving || s.mil.length < 4) return; let best = null, bb = null, bv = 0;
    for (const b of s.blds) if (b.built && b.queue.length < (b.type === 'hall' ? 1 : 2)) for (const k of g.techsFor(b)) { const t = TECH[k]; if (t.toAge || (t.age || 0) > T.age) continue; const v = (WORTH[k] || .5) * (b.type === 'hall' && n < want ? .5 : 1); if (v > bv) { bv = v; best = k; bb = b; } }
    if (best && T.g > (lv ? 0 : 250) && this.can(TECH[best].cost)) g.research(bb, best);
  }
  choices(b) {
    const g = this.g, out = []; this.counterW('trooper'); const c = this.foeMix || {}, towers = this.s.foeB.filter(o => o.d.wall || o.d.atk).length; // (counterW looks at who they are)
    const fit = { trooper: 1 + (c.spear || 0) + (c.sword || 0) * .5, scorcher: 1 + ((c.sword || 0) + (c.cav || 0) + (c.spear || 0)) * 1.1 - (c.arch || 0) * .7, skimmer: .7 + (c.arch || 0) * 1.3 + (c.siege || 0) * 2, ironclad: 1.1, hovertank: .8 + Math.min(1.2, towers * .06) + this.late, gunship: 1.2 + (c.cav || 0) + (c.sword || 0) + (c.spear || 0) - (c.arch || 0) * 1.4 };
    for (const t of g.trainsFor(b)) if (g.ageOK(this.team, UD[t])) out.push([t, Math.max(.05, (LIKE[t] || .1) * (fit[t] || 1))]);
    return out;
  }
  heroTactics() {
    const g = this.g, D = this.D; if (!D.feat) return;
    for (const h of this.my(u => u.d.hero)) {
      if (g.time < (h.featT || 0) || h.boarded) continue; const use = (k, t) => g.time >= (h.featT || 0) && g.useAbility(h, k, t) && (h.featT = g.time + D.feat * 2);
      let close = 0, near = null, nd = 1e9, crowd = 0; const L = [];
      g.unitsNear(h.x, h.z, 20, o => { if (!o.alive || o.team === this.team || o.boarded || o.d.ship || o.type === 'peasant') return; const d = dist(o, h); L.push(o); if (d < 5) close++; if (d < nd) { nd = d; near = o; } });
      if (!near) continue; let mid = near; for (const o of L) { let k = 0; for (const p of L) if (dist(o, p) < 4) k++; if (k > crowd) { crowd = k; mid = o; } } // (the thick of them)
      if (close >= 3) use('stasis'); else if (crowd >= 4 && (g.diff > 1 || (this.sparing = (this.sparing || 0) + 1) % 4 === 0)) use('strike', mid); // (a Knight is sparing with it)
      else if (nd < 16 && h.task.type === 'attack') use('rocket', crowd >= 2 ? mid : near);
    }
  }
}
