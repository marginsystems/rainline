import bpy, bmesh, sys, math, random
from mathutils import Matrix, Vector, Euler

args = sys.argv[sys.argv.index('--') + 1:]
out, samples = args[0], int(args[1])
WIDTH = 0.95
LENGTH = 6.0
PIXELS_PER_METRE = 256
WALL_HEIGHT = 0.7
VARIANTS = ['gravel', 'mulch']

random.seed(0xF0D)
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
scene.cycles.max_bounces = 6
scene.cycles.use_denoising = True
scene.cycles.denoiser = 'OPENIMAGEDENOISE'
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.render.film_transparent = True
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.resolution_x = round(WIDTH * PIXELS_PER_METRE)
scene.render.resolution_y = round(LENGTH * PIXELS_PER_METRE)
scene.render.resolution_percentage = 100


def math_node(nodes, links, op, a, b=None):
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


def periodic_noise(nodes, links, scale, detail, ox):
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Object'], split.inputs[0])
    local_x = math_node(nodes, links, 'SUBTRACT', split.outputs['X'], ox)
    angle = math_node(nodes, links, 'MULTIPLY', split.outputs['Y'], math.tau / LENGTH)
    radius = LENGTH / math.tau
    combine = nodes.new('ShaderNodeCombineXYZ')
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'COSINE', angle), radius), combine.inputs[0])
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SINE', angle), radius), combine.inputs[1])
    links.new(local_x, combine.inputs[2])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.noise_dimensions = '3D'
    noise.inputs['Scale'].default_value = scale
    noise.inputs['Detail'].default_value = detail
    noise.inputs['Roughness'].default_value = 0.6
    links.new(combine.outputs[0], noise.inputs['Vector'])
    return noise.outputs['Fac'], local_x


def soil_material(name, ox, dry, damp):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    fine, across = periodic_noise(nodes, links, 22, 8, ox)
    broad, _ = periodic_noise(nodes, links, 3, 4, ox)
    wet = math_node(nodes, links, 'MAXIMUM', math_node(nodes, links, 'SUBTRACT', 1.0, math_node(nodes, links, 'MULTIPLY', across, 3.2)), 0.0)
    mix_fac = math_node(nodes, links, 'MINIMUM', math_node(nodes, links, 'ADD', math_node(nodes, links, 'MULTIPLY', wet, 0.6), math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', broad, 0.35), 1.2)), 1.0)
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(math_node(nodes, links, 'MAXIMUM', mix_fac, 0.0), mix.inputs['Factor'])
    mix.inputs[6].default_value = (*dry, 1)
    mix.inputs[7].default_value = (*damp, 1)
    speck = nodes.new('ShaderNodeMix')
    speck.data_type = 'RGBA'
    speck.blend_type = 'MULTIPLY'
    links.new(math_node(nodes, links, 'MULTIPLY', math_node(nodes, links, 'SUBTRACT', fine, 0.5), 1.4), speck.inputs['Factor'])
    links.new(mix.outputs[2], speck.inputs[6])
    speck.inputs[7].default_value = (0.6, 0.58, 0.55, 1)
    links.new(speck.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.95
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.4
    links.new(fine, bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def piece_material(name, roughness):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    attribute = nodes.new('ShaderNodeAttribute')
    attribute.attribute_name = 'tint'
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 240
    noise.inputs['Detail'].default_value = 4
    grain = nodes.new('ShaderNodeMix')
    grain.data_type = 'RGBA'
    grain.blend_type = 'MULTIPLY'
    links.new(math_node(nodes, links, 'MULTIPLY', noise.outputs['Fac'], 0.5), grain.inputs['Factor'])
    links.new(attribute.outputs['Color'], grain.inputs[6])
    grain.inputs[7].default_value = (0.55, 0.53, 0.5, 1)
    links.new(grain.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.3
    links.new(noise.outputs['Fac'], bump.inputs['Height'])
    links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


EDGE_TERMS = [(f, 0.05 / f ** 0.75, random.uniform(0, math.tau)) for f in (2, 3, 5, 8, 11, 17, 23, 31, 47, 61, 89, 113, 151)]


def edge_reach(y, phase):
    t = y / LENGTH * math.tau
    wave = sum(a * math.sin(f * t + p + phase * f) for f, a, p in EDGE_TERMS)
    return WIDTH - 0.13 + 0.55 * wave


def soil_strip(name, ox, phase, material):
    bm = bmesh.new()
    steps = 600
    rows = []
    for i in range(steps + 1):
        y = LENGTH * i / steps
        reach = edge_reach(y, phase)
        row = [bm.verts.new((ox + reach * k / 6, y, 0)) for k in range(7)]
        rows.append(row)
    for i in range(steps):
        for k in range(6):
            bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    scene.collection.objects.link(obj)
    obj.location = (0, 0, 0)
    return obj


def template(kind):
    bm = bmesh.new()
    if kind == 'ico':
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    elif kind == 'cube':
        bmesh.ops.create_cube(bm, size=1)
    else:
        centre = bm.verts.new((0, 0, 0))
        ring = [bm.verts.new((math.cos(k / 10 * math.tau) * (0.5 + 0.5 * abs(math.cos(k / 10 * math.tau))) * (0.45 if abs(math.sin(k / 10 * math.tau)) > 0.5 else 1), math.sin(k / 10 * math.tau) * 0.45, 0)) for k in range(10)]
        for k in range(10):
            bm.faces.new((centre, ring[k], ring[(k + 1) % 10]))
    bm.verts.ensure_lookup_table()
    coords = [Vector(v.co) for v in bm.verts]
    faces = [[v.index for v in f.verts] for f in bm.faces]
    bm.free()
    return coords, faces


TEMPLATES = {name: template(name) for name in ('ico', 'cube', 'leaf')}


def scatter(name, ox, phase, count, make, material, density, straggle=0.0):
    positions, polygons, colours = [], [], []
    placed = 0
    while placed < count:
        y = random.uniform(0, LENGTH)
        across = random.random() ** density * (edge_reach(y, phase) - 0.015)
        if random.random() < straggle:
            across = edge_reach(y, phase) + random.uniform(-0.02, 0.07)
        if random.random() > 1.0 - 0.6 * across / WIDTH:
            continue
        kind, warp, matrix, colour = make(ox + across, y)
        coords, faces = TEMPLATES[kind]
        placed += 1
        shifts = [0.0] + ([LENGTH] if y < 0.12 else []) + ([-LENGTH] if y > LENGTH - 0.12 else [])
        for shift in shifts:
            base = len(positions)
            for i, co in enumerate(coords):
                positions.append(Matrix.Translation((0, shift, 0)) @ matrix @ warp(i, Vector(co)))
            for face in faces:
                polygons.append([base + i for i in face])
                colours.append(colour)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(p) for p in positions], [], polygons)
    attribute = mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'CORNER')
    corner = 0
    for poly, colour in zip(mesh.polygons, colours):
        for _ in range(poly.loop_total):
            attribute.data[corner].color = (*colour, 1)
            corner += 1
        poly.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(material)
    scene.collection.objects.link(obj)
    return obj


STONES = [(0.42, 0.4, 0.37), (0.5, 0.47, 0.42), (0.33, 0.32, 0.3), (0.56, 0.52, 0.45), (0.38, 0.33, 0.27), (0.24, 0.23, 0.22), (0.6, 0.58, 0.54)]


def stone(x, y):
    size = random.choice((random.uniform(0.006, 0.012), random.uniform(0.01, 0.022), random.uniform(0.015, 0.03)))
    lumps = [random.uniform(-0.18, 0.18) for _ in range(len(TEMPLATES['ico'][0]))]
    warp = lambda i, co: co * (1 + lumps[i])
    matrix = Matrix.Translation((x, y, size * random.uniform(0.0, 0.35))) @ Euler((random.uniform(0, 6.3), random.uniform(0, 6.3), random.uniform(0, 6.3))).to_matrix().to_4x4() @ Matrix.Diagonal((size, size * random.uniform(0.6, 1.0), size * random.uniform(0.45, 0.8), 1))
    base = random.choice(STONES)
    shade = random.uniform(0.75, 1.2)
    return 'ico', warp, matrix, tuple(c * shade for c in base)


BARK = [(0.13, 0.085, 0.055), (0.17, 0.11, 0.07), (0.1, 0.07, 0.05), (0.2, 0.14, 0.09), (0.16, 0.13, 0.1), (0.24, 0.2, 0.16)]


def chip(x, y):
    length = random.uniform(0.015, 0.06)
    width = length * random.uniform(0.25, 0.6)
    thick = random.uniform(0.002, 0.006)
    jitter = [(random.uniform(-0.3, 0.3), random.uniform(-0.2, 0.2)) for _ in range(8)]
    def warp(i, co):
        jx, jy = jitter[i]
        return Vector((co.x * (1 + jx * (1 if co.y > 0 else 0.4)), co.y * (1 + jy), co.z))

    tilt = (random.uniform(-0.35, 0.35), random.uniform(-0.35, 0.35), random.uniform(0, 6.3))
    matrix = Matrix.Translation((x, y, random.uniform(0.0, 0.02))) @ Euler(tilt).to_matrix().to_4x4() @ Matrix.Diagonal((width, length, thick, 1))
    weathered = random.random() < 0.3
    shade = random.uniform(0.85, 1.15) * (1.5 if weathered else 1)
    colour = tuple(c * shade for c in random.choice(BARK))
    return 'cube', warp, matrix, colour


def leaf(x, y):
    size = random.uniform(0.025, 0.06)
    curl = [random.uniform(0, 0.12) for _ in range(11)]
    warp = lambda i, co: Vector((co.x, co.y, curl[i] if co.length > 0 else 0))
    matrix = Matrix.Translation((x, y, 0.004 + random.uniform(0, 0.01))) @ Euler((random.uniform(-0.3, 0.3), random.uniform(-0.3, 0.3), random.uniform(0, 6.3))).to_matrix().to_4x4() @ Matrix.Diagonal((size, size, size, 1))
    colour = random.choice([(0.32, 0.2, 0.08), (0.22, 0.14, 0.07), (0.4, 0.3, 0.14), (0.26, 0.22, 0.12)])
    return 'leaf', warp, matrix, colour


soil_gravel = soil_material('soil_gravel', 0.0, (0.2, 0.17, 0.13), (0.09, 0.075, 0.06))
soil_mulch = soil_material('soil_mulch', 10.0, (0.13, 0.09, 0.06), (0.06, 0.045, 0.03))
stone_mat = piece_material('stone', 0.75)
wall_mat = bpy.data.materials.new('wall')
wall_mat.use_nodes = True
wall_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.2, 0.2, 0.19, 1)
bark_mat = piece_material('bark', 0.9)
leaf_mat = piece_material('leaf', 0.8)

for index, variant in enumerate(VARIANTS):
    ox = index * 10.0
    phase = 1.3 + index * 2.1
    if variant == 'gravel':
        soil_strip('soil_gravel', ox, phase, soil_gravel)
        scatter('stones', ox, phase, 20000, stone, stone_mat, 1.25, 0.04)
    else:
        soil_strip('soil_mulch', ox, phase, soil_mulch)
        scatter('chips', ox, phase, 15000, chip, bark_mat, 1.1, 0.03)
    scatter('leaves', ox, phase, 70, leaf, leaf_mat, 1.6)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(ox - 0.5, LENGTH / 2, WALL_HEIGHT / 2))
    wall = bpy.context.active_object
    wall.scale = (1.0, LENGTH * 3, WALL_HEIGHT)
    wall.data.materials.append(wall_mat)

camera_data = bpy.data.cameras.new('top')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = LENGTH
camera = bpy.data.objects.new('top', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

for index, variant in enumerate(VARIANTS):
    camera.location = (index * 10.0 + WIDTH / 2, LENGTH / 2, 3)
    camera.rotation_euler = (0, 0, 0)
    scene.render.filepath = f'{out}/strip_{variant}.png'
    bpy.ops.render.render(write_still=True)

width = scene.render.resolution_x
height = scene.render.resolution_y
atlas = bpy.data.images.new('foundation-strips', width * len(VARIANTS), height, alpha=True)
pixels = [0.0] * (width * len(VARIANTS) * height * 4)
for index, variant in enumerate(VARIANTS):
    shot = bpy.data.images.load(f'{out}/strip_{variant}.png')
    source = list(shot.pixels)
    for row in range(height):
        start = (row * width * len(VARIANTS) + index * width) * 4
        pixels[start:start + width * 4] = source[row * width * 4:(row + 1) * width * 4]
atlas.pixels = pixels
atlas.filepath_raw = f'{out}/foundation-strips.png'
atlas.file_format = 'PNG'
atlas.save()
