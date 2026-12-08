import bpy, sys, math, random
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
SHADOW = 256
SHADOW_SPAN = 6.0
SPACING = 8.0
LENGTH = 3.6
DEPTH = 1.3
HEIGHT = 2.45
POST = 0.08
GLASS_LOW = 0.28
GLASS_HIGH = 2.28
AD_DEPTH = 1.2
SIGN_HEIGHT = 2.95
GRIME = (512, 288)

random.seed(0xB05)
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


def shader(name: str) -> tuple[bpy.types.Material, bpy.types.Nodes, bpy.types.NodeLinks]:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    return mat, mat.node_tree.nodes, mat.node_tree.links


def noise(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, scale: float, detail: float = 6, source: str = 'Object') -> bpy.types.Node:
    coord = nodes.new('ShaderNodeTexCoord')
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    links.new(coord.outputs[source], tex.inputs['Vector'])
    return tex


def ramp(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, source: bpy.types.NodeSocket, stops: list[tuple[float, tuple[float, ...]]]) -> bpy.types.Node:
    node = nodes.new('ShaderNodeValToRGB')
    elements = node.color_ramp.elements
    elements[0].position, elements[0].color = stops[0][0], (*stops[0][1], 1)
    elements[1].position, elements[1].color = stops[-1][0], (*stops[-1][1], 1)
    for position, colour in stops[1:-1]:
        element = elements.new(position)
        element.color = (*colour, 1)
    links.new(source, node.inputs['Fac'])
    return node


def mix(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, factor: float | bpy.types.NodeSocket, a: tuple[float, ...] | bpy.types.NodeSocket, b: tuple[float, ...] | bpy.types.NodeSocket) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMix')
    node.data_type = 'RGBA'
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


def multiply(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket, clamp: bool = True) -> bpy.types.NodeSocket:
    node = nodes.new('ShaderNodeMath')
    node.operation = 'MULTIPLY'
    node.use_clamp = clamp
    for index, value in enumerate((a, b)):
        if isinstance(value, float):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


def height_mask(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, top: float, bottom: float) -> bpy.types.NodeSocket:
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = top
    span.inputs['From Max'].default_value = bottom
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def upward(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks) -> bpy.types.NodeSocket:
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Normal'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = 0.6
    span.inputs['From Max'].default_value = 0.95
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def edge_wear(nodes: bpy.types.Nodes, links: bpy.types.NodeLinks, strength: float) -> bpy.types.NodeSocket:
    geo = nodes.new('ShaderNodeNewGeometry')
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = 0.52
    span.inputs['From Max'].default_value = 0.62
    links.new(geo.outputs['Pointiness'], span.inputs['Value'])
    breakup = noise(nodes, links, 40, 8)
    return multiply(nodes, links, multiply(nodes, links, span.outputs['Result'], breakup.outputs['Fac']), strength)


def powder_coat(name: str, colour: tuple[float, ...], roughness: float) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    mottle = noise(nodes, links, 6, 6)
    faded = tuple(c + (0.2 - c) * 0.25 for c in colour)
    base = ramp(nodes, links, mottle.outputs['Fac'], [(0.35, colour), (0.7, faded)])
    grime_noise = noise(nodes, links, 11, 8)
    low = multiply(nodes, links, height_mask(nodes, links, 0.55, 0.0), grime_noise.outputs['Fac'])
    dirty = mix(nodes, links, multiply(nodes, links, low, 1.4), base.outputs['Color'], (0.09, 0.075, 0.06))
    dust_noise = noise(nodes, links, 20, 6)
    dust = multiply(nodes, links, upward(nodes, links), dust_noise.outputs['Fac'])
    dusty = mix(nodes, links, multiply(nodes, links, dust, 1.1), dirty, (0.32, 0.3, 0.27))
    streak = nodes.new('ShaderNodeTexWave')
    streak.wave_type = 'BANDS'
    streak.bands_direction = 'X'
    streak.inputs['Scale'].default_value = 22
    streak.inputs['Distortion'].default_value = 3
    coord = nodes.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Object'], streak.inputs['Vector'])
    runs = ramp(nodes, links, streak.outputs['Fac'], [(0.0, (0.0, 0.0, 0.0)), (0.12, (0.0, 0.0, 0.0)), (0.2, (0.18, 0.18, 0.18)), (0.3, (0.0, 0.0, 0.0))])
    streaked = mix(nodes, links, runs.outputs['Color'], dusty, (0.2, 0.19, 0.17))
    chipped = mix(nodes, links, edge_wear(nodes, links, 1.4), streaked, (0.34, 0.33, 0.31))
    bsdf = nodes['Principled BSDF']
    links.new(chipped, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    return mat


def stainless() -> bpy.types.Material:
    mat, nodes, links = shader('stainless')
    brushed = noise(nodes, links, 80, 3)
    base = ramp(nodes, links, brushed.outputs['Fac'], [(0.3, (0.3, 0.3, 0.3)), (0.7, (0.42, 0.42, 0.41))])
    grime_noise = noise(nodes, links, 7, 8)
    grime = ramp(nodes, links, grime_noise.outputs['Fac'], [(0.4, (0, 0, 0)), (0.75, (1, 1, 1))])
    dirty = mix(nodes, links, multiply(nodes, links, grime.outputs['Color'], 0.6), base.outputs['Color'], (0.12, 0.11, 0.1))
    bsdf = nodes['Principled BSDF']
    links.new(dirty, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.4
    return mat


def poster() -> bpy.types.Material:
    mat, nodes, links = shader('poster')
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    sky = nodes.new('ShaderNodeMapRange')
    sky.inputs['From Min'].default_value = 1.05
    sky.inputs['From Max'].default_value = 2.1
    links.new(split.outputs['Z'], sky.inputs['Value'])
    photo = ramp(nodes, links, sky.outputs['Result'], [(0.0, (0.06, 0.18, 0.28)), (0.32, (0.12, 0.36, 0.48)), (0.36, (0.6, 0.56, 0.46)), (0.6, (0.72, 0.62, 0.42)), (1.0, (0.42, 0.55, 0.7))])
    swell = noise(nodes, links, 14, 6)
    sparkle = ramp(nodes, links, swell.outputs['Fac'], [(0.5, (0, 0, 0)), (0.75, (1, 1, 1))])
    sea_band = nodes.new('ShaderNodeMapRange')
    sea_band.inputs['From Min'].default_value = 1.4
    sea_band.inputs['From Max'].default_value = 1.38
    links.new(split.outputs['Z'], sea_band.inputs['Value'])
    waves = mix(nodes, links, multiply(nodes, links, sparkle.outputs['Color'], sea_band.outputs['Result']), photo.outputs['Color'], (0.55, 0.62, 0.66))
    lower = nodes.new('ShaderNodeMapRange')
    lower.inputs['From Min'].default_value = 1.06
    lower.inputs['From Max'].default_value = 1.04
    links.new(split.outputs['Z'], lower.inputs['Value'])
    panel = mix(nodes, links, lower.outputs['Result'], waves, (0.86, 0.83, 0.76))
    fade_noise = noise(nodes, links, 3, 4)
    faded = mix(nodes, links, multiply(nodes, links, fade_noise.outputs['Fac'], 0.25), panel, (0.8, 0.8, 0.78))
    bsdf = nodes['Principled BSDF']
    links.new(faded, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.2
    return mat


def flat(name: str, colour: tuple[float, ...], roughness: float = 0.6) -> bpy.types.Material:
    mat, nodes, links = shader(name)
    nodes['Principled BSDF'].inputs['Base Color'].default_value = (*colour, 1)
    nodes['Principled BSDF'].inputs['Roughness'].default_value = roughness
    return mat


def box(name: str, size: tuple[float, float, float], location: tuple[float, float, float], material: bpy.types.Material, rotation: tuple[float, float, float] = (0, 0, 0), bevel: float = 0.004) -> bpy.types.Object:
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


def cylinder(name: str, radius: float, depth: float, location: tuple[float, float, float], material: bpy.types.Material, rotation: tuple[float, float, float] = (0, 0, 0), vertices: int = 16) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=vertices, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(material)
    return obj


def lettering(body: str, size: float, location: tuple[float, float, float], material: bpy.types.Material, rotation: tuple[float, float, float] = (math.pi / 2, 0, 0), align: str = 'CENTER') -> bpy.types.Object:
    curve = bpy.data.curves.new(body, 'FONT')
    curve.body = body
    curve.size = size
    curve.align_x = align
    curve.align_y = 'CENTER'
    curve.extrude = 0.0008
    curve.space_character = 1.05
    obj = bpy.data.objects.new(body, curve)
    obj.location = location
    obj.rotation_euler = rotation
    scene.collection.objects.link(obj)
    obj.data.materials.append(material)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    return bpy.context.active_object


frame = powder_coat('frame', (0.045, 0.05, 0.055), 0.5)
roof_paint = powder_coat('roof', (0.07, 0.075, 0.08), 0.55)
steel = stainless()
galvanized = powder_coat('galvanized', (0.36, 0.37, 0.37), 0.42)
print_mat = poster()
ink = flat('ink', (0.03, 0.03, 0.035), 0.5)
white_ink = flat('white_ink', (0.85, 0.85, 0.82), 0.5)
sign_white = flat('sign_white', (0.78, 0.78, 0.75), 0.35)
sign_blue = flat('sign_blue', (0.02, 0.09, 0.3), 0.35)
light_box = flat('light_box', (0.55, 0.56, 0.56), 0.35)
cavity = flat('cavity', (0.012, 0.012, 0.012), 0.9)
materials = [frame, roof_paint, steel, galvanized, print_mat, ink, white_ink, sign_white, sign_blue, light_box, cavity]


def stickers(post_x: float, post_y: float, face_y: float) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    for index in range(random.randint(3, 6)):
        tone = random.choice([(0.7, 0.68, 0.6), (0.6, 0.15, 0.1), (0.1, 0.25, 0.45), (0.78, 0.7, 0.2), (0.5, 0.5, 0.48)])
        mat = flat(f'sticker_{post_x}_{index}', tuple(c * random.uniform(0.75, 1.0) for c in tone), 0.5)
        materials.append(mat)
        w, h = random.uniform(0.04, 0.075), random.uniform(0.03, 0.08)
        parts.append(box('sticker', (w, 0.002, h), (post_x + random.uniform(-0.015, 0.015), face_y, random.uniform(0.95, 1.6)), mat, rotation=(0, random.uniform(-0.25, 0.25), 0), bevel=0))
    return parts


def shelter() -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    front, back = -DEPTH / 2, DEPTH / 2
    for x in (-LENGTH / 2, LENGTH / 2):
        for y in (front + 0.15, back):
            parts.append(box('post', (POST, POST, HEIGHT), (x, y, HEIGHT / 2), frame, bevel=0.008))
            parts.append(box('foot', (0.2, 0.2, 0.012), (x, y, 0.006), steel, bevel=0.002))
            for bx in (-0.07, 0.07):
                parts.append(cylinder('anchor', 0.009, 0.02, (x + bx, y + 0.07, 0.016), steel, vertices=8))
    parts.append(box('roof', (LENGTH + 0.35, DEPTH + 0.35, 0.05), (0, 0.03, HEIGHT + 0.06), roof_paint, rotation=(math.radians(2.5), 0, 0), bevel=0.01))
    parts.append(box('fascia', (LENGTH + 0.36, 0.05, 0.2), (0, front - 0.15, HEIGHT + 0.02), roof_paint, bevel=0.006))
    parts.append(box('fascia_back', (LENGTH + 0.36, 0.05, 0.14), (0, back + 0.2, HEIGHT + 0.1), roof_paint, bevel=0.006))
    parts.append(box('soffit', (LENGTH + 0.2, DEPTH + 0.2, 0.01), (0, 0.03, HEIGHT + 0.025), cavity, rotation=(math.radians(2.5), 0, 0), bevel=0))
    parts.append(box('gutter_beam', (LENGTH, 0.07, 0.1), (0, back, HEIGHT - 0.05), frame, bevel=0.006))
    parts.append(box('front_beam', (LENGTH, 0.07, 0.1), (0, front + 0.15, HEIGHT - 0.05), frame, bevel=0.006))
    for z in (GLASS_LOW - 0.03, GLASS_HIGH + 0.03):
        parts.append(box('glass_rail', (LENGTH, 0.05, 0.05), (0, back, z), frame, bevel=0.005))
        parts.append(box('side_rail', (0.05, DEPTH - 0.2, 0.05), (-LENGTH / 2, back - (DEPTH - 0.2) / 2, z), frame, bevel=0.005))
    ad_x = LENGTH / 2
    ad_mid = back - AD_DEPTH / 2 - 0.02
    parts.append(box('ad_case', (0.16, AD_DEPTH, 1.9), (ad_x, ad_mid, 1.22), light_box, bevel=0.015))
    for side in (-1, 1):
        parts.append(box('ad_print', (0.004, AD_DEPTH - 0.12, 1.72), (ad_x + side * 0.081, ad_mid, 1.22), print_mat, bevel=0))
        rotation = (math.pi / 2, 0, side * math.pi / 2)
        parts.append(lettering('FARMERS MARKET', 0.085, (ad_x + side * 0.0835, ad_mid, 0.82), ink, rotation))
        parts.append(lettering('SATURDAYS 9-2', 0.06, (ad_x + side * 0.0835, ad_mid, 0.68), ink, rotation))
        parts.append(lettering('CIVIC CENTER', 0.045, (ad_x + side * 0.0835, ad_mid, 0.56), ink, rotation))
        parts.append(lettering('MALIBU', 0.16, (ad_x + side * 0.0835, ad_mid, 1.86), white_ink, rotation))
    bench_y = back - 0.32
    parts.append(box('seat', (2.3, 0.36, 0.03), (-0.35, bench_y, 0.45), steel, bevel=0.006))
    for x in (-1.3, 0.6):
        parts.append(box('bench_leg', (0.06, 0.3, 0.44), (x, bench_y + 0.02, 0.22), frame, bevel=0.005))
        parts.append(box('bench_foot', (0.08, 0.34, 0.012), (x, bench_y + 0.02, 0.006), steel, bevel=0))
    for x in (-0.95, 0.25):
        parts.append(box('divider', (0.035, 0.3, 0.035), (x, bench_y, 0.62), steel, bevel=0.008))
        parts.append(box('divider_post', (0.035, 0.035, 0.17), (x, bench_y - 0.12, 0.54), steel, bevel=0.006))
    for i in range(14):
        parts.append(box('perforation', (0.008, 0.3, 0.004), (-1.45 + i * 0.16, bench_y, 0.466), cavity, bevel=0))
    parts.append(box('map_frame', (0.5, 0.03, 0.7), (-1.1, back - 0.035, 1.45), frame, bevel=0.006))
    parts.append(box('map', (0.44, 0.004, 0.62), (-1.1, back - 0.052, 1.45), sign_white, bevel=0))
    for i in range(9):
        parts.append(box('timetable_line', (0.36, 0.002, 0.012), (-1.1, back - 0.055, 1.67 - i * 0.05), ink, bevel=0))
    parts.extend(stickers(-LENGTH / 2, front + 0.15, front + 0.15 - POST / 2 - 0.001))
    parts.extend(stickers(LENGTH / 2, front + 0.15, front + 0.15 - POST / 2 - 0.001))
    return parts


def shelter_glass() -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    back = DEPTH / 2
    height = GLASS_HIGH - GLASS_LOW
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, back, GLASS_LOW + height / 2), rotation=(math.pi / 2, 0, 0))
    pane = bpy.context.active_object
    pane.scale = (LENGTH - POST, height, 1)
    parts.append(pane)
    side = DEPTH - 0.25
    bpy.ops.mesh.primitive_plane_add(size=1, location=(-LENGTH / 2, back - side / 2 - 0.02, GLASS_LOW + height / 2), rotation=(math.pi / 2, 0, math.pi / 2))
    end = bpy.context.active_object
    end.scale = (side, height, 1)
    parts.append(end)
    for part in parts:
        bpy.ops.object.select_all(action='DESELECT')
        part.select_set(True)
        bpy.context.view_layer.objects.active = part
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return parts


def sign_pole() -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = [
        cylinder('pole', 0.03, SIGN_HEIGHT, (0, 0, SIGN_HEIGHT / 2 - 0.05), galvanized, vertices=20),
        cylinder('cap', 0.033, 0.02, (0, 0, SIGN_HEIGHT - 0.04), galvanized, vertices=20),
        box('plate', (0.46, 0.012, 0.6), (0, -0.04, SIGN_HEIGHT - 0.38), sign_white, bevel=0.01),
        box('band', (0.44, 0.004, 0.16), (0, -0.047, SIGN_HEIGHT - 0.16), sign_blue, bevel=0),
        box('route_plate', (0.3, 0.01, 0.16), (0, -0.04, SIGN_HEIGHT - 0.8), sign_blue, bevel=0.006),
        box('bus_body', (0.3, 0.004, 0.13), (0, -0.048, SIGN_HEIGHT - 0.44), ink, bevel=0),
        box('bus_window', (0.24, 0.002, 0.045), (0, -0.0505, SIGN_HEIGHT - 0.41), sign_white, bevel=0),
        cylinder('wheel', 0.025, 0.004, (-0.09, -0.049, SIGN_HEIGHT - 0.51), ink, rotation=(math.pi / 2, 0, 0), vertices=12),
        cylinder('wheel', 0.025, 0.004, (0.09, -0.049, SIGN_HEIGHT - 0.51), ink, rotation=(math.pi / 2, 0, 0), vertices=12),
        lettering('BUS STOP', 0.07, (0, -0.0495, SIGN_HEIGHT - 0.16), white_ink),
        lettering('534', 0.085, (0, -0.0455, SIGN_HEIGHT - 0.8), white_ink),
        lettering('NO STOPPING', 0.036, (0, -0.0465, SIGN_HEIGHT - 0.6), ink),
    ]
    for z in (SIGN_HEIGHT - 0.2, SIGN_HEIGHT - 0.58, SIGN_HEIGHT - 0.8):
        parts.append(box('clamp', (0.08, 0.05, 0.025), (0, 0.0, z), steel, bevel=0.004))
    parts.append(box('schedule_tube', (0.12, 0.06, 0.45), (0, 0.05, 1.55), frame, bevel=0.012))
    parts.extend(stickers(0, 0, -0.031))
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
    joined.location.x += x
    joined.data.uv_layers.new(name='Bake')
    for poly in joined.data.polygons:
        poly.use_smooth = False
    return joined


shelter_obj = assemble('BusStop0', shelter(), 0.0)
pole_obj = assemble('BusStop1', sign_pole(), SPACING)
built = [shelter_obj, pole_obj]
glass_parts = shelter_glass()
bpy.ops.object.select_all(action='DESELECT')
for part in glass_parts:
    part.select_set(True)
bpy.context.view_layer.objects.active = glass_parts[0]
bpy.ops.object.join()
glass_obj = bpy.context.active_object
glass_obj.name = 'BusGlass0'
glass_tint = flat('glass', (0.4, 0.45, 0.44), 0.05)
glass_tint.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = 0.25
glass_obj.data.materials.append(glass_tint)

bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=40, location=(SPACING / 2, 0, 0))
ground = bpy.context.active_object
concrete = flat('concrete', (0.32, 0.31, 0.29), 0.9)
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
print('BAKE', float(colour[:, :, :3].mean()), float(colour[:, :, :3].max()), float(ao[:, :, 0].mean()))
final = colour.copy()
final[:, :, 3] = 1
linear = np.clip(colour[:, :, :3] * (0.3 + 0.7 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('bus_stops', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('bus_stops')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6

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
for obj in built + [glass_obj]:
    obj.visible_camera = False
glass_obj.visible_shadow = False
for index, obj in enumerate(built):
    camera.location = (index * SPACING, 0, 10)
    scene.render.filepath = f'{out}/bus_shadow_{index}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
    grid = np.linspace(-1, 1, SHADOW)
    fade = np.clip((np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2) - 0.75) / 0.24, 0, 1)
    strips.append(alpha * (1 - fade * fade * (3 - 2 * fade)))
stack = np.concatenate(strips, axis=1)
rgba = np.zeros((SHADOW, SHADOW * len(built), 4), np.float32)
rgba[:, :, 3] = stack / max(float(stack.max()), 1e-6)
decal = bpy.data.images.new('bus_shadow', SHADOW * len(built), SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/bus-stop-shadow.png'
decal.file_format = 'PNG'
decal.save()

for obj in list(bpy.data.objects):
    if obj not in built and obj is not glass_obj and obj is not camera and obj is not ground:
        bpy.data.objects.remove(obj)
grime_scene_plane_w, grime_scene_plane_h = LENGTH, GLASS_HIGH - GLASS_LOW
bpy.ops.mesh.primitive_plane_add(size=1, location=(50, 0, 0))
grime_plane = bpy.context.active_object
grime_plane.scale = (grime_scene_plane_w, grime_scene_plane_h, 1)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
gmat, gnodes, glinks = shader('glass_grime')
gnodes.clear()
gcoord = gnodes.new('ShaderNodeTexCoord')
gsplit = gnodes.new('ShaderNodeSeparateXYZ')
glinks.new(gcoord.outputs['Generated'], gsplit.inputs[0])
low_band = gnodes.new('ShaderNodeMapRange')
low_band.inputs['From Min'].default_value = 0.35
low_band.inputs['From Max'].default_value = 0.0
glinks.new(gsplit.outputs['Y'], low_band.inputs['Value'])
dust = gnodes.new('ShaderNodeTexNoise')
dust.inputs['Scale'].default_value = 4
dust.inputs['Detail'].default_value = 8
glinks.new(gcoord.outputs['Object'], dust.inputs['Vector'])
smear = gnodes.new('ShaderNodeTexNoise')
smear.inputs['Scale'].default_value = 1.2
smear.inputs['Detail'].default_value = 3
smear.inputs['Distortion'].default_value = 2.5
glinks.new(gcoord.outputs['Object'], smear.inputs['Vector'])
streaks = gnodes.new('ShaderNodeTexWave')
streaks.wave_type = 'BANDS'
streaks.bands_direction = 'X'
streaks.inputs['Scale'].default_value = 30
streaks.inputs['Distortion'].default_value = 6
streaks.inputs['Detail'].default_value = 4
glinks.new(gcoord.outputs['Object'], streaks.inputs['Vector'])


def gmath(op: str, a: float | bpy.types.NodeSocket, b: float | bpy.types.NodeSocket) -> bpy.types.NodeSocket:
    node = gnodes.new('ShaderNodeMath')
    node.operation = op
    node.use_clamp = True
    for index, value in enumerate((a, b)):
        if isinstance(value, float):
            node.inputs[index].default_value = value
        else:
            glinks.new(value, node.inputs[index])
    return node.outputs[0]


base_alpha = 0.16
dirt = gmath('MULTIPLY', low_band.outputs['Result'], gmath('ADD', dust.outputs['Fac'], 0.2))
smudges = gmath('MULTIPLY', gmath('SUBTRACT', smear.outputs['Fac'], 0.55), 1.4)
runs = gmath('MULTIPLY', gmath('SUBTRACT', streaks.outputs['Fac'], 0.85), 2.0)
total = gmath('ADD', gmath('ADD', gmath('ADD', dirt, smudges), runs), base_alpha)
gemit = gnodes.new('ShaderNodeEmission')
glinks.new(total, gemit.inputs['Color'])
gout = gnodes.new('ShaderNodeOutputMaterial')
glinks.new(gemit.outputs[0], gout.inputs['Surface'])
grime_plane.data.materials.append(gmat)
camera.location = (50, 0, 10)
camera_data.ortho_scale = grime_scene_plane_w
scene.render.film_transparent = False
scene.render.resolution_x, scene.render.resolution_y = GRIME
scene.render.filepath = f'{out}/bus-glass-grime.png'
scene.cycles.samples = 32
bpy.ops.render.render(write_still=True)
grime_image = bpy.data.images.load(f'{out}/bus-glass-grime.png')
grime_image.filepath_raw = f'{out}/bus-glass-grime.webp'
grime_image.file_format = 'WEBP'
grime_image.save()
bpy.data.objects.remove(grime_plane)
scene.cycles.samples = samples

bpy.data.objects.remove(ground)
for index, obj in enumerate(built):
    obj.visible_camera = True
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    obj.data.uv_layers['Bake'].active_render = True
    obj.location.x -= index * SPACING
glass_obj.visible_camera = True
bpy.ops.object.select_all(action='DESELECT')
for obj in built + [glass_obj]:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/bus-stops.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

pole_obj.location = (3.4, -1.0, 0)
camera.location = (5.6, -4.6, 1.6)
camera.rotation_euler = (math.radians(84), 0, math.radians(38))
camera_data.type = 'PERSP'
camera_data.lens = 32
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1100, 760
bpy.ops.mesh.primitive_plane_add(size=40)
bpy.context.active_object.data.materials.append(concrete)
scene.render.filepath = f'{out}/bus_preview.png'
bpy.ops.render.render(write_still=True)
print('BUS', [len(o.data.vertices) for o in built])
