from __future__ import annotations

import itertools
import math
from dataclasses import dataclass, field

import numpy as np
import numpy.typing as npt
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from coast_houses_atlas import ATLAS, CLAY, ROOF, STONE, STRIPS, TILE_PITCH, WALL, Region, profile_normals, ridge_points, tile_points
from coast_houses_plaster import CLEAN_SPAN, STAIN_COLUMNS

Uv = tuple[float, float]
Rect = tuple[float, float, float, float]
Spot = tuple[float, float]
Outline = tuple[Spot, ...]
Floats = npt.NDArray[np.float32]

UP = Vector((0.0, 1.0, 0.0))
FOUNDATION = 7.0
SHEET_TOP = 15.9
WELD = 5e-4
STEINER = 3.3
STEINER_CLEAR = 0.32
SHEET_WIDTH = WALL.width
UNDER = 0.045


@dataclass
class Solid:
    position: Floats
    normal: Floats
    uv: Floats
    paint: Floats
    glass: Floats
    ao: Floats
    index: npt.NDArray[np.uint32]

    @property
    def triangles(self) -> int:
        return len(self.index) // 3


@dataclass
class Draft:
    rows: list[tuple[float, ...]] = field(default_factory=list)

    def corner(self, p: Vector, n: Vector, uv: Uv, paint: float, glass: float) -> None:
        self.rows.append((p.x, p.y, p.z, n.x, n.y, n.z, uv[0], uv[1], paint, glass))

    def triangle(self, points: tuple[Vector, Vector, Vector], uvs: tuple[Uv, Uv, Uv], paint: float, glass: float = 0.0, normals: tuple[Vector, Vector, Vector] | None = None) -> None:
        face = (points[1] - points[0]).cross(points[2] - points[0])
        if face.length < 1e-7:
            return
        flat = face.normalized()
        for i in range(3):
            self.corner(points[i], normals[i] if normals else flat, uvs[i], paint, glass)

    def polygon(self, points: list[Vector], uvs: list[Uv], paint: float, glass: float = 0.0, normals: list[Vector] | None = None) -> None:
        for i in range(1, len(points) - 1):
            chosen = (normals[0], normals[i], normals[i + 1]) if normals else None
            self.triangle((points[0], points[i], points[i + 1]), (uvs[0], uvs[i], uvs[i + 1]), paint, glass, chosen)

    def strip(self, corners: list[Vector], name: str, paint: float = 0.0, shift: float = 0.0, seat: float = 0.5) -> None:
        a, b, c, d = corners
        along, across = (b - a).length, (d - a).length
        if across > along:
            a, b, c, d = b, c, d, a
            along, across = across, along
        region = STRIPS[name]
        band = min(across, region.height - 0.03)
        low = 0.015 + (region.height - 0.03 - band) * seat
        self.polygon([a, b, c, d], [region.uv(shift, low), region.uv(shift + along, low), region.uv(shift + along, low + band), region.uv(shift, low + band)], paint)

    def cell(self, corners: list[Vector], region: Region, paint: float = 0.0, glass: float = 0.0, mirror: bool = False, inset: float = 0.008) -> None:
        low, high = (region.width - inset, inset) if mirror else (inset, region.width - inset)
        uvs = [region.uv(low, inset), region.uv(high, inset), region.uv(high, region.height - inset), region.uv(low, region.height - inset)]
        self.polygon(corners, uvs, paint, glass)

    def solid(self) -> Solid:
        rows = np.asarray(self.rows, np.float64)
        keys = np.round(rows / np.array([WELD] * 3 + [0.01] * 3 + [2e-5] * 2 + [0.5] * 2)).astype(np.int64)
        _, first, inverse = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        kept = rows[first].astype(np.float32)
        index = inverse.reshape(-1, 3)
        good = (index[:, 0] != index[:, 1]) & (index[:, 1] != index[:, 2]) & (index[:, 0] != index[:, 2])
        return Solid(kept[:, :3], kept[:, 3:6], kept[:, 6:8], kept[:, 8], kept[:, 9], np.ones(len(kept), np.float32), index[good].astype(np.uint32).ravel())


@dataclass(frozen=True)
class Face:
    origin: Vector
    along: Vector
    out: Vector
    length: float

    def at(self, u: float, y: float, d: float = 0.0) -> Vector:
        return self.origin + self.along * u + UP * y + self.out * d


def box_face(x0: float, x1: float, z0: float, z1: float, side: str) -> Face:
    if side == '+z':
        return Face(Vector((x0, 0, z1)), Vector((1, 0, 0)), Vector((0, 0, 1)), x1 - x0)
    if side == '-z':
        return Face(Vector((x1, 0, z0)), Vector((-1, 0, 0)), Vector((0, 0, -1)), x1 - x0)
    if side == '+x':
        return Face(Vector((x1, 0, z1)), Vector((0, 0, -1)), Vector((1, 0, 0)), z1 - z0)
    return Face(Vector((x0, 0, z0)), Vector((0, 0, 1)), Vector((-1, 0, 0)), z1 - z0)


def slab(draft: Draft, face: Face, u: tuple[float, float], y: tuple[float, float], d: tuple[float, float], name: str, paint: float = 0.0, shift: float = 0.0, skip: str = '') -> None:
    p = face.at
    sides: dict[str, list[Vector]] = {
        'f': [p(u[0], y[0], d[1]), p(u[1], y[0], d[1]), p(u[1], y[1], d[1]), p(u[0], y[1], d[1])],
        't': [p(u[0], y[1], d[1]), p(u[1], y[1], d[1]), p(u[1], y[1], d[0]), p(u[0], y[1], d[0])],
        'b': [p(u[0], y[0], d[0]), p(u[1], y[0], d[0]), p(u[1], y[0], d[1]), p(u[0], y[0], d[1])],
        'l': [p(u[0], y[0], d[0]), p(u[0], y[0], d[1]), p(u[0], y[1], d[1]), p(u[0], y[1], d[0])],
        'r': [p(u[1], y[0], d[1]), p(u[1], y[0], d[0]), p(u[1], y[1], d[0]), p(u[1], y[1], d[1])],
        'k': [p(u[1], y[0], d[0]), p(u[0], y[0], d[0]), p(u[0], y[1], d[0]), p(u[1], y[1], d[0])],
    }
    for key, corners in sides.items():
        if key not in skip:
            draft.strip(corners, name, paint, shift + 1.37 * ord(key))


def beam(draft: Draft, start: Vector, end: Vector, width: float, height: float, name: str, shift: float = 0.0, caps: bool = False) -> None:
    axis = (end - start).normalized()
    side = axis.cross(UP)
    side = side.normalized() if side.length > 0.1 else Vector((1, 0, 0))
    lift = side.cross(axis).normalized()
    s, h = side * width / 2, lift * height / 2
    ring = [-s - h, s - h, s + h, -s + h]
    for i in range(4):
        a, b = ring[i], ring[(i + 1) % 4]
        draft.strip([start + b, start + a, end + a, end + b], name, 0.0, shift + i * 0.7)
    if caps:
        draft.strip([start + p for p in ring], name, 0.0, shift)
        draft.strip([end + p for p in reversed(ring)], name, 0.0, shift)


def rod(draft: Draft, start: Vector, end: Vector, radius: float, name: str, sides: int = 3, shift: float = 0.0) -> None:
    axis = (end - start).normalized()
    side = axis.orthogonal().normalized()
    other = axis.cross(side)
    ring = [side * math.cos(math.tau * i / sides) + other * math.sin(math.tau * i / sides) for i in range(sides)]
    region = STRIPS[name]
    length = (end - start).length
    for i in range(sides):
        a, b = ring[i], ring[(i + 1) % sides]
        low, high = region.height * (0.15 + 0.7 * i / sides), region.height * (0.15 + 0.7 * (i + 1) / sides)
        uvs = [region.uv(shift, low), region.uv(shift, high), region.uv(shift + length, high), region.uv(shift + length, low)]
        draft.polygon([start + a * radius, start + b * radius, end + b * radius, end + a * radius], uvs, 0.0, 0.0, [a, b, b, a])


@dataclass(frozen=True)
class Hole:
    outline: Outline

    @property
    def rect(self) -> Rect:
        us = [p[0] for p in self.outline]
        ys = [p[1] for p in self.outline]
        return min(us), max(us), min(ys), max(ys)


def rect_hole(u0: float, u1: float, y0: float, y1: float) -> Hole:
    return Hole(((u0, y0), (u1, y0), (u1, y1), (u0, y1)))


def arch_points(u0: float, u1: float, spring: float, steps: int) -> list[tuple[float, float]]:
    middle, radius = (u0 + u1) / 2, (u1 - u0) / 2
    return [(middle + radius * math.cos(math.pi * i / steps), spring + radius * math.sin(math.pi * i / steps)) for i in range(steps + 1)]


def arch_hole(u0: float, u1: float, y0: float, spring: float, steps: int = 8) -> Hole:
    return Hole(((u0, y0), (u1, y0), *arch_points(u0, u1, spring, steps)))


def inside(point: Spot, outline: Outline) -> bool:
    x, y = point
    hit = False
    for (x0, y0), (x1, y1) in zip(outline, (*outline[1:], outline[0])):
        if (y0 > y) != (y1 > y) and x < (x1 - x0) * (y - y0) / (y1 - y0) + x0:
            hit = not hit
    return hit


@dataclass
class Skin:
    knots: list[float]
    places: list[float]
    stone: bool
    paint: float
    stone_shift: float

    def s(self, u: float) -> float:
        if u <= self.knots[0]:
            return self.places[0] + u - self.knots[0]
        if u >= self.knots[-1]:
            return self.places[-1] + u - self.knots[-1]
        return float(np.interp(u, self.knots, self.places))

    def uv(self, u: float, y: float) -> Uv:
        return self.uv_at(self.s(u), y)

    def uv_at(self, s: float, y: float) -> Uv:
        fold = abs(y)
        fold = 2 * SHEET_TOP - fold if fold > SHEET_TOP else fold
        return s / SHEET_WIDTH, (WALL.y + 2 + fold * WALL.ppm) / ATLAS

    def stone_uv(self, u: float, y: float) -> Uv:
        return (self.stone_shift + self.s(u)) / STONE.width, (STONE.y + 1 + (y + FOUNDATION) * (STONE.h - 2) / FOUNDATION) / ATLAS


def choose_skin(columns: list[float], length: float, stone: bool, paint: float, rng: np.random.Generator) -> Skin:
    shift = float(rng.uniform(0, STONE.width))
    if not columns:
        start = float(rng.uniform(CLEAN_SPAN[0], max(CLEAN_SPAN[0] + 0.05, CLEAN_SPAN[1] - length)))
        return Skin([0.0], [start], stone, paint, shift)
    count = len(columns)
    best: tuple[float, tuple[float, ...]] | None = None
    for picks in itertools.combinations(STAIN_COLUMNS, min(count, len(STAIN_COLUMNS))):
        cost = sum(abs(math.log((b - a) / max(d - c, 0.2))) for a, b, c, d in zip(picks[:-1], picks[1:], columns[:-1], columns[1:]))
        cost += float(rng.uniform(0, 0.25))
        if best is None or cost < best[0]:
            best = (cost, picks)
    places = list(best[1]) if best else [STAIN_COLUMNS[0]]
    return Skin(list(columns[: len(places)]), places, stone, paint, shift)


def wall_pieces(outline: Outline, holes: list[Hole], covers: list[Rect], lines: list[tuple[Spot, Spot]], extra: list[Spot]) -> list[tuple[Spot, ...]]:
    points: list[Vector] = []
    edges: list[tuple[int, int]] = []

    def loop(ring: Outline) -> None:
        base = len(points)
        points.extend(Vector(p) for p in ring)
        edges.extend((base + i, base + (i + 1) % len(ring)) for i in range(len(ring)))

    bottom, top = min(y for _, y in outline), max(y for _, y in outline)
    left, right = min(u for u, _ in outline), max(u for u, _ in outline)
    loop(outline)
    for hole in holes:
        loop(hole.outline)
    for u0, u1, y0, y1 in covers:
        a, b = max(u0, left), min(u1, right)
        c, d = max(y0, bottom), min(y1, top)
        if b - a > 1e-3 and d - c > 1e-3:
            loop(((a, c), (b, c), (b, d), (a, d)))
    for start, end in lines:
        points.extend((Vector(start), Vector(end)))
        edges.append((len(points) - 2, len(points) - 1))
    points.extend(Vector(p) for p in extra)
    verts, _, faces, _, _, _ = delaunay_2d_cdt(points, edges, [], 0, 1e-4)
    out: list[tuple[Spot, ...]] = []
    for face in faces:
        corners = tuple((verts[i].x, verts[i].y) for i in face)
        middle = (sum(c[0] for c in corners) / len(corners), sum(c[1] for c in corners) / len(corners))
        hidden = any(inside(middle, h.outline) for h in holes) or any(c[0] < middle[0] < c[1] and c[2] < middle[1] < c[3] for c in covers)
        if inside(middle, outline) and not hidden:
            turn = (corners[1][0] - corners[0][0]) * (corners[2][1] - corners[0][1]) - (corners[1][1] - corners[0][1]) * (corners[2][0] - corners[0][0])
            out.append(corners if turn > 0 else corners[::-1])
    return out


def cover_wall(draft: Draft, face: Face, outline: Outline, holes: list[Hole], covers: list[Rect], skin: Skin) -> None:
    lines: list[tuple[Spot, Spot]] = []
    bottom, top = min(y for _, y in outline), max(y for _, y in outline)
    left, right = min(u for u, _ in outline), max(u for u, _ in outline)
    if bottom < 0.0 < top:
        lines.append(((left, 0.0), (right, 0.0)))
    if top > SHEET_TOP:
        lines.append(((left, SHEET_TOP), (right, SHEET_TOP)))
    rects = [hole.rect for hole in holes]
    for knot in skin.knots:
        if not left + 0.05 < knot < right - 0.05 or len(skin.knots) < 2:
            continue
        blocks = sorted((r[2], r[3]) for r in rects if r[0] - 0.02 < knot < r[1] + 0.02)
        y = bottom
        limit = roof_height(outline, knot)
        for low, high in blocks:
            if low - 0.06 > y + 0.05:
                lines.append(((knot, y), (knot, low - 0.05)))
            y = high + 0.08
        if limit > y + 0.05:
            lines.append(((knot, y), (knot, limit)))
    extra: list[Spot] = []
    for y in np.arange(bottom + STEINER * 0.6, top - 0.4, STEINER):
        for u in np.arange(left + STEINER * 0.5, right - 0.3, STEINER):
            near = any(r[0] - STEINER_CLEAR < u < r[1] + STEINER_CLEAR and r[2] - STEINER_CLEAR < y < r[3] + STEINER_CLEAR for r in (*rects, *covers))
            if not near and inside((float(u), float(y)), outline) and y < roof_height(outline, float(u)) - 0.3:
                extra.append((float(u), float(y)))
    for piece in wall_pieces(outline, holes, covers, lines, extra):
        below = skin.stone and sum(y for _, y in piece) < 0.0
        uvs = [skin.stone_uv(u, y) if below else skin.uv(u, y) for u, y in piece]
        draft.polygon([face.at(u, y) for u, y in piece], uvs, 0.0 if below else skin.paint, 0.0, [face.out] * len(piece))


def roof_height(outline: Outline, u: float) -> float:
    best = -1e9
    for (x0, y0), (x1, y1) in zip(outline, (*outline[1:], outline[0])):
        if min(x0, x1) - 1e-6 <= u <= max(x0, x1) + 1e-6 and abs(x1 - x0) > 1e-6:
            best = max(best, y0 + (y1 - y0) * (u - x0) / (x1 - x0))
    return best


@dataclass(frozen=True)
class Slope:
    left: Vector
    right: Vector
    rise: Vector
    reach: float
    hip_left: bool
    hip_right: bool

    @property
    def along(self) -> Vector:
        return (self.right - self.left).normalized()

    @property
    def width(self) -> float:
        return (self.right - self.left).length

    @property
    def normal(self) -> Vector:
        return self.along.cross(self.rise).normalized()

    def limit(self, x: float) -> float:
        flat = math.hypot(self.rise.x, self.rise.z)
        top = self.reach
        if self.hip_left:
            top = min(top, x / flat)
        if self.hip_right:
            top = min(top, (self.width - x) / flat)
        return top


def lay_tiles(draft: Draft, slope: Slope, rng: np.random.Generator, ends: bool = True) -> None:
    columns = max(2, round(slope.width / TILE_PITCH))
    pitch = slope.width / columns
    shift = int(rng.integers(0, max(1, 72 - columns)))
    shape = tile_points()
    normals = profile_normals(shape, True)
    along, up, out = slope.along, slope.rise, slope.normal
    slide = rng.uniform(-0.035, 0.035, columns)
    lift = rng.uniform(-0.007, 0.007, columns)

    def lane(c: int, k: int) -> tuple[Vector, Vector, Vector, Uv, Uv]:
        x = (c + shape[k][0] / TILE_PITCH) * pitch
        crest = 0 < k < 4
        low = 0.045 + (slide[c] if crest else 0.028)
        high = max(low, slope.limit(min(x, slope.width)))
        z = shape[k][1] + (lift[c] if crest else 0.0)
        base = slope.left + along * x + out * z
        n = (along * normals[k][0] + out * normals[k][1]).normalized()
        s = (shift + c) * TILE_PITCH + shape[k][0]
        return base + up * low, base + up * high, n, ROOF.uv(s, low), ROOF.uv(s, min(high, ROOF.height - 0.01))

    clay = CLAY.uv(0.4, 0.3)
    for c in range(columns):
        lanes = [lane(c, k) for k in range(5)]
        for a, b in zip(lanes[:-1], lanes[1:]):
            draft.polygon([a[0], b[0], b[1], a[1]], [a[3], b[3], b[4], a[4]], 0.0, 0.0, [a[2], b[2], b[2], a[2]])
        if not ends:
            continue
        front = [entry[0] for entry in reversed(lanes)]
        span = 0.12
        draft.polygon(front, [(clay[0] + (i - 2) * 0.004, clay[1] + (0.0 if i in (0, 4) else span * 0.05)) for i in range(5)], 0.0)
    eave = [slope.left - out * UNDER + up * 0.03, slope.right - out * UNDER + up * 0.03, slope.right + out * 0.02 + up * 0.055, slope.left + out * 0.02 + up * 0.055]
    draft.strip(eave, 'timber', 0.0, float(rng.uniform(0, 20)))


def lay_soffit(draft: Draft, slope: Slope, over: float, verge: float, rng: np.random.Generator) -> None:
    out, up, along = slope.normal, slope.rise, slope.along
    drop = -out * UNDER
    depth = over / math.hypot(up.x, up.z) + 0.06
    region = STRIPS['soffit']
    shift = float(rng.uniform(0, 20))
    band = min(depth, region.height - 0.02)
    low, high = slope.left + drop + up * 0.03, slope.right + drop + up * 0.03
    draft.polygon(
        [high, low, low + up * depth, high + up * depth],
        [region.uv(shift + slope.width, 0.01), region.uv(shift, 0.01), region.uv(shift, band), region.uv(shift + slope.width, band)], 0.0,
    )
    for hip, corner, sign in ((slope.hip_left, slope.left, 1.0), (slope.hip_right, slope.right, -1.0)):
        if hip or verge <= 0.0:
            continue
        a = corner + drop + up * 0.03
        b = corner + drop + up * slope.reach
        inward = along * sign * (verge + 0.05)
        under = [a, b, b + inward, a + inward] if sign < 0 else [a, a + inward, b + inward, b]
        under.reverse()
        draft.strip(under, 'soffit', 0.0, shift, 0.4)
        rim = [b, a, a + out * (UNDER + 0.012), b + out * (UNDER + 0.012)]
        if sign < 0:
            rim = [a, b, b + out * (UNDER + 0.012), a + out * (UNDER + 0.012)]
        draft.strip(rim, 'pale', 0.0, shift + 3.0, 0.5)


def lay_ridge(draft: Draft, start: Vector, end: Vector, rng: np.random.Generator, pieces: int = 1, base: float = 0.035) -> None:
    axis = (end - start).normalized()
    side = axis.cross(UP).normalized()
    lift = side.cross(axis).normalized()
    points = ridge_points()
    normals = profile_normals(points, False)
    region = STRIPS['ridge']
    shift = float(rng.uniform(0, 20))
    length = (end - start).length
    middle = region.height / 2
    sag = [0.0, *[float(rng.uniform(-0.022, 0.012)) for _ in range(pieces - 1)], 0.0]
    rings: list[list[Vector]] = []
    for i in range(pieces + 1):
        center = start.lerp(end, i / pieces) + UP * (sag[i] + base)
        rings.append([center - side * x + lift * z for x, z in points])
    tilt = [(-side * n[0] + lift * n[1]).normalized() for n in normals]
    for i in range(pieces):
        s0, s1 = shift + length * i / pieces, shift + length * (i + 1) / pieces
        for k in range(len(points) - 1):
            v0, v1 = middle + points[k][0], middle + points[k + 1][0]
            v0, v1 = max(v0, 0.012), min(v1, region.height - 0.012)
            draft.polygon([rings[i][k], rings[i + 1][k], rings[i + 1][k + 1], rings[i][k + 1]], [region.uv(s0, v0), region.uv(s1, v0), region.uv(s1, v1), region.uv(s0, v1)], 0.0, 0.0, [tilt[k], tilt[k], tilt[k + 1], tilt[k + 1]])
    clay = CLAY.uv(1.0, 0.4)
    for ring, back in ((rings[0], True), (rings[-1], False)):
        order = ring if not back else ring[::-1]
        draft.polygon(order, [(clay[0] + 0.003 * i, clay[1] + 0.004 * (i % 3)) for i in range(len(order))], 0.0)

