import bpy, sys, math, random
import numpy as np

args: list[str] = sys.argv[sys.argv.index('--') + 1:]
out: str = args[0]
samples: int = int(args[1])
TILE_W = 512
TILE_H = 1024
PANEL_W = 1.0
PANEL_H = 2.0
PERIODS = 14
WIRE = 0.0023
ALPHA_GAIN = 1.4
VARIANTS = ['plain', 'green', 'beige']
SLAT_COLOURS = {'green': (0.035, 0.075, 0.04), 'beige': (0.32, 0.27, 0.19)}

random.seed(0xC41)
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
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Standard'
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.resolution_x, scene.render.resolution_y = TILE_W, TILE_H
world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.9, 0.9, 0.9, 1)
scene.world = world


def galvanised() -> bpy.types.Material:
    mat = bpy.data.materials.new('galvanised')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new('ShaderNodeTexCoord')
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = 3.0
    tex.inputs['Detail'].default_value = 8
    links.new(coord.outputs['Object'], tex.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.4
    ramp.color_ramp.elements[0].color = (0.56, 0.57, 0.56, 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (0.27, 0.22, 0.17, 1)
    links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    bsdf = nodes['Principled BSDF']
    links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Metallic'].default_value = 0.7
    bsdf.inputs['Roughness'].default_value = 0.45
    return mat


def slat_material(colour: tuple[float, float, float]) -> bpy.types.Material:
    mat = bpy.data.materials.new(f'slat_{colour}')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (30.0, 1.0, 2.0)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    tex = nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = 2.0
    tex.inputs['Detail'].default_value = 6
    links.new(mapping.outputs['Vector'], tex.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*colour, 1)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*(c * 1.6 + 0.03 for c in colour), 1)
    links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    grime = nodes.new('ShaderNodeTexNoise')
    grime.inputs['Scale'].default_value = 4.0
    grime.inputs['Detail'].default_value = 8
    links.new(coord.outputs['Object'], grime.inputs['Vector'])
    low = nodes.new('ShaderNodeMapRange')
    sep = nodes.new('ShaderNodeSeparateXYZ')
    links.new(coord.outputs['Object'], sep.inputs[0])
    links.new(sep.outputs['Z'], low.inputs['Value'])
    low.inputs['From Min'].default_value = -0.4
    low.inputs['From Max'].default_value = -1.0
    mul = nodes.new('ShaderNodeMath')
    mul.operation = 'MULTIPLY'
    mul.use_clamp = True
    links.new(low.outputs['Result'], mul.inputs[0])
    links.new(grime.outputs['Fac'], mul.inputs[1])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(mul.outputs[0], mix.inputs['Factor'])
    links.new(ramp.outputs['Color'], mix.inputs[6])
    mix.inputs[7].default_value = (0.08, 0.07, 0.055, 1)
    bsdf = nodes['Principled BSDF']
    links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    return mat


def wire_line(start: tuple[float, float, float], end: tuple[float, float, float], material: bpy.types.Material, collection: bpy.types.Collection) -> bpy.types.Object:
    curve = bpy.data.curves.new('wire', 'CURVE')
    curve.dimensions = '3D'
    curve.bevel_depth = WIRE
    curve.bevel_resolution = 1
    spline = curve.splines.new('POLY')
    spline.points.add(1)
    spline.points[0].co = (*start, 1)
    spline.points[1].co = (*end, 1)
    obj = bpy.data.objects.new('wire', curve)
    obj.data.materials.append(material)
    collection.objects.link(obj)
    return obj


metal = galvanised()
fabric = bpy.data.collections.new('fabric')
scene.collection.children.link(fabric)
step = PANEL_W / PERIODS
reach = PANEL_H + PANEL_W
for k in range(-int(reach * 2 / step) - 2, int(reach * 2 / step) + 3):
    c = k * step
    for direction in (1, -1):
        y = 0.004 if direction > 0 else -0.004
        wire_line((c - 4.0, y, -4.0 * direction - PANEL_H / 2), (c + 4.0, y, 4.0 * direction - PANEL_H / 2), metal, fabric)

slat_objects: dict[str, bpy.types.Collection] = {}
for name, colour in SLAT_COLOURS.items():
    mat = slat_material(colour)
    group = bpy.data.collections.new(name)
    scene.collection.children.link(group)
    for index in range(PERIODS * 2):
        x = -PANEL_W / 2 + (index + 0.5) * PANEL_W / (PERIODS * 2)
        top = PANEL_H / 2 - random.uniform(0.0, 0.05)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x, 0.012, (top - PANEL_H / 2 + 0.02) / 2))
        slat = bpy.context.active_object
        slat.scale = (PANEL_W / (PERIODS * 2) - 0.004, 0.003, top + PANEL_H / 2 - 0.02)
        slat.rotation_euler = (0, 0, math.radians(random.uniform(-25, 25)))
        slat.data.materials.append(mat)
        for parent in slat.users_collection:
            parent.objects.unlink(slat)
        group.objects.link(slat)
    slat_objects[name] = group

camera_data = bpy.data.cameras.new('front')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = PANEL_H
camera = bpy.data.objects.new('front', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera
camera.location = (0, -5, 0)
camera.rotation_euler = (math.radians(90), 0, 0)
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy = 1.5
sun_obj = bpy.data.objects.new('sun', sun)
sun_obj.rotation_euler = (math.radians(60), 0, math.radians(20))
scene.collection.objects.link(sun_obj)

tiles: list[np.ndarray] = []
for variant in VARIANTS:
    for name, group in slat_objects.items():
        group.hide_render = name != variant
    scene.render.filepath = f'{out}/chain_{variant}.png'
    bpy.ops.render.render(write_still=True)
    shot = bpy.data.images.load(scene.render.filepath)
    tiles.append(np.array(shot.pixels[:], np.float32).reshape(TILE_H, TILE_W, 4))

atlas = np.concatenate(tiles, axis=1)
atlas[:, :, 3] = np.clip(atlas[:, :, 3] * ALPHA_GAIN, 0.0, 1.0)
image = bpy.data.images.new('chain-link', TILE_W * len(VARIANTS), TILE_H, alpha=True)
image.pixels.foreach_set(atlas.ravel())
image.filepath_raw = f'{out}/chain-link.png'
image.file_format = 'PNG'
image.save()
print('CHAIN', [float(t[:, :, 3].mean()) for t in tiles])
