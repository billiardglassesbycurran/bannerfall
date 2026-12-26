// The first seconds: the loading screen with its bar, the offline helper (sw.js), a plain word when something can't load, and noticing a newer version.
// It starts the game itself (main.js), which takes the loading screen away when it is ready.
const $ = id => document.getElementById(id), V = window.BF_VERSION, local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname), sw = local ? null : navigator.serviceWorker, wait = ms => new Promise(r => setTimeout(r, ms));
const up = () => !$('loading');
performance.setResourceTimingBufferSize?.(1000);

// ---------- the bar ----------
// Counted in bytes of the files that have arrived (from the internet or from this device). How many there are in all is known from the last time.
let got = 0, all = 23e6, step = 0, last = performance.now(), slow = 0, kind = 'bf.bytes';
try { if (/[#&](play|mission|resume)=/.test(location.hash) || sessionStorage.getItem('bf.live')) { kind += '.game'; all = 40e6; } all = +localStorage.getItem(kind) || all; } catch { /* storage blocked */ } // (straight into a game there is more to load)
const draw = () => { const f = got / all, p = Math.min(.82, f < .9 ? f * .82 : .82 - .082 * Math.exp((.9 - f) * 8)), b = $('lbar'); if (b) b.firstElementChild.style.transform = `scaleX(${Math.max(p, step).toFixed(3)})`; };
new PerformanceObserver(l => {
  const L = l.getEntries().filter(e => !e.name.includes('files.json?t=')); if (!L.length) return; // (not the question whether the internet is there)
  for (const e of L) got += e.encodedBodySize || e.transferSize || 0; last = performance.now(); if (slow) { slow = 0; carryOn(); } if (!up()) draw();
}).observe({ type: 'resource', buffered: true });
/** main.js says what it is doing now, and how far along that is (0-1). */
window.BF_STEP = (text, at) => { last = performance.now(); performance.mark(text); if (up()) return; $('ltext').textContent = text; step = at; draw(); };

/** Loading has stopped: say so in plain words, with a button. */
function stuck(title, text, detail) {
  const box = $('lfail'); if (!box) return; box.replaceChildren(); $('err').classList.add('hide'); $('ltext').classList.add('hide'); $('lbar').classList.add('hide'); box.classList.remove('hide');
  for (const [tag, t] of [['b', title], ['span', text], ['small', detail]]) if (t) { const e = document.createElement(tag); e.textContent = t; box.append(e); }
  const b = document.createElement('button'); b.className = 'btn go'; b.textContent = 'Try again'; b.addEventListener('click', () => location.reload()); box.append(b);
}
const carryOn = () => { if (up()) return; $('lfail').classList.add('hide'); $('ltext').classList.remove('hide'); $('lbar').classList.remove('hide'); };
// nothing has arrived for a while: is it the connection, or just slow?
const watch = setInterval(async () => {
  if (up()) { clearInterval(watch); return; } if (performance.now() - last < 20000 || document.hidden) return; last = performance.now(); slow++;
  const alive = await Promise.race([fetch('assets/files.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.ok, () => false), wait(10000).then(() => false)]); if (up()) return;
  if (alive && slow < 3) { carryOn(); $('ltext').textContent = 'A slow connection: still loading…'; }
  else if (alive) stuck('This takes longer than it should', 'Trying again usually helps: what has arrived is kept.'); // (one file never answers)
  else stuck('No connection', 'The game can\'t reach the internet. Check your signal or Wi-Fi.');
}, 2000);

// ---------- the offline helper ----------
/** Registers this version's helper. When an older one is still at work, the new one gets a moment to take over: it knows which files have changed. */
async function helper() {
  if (!sw) return; const file = 'sw.js?v=' + V, mine = () => sw.controller?.scriptURL.endsWith(file), had = !!sw.controller;
  const reg = sw.register(file); reg.catch(() => {}); if (!had || mine()) return;
  await Promise.race([new Promise(ok => sw.addEventListener('controllerchange', ok, { once: true })), reg.then(() => new Promise(() => {}), () => {}), wait(8000)]); // (it took over, it can't be fetched, or it takes too long)
}
/** The game is up: the helper keeps everything that was loaded, so the next start needs no internet. */
async function keepAll() {
  const list = performance.getEntriesByType('resource').map(e => e.name.split('#')[0].replace(/&again=\d/, '')).filter(n => !/\/music\//.test(n));
  const r = await sw?.ready; r?.active?.postMessage({ keep: [...new Set(list)] });
}

/** Back after a while: has a newer version been published? In the menu it is fetched at once; a running game is never disturbed. */
let asked = Date.now();
document.addEventListener('visibilitychange', async () => {
  if (document.hidden || local || !up() || Date.now() - asked < 6e5) return; asked = Date.now();
  try { const t = await (await fetch('./', { cache: 'no-cache' })).text(), v = /BF_VERSION = '([\d.]+)'/.exec(t)?.[1]; if (v && v !== V && !window.bannerfall?.game && !$('home').classList.contains('hide')) location.reload(); } catch { /* no signal */ }
});

await helper();
try {
  const game = await import('./main.js'); clearInterval(watch); try { localStorage.setItem(kind, got); sessionStorage.removeItem('bf.again'); } catch { /* storage blocked */ }
  got = 0; all = 1e12; // (should the bar come back, main.js says how far it is)
  Promise.race([game.settled, wait(60000)]).then(() => wait(3000)).then(keepAll);
} catch (e) {
  console.error(e); clearInterval(watch); const m = String(e?.message || e);
  if (/webgl/i.test(m)) stuck('This browser can\'t draw 3D', 'Update your browser (Chrome works best), or switch on "Use graphics acceleration" in its settings.', m);
  else if (/import|fetch|module/i.test(m) && window.BF_AGAIN?.()) $('ltext').textContent = 'One moment, trying again…'; // (index.html)
  else if (/import|fetch|module/i.test(m)) stuck('The game could not be loaded', 'Check your internet connection.', m);
  else stuck('The game could not start', 'Please try again. If it keeps happening, send a picture of this message.', m);
}
