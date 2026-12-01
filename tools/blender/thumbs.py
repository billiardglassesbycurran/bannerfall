"""Render a small picture of every .glb / .obj in a folder (to choose models from big packs).

  ~/Applications/Blender.app/Contents/MacOS/Blender -b -P tools/blender/thumbs.py -- <folder> <out folder> [size]

Writes <out folder>/<name>.png (3/4 view from above, textured, plain background).
tools/thumbs_sheet.py then tiles them into one labelled contact sheet.
"""
import os, sys, math
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
SIZE = int(args[2]) if len(args) > 2 else 256
os.makedirs(OUT, exist_ok=True)

sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'
sc.display.shading.light = 'STUDIO'
sc.display.shading.color_type = 'TEXTURE'
sc.render.resolution_x = sc.render.resolution_y = SIZE
sc.render.film_transparent = False
sc.world = sc.world or bpy.data.worlds.new('w')
sc.display.shading.background_type = 'VIEWPORT'

for f in sorted(os.listdir(SRC)):
    if not f.endswith(('.glb', '.obj')):
        continue
    dst = os.path.join(OUT, f[:-4] + '.png')
    if os.path.exists(dst):
        continue
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras):
        for b in list(coll):
            if not b.users:
                coll.remove(b)
    try:
        if f.endswith('.obj'): bpy.ops.wm.obj_import(filepath=os.path.join(SRC, f), forward_axis='NEGATIVE_Z', up_axis='Y')
        else: bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f))
    except Exception as e:
        print('skip', f, e); continue
    pts = [o.matrix_world @ Vector(c) for o in sc.objects if o.type == 'MESH' for c in o.bound_box]
    if not pts:
        continue
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid, r = (lo + hi) / 2, max((hi - lo).length / 2, .01)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    d = Vector((1, -1.25, .9)).normalized()
    cam.location = mid + d * r * 2.6
    cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = 50; cam.data.clip_end = r * 10
    sc.camera = cam
    sc.render.filepath = dst
    bpy.ops.render.render(write_still=True)
print('thumbs done')
