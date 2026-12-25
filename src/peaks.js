// The mountains round the edge of the world: three ranges, one behind the other, each paler than the one before.
// One mesh and one draw call. They are lit and hazed by the sky's own colours, so they follow the time of day and the weather.
import * as THREE from 'three';

const TAU = Math.PI * 2, ROWS = 10;
//             distance, height, pieces, how much haze lies in front of it
const RANGES = [[175, 30, 150, .2], [225, 66, 180, .32], [290, 124, 200, .44]];

/** size = width of the map; sky = the shared sky colours (world.js SKY); random = a seeded random function. */
export function buildPeaks(scene, size, sky, random) {
  const pos = [], info = [], idx = [];
  for (const [r0, H, seg, haze] of RANGES) {
    const R = r0 + size / 2 - 64, first = pos.length / 3; // (the ranges stay just outside the map)
    const big = [[3, 1], [5, .85], [9, .6], [17, .34], [31, .2], [57, .1]].map(([f, k]) => [f, k, random() * TAU]), p1 = random() * TAU, p2 = random() * TAU, all = big.reduce((s, b) => s + b[1], 0);
    const crest = a => big.reduce((s, [f, k, ph]) => s + k * (1 - Math.abs(Math.sin(a * f / 2 + ph))), 0) / all; // pointed tops of all sizes
    for (let j = 0; j <= seg; j++) for (let i = 0, a = (j % seg) / seg * TAU, top = .12 + 1.25 * crest(a) ** 1.25; i <= ROWS; i++) {
      const t = i / ROWS, rib = (1 - Math.abs(Math.sin(a * 21 + p1 + t * 1.7))) * .65 + (1 - Math.abs(Math.sin(a * 53 + p2 - t * 2.6))) * .35; // spurs running down from the crest
      const y = -8 + H * top * t ** 1.2 + (rib - .5) * H * .1 * Math.sin(t * Math.PI), rad = R + 26 * t * (H / 60) - rib * H * .28 * Math.sin(Math.min(1, t * 1.25) * Math.PI);
      pos.push(Math.cos(a) * rad, y, Math.sin(a) * rad); info.push(t, haze, y / H);
      if (j < seg && i < ROWS) { const n = first + j * (ROWS + 1) + i, m = n + ROWS + 1; idx.push(n, n + 1, m, m, n + 1, m + 1); }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { top: sky.top, mid: sky.mid, bot: sky.bot, sun: sky.sun, glow: sky.glow, dim: sky.dim },
    vertexShader: 'attribute vec3 info; varying vec3 vI, vN, vP; void main() { vI = info; vN = normal; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, bot, sun, glow; uniform float dim; varying vec3 vI, vN, vP;
      float h2(vec2 p) { p = fract(p * vec2(0.3183, 0.3678)) * 19.19; return fract((p.x + p.y) * p.x * p.y); }
      float ns(vec2 x) { vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec3 n = normalize(vN); if (dot(n.xz, vP.xz) > 0.0) n = -n; // (towards the middle of the map)
        float a = atan(vP.z, vP.x) * 60.0, k = ns(vec2(a * 0.7, vP.y * 0.22)) * 0.6 + ns(vec2(a * 2.3, vP.y * 0.6)) * 0.4;
        float day = clamp(dot(mid, vec3(0.55)) + 0.05, 0.06, 1.0), lit = max(dot(n, sun), 0.0);
        vec3 col = mix(vec3(0.075, 0.11, 0.065), mix(vec3(0.16, 0.15, 0.15), vec3(0.24, 0.225, 0.21), k), smoothstep(0.12, 0.34, vI.z + (k - 0.5) * 0.22)); // woods below, bare rock above
        float snow = smoothstep(0.5, 0.62, vI.z + (k - 0.5) * 0.34 + (n.y - 0.45) * 0.3), rib = ns(vec2(a * 2.6 + vP.y * 0.16, vP.y * 0.09)) * 0.65 + k * 0.35;
        snow *= 1.0 - 0.85 * smoothstep(0.5, 0.66, rib); col = mix(col, vec3(0.8, 0.85, 0.92) * (0.86 + 0.28 * k), snow); // (snow does not hold on the steep ribs: without them a peak in the shade was one flat shape, as blue as the sky)
        col *= (mid * (0.55 + 0.3 * n.y) + vec3(0.06)) + glow * vec3(1.0, 0.95, 0.86) * lit * 1.5 * dim * day;
        vec3 air = mix(bot, mid, clamp(vI.z * 1.3, 0.0, 1.0)); col = mix(col, air, clamp(vI.y + (1.0 - vI.x) * 0.34, 0.0, 0.97)); // the valleys between them fill with haze
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(g, mat); m.position.set(size / 2, 0, size / 2); m.frustumCulled = false; m.matrixAutoUpdate = false; m.updateMatrix(); scene.add(m); return m;
}
