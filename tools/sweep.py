#!/usr/bin/env python3
"""Bug sweep: presses every command-panel button for every unit/building type, plays as every unit type
(strike, act, mount, view, exit), and reports any error with the step that caused it.

Run:  ~/.local/bannerfall-tools/bin/python tools/sweep.py
"""
import json, sys
sys.path.insert(0, str(__import__('pathlib').Path(__file__).parent))
import art, test_game as T
from playwright.sync_api import sync_playwright

SWEEP = r"""async () => {
  const a = window.bannerfall, g = a.game, log = [], wait = ms => new Promise(r => setTimeout(r, ms));
  const errBox = () => document.getElementById('err').textContent;
  let lastErr = '';
  const step = async (what, fn) => {
    try { await fn(); } catch (e) { log.push({ what, err: String(e && e.stack || e).slice(0, 400) }); }
    for (let i = 0; i < 6; i++) { g.update(.05); a.ai.update(.05); g.syncVisuals(.05, -1); a.hud.update(.05); a.pov.unit && a.pov.update(.05); }
    const eb = errBox(); if (eb !== lastErr) { log.push({ what, err: eb.slice(lastErr.length, lastErr.length + 400) }); lastErr = eb; }
  };
  const tap = id => { for (const t of ['pointerdown', 'pointerup']) document.getElementById(id).dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: 1 })); }; // hero view: like a finger (a bare click right after a touch is ignored there)
  const cardButtons = () => [...document.querySelectorAll('#card .btn')];
  const pressAll = async (label, selFn) => {
    a.select(selFn()); a.hud.page = null; a.hud.sig = ''; a.hud.updateCard();
    const n = cardButtons().length; const names = cardButtons().map(b => b.innerText.replace(/\n/g, ' '));
    for (let i = 0; i < n; i++) {
      a.select(selFn().filter(e => e.alive !== false)); a.hud.page = a.hud.pageFor?.(label) ?? a.hud.page; a.hud.sig = ''; a.hud.updateCard();
      const b = cardButtons()[i]; if (!b) continue; const t = b.innerText.replace(/\n/g, ' ');
      if (/Demolish|Sure/.test(t)) continue;
      await step(`${label}: "${t}"`, () => { b.click(); });
      if (a.pending) await step(`${label}: cancel pending after "${t}"`, () => a.cancelPending());
      if (a.hud.page) { const sub = cardButtons().map(x => x.innerText.replace(/\n/g, ' '));
        for (let j = 0; j < sub.length; j++) { const bb = cardButtons()[j]; if (!bb) continue; const tt = bb.innerText.replace(/\n/g, ' ');
          await step(`${label} > ${a.hud.page}: "${tt}"`, () => bb.click()); if (a.pending) await step('cancel', () => a.cancelPending()); }
        a.hud.page = null; }
    }
    return names;
  };
  const sky = !!g.civ[0].sky; for (let i = 0; i < 240 && g.sky; i++) { g.update(.05); a.ai.update(.05); } // (Skyfall: their ship has to land first)
  Object.assign(g.T[0], { f: 99999, w: 99999, g: 99999 });
  await step('advance to Castle Age', () => { for (const k of sky ? ['foothold', 'fullpower'] : ['feudal', 'kingdom', 'castleage']) g.applyTech(0, k); g.T[0].s = 99999; });
  const h = g.blds.find(b => !b.team && b.type === 'hall'), placed = {};
  const place = t => { for (let r = 6; r < 30; r++) for (let k = 0; k < 24; k++) { const cx = Math.round(h.x + Math.cos(k / 24 * 6.28 + r) * r - 2), cz = Math.round(h.z + Math.sin(k / 24 * 6.28 + r) * r - 2); if (g.canPlace(t, cx, cz)) return g.placeBuilding(0, t, cx, cz, true); } };
  for (const t of sky ? ['reactor', 'silo', 'dropbay', 'sentry', 'hoverbay', 'lab'] : ['house', 'farm', 'store', 'mill', 'lumber', 'mining', 'market', 'temple', 'barracks', 'range', 'stable', 'workshop', 'smith', 'tower', 'wall', 'gate', 'walltower', 'castle']) await step('place ' + t, () => { placed[t] = place(t); if (!placed[t]) throw new Error('no room for ' + t); });
  if (!sky) await step('place dock', () => { for (let cz = 4; cz < 124 && !placed.dock; cz++) for (let cx = 4; cx < 124 && !placed.dock; cx++) if (g.canPlace('dock', cx, cz)) placed.dock = g.placeBuilding(0, 'dock', cx, cz, true); });
  g.recount();
  const report = { buildings: {}, units: {} };
  for (const [t, b] of Object.entries({ hall: h, ...placed })) if (b) report.buildings[t] = await pressAll(t, () => [b]);
  const types = sky ? ['peasant', 'trooper', 'scorcher', 'skimmer', 'hovertank', 'gunship', 'ironclad'] : ['peasant', 'healer', 'sword', 'spear', 'archer', 'crossbow', 'knight', 'lightcav', 'horsearcher', 'catapult', g.civ[0].unique.type, 'fishboat', 'transport', 'warship', 'hero', 'wizard'];
  const made = {};
  for (const t of types) await step('spawn ' + t, () => { made[t] = g.spawnUnit(0, t, h.x + 6, h.z - 6); if (!made[t]) throw new Error('spawn failed'); });
  for (const t of types) if (made[t]) report.units[t] = await pressAll(t, () => [made[t]]);
  report.units.own = await pressAll('own hero', () => [g.hero]); // (the power hero of this people; the Captain of the Skyborn)
  report.units.mixed = await pressAll('peasants+soldiers', () => [made.peasant, made.sword || made.trooper, made.archer || made.gunship]);
  const tree = g.nearestRes(h.x, h.z, sky ? 'g' : 'w', 60); report.resource = await pressAll('tree', () => [tree]);
  // play as every unit type
  for (const t of [...types, 'own']) {
    const u = t === 'own' ? g.hero : made[t]; if (!u || !u.alive) continue;
    await step(`play as ${t}`, () => { a.select([u]); document.getElementById('bRide').click(); if (a.mode !== 'pov') throw new Error('did not enter 3rd person'); });
    await step(`${t}: strike`, () => tap('bStrike'));
    if (u.d.hero) for (const id of ['bSpin', 'bSlam', 'bSpear']) await step(`${t}: special ${id}`, () => tap(id)); // the special attacks
    await step(`${t}: walk`, () => { a.keys.KeyW = true; }); await step(`${t}: stop`, () => { a.keys.KeyW = false; });
    await step(`${t}: act`, () => a.pov.act()); await step(`${t}: act again`, () => a.pov.act());
    await step(`${t}: mount`, () => a.pov.toggleMount()); await step(`${t}: 1st person`, () => tap('bView'));
    await step(`${t}: back to 3rd`, () => tap('bView'));
    await step(`${t}: follow me`, () => tap('bFollow'));
    await step(`${t}: exit`, () => { tap('bExit'); if (a.mode !== 'rts') throw new Error('did not return to command view'); });
  }
  for (const code of ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash', 'KeyI', 'Home', 'KeyH', 'Tab', 'Escape', 'KeyP', 'KeyP']) {
    await step('key ' + code, () => { a.select([h]); dispatchEvent(new KeyboardEvent('keydown', { code })); dispatchEvent(new KeyboardEvent('keyup', { code })); if (a.mode === 'pov') tap('bExit'); if (a.pending) a.cancelPending(); });
  }
  await step('fast-forward 5 minutes', () => { for (let i = 0; i < 6000 && !g.over; i++) { g.update(.05); a.ai.update(.05); if (i % 20 === 0) { g.syncVisuals(.05, -1); a.hud.update(.05); } } });
  return { problems: log, report };
}"""


def main():
    if not T.PART and '--one' not in sys.argv: sys.exit(0 if T.side_by_side(__file__, 3, 'SWEEP CLEAN') else 1)
    base = T.serve(); old = art.stale(); bad = 1 if old else 0
    if old: print(f'assets/files.json is out of date ({", ".join(old[:4])}): run python3 tools/art.py before publishing')
    with sync_playwright() as p:
        for civ in ['franks', 'romans', 'chinese', 'norse', 'mongols', 'skyborn', 'romans against the Skyborn']:
            if not T.my_turn(): continue
            page, errors = T.open_game(p, base, f'play={"sky" if "kybo" in civ else "skirmish"},1,{civ.split()[0]},franks', viewport={'width': 1280, 'height': 720})
            r = page.evaluate(SWEEP)
            probs = r['problems'] + [{'what': 'console', 'err': e} for e in errors]
            print(f'\n== {civ}: {len(probs)} problem(s)')
            for pr in probs[:25]: print('  -', pr['what'], '::', pr['err'][:300].replace('\n', ' | '))
            if civ == 'franks': print(json.dumps(r['report'], indent=1)[:3000])
            bad += len(probs)
            page.context.browser.close()
    print(('\nPART CLEAN' if T.PART else '\nSWEEP CLEAN') if not bad else f'\n{bad} PROBLEM(S) FOUND'); sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
