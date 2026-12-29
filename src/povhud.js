// The screen in hero view: the fighting buttons under your right thumb, your own portrait and life, the name and life of the
// enemy you are aiming at (over his head), sparks that warn of a coming blow, damage numbers, where a hit came from, and what
// to do when you fall. The controls behind the buttons are in pov.js.
import * as THREE from 'three';
import { medal, picture } from './icons.js';
import { TEAM, TEAM_CSS } from './models.js';
import { ABIL, abilsOf } from './game.js';
import { heightAt } from './world.js';
import { NAME } from './pov.js';
import { PARRY } from './duel.js';
import { angDiff, dist } from './util.js';

const $ = id => document.getElementById(id), sym = medal;
const SHORT = { spin: 'Whirl', slam: 'Quake', spear: 'Spear', fireball: 'Fire', frost: 'Frost', chain: 'Chain', rocket: 'Rocket', stasis: 'Stasis', strike: 'Orbital', charge: 'Charge', dawn: 'Dawn', sunfall: 'Sunfall', hammerfall: 'Leap', rampart: 'Rampart', fault: 'Fault', ember: 'Dance', lanterns: 'Lanterns', fan: 'Blades', axethrow: 'Throw', clap: 'Thunder', rage: 'Rage', volley: 'Arrows', gale: 'Gale', tailwind: 'Wind' }, SYM = { spin: 'spin', slam: 'quake', spear: 'throw', fireball: 'fire', frost: 'frost', chain: 'bolt', rocket: 'rocket', stasis: 'stasis', strike: 'strike' };
const ABTN = ['bSpin', 'bSlam', 'bSpear'], WARN = .62; // a warning spark shows this long before a blow would land
const _v = new THREE.Vector3();

/** Hints shown only the first few times: how often has this one been seen (and count it)? */
const seen = k => { try { const m = JSON.parse(localStorage.getItem('bf.hints') || '{}'), n = m[k] | 0; m[k] = n + 1; localStorage.setItem('bf.hints', JSON.stringify(m)); return n; } catch { return 0; } };

export class PovHud {
  constructor(app, pov) {
    this.a = app; this.p = pov; const touch = this.touch = app.isTouch, key = (k, t = '') => (touch ? '' : `<i class="k">${k}</i>`) + t;
    const face = (id, s, label, k) => { const el = $(id); el.innerHTML = `${sym(s)}<small>${label}</small>` + (k ? key(k) : ''); return el; };
    // fighting buttons act the moment they are touched; the others when the finger comes up. Both work while the other thumb is steering.
    const press = (id, down, up) => { const el = $(id); let by = -1, ptr = -1e9; const end = e => { if (e.pointerId !== by) return; by = -1; el.classList.remove('down'); up?.(); };
      el.addEventListener('pointerdown', e => { e.stopPropagation(); if (e.isTrusted) e.preventDefault(); by = e.pointerId; ptr = performance.now(); el.classList.add('down'); down(); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, end);
      el.addEventListener('click', e => { e.stopPropagation(); if (performance.now() - ptr > 700) { down(); up?.(); } }); }; // (a keyboard or a screen reader)
    const tap = (id, fn) => { const el = $(id); let at = null, ptr = -1e9; el.addEventListener('pointerdown', e => { e.stopPropagation(); at = e.pointerId; el.classList.add('down'); }); el.addEventListener('pointercancel', () => { at = null; el.classList.remove('down'); }); el.addEventListener('pointerleave', () => { at = null; el.classList.remove('down'); });
      el.addEventListener('pointerup', e => { if (at !== e.pointerId) return; at = null; el.classList.remove('down'); ptr = performance.now(); fn(); }); el.addEventListener('click', e => { e.stopPropagation(); if (performance.now() - ptr > 700) fn(); }); };
    this.tap = tap;
    press('bStrike', () => pov.trigger(true), () => pov.trigger(false)); tap('bAim', () => { pov.toggleAim(); this.type = ''; });
    { const el = $('bStrike'); let at = null; // the thumb that strikes or shoots also turns the view: hold and slide
      el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') at = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
      el.addEventListener('pointermove', e => { if (at?.id !== e.pointerId || !pov.holding) return; const dx = e.clientX - at.x, dy = e.clientY - at.y; if (!pov.sliding && Math.hypot(dx, dy) < (pov.draws ? 3 : 10)) return; if (pov.sliding) pov.turn(dx, dy, .0055); pov.sliding = true; at.x = e.clientX; at.y = e.clientY; }); }
    press('bBlock', () => { pov.blockHeld = true; }, () => { pov.blockHeld = false; }); press('bDodge', () => pov.dodge());
    ABTN.forEach((id, i) => press(id, () => this.ability(i))); face('bBlock', 'shield', 'Block', 'C'); face('bDodge', 'dodge', 'Dodge', 'Space');
    tap('bExit', () => app.exitPOV()); tap('bView', () => pov.setFirst(!pov.first)); tap('bFollow', () => pov.toggleFollow()); tap('bAct', () => pov.act()); tap('bMount', () => pov.toggleMount()); tap('bHold', () => app.setPause(true));
    face('bExit', 'map', 'Command', 'Tab'); face('bFollow', 'people', 'Follow<em> me</em>', 'F'); face('bOrders', 'horn', 'Orders', 'O'); face('bHold', 'pause', 'Menu', 'P');
    // orders to your troops: pick who (kept between orders), then what
    tap('bOrders', () => this.orders($('povord').classList.contains('hide'))); $('povord').addEventListener('pointerdown', e => e.stopPropagation());
    for (const b of document.querySelectorAll('[data-who]')) b.addEventListener('click', e => { e.stopPropagation(); this.who(b.dataset.who); }); this.who('near');
    for (const b of document.querySelectorAll('[data-ord]')) b.addEventListener('click', e => { e.stopPropagation(); this.order(b.dataset.ord); });
    this.nums = Array.from({ length: 10 }, () => { const e = document.createElement('span'); e.className = 'dmg'; $('pov').append(e); return { e, t: 9 }; }); this.ni = 0;
    this.warns = Array.from({ length: 3 }, () => { const e = document.createElement('div'); e.className = 'warn hide'; $('pov').append(e); return e; });
    tap('bHeir', () => { const s = this.heir?.alive ? this.heir : this.next(this.u); app.exitPOV(); if (s) app.enterPOV(s); }); tap('bLeave', () => app.exitPOV());
    $('miniw').addEventListener('pointerdown', e => { if (app.mode !== 'pov') return; e.stopPropagation(); e.preventDefault(); $('miniw').classList.toggle('wide'); app.hud.miniT = 0; }, true); // in hero view a tap makes the map bigger or smaller
  }
  who(w) { this.p.who = w; for (const b of document.querySelectorAll('[data-who]')) b.classList.toggle('on', b.dataset.who === w); }
  /** An order for your troops, by button or key (mission III asks whether one was given). */
  order(what) { const p = this.a.pov; if (p.unit?.alive && p.troops(p.who || 'near').length && (what !== 'attack' || p.ahead())) this.ordered = true; p.order(what); this.orders(false); }
  orders(on) { $('povord').classList.toggle('hide', !on); $('bOrders').classList.toggle('on', on); if (on && document.pointerLockElement) document.exitPointerLock(); }
  view(first) { const b = $('bView'); b.innerHTML = `${sym('eye')}<small>${first ? '3rd' : '1st'}<em> person</em></small>` + (this.touch ? '' : '<i class="k">V</i>'); }
  ability(i) { const u = this.p.unit, k = u && abilsOf(u)[i]; if (!k || !u.alive || this.p.room || u.onShip) return; const t = this.p.target || (this.p.manual ? this.p.findTarget() : null); if (!t || t.kind !== 'unit') u.yaw = this.p.yaw; this.a.useAbility(u, k, t); }
  /** You take over a unit. */
  enter(u) {
    const a = this.a, d = u.d; this.u = u; this.type = ''; $('hud').classList.add('hide'); $('pov').classList.remove('hide'); $('povfall').classList.add('hide'); $('pov').append($('miniw')); $('miniw').classList.remove('wide'); document.body.classList.add('povon'); $('joyIdle').classList.toggle('hide', !this.touch);
    $('pov').style.setProperty('--team', '#' + new THREE.Color(TEAM[u.team]).getHexString()); $('pov').style.setProperty('--team2', TEAM_CSS[u.team].map); $('pvname').style.setProperty('--tick', (u.maxHp > 400 ? 100 : u.maxHp > 150 ? 50 : 20) / u.maxHp * 100 + '%'); // (your people's colour; the bar of life is marked every 100, 50 or 20)
    $('pvn').textContent = d.name; $('pvpic').classList.toggle('hide', !picture($('pvpic'), 'u:' + u.type, u.team, a.game.civKeys[u.team])); this.lag = u.hp / u.maxHp; this.hp0 = null; this.hurtK = 0; $('pov').classList.remove('fell');
    const help = $('povhelp'), n = seen('hero'); help.innerHTML = this.touch ? '<b>Left thumb</b> move &nbsp; <b>Right thumb</b> look &nbsp; ' + (this.p.shooter ? (this.p.manual ? '<b>Shoot</b> hold and slide to aim, let go' : '<b>Shoot</b> finds the enemy') : '<b>Two fingers</b> zoom') : '<b>W A S D</b> move &nbsp; <b>Shift</b> run &nbsp; <b>Mouse</b> look (click the picture first, Esc lets go)<br><b>Click</b> ' + (d.ranged ? 'shoot' : 'strike') + (this.p.shooter ? ' &nbsp; <b>C</b> auto or manual aim' : d.ranged || d.mech || d.fly || d.beast || d.heal ? '' : ' &nbsp; <b>Right click / C</b> block') + (d.horse || d.fly || d.hover || d.cls === 'siege' ? '' : ' &nbsp; <b>Space</b> dodge') + (d.hero ? ' &nbsp; <b>R T Y</b> special attacks' : '') + '<br><b>O</b> orders &nbsp; <b>F</b> follow me &nbsp; <b>G</b> enter or board &nbsp; <b>V</b> 1st / 3rd person &nbsp; <b>Tab</b> back';
    help.classList.toggle('hide', n > 3); clearTimeout(this.helpT); this.helpT = setTimeout(() => help.classList.add('hide'), 9000);
  }
  leave() { this.u = null; this.tOn = this.aim = this.actKey = this.hot = undefined; this.tKey = ''; $('pov').classList.add('hide'); $('hud').classList.remove('hide'); const w = $('miniw'); w.classList.remove('wide'); $('hud').append(w); document.body.classList.remove('povon'); this.orders(false); $('hurtfx').style.opacity = 0; for (const w of this.warns) w.classList.add('hide'); $('pvtgt').classList.add('hide'); }
  /** The buttons that fit this unit. */
  buttons(u) {
    const d = u.d, key = u.type + (u.onShip?.type || '') + (this.p.room ? 'r' : '') + (this.p.manual ? 'm' : ''); if (key === this.type) return; this.type = key; const out = u.onShip || this.p.room, f = this.p.room ? null : this.p.fighter, sh = f?.d.ship ? f.d : null, fight = !!f && (f.d.dmg > 0 || !!f.d.heal);
    $('bStrike').classList.toggle('hide', !fight); $('bStrike').innerHTML = sym(sh ? (sh.cannon || sh.fire ? 'fire' : 'bow') : d.heal ? 'heart' : d.magic ? 'cast' : d.sky && !d.flame ? 'gun' : d.fire || d.pulse ? 'fire' : d.cls === 'siege' && !d.bolt ? 'stone' : d.ranged ? 'bow' : 'sword') + `<small>${sh || d.fire || d.pulse ? 'Fire' : d.heal ? 'Heal' : d.magic ? 'Cast' : d.ranged ? 'Shoot' : 'Strike'}</small>` + (this.touch ? '' : '<i class="k">Click</i>');
    { const S = !!fight && this.p.shooter, m = S && this.p.manual; $('bAim').classList.toggle('hide', !S); if (S) { $('bAim').innerHTML = `${sym(m ? 'hand' : 'auto')}<small>${m ? 'Manual' : 'Auto aim'}</small>` + (this.touch ? '' : '<i class="k">C</i>'); $('bAim').setAttribute('aria-label', m ? 'Manual aim: change to auto aim' : 'Auto aim: change to manual aim'); } $('xhair').classList.toggle('man', m); }
    $('bBlock').classList.toggle('hide', !fight || !!sh || d.ranged || d.mech || d.fly || d.beast || d.heal || !(d.dmg > 0)); $('bDodge').classList.toggle('hide', !fight || !!sh || d.horse || d.fly || d.hover || d.cls === 'siege'); $('povabil').classList.toggle('hide', !d.hero || !!out);
    if (d.hero) abilsOf(u).forEach((k, i) => { $(ABTN[i]).innerHTML = `${sym(SYM[k] || k)}<small>${SHORT[k]}</small><b></b>` + (this.touch ? '' : `<i class="k">${ABIL[k].key}</i>`); $(ABTN[i]).setAttribute('aria-label', ABIL[k].name); $(ABTN[i]).dataset.k = k; });
    const mk = (u.type === 'hero' || u.type === 'herohorse') && !out; $('bMount').classList.toggle('hide', !mk); if (mk) $('bMount').innerHTML = sym('horse') + `<small>${d.horse ? 'Dismount' : 'Mount'}</small>` + (this.touch ? '' : '<i class="k">M</i>');
  }
  /** Screen place of a point in the world (null when it is behind you). */
  at(x, y, z) { _v.set(x, y, z).project(this.a.camera); return _v.z > 1 ? null : [(_v.x + 1) / 2 * innerWidth, (1 - _v.y) / 2 * innerHeight]; }
  top(t) { return t.kind === 'bld' ? t.y + t.size * .7 + 1 : (t.y ?? heightAt(t.x, t.z)) + (t.animal ? (t.farm === 'sheep' || t.sp === 'fox' ? 1.1 : 1.9) : (t.d.horse ? 3 : t.type === 'hovertank' ? 2.7 : 2.15) * (t.scale || 1) + (t.air || 0)); }
  put(el, p) { el.style.transform = `translate3d(${p[0].toFixed(1)}px,${p[1].toFixed(1)}px,0)`; }
  update(dt) {
    const u = this.u, p = this.p, g = this.a.game; if (!u) return; const T = g.time; this.buttons(u); if (!(Math.abs(p.yaw - this.yaw0) < .003)) { this.yaw0 = p.yaw; $('miniw').style.setProperty('--a', (p.yaw - Math.PI).toFixed(3) + 'rad'); } // (the round map turns with you: up is where you look)
    if (this.hpU === u.id && u.hp < this.hpWas - .4) this.hurt(this.hpWas - u.hp, this.src); this.hpU = u.id; this.hpWas = u.hp; this.src = null;
    if (this.eyes?.length) this.eyes = this.eyes.filter(w => { if (w.t.hp < w.hp - .5) { this.number(w.t, w.hp - w.t.hp, w.big); return false; } return T < w.T; });
    const hp = Math.max(0, u.hp / u.maxHp); this.lag = Math.max(hp, this.lag - dt * (this.lagW > 0 ? 0 : .35)); this.lagW = Math.max(0, (this.lagW || 0) - dt); if (hp !== this.hp0 || this.lag !== this.lag0) { this.hp0 = hp; this.lag0 = this.lag; $('pvhp').style.width = hp * 100 + '%'; $('pvhp').className = hp < .3 ? 'low' : ''; $('pvlag').style.width = this.lag * 100 + '%'; $('pvnum').textContent = `${Math.ceil(u.hp)} / ${Math.round(u.maxHp)}`; }
    // red edges: bright when you are hit, a slow pulse when little life is left
    this.hurtK = Math.max(0, this.hurtK - dt * 1.7); const red = Math.max(this.hurtK, u.alive && hp < .28 ? .2 + .12 * Math.sin(T * 4.2) : 0); if (Math.abs(red - (this.red0 ?? -1)) > .008) { this.red0 = red; $('hurtfx').style.opacity = red.toFixed(3); }
    if (this.dirT > 0) { this.dirT -= dt; const el = $('hurtdir'); el.style.opacity = Math.max(0, Math.min(1, this.dirT * 1.6)).toFixed(2); if (this.from) el.style.transform = `rotate(${(-angDiff(p.yaw, Math.atan2(this.from.x - u.x, this.from.z - u.z)) * 57.3).toFixed(1)}deg)`; }
    { const held = u.alive && u.stunT > T; if (held !== this.held) { this.held = held; $('povact').classList.toggle('held', held); if (held) this.word(u.frozenT > T ? 'Frozen!' : 'Stunned!'); } } // (nothing you press works until it wears off)
    // who you are aiming at, over his head
    { const t = u.alive ? p.target : null, el = $('pvtgt'), at = t && this.at(t.x, this.top(t), t.z), on = !!at && at[1] > -30; if (on !== this.tOn) { this.tOn = on; el.classList.toggle('hide', !on); } if (!!t !== this.hot) { this.hot = !!t; $('xhair').classList.toggle('on', !!t); }
      if (on) { const x = Math.min(innerWidth - 70, Math.max(70, at[0])); this.put(el, [x, Math.max(x > this.barX - 52 ? 100 : this.touch ? 40 : 46, at[1])]); const k = Math.max(0, t.hp / t.maxHp); if (t.id + ':' + k !== this.tKey) { this.tKey = t.id + ':' + k; $('pvtn').textContent = t.animal ? NAME(t) : t.d.name; $('pvth').style.width = k * 100 + '%'; } } }
    const aim = p.first || p.manual || (!!p.fighter?.d.ranged && !(this.touch && p.shooter)) || !!p.fighter?.d.ship; { const dr = !!(p.draws && p.holding); if (dr !== this.dr) { this.dr = dr; $('xhair').classList.toggle('draw', dr); } } if (aim !== this.aim) { this.aim = aim; $('xhair').classList.toggle('hide', !aim); }
    // a spark over an enemy who is about to strike you: amber = here it comes, white = block now and you turn it aside
    { let n = 0; if (u.alive && !u.onShip && !p.room) g.unitsNear(u.x, u.z, 6, e => { if (n >= 3 || !e.alive || e.team === u.team || e.d.ranged || !(e.engT > T - .3) || !(e.cd > 0 && e.cd < WARN) || dist(e, u) > e.d.rng + e.d.rad + 1.1 || Math.abs(angDiff(e.yaw, Math.atan2(u.x - e.x, u.z - e.z))) > .7) return; const at = this.at(e.x, e.y + 1.62 * e.scale * (e.d.horse ? 1.5 : 1), e.z); if (!at) return; const w = this.warns[n++], now = e.cd < PARRY; w.classList.remove('hide'); w.classList.toggle('now', now); w.style.transform = `translate3d(${at[0].toFixed(1)}px,${at[1].toFixed(1)}px,0) scale(${(now ? 1.15 : .55 + .6 * (1 - (e.cd - PARRY) / (WARN - PARRY))).toFixed(2)})`; });
      if (n && !this.warned && u.d.dmg > 0 && !u.d.ranged && !u.d.beast) { this.warned = 1; if (seen('spark') < 3) this.a.toast('A spark on an enemy: his blow is coming. Press Block as it turns white to parry it!', 5); }
      for (let i = n; i < (this.wn || 0); i++) this.warns[i].classList.add('hide'); this.wn = n; }
    for (const s of this.nums) if (s.t < .8) { s.t += dt; if (s.t >= .8) { s.e.style.opacity = 0; continue; } const at = this.at(s.x, s.y, s.z); if (at) { at[0] += s.side * (26 + s.t * 34); at[1] -= s.t * 46; this.put(s.e, at); s.e.style.opacity = Math.min(1, (0.8 - s.t) * 4).toFixed(2); } else s.e.style.opacity = 0; }
    if ((this.t2 = (this.t2 || 0) - dt) <= 0) { // the slower things, eight times a second
      this.barX = $('povbar').getBoundingClientRect().left; // (from here on the target's name goes below the buttons)
      this.t2 = .12; if (u.d.hero) abilsOf(u).forEach((k, i) => { const b = $(ABTN[i]), left = g.abilityLeft(u, k), part = left / ABIL[k].cd; b.style.setProperty('--cd', (part * 360).toFixed(0) + 'deg'); b.classList.toggle('cool', left > 0); b.querySelector('b').textContent = left > 0 ? Math.ceil(left) : ''; const was = this['l' + i]; if (was > 0 && left <= 0) { b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready'); this.a.sfx?.('ready'); } this['l' + i] = left; });
      const dw = Math.max(0, (u.dodgeT || -9) - .3 + 1.1 - T) / 1.1, db = $('bDodge'); db.style.setProperty('--cd', (Math.min(1, dw) * 360).toFixed(0) + 'deg'); $('bBlock').classList.toggle('on', !!u.blocking); $('bStrike').classList.toggle('rip', u.ripT > T);
      const act = p.action(), key = act ? act.label + act.sub : ''; if (key !== this.actKey) { this.actKey = key; const el = $('bAct'); el.classList.toggle('hide', !act); if (act) el.innerHTML = `${sym(act.label === 'Board' ? 'ship' : act.label === 'Go ashore' ? 'unload' : 'door')}<span>${act.label}<small>${act.sub}</small></span>` + (this.touch ? '' : '<i class="k">G</i>'); }
      $('bFollow').classList.toggle('on', p.followers.some(f => f.alive && f.task.type === 'follow'));
    }
  }
  /** Your blow landed: a number over whoever it hit (gold for the heavy ones). */
  number(t, amt, big) { if (this.a.settings.dmgNum === false || amt < 1) return; const s = this.nums[this.ni = (this.ni + 1) % this.nums.length]; s.x = t.x; s.y = this.top(t) - .85; s.z = t.z; s.side = this.side = -(this.side || 1); s.t = 0; s.e.textContent = Math.round(amt); s.e.className = 'dmg' + (big ? ' big' : ''); }
  tick() { const x = $('xhair'); x.classList.remove('tick'); void x.offsetWidth; x.classList.add('tick'); }
  /** Online guest: the host decides what a blow did, so watch the life of whoever it caught for a moment. */
  watch(hits, big) { const T = this.a.game.time; this.eyes = hits.map(t => ({ t, hp: t.hp, big, T: T + .7 })); }
  /** You were hit: red edges by how hard, and an arc on the side it came from. */
  hurt(amt, src) { this.hurtK = Math.min(1, Math.max(this.hurtK, .3) + amt / 60); this.lagW = .45; if (src) { this.from = src; this.dirT = 1.1; } }
  word(text, cls) { const el = $('povword'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = 'show ' + (cls || ''); }
  /** You have fallen: fight on as the nearest soldier, or go back to the command view. */
  next(u) { return u && this.a.game.units.filter(e => e.alive && e.team === u.team && e !== u && !e.boarded && !e.d.ship && e.d.dmg > 0 && e.type !== 'peasant' && e.d.cls !== 'siege' && dist(e, u) < 60).sort((a, b) => dist(a, u) - dist(b, u))[0]; }
  fallen(u) {
    const g = this.a.game, pick = this.heir = this.next(u);
    if (document.pointerLockElement) document.exitPointerLock(); // the buttons need the mouse
    $('pov').classList.add('fell'); $('fallsub').textContent = u.d.hero ? (g.heroRespawn > 0 ? `Your ${u.d.name} will be back ${u.d.sky ? 'at your Command Ship' : 'in your town'} in ${Math.ceil(g.heroRespawn)} seconds.` : 'Your army fights on without you.') : `The ${u.d.name} is dead. The fight goes on.`; $('bHeir').classList.toggle('hide', !pick); if (pick) $('bHeir').innerHTML = `Fight on<small>as ${/^[AEIOU]/.test(pick.d.name) ? 'an' : 'a'} ${pick.d.name}</small>`; $('povfall').classList.remove('hide');
    clearTimeout(this.fallT); this.fallT = setTimeout(() => { if (this.u === u && !u.alive) this.a.exitPOV(); }, pick ? 7000 : 3200);
  }
}
