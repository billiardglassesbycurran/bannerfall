// The story of the campaign as it is told in the game: a mission opens with a short scene (the camera looks at the places it is about while somebody
// speaks), people say a word at the great moments, and a win ends with a last look before the results. The words and places are in lines.js.
// The game goes on during a scene. A tap goes on to the next picture, Skip ends it, and a scene seen once on this device is not shown again.
import { LINES, WHO, SCENES } from './lines.js';
import { heightAt } from './world.js';
import { picture } from './icons.js';

const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const SEEN = 'bf.scenes', CUT = .26, ease = k => k * k * (3 - 2 * k);
const seen = () => { try { const l = JSON.parse(localStorage.getItem(SEEN)); return Array.isArray(l) ? l : []; } catch { return []; } };

export class Story {
  constructor(app) {
    this.a = app; this.on = false; this.list = null; this.i = 0; this.t = 0; this.done = null; this.said = new Set();
    this.img = el('img'); this.img.alt = ''; this.who = el('b'); this.text = el('p'); this.text.setAttribute('aria-live', 'polite'); this.cap = el('div', 'scap', this.img, el('div', '', this.who, this.text));
    this.bSkip = el('button', 'btn', 'Skip'); this.bSkip.type = 'button'; this.black = el('i', 'sblack'); this.box = el('div', 'hide', el('i', 'sbar'), this.cap, this.bSkip, this.black); this.box.id = 'story'; document.body.appendChild(this.box);
    this.bSkip.addEventListener('click', e => { e.stopPropagation(); app.sfx?.('click'); this.stop(); });
    this.box.addEventListener('pointerdown', e => e.stopPropagation()); this.box.addEventListener('click', () => this.next());
  }
  /** Whose picture and name go with a line. */
  face(who) { const g = this.a.game, [name, kind, team] = WHO[who]; return { name, team, put: img => picture(img, 'u:' + kind, team, g.civKeys[team], g.look(team)) }; }

  /** The scene a mission opens with, once its story card is closed. */
  open() {
    const a = this.a, g = a.game, id = a.campaign?.id, S = SCENES[id]; if (!S || a.mode !== 'rts' || g.over || seen().includes(id)) return;
    let L = []; try { L = S.open(g).filter(s => s[0]); } catch { return; } if (!L.length) return;
    this.play(L, () => { try { localStorage.setItem(SEEN, JSON.stringify([...new Set([...seen(), id])])); } catch { /* ignore */ } });
  }
  /** list = [[where, line], ...] with where = { x, z, dist, turn }. */
  play(list, done) {
    const a = this.a, r = a.rts, g = a.game; this.was = { x: r.focus.x, z: r.focus.z, dist: r.distT, pitch: r.pitch, yaw: r.yaw }; r.vel.x = r.vel.y = 0; r.yawGoal = null; r.cancel?.(); a.keys = {};
    this.g = g; this.list = list; this.i = 0; this.done = done; this.on = true; document.body.classList.add('cine'); this.box.classList.remove('hide', 'last'); this.bSkip.classList.remove('hide');
    if (g.fow) { g.fow.show = list.map(([p]) => ({ x: p.x, z: p.z, r: p.dist * .62 + (p.who ? 5 : 0) })); g.fow.refresh(true); }
    for (const [, id] of list) { a.sound.line(id, true); this.face(LINES[id][0]).put(new Image()); } this.shot(); // (the voices and the faces of all of them are fetched at once)
  }
  /** From which side a place is best seen: as wished, or a little round, wherever fewer buildings stand in the way. */
  side(p) {
    const g = this.a.game, base = this.a.rts.home, far = p.dist * .72; let best = 0, least = 1e9;
    for (const s of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
      const yaw = base + (p.side || 0) + s, dx = Math.sin(yaw), dz = Math.cos(yaw); let n = Math.abs(s) * .25;
      for (const b of g.blds) { if (!b.alive) continue; const x = b.x - p.x, z = b.z - p.z, a = x * dx + z * dz, w = Math.abs(x * dz - z * dx), r = b.size / 2 + 1.5; if (Math.hypot(x, z) > b.size * .5 && a > 0 && a < far && w < r) n += (1 + b.size * .2) * (1 - w / r * .6); }
      if (n < least) { least = n; best = s; }
    }
    return { ...p, side: (p.side || 0) + best };
  }
  shot() { const [p, id] = this.list[this.i]; this.p = this.side(p); this.t = 0; this.out = false; this.black.classList.remove('on'); this.caption(id); this.place(0); }
  caption(id) {
    const [who, text] = LINES[id], f = this.face(who); this.who.textContent = f.name; this.text.textContent = text; this.cap.classList.toggle('foe', f.team === 1); this.cap.classList.remove('plain'); f.put(this.img); this.cap.classList.remove('in'); void this.cap.offsetWidth; this.cap.classList.add('in');
    this.len = Math.max(3.4, 1.7 + text.length * .062); this.a.sound.line(id).then(s => { if (s && this.on) this.len = Math.max(this.len, s + 1.1); });
  }
  /** The camera at moment k (0..1) of this picture: a slow push in and a little turn. */
  place(k) {
    const r = this.a.rts, p = this.p; if (p.who?.alive) { p.x += (p.who.x - p.x) * .06; p.z += (p.who.z - p.z) * .06; } // (somebody who walks on is followed)
    const q = ease(k), still = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
    r.focus.set(p.x, Math.max(heightAt(p.x, p.z), 0) + Math.min(1.7, p.dist * .08), p.z); // (a little up: the words stand below)
    r.dist = r.distT = p.dist * (1.1 - .2 * q * still); r.pitch = .74; r.yaw = r.home + (p.side || 0) + p.turn * (q * 2 - 1) * still; r.update(0);
  }
  next() { if (!this.on || this.out || this.ending) return; if (this.t < .35) return; this.out = true; this.black.classList.add('on'); this.t = this.len - CUT; }
  update(real) {
    if (this.a.game !== this.g) return this.close(); this.t += real; if (!this.free) this.place(Math.min(1, this.t / this.len)); if (this.ending) return;
    if (!this.out && this.t > this.len - CUT) this.next(); if (this.t < this.len) return;
    if (++this.i < this.list.length) this.shot(); else this.stop();
  }
  /** Back to where the player was looking. */
  stop() {
    if (this.ending) this.t = this.len; if (!this.on || this.ending) return; const r = this.a.rts, w = this.was; r.lookAt(w.x, w.z); r.dist = w.dist * 1.25; r.distT = w.dist; r.pitch = w.pitch; r.yaw = w.yaw; const d = this.done; this.close(); d?.();
  }
  close() { this.on = this.ending = this.free = false; this.list = this.done = null; this.a.sound.hush?.(); document.body.classList.remove('cine'); this.box.classList.add('hide'); this.black.classList.remove('on'); if (this.g?.fow) this.g.fow.show = []; }

  /** Somebody says a line while you play: a message with his picture. at = the place it is about, kind as in feel.alert. Each line once in a game. */
  say(id, at, kind = 'info') {
    const a = this.a, g = a.game, L = LINES[id]; if (!L || g.over || this.on) return; if (this.gSaid !== g) { this.gSaid = g; this.said.clear(); } if (this.said.has(id)) return; this.said.add(id);
    const f = this.face(L[0]), secs = Math.max(5, 2 + L[1].length * .07); if (at) a.feel.alert(at.x, at.z, kind, L[1], 2, secs, false, f); else a.toast(L[1], secs, null, f); a.sound.line(id);
  }
  /** Words nobody says: how a match ended. */
  words(title, text, lost) { this.who.textContent = title; this.text.textContent = text; this.cap.classList.toggle('foe', lost); this.cap.classList.add('plain'); this.len = 3.6; }
  /** It is decided: a last look at the place, the last words (a mission has its own, else `end` = [title, text, lost]), then ready() (the page with the results).
   *  In hero view the view stays his. */
  finish(at, ready, end) {
    const a = this.a, g = a.game, id = a.campaign?.id, S = end[2] ? null : SCENES[id]; if (this.on) this.close();
    let p = null; try { p = S?.end?.[1]?.(g); } catch { /* the place is gone */ } p = p || (at && { x: at.x, z: at.z, dist: at.size ? 16 + at.size : 20, turn: .22 }); this.g = g; this.free = a.mode !== 'rts' || !p; a.slow(1.1, .3);
    setTimeout(() => {
      if (a.game !== g) return; this.on = this.ending = true; document.body.classList.add('cine'); this.box.classList.remove('hide'); this.bSkip.classList.add('hide');
      if (!this.free) { a.select([]); this.black.classList.add('on'); this.p = this.side(p); if (g.fow) { g.fow.show = [{ x: p.x, z: p.z, r: 18 }]; g.fow.refresh(true); } } this.t = 0; if (S?.end) this.caption(S.end[0]); else this.words(...end); if (!this.free) this.place(0); requestAnimationFrame(() => this.black.classList.remove('on'));
      let over = false; const go = () => { if (over) return; over = true; this.box.removeEventListener('click', go); this.close(); if (a.game === g) ready(); }; setTimeout(() => this.box.addEventListener('click', go), 700); const wait = () => (this.t < this.len && a.game === g ? setTimeout(wait, 120) : go()); wait();
    }, 900);
  }
}
