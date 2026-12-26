"""Builds the Ironclad, the walking suit of armour of God mode: shape, picture, skeleton and moves, all made here (our own design, CC0).

  Blender -b --factory-startup -P tools/blender/ironclad.py -- OUT.glb [--tex 1024] [--look DIR]      (--look: only pictures of the shape, no file)

Everything is written in the game's own space (x = to his left, y = up, z = ahead, metres) and turned into Blender's at the end.
Each piece of armour hangs on one bone (steel does not bend). Afterwards: tools/blender/lod.py OUT.glb OUT_lo.glb --faces 900
"""
import bpy, bmesh, math, os, sys
import numpy as np
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
OUT, TEX, LOOK = argv[0], int(opt('--tex', 1024)), opt('--look')
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
B3 = lambda p: (p[0], -p[2], p[1])  # game → Blender

# ---------- where the joints are ----------
JOINT = {  # name: (parent, place)
    'hips': (None, (0, 1.36, 0)), 'spine': ('hips', (0, 1.50, 0)), 'chest': ('spine', (0, 1.66, 0)), 'head': ('chest', (0, 2.30, .13)),
    'armL': ('chest', (.72, 2.12, 0)), 'padL': ('chest', (.60, 2.20, 0)), 'foreL': ('armL', (.77, 1.70, .02)), 'handL': ('foreL', (.77, 1.70, .44)),
    'armR': ('chest', (-.72, 2.12, 0)), 'padR': ('chest', (-.60, 2.20, 0)), 'foreR': ('armR', (-.77, 1.70, .02)), 'barrel': ('foreR', (-.77, 1.70, .34)),
    'thighL': ('hips', (.30, 1.34, 0)), 'shinL': ('thighL', (.40, .84, .06)), 'footL': ('shinL', (.44, .25, -.02)),
    'thighR': ('hips', (-.30, 1.34, 0)), 'shinR': ('thighR', (-.40, .84, .06)), 'footR': ('shinR', (-.44, .25, -.02)),
    # what shines hangs on bones of its own, so that it can flare up and go out
    'gHead': ('head', (0, 2.46, .24)), 'gChest': ('chest', (0, 2.0, .3)), 'gBack': ('chest', (0, 2.0, -.5)), 'gFore': ('foreR', (-.77, 1.70, .1)), 'gBarrel': ('barrel', (-.77, 1.70, .6)),
}
J = {k: np.array(v[1], float) for k, v in JOINT.items()}

# ---------- building blocks ----------
class Part:
    """One rigid piece: closed solids put together, every face with a material, and small things (rivets, seams) that are only painted on."""
    all = []
    def __init__(s, name, bone): s.name, s.bone, s.V, s.F, s.studs, s.seams, s.small, s.twin = name, bone, [], [], [], [], [], None; Part.all.append(s)
    def add(s, v, f, m): n = len(s.V); s.V += [tuple(map(float, p)) for p in v]; s.F += [([i + n for i in q], m[k] if isinstance(m, list) else m) for k, q in enumerate(f)]; return s
    def loft(s, rings, m='steel', caps=None, side=None, row=None, ridge=None):
        """A solid through rings of points. side(j) / row(i) may give single faces another material; ridge = (i, j): its two ends are folded along the line between these corners."""
        n = len(rings[0]); v = [p for r in rings for p in r]; f, mt = [], []
        for i in range(len(rings) - 1):
            for j in range(n): f.append((i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j)); mt.append((row and row(i)) or (side and side(j)) or m)
        c = caps or (m, m); a, b = ridge or (0, 0); halves = [tuple(range(a, b + 1)), tuple(k % n for k in range(b, a + n + 1))] if ridge else [tuple(range(n))]
        for k, o in enumerate((0, len(v) - n)): f += [tuple(o + i for i in h) for h in halves]; mt += [c[k]] * len(halves)
        return s.add(v, f, mt)
    def prism(s, poly, off, m='steel', rim=None, ridge=None):
        """A flat plate: a polygon pushed along `off`; rim = the material of its edge."""
        a = [np.array(p, float) for p in poly]; return s.loft([a, [p + np.array(off, float) for p in a]], rim or m, (m, m), ridge=ridge)
    def box(s, c, size, m='steel', rot=None):
        x, y, z = (v / 2 for v in size); R = rot if rot is not None else np.eye(3); q = [(-x, -y), (x, -y), (x, y), (-x, y)]
        return s.loft([[np.array(c) + R @ np.array((a, b, k)) for a, b in q] for k in (-z, z)], m)
    def rod(s, a, b, r0, r1=None, n=8, m='dark', caps=None, turn=.5):
        a, b = np.array(a, float), np.array(b, float); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); u /= np.linalg.norm(u); w = np.cross(d, u); r1 = r0 if r1 is None else r1
        return s.loft([[p + (u * math.cos((k + turn) * 2 * math.pi / n) + w * math.sin((k + turn) * 2 * math.pi / n)) * r for k in range(n)] for p, r in ((a, r0), (b, r1))], m, caps)
    def stud(s, *pts): s.studs += pts; return s
    def studs_on(s, a, b, n): a, b = np.array(a, float), np.array(b, float); s.studs += [tuple(a + (b - a) * (i / max(1, n - 1))) for i in range(n)]; return s
    def seam(s, *pts): s.seams.append(pts); return s
    def mirror(s, name, bone):
        t = Part(name, bone); t.V = [(-x, y, z) for x, y, z in s.V]; t.F = [(q[::-1], m) for q, m in s.F]; t.twin = s; return t

def oct8(c, a, b, axis='y', ch=.32):
    """Eight corners round c, half as wide as a and b, corners cut by ch. axis = the way the ring looks."""
    k = 1 - ch; p = [(a, -b * k), (a, b * k), (a * k, b), (-a * k, b), (-a, b * k), (-a, -b * k), (-a * k, -b), (a * k, -b)]
    return [np.array(c, float) + (np.array((u, 0, v)) if axis == 'y' else np.array((u, v, 0)) if axis == 'z' else np.array((0, u, v))) for u, v in p]
def rx(a): c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def ry(a): c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def rz(a): c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])
half = lambda pts: [np.array(p, float) for p in pts] + [np.array((-x, y, z), float) for x, y, z in reversed(pts) if abs(x) > 1e-6]  # the other half of a ring that is the same on both sides

# ---------- the body ----------
def torso_ring(y, keel, f, s, b, back): return half([(0, y, keel), (f[0], y, f[1]), (s[0], y, s[1]), (b[0], y, b[1]), (0, y, back)])
P = Part('Torso', 'chest')
R1 = torso_ring(1.60, .27, (.20, .22), (.29, .03), (.23, -.20), -.22); R2 = torso_ring(1.76, .42, (.29, .33), (.42, .04), (.33, -.28), -.30); R3 = torso_ring(2.02, .50, (.38, .39), (.57, .04), (.45, -.33), -.35); R4 = torso_ring(2.22, .43, (.40, .33), (.58, .01), (.45, -.31), -.33); R5 = torso_ring(2.36, .27, (.27, .20), (.40, -.02), (.33, -.24), -.26)
P.loft([R1, R2, R3, R4, R5], 'steel', ('dark', 'dark'))
for s in (1, -1):  # the breast plate, a second skin standing a little off the body, with a gilt edge
    q = [(.055 * s, 1.80, .455), (.30 * s, 1.84, .375), (.40 * s, 2.03, .405), (.385 * s, 2.19, .37), (.10 * s, 2.21, .452), (.055 * s, 2.06, .51)]
    P.prism(q, (.012 * s, .004, .035), 'plate', 'gilt', (2, 5)); P.stud((.29 * s, 1.88, .43), (.37 * s, 2.03, .45), (.36 * s, 2.15, .42), (.13 * s, 2.17, .49))
    q = [(.07 * s, 1.66, .335), (.22 * s, 1.68, .27), (.29 * s, 1.80, .345), (.06 * s, 1.765, .43)]; P.prism(q, (.006 * s, -.004, .028), 'steel', 'gilt')
    P.box((.455 * s, 1.92, .20), (.05, .20, .20), 'dark', ry(-.72 * s))  # breathing slots at the side
    for k in range(3): P.box((.478 * s, 1.86 + k * .06, .215), (.03, .022, .17), 'steel', ry(-.72 * s))
    P.rod((.53 * s, 2.12, 0), (.70 * s, 2.12, 0), .115, .105, 10, 'dark')  # the joint of the shoulder
# the lantern in his chest: a tall gilt lozenge
def lozenge(y, z, w, h, d, m, face=None, P=P): P.loft([[np.array(p) for p in ((0, y - h, z - d * .9), (w, y, z - d * .35), (0, y + h, z), (-w, y, z - d * .35))], [np.array(p) for p in ((0, y - h * .84, z + d * .15), (w * .74, y, z + d * .5), (0, y + h * .84, z + d), (-w * .74, y, z + d * .5))]], m, (m, face or m))
lozenge(1.985, .50, .088, .175, .05, 'gilt', 'dark')
# the collar round the helm
def collar(y, k): return half([(0, y + .02, .13 + .27 * k), (.17 * k, y + .015, .13 + .20 * k), (.27 * k, y, .13), (.19 * k, y + .03, .13 - .20 * k), (0, y + .04, .13 - .26 * k)])
P.loft([collar(2.27, 1.12), collar(2.42, 1.0)], 'steel', ('dark', 'gilt')); P.loft([collar(2.405, 1.03), collar(2.44, 1.0)], 'gilt', ('gilt', 'dark'))
P.studs_on((.12, 2.36, .40), (.27, 2.35, .20), 3).studs_on((-.12, 2.36, .40), (-.27, 2.35, .20), 3)

P = Part('Pack', 'chest')  # the furnace on his back
P.loft([oct8((0, 1.62, -.40), .27, .12), oct8((0, 1.72, -.44), .33, .17), oct8((0, 2.20, -.46), .33, .19), oct8((0, 2.36, -.42), .26, .13)], 'steel', ('dark', 'dark'))
P.box((0, 1.98, -.645), (.30, .34, .03), 'dark')
for k in range(4): P.box((0, 1.86 + k * .08, -.665), (.30, .026, .035), 'steel', rx(.5))
P.prism([(-.19, 1.77, -.64), (.19, 1.77, -.64), (.19, 1.81, -.64), (-.19, 1.81, -.64)], (0, 0, -.035), 'gilt'); P.prism([(-.19, 2.15, -.64), (.19, 2.15, -.64), (.19, 2.19, -.64), (-.19, 2.19, -.64)], (0, 0, -.035), 'gilt')
for s in (1, -1):  # cooling vanes, like folded wings
    M = rz(-.42 * s) @ rx(-.30); c = np.array((.24 * s, 2.42, -.50)); P.box(c, (.17, .34, .11), 'dark', M)
    for k in range(5): P.box(c + M @ np.array((0, -.13 + k * .068, 0)), (.235, .022, .19), 'steel', M)
    P.box(c + M @ np.array((0, .185, 0)), (.25, .035, .205), 'gilt', M)

P = Part('Waist', 'spine')
for k in range(3): P.loft([oct8((0, 1.44 + k * .066, 0), .205 + k * .02, .17 + k * .012), oct8((0, 1.475 + k * .066, 0), .225 + k * .02, .185 + k * .012), oct8((0, 1.505 + k * .066, 0), .205 + k * .02, .17 + k * .012)], 'rubber')
P = Part('Hips', 'hips')
P.loft([oct8((0, 1.24, -.01), .13, .13), oct8((0, 1.32, 0), .20, .20), oct8((0, 1.45, 0), .285, .235), oct8((0, 1.475, 0), .275, .225)], 'steel', None, None, lambda i: 'gilt' if i == 2 else None)
def tasset(P, c, w0, w1, h, yaw, tilt, m, rim='gilt', bulge=.03):
    M = ry(yaw) @ rx(tilt); c = np.array(c, float); p = lambda x, y, z: c + M @ np.array((x, y, z))
    fold = lambda x: bulge * (1 - abs(x) / w1); r = lambda d, k: [p(x * k, y, d + fold(x)) for x, y in ((-w0, 0), (0, 0), (w0, 0), (w1, -h * .62), (w1 * .62, -h), (0, -h * 1.08), (-w1 * .62, -h), (-w1, -h * .62))]  # (two flat halves, folded down the middle)
    P.loft([r(-.03, 1), r(0, 1)], rim, ('dark', rim), ridge=(1, 5)); q = r(0, .86); q2 = r(.014, .82)
    for L in (q, q2): 
        for i in range(8): L[i] = L[i] + M @ np.array((0, -.018 if i < 3 else .022, 0))
    P.loft([q, q2], m, (m, m), ridge=(1, 5))
tasset(P, (0, 1.45, .25), .15, .17, .47, 0, -.10, 'team'); P.stud((.10, 1.40, .29), (-.10, 1.40, .29))
tasset(P, (0, 1.45, -.235), .16, .18, .42, math.pi, -.10, 'steel')
for s in (1, -1): tasset(P, (.32 * s, 1.47, .02), .15, .185, .38, 1.45 * s, -.42, 'steel')

# ---------- the helm: a great helm with a cross of light ----------
P = Part('Helm', 'head')
def helm(y, w, f, b, k): return half([(0, y, .13 + f + k), (w * .72, y, .13 + f * .72), (w, y, .13), (w * .78, y, .13 - b * .78), (0, y, .13 - b)])
P.loft([helm(2.27, .135, .15, .15, .03), helm(2.40, .165, .185, .175, .055), helm(2.525, .170, .185, .18, .06), helm(2.63, .150, .15, .155, .035), helm(2.675, .085, .08, .09, .01)], 'plate', ('dark', 'plate'))
def face(x, y, d=0): # a point on the front of the helm
    k = min(1, abs(x) / .122); return np.array((x, y, .13 + (.243 + (.133 - .243) * k) + d))
for s in (1, -1):
    P.prism([face(.0, 2.455), face(.128 * s, 2.462), face(.122 * s, 2.515), face(.0, 2.505)], (.004 * s, 0, .012), 'gilt', 'gilt'); P.prism([face(.012 * s, 2.466, .006), face(.112 * s, 2.472, .006), face(.107 * s, 2.503, .006), face(.012 * s, 2.495, .006)], (.004 * s, 0, .010), 'bore', 'bore')
    P.prism([face(.0, 2.29, -.02), face(.026 * s, 2.29, -.02), face(.026 * s, 2.46), face(.0, 2.46)], (.002 * s, 0, .012), 'gilt', 'gilt')
    for i in range(3):
        for j in range(3): P.stud(tuple(face((.05 + i * .024) * s, 2.35 + j * .033)))
P.prism([(-.0155, 2.62, .30), (-.0155, 2.70, .26), (-.0155, 2.80, .10), (-.0155, 2.79, -.06), (-.0155, 2.66, -.10), (-.0155, 2.60, -.05), (-.0155, 2.64, .12)], (.031, 0, 0), 'team', 'gilt')  # the crest

# ---------- shoulders ----------
P = Part('PadL', 'padL')
ARCH = [(-.36, -.34), (-.33, -.03), (-.19, .125), (0, .165), (.20, .125), (.34, -.03), (.37, -.34)]
def lame(P, x0, x1, y0, y1, k0, k1, m, th=.035):
    def ring(x, y, k, t): o = [np.array((x, y + b * k, a * k)) for a, b in ARCH]; i = [np.array((x, y + (b - t * 1.05) * k, a * k * (1 - t * 2.4))) for a, b in ARCH]; return o + i[::-1]
    xs = [x0, x0 + .03, x1 - .035, x1]; r = [ring(x, y0 + (y1 - y0) * (x - x0) / (x1 - x0), k0 + (k1 - k0) * (x - x0) / (x1 - x0), th) for x in xs]
    inner = lambda j: 'dark' if j >= 6 else None
    P.loft(r, m, ('gilt', 'gilt'), inner, None); n = 14; F = P.F[-(3 * n + 2):]  # the last strip is the gilt edge
    for i in range(2 * n, 3 * n):
        q, mt = F[i]; P.F[len(P.F) - (3 * n + 2) + i] = (q, 'gilt' if (i - 2 * n) < 6 else mt)
lame(P, .43, .80, 2.30, 2.245, .86, 1.0, 'team'); lame(P, .74, .945, 2.175, 2.08, .95, .90, 'plate'); lame(P, .87, 1.03, 2.03, 1.92, .84, .74, 'steel')
for a, b in ((-.27, .06), (0, .165), (.27, .06)): P.stud((.80, 2.245 + b, a), (.93, 2.09 + b * .92, a * .9))
P.stud((.62, 2.42, 0), (.62, 2.38, .18), (.62, 2.38, -.18)); PadL = P

# ---------- arms ----------
P = Part('ArmL', 'armL')
P.rod((.66, 2.12, 0), (.86, 2.12, 0), .13, .12, 10, 'dark'); P.loft([oct8((.755, 2.08, 0), .105, .125), oct8((.76, 1.98, 0), .125, .145), oct8((.77, 1.82, .01), .115, .13), oct8((.77, 1.78, .01), .10, .11)], 'steel', ('dark', 'dark'), None, lambda i: 'gilt' if i == 2 else None)
P.rod((.655, 1.70, .02), (.885, 1.70, .02), .105, .105, 12, 'dark', ('gilt', 'gilt')); P.box((.77, 1.76, .02), (.11, .12, .14), 'dark'); ArmL = P

def cuff(P, x):  # what both forearms begin with: elbow guard
    y = 1.70; P.loft([[np.array((x + a * k, y + b * k, z)) for a, b in ((.0, .15), (.12, .06), (.12, -.08), (0, -.15), (-.12, -.08), (-.12, .06))] for k, z in ((.25, -.27), (.8, -.21), (1.0, -.10))], 'plate', ('gilt', 'dark'))
P = Part('ForeL', 'foreL')
x = .77; cuff(P, x); P.loft([oct8((x, 1.70, -.10), .10, .105, 'z'), oct8((x, 1.70, 0), .145, .15, 'z'), oct8((x, 1.70, .26), .155, .155, 'z'), oct8((x, 1.70, .38), .125, .12, 'z')], 'steel', ('dark', 'dark')); P.loft([oct8((x, 1.70, .33), .15, .145, 'z'), oct8((x, 1.70, .40), .135, .13, 'z')], 'gilt', ('gilt', 'dark'))
P.box((x + .21, 1.68, .14), (.19, .16, .26), 'dark')
SH = [(-.36, .20), (-.24, .335), (.10, .36), (.36, .25), (.62, .0), (.36, -.25), (.10, -.36), (-.24, -.335), (-.36, -.20), (-.39, 0)]  # the shield on his forearm: z, y
def shield(k, d, dome): return [np.array((x + .285 + d + dome * (1 - abs(b) / .36), 1.67 + b * k, .10 + (a - .06) * k)) for a, b in SH]
P.loft([shield(1, -.03, .06), shield(1, .005, .06)], 'gilt', ('dark', 'gilt'), ridge=(4, 9)); P.loft([shield(.90, .0, .068), shield(.875, .022, .068)], 'team', ('team', 'team'), ridge=(4, 9))
P.loft([[np.array((x + .365 + d, 1.67 + b * k, .14 + a * k)) for a, b in ((-.17, 0), (0, .12), (.20, 0), (0, -.12))] for k, d in ((1, -.01), (1, .02), (.55, .055))], 'plate', ('dark', 'gilt'), None, lambda i: 'gilt' if i == 0 else None)  # its boss

P = Part('HandL', 'handL')
P.rod((x, 1.70, .36), (x, 1.70, .47), .075, .075, 8, 'rubber'); P.loft([oct8((x, 1.70, .44), .10, .085, 'z'), oct8((x, 1.70, .49), .125, .10, 'z'), oct8((x, 1.69, .60), .12, .085, 'z')], 'steel', ('dark', 'dark'))
def finger(P, c, yaw, a0, a1, a2, w=.052, l=(.13, .11, .10), m='steel'):
    c = np.array(c, float); a = 0; M0 = ry(yaw)
    for k, (d, ln) in enumerate(zip((a0, a1, a2), l)):
        a += d; M = M0 @ rx(a); e = c + M @ np.array((0, 0, ln)); t = w * (1 - .14 * k); r = lambda p, q, k2: [p + M @ np.array(v) for v in ((-q, -q * k2, 0), (q, -q * k2, 0), (q, q * k2, 0), (-q, q * k2, 0))]
        P.loft([r(c - M @ np.array((0, 0, .012)), t * .52, 1.05), r(c + (e - c) * .6, t * .5, 1), r(e, t * (.44 if k < 2 else .08), .9)], m if k < 2 else 'plate', ('dark', 'dark' if k < 2 else 'plate')); c = e
for i, dx in enumerate((-.078, 0, .078)): finger(P, (x + dx, 1.725, .585), -.10 * (i - 1) * -1, .16, .62, .62)
finger(P, (x - .085, 1.64, .52), -.55, .25, -.10, -.55, .056, (.11, .10, .09))

# ---------- the cannon ----------
P = Part('ForeR', 'foreR')
x = -.77; cuff(P, x); P.loft([oct8((x, 1.70, -.10), .11, .11, 'z'), oct8((x, 1.70, -.02), .165, .165, 'z'), oct8((x, 1.70, .30), .175, .18, 'z'), oct8((x, 1.70, .38), .135, .14, 'z')], 'steel', ('dark', 'dark'))
P.loft([oct8((x, 1.70, .27), .183, .188, 'z'), oct8((x, 1.70, .325), .178, .183, 'z')], 'gilt', ('gilt', 'gilt')); P.loft([oct8((x, 1.70, .0), .173, .173, 'z'), oct8((x, 1.70, .04), .178, .178, 'z')], 'gilt', ('gilt', 'gilt'))
P.loft([[np.array((x + a, 1.88 + b, z)) for a, b in ((-.055, -.02), (.055, -.02), (.04, h), (-.04, h))] for z, h in ((-.06, .03), (.02, .085), (.22, .085), (.30, .02))], 'plate', None); P.box((x, 1.985, .19), (.022, .05, .03), 'gilt')  # rail and sight
P.box((x - .185, 1.70, .15), (.07, .19, .20), 'dark'); P.box((x - .20, 1.815, .15), (.09, .03, .24), 'gilt'); P.box((x - .20, 1.585, .15), (.09, .03, .24), 'gilt'); P.box((x - .20, 1.70, .035), (.085, .20, .03), 'plate'); P.box((x - .20, 1.70, .265), (.085, .20, .03), 'plate')  # the window of its power cell
P.studs_on((x - .15, 1.86, .10), (x - .15, 1.86, .24), 2).studs_on((x + .16, 1.60, .08), (x + .16, 1.60, .24), 3).studs_on((x + .16, 1.80, .08), (x + .16, 1.80, .24), 3)
P = Part('Barrel', 'barrel')
P.loft([oct8((x, 1.70, .20), .085, .085, 'z', .42), oct8((x, 1.70, 1.02), .078, .078, 'z', .42)], 'dark')
for k in range(3):
    z = .47 + k * .17; P.loft([oct8((x, 1.70, z - .045), .115, .115, 'z', .42), oct8((x, 1.70, z - .025), .137, .137, 'z', .42), oct8((x, 1.70, z + .025), .137, .137, 'z', .42), oct8((x, 1.70, z + .045), .115, .115, 'z', .42)], 'plate', ('plate', 'plate'), None, lambda i: 'gilt' if i == 1 else None)
for s in (1, -1): P.box((x + .118 * s, 1.70, .68), (.03, .05, .62), 'steel')
P.loft([oct8((x, 1.70, .92), .10, .10, 'z', .42), oct8((x, 1.70, .955), .145, .135, 'z', .36), oct8((x, 1.70, 1.10), .150, .140, 'z', .36), oct8((x, 1.70, 1.135), .125, .115, 'z', .36), oct8((x, 1.70, 1.135), .088, .082, 'z', .36), oct8((x, 1.70, 1.03), .078, .072, 'z', .36)], 'steel', ('steel', 'bore'), None, lambda i: 'gilt' if i == 2 else 'bore' if i == 4 else None)
for s in (1, -1): P.box((x + .146 * s, 1.70, 1.02), (.022, .10, .055), 'bore')
GUN = lambda q: (-.77 + (q[0] + .77) * 1.26 - .02, 1.70 + (q[1] - 1.70) * 1.26, .02 + (q[2] - .02) * 1.14)
for P in Part.all[-2:]: P.V = [GUN(q) for q in P.V]; P.studs = [GUN(q) for q in P.studs]

# ---------- legs ----------
P = Part('ThighL', 'thighL'); a, b = J['thighL'], J['shinL']
P.rod((.13, 1.34, 0), (.36, 1.34, 0), .125, .125, 12, 'dark'); at = lambda k: a + (b - a) * k
P.loft([oct8(at(.06), .13, .15), oct8(at(.24), .185, .20), oct8(at(.66), .180, .195), oct8(at(.86), .14, .15)], 'steel', ('dark', 'dark'))
c = at(.30); d = at(.80); P.prism([(c[0] - .13, c[1], c[2] + .20), (c[0] + .15, c[1] + .04, c[2] + .20), (d[0] + .15, d[1], d[2] + .172), (d[0], d[1] - .05, d[2] + .185), (d[0] - .14, d[1], d[2] + .172)], (0, 0, .036), 'plate', 'gilt'); P.stud((c[0] + .11, c[1] - .02, c[2] + .24), (c[0] - .10, c[1] - .03, c[2] + .24), (d[0], d[1] + .01, d[2] + .22))
P.rod((b[0] - .19, b[1], b[2]), (b[0] + .19, b[1], b[2]), .115, .115, 12, 'dark', ('gilt', 'gilt')); ThighL = P
P = Part('ShinL', 'shinL'); a, b = J['shinL'], J['footL']
P.loft([[np.array((a[0] + u * k, a[1] + .01 + v * k, z)) for u, v in ((0, .21), (.17, .08), (.15, -.12), (0, -.20), (-.15, -.12), (-.17, .08))] for k, z in ((1.0, a[2] + .11), (.88, a[2] + .17), (.18, a[2] + .28))], 'plate', ('dark', 'gilt'), None, lambda i: 'gilt' if i == 0 else None)  # the knee
def shin(y, w, f, bk, k): cx, cz = a[0] + (b[0] - a[0]) * (a[1] - y) / (a[1] - b[1]), a[2] + (b[2] - a[2]) * (a[1] - y) / (a[1] - b[1]); return [np.array((cx + u, y, cz + v)) for u, v in ((0, f + k), (w * .78, f * .62), (w, -.02), (w * .8, -bk * .8), (0, -bk), (-w * .8, -bk * .8), (-w, -.02), (-w * .78, f * .62))]
P.loft([shin(.77, .14, .13, .14, .01), shin(.68, .20, .20, .22, .04), shin(.46, .235, .235, .25, .055), shin(.30, .26, .265, .235, .055), shin(.24, .235, .235, .20, .035)], 'steel', ('dark', 'dark'), None, lambda i: 'gilt' if i == 3 else None)
for s in (1, -1): P.prism([(b[0] - .003 + .025 * s, .345, .302), (b[0] + .165 * s, .35, .208), (b[0] - .008 + .145 * s, .62, .182), (b[0] - .012 + .025 * s, .64, .262)], (.014 * s, 0, .030), 'plate', 'gilt'); P.stud((b[0] + .145 * s, .38, .25), (b[0] + .13 * s, .59, .22), (b[0] + .05 * s, .38, .32), (b[0] + .04 * s, .60, .29))
P.rod((b[0] - .02, .80, -.13), (b[0] - .01, .55, -.24), .04, .04, 8, 'plate'); P.box((b[0] - .01, .53, -.25), (.13, .24, .10), 'dark'); P.seam((b[0] + .25, .34, .05), (b[0] + .20, .66, .05)).seam((b[0] - .25, .34, .05), (b[0] - .22, .66, .05)); ShinL = P
P = Part('FootL', 'footL'); X = b[0]
P.rod((X - .16, .245, -.02), (X + .16, .245, -.02), .095, .095, 10, 'dark')
def sole(z, w, h, k=.72): return [np.array((X + u, y, z)) for u, y in ((-w, .0), (w, .0), (w, h * .55), (w * k, h), (-w * k, h), (-w, h * .55))]
P.loft([sole(-.31, .16, .11), sole(-.23, .225, .20), sole(.02, .245, .255), sole(.17, .25, .215), sole(.215, .245, .175)], 'steel', ('dark', 'dark'), None, lambda i: 'gilt' if i == 2 else None)
for s in (1, -1): P.loft([[np.array((X + .012 * s + (u + (z - .17) * .12) * s, y, z)) for u, y in ((0, 0), (w, 0), (w, h * .6), (w * .7, h), (0, h))] for z, w, h in ((.18, .228, .160), (.37, .205, .125), (.50, .12, .055))], 'plate', ('dark', 'gilt'))
P.loft([sole(-.37, .07, .05), sole(-.27, .10, .14)], 'plate'); P.stud((X + .16, .19, .10), (X - .16, .19, .10)); FootL = P

for s, n in ((PadL, 'pad'), (ArmL, 'arm'), (ThighL, 'thigh'), (ShinL, 'shin'), (FootL, 'foot')): s.mirror(s.name[:-1] + 'R', n + 'R')

# ---------- what shines (kept out of the picture: the game lets these shapes glow by themselves) ----------
G = Part('gHead', 'gHead')
for s in (1, -1): G.prism([face(.012 * s, 2.474, .014), face(.106 * s, 2.479, .014), face(.102 * s, 2.497, .014), face(.012 * s, 2.488, .014)], (.002 * s, 0, .006), 'glow')
G.prism([(-.007, 2.33, .13 + .243), (.007, 2.33, .13 + .243), (.007, 2.45, .13 + .257), (-.007, 2.45, .13 + .257)], (0, 0, .008), 'glow')
G = Part('gChest', 'gChest'); lozenge(1.985, .533, .058, .125, .025, 'glow', None, G)
G = Part('gBack', 'gBack'); G.box((0, 1.98, -.658), (.28, .30, .006), 'glow')
for s in (1, -1): M = rz(-.42 * s) @ rx(-.30); G.box(np.array((.24 * s, 2.42, -.50)) + M @ np.array((0, .002, 0)), (.176, .20, .118), 'glow', M)
G = Part('gFore', 'gFore'); G.box((-.77 - .222, 1.70, .15), (.012, .17, .18), 'glow')
G = Part('gBarrel', 'gBarrel')
for k in range(2): z = .555 + k * .17; G.loft([oct8((-.77, 1.70, z - .018), .098, .098, 'z', .42), oct8((-.77, 1.70, z + .018), .098, .098, 'z', .42)], 'glow')
G.loft([oct8((-.77, 1.70, 1.036), .06, .056, 'z', .36), oct8((-.77, 1.70, 1.042), .06, .056, 'z', .36)], 'glow')
for P in Part.all: P.V = [GUN(q) for q in P.V] if P.name in ('gFore', 'gBarrel') else P.V
for k in ('barrel', 'gFore', 'gBarrel'): J[k] = np.array(GUN(J[k]))
HEAD = lambda q: (q[0] * 1.22, 2.36 + (q[1] - 2.36) * 1.24 + .055, .13 + (q[2] - .13) * 1.2 + .015)  # a bigger helm, clear of the collar
for P in Part.all:
    if P.bone in ('head', 'gHead'): P.V = [HEAD(q) for q in P.V]; P.studs = [HEAD(q) for q in P.studs]
J['gHead'] = np.array(HEAD(J['gHead']))

# ---------- into Blender ----------
COL = {'steel': (.060, .070, .084), 'plate': (.150, .165, .185), 'gilt': (.56, .34, .11), 'team': (.60, .02, .52), 'rubber': (.018, .019, .022), 'dark': (.036, .040, .047), 'bore': (.006, .006, .007), 'glow': (.10, .75, 1.)}
ROUGH = {'steel': (.42, .85), 'plate': (.34, .9), 'gilt': (.34, .95), 'team': (.42, .25), 'rubber': (.8, 0), 'dark': (.55, .6), 'bore': (.9, 0), 'glow': (1, 0)}
MAT = {}
def nodes(m, kind):
    """The painted look of a material. kind: what the bake wants to see (col = colours, mr = roughness and metal, nor = rounded edges)."""
    m.use_nodes = True; T = m.node_tree; T.nodes.clear(); N = lambda t, **k: [setattr(n, a, v) for n in [T.nodes.new(t)] for a, v in k.items()] and T.nodes[-1] or T.nodes[-1]; L = lambda a, b: T.links.new(a, b)
    key = m['key']; out = T.nodes.new('ShaderNodeOutputMaterial'); geo = T.nodes.new('ShaderNodeNewGeometry'); bev = T.nodes.new('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = .011
    if kind == 'nor': p = T.nodes.new('ShaderNodeBsdfDiffuse'); L(bev.outputs[0], p.inputs['Normal']); L(p.outputs[0], out.inputs[0]); return
    dot = T.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L(bev.outputs[0], dot.inputs[0]); L(geo.outputs['Normal'], dot.inputs[1])
    edge = T.nodes.new('ShaderNodeMapRange'); edge.inputs[1].default_value = .995; edge.inputs[2].default_value = .90; L(dot.outputs['Value'], edge.inputs[0])  # 1 on the edges
    n1 = T.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 9; n1.inputs['Detail'].default_value = 6; n1.inputs['Roughness'].default_value = .65; L(geo.outputs['Position'], n1.inputs['Vector'])
    n2 = T.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 46; n2.inputs['Detail'].default_value = 4; L(geo.outputs['Position'], n2.inputs['Vector'])
    math_ = lambda op, a, b: [setattr(n, 'operation', op) or [L(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v) for i, v in enumerate((a, b))] and n for n in [T.nodes.new('ShaderNodeMath')]][0].outputs[0]
    wearN = T.nodes.new('ShaderNodeMapRange'); wearN.inputs[1].default_value = .42; wearN.inputs[2].default_value = .60; L(n1.outputs[0], wearN.inputs[0]); wear = math_('MULTIPLY', edge.outputs[0], wearN.outputs[0])
    scr = T.nodes.new('ShaderNodeMapRange'); scr.inputs[1].default_value = .66; scr.inputs[2].default_value = .72; L(n2.outputs[0], scr.inputs[0])  # small knocks
    hard = key in ('steel', 'plate', 'gilt', 'team', 'dark'); em = T.nodes.new('ShaderNodeEmission'); L(em.outputs[0], out.inputs[0])
    if kind == 'mr':
        r, mt = ROUGH[key]; c = T.nodes.new('ShaderNodeCombineColor'); L(math_('ADD', r - (.02 if hard else 0), math_('ADD', math_('MULTIPLY', n1.outputs[0], .26 if hard else 0), math_('MULTIPLY', wear, -.16 if hard else 0))), c.inputs[1]); L(math_('MAXIMUM', mt, math_('MULTIPLY', wear, .8 if key == 'team' else 0)), c.inputs[2]); L(c.outputs[0], em.inputs[0]); return
    base = np.array(COL[key])
    mix = lambda f, a, b: mixer(T, L, f, a, b)
    c = mix(n1.outputs[0], tuple(base * .74), tuple(np.minimum(1, base * 1.28)))
    if hard:
        bright = (.50, .53, .57) if key in ('steel', 'plate', 'team', 'dark') else (.86, .66, .32); c = mix(math_('MULTIPLY', wear, .85 if key != 'dark' else .4), c, bright); c = mix(math_('MULTIPLY', scr.outputs[0], .35), c, bright if key != 'team' else tuple(base * .4))
        run = T.nodes.new('ShaderNodeTexNoise'); run.inputs['Detail'].default_value = 5; sc3 = T.nodes.new('ShaderNodeVectorMath'); sc3.operation = 'MULTIPLY'; sc3.inputs[1].default_value = (30, 30, 2.6); L(geo.outputs['Position'], sc3.inputs[0]); L(sc3.outputs[0], run.inputs['Vector'])
        wet = T.nodes.new('ShaderNodeMapRange'); wet.inputs[1].default_value = .50; wet.inputs[2].default_value = .68; L(run.outputs[0], wet.inputs[0]); c = mix(math_('MULTIPLY', wet.outputs[0], .55), c, tuple(base * .42))  # soot and rain have run down the plates
        sep = T.nodes.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0]); low = T.nodes.new('ShaderNodeMapRange'); low.inputs[1].default_value = .62; low.inputs[2].default_value = .02; L(sep.outputs[2], low.inputs[0])
        mud = T.nodes.new('ShaderNodeMapRange'); mud.inputs[1].default_value = .38; mud.inputs[2].default_value = .58; L(n1.outputs[0], mud.inputs[0]); c = mix(math_('MULTIPLY', math_('MULTIPLY', low.outputs[0], mud.outputs[0]), .75), c, (.085, .062, .040))  # the dirt of the road on his boots
    L(c, em.inputs[0])
def mixer(T, L, f, a, b):
    n = T.nodes.new('ShaderNodeMixRGB')
    if hasattr(f, 'links'): L(f, n.inputs[0])
    else: n.inputs[0].default_value = f
    for i, v in ((1, a), (2, b)):
        if hasattr(v, 'links'): L(v, n.inputs[i])
        else: n.inputs[i].default_value = (*[float(x) for x in v], 1)
    return n.outputs[0]
for k in COL: MAT[k] = bpy.data.materials.new(k); MAT[k]['key'] = k; MAT[k].diffuse_color = (*COL[k], 1)
KEYS = list(COL)

def make(P):
    me = bpy.data.meshes.new(P.name); me.from_pydata([B3(v) for v in P.V], [], [q for q, _ in P.F]); [me.materials.append(MAT[k]) for k in KEYS]
    for p, (_, m) in zip(me.polygons, P.F): p.material_index = KEYS.index(m)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(25)); o = bpy.data.objects.new(P.name, me); sc.collection.objects.link(o); return o
def panels(P, o):
    """The same piece with worked surfaces: every larger face becomes a frame round a sunken panel, riveted at its corners; the painted ones get a gilt line."""
    c = o.copy(); me = c.data = bpy.data.meshes.new(P.name + '_p'); sc.collection.objects.link(c); me.from_pydata([B3(v) for v in P.V], [], [q for q, _ in P.F]); [me.materials.append(MAT[k]) for k in KEYS]
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); big = []
    for f, (_, m) in zip(bm.faces, P.F): f.material_index = KEYS.index(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        m = KEYS[f.material_index]; ct = f.calc_center_median(); w = min((ct - (e.verts[0].co + e.verts[1].co) / 2).length for e in f.edges) if f.calc_area() > .006 else 0  # (half its width)
        if m in ('steel', 'plate', 'team') and w > .036:
            big.append((f, m, w)); bent = max(abs((v.co - ct).dot(f.normal)) for v in f.verts)
            if bent > .008 and not P.twin: print('BENT', P.name, m, 'by', round(bent * 1000), 'mm at', [round(x, 2) for x in (ct.x, ct.z, -ct.y)], len(f.verts))
    for f, m, w in big:
        edge = min(.026, max(.011, w * .24)); bmesh.ops.inset_individual(bm, faces=[f], thickness=edge, depth=0, use_even_offset=True)
        ct = f.calc_center_median(); cs = [v.co.copy() for v in f.verts]
        if m != 'team' and w > .062 and len(cs) <= 6: P.small += [(p.x, p.z, -p.y) for p in (v + (ct - v).normalized() * .024 for v in cs)]
        rim = bmesh.ops.inset_individual(bm, faces=[f], thickness=.009 if w > .06 else .007, depth=-.0045 if m != 'team' else .002, use_even_offset=True)['faces']
        for q in rim: q.material_index = KEYS.index('bore' if m != 'team' else 'gilt')
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(25)); return c
def detail(P, o):
    """Rivets and seams, laid on the surface: they only go into the picture."""
    from mathutils.bvhtree import BVHTree
    bv = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); bm = bmesh.new(); r = .0135
    for s, r in [(s, .0135) for s in P.studs] + [(s, .0085) for s in P.small]:
        p, n, *_ = bv.find_nearest(Vector(B3(s)))
        if p is None: continue
        q = n.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r, matrix=Matrix.Translation(p) @ q @ Matrix.Diagonal((1, 1, .62, 1)))
    faces = {f: KEYS.index('gilt' if P.name in ('PadL', 'Torso') else 'plate') for f in bm.faces}
    for pts in P.seams:
        a, b = (Vector(B3(p)) for p in pts); L = []
        for i in range(25):
            p, n, *_ = bv.find_nearest(a.lerp(b, i / 24)); w = (b - a).cross(n).normalized() * .008; L.append((bm.verts.new(p + n * .002 + w), bm.verts.new(p + n * .002 - w)))
        for (p, q), (s, t) in zip(L, L[1:]): faces[bm.faces.new((p, q, t, s))] = KEYS.index('bore')
    if not faces: bm.free(); return None
    for f, m in faces.items(): f.material_index = m; f.smooth = True
    me = bpy.data.meshes.new(P.name + '_d'); bm.to_mesh(me); bm.free(); [me.materials.append(MAT[k]) for k in KEYS]; o = bpy.data.objects.new(P.name + '_d', me); sc.collection.objects.link(o); return o

body = [p for p in Part.all if p.bone[0] != 'g']; glow = [p for p in Part.all if p.bone[0] == 'g']
OB = {p.name: make(p) for p in Part.all}; tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
print('TRIANGLES', sum(tris(OB[p.name]) for p in body), '+', sum(tris(OB[p.name]) for p in glow), {p.name: tris(OB[p.name]) for p in body})
bpy.context.view_layer.update()

def pictures(d, objs=None, name='look', views=((35, 12), (0, 6), (-40, 14), (180, 10), (90, 6), (30, 50)), size=560, h=1.38, dist=7.2, eevee=False):
    os.makedirs(d, exist_ok=True); sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x = sc.render.resolution_y = size
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.42, .52, .66, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 70
    for nm, e, r in (('key', 3.6, (.9, .15, .7)), ('rim', 2.2, (1.0, 0, 3.6))): l = bpy.data.objects.new(nm, bpy.data.lights.new(nm, 'SUN')); l.data.energy = e; l.data.angle = .1; l.rotation_euler = r; sc.collection.objects.link(l)
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)]); g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g); gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.16, .15, .11, 1); me.materials.append(gm)
    for i, (yaw, el) in enumerate(views):
        a, e = math.radians(yaw), math.radians(el); c = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist + Vector((0, 0, h)); cam.location = c; cam.rotation_euler = (Vector((0, 0, h)) - c).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{d}/{name}_{i}.png'; bpy.ops.render.render(write_still=True)

if LOOK:
    for k, m in MAT.items():
        m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*COL[k], 1); b.inputs['Roughness'].default_value = ROUGH[k][0]; b.inputs['Metallic'].default_value = ROUGH[k][1]
        if k == 'team': b.inputs['Base Color'].default_value = (.03, .10, .42, 1)
        if k == 'glow': b.inputs['Emission Color'].default_value = (*COL[k], 1); b.inputs['Emission Strength'].default_value = 5
        bv = m.node_tree.nodes.new('ShaderNodeBevel'); bv.inputs['Radius'].default_value = .011; m.node_tree.links.new(bv.outputs[0], b.inputs['Normal'])
    for p in body: n = panels(p, OB[p.name]); detail(p, OB[p.name]); OB[p.name].hide_render = True
    pictures(LOOK); sys.exit()

# ---------- the picture: rivets, worn edges, dirt and shadows in the corners, baked from a finer model ----------
def only(*L):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active = L[-1]
def copy(o): c = o.copy(); c.data = o.data.copy(); sc.collection.objects.link(c); return c
def join(L, name): only(*L); bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = o.data.name = name; return o

def cull(o):
    """Faces that lie inside another solid of the same piece are never seen: they would only waste room in the picture."""
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new(); bm.from_mesh(o.data); bv = BVHTree.FromBMesh(bm); dirs = [Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)) for i in range(60) for z in [1 - (i + .5) / 30] for a in [i * 2.39996]]; gone = []
    for f in bm.faces:
        a, b, c = (v.co for v in f.verts[:3]); pts = [a * (i + .15) / 6.45 + b * (j + .15) / 6.45 + c * (6 - i - j + .15) / 6.45 for i in range(7) for j in range(7 - i)] + ([a.lerp(c, .5), a.lerp(f.verts[3].co, .5), c.lerp(f.verts[3].co, .5), a.lerp(c, .5).lerp(f.verts[3].co, .5)] if len(f.verts) > 3 else [])
        if not any(d.dot(f.normal) > .05 and bv.ray_cast(p + f.normal * 1e-4, d)[0] is None for p in pts for d in dirs): gone.append(f)
    bmesh.ops.delete(bm, geom=gone, context='FACES'); bm.to_mesh(o.data); bm.free(); return len(gone)

mine = [p for p in body if not p.twin]; FINE = {}
for p in mine: FINE[p.name] = [x for x in (panels(p, OB[p.name]), detail(p, OB[p.name])) if x]
print('HIDDEN FACES', sum(cull(OB[p.name]) for p in mine))
for p in mine: OB[p.name].data.uv_layers.new(name='UVMap')
only(*[OB[p.name] for p in mine]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=.0035, area_weight=.3, correct_aspect=True, scale_to_bounds=False)
bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
from bpy_extras.mesh_utils import mesh_linked_uv_islands
for p in mine:  # the dull dark parts between the plates need less of the picture
    me = OB[p.name].data; uv = me.uv_layers[0].data
    for isl in mesh_linked_uv_islands(me):
        if all(KEYS[me.polygons[i].material_index] in ('dark', 'rubber', 'bore') for i in isl):
            for i in isl:
                for l in me.polygons[i].loop_indices: uv[l].uv = uv[l].uv * .5
only(*[OB[p.name] for p in mine]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0045, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
for p in mine:  # the top left corner stays free: the game paints it white for gear (see teamMap in anim.js)
    for l in OB[p.name].data.uv_layers[0].data: l.uv = (l.uv[0] * .985 + .013, l.uv[1] * .985)
for p in body:  # the right side is the left one in a mirror, picture and all
    if not p.twin: continue
    bpy.data.objects.remove(OB[p.name]); o = copy(OB[p.twin.name]); o.name = p.name; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.scale(bm, vec=(-1, 1, 1), verts=bm.verts); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); OB[p.name] = o

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False;  sc.render.bake.margin = max(8, TEX // 64); sc.render.bake.use_clear = False
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .55
def bake(kind, target, high=None, samples=16, size=TEX * 2, noncolor=True):  # (twice as fine, then halved: thin lines stay whole)
    im = bpy.data.images.new(kind, size, size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (.5, .5, 1, 1) if kind == 'nor' else (0, 0, 0, 1)
    tm = bpy.data.materials.new('bake_' + kind); tm.use_nodes = True; n = tm.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; tm.node_tree.nodes.active = n
    was = {o: [m for m in o.data.materials] for o in target}
    for o in target:
        for i in range(len(o.data.materials)): o.data.materials[i] = tm
    sc.cycles.samples = samples; b = sc.render.bake; b.use_selected_to_active = bool(high); b.cage_extrusion = .013; b.max_ray_distance = .034; b.normal_space = 'TANGENT'
    if high:
        for m in MAT.values(): nodes(m, kind)
        only(*high, target[0]); bpy.ops.object.bake(type='NORMAL' if kind == 'nor' else 'EMIT')
    else: only(*target); bpy.ops.object.bake(type='AO')
    for o, L in was.items():
        for i, m in enumerate(L): o.data.materials[i] = m
    a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(size, size, 4)
hid = [o for L in FINE.values() for o in L] + [OB[p.name] for p in glow]
for o in hid: o.hide_render = True
ao = bake('ao', [OB[p.name] for p in mine], None, 96)[..., 0]
for o in hid: o.hide_render = False
low = []
for i, p in enumerate(mine):  # for the rest the pieces are pulled apart, so that none of them gets in the way of another
    c = copy(OB[p.name]); low.append(c)
    for o in [c] + FINE[p.name]: o.location.x += i * 4
bpy.context.view_layer.update(); low = join(low, 'low'); high = [o for L in FINE.values() for o in L]
for o in OB.values(): o.hide_render = True
col = bake('col', [low], high, 24); mr = bake('mr', [low], high, 8); nor = bake('nor', [low], high, 48)
for o in high + [low]: bpy.data.objects.remove(o)
for o in OB.values(): o.hide_render = False
srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
shade = np.clip(.22 + .78 * (ao / max(.5, np.percentile(ao[ao > 0], 92))) ** 1.15, 0, 1)[..., None]
def picture(name, a, space):
    im = bpy.data.images.new(name, a.shape[1], a.shape[0], alpha=False); im.colorspace_settings.name = space; b = np.ones_like(a); b[..., :3] = np.clip(a[..., :3], 0, 1); im.pixels.foreach_set(b.astype(np.float32).ravel()); im.update()
    d = opt('--keep')
    if d: os.makedirs(d, exist_ok=True); im.filepath_raw = f'{d}/{name}.png'; im.file_format = 'PNG'; im.save()
    im.pack(); return im
small = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
nor[nor[..., 2] < .55] = (.5, .5, 1, 1); nor = small(nor); v = nor[..., :3] * 2 - 1; nor[..., :3] = v / np.maximum(1e-6, np.linalg.norm(v, axis=2, keepdims=True)) * .5 + .5  # (where two solids touch the bake looks at a back side)
col, mr, shade = small(np.concatenate([col[..., :3] * shade, col[..., 3:]], 2)), small(mr), 1
C = col.copy(); C[..., :3] = srgb(np.clip(col[..., :3] * shade, 0, 1)); q = TEX // 85; C[-q:, :q] = 1; I_col = picture('ironclad', C, 'sRGB'); I_mr = picture('ironclad_mr', small(mr), 'Non-Color'); I_nor = picture('ironclad_n', nor, 'Non-Color')

M = bpy.data.materials.new('Ironclad'); M.use_nodes = True; T = M.node_tree; bs = T.nodes['Principled BSDF']; tex = lambda im: [setattr(n, 'image', im) or n for n in [T.nodes.new('ShaderNodeTexImage')]][0]
T.links.new(tex(I_col).outputs[0], bs.inputs['Base Color']); sep = T.nodes.new('ShaderNodeSeparateColor'); T.links.new(tex(I_mr).outputs[0], sep.inputs[0]); T.links.new(sep.outputs['Green'], bs.inputs['Roughness']); T.links.new(sep.outputs['Blue'], bs.inputs['Metallic'])
nm = T.nodes.new('ShaderNodeNormalMap'); T.links.new(tex(I_nor).outputs[0], nm.inputs['Color']); T.links.new(nm.outputs[0], bs.inputs['Normal'])
MG = bpy.data.materials.new('Glow'); MG.use_nodes = True; MG.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*COL['glow'], 1)

# ---------- skeleton ----------
arm = bpy.data.objects.new('Armature', bpy.data.armatures.new('Armature')); sc.collection.objects.link(arm); only(arm); bpy.ops.object.mode_set(mode='EDIT')
for n in JOINT: b = arm.data.edit_bones.new(n); b.head = B3(J[n]); b.tail = Vector(b.head) + Vector((0, 0, .1)); b.roll = 0; b.parent = arm.data.edit_bones.get(JOINT[n][0] or '')
bpy.ops.object.mode_set(mode='OBJECT'); PTS = []
for p in Part.all:
    o = OB[p.name]; o.vertex_groups.new(name=p.bone).add(range(len(o.data.vertices)), 1, 'REPLACE'); o.data.materials.clear(); o.data.materials.append(M if p in body else MG)
    for q in o.data.polygons: q.material_index = 0
    if p in body: PTS.append((p.bone, np.array([(v.co.x, v.co.z, -v.co.y) for v in o.data.vertices])))
BODY, GLOW = join([OB[p.name] for p in body], 'Body'), join([OB[p.name] for p in glow], 'Glow')
for o in (BODY, GLOW): o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm

# ---------- moves ----------
ORDER = list(JOINT); FPS = 30; sc.render.fps = FPS
def frame(d, p): y = d / np.linalg.norm(d); z = p - y * p.dot(y); z /= np.linalg.norm(z); return np.stack([np.cross(y, z), y, z], 1)
S01 = lambda a, b, t: (lambda k: k * k * (3 - 2 * k))(min(1, max(0, (t - a) / (b - a)))); sin, cos, pi = math.sin, math.cos, math.pi
STAND = {'hip': (0, 0, 0), 'rot': np.eye(3), 'footL': (.46, .25, .06, 0, .16), 'footR': (-.46, .25, -.10, 0, -.20), 'glow': 1, 'fire': 1, 'slide': 0}  # feet: ankle x, y, z, pitch (toes down), yaw
def solve(p):
    """Every joint's turn and place from a pose: turns are given in the parent's frame, the legs are worked out from where the feet stand."""
    p = {**STAND, **p}; W = {}; E = np.eye(3); W['hips'] = (p['rot'], J['hips'] + np.array(p['hip'], float)); size = {}
    for b in ORDER[1:]:
        q = JOINT[b][0]
        if b[:-1] in ('thigh', 'shin', 'foot'): continue
        R, at = W[q]; off = J[b] - J[q]; at = at + R @ off
        if b == 'barrel': at = at + R @ np.array((0, 0, p['slide']))
        W[b] = (R @ p.get(b, E), at)
        if b[0] == 'g': k = p['fire'] if b == 'gBarrel' else p['glow']; size[b] = (k, k, 1) if b == 'gBarrel' and k > .05 else (k, k, k)
    for s, o in (('L', 1), ('R', -1)):
        x, y, z, pitch, yaw = p['foot' + s]; A = np.array((x, y, z)); R, at = W['hips']; H = at + R @ (J['thigh' + s] - J['hips']); t0, s0 = J['shin' + s] - J['thigh' + s], J['foot' + s] - J['shin' + s]; l1, l2 = np.linalg.norm(t0), np.linalg.norm(s0)
        d = A - H; D = np.linalg.norm(d); d /= D; D = min(D, (l1 + l2) * .9985); A = H + d * D; k = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D); pole = p.get('pole' + s); pole = np.array(pole, float) if pole is not None else ry(yaw * .7) @ np.array((.10 * o, 0, 1.)); pp = pole - d * pole.dot(d); pp /= np.linalg.norm(pp)
        K = H + d * l1 * k + pp * l1 * math.sqrt(max(0, 1 - k * k)); W['thigh' + s] = (frame(K - H, pole) @ frame(t0, np.array((0, 0, 1.))).T, H); W['shin' + s] = (frame(A - K, pole) @ frame(s0, np.array((0, 0, 1.))).T, K); W['foot' + s] = (ry(yaw) @ rx(pitch), A)
    return W, size
def lowest(W): return min((pts - J[b]).dot(W[b][0].T)[:, 1].min() + W[b][1][1] for b, pts in PTS)
def lift(p, dy): q = {**STAND, **p}; h = q['hip']; return {**q, 'hip': (h[0], h[1] + dy, h[2]), **{f: (q[f][0], q[f][1] + dy, *q[f][2:]) for f in ('footL', 'footR')}}
CM = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))); arm.animation_data_create(); REST = {b.name: b.matrix_local.copy() for b in arm.data.bones}
for b in arm.pose.bones: b.rotation_mode = 'QUATERNION'
def clip(name, dur, fn, ground=None):
    """Write a move: fn(seconds) → pose. ground = from when on the whole man is kept from sinking into the ground (falls)."""
    n = round(dur * FPS) + 1; act = bpy.data.actions.new(name); arm.animation_data.action = act; last = {}
    for f in range(n):
        t = f / FPS; p = fn(t); W, size = solve(p)
        if ground is not None and t >= ground: low = lowest(W); W, size = solve(lift(p, -low if t > ground + .25 else max(0, -low)))
        arm_m = {}
        for b in ORDER:
            R, at = W[b]; m = (CM @ Matrix(R.tolist()) @ CM.transposed()).to_4x4() @ REST[b].to_3x3().to_4x4(); m.translation = B3(at); par = JOINT[b][0]; arm_m[b] = m
            basis = REST[b].inverted() @ m if par is None else (arm_m[par] @ REST[par].inverted() @ REST[b]).inverted() @ m
            pb = arm.pose.bones[b]; q = basis.to_quaternion(); q = -q if b in last and last[b].dot(q) < 0 else q; last[b] = q; pb.location = basis.translation; pb.rotation_quaternion = q; s = size.get(b, (1, 1, 1)); pb.scale = (s[0], s[2], s[1]) if b == 'gBarrel' else s
            for c in ('location', 'rotation_quaternion') + (('scale',) if b[0] == 'g' else ()): pb.keyframe_insert(c, frame=f)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]
    st.name = name; tr.mute = True; arm.animation_data.action = None; print('CLIP', name, n)

LOW = {'armR': rz(-.05) @ rx(.10), 'foreR': rx(.80), 'armL': rz(.10) @ rx(.12), 'foreL': ry(-.20) @ rx(.62), 'handL': rx(.15)}  # the cannon hangs at his side
AIM = {'chest': ry(.20) @ rx(.05), 'armR': ry(-.20) @ rx(-.10), 'foreR': rx(.07), 'armL': rz(.17) @ rx(-.40), 'foreL': ry(-.88) @ rx(.13), 'handL': rx(.35), 'head': ry(-.17)}  # the cannon levelled, the shield before him
WIDE = {'footL': (.48, .25, .30, 0, .10), 'footR': (-.50, .25, -.30, 0, -.42)}
def breath(t, T, k=1): return sin(t / T * 2 * pi) * k
def idle(t):
    b = breath(t, 4); look_ = .34 * (S01(.6, 1.1, t) - S01(1.9, 2.4, t)) - .26 * (S01(2.6, 3.0, t) - S01(3.5, 3.95, t))
    return {**LOW, 'hip': (.02, -.035 + .008 * b, 0), 'chest': rx(.045 - .018 * b), 'head': ry(look_) @ rx(-.02), 'armR': rz(-.05 - .012 * b) @ rx(.10), 'foreR': rx(.80 + .02 * b), 'padL': rz(.025 * b), 'padR': rz(-.025 * b), 'glow': 1 + .06 * b}
def guard(t):
    b = breath(t, 2); return {**AIM, **WIDE, 'hip': (0, -.115 + .012 * b, .03), 'rot': rx(.05), 'foreR': rx(.07 - .018 * b), 'padL': rz(.03 * b), 'padR': rz(-.03 * b), 'glow': 1.05 + .05 * b, 'fire': 1.08 + .06 * b}
def stride(T, S, duty, up, lean, bob, arms, low):
    def leg(u, side):
        u %= 1; span = S * duty; x = .40 * side + .02 * side * sin(2 * pi * u)
        if u < duty: z = span / 2 - S * u; k = u / duty; pitch = -.24 * (1 - S01(0, .16, k)) + .62 * S01(.66, 1, k); y = .25 + (.31 * sin(max(0, pitch)) * .9 + .30 * sin(max(0, -pitch)) * .8)
        else: k = (u - duty) / (1 - duty); e = k * k * (3 - 2 * k) * .75 + k * .25; z = -span / 2 + span * e; pitch = .62 * (1 - S01(0, .55, k)) - .24 * S01(.5, .95, k); y = .25 + up * sin(pi * min(1, k * 1.04)) ** .9 + .19 * (1 - S01(0, .35, k)) + .058 * S01(.6, 1, k)
        return (x, y, z + .02, pitch, .08 * side)
    def at(t):
        u = t / T % 1; c, w = cos(2 * pi * u), 4 * pi * u; hit = (2 * u - .02) % 1; thud = math.exp(-hit * 9) * sin(min(1, hit * 5) * pi) if hit < .9 else 0
        sway = cos(2 * pi * (u - duty / 2)); jig = math.exp(-hit * 5) * cos(hit * 26) * (1 if hit < .9 else 0)
        return {'footL': leg(u, 1), 'footR': leg(u + .5, -1), 'hip': (.065 * sway, low - bob * cos(w - .7) - .035 * thud, .02), 'rot': ry(-.13 * c) @ rz(-.035 * sway) @ rx(lean * .5), 'spine': rx(lean * .3), 'chest': ry(.24 * cos(2 * pi * (u - .04))) @ rz(.045 * cos(2 * pi * (u - duty / 2 - .05))) @ rx(lean * .3 + .05 * thud), 'head': ry(-.11 * cos(2 * pi * (u - .04))) @ rx(-lean * .8 - .04 * thud),
                'armR': rz(-.07) @ rx(.08 - arms * cos(2 * pi * (u - .05))), 'foreR': rx(.52 + .05 * thud - arms * .3 * cos(2 * pi * (u - .1))), 'armL': rz(.09) @ rx(.05 + arms * 1.25 * cos(2 * pi * (u - .05))), 'foreL': ry(-.35) @ rx(.36 + arms * .7 * cos(2 * pi * (u - .1))), 'handL': rx(.3), 'padL': rz(.05 * jig), 'padR': rz(-.05 * jig)}
    return at
WALK, RUN = stride(1.1, 1.9, .58, .15, .13, .030, .17, -.085), stride(.8, 2.4, .52, .24, .30, .045, .34, -.13)
def shot(t, at=.30, T=1.2):
    """He braces, the coils charge up, the cannon kicks: the barrel runs back, the whole suit is shoved on its heels and settles again."""
    g = guard(t * 2 / T); wind = S01(0, at * .85, t); k = t - at; kick = 0 if k < 0 else min(1, k / .045) * math.exp(-max(0, k - .045) * 5.2); back = 0 if k < 0 else (min(1, k / .035) if k < .10 else 1 - S01(.10, .55, k)); sway = 0 if k < 0 else math.exp(-k * 4) * sin(k * 13)
    ch = wind * (1 if k < 0 else math.exp(-k * 16)) + (0 if k < 0 else -.75 * S01(.03, .12, k) * (1 - S01(.4, .85, k)))
    return {**g, 'hip': (0, -.115 - .05 * wind * (1 if k < 0 else 1 - S01(0, .3, k)) - .05 * kick, .03 + .035 * wind * (1 if k < 0 else 0) - .15 * kick), 'rot': rx(.05 + .05 * wind * (1 if k < 0 else 0) - .13 * kick), 'chest': ry(.20 - .30 * kick) @ rx(.05 - .10 * kick + .03 * sway), 'head': ry(-.17 + .22 * kick) @ rx(.08 * kick), 'armR': ry(-.20 + .12 * kick) @ rx(-.10 + .28 * kick), 'foreR': rx(.07 - .40 * kick + .05 * sway), 'slide': -.24 * back, 'fire': max(.02, 1.08 + .42 * ch), 'glow': 1.05 + .15 * wind * (1 if k < 0 else 0), 'padR': rz(-.16 * kick), 'padL': rz(.08 * kick)}
def hurt(t):
    g = guard(t); k = min(1, t / .06) * math.exp(-max(0, t - .06) * 6); s = math.exp(-t * 5) * sin(t * 17); return {**g, 'hip': (0, -.115 - .04 * k, .03 - .10 * k), 'rot': rx(.05 - .10 * k), 'chest': ry(.20 - .34 * k) @ rx(.05 - .16 * k) @ rz(.05 * s), 'head': ry(-.17 + .20 * k) @ rx(-.18 * k), 'foreR': rx(.07 + .24 * k), 'armL': rz(.12 + .16 * k) @ rx(-.42 + .2 * k), 'glow': 1.05 - .55 * k * (1 if int(t * 30) % 3 else .3), 'padL': rz(.14 * k), 'padR': rz(-.10 * k)}
def mixR(a, b, k): qa, qb = Matrix(a.tolist()).to_quaternion(), Matrix(b.tolist()).to_quaternion(); return np.array(qa.slerp(qb, k).to_matrix())
def key(L):
    """Poses at moments, with a run-up between them: [(second, pose, ease)]. ease 'in' = falling (faster and faster)."""
    L = [(t, {**STAND, **{b: np.eye(3) for b in ORDER[1:13]}, 'poleL': (.1, 0, 1), 'poleR': (-.1, 0, 1), **p}, *e) for t, p, *e in L]
    def at(t):
        i = max(0, min(len(L) - 2, sum(t >= k[0] for k in L) - 1)); a, b = L[i], L[i + 1]; k = min(1, max(0, (t - a[0]) / (b[0] - a[0]))); k = k * k if len(b) > 2 and b[2] == 'in' else 1 - (1 - k) ** 2 if len(b) > 2 and b[2] == 'out' else k * k * (3 - 2 * k)
        return {n: mixR(a[1][n], b[1][n], k) if isinstance(a[1][n], np.ndarray) else tuple(np.array(a[1][n], float) * (1 - k) + np.array(b[1][n], float) * k) if isinstance(a[1][n], tuple) else a[1][n] * (1 - k) + b[1][n] * k for n in a[1]}
    return at
G0 = {k: v for k, v in guard(0).items()}; limp = {'armL': rz(.30) @ rx(.25), 'armR': rz(-.22) @ rx(.20), 'foreL': rx(1.2), 'foreR': rx(1.15), 'handL': rx(.5)}
KNEEL = {'footL': (.46, .30, -.46, 1.25, .05), 'footR': (-.48, .30, -.52, 1.25, -.08), 'hip': (0, -.66, .10)}
FLAT = {'footL': (.42, .22, -1.02, 1.62, .10), 'footR': (-.50, .20, -1.00, 1.66, -.20), 'hip': (0, -1.02, .05), 'rot': rx(1.40), 'poleL': (.25, -1, .3), 'poleR': (-.35, -1, .3)}
fall = key([(0, G0), (.16, {**G0, 'hip': (0, -.10, -.12), 'rot': rx(-.16), 'chest': ry(-.12) @ rx(-.28), 'head': rx(-.25), 'armL': rz(.55) @ rx(-.1), 'foreL': rx(.2), 'foreR': rx(-.25), 'armR': rz(-.35) @ rx(-.15), 'glow': 1.3}, 'out'), (.42, {**G0, **limp, 'hip': (0, -.22, -.02), 'rot': rx(.06), 'chest': rx(.10), 'head': rx(.12), 'glow': .55}),
    (.80, {**KNEEL, **limp, 'rot': rx(.10), 'chest': rx(.22), 'head': rx(.30), 'glow': .9, 'fire': .6}, 'in'), (.92, {**KNEEL, **limp, 'hip': (0, -.60, .10), 'rot': rx(.04), 'chest': rx(.10), 'head': rx(.10), 'glow': .15, 'fire': .1}, 'out'), (1.30, {**KNEEL, **limp, 'rot': rx(.20), 'chest': rz(.05) @ rx(.34), 'head': rx(.42), 'glow': .5, 'fire': .02}),
    (1.78, {**FLAT, 'spine': rx(.04), 'chest': rx(.02), 'head': ry(.5) @ rx(-.25), 'armL': rz(.75) @ rx(-.35), 'foreL': ry(.3) @ rx(-.15), 'armR': rz(-.35) @ rx(-.75), 'foreR': rx(-.35), 'handL': rx(-.1), 'glow': .06, 'fire': .02}, 'in'), (1.90, {**FLAT, 'rot': rx(1.36), 'chest': rx(-.04), 'head': ry(.5) @ rx(-.32), 'armL': rz(.75) @ rx(-.42), 'foreL': ry(.3) @ rx(-.10), 'armR': rz(-.35) @ rx(-.80), 'foreR': rx(-.38), 'glow': .02, 'fire': .02}, 'out'),
    (2.06, {**FLAT, 'chest': rx(.03), 'head': ry(.55) @ rx(-.22), 'armL': rz(.80) @ rx(-.32), 'foreL': ry(.3) @ rx(-.15), 'armR': rz(-.35) @ rx(-.74), 'foreR': rx(-.34), 'glow': .001, 'fire': .001}, 'in'), (2.4, {**FLAT, 'chest': rx(.04), 'head': ry(.58) @ rx(-.20), 'armL': rz(.82) @ rx(-.30), 'foreL': ry(.3) @ rx(-.15), 'armR': rz(-.35) @ rx(-.73), 'foreR': rx(-.34), 'glow': .001, 'fire': .001})])
for a in (('Idle', 4, idle), ('Guard', 2, guard), ('Walk', 1.1, WALK), ('Run', .8, RUN), ('Shoot', 1.2, shot), ('Hurt', .6, hurt), ('DeathFall', 2.4, fall, .45)): clip(*a)
tip = solve(guard(0))[0]['barrel']; print('MUZZLE on guard (left, up, ahead):', np.round(tip[1] + tip[0] @ (np.array(GUN((-.77, 1.70, 1.14))) - J['barrel']), 3))

if opt('--clips'):  # contact sheet pictures of the moves
    d = opt('--clips'); pictures_ready = False
    for n, times in (('Walk', [i * .1375 for i in range(8)]), ('Run', [i * .1 for i in range(8)]), ('Shoot', [0, .2, .28, .333, .4, .5, .7, 1.0]), ('DeathFall', [.15, .4, .8, 1.0, 1.35, 1.6, 1.8, 2.4]), ('Idle', [0]), ('Hurt', [.1])):
        arm.animation_data.action = bpy.data.actions[n]; sl = bpy.data.actions[n].slots
        if hasattr(arm.animation_data, 'action_slot') and sl: arm.animation_data.action_slot = sl[0]
        for i, t in enumerate(times):
            sc.frame_set(round(t * FPS))
            if not pictures_ready: MG.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (*COL['glow'], 1); MG.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 4; pictures(d, None, 'x', ((62, 8),), 330, 1.25, 8.4); sc.cycles.samples = 12; pictures_ready = True
            sc.render.filepath = f'{d}/{n}_{i}.png'; bpy.ops.render.render(write_still=True)
    arm.animation_data.action = None
for o in list(bpy.data.objects):
    if o not in (arm, BODY, GLOW): bpy.data.objects.remove(o)
for tr in arm.animation_data.nla_tracks: tr.mute = False
only(BODY, GLOW, arm)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='WEBP', export_image_quality=88, export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_yup=True, export_tangents=False, export_def_bones=False)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB', sum(tris(o) for o in (BODY, GLOW)), 'triangles')
