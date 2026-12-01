"""Export the building-sized static meshes of Fab packs (in an Unreal project) to .glb files.

Runs INSIDE the Unreal Editor (5.8) from the command line, e.g.
  UnrealEditor-Cmd ~/Documents/Unreal\ Projects/BannerfallExport/BannerfallExport.uproject \
      -ExecutePythonScript=tools/unreal/export_fab.py -unattended -nosplash -stdout
Settings come from environment variables:
  BF_OUT    folder to write into (one sub-folder per pack), e.g. assets/incoming/fab
  BF_ROOTS  comma-separated content folders, e.g. /Game/Castle_kit,/Game/Citadel
  BF_MIN    smallest size (metres, longest side) worth exporting; default 2.5
  BF_ONLY   only these mesh names (comma-separated); BF_BAKE  SIMPLE or USE_MESH_DATA (default: bakes with the mesh's
            own UVs and vertex colours, which keeps vertex-painted walls right)
Materials are baked to plain textures (512 px JPEG) so three.js can show them.
Writes index.json per pack: {name: {file, size: [x, y, z] metres, tris}}.
The raw exports are licensed (Fab Standard License): they stay out of the public repo.
"""
import json, os
import unreal

OUT = os.environ['BF_OUT']
ROOTS = [r for r in os.environ.get('BF_ROOTS', '').split(',') if r]
MIN = float(os.environ.get('BF_MIN', '2.5'))
ONLY = set(n for n in os.environ.get('BF_ONLY', '').split(',') if n)  # just these meshes (testing)
BAKE = getattr(unreal.GLTFMaterialBakeMode, os.environ.get('BF_BAKE', 'USE_MESH_DATA'))

opts = unreal.GLTFExportOptions()
opts.set_editor_property('bake_material_inputs', BAKE)
size = unreal.GLTFMaterialBakeSize()
size.set_editor_property('x', 512); size.set_editor_property('y', 512)
opts.set_editor_property('default_material_bake_size', size)
opts.set_editor_property('texture_image_format', unreal.GLTFTextureImageFormat.JPEG)
opts.set_editor_property('texture_image_quality', 85)

lib = unreal.EditorAssetLibrary
for root in ROOTS:
    pack = root.rstrip('/').split('/')[-1]
    dst = os.path.join(OUT, pack); os.makedirs(dst, exist_ok=True)
    index = {}
    for path in lib.list_assets(root, recursive=True, include_folder=False):
        data = lib.find_asset_data(path)
        if str(data.asset_class_path.asset_name) != 'StaticMesh':
            continue
        if ONLY and str(data.asset_name) not in ONLY:
            continue
        mesh = data.get_asset()
        box = mesh.get_bounding_box()
        ext = [(box.max.x - box.min.x) / 100, (box.max.z - box.min.z) / 100, (box.max.y - box.min.y) / 100]
        if max(ext) < MIN:
            continue
        name = str(data.asset_name)
        file = os.path.join(dst, name + '.glb')
        ok = unreal.GLTFExporter.export_to_gltf(mesh, file, opts, set())
        tris = mesh.get_num_triangles(0)
        if ok:
            index[name] = {'file': name + '.glb', 'size': [round(v, 2) for v in ext], 'tris': tris}
        unreal.log('BF export %s %s %s' % (name, 'ok' if ok else 'FAILED', ext))
    json.dump(index, open(os.path.join(dst, 'index.json'), 'w'), indent=1)
    unreal.log('BF pack %s: %d meshes' % (pack, len(index)))
