import bpy, bmesh, sys, math
import numpy as np

args: list[str] = sys.argv[sys.argv.index('--') + 1:]
out: str = args[0]
samples: int = int(args[1])
SPAN, TOP, DEPTH, SAG = 9.6, 2.43, 1.0, 0.07
POLE_X = 5.0
NET_TEX = (2048, 256)
MESH = 0.1
SHADOW_RES, SHADOW_REACH = 256, 7.5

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

width, height = NET_TEX
u = np.arange(width)[None, :] / width * SPAN
v = np.arange(height)[:, None] / height * DEPTH
line = 0.0045
cords = (np.abs(((u + MESH / 2) % MESH) - MESH / 2) < line) | (np.abs(((v + MESH / 2) % MESH) - MESH / 2) < line)
top_tape = v > DEPTH - 0.075
bottom_tape = v < 0.05
side_tape = (u < 0.05) | (u > SPAN - 0.05)
alpha = (cords | top_tape | bottom_tape | side_tape).astype(np.float32)
rgb = np.zeros((height, width, 3), np.float32)
rgb[:] = (0.03, 0.03, 0.035)
tape = top_tape | bottom_tape | side_tape
rgb[tape] = (0.78, 0.78, 0.74)
grime = 0.85 + 0.15 * np.sin(u * 2.1 + np.sin(v * 7.0)) * np.cos(u * 0.7)
rgb[tape] *= grime[tape][:, None]
pixels = np.concatenate([rgb, alpha[:, :, None]], axis=2)
net_image = bpy.data.images.new('volleyball_net', width, height, alpha=True)
net_image.pixels.foreach_set(pixels.ravel())
net_image.alpha_mode = 'STRAIGHT'


def plain(name: str, colour: tuple[float, float, float], roughness: float, metallic: float = 0.0) -> bpy.types.Material:
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*colour, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat


steel = plain('volleyball_steel', (0.55, 0.56, 0.56), 0.45, 0.7)
pad = plain('volleyball_pad', (0.1, 0.22, 0.48), 0.7)
rope = plain('volleyball_rope', (0.72, 0.68, 0.58), 0.9)
net_mat = bpy.data.materials.new('volleyball_net')
net_mat.use_nodes = True
nodes, links = net_mat.node_tree.nodes, net_mat.node_tree.links
bsdf = nodes['Principled BSDF']
tex = nodes.new('ShaderNodeTexImage')
tex.image = net_image
tex.interpolation = 'Closest'
links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
bsdf.inputs['Roughness'].default_value = 0.8
if hasattr(net_mat, 'blend_method'):
    net_mat.blend_method = 'CLIP'
parts: list[bpy.types.Object] = []


def cylinder(radius: float, depth: float, location: tuple[float, float, float], mat: bpy.types.Material, rotation: tuple[float, float, float] = (0, 0, 0)) -> bpy.types.Object:
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=radius, depth=depth, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.data.materials.append(mat)
    parts.append(obj)
    return obj


def strand(start: tuple[float, float, float], end: tuple[float, float, float], radius: float, mat: bpy.types.Material) -> None:
    sx, sy, sz = start
    ex, ey, ez = end
    length = math.dist(start, end)
    mid = ((sx + ex) / 2, (sy + ey) / 2, (sz + ez) / 2)
    pitch = math.atan2(math.hypot(ex - sx, ey - sy), ez - sz)
    yaw = math.atan2(ey - sy, ex - sx)
    bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=radius, depth=length, location=mid, rotation=(0, pitch, yaw))
    obj = bpy.context.active_object
    obj.data.materials.append(mat)
    parts.append(obj)


for side in (-1, 1):
    cylinder(0.045, 2.95, (side * POLE_X, 0, 2.95 / 2 - 0.35), steel)
    cylinder(0.075, 1.6, (side * POLE_X, 0, 0.8), pad)
    cylinder(0.05, 0.04, (side * POLE_X, 0, 2.6), steel)
    strand((side * POLE_X, 0, 2.55), (side * (POLE_X + 2.3), 0, 0.02), 0.006, rope)
    strand((side * POLE_X, 0, TOP), (side * SPAN / 2, 0, TOP - 0.02), 0.005, rope)
    strand((side * POLE_X, 0, TOP - DEPTH + 0.05), (side * SPAN / 2, 0, TOP - DEPTH + 0.05), 0.004, rope)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(side * (POLE_X + 2.3), 0, 0.03))
    stake = bpy.context.active_object
    stake.scale = (0.12, 0.05, 0.06)
    stake.data.materials.append(steel)
    parts.append(stake)

bm = bmesh.new()
uv_layer = bm.loops.layers.uv.new('UVMap')
cols, rows = 24, 2
grid = []
for r in range(rows + 1):
    row = []
    for c in range(cols + 1):
        t = c / cols
        x = (t - 0.5) * SPAN
        sag = SAG * (1 - (2 * t - 1) ** 2)
        z = TOP - DEPTH * (1 - r / rows) - sag * (0.6 + 0.4 * r / rows)
        row.append(bm.verts.new((x, 0, z)))
    grid.append(row)
for r in range(rows):
    for c in range(cols):
        face = bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
        for loop, (cc, rr) in zip(face.loops, ((c, r), (c + 1, r), (c + 1, r + 1), (c, r + 1))):
            loop[uv_layer].uv = (cc / cols, rr / rows)
net_mesh = bpy.data.meshes.new('net')
bm.to_mesh(net_mesh)
bm.free()
net = bpy.data.objects.new('net', net_mesh)
scene.collection.objects.link(net)
net.data.materials.append(net_mat)
parts.append(net)

bpy.ops.object.select_all(action='DESELECT')
for p in parts:
    p.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
court = bpy.context.active_object
court.name = 'VolleyballNet'
for poly in court.data.polygons:
    poly.use_smooth = True

bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
ground = bpy.context.active_object
ground.is_shadow_catcher = True
camera_data = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = SHADOW_REACH * 2
camera = bpy.data.objects.new('cam', camera_data)
camera.location = (0, 0, 30)
scene.collection.objects.link(camera)
scene.camera = camera
court.visible_camera = False
scene.render.film_transparent = True
scene.view_settings.view_transform = 'Raw'
scene.render.resolution_x = SHADOW_RES
scene.render.resolution_y = SHADOW_RES // 2
camera_data.sensor_fit = 'HORIZONTAL'
scene.render.filepath = f'{out}/shadow_raw.png'
bpy.ops.render.render(write_still=True)
shadow = bpy.data.images.load(scene.render.filepath)
alpha_shadow = np.array(shadow.pixels[:], np.float32).reshape(SHADOW_RES // 2, SHADOW_RES, 4)[:, :, 3]
gx = np.linspace(-1.0, 1.0, SHADOW_RES)[None, :]
gy = np.linspace(-1.0, 1.0, SHADOW_RES // 2)[:, None]
edge = np.maximum(np.abs(gx), np.abs(gy))
t = np.clip((edge - 0.85) / 0.13, 0.0, 1.0)
alpha_shadow = alpha_shadow * (1.0 - t * t * (3.0 - 2.0 * t))
rgba = np.zeros((SHADOW_RES // 2, SHADOW_RES, 4), np.float32)
rgba[:, :, 3] = alpha_shadow / max(float(alpha_shadow.max()), 1e-6)
decal = bpy.data.images.new('net_shadow', SHADOW_RES, SHADOW_RES // 2, alpha=True)
decal.pixels.foreach_set(rgba.ravel())
decal.filepath_raw = f'{out}/volleyball-shadow.png'
decal.file_format = 'PNG'
decal.save()

court.visible_camera = True
bpy.data.objects.remove(ground)
bpy.ops.object.select_all(action='DESELECT')
court.select_set(True)
net_image.file_format = 'PNG'
bpy.ops.export_scene.gltf(filepath=f'{out}/volleyball-net.glb', export_format='GLB', export_image_format='WEBP', use_selection=True, export_apply=True)
print('NET', len(court.data.vertices), float(alpha.mean()), float(alpha_shadow.mean()))
