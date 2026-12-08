import bpy, bmesh, sys, math
import numpy as np
from mathutils import Vector, noise

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
SHADOW = (256, 128)
SHADOW_SPAN = 6.0
RING = 18

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
try:
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.cycles.device = 'GPU'
except Exception as error:
    print('GPU unavailable', error)
scene.cycles.samples = samples
world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world


def driftwood_material():
    mat = bpy.data.materials.new('driftwood')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    attr = nodes.new('ShaderNodeAttribute')
    attr.attribute_name = 'grain'
    stretch = nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (1.0, 26.0, 26.0)
    links.new(attr.outputs['Vector'], stretch.inputs['Vector'])
    fibre = nodes.new('ShaderNodeTexNoise')
    fibre.inputs['Scale'].default_value = 3.0
    fibre.inputs['Detail'].default_value = 12.0
    fibre.inputs['Roughness'].default_value = 0.7
    links.new(stretch.outputs['Vector'], fibre.inputs['Vector'])
    tone = nodes.new('ShaderNodeValToRGB')
    tone.color_ramp.elements[0].position = 0.3
    tone.color_ramp.elements[0].color = (0.4, 0.37, 0.32, 1)
    tone.color_ramp.elements[1].position = 0.72
    tone.color_ramp.elements[1].color = (0.78, 0.75, 0.68, 1)
    links.new(fibre.outputs['Fac'], tone.inputs['Fac'])
    crack_map = nodes.new('ShaderNodeMapping')
    crack_map.inputs['Scale'].default_value = (0.6, 9.0, 9.0)
    links.new(attr.outputs['Vector'], crack_map.inputs['Vector'])
    cracks = nodes.new('ShaderNodeTexVoronoi')
    cracks.feature = 'DISTANCE_TO_EDGE'
    cracks.inputs['Scale'].default_value = 2.2
    links.new(crack_map.outputs['Vector'], cracks.inputs['Vector'])
    crack_mask = nodes.new('ShaderNodeMapRange')
    crack_mask.inputs['From Min'].default_value = 0.035
    crack_mask.inputs['From Max'].default_value = 0.0
    links.new(cracks.outputs['Distance'], crack_mask.inputs['Value'])
    cracked = nodes.new('ShaderNodeMix')
    cracked.data_type = 'RGBA'
    links.new(crack_mask.outputs['Result'], cracked.inputs['Factor'])
    links.new(tone.outputs['Color'], cracked.inputs[6])
    cracked.inputs[7].default_value = (0.12, 0.1, 0.08, 1)
    bark_noise = nodes.new('ShaderNodeTexNoise')
    bark_noise.inputs['Scale'].default_value = 1.6
    bark_noise.inputs['Detail'].default_value = 5.0
    links.new(coord.outputs['Object'], bark_noise.inputs['Vector'])
    bark_mask = nodes.new('ShaderNodeMapRange')
    bark_mask.inputs['From Min'].default_value = 0.62
    bark_mask.inputs['From Max'].default_value = 0.68
    links.new(bark_noise.outputs['Fac'], bark_mask.inputs['Value'])
    barked = nodes.new('ShaderNodeMix')
    barked.data_type = 'RGBA'
    links.new(bark_mask.outputs['Result'], barked.inputs['Factor'])
    links.new(cracked.outputs[2], barked.inputs[6])
    barked.inputs[7].default_value = (0.17, 0.12, 0.08, 1)
    geometry = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geometry.outputs['Position'], split.inputs[0])
    low = nodes.new('ShaderNodeMapRange')
    low.inputs['From Min'].default_value = 0.09
    low.inputs['From Max'].default_value = 0.0
    links.new(split.outputs['Z'], low.inputs['Value'])
    speck = nodes.new('ShaderNodeTexNoise')
    speck.inputs['Scale'].default_value = 60.0
    links.new(coord.outputs['Object'], speck.inputs['Vector'])
    sand_mask = nodes.new('ShaderNodeMath')
    sand_mask.operation = 'MULTIPLY'
    sand_mask.use_clamp = True
    links.new(low.outputs['Result'], sand_mask.inputs[0])
    links.new(speck.outputs['Fac'], sand_mask.inputs[1])
    sanded = nodes.new('ShaderNodeMix')
    sanded.data_type = 'RGBA'
    links.new(sand_mask.outputs[0], sanded.inputs['Factor'])
    links.new(barked.outputs[2], sanded.inputs[6])
    sanded.inputs[7].default_value = (0.62, 0.55, 0.44, 1)
    end_grain = nodes.new('ShaderNodeMapRange')
    attr_end = nodes.new('ShaderNodeAttribute')
    attr_end.attribute_name = 'end'
    links.new(attr_end.outputs['Fac'], end_grain.inputs['Value'])
    ended = nodes.new('ShaderNodeMix')
    ended.data_type = 'RGBA'
    links.new(end_grain.outputs['Result'], ended.inputs['Factor'])
    links.new(sanded.outputs[2], ended.inputs[6])
    ended.inputs[7].default_value = (0.24, 0.2, 0.16, 1)
    links.new(ended.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.35
    links.new(fibre.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def frame(tangent):
    up = Vector((0, 0, 1)) if abs(tangent.z) < 0.9 else Vector((1, 0, 0))
    side = tangent.cross(up).normalized()
    return side, side.cross(tangent).normalized()


def tube(bm, grain, ends, path, radius, seed, flare=0.0):
    rings = []
    for i, (point, r) in enumerate(zip(path, radius)):
        ahead = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        side, up = frame(ahead.normalized())
        ring = []
        for k in range(RING):
            angle = math.tau * k / RING
            lumpy = 1 + 0.09 * noise.noise(Vector((math.cos(angle) * 1.3, math.sin(angle) * 1.3, i * 0.21 + seed)))
            ridge = 1 + 0.035 * math.sin(angle * 5 + i * 0.12)
            flare_k = 1 + flare * max(0.0, 1 - i / 5) * (0.5 + 0.5 * math.sin(angle * 3 + seed))
            rr = r * lumpy * ridge * flare_k
            vert = bm.verts.new(point + side * math.cos(angle) * rr + up * math.sin(angle) * rr)
            ring.append(vert)
        rings.append(ring)
    faces = []
    for a, b in zip(rings, rings[1:]):
        for k in range(RING):
            faces.append(bm.faces.new((a[k], a[(k + 1) % RING], b[(k + 1) % RING], b[k])))
    caps = [bm.faces.new(list(reversed(rings[0]))), bm.faces.new(rings[-1])]
    along = [0.0]
    for p, q in zip(path, path[1:]):
        along.append(along[-1] + (q - p).length)
    for i, ring in enumerate(rings):
        for k, vert in enumerate(ring):
            vert[grain] = (along[i], math.cos(math.tau * k / RING) * 0.3, math.sin(math.tau * k / RING) * 0.3)
            vert[ends] = 0.0
    for cap in caps:
        for vert in cap.verts:
            vert[ends] = 1.0
    return rings


def spline(points, count):
    result = []
    for i in range(count):
        t = i / (count - 1) * (len(points) - 1)
        j = min(int(t), len(points) - 2)
        f = t - j
        p0, p1, p2, p3 = points[max(j - 1, 0)], points[j], points[j + 1], points[min(j + 2, len(points) - 1)]
        result.append(0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3))
    return result


VARIANTS = [
    {'points': [(-1.7, 0, 0.16), (-0.6, 0.12, 0.15), (0.5, -0.08, 0.13), (1.7, 0.1, 0.1)], 'radius': (0.17, 0.09), 'flare': 0.55, 'branches': [(0.35, (0.4, 0.9, 0.18), 0.05, 0.9), (0.7, (0.1, -0.8, 0.25), 0.035, 0.6)]},
    {'points': [(-1.1, 0, 0.1), (-0.2, 0.18, 0.09), (0.6, 0.05, 0.08), (1.2, -0.2, 0.06)], 'radius': (0.1, 0.05), 'flare': 0.2, 'branches': [(0.55, (0.2, 0.7, 0.1), 0.03, 0.55)]},
    {'points': [(-0.9, 0, 0.07), (-0.2, -0.1, 0.065), (0.4, 0.06, 0.06), (0.95, 0.2, 0.05)], 'radius': (0.07, 0.035), 'flare': 0.0, 'branches': [(0.3, (-0.1, -0.6, 0.06), 0.022, 0.4), (0.62, (0.3, 0.5, 0.06), 0.02, 0.35)]},
]

wood = driftwood_material()
objects = []
for index, variant in enumerate(VARIANTS):
    bm = bmesh.new()
    grain = bm.verts.layers.float_vector.new('grain')
    ends = bm.verts.layers.float.new('end')
    control = [Vector(p) for p in variant['points']]
    path = spline(control, 48)
    r0, r1 = variant['radius']
    radius = [r0 + (r1 - r0) * (i / 47) ** 0.8 for i in range(48)]
    tube(bm, grain, ends, path, radius, index * 3.1, variant['flare'])
    for share, direction, branch_radius, length in variant['branches']:
        root = path[int(share * 47)]
        direction = Vector(direction).normalized()
        tip = root + direction * length
        bend = root + direction * length * 0.5 + Vector((0, 0, 0.04))
        branch_path = spline([root - direction * 0.03, bend, tip], 14)
        tube(bm, grain, ends, branch_path, [branch_radius * (1 - 0.6 * i / 13) for i in range(14)], index + share * 7)
    mesh = bpy.data.meshes.new(f'driftwood{index}')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f'Driftwood{index}', mesh)
    scene.collection.objects.link(obj)
    low = min(v.co.z for v in mesh.vertices)
    for v in mesh.vertices:
        v.co.z -= low + 0.02
    mesh.materials.append(wood)
    for poly in mesh.polygons:
        poly.use_smooth = True
    obj.location.y = (index - 1) * 2.2
    objects.append(obj)

bpy.ops.object.select_all(action='DESELECT')
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.join()
joined = bpy.context.active_object
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
ground = bpy.context.active_object
sand = bpy.data.materials.new('sand')
sand.use_nodes = True
sand.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.48, 0.38, 1)
ground.data.materials.append(sand)

image = bpy.data.images.new('colour', atlas, atlas, alpha=False, float_buffer=True)
occlusion = bpy.data.images.new('occlusion', atlas, atlas, alpha=False, float_buffer=True)


def bake(kind, target):
    tex = wood.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = target
    wood.node_tree.nodes.active = tex
    bpy.ops.object.select_all(action='DESELECT')
    joined.select_set(True)
    bpy.context.view_layer.objects.active = joined
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type=kind)
    wood.node_tree.nodes.remove(tex)
    return np.array(target.pixels[:], np.float32).reshape(atlas, atlas, 4)


colour = bake('DIFFUSE', image)
ao = bake('AO', occlusion)
final = colour.copy()
final[:, :, :3] = colour[:, :, :3] * (0.3 + 0.7 * ao[:, :, :1])
linear = np.clip(final[:, :, :3], 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('driftwood', atlas, atlas, alpha=False)
baked_img.pixels = final.ravel()
baked = bpy.data.materials.new('driftwood_baked')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
bsdf = baked.node_tree.nodes['Principled BSDF']
baked.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.86
joined.data.materials[0] = baked

ground.is_shadow_catcher = True
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = SHADOW_SPAN
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
joined.visible_camera = False
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x, scene.render.resolution_y = SHADOW
strips = []
for index in range(len(VARIANTS)):
    camera.location = (0, (index - 1) * 2.2, 12)
    scene.render.filepath = f'{out}/driftwood_shadow_{index}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW[1], SHADOW[0], 4)[:, :, 3]
    gx = np.linspace(-1, 1, SHADOW[0])[None, :]
    gy = np.linspace(-1, 1, SHADOW[1])[:, None]
    fade = np.clip((np.sqrt(gx ** 2 + gy ** 2) - 0.7) / 0.28, 0, 1)
    strips.append(alpha * (1 - fade * fade * (3 - 2 * fade)))
stack = np.concatenate(strips, axis=0)
rgba = np.zeros((stack.shape[0], SHADOW[0], 4), np.float32)
rgba[:, :, 3] = stack / max(float(stack.max()), 1e-6)
decal = bpy.data.images.new('driftwood_shadow', SHADOW[0], stack.shape[0], alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/driftwood-shadow.png'
decal.file_format = 'PNG'
decal.save()

joined.visible_camera = True
bpy.data.objects.remove(ground)
bpy.ops.object.select_all(action='DESELECT')
joined.select_set(True)
bpy.context.view_layer.objects.active = joined
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='LOOSE')
bpy.ops.object.mode_set(mode='OBJECT')
pieces = sorted(bpy.context.selected_objects, key=lambda o: sum(v.co.y for v in o.data.vertices) / max(len(o.data.vertices), 1) + o.location.y)
print('PIECES', len(pieces))
for obj in bpy.context.selected_objects:
    obj.select_set(False)
groups = {0: [], 1: [], 2: []}
for obj in pieces:
    centre = sum((obj.matrix_world @ v.co).y for v in obj.data.vertices) / len(obj.data.vertices)
    groups[min(range(3), key=lambda i: abs(centre - (i - 1) * 2.2))].append(obj)
for index, members in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in members:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = members[0]
    bpy.ops.object.join()
    merged = bpy.context.active_object
    merged.name = f'Driftwood{index}'
    for v in merged.data.vertices:
        v.co.y += merged.location.y - (index - 1) * 2.2
    merged.location = (0, 0, 0)
bpy.ops.object.select_all(action='SELECT')
for obj in bpy.context.selected_objects:
    if not obj.name.startswith('Driftwood'):
        obj.select_set(False)
bpy.ops.export_scene.gltf(filepath=f'{out}/driftwood.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

camera.location = (2.4, -3.2, 1.6)
camera.rotation_euler = (math.radians(68), 0, math.radians(36))
camera_data.type = 'PERSP'
camera_data.lens = 40
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 900, 520
bpy.ops.mesh.primitive_plane_add(size=20, location=(0, 0, 0))
bpy.context.active_object.data.materials.append(sand)
for index, name in enumerate(['Driftwood0', 'Driftwood1', 'Driftwood2']):
    bpy.data.objects[name].location = (0, (index - 1) * 1.4, 0)
scene.render.filepath = f'{out}/driftwood_preview.png'
bpy.ops.render.render(write_still=True)
print('DRIFTWOOD', [len(bpy.data.objects[n].data.vertices) for n in ['Driftwood0', 'Driftwood1', 'Driftwood2']], float(final[:, :, :3].mean()))
