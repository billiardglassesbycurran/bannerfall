"""Light versions of the animated characters and animals, for soldiers far from the camera and for every shadow.

  Blender -b --factory-startup -P tools/blender/lod.py -- IN.glb OUT.glb --faces 900 [IN2.glb OUT2.glb --faces 700 ...]

Keeps the skeleton, the piece names and the texture layout, drops textures and animations (the game reuses the detailed
file's texture and bone data). src/anim.js loads <file>_lo.glb next to <file>.glb when it exists.
"""
import os, sys
import bpy

argv = sys.argv[sys.argv.index('--') + 1:]
jobs, i = [], 0
while i < len(argv):
    faces = 900
    inp, out = argv[i], argv[i + 1]; i += 2
    if i < len(argv) and argv[i] == '--faces': faces = int(argv[i + 1]); i += 2
    jobs.append((inp, out, faces))


def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)


for inp, out, faces in jobs:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=inp)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    for o in bpy.data.objects:
        if o.animation_data: o.animation_data_clear()
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
    for o in list(bpy.data.objects):  # helper shapes Blender adds for bones
        if o.type == 'MESH' and o not in meshes: bpy.data.objects.remove(o)
    total = sum(tris(o) for o in meshes); after = 0; size = {o.name: sum(p.area for p in o.data.polygons) for o in meshes}; whole = sum(size.values()) or 1
    for o in meshes:
        bpy.context.view_layer.objects.active = o
        if o.data.shape_keys: o.shape_key_clear()  # face shapes the game never uses; they block the triangle reduction
        # weld the seams the glTF format splits (one vertex per texture-map corner), or collapsing would tear the surface open
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
        n = tris(o); want = max(36, faces * max(n / total, size[o.name] / whole))  # (by size as well: the peasant's trousers, large but simple, once vanished altogether)
        if n > want:
            mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = want / n; mod.use_collapse_triangulate = True
            while o.modifiers.find('decimate') > 0: bpy.ops.object.modifier_move_up(modifier='decimate')
            bpy.ops.object.modifier_apply(modifier='decimate')
        for p in o.data.polygons: p.use_smooth = True
        after += tris(o)
    for m in bpy.data.materials:
        if m.use_nodes:
            for nd in [nd for nd in m.node_tree.nodes if nd.type == 'TEX_IMAGE']: m.node_tree.nodes.remove(nd)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.objects:
        if o in meshes or o.type == 'ARMATURE': o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='NONE', export_animations=False, export_skins=True, export_yup=True, export_apply=False, export_tangents=False)
    print(f'LOD {os.path.basename(out)}: {total} -> {after} triangles, {os.path.getsize(out) // 1024} KB')
