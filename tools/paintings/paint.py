"""Painter's box: turns a sharp picture from the game into a painted one, and puts figures into scenes (numpy + Pillow only)."""
import numpy as np
from PIL import Image, ImageFilter, ImageDraw
def arr(im): return np.asarray(im.convert('RGB'), np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
def blur(a, r):
    if a.ndim == 2: return np.asarray(Image.fromarray((np.clip(a,0,1)*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32)/255
    return arr(img(a).filter(ImageFilter.GaussianBlur(r)))
def kuwahara(a, rad=5, n=8, sharp=8.):
    """Oil paint: every spot takes the colour of the calmest of eight wedges round it, so areas become brush strokes and edges stay."""
    h, w, _ = a.shape; R = int(rad * 2); y, x = np.mgrid[-R:R+1, -R:R+1].astype(np.float32); d = np.hypot(x, y); th = np.arctan2(y, x); g = np.exp(-(d / rad) ** 2)
    H, W = h + 2*R, w + 2*R; P = np.pad(a, ((R,R),(R,R),(0,0)), 'reflect'); F = np.fft.rfft2(P, axes=(0,1)); F2 = np.fft.rfft2((P**2).sum(2))
    out = np.zeros_like(a); tot = np.zeros((h, w, 1), np.float32)
    for k in range(n):
        q = (th - k * 2*np.pi/n + np.pi) % (2*np.pi) - np.pi; m = np.clip(1 - np.abs(q) / (2*np.pi/n), 0, 1) ** .7; m[R, R] = 1; m = m * g; m /= m.sum()
        K = np.zeros((H, W), np.float32); K[:2*R+1, :2*R+1] = m[::-1, ::-1]; K = np.roll(K, (-R, -R), (0, 1)); FK = np.fft.rfft2(K)
        mu = np.fft.irfft2(F * FK[..., None], (H, W), axes=(0,1))[R:R+h, R:R+w]; sq = np.fft.irfft2(F2 * FK, (H, W))[R:R+h, R:R+w]
        s = np.sqrt(np.maximum(sq - (mu**2).sum(2), 1e-7)); wt = (1 / (1 + (s * 255 / 6) ** sharp))[..., None] + 1e-12; out += (mu * wt).astype(np.float32); tot += wt.astype(np.float32)
    return out / tot
def lum(a): return (a @ np.array([.3, .59, .11], np.float32))[..., None]
def relief(a, amt=.35):
    """The thickness of the paint: light falls on the edges of the strokes."""
    l = lum(a)[..., 0]; e = l - np.roll(np.roll(l, 1, 0), 1, 1); return np.clip(a + (e * amt)[..., None], 0, 1)
def canvas(a, amt=.03, seed=3):
    r = np.random.default_rng(seed); n = r.normal(0, 1, a.shape[:2]).astype(np.float32); n = (np.roll(n,1,0) + n + np.roll(n,1,1)) / 1.7; return np.clip(a * (1 + (n * amt)[..., None]), 0, 1)
def tone(a, dark=(.05,.06,.14), light=(1.06,1.0,.86), con=1.12, sat=1.12, mid=.42):
    l = lum(a); a = l + (a - l) * sat; a = np.clip((a - mid) * con + mid, 0, 1.2); d = np.array(dark, np.float32); k = np.array(light, np.float32); return np.clip(a * k + d * (1 - np.clip(l * 2.2, 0, 1)), 0, 1)
def vignette(a, amt=.5, cx=.5, cy=.48, p=2.2):
    h, w, _ = a.shape; y, x = np.mgrid[0:h, 0:w]; d = np.hypot((x/w - cx) * 1.25, (y/h - cy) * 1.25); return a * (1 - amt * np.clip(d, 0, 1) ** p)[..., None]
def glow(a, thr=.72, r=14, amt=.5):
    b = np.clip(lum(a) - thr, 0, 1) / (1 - thr) * a; return 1 - (1 - a) * (1 - np.clip(blur(b, r) * amt * 1.6, 0, 1))
def light(a, x, y, r, col, amt=1., p=2.):
    """A glow at (x, y) (parts of the picture), radius r (part of the height)."""
    h, w, _ = a.shape; yy, xx = np.mgrid[0:h, 0:w]; d = np.hypot(xx - x*w, yy - y*h) / (r*h); k = np.clip(1 - d, 0, 1) ** p * amt; return 1 - (1 - a) * (1 - np.clip(k[..., None] * np.array(col, np.float32), 0, 1))
def embers(a, n=60, col=(1., .6, .25), seed=1, size=2.2, top=0., bot=1., x0=0, x1=1):
    r = np.random.default_rng(seed); h, w, _ = a.shape; S = Image.new('L', (w, h)); d = ImageDraw.Draw(S)
    for _ in range(n):
        x, y, s, an = (x0 + (x1-x0)*r.random()) * w, (top + (bot - top) * r.random()) * h, size * (.4 + r.random() ** 3 * 1.6) * h / 600, r.random() * 1.2 - .9; d.line([x, y, x + np.cos(an) * s * 2.2, y + np.sin(an) * s * 2.2], fill=int(120 + 135 * r.random()), width=max(1, int(s)))
    m = np.asarray(S, np.float32)[..., None] / 255; g = np.asarray(S.filter(ImageFilter.GaussianBlur(5 * h / 600)), np.float32)[..., None] / 255; c = np.array(col, np.float32); return 1 - (1 - a) * (1 - np.clip(m * c * 1.1 + g * c * 1.6, 0, 1))
def put(a, cut, x, y, h, tint=None, shade=0., flip=False, soft=0):
    """Stand a cut-out in the scene: its middle at x, its feet at y, h high (parts of the picture's height)."""
    H, W, _ = a.shape; c = cut.crop(cut.getbbox()); 
    if flip: c = c.transpose(Image.FLIP_LEFT_RIGHT)
    k = h * H / c.height; c = c.resize((max(1, int(c.width * k)), max(1, int(c.height * k))), Image.LANCZOS); 
    if soft: c = c.filter(ImageFilter.GaussianBlur(soft))
    L = Image.new('RGBA', (W, H)); L.paste(c, (int(x * W - c.width / 2), int(y * H - c.height))); q = np.asarray(L, np.float32) / 255; m = q[..., 3:]; f = q[..., :3]
    if tint is not None: f = f * (1 - shade) + np.array(tint, np.float32) * shade
    return a * (1 - m) + f * m
def fit(im, w, h, cx=.5, cy=.5, zoom=1.):
    k = max(w / im.width, h / im.height) * zoom; im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS); x = int((im.width - w) * cx); y = int((im.height - h) * cy); return im.crop((x, y, x + w, y + h))
def finish(a, brush=4., seed=3, vig=.45, con=1.12, sat=1.12, **k):
    a = kuwahara(a, brush); a = relief(a); a = tone(a, con=con, sat=sat, **k); a = glow(a); a = vignette(a, vig); return canvas(a, .022, seed)
