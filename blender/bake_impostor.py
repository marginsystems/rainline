import bpy, sys, math, mathutils
import numpy as np

BAKE = {
    'frame_margin': 1.03,
    'camera_distance': 30,
    'normal_samples_min': 8,
    'normal_samples_divisor': 4,
    'alpha_threshold': 0.02,
    'dilate_passes': 24,
}

args = sys.argv[sys.argv.index('--') + 1:]
src, outdir, views, res, samples = args[0], args[1], int(args[2]), int(args[3]), int(args[4])
variants = args[5].split(',')
passes = ['colour', 'normal']

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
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
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.render.resolution_x = res
scene.render.resolution_y = res
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.cycles.max_bounces = 6
scene.cycles.transparent_max_bounces = 32
scene.render.filter_size = 1.0

world = bpy.data.worlds.new('sky')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
scene.world = world

meshes = {}
for o in scene.objects:
    if o.type == 'MESH':
        meshes[o.name.split('_')[2]] = o

originals = {}
for o in meshes.values():
    for slot in o.material_slots:
        if slot.material and slot.material.name not in originals:
            originals[slot.material.name] = slot.material


def normal_material(material: bpy.types.Material) -> bpy.types.Material:
    copy = material.copy()
    copy.name = material.name + '_normal'
    tree = copy.node_tree
    nodes, links = tree.nodes, tree.links
    bsdf = next((n for n in nodes if n.type == 'BSDF_PRINCIPLED'), None)
    output = next(n for n in nodes if n.type == 'OUTPUT_MATERIAL')
    alpha_link = None
    if bsdf is not None:
        alpha_link = next((l for l in links if l.to_node == bsdf and l.to_socket.name == 'Alpha'), None)
    geometry = nodes.new('ShaderNodeNewGeometry')
    flip = nodes.new('ShaderNodeMath')
    flip.operation = 'MULTIPLY_ADD'
    flip.inputs[1].default_value = -2.0
    flip.inputs[2].default_value = 1.0
    links.new(geometry.outputs['Backfacing'], flip.inputs[0])
    scaled = nodes.new('ShaderNodeVectorMath')
    scaled.operation = 'SCALE'
    links.new(geometry.outputs['Normal'], scaled.inputs[0])
    links.new(flip.outputs[0], scaled.inputs['Scale'])
    combine = nodes.new('ShaderNodeCombineXYZ')
    for axis, socket in zip(('right', 'up', 'toward'), ('X', 'Y', 'Z')):
        dot = nodes.new('ShaderNodeVectorMath')
        dot.operation = 'DOT_PRODUCT'
        dot.name = 'axis_' + axis
        dot.label = 'axis_' + axis
        links.new(scaled.outputs[0], dot.inputs[0])
        links.new(dot.outputs['Value'], combine.inputs[socket])
    encode = nodes.new('ShaderNodeVectorMath')
    encode.operation = 'MULTIPLY_ADD'
    encode.inputs[1].default_value = (0.5, 0.5, 0.5)
    encode.inputs[2].default_value = (0.5, 0.5, 0.5)
    links.new(combine.outputs[0], encode.inputs[0])
    emission = nodes.new('ShaderNodeEmission')
    links.new(encode.outputs[0], emission.inputs['Color'])
    mix = nodes.new('ShaderNodeMixShader')
    clear = nodes.new('ShaderNodeBsdfTransparent')
    if alpha_link is not None:
        links.new(alpha_link.from_socket, mix.inputs[0])
    else:
        mix.inputs[0].default_value = 1.0
    links.new(clear.outputs[0], mix.inputs[1])
    links.new(emission.outputs[0], mix.inputs[2])
    for l in list(links):
        if l.to_node == output:
            links.remove(l)
    links.new(mix.outputs[0], output.inputs['Surface'])
    return copy


normals = {name: normal_material(m) for name, m in originals.items()}

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

frames = []
for variant in variants:
    for name, o in meshes.items():
        o.hide_render = name != variant
    obj = meshes[variant]
    corners = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
    low = min(c.z for c in corners)
    high = max(c.z for c in corners)
    cx = (min(c.x for c in corners) + max(c.x for c in corners)) / 2
    cy = (min(c.y for c in corners) + max(c.y for c in corners)) / 2
    reach = 0.0
    for v in obj.data.vertices:
        w = obj.matrix_world @ v.co
        reach = max(reach, math.hypot(w.x - cx, w.y - cy))
    size = max(high - low, reach * 2) * BAKE['frame_margin']
    camera_data.ortho_scale = size
    frames.append((variant, round(size, 4), round(cx, 4), round(cy, 4), round(low, 4)))
    for k in range(views):
        az = 2 * math.pi * k / views
        direction = mathutils.Vector((math.cos(az), math.sin(az), 0))
        camera.location = mathutils.Vector((cx, cy, low + size / 2)) + direction * BAKE['camera_distance']
        camera.rotation_euler = (-direction).to_track_quat('-Z', 'Y').to_euler()
        right = mathutils.Vector((-math.sin(az), math.cos(az), 0))
        for material in normals.values():
            for node in material.node_tree.nodes:
                if node.name == 'axis_right': node.inputs[1].default_value = right
                if node.name == 'axis_up': node.inputs[1].default_value = (0, 0, 1)
                if node.name == 'axis_toward': node.inputs[1].default_value = direction
        for kind in passes:
            for slot in obj.material_slots:
                base = slot.material.name.replace('_normal', '')
                slot.material = normals[base] if kind == 'normal' else originals[base]
            scene.cycles.samples = samples if kind == 'colour' else max(BAKE['normal_samples_min'], samples // BAKE['normal_samples_divisor'])
            scene.view_settings.view_transform = 'Standard' if kind == 'colour' else 'Raw'
            scene.render.filepath = f'{outdir}/{kind}_{variant}_{k:02d}.png'
            bpy.ops.render.render(write_still=True)

H, W = res * len(variants), res * views
colour = np.zeros((H, W, 4), np.float32)
normal = np.zeros((H, W, 4), np.float32)
for row, v in enumerate(variants):
    for k in range(views):
        for kind, target in (('colour', colour), ('normal', normal)):
            img = bpy.data.images.load(f'{outdir}/{kind}_{v}_{k:02d}.png')
            img.colorspace_settings.name = 'Non-Color'
            px = np.array(img.pixels[:], np.float32).reshape(res, res, 4)
            y0 = H - (row + 1) * res
            target[y0:y0 + res, k * res:(k + 1) * res] = px
alpha = colour[..., 3].copy()
rgb = colour[..., :3] * (alpha[..., None] > BAKE['alpha_threshold'])
known = (alpha > BAKE['alpha_threshold']).astype(np.float32)
nrgb = normal[..., :3] * known[..., None]


def dilate(rgb: np.ndarray, nrgb: np.ndarray, known: np.ndarray) -> None:
    h, w = known.shape
    for _ in range(BAKE['dilate_passes']):
        total = np.zeros_like(rgb); ntotal = np.zeros_like(nrgb); weight = np.zeros_like(known)
        padded_rgb = np.pad(rgb * known[..., None], ((1, 1), (1, 1), (0, 0)))
        padded_normal = np.pad(nrgb * known[..., None], ((1, 1), (1, 1), (0, 0)))
        padded_known = np.pad(known, 1)
        for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
            ys = slice(1 - dy, 1 - dy + h); xs = slice(1 - dx, 1 - dx + w)
            total += padded_rgb[ys, xs]
            ntotal += padded_normal[ys, xs]
            weight += padded_known[ys, xs]
        grow = (known == 0) & (weight > 0)
        rgb[grow] = total[grow] / weight[grow][..., None]
        nrgb[grow] = ntotal[grow] / weight[grow][..., None]
        known[grow] = 1.0


for y0 in range(0, H, res):
    for x0 in range(0, W, res):
        cell = (slice(y0, y0 + res), slice(x0, x0 + res))
        dilate(rgb[cell], nrgb[cell], known[cell])
nrgb[known == 0] = (0.5, 0.5, 1.0)
rgb[known == 0] = rgb[known > 0].mean(0)
def save(name: str, data: np.ndarray, channels: int) -> None:
    img = bpy.data.images.new(name, W, H, alpha=channels == 4)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels[:] = data.ravel()
    img.filepath_raw = f'{outdir}/{name}.png'
    img.file_format = 'PNG'
    img.save()
save('chaparral-impostor', np.dstack([rgb, alpha]), 4)
save('chaparral-impostor-normal', np.dstack([nrgb, np.ones_like(alpha)]), 4)
print('FRAMES', frames)
