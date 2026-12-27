// Small math + noise helpers (noise ported from prototype/Bannerfall-prototype.html).
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => t * t * (3 - 2 * t);
export function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function hash2(x, y) { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123; return h - Math.floor(h); }
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, o = 4) { let s = 0, a = .5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); n += a; f *= 2; a *= .5; } return s / n; }
export function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
export function segDist(px, pz, ax, az, bx, bz) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1; const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1); return Math.hypot(px - ax - dx * t, pz - az - dz * t); }
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const told = new Set();
/** A fault the game can carry on from: it goes to the console and the red box once, and is never thrown further, so one bad unit,
 *  effect or message can't freeze the game. */
export function oops(e) {
  const at = /([\w-]+\.js)[^\s()]*?:(\d+):\d+/.exec(e?.stack || ''), msg = String(e?.message || e).slice(0, 200) + (at ? ` (${at[1]} line ${at[2]})` : '');
  if (told.has(msg) || told.size >= 40) return; told.add(msg);
  console.error(e); globalThis.BF_ERR?.(msg);
}

/** One of the game's own files. If it doesn't come (a phone going from Wi-Fi to the mobile network), it is asked for once more. */
export const file = (url, again = true) => fetch(url).then(r => { if (!r.ok) throw Object.assign(new Error(`${url}: ${r.status}`), { no: r.status === 404 }); return r.arrayBuffer(); })
  .catch(e => { if (!again || e.no) throw e; return new Promise(ok => setTimeout(ok, 1000)).then(() => file(url, false)); });
/** The same for a list (JSON). */
export const fileJson = url => file(url).then(b => JSON.parse(new TextDecoder().decode(b)));
/** Friend or enemy, whatever colours the two peoples wear: yours is always green, the enemy's always red. For every mark that tells them apart
 *  (rings on the ground, marks over heads in hero view, the small map, the shapes behind trees); cloth and banners keep the people's colour. */
export const SIDE = [{ ring: 0x62ff8c, map: '#2fc45a', dot: '#7dffa0' }, { ring: 0xff2a1a, map: '#e0301c', dot: '#ff5540' }];
