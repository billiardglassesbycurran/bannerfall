// The scene behind the title: a castle town at golden hour, its army marching over the bridge, its people at work. It is a stage set and not
// a game: nothing here can be walked into, and everyone follows a fixed line. main.js draws it exactly like a game's buildings and soldiers
// (town.js, props.js, anim.js), shows it in the look of the people you play with, and takes it down when a game begins.
import { BD, UD, CIVS } from './data.js';
import { MAP, WL, heightAt, groundY, animals } from './world.js';
import { buildingMesh, setTeamColors, CIV_COLOR } from './models.js';
import { WORK_BEAT } from './game.js';

// For each map: the camera drifts to and fro between two places (x, z, height) looking at two points; buildings [type, x, z, turned by (0 = front
// to the south), joined sides of a wall]; lines of people [who and how many, the way they take, round and round?]; and those who stay in one place
// [who, x, z, looking to, at work on]. '*' = the soldiers only this people has.
const ARMY = [['knight', 6], ['sword', 12], ['spear', 10], ['*', 8], ['archer', 10], ['lightcav', 6], ['crossbow', 10], ['sword', 12]];
const SITES = {
  riverlands: {
    cam: [[147, 134, 7.5], [149, 125, 9]], at: [[116, 110, 2.6], [115, 107, 2.8]],
    blds: [['castle', 103, 115, 1.2], ['temple', 105, 98, 1.0], ['mill', 100, 89.5, .9], ['house', 110.3, 106, 1.3], ['house', 98, 102, .9], ['market', 111, 123.6, 1.0], ['house', 104, 136.5, 2.6], ['house', 109.5, 135, 2.7], ['smith', 97, 126, 1.5], ['farm', 118.5, 134.5, 0], ['tower', 116.5, 131.3, 1.2]],
    lines: [[ARMY, [[176, 90], [152, 107], [139, 114], [133.4, 117.2], [122.6, 125.6], [112, 130], [98, 138], [84, 147], [72, 164]]], [[['peasant', 3]], [[109, 113], [114, 119], [116, 126], [112, 128], [107, 124], [108.5, 118]], 1]],
    stay: [['guard', 109.3, 119.2, 1.2], ['guard', 110.8, 115.2, 1.2], ['peasant', 118.6, 135.2, .4, 'farm'], ['peasant', 117.4, 133.4, 2.4, 'farm'], ['herohorse', 134.6, 122.2, -1.62]],
  },
  // every other map: where your town begins (level ground, and the same roads and woods on all of them)
  home: {
    cam: [[81, 187, 7.5], [85, 193, 9]], at: [[53, 194, 2.6], [54, 196, 2.8]],
    blds: [['castle', 46, 207, 2.1], ['temple', 38, 195, 1.8], ['house', 36, 203, 1.9], ['market', 66.5, 199.5, 2.2], ['tower', 60.5, 194.5, 2.1], ['house', 37, 187, 1.7], ['mill', 33, 180, 1.6], ['smith', 38.5, 217, 2.2], ['farm', 64, 210.5, 0], ['house', 56, 213, 2.4]],
    lines: [[ARMY, [[106, 126], [88, 150], [70, 172], [62, 182.5], [55.5, 192], [55, 200], [60, 205], [78, 206.5], [112, 209]]], [[['peasant', 3]], [[52, 212], [55, 207], [62, 203], [60, 199], [54, 202], [52, 206]], 1]],
    stay: [['guard', 52.6, 200.6, 2.1], ['guard', 54.4, 204, 2.1], ['peasant', 63.6, 210, 2.6, 'farm'], ['herohorse', 63, 189, -1.75]],
  },
};
SITES.sea = { ...SITES.home, lines: [[ARMY, [[40, 126], [41, 160], [44, 184], [46, 195], [54, 199.5], [60, 205], [78, 206.5], [112, 210]]], SITES.home.lines[1]], stay: SITES.home.stay.map(u => u[0] === 'herohorse' ? ['herohorse', 56.5, 190, -1.57] : u) };
const RANK = 1.75, GAP = 3, PACE = 2.1; // two abreast: metres between ranks and between companies; how fast they march (metres a second)
const lerp = (a, b, t) => a + (b - a) * t, soft = t => t * t * (3 - 2 * t);

export class Stage {
  /** o: { figures, shadows, civ } */
  constructor(o) { Object.assign(this, o); if (!CIVS[this.civ]) this.civ = 'franks'; this.site = SITES[MAP.id] || SITES[MAP.sea ? 'sea' : 'home']; this.blds = []; this.units = []; this.civKeys = [this.civ]; this.away = new Set(); this.on = false; this.t = 0; }
  // (what props.js asks a game)
  look() { return { civ: this.civ, age: 3, guard: true, stone: true, castle: true }; }
  wallConn(b) { return b.conn; }
  /** Puts up the set, piece by piece (each `next()` one piece, so that nothing has to wait long for it). */
  *raise() {
    const s = this.site; this.figures.styles[0] = CIVS[this.civ].style; if (setTeamColors(CIV_COLOR[this.civ] || 'blue', CIV_COLOR[this.civ] === 'red' ? 'purple' : 'red')) this.figures.reset();
    for (const [type, x, z, ry, conn = 0] of s.blds) {
      const d = BD[type], r = d.size / 2, c = Math.cos(ry), n = Math.sin(ry); let y = 1e9;
      for (const [a, b] of [[-r, -r], [r, -r], [-r, r], [r, r], [0, 0]]) y = Math.min(y, heightAt(x + a * c + b * n, z - a * n + b * c));
      const mesh = buildingMesh(type, 0, this.shadows, { ...this.look(), conn }); mesh.position.set(x, y + .05, z); mesh.rotation.y = ry;
      this.blds.push({ id: this.blds.length + 1, kind: 'bld', type, team: 0, d, x, y, z, size: d.size, hp: 1, maxHp: 1, built: true, alive: true, conn, mesh }); yield;
    }
    for (const a of animals) if (this.blds.some(b => Math.hypot(a.x - b.x, a.z - b.z) < b.size * .7 + 1.5)) this.away.add(a);
    const add = (type, o) => { const batch = this.figures.get(0, type); this.units.push({ type, d: UD[type], batch, slot: batch.alloc(), scale: UD[type].scale || 1, x: 0, z: 0, yaw: 0, ...o }); };
    for (const [who, way, loop] of s.lines) {
      const line = { way: loop ? [...way, way[0]] : way, len: [0] }; let far = 0;
      line.way.forEach((p, k) => { if (k) line.len.push(line.len[k - 1] + Math.hypot(p[0] - line.way[k - 1][0], p[1] - line.way[k - 1][1])); }); line.end = line.len[line.len.length - 1];
      for (const [w, n] of who) {
        const type = w === '*' ? CIVS[this.civ].unique.type : w, step = loop ? line.end / n : RANK * (UD[type].horse ? 1.7 : 1);
        for (let k = 0; k < n; k++) add(type, loop ? { line, back: k * step + Math.sin(k * 7.7) * 2, side: .4 } : { line, back: far + (k >> 1) * step, side: (k & 1 ? .55 : -.55) + Math.sin(k * 12.9) * .12 });
        far += (n >> 1) * step + GAP; yield;
      }
      line.round = loop ? line.end : Math.max(line.end, far) + GAP; // the last company has gone by when the first comes again
    }
    for (const [type, x, z, yaw, job] of s.stay) { add(type, { x, z, yaw, job }); yield; }
  }
  /** The camera drifts from one end of its line to the other and back. focus: where shadows and animals are drawn best (rts.js). */
  fly(dt, camera, focus) {
    this.t += dt; const s = this.site, k = soft(.5 - .5 * Math.cos(this.t * .045)), [a, b] = s.cam, [c, d] = s.at, x = lerp(a[0], b[0], k), z = lerp(a[1], b[1], k), tx = lerp(c[0], d[0], k), tz = lerp(c[1], d[1], k);
    camera.position.set(x, Math.max(WL, heightAt(x, z)) + lerp(a[2], b[2], k), z); camera.lookAt(tx, Math.max(WL, heightAt(tx, tz)) + lerp(c[2], d[2], k), tz);
    focus.x = lerp(x, tx, .55); focus.z = lerp(z, tz, .55); focus.y = heightAt(focus.x, focus.z);
  }
  /** Everyone takes a step (after the camera, which decides who is drawn). */
  people(dt) {
    const o = POSE;
    for (const u of this.units) {
      o.hidden = false; o.spd = 0;
      if (u.line) {
        const { way, len, end, round } = u.line, at = (this.t * PACE + end * .62 - u.back + round * 4) % round; o.hidden = at > end; o.spd = PACE;
        if (!o.hidden) {
          let k = 1; while (len[k] < at) k++; const [ax, az] = way[k - 1], [bx, bz] = way[k], f = (at - len[k - 1]) / (len[k] - len[k - 1]), yaw = Math.atan2(bx - ax, bz - az), turn = Math.atan2(Math.sin(yaw - u.yaw), Math.cos(yaw - u.yaw));
          u.yaw += u.at < at ? turn * Math.min(1, dt * 3) : turn; u.x = lerp(ax, bx, f) - Math.cos(u.yaw) * u.side; u.z = lerp(az, bz, f) + Math.sin(u.yaw) * u.side; // round a bend they turn little by little
        }
        u.at = at;
      }
      o.x = u.x; o.z = u.z; o.y = groundY(u.x, u.z); o.yaw = u.yaw; o.scale = u.scale; o.dt = dt; o.job = u.job || null; o.work = !!u.job; u.batch.set(u.slot, o);
    }
    this.figures.flush();
  }
  /** Down with it: a game begins. (The figures stay for the game if it is played in the same colours, see setupGame.) */
  strike() { for (const u of this.units) u.batch.release(u.slot); this.blds.length = this.units.length = 0; this.on = false; }
  /** The models of houses and ships have arrived (gltfmodels.js): they take the place of the built-in shapes. */
  newModels(has) { for (const b of this.blds) if (b.mesh.isMesh && has[b.type]) { const m = buildingMesh(b.type, 0, this.shadows, this.look()); m.position.copy(b.mesh.position); m.rotation.copy(b.mesh.rotation); b.mesh = m; } }
}
const POSE = { tilt: 0, roll: 0, s: 0, swing: 0, swT: 9, wind: 99, specT: 99, dT: 0, hurt: 99, aim: 0, draw: 0, fl: 0, fight: false, dead: false, block: false, load: null, beat: WORK_BEAT };
