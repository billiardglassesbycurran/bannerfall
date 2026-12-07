"""Slim photo-scanned Poly Haven models (CC0) into Bannerfall's town props and cliffs, inside Blender (headless).

  Blender -b --factory-startup -P tools/blender/props.py -- assets/incoming/polyhaven assets/nature

Reads <in>/<id>/<id>.gltf (the 1k glTF downloads: .gltf + .bin + textures/*_diff_1k.jpg and *_nor_gl_1k.jpg) and writes
props.glb (barrel, crate, bucket, fire pit, hatchet, pickaxe, castle door + one door leaf, kite shield) and cliffs.glb
(boulder, rock face, cliff). Every entry of SETS becomes ONE named object:
  * the meshes whose name contains one of `keep` (all when None) are joined; the rest are dropped
  * it is centred on the origin and stands on the ground (Blender Z-up; the export turns it Y-up for three.js)
  * `unit` scales it so its largest side is 1 m (the game sizes cliffs and boulders itself); props keep their real size
  * it is reduced to about `faces` triangles; textures shrink to `tex` px; only the colour map is kept (+ normal map if `nor`)
  * `hull`: things built from many loose planks (barrel, crate, door) fall apart when simplified, so they get a new simple
    shell (their convex hull) and the photo colours are baked onto it
"""
import math, os, sys
import bpy, bmesh
from mathutils import Vector, Matrix

args = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = args[0], args[1]
#        id                   name       keep                      faces tex  unit nor hull
SETS = {
    'props.glb': [
        ('wooden_barrels_01', 'barrel',  ['barrel01'],              200, 256, 0, 0, 1),
        ('wooden_crate_01',   'crate',   None,                      160, 256, 0, 0, 1),
        ('wooden_bucket_01',  'bucket',  None,                      160, 256, 0, 0, 0),
        ('stone_fire_pit',    'firepit', None,                      300, 256, 0, 0, 0),
        ('hatchet',           'hatchet', None,                       90, 128, 0, 0, 0),
        ('picke_dirty_01',    'pick',    None,                      100, 128, 0, 0, 0),
        ('large_castle_door', 'door',    None,                      320, 512, 0, 0, 1),
        ('large_castle_door', 'leaf',    ['door_right'],             60, 256, 0, 0, 1),
        ('kite_shield',       'shield',  ['body', 'metal_trim'],    220, 256, 0, 0, 0),
    ],
    'cliffs.glb': [
        ('boulder_01',        'boulder', None,                      320, 512, 1, 1, 0),
        ('rock_face_01',      'face',    None,                      520, 512, 1, 1, 0),
        ('mountainside',      'cliff',   None,                      720, 512, 1, 1, 0),
    ],
}

def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)

for out, items in SETS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    report = []
    for pid, name, keep, faces, tex, unit, nor, hull in items:
        before, imgs0 = set(bpy.data.objects), set(bpy.data.images)
        bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, pid, pid + '.gltf'))
        new = [o for o in bpy.data.objects if o not in before]
        meshes = [o for o in new if o.type == 'MESH' and (not keep or any(k in o.name for k in keep))]
        for o in meshes: mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        for o in new:
            if o not in meshes: bpy.data.objects.remove(o, do_unlink=True)
        for o in meshes: o.data.transform(o.matrix_world); o.matrix_world = Matrix.Identity(4)
        bpy.ops.object.select_all(action='DESELECT')
        for o in meshes: o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        if len(meshes) > 1: bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
        lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
        for v in o.data.vertices: lo = Vector(map(min, lo, v.co)); hi = Vector(map(max, hi, v.co))
        k = 1 / max(hi - lo) if unit else 1
        o.data.transform(Matrix.Diagonal((k, k, k, 1)) @ Matrix.Translation(-Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))))
        t0 = tris(o)
        if hull:
            for m in o.data.materials:
                for n in list(m.node_tree.nodes):
                    if n.type == 'SEPARATE_COLOR' or (n.type == 'TEX_IMAGE' and (n.image is None or not os.path.exists(bpy.path.abspath(n.image.filepath)))): m.node_tree.nodes.remove(n)
                for n in m.node_tree.nodes:
                    if n.type == 'BSDF_PRINCIPLED': n.inputs['Metallic'].default_value = 0  # a metal surface would bake black
            hi = o; hi.name = name + '_hi'
            bm = bmesh.new()
            for v in hi.data.vertices: bm.verts.new(v.co)
            ch = bmesh.ops.convex_hull(bm, input=bm.verts)
            bmesh.ops.delete(bm, geom=list({*ch['geom_unused'], *ch['geom_interior']}), context='VERTS')
            bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(4), verts=bm.verts, edges=bm.edges)
            bmesh.ops.triangulate(bm, faces=bm.faces)
            me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
            o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            if tris(o) > faces:
                mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = faces / tris(o); bpy.ops.object.modifier_apply(modifier=mod.name)
            for p in o.data.polygons: p.use_smooth = True
            o.data.set_sharp_from_angle(angle=math.radians(38))
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=.03); bpy.ops.object.mode_set(mode='OBJECT')
            img = bpy.data.images.new(name + '_col', tex, tex, alpha=False)
            mat = bpy.data.materials.new(name); mat.use_nodes = True; nt = mat.node_tree
            tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn; o.data.materials.append(mat)
            scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 4; scn.cycles.device = 'CPU'
            hi.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, use_selected_to_active=True, cage_extrusion=.02, max_ray_distance=0, margin=6, use_clear=True)
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
            bsdf.inputs['Roughness'].default_value = .9; bsdf.inputs['Metallic'].default_value = 0
            img.filepath_raw = os.path.join(bpy.app.tempdir, name + '_col.png'); img.file_format = 'PNG'; img.save(); img.pack()
            bpy.data.objects.remove(hi, do_unlink=True); o.select_set(False)
            report.append(f'{name} {t0}->{tris(o)} (new shell)'); continue
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()  # weld the seams so it can be simplified
        if t0 > faces:
            mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = faces / t0; mod.use_collapse_triangulate = True
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for p in o.data.polygons: p.use_smooth = True
        o.data.set_sharp_from_angle(angle=math.radians(50 if unit else 38))  # rounded rocks, crisp plank edges
        for m in o.data.materials:  # colour map only (+ normal map for the big rocks); a fixed, fairly rough surface
            nt = m.node_tree; bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
            for n in list(nt.nodes):
                gone = n.type == 'TEX_IMAGE' and (n.image is None or not os.path.exists(bpy.path.abspath(n.image.filepath)) or (not nor and '_nor' in n.image.name))
                if gone or n.type == 'SEPARATE_COLOR' or (n.type == 'NORMAL_MAP' and not nor): nt.nodes.remove(n)
            if bsdf: bsdf.inputs['Roughness'].default_value = .9; bsdf.inputs['Metallic'].default_value = 0
        for img in bpy.data.images:
            if img not in imgs0 and img.users and max(img.size) > tex:
                s = tex / max(img.size); img.scale(max(1, int(img.size[0] * s)), max(1, int(img.size[1] * s)))
        o.select_set(False)
        report.append(f'{name} {t0}->{tris(o)}')
    os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, out)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=80,
                              export_apply=True, export_yup=True, export_animations=False, export_skins=False)
    print(f'PROPS {path}: {", ".join(report)}; {os.path.getsize(path) // 1024} KB')
