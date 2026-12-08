import bpy, bmesh, sys, math, random
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
SHADOW = 192
SHADOW_SPAN = 2.4
SPACING = 4.0

random.seed(0x5E7)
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


def multiply(nodes, links, a, b, clamp=True):
    node = nodes.new('ShaderNodeMath')
    node.operation = 'MULTIPLY'
    node.use_clamp = clamp
    for index, value in enumerate((a, b)):
        if isinstance(value, float):
            node.inputs[index].default_value = value
        else:
            links.new(value, node.inputs[index])
    return node.outputs[0]


def height_mask(nodes, links, top, bottom):
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Position'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = top
    span.inputs['From Max'].default_value = bottom
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def upward(nodes, links):
    geo = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(geo.outputs['Normal'], split.inputs[0])
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = 0.6
    span.inputs['From Max'].default_value = 0.95
    links.new(split.outputs['Z'], span.inputs['Value'])
    return span.outputs['Result']


def edge_wear(nodes, links, strength):
    geo = nodes.new('ShaderNodeNewGeometry')
    span = nodes.new('ShaderNodeMapRange')
    span.inputs['From Min'].default_value = 0.52
    span.inputs['From Max'].default_value = 0.62
    links.new(geo.outputs['Pointiness'], span.inputs['Value'])
    breakup = noise(nodes, links, 40, 8)
    return multiply(nodes, links, multiply(nodes, links, span.outputs['Result'], breakup.outputs['Fac']), strength)


def powder_coat(name, colour, roughness):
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


def stainless():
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


def flat(name, colour, roughness=0.6):
    mat, nodes, links = shader(name)
    nodes['Principled BSDF'].inputs['Base Color'].default_value = (*colour, 1)
    nodes['Principled BSDF'].inputs['Roughness'].default_value = roughness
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


def lettering(body, size, location, material, rotation=(math.pi / 2, 0, 0), align='CENTER'):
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


def aluminium(name, colour):
    mat, nodes, links = shader(name)
    streak = nodes.new('ShaderNodeTexWave')
    streak.wave_type = 'BANDS'
    streak.bands_direction = 'X'
    streak.inputs['Scale'].default_value = 34
    streak.inputs['Distortion'].default_value = 6
    coord = nodes.new('ShaderNodeTexCoord')
    links.new(coord.outputs['Object'], streak.inputs['Vector'])
    runs = ramp(nodes, links, streak.outputs['Fac'], [(0.0, (0.0, 0.0, 0.0)), (0.1, (0.0, 0.0, 0.0)), (0.18, (0.22, 0.22, 0.22)), (0.28, (0.0, 0.0, 0.0))])
    mottle = noise(nodes, links, 9, 6)
    faded = tuple(c * 0.9 for c in colour)
    base = ramp(nodes, links, mottle.outputs['Fac'], [(0.35, colour), (0.7, faded)])
    grime_noise = noise(nodes, links, 14, 8)
    low = multiply(nodes, links, height_mask(nodes, links, 0.5, 0.0), grime_noise.outputs['Fac'])
    dirty = mix(nodes, links, multiply(nodes, links, low, 1.6), base.outputs['Color'], (0.12, 0.1, 0.08))
    streaked = mix(nodes, links, runs.outputs['Color'], dirty, (0.24, 0.23, 0.21))
    chipped = mix(nodes, links, edge_wear(nodes, links, 0.8), streaked, (0.5, 0.5, 0.49))
    bsdf = nodes['Principled BSDF']
    links.new(chipped, bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.5
    return mat


spout = aluminium('spout', (0.62, 0.61, 0.58))
meter_grey = powder_coat('meter_grey', (0.36, 0.37, 0.36), 0.45)
gas_yellow = powder_coat('gas_yellow', (0.55, 0.42, 0.04), 0.5)
gas_body = powder_coat('gas_body', (0.3, 0.31, 0.3), 0.5)
condenser = powder_coat('condenser', (0.5, 0.49, 0.45), 0.55)
fins = flat('fins', (0.16, 0.16, 0.15), 0.5)


def coil_material():
    mat, nodes, links = shader('coil')
    coord = nodes.new('ShaderNodeTexCoord')
    lines = nodes.new('ShaderNodeTexWave')
    lines.wave_type = 'BANDS'
    lines.bands_direction = 'X'
    lines.inputs['Scale'].default_value = 140
    lines.inputs['Distortion'].default_value = 0.0
    links.new(coord.outputs['Object'], lines.inputs['Vector'])
    turned = nodes.new('ShaderNodeTexWave')
    turned.wave_type = 'BANDS'
    turned.bands_direction = 'Y'
    turned.inputs['Scale'].default_value = 140
    links.new(coord.outputs['Object'], turned.inputs['Vector'])
    both = nodes.new('ShaderNodeMath')
    both.operation = 'MAXIMUM'
    links.new(lines.outputs['Fac'], both.inputs[0])
    links.new(turned.outputs['Fac'], both.inputs[1])
    tone = ramp(nodes, links, both.outputs[0], [(0.0, (0.05, 0.05, 0.05)), (0.6, (0.12, 0.12, 0.115)), (1.0, (0.3, 0.3, 0.28))])
    grime = noise(nodes, links, 6, 6)
    dirty = mix(nodes, links, multiply(nodes, links, grime.outputs['Fac'], 0.6), tone.outputs['Color'], (0.09, 0.08, 0.06))
    links.new(dirty, nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.45
    return mat


coil = coil_material()
steel = stainless()
concrete = powder_coat('pad', (0.38, 0.37, 0.34), 0.9)
cavity = flat('cavity', (0.012, 0.012, 0.012), 0.9)
glass = flat('meter_glass', (0.32, 0.34, 0.33), 0.15)
dial = flat('dial', (0.78, 0.77, 0.72), 0.5)
ink = flat('ink', (0.03, 0.03, 0.035), 0.5)
foam = flat('foam', (0.025, 0.025, 0.027), 0.8)
copper = flat('copper', (0.42, 0.2, 0.09), 0.4)
red = flat('red', (0.5, 0.04, 0.03), 0.5)
white = flat('white', (0.8, 0.79, 0.75), 0.5)
materials = [coil, spout, meter_grey, gas_yellow, gas_body, condenser, fins, steel, concrete, cavity, glass, dial, ink, foam, copper, red, white]

SPOUT_W, SPOUT_D, STANDOFF = 0.075, 0.1, 0.025
SPOUT_Y = -(STANDOFF + SPOUT_D / 2)
BASE_TOP = 0.45
HEAD_DROP = 0.3


def pipe_section():
    parts = [box('pipe', (SPOUT_W, SPOUT_D, 1.0), (0, SPOUT_Y, 0.5), spout, bevel=0)]
    for side in (-1, 1):
        parts.append(box('rib', (0.004, SPOUT_D * 0.7, 1.0), (side * SPOUT_W / 2, SPOUT_Y, 0.5), spout, bevel=0))
    return parts


def pipe_base():
    parts = [box('lower', (SPOUT_W, SPOUT_D, BASE_TOP - 0.16), (0, SPOUT_Y, 0.16 + (BASE_TOP - 0.16) / 2), spout, bevel=0)]
    elbow = box('elbow', (SPOUT_W, SPOUT_D, 0.2), (0, SPOUT_Y - 0.06, 0.13), spout, rotation=(math.radians(-45), 0, 0), bevel=0)
    shoe = box('shoe', (SPOUT_W + 0.01, 0.2, SPOUT_D * 0.8), (0, SPOUT_Y - 0.2, 0.075), spout, bevel=0)
    mouth = box('mouth', (SPOUT_W - 0.012, 0.004, SPOUT_D * 0.6), (0, SPOUT_Y - 0.301, 0.075), cavity, bevel=0)
    strap = box('strap', (SPOUT_W + 0.03, SPOUT_D + 0.01, 0.02), (0, SPOUT_Y, BASE_TOP - 0.08), steel, bevel=0)
    block = box('splash', (0.3, 0.6, 0.05), (0, SPOUT_Y - 0.45, 0.025), concrete, bevel=0)
    groove = box('groove', (0.18, 0.5, 0.012), (0, SPOUT_Y - 0.47, 0.048), concrete, bevel=0)
    return [parts[0], elbow, shoe, mouth, strap, block, groove]


def pipe_head():
    parts = [
        box('head', (0.26, 0.17, 0.2), (0, -0.085 - STANDOFF, -0.1), spout, bevel=0),
        box('lip', (0.28, 0.19, 0.02), (0, -0.095 - STANDOFF, 0.0), spout, bevel=0),
        box('mouth', (0.22, 0.13, 0.004), (0, -0.085 - STANDOFF, 0.011), cavity, bevel=0),
        box('neck', (SPOUT_W, SPOUT_D, HEAD_DROP - 0.2), (0, SPOUT_Y, -0.2 - (HEAD_DROP - 0.2) / 2), spout, bevel=0),
    ]
    return parts


def meter_bank():
    parts = [box('backboard', (0.95, 0.02, 0.8), (0, -0.01, 1.45), meter_grey, bevel=0.004)]
    for index, x in enumerate((-0.3, 0.0, 0.3)):
        parts.append(box('socket', (0.2, 0.08, 0.28), (x, -0.06, 1.42), meter_grey, bevel=0.01))
        parts.append(cylinder('ring', 0.082, 0.025, (x, -0.11, 1.42), steel, rotation=(math.pi / 2, 0, 0), vertices=16))
        parts.append(cylinder('dome', 0.075, 0.07, (x, -0.15, 1.42), glass, rotation=(math.pi / 2, 0, 0), vertices=16))
        parts.append(box('face', (0.1, 0.002, 0.06), (x, -0.124, 1.44), dial, bevel=0))
        parts.append(box('digits', (0.05, 0.002, 0.012), (x, -0.125, 1.445), ink, bevel=0))
        parts.append(box('seal', (0.012, 0.01, 0.02), (x, -0.105, 1.31), red, bevel=0))
    parts.append(box('disconnect', (0.32, 0.14, 0.42), (0, -0.08, 1.98), meter_grey, bevel=0.01))
    parts.append(box('handle', (0.03, 0.05, 0.12), (0.18, -0.13, 1.98), meter_grey, bevel=0.005))
    parts.append(box('label', (0.14, 0.002, 0.05), (0, -0.151, 2.08), white, bevel=0))
    parts.append(box('danger', (0.1, 0.002, 0.018), (0, -0.1525, 2.085), red, bevel=0))
    parts.append(cylinder('conduit_up', 0.024, 1.4, (0, -0.04, 2.9), steel, vertices=16))
    parts.append(cylinder('conduit_down', 0.03, 1.05, (-0.35, -0.045, 0.52), steel, vertices=16))
    parts.append(box('weatherhead', (0.06, 0.06, 0.06), (0, -0.04, 3.6), meter_grey, bevel=0.01))
    for z in (2.4, 3.2, 0.3, 0.75):
        parts.append(box('clamp', (0.07, 0.03, 0.02), (0 if z > 1 else -0.35, -0.04, z), steel, bevel=0.002))
    return parts


def gas_meter():
    parts = [
        cylinder('riser', 0.022, 0.42, (0.0, -0.18, 0.21), gas_yellow, vertices=16),
        box('elbow', (0.05, 0.05, 0.05), (0.0, -0.18, 0.44), gas_yellow, bevel=0.01),
        cylinder('valve_pipe', 0.02, 0.18, (0.0, -0.18, 0.55), gas_yellow, vertices=16),
        box('valve', (0.07, 0.06, 0.05), (0.0, -0.18, 0.58), gas_yellow, bevel=0.008),
        box('valve_tab', (0.09, 0.015, 0.015), (0.0, -0.215, 0.58), red, bevel=0.002),
        box('regulator', (0.16, 0.1, 0.1), (0.13, -0.18, 0.66), gas_body, bevel=0.03),
        box('body', (0.34, 0.24, 0.38), (0.0, -0.17, 0.92), gas_body, bevel=0.035),
        box('index', (0.16, 0.002, 0.1), (0.0, -0.291, 0.98), dial, bevel=0),
        box('digits', (0.1, 0.002, 0.02), (0.0, -0.292, 0.99), ink, bevel=0),
        cylinder('outlet', 0.022, 0.25, (0.0, -0.09, 1.2), gas_yellow, rotation=(math.pi / 2, 0, 0), vertices=16),
        box('tag', (0.07, 0.002, 0.04), (0.08, -0.292, 0.84), white, bevel=0),
    ]
    return parts


def ac_unit():
    w, d, h = 0.78, 0.78, 0.74
    cy = -0.42 - d / 2
    parts = [
        box('pad', (0.95, 0.95, 0.08), (0, cy, 0.04), concrete, bevel=0.015),
        box('cabinet_base', (w, d, 0.08), (0, cy, 0.12), condenser, bevel=0.01),
        box('lid', (w + 0.02, d + 0.02, 0.05), (0, cy, 0.08 + h - 0.025), condenser, bevel=0.012),
        box('coil', (w - 0.03, d - 0.03, h - 0.12), (0, cy, 0.08 + h / 2 - 0.01), coil, bevel=0.003),
        box('fan_well', (0.6, 0.6, 0.004), (0, cy, 0.08 + h + 0.001), cavity, bevel=0),
        cylinder('fan_guard', 0.3, 0.012, (0, cy, 0.08 + h + 0.008), fins, vertices=40),
        cylinder('hub', 0.05, 0.03, (0, cy, 0.08 + h + 0.02), condenser, vertices=24),
        box('service_panel', (0.24, 0.01, 0.4), (w / 2 - 0.16, cy - d / 2 - 0.004, 0.42), condenser, bevel=0.004),
        box('label', (0.12, 0.002, 0.08), (w / 2 - 0.16, cy - d / 2 - 0.0095, 0.56), white, bevel=0),
    ]
    for i in range(5):
        a = i / 5 * math.pi
        parts.append(box('blade', (0.52, 0.06, 0.006), (0, cy, 0.08 + h - 0.03), fins, rotation=(0.25, 0, a), bevel=0))
    for i in range(14):
        offset = -w / 2 + 0.05 + i * (w - 0.1) / 13
        for side in (-1, 1):
            parts.append(box('grille', (0.008, 0.012, h - 0.18), (offset, cy + side * (d / 2 + 0.002), 0.08 + h / 2), fins, bevel=0))
            parts.append(box('grille', (0.012, 0.008, h - 0.18), (side * (w / 2 + 0.002), cy - d / 2 + 0.05 + i * (d - 0.1) / 13, 0.08 + h / 2), fins, bevel=0))
    for side in (-1, 1):
        for z in (0.16, 0.08 + h - 0.06):
            parts.append(box('rail', (w + 0.006, 0.012, 0.012), (0, cy + side * (d / 2 + 0.004), z), condenser, bevel=0))
    parts.append(box('corner', (0.04, 0.04, h - 0.1), (w / 2 - 0.02, cy - d / 2 + 0.02, 0.08 + h / 2), condenser, bevel=0.005))
    parts.append(cylinder('line_suction', 0.024, 0.42, (0.28, -0.21, 0.3), foam, rotation=(math.pi / 2, 0, 0), vertices=12))
    parts.append(cylinder('line_liquid', 0.006, 0.42, (0.22, -0.21, 0.25), copper, rotation=(math.pi / 2, 0, 0), vertices=8))
    parts.append(cylinder('line_rise', 0.026, 0.62, (0.28, -0.03, 0.6), foam, vertices=12))
    parts.append(box('lineset_cover', (0.1, 0.07, 0.75), (0.28, -0.035, 0.65), white, bevel=0.01))
    parts.append(box('wall_cap', (0.14, 0.03, 0.12), (0.28, -0.015, 1.06), white, bevel=0.01))
    parts.append(box('disconnect', (0.16, 0.08, 0.22), (-0.3, -0.04, 1.0), meter_grey, bevel=0.01))
    parts.append(cylinder('whip', 0.012, 0.66, (-0.3, -0.12, 0.6), steel, vertices=8))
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
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    joined.location.x += x
    joined.data.uv_layers.new(name='Bake')
    for poly in joined.data.polygons:
        poly.use_smooth = False
    return joined


makers = [pipe_section, pipe_base, pipe_head, meter_bank, gas_meter, ac_unit]
built = [assemble(f'Service{index}', maker(), SPACING * index) for index, maker in enumerate(makers)]
built[2].location.z = 2.0
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=60, location=(SPACING * 2.5, 0, 0))
ground = bpy.context.active_object
ground_mat = flat('ground', (0.3, 0.29, 0.27), 0.9)
ground.data.materials.append(ground_mat)
bpy.ops.mesh.primitive_cube_add(size=1, location=(SPACING * 2.5, 0.5, 2.5))
wall = bpy.context.active_object
wall.scale = (60, 1, 5)
wall_mat = flat('wall', (0.4, 0.39, 0.36), 0.8)
wall.data.materials.append(wall_mat)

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
linear = np.clip(colour[:, :, :3] * (0.3 + 0.7 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('building_services', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('building_services')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
baked.node_tree.links.new(tex.outputs['Color'], baked.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
baked.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.6

SHADOWED = [1, 4, 5]
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = SHADOW_SPAN
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
ground.is_shadow_catcher = True
wall.visible_camera = False
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = scene.render.resolution_y = SHADOW
strips = []
for obj in built:
    obj.visible_camera = False
for index in SHADOWED:
    camera.location = (index * SPACING, -SHADOW_SPAN / 2, 10)
    scene.render.filepath = f'{out}/service_shadow_{index}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
    across = np.abs(np.linspace(-1, 1, SHADOW))
    fade = np.clip((across - 0.75) / 0.24, 0, 1)
    out_fade = np.clip((np.linspace(1, 0, SHADOW) - 0.8) / 0.19, 0, 1)
    strips.append(alpha * (1 - fade[None, :] * fade[None, :] * (3 - 2 * fade[None, :])) * (1 - out_fade[:, None]))
stack = np.concatenate(strips, axis=1)
rgba = np.zeros((SHADOW, SHADOW * len(SHADOWED), 4), np.float32)
rgba[:, :, 3] = stack / max(float(stack.max()), 1e-6)
decal = bpy.data.images.new('service_shadow', SHADOW * len(SHADOWED), SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/building-services-shadow.png'
decal.file_format = 'PNG'
decal.save()

bpy.data.objects.remove(ground)
bpy.data.objects.remove(wall)
for index, obj in enumerate(built):
    obj.visible_camera = True
    obj.data.materials.clear()
    obj.data.materials.append(baked)
    for poly in obj.data.polygons:
        poly.material_index = 0
    obj.data.uv_layers['Bake'].active_render = True
    obj.location.x -= index * SPACING
    obj.location.z = 0
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/building-services.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

for index, obj in enumerate(built):
    obj.location = (index * 1.3 - 3.2, 0, 2.0 if index == 2 else (0.45 if index == 0 else 0))
camera.location = (0.0, -6.5, 1.6)
camera.rotation_euler = (math.radians(84), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 32
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1200, 700
bpy.ops.mesh.primitive_plane_add(size=40)
bpy.context.active_object.data.materials.append(ground_mat)
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0.5, 2.5))
backdrop = bpy.context.active_object
backdrop.scale = (40, 1, 5)
backdrop.data.materials.append(wall_mat)
scene.render.filepath = f'{out}/services_preview.png'
bpy.ops.render.render(write_still=True)
print('SERVICES', [len(o.data.vertices) for o in built])
