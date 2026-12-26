// The great moments of a match in big letters across the picture: who fights whom when it begins, a new age, the next wave of raiders, a Castle that
// stands. Nothing has to be tapped away and nothing underneath is blocked. The same file lets the camera glide down to your town at the start:
// the first touch, key or turn of the wheel ends that at once. (Scenes and the last look at the end of a match: story.js.)
import { picture } from './icons.js';

const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; }, ease = k => 1 - (1 - k) ** 3;
const GLIDE = 3.6; // seconds from high above down to the town

export class Moments {
  constructor(app) {
    this.a = app; this.list = []; this.now = null; this.t = 0; this.fly = null;
    this.img = el('img'); this.img.alt = ''; this.head = el('b'); this.sub = el('span'); this.box = el('div', 'hide'); this.box.id = 'moment'; this.box.setAttribute('role', 'status'); this.box.append(this.img, this.head, this.sub); document.body.appendChild(this.box);
    const stop = () => this.land(); for (const e of ['pointerdown', 'wheel', 'keydown']) addEventListener(e, stop, { capture: true, passive: true });
  }
  /** title: a text, or pieces [text, colour]. o: sub = the line below, kind = 'good' | 'bad', pic = picture of a unit or building ('u:hero', 'b:hall'), team, secs. */
  show(title, o = {}) { const g = this.a.game; if (this.list.length > 1) this.list.shift(); this.list.push({ title, g, secs: 3, ...o }); }
  clear() { this.list.length = 0; this.now = null; this.box.className = 'hide'; this.fly = null; }
  /** A match begins: its title, and (unless the player prefers a still picture) the camera comes down to him. */
  begin(title, o, glide = true) { this.clear(); this.show(title, { secs: 3.8, ...o }); if (glide && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.fly = { t: 0 }; }
  /** The camera goes where it would have been in the end. */
  land() { const f = this.fly, r = this.a.rts; this.fly = null; if (f?.to && this.a.mode === 'rts') { r.dist = r.distT = f.to.dist; r.pitch = f.to.pitch; r.yaw = f.to.yaw; } }
  /** Every frame, before the camera is set. */
  update(real) {
    const a = this.a, m = this.now, r = a.rts, f = this.fly; if (a.paused || a.hold || a.turned || a.story.on) return; // (behind a page or a scene it waits)
    if (f) {
      if (a.mode !== 'rts') this.fly = null;
      else {
        if (!f.to) f.to = { dist: r.distT, pitch: r.pitch, yaw: r.yaw }; else if (r.distT !== f.dist || r.yawGoal != null) { r.pitch = f.to.pitch; if (r.yawGoal == null) r.yaw = f.to.yaw; this.fly = null; } // (somebody else has moved the camera)
        else if (r.yaw !== f.yaw) f.to.yaw = r.yaw; // (a guest online looks from the other side: net.js)
        if (this.fly) { f.t += real; const k = 1 - ease(Math.min(1, f.t / GLIDE)); r.dist = r.distT = f.dist = f.to.dist * (1 + .75 * k); r.yaw = f.yaw = f.to.yaw - .7 * k; r.pitch = f.to.pitch - .16 * k; if (f.t >= GLIDE) this.land(); }
      }
    }
    if (m) { this.t += real; const secs = Math.min(m.secs, this.list.length ? 1.6 : a.mode === 'pov' ? 2.8 : 9); if (this.t > secs) this.box.classList.add('off'); if (this.t > secs + .45) { this.now = null; this.box.className = 'hide'; } return; }
    const n = this.list.shift(); if (!n || n.g !== a.game) return; const g = a.game; this.now = n; this.t = 0;
    this.head.replaceChildren(...(Array.isArray(n.title) ? n.title : [[n.title]]).map(([text, colour]) => { const s = el('i'); s.textContent = text; if (colour) s.style.color = colour; return s; }));
    this.sub.textContent = n.sub || ''; this.img.classList.toggle('hide', !n.pic); if (n.pic) picture(this.img, n.pic, n.team || 0, g.civKeys[n.team || 0], g.look(n.team || 0));
    this.box.className = n.kind || ''; void this.box.offsetWidth; this.box.classList.add('in'); if (n.sfx) a.sfx(n.sfx);
  }
}
