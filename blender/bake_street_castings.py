import bpy, sys, math
import numpy as np
from typing import TypedDict

Field = tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]


class Tile(TypedDict):
    name: str
    size: float
    word: str


args: list[str] = sys.argv[sys.argv.index('--') + 1:]
out: str = args[0]
samples: int = int(args[1])
atlas: int = int(args[2])
TILE: int = atlas // 2
GRID: int = 420
TILES: list[Tile] = [
    {'name': 'sewer', 'size': 1.1, 'word': 'SEWER'},
    {'name': 'storm', 'size': 1.1, 'word': 'STORM'},
    {'name': 'grate', 'size': 1.4, 'word': ''},
    {'name': 'valve', 'size': 0.42, 'word': 'WATER'},
]
SLOTS: list[tuple[int, int]] = [(0, 1), (1, 1), (0, 0), (1, 0)]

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
rng: np.random.Generator = np.random.default_rng(71)


def value_noise(n: int, cells: int, seed: int) -> np.ndarray:
    local = np.random.default_rng(seed)
    grid = local.random((cells + 2, cells + 2))
    t = np.linspace(0, cells, n)
    i = np.floor(t).astype(int)
    f = t - i
    f = f * f * (3 - 2 * f)
    a, b = grid[i][:, i], grid[i][:, i + 1]
    c, d = grid[i + 1][:, i], grid[i + 1][:, i + 1]
    top = a + (b - a) * f[None, :]
    bottom = c + (d - c) * f[None, :]
    return top + (bottom - top) * f[:, None]


def fbm(n: int, seed: int, octaves: tuple[int, ...] = (4, 9, 23, 61)) -> np.ndarray:
    total = np.zeros((n, n))
    weight = 0.5
    for k, cells in enumerate(octaves):
        total += weight * value_noise(n, cells, seed + k)
        weight *= 0.5
    return total / 0.9375


def text_mask(word: str, size: float, extent: float, n: int) -> np.ndarray:
    if not word:
        return np.zeros((n, n))
    for obj in list(scene.objects):
        bpy.data.objects.remove(obj)
    curve = bpy.data.curves.new(word, 'FONT')
    curve.body = word
    curve.size = size
    curve.align_x = 'CENTER'
    curve.align_y = 'CENTER'
    curve.offset = size * 0.06
    obj = bpy.data.objects.new(word, curve)
    scene.collection.objects.link(obj)
    mat = bpy.data.materials.new('white')
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.remove(nodes['Principled BSDF'])
    emit = nodes.new('ShaderNodeEmission')
    mat.node_tree.links.new(emit.outputs[0], nodes['Material Output'].inputs['Surface'])
    obj.data.materials.append(mat)
    cam_data = bpy.data.cameras.new('textcam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = extent
    cam = bpy.data.objects.new('textcam', cam_data)
    cam.location = (0, 0, 3)
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = n
    scene.render.film_transparent = True
    scene.view_settings.view_transform = 'Standard'
    scene.cycles.samples = 4
    scene.render.filepath = f'{out}/text_{word}.png'
    bpy.ops.render.render(write_still=True)
    image = bpy.data.images.load(scene.render.filepath)
    mask = np.array(image.pixels[:], np.float32).reshape(n, n, 4)[:, :, 3]
    for leftover in list(scene.objects):
        bpy.data.objects.remove(leftover)
    return np.clip(mask, 0, 1)


def smooth_band(r: np.ndarray, inner: float, outer: float, soft: float) -> np.ndarray:
    return np.clip((r - inner) / soft, 0, 1) * np.clip((outer - r) / soft, 0, 1)


def manhole(spec: Tile, n: int, storm: bool) -> Field:
    s = spec['size']
    xs = np.linspace(-s / 2, s / 2, n)
    x, y = np.meshgrid(xs, xs)
    r = np.hypot(x, y)
    theta = np.arctan2(y, x)
    grain = fbm(n, 11 if storm else 5)
    height = 0.0012 * (fbm(n, 31, (40, 90, 170)) - 0.5)
    frame = smooth_band(r, 0.334, 0.425, 0.004)
    height += 0.004 * frame
    groove = smooth_band(r, 0.326, 0.334, 0.002)
    height -= 0.012 * groove
    cover = np.clip((0.326 - r) / 0.003, 0, 1)
    if storm:
        rings = np.abs(((r + 0.012) % 0.05) - 0.025) < 0.009
        spokes = np.abs(((theta * 16 / math.tau) % 1) - 0.5) < 0.12
        pattern = (rings | spokes) & (r > 0.11) & (r < 0.3)
    else:
        u, v = (x + y) / math.sqrt(2), (x - y) / math.sqrt(2)
        cell = 0.042
        stud = (np.abs((u % cell) - cell / 2) < cell * 0.3) & (np.abs((v % cell) - cell / 2) < cell * 0.3)
        pattern = stud & (r > 0.13) & (r < 0.3)
    band = smooth_band(r, 0.3, 0.315, 0.002) + smooth_band(r, 0.115, 0.128, 0.002)
    letters = text_mask(spec['word'], 0.06 if storm else 0.07, s, n) * (r < 0.115)
    raised = np.clip(pattern.astype(float) + band + letters, 0, 1) * cover
    height += 0.004 * raised * cover
    for angle in (0.0, math.pi):
        hx, hy = 0.27 * math.cos(angle + 0.4), 0.27 * math.sin(angle + 0.4)
        hole = np.hypot(x - hx, y - hy) < 0.011
        height[hole] = -0.03
    patch_edge = 0.47 + 0.035 * (fbm(n, 3, (6, 13)) - 0.5)
    sealant = np.clip((patch_edge - r) / 0.01, 0, 1) * (r > 0.42)
    alpha = np.clip((patch_edge + 0.05 - r) / 0.05, 0, 1)
    iron = np.stack([0.055 + 0.02 * grain, 0.05 + 0.017 * grain, 0.046 + 0.014 * grain], -1)
    rust = np.array([0.13, 0.06, 0.028])
    polished = np.array([0.2, 0.19, 0.18])
    recess = (1 - raised) * cover + groove
    colour = iron + (rust - iron) * (0.55 * recess * fbm(n, 41))[:, :, None]
    wear = (raised + frame * 0.25) * np.clip(fbm(n, 51, (12, 30, 70)) * 1.6 - 0.3, 0, 1)
    colour = colour + (polished - colour) * (0.7 * wear)[:, :, None]
    asphalt = np.stack([0.045 + 0.02 * grain] * 3, -1)
    outside = np.clip((r - 0.425) / 0.004, 0, 1)
    colour = colour * (1 - outside)[:, :, None] + asphalt * outside[:, :, None] * (1 - 0.55 * sealant)[:, :, None]
    rough = 0.62 - 0.3 * wear - 0.08 * raised
    rough = rough * (1 - outside) + (0.92 - 0.3 * sealant) * outside
    return height, colour, alpha, rough


def grate(spec: Tile, n: int) -> Field:
    s = spec['size']
    xs = np.linspace(-s / 2, s / 2, n)
    x, y = np.meshgrid(xs, xs)
    grain = fbm(n, 61)
    apron = (np.abs(x) < 0.56) & (np.abs(y) < 0.36)
    frame = (np.abs(x) < 0.47) & (np.abs(y) < 0.24)
    opening = (np.abs(x) < 0.44) & (np.abs(y) < 0.21)
    bars = np.abs(((x + 0.44) % 0.042) - 0.021) < 0.0085
    cross = np.abs(y) < 0.012
    slot = opening & ~bars & ~cross
    height = 0.0015 * (fbm(n, 71, (30, 80)) - 0.5)
    height[frame] += 0.002
    height[slot] = -0.09
    concrete = np.stack([0.28 + 0.08 * grain, 0.27 + 0.075 * grain, 0.25 + 0.07 * grain], -1)
    stain = np.clip(fbm(n, 81, (5, 11)) * 1.5 - 0.35, 0, 1) * (np.abs(y) < 0.36)
    concrete = concrete * (1 - 0.45 * stain)[:, :, None]
    iron = np.stack([0.06 + 0.02 * grain, 0.052 + 0.016 * grain, 0.046 + 0.012 * grain], -1)
    colour = np.where(frame[:, :, None], iron, concrete)
    colour = np.where(slot[:, :, None], 0.004, colour)
    wear = (frame & ~slot) * np.clip(fbm(n, 91, (14, 40)) * 1.6 - 0.4, 0, 1)
    colour = colour + (np.array([0.19, 0.18, 0.17]) - colour) * (0.6 * wear)[:, :, None]
    soft = np.clip((0.58 - np.abs(x)) / 0.03, 0, 1) * np.clip((0.38 - np.abs(y)) / 0.03, 0, 1)
    alpha = soft
    rough = np.where(frame, 0.6 - 0.3 * wear, 0.9)
    rough = np.where(slot, 1.0, rough)
    return height, colour, alpha, rough


def valve(spec: Tile, n: int) -> Field:
    s = spec['size']
    xs = np.linspace(-s / 2, s / 2, n)
    x, y = np.meshgrid(xs, xs)
    r = np.hypot(x, y)
    grain = fbm(n, 101)
    collar = (np.abs(x) < 0.17) & (np.abs(y) < 0.17)
    frame = smooth_band(r, 0.103, 0.13, 0.002)
    lid = np.clip((0.1 - r) / 0.002, 0, 1)
    letters = text_mask(spec['word'], 0.045, s, n) * lid
    knurl = (np.abs(((x + y) % 0.018) - 0.009) < 0.003) * lid * (r > 0.065)
    height = 0.0015 * (fbm(n, 111, (20, 60)) - 0.5) + 0.002 * frame + 0.002 * np.clip(letters + knurl, 0, 1)
    height -= 0.008 * smooth_band(r, 0.1, 0.103, 0.001)
    concrete = np.stack([0.24 + 0.07 * grain, 0.23 + 0.065 * grain, 0.21 + 0.06 * grain], -1)
    iron = np.stack([0.06 + 0.02 * grain, 0.05 + 0.016 * grain, 0.045 + 0.012 * grain], -1)
    metal = np.clip(frame + lid, 0, 1)
    colour = concrete * (1 - metal)[:, :, None] + iron * metal[:, :, None]
    wear = np.clip(letters + knurl + frame * 0.5, 0, 1) * np.clip(fbm(n, 121, (10, 30)) * 1.6 - 0.3, 0, 1)
    colour = colour + (np.array([0.2, 0.19, 0.18]) - colour) * (0.65 * wear)[:, :, None]
    alpha = np.clip((0.185 - np.maximum(np.abs(x), np.abs(y))) / 0.015, 0, 1) * (1 + 0 * collar)
    rough = 0.88 * (1 - metal) + (0.6 - 0.3 * wear) * metal
    return height, colour, alpha, rough


def heightfield(name: str, spec: Tile, height: np.ndarray, colour: np.ndarray, offset: float) -> bpy.types.Object:
    n = height.shape[0]
    s = spec['size']
    xs = np.linspace(-s / 2, s / 2, n)
    x, y = np.meshgrid(xs, xs)
    verts = np.stack([x.ravel() + offset, y.ravel(), height.ravel()], -1)
    idx = np.arange(n * n).reshape(n, n)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[:-1, 1:].ravel(), idx[1:, 1:].ravel(), idx[1:, :-1].ravel()
    quads = np.stack([a, b, c, d], -1)
    mesh = bpy.data.meshes.new(name)
    mesh.vertices.add(len(verts))
    mesh.vertices.foreach_set('co', verts.astype(np.float32).ravel())
    mesh.loops.add(quads.size)
    mesh.loops.foreach_set('vertex_index', quads.astype(np.int32).ravel())
    mesh.polygons.add(len(quads))
    mesh.polygons.foreach_set('loop_start', (np.arange(len(quads)) * 4).astype(np.int32))
    mesh.polygons.foreach_set('loop_total', np.full(len(quads), 4, np.int32))
    mesh.update()
    mesh.validate()
    attr = mesh.color_attributes.new('albedo', 'FLOAT_COLOR', 'POINT')
    rgba = np.concatenate([colour.reshape(-1, 3), np.ones((n * n, 1))], -1).astype(np.float32)
    attr.data.foreach_set('color', rgba.ravel())
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = True
    mat = bpy.data.materials.new(f'{name}_mat')
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    attr_node = nodes.new('ShaderNodeVertexColor')
    attr_node.layer_name = 'albedo'
    links.new(attr_node.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.8
    mesh.materials.append(mat)
    return obj


world: bpy.types.World = bpy.data.worlds.new('overcast')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.world = world

fields: list[Field] = []
for index, spec in enumerate(TILES):
    if spec['name'] in ('sewer', 'storm'):
        fields.append(manhole(spec, GRID, spec['name'] == 'storm'))
    elif spec['name'] == 'grate':
        fields.append(grate(spec, GRID))
    else:
        fields.append(valve(spec, GRID))

scene.cycles.samples = samples
scene.view_settings.view_transform = 'Standard'
colour_img: bpy.types.Image = bpy.data.images.new('colour', atlas, atlas, alpha=False, float_buffer=True)
ao_img: bpy.types.Image = bpy.data.images.new('ao', atlas, atlas, alpha=False, float_buffer=True)
normal_img: bpy.types.Image = bpy.data.images.new('normal', atlas, atlas, alpha=False, float_buffer=True)
normal_img.colorspace_settings.name = 'Non-Color'
lows: list[tuple[bpy.types.Object, bpy.types.Object, bpy.types.Material]] = []
for index, (spec, (height, colour, alpha, _)) in enumerate(zip(TILES, fields)):
    offset = index * 3.0
    high = heightfield(f'high_{spec["name"]}', spec, height, colour, offset)
    bpy.ops.mesh.primitive_plane_add(size=spec['size'], location=(offset, 0, 0))
    low = bpy.context.active_object
    low.name = f'low_{spec["name"]}'
    col, row = SLOTS[index]
    uv = low.data.uv_layers.active
    for loop in low.data.loops:
        co = low.data.vertices[loop.vertex_index].co
        u = (co.x / spec['size'] + 0.5 + col) / 2
        v = (co.y / spec['size'] + 0.5 + row) / 2
        uv.data[loop.index].uv = (u, v)
    bake_mat = bpy.data.materials.new(f'bake_{spec["name"]}')
    bake_mat.use_nodes = True
    low.data.materials.append(bake_mat)
    lows.append((low, high, bake_mat))


def bake(kind: str, image: bpy.types.Image, first: bool) -> np.ndarray:
    for low, high, mat in lows:
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = image
        mat.node_tree.nodes.active = tex
    for i, (low, high, mat) in enumerate(lows):
        bpy.ops.object.select_all(action='DESELECT')
        high.select_set(True)
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        bake = scene.render.bake
        bake.use_selected_to_active = True
        bake.cage_extrusion = 0.06
        bake.max_ray_distance = 0.2
        bake.margin = 4
        bake.use_clear = first and i == 0
        bake.use_pass_direct = False
        bake.use_pass_indirect = False
        bake.use_pass_color = True
        bake.normal_space = 'TANGENT'
        bpy.ops.object.bake(type=kind)
    return np.array(image.pixels[:], np.float32).reshape(atlas, atlas, 4)


colour: np.ndarray = bake('DIFFUSE', colour_img, True)
ao: np.ndarray = bake('AO', ao_img, True)
normal: np.ndarray = bake('NORMAL', normal_img, True)

alpha: np.ndarray = np.zeros((atlas, atlas), np.float32)
rough: np.ndarray = np.ones((atlas, atlas), np.float32)
for index, (height, _, a, r) in enumerate(fields):
    col, row = SLOTS[index]
    resample = np.linspace(0, GRID - 1, TILE).astype(int)
    alpha[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE] = a[resample][:, resample]
    rough[row * TILE:(row + 1) * TILE, col * TILE:(col + 1) * TILE] = np.clip(r[resample][:, resample], 0, 1)
linear: np.ndarray = np.clip(colour[:, :, :3] * (0.35 + 0.65 * ao[:, :, :1]), 0, 1)
encoded: np.ndarray = np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.power(linear, 1 / 2.4) - 0.055)


def save(name: str, rgba: np.ndarray, colorspace: str) -> None:
    image = bpy.data.images.new(name, atlas, atlas, alpha=True)
    image.colorspace_settings.name = colorspace
    image.pixels.foreach_set(rgba.astype(np.float32).ravel())
    image.filepath_raw = f'{out}/{name}.webp'
    image.file_format = 'WEBP'
    image.save()


save('street-castings', np.concatenate([encoded, alpha[:, :, None]], -1), 'sRGB')
packed: np.ndarray = np.concatenate([normal[:, :, :3], rough[:, :, None]], -1)
save('street-castings-normal', packed, 'Non-Color')
print('CASTINGS', float(linear.mean()), float(alpha.mean()), float(normal[:, :, 2].mean()))
