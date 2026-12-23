from __future__ import annotations
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
from pathlib import Path
import json
import struct
import numpy as np

Array = np.ndarray


@dataclass(frozen=True)
class Mesh:
    name: str
    material: str
    points: Array
    normals: Array
    uv: Array
    faces: Array


def unit(rows: Array) -> Array:
    return rows / np.maximum(np.linalg.norm(rows, axis=-1, keepdims=True), 1e-12)


def ramp(low: float, high: float, value: Array | float) -> Array:
    t = np.clip((np.asarray(value, float) - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def grids(meshes: Sequence[Mesh], name: str, material: str | None = None) -> Mesh:
    offset, faces = 0, []
    for mesh in meshes:
        faces.append(mesh.faces + offset)
        offset += len(mesh.points)
    return Mesh(name, material or meshes[0].material, np.vstack([m.points for m in meshes]), np.vstack([m.normals for m in meshes]), np.vstack([m.uv for m in meshes]), np.vstack(faces))


def compact(mesh: Mesh) -> Mesh:
    used, faces = np.unique(mesh.faces, return_inverse=True)
    return replace(mesh, points=mesh.points[used], normals=mesh.normals[used], uv=mesh.uv[used], faces=faces.reshape(-1, 3))


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1, 1, 1])
    return replace(mesh, points=mesh.points * flip, normals=mesh.normals * flip, faces=mesh.faces[:, ::-1])


def face_normals(points: Array, faces: Array) -> Array:
    a, b, c = (points[faces[:, k]] for k in range(3))
    return np.cross(b - a, c - a)


def smoothed(points: Array, faces: Array, crease: float) -> tuple[Array, Array, Array]:
    way = face_normals(points, faces)
    area = np.linalg.norm(way, axis=1)
    keep = area > 1e-14
    faces, way = faces[keep], way[keep]
    flat = unit(way)
    key = np.round(points * 1e5).astype(np.int64)
    _, spot = np.unique(key, axis=0, return_inverse=True)
    spot = spot.reshape(-1)
    corner = spot[faces].reshape(-1)
    owner = np.repeat(np.arange(len(faces)), 3)
    p = points[faces]
    ways = [unit(p[:, (k + 1) % 3] - p[:, k]) for k in range(3)]
    angle = np.stack([np.arccos(np.clip(-(ways[k] * ways[(k + 2) % 3]).sum(1), -1, 1)) for k in range(3)], 1).reshape(-1)
    order = np.argsort(corner, kind='stable')
    starts = np.searchsorted(corner[order], np.arange(corner.max() + 2))
    out = np.empty((len(corner), 3))
    limit = np.cos(crease)
    count = np.diff(starts)
    for size in np.unique(count):
        if size == 0:
            continue
        rows = np.nonzero(count == size)[0]
        spots = order[starts[rows][:, None] + np.arange(size)]
        near = flat[owner[spots]]
        weight = near * angle[spots][..., None]
        agree = np.einsum('nik,njk->nij', near, near) >= limit
        out[spots] = np.einsum('nij,njk->nik', agree, weight)
    out = unit(out)
    rows = np.hstack([np.round(points[faces.reshape(-1)] * 1e6), np.round(out * 2e3), faces.reshape(-1)[:, None]]).astype(np.int64)
    _, first, index = np.unique(rows, axis=0, return_index=True, return_inverse=True)
    return first, out[first], index.reshape(-1, 3)


def shaped(name: str, material: str, points: Array, faces: Array, crease: float = .6, uv: Array | None = None) -> Mesh:
    points, faces = np.asarray(points, float), np.asarray(faces, int)
    area = np.linalg.norm(face_normals(points, faces), axis=1)
    faces = faces[area > 1e-14]
    first, normals, index = smoothed(points, faces, crease)
    source = faces.reshape(-1)[first]
    return Mesh(name, material, points[source], normals, uv[source] if uv is not None else np.zeros((len(source), 2)), index)


def quads(rows: int, columns: int, closed: bool = False, flip: bool = False) -> Array:
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(columns if closed else columns - 1), indexing='ij')
    a, b = r * columns + c, r * columns + (c + 1) % columns
    d, e = a + columns, b + columns
    faces = np.stack([np.stack([a, d, b], -1), np.stack([b, d, e], -1)], -2).reshape(-1, 3)
    return faces[:, ::-1] if flip else faces


def triangulate(loop: Sequence[int]) -> Array:
    return np.array([(loop[0], loop[k], loop[k + 1]) for k in range(1, len(loop) - 1)])


def clip(mesh: Mesh, field: Array) -> tuple[Mesh, Array]:
    inside = field >= 0
    count = inside[mesh.faces].sum(1)
    whole = mesh.faces[count == 3]
    cut = mesh.faces[(count == 1) | (count == 2)]
    if not len(cut):
        return compact(replace(mesh, faces=whole)), np.empty((0, 2, 3))
    single = np.where(count[(count == 1) | (count == 2)] == 1, True, False)
    marks = inside[cut]
    lone = np.where(single, np.argmax(marks, 1), np.argmin(marks, 1))
    rows = np.arange(len(cut))
    a, b, c = cut[rows, lone], cut[rows, (lone + 1) % 3], cut[rows, (lone + 2) % 3]
    pairs = np.sort(np.vstack([np.stack([a, b], 1), np.stack([a, c], 1)]), axis=1)
    edges, index = np.unique(pairs, axis=0, return_inverse=True)
    index = index.reshape(-1)
    fa, fb = field[edges[:, 0]], field[edges[:, 1]]
    t = (fa / (fa - fb))[:, None]
    blend = lambda rows: rows[edges[:, 0]] * (1 - t) + rows[edges[:, 1]] * t
    base = len(mesh.points)
    points, normals, uv = np.vstack([mesh.points, blend(mesh.points)]), np.vstack([mesh.normals, unit(blend(mesh.normals))]), np.vstack([mesh.uv, blend(mesh.uv)])
    ab, ac = index[:len(cut)] + base, index[len(cut):] + base
    faces = [whole, np.stack([a, ab, ac], 1)[single]]
    pair = ~single
    faces += [np.stack([ab, b, c], 1)[pair], np.stack([ab, c, ac], 1)[pair]]
    rim = np.where(single[:, None], np.stack([ab, ac], 1), np.stack([ac, ab], 1))
    fresh = replace(mesh, points=points, normals=normals, uv=uv, faces=np.vstack(faces))
    return compact(fresh), points[rim]


def chains(edges: Array, snap: float = 1e-5) -> list[Array]:
    if not len(edges):
        return []
    flat = edges.reshape(-1, 3)
    _, first, index = np.unique(np.round(flat / snap).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    index = index.reshape(-1, 2)
    follow: dict[int, list[int]] = {}
    arrive: dict[int, int] = {}
    for a, b in index:
        if a != b:
            follow.setdefault(int(a), []).append(int(b))
            arrive[int(b)] = arrive.get(int(b), 0) + 1
    found = []
    starts = [a for a in follow if arrive.get(a, 0) == 0] + list(follow)
    for start in starts:
        while follow.get(start):
            line, at = [start], start
            while follow.get(at):
                at = follow[at].pop()
                line.append(at)
                if at == start:
                    break
            if len(line) > 2:
                found.append(flat[first[line]])
    return found


def spaced(line: Array, step: float | None = None, count: int | None = None, closed: bool = False) -> Array:
    line = np.asarray(line, float)
    if closed and np.linalg.norm(line[0] - line[-1]) > 1e-9:
        line = np.vstack([line, line[:1]])
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    keep = np.concatenate([[True], np.diff(along) > 1e-9])
    line, along = line[keep], along[keep]
    total = along[-1]
    size = count or max(2, int(round(total / (step or total))) + 1)
    at = np.linspace(0, total, size)
    return np.stack([np.interp(at, along, line[:, k]) for k in range(line.shape[1])], 1)


def curve(knots: Sequence[Sequence[float]], at: Array) -> Array:
    rows = np.asarray(knots, float)
    x, y = rows[:, 0], rows[:, 1:]
    h = np.diff(x)
    slope = np.diff(y, axis=0) / h[:, None]
    size = len(x)
    matrix, right = np.zeros((size, size)), np.zeros((size, y.shape[1]))
    matrix[0, 0] = matrix[-1, -1] = 1
    for i in range(1, size - 1):
        matrix[i, i - 1:i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        right[i] = 6 * (slope[i] - slope[i - 1])
    bend = np.linalg.solve(matrix, right)
    at = np.asarray(at, float)
    i = np.clip(np.searchsorted(x, at) - 1, 0, size - 2)
    a, b, w = x[i + 1] - at, at - x[i], h[i]
    a, b, w = a[..., None], b[..., None], w[..., None]
    value = (bend[i] * a ** 3 + bend[i + 1] * b ** 3) / (6 * w) + (y[i] / w - bend[i] * w / 6) * a + (y[i + 1] / w - bend[i + 1] * w / 6) * b
    return value[..., 0] if y.shape[1] == 1 else value


def steady(knots: Sequence[Sequence[float]], at: Array) -> Array:
    rows = np.asarray(knots, float)
    x, y = rows[:, 0], rows[:, 1]
    h, d = np.diff(x), np.diff(y) / np.diff(x)
    m = np.empty(len(x))
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, len(x) - 1):
        m[i] = 0 if d[i - 1] * d[i] <= 0 else 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i])
    at = np.clip(np.asarray(at, float), x[0], x[-1])
    i = np.clip(np.searchsorted(x, at) - 1, 0, len(x) - 2)
    t = (at - x[i]) / h[i]
    return (2 * t ** 3 - 3 * t ** 2 + 1) * y[i] + (t ** 3 - 2 * t ** 2 + t) * h[i] * m[i] + (-2 * t ** 3 + 3 * t ** 2) * y[i + 1] + (t ** 3 - t ** 2) * h[i] * m[i + 1]


def lathe(name: str, material: str, profile: Sequence[Sequence[float]], steps: int = 48, crease: float = .5, turns: Callable[[Array, Array], Array] | None = None) -> Mesh:
    rows = np.asarray(profile, float)
    turn = np.arange(steps) / steps * 2 * np.pi
    z, r = np.repeat(rows[:, 0], steps), np.repeat(rows[:, 1], steps)
    t = np.tile(turn, len(rows))
    points = np.stack([r * np.cos(t), r * np.sin(t), z], 1)
    if turns:
        points = turns(points, t)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=1))])
    uv = np.stack([t / 2 / np.pi, np.repeat(along, steps)], 1)
    return shaped(name, material, points, quads(len(rows), steps, closed=True, flip=True), crease, uv)


def moved(mesh: Mesh, matrix: Array | None = None, shift: Sequence[float] = (0, 0, 0)) -> Mesh:
    points, normals, faces = mesh.points, mesh.normals, mesh.faces
    if matrix is not None:
        points = points @ matrix.T
        normals = unit(normals @ np.linalg.inv(matrix))
        if np.linalg.det(matrix) < 0:
            faces = faces[:, ::-1]
    return replace(mesh, points=points + np.asarray(shift, float), normals=normals, faces=faces)


def frame(forward: Sequence[float], up: Sequence[float] = (0, 1, 0)) -> Array:
    f = unit(np.asarray(forward, float))
    r = unit(np.cross(np.asarray(up, float), f))
    return np.stack([r, np.cross(f, r), f], 1)


def scored(mesh: Mesh, field: Array) -> Mesh:
    halves = [clip(mesh, field)[0], clip(mesh, -field)[0]]
    halves = [half for half in halves if len(half.faces)]
    return grids(halves, mesh.name, mesh.material)


def write_glb(path: Path, meshes: Sequence[Mesh], shades: Sequence[Array] | None = None) -> None:
    blob, views, accessors, nodes, shapes, names = bytearray(), [], [], [], [], []

    def store(rows: Array, kind: int, wide: str, target: int, box: bool = False) -> int:
        while len(blob) % 4:
            blob.append(0)
        data = rows.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target})
        blob.extend(data)
        entry = {'bufferView': len(views) - 1, 'componentType': kind, 'count': len(rows), 'type': wide}
        if box:
            entry['min'], entry['max'] = rows.min(0).tolist(), rows.max(0).tolist()
        accessors.append(entry)
        return len(accessors) - 1

    for order, mesh in enumerate(meshes):
        if not len(mesh.faces):
            continue
        if mesh.material not in names:
            names.append(mesh.material)
        attributes = {'POSITION': store(mesh.points.astype(np.float32), 5126, 'VEC3', 34962, True), 'NORMAL': store(unit(mesh.normals).astype(np.float32), 5126, 'VEC3', 34962), 'TEXCOORD_0': store(mesh.uv.astype(np.float32), 5126, 'VEC2', 34962)}
        if shades is not None:
            attributes['_AO'] = store(np.asarray(shades[order], np.float32), 5126, 'SCALAR', 34962)
        index = store(mesh.faces.reshape(-1).astype(np.uint32), 5125, 'SCALAR', 34963)
        shapes.append({'name': mesh.name, 'primitives': [{'attributes': attributes, 'indices': index, 'material': names.index(mesh.material)}]})
        nodes.append({'name': mesh.name, 'mesh': len(shapes) - 1})
    while len(blob) % 4:
        blob.append(0)
    head = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': shapes, 'materials': [{'name': name} for name in names], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))


def solid(name: str, material: str, points: Array, faces: Array, crease: float = .6) -> Mesh:
    a, b, c = (points[faces[:, k]] for k in range(3))
    volume = np.einsum('ij,ij->i', a, np.cross(b, c)).sum()
    return shaped(name, material, points, faces if volume > 0 else faces[:, ::-1], crease)


def swept(name: str, material: str, path: Array, across: Array, up: Array, profile: Sequence[Sequence[float]], crease: float = .6, closed: bool = False, ends: bool = True, scale: Array | None = None) -> Mesh:
    rows, count = np.asarray(profile, float), len(profile)
    across, up = np.broadcast_to(across, path.shape), np.broadcast_to(up, path.shape)
    size = np.ones(len(path)) if scale is None else scale
    points = (path[:, None] + across[:, None] * (rows[None, :, :1] * size[:, None, None]) + up[:, None] * (rows[None, :, 1:] * size[:, None, None])).reshape(-1, 3)
    if closed:
        faces = quads(len(path) + 1, count, closed=True) % len(points)
        return solid(name, material, points, faces, crease)
    faces = [quads(len(path), count, closed=True)]
    if ends:
        first, last = np.arange(count), np.arange(count) + (len(path) - 1) * count
        faces += [triangulate(first), triangulate(last[::-1])]
    return solid(name, material, points, np.vstack(faces), crease)


def plate(name: str, material: str, loop: Array, thick: float, bevel: float, place: Callable[[Array, float], Array], crease: float = .5) -> Mesh:
    loop = np.asarray(loop, float)
    way = unit(np.roll(loop, -1, 0) - np.roll(loop, 1, 0))
    area = (loop[:, 0] * np.roll(loop[:, 1], -1) - np.roll(loop[:, 0], -1) * loop[:, 1]).sum()
    inward = np.stack([-way[:, 1], way[:, 0]], 1) * (1 if area > 0 else -1)
    half, count = thick / 2, len(loop)
    rings = [place(loop + inward * bevel, -half), place(loop, -half + bevel), place(loop, half - bevel), place(loop + inward * bevel, half)]
    middle = loop.mean(0)[None]
    points = np.vstack([*rings, place(middle, -half), place(middle, half)])
    around = np.arange(count)
    after = (around + 1) % count
    faces = [quads(4, count, closed=True), np.stack([after, around, np.full(count, 4 * count)], 1)[:, ::-1], np.stack([around + 3 * count, after + 3 * count, np.full(count, 4 * count + 1)], 1)[:, ::-1]]
    return solid(name, material, points, np.vstack(faces), crease)
