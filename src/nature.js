// Photo-scanned nature pieces from Poly Haven (CC0): six mossy rocks, a tree stump and a fallen log. They were made small for
// phones by tools/blender/nature.py (a few hundred triangles each, 512px colour + bump maps) and live in assets/nature.
// world.js scatters them as instanced meshes; if they fail to load, the game keeps its simple built-in rocks.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { file } from './util.js';

// v0.52: props.glb (barrel, crate, bucket, fire pit, hatchet, pickaxe, castle door, kite shield) and cliffs.glb (boulder, rock face,
// cliff), slimmed by tools/blender/props.py. Both are optional: NAT.props / NAT.cliffs map a name to its pieces [{ geo, mat }].
/** Gold in the rock: boulders whose tint has a blue below zero (world.js, gold mines) get shining veins; all others are left alone. */
function ore(sh) {
  sh.vertexShader = 'varying vec3 vOre;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vOre = position;');
  sh.fragmentShader = `varying vec3 vOre;
    float oh(vec3 p) { p = fract(p * 0.3183099 + 0.1) * 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float on(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(1.0, 0.0);
      return mix(mix(mix(oh(i), oh(i + e.xyy), f.x), mix(oh(i + e.yxy), oh(i + e.xxy), f.x), f.y), mix(mix(oh(i + e.yyx), oh(i + e.xyx), f.x), mix(oh(i + e.yxx), oh(i + e.xxx), f.x), f.y), f.z); }
    float gOre = 0.0;
    ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef USE_COLOR
      if (vColor.b < 0.0) {
        diffuseColor.b = -diffuseColor.b; vec3 q = vOre * 1.5; float g = on(q * 26.0), h = on(q * 11.0); q += (vec3(on(q * 2.1), on(q * 2.1 + 5.0), on(q * 2.1 + 11.0)) - 0.5) * 0.9 + (h - 0.5) * 0.05;
        float a = abs(on(q * 1.5 + 4.0) - 0.5) + 0.02 * g, b = abs(on(q * 3.9 + 9.0) - 0.5) + 0.03 * g, m = on(q * 1.9 + 2.0); // two sets of veins, frayed at the edges
        gOre = max((1.0 - smoothstep(0.018, 0.034, a)) * smoothstep(0.3, 0.42, h), (1.0 - smoothstep(0.026, 0.05, b)) * smoothstep(0.5, 0.6, m) * smoothstep(0.34, 0.5, h));
        gOre = max(gOre, smoothstep(0.75, 0.8, g) * (1.0 - smoothstep(0.05, 0.16, a)) * 0.9); // specks round the veins
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.3 * smoothstep(0.14, 0.03, a)), vec3(1.0, 0.56, 0.1) * (0.55 + 0.8 * g), gOre);
      }
      #endif`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.36, gOre);').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix(metalnessFactor, 0.7, gOre);')
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.2, 0.095, 0.01) * gOre;');
}
export const NAT = { ok: false, rocks: [], stump: null, log: null, props: null, cliffs: null };
export async function loadNature(pbr) {
  try {
    const loader = new GLTFLoader(), v = window.BF_VERSION || '', base = new URL('../assets/nature/', import.meta.url).href.split('?')[0];
    const get = f => file(`${base}${f}?v=${v}`).then(b => loader.parseAsync(b, base));
    const [rocks, stump, log] = await Promise.all(['rocks.glb', 'stump.glb', 'log.glb'].map(get));
    const mats = new Map();
    const mat = m => {
      if (!mats.has(m)) mats.set(m, pbr
        ? new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughness: .92, metalness: 0, envMapIntensity: .45 })
        : new THREE.MeshLambertMaterial({ map: m.map }));
      return mats.get(m);
    };
    const pieces = g => {
      const out = []; g.scene.updateMatrixWorld(true);
      g.scene.traverse(o => { if (o.isMesh) out.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: mat(o.material) }); });
      return out;
    };
    NAT.rocks = pieces(rocks); for (const m of new Set(NAT.rocks.map(p => p.mat))) m.onBeforeCompile = ore; NAT.stump = pieces(stump)[0]; NAT.log = pieces(log)[0]; NAT.log?.mat.color.setScalar(1.9); // (photographed wet: in the shade of a wood it was a black hole)
    NAT.ok = NAT.rocks.length > 0 && !!NAT.stump && !!NAT.log;
    const named = async f => { // one entry per named object in the file
      const g = await get(f), out = {}; g.scene.updateMatrixWorld(true);
      for (const top of g.scene.children) { const list = []; top.traverse(o => { if (o.isMesh) list.push({ geo: o.geometry.clone().applyMatrix4(o.matrixWorld), mat: mat(o.material) }); }); if (list.length) out[top.name] = list; }
      return out;
    };
    for (const [k, f] of [['props', 'props.glb'], ['cliffs', 'cliffs.glb']]) try { NAT[k] = await named(f); } catch (e) { console.info('Optional nature file not loaded:', f, e); }
  } catch (e) { console.warn('Nature models unavailable, using simple rocks.', e); }
  return NAT;
}
