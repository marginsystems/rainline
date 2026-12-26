from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np

Triple = tuple[float, float, float]
Pair = tuple[float, float]

CREASE = math.radians(33)
WELD = 1e5
LEAST = 1e-10


@dataclass
class Sheet:
    v: np.ndarray
    t: np.ndarray


def spaced(start: float, end: float, count: int, nose: bool = False) -> list[float]:
    if nose:
        return [start + (end - start) * (1 - math.cos(math.pi / 2 * i / (count - 1))) for i in range(count)]
    return [start + (end - start) * i / (count - 1) for i in range(count)]


def turned(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
    return float((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))


def ears(flat: np.ndarray) -> list[tuple[int, int, int]]:
    order = list(range(len(flat)))
    if sum(flat[i - 1][0] * flat[i][1] - flat[i][0] * flat[i - 1][1] for i in order) < 0:
        order.reverse()
    made = []
    while len(order) > 3:
        best, found = None, -1
        for i in range(len(order)):
            a, b, c = order[i - 1], order[i], order[(i + 1) % len(order)]
            corner = turned(flat[a], flat[b], flat[c])
            if corner < -1e-12:
                continue
            others = (flat[k] for k in order if k not in (a, b, c))
            if any(min(turned(flat[a], flat[b], p), turned(flat[b], flat[c], p), turned(flat[c], flat[a], p)) > 1e-12 for p in others):
                continue
            sides = [math.dist(flat[p], flat[q]) for p, q in ((a, b), (b, c), (c, a))]
            shape = corner / max(max(sides) ** 2, 1e-18)
            if best is None or shape > best:
                best, found = shape, i
        if found < 0:
            found = 0
        made.append((order[found - 1], order[found], order[(found + 1) % len(order)]))
        order.pop(found)
    made.append((order[0], order[1], order[2]))
    return made


def cap(points: np.ndarray) -> list[tuple[int, int, int]]:
    after = np.roll(points, -1, axis=0)
    normal = np.sum(np.cross(points, after), axis=0)
    drop = int(np.argmax(np.abs(normal)))
    keep = [axis for axis in range(3) if axis != drop]
    return ears(points[:, keep])


def volume(points: np.ndarray, corners: np.ndarray) -> float:
    middle = points.mean(axis=0)
    a, b, c = (points[corners[:, k]] - middle for k in range(3))
    return float(np.sum(a * np.cross(b, c)) / 6)


def loft(sections: Sequence[Sequence[Triple]], first: bool = True, last: bool = True, inside: bool = False, wrap: bool = False) -> Sheet:
    rows = np.array(sections, dtype=np.float64)
    count, around = rows.shape[:2]
    points, sides = rows.reshape(-1, 3), []
    for i in range(count if wrap else count - 1):
        here, there = i * around, ((i + 1) % count) * around
        for j in range(around):
            k = (j + 1) % around
            a, b, c, d = here + j, here + k, there + k, there + j
            if np.linalg.norm(points[a] - points[c]) <= np.linalg.norm(points[b] - points[d]):
                sides += [(a, b, c), (a, c, d)]
            else:
                sides += [(a, b, d), (b, c, d)]
    ends = []
    if not wrap:
        near = [(a, b, c) for a, b, c in cap(rows[0])]
        far = [(a, b, c) for a, b, c in cap(rows[-1])]
        ends = [matched(near, sides, 0, around), [(a + start, b + start, c + start) for start in [(count - 1) * around] for a, b, c in matched(far, [(p - start, q - start, r - start) for p, q, r in sides[-2 * around:]], 0, around)]]
    whole = np.array(sides + (ends[0] + ends[1] if ends else []), dtype=np.int64)
    flip = (volume(points, whole) < 0) != inside
    kept = np.array(sides + (ends[0] if ends and first else []) + (ends[1] if ends and last else []), dtype=np.int64)
    return Sheet(points, kept[:, [0, 2, 1]] if flip else kept)


def matched(caps: list[tuple[int, int, int]], sides: Sequence[tuple[int, int, int]], low: int, around: int) -> list[tuple[int, int, int]]:
    walked = {(a, b) for side in sides for a, b in ((side[0], side[1]), (side[1], side[2]), (side[2], side[0])) if low <= a < low + around and low <= b < low + around}
    clash = sum((a, b) in walked for tri in caps for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])))
    right = sum((b, a) in walked for tri in caps for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])))
    return [(a, c, b) for a, b, c in caps] if clash > right else caps


def shaded(sheet: Sheet, crease: float = CREASE) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    _, first, back = np.unique(np.round(sheet.v * WELD).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    points, corners = sheet.v[first], back.reshape(-1)[sheet.t]
    a, b, c = (points[corners[:, k]] for k in range(3))
    flat = np.cross(b - a, c - a)
    size = np.linalg.norm(flat, axis=1)
    keep = size > LEAST
    corners, flat = corners[keep], flat[keep] / size[keep][:, None]
    held = points[corners]
    ahead, behind = np.roll(held, -1, axis=1) - held, np.roll(held, 1, axis=1) - held
    wide = np.arccos(np.clip(np.sum(ahead * behind, axis=2) / np.maximum(np.linalg.norm(ahead, axis=2) * np.linalg.norm(behind, axis=2), 1e-18), -1, 1)).reshape(-1)
    owner, face = corners.reshape(-1), np.repeat(np.arange(len(corners)), 3)
    order = np.argsort(owner, kind='stable')
    normals, limit = np.empty((len(owner), 3)), math.cos(crease)
    starts = np.flatnonzero(np.r_[True, np.diff(owner[order]) > 0, True])
    for low, high in zip(starts[:-1], starts[1:]):
        group = order[low:high]
        ways = flat[face[group]]
        normals[group] = ((ways @ ways.T > limit) * wide[group][None, :]) @ ways
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    keys = np.concatenate([owner[:, None], np.round(normals * 250).astype(np.int64)], axis=1)
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    return points[owner[first]], normals[first], back.reshape(-1, 3)


def chamfered(outline: Sequence[Pair], by: float) -> list[Pair]:
    made = []
    for i, here in enumerate(outline):
        for there in (outline[i - 1], outline[(i + 1) % len(outline)]):
            long = math.dist(here, there)
            share = min(by / long, 0.4)
            made.append((here[0] + (there[0] - here[0]) * share, here[1] + (there[1] - here[1]) * share))
    return made


def arced(outline: Sequence[Pair], radius: float, steps: int) -> list[Pair]:
    made, count = [], len(outline)
    for i, p in enumerate(outline):
        a, b = outline[i - 1], outline[(i + 1) % count]
        la, lb = math.dist(a, p), math.dist(b, p)
        u, v = ((a[0] - p[0]) / la, (a[1] - p[1]) / la), ((b[0] - p[0]) / lb, (b[1] - p[1]) / lb)
        half = math.acos(max(-1.0, min(1.0, u[0] * v[0] + u[1] * v[1]))) / 2
        back = min(radius / math.tan(half), la * 0.46, lb * 0.46)
        enter, leave = (p[0] + u[0] * back, p[1] + u[1] * back), (p[0] + v[0] * back, p[1] + v[1] * back)
        for k in range(steps + 1):
            t = k / steps
            weight = math.sin(half)
            w0, w1, w2 = (1 - t) ** 2, 2 * t * (1 - t) * weight, t * t
            total = w0 + w1 + w2
            made.append(((enter[0] * w0 + p[0] * w1 + leave[0] * w2) / total, (enter[1] * w0 + p[1] * w1 + leave[1] * w2) / total))
    return made


def shrunk(outline: Sequence[Pair], by: float) -> list[Pair]:
    flat = np.array(outline, dtype=float)
    after, before = np.roll(flat, -1, axis=0) - flat, flat - np.roll(flat, 1, axis=0)
    sign = math.copysign(1, float(np.sum(flat[:, 0] * np.roll(flat[:, 1], -1) - np.roll(flat[:, 0], -1) * flat[:, 1])))
    inward = lambda way: np.stack([-way[:, 1], way[:, 0]], axis=1) * sign / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
    lean = inward(after) + inward(before)
    size = np.linalg.norm(lean, axis=1, keepdims=True)
    reach = 2 / np.maximum(size, 1.1)
    return [tuple(point) for point in (flat + lean / np.maximum(size, 1e-9) * by * reach).tolist()]


def pushed(outline: Sequence[Pair], place: Callable[[float, float, float], Triple], near: float, far: float, soft: float = 0.0) -> Sheet:
    if soft <= 0:
        return loft([[place(x, y, depth) for x, y in outline] for depth in (near, far)])
    way, small = math.copysign(soft, far - near), shrunk(outline, soft)
    return loft([[place(x, y, depth) for x, y in shape] for shape, depth in ((small, near), (outline, near + way), (outline, far - way), (small, far))])


def frame(axis: Triple) -> tuple[np.ndarray, np.ndarray]:
    way = np.array(axis, dtype=float)
    side = np.cross(way, (0.0, 1.0, 0.0) if abs(way[1]) < 0.9 else (1.0, 0.0, 0.0))
    side /= np.linalg.norm(side)
    return side, np.cross(way, side)


def turnings(profile: Sequence[Pair], at: Triple, axis: Triple, count: int, sweep: float = math.tau, start: float = 0.0) -> Sheet:
    side, up = frame(axis)
    origin, way, whole = np.array(at, dtype=float), np.array(axis, dtype=float), abs(sweep - math.tau) < 1e-6
    rows = []
    for i in range(count if whole else count + 1):
        turn = start + sweep * i / count
        out = side * math.cos(turn) + up * math.sin(turn)
        rows.append([tuple(origin + way * along + out * radius) for radius, along in profile])
    return loft(rows, wrap=whole)


def pole(a: Triple, b: Triple, radius: float, count: int, end: float | None = None) -> Sheet:
    run = np.subtract(b, a)
    long = float(np.linalg.norm(run))
    side, up = frame(tuple(run / long))
    ring = lambda at, size: [tuple(np.array(at) + (side * math.cos(math.tau * i / count) + up * math.sin(math.tau * i / count)) * size) for i in range(count)]
    return loft([ring(a, radius), ring(b, radius if end is None else end)])
