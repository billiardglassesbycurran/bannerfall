// The rooms you step into in hero view: one for each kind of building, in the style of each people. A room is a small world of its own
// (its own scene), so no grass, rain, fog or sunlight of the land outside can leak in, and nothing outside has to be drawn meanwhile.
// - Kit collects thousands of simple pieces (boxes, turned shapes, cloth) into one mesh, with a material number at every corner.
// - One shader (WALLS) paints all of it: boards, stone, plaster, mosaic, carpets, metal; it also does all the light: up to eight fires and
//   candles that flicker, daylight from the door and the windows, sun patches on the floor, dark corners. Those lights are numbers for
//   this shader only, never lights of the scene: adding a real light would have every shader of the game built again, a long freeze.
// - Flames, candle glow, sunbeams and dust are one see-through mesh (GLOW), moved by its shader.
// The room is often a little larger than the house looks from outside; the hero's place on the map stays within the building's walls.
import * as THREE from 'three';
import { U, M } from './geo.js';
import { A } from './assets.js';
import { TEAM } from './models.js';
import { SKY } from './world.js';
import { ANIM, AnimBatch } from './anim.js';
import { FOW } from './fow.js';
import { tileFbm } from './textures.js';
import { mulberry32, clamp } from './util.js';
import { Kit, furnish, sizeOf } from './furnish.js';

export const ENTERABLE = { castle: 'Castle', mill: 'Mill', market: 'Market', temple: 'Temple', hall: 'Town Hall', house: 'House', barracks: 'Barracks', range: 'Archery Range', stable: 'Stable', smith: 'Blacksmith', store: 'Storehouse', workshop: 'Siege Workshop', tower: 'Watchtower' };

const NL = 8, NW = 6; // lights and sunny openings the shader knows
let noise = null; /** Two soft clouds of noise in one small picture that repeats: broad (red), fine (green). */
function noiseTex() {
  if (noise) return noise; const n = 128, a = tileFbm(n, 4, 5, 301), b = tileFbm(n, 16, 3, 302), d = new Uint8Array(n * n * 4);
  const wide = f => { let lo = 1, hi = 0; for (const v of f) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return v => (v - lo) / (hi - lo) * 255; }, ka = wide(a), kb = wide(b);
  for (let i = 0; i < n * n; i++) { d[i * 4] = ka(a[i]); d[i * 4 + 1] = kb(b[i]); d[i * 4 + 3] = 255; }
  noise = new THREE.DataTexture(d, n, n); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.anisotropy = 4; noise.needsUpdate = true; return noise;
}
const white = () => { const t = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1); t.needsUpdate = true; return t; };

const VERT = `
#include <common>
#include <shadowmap_pars_vertex>
attribute vec3 aC; attribute float aT; flat varying float vT; varying vec3 vP, vN, vC; varying vec2 vU;
void main() {
  vT = aT; vP = position; vN = normal; vC = aC; vU = uv;
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
}`;
const FRAG = `
#include <common>
#include <packing>
#include <bsdfs>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
flat varying float vT; varying vec3 vP, vN, vC; varying vec2 vU;
uniform sampler2D tN, tWall, tPlaster, tThatch, tDirt, tCob, tOcc, tOut;
uniform vec3 uEye, uBox, uLo, uHi, uKd, uKc, uSd, uSun, uTeam, uTrim, uDay, uSkyA, uSkyB, uGnd; uniform float uT, uRound, uOut, uNight;
uniform vec4 uLp[${NL}]; uniform vec3 uLc[${NL}]; uniform vec4 uSw[${NW}]; uniform float uSk[${NW}];
float n1(vec2 p) { return texture2D(tN, p).r; } float n2(vec2 p) { return texture2D(tN, p).g; }
float hs(float n) { return fract(sin(n * 91.17 + 1.7) * 43758.5453); } float hs2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec3 ph(vec3 t, vec3 avg) { const vec3 L = vec3(0.3, 0.59, 0.11); return clamp(mix(vec3(dot(t, L) / dot(avg, L)), t / avg, 0.35), 0.12, 2.6); } // a photo as shade only: the colour is the piece's own
// a gap or line at distance d (metres) from this spot, w wide; soft where it is thinner than a pixel
float gap(float d, float w, float f) { return mix(1.0, smoothstep(w * 0.4, w + f, d), clamp(w * 2.6 / (f + 0.0001), 0.0, 1.0)); }
void grain(inout vec3 c, inout float h, vec2 q) { // wood: long fibres, darker rings, now and then a knot
  float a = n1(q * vec2(0.19, 1.1)), f = n2(q * vec2(0.3, 4.6)), r = 0.5 + 0.5 * sin(q.y * 46.0 + a * 17.0); float kn = smoothstep(0.80, 0.93, n1(q * vec2(0.7, 1.9) + 0.37));
  c *= (0.62 + 0.5 * a + 0.34 * (f - 0.5) - 0.13 * r * r) * (1.0 - 0.5 * kn) * 1.12; h += (f * 0.5 + r * 0.25) * 0.0022;
}
vec3 leaded(vec2 a) { // coloured glass: small lozenges held by lead
  vec2 q = vec2(a.x + a.y * 0.62, a.x - a.y * 0.62) / 0.17, i = floor(q), e = abs(fract(q) - 0.5); float r = hs2(i), d = length(a);
  vec3 c = r < 0.24 ? vec3(0.9, 0.09, 0.05) : r < 0.5 ? vec3(0.06, 0.2, 0.95) : r < 0.68 ? vec3(1.0, 0.62, 0.08) : r < 0.82 ? vec3(0.07, 0.6, 0.2) : vec3(0.95, 0.9, 0.75);
  c = mix(c, vec3(1.0, 0.72, 0.2), smoothstep(0.02, 0.0, abs(d - 0.21))); return c * (1.0 - smoothstep(0.42, 0.47, max(e.x, e.y)));
}
vec3 outside(vec3 d) { // the world beyond the door, as a picture (Medium and up) or simply sky, trees and ground
  float el = d.y / length(d.xz), az = atan(d.x, d.z);
  if (uOut > 0.5 && d.z > 0.2) { vec2 q = 0.5 + 0.5 * vec2(-d.x / d.z / 1.05, d.y / d.z / 0.72); if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) return texture2D(tOut, q).rgb * uOut; }
  float tree = 0.05 + 0.07 * n1(vec2(az * 0.35, 0.2)) + 0.05 * n2(vec2(az * 0.9, 0.6)); vec3 g = uGnd * (0.55 + 0.9 * n1(d.xz / max(0.02, abs(d.y)) * 0.05)); g = mix(g, uGnd * 0.45 + uSkyB * 0.12, smoothstep(-0.10, 0.0, el));
  return mix(mix(g, uGnd * 0.3 + uSkyB * 0.10, smoothstep(-0.004, 0.0, el)), mix(uSkyB, uSkyA, smoothstep(0.0, 0.7, el)), smoothstep(tree - 0.012, tree + 0.012, el));
}
/** Which sunlight reaches this spot: look back along the ray and see whether it comes through one of the openings. */
vec3 sunAt(vec3 P) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${NW}; i++) {
    float k = uSk[i]; if (k < 0.0) continue; bool fr = k > 0.5; float t = fr ? (uBox.z - P.z) / uSd.z : (sign(uSd.x) * uBox.x - P.x) / uSd.x; if (t < 0.0) continue;
    vec3 q = P + uSd * t; vec2 a = vec2(fr ? q.x : q.z, q.y) - uSw[i].xy, b = uSw[i].zw; float e = 0.012 + 0.03 * t; vec2 m = smoothstep(b + e, b - e, abs(a)); float v = m.x * m.y; if (v < 0.003) continue;
    float w = fract(k) * 4.0; // what is in the opening: 0 nothing, 1 bars, 2 coloured glass, 3 fine lattice
    if (w > 2.5) { vec2 g = abs(fract(a / 0.16) - 0.5) * 0.16; float l = 0.02; v *= mix(0.62, smoothstep(l - e * 0.5, l + e * 0.5, min(0.08 - g.x, 0.08 - g.y) + 0.0), 0.8); s += vec3(v); }
    else if (w > 1.5) s += v * mix(leaded(a), vec3(0.8, 0.6, 0.5), clamp(e * 3.0, 0.0, 0.75)) * 1.7; else if (w > 0.5) { float g = min(abs(a.x), abs(a.y - b.y * 0.1)); s += vec3(v * smoothstep(0.02 - e * 0.4, 0.03 + e * 0.6, g)); } else s += vec3(v);
  }
  return s;
}
vec3 bump(vec3 N, float h) { vec3 dx = dFdx(vP), dy = dFdy(vP), r1 = cross(dy, N), r2 = cross(N, dx); float d = dot(dx, r1); vec3 n = abs(d) * N - sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); float l = length(n); return l > 1e-12 ? n / l : N; }
void main() {
  float slot = floor(vT / 32.0 + 0.001), id = vT - slot * 32.0; vec3 P = vP, N = normalize(vN + vec3(0.0, 1e-5, 0.0)), V = normalize(uEye - P), c = vC, em = vec3(0.0); if (!gl_FrontFacing) N = -N;
  float h = 0.0, gl = 0.02, sh = 14.0, metal = 0.0, fw = max(fwidth(vU.x), fwidth(vU.y)), ao = 1.0;
  if (id > 22.5) { c *= (0.78 + 0.3 * n1(vU * 0.37)) * (0.86 + 0.28 * n2(vU * 1.3)); h = n2(vU * 1.6) * 0.004; gl = 0.0; }                                   // felt
  else if (id < 0.5) { c *= 0.84 + 0.32 * n1(vU * 0.8); }                                                                                   // paint, clay, wax, food
  else if (id < 1.5) {                                                                                                                  // dressed stone: rows of blocks, each its own shade
    vec2 q = vU + (vec2(n2(vU * 0.35), n2(vU * 0.35 + 0.5)) - 0.5) * 0.018; float r = floor(q.y / 0.33), x = q.x + hs(r) * 3.0, w = 0.5 + 0.3 * hs(r + 9.0), k = floor(x / w); vec2 e = vec2(fract(x / w) * w, fract(q.y / 0.33) * 0.33); e = min(e, vec2(w, 0.33) - e);
    float s = gap(min(e.x, e.y), 0.013, fw), t = hs2(vec2(k, r)); vec3 f = ph(texture2D(tCob, vU * 0.7 + t).rgb, vec3(0.202, 0.161, 0.091)); c *= mix(vec3(1.0), f, 0.3) * (0.74 + 0.4 * t) * (0.74 + 0.5 * n1(vU * 0.23 + t * 3.0)) * mix(0.42, 1.0, s) * vec3(1.02, 1.0, 0.94 + 0.1 * t); h = s * 0.012 + (n2(vU * 0.9 + t) + n1(vU * 1.9)) * 0.007; gl = 0.03;
  }
  else if (id < 2.5) { c *= mix(vec3(1.0), ph(texture2D(tPlaster, vU * 0.35).rgb, vec3(0.17, 0.102, 0.045)), 0.55) * (0.78 + 0.42 * n1(vU * 0.13)); c *= mix(0.72, 1.0, smoothstep(0.0, 0.9, P.y + 0.3 * n1(vU * 0.4))); h = n2(vU * 0.7) * 0.004; } // plaster, grubby near the floor
  else if (id < 3.5) { grain(c, h, vU); gl = 0.05; }                                                                                   // beams and furniture
  else if (id < 4.5) {                                                                                                                  // boards: u along them (metres), v counts the boards
    float b = floor(vU.y), e = fract(vU.y), bw = 0.2, L = 2.3, ju = vU.x + hs(b) * L, j = floor(ju / L), je = fract(ju / L) * L, s = gap(min(e, 1.0 - e) * bw, 0.006, fw * 0.5) * gap(min(je, L - je), 0.005, fw * 0.5);
    c *= 0.74 + 0.5 * hs(b * 7.3 + j * 13.1); grain(c, h, vec2(vU.x + b * 3.7, e * bw + b * 0.37)); c *= mix(0.2, 1.0, s); h += s * 0.004; gl = 0.06; sh = 22.0;
    vec2 nl = vec2(min(je, L - je) - 0.05, abs(abs(e - 0.5) * bw - 0.055)); c *= mix(0.45, 1.0, smoothstep(0.005, 0.009, length(nl)));
  }
  else if (id < 5.5) { float w = sin(vU.x * 900.0) * sin(vU.y * 900.0); c *= (0.86 + 0.28 * n1(vU * 0.6)) * (1.0 + 0.08 * w * clamp(1.0 - fw * 300.0, 0.0, 1.0)); gl = 0.0; } // cloth
  else if (id < 6.5) { metal = 1.0; gl = 0.75; sh = 34.0; c *= 0.75 + 0.5 * n2(vU * 1.7); }                                             // metal
  else if (id < 7.5) { em = c * 3.4 * mix(0.3, 1.0, pow(max(dot(N, V), 0.0), 1.5)); c *= 0.4; }                                                                                   // glows by itself
  else if (id < 8.5) { c *= ph(texture2D(tThatch, vU * 0.6).rgb, vec3(0.351, 0.254, 0.149)); gl = 0.0; h = n2(vU * 1.3) * 0.01; }       // straw, reeds
  else if (id < 9.5) {                                                                                                                  // flagstones
    vec2 q = vU + (vec2(n1(vU * 0.31), n1(vU * 0.31 + 0.5)) - 0.5) * 0.10; float r = floor(q.y / 0.62), x = q.x + hs(r) * 3.0, w = 0.62 + 0.36 * hs(r + 5.0), k = floor(x / w); vec2 e = vec2(fract(x / w) * w, fract(q.y / 0.62) * 0.62); e = min(e, vec2(w, 0.62) - e);
    float s = gap(min(e.x, e.y), 0.014, fw), t = hs2(vec2(k, r)); c *= (0.72 + 0.5 * t) * (0.7 + 0.6 * n1(vU * 0.42 + t * 7.0)) * mix(0.34, 1.0, s) * vec3(1.0 + 0.08 * (t - 0.5), 1.0, 1.0 - 0.1 * (t - 0.5)); h = s * 0.008 + n1(vU * 0.6 + t) * 0.012; gl = 0.10; sh = 26.0;
  }
  else if (id < 10.5) {                                                                                                                 // mosaic: thousands of little stones laid in a pattern
    const float z = 0.034; vec2 g = P.xz / z, i = floor(g), e = abs(fract(g) - 0.5); vec2 q = (i + 0.5) * z, a = uBox.xz - abs(q); float d = min(a.x, a.y), al = a.x < a.y ? q.y : q.x; vec3 cream = vec3(0.56, 0.49, 0.36), dark = vec3(0.045, 0.045, 0.055), red = uTeam * 0.8 + 0.02, gold = vec3(0.5, 0.29, 0.07); vec3 m = cream;
    if (d < 0.42) m = d < 0.3 ? cream * 0.9 : dark; else if (d < 0.52) m = cream; else if (d < 0.88) { float u = fract(al / 0.36) * 0.36, v = d - 0.52; bool k = v < 0.05 || (u < 0.05) || (u < 0.24 && v > 0.29) || (u > 0.19 && u < 0.24 && v > 0.12) || (u > 0.10 && u < 0.24 && v > 0.12 && v < 0.17); m = k ? dark : cream; } else if (d < 0.98) m = red; else if (d < 1.05) m = cream; else {
      float r = length(q), th = atan(q.y, q.x); vec2 w = abs(fract(vec2(q.x + q.y, q.x - q.y) / 0.62) - 0.5); m = max(w.x, w.y) > 0.44 ? dark : max(w.x, w.y) < 0.16 ? red : max(w.x, w.y) < 0.21 ? gold : cream;
      float R = min(uBox.x, uBox.z) - 1.55; if (r < R) { m = cream; if (r > R - 0.09) m = dark; else if (r > R - 0.2) m = red; else if (r > R - 0.26) m = dark; else { float st = cos(th * 8.0); m = r < R * 0.16 ? gold : r < R * 0.2 ? dark : (r < R * (0.36 + 0.24 * st) ? red : r < R * (0.42 + 0.26 * st) ? dark : r < R * (0.56 - 0.2 * cos(th * 8.0)) ? gold : cream); } }
    }
    float f = fwidth(g.x) + fwidth(g.y); c = m * (0.74 + 0.5 * mix(0.5, hs2(i), clamp(1.5 - f, 0.0, 1.0))) * mix(0.78, 1.0, mix(0.5, 1.0 - smoothstep(0.36, 0.48, max(e.x, e.y)), clamp(1.4 - f, 0.0, 1.0))); c *= 0.75 + 0.4 * n1(P.xz * 0.21); gl = 0.16; sh = 30.0;
  }
  else if (id < 11.5) {                                                                                                                 // carpet field: rows of lozenges
    vec2 g = abs(fract(vU / vec2(0.46, 0.62)) - 0.5); float d = g.x + g.y; vec3 b2 = mix(uTrim, vec3(0.5, 0.42, 0.28), 0.4), dk = c * 0.28; c = d < 0.1 ? b2 : d < 0.17 ? dk : d < 0.27 ? uTeam * 0.75 : d < 0.31 ? b2 : d < 0.44 ? c : d < 0.47 ? b2 * 0.8 : dk * 1.6; c *= 0.72 + 0.5 * n2(vU * vec2(2.0, 0.6)); gl = 0.0;
  }
  else if (id < 12.5) { c *= 0.88 + 0.22 * n1(vU * 0.5); gl = 0.32; sh = 46.0; }                                                        // lacquer
  else if (id < 13.5) { vec3 t = ph(texture2D(tDirt, vU * 0.28).rgb, vec3(0.08, 0.048, 0.028)); float s = smoothstep(0.56, 0.74, n1(vU * 0.17)); c *= mix(vec3(1.0), t, 0.5) * (0.7 + 0.5 * n1(vU * 0.09)); c = mix(c, vec3(0.34, 0.235, 0.09) * ph(texture2D(tThatch, vU * 0.8).rgb, vec3(0.351, 0.254, 0.149)), s * 0.45); gl = 0.0; } // trodden earth with some straw
  else if (id < 14.5) { float f = n2(vU * vec2(1.7, 0.5) + n1(vU * 0.8) * 0.2), g = n1(vU * 0.7); c *= 0.5 + 0.7 * f + 0.3 * g; h = f * 0.02; gl = 0.0; }                                 // fur
  else if (id < 15.5) { float v = abs(n1(vU * 0.33 + n1(vU * 0.9) * 0.22) - 0.5); c *= mix(0.62, 1.0, smoothstep(0.0, 0.07, v)) * (0.9 + 0.2 * n1(vU * 1.1)); gl = 0.2; sh = 40.0; }     // marble
  else if (id < 16.5) { float n = n2(vU * 1.1 + uT * 0.004), g = smoothstep(0.42, 0.78, n + 0.10 * sin(uT * 1.9 + n * 40.0)); em = mix(vec3(0.10, 0.012, 0.002), vec3(4.2, 1.15, 0.16), g * g) * c; c = vec3(0.02); } // glowing coals
  else if (id < 17.5) { vec2 q = vU / 0.46, i = floor(q), e = (0.5 - abs(fract(q) - 0.5)) * 0.46; float s = gap(min(e.x, e.y), 0.006, fw), t = hs2(i); c *= (0.78 + 0.4 * t) * (0.82 + 0.36 * n1(vU * 0.3 + t * 5.0)) * mix(0.35, 1.0, s); h = s * 0.003; gl = 0.22; sh = 40.0; } // smooth square tiles
  else if (id < 18.5) { em = uDay * c * (0.72 + 0.5 * smoothstep(-0.6, 0.6, vU.y)) * (0.8 + 0.4 * n1(vU * 0.5)); c *= 0.2; }            // oiled linen or paper before a window
  else if (id < 19.5) { em = uDay * leaded(vU) * (0.75 + 0.5 * n1(vU * 1.3)) * 1.35; c = vec3(0.02); }                                  // coloured glass
  else if (id < 20.5) { vec3 d = P - uEye; em = outside(d); c = vec3(0.0); }                                                            // an open door or window
  else if (id < 21.5) { float u = abs(fract(vU.x / 0.5) - 0.5) * 2.0, v = abs(vU.y - 0.5) * 2.0, d = u + v; vec3 g = vec3(0.6, 0.36, 0.08), b = vec3(0.02, 0.09, 0.16); c = v > 0.86 ? g : v > 0.76 ? b * 0.6 : d < 0.28 ? g : d < 0.45 ? c : d < 0.62 ? vec3(0.5, 0.46, 0.36) : d < 0.86 ? b : vec3(0.03, 0.19, 0.12); c *= 0.8 + 0.3 * n1(vU * 0.9); gl = 0.10; } // painted beam
  else if (id < 22.5) { vec2 q = vU / vec2(0.05, 0.03); float o = mod(floor(q.y), 2.0) * 0.5, u = abs(fract(q.x + o) - 0.5) * 2.0, v = abs(fract(q.y) - 0.5) * 2.0; c *= mix(0.62, (0.4 + 0.75 * (1.0 - v * v)) * (0.7 + 0.35 * u), clamp(1.6 - fw * 55.0, 0.0, 1.0)); gl = 0.0; } // basket work
  if (h != 0.0 && dot(N, V) > 0.12) N = bump(N, h);
  // corners are dark, and so is the floor under and beside the furniture
  { vec3 a = abs(N); float dx = uRound > 0.5 ? uBox.x - length(P.xz) : uBox.x - abs(P.x), dz = uRound > 0.5 ? 9.0 : uBox.z - abs(P.z); vec2 r = uRound > 0.5 ? vec2(a.y, 0.0) : 1.0 - a.xz;
    ao = (1.0 - 0.44 * exp(-max(dx, 0.0) * 1.9) * r.x) * (1.0 - 0.44 * exp(-max(dz, 0.0) * 1.9) * r.y) * (1.0 - 0.5 * exp(-max(P.y, 0.0) * 2.6) * (1.0 - a.y)) * (1.0 - 0.34 * smoothstep(uBox.y * 0.75, uBox.y * 1.5, P.y));
    if (slot > 0.5) { float s = slot - 1.0; vec2 q = s < 0.5 ? (uRound > 0.5 ? P.xz / uBox.x : P.xz / uBox.xz) * 0.5 + 0.5 : vec2((s > 1.5 && s < 3.5 ? P.z / uBox.z : P.x / uBox.x) * 0.5 + 0.5, P.y / 3.2); ao *= 1.0 - 0.8 * texture2D(tOcc, vec2(clamp(q.x, 0.01, 0.99), (s + clamp(q.y, 0.01, 0.99)) / 5.0)).r; } }
  float nv = clamp(dot(N, V), 0.0, 1.0), sp = 0.0; vec3 L = mix(uLo, uHi, N.y * 0.5 + 0.5) * ao, S = vec3(0.0);
  for (int i = 0; i < ${NL}; i++) {
    vec3 d = uLp[i].xyz - P; float r2 = dot(d, d) + 0.02, r = sqrt(r2), w = max(0.0, 1.0 - r2 / (uLp[i].w * uLp[i].w)), at = w * w / (0.35 + r2); d /= r;
    L += uLc[i] * at * max(0.0, dot(N, d) * 0.72 + 0.28) * (0.35 + 0.65 * ao); S += uLc[i] * at * pow(max(dot(N, normalize(d + V)), 0.0), sh);
  }
  float kd = dot(N, uKd); if (kd > 0.0) { float m = getShadowMask(); L += uKc * kd * m * (0.45 + 0.55 * ao); S += uKc * m * 0.6 * pow(max(dot(N, normalize(uKd + V)), 0.0), sh); }
  float sd = dot(N, uSd); if (sd > 0.0 && uSun.r > 0.01) L += uSun * sunAt(P) * sd;
  vec3 R = reflect(-V, N); vec3 E = mix(uLo * 0.7, uHi * 1.6, smoothstep(-0.3, 0.9, R.y)) * (0.6 + 0.8 * n1(R.xz * 0.3 + R.y * 0.2)); // a rough idea of what shiny things mirror
  vec3 col = metal > 0.5 ? c * (L * 0.42 + E * 1.5 + S * 2.2) : c * L + (S * 1.6 + E * (0.2 + 0.8 * pow(1.0 - nv, 4.0))) * gl;
  col += em; if (!(col.r + col.g + col.b < 300.0)) col = vec3(0.0); // (a single broken number would spread over the whole picture with the glow)
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// flames, glow round candles, sunbeams, dust, a little smoke: corners of small cards, turned toward the eye by the shader
const GVERT = `
attribute vec2 aQ; attribute vec4 aS; attribute vec3 aC; varying vec2 vQ; varying vec4 vS; varying vec3 vC; varying float vF; uniform float uT; uniform vec3 uEye, uSd, uBox;
void main() {
  vQ = aQ; vS = aS; vC = aC; vec3 p = position; float k = aS.z, s = aS.w; vF = 1.0;
  if (k < 0.5) { vec3 d = uEye - p; vec3 r = normalize(vec3(d.z, 0.0, -d.x)); p += r * aQ.x * aS.x * 0.5 + vec3(0.0, (aQ.y * 0.5 + 0.5) * aS.y * (0.93 + 0.10 * sin(uT * 7.0 + s * 9.0) + 0.05 * sin(uT * 17.0 + s * 23.0)), 0.0); } // a flame stands up
  else if (k < 1.5 || k > 2.5) { if (k > 3.5) { float a = fract(uT * 0.09 + s); p += vec3(sin(uT * 0.4 + s * 40.0) * 0.12 * a, a * 1.7, cos(uT * 0.33 + s * 31.0) * 0.1 * a); vF = sin(a * 3.1416) * 0.5; } else if (k > 2.5) { p += vec3(sin(uT * 0.13 + s * 50.0), sin(uT * 0.09 + s * 90.0) * 0.6, cos(uT * 0.11 + s * 70.0)) * 0.45; }
    vec3 d = normalize(uEye - p), r = normalize(vec3(d.z, 0.0, -d.x)), u = cross(d, r); float g = k > 3.5 ? 0.5 + fract(uT * 0.09 + s) * 1.6 : 1.0; p += (r * aQ.x * aS.x + u * aQ.y * aS.y) * 0.5 * g; }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const GFRAG = `
varying vec2 vQ; varying vec4 vS; varying vec3 vC; varying float vF; uniform sampler2D tN; uniform float uT, uFire; uniform vec3 uSun;
void main() {
  float k = vS.z, s = vS.w; vec3 c = vC; if (k > 0.5) c *= mix(k > 1.5 && k < 2.5 ? 0.17 : 0.42, 1.0, uFire); // (uFire 0, on Low: added straight onto the finished picture, light counts for much more)
  if (k < 0.5) { // flame
    float y = vQ.y * 0.5 + 0.5, big = smoothstep(0.12, 0.5, vS.y); vec2 q = vec2(vQ.x * 0.16 + s * 3.0, y * 0.35 - uT * (0.35 + 0.25 * big)); float n = texture2D(tN, q).r - 0.5, m = texture2D(tN, q * 2.3 + 0.4).g - 0.5;
    float x = vQ.x + (n * 1.5 + m * 0.7) * y * mix(0.25, 1.15, big), w = mix(0.62, 0.8, big) * sqrt(max(0.0, min(1.0, y * 5.0))) * pow(1.0 - y, 0.62) * (1.0 + m * 1.1 * big);
    float d = 1.0 - smoothstep(w * 0.45, w + 0.02, abs(x)); float hot = d * (1.0 - y * 0.75); c = mix(vec3(1.0, 0.2, 0.015), vec3(1.0, 0.62, 0.16), smoothstep(0.1, 0.62, hot)); c = mix(c, vec3(1.0, 0.87, 0.5), smoothstep(0.6, 1.0, hot)); c = mix(c, vec3(0.25, 0.35, 1.0), (1.0 - smoothstep(0.0, 0.16, y)) * 0.45);
    gl_FragColor = vec4(c * d * (1.1 + 1.7 * hot), 0.0);
  } else if (k < 1.5) { float r = length(vQ), g = max(0.0, 1.0 - r); gl_FragColor = vec4(c * g * g * (0.9 + 0.1 * sin(uT * 8.0 + s * 20.0)), 0.0); } // soft light in the air round it
  else if (k < 2.5) { float e = (1.0 - vQ.x * vQ.x) * (1.0 - smoothstep(0.1, 1.0, vQ.y)); gl_FragColor = vec4(uSun * c * e * 0.62 * (0.75 + 0.5 * texture2D(tN, vQ * 0.3 + vec2(s, uT * 0.01)).r), 0.0); } // sunbeam
  else if (k < 3.5) { float r = length(vQ); gl_FragColor = vec4((uSun * mix(0.1, 0.35, uFire) + c) * max(0.0, 1.0 - r) * (0.55 + 0.45 * sin(uT * 0.7 + s * 60.0)), 0.0); } // dust in the light
  else { float r = length(vQ), g = max(0.0, 1.0 - r) * vF * 0.30; gl_FragColor = vec4(c * g, g); } // smoke
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _d = new THREE.Vector3(), _c = new THREE.Color(), _m = new THREE.Matrix4();
const attr = (g, k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), n));
/** The pieces of one bin as geometry. */
function mesh(o) { const g = new THREE.BufferGeometry(); attr(g, 'position', o.p, 3); attr(g, 'normal', o.n, 3); attr(g, 'uv', o.u, 2); attr(g, 'aC', o.c, 3); attr(g, 'aT', o.t, 1); g.setIndex(new THREE.BufferAttribute(o.k > 65535 ? new Uint32Array(o.i) : new Uint16Array(o.i), 1)); return g; }
/** Soft shadows where the furniture stands on the floor and against the four walls: five square pictures in one strip (floor, back, left, right, front). */
function occlusion(prints, { W, D }) {
  const n = 96, a = new Float32Array(n * n * 5).fill(1), hw = W / 2, hd = D / 2;
  const stamp = (tile, u, v, U, V, su, sv, strong, soft) => { // a soft-edged rectangle, in metres; su, sv = metres to cells
    const x0 = Math.max(0, (u - U - soft) * su | 0), x1 = Math.min(n - 1, Math.ceil((u + U + soft) * su)), y0 = Math.max(0, (v - V - soft) * sv | 0), y1 = Math.min(n - 1, Math.ceil((v + V + soft) * sv));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = Math.max(0, Math.abs((x + .5) / su - u) - U), dy = Math.max(0, Math.abs((y + .5) / sv - v) - V), k = 1 - Math.hypot(dx, dy) / soft; if (k > 0) a[(tile * n + y) * n + x] *= 1 - strong * k * k * (3 - 2 * k); }
  };
  for (let i = 0; i < prints.length; i += 6) {
    const x = prints[i], y = prints[i + 1], z = prints[i + 2], X = prints[i + 3], Y = prints[i + 4], Z = prints[i + 5], low = Math.max(0, y - Y), big = Math.min(1, (X + Z) * 3.5);
    if (low < 1.3) stamp(0, x + hw, z + hd, X * .92, Z * .92, n / W, n / D, .62 * Math.exp(-low * 2.4) * big, .1 + .3 * Math.min(1, Y * 1.6 + low));
    for (const [t, gap, u, U, su] of [[1, z - Z + hd, x + hw, X, n / W], [2, x - X + hw, z + hd, Z, n / D], [3, hw - x - X, z + hd, Z, n / D], [4, hd - z - Z, x + hw, X, n / W]]) if (gap < .55) stamp(t, u, y, U * .95, Y * .95, su, n / 3.2, .5 * Math.exp(-Math.max(0, gap) * 4.5) * Math.min(1, (U + Y) * 3), .1 + .16 * Math.min(1, U + Y));
  }
  const d = new Uint8Array(n * n * 5); for (let i = 0; i < d.length; i++) d[i] = 255 * (1 - a[i]); const t = new THREE.DataTexture(d, n, n * 5, THREE.RedFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** The see-through cards: four corners each. Sunbeams are laid between the edges of an opening and the floor. */
function cards(list, beams) {
  const n = list.length + beams.length, p = new Float32Array(n * 12), q = new Float32Array(n * 8), s = new Float32Array(n * 16), c = new Float32Array(n * 12), ix = new Uint16Array(n * 6), Q = [-1, -1, 1, -1, 1, 1, -1, 1];
  const put = (i, k, at, w, h, kind, seed, r, g, b) => { const j = i * 4 + k; p.set(at, j * 3); q[j * 2] = Q[k * 2]; q[j * 2 + 1] = Q[k * 2 + 1]; s.set([w, h, kind, seed], j * 4); c.set([r, g, b], j * 3); };
  list.forEach(([at, w, h, kind, seed, r, g, b], i) => { for (let k = 0; k < 4; k++) put(i, k, at, w, h, kind, seed, r, g, b); });
  beams.forEach(([quad, k0, seed], i) => { for (let k = 0; k < 4; k++) put(i + list.length, k, quad[k], 1, 1, 2, seed, k0, k0, k0); });
  for (let i = 0; i < n; i++) ix.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  const g = new THREE.BufferGeometry(); for (const [k, a, z] of [['position', p, 3], ['aQ', q, 2], ['aS', s, 4], ['aC', c, 3]]) g.setAttribute(k, new THREE.BufferAttribute(a, z)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
/** Beams from an opening (centre a, y on wall plane w; front or side) along the sun's way down to the floor. */
function beamsOf(o, sd, it) {
  const out = [], at = (a, y) => (o.front ? [a, y, it.D / 2 - .02] : [Math.sign(sd[0]) * (it.W / 2 - .02), y, a]), fall = p => { const t = Math.max(.4, Math.min(5.5, p[1] / sd[1])); return [p[0] - sd[0] * t, p[1] - sd[1] * t, p[2] - sd[2] * t]; };
  const strip = (a, b, k) => out.push([[a, b, fall(b), fall(a)], k, Math.random()]), n = 3; // (corner order: across, then along)
  for (let i = 0; i < n; i++) { const y = o.y + o.h * ((i + .5) / n - .5) * .9; strip(at(o.a - o.w / 2, y), at(o.a + o.w / 2, y), .055); } for (let i = 0; i < 2; i++) { const a = o.a + o.w * (i ? .25 : -.25); strip(at(a, o.y - o.h / 2), at(a, o.y + o.h / 2), .045); } return out;
}

/** The room somebody is in: where he stands in it, what he bumps into, and where the camera goes. */
class Room {
  constructor(rooms, b, civ) { this.rs = rooms; this.b = b; this.civ = civ; this.ry = b.mesh.rotation.y; this.y = b.mesh.position.y; this.it = sizeOf(b.type, civ); this.x = 0; this.z = this.it.D / 2 - this.it.step; this.ready = false; this.t = 0; this.side = 1; this.cam = new THREE.Vector3(); this.fresh = true; this.key = b.type + civ + TEAM[b.team]; }
  /** Room to world. */
  at(x, y, z, out) { const c = Math.cos(this.ry), s = Math.sin(this.ry); return out.set(this.b.x + x * c + z * s, this.y + y, this.b.z - x * s + z * c); }
  /** His place on the map: the same spot, but always within the walls as they stand outside. */
  put(u) { const { W, D } = this.it, k = Math.min(1, (this.b.size / 2 - .4) / (Math.max(W, D) / 2)), c = Math.cos(this.ry), s = Math.sin(this.ry), x = this.x * k, z = this.z * k; u.x = this.b.x + x * c + z * s; u.z = this.b.z - x * s + z * c; u.yOver = this.y; }
  /** Drawn where he really is in here. */
  pose(o) { this.at(this.x, 0, this.z, _v); o.x = _v.x; o.y = _v.y; o.z = _v.z; }
  /** One step, given in world directions. Returns 'out' when it leads through the door. */
  walk(dx, dz) {
    const { W, D, round, door } = this.it, c = Math.cos(this.ry), s = Math.sin(this.ry), lx = dx * c - dz * s, lz = dx * s + dz * c, r = .3; let x = this.x + lx, z = this.z + lz;
    if (lz > 0 && Math.abs(x) < door[0] / 2 && z > D / 2 - .42) return 'out';
    for (let n = 0; n < 2; n++) {
      for (const h of this.set.hits) { const qx = x - h.x, qz = z - h.z, px = qx * h.c - qz * h.s, pz = qx * h.s + qz * h.c, ox = h.w + r - Math.abs(px), oz = h.d + r - Math.abs(pz); if (ox <= 0 || oz <= 0) continue; let mx = 0, mz = 0; if (ox < oz) mx = Math.sign(px || 1) * ox; else mz = Math.sign(pz || 1) * oz; x += mx * h.c + mz * h.s; z += -mx * h.s + mz * h.c; }
      if (round) { const l = Math.hypot(x, z), R = W / 2 - .4; if (l > R && !(z > 0 && Math.abs(x) < door[0] / 2 - .1)) { x *= R / l; z *= R / l; } } else x = clamp(x, -W / 2 + .34, W / 2 - .34); z = clamp(z, -D / 2 + .34, D / 2 - .38);
    }
    this.x = x; this.z = z; return true;
  }
  /** How loud the nearest fire crackles from here. */
  fire() { let v = 0; for (const l of this.set.lights) if (l.flick > .08 && l.power > 1.9) v = Math.max(v, Math.min(1, l.power / 4) * Math.max(0, 1 - Math.hypot(l.p[0] - this.x, l.p[2] - this.z) / 9) ** 2); return v * 1.3; }
  /** A place for the camera within the walls: sets qx, qz. */
  within(x, z) { const it = this.it; if (it.round) { const R = it.W / 2 - .8, l = Math.hypot(x, z), k = l > R ? R / l : 1; this.qx = x * k; this.qz = z * k; } else { this.qx = clamp(x, .42 - it.W / 2, it.W / 2 - .42); this.qz = clamp(z, .42 - it.D / 2, it.D / 2 - .42); } }
  /** The same, far behind him and swung round by t, on his side of a hood, a stall or the millstones. Returns how much distance is left there. */
  swing(t, x, z, fx, fz, far) {
    const c = Math.cos(t), s = Math.sin(t); this.within(x - (fx * c + fz * s) * far, z - (fz * c - fx * s) * far); for (const h of this.set.tops) if (h.w > .45 && h.d > .45 && !h.duck) this.slide(h, x, z); return Math.hypot(this.qx - x, this.qz - z);
  }
  /** Something big stands between him and the camera's place: it slides along it on his side, as along a wall. */
  slide(h, x, z) {
    const ax = x - h.x, az = z - h.z, bx = this.qx - h.x, bz = this.qz - h.z, px = ax * h.c - az * h.s, pz = ax * h.s + az * h.c, m = Math.min(.36, Math.max(Math.abs(px) - h.w, Math.abs(pz) - h.d) - .002), w = h.w + m, d = h.d + m; if (m < 0) return; let qx = bx * h.c - bz * h.s, qz = bx * h.s + bz * h.c;
    const vx = qx - px || 1e-6, vz = qz - pz || 1e-6, wx = Math.abs(w / vx), wz = Math.abs(d / vz), tx = -px / vx - wx, tz = -pz / vz - wz, a = Math.max(tx, tz); if (a <= 0 || a >= 1 || a >= Math.min(-px / vx + wx, -pz / vz + wz)) return;
    if (tx > tz) qx = Math.sign(px) * w; else qz = Math.sign(pz) * d; this.qx = h.x + qx * h.c + qz * h.s; this.qz = h.z - qx * h.s + qz * h.c;
  }
  /** The camera: high in the corner behind him, never through a wall, looking at what lies ahead of him rather than at his back. */
  look(p, dt) {
    const cam = p.a.camera, u = p.unit, it = this.it, sc = u.scale, cp = Math.cos(p.pitch); _d.set(Math.sin(p.yaw) * cp, Math.sin(p.pitch), Math.cos(p.yaw) * cp); this.at(this.x, 1.62 * sc, this.z, _v); p.snap = false; FOW.cut.value.w = 0;
    if (this.fresh) p.piv.copy(_v); else p.piv.lerp(_v, 1 - Math.exp(-dt * (p.first ? 45 : 14))); p.a.setFov?.(Math.min(p.first ? 66 : 60, Math.atan((p.first ? 1.28 : 1.235) / cam.aspect) * 114.6)); // (on a wide phone screen no more than about 104 degrees across: people at the edges would look squat)
   
    if (p.first) { p.bob = (p.bob || 0) + (u.speedNow || 0) * dt * 2.1; _w.copy(p.piv).addScaledVector(_d, .22); _w.y -= Math.abs(Math.cos(p.bob)) * .03 * Math.min(1, (u.speedNow || 0) / 4); cam.position.copy(_w); cam.lookAt(_w.add(_d)); this.fresh = true; return; }
    const a = p.yaw - this.ry, fx = Math.sin(a), fz = Math.cos(a), far = clamp(p.camDist * .7, 1.8, 5), near = Math.min(far, 2.6); // (room directions)
    const c = Math.cos(this.ry), s = Math.sin(this.ry), wx = p.piv.x - this.b.x, wz = p.piv.z - this.b.z, hx = wx * c - wz * s, hz = wx * s + wz * c;
    // try the place straight behind him first, then swing round to whichever side has more room, until there is distance enough
    let bd = this.swing(.22 * this.side, hx, hz, fx, fz, far);
    if (bd < near) { let top = -9, to = 0; for (let n = 0; n < 10; n++) { const t = .4 + (n % 5) * .19, sd = n < 5 ? this.side : -this.side, v = Math.min(this.swing(t * sd, hx, hz, fx, fz, far), near) - t * .55 - (n < 5 ? 0 : .35); if (v > top) { top = v; to = t * sd; } } this.side = Math.sign(to); bd = this.swing(to, hx, hz, fx, fz, far); }
    let y = 1.62 * sc + .5 + far * .1 + Math.max(0, near - bd) * .55 - Math.sin(p.pitch) * bd * .9; for (const h of this.set.tops) { const x = this.qx, z = this.qz, qx = x - h.x, qz = z - h.z, px = qx * h.c - qz * h.s, pz = qx * h.s + qz * h.c, ox = h.w + .36 - Math.abs(px), oz = h.d + .36 - Math.abs(pz); if (h.duck) y = Math.min(y, h.duck - .34 + Math.max(0, -ox, -oz) * 1.3); else if (ox > 0 && oz > 0) { let mx = 0, mz = 0; if (ox < oz) mx = Math.sign(px || 1) * ox; else mz = Math.sign(pz || 1) * oz; this.within(x + mx * h.c + mz * h.s, z - mx * h.s + mz * h.c); } } const x = this.qx, z = this.qz;
    y = clamp(y, .7, it.round ? it.H + (it.W / 2 - Math.hypot(x, z)) * it.slope - .3 : it.eye); if (this.fresh) this.cam.set(x, y, z); else this.cam.lerp(_w.set(x, y, z), 1 - Math.exp(-dt * 7)); this.fresh = false; this.at(this.cam.x, this.cam.y, this.cam.z, cam.position);
    // it looks at a spot ahead of him, but he himself always stays in the picture (with his back to a wall it stands beside him)
    const vx = hx - this.cam.x, vz = hz - this.cam.z, vl = Math.hypot(vx, vz) || .01, turn = (Math.abs(vx * fz - vz * fx) - .5 * (vx * fx + vz * fz)) / vl, L = turn > 0 ? clamp(.5 * vl / turn, .9, 3.2) : 3.2; this.at(hx + fx * L, 1.25 * sc + Math.sin(p.pitch + .1) * L, hz + fz * L, _w); cam.lookAt(_w);
  }
}

/** Keeps the room scene: builds rooms bit by bit, lights them, draws them. One for the whole game. */
export class Rooms {
  constructor(app, o) {
    Object.assign(this, o); this.a = app; this.sets = new Map(); this.job = null; this.now = null; this.day = new THREE.Color(1, 1, 1); this.frame = 0;
    const sc = this.scene = new THREE.Scene(); sc.fog = new THREE.Fog(0x000000, 900, 1000); // (a fog, though far beyond every wall: without one all the figures would need other shaders)
    this.hemi = new THREE.HemisphereLight(0xffdcb4, 0x6b472a, 1); const k = this.key = new THREE.DirectionalLight(0xffc890, 2); k.castShadow = this.shadow > 0; if (k.castShadow) { k.shadow.mapSize.set(this.hi ? 2048 : 1024, this.hi ? 2048 : 1024); Object.assign(k.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 }); k.shadow.bias = -.0008; k.shadow.normalBias = .03; } sc.add(this.hemi, k, k.target);
    const V = () => ({ value: new THREE.Vector3() }), N = (n, f) => ({ value: Array.from({ length: n }, f) }), pick = t => ({ value: t || U.detail.value });
    const own = { tN: { value: noiseTex() }, tWall: pick(A.wall), tPlaster: pick(A.plaster), tThatch: pick(A.thatch), tDirt: pick(A.dirt), tCob: pick(A.cobble), tOcc: { value: null }, tOut: { value: white() }, uEye: V(), uBox: V(), uLo: V(), uHi: V(), uKd: V(), uKc: V(), uSd: V(), uSun: V(), uTeam: V(), uTrim: V(), uDay: V(), uSkyA: V(), uSkyB: V(), uGnd: V(), uT: U.time, uRound: { value: 0 }, uOut: { value: 0 }, uNight: { value: 0 }, uLp: N(NL, () => new THREE.Vector4(0, 0, 0, 1)), uLc: N(NL, () => new THREE.Vector3()), uSw: N(NW, () => new THREE.Vector4()), uSk: { value: new Array(NW).fill(-1) } };
    this.u = own; const u = THREE.UniformsUtils.clone(THREE.UniformsLib.lights); Object.assign(u, own);
    this.walls = new THREE.ShaderMaterial({ uniforms: u, vertexShader: VERT, fragmentShader: FRAG, lights: true, fog: false }); this.walls.shadowSide = THREE.FrontSide;
    this.glow = new THREE.ShaderMaterial({ uniforms: { tN: own.tN, uT: own.uT, uEye: own.uEye, uSd: own.uSd, uBox: own.uBox, uSun: own.uSun, uFire: { value: this.low ? 0 : 1 } }, vertexShader: GVERT, fragmentShader: GFRAG, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide });
    const veil = this.veil = document.createElement('div'); veil.style.cssText = 'position:fixed;inset:0;background:#070402;opacity:0;pointer-events:none;transition:opacity .13s ease-out'; app.canvas.after(veil); this.env();
  }
  /** What blades and helmets mirror in here: a dim warm room with a fire on one side and the door on the other, painted once. */
  env() {
    if (this.low) return; const sc = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), put = (r, g, b, x, y, z, sx, sy, sz, side) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side })); m.position.set(x, y, z); m.scale.set(sx, sy, sz); sc.add(m); };
    put(.16, .105, .06, 0, 1, 0, 12, 7, 12, THREE.BackSide); put(.07, .045, .028, 0, -2.4, 0, 12, .2, 12); put(9, 4, 1.1, -5, -.6, -2, .2, 1.4, 2); put(.95, .9, .84, 0, 0, 5.8, 1.8, 3.4, .2); put(1.7, 1.5, 1.2, 5.8, 1.4, 1, .2, 1.6, 1.4); put(3.4, 1.7, .6, 1, 3.4, -1, 2, .2, 2);
    const g = new THREE.PMREMGenerator(this.a.renderer), old = this.envRT; this.envRT = g.fromScene(sc, .03); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = .85; g.dispose(); old?.dispose(); box.dispose(); sc.traverse(o => o.material?.dispose());
  }
  /** Stand-ins so that the shaders are ready before the first visit (warm.js). */
  list(geo) { const g = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['aC', 3], ['aT', 1], ['aQ', 2], ['aS', 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(new Float32Array(3 * n), n)); return [this.walls, this.glow].map(m => { const o = new THREE.Mesh(g, m); o.receiveShadow = true; return o; }); }

  /** What the furniture casts its shadow with. */
  shade() { const o = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3)), new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.FrontSide })); return o; }

  /** Drawn once out of sight as soon as the shaders are built (mostly while the title is up): the graphics chip does the last of its work only when something is really drawn. */
  first(now) {
    if (this.tried) return true; const rd = this.a.renderer, P = m => rd.properties.get(m).currentProgram, was = rd.getRenderTarget(); let l = null;
    const lend = f => { l = this.list(); for (const o of l) o.frustumCulled = false; this.scene.add(...l); try { rd.setRenderTarget(this.target()); f(); } finally { rd.setRenderTarget(was); for (const o of l) o.removeFromParent(); } };
    if (!P(this.walls) || !P(this.glow)) { if (now) lend(() => rd.compile(this.scene, this.a.camera)); return false; } // (now: somebody is at a door already, before warm.js came round to it)
    if (!P(this.walls).isReady() || !P(this.glow).isReady()) return false; this.tried = true; lend(() => rd.render(this.scene, this.a.camera)); return true;
  }

  // ---------- building ----------
  /** Put a room together, a little at a time (yield = a good moment to let the game draw a picture). */
  *make(room) {
    const b = room.b, it = room.it, tc = TEAM[b.team] ?? 0x888888, K = new Kit(b.type.length * 31 + b.type.charCodeAt(1) * 7 + room.civ.length); yield* furnish(K, b.type, room.civ, tc, it); yield;
    const set = { key: room.key, hits: K.hits, tops: K.tops, it, tc, trim: K.trim, group: new THREE.Group(), folk: new THREE.Group(), lights: K.lights.sort((p, q) => q.power - p.power).slice(0, NL), batches: new Map(), people: K.people }, add = (geo, mat, cast) => { const o = new THREE.Mesh(geo, mat); o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; set.group.add(o); return o; };
    set.tris = (K.shell.i.length + K.things.i.length) / 3; add(mesh(K.shell), this.walls, false); yield; add(mesh(K.things), this.walls, this.shadow > 0); yield;
    set.occ = occlusion(K.prints, it); yield;
    // the sun comes from the side it stands on outside, at a pleasing slant; only openings on that side and in front let it in
    const sun = this.sunDir, c = Math.cos(room.ry), s = Math.sin(room.ry), sx = sun.x * c - sun.z * s >= 0 ? 1 : -1, l = Math.hypot(.64, .56, .52), sd = set.sd = [sx * .64 / l, .56 / l, .52 / l]; set.suns = K.suns.filter(o => (o.front || o.side === sx)).slice(0, NW);
    const dust = []; for (let i = 0; i < 70; i++) dust.push([[(K.rnd() - .5) * it.W * .9, .3 + K.rnd() * 2.4, (K.rnd() - .5) * it.D * .9], .012 + K.rnd() * .012, .012 + K.rnd() * .012, 3, K.rnd(), .16, .1, .05]);
    const o = add(cards([...K.cards, ...dust], set.suns.flatMap(o => beamsOf(o, sd, it))), this.glow, false); o.receiveShadow = false; o.renderOrder = 3; yield;
    if (ANIM.on) for (const p of set.people) { if (!ANIM.rigs[ANIM.kinds[p.kind]?.model]) continue; let e = set.batches.get(p.kind); if (!e) { set.batches.set(p.kind, e = new AnimBatch(set.folk, b.team, p.kind, 4, this.shadow > 0, tc)); yield; const m = e.meshes[0].material; for (const t of [m.map, m.normalMap, e.rig.uBones.value]) if (t?.isTexture) { this.a.renderer.initTexture(t); yield; } } // (their pictures go to the graphics chip one at a time)
      p.slot = e.alloc(); p.batch = e; p.pose = { x: 0, y: 0, z: 0, yaw: 0, scale: p.scale || 1, hidden: false, dt: 0, spd: 0, swT: 9 }; }
    this.sets.set(room.key, set); if (this.sets.size > 3) for (const [k, old] of this.sets) if (k !== room.key && old !== this.now?.set) { this.drop(old); break; } return set;
  }
  drop(set) { this.sets.delete(set.key); set.group.removeFromParent(); set.folk.removeFromParent(); set.occ.dispose(); set.group.traverse(o => o.geometry?.dispose()); for (const e of set.batches.values()) for (const m of e.meshes) { m.geometry.dispose(); m.material.dispose(); m.dispose(); } }
  /** Someone stands at this door: have the room ready before he opens it. */
  prepare(b) { const civ = this.a.game.civKeys?.[b.team] || 'franks', key = b.type + civ + TEAM[b.team]; if (this.sets.has(key) || this.job) return; const r = new Room(this, b, civ); this.job = { key, it: this.make(r) }; }
  /** Work on the room that is being built for about ms milliseconds. */
  work(ms) { const end = performance.now() + ms; while (this.job && performance.now() < end) if (this.job.it.next().done) this.job = null; }
  enter(b) {
    const r = new Room(this, b, this.a.game.civKeys?.[b.team] || 'franks'); if (this.job && this.job.key !== r.key) this.job = null; if (!this.sets.has(r.key) && !this.job) this.job = { key: r.key, it: this.make(r) };
    this.now = r; this.veil.style.transitionDuration = '.13s'; this.veil.style.opacity = 1; return r;
  }
  /** Out again: the hero's things go back into the world. quick: something is happening out there that he must not miss. */
  leave(p, quick) { const r = this.now; if (!r) return; this.now = null; r.set?.group.removeFromParent(); r.set?.folk.removeFromParent(); this.move(p, this.a.scene); this.veil.style.transitionDuration = '0s'; this.veil.style.opacity = r.ready ? 1 : 0; requestAnimationFrame(() => requestAnimationFrame(() => { if (!this.now) { this.veil.style.transitionDuration = quick ? '.12s' : '.3s'; this.veil.style.opacity = 0; } })); }
  /** The hero's body, cloak and the weapon in his hand live in the scene he is in. */
  move(p, scene) { const f = p.fig, h = p.held.g; if (f && f.mesh.parent !== scene) { scene.add(f.mesh); if (f.trail) scene.add(f.trail.m); for (const m of f.cape?.meshes || []) scene.add(m); } if (h && h.parent !== scene) scene.add(h); }

  // ---------- every frame ----------
  /** Before the hero moves: go on building; once all is there (and the picture has gone dark), open the door. Returns true while he is in a finished room. */
  step(p, dt) {
    const r = this.now; if (!r) { this.work(this.job ? 2.2 : 0); return false; } if (r.ready) return true; r.t += dt; r.dark = r.t > .16; if (!this.first(true) && r.t < 6) { this.work(5); return false; }
    this.work(r.dark ? 12 : 6); const set = this.sets.get(r.key); if (!set || !r.dark) return false; if (!r.seen) { r.seen = true; this.outside(r); return false; }
    r.set = set; this.show(r); r.ready = true; p.unit.indoors = true; r.put(p.unit); // (nobody out there can see or strike him now)
     p.unit.yaw = p.yaw = r.ry + Math.PI; p.pitch = -.1; this.veil.style.transitionDuration = '.3s'; this.veil.style.opacity = 0; return true;
  }
  show(r) {
    const { set, it } = r, u = this.u, g = set.group; g.position.set(r.b.x, r.y, r.b.z); g.rotation.y = r.ry; g.updateMatrixWorld(true); this.scene.add(g, set.folk); // (figures are posed in the coordinates of the map)
    u.uBox.value.set(it.W / 2, it.H, it.D / 2); u.uRound.value = it.round ? 1 : 0; u.tOcc.value = set.occ; _c.set(set.tc); u.uTeam.value.set(_c.r, _c.g, _c.b); _c.set(set.trim); u.uTrim.value.set(_c.r, _c.g, _c.b); u.uSd.value.fromArray(set.sd);
    for (let i = 0; i < NW; i++) { const o = set.suns[i]; u.uSk.value[i] = o ? (o.front ? 1 : 0) + (o.kind || 0) / 4 + .01 : -1; if (o) u.uSw.value[i].set(o.a, o.y, o.w / 2, o.h / 2); }
    for (let i = 0; i < NL; i++) { const l = set.lights[i]; if (l) u.uLp.value[i].set(l.p[0], l.p[1], l.p[2], l.range); else { u.uLp.value[i].set(0, -9, 0, .1); u.uLc.value[i].set(0, 0, 0); } }
    const k = it.key || [-.6, .74, .3], l = Math.hypot(...k); u.uKd.value.set(k[0] / l, k[1] / l, k[2] / l); r.at(k[0] / l * 18, k[1] / l * 18, k[2] / l * 18, this.key.position); r.at(0, 0, 0, this.key.target.position); this.key.updateMatrixWorld(); this.key.target.updateMatrixWorld();
  }
  /** One look out of the door, taken with the world's own camera and kept as a picture (Medium and up: on Low it would need shaders of its own). */
  outside(r) {
    const u = this.u; u.uOut.value = 0; if (this.low || !this.land) return; const cam = this.a.camera, rd = this.a.renderer, rt = this.rt || (this.rt = new THREE.WebGLRenderTarget(512, 352, { type: THREE.HalfFloatType, generateMipmaps: false }));
    const p = cam.position.clone(), q = cam.quaternion.clone(), pm = cam.projectionMatrix.clone(), pi = cam.projectionMatrixInverse.clone(), was = rd.getRenderTarget();
    r.at(0, 0, r.b.size / 2 + .3, _v); cam.position.set(_v.x, r.y + 1.9, _v.z); r.at(0, 0, 99, _w); cam.lookAt(_w.x, r.y + 1.9, _w.z); const t = .5; cam.projectionMatrix.makePerspective(-1.05 * t, 1.05 * t, .72 * t, -.72 * t, t, 600); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
    const v = this.a.pov, f = v?.fig, me = [f?.mesh, f?.trail?.m, ...(f?.cape?.meshes || []), v?.held?.g].filter(o => o?.visible); for (const o of me) o.visible = false; // (the hero himself stands in that doorway)
    try { this.land(rd, rt); this.shot = Math.max(.05, this.sun.intensity + this.sky.intensity); u.tOut.value = rt.texture; u.uOut.value = 1; } finally { for (const o of me) o.visible = true; rd.setRenderTarget(was); cam.position.copy(p); cam.quaternion.copy(q); cam.projectionMatrix.copy(pm); cam.projectionMatrixInverse.copy(pi); cam.updateMatrixWorld(); }
  }
  /** Light, people and time in the room. */
  update(p, dt) {
    const r = this.now, u = this.u, T = U.time.value, set = r.set, ex = this.a.renderer.toneMappingExposure, k = Math.min(1.25, this.sun.intensity / this.sunFull), cl = this.a.game.env, dim = cl && this.a.game.cycle ? 1 - .75 * Math.max(cl.rain || 0, (cl.cloud || 0) * .8) : 1; this.move(p, this.scene);
    const sk = SKY.mid.value, bo = SKY.bot.value; u.uSkyA.value.set(SKY.top.value.r, SKY.top.value.g, SKY.top.value.b).multiplyScalar(1.5 * ex); u.uSkyB.value.set(bo.r, bo.g, bo.b).multiplyScalar(1.7 * ex); const day = clamp((this.sky.intensity / this.skyFull) * .25 + k * .9, .03, 1.1); u.uGnd.value.set(.16, .2, .07).multiplyScalar(day * 1.6);
    this.day.setRGB(sk.r * .5 + .55 * this.sun.color.r, sk.g * .5 + .52 * this.sun.color.g, sk.b * .5 + .46 * this.sun.color.b).multiplyScalar(day); u.uDay.value.set(this.day.r, this.day.g, this.day.b).multiplyScalar(1.15);
    const night = U.glow.value; u.uSun.value.set(this.sun.color.r, this.sun.color.g, this.sun.color.b).multiplyScalar(4.6 * k * dim * (night > .5 ? .5 : 1)); if (u.uOut.value) u.uOut.value = 1.55 * ex * clamp((this.sun.intensity + this.sky.intensity) / this.shot, .1, 3);
    const it = r.it, amb = (it.amb || 1) * (1 - .3 * night); u.uHi.value.set(.112, .096, .08).addScaledVector(u.uDay.value, .06).multiplyScalar(amb); u.uLo.value.set(.098, .074, .053).addScaledVector(u.uDay.value, .035).multiplyScalar(amb);
    let hr = 0, hg = 0, hb = 0; for (let i = 0; i < set.lights.length; i++) { const l = set.lights[i], f = l.day ? 1 : 1 - l.flick + l.flick * (Math.sin(T * 9.1 + l.s) * Math.sin(T * 5.3 + l.s * 2.1) + .5 * Math.sin(T * 21 + l.s * 3)), w = l.power * f * (this.low ? .82 : 1), c = l.day ? u.uDay.value : null, R = (c ? c.x : l.c[0]) * w, G = (c ? c.y : l.c[1]) * w, B = (c ? c.z : l.c[2]) * w; u.uLc.value[i].set(R, G, B); const d2 = (l.p[0] - r.x) ** 2 + (l.p[1] - 1.2) ** 2 + (l.p[2] - r.z) ** 2, q = Math.max(0, 1 - d2 / (l.range * l.range)) ** 2 / (.8 + d2); hr += R * q; hg += G * q; hb += B * q; }
    const kp = (it.kp || 1) * (this.low ? .55 : .8) * (1 - .3 * night); this.key.color.set(it.kc || 0xffd0a0); u.uKc.value.set(this.key.color.r, this.key.color.g, this.key.color.b).multiplyScalar(kp); this.key.intensity = kp * Math.PI * .8;
    this.hemi.color.setRGB(.36 + hr * .55, .3 + hg * .55, .235 + hb * .55); this.hemi.groundColor.setRGB(.2 + hr * .25, .14 + hg * .25, .09 + hb * .25); this.hemi.intensity = this.low ? 2 : 1.5; // people take on the light of the place where the hero stands
    const e = this.a.camera.position, c = Math.cos(r.ry), s = Math.sin(r.ry), ex_ = e.x - r.b.x, ez = e.z - r.b.z; u.uEye.value.set(ex_ * c - ez * s, e.y - r.y, ex_ * s + ez * c);
    for (const m of set.people) { const o = m.pose; if (!o) continue; r.at(m.x, m.y, m.z, _v); o.x = _v.x; o.y = _v.y; o.z = _v.z; o.yaw = m.yaw + r.ry; o.dt = dt; if (m.lie) { o.dead = true; o.dT = 30; o.fell = m.lie; } if (m.shoot) o.swT = T % m.shoot; if (m.job) { o.job = m.job; o.work = true; o.beat = m.beat || 1.4; o.swT = T % o.beat; if (m.hit && o.swT < (m.was ?? 0)) this.a.sfx?.(m.hit, p.unit.x + 2, p.unit.z, .35); m.was = o.swT; } m.batch.set(m.slot, o); } for (const b of set.batches.values()) b.flush();
  }
  /** Draw it: the same finishing as outside, only another scene, without fog of war and with an exposure of its own. */
  draw(composer, real) {
    const rd = this.a.renderer, ex = rd.toneMappingExposure, on = FOW.on.value, mist = FOW.mist.value; FOW.on.value = FOW.mist.value = 0; rd.toneMappingExposure = this.a.settings.bright ?? 1; if (this.shadow && ++this.frame % (this.hi ? 1 : 2) === 0) rd.shadowMap.needsUpdate = true;
    try { if (composer) { const pass = composer.passes[0], was = pass.scene; pass.scene = this.scene; try { composer.render(real); } finally { pass.scene = was; } } else rd.render(this.scene, this.a.camera); } finally { FOW.on.value = on; FOW.mist.value = mist; rd.toneMappingExposure = ex; }
  }
}
