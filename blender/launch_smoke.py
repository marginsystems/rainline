from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

GRID = 4
LOBES = {'main': (7, 10), 'second': (13, 18), 'third': (5, 8), 'share': (0.36, 0.58), 'spread': 0.34, 'size': (0.24, 0.37)}
ROUGH = ((4.6, 0.066), (10.0, 0.046), (21.0, 0.028))
EDGE = 0.075
SKIN = 0.22
REACH = 0.97
THICK = 26.0
LIGHT = 24.0
SCATTER = ((0.80, 1.0), (0.14, 0.20), (0.06, 0.05))
FAINT = 6 / 255
BLEED = 40
PICTURE = {'quality': 92, 'method': 6, 'alpha_quality': 100, 'exact': True}


def values(rng: np.random.Generator, places: np.ndarray, scale: float) -> np.ndarray:
    turn, _ = np.linalg.qr(rng.normal(size=(3, 3)))
    at = (places @ turn.astype(np.float32) + 2.0) * scale + rng.random(3).astype(np.float32)
    whole = np.floor(at).astype(np.int32)
    part = at - whole
    part = part * part * part * (part * (part * 6 - 15) + 10)
    size = int(whole.max()) + 2
    field = rng.random((size, size, size)).astype(np.float32)
    out = np.zeros(len(places), np.float32)
    for corner in range(8):
        step = np.array((corner & 1, corner >> 1 & 1, corner >> 2 & 1))
        weight = np.prod(np.where(step == 1, part, 1 - part), axis=1)
        out += field[tuple((whole + step).T)] * weight
    return out


def lobes(rng: np.random.Generator) -> np.ndarray:
    found: list[tuple[float, float, float, float]] = []

    def around(parent: np.ndarray, count: int, depth: int) -> None:
        for _ in range(count):
            way = rng.normal(size=3)
            way /= np.linalg.norm(way)
            radius = parent[3] * rng.uniform(*LOBES['share'])
            child = np.array([*(parent[:3] + way * (parent[3] - radius * 0.25)), radius])
            found.append(tuple(child))
            if depth > 0:
                around(child, int(rng.integers(*LOBES['third'])), depth - 1)

    for _ in range(int(rng.integers(*LOBES['main']))):
        way = rng.normal(size=3) * LOBES['spread'] * np.array((0.62, 0.62, 0.45))
        size = rng.uniform(*LOBES['size'])
        parent = np.array([*way, size])
        found.append(tuple(parent))
        around(parent, int(rng.integers(*LOBES['second'])), 1)
    spheres = np.array(found)
    far = (np.linalg.norm(spheres[:, :2], axis=1) + spheres[:, 3] * 0.8).max()
    return spheres * (REACH - 0.06) / far


def puff(seed: int, side: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    deep = side // 2
    line = (np.arange(side) + 0.5) / side * 2 - 1
    depth = (np.arange(deep) + 0.5) / deep * 2 - 1
    inside = np.full((side, side, deep), -1.0, np.float32)
    for x, y, z, radius in lobes(rng):
        reach = radius + 0.12
        ix, iy, iz = (np.nonzero(np.abs(axis - c) < reach)[0] for axis, c in ((line, x), (line, y), (depth, z)))
        if min(len(ix), len(iy), len(iz)) == 0:
            continue
        block = np.s_[ix[0]:ix[-1] + 1, iy[0]:iy[-1] + 1, iz[0]:iz[-1] + 1]
        away = np.sqrt((line[ix] - x)[:, None, None] ** 2 + (line[iy] - y)[None, :, None] ** 2 + (depth[iz] - z)[None, None, :] ** 2)
        inside[block] = np.maximum(inside[block], (radius - away).astype(np.float32))
    ball = np.sqrt(line[:, None, None] ** 2 + line[None, :, None] ** 2 + (depth[None, None, :] * 0.9) ** 2)
    skin = np.nonzero(np.abs(inside) < SKIN)
    places = np.stack([line[skin[0]], line[skin[1]], depth[skin[2]]], 1).astype(np.float32)
    inside[skin] += sum((np.abs(values(rng, places, scale) * 2 - 1) * 2 - 0.75) * size for scale, size in ROUGH)
    inside = np.minimum(inside, (REACH - ball).astype(np.float32) * 0.8)
    share = np.clip(inside / EDGE, 0, 1)
    dense = share * share * (3 - 2 * share)
    step, step_z = 2 / side, 2 / deep

    def seen(axis: int, forward: bool) -> np.ndarray:
        size = step_z if axis == 2 else step
        run = np.cumsum(dense, axis) if forward else np.flip(np.cumsum(np.flip(dense, axis), axis), axis)
        path = (run - dense * 0.5) * size * LIGHT
        return sum(weight * np.exp(-path * soft) for weight, soft in SCATTER)

    ahead = np.flip(np.cumsum(np.flip(dense, 2), 2), 2) - dense
    clear = np.exp(-ahead * step_z * THICK) * (1 - np.exp(-dense * step_z * THICK))
    cover = clear.sum(2)
    lights = [seen(0, False), seen(1, False), seen(2, False), seen(0, True), seen(1, True)]
    shots = [(clear * light).sum(2) / np.maximum(cover, 1e-4) for light in lights]
    return np.stack([*shots, cover], -1).transpose(1, 0, 2)[::-1].astype(np.float32)


def filled(picture: np.ndarray, cover: np.ndarray) -> np.ndarray:
    known, found = cover > 0.02, picture * (cover > 0.02)[..., None]
    for _ in range(BLEED):
        total, count = np.zeros_like(found), np.zeros(known.shape, np.float32)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            near = np.roll(known, (dy, dx), (0, 1))
            total += np.roll(found, (dy, dx), (0, 1)) * near[..., None]
            count += near
        fresh = ~known & (count > 0)
        found[fresh] = total[fresh] / count[fresh][:, None]
        known = known | fresh
    found[~known] = 0.4
    return found


def main(folder: Path, side: int) -> None:
    sheet = np.zeros((GRID * side, GRID * side, 6), np.float32)
    for index in range(GRID * GRID):
        row, column = divmod(index, GRID)
        shot = puff(700 + index, side)
        shot[..., 5] = np.clip((shot[..., 5] - FAINT) / (1 - FAINT), 0, 1)
        shot[..., :5] = filled(shot[..., :5], shot[..., 5])
        sheet[row * side:(row + 1) * side, column * side:(column + 1) * side] = shot
    folder.mkdir(parents=True, exist_ok=True)
    pixels = (np.clip(sheet, 0, 1) * 255 + 0.5).astype(np.uint8)
    for name, kind, channels in (('puff-light', 'RGBA', (0, 1, 2, 5)), ('puff-shade', 'RGB', (3, 4, 2))):
        path = folder / f'{name}.webp'
        Image.fromarray(pixels[..., channels], kind).save(path, **PICTURE)
        print('LAUNCH picture', path.name, sheet.shape[0], path.stat().st_size)


if __name__ == '__main__':
    main(Path(sys.argv[1]), int(sys.argv[2]))
