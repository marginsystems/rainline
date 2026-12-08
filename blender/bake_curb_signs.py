import bpy, bmesh, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
DENSITY = 1100
POST = 0.051
POST_HEIGHT = 3.0
BURY = 0.1
SHADOW = 128
SHADOW_SPAN = 2.4
SPACING = 2.0
HOLE_PITCH = 0.0254
SLOT_WIDTH = 0.0055
BOLT_RADIUS = 0.009
BOLT_DEPTH = 0.012
SIGN_GAP = 0.04
WEATHER: dict[str, float] = {'desaturate': 0.6, 'grime_base': 0.88, 'grime_span': 0.14, 'scratch_keep': 0.6, 'scratch_tint': 0.4}
WHITE = (0.93, 0.93, 0.9)
BLACK = (0.04, 0.04, 0.045)
RED = (0.72, 0.05, 0.05)
GREEN = (0.0, 0.42, 0.2)

SIGNS = {
    'speed': {'size': (0.61, 0.76), 'border': BLACK, 'lines': [('SPEED', 0.1, 0.25, BLACK), ('LIMIT', 0.1, 0.12, BLACK), ('25', 0.34, -0.13, BLACK)], 'arrow': None},
    'noparking': {'size': (0.3, 0.46), 'border': RED, 'lines': [('NO', 0.07, 0.16, RED), ('PARKING', 0.05, 0.085, RED), ('ANY', 0.05, 0.015, RED), ('TIME', 0.05, -0.055, RED)], 'arrow': (RED, -0.15)},
    'twohour': {'size': (0.3, 0.46), 'border': GREEN, 'lines': [('2', 0.12, 0.14, GREEN), ('HOUR', 0.05, 0.045, GREEN), ('PARKING', 0.045, -0.01, GREEN), ('8AM TO 6PM', 0.03, -0.07, GREEN), ('EXCEPT SUNDAY', 0.024, -0.115, GREEN)], 'arrow': (GREEN, -0.17)},
    'sweeping': {'size': (0.3, 0.46), 'border': RED, 'lines': [('NO PARKING', 0.04, 0.17, RED), ('8 AM TO 10 AM', 0.032, 0.11, RED), ('TUESDAY', 0.05, 0.035, RED), ('STREET', 0.038, -0.05, RED), ('SWEEPING', 0.038, -0.1, RED)], 'arrow': (RED, -0.17)},
}
POSTS = [('speed',), ('noparking', 'sweeping'), ('twohour', 'sweeping')]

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


def emission(name: str, colour: tuple[float, float, float]) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes['Principled BSDF'])
    emit = nodes.new('ShaderNodeEmission')
    emit.inputs['Color'].default_value = (*[c ** 2.2 for c in colour], 1)
    mat.node_tree.links.new(emit.outputs[0], nodes['Material Output'].inputs['Surface'])
    return mat


def flat_plane(name: str, width: float, height: float, z: float, colour: tuple[float, float, float], y: float = 0.0) -> bpy.types.Object:
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, y, z))
    plane = bpy.context.active_object
    plane.name = name
    plane.scale = (width, height, 1)
    plane.data.materials.append(emission(name, colour))
    return plane


def text(body: str, size: float, y: float, colour: tuple[float, float, float], z: float, fit: float) -> bpy.types.Object:
    curve = bpy.data.curves.new(body, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.space_character = 1.04
    obj = bpy.data.objects.new(body, curve)
    obj.location = (0, y, z)
    scene.collection.objects.link(obj)
    obj.data.materials.append(emission(body, colour))
    bpy.context.view_layer.update()
    if obj.dimensions.x > fit:
        obj.scale.x = fit / obj.dimensions.x
    return obj


def double_arrow(colour: tuple[float, float, float], y: float, width: float, z: float) -> bpy.types.Object:
    bm = bmesh.new()
    half, shaft, head, tip = width / 2, 0.006, 0.022, 0.04
    outline = [(-half, 0), (-half + tip, head), (-half + tip, shaft), (half - tip, shaft), (half - tip, head), (half, 0),
               (half - tip, -head), (half - tip, -shaft), (-half + tip, -shaft), (-half + tip, -head)]
    bm.faces.new([bm.verts.new((x, y + yy, z)) for x, yy in outline])
    mesh = bpy.data.meshes.new('arrow')
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('arrow', mesh)
    scene.collection.objects.link(obj)
    obj.data.materials.append(emission('arrow', colour))
    return obj


def value_noise(shape: tuple[int, int], cells: tuple[int, int], seed: int) -> np.ndarray:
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


def weather(rgb: np.ndarray, seed: int) -> np.ndarray:
    h, w = rgb.shape[:2]
    luma = rgb @ np.array([0.3, 0.59, 0.11])
    fade = 0.12 + 0.2 * value_noise((h, w), (3, 3), seed)
    rgb = rgb + (luma[:, :, None] - rgb) * fade[:, :, None] * WEATHER['desaturate']
    grime = value_noise((h, w), (40, 30), seed + 1) * 0.5 + value_noise((h, w), (6, 6), seed + 2) * 0.5
    rgb = rgb * (WEATHER['grime_base'] + WEATHER['grime_span'] * grime)[:, :, None]
    yy, xx = np.mgrid[0:h, 0:w]
    streak = value_noise((h, w), (2, 40), seed + 3) * np.clip((h - yy) / h, 0, 1)
    rgb = rgb * (1 - 0.1 * streak)[:, :, None]
    local = np.random.default_rng(seed)
    for _ in range(18):
        x0, y0 = local.integers(0, w), local.integers(0, h)
        angle = local.uniform(0, math.pi)
        for t in range(local.integers(w // 25, w // 6)):
            x, y = int(x0 + math.cos(angle) * t), int(y0 + math.sin(angle) * t)
            if 0 <= x < w and 0 <= y < h:
                rgb[y, x] = rgb[y, x] * WEATHER['scratch_keep'] + WEATHER['scratch_tint'] * np.array([0.72, 0.72, 0.7])
    if local.random() < 0.6:
        cx, cy = local.integers(w // 6, w * 5 // 6), local.integers(h // 6, h * 5 // 6)
        sw, sh = local.integers(w // 8, w // 4), local.integers(h // 14, h // 9)
        patch = (np.abs(xx - cx) < sw // 2) & (np.abs(yy - cy) < sh // 2) & (value_noise((h, w), (25, 25), seed + 9) > 0.3)
        rgb[patch] = rgb[patch] * 0.35 + 0.65 * np.array([0.78, 0.76, 0.7])
    for hy in (int(h * 0.06), int(h * 0.94)):
        hole = ((xx - w // 2) ** 2 + (yy - hy) ** 2) < (w * 0.018) ** 2
        rgb[hole] = (0.28, 0.28, 0.29)
    return np.clip(rgb, 0, 1)


scene.view_settings.view_transform = 'Standard'
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('cam', camera_data)
camera.location = (0, 0, 5)
scene.collection.objects.link(camera)
scene.camera = camera
scene.cycles.samples = 16
faces = {}
for index, (name, sign) in enumerate(SIGNS.items()):
    for obj in list(scene.objects):
        if obj.type != 'CAMERA':
            bpy.data.objects.remove(obj)
    w, h = sign['size']
    flat_plane('edge', w, h, 0.0, WHITE)
    inset = 0.012
    flat_plane('border', w - 2 * inset, h - 2 * inset, 0.001, sign['border'])
    flat_plane('field', w - 2 * inset - 0.016, h - 2 * inset - 0.016, 0.002, WHITE)
    for body, size, y, colour in sign['lines']:
        text(body, size, y, colour, 0.003, w - 0.06)
    if sign['arrow']:
        double_arrow(sign['arrow'][0], sign['arrow'][1], w - 0.07, 0.003)
    camera_data.ortho_scale = max(w, h)
    scene.render.resolution_x = int(w * DENSITY)
    scene.render.resolution_y = int(h * DENSITY)
    scene.render.filepath = f'{out}/face_{name}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    pixels = np.array(shot.pixels[:], np.float64).reshape(scene.render.resolution_y, scene.render.resolution_x, 4)[:, :, :3]
    worn = weather(pixels, 400 + index)
    image = bpy.data.images.new(f'worn_{name}', scene.render.resolution_x, scene.render.resolution_y, alpha=False)
    image.pixels.foreach_set(np.concatenate([worn, np.ones(worn.shape[:2] + (1,))], axis=2).astype(np.float32).ravel())
    faces[name] = image
for obj in list(scene.objects):
    if obj.type != 'CAMERA':
        bpy.data.objects.remove(obj)

world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world
scene.cycles.samples = samples


def math_node(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, operation: str, a: bpy.types.NodeSocket | float, b: bpy.types.NodeSocket | float | None = None, clamp: bool = False) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMath')
    node.operation = operation
    node.use_clamp = clamp
    for slot, value in ((0, a), (1, b)):
        if value is None:
            continue
        if isinstance(value, float):
            node.inputs[slot].default_value = value
        else:
            links.new(value, node.inputs[slot])
    return node.outputs[0]


def telespar() -> bpy.types.Material:
    mat = bpy.data.materials.new('telespar')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Object'], split.inputs[0])
    blotch = nodes.new('ShaderNodeTexNoise')
    blotch.inputs['Scale'].default_value = 9
    blotch.inputs['Detail'].default_value = 8
    links.new(coord.outputs['Object'], blotch.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.22, 0.22, 0.21, 1)
    ramp.color_ramp.elements[1].color = (0.46, 0.46, 0.44, 1)
    links.new(blotch.outputs['Fac'], ramp.inputs['Fac'])
    across = math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'ABSOLUTE', split.outputs['X']), math_node(nodes, links, 'ABSOLUTE', split.outputs['Y']))
    centred = math_node(nodes, links, 'LESS_THAN', across, SLOT_WIDTH)
    pitch = math_node(nodes, links, 'FRACT', math_node(nodes, links, 'DIVIDE', split.outputs['Z'], HOLE_PITCH))
    row = math_node(nodes, links, 'LESS_THAN', math_node(nodes, links, 'ABSOLUTE', math_node(nodes, links, 'SUBTRACT', pitch, 0.5)), 0.2)
    hole = math_node(nodes, links, 'MULTIPLY', centred, row)
    geo = nodes.new('ShaderNodeNewGeometry')
    world_split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], world_split.inputs[0])
    low = nodes.new('ShaderNodeMapRange')
    low.inputs['From Min'].default_value = 0.3
    low.inputs['From Max'].default_value = 0.0
    links.new(world_split.outputs['Z'], low.inputs['Value'])
    rusty = nodes.new('ShaderNodeMix')
    rusty.data_type = 'RGBA'
    links.new(low.outputs['Result'], rusty.inputs['Factor'])
    links.new(ramp.outputs['Color'], rusty.inputs[6])
    rusty.inputs[7].default_value = (0.17, 0.09, 0.045, 1)
    holed = nodes.new('ShaderNodeMix')
    holed.data_type = 'RGBA'
    links.new(hole, holed.inputs['Factor'])
    links.new(rusty.outputs[2], holed.inputs[6])
    holed.inputs[7].default_value = (0.01, 0.01, 0.01, 1)
    links.new(holed.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.5
    return mat


def backing_material() -> bpy.types.Material:
    mat = bpy.data.materials.new('backing')
    mat.use_nodes = True
    mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.42, 0.42, 0.4, 1)
    mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45
    return mat


def face_material(name: str) -> bpy.types.Material:
    mat = bpy.data.materials.new(f'face_{name}')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new('ShaderNodeTexImage')
    tex.image = faces[name]
    uv = nodes.new('ShaderNodeUVMap')
    uv.uv_map = 'Face'
    links.new(uv.outputs['UV'], tex.inputs['Vector'])
    links.new(tex.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.5
    return mat


steel = telespar()
backing = backing_material()
plates = {name: face_material(name) for name in SIGNS}
materials = [steel, backing, *plates.values()]
built = []
for index, stack in enumerate(POSTS):
    parts = []
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, POST_HEIGHT / 2 - BURY))
    post = bpy.context.active_object
    post.scale = (POST, POST, POST_HEIGHT)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    post.data.materials.append(steel)
    parts.append(post)
    top = POST_HEIGHT - BURY - 0.05
    for slot, name in enumerate(stack):
        w, h = SIGNS[name]['size']
        centre = top - h / 2 - sum(SIGNS[above]['size'][1] + SIGN_GAP for above in stack[:slot])
        bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -POST / 2 - 0.003 / 2, centre))
        plate = bpy.context.active_object
        plate.scale = (w, 0.003, h)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        plate.data.materials.append(backing)
        plate.data.materials.append(plates[name])
        face_uv = plate.data.uv_layers.new(name='Face')
        for poly in plate.data.polygons:
            front = poly.normal.y < -0.9
            poly.material_index = 1 if front else 0
            for loop_index in poly.loop_indices:
                co = plate.data.vertices[plate.data.loops[loop_index].vertex_index].co
                face_uv.data[loop_index].uv = (co.x / w + 0.5, co.z / h + 0.5) if front else (0.0, 0.0)
        parts.append(plate)
        for bz in (centre + h * 0.44, centre - h * 0.44):
            bpy.ops.mesh.primitive_cylinder_add(radius=BOLT_RADIUS, depth=BOLT_DEPTH, vertices=8, location=(0, -POST / 2 - BOLT_DEPTH / 2, bz), rotation=(math.pi / 2, 0, 0))
            bolt = bpy.context.active_object
            bolt.data.materials.append(steel)
            parts.append(bolt)
    for part in parts:
        for layer in [layer.name for layer in part.data.uv_layers if layer.name != 'Face']:
            part.data.uv_layers.remove(part.data.uv_layers[layer])
        if 'Face' not in part.data.uv_layers:
            part.data.uv_layers.new(name='Face')
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = f'CurbPost{index}'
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

bpy.ops.mesh.primitive_plane_add(size=20, location=(SPACING, 0, 0))
ground = bpy.context.active_object
concrete = bpy.data.materials.new('concrete')
concrete.use_nodes = True
concrete.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.31, 0.29, 1)
ground.data.materials.append(concrete)

colour_img = bpy.data.images.new('colour', atlas, atlas, alpha=False, float_buffer=True)
ao_img = bpy.data.images.new('occlusion', atlas, atlas, alpha=False, float_buffer=True)


def bake(kind: str, target: bpy.types.Image) -> np.ndarray:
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
final = colour.copy()
final[:, :, 3] = 1
linear = np.clip(colour[:, :, :3] * (0.4 + 0.6 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('curb_signs', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('curb_signs')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.5

ground.is_shadow_catcher = True
camera.rotation_euler = (0, 0, 0)
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
camera_data.ortho_scale = SHADOW_SPAN
scene.render.resolution_x = scene.render.resolution_y = SHADOW
for obj in built:
    obj.visible_camera = False
camera.location = (0, 0, 10)
scene.render.filepath = f'{out}/curb_shadow.png'
bpy.ops.render.render(write_still=True)
shot = bpy.data.images.load(scene.render.filepath)
alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
grid = np.linspace(-1, 1, SHADOW)
fade = np.clip((np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2) - 0.6) / 0.38, 0, 1)
alpha = alpha * (1 - fade * fade * (3 - 2 * fade))
rgba = np.zeros((SHADOW, SHADOW, 4), np.float32)
rgba[:, :, 3] = alpha / max(float(alpha.max()), 1e-6)
decal = bpy.data.images.new('curb_shadow_decal', SHADOW, SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/curb-sign-shadow.png'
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
bpy.ops.export_scene.gltf(filepath=f'{out}/curb-signs.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

for index, obj in enumerate(built):
    obj.location.x = (index - 1) * 1.0
camera.location = (0, -4.5, 2.0)
camera.rotation_euler = (math.radians(88), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 40
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 900, 900
bpy.ops.mesh.primitive_plane_add(size=20)
bpy.context.active_object.data.materials.append(concrete)
scene.render.filepath = f'{out}/curb_preview.png'
bpy.ops.render.render(write_still=True)
print('CURBSIGNS', [len(o.data.vertices) for o in built])
