// Numbered groups of soldiers. Keyboard: Ctrl+number keeps the selection, the number brings it back, twice jumps to it.
// Touch: three buttons under the map. An empty one keeps the troops you have selected; a full one brings them back, tapped
// again it jumps to them, held it takes the ones you have selected now instead.
import { portrait } from './icons.js';

const box = document.getElementById('groups'), SOME = 4; // the buttons appear once you have a few soldiers
export class Groups {
  constructor(app) {
    this.a = app; this.g = {}; this.last = { n: 0, t: 0 };
    this.btn = [1, 2, 3].map(n => {
      const el = document.createElement('button'); el.className = 'btn'; el.innerHTML = `<b>${n}</b><img class="bi" alt=""><i></i>`; el.setAttribute('aria-label', `Group ${n}`);
      el.addEventListener('click', e => { e.stopPropagation(); app.sfx('click'); this.of(n).length ? this.call(n, el.classList.contains('on')) : this.keep(n); }); el.addEventListener('pointerdown', e => e.stopPropagation());
      el.hold = () => { if (!this.picked().length) return false; this.keep(n); return true; }; // (tips.js: with nothing selected, holding explains the button)
      box.appendChild(el); return el;
    });
  }
  clear() { this.g = {}; }
  picked() { return this.a.sel.filter(u => u.kind === 'unit' && u.team === 0 && u.alive); }
  of(n) { return this.g[n] = (this.g[n] || []).filter(u => u.alive); }
  keep(n) {
    const l = this.picked(); if (!l.length) { this.a.toast(`Select some soldiers first, then ${this.a.isTouch ? `tap ${n}` : `press Ctrl+${n}`} to keep them as group ${n}.`, 3); return; }
    this.g[n] = l; this.a.toast(`Group ${n}: ${l.length} ${l.length > 1 ? 'troops' : l[0].d.name}. ${this.a.isTouch ? 'Tap' : 'Press'} ${n} to call them.`, 2.2); this.update();
  }
  call(n, jump) {
    const l = this.of(n), now = performance.now(), L = this.last; if (!l.length) return; this.a.select(l);
    if (jump || (L.n === n && now - L.t < 400)) this.a.rts.lookAt(l.reduce((s, u) => s + u.x, 0) / l.length, l.reduce((s, u) => s + u.z, 0) / l.length); L.n = n; L.t = now; this.update();
  }
  /** Twice a second: heads counted, the picture of the most common kind, and whether the group is the one selected. */
  update() {
    const g = this.a.game, sel = this.a.sel; if (!g) return; let some = false, n = 0; for (const u of g.units) if (u.alive && u.team === 0 && u.type !== 'peasant' && ++n >= SOME) break;
    for (let i = 0; i < 3; i++) {
      const l = this.of(i + 1), el = this.btn[i], has = l.length > 0; some = some || has; el.classList.toggle('empty', !has); el.classList.toggle('on', has && sel.length === l.length && l.every(u => u.selected)); el.classList.toggle('hide', !has && !this.a.isTouch);
      const c = has ? String(l.length) : ''; if (el.lastChild.textContent !== c) el.lastChild.textContent = c;
      if (!has) continue; const m = {}; let top = l[0].type; for (const u of l) if ((m[u.type] = (m[u.type] || 0) + 1) > (m[top] || 0)) top = u.type; if (el.dataset.k !== top) { el.dataset.k = top; const url = portrait('u:' + top, 0, g.civKeys?.[0] || 'franks', g.look ? g.look(0) : { age: 1 }); if (url) el.children[1].src = url; }
    }
    box.classList.toggle('hide', !some && !(this.a.isTouch && n >= SOME));
  }
}
