from dataclasses import dataclass, field
import json
from pathlib import Path
import shutil
import struct
import subprocess

import bpy
import numpy as np

Array = np.ndarray

CORE = {
    'epsilon': 1e-9,
    'noise_octaves': 4,
    'noise_gain': 0.55,
    'webp_colour_quality': 88,
    'webp_normal_quality': 86,
    'fill_floor': 1e-4,
    'fill_alpha_power': 3.0,
    'fill_solid': 0.92,
}

SPECIES: dict[str, int] = {'umbrella': 2, 'cypress': 2, 'vine': 2, 'bougain': 2, 'agave': 2, 'olive': 2, 'grass': 3, 'scrub': 2}
LEVELS = ('near', 'mid', 'far', 'speck')


def plant_names() -> list[str]:
    return [f'{species}-{"abcdefgh"[index]}' for species, count in SPECIES.items() for index in range(count)]


@dataclass
class Part:
    points: Array
    normals: Array
    uvs: Array
    tris: Array
    sway: Array
    shade: Array

    @property
    def count(self) -> int:
        return len(self.tris)


@dataclass
class Level:
    leaf: Part
    wood: Part

    @property
    def count(self) -> int:
        return self.leaf.count + self.wood.count


@dataclass
class Bit:
    points: Array
    faces: Array
    colour: Array
    kind: str = 'paint'
    uvs: Array = field(default_factory=lambda: np.zeros((0, 2)))


def empty_part() -> Part:
    return Part(np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 2)), np.zeros((0, 3), np.int64), np.zeros(0), np.ones(0))


def join(parts: list[Part]) -> Part:
    kept = [part for part in parts if len(part.points)]
    if not kept:
        return empty_part()
    offsets = np.cumsum([0] + [len(part.points) for part in kept[:-1]])
    return Part(np.concatenate([part.points for part in kept]), np.concatenate([part.normals for part in kept]),
                np.concatenate([part.uvs for part in kept]),
                np.concatenate([part.tris + offset for part, offset in zip(kept, offsets)]),
                np.concatenate([part.sway for part in kept]), np.concatenate([part.shade for part in kept]))


def unit(vectors: Array) -> Array:
    return vectors / np.maximum(np.linalg.norm(vectors, axis=-1, keepdims=True), CORE['epsilon'])


def frame(direction: Array, facing: Array) -> tuple[Array, Array, Array]:
    along = unit(direction)
    spare = np.where(np.abs(along[..., 2:3]) > 0.9, np.array([1.0, 0.0, 0.0]), np.array([0.0, 0.0, 1.0]))
    lifted = facing - (facing * along).sum(-1, keepdims=True) * along
    weak = np.linalg.norm(lifted, axis=-1, keepdims=True) < 1e-3
    fallback = spare - (spare * along).sum(-1, keepdims=True) * along
    toward = unit(np.where(weak, fallback, lifted))
    return np.cross(along, toward), along, toward


def smoothstep(low: float, high: float, value: Array) -> Array:
    t = np.clip((value - low) / (high - low), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def to_linear(srgb: Array | list[float] | tuple[float, ...]) -> Array:
    value = np.asarray(srgb, np.float64) / 255.0
    return np.where(value <= 0.04045, value / 12.92, ((value + 0.055) / 1.055) ** 2.4)


def value_noise(points: Array, scale: float, seed: int) -> Array:
    total, weight, amplitude = np.zeros(len(points)), 0.0, 1.0
    padded = np.zeros((len(points), 3))
    padded[:, :points.shape[1]] = points
    for octave in range(CORE['noise_octaves']):
        cell = padded * scale * 2 ** octave + seed * 17.13 + octave * 5.7
        base = np.floor(cell).astype(np.int64)
        t = cell - base
        t = t * t * (3 - 2 * t)
        value = np.zeros(len(points))
        for corner in range(8):
            offset = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
            key = base + offset
            hashed = (key[:, 0] * 73856093 ^ key[:, 1] * 19349663 ^ key[:, 2] * 83492791) + seed * 2654435
            hashed = (hashed ^ (hashed >> 13)) * 1274126177 & 0x7fffffff
            share = np.prod(np.where(offset, t, 1 - t), axis=1)
            value += share * (hashed % 65536) / 65535.0
        total += value * amplitude
        weight += amplitude
        amplitude *= CORE['noise_gain']
    return total / weight * 2.0 - 1.0


def grid_faces(rows: int, columns: int, offset: int = 0) -> Array:
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns - 1), indexing='ij')
    a = (r * columns + c).ravel()
    return np.stack([a, a + 1, a + columns + 1, a + columns], 1) + offset


def split_quads(quads: Array) -> Array:
    return np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]])


def surface_normals(points: Array, tris: Array) -> Array:
    a, b, c = (points[tris[:, i]] for i in range(3))
    face = np.cross(b - a, c - a)
    normals = np.zeros_like(points)
    for i in range(3):
        np.add.at(normals, tris[:, i], face)
    return unit(normals)


def build_mesh(name: str, points: Array, faces: Array, uvs: Array | None = None, colours: Array | None = None,
               normals: Array | None = None, slots: Array | None = None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    size, sides = faces.shape
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.astype(np.float32).ravel())
    mesh.loops.add(size * sides)
    mesh.attributes['.corner_vert'].data.foreach_set('value', faces.astype(np.int32).ravel())
    mesh.polygons.add(size)
    mesh.polygons.foreach_set('loop_start', np.arange(0, size * sides, sides, dtype=np.int32))
    mesh.polygons.foreach_set('use_smooth', np.ones(size, bool))
    if slots is not None:
        mesh.polygons.foreach_set('material_index', slots.astype(np.int32))
    mesh.update(calc_edges=True)
    if uvs is not None:
        layer = mesh.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', uvs[faces.ravel()].astype(np.float32).ravel())
    if colours is not None:
        attribute = mesh.color_attributes.new(name='Col', type='FLOAT_COLOR', domain='POINT')
        rgba = np.ones((len(points), 4), np.float32)
        rgba[:, :colours.shape[1]] = colours
        attribute.data.foreach_set('color', rgba.ravel())
        mesh.color_attributes.active_color = attribute
    if normals is not None:
        mesh.normals_split_custom_set_from_vertices(normals.astype(np.float32).tolist())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def level_object(name: str, level: Level, outward: bool = True) -> bpy.types.Object:
    both = join([level.leaf, level.wood])
    slots = np.concatenate([np.zeros(level.leaf.count, int), np.ones(level.wood.count, int)])
    glow = np.concatenate([np.ones(len(level.leaf.points)), np.zeros(len(level.wood.points))])
    return build_mesh(name, both.points, both.tris, both.uvs, np.stack([both.shade, both.sway, glow], 1), both.normals if outward else None, slots)


def fresh_scene(samples: int) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    preferences = bpy.context.preferences.addons['cycles'].preferences
    preferences.compute_device_type = 'METAL'
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type == 'METAL'
    scene.cycles.device = 'GPU'
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    scene.cycles.transparent_max_bounces = 48
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('Sky')
    world.use_nodes = True
    scene.world = world
    background = next(node for node in world.node_tree.nodes if node.type == 'BACKGROUND')
    background.inputs['Color'].default_value = (1, 1, 1, 1)
    background.inputs['Strength'].default_value = 1.0
    return scene


def read_image(path: Path, data: bool = True) -> Array:
    image = bpy.data.images.load(str(path), check_existing=False)
    if data:
        image.colorspace_settings.name = 'Non-Color'
    width, height = image.size
    pixels = np.empty(width * height * 4, np.float32)
    image.pixels.foreach_get(pixels)
    bpy.data.images.remove(image)
    return pixels.reshape(height, width, 4)[::-1]


def write_image(path: Path, pixels: Array) -> None:
    height, width, channels = pixels.shape
    rgba = np.ones((height, width, 4), np.float32)
    rgba[..., :channels] = pixels
    image = bpy.data.images.new(path.stem, width, height, alpha=channels == 4)
    image.colorspace_settings.name = 'Non-Color'
    image.alpha_mode = 'CHANNEL_PACKED'
    image.pixels.foreach_set(rgba[::-1].ravel())
    image.filepath_raw = str(path)
    image.file_format = 'PNG'
    image.save()
    bpy.data.images.remove(image)


def write_webp(source: Path, target: Path, quality: int) -> None:
    binary = shutil.which('cwebp')
    if binary is None:
        raise SystemExit('cwebp is missing: install the WebP tools and put cwebp on the PATH')
    subprocess.run([binary, '-quiet', '-exact', '-q', str(quality), '-alpha_q', '100', '-mt', '-m', '4', '-sharp_yuv',
                    str(source), '-o', str(target)], check=True)


def shrink(pixels: Array, factor: int) -> Array:
    height, width, channels = pixels.shape
    return pixels.reshape(height // factor, factor, width // factor, factor, channels).mean((1, 3))


def resample(pixels: Array, width: int, height: int) -> Array:
    source_height, source_width = pixels.shape[:2]
    blocks_y, blocks_x = max(source_height // height, 1), max(source_width // width, 1)
    trimmed = pixels[:source_height // blocks_y * blocks_y, :source_width // blocks_x * blocks_x]
    small = trimmed.reshape(trimmed.shape[0] // blocks_y, blocks_y, trimmed.shape[1] // blocks_x, blocks_x, -1).mean((1, 3))
    y = (np.arange(height) + 0.5) / height * small.shape[0] - 0.5
    x = (np.arange(width) + 0.5) / width * small.shape[1] - 0.5
    y0, x0 = np.clip(np.floor(y).astype(int), 0, None), np.clip(np.floor(x).astype(int), 0, None)
    y1, x1 = np.minimum(y0 + 1, small.shape[0] - 1), np.minimum(x0 + 1, small.shape[1] - 1)
    fy, fx = np.clip(y - y0, 0, 1)[:, None, None], np.clip(x - x0, 0, 1)[None, :, None]
    top = small[y0][:, x0] * (1 - fx) + small[y0][:, x1] * fx
    low = small[y1][:, x0] * (1 - fx) + small[y1][:, x1] * fx
    return top * (1 - fy) + low * fy


def bleed(colour: Array, alpha: Array) -> Array:
    weight = alpha[..., None] ** CORE['fill_alpha_power']
    levels = [(colour * weight, weight)]
    while min(levels[-1][0].shape[:2]) > 1:
        value, share = levels[-1]
        height, width = value.shape[:2]
        pad = ((0, height % 2), (0, width % 2), (0, 0))
        value, share = np.pad(value, pad), np.pad(share, pad)
        levels.append((shrink(value, 2), shrink(share, 2)))
    value, share = levels[-1]
    filled = value / np.maximum(share, CORE['fill_floor'])
    for value, share in reversed(levels[:-1]):
        height, width = value.shape[:2]
        up = filled.repeat(2, 0).repeat(2, 1)[:height, :width]
        soft = (np.roll(up, 1, 0) + np.roll(up, -1, 0) + np.roll(up, 1, 1) + np.roll(up, -1, 1) + 2 * up) / 6
        ratio = np.clip(share / 0.05, 0, 1)
        filled = ratio * value / np.maximum(share, CORE['fill_floor']) + (1 - ratio) * soft
    solid = smoothstep(0.35, CORE['fill_solid'], alpha)[..., None]
    return colour * solid + filled * (1 - solid)


def glb_images(path: Path, folder: Path) -> list[Path]:
    blob = path.read_bytes()
    length = struct.unpack('<I', blob[12:16])[0]
    document = json.loads(blob[20:20 + length])
    binary = blob[28 + length:]
    written: list[Path] = []
    for index, image in enumerate(document['images']):
        view = document['bufferViews'][image['bufferView']]
        start = view.get('byteOffset', 0)
        target = folder / f'{path.stem}-{index}.{image["mimeType"].split("/")[1]}'
        target.write_bytes(binary[start:start + view['byteLength']])
        written.append(target)
    return written


def save_level(path: Path, level: Level) -> None:
    arrays: dict[str, Array] = {}
    for slot, part in (('leaf', level.leaf), ('wood', level.wood)):
        for key in ('points', 'normals', 'uvs', 'tris', 'sway', 'shade'):
            arrays[f'{slot}_{key}'] = getattr(part, key)
    np.savez(path, **arrays)


def load_level(path: Path) -> Level:
    data = np.load(path)
    parts = [Part(*(data[f'{slot}_{key}'] for key in ('points', 'normals', 'uvs', 'tris', 'sway', 'shade'))) for slot in ('leaf', 'wood')]
    return Level(parts[0], parts[1])
