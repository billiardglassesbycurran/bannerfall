// Aerial command view: camera, picking, selection, orders and building placement — mouse/keyboard and touch.
import * as THREE from 'three';
import { SIZE, N, heightAt, resCell, animals, resources, BEASTS } from './world.js';
import { bldAt } from './game.js';
import { clamp, lerp } from './util.js';

export class RTSView {
  constructor(app) {
    this.a = app;
    this.focus = new THREE.Vector3(34, 0, 94);
    this.yaw = this.home = -Math.PI / 4; this.pitch = .92; this.dist = 32; this.distT = 32; // (home: toward the enemy; an online guest's is the other way round)
    this.vel = { x: 0, y: 0 }; this.mouse = { x: -1, y: -1, in: false }; this.boxMode = false;
    this.ptrs = new Map(); this.lastTap = { t: 0, id: null };
    this.box = document.getElementById('box');
    this.ray = new THREE.Raycaster(); this.hover = null;
  }
  get cam() { return this.a.camera; }

  // ---------- camera ----------
  fwd() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  pan(dxPx, dyPx) {
    const k = this.dist / innerHeight * 1.15, [fx, fz] = this.fwd(), rx = -fz, rz = fx;
    this.focus.x += (-rx * dxPx + fx * dyPx) * k; this.focus.z += (-rz * dxPx + fz * dyPx) * k;
  }
  zoom(f, smoothly = false) { this.distT = clamp(this.distT * f, 9, 80); if (!smoothly) this.dist = this.distT; }
  lookAt(x, z) { this.focus.x = x; this.focus.z = z; }
  rotateBy(a) { this.yawGoal = (this.yawGoal ?? this.yaw) + a; }
  resetView() { this.yawGoal = this.home + Math.round((this.yaw - this.home) / (Math.PI * 2)) * Math.PI * 2; this.pitch = .92; this.distT = 32; }
  update(dt) {
    const keys = this.a.keys, [fx, fz] = this.fwd(), rx = -fz, rz = fx;
    let mx = 0, my = 0;
    if (keys.KeyW || keys.ArrowUp) my += 1; if (keys.KeyS || keys.ArrowDown) my -= 1;
    if (keys.KeyD || keys.ArrowRight) mx += 1; if (keys.KeyA || keys.ArrowLeft) mx -= 1;
    const sp = this.dist * 1.1 * dt * (this.a.settings?.cam || 1);
    this.focus.x += (fx * my + rx * mx) * sp; this.focus.z += (fz * my + rz * mx) * sp;
    if (keys.KeyQ) { this.yaw += dt * 1.8; this.yawGoal = null; } if (keys.KeyE) { this.yaw -= dt * 1.8; this.yawGoal = null; }
    if (keys.PageUp) this.pitch = clamp(this.pitch + dt, .5, 1.45); if (keys.PageDown) this.pitch = clamp(this.pitch - dt, .5, 1.45);
    if (this.yawGoal != null) { const d = this.yawGoal - this.yaw; this.yaw += d * Math.min(1, dt * 8); if (Math.abs(d) < .002) this.yawGoal = null; }
    if (keys.KeyR) this.zoom(1 - dt * 1.5); if (keys.KeyF) this.zoom(1 + dt * 1.5);
    // screen-edge scrolling with the mouse (PC)
    const m = this.mouse, E = 10;
    if (m.in && !this.ptrs.size && document.hasFocus()) {
      const ex = m.x < E ? -1 : m.x > innerWidth - E ? 1 : 0, ey = m.y < E ? 1 : m.y > innerHeight - E ? -1 : 0;
      if (ex || ey) { this.focus.x += (fx * ey + rx * ex) * sp; this.focus.z += (fz * ey + rz * ex) * sp; }
    }
    // dragging a building's preview against the edge of the screen moves the map along
    for (const p of this.ptrs.values()) if (p.mode === 'ghost') {
      const ex = p.x < 44 ? -1 : p.x > innerWidth - 44 ? 1 : 0, ey = p.y < 70 ? 1 : p.y > innerHeight - 44 ? -1 : 0;
      if (ex || ey) { this.focus.x += (fx * ey + rx * ex) * sp * .8; this.focus.z += (fz * ey + rz * ex) * sp * .8; this.a.ghostTo(p.x, p.y, p.grab); }
    }
    // glide after a swipe
    if (Math.abs(this.vel.x) + Math.abs(this.vel.y) > .02) { this.pan(this.vel.x * dt * 1000, this.vel.y * dt * 1000); const d = Math.exp(-dt * 4.5); this.vel.x *= d; this.vel.y *= d; }
    this.dist += (this.distT - this.dist) * Math.min(1, dt * 12);
    this.focus.x = clamp(this.focus.x, 6, SIZE - 6); this.focus.z = clamp(this.focus.z, 6, SIZE - 6);
    this.focus.y = lerp(this.focus.y, Math.max(heightAt(this.focus.x, this.focus.z), 0), Math.min(1, dt * 6));
    const pitch = this.pitch - (1 - (this.dist - 9) / 71) * .25; // tilt toward the horizon when zoomed in
    const cp = Math.cos(pitch) * this.dist;
    this.cam.position.set(this.focus.x + Math.sin(this.yaw) * cp, this.focus.y + Math.sin(pitch) * this.dist, this.focus.z + Math.cos(this.yaw) * cp);
    this.cam.lookAt(this.focus);
    // placing a building: the preview stays under the mouse while the view moves, and never gets left behind off the screen
    if (this.a.pending) { const f = this.focus, k = f.x * 7 + f.z * 131 + this.dist * 17 + this.yaw * 1009; if (!(Math.abs(k - this.seen) < .05)) { this.seen = k; this.still = 0; if (m.in && !this.ptrs.size) this.a.hoverAt(m.x, m.y); } else if (!this.ptrs.size && (this.still += dt) > .12 && this.still < 9) { this.still = 9; this.a.ghostBack?.(); } }
  }

  // ---------- picking ----------
  toScreen(x, y, z, out) {
    out.set(x, y, z).project(this.cam);
    return out.z < 1 ? [(out.x * .5 + .5) * innerWidth, (-out.y * .5 + .5) * innerHeight] : null;
  }
  /** The unit whose body (feet to head) is nearest the tap; rad = finger/mouse margin in pixels. Sets this.unitScore. */
  pickUnit(sx, sy, rad, team) {
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(); let best = null, bs = 1;
    for (const u of this.a.game.units) {
      if (!u.alive || u.possessed || u.boarded || u.fowHidden || (team !== undefined && u.team !== team)) continue;
      let s = this.hitScore(sx, sy, u.x, u.y, u.z, 1.8 * (u.big || u.scale) * (u.d.horse ? 1.4 : 1), u.d.ship ? 1.5 : .45, rad * .75, v1, v2) * (u.team === 0 ? .9 : 1);
      if (u.air) s = Math.min(s, this.hitScore(sx, sy, u.x, u.y + u.air, u.z, 3, 1.2, rad * .75, v1, v2)); // (in the air: itself or the ring under it)
      if (s < bs) { bs = s; best = u; }
    }
    this.unitScore = bs; return best;
  }
  pickGround(sx, sy) {
    this.ray.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1), this.cam);
    const hit = this.ray.intersectObject(this.a.terrain, false)[0];
    return hit ? hit.point : null;
  }
  pickBuilding(sx, sy) {
    this.ray.setFromCamera(new THREE.Vector2(sx / innerWidth * 2 - 1, -(sy / innerHeight) * 2 + 1), this.cam);
    const meshes = this.a.game.blds.filter(b => b.alive && !b.fowHidden).map(b => b.mesh);
    const hit = this.ray.intersectObjects(meshes, true)[0]; // custom models are groups of meshes
    const B = this.siteBox || (this.siteBox = new THREE.Box3()), at = new THREE.Vector3(); let best = null, bd = hit ? hit.distance : 1e9; // a building site is mostly air between poles: the whole scaffolding counts, also in front of another building
    for (const b of this.a.game.blds) if (b.alive && !b.built && !b.fowHidden) {
      const s = b.size / 2, h = b.scaffold ? b.scaffold.geometry.boundingBox?.max.y ?? (b.scaffold.geometry.computeBoundingBox(), b.scaffold.geometry.boundingBox.max.y) : b.type === 'farm' ? .4 : s * 1.3;
      B.min.set(b.x - s, b.y, b.z - s); B.max.set(b.x + s, b.y + h, b.z + s); if (this.ray.ray.intersectBox(B, at)) { const d = at.distanceTo(this.ray.ray.origin); if (d < bd) { bd = d; best = b; } }
    }
    return best || (hit ? this.a.game.blds.find(b => b.mesh === hit.object || b.mesh === hit.object.parent) : null);
  }
  /** Screen distance from (sx, sy) to the upright shape of an object (a line from its foot to its top), in units of `allow`
   * pixels (wider for big or near objects). <1 = the tap is on it or close enough. */
  hitScore(sx, sy, x, y0, z, h, r, allow, v1, v2) {
    const a = this.toScreen(x, y0, z, v1); if (!a) return 9; const b = this.toScreen(x, y0 + h, z, v2); if (!b) return 9;
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sy - a[1]) * dy) / L)) : 0;
    const nx = a[0] + dx * t, ny = a[1] + dy * t; // the part of it nearest the finger
    if (nx < -40 || ny < -40 || nx > innerWidth + 40 || ny > innerHeight + 40) return 9; // not on the screen (a tree beside the camera is thousands of pixels wide and would catch every tap)
    const d = Math.hypot(sx - nx, sy - ny), px = Math.sqrt(L) / Math.max(h, .1); // pixels per metre here
    return d / (allow + r * px);
  }
  /** The resource or animal whose visible shape is nearest the tap (so tapping the top of a rock, bush or deer works too). */
  pickRes(sx, sy, touch) {
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), allow = touch ? 30 : 16, R = 40 + this.dist * 2.5; let best = null, bs = 1;
    for (const r of resources) {
      if (!r.alive || r.amt <= 0 || r.fowHidden) continue;
      if (Math.abs(r.x - this.focus.x) > R || Math.abs(r.z - this.focus.z) > R) continue; // far off screen
      const h = r.animal ? (r.bear ? BEASTS[r.sp || 'bear'].h : r.sp === 'fox' ? .6 : r.farm === 'sheep' ? .9 : r.farm ? 1.4 : 1.6) : r.fish ? .3 : r.rt === 'w' ? 4.5 : r.rt === 'f' ? .9 : 1.2;
      const y0 = r.fish ? 0 : r.animal && r.y !== undefined ? r.y : heightAt(r.x, r.z);
      const s = this.hitScore(sx, sy, r.x, y0, r.z, h, r.rt === 'w' ? .8 : Math.max(.5, r.r || .5), allow, v1, v2) * (r.rt === 'w' ? 1.15 : 1); // trees are everywhere: a nearer bush/rock/animal wins a tie
      if (s < bs) { bs = s; best = r; }
    }
    return best ? { ent: best, s: bs } : null;
  }
  /** What is under the screen point? Returns {ent, p} where ent is a unit, building, resource or null. */
  pick(sx, sy, touch) {
    const p = this.pickGround(sx, sy);
    const u = this.pickUnit(sx, sy, touch ? 40 : 24), rs = this.pickRes(sx, sy, touch), b = this.pickBuilding(sx, sy);
    // a unit wins when the finger is really on it. Only near it, a building, resource or animal under the finger wins, and so does the ground beside troops you have selected
    if (u) { const us = this.unitScore, beside = u.selected && this.a.sel.length > 1 && performance.now() - this.lastTap.t > 400;
      if (us < .5 || (!b && !beside && (!rs || us <= rs.s * 1.6))) return { ent: u, p: p || new THREE.Vector3(u.x, u.y, u.z) }; }
    if (b) return { ent: b, p: p || new THREE.Vector3(b.x, b.y, b.z) };
    if (rs) return { ent: rs.ent, p: p || new THREE.Vector3(rs.ent.x, 0, rs.ent.z) };
    if (!p) return { ent: null, p: null };
    { let best = null, bd = touch ? 2 : 1.3; for (const a of animals) if (a.alive && !a.fowHidden) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < bd) { bd = d; best = a; } } if (best) return { ent: best, p }; } // deer
    const cx = p.x | 0, cz = p.z | 0, r = touch ? 1 : 0;
    let best = null, bd = 9;
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx, z = cz + dz; if (x < 0 || z < 0 || x >= N || z >= N) continue;
      const e = bldAt[z * N + x] || resCell[z * N + x]; if (!e || e.fowHidden) continue;
      const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = e; }
    }
    return { ent: best, p };
  }
  boxSelect(x0, y0, x1, y1, add) {
    const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)], v = new THREE.Vector3();
    const hits = this.a.game.units.filter(u => { if (!u.alive || u.team !== 0 || u.possessed || u.boarded) return false; const p = this.toScreen(u.x, u.y + .9, u.z, v); return p && p[0] >= ax && p[0] <= bx && p[1] >= ay && p[1] <= by; });
    // prefer soldiers over peasants when both are boxed
    const mil = hits.filter(u => u.type !== 'peasant');
    this.a.select(mil.length && mil.length < hits.length && !add ? mil : hits, add);
  }
  showBox(x0, y0, x1, y1) {
    const s = this.box.style; this.box.classList.remove('hide');
    s.left = Math.min(x0, x1) + 'px'; s.top = Math.min(y0, y1) + 'px'; s.width = Math.abs(x1 - x0) + 'px'; s.height = Math.abs(y1 - y0) + 'px';
  }

  // ---------- clicks / taps ----------
  selectClick(sx, sy, touch, shift, ctrl) {
    const { ent } = this.pick(sx, sy, touch), now = performance.now();
    if (ent && ent.kind === 'unit') {
      const n = ent.id === this.lastTap.id && now - this.lastTap.t < 380 ? this.lastTap.n + 1 : 1;
      if ((n > 1 || ctrl) && ent.team === 0) { // twice: all of this kind that you see; three times: wherever they are
        const v = new THREE.Vector3(), seen = o => { const p = this.toScreen(o.x, o.y + .9, o.z, v); return p && p[0] >= 0 && p[1] >= 0 && p[0] <= innerWidth && p[1] <= innerHeight; };
        this.a.select(this.a.game.units.filter(o => o.alive && o.team === 0 && o.type === ent.type && !o.possessed && !o.boarded && (n > 2 || seen(o))));
      } else this.a.select([ent], shift && ent.team === 0);
      this.lastTap = { t: now, id: ent.id, n };
      return true;
    }
    if (ent && ent.kind === 'bld') { this.a.select([ent]); return true; }
    if (ent && ent.kind === 'res') { this.a.select([ent]); this.a.resClick?.(ent); return true; } // clicking a resource sends a peasant
    return false;
  }
  orderAt(sx, sy, touch) {
    const { ent, p } = this.pick(sx, sy, touch);
    if (!p && !ent) return;
    this.a.order(ent, p ? p.x : ent.x, p ? p.z : ent.z);
  }
  tap(sx, sy, touch, btn, shift, ctrl) {
    const a = this.a; if (!touch && btn === 1) return; // the wheel button only turns the view
    if (a.pending) { if (!touch && btn === 2) { a.back(); return; } const p = this.pickGround(sx, sy); if (p) a.pendingAt(p.x, p.z, this.pick(sx, sy, touch).ent, shift); return; }
    if (!touch && btn === 2) { const b = a.sel.length === 1 && a.sel[0]; if (b && b.kind === 'bld' && b === a.rally.owner()) { const { ent, p } = this.pick(sx, sy, false); if (p) a.rally.set(b, p.x, p.z, ent); return; } this.orderAt(sx, sy, false); return; } // right-click: always an order (for a building: send its new troops there)
    // a tap or left-click does the "smart" thing: with your troops selected, tap an enemy to attack it,
    // the ground to march there, a tree/bush/deer/mine/quarry to gather it; tap your own units to select them
    const mine = a.sel.filter(e => e.kind === 'unit' && e.team === 0 && e.alive);
    const { ent } = this.pick(sx, sy, touch);
    if (!mine.length || shift || ctrl) { if (!this.selectClick(sx, sy, touch, shift, ctrl) && !shift) a.select([]); return; }
    // God-mode creatures attack whatever you tap, even your own units and buildings
    if (mine.every(u => u.d.god) && ent && (ent.kind === 'unit' || ent.kind === 'bld') && ent.team === 0 && !mine.includes(ent)) {
      if (!this.godWarned) { this.godWarned = true; a.toast?.('God creatures attack whatever you tap, even your own side!', 3); }
      this.orderAt(sx, sy, touch); return;
    }
    if (ent && ent.kind === 'unit' && ent.team === 0 && ent.d.carry && mine.some(u => !u.d.ship)) { this.orderAt(sx, sy, touch); return; } // board the transport
    if (ent && ent.kind === 'unit' && ent.team === 0) { this.selectClick(sx, sy, touch); return; }
    if (ent && ent.kind === 'bld' && ent.team === 0) {
      const peas = mine.filter(u => u.type === 'peasant'), hall = ent.type === 'hall';
      // villagers are sent to finish, mend or farm it, or to bring in what they carry. The Town Hall is where you train, so it opens instead (unless an idle villager can mend it)
      if (peas.length && (!ent.built || ent.type === 'farm' || (ent.d.drop && !hall && peas.some(u => u.carry)) || (ent.hp < ent.maxHp && (!hall || peas.some(u => u.task.type === 'idle'))) || (ent.d.gate && mine.length > peas.length))) { this.orderAt(sx, sy, touch); return; }
      if (ent.d.gate || ent.d.wall) { this.orderAt(sx, sy, touch); return; } // march through your own gate
      this.selectClick(sx, sy, touch); return;
    }
    this.orderAt(sx, sy, touch);
  }

  // ---------- pointer events ----------
  down(e) {
    this.vel.x = this.vel.y = 0;
    const p = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), btn: e.button, type: e.pointerType, mode: null, alt: e.altKey };
    this.ptrs.set(e.pointerId, p); if (this.ptrs.size === 1 && p.btn === 0) p.grab = this.a.ghostGrab?.(p.x0, p.y0, p.type === 'touch'); // took hold of a building's preview, or of the flag where new troops gather
    if (p.type === 'touch' && this.ptrs.size > 2) p.mode = 'done'; // a third finger, or the edge of the hand: nothing
    if (p.type === 'touch' && this.ptrs.size === 2) {
      for (const q of this.ptrs.values()) { if (q.mode === 'line') this.a.lineDrag('pause'); if (q.grab?.flag) { this.a.rally.drop(q.grab, false); q.grab = null; } q.mode = 'multi'; }
      this.box.classList.add('hide'); this.pinch = null;
    }
    // touch: hold a finger still for a moment and the next drag draws a selection box (a short buzz tells you it's ready)
    if (p.type === 'touch' && this.ptrs.size === 1 && !this.a.pending) setTimeout(() => {
      if (this.ptrs.get(p.id) !== p || p.mode || Math.hypot(p.x - p.x0, p.y - p.y0) > 10 || this.a.pending) return;
      p.armed = true; this.a.buzz(15); this.showBox(p.x0 - 3, p.y0 - 3, p.x0 + 3, p.y0 + 3);
    }, 380);
  }
  /** While a finger moves the map, the buttons fade: you see the whole battlefield. */
  fade(on) { clearTimeout(this.fadeT); if (on) document.body.classList.add('panning'); else this.fadeT = setTimeout(() => document.body.classList.remove('panning'), 220); }
  move(e) {
    const p = this.ptrs.get(e.pointerId);
    if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.in = true; }
    if (!p) { if (e.pointerType === 'mouse') this.a.hoverAt(e.clientX, e.clientY); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    const moved = Math.hypot(p.x - p.x0, p.y - p.y0);
    if (p.mode === 'multi') return this.multi();
    if (!p.mode && moved > (p.type === 'touch' ? 10 : 6) && p.btn === 0 && !p.alt && this.a.lineDrag?.('start', p.x0, p.y0)) p.mode = 'line'; // drawing a wall / fence
    if (p.mode === 'line') { this.a.lineDrag('move', p.x, p.y); return; }
    if (!p.mode && p.grab && moved > 8) p.mode = 'ghost'; if (p.mode === 'ghost') { this.a.ghostTo(p.x, p.y, p.grab); return; }
    if (p.type === 'touch') {
      if (!p.mode && moved > 10) p.mode = (this.boxMode || p.armed) && !this.a.pending ? 'box' : 'pan', this.fade(true);
      if (p.mode === 'pan') {
        this.pan(dx, dy);
        const now = performance.now(), dtm = Math.max(1, now - (p.lt || now - 16)); p.lt = now;
        p.vx = (p.vx || 0) * .6 + dx / dtm * .4; p.vy = (p.vy || 0) * .6 + dy / dtm * .4;
      }
    } else {
      const turn = p.alt || p.btn === 1 || p.btn === 2, slack = p.alt || p.btn === 1 ? 6 : performance.now() - p.t < 250 ? 24 : 10; // Option/Alt-drag, middle- or right-drag = rotate & tilt
      if (!p.mode && (turn || !this.a.pending) && moved > slack) p.mode = turn ? 'rotate' : 'box'; // (a quick click with a moving hand is still a click; while you choose a place every click is one)
      if (p.mode === 'rotate') { this.yawGoal = null; this.yaw -= dx * .006; this.pitch = clamp(this.pitch + dy * .004, .5, 1.45); }
      this.a.hoverAt(e.clientX, e.clientY);
    }
    if (p.mode === 'box') this.showBox(p.x0, p.y0, p.x, p.y);
  }
  multi() {
    const [a, b] = [...this.ptrs.values()]; if (!a || !b) return;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, d = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    if (this.pinch) {
      this.pan(mx - this.pinch.mx, my - this.pinch.my);
      if (d > 20) this.zoom(this.pinch.d / d);
      let da = ang - this.pinch.ang; if (da > Math.PI) da -= Math.PI * 2; if (da < -Math.PI) da += Math.PI * 2;
      this.yaw += da;
    }
    this.pinch = { mx, my, d, ang };
  }
  up(e) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    this.ptrs.delete(e.pointerId); this.fade(false);
    const touch = p.type === 'touch';
    if (p.mode === 'pan' && touch && this.ptrs.size === 0 && performance.now() - (p.lt || 0) < 80) { this.vel.x = p.vx || 0; this.vel.y = p.vy || 0; }
    if (p.mode === 'line') this.a.lineDrag('end', p.x, p.y);
    else if (p.grab?.flag) { if (p.mode === 'ghost') this.a.rally.drop(p.grab); else if (!p.mode) { if (p.armed) this.box.classList.add('hide'); this.a.toast(`Drag the flag to where new ${p.grab.flag.d.dock ? 'ships' : 'troops'} should gather.`, 2.5); } }
    else if (p.mode === 'box') { this.boxSelect(p.x0, p.y0, p.x, p.y, e.shiftKey); this.box.classList.add('hide'); if (touch) this.setBoxMode(false); } // one box, then dragging moves the map again
    else if (!p.mode) { if (p.armed) this.box.classList.add('hide'); const at = !touch && !this.a.pending; this.tap(at ? p.x0 : p.x, at ? p.y0 : p.y, touch, p.btn, e.shiftKey, e.ctrlKey || e.metaKey); } // (where the button went down)
    if (this.ptrs.size < 2) this.pinch = null;
    if (p.mode === 'multi') this.box.classList.add('hide');
    if (p.mode === 'multi') for (const q of this.ptrs.values()) q.mode = 'done';
  }
  /** The phone took the touch away (a call, a swipe from the edge, a notification): put everything back and do nothing. */
  abort(e) {
    const p = this.ptrs.get(e.pointerId); if (!p) return; this.ptrs.delete(e.pointerId); this.fade(false); this.box.classList.add('hide');
    if (p.mode === 'line') this.a.lineDrag('cancel'); if (p.grab?.flag) this.a.rally.drop(p.grab, false);
    for (const q of this.ptrs.values()) q.mode = 'done'; this.pinch = null; this.vel.x = this.vel.y = 0;
  }
  setBoxMode(on) { this.boxMode = on; document.getElementById('bBox')?.classList.toggle('on', on); }
  cancel() { for (const p of this.ptrs.values()) { if (p.mode === 'line') this.a.lineDrag('cancel'); if (p.grab?.flag) this.a.rally.drop(p.grab, false); } this.ptrs.clear(); this.pinch = null; this.box.classList.add('hide'); this.vel.x = this.vel.y = 0; }
  wheel(e) {
    // trackpad: two-finger sideways swipe rotates, pinch (ctrl+wheel) zooms; mouse wheel zooms
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey) { this.yawGoal = null; this.yaw -= e.deltaX * .004; return; }
    if (e.shiftKey && !e.ctrlKey) { this.yawGoal = null; this.yaw -= e.deltaY * .004; return; }
    this.zoom(Math.exp(e.deltaY * (e.ctrlKey ? .01 : .0015)), true);
  }
}
