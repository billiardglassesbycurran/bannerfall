// The game's own cache: it starts fast on a weak signal, runs without one as a home-screen app, and an update only downloads what has changed.
//  - Code (src/, three.js): a cache per version, 'bannerfall-<version>'. Addresses carry ?v=VERSION, so a stored copy never goes stale.
//  - Art (assets/): one cache that stays, 'bf-art'. assets/files.json (tools/art.py) has the fingerprint of every file; a file is kept under its
//    fingerprint, whatever version the page asks for, and what arrives is checked against it before it is kept.
// Nothing is thrown away until the page says that the new version is complete (message 'keep' from src/boot.js).
const VERSION = new URL(self.location).searchParams.get('v') || 'dev', CODE = 'bannerfall-' + VERSION, ART = 'bf-art';
const HERE = new URL('./', self.location).href, LIST = HERE + 'assets/files.json?v=' + VERSION, CDN = 'https://cdn.jsdelivr.net/';
const artKey = (path, is) => new URL(`assets/${path}?is=${is}`, HERE).href;
const print = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].slice(0, 6).map(b => b.toString(16).padStart(2, '0')).join('');
let listP = null;
/** path in assets/ -> fingerprint, as it was when this version was published. */
const list = () => listP || (listP = caches.open(CODE).then(async c => { let r = await c.match(LIST); if (!r) { r = await fetch(LIST); if (r.ok) await c.put(LIST, r.clone()); } return r.ok ? r.json() : {}; }).catch(() => { listP = null; return {}; }));
const put = async (name, key, r) => { try { await (await caches.open(name)).put(key, r); } catch { /* no space left: the game still runs, it just isn't kept */ } };

self.addEventListener('install', e => e.waitUntil(list().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url); if (req.method !== 'GET') return;
  if (req.mode === 'navigate') { const at = url.origin + url.pathname; if (at === HERE || at === HERE + 'index.html') e.respondWith(page(at + url.search)); return; } // (the credits or the prototype are left to the browser)
  if (req.headers.has('range') || req.destination === 'audio') return; // streamed music: let the browser handle it (Safari needs real range requests)
  const r = answer(req, e); if (r) e.respondWith(r);
});
/** The response for one of the game's files, or null when it is none of ours. */
function answer(req, e) {
  const url = new URL(req.url); if (url.href.startsWith(CDN)) return code(req);
  if (!url.href.startsWith(HERE)) return null; const path = url.href.slice(HERE.length).replace(/[?#].*/, '');
  if (path.startsWith('assets/')) return /^assets\/(music\/|turn\.json|files\.json)/.test(path) ? null : art(req, decodeURIComponent(path.slice(7)), url.searchParams.get('v'), e);
  return url.searchParams.has('v') ? code(req, url.searchParams.get('v') !== VERSION) : null;
}

/** The game page: the newest from the internet; without a signal, or after 4 seconds without an answer, the stored one. */
async function page(address) {
  const net = fetch(address, { cache: 'no-cache' }), stored = (await (await caches.open(CODE)).match(HERE)) || (await caches.match(HERE)); if (!stored) return net;
  return Promise.race([net.then(r => (r.ok ? r : stored), () => stored), new Promise(ok => setTimeout(ok, 4000, stored))]);
}
/** Code: once stored it is always right. `other`: it belongs to another version of the page, so it isn't kept here. */
async function code(req, other) {
  const c = await caches.open(CODE), mine = await c.match(req); if (mine) return mine;
  const old = await caches.match(req); if (old) { if (!other) await put(CODE, req, old.clone()); return old; } // (three.js, kept by the version before)
  let r = await fetch(req); if (r.status >= 500) { await new Promise(ok => setTimeout(ok, 800)); r = await fetch(req); } // (the server was busy for a moment)
  if (r.ok && !other) await put(CODE, req, r.clone()); return r;
}
/** Art: from the cache when we have it with the right fingerprint, else from the version before this cache existed, else from the internet. */
async function art(req, path, v, e) {
  const is = v === null || v === VERSION ? (await list())[path] : null, c = await caches.open(ART);
  if (!is) return fetch(req).catch(async err => (await c.match(HERE + 'assets/' + path, { ignoreSearch: true })) || (await caches.match(req)) || Promise.reject(err)); // unknown, or another version's page: only without a signal
  const key = artKey(path, is), hit = await c.match(key); if (hit) return hit;
  for (const k of await caches.keys()) if (k !== ART && k !== CODE) { // 0.58.0 and older kept the art with the code
    const old = await (await caches.open(k)).match(HERE + 'assets/' + path, { ignoreSearch: true }); if (old && (await print(await old.clone().arrayBuffer())) === is) { await put(ART, key, old.clone()); return old; }
  }
  const r = await fetch(req);
  if (r.ok && r.type === 'basic') { const copy = r.clone(), keep = copy.arrayBuffer().then(async b => { if ((await print(b)) === is) await put(ART, key, new Response(b, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } })); }).catch(() => {}); e?.waitUntil(keep); if (!e) await keep; }
  return r;
}

/** The page is up and sends the addresses of everything it has loaded. What went past this worker (the first visit starts without it) is stored too,
 *  mostly from the browser's own cache. Only then is the page itself stored, and what this version doesn't use thrown away: until an update is
 *  complete, a start without a signal still finds the whole version before it. */
self.addEventListener('message', e => { if (Array.isArray(e.data?.keep)) e.waitUntil(keep(e.data.keep)); });
async function keep(addresses) {
  try {
    for (const a of addresses) await answer(new Request(a, { cache: 'force-cache' }), null);
    const c = await caches.open(CODE); if (!(await c.match(HERE))) { const r = await fetch(HERE, { cache: 'no-cache' }); if (!r.ok || !(await r.clone().text()).includes(`BF_VERSION = '${VERSION}'`)) return; await c.put(HERE, r); } // (it must be this very version: page and code belong together)
  } catch { return; } // the signal went away: next time
  const L = await list(), used = new Set(Object.entries(L).map(([p, is]) => artKey(p, is))), c = await caches.open(ART); if (!used.size) return;
  for (const k of await c.keys()) if (!used.has(k.url)) await c.delete(k);
  for (const k of await caches.keys()) if (k.startsWith('bannerfall-') && k !== CODE) await caches.delete(k);
}
