// What you hear and feel besides the picture: warnings with their marks and horns, the mood of the music, small signals (a soldier
// is ready, a villager stands idle, night falls), vibration, the sound of blows, deaths and fires, and the end of a game.
// The sounds themselves are made in audio.js, the messages are drawn by hud.js.
import * as THREE from 'three';
import { abilsOf, FALL } from './game.js';
import { isNight } from './sky.js';
import { heightAt, WL } from './world.js';

const STONEWORK = { castle: 1, tower: 1, walltower: 1 }, EARTH = [.45, .35, .24], GRIT = [.6, .58, .54];
// Seconds from the last blow until the body reaches the ground, for every way to fall (measured; the falls themselves are in anim.js).
const LANDS = { d_back: .66, d_fwd: .78, d_left: .56, d_right: .76, gs_death: .86, gs_death2: 1.06, ss_death: 1.22, DeathFall: 1.76 };
function lands(u) { const B = u.batch, L = B.D?.[u.fell || ''], d = L?.length && L[(u.slot * 5 + B.ci[u.slot]) % L.length]; return LANDS[d?.c?.name] ?? (u.d.horse ? .55 : .4); }
export class Feel {
  constructor(app) {
    this.a = app; this.v = new THREE.Vector3(); this.buzzT = this.buzzN = 0; this.reset();
    app.buzz = p => this.buzz(p); app.refuse = () => this.refuse();
    document.getElementById('s_buzz')?.addEventListener('change', e => { if (e.target.checked) this.buzz(40); }); // so you feel what you switched on
    app.fx.setHide((x, z) => this.unseen(x, z)); // smoke, fire and dust never give away what the fog of war hides
  }
  /** A new game begins. */
  reset() {
    this.heat = this.mood = this.hold = this.t = this.idleT = this.hornP = this.hoof = this.beatN = 0; this.hornT = this.dangerT = this.armyT = this.readyT = this.healT = -1e9;
    this.idle = -1; this.night = this.fell = null; this.left = {}; this.a.lastAlert = null; this.a.sound.setIntensity(0);
  }
  /** How far a spot is from what you are looking at (from your own unit in hero view). */
  far(x, z) { const a = this.a, f = a.mode === 'pov' && a.pov.unit ? a.pov.unit : a.rts.focus; return Math.hypot(x - f.x, z - f.z); }
  /** Hidden by the fog of war right now? */
  unseen(x, z) { const f = this.a.game?.fow; return !!f && !f.see(x, z); }
  /** Is this spot on your screen? */
  inView(x, z) { const a = this.a, v = this.v.set(x, heightAt(x, z) + 1, z).project(a.camera); return v.z < 1 && Math.abs(v.x) < .95 && v.y < .9 && v.y > -.75 && this.far(x, z) < (a.mode === 'pov' ? 30 : 70); }

  /** A short vibration on phones (Settings "Vibration"): milliseconds, or [on, off, on, ...]. A stronger one may cut in on a weaker one. */
  buzz(p) {
    const a = this.a; if (!a.isTouch || a.settings.buzz === false || !navigator.vibrate) return;
    const now = performance.now(), n = Array.isArray(p) ? p.reduce((x, y) => x + y, 0) : p; if (now < this.buzzT && n <= this.buzzN) return;
    this.buzzT = now + Math.max(120, n); this.buzzN = n; try { navigator.vibrate(p); } catch { /* ignore */ }
  }
  /** That can't be done now. */
  refuse() { this.a.sfx('deny'); this.buzz([12, 40, 12]); }
  placed(b) { this.a.sfx('knock', b.x, b.z, 1); this.buzz(12); }

  /** Something happened at a place. kind: 'danger' = red mark and a horn, 'good' = gold mark and a chime (a fanfare for pri 3), 'info' = a quiet
   *  mark. pri: 0 = soldiers in a fight (a message only if you can't see them), 1 = a wall or banner, 2 = people and buildings, 3 = Town Hall or Castle.
   *  app.lastAlert = the place to jump to; for 10 seconds nothing less important takes its place. */
  alert(x, z, kind = 'danger', text = '', pri = 2, secs = undefined, horn = true, who = null) {
    const a = this.a, now = performance.now(), away = !this.inView(x, z), L = a.lastAlert, rank = (k, p) => (k === 'danger' ? 4 : 0) + p; a.hud.ping(x, z, kind, !text);
    if (kind !== 'info' && !(L && now - L.t < 10000 && rank(L.kind, L.pri) > rank(kind, pri))) a.lastAlert = { x, z, kind, pri, t: now };
    if (text && (pri > 0 || (away && now - this.armyT > 12000))) { if (!pri) this.armyT = now; a.toast(text, secs, { x, z, kind, pri }, who); }
    if (kind === 'good') a.sfx(pri > 2 ? 'fanfare' : 'chime', undefined, undefined, .8);
    if (kind !== 'danger' || !horn) return;
    const on = now - this.dangerT < 12000; this.dangerT = now; // the same trouble still going on?
    if (!away && pri < 3 && this.heat > 1) return; // no horn for a fight you are watching
    if (now - this.hornT < (pri > this.hornP ? 3000 : on ? 25000 : 12000)) return; // and not again and again, unless something more important is hit
    this.hornT = now; this.hornP = pri; a.sfx('horn'); if (away) this.buzz(40);
  }

  /** A blow or a shot lands on a soldier or a building: what it sounds like, and what flies off. */
  hit(t, src, amt = 0) {
    const a = this.a, g = a.game, fx = a.fx; if (!src) return; // (burning ground)
    if (src.kind !== 'res' && (t.team === 0 || src.team === 0 || g.puppet)) { this.heat = Math.min(40, this.heat + 1); a.lastFight = g.time; } // the music warms up (not for a hunt)
    if (this.far(t.x, t.z) > (a.mode === 'pov' ? 45 : 30 + a.rts.dist) || (t.team && this.unseen(t.x, t.z))) return;
    const d = src.d || {}, melee = d.melee || src.kind === 'res', own = d.stone || d.cannon || d.fire || d.magic || d.pulse || d.rocket, tick = !melee && d.sky && !own; // stones, cannon balls, flames and spells bring their own sounds
    if (t.kind === 'bld') { // on the wall that faces the attacker, not in the middle of the house
      const dx = (src.x ?? t.x) - t.x, dz = (src.z ?? t.z) - t.z, k = Math.min(1, (t.size || 2) * .5 / (Math.max(Math.abs(dx), Math.abs(dz)) || 1)), x = t.x + dx * k, z = t.z + dz * k, y = t.y + .7 + Math.random() * .8;
      const L = t.d.wall ? g.look(t.team) : null, stone = STONEWORK[t.type] || (L && !t.d.fence && (L.stone || L.castle));
      if (tick) { fx.sparks(x, y, z, 3); return; } if (t.d.sky) { fx.sparks(x, y, z, 5); if (!own) a.sfx(melee ? 'clang' : 'thunk', x, z, .5); return; } fx.puff(x, y, z, 3, stone ? GRIT : EARTH); if (!melee) { if (!own) a.sfx('thunk', x, z, .5); return; }
      if (stone && Math.random() < .6) fx.sparks(x, y, z, 3); a.sfx(stone ? 'stone' : 'chop', x, z, .7); return;
    }
    const y = t.y + (t.d.horse ? 1.6 : 1.1) + (t.air || 0);
    if (tick) { if ((t.d.arm || 0) >= 2 || t.d.sky) fx.sparks(t.x, y, t.z, 3); else fx.puff(t.x, y, t.z, 2, EARTH); return; } // (rifles bring their own sound)
    if (!melee) { if (!own) { a.sfx('thunk', t.x, t.z, .6); fx.puff(t.x, y, t.z, 2, EARTH); } return; }
    if (d.beast) { fx.puff(t.x, y, t.z, 3, EARTH); a.sfx('bite', t.x, t.z, .7); return; } // teeth and claws
    if ((t.d.arm || 0) >= 2 || t.d.sky) { // steel on steel; a great blow (a finisher, a charge, a giant's axe) on plate rings long after
      const great = amt > 40 || (g.time - (src.blowT ?? -9) < 1 && (src.lastMove === 'last' || src.lastMove === 'leap')); if (great || Math.random() < .6) fx.sparks(t.x, y, t.z, great ? 12 : 5); a.sfx(great ? 'crash' : 'clang', t.x, t.z, great ? .9 : .7);
    } else { fx.puff(t.x, y, t.z, 3, EARTH); a.sfx('thud', t.x, t.z, .7); }
  }
  /** Somebody falls. The body is heard when it reaches the ground. */
  death(u) {
    const a = this.a, fx = a.fx, big = (u.d.fly && !u.d.mech) || u.scale > 1.4; if (this.unseen(u.x, u.z)) return;
    if (u.d.ship) { a.sfx('collapse', u.x, u.z, .6); a.sfx('splash', u.x, u.z); fx.splash(u.x, WL, u.z, 24); }
    else if (u.d.cls === 'siege') { a.sfx('collapse', u.x, u.z, .5); fx.dust(u.x, u.y, u.z, 12, 1.4); }
    else if (u.d.mech && !u.d.arch && u.type !== 'ironclad') { // a machine of the Skyborn blows up
      const y = u.y + (u.air || u.d.hover || 0) + .5, small = u.type === 'peasant', bang = (yy, n) => { if (this.far(u.x, u.z) > 90) return; fx.sparks(u.x, yy, u.z, n); for (let i = 0; i < 3; i++) fx.smoke(u.x, yy, u.z, .3, 1.2); if (!small) fx.blast(u.x, yy, u.z); }; bang(y, small ? 10 : 18); a.sfx(small ? 'crash' : 'boom', u.x, u.z, small ? .6 : .8);
      if (u.d.fly) setTimeout(() => { bang(u.y + .3, 14); fx.dust(u.x, u.y, u.z, 20, 2); a.sfx('collapse', u.x, u.z, .8); a.shake(.3, u.x, u.z); }, FALL * 1000);
    }
    else setTimeout(() => { a.sfx(big ? 'collapse' : 'fall', u.x, u.z, big ? .7 : .9); if (this.far(u.x, u.z) < 50) fx.dust(u.x, u.y, u.z, big ? 20 : u.d.horse ? 8 : 4, big ? 2 : .6); if (big) a.shake(.4, u.x, u.z); }, u.d.fly ? 900 : lands(u) * 1000);
    if (u.d.pulse && !u.d.hover) for (const [s, n] of [[.1, 9], [.45, 6], [.8, 10], [1.76, 14]]) setTimeout(() => { if (this.far(u.x, u.z) > 60) return; fx.sparks(u.x, u.y + (s > 1 ? .5 : 1.9), u.z, n); fx.smoke(u.x, u.y + 1, u.z, .18, .8); if (s === .8) a.sfx('stomp', u.x, u.z, 1); }, s * 1000); // (his furnace gives out, he goes down on his knees, and then on his face)
    if (!u.d.hero) return; a.shake(.5, u.x, u.z);
    if (u === a.game.hero) { a.hud.ping(u.x, u.z); a.lastAlert = { x: u.x, z: u.z, kind: 'danger', pri: 2, t: performance.now() }; a.sfx('toll', undefined, undefined, .8); this.buzz([60, 50, 150]); }
  }
  /** A building comes down: a Town Hall is heard wherever you are. */
  down(b) {
    const a = this.a; if (b.type === 'hall') { this.fell = { x: b.x, z: b.z, t: a.game.time }; a.sfx('collapse'); } else a.sfx(b.d.walk ? 'thud' : 'collapse', b.x, b.z, b.d.wall ? .5 : 1);
    if (b.team === 0 && !b.d.walk) this.buzz(60);
  }
  /** One of your people is ready, wherever you are looking; five barracks at once still make only one chime. */
  trained(u) {
    if (u.team !== 0) return; this.a.fx.glints(u.x, u.y, u.z, 11, [2.6, 1.8, .45]); const now = performance.now(); if (now - this.readyT < 1500) return; this.readyT = now; this.a.sfx('chime', undefined, undefined, .5);
  }
  /** A healer at work: soft green light rises from those who get better. */
  healed(u) {
    const a = this.a, g = a.game, now = performance.now(); if (now - (u.healFx ?? -9999) < 900 || this.unseen(u.x, u.z) || this.far(u.x, u.z) > 60) return; u.healFx = now; let n = 0;
    g.unitsNear(u.x, u.z, 6, o => { if (n < 6 && o.alive && o.team === u.team && o !== u && o.hp < o.maxHp && !o.d.ship) { n++; a.fx.glints(o.x, o.y, o.z, 5, [.7, 1.9, .65]); } });
    if (now - this.healT > 1500) { this.healT = now; a.sfx('ready', u.x, u.z, .35); }
  }
  /** The game is decided: look at the hall that fell, and hear it. */
  ended(res) {
    const a = this.a, win = res === 'win', f = this.fell; if (f && a.game.time - f.t < 2 && a.mode === 'rts') a.rts.lookAt(f.x, f.z);
    a.sfx(win ? 'victory' : 'defeat'); setTimeout(() => a.sfx(win ? 'bells' : 'toll', undefined, undefined, win ? .8 : 1), win ? 3300 : 2700); this.buzz(win ? [80, 60, 200] : [250]);
  }

  /** Every frame: the mood of the music, a heartbeat when your life runs low, and four times a second the small signals. */
  update(real) {
    const a = this.a, g = a.game, S = a.sound; S.setScene(!g || a.mode === 'menu' ? 'menu' : g.over && g.over !== 'continue' ? 'end' : 'game'); if (!g || a.paused) return;
    // three moods: peace, a skirmish, a battle (more than about 7 blows a second). It rises at once and only calms down after 6 quiet seconds
    this.heat *= Math.exp(-real / 3); const k = this.heat > 20 ? 1 : this.heat > 1.5 ? .55 : 0;
    if (k > this.mood || (k < this.mood && (this.hold -= real) < 0)) { this.mood = k; S.setIntensity(k); } if (k >= this.mood) this.hold = 6;
    const me = a.mode === 'pov' ? a.pov.unit : null;
    if (me?.alive && me.hp < me.maxHp * .28 && (this.beat = (this.beat || 0) - real) <= 0) { this.beat = .75 + 1.8 * me.hp / me.maxHp; a.sfx('heart'); }
    // hooves under you: an even trot, or the three beats and a leap of a gallop, by the ground covered (on foot: app.onStep, from the feet themselves)
    if (me?.alive && me.d.horse && !me.onShip && me.speedNow > .8 && (this.hoof -= real * me.speedNow) <= 0) { this.beatN = (this.beatN + 1) % 3; this.hoof = me.speedNow > 4 ? (this.beatN ? .75 : 1.9) : .95; a.sfx('hoof', me.x, me.z, .3 + me.speedNow * .04); }
    // an Ironclad's footfalls, from the feet themselves: the left one lands as his walk begins, the right one half way through
    for (const u of g.units) if (u.d.pulse && !u.d.hover && u.alive && u.speedNow > .3) {
      const c = u.batch.was?.[u.slot], p = c?.pace === 0 && u.batch.cur[u.slot] === c.start ? (u.batch.t[u.slot] / c.dur * 2 | 0) : -1; if (p === u.footP) continue; u.footP = p; const d = this.far(u.x, u.z); if (p < 0 || d > 60 || this.unseen(u.x, u.z)) continue;
      a.sfx('stomp', u.x, u.z, u === me ? .8 : .6); a.fx.dust(u.x, u.y, u.z, 3, .8); if (d < 14) a.shake(u === me ? .07 : .05, u.x, u.z);
    }
    if ((this.t -= real) > 0) return; this.t = .25;
    if ((this.wingT = (this.wingT || 0) - .25) <= 0) { const u = g.units.find(u => u.air && !u.d.mech && u.alive && !u.fowHidden && this.far(u.x, u.z) < 35); if (u) { this.wingT = 1; a.sfx('wing', u.x, u.z, .5); } } // great wings beating
    // night falls: one soft stroke of a bell, then crickets instead of birds
    const n = !!g.cycle && isNight(g.env); if (n !== this.night) { if (n && this.night === false) a.sfx('toll', undefined, undefined, .45); this.night = n; }
    const room = me && a.pov.room?.ready ? a.pov.room : null, far = room ? .2 : 1; // indoors the wind and the birds are far away, and you hear the hearth
    S.level('amb_night', n ? .25 * far * (1 - (g.env.rain || 0)) : 0); S.level('amb_forest', (n ? .07 : .2) * far); S.level('amb_wind', .22 * far);
    // the crackle of the nearest building on fire (and of a camp fire you stand beside)
    let d = 30; for (const b of g.blds) if (b.alive && b.built && b.hp < b.maxHp * .35 && !b.d.wall && !this.unseen(b.x, b.z)) d = Math.min(d, Math.max(0, this.far(b.x, b.z) - b.size / 2)); if (me) for (const [x, , z] of a.clutter?.fires || []) d = Math.min(d, 9 + this.far(x, z) * 2.2);
    S.level('amb_fire', room ? room.fire() : 2.2 * (1 - d / 30) ** 2);
    // a villager has had nothing to do for two seconds
    let idle = 0; for (const u of g.units) if (u.alive && u.team === 0 && u.type === 'peasant' && u.task.type === 'idle' && !u.boarded && !u.possessed) idle++;
    if (idle <= this.idle || this.idle < 0) { this.idle = idle; this.idleT = 0; } else if ((this.idleT += .25) > 2) { this.idle = idle; if (a.mode === 'rts') a.sfx('knock', undefined, undefined, .5); }
    // your selected hero's special attack is ready again (hero view: povhud.js)
    const h = g.hero; if (h?.alive && a.mode === 'rts') for (const q of abilsOf(h)) { const l = g.abilityLeft(h, q); if (this.left[q] > 0 && l <= 0 && h.selected) a.sfx('ready', undefined, undefined, .7); this.left[q] = l; }
  }
}
