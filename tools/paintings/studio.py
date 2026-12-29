"""The studio: the game's own world as a stage set. stage(...) opens a match, hides every button and stops the computer player; in the page, V helps to place
soldiers (V.put, V.army), clear and find open ground (V.clear, V.open) and point the camera (V.look, V.near); mood() sets the light of the hour, big() takes the
picture, and V.cut cuts figures out against nothing, under studio lights."""
import contextlib, os, pathlib
from rig import game, PROJECT as R
RAW = (os.environ.get('BF_RAW') or str(R / 'assets/incoming/menu')) + '/'; pathlib.Path(RAW).mkdir(parents=True, exist_ok=True)  # (raw pictures: not part of the game, not in git)
JS = """() => { const a = bannerfall, g = a.game, st = document.createElement('style'); st.textContent = 'body > *:not(canvas){visibility:hidden!important}#hurtfx{display:none!important}'; document.head.append(st); for (const c of document.querySelectorAll('canvas')) if (c !== a.renderer.domElement) c.style.display = 'none'; if (g.fow) { g.fow.was = false; }
  a.settings.rings = false; a.settings.xray = false; a.settings.auto = false; a.settings.pace = false; try { g.cheat(0, 'reveal', true); } catch {} g.cycle = false; a.moments?.clear(); a.ai.update = () => {};
  const V = window.V = { p: [0, 5, 0], at: [0, 0, 0], fov: 40, still: false }, cam = a.camera;
  const put = () => { a.setFov(V.fov); cam.position.set(...V.p); cam.up.set(Math.sin(V.roll || 0), Math.cos(V.roll || 0), 0); cam.lookAt(...V.at); cam.updateMatrixWorld(); };
  a.rts.update = put; const up = a.pov.update.bind(a.pov); a.pov.camera = put;
  V.sky = (tod, w = {}) => { g.env.tod = tod * 600; Object.assign(g.env, { cloud: 0, rain: 0, mist: 0, weather: 'clear' }, w); };
  V.hero = u => { a.possess ? a.possess(u) : a.enterPOV(u); }; V.near = (u, d, h, ang, lh = 1.5, fov = 32) => { const y = u.y; V.p = [u.x + Math.sin(u.yaw + ang) * d, y + h, u.z + Math.cos(u.yaw + ang) * d]; V.at = [u.x, y + lh, u.z]; V.fov = fov; };
  V.units = t => g.units.filter(u => u.type === t); return Object.keys(a).join(' '); }"""
@contextlib.contextmanager
def stage(hash_, size=(1600,900), dpr=1.25, q='ultra', store=None):
    with game(hash_, size=size, dpr=dpr, q=q, root=R, store={'bf.settings': '{"fog":false,"rings":false,"xray":false,"pace":false,"auto":false}', **(store or {})}) as g:
        g.wait(1); g.js(JS); yield g
        if g.errors or g.errbox(): print('ERR', g.errors[:3], g.errbox())

CUT = """async () => { const T = await import('three'), a = bannerfall, s = a.scene, r = a.renderer, cam = a.camera, L = {};
  const dir = (k) => { const l = L[k] = new T.DirectionalLight(0xffffff, 0); l.layers.enableAll(); s.add(l, l.target); return l; }; dir('rim'); dir('rim2'); dir('fill');
  /** o: keep(object) = what is in the picture; key/rim/rim2/fill = [colour, strength, yaw round the figure (0 = from the camera), height]; amb */
  V.cut = (w, h, o) => { const vis = new Map(), sun = s.children.find(c => c.isDirectionalLight && c.castShadow), hemi = s.children.find(c => c.isHemisphereLight), keep = new Set(o.keep);
    for (const c of s.children) { vis.set(c, c.visible); if (!c.isLight && !(c.type === 'Object3D' && !c.children.length)) c.visible = c.visible && keep.has(c); }
    const was = [sun.position.clone(), sun.color.clone(), sun.intensity, hemi.intensity, hemi.color.clone(), hemi.groundColor.clone(), s.environmentIntensity, r.toneMappingExposure, sun.target.position.clone()], at = new T.Vector3(...V.at);
    const base = Math.atan2(V.p[0] - V.at[0], V.p[2] - V.at[2]), set = (l, q, d = 9) => { if (!q) { l.intensity = 0; return; } l.color.set(q[0]); l.intensity = q[1]; const y = base + q[2]; l.target.position.copy(at); l.target.updateMatrixWorld(); l.position.set(at.x + Math.sin(y) * d, at.y + q[3] * d, at.z + Math.cos(y) * d); l.updateMatrixWorld(); };
    set(sun, o.key, 30); for (const k of ['rim', 'rim2', 'fill']) set(L[k], o[k]); hemi.intensity = o.amb?.[1] ?? .5; hemi.color.set(o.amb?.[0] ?? '#8fa6d0'); hemi.groundColor.set(o.amb?.[2] ?? '#3a2a22'); s.environmentIntensity = o.env ?? .6; r.toneMappingExposure = o.exp ?? 1.05;
    const sz = r.getSize(new T.Vector2()), pr = r.getPixelRatio(), ca = r.getClearAlpha(), bg = s.background; s.background = null; r.setRenderTarget(null); r.setPixelRatio(1); r.setSize(w, h, false); cam.aspect = w / h; cam.fov = V.fov; cam.updateProjectionMatrix(); cam.position.set(...V.p); cam.up.set(0, 1, 0); cam.lookAt(...V.at); cam.updateMatrixWorld();
    r.setClearAlpha(0); r.shadowMap.needsUpdate = true; r.autoClear = true; r.render(s, cam); const url = r.domElement.toDataURL('image/png');
    r.setPixelRatio(pr); r.setSize(sz.x, sz.y, false); r.setClearAlpha(ca); s.background = bg; cam.aspect = sz.x / sz.y; cam.updateProjectionMatrix(); for (const [c, v] of vis) c.visible = v; for (const k in L) L[k].intensity = 0;
    sun.position.copy(was[0]); sun.color.copy(was[1]); sun.intensity = was[2]; hemi.intensity = was[3]; hemi.color.copy(was[4]); hemi.groundColor.copy(was[5]); s.environmentIntensity = was[6]; r.toneMappingExposure = was[7]; sun.target.position.copy(was[8]); return url; };
  V.people = () => { const l = []; for (const b of a.figures.batches.values()) l.push(...(b.meshes || [])); for (const k of Object.keys(a.pov)) { const v = a.pov[k]; if (v?.mesh?.isObject3D) l.push(v.mesh); } return l; }; }"""
import base64
def save(url, path): open(path,'wb').write(base64.b64decode(url.split(',')[1]))

MOOD = """async () => { const T = await import('three'), a = bannerfall, s = a.scene, r = a.renderer, W = await import(new URL('src/world.js', location.href).href), MM = await import(new URL('src/models.js', location.href).href), F = await import(new URL('src/fow.js', location.href).href);
  const sun = s.children.find(c => c.isDirectionalLight && c.castShadow), hemi = s.children.find(c => c.isHemisphereLight), R0 = r.render.bind(r); V.W = W; V.T = T; V.FOW = F.FOW;
  r.render = (sc, c) => { const m = V.m; if (m && sc === s) { const S = W.SKY; if (m.top) { S.top.value.set(m.top); S.mid.value.set(m.mid); S.bot.value.set(m.bot); } if (m.glow && S.glow) S.glow.value.set(m.glow); if (m.sun) { sun.color.set(m.sun[0]); sun.intensity = m.sun[1]; } if (m.hemi) { hemi.color.set(m.hemi[0]); hemi.intensity = m.hemi[1]; if (m.hemi[2]) hemi.groundColor.set(m.hemi[2]); }
      if (m.fog) { s.fog.color.set(m.fog); s.fog.near = m.near ?? 60; s.fog.far = m.far ?? 300; } if (m.env !== undefined) s.environmentIntensity = m.env; if (m.exp) r.toneMappingExposure = m.exp; MM.RINGS.on = false; MM.RINGS.hide = true; if (V.hide) for (const o of V.hide()) o.visible = false; } R0(sc, c); };
  const flat = (o, f) => { f(o); for (const c of o.children) flat(c, f); }; V.flat = flat;
  V.y = (x, z) => Math.max(W.heightAt(x, z), W.WL); V.look = (px, py, pz, x, y, z, fov = 38, roll = 0) => { V.p = [px, V.y(px, pz) + py, pz]; V.at = [x, V.y(x, z) + y, z]; for (const q of W.resources) if (q.alive && !q.animal && Math.hypot(q.x - px, q.z - pz) < 4.5) W.takeRes(q, q.amt + 1); V.fov = fov; V.roll = roll; };
  V.clear = (x, z, rad) => { for (const q of W.resources) if (q.alive && !q.animal && Math.hypot(q.x - x, q.z - z) < rad) W.takeRes(q, q.amt + 1); for (const q of W.animals) if (Math.hypot(q.x - x, q.z - z) < rad + 6) { q.x = q.tx = 4; q.z = q.tz = 4; } };
  V.open = (rad = 24, ok = () => true) => { let best = null, bs = 1e9; for (let x = 40; x < 216; x += 4) for (let z = 40; z < 216; z += 4) { if (!ok(x, z)) continue; let lo = 1e9, hi = -1e9, bad = 0; for (let i = 0; i < 40; i++) { const a = i * 2.4, r = rad * Math.sqrt(i / 40), h = W.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r); lo = Math.min(lo, h); hi = Math.max(hi, h); if (h < W.WL + .3) bad++; } for (const b of bannerfall.game.blds) if (Math.hypot(b.x - x, b.z - z) < rad + 12) bad += 9; const sc = (hi - lo) + bad * 3; if (sc < bs) { bs = sc; best = [x, z]; } } V.clear(best[0], best[1], rad); return best; };
  V.put = (t, type, x, z, yaw) => { const u = bannerfall.game.spawnUnit(t, type, x, z); u.x = x; u.z = z; u.yaw = yaw; u.stance = 'hold'; return u; };
  V.army = (t, rows, x, z, yaw, gap = 1.9) => { const l = [], c = Math.cos(yaw), s2 = Math.sin(yaw); rows.forEach((row, r) => row.forEach((k, i) => { if (!k) return; const lx = (i - (row.length - 1) / 2) * gap, lz = -r * gap * 1.25; l.push(V.put(t, k, x + lx * c + lz * s2 + Math.random() * .3, z - lx * s2 + lz * c + Math.random() * .3, yaw + Math.random() * .16 - .08)); })); return l; }; }"""
SUNSET = "{top:'#3a3f7a',mid:'#d0683c',bot:'#ffb765',glow:'#ff7a2a',sun:['#ffae62',5.2],hemi:['#8f86c4',.55,'#5a3a2a'],fog:'#d98a55',near:40,far:330,env:.5,exp:1.12}"
GOLD = "{top:'#4b7ab8',mid:'#e8b878',bot:'#ffe2a6',glow:'#ffb050',sun:['#ffd08a',4.6],hemi:['#a9b8dc',.6,'#6a5236'],fog:'#e6c08a',near:60,far:380,env:.6,exp:1.08}"
NIGHT = "{top:'#0a1230',mid:'#1f3560',bot:'#3f5f8c',glow:'#5f86c0',sun:['#9dbcff',2.1],hemi:['#4a64a8',.5,'#1a1a2a'],fog:'#2b4470',near:25,far:240,env:.35,exp:1.25}"
BLOOD = "{top:'#1c1526',mid:'#8e2f1c',bot:'#ff7a34',glow:'#ff5a1a',sun:['#ff8a4a',4.6],hemi:['#6a5a86',.5,'#3a1a12'],fog:'#a8482a',near:25,far:260,env:.4,exp:1.12}"
TEAL = "{top:'#0c1838',mid:'#2f6f8c',bot:'#f0a870',glow:'#ff9a5a',sun:['#ffc08a',3.6],hemi:['#6fa6d0',.6,'#2a2a30'],fog:'#58879c',near:30,far:300,env:.45,exp:1.12}"
DAY = "{top:'#3f7cc4',mid:'#a9d0ec',bot:'#eef0dc',glow:'#ffe6b0',sun:['#fff0cc',4.2],hemi:['#bcd4f0',.65,'#6a6040'],fog:'#c6d8dc',near:80,far:420,env:.7,exp:1.04}"
def mood(g, m, tod=.69, w=''): g.js("()=>{V.sky(%s,{%s});V.m=%s}" % (tod, w, m))
def big(g, name, wait=.8): g.wait(wait); g.shot(RAW + name + '.png')
