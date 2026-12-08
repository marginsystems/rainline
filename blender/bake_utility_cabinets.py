import bpy, bmesh, sys, math, random
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
SHADOW = 192
SHADOW_SPAN = 3.2
SPACING = 4.0

random.seed(0xCAB)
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



transformer_paint = powder_coat('transformer', (0.028, 0.085, 0.036), 0.6)
controller_metal = powder_coat('controller', (0.42, 0.43, 0.42), 0.45)
pedestal_paint = powder_coat('pedestal', (0.32, 0.3, 0.22), 0.6)
steel = stainless()
concrete = powder_coat('pad', (0.36, 0.35, 0.33), 0.9)
cavity = flat('cavity', (0.012, 0.012, 0.012), 0.9)
warning_yellow = flat('warning_yellow', (0.75, 0.55, 0.03), 0.5)
warning_red = flat('warning_red', (0.55, 0.03, 0.02), 0.5)
ink = flat('ink', (0.03, 0.03, 0.035), 0.5)
white = flat('white', (0.82, 0.81, 0.77), 0.5)
stencil = flat('stencil', (0.78, 0.77, 0.7), 0.6)
tag_paint = flat('tag', (0.05, 0.05, 0.06), 0.4)
tag_blue = flat('tag_blue', (0.05, 0.12, 0.42), 0.4)
rust = flat('rust', (0.075, 0.032, 0.014), 0.8)
materials = [transformer_paint, controller_metal, pedestal_paint, steel, concrete, cavity, warning_yellow, warning_red, ink, white, stencil, tag_paint, tag_blue, rust]


def stickers_on(x, y, z_low, z_high, face_y, count):
    parts = []
    for index in range(count):
        tone = random.choice([(0.7, 0.68, 0.6), (0.6, 0.15, 0.1), (0.1, 0.25, 0.45), (0.78, 0.7, 0.2), (0.5, 0.5, 0.48), (0.08, 0.08, 0.08)])
        mat = flat(f'sticker_{x:.2f}_{index}', tuple(c * random.uniform(0.75, 1.0) for c in tone), 0.5)
        materials.append(mat)
        w, h = random.uniform(0.05, 0.1), random.uniform(0.04, 0.09)
        parts.append(box('sticker', (w, 0.002, h), (x + random.uniform(-0.25, 0.25), face_y, random.uniform(z_low, z_high)), mat, rotation=(0, random.uniform(-0.3, 0.3), 0), bevel=0))
    return parts


def tag(x, face_y, z, width, material):
    parts = []
    steps = 90
    letters = random.randint(4, 6)
    loop = width / letters * 0.42
    points = []
    for i in range(steps + 1):
        t = i / steps
        phase = t * letters * math.tau + random.uniform(-0.15, 0.15)
        px = x - width / 2 + t * width + loop * math.cos(phase) * 0.8
        pz = z + loop * math.sin(phase) * (1.6 + 0.6 * math.sin(t * 7.0)) + 0.02 * math.sin(t * 3.0)
        points.append((px, pz))
    mesh = bpy.data.meshes.new('tag')
    bm = bmesh.new()
    rows = []
    for i, (px, pz) in enumerate(points):
        ax, az = points[max(i - 1, 0)]
        bx, bz = points[min(i + 1, len(points) - 1)]
        norm = math.hypot(bx - ax, bz - az) or 1
        half = 0.007 * (0.75 + 0.5 * random.random())
        ox, oz = -(bz - az) / norm * half, (bx - ax) / norm * half
        rows.append((bm.verts.new((px + ox, face_y, pz + oz)), bm.verts.new((px - ox, face_y, pz - oz))))
    for (a0, a1), (b0, b1) in zip(rows, rows[1:]):
        bm.faces.new((a0, a1, b1, b0))
    bm.to_mesh(mesh)
    bm.free()
    stroke = bpy.data.objects.new('tag', mesh)
    scene.collection.objects.link(stroke)
    stroke.data.materials.append(material)
    parts.append(stroke)
    sx = x - width / 2 - 0.02
    parts.append(box('tag_underline', (width * 1.05, 0.0015, 0.012), (x, face_y, z - loop * 2.4), material, rotation=(0, math.radians(random.uniform(-4, 4)), 0), bevel=0))
    parts.append(cylinder('tag_dot', 0.014, 0.0015, (sx + width * 1.08, face_y, z + loop * 2.2), material, rotation=(math.pi / 2, 0, 0), vertices=10))
    return parts


def rust_runs(x0, x1, face_y, top, count):
    parts = []
    for _ in range(count):
        length = random.uniform(0.03, 0.16)
        x = random.uniform(x0, x1)
        parts.append(box('rust_run', (random.uniform(0.003, 0.009), 0.0012, length), (x, face_y, top + length / 2), rust, bevel=0))
    return parts


def transformer():
    w, d, h = 1.1, 0.95, 1.0
    parts = [
        box('pad', (w + 0.4, d + 0.45, 0.12), (0, 0, 0.06), concrete, bevel=0.02),
        box('body', (w, d, h), (0, 0, 0.12 + h / 2), transformer_paint, bevel=0.03),
        box('lid', (w + 0.03, d + 0.03, 0.03), (0, 0, 0.12 + h + 0.01), transformer_paint, rotation=(math.radians(1.5), 0, 0), bevel=0.012),
        box('door_seam', (0.006, 0.004, h - 0.1), (0, -d / 2 - 0.001, 0.12 + h / 2), cavity, bevel=0),
        box('door_bottom', (w - 0.06, 0.004, 0.006), (0, -d / 2 - 0.001, 0.2), cavity, bevel=0),
        box('handle_box', (0.1, 0.04, 0.12), (0.12, -d / 2 - 0.02, 0.62), transformer_paint, bevel=0.008),
        box('hasp', (0.05, 0.03, 0.04), (0.12, -d / 2 - 0.05, 0.6), steel, bevel=0.004),
        cylinder('padlock', 0.024, 0.018, (0.12, -d / 2 - 0.07, 0.56), steel, rotation=(math.pi / 2, 0, 0), vertices=16),
        box('penta_bolt', (0.03, 0.02, 0.03), (-0.12, -d / 2 - 0.01, 0.62), steel, bevel=0.004),
        box('warning', (0.34, 0.003, 0.2), (-0.3, -d / 2 - 0.0016, 0.9), warning_yellow, bevel=0),
        box('warning_band', (0.34, 0.002, 0.055), (-0.3, -d / 2 - 0.0033, 0.98), warning_red, bevel=0),
        lettering('DANGER', 0.036, (-0.3, -d / 2 - 0.0045, 0.98), white),
        lettering('HIGH VOLTAGE', 0.028, (-0.3, -d / 2 - 0.0035, 0.9), ink),
        lettering('KEEP OUT', 0.026, (-0.3, -d / 2 - 0.0035, 0.85), ink),
        lettering('T-4127', 0.07, (0.28, -d / 2 - 0.002, 0.95), stencil),
        lettering('3 M CLEARANCE', 0.03, (0, -d / 2 - 0.002, 0.3), stencil),
    ]
    for x in (-0.45, 0.45):
        for y in (-0.38, 0.38):
            parts.append(cylinder('anchor', 0.012, 0.03, (x, y, 0.13), steel, vertices=8))
    for side in (-1, 1):
        parts.append(box('vent', (0.004, 0.3, 0.12), (side * (w / 2 + 0.002), 0, 0.95), cavity, bevel=0))
    parts.extend(rust_runs(-0.5, 0.5, -d / 2 - 0.0012, 0.13, 14))
    parts.extend(stickers_on(0.25, 0, 0.45, 0.8, -d / 2 - 0.0013, 2))
    parts.extend(tag(0.05, -d / 2 - 0.0014, 0.48, 0.6, tag_paint))
    return parts


def controller():
    w, d, h = 0.86, 0.58, 1.45
    parts = [
        box('base', (w + 0.25, d + 0.25, 0.28), (0, 0, 0.14), concrete, bevel=0.02),
        box('body', (w, d, h), (0, 0, 0.28 + h / 2), controller_metal, bevel=0.012),
        box('hood', (w + 0.06, d + 0.08, 0.04), (0, -0.01, 0.28 + h + 0.02), controller_metal, rotation=(math.radians(-3), 0, 0), bevel=0.01),
        box('door_seam_l', (0.005, 0.004, h - 0.08), (-w / 2 + 0.04, -d / 2 - 0.001, 0.28 + h / 2), cavity, bevel=0),
        box('door_seam_r', (0.005, 0.004, h - 0.08), (w / 2 - 0.04, -d / 2 - 0.001, 0.28 + h / 2), cavity, bevel=0),
        box('handle', (0.03, 0.05, 0.18), (w / 2 - 0.1, -d / 2 - 0.025, 0.95), steel, bevel=0.008),
        box('police_door', (0.18, 0.006, 0.22), (-0.18, -d / 2 - 0.003, 1.2), controller_metal, bevel=0.004),
        box('police_seam', (0.19, 0.002, 0.23), (-0.18, -d / 2 - 0.0005, 1.2), cavity, bevel=0),
        cylinder('lock', 0.016, 0.01, (w / 2 - 0.1, -d / 2 - 0.004, 1.1), steel, rotation=(math.pi / 2, 0, 0), vertices=14),
    ]
    for i in range(8):
        parts.append(box('louvre', (0.32, 0.012, 0.008), (0.1, -d / 2 - 0.006, 0.42 + i * 0.024), cavity, rotation=(math.radians(35), 0, 0), bevel=0))
    for side in (-1, 1):
        for i in range(6):
            parts.append(box('side_louvre', (0.004, 0.26, 0.008), (side * (w / 2 + 0.003), 0, 1.45 + i * 0.024), cavity, bevel=0))
    parts.append(box('meter_box', (0.22, 0.14, 0.3), (-w / 2 - 0.16, 0.0, 0.62), controller_metal, bevel=0.01))
    parts.append(box('meter_glass', (0.12, 0.004, 0.12), (-w / 2 - 0.16, -0.072, 0.66), cavity, bevel=0))
    parts.append(cylinder('conduit', 0.025, 0.36, (-w / 2 - 0.16, 0.0, 0.3), steel, vertices=12))
    parts.append(lettering('SIGNAL 207', 0.04, (0.0, -d / 2 - 0.0015, 1.55), ink))
    parts.extend(stickers_on(0, 0, 0.7, 1.4, -d / 2 - 0.0013, 7))
    parts.extend(tag(-0.02, -d / 2 - 0.0016, 0.82, 0.62, tag_blue))
    return parts


def pedestal():
    parts = [
        box('stake', (0.28, 0.28, 0.9), (0, 0, 0.45), pedestal_paint, bevel=0.02),
        cylinder('dome', 0.17, 0.08, (0, 0, 0.92), pedestal_paint, vertices=24),
        box('band', (0.285, 0.285, 0.03), (0, 0, 0.62), cavity, bevel=0),
        box('label', (0.12, 0.002, 0.07), (0, -0.141, 0.75), white, bevel=0),
        lettering('TELEPHONE', 0.014, (0, -0.1425, 0.765), ink),
        lettering('CALL BEFORE', 0.011, (0, -0.1425, 0.745), ink),
        lettering('YOU DIG', 0.011, (0, -0.1425, 0.73), ink),
        box('bolt', (0.02, 0.01, 0.02), (0, -0.142, 0.58), steel, bevel=0.003),
    ]
    parts.extend(stickers_on(0, 0, 0.3, 0.55, -0.1412, 1))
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


built = [assemble('Cabinet0', transformer(), 0.0), assemble('Cabinet1', controller(), SPACING), assemble('Cabinet2', pedestal(), SPACING * 2)]
bpy.ops.object.select_all(action='DESELECT')
for obj in built:
    obj.select_set(True)
bpy.context.view_layer.objects.active = built[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=40, location=(SPACING, 0, 0))
ground = bpy.context.active_object
ground_mat = flat('ground', (0.3, 0.29, 0.27), 0.9)
ground.data.materials.append(ground_mat)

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
linear = np.clip(colour[:, :, :3] * (0.3 + 0.7 * ao[:, :, :1]), 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('utility_cabinets', atlas, atlas, alpha=False)
baked_img.pixels.foreach_set(final.ravel())
baked = bpy.data.materials.new('utility_cabinets')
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
for obj in built:
    obj.visible_camera = False
for index, obj in enumerate(built):
    camera.location = (index * SPACING, 0, 10)
    scene.render.filepath = f'{out}/cabinet_shadow_{index}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(shot.pixels[:], np.float32).reshape(SHADOW, SHADOW, 4)[:, :, 3]
    grid = np.linspace(-1, 1, SHADOW)
    fade = np.clip((np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2) - 0.75) / 0.24, 0, 1)
    strips.append(alpha * (1 - fade * fade * (3 - 2 * fade)))
stack = np.concatenate(strips, axis=1)
rgba = np.zeros((SHADOW, SHADOW * len(built), 4), np.float32)
rgba[:, :, 3] = stack / max(float(stack.max()), 1e-6)
decal = bpy.data.images.new('cabinet_shadow', SHADOW * len(built), SHADOW, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/utility-cabinet-shadow.png'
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
bpy.ops.export_scene.gltf(filepath=f'{out}/utility-cabinets.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)

for index, obj in enumerate(built):
    obj.location = (index * 1.9 - 1.9, 0, 0)
camera.location = (0.4, -5.2, 1.8)
camera.rotation_euler = (math.radians(80), 0, math.radians(4))
camera_data.type = 'PERSP'
camera_data.lens = 35
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1100, 700
bpy.ops.mesh.primitive_plane_add(size=40)
bpy.context.active_object.data.materials.append(ground_mat)
scene.render.filepath = f'{out}/cabinet_preview.png'
bpy.ops.render.render(write_still=True)
print('CABINETS', [len(o.data.vertices) for o in built])
