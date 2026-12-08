import bpy, sys, math, mathutils
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
out, res, samples, reach = args[0], int(args[1]), int(args[2]), float(args[3])
sources = args[4:]
FADE = (0.62, 0.98)
GAMMA = 0.75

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
scene.cycles.transparent_max_bounces = 64
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = res
scene.render.resolution_y = res

world = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

total = np.zeros((res, res), np.float32)
for index, src in enumerate(sources):
    before = set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=src)
    parts = [o for o in scene.objects if o not in before and o.type == 'MESH']
    for part in parts:
        if 'Far' in part.name:
            part.hide_render = True
    kept = [p for p in parts if not p.hide_render]
    corners = [p.matrix_world @ mathutils.Vector(c) for p in kept for c in p.bound_box]
    low = min(c.z for c in corners)
    high = max(c.z for c in corners)
    radius = max(max(abs(c.x), abs(c.y)) for c in corners)
    for part in kept:
        part.visible_camera = False
    bpy.ops.mesh.primitive_plane_add(size=radius * reach * 2.4, location=(0, 0, low))
    plane = bpy.context.view_layer.objects.active
    plane.is_shadow_catcher = True
    camera_data.ortho_scale = radius * reach * 2
    camera.location = (0, 0, high + 10)
    camera.rotation_euler = (0, 0, 0)
    scene.render.filepath = f'{out}/tree_contact_{index}.png'
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(image.pixels[:], np.float32).reshape(res, res, 4)[:, :, 3]
    total += alpha
    print('TREE', src, round(radius, 3), round(high - low, 3), float(alpha.max()), float(alpha.mean()))
    bpy.data.objects.remove(plane)
    for part in parts:
        bpy.data.objects.remove(part)

alpha = total / len(sources)
grid = np.linspace(-1.0, 1.0, res)
radial = np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2)
t = np.clip((radial - FADE[0]) / (FADE[1] - FADE[0]), 0.0, 1.0)
alpha = alpha * (1.0 - t * t * (3.0 - 2.0 * t))
alpha = (alpha / max(float(alpha.max()), 1e-6)) ** GAMMA
rgba = np.zeros((res, res, 4), np.float32)
rgba[:, :, 3] = alpha
image = bpy.data.images.new('TreeContact', res, res, alpha=True)
image.pixels.foreach_set(rgba.ravel())
image.filepath_raw = f'{out}/tree-contact.png'
image.file_format = 'PNG'
image.save()
print('DONE', float(alpha.mean()))
