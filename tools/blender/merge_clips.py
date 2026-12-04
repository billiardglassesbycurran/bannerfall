"""Join several single-animation .glb files of the same animal into one model with named clips.

  Blender -b --factory-startup -P tools/blender/merge_clips.py -- OUT.glb Idle=a.glb Walk=b.glb Run=c.glb ...

The first file gives the mesh and skeleton; every file's animation becomes a clip named as given.
Then tools/blender/animal.py OUT.glb OUT2.glb --tex 1024 (optional) slims it like the other animals.
"""
import sys
import bpy

args = sys.argv[sys.argv.index('--') + 1:]
out, pairs = args[0], [a.split('=', 1) for a in args[1:]]
bpy.ops.wm.read_factory_settings(use_empty=True)
base = None
for name, path in pairs:
    before_o, before_a = set(bpy.data.objects), set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before_o]
    acts = [a for a in bpy.data.actions if a not in before_a]
    if not acts:
        print('no animation in', path); continue
    act = acts[0]; act.name = name; act.use_fake_user = True
    for extra in acts[1:]: bpy.data.actions.remove(extra)
    arm = next(o for o in new if o.type == 'ARMATURE')
    if base is None:
        base = arm
        continue
    for o in new:  # keep only the action; drop the duplicate mesh and skeleton
        bpy.data.objects.remove(o, do_unlink=True)
for o in bpy.data.objects:  # each clip as its own NLA track so the exporter writes them all
    if o.type == 'ARMATURE':
        o.animation_data_create(); o.animation_data.action = None
        for a in bpy.data.actions:
            tr = o.animation_data.nla_tracks.new(); tr.name = a.name; tr.strips.new(a.name, int(a.frame_range[0]), a)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_animation_mode='NLA_TRACKS')
print('MERGED', out, [p[0] for p in pairs])
