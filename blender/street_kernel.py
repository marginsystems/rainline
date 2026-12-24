from __future__ import annotations
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
import numpy as np

Array = np.ndarray
Knots = Sequence[Sequence[float]]
Field = Callable[[Array], Array]
TINY = dict(length=1e-12, square=1e-18, area=1e-13, step=1e-9, seam=1e-6)
SAME = dict(place=1e5, corner=1e6, normal=2e3)
POWER, CREASE, FLAT_CREASE = 2.4, .6, .4
MOST = dict(rounds=4, rows=16384)
CORNER = dict(steps=7, reach=.49)
LATHE = dict(steps=48, crease=.5)
BEVEL = .004
SETTLE = dict(step=4e-4, rounds=2, steep=.05, most=.01)
CALM = .006
CAST = dict(steps=60, halvings=22)
NET = dict(coarse=5, reach=1.8)
CUBE = np.stack(np.meshgrid(*[[0, 1]] * 3, indexing='ij'), -1).reshape(-1, 3)
CUBE_EDGES = [(a, b) for a in range(len(CUBE)) for b in range(a + 1, len(CUBE)) if np.abs(CUBE[a] - CUBE[b]).sum() == 1]
RING = ((-1, -1), (1, -1), (1, 1), (-1, 1))


@dataclass(frozen=True)
class Mesh:
    finish: str
    points: Array
    normals: Array
    uv: Array
    faces: Array


def unit(rows: Array) -> Array:
    return rows / np.maximum(np.linalg.norm(rows, axis=-1, keepdims=True), TINY['length'])


def ramp(low: float, high: float, value: Array | float) -> Array:
    t = np.clip((np.asarray(value, float) - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def bump(value: Array, low: float, middle_low: float, middle_high: float, high: float) -> Array:
    return ramp(low, middle_low, value) * (1 - ramp(middle_high, high, value))


def bell(value: Array, centre: Array | float, width: float) -> Array:
    return np.exp(-((value - centre) / width) ** 2)


def crest(value: Array, above: float, below: float, soft: float) -> Array:
    reach = np.sqrt(value ** 2 + soft ** 2) - soft
    return np.exp(-reach / np.where(value > 0, above, below))


def rounded(a: Array, b: Array, radius: Array | float, power: float = POWER) -> Array:
    u, v = np.maximum(radius - a, 0), np.maximum(radius - b, 0)
    near = radius - (u ** power + v ** power + TINY['square']) ** (1 / power)
    return np.where((u > 0) & (v > 0), near, np.minimum(a, b))


def joined(a: Array, b: Array, radius: Array | float, power: float = POWER) -> Array:
    return -rounded(-a, -b, radius, power)


class Spline:
    def __init__(self, knots: Knots) -> None:
        rows = np.asarray(knots, float)
        order = np.argsort(rows[:, 0])
        self.x, y = rows[order, 0], rows[order, 1]
        h, size = np.diff(self.x), len(self.x)
        slope = np.diff(y) / h
        matrix, right = np.zeros((size, size)), np.zeros(size)
        matrix[0, 0] = matrix[-1, -1] = 1
        for i in range(1, size - 1):
            matrix[i, i - 1:i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
            right[i] = 6 * (slope[i] - slope[i - 1])
        bend = np.linalg.solve(matrix, right)
        self.a, self.c, self.d = y[:-1], bend[:-1] / 2, np.diff(bend) / 6 / h
        self.b = slope - h * (2 * bend[:-1] + bend[1:]) / 6

    def spot(self, at: Array | float) -> tuple[Array, Array]:
        at = np.clip(np.asarray(at, float), self.x[0], self.x[-1])
        i = np.clip(np.searchsorted(self.x, at) - 1, 0, len(self.x) - 2)
        return i, at - self.x[i]

    def __call__(self, at: Array | float) -> Array:
        i, t = self.spot(at)
        return ((self.d[i] * t + self.c[i]) * t + self.b[i]) * t + self.a[i]

    def steep(self, at: Array | float) -> tuple[Array, Array]:
        i, t = self.spot(at)
        a, b, c, d = self.a[i], self.b[i], self.c[i], self.d[i]
        return ((d * t + c) * t + b) * t + a, (3 * d * t + 2 * c) * t + b


def stacked(meshes: Sequence[Mesh], finish: str | None = None) -> Mesh:
    offset, faces = 0, []
    for mesh in meshes:
        faces.append(mesh.faces + offset)
        offset += len(mesh.points)
    return Mesh(finish or meshes[0].finish, np.vstack([m.points for m in meshes]), np.vstack([m.normals for m in meshes]), np.vstack([m.uv for m in meshes]), np.vstack(faces))


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1, 1, 1])
    return replace(mesh, points=mesh.points * flip, normals=mesh.normals * flip, faces=mesh.faces[:, ::-1])


def smoothed(points: Array, faces: Array, crease: float) -> tuple[Array, Array, Array]:
    p = points[faces]
    way = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    keep = np.linalg.norm(way, axis=1) > TINY['area']
    faces, p, flat = faces[keep], p[keep], unit(way[keep])
    _, spot = np.unique(np.round(points * SAME['place']).astype(np.int64), axis=0, return_inverse=True)
    corner = spot.reshape(-1)[faces].reshape(-1)
    owner = np.repeat(np.arange(len(faces)), 3)
    ways = [unit(p[:, (k + 1) % 3] - p[:, k]) for k in range(3)]
    angle = np.stack([np.arccos(np.clip(-(ways[k] * ways[(k + 2) % 3]).sum(1), -1, 1)) for k in range(3)], 1).reshape(-1)
    size = np.linalg.norm(way[keep], axis=1).repeat(3)
    order = np.argsort(corner, kind='stable')
    starts = np.searchsorted(corner[order], np.arange(corner.max() + 2))
    out, limit, count = np.empty((len(corner), 3)), np.cos(crease), np.diff(starts)
    for number in np.unique(count):
        if number == 0:
            continue
        rows = np.nonzero(count == number)[0]
        spots = order[starts[rows][:, None] + np.arange(number)]
        near = flat[owner[spots]]
        agree = np.einsum('nik,njk->nij', near, near) >= limit
        out[spots] = np.einsum('nij,njk->nik', agree, near * (angle * size)[spots][..., None])
    out = unit(out)
    rows = np.hstack([np.round(points[faces.reshape(-1)] * SAME['corner']), np.round(out * SAME['normal']), faces.reshape(-1)[:, None]]).astype(np.int64)
    _, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
    return faces.reshape(-1)[first], out[first], index.reshape(-1, 3)


def shaped(finish: str, points: Array, faces: Array, crease: float = CREASE, uv: Array | None = None) -> Mesh:
    points = np.asarray(points, float)
    source, normals, index = smoothed(points, np.asarray(faces, int), crease)
    return Mesh(finish, points[source], normals, uv[source] if uv is not None else np.zeros((len(source), 2)), index)


def solid(finish: str, points: Array, faces: Array, crease: float = CREASE, uv: Array | None = None) -> Mesh:
    a, b, c = (points[faces[:, k]] for k in range(3))
    volume = np.einsum('ij,ij->i', a - points.mean(0), np.cross(b - points.mean(0), c - points.mean(0))).sum()
    return shaped(finish, points, faces if volume > 0 else faces[:, ::-1], crease, uv)


def quads(rows: int, columns: int, closed: bool = False, flip: bool = False) -> Array:
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns if closed else columns - 1), indexing='ij')
    a, b = r * columns + c, r * columns + (c + 1) % columns
    d, e = a + columns, b + columns
    faces = np.stack([np.stack([a, d, b], -1), np.stack([b, d, e], -1)], -2).reshape(-1, 3)
    return faces[:, ::-1] if flip else faces


def fan(loop: Sequence[int] | Array) -> Array:
    rows = np.asarray(loop, int)
    return np.stack([np.full(len(rows) - 2, rows[0]), rows[1:-1], rows[2:]], 1)


def crossed(mesh: Mesh, field: Array) -> tuple[Mesh, Array, Array, Array, Array, Array]:
    inside = field >= 0
    count = inside[mesh.faces].sum(1)
    mixed = (count == 1) | (count == 2)
    cut, single = mesh.faces[mixed], count[mixed] == 1
    marks = inside[cut]
    lone = np.where(single, np.argmax(marks, 1), np.argmin(marks, 1)) if len(cut) else np.zeros(0, int)
    rows = np.arange(len(cut))
    a, b, c = cut[rows, lone], cut[rows, (lone + 1) % 3], cut[rows, (lone + 2) % 3]
    pairs = np.sort(np.vstack([np.stack([a, b], 1), np.stack([a, c], 1)]), axis=1)
    edges, index = np.unique(pairs, axis=0, return_inverse=True)
    index = index.reshape(-1) + len(mesh.points)
    fa, fb = field[edges[:, 0]], field[edges[:, 1]]
    t = (fa / np.where(fa == fb, 1, fa - fb))[:, None]
    blend = lambda rows: np.vstack([rows, rows[edges[:, 0]] * (1 - t) + rows[edges[:, 1]] * t])
    ab, ac = index[:len(cut)], index[len(cut):]
    split = np.stack([np.stack([a, ab, ac], 1), np.stack([ab, b, c], 1), np.stack([ab, c, ac], 1)])
    rim = np.where(single[:, None], np.stack([ab, ac], 1), np.stack([ac, ab], 1))
    return replace(mesh, points=blend(mesh.points), normals=unit(blend(mesh.normals)), uv=blend(mesh.uv)), mesh.faces[count == 3], mesh.faces[count == 0], split, single, rim


def clip(mesh: Mesh, field: Array) -> tuple[Mesh, Array]:
    fresh, whole, _, split, single, rim = crossed(mesh, field)
    faces = np.vstack([whole, split[0][single], split[1][~single], split[2][~single]])
    used, faces = np.unique(faces, return_inverse=True)
    where = np.zeros(len(fresh.points), int)
    where[used] = np.arange(len(used))
    return replace(mesh, points=fresh.points[used], normals=fresh.normals[used], uv=fresh.uv[used], faces=faces.reshape(-1, 3)), where[rim]


def scored(mesh: Mesh, field: Array) -> Mesh:
    fresh, whole, rest, split, _, _ = crossed(mesh, field)
    return replace(fresh, faces=np.vstack([whole, rest, *split]))


def refined(mesh: Mesh, size: Callable[[Array], Array], rounds: int = MOST['rounds']) -> Mesh:
    for _ in range(rounds):
        faces = mesh.faces
        edges, index = np.unique(np.sort(np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0, return_inverse=True)
        a, b = mesh.points[edges[:, 0]], mesh.points[edges[:, 1]]
        mark = np.linalg.norm(a - b, axis=1) > size((a + b) / 2)
        if not mark.any():
            break
        middle = lambda rows: np.vstack([rows, (rows[edges[mark, 0]] + rows[edges[mark, 1]]) / 2])
        fresh = np.full(len(edges), -1)
        fresh[mark] = np.arange(mark.sum()) + len(mesh.points)
        cut = fresh[index.reshape(3, -1)].T
        count = (cut >= 0).sum(1)
        out = [faces[count == 0]]
        for number in (1, 2, 3):
            rows = count == number
            corner, split = faces[rows], cut[rows]
            turn = np.argmax(split >= 0, 1) if number == 1 else (np.argmin(split, 1) + 1) % 3 if number == 2 else np.zeros(len(split), int)
            roll = (turn[:, None] + np.arange(3)) % 3
            (a, b, c), (p, q, r) = np.take_along_axis(corner, roll, 1).T, np.take_along_axis(split, roll, 1).T
            pieces = [(a, p, c), (p, b, c)] if number == 1 else [(p, b, q), (a, p, q), (a, q, c)] if number == 2 else [(a, p, r), (p, b, q), (r, q, c), (p, q, r)]
            out += [np.stack(piece, 1) for piece in pieces]
        mesh = replace(mesh, points=middle(mesh.points), normals=unit(middle(mesh.normals)), uv=middle(mesh.uv), faces=np.vstack(out))
    return mesh


def chains(rim: Array) -> list[Array]:
    follow: dict[int, list[int]] = {}
    arrive: dict[int, int] = {}
    for a, b in rim.tolist():
        if a != b:
            follow.setdefault(a, []).append(b)
            arrive[b] = arrive.get(b, 0) + 1
    found = []
    for start in [a for a in follow if arrive.get(a, 0) == 0] + list(follow):
        while follow.get(start):
            line, at = [start], start
            while follow.get(at):
                at = follow[at].pop()
                line.append(at)
                if at == start:
                    break
            if len(line) > 2:
                found.append(np.asarray(line))
    return found


def spaced(line: Array, step: float | None = None, count: int | None = None) -> Array:
    line = np.asarray(line, float)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    keep = np.concatenate([[True], np.diff(along) > TINY['step']])
    line, along = line[keep], along[keep]
    at = np.linspace(0, along[-1], count or max(2, int(round(along[-1] / (step or along[-1]))) + 1))
    return np.stack([np.interp(at, along, line[:, k]) for k in range(line.shape[1])], 1)


def outline(corners: Sequence[Sequence[float]], steps: int = CORNER['steps']) -> Array:
    rows, count, out = np.asarray(corners, float), len(corners), []
    for i in range(count):
        at, radius = rows[i, :2], rows[i, 2]
        back, ahead = rows[i - 1, :2] - at, rows[(i + 1) % count, :2] - at
        if radius <= 0:
            out.append(at[None])
            continue
        long_back, long_ahead = np.linalg.norm(back), np.linalg.norm(ahead)
        back, ahead = back / long_back, ahead / long_ahead
        half = np.arccos(np.clip(back @ ahead, -1, 1)) / 2
        reach = min(radius / np.tan(half), CORNER['reach'] * long_back, CORNER['reach'] * long_ahead)
        true = reach * np.tan(half)
        centre = at + unit(back + ahead) * true / np.sin(half)
        first, last = at + back * reach - centre, at + ahead * reach - centre
        turn = np.arctan2(first[0] * last[1] - first[1] * last[0], first @ last)
        t = np.linspace(0, turn, steps)
        out.append(centre + np.stack([first[0] * np.cos(t) - first[1] * np.sin(t), first[0] * np.sin(t) + first[1] * np.cos(t)], 1))
    return np.vstack(out)


def within(points: Array, loop: Array) -> Array:
    start = loop
    way = np.roll(loop, -1, 0) - start
    square = np.maximum((way ** 2).sum(1), TINY['square'])
    out, most = np.empty(len(points)), MOST['rows']
    for at in range(0, len(points), most):
        p = points[at:at + most, None]
        gap = p - start
        t = np.clip((gap * way).sum(2) / square, 0, 1)
        far = ((gap - way * t[..., None]) ** 2).sum(2).min(1) ** .5
        y, x = p[..., 1], p[..., 0]
        cross = ((start[:, 1] > y) != (start[:, 1] + way[:, 1] > y)) & (x < start[:, 0] + (y - start[:, 1]) * way[:, 0] / np.where(way[:, 1] == 0, 1, way[:, 1]))
        out[at:at + most] = np.where(cross.sum(1) % 2 == 1, far, -far)
    return out


def lathe(finish: str, profile: Sequence[Sequence[float]] | Array, steps: int = LATHE['steps'], crease: float = LATHE['crease'], turns: Callable[[Array, Array], Array] | None = None) -> Mesh:
    rows = np.asarray(profile, float)
    turn = np.arange(steps + 1) / steps * 2 * np.pi
    x, r, t = np.repeat(rows[:, 0], steps + 1), np.repeat(rows[:, 1], steps + 1), np.tile(turn, len(rows))
    points = np.stack([x, r * np.cos(t), r * np.sin(t)], 1)
    if turns:
        points = turns(points, t)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=1))])
    return shaped(finish, points, quads(len(rows), steps + 1, flip=True), crease, np.stack([t / 2 / np.pi, np.repeat(along, steps + 1)], 1))


def moved(mesh: Mesh, matrix: Array | None = None, shift: Sequence[float] | Array = (0, 0, 0)) -> Mesh:
    points, normals, faces = mesh.points, mesh.normals, mesh.faces
    if matrix is not None:
        points, normals = points @ matrix.T, unit(normals @ np.linalg.inv(matrix))
        faces = faces[:, ::-1] if np.linalg.det(matrix) < 0 else faces
    return replace(mesh, points=points + np.asarray(shift, float), normals=normals, faces=faces)


def turned(axis: int, angle: float) -> Array:
    c, s, out = np.cos(angle), np.sin(angle), np.eye(3)
    a, b = (axis + 1) % 3, (axis + 2) % 3
    out[a, a], out[a, b], out[b, a], out[b, b] = c, -s, s, c
    return out


def swept(finish: str, path: Array, across: Array, up: Array, profile: Sequence[Sequence[float]] | Array, crease: float = CREASE, closed: bool = False, ends: bool = True, scale: Array | None = None) -> Mesh:
    rows, count = np.asarray(profile, float), len(profile)
    across, up = np.broadcast_to(across, path.shape), np.broadcast_to(up, path.shape)
    size = np.ones((len(path), 2)) if scale is None else np.broadcast_to(np.asarray(scale, float).reshape(len(path), -1), (len(path), 2))
    points = (path[:, None] + across[:, None] * (rows[None, :, :1] * size[:, None, :1]) + up[:, None] * (rows[None, :, 1:] * size[:, None, 1:])).reshape(-1, 3)
    if closed:
        return solid(finish, points, quads(len(path) + 1, count, closed=True) % len(points), crease)
    faces = [quads(len(path), count, closed=True)]
    if ends:
        faces += [fan(np.arange(count)), fan((np.arange(count) + (len(path) - 1) * count)[::-1])]
    return solid(finish, points, np.vstack(faces), crease)


def box(finish: str, size: Sequence[float], at: Sequence[float], bevel: float = BEVEL, matrix: Array | None = None, crease: float = FLAT_CREASE) -> Mesh:
    half = np.asarray(size, float) / 2
    x, y, z = half
    ring = lambda inset, level: np.array([[side * (x - inset), level, ahead * (z - inset)] for side, ahead in RING])
    rows, count = [ring(bevel, -y), ring(0, -y + bevel), ring(0, y - bevel), ring(bevel, y)], len(RING)
    points, first = np.vstack(rows), np.arange(count)
    faces = np.vstack([quads(len(rows), count, closed=True), fan(first[::-1]), fan(first + len(points) - count)])
    return moved(solid(finish, points, faces, crease), matrix, at)


@dataclass(frozen=True)
class Block:
    finish: str
    size: tuple[float, float, float]
    at: tuple[float, float, float] = (0, 0, 0)
    bevel: float = BEVEL
    lean: float | None = None
    crease: float = FLAT_CREASE


def blocks(rows: Sequence[Block], at: Sequence[float] = (0, 0, 0)) -> list[Mesh]:
    place = lambda row: tuple(a + b for a, b in zip(at, row.at))
    return [box(row.finish, row.size, place(row), row.bevel, None if row.lean is None else turned(0, row.lean), row.crease) for row in rows]


def gradient(field: Field, points: Array, step: float = SETTLE['step']) -> Array:
    out = np.empty_like(points)
    for k in range(3):
        move = np.zeros(3)
        move[k] = step
        out[:, k] = field(points + move) - field(points - move)
    return out / (2 * step)


def settle(field: Field, points: Array, rounds: int = SETTLE['rounds']) -> tuple[Array, Array]:
    steep, most = SETTLE['steep'], SETTLE['most']
    for _ in range(rounds):
        way = gradient(field, points)
        points = points - np.clip(field(points) / np.maximum((way ** 2).sum(1), steep), -most, most)[:, None] * way
    return points, -unit(gradient(field, points))


def calm(points: Array, normals: Array, faces: Array, reach: float = CALM) -> Array:
    edges = np.unique(np.sort(np.vstack([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]]), 1), axis=0)
    a, b = edges.T
    weight = np.exp(-(np.linalg.norm(points[a] - points[b], axis=1) / reach) ** 2)
    summed = np.stack([normals[:, k] + np.bincount(a, weight * normals[b, k], len(points)) + np.bincount(b, weight * normals[a, k], len(points)) for k in range(3)], 1)
    summed[points[:, 0] < TINY['seam'], 0] = 0
    return unit(summed)


def cast(field: Field, start: Array, way: Array, reach: float, steps: int = CAST['steps']) -> tuple[Array, Array]:
    start, way = np.broadcast_arrays(np.asarray(start, float), np.asarray(way, float))
    way, t = unit(way), np.linspace(0, reach, steps)
    value = np.stack([field(start + way * k) for k in t], 1)
    turn = (value[:, 1:] > 0) != (value[:, :1] > 0)
    first = np.where(turn.any(1), np.argmax(turn, 1), steps - 2)
    low, high, begin = t[first], t[first + 1], value[:, 0] > 0
    for _ in range(CAST['halvings']):
        middle = (low + high) / 2
        same = (field(start + way * middle[:, None]) > 0) == begin
        low, high = np.where(same, middle, low), np.where(same, high, middle)
    points = start + way * ((low + high) / 2)[:, None]
    return points, -unit(gradient(field, points))


def netted(field: Field, low: Sequence[float], high: Sequence[float], cell: float, coarse: int = NET['coarse'], reach: float = NET['reach']) -> tuple[Array, Array]:
    origin = np.asarray(low, float)
    size = np.ceil((np.asarray(high, float) - origin) / (cell * coarse)).astype(int)
    blocks = np.stack(np.meshgrid(*[np.arange(n) for n in size], indexing='ij'), -1).reshape(-1, 3)
    blocks = blocks[np.abs(field(origin + (blocks + .5) * cell * coarse)) < cell * coarse * reach]
    corner = np.stack(np.meshgrid(*[np.arange(coarse + 1)] * 3, indexing='ij'), -1).reshape(-1, 3)
    grid = (blocks[:, None] * coarse + corner[None]).reshape(-1, 3)
    wide = size * coarse + 2
    keys, first = np.unique((grid[:, 0] * wide[1] + grid[:, 1]) * wide[2] + grid[:, 2], return_index=True)
    nodes = grid[first]
    value = field(origin + nodes * cell)
    find = lambda k: np.minimum(np.searchsorted(keys, k), len(keys) - 1)
    steps = np.array([wide[1] * wide[2], wide[2], 1])
    offset = CUBE @ steps
    around = np.stack([find(keys + o) for o in offset], 1)
    inside = value > 0
    marks = inside[around]
    cells = np.nonzero(np.all(keys[around] == keys[:, None] + offset, 1) & marks.any(1) & ~marks.all(1))[0]
    index = np.full(len(keys), -1)
    index[cells] = np.arange(len(cells))
    held = value[around[cells]]
    total, weight = np.zeros((len(cells), 3)), np.zeros(len(cells))
    for a, b in CUBE_EDGES:
        fa, fb = held[:, a], held[:, b]
        crossing = (fa > 0) != (fb > 0)
        t = np.where(crossing, fa / np.where(crossing, fa - fb, 1), 0)
        total += np.where(crossing[:, None], CUBE[a] + (CUBE[b] - CUBE[a]) * t[:, None], 0)
        weight += crossing
    points = origin + (nodes[cells] + total / weight[:, None]) * cell
    faces = []
    for k in range(3):
        u, v = steps[(k + 1) % 3], steps[(k + 2) % 3]
        ahead = find(keys + steps[k])
        crossing = np.nonzero((keys[ahead] == keys + steps[k]) & (inside != inside[ahead]))[0]
        wanted = [keys[crossing] - du * u - dv * v for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1))]
        spots = [find(key) for key in wanted]
        ring = np.stack([index[spot] for spot in spots])
        good = np.all(ring >= 0, 0) & np.all([keys[spot] == key for spot, key in zip(spots, wanted)], 0)
        a, b, c, d = ring[:, good]
        out = inside[crossing][good][:, None]
        faces += [np.where(out, np.stack([a, b, c], 1), np.stack([a, c, b], 1)), np.where(out, np.stack([a, c, d], 1), np.stack([a, d, c], 1))]
    return points, np.vstack(faces)
