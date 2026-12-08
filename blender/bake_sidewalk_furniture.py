import bpy, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
SHADOW = 192
SHADOW_SPAN = 3.4
SPACING = 4.0
BENCH_LENGTH = 1.8
FRAME_X = 0.74
RACKS = [
    {'paint': (0.42, 0.07, 0.05), 'label': 'LOCAL NEWS', 'ink': (0.86, 0.84, 0.78), 'tilt': 0.02},
    {'paint': (0.05, 0.15, 0.34), 'label': 'FREE WEEKLY', 'ink': (0.86, 0.84, 0.78), 'tilt': -0.03},
    {'paint': (0.66, 0.65, 0.6), 'label': 'HOMES & LAND', 'ink': (0.1, 0.16, 0.26), 'tilt': 0.05},
]
RACK_WIDTH = 0.42
RACK_DEPTH = 0.38
RACK_GAP = 0.05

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


def shader(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes, mat.node_tree.links


def noise(nodes, links, scale, detail=6, source='Object'):
    coord = nodes.new('ShaderNodeTexCoord')
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    links.new(coord.outputs[source], tex.inputs['Vector'])
    return tex


def ramp(nodes, links, source, stops):
    node = nodes.new('ShaderNodeValToRGB')
    elements = node.color_ramp.elements
    elements[0].position, elements[0].color = stops[0][0], (*stops[0][1], 1)
    elements[1].position, elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for position, colour in stops[1:-1]:
        element = elements.new(position)
        element.color = (*colour, 1)
    links.new(source, node.inputs['Fac'])
    return node


def mix(nodes, links, factor, a, b):
    node = nodes.new('ShaderNodeMix')
    node.data_type = 'RGBA'
    links.new(factor, node.inputs['Factor'])
    for slot, value in ((6, a), (7, b)):
        if isinstance(value, tuple):
            node.inputs[slot].default_value = (*value, 1)
        else:
            links.new(value, node.inputs[slot])
    return node.outputs[2]


def height_mask(nodes, links, top, bottom):
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = top
    span.inputs['From Max'].default_value = bottom
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def edge_wear(nodes, links, strength):
    geo = nodes.new('ShaderNodeNewGeometry')
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = 0.52
    span.inputs['From Max'].default_value = 0.62
    links.new(geo.outputs['Pointiness'], span.inputs['Value'])
    breakup = noise(nodes, links, 40, 8)
    gate = nodes.new('ShaderNodeMath')
    gate.operation = 'MULTIPLY'
    links.new(span.outputs['Result'], gate.inputs[0])
    links.new(breakup.outputs['Fac'], gate.inputs[1])
    scaled = nodes.new('ShaderNodeMath')
    scaled.operation = 'MULTIPLY'
    scaled.use_clamp = True
    links.new(gate.outputs[0], scaled.inputs[0])
    scaled.inputs[1].default_value = strength
    return scaled.outputs[0]


def weathered_wood():
    mat, nodes, links = shader('wood')
    coord = nodes.new('ShaderNodeTexCoord')
    stretch = nodes.new('ShaderNodeMapping')
    stretch.inputs['Scale'].default_value = (0.6, 9.0, 9.0)
    links.new(coord.outputs['Object'], stretch.inputs['Vector'])
    warp = nodes.new('ShaderNodeTexNoise')
    warp.inputs['Scale'].default_value = 3
    warp.inputs['Detail'].default_value = 4
    links.new(stretch.outputs['Vector'], warp.inputs['Vector'])
    grain = nodes.new('ShaderNodeTexWave')
    grain.wave_type = 'BANDS'
    grain.bands_direction = 'Y'
    grain.inputs['Scale'].default_value = 3.5
    grain.inputs['Distortion'].default_value = 7
    grain.inputs['Detail'].default_value = 6
    links.new(stretch.outputs['Vector'], grain.inputs['Vector'])
    tone = ramp(nodes, links, grain.outputs['Fac'], [(0.0, (0.2, 0.175, 0.15)), (0.55, (0.34, 0.31, 0.27)), (1.0, (0.42, 0.39, 0.34))])
    stain = noise(nodes, links, 2.2, 5)
    blotch = ramp(nodes, links, stain.outputs['Fac'], [(0.45, (1, 1, 1)), (0.72, (0, 0, 0))])
    dark = mix(nodes, links, blotch.outputs['Color'], (0.13, 0.11, 0.09), tone.outputs['Color'])
    bsdf = nodes['Principled BSDF']
    links.new(dark, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.85
    return mat


def cast_iron():
    mat, nodes, links = shader('iron')
    mottle = noise(nodes, links, 18, 8)
    paint = ramp(nodes, links, mottle.outputs['Fac'], [(0.3, (0.022, 0.034, 0.028)), (0.7, (0.04, 0.055, 0.045))])
    rust_noise = noise(nodes, links, 9, 10)
    rust_tone = ramp(nodes, links, rust_noise.outputs['Fac'], [(0.3, (0.08, 0.035, 0.015)), (0.7, (0.2, 0.09, 0.035))])
    foot = height_mask(nodes, links, 0.12, 0.0)
    patch = ramp(nodes, links, rust_noise.outputs['Fac'], [(0.4, (0, 0, 0)), (0.6, (1, 1, 1))])
    gate = nodes.new('ShaderNodeMath')
    gate.operation = 'MULTIPLY'
    links.new(foot, gate.inputs[0])
    links.new(patch.outputs['Color'], gate.inputs[1])
    rusted = mix(nodes, links, gate.outputs[0], paint.outputs['Color'], rust_tone.outputs['Color'])
    chipped = mix(nodes, links, edge_wear(nodes, links, 1.6), rusted, (0.1, 0.09, 0.08))
    bsdf = nodes['Principled BSDF']
    links.new(chipped, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.55
    return mat


def rack_paint(name, colour):
    mat, nodes, links = shader(name)
    fade = noise(nodes, links, 3, 4)
    faded = tuple(c + (0.62 - c) * 0.22 for c in colour)
    base = ramp(nodes, links, fade.outputs['Fac'], [(0.35, colour), (0.7, faded)])
    grime_noise = noise(nodes, links, 14, 8)
    low = height_mask(nodes, links, 0.75, 0.3)
    grime = nodes.new('ShaderNodeMath')
    grime.operation = 'MULTIPLY'
    links.new(low, grime.inputs[0])
    links.new(grime_noise.outputs['Fac'], grime.inputs[1])
    dirty = mix(nodes, links, grime.outputs[0], base.outputs['Color'], (0.12, 0.1, 0.08))
    scratches = nodes.new('ShaderNodeTexWave')
    scratches.inputs['Scale'].default_value = 60
    scratches.inputs['Distortion'].default_value = 25
    scratches.inputs['Detail Scale'].default_value = 3
    coord = nodes.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Object'], scratches.inputs['Vector'])
    thin = ramp(nodes, links, scratches.outputs['Fac'], [(0.0, (0.25, 0.25, 0.25)), (0.06, (0, 0, 0))])
    scratched = mix(nodes, links, thin.outputs['Color'], dirty, (0.5, 0.5, 0.48))
    chipped = mix(nodes, links, edge_wear(nodes, links, 1.2), scratched, (0.24, 0.23, 0.22))
    bsdf = nodes['Principled BSDF']
    links.new(chipped, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    return mat


def flat(name, colour, roughness=0.6):
    mat, nodes, links = shader(name)
    nodes['Principled BSDF'].inputs['Base Color'].default_value = (*colour, 1)
    nodes['Principled BSDF'].inputs['Roughness'].default_value = roughness
    return mat


def newsprint():
    mat, nodes, links = shader('newsprint')
    coord = nodes.new('ShaderNodeTexCoord')
    columns = nodes.new('ShaderNodeMapping')
    columns.inputs['Scale'].default_value = (14, 90, 1)
    links.new(coord.outputs['Object'], columns.inputs['Vector'])
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(columns.outputs['Vector'], split.inputs[0])
    lines = nodes.new('ShaderNodeMath')
    lines.operation = 'PINGPONG'
    lines.inputs[1].default_value = 0.5
    links.new(split.outputs['Z'], lines.inputs[0])
    gutters = nodes.new('ShaderNodeMath')
    gutters.operation = 'PINGPONG'
    gutters.inputs[1].default_value = 0.5
    links.new(split.outputs['X'], gutters.inputs[0])
    ink = nodes.new('ShaderNodeMath')
    ink.operation = 'MULTIPLY'
    text_rows = ramp(nodes, links, lines.outputs[0], [(0.18, (0, 0, 0)), (0.24, (1, 1, 1))])
    column_gap = ramp(nodes, links, gutters.outputs[0], [(0.04, (0, 0, 0)), (0.07, (1, 1, 1))])
    links.new(text_rows.outputs['Color'], ink.inputs[0])
    links.new(column_gap.outputs['Color'], ink.inputs[1])
    words = noise(nodes, links, 120, 2)
    breaks = ramp(nodes, links, words.outputs['Fac'], [(0.42, (0, 0, 0)), (0.5, (1, 1, 1))])
    broken = nodes.new('ShaderNodeMath')
    broken.operation = 'MULTIPLY'
    links.new(ink.outputs[0], broken.inputs[0])
    links.new(breaks.outputs['Color'], broken.inputs[1])
    geo = nodes.new('ShaderNodeNewGeometry')
    split_pos = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split_pos.inputs[0])

    def band(centre, half):
        node = nodes.new('ShaderNodeMath')
        node.operation = 'COMPARE'
        node.inputs[1].default_value = centre
        node.inputs[2].default_value = half
        links.new(split_pos.outputs['Z'], node.inputs[0])
        return node.outputs[0]

    photo_noise = noise(nodes, links, 9, 5)
    photo = ramp(nodes, links, photo_noise.outputs['Fac'], [(0.35, (0.06, 0.06, 0.06)), (0.5, (0.3, 0.29, 0.27)), (0.65, (0.62, 0.6, 0.55))])
    print_tone = mix(nodes, links, broken.outputs[0], (0.74, 0.72, 0.66), (0.22, 0.22, 0.22))
    bsdf = nodes['Principled BSDF']
    masthead = mix(nodes, links, band(0.912, 0.014), print_tone, (0.05, 0.05, 0.05))
    blank = mix(nodes, links, band(0.89, 0.005), masthead, (0.74, 0.72, 0.66))
    headline = mix(nodes, links, band(0.872, 0.008), blank, (0.12, 0.12, 0.12))
    final = mix(nodes, links, band(0.8, 0.045), headline, photo.outputs['Color'])
    links.new(final, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.4
    return mat


def box(name, size, location, material, rotation=(0, 0, 0), bevel=0.004):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        modifier = obj.modifiers.new('bevel', 'BEVEL')
        modifier.width = bevel
        modifier.segments = 2
        bpy.ops.object.modifier_apply(modifier='bevel')
    obj.data.materials.append(material)
    return obj


def cylinder(name, radius, depth, location, material, rotation=(0, 0, 0), vertices=16):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=vertices, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(material)
    return obj


def lettering(body, size, location, material):
    curve = bpy.data.curves.new(body, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.extrude = 0.0008
    curve.space_character = 1.05
    obj = bpy.data.objects.new(body, curve)
    obj.location = location
    obj.rotation_euler = (math.pi / 2, 0, 0)
    scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    return bpy.context.active_object


wood = weathered_wood()
iron = cast_iron()
steel = flat('steel', (0.2, 0.2, 0.19), 0.45)
shadowed = flat('cavity', (0.015, 0.015, 0.015), 0.9)
paper = newsprint()
materials = [wood, iron, steel, shadowed, paper]


def bench():
    parts = []
    for x in (-FRAME_X, FRAME_X):
        parts.append(box('foot_front', (0.06, 0.07, 0.03), (x, -0.22, 0.015), iron))
        parts.append(box('leg_front', (0.05, 0.05, 0.42), (x, -0.22, 0.21), iron))
        parts.append(box('leg_back', (0.05, 0.05, 0.92), (x, 0.24, 0.44), iron, rotation=(math.radians(-14), 0, 0)))
        parts.append(box('foot_back', (0.06, 0.08, 0.03), (x, 0.16, 0.015), iron))
        parts.append(box('rail', (0.045, 0.5, 0.05), (x, 0.0, 0.4), iron, rotation=(math.radians(-3), 0, 0)))
        parts.append(box('arm_post', (0.04, 0.04, 0.2), (x, -0.2, 0.53), iron))
        parts.append(box('arm', (0.06, 0.44, 0.035), (x, -0.04, 0.645), iron, rotation=(math.radians(4), 0, 0)))
        parts.append(cylinder('arm_scroll', 0.035, 0.06, (x, -0.26, 0.625), iron, rotation=(0, math.pi / 2, 0)))
        parts.append(box('brace', (0.03, 0.03, 0.4), (x, 0.0, 0.2), iron, rotation=(math.radians(48), 0, 0)))
    for index, y in enumerate(np.linspace(-0.21, 0.15, 4)):
        slat = box(f'seat_{index}', (BENCH_LENGTH, 0.085, 0.034), (0, float(y), 0.445 - 0.012 * index), wood, rotation=(math.radians(-3), 0, 0), bevel=0.007)
        parts.append(slat)
        for x in (-FRAME_X, FRAME_X):
            parts.append(cylinder('bolt', 0.007, 0.006, (x, float(y), 0.463 - 0.012 * index), steel, vertices=8))
    for index, z in enumerate((0.58, 0.7, 0.82)):
        lean = (z - 0.45) * math.tan(math.radians(14))
        parts.append(box(f'back_{index}', (BENCH_LENGTH, 0.026, 0.09), (0, 0.235 + lean, z), wood, rotation=(math.radians(-14), 0, 0), bevel=0.007))
    parts.append(box('stretcher', (FRAME_X * 2, 0.03, 0.03), (0, 0.0, 0.12), iron))
    return parts


def rack(index, spec, x):
    paint = rack_paint(f'paint_{index}', spec['paint'])
    ink = flat(f'ink_{index}', spec['ink'], 0.5)
    materials.extend([paint, ink])
    w, d = RACK_WIDTH, RACK_DEPTH
    parts = [
        box('base_plate', (0.3, 0.3, 0.012), (x, 0, 0.006), steel),
        box('pedestal', (0.07, 0.07, 0.4), (x, 0.02, 0.2), paint),
        box('body', (w, d, 0.6), (x, 0, 0.7), paint, bevel=0.012),
        box('lid', (w + 0.02, d + 0.02, 0.05), (x, 0.005, 1.025), paint, rotation=(math.radians(-4), 0, 0), bevel=0.01),
        box('window_frame', (w - 0.05, 0.012, 0.3), (x, -d / 2 - 0.004, 0.83), steel, bevel=0.003),
        box('window_well', (w - 0.08, 0.01, 0.26), (x, -d / 2 - 0.006, 0.83), shadowed, bevel=0),
        box('paper', (w - 0.1, 0.003, 0.24), (x, -d / 2 - 0.0128, 0.82), paper, bevel=0),
        box('handle', (w * 0.55, 0.025, 0.022), (x, -d / 2 - 0.022, 0.65), steel, bevel=0.006),
        box('coin_box', (0.1, 0.05, 0.12), (x + w / 2 - 0.08, -d / 2 - 0.02, 1.0 - 0.07), steel, bevel=0.006),
        box('coin_slot', (0.03, 0.004, 0.006), (x + w / 2 - 0.08, -d / 2 - 0.046, 0.95), shadowed, bevel=0),
        box('label', (w - 0.04, 0.004, 0.1), (x, -d / 2 - 0.003, 0.5), ink, bevel=0),
    ]
    parts.append(lettering(spec['label'], 0.048, (x, -d / 2 - 0.0058, 0.5), paint))
    for part in parts:
        part.data.update()
    return parts


def assemble(name, parts, x):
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
    joined.location.x += x
    joined.data.uv_layers.new(name='Bake')
    for poly in joined.data.polygons:
        poly.use_smooth = False
    return joined


bench_parts = bench()
bench_obj = assemble('Furniture0', bench_parts, 0.0)
rack_parts = []
offset = -(len(RACKS) - 1) * (RACK_WIDTH + RACK_GAP) / 2
for index, spec in enumerate(RACKS):
    parts = rack(index, spec, 0.0)
    bpy.ops.object.select_all(action='DESELECT')
    for part in parts:
        part.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    unit = bpy.context.active_object
    unit.location = (offset + index * (RACK_WIDTH + RACK_GAP), 0.03 * (index % 2), 0)
    unit.rotation_euler = (0, 0, spec['tilt'])
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    rack_parts.append(unit)
rack_obj = assemble('Furniture1', rack_parts, SPACING)
built = [bench_obj, rack_obj]

bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=30, location=(SPACING / 2, 0, 0))
ground = bpy.context.active_object
concrete = flat('concrete', (0.32, 0.31, 0.29), 0.9)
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
print('BAKE', float(colour[:, :, :3].mean()), float(colour[:, :, :3].max()), float(ao[:, :, 0].mean()))
final = colour.copy()
final[:, :, 3] = 1
linear = np.clip(colour[:, :, :3] * (0.35 + 0.65 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('sidewalk_furniture', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('sidewalk_furniture')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.7

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = SHADOW_SPAN
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
ground.is_shadow_catcher = True
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = scene.render.resolution_y = SHADOW
strips = []
for obj in built:
    obj.visible_camera = False
for index, obj in enumerate(built):
    camera.location = (index * SPACING, 0, 10)
    scene.render.filepath = f'{out}/furniture_shadow_{index}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
    grid = np.linspace(-1, 1, SHADOW)
    fade = np.clip((np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2) - 0.7) / 0.28, 0, 1)
    strips.append(alpha * (1 - fade * fade * (3 - 2 * fade)))
stack = np.concatenate(strips, axis=1)
rgba = np.zeros((SHADOW, SHADOW * len(built), 4), np.float32)
rgba[:, :, 3] = stack / max(float(stack.max()), 1e-6)
decal = bpy.data.images.new('furniture_shadow', SHADOW * len(built), SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/sidewalk-furniture-shadow.png'
decal.file_format = 'PNG'
decal.save()

bpy.data.objects.remove(ground)
for index, obj in enumerate(built):
    obj.visible_camera = True
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    obj.data.uv_layers['Bake'].active_render = True
    obj.location.x -= index * SPACING
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/sidewalk-furniture.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

bench_obj.location = (-0.9, 0, 0)
rack_obj.location = (1.3, 0.3, 0)
camera.location = (0.2, -3.6, 1.5)
camera.rotation_euler = (math.radians(78), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 35
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1000, 700
bpy.ops.mesh.primitive_plane_add(size=30)
bpy.context.active_object.data.materials.append(concrete)
scene.render.filepath = f'{out}/furniture_preview.png'
bpy.ops.render.render(write_still=True)
print('FURNITURE', [len(o.data.vertices) for o in built])
