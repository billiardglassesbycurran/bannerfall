// Shows the player where to go. A gold arrow stands over the place a lesson (tutorial.js) or a mission (campaign.js) is about. When that place is
// out of sight the arrow waits at the edge of the screen and says how far it is; from above, a tap on it takes you there. A gold flag marks the
// same place on the small map. It works the same in both views.
import * as THREE from 'three';
import { heightAt, WL } from './world.js';
import { angDiff } from './util.js';

const $ = id => document.getElementById(id), _v = new THREE.Vector3();
const ARROW = '<svg viewBox="0 0 40 44" width="40" height="44" aria-hidden="true"><path d="M20 42 3 22h9.5V3h15v19H37z" fill="#ffd75a" stroke="#2b1a06" stroke-width="3" stroke-linejoin="round"/><path d="M17.5 32.5 9.5 25h6V6" fill="none" stroke="#fff6d2" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Where the arrow's point belongs: just over somebody's head, a roof, a tree top (metres above the ground). */
const tall = t => t.kind === 'bld' ? (t.type === 'tower' || t.type === 'outpost' ? 6.5 : t.size * .75 + .6) : t.kind === 'unit' ? (t.d.ship ? 4 : t.d.horse ? 3.1 : 2.35) * (t.scale || 1) : t.kind === 'res' ? (t.animal ? 2 : t.rt === 'w' ? 4.6 : 1.5) : .3;

export class Guide {
  constructor(app) {
    this.a = app; this.t = 0; this.to = null; this.on = false; this.was = ''; this.box = { l: 0, t: 0, r: 0, b: 0 };
    const el = this.el = document.createElement('button'); el.id = 'ptr'; el.className = 'hide'; el.tabIndex = -1; el.setAttribute('aria-label', 'Look there'); el.innerHTML = `<span><i>${ARROW}</i></span><b></b>`; document.body.appendChild(el);
    el.addEventListener('pointerdown', e => e.stopPropagation());
    el.addEventListener('click', e => { e.stopPropagation(); const t = this.to; if (!t || app.mode !== 'rts') return; app.rts.lookAt(t.x, t.z); app.sfx?.('click'); });
  }
  /** Every frame, in both views (hud.js). */
  update(dt) {
    if ((this.t -= dt) <= 0) { this.t = .2; this.look(); }
    this.point();
  }
  /** Five times a second: what is it about now, and which part of the screen is free of buttons and boxes? */
  look() {
    const a = this.a, g = a.game; this.to = !g || g.over || a.pending ? null : (a.tut && !a.tut.done ? a.tut.mark() : null) || null; if (!this.to) return;
    const rect = id => { const e = $(id), r = e && !e.classList.contains('hide') ? e.getBoundingClientRect() : null; return r?.width ? r : null; }, W = innerWidth, H = innerHeight, B = this.box; let r;
    B.l = 12; B.r = W - 12; B.t = 12; B.b = H - 12;
    for (const id of a.mode === 'pov' ? ['povbar', 'tutor'] : ['top', 'battlebar', 'tutor']) if ((r = rect(id))) B.t = Math.max(B.t, r.bottom + 6);
    if ((r = rect('miniw'))) { B.l = r.right + 8; if (r.top > H / 2) B.b = H - 20; }
    if (a.mode === 'pov') return;
    if ((r = rect('quick'))) B.r = Math.min(B.r, r.left - 8);
    for (const id of ['selp', 'card']) if ((r = rect(id))) B.b = Math.min(B.b, r.top - 6);
  }
  hide() { if (!this.on) return; this.on = false; this.el.classList.add('hide'); }
  point() {
    const a = this.a, t = this.to, pov = a.mode === 'pov'; if (!t || t.alive === false || (!pov && a.mode !== 'rts')) { this.hide(); return; }
    const B = this.box, W = innerWidth, H = innerHeight, gy = Math.max(t.kind === 'unit' ? t.y : heightAt(t.x, t.z), WL), me = pov ? a.pov.unit : a.rts.focus; if (!me) { this.hide(); return; }
    const dx = t.x - me.x, dz = t.z - me.z, far = Math.max(0, Math.hypot(dx, dz) - (t.kind === 'bld' ? t.size / 2 : 0));
    _v.set(t.x, gy + tall(t), t.z).project(a.camera); let x = (_v.x + 1) / 2 * W, y = (1 - _v.y) / 2 * H, turn = 0, kind = '';
    if (_v.z < 1 && x > B.l && x < B.r && y > B.t && y < B.b) { // in sight: over it (or under it, when there is no room above)
      if (y < B.t + 50) { _v.set(t.x, gy, t.z).project(a.camera); const y2 = (1 - _v.y) / 2 * H; if (y2 < B.b - 50) { y = y2 + 4; turn = 180; kind = 'under'; } }
    } else { // out of sight: at the edge, on the side to turn or move to
      kind = 'edge';
      if (pov) { const left = angDiff(a.pov.yaw, Math.atan2(dx, dz)) > 0; x = left ? B.l + 30 : B.r - 30; y = Math.max(B.t + 40, H * .4); turn = left ? 90 : -90; }
      else {
        const q = a.rts.yaw, sx = dx * Math.cos(q) - dz * Math.sin(q), sy = (dx * Math.sin(q) + dz * Math.cos(q)) * .8, cx = (B.l + B.r) / 2, cy = (B.t + B.b) / 2, k = Math.min(((B.r - B.l) / 2 - 26) / (Math.abs(sx) || .01), ((B.b - B.t) / 2 - 30) / (Math.abs(sy) || .01));
        x = cx + sx * k; y = cy + sy * k - 8; turn = Math.atan2(sy, sx) * 57.3 - 90;
      }
    }
    if (!this.on) { this.on = true; this.el.classList.remove('hide'); }
    const words = kind === 'edge' || (pov && far > 3) ? Math.round(far) + ' m' : '', key = kind + words; if (key !== this.was) { this.was = key; this.el.className = kind; this.el.lastChild.textContent = words; }
    this.el.style.transform = `translate3d(${(x - 22).toFixed(1)}px,${(kind === 'edge' ? y - 22 : kind ? y : y - 46).toFixed(1)}px,0)`; this.el.firstChild.style.transform = `rotate(${turn.toFixed(0)}deg)`;
  }
  /** The same place on the small map (2 dots to a metre): a gold flag. */
  dot(c, K) {
    const t = this.to; if (!t) return; const x = t.x * K, z = t.z * K, s = (z < 46 ? 1 : -1); c.lineJoin = 'round';
    for (const [w, col] of [[9, 'rgba(20,10,2,.9)'], [4, '#ffe28a']]) { c.strokeStyle = col; c.fillStyle = '#ffd040'; c.lineWidth = w; c.beginPath(); c.moveTo(x, z); c.lineTo(x, z + 42 * s); c.lineTo(x + (x > 470 ? -30 : 30), z + 31 * s); c.lineTo(x, z + 20 * s); c.stroke(); if (w === 4) c.fill(); }
    c.fillStyle = '#ffe28a'; c.beginPath(); c.arc(x, z, 6, 0, 6.3); c.fill();
  }
}
