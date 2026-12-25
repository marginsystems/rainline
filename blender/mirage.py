from math import pi
from pathlib import Path
import json
import sys
import bpy
import numpy as np
from mathutils import Vector

work, photo_file, out = Path(sys.argv[-3]), Path(sys.argv[-2]), Path(sys.argv[-1])
plan = json.loads((work / 'plan.json').read_text())
RANGE = {'day': 1.6, 'night': 2.4}
SAMPLES = {'sky': 64, 'sun': 32, 'shade': 8, 'lamps': 160}
SIZE = 0.012
BATCH = 240000
DARK = 1e-5

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cards = bpy.context.preferences.addons['cycles'].preferences
try:
    cards.compute_device_type = 'METAL'
    cards.get_devices()
    for card in cards.devices:
        card.use = card.type == 'METAL'
    scene.cycles.device = 'GPU'
except TypeError:
    scene.cycles.device = 'CPU'
scene.cycles.max_bounces = 4
scene.cycles.diffuse_bounces = 3
scene.cycles.use_denoising = False
scene.cycles.use_light_tree = True
scene.cycles.use_auto_tile = False
scene.world = bpy.data.worlds.new('Sky')
scene.world.use_nodes = True


def load(name: str, kind: str, width: int) -> np.ndarray:
    return np.fromfile(work / name, dtype=kind).reshape(-1, width)


def surface(name: str, painted: bool, shines: bool) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    end, diffuse = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeBsdfDiffuse')
    diffuse.inputs[0].default_value = (1, 1, 1, 1)
    if painted:
        paint = nodes.new('ShaderNodeAttribute')
        paint.attribute_name = 'Paint'
        links.new(paint.outputs[0], diffuse.inputs[0])
    if not shines:
        links.new(diffuse.outputs[0], end.inputs[0])
        return material
    glow, shine, both = nodes.new('ShaderNodeAttribute'), nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeAddShader')
    glow.attribute_name = 'Glow'
    links.new(glow.outputs[0], shine.inputs[0])
    links.new(diffuse.outputs[0], both.inputs[0])
    links.new(shine.outputs[0], both.inputs[1])
    links.new(both.outputs[0], end.inputs[0])
    return material


def soup(name: str, corners: np.ndarray) -> bpy.types.Object:
    count = len(corners)
    data = bpy.data.meshes.new(name)
    data.vertices.add(count)
    data.vertices.foreach_set('co', corners.astype(np.float32).ravel())
    data.loops.add(count)
    data.loops.foreach_set('vertex_index', np.arange(count, dtype=np.int32))
    data.polygons.add(count // 3)
    data.polygons.foreach_set('loop_start', np.arange(0, count, 3, dtype=np.int32))
    data.update(calc_edges=True)
    thing = bpy.data.objects.new(name, data)
    scene.collection.objects.link(thing)
    return thing


def world(name: str) -> list[bpy.types.Object]:
    corners, paint, glow = load(f'{name}-corners.f32', '<f4', 9), load(f'{name}-paint.f32', '<f4', 3), load(f'{name}-glow.f32', '<f4', 3)
    lit, things = glow.max(axis=1) > DARK, []
    for chosen, shines in [(~lit, False), (lit, True)]:
        if not chosen.any():
            continue
        thing = soup(name, corners[chosen].reshape(-1, 3))
        for label, colour in [('Paint', paint[chosen]), ('Glow', glow[chosen])]:
            layer = thing.data.color_attributes.new(name=label, type='FLOAT_COLOR', domain='CORNER')
            layer.data.foreach_set('color', np.repeat(np.c_[colour, np.ones(len(colour))], 3, axis=0).astype(np.float32).ravel())
        thing.data.materials.append(surface(name, True, shines))
        things.append(thing)
        print('WORLD', name, 'shines' if shines else 'plain', int(chosen.sum()), flush=True)
    return things


def sky(stops: list, strength: float) -> None:
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    nodes.clear()
    end, back, ramp, split, place = nodes.new('ShaderNodeOutputWorld'), nodes.new('ShaderNodeBackground'), nodes.new('ShaderNodeValToRGB'), nodes.new('ShaderNodeSeparateXYZ'), nodes.new('ShaderNodeTexCoord')
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0, (*stops[0][1], 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 1, (*stops[-1][1], 1)
    for height, colour in stops[1:-1]:
        ramp.color_ramp.elements.new(height).color = (*colour, 1)
    links.new(place.outputs['Generated'], split.inputs[0])
    links.new(split.outputs[1], ramp.inputs[0])
    links.new(ramp.outputs[0], back.inputs[0])
    links.new(back.outputs[0], end.inputs[0])
    back.inputs[1].default_value = strength


def mix(a: list, b: list, share: float) -> tuple:
    return tuple(x + (y - x) * share for x, y in zip(a, b))


def night_sky(height: float) -> tuple:
    low = (1 - height) ** 4
    return tuple(a + b * low ** 3 for a, b in zip(mix([.0055, .0125, .031], [.016, .031, .06], low), [.05, .036, .022]))


def look_up(photo: np.ndarray, u: np.ndarray, v: np.ndarray) -> np.ndarray:
    tall, wide = photo.shape[:2]
    return photo[np.clip((v * tall).astype(int), 0, tall - 1), (np.mod(u, 1) * wide).astype(int)]


def photo_sky(shot: dict, strength: float) -> None:
    source = bpy.data.images.load(str(photo_file))
    wide, tall = source.size
    pixels = np.empty(wide * tall * 4, dtype=np.float32)
    source.pixels.foreach_get(pixels)
    step = 8
    photo = pixels.reshape(tall, wide, 4)[:, :, :3]
    photo = np.minimum(photo, 40).reshape(tall // step, step, wide // step, step, 3).mean(axis=(1, 3))
    size = (256, 512)
    v, u = np.meshgrid((np.arange(size[0]) + .5) / size[0], (np.arange(size[1]) + .5) / size[1], indexing='ij')
    round_way, tilt = -(u - .5) * 2 * pi, pi * (1 - v)
    x, y, z = np.sin(tilt) * np.cos(round_way), np.sin(tilt) * np.sin(round_way), np.cos(tilt)
    seen = look_up(photo, np.arctan2(z, x) / (2 * pi) + .5 + shot['turn'], np.arcsin(np.clip(y, -1, 1)) / pi + .5) * np.array(shot['tint']) * shot['gain']
    weights = np.array([.2126, .7152, .0722])
    bright, shoulder = seen @ weights, shot['shoulder']
    held = np.where(bright > shoulder['from'], shoulder['from'] + shoulder['reach'] * (1 - np.exp(-(bright - shoulder['from']) / shoulder['soft'])), bright)
    seen *= (held / np.maximum(bright, 1e-4))[..., None]
    sun = np.array(plan['day']['sun'])
    flat = np.hypot(x, z) + 1e-6
    toward = np.maximum((x * sun[0] + z * sun[2]) / flat / np.hypot(sun[0], sun[2]), 0) ** 3
    haze = np.array(shot['haze']['far']) + (np.array(shot['haze']['near']) - np.array(shot['haze']['far'])) * toward[..., None]
    share = (np.exp(-np.maximum(y, 0) * shot['haze']['fall']) * shot['haze']['share'])[..., None]
    seen = seen + (haze - seen) * share
    image = bpy.data.images.new('Seen', size[1], size[0], alpha=False, float_buffer=True, is_data=True)
    image.pixels.foreach_set(np.concatenate([seen, np.ones(seen.shape[:2] + (1,))], axis=2).astype(np.float32).ravel())
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    nodes.clear()
    end, back, shown = nodes.new('ShaderNodeOutputWorld'), nodes.new('ShaderNodeBackground'), nodes.new('ShaderNodeTexEnvironment')
    shown.image = image
    links.new(shown.outputs[0], back.inputs[0])
    links.new(back.outputs[0], end.inputs[0])
    back.inputs[1].default_value = strength


HEIGHTS = [0, .05, .1, .2, .35, .6, 1]
BLACK = [(0, (0, 0, 0)), (1, (0, 0, 0))]


def sun_light(name: str, look: dict, strength: float) -> bpy.types.Object:
    data = bpy.data.lights.new(name, 'SUN')
    data.energy, data.color, data.angle = strength, look['colour'], .02
    lamp = bpy.data.objects.new(name, data)
    lamp.rotation_euler = Vector(look['sun']).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lamp)
    return lamp


spots = load('spots.f32', '<f4', 6).astype(np.float64)
lengths = np.linalg.norm(spots[:, 3:], axis=1)
spots[:, 3:] = np.where((lengths > .5)[:, None], spots[:, 3:] / np.maximum(lengths, 1e-9)[:, None], [0., 1., 0.])
white = surface('Receiver', False, False)


def bake(normals: np.ndarray, passes: set, samples: int) -> np.ndarray:
    rgb = np.concatenate([bake_batch(spots[at:at + BATCH, :3], normals[at:at + BATCH], passes, samples) for at in range(0, len(spots), BATCH)])
    print('BAKED', sorted(passes), samples, np.percentile(rgb, [5, 25, 50, 75, 95, 99.9]).round(4), flush=True)
    return rgb


def bake_batch(places: np.ndarray, normals: np.ndarray, passes: set, samples: int) -> np.ndarray:
    axis = np.where(np.abs(normals[:, 1:2]) < .9, [[0., 1., 0.]], [[1., 0., 0.]])
    a = np.cross(axis, normals)
    a /= np.linalg.norm(a, axis=1)[:, None]
    b = np.cross(normals, a)
    corners = places[:, None] + np.stack([-a - b, a - b, 2 * b], axis=1) * SIZE
    thing = soup('Samples', corners.reshape(-1, 3))
    thing.data.uv_layers.new()
    thing.visible_shadow = thing.visible_diffuse = thing.visible_glossy = False
    thing.data.materials.append(white)
    layer = thing.data.color_attributes.new(name='Bake', type='FLOAT_COLOR', domain='POINT')
    thing.data.color_attributes.active_color = layer
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    scene.cycles.samples = samples
    scene.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, target='VERTEX_COLORS', use_clear=True)
    values = np.zeros(len(corners) * 12, dtype=np.float32)
    layer.data.foreach_get('color', values)
    rgb = values.reshape(-1, 3, 4)[:, :, :3].mean(axis=1)
    mesh = thing.data
    bpy.data.objects.remove(thing, do_unlink=True)
    bpy.data.meshes.remove(mesh)
    assert np.isfinite(rgb).all()
    return rgb


def shade(look: dict) -> np.ndarray:
    sky(BLACK, 0)
    lamp = sun_light('Shade', look, pi)
    lamp.data.color = (1, 1, 1)
    way = np.array(look['sun']) / np.linalg.norm(look['sun'])
    seen = bake(np.broadcast_to(way, (len(spots), 3)), {'DIRECT'}, SAMPLES['shade'])
    bpy.data.objects.remove(lamp, do_unlink=True)
    return np.clip(seen.mean(axis=1), 0, 1)


places = world('day')
photo_sky(plan['photo'], plan['day']['environment'])
day = bake(spots[:, 3:], {'DIRECT', 'INDIRECT'}, SAMPLES['sky'])
sky(BLACK, 0)
lamp = sun_light('Sun', plan['day'], plan['day']['strength'])
day += bake(spots[:, 3:], {'INDIRECT'}, SAMPLES['sun'])
bpy.data.objects.remove(lamp, do_unlink=True)
day_shade, dusk_shade = shade(plan['day']), shade(plan['dusk'])
for place in places:
    bpy.data.objects.remove(place, do_unlink=True)


def patch_holes(values: np.ndarray, good: np.ndarray) -> np.ndarray:
    for _ in range(40):
        if good.all():
            break
        total, count = np.zeros_like(values), np.zeros(good.shape)
        for across, down in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
            count += np.roll(good, (across, down), (0, 1))
            total += np.roll(values * good[..., None], (across, down), (0, 1))
        fill = ~good & (count > 0)
        values[fill] = total[fill] / count[fill][:, None]
        good = good | fill
    return values


def write_probes() -> None:
    shape = plan['probes']
    size, ways, first = shape['size'], shape['ways'], shape['first']
    grid = (ways, size, size)
    glow = day[first:].reshape(*grid, 3)
    suns = np.stack([day_shade[first:].reshape(grid).mean(axis=0), dusk_shade[first:].reshape(grid).mean(axis=0)], axis=-1)
    good = glow[2].sum(axis=-1) > .06
    print('PROBES holes', int((~good).sum()), 'mean', glow.mean(axis=(1, 2)).round(3).tolist(), 'sun', suns.mean(axis=(0, 1)).round(3).tolist(), flush=True)
    suns = patch_holes(suns, good.copy())
    cells = np.full((*grid, 4), 255, dtype=np.uint8)
    for way in range(ways):
        cells[way, ..., :3] = np.round(np.sqrt(np.clip(patch_holes(glow[way], good.copy()) / shape['range'], 0, 1)) * 255)
        if way < 2:
            cells[way, ..., 3] = np.round(np.clip(suns[..., way], 0, 1) * 255)
    (out.parent / 'coast' / 'probes.bin').write_bytes(cells.tobytes())


write_probes()
spots, day, day_shade, dusk_shade = (values[:plan['probes']['first']] for values in (spots, day, day_shade, dusk_shade))

world('night')
sky([(height, night_sky(height)) for height in HEIGHTS], plan['night']['environment'])
for lamp in plan['lamps']:
    data = bpy.data.lights.new('Lamp', 'SPOT' if lamp.get('down') else 'POINT')
    data.energy, data.color, data.shadow_soft_size = lamp['candela'] * 4 * pi, lamp['colour'], .12
    if lamp.get('down'):
        data.spot_size, data.spot_blend = 2.7, .6
    thing = bpy.data.objects.new('Lamp', data)
    x, y, z = lamp['at']
    thing.location = (x, y - .35, z)
    thing.rotation_euler = Vector((0, -1, 0)).to_track_quat('-Z', 'X').to_euler()
    scene.collection.objects.link(thing)
night = bake(spots[:, 3:], {'DIRECT', 'INDIRECT'}, SAMPLES['lamps'])

counts, modes = np.fromfile(work / 'counts.u8', dtype=np.uint8).astype(int), np.fromfile(work / 'modes.u8', dtype=np.uint8)
starts = np.r_[0, np.cumsum(counts)[:-1]]
owner = np.repeat(np.arange(len(counts)), counts)


def gather(values: np.ndarray, bright: np.ndarray) -> np.ndarray:
    values = values.reshape(len(values), -1)
    mean = np.add.reduceat(values, starts, axis=0) / counts[:, None]
    best = starts + np.where((counts == 2) & (bright[np.minimum(starts + 1, len(values) - 1)] > bright[starts]), 1, 0)
    return np.where(modes[:, None] == 1, values[best], mean)


def brightest(values: np.ndarray, top: int) -> np.ndarray:
    values = values.reshape(len(values), -1)
    rank = np.lexsort((-values.sum(axis=1), owner))
    place = np.empty(len(values), dtype=int)
    place[rank] = np.arange(len(values)) - starts[owner[rank]]
    kept = values * (place < top)[:, None]
    return np.add.reduceat(kept, starts, axis=0) / np.minimum(counts, top)[:, None]


links = np.fromfile(work / 'links.u32', dtype='<u4').reshape(-1, 2).astype(int)
links = np.unique(np.sort(links, axis=1), axis=0)
ends, others = np.r_[links[:, 0], links[:, 1]], np.r_[links[:, 1], links[:, 0]]


def around(values: np.ndarray, good: np.ndarray) -> tuple:
    count = np.bincount(ends, good[others].astype(float), minlength=len(values))
    total = np.stack([np.bincount(ends, values[others, k] * good[others], minlength=len(values)) for k in range(values.shape[1])], axis=1)
    return total / np.maximum(count, 1)[:, None], count > 0


def heal(values: np.ndarray, floor: float) -> np.ndarray:
    joined = np.bincount(ends, minlength=len(values)) > 0
    good = ~joined | (values[:, :3].sum(axis=1) > floor)
    for _ in range(24):
        near, found = around(values, good)
        fill = ~good & found
        values[fill] = near[fill]
        good |= fill
    near, found = around(values, good)
    values[found] = values[found] * .55 + near[found] * .45
    return values


def pack(rgb: np.ndarray, alpha: np.ndarray, reach: float) -> np.ndarray:
    bright = rgb.sum(axis=1)
    crowd = (modes == 3)[:, None]
    colour = np.where(crowd, brightest(rgb, 2), gather(rgb, bright))
    share = np.where(crowd, brightest(alpha, 1), gather(alpha, bright))
    healed = heal(np.c_[colour, share], .02 if reach == RANGE['day'] else .001)
    return np.c_[np.sqrt(np.clip(healed[:, :3] / reach, 0, 1)), healed[:, 3:]]


both = np.round(np.stack([pack(day, day_shade, RANGE['day']), pack(night, dusk_shade, RANGE['night'])]) * 255).astype(np.uint8)
points = np.fromfile(work / 'slots.u32', dtype='<u4').astype(int)
parts = [both[which, points[first:first + slots]].tobytes() for _, first, slots in plan['meshes'] for which in (0, 1)]
head = np.array([plan['mark'], len(points)], dtype='>u4').tobytes() + np.array(plan['signature'], dtype='>f8').tobytes()
out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(head + b''.join(parts))
for key, first, slots in plan['meshes']:
    print('LIGHT', key, both[0, points[first:first + slots]].mean(axis=0).round(), both[1, points[first:first + slots]].mean(axis=0).round())
