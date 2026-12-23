from __future__ import annotations
from collections.abc import Sequence
from math import cos, pi, sin
import numpy as np

Point = tuple[float, float, float]
Mesh = tuple[np.ndarray, np.ndarray, np.ndarray]
Profile = Sequence[Sequence[tuple[float, float]]]
TINY = 1e-12


def unit(ways: np.ndarray) -> np.ndarray:
    return ways / np.maximum(np.linalg.norm(ways, axis=-1, keepdims=True), TINY)


def ease(share: np.ndarray | float) -> np.ndarray:
    held = np.clip(share, 0, 1)
    return held * held * (3 - 2 * held)


def faced(points: np.ndarray, normals: np.ndarray, triangles: np.ndarray) -> Mesh:
    a, b, c = (points[triangles[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    kept = np.linalg.norm(across, axis=1) > 1e-11
    triangles, across = triangles[kept], across[kept]
    turned = np.einsum('ij,ij->i', across, normals[triangles].sum(1)) < 0
    triangles = triangles.copy()
    triangles[turned] = triangles[turned][:, ::-1]
    return points, normals, triangles


def sheet(points: np.ndarray, normals: np.ndarray, closed: bool = False) -> Mesh:
    rows, columns = points.shape[:2]
    index = np.arange(rows * columns).reshape(rows, columns)
    beside = np.roll(index, -1, 1) if closed else index[:, 1:]
    here = index if closed else index[:, :-1]
    a, b, c, d = here[:-1].ravel(), here[1:].ravel(), beside[1:].ravel(), beside[:-1].ravel()
    return faced(points.reshape(-1, 3), unit(normals.reshape(-1, 3)), np.vstack([np.c_[a, b, c], np.c_[a, c, d]]))


def drawn(points: np.ndarray, toward: Point | np.ndarray) -> Mesh:
    along, across = np.gradient(points, axis=0), np.gradient(points, axis=1)
    normals = np.cross(along, across)
    way = np.asarray(toward, float)
    return sheet(points, normals * np.where((normals * way).sum(-1, keepdims=True) < 0, -1, 1))


def joined(meshes: Sequence[Mesh]) -> Mesh:
    starts = np.cumsum([0, *(len(points) for points, _, _ in meshes)])
    return np.vstack([m[0] for m in meshes]), np.vstack([m[1] for m in meshes]), np.vstack([m[2] + start for m, start in zip(meshes, starts)])


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1, 1, 1])
    return mesh[0] * flip, mesh[1] * flip, mesh[2][:, ::-1]


def placed(mesh: Mesh, turn: np.ndarray, at: Point | np.ndarray) -> Mesh:
    return mesh[0] @ turn.T + np.asarray(at, float), mesh[1] @ turn.T, mesh[2]


def frame(axis: Point | np.ndarray, up: Point = (0, 1, 0)) -> np.ndarray:
    along = unit(np.asarray(axis, float))
    guide = np.asarray(up, float) if abs(along @ np.asarray(up, float)) < .95 else np.array([1., 0, 0])
    side = unit(np.cross(guide, along))
    return np.stack([side, np.cross(along, side), along], 1)


def curve(corners: Sequence[Point], steps: int) -> np.ndarray:
    held = np.asarray(corners, float)
    padded = np.vstack([2 * held[0] - held[1], held, 2 * held[-1] - held[-2]])
    gaps = np.maximum(np.linalg.norm(np.diff(padded, axis=0), axis=1), TINY) ** .5
    knots = np.r_[0, np.cumsum(gaps)]
    out = []
    for i in range(1, len(padded) - 2):
        p, t = padded[i - 1:i + 3], knots[i - 1:i + 3]
        for u in np.linspace(t[1], t[2], steps, endpoint=False):
            a = [(p[k] * (t[k + 1] - u) + p[k + 1] * (u - t[k])) / (t[k + 1] - t[k]) for k in range(3)]
            b = [(a[k] * (t[k + 2] - u) + a[k + 1] * (u - t[k])) / (t[k + 2] - t[k]) for k in range(2)]
            out.append((b[0] * (t[2] - u) + b[1] * (u - t[1])) / (t[2] - t[1]))
    return np.array([*out, held[-1]])


def carried(path: np.ndarray, start: Point = (0, 1, 0)) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    ways = unit(np.gradient(path, axis=0))
    side = np.empty_like(path)
    side[0] = frame(ways[0], start)[:, 0]
    for i in range(1, len(path)):
        side[i] = unit(side[i - 1] - ways[i] * (side[i - 1] @ ways[i]))
    return ways, side, np.cross(ways, side)


def tube(path: np.ndarray, radius: float | np.ndarray, sides: int = 14, caps: bool = True, squash: float = 1, start: Point = (0, 1, 0)) -> Mesh:
    ways, side, up = carried(path, start)
    wide = np.broadcast_to(np.asarray(radius, float), len(path))
    travel = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    slope = np.gradient(wide, np.maximum(travel, np.arange(len(path)) * 1e-9))
    turn = np.arange(sides) * 2 * pi / sides
    out = side[:, None] * np.cos(turn)[None, :, None] + up[:, None] * (np.sin(turn) * squash)[None, :, None]
    facing = side[:, None] * np.cos(turn)[None, :, None] + up[:, None] * (np.sin(turn) / max(squash, TINY))[None, :, None]
    parts = [sheet(path[:, None] + out * wide[:, None, None], unit(facing) - ways[:, None] * slope[:, None, None], closed=True)]
    if caps:
        for end, sign in ((0, -1), (-1, 1)):
            ring = path[end] + out[end] * wide[end]
            parts.append(faced(np.vstack([ring, path[end]]), np.broadcast_to(ways[end] * sign, (sides + 1, 3)).copy(), np.c_[np.arange(sides), np.roll(np.arange(sides), -1), np.full(sides, sides)]))
    return joined(parts)


def lathe(profile: Profile, at: Point | np.ndarray, axis: Point | np.ndarray, sides: int = 32, spin: float = 0) -> Mesh:
    turn = np.arange(sides) * 2 * pi / sides + spin
    ring = np.stack([np.cos(turn), np.sin(turn), np.zeros(sides)], 1)
    parts = []
    for line in profile:
        spots = np.asarray(line, float)
        ways = np.gradient(spots, axis=0) if len(spots) > 2 else np.repeat(spots[1:] - spots[:1], 2, 0)
        points = ring[None] * spots[:, 1, None, None] + np.array([0, 0, 1.]) * spots[:, 0, None, None]
        normals = ring[None] * ways[:, 0, None, None] - np.array([0, 0, 1.]) * ways[:, 1, None, None]
        parts.append(sheet(points, normals, closed=True))
    return placed(joined(parts), frame(axis), at)


def faceted(profile: Profile, at: Point | np.ndarray, axis: Point | np.ndarray, sides: int = 6, spin: float = 0) -> Mesh:
    points, _, triangles = lathe(profile, (0, 0, 0), (0, 0, 1), sides, spin)
    flat = points[triangles]
    face = np.repeat(unit(np.cross(flat[:, 1] - flat[:, 0], flat[:, 2] - flat[:, 0])), 3, 0)
    return placed((flat.reshape(-1, 3), face, np.arange(len(face)).reshape(-1, 3)), frame(axis), at)


def bolt(at: Point | np.ndarray, axis: Point | np.ndarray, size: float, spin: float = 0) -> Mesh:
    washer = lathe([[(0, size * 1.32), (size * .16, size * 1.32)], [(size * .16, size * 1.32), (size * .2, size * 1.2), (size * .2, size * .5)]], at, axis, 12)
    head = faceted([[(size * .2, size), (size * .84, size), (size, size * .84), (size, 0)]], at, axis, 6, spin)
    return joined([washer, head])


def block(size: Point, radius: float, at: Point | np.ndarray, turn: np.ndarray | None = None, rings: int = 2) -> Mesh:
    half = np.asarray(size, float) / 2
    inner = np.maximum(half - radius, 0)
    lean = np.tan(np.linspace(-1, 1, 2 * rings + 1) * pi / 4)
    parts = []
    for axis in range(3):
        for sign in (-1, 1):
            u, v = (axis + 1) % 3, (axis + 2) % 3
            grid = np.zeros((2 * rings + 2, 2 * rings + 2, 3))
            corner = np.zeros_like(grid)
            steps = np.r_[lean[:rings + 1], lean[rings:]]
            signs = np.r_[-np.ones(rings + 1), np.ones(rings + 1)]
            grid[..., axis], grid[..., u], grid[..., v] = sign, steps[:, None], steps[None]
            corner[..., axis], corner[..., u], corner[..., v] = sign * inner[axis], signs[:, None] * inner[u], signs[None] * inner[v]
            ways = unit(grid)
            parts.append(sheet(corner + ways * radius, ways))
    return placed(joined(parts), np.eye(3) if turn is None else turn, at)


def plate(outline: np.ndarray, thick: float, edge: float, at: Point | np.ndarray, turn: np.ndarray, rings: int = 3) -> Mesh:
    beside, before = np.roll(outline, -1, 0), np.roll(outline, 1, 0)
    ways = beside - before
    out = unit(np.c_[ways[:, 1], -ways[:, 0]])
    middle = outline.mean(0)
    out *= np.where(((outline - middle) * out).sum(1, keepdims=True) < 0, -1, 1)
    lean = np.linspace(0, pi / 2, rings)
    loops = [np.c_[outline, np.zeros(len(outline))]] + [np.c_[outline - out * edge * (1 - cos(a)), np.full(len(outline), thick - edge + edge * sin(a))] for a in lean]
    facing = [np.c_[out, np.zeros(len(out))]] + [np.c_[out * cos(a), np.full(len(out), sin(a))] for a in lean]
    wall = sheet(np.array(loops), np.array(facing), closed=True)
    count = len(outline)
    top = faced(np.vstack([loops[-1], [*middle, thick]]), np.tile([0., 0, 1], (count + 1, 1)), np.c_[np.arange(count), np.roll(np.arange(count), -1), np.full(count, count)])
    return placed(joined([wall, top]), turn, at)


def rounded(corners: Sequence[tuple[float, float, float]], arc: int = 5) -> np.ndarray:
    spots = np.array([(x, y) for x, y, _ in corners], float)
    out: list[np.ndarray] = []
    for i, (_, _, radius) in enumerate(corners):
        here, back, on = spots[i], unit(spots[i - 1] - spots[i]), unit(spots[(i + 1) % len(spots)] - spots[i])
        if radius <= 0:
            out.append(here)
            continue
        half = np.arccos(np.clip(back @ on, -1, 1)) / 2
        reach, centre = radius / np.tan(half), here + unit(back + on) * radius / np.sin(half)
        a, b = here + back * reach - centre, here + on * reach - centre
        sweep = np.arccos(np.clip(unit(a) @ unit(b), -1, 1))
        for share in np.linspace(0, 1, arc):
            out.append(centre + (a * np.sin((1 - share) * sweep) + b * np.sin(share * sweep)) / max(np.sin(sweep), TINY))
    return np.array(out)


def disc(radius: float, sides: int = 24) -> np.ndarray:
    turn = np.arange(sides) * 2 * pi / sides
    return np.c_[np.cos(turn), np.sin(turn)] * radius


def ribbed(length: float, pitch: float, low: float, high: float, steps: int = 6) -> tuple[np.ndarray, np.ndarray]:
    count = max(1, round(length / pitch)) * steps
    share = np.linspace(0, 1, count + 1)
    wave = np.abs(np.sin(share * count / steps * pi)) ** .6
    return share, low + (high - low) * wave
