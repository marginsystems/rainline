import bpy, sys, math, random

args = sys.argv[sys.argv.index('--') + 1:]
out, samples = args[0], int(args[1])
VARIANTS = 4
CELL = 512
WIDTH = 6.0
HEIGHT = 6.0

random.seed(0x57EA)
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
scene.view_settings.view_transform = 'Raw'
scene.view_settings.look = 'None'
scene.render.film_transparent = False
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'BW'
scene.render.image_settings.color_depth = '8'
scene.render.resolution_x = scene.render.resolution_y = CELL
world = bpy.data.worlds.new('black')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
scene.world = world


def node_math(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, op: str, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket | None = None) -> bpy.types.NodeSocket:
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


def smooth(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, value: bpy.types.NodeSocket, low: float, high: float) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMapRange')
    node.interpolation_type = 'SMOOTHSTEP'
    node.inputs['From Min'].default_value = low
    node.inputs['From Max'].default_value = high
    links.new(value, node.inputs['Value'])
    return node.outputs['Result']


def streak_material(seed: int, density: float, reach: float, soot: float) -> bpy.types.Material:
    mat = bpy.data.materials.new(f'streaks_{seed}')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    for node in list(nodes):
        nodes.remove(node)
    output = nodes.new('ShaderNodeOutputMaterial')
    emission = nodes.new('ShaderNodeEmission')
    links.new(emission.outputs[0], output.inputs['Surface'])
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Object'], split.inputs[0])
    x, y = split.outputs['X'], split.outputs['Y']
    drop = node_math(nodes, links, 'SUBTRACT', HEIGHT / 2, y)

    def column_noise(scale: float, detail: int, offset: float) -> bpy.types.NodeSocket:
        combine = nodes.new('ShaderNodeCombineXYZ')
        links.new(node_math(nodes, links, 'MULTIPLY', x, scale), combine.inputs[0])
        links.new(node_math(nodes, links, 'MULTIPLY', drop, 0.08), combine.inputs[1])
        combine.inputs[2].default_value = seed * 3.7 + offset
        noise = nodes.new('ShaderNodeTexNoise')
        noise.noise_dimensions = '3D'
        noise.inputs['Scale'].default_value = 1.0
        noise.inputs['Detail'].default_value = detail
        noise.inputs['Roughness'].default_value = 0.55
        links.new(combine.outputs[0], noise.inputs['Vector'])
        return noise.outputs['Fac']

    fine = column_noise(9.0, 6, 0.0)
    coarse = column_noise(1.6, 3, 11.0)
    length = node_math(nodes, links, 'ADD', node_math(nodes, links, 'MULTIPLY', coarse, reach * 2.2), -reach * 0.45)
    fade = node_math(nodes, links, 'SUBTRACT', 1.0, smooth(nodes, links, node_math(nodes, links, 'DIVIDE', drop, node_math(nodes, links, 'MAXIMUM', length, 0.15)), 0.0, 1.0))
    threads = smooth(nodes, links, fine, 0.52 - density, 0.7)
    body = smooth(nodes, links, coarse, 0.34, 0.62)
    streaks = node_math(nodes, links, 'MULTIPLY', node_math(nodes, links, 'ADD', node_math(nodes, links, 'MULTIPLY', threads, 0.8), node_math(nodes, links, 'MULTIPLY', body, 0.6)), fade)
    wash = node_math(nodes, links, 'MULTIPLY', node_math(nodes, links, 'SUBTRACT', 1.0, smooth(nodes, links, drop, 0.0, reach * 0.8)), 0.3)
    streaks = node_math(nodes, links, 'ADD', streaks, wash)
    lip = node_math(nodes, links, 'MULTIPLY', node_math(nodes, links, 'SUBTRACT', 1.0, smooth(nodes, links, drop, 0.0, 0.5)), soot)
    mottle = nodes.new('ShaderNodeTexNoise')
    mottle.inputs['Scale'].default_value = 1.4
    mottle.inputs['Detail'].default_value = 8
    links.new(coord.outputs['Object'], mottle.inputs['Vector'])
    patchy = smooth(nodes, links, mottle.outputs['Fac'], 0.3, 0.7)
    total = node_math(nodes, links, 'MULTIPLY', node_math(nodes, links, 'ADD', streaks, lip), node_math(nodes, links, 'ADD', 0.45, node_math(nodes, links, 'MULTIPLY', patchy, 0.7)))
    edge = smooth(nodes, links, node_math(nodes, links, 'ABSOLUTE', x), WIDTH / 2 - 0.05, WIDTH / 2 - 0.9)
    final = node_math(nodes, links, 'MINIMUM', node_math(nodes, links, 'MULTIPLY', total, edge), 1.0)
    rgb = nodes.new('ShaderNodeCombineColor')
    for channel in range(3):
        links.new(final, rgb.inputs[channel])
    links.new(rgb.outputs[0], emission.inputs['Color'])
    return mat


SETTINGS = [(0.12, 4.0, 0.55), (0.2, 6.2, 0.35), (0.08, 2.6, 0.8), (0.16, 5.0, 0.5)]
camera_data = bpy.data.cameras.new('front')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = WIDTH
camera = bpy.data.objects.new('front', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera.rotation_euler = (0, 0, 0)
for index, (density, reach, soot) in enumerate(SETTINGS):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(index * 10.0, 0, 0))
    plane = bpy.context.active_object
    plane.scale = (WIDTH, HEIGHT, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    plane.data.materials.append(streak_material(index + 1, density, reach, soot))
for index in range(VARIANTS):
    camera.location = (index * 10.0, 0, 5)
    scene.render.filepath = f'{out}/streak_{index}.png'
    bpy.ops.render.render(write_still=True)

atlas = bpy.data.images.new('facade-streaks', CELL * VARIANTS, CELL, alpha=True)
pixels = [0.0] * (CELL * VARIANTS * CELL * 4)
for index in range(VARIANTS):
    shot = bpy.data.images.load(f'{out}/streak_{index}.png')
    source = shot.pixels[:]
    for row in range(CELL):
        for column in range(CELL):
            value = source[(row * CELL + column) * 4]
            at = (row * CELL * VARIANTS + index * CELL + column) * 4
            pixels[at:at + 4] = (value, value, value, 1.0)
atlas.pixels = pixels
atlas.filepath_raw = f'{out}/facade-streaks.png'
atlas.file_format = 'PNG'
atlas.save()
