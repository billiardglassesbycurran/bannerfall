// What you see of yourself in 1st person: the weapon, the hands that hold it, the sleeve or steel on your arms, a shield if
// you carry one, and a bow that really draws. Everything is placed in the camera's own space (x right, y up, z towards you),
// as a chain of poses: where the grip is, which way the weapon points, and how it is rolled.
import * as THREE from 'three';
import { ANIM, gearGeo, limb } from './anim.js';
import { M } from './geo.js';
import { TEAM } from './models.js';

const P = (p, d, roll = 0) => ({ p: new THREE.Vector3(...p), d: new THREE.Vector3(...d).normalize(), r: roll });
// each blow: raised, landing, followed through. Sword cuts go right to left, back again, and the last of a combo comes down from above
const SWORD = {
  rest: P([.27, -.37, -.62], [-.2, .84, -.5], .5), low: P([.3, -.47, -.6], [.12, .5, -.85], .35), block: P([.22, -.26, -.62], [-.92, .36, -.12], 1.3),
  cuts: [[P([.44, -.1, -.5], [.62, .76, .18], 0), P([.1, -.17, -.78], [-.3, .2, -.93], 0), P([-.34, -.34, -.55], [-.95, -.2, -.22], 0)],
    [P([-.2, -.12, -.5], [-.86, .5, .1], 3.1), P([.1, -.2, -.78], [.3, .14, -.94], 3.1), P([.52, -.34, -.5], [.95, -.14, -.28], 3.1)],
    [P([.18, .1, -.42], [.12, .86, .5], 1.57), P([.1, -.18, -.8], [-.04, .12, -1], 1.57), P([.05, -.56, -.68], [-.1, -.62, -.78], 1.57)]],
};
const SPEAR = {
  rest: P([.27, -.36, -.42], [-.1, .3, -.95]), low: P([.3, -.42, -.42], [-.05, .5, -.86]), block: P([.2, -.3, -.55], [-.8, .56, -.2]),
  cuts: [[P([.34, -.3, -.16], [-.12, .1, -1]), P([.13, -.23, -.86], [-.07, .05, -1]), P([.16, -.26, -.7], [-.08, .1, -1])], [P([.32, -.12, -.16], [-.12, -.04, -1]), P([.12, -.15, -.86], [-.06, -.08, -1]), P([.16, -.22, -.7], [-.08, .02, -1])]],
};
const STAFF = { rest: P([.35, -.39, -.68], [-.02, .5, -.86]), low: P([.35, -.45, -.64], [.02, .7, -.71]), block: P([.2, -.36, -.6], [-.72, .68, -.15]), cuts: [[P([.4, -.36, -.52], [.1, .78, -.62]), P([.16, -.34, -.86], [-.06, .34, -.93]), P([.2, -.4, -.8], [-.04, .46, -.88])]] };
const SET = { spear: SPEAR, halberd: SPEAR, staff: STAFF, archstaff: STAFF };
const TIP = { staff: .75, archstaff: .87 }; // where the crystal sits, up from the grip
const SWORDS = { greatsword: [1.22, .046, .3, 2], kingsword: [1.24, .054, .3, 2], longsword: [.88, .037, .15, 1], gladius: [.64, .045, .14, 1] }; // blade length, half width, grip, hands

const HAFTED = { sunmace: [1, 1], warhammer: [2, .86], emberblade: [1, 1], runeaxe: [2, .9, Math.PI / 2] }; // the power heroes' weapons, as they are carried: hands, size, turn round the shaft (the broad side of the blades to the eye)

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _x = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _e = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const ease = (a, b, v) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** Which weapon a kind of soldier holds, and whether he has a shield. */
function kit(u) {
  const d = ANIM.kinds[ANIM.mounts[u.type]?.[1] || u.type]; if (u.d.ship || u.d.fly || u.d.beast || u.d.cls === 'siege' || (!d && !u.d.hero)) return null; if (u.d.sky && (u.d.hover || u.type === 'peasant')) return null; if (u.d.pulse) return ANIM.rigs.ironclad ? { w: 'arm', shield: '' } : null; if (u.d.sky) return ANIM.rigs[u.type] ? { w: u.d.flame ? 'burners' : 'rifle', shield: '', of: u.type } : null;
  const all = [...(d?.gear || []), ...(d?.tools || [])], w = d?.ranged === 'bow' ? 'bow' : all.find(n => SWORDS[n] || SET[n] || HAFTED[n] || n === 'axe' || n === 'bigaxe' || n === 'xbow') || (d?.model === 'brute' ? 'bigaxe' : 'greatsword');
  return { w, more: all.includes('magazine') ? 'magazine' : '', left: all.includes('emberleft'), shield: d?.parts?.includes('Shield') ? (u.type === 'legion' ? 'scutum' : 'heater') : '', arm: u.type === 'thunderaxe' ? 'bare' : u.type === 'emberdancer' || u.type === 'galerider' ? 'leather' : u.d.magic || u.d.heal ? 'cloth' : u.type === 'peasant' || u.type === 'berserker' || u.type === 'centaur' || u.type === 'troll' || u.type === 'demon' ? 'bare' : (u.d.arm || 0) >= 2 || u.d.hero ? 'steel' : 'leather' };
}
/** A blade with bevelled edges and a groove down the middle: its facets catch the light as it moves. */
function bladeGeo(L, W) {
  const T = .011, rows = [[0, 1], [.35, .95], [.72, .84], [.9, .66], [.965, .36]], prof = w => [[w, 0], [w * .56, T], [w * .3, T], [w * .16, T * .45], [-w * .16, T * .45], [-w * .3, T], [-w * .56, T], [-w, 0], [-w * .56, -T], [-w * .3, -T], [-w * .16, -T * .45], [w * .16, -T * .45], [w * .3, -T], [w * .56, -T]];
  const pos = [], tri = (a, b, c) => pos.push(...a, ...b, ...c), ring = ([k, s]) => prof(W * s).map(([x, z]) => [x, L * k, z * (k > .72 ? (1 - k) / .28 * .6 + .4 : 1)]);
  for (let i = 0; i < rows.length - 1; i++) { const A = ring(rows[i]), B = ring(rows[i + 1]), n = A.length; for (let k = 0; k < n; k++) { const j = (k + 1) % n; tri(A[k], B[k], A[j]); tri(A[j], B[k], B[j]); } }
  { const A = ring(rows[rows.length - 1]), tip = [0, L, 0], n = A.length; for (let k = 0; k < n; k++) tri(A[k], tip, A[(k + 1) % n]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}

let haloT = null; /** A soft round glow (for the crystal of a staff). */
function halo() { if (haloT) return haloT; const n = 32, d = new Uint8Array(n * n * 4); for (let i = 0; i < n * n; i++) { const r = Math.hypot(i % n - 15.5, (i / n | 0) - 15.5) / 15.5, v = Math.max(0, 1 - r) ** 2 * 255; d.set([v, v, v, 255], i * 4); } haloT = new THREE.DataTexture(d, n, n); haloT.magFilter = haloT.minFilter = THREE.LinearFilter; haloT.needsUpdate = true; return haloT; }

export class HeldWeapon {
  constructor(app) { this.a = app; this.key = ''; this.kind = ''; this.g = null; this.sway = new THREE.Vector2(); this.low = 0; this.blk = 0; this.side = 0; this.cur = P([0, 0, 0], [0, 1, 0]); this.tmp = P([0, 0, 0], [0, 1, 0]); }
  drop() { this.g?.removeFromParent(); this.g?.traverse(o => { if (o.isMesh && !o.userData.keep) o.geometry.dispose(); }); this.glow = null; for (const m of this.mats || []) m.dispose(); this.g = null; this.key = this.kind = ''; }
  build(u, k) {
    const pbr = !!M.pbr, mats = this.mats = [], S = (color, metalness = 0, roughness = .8, more) => { const m = pbr ? new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: metalness ? 1.25 : .6, ...more }) : new THREE.MeshLambertMaterial({ color, ...more }); mats.push(m); return m; };
    const g = this.g = new THREE.Group(), w = this.w = new THREE.Group(), add = (to, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); to.add(m); return m; };
    const king = k.w === 'kingsword', steel = S(0xd6ccb8, .9, .34, { envMapIntensity: 1 }), brass = S(0xb58d3d, .9, .36), dark = S(0x33241a, 0, .75), wood = S(0x6d4b2d, 0, .7), team = S(TEAM[u.team] ?? 0x888888, 0, .8);
    const hero = u.d.hero && !u.d.magic, glove = k.arm === 'bare' ? S(0xb98a68, 0, .62) : k.arm === 'steel' ? S(u.type === 'dawnwarden' ? 0xc9c1ae : hero ? 0x3f444f : 0x8d9299, .85, .4) : S(0x4a3221, 0, .78), leather = S(0x3e2a1c, 0, .8);
    const sw = SWORDS[k.w]; g.add(w);
    if (k.w === 'arm') { // the Ironclad: his own cannon, cut out of the figure and seen from behind; the barrel slides on its own
      const cut = (bones, to) => { const L = limb('ironclad', TEAM[u.team] ?? 0x888888, bones), pics = pbr ? { roughnessMap: L.mr, metalnessMap: L.mr, normalMap: L.nmap, normalScale: L.nscale, roughness: 1, metalness: 1 } : {}; add(to, L.body, S(0xffffff, 1, 1, { map: L.map, vertexColors: true, ...pics })); const m = new THREE.MeshBasicMaterial({ vertexColors: true }); mats.push(m); add(to, L.glow, m); return m; };
      const turn = new THREE.Group(), b = this.barrel = new THREE.Group(); turn.rotation.y = Math.PI; turn.scale.setScalar(.6); turn.position.set(-.79 * .6, -1.7 * .6, 0); w.add(turn); cut(['foreR', 'gFore'], turn); turn.add(b); this.coils = cut(['barrel', 'gBarrel'], b); g.traverse(o => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; }); this.hands = []; this.sh = null; this.a.scene.add(g); return;
    }
    if (k.w === 'rifle' || k.w === 'burners') { // the Skyborn: their own weapon and fists, cut out of the figure; the rifle points ahead in it, the burners hang down
      const L = limb(k.of, TEAM[u.team] ?? 0x888888, k.w === 'rifle' ? ['gun', 'handL', 'handR', 'G_gun'] : ['foreL', 'foreR', 'G_gun', 'G_gunL']), turn = new THREE.Group(), pics = pbr ? { roughnessMap: L.mr, metalnessMap: L.mr, normalMap: L.nmap, normalScale: L.nscale, roughness: 1, metalness: 1 } : {}, m = this.coils = new THREE.MeshBasicMaterial({ vertexColors: true }); mats.push(m);
      if (k.w === 'rifle') { turn.rotation.y = Math.PI; turn.scale.setScalar(.72); turn.position.set(0, -1.2 * .72, .9 * .72); for (const [x, y, z, rx, ry] of [[.06, -.17, .26, 1.0, .25], [-.13, -.20, -.02, .75, -.85]]) add(w, new THREE.CylinderGeometry(.052, .078, .42, 9), S(0x3b434d, .8, .45), x, y, z, rx, 0, ry); }
      else { turn.rotation.set(Math.PI / 2, Math.PI, 0, 'YXZ'); turn.scale.setScalar(.8); turn.position.set(0, 0, -.95 * .8); }
      w.add(turn); add(turn, L.body, S(0xffffff, 1, 1, { map: L.map, vertexColors: true, ...pics })); add(turn, L.glow, m); g.traverse(o => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; }); this.hands = []; this.sh = null; this.a.scene.add(g); return;
    }
    if (sw) { // sword: blade, guard with down-swept arms, bound grip, pommel
      const [L, W, G] = sw; add(w, bladeGeo(L, W), steel, 0, .1, 0); add(w, new THREE.BoxGeometry(.1, .032, .042), brass, 0, .085, 0); const gw = king || k.w === 'greatsword' ? .19 : .1;
      if (k.w !== 'gladius') for (const s of [-1, 1]) { add(w, new THREE.CylinderGeometry(.011, .016, gw, 8), brass, s * (gw / 2 + .04), .075, 0, 0, 0, s * 1.42); add(w, new THREE.SphereGeometry(.02, 10, 8), brass, s * (gw + .045), .062, 0); }
      add(w, new THREE.CylinderGeometry(.0175, .021, G, 10), dark, 0, .075 - G / 2, 0); for (let i = 0; i < Math.round(G / .05); i++) add(w, new THREE.TorusGeometry(.0205, .0032, 5, 12), leather, 0, .06 - i * .05, 0, Math.PI / 2); add(w, new THREE.SphereGeometry(.033, 12, 10).scale(1, .82, 1), brass, 0, .062 - G, 0);
      if (king) { // the Commander's: a dark groove, a heavier guard with upturned ends, and enamel in his side's colour
        const iron = S(0x2c3038, .85, .4), gem = S(TEAM[u.team] ?? 0x888888, .2, .25); add(w, new THREE.BoxGeometry(W * .3, L * .6, .0165), iron, 0, .1 + L * .3, 0); add(w, new THREE.BoxGeometry(.07, .066, .05), brass, 0, .088, 0);
        for (const s of [-1, 1]) { add(w, new THREE.OctahedronGeometry(.02).scale(1, 1.4, .8), gem, 0, .09, s * .024); add(w, new THREE.OctahedronGeometry(.017).scale(1, 1, .8), gem, 0, .062 - G, s * .027); add(w, new THREE.ConeGeometry(.017, .07, 8), brass, s * (gw + .05), .09, 0, 0, 0, s * -.5); }
      }
    } else if (k.w === 'bow') { // bow: two limbs, a wrapped grip, a string in two halves and an arrow, all moved as you draw
      const R = .78, pts = [], n = 9; for (let i = 0; i <= n; i++) { const a = -.98 + 1.96 * i / n; pts.push(new THREE.Vector3(0, Math.sin(a) * R * .86, (Math.cos(a) - 1) * R * -.62 + (Math.abs(a) > .8 ? -.03 : 0))); }
      add(w, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 26, .0125, 7), wood); add(w, new THREE.CylinderGeometry(.018, .018, .13, 9), dark); this.nockY = pts[n].y; this.nockZ = pts[n].z;
      const line = S(0xe9e2cf, 0, .9); this.str = [add(w, new THREE.CylinderGeometry(.0022, .0022, 1, 4), line), add(w, new THREE.CylinderGeometry(.0022, .0022, 1, 4), line)];
      const a = this.arrow = new THREE.Group(); add(a, new THREE.CylinderGeometry(.0045, .0045, .78, 6).rotateX(Math.PI / 2), S(0xa98a58), 0, 0, -.39); add(a, new THREE.ConeGeometry(.011, .05, 6).rotateX(-Math.PI / 2), steel, 0, 0, -.8); for (let i = 0; i < 3; i++) add(a, new THREE.BoxGeometry(.002, .03, .1), S(0xece6d6), Math.sin(i * 2.09) * .014, Math.cos(i * 2.09) * .014, -.06, 0, 0, -i * 2.09); w.add(a);
    } else { const m = add(w, gearGeo(k.w, k.more), pbr ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .35, roughness: .5, envMapIntensity: 1 }) : new THREE.MeshLambertMaterial({ vertexColors: true })); mats.push(m.material); if (HAFTED[k.w]) { m.scale.setScalar(HAFTED[k.w][1]); m.rotation.y = HAFTED[k.w][2] || 0; } if (TIP[k.w]) { const s = this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), color: 0x8fd6ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); mats.push(s.material); s.position.y = TIP[k.w]; w.add(s); } }
    // hands: a fist round the grip (palm, four curled fingers, thumb), a cuff, and the forearm behind it
    const fist = s => { const h = new THREE.Group(); add(h, new THREE.SphereGeometry(1, 12, 10).scale(.024, .05, .037), glove, s * .034, -.002, .01); for (let i = 0; i < 4; i++) add(h, new THREE.TorusGeometry(.029, .0125, 7, 12, 4.1), glove, 0, .033 - i * .0222, 0, Math.PI / 2, 0, s > 0 ? -.4 : 3.5); add(h, new THREE.CapsuleGeometry(.0125, .034, 3, 7), glove, s * .008, .05, .028, .5, 0, s * .9); return h; };
    const arm = () => { const a = new THREE.Group(), T = (r0, r1, y, l, mat) => add(a, new THREE.CylinderGeometry(r1, r0, l, 12), mat, 0, y, 0); T(.036, .041, .07, .08, glove);
      if (k.arm === 'steel') { T(.05, .042, .15, .1, glove); T(.056, .05, .34, .3, glove); for (const y of [.105, .195, .48]) add(a, new THREE.TorusGeometry(y > .4 ? .057 : .05, .0055, 6, 16), hero ? brass : steel, 0, y, 0, Math.PI / 2); T(.074, .06, .64, .32, team); }
      else if (k.arm === 'bare') { T(.052, .038, .22, .28, glove); T(.06, .053, .5, .32, glove); T(.046, .043, .16, .07, leather); } else { T(.054, .042, .2, .22, leather); for (const y of [.13, .2, .27]) add(a, new THREE.TorusGeometry(.049, .004, 5, 14), dark, 0, y, 0, Math.PI / 2); T(.08, .056, .52, .44, team); } return a; };
    this.hands = []; const hand = (s, at, elbow, on = w) => { const h = fist(s); h.position.set(...at); on.add(h); const a = arm(); g.add(a); this.hands.push({ h, a, e: new THREE.Vector3(...elbow) }); };
    if (k.w === 'bow') { hand(-1, [0, 0, 0], [-.5, -.72, .1]); const h = fist(1); h.rotation.set(.12, .35, -.1); h.scale.setScalar(.88); this.pull = h; w.add(h); const a = arm(); g.add(a); this.hands.push({ h, a, e: new THREE.Vector3(.78, -.46, .1) }); }
    else { hand(1, [0, 0, 0], k.w === 'xbow' ? [.4, -.75, .15] : [.5, -.85, -.05]); if (sw?.[3] === 2 || HAFTED[k.w]?.[0] === 2 || k.w === 'bigaxe' || k.w === 'halberd' || k.w === 'xbow') hand(-1, k.w === 'xbow' ? [0, .34, -.03] : king || k.w === 'greatsword' ? [0, -.125, 0] : [0, k.w === 'halberd' ? .55 : .3, 0], [-.42, -.85, -.1]); }
    if (k.shield) { // the inside of the shield: planks, rim, a boss and the strap your arm goes through
      const s = this.sh = new THREE.Group(), tall = k.shield === 'scutum', W2 = tall ? .33 : .27, H = tall ? .52 : .36, cols = 10, rows = 12, pos = [], idx = [], shape = v => (tall ? 1 : v < 0 ? 1 - (-v) ** 2.2 * .92 : 1), z = x => -.55 * x * x;
      for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const v = r / rows * 2 - 1, x = (c / cols * 2 - 1) * W2 * shape(v); pos.push(x, v * H, z(x / W2 * .42)); } for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c; idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1); }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals(); add(s, sg, S(0x7a5836, 0, .85, { side: THREE.DoubleSide })); const face = add(s, sg.clone(), team, 0, 0, -.012); face.scale.set(1.01, 1.01, 1); team.side = THREE.DoubleSide;
      const edge = []; for (let r = 0; r <= rows; r++) { const v = r / rows * 2 - 1; edge.push(new THREE.Vector3(W2 * shape(v), v * H, z(.42))); } for (let r = rows; r >= 0; r--) { const v = r / rows * 2 - 1; edge.push(new THREE.Vector3(-W2 * shape(v), v * H, z(.42))); } add(s, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true, 'catmullrom', .02), 60, .011, 6), steel);
      for (const x of [-.09, .09]) add(s, new THREE.BoxGeometry(.03, .17, .012), leather, x, 0, .035); add(s, new THREE.BoxGeometry(W2 * 1.7, .035, .014), wood, 0, H * .5, .0); add(s, new THREE.BoxGeometry(W2 * 1.7, .035, .014), wood, 0, -H * .42, .0); g.add(s); hand(-1, [.03, 0, .05], [-.6, -.8, .05], s); this.hands[this.hands.length - 1].h.rotation.z = Math.PI / 2;
    } else if (k.left) { // the other blade of a pair, held like a shield
      const s = this.sh = new THREE.Group(), q = add(s, gearGeo('emberleft'), pbr ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .35, roughness: .5, envMapIntensity: 1 }) : new THREE.MeshLambertMaterial({ vertexColors: true })); mats.push(q.material); q.rotation.set(-.55, .2, -.35); g.add(s); hand(-1, [0, 0, 0], [-.6, -.8, .05], s);
    } else this.sh = null;
    g.traverse(o => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; }); this.a.scene.add(g);
  }
  mixTo(o, b, k) { o.p.lerp(b.p, k); o.d.lerp(b.d, k).normalize(); o.r += (b.r - o.r) * k; return o; }
  copy(o, b) { o.p.copy(b.p); o.d.copy(b.d); o.r = b.r; return o; }
  /** Every frame: place it all in front of the camera. */
  update(dt, u, first, dyaw, dpitch) {
    const k = first && u.alive ? kit(u) : null, key = k ? u.type + u.team : ''; if (key !== this.key) { this.drop(); this.key = key; this.kind = k?.w || ''; if (k) this.build(u, k); } if (!this.g) return;
    const cam = this.a.camera, g = this.g, T = this.a.game.time, set = SET[k.w] || SWORD, C = this.cur, e = 1 - Math.exp(-dt * 10), sp = u.speedNow || 0; g.position.copy(cam.position); g.quaternion.copy(cam.quaternion);
    this.sway.x += (Math.max(-.09, Math.min(.09, dyaw * 1.6)) - this.sway.x) * e; this.sway.y += (Math.max(-.07, Math.min(.07, -dpitch * 1.4)) - this.sway.y) * e; // it trails a little behind as you turn
    this.step = (this.step || 0) + sp * dt * 2.1; const bob = Math.min(1, sp / 4), bx = Math.sin(this.step) * .014 * bob, by = -Math.abs(Math.cos(this.step)) * .018 * bob + Math.sin(T * 1.7) * .003; this.blk += ((u.blocking ? 1 : 0) - this.blk) * (1 - Math.exp(-dt * 18));
    if (k.w === 'arm') { // the coils charge up, the barrel runs back, the whole arm is thrown up and settles again
      const t = u.swingT, up = t < 0 ? 1 + t / (u.blowW || .28) : 0, kick = t >= 0 && t < 1.2 ? Math.min(1, t / .04) * Math.exp(-Math.max(0, t - .04) * 5) : 0, back = t < 0 ? 0 : t < .1 ? Math.min(1, t / .035) : 1 - ease(.1, .55, t), low = ease(.6, 1, sp / (u.d.spd * 1.45)) * .4, heat = t < 0 ? 1 + 1.6 * up : .28 + 1.9 * Math.exp(-t * 14) + .72 * ease(.45, 1, u.drawK ?? 1);
      this.w.position.set(.4 + bx * 1.6 + this.sway.x, -.36 + by * 1.8 + this.sway.y + kick * .05 - low * .14, -.3 + kick * .13); this.w.rotation.set(kick * .16 - low * .35, .06 + low * .12, -kick * .04); this.barrel.position.z = -.24 * back; this.coils.color.setScalar(heat);
    } else if (k.w === 'rifle' || k.w === 'burners') { // three short kicks, or a steady shudder while the flames are out
      const t = u.swingT, gun = k.w === 'rifle'; let kick = 0; if (t >= 0 && t < .6) kick = gun ? [0, .075, .15].reduce((s, d) => s + (t >= d ? Math.exp(-(t - d) * 22) : 0), 0) : Math.sin(T * 80) * .12 * (1 - t / .6); const low = ease(.6, 1, sp / (u.d.spd * 1.45)) * .4;
      this.w.position.set((gun ? .20 : 0) + bx * 1.4 + this.sway.x, (gun ? -.17 : -.27) + by * 1.6 + this.sway.y - low * .1, (gun ? -.50 : -.12) + kick * .035); this.w.rotation.set(kick * .025 - low * .35, (gun ? .05 : 0) + low * .3, 0); this.coils.color.setScalar(t >= 0 && t < .3 ? 2.2 - t * 4 : 1);
    } else if (k.w === 'bow') {
      const t = u.swingT, draw = u.cd > u.d.cd * .72 ? 0 : (u.drawK || 0) * (.35 + .65 * (u.aimK || 0)), pull = this.pullK = (this.pullK || 0) + (draw - (this.pullK || 0)) * (t < .12 ? 1 : 1 - Math.exp(-dt * 14)), z = this.nockZ + .02 + pull * .2; this.w.position.set(-.17 + bx + this.sway.x, -.13 + by + this.sway.y, -.7 + (t >= 0 && t < .12 ? -.03 : 0)); this.w.rotation.set(0, 0, -.3);
      this.str.forEach((s, i) => { const y = (i ? -1 : 1) * this.nockY, dy = -y, dz = z - this.nockZ, l = Math.hypot(dy, dz); s.position.set(0, y / 2, (this.nockZ + z) / 2); s.scale.y = l; s.rotation.x = Math.atan2(dz, dy); }); this.arrow.position.set(.012, .012, z); this.arrow.visible = pull > .02 || u.cd <= 0; this.pull.position.set(.012, 0, z + .015);
    } else if (k.w === 'xbow') { const t = u.swingT, kick = t >= 0 && t < .25 ? (1 - t / .25) ** 2 : 0, r = u.d.cd > 1.5 ? u.drawK ?? 1 : 1, low = ease(.12, .3, r) * (1 - ease(.62, .86, r)), tug = Math.max(0, Math.sin((r - .3) / .3 * Math.PI)) * (r > .3 && r < .6 ? 1 : 0); // after a shot he spans it again: nose down, a haul on the string, and up
      this.w.position.set(.15 + bx + this.sway.x - low * .06, -.27 + by + this.sway.y + kick * .03 - low * .07 + tug * .035, -.34 + kick * .07 - low * .05); this.w.rotation.set(-1.5 + kick * .14 - low * .75, low * .25, low * .3); }
    else {
      const cast = u.cast, wind = Math.max(.12, u.blowW || .2), t = cast?.k === 'spin' ? -9 : cast ? T - cast.at : u.swingT, cut = set.cuts[u.lastMove === 'last' || u.lastMove === 'leap' || cast ? set.cuts.length - 1 : Math.max(0, u.combo || 0) % Math.max(1, set.cuts.length - (set === SWORD ? 1 : 0))], [A, B, F] = cut;
      this.low += (((sp > u.d.spd * 1.2 && u.swingT > .6) || (T - (u.hitT ?? -9) > 8 && u.swingT > 6) ? 1 : 0) - this.low) * e * .5; this.copy(C, set.rest); this.mixTo(C, set.low, this.low); const base = this.copy(this.tmp, C);
      if (u.lastMove === 'kick' && t < .4) { C.p.x += .06; C.p.y -= .05; } else if (t >= -wind && t < .55) { // raise, strike (quickest just as it lands), follow through, come back
        if (t < -wind * .38) this.mixTo(C, A, ease(-wind, -wind * .38, t)); else if (t < .015) { this.copy(C, A); const v = ease(-wind * .38, .03, t); this.mixTo(C, B, v * v * .5 + v * .5); } else if (t < .13) { this.copy(C, B); this.mixTo(C, F, 1 - (1 - Math.min(1, (t - .015) / .115)) ** 2); } else { this.copy(C, F); this.mixTo(C, base, ease(.13, .55, t)); }
      }
      if (cast?.k === 'spin' || (u.spec === 'spin' && T - (u.specAt || 0) < .5)) this.mixTo(C, SWORD.cuts[0][1], .8); if (this.sh === null) this.mixTo(C, set.block, this.blk);
      if (this.glow) { this.heat = (this.heat || 0) + ((cast || t >= -wind && t < .3 ? 1 : 0) - (this.heat || 0)) * (1 - Math.exp(-dt * 9)); this.glow.scale.setScalar(.26 + .3 * this.heat + .02 * Math.sin(T * 3.1)); this.glow.material.opacity = .55 + .45 * this.heat; } // the crystal flares up as you cast
      _d.copy(C.d); _x.set(Math.cos(C.r), 0, Math.sin(C.r)); _x.addScaledVector(_d, -_x.dot(_d)).normalize(); _z.crossVectors(_x, _d); this.w.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _d, _z)); this.w.position.copy(C.p); this.w.position.x += bx + this.sway.x; this.w.position.y += by + this.sway.y;
    }
    if (this.sh) { const b = this.blk, jolt = Math.max(0, 1 - (T - (u.blockHitT ?? -9)) * 6); this.sh.position.set(-.47 + b * .35 - bx + this.sway.x, -.5 + b * .3 + by + this.sway.y - jolt * .03, -.6 + b * .06 + jolt * .07); this.sh.rotation.set(-.12 + b * .06, .62 - b * .5, .1 - b * .08); }
    for (const { h, a, e } of this.hands) { h.getWorldPosition(_p); g.worldToLocal(_p); a.position.copy(_p); _e.copy(e).sub(_p); const l = _e.length(); a.quaternion.setFromUnitVectors(_up, _e.divideScalar(l)); a.scale.set(1, Math.max(.8, l / .8), 1); }
  }
}
