import bpy, sys, math, mathutils
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
src, out, res, samples = args[0], args[1], int(args[2]), int(args[3])
variants = args[4].split(',')
CONTACT_REACH = 1.3
reach = CONTACT_REACH
FADE = (0.7, 0.98)
GAMMA = 0.6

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
scene.cycles.samples = samples
scene.cycles.transparent_max_bounces = 32
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = res
scene.render.resolution_y = res

world = bpy.data.worlds.new('sky')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world

meshes = {o.name.split('_')[2]: o for o in scene.objects if o.type == 'MESH'}

camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera = bpy.data.objects.new('cam', camera_data)
scene.collection.objects.link(camera)
scene.camera = camera

total = np.zeros((res, res), np.float32)
for variant in variants:
    for name, o in meshes.items():
        o.hide_render = name != variant
        o.visible_camera = False
    obj = meshes[variant]
    corners = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
    low = min(c.z for c in corners)
    high = max(c.z for c in corners)
    cx = (min(c.x for c in corners) + max(c.x for c in corners)) / 2
    cy = (min(c.y for c in corners) + max(c.y for c in corners)) / 2
    spread = 0.0
    for v in obj.data.vertices:
        w = obj.matrix_world @ v.co
        spread = max(spread, math.hypot(w.x - cx, w.y - cy))
    frame = max(high - low, spread * 2) * 1.03
    bpy.ops.mesh.primitive_plane_add(size=frame * reach * 1.2, location=(cx, cy, low))
    plane = bpy.context.view_layer.objects.active
    plane.is_shadow_catcher = True
    camera_data.ortho_scale = frame * reach
    camera.location = (cx, cy, high + 10)
    camera.rotation_euler = (0, 0, 0)
    scene.render.filepath = f'{out}/contact_{variant}.png'
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    alpha = np.array(image.pixels[:], np.float32).reshape(res, res, 4)[:, :, 3]
    total += alpha
    bpy.data.objects.remove(plane)
    print('CONTACT', variant, round(frame, 4), float(alpha.max()), float(alpha.mean()))

alpha = total / len(variants)
grid = np.linspace(-1.0, 1.0, res)
radius = np.sqrt(grid[None, :] ** 2 + grid[:, None] ** 2)
t = np.clip((radius - FADE[0]) / (FADE[1] - FADE[0]), 0.0, 1.0)
alpha = alpha * (1.0 - t * t * (3.0 - 2.0 * t))
alpha = (alpha / max(float(alpha.max()), 1e-6)) ** GAMMA
rgba = np.zeros((res, res, 4), np.float32)
rgba[:, :, 3] = alpha
image = bpy.data.images.new('ChaparralContact', res, res, alpha=True)
image.pixels.foreach_set(rgba.ravel())
image.filepath_raw = f'{out}/chaparral-contact.png'
image.file_format = 'PNG'
image.save()
print('DONE', float(alpha.mean()))
