"""Build one model out of several kit pieces (e.g. a castle from a keep, towers and walls) and save it as .glb.

  Blender -b --factory-startup -P tools/blender/compose.py -- layout.json OUT.glb

layout.json: {"dir": "folder with the pieces", "parts": [[file, x, z, yaw_degrees, scale_x, scale_y, scale_z], ...]}
x / z are metres on the ground (y is up, as in the game); scales are optional (default 1).
Then run tools/models.py prepare OUT.glb <slot> to slim it like any other model.
"""
import json, math, os, sys
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
lay = json.load(open(args[0])); out = args[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
for p in lay['parts']:
    f, x, z, yaw = p[:4]; s = (p[4:7] + [1, 1, 1])[:3] if len(p) > 4 else [1, 1, 1]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(lay['dir'], f))
    new = [o for o in bpy.data.objects if o not in before]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in new if o.type == 'MESH' for c in o.bound_box]
    lo = Vector([min(q[i] for q in pts) for i in range(3)]); hi = Vector([max(q[i] for q in pts) for i in range(3)])
    centre = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))  # pieces are centred on their spot, standing on the ground
    root = bpy.data.objects.new('piece', None); bpy.context.scene.collection.objects.link(root)
    for o in new:
        if o.parent is None: o.location -= centre; o.parent = root
    # Blender is z-up: game x -> Blender x, game z -> Blender -y
    root.location = (x, -z, 0); root.rotation_euler = (0, 0, math.radians(yaw)); root.scale = (s[0], s[2], s[1])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB')
print('COMPOSED', out, len(lay['parts']), 'pieces')
