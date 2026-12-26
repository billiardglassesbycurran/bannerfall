// harness injected in the page. bot kinds: 'none', 'human0' beginner, 'human1' average, 'human2' good, 'ai:DIFF:STYLE'
window.H = {};
H.setup = (bot, style, opt = {}) => {
  const a = bannerfall, g = a.game; a.paused = true; H.a = a; H.g = g; H.log = []; H.samples = []; H.worst = []; H.fp = { n: 0 };
  const AI = a.ai.constructor; H.AI = H.Old || AI; if (style) { a.ai.setStyle(style); a.ai.nextAttack = a.ai.D.first; }
  H.style = a.ai.style; H.err = null;
  const t0 = g.toast; g.toast = (m, s) => { H.log.push([Math.round(g.time), String(m)]); };
  H.kills = [0, 0]; H.lostP = [0, 0]; const od = g.onUnitDeath; g.onUnitDeath = u => { u.type === 'peasant' ? H.lostP[u.team]++ : H.kills[1 - u.team]++; od && od(u); };
  H.lostB = [[], []]; const ob = g.onDestroyed; g.onDestroyed = b => { if (b.food === undefined || b.food > 0 || b.type !== 'farm') H.lostB[b.team].push(b.type + '@' + Math.round(g.time)); ob && ob(b); };
  H.onOver = null; const oe = g.onEnd; g.onEnd = r => { H.log.push([Math.round(g.time), 'END ' + r]); if (opt.end) oe(r); };
  H.ages = [[], []]; g.onTech = (t, k) => { const a = H.D.TECH[k].toAge; if (a) H.ages[t][a] = Math.round(g.time); };
  H.fights = [[], []]; H.heroDead = [[], []]; { const od2 = g.onUnitDeath; g.onUnitDeath = u => { if (u.d.hero) H.heroDead[u.team].push([Math.round(g.time), Math.round(u.x), Math.round(u.z)]); od2(u); }; }
  H.watch = () => { for (const t of [0, 1]) { let n = 0; const B = g.blds.filter(b => b.alive && b.team !== t && b.built); for (const u of g.units) if (u.alive && u.team === t && u.d.acq && u.type !== 'peasant' && !u.boarded && !u.d.ship && B.some(b => Math.hypot(u.x - b.x, u.z - b.z) < 13)) n++;
      const F = H.fights[t], c = F[F.length - 1]; if (n >= 3 && (!c || c.end)) F.push({ t: Math.round(g.time), max: n, end: 0 }); else if (c && !c.end) { c.max = Math.max(c.max, n); if (n) c.last = g.time; else if (g.time - (c.last || c.t) > 12) c.end = Math.round(g.time); } } };
  H.bot = null; if (opt.probe) H.probe();
  if (/^(ai|new):/.test(bot)) { const [w, d, s] = bot.split(':'); const D = +d, DD = w === 'new' ? H.D.DIFF[D] : H.DIFF[D], AI = w === 'new' ? H.New : H.AI;
    const px = new Proxy(g, { get(t, k) { if (k === 'diff') return D; if (k === 'diffD') return DD; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; }, set(t, k, v) { t[k] = v; return true; } });
    const b = new AI(px, 0, s || 'balanced'); H.botai = b; H.bot = dt => b.update(dt);
    if (opt.gather) { const gm = g.gatherMul.bind(g); g.gatherMul = t => t === 0 ? DD.gather : gm(t); } }
  else if (bot.startsWith('human')) H.bot = H.human(+bot[5], opt);
};
H.DIFF = [
  { name: 'Squire', a1: 320, a2: 760, a3: 1500, gather: .8, first: 330, every: 170, peas: 12, mix: { inf: .5, arch: .3, cav: .2, siege: 0 }, waveMul: .7 },
  { name: 'Knight', a1: 240, a2: 540, a3: 1100, gather: 1.1, first: 250, every: 140, peas: 16, mix: { inf: .4, arch: .3, cav: .25, siege: .05 }, waveMul: 1 },
  { name: 'Warlord', a1: 170, a2: 400, a3: 820, gather: 1.6, first: 190, every: 115, peas: 20, mix: { inf: .35, arch: .3, cav: .25, siege: .1 }, waveMul: 1.4 }];
// A scripted person: acts every `react` seconds, one or two things at a time, forgets idle workers for a while.
H.human = (lv, opt) => {
  const g = H.g, P = [{ react: 6, peas: 12, house: 1, bar: 200, a1: 480, a2: 1100, atkN: 8, atkEvery: 240, first: 540, idle: 25, bars: 1 }, { react: 3, peas: 22, bar: 130, a1: 300, a2: 620, atkN: 14, atkEvery: 180, first: 480, idle: 10, bars: 2 }, { react: 1.5, peas: 32, bar: 100, a1: 230, a2: 480, atkN: 22, atkEvery: 150, first: 420, idle: 4, bars: 3 }, { react: 10, peas: 8, house: 1, bar: 300, a1: 700, a2: 1500, atkN: 10, atkEvery: 300, first: 900, idle: 40, bars: 1 }][lv];
  const ai = new H.AI(g, 0, 'balanced'); let t = 0, ti = 0, next = P.first, att = false;
  const mine = f => g.units.filter(u => u.alive && u.team === 0 && f(u)), nOf = k => g.blds.filter(b => b.alive && b.team === 0 && b.type === k).length, own = k => g.blds.filter(b => b.alive && b.built && b.team === 0 && b.type === k);
  return dt => {
    if ((t += dt) < P.react) return; t = 0; const T = g.T[0], hall = own('hall')[0]; if (!hall) return;
    const peas = mine(u => u.type === 'peasant' && !u.boarded), mil = mine(u => u.d.acq && u.type !== 'peasant' && !u.d.ship);
    const ageKey = ['feudal', 'kingdom'][T.age], at = [P.a1, P.a2][T.age], save = ageKey && g.time > at && !g.queuedTech(0, ageKey);
    const cost = save ? { feudal: { f: 400, g: 0 }, kingdom: { f: 700, g: 250 } }[ageKey] : null;
    if (save) g.research(hall, ageKey);
    if (peas.length < P.peas && hall.queue.length < 2 && T.pop < T.cap) g.train(hall, 'peasant');
    if ((ti += P.react) >= P.idle) { ti = 0; const c = { f: 0, w: 0, g: 0, s: 0 }; for (const p of peas) { const k = p.task; if (k.type === 'gather') c[k.res.rt]++; else if (k.type === 'farm') c.f++; else if (k.type === 'return' && k.back?.res) c[k.back.res.rt]++; }
      const W = save ? { f: .6, w: .2, g: .2 } : T.age ? { f: .4, w: .3, g: .25, s: .05 } : { f: .5, w: .4, g: .1 };
      for (const p of peas) if (p.task.type === 'idle') { let rt = 'f', w = 9; for (const k in W) { const v = c[k] / peas.length - W[k]; if (v < w) { w = v; rt = k; } }
        let r = g.nearestRes(hall.x, hall.z, rt, 45); if (rt === 'f' && !r) { const fm = own('farm').find(b => !b.farmer || !b.farmer.alive || b.farmer.task.b !== b); if (fm) { g.farm(p, fm); c.f++; continue; } if (T.w >= 60 && ai.tryBuild('farm', hall)) { c.f++; continue; } r = g.nearestRes(p.x, p.z, 'w', 60); }
        r = r || g.nearestRes(p.x, p.z, 'w', 80); if (r) { g.gather(p, r); c[r.rt]++; } } }
    if (T.pop >= T.cap - 4 && T.cap < 100 && !g.blds.some(b => b.alive && b.team === 0 && b.type === 'house' && !b.built)) ai.tryBuild('house', hall);
    if (g.time > P.bar && !nOf('barracks')) ai.tryBuild('barracks', hall);
    else if (g.time > P.bar + 120 && lv > 0 && !nOf('lumber')) { const r = g.nearestRes(hall.x, hall.z, 'w', 60); if (r && T.w >= 100) { const s = ai.findSpot('lumber', r, 2, 9); if (s) g.startBuilding(0, 'lumber', s[0], s[1], peas.slice(0, 1)); } }
    else if (T.age >= 1 && !save && !nOf('range')) ai.tryBuild('range', hall);
    else if (T.age >= 1 && !save && lv > 0 && !nOf('smith') && T.w > 250) ai.tryBuild('smith', hall);
    else if (T.age >= 1 && !save && lv > 0 && !nOf('stable') && T.w > 300) ai.tryBuild('stable', hall);
    else if (!save && nOf('barracks') < P.bars && T.w > 300 && T.f > 300) ai.tryBuild('barracks', hall);
    if (T.pop < T.cap) for (const b of g.blds) if (b.alive && b.built && b.team === 0 && b.d.trains && b.type !== 'hall' && b.type !== 'dock' && b.queue.length < (lv === 1 || lv === 2 ? 3 : 1) && (!save || mil.length < 6)) { const o = g.trainsFor(b).filter(k => g.ageOK(0, g.stat(0, k)) && k !== 'healer'); if (o.length) g.train(b, o[Math.random() * o.length | 0]); }
    if (lv > 0 && !save && T.age >= 1) for (const k of ['wheelbarrow', 'forging', 'chainmail', 'fletching', 'veterans', 'axe', 'plough']) for (const b of g.blds) if (b.alive && b.built && b.team === 0 && !b.queue.length && T.f > 350 && T.g > 150) g.research(b, k);
    // defend
    const th = g.units.filter(u => u.alive && u.team === 1 && u.d.acq && !u.d.ship && Math.hypot(u.x - hall.x, u.z - hall.z) < 34);
    if (th.length) { for (const u of mil) if (u.task.type === 'idle' || (Math.hypot(u.x - hall.x, u.z - hall.z) < 60 && u.task.type !== 'attack')) g.amove(u, th[0].x, th[0].z); return; }
    const army = mil.filter(u => !u.d.hero || lv > 0);
    if (!att && g.time > next && army.length >= P.atkN && !opt.passive) { att = true; H.log.push([Math.round(g.time), 'HUMAN ATTACKS with ' + army.length]); H.hAtk = (H.hAtk || 0) + 1; }
    if (att) { if (army.length < P.atkN * .3) { att = false; next = g.time + P.atkEvery; for (const u of army) g.amove(u, hall.x + 8, hall.z - 8); } else { const e = g.blds.find(b => b.alive && b.team === 1 && b.type === 'hall') || g.blds.find(b => b.alive && b.team === 1) || g.units.find(u => u.alive && u.team === 1); if (e) for (const u of army) if (u.task.type === 'idle' && !u.routed) { const a = Math.atan2(hall.z - e.z, hall.x - e.x), r = (e.size || 1) * .5 + 3; if (Math.hypot(u.x - e.x, u.z - e.z) > r + 4) g.amove(u, e.x + Math.cos(a) * r, e.z + Math.sin(a) * r); else g.attack(u, e); } } }
    else for (const u of army) if (u.task.type === 'idle' && Math.hypot(u.x - hall.x, u.z - hall.z) > 24) g.amove(u, hall.x + 8, hall.z - 8);
  };
};
H.snap = t => { const g = H.g, T = g.T[t], U = g.units.filter(u => u.alive && u.team === t), p = U.filter(u => u.type === 'peasant'), B = {}; for (const b of g.blds) if (b.alive && b.team === t) B[b.type + (b.built ? '' : '*')] = (B[b.type + (b.built ? '' : '*')] || 0) + 1;
  const tk = {}; for (const u of p) { const k = u.boarded ? 'inside' : u.task.type === 'gather' ? 'g:' + u.task.res.rt : u.task.type; tk[k] = (tk[k] || 0) + 1; }
  const m = U.filter(u => u.d.acq && u.type !== 'peasant' && !u.d.ship && !u.d.hero), mt = {}; for (const u of U) if (u.type !== 'peasant') mt[u.type] = (mt[u.type] || 0) + 1;
  return { age: T.age, p: p.length, idle: p.filter(u => u.task.type === 'idle' && !u.boarded).length, tk, m: m.length, mt, midle: m.filter(u => u.task.type === 'idle').length, f: T.f | 0, w: T.w | 0, g: T.g | 0, s: T.s | 0, pop: T.pop, cap: T.cap, B }; };
H.run = (until, every = 60) => { const g = H.g, ai = H.a.ai; let n = 0, nx = Math.ceil(g.time / every + .001) * every; const at = [0, 0, 0], ct = [0, 0];
  try { while (g.time < until && !g.over) { const a = performance.now(); g.update(.05); const b = performance.now(); ai.update(.05); const c = performance.now(); H.bot && H.bot(.05);
    n++; ct[0] += b - a; ct[1] += c - b; const m = Math.max(b - a, c - b); if (m > 6) { H.worst.push([+(b - a).toFixed(1), +(c - b).toFixed(1), Math.round(g.time), g.units.filter(u => u.alive).length]); }
    if (n % 40 === 0) H.watch();
    if (g.time >= nx) { nx += every; H.samples.push({ t: Math.round(g.time), e: H.snap(1), h: H.snap(0), att: !!ai.attacking, wave: ai.wave, tgt: ai.target?.type, over: g.over }); } } } catch (e) { H.err = String(e.stack || e); }
  H.steps = (H.steps || 0) + n; H.cpu = H.cpu || [0, 0]; H.cpu[0] += ct[0]; H.cpu[1] += ct[1];
  return { t: g.time, over: g.over, err: H.err }; };
H.report = () => ({ dealt: H.dealt, spent: H.spent, style: H.style, samples: H.samples, log: H.log, kills: H.kills, lostP: H.lostP, lostB: H.lostB, over: H.g.over, ages: H.ages, fights: H.fights, heroDead: H.heroDead, t: Math.round(H.g.time), err: H.err, worst: H.worst.sort((a, b) => Math.max(b[0], b[1]) - Math.max(a[0], a[1])).slice(0, 12), nw: H.worst.length, cpu: H.cpu.map(x => +(x / H.steps).toFixed(3)), hAtk: H.hAtk || 0, final: [H.snap(0), H.snap(1)] });
H.probe = () => { const g = H.g, go = g.goTo.bind(g); H.pt = {}; H.stepSearch = 0; H.maxSearch = 0; H.stuck = {};
  g.goTo = (u, x, z, r, dt) => { const p0 = u.path, a = performance.now(), res = go(u, x, z, r, dt), ms = performance.now() - a; if (u.path !== p0 || ms > .3) { const k = u.team + ':' + u.type + ':' + u.task.type; const e = H.pt[k] || (H.pt[k] = [0, 0, 0]); e[0]++; e[1] += ms; e[2] = Math.max(e[2], ms);
      const s = H.stuck[u.id] || (H.stuck[u.id] = { n: 0, ms: 0 }); s.n++; s.ms += ms; s.who = k; s.at = [Math.round(u.x), Math.round(u.z)]; s.to = [Math.round(x), Math.round(z)]; s.r = r; s.t = Math.round(g.time); s.res = u.task.res ? (u.task.res.rt + (u.task.res.animal ? 'A' : '') + (u.task.res.sp || '')) : u.task.b?.type || u.task.t?.type; if (s.n === 500) { s.first = Math.round(g.time); } } return res; }; };
H.probeRep = () => ({ pt: Object.entries(H.pt).sort((a, b) => b[1][1] - a[1][1]).slice(0, 12).map(([k, v]) => [k, v[0], Math.round(v[1]), +v[2].toFixed(1)]), stuck: Object.values(H.stuck).sort((a, b) => b.ms - a.ms).slice(0, 8) });
// who did the damage (enemy units and buildings), for the balance tables of Skyfall: H.dealt[team][type] = [to units, to buildings]
H.tally = g => { const od = g.damage.bind(g); H.dealt = [{}, {}]; H.spent = [[], []]; const op = g.pay.bind(g); g.pay = (t, c, ...r) => { const m = Math.floor(g.time / 300); H.spent[t][m] = (H.spent[t][m] || 0) + ["f", "w", "g", "s"].reduce((a, k) => a + (c[k] || 0), 0); return op(t, c, ...r); }; g.damage = (t, n, src, ...r) => { const h = t.hp, v = od(t, n, src, ...r); if (src?.d && src.team !== undefined && t.team !== src.team) { const k = src.type || (src.d.rifle && src.d.hero ? 'captain' : src.kind || src.d.name || 'zone'), a = H.dealt[src.team][k] || (H.dealt[src.team][k] = [0, 0]); a[t.kind === 'unit' ? 0 : 1] += Math.max(0, h - Math.max(0, t.hp)); } return v; }; };
