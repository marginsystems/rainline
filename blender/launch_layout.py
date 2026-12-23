from __future__ import annotations

from dataclasses import dataclass

import numpy as np

PAD = 2
THIN = 3


@dataclass
class Charts:
    owner: np.ndarray
    flat: np.ndarray
    low: np.ndarray
    size: np.ndarray
    turned: np.ndarray


def frame_of(normals: np.ndarray, areas: np.ndarray) -> np.ndarray:
    keys, back = np.unique(np.round(normals, 1), axis=0, return_inverse=True)
    weight = np.bincount(back.reshape(-1), weights=areas, minlength=len(keys))
    ways = np.stack([np.bincount(back.reshape(-1), weights=areas * normals[:, k], minlength=len(keys)) for k in range(3)], 1)
    ways /= np.maximum(np.linalg.norm(ways, axis=1, keepdims=True), 1e-9)
    first = ways[int(np.argmax(weight))]
    square = np.where(np.abs(ways @ first) < 0.08, weight, 0)
    if square.max() > 0:
        second = ways[int(np.argmax(square))]
        second = second - first * (second @ first)
    else:
        second = np.cross(first, (0.0, 1.0, 0.0) if abs(first[1]) < 0.9 else (1.0, 0.0, 0.0))
    second = second / np.linalg.norm(second)
    return np.stack([first, second, np.cross(first, second)])


def chart_faces(points: np.ndarray, faces: np.ndarray, solids: np.ndarray) -> Charts:
    corner = points[faces]
    cross = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    double = np.linalg.norm(cross, axis=1)
    normals = cross / np.maximum(double, 1e-12)[:, None]
    parent = np.arange(len(faces))

    def root(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    side = np.zeros(len(faces), int)
    flat = np.zeros((len(faces), 3, 2))
    edges: dict[tuple[int, int, int], int] = {}
    bounds = np.searchsorted(solids, np.arange(solids.max() + 2))
    for solid in range(solids.max() + 1):
        here = slice(bounds[solid], bounds[solid + 1])
        frame = frame_of(normals[here], double[here])
        lean = normals[here] @ frame.T
        axis = np.abs(lean).argmax(1)
        sign = np.sign(np.take_along_axis(lean, axis[:, None], 1)[:, 0])
        side[here] = axis * 2 + (sign > 0)
        for k in range(3):
            across, up = frame[(k + 1) % 3], frame[(k + 2) % 3]
            for facing in (-1.0, 1.0):
                chosen = np.nonzero((axis == k) & (sign == facing))[0] + bounds[solid]
                flat[chosen, :, 0] = corner[chosen] @ (across * facing)
                flat[chosen, :, 1] = corner[chosen] @ up
    for i, face in enumerate(faces):
        for a, b in ((0, 1), (1, 2), (2, 0)):
            low, high = sorted((int(face[a]), int(face[b])))
            other = edges.setdefault((low, high, int(side[i])), i)
            if other != i:
                parent[root(i)] = root(other)
    roots = np.array([root(i) for i in range(len(faces))])
    _, owner = np.unique(roots, return_inverse=True)
    owner = owner.reshape(-1)
    count = owner.max() + 1
    low, high = np.full((count, 2), np.inf), np.full((count, 2), -np.inf)
    for k in range(3):
        np.minimum.at(low, owner, flat[:, k])
        np.maximum.at(high, owner, flat[:, k])
    size = high - low
    turned = size[:, 1] > size[:, 0]
    return Charts(owner, flat, low, size, turned)


def shelve(wide: np.ndarray, tall: np.ndarray, side: int) -> np.ndarray | None:
    at = np.zeros((len(wide), 2), int)
    x = y = shelf = 0
    for i in np.lexsort((-wide, -tall)):
        if x + wide[i] > side:
            x, y, shelf = 0, y + shelf, 0
        if shelf == 0:
            shelf = int(tall[i])
            if y + shelf > side:
                return None
        at[i] = (x, y)
        x += int(wide[i])
    return at


def lay_out(charts: list[Charts], weights: list[np.ndarray], side: int) -> tuple[list[np.ndarray], float]:
    size = np.concatenate([np.where(c.turned[:, None], c.size[:, ::-1], c.size) for c in charts])
    weight = np.concatenate(weights)[:, None]

    def pixels(density: float) -> np.ndarray:
        return np.maximum(np.ceil(size * weight * density), THIN).astype(int)

    low, high = 0.05, 400.0
    for _ in range(26):
        middle = (low + high) / 2
        want = pixels(middle) + PAD * 2
        fits = want[:, 0].max() <= side and shelve(want[:, 0], want[:, 1], side) is not None
        low, high = (middle, high) if fits else (low, middle)
    used = pixels(low)
    spots = shelve(used[:, 0] + PAD * 2, used[:, 1] + PAD * 2, side)
    if spots is None:
        raise ValueError('The charts do not fit')
    placed, start = [], 0
    for chart in charts:
        count = len(chart.size)
        spot, room = spots[start:start + count][chart.owner], used[start:start + count][chart.owner]
        share = (chart.flat - chart.low[chart.owner][:, None]) / np.maximum(chart.size[chart.owner], 1e-6)[:, None]
        turned = chart.turned[chart.owner][:, None]
        across = np.where(turned, 1 - share[..., 1], share[..., 0])
        up = np.where(turned, share[..., 0], share[..., 1])
        placed.append(np.stack([(spot[:, None, 0] + PAD + across * room[:, None, 0]) / side, (spot[:, None, 1] + PAD + up * room[:, None, 1]) / side], -1))
        start += count
    return placed, low
