// HUD: resource bar, selection panel, command card, minimap, health bars, toasts.
import * as THREE from 'three';
import { UD, BD, BUILD_ECO, BUILD_MIL, BUILD_DEF, SKY_BUILD, TECH, MAX_POP, ageNames, goods } from './data.js';
import { ABIL, RANKS, abilsOf, bldAt } from './game.js';
import { dropLeft } from './skyborn.js';
import { picture, portraitSoon, iconHtml, techSymbol, actionSymbol, symbolHtml, symbolUrl } from './icons.js';
import { SIDE } from './util.js';
import { N, SIZE, resources, minimapColors, heightAt, WL, BEASTS } from './world.js';

const $ = id => document.getElementById(id);
const HK = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'];
const HKL = ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ',', '.', '/'];
navigator.keyboard?.getLayoutMap?.().then(m => HK.forEach((c, i) => { const k = m.get(c); if (k) HKL[i] = k.toUpperCase(); }), () => {}); // what is printed on those keys here (Z and Y change places on a German keyboard)
/** A price in little coloured counters; given what you have (T), the ones you can't pay are red. */
export const costHtml = (c, T) => !c ? '' : ['f', 'w', 'g', 's'].filter(k => c[k]).map(k => `<span class="${k}${T && c[k] > (T[k] || 0) ? ' no' : ''}"><i class="ic ${k}"></i>${c[k]}</span>`).join(' ');
/** "Need 30 more wood, 20 more gold" */
export const missing = (T, c) => ['f', 'w', 'g', 's'].filter(k => (c?.[k] || 0) > (T[k] || 0)).map(k => `${Math.ceil(c[k] - (T[k] || 0))} more ${RN[k]}`).join(', ');
const TASK = { patrol: 'Patrolling', garrison: 'Running for shelter', repair: 'Repairing', board: 'Boarding ship', unload: 'Sailing to land troops', idle: 'Idle', move: 'Moving', amove: 'Attacking', attack: 'Fighting', follow: 'Following', build: 'Building', farm: 'Farming', return: 'Carrying to storage' };
/** What your goods are called (the Skyborn live on ore and energy). */
export const RN = { ...goods() }; export const useGoods = civ => Object.assign(RN, goods(civ));
// button names short enough to fit (the full name is in the tooltip and the selection panel)
const SHORT = { 'Chain Lightning': 'Lightning', Crossbowman: 'Crossbow', 'Royal Guard': 'Guard', Halberdier: 'Halberd', 'Light Cavalry': 'Light Cav', 'Horse Archer': 'H. Archer', 'Fishing Boat': 'Fisher', 'Transport Ship': 'Transport', 'Cannon Galleon': 'Galleon', 'Lumber Camp': 'Lumber', 'Mining Camp': 'Mining', Storehouse: 'Store',
  'Archery Range': 'Range', 'Siege Workshop': 'Siege', Blacksmith: 'Smith', 'Wall Tower': 'W. Tower', Watchtower: 'Tower', 'Bronze Age': 'Bronze', 'Castle Age': 'Castle', 'Town Watch': 'Watch', Wheelbarrow: 'Barrow',
  'Stone Walls': 'St. Walls', 'Castle Walls': 'C. Walls', 'Fortified Hall': 'Fortify', 'Double-Bit Axe': 'Axe', 'Gold Mining': 'Gold Mine', 'Heavy Plough': 'Plough', 'Iron Casting': 'Casting', 'Bodkin Arrows': 'Bodkin',
  'Chain Mail': 'Chainmail', 'Plate Armour': 'Plate', 'Veteran Infantry': 'Veterans', 'Elite Guard': 'Elite', 'Royal Bowmen': 'R. Bowmen', 'Blast Furnace': 'Furnace', 'Guard Towers': 'Guard Tw.', "Khan's Guard": 'Khan Guard',
  'Mining Robot': 'Robot', 'Hover Tank': 'H. Tank', 'Ore Silo': 'Silo', 'Sentry Gun': 'Sentry', 'Diamond Drills': 'Drills', 'Plasma Drills': 'Drills II', 'Fast Drops': 'Fast Drop', 'Thick Hulls': 'Hulls', 'Heavy Suits': 'Suits', 'Hot Thrusters': 'Thrusters', 'Hard Plates': 'Plates', 'Ceramic Plates': 'Plates II', 'Hot Coils': 'Coils', 'Star Coils': 'Coils II', 'Long Sights': 'Sights', 'Orbital Strike': 'Orbital', 'Stasis Field': 'Stasis' };

const NEAR = 32; // how far the round map of the hero view reaches, in metres

export class HUD {
  constructor(app) {
    this.a = app; this.ov = $('ov'); this.ctx = this.ov.getContext('2d');
    try { new ResizeObserver(([e]) => { const h = Math.ceil(e.borderBoxSize?.[0]?.blockSize || 0); if (h) document.documentElement.style.setProperty('--sh', h + 'px'); }).observe($('selp')); } catch { /* an old browser: the usual height */ } // (upright phones: hud.css)
    this.mini = $('mini'); this.mini.width = this.mini.height = N * 2; this.mctx = this.mini.getContext('2d'); // 2 pixels per map cell
    // minimap background: terrain colours with hill shading (light from the north-west), drawn at 2x for crisp lines
    const base = minimapColors();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const h = heightAt(i + .5, j + .5), k = (j * N + i) * 4;
      if (h < WL) { const dpt = Math.min(1, (WL - h) / 2.5); base[k] = 70 - dpt * 40; base[k + 1] = 120 - dpt * 50; base[k + 2] = 150 - dpt * 40; continue; }
      const sh = 1 + (heightAt(i - .5, j - .5) - heightAt(i + 1.5, j + 1.5)) * .22;
      for (let c = 0; c < 3; c++) base[k + c] = Math.max(0, Math.min(255, base[k + c] * Math.max(.55, Math.min(1.45, sh))));
    }
    const small = document.createElement('canvas'); small.width = small.height = N; small.getContext('2d').putImageData(new ImageData(base, N, N), 0, 0);
    this.bg = document.createElement('canvas'); this.bg.width = this.bg.height = N * 2;
    const bctx = this.bg.getContext('2d'); bctx.imageSmoothingEnabled = true; bctx.drawImage(small, 0, 0, N * 2, N * 2);
    this.msgs = []; this.said = this.lastAt = null; { const T = $('toasts'); T.addEventListener('pointerdown', e => e.stopPropagation()); T.addEventListener('click', e => { const el = e.target.closest('.toast.go'), m = this.msgs.find(o => o.el === el); if (m) { this.goTo(m.at); this.unsay(m); } }); }
    this.pings = []; this.floats = []; // "+10 wood" pop-ups over drop-off buildings
    this.cardT = 0; this.miniT = 0; this.selT = 0; this.buttons = []; this.els = [];
    this.v = new THREE.Vector3();
    $('card').addEventListener('pointerdown', e => e.stopPropagation()); $('selq').addEventListener('wheel', e => { $('selq').scrollLeft += e.deltaY; }, { passive: true }); // (a mouse has no finger to push the row of pictures along)
    const mm = e => { const r = this.mini.getBoundingClientRect(); this.a.rts.lookAt((e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE); };
    this.miniDrag = null; // which finger is dragging on the map
    this.mini.addEventListener('pointerdown', e => { this.miniDrag = e.pointerId; mm(e); });
    addEventListener('pointermove', e => { if (this.miniDrag === e.pointerId) mm(e); });
    for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if (this.miniDrag === e.pointerId) this.miniDrag = null; });
    addEventListener('blur', () => { this.miniDrag = null; });
    this.resize();
  }
  /** Sharp lettering: as many dots as the screen has (at most 2 per pixel, 1.5 on Low). */
  resize() { const k = Math.min(devicePixelRatio || 1, this.a.low ? 1.5 : 2); this.ov.width = Math.round(innerWidth * k); this.ov.height = Math.round(innerHeight * k); this.ctx.setTransform(k, 0, 0, k, 0, 0); }
  /** Your workers by name: 'peasant', 'peasants', 'mining robots' … */
  folk(n = 2) { const d = this.a.game.stat(0, 'peasant'); return (n === 1 ? d.name : d.plural).toLowerCase(); }
  /** Your villagers who have nothing to do. */
  idle() { return this.a.game.units.filter(u => u.alive && u.team === 0 && u.type === 'peasant' && u.task.type === 'idle' && !u.boarded && !u.possessed); }
  /** A message at the top. Said again while it still stands there, it stays longer and counts up instead of filling the screen
   *  (pressing a button twice only nudges it). With a place, at = {x, z, kind: 'danger' | 'good' | 'info'}, it is a button that takes you there. */
  toast(msg, secs = 3.5, at = null, who = null) { // (who: somebody says it: story.js)
    const L = this.msgs, now = performance.now(); let m = L.find(o => o.msg === msg && o.el.isConnected);
    if (m) { if (now - m.t > 900) m.el.querySelector('i').textContent = `×${++m.n}`; m.el.classList.remove('again'); void m.el.offsetWidth; m.el.classList.add('again'); }
    else {
      const el = document.createElement('div'); el.className = 'toast'; el.append(Object.assign(document.createElement('span'), { textContent: msg }), document.createElement('i')); if (who) { const im = document.createElement('img'); im.alt = ''; el.classList.add('says'); el.classList.toggle('foe', who.team === 1); el.firstChild.prepend(Object.assign(document.createElement('b'), { textContent: who.name })); who.put(im); el.prepend(im); } $('toasts').appendChild(el); L.push(m = { msg, el, n: 1 });
      while (this.msgs.length > (innerHeight < 480 ? 2 : 3)) this.unsay(this.msgs.find(o => !o.at && o !== m) || this.msgs[0]); // ordinary messages make room first
    }
    m.t = now; if (at) this.lead(m, at); clearTimeout(m.timer); m.timer = setTimeout(() => this.unsay(m, true), Math.max(secs, m.at ? 6 : 0) * 1000); this.said = m; this.seat();
  }
  unsay(m, fade) { this.msgs = this.msgs.filter(o => o !== m); clearTimeout(m.timer); if (fade) { m.el.style.opacity = 0; m.el.style.pointerEvents = 'none'; } setTimeout(() => m.el.remove(), fade ? 500 : 0); }
  /** This message is about a place: it becomes a button. */
  lead(m, at) { if (!m.at) m.el.insertAdjacentHTML('beforeend', `<small>${symbolHtml('eye')}${this.a.isTouch ? 'tap' : 'click'} to look</small>`); m.at = at; m.el.classList.add('go'); m.el.classList.toggle('danger', (at.kind || 'danger') === 'danger'); }
  /** Look at a place something happened (a tap on its message, or Space for the latest). */
  goTo(at) { const a = this.a; if (a.mode !== 'rts' || !at) return; a.rts.lookAt(at.x, at.z); a.showMarker(at.x, at.z, (at.kind || 'danger') === 'danger' ? 0xff6a4a : 0xffd75a); a.sfx?.('click'); }
  /** Where messages fit: under the bars at the top, and between the map and whatever stands at the right. */
  seat() {
    const s = $('toasts').style; if (this.a.mode !== 'rts') { s.left = s.top = s.width = ''; return; }
    const box = id => { const r = $(id)?.getBoundingClientRect(); return r?.width ? r : null; }, mid = innerWidth / 2; let top = 0, l = 8, r = innerWidth - 8;
    for (const id of ['top', 'battlebar', 'tutor']) { const b = box(id); if (b) top = Math.max(top, b.bottom + 6); }
    for (const id of ['miniw', 'goals', 'quick', 'groups']) { const b = box(id); if (!b || b.top > top + 96 || b.bottom < top) continue; if (b.left + b.right < innerWidth) l = Math.max(l, b.right + 8); else r = Math.min(r, b.left - 8); }
    const w = 2 * Math.min(mid - l, r - mid), free = w < 300; // in the middle if there is room for it, else in the gap
    s.top = Math.round(top) + 'px'; s.left = Math.round(free ? (l + r) / 2 : mid) + 'px'; s.width = Math.round(Math.min(440, free ? r - l : w)) + 'px';
  }

  // ---------------- per frame ----------------
  update(dt) {
    const g = this.a.game; if (!g) return;
    const T = g.T[0];
    const n = v => (v >= 1e4 && innerWidth < 561 ? (v / 1000 | 0) + 'k' : v | 0); $('rf').textContent = n(T.f); $('rw').textContent = n(T.w); $('rg').textContent = n(T.g); $('rs').textContent = n(T.s || 0); // (upright the bar is narrow)
    $('rp').textContent = g.mode === 'battle' ? `${T.pop}` : `${T.pop}/${T.cap}`; $('rp').style.color = T.pop >= T.cap && g.mode !== 'battle' ? '#ff8a6a' : '';
    const s = g.time | 0; $('clock').textContent = `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`;
    $('info').textContent = this.a.infoText(); { const R = this.a.rts, off = Math.abs(((R.yaw - R.home) % 6.2832 + 9.4248) % 6.2832 - 3.1416) > .06; if (off !== this.offN) { this.offN = off; document.body.classList.toggle('turned', off); } } // (a phone shows the N button only while the view is turned)
    if ((this.selT -= dt) <= 0) { this.selT = .25; this.updateSel(); this.a.placeSays?.(); this.a.tips?.check(); if (this.msgs.length) this.seat(); }
    if ((this.cardT -= dt) <= 0) { this.cardT = .5; this.updateCard(); }
    if ((this.miniT -= dt) <= 0) { this.miniT = this.a.mode === 'pov' ? .12 : .25; this.drawMini(); }
    this.a.rally?.update(dt); this.drawBars(); this.a.guide?.update(dt);
  }

  // ---------------- selection panel ----------------
  updateSel() {
    const bb = document.getElementById('battlebar'), F = this.a.game?.field, CT = this.a.game?.castleText?.() || this.a.waveText?.(), show = (!!F || !!CT) && this.a.mode === 'rts'; bb.classList.toggle('hide', !show); document.body.classList.toggle('battle', show); if (F) bb.innerHTML = F.hudText(); else if (CT) bb.innerHTML = CT;
    const sel = this.a.sel, name = $('selname'), desc = $('seldesc');
    { const c = $('bClose'), open = !!(this.a.pending || this.page || sel.length); c.classList.toggle('hide', !open); // the ✕ / back button: only when there is something to back out of
      const lab = this.a.pending ? 'cancel' : this.page ? 'back' : 'close'; if (c.dataset.l !== lab) { c.dataset.l = lab; c.innerHTML = (lab === 'back' ? '&#9664;' : '&#10005;') + `<small>${lab}</small>`; } }
    // nothing selected: no panels at all, only a line of help that fades. While placing or picking a target the panels step aside
    const pend = !!this.a.pending, none = !sel.length && !this.page; document.body.classList.toggle('nosel', none); document.body.classList.toggle('placing', pend); document.body.classList.toggle('page', !!this.page); this.hintLine(none && !pend);
    this.head(sel[0], sel.length); desc.classList.toggle('long', sel[0]?.kind === 'res');
    const e = sel[0]; if (!e || sel.length < 2 && (e.kind !== 'bld' || e.team !== 0)) this.row(null);
    if (!e) { name.textContent = desc.textContent = ''; return; }
    if (e.kind === 'res' && e.bear && e.sp && e.sp !== 'bear') { const W = BEASTS[e.sp]; name.textContent = e.hp > 0 ? W.name : W.name + ' (hunted)'; desc.textContent = e.hp > 0 ? (e.sp === 'wolf' ? `Wolves hunt in packs and attack anyone who strays close. Bring several soldiers (${Math.ceil(e.hp)}/${e.maxHp} health).` : `Leaves you alone, but charges whoever hurts it. Hunt it with a few peasants or soldiers (${Math.ceil(e.hp)}/${e.maxHp} health).`) : `${Math.ceil(e.amt)} meat left. Send peasants to gather it.`; return; }
    if (e.kind === 'res' && e.sp === 'fox') { name.textContent = e.hp > 0 ? 'Fox' : 'Fox (hunted)'; desc.textContent = e.hp > 0 ? `Quick and shy: a small meal if you can catch it (${Math.ceil(e.hp)}/${e.maxHp} health).` : `${Math.ceil(e.amt)} meat left. Send peasants to gather it.`; return; }
    if (e.kind === 'res' && e.bear) { name.textContent = e.hp > 0 ? 'Bear' : 'Bear (hunted)'; desc.textContent = e.hp > 0 ? `Dangerous! It charges anyone who comes close and mauls one hunter at a time. Send a group of peasants, or soldiers, to bring it down (${Math.ceil(e.hp)}/${e.maxHp} health) for lots of meat.` : `${Math.ceil(e.amt)} meat left. Peasants gather it fast.`; return; }
    if (e.kind === 'res' && e.farm) { const n = e.farm === 'cow' ? 'Cow' : 'Sheep'; name.textContent = e.hp > 0 ? n : n + ' (butchered)'; desc.textContent = e.hp > 0 ? `Tame, so it's an easy meal: send a peasant to slaughter it for meat (${Math.ceil(e.hp)}/${e.maxHp} health)${e.farm === 'cow' ? '. Cows can kick!' : '.'}` : `${Math.ceil(e.amt)} meat left. Peasants gather it fast.`; return; }
    if (e.kind === 'res' && e.animal) { name.textContent = e.hp > 0 ? 'Elk' : 'Elk (hunted)'; desc.textContent = e.hp > 0 ? `Send peasants or soldiers to hunt it for meat (${Math.ceil(e.hp)}/${e.maxHp || 8} health). It kicks anyone who strikes it up close, then runs.` : `${Math.ceil(e.amt)} meat left. Peasants gather it fast.`; return; }
    if (e.kind === 'res' && this.a.game.civ[0].sky) { const ore = e.rt === 'g' || e.rt === 's'; name.textContent = ore ? 'Ore' : { f: 'Berry bush', w: 'Tree' }[e.rt]; desc.textContent = ore ? `${Math.ceil(e.amt)} ore left. Send robots to dig it.` : 'Of no use to robots: they only dig ore.'; return; }
    if (e.kind === 'res') { name.textContent = e.fish ? 'Fish' : { f: 'Berry bush', w: 'Tree', g: 'Gold mine', s: 'Stone quarry' }[e.rt]; desc.textContent = `${Math.ceil(e.amt)} ${RN[e.rt]} left. ` + (e.fish ? 'Fishing boats (from a Dock) can catch it.' : 'Send peasants to gather it.'); return; }
    if (e.kind === 'bld') {
      name.textContent = (e.team ? 'Enemy ' : '') + this.a.game.bldName(e);
      let t = '';
      if (!e.built && e.d.sky) t += ` · ${e.team ? 'Coming down from the sky' : `Lands in ${Math.ceil(dropLeft(this.a.game, e))} s`}`;
      else if (!e.built) t += ` · Under construction ${Math.floor(e.progress * 100)}%` + (e.team === 0 ? ` · ${e.nb || 0} builder${e.nb === 1 ? '' : 's'}` : '');
      else if (e.team === 0 && e.queue[0]?.t >= 1 && !e.queue[0].tech && this.a.game.full(0)) t += this.a.game.T[0].cap >= MAX_POP ? ` · Waiting: all ${MAX_POP} places are taken` : this.a.game.civ[0].sky ? ' · Waiting for room: call down a Reactor' : ' · Waiting for room: build a House';
      else if (e.cargo?.length) t += ` · ${e.cargo.length} ${this.folk(e.cargo.length)} sheltering`;
      else if (e.type === 'farm') t += ` · ${Math.ceil(e.food)} food left`;
      else if (e.d.desc) t += ` · ${e.d.desc}`;
      desc.textContent = t.slice(3);
      if (e.team === 0) this.row(e.queue.map(it => ({ id: it, ic: it.tech ? 't:' + it.tech : 'u:' + it.type, x: 1, on: () => { const i = e.queue.indexOf(it); if (i < 0) return; this.a.game.cancelTrain(e, i); this.a.toast(`${it.tech ? TECH[it.tech].name : this.a.game.stat(0, it.type).name} cancelled, resources returned.`, 2); } })), e.queue[0] ? Math.min(1, e.queue[0].t) : 0);
      return;
    }
    if (sel.length === 1) {
      name.textContent = (e.team ? 'Enemy ' : '') + (e.vet ? RANKS[e.vet] + ' ' : '') + e.d.name + (e.vet ? ' ' + '★'.repeat(e.vet) : '');
      let t = (e.kills ? ` · ${e.kills} kill${e.kills > 1 ? 's' : ''}` : '');
      if (e.morale !== undefined && e.d.acq && !e.d.hero && !e.d.ship && !e.d.mech) t += e.routed ? ' · FLEEING!' : ` · Morale ${Math.round(e.morale)}%` + (e.inspired ? ' (inspired)' : '');
      if (e.team === 0) { let task = TASK[e.task.type] || ''; if (e.task.type === 'gather') task = e.task.res.fish ? 'Fishing' : e.task.res.animal ? (e.task.res.hp > 0 ? 'Hunting' : 'Gathering meat') : `Gathering ${RN[e.task.res.rt]}`; if (e.cargo) task += ` · carrying ${e.cargo.length}/${e.d.carry} troops`; t += ` · ${task}`; if (e.carry) t += ` (carrying ${e.carry.amt | 0} ${RN[e.carry.rt]})`; }
      desc.textContent = t.slice(3); return;
    }
    const counts = {}; for (const u of sel) counts[u.type] = (counts[u.type] || 0) + 1;
    name.textContent = `${sel.length} units`;
    this.row(Object.entries(counts).map(([k, n]) => ({ id: k, ic: 'u:' + k, n, on: () => this.a.select(this.a.sel.filter(u => u.type === k)) }))); // tap one = only those
    const mil = sel.filter(u => u.morale !== undefined && u.d.acq && !u.d.hero && !u.d.mech), fl = mil.filter(u => u.routed).length;
    desc.textContent = (Object.keys(counts).length < 2 ? e.d.plural : 'Mixed group') + (mil.length ? ` · Morale ${Math.round(mil.reduce((s, u) => s + u.morale, 0) / mil.length)}%` + (fl ? ` · ${fl} fleeing` : '') : '');
  }
  /** Small pictures under the name: what a building is training (tap to cancel), or who is in the group (tap to pick only those). Rebuilt only when they change, so a tap is never lost. */
  row(items, k = 0) {
    const q = $('selq'), old = this.rowIds || []; items = items || [];
    if (items.length !== old.length || items.some((it, i) => it.id !== old[i])) {
      this.rowIds = items.map(it => it.id); q.innerHTML = '';
      items.forEach((it, i) => {
        const b = document.createElement('button'); b.className = 'btn qi'; b.innerHTML = this.pic(it) + (it.x ? '<span class="x">✕</span>' : '') + (it.x && !i ? '<i class="bar"></i>' : '') + (it.n ? '<span class="n"></span>' : '');
        b.addEventListener('click', ev => { ev.stopPropagation(); it.on(); this.updateSel(); this.updateCard(); }); q.appendChild(b);
      });
    }
    items.forEach((it, i) => { if (it.n) q.children[i].lastChild.textContent = it.n; }); const bar = q.querySelector('.bar'); if (bar) bar.style.width = (k * 100).toFixed(1) + '%';
  }

  /** One line of help while nothing is selected: only the first few times, and it fades after a while. */
  hintLine(on) {
    if (on === this.hintOn) return; this.hintOn = on; const el = $('hint'), a = this.a; clearTimeout(this.hintT); if (a.guide?.nudge.cur) return; el.classList.add('gone'); // (a reminder uses the same line: nudge.js)
    if (!on || (a.tut && !a.tut.done) || (this.hints = (this.hints || 0) + 1) > 3) return;
    el.innerHTML = this.hints === 2 ? (a.isTouch ? 'Hold your finger on any button to see what it does.' : 'Rest the mouse on any button to see what it does.') : a.hint(); el.classList.remove('gone'); this.hintT = setTimeout(() => { if (!a.guide?.nudge.cur) el.classList.add('gone'); }, 8000);
  }
  /** Picture and health bar of what's selected (one unit/building, or the first of a group). */
  head(e, n) {
    const pic = $('selpic'), hp = $('selhp'), g = this.a.game;
    const key = !e ? null : e.kind === 'unit' ? 'u:' + e.type : e.kind === 'bld' ? 'b:' + e.type : 's:' + (e.fish ? 'fish' : e.animal ? 'hunt' : { f: 'wheat', w: 'wood', g: 'coin', s: 'stone' }[e.rt]);
    if (key?.[0] === 's') { if (pic.dataset.k !== key) { pic.src = symbolUrl(key.slice(2)); pic.dataset.k = key; delete pic.dataset.pic; } pic.classList.remove('hide'); }
    else pic.classList.toggle('hide', !key || !picture(pic, key, e.team || 0, g.civKeys?.[e.team || 0], g.look?.(e.team || 0)));
    const show = !!e && (e.kind === 'unit' || e.kind === 'bld') && n === 1; hp.classList.toggle('hide', !show);
    if (show) { const k = Math.max(0, Math.min(1, e.hp / (e.maxHp || 1))); hp.lastChild.textContent = `${Math.ceil(e.hp)} / ${Math.round(e.maxHp)}`; hp.firstChild.style.width = (k * 100).toFixed(1) + '%'; hp.classList.toggle('mid', k < .6 && k >= .3); hp.classList.toggle('low', k < .3); }
  }

  // ---------------- command card ----------------
  updateCard() {
    this.a.groups?.update(); { const el = $('bIdle'), n = this.idle().length; if (el.dataset.n !== String(n)) { el.dataset.n = n; el.classList.toggle('dis', !n); el.querySelector('.q')?.remove(); if (n) el.insertAdjacentHTML('beforeend', `<span class="q">${n}</span>`); } }
    { const l = document.getElementById('bLead'), hn = UD[this.a.game?.heroType?.(0) || 'hero']?.name || 'Commander', sm = l?.querySelector('small'); if (sm && sm.textContent !== hn) sm.textContent = hn; } // "Play as Commander" or "Play as Wizard"
    { const f = this.a.sel.find(e => e.kind === 'unit' && e.team === 0 && e.alive), el = document.getElementById('bRide'); if (el) { const n = f ? f.d.name : 'selected'; if (el.dataset.n !== n) { el.dataset.n = n; el.innerHTML = `${symbolHtml('eye')}<span>Play as<small>${n}</small></span>`; el.classList.toggle('dis', !f || !!f.d.hero); } } } // (the hero has a button of his own)
    const a = this.a, g = a.game, sel = a.sel, card = $('card'), btns = []; let max = this.page ? 12 : 10;
    const T = g.T[0], touch = a.isTouch;
    const mine = sel.filter(e => e.alive !== false && e.team === 0);
    const short = n => SHORT[n] || n;
    const AN = ageNames(g.civKeys[0]), sky = !!g.civ[0].sky, ageName = n => AN[n], req_ = n => `Requires ${sky ? AN[n] : 'the ' + AN[n]}.`; // ("Requires the Iron Age.")
    const back = () => btns.unshift({ grp: 'Back', label: 'Back', sub: 'back', on: () => { this.page = null; } }); // first, so it is never cut off
    // what kind of thing is selected decides the panel; pages keep it to 10 buttons
    if (a.pending) { /* the panel steps aside: the bar at the bottom says what to do, and has the ✕ */ }
    else if (!mine.length && sel[0]?.kind === 'res' && !sel[0].fish && g.mode !== 'battle') {
      const r = sel[0];
      if (!sky || r.rt === 'g' || r.rt === 's') for (const n of [1, 3, 5]) btns.push({ grp: 'Send', label: `+${n}`, sub: sky ? (n === 1 ? 'robot' : 'robots') : n === 1 ? 'peasant' : 'peasants', on: () => { const k = g.sendPeasants(0, r, n); if (k || g.farT !== g.time) a.toast(k ? `${k} ${this.folk(k)} sent.` : `No free ${this.folk()}.`, 1.5); } });
    } else if (mine.length && mine[0].kind === 'unit') {
      const peas = mine.filter(u => u.type === 'peasant'), mil = mine.filter(u => u.type !== 'peasant' && !u.d.ship), ships = mine.filter(u => u.d.ship);
      if (peas.length && g.mode !== 'battle' && (this.page === 'eco' || this.page === 'mil' || this.page === 'def')) {
        for (const t of { eco: BUILD_ECO, mil: BUILD_MIL, def: BUILD_DEF }[this.page]) {
          const d = BD[t], req = d.req && !g.has(0, d.req), old = !g.ageOK(0, d);
          const most = t === 'house' && T.cap >= MAX_POP, have = d.one && g.blds.some(b => b.alive && b.team === 0 && b.type === t);
          btns.push({ grp: 'Build ' + { eco: 'economy', mil: 'military', def: 'defences' }[this.page], ic: 'b:' + t, cost: d.cost, label: short(d.name), sub: old ? ageName(d.age) : req ? 'needs ' + short(BD[d.req].name) : most ? 'at the limit' : costHtml(d.cost, T), dis: old || req || most || have || !g.afford(0, d.cost), why: most ? `You have room for ${MAX_POP} people already: that is the most a town can hold.` : have ? 'You already have one.' : old ? req_(d.age) : req ? `Requires ${/^[AEIO]/.test(BD[d.req].name) ? 'an' : 'a'} ${BD[d.req].name}.` : null, on: () => { a.startPlace(t); this.page = null; }, tip: d.desc });
        }
        back();
      } else {
        if (peas.length && sky && g.mode !== 'battle') {
          this.callDown(btns, T, short);
          btns.push({ grp: 'Orders', label: 'Dig ore', sub: 'nearest', on: () => { let k = 0; for (const u of peas) { const r = g.nearestRes(u.x, u.z, 'g', 60, false, u) || g.nearestRes(u.x, u.z, 's', 60, false, u); if (r) { g.gather(u, r); k++; } } if (!k) a.toast('No ore nearby.', 1.5); } }, { grp: 'Orders', label: 'Repair', sub: 'pick one', on: () => a.setPending({ type: 'repair' }) });
          if (peas.some(u => u.carry)) btns.push({ grp: 'Orders', label: 'Return', sub: 'ore', on: () => { for (const u of peas) if (u.carry) g.setTask(u, { type: 'return', back: u.task.type === 'gather' ? u.task : u.task.back }); } });
        } else if (peas.length && g.mode !== 'battle') {
          const go = rt => () => { let k = 0; for (const u of peas) { const r = rt === 'f' ? (g.blds.find(b => b.alive && b.built && b.team === 0 && b.type === 'farm' && (!b.farmer || !b.farmer.alive || b.farmer.task.b !== b)) || g.nearestRes(u.x, u.z, 'f', 60)) : g.nearestRes(u.x, u.z, rt, 70); if (r) { if (r.kind === 'bld') g.farm(u, r); else g.gather(u, r); k++; } } if (!k) a.toast('None nearby.', 1.5); };
          const hunt = () => { let k = 0, prey = null; for (const u of peas) { const r = g.huntTarget(u.x, u.z); if (r) { g.hunt(u, r); k++; prey = prey || r; } } if (!k) { a.toast('No animals to hunt nearby. Elk roam the woods; sheep and cows graze behind your Town Hall.', 3); return; } a.showMarker?.(prey.x, prey.z, 0x9dff8a, prey); a.speak?.(peas[0], 'gather'); a.toast(`${k} peasant${k > 1 ? 's' : ''} hunting.`, 1.5); };
          btns.push({ grp: 'Gather', label: 'Food', sub: 'gather', on: go('f') }, { grp: 'Gather', label: 'Hunt', sub: 'animals', on: hunt, tip: 'Hunt the nearest elk, fox or farm animal, then the next one. Bears, wolves and boars fight back: send soldiers for those.' }, { grp: 'Gather', label: 'Wood', sub: 'chop', on: go('w') }, { grp: 'Gather', label: 'Gold', sub: 'mine', on: go('g') }, { grp: 'Gather', label: 'Stone', sub: 'quarry', on: go('s') });
          btns.push({ grp: 'Build', label: 'Economy', sub: 'build &#9654;', on: () => { this.page = 'eco'; } }, { grp: 'Build', label: 'Military', sub: 'build &#9654;', on: () => { this.page = 'mil'; } }, { grp: 'Build', label: 'Defences', sub: 'build &#9654;', on: () => { this.page = 'def'; } });
          btns.push({ grp: 'Build', label: 'Repair', sub: 'pick one', on: () => a.setPending({ type: 'repair' }) });
          if (peas.some(u => u.carry)) btns.push({ grp: 'Orders', label: 'Return', sub: 'goods', on: () => { for (const u of peas) if (u.carry) g.setTask(u, { type: 'return', back: u.task.type === 'gather' || u.task.type === 'farm' ? u.task : u.task.back }); } });
        }
        if (mil.length || ships.some(u => u.d.dmg > 0)) {
          btns.push({ grp: 'Orders', label: 'Attack', sub: 'move', on: () => a.setPending({ type: 'amove' }) });
          btns.push({ grp: 'Orders', label: 'Patrol', sub: 'pick point', on: () => a.setPending({ type: 'patrol' }) });
          const st = (mil[0] || ships[0]).stance || 'aggressive', next = { aggressive: 'defensive', defensive: 'hold', hold: 'aggressive' }[st];
          btns.push({ grp: 'Orders', label: { aggressive: 'Aggressive', defensive: 'Defensive', hold: 'Hold' }[st], sub: 'stance &#8635;', on: () => { g.setStance([...mil, ...ships], next); a.toast(`Stance: ${next === 'hold' ? 'hold ground (no chasing)' : next === 'defensive' ? 'defensive (chase a little, then return)' : 'aggressive (chase enemies)'}.`, 2); } });
          const hero = mil.find(u => u.d.hero), hg = hero?.d.name;
          if (hero && (hero.type === 'hero' || hero.type === 'herohorse')) btns.push({ grp: hg, label: hero.d.horse ? 'Dismount' : 'Mount', sub: 'horse', on: () => g.setMount(hero, !hero.d.horse) });
          if (hero) for (const k of abilsOf(hero)) { const ab = ABIL[k], left = Math.ceil(g.abilityLeft(hero, k)); btns.push({ grp: hg, label: ab.name, sub: '', left, dis: left > 0, why: `${ab.name} is recharging (${left}s).`, tip: ab.desc, on: () => (a.useAbility ? a.useAbility(hero, k) : g.useAbility(hero, k)) }); }
          if (g.hero?.alive && mil.length && !mil.includes(g.hero)) btns.push({ grp: 'Orders', label: 'Follow', sub: g.hero.d.name.toLowerCase(), on: () => { g.heed(mil).forEach((u, i) => { const row = Math.floor(i / 6) + 1, col = (i % 6) - 2.5; g.setTask(u, { type: 'follow', leader: g.hero, off: { a: Math.atan2(col * 1.2, row * 1.4), d: Math.hypot(col * 1.2, row * 1.4) } }); }); } });
        }
        const tr = ships.find(u => u.d.carry);
        if (tr) { btns.push({ grp: 'Ship', label: 'Unload', sub: 'pick shore', on: () => a.setPending({ type: 'unload', ship: tr }) }); btns.push({ grp: 'Ship', label: 'Land', sub: 'here', on: () => g.unloadAt(tr, tr.x, tr.z) }); }
        const fishers = ships.filter(u => u.d.fisher);
        if (fishers.length) btns.push({ grp: 'Ship', label: 'Fish', sub: 'nearest shoal', on: () => { let k = 0; for (const u of fishers) { const r = g.nearestRes(u.x, u.z, 'f', 90, true); if (r) { g.gather(u, r); k++; } } if (!k) a.toast('No fish left nearby.', 2); } });
        // too many for one panel (mixed selections): drop the least-used buttons, always keep Stop
        const room = mil.length || ships.length ? 9 : 10; if (room > 9) max = 11; // villagers only: Gather (with Hunt) + Build + Return all fit
        for (const drop of ['Repair', 'Return', 'Patrol']) if (btns.length > room) { const i = btns.findIndex(b => b.label === drop); if (i >= 0) btns.splice(i, 1); }
        if (btns.length > room) btns.length = room;
        btns.push({ grp: 'Orders', label: 'Stop', sub: '', on: () => { for (const u of g.heed(mine)) g.setTask(u, { type: 'idle' }); } });
      }
    } else if (mine.length && mine[0].kind === 'bld') {
      const b = mine[0];
      if (b.built && this.page === 'sky') { this.callDown(btns, T, short); back(); }
      else if (b.built) {
        if (sky && b.type === 'hall') max = 12;
        for (const t of g.trainsFor(b)) {
          const d = g.stat(0, t), n = b.queue.filter(q => q.type === t).length, old = !g.ageOK(0, d);
          btns.push({ grp: 'Train', ic: 'u:' + t, cost: d.cost, label: short(d.name), sub: old ? ageName(d.age) : costHtml(d.cost, T), dis: old || !g.afford(0, d.cost) || b.queue.length >= 5, why: old ? req_(d.age) : b.queue.length >= 5 ? 'The queue is full (5).' : null, badge: n || '', on: () => { const r = g.train(b, t); if (r === 'cost') a.toast('Not enough resources.', 2); else if (r === 'full') a.toast('Queue is full.', 2); this.updateSel(); }, tip: d.desc });
        }
        for (const k of g.techsFor(b)) {
          const t = TECH[k], old = (t.age || 0) > T.age;
          btns.push({ grp: 'Research', ic: 't:' + k, cost: t.cost, label: short(t.name), sub: old ? ageName(t.age) : costHtml(t.cost, T), dis: old || !g.afford(0, t.cost) || b.queue.length >= 5, why: old ? req_(t.age) : null, tech: 1, on: () => { const r = g.research(b, k); if (r === 'cost') a.toast('Not enough resources.', 2); else if (r === 'no') a.toast('Already advancing.', 2); this.updateSel(); }, tip: t.desc });
        }
        if (b.type === 'hall' && g.mode !== 'battle') { const pc = g.stat(0, 'peasant').cost, n = Math.min(5, 5 - b.queue.length), c5 = { f: (pc.f || 0) * Math.max(1, n) }; btns.push({ grp: 'Train', cost: c5, label: sky ? 'Robot ×5' : 'Peasant ×5', sub: costHtml(c5, T), dis: n <= 0 || !g.afford(0, c5), why: n <= 0 ? 'The queue is full (5).' : null, on: () => { let k = 0; for (let i = 0; i < n; i++) if (g.train(b, 'peasant') === 'ok') k++; a.toast(`${k} ${this.folk(k)} queued.`, 1.5); this.updateSel(); } }); }
        if (b.d.market && g.mode !== 'battle') for (const rt of ['f', 'w', 's']) {
          const nm = { f: 'Food', w: 'Wood', s: 'Stone' }[rt], pb = g.tradePrice(0, rt, true), ps = g.tradePrice(0, rt, false);
          btns.push({ grp: 'Trade', cost: { g: pb }, label: `Buy ${nm}`, sub: `100 for <i class="ic g"></i>${pb}`, dis: T.g < pb, on: () => { g.trade(0, rt, true); a.sfx?.('gold'); } });
          btns.push({ grp: 'Trade', cost: { [rt]: 100 }, label: `Sell ${nm}`, sub: `100 → <i class="ic g"></i>${ps}`, dis: (T[rt] || 0) < 100, on: () => { g.trade(0, rt, false); a.sfx?.('gold'); } });
        }
        if (sky && b.type === 'hall') btns.push({ grp: 'Build', label: 'Call down', sub: 'build &#9654;', on: () => { this.page = 'sky'; } });
        if (b.type === 'hall' && g.mode !== 'battle') btns.push({ grp: 'Actions', label: T.bell ? 'All Clear' : 'Bell', sub: 'hide all', badge: b.cargo?.length || '', on: () => { const n = g.ringBell(0); a.toast(n < 0 ? 'All clear! Back to work.' : n ? `${n} ${this.folk(n)} run for the ${b.d.name}!` : `No ${this.folk()} nearby.`, 2); } });
        if (b.d.trains) btns.push({ grp: 'Actions', label: 'Rally', sub: 'point', on: () => a.setPending({ type: 'rally', b }) });
      }
      if (b.type !== 'hall' || g.blds.filter(o => o.alive && o.team === 0 && o.type === 'hall').length > 1) btns.push({ grp: 'Actions', label: this.confirmDel === b.id ? 'Sure?' : 'Demolish', sub: this.confirmDel === b.id ? (touch ? 'tap again' : 'click again') : '', ask: this.confirmDel === b.id, on: () => { if (this.confirmDel === b.id) { g.demolish(b); a.select([]); this.confirmDel = null; } else { this.confirmDel = b.id; setTimeout(() => { this.confirmDel = null; }, 3000); } } });
    }
    if (btns.length > max) btns.length = max; // build pages: all ten economy buildings + Back
    // grouped into labelled sections (Gather / Build / Orders, Train / Research / Actions...), in the order they first appear
    const order = []; for (const b of btns) if (!order.includes(b.grp || '')) order.push(b.grp || '');
    btns.sort((x, y) => order.indexOf(x.grp || '') - order.indexOf(y.grp || ''));
    // the same buttons stay in place while only prices, counters or availability change, so a click or a long press is never cut off halfway
    const locked = b => b.dis && /^Requires/.test(b.why || ''), some = btns.some(b => b.grp !== 'Back' && !locked(b)); for (const b of btns) b.lock = some && locked(b); // (a phone leaves out what a later age brings: hud.css)
    const shape = btns.map(b => (b.grp || '') + '/' + (b.ic || b.label)).join('|');
    this.buttons = btns;
    if (shape !== this.shape || this.els.length !== btns.length) {
      this.shape = shape; card.innerHTML = ''; card.scrollLeft = 0; const secs = {};
      for (const gname of order) { const s = document.createElement('div'); s.className = 'grp' + (gname === 'Back' ? ' back' : gname === 'Send' ? ' tall' : ''); s.innerHTML = `<div class="cap">${gname}</div>`; const gb = document.createElement('div'); gb.className = 'gb'; s.appendChild(gb); card.appendChild(s); secs[gname] = gb; }
      this.els = btns.map((b, i) => {
        const el = document.createElement('button'); el.className = 'btn' + (b.tech ? ' tech' : '') + (b.cost ? '' : ' plain'); // plain: no price, so the picture goes over the name
        el.innerHTML = `${this.pic(b)}<span class="bl"></span><span class="cost"></span>${!touch && HKL[i] ? `<span class="hk">${HKL[i]}</span>` : ''}`; el.was = {};
        el.addEventListener('click', ev => { ev.stopPropagation(); const now = this.buttons[i]; if (now) this.press(now); });
        secs[b.grp || ''].appendChild(el); return el;
      });
    }
    btns.forEach((b, i) => this.paint(this.els[i], b));
  }
  /** The buildings the Skyborn can call down (from a robot's panel or the Command Ship's page). */
  callDown(btns, T, short) {
    const a = this.a, g = a.game, AN = ageNames(g.civKeys[0]);
    for (const t of SKY_BUILD) {
      const d = BD[t], old = !g.ageOK(0, d), req = d.req && !g.has(0, d.req), n = d.max ? g.blds.filter(b => b.alive && b.team === 0 && b.type === t).length : 0, most = !!d.max && n >= d.max;
      btns.push({ grp: 'Call down', ic: 'b:' + t, cost: d.cost, label: short(d.name), sub: old ? AN[d.age] : req ? 'needs ' + short(BD[d.req].name) : most ? 'at the limit' : costHtml(d.cost, T), dis: old || req || most || !g.afford(0, d.cost), why: most ? `You have ${d.max} already: that is the most you can run.` : old ? `Requires ${AN[d.age]}: the ★ button in the Command Ship.` : req ? `Requires a ${BD[d.req].name}.` : null, on: () => { a.startPlace(t); this.page = null; }, tip: d.desc });
    }
  }
  /** Write what changed onto a button: name, price, whether it can be used, the red counter, the seconds left. */
  paint(el, b) {
    const w = el.was, set = (k, v, fn) => { if (w[k] !== v) { w[k] = v; fn(v); } };
    const extra = (cls, v) => { let x = el.querySelector('.' + cls); if (!v) { x?.remove(); return; } if (!x) { x = document.createElement('span'); x.className = cls; el.appendChild(x); } x.textContent = v; };
    set('label', b.label, v => { el.querySelector('.bl').innerHTML = v; }); set('sub', b.sub || '', v => { el.querySelector('.cost').innerHTML = v; });
    set('dis', !!b.dis, v => el.classList.toggle('dis', v)); set('ask', !!b.ask, v => el.classList.toggle('ask', v)); set('lock', !!b.lock, v => el.classList.toggle('lock', v));
    set('badge', b.badge || '', v => extra('q', v)); set('left', b.left || '', v => extra('left', v));
  }
  /** Have the pictures for the build pages and the Town Hall drawn before anyone opens them. */
  prep() { const g = this.a.game, h = g.blds.find(b => b.team === 0 && b.type === 'hall'); if (g.mode !== 'battle') for (const k of [...(g.civ[0].sky ? SKY_BUILD : [...BUILD_ECO, ...BUILD_MIL, ...BUILD_DEF]).map(t => 'b:' + t), ...(h ? g.trainsFor(h) : []).map(t => 'u:' + t)]) portraitSoon(k, 0, g.civKeys[0], g.look(0), true); }
  /** The small picture on a button: a portrait of the unit/building, or a drawn symbol. */
  pic(b) {
    const g = this.a.game;
    if (b.ic && b.ic.startsWith('t:')) { const k = b.ic.slice(2); return iconHtml({ sym: techSymbol(k, TECH[k]) }); }
    if (b.ic) { const p = portraitSoon(b.ic, 0, g.civKeys?.[0] || 'franks', g.look ? g.look(0) : { age: 1 }); if (p) return iconHtml(p); }
    const k = actionSymbol(b.label, b.sub || ''); return k ? iconHtml({ sym: k }) : '';
  }
  press(b) {
    const a = this.a;
    if (b.dis) { const T = this.a.game.T[0], need = b.cost && missing(T, b.cost); a.refuse?.(); a.toast(b.why || (b.sub && b.sub.startsWith('needs') ? `Requires a ${b.sub.slice(6)}.` : need ? `Need ${need}.` : 'Not enough resources.'), 2.2); return; }
    a.sfx?.('click'); b.on(); this.updateCard();
  }
  hotkey(code) { const i = HK.indexOf(code); const b = this.buttons[i]; if (!b) return false; this.press(b); return true; }

  // ---------------- minimap ----------------
  /** A gain floats up from (x, y, z) and fades; drop-offs at the same building a moment apart join one line ("+10 food · +5 wood"). */
  float(x, y, z, rt, n, key) {
    const now = performance.now(), f = this.floats.find(o => o.key === key && now - o.t < 450);
    if (f) { f.g[rt] = (f.g[rt] || 0) + n; return; }
    this.floats.push({ x, y, z, key, t: now, g: { [rt]: n } }); if (this.floats.length > 24) this.floats.shift();
  }
  /** A pulsing ring on the minimap: red = danger, gold = good news, pale = look here. A message said just before it leads to this place
   *  (words = false: it has nothing to do with that message). */
  ping(x, z, kind = 'danger', words = true) {
    const now = performance.now(), m = this.said; this.pings.push({ x, z, kind, t: now }); if (this.pings.length > 6) this.pings.shift();
    if (kind !== 'info') this.lastAt = { x, z, kind }; if (words && m && !m.at && now - m.t < 30 && this.msgs.includes(m)) { this.lead(m, { x, z, kind }); clearTimeout(m.timer); m.timer = setTimeout(() => this.unsay(m, true), 6000); }
  }
  drawMini() {
    // in hero view it is a round map of the land about you, close up (povhud.js turns it the way you look); a tap there opens the whole map
    const c = this.mctx, g = this.a.game, W = this.mini.width, K = W / N, me = this.a.mode === 'pov' ? this.a.pov.unit : null, near = !!me && !this.mini.parentNode.classList.contains('wide'), Z = near ? W / (2 * NEAR * K) : 1, big = near ? 1.3 : 1, now = performance.now();
    c.setTransform(1, 0, 0, 1, 0, 0); if (near) { c.fillStyle = '#8b8575'; c.fillRect(0, 0, W, W); c.setTransform(Z, 0, 0, Z, W / 2 - me.x * K * Z, W / 2 - me.z * K * Z); } c.drawImage(this.bg, 0, 0, N * K, N * K);
    for (const r of resources) if (r.alive && !r.fowHidden && (r.rt === 'g' || r.rt === 's' || r.fish || r.animal)) { c.fillStyle = r.fish ? '#cfefff' : r.bear ? '#5a3418' : r.animal ? '#c08a50' : r.rt === 's' ? '#d8d4ca' : '#ffd84a'; c.beginPath(); c.arc(r.x * K, r.z * K, r.fish || r.animal ? 2.6 : 4, 0, 6.3); c.fill(); }
    const F = g.fow?.on ? g.fow : null;
    for (const b of g.blds) if (b.alive && (!F || !b.team || F.explored(b.x, b.z))) { c.fillStyle = (SIDE[b.team] || SIDE[1]).map; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1; c.fillRect(b.cx * K, b.cz * K, b.size * K, b.size * K); c.strokeRect(b.cx * K + .5, b.cz * K + .5, b.size * K - 1, b.size * K - 1); }
    for (const u of g.units) if (u.alive && !u.boarded && !u.fowHidden && u !== me) {
      c.fillStyle = u.selected ? '#ffffff' : (SIDE[u.team] || SIDE[1]).dot; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 1;
      const r = (u.d.ship ? 4.5 : 2.8) * big, x = u.x * K, z = u.z * K; c.beginPath(); if (u.team) { const q = r * 1.35; c.moveTo(x, z - q); c.lineTo(x + q, z); c.lineTo(x, z + q); c.lineTo(x - q, z); c.closePath(); } else c.arc(x, z, r, 0, 6.3); c.fill(); c.stroke(); // (yours are round, the enemy's are pointed)
    }
    if (F) { // fog of war on the minimap: mist over unexplored land, out of sight dimmed
      const img = this.fogImg || (this.fogImg = c.createImageData(N, N)), fc = this.fogCan || (this.fogCan = Object.assign(document.createElement('canvas'), { width: N, height: N }));
      if (!(now - this.fogT < 230)) { this.fogT = now; F.mini(img.data); fc.getContext('2d').putImageData(img, 0, 0); } c.imageSmoothingEnabled = true; c.drawImage(fc, 0, 0, N * K, N * K);
    }
    // (on the round map, what lies further off sits on the rim and so shows the way)
    const at = (x, z) => { const dx = near ? x - me.x : 0, dz = near ? z - me.z : 0, l = Math.hypot(dx, dz), k = l > NEAR * .85 ? NEAR * .85 / l : 1; return near ? [(me.x + dx * k) * K, (me.z + dz * k) * K, k < 1] : [x * K, z * K, false]; };
    const spot = ([x, z], r, fill, line = '#fff', w = 1.8) => { c.beginPath(); c.arc(x, z, r, 0, 6.3); c.fillStyle = fill; c.strokeStyle = line; c.lineWidth = w; c.fill(); c.stroke(); };
    for (const f of g.battle?.flags || []) spot(at(f.x, f.z), near ? 5 : 7, f.own < 0 || f.own == null ? '#8d8a80' : SIDE[f.own].dot); // the banners of Battle mode
    if (near) {
      const home = g.blds.find(b => b.alive && b.team === 0 && b.type === 'hall'), h = home && at(home.x, home.z), f = this.a.guide?.flag; if (h?.[2]) spot(h, 4.6, SIDE[0].map); if (f) spot(at(f.x, f.z), 5, '#ffd040', '#2a1a06', 2);
    } else { this.a.rally?.dot(c, K); this.a.guide?.dot(c, K); }
    if (me && !near) { // the whole map in hero view: here you are, and that way you look
      const a = this.a.pov.yaw, fx = Math.sin(a), fz = Math.cos(a), x = me.x * K, z = me.z * K, p = (f, s) => [x + fx * f - fz * s, z + fz * f + fx * s]; c.beginPath(); [p(15, 0), p(-9, 9), p(-4, 0), p(-9, -9)].forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.8)'; c.stroke(); c.fillStyle = '#fff'; c.fill();
    }
    if (!me) this.miniView(c, K);
    // pulses where something happens: red where you're under attack
    this.pings = this.pings.filter(p => now - p.t < 3000);
    for (const p of this.pings) { const k = ((now - p.t) % 1000) / 1000, [x, z] = at(p.x, p.z); c.strokeStyle = `rgba(${p.kind === 'good' ? '255,215,90' : p.kind === 'info' ? '205,228,255' : '255,70,50'},${1 - k})`; c.lineWidth = 2; c.beginPath(); c.arc(x, z, 4 + k * 14, 0, 6.3); c.stroke(); }
  }
  /** Where you're looking: a small white square, turned with the camera (an arrow shows which way you face) and as big as the view across the middle of the screen. */
  miniView(c, K) {
    const rts = this.a.rts, cam = this.a.camera, ray = this.ray || (this.ray = new THREE.Raycaster()), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -rts.focus.y);
    const topY = (document.getElementById('top')?.offsetHeight || 0) / innerHeight, botY = 1 - (document.getElementById('bottom')?.offsetHeight || 0) / innerHeight, midY = (topY + botY) / 2;
    const at = (sx, sy) => { ray.setFromCamera(new THREE.Vector2(sx * 2 - 1, -(sy * 2 - 1)), cam); const h = new THREE.Vector3(); return ray.ray.intersectPlane(plane, h) ? h : null; };
    const ml = at(0, midY), mr = at(1, midY), mc = at(.5, midY);
    if (ml && mr && mc) {
      const fx = -Math.sin(rts.yaw), fz = -Math.cos(rts.yaw), rx = -fz, rz = fx; // camera forward / right on the ground
      const w = Math.min(ml.distanceTo(mr), 90) / 2;
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b2]) => [(mc.x + rx * a * w + fx * b2 * w) * K, (mc.z + rz * a * w + fz * b2 * w) * K]);
      c.save(); c.beginPath(); c.rect(0, 0, N * K, N * K); c.clip();
      c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath();
      c.fillStyle = 'rgba(255,255,255,.12)'; c.fill(); c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke(); c.lineWidth = 2.5; c.strokeStyle = '#ffffff'; c.stroke();
      const ax = (pts[2][0] + pts[3][0]) / 2, az = (pts[2][1] + pts[3][1]) / 2; // arrow on the far edge: which way you're facing
      c.fillStyle = '#ffffff'; c.beginPath(); c.moveTo(ax + fx * 10, az + fz * 10); c.lineTo(ax + rx * 7, az + rz * 7); c.lineTo(ax - rx * 7, az - rz * 7); c.closePath(); c.fill();
      c.restore();
    }
  }

  // ---------------- health bars ----------------
  /** Hero view: a red point over every enemy near you, a green one over your own men, and the life of whoever is hurt. Nobody shows through a house or a hill. */
  marks(c, g) {
    const p = this.a.pov, me = p.unit, cam = this.a.camera.position, v = this.v; if (!me || p.room || this.a.settings.rings === false || document.body.classList.contains('cine')) return; const T = performance.now();
    g.unitsNear(me.x, me.z, 46, u => {
      if (!u.alive || u === me || u.boarded || u.fowHidden || u.indoors || u.team > 1) return; const d = Math.hypot(u.x - me.x, u.z - me.z), own = !u.team; if (own && d > 22) return;
      const y = u.y + (u.d.horse ? 2.95 : 2.12) * u.scale + (u.air ? u.air + .6 : u.d.hover || 0); if (!(T - (u.seeT ?? -999) < 260)) { u.seeT = T + u.id % 7 * 12; u.see = this.clear(cam, u.x, y, u.z, u); } if (!u.see) return;
      v.set(u.x, y, u.z).project(this.a.camera); if (v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05) return; const x = (v.x * .5 + .5) * innerWidth, z = (-v.y * .5 + .5) * innerHeight, s = Math.max(3.2, Math.min(7, 62 / (d + 4))) * (own ? .72 : 1), f = u.hp / u.maxHp;
      c.globalAlpha = Math.min(1, (own ? 22 : 46) / 8 - d / 8) * (own ? .8 : 1); c.fillStyle = own ? '#6df08c' : '#ff3420'; c.strokeStyle = 'rgba(0,0,0,.8)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - s, z - s * 1.5); c.lineTo(x + s, z - s * 1.5); c.lineTo(x, z); c.closePath(); c.stroke(); c.fill();
      if (f < 1 && u !== p.target) { const w = own ? 20 : 26; c.fillStyle = 'rgba(0,0,0,.7)'; c.fillRect(x - w / 2 - 1, z - s * 1.5 - 7, w + 2, 5); c.fillStyle = own ? '#5ee04c' : '#ff3f2c'; c.fillRect(x - w / 2, z - s * 1.5 - 6, w * Math.max(0, f), 3); }
    });
    c.globalAlpha = 1;
  }
  /** Is there nothing between the eye and this spot: no hill, no house? */
  clear(o, x, y, z, u) {
    const dx = x - o.x, dy = y - o.y, dz = z - o.z, n = Math.ceil(Math.hypot(dx, dz) / 1.1);
    for (let i = 1; i < n; i++) { const k = i / n, px = o.x + dx * k, py = o.y + dy * k, pz = o.z + dz * k; if (px < 0 || pz < 0 || px >= SIZE || pz >= SIZE) continue; if (heightAt(px, pz) > py) return false; const b = bldAt[(pz | 0) * N + (px | 0)]; if (b?.alive && b.built && !b.d.gate && py < b.y + (b.d.wall ? 2.2 : b.size * .55 + 1) && b !== u.inside) return false; }
    return true;
  }
  drawBars() {
    const c = this.ctx, g = this.a.game, cam = this.a.camera, v = this.v;
    c.clearRect(0, 0, innerWidth, innerHeight);
    if (this.a.mode === 'pov' && g) this.marks(c, g);
    if (this.a.mode !== 'rts' || !g) return;
    const bar = (x, y, w, f, col, bg = 'rgba(0,0,0,.6)') => { c.fillStyle = bg; c.fillRect(x - w / 2 - 1, y - 1, w + 2, 5); c.fillStyle = col; c.fillRect(x - w / 2, y, w * Math.max(0, f), 3); };
    const scr = (x, y, z) => { v.set(x, y, z).project(cam); return v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 ? [(v.x * .5 + .5) * innerWidth, (-v.y * .5 + .5) * innerHeight] : null; };
    this.a.rally?.line(c, scr);
    const zoomK = Math.max(.6, Math.min(1.2, 30 / this.a.rts.dist));
    for (const u of g.units) {
      if (!u.alive || u.fowHidden || (!u.selected && u.hp >= u.maxHp)) continue;
      const p = scr(u.x, u.y + (u.d.horse ? 3.0 : 2.1) * u.scale + (u.air ? u.air + 1 : u.d.hover || 0), u.z); if (!p) continue;
      if (u.vet) { c.font = `${Math.round(10 * zoomK + 2)}px sans-serif`; c.textAlign = 'center'; c.fillStyle = '#ffd34a'; c.fillText('★'.repeat(u.vet), p[0], p[1] - 3); }
      const f = u.hp / u.maxHp; bar(p[0], p[1], 24 * zoomK * (u.d.hero ? 1.5 : 1), f, u.team ? '#ff3f2c' : '#5ee04c'); // (a hurt man of yours keeps his green: red is the enemy)
    }
    const lines = []; // (the words over building sites that stand close together move apart)
    for (const b of g.blds) {
      if (!b.alive || (b.team && this.a.feel.unseen(b.x, b.z))) continue; // (how an enemy house is doing is hidden by the fog, too)
      if (!b.selected && b.hp >= b.maxHp && b.built && !(b.team === 0 && b.queue.length)) continue;
      const p = scr(b.x, b.y + (b.type === 'tower' ? 6.5 : b.size * .9 + 1), b.z); if (!p) continue; p[1] = Math.max(p[1], 64); // keep labels clear of the top bar
      const w = 50 * zoomK;
      if (!b.built) {
        if (b.d.wall && !b.d.gate && !b.selected) { if (b.progress > 0) bar(p[0], p[1], w * .5, b.progress, '#ffd56a'); continue; } // wall/fence pieces: just a small bar once work starts, no label each
        const bw = Math.max(w, 64); if (b.team === 0) { for (let i = 0; i < 6; i++) { const o = lines.find(o => Math.abs(o[0] - p[0]) < 152 && Math.abs(o[1] - p[1]) < 24); if (!o) break; p[1] = o[1] + 24; } lines.push([p[0], p[1]]); } bar(p[0], p[1], bw, b.progress, b.d.sky ? '#5fe0f4' : '#ffd56a');
        if (b.team === 0 && b.d.sky) { const txt = `Lands in ${Math.ceil(dropLeft(g, b))} s`; c.font = 'bold 12.5px Georgia, serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(txt, p[0], p[1] - 4); c.fillStyle = '#c4f6ff'; c.fillText(txt, p[0], p[1] - 4); }
        else if (b.team === 0) {
          const nb = b.nb || 0, left = nb ? Math.ceil((1 - b.progress) * b.d.time / nb / (g.civ[0].build || 1)) : 0;
          const txt = `${Math.floor(b.progress * 100)}% · ` + (nb ? `${nb} builder${nb > 1 ? 's' : ''} · ${left}s` : 'no builders');
          c.font = 'bold 12.5px Georgia, serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(txt, p[0], p[1] - 4);
          c.fillStyle = nb ? '#ffe9a8' : '#ff9a7a'; c.fillText(txt, p[0], p[1] - 4);
        }
      }
      else { const f = b.hp / b.maxHp; bar(p[0], p[1], w, f, b.team ? '#ff3f2c' : '#5ee04c'); }
      if (b.team === 0 && b.queue.length) { const q = b.queue[0], r = (q.t >= 1 && b.queue.find(o => o.tech)) || q; bar(p[0], p[1] + 6, w, Math.min(1, r.t), '#8ab4ff'); } // (while somebody waits for a House, the research behind him runs)
    }
    const now = performance.now(), RC = { f: '#ffd27a', w: '#e8b07c', g: g.civ[0].sky ? '#7ff0ff' : '#ffe24a', s: '#e2ded4' }, RW = RN;
    this.floats = this.floats.filter(f => now - f.t < 1500);
    c.font = 'bold 14px Georgia, serif'; c.textAlign = 'center'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.85)';
    c.textAlign = 'left';
    for (const f of this.floats) {
      const k = (now - f.t) / 1500, p = scr(f.x, f.y, f.z); if (!p) continue;
      const y = Math.max(60, Math.max(80, p[1]) - 10 - 44 * k), parts = Object.entries(f.g).map(([rt, n]) => [`+${n} ${RW[rt]}`, RC[rt] || '#fff']);
      const gap = 10, w = parts.reduce((a, [t]) => a + c.measureText(t).width, 0) + gap * (parts.length - 1); let x = p[0] - w / 2;
      c.globalAlpha = Math.min(1, 3 * (1 - k));
      for (const [t, col] of parts) { c.strokeText(t, x, y); c.fillStyle = col; c.fillText(t, x, y); x += c.measureText(t).width + gap; }
    }
    c.globalAlpha = 1;
  }
}
