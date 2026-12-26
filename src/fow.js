// Fog of war: land you've never seen is a sheet of old map (oldmap.js: parchment with drawings in ink), land you've seen but
// can't see right now is faded, and enemy troops only show where your units or buildings can see. In hero view the
// unexplored land simply fades into haze. Works by changing every lit/fogged material by world position (patched into
// three.js's fog shader code), so terrain, trees, buildings and soldiers all match.
import * as THREE from 'three';
import { inkDrawings } from './oldmap.js';

const S = 256; // must match SIZE in world.js (not imported: this file has to load before world.js)
// what is known of each square metre: red = explored, green = in sight right now, blue and alpha = the same at the look before, a fifth
// of a second ago (the shader glides from one to the other, so the edges move smoothly however rarely we look)
const data = new Uint8Array(S * S * 4).fill(255);
const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
/** Stains and fibres for the paper: two different clouds (red, green) of smooth noise that repeat without a seam. */
function billows(n = 128) {
  const px = new Uint8Array(n * n * 2);
  const hash = (x, y, m, k) => { let h = Math.imul(x % m, 374761393) + Math.imul(y % m, 668265263) + Math.imul(k, 1274126177); h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
  const noise = (x, y, m, k) => { const i = x | 0, j = y | 0, u = x - i, v = y - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (hash(i, j, m, k) * (1 - s) + hash(i + 1, j, m, k) * s) * (1 - t) + (hash(i, j + 1, m, k) * (1 - s) + hash(i + 1, j + 1, m, k) * s) * t; };
  for (let c = 0; c < 2; c++) {
    const f = new Float32Array(n * n); let lo = 9, hi = -9;
    for (let i = 0; i < n * n; i++) { let v = 0; for (let o = 0, m = 4 + c * 3, a = .5; o < 4; o++, m *= 2, a *= .5) v += a * noise(i % n / n * m, (i / n | 0) / n * m, m, o + c * 9 + 1); f[i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < n * n; i++) px[i * 2 + c] = (f[i] - lo) / (hi - lo) * 255;
  }
  const t = new THREE.DataTexture(px, n, n, THREE.RGFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
/** turn = -1: this player looks at the land from the other side (an online guest), so the map lies the other way round for him.
 * k = (glide between the two looks 0..1, hero view 0..1, seconds, brightness of remembered land); veil = the paper's colour and how strong its stains are (sky.js sets both by time of day). */
export const FOW = { map: { value: tex }, turn: { value: 1 }, puff: { value: billows() }, ink: { value: new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RedFormat) }, on: { value: 0 }, cam: { value: new THREE.Matrix4() }, mist: { value: 0 }, mistTop: { value: 1.6 }, k: { value: new THREE.Vector4(1, 0, 0, .5) }, veil: { value: new THREE.Vector4(.3, .28, .23, .45) }, cut: { value: new THREE.Vector4(0, 0, 0, 0) } }; // cut: hero view, where you stand and how wide a gap is thinned in the leaves between you and the camera

let pen = null;
/** Have the map's drawings done: one at a time while the title is up, or all that are left at once (now) when a match begins. */
export function inkMap(now) {
  if (pen === true) return; pen ||= inkDrawings();
  do { const r = pen.next(); if (r.done) { r.value.needsUpdate = true; FOW.ink.value = r.value; pen = true; return; } } while (now === true);
  setTimeout(inkMap, 60);
}

// --- shader patch: every material that uses scene fog also gets fog of war ---
// FOW_LAND marks the big sheets (terrain, water, far mountains): they are veiled spot by spot. Everything else is veiled as a whole, by
// where it stands, and from above not drawn at all while that spot was never seen (so no shape gives away a mine, a wood or a camp).
// FOW_FADE marks see-through puffs (smoke, sparks): they fade out instead of taking the paper's colour.
// FOW_RIM (ground, water, crags) = how far a spot has given way to the old map, which goes on round the edge of the world, seen from above. Behind the hills along the
// border there is nothing; and hills that stand between you and the land are cut away, so on your side the paper begins where the cut is.
const SHOW = .5; // how well known (0..1, softened edge) a spot must be before the things standing on it are drawn and can be tapped
const C = THREE.ShaderChunk, LOOK = at => `clamp(${at} / ${S}.0, ${(.5 / S).toFixed(5)}, ${(1 - .5 / S).toFixed(5)})`;
C.fog_pars_vertex += '\n#ifdef USE_FOG\n varying vec2 vFowW, vFowO; varying float vFowY; uniform mat4 fowCam; uniform sampler2D fowMap; uniform float fowOn; uniform vec4 fowK;\n#endif\n';
C.fog_pars_fragment += `
#if defined(USE_FOG) && defined(FOW_LAND)
 uniform sampler2D fowInk; uniform float fowTurn;
 vec4 fowDice(vec2 p) { vec4 q = fract(p.xyxy * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
 // what is drawn at this spot of the sheet (s, in metres; px = metres to a pixel): strewn drawings that stand upright as you first see the land, and a chart's long thin lines
 float fowDraw(vec2 s, float px) {
  vec2 m = vec2(s.x + s.y, s.x - s.y) * vec2(0.0786, 0.0673) * fowTurn; m.y += 7.0 * fract(sin(floor(m.x) * 12.9898) * 43758.5453); vec2 c = floor(m); vec4 h = fowDice(c + 40.0), r = fowDice(c + 171.0); float ink = 0.0; // (squares of 9 x 10.5 m, which from above look about as wide as high, in columns that begin anywhere)
  if (h.x < 0.64) {
   float k = r.x < 0.05 ? 13.0 + floor(r.x * 60.0) : floor(h.x * 20.3), z = 0.78 + 0.2 * h.y; vec2 q = (m - c - 0.5 - (h.zw - 0.5) * (1.0 - z)) / z + 0.5; if (k == 14.0 && fowTurn < 0.0) q = 1.0 - q; // (the compass shows north, whichever way the map lies)
   if (min(q.x, q.y) > 0.0 && max(q.x, q.y) < 1.0) ink = textureLod(fowInk, (vec2(mod(k, 4.0), floor(k * 0.25)) + vec2(q.x, 1.0 - q.y)) * 0.25, clamp(log2(px * 28.0 / z), 0.0, 4.5)).r;
  }
  vec4 l = abs(fract(vec4(s.x, s.y, s.x + s.y, s.x - s.y) / 72.0 + 0.5) - 0.5) * vec4(72.0, 72.0, 50.9, 50.9); float w = max(0.05, px);
  return max(ink, 0.3 * (1.0 - smoothstep(w * 0.5, w * 1.5, min(min(l.x, l.y), min(l.z, l.w)))));
 }
#endif
`;
C.fog_vertex += `
#ifdef USE_FOG
  vec4 fowWP = fowCam * vec4(mvPosition.xyz, 1.0); vFowW = fowWP.xz; vFowY = fowWP.y; vFowO = vec2(-1.0);
  #ifndef FOW_LAND
  if (fowOn > 0.5) {
    #ifdef USE_INSTANCING
    vec2 fowP = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz;
    #else
    vec2 fowP = modelMatrix[3].xz;
    #endif
    if (fowP.x != 0.0 || fowP.y != 0.0) { // (what was built in world coordinates stands at 0, 0: spot by spot as well)
      vec4 fowT = textureLod(fowMap, ${LOOK('fowP')}, 0.0); vFowO = mix(fowT.ba, fowT.rg, fowK.x);
      vFowO.x = smoothstep(${SHOW - .1}, ${SHOW + .15}, vFowO.x); float fowG = max(vFowO.x, step(0.5, fowK.y));
      if (fowG < 1.0) { // half known: it rises out of the ground as the land is uncovered; unknown: not drawn
        #ifdef USE_INSTANCING
        vec4 fowB = projectionMatrix * viewMatrix * modelMatrix * vec4(instanceMatrix[3].xyz, 1.0);
        #else
        vec4 fowB = projectionMatrix * viewMatrix * vec4(modelMatrix[3].xyz, 1.0);
        #endif
        gl_Position = fowG > 0.01 ? mix(fowB, gl_Position, fowG) : vec4(0.0, 0.0, 2.0, 1.0);
      }
    }
  }
  #if defined(FOW_RIM) && defined(USE_INSTANCING)
  if (fowRim((modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xz) > 0.45) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // (crags on a hill that is cut away go with it)
  #endif
  #endif
#endif
`;
C.fog_pars_fragment += '\n#ifdef USE_FOG\n varying vec2 vFowW, vFowO; varying float vFowY; uniform sampler2D fowMap, fowPuff; uniform float fowOn, fowMist, fowMistTop; uniform vec4 fowK, fowVeil, fowCut;\n#endif\n';
const RIM_FN = `
 float fowRimSeen(vec2 w, vec2 eye) {
  vec2 e = min(w, ${S}.0 - w); if (min(e.x, e.y) > 14.0) return 0.0;
  vec2 c = smoothstep(-0.1, 0.5, sign(w - ${S / 2}.0) * normalize(eye - w + 1e-3)), f = 1.0 - smoothstep(mix(vec2(-1.0), vec2(8.0), c), mix(vec2(5.0), vec2(13.5), c), e); // (c: the camera looks in over this side)
  return max(f.x, f.y) * (1.0 - fowK.y);
 }
`, RIM = `
#if defined(USE_FOG) && defined(FOW_RIM)
${RIM_FN}
 float fowRim(vec2 w) { return fowRimSeen(w, cameraPosition.xz); }
#endif
`;
/** For passes that only know the finished picture's depth (contact shadows, main.js): how much of the spot v (as the camera sees it) is paper, 0..1. */
export const PAPER = { glsl: `
 uniform sampler2D fowMap; uniform mat4 fowCam; uniform float fowOn; uniform vec4 fowK;
${RIM_FN}
 float fowPaper(vec3 v) { vec2 w = (fowCam * vec4(v, 1.0)).xz; float paper = fowRimSeen(w, fowCam[3].xz); if (fowOn > 0.5) { vec4 t = texture2D(fowMap, ${LOOK('w')}); paper = max(paper, (1.0 - smoothstep(0.02, 1.0, mix(t.b, t.r, fowK.x))) * (1.0 - fowK.y)); } return paper; }
`, uniforms: { fowMap: FOW.map, fowCam: FOW.cam, fowOn: FOW.on, fowK: FOW.k } };
C.fog_pars_vertex += RIM; C.fog_pars_fragment += RIM;
C.fog_fragment += `
#ifdef USE_FOG
#ifdef SEE_THROUGH
  if (fowCut.w > 0.0) { vec3 cp = vec3(vFowW.x, vFowY, vFowW.y) - cameraPosition, ax = fowCut.xyz - cameraPosition; float L = length(ax), at = dot(cp, ax) / L;
    float gone = 1.0 - smoothstep(1.7, 3.6, length(cp)); if (at < L + 0.5) gone = max(gone, 1.0 - smoothstep(fowCut.w * 0.55, fowCut.w, length(cp - ax * (clamp(at, 0.0, L) / L))));
    if (gone > fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard; }
#endif
  // valley mist: a soft white layer lying in the low ground (rivers, hollows), thickest at dawn and in misty weather
  if (fowMist > 0.001) { float mh = 1.0 - smoothstep(-0.8, fowMistTop, vFowY); float wob = 0.75 + 0.25 * sin(vFowW.x * 0.21 + vFowW.y * 0.17) * sin(vFowW.y * 0.13 - vFowW.x * 0.07);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * 1.04, clamp(fowMist * mh * wob, 0.0, 0.85)); }
  vec2 fowV = vec2(1.0); // (explored, in sight)
  if (fowOn > 0.5) {
    fowV = vFowO; // past the edge of the map its edge counts
    if (fowV.x < 0.0) { vec4 fowT = texture2D(fowMap, ${LOOK('vFowW')}); fowV = mix(fowT.ba, fowT.rg, fowK.x); fowV.x = smoothstep(0.02, 1.0, fowV.x); }
    else fowV.x = min(1.0, fowV.x * 2.2); // (things that have only half risen: small, but soon in their own colours, not grey ghosts)
    fowV.y = smoothstep(0.02, 1.0, fowV.y);
    #ifdef FOW_FADE
    gl_FragColor.a *= fowV.x * mix(1.0, fowV.y, 0.5);
    #else
    if (fowV.y < 0.999) { // remembered: faded and a little grey (hero view: almost as it is)
      vec3 fowG = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11))), 0.3 * (1.0 - fowK.y)) * mix(fowK.w, 0.92, fowK.y);
      gl_FragColor.rgb = mix(fowG, gl_FragColor.rgb, fowV.y);
    }
    #endif
  }
  #ifndef FOW_FADE
    #ifdef FOW_RIM
    fowV.x = min(fowV.x, 1.0 - FOW_RIM);
    #endif
    // the old map is one flat sheet, whatever the land under it does: the spot where your look through this point meets it
    vec2 fowQ = cameraPosition.xz + (vFowW - cameraPosition.xz) * clamp(cameraPosition.y / max(cameraPosition.y - vFowY, 0.01), 0.3, 4.0);
    #ifdef FOW_LAND
    float fowPx = max(length(dFdx(fowQ)), length(dFdy(fowQ))); // (metres to a pixel; asked for out here, where every pixel comes by)
    if (fowV.x > 0.0 && fowV.x < 1.0) fowV.x = mix(smoothstep(0.12, 0.88, fowV.x + (texture2D(fowPuff, fowQ * 0.083).r - 0.5) * 1.5 * fowV.x * (1.0 - fowV.x) * 2.0), fowV.x, fowK.y); // a ragged edge, as if the land were painted in
    #endif
    if (fowV.x < 0.999) { // never seen
      float stain = (texture2D(fowPuff, fowQ * 0.0113).r - 0.5) * 0.5 + (texture2D(fowPuff, fowQ * 0.047).g - 0.5) * 0.3 + (texture2D(fowPuff, fowQ * vec2(0.71, 0.19)).g - 0.5) * 0.16;
      vec3 veil = fowVeil.rgb * (1.0 + fowVeil.w * stain) * (1.0 - 0.34 * smoothstep(0.0, 0.7, fowV.x)); float haze = mix(0.3, 0.95, smoothstep(8.0, 70.0, vFogDepth)); // (darker towards the edge, like singed paper)
      #ifdef FOW_LAND
      if (fowK.y < 0.999) veil *= mix(vec3(1.0), fowVeil.w > 0.6 ? vec3(0.3, 0.235, 0.18) : vec3(0.58, 0.52, 0.46), 0.78 * fowDraw(fowQ, fowPx));
      #endif
      #ifdef FOW_RELIEF
      haze = max(haze, 0.92 - 0.92 * smoothstep(0.35, 0.8, dot(normalize(vNormal), viewMatrix[1].xyz))); // (hero view: a cliff whose crags aren't drawn yet is no more than a pale shape)
      #endif
      veil = mix(veil, fogColor, 0.5 * smoothstep(80.0, 260.0, vFogDepth));
      if (fowK.y > 0.001) veil = mix(veil, mix(gl_FragColor.rgb, fogColor, haze), fowK.y); // hero view: haze, thicker with distance
      gl_FragColor.rgb = mix(veil, gl_FragColor.rgb, fowV.x);
      #ifdef FOW_LAND
      gl_FragColor.a = mix(1.0, gl_FragColor.a, max(fowV.x, fowK.y)); // the paper hides the river bed too
      #endif
    }
  #endif
#endif
`;

// hand the fog-of-war uniforms to every material, including ones with their own onBeforeCompile
const P = THREE.Material.prototype;
Object.defineProperty(P, 'onBeforeCompile', {
  configurable: true,
  get() { return this._fowObc || (this._fowObc = (sh, r) => { sh.uniforms.fowMap = FOW.map; sh.uniforms.fowOn = FOW.on; sh.uniforms.fowCam = FOW.cam; sh.uniforms.fowMist = FOW.mist; sh.uniforms.fowMistTop = FOW.mistTop; sh.uniforms.fowK = FOW.k; sh.uniforms.fowVeil = FOW.veil; sh.uniforms.fowPuff = FOW.puff; sh.uniforms.fowInk = FOW.ink; sh.uniforms.fowTurn = FOW.turn; sh.uniforms.fowCut = FOW.cut; this._userObc?.(sh, r); }); },
  set(fn) { this._userObc = fn; },
});
P.customProgramCacheKey = function () { return this._userObc ? this._userObc.toString() : ''; };

/** Sight range (cells) by unit/building. */
export function sightOf(e) {
  if (e.kind === 'bld') return e.type === 'outpost' ? 21 : e.type === 'sentry' ? 15 : e.type === 'tower' ? 14 : e.size / 2 + (e.type === 'hall' ? 9 : 5);
  const d = e.d; if (d.hero) return 13; if (e.type === 'lightcav') return 16; if (e.type === 'peasant') return 7;
  return (d.acq || 6) + (d.horse ? 4 : 2);
}

export class FogOfWar {
  /** things = resources and animals: they too stay hidden (and can't be tapped) while the spot they stand on was never seen. */
  constructor(game, on = true, things = []) {
    this.g = game; this.on = on; this.things = things; this.beasts = things.filter(r => r.animal); this.eyes = []; this.show = []; this.vis = new Uint8Array(S * S); this.seen = new Uint8Array(S * S); this.t = 0; this.fresh = true;
    this.a = new Float32Array(S * S); this.b = new Float32Array(S * S); // (scratch for softening)
    this.x0 = this.z0 = S; this.x1 = this.z1 = -1; data.fill(on ? 0 : 255); // the box round everything ever seen (and the 6 cells its edge is softened over): only that part of the map needs work
    FOW.on.value = on ? 1 : 0; if (on) this.refresh(true); else this.dispose();
  }
  see(x, z) { if (!this.on) return true; const cx = x | 0, cz = z | 0; return cx >= 0 && cz >= 0 && cx < S && cz < S && this.vis[cz * S + cx] === 1; }
  explored(x, z) { if (!this.on) return true; const cx = x | 0, cz = z | 0; return cx >= 0 && cz >= 0 && cx < S && cz < S && this.seen[cz * S + cx] === 1; }
  stamp(x, z, r) {
    const r2 = r * r, x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(S - 1, Math.ceil(x + r)), z0 = Math.max(0, Math.floor(z - r)), z1 = Math.min(S - 1, Math.ceil(z + r));
    for (let cz = z0; cz <= z1; cz++) { const dz = cz + .5 - z; for (let cx = x0; cx <= x1; cx++) { const dx = cx + .5 - x; if (dx * dx + dz * dz <= r2) { const i = cz * S + cx; this.vis[i] = 1; if (!this.seen[i]) { this.seen[i] = 1; this.fresh = true; if (cx - 6 < this.x0) this.x0 = Math.max(0, cx - 6); if (cx + 6 > this.x1) this.x1 = Math.min(S - 1, cx + 6); if (cz - 6 < this.z0) this.z0 = Math.max(0, cz - 6); if (cz + 6 > this.z1) this.z1 = Math.min(S - 1, cz + 6); } } } }
  }
  /** Average over (2r+1) cells along each row of the box x0..x1, z0..z1; the result comes out turned on its side, so doing it twice blurs both ways. */
  soften(from, to, r, x0, x1, z0, z1) {
    const w = 1 / (2 * r + 1);
    for (let z = z0; z <= z1; z++) {
      const o = z * S; let sum = 0; for (let k = x0 - r; k <= x0 + r; k++) sum += from[o + (k < 0 ? 0 : k < S ? k : S - 1)];
      for (let x = x0; x <= x1; x++) { to[x * S + z] = sum * w; sum += from[o + (x + r + 1 < S ? x + r + 1 : S - 1)] - from[o + (x - r > 0 ? x - r : 0)]; }
    }
  }
  /** Write a map of 0s and 1s into colour channel c with soft edges. They reach inwards only: nothing beyond the border shows. */
  paint(cells, c) {
    const { a, b, x0, x1, z0, z1 } = this; this.soften(cells, a, 2, x0, x1, z0, z1); this.soften(a, b, 2, z0, z1, x0, x1); this.soften(b, a, 1, x0, x1, z0, z1); this.soften(a, b, 1, z0, z1, x0, x1);
    for (let z = z0; z <= z1; z++) for (let i = z * S + x0, e = z * S + x1; i <= e; i++) data[i * 4 + c] = b[i] > .5 ? (b[i] - .5) * 510 : 0;
  }
  /** The look before becomes the starting point of the next glide. */
  shift() { for (let z = this.z0; z <= this.z1; z++) for (let j = (z * S + this.x0) * 4, e = (z * S + this.x1) * 4; j <= e; j += 4) { data[j + 2] = data[j]; data[j + 3] = data[j + 1]; } }
  /** Look round again. jump = show it at once (new game, loaded game) instead of gliding there. */
  refresh(jump) {
    const g = this.g; this.vis.fill(0);
    const k = g.sightMul?.() ?? 1;
    for (const u of g.units) if (u.alive && u.team === 0) this.stamp(u.x, u.z, sightOf(u) * k);
    for (const b of g.blds) if (b.alive && b.team === 0) this.stamp(b.x, b.z, sightOf(b) * Math.max(.85, k));
    for (const e of this.eyes) this.stamp(e.x, e.z, e.r); // (places the tutorial shows you)
    for (const e of this.show) this.stamp(e.x, e.z, e.r); // (and those a scene looks at: story.js)
    this.shift(); if (this.fresh) this.paint(this.seen, 0);
    this.paint(this.vis, 1); if (jump) this.shift();
    tex.needsUpdate = true;
    for (const b of g.blds) if (b.alive && b.team !== 0) { const v = this.explored(b.x, b.z); b.mesh.visible = v && (b.built || !b.d.sky); if (b.scaffold) b.scaffold.visible = v; b.fowHidden = !v; }
    for (const r of this.fresh ? this.things : this.beasts) r.fowHidden = data[((r.z | 0) * S + (r.x | 0)) * 4] < SHOW * 255; // (as drawn: see SHOW)
    this.fresh = false;
  }
  /** Fill the minimap's cover (RGBA per cell): the same old paper over unknown land, remembered land a little darker. */
  mini(d) {
    const puff = FOW.puff.value.image.data;
    for (let z = 0, j = 0; z < S; z++) for (let x = 0; x < S; x++, j += 4) {
      const hid = 1 - Math.min(1, data[j] / 130), dim = .42 * (1 - data[j + 1] / 255) * (1 - hid), a = hid + dim;
      if (a <= 0) { d[j + 3] = 0; continue; }
      const m = hid ? hid / a * (.8 + puff[((z >> 1 & 127) * 128 + (x >> 1 & 127)) * 2] / 640) : 0; d[j] = 172 * m; d[j + 1] = 150 * m; d[j + 2] = 110 * m; d[j + 3] = a * 255;
    }
  }
  update(dt) { if (!this.on) return; if ((this.t -= dt) <= 0) { this.t = .2; this.refresh(); } FOW.k.value.x = 1 - Math.max(0, this.t) / .2; }
  revealAll() { this.seen.fill(1); this.bounds(); }
  bounds() { this.x0 = this.z0 = S; this.x1 = this.z1 = -1; for (let i = 0; i < S * S; i++) if (this.seen[i]) { const x = i % S, z = i / S | 0; this.x0 = Math.min(this.x0, Math.max(0, x - 6)); this.x1 = Math.max(this.x1, Math.min(S - 1, x + 6)); this.z0 = Math.min(this.z0, Math.max(0, z - 6)); this.z1 = Math.max(this.z1, Math.min(S - 1, z + 6)); } this.fresh = true; }
  save() { if (!this.on) return null; let s = ''; for (let i = 0; i < S * S; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b |= this.seen[i + k] << k; s += String.fromCharCode(b); } return btoa(s); }
  load(str) { if (!str || !this.on) return; const s = atob(str); for (let i = 0; i < s.length; i++) { const b = s.charCodeAt(i); for (let k = 0; k < 8; k++) this.seen[i * 8 + k] = (b >> k) & 1; } data.fill(0); this.bounds(); this.refresh(true); }
  dispose() { FOW.on.value = 0; this.fresh = true; for (const b of this.g.blds) { if (b.mesh) b.mesh.visible = true; if (b.scaffold) b.scaffold.visible = true; b.fowHidden = false; } for (const r of this.things) r.fowHidden = false; }
}
