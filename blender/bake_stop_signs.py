import bpy, bmesh, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
DENSITY = 1000
RADIUS = 0.38 / math.cos(math.pi / 8)
POLE_RADIUS = 0.03
POLE_TOP = 3.3
BURY = 0.1
SIGN_CENTRE = 2.55
PLATE = 0.003
SHADOW = 128
SHADOW_SPAN = 2.4
SPACING = 2.0
BLADE = (0.91, 0.15)
BLADE_ROW = 168
BLADE_ATLAS = (1024, 2048)
NAMES = [
    'Cross Creek Ave', 'Webb Way', 'Main St', 'Civic Center Way', 'Rambla Ave', 'Surfrider St',
    'Colony Rd', 'Sunset Blvd', 'Topanga St', 'Canyon Crest Dr', 'Harbor Blvd', 'Pacific Coast Hwy',
]
WHITE = (0.92, 0.92, 0.9)
RED = (0.62, 0.035, 0.04)
GREEN = (0.0, 0.32, 0.17)
VARIANTS = [{'fade': 0.12, 'seed': 11}, {'fade': 0.5, 'seed': 23}]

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


def emission(name, colour):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes['Principled BSDF'])
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*[c ** 2.2 for c in colour], 1)
    mat.node_tree.links.new(emit.outputs[0], nodes['Material Output'].inputs['Surface'])
    return mat


def octagon(name, radius, z, colour):
    bm = bmesh.new()
    verts = [bm.verts.new((radius * math.cos(math.pi / 8 + k * math.pi / 4), radius * math.sin(math.pi / 8 + k * math.pi / 4), z)) for k in range(8)]
    bm.faces.new(verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(emission(name, colour))
    return obj


def rectangle(name, width, height, z, colour):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, z))
    plane = bpy.context.active_object
    plane.name = name
    plane.scale = (width, height, 1)
    plane.data.materials.append(emission(name, colour))
    return plane


def text(body, size, colour, z, fit=None, y=0.0):
    curve = bpy.data.curves.new(body, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.space_character = 1.06
    obj = bpy.data.objects.new(body, curve)
    obj.location = (0, y, z)
    scene.collection.objects.link(obj)
    obj.data.materials.append(emission(body, colour))
    bpy.context.view_layer.update()
    if fit and obj.dimensions.x > fit:
        obj.scale.x = fit / obj.dimensions.x
    return obj


def value_noise(shape, cells, seed):
    local = np.random.default_rng(seed)
    grid = local.random((cells[0] + 2, cells[1] + 2))
    ys = np.linspace(0, cells[0], shape[0])
    xs = np.linspace(0, cells[1], shape[1])
    y0, x0 = np.floor(ys).astype(int), np.floor(xs).astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = fy * fy * (3 - 2 * fy), fx * fx * (3 - 2 * fx)
    a, b = grid[y0][:, x0], grid[y0][:, x0 + 1]
    c, d = grid[y0 + 1][:, x0], grid[y0 + 1][:, x0 + 1]
    top = a + (b - a) * fx[None, :]
    bottom = c + (d - c) * fx[None, :]
    return top + (bottom - top) * fy[:, None]


def weather(rgb, seed, fade, scratches=40):
    h, w = rgb.shape[:2]
    redness = np.clip((rgb[:, :, 0] - rgb[:, :, 1]) * 2, 0, 1)
    bleach = fade * (0.7 + 0.6 * value_noise((h, w), (3, 3), seed))
    pink = np.array([0.78, 0.36, 0.34])
    rgb = rgb + (pink - rgb) * (bleach * redness)[:, :, None]
    grime = value_noise((h, w), (50, 50), seed + 1) * 0.5 + value_noise((h, w), (7, 7), seed + 2) * 0.5
    rgb = rgb * (0.86 + 0.16 * grime)[:, :, None]
    yy, xx = np.mgrid[0:h, 0:w]
    drip = np.clip((h - yy) / h, 0, 1) * value_noise((h, w), (2, 60), seed + 3)
    rgb = rgb * (1 - 0.12 * drip)[:, :, None]
    local = np.random.default_rng(seed)
    for _ in range(scratches):
        x0, y0 = local.integers(0, w), local.integers(0, h)
        angle = local.uniform(0, math.pi)
        for t in range(local.integers(w // 30, w // 6)):
            x, y = int(x0 + math.cos(angle) * t), int(y0 + math.sin(angle) * t)
            if 0 <= x < w and 0 <= y < h:
                rgb[y, x] = rgb[y, x] * 0.6 + 0.4 * np.array([0.75, 0.74, 0.72])
    for _ in range(3):
        cx, cy, r = local.integers(w // 5, w * 4 // 5), local.integers(h // 5, h * 4 // 5), local.integers(3, 9)
        rgb[(xx - cx) ** 2 + (yy - cy) ** 2 < r * r] *= 0.55
    return np.clip(rgb, 0, 1)


def render(path, width, height, ortho):
    camera_data.ortho_scale = ortho
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(path)
    return np.array(shot.pixels[:], np.float64).reshape(height, width, 4)[:, :, :3]


def clear_scene():
    for obj in list(scene.objects):
        if obj.type != 'CAMERA':
            bpy.data.objects.remove(obj)


def as_image(name, rgb):
    image = bpy.data.images.new(name, rgb.shape[1], rgb.shape[0], alpha=False)
    image.pixels.foreach_set(np.concatenate([rgb, np.ones(rgb.shape[:2] + (1,))], axis=2).astype(np.float32).ravel())
    return image


scene.view_settings.view_transform = 'Standard'
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('cam', camera_data)
camera.location = (0, 0, 5)
scene.collection.objects.link(camera)
scene.camera = camera
scene.cycles.samples = 16

faces = []
for index, variant in enumerate(VARIANTS):
    clear_scene()
    octagon('border', RADIUS, 0.0, WHITE)
    octagon('field', RADIUS - 0.024, 0.001, RED)
    text('STOP', 0.33, WHITE, 0.002, fit=0.6)
    side = int(2 * RADIUS * DENSITY)
    rgb = render(f'{out}/stop_face_{index}.png', side, side, 2 * RADIUS)
    faces.append(as_image(f'stop_{index}', weather(rgb, variant['seed'], variant['fade'])))

rows = []
for index, name in enumerate(NAMES):
    clear_scene()
    rectangle('blade_border', *BLADE, 0.0, WHITE)
    rectangle('blade_field', BLADE[0] - 0.014, BLADE[1] - 0.014, 0.001, GREEN)
    text(name, 0.078, WHITE, 0.002, fit=BLADE[0] - 0.07, y=-0.004)
    rgb = render(f'{out}/blade_{index}.png', BLADE_ATLAS[0], BLADE_ROW, BLADE[0])
    rows.append(weather(rgb, 300 + index, 0.0, 6))
blade_atlas = np.zeros((BLADE_ATLAS[1], BLADE_ATLAS[0], 4), np.float32)
blade_atlas[:, :, :3] = GREEN
blade_atlas[:, :, 3] = 1
for index, rgb in enumerate(rows):
    blade_atlas[index * BLADE_ROW:(index + 1) * BLADE_ROW, :, :3] = rgb
blade_img = bpy.data.images.new('street_blades', *BLADE_ATLAS, alpha=False)
blade_img.pixels.foreach_set(blade_atlas.ravel())
blade_img.filepath_raw = f'{out}/street-blades.png'
blade_img.file_format = 'PNG'
blade_img.save()
clear_scene()

world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world
scene.cycles.samples = samples


def galvanised(name, rust_height):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    spangle = nodes.new('ShaderNodeTexVoronoi')
    spangle.inputs['Scale'].default_value = 110
    links.new(coord.outputs['Object'], spangle.inputs['Vector'])
    blotch = nodes.new('ShaderNodeTexNoise')
    blotch.inputs['Scale'].default_value = 6
    blotch.inputs['Detail'].default_value = 8
    links.new(coord.outputs['Object'], blotch.inputs['Vector'])
    mixer = nodes.new('ShaderNodeMath')
    mixer.operation = 'MULTIPLY_ADD'
    links.new(spangle.outputs['Distance'], mixer.inputs[0])
    mixer.inputs[1].default_value = 0.3
    links.new(blotch.outputs['Fac'], mixer.inputs[2])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.24, 0.24, 0.23, 1)
    ramp.color_ramp.elements[1].color = (0.5, 0.5, 0.48, 1)
    links.new(mixer.outputs[0], ramp.inputs['Fac'])
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    low = nodes.new('ShaderNodeMapRange')
    low.inputs['From Min'].default_value = rust_height
    low.inputs['From Max'].default_value = 0.0
    links.new(split.outputs['Z'], low.inputs['Value'])
    rusty = nodes.new('ShaderNodeMix')
    rusty.data_type = 'RGBA'
    links.new(low.outputs['Result'], rusty.inputs['Factor'])
    links.new(ramp.outputs['Color'], rusty.inputs[6])
    rusty.inputs[7].default_value = (0.16, 0.09, 0.045, 1)
    links.new(rusty.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.5
    return mat


def face_material(index):
    mat = bpy.data.materials.new(f'face_{index}')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = faces[index]
    uv = nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'Face'
    links.new(uv.outputs['UV'], tex.inputs['Vector'])
    links.new(tex.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45
    return mat


steel = galvanised('steel', 0.3)
backing = galvanised('backing', 0.001)
plates = [face_material(index) for index in range(len(VARIANTS))]
materials = [steel, backing, *plates]


def plate_mesh(index):
    bm = bmesh.new()
    front = [bm.verts.new((RADIUS * math.cos(math.pi / 8 + k * math.pi / 4), 0, RADIUS * math.sin(math.pi / 8 + k * math.pi / 4))) for k in range(8)]
    back = [bm.verts.new((v.co.x, PLATE, v.co.z)) for v in front]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for k in range(8):
        bm.faces.new((back[k], back[(k + 1) % 8], front[(k + 1) % 8], front[k]))
    mesh = bpy.data.meshes.new(f'plate_{index}')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(f'plate_{index}', mesh)
    scene.collection.objects.link(obj)
    obj.location = (0, -POLE_RADIUS - 0.012 - PLATE, SIGN_CENTRE)
    obj.data.materials.append(backing)
    obj.data.materials.append(plates[index])
    face_uv = obj.data.uv_layers.new(name='Face')
    for poly in obj.data.polygons:
        front_face = poly.normal.y < -0.9
        poly.material_index = 1 if front_face else 0
        for loop_index in poly.loop_indices:
            co = obj.data.vertices[obj.data.loops[loop_index].vertex_index].co
            face_uv.data[loop_index].uv = (co.x / (2 * RADIUS) + 0.5, co.z / (2 * RADIUS) + 0.5) if front_face else (0.0, 0.0)
    return obj


def part(maker, material, **kwargs):
    maker(**kwargs)
    obj = bpy.context.active_object
    obj.data.materials.append(material)
    return obj


built = []
for index in range(len(VARIANTS)):
    parts = [
        part(bpy.ops.mesh.primitive_cylinder_add, steel, radius=POLE_RADIUS, depth=POLE_TOP + BURY, vertices=20, location=(0, 0, (POLE_TOP - BURY) / 2)),
        part(bpy.ops.mesh.primitive_cylinder_add, steel, radius=POLE_RADIUS * 1.15, depth=0.05, vertices=20, location=(0, 0, POLE_TOP + 0.02)),
        plate_mesh(index),
    ]
    for z in (SIGN_CENTRE + 0.24, SIGN_CENTRE - 0.24):
        parts.append(part(bpy.ops.mesh.primitive_torus_add, steel, major_radius=POLE_RADIUS + 0.006, minor_radius=0.004, location=(0, 0, z)))
        parts.append(part(bpy.ops.mesh.primitive_cylinder_add, steel, radius=0.011, depth=0.02, vertices=10, location=(0, -POLE_RADIUS - 0.012 - PLATE - 0.006, z), rotation=(math.pi / 2, 0, 0)))
    for obj in parts:
        if 'Face' not in obj.data.uv_layers:
            obj.data.uv_layers.new(name='Face')
    bpy.ops.object.select_all(action='DESELECT')
    for obj in parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = f'StopPost{index}'
    joined.location.x += index * SPACING
    joined.data.uv_layers.active = joined.data.uv_layers.new(name='Bake')
    built.append(joined)

bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.003)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=20, location=(1, 0, 0))
ground = bpy.context.active_object
concrete = bpy.data.materials.new('concrete')
concrete.use_nodes = True
concrete.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.31, 0.29, 1)
ground.data.materials.append(concrete)

colour_img = bpy.data.images.new('colour', atlas, atlas, alpha=False, float_buffer=True)
ao_img = bpy.data.images.new('occlusion', atlas, atlas, alpha=False, float_buffer=True)


def bake(kind, target):
    for mat in materials:
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = target
        uv = mat.node_tree.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'Bake'
        mat.node_tree.links.new(uv.outputs['UV'], node.inputs['Vector'])
        mat.node_tree.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    for obj in built:
        obj.select_set(True)
        obj.data.uv_layers.active = obj.data.uv_layers['Bake']
    bpy.context.view_layer.objects.active = built[0]
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type=kind)
    for mat in materials:
        for node in [n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image == target]:
            mat.node_tree.nodes.remove(node)
    return np.array(target.pixels[:], np.float32).reshape(atlas, atlas, 4)


colour = bake('DIFFUSE', colour_img)
ao = bake('AO', ao_img)
print('BAKE', float(colour[:, :, :3].mean()), float(ao[:, :, 0].mean()))
final = colour.copy()
final[:, :, 3] = 1
linear = np.clip(colour[:, :, :3] * (0.4 + 0.6 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('stop_signs', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('stop_signs')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45

ground.is_shadow_catcher = True
camera.rotation_euler = (0, 0, 0)
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
camera_data.ortho_scale = SHADOW_SPAN
scene.render.resolution_x = scene.render.resolution_y = SHADOW
for obj in built:
    obj.visible_camera = False
camera.location = (0, 0, 10)
scene.render.filepath = f'{out}/stop_shadow.png'
bpy.ops.render.render(write_still=True)
shot = bpy.data.images.load(scene.render.filepath)
alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
grid = np.linspace(-1, 1, SHADOW)
fade = np.clip((np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2) - 0.6) / 0.38, 0, 1)
alpha = alpha * (1 - fade * fade * (3 - 2 * fade))
rgba = np.zeros((SHADOW, SHADOW, 4), np.float32)
rgba[:, :, 3] = alpha / max(float(alpha.max()), 1e-6)
decal = bpy.data.images.new('stop_shadow_decal', SHADOW, SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/stop-sign-shadow.png'
decal.file_format = 'PNG'
decal.save()

bpy.data.objects.remove(ground)
for index, obj in enumerate(built):
    obj.visible_camera = True
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    for layer in [layer.name for layer in obj.data.uv_layers if layer.name != 'Bake']:
        obj.data.uv_layers.remove(obj.data.uv_layers[layer])
    obj.data.uv_layers['Bake'].active_render = True
    obj.location.x -= index * SPACING
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/stop-signs.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

for index, obj in enumerate(built):
    obj.location.x = index * 1.2 - 0.6
camera.location = (0, -4.2, 2.3)
camera.rotation_euler = (math.radians(88), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 40
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 800, 900
bpy.ops.mesh.primitive_plane_add(size=20)
bpy.context.active_object.data.materials.append(concrete)
scene.render.filepath = f'{out}/stop_preview.png'
bpy.ops.render.render(write_still=True)
print('STOPS', [len(o.data.vertices) for o in built])
