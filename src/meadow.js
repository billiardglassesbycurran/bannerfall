// The meadow at your feet: in hero view (and when you zoom right in) the ground near the camera is covered with thousands of single
// blades of grass. They stand in 2 m squares; the squares in view are handed to the graphics card with one of three levels of detail, so it
// is three draw calls. The card does the rest: each blade finds its height, its colour (the very colour of the ground it stands on, so
// the carpet has no edge) and whether anything grows there from three small pictures of the land. Waves of wind run through it, and it
// bends away from feet. The further away, the fewer, wider and shorter the blades; at the end of its reach it has melted into the ground.
import * as THREE from 'three';
import { U } from './geo.js';
import { mulberry32, clamp, hash2, smooth } from './util.js';
import { sees } from './scenery.js';

const G = 2, FEET = 6; // side of a square in metres; how many walkers at once press the grass down
const LEVELS = [[1, 1], [.5, 0], [.16, 0]], L1 = .22, L2 = .45; // share of the blades that is left, and whether they are curved; from which part of the reach on
const ALL = new THREE.Sphere(new THREE.Vector3(128, 0, 128), 400);

/** One square full of blades. The first ones are the last to vanish: a coarser level simply leaves out the rest, and nobody sees the change. */
function square(n, share, curved) {
  const r = mulberry32(77), pos = [], at = [], idx = [], clumps = Array.from({ length: Math.ceil(n / 9) }, () => [r() * G, r() * G, .7 + r() * .6]);
  for (let i = 0; i < n; i++) {
    const c = clumps[i % clumps.length], a = r() * 6.283, d = Math.sqrt(r()) * .24, k = i / n, flower = r() < .03;
    const x = clamp(c[0] + Math.cos(a) * d, 0, G), z = clamp(c[1] + Math.sin(a) * d, 0, G), h = (flower ? .3 : .17 + r() * .2) * c[2], q = r();
    const far = k < LEVELS[2][0] ? .55 + .45 * q : k < LEVELS[1][0] ? L1 + .03 + (L2 - L1 - .03) * q : .1 + (L1 - .1) * q, rnd = r();
    if (k >= share) continue; // (every level draws the same numbers, so its blades stand where they stood)
    const put = (side, t) => { pos.push(side, t, rnd + (flower ? 1 : 0)); at.push(x, z, h, far); return pos.length / 3 - 1; };
    if (flower) { const s = put(-.35, 0), e = put(.35, 0), m = put(0, .9); idx.push(s, e, m); if (curved) { const O = put(0, 1), R = Array.from({ length: 10 }, (_, k) => { const a = k * .6283, l = k & 1 ? .78 : 1.2; return put(Math.sin(a) * l, 1 + Math.cos(a) * l * .055); }); R.forEach((p, k) => idx.push(O, p, R[(k + 1) % 10])); } else { const A = put(-1, 1), B = put(0, .93), C = put(1, 1), D = put(0, 1.07); idx.push(A, B, C, A, C, D); } } // a stalk and a small head with five petals
    else if (curved) { const A = put(-1, 0), B = put(1, 0), C = put(-.8, .5), D = put(.8, .5), E = put(0, 1); idx.push(A, B, D, A, D, C, C, D, E); }
    else idx.push(put(-1, 0), put(1, 0), put(0, 1));
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(at, 4)); g.setIndex(idx); g.instanceCount = 0; g.boundingSphere = ALL; return g;
}

const VERT = HN => `
  vec2 bq = aB.xy; if (aCell.z > 2.5) bq = vec2(bq.y, ${G}.0 - bq.x); else if (aCell.z > 1.5) bq = ${G}.0 - bq; else if (aCell.z > 0.5) bq = vec2(${G}.0 - bq.y, bq.x);
  vec2 bw = aCell.xy + bq, buv = (bw + 0.5) / ${HN}.0;
  vec4 grow = textureLod(tGrow, buv, 0.0); vec3 land = textureLod(tLand, buv, 0.0).rgb;
  float isF = step(1.0, position.z), rnd = position.z - isF, t = position.y, r2 = fract(rnd * 7.31), r3 = fract(rnd * 53.7);
  vec3 eye = vec3(bw.x, land.x, bw.y) - cameraPosition; float bd = length(eye.xz), far = aB.w * uReach;
  float thick = textureLod(tCloud, bw * 0.047, 0.0).r; // taller and shorter patches
  float keep = (1.0 - smoothstep(far * 0.72, far, bd)) * smoothstep(rnd * 0.85, rnd * 0.85 + 0.15, grow.a);
  float bloom = smoothstep(0.52, 0.62, textureLod(tCloud, bw.yx * 0.031 + 0.6, 0.0).r); keep *= mix(1.0, bloom, isF);
  if (fowOn > 0.5) { vec4 seen = textureLod(fowMap, (bw + 0.5) / 256.0, 0.0); keep *= max(fowK.y, smoothstep(0.5, 0.95, mix(seen.b, seen.r, fowK.x))); } // (none on land nobody has seen yet, nor beyond the edge of the world: that is a drawing on a map, see fow.js)
  keep *= 1.0 - smoothstep(0.2, 0.6, fowRim(bw));
  keep *= uGrow; float bh = aB.z * mix(0.6, 1.5, smoothstep(0.25, 0.8, thick)) * keep;
  vec2 wind = vec2(0.83, 0.56); float gust = smoothstep(0.38, 0.78, textureLod(tCloud, bw * 0.017 - wind * uTime * 0.045, 0.0).r);
  float an = rnd * 40.0; vec2 bend = vec2(cos(an), sin(an)) * (0.1 + 0.42 * r2) + wind * (0.1 + 0.75 * gust) + vec2(sin(uTime * 2.7 + an), cos(uTime * 2.3 + an)) * (0.04 + 0.06 * gust);
  for (int i = 0; i < ${FEET}; i++) { vec2 v = bw - uFeet[i].xy; float l = length(v), k = 1.0 - smoothstep(uFeet[i].z * 0.35, uFeet[i].z, l); bend = mix(bend, v / max(l, 0.05) * 1.5, k); bh *= 1.0 - 0.45 * k; }
  vec2 to = eye.xz / max(bd, 0.01), across = vec2(-to.y, to.x); float turn = (r3 - 0.5) * 1.4; across = across * cos(turn) + to * sin(turn); // it shows you its flat side, more or less
  float px = uPx * length(eye), half_ = max(0.009 + 0.008 * r2, px * 0.6) * (1.0 + 1.3 * smoothstep(0.1, 0.7, bd / uReach));
  float wide = isF > 0.5 ? (t < 0.92 ? 0.004 : max(0.02, px)) : half_ * (1.0 - t * t); if (keep < 0.02) wide = 0.0;
  vec2 lean = bend * bh * t * t; float rise = bh * t * (1.0 - 0.28 * min(1.0, dot(bend, bend)) * t);
  if (isF > 0.5 && t > 0.92) rise = bh * (1.0 - 0.28 * min(1.0, dot(bend, bend))) + (t - 1.0) * 0.3;
  vec3 bPos = vec3(bw.x + lean.x + across.x * position.x * wide, land.x - 0.02 + rise, bw.y + lean.y + across.y * position.x * wide);
  // the colour of the ground here, worked out as in buildTerrain (world.js)
  vec2 q2 = vec2(bw.y, -bw.x); vec3 soil = textureLod(tG, bw * 0.13, 5.0).rgb * vec3(0.72, 0.96, 0.6);
  soil *= mix(vec3(0.86, 1.0, 0.82), vec3(1.14, 1.06, 0.74), smoothstep(0.25, 0.75, textureLod(tCloud, q2 * 0.0042 + 0.31, 0.0).r)) * grow.rgb * ${(1.6 * 1.4).toFixed(2)};
  soil *= 1.0 - 0.3 * smoothstep(0.5, 0.75, textureLod(tCloud, bw * 0.0075 + vec2(uTime * 0.0035, uTime * 0.0018) * 0.9, 0.0).r);
  float near = 1.0 - smoothstep(0.2, 0.75, bd / uReach), glow = pow(max(dot(normalize(eye), uSun), 0.0), 3.0) * t; // sunlight shines through the tips when you look towards it
  vec3 tip = mix(soil * vec3(1.2, 1.3, 0.95), soil * vec3(1.9, 1.5, 0.8), step(0.9, r3) * 0.8) * (0.8 + 0.6 * r2) * (1.0 + 0.35 * gust);
  vBlade = mix(soil, mix(soil * 0.38, tip * 1.35, t), 0.35 + 0.65 * near) * (1.0 + 0.9 * glow);
  if (isF > 0.5 && t > 0.92) { float w4 = fract(sin(dot(floor(bw * 0.11), vec2(12.99, 78.23))) * 43758.5) * 4.0; vBlade = (w4 < 1.0 ? vec3(0.62, 0.6, 0.5) : w4 < 2.0 ? vec3(0.62, 0.42, 0.03) : w4 < 3.0 ? vec3(0.26, 0.12, 0.42) : vec3(0.5, 0.1, 0.12)) * (0.8 + 0.4 * r2); if (abs(position.x) + abs(t - 1.0) < 0.001) vBlade = w4 < 1.0 || w4 >= 2.0 ? vec3(0.7, 0.42, 0.04) : vec3(0.42, 0.2, 0.02); }
  vec3 objectNormal = normalize(vec3(land.y, 1.0, land.z));`;

export class Meadow {
  /** perM2: blades on a square metre; reach: how far from the camera they go (metres); ground: the terrain mesh (its corners know what grows where); tex: its grass picture. */
  constructor(scene, perM2, reach, ground, hgt, WL, tex, clouds, sun) {
    const HN = Math.round(Math.sqrt(hgt.length)), a = ground.geometry.attributes, tint = a.color.array, mix = a.splat.array, wood = a.forest?.array, land = new Uint16Array(HN * HN * 4), px = this.px = new Uint8Array(HN * HN * 4), half = THREE.DataUtils.toHalfFloat;
    this.HN = HN; this.hgt = hgt; this.full = reach; this.reach = 0; this.base = new Uint8Array(HN * HN); this.sig = 0;
    for (let k = 0; k < HN * HN; k++) {
      const i = k % HN, j = k / HN | 0, h = hgt[k], at = (x, z) => hgt[clamp(z, 0, HN - 1) * HN + clamp(x, 0, HN - 1)];
      land[k * 4] = half(h); land[k * 4 + 1] = half((at(i - 1, j) - at(i + 1, j)) / 2); land[k * 4 + 2] = half((at(i, j - 1) - at(i, j + 1)) / 2);
      for (let c = 0; c < 3; c++) px[k * 4 + c] = clamp(tint[k * 3 + c] / 1.6, 0, 1) * 255;
      this.base[k] = px[k * 4 + 3] = smooth(clamp((mix[k * 4] - .3) / .4, 0, 1)) * (1 - .85 * (wood ? wood[k] : 0)) * smooth(clamp((h - WL - .45) / .4, 0, 1)) * 255;
    }
    const pic = (data, type) => { const t = new THREE.DataTexture(data, HN, HN, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.tGrow = pic(px, THREE.UnsignedByteType); this.bare();
    const u = this.u = { tLand: { value: pic(land, THREE.HalfFloatType) }, tGrow: { value: this.tGrow }, tG: { value: tex }, tCloud: clouds, uTime: U.time, uReach: { value: 1 }, uGrow: { value: 1 }, uPx: { value: .001 }, uSun: sun, uFeet: { value: Array.from({ length: FEET }, () => new THREE.Vector4(-99, -99, .1, 0)) } };
    const mat = this.mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }); mat.forceSinglePass = true; mat.defines = { ...mat.defines, FOW_RIM: '0.0' };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = `attribute vec4 aB; attribute vec3 aCell; uniform sampler2D tLand, tGrow, tG, tCloud; uniform float uTime, uReach, uGrow, uPx; uniform vec3 uSun; uniform vec4 uFeet[${FEET}]; varying vec3 vBlade;\n` + sh.vertexShader.replace('#include <beginnormal_vertex>', VERT(HN)).replace('#include <begin_vertex>', 'vec3 transformed = bPos;');
      // lit like the ground it stands on (its normal is the ground's, whichever side you see), but without the ground's faint gloss: seen edge-on that would turn it grey
      sh.fragmentShader = 'varying vec3 vBlade;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = vBlade;').replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/\*= faceDirection;/g, '*= 1.0;'))
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.specularColor = vec3(0.0); material.specularF90 = 0.0;');
    };
    mat.customProgramCacheKey = () => 'meadow';
    this.sets = LEVELS.map(([share, curved]) => {
      const geo = square(Math.round(perM2 * G * G), share, curved), cells = new THREE.InstancedBufferAttribute(new Float32Array(900 * 3), 3).setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aCell', cells);
      const m = new THREE.Mesh(geo, mat); m.name = 'meadow'; m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.visible = false; m.layers.set(1); scene.add(m); return { m, geo, cells, a: cells.array, n: 0 };
    });
  }
  /** Which squares have anything growing in them at all. */
  bare() {
    const n = this.n = (this.HN - 1) / G, any = this.any = new Uint8Array(n * n), p = this.px, H = this.HN;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let z = 0; z <= G && !any[j * n + i]; z++) for (let x = 0; x <= G; x++) if (p[((j * G + z) * H + i * G + x) * 4 + 3] > 8) { any[j * n + i] = 1; break; }
  }
  /** Nothing grows where a building stands, nor in the yard of a Town Hall or Castle. */
  stamp(blds) {
    let sig = 7; for (const b of blds) if (b.alive) sig = (Math.imul(sig, 31) + b.id) | 0; if (sig === this.sig) return; this.sig = sig;
    const p = this.px, H = this.HN; for (let k = 0; k < this.base.length; k++) p[k * 4 + 3] = this.base[k];
    for (const b of blds) {
      if (!b.alive) continue; const R = b.type === 'hall' || b.type === 'castle' ? 3 : 1, s = b.size;
      for (let z = Math.max(0, b.cz - R); z <= Math.min(H - 1, b.cz + s + R); z++) for (let x = Math.max(0, b.cx - R); x <= Math.min(H - 1, b.cx + s + R); x++) {
        const d = Math.hypot(Math.max(b.cx - x, 0, x - b.cx - s), Math.max(b.cz - z, 0, z - b.cz - s)), k = (z * H + x) * 4 + 3; p[k] = Math.min(p[k], clamp((d - (R > 1 ? 1 : 0)) / (R > 1 ? 1.6 : 1), 0, 1) * 255);
      }
    }
    this.tGrow.needsUpdate = true; this.bare();
  }
  /** Every frame, after cullScenery. share: how much of the reach is wanted (0 = none); grow: how far the blades have come out of the ground (0..1); px: pixels per metre at 1 m; g: the match, at: where feet press the grass down. */
  update(camera, share, grow, px, dt, g, at) {
    const want = this.full * share; this.reach += clamp(want - this.reach, -this.full * dt * 3, this.full * dt * 2); const F = this.reach;
    if (F < 2 || grow <= 0) { for (const s of this.sets) s.m.visible = false; return; }
    if (g) this.stamp(g.blds); this.u.uReach.value = F; this.u.uGrow.value = grow; this.u.uPx.value = 1 / px;
    const { x, z } = camera.position, n = this.n, H = this.HN; for (const s of this.sets) s.n = 0;
    for (let j = Math.max(0, Math.floor((z - F) / G)); j <= Math.min(n - 1, Math.floor((z + F) / G)); j++) for (let i = Math.max(0, Math.floor((x - F) / G)); i <= Math.min(n - 1, Math.floor((x + F) / G)); i++) {
      if (!this.any[j * n + i]) continue; const cx = (i + .5) * G, cz = (j + .5) * G, d = Math.max(0, Math.hypot(cx - x, cz - z) - G * .71) / F; if (d >= 1 || !sees(cx, this.hgt[(j * G + 1) * H + i * G + 1], cz, G * .71 + .5)) continue;
      const s = this.sets[d < L1 ? 0 : d < L2 ? 1 : 2]; if (s.n * 3 >= s.a.length) continue; const o = s.n++ * 3; s.a[o] = i * G; s.a[o + 1] = j * G; s.a[o + 2] = hash2(i, j) * 4 | 0;
    }
    for (const s of this.sets) { s.geo.instanceCount = s.n; s.m.visible = s.n > 0; if (s.n) { s.cells.clearUpdateRanges(); s.cells.addUpdateRange(0, s.n * 3); s.cells.needsUpdate = true; } }
    const feet = this.u.uFeet.value, near = []; g?.unitsNear(at.x, at.z, 9, u => { if (u.alive && !u.d.fly && !u.d.ship && !u.onShip) near.push([Math.hypot(u.x - at.x, u.z - at.z), u]); }); near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < FEET; i++) { const u = near[i]?.[1]; if (u) feet[i].set(u.x, u.z, u.d.cls === 'siege' ? 1.5 : u.d.horse ? 1.1 : .6, 0); else feet[i].x = -99; }
  }
}
