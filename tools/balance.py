"""Balance check: every land fighting unit against every other, equal resources each side, on open ground (no player, no AI).

  ~/.local/bannerfall-tools/bin/python tools/balance.py [--civs | --mixed]

Starts the game headless (like test_game.py), then for each pair spawns two armies worth about the same and lets them fight.
Prints a table: + = the row unit wins clearly, - = it loses clearly, . = close. The last column is the share of fights won.
A unit that wins (or loses) nearly everything for its cost needs a look. Counters (spear > cavalry, cavalry > archers) should show.
--civs pits the five peoples' mixed armies against each other; --mixed checks that ranged units are worth their cost behind a sword line.
"""
import json, sys, threading, http.server, socketserver, functools
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parent.parent
JS = r"""async ([civs, mixed]) => {
  const a = window.bannerfall, g = a.game, D = await import(new URL('src/data.js', location.href).href), W = await import(new URL('src/world.js', location.href).href);
  const wipe = () => { for (let i = g.units.length - 1; i >= 0; i--) { const u = g.units[i]; u.batch.release(u.slot); u.alive = false; g.units.splice(i, 1); } g.shots.length = 0; };
  // an open, flat, walkable square 44 m wide
  let cx = 0, cz = 0, best = 1e9; for (let z = 30; z < W.SIZE - 30; z += 6) for (let x = 30; x < W.SIZE - 30; x += 6) { let bad = 0; for (let j = -20; j <= 20; j += 2) for (let i = -20; i <= 20; i += 2) if (!W.cellWalk(x + i, z + j) || Math.abs(W.heightAt(x + i, z + j) - W.heightAt(x, z)) > 2) bad++; if (g.blds.some(b => Math.hypot(b.x - x, b.z - z) < 40)) bad += 99; if (bad < best) { best = bad; cx = x; cz = z; } }
  if (best > 30) return { err: 'no open ground (' + best + ')' };
  for (const r of W.animals) r.alive = r.x < cx - 40 || r.x > cx + 40 || r.z < cz - 40 || r.z > cz + 40 ? r.alive : false;
  const val = t => { const c = D.UD[t].cost || {}; return (c.f || 0) + (c.w || 0) + (c.g || 0) * 1.5; };
  const army = (team, mix, budget) => { const us = []; let i = 0; for (const [t, share] of mix) { const n = Math.max(1, Math.round(budget * share / val(t))); for (let k = 0; k < n; k++, i++) us.push(g.spawnUnit(team, t, cx + (team ? 9 : -9) + (team ? 1 : -1) * Math.floor(i / 8) * 1.3, cz + ((i % 8) - 3.5) * 1.3)); } return us; };
  const worth = us => us.reduce((s, u) => s + (u.alive ? val(u.type) * Math.max(0, u.hp) / u.maxHp : 0), 0);
  const fight = (A, B, budget = 1500) => { wipe(); const X = army(0, A, budget), Y = army(1, B, budget), x0 = worth(X), y0 = worth(Y);
    for (const u of X) g.amove(u, cx + 9, cz); for (const u of Y) g.amove(u, cx - 9, cz);
    let t = 0; for (; t < 150 && X.some(u => u.alive) && Y.some(u => u.alive); t += .05) g.update(.05);
    return +((worth(X) / x0) - (worth(Y) / y0)).toFixed(2); };
  const fow = g.fow; g.fow = null; const out = { at: [cx, cz] };
  if (civs) { const mix = c => [['sword', .3], ['spear', .15], ['archer', .25], ['knight', .15], [D.CIVS[c].unique?.type || 'sword', .15]]; out.civ = {};
    for (const p of D.CIV_LIST) { out.civ[p] = {}; for (const q of D.CIV_LIST) { g.civKeys = [p, q]; g.civ = [D.CIVS[p], D.CIVS[q]]; g.statCache.clear(); out.civ[p][q] = fight(mix(p), mix(q), 3000); } } }
  else if (mixed) { out.mixed = {}; // does a ranged unit earn its cost behind a sword line? half swords + half ranged against all swords / spears / knights (both sides, averaged)
    for (const r of Object.keys(D.UD).filter(t => { const d = D.UD[t]; return d.cost && d.ranged && !d.ship && !d.god; })) { out.mixed[r] = {}; for (const q of ['sword', 'spear', 'knight']) { const A = [['sword', .5], [r, .5]], B = [[q, 1]]; out.mixed[r][q] = +((fight(A, B, 2400) - fight(B, A, 2400)) / 2).toFixed(2); } } }
  else { const T = Object.keys(D.UD).filter(t => { const d = D.UD[t]; return d.cost && d.dmg > 0 && !d.ship && t !== 'peasant'; }); out.units = T; out.m = {};
    for (const p of T) { out.m[p] = {}; for (const q of T) out.m[p][q] = p === q ? 0 : fight([[p, 1]], [[q, 1]]); } }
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
        r = pg.evaluate(JS, ['--civs' in sys.argv, '--mixed' in sys.argv]); b.close()
    if r.get('err'): print(r['err']); return
    sym = lambda v: '+' if v > .25 else '-' if v < -.25 else '.'
    if 'mixed' in r:
        for k, v in r['mixed'].items(): print(k.ljust(12) + '  '.join(f'vs {q} {x:+.2f}' for q, x in v.items()))
        return
    if 'civ' in r:
        ks = list(r['civ']); print(' ' * 10 + ' '.join(k[:6].rjust(6) for k in ks))
        for k in ks: print(k.ljust(10) + ' '.join(f"{r['civ'][k][q]:+.2f}".rjust(6) for q in ks))
        return
    T = r['units']; print(' ' * 12 + ' '.join(t[:4] for t in T) + '   wins')
    for p_ in T:
        row = [r['m'][p_][q] for q in T]; wins = sum(1 for q, v in zip(T, row) if q != p_ and v > .25); loss = sum(1 for q, v in zip(T, row) if q != p_ and v < -.25)
        print(p_.ljust(12) + ' '.join(('  = ' if q == p_ else f'  {sym(v)} ') for q, v in zip(T, row)) + f'   {wins}W {loss}L')
    json.dump(r, open(ROOT / 'tools' / 'test-output' / 'balance.json', 'w'))
main()
