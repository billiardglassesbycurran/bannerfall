// Node loader: the real simulation files, with everything that only draws replaced by empty stand-ins.
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
const STUB = {
  three: `
export class Vector3 { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; } addScaledVector(v, k) { this.x += v.x * k; this.y += v.y * k; this.z += v.z * k; return this; } normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } setScalar(k) { this.x = this.y = this.z = k; return this; } clone() { return new Vector3(this.x, this.y, this.z); } }
class Any { constructor() { this.position = new Vector3(); this.scale = new Vector3(1, 1, 1); this.rotation = { x: 0, y: 0, z: 0, set() { return this; }, copy() { return this; } }; this.children = []; this.quaternion = { copy() { return this; }, set() { return this; }, setFromUnitVectors() { return this; }, setFromAxisAngle() { return this; }, multiply() { return this; } }; this.userData = {}; this.material = { opacity: 1, clone() { return { opacity: 1 }; } }; this.geometry = {}; this.isMesh = true; }
  add() { return this; } remove() { return this; } traverse() {} updateMatrixWorld() {} updateMatrix() {} lookAt() {} removeFromParent() {} rotateX() { return this; } rotateY() { return this; } translate() { return this; } setRGB() { return this; } setHSL() { return this; } setHex() { return this; } lerp() { return this; } copy() { return this; } clone() { return this; } getHex() { return 0; } set() { return this; } multiplyScalar() { return this; } }
class Geo { rotateX() { return this; } rotateY() { return this; } rotateZ() { return this; } translate() { return this; } scale() { return this; } }
export { Any as Mesh, Any as Group, Any as Color, Any as MeshBasicMaterial, Any as MeshStandardMaterial, Any as MeshLambertMaterial, Any as ShaderMaterial, Any as Matrix4, Any as Quaternion, Any as Euler, Any as InstancedMesh, Any as Vector4, Any as Vector2, Any as Object3D, Any as CanvasTexture, Any as DataTexture };
export { Geo as PlaneGeometry, Geo as SphereGeometry, Geo as DodecahedronGeometry, Geo as CylinderGeometry, Geo as BoxGeometry, Geo as BufferGeometry, Geo as ConeGeometry, Geo as CircleGeometry, Geo as RingGeometry, Geo as TorusGeometry, Geo as IcosahedronGeometry };
export class Box3 { constructor() { this.min = new Vector3(-1, 0, -1); this.max = new Vector3(1, 4, 1); } setFromObject() { return this; } expandByScalar() { return this; } getCenter(v) { return v; } getSize(v) { return v; } getBoundingSphere(b) { return b; } }
export const BackSide = 1, DoubleSide = 2;`,
  geo: `const n = () => ({}); export const M = {}, P = {}, U = { time: { value: 0 }, wind: { value: 0 } }, TEXMAT = new Map(), twin = n; export class Builder { add() { return this; } addBaked() { return this; } build() { return {}; } } export const bake = n, jitter = n, shadeAO = n, initMaterials = n;`,
  models: `import { Mesh } from 'three'; const n = () => ({}); export const buildingMesh = () => new Mesh(), buildingGeo = n, arrowGeo = {}, boltGeo = {}, stoneGeo = {}, ringGeo = {}, wakeMaterial = () => ({ clone: n }), SHIP_LEN = {}, scaffoldGeo = n, TEAM = [{}, {}], RING_COL = [0, 0], TEAM_CSS = ['#fff', '#fff']; export class TeamRings { update() {} dispose() {} }`,
  textures: `const n = () => ({}); export const tileFbm = n, cloudTexture = n, detailTexture = n, planksTexture = n, sailTexture = n, foamTexture = n, groundTextures = n;`,
  gltfmodels: `export const GM = {}, GLASS = []; export const buildingParts = () => null, fitK = () => 1;`,
  raise: `export class Raise { constructor() {} to() {} done() {} drop() {} dispose() {} }`,
  nature: `export const NAT = {};`, assets: `export const A = {};`,
  fow: `export const FOW = { dark: { value: 0 } }; export class FogOfWar {}`,
};
const root = process.env.BF_ROOT || fileURLToPath(new URL('../..', import.meta.url)).replace(/\/$/, ''), S = root + '/src/'; // (the game this folder belongs to, or a copy with other numbers)
registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('@bf/')) return { url: 'file://' + S + spec.slice(4), shortCircuit: true };
    if (spec === 'three') return { url: 'stub:three', shortCircuit: true };
    const m = /^\.\/(geo|models|textures|gltfmodels|nature|assets|fow|raise)\.js$/.exec(spec); if (m) return { url: 'stub:' + m[1], shortCircuit: true };
    return next(spec, ctx);
  },
  load(url, ctx, next) { if (url.startsWith('stub:')) return { format: 'module', source: STUB[url.slice(5)], shortCircuit: true }; if (url.startsWith('file:') && url.includes('/src/')) return next(url, { ...ctx, format: 'module' }); return next(url, ctx); },
});
// whatever else the sources ask these stand-ins for: an empty thing of that name
import fs from 'node:fs';
{ const all = fs.readdirSync(S).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(S + f, 'utf8')), have = (src, n) => new RegExp('\\b' + n.replace('$', '\\$') + '\\b').test(src);
  const T = new Set(); for (const t of all) for (const m of t.matchAll(/\bTHREE\.([A-Za-z_]\w*)/g)) T.add(m[1]);
  const miss = [...T].filter(n => !have(STUB.three, n)); if (miss.length) STUB.three += '\nexport { ' + miss.map(n => 'Any as ' + n).join(', ') + ' };';
  for (const k of Object.keys(STUB)) if (k !== 'three') { const N = new Set(); for (const t of all) for (const m of t.matchAll(new RegExp("import\\s*\\{([^}]*)\\}\\s*from\\s*'\\./" + k + "\\.js'", 'g'))) for (const n of m[1].split(',')) { const x = n.trim().split(/\s+as\s+/)[0]; if (x) N.add(x); }
    const mm = [...N].filter(n => !have(STUB[k], n)); if (mm.length) STUB[k] += '\nconst __n = () => ({}); export const ' + mm.map(n => n + ' = __n').join(', ') + ';'; } }
export const SRC = S;
