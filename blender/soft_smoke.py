from __future__ import annotations

import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np

GRID = 4
DEEP = 64
FIRST = 4100
FLOW = {'cells': 96, 'wide': 3.2, 'slope': 2.05, 'waves': (1.0, 26.0), 'steps': 14}
BILLOW = {'count': (8, 13), 'spread': (0.36, 0.34, 0.24), 'size': (0.22, 0.46), 'squash': (0.8, 1.25), 'strength': (0.4, 1.0), 'time': 0.46}
WISP = {'count': (6, 9), 'spread': (0.42, 0.28, 0.22), 'size': (0.17, 0.34), 'squash': (0.7, 1.5), 'strength': (0.4, 0.9), 'time': 0.72}
EVERY = 4
WORKERS = 4
VEIL = {'waves': (3.0, 18.0), 'slope': 1.7, 'keeps': 0.5, 'over': (-0.9, 1.3)}
ROUND = 1.6
EDGE = (0.6, 0.97)
CORE = (0.04, 0.95)
THICK = (2.6, 4.6)
LIGHT = 3.4
SCATTER = ((0.5, 1.0), (0.3, 0.3), (0.2, 0.07))
FAINT = 0.012
SPREADS = (1, 2, 4, 8, 16, 32)
PICTURE = {'quality': 90, 'method': 6, 'alpha_quality': 100, 'exact': True}


def soft(low: float, high: float, value: np.ndarray) -> np.ndarray:
    share = np.clip((value - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def waves(rng: np.random.Generator, cells: int, band: tuple[float, float], slope: float, parts: int) -> tuple[np.ndarray, np.ndarray]:
    line, half = np.fft.fftfreq(cells, 1 / cells), np.fft.rfftfreq(cells, 1 / cells)
    ways = np.stack(np.meshgrid(line, line, half, indexing='ij'))
    size = np.sqrt((ways ** 2).sum(0))
    loud = np.where((size >= band[0]) & (size <= band[1]), np.maximum(size, 1) ** -slope * np.exp(-(size / band[1]) ** 4), 0)
    noise = rng.normal(size=(parts, *size.shape)) + 1j * rng.normal(size=(parts, *size.shape))
    return ways, noise * loud


def flow(rng: np.random.Generator) -> np.ndarray:
    cells = FLOW['cells']
    ways, spun = waves(rng, cells, FLOW['waves'], FLOW['slope'], 3)
    turned = np.cross(ways, spun / np.maximum(np.sqrt((ways ** 2).sum(0)), 1), axis=0)
    field = np.fft.irfftn(turned, s=(cells, cells, cells), axes=(1, 2, 3)).astype(np.float32)
    return field / np.sqrt((field ** 2).sum(0).mean())


def veil(rng: np.random.Generator) -> np.ndarray:
    cells = FLOW['cells']
    _, rough = waves(rng, cells, VEIL['waves'], VEIL['slope'], 1)
    field = np.fft.irfftn(rough, s=(cells, cells, cells), axes=(1, 2, 3)).astype(np.float32)
    return field / field.std()


def sampled(field: np.ndarray, places: np.ndarray) -> np.ndarray:
    cells = field.shape[-1]
    at = (places / FLOW['wide'] + 0.5) * cells
    whole = np.floor(at).astype(np.int32)
    part = (at - whole).astype(np.float32)
    low, high = whole % cells, (whole + 1) % cells
    out = np.zeros((field.shape[0], places.shape[1]), np.float32)
    for corner in range(8):
        pick = [high[i] if corner >> i & 1 else low[i] for i in range(3)]
        share = np.prod([part[i] if corner >> i & 1 else 1 - part[i] for i in range(3)], axis=0)
        out += field[:, pick[0], pick[1], pick[2]] * share
    return out


def cloud(rng: np.random.Generator, side: int, kind: dict) -> np.ndarray:
    line, depth = (np.arange(side) + 0.5) / side * 2 - 1, (np.arange(DEEP) + 0.5) / DEEP * 2 - 1
    here = np.stack(np.meshgrid(line, line, depth, indexing='ij')).reshape(3, -1).astype(np.float32)
    places, moving, step = here.copy(), flow(rng), kind['time'] / FLOW['steps']
    for _ in range(FLOW['steps']):
        middle = places - sampled(moving, places) * step * 0.5
        places -= sampled(moving, middle) * step
    dense, centres = np.zeros(here.shape[1], np.float32), rng.normal(size=(int(rng.integers(*kind['count'])), 3)) * kind['spread']
    for centre in centres - centres.mean(0):
        size = rng.uniform(*kind['size']) * rng.uniform(*kind['squash'], size=3)
        away = (((places - centre[:, None]) / size[:, None]) ** 2).sum(0)
        dense += np.exp(-away * ROUND).astype(np.float32) * rng.uniform(*kind['strength'])
    torn = soft(*VEIL['over'], sampled(veil(rng), places)[0])
    dense = soft(*CORE, dense) * (VEIL['keeps'] + (1 - VEIL['keeps']) * torn)
    ball = np.sqrt((here ** 2 * np.array((1, 1, 0.8), np.float32)[:, None]).sum(0))
    return (dense * (1 - soft(*EDGE, ball))).reshape(side, side, DEEP)


def filled(picture: np.ndarray, cover: np.ndarray) -> np.ndarray:
    out, known = picture * cover[..., None], cover.copy()
    for reach in SPREADS:
        wide, count = out.copy(), known.copy()
        for axis in (0, 1):
            wide = sum(np.roll(wide, turn, axis) for turn in (-reach, 0, reach)) / 3
            count = sum(np.roll(count, turn, axis) for turn in (-reach, 0, reach)) / 3
        less = np.maximum(FAINT * 4 - known, 0) / np.maximum(count, 1e-6)
        out, known = out + wide * less[..., None], known + count * less
    return out / np.maximum(known, 1e-6)[..., None]


def puff(job: tuple[int, int]) -> np.ndarray:
    seed, side = job
    rng = np.random.default_rng(seed)
    dense, thick = cloud(rng, side, WISP if seed % EVERY == EVERY - 1 else BILLOW), rng.uniform(*THICK)
    step, step_z = 2 / side, 2 / DEEP

    def seen(axis: int, forward: bool) -> np.ndarray:
        run = np.cumsum(dense, axis) if forward else np.flip(np.cumsum(np.flip(dense, axis), axis), axis)
        path = (run - dense * 0.5) * (step_z if axis == 2 else step) * LIGHT
        return sum(weight * np.exp(-path * less) for weight, less in SCATTER)

    ahead = np.flip(np.cumsum(np.flip(dense, 2), 2), 2) - dense
    clear = np.exp(-ahead * step_z * thick) * (1 - np.exp(-dense * step_z * thick))
    cover = clear.sum(2)
    lights = [seen(0, False), seen(1, False), seen(2, False), seen(0, True), seen(1, True)]
    shots = np.stack([(clear * light).sum(2) / np.maximum(cover, 1e-5) for light in lights], -1)
    cover = np.clip((cover - FAINT) / (1 - FAINT), 0, 1)
    return np.concatenate([filled(shots, cover), cover[..., None]], -1).transpose(1, 0, 2)[::-1].astype(np.float32)


def sheet(side: int, cells: int = GRID) -> np.ndarray:
    out = np.zeros((cells * side, cells * side, 6), np.float32)
    with ProcessPoolExecutor(WORKERS) as pool:
        for index, shot in enumerate(pool.map(puff, [(FIRST + i, side) for i in range(cells * cells)])):
            row, column = divmod(index, cells)
            out[row * side:(row + 1) * side, column * side:(column + 1) * side] = shot
    return out


def main(folder: Path, side: int) -> None:
    from PIL import Image

    folder.mkdir(parents=True, exist_ok=True)
    pixels = (np.clip(sheet(side), 0, 1) * 255 + 0.5).astype(np.uint8)
    for name, kind, channels in (('soft-light', 'RGBA', (0, 1, 2, 5)), ('soft-shade', 'RGB', (3, 4, 2))):
        path = folder / f'{name}.webp'
        Image.fromarray(pixels[..., channels], kind).save(path, **PICTURE)
        print('SMOKE picture', path.name, pixels.shape[0], path.stat().st_size)


if __name__ == '__main__':
    main(Path(sys.argv[1]), int(sys.argv[2]))
