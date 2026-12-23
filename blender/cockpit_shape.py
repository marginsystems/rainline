from __future__ import annotations

from dataclasses import dataclass, field
from typing import Sequence

import numpy as np
from numpy.typing import NDArray

Floats = NDArray[np.float64]
Ints = NDArray[np.int64]
Vec = Sequence[float]

NONE = -1
TINY = 1e-12


@dataclass
class Shape:
    points: Floats
    faces: Ints
    uv: Floats


@dataclass
class Piece:
    part: str
    material: str
    shape: Shape
    sharp: float = 40.0
    extra: dict[str, Floats] = field(default_factory=dict)


class Kit:
    def __init__(self) -> None:
        self.pieces: list[Piece] = []

    def add(self, part: str, material: str, *shapes: Shape, sharp: float = 40.0) -> None:
        self.pieces.append(Piece(part, material, join(*shapes), sharp))


def unit(v: Floats) -> Floats:
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), TINY)


def ease(a: float, b: float, x: float | Floats) -> Floats:
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def join(*shapes: Shape) -> Shape:
    if len(shapes) == 1:
        return shapes[0]
    at, points, faces, uv = 0, [], [], []
    for shape in shapes:
        points.append(shape.points)
        faces.append(np.where(shape.faces == NONE, NONE, shape.faces + at))
        uv.append(shape.uv)
        at += len(shape.points)
    return Shape(np.concatenate(points), np.concatenate(faces), np.concatenate(uv))


def moved(shape: Shape, turn: Floats | None = None, to: Vec = (0, 0, 0), scale: float | Vec = 1.0) -> Shape:
    size = np.broadcast_to(np.asarray(scale, float), 3)
    points = shape.points * size
    if turn is not None:
        points = points @ np.asarray(turn).T
    faces, uv = shape.faces, shape.uv
    if np.prod(size) < 0:
        faces, uv = flipped(faces, uv)
    return Shape(points + np.asarray(to, float), faces, uv)


def flipped(faces: Ints, uv: Floats) -> tuple[Ints, Floats]:
    quads = faces[:, 3] != NONE
    order = np.where(quads[:, None], np.array([3, 2, 1, 0]), np.array([2, 1, 0, 3]))
    return np.take_along_axis(faces, order, 1), np.take_along_axis(uv, order[..., None], 1)


def turned(shape: Shape) -> Shape:
    faces, uv = flipped(shape.faces, shape.uv)
    return Shape(shape.points, faces, uv)


def mirrored(shape: Shape, about: float = 0.0) -> Shape:
    return moved(shape, None, (2 * about, 0, 0), (-1, 1, 1))


def spin(axis: Vec, angle: float) -> Floats:
    x, y, z = unit(np.asarray(axis, float))
    c, s = np.cos(angle), np.sin(angle)
    k = 1 - c
    return np.array([
        [c + x * x * k, x * y * k - z * s, x * z * k + y * s],
        [y * x * k + z * s, c + y * y * k, y * z * k - x * s],
        [z * x * k - y * s, z * y * k + x * s, c + z * z * k],
    ])


def frame(right: Vec, up: Vec) -> Floats:
    x = unit(np.asarray(right, float))
    out = unit(np.cross(x, np.asarray(up, float)))
    return np.stack([x, np.cross(out, x), out], 1)


def lengths(points: Floats, axis: int) -> Floats:
    step = np.linalg.norm(np.diff(points, axis=axis), axis=-1)
    pad = [(0, 0), (0, 0)]
    pad[axis] = (1, 0)
    return np.pad(np.cumsum(step, axis=axis), pad)


def grid(points: Floats, close: bool = False, flip: bool = False) -> Shape:
    if close:
        points = np.concatenate([points, points[:, :1]], 1)
    rows, cols = points.shape[:2]
    across, along = lengths(points, 1), lengths(points, 0).mean(1, keepdims=True) * np.ones((1, cols))
    across = across - across[:, -1:] / 2
    at = np.arange(rows * cols).reshape(rows, cols)
    faces = np.stack([at[:-1, :-1], at[:-1, 1:], at[1:, 1:], at[1:, :-1]], -1).reshape(-1, 4)
    flat = np.stack([across, along], -1).reshape(-1, 2)
    uv = flat[faces]
    if flip:
        faces, uv = flipped(faces, uv)
    return Shape(points.reshape(-1, 3), faces, uv)


def fan(ring: Floats, middle: Floats | None = None, flip: bool = False, rings: int = 1) -> Shape:
    centre = ring.mean(0) if middle is None else np.asarray(middle, float)
    shares = np.linspace(1, 0, rings + 1)[:-1]
    points = np.concatenate([centre + (ring - centre) * s for s in shares] + [centre[None]])
    count = len(ring)
    normal = unit(np.cross(ring - centre, np.roll(ring, -1, 0) - centre).sum(0))
    side = unit(np.cross(normal, [0, 0, 1.0]) if abs(normal[2]) < 0.9 else np.cross(normal, [0, 1.0, 0]))
    other = np.cross(normal, side)
    flat = np.stack([(points - centre) @ side, (points - centre) @ other], -1)
    here = np.arange(count)
    there = np.roll(here, -1)
    faces = [np.stack([here + r * count, there + r * count, there + (r + 1) * count, here + (r + 1) * count], -1) for r in range(rings - 1)]
    last = (rings - 1) * count
    faces.append(np.stack([here + last, there + last, np.full(count, rings * count), np.full(count, NONE)], -1))
    made = np.concatenate(faces)
    uv = flat[np.where(made == NONE, 0, made)]
    if flip:
        made, uv = flipped(made, uv)
    return Shape(points, made, uv)


def spline(points: Sequence[Vec] | Floats, count: int, closed: bool = False) -> Floats:
    p = np.asarray(points, float)
    p = np.concatenate([p[-1:], p, p[:2]]) if closed else np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    fine = []
    for i in range(1, len(p) - 2):
        a, b, c, d = p[i - 1], p[i], p[i + 1], p[i + 2]
        knots = np.cumsum([0.0] + [max(np.linalg.norm(q - r), 1e-6) ** 0.5 for q, r in ((b, a), (c, b), (d, c))])
        t0, t1, t2, t3 = knots
        t = np.linspace(t1, t2, 24, endpoint=False)[:, None]
        a1, a2, a3 = (t1 - t) / (t1 - t0) * a + (t - t0) / (t1 - t0) * b, (t2 - t) / (t2 - t1) * b + (t - t1) / (t2 - t1) * c, (t3 - t) / (t3 - t2) * c + (t - t2) / (t3 - t2) * d
        b1, b2 = (t2 - t) / (t2 - t0) * a1 + (t - t0) / (t2 - t0) * a2, (t3 - t) / (t3 - t1) * a2 + (t - t1) / (t3 - t1) * a3
        fine.append((t2 - t) / (t2 - t1) * b1 + (t - t1) / (t2 - t1) * b2)
    line = np.concatenate([*fine, p[-2:-1]])
    return resampled(line, count + 1)[:-1] if closed else resampled(line, count)


def resampled(line: Floats, count: int) -> Floats:
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    at = np.linspace(0, far[-1], count)
    return np.stack([np.interp(at, far, line[:, k]) for k in range(line.shape[1])], -1)


def tangents(path: Floats, closed: bool = False) -> Floats:
    if closed:
        return unit(np.roll(path, -1, 0) - np.roll(path, 1, 0))
    return unit(np.gradient(path, axis=0))


def sweep(path: Floats, profile: Floats, up: Vec | Floats, scale: Floats | None = None, closed: bool = False, ring: bool = True, caps: bool = True) -> Shape:
    way = tangents(path, closed)
    ups = np.broadcast_to(np.asarray(up, float), path.shape)
    side = unit(np.cross(way, ups))
    rise = np.cross(side, way)
    size = np.ones((len(path), 1)) if scale is None else np.asarray(scale, float).reshape(len(path), -1)
    wide, tall = size[:, :1], size[:, -1:]
    points = path[:, None] + side[:, None] * (profile[None, :, :1] * wide[:, None]) + rise[:, None] * (profile[None, :, 1:] * tall[:, None])
    if closed:
        points = np.concatenate([points, points[:1]])
    body = grid(points, ring, flip=True)
    if closed or not ring or not caps:
        return body
    return join(body, fan(points[0]), fan(points[-1], flip=True))


def oval(wide: float, tall: float, count: int, power: float = 2.0) -> Floats:
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    return np.stack([wide * np.sign(c) * np.abs(c) ** (2 / power), tall * np.sign(s) * np.abs(s) ** (2 / power)], -1)


def area(outline: Floats) -> float:
    after = np.roll(outline, -1, 0)
    return float((outline[:, 0] * after[:, 1] - outline[:, 1] * after[:, 0]).sum() / 2)


def rounded(outline: Floats, radius: float, steps: int = 5) -> Floats:
    out = []
    count = len(outline)
    for i in range(count):
        here, before, after = outline[i], outline[i - 1], outline[(i + 1) % count]
        a, b = unit(before - here), unit(after - here)
        half = np.arccos(np.clip(a @ b, -1, 1)) / 2
        cut = min(radius / np.tan(half), 0.49 * np.linalg.norm(before - here), 0.49 * np.linalg.norm(after - here))
        real = cut * np.tan(half)
        centre = here + unit(a + b) * real / np.sin(half)
        start, stop = here + a * cut - centre, here + b * cut - centre
        turn = np.arctan2(start[0] * stop[1] - start[1] * stop[0], start @ stop)
        for k in np.linspace(0, turn, steps + 1):
            c, s = np.cos(k), np.sin(k)
            out.append(centre + [start[0] * c - start[1] * s, start[0] * s + start[1] * c])
    return np.array(out)


def plate(outline: Floats, thick: float, bevel: float, steps: int = 3, back: bool = True, rings: int = 1) -> Shape:
    middle = outline.mean(0)
    way = unit(np.roll(outline, -1, 0) - np.roll(outline, 1, 0))
    if area(outline) < 0:
        outline, way = outline[::-1], -way[::-1]
    inward = np.stack([-way[:, 1], way[:, 0]], -1)
    turns = np.linspace(0, np.pi / 2, steps + 1)
    rows = [np.c_[outline, np.zeros(len(outline))]] + [np.c_[outline + inward * bevel * (1 - np.cos(q)), np.full(len(outline), thick - bevel + bevel * np.sin(q))] for q in turns]
    stack = np.stack(rows)
    shapes = [grid(stack, True), fan(stack[-1], rings=rings)]
    if back:
        shapes.append(fan(stack[0], flip=True))
    return join(*shapes)


def lathe(profile: Sequence[Vec] | Floats, count: int, turn: Floats | None = None, to: Vec = (0, 0, 0), span: float = 2 * np.pi) -> Shape:
    p = np.asarray(profile, float)
    whole = abs(span - 2 * np.pi) < 1e-9
    a = np.linspace(0, span, count, endpoint=not whole)
    points = np.stack([p[:, None, 0] * np.cos(a), p[:, None, 0] * np.sin(a), np.repeat(p[:, None, 1], len(a), 1)], -1)
    return moved(grid(points, whole), turn, to)


def block(size: Vec, radius: float, steps: int = 3) -> Shape:
    half = np.asarray(size, float) / 2
    radius = min(radius, float(half.min()) * 0.999)
    bend = np.tan(np.linspace(-np.pi / 4, 0, steps + 1))
    shapes = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        lines = []
        for k in (u, v):
            inner = half[k] - radius
            low = -inner + bend * radius
            lines.append(np.unique(np.round(np.concatenate([low, -low[::-1]]), 9)))
        a, b = np.meshgrid(*lines, indexing='xy')
        for sign in (-1, 1):
            points = np.zeros((*a.shape, 3))
            points[..., u], points[..., v], points[..., axis] = a, b, sign * half[axis]
            core = np.clip(points, -(half - radius), half - radius)
            points = core + unit(points - core) * radius
            shapes.append(grid(points, flip=sign < 0))
    return join(*shapes)


def ribbon(path: Floats, normal: Floats, wide: float, lift: float, tile: float, closed: bool = False, shift: float = 0.0) -> Shape:
    way = tangents(path, closed)
    n = unit(np.broadcast_to(np.asarray(normal, float), path.shape))
    side = unit(np.cross(way, n))
    at = path + n * lift + side * shift
    points = np.stack([at - side * wide / 2, at, at + side * wide / 2], 1)
    if closed:
        points = np.concatenate([points, points[:1]])
    made = grid(points, flip=False)
    rows, cols = points.shape[:2]
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points[:, 1], axis=0), axis=1))]) / tile
    if closed:
        far *= np.round(far[-1]) / far[-1]
    flat = np.stack([np.repeat(far[:, None], cols, 1), np.repeat(np.linspace(0, 1, cols)[None], rows, 0)], -1).reshape(-1, 2)
    return Shape(made.points, made.faces, flat[made.faces])


def halves(corners: list[Floats], far: list[float]) -> tuple[list[Floats], list[Floats]]:
    outside, inside = [], []
    for i, here in enumerate(corners):
        after, a, b = corners[(i + 1) % len(corners)], far[i], far[(i + 1) % len(corners)]
        (inside if a > 0 else outside).append(here)
        if (a > 0) != (b > 0):
            cut = here + (after - here) * (a / (a - b))
            outside.append(cut)
            inside.append(cut)
    return outside, inside


def pierced(shape: Shape, turn: Floats, at: Vec, outline: Floats, deep: float = 0.06) -> Shape:
    faces, uv = triangles(shape)
    corners = np.concatenate([shape.points[faces], uv], -1)
    local = (corners[..., :3] - np.asarray(at, float)) @ turn
    way = np.roll(outline, -1, 0) - outline
    inward = unit(np.stack([-way[:, 1], way[:, 0]], -1))
    far = np.stack([(local[..., :2] - start) @ n for start, n in zip(outline, inward)], -1)
    apart = (far <= 0).all(1).any(1) | (np.abs(local[..., 2]) > deep).all(1)
    kept = [corners[apart]]
    for triangle in corners[~apart]:
        piece = list(triangle)
        for start, n in zip(outline, inward):
            if len(piece) < 3:
                break
            outer, piece = halves(piece, [float(((c[:3] - np.asarray(at, float)) @ turn)[:2] @ n - start @ n) for c in piece])
            if len(outer) >= 3:
                kept.append(np.stack([np.stack([outer[0], outer[i], outer[i + 1]]) for i in range(1, len(outer) - 1)]))
    whole = np.concatenate(kept)
    count = len(whole)
    made = np.c_[np.arange(count * 3).reshape(count, 3), np.full(count, NONE)]
    return Shape(whole[..., :3].reshape(-1, 3), made, np.concatenate([whole[..., 3:], whole[:, :1, 3:]], 1))


def normals(points: Floats) -> Floats:
    return unit(np.cross(np.gradient(points, axis=1), np.gradient(points, axis=0)))


def triangles(shape: Shape) -> tuple[Ints, Floats]:
    quads = shape.faces[:, 3] != NONE
    first, second = shape.faces[:, :3], shape.faces[quads][:, [0, 2, 3]]
    return np.concatenate([first, second]), np.concatenate([shape.uv[:, :3], shape.uv[quads][:, [0, 2, 3]]])
