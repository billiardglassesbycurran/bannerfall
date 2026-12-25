// The drawings on the old map that covers land nobody has seen yet (fow.js): hills, woods, marshes, now and then a sea serpent or a compass, all
// drawn here with a pen that shakes a little. They are ornament only and never show what really lies there. One picture of 4 x 4 drawings, one byte a point.
import * as THREE from 'three';

const N = 256; // one drawing, in points; they stand on a line at y = 205
/** Slots 0-12 are common, 13-15 rare (serpent, compass, wind). It pauses after each drawing, and hands over the picture at the end. */
export function* inkDrawings() {
  const cv = document.createElement('canvas'); cv.width = cv.height = N * 4; const c = cv.getContext('2d', { willReadFrequently: true }); let seed = 7;
  const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }, j = k => (rnd() - .5) * k;
  c.fillStyle = '#000'; c.fillRect(0, 0, cv.width, cv.height); c.strokeStyle = c.fillStyle = '#fff'; c.lineCap = c.lineJoin = 'round';
  /** A stroke through these points: x, y, x, y ... */
  const pen = (w, ...p) => { c.lineWidth = w; c.beginPath(); c.moveTo(p[0] + j(2), p[1] + j(2)); for (let i = 2; i < p.length - 2; i += 2) { const x = p[i] + j(3), y = p[i + 1] + j(3); c.quadraticCurveTo(x, y, (x + p[i + 2]) / 2, (y + p[i + 3]) / 2); } c.lineTo(p[p.length - 2] + j(2), p[p.length - 1] + j(2)); c.stroke(); };
  const wipe = draw => { c.fillStyle = '#000'; c.beginPath(); draw(); c.fill(); c.fillStyle = '#fff'; }; // (what stands in front hides what is behind)
  const peak = (x, y, w, h) => { // a mountain: a thin side in the light, a heavy one in the shade with strokes running down it
    const X = x + w * .08; wipe(() => { c.moveTo(x - w / 2, y); c.lineTo(X, y - h); c.lineTo(x + w / 2, y); });
    pen(4, x - w / 2, y, x - w * .3, y - h * .34, x - w * .16, y - h * .62, X, y - h); pen(7, X, y - h, x + w * .2, y - h * .66, x + w * .3, y - h * .4, x + w / 2, y);
    for (let i = 1; i < 7; i++) { const t = i / 7, a = X + (x + w / 2 - X) * t, b = y - h * (1 - t); pen(3.4, a - 3, b + 3, a - w * .05, b + h * .13, a - w * .07 * (1 + t), Math.min(y - 2, b + h * (.2 + .2 * rnd()))); }
    pen(3, X, y - h, X - w * .05, y - h * .72, X + w * .02, y - h * .5);
  };
  const hump = (x, y, w, h) => {
    wipe(() => { c.moveTo(x - w / 2, y); c.quadraticCurveTo(x - w * .22, y - h * 1.25, x, y - h); c.quadraticCurveTo(x + w * .28, y - h * .8, x + w / 2, y); });
    pen(4.4, x - w / 2, y, x - w * .3, y - h * .75, x, y - h * 1.04, x + w * .3, y - h * .72, x + w / 2, y);
    for (let i = 0; i < 5; i++) { const t = i / 5, a = x + w * (.12 + .3 * t), b = y - h * (.88 - .72 * t); pen(3, a, b, a - w * .02, b + h * .16, a - w * .05, Math.min(y, b + h * .32)); }
  };
  const pine = (x, y, h) => {
    pen(4, x, y, x, y - h * .2); wipe(() => { c.moveTo(x, y - h); c.lineTo(x + h * .3, y - h * .16); c.lineTo(x - h * .3, y - h * .16); });
    for (let i = 0; i < 4; i++) { const b = y - h * (.94 - i * .2), r = h * (.09 + i * .068); pen(3.6, x, b - h * .06, x - r * .5, b + h * .07, x - r, b + h * .13); pen(5, x, b - h * .06, x + r * .5, b + h * .07, x + r, b + h * .13); pen(3, x - r, b + h * .13, x, b + h * .1, x + r, b + h * .13); }
  };
  const oak = (x, y, r) => {
    const Y = y - r * 1.75; pen(5, x - r * .1, y, x - r * .06, y - r * .8); pen(5, x + r * .12, y, x + r * .08, y - r * .8);
    wipe(() => c.arc(x, Y, r, 0, 7)); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, x0 = x + Math.cos(a) * r * .92, y0 = Y + Math.sin(a) * r * .8; c.lineWidth = i < 4 ? 5 : 3.6; c.beginPath(); c.arc(x0 - Math.cos(a) * r * .3, y0 - Math.sin(a) * r * .26, r * .43, a - 1.05, a + 1.05); c.stroke(); }
    for (let i = 0; i < 4; i++) pen(3, x + r * (.1 + i * .17), Y + r * (.62 - i * .2), x + r * (.28 + i * .14), Y + r * (.46 - i * .2), x + r * (.42 + i * .1), Y + r * (.24 - i * .2));
  };
  const tuft = (x, y, h) => { for (const k of [-.5, -.2, .1, .42]) pen(4, x + k * h * .3, y, x + k * h * .55, y - h * .5, x + k * h * 1.1, y - h * (1 - Math.abs(k) * .5)); };
  const stone = (x, y, w, h) => { wipe(() => { c.moveTo(x - w / 2, y); c.lineTo(x - w * .42, y - h * .62); c.lineTo(x - w * .12, y - h); c.lineTo(x + w * .3, y - h * .84); c.lineTo(x + w / 2, y - h * .34); c.lineTo(x + w * .46, y); }); const E = [-.5, 0, -.42, .62, -.12, 1, .3, .84, .5, .34, .46, 0, -.5, 0]; for (let i = 0; i < 12; i += 2) pen(i < 4 ? 4 : 5.4, x + E[i] * w, y - E[i + 1] * h, x + E[i + 2] * w, y - E[i + 3] * h); pen(3.4, x - w * .12, y - h, x + w * .02, y - h * .5, x + w * .46, y - h * .3); for (let i = 0; i < 3; i++) pen(3, x + w * (.1 + i * .12), y - h * (.34 - i * .03), x + w * (.07 + i * .12), y - h * .08); };
  const wave = (x, y, w) => pen(4, x - w / 2, y, x - w * .36, y - w * .12, x - w * .16, y, x + w * .02, y + w * .05, x + w * .2, y - w * .1, x + w * .36, y, x + w / 2, y - w * .02);
  const L = [
    () => peak(128, 205, 190, 158), () => { peak(168, 196, 130, 112); peak(92, 208, 140, 148); }, () => { peak(58, 200, 86, 76); peak(196, 202, 90, 84); peak(126, 210, 108, 120); },
    () => { hump(80, 176, 120, 58); hump(180, 184, 124, 66); hump(120, 208, 150, 66); }, () => { hump(88, 200, 148, 88); hump(182, 206, 118, 58); }, () => { hump(128, 184, 180, 78); hump(72, 208, 104, 44); hump(196, 210, 92, 40); },
    () => { pine(70, 190, 104); pine(188, 184, 96); pine(128, 208, 134); }, () => { pine(44, 180, 70); pine(106, 172, 78); pine(172, 178, 74); pine(218, 198, 84); pine(76, 210, 92); pine(144, 212, 98); },
    () => { oak(76, 190, 40); oak(184, 184, 38); oak(128, 212, 48); }, () => { oak(128, 208, 66); tuft(48, 208, 30); tuft(210, 210, 26); },
    () => { tuft(60, 150, 44); tuft(150, 130, 38); tuft(206, 174, 46); tuft(108, 198, 52); }, () => { for (const [x, y, w] of [[70, 130, 74], [178, 146, 90], [100, 178, 110], [200, 196, 60]]) { pen(4, x - w / 2, y, x + w / 2, y); pen(3.4, x - w * .3, y + 10, x + w * .24, y + 10); } tuft(74, 126, 46); tuft(184, 142, 50); tuft(108, 174, 42); },
    () => { stone(176, 184, 66, 58); stone(84, 196, 92, 84); stone(142, 212, 58, 40); },
    () => { // a sea serpent among the waves
      for (const [x, y, r] of [[110, 184, 34], [176, 188, 25], [222, 192, 15]]) { c.lineWidth = 6; c.beginPath(); c.arc(x, y, r, Math.PI, 0); c.stroke(); c.lineWidth = 4; c.beginPath(); c.arc(x, y, r * .56, Math.PI, 0); c.stroke(); for (let i = 1; i < 6; i++) { const a = Math.PI + i / 6 * Math.PI; pen(3, x + Math.cos(a) * r * .66, y + Math.sin(a) * r * .66, x + Math.cos(a) * r * .9, y + Math.sin(a) * r * .9); } }
      pen(6, 58, 186, 50, 150, 62, 116, 54, 92, 36, 88); pen(5, 78, 184, 72, 152, 84, 118, 76, 82, 58, 66, 34, 70); pen(5, 34, 70, 18, 80, 14, 90, 28, 90, 38, 88); pen(4, 60, 66, 70, 50, 74, 66); pen(4, 70, 74, 86, 62, 82, 80); c.beginPath(); c.arc(50, 76, 3.6, 0, 7); c.fill(); pen(3, 16, 94, 4, 104, 10, 98, 2, 96);
      for (const [x, y, w] of [[68, 192, 70], [142, 196, 60], [206, 200, 66], [110, 214, 80], [186, 218, 50]]) wave(x, y, w);
    },
    () => { // a compass rose; its long point shows north (up and to the left, as you first see the land)
      const X = 128, Y = 136; for (const r of [62, 68]) { c.lineWidth = r === 68 ? 4 : 2.6; c.beginPath(); c.arc(X, Y, r, 0, 7); c.stroke(); }
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI * .75, r = i % 2 ? 58 : i ? 88 : 104, d = i % 2 ? 13 : 18, tx = X + Math.cos(a) * r, ty = Y + Math.sin(a) * r, b = Math.PI / 4; for (const s of [-1, 1]) { const sx = X + Math.cos(a + s * b) * d, sy = Y + Math.sin(a + s * b) * d; wipe(() => { c.moveTo(X, Y); c.lineTo(tx, ty); c.lineTo(sx, sy); }); c.lineWidth = 3; c.beginPath(); c.moveTo(X, Y); c.lineTo(tx, ty); c.lineTo(sx, sy); c.closePath(); c.stroke(); if (s > 0) c.fill(); } }
      for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; pen(2.6, X + Math.cos(a) * 70, Y + Math.sin(a) * 70, X + Math.cos(a) * 75, Y + Math.sin(a) * 75); }
    },
    () => { // the wind, blowing out of a cloud
      for (const [x, y, r, a, b] of [[62, 150, 30, 1.4, 4.6], [84, 116, 32, 2.9, 5.9], [126, 110, 30, 3.8, 6.6], [146, 142, 26, 4.9, 8], [112, 172, 24, .3, 2.6]]) { c.lineWidth = 5; c.beginPath(); c.arc(x, y, r, a, b); c.stroke(); }
      for (const [x, y, r] of [[86, 142, 16], [122, 146, 12]]) { c.lineWidth = 3.4; c.beginPath(); for (let i = 0; i < 26; i++) { const a = i * .42, q = r * (1 - i / 30); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.stroke(); }
      pen(4, 176, 128, 206, 118, 232, 126, 246, 116); pen(4, 180, 146, 212, 140, 246, 146); pen(4, 176, 164, 204, 172, 230, 164, 244, 172);
    },
  ];
  for (let i = 0; i < L.length; i++) { c.save(); c.translate(i % 4 * N, (i / 4 | 0) * N); c.beginPath(); c.rect(2, 2, N - 4, N - 4); c.clip(); L[i](); c.restore(); yield; }
  const px = c.getImageData(0, 0, cv.width, cv.height).data, out = new Uint8Array(cv.width * cv.height); for (let i = 0; i < out.length; i++) out[i] = px[i * 4];
  const t = new THREE.DataTexture(out, cv.width, cv.height, THREE.RedFormat, THREE.UnsignedByteType); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
