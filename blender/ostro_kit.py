from __future__ import annotations
from collections.abc import Callable, Sequence
from math import ceil, cos, pi, radians, sin
from pathlib import Path
import json
import struct
import zlib
import numpy as np

Mesh = tuple[np.ndarray, np.ndarray, np.ndarray]
Spot = Sequence[float]
WRAP = np.array([[.89, .34], [-.51, .76], [.38, -.63]])
KINDS = {5126: ('<f4', 4), 5125: ('<u4', 4), 5123: ('<u2', 2), 5121: ('u1', 1)}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
WELD = 4
GRID = 10000
CREASE = 52
np.seterr(all='ignore')


def unit(ways: np.ndarray) -> np.ndarray:
    return ways / np.maximum(np.linalg.norm(ways, axis=-1, keepdims=True), 1e-12)


def ease(share: np.ndarray | float) -> np.ndarray | float:
    held = np.clip(share, 0, 1)
    return held * held * (3 - 2 * held)


def read_glb(path: Path) -> tuple[dict, list[dict]]:
    raw = path.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    doc, data = json.loads(raw[20:20 + size]), raw[28 + size:]

    def read(index: int) -> np.ndarray:
        accessor = doc['accessors'][index]
        view = doc['bufferViews'][accessor['bufferView']]
        kind, width = KINDS[accessor['componentType']]
        count, at = WIDTHS[accessor['type']], view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        step = view.get('byteStride', width * count)
        rows = np.lib.stride_tricks.as_strided(np.frombuffer(data, 'u1', step * (accessor['count'] - 1) + width * count, at), (accessor['count'], width * count), (step, 1))
        return np.frombuffer(rows.tobytes(), kind).reshape(-1, count)

    def local(node: dict) -> np.ndarray:
        if 'matrix' in node:
            return np.array(node['matrix'], float).reshape(4, 4).T
        x, y, z, w = node.get('rotation', [0, 0, 0, 1])
        turn = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
        made = np.eye(4)
        made[:3, :3], made[:3, 3] = turn * np.array(node.get('scale', [1, 1, 1])), node.get('translation', [0, 0, 0])
        return made

    parts: list[dict] = []

    def walk(index: int, up: np.ndarray) -> None:
        node = doc['nodes'][index]
        here = up @ local(node)
        if 'mesh' in node:
            for primitive in doc['meshes'][node['mesh']]['primitives']:
                names = primitive['attributes']
                parts.append(dict(
                    name=node['name'], material=doc['materials'][primitive['material']]['name'],
                    points=read(names['POSITION']) @ here[:3, :3].T + here[:3, 3], normals=unit(read(names['NORMAL']) @ np.linalg.inv(here[:3, :3])),
                    uv=read(names['TEXCOORD_0']).astype(float), tris=read(primitive['indices']).reshape(-1, 3).astype(int),
                ))
        for child in node.get('children', []):
            walk(child, here)

    for root in doc['scenes'][doc.get('scene', 0)]['nodes']:
        walk(root, np.eye(4))
    doc['data'] = data
    return doc, parts


def read_png(raw: bytes) -> np.ndarray:
    at, packed, width, height, kind = 8, b'', 0, 0, 0
    while at < len(raw):
        size, name = struct.unpack_from('>I', raw, at)[0], raw[at + 4:at + 8]
        if name == b'IHDR':
            width, height, _, kind = struct.unpack_from('>IIBB', raw, at + 8)
        if name == b'IDAT':
            packed += raw[at + 8:at + 8 + size]
        at += 12 + size
    deep = {0: 1, 2: 3, 4: 2, 6: 4}[kind]
    lines = np.frombuffer(zlib.decompress(packed), np.uint8).reshape(height, width * deep + 1)
    rows, before = np.zeros((height, width * deep), np.uint8), [0] * (width * deep)
    for y in range(height):
        mode, line = int(lines[y, 0]), lines[y, 1:].tolist()
        now = [0] * (width * deep)
        for i, value in enumerate(line):
            left, up, corner = now[i - deep] if i >= deep else 0, before[i], before[i - deep] if i >= deep else 0
            if mode == 4:
                near = left + up - corner
                a, b, c = abs(near - left), abs(near - up), abs(near - corner)
                guess = left if a <= b and a <= c else up if b <= c else corner
            else:
                guess = (0, left, up, (left + up) // 2)[mode]
            now[i] = (value + guess) & 255
        rows[y] = now
        before = now
    return rows.reshape(height, width, deep)


def welded(points: np.ndarray) -> np.ndarray:
    return np.unique(np.round(points, WELD), axis=0, return_inverse=True)[1].reshape(-1)


def islands(points: np.ndarray, tris: np.ndarray) -> np.ndarray:
    corner = welded(points)[tris]
    label = np.arange(corner.max() + 1)
    while True:
        low, fresh = label[corner].min(1), label.copy()
        for side in range(3):
            np.minimum.at(fresh, corner[:, side], low)
        fresh = fresh[fresh]
        if np.array_equal(fresh, label):
            return label[corner[:, 0]]
        label = fresh


def compact(mesh: Mesh, kept: np.ndarray) -> Mesh:
    points, normals, tris = mesh
    used, fresh = np.unique(tris[kept], return_inverse=True)
    return points[used], normals[used], fresh.reshape(-1, 3)


def joined(parts: Sequence[Mesh]) -> Mesh:
    held = [part for part in parts if len(part[2])]
    starts = np.cumsum([0, *(len(part[0]) for part in held)])
    return np.vstack([part[0] for part in held]), np.vstack([part[1] for part in held]), np.vstack([part[2] + start for part, start in zip(held, starts)])


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1, 1, 1])
    return mesh[0] * flip, mesh[1] * flip, mesh[2][:, ::-1]


def both(mesh: Mesh) -> Mesh:
    return joined([mesh, mirrored(mesh)])


def moved(mesh: Mesh, by: Spot) -> Mesh:
    return mesh[0] + np.array(by), mesh[1], mesh[2]


def turned(mesh: Mesh, turn: np.ndarray) -> Mesh:
    return mesh[0] @ turn.T, mesh[1] @ turn.T, mesh[2]


def faced(mesh: Mesh) -> Mesh:
    points, normals, tris = mesh
    a, b, c = (points[tris[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    solid = np.linalg.norm(across, axis=1) > 1e-12
    wrong = (across * normals[tris].sum(1)).sum(1) < 0
    return points, unit(normals), np.where(wrong[:, None], tris[:, ::-1], tris)[solid]


def ears(outline: np.ndarray) -> list[tuple[int, int, int]]:
    after = np.roll(outline, -1, 0)
    sense = np.sign((outline[:, 0] * after[:, 1] - after[:, 0] * outline[:, 1]).sum())
    left, found = list(range(len(outline))), []

    def cross(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> float:
        return float((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sense

    while len(left) > 3:
        best, choice = -1., None
        for k in range(len(left)):
            i, j, l = left[k - 1], left[k], left[(k + 1) % len(left)]
            a, b, c = outline[i], outline[j], outline[l]
            if cross(a, b, c) <= 1e-14:
                continue
            others = outline[[m for m in left if m not in (i, j, l)]]
            sides = [((q[0] - p[0]) * (others[:, 1] - p[1]) - (q[1] - p[1]) * (others[:, 0] - p[0])) * sense for p, q in ((a, b), (b, c), (c, a))]
            if ((sides[0] > -1e-12) & (sides[1] > -1e-12) & (sides[2] > -1e-12)).any():
                continue
            edges = [np.hypot(*(b - a)), np.hypot(*(c - b)), np.hypot(*(a - c))]
            quality = cross(a, b, c) / max(edges) ** 2
            if quality > best:
                best, choice = quality, k
        if choice is None:
            choice = 0
        found.append((left[choice - 1], left[choice], left[(choice + 1) % len(left)]))
        left.pop(choice)
    found.append((left[0], left[1], left[2]))
    return found if sense > 0 else [(a, c, b) for a, b, c in found]


def dressed(points: Sequence[Spot] | np.ndarray, faces: Sequence[Sequence[int]] | np.ndarray, crease: float = CREASE) -> Mesh:
    spots, tris, owner = np.asarray(points, float), [], []
    for index, face in enumerate(faces):
        if len(face) == 3:
            tris.append(tuple(face))
            owner.append(index)
        elif len(face) == 4:
            a, b, c, d = face
            if np.linalg.norm(spots[a] - spots[c]) <= np.linalg.norm(spots[b] - spots[d]):
                tris += [(a, b, c), (a, c, d)]
            else:
                tris += [(a, b, d), (b, c, d)]
            owner += [index, index]
        else:
            ring = spots[list(face)]
            normal = np.cross(ring, np.roll(ring, -1, 0)).sum(0)
            keep = [axis for axis in range(3) if axis != int(np.argmax(np.abs(normal)))]
            flat = ring[:, keep]
            for a, b, c in ears(flat):
                tri = (face[a], face[b], face[c])
                way = np.cross(spots[tri[1]] - spots[tri[0]], spots[tri[2]] - spots[tri[0]])
                tris.append(tri if way @ normal >= 0 else tri[::-1])
                owner.append(index)
    corner = np.array(tris)
    across = np.cross(spots[corner[:, 1]] - spots[corner[:, 0]], spots[corner[:, 2]] - spots[corner[:, 0]])
    total = np.zeros((len(faces), 3))
    np.add.at(total, np.array(owner), across)
    way, area, limit = unit(total), np.linalg.norm(total, axis=1), cos(radians(crease))
    near: list[set[int]] = [set() for _ in spots]
    for index, face in enumerate(faces):
        for vertex in face:
            near[vertex].add(index)
    made: dict[tuple, int] = {}
    rows, ways, fresh = [], [], np.zeros_like(corner)
    for row, (tri, index) in enumerate(zip(corner, owner)):
        for side, vertex in enumerate(tri):
            kept = tuple(sorted(other for other in near[vertex] if way[other] @ way[index] >= limit)) or (index,)
            key = (int(vertex), kept)
            if key not in made:
                made[key] = len(rows)
                rows.append(spots[vertex])
                ways.append((way[list(kept)] * area[list(kept)][:, None]).sum(0))
            fresh[row, side] = made[key]
    solid = np.linalg.norm(across, axis=1) > 1e-13
    return np.array(rows), unit(np.array(ways)), fresh[solid]


def shell(rows: np.ndarray, around: bool, ends: tuple[bool, bool] = (False, False), crease: float = CREASE) -> Mesh:
    count, width = rows.shape[:2]
    faces: list[tuple[int, ...]] = [(i * width + k, i * width + (k + 1) % width, (i + 1) * width + (k + 1) % width, (i + 1) * width + k) for i in range(count - 1) for k in range(width if around else width - 1)]
    if ends[0]:
        faces.append(tuple(range(width))[::-1])
    if ends[1]:
        faces.append(tuple(range((count - 1) * width, count * width)))
    return dressed(rows.reshape(-1, 3), faces, crease)


def outward(mesh: Mesh) -> Mesh:
    points, normals, tris = mesh
    a, b, c = (points[tris[:, side]] for side in range(3))
    return mesh if (np.cross(a, b) * c).sum() >= 0 else (points, -normals, tris[:, ::-1])


def slab(outline: Sequence[Spot], low: float, high: float, bevel: float, place: Callable[[np.ndarray, float], np.ndarray]) -> Mesh:
    flat = np.array(outline, float)
    if (flat[:, 0] * np.roll(flat[:, 1], -1) - np.roll(flat[:, 0], -1) * flat[:, 1]).sum() < 0:
        flat = flat[::-1]
    inner = inset(flat, bevel)
    rows = [place(inner, low), place(flat, low + bevel), place(flat, high - bevel), place(inner, high)] if bevel else [place(flat, low), place(flat, high)]
    return outward(shell(np.array(rows), True, (True, True)))


def inset(outline: np.ndarray, by: float) -> np.ndarray:
    before, after = unit(outline - np.roll(outline, 1, 0)), unit(np.roll(outline, -1, 0) - outline)
    left, right = np.stack([-before[:, 1], before[:, 0]], 1), np.stack([-after[:, 1], after[:, 0]], 1)
    share = np.maximum(1 + (left * right).sum(1), .35)
    return outline + (left + right) / share[:, None] * by


def rounded(corners: Sequence[Spot], closed: bool = True, arc: float = .5) -> np.ndarray:
    spots, found = [np.array(corner[:2], float) for corner in corners], []
    count = len(spots)
    for i, here in enumerate(spots):
        radius = corners[i][2] if len(corners[i]) > 2 else 0
        if radius <= 0 or (not closed and i in (0, count - 1)):
            found.append(here)
            continue
        into, away = unit(here - spots[i - 1]), unit(spots[(i + 1) % count] - here)
        turn = float(np.arctan2(into[0] * away[1] - into[1] * away[0], into @ away))
        steps, sense = max(1, ceil(abs(turn) / arc)), np.sign(turn)
        centre = here - into * radius * np.tan(abs(turn) / 2) + np.array([-into[1], into[0]]) * radius * sense
        for step in range(steps + 1):
            angle = turn * step / steps
            way = np.array([into[0] * cos(angle) - into[1] * sin(angle), into[0] * sin(angle) + into[1] * cos(angle)])
            found.append(centre - np.array([-way[1], way[0]]) * radius * sense)
    return np.array(found)


def spread(path: np.ndarray, pitch: float, closed: bool = False) -> np.ndarray:
    ends = np.vstack([path, path[:1]]) if closed else path
    found = []
    for a, b in zip(ends, ends[1:]):
        pieces = max(1, ceil(np.linalg.norm(b - a) / pitch))
        found += [a + (b - a) * k / pieces for k in range(pieces)]
    return np.array(found if closed else [*found, ends[-1]])


def lathe(profile: Sequence[Spot], sides: int, crease: float = 40, closed: bool = False) -> Mesh:
    angle = np.arange(sides) * 2 * pi / sides
    ring = np.stack([np.zeros(sides), np.cos(angle), np.sin(angle)], 1)
    rows = np.array([ring * r + np.array([x, 0, 0]) for x, r in profile])
    made = shell(np.concatenate([rows, rows[:1]]) if closed else rows, True, crease=crease)
    return made


def swept(path: np.ndarray, section: np.ndarray, back: np.ndarray, ends: bool = True, crease: float = CREASE) -> Mesh:
    along = unit(np.gradient(path, axis=0))
    out = unit(back - along * (along * back).sum(1)[:, None])
    up = np.cross(along, out)
    up = np.where(up[:, 1:2] < 0, -up, up)
    rows = path[:, None] + out[:, None] * section[None, :, :1] + up[:, None] * section[None, :, 1:]
    return outward(shell(rows, True, (ends, ends), crease))


class Skin:
    def __init__(self, mesh: Mesh) -> None:
        points, normals, tris = mesh
        self.corner, self.normals = points[tris], normals[tris]
        self.low, self.high = self.corner.min(1), self.corner.max(1)

    def hit(self, spot: Spot, axis: int, sense: int, start: float) -> tuple[np.ndarray, np.ndarray] | None:
        a, b = [k for k in range(3) if k != axis]
        near = np.flatnonzero((self.low[:, a] <= spot[0]) & (self.high[:, a] >= spot[0]) & (self.low[:, b] <= spot[1]) & (self.high[:, b] >= spot[1]))
        if not len(near):
            return None
        p, q, r = (self.corner[near, k] for k in range(3))
        area = (q[:, a] - p[:, a]) * (r[:, b] - p[:, b]) - (q[:, b] - p[:, b]) * (r[:, a] - p[:, a])
        v = ((spot[0] - p[:, a]) * (r[:, b] - p[:, b]) - (spot[1] - p[:, b]) * (r[:, a] - p[:, a])) / area
        w = ((q[:, a] - p[:, a]) * (spot[1] - p[:, b]) - (q[:, b] - p[:, b]) * (spot[0] - p[:, a])) / area
        u = 1 - v - w
        inside = (np.minimum(np.minimum(u, v), w) >= -1e-9) & np.isfinite(area) & (np.abs(area) > 1e-14)
        deep = u * p[:, axis] + v * q[:, axis] + w * r[:, axis]
        inside &= (deep - start) * sense > 0
        if not inside.any():
            return None
        best = np.flatnonzero(inside)[np.argmin((deep[inside] - start) * sense)]
        share = np.array([u[best], v[best], w[best]])
        return share @ self.corner[near[best]], unit(share @ self.normals[near[best]])


def cleaved(mesh: Mesh, side: np.ndarray, picked: np.ndarray | None = None) -> Mesh:
    points, normals, tris = mesh
    side = np.where(np.abs(side) < 1e-6, 0, side)
    crossed = (side[tris].min(1) < 0) & (side[tris].max(1) > 0)
    if picked is not None:
        crossed &= picked
    made: dict[tuple[int, int], int] = {}
    fresh: list[tuple[int, int, int]] = []

    def between(a: int, b: int) -> int:
        return made.setdefault((min(a, b), max(a, b)), len(points) + len(made))

    for tri in tris[crossed]:
        signs = np.sign(side[tri])
        lone = int(np.flatnonzero(signs == 0 if (signs == 0).any() else signs == -np.sign(signs.sum()))[0])
        a, b, c = (int(corner) for corner in np.roll(tri, -lone))
        if side[a] == 0:
            fresh += [(a, b, between(b, c)), (a, between(b, c), c)]
        else:
            fresh += [(a, between(a, b), between(a, c)), (between(a, b), b, c), (between(a, b), c, between(a, c))]
    if not fresh:
        return mesh
    ends = np.array(list(made), int)
    share = (side[ends[:, 0]] / (side[ends[:, 0]] - side[ends[:, 1]]))[:, None]
    grown = [np.vstack([value, value[ends[:, 0]] * (1 - share) + value[ends[:, 1]] * share]) for value in (points, normals)]
    return grown[0], unit(grown[1]), np.vstack([tris[~crossed], np.array(fresh, int)])


def pierced(mesh: Mesh, outline: Sequence[Spot], picked: Callable[[Mesh], np.ndarray], axes: tuple[int, int] = (0, 1)) -> Mesh:
    ring = np.array([corner[:2] for corner in outline], float)
    if (ring[:, 0] * np.roll(ring[:, 1], -1) - np.roll(ring[:, 0], -1) * ring[:, 1]).sum() < 0:
        ring = ring[::-1]

    def sides(points: np.ndarray, k: int) -> np.ndarray:
        a, b = ring[k], ring[(k + 1) % len(ring)]
        way = unit(b - a)
        return way[0] * (points[:, axes[1]] - a[1]) - way[1] * (points[:, axes[0]] - a[0])

    for k in range(len(ring)):
        mesh = cleaved(mesh, sides(mesh[0], k), picked(mesh))
    middle = mesh[0][mesh[2]].mean(1)
    inside = np.all([sides(middle, k) > 0 for k in range(len(ring))], axis=0) & picked(mesh)
    return compact(mesh, ~inside)


def refined(mesh: Mesh, wanted: Callable[[Mesh, np.ndarray], np.ndarray], rounds: int = 5) -> Mesh:
    points, normals, tris = mesh
    for _ in range(rounds):
        corner = welded(points)
        edges = np.stack([tris, np.roll(tris, -1, 1)], -1).reshape(-1, 2)
        ends, row = np.unique(np.sort(edges, 1), axis=0, return_inverse=True)
        pair = np.unique(np.sort(corner[ends], 1), axis=0, return_inverse=True)[1].reshape(-1)
        asked = np.zeros(pair.max() + 1, bool)
        np.logical_or.at(asked, pair, wanted((points, normals, tris), ends))
        split = asked[pair][row.reshape(-1)].reshape(-1, 3)
        if not split.any():
            break
        made: dict[tuple[int, int], int] = {}
        fresh_points, fresh_normals, fresh = [], [], []

        def between(a: int, b: int) -> int:
            key = (min(a, b), max(a, b))
            if key not in made:
                made[key] = len(points) + len(made)
                fresh_points.append((points[a] + points[b]) / 2)
                fresh_normals.append(normals[a] + normals[b])
            return made[key]

        for tri, cut in zip(tris[split.any(1)].tolist(), split[split.any(1)].tolist()):
            while not (cut[0] and (cut[1] or not cut[2])):
                tri, cut = tri[1:] + tri[:1], cut[1:] + cut[:1]
            a, b, c = tri
            ab = between(a, b)
            if cut[1] and cut[2]:
                bc, ca = between(b, c), between(c, a)
                fresh += [(a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca)]
            elif cut[1]:
                bc = between(b, c)
                fresh += [(ab, b, bc), (a, ab, bc), (a, bc, c)]
            else:
                fresh += [(a, ab, c), (ab, b, c)]
        points, normals = np.vstack([points, fresh_points]), unit(np.vstack([normals, fresh_normals]))
        tris = np.vstack([tris[~split.any(1)], np.array(fresh, int)])
    return points, normals, tris


def honeycomb(inside: Callable[[np.ndarray], np.ndarray], box: Sequence[float], cell: float, rib: float, deep: float, place: Callable[[np.ndarray, float], np.ndarray]) -> Mesh:
    left, right, low, high = box
    across, step = cell, cell * 3 ** .5 / 2
    parts: list[Mesh] = []
    probe = np.array([[0., 0.], [cell, 0.], [0., cell]]) + ((left + right) / 2, (low + high) / 2)
    front, into = place(probe, 0), place(probe[:1], deep)
    hidden = np.cross(front[1] - front[0], front[2] - front[0]) @ (into[0] - front[0]) > 0
    for row in range(int((high - low) / step) + 2):
        for column in range(int((right - left) / across) + 2):
            centre = np.array([left + (column + .5 * (row % 2)) * across, low + row * step])
            angle = np.arange(6) * pi / 3 + pi / 6
            ring = centre + np.stack([np.cos(angle), np.sin(angle)], 1) * cell / 3 ** .5
            hole = centre + (ring - centre) * (1 - rib / cell)
            if inside(ring).sum() < 4:
                continue
            for k in range(6):
                pair = [k, (k + 1) % 6]
                if not inside(ring[pair]).all():
                    continue
                front, inner = place(ring[pair], 0), place(hole[pair], 0)
                back = place(hole[pair], deep)
                faces = [(0, 1, 3, 2), (2, 3, 5, 4)]
                parts.append(dressed(np.vstack([front, inner, back]), [face[::-1] for face in faces] if hidden else faces, 30))
    return joined(parts) if parts else (np.zeros((0, 3)), np.zeros((0, 3)), np.zeros((0, 3), int))


def write_glb(path: Path, nodes: Sequence[tuple[str, str, Mesh, np.ndarray | None]], finishes: dict[str, dict]) -> None:
    data, views, accessors, meshes, listed, names = bytearray(), [], [], [], [], list(finishes)

    def append(values: np.ndarray, kind: str, target: int) -> int:
        data.extend(bytes(-len(data) % 4))
        raw = values.tobytes()
        views.append(dict(buffer=0, byteOffset=len(data), byteLength=len(raw), target=target))
        data.extend(raw)
        accessor = dict(bufferView=len(views) - 1, componentType=5125 if values.dtype == np.uint32 else 5126, count=len(values), type=kind)
        if kind == 'VEC3':
            accessor['min'], accessor['max'] = values.min(0).tolist(), values.max(0).tolist()
        accessors.append(accessor)
        return len(accessors) - 1

    for name, material, (points, normals, tris), shade in nodes:
        points = np.round(points * GRID) / GRID
        attributes = dict(POSITION=append(points.astype('<f4'), 'VEC3', 34962), NORMAL=append(normals.astype('<f4'), 'VEC3', 34962), TEXCOORD_0=append((points @ WRAP).astype('<f4'), 'VEC2', 34962))
        if shade is not None:
            attributes['_AO'] = append(shade.astype('<f4'), 'SCALAR', 34962)
        meshes.append(dict(name=name, primitives=[dict(attributes=attributes, indices=append(tris.reshape(-1).astype(np.uint32), 'SCALAR', 34963), material=names.index(material))]))
        listed.append(dict(name=name, mesh=len(meshes) - 1))
    data.extend(bytes(-len(data) % 4))
    doc = dict(
        asset=dict(version='2.0'), scene=0, scenes=[dict(nodes=list(range(len(listed))))], nodes=listed, meshes=meshes, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(data))],
        materials=[dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[*look['colour'], look.get('alpha', 1)], metallicFactor=look['metal'], roughnessFactor=look['rough']), **({'alphaMode': 'BLEND'} if 'alpha' in look else {})) for name, look in finishes.items()],
    )
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    path.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(data), len(text), b'JSON') + text + struct.pack('<I4s', len(data), b'BIN\0') + data)
