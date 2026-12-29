// Lightweight particle effects: smoke, fire, dust, sparks, splashes. Two point clouds (normal + glowing), updated on the CPU.
import * as THREE from 'three';

const MAX = 1800;
function spriteTex() {
  const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d');
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, S, S); return new THREE.CanvasTexture(cv);
}
/** A tongue of flame: pale at the heart, orange, then red wisps at the tip. */
function flameTex() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d');
  const tongue = (w, h, x, col, a) => { // a soft teardrop standing on the lower edge of the picture
    c.save(); c.filter = 'blur(3px)'; c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.moveTo(64 + x, 118 - h);
    c.bezierCurveTo(64 + x + w * .25, 118 - h * .62, 64 + w, 118 - h * .42, 64 + w * .72, 112); c.quadraticCurveTo(64, 126, 64 - w * .72, 112); c.bezierCurveTo(64 - w, 118 - h * .42, 64 + x - w * .5, 118 - h * .55, 64 + x, 118 - h); c.fill(); c.restore();
  };
  tongue(30, 108, 7, '#a8300a', .55); tongue(25, 88, -5, '#e8590f', .7); tongue(18, 66, 4, '#ff9a24', .85); tongue(11, 42, 0, '#ffe08a', .95);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
/** A lumpy puff of smoke (each one is drawn turned a different way). */
function smokeTex() {
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d');
  for (let i = 0; i < 22; i++) { const a = i * 2.4, d = i ? 10 + (i * 7) % 26 : 0, r = 20 + (i * 5) % 14, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.34)'); g.addColorStop(.55, 'rgba(255,255,255,.16)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, S, S); }
  return new THREE.CanvasTexture(cv);
}
class Cloud {
  constructor(scene, additive, tex) {
    this.n = 0; this.p = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 4); this.size = new Float32Array(MAX);
    this.v = new Float32Array(MAX * 3); this.life = new Float32Array(MAX); this.max = new Float32Array(MAX); this.s0 = new Float32Array(MAX); this.s1 = new Float32Array(MAX);
    this.base = new Float32Array(MAX * 4); this.grav = new Float32Array(MAX); this.drag = new Float32Array(MAX); this.rot = new Float32Array(MAX);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      uniforms: { tex: { value: tex }, uScale: { value: 400 }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, transparent: true, depthWrite: false, fog: true, defines: { FOW_LAND: '', FOW_FADE: '' },
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute vec4 aCol; attribute float aSize; attribute float aRot; uniform float uScale; varying vec4 vCol; varying vec2 vRot;
        #include <fog_pars_vertex>
        void main(){ vCol = aCol; vRot = vec2(cos(aRot), sin(aRot)); vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D tex; varying vec4 vCol; varying vec2 vRot;
        #include <fog_pars_fragment>
        void main(){ vec2 q = gl_PointCoord - 0.5; vec4 t = texture2D(tex, vec2(0.5 + q.x * vRot.x - q.y * vRot.y, 0.5 - q.x * vRot.y - q.y * vRot.x)); gl_FragColor = vec4(vCol.rgb * t.rgb, vCol.a * t.a); if (gl_FragColor.a < .01) discard;
        #include <fog_fragment>
        }`,
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = 5; scene.add(this.pts);
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a, grav = 0, drag = 0, rot = 0) {
    if (this.n >= MAX || this.hide?.(x, z)) return; const i = this.n++;
    this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.life[i] = 0; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.base.set([r, g, b, a], i * 4); this.grav[i] = grav; this.drag[i] = drag; this.rot[i] = rot;
  }
  update(dt, wind) {
    for (let i = 0; i < this.n; i++) {
      this.life[i] += dt;
      if (this.life[i] >= this.max[i]) { // swap-remove
        const j = --this.n; if (i === j) break;
        for (const [arr, k] of [[this.p, 3], [this.v, 3], [this.base, 4]]) for (let c = 0; c < k; c++) arr[i * k + c] = arr[j * k + c];
        for (const arr of [this.life, this.max, this.s0, this.s1, this.grav, this.drag, this.rot]) arr[i] = arr[j];
        i--; continue;
      }
      const k = this.life[i] / this.max[i], d = Math.max(0, 1 - this.drag[i] * dt);
      this.v[i * 3] = this.v[i * 3] * d + wind[0] * dt; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d - this.grav[i] * dt; this.v[i * 3 + 2] = this.v[i * 3 + 2] * d + wind[1] * dt;
      this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      const fade = k < .15 ? k / .15 : 1 - (k - .15) / .85;
      this.col[i * 4] = this.base[i * 4]; this.col[i * 4 + 1] = this.base[i * 4 + 1]; this.col[i * 4 + 2] = this.base[i * 4 + 2]; this.col[i * 4 + 3] = this.base[i * 4 + 3] * fade;
    }
    const g = this.pts.geometry; g.setDrawRange(0, this.n);
    for (const k of ['position', 'aCol', 'aSize', 'aRot']) { g.attributes[k].needsUpdate = true; g.attributes[k].clearUpdateRanges?.(); }
  }
}
const R = (a, b) => a + Math.random() * (b - a);

/** Blood pools on the ground (Blood & gore setting): dark red stains that spread under the fallen, then soak away. */
export class BloodPools {
  constructor(scene, cap = 160) {
    const g = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2), pos = g.attributes.position; // ragged edge
    for (let i = 1; i < pos.count; i++) { const k = .75 + Math.random() * .4; pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); }
    const m = new THREE.MeshLambertMaterial({ color: 0x5c0707, transparent: true, opacity: .82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(g, m, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
    this.list = []; this.cap = cap; this.next = 0; this.o = new THREE.Object3D();
  }
  /** A stain at (x, y, z) growing to radius r over a couple of seconds; it lasts `life` seconds. */
  add(x, y, z, r = .7, life = 90) { const p = { x, y: y + .03, z, r, t: 0, life, a: Math.random() * 6.28 }; if (this.list.length < this.cap) this.list.push(p); else this.list[this.next++ % this.cap] = p; }
  update(dt) {
    const o = this.o; let n = 0;
    for (const p of this.list) {
      p.t += dt; if (p.t > p.life) continue;
      const s = p.r * Math.min(1, .25 + p.t / 2.5) * Math.min(1, (p.life - p.t) / 8); // spreads, then shrinks away at the end
      o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.a, 0); o.scale.set(s, 1, s * .8); o.updateMatrix(); this.mesh.setMatrixAt(n++, o.matrix);
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.list = []; this.mesh.count = 0; }
}

export class FX {
  constructor(scene) { const t = spriteTex(); this.scene = scene; this.soft = new Cloud(scene, false, smokeTex()); this.glow = new Cloud(scene, true, t); this.flame = new Cloud(scene, false, flameTex()); this.wind = [.25, .1]; }
  /** hide(x, z): true where nothing may show (the fog of war). */
  setHide(f) { for (const c of [this.soft, this.glow, this.flame]) c.hide = f; }
  setScale(px) { for (const c of [this.soft, this.glow, this.flame]) c.mat.uniforms.uScale.value = px; }
  smoke(x, y, z, dark = .3, big = 1) { const v = dark + R(-.05, .05); this.soft.add(x + R(-.2, .2), y, z + R(-.2, .2), R(-.1, .1), R(.6, 1.0), R(-.1, .1), R(2.5, 4), .5 * big, 2.6 * big, v, v, v * 1.02, .62, 0, .3, R(0, 6.28)); }
  chimney(x, y, z) { this.soft.add(x, y, z, R(-.05, .05), R(.4, .6), R(-.05, .05), R(2.6, 3.8), .2, 1.5, .62, .61, .6, .34, 0, .2, R(0, 6.28)); }
  /** Flames standing on (x, y, z): upright tongues that lick upward, over a soft glow. */
  fire(x, y, z, big = 1) {
    const s = big * R(.8, 1.35), k = R(.75, 1);
    this.flame.add(x + R(-.14, .14) * big, y + s * .34, z + R(-.14, .14) * big, R(-.08, .08) * big, R(.5, 1.1) * big, R(-.08, .08) * big, R(.36, .62), s, s * .55, 1.7, 1.5 * k, k, 1, 0, .6); // (not added to the light behind them: against a sunlit roof that turned flames a pale pink)
    if (Math.random() < .3) this.glow.add(x, y + big * .3, z, 0, R(.2, .5), 0, R(.4, .6), 1.7 * big, 1.1 * big, 1, .36, .07, .3, 0, 1);
  }
  /** A dragon's breath: a roaring cone of flame from the jaws to the target. */
  breath(x, y, z, tx, ty, tz) {
    const dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz) || 1, sp = 24;
    const jet = n => { for (let i = 0; i < n; i++) { const k = R(.7, 1.15), q = Math.random() * .3, life = d * (1 - q) / sp * R(.85, 1.1), w = .5 + q; // (narrow at the jaws, wide where it lands)
      this.glow.add(x + dx * q, y + dy * q, z + dz * q, dx / d * sp * k + R(-1.6, 1.6), dy / d * sp * k + R(-1, 1.4), dz / d * sp * k + R(-1.6, 1.6), life, R(.35, .6) * w, R(1.4, 2.5), 1, R(.35, .75), R(.05, .2), .95, -1.5, .4); } };
    jet(20); for (const ms of [70, 140, 210, 280]) setTimeout(() => jet(12), ms); // a jet that lasts, not one ball
    for (let i = 0; i < 10; i++) this.soft.add(tx + R(-1, 1), ty, tz + R(-1, 1), R(-.3, .3), R(.8, 1.6), R(-.3, .3), R(1.5, 2.5), .8, 3, .2, .18, .16, .5, 0, .3);
  }
  /** A cannon firing out of a gun port: a bright flash and a thick gout of smoke blown out sideways (dx, dz). */
  muzzle(x, y, z, dx, dz) {
    for (let i = 0; i < 7; i++) this.glow.add(x, y, z, dx * R(2, 7) + R(-.6, .6), R(-.2, .8), dz * R(2, 7) + R(-.6, .6), R(.08, .18), R(.5, .9), .2, 1, R(.6, .85), .25, 1, 0, 3);
    for (let i = 0; i < 9; i++) this.soft.add(x + dx * R(.2, 1.4), y + R(-.1, .3), z + dz * R(.2, 1.4), dx * R(.8, 2.6) + R(-.3, .3), R(.2, .7), dz * R(.8, 2.6) + R(-.3, .3), R(1.8, 3.2), .6, 2.4, .84, .83, .8, .55, 0, .9);
  }
  /** The Ironclad's cannon (God mode): a flash of cold light, a ring of it round the muzzle, a breath of steam. (dx, dz) = the way it points. */
  pulse(x, y, z, dx, dz) {
    for (let i = 0; i < 6; i++) this.glow.add(x, y, z, dx * R(1, 6), R(-.3, .3), dz * R(1, 6), R(.07, .16), R(.7, 1.15), .2, .4, R(.8, 1), 1.2, 1, 0, 3);
    for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283, s = R(3, 4), c = Math.cos(a) * s; this.glow.add(x, y, z, dz * c + dx, Math.sin(a) * s, -dx * c + dz, R(.14, .22), .26, .06, .35, .85, 1.1, 1, 0, 4); }
    for (let i = 0; i < 4; i++) this.soft.add(x + dx * R(.1, .7), y, z + dz * R(.1, .7), dx * R(.5, 1.6) + R(-.2, .2), R(.3, .8), dz * R(.5, 1.6) + R(-.2, .2), R(.7, 1.2), .3, 1.3, .78, .86, .9, .34, 0, 1);
  }
  /** One unbroken streak from where the bolt was a moment ago to where it is now, with a hot head and a few sparks: as dense at 30 pictures a second as at 120. */
  pulseTrail(p, was) {
    const dx = p.x - was.x, dy = p.y - was.y, dz = p.z - was.z, l = Math.hypot(dx, dy, dz); if (l < .01) return; const n = Math.min(12, Math.ceil(l / .15));
    for (let i = 0; i < n; i++) { const k = (i + 1) / n; this.glow.add(was.x + dx * k, was.y + dy * k, was.z + dz * k, 0, 0, 0, .09 + .07 * k, .36, .04, .16, .62, 1, .5, 0, 0); }
    this.glow.add(p.x, p.y, p.z, 0, 0, 0, .05, .8, .5, .3, .8, 1.1, .8, 0, 0);
    if (Math.random() < l * .8) this.glow.add(p.x, p.y, p.z, R(-.9, .9), R(-.6, .9), R(-.9, .9), R(.2, .4), .1, .03, .6, .95, 1.2, 1, 1, 1);
  }
  /** Its shell bursts at (x, y, z), `h` = the ground there: a ball of light, a ring along the ground, arcs and glowing bits. */
  surge(x, y, z, h) {
    this.glow.add(x, y, z, 0, 0, 0, .16, 3.4, 1.2, .5, .9, 1.2, 1, 0, 0);
    for (let i = 0; i < 16; i++) { const a = R(0, 6.28), s = R(1, 4.5); this.glow.add(x, y, z, Math.cos(a) * s, R(-.5, 3.4), Math.sin(a) * s, R(.2, .42), R(.7, 1.1), .15, .22, R(.6, .85), 1.1, 1, 1, 2.8); }
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, s = R(6, 7.5); this.glow.add(x, h + .2, z, Math.cos(a) * s, R(0, .3), Math.sin(a) * s, R(.22, .32), .45, .1, .3, .8, 1.1, 1, 0, 3.5); }
    for (let i = 0; i < 12; i++) this.glow.add(x, y, z, R(-3.5, 3.5), R(2, 6), R(-3.5, 3.5), R(.4, .8), .13, .04, .7, .97, 1.2, 1, 9, .5);
    for (let i = 0; i < 2; i++) { const a = R(0, 6.28), r = R(1.2, 2.1); this.lightning([[x, y, z], [x + Math.cos(a) * r, h + .1, z + Math.sin(a) * r]], 1); }
    this.dust(x, h, z, 9, 1.8); for (let i = 0; i < 3; i++) this.smoke(x, h + .3, z, .24, .9);
    if (this.hAt) { const Z = this.zones || (this.zones = []); while (Z.length > 24) this.dropZone(Z.shift()); Z.push({ kind: 'scorch', x, z, y: h, r: 1.1, t: 0, burn: 0, life: 18, op: .7, mesh: this.patch(x, z, 1.1, 0x15110c, .7) }); }
  }
  ember(x, y, z) { this.glow.add(x, y, z, R(-.5, .5), R(1, 2.5), R(-.5, .5), R(.8, 1.4), .12, .05, 1, .6, .2, 1, .5, .5); }
  sparks(x, y, z, n = 6) { for (let i = 0; i < n; i++) this.glow.add(x, y, z, R(-2, 2), R(.5, 3), R(-2, 2), R(.15, .35), .14, .04, 1, R(.75, .95), .4, 1, 9, 2); }
  dust(x, y, z, n = 10, spread = 1.5, tint = [.55, .48, .38]) { for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(.5, 1) * spread; this.soft.add(x + Math.cos(a) * .3, y + .2, z + Math.sin(a) * .3, Math.cos(a) * s, R(.2, .9), Math.sin(a) * s, R(1, 2), .6, 2.2, tint[0], tint[1], tint[2], .5, -.1, 1.5); } }
  /** Specks knocked off by a blow: dust, splinters or grit. */
  puff(x, y, z, n = 3, tint = [.5, .42, .32]) { for (let i = 0; i < n; i++) this.soft.add(x + R(-.12, .12), y + R(-.15, .15), z + R(-.12, .12), R(-1, 1), R(.1, 1.1), R(-1, 1), R(.3, .55), R(.12, .2), R(.4, .6), tint[0], tint[1], tint[2], .6, 2, 2); }
  /** Little lights rising around someone: healed, or just trained. */
  glints(x, y, z, n = 5, tint = [1, .85, .4]) { for (let i = 0; i < n; i++) { const a = R(0, 6.28), r = R(.25, .55); this.glow.add(x + Math.cos(a) * r, y + R(.1, .9), z + Math.sin(a) * r, 0, R(.7, 1.4), 0, R(.7, 1.2), .2, .06, tint[0], tint[1], tint[2], .9, -.3, .4); } }
  splash(x, y, z, n = 10) { for (let i = 0; i < n; i++) { const a = R(0, 6.28), s = R(.3, 1.4); this.soft.add(x, y + .05, z, Math.cos(a) * s, R(1.5, 3.2), Math.sin(a) * s, R(.5, .9), .25, .6, .85, .92, .95, .8, 7, .5); } }
  /** Blood & gore setting: a spray of blood from a hit, thrown away from the attacker (dx, dz). */
  blood(x, y, z, dx = 0, dz = 0, n = 6) { for (let i = 0; i < n; i++) { const s = R(.6, 1.8); this.soft.add(x + R(-.1, .1), y + R(-.15, .15), z + R(-.1, .1), dx * s + R(-.7, .7), R(.4, 2.2), dz * s + R(-.7, .7), R(.35, .7), R(.07, .14), R(.03, .08), R(.32, .45), .02, .02, .95, 9, 1.2); } }
  /** Magic: a glowing trail behind the Wizard's bolts (blue) and fireballs (orange). */
  trail(x, y, z, fire) { if (fire) { this.glow.add(x, y, z, R(-.3, .3), R(.2, .8), R(-.3, .3), R(.3, .5), 1.05, .2, 1, R(.45, .62), .12, 1, 0, 2); this.soft.add(x, y, z, 0, R(.3, .6), 0, R(.6, 1), .2, .7, .25, .24, .23, .35, 0, 1); } else { this.glow.add(x, y, z, R(-.2, .2), R(-.2, .2), R(-.2, .2), R(.22, .4), .62, .1, .3, .62, 1, .95, 0, 3); this.glow.add(x, y, z, 0, 0, 0, .12, .34, .2, .9, .97, 1, 1, 0, 0); } }
  /** A fireball bursts: a fiery flash, flames and smoke. */
  blast(x, y, z) { for (let i = 0; i < 26; i++) { const a = R(0, 6.28), s = R(1, 4); this.glow.add(x, y + .4, z, Math.cos(a) * s, R(.5, 3), Math.sin(a) * s, R(.35, .7), 1.1, .3, 1, R(.35, .65), .08, 1, 1.5, 2.5); } for (let i = 0; i < 6; i++) this.smoke(x, y + .3, z, .18, 1.3); for (let i = 0; i < 8; i++) this.fire(x + R(-1.5, 1.5), y, z + R(-1.5, 1.5), 1.2); }
  /** A fireball's shock wave: a ring of fire racing outward along the ground, and burning bits thrown high. */
  ring(x, y, z) { for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283, s = R(7, 9); this.glow.add(x, y + .25, z, Math.cos(a) * s, R(0, .4), Math.sin(a) * s, R(.3, .42), .6, .15, 1, R(.5, .7), .12, 1, 0, 3.5); } for (let i = 0; i < 14; i++) this.glow.add(x, y + .5, z, R(-3, 3), R(4, 9), R(-3, 3), R(.8, 1.4), .22, .06, 1, R(.5, .8), .15, 1, 9, .4); }
  /** Frost Nova: a ring of ice crystals racing outward, frosty mist. */
  frost(x, y, z, r = 5) { for (let i = 0; i < 48; i++) { const a = i / 48 * 6.283 + R(-.05, .05), s = r * R(1.6, 2.2); this.glow.add(x, y + .3, z, Math.cos(a) * s, R(0, .5), Math.sin(a) * s, R(.4, .55), .45, .2, .6, .85, 1, 1, 0, 3); this.soft.add(x + Math.cos(a) * r * .5, y + .2, z + Math.sin(a) * r * .5, Math.cos(a) * 2, R(.1, .4), Math.sin(a) * 2, R(1.2, 2), .5, 2.2, .82, .92, 1, .45, 0, 1.5); } }
  /** Ice on a frozen soldier. */
  ice(x, y, z) { for (let i = 0; i < 4; i++) this.glow.add(x + R(-.35, .35), y + R(.1, 1.7), z + R(-.35, .35), 0, R(-.1, .2), 0, R(.4, .8), .22, .08, .6, .85, 1, .9, 0, 1); }
  /** Chain Lightning: a jagged white-blue arc through the points [[x,y,z],...], fading in a fraction of a second. */
  lightning(pts, small) {
    if (!this.zaps) { this.zaps = []; this.zapMat = new THREE.LineBasicMaterial({ color: 0xbfe4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }); }
    for (let k = 0; k < 2; k++) { // two strands, each a different jagged path
      const v = [];
      for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], n = 7; for (let j = 0; j <= n; j++) { const f = j / n, w = j === 0 || j === n ? 0 : .45; v.push(a[0] + (b[0] - a[0]) * f + R(-w, w), a[1] + (b[1] - a[1]) * f + R(-w, w), a[2] + (b[2] - a[2]) * f + R(-w, w)); } }
      if (!k && !small) for (let i = 0; i < v.length; i += 3) this.glow.add(v[i], v[i + 1], v[i + 2], 0, 0, 0, R(.25, .4), .85, .3, .5, .76, 1, .95, 0, 0); // a glowing core along the bolt (lines are only a pixel wide)
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      const line = new THREE.Line(geo, this.zapMat.clone()); line.frustumCulled = false; this.scene.add(line); this.zaps.push({ line, t: 0, life: .35 + k * .1 });
    }
    if (!small) for (const p of pts.slice(1)) for (let i = 0; i < 5; i++) this.glow.add(p[0], p[1], p[2], R(-2, 2), R(0, 2), R(-2, 2), R(.15, .3), .4, .05, .75, .9, 1, 1, 0, 2);
  }
  /** A patch painted on the ground that follows the terrain (same grid as the land), fading at a ragged edge. `hAt` = heightAt (set by main.js). */
  patch(x, z, r, hex, opacity) {
    const x0 = Math.floor(x - r - 1), z0 = Math.floor(z - r - 1), n = Math.ceil(r * 2 + 3), pos = [], col = [], idx = [], c = new THREE.Color(hex);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const px = x0 + i, pz = z0 + j, d = Math.hypot(px - x, pz - z) + Math.sin(px * 12.9 + pz * 78.2) * .35, a = Math.min(1, Math.max(0, (r - d) / Math.min(1.2, r * .6))), t = .85 + .15 * Math.sin(px * 3.7 + pz * 5.1);
      pos.push(px, this.hAt(px, pz) + .04, pz); col.push(c.r * t, c.g * t, c.b * t, a * a * (3 - 2 * a)); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const p = j * n + i; idx.push(p, p + n, p + n + 1, p, p + n + 1, p + 1); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.renderOrder = 1; this.scene.add(m); return m;
  }
  /** What a spell leaves behind (game.addZone): burning ground with a scorch mark, a frozen patch bristling with ice spikes, or a lightning scorch. */
  zone(z) {
    if (!this.hAt) return; const Z = this.zones || (this.zones = []), y = this.hAt(z.x, z.z);
    while (Z.length > 24) this.dropZone(Z.shift());
    if (z.kind === 'ice') {
      const e = { kind: 'ice', x: z.x, z: z.z, y, r: z.r, t: 0, life: z.life + 1.5, op: .62, mesh: this.patch(z.x, z.z, z.r, 0xcfeaff, .62) };
      const n = 26, geo = new THREE.ConeGeometry(.16, 1, 5).translate(0, .5, 0), sp = e.spikes = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xbfe6ff, emissive: 0x2a5f8a, transparent: true, opacity: .85 }), n), o = new THREE.Object3D();
      e.sp = []; for (let i = 0; i < n; i++) { const a = R(0, 6.28), d = z.r * Math.sqrt(R(.08, 1)), px = z.x + Math.cos(a) * d, pz = z.z + Math.sin(a) * d; e.sp.push([px, this.hAt(px, pz) - .05, pz, R(.5, 1.5), a, R(-.35, .35), R(.7, 1.5)]); }
      sp.frustumCulled = false; this.scene.add(sp); e.o = o; Z.push(e);
    } else {
      const fire = z.kind === 'fire'; Z.push({ kind: z.kind, x: z.x, z: z.z, y, r: z.r, t: 0, burn: fire ? z.life : 0, life: fire ? 40 : 25, op: .8, mesh: this.patch(z.x, z.z, z.r * (fire ? 1.15 : 1), 0x15110c, .8) });
      if (!fire) { this.lightning([[z.x + R(-1.5, 1.5), y + 16, z.z + R(-1.5, 1.5)], [z.x, y + .2, z.z]]); this.sparks(z.x, y + .3, z.z, 8); this.smoke(z.x, y + .2, z.z, .25, .6); } // a bolt from the sky strikes each one
    }
  }
  dropZone(e) { for (const m of [e.mesh, e.spikes]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.material.dispose(); } }
  clearZones() { for (const e of this.zones || []) this.dropZone(e); this.zones = []; this.ruins?.clear(); }
  update(dt) {
    this.soft.update(dt, this.wind); this.glow.update(dt, this.wind); this.flame.update(dt, this.wind); this.pools?.update(dt); this.ruins?.update(dt);
    if (this.zones) for (let i = this.zones.length - 1; i >= 0; i--) {
      const e = this.zones[i]; e.t += dt; if (e.t >= e.life) { this.dropZone(e); this.zones.splice(i, 1); continue; }
      e.mesh.material.opacity = e.op * Math.min(1, e.t * 4, (e.life - e.t) / (e.kind === 'ice' ? 1.5 : 8));
      const spot = () => { const a = R(0, 6.28), d = e.r * Math.sqrt(Math.random()), px = e.x + Math.cos(a) * d, pz = e.z + Math.sin(a) * d; return [px, this.hAt(px, pz), pz]; };
      if (e.kind === 'fire' && e.t < e.burn + 3) { // flames licking through the grass, dying down; then it smoulders
        const k = e.t < e.burn ? 1 - e.t / e.burn * .5 : 0; e.acc = (e.acc || 0) + dt * 110 * k;
        while (e.acc >= 1) { e.acc--; const [px, py, pz] = spot(); this.fire(px, py + .2, pz, R(.9, 1.7)); if (Math.random() < .1) this.ember(px, py + .5, pz); }
        if (Math.random() < dt * 5) { const [px, py, pz] = spot(); this.smoke(px, py + .5, pz, .2, .9); }
      }
      if (e.kind === 'ice') { // spikes shoot up, stand, then melt away; a cold mist hangs over the ice
        const g = Math.min(1, e.t * 5) * Math.min(1, (e.life - e.t) / 1.2), o = e.o;
        e.sp.forEach(([px, py, pz, h, a, lean, w], n) => { o.position.set(px, py, pz); o.rotation.set(lean, a, lean * .6); o.scale.set(w, h * g, w); o.updateMatrix(); e.spikes.setMatrixAt(n, o.matrix); }); e.spikes.instanceMatrix.needsUpdate = true;
        if (Math.random() < dt * 9) { const [px, py, pz] = spot(); this.soft.add(px, py + .2, pz, R(-.2, .2), R(.05, .3), R(-.2, .2), R(1.2, 2), .5, 1.6, .82, .92, 1, .22, 0, .4); if (Math.random() < .4) this.glow.add(px, py + R(.2, 1), pz, 0, R(.1, .4), 0, R(.4, .8), .12, .04, .7, .9, 1, .9, 0, 1); }
      }
    }
    if (this.zaps) for (let i = this.zaps.length - 1; i >= 0; i--) { const z = this.zaps[i]; z.t += dt; z.line.material.opacity = Math.max(0, 1 - z.t / z.life) * (.6 + Math.random() * .4); if (z.t >= z.life) { z.line.removeFromParent(); z.line.geometry.dispose(); z.line.material.dispose(); this.zaps.splice(i, 1); } }
  }
}
