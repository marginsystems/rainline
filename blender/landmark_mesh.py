from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np

from landmark_charts import Chart, Shape, Trio, Vec, Weigh, charts_of, corner_normals, cross, dot, measured, pack, spot_of, sub, unit, welded

SIDES = {"thin": 6, "thick": 14, "from": 0.45}
STRIP = {"tall": 32, "metres": 0.09, "inset": 0.3}
SHEET = {"side": (0.0, 0.55), "door": (0.55, 0.7), "back": (0.7, 0.85), "roof": (0.85, 1.0)}
SHEET_ROWS = 8
PAD = 2
SEED = 40417


@dataclass
class Bar:
    group: str
    paint: str
    start: Vec
    end: Vec
    size: tuple[float, float]
    round: bool
    up: Vec
    slim: bool


@dataclass
class Lattice:
    position: list[Vec] = field(default_factory=list)
    normal: list[Vec] = field(default_factory=list)
    uv: list[tuple[float, float]] = field(default_factory=list)
    axis: list[tuple[float, float, float, float]] = field(default_factory=list)
    face: list[tuple[int, int, int]] = field(default_factory=list)
    span: list[tuple[Vec, Vec, Vec, float]] = field(default_factory=list)


@dataclass
class Solid:
    corners: np.ndarray
    faces: np.ndarray
    normals: np.ndarray
    uv: np.ndarray
    sheet: np.ndarray
    paint: np.ndarray


@dataclass
class Model:
    name: str
    notes: dict[str, Any]
    size: int
    scale: float
    paints: list[str]
    strips: list[str]
    solids: dict[str, Solid]
    lattices: dict[str, Lattice]
    rects: list[tuple[int, int, int, int]]


def frame_of(bar: Bar) -> tuple[Vec, Vec, Vec]:
    along = unit(sub(bar.end, bar.start))
    up = unit(bar.up)
    if abs(dot(along, up)) > 0.985:
        up = (1.0, 0.0, 0.0) if abs(along[0]) < 0.9 else (0.0, 0.0, 1.0)
    side = unit(cross(along, up))
    return along, side, cross(side, along)


def outline_of(bar: Bar) -> list[tuple[float, float]]:
    if bar.round:
        count = SIDES["thin"] if bar.size[0] < SIDES["from"] else SIDES["thick"]
        return [(math.cos(i / count * math.tau) * bar.size[0] / 2, math.sin(i / count * math.tau) * bar.size[0] / 2) for i in range(int(count))]
    wide, tall = bar.size[0] / 2, bar.size[1] / 2
    return [(-wide, -tall), (wide, -tall), (wide, tall), (-wide, tall)]


def placed(base: Vec, side: Vec, top: Vec, spot: tuple[float, float]) -> Vec:
    return (base[0] + side[0] * spot[0] + top[0] * spot[1], base[1] + side[1] * spot[0] + top[1] * spot[1], base[2] + side[2] * spot[0] + top[2] * spot[1])


def beam(bar: Bar) -> Shape:
    _, side, top = frame_of(bar)
    ring = outline_of(bar)
    count = len(ring)
    corners = [placed(end, side, top, spot) for end in (bar.start, bar.end) for spot in ring]
    faces: list[tuple[int, int, int]] = []
    for i in range(count):
        k = (i + 1) % count
        faces += [(i, k + count, k), (i, i + count, k + count)]
    faces += [(0, i, i + 1) for i in range(1, count - 1)] + [(count, count + i + 1, count + i) for i in range(1, count - 1)]
    return welded(outward(Shape(bar.group, bar.paint, bar.round, corners, faces, "beam")))


def outward(shape: Shape) -> Shape:
    volume = 0.0
    for a, b, c in shape.faces:
        volume += dot(shape.corners[a], cross(shape.corners[b], shape.corners[c]))
    if volume < 0:
        shape.faces = [(a, c, b) for a, b, c in shape.faces]
    return shape


def lattice_of(bars: list[Bar], strips: list[str], size: int, chance: random.Random, weight: float = 0.0) -> Lattice:
    made = Lattice()
    for bar in bars:
        _, side, top = frame_of(bar)
        ring, base = outline_of(bar), strips.index(bar.paint) * STRIP["tall"]
        long = min(math.dist(bar.start, bar.end) / STRIP["metres"], size * 0.98)
        begin = chance.random() * (size - long)
        count = len(ring)
        for i in range(count):
            first, second = ring[i], ring[(i + 1) % count]
            middle = ((first[0] + second[0]) / 2, (first[1] + second[1]) / 2)
            flat = unit(placed((0.0, 0.0, 0.0), side, top, middle))
            at = len(made.position)
            for end, u, hang in ((bar.start, begin, 0.0), (bar.end, begin + long, 1.0)):
                for spot, share in ((first, STRIP["inset"]), (second, 1 - STRIP["inset"])):
                    out = placed((0.0, 0.0, 0.0), side, top, spot)
                    made.position.append(placed(end, side, top, spot))
                    made.normal.append(unit(out) if bar.round else flat)
                    made.uv.append((u / size, (base + STRIP["tall"] * share) / size))
                    made.axis.append((out[0], out[1], out[2], hang * weight))
            a, b, c, d = made.position[at], made.position[at + 1], made.position[at + 2], at
            turned = dot(cross(sub(b, a), sub(c, a)), flat) > 0
            made.face += [(d, d + 1, d + 2), (d + 1, d + 3, d + 2)] if turned else [(d, d + 2, d + 1), (d + 1, d + 2, d + 3)]
            made.span.append((bar.start, bar.end, flat, max(bar.size) / 2))
    return made


def crates_of(notes: dict[str, Any], group: str = "port") -> list[Shape]:
    unit_, boxes = notes["box"], notes["boxes"]
    long, tall, wide = unit_["long"] / 2, unit_["tall"] / 2, unit_["wide"] / 2
    cells: dict[tuple[int, int], list[tuple[float, float, float]]] = {}
    for x, y, z, *_ in boxes:
        cells.setdefault((round(x / 8), round(z / 8)), []).append((x, y, z))

    def taken(x: float, y: float, z: float, dx: float, dy: float, dz: float) -> bool:
        spot = (x + dx, y + dy, z + dz)
        near = [item for i in (-1, 0, 1) for k in (-1, 0, 1) for item in cells.get((round(spot[0] / 8) + i, round(spot[2] / 8) + k), [])]
        return any(abs(a - spot[0]) < 0.7 and abs(b - spot[1]) < 0.4 and abs(c - spot[2]) < 0.4 for a, b, c in near)

    made: list[Shape] = []
    for x, y, z, _, livery, _ in boxes:
        corners: list[Vec] = []
        faces: list[tuple[int, int, int]] = []
        sheet: list[Trio] = []
        sides = (
            ((0, 0, 1), (0, 0, 2.54), ((-long, -tall, wide), (long, -tall, wide), (long, tall, wide), (-long, tall, wide)), "side"),
            ((0, 0, -1), (0, 0, -2.54), ((long, -tall, -wide), (-long, -tall, -wide), (-long, tall, -wide), (long, tall, -wide)), "side"),
            ((1, 0, 0), (long * 2 + 0.42, 0, 0), ((long, -tall, wide), (long, -tall, -wide), (long, tall, -wide), (long, tall, wide)), "door"),
            ((-1, 0, 0), (-long * 2 - 0.42, 0, 0), ((-long, -tall, -wide), (-long, -tall, wide), (-long, tall, wide), (-long, tall, -wide)), "back"),
            ((0, 1, 0), (0, tall * 2, 0), ((-long, tall, wide), (long, tall, wide), (long, tall, -wide), (-long, tall, -wide)), "roof"),
        )
        below = (((0, -1, 0), (0, -tall * 2, 0), ((-long, -tall, -wide), (long, -tall, -wide), (long, -tall, wide), (-long, -tall, wide)), "roof"),) if group != "port" else ()
        for _, step, spots, kind in sides + below:
            if taken(x, y, z, *step):
                continue
            at = len(corners)
            corners += [(x + a, y + b, z + c) for a, b, c in spots]
            left, low, right, high = livery_cell(int(livery), kind)
            faces += [(at, at + 1, at + 2), (at, at + 2, at + 3)]
            sheet += [((left, low), (right, low), (right, high)), ((left, low), (right, high), (left, high))]
        if faces:
            made.append(measured(Shape(group, "crate", False, corners, faces, "crate", 1.0, sheet)))
    return made


def livery_cell(livery: int, kind: str) -> tuple[float, float, float, float]:
    inset, (left, right) = 0.003, SHEET[kind]
    return (left + inset, 1 - (livery + 1) / SHEET_ROWS + inset, right - inset, 1 - livery / SHEET_ROWS - inset)


def read_model(path: Path, extra: list[Shape], weigh: Weigh, size: int, weights: dict[str, float]) -> Model:
    made = json.loads(path.read_text())
    chance = random.Random(SEED)
    bars = [Bar(b["group"], b["paint"], tuple(b["start"]), tuple(b["end"]), (b["size"][0], b["size"][1]), b["round"], tuple(b["up"]), b["slim"]) for b in made["bars"]]
    shapes = [welded(Shape(p["group"], p["paint"], p["smooth"], p["corners"], p["faces"], p["label"])) for p in made["parts"]]
    shapes += [beam(bar) for bar in bars if not bar.slim] + extra
    slim = [bar for bar in bars if bar.slim]
    strips = sorted({bar.paint for bar in slim})
    charts = [chart for index, shape in enumerate(shapes) for chart in charts_of(shape, index, weigh)]
    floor = len(strips) * STRIP["tall"]
    scale = pack(charts, size, size - floor, PAD)
    for chart in charts:
        chart.y += floor
    paints = sorted({shape.paint for shape in shapes})
    print(f"{made['name']}: {len(shapes)} shapes, {len(charts)} charts, {scale:.2f} pixels a metre, {len(slim)} bars, {len(strips)} strips", flush=True)
    groups = sorted({shape.group for shape in shapes})
    solids = {group: solid_of(shapes, charts, group, scale, size, paints) for group in groups}
    lattices = {group: lattice_of([bar for bar in slim if bar.group == group], strips, size, chance, weights.get(group, 0.0)) for group in sorted({bar.group for bar in slim})}
    rects = [(int(chart.x), int(chart.y), math.ceil((chart.tall if chart.flip else chart.wide) * chart.density * scale), math.ceil((chart.wide if chart.flip else chart.tall) * chart.density * scale)) for chart in charts]
    return Model(made["name"], made["notes"], size, scale, paints, strips, solids, lattices, rects)


def solid_of(shapes: list[Shape], charts: list[Chart], group: str, scale: float, size: int, paints: list[str]) -> Solid:
    corners: list[Vec] = []
    faces: list[tuple[int, int, int]] = []
    normals: list[Vec] = []
    uv: list[tuple[float, float]] = []
    sheet: list[tuple[float, float]] = []
    paint: list[int] = []
    starts: dict[int, int] = {}
    bends: dict[int, list[tuple[Vec, Vec, Vec]]] = {}
    for chart in charts:
        shape = shapes[chart.shape]
        if shape.group != group:
            continue
        if chart.shape not in starts:
            starts[chart.shape] = len(corners)
            corners += shape.corners
            bends[chart.shape] = corner_normals(shape)
        base = starts[chart.shape]
        for at in chart.faces:
            face = shape.faces[at]
            faces.append((face[0] + base, face[1] + base, face[2] + base))
            normals += bends[chart.shape][at]
            uv += [spot_of(chart, shape.corners[corner], scale, size) for corner in face]
            sheet += shape.sheet[at] if shape.sheet else [(0.0, 0.0)] * 3
            paint.append(paints.index(shape.paint))
    return Solid(np.array(corners, np.float32), np.array(faces, np.int32), np.array(normals, np.float32), np.array(uv, np.float32), np.array(sheet, np.float32), np.array(paint, np.int32))
