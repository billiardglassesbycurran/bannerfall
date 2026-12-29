#!/usr/bin/env python3
"""Automated browser tests for Bannerfall (Playwright).

Run:  ~/.local/bannerfall-tools/bin/python tools/test_game.py           (tests the local files)
      ~/.local/bannerfall-tools/bin/python tools/test_game.py --live    (tests the published GitHub Pages site)

It opens the game in a real (headless) Chrome, checks for errors, plays every mode for a few fast-forwarded minutes,
tests a phone-sized touch screen, rides the Commander, and saves screenshots to tools/test-output/.
Exits with code 1 if anything fails.
"""
import concurrent.futures, functools, http.server, json, pathlib, re, subprocess, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'tools' / 'test-output'
LIVE = 'https://billiardglassesbycurran.github.io/bannerfall/'
fails = []


def check(ok, what):
    print(('  PASS  ' if ok else '  FAIL  ') + what)
    if not ok:
        fails.append(what)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # the default 5 overflows when the game asks for ~60 files at once (connection resets)
    def handle_error(self, *a): pass  # a page that is left while its last models are still coming cuts them off


def serve():
    httpd = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return f'http://127.0.0.1:{httpd.server_address[1]}/'


# on a Mac the real graphics chip is used (minutes instead of half an hour); --soft forces the slow software renderer
ARGS = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] if sys.platform == 'darwin' and '--soft' not in sys.argv else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def open_game(pw, base, hash_='', **ctx):
    browser = pw.chromium.launch(args=ARGS)  # a fresh browser per test keeps the software renderer from bogging down
    context = browser.new_context(**ctx)
    context.add_init_script("try { localStorage.setItem('bf.quality', 'med') } catch (e) {}")  # what phones use
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'favicon' not in m.text and 'Failed to load resource' not in m.text else None)
    # ERR_ABORTED = the browser cancelled a request it no longer needed (the files still arrive: custom models are checked separately)
    page.on('requestfailed', lambda r: errors.append(f'request failed: {r.url} ({r.failure})') if 'favicon' not in r.url and 'ERR_ABORTED' not in (r.failure or '') else None)
    for attempt in range(2):  # the software renderer occasionally stalls a first load: reload once before failing
        page.goto(base + ('#' + hash_ if hash_ else '')) if attempt == 0 else page.reload()
        for _ in range(90):  # poll ourselves: the software renderer can starve Playwright's own waiting
            if page.evaluate('!!window.bannerfall && !document.getElementById("loading")'): break
            time.sleep(1.5)
        else: continue
        break
    else: raise TimeoutError('game did not finish loading')
    return page, errors


def err_box(page):
    return page.evaluate('document.getElementById("err").textContent')


SIM = """(secs) => { const a = window.bannerfall, g = a.game; let err = null;
  try { for (let i = 0; i < secs * 20 && !g.over; i++) { g.update(.05); a.ai.update(.05); if (i % 10 === 0) { g.syncVisuals(.05, -1); a.hud.update(.05); } } } catch (e) { err = String(e.stack || e); }
  const n = t => g.units.filter(u => u.alive && u.team === t).length;
  return { err, t: Math.round(g.time), over: g.over, mine: n(0), enemy: n(1), age: [g.T[0].age, g.T[1].age] }; }"""


BOXDRAG = """async (hold) => { const a = bannerfall, rts = a.rts, cv = a.canvas; a.select([]);
  const pts = a.game.units.filter(u => u.team === 0).map(u => { const w = new (a.camera.position.constructor)(u.x, u.y + 1, u.z).project(a.camera); return [(w.x + 1) / 2 * innerWidth, (1 - w.y) / 2 * innerHeight]; });
  const x0 = Math.min(...pts.map(p => p[0])) - 30, y0 = Math.min(...pts.map(p => p[1])) - 30, x1 = Math.max(...pts.map(p => p[0])) + 30, y1 = Math.max(...pts.map(p => p[1])) + 30;
  const ev = (t, x, y, tgt) => tgt.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: true }));
  ev('pointerdown', x0, y0, cv); await new Promise(r => setTimeout(r, hold));
  for (let i = 1; i <= 8; i++) { ev('pointermove', x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * i / 8, window); await new Promise(r => setTimeout(r, 16)); } ev('pointerup', x1, y1, window);
  const selected = a.sel.length, f = [rts.focus.x, rts.focus.z];
  ev('pointerdown', 300, 200, cv); for (let i = 1; i <= 8; i++) { ev('pointermove', 300 - i * 15, 200, window); await new Promise(r => setTimeout(r, 16)); } ev('pointerup', 180, 200, window);
  return { selected, dragPans: +Math.hypot(rts.focus.x - f[0], rts.focus.z - f[1]).toFixed(2) }; }"""


def ready(page, secs=135):
    """Waits until the page (re)loaded and the game or the menu is up."""
    for _ in range(int(secs / 1.5)):
        try:
            if page.evaluate('!!window.bannerfall && !document.getElementById("loading")'): return True
        except Exception: pass  # it is just being loaded again
        time.sleep(1.5)
    return False


def saved_games(p, base):
    """A reload comes back to the running game, Continue brings everything back, a mission never costs the own game, a broken save never locks anybody out."""
    print('Saved games')
    STATE = """() => { const a = bannerfall, g = a.game; return { time: +g.time.toFixed(1), paused: !!a.paused, menu: !document.getElementById('home').classList.contains('hide'), mission: g.mission?.name || null, res: ['f', 'w', 'g', 's'].map(k => Math.floor(g.T[0][k])).join(),
      blds: g.blds.filter(b => b.alive).map(b => `${b.team}${b.type}@${b.cx},${b.cz} ${Math.round(b.hp)}/${Math.round(b.maxHp)} ${(b.cargo || []).length} ${b.rally ? 'r' : ''}`).sort().join('|'), units: g.units.filter(u => u.alive && u.team === 0).map(u => u.type + ' ' + u.task.type).sort().join('|') }; }"""
    page, errors = open_game(p, base, 'play=skirmish,1,franks,romans&map=riverlands', viewport={'width': 915, 'height': 412}, has_touch=True, is_mobile=True)
    was = page.evaluate("""(S) => { const a = bannerfall, g = a.game, h = g.blds.find(b => b.team === 0 && b.type === 'hall'); g.cheat(0, 'res', 1); for (const t of ['feudal', 'stonewalls']) g.applyTech(0, t);
      const at = (t, r0) => { for (let r = r0; r < 40; r++) for (let k = 0; k < 24; k++) { const x = Math.round(h.x + Math.cos(k) * r), z = Math.round(h.z + Math.sin(k) * r); if (g.canPlace(t, x, z)) return g.placeBuilding(0, t, x, z, true); } };
      at('wall', 9); const t = at('tower', 10), ar = g.spawnUnit(0, 'archer', h.x + 5, h.z + 5), sw = g.spawnUnit(0, 'sword', h.x + 6, h.z + 5); g.garrison?.(ar, t); g.setTask(sw, { type: 'follow', leader: g.hero, off: { a: 0, d: 3 } }); h.rally = { x: h.x + 9, z: h.z + 9 };
      for (let i = 0; i < 1200; i++) { g.update(.05); a.ai.update(.05); } a.setPause(true); return (0, eval)(S)(); }""", STATE)
    page.reload(); ready(page); now = page.evaluate(STATE); same = [k for k in ('res', 'blds', 'units') if was[k] != now[k]]
    check(now['paused'] and not now['menu'] and abs(now['time'] - was['time']) < .2 and not same, f"a reload comes back to the running game, paused ({now['time']} s)" + ''.join(f'\n   {k}: {was[k]}\n    -> {now[k]}' for k in same))
    page.evaluate("document.getElementById('bQuit').click()"); time.sleep(1); ready(page)
    page.goto(base + 'index.html?m=1#mission=0,franks&map=riverlands'); ready(page); m = page.evaluate(STATE); page.evaluate("() => { const g = bannerfall.game; g.over = 'lose'; g.onEnd('lose'); }")
    page.goto(base + 'index.html?m=2'); ready(page); check(bool(m['mission']) and page.is_visible('#bContinue'), 'a lost mission leaves your own saved game alone')
    page.evaluate("document.getElementById('bContinue').click()"); time.sleep(2); ready(page); now = page.evaluate(STATE); check(now['time'] >= was['time'] and now['blds'] == was['blds'], 'Continue opens it again')
    page.evaluate("() => { bannerfall.setPause(true); document.getElementById('bQuit').click(); }"); time.sleep(3); ready(page)
    page.evaluate("() => { const k = 'bf.save3', d = JSON.parse(localStorage.getItem(k)); d.civs = ['atlantis', 'romans']; localStorage.setItem(k, JSON.stringify(d)); }"); page.reload(); ready(page)
    page.evaluate("document.getElementById('bContinue').click()")
    try: page.wait_for_selector('#ask', state='visible', timeout=90000)
    except Exception: pass
    check(page.is_visible('#home') and page.is_visible('#ask') and page.evaluate("!bannerfall.game && !localStorage.getItem('bf.save3')"), 'a broken saved game is put aside and the menu still works')
    errors = [e for e in errors if "can't be opened" not in e and 'load texture blob' not in e]  # (the console says which save it was; and leaving the menu cuts off the ships that were still loading)
    check(not err_box(page) and not errors, 'saved games: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()


def skyfall(p, base):
    """The Skyfall mode: a ship lands, buildings are called down, robots dig, a reload brings all of it back, and the computer can lead them too."""
    print('Skyfall'); go = "(n) => { const a = bannerfall; for (let i = 0; i < n * 20 && !a.game.over; i++) { a.game.update(.05); a.ai.update(.05); if (i % 20 === 0) { a.game.syncVisuals(.05, -1); a.hud.update(.05); } } }"
    page, errors = open_game(p, base, 'play=sky,1,skyborn&map=highland', viewport={'width': 915, 'height': 412}, has_touch=True, is_mobile=True)
    r = page.evaluate("() => { const g = bannerfall.game, h = g.blds.find(b => !b.team); return { type: h.type, built: h.built, aboard: h.cargo.length, foe: !g.civ[1].sky }; }")
    page.evaluate(go, 12); q = page.evaluate("() => { const g = bannerfall.game; return { built: g.blds.find(b => !b.team).built, out: g.units.filter(u => !u.team && !u.boarded).map(u => u.type).sort().join() }; }")
    check([k for k in 'fwgs' if page.is_visible(f'#r{k}')] == ['f', 'g'], 'the Skyborn see energy and ore')
    check(not r['built'] and r['aboard'] == 2 and r['foe'] and q['built'] and q['out'] == 'captain,peasant', f'the Command Ship comes down with a robot and the Captain aboard {r} {q}')
    r = page.evaluate("""() => { const a = bannerfall, g = a.game, h = g.blds.find(b => !b.team), R = {}; Object.assign(g.T[0], { f: 9000, g: 9000 }); for (const k of ['foothold', 'fullpower']) g.applyTech(0, k);
      const call = t => { for (let r = 6; r < 24; r++) for (let k = 0; k < 24; k++) { const b = g.startBuilding(0, t, Math.round(h.x + Math.cos(k) * r), Math.round(h.z + Math.sin(k) * r), []); if (b) return b; } };
      for (const t of ['reactor', 'silo', 'dropbay', 'hoverbay', 'lab', 'sentry']) { R[t] = !!call(t); if (t === 'dropbay') for (let i = 0; i < 700; i++) g.update(.05); } for (const u of g.units) if (!u.team && u.type === 'peasant') g.gather(u, g.nearestRes(u.x, u.z, 'g', 90)); return R; }""")
    page.evaluate(go, 60); q = page.evaluate("""() => { const g = bannerfall.game, B = g.blds.filter(b => b.alive && !b.team), n = {}; for (const b of B) if (b.built && b.d.trains) for (const t of b.d.trains) n[t] = g.train(b, t); return { built: B.every(b => b.built), n: B.length, train: n, flow: g.T[0].flow > 1 }; }""")
    check(all(r.values()) and q['built'] and q['n'] == 7 and q['flow'] and all(v == 'ok' for v in q['train'].values()), f'every building drops from the sky and works {r} {q}')
    page.evaluate(go, 70); time.sleep(2); page.evaluate(go, 1); r = page.evaluate("() => { const g = bannerfall.game, U = g.units.filter(u => u.alive && !u.team); return { kinds: [...new Set(U.map(u => u.type))].sort().join(), drawn: U.every(u => u.batch.anim), ore: Math.round(g.T[0].g) }; }")
    check(r['kinds'] == 'captain,gunship,hovertank,ironclad,peasant,scorcher,skimmer,trooper' and r['drawn'], f'every kind of Skyborn trains and has its model {r}')
    page.screenshot(path=str(OUT / 'skyfall.png'))
    S = "() => { const g = bannerfall.game; return [g.sky, g.T[0].age, Math.floor(g.T[0].f), Math.floor(g.T[0].g), [...g.T[0].techs].sort().join(), g.blds.filter(b => b.alive).map(b => b.team + b.type + b.cx + ',' + b.cz + (b.built ? '' : ' ' + b.progress.toFixed(2))).sort().join('|'), g.units.filter(u => u.alive).map(u => u.team + u.type).sort().join()].join(' / '); }"
    was = page.evaluate("(S) => { const a = bannerfall, g = a.game, h = g.blds.find(b => !b.team); let b = null; for (let r = 6; r < 24 && !b; r++) for (let k = 0; k < 24 && !b; k++) b = g.startBuilding(0, 'reactor', Math.round(h.x + Math.cos(k) * r), Math.round(h.z + Math.sin(k) * r), []); for (let i = 0; i < 30; i++) g.update(.05); a.setPause(true); return (0, eval)(S)(); }", S)
    page.reload(); ready(page); now = page.evaluate(S); check(was == now, 'a reload brings all of it back, even a building on its way down' + ('' if was == now else f'\n   {was}\n   {now}'))
    page.evaluate("bannerfall.setPause(false)"); page.evaluate(go, 20); check(page.evaluate("bannerfall.game.blds.every(b => !b.alive || b.team || b.built)"), 'and it still lands')
    check(not err_box(page) and not errors, 'Skyborn: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()
    page, errors = open_game(p, base, 'play=sky,1,norse', viewport={'width': 1280, 'height': 720})
    check(all(page.is_visible(f'#r{k}') for k in 'fwgs'), 'a medieval people sees all four of its resources')
    page.evaluate(go, 420); r = page.evaluate("() => { const g = bannerfall.game, B = g.blds.filter(b => b.alive && b.team && b.built).map(b => b.type); return { b: [...new Set(B)].sort().join(), army: g.units.filter(u => u.alive && u.team && u.d.acq && !u.d.hero).length, robots: g.units.filter(u => u.alive && u.team && u.type === 'peasant').length }; }")
    check('dropbay' in r['b'] and 'reactor' in r['b'] and r['army'] >= 3 and r['robots'] >= 6, f'the computer leads them too {r}')
    check(not err_box(page) and not errors, 'against the Skyborn: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()


PAINTED = """() => { const seen = [...document.querySelectorAll('#title .tile, #title .side')].filter(b => b.getClientRects().length), name = b => b.textContent.trim().slice(0, 16);
  const cut = seen.filter(b => [...b.querySelectorAll('.nm, .mtxt b, span > b')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') || b.scrollWidth > b.clientWidth + 1);
  const r = seen.map(b => [b, b.getBoundingClientRect()]); return { n: seen.length, bare: seen.filter(b => !b.classList.contains('hung')).map(name), cut: cut.map(name), small: r.filter(([, q]) => q.height < 43.5 || q.width < 43.5).map(([b]) => name(b)), out: r.filter(([, q]) => q.left < -1 || q.right > innerWidth + 1).map(([b]) => name(b)), back: document.querySelectorAll('#back i.on').length }; }"""


def paintings(p, base):
    """Every button of the setup page has its painting, its whole name and room for a finger, on every size of screen."""
    print('The painted menus')
    for w, h in ((1280, 720), (915, 412), (740, 360), (360, 740)):
        page, errors = open_game(p, base, viewport={'width': w, 'height': h}, **({} if w > 1000 else dict(has_touch=True, is_mobile=True, device_scale_factor=2)))
        for go, ch in (('hPlay', None), ('hOnline', None), ('hCamp', 0), ('hCamp', 1)):
            page.evaluate("([go, ch]) => { document.getElementById(go).click(); if (ch !== null) document.querySelector(`[data-ch='${ch}']`).click(); }", [go, ch])
            for _ in range(20):
                page.wait_for_timeout(400); r = page.evaluate(PAINTED)
                if not r['bare'] and r['back'] == 1: break
            check(r['n'] > 8 and r['back'] == 1 and not (r['bare'] or r['cut'] or r['small'] or r['out']), f'{w}x{h} {go}{"" if ch is None else ch}: {r}')
            page.evaluate("() => document.getElementById('bBack').click()")
        check(not err_box(page) and not errors, f'{w}x{h}: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()


COVER = """() => { const W = innerWidth, H = innerHeight, n = [...document.querySelectorAll('body *')].filter(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return e.id === 'mini' || (e.tagName !== 'CANVAS' && r.width && r.height && c.visibility !== 'hidden' && +c.opacity > .05 && (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none') && r.width * r.height < W * H * .8); }).map(e => e.getBoundingClientRect());
  let k = 0, t = 0; for (let y = 2; y < H; y += 4) for (let x = 2; x < W; x += 4) { t++; if (n.some(r => x >= r.left && x < r.right && y >= r.top && y < r.bottom)) k++; }
  const B = [...document.querySelectorAll('#card .btn, #quick .btn, #groups .btn, #bClose, #minib .cbtn, #goals, .pb, #povbar .btn')].filter(e => e.getClientRects().length).map(e => [e.id || e.textContent.trim().slice(0, 12), e.getBoundingClientRect()]), bad = [];
  B.forEach(([n1, a], i) => { if (a.left < -1 || a.top < -1 || a.right > W + 1 || a.bottom > H + 1) bad.push('outside ' + n1); if (n1 !== 'goals' && (a.width < 43.5 || a.height < 43.5)) bad.push(`small ${n1} ${a.width | 0}x${a.height | 0}`); if (!document.body.classList.contains('povon')) for (const [n2, b] of B.slice(i + 1)) if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2) bad.push(n1 + ' on ' + n2); });
  return { cover: Math.round(k / t * 100), bad }; }"""


# The owner's phone keeps 35 px free on the left for its camera, and its letters are wider than a Mac's (as much as .37 px between them)
WORDS = """async () => { const a = bannerfall, g = a.game, H = a.hud, $ = i => document.getElementById(i), root = document.documentElement, cut = []; let n = 0; root.style.setProperty('--sl', '35px'); const st = document.createElement('style'); st.textContent = '#hud * { letter-spacing: .37px }'; document.head.append(st);
  const mod = async f => import(performance.getEntriesByType('resource').map(r => r.name).find(u => u.includes('/src/' + f))), D = await mod('data.js'), W = await mod('world.js'), h = g.blds.find(b => b.team === 0 && b.type === 'hall'), age = g.T[0].age; g.T[0].age = 3;
  const look = (name, e) => { a.sel = [e]; H.page = null; H.sig = ''; H.updateSel(); H.updateCard(); n++; for (const id of ['selname', 'seldesc']) { const x = $(id); if (!x.getClientRects().length || x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2) cut.push(name + ': ' + x.textContent.slice(0, 40)); }
    const P = $('selp').getBoundingClientRect(), C = $('card').getBoundingClientRect(); if (P.top < innerHeight * .5 || P.right > innerWidth + 1 || (innerWidth > 560 && C.width && P.right > C.left + 1)) cut.push(`${name}: the label is too big (${P.width | 0}x${P.height | 0})`); };
  for (const t in D.UD) if (!D.UD[t].god && !D.UD[t].boss) for (const team of [0, 1]) { const u = g.spawnUnit(team, t, h.x + 12, h.z + 8); u.vet = 3; u.kills = 12; look(t + team, u); g.units.splice(g.units.indexOf(u), 1); }
  for (const t in D.BD) for (const team of [0, 1]) for (const built of [true, false]) look(t + team, Object.assign(Object.create(h), { type: t, d: D.BD[t], team, queue: [], built, progress: .4, nb: 2, cargo: null, food: 300 }));
  const seen = new Set; for (const r of [...W.resources, ...W.animals]) { const k = [r.rt, r.sp, r.farm, r.fish, r.bear].join(); if (!seen.has(k)) { seen.add(k); look('to gather ' + k, r); } }
  const T = g.T[0], had = { ...T }, info = $('info'), wait = () => new Promise(r => setTimeout(r, 600)); Object.assign(T, { f: 12345, w: 12345, g: 12345, s: 12345 }); $('bGod')?.classList.remove('hide'); await wait(); // the line at the top, late in a match, with every button there
  info.textContent = 'Bronze Age · vs Sunlantern · 🌙 Night · 🌧 Rain'; { const r = info.getBoundingClientRect(), t = $('top').getBoundingClientRect(); if (info.scrollWidth > info.clientWidth + 1 || r.bottom > t.bottom + 1 || r.top < t.top - 1) cut.push(`the line at the top (${r.width | 0}x${r.height | 0})`); }
  $('bGod')?.classList.toggle('hide', !g.god); for (const k of ['f', 'w', 'g', 's']) T[k] = had[k];
  g.T[0].age = age; a.select([]); root.style.removeProperty('--sl'); st.remove(); return { n, cut }; }"""


def battlefield(p, base):
    """A phone held sideways (832x384 = the owner's): the buttons leave the battlefield free. Friend and enemy have their own marks. Archers: auto aim and manual aim."""
    print('Phone: room to see, friend and enemy, aiming')
    page, errors = open_game(p, base, 'play=skirmish,1,romans,franks', viewport={'width': 832, 'height': 384}, has_touch=True, is_mobile=True, device_scale_factor=2)
    look = lambda name, js, most: (page.evaluate(js), page.wait_for_timeout(7000 if name == 'nothing selected' else 1200), check((r := page.evaluate(COVER))['cover'] <= most and not r['bad'], f'{name}: the buttons cover {r["cover"]}% (at most {most}) {r["bad"]}'))
    look('nothing selected', "() => { bannerfall.ai.update = () => {}; bannerfall.select([]); }", 24)
    look('a peasant', "() => { const a = bannerfall; a.select([a.game.units.find(u => u.team === 0 && u.type === 'peasant')]); }", 32)
    look('the Town Hall', "() => { const a = bannerfall; a.select([a.game.blds.find(b => b.team === 0 && b.type === 'hall')]); }", 31)
    look('an army', """() => { const a = bannerfall, g = a.game, h = g.blds.find(b => b.team === 0 && b.type === 'hall'); for (let i = 0; i < 12; i++) g.spawnUnit(0, ['sword', 'spear', 'archer'][i % 3], h.x + 12 + i % 4, h.z + 2 + i);
        a.select(g.units.filter(u => u.team === 0 && u.type !== 'peasant')); }""", 34)
    r = page.evaluate(WORDS); check(r['n'] > 100 and not r['cut'], f"what is selected can be read in full, on the owner's phone too ({r['n']} units, buildings, things to gather) {r['cut'][:4]}")
    r = page.evaluate("() => { const R = bannerfall.game.rings, c = m => m.material.color; return [c(R.meshes[0]).g > c(R.meshes[0]).r * 1.5, c(R.meshes[1]).r > c(R.meshes[1]).g * 3, R.meshes[0].geometry !== R.meshes[1].geometry]; }")
    check(all(r), f'Romans (a red people) still have green rings, the enemy red ones of another shape {r}')
    r = page.evaluate("""async () => { const a = bannerfall, P = a.pov, g = a.game, h = g.blds.find(b => b.team === 0 && b.type === 'hall'), wait = s => new Promise(r => setTimeout(r, s * 1000)), out = {};
        for (const u of g.units.filter(u => u.type === 'archer')) { u.x = h.x - 9; u.z = h.z + 9; } const u = g.spawnUnit(0, 'archer', h.x + 14, h.z + 1), mk = (x, z) => { const e = g.spawnUnit(1, 'sword', x, z); e.d = { ...e.d, spd: 0, dmg: 0 }; e.hp = e.maxHp = 5000; return e; }, e = mk(h.x + 14, h.z - 7), f = mk(h.x + 17, h.z + 11);
        for (const o of g.units) if (o.team === 0 && o !== u) { o.x = h.x - 9; o.z = h.z + 8; g.setTask(o, { type: 'idle' }); } a.setSetting('manual', false); a.enterPOV(u); P.setFirst(false); P.yaw = Math.atan2(f.x - u.x, f.z - u.z); P.lookT = 0; f.hp = 0; f.alive = false; await wait(.5);
        const hit = () => 5000 - e.hp; P.trigger(true); await wait(2.5); P.trigger(false); await wait(.6); out.auto = Math.round(hit()); out.turned = Math.abs(Math.atan2(Math.sin(P.yaw - Math.atan2(e.x - u.x, e.z - u.z)), Math.cos(P.yaw - Math.atan2(e.x - u.x, e.z - u.z)))) < .3;
        document.getElementById('bAim').dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(.3); out.manual = P.manual && a.settings.manual; const aim = (dy, off = 0) => { const dx = e.x - u.x, dz = e.z - u.z; P.yaw = Math.atan2(dx, dz) + off; P.pitch = Math.atan2(e.y + dy - P.piv.y, Math.hypot(dx, dz)); };
        P.setFirst(true); u.hp = u.maxHp; await wait(.6); const shot = async (dy, off) => { const was = e.hp; aim(dy, off); await wait(.3); aim(dy, off); P.trigger(true); await wait(1.3); const early = was - e.hp; P.trigger(false); await wait(1.3); return early ? -1 : Math.round(was - e.hp); };
        out.body = await shot(1, 0); out.head = await shot(1.72, 0); out.miss = await shot(1, .5); out.word = document.getElementById('povword').textContent; return out; }""")
    check(r['auto'] > 0 and r['turned'], f'auto aim: Shoot turns to an enemy behind him and hits {r}')
    check(r['manual'] and r['body'] > 0 and r['head'] > r['body'] * 1.3 and r['miss'] == 0 and r['word'] == 'Headshot!', 'manual aim: the arrow leaves when you let go, goes where you point, counts more into the head and misses beside him')
    r = page.evaluate(COVER); check(r['cover'] <= 26 and not r['bad'], f'hero view: the buttons cover {r["cover"]}% {r["bad"]}'); page.screenshot(path=str(OUT / 'archer.png'))
    page.evaluate("() => bannerfall.setSetting('manual', false)"); check(not err_box(page) and not errors, 'room to see and aiming: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()


# The sections below stand each on their own: `test_game.py` alone runs them in four processes side by side, `--one` one after the other, `--part 2/4` = every fourth, starting with the second.
PART = next((tuple(map(int, a.split('/'))) for a in sys.argv[2:] if re.fullmatch(r'\d+/\d+', a)), None)
turn = [0]


def heroes(p, base):
    """The power hero of each people: on the setup page, in the game, all three attacks, in first person, after a reload, and the computer brings its own."""
    print('The power heroes')
    names = {'franks': 'Dawnwarden', 'romans': 'Hammerlord', 'chinese': 'Emberdancer', 'norse': 'Thunderaxe', 'mongols': 'Galerider'}
    page, errors = open_game(p, base, '', viewport={'width': 832, 'height': 384}, has_touch=True, is_mobile=True)
    r = page.evaluate("""async () => { const wait = s => new Promise(r => setTimeout(r, s * 1000)), q = s => document.querySelector(s), out = {}; q('#hPlay').click(); await wait(.5);
      for (const c of ['franks', 'romans', 'chinese', 'norse', 'mongols']) { q(`#civs [data-civ=${c}], [data-civ=${c}]`).click(); q('[data-hero=own]').click(); await wait(.25); const b = q('[data-hero=own]'), cut = [b, ...b.querySelectorAll('*')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth); out[c] = [b.innerText.replace(/\\s+/g, ' '), bannerfall.cfg.hero, cut, b.classList.contains('on') || b.getAttribute('aria-pressed') === 'true' || b.classList.contains('sel')]; }
      return out; }""")
    check(all(names[c].lower() in v[0].lower() and v[1] == 'own' and not v[2] for c, v in r.items()), f'setup page: every people offers its own hero {r}'); page.context.browser.close()
    for i, (c, name) in enumerate(names.items()):
        page, errors = open_game(p, base, f'play=skirmish,1,{c},{"romans" if c != "romans" else "norse"}', viewport={'width': 832, 'height': 384}, has_touch=True, is_mobile=True)
        r = page.evaluate("""async () => { const a = bannerfall, g = a.game, h = g.hero, hall = g.blds.find(b => b.team === 0 && b.type === 'hall'), foe = g.units.find(u => u.team === 1 && u.d.hero), out = { name: h.d.name, foe: foe.d.name, own: foe.type === g.civ[1].champ, hits: {} }; a.ai.update = () => {};
          a.select([h]); a.enterPOV(h); const E = []; for (let i = 0; i < 5; i++) { const e = g.spawnUnit(1, 'sword', h.x, h.z); e.d = { ...e.d, spd: 0, dmg: 0 }; e.hp = e.maxHp = 9000; E.push(e); }
          const step = s => { for (let i = 0; i < s * 20; i++) { g.update(.05); a.pov.update(.05); g.syncVisuals(.05, -1); a.fx.update?.(.05); } }, x0 = hall.x + 14, z0 = hall.z + 14; h.lvl = 9; out.keys = [];
          for (const [k, id] of [['R', 'bSpin'], ['T', 'bSlam'], ['Y', 'bSpear']]) { h.x = x0; h.z = z0; h.hp = h.maxHp; h.cd = 0; h.stunT = 0; a.pov.yaw = h.yaw = 0; a.pov.pitch = -.15; E.forEach((e, i) => { e.x = x0 + (i - 2) * 1.1; e.z = z0 + 2.4 + (i % 2) * .8; e.hp = 9000; e.stunT = 0; e.task = { type: 'idle' }; }); step(.1);
            const f = g.time; document.getElementById(id).click(); document.getElementById(id).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 })); document.getElementById(id).dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 })); step(3.2); out.hits[k] = Math.round(E.reduce((s, e) => s + 9000 - e.hp, 0)); out.keys.push(document.getElementById(id).innerText.trim().split('\\n').pop()); if (!g.walkFor(h)(h.x | 0, h.z | 0)) out.stuck = k; step(1); }
          a.pov.setFirst(true); step(.3); out.held = a.pov.heldKind; a.exitPOV(); a.setPause(true); return out; }""")
        print('   ', c, r); check(r['name'] == name and r['own'] and not r.get('stuck'), f'{name} leads the {c}, the computer brings its own ({r["foe"]})')
        quiet = {'romans': 'T', 'norse': 'Y'}.get(c)  # (a shield for the army and a rage hurt nobody by themselves)
        check(all(v > 0 for k, v in r['hits'].items() if k != quiet), f'{name}: the special attacks hurt {r["hits"]}'); check(bool(r['held']), f'{name}: {r["held"]} in first person')
        if i % 2 == 0:
            page.reload(); ready(page); check(page.evaluate("bannerfall.game.hero?.d.name") == name, f'{name} is still there after a reload')
        check(not err_box(page) and not errors, f'{name}: no errors ' + (err_box(page) + ' '.join(errors))[:300]); page.context.browser.close()


def my_turn():
    turn[0] += 1; return not PART or turn[0] % PART[1] == PART[0] % PART[1]


def side_by_side(file, n, good):
    """Runs the file in n processes at once and shows what each had to say; True if all of them ended well."""
    t, ps = time.time(), [subprocess.Popen([sys.executable, file, *sys.argv[1:], '--part', f'{i + 1}/{n}'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for i in range(n)]
    with concurrent.futures.ThreadPoolExecutor(n) as ex: outs = list(ex.map(lambda q: q.communicate()[0], ps))
    print('\n'.join(outs)); ok = all(q.returncode == 0 for q in ps); passes = sum(o.count('  PASS  ') for o in outs)
    print(f'\n{good if ok else "SOMETHING FAILED (see FAIL or the error above)"}' + (f' ({passes} checks' if passes else ' (') + f' in {time.time() - t:.0f} s)'); return ok


def main():
    if not PART and '--one' not in sys.argv: sys.exit(0 if side_by_side(__file__, 4, 'ALL TESTS PASSED') else 1)
    live = '--live' in sys.argv
    base = LIVE if live else serve()
    OUT.mkdir(parents=True, exist_ok=True)
    print(f'Testing {base}')
    with sync_playwright() as p:
        desk = dict(viewport={'width': 1280, 'height': 720})

        if my_turn():
            print('Title menu')
            page, errors = open_game(p, base, **desk)
            check(page.is_visible('#home'), 'main menu is shown')
            page.screenshot(path=str(OUT / 'menu.png'))
            page.wait_for_timeout(2500); check(page.locator('.stand.on').count() == 2 and page.locator('.mbtn.hung').count() == 5, 'the title page has its paintings')
            page.click('#hPlay'); page.wait_for_timeout(300)
            check(page.is_visible('#title') and not page.is_visible('#home'), 'Play opens the game setup')
            check(page.locator('#civs .btn').count() >= 5, 'five civilizations to pick from')
            page.click('#bBack'); page.wait_for_timeout(200)
            check(page.is_visible('#home'), 'Back returns to the main menu')
            page.click('#hPlay'); page.wait_for_timeout(200)
            check(not err_box(page) and not errors, 'no errors on load ' + (err_box(page) + ' '.join(errors))[:300])
            page.screenshot(path=str(OUT / 'title.png'))
            page.context.browser.close()

        if my_turn():
            battlefield(p, base)
        if my_turn():
            paintings(p, base)
        if my_turn():
            skyfall(p, base)
        if my_turn():
            for mode in ['skirmish', 'castle', 'battle', 'survival']:
                print(f'Mode: {mode}')
                page, errors = open_game(p, base, f'play={mode},1,romans,norse', **desk)
                check(page.is_visible('#top') and page.is_visible('#bottom') and all(page.is_visible(f'#r{k}') == (mode != 'battle') for k in 'fwgs'), f'{mode}: game HUD visible')
                r = page.evaluate(SIM, 150)
                check(r['err'] is None, f'{mode}: 150 s of simulated play without errors {r}')
                if mode == 'skirmish':
                    r = page.evaluate("""async () => { const G = (await import(new URL('src/gltfmodels.js', location.href).href)).GM, m = await (await fetch('assets/models/manifest.json')).json(), SKIP = (await import(new URL('src/looks.js', location.href).href)).SKIP; // SKIP: models the game draws itself instead
                      const p = await fetch('assets/paid/manifest.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));  // private licensed models, if present
                      return { want: [...new Set([...Object.keys(m), ...Object.keys(p)])].filter(k => !SKIP.has(k)).sort(), got: Object.keys(G).sort() }; }""")
                    check(r['want'] == r['got'], f"every custom model loaded {r['got']} (manifest: {r['want']})")
                time.sleep(.5); page.screenshot(path=str(OUT / f'{mode}.png'))
                check(not err_box(page) and not errors, f'{mode}: no errors ' + (err_box(page) + ' '.join(errors))[:300])
                page.context.browser.close()

        if my_turn():
            for mp, mode in [('sea', 'skirmish'), ('sea', 'battle'), ('highland', 'survival'), ('forest', 'skirmish'), ('random,4', 'skirmish')]:
                print(f'Map: {mp} ({mode})')
                page, errors = open_game(p, base, f'play={mode},1,franks,norse&map={mp}', **desk)
                r = page.evaluate(SIM, 90)
                check(r['err'] is None, f'{mp} {mode}: 90 s of simulated play without errors {r}')
                time.sleep(.5); page.screenshot(path=str(OUT / f'map-{mp.split(",")[0]}-{mode}.png'))
                check(not err_box(page) and not errors, f'{mp} {mode}: no errors ' + (err_box(page) + ' '.join(errors))[:300])
                page.context.browser.close()

        if my_turn():
            print('Commander (3rd person)')
            page, errors = open_game(p, base, 'play=battle,1,franks,mongols', **desk)
            page.click('#bLead'); page.wait_for_timeout(500)
            check(page.evaluate('window.bannerfall.mode') == 'pov', 'Lead puts you in 3rd person')
            page.keyboard.down('KeyW'); page.wait_for_timeout(800); page.keyboard.up('KeyW')
            page.screenshot(path=str(OUT / 'commander.png'))
            page.click('#bExit'); page.wait_for_timeout(300)
            check(page.evaluate('window.bannerfall.mode') == 'rts', 'Command button returns to the view from above')
            page.context.browser.close()

        if my_turn():
            print('Walk into a building, mount up, board a ship, archers aim')
            page, errors = open_game(p, base, 'play=skirmish,1,franks,norse&hero=hero', **desk)
            page.click('#bLead'); page.wait_for_timeout(300)
            page.evaluate("""() => { const a = window.bannerfall, g = a.game, h = g.hero, hall = g.blds[0], pov = a.pov;
              h.x = hall.x; h.z = hall.z + hall.size / 2 + 1.6; pov.yaw = Math.PI; pov.snap = true; }""")  # at the door, facing it
            page.keyboard.down('KeyW')
            for _ in range(80):  # wait for it (slow software rendering) rather than a fixed time
                page.wait_for_timeout(300)
                if page.evaluate('!!window.bannerfall.pov.room'): break
            page.keyboard.up('KeyW')
            check(page.evaluate('!!window.bannerfall.pov.room'), 'walking through the door takes the Commander inside (no button)')
            page.screenshot(path=str(OUT / 'inside-hall.png'))
            page.evaluate("() => { const pov = window.bannerfall.pov; pov.yaw = pov.room.ry; }")  # turn back to the door
            page.keyboard.down('KeyW')
            for _ in range(40):
                page.wait_for_timeout(300)
                if page.evaluate('!window.bannerfall.pov.room'): break
            page.keyboard.up('KeyW')
            check(page.evaluate('!window.bannerfall.pov.room'), 'walking back out of the door leaves the building')
            page.evaluate("""() => { const a = window.bannerfall, g = a.game, h = g.hero, hall = g.blds[0], pov = a.pov;
              h.x = hall.x + hall.size / 2 + 1.2; h.z = hall.z; pov.yaw = -Math.PI / 2; pov.snap = true; }""")  # beside a wall
            page.keyboard.down('KeyW'); page.wait_for_timeout(2500); page.keyboard.up('KeyW')
            check(page.evaluate('!window.bannerfall.pov.room'), 'brushing along a wall does not pull you inside')
            page.wait_for_function("window.bannerfall.pov.action()?.label === 'Go inside' && !document.getElementById('bAct').classList.contains('hide')", timeout=60000)
            page.click('#bAct'); page.wait_for_timeout(500)
            check(page.evaluate('!!window.bannerfall.pov.room'), 'the Go inside button takes you in from any side')
            page.evaluate("() => window.bannerfall.pov.room && window.bannerfall.pov.exitRoom(true)")
            page.click('#bMount'); page.wait_for_timeout(600)
            check(page.evaluate("window.bannerfall.pov.unit.type") == 'herohorse', 'Commander mounts his horse')
            page.screenshot(path=str(OUT / 'mounted.png'))
            r = page.evaluate("""() => { const a = window.bannerfall, g = a.game, pov = a.pov, h = pov.unit;
              let best = null; for (let z = 20; z < 236; z++) for (let x = 20; x < 236; x++) { const w = g.walkFor({ d: { ship: 1 } }); if (w(x, z) && !w(x + 3, z) && g.walkFor(h)(x + 3, z)) { best = [x, z]; break; } if (best) break; }
              const sh = g.spawnUnit(0, 'warship', best[0] + .5, best[1] + .5); h.x = best[0] + 3.5; h.z = best[1] + .5; pov.update(.05); const act = pov.action();
              return { act: act && act.label, ship: sh.id }; }""")
            check(r['act'] == 'Board', f'Act button offers to board a nearby ship {r}')
            page.click('#bAct'); page.wait_for_timeout(300)
            page.keyboard.down('KeyW'); page.wait_for_timeout(1500); page.keyboard.up('KeyW')
            r = page.evaluate("() => { const u = window.bannerfall.pov.unit; return { on: !!u.onShip, speed: u.onShip && u.onShip.speedNow }; }")
            check(r['on'], f'Commander is aboard and can sail {r}')
            page.screenshot(path=str(OUT / 'sailing.png'))
            page.click('#bExit'); page.wait_for_timeout(300)
            check(page.evaluate('!window.bannerfall.pov.unit && !window.bannerfall.game.hero.onShip'), 'leaving the view steps him off the ship')
            r = page.evaluate("""() => { const a = window.bannerfall, g = a.game; const ar = g.spawnUnit(0, 'archer', 60, 80), e = g.spawnUnit(1, 'sword', 60, 86);
              g.attack(ar, e); for (let i = 0; i < 30; i++) { g.update(.05); g.syncVisuals(.05, -1); } return { aim: ar.aimK }; }""")
            check(r['aim'] > .8, f'archers raise their bows to aim when engaging {r}')
            check(not err_box(page) and not errors, 'features: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()

        if my_turn():
            print('Animated soldiers')
            page, errors = open_game(p, base + 'index.html?anim=1', 'play=battle,1', **desk)
            r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game; const A = await import(new URL('src/anim.js', location.href).href), N = await import(new URL('src/nature.js', location.href).href);
              for (let i = 0; i < 1600 && !g.over; i++) { g.update(.05); a.ai.update(.05); if (i % 10 === 0) g.syncVisuals(.05, -1); }
              const sw = g.units.find(u => u.type === 'sword'); return { on: A.ANIM.on, clips: Object.keys(A.ANIM.rigs.paladin?.table || {}).length, animated: ['sword', 'spear', 'archer', 'hero', 'legion', 'crossbow'].every(t => { const u = g.units.find(u => u.type === t); return !u || u.batch.anim; }) && !!sw?.batch.anim, others: !!(A.ANIM.rigs.horse && A.ANIM.rigs.deer), nature: N.NAT.ok && N.NAT.rocks.length, t: g.time | 0 }; }""")
            check(r['on'] and r['clips'] >= 5 and r['animated'] and r['others'], f'realistic Mixamo foot soldiers, the Commander, horses and deer use animated models {r}')
            check(r['nature'] == 6, f'photo-scanned rocks, stumps and logs loaded {r}')
            page.wait_for_timeout(1500); page.screenshot(path=str(OUT / 'animated.png'))
            check(not err_box(page) and not errors, 'animated: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()

        if my_turn():
            print('Town props, cliffs and ground photos')
            page, errors = open_game(p, base + 'index.html', 'play=skirmish,1&map=highland', **desk)
            r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game, N = (await import(new URL('src/nature.js', location.href).href)).NAT, A = (await import(new URL('src/assets.js', location.href).href)).A;
              const h = g.blds.find(b => b.team === 0 && b.type === 'hall'), built = [];
              for (const t of ['store', 'farm', 'lumber', 'barracks', 'gate']) search: for (let dz = -12; dz <= 12; dz += 2) for (let dx = -12; dx <= 12; dx += 2) if (g.canPlace(t, h.cx + dx, h.cz + dz)) { g.placeBuilding(0, t, h.cx + dx, h.cz + dz, true); built.push(t); break search; }
              a.clutter.sync(g);
              const FU = await import(new URL('src/furnish.js', location.href).href), room = {}; for (const civ of ['franks', 'romans', 'chinese', 'norse', 'mongols']) for (const kind of Object.keys((await import(new URL('src/rooms.js', location.href).href)).ENTERABLE)) { const K = new FU.Kit(7), it = FU.sizeOf(kind, civ); for (const _ of FU.furnish(K, kind, civ, 0x2f6fd8, it)); room[kind + ' ' + civ] = [(K.shell.i.length + K.things.i.length) / 3 | 0, K.lights.length]; }
              return { built: built.length, props: Object.keys(N.props || {}).length, cliffs: Object.keys(N.cliffs || {}).length, sets: [...a.clutter.sets.keys()], yards: a.clutter.yards.size, fires: a.clutter.fires.length,
                tex: !!(A.leaves && A.furrows && A.cobble), room, outcrops: a.scene.children.filter(o => o.isInstancedMesh && [N.cliffs?.face?.[0].mat, N.cliffs?.cliff?.[0].mat].includes(o.material)).reduce((n, o) => n + o.instanceMatrix.count, 0) }; }""")
            check(r['props'] >= 9 and r['cliffs'] == 3 and r['tex'], f'photo props, cliffs and ground textures loaded {r}')
            check(r['built'] == 5 and all(k in r['sets'] for k in ['barrel', 'crate', 'bucket', 'firepit', 'stump', 'hatchet', 'shield', 'furrow', 'leaf']) and r['yards'] >= 1 and r['fires'] >= 1, 'buildings get barrels, a camp fire, chopping block, gate door, ploughed field and a cobbled yard')
            check(len(r['room']) == 65 and all(3000 < t < 32000 and n > 2 for t, n in r['room'].values()) and r['outcrops'] > 20, 'every people has its own 13 lit and furnished rooms, and rock outcrops line the mountain ridge')
            page.wait_for_timeout(1200); page.screenshot(path=str(OUT / 'props.png'))
            check(not err_box(page) and not errors, 'props: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()

        if my_turn():
            print('Hero view: attacking animals in 3rd and 1st person')
            for hero in ('hero', 'wizard'):
                page, errors = open_game(p, base + 'index.html' + ('?wizard' if hero == 'wizard' else ''), 'play=skirmish,1&hero=' + hero, **desk)
                r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game, W = await import(new URL('src/world.js', location.href).href), h = g.hero, out = { hero: h.type };
                  document.getElementById('bLead').click();
                  for (const first of [false, true]) { const c = W.animals.filter(x => x.farm && x.alive && x.hp > 0).sort((p, q) => q.hp - p.hp)[0], hp = c.hp, d = h.d.ranged ? 5 : 2.3; for (const o of W.animals) if (o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 14) o.z += o.z > 128 ? -30 : 30; // (one that strays into the line would be the target)
                    let aimed = 0; for (let k = 0; k < 6 && c.hp > 0; k++) { h.x = c.x - d; h.z = c.z; h.cd = 0; a.pov.yaw = Math.PI / 2; a.pov.pitch = -.15; a.pov.setFirst(first); a.pov.update(.016); if (a.pov.target === c) aimed++; a.pov.strike(); for (let i = 0; i < 30; i++) { g.update(.05); a.pov.update(.05); } }
                    out[first ? 'first' : 'third'] = { aimed, hp, after: c.hp, held: a.pov.heldKind, plate: !document.getElementById('pvtgt').classList.contains('hide') || c.hp <= 0 }; }
                  return out; }""")
                print('   ', r)
                check(r['hero'] == hero and r['third']['aimed'] > 0 and r['third']['after'] < r['third']['hp'], f'{hero}: blows land on a farm animal in 3rd person')
                check(r['first']['aimed'] > 0 and r['first']['after'] < r['first']['hp'] and r['first']['held'] in ('kingsword', 'archstaff') and not r['third']['held'], f'{hero}: and in 1st person, with the weapon in view')
                page.wait_for_timeout(600); page.screenshot(path=str(OUT / f'pov_{hero}.png'))
                check(not err_box(page) and not errors, f'{hero} view: no errors ' + (err_box(page) + ' '.join(errors))[:300])
                page.context.browser.close()
        if my_turn():
            print('Bigger buildings and spells that mark the ground')
            page, errors = open_game(p, base + 'index.html?wizard', 'play=skirmish,1', **desk)
            r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game, h = g.hero, hall = g.blds.find(b => b.team === 0 && b.type === 'hall'), out = { hall: hall.size, built: [] };
              for (const t of ['house', 'barracks', 'farm']) search: for (let rr = 6; rr <= 22; rr += 2) for (let dz = -rr; dz <= rr; dz += 2) for (let dx = -rr; dx <= rr; dx += 2) if (g.canPlace(t, hall.cx + dx, hall.cz + dz)) { const b = g.placeBuilding(0, t, hall.cx + dx, hall.cz + dz, true); out.built.push(t); if (t === 'house') { b.mesh.updateMatrixWorld(true); const box = new (await import('three')).Box3().setFromObject(b.mesh); out.houseH = +(box.max.y - box.min.y).toFixed(1); out.houseW = +(box.max.x - box.min.x).toFixed(1); } break search; }
              a.clutter.sync(g); a.pov.unit || document.getElementById('bLead').click(); a.pov.enterRoom(hall); out.room = !!a.pov.room && a.pov.room.it.W; a.pov.exitRoom(true);
              h.x += 14; h.z -= 14; h.hp = h.maxHp = 99999; h.yaw = a.pov.yaw = Math.PI / 2; const foes = [0, 1, 2].map(i => g.spawnUnit(1, 'sword', h.x + 6 + i, h.z)), ally = g.spawnUnit(0, 'sword', h.x + 7, h.z + .6);
              for (const e of foes) { e.hp = e.maxHp = 5000; e.stunT = 1e9; } ally.hp = ally.maxHp = 5000; g.setTask(ally, { type: 'idle' }); for (let i = 0; i < 3; i++) g.update(.05); ally.x = h.x + 7; ally.z = h.z + .6;
              out.cast = g.useAbility(h, 'fireball'); let n = 0; while ((h.cast || g.shots.length) && n++ < 200) g.update(.05); const after = foes.map(e => e.hp); out.fire = (g.zones || []).map(z => z.kind).join();
              for (let i = 0; i < 40; i++) { g.update(.05); a.fx.update(.05); ally.x = h.x + 7; ally.z = h.z + .6; } out.burned = foes.some((e, i) => e.hp < after[i]); out.allyLost = 5000 - ally.hp; out.marks = a.fx.zones.length;
              h.x += 5; g.useAbility(h, 'frost'); for (let i = 0; i < 26; i++) { g.update(.05); a.fx.update(.05); } out.ice = g.zones.some(z => z.kind === 'ice'); out.slowed = foes.some(e => e.chillT > g.time); return out; }""")
            print('   ', r)
            check(r['hall'] == 8 and len(r['built']) == 3 and r['houseH'] > 3 and r['houseW'] > 4 and r['room'] > 5, 'buildings tower over people: a House is over 3 m tall and 4 m wide, the Town Hall room is roomy')
            check(r['cast'] and r['fire'] == 'fire' and r['burned'] and r['allyLost'] == 0 and r['marks'] >= 1, 'Fireball leaves the ground burning: enemies keep burning, allies are unharmed')
            check(r['ice'] and r['slowed'], 'Frost Nova leaves ice that slows enemies')
            page.wait_for_timeout(800); page.screenshot(path=str(OUT / 'spells.png'))
            check(not err_box(page) and not errors, 'buildings and spells: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()
        if my_turn():
            print('Hero view: troop orders and blocking')
            page, errors = open_game(p, base + 'index.html', 'play=battle,1', viewport={'width': 740, 'height': 360})
            r = page.evaluate("""() => { const a = window.bannerfall, g = a.game, p = a.pov, h = g.hero || g.units.find(u => u.team === 0 && u.d.hero), out = {};
              document.getElementById('bLead').click(); const cnt = t => g.units.filter(u => u.team === 0 && u.task.type === t).length;
              for (const w of ['near', 'all', 'arch', 'foot', 'cav']) out[w] = p.troops(w).length;
              p.update(.05); document.getElementById('bOrders').click(); out.open = !document.getElementById('povord').classList.contains('hide');
              out.small = [...document.querySelectorAll('#povord .btn, #bOrders, #bBlock')].filter(b => b.offsetWidth < 44 || b.offsetHeight < 44).length;
              const R = document.getElementById('povord').getBoundingClientRect(); out.fits = R.left >= 0 && R.right <= innerWidth && R.top >= 0 && R.bottom <= innerHeight;
              document.querySelector('[data-who=all]').click(); document.querySelector('[data-ord=follow]').click(); out.follow = cnt('follow'); out.closed = document.getElementById('povord').classList.contains('hide');
              p.who = 'arch'; p.order('hold'); out.held = out.follow - cnt('follow'); p.order('guard'); out.guard = cnt('follow');
              p.who = 'cav'; p.order('charge'); out.charge = cnt('amove'); const e = g.units.find(u => u.team === 1); p.target = e; p.who = 'foot'; p.order('attack'); out.attack = cnt('attack');
              h.yaw = Math.atan2(e.x - h.x, e.z - h.z); h.blocking = true; let hp = h.hp; g.damage(h, 50, e); out.blocked = hp - h.hp; h.blocking = false; hp = h.hp; g.damage(h, 50, e); out.open2 = hp - h.hp; return out; }""")
            print('   ', r)
            check(r['open'] and r['closed'] and r['fits'] and r['small'] == 0, 'Orders panel opens, fits the screen, has finger-sized buttons and closes after an order')
            check(r['follow'] == r['all'] > 0 and r['held'] == r['arch'] > 0 and r['guard'] == r['follow'] and r['charge'] == r['cav'] > 0 and r['attack'] == r['foot'] > 0, 'orders reach the chosen troops: all follow, archers hold then protect, riders charge, foot soldiers attack the target')
            check(0 < r['blocked'] < r['open2'] * .5, 'blocking turns most of a blow from the front')
            check(not err_box(page) and not errors, 'orders: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()
        if my_turn():
            print('Great moments: the opening, a new age, a wave, men behind a house, the last look')
            page, errors = open_game(p, base + 'index.html', 'play=survival,1,franks,romans', viewport={'width': 740, 'height': 360})
            r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game, M = a.moments, R = a.rts, w = ms => new Promise(r => setTimeout(r, ms)), out = {}, box = document.getElementById('moment');
              const till = async (f, ms = 9000) => { for (let t = 0; t < ms && !f(); t += 60) await w(60); return !!f(); }; M.clear(); R.dist = R.distT = 30; R.pitch = .92;
              M.begin('Franks against Romans', {}); out.title = await till(() => M.now && box.textContent.includes('against')); await till(() => R.pitch < .91 && R.dist > 32); out.high = R.distT > 31; out.home = await till(() => !M.fly); out.at = [R.distT, R.pitch];
              M.begin('Again', {}); await till(() => M.fly?.dist); dispatchEvent(new PointerEvent('pointerdown')); out.touch = !M.fly && R.distT === 30; M.clear();
              out.free = getComputedStyle(box).pointerEvents === 'none'; g.time = Math.max(1, g.time); g.applyTech(0, 'kingdom'); out.age = await till(() => /Iron Age/.test(box.textContent) && /Siege Workshop/.test(box.textContent)); M.clear();
              a.ai.nextWave = g.time; for (let i = 0; i < 60 && !a.ai.wave; i++) { g.update(.05); a.ai.update(.05); } out.wave = await till(() => /Wave 1 of 10/.test(box.textContent)); out.bar = await till(() => /Wave 1 of 10/.test(document.getElementById('battlebar').textContent));
              const G = [...a.figures.batches.values()].flatMap(b => b.ghosts || []); out.ghosts = G.some(m => m.visible && m.count > 0); a.settings.xray = false; await w(300); out.off = !G.some(m => m.visible); a.settings.xray = true;
              const h = g.blds.find(b => b.team === 0 && b.type === 'hall'); g.damage(h, 1e9, g.units.find(u => u.team === 1)); out.look = await till(() => a.story.on); out.words = document.querySelector('#story .scap').textContent; out.plain = !!document.querySelector('#story .plain');
              out.end = await till(() => document.getElementById('end').offsetParent !== null || !document.getElementById('end').classList.contains('hide')); out.done = !a.story.on; return out; }""")
            print('   ', r)
            check(r['title'] and r['high'] and r['home'] and r['at'] == [30, .92] and r['touch'] and r['free'], 'a match opens with its title while the camera glides down; a touch ends that at once')
            check(r['age'] and r['wave'] and r['bar'], 'a new age and the next wave are told in big letters, and Survival counts its waves')
            check(r['ghosts'] and r['off'], 'soldiers behind trees and houses show through, and Settings can switch that off')
            check(r['look'] and r['plain'] and 'Defeat' in r['words'] and r['end'] and r['done'], 'a match ends with a last look before the results')
            check(not err_box(page) and not errors, 'moments: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()
        if my_turn():
            print('Campaign: all twelve missions')
            L = re.findall(r"^  (\w+): \['\w+', '[^']+'\],$", (ROOT / 'src/lines.js').read_text(), re.M); V = json.loads((ROOT / 'assets/voices/voices.json').read_text()).get('story', {})
            check(len(L) > 40 and all(k in V and (ROOT / f'assets/voices/story_{k}.m4a').exists() for k in L), 'every line of the story has its recording (else: tools/voices.py --story)')
            page, errors = open_game(p, base + 'index.html')
            MIS = ['riverlands', 'riverlands', 'forest', 'sea', 'highland', 'riverlands', 'forest', 'riverlands', 'forest', 'riverlands', 'forest', 'highland']  # (from the eighth on: the Skyborn)
            for i, mp in enumerate(MIS):
                page.evaluate("m => localStorage.setItem('bf.map', m)", mp)
                page.goto(base + f'index.html?m={i}#mission={i},franks')
                for _ in range(90):
                    try:
                        if page.evaluate('!!window.bannerfall?.game?.mission && !document.getElementById("loading")'): break
                    except Exception: pass
                    time.sleep(1.5)
                s = page.evaluate("""async () => { const S = bannerfall.story, w = ms => new Promise(r => setTimeout(r, ms)), B = [...document.querySelectorAll('button')].find(b => /^Begin/.test(b.textContent.trim()) && b.offsetParent); B?.click(); await w(700);
                  const out = { on: S.on, n: S.list?.length || 0, cine: document.body.classList.contains('cine'), words: document.querySelector('#story p').textContent.length, big: document.querySelector('#story .btn').getBoundingClientRect().height >= 44, was: S.was?.x, foe: bannerfall.game.units.filter(u => u.d.boss).map(u => u.type).join() }; document.querySelector('#story').click(); await w(600); out.next = S.i; document.querySelector('#story .btn').click(); await w(200);
                  out.off = !S.on && !document.body.classList.contains('cine') && Math.abs(bannerfall.rts.focus.x - out.was) < 1; out.seen = localStorage.getItem('bf.scenes'); return out; }""")
                check(s['on'] and s['cine'] and s['n'] >= 2 and s['words'] > 9 and s['big'] and s['next'] == 1 and s['off'] and str(i) in (s['seen'] or ''), f"mission {i + 1} opens with a scene; a tap goes on, Skip ends it {s}")
                r = page.evaluate("""(i) => { const a = window.bannerfall, g = a.game, m = g.mission, out = { name: m.name, map: a.world?.MAP?.id, goals: m.goals.length };
                  const step = n => { for (let k = 0; k < n; k++) { g.update(.05); a.ai.update(.05); a.pov.unit && a.pov.update(.05); } }; step(40);
                  if (i === 2) { document.getElementById('bLead').click(); step(20); a.pov.order('follow'); step(20); out.led = !!g.ms.led; out.ord = !!g.ms.ord; out.boss = !!g.ms.boss?.alive; g.useAbility(g.hero, 'spin') || g.useAbility(g.hero, 'dawn'); step(20); out.abil = !!g.ms.abil; }
                  if (i === 3) { out.fleet = g.ms.fleet.length; out.hold = g.ms.hold.length; out.afloat = g.ms.fleet.every(u => u.alive); }
                  if (i === 5) { g.applyTech(0, 'castleage'); let s = null; const h = g.blds.find(b => b.team === 0 && b.type === 'hall');
                    for (let r = 8; r < 40 && !s; r++) for (let k = 0; k < 32 && !s; k++) { const x = Math.round(h.x + Math.cos(k / 32 * 6.283) * r), z = Math.round(h.z + Math.sin(k / 32 * 6.283) * r); if (g.canPlace('castle', x, z)) s = [x, z]; }
                    const c = g.placeBuilding(0, 'castle', s[0], s[1], true); out.train = g.train(c, 'guard'); step(700); out.held = g.ms.held | 0; out.wave = g.ms.wave; out.guards = g.ms.guards; }
                  if (i > 6) { out.civs = g.civKeys.join(); out.models = !g.blds.some(b => b.d.sky && !b.mesh); const K = b => g.kill(b), near = (o, d) => { g.hero.x = o.x + d; g.hero.z = o.z + d; }; step(i === 7 || i === 11 ? 3700 : i === 8 ? 1500 : 60); out.pods = (g.ms.pods || []).length;
                    if (i === 7) { g.ms.cells.forEach(K); step(200); out.dark = g.ms.dark && g.ms.guns.every(b => b.atkCd > 1); }
                    if (i === 8) out.night = g.cycle && g.env.tod / 600 > .73;
                    if (i === 10) { for (const o of g.ms.lost) { for (const u of o.men) if (u.alive) K(u); near(o.b, 4); step(4); } out.crews = g.ms.lost.every(o => o.found && o.L.every(u => !u.boarded)); g.useAbility(g.hero, 'strike', g.ms.boss); }
                    if (i === 11) out.friends = g.units.filter(u => u.team === 0 && u.d.sky).length; }
                  step(1200); out.t = g.time | 0; out.done = m.goals.map(x => !!x.done(g)); out.over = g.over || null; return out; }""", i)
                print('   ', r)
                check(r['goals'] >= 2 and r['t'] >= 60, f"mission {i + 1} ({r['name']}) loads and plays for a minute")
                if i in (2, 6, 10, 11): check(s['foe'] == {2: 'chief', 6: 'warlord', 10: 'blackknight', 11: 'admiral'}[i], f"mission {i + 1}: the villain is there in person ({s['foe']})")
                if i == 2:
                    w = page.evaluate("""async () => { const g = bannerfall.game, w = ms => new Promise(r => setTimeout(r, ms)); if (bannerfall.mode === 'pov') bannerfall.exitPOV(); g.over = 'win'; g.onEnd('win'); await w(2600); const on = bannerfall.story.on; let t = 0; while (document.getElementById('end').classList.contains('hide') && t++ < 60) await w(200); return [on, !document.getElementById('end').classList.contains('hide'), bannerfall.story.on]; }"""); check(w == [True, True, False], f'a win ends with a last look, then the results {w}')
                if i == 2: check(r['led'] and r['ord'] and r['abil'] and r['boss'], 'hero mission: Lead, Orders and a special attack tick off their goals')
                if i == 3: check(r['fleet'] == 2 and r['hold'] == 1 and r['afloat'], 'pirate mission: galleys afloat and a lookout on the island')
                if i == 5: check(r['train'] == 'ok' and r['held'] > 20 and r['wave'] >= 1 and r['guards'] >= 1, 'castle mission: the Castle trains Royal Guards and the hold timer runs')
                if i > 6: check('skyborn' in r['civs'] and r['models'] and (i not in (7, 8, 11) or r['pods']), 'Skyfall mission: the Skyborn are there, and pods fall')
                if i == 7: check(r['dark'], 'Falling Stars: without Reactors the guns are silent')
                if i == 8: check(r['night'], 'The Long Night: it is night')
                if i == 10: check(r['crews'], 'The Lost Crews: whoever is found steps out')
                if i == 11: check(r['friends'] >= 7, f"Two Worlds: friends from the stars come down ({r['friends']})")
            errors = [e for e in errors if 'load texture blob' not in e]  # (going on to the next mission cuts off pictures that were still loading)
            check(not err_box(page) and not errors, 'campaign: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()
        if my_turn():
            saved_games(p, base)
        if my_turn():
            heroes(p, base)
        if my_turn():
            print('God mode')
            page, errors = open_game(p, base + 'index.html?anim=1', 'play=skirmish,1&god', **desk)
            r = page.evaluate("""async () => { const a = window.bannerfall, g = a.game, A = await import(new URL('src/anim.js', location.href).href); await A.loadLazy();
              const h = g.blds.find(b => b.type === 'hall' && b.team === 0); g.cheat(0, 'res', true); g.cheat(0, 'build', true); g.cheatAge(0);
              const kinds = ['dragon', 'troll', 'demon', 'skeleton', 'warwagon', 'battlecar', 'ironclad'], n = kinds.map((t, i) => g.cheatSpawn(0, t, h.x + 5 + i * 2, h.z - 6, 1));
              g.cheatSpawn(1, 'knight', h.x + 18, h.z + 8, 2); const foes = g.units.filter(u => u.team === 1 && u.type === 'knight' && u.task.type === 'amove').length;
              const e = g.blds.find(b => b.type === 'hall' && b.team === 1); for (const u of g.units) if (u.team === 0 && u.d.god) g.command([u], e, e.x, e.z);
              for (let i = 0; i < 300; i++) { g.update(.05); a.ai.update(.05); if (i % 10 === 0) g.syncVisuals(.05, -1); }
              return { foes, on: g.god.on, spawned: n.reduce((s, x) => s + x, 0), res: g.T[0].w, age: g.T[0].age, dragon: !!g.units.find(u => u.type === 'dragon')?.batch.anim, iron: !!g.units.find(u => u.type === 'ironclad')?.batch.anim, btn: !document.getElementById('bGod').classList.contains('hide') }; }""")
            check(r['on'] and r['spawned'] == 7 and r['foes'] == 2 and r['res'] > 50000 and r['age'] >= 1 and r['dragon'] and r['iron'] and r['btn'], f'God mode: cheats work, dragon and monsters summon and fight {r}')
            page.wait_for_timeout(1000); page.screenshot(path=str(OUT / 'godmode.png'))
            check(not err_box(page) and not errors, 'god mode: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()

        if my_turn():
            for star in (False, True):
                print('Online play (two tabs, same-computer test link)' + (', the guest leads the Skyborn' if star else ''))
                H, herr = open_game(p, base + 'index.html?loop=1', '', viewport={'width': 1000, 'height': 600})
                G = H.context.new_page(); gerr = []; G.on('pageerror', lambda e: gerr.append(str(e))); G.bring_to_front(); G.goto(base + 'index.html?loop=1')
                for _ in range(320):  # two tabs share one software renderer here and the big maps take a while to build
                    if G.evaluate('!!window.bannerfall && !document.getElementById("loading")'): break
                    time.sleep(1.5)
                state = lambda pg: pg.evaluate("() => ({ url: location.href.slice(-30), loading: !!document.getElementById('loading'), online: !!document.getElementById('hOnline'), game: !!window.bannerfall })")
                print('   host', state(H), 'guest', state(G), herr[:2], gerr[:2])
                tap = lambda pg, sel: pg.evaluate(f"document.querySelector('{sel}').click()")  # plain DOM clicks: Playwright's 'stable' wait hangs with two tabs on one software renderer
                if star: G.evaluate('() => { bannerfall.cfg.osky = true; }')
                tap(H, '#hOnline'); tap(G, '#hOnline')  # a page in the background tab never looks 'stable' to Playwright
                H.bring_to_front()
                tap(H, '#bHost'); code = None
                for _ in range(40):
                    time.sleep(.5); mm = re.search(r'Your code: ([A-Z0-9]{5})', H.inner_text('#onlineMsg'))
                    if mm: code = mm.group(1); break
                check(bool(code), f'host gets a join code {code}')
                G.bring_to_front(); G.evaluate('c => { const e = document.querySelector("#joinCode"); e.value = c; e.dispatchEvent(new Event("input", { bubbles: true })); }', code or ''); tap(G, '#bJoin')
                for _ in range(180):  # up to 90 s: both tabs share one software renderer, and the host builds the whole game first
                    time.sleep(.5)
                    if G.evaluate('() => !!bannerfall.game && bannerfall.game.units.length > 0'): break
                r = G.evaluate("() => { const g = bannerfall.game; return { mine: g.units.filter(u => u.team === 0).length, blds: g.blds.length } }")
                check(r['mine'] >= 2 and r['blds'] >= 2, f'guest sees the battlefield {r}')  # 1 villager + Commander
                if star:  # his ship comes down first
                    check(G.evaluate("() => bannerfall.game.civKeys.join()").startswith('skyborn'), 'the guest has the Skyborn')
                    for _ in range(120):
                        if G.evaluate("() => bannerfall.game.blds.some(b => b.type === 'hall' && b.team === 0 && b.built)"): break
                        time.sleep(.5)
                    check(G.evaluate("() => bannerfall.game.units.filter(u => u.team === 0 && !u.boarded).length") >= 2, 'his ship has landed, and robot and Captain are out')
                G.evaluate("() => { const a = bannerfall, g = a.game, p = g.units.find(u => u.team === 0 && u.type === 'peasant'); window._p = p.id; a.select([p]); const t = g.nearestRes(p.x, p.z, g.civ[0].sky ? 'g' : 'w', 60); a.order(t, t.x, t.z); }")
                time.sleep(3); pid = G.evaluate('window._p')
                check(H.evaluate(f"() => bannerfall.game.units.find(u => u.id === {pid})?.task.type") == 'gather', "guest's orders are carried out on the host")
                if not star:  # the guest's numbered group is still his after the host's page has been loaded anew
                    G.evaluate("() => { const a = bannerfall; a.select(a.game.units.filter(u => u.team === 0)); a.groups.keep(2); }"); mine = "() => bannerfall.groups.of(2).map(u => u.type + u.id).sort().join()"
                    was = G.evaluate(mine); time.sleep(1); H.bring_to_front(); H.reload()
                    for _ in range(120):
                        time.sleep(.5)
                        try:
                            if H.evaluate('() => !!window.bannerfall?.game && !document.getElementById("loading")'): break
                        except Exception: pass
                    G.bring_to_front()
                    for _ in range(80):
                        time.sleep(.5)
                        if not G.evaluate('() => !!bannerfall.hold') and G.evaluate(mine): break
                    time.sleep(2); now = G.evaluate(mine); check(was and was == now, f"the guest's group outlives a reload of the host ({was} -> {now})")
                if not star:  # the guest aims an arrow by hand: the host lets it hit, and the guest sees it fly
                    H.evaluate("() => { const g = bannerfall.game, h = g.blds.find(b => b.team === 1 && b.type === 'hall'), u = g.spawnUnit(1, 'archer', h.x - 12, h.z - 2), e = g.spawnUnit(0, 'sword', h.x - 12, h.z - 10); e.d = { ...e.d, spd: 0, dmg: 0 }; e.hp = e.maxHp = 5000; window._u = u.id; window._e = e; }"); uid, eid = H.evaluate("() => [_u, _e.id]")
                    for _ in range(40):
                        time.sleep(.5)
                        if G.evaluate(f"() => bannerfall.game.units.some(u => u.id === {uid}) && bannerfall.game.units.some(u => u.id === {eid})"): break
                    r = G.evaluate("async ([U, E]) => { const a = bannerfall, g = a.game, P = a.pov, u = g.units.find(o => o.id === U), e = g.units.find(o => o.id === E), wait = s => new Promise(r => setTimeout(r, s * 1000)); a.setSetting('manual', true); a.enterPOV(u); P.setFirst(true); let seen = 0; const V = g.shootVisual; g.shootVisual = function (s, t) { if (t.spot) seen++; return V.apply(g, arguments); }; await wait(2);"
                                   " for (let i = 0; i < 4; i++) { const aim = () => { const dx = e.x - u.x, dz = e.z - u.z; P.yaw = Math.atan2(dx, dz); P.pitch = Math.atan2(e.y + 1 - P.piv.y, Math.hypot(dx, dz)); }; aim(); await wait(.4); aim(); P.trigger(true); await wait(.8); P.trigger(false); await wait(1.4); } a.setSetting('manual', false); a.exitPOV(); return seen; }", [uid, eid])
                    hurt = H.evaluate("() => Math.round(5000 - _e.hp)"); check(r > 0 and hurt > 0, f'online: the guest aims by hand, his arrow flies on both screens and hits (seen {r}, damage {hurt})')
                if not star:  # both bring the hero of their people; the guest's special attack is fought out by the host and seen by the guest
                    r = H.evaluate("() => { const g = bannerfall.game, h = g.units.find(u => u.team === 1 && u.d.hero && u.alive), e = g.spawnUnit(0, 'sword', h.x + 1.6, h.z + 1.6); e.d = { ...e.d, spd: 0, dmg: 0 }; e.hp = e.maxHp = 5000; window._e = e; return { mine: g.hero.type, his: h.type, id: h.id, e: e.id, k: g.abils?.(h) || null, own: [g.civ[0].champ, g.civ[1].champ] }; }"); check([r['mine'], r['his']] == r['own'], f"online: both bring the hero of their people ({r['mine']}, {r['his']})")
                    for _ in range(40):
                        time.sleep(.5)
                        if G.evaluate(f"() => bannerfall.game.units.some(u => u.id === {r['e']})"): break
                    s = G.evaluate("async ([U, E]) => { const a = bannerfall, g = a.game, u = g.units.find(o => o.id === U), wait = s => new Promise(r => setTimeout(r, s * 1000)); let cast = 0; const C = g.onCast; g.onCast = function () { cast++; return C?.apply(this, arguments); }; const M = Object.entries((await import(performance.getEntriesByType('resource').map(r => r.name).find(x => x.includes('/src/game.js')))).ABIL).filter(([, v]) => v.who === u.d.abil).map(([k]) => k); const e = g.units.find(o => o.id === E); for (const k of M) { g.useAbility(u, k, e); await wait(1.6); } return { type: u.type, M, cast }; }", [r['id'], r['e']])
                    hurt = H.evaluate("() => Math.round(5000 - _e.hp)"); check(s['cast'] >= 2 and hurt > 0, f"online: the guest's special attacks work ({s}, damage {hurt})")
                check(not herr and not gerr, f'online: no errors {herr[:2]} {gerr[:2]}')
                H.context.browser.close()

        if my_turn():
            print('Phone (touch, 740x360 landscape)')
            page, errors = open_game(p, base, 'play=skirmish,1,chinese,franks', viewport={'width': 740, 'height': 360}, has_touch=True, is_mobile=True, device_scale_factor=2)
            page.evaluate("() => { const a = window.bannerfall; a.select(a.game.units.filter(u => u.team === 0 && u.type === 'peasant')); a.hud.sig = ''; a.hud.updateCard(); }")
            page.wait_for_timeout(300)
            boxes = page.evaluate("[...document.querySelectorAll('#bottom .btn, #bottom .cbtn, #top .btn')].filter(b => b.getClientRects().length).map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), Math.round(r.width), Math.round(r.height), b.id || b.textContent.slice(0, 12)]; })")
            check(all(b[0] >= -1 and b[1] >= -1 and b[2] <= 741 and b[3] <= 361 for b in boxes), 'all buttons fit on a phone screen')
            small = [b for b in boxes if b[4] < 44 and b[5] < 44]
            check(not small, 'buttons are big enough to tap' + (f' (too small: {small})' if small else ''))
            page.screenshot(path=str(OUT / 'phone.png'))
            r = page.evaluate(BOXDRAG, 500)  # hold a finger still, then drag a box round the troops
            check(r['selected'] > 0 and r['dragPans'] > 1, f'touch: hold-then-drag boxes troops, and a plain drag pans afterwards {r}')
            r = page.evaluate("""() => { const a = bannerfall, m = document.getElementById('mini').getBoundingClientRect(); a.hud.mini.dispatchEvent(new PointerEvent('pointerdown', { clientX: m.left + m.width * .75, clientY: m.top + m.height * .25, bubbles: true }));
              dispatchEvent(new PointerEvent('pointerup', {})); return [a.rts.focus.x | 0, a.rts.focus.z | 0, a.hud.mini.width]; }""")
            check(abs(r[0] - 192) < 3 and abs(r[1] - 64) < 3 and r[2] == 512, f'tapping the minimap jumps there (whole map shown) {r}')
            r = page.evaluate("""() => { const g = bannerfall.game, h = g.blds.find(b => b.team === 0 && b.type === 'hall'); let n = 0; for (let cz = 4; cz < 252; cz++) for (let cx = 4; cx < 252; cx++) if (g.canPlace('dock', cx, cz)) n++; return n; }""")
            check(r > 200, f'plenty of shore where a Dock fits ({r} spots)')
            page.touchscreen.tap(400, 150); page.wait_for_timeout(6000)
            r = page.evaluate("""async () => { const out = [], S = bannerfall.sound, get = d => fetch(`assets/${d}/sfx.json`).then(r => r.ok ? r.json() : {}).catch(() => ({})), all = { ...await get('sfx'), ...await get('paid/sfx') };
                for (const k in all) if ((S.smp?.[k]?.length || 0) !== all[k]) out.push(`${k} ${S.smp?.[k]?.length || 0}/${all[k]}`); return { kinds: Object.keys(all).length, missing: out, on: S.ctx?.state }; }""")
            check(r['kinds'] > 20 and (not r['missing'] or r['on'] is None), f'every recorded sound has arrived {r}')
            check(not err_box(page) and not errors, 'phone: no errors ' + (err_box(page) + ' '.join(errors))[:300])
            page.context.browser.close()

    print(f'\n{("PART PASSED" if PART else "ALL TESTS PASSED") if not fails else str(len(fails)) + " TEST(S) FAILED"} — screenshots in {OUT}')
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
