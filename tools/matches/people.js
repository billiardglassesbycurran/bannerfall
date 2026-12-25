// Scripted players who behave like people: so many actions a minute (a tap on the army and one on the enemy = 2), what matters most first, forgetful
// when there is more to do than they can manage. After a failed attack they come back with more men. They use the same orders as the buttons of the game.
// human0 first match ever on a phone · human1 average · human2 good · human3 passive beginner (hardly attacks) · human4 expert
H.might = u => { const d = u.d; if (!(d.dmg > 0) || u.type === 'peasant') return 0; return Math.sqrt(u.hp / 100 * Math.max(1, d.dmg * .5 - (d.pierce ? .5 : 1.5)) / d.cd) * (d.ranged ? 1.25 : 1) * .62; };
H.human = (lv, opt = {}) => {
  const g = H.g, UD = H.D.UD, BD = H.D.BD, TECH = H.D.TECH, near = (a, b, r) => Math.hypot(a.x - b.x, a.z - b.z) < r;
  const P = { ...{
    0: { apm: 10, gap: 20, peas: 13, bar: 230, a: [520, 1400], first: 600, atkN: 9, grow: 1.35, wait: 200, yards: ['barracks', 'range'], batch: 1, look: 14, order: 'tap' },
    1: { apm: 22, gap: 14, peas: 24, bar: 150, a: [330, 800], first: 540, atkN: 15, grow: 1.3, wait: 170, yards: ['barracks', 'range', 'stable', 'barracks'], batch: 2, look: 12, camps: 1, techs: 1, order: 'amove', quit: .25 },
    2: { apm: 45, gap: 6, peas: 38, bar: 110, a: [230, 520, 1150], first: 420, atkN: 22, grow: 1.25, wait: 110, yards: ['barracks', 'range', 'stable', 'barracks', 'range', 'workshop'], batch: 3, look: 6, camps: 1, techs: 2, order: 'amove', stage: 1, quit: .5, spells: 1, bell: 1 },
    3: { apm: 7, gap: 35, peas: 10, bar: 300, a: [700, 1700], first: 1000, atkN: 12, grow: 1.3, wait: 300, yards: ['barracks'], batch: 1, look: 40, order: 'tap' },
    4: { apm: 150, gap: 0, peas: 60, bar: 95, a: [195, 420, 860], first: 390, atkN: 26, grow: 1.2, wait: 70, yards: ['barracks', 'range', 'stable', 'barracks', 'range', 'workshop', 'stable', 'barracks'], batch: 4, look: 3, camps: 1, techs: 3, order: 'amove', stage: 1, quit: .6, spells: 1, bell: 1, counter: 1 },
  }[lv], ...(opt.P || {}) };
  const ai = new H.Old(g, 0, 'balanced'), CAMP = { w: 'lumber', f: 'mill', g: 'mining' }; let t = 0, B = 2, next = P.first, atkN = P.atkN, A = null, idleAt = 0, defAt = -99, campAt = 0, wasUnder = 0;
  const say = m => H.log.push([Math.round(g.time), m]), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), pow = l => { let p = 0; for (const u of l) if (u.alive) p += H.might(u); return p; };
  const seenE = new Map(), notice = b => { if (b.queue.length) { seenE.delete(b); return true; } if (!seenE.has(b)) seenE.set(b, g.time + P.gap * (.5 + Math.random())); return g.time >= seenE.get(b); };
  H.hum = { get next() { return next; }, get atkN() { return atkN; }, get A() { return A; } };
  return dt => {
    B = Math.min(B + dt * P.apm / 60, 3 + P.apm / 12); if ((t += dt) < .5) return; t = 0; const T = g.T[0], time = g.time, mine = g.units.filter(u => u.alive && u.team === 0), blds = g.blds.filter(b => b.alive && b.team === 0), hall = blds.find(b => b.type === 'hall'); if (!hall) return;
    const peas = mine.filter(u => u.type === 'peasant'), mil = mine.filter(u => u.d.acq && u.type !== 'peasant' && !u.d.ship && !u.boarded), foes = g.units.filter(u => u.alive && u.team === 1 && u.d.acq && u.type !== 'peasant' && !u.d.ship && !u.boarded), nOf = k => blds.filter(b => b.type === k).length, act = n => (B >= n ? (B -= n, true) : false);
    const foeHall = g.blds.find(b => b.alive && b.team === 1 && b.type === 'hall') || g.blds.find(b => b.alive && b.team === 1), R = { x: hall.x + 10, z: hall.z - 10 };
    // ---- somebody at our door? (a person sees the red dots and the message)
    const guests = foes.filter(f => near(f, hall, 32) || blds.some(b => !b.d.wall && near(b, f, 11 + b.size / 2)) || (f.task.type === 'attack' && f.task.t.team === 0 && peas.some(p => near(p, f, 10))));
    if (guests.length) {
      wasUnder = pow(guests) > 4 ? time : wasUnder; const home = mil.filter(u => near(u, hall, 62)), pg = pow(guests);
      if (P.bell && !T.bell && pg > pow(home) * 1.4 && guests.filter(f => near(f, hall, 26)).length > 4 && act(1)) g.ringBell(0);
      if (time > defAt + P.look * .7 && act(2)) { defAt = time; let L = home.filter(u => !u.routed && !(u.task.type === 'attack' && u.task.t.alive && u.task.t.kind === 'unit' && dist(u, u.task.t) < 14)); if (A && lv >= 2 && pg > pow(home) && pg > 5 && !(A.stage === 'in' && foeHall?.hp < foeHall?.maxHp * .5)) { L = mil; A = null; next = time + 30; say('HUMAN CALLS HIS ARMY BACK'); }
        const lead = guests.reduce((a, b) => (dist(a, hall) < dist(b, hall) ? a : b)); if (L.length) { if (P.order === 'tap') g.command(L, lead, lead.x, lead.z); else g.formation(L, lead.x, lead.z, true); } }
    } else {
      if (T.bell && act(1)) g.ringBell(0);
      if (P.counter || lv === 2) if (wasUnder && time - wasUnder > 4) { wasUnder = 0; if (!A && time > P.first * .8 && pow(mil) > pow(foes) * 1.15 && mil.length > 8) next = Math.min(next, time); } // they have just lost their attackers: now
    }
    if (P.spells && g.hero?.alive && B >= 1) { let c = 0, far = 0; g.unitsNear(g.hero.x, g.hero.z, 14, o => { if (o.alive && o.team === 1 && o.d.acq) { far++; if (near(o, g.hero, 3.5)) c++; } }); if (far) { const m = g.hero.d.magic; if (c >= 2 && g.useAbility(g.hero, m ? 'frost' : 'spin')) B--; else if (c && !m && g.useAbility(g.hero, 'slam')) B--; else if (g.useAbility(g.hero, m ? 'fireball' : 'spear') || (m && g.useAbility(g.hero, 'chain'))) B--; } }
    // ---- the attack
    const fit = mil.filter(u => !u.routed); if (!opt.passive && foeHall) {
      if (!A && !guests.length && time > next && fit.length >= Math.min(atkN, 60) && (!P.counter || pow(fit) > pow(foes) * .9 || fit.length > 45) && act(2)) {
        A = { n: fit.length, stage: P.stage ? 'gather' : 'in', t0: time, seen: -99, p0: pow(fit) }; H.hAtk = (H.hAtk || 0) + 1; say('HUMAN ATTACKS with ' + fit.length);
        if (P.stage) { const a = H.F.findPath(hall.x + 6, hall.z - 6, foeHall.x, foeHall.z, foeHall.size / 2 + 2); let left = 0; for (let i = 1; i < a.length; i++) left += dist(a[i], a[i - 1]); let q = a[0] || R, go = Math.max(0, left - 46); for (let i = 1; i < a.length && go > 0; i++) { const d = dist(a[i], a[i - 1]); if (d > go) { q = { x: a[i - 1].x + (a[i].x - a[i - 1].x) * go / d, z: a[i - 1].z + (a[i].z - a[i - 1].z) * go / d }; go = 0; } else { go -= d; q = a[i]; } } A.at = q; g.formation(fit, q.x, q.z, true); }
        else if (P.order === 'tap') g.command(fit, foeHall, foeHall.x, foeHall.z); else g.formation(fit, foeHall.x - 6, foeHall.z + 6, true);
      }
      if (A && time > A.seen + P.look && act(1)) { A.seen = time;
        const out = fit.filter(u => !near(u, hall, 45)), fresh = fit.filter(u => near(u, hall, 45)), idle = out.filter(u => u.task.type === 'idle'), M = out.length ? { x: out.reduce((a, u) => a + u.x, 0) / out.length, z: out.reduce((a, u) => a + u.z, 0) / out.length } : hall, close = foes.filter(f => out.some(u => near(f, u, 14))), pF = pow(close), pO = pow(out.filter(u => close.some(f => near(f, u, 26))));
        const lost = P.quit && time - A.t0 > 25 && (out.length < A.n * .2 || (close.length > 3 && pow(out) < pF * P.quit)); if (lost || (!P.quit && time - A.t0 > 60 && out.length < 2)) { say('HUMAN GIVES UP with ' + out.length + ' left' + (P.quit ? ` (${pow(out).toFixed(1)} v ${pF.toFixed(1)})` : '')); for (const u of out) g.moveTo(u, R.x + (Math.random() - .5) * 8, R.z + (Math.random() - .5) * 8); A = null; next = time + P.wait; atkN = Math.min([22, 40, 60, 20, 70][lv], atkN * P.grow); }
        else if (A.stage === 'gather') { const there = fit.filter(u => near(u, A.at, 15)).length; if (there > A.n * .75 || time - A.t0 > 110 || close.length > 2) { A.stage = 'in'; g.formation(out, foeHall.x - 5, foeHall.z + 5, true); } }
        else {
          // a person watching the fight: enemy soldiers first (tap on one: who has no opponent goes for him), then the Town Hall, not every fence and farm on the way
          const f = close.length ? close.reduce((a, b) => (dist(a, M) < dist(b, M) ? a : b)) : null, loose = out.filter(u => !(u.task.type === 'attack' && u.task.t.alive && u.task.t.kind === 'unit' && u.task.t.type !== 'peasant'));
          if (f && close.length > 1 && (pF > pO * .25 || dist(M, foeHall) > 30)) { if (loose.length > out.length * .25) g.command(loose, f, f.x, f.z); A.seen -= P.look * .5; }
          else if (dist(M, foeHall) < 48) { const l = out.filter(u => !(u.task.type === 'attack' && (u.task.t === foeHall || u.task.t.kind === 'unit'))); if (l.length > out.length * .2) g.command(l, foeHall, foeHall.x, foeHall.z); }
          else if (idle.length) { if (P.order === 'tap') g.command(idle, foeHall, foeHall.x, foeHall.z); else g.formation(idle, foeHall.x - 5, foeHall.z + 5, true); }
          if (fresh.length >= [3, 5, 8, 3, 8][lv] && time > (A.more || 0) + P.look * 3 && act(1)) { A.more = time; A.n = Math.max(A.n, out.length + fresh.length); if (P.order === 'tap') g.command(fresh, foeHall, foeHall.x, foeHall.z); else g.formation(fresh, foeHall.x - 5, foeHall.z + 5, true); } }
      }
    }
    if (!A && !guests.length) { const L = mil.filter(u => u.task.type === 'idle' && !near(u, R, 14) && !u.routed); if (L.length > 2 && time > (P.back || 0) && act(1)) { P.back = time + 15; g.formation(L, R.x, R.z); } }
    // ---- the town. (Whoever has more to do than he can manage gets no further than the first few lines)
    const age = ['feudal', 'kingdom', 'castleage'][T.age], saving = age && P.a[T.age] !== undefined && time > P.a[T.age] && !g.queuedTech(0, age) && !guests.length ? TECH[age].cost : null;
    if (T.pop + (lv ? 4 : 1) >= T.cap && T.cap < 150 && T.w >= 30 && !blds.some(b => b.type === 'house' && !b.built) && act(2)) ai.tryBuild('house', hall);
    if (peas.length < P.peas && hall.queue.length < (P.gap > 4 ? 1 : 2) && notice(hall) && T.pop < T.cap && T.f >= 50 && !(saving && peas.length > P.peas * .8) && act(1)) for (let k = 0; k < Math.max(1, P.batch); k++) if (hall.queue.length < 5) g.train(hall, 'peasant');
    const idle = peas.filter(p => p.task.type === 'idle' && !p.boarded); if (idle.length && time > idleAt && act(1)) { idleAt = time + P.look * (lv ? .4 : .5);
      const c = { f: 0, w: 0, g: 0, s: 0 }; for (const p of peas) { const k = p.task; if (k.type === 'gather') c[k.res.rt]++; else if (k.type === 'farm') c.f++; else if (k.type === 'return' && k.back?.res) c[k.back.res.rt]++; else if (k.type === 'return' && k.back?.type === 'farm') c.f++; }
      const W = saving ? (T.age ? { f: .5, w: .15, g: .35 } : { f: .65, w: .3, g: .05 }) : T.age >= 2 ? { f: .38, w: .22, g: .35, s: .05 } : T.age ? { f: .42, w: .28, g: .28, s: .02 } : { f: .55, w: .4, g: .05 };
      for (const p of idle.slice(0, lv ? 8 : 2)) { let rt = 'f', w = 9; for (const k in W) { const v = c[k] / peas.length - W[k]; if (v < w) { w = v; rt = k; } }
        let r = g.nearestRes(p.x, p.z, rt, 38); if (rt === 'f' && (!r || (r.animal && lv === 0 && Math.random() < .5))) { const fm = blds.find(b => b.type === 'farm' && b.built && (!b.farmer || !b.farmer.alive || b.farmer.task.b !== b)); if (fm) { g.farm(p, fm); c.f++; continue; } if (T.w >= 60) { const s = ai.findSpot('farm', hall, 7, 16); if (s && g.startBuilding(0, 'farm', s[0], s[1], [p])) { c.f++; continue; } } }
        r = r || g.nearestRes(p.x, p.z, rt, 70) || g.nearestRes(p.x, p.z, 'w', 80); if (r) { g.gather(p, r); c[r.rt]++; } } }
    if (time > (P.swapAt || 240) && peas.length > 7) { P.swapAt = time + [50, 25, 10, 60, 5][lv]; const K = ['f', 'w', 'g'], on = k => peas.filter(p => !p.boarded && ((p.task.type === 'gather' && p.task.res.rt === k) || (k === 'f' && p.task.type === 'farm')));
      const poor = K.filter(k => (k !== 'g' || T.age) && T[k] < (saving?.[k] || 0) * .5 + 90).sort((a, b) => T[a] - T[b])[0], rich = K.filter(k => T[k] > (saving?.[k] || 0) + (lv > 1 ? 250 : 450) && on(k).length > 2).sort((a, b) => T[b] - T[a])[0];
      if (poor && rich && act(2)) for (const p of on(rich).slice(0, lv > 1 ? 5 : 3)) { if (p.task.type === 'farm' && p.task.b.farmer === p) p.task.b.farmer = null; const r = g.nearestRes(p.x, p.z, poor, 34); if (poor === 'f' && (!r || r.animal)) { const fm = blds.find(b => b.type === 'farm' && b.built && (!b.farmer || !b.farmer.alive || b.farmer.task.b !== b)); if (fm) { g.farm(p, fm); continue; } if (T.w >= 60) { const q = ai.findSpot('farm', hall, 7, 18); if (q && g.startBuilding(0, 'farm', q[0], q[1], [p])) continue; } } const q = r || g.nearestRes(p.x, p.z, poor, 70); if (q) g.gather(p, q); } }
    if (saving && g.afford(0, saving) && act(1)) { g.research(hall, age); return; }
    const can = c => !saving || ['f', 'w', 'g', 's'].every(k => !c[k] || (T[k] || 0) - (saving[k] || 0) >= c[k]);
    if (P.camps && time > campAt && time > 100 && T.w >= 130 && can({ w: 100 })) { campAt = time + 20; for (const k of ['w', 'g', 'f']) { const n = peas.filter(p => p.task.type === 'gather' && p.task.res.rt === k && !p.task.res.animal); if (n.length < 3 || nOf(CAMP[k]) >= (lv > 1 ? 3 : 1)) continue; const p = n[n.length >> 1]; let d = 1e9; for (const b of blds) if (b.d.drop && (b.d.drop === 1 || String(b.d.drop).includes(k))) d = Math.min(d, dist(b, p.task.res)); if (d > 14 && act(2)) { const s = ai.findSpot(CAMP[k], p.task.res, 2, 8); if (s) g.startBuilding(0, CAMP[k], s[0], s[1], n.slice(0, 2)); break; } } }
    { const have = {}; let want = null; for (const k of P.yards) { have[k] = (have[k] || 0) + 1; if (nOf(k) < have[k]) { want = k; break; } } const n = P.yards.indexOf(want); if (want && time > P.bar + [0, 40, 90, 170, 260, 330, 400, 470][n] && (peas.length >= Math.min(P.peas * .4, 6 + n * 4)) && (n === 0 || can(BD[want].cost)) && g.ageOK(0, BD[want]) && g.afford(0, BD[want].cost) && (!BD[want].req || g.has(0, BD[want].req)) && !blds.some(b => !b.built && b.d.trains) && act(2)) ai.tryBuild(want, hall); }
    const yards = blds.filter(b => b.built && b.d.trains && b.type !== 'hall' && b.type !== 'dock'); if (T.pop < T.cap && (!saving || mil.length < P.atkN * .4 || guests.length)) for (const b of yards) if (b.queue.length < (P.gap > 4 ? 1 : 2) && notice(b)) {
      let o = g.trainsFor(b).filter(k => g.ageOK(0, g.stat(0, k)) && k !== 'healer' && g.afford(0, g.stat(0, k).cost)); if (b.type === 'workshop' && mil.filter(u => u.d.stone || u.d.cannon).length >= 4) o = []; if (!o.length) continue; if (!act(1)) break;
      if (P.techs >= 2) { const v = k => { const d = UD[k]; let m = d.age >= 2 ? 1.5 : 1; const n = foes.length || 1, cav = foes.filter(f => f.d.horse && !f.d.hero).length / n, ar = foes.filter(f => f.d.cls === 'arch').length / n, inf = foes.filter(f => f.d.cls === 'inf').length / n; if (d.vsHorse) m += cav * 2.5; if (d.cls === 'arch') m += inf * 1.3 - cav * .5; if (d.horse && !d.ranged) m += ar * 1.6; if (k === g.civ[0].unique?.type) m += .6; return m * (.6 + Math.random() * .8); }; o.sort((x, y) => v(y) - v(x)); } else o.sort(() => Math.random() - .5);
      for (let k = 0; k < P.batch; k++) if (g.train(b, o[0]) !== 'ok') break; }
    if (P.techs && !saving && T.age >= 1 && time > (P.tAt || 0)) { P.tAt = time + (P.techs > 1 ? 6 : 30); if (!nOf('smith') && mil.length > 5 && T.w > 200 && act(2)) ai.tryBuild('smith', hall);
      const L = ['wheelbarrow', 'forging', 'fletching', 'veterans', 'chainmail', 'marksmen', 'axe', 'ironcast', 'plate', 'bodkin', 'handcart', 'plough', 'goldmining', 'chivalry', 'elite', 'pikemen', 'champions', 'blastfurnace', 'royalbows', 'paladins'].slice(0, [0, 5, 14, 20][P.techs]);
      for (const k of L) { const b = blds.find(b => b.built && b.queue.length < 3 && g.techsFor(b).includes(k)), c = TECH[k].cost; if (b && (TECH[k].age || 0) <= T.age && g.afford(0, { f: (c.f || 0) + 60, w: c.w, g: (c.g || 0) + 30, s: c.s }) && act(1)) { g.research(b, k); break; } } }
    if (lv >= 2 && !saving && nOf('market') === 0 && time > 700 && T.w > 500 && act(2)) ai.tryBuild('market', hall); if (nOf('market') && lv >= 2 && time > (P.mAt || 0)) { P.mAt = time + 8; const rich = ['f', 'w', 's'].find(k => T[k] > 700); if (rich && T.g < 200 && act(1)) g.trade(0, rich, false); else if (T.g > 700 && T.f < 150 && act(1)) g.trade(0, 'f', true); }
  };
};
