// Online play for two: one player hosts (their device runs the real game), the other joins with a short code.
// Devices connect directly over WebRTC using PeerJS (free public matchmaking server, loaded only when needed).
// The host sends the guest a picture of the battlefield ten times a second; the guest's orders travel back
// and are carried out on the host. On the guest's screen the teams are swapped, so they always play as "team 0".
import { resources, takeRes, animals, SIZE } from './world.js';
import { ABIL, sideOf } from './game.js';
import { stepBlow, setBlock } from './duel.js';

const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 5 }, () => CODE_CH[Math.random() * CODE_CH.length | 0]).join('');
// Address-lookup (STUN) servers let each device find its own public address; relay (TURN) servers pass the game's
// messages along when two networks won't let the devices talk directly (mobile data, some routers). The free public
// relays are unreliable (all were down in Nov 2026), so TURN is filled in from assets/turn.json when that file exists.
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
let turnP = null;
const iceServers = () => turnP || (turnP = fetch(new URL('../assets/turn.json', import.meta.url)).then(r => r.ok ? r.json() : []).catch(() => []).then(t => [...STUN, ...(Array.isArray(t) ? t : t.iceServers || [])]));
// ?relay in the address forces every connection through the relay (to test it)
const policy = () => (/[?&]relay/.test(location.search) ? 'relay' : 'all');
const NOCONNECT = "Found the game, but your two networks wouldn't let the devices connect (this often happens on mobile data). Put both devices on the same Wi-Fi and try again.";
/** Watch a connection's network handshake; calls fail() if it gives up. */
function watchIce(c, fail) {
  const t = setInterval(() => { const s = c.peerConnection?.iceConnectionState; if (c.open || s === 'connected' || s === 'completed') clearInterval(t); else if (s === 'failed') { clearInterval(t); fail(); } }, 300);
  setTimeout(() => clearInterval(t), 60000);
}
let peerLib = null;
function loadPeer() {
  if (peerLib) return peerLib;
  return (peerLib = new Promise((ok, bad) => { if (window.Peer) return ok(window.Peer); const s = document.createElement('script'); s.src = PEERJS; s.onload = () => ok(window.Peer); s.onerror = () => bad(new Error('Could not load the online-play library. Check your internet connection.')); document.head.appendChild(s); }));
}

/** A connection to the other player. Messages are small JSON objects { k: kind, ... }. */
export class Link {
  constructor() { this.h = {}; this.conn = null; this.peer = null; }
  on(k, fn) { this.h[k] = fn; return this; }
  emit(k, d) { this.h[k]?.(d); }
  send(m) { if (this.conn?.open) this.conn.send(m); }
  wire(conn) {
    this.conn = conn;
    conn.on('open', () => this.emit('open'));
    conn.on('data', m => this.emit(m.k, m));
    conn.on('close', () => this.emit('close')); conn.on('error', () => this.emit('close'));
  }
  /** Test mode (?loop in the address): two tabs of the same browser talk through a BroadcastChannel instead of WebRTC. */
  loop(code, role) {
    const ch = new BroadcastChannel('bf-' + code), me = Math.random(); let open = false;
    this.conn = { get open() { return open; }, send: m => ch.postMessage({ from: me, m }), close: () => ch.close() };
    ch.onmessage = e => { const { from, m } = e.data; if (from === me) return; if (m.k === '_hi') { if (!open) { open = true; ch.postMessage({ from: me, m: { k: '_hi' } }); this.emit(role === 'host' ? 'guest' : 'open'); } return; } this.emit(m.k, m); };
    if (role === 'guest') ch.postMessage({ from: me, m: { k: '_hi' } });
    return new Promise(ok => { if (role === 'host') ok(code); else { const t = setInterval(() => { if (open) { clearInterval(t); ok(); } }, 50); } });
  }
  async host(code) {
    if (/[?&]loop/.test(location.search)) return this.loop(code, 'host');
    const [Peer, ice] = await Promise.all([loadPeer(), iceServers()]);
    return new Promise((ok, bad) => {
      const p = this.peer = new Peer('bannerfall-' + code, { config: { iceServers: ice, iceTransportPolicy: policy() } });
      p.on('open', () => ok(code));
      p.on('disconnected', () => { try { p.reconnect(); } catch { /* ignore */ } }); // keep the code alive if the matchmaking server drops us
      p.on('connection', c => { if (this.conn?.open) return c.close(); this.wire(c); this.emit('trying'); c.on('open', () => this.emit('guest')); watchIce(c, () => this.emit('failed', NOCONNECT)); });
      p.on('error', e => bad(new Error(e.type === 'unavailable-id' ? 'That code is busy, try again.' : 'Online play is unavailable right now (' + e.type + ').')));
    });
  }
  async join(code) {
    if (/[?&]loop/.test(location.search)) return this.loop(code.toUpperCase(), 'guest');
    const [Peer, ice] = await Promise.all([loadPeer(), iceServers()]);
    return new Promise((ok, bad) => {
      const p = this.peer = new Peer({ config: { iceServers: ice, iceTransportPolicy: policy() } });
      p.on('open', () => {
        const c = p.connect('bannerfall-' + code.toUpperCase(), { reliable: true }); this.wire(c); c.on('open', () => ok());
        watchIce(c, () => bad(new Error(NOCONNECT)));
        setTimeout(() => { if (!c.open) bad(new Error(c.peerConnection?.iceConnectionState === 'checking' ? NOCONNECT : 'No game found with that code. Check the code, and that your friend has pressed Host and is still waiting.')); }, 30000); // mobile networks can be slow
      });
      p.on('error', e => bad(new Error(e.type === 'peer-unavailable' ? 'No game found with that code.' : 'Online play is unavailable right now (' + e.type + ').')));
    });
  }
  close() { try { this.conn?.close(); this.peer?.destroy(); } catch { /* ignore */ } }
}

// ---------- references to game objects travel as ids ----------
const ref = x => {
  if (x == null || typeof x !== 'object') return x;
  if (Array.isArray(x)) return x.map(ref);
  if (x.kind === 'unit') return { $u: x.id };
  if (x.kind === 'bld') return x.pending ? { $c: x.pending } : { $b: x.id };
  if (x.kind === 'res') return { $r: x.id };
  if (x.isVector3) return { x: x.x, y: x.y, z: x.z };
  const o = {}; for (const k in x) o[k] = ref(x[k]); return o;
};
const ENTS = new WeakSet(); // real game objects that came out of deref (anything else in an order is plain data)
function deref(g, x, depth = 0) {
  if (x == null || typeof x !== 'object') return x;
  if (depth > 4) return null; // no deeply nested junk
  if (Array.isArray(x)) return x.slice(0, 250).map(v => deref(g, v, depth + 1));
  const e = '$u' in x ? g.units.find(u => u.id === x.$u) : '$b' in x ? g.blds.find(b => b.id === x.$b) : '$c' in x ? g.blds.find(b => b.alive && Array.isArray(x.$c) && b.cx === x.$c[0] && b.cz === x.$c[1])
    : '$r' in x ? resources.find(r => r.id === x.$r) : undefined;
  if (e !== undefined) { if (e) ENTS.add(e); return e || null; }
  const o = {}; for (const k of Object.keys(x)) if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') o[k] = deref(g, x[k], depth + 1); return o;
}
// methods the guest's buttons and orders call; they run on the host instead (team-number arguments get swapped)
const RPC = ['cheat', 'cheatAge', 'cheatSpawn', 'trade', 'setTask', 'gather', 'povStrike', 'povDodge', 'useAbility', 'setMount', 'sendPeasants', 'startBuilding', 'unloadAt', 'train', 'research', 'ringBell',
  'formation', 'farm', 'command', 'cancelTrain', 'build', 'amove', 'moveTo', 'attack', 'ungarrison', 'hunt'];
const TEAM_ARG = { sendPeasants: 0, startBuilding: 0, ringBell: 0, trade: 0, cheat: 0, cheatAge: 0, cheatSpawn: 0 };

/** A task the guest may give its own unit (pov.js, hud.js, main.js), rebuilt from scratch so no odd fields slip through. */
function safeTask(t, mine) {
  if (!t || typeof t !== 'object') return null; const P = p => p && Number.isFinite(p.x) && Number.isFinite(p.z) ? { x: p.x, z: p.z } : null;
  switch (t.type) {
    case 'idle': return { type: 'idle' };
    case 'move': case 'unload': return P(t) && { type: t.type, x: t.x, z: t.z };
    case 'patrol': return P(t.a) && P(t.b) && { type: 'patrol', a: P(t.a), b: P(t.b), leg: !!t.leg };
    case 'repair': return mine(t.b) && t.b.kind === 'bld' && { type: 'repair', b: t.b };
    case 'follow': return mine(t.leader) && t.leader.kind === 'unit' && t.off && Number.isFinite(t.off.a) && Number.isFinite(t.off.d) && { type: 'follow', leader: t.leader, off: { a: t.off.a, d: Math.min(60, Math.abs(t.off.d)) } };
    case 'return': return { type: 'return' };
  }
  return null;
}

// ---------- host ----------
export class HostSync {
  constructor(app, link) {
    this.a = app; this.l = link; this.t = 0; this.fx = []; this.resSent = new Map();
    const g = app.game, oh = g.onHit, os = g.onShoot, oa = g.onAbility;
    g.onHit = (t, src, amt) => { oh?.(t, src, amt); if (t.kind === 'unit') this.fx.push(['h', +t.x.toFixed(1), +t.z.toFixed(1), (t.d.arm || 0) >= 2 ? 1 : 0]); };
    g.onShoot = (...a) => os?.(...a);
    const shoot = g.shoot.bind(g); g.shoot = (src, t, dmg, from, as) => { shoot(src, t, dmg, from, as); if (src && t) this.fx.push(['s', src.id, t.kind === 'unit' ? t.id : -t.id, as === 'fireball' ? 1 : 0]); };
    // the heroes' special attacks: the guest plays the clip and the effects too (Chain Lightning sends the path it took)
    const oz = g.onZone; g.onZone = z => { oz?.(z); this.fx.push(['z', z.kind, +z.x.toFixed(1), +z.z.toFixed(1), z.r, z.life]); };
    const oc = g.onCast; g.onCast = (u, k, w) => { oc?.(u, k, w); this.fx.push(['c', u.id, k]); }; // the swing or gesture before it lands
    g.onAbility = (u, k) => { oa?.(u, k); this.fx.push(['a', u.id, k, k === 'chain' && u.boltPts ? u.boltPts.flat().map(v => +v.toFixed(1)) : 0]); };
    const oq = g.onHeal; g.onHeal = u => { oq?.(u); this.fx.push(['q', u.id]); };
    link.on('rpc', m => this.rpc(m)).on('pov', m => this.pov(m));
  }
  /** An order from the guest. Never trust it: the guest's page could be modified to send anything, so every argument is checked
   *  (real game objects only, sane numbers and names, the guest's own troops) and damage, range and attack speed are limited. */
  rpc(m) {
    const g = this.a.game, fn = m?.fn; if (!RPC.includes(fn) || g.over || !Array.isArray(m.args) || m.args.length > 6) return;
    let args = deref(g, m.args); if (fn in TEAM_ARG) args[TEAM_ARG[fn]] = 1;
    const ent = v => ENTS.has(v), mine = v => ent(v) && v.team === 1, foe = v => ent(v) && v.kind !== 'res' && v.team !== 1 && v.alive;
    const s = args[0], // (what does it: must belong to the guest)
      own = v => !v || (Array.isArray(v) ? v.every(own) : mine(v) || (ent(v) && v.kind === 'res'));
    if (!(fn in TEAM_ARG) && !own(s)) return; // only the guest's own troops and buildings
    if (fn === 'setTask') { args[1] = safeTask(args[1], mine); if (!args[1]) return; }
    const okArg = v => v == null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e5) ||
      (typeof v === 'string' && /^[a-z0-9_]{1,24}$/i.test(v)) || ent(v) || (Array.isArray(v) && v.every(okArg)) || (fn === 'setTask' && v === args[1]) || (v?.x !== undefined && Object.values(v).every(n => typeof n === 'number' && Number.isFinite(n)));
    if (!args.every(okArg)) return;
    const inMap = (x, z) => x > -2 && z > -2 && x < SIZE + 2 && z < SIZE + 2;
    switch (fn) {
      case 'povStrike': { // a blow in hero view: duel.js decides when it lands and what it hits (its clock may run a blink behind the guest's)
        const [u, kind, mark] = args; if (!u?.possessed || (kind != null && kind !== 'leap' && kind !== 'kick') || (mark && !(foe(mark) || (ent(mark) && mark.animal)))) return; if (u.cd < .1) u.cd = 0; if (u.blow && u.blow.at - g.time < .05) stepBlow(g, Object.assign(u, { blow: { ...u.blow, at: g.time } })); break; }
      case 'povDodge': if (!args[0]?.possessed || !Number.isFinite(args[1]) || !Number.isFinite(args[2])) return; break;
      case 'useAbility': if (args[2] && !foe(args[2])) args[2] = null; break;
      case 'trade': if (!['f', 'w', 's'].includes(args[1])) return; args[2] = !!args[2]; break;
      case 'cheatSpawn': args[4] = Math.max(1, Math.min(20, args[4] | 0)); if (!inMap(args[2], args[3])) return; break;
      case 'sendPeasants': if (!ent(args[1]) || args[1].kind !== 'res') return; args[2] = Math.max(1, Math.min(50, args[2] | 0)); break;
      case 'startBuilding': args[4] = (args[4] || []).filter(u => mine(u) && u.kind === 'unit' && u.type === 'peasant'); break; // only the guest's own villagers build
      case 'gather': case 'hunt': if (!ent(args[1]) || args[1].kind !== 'res') return; break;
      case 'farm': case 'build': if (!mine(args[1]) || args[1].kind !== 'bld') return; break;
      case 'moveTo': case 'amove': case 'unloadAt': if (!inMap(args[1], args[2])) return; break;
      case 'command': case 'formation': args[0] = (args[0] || []).filter(Boolean); if (args[1] && !ent(args[1])) args[1] = null; if (!inMap(args[2] ?? 1, args[3] ?? 1)) return; break;
      case 'attack': if (!ent(args[1])) return; break;
    }
    try { g[fn](...args); } catch (e) { console.warn('rpc', fn, e); }
  }
  pov({ id, on, x, z, yaw, blk }) {
    const g = this.a.game, u = g.units.find(u => u.id === id && u.team === 1 && u.alive); if (!u) return;
    if (on && ![x, z, yaw].every(Number.isFinite)) return;
    if (on && u.possessed) { // no teleporting: at most a little faster than the unit can run since the last update, and only where it could stand
      const T = g.time, max = (u.dodgeT > T - .15 ? 9 : u.d.spd * 1.6) * Math.max(.1, Math.min(1, T - (u.povT ?? T))) + .6, d = Math.hypot(x - u.x, z - u.z);
      if (d > max) { x = u.x + (x - u.x) / d * max; z = u.z + (z - u.z) / d * max; }
      const ok = g.walkFor(u)(x | 0, z | 0) || g.blds.some(b => b.alive && b.team === 1 && g.edgeDist({ x, z }, b) < .6) || g.units.some(s => s.alive && s.team === 1 && s.d.ship && Math.hypot(s.x - x, s.z - z) < 7); // inside own buildings, on own ships' decks
      if (!ok) { x = u.x; z = u.z; }
      u.povT = T;
    } else if (on) u.povT = g.time;
    u.possessed = !!on; setBlock(g, u, on && blk === 1); if (on) { u.x = x; u.z = z; u.yaw = yaw; u.speedNow = Math.min(u.d.spd, Math.hypot(x - (u.lx ?? x), z - (u.lz ?? z)) * 10); u.lx = x; u.lz = z; this.a.game.setTask(u, { type: 'idle' }); }
  }
  update(dt) {
    if ((this.t += dt) < .1) return; this.t = 0;
    const g = this.a.game, sw = t => 1 - t;
    const T = [g.T[1], g.T[0]].map(T => ({ ...T, techs: [...T.techs] }));
    const u = g.units.map(u => [u.id, u.type, sw(u.team), +u.x.toFixed(2), +u.z.toFixed(2), +u.yaw.toFixed(2), Math.round(u.hp), Math.round(u.maxHp), +u.speedNow.toFixed(1), +Math.min(u.swingT, 9).toFixed(2),
      (u.dead ? 1 : 0) | (u.routed ? 2 : 0) | (u.boarded ? 4 : 0) | (u.inspired ? 8 : 0), +(u.aimK || 0).toFixed(2), +(u.drawK || 0).toFixed(2), Math.round(u.morale ?? 100), u.vet || 0, u.kills || 0,
      u.task.type, u.task.res?.id ?? (u.task.b?.id ?? 0), u.carry ? [u.carry.rt, Math.round(u.carry.amt)] : 0, u.cargo?.length || 0, u.engT > g.time - .06 && !u.d.ranged ? +u.cd.toFixed(2) : 0]); // (last: time to the next blow of a soldier in a fight, so the guest sees the weapon go up)
    const b = g.blds.filter(b => b.alive).map(b => [b.id, b.type, sw(b.team), b.cx, b.cz, b.built ? 1 : 0, +b.progress.toFixed(3), Math.round(b.hp), Math.round(b.maxHp), b.queue.map(q => [q.type || '', q.tech || '', +q.t.toFixed(2)]), b.cargo?.length || 0]);
    const r = []; for (const x of resources) { const a = x.alive ? Math.round(x.amt) : 0; if (this.resSent.get(x.id) !== a) { this.resSent.set(x.id, a); r.push([x.id, a]); } }
    const an = animals.filter(a => a.alive).map(a => [a.id, +a.x.toFixed(2), +a.z.toFixed(2), +a.yaw.toFixed(2), a.hp, a.moving ? 1 : 0]);
    this.l.send({ k: 'snap', t: +g.time.toFixed(2), env: g.env, T, u, b, r, an, fx: this.fx.splice(0), over: g.over ? (g.over === 'win' ? 'lose' : 'win') : null });
  }
}

// ---------- guest ----------
export class GuestSync {
  constructor(app, link) {
    this.a = app; this.l = link; this.povT = 0;
    const g = app.game; g.puppet = true; g.checkEnd = () => {}; g._shoot = g.shoot.bind(g);
    // start from an empty field: everything arrives from the host
    for (const u of g.units) u.batch.release(u.slot); g.units.length = 0; for (const b of g.blds) g.unplace(b); g.blds.length = 0; g.hero = { alive: false };
    const own = { povStrike: g.povStrike.bind(g), povDodge: g.povDodge.bind(g) }; // my own blows start at once on my screen; the host decides what they hit
    for (const fn of RPC) g[fn] = (...args) => { if (own[fn]) { const r = own[fn](...args); if (r) this.call(fn, args); return r; } return this.call(fn, args); };
    link.on('snap', m => this.apply(m));
  }
  call(fn, args) {
    const g = this.a.game;
    if (fn === 'startBuilding') { // check locally so the buttons can say "can't build there"
      const [, type, cx, cz] = args; if (!g.canPlace(type, cx, cz) && !((type === 'gate' || type === 'walltower') && g.gateSpot(0, cx, cz))) return null;
      this.l.send({ k: 'rpc', fn, args: ref(args) }); return { kind: 'bld', pending: [cx, cz], type };
    }
    this.l.send({ k: 'rpc', fn, args: ref(args) });
    return fn === 'train' || fn === 'research' ? 'ok' : true;
  }
  /** Tell the host where the unit I'm playing as is (3rd person). */
  update(dt) {
    const pov = this.a.pov, u = this.a.mode === 'pov' ? pov.unit : null;
    if ((this.povT += dt) >= .1) { this.povT = 0; if (u) this.l.send({ k: 'pov', id: u.id, on: 1, x: +u.x.toFixed(2), z: +u.z.toFixed(2), yaw: +u.yaw.toFixed(2), blk: u.blocking ? 1 : 0 }); else if (this.lastPov) this.l.send({ k: 'pov', id: this.lastPov, on: 0 }); this.lastPov = u?.id || 0; }
    const g = this.a.game, k = Math.min(1, dt * 9); // glide between pictures from the host
    for (const v of g.units) if (v.nx !== undefined && !v.possessed) { v.x += (v.nx - v.x) * k; v.z += (v.nz - v.z) * k; v.yaw += ((((v.nyaw - v.yaw) % 6.283) + 9.425) % 6.283 - 3.1416) * k; }
  }
  apply(m) {
    const g = this.a.game; if (!g) return;
    g.time = m.t; Object.assign(g.env, m.env);
    m.T.forEach((T, i) => Object.assign(g.T[i], { ...T, techs: new Set(T.techs) }));
    if (m.T[0].age !== this.age0) { this.age0 = m.T[0].age; g.refreshLooks(0); g.figures.setAge(0, m.T[0].age); } if (m.T[1].age !== this.age1) { this.age1 = m.T[1].age; g.refreshLooks(1); g.figures.setAge(1, m.T[1].age); }
    // resources
    for (const [id, x, z, yaw, hp, mv] of m.an || []) { const a = animals.find(a => a.id === id); if (a) Object.assign(a, { x, z, yaw, hp, moving: !!mv, y: undefined }); }
    for (const [id, a] of m.r) { const r = resources.find(r => r.id === id); if (!r) continue; if (a <= 0 && r.alive) takeRes(r, r.amt + 1); else r.amt = a; }
    // buildings: the lost ones go first, so a gate that takes the place of a wall finds its spot free
    const seenB = new Set(m.b.map(r => r[0]));
    for (const b of [...g.blds]) if (b.alive && !seenB.has(b.id)) { if (b.d.wall && m.b.some(r => r[3] === b.cx && r[4] === b.cz)) { g.unplace(b); g.blds.splice(g.blds.indexOf(b), 1); } else g.kill(b); }
    for (const [id, type, team, cx, cz, built, progress, hp, maxHp, queue, cargo] of m.b) {
      let b = g.blds.find(x => x.id === id);
      if (!b) { b = g.placeBuilding(team, type, cx, cz, !!built); b.id = id; }
      if (team === 0 && built && hp < b.hp - 2) g.warn(b);
      const wasBuilt = b.built; Object.assign(b, { built: !!built, progress, hp, maxHp, queue: queue.map(([type, tech, t]) => (tech ? { tech, t } : { type, t })) });
      b.cargo = b.cargo ? Array(cargo).fill(null) : b.cargo;
      if (!wasBuilt && b.built) { b.mesh.isMesh && g.refreshLooks(b.team); g.onBuilt?.(b); } g.setBuildVisual(b);
    }
    // units
    const seenU = new Set();
    for (const row of m.u) {
      const [id, type, team, x, z, yaw, hp, maxHp, spd, swingT, fl, aim, draw, morale, vet, kills, tt, tid, carry, cargo, wind] = row; seenU.add(id);
      let u = g.units.find(v => v.id === id);
      if (!u) { u = g.spawnUnit(team, type, x, z); u.id = id; u.x = x; u.z = z; u.yaw = yaw; if (team === 0 && u.d.hero) g.hero = u; }
      if (u.type !== type) { u.batch.release(u.slot); u.type = type; u.d = g.stat(team, type); u.batch = g.figures.get(team, type); u.slot = u.batch.alloc(); if (team === 0 && u.d.hero) g.hero = u; }
      if (!u.possessed) { u.nx = x; u.nz = z; u.nyaw = yaw; }
      if (team === 0 && hp < u.hp - 2) g.warn(u); // (the same warnings as the host gets)
      if (hp < u.hp - 2) { u.hitT = g.time; if (u.hp - hp > maxHp * .03 && g.time - (u.flinchAt ?? -9) > 1.1) { u.flinchAt = g.time; u.flinchN = Math.random() * 8 | 0; } } if (wind > 0) { u.cd = wind; u.engT = g.time; }
      Object.assign(u, { hp, maxHp, speedNow: spd, morale, vet, kills, routed: fl & 2 ? 1 : 0, inspired: !!(fl & 8), aimK: aim, drawK: draw, boarded: fl & 4 ? u.boarded || {} : null });
      if (!u.possessed) { if (swingT < u.swingT) u.swingT = swingT; else if (swingT > u.swingT + .3) u.swingT = swingT; } // (the one I play as swings when I say so)
      u.carry = carry ? { rt: carry[0], amt: carry[1] } : null; if (u.cargo) u.cargo = Array(cargo).fill(null);
      const res = tt === 'gather' ? resources.find(r => r.id === tid) : null, bt = tid ? g.blds.find(b => b.id === tid) : null;
      if (u.task.type !== tt || (res && u.task.res !== res)) u.task = { type: tt, res, b: bt, t: bt };
      if (fl & 1 && u.alive) { let foe = null, fd = 9; for (const v of g.units) if (v.alive && v.team !== u.team) { const d = Math.hypot(v.x - u.x, v.z - u.z); if (d < fd) { fd = d; foe = v; } } u.fell = sideOf(u, foe); u.alive = false; u.dead = true; u.deathT = 0; u.selected = false; g.onUnitDeath?.(u); }
    }
    for (let i = g.units.length - 1; i >= 0; i--) { const u = g.units[i]; if (!seenU.has(u.id)) { u.batch.release(u.slot); g.units.splice(i, 1); } }
    // arrows and hits for show
    for (const f of m.fx) {
      if (f[0] === 's') { const s = g.units.find(u => u.id === f[1]), t = f[2] > 0 ? g.units.find(u => u.id === f[2]) : g.blds.find(b => b.id === -f[2]); if (s && t) g.shootVisual(s, t, f[3] === 1 ? 'fireball' : undefined); }
      else if (f[0] === 'z') { const [, kind, x, z, r, life] = f; if (['fire', 'ice', 'scorch'].includes(kind) && [x, z, r, life].every(Number.isFinite) && r > 0 && r < 8 && life >= 0 && life < 20) g.onZone?.({ kind, x, z, r, life }); } // a spell's mark on the ground, for show
      else if (f[0] === 'q') { const u = g.units.find(v => v.id === f[1]); if (u) g.onHeal?.(u); } // a healer at work
      else if (f[0] === 'c') { // a hero begins a special attack: the wind-up
        const u = g.units.find(v => v.id === f[1]), k = f[2];
        if (u && Object.prototype.hasOwnProperty.call(ABIL, k)) { const w = ABIL[k].wind || 0; u.spec = k === 'spear' ? null : k; u.specAt = g.time + w; if (k === 'spear') u.swingT = -w; g.onCast?.(u, k, w); }
      }
      else if (f[0] === 'a') { // a hero's special attack: the clip and the effects (checked: a known ability, a unit we have, a short list of numbers)
        const u = g.units.find(v => v.id === f[1]), k = f[2];
        if (u && Object.prototype.hasOwnProperty.call(ABIL, k)) {
          u.spec = k === 'spear' ? null : k; if (Math.abs((u.specAt ?? -9) - g.time) > .3) u.specAt = g.time; u.swingT = 0;
          const n = Array.isArray(f[3]) && f[3].length <= 18 && f[3].every(Number.isFinite) ? f[3] : null; u.boltPts = n ? Array.from({ length: n.length / 3 | 0 }, (_, i) => n.slice(i * 3, i * 3 + 3)) : null;
          if (k === 'frost') for (const o of g.units) if (o.team !== u.team && Math.hypot(o.x - u.x, o.z - u.z) < 5.5) o.frozenT = g.time + 3;
          g.onAbility?.(u, k);
        }
      }
      else g.onHit?.({ kind: 'unit', x: f[1], z: f[2], y: g.units[0]?.y ?? 0, d: { arm: f[3] ? 3 : 0 } }, { d: { melee: 1 } }, 0);
    }
    if (m.over && !g.over) { g.over = m.over; g.onEnd?.(m.over); }
    if (!this.framed) { const h = g.blds.find(b => b.team === 0 && b.type === 'hall'); if (h) { this.framed = true; this.a.rts.yaw = Math.PI * .75; this.a.rts.lookAt(h.x - 6, h.z + 6); } } // look at my own village first
  }
}
