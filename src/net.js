// Online play for two: one player hosts (their device runs the real game), the other joins with a short code.
// This file is the wire: the connection (Link), the orders a guest may give (ORDERS), and the pictures of the battlefield that travel
// from the host (HostSync) to the guest (GuestSync). The lobby, the "waiting for your friend" screen, the way back into a match and
// the online menu are in online.js.
// Devices connect directly over WebRTC using PeerJS (free public matchmaking server, loaded only when needed). Ten times a second the
// host sends what has changed on the battlefield; the guest's orders travel back and are carried out on the host. On the guest's screen
// the teams are swapped, so they always play as "team 0". Nothing that arrives is trusted: kinds, types, ranges, sizes and rates are checked.
import { resources, takeRes, animals, SIZE, heightAt, cellWalk } from './world.js';
import { Game, ABIL, abilsOf, sideOf } from './game.js';
import { UD, BD, TECH, BUILD_ECO, BUILD_MIL, BUILD_DEF, SKY_BUILD, MAX_POP } from './data.js';
import { airFrom, STRIKE_WAIT } from './skyborn.js';
import { stepBlow, setBlock, MOVES } from './duel.js';
import { championShows, rushSeen, RUSHES } from './champions.js';
import { nearestWalkable } from './path.js';
import { oops, clamp, angDiff, dist, TAU } from './util.js';

const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 5 }, () => CODE_CH[Math.random() * CODE_CH.length | 0]).join('');
// Address-lookup (STUN) servers let each device find its own public address; relay (TURN) servers pass the game's
// messages along when two networks won't let the devices talk directly (mobile data, some routers). The free public
// relays are unreliable (all were down in Nov 2026), so TURN is filled in from assets/turn.json when that file exists.
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }, { urls: 'stun:stun.cloudflare.com:3478' }];
let turnP = null;
const iceServers = () => turnP || (turnP = fetch(new URL('../assets/turn.json', import.meta.url)).then(r => r.ok ? r.json() : []).catch(() => { turnP = null; return []; }).then(t => [...STUN, ...(Array.isArray(t) ? t : t.iceServers || [])]));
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
  return (peerLib = new Promise((ok, bad) => { if (window.Peer) return ok(window.Peer); const s = document.createElement('script'); s.src = PEERJS; s.onload = () => ok(window.Peer); s.onerror = () => { peerLib = null; s.remove(); bad(new Error('Could not load the online-play library. Check your internet connection.')); }; document.head.appendChild(s); }));
}

const LOOP = () => /[?&]loop/.test(location.search);
const NOGAME = 'No game found with that code. Check the code, and that your friend has pressed Host and is still waiting.';
const KINDS = new Set(['hello', 'bad', 'map', 'ready', 'start', 'rpc', 'pov', 'snap', 'full', 'ping', 'away', 'back', 'bye', 'again', 'sum']); // everything the two sides ever say
const now = () => performance.now();

/** Test mode (?loop in the address): tabs of the same browser talk through a BroadcastChannel instead of the internet. Looks like a PeerJS connection. */
class LoopConn {
  constructor(ch, me, to) { this.ch = ch; this.me = me; this.to = to; this.open = false; this.h = {}; }
  on(k, fn) { (this.h[k] || (this.h[k] = [])).push(fn); }
  fire(k, v) { for (const f of this.h[k] || []) f(v); }
  send(m) { if (this.open) this.ch.postMessage({ from: this.me, to: this.to, m }); }
  close() { if (this.open) { this.ch.postMessage({ from: this.me, to: this.to, bye: 1 }); this.shut(); } }
  shut() { if (this.open) { this.open = false; this.fire('close'); } }
}

/** The connection to the other player. Messages are small objects { k: kind, ... }; on(kind, fn) listens to one kind.
 *  Its own news has names starting with _ (which a message can't have): _close (the line is gone), _net (the host's code is known to the
 *  matchmaking server: true/false), _found (somebody is connecting). The host stays reachable during the whole match, so that a friend
 *  whose phone was locked can come back. */
export class Link {
  constructor() { this.h = Object.create(null); this.conn = null; this.peer = null; this.ch = null; this.pend = new Map(); this.dead = false; this.tries = 0; this.heard = this.sent = now(); }
  on(k, fn) { this.h[k] = fn; return this; }
  emit(k, ...a) { const f = this.h[k]; if (f) try { f(...a); } catch (e) { oops(e); } }
  get open() { return !!this.conn?.open; }
  /** The line can't keep up: better to skip a picture than to fall further and further behind. */
  get busy() { return (this.conn?.dataChannel?.bufferedAmount || 0) > 64000; }
  send(m) { if (!this.conn?.open) return false; try { this.conn.send(m); this.sent = now(); return true; } catch { return false; } }
  wire(c) {
    let T0 = 0, n = 0; const gone = () => { this.pend.delete(c); if (c === this.conn) { this.conn = null; this.emit('_close'); } };
    c.on('data', m => {
      const T = now(); if (T - T0 > 1000) { T0 = T; n = 0; } if (++n > 150) return; // a flood is thrown away (a lost picture is asked for again)
      if (!m || typeof m !== 'object' || !KINDS.has(m.k) || this.dead) return;
      if (c === this.conn) { this.heard = T; this.emit(m.k, m, c); } else if (m.k === 'hello' && this.pend.has(c)) this.emit('hello', m, c); // somebody new may only introduce himself
    });
    c.on('close', gone); c.on('error', () => { gone(); try { c.close(); } catch { /* already gone */ } });
  }
  /** Host: somebody knocks. He is let in (accept) after a proper hello; until then he can't say anything else. */
  meet(c) { if (this.pend.size >= 4) return c.close(); this.pend.set(c, 1); this.wire(c); setTimeout(() => { if (this.pend.delete(c)) c.close(); }, 25000); this.emit('_found'); }
  accept(c) { const old = this.conn; this.pend.delete(c); this.conn = c; this.heard = now(); if (old && old !== c) try { old.close(); } catch { /* already gone */ } }
  refuse(c, msg, ver) { try { c.send({ k: 'bad', msg, ver }); } catch { /* already gone */ } setTimeout(() => { this.pend.delete(c); try { c.close(); } catch { /* already gone */ } }, 600); }
  /** Put the code up. back: this match was running already (the page was reloaded), so keep trying until the code is free again. */
  async host(code, back) {
    if (LOOP()) {
      const ch = this.ch = new BroadcastChannel('bf-' + code), me = Math.random(), cs = new Map();
      ch.onmessage = ({ data: d }) => {
        if (d.hi && d.to === undefined && !cs.has(d.from)) { const c = new LoopConn(ch, me, d.from); cs.set(d.from, c); c.open = true; this.meet(c); if (c.open) ch.postMessage({ from: me, to: d.from, hi: 1 }); return; }
        const c = d.to === me && cs.get(d.from); if (!c) return; if (d.bye) { cs.delete(d.from); c.shut(); } else c.fire('data', d.m);
      };
      return;
    }
    const [Peer, ice] = await Promise.all([loadPeer(), iceServers()]); if (this.dead) return;
    await new Promise((ok, bad) => this.listen(Peer, { config: { iceServers: ice, iceTransportPolicy: policy() } }, code, back, ok, bad));
  }
  listen(Peer, opt, code, back, ok, bad) {
    if (this.dead) return ok(); const p = this.peer = new Peer('bannerfall-' + code, opt); let up = false;
    p.on('open', () => { up = true; this.tries = 0; this.emit('_net', true); ok(); });
    p.on('connection', c => { if (this.dead) return c.close(); this.meet(c); watchIce(c, () => this.emit('_failed', NOCONNECT)); });
    // the matchmaking server dropped us (phone asleep, new network): register again, waiting longer after every try
    p.on('disconnected', () => { if (this.dead || p !== this.peer || p.destroyed) return; this.emit('_net', false); this.later(() => { if (p === this.peer && !p.destroyed && p.disconnected) p.reconnect(); }, Math.min(30000, 1000 * 2 ** this.tries++)); });
    p.on('error', e => {
      if (this.dead || p !== this.peer || up) return; p.destroy();
      if (back) this.later(() => this.listen(Peer, opt, code, back, ok, bad), 3000); // (the server still holds our old connection: it lets go within a minute)
      else bad(new Error(e.type === 'unavailable-id' ? 'That code is busy, try again.' : 'Online play is unavailable right now (' + e.type + ').'));
    });
  }
  later(fn, ms) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!this.dead) try { fn(); } catch (e) { oops(e); } }, ms); }
  /** Guest: one try at reaching the host (call it again to try again). Throws a message for the player when it doesn't work. */
  async join(code, ms = 30000) {
    this.drop();
    if (LOOP()) {
      const ch = this.ch = new BroadcastChannel('bf-' + code), me = Math.random(); let c = null;
      return new Promise((ok, bad) => {
        ch.onmessage = ({ data: d }) => { if (d.to !== me) return; if (d.hi) { if (c) return; c = new LoopConn(ch, me, d.from); c.open = true; this.wire(c); this.conn = c; this.heard = now(); ok(); } else if (c && d.from === c.to) { if (d.bye) c.shut(); else c.fire('data', d.m); } };
        ch.postMessage({ from: me, hi: 1 }); setTimeout(() => { if (!c) { ch.close(); bad(new Error(NOGAME)); } }, 1500);
      });
    }
    const [Peer, ice] = await Promise.all([loadPeer(), iceServers()]); if (this.dead) throw new Error('');
    return new Promise((ok, bad) => {
      const p = this.peer = new Peer({ config: { iceServers: ice, iceTransportPolicy: policy() } }); let done = false, c = null;
      const fail = msg => { if (done) return; done = true; clearTimeout(t); if (p === this.peer) this.peer = null; p.destroy(); bad(new Error(msg)); };
      const t = setTimeout(() => fail(c?.peerConnection?.iceConnectionState === 'checking' ? NOCONNECT : NOGAME), ms); // mobile networks can be slow
      p.on('open', () => { if (done || c) return; c = p.connect('bannerfall-' + code, { reliable: true }); this.wire(c); watchIce(c, () => fail(NOCONNECT)); c.on('open', () => { if (done || this.dead) return c.close(); done = true; clearTimeout(t); this.conn = c; this.heard = now(); ok(); }); });
      p.on('error', e => fail(e.type === 'peer-unavailable' ? NOGAME : 'Online play is unavailable right now (' + e.type + ').'));
    });
  }
  /** Let go of a line that no longer works (without a _close: we know). */
  drop() { const c = this.conn, p = this.peer; this.conn = this.peer = null; try { c?.close(); } catch { /* already gone */ } try { p?.destroy(); } catch { /* already gone */ } try { this.ch?.close(); } catch { /* already gone */ } this.ch = null; }
  close() { this.dead = true; clearTimeout(this.timer); for (const c of this.pend.keys()) try { c.close(); } catch { /* already gone */ } this.drop(); }
}

// ---------- shared shorthand ----------
// Everything travels as whole numbers (centimetres, hundredths of a radian, fiftieths of a second, places in these lists): small, and easy to check.
const UT = Object.keys(UD), BT = Object.keys(BD), TT = Object.keys(TECH), AB = Object.keys(ABIL), MV = Object.keys(MOVES), RT = ['f', 'w', 'g', 's'], STANCES = ['aggressive', 'defensive', 'hold'];
const JOBS = ['idle', 'move', 'amove', 'attack', 'gather', 'return', 'build', 'repair', 'farm', 'garrison', 'board', 'unload', 'patrol', 'follow'], SKIES = ['clear', 'cloudy', 'rain', 'mist'], SPELLS = ['fire', 'ice', 'scorch', 'arrows'], BIG = [undefined, 'fireball', 'rocket', 'blade']; // (BIG: shots that are more than the shooter's usual one)
const at = list => Object.fromEntries(list.map((k, i) => [k, i])), UI = at(UT), BI = at(BT), TI = at(TT), AI_ = at(AB), MI = at(MV), JI = at(JOBS), BUILDABLE = new Set([...BUILD_ECO, ...BUILD_MIL, ...BUILD_DEF, ...SKY_BUILD]);
const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k), num = v => typeof v === 'number' && Number.isFinite(v), int = v => Number.isInteger(v);
const spot = (x, z) => num(x) && num(z) && x > 0 && z > 0 && x < SIZE && z < SIZE;
const cm = v => Math.round(v * 100), ang = a => Math.round(((a % TAU) + TAU) % TAU * 100), rad = v => v % 629 / 100, TICK = 50; // TICK: clock steps per second
const SLACK = Int32Array.from({ length: 18 }, (_, f) => (f > 1 && f < 5 || f > 14 && f < 17 ? 2 : 0)), WALKS = 0b10011100, CROWD = 200; // (a unit's numbers that may be off by 2: place, facing, timers; the ones that change with every step; a crowd)
const START = resources.map(r => Math.round(r.amt)), RES = new Map(resources.map(r => [r.id, r])); // both players' maps are built from the same recipe, so only changes need sending
const refOf = x => (!x ? 0 : x.kind === 'res' ? -x.id : x.id | 0); // units and buildings share one counter; resources are minus their own number
const UF = 18, BF = 11, ALL_U = (1 << UF) - 1, ALL_B = (1 << BF) - 1; // how many numbers describe a unit / a building
const DEAD = 1, ROUTED = 2, BOARDED = 4, INSPIRED = 8, STUNNED = 16, FROZEN = 32, CHILLED = 64, BLOCKING = 128, FIGHTING = 256; // (and the stance, from 512 up)

// ---------- the guest's orders ----------
/** Every Game method a guest's buttons may call, with the check of its arguments: returns them ready for use on the host, or nothing to refuse
 *  the order. h looks things up: h.unit / h.bld / h.squad = the guest's own, h.ent = anything on the map. A new kind of order needs a line here. */
const ORDERS = {
  // single units
  setTask: (h, u, t) => (u = h.unit(u)) && (t = h.task(u, t)) && [u, t],
  moveTo: (h, u, x, z) => (u = h.unit(u)) && spot(x, z) && [u, x, z],
  amove: (h, u, x, z) => (u = h.unit(u)) && spot(x, z) && [u, x, z],
  attack: (h, u, t) => (u = h.unit(u)) && (t = h.prey(t, u.d.god)) && t !== u && [u, t],
  gather: (h, u, r) => (u = h.unit(u)) && (r = h.res(r)) && [u, r],
  hunt: (h, u, r) => (u = h.unit(u)) && (r = h.res(r)) && r.animal && [u, r],
  build: (h, u, b) => (u = h.unit(u)) && (b = h.bld(b)) && [u, b],
  farm: (h, u, b) => (u = h.unit(u)) && u.type === 'peasant' && (b = h.bld(b)) && b.type === 'farm' && b.built && [u, b],
  unloadAt: (h, u, x, z) => (u = h.unit(u)) && u.d.ship && u.cargo && spot(x, z) && [u, x, z],
  // groups
  command: (h, l, t, x, z) => (l = h.squad(l).filter(u => !u.routed)).length && spot(x, z) && [l, h.ent(t), x, z],
  formation: (h, l, x, z, fight) => (l = h.squad(l)).length && spot(x, z) && [l, x, z, fight === true],
  setStance: (h, l, s) => (l = h.squad(l)).length && STANCES.includes(s) && [l, s],
  sendPeasants: (h, team, r, n) => (r = h.res(r)) && int(n) && n > 0 && [1, r, Math.min(50, n)],
  // buildings
  startBuilding: (h, team, type, cx, cz, l) => has(BD, type) && BUILDABLE.has(type) && int(cx) && int(cz) && cx > 0 && cz > 0 && cx + BD[type].size < SIZE && cz + BD[type].size < SIZE && [1, type, cx, cz, h.squad(l || [])],
  train: (h, b, type) => (b = h.bld(b)) && has(UD, type) && [b, type],
  research: (h, b, k) => (b = h.bld(b)) && has(TECH, k) && [b, k],
  cancelTrain: (h, b, i) => (b = h.bld(b)) && int(i) && i >= 0 && i < b.queue.length && [b, i],
  setRally: (h, b, x, z, r) => (b = h.bld(b)) && b.d.trains && spot(x, z) && [b, x, z, h.res(r)],
  demolish: (h, b) => (b = h.bld(b)) && [b],
  ringBell: () => [1],
  trade: (h, team, rt, buy) => ['f', 'w', 's'].includes(rt) && [1, rt, buy === true],
  // the hero, and hero view
  useAbility: (h, u, k, t) => (u = h.unit(u)) && has(ABIL, k) && [u, k, h.prey(t)],
  setMount: (h, u, on) => (u = h.unit(u)) && [u, on === true],
  povStrike: (h, u, kind, t, x, y, z) => (u = h.unit(u)) && u.possessed && (kind == null || kind === 'leap' || kind === 'kick') && (x == null || (u.d.ranged && spot(x, z) && num(y) && Math.abs(y) < 60 && Math.hypot(x - u.x, z - u.z) < u.d.rng * 1.15 + 9)) && [u, kind || undefined, h.prey(t), ...(x == null ? [] : [x, y, z])],
  povDodge: (h, u, x, z) => (u = h.unit(u)) && u.possessed && num(x) && num(z) && [u, x, z],
  // God mode (only works when both players ticked it)
  cheat: (h, team, k, v) => ['res', 'build', 'pop', 'hero'].includes(k) && [1, k, v === true],
  cheatAge: () => [1],
  cheatSpawn: (h, team, type, x, z, n) => has(UD, type) && spot(x, z) && h.g.units.filter(u => u.alive && u.team === 1).length < 300 && [1, type, x, z, int(n) ? clamp(n, 1, 20) : 1],
};

// ---------- host ----------
/** A power hero is rushing at somebody, or has just arrived. */
const rushing = (g, u) => !!u.dash || g.time < (u.dashT ?? -9);
export class HostSync {
  constructor(app, link) {
    const g = app.game;
    Object.assign(this, { a: app, g, l: link, t: 0, n: 0, full: true, fx: [], units: new Map(), blds: new Map(), tok: 600, tokT: now(), ids: new Map(), me: null, late: null, cur: new Int32Array(UF), curB: new Int32Array(BF), side: [], techs: [-1, -1], amt: Int32Array.from(START), beasts: new Map() });
    // what the guest should also see and hear: every event becomes a short row in the next picture
    const say = (...f) => { if (!this.off) { if (this.fx.length >= 300) this.fx.shift(); this.fx.push(f); } }, hook = (k, fn) => { const o = g[k]; g[k] = (...a) => { o?.(...a); if (!this.off) fn(...a); }; }, mine = u => this.me?.u === u;
    hook('onHit', (t, src, amt) => say('h', refOf(t), refOf(src), Math.round(amt)));
    hook('onZone', z => say('z', SPELLS.indexOf(z.kind), cm(z.x), cm(z.z), Math.round(z.r * 10), Math.round(z.life * 10)));
    hook('onCast', (u, k) => say('c', u.id, AI_[k])); // the swing or gesture before a special attack lands
    hook('onAbility', (u, k) => say('a', u.id, AI_[k], ...(k === 'chain' && u.boltPts ? u.boltPts.flat().map(cm) : u.d.champ && u.marks ? u.marks.flat().map(cm) : []))); // (Chain Lightning sends the path it took, the power heroes the spots theirs went through)
    hook('onBlow', (u, m) => { if (!mine(u)) say('b', u.id, MI[m]); }); hook('onDodge', u => { if (!mine(u)) say('d', u.id); }); // (the guest's own moves have already started on their screen)
    hook('onParry', (t, src) => say('p', t.id, refOf(src))); hook('onBlock', (t, src) => say('k', t.id, refOf(src))); hook('onEvade', t => say('e', t.id)); hook('onHead', (src, t) => { if (src?.team === 1) say('l', src.id, refOf(t)); });
    hook('onStrike', (s, hit) => say('o', s.team === 1 ? 0 : 1, cm(s.x), cm(s.z), hit ? 1 : 0)); // the Orbital Strike of the Skyborn: where it will come down, and when it does
    hook('onCharge', (u, e) => say('j', u.id, refOf(e))); hook('onHeal', u => say('q', u.id));
    hook('onDeposit', (u, b, rt, n) => { if (u.team === 1 && n > 0) say('g', b.id, RT.indexOf(rt), Math.round(n)); });
    hook('onBear', (a, u) => { if (u.team === 1) say('w', a.id, u.id); });
    const far = g.cantReach; g.cantReach = (u, x, z) => { far.call(g, u, x, z); if (u.team === 1 && g.time - (this.farT ?? -9) > 5) { this.farT = g.time; say('f', u.id, cm(x), cm(z)); } };
    const shoot = g.shoot; g.shoot = (src, t, dmg, from, as) => { shoot.call(g, src, t, dmg, from, as); if (src && t?.spot) say('i', refOf(src), cm(t.x), cm(t.y), cm(t.z)); else if (src && t) say('s', refOf(src), refOf(t), Math.max(0, BIG.indexOf(as)), ...(from && src.kind === 'bld' ? [cm(from.x), cm(from.y), cm(from.z)] : [])); };
    link.on('rpc', m => this.rpc(m)).on('pov', m => this.pov(m)).on('full', () => { if (now() - (this.fullT || 0) > 1000) { this.fullT = now(); this.full = true; } });
  }
  /** The friend is gone for good and the computer takes over: no more pictures. */
  stop() { this.release(); this.off = true; this.fx.length = 0; }

  // ----- looking things up for ORDERS (never trust an order: the guest's page could be made to send anything) -----
  ent(r) {
    if (!r || typeof r !== 'object') return null; let e = null;
    if (int(r.i)) e = this.ids.get(r.i); else if (int(r.r)) e = RES.get(r.r); else if (Array.isArray(r.c)) e = this.g.blds.find(b => b.alive && b.team === 1 && b.cx === r.c[0] && b.cz === r.c[1]); // (r.c: a building they have only just placed)
    return e?.alive ? e : null;
  }
  unit(r) { const e = this.ent(r); return e?.kind === 'unit' && e.team === 1 ? e : null; }
  bld(r) { const e = this.ent(r); return e?.kind === 'bld' && e.team === 1 ? e : null; }
  res(r) { const e = this.ent(r); return e?.kind === 'res' ? e : null; }
  /** Something the guest may attack: an enemy, a living animal, and (God-mode creatures) their own side. */
  prey(r, any) { const e = this.ent(r); return e && (e.kind === 'res' ? e.animal && e.hp > 0 : e.team !== 1 || any) ? e : null; }
  squad(l) { const out = new Set(); if (Array.isArray(l)) for (const r of l.slice(0, 250)) { const u = this.unit(r); if (u) out.add(u); } return [...out]; }
  /** A task the guest may give their own unit, rebuilt from scratch so that nothing odd slips through. */
  task(u, t) {
    if (!t || typeof t !== 'object') return null;
    switch (t.type) {
      case 'idle': return { type: 'idle' };
      case 'return': return { type: 'return', back: u.task.type === 'gather' || u.task.type === 'farm' ? u.task : u.task.back };
      case 'move': return spot(t.x, t.z) && { type: 'move', x: t.x, z: t.z };
      case 'unload': return u.d.ship && spot(t.x, t.z) && { type: 'unload', x: t.x, z: t.z };
      case 'patrol': return t.a && t.b && spot(t.a.x, t.a.z) && spot(t.b.x, t.b.z) && { type: 'patrol', a: { x: t.a.x, z: t.a.z }, b: { x: t.b.x, z: t.b.z }, leg: !!t.leg };
      case 'repair': { const b = this.bld(t.b); return b && b.built && u.type === 'peasant' && { type: 'repair', b }; }
      case 'follow': { const L = this.unit(t.leader); return L && L !== u && t.off && num(t.off.a) && num(t.off.d) && { type: 'follow', leader: L, off: { a: t.off.a, d: Math.min(60, Math.abs(t.off.d)) } }; }
    }
    return null;
  }
  /** A handful of orders from the guest: [[method, arguments], …]. About 200 a second are carried out at most. */
  rpc(m) {
    const g = this.g, T = now(); if (g.over || !Array.isArray(m.q)) return;
    this.tok = Math.min(600, this.tok + (T - this.tokT) * .2); this.tokT = T;
    this.ids.clear(); for (const u of g.units) this.ids.set(u.id, u); for (const b of g.blds) this.ids.set(b.id, b);
    for (const q of m.q.slice(0, 120)) {
      if (--this.tok < 0) return; if (!Array.isArray(q) || !has(ORDERS, q[0]) || !Array.isArray(q[1]) || q[1].length > 6) continue;
      const a = ORDERS[q[0]](this, ...q[1]); if (!a) continue; if (Array.isArray(a[0])) this.tok -= a[0].length >> 3; // (an order to a whole army is more work)
      if (q[0] === 'povStrike') this.strike(a); else g[q[0]](...a);
    }
  }
  /** A blow in hero view. The two clocks are never quite equal and messages bunch up: a blow that comes a blink too early waits its turn. */
  strike(a) {
    const g = this.g, u = a[0]; if (u.blow && u.blow.at - g.time < .1) { u.blow.at = g.time; stepBlow(g, u); } if (u.cd < .12) u.cd = 0;
    this.late = g.povStrike(...a) ? null : { a, till: g.time + .45 };
  }

  // ----- the unit the guest plays as (hero view) -----
  /** Where it is, ten times a second. No teleporting: it can only go where it could walk, and at most a little faster than it runs. */
  pov(m) {
    const g = this.g, T = g.time, u = int(m.i) && g.units.find(u => u.id === m.i); if (!u || u.team !== 1 || !u.alive || u.boarded || !num(m.x) || !num(m.z)) return;
    const x = m.x / 100, z = m.z / 100, off = m.off === 1; if (!spot(x, z)) return;
    if (this.me && this.me.u !== u) this.release(); if (!this.me && off) return;
    let p = this.me; if (!p) { p = this.me = { u, x: u.x, z: u.z, vx: 0, vz: 0, yaw: u.yaw, spd: 0, t: T, bank: 1, sh: null }; u.possessed = true; g.setTask(u, { type: 'idle' }); }
    if (rushing(g, u)) { p.t = T; p.x = u.x; p.z = u.z; p.vx = p.vz = p.spd = 0; p.bank = 1; if (off) this.release(); return; } // (a power hero's rush: here the host knows best where he is)
    const dt = clamp(T - p.t, 0, .6), S = Array.isArray(m.s) && m.s.length === 4 && m.s.every(num) && !off ? m.s : null, sh = S && g.units.find(s => s.id === S[0] && s.alive && s.team === 1 && s.d.ship); p.t = T; p.vx = p.vz = 0; if (num(m.y)) p.yaw = rad(m.y);
    if (sh && (p.sh === sh || Math.hypot(sh.x - p.x, sh.z - p.z) < 10)) { // on the deck of their own ship, at the wheel
      if (p.sh !== sh) { this.ashore(); p.sh = sh; p.sx = sh.x; p.sz = sh.z; p.sbank = 1; p.syaw = sh.yaw; sh.possessed = true; sh.path = null; u.onShip = sh; g.setTask(sh, { type: 'idle' }); }
      const max = sh.d.spd * 1.5; p.sbank = Math.min(max * .6 + .6, p.sbank + max * dt); const dx = S[1] / 100 - p.sx, dz = S[2] / 100 - p.sz, d = Math.hypot(dx, dz), k = d > p.sbank ? p.sbank / d : 1, nx = p.sx + dx * k, nz = p.sz + dz * k; p.sbank -= d * k;
      if (g.walkFor(sh)(nx | 0, nz | 0)) { p.sspd = dt > 0 ? Math.min(sh.d.spd, d * k / Math.max(.08, dt)) : 0; p.sx = nx; p.sz = nz; } else p.sspd = 0; p.syaw = rad(S[3]);
      if (Math.hypot(x - p.sx, z - p.sz) < 6) { p.x = x; p.z = z; } else { p.x = p.sx; p.z = p.sz; } p.spd = 0;
    } else if (p.sh) { // stepping off
      const s = p.sh; if (cellWalk(x | 0, z | 0) && Math.hypot(x - s.x, z - s.z) < 11) { this.ashore(); u.x = p.x = x; u.z = p.z = z; }
    } else {
      const max = Math.max(u.d.spd * (u.hasteT > T ? 2.1 : 1.6), u.dodgeT > T - .2 ? 10 : u.blow?.m === 'leap' || (u.lastMove === 'leap' && T - (u.blowT ?? -9) < .4) ? 12 : u.blow ? 8 : 0); // (a dodge, a leap or a lunge is quicker than running)
      p.bank = Math.min(max * .6 + .6, p.bank + max * dt); const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), k = d > p.bank ? p.bank / d : 1, nx = p.x + dx * k, nz = p.z + dz * k;
      const ok = u.d.fly || g.walkFor(u)(nx | 0, nz | 0) || g.blds.some(b => b.alive && b.team === 1 && g.edgeDist({ x: nx, z: nz }, b) < .6); // (they may walk about inside their own buildings)
      if (ok && !(u.stunT > T)) { p.bank -= d * k; p.x = nx; p.z = nz; p.spd = dt > 0 ? Math.min(max, d * k / Math.max(.08, dt)) : 0; if (p.spd > .3 && p.spd < u.d.spd * 2.1) { p.vx = dx / d * p.spd; p.vz = dz / d * p.spd; } } else p.spd = 0;
    }
    u.yOver = int(m.h) && m.h > 0 && m.h < 4000 ? (m.h - 1000) / 100 : null; u.indoors = m.r === 1 && !p.sh && g.blds.some(b => b.alive && b.team === 1 && g.edgeDist(p, b) < .6); setBlock(g, u, m.b === 1 && !p.sh); if (off) this.release(); // (in a room of their own nobody can strike them, just as for the host)
  }
  ashore() { const p = this.me, s = p?.sh; if (!s) return; p.sh = null; p.u.onShip = null; p.u.yOver = null; s.possessed = false; s.speedNow = 0; }
  /** The guest is back in command view (or gone): the unit is an ordinary soldier again. */
  release() {
    const p = this.me, g = this.g; if (!p) return; const { u, sh } = p; this.ashore(); this.me = this.late = null; u.possessed = u.indoors = false; u.yOver = null; u.blow = null; u.speedNow = 0; if (u.swingT < 0) u.swingT = 9; setBlock(g, u, false); if (!u.alive) return;
    if (sh?.alive) { const q = nearestWalkable(sh.x, sh.z, 7); if (q) { u.x = q.x; u.z = q.z; } else if (sh.cargo && sh.cargo.length < sh.d.carry) { u.boarded = sh; sh.cargo.push(u); } else { const f = nearestWalkable(sh.x, sh.z, 30); if (f) { u.x = f.x; u.z = f.z; } } }
    else { u.x = p.x; u.z = p.z; if (!u.d.fly && !g.walkFor(u)(u.x | 0, u.z | 0)) { const q = nearestWalkable(u.x, u.z, 9); if (q && !u.d.ship) { u.x = q.x; u.z = q.z; } } }
  }
  /** Every frame: the guest's hero glides between the ten messages a second, legs moving. */
  glide(dt) {
    const p = this.me, g = this.g; if (!p) return; const { u, sh } = p; if (!u.alive || g.time - p.t > 1.5) return this.release();
    if (sh && !sh.alive) { this.ashore(); p.x = u.x; p.z = u.z; return; } // sunk under him: Game.kill has put him on the nearest shore
    if (rushing(g, u)) { p.x = u.x; p.z = u.z; p.vx = p.vz = 0; if (!u.dash) u.speedNow = 0; return; }
    const k = Math.min(1, dt * 14), q = Math.min(.15, g.time - p.t); let x = p.x + p.vx * q, z = p.z + p.vz * q; if (!u.d.fly && !g.walkFor(u)(x | 0, z | 0)) { x = p.x; z = p.z; } // (he walks on evenly until the next message)
    u.x += (x - u.x) * k; u.z += (z - u.z) * k; u.yaw += angDiff(u.yaw, p.yaw) * k; u.speedNow = p.spd;
    if (sh) { sh.x += (p.sx - sh.x) * k; sh.z += (p.sz - sh.z) * k; sh.yaw += angDiff(sh.yaw, p.syaw) * k; sh.speedNow = p.sspd || 0; }
    const L = this.late; if (L) { if (g.time > L.till || !L.a[0].alive) this.late = null; else if (L.a[0].cd < .03 && !L.a[0].blow) { L.a[0].cd = Math.min(L.a[0].cd, 0); if (g.povStrike(...L.a)) this.late = null; } }
  }

  // ----- pictures -----
  update(dt) {
    if (this.off) return; this.glide(dt); if ((this.t += dt) < .1 || this.l.busy) return; this.t = 0; // (on a line that can't keep up a picture is skipped; the next one holds everything)
    const g = this.g, all = this.full, whole = all || this.n % 120 === 0, m = { k: 'snap', n: ++this.n, t: Math.round(g.time * TICK) }; this.full = false; if (all) m.all = 1;
    // the guest's purse, population and hero (and the enemy's age)
    { const T = g.T[1], P = T.price, h = g.units.find(u => u.alive && u.team === 1 && u.d.hero), ab = h ? abilsOf(h).map(k => Math.round((h.abil?.[k] || 0) * 10)) : [0, 0, 0];
      const s = [Math.floor(T.f + .001), Math.floor(T.w + .001), Math.floor(T.g + .001), Math.floor((T.s || 0) + .001), T.age, T.pop, T.cap, P ? cm(P.f) : 10000, P ? cm(P.w) : 10000, P ? cm(P.s) : 10000, h || !g.eHeroSeen ? 0 : Math.max(1, Math.ceil(30 - (g.eHeroT || 0))), ...ab.slice(0, 3), g.T[0].age, T.bell ? 1 : 0];
      if (all || s.some((v, i) => v !== this.side[i])) m.T = this.side = s; }
    if (all || g.T[1].techs.size !== this.techs[0] || g.T[0].techs.size !== this.techs[1]) { this.techs = [g.T[1].techs.size, g.T[0].techs.size]; m.K = [1, 0].map(t => [...g.T[t].techs].map(k => TI[k])); }
    if (all || this.n % 10 === 0) { const e = g.env; m.e = [Math.round(e.tod * 10), SKIES.indexOf(e.weather), ...[e.cloud, e.rain, e.mist].map(v => Math.round(v * 100))]; }
    const pack = (list, seen, cur, F, fill) => { // only the numbers that changed since the last picture, with a mask that says which ones
      const rows = [], gone = [], men = F === UF, busy = men && !whole && list.length > CROWD;
      for (const o of list) {
        let r = seen.get(o.id); const neu = !r; if (neu) seen.set(o.id, r = { n: 0, v: new Int32Array(F) }); r.n = this.n; fill(o, cur, r.v, neu);
        let mask = 0; for (let f = 0; f < F; f++) if (neu || whole || (men ? Math.abs(cur[f] - r.v[f]) > SLACK[f] : cur[f] !== r.v[f])) mask |= 1 << f;
        if (!mask || (busy && !(mask & ~WALKS) && cur[7] > 0 && r.v[7] > 0 && o.id + this.n & 1)) continue; // (in a very big battle those who just walk on are sent every other time)
        const row = [o.id, mask]; for (let f = 0; f < F; f++) if (mask >> f & 1) row.push(r.v[f] = cur[f]); rows.push(row);
      }
      for (const [id, r] of seen) if (r.n !== this.n) { seen.delete(id); gone.push(id); } return [rows, gone];
    };
    const [u, ux] = pack(g.units, this.units, this.cur, UF, (u, c, was, neu) => this.unitNumbers(u, c, was, neu)); if (u.length) m.u = u; if (ux.length) m.ux = ux;
    const [b, bx] = pack(g.blds.filter(b => b.alive), this.blds, this.curB, BF, (b, c) => this.bldNumbers(b, c)); if (b.length) m.b = b; if (bx.length) m.bx = bx;
    { const q = []; for (const b of g.blds) if (b.alive && b.team === 1) { const r = this.blds.get(b.id), s = [b.id, b.queue.length ? Math.round(clamp(b.queue[0].t, 0, 1) * 20) : 0, ...b.queue.map(o => (o.tech ? 1000 + TI[o.tech] : UI[o.type]))]; if ((b.queue.length || r.q) && (whole || !r.q || r.q.length !== s.length || r.q.some((v, i) => v !== s[i]))) { q.push(s); r.q = b.queue.length ? s : null; } } if (q.length) m.q = q; } // what is being trained
    if (all) { const y = g.blds.filter(b => b.alive && b.team === 1 && b.rally).map(b => [b.id, cm(b.rally.x), cm(b.rally.z), b.rally.res?.id || 0]); if (y.length) m.y = y; } // where the friend's people gather (his page may have been loaded afresh)
    { const r = []; for (let i = 0; i < resources.length; i++) { const x = resources[i], a = x.alive ? Math.max(1, Math.round(x.amt)) : 0; if (all ? a !== START[i] : a !== this.amt[i] && (!a || this.n % 4 === 0)) r.push([x.id, a]); else if (!all) continue; this.amt[i] = a; } if (r.length) m.r = r; }
    if (all || this.n % 3 === 0) { const T = g.time, r = []; for (const a of animals) { const s = [a.id, cm(a.x), cm(a.z), ang(a.yaw), Math.ceil(a.hp), (a.moving ? 1 : 0) | (T - (a.biteAt ?? -9) < .35 ? 2 : 0) | (a.angry ? 4 : 0)], w = this.beasts.get(a.id); if (all || !w || w.some((v, i) => v !== s[i])) { this.beasts.set(a.id, s); if (all || w || s[5] || s[4] !== a.maxHp) r.push(s); } } if (r.length) m.a = r; }
    if (this.fx.length) { m.fx = this.fx; this.fx = []; } if (g.over) m.o = g.over === 'win' ? 2 : 1; // (1 = the guest has won)
    this.l.send(m);
  }
  unitNumbers(u, c, was, neu) {
    const g = this.g, T = g.time, t = u.task; c[0] = UI[u.type]; c[1] = 1 - u.team;
    if (u.boarded && !neu) { c[2] = was[2]; c[3] = was[3]; c[4] = was[4]; } else { c[2] = cm(u.x); c[3] = cm(u.z); c[4] = ang(u.yaw); }
    c[5] = u.dead ? 0 : Math.max(1, Math.ceil(u.hp)); c[6] = Math.round(u.maxHp); c[7] = u.boarded || u.dead ? 0 : Math.round(u.speedNow * 10);
    c[8] = (u.dead ? DEAD : 0) | (u.routed ? ROUTED : 0) | (u.boarded ? BOARDED : 0) | (u.inspired ? INSPIRED : 0) | (u.stunT > T ? STUNNED : 0) | (u.frozenT > T ? FROZEN : 0) | (u.chillT > T ? CHILLED : 0) | (u.blocking ? BLOCKING : 0) | (T - (u.engT ?? -9) < .15 && !u.dead ? FIGHTING : 0) | Math.max(0, STANCES.indexOf(u.stance)) << 9;
    c[9] = JI[t.type] || 0; c[10] = refOf(t.res || t.b || t.t || t.leader || t.ship || t.drop); c[11] = u.carry ? RT.indexOf(u.carry.rt) + 1 | Math.round(u.carry.amt) << 3 : 0; c[12] = u.cargo?.length || 0; c[13] = Math.round((u.morale ?? 100) / 5); c[14] = (u.vet || 0) | Math.min(9999, u.kills || 0) << 2;
    if ((u.dead || u.boarded) && !neu) { c[15] = was[15]; c[16] = was[16]; } else { c[15] = Math.round((T - Math.min(u.swingT, 99)) * TICK); c[16] = Math.round((T + Math.max(u.cd, -99)) * TICK); } // when the last swing began, when the next blow may fall
    c[17] = u.yOver == null ? 0 : cm(u.yOver) + 1000;
  }
  bldNumbers(b, c) {
    const own = b.team === 1; c[0] = BI[b.type]; c[1] = 1 - b.team; c[2] = b.cx; c[3] = b.cz; c[4] = b.built ? 1 : 0; c[5] = Math.floor(b.progress * 100); c[6] = Math.max(1, Math.ceil(b.hp)); c[7] = Math.round(b.maxHp);
    c[8] = own ? b.cargo?.length || 0 : 0; c[9] = own ? b.nb || 0 : 0; c[10] = own && b.type === 'farm' ? Math.ceil(b.food / 5) * 5 : 0;
  }
}

// ---------- guest ----------
const NOBODY = { id: 0, kind: 'unit', type: 'peasant', alive: false, hp: 0, maxHp: 1, x: 0, z: 0, y: 0, yaw: 0, team: 1, size: 1, amt: 0, rt: 'f', d: { rad: .4, name: '' }, task: { type: 'idle' } }; // stands in for anything this screen doesn't know
const row = (r, max) => Array.isArray(r) && r.length <= max && r.every(num), rows = (l, max = 3000) => (Array.isArray(l) ? (l.length > max ? l.slice(0, max) : l) : []);
/** A game object in an order travels as its number, everything else as it is. */
const enc = x => (x == null || typeof x !== 'object' ? x : Array.isArray(x) ? x.map(enc) : x.kind === 'res' ? { r: x.id } : x.pending ? { c: x.pending } : x.kind ? { i: x.id } : Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enc(v)])));
const farmed = (u, b) => b.farmer && b.farmer !== u && b.farmer.alive && b.farmer.task.b === b;
// Orders that also start at once on the guest's own screen, instead of waiting for the next picture...
const NOW = new Set(['povStrike', 'povDodge', 'useAbility', 'setMount', 'farm', 'setStance', 'setRally', 'cheat']);
// ...and orders whose answer the buttons need ("not enough wood", "can't build there"): the same rules are tried here on a throw-away copy (ask)
const ASK = new Set(['command', 'sendPeasants', 'ringBell', 'train', 'research', 'trade', 'startBuilding', 'unloadAt', 'gather', 'hunt', 'formation']), NO = new Set([undefined, null, false, 0, 'no', 'age', 'cost', 'full']);
const nop = () => {}, DRY = { setTask: nop, moveTo: nop, attack: nop, amove: nop, build: nop, fetch: nop, ungarrison: nop, kill: nop, recount: nop, farm: (u, b) => !farmed(u, b),
  gather(u, r) { if ((r.fish ? !u.d.fisher : u.type !== 'peasant') || this.reaches(u, r)) return true; this.cantReach(u, r.x, r.z); return false; }, hunt(u, a) { return this.gather(u, a); },
  formation(l, x, z) { this.asNear(l, x, z); return true; }, // (only to say so when they can't get there)
  cantReach(u, x, z) { Game.prototype.cantReach.call(Object.getPrototypeOf(this), u, x, z); } };

export class GuestSync {
  constructor(app, link) {
    const g = app.game; Object.assign(this, { a: app, g, l: link, povT: 0, n: 0, started: false, ents: new Map(), jobs: [], fallen: [], q: [], purse: null, queues: new Map(), env: null, ab: [0, 0, 0], me: null, lagT: 0 });
    g.puppet = true; g.checkEnd = () => {}; g._shoot = g.shoot.bind(g); this.wipe(); g.fow?.load(btoa('\0'.repeat(g.fow.seen.length / 8))); // start from an empty field and an unexplored map: everything arrives from the host
    for (const fn of Object.keys(ORDERS)) g[fn] = (...args) => this.call(fn, args);
    link.on('snap', m => this.apply(m));
  }
  /** Forget every unit and building (at the start, and when the host's game was reloaded: what fell since his last save is back). My groups find their men again (groups.js). */
  wipe() {
    const g = this.g; if (this.a.mode === 'pov') this.a.exitPOV(); this.a.select?.([]); this.a.groups?.clear();
    for (const u of g.units) { u.batch.release(u.slot); u.ring?.removeFromParent(); u.wake?.removeFromParent(); } g.units.length = 0; for (const b of [...g.blds]) { b.ring?.removeFromParent(); g.unplace(b); } g.blds.length = 0;
    this.a.drops?.forget(); g.hero = { alive: false }; this.ents.clear(); this.started = false; this.me = null;
  }

  // ----- my orders -----
  call(fn, args) {
    const g = this.g, P = Game.prototype; let r = true;
    if (fn === 'farm') { const [u, b] = args; if (farmed(u, b)) return false; b.farmer = u; u.task = { type: 'farm', b }; }
    else if (NOW.has(fn)) { r = P[fn].apply(g, args); if (r === false) return r; if (r === undefined) r = true; if (fn === 'useAbility') this.castT = g.time; }
    else if (ASK.has(fn)) { r = this.ask(fn, args); if (NO.has(r)) return r; }
    if (fn.startsWith('pov')) this.tell(); // (where I stand and look goes ahead of the blow)
    if (!this.q.length) queueMicrotask(() => { const q = this.q; this.q = []; this.purse = null; this.queues.clear(); for (let i = 0; i < q.length; i += 100) this.l.send({ k: 'rpc', q: q.slice(i, i + 100) }); }); // everything one tap orders travels together
    this.q.push([fn, enc(args)]); return r;
  }
  /** What will the host say? The game's own rules answer, on a stand-in with a copy of my purse; nothing real changes. */
  ask(fn, args) {
    const g = this.g, d = Object.assign(Object.create(g), DRY); this.purse = this.purse || g.T.map(T => ({ ...T, price: T.price && { ...T.price } })); d.T = this.purse; d.blds = g.blds.slice(); let clear = false;
    d.unplace = () => { clear = true; }; d.canPlace = (...a) => clear || g.canPlace(...a);
    d.placeBuilding = (team, type, cx, cz) => ({ kind: 'bld', type, team: 0, d: BD[type], pending: [cx, cz], cx, cz, alive: true, built: false }); // (my villagers can be sent to it before it has a number)
    if (fn === 'train' || fn === 'research') { const b = args[0]; if (!this.queues.has(b)) this.queues.set(b, [...b.queue]); args = [Object.assign(Object.create(b), { queue: this.queues.get(b) }), args[1]]; }
    if (fn === 'unloadAt') args = [Object.assign(Object.create(args[0]), { cargo: [] }), args[1], args[2]];
    return (DRY[fn] || Game.prototype[fn]).apply(d, args);
  }
  /** Tell the host where the unit I'm playing as is, and the ship I'm steering. */
  tell() {
    const u = this.a.mode === 'pov' ? this.a.pov.unit : null, where = u => ({ k: 'pov', i: u.id, x: cm(u.x), z: cm(u.z), y: ang(u.yaw), h: u.yOver == null ? 0 : cm(u.yOver) + 1000 });
    if (this.me && this.me !== u) { this.l.send({ ...where(this.me), off: 1 }); this.me = null; }
    if (u?.alive) { const s = u.onShip?.alive ? u.onShip : null; this.me = u; this.l.send({ ...where(u), b: u.blocking ? 1 : 0, r: u.indoors ? 1 : 0, s: s ? [s.id, cm(s.x), cm(s.z), ang(s.yaw)] : 0 }); }
  }

  // ----- every frame: glide between the pictures from the host -----
  update(dt) {
    const g = this.g, T = g.time, me = this.a.mode === 'pov' ? this.a.pov.unit : null, k = Math.min(1, dt * 9); if (!dt) return;
    if ((this.povT += dt) >= .1) { this.povT = 0; if (me || this.me) this.tell(); }
    for (const u of g.units) {
      if (u.nx === undefined) continue; const f = u.fl;
      if (!u.possessed) { const q = Math.min(.25, Math.max(0, T - u.nt)); u.x += (u.nx + u.nvx * q - u.x) * k; u.z += (u.nz + u.nvz * q - u.z) * k; u.yaw += angDiff(u.yaw, u.nyaw) * k; } // (between two pictures they walk on at their pace)
      if (f & FIGHTING) u.engT = T; if (f & STUNNED) u.stunT = T + .25; if (f & FROZEN) u.frozenT = T + .25; if (f & CHILLED) u.chillT = T + .25; if (u.cast && T >= u.cast.at) u.cast = null; // (landing the blow is the host's business)
    }
    { const v = me?.onShip || me, far = v && v.nx !== undefined && Math.hypot(v.nx - v.x, v.nz - v.z) > 5 + v.d.spd * .3; this.lagT = far ? this.lagT + dt : 0; if (this.lagT > .8) { v.x = v.nx; v.z = v.nz; this.lagT = 0; } } // the host won't have me where I think I am
    for (const a of animals) if (a.nx !== undefined) { const q = Math.min(1, dt * 5), w = Math.min(.4, Math.max(0, T - a.nT)); a.x += (a.nx + a.nvx * w - a.x) * q; a.z += (a.nz + a.nvz * w - a.z) * q; a.yaw += angDiff(a.yaw, a.nyaw) * q; a.y = heightAt(a.x, a.z); }
    for (const b of g.blds) {
      if (!b.built && b.d.sky && b.alive) { // a building of the Skyborn on its way down: it falls evenly between the pictures, and never climbs again
        const a = airFrom(b), was = b.progress, to = b.np + .005 - was; b.progress = clamp(was + dt / b.d.time * (was < a ? 1 / (g.T[b.team].dropK || 1) : 1) * clamp(1 + to * 12, 0, 6), was, .995); if (was < a && b.progress >= a) g.onDrop?.(b);
      }
      let q = b.team === 0 && b.queue[0]; if (!q) continue;
      if (!q.tech && q.t >= 1 && g.full(0)) { // no room for him: he waits, and research queued behind him goes ahead
        if (!q.told) { q.told = 1; g.toast(g.T[0].cap >= MAX_POP ? `Your people can't grow beyond ${MAX_POP}: the next ${g.stat(0, q.type).name} is waiting.` : `The next ${g.stat(0, q.type).name} is waiting for a place to live: build a House.`, 4); }
        if (!(q = b.queue.find(o => o.tech))) continue;
      }
      q.t = Math.min(1, q.t + dt / (q.tech ? TECH[q.tech].time : g.stat(0, q.type).time));
    }
    if (this.env) { const e = g.env, E = this.env, q = Math.min(1, dt); if (Math.abs(E.tod - e.tod) > 3) e.tod = E.tod; e.tod += dt; E.tod += dt; for (const c of ['cloud', 'rain', 'mist']) e[c] += (E[c] - e[c]) * q; }
    const h = g.hero; if (h?.alive && h.abil && T - (this.castT ?? -9) > 1.5) abilsOf(h).forEach((k, i) => { h.abil[k] = this.ab[i]; });
  }
  /** true at most once in so many seconds (warnings) */
  once(what, secs) { const m = this.told || (this.told = {}), T = this.g.time; if (T - (m[what] ?? -99) < secs) return false; m[what] = T; return true; }
  find(ref) { return ref > 0 ? this.ents.get(ref) : ref < 0 ? RES.get(-ref) : null; }
  /** Something doesn't fit: ask for the whole picture again. */
  again() { if (now() - (this.askT || -9e9) > 1500) { this.askT = now(); this.l.send({ k: 'full' }); } }

  // ----- a picture from the host -----
  apply(m) {
    const g = this.g, all = m.all === 1; if (!num(m.t) || m.t < 0 || m.t > 1e8 || !int(m.n)) return; if (!all && (!this.started || m.n !== this.n + 1)) { this.again(); if (!this.started) return; } this.n = m.n;
    const T = this.at = m.t / TICK, gap = T - g.time; g.time = !this.started || Math.abs(gap) > .4 ? T : g.time + gap * .15; const known = all ? new Set() : null; // (known: who is still there)
    if (row(m.T, 20) && m.T.length === 16) this.purseRow(m.T); if (Array.isArray(m.K)) this.techs(m.K);
    if (row(m.e, 5) && m.e.length === 5) { const e = this.env = { tod: clamp(m.e[0] / 10, 0, 1e5), cloud: clamp(m.e[2] / 100, 0, 1), rain: clamp(m.e[3] / 100, 0, 1), mist: clamp(m.e[4] / 100, 0, 1) }; g.env.weather = SKIES[m.e[1]] || 'clear'; if (!this.started) Object.assign(g.env, e); }
    // buildings: first the ones that are gone (a gate may stand where a piece of wall was), then the rest
    const fresh = rows(m.b).filter(r => row(r, BF + 2)); for (const id of rows(m.bx)) this.lose(this.ents.get(id), fresh);
    for (const r of fresh) { this.building(r); known?.add(r[0]); } if (all) for (const b of g.blds) if (b.queue.length && !rows(m.q).some(r => r?.[0] === b.id)) b.queue = []; for (const r of rows(m.q)) this.training(r); // (a full picture leaves out those who train nobody)
    if (all) for (const r of rows(m.y)) { const b = row(r, 4) && this.ents.get(r[0]), res = RES.get(r[3]); if (b?.kind === 'bld' && b.team === 0 && !b.rally) b.rally = { x: r[1] / 100, z: r[2] / 100, ...(res && { res }) }; }
    for (const r of rows(m.u)) if (row(r, UF + 2)) { this.unitRow(r); known?.add(r[0]); }
    if (known) for (const [id, o] of [...this.ents]) if (!known.has(id)) { if (o.kind === 'bld') this.lose(o, fresh); else this.bury(o); }
    for (const u of this.jobs) this.job(u); this.jobs.length = 0;
    for (const r of rows(m.r, 20000)) { const o = row(r, 2) && r.length === 2 && RES.get(r[0]); if (!o) continue; if (r[1] <= 0) { if (o.alive) takeRes(o, o.amt + 1); } else o.amt = Math.min(r[1], 1e6); }
    for (const r of rows(m.a)) if (row(r, 6) && r.length === 6) this.beast(r);
    if (this.started) for (const f of rows(m.fx, 300)) try { this.event(f); } catch (e) { oops(e); }
    for (const u of this.fallen) this.fall(u); this.fallen.length = 0; for (const id of rows(m.ux)) { const u = this.ents.get(id); if (u?.kind === 'unit') this.bury(u); }
    if (this.pop) [g.T[0].pop, g.T[0].cap] = this.pop; if (!this.started) { this.started = true; g.fow?.refresh(); this.a.groups?.recall(); }
    if ((m.o === 1 || m.o === 2) && !g.over) { g.over = m.o === 1 ? 'win' : 'lose'; g.onEnd?.(g.over); }
    if (!this.framed) { const h = g.blds.find(b => b.team === 0 && b.type === 'hall'); if (h) { this.framed = true; this.a.rts.yaw = this.a.rts.home = Math.PI * .75; this.a.rts.lookAt(h.x - 6, h.z + 6); } } // look at my own village first
  }
  purseRow(v) {
    const g = this.g, T = g.T[0], E = g.T[1]; RT.forEach((r, i) => { T[r] = v[i]; }); T.bell = v[15] === 1; this.pop = [v[5], v[6]]; T.price = { f: v[7] / 100, w: v[8] / 100, s: v[9] / 100 }; g.heroRespawn = v[10]; for (let i = 0; i < 3; i++) this.ab[i] = v[11 + i] / 10;
    for (const [t, S, a] of [[0, T, v[4]], [1, E, v[14]]]) if (int(a) && a >= 0 && a < 4 && S.age !== a) { S.age = a; g.refreshLooks(t); g.figures.setAge(t, a); }
  }
  /** Finished technologies: news for the player, and new numbers for every soldier. */
  techs(K) {
    const g = this.g, bare = Object.assign(Object.create(g), { units: [], blds: [], onTech: nop, refreshLooks: nop }); for (const t of [0, 1]) { // (bare: only the side's own numbers change here, those of its people and buildings come from the host)
      const T = g.T[t], got = rows(K[t], TT.length).map(i => TT[i]).filter(Boolean), neu = got.filter(k => !T.techs.has(k)); if (!neu.length && got.length === T.techs.size) continue; T.techs = new Set(got); if (!neu.length) continue;
      for (const k of neu) Game.prototype.applyTech.call(bare, t, k); g.statCache.clear(); for (const u of g.units) if (u.team === t) u.d = g.stat(t, u.type); g.refreshLooks(t); if (this.started) for (const k of neu) { const a = TECH[k].toAge; if (a) { T.age = a; g.figures.setAge(t, a); } g.onTech?.(t, k); }
    }
  }
  building(r) {
    const g = this.g, id = r[0], mask = r[1]; let b = this.ents.get(id), k = 2; const neu = !b;
    if (neu) {
      const type = BT[r[2]], s = type && BD[type].size; if (mask !== ALL_B || r.length !== BF + 2 || !type || !int(id) || id <= 0 || !int(r[4]) || !int(r[5]) || r[4] < 0 || r[5] < 0 || r[4] + s > SIZE || r[5] + s > SIZE || g.blds.length > 1500) return this.again();
      b = g.placeBuilding(r[3] === 1 ? 1 : 0, type, r[4], r[5], r[6] === 1); b.id = id; b.nv = new Int32Array(BF); this.ents.set(id, b);
    } else if (b.kind !== 'bld') return;
    const v = b.nv, was = b.built; for (let f = 0; f < BF; f++) if (mask >> f & 1 && k < r.length) v[f] = r[k++];
    b.built = v[4] === 1; b.np = clamp(v[5] / 100, 0, 1); if (neu || b.built || !b.d.sky) b.progress = b.np; b.maxHp = Math.max(1, v[7]); b.hp = clamp(v[6], 1, b.maxHp); if (b.cargo) { const n = clamp(v[8], 0, 40); if (b.cargo.length !== n) b.cargo = Array(n).fill(null); } b.nb = v[9]; if (b.type === 'farm' && b.team === 0 && was && v[10] > b.food + 50 && b.food < 30 && this.once('sow', 60)) g.toast(`A field was worked out and sown again (${b.d.cost.w} wood).`, 2.5); b.food = v[10];
    if (b.built && (neu || !was)) { g.refreshLooks(b.team); if (!neu) { g.onBuilt?.(b); if (b.team === 0 && (!b.d.wall || b.d.gate)) g.toast(b.d.sky ? `${b.d.name} has landed.` : `${b.d.name} complete.`); } } if (neu || mask & 48) g.setBuildVisual(b);
  }
  training(r) {
    const b = row(r, 8) && this.ents.get(r[0]); if (b?.kind !== 'bld') return; const was = b.queue, old = was[0], t = clamp(r[1] / 20, 0, 1);
    b.queue = r.slice(2).map(c => (c >= 1000 ? { tech: TT[c - 1000], t: was.find(o => o.tech && o.tech === TT[c - 1000])?.t || 0 } : { type: UT[c], t: 0 })).filter(q => q.tech || q.type);
    const q = b.queue[0]; if (!q) return; if (old && old.type === q.type && old.tech === q.tech && Math.abs(old.t - t) < .12) { q.t = Math.max(old.t, t); q.told = old.told; } else q.t = t; // (still the same one: no jumping back)
  }
  /** A building is gone: burnt down, pulled down, or replaced by a gate. */
  lose(b, fresh) {
    const g = this.g; if (b?.kind !== 'bld') return; this.ents.delete(b.id); if (!b.alive) return; b.cargo = null; const at = this.a.sel?.includes(b);
    if (!this.started || (b.d.wall && fresh.some(r => r[1] === ALL_B && BT[r[2]] && r[4] <= b.cx && r[5] <= b.cz && r[4] + BD[BT[r[2]]].size > b.cx && r[5] + BD[BT[r[2]]].size > b.cz))) { b.ring?.removeFromParent(); g.unplace(b); g.blds = g.blds.filter(o => o !== b); }
    else { if (b.type === 'farm' && b.team === 0 && b.built && b.food <= 5 && b.hp > b.maxHp * .5) g.toast(`A farm is worked out, and there is no wood (${b.d.cost.w}) to sow it again.`); Game.prototype.kill.call(g, b); }
    if (at) this.a.select(this.a.sel.filter(o => o !== b));
  }
  unitRow(r) {
    const g = this.g, T = g.time, id = r[0], mask = r[1]; let u = this.ents.get(id), k = 2; if (u && !u.alive && mask === ALL_U && !(r[10] & DEAD)) { this.bury(u); u = null; } const neu = !u; // (dead on this screen only: it starts afresh)
    if (neu) {
      const type = UT[r[2]]; if (mask !== ALL_U || r.length !== UF + 2 || !type || !int(id) || id <= 0 || g.units.length > 900) return this.again();
      u = g.spawnUnit(r[3] === 1 ? 1 : 0, type, clamp(r[4] / 100, 0, SIZE), clamp(r[5] / 100, 0, SIZE)); u.id = id; u.nv = new Int32Array(UF); this.ents.set(id, u);
    } else if (u.kind !== 'unit') return;
    const v = u.nv; for (let f = 0; f < UF; f++) if (mask >> f & 1 && k < r.length) v[f] = r[k++];
    const type = UT[v[0]], own = u.team === 0, fl = u.fl = v[8]; if (type && type !== u.type) { u.batch.release(u.slot); u.type = type; u.d = g.stat(u.team, type); u.batch = g.figures.get(u.team, type); u.slot = u.batch.alloc(); u.scale = u.d.scale || 1; } // (mounted or got down)
    const x0 = u.nx, z0 = u.nz; u.nx = clamp(v[2] / 100, 0, SIZE); u.nz = clamp(v[3] / 100, 0, SIZE); u.nyaw = rad(v[4]);
    { const d = neu ? 0 : Math.hypot(u.nx - x0, u.nz - z0), w = d > .03 && d < 4 && !(fl & DEAD) ? clamp(v[7] / 10, 0, 40) / d : 0; u.nvx = w && (u.nx - x0) * w; u.nvz = w && (u.nz - z0) * w; u.nt = this.at; } // where to, and how fast
    if (neu || (!u.possessed && Math.hypot(u.nx - u.x, u.nz - u.z) > 9)) { u.x = u.nx; u.z = u.nz; u.yaw = u.nyaw; }
    u.hp = v[5]; u.maxHp = Math.max(1, v[6]); if (!u.possessed) { u.speedNow = clamp(v[7] / 10, 0, 40); u.blocking = !!(fl & BLOCKING); u.yOver = v[17] > 0 ? (v[17] - 1000) / 100 : null; }
    if (fl & ROUTED && !u.routed && own && this.started) { if (this.once('rout', 8)) g.onAlert?.(u.nx, u.nz, 'danger', `Your ${u.d.plural} are fleeing! Bring your ${UD[g.heroType(0)].name} close to rally them.`, 2); } u.routed = fl & ROUTED ? T + 1 : 0; u.inspired = !!(fl & INSPIRED); u.morale = clamp(v[13] * 5, 0, 100); if (mask & 256) u.stance = STANCES[fl >> 9 & 3];
    if (fl & BOARDED) { if (!u.boarded) { u.boarded = NOBODY; u.selected = false; if (own && this.a.sel?.includes(u)) this.a.select(this.a.sel.filter(o => o !== u)); } } else u.boarded = null;
    if (mask & 1536 || neu) this.jobs.push(u); if (mask & 2048) u.carry = v[11] > 0 ? { rt: RT[(v[11] & 7) - 1] || 'f', amt: v[11] >> 3 } : null; if (u.cargo) { const n = clamp(v[12], 0, 40); if (u.cargo.length !== n) u.cargo = Array(n).fill(null); }
    const vet = v[14] & 3; if (vet > (u.vet || 0) && !neu) { u.vet = vet; g.onPromote?.(u); if (own && this.once('promo', 4)) g.toast(`${u.d.hero ? 'Your ' + u.d.name : (/^[AEIOU]/.test(u.d.name) ? 'An ' : 'A ') + u.d.name} is now ${vet === 1 ? 'a Veteran' : vet === 2 ? 'Elite' : 'a Champion'} ${'★'.repeat(vet)}`, 2.5); } u.vet = vet; u.kills = v[14] >> 2;
    if (!u.possessed) { if (mask & 1 << 15) { u.swingT = T - v[15] / TICK; if (!neu && u.type === 'peasant' && u.swingT < .4) { const t = u.task, w = t.type === 'build' || t.type === 'repair' ? 'knock' : t.type === 'farm' ? 'dig' : t.type === 'gather' && !t.res?.animal ? { w: 'chop', g: 'stone', s: 'stone' }[t.res?.rt] : null; if (w) g.onWork?.(u, w); } } if (mask & 1 << 16) u.cd = v[16] / TICK - T; }
    if (fl & DEAD) { if (u.alive) this.fallen.push(u); return; } if (!u.d.hero) { if (neu && this.started && own) { const b = g.blds.find(o => o.team === 0 && o.built && o.d.trains && Math.hypot(o.x - u.x, o.z - u.z) < o.size + 3); if (b) g.onTrained?.(u, b); } return; }
    if (own && g.hero !== u) { g.hero = u; u.abil = u.abil || {}; if (neu && this.started) { g.toast(`Your ${u.d.name} has returned.`); g.onHero?.(u); } } else if (neu && !own && this.started && T > 60) g.toast(`The enemy ${u.d.name} has returned.`, 2.5);
  }
  /** What it is doing, and to whom. */
  job(u) {
    const v = u.nv, type = JOBS[v[9]] || 'idle', o = this.find(v[10]) || NOBODY, t = { type, x: u.nx, z: u.nz };
    if (type === 'idle' && u.team === 0 && u.task.type === 'repair' && this.g.T[0].w < 1 && this.once('wood', 8)) this.g.toast('Not enough wood to repair.', 2);
    if (type === 'gather') t.res = o.kind === 'res' ? o : { ...NOBODY, kind: 'res' }; else if (type === 'attack') t.t = o; else if (type === 'follow') t.leader = o; else if (type === 'board') t.ship = o; else if (type === 'return') t.drop = o; else t.b = o; u.task = t; if (type === 'farm' && o.kind === 'bld') o.farmer = u;
  }
  beast([id, x, z, yaw, hp, f]) {
    const a = RES.get(id), T = this.g.time; if (!a?.animal) return; if (hp < a.hp && this.started) { a.hurtAt = T; if (hp <= 0) a.deadAt = T; } a.hp = Math.max(0, hp); const nx = clamp(x / 100, 0, SIZE), nz = clamp(z / 100, 0, SIZE);
    a.moving = !!(f & 1) && hp > 0; const neu = a.nx === undefined || !this.started, s = Math.max(.2, T - a.nT); a.nvx = neu ? 0 : (nx - a.nx) / s; a.nvz = neu ? 0 : (nz - a.nz) / s; a.spd = clamp(Math.hypot(a.nvx, a.nvz), 0, 12); if (!a.moving || a.spd > 11) a.nvx = a.nvz = 0; if (neu) { a.x = nx; a.z = nz; a.yaw = rad(yaw); } a.nx = nx; a.nz = nz; a.nyaw = rad(yaw); a.nT = T; if (f & 2) a.biteAt = T; a.angry = f & 4 ? NOBODY : null;
  }
  fall(u) {
    const g = this.g, T = g.time; let foe = T - (u.foeT ?? -9) < 1.5 ? u.foe : null; if (!foe) { let fd = 9; for (const o of g.units) if (o.alive && o.team !== u.team) { const d = dist(o, u); if (d < fd) { fd = d; foe = o; } } }
    u.fell = sideOf(u, foe); u.alive = false; u.dead = true; u.deathT = this.started ? 0 : 9; u.selected = false; u.hp = 0; u.blow = u.cast = null; if (u.ring) { u.ring.removeFromParent(); u.ring = null; } if (!this.started) return;
    if (u.d.ship) for (const o of g.units) if (o.onShip === u) { o.x = o.nx; o.z = o.nz; } // washed ashore where the host says
    g.onUnitDeath?.(u); if (u.team === 0 && u.d.hero && !u.possessed) g.toast(`Your ${u.d.name} has fallen! Back in 30s.`, undefined, { x: u.x, z: u.z, kind: 'danger', pri: 2 });
  }
  bury(u) { const g = this.g, i = g.units.indexOf(u); this.ents.delete(u.id); if (u.alive) { u.alive = false; if (this.a.pov.unit === u) this.a.exitPOV(); this.a.select?.(this.a.sel.filter(o => o !== u)); } u.ring?.removeFromParent(); u.wake?.removeFromParent(); u.wake = u.ring = null; if (i >= 0) { u.batch.release(u.slot); g.units.splice(i, 1); } }

  /** Things that happened: arrows, hits, spells, the enemy hero's blows. Only for show: what they do to anybody is in the numbers above. */
  event(f) {
    if (!Array.isArray(f) || f.length > 40 || !f.every((v, i) => (i ? num(v) : typeof v === 'string'))) return; const g = this.g, T = g.time, a = this.find(f[1]), b = this.find(f[2]), mine = a && a === this.a.pov.unit;
    switch (f[0]) {
      case 'h': { // a hit
        if (!a || a.kind === 'res') return; const n = clamp(f[3] || 0, 0, 9999), src = b && b.kind !== 'res' ? b : null; a.hitT = T; if (src) { a.foe = src; a.foeT = T; }
        if (a.kind === 'unit' && n > a.maxHp * .03 && T - (a.flinchAt ?? -9) > 1.1) { a.flinchAt = T; a.flinchN = Math.random() * 8 | 0; } g.onHit?.(a, src, n);
        if (a.team === 0 && b?.team !== 0 && (a.type !== 'peasant' || src?.kind === 'unit')) g.warn(a); return; // (the same warnings as in any other game)
      }
      case 'i': if (a?.d?.ranged && [f[2], f[3], f[4]].every(int) && g.shots.length < 250) g.shootVisual(a, { spot: 1, x: f[2] / 100, y: f[3] / 100, z: f[4] / 100 }); return; // a shot aimed by hand
      case 's': if (a?.kind === 'bld') { a.aimAt = b; a.aimT = T; } if (a && b && a.d && g.shots.length < 250) g.shootVisual(a, b, BIG[f[3]], f.length === 7 && a.kind === 'bld' ? { x: f[4] / 100, y: f[5] / 100, z: f[6] / 100 } : undefined); return; // an arrow, a stone, a spell in flight
      case 'z': { const r = f[4] / 10, life = f[5] / 10; if (SPELLS[f[1]] && spot(f[2] / 100, f[3] / 100) && r > 0 && r < 8 && life >= 0 && life < 20) g.onZone?.({ kind: SPELLS[f[1]], x: f[2] / 100, z: f[3] / 100, r, life }); return; } // a spell's mark on the ground
      case 'c': case 'a': { // a hero begins a special attack: the wind-up... and it lands
        const k = AB[f[2]]; if (!a?.d?.hero || !k) return; const wind = ABIL[k].wind || 0, late = ABIL[k].late || 0;
        if (f[0] === 'c') { if (a.team === 0 && T - (this.castT ?? -9) < 1.5) return; a.spec = k === 'spear' ? null : k; a.specAt = T + wind + late; if (k === 'spear' || a.d.horse) a.swingT = -wind; g.onCast?.(a, k, wind); return; } // (my own started when I pressed the button)
        a.spec = k === 'spear' ? null : k; a.cast = null; if (Math.abs((a.specAt ?? -9) - T - late) > .35) a.specAt = T + late; if (!a.possessed) a.swingT = 0;
        if (k === 'slam') a.slamAt = { x: a.x + Math.sin(a.yaw) * 1.6, z: a.z + Math.cos(a.yaw) * 1.6 }; if (k === 'frost') for (const o of g.units) if (o.alive && o.team !== a.team && !o.d.ship && dist(o, a) < 5.5) o.frozenT = T + .5;
        if (k === 'chain') { const p = f.slice(3).map(v => v / 100); a.boltPts = p.length >= 6 && p.length <= 18 && p.length % 3 === 0 ? Array.from({ length: p.length / 3 }, (_, i) => p.slice(i * 3, i * 3 + 3)) : null; }
        if (a.d.champ) { const p = f.slice(3); a.marks = p.length && p.length % 2 === 0 ? Array.from({ length: p.length / 2 }, (_, i) => [p[i * 2] / 100, p[i * 2 + 1] / 100]) : null; if (a.marks?.some(([x, z]) => !spot(x, z) || Math.hypot(x - a.x, z - a.z) > 45)) return; championShows(g, a, k); if (mine && a.marks && RUSHES.includes(k)) rushSeen(g, a, k); }
        if (k === 'spear') { const s = g.shots[g.shots.length - 1]; if (s?.src === a) s.mesh.scale.set(1.4, 1.4, 2.6); } g.onAbility?.(a, k); return;
      }
      case 'b': { const mv = MV[f[2]]; if (!a || mine || !mv) return; const w = MOVES[mv].wind; a.lastMove = mv; a.spec = mv === 'leap' || mv === 'kick' ? mv : null; a.specAt = T + w; a.swingT = -w; g.onBlow?.(a, mv, w); return; } // the friend's hero strikes by hand
      case 'd': if (a && !mine) g.onDodge?.(a); return;
      case 'l': if (a && b) g.onHead?.(a, b); return; // an aimed shot into the head
      case 'p': if (a && b) { a.ripT = T + 1.5; a.cd = Math.min(a.cd, .05); g.onParry?.(a, b); } return;
      case 'k': if (a) g.onBlock?.(a, b); return;
      case 'e': if (a) g.onEvade?.(a); return;
      case 'j': if (a && b) g.onCharge?.(a, b); return;
      case 'o': { const x = f[2] / 100, z = f[3] / 100; if (g.sky && spot(x, z)) g.onStrike?.({ x, z, team: f[1] === 0 ? 0 : 1, at: T + STRIKE_WAIT }, f[4] === 1); return; }
      case 'q': if (a?.d?.heal) g.onHeal?.(a); return; // a healer at work
      case 'f': if (a?.kind === 'unit' && a.team === 0 && spot(f[2] / 100, f[3] / 100)) Game.prototype.cantReach.call(g, a, f[2] / 100, f[3] / 100); return; // one of mine can't get to his work
      case 'g': if (a?.kind === 'bld' && RT[f[2]]) g.onDeposit?.({ team: 0 }, a, RT[f[2]], clamp(f[3] || 0, 0, 9999)); return; // goods brought in: "+10 wood" over the storehouse
      case 'w': { const beast = RES.get(f[1]); if (beast?.animal && b) g.onBear?.(beast, b); }
    }
  }
}
