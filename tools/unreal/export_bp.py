"""Export a ready-made building that a Fab pack ships as a Blueprint (e.g. a Packed Level Actor 'BPP_...') as one .glb.
Runs inside the Unreal Editor: UnrealEditor-Cmd <project> -ExecutePythonScript=tools/unreal/export_bp.py
The Blueprint is placed once in an empty spot of the editor's world and that one actor is exported.

Environment:
  BF_JOBS  semicolon-separated  out.glb=/Game/path/BP_asset
  BF_LOG   optional text file for this script's messages
Materials are baked to 512 px JPEG. Output is licensed art: keep it in assets/incoming/.
"""
import os
import unreal

_LOG = open(os.environ.get('BF_LOG', os.devnull), 'a')
def log(msg):
    unreal.log(msg); _LOG.write(msg + '\n'); _LOG.flush()

opts = unreal.GLTFExportOptions()
opts.set_editor_property('bake_material_inputs', unreal.GLTFMaterialBakeMode.USE_MESH_DATA)
size = unreal.GLTFMaterialBakeSize(); size.set_editor_property('x', 512); size.set_editor_property('y', 512)
opts.set_editor_property('default_material_bake_size', size)
opts.set_editor_property('texture_image_format', unreal.GLTFTextureImageFormat.JPEG)
opts.set_editor_property('texture_image_quality', 85)
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
log('BF world %s' % (world.get_name() if world else None))
for job in [j for j in os.environ['BF_JOBS'].split(';') if j]:
    out, path = job.split('=', 1)
    bp = unreal.load_asset(path)
    if not bp:
        log('BF missing %s' % path); continue
    a = actors.spawn_actor_from_object(bp, unreal.Vector(0, 0, 100000))
    if not a:
        log('BF could not place %s' % path); continue
    n = len(a.get_components_by_class(unreal.StaticMeshComponent))
    ok = unreal.GLTFExporter.export_to_gltf(world, out, opts, {a})
    log('BF bp %s: %d mesh parts, export %s' % (path, n, 'ok' if ok else 'FAILED'))
    a.destroy_actor()
