"""Balance check: every land fighting unit against every other, equal resources each side, on open ground (no player, no AI).

  ~/.local/bannerfall-tools/bin/python tools/balance.py [--civs | --mixed] [--up] [N]

Starts the game headless (like test_game.py), then for each pair spawns two armies worth about the same and lets them fight.
Prints a table: + = the row unit wins clearly, - = it loses clearly, . = close. The last column is the share of fights won.
A unit that wins (or loses) nearly everything for its cost needs a look. Counters (spear > cavalry, cavalry > archers) should show.
--civs: N battles (default 40) between each two peoples, random armies at equal price (their discounts count): share of battles won, in the
        Bronze Age and the Iron Age. Every people should stay between 42 and 58 %.
--mixed: are ranged units worth their cost behind a sword line? Archers should score about +.1 against swords, +.4 against spears, -.3 against knights.
--up: with every upgrade researched on both sides.
Luck: with 40 battles a pair a people's share is only good to about 6 points either way; use 200 before changing a number.
The Iron Age armies bring no Royal Guards or Halberdiers: with both, every people comes closer to 50 %, which can hide a special soldier that is too strong.
"""
import json, sys, threading, http.server, socketserver, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
JS = r"""async ([civs, mixed, up, N]) => {
  const a = window.bannerfall, g = a.game, real = n => import(performance.getEntriesByType('resource').map(r => r.name).find(x => x.includes('/src/' + n))), D = await real('data.js'), W = await real('world.js'); // (the game's own copies)
  const wipe = () => { for (let i = g.units.length - 1; i >= 0; i--) { const u = g.units[i]; u.batch.release(u.slot); u.alive = false; g.units.splice(i, 1); } g.shots.length = 0; };
  // an open, flat, walkable square 44 m wide
  let cx = 0, cz = 0, best = 1e9; for (let z = 30; z < W.SIZE - 30; z += 6) for (let x = 30; x < W.SIZE - 30; x += 6) { let bad = 0; for (let j = -20; j <= 20; j += 2) for (let i = -20; i <= 20; i += 2) if (!W.cellWalk(x + i, z + j) || Math.abs(W.heightAt(x + i, z + j) - W.heightAt(x, z)) > 2) bad++; if (g.blds.some(b => Math.hypot(b.x - x, b.z - z) < 40)) bad += 99; if (bad < best) { best = bad; cx = x; cz = z; } }
  if (best > 30) return { err: 'no open ground (' + best + ')' };
  for (const r of W.animals) r.alive = r.x < cx - 40 || r.x > cx + 40 || r.z < cz - 40 || r.z > cz + 40 ? r.alive : false;
  let sd = 7; const rnd = Math.random = () => { sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; // the same dice every time
  g.cycle = false; g.toast = () => {}; g.mode = 'battle'; g.checkEnd = () => {}; for (const T of g.T) { T.techs.clear(); if (up) for (const k in D.TECH) if (!D.TECH[k].toAge) T.techs.add(k); }
  const peoples = (p, q) => { g.civKeys = [p, q]; g.civ = [D.CIVS[p], D.CIVS[q]]; g.statCache.clear(); };
  const val = (team, t) => { const c = g.stat(team, t).cost || {}; return (c.f || 0) + (c.w || 0) + (c.g || 0) * 1.5; };
  const army = (team, mix, budget) => { const us = [], tot = mix.reduce((s, m) => s + m[1], 0); let i = 0; for (const [t, share] of mix) { const n = Math.max(1, Math.round(budget * share / tot / val(team, t))); for (let k = 0; k < n; k++, i++) us.push(g.spawnUnit(team, t, cx + (team ? 9 : -9) + (team ? 1 : -1) * Math.floor(i / 12) * 1.2, cz + ((i % 12) - 5.5) * 1.2)); } return us; };
  const worth = us => us.reduce((s, u) => s + (u.alive ? val(u.team, u.type) * Math.max(0, u.hp) / u.maxHp : 0), 0);
  const special = D.CIV_LIST.map(p => D.CIVS[p].unique.type), elite = (A, B) => { if (g.civKeys[0] !== 'none') return; g.civ = [A, B].map(m => ({ name: 'no people', mods: {}, unique: { type: special.find(t => m.some(x => x[0] === t)) } })); g.statCache.clear(); }; // (the Elite Guard upgrade is for a people's own special soldier: each side gets it for the one it brought)
  const fight = (A, B, budget = 1500) => { elite(A, B); wipe(); g.time = 100; const X = army(0, A, budget), Y = army(1, B, budget), x0 = worth(X), y0 = worth(Y);
    for (const u of X) g.amove(u, cx + 9, cz); for (const u of Y) g.amove(u, cx - 9, cz);
    let t = 0; for (; t < 150 && X.some(u => u.alive) && Y.some(u => u.alive); t += .05) g.update(.05);
    return (worth(X) / x0) - (worth(Y) / y0); };
  const both = (A, B, budget) => +((fight(A, B, budget) - fight(B, A, budget)) / 2).toFixed(2);
  const fow = g.fow; g.fow = null; const out = { at: [cx, cz] };
  D.CIVS.none = { name: 'no people', mods: {} }; peoples('none', 'none'); // (units are compared without any people's bonus)
  if (civs) { out.civ = {}; const L = D.CIV_LIST, back = t => (D.UD[t].ranged ? 2 : D.UD[t].horse ? 1 : 0);
    const draw = (c, iron) => { const u = D.CIVS[c].unique.type, m = {}; for (const t of iron ? ['sword', 'spear', 'archer', 'crossbow', 'knight', 'lightcav', 'horsearcher', u, u] : ['sword', 'spear', 'archer', 'lightcav']) { const w = rnd() ** 1.5; if (w > .12) m[t] = (m[t] || 0) + w; } return Object.keys(m).length ? Object.entries(m).sort((x, y) => back(x[0]) - back(y[0])) : [['sword', 1]]; };
    for (const iron of [false, true]) { const w = out.civ[iron ? 'Iron Age' : 'Bronze Age'] = Object.fromEntries(L.map(p => [p, 0]));
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) for (let k = 0; k < N; k++) { const [p, q] = k % 2 ? [L[j], L[i]] : [L[i], L[j]]; peoples(p, q); w[fight(draw(p, iron), draw(q, iron), 2400) > 0 ? p : q] += 1 / N / (L.length - 1); } } }
  else if (mixed) { out.mixed = {};
    for (const r of Object.keys(D.UD).filter(t => { const d = D.UD[t]; return d.cost && d.ranged && !d.ship && !d.god; })) { out.mixed[r] = {}; for (const q of ['sword', 'spear', 'knight', 'lightcav']) { const A = [['sword', .5], [r, .5]], B = [[q, 1]]; out.mixed[r][q] = +((both(A, B, 1800) + both(A, B, 1800)) / 2).toFixed(2); } } }
  else { const T = Object.keys(D.UD).filter(t => { const d = D.UD[t]; return d.cost && d.dmg > 0 && !d.ship && t !== 'peasant'; }); out.units = T; out.m = Object.fromEntries(T.map(t => [t, { [t]: 0 }]));
    for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) out.m[T[j]][T[i]] = -(out.m[T[i]][T[j]] = both([[T[i], 1]], [[T[j], 1]], 1500)); }
  wipe(); g.fow = fow; return out; }"""

def main():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    handler = functools.partial(Quiet, directory=str(ROOT))
    srv = socketserver.TCPServer(('127.0.0.1', 0), handler); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 800, 'height': 500}); pg.add_init_script("try { localStorage.setItem('bf.quality', 'low') } catch (e) {}")
        pg.goto(f'http://127.0.0.1:{srv.server_address[1]}/index.html#play=skirmish,1&map=riverlands')
        pg.wait_for_function('window.bannerfall && window.bannerfall.game && window.bannerfall.game.blds.length > 1', timeout=120000)
        r = pg.evaluate(JS, ['--civs' in sys.argv, '--mixed' in sys.argv, '--up' in sys.argv, next((int(x) for x in sys.argv[1:] if x.isdigit()), 40)]); b.close()
    if r.get('err'): print(r['err']); return
    sym = lambda v: '+' if v > .25 else '-' if v < -.25 else '.'
    if 'mixed' in r:
        for k, v in r['mixed'].items(): print(k.ljust(12) + '  '.join(f'vs {q} {x:+.2f}' for q, x in v.items()))
        return
    if 'civ' in r:
        for age, w in r['civ'].items(): print(age.ljust(12) + '  '.join(f'{p} {x:.0%}' + ('' if .42 <= x <= .58 else ' (!)') for p, x in w.items()))
        return
    T = r['units']; print(' ' * 12 + ' '.join(t[:4] for t in T) + '   wins')
    for p_ in T:
        row = [r['m'][p_][q] for q in T]; wins = sum(1 for q, v in zip(T, row) if q != p_ and v > .25); loss = sum(1 for q, v in zip(T, row) if q != p_ and v < -.25)
        print(p_.ljust(12) + ' '.join(('  = ' if q == p_ else f'  {sym(v)} ') for q, v in zip(T, row)) + f'   {wins}W {loss}L')
    (ROOT / 'tools' / 'test-output').mkdir(exist_ok=True); json.dump(r, open(ROOT / 'tools' / 'test-output' / 'balance.json', 'w'))
main()
