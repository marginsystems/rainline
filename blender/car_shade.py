from __future__ import annotations
from collections.abc import Sequence
from math import cos, pi, sin
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from tail_glb import Model

SHADE = dict(rays=40, reach=.42, lift=.002, floor=.06, ground=(1.02, 2.2))
DRUM = dict(half=.15, share=.98, sides=40)
WHEELS = ('WheelFL', 'WheelFR', 'WheelRL', 'WheelRR')


def triangles_of(model: Model, primitive: dict) -> np.ndarray:
    return model.read(primitive['indices']).reshape(-1, 3).astype(int)


def drum(at: Sequence[float]) -> tuple[np.ndarray, np.ndarray]:
    half, sides, radius = DRUM['half'], DRUM['sides'], at[1] * DRUM['share']
    turns = [2 * pi * i / sides for i in range(sides)]
    points = np.array([(at[0] - along, at[1] + sin(turn) * reach, at[2] + cos(turn) * reach) for along, reach in ((-half, 0), (-half, radius), (half, radius), (half, 0)) for turn in turns])
    faces = [(row * sides + i, row * sides + (i + 1) % sides, (row + 1) * sides + (i + 1) % sides, (row + 1) * sides + i) for row in range(3) for i in range(sides)]
    return points, np.array([side for a, b, c, d in faces for side in ((a, b, c), (a, c, d))])


def surroundings(model: Model, clear: set[int], parents: Sequence[str]) -> BVHTree:
    solids = [(model.read(primitive['attributes']['POSITION']), triangles_of(model, primitive)) for parent in parents for _, primitive in model.shown(parent) if primitive['material'] not in clear]
    solids += [drum(node['translation']) for node in model.doc['nodes'] if node['name'] in WHEELS]
    wide, long = SHADE['ground']
    solids.append((np.array([[-wide, 0, -long], [wide, 0, -long], [wide, 0, long], [-wide, 0, long]]), np.array([[0, 1, 2], [0, 2, 3]])))
    starts = np.cumsum([0, *(len(points) for points, _ in solids)])
    stack = np.vstack([triangles + start for (_, triangles), start in zip(solids, starts)])
    return BVHTree.FromPolygons([Vector(point) for point in np.vstack([points for points, _ in solids])], [tuple(triangle) for triangle in stack.tolist()])


def shade(model: Model, clear: set[int], parents: Sequence[str] = ('Body',), rays: int = SHADE['rays'], missing: bool = False) -> int:
    world = surroundings(model, clear, parents)
    golden = pi * (3 - 5 ** .5)
    fan = [(((i + .5) / rays) ** .5, i * golden) for i in range(rays)]
    seen: dict[tuple[float, ...], int] = {}

    def exposure(point: np.ndarray, normal: np.ndarray) -> int:
        key = (*np.round(point, 4), *np.round(normal, 1))
        if key in seen:
            return seen[key]
        way = Vector(normal).normalized()
        side = way.cross(Vector((0, 1, 0)) if abs(way.y) < .9 else Vector((1, 0, 0))).normalized()
        other = way.cross(side)
        start = Vector(point) + way * SHADE['lift']
        open_share = 0.
        for radius, turn in fan:
            ray = side * (radius * cos(turn)) + other * (radius * sin(turn)) + way * (1 - radius * radius) ** .5
            gap = world.ray_cast(start, ray, SHADE['reach'])[3]
            open_share += 1 if gap is None else min(1, gap / SHADE['reach']) ** 1.6
        seen[key] = round(255 * max(SHADE['floor'], open_share / rays))
        return seen[key]

    for parent in parents:
        for _, primitive in model.shown(parent):
            attributes = primitive['attributes']
            point, normal = model.read(attributes['POSITION']), model.read(attributes['NORMAL'])
            if primitive['material'] in clear or point[:, 2].min() > 0 or (missing and '_AO' in attributes):
                continue
            used = np.zeros(len(point), bool)
            used[triangles_of(model, primitive).reshape(-1)] = True
            values = np.array([exposure(p, n) if on else 255 for p, n, on in zip(point, normal, used)], np.uint8)
            attributes['_AO'] = model.append(values, 'SCALAR', 34962, True)
    return len(seen)
