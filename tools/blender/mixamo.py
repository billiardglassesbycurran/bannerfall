"""Turn Mixamo characters and animations (FBX downloads, kept in assets/incoming/mixamo, never published raw) into small
game files for Bannerfall, inside Blender (headless).

  Character (mesh + skeleton, no animation):
    Blender -b --factory-startup -P tools/blender/mixamo.py -- char IN.fbx OUT.glb --faces 3500 --tex 1024 [--dress archer|brute]
  Animation clips (one skeleton, many named clips), name=file pairs:
    Blender -b --factory-startup -P tools/blender/mixamo.py -- clips OUT.glb idle=a.fbx walk=b.fbx ...

What it does
  * drops finger, eye and end bones (their skin weights go to the hand/head), so the game has ~25 bones to animate
  * reduces each mesh to its share of --faces triangles
  * pieces that ride one prop bone (sword, shield, bow, arrow) are named after it, so the game can show or hide them
  * one texture per character: if the character has several materials they are baked into one atlas (colour + bumps)
  * textures shrink to --tex pixels (JPEG); clips are sampled at 30 frames a second
"""
import os, sys, re
import bpy

argv = sys.argv[sys.argv.index('--') + 1:]
MODE = argv[0]
# --dress: clothes recoloured before the bake. 'team' cloth becomes a magenta that src/anim.js (teamMap) repaints in the team
# colour, folds and all; other areas get [hue, saturation, average lightness]; a plain number only brightens. Areas are
# polygons on the source picture (fractions, y down); gold trims and pale cloth keep their own colour.
LEATHER, DARKL = (.08, .36, .3), (.07, .42, .22)
box = lambda a, b, c, d: [(a, b), (c, b), (c, d), (a, d)]
DRESS = {
    'archer': {'MOBU_file2': [(box(0, 0, .42, .285), 1.15), (box(.61, 0, 1, .333), LEATHER), (box(.48, .17, .61, .335), LEATHER), (box(.455, 0, .625, .165), 1.5),
        (box(0, .29, .4, .384), DARKL), (box(.53, .335, 1, .636), (.1, .15, .27)), (box(.525, .66, .735, .836), DARKL), (box(0, .815, .235, 1), DARKL), (box(.37, .85, .56, 1), DARKL),
        (box(.83, .865, 1, 1), (.075, .42, .26)), (box(.74, .73, 1, .864), 1.5), (box(.74, .66, 1, .729), 1.25),
        ([(0, .386), (.2, .386), (.345, .47), (.345, .76), (.24, .8), (.24, .85), (.16, .845), (.12, .813), (0, .813)], 'team'), (box(.565, .84, .735, 1), 'team'), (box(.402, .115, .492, .6), 'team')]},
    'brute': {'MaleBruteA_Bottom1F8': [(box(0, .06, .87, .645), 'team')]},
}
DROP = re.compile(r'Hand(Thumb|Index|Middle|Ring|Pinky)|HeadTop_End|Eye$|Toe_End')


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 30


def arm_of(objs):
    return next(o for o in objs if o.type == 'ARMATURE')


def keep_parent(arm, name):
    b = arm.data.bones[name]
    while b and DROP.search(b.name): b = b.parent
    return b.name if b else None


def prune_bones(arm, meshes):
    gone = [b.name for b in arm.data.bones if DROP.search(b.name)]
    for o in meshes:  # move the dropped bones' weights to the nearest kept bone above them
        for name in gone:
            vg = o.vertex_groups.get(name)
            if not vg: continue
            tgt_name = keep_parent(arm, name); tgt = o.vertex_groups.get(tgt_name) or o.vertex_groups.new(name=tgt_name)
            for v in o.data.vertices:
                for g in v.groups:
                    if g.group == vg.index and g.weight > 0: tgt.add([v.index], g.weight, 'ADD')
            o.vertex_groups.remove(vg)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode='EDIT')
    for name in gone:
        eb = arm.data.edit_bones.get(name)
        if eb: arm.data.edit_bones.remove(eb)
    bpy.ops.object.mode_set(mode='OBJECT')
    return len(gone)


def images_of(mat):
    return [n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if mat and mat.use_nodes else []


def dress(which):
    import numpy as np
    for name, areas in DRESS[which].items():
        im = bpy.data.images[name]; W, H = im.size; px = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(px); px = px.reshape(H, W, 4); A = px[::-1, :, :3].copy()
        yy, xx = np.mgrid[0:H, 0:W]; X, Y = (xx + .5) / W, (yy + .5) / H
        mx, mn = A.max(2), A.min(2); L = (mx + mn) / 2; C = mx - mn; S = np.where(C > 1e-4, C / np.maximum(1e-4, 1 - np.abs(2 * L - 1)), 0)
        rr, gg, bb = A[..., 0], A[..., 1], A[..., 2]; hue = np.where(mx == rr, ((gg - bb) / np.maximum(C, 1e-4)) % 6, np.where(mx == gg, (bb - rr) / np.maximum(C, 1e-4) + 2, (rr - gg) / np.maximum(C, 1e-4) + 4)) / 6
        gold = (hue > .11) & (hue < .2) & (S > .28) & (L > .13); out = A.copy()
        def hsl(h, s, l):
            c = (1 - np.abs(2 * l - 1)) * s; k = h * 6; x = c * (1 - abs(k % 2 - 1)); m = l - c / 2; i = int(k) % 6
            z = np.zeros_like(l); return np.stack([[c, x, z, z, x, c][i], [x, c, c, x, z, z][i], [z, z, x, c, c, x][i]], 2) + m[..., None]
        for poly, how in areas:
            m = np.zeros((H, W), bool)
            for i, (x1, y1) in enumerate(poly): # inside the polygon? (even-odd rule)
                x0, y0 = poly[i - 1]; hit = ((y0 > Y) != (y1 > Y)); m ^= hit & (X < (x1 - x0) * (Y - y0) / ((y1 - y0) or 1e-9) + x0)
            if isinstance(how, (int, float)): out[m] = np.clip(A[m] * how, 0, 1); continue
            red = (S > .4) & ((hue < .04) | (hue > .95)); cloth = m & ~gold & ((L < .3) | red | (which == 'brute')); pale = m & ~cloth
            out[pale] = np.clip(A[pale] * 1.35, 0, 1); mean = max(.02, float(np.median(L[cloth & (L > .02)])))
            h, sat, lm = (.83, .62, .35) if how == 'team' else how; out[cloth] = hsl(h, sat, np.clip(lm * (np.maximum(L, .004) / mean) ** .7, .03, .78))[cloth]
        px[::-1, :, :3] = out; im.pixels.foreach_set(px.ravel()); im.update(); im.pack()


def char(inp, out, faces, tex, look=None):
    fresh(); bpy.ops.import_scene.fbx(filepath=inp)
    if look: dress(look)
    objs = list(bpy.context.scene.objects); arm = arm_of(objs)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    if arm.animation_data: arm.animation_data_clear()
    for pb in arm.pose.bones: pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)
    meshes = [o for o in objs if o.type == 'MESH']
    # drop eyes / eyelashes (tiny, often see-through): meshes weighted only to the head whose material uses transparency
    all_tris = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)
    for o in list(meshes):
        alpha = any(l.to_socket.name == 'Alpha' for m in o.data.materials if m and m.use_nodes for l in m.node_tree.links)
        small = sum(len(p.vertices) - 2 for p in o.data.polygons) < all_tris * .06
        if alpha and small and len(meshes) > 1: meshes.remove(o); bpy.data.objects.remove(o)
    dropped = prune_bones(arm, meshes)
    # name the props after the single bone they ride (Sword_joint -> Sword, Left_arch1/2 -> Bow, arrow -> Arrow)
    total = 0
    for o in meshes:
        used = set()
        for v in o.data.vertices:
            for g in v.groups:
                if g.weight > .01: used.add(o.vertex_groups[g.group].name.replace('mixamorig:', ''))
        o['bones'] = sorted(used); total += sum(len(p.vertices) - 2 for p in o.data.polygons)
    body = max(meshes, key=lambda o: len(o['bones']))
    for o in meshes:
        b = list(o['bones'])
        if o is body: o.name = 'Body'
        elif any('Sword' in x for x in b): o.name = 'Sword'
        elif any('Shield' in x for x in b): o.name = 'Shield'
        elif any('arch' in x for x in b): o.name = 'Bow'
        elif any(x.lower() == 'arrow' for x in b): o.name = 'Arrow'
        elif set(b) <= {'RightHand', 'LeftHand'}: o.name = 'Weapon'
        elif b == ['Head'] or set(b) <= {'Head', 'Neck'}: o.name = 'Helmet'
        else: o.name = 'Extra'
    # fewer triangles (each piece gets its share; small pieces keep at least 120)
    after = 0
    for o in meshes:
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons); want = max(120, faces * tris / total)
        if tris > want:
            bpy.context.view_layer.objects.active = o
            mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = want / tris; mod.use_collapse_triangulate = True
            # keep the armature modifier last, decimate first
            while o.modifiers.find('decimate') > 0: bpy.ops.object.modifier_move_up(modifier='decimate')
            bpy.ops.object.modifier_apply(modifier='decimate')
        after += sum(len(p.vertices) - 2 for p in o.data.polygons)
    mats = {m for o in meshes for m in o.data.materials if m}
    if len(mats) > 1: atlas(meshes, tex)
    else:
        for m in mats:
            for n in images_of(m):
                im = n.image
                if max(im.size) > tex: im.scale(tex, tex * im.size[1] // im.size[0])
    for m in {m for o in meshes for m in o.data.materials if m}:
        bsdf = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf:
            for k in ('Specular IOR Level', 'Roughness', 'Metallic'):
                for l in list(bsdf.inputs[k].links) if k in bsdf.inputs else []: m.node_tree.links.remove(l)
            bsdf.inputs['Roughness'].default_value = .6; bsdf.inputs['Metallic'].default_value = 0
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes + [arm]: o.select_set(True)
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_image_format='JPEG', export_jpeg_quality=82,
                              export_animations=False, export_skins=True, export_yup=True, export_apply=False)
    print(f'MIXAMO char {out}: pieces {[o.name for o in meshes]}, {total} -> {after} triangles, dropped {dropped} bones, '
          f'{len(arm.data.bones)} left, {os.path.getsize(out) // 1024} KB')


def atlas(meshes, tex):
    """Bake every material's colour and bumps into one shared texture on a fresh UV layout."""
    scn = bpy.context.scene; scn.render.engine = 'CYCLES'; scn.cycles.samples = 1; scn.cycles.device = 'CPU'
    col = bpy.data.images.new('atlas_col', tex, tex); nrm = bpy.data.images.new('atlas_nrm', tex, tex); nrm.colorspace_settings.name = 'Non-Color'
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        if not o.data.uv_layers: o.data.uv_layers.new(name='map1')
        while len(o.data.uv_layers) > 1: o.data.uv_layers.remove(o.data.uv_layers[-1])  # room for the atlas layer
        o.data.uv_layers[0].name = 'map1'
        new = o.data.uv_layers.new(name='atlas'); o.data.uv_layers.active = new; o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
    # the source textures read the original layout explicitly; the bake writes into the new one (active *render* layer)
    for o in meshes:
        o.data.uv_layers['atlas'].active_render = True
    for m in {m for o in meshes for m in o.data.materials if m}:
        for n in m.node_tree.nodes: # Mixamo files arrive as half or fully metallic, and metal bakes to black: that once left the archer without her clothes' colours
            if n.type == 'BSDF_PRINCIPLED':
                for l in list(n.inputs['Metallic'].links): m.node_tree.links.remove(l)
                n.inputs['Metallic'].default_value = 0
        for tn in [n for n in m.node_tree.nodes if n.type == 'TEX_IMAGE']:
            if not tn.inputs['Vector'].is_linked:
                uvn = m.node_tree.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'map1'; m.node_tree.links.new(uvn.outputs['UV'], tn.inputs['Vector'])
        for bs in [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']:  # a metal has no colour of its own for Blender: marked as metal, cloth and leather bake to pure black
            for l in list(bs.inputs['Metallic'].links): m.node_tree.links.remove(l)
            bs.inputs['Metallic'].default_value = 0
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = 'bake_target'
        for nn in m.node_tree.nodes: nn.select = False
        n.select = True; m.node_tree.nodes.active = n
    def target(img):
        for m in {m for o in meshes for m in o.data.materials if m}: m.node_tree.nodes['bake_target'].image = img
    target(col); bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=4, use_clear=True)
    target(nrm); bpy.ops.object.bake(type='NORMAL', margin=4, use_clear=True)
    # one plain material using the atlas
    mat = bpy.data.materials.new('Atlas'); mat.use_nodes = True; nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexImage'); tc.image = col; nt.links.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = nrm; nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(mat)
        for uv in [u for u in o.data.uv_layers if u.name != 'atlas']: o.data.uv_layers.remove(uv)
        if 'atlas' in o.data.uv_layers: o.data.uv_layers['atlas'].name = 'map1'
    col.pack(); nrm.pack()


def clips(out, pairs):
    fresh(); base = None
    for name, path in pairs:
        before = set(bpy.data.objects); acts_before = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]; arm = arm_of(new)
        act = next(iter(set(bpy.data.actions) - acts_before)); act.name = name; act.use_fake_user = True
        if base is None:
            base = arm; base.name = 'Armature'
            for o in new:
                if o is not base: bpy.data.objects.remove(o)
        else:
            for o in new: bpy.data.objects.remove(o)
        print(f'  clip {name}: {int(act.frame_range[1] - act.frame_range[0]) + 1} frames')
    prune_bones(base, [])
    for a in bpy.data.actions:  # drop the channels of bones that were removed
        for fc in list(a.fcurves):
            m = re.match(r'pose\.bones\["([^"]+)"\]', fc.data_path)
            if m and m.group(1) not in base.data.bones: a.fcurves.remove(fc)
    base.animation_data_create(); base.animation_data.action = bpy.data.actions[pairs[0][0]]
    bpy.ops.object.select_all(action='DESELECT'); base.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='ACTIONS',
                              export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_yup=True)
    print(f'MIXAMO clips {out}: {len(pairs)} clips, {os.path.getsize(out) // 1024} KB')


def creature(inp, out, faces, tex):
    """Any rigged, animated creature (.glb/.gltf, e.g. a dragon from Sketchfab): fewer triangles, smaller textures, animation kept."""
    fresh(); bpy.ops.import_scene.gltf(filepath=inp)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']; total = sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons); after = 0
    for o in meshes:
        tris = sum(len(p.vertices) - 2 for p in o.data.polygons); want = max(200, faces * tris / total)
        if tris > want:
            bpy.context.view_layer.objects.active = o
            mod = o.modifiers.new('decimate', 'DECIMATE'); mod.ratio = want / tris; mod.use_collapse_triangulate = True
            while o.modifiers.find('decimate') > 0: bpy.ops.object.modifier_move_up(modifier='decimate')
            bpy.ops.object.modifier_apply(modifier='decimate')
        after += sum(len(p.vertices) - 2 for p in o.data.polygons)
    for m in bpy.data.materials:  # the game only uses the colour texture (with its cut-out alpha): drop the rest
        if not m.use_nodes: continue
        keep = {l.from_node for l in m.node_tree.links if l.to_socket.name in ('Base Color', 'Alpha') and l.from_node.type == 'TEX_IMAGE'}
        for n in list(m.node_tree.nodes):
            if n.type == 'TEX_IMAGE' and n not in keep: m.node_tree.nodes.remove(n)
    for im in bpy.data.images:
        if im.users and im.has_data and max(im.size) > tex: im.scale(tex, tex * im.size[1] // im.size[0])
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_image_format='AUTO', export_animations=True,
                              export_force_sampling=True, export_optimize_animation_size=True, export_skins=True, export_yup=True)
    print(f'MIXAMO creature {out}: {total} -> {after} triangles, {os.path.getsize(out) // 1024} KB')


if MODE == 'creature':
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument('inp'); ap.add_argument('out'); ap.add_argument('--faces', type=int, default=6000); ap.add_argument('--tex', type=int, default=1024)
    a = ap.parse_args(argv[1:]); creature(a.inp, a.out, a.faces, a.tex)
elif MODE == 'char':
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument('inp'); ap.add_argument('out'); ap.add_argument('--faces', type=int, default=3500); ap.add_argument('--tex', type=int, default=1024); ap.add_argument('--dress', choices=DRESS)
    a = ap.parse_args(argv[1:]); char(a.inp, a.out, a.faces, a.tex, a.dress)
elif MODE == 'clips':
    clips(argv[1], [tuple(p.split('=', 1)) for p in argv[2:]])
else:
    sys.exit(__doc__)
