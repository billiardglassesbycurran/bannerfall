// Where a building's new people gather. While the building is selected a flag in your colours stands there (at the door until
// you choose a place), with a dashed line from the building and a small flag on the map. Three ways to set it: the Rally button
// and one tap, a right-click, or taking hold of the flag and dragging it (rts.js handles that like a building's preview).
import * as THREE from 'three';
import { SIZE, WL, cellWalk, heightAt, navCell } from './world.js';
import { TEAM_CSS } from './models.js';
import { RN } from './hud.js';
import { nearestWalkable } from './path.js';

/** What villagers do at a resource or an animal, for "…will chop wood here". */
export const jobAt = r => r.fish ? 'fish' : r.animal ? 'hunt' : { f: 'gather berries', w: 'chop wood', g: RN.g === 'gold' ? 'mine gold' : 'dig ore', s: RN.g === 'gold' ? 'quarry stone' : 'dig ore' }[r.rt];
const W = 1.2, H = .74, v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), at = { x: 0, z: 0 };

export class RallyFlag {
  constructor(app) { this.a = app; this.t = 1; this.time = 0; this.last = null; this.b = null; this.held = null; }
  build() {
    // (every part is there twice: the second, faint one is only drawn where a roof or a tree hides the first)
    const g = this.g = new THREE.Group(), mat = (color, more) => new THREE.MeshLambertMaterial({ color, ...more }), add = (geo, m, y) => {
      const o = new THREE.Mesh(geo, m); o.position.y = y; o.castShadow = true; g.add(o);
      const x = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: m.color, map: m.map, side: m.side, transparent: true, opacity: .5, depthFunc: THREE.GreaterDepth, depthWrite: false, forceSinglePass: true })); x.position.y = y; x.renderOrder = 6; g.add(x); return o;
    };
    add(new THREE.CylinderGeometry(.035, .05, 2.7, 6), mat(0x6b4a2a), 1.35); add(new THREE.SphereGeometry(.09, 8, 6), mat(0xe9c25a, { emissive: 0x4a3206 }), 2.74);
    const geo = new THREE.PlaneGeometry(W, H, 8, 2).translate(W / 2 + .04, 0, 0), p = geo.attributes.position; for (let i = 0; i < p.count; i++) if (p.getX(i) > W && Math.abs(p.getY(i)) < .01) p.setX(i, W * .74); // swallow-tail
    this.art = document.createElement('canvas'); this.art.width = 128; this.art.height = 80; this.tex = new THREE.CanvasTexture(this.art); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.cloth = add(geo, mat(0xffffff, { map: this.tex, emissive: 0xffffff, emissiveMap: this.tex, emissiveIntensity: .3, side: THREE.DoubleSide, flatShading: true }), 2.26);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(.42, .58, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf3d78a, transparent: true, opacity: .85, depthWrite: false })); this.ring.position.y = .1; g.add(this.ring);
    this.a.scene.add(g);
  }
  /** Your colour with a gold border and a crown (the houses have plain flags). */
  paint() {
    const c = this.art.getContext('2d'); c.fillStyle = TEAM_CSS[0].map; c.fillRect(0, 0, 128, 80); c.strokeStyle = '#f0c860'; c.lineWidth = 9; c.strokeRect(4.5, 4.5, 119, 71);
    c.fillStyle = '#ffe9a8'; c.beginPath(); for (const [x, y] of [[30, 58], [24, 26], [38, 40], [50, 18], [62, 40], [76, 26], [70, 58]]) c.lineTo(x, y); c.closePath(); c.fill(); this.tex.needsUpdate = true;
  }
  /** The building whose flag is shown: the one you have selected, or the one you are choosing a place for. */
  owner() { const a = this.a, p = a.pending, b = p ? (p.type === 'rally' ? p.b : null) : a.sel.length === 1 ? a.sel[0] : null; return a.mode === 'rts' && b?.kind === 'bld' && b.team === 0 && b.alive && b.built && b.d.trains ? b : null; }
  /** Where the flag stands: beside the tree or mine they will work at, on the chosen spot, or at the door. */
  spot(b) {
    const r = b.rally; if (!r) { at.x = b.x + b.size / 2 + .8; at.z = b.z + b.size / 2 + .8; return at; }
    if (!r.res?.alive) { at.x = r.x; at.z = r.z; return at; }
    const dx = b.x - r.res.x, dz = b.z - r.res.z, L = Math.hypot(dx, dz) || 1, k = (r.res.r || .5) + 1; at.x = r.res.x + dx / L * k; at.z = r.res.z + dz / L * k; return at;
  }
  update(dt) {
    const b = this.owner(); this.b = b; if (!b) { if (this.g) this.g.visible = false; this.held = this.last = null; return; } if (!this.g) this.build();
    const s = this.held || this.spot(b), g = this.g, k = Math.max(1, Math.min(2.8, this.a.rts.dist / 19)); this.time += dt;
    if (this.last !== b) { this.last = b; this.paint(); } this.t = Math.min(1, this.t + dt * 3.2);
    const u = 1 - this.t; g.visible = true; g.scale.setScalar(k * (b.rally || this.held ? 1 : .8)); g.position.set(s.x, Math.max(heightAt(s.x, s.z), WL) + (this.held ? .7 : u * u * 5), s.z); g.rotation.y = this.a.rts.yaw + .25; this.ring.position.y = this.held ? -.55 : .1;
    const p = this.cloth.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / W; p.setZ(i, Math.sin(x * 5 - this.time * 5.5) * .13 * x); } p.needsUpdate = true;
  }
  /** New people of building b go to this spot, or start work at the tree, mine, bush or animal there. */
  set(b, x, z, ent) {
    const a = this.a, tr = b.d.trains, res = ent?.kind === 'res' && ent.alive && (ent.fish ? tr.includes('fishboat') : tr.includes('peasant')) ? ent : null;
    const p = res || nearestWalkable(x, z, 4, b.d.dock ? navCell : cellWalk); if (!p) { a.toast(b.d.dock ? 'Ships gather on the water: pick a spot there.' : 'Nobody can stand there: pick another spot.', 2); return false; } x = p.x; z = p.z;
    a.game.setRally(b, x, z, res); this.t = 0; a.sfx?.('click');
    a.toast(`New ${ent?.fish && res ? 'fishing boats' : b.d.dock ? 'ships' : tr.includes('peasant') ? a.hud.folk() : 'troops'} will ${res ? jobAt(res) : 'gather'} here.`, 2); a.showMarker(x, z, 0x8ab4ff, res); return true;
  }
  // taking hold of the flag
  over(sx, sy, allow) { const g = this.g; return !!this.b && !this.a.pending && !!g?.visible && this.a.rts.hitScore(sx, sy, g.position.x, g.position.y, g.position.z, 2.7 * g.scale.x, .3, allow, v1, v2) <= 1; }
  grab(sx, sy, touch) { if (!this.over(sx, sy, touch ? 26 : 10)) return null; const p = this.a.rts.pickGround(sx, sy), g = this.g.position; return p ? { flag: this.b, x: g.x - p.x, z: g.z - p.z } : null; }
  drag(sx, sy, h) { const p = this.a.rts.pickGround(sx, sy); if (!p || h.flag !== this.b) return; this.held = this.held || { x: 0, z: 0 }; this.held.x = Math.max(1, Math.min(SIZE - 1, p.x + h.x)); this.held.z = Math.max(1, Math.min(SIZE - 1, p.z + h.z)); }
  drop(h, keep = true) {
    const q = this.held; this.held = null; if (!q || !keep || h.flag !== this.b) return; const s = this.a.rts.toScreen(q.x, heightAt(q.x, q.z), q.z, v1), e = s && this.a.rts.pickRes(s[0], s[1], false);
    this.set(h.flag, q.x, q.z, e?.ent);
  }
  /** The dashed line over the ground from the building to its flag (scr turns a place into a screen point). */
  line(c, scr) {
    const b = this.b; if (!b || !(b.rally || this.held) || !this.g?.visible) return;
    const g = this.g.position, dx = g.x - b.x, dz = g.z - b.z, L = Math.hypot(dx, dz), k0 = Math.min(.9, (b.size / 2 + .3) / (Math.max(Math.abs(dx), Math.abs(dz)) || 1)); if (L < b.size * .7) return;
    c.save(); c.beginPath(); let on = false; for (let i = 0; i <= 16; i++) { const k = k0 + (1 - k0) * i / 16, x = b.x + dx * k, z = b.z + dz * k, p = scr(x, Math.max(heightAt(x, z), WL) + .15, z); if (!p) { on = false; continue; } if (on) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); on = true; }
    c.lineCap = 'round'; c.setLineDash([7, 8]); c.lineDashOffset = -this.time * 14; c.lineWidth = 4.5; c.strokeStyle = 'rgba(0,0,0,.45)'; c.stroke(); c.lineWidth = 2.4; c.strokeStyle = 'rgba(255,236,176,.92)'; c.stroke(); c.restore();
  }
  /** The flag on the map (K = map pixels per metre). */
  dot(c, K) {
    const b = this.b; if (!b || !(b.rally || this.held)) return; const x = this.g.position.x * K, y = this.g.position.z * K, f = (w, col) => { c.lineWidth = w; c.strokeStyle = col; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 20); c.stroke(); };
    f(5, 'rgba(0,0,0,.8)'); c.fillStyle = TEAM_CSS[0].dot; c.strokeStyle = 'rgba(0,0,0,.85)'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 21); c.lineTo(x + 15, y - 15); c.lineTo(x, y - 9); c.closePath(); c.fill(); c.stroke(); f(2.5, '#ffe9b0');
  }
}
