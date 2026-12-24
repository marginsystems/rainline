from __future__ import annotations

import math
import sys
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.append(str(Path(__file__).resolve().parent))
from landmark_export import UBYTE, Glb  # noqa: E402

Point = tuple[float, float, float]
Table = tuple[tuple[float, float], ...]

ARGS = sys.argv[sys.argv.index('--') + 1:]
ALONG = (-5.4, 5.7)
STOPS = (0.0, 0.07, 0.2, 0.36, 0.52, 0.67, 0.79, 0.88, 0.95, 1.0)
BEAM: Table = ((0.0, 1.3), (0.1, 1.6), (0.28, 1.82), (0.46, 1.86), (0.64, 1.72), (0.78, 1.36), (0.89, 0.84), (0.96, 0.36), (1.0, 0.05))
SHEER: Table = ((0.0, 1.3), (0.2, 1.12), (0.42, 1.06), (0.62, 1.2), (0.8, 1.56), (0.92, 1.9), (1.0, 2.14))
NARROW: Table = ((0.0, 0.8), (0.1, 0.86), (0.45, 0.9), (0.65, 0.78), (0.82, 0.5), (0.93, 0.26), (1.0, 0.3))
STEM = {'from': 0.7, 'rake': 1.2, 'stern': 0.3}
KEEL, WATERLINE, BOOT = -0.6, 0.02, 0.2
RAIL = {'low': 0.42, 'tall': 0.11, 'out': 0.065, 'lip': 0.02}
CAP = 0.15
DECK = {'below': 0.62, 'least': 0.48}
HOUSE = {'from': -3.95, 'to': -1.75, 'half': 0.88, 'top': 2.62, 'lean': 0.16, 'taper': 0.05, 'floor': 0.4}
WINDOWS = {'low': 0.52, 'high': 0.86, 'front': 3, 'side': 2, 'bar': 0.13}
ROOF = {'out': 0.17, 'front': 0.34, 'thick': 0.13, 'camber': 0.07}
MAST = {'at': 1.35, 'top': 5.9, 'radius': (0.095, 0.055), 'tree': (4.9, 0.62), 'boom': ((1.25, 1.35), (-1.55, 4.25)), 'thick': 0.055, 'sides': 6}
AERIAL = {'at': -3.5, 'top': 4.05, 'radius': 0.035, 'bar': (0.92, 0.1, 0.13), 'height': 3.5}
STACK = {'at': (0.55, -4.12), 'top': 2.95, 'radius': 0.1}
WINCH = {'at': 0.15, 'radius': 0.2, 'half': 0.52, 'cheek': (0.08, 0.62, 0.5), 'lift': 0.36, 'sides': 8}
CRATES = ((0.62, 2.55, 0.0, 0.1, 'crate-blue'), (0.6, 2.54, 0.29, -0.05, 'crate-white'), (-0.35, 2.7, 0.0, 0.5, 'crate-orange'), (0.7, -0.75, 0.0, 0.04, 'crate-blue'))
CRATE = (0.78, 0.28, 0.5)
HEAPS = ((-0.1, -4.72, 0.86, 0.46, 0.62, 'net'), (-0.55, 3.35, 0.52, 0.34, 0.5, 'net-orange'))
FENDERS = (-2.6, 0.7)
FENDER = {'radius': 0.13, 'tall': 0.52, 'drop': 0.98, 'out': 0.15, 'sides': 6}
RING = {'at': -2.85, 'up': 1.55, 'radius': 0.27, 'thick': 0.065, 'round': 9, 'sides': 4}
CREASE, ROUND = math.cos(math.radians(38)), math.cos(math.radians(80))
SHADE = {'rays': 128, 'reach': 2.4, 'lift': 0.02, 'inward': 0.16, 'least': 0.26, 'sea': 0.5}
PLAIN, POLE, GLASS, PAINT = 0, 64, 128, 255
LOOKS: dict[str, tuple[Point, int]] = {
    'foul': ((0.15, 0.034, 0.022), PLAIN), 'paint': ((0.94, 0.94, 0.94), PAINT), 'rail': ((0.17, 0.09, 0.045), PLAIN), 'band': ((0.7, 0.66, 0.56), PLAIN), 'cap': ((0.31, 0.175, 0.085), PLAIN),
    'inside': ((0.44, 0.47, 0.44), PLAIN), 'deck': ((0.25, 0.185, 0.125), PLAIN), 'house': ((0.72, 0.7, 0.63), PLAIN), 'glass': ((0.012, 0.016, 0.02), GLASS), 'roof': ((0.82, 0.82, 0.82), PAINT),
    'mast': ((0.42, 0.26, 0.12), POLE), 'aerial': ((0.7, 0.66, 0.56), POLE), 'steel': ((0.2, 0.21, 0.21), PLAIN), 'dark': ((0.03, 0.03, 0.032), PLAIN), 'crate-blue': ((0.03, 0.13, 0.32), PLAIN), 'crate-white': ((0.6, 0.58, 0.5), PLAIN),
    'crate-orange': ((0.55, 0.17, 0.035), PLAIN), 'net': ((0.035, 0.15, 0.125), PLAIN), 'net-orange': ((0.36, 0.13, 0.04), PLAIN), 'fender': ((0.72, 0.2, 0.05), PLAIN), 'ring': ((0.8, 0.2, 0.045), PLAIN),
}
SHOW = {'size': (1280, 720), 'samples': 48, 'inside out': (1, 0, 1, 1), 'sun': (32, 215), 'strength': 0.16, 'paints': ((0.03, 0.1, 0.22), (0.4, 0.05, 0.03), (0.04, 0.2, 0.17)), 'spots': ((0, 0, 20), (-9, 9, -30), (10, 13, 60))}
VIEWS = {'near': ((13.0, -15.0, 9.0), (0.5, 1.0, 1.2), 42.0), 'side': ((16.5, 2.5, 3.4), (0.0, 0.0, 1.5), 40.0), 'road': ((46.0, -52.0, 17.0), (0.0, 5.0, 0.0), 60.0)}


@dataclass
class Part:
    faces: list[tuple[list[Point], str]] = field(default_factory=list)
    crease: float = CREASE

    def add(self, points: Sequence[Point], look: str) -> None:
        kept: list[Point] = []
        for point in points:
            if all(math.dist(point, other) > 1e-4 for other in kept):
                kept.append(point)
        if len(kept) > 2:
            self.faces.append((kept, look))


def curve(table: Table, at: float) -> float:
    xs, ys = np.array(table).T
    slopes = np.gradient(ys, xs)
    i = int(np.clip(np.searchsorted(xs, at, side='right') - 1, 0, len(xs) - 2))
    wide = xs[i + 1] - xs[i]
    u = (at - xs[i]) / wide
    return float((2 * u ** 3 - 3 * u ** 2 + 1) * ys[i] + (u ** 3 - 2 * u ** 2 + u) * wide * slopes[i] + (3 * u ** 2 - 2 * u ** 3) * ys[i + 1] + (u ** 3 - u ** 2) * wide * slopes[i + 1])


def smooth(low: float, high: float, value: float) -> float:
    share = min(1.0, max(0.0, (value - low) / (high - low)))
    return share * share * (3 - 2 * share)


def mix(a: float, b: float, share: float) -> float:
    return a + (b - a) * share


def ahead(stop: float, up: float) -> float:
    low = 1 - min(1.0, max(0.0, up / curve(SHEER, stop)))
    return mix(*ALONG, stop) - STEM['rake'] * smooth(STEM['from'], 1, stop) * low + STEM['stern'] * (1 - smooth(0, 0.12, stop)) * low


def deck_at(stop: float) -> float:
    return max(curve(SHEER, stop) - DECK['below'], DECK['least'])


def stop_of(along: float) -> float:
    return (along - ALONG[0]) / (ALONG[1] - ALONG[0])


ROWS = ('foul', 'foul', 'paint', 'paint', 'rail', 'rail', 'rail', 'band', 'cap', 'inside')


def ribs(stop: float) -> list[Point]:
    wide, high, narrow = curve(BEAM, stop), curve(SHEER, stop), curve(NARROW, stop)
    rail, inner = high - RAIL['low'], max(wide - CAP, 0.0)
    rows = [
        (KEEL, wide * narrow * 0.6), (WATERLINE, wide * narrow), (BOOT, wide * mix(narrow, 1, 0.22)), (mix(BOOT, rail, 0.52), wide * mix(narrow, 1, 0.74)), (rail - RAIL['lip'], wide * 0.985), (rail, wide * 0.985 + RAIL['out']),
        (rail + RAIL['tall'], wide * 0.99 + RAIL['out']), (rail + RAIL['tall'] + RAIL['lip'], wide * 0.99), (high, wide + RAIL['lip']), (high, inner), (deck_at(stop), max(inner - RAIL['lip'], 0.0)),
    ]
    return [(half, up, ahead(stop, up)) for up, half in rows]


def mirrored(points: Sequence[Point]) -> list[Point]:
    return [(-x, y, z) for x, y, z in reversed(points)]


def hull() -> Part:
    part, sections = Part(), [ribs(stop) for stop in STOPS]
    for near, far in zip(sections, sections[1:]):
        for row, look in enumerate(ROWS):
            quad = [near[row], near[row + 1], far[row + 1], far[row]]
            part.add(quad, look)
            part.add(mirrored(quad), look)
        part.add([near[-1], (-near[-1][0], *near[-1][1:]), (-far[-1][0], *far[-1][1:]), far[-1]], 'deck')
    stern = sections[0]
    for row in range(len(ROWS) - 2):
        a, b = stern[row], stern[row + 1]
        part.add([a, (-a[0], *a[1:]), (-b[0], *b[1:]), b], ROWS[row])
    *_, inner, floor = ribs(stop_of(ALONG[0] + CAP))
    part.add([inner, (-inner[0], *inner[1:]), (-floor[0], *floor[1:]), floor], 'inside')
    part.add([stern[-2], (-stern[-2][0], *stern[-2][1:]), (-inner[0], *inner[1:]), inner], 'cap')
    for low, high in zip(sections[-1][:-2], sections[-1][1:]):
        part.add([high, (-high[0], *high[1:]), (-low[0], *low[1:]), low], 'rail')
    return part


def wall(part: Part, corners: Sequence[Point], panes: int) -> None:
    a, b, c, d = (np.array(corner) for corner in corners)

    def at(u: float, v: float) -> Point:
        low, high = a + (b - a) * u, d + (c - d) * u
        return tuple(float(value) for value in low + (high - low) * v)

    columns = [0.0]
    for pane in range(panes):
        wide, start = 1 / panes, pane / panes
        columns += [start + wide * WINDOWS['bar'], start + wide * (1 - WINDOWS['bar'])]
    columns.append(1.0)
    rows = [0.0, WINDOWS['low'], WINDOWS['high'], 1.0]
    for i, (left, right) in enumerate(zip(columns, columns[1:])):
        for j, (low, high) in enumerate(zip(rows, rows[1:])):
            part.add([at(left, low), at(right, low), at(right, high), at(left, high)], 'glass' if j == 1 and i % 2 else 'house')


def house() -> Part:
    part, half, top, lean = Part(), HOUSE['half'], HOUSE['top'], HOUSE['lean']
    back, front, upper, floor = HOUSE['from'], HOUSE['to'], half - HOUSE['taper'], HOUSE['floor']
    lower = {'bl': (-half, floor, back), 'br': (half, floor, back), 'fr': (half, floor, front), 'fl': (-half, floor, front)}
    above = {'bl': (-upper, top, back + 0.04), 'br': (upper, top, back + 0.04), 'fr': (upper, top, front - lean), 'fl': (-upper, top, front - lean)}
    for left, right, panes in (('fr', 'fl', WINDOWS['front']), ('br', 'fr', WINDOWS['side']), ('fl', 'bl', WINDOWS['side']), ('bl', 'br', 1)):
        wall(part, [lower[right], lower[left], above[left], above[right]], panes)
    return part


def roof() -> Part:
    part, half, out = Part(), HOUSE['half'] + ROOF['out'], ROOF['out']
    back, front, low = HOUSE['from'] - out, HOUSE['to'] - HOUSE['lean'] + ROOF['front'], HOUSE['top'] - 0.01
    high, edge = low + ROOF['thick'], 0.07
    rings = [[(half, low, front), (-half, low, front), (-half, low, back), (half, low, back)], [(half, high - edge, front), (-half, high - edge, front), (-half, high - edge, back), (half, high - edge, back)],
             [(half - edge, high, front - edge), (edge - half, high, front - edge), (edge - half, high, back + edge), (half - edge, high, back + edge)]]
    for lower, upper in zip(rings, rings[1:]):
        for i in range(4):
            j = (i + 1) % 4
            part.add([lower[j], lower[i], upper[i], upper[j]], 'roof')
    crown = high + ROOF['camber']
    right, left, left_back, right_back = rings[2]
    part.add([right, (0, crown, right[2]), (0, crown, right_back[2]), right_back][::-1], 'roof')
    part.add([(0, crown, left[2]), left, left_back, (0, crown, left_back[2])][::-1], 'roof')
    part.add([right, (0, crown, right[2]), left], 'roof')
    part.add([left_back, (0, crown, left_back[2]), right_back], 'roof')
    part.add(rings[0], 'roof')
    return part


def tube(start: Point, end: Point, radii: tuple[float, float], sides: int, look: str, caps: str | None = None) -> Part:
    part, a, b = Part(crease=ROUND), Vector(start), Vector(end)
    way = (b - a).normalized()
    across = way.orthogonal().normalized()
    up = way.cross(across)
    turns = [math.tau * i / sides for i in range(sides)]
    rings = [[tuple(spot + (across * math.cos(turn) + up * math.sin(turn)) * radius) for turn in turns] for spot, radius in ((a, radii[0]), (b, radii[1]))]
    for i in range(sides):
        j = (i + 1) % sides
        part.add([rings[0][i], rings[0][j], rings[1][j], rings[1][i]], look)
    part.add(rings[1], caps or look)
    part.add(rings[0][::-1], caps or look)
    return part


def crate(centre: Point, size: Point, yaw: float, look: str) -> Part:
    part, (wide, tall, deep) = Part(), size
    turn = Matrix.Rotation(yaw, 3, 'Y')
    corners = [tuple(Vector(centre) + turn @ Vector((x * wide / 2, y, z * deep / 2))) for y in (0.0, tall) for x, z in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
    for i in range(4):
        j = (i + 1) % 4
        part.add([corners[j], corners[i], corners[4 + i], corners[4 + j]], look)
    part.add([corners[7], corners[6], corners[5], corners[4]], look)
    part.add(corners[:4], look)
    return part


def heap(x: float, z: float, wide: float, tall: float, deep: float, look: str) -> Part:
    part, floor, rings, sides = Part(), deck_at(stop_of(z)) - 0.02, 3, 9
    rows: list[list[Point]] = []
    for ring in range(rings):
        lean = math.pi / 2 * ring / rings
        row = []
        for i in range(sides):
            turn = math.tau * i / sides
            rough = 1 + 0.32 * noise.noise(Vector((math.cos(turn) * 1.7 + x, math.sin(turn) * 1.7 + z, ring * 0.9)))
            row.append((x + math.cos(turn) * math.cos(lean) * wide * rough, floor + math.sin(lean) * tall * rough, z + math.sin(turn) * math.cos(lean) * deep * rough))
        rows.append(row)
    for lower, upper in zip(rows, rows[1:]):
        for i in range(sides):
            j = (i + 1) % sides
            part.add([lower[j], lower[i], upper[i], upper[j]], look)
    for i in range(sides):
        part.add([rows[-1][(i + 1) % sides], rows[-1][i], (x, floor + tall, z)], look)
    return part


def ring() -> Part:
    part, side = Part(), HOUSE['half'] - HOUSE['taper'] * 0.5 + RING['thick']
    rows = []
    for i in range(RING['round']):
        turn = math.tau * i / RING['round']
        row = []
        for k in range(RING['sides']):
            lean = math.tau * (k + 0.5) / RING['sides']
            reach = RING['radius'] + math.cos(lean) * RING['thick']
            row.append((side + math.sin(lean) * RING['thick'], RING['up'] + math.sin(turn) * reach, RING['at'] + math.cos(turn) * reach))
        rows.append(row)
    for i, row in enumerate(rows):
        after = rows[(i + 1) % len(rows)]
        for k in range(RING['sides']):
            j = (k + 1) % RING['sides']
            part.add([row[j], after[j], after[k], row[k]], 'ring' if i % 3 else 'house')
    return part


def boat() -> list[Part]:
    parts = [hull(), house(), roof(), ring()]
    mast, (tree, reach) = MAST['at'], MAST['tree']
    parts.append(tube((0, deck_at(stop_of(mast)) - 0.02, mast), (0, MAST['top'], mast), MAST['radius'], MAST['sides'], 'mast'))
    parts.append(tube((-reach, tree, mast), (reach, tree, mast), (0.045, 0.045), 5, 'mast'))
    (from_at, from_up), (to_at, to_up) = MAST['boom']
    parts.append(tube((0, from_up, from_at), (0, to_up, to_at), (MAST['thick'], MAST['thick'] * 0.8), MAST['sides'], 'mast'))
    wide, tall, deep = AERIAL['bar']
    parts.append(tube((0, HOUSE['top'], AERIAL['at']), (0, AERIAL['top'], AERIAL['at']), (AERIAL['radius'], AERIAL['radius']), 5, 'aerial'))
    parts.append(crate((0, AERIAL['height'], AERIAL['at'] + 0.06), (wide, tall, deep), 0.5, 'band'))
    x, z = STACK['at']
    parts.append(tube((x, HOUSE['floor'], z), (x, STACK['top'], z), (STACK['radius'], STACK['radius']), 7, 'dark'))
    floor, at = deck_at(stop_of(WINCH['at'])), WINCH['at']
    parts.append(tube((-WINCH['half'], floor + WINCH['lift'], at), (WINCH['half'], floor + WINCH['lift'], at), (WINCH['radius'], WINCH['radius']), WINCH['sides'], 'steel'))
    for side in (-1, 1):
        parts.append(crate((side * WINCH['half'], floor, at), (WINCH['cheek'][0], WINCH['cheek'][1], WINCH['cheek'][2]), 0, 'dark'))
    for x, z, lift, yaw, look in CRATES:
        parts.append(crate((x, deck_at(stop_of(z)) + lift, z), CRATE, yaw, look))
    parts += [heap(*spot) for spot in HEAPS]
    for at in FENDERS:
        stop = stop_of(at)
        for side in (-1, 1):
            x, top = side * (curve(BEAM, stop) + FENDER['out']), curve(SHEER, stop) - FENDER['drop'] + FENDER['tall']
            parts.append(tube((x, top - FENDER['tall'], at), (x, top, at), (FENDER['radius'], FENDER['radius'] * 0.8), FENDER['sides'], 'fender', 'dark'))
    return parts


@dataclass
class Shape:
    position: np.ndarray
    normal: np.ndarray
    colour: np.ndarray
    code: np.ndarray
    middle: np.ndarray
    index: np.ndarray


def normal_of(points: Sequence[Point]) -> np.ndarray:
    total = np.zeros(3)
    first = np.array(points[0])
    for a, b in zip(points[1:], points[2:]):
        total += np.cross(np.array(a) - first, np.array(b) - first)
    return total


def shaped(parts: Sequence[Part]) -> Shape:
    rows: list[tuple[Point, np.ndarray, str, np.ndarray]] = []
    index: list[tuple[int, int, int]] = []
    known: dict[tuple, int] = {}
    for number, part in enumerate(parts):
        ways = [normal_of(points) for points, _ in part.faces]
        around: dict[tuple[float, ...], list[int]] = defaultdict(list)
        for face, (points, _) in enumerate(part.faces):
            for point in points:
                around[tuple(round(value, 3) for value in point)].append(face)
        for face, (points, look) in enumerate(part.faces):
            flat = ways[face] / max(np.linalg.norm(ways[face]), 1e-9)
            middle, corners = np.mean(np.array(points), 0), []
            for point in points:
                near = [ways[other] for other in around[tuple(round(value, 3) for value in point)] if np.dot(ways[other], flat) > part.crease * np.linalg.norm(ways[other])]
                normal = np.sum(near, 0) if near else flat
                normal = normal / max(np.linalg.norm(normal), 1e-9)
                key = (number, *(round(value, 3) for value in point), *(round(float(value), 2) for value in normal), look)
                if key not in known:
                    known[key] = len(rows)
                    rows.append((point, normal, look, middle))
                corners.append(known[key])
            index += [(corners[0], corners[i], corners[i + 1]) for i in range(1, len(corners) - 1)]
    looks = [LOOKS[look] for _, _, look, _ in rows]
    return Shape(np.array([row[0] for row in rows]), np.array([row[1] for row in rows]), np.array([colour for colour, _ in looks]), np.array([code for _, code in looks]), np.array([row[3] for row in rows]), np.array(index))


def rays(count: int) -> np.ndarray:
    steps = np.arange(count) + 0.5
    turn, high = steps * math.pi * (3 - math.sqrt(5)), np.sqrt(1 - steps / count)
    flat = np.sqrt(1 - high ** 2)
    return np.stack([np.cos(turn) * flat, np.sin(turn) * flat, high], 1)


def shaded(shape: Shape) -> np.ndarray:
    tree = BVHTree.FromPolygons([Vector(point) for point in shape.position], [tuple(int(i) for i in face) for face in shape.index])
    ways, open_share = rays(SHADE['rays']), np.zeros(len(shape.position))
    for i, (position, normal, middle) in enumerate(zip(shape.position, shape.normal, shape.middle)):
        way = Vector(normal)
        start = Vector(position + (middle - position) * SHADE['inward']) + way * SHADE['lift']
        across = way.orthogonal().normalized()
        up, total = way.cross(across), 0.0
        for x, y, z in ways:
            ray = across * x + up * y + way * z
            _, _, _, away = tree.ray_cast(start, ray, SHADE['reach'])
            if away is not None:
                total += (away / SHADE['reach']) ** 2 * 0.5
            else:
                total += SHADE['sea'] if ray.y < 0 else 1.0
        open_share[i] = total / len(ways)
    return np.clip(SHADE['least'] + (1 - SHADE['least']) * open_share, 0, 1)


def saved(path: Path, shape: Shape, light: np.ndarray) -> None:
    glb = Glb('fishing boat')
    shade = np.concatenate([np.sqrt(np.clip(shape.colour * light[:, None], 0, 1)), shape.code[:, None] / 255], 1)
    attributes = {'POSITION': glb.floats('POSITION', shape.position), 'NORMAL': glb.floats('NORMAL', shape.normal), '_SHADE': glb.accessor(np.round(shade * 255).astype(np.uint8), UBYTE, 'VEC4', normalized=True)}
    material = glb.material('boat')
    glb.document['meshes'].append({'name': 'Boat', 'primitives': [{'attributes': attributes, 'indices': glb.indices(shape.index, len(shape.position)), 'material': material}]})
    glb.document['nodes'].append({'name': 'Boat', 'mesh': 0})
    glb.document['scenes'][0]['nodes'].append(0)
    glb.save(path, [], material, material)


def shown(folder: Path, shape: Shape, light: np.ndarray) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    points = np.stack([shape.position[:, 0], -shape.position[:, 2], shape.position[:, 1]], 1)
    material = bpy.data.materials.new('boat')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    surface = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    surface.inputs['Roughness'].default_value = 0.45
    tint = nodes.new('ShaderNodeVertexColor')
    tint.layer_name = 'tint'
    links.new(tint.outputs['Color'], surface.inputs['Base Color'])
    facing, wrong, choice = nodes.new('ShaderNodeNewGeometry'), nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeMixShader')
    wrong.inputs['Color'].default_value = SHOW['inside out']
    links.new(facing.outputs['Backfacing'], choice.inputs['Fac'])
    links.new(surface.outputs['BSDF'], choice.inputs[1])
    links.new(wrong.outputs['Emission'], choice.inputs[2])
    links.new(choice.outputs['Shader'], next(node for node in nodes if node.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    for number, (paint, (x, y, degrees)) in enumerate(zip(SHOW['paints'], SHOW['spots'])):
        mesh = bpy.data.meshes.new(f'boat {number}')
        mesh.from_pydata([tuple(point) for point in points], [], [tuple(int(i) for i in face) for face in shape.index])
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.normals_split_custom_set_from_vertices([tuple(way) for way in np.stack([shape.normal[:, 0], -shape.normal[:, 2], shape.normal[:, 1]], 1)])
        painted = np.where(shape.code[:, None] == PAINT, shape.colour * np.array(paint), shape.colour) * light[:, None]
        layer = mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        layer.data.foreach_set('color', np.concatenate([painted, np.ones((len(painted), 1))], 1).astype(np.float32).reshape(-1))
        mesh.materials.append(material)
        thing = bpy.data.objects.new(mesh.name, mesh)
        thing.location, thing.rotation_euler = (x, y, 0), (0, 0, math.radians(degrees))
        scene.collection.objects.link(thing)
    bpy.ops.mesh.primitive_plane_add(size=600)
    sea = bpy.data.materials.new('sea')
    sea.use_nodes = True
    water = next(node for node in sea.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    water.inputs['Base Color'].default_value, water.inputs['Roughness'].default_value = (0.01, 0.045, 0.06, 1), 0.16
    bpy.context.object.data.materials.append(sea)
    world = bpy.data.worlds.new('sky')
    scene.world = world
    world.use_nodes = True
    air = world.node_tree.nodes.new('ShaderNodeTexSky')
    air.sun_elevation, air.sun_rotation = (math.radians(degrees) for degrees in SHOW['sun'])
    ground = next(node for node in world.node_tree.nodes if node.type == 'BACKGROUND')
    ground.inputs['Strength'].default_value = SHOW['strength']
    world.node_tree.links.new(air.outputs['Color'], ground.inputs['Color'])
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.samples, scene.cycles.use_denoising = SHOW['samples'], True
    scene.render.resolution_x, scene.render.resolution_y = SHOW['size']
    scene.render.image_settings.file_format = 'JPEG'
    for name, (place, target, lens) in VIEWS.items():
        camera.location, camera.data.lens = place, lens
        camera.rotation_euler = (Vector(target) - Vector(place)).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str(folder / f'boat-{name}.jpg')
        bpy.ops.render.render(write_still=True)


def main() -> None:
    shape = shaped(boat())
    light = shaded(shape)
    print(f'boat: {len(shape.index)} triangles, {len(shape.position)} points, light {light.min():.2f} to {light.max():.2f}, size {np.ptp(shape.position, 0).round(2)}', flush=True)
    saved(Path(ARGS[0]), shape, light)
    if len(ARGS) > 1:
        shown(Path(ARGS[1]), shape, light)


main()
