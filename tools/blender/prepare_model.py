"""Prepare a 3D model (e.g. from tripo.com) for Bannerfall, inside Blender (runs headless, no window).

  Blender -b --factory-startup -P tools/blender/prepare_model.py -- IN OUT --height 6 --faces 8000 --tex 1024 --yaw 0

What it does:
  * imports .glb / .gltf / .fbx / .obj
  * applies all transforms, rotates by --yaw degrees, stands the model on the ground (origin at bottom centre)
  * scales it so it is --height metres tall (or --length metres long with --length, for ships)
  * reduces polygons to about --faces triangles (keeps phones fast). Simple parts (--keep triangles or fewer: masts, yards, planks) and
    sails stay whole, because an equal share for every part made them vanish; --drop leaves out parts nobody can see (a name pattern)
  * shrinks every texture to at most --tex pixels and exports a compact .glb with JPEG textures
"""
import argparse, math, os, re, sys
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument('inp'); ap.add_argument('out')
ap.add_argument('--height', type=float, default=0); ap.add_argument('--length', type=float, default=0)
ap.add_argument('--faces', type=int, default=8000); ap.add_argument('--tex', type=int, default=1024); ap.add_argument('--yaw', type=float, default=0)
ap.add_argument('--keep', type=int, default=60); ap.add_argument('--drop', default='')
a = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
ext = os.path.splitext(a.inp)[1].lower()
if ext in ('.glb', '.gltf'): bpy.ops.import_scene.gltf(filepath=a.inp)
elif ext == '.fbx': bpy.ops.import_scene.fbx(filepath=a.inp)
elif ext == '.obj': bpy.ops.wm.obj_import(filepath=a.inp)
else: sys.exit(f'Unsupported file type: {ext}')

for o in [o for o in bpy.context.scene.objects if a.drop and o.type == 'MESH' and re.search(a.drop, o.name)]: bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes: sys.exit('No meshes found in the file')
# drop armatures/animation (static models only for now) and bake every mesh's world transform into its vertices
for o in list(bpy.context.scene.objects):
    if o.type == 'MESH':
        for m in list(o.modifiers):
            if m.type == 'ARMATURE': o.modifiers.remove(m)
        if o.data.shape_keys:  # animated shapes (e.g. billowing sails) block slimming: keep the resting shape
            for kb in reversed(o.data.shape_keys.key_blocks[1:]): o.shape_key_remove(kb)
            o.shape_key_remove(o.data.shape_keys.key_blocks[0])
for o in meshes:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
for o in list(bpy.context.scene.objects):
    if o.type != 'MESH': bpy.data.objects.remove(o, do_unlink=True)
for o in meshes:  # parts that share one mesh (instanced crates, planks...) need their own copy before transforms are applied
    if o.data.users > 1: o.data = o.data.copy()
bpy.ops.object.select_all(action='SELECT'); bpy.context.view_layer.objects.active = meshes[0]
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def bounds():
    lo = Vector((1e9, 1e9, 1e9)); hi = Vector((-1e9, -1e9, -1e9))
    for o in meshes:
        for v in o.data.vertices:
            p = o.matrix_world @ v.co; lo = Vector(map(min, lo, p)); hi = Vector(map(max, hi, p))
    return lo, hi

# yaw, then scale to size, then stand on the ground at the origin (Blender is Z-up; export converts to Y-up)
R = Matrix.Rotation(math.radians(a.yaw), 4, 'Z')
for o in meshes: o.data.transform(R)
lo, hi = bounds(); size = hi - lo
k = 1.0
if a.height > 0: k = a.height / max(size.z, 1e-6)
elif a.length > 0: k = a.length / max(size.y, 1e-6)  # glTF forward (+Z in three.js) is Blender -Y
centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
M = Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation(-centre)
for o in meshes: o.data.transform(M)

# reduce polygons
count = lambda o: sum(len(p.vertices) - 2 for p in o.data.polygons)
tris = sum(map(count, meshes))
if tris > a.faces:
    keep = a.keep
    while True:  # simple parts stay whole, as long as they use up no more than half of the budget
        whole = [o for o in meshes if count(o) <= keep or any(m and 'sail' in m.name.lower() for m in o.data.materials)]
        if keep <= 0 or sum(map(count, whole)) <= a.faces / 2: break
        keep = keep * 2 // 3
    if keep <= 0: whole = []
    rest = [o for o in meshes if o not in whole]; before = sum(map(count, rest)); left = a.faces - sum(map(count, whole))
    for o in rest:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(o.data); bm.free()  # weld the seams first, or the surface tears open
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = max(.02, min(1, left / before)); mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
after = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)

# shrink textures
for img in bpy.data.images:
    if img.size[0] > a.tex or img.size[1] > a.tex:
        s = a.tex / max(img.size[0], img.size[1]); img.scale(max(1, int(img.size[0] * s)), max(1, int(img.size[1] * s)))

# pictures that do nothing: transparency that is solid everywhere (it forces a PNG ten times the size) and an all-black glow
def pixels(link):
    img = getattr(link.from_node, 'image', None)
    if not img or not img.size[0]: return None
    px = np.empty(len(img.pixels), dtype=np.float32); img.pixels.foreach_get(px); return px.reshape(-1, img.channels)
for m in {m for o in meshes for m in o.data.materials if m and m.use_nodes}:
    for bs in [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']:
        for l in list(bs.inputs['Alpha'].links):
            px = pixels(l)
            if px is not None and (px.shape[1] < 4 or (px[:, 3] < .5).mean() < .002): m.node_tree.links.remove(l); bs.inputs['Alpha'].default_value = 1
        for l in list(bs.inputs['Emission Color'].links):
            px = pixels(l)
            if px is not None and px[:, :3].max() < .02: m.node_tree.links.remove(l); bs.inputs['Emission Color'].default_value = (0, 0, 0, 1); bs.inputs['Emission Strength'].default_value = 0

os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=a.out, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=82,
                          export_apply=True, export_yup=True, export_animations=False, export_skins=False)
lo, hi = bounds()
print(f'PREPARED {a.out}: {tris} -> {after} triangles, size {hi.x - lo.x:.2f} x {hi.y - lo.y:.2f} x {hi.z - lo.z:.2f} m, {os.path.getsize(a.out) // 1024} KB')
