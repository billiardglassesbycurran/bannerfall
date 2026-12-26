// Online matches, everything around the battle itself: the lobby (host, invite, join, cancel), the screen that waits for a friend whose
// phone was locked or lost the connection, the way back into a running match (also after reloading the page), and the online menu.
// The connection and the pictures that travel over it are in net.js. Text from the other player is only ever shown as plain text.
import { Link, HostSync, GuestSync, newCode } from './net.js';
import { CIV_LIST, CIVS } from './data.js';
import { HERO_KINDS } from './game.js';
import { MAP, MAP_LIST } from './world.js';
import { saveGame, loadSave, applySave } from './save.js';
import { oops } from './util.js';

const $ = id => document.getElementById(id), now = () => performance.now(), show = (id, v) => $(id).classList.toggle('hide', !v);
const WAIT = 120, KEEP = 180e3, SILENCE = 3000; // seconds the match waits for a friend; how long (ms) it can be returned to after a reload; silence (ms) that means something is wrong
const CODE = /^[A-Z2-9]{5}$/, TOKEN = /^[a-z0-9]{12,40}$/, LOOP = /[?&]loop/.test(location.search), SAVE = 'bf.match.save';
const VER = () => String(window.BF_VERSION), has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
const SKY = 'skyborn', civ = k => (k === SKY || CIV_LIST.includes(k) ? k : 'romans'), folk = k => (CIV_LIST.includes(k) ? k : 'franks'), mine = c => (c.osky ? SKY : folk(c.civ)), home = k => (CIVS[k].sky ? 'Command Ship' : 'Town Hall'), hero = k => (HERO_KINDS.includes(k) ? k : 'hero');
const text = v => (typeof v === 'string' ? v : ''), secret = v => TOKEN.test(text(v));
const ver = v => text(v).replace(/[^\w.]/g, '').slice(0, 12); // (what the other side says it is: letters, digits and dots only)
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(36).padStart(2, '0')).join('');
/** The match this device is in the middle of. This tab first; then any tab, because a phone may have thrown the page away. */
const mem = {
  get() { for (const s of [() => sessionStorage, () => (LOOP ? null : localStorage)]) try { const d = JSON.parse(s()?.getItem('bf.match') || 'null'), T = Date.now(); if (s() !== sessionStorage && !d?.gone && T - d?.at < 17000) continue; /* another tab is still playing it */ if (d && (d.role === 'host' || d.role === 'guest') && CODE.test(d.code) && TOKEN.test(d.token) && has(MAP_LIST, d.map) && Array.isArray(d.civs) && Array.isArray(d.heroes) && T - d.at < KEEP) return d; } catch { /* no storage, or not ours */ } return null; },
  set(d) { for (const s of [() => sessionStorage, () => (LOOP ? null : localStorage)]) try { s()?.setItem('bf.match', JSON.stringify(d)); } catch { /* full or not allowed: then a reload can't come back */ } },
  del() { for (const s of [() => sessionStorage, () => (LOOP ? null : localStorage)]) try { s()?.removeItem('bf.match'); } catch { /* ignore */ } try { localStorage.removeItem(SAVE); } catch { /* ignore */ } },
};

/** The code this tab is waiting under: a phone may throw the page away while the invite is being sent, and the invite must still work after that. */
const waiting = { get() { try { return sessionStorage.getItem('bf.hosting') || ''; } catch { return ''; } }, set(c) { try { if (c) sessionStorage.setItem('bf.hosting', c); else sessionStorage.removeItem('bf.hosting'); } catch { /* no storage */ } } };

export class Online {
  /** h: what main.js lends us — setupGame, showEnd, reloadTo, goFullscreen, showSetup, isTouch, begun and otherVersion (session.js) */
  constructor(app, h) {
    Object.assign(this, { a: app, h, link: null, phase: 'idle', role: null, code: '', tickT: now(), savedT: 0, away: false, trying: false, refused: '' }); app.hold = false;
    const on = (id, fn) => $(id).addEventListener('click', e => { e.stopPropagation(); fn(); });
    on('bHost', () => this.host()); on('bJoin', () => this.join($('joinCode').value)); on('bOnlCancel', () => this.cancel()); on('bInvite', () => this.share());
    $('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') this.join(e.target.value); });
    on('bWaitMore', () => { this.waitT = now(); this.countdown(); }); on('bWaitAI', () => this.playOn()); on('bWaitLeave', () => this.sure('bWaitLeave', () => this.leave()));
    document.addEventListener('visibilitychange', () => {
      const L = this.link; if (!L || this.phase !== 'play') return;
      if (document.hidden) { this.remember(true); L.send({ k: 'away' }); } else { L.heard = this.tickT = now(); L.send({ k: 'back' }); }
    });
    addEventListener('pagehide', () => { const L = this.link; if (!L) return; this.remember(true, 1); if (this.a.game?.over) L.send({ k: 'bye' }); L.close(); }); // the friend sees at once that we are gone
    addEventListener('hashchange', () => { if (!/^#join=/.test(location.hash) || app.multi || this.going) return; if (app.mode === 'menu') this.boot(); else location.reload(); }); // an invite link opened while the game is already on screen
    setInterval(() => { try { this.tick(); } catch (e) { oops(e); } }, 250);
  }

  go(hash) { this.going = true; this.h.reloadTo(hash); }

  // ---------- the lobby ----------
  /** The line under the buttons, and which buttons there are. */
  say(text, code) {
    const el = $('onlineMsg'), busy = this.phase === 'lobby'; el.textContent = ''; if (code) { const b = document.createElement('b'); b.textContent = code; el.append('Your code: ', b, document.createElement('br')); }
    el.append(String(text || '').slice(0, 300)); show('onlineMsg', text || code); show('onlPick', !busy); show('onlBusy', busy); show('bInvite', busy && code); $('online').classList.toggle('busy', busy);
  }
  /** A fresh connection with everything we listen to. */
  open(role, code) {
    this.link?.close(); const L = this.link = new Link(), guest = fn => (...a) => { if (this.role === 'guest') fn(...a); }, host = fn => (...a) => { if (this.role === 'host') fn(...a); };
    Object.assign(this, { role, code, phase: 'lobby', friend: null, away: false, trying: false, refused: '', askedAgain: false, theyAgain: false, left: false, done: false });
    L.on('hello', host((m, c) => this.hello(m, c))).on('ready', host(() => this.ready())).on('map', guest(m => this.map(m))).on('start', guest(m => this.start(m))).on('bad', guest(m => this.bad(m)));
    L.on('away', () => { this.away = true; }).on('back', () => { this.away = false; }).on('bye', () => this.friendLeft()).on('again', () => { this.theyAgain = true; this.again(); });
    L.on('_close', () => { if (this.phase === 'lobby') { if (role === 'host') this.invite(); else if (!this.token) this.stop('The connection was lost. Try again.'); } }).on('_failed', t => { if (this.phase === 'lobby') this.invite(t); });
    L.on('_found', () => { if (this.phase === 'lobby') this.say('Your friend found the game. Connecting…', code); }).on('_net', ok => { if (this.phase === 'lobby' && !L.open) this.invite(ok ? '' : 'No internet. Trying again…'); });
    return L;
  }
  stop(msg) { waiting.set(); this.link?.close(); this.link = null; this.phase = 'idle'; this.token = null; this.say(msg); }
  /** Cancel, Back, or starting another game: nobody can join any more. */
  cancel() { if (this.phase === 'idle') return; mem.del(); this.stop(''); }
  async host(code) {
    const a = this.a, want = has(MAP_LIST, a.cfg.map) ? a.cfg.map : 'riverlands';
    if (want !== MAP.id || (want === 'random' && !code)) { // maps are built when the page loads: switch to the chosen one first, then host (Random: a new land every time)
      const seed = want === 'random' ? 1 + Math.random() * 99998 | 0 : 1; try { localStorage.setItem('bf.cfg', JSON.stringify(a.cfg)); } catch { /* ignore */ } this.useMap(want, seed); this.go(`host=${code || newCode()}&map=${want},${seed}`); return;
    }
    const L = this.open('host', code || newCode()); this.token = null; this.say('Setting up…');
    try { await L.host(this.code, !!code); } catch (e) { if (L === this.link) this.stop(e.message); return; }
    if (L === this.link && this.phase === 'lobby' && !L.open) this.invite();
  }
  invite(note) { this.friend = null; waiting.set(this.code); this.say(note || 'Send your friend an invite. Or tell them the code: they pick Online, type it and press Join. Waiting…', this.code); }
  /** Send the invite link with the phone's share sheet; on a computer it is copied. */
  async share() {
    const url = `${location.origin}${location.pathname}${LOOP ? location.search : ''}#join=${this.code}`, data = { title: 'Bannerfall', text: `Play Bannerfall against me! My code: ${this.code}`, url };
    if (navigator.share && this.h.isTouch) try { await navigator.share(data); return; } catch (e) { if (e?.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(url); this.invite('The invite link is copied. Paste it into a message to your friend. Waiting…'); } catch { this.invite(`Send your friend this link: ${url}`); }
  }
  async join(code, patient) {
    code = String(code || '').trim().toUpperCase(); if (!CODE.test(code)) { this.say('Type the 5-letter code your friend sees.'); return; }
    const L = this.open('guest', code), t0 = now(); this.token = null; this.say('Looking for the game…');
    for (;;) {
      try { await L.join(code); break; } catch (e) { if (L !== this.link) return; if (!patient || now() - t0 > 45000) return this.stop(e.message); } // (an invite may be opened while the friend's game is still loading)
      await new Promise(ok => setTimeout(ok, 2500)); if (L !== this.link) return;
    }
    if (L === this.link) { this.say('Found it. Getting ready…'); this.introduce(); }
  }
  introduce() { const c = this.a.cfg; this.link.send({ k: 'hello', ver: VER(), civ: mine(c), folk: folk(c.civ), god: !!c.god, hero: hero(c.hero), token: this.token || '' }); }
  useMap(id, seed) { try { localStorage.setItem('bf.map', id); if (id === 'random') localStorage.setItem('bf.mapSeed', String(seed)); } catch { /* ignore */ } }

  // ---------- shaking hands ----------
  /** Host: somebody introduces himself. A new friend, or (with the secret of this match) the old one coming back. */
  hello(m, c) {
    const L = this.link; if (c === L.conn) return; if (m.ver !== VER()) { L.refuse(c, 'Your two games are different versions. Both of you: reload the page, then try again.', VER()); if (this.phase === 'lobby') this.h.otherVersion(ver(m.ver), 'host=' + this.code); return; }
    if (this.phase === 'play') {
      if (!this.a.multi || m.token !== this.token) return L.refuse(c, 'This game already has two players.');
      L.accept(c); this.away = false; L.send({ ...this.deal, k: 'start', resume: 1 }); if (document.hidden) L.send({ k: 'away' }); this.a.multi.sync.full = true; return;
    }
    if (secret(m.token)) return L.refuse(c, 'That match is over.'); if (L.open) return L.refuse(c, 'This game already has two players.');
    this.friend = { civ: m.civ === SKY && MAP.id === 'sea' ? folk(m.folk) : civ(m.civ), god: m.god === true, hero: hero(m.hero) }; L.accept(c); L.send({ k: 'map', map: MAP.id, seed: MAP.seed, sky: this.friend.civ === SKY || !!this.a.cfg.osky }); this.say('Your friend is here. Getting ready…', this.code);
  }
  map(m) {
    if (this.phase !== 'lobby' || !has(MAP_LIST, m.map) || !(Number.isInteger(m.seed) && m.seed >= 0 && m.seed < 1e9)) return;
    if (m.map !== MAP.id || (m.map === 'random' && m.seed !== MAP.seed)) { this.say('Loading the map…'); this.useMap(m.map, m.seed); const code = this.code; this.link.close(); this.link = null; this.go(`join=${code}&map=${m.map},${m.seed}`); return; } // (in the address as well: some browsers store nothing)
    const L = this.link; this.models(m.sky === true || this.a.cfg.osky).then(() => { if (L === this.link && this.phase === 'lobby') L.send({ k: 'ready' }); }); // (a first visit may still be downloading the buildings)
  }
  /** Everything that will be seen in the match is here (or has taken too long: then plain shapes stand in for a while). sky: somebody leads the Skyborn. */
  models(sky) { return Promise.all([this.a.town(), sky && Promise.race([this.a.loadSky(), new Promise(ok => setTimeout(ok, 30000))])]); }
  async ready() {
    await this.models(this.friend?.civ === SKY || this.a.cfg.osky);
    const f = this.friend, c = this.a.cfg, L = this.link; if (this.phase !== 'lobby' || !f || !L.open) return; const god = !!c.god && f.god; // God mode only if both players ticked it
    this.token = token(); this.deal = { civs: [f.civ, mine(c)], heroes: [f.hero, hero(c.hero)], god, asked: !!c.god || f.god, token: this.token, gen: token(), cyc: this.a.settings.cycle !== false, map: MAP.id, seed: MAP.seed };
    L.send({ ...this.deal, k: 'start' }); this.begin([mine(c), f.civ], [hero(c.hero), f.hero], god, this.deal.cyc, this.deal.asked);
  }
  /** Guest: the host deals the match (its secret lets us back in later). */
  start(m) {
    if (!secret(m.token) || !secret(m.gen) || !Array.isArray(m.civs) || !Array.isArray(m.heroes)) return;
    if (this.phase === 'play') { if (m.token !== this.token) return; this.away = false; if (m.gen !== this.gen) { this.gen = m.gen; this.a.multi.sync.wipe(); } if (document.hidden) this.link.send({ k: 'away' }); return; } // back in the match (gen: the host's page was reloaded, everything has a new number)
    if (this.phase !== 'lobby') return; const fow = this.token === m.token ? this.fow : null; if (this.token && this.token !== m.token) return;
    this.token = m.token; this.gen = m.gen; this.begin([civ(m.civs[0]), civ(m.civs[1])], [hero(m.heroes[0]), hero(m.heroes[1])], m.god === true && !!(this.a.cfg.god || fow !== null), m.cyc === true, m.asked === true && !m.resume); if (fow) this.a.game.fow?.load(fow);
  }
  bad(m) { const t = text(m.msg).slice(0, 300) || 'That game is not available.', v = ver(m.ver); if (this.phase === 'play') this.refused = t; else { mem.del(); this.stop(t); if (v && v !== VER()) this.h.otherVersion(v, 'join=' + this.code); } }
  begin(civs, heroes, god, cyc, asked) {
    const a = this.a, host = this.role === 'host', L = this.link; waiting.set(); Object.assign(this, { phase: 'play', civs, heroes, god, cyc }); a.multi = { role: this.role, link: L };
    if (this.h.isTouch && !document.fullscreenElement) this.h.goFullscreen();
    this.h.setupGame('skirmish', 1, civs[0], civs[1], god, heroes); const g = a.game; g.pvp = true; g.cycle = cyc; L.heard = now(); // (both players see the same day and night)
    a.multi.sync = host ? new HostSync(a, L) : new GuestSync(a, L); a.toast(`${host ? 'Your friend has joined' : 'Connected'}! ${CIVS[civs[1]].sky ? `They lead the Skyborn: destroy their ${home(civs[1])}!` : `Destroy their ${home(civs[1])}!`}`, 4);
    if (!host && a.cfg.osky && civs[0] !== SKY) a.toast(`The Skyborn have no ships. On the Inland Sea you lead the ${CIVS[civs[0]].name}.`, 5);
    if (asked && !god) a.toast('God mode is off: both players have to tick it.', 4); this.say(''); if (document.hidden) L.send({ k: 'away' }); // (still in the app he sent the invite with)
  }

  // ---------- during the match ----------
  tick() {
    const T = now(), L = this.link, a = this.a, g = a.game, slept = T - this.tickT > 2500; this.tickT = T; this.stayAwake();
    if (this.phase === 'lobby' && this.role === 'host' && !this.friend && has(MAP_LIST, a.cfg.map) && a.cfg.map !== MAP.id) { this.host(this.code); return; } // another battlefield was picked while waiting: load it, the code stays the same
    if (this.phase !== 'play' || !a.multi || !L) return;
    if (slept) L.heard = T; // this page itself was asleep: give the friend a moment before calling them gone
    if (L.open && T - L.sent > 900) L.send({ k: 'ping' }); if (g.over) { if (!this.done) { this.done = true; mem.del(); this.resume(true); } return; } this.done = false;
    if (T - this.savedT > (this.role === 'host' ? 15000 : 5000) && !a.hold) this.remember();
    const quiet = T - L.heard, gone = !L.open || this.away || quiet > SILENCE; if (gone !== a.hold) { if (gone) this.wait(); else this.resume(); } if (a.hold) this.countdown();
    if (this.role === 'guest' && !this.trying && !this.refused && !document.hidden && (!L.open || quiet > 9000)) this.rejoin();
  }
  /** Guest: knock again until the host answers (every few seconds). */
  async rejoin() {
    const L = this.link; this.trying = true; try { await L.join(this.code, 15000); if (L === this.link && this.phase === 'play') this.introduce(); } catch { /* not yet */ } setTimeout(() => { this.trying = false; }, 2500);
  }
  /** The friend is not there: the battle stands still, and the player is told why. */
  wait() { const a = this.a; a.hold = true; this.waitT = now(); a.rts.cancel(); a.pov.cancel(); if (document.pointerLockElement) document.exitPointerLock(); a.setPause(false); $('toasts').textContent = ''; show('wait', true); this.countdown(); }
  countdown() {
    const left = this.refused ? 0 : Math.max(0, Math.ceil(WAIT - (now() - this.waitT) / 1000)), txt = (id, t) => { if ($(id).textContent !== t) $(id).textContent = t; };
    txt('waitT', left ? 'Waiting for your friend…' : this.refused ? 'The match is over' : 'Your friend has not come back');
    txt('waitS', this.refused || (!left ? 'You can go on waiting, or end the match here.' : navigator.onLine === false ? 'You are offline. The match goes on as soon as you are connected again.' : this.away ? 'They switched to another app, or their screen is off.' : 'The connection was lost. The match goes on as soon as they are back.'));
    txt('waitC', left ? `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}` : ''); show('waitC', left); show('bWaitMore', !left && !this.refused); show('bWaitAI', !left && this.role === 'host');
  }
  resume(quiet) { const a = this.a; if (!a.hold) return; a.hold = false; show('wait', false); if (this.role === 'host' && a.multi?.sync) a.multi.sync.full = true; if (!quiet) a.toast('Your friend is back. The match goes on!', 3); }
  /** Host: the friend is not coming back, the computer plays their side from here. */
  playOn() {
    const a = this.a, L = this.link; a.multi?.sync.stop(); a.multi = null; a.game.pvp = false; mem.del(); this.link = null;
    if (L) { const c = L.conn; L.conn = null; L.h = { hello: (m, c) => L.refuse(c, 'You were away for too long: the computer has taken your place.') }; try { c?.close(); } catch { /* already gone */ } setTimeout(() => L.close(), 180000); } // (a friend who comes back a little later hears why he can't go on)
    this.phase = 'idle'; a.hold = false; show('wait', false); this.h.begun('online'); a.toast('The computer takes over your friend\'s side.', 4); // (from now on it is a game like any other: kept, and there under Continue)
  }
  /** The friend chose "Leave match": the day is ours. */
  friendLeft() {
    if (this.phase !== 'play') return; const g = this.a.game; this.left = true; if (!g || g.over) { this.again(); return; } mem.del(); this.resume(true); this.a.setPause(false); g.over = 'win'; this.a.feel?.ended('win'); this.h.showEnd('win'); $('endS').textContent = 'Your friend left the match. The day is yours, Commander.'; this.again();
  }
  leave() { const L = this.link; L?.send({ k: 'bye' }); mem.del(); this.phase = 'idle'; setTimeout(() => { L?.close(); this.go(''); }, 250); }
  /** The menu button during an online match (the battle goes on behind it). */
  menu() { const on = !!this.a.multi; $('pauseT').textContent = on ? 'MENU' : 'PAUSED'; show('bRestart', !on); $('bQuit').textContent = on ? 'Leave match' : 'Main menu'; }
  /** Things that can't be undone want a second tap. */
  sure(id, fn) { const b = $(id), T = now(); if (b.sureT && T - b.sureT < 3000) { b.sureT = 0; fn(); return; } const t = b.textContent; b.sureT = T; b.textContent = 'Sure? Tap again'; setTimeout(() => { b.sureT = 0; b.textContent = t; }, 3000); }
  /** Play again after an online match: when both have asked, both pages load the same map afresh and meet under the same code. */
  again(me) {
    const b = $('bReplay'); if (me) { if (!this.link?.open || this.left) { this.a.toast('Your friend has left.', 2); b.classList.add('hide'); return; } if (!this.askedAgain) { this.askedAgain = true; this.link.send({ k: 'again' }); } }
    if (this.left) { b.classList.add('hide'); return; } b.textContent = this.askedAgain ? 'Waiting for your friend…' : this.theyAgain ? 'Your friend wants to play again!' : 'Play again';
    if (!this.askedAgain || !this.theyAgain || !this.a.game?.over) return; const { role, code, link } = this; this.phase = 'idle'; setTimeout(() => { link.close(); this.link = null; this.go((role === 'host' ? 'host=' : 'join=') + code); }, 300);
  }

  // ---------- the way back after a reload ----------
  /** Note down the match we're in (the host also keeps the battle itself). */
  remember(now_, gone) {
    const a = this.a, g = a.game; if (this.phase !== 'play' || !a.multi || !g || g.over) return; const { role, code, token, civs, heroes, god, cyc } = this; this.savedT = now();
    mem.set({ role, code, token, civs, heroes, god, cyc, map: MAP.id, seed: MAP.seed, at: Date.now(), gone, fow: role === 'guest' ? g.fow?.save() || '' : '' }); if (role === 'host' && (now_ || !a.hold)) saveGame(a, SAVE);
  }
  /** When the page opens: an invite link, a map change on the way to a match, or a match we were in a moment ago. Returns true if we take over. */
  boot() {
    const h = location.hash, take = /^#(host|join)(?:=(\w*))?(&map=\w+,\d+)?$/.exec(h), clean = () => history.replaceState(null, '', location.pathname + location.search);
    if (take) { mem.del(); clean(); if (take[3] && take[1] === 'host') this.a.cfg.map = MAP.id; this.h.showSetup('online'); const code = (take[2] || '').toUpperCase(); if (take[1] === 'host') this.host(CODE.test(code) ? code : null); else { $('joinCode').value = code.slice(0, 5); this.join(code, true); } return true; }
    const d = mem.get(), c = waiting.get(); if (!d) { if (h.length > 1 || !CODE.test(c)) { waiting.set(); return false; } this.h.showSetup('online'); this.host(c); return true; } if (h.length > 1) { mem.del(); return false; } // (another game was chosen)
    if (d.map !== MAP.id || (d.map === 'random' && d.seed !== MAP.seed)) { if (d.tried) { mem.del(); return false; } mem.set({ ...d, tried: 1 }); this.useMap(d.map, d.seed); this.go(''); return true; }
    this.h.showSetup('online'); this.back(d).catch(oops); return true;
  }
  async back(d) {
    await this.models(d.civs.includes(SKY)); const a = this.a, L = this.open(d.role, d.code), civs = [civ(d.civs[0]), civ(d.civs[1])], heroes = [hero(d.heroes[0]), hero(d.heroes[1])]; this.token = d.token;
    if (d.role === 'host') {
      const s = loadSave(SAVE); if (!s) { mem.del(); return this.stop('That match could not be restored.'); }
      this.deal = { civs: [civs[1], civs[0]], heroes: [heroes[1], heroes[0]], god: d.god === true, asked: false, token: d.token, gen: token(), cyc: d.cyc === true, map: MAP.id, seed: MAP.seed };
      this.begin(civs, heroes, d.god === true, d.cyc === true); applySave(a, s); a.game.eHeroSeen = true; this.wait(); return L.host(d.code, true);
    }
    this.fow = d.fow; this.say('Going back to your match…'); const t0 = now();
    while (L === this.link && this.phase === 'lobby') {
      try { if (!L.open) { await L.join(d.code, 15000); if (L !== this.link) return; this.introduce(); } } catch (e) { if (L !== this.link) return; if (now() - t0 > WAIT * 1000) { mem.del(); return this.stop('Your friend is no longer there.'); } }
      await new Promise(ok => setTimeout(ok, 2500));
    }
  }

  /** Keep the phone's screen on while a game is running (watching a battle is not "doing nothing"). */
  async stayAwake() {
    const a = this.a, want = (this.phase === 'lobby' || (!!a.game && !a.game.over && !a.paused)) && !document.hidden && !!navigator.wakeLock; if (this.waking || want === !!this.lock || (want && now() < (this.wakeT || 0))) return;
    if (!want) { this.lock.release().catch(() => {}); this.lock = null; return; }
    this.waking = true; try { const l = this.lock = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { if (this.lock === l) this.lock = null; }); } catch { this.wakeT = now() + 20000; } this.waking = false; // (battery saver may refuse: ask again later)
  }
}
