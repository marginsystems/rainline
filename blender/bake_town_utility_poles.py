import bpy, sys, math, random
import numpy as np

args: list[str] = sys.argv[sys.argv.index('--') + 1:]
out: str = args[0]
samples: int = int(args[1])
atlas: int = int(args[2])
SPACING: float = 5.0
HEIGHT: float = 11.0
BURY: float = 0.3
BASE_R: float = 0.15
TOP_R: float = 0.105
SEGMENTS: int = 3
ARM_Z: float = 10.35
PRIMARY_X: tuple[float, float, float] = (-1.0, -0.35, 1.0)
RACK_Z: tuple[float, float] = (8.9, 8.55)
COMM_Z: tuple[float, float] = (6.2, 5.8)

random.seed(0x9013)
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

world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world
scene.cycles.samples = samples
scene.view_settings.view_transform = 'Standard'


def radius_at(z: float) -> float:
    return BASE_R + (TOP_R - BASE_R) * max(z, 0.0) / HEIGHT


def shader(name: str) -> tuple[bpy.types.Material, bpy.types.Nodes, bpy.types.NodeLinks]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes, mat.node_tree.links


def mapped(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, scale: tuple[float, float, float]) -> bpy.types.NodeSocket:
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = scale
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    return mapping.outputs['Vector']


def noise(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, vector: bpy.types.NodeSocket, scale: float, detail: float = 6, roughness: float = 0.55) -> bpy.types.NodeSocket:
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    tex.inputs['Roughness'].default_value = roughness
    links.new(vector, tex.inputs['Vector'])
    return tex.outputs['Fac']


def ramp(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, source: bpy.types.NodeSocket, stops: list[tuple[float, tuple[float, float, float]]]) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeValToRGB')
    elements = node.color_ramp.elements
    elements[0].position, elements[0].color = stops[0][0], (*stops[0][1], 1)
    elements[1].position, elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for position, colour in stops[1:-1]:
        element = elements.new(position)
        element.color = (*colour, 1)
    links.new(source, node.inputs['Fac'])
    return node.outputs['Color']


def mix(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, factor: float | bpy.types.NodeSocket, a: tuple[float, float, float] | bpy.types.NodeSocket, b: tuple[float, float, float] | bpy.types.NodeSocket) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMix')
    node.data_type = 'RGBA'
    node.clamp_factor = True
    if isinstance(factor, float):
        node.inputs['Factor'].default_value = factor
    else:
        links.new(factor, node.inputs['Factor'])
    for slot, value in ((6, a), (7, b)):
        if isinstance(value, tuple):
            node.inputs[slot].default_value = (*value, 1)
        else:
            links.new(value, node.inputs[slot])
    return node.outputs[2]


def math_node(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, op: str, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket | None = None) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMath')
    node.operation = op
    node.use_clamp = True
    for index, value in enumerate((a, b)):
        if value is None:
            continue
        if isinstance(value, (int, float)):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


def height_mask(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, top: float, bottom: float) -> bpy.types.NodeSocket:
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.interpolation_type = 'SMOOTHSTEP'
    span.inputs['From Min'].default_value = top
    span.inputs['From Max'].default_value = bottom
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def weathered_wood() -> bpy.types.Material:
    mat, nodes, links = shader('pole_wood')
    grain_vec = mapped(nodes, links, (14.0, 14.0, 0.35))
    grain = noise(nodes, links, grain_vec, 3.0, 10, 0.62)
    base = ramp(nodes, links, grain, [(0.3, (0.075, 0.06, 0.048)), (0.5, (0.13, 0.112, 0.092)), (0.72, (0.2, 0.183, 0.16))])
    cracks = nodes.new('ShaderNodeTexVoronoi')
    cracks.feature = 'DISTANCE_TO_EDGE'
    cracks.inputs['Scale'].default_value = 5.0
    links.new(mapped(nodes, links, (9.0, 9.0, 0.22)), cracks.inputs['Vector'])
    crack_mask = ramp(nodes, links, cracks.outputs['Distance'], [(0.0, (1, 1, 1)), (0.035, (0, 0, 0))])
    checked = mix(nodes, links, math_node(nodes, links, 'MULTIPLY', crack_mask, 0.85), base, (0.025, 0.02, 0.016))
    creosote = math_node(nodes, links, 'MULTIPLY', height_mask(nodes, links, 1.6, 0.2), noise(nodes, links, mapped(nodes, links, (3, 3, 1.2)), 2.5, 6))
    dark_base = mix(nodes, links, math_node(nodes, links, 'MULTIPLY', creosote, 1.6), checked, (0.035, 0.027, 0.02))
    splash = math_node(nodes, links, 'MULTIPLY', height_mask(nodes, links, 0.45, 0.0), 0.8)
    dirty = mix(nodes, links, splash, dark_base, (0.1, 0.088, 0.07))
    lichen = math_node(nodes, links, 'MULTIPLY', ramp(nodes, links, noise(nodes, links, mapped(nodes, links, (4, 4, 4)), 6.0, 8), [(0.62, (0, 0, 0)), (0.75, (1, 1, 1))]), 0.45)
    final = mix(nodes, links, lichen, dirty, (0.17, 0.18, 0.13))
    bsdf = nodes['Principled BSDF']
    links.new(final, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.92
    return mat


def galvanised(name: str, tone: tuple[float, float, float]) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    spangle = noise(nodes, links, mapped(nodes, links, (1, 1, 1)), 60.0, 4)
    base = ramp(nodes, links, spangle, [(0.35, tuple(c * 0.85 for c in tone)), (0.65, tone)])
    rust = ramp(nodes, links, noise(nodes, links, mapped(nodes, links, (1, 1, 1)), 14.0, 8), [(0.6, (0, 0, 0)), (0.74, (1, 1, 1))])
    final = mix(nodes, links, math_node(nodes, links, 'MULTIPLY', rust, 0.7), base, (0.24, 0.14, 0.08))
    bsdf = nodes['Principled BSDF']
    links.new(final, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.55
    bsdf.inputs['Metallic'].default_value = 0.6
    return mat


def painted(name: str, colour: tuple[float, float, float], roughness: float) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    mottle = noise(nodes, links, mapped(nodes, links, (1, 1, 1)), 5.0, 6)
    base = ramp(nodes, links, mottle, [(0.35, colour), (0.7, tuple(c * 0.86 for c in colour))])
    streaks = noise(nodes, links, mapped(nodes, links, (18, 18, 1.0)), 2.0, 6)
    streaked = mix(nodes, links, math_node(nodes, links, 'MULTIPLY', ramp(nodes, links, streaks, [(0.55, (0, 0, 0)), (0.7, (1, 1, 1))]), 0.55), base, tuple(c * 0.55 for c in colour))
    bsdf = nodes['Principled BSDF']
    links.new(streaked, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def flat(name: str, colour: tuple[float, float, float], roughness: float = 0.6) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    nodes['Principled BSDF'].inputs['Base Color'].default_value = (*colour, 1)
    nodes['Principled BSDF'].inputs['Roughness'].default_value = roughness
    return mat


wood: bpy.types.Material = weathered_wood()
steel = galvanised('steel', (0.5, 0.5, 0.48))
porcelain = painted('porcelain', (0.36, 0.2, 0.11), 0.25)
polymer = painted('polymer', (0.55, 0.56, 0.52), 0.5)
can = painted('transformer', (0.19, 0.21, 0.2), 0.6)
pvc = painted('pvc', (0.5, 0.5, 0.47), 0.7)
black = painted('splice', (0.05, 0.05, 0.05), 0.65)
copper = flat('ground_wire', (0.25, 0.14, 0.08), 0.5)
molding = painted('molding', (0.09, 0.085, 0.075), 0.8)
tag = flat('tag', (0.62, 0.62, 0.6), 0.4)
materials: list[bpy.types.Material] = [wood, steel, porcelain, polymer, can, pvc, black, copper, tag, molding]


def box(name: str, size: tuple[float, float, float], location: tuple[float, float, float], material: bpy.types.Material, rotation: tuple[float, float, float] = (0, 0, 0)) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material)
    return obj


def cylinder(name: str, radius: float, depth: float, location: tuple[float, float, float], material: bpy.types.Material, rotation: tuple[float, float, float] = (0, 0, 0), vertices: int = 12, top: float | None = None) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cone_add(radius1=radius, radius2=radius if top is None else top, depth=depth, vertices=vertices, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(material)
    return obj


def pole_body() -> list[bpy.types.Object]:
    parts = []
    span = (HEIGHT + BURY) / SEGMENTS
    for index in range(SEGMENTS):
        low = -BURY + span * index
        parts.append(cylinder(f'pole{index}', radius_at(low), span, (0, 0, low + span / 2), wood, vertices=14, top=radius_at(low + span)))
    parts.append(cylinder('cap', radius_at(HEIGHT) * 1.02, 0.05, (0, 0, HEIGHT + 0.02), steel, vertices=14))
    parts.append(box('molding', (0.025, 0.018, HEIGHT - 0.6), (-radius_at(5.0) - 0.006, 0, (HEIGHT - 0.6) / 2), molding))
    parts.append(box('tag', (0.004, 0.09, 0.13), (radius_at(1.7) + 0.002, 0, 1.7), tag))
    parts.append(box('tag2', (0.004, 0.07, 0.05), (radius_at(1.95) + 0.002, 0, 1.95), tag))
    for step in range(14):
        z = 2.6 + step * 0.45
        side = 1 if step % 2 == 0 else -1
        parts.append(cylinder(f'step{step}', 0.011, 0.24, (0, side * (radius_at(z) + 0.1), z), steel, rotation=(math.pi / 2, 0, 0), vertices=6))
    return parts


def primary_arm(parts: list[bpy.types.Object]) -> None:
    parts.append(box('arm', (2.44, 0.095, 0.115), (0, -radius_at(ARM_Z) - 0.05, ARM_Z), wood))
    for side in (-1, 1):
        brace = box(f'brace{side}', (0.72, 0.012, 0.04), (side * 0.3, -radius_at(ARM_Z) - 0.05, ARM_Z - 0.3), steel, rotation=(0, -side * math.radians(42), 0))
        parts.append(brace)
    parts.append(cylinder('arm_bolt', 0.012, 0.42, (0, -0.06, ARM_Z), steel, rotation=(math.pi / 2, 0, 0), vertices=6))
    for x in PRIMARY_X:
        parts.append(cylinder(f'pin{x}', 0.012, 0.08, (x, -radius_at(ARM_Z) - 0.05, ARM_Z + 0.09), steel, vertices=6))
        for ring in range(3):
            parts.append(cylinder(f'skirt{x}{ring}', 0.065 - ring * 0.012, 0.04, (x, -radius_at(ARM_Z) - 0.05, ARM_Z + 0.1 + ring * 0.035), porcelain, vertices=12, top=0.05 - ring * 0.012))
        parts.append(cylinder(f'crown{x}', 0.03, 0.03, (x, -radius_at(ARM_Z) - 0.05, ARM_Z + 0.21), porcelain, vertices=10))


def secondary_rack(parts: list[bpy.types.Object]) -> None:
    r = radius_at(RACK_Z[0])
    parts.append(box('rack', (0.03, 0.06, RACK_Z[0] - RACK_Z[1] + 0.25), (r + 0.05, 0, (RACK_Z[0] + RACK_Z[1]) / 2), steel))
    for z in RACK_Z:
        parts.append(cylinder(f'spool{z}', 0.035, 0.07, (r + 0.13, 0, z), porcelain, rotation=(0, 0, 0), vertices=10))
        parts.append(box(f'clevis{z}', (0.12, 0.05, 0.012), (r + 0.11, 0, z + 0.04), steel))
        parts.append(box(f'clevis_b{z}', (0.12, 0.05, 0.012), (r + 0.11, 0, z - 0.04), steel))


def comm_hardware(parts: list[bpy.types.Object]) -> None:
    for z in COMM_Z:
        r = radius_at(z)
        parts.append(box(f'clamp{z}', (0.16, 0.05, 0.04), (r + 0.08, 0, z), steel))
        parts.append(cylinder(f'bolt{z}', 0.011, 0.34, (0, 0, z), steel, rotation=(0, math.pi / 2, 0), vertices=6))


def transformer(parts: list[bpy.types.Object]) -> None:
    z0 = 8.9
    r = radius_at(z0)
    parts.append(box('hanger', (0.03, 0.2, 1.0), (-r - 0.04, 0, z0 + 0.4), steel))
    parts.append(cylinder('tank', 0.27, 0.9, (-r - 0.34, 0, z0 + 0.45), can, vertices=20))
    parts.append(cylinder('lid', 0.285, 0.05, (-r - 0.34, 0, z0 + 0.92), can, vertices=20))
    parts.append(cylinder('bottom', 0.255, 0.04, (-r - 0.34, 0, z0 - 0.01), can, vertices=20))
    for fin in range(5):
        angle = math.radians(-60 + fin * 30)
        parts.append(box(f'fin{fin}', (0.06, 0.012, 0.62), (-r - 0.34 + math.cos(angle + math.pi) * 0.29, math.sin(angle + math.pi) * 0.29, z0 + 0.45), can, rotation=(0, 0, angle)))
    for side in (-1, 1):
        parts.append(cylinder(f'hv{side}', 0.03, 0.18, (-r - 0.34 + side * 0.1, 0, z0 + 1.03), polymer, vertices=10))
        parts.append(cylinder(f'lv{side}', 0.022, 0.1, (-r - 0.34 + side * 0.1, -0.24, z0 + 0.75), porcelain, rotation=(math.pi / 2, 0, 0), vertices=8))
    parts.append(box('cutout', (0.05, 0.06, 0.36), (-0.75, -radius_at(ARM_Z) - 0.18, ARM_Z - 0.12), polymer, rotation=(0, math.radians(18), 0)))
    parts.append(box('arrester', (0.05, 0.05, 0.24), (0.65, -radius_at(ARM_Z) - 0.18, ARM_Z - 0.1), polymer))
    parts.append(box('cutout_bracket', (0.5, 0.03, 0.03), (-0.5, -radius_at(ARM_Z) - 0.12, ARM_Z - 0.06), steel))
    parts.append(cylinder('lead', 0.008, 1.3, (-r - 0.2, -0.12, ARM_Z - 0.45), copper, rotation=(0, math.radians(-28), 0), vertices=5))


def splice_and_riser(parts: list[bpy.types.Object]) -> None:
    z = COMM_Z[1] - 0.45
    r = radius_at(z)
    parts.append(cylinder('splice', 0.09, 0.7, (r + 0.18, 0, z), black, rotation=(math.pi / 2, 0, 0), vertices=14))
    parts.append(cylinder('splice_end', 0.1, 0.06, (r + 0.18, 0.36, z), black, rotation=(math.pi / 2, 0, 0), vertices=14))
    parts.append(cylinder('splice_end2', 0.1, 0.06, (r + 0.18, -0.36, z), black, rotation=(math.pi / 2, 0, 0), vertices=14))
    riser_r = 0.045
    parts.append(cylinder('riser', riser_r, 4.8, (-0.02, -radius_at(2.0) - riser_r, 2.4 - BURY / 2), pvc, vertices=12))
    parts.append(cylinder('weatherhead', 0.06, 0.18, (-0.02, -radius_at(4.8) - riser_r - 0.03, 4.8), pvc, rotation=(math.radians(30), 0, 0), vertices=12))
    for z_strap in (0.9, 2.0, 3.1, 4.2):
        parts.append(box(f'strap{z_strap}', (0.12, 0.012, 0.03), (-0.02, -radius_at(z_strap) - riser_r * 2, z_strap), steel))
    parts.append(box('meter_board', (0.3, 0.02, 0.45), (0.0, radius_at(2.1) + 0.012, 2.1), wood))
    parts.append(box('box', (0.22, 0.1, 0.3), (0.0, radius_at(2.1) + 0.07, 2.1), can))


def tangent() -> list[bpy.types.Object]:
    parts = pole_body()
    primary_arm(parts)
    secondary_rack(parts)
    comm_hardware(parts)
    return parts


def with_transformer() -> list[bpy.types.Object]:
    parts = tangent()
    transformer(parts)
    return parts


def with_splice() -> list[bpy.types.Object]:
    parts = tangent()
    splice_and_riser(parts)
    return parts


def assemble(name: str, parts: list[bpy.types.Object], x: float) -> bpy.types.Object:
    for part in parts:
        while part.data.uv_layers:
            part.data.uv_layers.remove(part.data.uv_layers[0])
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    joined.location.x += x
    joined.data.uv_layers.new(name='Bake')
    return joined


makers = [tangent, with_transformer, with_splice]
built: list[bpy.types.Object] = [assemble(f'Pole{index}', maker(), SPACING * index) for index, maker in enumerate(makers)]
for obj in built:
    for poly in obj.data.polygons:
        poly.use_smooth = abs(poly.normal.z) < 0.5 and obj.data.materials[poly.material_index] == wood
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=80, location=(SPACING, 0, 0))
ground = bpy.context.active_object
ground_mat = flat('ground', (0.3, 0.29, 0.27), 0.9)
ground.data.materials.append(ground_mat)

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
print('BAKE', float(colour[:, :, :3].mean()), float(ao[:, :, 0].mean()))
final = colour.copy()
final[:, :, 3] = 1
linear = np.clip(colour[:, :, :3] * (0.35 + 0.65 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('town_utility_poles', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('town_utility_poles')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.85

for obj in built:
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    obj.data.uv_layers['Bake'].active_render = True

camera_data = bpy.data.cameras.new('cam')
camera_data.lens = 40
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera.location = (SPACING, -16, 6.5)
camera.rotation_euler = (math.radians(88), 0, 0)
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1000, 1000
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = 3
sun_obj = bpy.data.objects.new('sun', sun)
sun_obj.rotation_euler = (math.radians(50), 0, math.radians(30))
scene.collection.objects.link(sun_obj)
scene.render.filepath = f'{out}/poles_preview.png'
bpy.ops.render.render(write_still=True)
camera.location = (SPACING, -3.6, 9.4)
camera.rotation_euler = (math.radians(80), 0, 0)
scene.render.filepath = f'{out}/poles_preview_top.png'
bpy.ops.render.render(write_still=True)

bpy.data.objects.remove(ground)
bpy.data.objects.remove(sun_obj)
for index, obj in enumerate(built):
    obj.location.x -= index * SPACING
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/town-utility-poles.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)
print('POLES', [len(o.data.polygons) for o in built])
