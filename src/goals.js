// What a mission asks for (campaign.js): a short story card at the start, the list of goals at the top right, and in hero view one line under the
// buttons. A goal can show a count or a clock. When one is done there is a tick, a flash and a chime, then the next one is marked. mark() says
// where the present goal has to be done: guide.js puts the gold arrow and the flag there.
const $ = id => document.getElementById(id), TICK = 2600; // how long (ms) a finished goal stays to be seen where there is room for one only
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const clock = s => `${s / 60 | 0}:${String(Math.ceil(s) % 60).padStart(2, '0')}`;

export class Goals {
  constructor(app) {
    this.a = app; this.g = null; this.list = []; this.all = false; this.t = 0; this.spot = null; this.lit = null;
    this.box = $('goals'); this.line = el('div', 'hide', el('i'), el('span'), el('em'), el('u', 'hide', el('s'))); this.line.id = 'povgoal'; this.line.setAttribute('aria-live', 'polite'); document.body.appendChild(this.line);
    this.box.addEventListener('click', e => { e.stopPropagation(); this.all = !this.all; this.show(); }); // (a phone has room for one goal: a tap shows them all)
  }
  /** Twice a second, in both views (guide.js). */
  update(dt) {
    if ((this.t -= dt) > 0) return; this.t = .5; const a = this.a, g = a.game, m = g?.mission;
    if (this.g !== g) this.begin(g); if (!m) return;
    const now = performance.now(); let news = false;
    for (const o of this.list) {
      const x = o.x, ok = !x.keep && !!x.done(g); if (ok && !o.ok) { o.t = now; news = true; } o.ok = ok; o.row.classList.toggle('new', ok && now - o.t < TICK);
      const n = ok ? null : x.n?.(g), s = ok ? '' : n ? `${Math.min(n[0], n[1])}/${n[1]}` : x.timer ? clock(x.timer(g)) : ''; if (o.s !== s) { o.s = s; o.num.textContent = s; }
      const b = ok ? null : x.boss?.(g), k = b?.alive && !b.boarded && (!b.fowHidden || a.mode === 'pov') && (b.hp < b.maxHp || a.mode === 'pov' && a.pov.unit && Math.hypot(b.x - a.pov.unit.x, b.z - a.pov.unit.z) < 30) ? Math.max(0, b.hp / b.maxHp) : -1; if (o.k !== k) { o.k = k; o.hp.classList.toggle('hide', k < 0); o.hp.firstChild.style.width = `${Math.max(0, k * 100).toFixed(1)}%`; } // (how much of the enemy's leader is left)
    }
    if (news && !g.over) { a.sfx('chime'); a.buzz?.(30); }
    this.show(); this.glow();
  }
  /** A new game (or none). What is done already, in a saved game, passes without a chime. */
  begin(g) {
    const m = g?.mission; this.g = g; this.spot = null; this.all = false; this.box.classList.toggle('hide', !m); this.line.classList.toggle('hide', !m); this.box.replaceChildren(); this.list = []; if (!m) { this.glow(); return; }
    this.list = m.goals.map(x => { const num = el('em'), hp = el('u', 'hide', el('s')), row = el('div', '', el('i'), el('span', '', x.t), num, hp); return { x, row, num, hp, s: '', ok: !x.keep && !!x.done(g), t: -1e9 }; });
    this.more = el('small'); this.box.append(el('b', '', m.name), ...this.list.map(o => o.row), this.more);
    if (g.time < 1 && !this.a.paused) this.brief(m);
  }
  /** The story, before the clock starts. */
  brief(m) { const a = this.a; a.hold = true; a.ask(m.name, m.brief, [['Begin', null, 'go']], () => { a.hold = false; a.story.open(); }); }
  /** The goal to work on now: the first one that is not done yet (a finished one stays for a moment, to show its tick). */
  now(tick) { const T = performance.now(); return (tick && this.list.find(o => o.ok && T - o.t < TICK)) || this.list.find(o => !o.ok && !o.x.keep) || null; }
  show() {
    const L = this.list, cur = this.now(true), todo = L.filter(o => !o.x.keep), few = innerHeight < 480 && !this.all && L.length > 1, next = this.now();
    for (const o of L) { o.row.classList.toggle('ok', o.ok); o.row.classList.toggle('keep', !!o.x.keep); o.row.classList.toggle('now', o === next); o.row.classList.toggle('hide', few && o !== (cur || L[L.length - 1])); }
    this.box.classList.toggle('all', this.all); const s = few ? `${todo.filter(o => o.ok).length} of ${todo.length} done · tap for all` : ''; if (this.more.textContent !== s) this.more.textContent = s; this.more.classList.toggle('hide', !few);
    const e = this.line; e.classList.toggle('hide', !cur); if (!cur) return; e.className = cur.ok ? 'ok' : ''; if (e.children[1].textContent !== cur.x.t) e.children[1].textContent = cur.x.t; if (e.children[2].textContent !== cur.s) e.children[2].textContent = cur.s; const k = cur.k ?? -1; e.lastChild.classList.toggle('hide', !(k >= 0)); if (k >= 0) e.lastChild.firstChild.style.width = `${(k * 100).toFixed(1)}%`;
  }
  /** Light the button this goal is about (as the tutorial does). */
  glow() { const id = this.g?.over || !this.g?.mission ? null : this.now()?.x.glow?.(this.g, this.a), e = id ? $(id) : null; if (e === this.lit) return; this.lit?.classList.remove('glow'); this.lit = e; e?.classList.add('glow'); }

  /** Where the present goal has to be done. */
  mark() { return this.place(this.now()); }
  /** The same for the flag on the map: if nothing has to be done anywhere yet, where it will be later on. */
  later() { return this.place(this.list.find(o => !o.ok && o.x.at)); }
  /** at(g) gives a place, somebody, a building, or a list of these: then it is the nearest one that is left, and it stays that one until it falls. */
  place(o) {
    const g = this.g, w = o && o.x.at?.(g); if (!Array.isArray(w)) return w && w.alive !== false ? w : null;
    const a = this.a, me = (a.mode === 'pov' && a.pov.unit) || (g.hero?.alive ? g.hero : a.rts.focus); let best = null, bd = 1e9;
    for (const e of w) if (e?.alive) { const d = Math.hypot(e.x - me.x, e.z - me.z) - (e === this.spot ? 15 : 0); if (d < bd) { bd = d; best = e; } }
    return this.spot = best;
  }
}
