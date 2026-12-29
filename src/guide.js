// Shows the player where to go. A gold arrow stands over the place a lesson (tutorial.js) or a mission (campaign.js) is about. When that place is
// out of sight the arrow waits at the edge of the screen and says how far it is; from above, a tap on it takes you there. A gold flag marks the
// same place on the small map. It works the same in both views.
import * as THREE from 'three';
import { heightAt, WL } from './world.js';
import { angDiff } from './util.js';
import { Goals } from './goals.js';
import { Nudge } from './nudge.js';

const $ = id => document.getElementById(id), _v = new THREE.Vector3();
const ARROW = '<svg viewBox="0 0 40 44" width="40" height="44" aria-hidden="true"><path d="M20 42 3 22h9.5V3h15v19H37z" fill="#ffd75a" stroke="#2b1a06" stroke-width="3" stroke-linejoin="round"/><path d="M17.5 32.5 9.5 25h6V6" fill="none" stroke="#fff6d2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Where the arrow's point belongs: just over somebody's head, a roof, a tree top (metres above the ground). */
const tall = t => t.kind === 'bld' ? (t.type === 'tower' || t.type === 'outpost' ? 6.5 : t.size * .75 + .6) : t.kind === 'unit' ? (t.d.ship ? 4 : t.d.horse ? 3.1 : 2.35) * (t.big || t.scale || 1) : t.kind === 'res' ? (t.animal ? 2 : t.rt === 'w' ? 4.6 : 1.5) : .3;

const RTS = ['top', 'battlebar', 'tutor', 'goals', 'toasts', 'miniw', 'groups', 'quick', 'selp', 'card', 'bAnother'], POV = ['povbar', 'tutor', 'povgoal', 'toasts'];

export class Guide {
  constructor(app) {
    this.a = app; this.t = 0; this.to = this.flag = null; this.soft = this.on = false; this.goals = new Goals(app); this.nudge = new Nudge(app); this.was = ''; this.box = { l: 0, t: 0, r: 0, b: 0 }; this.R = [];
    const el = this.el = document.createElement('button'); el.id = 'ptr'; el.className = 'hide'; el.tabIndex = -1; el.setAttribute('aria-label', 'Look there'); el.innerHTML = `<span><i>${ARROW}</i></span><b></b>`; document.body.appendChild(el);
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => { e.stopPropagation(); const t = this.to; if (!t || app.mode !== 'rts') return; app.rts.lookAt(t.x, t.z); app.sfx?.('click'); });
  }
  /** Every frame, in both views (hud.js). */
  update(dt) {
    this.goals.update(dt); this.nudge.update(dt); if ((this.t -= dt) <= 0) { this.t = .2; this.look(); }
    this.point();
  }
  /** Five times a second: what is it about now, and which parts of the screen are taken by boxes and buttons? */
  look() {
    const a = this.a, g = a.game, B = this.box, pov = a.mode === 'pov', off = !g || g.over, tut = a.tut && !a.tut.done, to = off ? null : (tut ? a.tut.mark() : this.goals.mark() || this.nudge.to) || null;
    this.flag = to || (off || tut ? null : this.goals.later()); this.to = a.pending ? null : to; this.soft = !tut; this.R.length = 0; if (!this.to) return;
    B.l = 12; B.r = innerWidth - 12; B.t = 12; B.b = innerHeight - 12;
    for (const id of pov ? POV : RTS) {
      const e = $(id), r = e && !e.classList.contains('hide') ? e.getBoundingClientRect() : null; if (!r?.width || !r.height) continue; this.R.push(r);
      if (id === 'top' || id === 'battlebar' || id === 'tutor' || id === 'povbar' || id === 'povgoal' || (pov && id === 'toasts')) B.t = Math.max(B.t, r.bottom + 6); else if (id === 'selp' || id === 'card') B.b = Math.min(B.b, r.top - 6); // (arrows at the edge stay between the bars at the top and the panels at the bottom)
    }
  }
  /** Is this point of the screen outside, or covered by a box or a button? */
  shut(x, y) { if (x < 16 || y < 4 || x > innerWidth - 16 || y > innerHeight - 4) return true; for (const r of this.R) if (x > r.left - 14 && x < r.right + 14 && y > r.top - 3 && y < r.bottom + 3) return true; return false; }
  hide() { if (!this.on) return; this.on = false; this.el.classList.add('hide'); }
  point() {
    const a = this.a, t = this.to, pov = a.mode === 'pov'; if (!t || t.alive === false || (!pov && a.mode !== 'rts')) { this.hide(); return; }
    const B = this.box, W = innerWidth, H = innerHeight, bld = t.kind === 'bld', gy = Math.max(t.kind === 'unit' ? t.y : heightAt(t.x, t.z), WL), me = pov ? a.pov.unit : a.rts.focus; if (!me) { this.hide(); return; }
    const dx = t.x - me.x, dz = t.z - me.z, far = Math.max(0, Math.hypot(dx, dz) - (bld ? t.size / 2 : 0));
    _v.set(t.x, gy + tall(t), t.z).project(a.camera); let x = (_v.x + 1) / 2 * W, y = (1 - _v.y) / 2 * H - (bld && !t.built ? 20 : 0), turn = 0, kind = 'edge'; // (a building site has a line of text on top)
    if (pov && this.soft && far < 6) { this.hide(); return; } // (you stand before it: its name and life bar take over)
    if (pov) { // before your eyes: over it. Otherwise at the side to turn to
      if (_v.z < 1 && x > 30 && x < W - 30) { kind = ''; y = Math.min(Math.max(y, B.t + 68), H * .8); }
      else { const left = angDiff(a.pov.yaw, Math.atan2(dx, dz)) > 0; x = left ? 42 : W - 42; y = Math.max(B.t + 40, H * .42); turn = left ? 90 : -90; }
    } else {
      const q = a.rts.yaw, c = Math.cos(q), s = Math.sin(q), front = _v.z < 1; let x2 = x, y2 = y;
      if (bld) { _v.set(t.x, gy, t.z).project(a.camera); x2 = (_v.x + 1) / 2 * W; y2 = (1 - _v.y) / 2 * H; }
      for (let i = 0; front && kind && i < (bld ? 5 : 1); i++) { const X = x + (x2 - x) * i / 4, Y = y + (y2 - y) * i / 4; if (!this.shut(X, Y - 2) && !this.shut(X, Y - 44)) { kind = ''; x = X; y = Y; } } // over it, or (a box in the way) somewhat lower on the building
      if (!kind) { /* found */ }
      else if (_v.set(t.x + s * (bld ? t.size * .6 : .3), gy, t.z + c * (bld ? t.size * .6 : .3)).project(a.camera), x2 = (_v.x + 1) / 2 * W, y2 = (1 - _v.y) / 2 * H, _v.z < 1 && !this.shut(x2, y2 + 3) && !this.shut(x2, y2 + 48)) { kind = 'under'; x = x2; y = y2 + 4; turn = 180; } // no room above: from below
      else if (far < 3) { this.hide(); return; }
      else { // out of sight: at the edge of the free part of the screen, on the side to move to
        const sx = dx * c - dz * s, sy = (dx * s + dz * c) * .8, cx = (B.l + B.r) / 2, cy = (B.t + B.b) / 2, k = Math.min(((B.r - B.l) / 2 - 26) / (Math.abs(sx) || .01), ((B.b - B.t) / 2 - 34) / (Math.abs(sy) || .01));
        x = cx + sx * k; y = cy + sy * k - 8; turn = Math.atan2(sy, sx) * 57.3 - 90;
        for (let i = 0; i < 4; i++) { const r = this.R.find(r => x > r.left - 26 && x < r.right + 26 && y > r.top - 42 && y < r.bottom + 26); if (!r) break; if (i < 2 && r.width < W / 2) x = r.left + r.right < W ? r.right + 28 : r.left - 28; else { x = Math.min(W - 40, Math.max(40, x)); y = r.top + r.bottom < H ? r.bottom + 30 : r.top - 46; } } // (beside a box; no room there: below or above it)
      }
    }
    if (!this.on) { this.on = true; this.el.classList.remove('hide'); }
    const words = kind === 'edge' || (pov && far > 3) ? Math.round(far) + ' m' : '', key = kind + words; if (key !== this.was) { this.was = key; this.el.className = kind; this.el.lastChild.textContent = words; }
    this.el.style.transform = `translate3d(${(x - 22).toFixed(1)}px,${(kind === 'edge' ? y - 22 : kind ? y : y - 46).toFixed(1)}px,0)`; this.el.firstChild.style.transform = `rotate(${turn.toFixed(0)}deg)`;
  }
  /** The same place on the small map (2 dots to a metre): a gold flag. */
  dot(c, K) {
    const t = this.flag; if (!t) return; const x = t.x * K, z = t.z * K, s = (z < 46 ? 1 : -1); c.lineJoin = 'round';
    for (const [w, col] of [[9, 'rgba(20,10,2,.9)'], [4, '#ffe28a']]) { c.strokeStyle = col; c.fillStyle = '#ffd040'; c.lineWidth = w; c.beginPath(); c.moveTo(x, z); c.lineTo(x, z + 42 * s); c.lineTo(x + (x > 470 ? -30 : 30), z + 31 * s); c.lineTo(x, z + 20 * s); c.stroke(); if (w === 4) c.fill(); }
    c.fillStyle = '#ffe28a'; c.beginPath(); c.arc(x, z, 6, 0, 6.3); c.fill();
  }
}
