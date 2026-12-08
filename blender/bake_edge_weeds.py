import bpy, bmesh, sys, math, random

args = sys.argv[sys.argv.index('--') + 1:]
out, samples = args[0], int(args[1])
COLUMNS = 4
ROWS = 2
CELL = 0.5
PIXELS = 384
SPACING = 2.0

random.seed(0x3EED)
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


def blade_material() -> bpy.types.Material:
    mat = bpy.data.materials.new('blade')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    attribute = nodes.new('ShaderNodeAttribute')
    attribute.attribute_type = 'OBJECT'
    attribute.attribute_name = 'color'
    coord = nodes.new('ShaderNodeTexCoord')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Generated'], split.inputs[0])
    tip = nodes.new('ShaderNodeMix')
    tip.data_type = 'RGBA'
    ramp = nodes.new('ShaderNodeMapRange')
    ramp.inputs['From Min'].default_value = 0.55
    ramp.inputs['From Max'].default_value = 1.0
    links.new(split.outputs['Z'], ramp.inputs['Value'])
    links.new(ramp.outputs['Result'], tip.inputs['Factor'])
    links.new(attribute.outputs['Color'], tip.inputs[6])
    tip.inputs[7].default_value = (0.36, 0.31, 0.17, 1)
    base = nodes.new('ShaderNodeMix')
    base.data_type = 'RGBA'
    low = nodes.new('ShaderNodeMapRange')
    low.inputs['From Min'].default_value = 0.25
    low.inputs['From Max'].default_value = 0.0
    links.new(split.outputs['Z'], low.inputs['Value'])
    links.new(low.outputs['Result'], base.inputs['Factor'])
    links.new(tip.outputs[2], base.inputs[6])
    base.inputs[7].default_value = (0.05, 0.045, 0.025, 1)
    links.new(base.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    bsdf.inputs['Subsurface Weight'].default_value = 0.0
    translucent = nodes.new('ShaderNodeBsdfTranslucent')
    links.new(base.outputs[2], translucent.inputs['Color'])
    mixed = nodes.new('ShaderNodeMixShader')
    mixed.inputs['Fac'].default_value = 0.25
    links.new(bsdf.outputs[0], mixed.inputs[1])
    links.new(translucent.outputs[0], mixed.inputs[2])
    links.new(mixed.outputs[0], nodes['Material Output'].inputs['Surface'])
    return mat


BLADE = blade_material()
GREEN = [(0.07, 0.13, 0.03), (0.09, 0.15, 0.04), (0.11, 0.16, 0.05), (0.13, 0.15, 0.05)]
DRY = [(0.3, 0.25, 0.13), (0.36, 0.3, 0.16), (0.26, 0.21, 0.11), (0.42, 0.36, 0.2)]


Colour = tuple[float, float, float]


def blade_point(cx: float, cy: float, height: float, lean: float, heading: float, t: float) -> tuple[float, float, float]:
    bend = lean * t * t
    return (cx + math.cos(heading) * bend * height, cy + math.sin(heading) * bend * height, height * t * (1 - 0.35 * abs(lean) * t))


def blade(cx: float, cy: float, height: float, width: float, lean: float, heading: float, colour: Colour, segments: int = 6) -> bpy.types.Object:
    mesh = bpy.data.meshes.new('blade')
    bm = bmesh.new()
    rows = []
    for i in range(segments + 1):
        t = i / segments
        x, y, z = blade_point(cx, cy, height, lean, heading, t)
        half = width * (1 - t ** 1.6) * 0.5 + 0.0004
        px, py = -math.sin(heading) * half, math.cos(heading) * half
        rows.append((bm.verts.new((x + px, y + py, z)), bm.verts.new((x - px, y - py, z))))
    for (a0, a1), (b0, b1) in zip(rows, rows[1:]):
        bm.faces.new((a0, a1, b1, b0))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('blade', mesh)
    obj['color'] = (*colour, 1)
    obj.data.materials.append(BLADE)
    scene.collection.objects.link(obj)
    return obj


def seed_head(x: float, y: float, z: float, length: float, colour: Colour) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, segments=8, ring_count=6, location=(x, y, z + length / 2))
    obj = bpy.context.active_object
    obj.scale = (length * 0.12, length * 0.12, length / 2)
    obj['color'] = (*colour, 1)
    obj.data.materials.append(BLADE)
    return obj


def jitter_colour(base: Colour, spread: float = 0.12) -> Colour:
    r, g, b = (max(0.0, c * random.uniform(1 - spread, 1 + spread)) for c in base)
    return (r, g, b)


def clump(ox: float, kind: str) -> None:
    count, height, dryness, spread, lean = {
        'green_tuft': (70, (0.12, 0.26), 0.15, 0.06, (0.2, 0.9)),
        'dry_tuft': (60, (0.15, 0.34), 0.85, 0.07, (0.3, 1.1)),
        'mixed_tall': (55, (0.2, 0.42), 0.55, 0.08, (0.15, 0.7)),
        'crabgrass': (90, (0.05, 0.12), 0.25, 0.14, (0.9, 1.6)),
        'foxtail': (40, (0.18, 0.36), 0.7, 0.06, (0.1, 0.5)),
        'sparse_dry': (22, (0.1, 0.3), 0.9, 0.08, (0.4, 1.2)),
        'joint_weed': (26, (0.04, 0.11), 0.2, 0.03, (0.4, 1.2)),
        'green_short': (80, (0.06, 0.15), 0.1, 0.09, (0.3, 1.0)),
    }[kind]
    for _ in range(int(count * 1.5)):
        r = abs(random.gauss(0, spread))
        a = random.uniform(0, math.tau)
        cx, cy = ox + r * math.cos(a), r * math.sin(a)
        h = random.uniform(*height)
        colour = jitter_colour(random.choice(DRY) if random.random() < dryness else random.choice(GREEN))
        outward = a + random.uniform(-0.6, 0.6)
        bend = random.uniform(*lean) * random.choice((1, 1, 1, -0.4))
        tip_x, tip_y, tip_z = blade_point(cx, cy, h, bend, outward, 1.0)
        if abs(tip_x - ox) > CELL / 2 - 0.02 or tip_z > CELL - 0.02:
            continue
        blade(cx, cy, h, random.uniform(0.0055, 0.011), bend, outward, colour)
        if kind == 'foxtail' and random.random() < 0.5:
            seed_head(tip_x, tip_y, tip_z, random.uniform(0.03, 0.06), jitter_colour((0.4, 0.36, 0.2)))
        if kind == 'mixed_tall' and random.random() < 0.15:
            seed_head(tip_x, tip_y, tip_z, random.uniform(0.02, 0.04), jitter_colour((0.33, 0.3, 0.17)))


KINDS = ['green_tuft', 'dry_tuft', 'mixed_tall', 'crabgrass', 'foxtail', 'sparse_dry', 'joint_weed', 'green_short']
for index, kind in enumerate(KINDS):
    clump(index * SPACING, kind)

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = CELL
camera = bpy.data.objects.new('cam', camera_data)
camera.rotation_euler = (math.pi / 2, 0, 0)
scene.collection.objects.link(camera)
scene.camera = camera
scene.render.resolution_x = scene.render.resolution_y = PIXELS
for index in range(len(KINDS)):
    camera.location = (index * SPACING, -3, CELL / 2)
    scene.render.filepath = f'{out}/weed_{index}.png'
    bpy.ops.render.render(write_still=True)

atlas = bpy.data.images.new('weeds', PIXELS * COLUMNS, PIXELS * ROWS, alpha=True)
pixels = [0.0] * (PIXELS * COLUMNS * PIXELS * ROWS * 4)
for index in range(len(KINDS)):
    shot = bpy.data.images.load(f'{out}/weed_{index}.png')
    data = shot.pixels[:]
    column, row = index % COLUMNS, ROWS - 1 - index // COLUMNS
    for y in range(PIXELS):
        src = y * PIXELS * 4
        dst = ((row * PIXELS + y) * PIXELS * COLUMNS + column * PIXELS) * 4
        pixels[dst:dst + PIXELS * 4] = data[src:src + PIXELS * 4]
atlas.pixels.foreach_set(pixels)
atlas.filepath_raw = f'{out}/edge-weeds.png'
atlas.file_format = 'PNG'
atlas.save()

camera.location = (3 * SPACING / 2 + 2.5, -5, 0.6)
camera.rotation_euler = (math.radians(80), 0, 0)
camera_data.type = 'PERSP'
camera_data.lens = 50
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.render.resolution_x, scene.render.resolution_y = 1200, 400
bpy.ops.mesh.primitive_plane_add(size=40)
ground = bpy.context.active_object
ground_mat = bpy.data.materials.new('ground')
ground_mat.use_nodes = True
ground_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.25, 0.24, 0.22, 1)
ground.data.materials.append(ground_mat)
scene.render.filepath = f'{out}/weeds_preview.png'
bpy.ops.render.render(write_still=True)
