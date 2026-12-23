from __future__ import annotations
from collections.abc import Sequence
from math import cos, pi, sin
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from libeccio_kernel import Array, Mesh

SHADE = dict(rays=96, reach=.42, lift=.002, floor=.06, ground=(1.02, 2.2), curve=1.6)
SPIN = dict(turns=5, rays=24)
SOFT = dict(rounds=4, share=.5)
CLEAR_SHADE = .92
PANELS = ('Fenders and roof', 'Front bumper', 'Rear bumper', 'Door', 'Bonnet', 'Boot', 'Blade', 'Apron', 'Mask panel')
CLEAR = ('Glass', 'EngineGlass', 'Optic')
GOLDEN = pi * (3 - 5 ** .5)


def tree(solids: Sequence[tuple[Array, Array]]) -> BVHTree:
    offset, points, faces = 0, [], []
    for cloud, triangles in solids:
        points.append(cloud)
        faces.append(triangles + offset)
        offset += len(cloud)
    return BVHTree.FromPolygons(np.vstack(points).tolist(), np.vstack(faces).tolist(), all_triangles=True)


def fan(rays: int) -> list[tuple[float, float, float]]:
    rows = []
    for i in range(rays):
        radius = ((i + .5) / rays) ** .5
        rows.append((radius * cos(i * GOLDEN), radius * sin(i * GOLDEN), (1 - radius * radius) ** .5))
    return rows


def rays_from(point: Array, normal: Array, rows: list[tuple[float, float, float]]) -> tuple[Vector, list[Vector]]:
    way = Vector(normal).normalized()
    side = way.orthogonal().normalized()
    other = way.cross(side)
    return Vector(point) + way * SHADE['lift'], [side * a + other * b + way * c for a, b, c in rows]


def openness(gap: float | None) -> float:
    return 1. if gap is None else min(1., gap / SHADE['reach']) ** SHADE['curve']


def ground() -> tuple[Array, Array]:
    wide, long = SHADE['ground']
    return np.array([[-wide, 0, -long], [wide, 0, -long], [wide, 0, long], [-wide, 0, long]], float), np.array([[0, 1, 2], [0, 2, 3]])


def softened(part: Mesh, values: Array) -> Array:
    _, spot = np.unique(np.round(part.points * 1e5).astype(np.int64), axis=0, return_inverse=True)
    spot = spot.reshape(-1)
    count = spot.max() + 1
    shared = np.bincount(spot, values, count) / np.bincount(spot, minlength=count)
    around = spot[part.faces]
    a, b = np.concatenate([around[:, 0], around[:, 1], around[:, 2]]), np.concatenate([around[:, 1], around[:, 2], around[:, 0]])
    held = np.maximum(np.bincount(a, minlength=count) + np.bincount(b, minlength=count), 1)
    for _ in range(SOFT['rounds']):
        near = (np.bincount(a, shared[b], count) + np.bincount(b, shared[a], count)) / held
        shared = shared * (1 - SOFT['share']) + near * SOFT['share']
    return shared[spot]


def shade_body(parts: Sequence[Mesh], placed: Sequence[Mesh]) -> list[Array]:
    world = tree([(part.points, part.faces) for part in (*parts, *placed) if part.material not in CLEAR] + [ground()])
    rows, seen, out = fan(SHADE['rays']), {}, []
    for part in parts:
        if part.material in CLEAR:
            out.append(np.full(len(part.points), CLEAR_SHADE))
            continue
        side = np.where(part.points[:, :1] < 0, -1., 1.)
        flip = np.hstack([side, np.ones((len(side), 2))])
        points, normals = part.points * flip, part.normals * flip
        keys = np.hstack([np.round(points * 1e4), np.round(normals * 24)]).astype(int)
        values = np.empty(len(points))
        for i, key in enumerate(map(tuple, keys.tolist())):
            value = seen.get(key)
            if value is None:
                start, ways = rays_from(points[i], normals[i], rows)
                value = seen[key] = max(SHADE['floor'], sum(openness(world.ray_cast(start, way, SHADE['reach'])[3]) for way in ways) / len(ways))
            values[i] = value
        out.append(softened(part, values) if part.name in PANELS else values)
    return out


def shade_wheel(parts: Sequence[Mesh], hub: Array, body: Sequence[Mesh]) -> list[Array]:
    own = tree([(part.points, part.faces) for part in parts])
    around = tree([(part.points, part.faces) for part in body if part.material not in CLEAR] + [ground()])
    rows, seen, out, place = fan(SPIN['rays']), {}, [], Vector(hub)
    turns = [(cos(2 * pi * k / SPIN['turns'] + .3), sin(2 * pi * k / SPIN['turns'] + .3)) for k in range(SPIN['turns'])]
    for part in parts:
        keys = np.hstack([np.round(part.points * 1e4), np.round(part.normals * 24)]).astype(int)
        values = np.empty(len(part.points))
        for i, key in enumerate(map(tuple, keys.tolist())):
            value = seen.get(key)
            if value is None:
                start, ways = rays_from(part.points[i], part.normals[i], rows)
                total = 0.
                for way in ways:
                    near = own.ray_cast(start, way, SHADE['reach'])[3]
                    for c, s in turns:
                        begin = Vector((start.x, start.y * c - start.z * s, start.y * s + start.z * c)) + place
                        far = around.ray_cast(begin, Vector((way.x, way.y * c - way.z * s, way.y * s + way.z * c)), SHADE['reach'])[3]
                        total += openness(far if near is None else near if far is None else min(near, far))
                value = seen[key] = max(SHADE['floor'], total / len(ways) / len(turns))
            values[i] = value
        out.append(values)
    return out
