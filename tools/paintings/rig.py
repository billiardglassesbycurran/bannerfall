"""Plays the real game in headless Chrome on the real graphics card, for the studio (studio.py).

    with game('play=skirmish,1,franks,romans', size=(915, 412), touch=True, q='med') as g: g.sim(120); g.js("...JavaScript..."); g.wait(1.5); g.shot('name.png')
"""
import functools, http.server, pathlib, threading, time, contextlib
from playwright.sync_api import sync_playwright

PROJECT = pathlib.Path(__file__).resolve().parents[2]


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store'); super().end_headers()


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256
    daemon_threads = True


SIM = """(secs) => { const a = window.bannerfall, g = a.game; let err = null;
  try { for (let i = 0; i < secs * 20 && !g.over; i++) { g.update(.05); a.ai && a.ai.update(.05); if (i % 10 === 0) { g.syncVisuals(.05, -1); a.hud.update(.05); } } } catch (e) { err = String(e.stack || e); }
  const n = t => g.units.filter(u => u.alive && u.team === t).length;
  return { err, t: Math.round(g.time), over: g.over, mine: n(0), enemy: n(1), age: [g.T[0].age, g.T[1].age] }; }"""

FPS = """(secs) => new Promise(done => { const a = window.bannerfall, r = a.renderer, d = []; let last = performance.now(), t0 = last, n0 = 0;
  const was = r.info.autoReset; r.info.autoReset = false; r.info.reset();
  const f = () => { const n = performance.now(); d.push(n - last); last = n; n0++; if (n - t0 < secs * 1000) requestAnimationFrame(f); else { d.shift(); d.sort((x, y) => x - y);
    const c = r.info.render.calls, t = r.info.render.triangles; r.info.autoReset = was;
    const q = p => +d[Math.min(d.length - 1, Math.floor(d.length * p))].toFixed(1); done({ fps: +(d.length / (n - t0) * 1000).toFixed(1), p50: q(.5), p95: q(.95), max: q(1), callsPerFrame: Math.round(c / n0), trisPerFrame: Math.round(t / n0), geos: r.info.memory.geometries, texs: r.info.memory.textures }); } };
  requestAnimationFrame(f); })"""


class G:
    def __init__(self, page, errors, base): self.page, self.errors, self.base = page, errors, base
    def js(self, code, arg=None): return self.page.evaluate(code, arg)
    def sim(self, secs): return self.page.evaluate(SIM, secs)
    def fps(self, secs=3): return self.page.evaluate(FPS, secs)
    def wait(self, s): self.page.wait_for_timeout(int(s * 1000))
    def shot(self, path): pathlib.Path(path).parent.mkdir(parents=True, exist_ok=True); self.page.screenshot(path=str(path), **({"type":"jpeg","quality":85} if str(path).endswith("jpg") else {})); return path
    def throttle(self, rate): self.page.context.new_cdp_session(self.page).send('Emulation.setCPUThrottlingRate', {'rate': rate})
    def errbox(self): return self.page.evaluate("document.getElementById('err').textContent")
    def ready(self):
        for _ in range(240):
            try:
                if self.page.evaluate('!!window.bannerfall && !document.getElementById("loading")'): return True
            except Exception: pass
            time.sleep(.5)
        raise TimeoutError('game did not finish loading: ' + self.errbox() + str(self.errors[:3]))


@contextlib.contextmanager
def game(hash_='', size=(1280, 720), touch=False, q='med', root=PROJECT, gpu=True, dpr=None, store=None, query='', real=False, wait=True, headless=True):
    httpd = Server(('127.0.0.1', 0), functools.partial(Quiet, directory=str(root)))
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{httpd.server_address[1]}/'
    args = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu'] if gpu else ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
    if not real: args.append('--mute-audio')
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=args, headless=headless)
        ctx = dict(viewport={'width': size[0], 'height': size[1]})
        if touch: ctx.update(has_touch=True, is_mobile=True, device_scale_factor=dpr or 2.6)
        elif dpr: ctx['device_scale_factor'] = dpr
        context = browser.new_context(**ctx)
        import json
        s = dict({'bf.quality': q} if q else {}, **(store or {}))
        context.add_init_script('try { const s = ' + json.dumps(s) + '; for (const k in s) if (localStorage.getItem(k) === null) localStorage.setItem(k, s[k]); } catch (e) {}')
        page = context.new_page(); errors = []
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)[:400]))
        page.on('console', lambda m: errors.append('console: ' + m.text[:400]) if m.type == 'error' and 'favicon' not in m.text else None)
        page.goto(base + query + ('#' + hash_ if hash_ else ''))
        g = G(page, errors, base)
        try:
            if wait: g.ready()
            yield g
        finally:
            browser.close(); httpd.shutdown(); httpd.server_close()
