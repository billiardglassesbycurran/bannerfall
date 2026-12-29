// Glowing swings: every blow with a blade leaves an arc of light in the air, exactly where the edge went (AnimBatch.arc in anim.js works the way out
// once for each blow of each kind of soldier, from his own moves). All arcs of a battle are one mesh and one draw call; the shader lets them run along and fade.
// Also the waves of light that roll out over the ground from the heroes' special attacks (Waves: one instanced mesh).
// The unit you play as has a trail of his own that follows his real hand (live.js).
import * as THREE from 'three';

export const STEPS = 22; // pieces along an arc
const MAX = 80, V = (STEPS + 1) * 2, FADE = .2; // arcs at the same time; corners of one; seconds it hangs in the air after the blow
export const SWINGS = { now: null }; // (set by main.js; without it nothing is drawn: tests, tools)
const HOT = new THREE.Color(1, .95, .8), _c = new THREE.Color();
/** A people's colour as light: never darker than this, or blue and green would not glow. */
export const lit = (hex, out = new THREE.Color()) => { out.set(hex); const m = Math.max(out.r, out.g, out.b, .01); out.multiplyScalar(1 / m); const l = out.r * .3 + out.g * .6 + out.b * .1; return out.lerp(HOT, Math.max(.03, .2 - l * .4)); };

export class Swings {
  constructor(scene) {
    const g = this.g = new THREE.BufferGeometry(), A = (k, n) => { const a = new THREE.BufferAttribute(new Float32Array(MAX * V * n), n).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, ix = [];
    this.P = A('position', 3); this.S = A('aS', 4); this.K = A('aK', 4); this.S.array.fill(-99); this.next = 0; this.t = 0; this.last = -9;
    for (let k = 0; k < MAX; k++) for (let i = 0; i < STEPS; i++) { const a = k * V + i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix);
    this.mat = new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aS; attribute vec4 aK; uniform float uT; varying vec2 vU; varying float vH; varying vec4 vK;
        void main() { vU = aS.xy; vH = (uT - aS.z) / aS.w; vK = aK; float over = (uT - aS.z - aS.w) / ${FADE.toFixed(2)}; vK.a *= 1. - smoothstep(0., 1., over); if (vK.a < .004 || vH < 0.) { gl_Position = vec4(2., 2., 2., 1.); return; } gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec2 vU; varying float vH; varying vec4 vK;
        void main() { float x = vH - vU.x; if (x < 0.) discard; float w = mix(.55, .12, min(1., x * 1.25)), a = vK.a * exp(-x * 1.9) * smoothstep(0., .2, vU.x) * (.26 * vU.y * vU.y + .95 * smoothstep(1. - w, 1., vU.y)), core = smoothstep(1. - w * .3, 1., vU.y) * exp(-x * 2.2); // (a crescent: broad behind the blade, a thin line at its tail)
          gl_FragColor = vec4(mix(vK.rgb, vec3(1., .97, .88), core * .75) * (1.15 + core * .7), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * .3); }` });
    this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 5; scene.add(this.m); this.list = [this.m];
  }
  /** way = P: STEPS + 1 pairs of points (inner end, tip) as the figure stands at 0, W: when the blade is there (0..1); (x, y, z), yaw and scale s put it where he is. since = seconds since it began, dur = how long the blow takes. */
  add({ P: path, W }, x, y, z, yaw, s, hex, since, dur, strong) {
    const k = this.next++ % MAX, c = Math.cos(yaw) * s, n = Math.sin(yaw) * s, P = this.P.array, S = this.S.array, K = this.K.array; lit(hex, _c);
    for (let i = 0; i < V; i++) {
      const p = k * V + i, a = path[i * 3], b = path[i * 3 + 1], d = path[i * 3 + 2]; P[p * 3] = x + a * c + d * n; P[p * 3 + 1] = y + b * s; P[p * 3 + 2] = z - a * n + d * c;
      S[p * 4] = W[i >> 1]; S[p * 4 + 1] = i & 1; S[p * 4 + 2] = this.t - since; S[p * 4 + 3] = dur; K[p * 4] = _c.r; K[p * 4 + 1] = _c.g; K[p * 4 + 2] = _c.b; K[p * 4 + 3] = strong;
    }
    for (const a of [this.P, this.S, this.K]) { a.addUpdateRange(k * V * a.itemSize, V * a.itemSize); a.needsUpdate = true; } this.last = Math.max(this.last, this.t + dur + FADE);
  }
  update(dt) { this.t += dt; this.mat.uniforms.uT.value = this.t; this.m.visible = this.t < this.last; if (this.t > 3000) { this.t = 0; this.last = -9; this.S.array.fill(-99); this.S.clearUpdateRanges(); this.S.needsUpdate = true; } } // (small numbers keep the clock exact)
}

const RINGS = 24;
export class Waves {
  constructor(scene) {
    const g = new THREE.InstancedBufferGeometry(), n = 48, p = [], ix = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; for (const [r, y, v] of [[.8, .02, 0], [1, .05, 1], [1.05, .16, 2]]) p.push(Math.cos(a) * r, y, Math.sin(a) * r, v); }
    for (let i = 0; i < n; i++) for (const j of [0, 1]) { const a = i * 3 + j; ix.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    const P = new THREE.InterleavedBuffer(new Float32Array(p), 4); g.setAttribute('position', new THREE.InterleavedBufferAttribute(P, 3, 0)); g.setAttribute('aV', new THREE.InterleavedBufferAttribute(P, 1, 3)); g.setIndex(ix);
    this.W = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); this.K = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 4), 4); g.setAttribute('aW', this.W); g.setAttribute('aK', this.K); g.instanceCount = 0; this.L = [];
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute float aV; attribute vec4 aW; attribute vec4 aK; varying float vV; varying vec4 vK; void main() { vV = aV; vK = aK; gl_Position = projectionMatrix * viewMatrix * vec4(position * vec3(aW.w, min(aW.w, 4.) * .7, aW.w) + aW.xyz, 1.); }',
      fragmentShader: `varying float vV; varying vec4 vK; void main() { float a = (vV < 1. ? vV * vV : (2. - vV) * (2. - vV)) * vK.a, core = smoothstep(.75, 1., 1. - abs(vV - 1.));
        gl_FragColor = vec4(mix(vK.rgb, vec3(1.), core * .6) * (1. + core), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor = vec4(gl_FragColor.rgb * a, a * .35); }` }));
    this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 5; scene.add(this.m); this.list = [this.m];
  }
  /** A ring of light that rolls out from (x, z) to r metres. */
  add(x, y, z, r, hex, secs = .55, strong = 1) { if (this.L.length >= RINGS) this.L.shift(); this.L.push({ x, y: y + .12, z, r, c: lit(hex), t: 0, secs, strong }); }
  update(dt) {
    const L = this.L; for (let i = L.length - 1; i >= 0; i--) if ((L[i].t += dt) >= L[i].secs) L.splice(i, 1); this.m.visible = L.length > 0; this.m.geometry.instanceCount = L.length; if (!L.length) return;
    L.forEach((w, i) => { const k = w.t / w.secs, out = 1 - (1 - k) ** 2.4; this.W.setXYZW(i, w.x, w.y, w.z, w.r * (.15 + .85 * out)); this.K.setXYZW(i, w.c.r, w.c.g, w.c.b, w.strong * (1 - k * k)); }); this.W.needsUpdate = this.K.needsUpdate = true;
  }
}
