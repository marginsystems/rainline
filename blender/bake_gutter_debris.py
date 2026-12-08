import bpy, sys, math, random

args = sys.argv[sys.argv.index('--') + 1:]
out, samples = args[0], int(args[1])
WIDTH = 0.6
LENGTH = 16.0
VARIANTS = 2
PIXELS_PER_METRE = 250
END_MARGIN = 0.12
CURB_CLEARANCE = 0.13

random.seed(0x6A7)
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
scene.cycles.transparent_max_bounces = 32
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'


def shader(name: str) -> tuple[bpy.types.Material, bpy.types.Nodes, bpy.types.NodeLinks]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes, mat.node_tree.links


def math_node(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, op: str, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket | None = None) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMath')
    node.operation = op
    node.use_clamp = False
    for index, value in enumerate((a, b)):
        if value is None:
            continue
        if isinstance(value, (int, float)):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


def leaf_material(name: str, colours: list[tuple[float, tuple[float, float, float]]], narrow: float) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    bsdf = nodes['Principled BSDF']
    info = nodes.new('ShaderNodeObjectInfo')
    tone = nodes.new('ShaderNodeValToRGB')
    elements = tone.color_ramp.elements
    elements[0].position, elements[0].color = colours[0][0], (*colours[0][1], 1)
    elements[1].position, elements[1].color = colours[-1][0], (*colours[-1][1], 1)
    for position, colour in colours[1:-1]:
        element = elements.new(position)
        element.color = (*colour, 1)
    links.new(info.outputs['Random'], tone.inputs['Fac'])
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['UV'], split.inputs[0])
    blotch = nodes.new('ShaderNodeTexNoise')
    blotch.inputs['Scale'].default_value = 9
    blotch.inputs['Detail'].default_value = 6
    links.new(coord.outputs['UV'], blotch.inputs['Vector'])
    darker = nodes.new('ShaderNodeMix')
    darker.data_type = 'RGBA'
    links.new(math_node(nodes, links, 'MAXIMUM', math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', blotch.outputs['Fac'], 0.45), 1.6), 0.0), darker.inputs['Factor'])
    links.new(tone.outputs['Color'], darker.inputs[6])
    darker.inputs[7].default_value = (0.09, 0.06, 0.035, 1)
    vein = math_node(nodes, links, 'LESS_THAN', math_node(nodes, links, 'ABSOLUTE', math_node(nodes, links, 'SUBTRACT', split.outputs['Y'], 0.5)), 0.03)
    veined = nodes.new('ShaderNodeMix')
    veined.data_type = 'RGBA'
    links.new(math_node(nodes, links, 'MULTIPLY', vein, 0.5), veined.inputs['Factor'])
    links.new(darker.outputs[2], veined.inputs[6])
    veined.inputs[7].default_value = (0.3, 0.26, 0.19, 1)
    links.new(veined.outputs[2], bsdf.inputs['Base Color'])
    across = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', split.outputs['Y'], 0.5), 2.0)
    along = math_node(nodes, links, 'SUBTRACT', math_node(nodes, links, 'MULTIPLY', split.outputs['X'], 2.0), 1.0)
    profile = math_node(nodes, links, 'POWER', math_node(nodes, links, 'MAXIMUM', math_node(nodes, links, 'SUBTRACT', 1.0, math_node(nodes, links, 'MULTIPLY', along, along)), 0.0), narrow)
    ragged = nodes.new('ShaderNodeTexNoise')
    ragged.inputs['Scale'].default_value = 30
    links.new(coord.outputs['UV'], ragged.inputs['Vector'])
    edge = math_node(nodes, links, 'SUBTRACT', profile, math_node(nodes, links, 'MULTIPLY', ragged.outputs['Fac'], 0.18))
    alpha = math_node(nodes, links, 'GREATER_THAN', edge, math_node(nodes, links, 'ABSOLUTE', across))
    links.new(alpha, bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.75
    return mat


def flat(name: str, colour: tuple[float, float, float], roughness: float = 0.6, metallic: float = 0.0) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    bsdf = nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*colour, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat


def sediment_material() -> bpy.types.Material:
    mat, nodes, links = shader('sediment')
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Generated'], split.inputs[0])
    angle = math_node(nodes, links, 'MULTIPLY', split.outputs['Y'], 2 * math.pi)
    loop = nodes.new('ShaderNodeCombineXYZ')
    links.new(math_node(nodes, links, 'MULTIPLY', split.outputs['X'], WIDTH * VARIANTS), loop.inputs[0])
    radius = LENGTH / (2 * math.pi)
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'COSINE', angle), radius), loop.inputs[1])
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SINE', angle), radius), loop.inputs[2])
    drift = nodes.new('ShaderNodeTexNoise')
    drift.noise_dimensions = '3D'
    drift.inputs['Scale'].default_value = 2.2
    drift.inputs['Detail'].default_value = 6
    links.new(loop.outputs[0], drift.inputs['Vector'])
    grain = nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 140
    grain.inputs['Detail'].default_value = 2
    links.new(loop.outputs[0], grain.inputs['Vector'])
    local = math_node(nodes, links, 'MODULO', math_node(nodes, links, 'MULTIPLY', split.outputs['X'], VARIANTS), 1.0)
    reach = math_node(nodes, links, 'MAXIMUM', math_node(nodes, links, 'ADD', -0.12, math_node(nodes, links, 'MULTIPLY', drift.outputs['Fac'], 0.9)), 0.03)
    fade = math_node(nodes, links, 'DIVIDE', math_node(nodes, links, 'SUBTRACT', local, math_node(nodes, links, 'SUBTRACT', 1.0, reach)), reach)
    body = math_node(nodes, links, 'POWER', math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'MAXIMUM', fade, 0.0), 1.0), 1.3)
    speck = math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'GREATER_THAN', grain.outputs['Fac'], 0.6), 0.5)
    alpha = math_node(nodes, links, 'MAXIMUM', math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'ADD', body, math_node(nodes, links, 'MULTIPLY', speck, body)), 0.7), 0.7), 0.0)
    tone = nodes.new('ShaderNodeValToRGB')
    tone.color_ramp.elements[0].color = (0.1, 0.09, 0.075, 1)
    tone.color_ramp.elements[1].color = (0.24, 0.21, 0.16, 1)
    links.new(grain.outputs['Fac'], tone.inputs['Fac'])
    links.new(tone.outputs['Color'], bsdf.inputs['Base Color'])
    links.new(alpha, bsdf.inputs['Alpha'])
    bsdf.inputs['Roughness'].default_value = 0.95
    return mat


eucalyptus = leaf_material('eucalyptus', [(0.0, (0.1, 0.085, 0.055)), (0.4, (0.17, 0.15, 0.1)), (0.7, (0.2, 0.12, 0.07)), (1.0, (0.26, 0.2, 0.13))], 0.8)
broadleaf = leaf_material('broadleaf', [(0.0, (0.13, 0.075, 0.035)), (0.5, (0.24, 0.15, 0.07)), (1.0, (0.32, 0.23, 0.12))], 0.45)
twig = flat('twig', (0.12, 0.08, 0.05), 0.85)
grit = flat('grit', (0.17, 0.16, 0.15), 0.9)
butt_paper = flat('butt_paper', (0.78, 0.76, 0.7), 0.7)
butt_filter = flat('butt_filter', (0.55, 0.33, 0.14), 0.7)
cap = flat('cap', (0.45, 0.44, 0.42), 0.35, 1.0)
paper = flat('paper', (0.72, 0.71, 0.67), 0.85)
sediment = sediment_material()


def near_curb(power: float = 4.0) -> float:
    return CURB_CLEARANCE + (WIDTH - 2 * CURB_CLEARANCE) * (1 - random.random() ** power)


def place(obj: bpy.types.Object, variant: int, u: float, v: float, z: float, spin: float) -> None:
    obj.location = (variant * WIDTH + u, v, z)
    obj.rotation_euler = (obj.rotation_euler[0], obj.rotation_euler[1], spin)


def leaf(material: bpy.types.Material, length: float, width: float, variant: int) -> bpy.types.Object:
    bpy.ops.mesh.primitive_plane_add(size=1)
    obj = bpy.context.active_object
    obj.scale = (length, width, 1)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.subdivide(number_cuts=6)
    bpy.ops.object.mode_set(mode='OBJECT')
    curl = random.uniform(-0.6, 0.9)
    arc = random.uniform(-0.4, 0.4)
    for vertex in obj.data.vertices:
        x, y = vertex.co.x / length, vertex.co.y / width
        vertex.co.z = curl * (y * y) * width * 0.6 + abs(arc) * (x * x) * length * 0.15
        vertex.co.y += arc * (x * x - 0.25) * length * 0.35
    obj.data.materials.append(material)
    obj.rotation_euler = (random.uniform(-0.15, 0.15), random.uniform(-0.15, 0.15), 0)
    place(obj, variant, near_curb(), random.uniform(END_MARGIN, LENGTH - END_MARGIN), 0.004 + random.uniform(0, 0.01), random.uniform(0, math.tau))
    return obj


def stick(variant: int) -> bpy.types.Object:
    length = random.uniform(0.06, 0.25)
    bpy.ops.mesh.primitive_cylinder_add(radius=random.uniform(0.0025, 0.005), depth=length, vertices=6, rotation=(0, math.pi / 2, 0))
    obj = bpy.context.active_object
    obj.data.materials.append(twig)
    place(obj, variant, near_curb(), random.uniform(END_MARGIN + 0.15, LENGTH - END_MARGIN - 0.15), 0.004, random.uniform(0, math.tau))
    return obj


def pebble(variant: int) -> bpy.types.Object:
    r = random.uniform(0.0015, 0.005)
    bpy.ops.mesh.primitive_ico_sphere_add(radius=r, subdivisions=1)
    obj = bpy.context.active_object
    obj.scale = (1, random.uniform(0.6, 1), random.uniform(0.4, 0.8))
    obj.data.materials.append(grit)
    u = near_curb(3.5)
    place(obj, variant, u, random.uniform(END_MARGIN, LENGTH - END_MARGIN), r * 0.4, random.uniform(0, math.tau))
    return obj


def cigarette(variant: int) -> bpy.types.Object:
    parts: list[bpy.types.Object] = []
    bpy.ops.mesh.primitive_cylinder_add(radius=0.004, depth=0.018, vertices=10, rotation=(0, math.pi / 2, 0), location=(0.009, 0, 0))
    parts.append(bpy.context.active_object)
    parts[-1].data.materials.append(butt_filter)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.0039, depth=random.uniform(0.004, 0.015), vertices=10, rotation=(0, math.pi / 2, 0), location=(-0.006, 0, 0))
    parts.append(bpy.context.active_object)
    parts[-1].data.materials.append(butt_paper)
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    place(obj, variant, near_curb(), random.uniform(END_MARGIN, LENGTH - END_MARGIN), 0.004, random.uniform(0, math.tau))
    return obj


def bottle_cap(variant: int) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(radius=0.014, depth=0.006, vertices=21)
    obj = bpy.context.active_object
    obj.data.materials.append(cap)
    obj.rotation_euler = (random.choice((0, math.pi)) + random.uniform(-0.1, 0.1), 0, 0)
    place(obj, variant, near_curb(), random.uniform(END_MARGIN, LENGTH - END_MARGIN), 0.003, random.uniform(0, math.tau))
    return obj


def scrap(variant: int) -> bpy.types.Object:
    bpy.ops.mesh.primitive_plane_add(size=random.uniform(0.04, 0.09))
    obj = bpy.context.active_object
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.subdivide(number_cuts=5)
    bpy.ops.object.mode_set(mode='OBJECT')
    for vertex in obj.data.vertices:
        vertex.co.z = random.uniform(0, 0.012)
        vertex.co.x *= random.uniform(0.7, 1.1)
    obj.data.materials.append(paper)
    place(obj, variant, near_curb(), random.uniform(END_MARGIN, LENGTH - END_MARGIN), 0.003, random.uniform(0, math.tau))
    return obj


for variant in range(VARIANTS):
    clumps = [random.uniform(1, LENGTH - 1) for _ in range(random.randint(3, 5))]
    for _ in range(170):
        obj = leaf(eucalyptus, random.uniform(0.09, 0.16), random.uniform(0.014, 0.024), variant)
        if random.random() < 0.6:
            obj.location.y = min(LENGTH - END_MARGIN, max(END_MARGIN, random.choice(clumps) + random.gauss(0, 0.5)))
    for _ in range(55):
        obj = leaf(broadleaf, random.uniform(0.05, 0.1), random.uniform(0.03, 0.06), variant)
        if random.random() < 0.5:
            obj.location.y = min(LENGTH - END_MARGIN, max(END_MARGIN, random.choice(clumps) + random.gauss(0, 0.4)))
    for _ in range(26):
        stick(variant)
    for _ in range(1400):
        pebble(variant)
    for _ in range(random.randint(4, 7)):
        cigarette(variant)
    for _ in range(random.randint(1, 3)):
        bottle_cap(variant)
    for _ in range(random.randint(2, 4)):
        scrap(variant)

bpy.ops.mesh.primitive_plane_add(size=1, location=(WIDTH * VARIANTS / 2, LENGTH / 2, 0.001))
bed = bpy.context.active_object
bed.scale = (WIDTH * VARIANTS, LENGTH, 1)
bpy.ops.object.transform_apply(scale=True)
bed.data.materials.append(sediment)
bpy.ops.mesh.primitive_plane_add(size=1, location=(WIDTH * VARIANTS / 2, LENGTH / 2, 0))
catcher = bpy.context.active_object
catcher.scale = (WIDTH * VARIANTS + 2, LENGTH + 2, 1)
catcher.is_shadow_catcher = True

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = LENGTH
camera_data.sensor_fit = 'VERTICAL'
camera = bpy.data.objects.new('cam', camera_data)
camera.location = (WIDTH * VARIANTS / 2, LENGTH / 2, 5)
scene.collection.objects.link(camera)
scene.camera = camera
scene.render.resolution_x = int(WIDTH * VARIANTS * PIXELS_PER_METRE)
scene.render.resolution_y = int(LENGTH * PIXELS_PER_METRE)
scene.render.image_settings.file_format = 'WEBP'
scene.render.filepath = f'{out}/gutter-debris.webp'
bpy.ops.render.render(write_still=True)

camera.location = (WIDTH / 2, 1.5, 1.2)
camera.rotation_euler = (math.radians(45), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 40
camera_data.sensor_fit = 'AUTO'
scene.render.film_transparent = False
catcher.is_shadow_catcher = False
catcher.data.materials.append(flat('asphalt', (0.06, 0.06, 0.065), 0.9))
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1000, 700
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = f'{out}/gutter_preview.png'
bpy.ops.render.render(write_still=True)
