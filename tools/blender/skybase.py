"""Builds the buildings of the Skyborn (Skyfall mode), which come down from the sky: lander, reactor, silo, dropbay, hoverbay, lab, sentry, pod. Our own design, CC0.

  Blender -b --factory-startup -P tools/blender/skybase.py -- NAME assets/sky/NAME.glb [--tex 1024] [--look DIR]

Metres, front = +z, standing on y = 0. The file has 'Body' and 'Glow'; a piece called Move_… / MoveGlow_… turns on its own axis (src/dropfx.js: Head, Spin, Fan, Scan, Bob).
Their colour (teal) is painted in: this people never fights itself.
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forge; from forge import *
WHAT, OUT = argv[0], argv[1]; TEX = int(opt('--tex', {'lander': 1024, 'dropbay': 1024, 'hoverbay': 1024, 'sentry': 512, 'pod': 512}.get(WHAT, 768)))
V = lambda *a: np.array(a, float); sin, cos, pi = math.sin, math.cos, math.pi; COL['team'] = (.010, .150, .190); ROUGH['team'] = (.42, .25); PIVOT = {}
def both(fn):
    for s in (1, -1): fn(s)
def corners(fn):
    for x in (1, -1):
        for z in (1, -1): fn(x, z)
def spin(P, c, prof, m, n=20, axis='y', turn=0):
    k = len(prof); v = []
    for i in range(n):
        a = 2 * pi * (i + turn) / n
        for r, h in prof: v.append(V(*c) + (V(r * sin(a), h, r * cos(a)) if axis == 'y' else V(r * sin(a), r * cos(a), h) if axis == 'z' else V(h, r * sin(a), r * cos(a))))
    return P.add(v, [(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(n) for j in range(k)], [m[j] if isinstance(m, (list, tuple)) else m for i in range(n) for j in range(k)])
def tower(P, x, z, L, m='white', ch=.3, caps=('dark', 'steel'), row=None, side=None):
    """An eight-cornered solid standing on the ground: L = [(height, half width, half depth[, x, z moved])]."""
    return P.loft([oct8((x + (q[0] if q else 0), y, z + (q[1] if q else 0)), w, d, 'y', ch) for y, w, d, *q in L], m, caps, side, row)
def slab(P, x0, x1, z0, z1, y0, y1, m='steel', cut=0):
    """A box from corner to corner; cut = how far its top edges lean in."""
    return P.loft([[V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1)], [V(x0 + cut, y1, z0 + cut), V(x1 - cut, y1, z0 + cut), V(x1 - cut, y1, z1 - cut), V(x0 + cut, y1, z1 - cut)]], m, ('dark', m))
def leg(P, x, z, top, r=.6, reach=0, hip=None):
    """A landing leg: foot, ankle, strut and piston up to the hull at height top."""
    hx, hz = hip or (x * .78, z * .78); tower(P, x, z, [(0, r, r), (.10, r, r), (.24, r * .72, r * .72)], 'steel', row=lambda i: 'amber' if i == 0 else None); P.rod((x, .2, z), (x, .55, z), r * .38, r * .30, 10, 'dark')
    a, b = V(x, .42, z), V(hx, top, hz); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, V(0, 1, 0)); u /= np.linalg.norm(u); w = np.cross(d, u); q = lambda p, h, k: [p + u * h + w * k, p - u * h + w * k, p - u * h - w * k, p + u * h - w * k]
    P.loft([q(a, r * .30, r * .24), q(a + (b - a) * .35, r * .42, r * .36), q(b, r * .46, r * .42)], 'white', ('dark', 'dark')); o = V(-np.sign(x) * 0, 0, 0); P.rod(a + V(0, .02, 0) - w * r * .1, b + V(0, -.1, 0) + w * r * .75, r * .12, r * .12, 8, 'plate')
def lamp(G, c, size, rot=None): G.box(c, size, 'glow', rot)

def back(P, G, z, w, y0, y1):
    """What a hall shows from behind: two armoured panels, a cooler between them, a line of light."""
    m = (y0 + y1) / 2; both(lambda s: P.prism([(w * .45 * s, y0, z), (w * 1.05 * s, y0, z), (w * 1.05 * s, y1 - .3, z), (w * .8 * s, y1, z), (w * .45 * s, y1, z)], (0, 0, -.08), 'white', 'steel')); P.box((0, m, z - .03), (w * .72, y1 - y0, .06), 'steel')
    [P.box((0, y0 + .22 + k * .19, z - .08), (w * .60, .06, .10), 'plate', rx(.5)) for k in range(int((y1 - y0 - .3) / .19))]; lamp(G, (0, y1 - .10, z - .07), (w * .6, .07, .03))
def lander():
    P = Part('Hull', 0); G = Part('GlowHull', 0); corners(lambda x, z: leg(P, 3.15 * x, 3.05 * z, 2.2, .62, 0, (2.25 * x, 2.15 * z)))
    tower(P, 0, 0, [(1.35, 1.9, 1.8), (1.85, 2.75, 2.6), (2.35, 2.95, 2.8), (3.35, 2.95, 2.8), (4.0, 2.35, 2.25)], 'white', .30, row=lambda i: 'steel' if i == 0 else 'dark' if i == 1 else 'team' if i == 3 else None)
    for k in (2.42, 3.28): tower(P, 0, 0, [(k - .05, 2.99, 2.84), (k + .05, 2.99, 2.84)], 'steel', .30)
    tower(P, 0, -.35, [(3.95, 1.95, 1.65), (4.55, 1.9, 1.6), (5.15, 1.5, 1.2), (5.35, 1.2, .95)], 'white', .30, row=lambda i: 'team' if i == 1 else 'steel' if i == 2 else None)
    P.loft([half([(0, 3.9, z), (w, 3.9, z), (w * 1.02, y - .35, z), (w * .72, y, z), (0, y, z)]) for z, w, y in ((.7, 1.05, 5.1), (1.35, 1.0, 4.95), (2.05, .75, 4.45), (2.35, .55, 4.1))], 'white', ('dark', 'team')); # the bridge
    P.prism([(-.72, 4.52, 2.02), (.72, 4.52, 2.02), (.92, 4.98, 1.38), (-.92, 4.98, 1.38)], (0, .05, .06), 'bore', 'steel')
    for k in (-.55, -.18, .18, .55): lamp(G, (k, 4.80, 1.80), (.30, .05, .42), rx(.62))
    def side(s):
        # engines
        for z in (.95, -1.35):
            x = 3.22 * s; tower(P, x, z, [(1.30, .36, .36), (1.50, .58, .58), (1.80, .52, .52), (2.0, .66, .66), (3.55, .66, .66), (3.95, .44, .44)], 'white', .36, ('bore', 'dark'), lambda i: 'dark' if i < 2 else 'steel' if i == 2 else 'team' if i == 4 else None); tower(G, x, z, [(1.285, .28, .28), (1.292, .28, .28)], 'glow', .36, ('glow', 'glow'))
            tower(P, x, z, [(2.55, .70, .70), (2.75, .70, .70)], 'plate', .36); P.box((2.85 * s, 2.75, z), (.6, .75, .60), 'dark')
        slab(P, 3.0 * s - .12, 3.0 * s + .12, -.55, .15, 2.45, 3.2, 'steel'); [P.box((3.14 * s, 2.58 + k * .16, -.2), (.06, .07, .60), 'plate') for k in range(4)]
        P.prism([(1.75 * s, 4.1, -1.7), (1.75 * s, 4.1, -.4), (2.35 * s, 5.5, -1.45), (2.35 * s, 5.5, -1.95)], (.10 * s, .04, 0), 'team', 'steel') # fins
        lamp(G, (1.02 * s, 1.95, 2.74), (.10, .72, .06)); P.box((1.22 * s, 1.95, 2.72), (.28, 1.0, .22), 'steel'); lamp(G, (2.0 * s, 2.85, 2.82), (.70, .10, .05)); P.box((2.0 * s, 2.85, 2.79), (.86, .24, .06), 'dark')
        P.prism([(.80 * s, 1.50, 2.55), (.92 * s, 1.50, 2.55), (.92 * s, .05, 3.95), (.80 * s, .05, 3.95)], (0, .16, .05), 'amber', 'steel')
    both(side)
    P.prism([(-.80, 1.52, 2.45), (.80, 1.52, 2.45), (.80, .02, 3.93), (-.80, .02, 3.93)], (0, .06, .06), 'steel', 'dark'); [P.box((0, 1.40 - k * .185, 2.72 + k * .183), (1.5, .05, .07), 'plate', rx(.79)) for k in range(7)]
    P.box((0, 2.02, 2.70), (2.0, 1.08, .20), 'steel'); P.box((0, 1.98, 2.76), (1.55, .92, .14), 'bore'); lamp(G, (0, 2.36, 2.84), (1.40, .07, .03)); lamp(G, (0, 1.60, 2.84), (1.40, .04, .03)); P.box((0, 2.62, 2.78), (2.2, .16, .22), 'team')
    P.box((0, 2.9, -2.80), (1.8, .9, .16), 'dark'); [P.box((0, 2.6 + k * .15, -2.89), (1.7, .06, .10), 'plate', rx(-.5)) for k in range(5)]; [lamp(G, (1.93 * s, 4.25, -.35), (.04, .12, 1.3)) for s in (1, -1)]
    P.rod((-1.1, 5.2, -.9), (-1.15, 6.9, -.95), .05, .025, 6, 'dark'); lamp(G, (-1.15, 6.92, -.95), (.10, .10, .10)); P.box((.75, 5.42, -.75), (.8, .25, .6), 'steel'); tower(P, .0, -.35, [(5.3, .55, .55), (5.55, .42, .42)], 'dark', .4)
    D = Part('Move_Scan', 0); PIVOT['Move_Scan'] = (0, 5.55, -.35); c = (0, 5.55, -.35); D.rod((0, 5.5, -.35), (0, 5.95, -.35), .13, .10, 8, 'steel'); M = rx(-.85); q = V(0, 6.22, -.35)
    pts = lambda r, h: [q + M @ V(r * cos(a), h, r * sin(a)) for a in [i * pi / 6 for i in range(12)]]; D.loft([pts(.18, -.22), pts(.62, .0), pts(.95, .28), pts(.90, .30), pts(.55, .05), pts(.10, -.10)], 'white', ('dark', 'dark'), None, lambda i: 'team' if i == 1 else 'steel' if i > 2 else None); D.rod(q + M @ V(0, -.1, 0), q + M @ V(0, .55, 0), .035, .02, 6, 'dark')
    return 3.0, (3.0, 21)

def reactor():
    P = Part('Hull', 0); G = Part('GlowHull', 0); tower(P, 0, 0, [(0, 1.62, 1.62), (.16, 1.62, 1.62), (.42, 1.36, 1.36), (.85, 1.22, 1.22), (1.02, .92, .92)], 'white', .32, row=lambda i: 'steel' if i == 0 else 'team' if i == 1 else None)
    for i in range(4): # four clamps hold the core
        a = pi / 4 + i * pi / 2; R = ry(a); T = lambda r, y, w: R @ V(w, y, r)
        P.loft([[T(r0, y, -w), T(r0, y, w), T(r1, y, w), T(r1, y, -w)] for y, r0, r1, w in ((.0, 1.30, 1.86, .30), (.35, 1.24, 1.84, .28), (1.5, 1.12, 1.50, .22), (2.7, 1.10, 1.42, .20), (3.35, .80, 1.12, .20), (3.55, .62, .86, .16))], 'white', ('dark', 'steel'), lambda j: 'dark' if j == 0 else None, lambda i: 'team' if i == 2 else 'steel' if i == 0 else None)
        P.prism([T(1.50, 1.62, -.10), T(1.50, 1.62, .10), T(1.44, 2.55, .10), T(1.44, 2.55, -.10)], R @ V(0, 0, .035), 'bore', 'steel'); G.prism([T(1.525, 1.70, -.045), T(1.525, 1.70, .045), T(1.47, 2.47, .045), T(1.47, 2.47, -.045)], R @ V(0, 0, .02), 'glow')
        P.rod(T(1.45, .55, .34), T(1.0, 1.0, .34), .07, .07, 6, 'rubber')
    tower(P, 0, 0, [(3.15, .62, .62), (3.35, .80, .80), (3.62, .80, .80), (3.95, .42, .42), (4.15, .30, .30)], 'white', .34, row=lambda i: 'steel' if i < 2 else 'team' if i == 2 else None); tower(P, 0, 0, [(1.0, .72, .72), (1.25, .58, .58)], 'dark', .4); P.rod((0, 4.1, 0), (0, 4.75, 0), .04, .02, 6, 'dark')
    tower(G, 0, 0, [(1.2, .36, .36), (1.5, .44, .44), (2.9, .44, .44), (3.2, .36, .36)], 'glow', .4, ('glow', 'glow')); lamp(G, (0, 4.77, 0), (.09, .09, .09))
    for y in (1.85, 2.55): spin(P, (0, y, 0), [(.45, -.05), (.52, -.05), (.52, .05), (.45, .05)], 'plate', 8, turn=.5)
    D = Part('Move_Spin', 0); PIVOT['Move_Spin'] = (0, 2.2, 0); spin(D, (0, 2.2, 0), [(.80, -.09), (.92, -.12), (.98, 0), (.92, .12), (.80, .09)], ['steel', 'team', 'team', 'steel', 'dark'], 16); [D.box(ry(i * pi * 2 / 3) @ V(0, 0, .90) + V(0, 2.2, 0), (.22, .34, .20), 'white', ry(i * pi * 2 / 3)) for i in range(3)]
    return 2.0, (2.1, 13)

def silo():
    P = Part('Hull', 0); G = Part('GlowHull', 0); slab(P, -1.75, 1.75, -1.75, 1.75, 0, .22, 'steel', .12); [tower(P, 1.55 * x, 1.55 * z, [(0, .32, .32), (.32, .30, .30), (.42, .20, .20)], 'white', .3) for x in (1, -1) for z in (1, -1)]
    tower(P, -.55, -.45, [(.2, .98, .98), (.5, 1.08, 1.08), (2.35, 1.08, 1.08), (2.9, .72, .72), (3.05, .40, .40)], 'white', .40, row=lambda i: 'dark' if i == 0 else 'team' if i == 2 else 'steel' if i == 3 else None)
    for y in (.95, 1.95): tower(P, -.55, -.45, [(y - .07, 1.13, 1.13), (y + .07, 1.13, 1.13)], 'plate', .40)
    P.box((-.55, 1.45, .645), (.42, .80, .06), 'dark'); [lamp(G, (-.55, 1.16 + k * .20, .685), (.26, .11, .02)) for k in range(4)]; P.rod((-.55, 3.0, -.45), (-.55, 3.45, -.45), .16, .12, 8, 'dark'); P.box((-1.15, 2.6, .30), (.20, .5, .20), 'plate')
    # the hopper where the robots tip their load
    P.loft([[V(x0, y, z0), V(x1, y, z0), V(x1, y, z1), V(x0, y, z1)] for y, x0, x1, z0, z1 in ((.25, .62, 1.25, .45, 1.25), (.75, .45, 1.55, .25, 1.55), (1.0, .42, 1.60, .20, 1.60), (1.0, .55, 1.48, .33, 1.47), (.80, .62, 1.38, .42, 1.38))], 'team', ('dark', 'bore'), None, lambda i: 'steel' if i > 0 else None); P.box((1.01, 1.02, 1.62), (1.2, .12, .10), 'amber')
    for x, z, h, r, t in ((.80, .65, .55, .15, .25), (1.18, .80, .70, .17, -.2), (.95, 1.12, .50, .14, .1), (1.25, 1.20, .42, .12, -.35)): M = rz(t); c = V(x, .72, z); G.loft([[c + M @ V(r * k * cos(a), y, r * k * sin(a)) for a in [i * pi / 2.5 + x * 9 for i in range(5)]] for y, k in ((0, .8), (h * .62, 1), (h, .15))], 'glow')
    # the drill beside it
    for x in (.62, 1.48): P.loft([[V(x - .07, y, z - .09), V(x + .07, y, z - .09), V(x + .07, y, z + .09), V(x - .07, y, z + .09)] for y, z in ((.2, -.55), (3.3, -.95))], 'steel'); P.loft([[V(x - .07, y, z - .09), V(x + .07, y, z - .09), V(x + .07, y, z + .09), V(x - .07, y, z + .09)] for y, z in ((.2, -1.55), (3.3, -1.12))], 'steel')
    P.box((1.05, 3.35, -1.03), (1.15, .30, .50), 'white'); P.box((1.05, 3.54, -1.03), (.80, .10, .36), 'team'); P.box((1.05, 1.7, -1.05), (.95, .12, .16), 'amber'); P.rod((.35, 2.3, -.75), (1.05, 3.2, -.95), .09, .09, 8, 'rubber'); tower(P, 1.05, -1.03, [(.2, .42, .42), (.42, .32, .32)], 'dark', .4)
    D = Part('Move_Spin', 0); PIVOT['Move_Spin'] = (1.05, 1.8, -1.03); D.rod((1.05, .35, -1.03), (1.05, 3.25, -1.03), .10, .10, 8, 'plate')
    for k in range(9): a = k * .9; D.box(V(1.05, .55 + k * .19, -1.03) + V(cos(a), 0, sin(a)) * .10, (.38, .05, .17), 'steel', ry(-a))
    tower(D, 1.05, -1.03, [(2.35, .24, .24), (2.75, .24, .24)], 'team', .4); return 2.0, (1.8, 11.5)

def dropbay():
    P = Part('Hull', 0); G = Part('GlowHull', 0); corners(lambda x, z: leg(P, 2.45 * x, 2.25 * z - .15, 1.4, .46, 0, (2.0 * x, 1.85 * z - .15)))
    prof = lambda z, k=1: half([(0, .75, z), (2.05 * k, .75, z), (2.45 * k, 1.25, z), (2.45 * k, 2.55, z), (1.75 * k, 3.35, z), (0, 3.35, z)]); P.loft([prof(-2.55, .86), prof(-2.2), prof(-1.0), prof(.3), prof(1.45)], 'white', ('steel', 'dark'), lambda j: 'team' if j in (3, 7) else 'steel' if j in (0, 1, 9, 10) else None)
    for z in (-2.05, -.35, 1.35): P.loft([prof(z - .13, 1.03), prof(z + .13, 1.03)], 'steel') # ribs
    # the door they walk out of
    P.loft([half([(0, y0, z), (w, y0, z), (w, y1 - .4, z), (w - .4, y1, z), (0, y1, z)]) for z, w, y0, y1 in ((1.4, 1.75, .80, 2.95), (2.05, 1.62, .78, 2.80))], 'steel', ('dark', 'white')); P.loft([half([(0, y0, z), (w, y0, z), (w, y1 - .3, z), (w - .3, y1, z), (0, y1, z)]) for z, w, y0, y1 in ((2.03, 1.20, .85, 2.42), (2.075, 1.20, .85, 2.42))], 'bore')
    both(lambda s: (lamp(G, (1.06 * s, 1.50, 2.09), (.07, 1.15, .03)), P.box((1.42 * s, 1.62, 2.08), (.22, 1.4, .12), 'team'), P.prism([(1.30 * s, .82, 2.0), (1.42 * s, .82, 2.0), (1.42 * s, .04, 2.95), (1.30 * s, .04, 2.95)], (0, .14, .05), 'amber', 'steel'))); lamp(G, (0, 2.33, 2.09), (1.7, .07, .03)); lamp(G, (0, 1.0, 2.09), (1.7, .04, .03))
    P.prism([(-1.30, .84, 1.95), (1.30, .84, 1.95), (1.30, .02, 2.93), (-1.30, .02, 2.93)], (0, .06, .05), 'steel', 'dark'); [P.box((0, .76 - k * .16, 2.15 + k * .19), (2.45, .05, .07), 'plate', rx(.70)) for k in range(5)]
    for x in (-.95, .95): # the tubes on the roof: each drops a capsule
        tower(P, x, -.75, [(3.3, .62, .62), (3.5, .70, .70), (4.15, .70, .70), (4.4, .50, .50)], 'white', .40, row=lambda i: 'dark' if i == 0 else 'team' if i == 2 else None); tower(P, x, -.75, [(3.78, .74, .74), (3.90, .74, .74)], 'plate', .40); P.box((x, 3.72, .0), (.34, .30, .08), 'dark'); lamp(G, (x, 3.72, .05), (.22, .18, .02)); tower(P, x, -.75, [(4.38, .30, .30), (4.52, .22, .22)], 'dark', .4)
    P.box((0, 3.45, .85), (1.5, .22, .7), 'steel'); [P.box((0, 3.58, .62 + k * .15), (1.35, .05, .07), 'plate', rx(-.5)) for k in range(4)]; both(lambda s: (P.box((2.52 * s, 1.95, -1.2), (.12, .75, .9), 'dark'), [P.box((2.60 * s, 1.70 + k * .17, -1.2), (.06, .06, .82), 'plate') for k in range(4)], lamp(G, (2.50 * s, 2.0, .5), (.04, .10, .95))))
    back(P, G, -2.55, 1.2, 1.15, 2.9); P.rod((1.9, 2.9, -2.1), (1.95, 5.2, -2.15), .045, .02, 6, 'dark'); lamp(G, (1.95, 5.22, -2.15), (.09, .09, .09)); return 2.6, (2.0, 17)

def hoverbay():
    P = Part('Hull', 0); G = Part('GlowHull', 0); corners(lambda x, z: tower(P, 2.45 * x, 2.45 * z, [(0, .46, .46), (.14, .46, .46), (.34, .34, .34)], 'steel', .3, row=lambda i: 'amber' if i == 0 else None))
    tower(P, 0, .55, [(.10, 2.35, 2.15), (.38, 2.6, 2.38), (.56, 2.5, 2.28)], 'steel', .22, ('dark', 'plate')) # the pad
    for r in (1.35,): spin(P, (0, .56, .85), [(r - .10, -.02), (r + .10, -.02), (r + .08, .05), (r - .08, .05)], 'white', 24); spin(G, (0, .56, .85), [(1.12, 0), (1.18, 0), (1.18, .035), (1.12, .035)], 'glow', 24)
    tower(P, 0, .85, [(.55, .50, .50), (.62, .42, .42)], 'team', .4); prof = lambda z, k=1: half([(0, .35, z), (2.35 * k, .35, z), (2.55 * k, .9, z), (2.55 * k, 2.35, z), (1.85 * k, 3.15, z), (0, 3.15, z)])
    P.loft([prof(-2.8, .88), prof(-2.5), prof(-1.75), prof(-1.05)], 'white', ('steel', 'dark'), lambda j: 'team' if j in (3, 7) else None); [P.loft([prof(z - .11, 1.03), prof(z + .11, 1.03)], 'steel') for z in (-2.35, -1.12)] # the workshop behind it
    P.loft([half([(0, .5, z), (1.75, .5, z), (1.75, 2.2, z), (1.4, 2.6, z), (0, 2.6, z)]) for z in (-1.06, -.98)], 'bore', ('dark', 'bore')); [P.box((0, .75 + k * .30, -.955), (3.4 if k < 5 else 3.0, .05, .05), 'dark') for k in range(6)]; both(lambda s: (lamp(G, (1.86 * s, 1.55, -.985), (.08, 1.7, .04)), P.box((2.08 * s, 1.5, -.98), (.24, 2.0, .16), 'steel')))
    def arm(s): # two arms that put the machines together
        x = 2.25 * s; tower(P, x, .75, [(.5, .34, .52), (.9, .30, .46), (2.55, .24, .34), (2.9, .30, .40), (3.1, .22, .30)], 'white', .3, row=lambda i: 'team' if i == 1 else 'steel' if i in (0, 3) else None); P.loft([[V(q * s, y + h, z) for z, h in ((.52, -.13), (.98, -.13), (.98, .13), (.52, .13))] for q, y in ((2.2, 2.85), (1.55, 3.18), (.85, 3.02))], 'team', ('steel', 'steel')); P.rod((.92 * s, 3.0, .75), (.92 * s, 2.35, .75), .09, .07, 8, 'dark'); P.box((.92 * s, 2.30, .75), (.24, .14, .24), 'steel'); lamp(G, (.92 * s, 2.215, .75), (.13, .04, .13)); lamp(G, (2.0 * s, 1.75, .75), (.03, .85, .10)); P.rod((2.3 * s, 2.7, .35), (1.4 * s, 3.05, .5), .05, .05, 6, 'rubber')
    both(arm)
    for k in range(5): both(lambda s: lamp(G, ((1.85 - k * .0) * s, .575, -.45 + k * .62), (.10, .04, .24)))
    back(P, G, -2.8, 1.45, .75, 2.75); P.box((0, 3.28, -1.9), (2.4, .28, .95), 'steel'); [P.box((0, 3.44, -2.22 + k * .16), (2.2, .05, .07), 'plate', rx(-.5)) for k in range(5)]; tower(P, 1.95, -2.2, [(2.6, .22, .22), (3.95, .20, .20), (4.05, .26, .26), (4.2, .26, .26)], 'steel', .4, ('dark', 'bore')); P.rod((-1.95, 2.8, -2.3), (-2.0, 4.7, -2.35), .045, .02, 6, 'dark'); lamp(G, (-2.0, 4.72, -2.35), (.09, .09, .09))
    return 2.6, (1.8, 17)

def lab():
    P = Part('Hull', 0); G = Part('GlowHull', 0); tower(P, 0, 0, [(0, 2.1, 2.1), (.18, 2.1, 2.1), (.55, 1.88, 1.88), (1.25, 1.80, 1.80), (1.5, 1.52, 1.52)], 'white', .32, row=lambda i: 'steel' if i == 0 else 'team' if i == 1 else 'steel' if i == 3 else None)
    n = 12; R = lambda y, r: [V(r * sin((k + .5) * 2 * pi / n), y, r * cos((k + .5) * 2 * pi / n)) for k in range(n)]; T = [1.32 * cos(a) for a in (0, .38, .76, 1.12)]; Y = [1.5 + 1.25 * sin(a) for a in (0, .38, .76, 1.12)]
    P.loft([R(1.45, 1.42), R(1.60, 1.42), R(1.62, 1.33)], 'steel'); G.loft([R(y, r * .965) for y, r in zip(Y, T)], 'glow', ('glow', 'glow')) # a dome of light in a cage
    for k in range(n // 2): 
        a = (2 * k + .5) * 2 * pi / n
        for i in range(3): p, q = V(T[i] * sin(a), Y[i], T[i] * cos(a)), V(T[i + 1] * sin(a), Y[i + 1], T[i + 1] * cos(a)); P.rod(p, q, .075, .070, 5, 'white', ('white', 'white'))
    for i in (1, 2): spin(P, (0, Y[i], 0), [(T[i] - .06, -.05), (T[i] + .045, -.05), (T[i] + .035, .05), (T[i] - .07, .05)], 'steel', n, turn=.5)
    tower(P, 0, 0, [(Y[3] - .06, .66, .66), (Y[3] + .10, .62, .62), (Y[3] + .24, .40, .40)], 'white', .38, row=lambda i: 'team' if i == 1 else 'steel')
    def side(s):
        slab(P, 1.55 * s - .50, 1.55 * s + .50, -1.0, .55, .1, 1.62, 'white', .14); P.box((1.55 * s, 1.70, -.22), (.60, .16, 1.0), 'team'); P.box((2.0 * s, .95, -.22), (.10, .62, .95), 'dark'); [lamp(G, (2.055 * s, .78 + k * .17, -.22), (.02, .08, .75)) for k in range(3)]; P.rod((1.2 * s, 1.62, .2), (.95 * s, 1.75, .75), .07, .07, 6, 'rubber')
    both(side); P.box((0, .72, 1.86), (1.1, 1.25, .26), 'steel'); P.box((0, .68, 1.96), (.74, 1.02, .10), 'bore'); lamp(G, (0, 1.13, 2.02), (.62, .06, .02)); [lamp(G, (.33 * s, .66, 2.02), (.05, .80, .02)) for s in (1, -1)]; P.prism([(-.5, .20, 1.98), (.5, .20, 1.98), (.6, .02, 2.42), (-.6, .02, 2.42)], (0, .04, .03), 'plate', 'amber')
    tower(P, 0, -1.72, [(.1, .52, .46), (1.9, .44, .38), (2.1, .34, .30)], 'steel', .3, row=lambda i: 'dark' if i else None); D = Part('Move_Scan', 0); PIVOT['Move_Scan'] = (0, 2.1, -1.72); D.rod((0, 2.05, -1.72), (0, 3.15, -1.72), .10, .08, 8, 'steel'); M = rx(-.95); q = V(0, 3.45, -1.72)
    pts = lambda r, h: [q + M @ V(r * cos(a), h, r * sin(a)) for a in [i * pi / 6 for i in range(12)]]; D.loft([pts(.13, -.18), pts(.48, .0), pts(.74, .22), pts(.70, .24), pts(.42, .04), pts(.08, -.08)], 'white', ('dark', 'dark'), None, lambda i: 'team' if i == 1 else 'steel' if i > 2 else None); D.rod(q + M @ V(0, -.1, 0), q + M @ V(0, .45, 0), .03, .018, 6, 'dark')
    return 2.0, (1.6, 13.5)

def sentry():
    P = Part('Hull', 0); G = Part('GlowHull', 0)
    for i in range(3): a = i * 2 * pi / 3 + pi / 3; R = ry(a); T = lambda r, y, w: R @ V(w, y, r); P.loft([[T(r0, y, -w), T(r0, y, w), T(r1, y, w), T(r1, y, -w)] for y, r0, r1, w in ((0, .52, .98, .20), (.12, .50, .96, .19), (.52, .26, .50, .14), (.80, .10, .30, .11))], 'white', ('dark', 'steel'), None, lambda i: 'amber' if i == 0 else 'team' if i == 1 else None)
    tower(P, 0, 0, [(.35, .30, .30), (.55, .38, .38), (.95, .36, .36), (1.12, .26, .26), (1.30, .26, .26)], 'steel', .38, row=lambda i: 'dark' if i > 1 else None); spin(P, (0, 1.08, 0), [(.26, -.06), (.44, -.06), (.42, .06), (.26, .06)], 'plate', 14); [lamp(G, ry(i * 2 * pi / 3) @ V(0, .74, .385), (.16, .10, .02), ry(i * 2 * pi / 3)) for i in range(3)]
    D = Part('Move_Head', 0); PIVOT['Move_Head'] = PIVOT['MoveGlow_Head'] = (0, 1.3, 0); D.loft([half([(0, 1.24, z), (w, 1.28, z), (w * 1.08, 1.55, z), (w * .75, y, z), (0, y, z)]) for z, w, y in ((-.62, .26, 1.78), (-.46, .36, 1.94), (.20, .38, 1.96), (.48, .24, 1.74))], 'white', ('steel', 'dark'), lambda j: 'team' if j in (2, 5) else None); D.box((0, 1.985, -.14), (.34, .07, .48), 'team')
    for s in (1, -1):
        x = .50 * s; D.box((.42 * s, 1.52, .02), (.18, .20, .30), 'dark'); D.loft([oct8((x, 1.52, z), w, w, 'z', .34) for z, w in ((-.32, .09), (-.26, .135), (.34, .135), (.40, .10))], 'steel', ('dark', 'dark')); D.rod((x, 1.52, .38), (x, 1.52, 1.10), .055, .048, 8, 'dark'); D.loft([oct8((x, 1.52, z), w, w, 'z', .36) for z, w in ((.98, .065), (1.01, .085), (1.18, .085), (1.20, .07), (1.20, .04), (1.12, .036))], 'plate', ('dark', 'bore'))
    D.rod((-.18, 1.95, -.35), (-.20, 2.55, -.42), .018, .010, 5, 'dark'); g = Part('MoveGlow_Head', 0); g.prism([(-.17, 1.60, .455), (.17, 1.60, .455), (.15, 1.70, .465), (-.15, 1.70, .465)], (0, -.004, .03), 'glow'); [g.box((.50 * s, 1.52 + .137, .04), (.09, .012, .42), 'glow') for s in (1, -1)]
    return 1.35, (1.15, 7.6)

def pod():
    """The drop pod of the campaign: room for four, a hatch that has fallen open, three fins that caught the ground."""
    P = Part('Hull', 0); G = Part('GlowHull', 0)
    for i in range(3): # fins, two in front beside the hatch and one behind
        a = pi / 3 + i * 2 * pi / 3; R = ry(a); T = lambda r, y, w: R @ V(w, y, r)
        P.loft([[T(r0, y, -w), T(r0, y, w), T(r1, y, w), T(r1, y, -w)] for y, r0, r1, w in ((0, .66, 1.12, .17), (.10, .64, 1.10, .16), (.55, .50, 1.00, .10), (1.30, .55, .86, .08), (1.75, .60, .70, .06))], 'white', ('dark', 'steel'), None, lambda i: 'amber' if i == 0 else 'team' if i == 2 else None)
        P.rod(T(.90, .50, .12), T(.58, 1.15, .12), .045, .045, 6, 'plate'); G.box(T(.93, 1.02, 0), (.05, .30, .05), 'glow', R)
    tower(P, 0, 0, [(.10, .26, .26), (.34, .42, .42), (.40, .34, .34)], 'dark', .4, ('bore', 'dark'))
    tower(P, 0, 0, [(.34, .44, .44), (.56, .64, .64), (1.85, .72, .72), (2.35, .56, .56), (2.72, .30, .30), (2.84, .16, .16)], 'white', .40, row=lambda i: 'steel' if i == 0 else 'team' if i == 2 else 'steel' if i == 4 else None)
    for y, r in ((.66, .69), (1.80, .755)): tower(P, 0, 0, [(y - .05, r, r), (y + .05, r, r)], 'steel', .40)
    # the hatch
    P.box((0, 1.24, .665), (.82, 1.20, .16), 'steel'); P.box((0, 1.20, .72), (.60, 1.02, .10), 'bore'); lamp(G, (0, 1.66, .775), (.52, .05, .02)); both(lambda s: lamp(G, (.265 * s, 1.18, .775), (.035, .86, .02)))
    P.prism([(-.31, .68, .74), (.31, .68, .74), (.34, .03, 1.52), (-.34, .03, 1.52)], (0, .05, .04), 'white', 'steel'); [P.box((0, .62 - k * .115, .84 + k * .138), (.54, .03, .05), 'plate', rx(.70)) for k in range(5)]; both(lambda s: P.rod((.36 * s, 1.35, .74), (.33 * s, .30, 1.24), .02, .02, 5, 'dark'))
    def side(s):
        P.box((.71 * s, 1.35, 0), (.08, .46, .52), 'dark'); [lamp(G, (.757 * s, 1.24 + k * .20, 0), (.02, .07, .38)) for k in range(2)]; P.box((.55 * s, 2.06, .36), (.14, .18, .14), 'plate')
    both(side); P.box((0, 1.35, -.72), (.56, .70, .08), 'steel'); [P.box((0, 1.12 + k * .15, -.765), (.48, .05, .06), 'plate', rx(.5)) for k in range(4)]
    P.rod((.10, 2.8, -.05), (.12, 3.25, -.07), .018, .010, 5, 'dark'); lamp(G, (.12, 3.27, -.07), (.06, .06, .06)); return 1.45, (1.35, 9)

k, (h, dist) = globals()[WHAT](); scale_to(k, .5 if k < 1.5 else .35, .40 * k); body, glow = cast()
if opt('--look'): look(opt('--look'), body, name=WHAT, views=((35, 24), (-145, 28), (15, 50)), size=560, h=h, dist=dist * 1.25); sys.exit()
paint(body, glow, WHAT, TEX, .6)
B = join([OB[p.name] for p in body if not p.name.startswith('Move')], 'Body'); L = [B] + ([join([OB[p.name] for p in glow if not p.name.startswith('Move')], 'Glow')] if any(not p.name.startswith('Move') for p in glow) else [])
def anchor(o, deep=.8, slim=.8):
    """Whatever stands on the ground reaches a little into it, so that nothing hangs in the air on a slope (skyborn.js sets a building down on the higher side)."""
    m = bmesh.new(); m.from_mesh(o.data); uv = m.loops.layers.uv.active
    for f in [f for f in m.faces if all(v.co.z < .025 for v in f.verts)]:
        c = f.calc_center_median(); at = sum((l[uv].uv for l in f.loops), Vector((0, 0))) / len(f.loops); old = set(m.faces) # (its sides get the dark steel of the sole)
        new = [v for v in bmesh.ops.extrude_face_region(m, geom=[f])['geom'] if isinstance(v, bmesh.types.BMVert)]
        for v in new: v.co = Vector((c.x + (v.co.x - c.x) * slim, c.y + (v.co.y - c.y) * slim, -deep))
        for q in m.faces:
            if q not in old and any(v.co.z > -deep + .01 for v in q.verts):
                for l in q.loops: l[uv].uv = at
        if f.is_valid: m.faces.remove(f)
    bmesh.ops.recalc_face_normals(m, faces=m.faces)
    m.to_mesh(o.data); m.free()
anchor(B)
for p in Part.all: # what turns has its middle on its axis
    if p.name.startswith('Move'): o = OB[p.name]; c = Vector(B3(PIVOT[p.name])); o.data.transform(Matrix.Translation(-c)); o.location = c; L.append(o)
for o in list(bpy.data.objects):
    if o not in L: bpy.data.objects.remove(o)
only(*L); os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_image_format='WEBP', export_image_quality=86, export_yup=True, export_tangents=False)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB', sum(tris(o) for o in L), 'triangles')
