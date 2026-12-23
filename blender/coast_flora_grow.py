from collections.abc import Callable
from dataclasses import dataclass
import json
from math import pi
from pathlib import Path

import numpy as np

from coast_flora_atlas import ATLAS, WOOD
from coast_flora_core import Array, Part, empty_part, frame, grid_faces, join, split_quads, surface_normals, unit, value_noise

GROW = {
    'pipe': 2.35,
    'patience': 70,
    'jitter': 0.16,
    'crown_share': 0.55,
    'inset': 0.02,
    'card_flex': 0.12,
}

Outward = Callable[[Array], Array]


@dataclass
class Cells:
    book: dict[str, dict[str, object]]

    def family(self, name: str) -> list[str]:
        return [key for key, cell in self.book.items() if cell['family'] == name]


def load_cells(work: Path) -> Cells:
    return Cells(json.loads((work / 'cells.json').read_text()))


@dataclass
class Tree:
    points: Array
    parent: Array
    radius: Array
    tips: Array
    depth: Array

    @property
    def heading(self) -> Array:
        safe = np.maximum(self.parent, 0)
        raw = self.points - self.points[safe]
        raw[self.parent < 0] = (0, 0, 1)
        return unit(raw)


@dataclass
class Lobe:
    centre: Array
    size: Array


def in_lobes(lobes: list[Lobe], count: int, shell: float, rng: np.random.Generator, floor: float = 0.0) -> Array:
    volume = np.array([np.prod(lobe.size) for lobe in lobes]) ** (2 / 3)
    kept: list[Array] = []
    while sum(len(block) for block in kept) < count:
        picks = rng.choice(len(lobes), count, p=volume / volume.sum())
        centres = np.array([lobe.centre for lobe in lobes])[picks]
        sizes = np.array([lobe.size for lobe in lobes])[picks]
        way = unit(rng.normal(size=(count, 3)))
        rough = 1 + 0.16 * value_noise(way + picks[:, None] * 3.1, 1.6, 7)
        spots = centres + way * sizes * (rng.random((count, 1)) ** shell) * rough[:, None]
        buried = np.zeros(count, bool)
        for index, lobe in enumerate(lobes):
            buried |= (picks != index) & (np.linalg.norm((spots - lobe.centre) / lobe.size, axis=1) < 0.72) & (rng.random(count) < 0.8)
        kept.append(spots[~buried & (spots[:, 2] > floor)])
    return np.concatenate(kept)[:count]


def lobe_outward(lobes: list[Lobe], sink: float = 0.0, rise: float = 0.0) -> Outward:
    centres = np.array([lobe.centre for lobe in lobes])
    sizes = np.array([lobe.size for lobe in lobes])
    heart = centres.mean(0) - np.array([0, 0, sink])

    def outward(points: Array) -> Array:
        offset = (points[:, None] - centres[None]) / sizes[None]
        nearness = np.exp(-2.2 * np.linalg.norm(offset, axis=2))
        local = (offset / sizes[None] * nearness[..., None]).sum(1)
        whole = unit(points - heart)
        return unit(unit(local) * 0.6 + whole * 0.6 + np.array([0, 0, rise]))
    return outward


def colonise(goals: Array, stems: list[Array], step: float, reach: float, kill: float, lift: float, rng: np.random.Generator,
             limit: int = 9000) -> Tree:
    points: list[Array] = []
    parent: list[int] = []
    for stem in stems:
        for index, spot in enumerate(stem):
            parent.append(len(points) - 1 if index else -1)
            points.append(np.asarray(spot, float))
    cloud = np.array(points)
    distance = np.linalg.norm(goals[:, None] - cloud[None], axis=2)
    nearest, best = distance.argmin(1), distance.min(1)
    alive = np.ones(len(goals), bool)
    idle = 0
    while alive.any() and len(points) < limit and idle < GROW['patience']:
        active = alive & (best < reach)
        if not active.any():
            reach *= 1.4
            idle += 1
            continue
        hosts, slot = np.unique(nearest[active], return_inverse=True)
        pull = np.zeros((len(hosts), 3))
        np.add.at(pull, slot, unit(goals[active] - cloud[nearest[active]]))
        way = unit(unit(pull) + np.array([0, 0, lift]) + rng.normal(0, GROW['jitter'], pull.shape))
        fresh = cloud[hosts] + way * step
        gap = np.linalg.norm(fresh[:, None] - cloud[None, -4000:], axis=2).min(1)
        good = gap > step * 0.35
        if not good.any():
            stuck = np.nonzero(active)[0]
            alive[stuck] = False
            continue
        fresh, hosts = fresh[good], hosts[good]
        start = len(points)
        points.extend(fresh)
        parent.extend(hosts.tolist())
        cloud = np.array(points)
        distance = np.linalg.norm(goals[:, None] - fresh[None], axis=2)
        closer = distance.min(1) < best
        nearest[closer] = start + distance.argmin(1)[closer]
        best = np.minimum(best, distance.min(1))
        before = int(alive.sum())
        alive &= best > kill
        idle = 0 if alive.sum() < before else idle + 1
    return measure(cloud, np.array(parent))


def measure(points: Array, parent: Array, twig: float = 1.0) -> Tree:
    tips = np.zeros(len(points))
    has_child = np.zeros(len(points), bool)
    has_child[parent[parent >= 0]] = True
    tips[~has_child] = 1
    depth = np.zeros(len(points))
    for index in range(len(points) - 1, -1, -1):
        if parent[index] >= 0:
            tips[parent[index]] += tips[index]
    for index in range(len(points)):
        if parent[index] >= 0:
            depth[index] = depth[parent[index]] + np.linalg.norm(points[index] - points[parent[index]])
    return Tree(points, parent, twig * tips ** (1 / GROW['pipe']), tips, depth)


def relax(tree: Tree, passes: int, hold: int = 0) -> Tree:
    points = tree.points.copy()
    children = np.zeros(len(points))
    inner = tree.parent >= 0
    np.add.at(children, tree.parent[inner], 1)
    for _ in range(passes):
        total = np.zeros_like(points)
        np.add.at(total, tree.parent[inner], points[inner])
        mean = total / np.maximum(children, 1)[:, None]
        move = inner & (children > 0)
        move[:hold] = False
        points[move] = points[move] * 0.5 + 0.25 * mean[move] + 0.25 * points[tree.parent[move]]
    return measure(points, tree.parent)


def chains(tree: Tree) -> list[list[int]]:
    children: dict[int, list[int]] = {}
    for index, host in enumerate(tree.parent):
        children.setdefault(int(host), []).append(index)
    found: list[list[int]] = []
    starts = [[index] for index in children.get(-1, [])]
    while starts:
        chain = starts.pop()
        while chain[-1] in children:
            branches = sorted(children[chain[-1]], key=lambda index: -tree.tips[index])
            starts.extend([chain[-1], other] for other in branches[1:])
            chain.append(branches[0])
        found.append(chain)
    return found


def sweep(path: Array, radii: Array, sides: int, column: str, sway: Array, metres: float = 0.0, flute: tuple[float, int, float] = (0.0, 0, 0.0),
          seed: int = 0, cap: bool = True) -> Part:
    if len(path) < 2:
        return empty_part()
    tangent = unit(np.gradient(path, axis=0))
    up = np.array([0.31, 0.95, 0.05])
    rights = np.zeros_like(path)
    side = np.cross(tangent[0], up)
    side = side / max(np.linalg.norm(side), 1e-6)
    for index in range(len(path)):
        side = side - (side @ tangent[index]) * tangent[index]
        side = side / max(np.linalg.norm(side), 1e-6)
        rights[index] = side
    ups = np.cross(tangent, rights)
    angle = np.linspace(0, 2 * pi, sides + 1)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    swell = np.ones((len(path), sides + 1))
    if flute[0] > 0:
        spin = angle[None] + along[:, None] * flute[2]
        ridge = np.stack([np.cos(spin).ravel(), np.sin(spin).ravel(), np.repeat(along * 1.4, sides + 1)], 1)
        swell += flute[0] * (0.6 * np.sin(spin * flute[1] + 1.2 * np.sin(along * 3.1)[:, None]) + 1.3 * value_noise(ridge, 1.7, seed + 1).reshape(swell.shape))
        swell[:, -1] = swell[:, 0]
    ring = np.cos(angle)[None, :, None] * rights[:, None] + np.sin(angle)[None, :, None] * ups[:, None]
    points = (path[:, None] + ring * (radii[:, None] * swell)[..., None]).reshape(-1, 3)
    start, width = WOOD['columns'][column]
    pad, size = WOOD['pad'], WOOD['size']
    u = (start + pad + np.linspace(0, 1, sides + 1) * (width - 2 * pad)) / size
    tile = metres if metres > 0 else max(2 * pi * float(radii.max()) * size / WOOD['repeats'][column] / (width - 2 * pad), 0.02) * WOOD['repeats'][column]
    if WOOD['repeats'][column] > 1:
        v = along / tile + (seed % 97) / 97
    else:
        v = np.clip(0.93 - np.log(np.maximum(radii, 1e-4) / 0.002) / np.log(30) * 0.75, 0.06, 0.94)
        v = v + 0.03 * np.sin(along * 9)
    uvs = np.stack([np.tile(u, len(path)), np.repeat(v, sides + 1)], 1)
    quads = grid_faces(len(path), sides + 1)
    tris = split_quads(quads)
    normals = surface_normals(points, tris)
    first, last = np.arange(len(path)) * (sides + 1), np.arange(len(path)) * (sides + 1) + sides
    seam = unit(normals[first] + normals[last])
    normals[first] = normals[last] = seam
    if (normals * ring.reshape(-1, 3)).sum() < 0:
        tris, normals = tris[:, ::-1], -normals
    return Part(points, normals, uvs, tris, np.repeat(sway, sides + 1), np.ones(len(points)))


def limbs(tree: Tree, column: str, sway: Callable[[Array], Array], thinnest: float, sides: tuple[int, int], spacing: float,
          flute: tuple[float, int, float] = (0.0, 0, 0.0), flute_from: float = 1e9, metres: float = 0.0, flare: float = 0.0) -> Part:
    parts: list[Part] = []
    widest = tree.radius.max()
    for order, chain in enumerate(chains(tree)):
        nodes = np.array(chain)
        radii = tree.radius[nodes].copy()
        if tree.parent[nodes[0]] >= 0 or len(nodes) > 1 and tree.parent[nodes[1]] == nodes[0] and order:
            radii[0] = radii[1]
        keep = radii >= thinnest
        keep[:2] |= radii[:2] >= thinnest
        nodes, radii = nodes[keep], radii[keep]
        if len(nodes) < 2:
            continue
        path = tree.points[nodes]
        picked, travelled = [0], 0.0
        for index in range(1, len(nodes)):
            travelled += np.linalg.norm(path[index] - path[index - 1])
            if travelled >= spacing * (0.6 + 1.6 * (radii[index] / widest) ** 0.5) or index == len(nodes) - 1:
                picked.append(index)
                travelled = 0.0
        path, radii = path[picked], radii[picked]
        share = np.sqrt(radii[0] / widest)
        count = int(round(sides[0] + (sides[1] - sides[0]) * share))
        if flare > 0 and tree.parent[nodes[0]] < 0:
            radii = radii * (1 + flare * np.exp(-(path[:, 2] - path[0, 2]) / (radii[0] * 1.8)))
        parts.append(sweep(path, radii, count, column, sway(path), metres, flute if radii[0] >= flute_from else (0.0, 0, 0.0), order * 13 + 5))
    return join(parts)


@dataclass
class Picks:
    names: list[str]
    choice: Array
    origin: Array
    direction: Array
    facing: Array
    scale: Array
    sway: Array

    def subset(self, index: Array, gain: float) -> 'Picks':
        return Picks(self.names, self.choice[index], self.origin[index], self.direction[index], self.facing[index], self.scale[index] * gain, self.sway[index])


def cards(cells: Cells, picks: Picks, outward: Outward, segments: int, bend: float | Array, fold: float = 0.0,
          crown: float = GROW['crown_share'], stations: list[float] | None = None, fan: bool = False) -> Part:
    parts: list[Part] = []
    size = ATLAS['size']
    bends = np.broadcast_to(np.asarray(bend, float), (len(picks.choice),))
    for index, name in enumerate(picks.names):
        chosen = np.nonzero(picks.choice == index)[0]
        if not len(chosen):
            continue
        cell = cells.book[name]
        levels = np.array(stations) if stations else np.linspace(0, 1, segments + 1)
        ends = np.array(cell['outline'], float)
        knots = np.linspace(0, 1, len(ends))
        rows: list[tuple[float, float]] = []
        for k, level in enumerate(levels):
            low = levels[k - 1] if k else level
            high = levels[k + 1] if k + 1 < len(levels) else level
            band = ends[(knots >= low - 0.07) & (knots <= high + 0.07)]
            rows.append((max(float(band[:, 0].min()) - GROW['inset'], 0.0), min(float(band[:, 1].max()) + GROW['inset'], 1.0)))
        width, height, ratio = float(cell['w']), float(cell['h']), float(cell['ratio'])
        root = np.array(cell['root'], float)
        across = 3 if fold else 2
        u, v = [], []
        for (left, right), level in zip(rows, levels):
            middle = [np.clip(root[0] / width, left + 0.05, right - 0.05)] if fold else []
            for edge in [left, *middle, right]:
                u.append(edge)
                v.append(level)
        u, v = np.array(u), np.array(v)
        if fan:
            u[:across] = root[0] / width
        x, y = (u * width - root[0]) * ratio, (v * height - root[1]) * ratio
        count, verts = len(chosen), len(u)
        scale = picks.scale[chosen][:, None]
        curve = bends[chosen][:, None]
        length = np.maximum(y.max(), 1e-6)
        t = y / length
        swing = curve * np.clip(t, 0, None)
        safe = np.where(np.abs(curve) < 1e-3, 1e-3, curve)
        forward = np.sin(safe * t) / safe * length
        drop = -(1 - np.cos(safe * t)) / safe * length
        depth = -fold * np.abs(x)
        right, along, toward = frame(picks.direction[chosen], picks.facing[chosen])
        local_y = forward + depth * np.sin(swing)
        local_z = drop + depth * np.cos(swing)
        points = (picks.origin[chosen][:, None] + right[:, None] * (x[None] * scale)[..., None] + along[:, None] * (local_y * scale)[..., None]
                  + toward[:, None] * (local_z * scale)[..., None]).reshape(-1, 3)
        base = split_quads(grid_faces(len(levels), across))
        if fan:
            base = base[~((base[:, 0] < across) & (base[:, 1] < across))]
        tris = (base[None] + (np.arange(count) * verts)[:, None, None]).reshape(-1, 3)
        normals = surface_normals(points, tris)
        away = outward(points)
        sign = np.sign((normals * away).reshape(count, verts, 3).sum((1, 2)))
        normals = normals * np.repeat(np.where(sign == 0, 1, sign), verts)[:, None]
        normals = unit(normals * (1 - crown) + away * crown)
        uvs = np.stack([(cell['x'] + u * width) / size, 1 - (cell['y'] + (1 - v) * height) / size], 1)
        sway = np.clip(picks.sway[chosen][:, None] + GROW['card_flex'] * np.clip(t, 0, 1)[None], 0, 1)
        parts.append(Part(points, normals, np.tile(uvs, (count, 1)), tris, sway.ravel(), np.ones(count * verts)))
    return join(parts)


def rosettes(cells: Cells, picks: Picks, outward: Outward, dome: float, crown: float = GROW['crown_share']) -> Part:
    parts: list[Part] = []
    size = ATLAS['size']
    for index, name in enumerate(picks.names):
        chosen = np.nonzero(picks.choice == index)[0]
        if not len(chosen):
            continue
        cell, count = cells.book[name], len(chosen)
        width, height, ratio = float(cell['w']), float(cell['h']), float(cell['ratio'])
        u, v = np.array([0.02, 0.98, 0.98, 0.02, 0.5]), np.array([0.02, 0.02, 0.98, 0.98, 0.5])
        local = np.stack([(u - 0.5) * width * ratio, (v - 0.5) * height * ratio, np.array([0, 0, 0, 0, dome]) * width * ratio], 1)
        right, along, toward = frame(picks.direction[chosen], picks.facing[chosen])
        spread = local[None] * picks.scale[chosen][:, None, None]
        points = (picks.origin[chosen][:, None] + right[:, None] * spread[..., :1] + along[:, None] * spread[..., 1:2] + toward[:, None] * spread[..., 2:3]).reshape(-1, 3)
        base = np.array([[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]])
        tris = (base[None] + (np.arange(count) * 5)[:, None, None]).reshape(-1, 3)
        flat = np.repeat(toward, 5, 0)
        splay = (right[:, None] * (u[None, :, None] - 0.5) + along[:, None] * (v[None, :, None] - 0.5)).reshape(-1, 3) * 1.1
        away = outward(points)
        flat = flat * np.where((flat * away).sum(1, keepdims=True) < 0, -1, 1)
        normals = unit(unit(flat + splay) * (1 - crown) + away * crown)
        uvs = np.stack([(cell['x'] + u * width) / size, 1 - (cell['y'] + (1 - v) * height) / size], 1)
        parts.append(Part(points, normals, np.tile(uvs, (count, 1)), tris, np.repeat(np.clip(picks.sway[chosen] + 0.06, 0, 1), 5), np.ones(count * 5)))
    return join(parts)


def sprout(tree: Tree, count: int, outward: Outward, rng: np.random.Generator, twig_tips: float, spread: float, outer: float, lift: float,
           thin_bias: float = 0.6) -> tuple[Array, Array, Array, Array]:
    ready = np.nonzero((tree.tips <= twig_tips) & (tree.parent >= 0))[0]
    weight = tree.tips[ready] ** -thin_bias
    nodes = ready[rng.choice(len(ready), count, p=weight / weight.sum())]
    slide = rng.random((count, 1))
    origin = tree.points[nodes] * slide + tree.points[tree.parent[nodes]] * (1 - slide)
    away = outward(origin)
    direction = unit(tree.heading[nodes] * 0.55 + away * outer + np.array([0, 0, lift]) + rng.normal(0, spread, (count, 3)))
    facing = unit(away * 0.9 + np.array([0, 0, 0.45]) + rng.normal(0, 0.75, (count, 3)))
    return origin, direction, facing, nodes
