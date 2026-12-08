import bpy, bmesh, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, samples, atlas = args[0], int(args[1]), int(args[2])
DECK = 2.05
SHADOW_RES = 256
SHADOW_REACH = 9.0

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
world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world


def paint(name: str, colour: tuple[float, float, float], grime: float, streaks: float, scale: float = 7.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    bsdf = nodes['Principled BSDF']
    coord = nodes.new('ShaderNodeTexCoord')
    mapping = nodes.new('ShaderNodeMapping')
    mapping.inputs['Scale'].default_value = (scale, scale, scale * 0.12)
    links.new(coord.outputs['Object'], mapping.inputs['Vector'])
    noise = nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 3.0
    noise.inputs['Detail'].default_value = 8
    links.new(mapping.outputs['Vector'], noise.inputs['Vector'])
    ramp = nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[0].color = (*[c * (1 - streaks) for c in colour], 1)
    ramp.color_ramp.elements[1].position = 0.75
    ramp.color_ramp.elements[1].color = (*colour, 1)
    links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    world_pos = nodes.new('ShaderNodeNewGeometry')
    split = nodes.new('ShaderNodeSeparateXYZ')
    links.new(world_pos.outputs['Position'], split.inputs[0])
    dust = nodes.new('ShaderNodeMapRange')
    dust.inputs['From Min'].default_value = 0.9
    dust.inputs['From Max'].default_value = 0.0
    links.new(split.outputs['Z'], dust.inputs['Value'])
    speck = nodes.new('ShaderNodeTexNoise')
    speck.inputs['Scale'].default_value = 40
    speck.inputs['Detail'].default_value = 6
    links.new(coord.outputs['Object'], speck.inputs['Vector'])
    dust_mask = nodes.new('ShaderNodeMath')
    dust_mask.operation = 'MULTIPLY'
    links.new(dust.outputs['Result'], dust_mask.inputs[0])
    links.new(speck.outputs['Fac'], dust_mask.inputs[1])
    mix = nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    links.new(dust_mask.outputs[0], mix.inputs['Factor'])
    links.new(ramp.outputs['Color'], mix.inputs[6])
    mix.inputs[7].default_value = (0.62, 0.56, 0.46, 1)
    grime_mix = nodes.new('ShaderNodeMix')
    grime_mix.data_type = 'RGBA'
    grime_mix.blend_type = 'MULTIPLY'
    grime_mix.inputs['Factor'].default_value = grime
    gnoise = nodes.new('ShaderNodeTexNoise')
    gnoise.inputs['Scale'].default_value = 1.5
    gnoise.inputs['Detail'].default_value = 4
    links.new(coord.outputs['Object'], gnoise.inputs['Vector'])
    links.new(mix.outputs[2], grime_mix.inputs[6])
    links.new(gnoise.outputs['Color'], grime_mix.inputs[7])
    links.new(grime_mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.6
    return mat


MATS = {
    'blue': paint('blue', (0.33, 0.58, 0.72), 0.18, 0.12),
    'white': paint('white', (0.8, 0.8, 0.77), 0.22, 0.14),
    'wood': paint('wood', (0.36, 0.3, 0.24), 0.3, 0.35, 12),
    'glass': paint('glass', (0.03, 0.04, 0.05), 0.0, 0.2),
    'red': paint('red', (0.75, 0.12, 0.06), 0.15, 0.1),
    'yellow': paint('yellow', (0.85, 0.55, 0.08), 0.2, 0.1),
}
parts = []


def box(name: str, size: tuple[float, float, float], location: tuple[float, float, float], mat: str, rotation: tuple[float, float, float] = (0, 0, 0)) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(MATS[mat])
    parts.append(obj)
    return obj


def beam(name: str, start: tuple[float, float, float], end: tuple[float, float, float], width: float, mat: str) -> bpy.types.Object:
    sx, sy, sz = start
    ex, ey, ez = end
    length = math.dist(start, end)
    mid = ((sx + ex) / 2, (sy + ey) / 2, (sz + ez) / 2)
    dx, dy, dz = ex - sx, ey - sy, ez - sz
    pitch = math.atan2(math.hypot(dx, dy), dz)
    yaw = math.atan2(dy, dx)
    return box(name, (width, width, length), mid, mat, (0, pitch, yaw))


for i, (x, y) in enumerate([(-1.45, -1.25), (1.45, -1.25), (-1.45, 1.25), (1.45, 1.25)]):
    box(f'post{i}', (0.2, 0.2, DECK + 0.3), (x, y, (DECK - 0.3) / 2), 'wood')
for i, (a, b) in enumerate([((-1.45, -1.25, 0.2), (1.45, -1.25, DECK - 0.25)), ((1.45, 1.25, 0.2), (-1.45, 1.25, DECK - 0.25)), ((-1.45, -1.25, 0.25), (-1.45, 1.25, DECK - 0.25)), ((1.45, 1.25, 0.25), (1.45, -1.25, DECK - 0.25))]):
    beam(f'brace{i}', a, b, 0.09, 'wood')
box('deck', (3.7, 3.3, 0.16), (0, 0, DECK), 'white')
box('deck_band', (3.76, 3.36, 0.1), (0, 0, DECK - 0.12), 'blue')
CAB = (2.7, 2.1, 2.15)
cab_y = 0.45
cab_z = DECK + 0.08
box('cab_low', (CAB[0], CAB[1], 0.95), (0, cab_y, cab_z + 0.475), 'blue')
box('cab_glass', (CAB[0] - 0.04, CAB[1] - 0.04, 0.85), (0, cab_y, cab_z + 0.95 + 0.425), 'glass')
for x in (-CAB[0] / 2, -CAB[0] / 6, CAB[0] / 6, CAB[0] / 2):
    for y in (cab_y - CAB[1] / 2, cab_y + CAB[1] / 2):
        box('mullion', (0.07, 0.07, 0.85), (x, y, cab_z + 1.375), 'white')
for y in (cab_y - 0.35, cab_y + 0.35):
    for x in (-CAB[0] / 2, CAB[0] / 2):
        box('mullion_side', (0.07, 0.07, 0.85), (x, y, cab_z + 1.375), 'white')
box('cab_top', (CAB[0], CAB[1], 0.35), (0, cab_y, cab_z + 1.8 + 0.175), 'blue')
box('sill', (CAB[0] + 0.06, CAB[1] + 0.06, 0.06), (0, cab_y, cab_z + 0.95), 'white')
box('roof', (3.3, 2.8, 0.14), (0, cab_y - 0.1, cab_z + 2.2), 'white', (math.radians(-4), 0, 0))
box('roof_fascia', (3.34, 2.84, 0.06), (0, cab_y - 0.1, cab_z + 2.12), 'blue', (math.radians(-4), 0, 0))
rail_z = DECK + 0.08
front = -1.6
for x in [-1.8 + 0.6 * k for k in range(7)]:
    box('baluster', (0.06, 0.06, 1.0), (x, front, rail_z + 0.5), 'white')
box('rail_top', (3.66, 0.08, 0.06), (0, front, rail_z + 1.0), 'white')
box('rail_mid', (3.66, 0.05, 0.05), (0, front, rail_z + 0.5), 'white')
for side in (-1, 1):
    for y in (front, front + 0.6, front + 1.15):
        box('side_baluster', (0.06, 0.06, 1.0), (side * 1.82, y, rail_z + 0.5), 'white')
    box('side_rail', (0.08, 1.2, 0.06), (side * 1.82, front + 0.58, rail_z + 1.0), 'white')
RAMP_LEN, RAMP_W = 5.4, 0.95
ramp_pitch = math.asin((DECK - 0.05) / RAMP_LEN)
run = RAMP_LEN * math.cos(ramp_pitch)
ramp_x0 = 1.85
box('ramp', (run / math.cos(ramp_pitch), RAMP_W, 0.1), (ramp_x0 + run / 2, 1.1, DECK / 2), 'white', (0, ramp_pitch, 0))
for k in range(1, 4):
    t = k / 4
    box('ramp_leg', (0.14, 0.14, DECK * (1 - t)), (ramp_x0 + run * t, 1.1, DECK * (1 - t) / 2), 'wood')
for y in (1.1 - RAMP_W / 2, 1.1 + RAMP_W / 2):
    beam('ramp_rail', (ramp_x0, y, DECK + 0.95), (ramp_x0 + run, y, 0.95), 0.06, 'white')
    for k in range(0, 5):
        t = k / 4.4
        box('ramp_post', (0.06, 0.06, 0.95), (ramp_x0 + run * t, y, DECK * (1 - t) + 0.47), 'white')
bpy.ops.mesh.primitive_cylinder_add(radius=0.11, depth=0.62, location=(-1.2, front - 0.08, rail_z + 0.7), rotation=(0, math.radians(80), 0))
can = bpy.context.active_object
can.data.materials.append(MATS['red'])
parts.append(can)
bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=4.7, location=(-1.6, -1.1, cab_z + 2.35))
pole = bpy.context.active_object
pole.data.materials.append(MATS['white'])
parts.append(pole)
box('flag', (0.02, 0.6, 0.4), (-1.6, -0.8, cab_z + 4.45), 'yellow')

bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
tower = bpy.context.active_object
tower.name = 'LifeguardTower'
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.006)
bpy.ops.object.mode_set(mode='OBJECT')

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
ground = bpy.context.active_object
sand = bpy.data.materials.new('sand')
sand.use_nodes = True
sand.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.55, 0.48, 0.38, 1)
ground.data.materials.append(sand)

image = bpy.data.images.new('colour', atlas, atlas, alpha=False, float_buffer=True)
occlusion = bpy.data.images.new('occlusion', atlas, atlas, alpha=False, float_buffer=True)


def bake(kind: str, target: bpy.types.Image) -> np.ndarray:
    for mat in tower.data.materials:
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = target
        mat.node_tree.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    tower.select_set(True)
    bpy.context.view_layer.objects.active = tower
    scene.render.bake.use_pass_direct = False
    scene.render.bake.use_pass_indirect = False
    scene.render.bake.use_pass_color = True
    scene.render.bake.margin = 6
    bpy.ops.object.bake(type=kind)
    for mat in tower.data.materials:
        for node in [n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE']:
            mat.node_tree.nodes.remove(node)
    return np.array(target.pixels[:], np.float32).reshape(atlas, atlas, 4)


colour = bake('DIFFUSE', image)
ao = bake('AO', occlusion)
final = colour.copy()
final[:, :, :3] = colour[:, :, :3] * (0.35 + 0.65 * ao[:, :, :1])
linear = np.clip(final[:, :, :3], 0.0, 1.0)
final[:, :, :3] = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)
baked_img = bpy.data.images.new('lifeguard_tower', atlas, atlas, alpha=False)
baked_img.pixels = final.ravel()
baked = bpy.data.materials.new('lifeguard_tower')
baked.use_nodes = True
tex = baked.node_tree.nodes.new('ShaderNodeTexImage')
tex.image = baked_img
bsdf = baked.node_tree.nodes['Principled BSDF']
baked.node_tree.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Roughness'].default_value = 0.62
glass = bpy.data.materials.new('tower_glass')
glass.use_nodes = True
glass_bsdf = glass.node_tree.nodes['Principled BSDF']
glass_bsdf.inputs['Base Color'].default_value = (0.09, 0.11, 0.13, 1)
glass_bsdf.inputs['Roughness'].default_value = 0.12
glass_slot = next(slot for slot, mat in enumerate(tower.data.materials) if mat.name == 'glass')
for poly in tower.data.polygons:
    poly.material_index = 1 if poly.material_index == glass_slot else 0
tower.data.materials[0] = baked
tower.data.materials[1] = glass
while len(tower.data.materials) > 2:
    tower.data.materials.pop()

ground.hide_render = False
ground.data.materials.clear()
ground.is_shadow_catcher = True
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = SHADOW_REACH * 2
camera = bpy.data.objects.new('cam', camera_data)
camera.location = (1.3, 0, 30)
scene.collection.objects.link(camera)
scene.camera = camera
tower.visible_camera = False
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = SHADOW_RES
scene.render.resolution_y = SHADOW_RES
scene.render.filepath = f'{out}/shadow_raw.png'
bpy.ops.render.render(write_still=True)
shadow = bpy.data.images.load(scene.render.filepath)
alpha = np.array(shadow.pixels[:], np.float32).reshape(SHADOW_RES, SHADOW_RES, 4)[:, :, 3]
grid = np.linspace(-1.0, 1.0, SHADOW_RES)
radial = np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2)
t = np.clip((radial - 0.75) / 0.23, 0.0, 1.0)
alpha = alpha * (1.0 - t * t * (3.0 - 2.0 * t))
rgba = np.zeros((SHADOW_RES, SHADOW_RES, 4), np.float32)
rgba[:, :, 3] = alpha / max(float(alpha.max()), 1e-6)
decal = bpy.data.images.new('tower_shadow', SHADOW_RES, SHADOW_RES, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/lifeguard-tower-shadow.png'
decal.file_format = 'PNG'
decal.save()

tower.visible_camera = True
bpy.data.objects.remove(ground)
bpy.ops.object.select_all(action='DESELECT')
tower.select_set(True)
bpy.ops.export_scene.gltf(filepath=f'{out}/lifeguard-tower.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)
print('TOWER', len(tower.data.vertices), len(tower.data.polygons), float(final[:, :, :3].mean()), float(alpha.mean()))
