"""Turn a creature exported from a bought Unreal pack (tools/unreal/export_anims.py: one .glb for each clip, one for each loose
piece) into one light animated model for Bannerfall.

  Blender -b --factory-startup -P tools/blender/creature.py -- OUT.glb --tris 8000 [--tex 1024] [--cards 0.5]
      --body body.glb [--add mane.glb,armour.glb] [--drop part_of_a_mesh_name] --tile M_BODY=0,0,.75,1 --tile M_HAIR=.75,0,.25,.5
      Idle=idle.glb Walk=walk.glb ...

--body gives mesh and skeleton (default: the first clip's file); --add = pieces that hang on the same skeleton. Everything becomes one
mesh with one colour picture (.webp): --tile says which part of it a material gets (x, y, width, height, 0..1 from the top left).
Shade (the ambient occlusion map) is painted into the colours. Materials with see-through hair or feathers are "cards": they are thinned
by --cards (share that stays), the rest shares what is left of --tris. A light version for far away is written next to it (_lo.glb, --lo triangles).
--hang ponytail_A=.8:-.6,.3:-.95 : a chain of bones (ponytail_A_1, _2, ...) that Unreal lets hang by its own weight; here every bone gets the way it
points, back:up, which leans with the body and keeps half of its swing.
"""
import argparse, json, os, struct, sys
import bpy
import numpy as np

argv = sys.argv[sys.argv.index('--') + 1:]
ap = argparse.ArgumentParser()
ap.add_argument('out'); ap.add_argument('--tris', type=int, default=8000); ap.add_argument('--lo', type=int, default=1200); ap.add_argument('--tex', type=int, default=1024)
ap.add_argument('--cards', type=float, default=.5); ap.add_argument('--body'); ap.add_argument('--add', default=''); ap.add_argument('--drop', default=''); ap.add_argument('--tile', action='append', default=[]); ap.add_argument('--light', type=float, default=1)
ap.add_argument('--hang', action='append', default=[])
a, rest = ap.parse_known_args(argv)
clips = [c.split('=', 1) for c in rest]
for_shapes = lambda o: o.data.shape_keys and o.shape_key_clear()  # (faces the game never uses; they block the thinning)
tiles = {k: [float(v) for v in r.split(',')] for k, r in (t.split('=') for t in a.tile)}
drop = [d for d in a.drop.split(',') if d]


def load(path):
    o0, a0 = set(bpy.data.objects), set(bpy.data.actions); bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in o0], [x for x in bpy.data.actions if x not in a0]


def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)


def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o


bpy.ops.wm.read_factory_settings(use_empty=True)
new, acts = load(a.body or clips[0][1])
for x in acts: bpy.data.actions.remove(x)
arm = next(o for o in new if o.type == 'ARMATURE'); meshes = [o for o in new if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
for o in new:
    if o.type == 'MESH' and o not in meshes: bpy.data.objects.remove(o)  # (helper shapes Blender adds for bones)
for p in [p for p in a.add.split(',') if p]:
    new, acts = load(p)
    for o in new:
        if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers):
            mw = o.matrix_world.copy(); o.parent = arm; o.matrix_world = mw; meshes.append(o)
            for m in o.modifiers:
                if m.type == 'ARMATURE': m.object = arm
    for o in new:
        if o not in meshes: bpy.data.objects.remove(o)
    for x in acts: bpy.data.actions.remove(x)
for o in [o for o in meshes if any(d in o.name for d in drop)]: meshes.remove(o); bpy.data.objects.remove(o)
for name, path in clips:
    new, acts = load(path)
    if not acts: raise SystemExit('no movement in ' + path)
    acts[0].name = name; acts[0].use_fake_user = True
    for x in acts[1:]: bpy.data.actions.remove(x)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
arm.animation_data_clear(); arm.animation_data_create()


def hang(act):
    """Loose hair falls down the back in this movement."""
    from mathutils import Matrix, Vector
    ad, sc, B = arm.animation_data, bpy.context.scene, arm.data.bones; ad.action = act
    if hasattr(ad, 'action_slot') and act.slots: ad.action_slot = act.slots[0]
    turn = arm.matrix_world.to_quaternion().inverted(); f0, f1 = int(act.frame_range[0]), round(act.frame_range[1]); keys = {}
    for spec in a.hang:
        name, ways = spec.split('='); ways = [turn @ Vector((0, *map(float, w.split(':')))).normalized() for w in ways.split(',')]
        chain = [B[f'{name}_{i + 1}'] for i in range(len(ways))]; rot = lambda b: b.matrix_local.to_quaternion(); top = chain[0].parent
        along = [(chain[min(i, len(chain) - 2) + 1].head_local - chain[min(i, len(chain) - 2)].head_local).normalized() for i in range(len(chain))]  # (at rest, in the armature)
        body, was = [], []
        for f in range(f0, f1 + 1):
            sc.frame_set(f); pb = arm.pose.bones; q = pb[top.name].matrix.to_quaternion() @ rot(top).inverted(); body.append(q)
            was.append([q.inverted() @ (pb[b.name].matrix.to_quaternion() @ (rot(b).inverted() @ v)) for b, v in zip(chain, along)])
        mean = [sum((w[i] for w in was), Vector()) / len(was) for i in range(len(chain))]
        for n, f in enumerate(range(f0, f1 + 1)):
            up, up_rest = body[n] @ rot(top), rot(top)
            for i, b in enumerate(chain):
                want = (body[n] @ ways[i] + ways[i] + body[n] @ (was[n][i] - mean[i])).normalized()
                now = up @ (up_rest.inverted() @ rot(b)); q = (now @ (rot(b).inverted() @ along[i])).rotation_difference(want) @ now
                keys.setdefault(b.name, []).append((f, now.inverted() @ q)); up, up_rest = q, rot(b)
    for c in [c for c in act.fcurves if any(f'"{n}"' in c.data_path for n in keys) and c.data_path.endswith('rotation_quaternion')]: act.fcurves.remove(c)
    for n, l in keys.items():
        pb = arm.pose.bones[n]; pb.rotation_mode = 'QUATERNION'; last = None
        for f, q in l:
            if last and last.dot(q) < 0: q.negate()
            pb.rotation_quaternion = last = q; pb.keyframe_insert('rotation_quaternion', frame=f)
    ad.action = None


if a.hang:
    for name, _ in clips: hang(bpy.data.actions[name])
    for b in arm.pose.bones: b.matrix_basis.identity()
for name, _ in clips:
    act = bpy.data.actions[name]; tr = arm.animation_data.nla_tracks.new(); tr.name = name; st = tr.strips.new(name, int(act.frame_range[0]), act)
    if hasattr(st, 'action_slot') and act.slots: st.action_slot = act.slots[0]

# ---- one colour picture ----
key = lambda m: m.name.split('.')[0]


def picture(m):
    """The colour of a material (with its shade painted in) as an array, and whether it has holes."""
    base = shade = None
    for n in m.node_tree.nodes:
        if n.type != 'TEX_IMAGE' or not n.image: continue
        nm = n.image.name.lower()
        if any(l.to_socket.name == 'Base Color' for l in n.outputs['Color'].links): base = n.image
        elif 'occlusion' in nm: shade = n.image
    glow = next((n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'illum' in n.image.name.lower()), None)
    return base, shade, glow


def pixels(img, w, h):
    im = img.copy(); im.scale(w, h); p = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4); bpy.data.images.remove(im); return p


T = a.tex; sheet = np.zeros((T, T, 4), dtype=np.float32); cards = set(); done = {}
for o in meshes:
    for m in o.data.materials:
        if not m or key(m) in done: continue
        k = key(m); r = tiles.get(k) or ([0, 0, 1, 1] if not tiles else None)
        if not r: raise SystemExit('no --tile for ' + k)
        x, y, w, h = [round(v * T) for v in r]; base, shade, glow = picture(m); p = pixels(base, w, h)
        if (p[..., 3] < .5).mean() > .1: cards.add(k)
        else: p[..., 3] = 1
        if shade and k not in cards: p[..., :3] *= .3 + .7 * pixels(shade, w, h)[..., :1]
        p[..., :3] = np.clip(p[..., :3] * a.light, 0, 1)
        if glow: p[..., :3] = np.clip(p[..., :3] + pixels(glow, w, h)[..., :3], 0, 1)
        sheet[T - y - h:T - y, x:x + w] = p; done[k] = r; print('TILE', k, base.name, 'cards' if k in cards else '')
pic = bpy.data.images.new('sheet', T, T, alpha=True); pic.pixels[:] = sheet.ravel(); pic.pack()
mat = bpy.data.materials.new('Creature'); mat.use_nodes = True; bs = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); bs.inputs['Roughness'].default_value = .8
tn = mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = pic; mat.node_tree.links.new(tn.outputs['Color'], bs.inputs['Base Color'])
if cards: mat.node_tree.links.new(tn.outputs['Alpha'], bs.inputs['Alpha'])

# ---- one mesh: split by material into solid and cards, thin each, join ----
solid, thin = [], []
for o in list(meshes):
    only(o)
    if len(o.data.materials) > 1:
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
    for q in list(bpy.context.selected_objects) + [o]:
        if q in solid or q in thin: continue
        used = {q.material_slots[p.material_index].material for p in q.data.polygons}
        if not used: bpy.data.objects.remove(q); continue
        k = key(next(iter(used))); x, y, w, h = done[k]; uv = q.data.uv_layers.active
        for l in uv.data:
            u, v = l.uv; u = u % 1 if not 0 <= u <= 1 else u; v = v % 1 if not 0 <= v <= 1 else v
            l.uv = (x + (.002 + u * .996) * w, 1 - y - h + (.002 + v * .996) * h)
        q.data.materials.clear(); q.data.materials.append(mat); (thin if k in cards else solid).append(q)


def reduce(o, want):
    only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
    n = tris(o)
    if n > want:
        d = o.modifiers.new('decimate', 'DECIMATE'); d.ratio = want / n; d.use_collapse_triangulate = True
        while o.modifiers.find('decimate') > 0: bpy.ops.object.modifier_move_up(modifier='decimate')
        bpy.ops.object.modifier_apply(modifier='decimate')
    for p in o.data.polygons: p.use_smooth = True


def join(l):
    if not l: return None
    bpy.ops.object.select_all(action='DESELECT')
    for o in l: o.select_set(True)
    bpy.context.view_layer.objects.active = l[0]
    if len(l) > 1: bpy.ops.object.join()
    return l[0]


def write(path, pictures):
    bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True)
    for o in bpy.data.objects:
        if o.type == 'MESH': o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=pictures, export_animation_mode='NLA_TRACKS', export_image_format='WEBP' if pictures else 'NONE', export_image_quality=86,
                              export_skins=True, export_yup=True, export_apply=False, export_tangents=False, export_force_sampling=True, export_optimize_animation_size=True)
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); rest = b[20 + n:]
    for m in j.get('materials', []):
        m.pop('alphaMode', None)
        if cards: m.update(alphaMode='MASK', alphaCutoff=.4, doubleSided=True)
    s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
    open(path, 'wb').write(b[:8] + struct.pack('<I', 20 + len(s) + len(rest)) + struct.pack('<I', len(s)) + b'JSON' + s + rest)
    print('CREATURE', os.path.basename(path), sum(tris(o) for o in bpy.data.objects if o.type == 'MESH'), 'triangles', os.path.getsize(path) // 1024, 'KB')


for o in solid + thin: for_shapes(o)
S, C = join(solid), join(thin); c = 0
if C: reduce(C, round(tris(C) * a.cards)); c = tris(C)
reduce(S, a.tris - c); M = join([S] + ([C] if C else [])); M.name = 'Body'; write(a.out, True)
# the light version: fewer cards still, no picture, no movements
arm.animation_data_clear()
if C:
    only(M); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.object.mode_set(mode='OBJECT')
reduce(M, a.lo); write(a.out.replace('.glb', '_lo.glb'), False)
