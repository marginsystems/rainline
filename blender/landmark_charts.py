from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Callable

Vec = tuple[float, float, float]
Face = tuple[int, int, int]
Flat = tuple[float, float]
Trio = tuple[Flat, Flat, Flat]
Weigh = Callable[["Shape", Vec, Vec], float]
WELD = 1000.0
SPLIT = {"round": math.cos(math.radians(44)), "flat": math.cos(math.radians(18)), "crease": math.cos(math.radians(34))}
SEARCH = {"rounds": 12, "low": 0.5, "high": 60.0}
LOOSE = {"metres": 5.0, "filled": 0.42}


def sub(a: Vec, b: Vec) -> Vec:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def dot(a: Vec, b: Vec) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def cross(a: Vec, b: Vec) -> Vec:
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def unit(a: Vec) -> Vec:
    long = math.sqrt(dot(a, a)) or 1.0
    return (a[0] / long, a[1] / long, a[2] / long)


@dataclass
class Shape:
    group: str
    paint: str
    smooth: bool
    corners: list[Vec]
    faces: list[Face]
    label: str = ""
    density: float = 1.0
    sheet: list[Trio] | None = None
    bent: list[tuple[Vec, Vec, Vec]] | None = None
    whole: bool = False
    normals: list[Vec] = field(default_factory=list)
    areas: list[float] = field(default_factory=list)


@dataclass
class Chart:
    shape: int
    faces: list[int]
    right: Vec
    up: Vec
    low: tuple[float, float]
    wide: float
    tall: float
    density: float
    x: float = 0.0
    y: float = 0.0
    flip: bool = False


def measured(shape: Shape) -> Shape:
    for a, b, c in shape.faces:
        way = cross(sub(shape.corners[b], shape.corners[a]), sub(shape.corners[c], shape.corners[a]))
        shape.normals.append(unit(way))
        shape.areas.append(math.sqrt(dot(way, way)) / 2)
    return shape


def welded(shape: Shape) -> Shape:
    spots: dict[tuple[int, int, int], int] = {}
    corners: list[Vec] = []
    places: list[int] = []
    for corner in shape.corners:
        key = (round(corner[0] * WELD), round(corner[1] * WELD), round(corner[2] * WELD))
        if key not in spots:
            spots[key] = len(corners)
            corners.append((float(corner[0]), float(corner[1]), float(corner[2])))
        places.append(spots[key])
    faces: list[Face] = []
    normals: list[Vec] = []
    areas: list[float] = []
    for a, b, c in shape.faces:
        face = (places[a], places[b], places[c])
        if len(set(face)) < 3:
            continue
        way = cross(sub(corners[face[1]], corners[face[0]]), sub(corners[face[2]], corners[face[0]]))
        area = math.sqrt(dot(way, way)) / 2
        if area < 1e-7:
            continue
        faces.append(face)
        normals.append(unit(way))
        areas.append(area)
    return Shape(shape.group, shape.paint, shape.smooth, corners, faces, shape.label, shape.density, normals=normals, areas=areas)


def links(faces: list[Face]) -> dict[tuple[int, int], list[int]]:
    shared: dict[tuple[int, int], list[int]] = {}
    for at, (a, b, c) in enumerate(faces):
        for edge in ((a, b), (b, c), (c, a)):
            shared.setdefault((min(edge), max(edge)), []).append(at)
    return shared


def centre_of(shape: Shape, at: int) -> Vec:
    a, b, c = (shape.corners[corner] for corner in shape.faces[at])
    return ((a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3)


def charts_of(shape: Shape, index: int, weigh: Weigh) -> list[Chart]:
    if shape.whole:
        return [flattened(shape, index, list(range(len(shape.faces))), shape.normals[0] if abs(shape.normals[0][1]) > 0.99 else (0.0, math.copysign(1.0, shape.normals[0][1]), 0.0), weigh)]
    shared, limit = links(shape.faces), SPLIT["round" if shape.smooth else "flat"]
    used = [False] * len(shape.faces)
    made: list[Chart] = []
    for seed in sorted(range(len(shape.faces)), key=lambda at: -shape.areas[at]):
        if used[seed]:
            continue
        used[seed], members, queue, way = True, [seed], [seed], shape.normals[seed]
        while queue:
            a, b, c = shape.faces[queue.pop()]
            for edge in ((a, b), (b, c), (c, a)):
                for near in shared[(min(edge), max(edge))]:
                    if not used[near] and dot(shape.normals[near], way) > limit:
                        used[near] = True
                        members.append(near)
                        queue.append(near)
        whole = flattened(shape, index, members, way, weigh)
        if whole.wide * whole.tall > LOOSE["metres"] ** 2 and sum(shape.areas[at] for at in members) < LOOSE["filled"] * whole.wide * whole.tall:
            cells: dict[tuple[int, int], list[int]] = {}
            for at in members:
                spot = centre_of(shape, at)
                key = (math.floor((dot(spot, whole.right) - whole.low[0]) / LOOSE["metres"]), math.floor((dot(spot, whole.up) - whole.low[1]) / LOOSE["metres"]))
                cells.setdefault(key, []).append(at)
            made.extend(flattened(shape, index, cell, way, weigh) for cell in cells.values())
        else:
            made.append(whole)
    return [chart for chart in made if chart.density > 0]


def flattened(shape: Shape, index: int, members: list[int], way: Vec, weigh: Weigh) -> Chart:
    level: Vec = (0.0, 1.0, 0.0) if abs(way[1]) < 0.92 else (0.0, 0.0, 1.0)
    right = unit(cross(level, way))
    up = cross(way, right)
    long, edge = 0.0, right
    for at in members[:40]:
        a, b, c = shape.faces[at]
        for first, second in ((a, b), (b, c), (c, a)):
            along = sub(shape.corners[second], shape.corners[first])
            size = dot(along, along)
            if size > long:
                long, edge = size, along
    flat = unit(sub(edge, tuple(way[i] * dot(edge, way) for i in range(3))))
    spots = {corner for at in members for corner in shape.faces[at]}
    best: tuple[float, Vec, Vec, float, float, float, float] | None = None
    for across in (right, flat):
        over = cross(way, across)
        us, vs = [dot(shape.corners[k], across) for k in spots], [dot(shape.corners[k], over) for k in spots]
        wide, tall = max(us) - min(us), max(vs) - min(vs)
        if best is None or wide * tall < best[0] * 0.94:
            best = (wide * tall, across, over, min(us), min(vs), wide, tall)
    assert best is not None
    middle = [centre_of(shape, at) for at in members[:60]]
    centre = (sum(spot[0] for spot in middle) / len(middle), sum(spot[1] for spot in middle) / len(middle), sum(spot[2] for spot in middle) / len(middle))
    return Chart(index, members, best[1], best[2], (best[3], best[4]), best[5], best[6], shape.density * weigh(shape, way, centre))


def fits(charts: list[Chart], scale: float, wide: int, tall: int, pad: int) -> bool:
    sizes: list[tuple[int, int, Chart, bool]] = []
    for chart in charts:
        w, h = math.ceil(chart.wide * chart.density * scale) + pad * 2, math.ceil(chart.tall * chart.density * scale) + pad * 2
        turn = h > w
        sizes.append((h, w, chart, True) if turn else (w, h, chart, False))
    sizes.sort(key=lambda item: (-item[1], -item[0]))
    nodes: list[list[int]] = [[0, 0, wide]]
    for w, h, chart, turn in sizes:
        spot, best = -1, (tall + 1, 0)
        for at in range(len(nodes)):
            x = nodes[at][0]
            if x + w > wide:
                break
            y, left, step = 0, w, at
            while left > 0:
                y = max(y, nodes[step][1])
                if y >= best[0]:
                    break
                left -= nodes[step][2]
                step += 1
            else:
                if y + h <= tall and y < best[0]:
                    spot, best = at, (y, x)
        if spot < 0:
            return False
        y, x = best
        chart.x, chart.y, chart.flip = x + pad, y + pad, turn
        nodes.insert(spot, [x, y + h, w])
        step, over = spot + 1, x + w
        while step < len(nodes) and nodes[step][0] < over:
            gone = over - nodes[step][0]
            if nodes[step][2] <= gone:
                nodes.pop(step)
            else:
                nodes[step][0] += gone
                nodes[step][2] -= gone
                break
        for near in (spot, spot - 1):
            if 0 <= near < len(nodes) - 1 and nodes[near][1] == nodes[near + 1][1]:
                nodes[near][2] += nodes[near + 1][2]
                nodes.pop(near + 1)
    return True


def pack(charts: list[Chart], wide: int, tall: int, pad: int) -> float:
    area = sum(chart.wide * chart.tall * chart.density**2 for chart in charts)
    high = min(SEARCH["high"], math.sqrt(wide * tall / max(area, 1e-6)))
    low, kept = high * SEARCH["low"], 0.0
    while not fits(charts, low, wide, tall, pad):
        low *= 0.7
    kept = low
    for _ in range(int(SEARCH["rounds"])):
        middle = (low + high) / 2
        if fits(charts, middle, wide, tall, pad):
            low = kept = middle
        else:
            high = middle
        if high - low < 0.02 * low:
            break
    fits(charts, kept, wide, tall, pad)
    return kept


def spot_of(chart: Chart, corner: Vec, scale: float, size: int) -> tuple[float, float]:
    u, v = (dot(corner, chart.right) - chart.low[0]) * chart.density * scale, (dot(corner, chart.up) - chart.low[1]) * chart.density * scale
    if chart.flip:
        u, v = v, u
    return ((chart.x + u) / size, (chart.y + v) / size)


def corner_normals(shape: Shape) -> list[tuple[Vec, Vec, Vec]]:
    if shape.bent is not None:
        return shape.bent
    around: list[list[int]] = [[] for _ in shape.corners]
    for at, face in enumerate(shape.faces):
        for corner in face:
            around[corner].append(at)
    made: list[tuple[Vec, Vec, Vec]] = []
    limit = SPLIT["round"] if shape.smooth else SPLIT["crease"]
    for at, face in enumerate(shape.faces):
        way, trio = shape.normals[at], []
        for corner in face:
            x = y = z = 0.0
            for near in around[corner]:
                other = shape.normals[near]
                if near == at or dot(other, way) > limit:
                    x, y, z = x + other[0] * shape.areas[near], y + other[1] * shape.areas[near], z + other[2] * shape.areas[near]
            trio.append(unit((x, y, z)))
        made.append((trio[0], trio[1], trio[2]))
    return made
