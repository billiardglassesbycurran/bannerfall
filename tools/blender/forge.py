"""The forge: what tools/blender/skyborn.py (soldiers, robots, machines) and skybase.py (buildings) share. The method is that of ironclad.py: solids put
together from code, worked surfaces, rivets and worn edges baked into pictures from a finer model. All of it is made here (our own design, CC0).

Written in the game's own space (x = to his left, y = up, z = ahead, metres) and turned into Blender's at the end. K = how big the thing is compared with a
man (rivets, bevels and scratches grow with it); set it with scale_to() before anything is made.
"""
import bpy, bmesh, math, os, random, sys
import numpy as np
from mathutils import Matrix, Quaternion, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
B3 = lambda p: (p[0], -p[2], p[1])  # game → Blender
K, MUD, TILE = 1, .5, 0  # TILE: large faces of the fine model are laid out in plates about this long (0 = one plate for each face)
def scale_to(k, mud=.5, tile=0): global K, MUD, TILE; K, MUD, TILE = k, mud, tile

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


# ---------- into Blender ----------
COL = {'white': (.50, .52, .54), 'amber': (.62, .20, .02), 'steel': (.060, .070, .084), 'plate': (.150, .165, .185), 'gilt': (.56, .34, .11), 'team': (.60, .02, .52), 'rubber': (.018, .019, .022), 'dark': (.036, .040, .047), 'bore': (.006, .006, .007), 'glow': (.10, .75, 1.)}
ROUGH = {'white': (.40, .15), 'amber': (.45, .1), 'steel': (.42, .85), 'plate': (.34, .9), 'gilt': (.34, .95), 'team': (.42, .25), 'rubber': (.8, 0), 'dark': (.55, .6), 'bore': (.9, 0), 'glow': (1, 0)}
MAT = {}
def nodes(m, kind):
    """The painted look of a material. kind: what the bake wants to see (col = colours, mr = roughness and metal, nor = rounded edges)."""
    m.use_nodes = True; T = m.node_tree; T.nodes.clear(); N = lambda t, **k: [setattr(n, a, v) for n in [T.nodes.new(t)] for a, v in k.items()] and T.nodes[-1] or T.nodes[-1]; L = lambda a, b: T.links.new(a, b)
    key = m['key']; out = T.nodes.new('ShaderNodeOutputMaterial'); geo = T.nodes.new('ShaderNodeNewGeometry'); bev = T.nodes.new('ShaderNodeBevel'); bev.samples = 8; bev.inputs['Radius'].default_value = .011 * K
    if kind == 'nor': p = T.nodes.new('ShaderNodeBsdfDiffuse'); L(bev.outputs[0], p.inputs['Normal']); L(p.outputs[0], out.inputs[0]); return
    dot = T.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L(bev.outputs[0], dot.inputs[0]); L(geo.outputs['Normal'], dot.inputs[1])
    edge = T.nodes.new('ShaderNodeMapRange'); edge.inputs[1].default_value = .995; edge.inputs[2].default_value = .90; L(dot.outputs['Value'], edge.inputs[0])  # 1 on the edges
    n1 = T.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 9 / K; n1.inputs['Detail'].default_value = 6; n1.inputs['Roughness'].default_value = .65; L(geo.outputs['Position'], n1.inputs['Vector'])
    n2 = T.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = 46 / K; n2.inputs['Detail'].default_value = 4; L(geo.outputs['Position'], n2.inputs['Vector'])
    math_ = lambda op, a, b: [setattr(n, 'operation', op) or [L(v, n.inputs[i]) if hasattr(v, 'links') else setattr(n.inputs[i], 'default_value', v) for i, v in enumerate((a, b))] and n for n in [T.nodes.new('ShaderNodeMath')]][0].outputs[0]
    wearN = T.nodes.new('ShaderNodeMapRange'); wearN.inputs[1].default_value = .42; wearN.inputs[2].default_value = .60; L(n1.outputs[0], wearN.inputs[0]); wear = math_('MULTIPLY', edge.outputs[0], wearN.outputs[0])
    scr = T.nodes.new('ShaderNodeMapRange'); scr.inputs[1].default_value = .66; scr.inputs[2].default_value = .72; L(n2.outputs[0], scr.inputs[0])  # small knocks
    hard = key in ('steel', 'plate', 'gilt', 'team', 'dark', 'white', 'amber'); em = T.nodes.new('ShaderNodeEmission'); L(em.outputs[0], out.inputs[0])
    if kind == 'mr':
        r, mt = ROUGH[key]; c = T.nodes.new('ShaderNodeCombineColor'); L(math_('ADD', r - (.02 if hard else 0), math_('ADD', math_('MULTIPLY', n1.outputs[0], .26 if hard else 0), math_('MULTIPLY', wear, -.16 if hard else 0))), c.inputs[1]); L(math_('MAXIMUM', mt, math_('MULTIPLY', wear, .8 if key in ('team', 'white', 'amber') else 0)), c.inputs[2]); L(c.outputs[0], em.inputs[0]); return
    base = np.array(COL[key])
    mix = lambda f, a, b: mixer(T, L, f, a, b)
    c = mix(n1.outputs[0], tuple(base * .74), tuple(np.minimum(1, base * 1.28)))
    if hard:
        bright = (.86, .66, .32) if key == 'gilt' else (.17, .18, .20) if key == 'white' else (.50, .53, .57); c = mix(math_('MULTIPLY', wear, .85 if key != 'dark' else .4), c, bright); c = mix(math_('MULTIPLY', scr.outputs[0], .35), c, bright if key not in ('team', 'white') else tuple(base * .4))
        run = T.nodes.new('ShaderNodeTexNoise'); run.inputs['Detail'].default_value = 5; sc3 = T.nodes.new('ShaderNodeVectorMath'); sc3.operation = 'MULTIPLY'; sc3.inputs[1].default_value = (30 / K, 30 / K, 2.6 / K); L(geo.outputs['Position'], sc3.inputs[0]); L(sc3.outputs[0], run.inputs['Vector'])
        wet = T.nodes.new('ShaderNodeMapRange'); wet.inputs[1].default_value = .50; wet.inputs[2].default_value = .68; L(run.outputs[0], wet.inputs[0]); c = mix(math_('MULTIPLY', wet.outputs[0], .55 if key != 'white' else .34), c, tuple(base * .42))  # soot and rain have run down the plates
        sep = T.nodes.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0]); low = T.nodes.new('ShaderNodeMapRange'); low.inputs[1].default_value = MUD; low.inputs[2].default_value = .02; L(sep.outputs[2], low.inputs[0])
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
    if TILE:
        rnd = random.Random(len(bm.faces))
        for f in list(bm.faces):
            m = KEYS[f.material_index]
            if len(f.verts) != 4 or m not in ('white', 'steel', 'team', 'plate'): continue
            a, b, p, d = (v.co.copy() for v in f.verts); lu, lv = min((b - a).length, (p - d).length), min((d - a).length, (p - b).length); nu, nv = max(1, round(lu / TILE)), max(1, round(lv / TILE))
            if nu * nv < 2: continue
            nrm = f.normal.copy(); at = lambda i, j: a.lerp(b, i / nu).lerp(d.lerp(p, i / nu), j / nv); V_ = [[bm.verts.new(at(i, j)) for i in range(nu + 1)] for j in range(nv + 1)]; bm.faces.remove(f)
            for j in range(nv):
                i = 0
                while i < nu:
                    w = 2 if i + 1 < nu and rnd.random() < .3 else 1; g = bm.faces.new((V_[j][i], V_[j][i + w], V_[j + 1][i + w], V_[j + 1][i])); g.normal_update()
                    if g.normal.dot(nrm) < 0: g.normal_flip()
                    r = rnd.random(); g.material_index = KEYS.index({'white': 'plate' if r < .12 else 'white', 'steel': 'dark' if r < .15 else 'plate' if r > .9 else 'steel'}.get(m, m)); i += w
    for f in bm.faces:
        m = KEYS[f.material_index]; ct = f.calc_center_median(); w = min((ct - (e.verts[0].co + e.verts[1].co) / 2).length for e in f.edges) if f.calc_area() > .006 * K * K else 0  # (half its width)
        if m in ('steel', 'plate', 'team', 'white') and w > .036 * K:
            big.append((f, m, w)); bent = max(abs((v.co - ct).dot(f.normal)) for v in f.verts)
            if bent > .008 * K and not P.twin: print('BENT', P.name, m, 'by', round(bent * 1000), 'mm at', [round(x, 2) for x in (ct.x, ct.z, -ct.y)], len(f.verts))
    for f, m, w in big:
        edge = min(.026 * K, max(.011 * K, w * .24)); bmesh.ops.inset_individual(bm, faces=[f], thickness=edge, depth=0, use_even_offset=True)
        ct = f.calc_center_median(); cs = [v.co.copy() for v in f.verts]
        if m != 'team' and w > .062 * K and len(cs) <= 6: P.small += [(p.x, p.z, -p.y) for p in (v + (ct - v).normalized() * .024 * K for v in cs)]
        rim = bmesh.ops.inset_individual(bm, faces=[f], thickness=(.009 if w > .06 * K else .007) * K, depth=-.0045 * K, use_even_offset=True)['faces']
        for q in rim: q.material_index = KEYS.index('bore')
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(25)); return c
def detail(P, o):
    """Rivets and seams, laid on the surface: they only go into the picture."""
    from mathutils.bvhtree import BVHTree
    bv = BVHTree.FromObject(o, bpy.context.evaluated_depsgraph_get()); bm = bmesh.new(); r = .0135
    for s, r in [(s, .0135 * K) for s in P.studs] + [(s, .0085 * K) for s in P.small]:
        p, n, *_ = bv.find_nearest(Vector(B3(s)))
        if p is None: continue
        q = n.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=r, matrix=Matrix.Translation(p) @ q @ Matrix.Diagonal((1, 1, .62, 1)))
    faces = {f: KEYS.index('plate') for f in bm.faces}
    for pts in P.seams:
        a, b = (Vector(B3(p)) for p in pts); L = []
        for i in range(25):
            p, n, *_ = bv.find_nearest(a.lerp(b, i / 24)); w = (b - a).cross(n).normalized() * .008 * K; L.append((bm.verts.new(p + n * .002 * K + w), bm.verts.new(p + n * .002 * K - w)))
        for (p, q), (s, t) in zip(L, L[1:]): faces[bm.faces.new((p, q, t, s))] = KEYS.index('bore')
    if not faces: bm.free(); return None
    for f, m in faces.items(): f.material_index = m; f.smooth = True
    me = bpy.data.meshes.new(P.name + '_d'); bm.to_mesh(me); bm.free(); [me.materials.append(MAT[k]) for k in KEYS]; o = bpy.data.objects.new(P.name + '_d', me); sc.collection.objects.link(o); return o

def pictures(d, objs=None, name='look', views=((35, 12), (0, 6), (-40, 14), (180, 10), (90, 6), (30, 50)), size=560, h=1.38, dist=7.2, eevee=False):
    os.makedirs(d, exist_ok=True); sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x = sc.render.resolution_y = size
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.42, .52, .66, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 70
    for nm, e, r in (('key', 3.6, (.9, .15, .7)), ('rim', 2.2, (1.0, 0, 3.6))): l = bpy.data.objects.new(nm, bpy.data.lights.new(nm, 'SUN')); l.data.energy = e; l.data.angle = .1; l.rotation_euler = r; sc.collection.objects.link(l)
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-40, -40, 0), (40, -40, 0), (40, 40, 0), (-40, 40, 0)], [], [(0, 1, 2, 3)]); g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g); gm = bpy.data.materials.new('g'); gm.use_nodes = True; gm.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (.16, .15, .11, 1); me.materials.append(gm)
    for i, (yaw, el) in enumerate(views):
        a, e = math.radians(yaw), math.radians(el); c = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist + Vector((0, 0, h)); cam.location = c; cam.rotation_euler = (Vector((0, 0, h)) - c).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{d}/{name}_{i}.png'; bpy.ops.render.render(write_still=True)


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


OB = {}
tris = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
def split(): return [p for p in Part.all if 'glow' not in p.name.lower()], [p for p in Part.all if 'glow' in p.name.lower()]
def cast():
    """Everything becomes a Blender object. Returns (body, glow)."""
    body, glow = split()
    for p in Part.all: OB[p.name] = make(p)
    print('TRIANGLES', sum(tris(OB[p.name]) for p in body), '+', sum(tris(OB[p.name]) for p in glow), {p.name: tris(OB[p.name]) for p in body}); bpy.context.view_layer.update(); return body, glow
def look(d, body, team=(.012, .23, .29), **kw):
    """Quick pictures of the shape, no baking."""
    for k, m in MAT.items():
        m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*(team if k == 'team' else COL[k]), 1); b.inputs['Roughness'].default_value = ROUGH[k][0]; b.inputs['Metallic'].default_value = ROUGH[k][1]
        if k == 'glow': b.inputs['Emission Color'].default_value = (*COL[k], 1); b.inputs['Emission Strength'].default_value = 5
        bv = m.node_tree.nodes.new('ShaderNodeBevel'); bv.inputs['Radius'].default_value = .011 * K; m.node_tree.links.new(bv.outputs[0], b.inputs['Normal'])
    for p in body: panels(p, OB[p.name]); detail(p, OB[p.name]); OB[p.name].hide_render = True
    pictures(d, **kw)

def paint(body, glow, name, TEX, dull=.5):
    """The picture: rivets, worn edges, dirt and shadows in the corners, baked from a finer model. Returns the two materials (body, glow)."""
    mine = [p for p in body if not p.twin]; FINE = {}
    for p in mine: FINE[p.name] = [x for x in (panels(p, OB[p.name]), detail(p, OB[p.name])) if x]
    print('HIDDEN FACES', sum(cull(OB[p.name]) for p in mine))
    for p in mine: OB[p.name].data.uv_layers.new(name='UVMap')
    only(*[OB[p.name] for p in mine]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=.0035, area_weight=.3, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    from bpy_extras.mesh_utils import mesh_linked_uv_islands
    for p in mine:  # the dull dark parts between the plates, and what is under the thing, need less of the picture
        me = OB[p.name].data; uv = me.uv_layers[0].data
        for isl in mesh_linked_uv_islands(me):
            if all(KEYS[me.polygons[i].material_index] in ('dark', 'rubber', 'bore') or me.polygons[i].normal.z < -.8 for i in isl):
                for i in isl:
                    for l in me.polygons[i].loop_indices: uv[l].uv = uv[l].uv * dull
    only(*[OB[p.name] for p in mine]); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.0045, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    for p in mine:  # the top left corner stays free: the game paints it white for gear (see teamMap in anim.js)
        for l in OB[p.name].data.uv_layers[0].data: l.uv = (l.uv[0] * .985 + .013, l.uv[1] * .985)
    for p in body:  # a twin is the other one in a mirror, picture and all
        if not p.twin: continue
        bpy.data.objects.remove(OB[p.name]); o = copy(OB[p.twin.name]); o.name = p.name; bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.scale(bm, vec=(-1, 1, 1), verts=bm.verts); bmesh.ops.reverse_faces(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); OB[p.name] = o
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False; sc.render.bake.margin = max(8, TEX // 64); sc.render.bake.use_clear = False
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .55 * K
    def bake(kind, target, high=None, samples=16, size=TEX * 2):  # (twice as fine, then halved: thin lines stay whole)
        im = bpy.data.images.new(kind, size, size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (.5, .5, 1, 1) if kind == 'nor' else (0, 0, 0, 1)
        tm = bpy.data.materials.new('bake_' + kind); tm.use_nodes = True; n = tm.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; tm.node_tree.nodes.active = n
        was = {o: [m for m in o.data.materials] for o in target}
        for o in target:
            for i in range(len(o.data.materials)): o.data.materials[i] = tm
        sc.cycles.samples = samples; b = sc.render.bake; b.use_selected_to_active = bool(high); b.cage_extrusion = .013 * K; b.max_ray_distance = .034 * K; b.normal_space = 'TANGENT'
        if high:
            for m in MAT.values(): nodes(m, kind)
            only(*high, target[0]); bpy.ops.object.bake(type='NORMAL' if kind == 'nor' else 'EMIT')
        else: only(*target); bpy.ops.object.bake(type='AO')
        for o, L in was.items():
            for i, m in enumerate(L): o.data.materials[i] = m
        a = np.empty(size * size * 4, np.float32); im.pixels.foreach_get(a); return a.reshape(size, size, 4)
    hid = [o for L in FINE.values() for o in L] + [OB[p.name] for p in glow]
    for o in hid: o.hide_render = True
    ao = bake('ao', [OB[p.name] for p in mine], None, 64)[..., 0]
    for o in hid: o.hide_render = False
    low = []
    for i, p in enumerate(mine):  # for the rest the pieces are pulled apart, so that none of them gets in the way of another
        c = copy(OB[p.name]); low.append(c)
        for o in [c] + FINE[p.name]: o.location.x += i * 6 * K
    bpy.context.view_layer.update(); low = join(low, 'low'); high = [o for L in FINE.values() for o in L]
    for o in OB.values(): o.hide_render = True
    col = bake('col', [low], high, 16); mr = bake('mr', [low], high, 6); nor = bake('nor', [low], high, 32)
    for o in high + [low]: bpy.data.objects.remove(o)
    for o in OB.values(): o.hide_render = False
    srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - .055)
    shade = np.clip(.22 + .78 * (ao / max(.5, np.percentile(ao[ao > 0], 92))) ** 1.15, 0, 1)[..., None]
    def picture(nm, a, space):
        im = bpy.data.images.new(nm, a.shape[1], a.shape[0], alpha=False); im.colorspace_settings.name = space; b = np.ones_like(a); b[..., :3] = np.clip(a[..., :3], 0, 1); im.pixels.foreach_set(b.astype(np.float32).ravel()); im.update()
        d = opt('--keep')
        if d: os.makedirs(d, exist_ok=True); im.filepath_raw = f'{d}/{nm}.png'; im.file_format = 'PNG'; im.save()
        im.pack(); return im
    small = lambda a: (a[::2, ::2] + a[1::2, ::2] + a[::2, 1::2] + a[1::2, 1::2]) / 4
    nor[nor[..., 2] < .55] = (.5, .5, 1, 1); nor = small(nor); v = nor[..., :3] * 2 - 1; nor[..., :3] = v / np.maximum(1e-6, np.linalg.norm(v, axis=2, keepdims=True)) * .5 + .5  # (where two solids touch the bake looks at a back side)
    col = small(np.concatenate([col[..., :3] * shade, col[..., 3:]], 2)); C = col.copy(); C[..., :3] = srgb(np.clip(col[..., :3], 0, 1)); q = TEX // 85; C[-q:, :q] = 1
    if TEX > 512 or '--halfmr' in argv: mr = small(mr)
    I_col, I_mr, I_nor = picture(name, C, 'sRGB'), picture(name + '_mr', small(mr), 'Non-Color'), picture(name + '_n', nor, 'Non-Color')
    M = bpy.data.materials.new('Body'); M.use_nodes = True; T = M.node_tree; bs = T.nodes['Principled BSDF']; tex = lambda im: [setattr(n, 'image', im) or n for n in [T.nodes.new('ShaderNodeTexImage')]][0]
    T.links.new(tex(I_col).outputs[0], bs.inputs['Base Color']); sep = T.nodes.new('ShaderNodeSeparateColor'); T.links.new(tex(I_mr).outputs[0], sep.inputs[0]); T.links.new(sep.outputs['Green'], bs.inputs['Roughness']); T.links.new(sep.outputs['Blue'], bs.inputs['Metallic'])
    nm = T.nodes.new('ShaderNodeNormalMap'); T.links.new(tex(I_nor).outputs[0], nm.inputs['Color']); T.links.new(nm.outputs[0], bs.inputs['Normal'])
    MG = bpy.data.materials.new('Glow'); MG.use_nodes = True; MG.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*COL['glow'], 1)
    for p in body + glow:
        o = OB[p.name]; o.data.materials.clear(); o.data.materials.append(M if p in body else MG)
        for q in o.data.polygons: q.material_index = 0
    return M, MG
