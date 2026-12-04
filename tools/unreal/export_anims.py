"""Export animated animals from a Fab pack: one .glb per animation (mesh + skeleton + that clip).
Runs inside the Unreal Editor (UnrealEditor-Cmd ... -ExecutePythonScript=tools/unreal/export_anims.py).
Then tools/blender/merge_clips.py joins one animal's files into a single model with named clips.

Environment:
  BF_OUT   output folder
  BF_JOBS  semicolon-separated  name=/Game/path/ANIM_asset, e.g.
           wolf.Walk=/Game/AnimalVarietyPack/Wolf/Animations/ANIM_Wolf_Walk;wolf.Run=/Game/...
           writes <BF_OUT>/wolf.Walk.glb ...
Textures are baked to 1024 px JPEG. Output is licensed art: keep it in assets/incoming/.
"""
import os
import unreal

OUT = os.environ['BF_OUT']; os.makedirs(OUT, exist_ok=True)
opts = unreal.GLTFExportOptions()
opts.set_editor_property('bake_material_inputs', unreal.GLTFMaterialBakeMode.USE_MESH_DATA)
size = unreal.GLTFMaterialBakeSize(); size.set_editor_property('x', 1024); size.set_editor_property('y', 1024)
opts.set_editor_property('default_material_bake_size', size)
opts.set_editor_property('texture_image_format', unreal.GLTFTextureImageFormat.JPEG)
opts.set_editor_property('texture_image_quality', 85)
for job in [j for j in os.environ['BF_JOBS'].split(';') if j]:
    name, path = job.split('=', 1)
    anim = unreal.load_asset(path)
    if not anim:
        unreal.log('BF anim missing %s' % path); continue
    ok = unreal.GLTFExporter.export_to_gltf(anim, os.path.join(OUT, name + '.glb'), opts, set())
    unreal.log('BF anim %s %s' % (name, 'ok' if ok else 'FAILED'))
