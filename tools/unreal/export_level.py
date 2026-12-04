"""Export a finished building that a Fab pack only ships as a layout in a level (e.g. the windmill in L_PLA_Mill)
as one .glb. Runs inside the full Unreal Editor (UnrealEditor <project> -ExecutePythonScript=tools/unreal/export_level.py, with
BF_QUIT=1 to close it afterwards; the command-line UnrealEditor-Cmd doesn't load a level's actors).

Environment:
  BF_MAP    level to open, e.g. /Game/Old_Windmill/Levels/PLA/L_PLA_Mill
  BF_FILE   output .glb (omit with BF_LIST=1)
  BF_LIST   1 = only print every mesh actor (name, mesh, x y z in metres) to find a building's spot
  BF_BOX    optional "x0,y0,x1,y1" in metres (Unreal's x/y): only actors standing inside it
  BF_SKIP   optional comma-separated words: actors whose mesh name contains one are left out (e.g. tree,grass,rock)
  BF_LOG    optional text file for this script's messages
  BF_MAX    largest piece kept, metres (default 60): leaves out landscapes, sky spheres, demo floors
Materials are baked to 512 px JPEG like export_fab.py. Output is licensed art: keep it in assets/incoming/.
"""
import os
import unreal

_LOG = open(os.environ.get('BF_LOG', os.devnull), 'a')
def log(msg):  # UnrealEditor-Cmd doesn't always show Python's log lines, so they also go to BF_LOG
    unreal.log(msg); _LOG.write(msg + '\n'); _LOG.flush()

MAP = os.environ['BF_MAP']
LIST = os.environ.get('BF_LIST') == '1'
BOX = [float(v) * 100 for v in os.environ['BF_BOX'].split(',')] if os.environ.get('BF_BOX') else None
SKIP = [w.lower() for w in os.environ.get('BF_SKIP', '').split(',') if w]
MAX = float(os.environ.get('BF_MAX', '60')) * 100

unreal.EditorLoadingAndSavingUtils.load_map(MAP)
actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem).get_all_level_actors()
keep = set()
log('BF level %s: %d actors' % (MAP, len(actors)))
for a in actors:
    comps = a.get_components_by_class(unreal.StaticMeshComponent)
    meshes = [c.static_mesh for c in comps if c.static_mesh]
    if not meshes:
        continue
    names = ' '.join(m.get_name() for m in meshes)
    loc = a.get_actor_location(); origin, ext = a.get_actor_bounds(False)
    if LIST:
        log('BF actor %s | %s | %.1f %.1f %.1f | size %.0f' % (a.get_name(), names[:80], loc.x / 100, loc.y / 100, loc.z / 100, max(ext.x, ext.y, ext.z) * 2 / 100))
        continue
    if max(ext.x, ext.y) * 2 > MAX or any(w in names.lower() for w in SKIP):
        continue
    if BOX and not (BOX[0] <= loc.x <= BOX[2] and BOX[1] <= loc.y <= BOX[3]):
        continue
    keep.add(a)

if not LIST:
    opts = unreal.GLTFExportOptions()
    opts.set_editor_property('bake_material_inputs', unreal.GLTFMaterialBakeMode.USE_MESH_DATA)
    size = unreal.GLTFMaterialBakeSize(); size.set_editor_property('x', 512); size.set_editor_property('y', 512)
    opts.set_editor_property('default_material_bake_size', size)
    opts.set_editor_property('texture_image_format', unreal.GLTFTextureImageFormat.JPEG)
    opts.set_editor_property('texture_image_quality', 85)
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    ok = unreal.GLTFExporter.export_to_gltf(world, os.environ['BF_FILE'], opts, keep)
    log('BF level export %s: %d actors -> %s' % ('ok' if ok else 'FAILED', len(keep), os.environ['BF_FILE']))
if os.environ.get('BF_QUIT') == '1':  # when run in the full editor (UnrealEditor -ExecutePythonScript=...): close it again
    unreal.SystemLibrary.quit_editor()
