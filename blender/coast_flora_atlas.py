from collections.abc import Callable
from dataclasses import dataclass
import json
from pathlib import Path

import bpy
import numpy as np

from coast_flora_core import Array, Bit, bleed, build_mesh, fresh_scene, glb_images, read_image, resample, shrink, smoothstep, write_image
import coast_flora_leaves as leaves

ATLAS = {
    'size': 4096,
    'gap': 12,
    'margin': 7,
    'sink': 0.12,
    'samples': 28,
    'unit': 0.001,
    'shade': 0.62,
    'photo_gain': {'searsia': (1.58, 1.52, 1.12), 'rooibos': (2.10, 2.22, 1.62)},
    'photo_saturation': {'searsia': 0.94, 'rooibos': 0.80},
    'stations': 9,
    'cut': 0.35,
    'normal_strength': 1.0,
}
WOOD = {
    'size': 2048,
    'pad': 8,
    'columns': {'pine': (0, 512), 'grey': (512, 416), 'shrub': (928, 384), 'post': (1312, 256), 'vine': (1568, 352), 'metal': (1920, 128)},
    'repeats': {'pine': 4, 'grey': 4, 'shrub': 1, 'post': 4, 'vine': 4, 'metal': 1},
    'grade': {'pine': (1.14, 1.10, 1.04), 'grey': (0.96, 0.90, 0.82), 'shrub': (0.92, 0.88, 0.82), 'post': (1.12, 1.02, 0.90),
              'vine': (0.78, 0.66, 0.56), 'metal': (1.0, 1.0, 1.0)},
    'metal_tone': (0.44, 0.43, 0.41),
    'bark_rect': (0.648, 1.0),
    'old_bark': (0.46, 0.92),
}

Maker = Callable[[np.random.Generator], list[Bit]]


@dataclass
class Cell:
    name: str
    width: int
    height: int
    seed: int
    make: Maker
    centred: bool = False
    x: int = 0
    y: int = 0
    ratio: float = 1.0
    root: tuple[float, float] = (0.0, 0.0)


def sprig_cells() -> list[Cell]:
    cells: list[Cell] = []
    for i, kind in enumerate(['mature', 'bright', 'young', 'turning', 'dry']):
        cells.append(Cell(f'vine-leaf-{i}', 448, 544, 11 + i, lambda rng, kind=kind: leaves.vine_leaf(kind, rng)))
    for i in range(3):
        cells.append(Cell(f'bract-{i}', 256, 256, 51 + i, lambda rng: [leaves.place(bit, np.array([0, 0.034, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0])) for bit in leaves.bract_cluster(rng, 0.036)]))
        cells.append(Cell(f'pine-{i}', 576, 576, 71 + i, lambda rng, i=i: leaves.pine_branch(rng, 0.34, 3 + i % 2, 210, 0.135)))
        cells.append(Cell(f'cypress-{i}', 352, 640, 81 + i, lambda rng, i=i: leaves.cypress_spray(rng, 0.33, 22 + 2 * i)))
        cells.append(Cell(f'olive-{i}', 448, 736, 91 + i, lambda rng, i=i: leaves.olive_sprig(rng, 0.35, 11 + i, 3 + i)))
    cells.append(Cell('bougain-leaf-0', 384, 512, 68, lambda rng: leaves.bougain_spray(rng, 0.30, 2, 34)))
    for i in range(2):
        cells.append(Cell(f'vine-shoot-{i}', 448, 608, 21 + i, lambda rng: leaves.vine_shoot(rng, 11, 0.32, (0.86, 0.34))))
        cells.append(Cell(f'bougain-{i}', 480, 672, 61 + i, lambda rng, i=i: leaves.bougain_spray(rng, 0.33, 30 + 6 * i, 14 - 3 * i)))
        cells.append(Cell(f'agave-{i}', 256, 1280, 101 + i, lambda rng: leaves.agave_leaf(rng, 0.985, 0.158, False)))
        cells.append(Cell(f'pine-top-{i}', 544, 544, 141 + i, lambda rng, i=i: leaves.pine_top(rng, 5 + i, 210, 0.125, 0.12), True))
        cells.append(Cell(f'bougain-top-{i}', 480, 480, 146 + i, lambda rng, i=i: leaves.bougain_top(rng, 34 - 8 * i, 12 + 8 * i, 0.12), True))
        cells.append(Cell(f'scrub-{i}', 448, 560, 31 + i, lambda rng, i=i: leaves.scrub_sprig(rng, 0.28, 4 + i % 2, 60 + 6 * i)))
        cells.append(Cell(f'heath-{i}', 352, 576, 41 + i, lambda rng, i=i: leaves.heath_sprig(rng, 0.27, 6 + i, 92 + 10 * i)))
        cells.append(Cell(f'pine-mass-{i}', 576, 576, 161 + i, lambda rng, i=i: leaves.clump(rng, lambda one: leaves.pine_branch(one, 0.26, 3, 130, 0.12), 15 + 3 * i, 0.66 - 0.12 * i, 0.44 + 0.10 * i, 0.42), True))
    cells.append(Cell('agave-dry-0', 256, 1024, 104, lambda rng: leaves.agave_leaf(rng, 0.985, 0.150, True)))
    cells.append(Cell('scrub-top-0', 448, 448, 131, lambda rng: leaves.photo_top(rng, 'searsia', [1, 1, 2, 3, 4, 5, 0], 10, 10, 0.085, 1.42, (12, 76)), True))
    cells.append(Cell('heath-top-0', 352, 352, 136, lambda rng: leaves.photo_top(rng, 'rooibos', [0, 1, 2, 3], 13, 10, 0.075, 0.95, (14, 72)), True))
    for i, (green, heads) in enumerate([(0.10, 5), (0.24, 0), (0.14, 9)]):
        cells.append(Cell(f'grass-{i}', 288, 704, 111 + i, lambda rng, green=green, heads=heads: leaves.grass_bunch(rng, 0.50, 0.17, 30, green, heads)))
    cells.append(Cell('grass-mass-0', 512, 512, 118, lambda rng: leaves.grass_bunch(rng, 0.50, 0.44, 150, 0.14, 26)))
    cells.append(Cell('cypress-mass-0', 352, 640, 164, lambda rng: leaves.clump(rng, lambda one: leaves.cypress_spray(one, 0.33, 16), 24, 0.34, 0.92, 0.86), True))
    cells.append(Cell('olive-mass-0', 544, 544, 165, lambda rng: leaves.clump(rng, lambda one: leaves.olive_sprig(one, 0.30, 10, 3), 24, 0.55, 0.52, 0.30), True))
    cells.append(Cell('bougain-mass-0', 512, 512, 166, lambda rng: leaves.clump(rng, lambda one: leaves.bougain_spray(one, 0.26, 20, 12), 17, 0.50, 0.46, 0.25), True))
    cells.append(Cell('vine-mass-0', 512, 512, 167, lambda rng: leaves.clump(rng, lambda one: leaves.vine_shoot(one, 7, 0.22, (1.15, 0.80)), 8, 0.32, 0.36, 0.20), True))
    cells.append(Cell('scrub-mass-0', 512, 512, 168, lambda rng: leaves.clump(rng, lambda one: leaves.scrub_sprig(one, 0.22, 4, 44), 17, 0.46, 0.42, 0.35), True))
    cells.append(Cell('heath-mass-0', 480, 480, 169, lambda rng: leaves.clump(rng, lambda one: leaves.heath_sprig(one, 0.24, 6, 80), 20, 0.36, 0.34, 0.45), True))
    return cells


def pack(cells: list[Cell]) -> None:
    size, gap = ATLAS['size'], ATLAS['gap']
    free = [(0, 0, size + gap, size + gap)]
    for cell in sorted(cells, key=lambda item: (-max(item.height, item.width), -item.width * item.height)):
        width, height = cell.width + gap, cell.height + gap
        fits = [(min(w - width, h - height), max(w - width, h - height), x, y, w, h) for x, y, w, h in free if width <= w and height <= h]
        if not fits:
            raise ValueError(f'{cell.name} does not fit')
        cell.x, cell.y = min(fits)[2:4]
        a, b, c, d = cell.x, cell.y, cell.x + width, cell.y + height
        split: list[tuple[int, int, int, int]] = []
        for x, y, w, h in free:
            if a >= x + w or c <= x or b >= y + h or d <= y:
                split.append((x, y, w, h))
                continue
            split += [part for part in ((x, y, a - x, h), (c, y, x + w - c, h), (x, y, w, b - y), (x, d, w, y + h - d)) if part[2] > 0 and part[3] > 0]
        free = [one for i, one in enumerate(split) if not any(i != k and other[0] <= one[0] and other[1] <= one[1] and other[0] + other[2] >= one[0] + one[2] and other[1] + other[3] >= one[1] + one[3] and (other != one or k < i) for k, other in enumerate(split))]
    print('atlas filled', round(sum(cell.width * cell.height for cell in cells) / size ** 2, 3))


def lay_out(cells: list[Cell]) -> dict[str, list[Bit]]:
    unit = ATLAS['unit']
    kinds: dict[str, list[Bit]] = {'paint': [], 'searsia': [], 'rooibos': []}
    for cell in cells:
        bits = cell.make(np.random.default_rng(cell.seed))
        spread = np.concatenate([bit.points for bit in bits])
        low, high = spread.min(0), spread.max(0)
        if cell.centred:
            high[:2] = np.abs(spread[:, :2]).max(0)
            low[:2] = -high[:2]
        low[1] = max(low[1], -ATLAS['sink'] * high[1]) if not cell.centred else low[1]
        inner = np.array([cell.width, cell.height]) - 2 * ATLAS['margin']
        scale = float((inner / (high - low)[:2]).min())
        cell.ratio = 1 / scale
        cell.root = (cell.width / 2 - (low[0] + high[0]) / 2 * scale, ATLAS['margin'] - low[1] * scale)
        print(f'cell {cell.name} {scale:.0f} px per metre, fills {((high - low)[:2] * scale / inner).round(2).tolist()}')
        ratio = scale * unit
        origin = np.array([(cell.x + cell.root[0]) * unit, -(cell.y + cell.height - cell.root[1]) * unit, 0.0])
        for bit in bits:
            kinds[bit.kind].append(Bit(bit.points * ratio + origin, bit.faces, bit.colour, bit.kind, bit.uvs))
    return kinds


def merge_bits(name: str, bits: list[Bit]) -> bpy.types.Object:
    offsets = np.cumsum([0] + [len(bit.points) for bit in bits[:-1]])
    points = np.concatenate([bit.points for bit in bits])
    faces = np.concatenate([bit.faces + offset for bit, offset in zip(bits, offsets)])
    colour = np.concatenate([bit.colour for bit in bits])
    uvs = np.concatenate([bit.uvs for bit in bits]) if len(bits[0].uvs) else None
    return build_mesh(name, points, faces, uvs, colour)


def bake_material(name: str, colour_image: Path | None, normal_image: Path | None, normal: bool) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    alpha = None
    if colour_image is not None:
        texture = nodes.new('ShaderNodeTexImage')
        texture.image = bpy.data.images.load(str(colour_image), check_existing=True)
        texture.image.alpha_mode = 'CHANNEL_PACKED'
        scale = nodes.new('ShaderNodeVectorMath')
        scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = ATLAS['photo_gain'][name]
        fade = nodes.new('ShaderNodeHueSaturation')
        fade.inputs['Saturation'].default_value = ATLAS['photo_saturation'][name]
        links.new(texture.outputs['Color'], fade.inputs['Color'])
        links.new(fade.outputs[0], scale.inputs[0])
        tint, vary = nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeVectorMath')
        tint.layer_name = 'Col'
        vary.operation = 'MULTIPLY'
        links.new(scale.outputs[0], vary.inputs[0])
        links.new(tint.outputs['Color'], vary.inputs[1])
        colour, alpha = vary.outputs[0], texture.outputs['Alpha']
    else:
        attribute = nodes.new('ShaderNodeVertexColor')
        attribute.layer_name = 'Col'
        colour = attribute.outputs['Color']
    if normal:
        geometry = nodes.new('ShaderNodeNewGeometry')
        source = geometry.outputs['Normal']
        if normal_image is not None:
            bump = nodes.new('ShaderNodeNormalMap')
            bump.inputs['Strength'].default_value = ATLAS['normal_strength']
            image = nodes.new('ShaderNodeTexImage')
            image.image = bpy.data.images.load(str(normal_image), check_existing=True)
            image.image.colorspace_settings.name = 'Non-Color'
            links.new(image.outputs['Color'], bump.inputs['Color'])
            source = bump.outputs['Normal']
        encode = nodes.new('ShaderNodeVectorMath')
        encode.operation = 'MULTIPLY_ADD'
        encode.inputs[1].default_value = encode.inputs[2].default_value = (0.5, 0.5, 0.5)
        links.new(source, encode.inputs[0])
        surface = nodes.new('ShaderNodeEmission')
        links.new(encode.outputs[0], surface.inputs['Color'])
        result = surface.outputs[0]
    else:
        flat, lit, mix = nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeBsdfDiffuse'), nodes.new('ShaderNodeMixShader')
        mix.inputs[0].default_value = ATLAS['shade']
        links.new(colour, flat.inputs['Color'])
        links.new(colour, lit.inputs['Color'])
        links.new(flat.outputs[0], mix.inputs[1])
        links.new(lit.outputs[0], mix.inputs[2])
        result = mix.outputs[0]
    if alpha is not None:
        clear, cut = nodes.new('ShaderNodeBsdfTransparent'), nodes.new('ShaderNodeMixShader')
        links.new(alpha, cut.inputs[0])
        links.new(clear.outputs[0], cut.inputs[1])
        links.new(result, cut.inputs[2])
        result = cut.outputs[0]
    links.new(result, output.inputs['Surface'])
    return material


def render_sheet(kinds: dict[str, list[Bit]], sources: dict[str, tuple[Path, Path]], target: Path, normal: bool) -> Array:
    scene = fresh_scene(ATLAS['samples'] if not normal else ATLAS['samples'] // 2)
    scene.render.film_transparent = True
    scene.cycles.diffuse_bounces = 1
    scene.cycles.filter_width = 1.1
    scene.view_settings.view_transform = 'Raw' if normal else 'Standard'
    for kind, bits in kinds.items():
        if not bits:
            continue
        obj = merge_bits(kind, bits)
        colour, bump = sources[kind] if kind in sources else (None, None)
        obj.data.materials.append(bake_material(kind, colour, bump, normal))
    span = ATLAS['size'] * ATLAS['unit']
    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = span
    camera.location = (span / 2, -span / 2, 5)
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.resolution_x = scene.render.resolution_y = ATLAS['size']
    scene.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)
    return read_image(target)


def outline(alpha: Array) -> list[list[float]]:
    height, width = alpha.shape
    stations = ATLAS['stations']
    solid = alpha > ATLAS['cut']
    rows: list[list[float]] = []
    band = height / (stations - 1)
    for i in range(stations):
        low = int(np.clip(height - (i + 0.5) * band, 0, height - 1))
        high = int(np.clip(height - (i - 0.5) * band, low + 1, height))
        hit = np.nonzero(solid[low:high].any(0))[0]
        rows.append([float(hit[0]) / width, float(hit[-1] + 1) / width] if len(hit) else [0.5, 0.5])
    return rows


def bake_leaf_atlas(root: Path, work: Path) -> None:
    scenery = root / 'public/models/scenery'
    scrub = glb_images(scenery / 'scrub-a.glb', work)
    bush = glb_images(scenery / 'bush-a.glb', work)
    sources = {'searsia': (scrub[1], scrub[0]), 'rooibos': (bush[1], bush[0])}
    cells = sprig_cells()
    pack(cells)
    kinds = lay_out(cells)
    colour = render_sheet(kinds, sources, work / 'sheet-colour.png', False)
    normal = render_sheet(kinds, sources, work / 'sheet-normal.png', True)
    alpha = np.clip((colour[..., 3] - 0.06) / 0.80, 0, 1)
    size = ATLAS['size']
    rgb, bump = np.zeros((size, size, 3), np.float32), np.zeros((size, size, 3), np.float32)
    rgb[:], bump[:] = colour[..., :3][alpha > 0.9].mean(0), (0.5, 0.5, 1.0)
    book: dict[str, dict[str, object]] = {}
    for cell in cells:
        area = (slice(cell.y, cell.y + cell.height), slice(cell.x, cell.x + cell.width))
        rgb[area] = bleed(colour[area][..., :3], alpha[area])
        bump[area] = bleed(normal[area][..., :3], alpha[area])
        family = cell.name.rsplit('-', 1)[0]
        book[cell.name] = {'family': family, 'x': cell.x, 'y': cell.y, 'w': cell.width, 'h': cell.height, 'ratio': cell.ratio,
                           'root': cell.root,
                           'outline': outline(alpha[area])}
    vectors = bump * 2 - 1
    vectors[..., 2] = np.maximum(vectors[..., 2], 0.05)
    half = shrink(vectors, 2)
    half = half / np.linalg.norm(half, axis=-1, keepdims=True)
    write_image(work / 'leaf-colour.png', np.dstack([rgb, alpha]).astype(np.float32))
    write_image(work / 'leaf-normal.png', (half * 0.5 + 0.5).astype(np.float32))
    (work / 'cells.json').write_text(json.dumps(book, indent=1))


def tiled(pixels: Array, blend_share: float = 0.22) -> Array:
    height = len(pixels)
    level = pixels.mean((1, 2), keepdims=True)
    kernel = np.ones(121) / 121
    level[:, 0, 0] = np.convolve(np.pad(level[:, 0, 0], 60, mode='edge'), kernel, 'valid')
    pixels = pixels * level.mean() / level
    seam = int(height * blend_share)
    share = smoothstep(0, 1, np.arange(seam) / seam)[:, None, None]
    body = pixels[:height - seam].copy()
    body[:seam] = body[:seam] * share + pixels[height - seam:] * (1 - share)
    return body


def bake_wood_atlas(root: Path, work: Path) -> None:
    textures = root / 'public/textures'
    scan = glb_images(root / 'public/models/scenery/scrub-a.glb', work)
    maps = [(textures / 'bark_diff.jpg', textures / 'fence_post_diff.jpg', scan[2]), (textures / 'bark_nor_gl.jpg', textures / 'fence_post_nor_gl.jpg', scan[0])]
    size, pad = WOOD['size'], WOOD['pad']
    for index, (pine, post, shrub) in enumerate(maps):
        sheet = np.zeros((size, size, 3), np.float32)
        bark = read_image(shrub)[..., :3]
        side = [int(edge * bark.shape[1]) for edge in WOOD['bark_rect']]
        bark = bark[:, side[0] + 2:side[1]]
        old = tiled(bark[int(WOOD['old_bark'][0] * len(bark)):int(WOOD['old_bark'][1] * len(bark))])
        wood = read_image(post)[..., :3]
        metal = np.full((64, 64, 3), 0.5, np.float32) * (np.array([1, 1, 2]) if index else np.array(WOOD['metal_tone']) * 2)
        tiles = {'pine': read_image(pine)[..., :3], 'grey': old, 'shrub': bark, 'post': wood, 'vine': old, 'metal': metal}
        for name, (start, width) in WOOD['columns'].items():
            repeats, inner = WOOD['repeats'][name], width - 2 * pad
            tile = resample(tiles[name], inner, size // repeats)
            if index == 0:
                gray = tile.mean(-1, keepdims=True)
                keep = {'grey': 0.55, 'vine': 0.8, 'pine': 0.72}.get(name, 1.0)
                tile = np.clip((gray + (tile - gray) * keep) * np.array(WOOD['grade'][name]), 0, 1)
            column = np.tile(tile, (repeats, 1, 1))
            sheet[:, start:start + width] = np.concatenate([column[:, -pad:], column, column[:, :pad]], 1)
        name = 'wood-normal' if index else 'wood-colour'
        write_image(work / f'{name}.png', sheet)
