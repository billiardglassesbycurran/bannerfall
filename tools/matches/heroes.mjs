// How strong is each hero? node tools/matches/heroes.mjs [fights]  (no graphics, about 20 seconds)
// Every hero of the game stands alone against twenty swordsmen (how many does he fell?), then leads ten men against twenty, then meets the Commander and four knights; he uses his special attacks the way the computer does.
import { SRC } from './hooks.mjs';
globalThis.window = globalThis; globalThis.location = { hash: '#map=riverlands' }; globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; globalThis.setTimeout = () => 0;
const G = await import(SRC + 'game.js'), W = await import(SRC + 'world.js'), A = await import(SRC + 'ai.js'), D = await import(SRC + 'data.js');
let s = 1; Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
let slot = 0; const batch = { free: [], used: 0, cap: 1e9, alloc: () => slot++, release() {}, set() {} }, figures = { get: () => batch, setAge() {}, flush() {}, reset() {} }, scene = { add() {}, remove() {} };
const N = +process.argv[2] || 6, PEOPLE = ['franks', 'romans', 'chinese', 'norse', 'mongols'], WHO = [['hero', 'franks'], ['wizard', 'franks'], ...PEOPLE.map(c => [D.CIVS[c].champ, c])];
let cx = 0, cz = 0, best = 1e9; for (let z = 40; z < W.SIZE - 40; z += 6) for (let x = 40; x < W.SIZE - 40; x += 6) { let bad = 0; for (let j = -18; j <= 18; j += 2) for (let i = -18; i <= 18; i += 2) if (!W.cellWalk(x + i, z + j)) bad++; if (bad < best) { best = bad; cx = x; cz = z; } }
/** One fight: his side (team 1, led by the computer's hands) against theirs. Returns how it ended. */
function fight(kind, civ, mates, foes, seed, foeCiv = 'franks') {
  s = seed * 7919 + 17; const jit = () => (Math.random() - .5) * 3, g = new G.Game({ scene, figures, Q: { shadow: 0 }, mode: 'battle', diff: 2, civs: [foeCiv, civ] }); g.syncVisuals = () => {}; g.checkEnd = () => {}; g.toast = () => {}; g.cycle = false;
  for (const T of g.T) { T.age = 2; T.cap = 99; } const ais = [1, 0].map(t => new A.AI(g, t)), H = g.spawnUnit(1, kind, cx - 8 + jit(), cz + jit()); for (const a of ais) a.D = { ...a.D, feat: 2.5 };
  mates.forEach((t, i) => g.spawnUnit(1, t, cx - 6 + jit() * .4, cz - 5 + i * 1.2)); foes.forEach((t, i) => g.spawnUnit(0, t, cx + 7 + (i % 3) * 1.3 + jit(), cz - 4 + (i / 3 | 0) * 1.6 + jit())); const F = g.units.filter(u => u.team === 0), M = g.units.filter(u => u.team === 1);
  let n = 0; while (g.time < 90) { if (!(n++ % 10)) { for (const u of g.units) if (u.alive && u.task.type !== 'attack') { const e = g.nearestEnemy ? g.nearestEnemy(u, 40, 1) : null; if (e) g.command([u], e, e.x, e.z); } for (const a of ais) a.heroTactics(); } g.update(.05); if (!F.some(u => u.alive) || !M.some(u => u.alive)) break; }
  const left = L => L.reduce((a, u) => a + (u.alive ? u.hp / u.maxHp : 0), 0); return { won: !F.some(u => u.alive), left: left(M), foes: F.length - left(F), H, F };
}
const pc = (a, b) => (100 * a / b | 0) + '%';
for (const [k, c] of WHO) {
  let alone = 0; for (let i = 0; i < N * 2; i++) alone += fight(k, c, [], Array(20).fill('sword'), i + 31).foes;
  let army = 0, aw = 0; for (let i = 0; i < N * 2; i++) { const r = fight(k, c, ['sword', 'sword', 'sword', 'sword', 'spear', 'spear', 'spear', 'archer', 'archer', 'archer'], ['sword', 'sword', 'sword', 'sword', 'sword', 'sword', 'spear', 'spear', 'spear', 'spear', 'spear', 'spear', 'spear', 'spear', 'archer', 'archer', 'archer', 'archer', 'archer', 'archer'], i + 900); army += r.foes - (10 - Math.min(10, r.left)); if (r.won) aw++; }
  let duel = 0; for (let i = 0; i < N * 3; i++) if (fight(k, c, [], ['hero'], i + 500, 'romans').won) duel++;
  let race = 0; for (let i = 0; i < N * 2; i++) if (fight(k, c, [], ['knight', 'knight', 'knight', 'knight'], i + 700, 'romans').won) race++;
  console.log(`${k.padEnd(12)} alone fells ${(alone / N / 2).toFixed(1).padStart(4)} swordsmen | leads 10 against 20: wins ${pc(aw, N * 2).padStart(4)}, score ${(army / N / 2).toFixed(1).padStart(5)} | beats the Commander ${pc(duel, N * 3).padStart(4)} | four knights ${pc(race, N * 2).padStart(4)}`);
}
process.exit(0);
