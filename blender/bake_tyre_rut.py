import bpy, sys, math
import numpy as np

args: list[str] = sys.argv[sys.argv.index('--') + 1:]
out: str = args[0]
samples: int = int(args[1])
WIDTH: float = 0.56
LENGTH: float = 2.0
RES: tuple[int, int] = (168, 600)
MESH: tuple[int, int] = (300, 1300)
TYRE: float = 0.135
DEPTH: float = 0.03
BERM: float = 0.014
TREAD: float = 0.007
BLUR: int = 3
CHURN: float = 0.17

bpy.ops.wm.read_factory_settings(use_empty=True)
scene: bpy.types.Scene = bpy.context.scene
scene.render.engine = 'CYCLES'
try:
    prefs: bpy.types.AddonPreferences = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = True
    scene.cycles.device = 'GPU'
except Exception as error:
    print('GPU unavailable', error)
scene.cycles.samples = samples
world: bpy.types.World = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world
world.node_tree.nodes['Background'].inputs[1].default_value = 0.7
sun_data: bpy.types.SunLight = bpy.data.lights.new('sun', 'SUN')
sun_data.energy = 2.2
sun_data.angle = math.radians(8)
sun: bpy.types.Object = bpy.data.objects.new('sun', sun_data)
sun.rotation_euler = (math.radians(42), 0, math.radians(90))
scene.collection.objects.link(sun)

rng: np.random.Generator = np.random.default_rng(23)


def periodic_noise(x: np.ndarray, y: np.ndarray, waves: int) -> np.ndarray:
    total = np.zeros_like(x)
    for _ in range(waves):
        cycles_y = rng.integers(3, 40)
        fx = rng.uniform(8, 70)
        phase = rng.uniform(0, math.tau, 2)
        total += np.sin(x * fx + phase[0]) * np.sin(y * cycles_y * math.tau / LENGTH + phase[1]) / math.sqrt(cycles_y)
    return total / waves


def surface(x: np.ndarray, y: np.ndarray) -> np.ndarray:
    across = np.abs(x)
    inside = np.clip((TYRE - across) / 0.025, 0.0, 1.0)
    inside = inside * inside * (3 - 2 * inside)
    chevron = ((y + across * 0.55) % (LENGTH / 32)) / (LENGTH / 32)
    blocks = np.where(chevron < 0.45, 1.0, 0.0)
    centre_rib = np.where(across < 0.012, 1.0, 0.0)
    tread = np.maximum(blocks * np.where(across > 0.02, 1.0, 0.0), centre_rib)
    berm_t = np.clip((across - TYRE) / 0.07, 0.0, 1.0)
    berm = np.sin(berm_t * math.pi) * (across > TYRE)
    crumble = periodic_noise(x, y, 24)
    slump = 0.8 + 0.2 * np.sin(y * 3 * math.tau / LENGTH + 0.6) + 0.1 * np.sin(y * 7 * math.tau / LENGTH)
    height = -DEPTH * inside * slump + TREAD * tread * inside * (0.6 + 0.4 * crumble)
    height += BERM * berm * (0.75 + 0.5 * crumble)
    height += 0.004 * periodic_noise(x * 3, y, 40) + 0.006 * crumble * inside
    return height


nx: int = MESH[0]
ny: int = MESH[1]
xs: np.ndarray = np.linspace(-WIDTH / 2, WIDTH / 2, nx)
ys: np.ndarray = np.linspace(-0.15, LENGTH + 0.15, ny)
gx: np.ndarray
gy: np.ndarray
gx, gy = np.meshgrid(xs, ys)
def blur(values: np.ndarray, radius: int, axis: int) -> np.ndarray:
    padded = np.concatenate([values.take(range(radius, 0, -1), axis=axis), values, values.take(range(values.shape[axis] - 2, values.shape[axis] - radius - 2, -1), axis=axis)], axis=axis)
    total = np.cumsum(padded, axis=axis)
    total = np.concatenate([np.zeros_like(total.take([0], axis=axis)), total], axis=axis)
    upper = total.take(range(2 * radius + 1, total.shape[axis]), axis=axis)
    lower = total.take(range(0, total.shape[axis] - 2 * radius - 1), axis=axis)
    return (upper - lower) / (2 * radius + 1)


heights: np.ndarray = surface(gx, gy)
for _ in range(3):
    heights = blur(blur(heights, BLUR, 0), BLUR, 1)
flat: np.ndarray = np.zeros_like(heights)


def grid(name: str, z: np.ndarray) -> bpy.types.Object:
    verts = [(float(gx[j, i]), float(gy[j, i]), float(z[j, i])) for j in range(ny) for i in range(nx)]
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    mesh: bpy.types.Mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj: bpy.types.Object = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    return obj


sand: bpy.types.Material = bpy.data.materials.new('sand')
sand.use_nodes = True
sand.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.5, 0.5, 0.5, 1)
sand.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 1.0

camera_data: bpy.types.Camera = bpy.data.cameras.new('cam')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = LENGTH * 0.8
camera: bpy.types.Object = bpy.data.objects.new('cam', camera_data)
camera.location = (0, LENGTH / 2, 5)
scene.collection.objects.link(camera)
scene.camera = camera
scene.render.resolution_x, scene.render.resolution_y = RES
scene.render.pixel_aspect_x = 1
scene.view_settings.view_transform = 'Raw'
scene.render.image_settings.color_depth = '16'


def render(obj: bpy.types.Object, name: str) -> np.ndarray:
    obj.data.materials.append(sand)
    scene.render.filepath = f'{out}/{name}.png'
    bpy.ops.render.render(write_still=True)
    loaded: bpy.types.Image = bpy.data.images.load(scene.render.filepath)
    pixels: np.ndarray = np.array(loaded.pixels[:], np.float32).reshape(RES[1], RES[0], 4)[:, :, 0]
    obj.hide_render = True
    return pixels


camera_data.sensor_fit = 'VERTICAL'
camera_data.ortho_scale = LENGTH
rut: bpy.types.Object = grid('rut', heights)
lit: np.ndarray = render(rut, 'rut_raw')
plane: bpy.types.Object = grid('plane', flat)
base: np.ndarray = render(plane, 'flat_raw')
shade: np.ndarray = np.clip(lit / np.maximum(base, 1e-4), 0.0, 1.0)
px: np.ndarray = np.linspace(-WIDTH / 2, WIDTH / 2, RES[0])
churn: np.ndarray = np.clip((TYRE + 0.03 - np.abs(px)) / 0.05, 0.0, 1.0)
shade = shade * (1.0 - CHURN * churn)[None, :]
edge: np.ndarray = np.clip((WIDTH / 2 - np.abs(np.linspace(-WIDTH / 2, WIDTH / 2, RES[0]))) / 0.06, 0.0, 1.0)
shade = 1.0 - (1.0 - shade) * (edge * edge * (3 - 2 * edge))[None, :]
rgba: np.ndarray = np.ones((RES[1], RES[0], 4), np.float32)
rgba[:, :, 0] = rgba[:, :, 1] = rgba[:, :, 2] = shade
image: bpy.types.Image = bpy.data.images.new('tyre_rut', RES[0], RES[1], alpha=False)
image.pixels.foreach_set(rgba.ravel())
image.filepath_raw = f'{out}/tyre-rut.png'
image.file_format = 'PNG'
image.save()
print('RUT', float(shade.min()), float(shade.mean()), float(shade.max()))
