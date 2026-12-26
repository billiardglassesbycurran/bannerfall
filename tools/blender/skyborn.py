"""Builds the people and machines of the Skyborn (Skyfall mode): Trooper, Scorcher, Captain, Mining Robot, Skimmer, Hover Tank, Gunship. Our own design, CC0.

  Blender -b --factory-startup -P tools/blender/skyborn.py -- NAME OUT.glb [--tex 1024] [--look DIR] [--clips DIR]      then: lod.py OUT.glb OUT_lo.glb --faces 900

--look: only pictures of the shape; --clips: pictures of the moves as well. The method (forge.py) is that of the Ironclad: every piece hangs on one bone.
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forge; from forge import *
WHAT, OUT, TEX = argv[0], argv[1], int(opt('--tex', 768 if argv[0] in ('miner', 'skimmer', 'gunship') else 1024))
V = lambda *a: np.array(a, float); E3 = np.eye(3); sin, cos, pi = math.sin, math.cos, math.pi; FPS = 30
def frame(d, p): d, p = np.array(d, float), np.array(p, float); y = d / np.linalg.norm(d); z = p - y * p.dot(y); z /= np.linalg.norm(z); return np.stack([np.cross(y, z), y, z], 1)

# ---------- more building blocks ----------
def limb(P, a, b, L, m='steel', caps=('dark', 'dark'), fwd=(0, 0, 1), ch=.32, row=None):
    """A solid from a to b: L = [(how far, half width, half depth[, shift forward])]."""
    a, b = V(*a), V(*b); F = frame(b - a, fwd); r = []
    for k, w, d, *s in L: r.append([a + (b - a) * k + F @ (q + V(0, 0, s[0] if s else 0)) for q in oct8((0, 0, 0), w, d, 'y', ch)])
    return P.loft(r, m, caps, None, row)
def spin(P, c, prof, m, n=20, axis='y'):
    """A ring: a closed outline [(radius, height)] turned round c; m = one material, or one for each side of the outline."""
    k = len(prof); v = []
    for i in range(n):
        a = 2 * pi * i / n
        for r, h in prof: v.append(V(*c) + (V(r * sin(a), h, r * cos(a)) if axis == 'y' else V(r * sin(a), r * cos(a), h) if axis == 'z' else V(h, r * sin(a), r * cos(a))))
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) % n * k + (j + 1) % k, (i + 1) % n * k + j) for i in range(n) for j in range(k)]; return P.add(v, f, [m[j] if isinstance(m, (list, tuple)) else m for i in range(n) for j in range(k)])
def plate(P, pts, off, m='white', rim='steel', ridge=None): return P.prism(pts, off, m, rim, ridge)
def cowl(P, L, t=.03, m='team', rim='steel'):
    """A sheet that follows a hull from slice to slice: L = [(z, half width, height)]."""
    return P.loft([[V(-w, y, z), V(w, y, z), V(w * .94, y + t, z), V(-w * .94, y + t, z)] for z, w, y in L], m, (rim, rim), lambda j: rim if j in (1, 3) else None)
def both(fn):
    for s in (1, -1): fn(s)
def sect(z, w, y0, y1, top=.7, bot=.7, belt=.45):
    """One slice of a hull: w = half its width at the belt, y0..y1 its height."""
    yb = y0 + (y1 - y0) * belt; return half([(0, y1, z), (w * top, y1, z), (w, yb + (y1 - yb) * .25, z), (w, yb - (yb - y0) * .35, z), (w * bot, y0, z), (0, y0, z)])

# ---------- the suit: Trooper, Scorcher, Captain ----------
def suit(kind):
    cap, sco = kind == 'captain', kind == 'scorcher'; W = 1.10 if sco else 1
    J = {'hips': (None, (0, .92, 0)), 'spine': ('hips', (0, 1.01, 0)), 'chest': ('spine', (0, 1.10, 0)), 'head': ('chest', (0, 1.53, .02)), 'padL': ('chest', (.30, 1.46, 0)), 'padR': ('chest', (-.30, 1.46, 0)),
         'armL': ('chest', (.385, 1.40, 0)), 'foreL': ('armL', (.41, 1.10, 0)), 'armR': ('chest', (-.385, 1.40, 0)), 'foreR': ('armR', (-.41, 1.10, 0)),
         'thighL': ('hips', (.15, .90, 0)), 'shinL': ('thighL', (.19, .50, .03)), 'footL': ('shinL', (.205, .135, -.02)), 'thighR': ('hips', (-.15, .90, 0)), 'shinR': ('thighR', (-.19, .50, .03)), 'footR': ('shinR', (-.205, .135, -.02))}
    if not sco: J['gun'] = ('hips', (0, 1.20, .90)); J['handR'] = ('gun', (0, 1.17, .90)); J['handL'] = ('gun', (0, 1.17, 1.14))
    J.update({'G_head': ('head', (0, 1.66, .14)), 'G_chest': ('chest', (0, 1.3, .2)), 'G_back': ('chest', (0, 1.3, -.3)), 'G_gun': ('gun', (0, 1.2, 1.4)) if not sco else ('foreR', (-.41, .80, 0))})
    if sco: J['G_gunL'] = ('foreL', (.41, .80, 0))
    main, second = ('white', 'team') if cap else ('team', 'white')
    # body
    P = Part('Torso', 'chest'); R = lambda y, keel, f, s, b, back: half([(0, y, keel), (f[0], y, f[1]), (s[0], y, s[1]), (b[0], y, b[1]), (0, y, back)])
    P.loft([R(1.05, .16, (.13, .13), (.19, .02), (.15, -.12), -.13), R(1.16, .25, (.20, .20), (.27, .02), (.21, -.17), -.18), R(1.32, .30, (.24, .24), (.345, .02), (.28, -.20), -.21), R(1.45, .25, (.25, .19), (.345, 0), (.28, -.18), -.19), R(1.53, .14, (.16, .11), (.23, -.02), (.18, -.14), -.14)], 'steel', ('dark', 'dark'))
    def breast(s):
        plate(P, [(.045 * s, 1.17, .262), (.185 * s, 1.18, .222), (.262 * s, 1.32, .245), (.25 * s, 1.445, .20), (.075 * s, 1.465, .248), (.045 * s, 1.335, .305)], (.010 * s, .003, .034), main, 'steel', (2, 5)); P.stud((.23 * s, 1.41, .245), (.19 * s, 1.21, .255))
        plate(P, [(.03 * s, 1.06, .185), (.12 * s, 1.07, .155), (.185 * s, 1.15, .215), (.035 * s, 1.14, .262)], (.004 * s, -.002, .020), second, 'steel'); P.box((.295 * s, 1.27, .12), (.04, .13, .13), 'dark', ry(-.7 * s))
        for k in range(2): P.box((.312 * s, 1.24 + k * .055, .128), (.022, .020, .11), 'steel', ry(-.7 * s))
        P.rod((.33 * s, 1.40, 0), (.40 * s, 1.40, 0), .085, .08, 10, 'dark')
    both(breast); P.prism([(-.036, 1.20, .27), (.036, 1.20, .27), (.036, 1.40, .30), (-.036, 1.40, .30)], (0, 0, .032), 'steel', 'dark')
    ring = lambda y, k: half([(0, y - .035, .02 + .235 * k), (.13 * k, y - .02, .02 + .185 * k), (.205 * k, y, .02 + .02), (.15 * k, y + .03, .02 - .15 * k), (0, y + .04, .02 - .185 * k)])
    P.loft([ring(1.475, 1.22), ring(1.565, 1.08), ring(1.575, .90)], second if not cap else 'gilt', ('dark', 'dark')) # the collar his helmet turns in
    P = Part('Pack', 'chest')
    P.loft([oct8((0, 1.08, -.25), .17, .07), oct8((0, 1.14, -.27), .215, .105), oct8((0, 1.44, -.28), .215, .115), oct8((0, 1.53, -.25), .16, .075)], 'steel', ('dark', 'dark')); P.box((0, 1.28, -.392), (.17, .22, .02), 'dark')
    for k in range(3): P.box((0, 1.21 + k * .07, -.402), (.17, .020, .026), 'plate', rx(.5))
    def tank(s):
        if sco: spinner = [(.0, .92, .0)]; P.loft([oct8((.185 * s, 1.00, -.33), .055, .055, 'y', .42), oct8((.185 * s, 1.05, -.33), .105, .105, 'y', .42), oct8((.185 * s, 1.52, -.33), .105, .105, 'y', .42), oct8((.185 * s, 1.60, -.33), .05, .05, 'y', .42)], 'team', ('dark', 'dark'), None, lambda i: 'plate' if i != 1 else None); spin(P, (.185 * s, 1.17, -.33), [(.10, -.02), (.118, -.02), (.118, .02), (.10, .02)], 'amber', 8); spin(P, (.185 * s, 1.42, -.33), [(.10, -.02), (.118, -.02), (.118, .02), (.10, .02)], 'amber', 8); P.rod((.185 * s, 1.60, -.33), (.30 * s, 1.52, -.16), .022, .022, 6, 'rubber')
        else: M = rz(-.30 * s) @ rx(-.22); c = V(.165 * s, 1.52, -.29); P.box(c, (.115, .22, .13), main, M); P.box(c + M @ V(0, .115, 0), (.088, .03, .10), 'bore', M); P.box(c + M @ V(0, -.03, 0), (.13, .035, .145), 'steel', M)
    both(tank)
    if not sco: P.rod((-.19, 1.50, -.37), (-.21, 1.94 if cap else 1.80, -.42), .011, .006, 5, 'dark'); P.box((-.19, 1.47, -.37), (.05, .08, .05), 'plate')
    P = Part('Waist', 'spine')
    for k in range(2): P.loft([oct8((0, .985 + k * .05, 0), .15, .115), oct8((0, 1.01 + k * .05, 0), .168, .13), oct8((0, 1.035 + k * .05, 0), .15, .115)], 'rubber')
    P = Part('Hips', 'hips'); P.loft([oct8((0, .82, -.005), .085, .09), oct8((0, .88, 0), .14, .135), oct8((0, .97, 0), .20, .16), oct8((0, .995, 0), .19, .15)], 'steel', ('dark', 'dark'))
    plate(P, [(-.075, .985, .148), (.075, .985, .148), (.065, .88, .135), (0, .81, .10), (-.065, .88, .135)], (0, 0, .03), second, 'steel'); P.box((0, .985, .165), (.10, .045, .035), 'plate')
    def hip(s): M = rz(.16 * s); P.box((.205 * s, .93, -.01), (.05, .15, .19), main, M); P.box((.13 * s, .955, -.165), (.11, .085, .05), 'dark'); P.box((.17 * s, .965, .135), (.075, .07, .06), 'dark', ry(.4 * s))
    both(hip)
    # helmet: a wide band of light under a heavy brow
    P = Part('Helm', 'head'); H = lambda y, w, f, b: half([(0, y, .02 + f), (w * .70, y, .02 + f * .80), (w, y, .02 + f * .15), (w * .80, y, .02 - b * .74), (0, y, .02 - b)])
    P.loft([H(1.515, .085, .10, .09), H(1.565, .115, .155, .12), H(1.62, .128, .165, .135), H(1.70, .134, .160, .145), H(1.78, .118, .120, .130), H(1.835, .068, .055, .075)], 'white' if not cap else 'white', ('dark', main), None, lambda i: 'steel' if i < 2 else None)
    VIS = [(0, .185), (.092, .152), (.137, .055)]; vis = lambda s, y0, y1, y2, y3, d: [V(s * VIS[0][0], y0, .02 + VIS[0][1] + d), V(s * (VIS[1][0] + d * .5), y1, .02 + VIS[1][1] + d * .8), V(s * (VIS[2][0] + d), y2, .02 + VIS[2][1]), V(s * (VIS[2][0] + d), y3, .02 + VIS[2][1])]
    def brow(s):
        a, b = vis(s, 1.735, 1.733, 1.728, 0, .022)[:3], vis(s, 1.70, 1.70, 1.697, 0, .026)[:3]; c = vis(s, 1.735, 1.733, 1.728, 0, -.03)[:3], vis(s, 1.70, 1.70, 1.697, 0, -.03)[:3]
        for i in (0, 1): P.loft([[a[i], b[i], c[1][i], c[0][i]], [a[i + 1], b[i + 1], c[1][i + 1], c[0][i + 1]]], main if not cap else 'gilt')
        a, b = vis(s, 1.635, 1.635, 1.64, 0, .012)[:3], vis(s, 1.70, 1.70, 1.697, 0, .010)[:3]; c = vis(s, 1.635, 1.635, 1.64, 0, -.03)[:3], vis(s, 1.70, 1.70, 1.697, 0, -.03)[:3]
        for i in (0, 1): P.loft([[a[i], b[i], c[1][i], c[0][i]], [a[i + 1], b[i + 1], c[1][i + 1], c[0][i + 1]]], 'bore')
        P.rod((.062 * s, 1.575, .13), (.085 * s, 1.565, .20), .034, .030, 8, 'plate', ('dark', 'bore')); P.rod((.115 * s, 1.67, -.01), (.158 * s, 1.67, -.01), .048, .042, 8, 'steel', ('dark', 'plate'))
    both(brow); P.prism([(-.045, 1.545, .165), (.045, 1.545, .165), (.036, 1.625, .185), (-.036, 1.625, .185)], (0, -.004, .022), second if not cap else 'steel', 'steel')
    if cap: P.prism([(-.014, 1.74, .15), (-.014, 1.84, .10), (-.014, 1.885, -.04), (-.014, 1.83, -.14), (-.014, 1.72, -.12)], (.028, 0, 0), 'team', 'gilt')
    else: P.prism([(-.028, 1.765, .115), (-.022, 1.832, .055), (-.022, 1.832, -.06), (-.028, 1.76, -.125), (.028, 1.76, -.125), (.022, 1.832, -.06), (.022, 1.832, .055), (.028, 1.765, .115)], (0, .016, 0), 'team', 'team')
    # shoulders
    ARCH = [(-.36, -.30), (-.345, .0), (-.20, .15), (0, .19), (.20, .15), (.345, .0), (.36, -.30)]
    def lame(P, x0, x1, y0, y1, k0, k1, m, th=.05, rim='steel'):
        def r(x, y, k): o = [V(x, y + b * k, a * k) for a, b in ARCH]; i = [V(x, y + (b - th * 1.05) * k, a * k * (1 - th * 2.4)) for a, b in ARCH]; return o + i[::-1]
        P.loft([r(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t ** 1.4, k0 + (k1 - k0) * t) for t in (0, .42, .82, 1)], m, (rim, rim), lambda j: 'dark' if j >= 6 else None, lambda i: None if i < 2 else rim)
    for s, nm in ((1, 'PadL'), (-1, 'PadR')):
        if s < 0 and not cap: P2 = PL.mirror('PadR', 'padR'); break
        P = PL = Part(nm, nm[0].lower() + nm[1:]); q0 = len(P.V); B = .70 if not sco else .76
        lame(P, .245, .585, 1.50, 1.40, B * .80, B, main); lame(P, .50, .655, 1.385, 1.29, B * .80, B * .70, second)
        P.prism([(.36, 1.588 + (B - .70) * .17, .07), (.50, 1.553 + (B - .70) * .18, .075), (.50, 1.553 + (B - .70) * .18, -.075), (.36, 1.588 + (B - .70) * .17, -.07)], (.004, .012, 0), second if not cap else 'gilt', second if not cap else 'gilt')
        P.rod((.40, 1.40, 0), (.612, 1.385, 0), .150, .135, 10, 'steel', ('dark', 'plate')); P.rod((.60, 1.385, 0), (.628, 1.384, 0), .070, .062, 8, 'dark', ('dark', 'steel')); P.stud((.545, 1.50, .17), (.545, 1.50, -.17), (.30, 1.56, .15), (.30, 1.56, -.15))
        if cap and s > 0: # the rocket launcher on his left shoulder
            P.box((.34, 1.67, -.02), (.10, .14, .16), 'dark'); P.loft([oct8((.34, 1.80, z), a, b, 'z', .2) for z, a, b in ((-.24, .10, .085), (-.20, .125, .10), (.16, .125, .10), (.20, .11, .088))], 'white', ('dark', 'dark')); P.box((.34, 1.907, -.03), (.12, .016, .20), 'team')
            for i in (-1, 1):
                for j in (-1, 1): P.rod((.34 + i * .050, 1.80 + j * .041, .19), (.34 + i * .050, 1.80 + j * .041, .222), .036, .036, 8, 'plate', ('dark', 'bore'))
        if s < 0: P.V = [(-x, y, z) for x, y, z in P.V]; P.F = [(q[::-1], m) for q, m in P.F]; P.studs = [(-x, y, z) for x, y, z in P.studs]
    # arms, hanging straight down
    P = Part('ArmL', 'armL'); a, b, w = V(.385, 1.40, 0), V(.41, 1.10, 0), V(.41, .82, 0)
    limb(P, a, b, [(.0, .07, .075), (.22, .088, .092), (.70, .082, .088), (.92, .06, .066)], 'steel'); plate(P, [(.478, 1.27, .055), (.478, 1.27, -.055), (.487, 1.17, -.045), (.487, 1.17, .045)], (.022, 0, 0), second, 'steel'); P.rod((.345, 1.10, 0), (.475, 1.10, 0), .068, .068, 10, 'dark', ('plate', 'plate')); ArmL = P
    P = Part('ForeL', 'foreL')
    if not sco:
        limb(P, b, w, [(.05, .068, .075), (.22, .095, .10), (.66, .098, .102), (.88, .075, .08)], 'steel', row=None); plate(P, [(.498, 1.06, .062), (.498, 1.06, -.062), (.506, .90, -.055), (.500, .865, 0), (.506, .90, .055)], (.026, 0, 0), main, 'steel'); limb(P, b, w, [(.86, .088, .092), (.97, .080, .085)], 'plate'); plate(P, [(.365, 1.07, -.098), (.455, 1.07, -.098), (.445, .92, -.103), (.375, .92, -.103)], (0, 0, -.022), second, 'steel')
    else:  # a burner instead of a hand
        limb(P, b, w, [(.05, .075, .08), (.20, .118, .12), (.62, .124, .126), (.78, .10, .10)], 'steel'); plate(P, [(.528, 1.05, .075), (.528, 1.05, -.075), (.537, .92, -.068), (.537, .92, .068)], (.026, 0, 0), 'team', 'steel'); limb(P, b, w, [(.70, .118, .118), (.80, .112, .112)], 'amber'); limb(P, b, w, [(.76, .080, .080), (1.02, .072, .072)], 'dark', ch=.4)
        for x in (.045, -.045): limb(P, (.41 + x, 1.0, .0), (.41 + x, .74, .0), [(.4, .030, .030), (.93, .030, .030), (1.0, .042, .042), (1.12, .042, .042)], 'plate', ('dark', 'bore'), ch=.4)
        P.rod((.41, 1.02, -.12), (.41, .84, -.10), .020, .020, 6, 'rubber'); P.box((.41, .97, .128), (.085, .13, .03), 'white')
    ForeL = P
    # legs
    P = Part('ThighL', 'thighL'); a, b = V(.15, .90, 0), V(.19, .50, .03); P.rod((.06, .90, 0), (.19, .90, 0), .082, .082, 10, 'dark')
    limb(P, a, b, [(.05, .082, .092), (.24, .118 * W, .125 * W), (.62, .115 * W, .122 * W), (.88, .085, .092)], 'steel'); plate(P, [(.085, .80, .125 * W + .006), (.235, .81, .125 * W + .006), (.255, .65, .135 * W + .006), (.18, .615, .135 * W + .008), (.105, .65, .135 * W + .006)], (0, 0, .026), second, 'steel'); plate(P, [(.272 * W, .80, .06), (.272 * W, .80, -.07), (.288 * W, .65, -.06), (.288 * W, .65, .06)], (.022, 0, 0), main, 'steel'); P.rod((.08, .50, .03), (.30, .50, .03), .075, .075, 10, 'dark', ('plate', 'plate')); ThighL = P
    P = Part('ShinL', 'shinL'); a, b = V(.19, .50, .03), V(.205, .135, -.02)
    P.loft([[V(.19 + u * k, .51 + v * k, z) for u, v in ((0, .125), (.10, .05), (.09, -.075), (0, -.125), (-.09, -.075), (-.10, .05))] for k, z in ((1, .095), (.88, .135), (.3, .175))], main, ('dark', main)) # the knee
    limb(P, a, b, [(.08, .085, .09), (.26, .130 * W, .135 * W), (.70, .148 * W, .150 * W), (.93, .128, .128)], 'steel'); plate(P, [(.125, .385, .132 * W), (.27, .385, .132 * W), (.305, .235, .128 * W), (.20, .195, .135 * W), (.105, .235, .128 * W)], (0, 0, .030), second, 'steel'); plate(P, [(.335 * W, .39, .03), (.335 * W, .39, -.09), (.352 * W, .24, -.09), (.352 * W, .24, .03)], (.018, 0, 0), 'steel', 'dark'); P.box((.20, .33, -.155 * W), (.12, .17, .05), 'dark'); P.box((.20, .35, -.178 * W), (.08, .025, .03), 'plate'); P.box((.20, .30, -.178 * W), (.08, .025, .03), 'plate'); ShinL = P
    P = Part('FootL', 'footL'); X = .21; P.rod((X - .10, .14, -.02), (X + .10, .14, -.02), .062, .062, 8, 'dark'); sole = lambda z, w, h, k=.74: [V(X + u, y, z) for u, y in ((-w, 0), (w, 0), (w, h * .5), (w * k, h), (-w * k, h), (-w, h * .5))]
    P.loft([sole(-.185, .095, .085), sole(-.13, .128, .125), sole(.02, .135, .150), sole(.12, .138, .120)], 'steel', ('dark', 'dark')); P.loft([sole(.105, .150, .128), sole(.21, .142, .098), sole(.275, .095, .05)], second, ('dark', 'steel')); P.loft([sole(-.205, .13, .034, 1), sole(.24, .152, .034, 1)], 'rubber'); FootL = P
    for q, n in ((ArmL, 'arm'), (ForeL, 'fore'), (ThighL, 'thigh'), (ShinL, 'shin'), (FootL, 'foot')): q.mirror(q.name[:-1] + 'R', n + 'R')
    # weapon and hands
    G = lambda x, y, z: (x, 1.20 + y, .90 + z)
    if not sco:
        L = 1.12 if cap else 1; P = Part('Gun', 'gun'); body = 'white' if cap else 'plate'
        P.loft([[V(*G(a, b, z)) for a, b in ((-w, -h * .7), (w, -h * .7), (w, h * .35), (w * .55, h), (-w * .55, h), (-w, h * .35))] for z, w, h in ((-.10, .030, .055), (-.06, .044, .085), (.20, .046, .085), (.26, .036, .065))], body, ('dark', 'dark'))
        P.loft([[V(*G(a, b, z)) for a, b in ((-w, y0), (w, y0), (w, y1), (-w, y1))] for z, w, y0, y1 in ((-.25, .026, -.075, .055), (-.21, .032, -.085, .06), (-.08, .030, -.035, .05))], 'steel', ('rubber', 'dark'))
        P.box(G(0, -.085, .0), (.040, .10, .052), 'rubber', rx(.25)); P.loft([[V(*G(a, y, z + b)) for a, b in ((-.026, -.04), (.026, -.04), (.026, .04), (-.026, .04))] for y, z in ((-.03, .105), (-.17, .135))], 'team', ('dark', 'steel'))
        P.loft([oct8(G(0, .012, z), w, w, 'z', .36) for z, w in ((.22, .046), (.24, .054), (.42 * L, .054), (.44 * L, .042))], 'steel', ('dark', 'dark')); P.rod(G(0, .012, .40), G(0, .012, .58 * L), .022, .022, 8, 'dark')
        P.loft([oct8(G(0, .012, z * L), w, w, 'z', .36) for z, w in ((.535, .026), (.55, .036), (.62, .036), (.635, .030), (.635, .017), (.60, .015))], 'plate', ('dark', 'bore')); P.box(G(0, .105, .06), (.022, .032, .19), 'dark'); P.box(G(0, .130, .02), (.034, .026, .09), 'steel'); P.box(G(0, -.055, .30), (.048, .05, .13), 'rubber')
        if cap: P.box(G(0, -.075, .43), (.034, .050, .20), 'gilt'); P.rod(G(0, -.075, .50), G(0, -.075, .60), .020, .020, 8, 'dark', ('dark', 'bore'))
        for n, s in (('handR', 1), ('handL', -1)):
            P = Part('Hand' + n[-1], n); c = V(*J[n][1]) + V(0, -.05 if s > 0 else -.052, 0); up = .0 if s > 0 else .0
            P.loft([oct8(c + V(0, -.062, -.01), .046, .052), oct8(c + V(0, -.03, 0), .060, .064), oct8(c + V(0, .035, .004), .060, .062), oct8(c + V(0, .055, .004), .046, .050)], 'steel', ('dark', 'dark')); P.box(c + V(-.052 * (1 if s > 0 else -1), .0, .012), (.030, .085, .085), 'plate')
            for k in range(3): P.box(c + V(0, .030 - k * .032, .062), (.098, .026, .030), 'rubber')
    # light
    P = Part('GlowHead', 'G_head')
    for s in (1, -1):
        a, b = vis(s, 1.650, 1.650, 1.655, 0, .017)[:3], vis(s, 1.692, 1.692, 1.690, 0, .015)[:3]; c = vis(s, 1.650, 1.650, 1.655, 0, .006)[:3], vis(s, 1.692, 1.692, 1.690, 0, .006)[:3]
        for i in (0, 1): P.loft([[a[i], b[i], c[1][i], c[0][i]], [a[i + 1], b[i + 1], c[1][i + 1], c[0][i + 1]]], 'glow')
    P = Part('GlowChest', 'G_chest'); P.prism([(-.012, 1.225, .305), (.012, 1.225, .305), (.012, 1.375, .334), (-.012, 1.375, .334)], (0, 0, .006), 'glow')
    P = Part('GlowBack', 'G_back')
    if not sco:
        for s in (1, -1): M = rz(-.30 * s) @ rx(-.22); P.box(V(.165 * s, 1.52, -.29) + M @ V(0, .131, 0), (.066, .006, .075), 'glow', M)
    P.box((0, 1.28, -.404), (.15, .19, .006), 'glow')
    if not sco:
        P = Part('GlowGun', 'G_gun')
        for s in (1, -1): P.box(G(.0465 * s, .006, .09), (.006, .022, .17), 'glow')
        P.loft([oct8(G(0, .012, z * L), .0375, .0375, 'z', .36) for z in (.575, .595)], 'glow')
    else:
        for s, n in ((-1, ''), (1, 'L')):
            P = Part('GlowGun' + n, 'G_gun' + n)
            for x in (.045, -.045): limb(P, (.41 * s + x, 1.0, 0), (.41 * s + x, .74, 0), [(1.121, .026, .026), (1.128, .026, .026)], 'glow', ('glow', 'glow'), ch=.4)
    return J

# ---------- machines ----------
def miner():
    J = {'hips': (None, (0, .62, 0)), 'eye': ('hips', (0, .74, .26)), 'armL': ('hips', (.36, .56, .12)), 'foreL': ('armL', (.44, .40, .26)), 'armR': ('hips', (-.36, .56, .12)), 'foreR': ('armR', (-.44, .40, .26)), 'ore': ('hips', (0, .95, -.22)),
         'G_eye': ('eye', (0, .74, .42)), 'G_jet': ('hips', (0, .20, 0)), 'G_cut': ('foreR', (-.44, .40, .72)), 'G_ore': ('hips', (0, .95, -.22))}
    P = Part('Hull', 'hips'); P.loft([oct8((0, y, z), w, d, 'y', .34) for y, z, w, d in ((.26, 0, .16, .16), (.34, 0, .27, .27), (.52, 0, .335, .32), (.70, .01, .335, .31), (.86, -.01, .27, .25), (.93, -.02, .20, .19))], 'white', ('dark', 'dark'), None, lambda i: 'steel' if i == 0 else 'team' if i == 3 else None)
    P.loft([oct8((0, y, 0), w, w, 'y', .34) for y, w in ((.565, .348), (.585, .358), (.645, .358), (.665, .348))], 'steel', None); spin(P, (0, .25, 0), [(.10, -.05), (.20, -.05), (.23, .0), (.20, .05), (.10, .05)], ['bore', 'dark', 'steel', 'dark', 'dark'], 14)
    def side(s):
        P.rod((.30 * s, .56, .12), (.41 * s, .56, .12), .085, .078, 10, 'dark', ('plate', 'plate')); P.loft([[V(s * (.33 + a), .62 + b, z) for a, b in ((0, -.09), (.10, -.06), (.10, .08), (0, .11))] for z in (-.22, .0)], 'team', ('steel', 'steel')) # side boxes
        P.loft([oct8((.29 * s, y, -.24), w, w, 'y', .4) for y, w in ((.24, .06), (.29, .085), (.44, .085), (.50, .05))], 'plate', ('bore', 'dark'))
    both(side); P.rod((.20, .90, -.05), (.23, 1.22, -.09), .010, .006, 5, 'dark'); P.box((.23, 1.23, -.09), (.030, .030, .030), 'amber')
    # the basket on his back
    for s in (1, -1): P.box((.21 * s, .98, -.24), (.03, .20, .34), 'steel'); P.box((.21 * s, 1.09, -.24), (.05, .035, .36), 'amber')
    P.box((0, .97, -.415), (.42, .18, .03), 'steel'); P.box((0, .98, -.07), (.42, .10, .03), 'steel'); P.box((0, .885, -.24), (.42, .04, .36), 'dark')
    P = Part('Eye', 'eye'); P.loft([oct8((0, .74, z), w, w * .86, 'z', .38) for z, w in ((.22, .12), (.28, .185), (.36, .19), (.40, .165), (.40, .125), (.375, .115))], 'steel', ('dark', 'bore'), None, lambda i: 'amber' if i == 2 else None); P.box((0, .925, .33), (.22, .035, .14), 'team', rx(.10))
    P = Part('ArmL', 'armL'); limb(P, (.40, .56, .12), (.44, .40, .26), [(0, .045, .045), (.3, .052, .052), (.8, .046, .046), (1, .036, .036)], 'steel', fwd=(1, 0, 0)); P.rod((.39, .40, .26), (.49, .40, .26), .050, .050, 8, 'dark', ('plate', 'plate')); ArmL = P; ArmL.mirror('ArmR', 'armR')
    P = Part('ForeL', 'foreL'); limb(P, (.44, .40, .26), (.44, .40, .54), [(0, .040, .040), (.25, .058, .058), (.75, .055, .055), (.95, .042, .042)], 'white', fwd=(0, 1, 0)) # a grab
    for a in (0, 2 * pi / 3, 4 * pi / 3): d = V(sin(a), cos(a), 0); c = V(.44, .40, 0); q = lambda r, z, w: [c + d * r + V(cos(a), -sin(a), 0) * w + V(0, 0, z), c + d * r - V(cos(a), -sin(a), 0) * w + V(0, 0, z), c + d * (r + .024) - V(cos(a), -sin(a), 0) * w + V(0, 0, z), c + d * (r + .024) + V(cos(a), -sin(a), 0) * w + V(0, 0, z)]; P.loft([q(.018, .51, .020), q(.070, .59, .020), q(.055, .68, .016), q(.012, .73, .008)], 'steel')
    P = Part('ForeR', 'foreR'); limb(P, (-.44, .40, .26), (-.44, .40, .72), [(0, .042, .042), (.12, .066, .066), (.52, .066, .066), (.60, .048, .048)], 'team', fwd=(0, 1, 0)); limb(P, (-.44, .40, .26), (-.44, .40, .72), [(.58, .030, .030), (.88, .026, .026)], 'dark', fwd=(0, 1, 0))
    for k in (.68, .80): limb(P, (-.44, .40, .26), (-.44, .40, .72), [(k - .03, .040, .040), (k + .03, .040, .040)], 'amber', fwd=(0, 1, 0))
    P = Part('GlowEye', 'G_eye'); P.loft([oct8((0, .74, z), w, w * .86, 'z', .38) for z, w in ((.378, .100), (.39, .092), (.398, .06))], 'glow')
    P = Part('GlowJet', 'G_jet'); P.loft([oct8((0, .197, 0), .10, .10, 'y', .4), oct8((0, .192, 0), .10, .10, 'y', .4)], 'glow'); [P.loft([oct8((.29 * s, .238, -.24), .05, .05, 'y', .4), oct8((.29 * s, .234, -.24), .05, .05, 'y', .4)], 'glow') for s in (1, -1)]
    P = Part('GlowCut', 'G_cut'); limb(P, (-.44, .40, .66), (-.44, .40, .72), [(0, .020, .020), (.7, .014, .014), (1, .004, .004)], 'glow', ('glow', 'glow'), fwd=(0, 1, 0))
    P = Part('GlowOre', 'G_ore')
    for x, z, h, r, t in ((-.10, -.18, .24, .07, .2), (.08, -.28, .30, .08, -.15), (.09, -.13, .19, .06, -.35), (-.08, -.33, .20, .065, .4)): M = rz(t); c = V(x, .90, z); P.loft([[c + M @ V(r * k * cos(a), y, r * k * sin(a)) for a in [i * pi / 2.5 + x * 9 for i in range(5)]] for y, k in ((0, .8), (h * .62, 1), (h, .15))], 'glow')
    return J

def rider(P, bone, lean=.62, c=(0, .74, -.22)):
    """A trooper leaning over the handlebars: chest, pack, arms, legs in one piece (his helmet hangs on a bone of its own). Returns where his neck is."""
    M = rx(lean); c = V(*c); T = lambda x, y, z: c + M @ V(x, y, z); R = lambda y, f, w, b: [T(x, y, z) for x, z in ((w * .5, f), (w, f * .35), (w, -b * .4), (w * .55, -b), (-w * .55, -b), (-w, -b * .4), (-w, f * .35), (-w * .5, f))]
    P.loft([R(-.02, .10, .14, .11), R(.12, .16, .20, .14), R(.34, .20, .27, .16), R(.46, .14, .20, .12)], 'steel', ('dark', 'dark')); P.loft([R(.20, .215, .19, -.02), R(.40, .205, .23, -.02)], 'white', ('steel', 'steel'))
    P.loft([[T(x, y, z) for x, y in ((-w, .06), (w, .06), (w, .40), (-w, .40))] for w, z in ((.15, -.10), (.17, -.22), (.12, -.27))], 'team', ('dark', 'steel'))
    def side(s):
        sh = T(.29 * s, .36, .02); el = V(.40 * s, .92, .22); ha = V(.27 * s, .93, .47); hipj = c + V(.13 * s, .02, .02); kn = V(.36 * s, .66, .24); an = V(.36 * s, .34, -.12)
        limb(P, sh, el, [(0, .07, .07), (.3, .08, .08), (.85, .065, .065)], 'steel', fwd=(0, 1, 0)); limb(P, el, ha, [(0, .062, .062), (.3, .080, .080), (.8, .072, .072), (1, .05, .05)], 'white', fwd=(0, 1, 0)); limb(P, hipj, kn, [(0, .09, .09), (.3, .108, .108), (.9, .085, .085)], 'steel', fwd=(0, 1, 0)); limb(P, kn, an, [(-.08, .07, .07), (.12, .105, .105), (.8, .095, .095), (1, .07, .07)], 'team', fwd=(0, 0, 1)); P.box(an + V(.0, -.05, .05), (.13, .09, .27), 'steel')
        A = [(-.24, -.16), (-.22, .02), (-.12, .11), (0, .13), (.12, .11), (.22, .02), (.24, -.16)]; r = lambda x, y, k: [T(x * s, y + b * k, a * k) for a, b in A] + [T(x * s, y + (b - .035) * k, a * k * .86) for a, b in A[::-1]]; P.loft([r(.20, .43, .85), r(.32, .42, 1), r(.43, .36, .95), r(.46, .33, .9)], 'team', ('steel', 'steel'), lambda j: 'dark' if j >= 6 else None)
    both(side); return T(0, .47, .06)
def helmet(P, G, n):
    """The Troopers' helmet on neck point n."""
    x, y, z = n; H = lambda yy, w, f, b: half([(0, yy, z + f), (w * .70, yy, z + f * .80), (w, yy, z + f * .15), (w * .80, yy, z - b * .74), (0, yy, z - b)])
    P.loft([H(y - .02, .085, .10, .09), H(y + .05, .118, .155, .12), H(y + .17, .134, .160, .145), H(y + .25, .118, .120, .130), H(y + .305, .068, .055, .075)], 'white', ('dark', 'team'), None, lambda i: 'steel' if i < 1 else None); P.prism([(-.03, y + .235, z + .115), (-.022, y + .302, z + .055), (-.022, y + .302, z - .06), (-.03, y + .23, z - .125), (.03, y + .23, z - .125), (.022, y + .302, z - .06), (.022, y + .302, z + .055), (.03, y + .235, z + .115)], (0, .016, 0), 'team', 'team')
    for s in (1, -1):
        for a, b in (((0, .172), (.094, .140)), ((.094, .140), (.139, .045))):
            P.loft([[V(s * p[0] * k, y + yy, z + p[1] * k + d) for yy, k, d in ((.10, 1.02, 0), (.175, 1.02, 0), (.175, .8, 0), (.10, .8, 0))] for p in (a, b)], 'bore'); G.loft([[V(s * p[0] * k, y + yy, z + p[1] * k) for yy, k in ((.115, 1.055), (.160, 1.055), (.160, .95), (.115, .95))] for p in (a, b)], 'glow')

def skimmer():
    J = {'hips': (None, (0, .45, 0)), 'rider': ('hips', (0, .74, -.22)), 'head': ('rider', (0, 1.14, .11)), 'gun': ('hips', (0, .40, .9)), 'G_head': ('head', (0, 1.25, .2)), 'G_jet': ('hips', (0, .48, -1.2)), 'G_under': ('hips', (0, .14, 0)), 'G_gun': ('gun', (0, .38, 1.6))}
    P = Part('Hull', 'hips'); P.loft([sect(-1.10, .13, .34, .60), sect(-.92, .22, .26, .72), sect(-.45, .25, .22, .70), sect(-.05, .23, .22, .66), sect(.35, .25, .22, .78), sect(.62, .24, .22, .78), sect(1.05, .17, .22, .60), sect(1.48, .07, .27, .42)], 'white', ('dark', 'steel'))
    cowl(P, [(.36, .15, .77), (.63, .14, .77), (1.05, .085, .59), (1.40, .03, .455)]); P.loft([[V(x, y, z) for x, z in ((-w, a), (w, a), (w, b), (-w, b))] for y, w, a, b in ((.68, .16, -.72, -.02), (.75, .15, -.70, -.05))], 'rubber') # nose, saddle
    P.loft([[V(x, y, z) for x, y, z in ((-w, y0, z0), (w, y0, z0), (w * .8, y1, z0 - .10), (-w * .8, y1, z0 - .10))] for w, y0, y1, z0 in ((.17, .77, 1.0, .62), (.15, .77, .98, .59))], 'bore', ('dark', 'plate')); P.rod((-.30, .93, .47), (.30, .93, .47), .020, .020, 6, 'dark'); P.box((0, .86, .50), (.09, .18, .06), 'steel')
    def side(s):
        c = (.44 * s, .46, 0); P.loft([oct8((c[0], c[1], z), w, w, 'z', .36) for z, w in ((-1.28, .135), (-1.24, .165), (-1.02, .185), (-.35, .185), (-.12, .15), (-.05, .10))], 'steel', ('bore', 'bore'), None, lambda i: 'plate' if i == 0 else 'team' if i == 2 else None); P.box((.30 * s, .46, -.65), (.18, .13, .42), 'dark') # engines
        P.loft([oct8((c[0], c[1], z), w, w, 'z', .36) for z, w in ((-.30, .19), (-.27, .198), (-.21, .198), (-.18, .19))], 'plate', None); P.prism([(.60 * s, .50, -1.22), (.60 * s, .50, -.62), (.70 * s, .82, -1.10), (.70 * s, .82, -1.34)], (.025 * s, 0, 0), 'white', 'steel')
        P.box((.30 * s, .36, .52), (.26, .08, .20), 'dark'); P.prism([(.40 * s, .30, .22), (.40 * s, .52, .34), (.42 * s, .50, .78), (.44 * s, .32, 1.32), (.42 * s, .20, .90)], (.045 * s, 0, 0), 'team', 'steel') # front blades
        P.loft([oct8((.10 * s, .185, z), .05, .045, 'z') for z in (-.75, -.70, .75, .80)], 'dark')
    both(side)
    P = Part('Guns', 'gun')
    for s in (1, -1): x = .33 * s; P.loft([oct8((x, .30, z), w, w, 'z', .36) for z, w in ((.50, .045), (.54, .062), (.96, .062), (1.0, .045))], 'plate', ('dark', 'dark')); P.rod((x, .30, .98), (x, .30, 1.42), .024, .024, 8, 'dark'); P.loft([oct8((x, .30, z), w, w, 'z', .36) for z, w in ((1.36, .030), (1.38, .040), (1.50, .040), (1.515, .032), (1.515, .018), (1.48, .016))], 'plate', ('dark', 'bore'))
    P = Part('Rider', 'rider'); n = rider(P, 'rider'); G = Part('GlowHead', 'G_head'); P = Part('Helm', 'head'); helmet(P, G, n + V(0, .0, .03))
    P = Part('GlowJet', 'G_jet')
    for s in (1, -1): P.loft([oct8((.44 * s, .46, z), w, w, 'z', .36) for z, w in ((-1.283, .11), (-1.288, .11))], 'glow'); P.box((.607 * s if s > 0 else -.607, .46, -.62), (.008, .035, .34), 'glow')
    P.box((0, .605, -1.03), (.16, .012, .06), 'glow')
    P = Part('GlowUnder', 'G_under')
    for s in (1, -1): P.box((.10 * s, .137, 0), (.055, .006, 1.35), 'glow'); P.box((.30 * s, .435, 1.33), (.0, .0, .0), 'glow') if False else None
    P.prism([(-.045, .405, 1.487), (.045, .405, 1.487), (.030, .345, 1.489), (-.030, .345, 1.489)], (0, 0, .006), 'glow')
    P = Part('GlowGun', 'G_gun'); [P.loft([oct8((.33 * s, .30, z), .0415, .0415, 'z', .36) for z in (1.42, 1.45)], 'glow') for s in (1, -1)]
    return J

def hovertank():
    J = {'hips': (None, (0, .55, 0)), 'turret': ('hips', (0, 1.02, -.20)), 'gun': ('turret', (0, 1.30, .25)), 'G_under': ('hips', (0, .1, 0)), 'G_back': ('hips', (0, .7, -1.6)), 'G_turret': ('turret', (0, 1.4, 0)), 'G_gun': ('gun', (0, 1.30, 1.2))}
    P = Part('Hull', 'hips'); P.loft([sect(-1.62, .62, .42, .84, .8, .8), sect(-1.45, .78, .30, 1.0, .82, .8), sect(.35, .80, .28, 1.0, .82, .8), sect(1.10, .72, .30, .82, .8, .8), sect(1.62, .52, .40, .58, .75, .8)], 'white', ('dark', 'steel'), lambda j: 'dark' if j in (4, 5) else None)
    cowl(P, [(.40, .52, .985), (1.10, .46, .81), (1.56, .30, .60)], .035); spin(P, (0, 1.0, -.20), [(.40, -.03), (.62, -.03), (.60, .035), (.40, .035)], 'steel', 16)
    P.box((0, 1.02, -1.18), (.80, .07, .44), 'dark'); [P.box((0, 1.055, -1.34 + k * .105), (.76, .03, .045), 'plate', rx(-.5)) for k in range(4)]
    def side(s):
        for z, L in ((.92, .62), (-.95, .62)): # the four pods it floats on
            x = 1.02 * s; r = lambda k, y, zz=0: [V(x + u * k, y, z + v * (.9 if k < 1 else 1) + zz) for u, v in ((-.24, -L * .7), (.20, -L * .7), (.30, -L * .5), (.30, L * .5), (.20, L * .7), (-.24, L * .7), (-.30, L * .5), (-.30, -L * .5))]
            P.loft([r(.80, .10), r(1.06, .18), r(1.10, .36), r(1.0, .56), r(.72, .66)], 'steel', ('bore', 'dark'), None, lambda i: 'plate' if i == 0 else 'team' if i == 2 else 'white' if i == 3 else None); P.box((.84 * s, .52, z), (.26, .16, .40), 'dark')
            P.stud((x + .29 * s, .46, z - .30), (x + .29 * s, .46, z + .30))
        P.box((.90 * s, .66, -.02), (.26, .30, .84), 'plate'); P.box((.985 * s, .68, -.02), (.12, .20, .70), 'team'); P.box((.62 * s, .56, 1.42), (.10, .08, .12), 'dark', ry(.3 * s)); P.rod((.45 * s, .62, -1.55), (.45 * s, .62, -1.72), .12, .135, 10, 'steel', ('dark', 'bore'))
    both(side)
    P = Part('Turret', 'turret'); o = lambda y, k, f=1: [V(x * k, y, -.20 + z * k * f) for x, z in ((-.30, -.62), (.30, -.62), (.58, -.34), (.60, .20), (.36, .60), (-.36, .60), (-.60, .20), (-.58, -.34))]
    P.loft([o(1.03, .92), o(1.12, 1.05), o(1.36, 1.0), o(1.50, .74)], 'white', ('dark', 'team'), None, lambda i: 'steel' if i == 0 else None); P.box((0, 1.30, .36), (.44, .28, .24), 'steel'); P.box((.30, 1.54, -.34), (.26, .08, .26), 'steel'); spin(P, (.30, 1.58, -.34), [(.0001, .0), (.11, .0), (.10, .035), (.0001, .045)], 'dark', 10); P.rod((-.34, 1.46, -.56), (-.38, 2.02, -.66), .012, .006, 5, 'dark')
    P.box((-.33, 1.57, -.12), (.15, .13, .20), 'plate'); P.box((-.33, 1.575, -.012), (.11, .08, .02), 'bore'); P.loft([[V(.74 + a, 1.32 + b, z) for a, b in ((-.12, -.12), (.10, -.10), (.10, .10), (-.12, .12))] for z in (-.52, .12)], 'team', ('steel', 'dark')); P.loft([[V(-.74 - a, 1.32 + b, z) for a, b in ((-.12, -.12), (.10, -.10), (.10, .10), (-.12, .12))] for z in (-.52, .12)], 'team', ('steel', 'dark'))
    for x in (.70, .79):
        for y in (1.275, 1.365): P.rod((x, y, .11), (x, y, .145), .034, .034, 8, 'plate', ('dark', 'bore'))
    P = Part('Gun', 'gun'); P.loft([oct8((0, 1.30, z), w, w, 'z', .36) for z, w in ((.42, .10), (.46, .15), (.74, .15), (.80, .11))], 'plate', ('dark', 'dark')); P.rod((0, 1.30, .7), (0, 1.30, 2.05), .060, .055, 10, 'dark')
    for s in (1, -1): P.loft([[V(s * x, 1.30 + y, z) for x, y in ((.062, -.055 * k), (.118, -.040 * k), (.118, .040 * k), (.062, .055 * k))] for z, k in ((.76, 1.5), (1.0, 1.3), (1.95, 1.0), (2.20, .8))], 'white', ('dark', 'steel'))
    for z in (1.05, 1.45, 1.85): P.loft([oct8((0, 1.30, z + d), w, w * .92, 'z', .36) for d, w in ((-.045, .115), (-.03, .135), (.03, .135), (.045, .115))], 'steel', None)
    G = Part('GlowUnder', 'G_under')
    for s in (1, -1):
        for z in (.92, -.95): G.prism([(1.02 * s - .17, .095, z - .36), (1.02 * s + .17, .095, z - .36), (1.02 * s + .17, .095, z + .36), (1.02 * s - .17, .095, z + .36)], (0, -.006, 0), 'glow'); G.box((1.345 * s, .30, z), (.010, .035, .56), 'glow')
    G = Part('GlowBack', 'G_back'); [G.loft([oct8((.45 * s, .62, z), .095, .095, 'z', .4) for z in (-1.722, -1.728)], 'glow') for s in (1, -1)]; [G.prism([(.40 * s, .575, 1.60), (.52 * s, .575, 1.565), (.52 * s, .535, 1.575), (.40 * s, .535, 1.61)], (0, 0, .03), 'glow') for s in (1, -1)]
    G = Part('GlowTurret', 'G_turret'); G.box((-.33, 1.575, .0), (.09, .05, .008), 'glow'); G.box((0, 1.10, -.835), (.30, .04, .01), 'glow')
    G = Part('GlowGun', 'G_gun')
    for z in (1.25, 1.65): G.loft([oct8((0, 1.30, z + d), .078, .078, 'z', .36) for d in (-.10, .10)], 'glow')
    G.loft([oct8((0, 1.30, z), .040, .040, 'z', .36) for z in (2.052, 2.058)], 'glow')
    return J

def gunship():
    J = {'hips': (None, (0, .62, 0)), 'gun': ('hips', (0, .30, .85)), 'fanL': ('hips', (1.12, .66, .02)), 'fanR': ('hips', (-1.12, .66, .02)), 'G_eye': ('hips', (0, .8, 1.2)), 'G_jet': ('hips', (0, .66, -1.2)), 'G_fan': ('hips', (0, .5, 0)), 'G_gun': ('gun', (0, .30, 1.4))}
    P = Part('Hull', 'hips'); P.loft([sect(-1.25, .20, .50, .82), sect(-1.08, .34, .36, .98), sect(-.30, .44, .28, 1.08), sect(.35, .42, .28, 1.04), sect(.90, .30, .34, .84), sect(1.38, .13, .44, .62)], 'white', ('dark', 'steel'))
    plate(P, [(-.30, 1.075, -.98), (.30, 1.075, -.98), (.32, 1.085, -.05), (-.32, 1.085, -.05)], (0, .05, 0), 'team', 'steel'); P.loft([sect(.02, .27, .95, 1.16, .55), sect(.40, .27, .90, 1.12, .55), sect(.95, .17, .74, .86, .55)], 'bore', ('steel', 'steel')); plate(P, [(-.10, .845, .98), (.10, .845, .98), (.055, .635, 1.36), (-.055, .635, 1.36)], (0, .022, .01), 'team', 'steel')
    P.box((0, 1.13, -.60), (.34, .10, .46), 'dark'); [P.box((0, 1.185, -.75 + k * .10), (.32, .03, .045), 'plate', rx(-.5)) for k in range(4)]
    def side(s):
        c = (1.12 * s, .66, .02); spin(P, c, [(.47, -.13), (.55, -.15), (.62, -.06), (.62, .07), (.56, .15), (.47, .13)], ['steel', 'steel', 'team', 'white', 'plate', 'dark'], 20); P.rod((c[0], .56, .02), (c[0], .74, .02), .10, .075, 10, 'plate') # a ducted fan
        for a in (0, pi / 2): d = V(sin(a), 0, cos(a)); P.box(V(c[0], .575, .02), (.96, .035, .05) if a else (.05, .035, .96), 'dark')
        P.loft([[V(s * x, .66 + y, z) for y, z in ((-.09, -.26), (.09, -.22), (.09, .20), (-.09, .26))] for x in (.36, .56)], 'steel'); P.loft([[V(s * x, .70 + y, z) for y, z in ((0, -.18), (.085, -.14), (.085, .12), (0, .16))] for x in (.38, .58)], 'white')
        P.loft([oct8((.60 * s, .36, z), .115, .10, 'z', .2) for z in (-.30, -.26, .30, .34)], 'plate', ('dark', 'dark')); P.box((.60 * s, .50, .0), (.08, .16, .22), 'dark') # rockets
        for i in (-1, 1):
            for j in (-1, 1): P.rod((.60 * s + i * .046, .36 + j * .040, .33), (.60 * s + i * .046, .36 + j * .040, .355), .032, .032, 8, 'steel', ('dark', 'bore'))
        P.prism([(.20 * s, .84, -.85), (.24 * s, .84, -1.30), (.46 * s, 1.36, -1.62), (.44 * s, 1.36, -1.36)], (.045 * s, .015, 0), 'team', 'steel'); P.prism([(.22 * s, .62, -.95), (.22 * s, .62, -1.28), (.72 * s, .60, -1.50), (.72 * s, .60, -1.30)], (0, .04, 0), 'white', 'steel'); P.rod((.13 * s, .66, -1.20), (.13 * s, .66, -1.36), .10, .115, 10, 'steel', ('dark', 'bore'))
        P.box((.24 * s, .16, .0), (.05, .05, .86), 'dark'); [P.box((.24 * s, .24, z), (.045, .16, .05), 'dark', rz(-.12 * s)) for z in (-.28, .28)] # skids
    both(side)
    P = Part('Gun', 'gun'); spin(P, (0, .30, .85), [(.0001, -.10), (.10, -.10), (.12, 0), (.09, .07), (.0001, .08)], 'dark', 10); P.box((0, .29, .98), (.16, .10, .22), 'steel'); [P.rod((.045 * s, .29, 1.05), (.045 * s, .29, 1.42), .022, .022, 8, 'dark', ('dark', 'bore')) for s in (1, -1)]; P.box((0, .29, 1.20), (.15, .06, .06), 'plate')
    for s, n in ((1, 'L'), (-1, 'R')):
        P = Part('Fan' + n, 'fan' + n); c = V(1.12 * s, .70, .02); P.loft([oct8(c + V(0, y, 0), w, w, 'y', .4) for y, w in ((-.05, .10), (.02, .10), (.07, .05))], 'steel')
        for k in range(6): a = k * pi / 3; M = ry(a); r = lambda x, w, t: [c + M @ V(z, y, x) for z, y in ((-w, -t * w - .006), (w, t * w - .006), (w, t * w + .006), (-w, -t * w + .006))]; P.loft([r(.08, .055, .7), r(.45, .085, .35)], 'plate')
    G = Part('GlowEye', 'G_eye'); [G.prism([(.045 * s, .60, 1.378), (.115 * s, .585, 1.375), (.115 * s, .555, 1.38), (.045 * s, .565, 1.384)], (0, 0, .012), 'glow') for s in (1, -1)]; [G.loft([[V(s * x, y, z) for x, y in ((.272 * k, y0), (.280 * k, y0 + .012), (.272 * k, y0 + .024))] for z, k, y0 in ((.05, 1, 1.00), (.40, 1, .955), (.93, .66, .772))], 'glow') for s in (1, -1)]
    G = Part('GlowJet', 'G_jet'); [G.loft([oct8((.13 * s, .66, z), .08, .08, 'z', .4) for z in (-1.362, -1.368)], 'glow') for s in (1, -1)]
    G = Part('GlowFan', 'G_fan'); [spin(G, (1.12 * s, .66, .02), [(.485, -.146), (.535, -.158), (.535, -.166), (.485, -.156)], 'glow', 20) for s in (1, -1)]
    G = Part('GlowGun', 'G_gun'); [G.box((.045 * s, .29, 1.30), (.050, .050, .03), 'glow') for s in (1, -1)]
    return J

SUIT = WHAT in ('trooper', 'scorcher', 'captain')
JOINT = suit(WHAT) if SUIT else globals()[WHAT](); J = {k: V(*v[1]) for k, v in JOINT.items()}
scale_to(1.35 if WHAT in ('hovertank', 'gunship') else 1.0, .42 if SUIT else .3)
body, glow = cast(); BIG = {'hovertank': (.75, 10), 'gunship': (.7, 9.5), 'skimmer': (.65, 8.2), 'miner': (.62, 4.6)}.get(WHAT, (.95, 5.6))
if opt('--look'):
    if SUIT and WHAT != 'scorcher':
        for p in Part.all:
            if p.bone in ('gun', 'handL', 'handR', 'G_gun'): OB[p.name].location.y += .45; OB[p.name].location.x -= .1
    look(opt('--look'), body, name=WHAT, views=((38, 16), (-150, 22), (20, 52)), size=520, h=BIG[0], dist=BIG[1]); sys.exit()

M_, MG = paint(body, glow, WHAT, TEX)

# ---------- skeleton ----------
arm = bpy.data.objects.new('Armature', bpy.data.armatures.new('Armature')); sc.collection.objects.link(arm); only(arm); bpy.ops.object.mode_set(mode='EDIT'); ORDER = list(JOINT); sc.render.fps = FPS
for n in ORDER: b = arm.data.edit_bones.new(n); b.head = B3(J[n]); b.tail = Vector(b.head) + Vector((0, 0, .1)); b.roll = 0; b.parent = arm.data.edit_bones.get(JOINT[n][0] or '')
bpy.ops.object.mode_set(mode='OBJECT'); PTS = []
for p in Part.all:
    o = OB[p.name]; o.vertex_groups.new(name=p.bone).add(range(len(o.data.vertices)), 1, 'REPLACE')
    if p in body: PTS.append((p.bone, np.array([(v.co.x, v.co.z, -v.co.y) for v in o.data.vertices])))
BODY, GLOW = join([OB[p.name] for p in body], 'Body'), join([OB[p.name] for p in glow], 'Glow')
for o in (BODY, GLOW): o.parent = arm; o.modifiers.new('Armature', 'ARMATURE').object = arm

# ---------- poses ----------
# A pose: 'hip' (how far the root has moved), 'rot' (its turn), a turn for any bone, bone.at = moved in its parent's frame, bone.s = how big (what shines), footL/R = (x, y, z, pitch, yaw) of the
# ankles, gun = (place, turn) as if the hips stood at rest, handL/handR = where a wrist is instead of on the gun (or on a burner), poleL/R = where a knee points.
S01 = lambda a, b, t: (lambda k: k * k * (3 - 2 * k))(min(1, max(0, (t - a) / (b - a))))
LEG, ARM = ('thigh', 'shin', 'foot'), ('arm', 'fore'); shines = lambda b: b[:2] == 'G_'
def two(H, A, l1, l2, pole, t0, s0, rest):
    """Two bones from H to A: how each is turned, and where the joint between them is."""
    d = A - H; D = np.linalg.norm(d); d = d / D; D = max(min(D, (l1 + l2) * .9985), abs(l1 - l2) * 1.02); A = H + d * D; k = (l1 * l1 + D * D - l2 * l2) / (2 * l1 * D); pp = pole - d * pole.dot(d); pp = pp / np.linalg.norm(pp)
    Q = H + d * l1 * k + pp * l1 * math.sqrt(max(0, 1 - k * k)); return frame(Q - H, pole) @ frame(t0, rest).T, frame(A - Q, pole) @ frame(s0, rest).T, Q, A
def solve(p):
    W, size, hip = {}, {}, J['hips']; W['hips'] = (p.get('rot', E3), hip + V(*p.get('hip', (0, 0, 0)))); R0, at0 = W['hips']; fire = p.get('fire', 1)
    def fk(b):
        R, at = W[JOINT[b][0]]; W[b] = (R @ p.get(b, E3), at + R @ (J[b] - J[JOINT[b][0]] + V(*p.get(b + '.at', (0, 0, 0)))))
        if shines(b): gun = b.startswith('G_gun') or b == 'G_cut'; size[b] = min(1.3 if gun or b + '.s' in p else 1.06, max(.001, p.get(b + '.s', fire if gun else p.get('glow', 1))))
    for b in ORDER:
        if b == 'hips' or SUIT and (b[:-1] in LEG + ARM + ('hand',) or b == 'gun' or b.startswith('G_gun')): continue
        fk(b)
    if SUIT:
        if 'gun' in J: g, Rg = p['gun']; Rg = R0 @ Rg; W['gun'] = (Rg, at0 + R0 @ (V(*g) - hip))
        for s, o in (('L', 1), ('R', -1)):
            a, f = 'arm' + s, 'fore' + s; R, at = W['chest']; H = at + R @ (J[a] - J['chest'] + V(*p.get(a + '.at', (0, 0, 0)))); t0, s0 = J[f] - J[a], V(0, -.28, 0); h = p.get('hand' + s); Rh = None
            if h is not None: Q = at0 + R0 @ (V(*h[0]) - hip); Rh = R0 @ h[1] if len(h) > 1 else None
            else: Rg, ag = W['gun']; Q = ag + Rg @ (J['hand' + s] - J['gun'])
            if Rh is None and 'gun' in J: Rh = W['gun'][0] if h is None else None
            el = V(*p.get('elbow' + s, (.55 * o, -1, -.35))); A1, F1, K1, end = two(H, Q, np.linalg.norm(t0), .28, R0 @ el, t0, s0, V(0, 0, -1.)); W[a] = (A1, H); W[f] = (F1, K1)
            if 'hand' + s in J: W['hand' + s] = (F1 @ rx(-pi / 2) if Rh is None else Rh, Q if h is None else end)
        for b in ORDER:
            if b.startswith('G_gun'): fk(b)
        for s, o in (('L', 1), ('R', -1)):
            x, y, z, pitch, yaw = p['foot' + s]; H = at0 + R0 @ (J['thigh' + s] - hip); t0, s0 = J['shin' + s] - J['thigh' + s], J['foot' + s] - J['shin' + s]; pole = V(*p['pole' + s]) if 'pole' + s in p else ry(yaw * .7) @ V(.10 * o, 0, 1)
            A1, F1, K1, end = two(H, V(x, y, z), np.linalg.norm(t0), np.linalg.norm(s0), pole, t0, s0, V(0, 0, 1.)); W['thigh' + s] = (A1, H); W['shin' + s] = (F1, K1); W['foot' + s] = (ry(yaw) @ rx(pitch), end)
    return W, size
def lowest(W): return min((pts - J[b]).dot(W[b][0].T)[:, 1].min() + W[b][1][1] for b, pts in PTS)
def lift(p, dy): q = {**p}; h = q.get('hip', (0, 0, 0)); q['hip'] = (h[0], h[1] + dy, h[2]); [q.__setitem__(f, (q[f][0], q[f][1] + dy, *q[f][2:])) for f in ('footL', 'footR') if f in q]; return q
CM = Matrix(((1, 0, 0), (0, 0, -1), (0, 1, 0))); arm.animation_data_create(); REST = {b.name: b.matrix_local.copy() for b in arm.data.bones}
for b in arm.pose.bones: b.rotation_mode = 'QUATERNION'
def clip(name, dur, fn, ground=None):
    """Write a move: fn(seconds) gives the pose. ground = from when on it may not sink into the ground (falls)."""
    n = round(dur * FPS) + 1; act = bpy.data.actions.new(name); arm.animation_data.action = act; last = {}
    for f in range(n):
        t = f / FPS; p = fn(t); W, size = solve(p)
        if ground is not None and t >= ground: low = lowest(W); W, size = solve(lift(p, -low if t > ground + .25 else max(0, -low)))
        arm_m = {}
        for b in ORDER:
            R, at = W[b]; m = (CM @ Matrix(R.tolist()) @ CM.transposed()).to_4x4() @ REST[b].to_3x3().to_4x4(); m.translation = B3(at); par = JOINT[b][0]; arm_m[b] = m
            basis = REST[b].inverted() @ m if par is None else (arm_m[par] @ REST[par].inverted() @ REST[b]).inverted() @ m
            pb = arm.pose.bones[b]; q = basis.to_quaternion(); q = -q if b in last and last[b].dot(q) < 0 else q; last[b] = q; pb.location = basis.translation; pb.rotation_quaternion = q; k = size.get(b, 1); pb.scale = (k, k, k)
            for c in ('location', 'rotation_quaternion') + (('scale',) if shines(b) else ()): pb.keyframe_insert(c, frame=f)
    tr = arm.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, 0, act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]
    st.name = name; tr.mute = True; arm.animation_data.action = None; print('CLIP', name, n)
def mixR(a, b, k): qa, qb = Matrix(a.tolist()).to_quaternion(), Matrix(b.tolist()).to_quaternion(); return np.array(qa.slerp(qb, k).to_matrix())
def blend(a, b, k):
    if a is None or b is None: return a if b is None else b
    if isinstance(a, np.ndarray) and a.shape == (3, 3): return mixR(a, b, k)
    if isinstance(a, tuple) and len(a) == 2 and isinstance(a[1], np.ndarray): return (V(*a[0]) * (1 - k) + V(*b[0]) * k, mixR(a[1], b[1], k))
    if isinstance(a, (tuple, np.ndarray)) and not isinstance(a[0], (tuple, np.ndarray)): return tuple(V(*a) * (1 - k) + V(*b) * k)
    return a * (1 - k) + b * k if not isinstance(a, tuple) else a
def key(L):
    """Poses at moments, with a run-up between them: [(second, pose, ease)]. ease 'in' = falling (faster and faster), 'out' = coming to rest."""
    names = {n for _, p, *_ in L for n in p}; rest = lambda n: None if SUIT and n in ('gun', 'handL', 'handR') else E3 if n in J or n == 'rot' else (0, 0, 0) if n == 'hip' or n.endswith('.at') else (.1, 0, 1) if n == 'poleL' else (-.1, 0, 1) if n == 'poleR' else 1 if n in ('glow', 'fire') or n.endswith('.s') else None
    L = [(t, {n: p.get(n, rest(n)) for n in names}, *e) for t, p, *e in L]
    def at(t):
        i = max(0, min(len(L) - 2, sum(t >= k[0] for k in L) - 1)); a, b = L[i], L[i + 1]; k = min(1, max(0, (t - a[0]) / (b[0] - a[0]))); k = k * k if len(b) > 2 and b[2] == 'in' else 1 - (1 - k) ** 2 if len(b) > 2 and b[2] == 'out' else k * k * (3 - 2 * k)
        return {n: v for n in names for v in [blend(a[1][n], b[1][n], k)] if v is not None}
    return at
breath = lambda t, T: sin(t / T * 2 * pi); CLIPS = []

# ---------- the moves of a suit ----------
if SUIT:
    SCO, CAP = WHAT == 'scorcher', WHAT == 'captain'
    STAND = {'footL': (.205, .135, .05, 0, .14), 'footR': (-.215, .135, -.07, 0, -.24)}; WIDE = {'footL': (.225, .135, .19, 0, .10), 'footR': (-.235, .135, -.17, 0, -.50)}
    if SCO: # his fists are burners: held low when he walks, forward when he fights
        LOW = {'handL': ((.44, .92, .20),), 'handR': ((-.44, .92, .20),)}; AIM = {'chest': rx(.06), 'handL': ((.35, 1.17, .33),), 'handR': ((-.35, 1.17, .33),), 'elbowL': (.6, -1, -.5), 'elbowR': (-.6, -1, -.5)}
    else:
        LOW = {'gun': (V(-.13, 1.07, .27), ry(1.02) @ rx(.42)), 'chest': ry(-.16) @ rx(.04), 'elbowL': (.7, -1, -.2), 'elbowR': (-.8, -1, -.45)}; AIM = {'gun': (V(-.13, 1.305, .24), E3), 'chest': ry(-.52) @ rx(.07), 'head': ry(.42) @ rx(-.02), 'padL': rz(-.10) @ rx(-.22), 'padR': rz(.16) @ rx(-.10), 'armL.at': (0, .0, .03), 'elbowL': (.35, -1, .1), 'elbowR': (-1, -.75, -.3)}
    def shift(p, dy=0, dz=0, tilt=0, side=0): # the weapon (or both burners) moved a little
        q = {**p}
        if 'gun' in p: g, R = p['gun']; q['gun'] = (g + V(side, dy, dz), R @ rx(tilt))
        else:
            for h, s in (('handL', 1), ('handR', -1)): c = V(*p[h][0]); q[h] = (tuple(c + V(side, dy + tilt * -.1, dz)),)
        return q
    def idle(t):
        b = breath(t, 4); lk = .42 * (S01(.6, 1.0, t) - S01(1.9, 2.3, t)) - .34 * (S01(2.6, 3.0, t) - S01(3.4, 3.9, t)); c = LOW.get('chest', E3)
        return {**shift(LOW, .008 * b), **STAND, 'hip': (.012, -.028 + .005 * b, 0), 'chest': c @ rx(-.018 * b), 'head': ry(lk) @ rx(.02), 'padL': rz(.03 * b), 'padR': rz(-.03 * b), 'glow': 1 + .05 * b}
    def guard(t):
        b = breath(t, 2); return {**shift(AIM, .006 * b), **WIDE, 'hip': (-.01, -.075 + .007 * b, 0), 'rot': rx(.05), 'fire': 1.05 + .06 * b, 'glow': 1 + .04 * b}
    def stride(T, S, duty, up, lean, bob, low, sway_, swing, carry):
        def leg(u, side):
            u %= 1; span = S * duty; x = (.165 if S > 1.6 else .185) * side
            if u < duty: k = u / duty; z = span / 2 - S * u; pitch = -.26 * (1 - S01(0, .18, k)) + .70 * S01(.62, 1, k)
            else: k = (u - duty) / (1 - duty); e = k * k * (3 - 2 * k) * .75 + k * .25; z = -span / 2 + span * e; pitch = .70 * (1 - S01(0, .5, k)) - .26 * S01(.5, .95, k)
            y = .135 + .20 * sin(max(0, pitch)) + .13 * sin(max(0, -pitch)) + (up * sin(pi * min(1, (u - duty) / (1 - duty) * 1.04)) ** .9 if u >= duty else 0); return (x, y, z - .02, pitch, .10 * side)
        def at(t):
            u = t / T % 1; c, w = cos(2 * pi * u), 4 * pi * u; hit = (2 * u - .02) % 1; thud = math.exp(-hit * 8) * sin(min(1, hit * 5) * pi) if hit < .9 else 0; sway = cos(2 * pi * (u - duty / 2)); p = shift(carry, -.012 * cos(w - 1.1) - .010 * thud, 0, .03 * cos(w - .8), .018 * sway); base = carry.get('chest', E3)
            q = {**p, 'footL': leg(u, 1), 'footR': leg(u + .5, -1), 'hip': (sway_ * sway, low - bob * cos(w - .7) - .016 * thud, 0), 'rot': ry(-.16 * c) @ rz(-.04 * sway) @ rx(lean * .5), 'spine': rx(lean * .3), 'chest': ry(swing * cos(2 * pi * (u - .04))) @ rz(.04 * sway) @ rx(lean * .3) @ base, 'head': ry(.10 if 'gun' in carry else 0) @ rx(-lean * .75), 'padL': rz(.05 * thud), 'padR': rz(-.05 * thud)}
            if SCO: # his arms swing against his legs
                for h, s in (('handL', 1), ('handR', -1)): a = -s * cos(2 * pi * (u - .05)) * swing * 1.1; q[h] = ((.45 * s, .94 + abs(a) * .10, .13 - a * -.9),)
            return q
        return at
    WALK, RUN = stride(1.0, 1.35, .60, .10, .10, .018, -.045, .035, .12, LOW), stride(.62, 1.95, .44, .20, .30, .035, -.10, .02, .20, LOW)
    def shot(t):
        g = guard(t); T0 = (.30, .375, .45)
        if SCO: on = S01(.18, .30, t) * (1 - S01(.72, .85, t)); j = sin(t * 71) * .006 * on; return {**shift(g, j, .06 * on), 'hip': (0, -.075 - .025 * on, .02 * on), 'rot': rx(.05 + .05 * on), 'fire': 1 + 1.3 * on + 12 * j}
        k = sum(math.exp(-(t - a) * 19) for a in T0 if t >= a) ; w = S01(.05, .28, t) * (1 - S01(.6, .9, t)); fl = max([math.exp(-(t - a) * 26) for a in T0 if t >= a], default=0)
        return {**shift(g, .010 * k, -.045 * min(1.3, k), -.035 * k), 'chest': g['chest'] @ rx(-.04 * k + .03 * w), 'hip': (-.01, -.075 - .015 * w, -.018 * min(1.3, k)), 'head': g['head'] @ rx(.05 * w), 'fire': 1 + .8 * fl}
    def hurt(t):
        g = guard(t); k = min(1, t / .05) * math.exp(-max(0, t - .05) * 7); s = math.exp(-t * 6) * sin(t * 19); return {**shift(g, -.05 * k, -.03 * k, .28 * k), 'hip': (-.01, -.075 - .04 * k, -.06 * k), 'rot': rx(.05 - .16 * k) @ rz(.04 * s), 'chest': g.get('chest', E3) @ rx(-.18 * k) @ ry(-.16 * k), 'head': g.get('head', E3) @ rx(-.25 * k), 'glow': 1 + .4 * k}
    G0 = guard(0); BACK = {'footL': (.24, .13, .60, -.9, .25), 'footR': (-.24, .13, .42, -.7, -.35), 'poleL': (.25, 1, .1), 'poleR': (-.3, 1, .1)}
    arms = {'handL': ((.62, 1.25, -.12),), 'handR': ((-.60, 1.22, -.16),)} if SCO else {'gun': (V(-.42, 1.28, .10), ry(-.5) @ rx(-.5)), 'handL': ((.62, 1.28, -.10),)}; down = {'handL': ((.66, 1.15, -.10),), 'handR': ((-.66, 1.10, -.08),)} if SCO else {'gun': (V(-.52, 1.02, -.06), rx(1.42) @ ry(-.25)), 'handL': ((.66, 1.18, -.10),)}
    fall = key([(0, G0), (.14, {**G0, 'hip': (0, -.06, -.12), 'rot': rx(-.24), 'chest': rx(-.26), 'head': rx(-.35), **arms, 'glow': 1.5}, 'out'), (.40, {**G0, 'footL': (.20, .16, .30, -.35, .1), 'footR': (-.22, .135, -.34, 0, -.4), 'hip': (0, -.26, -.30), 'rot': rx(-.55), 'chest': rx(-.16), 'head': rx(.10), **arms, 'glow': .8}),
        (.74, {**BACK, 'hip': (0, -.70, -.42), 'rot': rx(-1.42), 'chest': rx(-.03), 'head': rx(.30), **arms, 'glow': .5}, 'in'), (.86, {**BACK, 'hip': (0, -.66, -.44), 'rot': rx(-1.38), 'chest': rx(.10), 'head': rx(.34), **down, 'glow': .9}, 'out'), (1.05, {**BACK, 'hip': (0, -.70, -.44), 'rot': rx(-1.48), 'chest': rx(0), 'head': ry(.3) @ rx(.10), **down, 'glow': .12}, 'in'),
        (1.5, {**BACK, 'footL': (.27, .10, .66, -1.25, .5), 'hip': (0, -.70, -.44), 'rot': rx(-1.50), 'head': ry(.55) @ rx(.04), **down, 'glow': .001, 'fire': .001}), (2.0, {**BACK, 'footL': (.27, .10, .66, -1.25, .5), 'hip': (0, -.70, -.44), 'rot': rx(-1.50), 'head': ry(.60) @ rx(.04), **down, 'glow': .001, 'fire': .001})])
    CLIPS = [('Idle', 4, idle), ('Guard', 2, guard), ('Walk', 1.0, WALK), ('Run', .62, RUN), ('Shoot', 1.0, shot), ('Hurt', .5, hurt), ('DeathFall', 2.0, fall, .60)]
    if CAP:
        one = {'gun': (V(-.36, .98, .12), ry(-.12) @ rx(.95)), 'chest': E3, 'head': E3, 'elbowR': (-.6, -.6, -.8)}
        def rocket(t): g = guard(t); w = S01(0, .26, t) * (1 - S01(.75, 1, t)); k = math.exp(-(t - .30) * 7) if t > .30 else 0; return {**shift(g, -.10 * w, -.02 * w, .30 * w), 'hip': (-.01, -.075 - .10 * w - .02 * k, -.05 * k), 'rot': rx(.05 + .10 * w - .22 * k), 'chest': mixR(g['chest'], rx(.16), w) @ rz(.12 * k), 'head': mixR(g['head'], rx(-.12), w), 'padL': rz(-.10 * w) @ rx(-.30 * k)}
        stasis = key([(0, G0), (.26, {**G0, **one, 'hip': (0, -.15, .02), 'rot': rx(.22), 'handL': ((.30, 1.20, .30),), 'glow': 1.3}), (.40, {**G0, **one, 'hip': (0, -.02, 0), 'rot': rx(-.08), 'chest': rx(-.12), 'handL': ((.42, 1.90, .10),), 'glow': 1.9}, 'out'), (.95, {**G0, **one, 'hip': (0, -.03, 0), 'rot': rx(-.06), 'chest': rx(-.10), 'handL': ((.42, 1.88, .12),), 'glow': 1.4}), (1.2, {**G0, 'handL': (V(-.13, 1.28, .46),)})])
        point = key([(0, G0), (.34, {**G0, **one, 'hip': (0, -.05, 0), 'chest': ry(-.18) @ rx(-.05), 'handL': ((.22, 1.62, .18),), 'glow': 1.2}), (.50, {**G0, **one, 'hip': (0, -.07, .03), 'chest': ry(-.42) @ rx(.04), 'handL': ((.12, 1.36, .62),), 'elbowL': (.6, -1, 0), 'glow': 1.6}, 'out'), (1.05, {**G0, **one, 'hip': (0, -.07, .03), 'chest': ry(-.40) @ rx(.04), 'handL': ((.12, 1.35, .62),), 'elbowL': (.6, -1, 0), 'glow': 1.3}), (1.3, {**G0, 'handL': (V(-.13, 1.28, .46),)})])
        CLIPS += [('Rocket', 1.0, rocket), ('Stasis', 1.2, stasis), ('Point', 1.3, point)]
    tip = V(0, 1.212, .90 + .635 * (1.12 if CAP else 1)) if not SCO else V(-.41, .76, 0); MUZ = ('gun' if not SCO else 'foreR', tip)

# ---------- the moves of the machines ----------
elif WHAT == 'miner':
    ARMS = {'armL': rz(.05), 'armR': rz(-.05), 'foreL': rx(.10), 'foreR': rx(.10)}; NO = {'G_ore.s': .001}
    def still(t, T=4): b = breath(t, T); lk = .5 * (S01(.7, 1.0, t) - S01(1.7, 2.1, t)) - .45 * (S01(2.4, 2.7, t) - S01(3.3, 3.8, t)); return {**ARMS, **NO, 'hip': (0, .03 * b, 0), 'rot': rz(.03 * breath(t + .6, T)), 'eye': ry(lk), 'foreL': rx(.10 + .08 * b), 'foreR': rx(.10 - .06 * b), 'fire': .6, 'G_jet.s': 1 + .08 * breath(t, .5)}
    def fly(t, ore=False): b = breath(t, 1); return {**({} if ore else NO), 'hip': (0, .022 * b, 0), 'rot': rx(.20 if not ore else .10) @ rz(.025 * breath(t + .2, 1)), 'eye': rx(-.16), 'armL': rx(.55 + .05 * b), 'armR': rx(.55 - .05 * b), 'foreL': rx(.35), 'foreR': rx(.35), 'fire': .5, 'G_jet.s': 1.25 + .15 * breath(t, .25), 'G_ore.s': 1 if ore else .001}
    def mine(t): b, j = breath(t, 1.2), sin(t * 2 * pi / 1.2 * 9); return {**NO, 'hip': (.03 * b, .014 * breath(t, .6), .008 * j), 'rot': rx(.12) @ ry(.05 * b), 'eye': rx(.10), 'armR': rx(-.15 + .02 * j) @ ry(.12 + .16 * b), 'foreR': rx(.10 + .10 * breath(t + .3, 1.2)), 'armL': rx(-.10 + .08 * b) @ ry(-.30), 'foreL': rx(.10 - .12 * b), 'fire': 1.6 + .4 * j, 'G_eye.s': 1.05 + .04 * j, 'G_jet.s': 1 + .06 * j}
    def strike(t): k = S01(0, .24, t) if t < .25 else 1 - S01(.32, .75, t); return {**still(0), 'rot': rx(.30 * k), 'hip': (0, 0, .22 * k), 'armR': rz(-.05) @ rx(-.35 * k), 'foreR': rx(.10 - .10 * k), 'armL': rx(-.35 * k), 'fire': .6 + 1.4 * k}
    def hurt(t): k = math.exp(-t * 6); return {**still(0), 'rot': rx(-.30 * k * cos(t * 14)) @ rz(.35 * k * sin(t * 17)), 'hip': (0, -.05 * k, -.08 * k), 'glow': 1 - .5 * k}
    end = {**NO, 'hip': (.02, -.18, 0), 'rot': rz(.62) @ rx(.30), 'eye': rx(.35), 'armL': rz(1.5) @ rx(-.3), 'armR': rz(-1.5) @ rx(-.2), 'foreL': rx(-.3), 'foreR': rx(-.4)}
    dead = key([(0, still(0)), (.20, {**still(0), 'hip': (0, .10, -.10), 'rot': rx(-.4) @ rz(-.5) @ ry(.8), 'glow': 1.6}, 'out'), (.48, {**end, 'rot': rz(.55) @ rx(.25) @ ry(.3), 'glow': .7, 'fire': .1}, 'in'), (.62, {**end, 'hip': (.02, -.10, 0), 'rot': rz(.45) @ rx(.2), 'glow': .2, 'fire': .001}, 'out'), (.85, {**end, 'glow': .001, 'fire': .001}, 'in'), (1.4, {**end, 'glow': .001, 'fire': .001})])
    CLIPS = [('Idle', 4, still), ('Fly', 1, fly), ('Haul', 1, lambda t: fly(t, True)), ('Mine', 1.2, mine), ('Strike', .8, strike), ('Hurt', .5, hurt), ('Death', 1.4, dead, .40)]; MUZ = ('foreR', V(-.44, .40, .72))
elif WHAT == 'skimmer':
    def still(t, T=4): b = breath(t, T); return {'rot': rx(.012 * breath(t + 1, T)) @ rz(.025 * b), 'hip': (0, .02 * breath(t + .5, T / 2), 0), 'rider': rx(-.10 + .02 * b), 'head': ry(.45 * (S01(.8, 1.1, t) - S01(1.8, 2.2, t)) - .4 * (S01(2.5, 2.8, t) - S01(3.4, 3.8, t))) @ rx(-.30), 'G_jet.s': .8 + .05 * breath(t, .5)}
    def fly(t): b = breath(t, 1); return {'rot': rx(.055 + .010 * breath(t, .5)) @ rz(.035 * b), 'hip': (.015 * b, .012 * breath(t + .1, .5), 0), 'rider': rx(.10 + .02 * breath(t + .1, .5)) @ rz(-.05 * b), 'head': rx(-.62), 'G_jet.s': 1.25 + .12 * breath(t, .25), 'G_under.s': 1.0}
    def shot(t): s = still(0); k = sum(math.exp(-(t - a) * 18) for a in (.10, .19) if t >= a); return {**s, 'rot': rx(-.030 * k) @ s['rot'], 'hip': (0, 0, -.03 * k), 'gun.at': (0, 0, -.07 * k), 'rider': rx(.04 - .06 * k), 'head': rx(-.48), 'fire': 1 + .7 * k}
    def hurt(t): s = still(0); k = math.exp(-t * 6); return {**s, 'rot': rz(.22 * k * sin(t * 16 + .8)) @ rx(-.10 * k), 'rider': rx(-.25 * k) @ rz(.2 * k), 'glow': 1 - .4 * k}
    end = {'rot': rz(.55) @ ry(.35) @ rx(.10), 'hip': (0, -.22, 0), 'rider': rz(.25) @ rx(.45), 'head': rx(.30) @ rz(.3)}
    dead = key([(0, still(0)), (.18, {'rot': rx(-.25) @ rz(-.35), 'hip': (0, .14, -.1), 'rider': rx(-.35), 'head': rx(-.4), 'glow': 1.7}, 'out'), (.50, {**end, 'rot': rz(.45) @ ry(.25) @ rx(.28), 'glow': .8}, 'in'), (.68, {**end, 'rot': rz(.40) @ ry(.32) @ rx(.02), 'glow': .25, 'fire': .1}, 'out'), (.95, {**end, 'glow': .001, 'fire': .001}, 'in'), (1.6, {**end, 'glow': .001, 'fire': .001})])
    CLIPS = [('Idle', 4, still), ('Fly', 1, fly), ('Shoot', .9, shot), ('Hurt', .5, hurt), ('Death', 1.6, dead, .42)]; MUZ = ('gun', V(-.33, .30, 1.515))
elif WHAT == 'hovertank':
    def still(t, T=4): b = breath(t, T); return {'rot': rx(.008 * breath(t + 1, T)) @ rz(.010 * b), 'hip': (0, .018 * breath(t + .5, T), 0), 'turret': ry(.16 * (S01(.6, 1.4, t) - S01(1.9, 2.5, t)) - .12 * (S01(2.6, 3.1, t) - S01(3.3, 3.9, t))), 'gun': rx(.02 * b)}
    def fly(t): b = breath(t, 1.2); return {'rot': rx(.030 + .008 * b) @ rz(.012 * breath(t + .3, 1.2)), 'hip': (0, .015 * breath(t, .6), 0), 'gun': rx(-.03 - .01 * b), 'G_back.s': 1.3 + .1 * breath(t, .3), 'G_under.s': 1.0}
    def shot(t): w = S01(0, .09, t); k = t - .10; r = 0 if k < 0 else math.exp(-k * 4.2); q = 0 if k < 0 else math.exp(-k * 3.4) * cos(k * 9); return {'rot': rx(-.075 * q), 'hip': (0, -.02 * r, -.13 * r), 'gun.at': (0, 0, -.42 * r * min(1, max(0, k) / .03)), 'gun': rx(-.02 * r), 'turret': rx(-.015 * q), 'fire': 1 + .6 * w * (1 if k < 0 else r)}
    def hurt(t): k = math.exp(-t * 7); return {**still(0), 'rot': rz(.05 * k * sin(t * 20 + .9)) @ rx(-.04 * k), 'glow': 1 - .3 * k}
    end = {'rot': rz(-.12) @ rx(.10), 'hip': (0, -.10, 0), 'turret': ry(.55) @ rz(.16), 'turret.at': (.10, -.02, 0), 'gun': rx(.26)}
    dead = key([(0, still(0)), (.16, {'rot': rx(-.14) @ rz(.10), 'hip': (0, .10, 0), 'turret': ry(.15) @ rz(-.2), 'turret.at': (0, .28, 0), 'glow': 1.8}, 'out'), (.46, {**end, 'rot': rz(-.15) @ rx(.05), 'glow': .8}, 'in'), (.60, {**end, 'rot': rz(-.06) @ rx(.05), 'glow': .3, 'fire': .1}, 'out'), (.90, {**end, 'glow': .001, 'fire': .001}, 'in'), (1.5, {**end, 'glow': .001, 'fire': .001})])
    CLIPS = [('Idle', 4, still), ('Fly', 1.2, fly), ('Shoot', 1.2, shot), ('Hurt', .5, hurt), ('Death', 1.5, dead, .40)]; MUZ = ('gun', V(0, 1.30, 2.20))
else: # gunship: six blades, so a sixth of a turn looks like none at all: twelve turns of a sixth every second
    FAN = lambda t: {'fanL': ry(t * 4 * pi), 'fanR': ry(-t * 4 * pi)}
    def still(t, T=2): b = breath(t, T); return {**FAN(t), 'rot': rx(.025 * breath(t + .4, T)) @ rz(.04 * b), 'hip': (.03 * b, .06 * breath(t + .2, T), 0), 'gun': ry(.3 * b)}
    def fly(t): b = breath(t, 1); return {**FAN(t), 'rot': rx(.17 + .012 * breath(t, .5)) @ rz(.03 * b), 'hip': (0, .03 * b, 0), 'gun': rx(-.12), 'G_jet.s': 1.4 + .12 * breath(t, .25)}
    def shot(t): s = still(0); k = math.exp(-(t - .10) * 6) if t >= .10 else 0; return {**s, **FAN(t), 'rot': rx(.08 * S01(0, .1, t) * (1 - S01(.5, .9, t)) - .09 * k), 'hip': (0, 0, -.12 * k), 'fire': 1 + k}
    def hurt(t): k = math.exp(-t * 6); return {**still(0), **FAN(t), 'rot': rz(.25 * k * sin(t * 15 + .6)) @ rx(-.12 * k), 'glow': 1 - .4 * k}
    end = {'rot': rz(.20) @ ry(.5) @ rx(.16), 'hip': (0, -.20, 0), 'gun': rx(.4), 'fanL': rz(.2) @ ry(1), 'fanR': rz(.35) @ ry(.4)}
    dead = key([(0, still(0)), (.25, {**still(0), 'rot': rx(-.2) @ rz(-.6), 'fanL': ry(2), 'fanR': ry(-1), 'glow': 1.8}, 'out'), (.62, {**end, 'rot': rz(.8) @ ry(.3) @ rx(.45), 'glow': 1.2}, 'in'), (.80, {**end, 'rot': rz(.30) @ ry(.45) @ rx(.10), 'glow': .4, 'fire': .1}, 'out'), (1.10, {**end, 'glow': .001, 'fire': .001}, 'in'), (1.7, {**end, 'glow': .001, 'fire': .001})])
    CLIPS = [('Idle', 2, still), ('Fly', 1, fly), ('Shoot', .9, shot), ('Hurt', .5, hurt), ('Death', 1.7, dead, .55)]; MUZ = ('hips', V(-.60, .36, .355))
for c in CLIPS: clip(*c)
W = solve(guard(0) if SUIT else still(0))[0][MUZ[0]]; print('MUZZLE', WHAT, '(left, up, ahead):', np.round(W[1] + W[0] @ (MUZ[1] - J[MUZ[0]]), 3))

if opt('--clips'):  # pictures of the moves
    d = opt('--clips'); ready = False; n8 = lambda T: [i * T / 6 for i in range(6)]; WANT = {'Idle': [0], 'Guard': [0], 'Walk': n8(1.0), 'Run': n8(.62), 'Fly': [0], 'Haul': [0], 'Mine': [0, .4, .8], 'Shoot': [0, .12, .32, .5], 'Hurt': [.06], 'DeathFall': [.14, .4, .7, .86, 1.05, 2], 'Death': [.18, .48, .62, 1.4], 'Rocket': [.28, .36], 'Stasis': [.26, .42], 'Point': [.34, .6], 'Strike': [.25]}
    for n, T, *_ in CLIPS:
        arm.animation_data.action = bpy.data.actions[n]; sl = bpy.data.actions[n].slots
        if hasattr(arm.animation_data, 'action_slot') and sl: arm.animation_data.action_slot = sl[0]
        for i, t in enumerate(WANT.get(n, [0])):
            sc.frame_set(round(t * FPS))
            if not ready: MG.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (*COL['glow'], 1); MG.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = 4; pictures(d, None, 'x', ((48, 12),), 300, BIG[0], BIG[1] * 1.08); sc.cycles.samples = 12; ready = True
            sc.render.filepath = f'{d}/{WHAT}_{n}_{i}.png'; bpy.ops.render.render(write_still=True)
    arm.animation_data.action = None
for o in list(bpy.data.objects):
    if o not in (arm, BODY, GLOW): bpy.data.objects.remove(o)
for tr in arm.animation_data.nla_tracks: tr.mute = False
only(BODY, GLOW, arm)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='NLA_TRACKS', export_image_format='WEBP', export_image_quality=86, export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_yup=True, export_tangents=False, export_def_bones=False)
print('WROTE', OUT, os.path.getsize(OUT) // 1024, 'KB', sum(tris(o) for o in (BODY, GLOW)), 'triangles')
