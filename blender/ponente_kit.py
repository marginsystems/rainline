from __future__ import annotations
from collections.abc import Callable, Sequence
from pathlib import Path
import json
import struct
import numpy as np

Array = np.ndarray
Mesh = tuple[Array, Array, Array]
WRAP = np.array([[.89, .34], [-.51, .76], [.38, -.63]])
KINDS = {5126: ('<f4', 4), 5125: ('<u4', 4), 5123: ('<u2', 2), 5121: ('u1', 1)}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
ARRAY_BUFFER, ELEMENT_BUFFER = 34962, 34963
TINY = 1e-9
SLIVER = 2e-5
FOLD = dict(reach=.012, calm=.92, shortest=.045)
BEND = dict(tight=.025, least=.12, apart=.00004, tuck=.0012)
TONGUE = dict(reach=.003, deep=.0007)


def unit(ways: Array) -> Array:
    return ways / np.maximum(np.linalg.norm(ways, axis=-1, keepdims=True), 1e-12)


def ease(share: Array | float) -> Array:
    held = np.clip(share, 0, 1)
    return held * held * (3 - 2 * held)


def ramp(start: float, end: float, at: Array | float) -> Array:
    return ease((np.asarray(at, float) - start) / (end - start))


def spline(keys: Sequence[float], values: Sequence | Array, at: Array | float) -> Array:
    keys, values, at = np.asarray(keys, float), np.asarray(values, float), np.asarray(at, float)
    flat, gap = values.reshape(len(keys), -1), np.diff(keys)
    matrix, right = np.eye(len(keys)), np.zeros((len(keys), values.reshape(len(keys), -1).shape[1]))
    for i in range(1, len(keys) - 1):
        matrix[i, i - 1:i + 2] = gap[i - 1] / 6, (gap[i - 1] + gap[i]) / 3, gap[i] / 6
        right[i] = (flat[i + 1] - flat[i]) / gap[i] - (flat[i] - flat[i - 1]) / gap[i - 1]
    bend = np.linalg.solve(matrix, right)
    spots = at.reshape(-1)
    held = np.clip(spots, keys[0], keys[-1])
    row = np.clip(np.searchsorted(keys, held, side='right') - 1, 0, len(keys) - 2)
    wide = gap[row][:, None]
    a, b = (keys[row + 1] - held)[:, None] / wide, (held - keys[row])[:, None] / wide
    made = a * flat[row] + b * flat[row + 1] + ((a ** 3 - a) * bend[row] + (b ** 3 - b) * bend[row + 1]) * wide ** 2 / 6
    slope = (flat[row + 1] - flat[row]) / wide + ((1 - 3 * a ** 2) * bend[row] + (3 * b ** 2 - 1) * bend[row + 1]) * wide / 6
    made = made + slope * (spots - held)[:, None]
    return made.reshape(*at.shape, *values.shape[1:])


def steady(keys: Sequence[float], values: Sequence[float], at: Array | float) -> Array:
    keys, values, at = np.asarray(keys, float), np.asarray(values, float), np.asarray(at, float)
    gap, slope = np.diff(keys), np.diff(values) / np.diff(keys)
    lean = np.concatenate([[slope[0]], np.zeros(len(keys) - 2), [slope[-1]]])
    for i in range(1, len(keys) - 1):
        if slope[i - 1] * slope[i] > 0:
            one, two = 2 * gap[i] + gap[i - 1], gap[i] + 2 * gap[i - 1]
            lean[i] = (one + two) / (one / slope[i - 1] + two / slope[i])
    held = np.clip(at, keys[0], keys[-1])
    row = np.clip(np.searchsorted(keys, held, side='right') - 1, 0, len(keys) - 2)
    t = (held - keys[row]) / gap[row]
    return (2 * t ** 3 - 3 * t ** 2 + 1) * values[row] + (t ** 3 - 2 * t ** 2 + t) * gap[row] * lean[row] + (3 * t ** 2 - 2 * t ** 3) * values[row + 1] + (t ** 3 - t ** 2) * gap[row] * lean[row + 1]


def basis(count: int, at: Array, degree: int = 3) -> Array:
    knots = np.concatenate([np.zeros(degree), np.linspace(0, 1, count - degree + 1), np.ones(degree)])
    at = np.clip(at, 0, 1 - 1e-12)
    table = np.array([(knots[i] <= at) & (at < knots[i + 1]) for i in range(len(knots) - 1)], float)
    for step in range(1, degree + 1):
        fresh = np.zeros((len(table) - 1, len(at)))
        for i in range(len(table) - 1):
            left, right = knots[i + step] - knots[i], knots[i + step + 1] - knots[i + 1]
            if left > 0:
                fresh[i] += (at - knots[i]) / left * table[i]
            if right > 0:
                fresh[i] += (knots[i + step + 1] - at) / right * table[i + 1]
        table = fresh
    return table.T


def grid_faces(rows: int, columns: int, closed: bool = False) -> Array:
    row, column = np.meshgrid(np.arange(rows - 1), np.arange(columns if closed else columns - 1), indexing='ij')
    near, far = (row * columns + column).ravel(), (row * columns + (column + 1) % columns).ravel()
    return np.vstack([np.stack([near, far, far + columns], 1), np.stack([near, far + columns, near + columns], 1)])


def faced(points: Array, normals: Array, triangles: Array) -> Mesh:
    a, b, c = (points[triangles[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    solid = np.linalg.norm(across, axis=1) > 1e-11
    wrong = (across * normals[triangles].sum(1)).sum(1) < 0
    return points, unit(normals), np.where(wrong[:, None], triangles[:, ::-1], triangles)[solid]


def draped(points: Array, toward: Callable[[Array], Array] | Sequence[float], closed: bool = False) -> Mesh:
    down = np.gradient(points, axis=0)
    if closed:
        across = (np.roll(points, -1, 1) - np.roll(points, 1, 1)) / 2
    else:
        across = np.gradient(points, axis=1)
    normals = unit(np.cross(across, down)).reshape(-1, 3)
    flat = points.reshape(-1, 3)
    want = toward(flat) if callable(toward) else np.broadcast_to(np.asarray(toward, float), flat.shape)
    if (normals * want).sum() < 0:
        normals = -normals
    return faced(flat, normals, grid_faces(points.shape[0], points.shape[1], closed))


def joined(parts: Sequence[Mesh]) -> Mesh:
    offset, points, normals, triangles = 0, [], [], []
    for point, normal, triangle in parts:
        points.append(point)
        normals.append(normal)
        triangles.append(triangle + offset)
        offset += len(point)
    return np.vstack(points), np.vstack(normals), np.vstack(triangles)


def compact(mesh: Mesh) -> Mesh:
    used, fresh = np.unique(mesh[2], return_inverse=True)
    return mesh[0][used], mesh[1][used], fresh.reshape(-1, 3)


def parted(mesh: Mesh, shade: Array | None, strip: bool) -> tuple[Mesh, Array | None]:
    points, normals, triangles = mesh
    corners, ways = points[triangles], normals[triangles]
    turn = np.linalg.norm(ways - np.roll(ways, 1, 1), axis=2)
    length = np.linalg.norm(corners - np.roll(corners, 1, 1), axis=2)
    bent = ((turn > BEND['least']) & (turn * BEND['tight'] > length)).any(1)
    if not bent.any():
        return mesh, shade
    touched = np.zeros(len(points), bool)
    touched[triangles[bent]] = True
    lower, upper = touched[triangles].any(1), ~bent
    if strip:
        upper &= triangles.min(1) >= triangles[bent].min()
    used, fresh = np.unique(triangles[lower], return_inverse=True)
    turned = np.vstack([triangles[upper], fresh.reshape(-1, 3) + len(points)])
    sink = np.where(touched[used], BEND['apart'], BEND['tuck'])[:, None]
    whole = np.vstack([points, points[used] - normals[used] * sink]), np.vstack([normals, normals[used]])
    kept, order = np.unique(turned, return_inverse=True)
    dark = None if shade is None else np.concatenate([shade, shade[used]])[kept]
    return (whole[0][kept], whole[1][kept], order.reshape(-1, 3)), dark


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1., 1, 1])
    return mesh[0] * flip, mesh[1] * flip, mesh[2][:, ::-1]


def both(mesh: Mesh) -> list[Mesh]:
    return [mesh, mirrored(mesh)]


def outward(mesh: Mesh) -> Mesh:
    points, _, triangles = mesh
    corners = points[triangles] - points[np.unique(triangles)].mean(0)
    return flipped(mesh) if np.einsum('ij,ij->', corners[:, 0], np.cross(corners[:, 1], corners[:, 2])) < 0 else mesh


def flipped(mesh: Mesh) -> Mesh:
    return mesh[0], -mesh[1], mesh[2][:, ::-1]


def trimmed(mesh: Mesh, field: Array) -> tuple[Mesh, list[tuple[Array, Array, bool]]]:
    points, normals, triangles = mesh
    side = np.where(np.abs(field) < TINY, TINY, field)
    inside = side[triangles] < 0
    count = inside.sum(1)
    kept = [triangles[count == 3]]
    crossed = (count == 1) | (count == 2)
    corners, marks = triangles[crossed], inside[crossed]
    if not len(corners):
        return compact((points, normals, kept[0])), []
    single = count[crossed] == 1
    lone = np.argmax(np.where(single[:, None], marks, ~marks), 1)
    turn = (lone[:, None] + np.arange(3)) % 3
    a, b, c = np.take_along_axis(corners, turn, 1).T
    ends = np.vstack([np.stack([a, b], 1), np.stack([a, c], 1)])
    keys = np.sort(ends, 1)
    unique, place = np.unique(keys, axis=0, return_inverse=True)
    place = place.reshape(-1)
    share = (side[unique[:, 0]] / (side[unique[:, 0]] - side[unique[:, 1]]))[:, None]
    fresh_points = points[unique[:, 0]] * (1 - share) + points[unique[:, 1]] * share
    fresh_normals = unit(normals[unique[:, 0]] * (1 - share) + normals[unique[:, 1]] * share)
    p, q = place[:len(a)] + len(points), place[len(a):] + len(points)
    kept.append(np.stack([a, p, q], 1)[single])
    kept.append(np.stack([p, b, c], 1)[~single])
    kept.append(np.stack([p, c, q], 1)[~single])
    segments = np.where(single[:, None], np.stack([p, q], 1), np.stack([q, p], 1)) - len(points)
    _, first, weld = np.unique(np.round(fresh_points, 5), axis=0, return_index=True, return_inverse=True)
    segments = first[weld.reshape(-1)[segments]]
    whole = (np.vstack([points, fresh_points]), np.vstack([normals, fresh_normals]), solid(np.vstack([points, fresh_points]), np.vstack(kept)))
    return compact(whole), [(fresh_points[loop], fresh_normals[loop], closed) for loop, closed in chained(segments)]


def solid(points: Array, triangles: Array) -> Array:
    corners = points[triangles]
    sides = corners - np.roll(corners, 1, 1)
    area = np.linalg.norm(np.cross(sides[:, 0], sides[:, 1]), axis=1)
    return triangles[area > SLIVER * np.linalg.norm(sides, axis=2).max(1)]


def unfolded(edge: tuple[Array, Array, bool]) -> list[tuple[Array, Array, bool]]:
    line, normals, closed = edge
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    near = np.abs(run[:, None] - run[None]) < FOLD['reach']
    calm = (normals * unit(near.astype(float) @ normals)).sum(1) > FOLD['calm']
    if closed and calm.all():
        return [edge]
    if closed:
        turn = int(np.flatnonzero(~calm)[0])
        line, normals, calm = (np.roll(item, -turn, 0) for item in (line, normals, calm))
    marks = np.flatnonzero(np.diff(np.concatenate([[0], calm.astype(int), [0]])))
    parts = [(line[a:b], normals[a:b], False) for a, b in marks.reshape(-1, 2) if b - a > 2]
    return [part for part in parts if np.linalg.norm(np.diff(part[0], axis=0), axis=1).sum() > FOLD['shortest']]


def pierced(mesh: Mesh, axes: tuple[int, int, int], side: int, pick: Callable[[Array], float]) -> Callable[[float, float], float]:
    corners = mesh[0][mesh[2]]
    corners = corners[(corners[:, :, 0] * side).min(1) > 0][:, :, list(axes)]
    a, b, c = corners[:, 0], corners[:, 1], corners[:, 2]
    size = (b[:, 1] - c[:, 1]) * (a[:, 0] - c[:, 0]) + (c[:, 0] - b[:, 0]) * (a[:, 1] - c[:, 1])
    size = np.where(np.abs(size) < TINY, np.inf, size)

    def at(p: float, q: float) -> float:
        u = ((b[:, 1] - c[:, 1]) * (p - c[:, 0]) + (c[:, 0] - b[:, 0]) * (q - c[:, 1])) / size
        v = ((c[:, 1] - a[:, 1]) * (p - c[:, 0]) + (a[:, 0] - c[:, 0]) * (q - c[:, 1])) / size
        hit = (u >= 0) & (v >= 0) & (u + v <= 1) & np.isfinite(size)
        return float(pick((u * a[:, 2] + v * b[:, 2] + (1 - u - v) * c[:, 2])[hit])) if hit.any() else np.nan

    return at


def chained(segments: Array) -> list[tuple[Array, bool]]:
    after: dict[int, int] = {}
    for start, end in segments.tolist():
        if start != end:
            after[start] = end
    before = {end: start for start, end in after.items()}
    loops: list[tuple[Array, bool]] = []
    while after:
        start = next((key for key in after if key not in before), None)
        closed = start is None
        here = next(iter(after)) if start is None else start
        chain = [here]
        while here in after:
            here = after.pop(here)
            before.pop(here, None)
            if closed and here == chain[0]:
                break
            chain.append(here)
        if len(chain) > 2:
            loops.append((np.array(chain), closed))
    return loops


def smoothed(line: Array, closed: bool, passes: int) -> Array:
    line = line.copy()
    for _ in range(passes):
        if closed:
            line = line * .5 + (np.roll(line, 1, 0) + np.roll(line, -1, 0)) * .25
        else:
            line[1:-1] = line[1:-1] * .5 + (line[:-2] + line[2:]) * .25
    return line


def spaced(line: Array, normals: Array, closed: bool, pitch: float) -> tuple[Array, Array]:
    ring = np.vstack([line, line[:1]]) if closed else line
    ways = np.vstack([normals, normals[:1]]) if closed else normals
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    count = max(8, int(np.ceil(run[-1] / pitch)))
    spots = np.linspace(0, run[-1], count + 1)
    if closed:
        spots = spots[:-1]
    return np.stack([np.interp(spots, run, ring[:, k]) for k in range(3)], 1), unit(np.stack([np.interp(spots, run, ways[:, k]) for k in range(3)], 1))


def rim(edge: tuple[Array, Array, bool], radius: float, wall: Array | Callable[[Array, Array], Array] | float, rounds: int = 3, passes: int = 6, wall_rows: int = 1, tongue: bool = False) -> Mesh:
    line, normals, closed = edge
    calm = smoothed(line, closed, passes)
    along = np.roll(calm, -1, 0) - np.roll(calm, 1, 0) if closed else np.gradient(calm, axis=0)
    away = unit(np.cross(unit(along), normals))
    points = [line - away * TONGUE['reach'] - normals * TONGUE['deep']] if tongue else []
    ways = [normals] if tongue else []
    for angle in np.linspace(0, np.pi / 2, rounds + 1):
        points.append(line + away * radius * np.sin(angle) - normals * radius * (1 - np.cos(angle)))
        ways.append(away * np.sin(angle) + normals * np.cos(angle))
    sink = wall(points[-1], normals) if callable(wall) else -normals * wall if np.isscalar(wall) else np.broadcast_to(wall, line.shape)
    last, facing = points[-1], ways[-1]
    for step in range(1, wall_rows + 1):
        points.append(last + sink * step / wall_rows)
        ways.append(facing)
    stack, lean = np.array(points), np.array(ways)
    return faced(stack.reshape(-1, 3), lean.reshape(-1, 3), grid_faces(len(stack), len(line), closed))


def creased(points: Array, triangles: Array, angle: float) -> Mesh:
    points, triangles = np.asarray(points, float), np.asarray(triangles, int)
    _, first, weld = np.unique(np.round(points, 6), axis=0, return_index=True, return_inverse=True)
    points, triangles = points[first], weld.reshape(-1)[triangles]
    a, b, c = (points[triangles[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    area = np.linalg.norm(across, axis=1)
    solid = area > 1e-13
    triangles, across, area = triangles[solid], across[solid], area[solid]
    face = across / area[:, None]
    corners = triangles.reshape(-1)
    owners = np.repeat(np.arange(len(triangles)), 3)
    order = np.argsort(corners, kind='stable')
    count = np.bincount(corners, minlength=len(points))
    start = np.concatenate([[0], np.cumsum(count)])[:-1]
    total = count[corners]
    ahead = np.repeat(np.arange(len(corners)), total)
    step = np.arange(total.sum()) - np.repeat(np.cumsum(total) - total, total)
    other = owners[order[start[corners[ahead]] + step]]
    close = (face[owners[ahead]] * face[other]).sum(1) > np.cos(angle)
    normals = np.zeros((len(corners), 3))
    np.add.at(normals, ahead[close], across[other[close]])
    normals = unit(normals)
    rows, place = np.unique(np.hstack([np.round(points[corners], 6), np.round(normals, 4)]), axis=0, return_inverse=True)
    return rows[:, :3], unit(rows[:, 3:]), place.reshape(-1, 3)


def rounded_box(wide: float, tall: float, radius: float, steps: int = 3) -> tuple[Array, Array]:
    spots, ways = [], []
    for quarter, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for angle in np.linspace(quarter * np.pi / 2, (quarter + 1) * np.pi / 2, steps + 1):
            way = (np.cos(angle), np.sin(angle))
            spots.append((sx * (wide / 2 - radius) + radius * way[0], sy * (tall / 2 - radius) + radius * way[1]))
            ways.append(way)
    return np.array(spots), np.array(ways)


def oval(wide: float, tall: float, sides: int) -> tuple[Array, Array]:
    turn = np.arange(sides) * 2 * np.pi / sides
    return np.stack([np.cos(turn) * wide, np.sin(turn) * tall], 1), unit(np.stack([np.cos(turn) / wide, np.sin(turn) / tall], 1))


def swept(path: Array, section: tuple[Array, Array], up: Array | Sequence[float], sizes: Array | None = None, caps: bool = True) -> Mesh:
    path = np.asarray(path, float)
    along = unit(np.gradient(path, axis=0))
    high = np.broadcast_to(np.asarray(up, float), path.shape)
    out = unit(np.cross(along, high))
    high = unit(np.cross(out, along))
    spots, ways = section
    scale = np.ones((len(path), 2)) if sizes is None else np.broadcast_to(np.asarray(sizes, float).reshape(len(path), -1), (len(path), 2))
    points = path[:, None] + out[:, None] * (spots[None, :, :1] * scale[:, None, :1]) + high[:, None] * (spots[None, :, 1:] * scale[:, None, 1:])
    lean = out[:, None] * (ways[None, :, :1] / np.maximum(scale[:, None, :1], 1e-6)) + high[:, None] * (ways[None, :, 1:] / np.maximum(scale[:, None, 1:], 1e-6))
    body = faced(points.reshape(-1, 3), lean.reshape(-1, 3), grid_faces(len(path), len(spots), True))
    if not caps:
        return body
    ends = []
    for row, way in ((0, -along[0]), (len(path) - 1, along[-1])):
        ring = points[row]
        middle = ring.mean(0, keepdims=True)
        count = len(ring)
        fan = np.stack([np.full(count, count), np.arange(count), (np.arange(count) + 1) % count], 1)
        ends.append(faced(np.vstack([ring, middle]), np.tile(way, (count + 1, 1)), fan))
    return joined([body, *ends])


def spun(profile: Sequence[tuple[float, float]] | Array, centre: Sequence[float], axis: Sequence[float], sides: int, angle: float = .7) -> Mesh:
    profile = np.asarray(profile, float)
    way = unit(np.asarray(axis, float))
    side = unit(np.cross(way, [0, 0, 1.] if abs(way[2]) < .9 else [0, 1., 0]))
    other = np.cross(way, side)
    turn = np.arange(sides) * 2 * np.pi / sides
    ring = np.cos(turn)[:, None] * side + np.sin(turn)[:, None] * other
    step = np.diff(profile, axis=0)
    lean = unit(np.stack([-step[:, 1], step[:, 0]], 1))
    pieces = []
    start = 0
    for i in range(1, len(profile)):
        if i == len(profile) - 1 or lean[i - 1] @ lean[i] < np.cos(angle):
            rows = np.arange(start, i + 1)
            ways = np.array([unit((lean[max(row - 1, start)] if row > start else lean[row]) + (lean[row] if row < i else lean[row - 1])) for row in rows])
            points = np.asarray(centre, float) + way * profile[rows, 0][:, None, None] + ring[None] * profile[rows, 1][:, None, None]
            normals = way * ways[:, 0][:, None, None] + ring[None] * ways[:, 1][:, None, None]
            pieces.append(faced(points.reshape(-1, 3), normals.reshape(-1, 3), grid_faces(len(rows), sides, True)))
            start = i
    return joined(pieces)


def box_field(x: Array, y: Array, centre: Sequence[float], half: Sequence[float], radius: float) -> Array:
    dx, dy = np.abs(x - centre[0]) - half[0] + radius, np.abs(y - centre[1]) - half[1] + radius
    return np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - radius


def outline_field(x: Array, y: Array, corners: Sequence[Sequence[float]]) -> Array:
    spots, ring = np.stack([np.ravel(x), np.ravel(y)], 1), np.asarray(corners, float)
    after = np.roll(ring, -1, 0)
    best, inside = np.full(len(spots), np.inf), np.zeros(len(spots), bool)
    for start, end in zip(ring, after):
        line, gap = end - start, spots - start
        share = np.clip(gap @ line / max(line @ line, 1e-12), 0, 1)
        best = np.minimum(best, np.hypot(*(gap - share[:, None] * line).T))
        spans = (start[1] > spots[:, 1]) != (end[1] > spots[:, 1])
        rise = end[1] - start[1] if end[1] != start[1] else 1e-12
        inside ^= spans & (spots[:, 0] < start[0] + (spots[:, 1] - start[1]) / rise * line[0])
    return np.where(inside, -best, best).reshape(np.shape(x))


def either(first: Array, second: Array, soft: float = 0) -> Array:
    if soft <= 0:
        return np.minimum(first, second)
    blend = np.maximum(soft - np.abs(first - second), 0) / soft
    return np.minimum(first, second) - blend * blend * soft / 4


def within(first: Array, second: Array, soft: float = 0) -> Array:
    return -either(-first, -second, soft)


def reach(points: Array, line: Array) -> tuple[Array, Array]:
    best, share = np.full(len(points), np.inf), np.zeros(len(points))
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    for i in range(len(line) - 1):
        way, gap = line[i + 1] - line[i], points - line[i]
        along = np.clip(gap @ way / max(way @ way, 1e-12), 0, 1)
        far = np.linalg.norm(gap - along[:, None] * way, axis=1)
        nearer = far < best
        best = np.where(nearer, far, best)
        share = np.where(nearer, run[i] + along * (run[i + 1] - run[i]), share)
    return best, share


def honeycomb(shown: Callable[[float, float], bool], depth: Callable[[float, float], float], area: tuple[float, float, float, float], cell: float, bar: float, deep: float, toward: int) -> Mesh:
    low_x, high_x, low_z, high_z = area
    points: list[tuple[float, float, float]] = []
    faces: list[tuple[int, int, int]] = []
    seen = set()
    column = cell * 3 ** .5 / 2
    middle = (low_x + high_x) / 2
    half = int((high_x - low_x) / 2 / column) + 2
    corner = cell / 3 ** .5
    for k in range(-half, half + 1):
        for row in range(int((high_z - low_z) / cell) + 3):
            cx, cz = middle + k * column, low_z + (row - .5 + .5 * (k % 2)) * cell
            for j in range(6):
                a, b = [(cx + corner * np.cos(np.pi / 3 * t), cz + corner * np.sin(np.pi / 3 * t)) for t in (j, j + 1)]
                key = tuple(sorted([(round(a[0], 4), round(a[1], 4)), (round(b[0], 4), round(b[1], 4))]))
                if key in seen or not (shown(*a) and shown(*b)):
                    continue
                seen.add(key)
                way = unit(np.array([b[0] - a[0], b[1] - a[1]]))
                side = np.array([-way[1], way[0]]) * bar / 2
                start = len(points)
                for x, z in (a, b):
                    y = depth(x, z)
                    points += [(x + side[0], y - toward * deep, z + side[1]), (x + side[0], y, z + side[1]), (x - side[0], y, z - side[1]), (x - side[0], y - toward * deep, z - side[1])]
                for i in range(3):
                    faces += [(start + i, start + i + 1, start + i + 5), (start + i, start + i + 5, start + i + 4)]
    mesh = creased(np.array(points), np.array(faces), .4)
    return flipped(mesh) if (mesh[1][np.abs(mesh[1][:, 1]) > .5][:, 1] * toward).sum() < 0 else mesh


def read_model(path: Path) -> list[tuple[str, str, Mesh]]:
    doc = json.loads(path.read_text())
    data = (path.parent / doc['buffers'][0]['uri']).read_bytes()

    def read(index: int) -> Array:
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        kind, size = KINDS[accessor['componentType']]
        width = WIDTHS[accessor['type']]
        start, stride = view.get('byteOffset', 0) + accessor.get('byteOffset', 0), view.get('byteStride', size * width)
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(data, np.uint8)[start:], (accessor['count'], size * width), (stride, 1))
        return np.frombuffer(rows.tobytes(), kind).reshape(-1, width)

    def placed(node: dict) -> Array:
        if 'matrix' in node:
            return np.array(node['matrix'], float).reshape(4, 4).T
        x, y, z, w = node.get('rotation', (0, 0, 0, 1))
        turn = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        made = np.eye(4)
        made[:3, :3] = turn * np.array(node.get('scale', (1, 1, 1)))
        made[:3, 3] = node.get('translation', (0, 0, 0))
        return made

    found: list[tuple[str, str, Mesh]] = []

    def walk(index: int, above: Array) -> None:
        node = doc['nodes'][index]
        here = above @ placed(node)
        for primitive in doc['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            points, normals = read(primitive['attributes']['POSITION']).astype(float), read(primitive['attributes']['NORMAL']).astype(float)
            points, normals = points @ here[:3, :3].T + here[:3, 3], normals @ np.linalg.inv(here[:3, :3])
            turn = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])
            found.append((node['name'], doc['materials'][primitive['material']]['name'], (points @ turn, unit(normals @ turn), read(primitive['indices']).reshape(-1, 3).astype(int))))
        for child in node.get('children', []):
            walk(child, here)

    for index in doc['scenes'][doc.get('scene', 0)]['nodes']:
        walk(index, np.eye(4))
    return found


def write_model(path: Path, parts: Sequence[tuple[str, str, Mesh, Array | None]], looks: dict[str, dict]) -> None:
    names = list(dict.fromkeys(material for _, material, _, _ in parts))
    doc: dict = dict(asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(parts))))], nodes=[], meshes=[], accessors=[], bufferViews=[], materials=[dict(name=name, **looks.get(name, {})) for name in names])
    data = bytearray()

    def append(values: Array, kind: str, target: int, code: int, limits: bool = False, normalized: bool = False) -> int:
        data.extend(bytes(-len(data) % 4))
        raw = values.tobytes()
        doc['bufferViews'].append(dict(buffer=0, byteOffset=len(data), byteLength=len(raw), target=target))
        data.extend(raw)
        accessor = dict(bufferView=len(doc['bufferViews']) - 1, componentType=code, count=len(values.reshape(-1, WIDTHS[kind])), type=kind)
        if limits:
            accessor.update(min=values.min(0).tolist(), max=values.max(0).tolist())
        if normalized:
            accessor['normalized'] = True
        doc['accessors'].append(accessor)
        return len(doc['accessors']) - 1

    turn = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]])
    for name, material, (points, normals, triangles), shade in parts:
        points, normals = points @ turn, normals @ turn
        attributes = dict(
            POSITION=append(points.astype('<f4'), 'VEC3', ARRAY_BUFFER, 5126, True),
            NORMAL=append(normals.astype('<f4'), 'VEC3', ARRAY_BUFFER, 5126),
            TEXCOORD_0=append((points @ WRAP).astype('<f4'), 'VEC2', ARRAY_BUFFER, 5126),
        )
        if shade is not None:
            attributes['_AO'] = append(shade.astype('<f4'), 'SCALAR', ARRAY_BUFFER, 5126)
        doc['meshes'].append(dict(name=name, primitives=[dict(attributes=attributes, indices=append(triangles.astype('<u4').reshape(-1), 'SCALAR', ELEMENT_BUFFER, 5125), material=names.index(material))]))
        doc['nodes'].append(dict(name=name, mesh=len(doc['meshes']) - 1))
    used = sorted({key for look in looks.values() for key in look.get('extensions', {})})
    if used:
        doc['extensionsUsed'] = used
    data.extend(bytes(-len(data) % 4))
    doc['buffers'] = [dict(byteLength=len(data))]
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(data), len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
