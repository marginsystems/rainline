from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

BLEED = 14
NIGHT_RANGE = 4.0
SMALL = 1024
QUALITY = {'colour': 88, 'orm': 86, 'night': 90}


def bled(picture: np.ndarray) -> np.ndarray:
    known, found = picture.max(-1) > 0, picture.copy()
    for _ in range(BLEED):
        total, count = np.zeros_like(found), np.zeros(known.shape, np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx or dy:
                    near = np.roll(known, (dy, dx), (0, 1))
                    total += np.roll(found, (dy, dx), (0, 1)) * near[..., None]
                    count += near
        fresh = ~known & (count > 0)
        found[fresh] = total[fresh] / count[fresh][:, None]
        known = known | fresh
    found[~known] = found[known].mean(0)
    return found


def shrunk(picture: np.ndarray, side: int) -> np.ndarray:
    step = picture.shape[0] // side
    return picture if step <= 1 else picture.reshape(side, step, side, step, -1).mean((1, 3))


def to_srgb(linear: np.ndarray) -> np.ndarray:
    clean = np.clip(linear, 0, 1)
    return np.where(clean < 0.0031308, clean * 12.92, 1.055 * np.maximum(clean, 1e-9) ** (1 / 2.4) - 0.055)


def save(folder: Path, name: str, picture: np.ndarray, quality: int) -> None:
    path = folder / f'{name}.webp'
    Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8), 'RGB').save(path, quality=quality, method=6)
    print('LAUNCH picture', path.name, picture.shape[0], path.stat().st_size)


def main(folder: Path) -> None:
    light = json.loads((folder / 'bright.json').read_text())
    gain = light['goal'] / light['bright']
    for group in ('stack', 'site'):
        shots = {kind: bled(np.load(folder / f'{group}-{kind}.npy').astype(np.float32)) for kind in ('colour', 'orm', 'ao', 'night')}
        save(folder, f'{group}-colour', to_srgb(shots['colour']), QUALITY['colour'])
        orm = shrunk(shots['orm'], SMALL)
        orm[..., 0] = shrunk(shots['ao'], SMALL).mean(-1)
        save(folder, f'{group}-orm', orm, QUALITY['orm'])
        night = shrunk(shots['night'], max(SMALL, shots['night'].shape[0] // 2)) * gain
        save(folder, f'{group}-night', np.sqrt(np.clip(night / NIGHT_RANGE, 0, 1)), QUALITY['night'])
        for kind in ('colour', 'orm', 'ao', 'night'):
            (folder / f'{group}-{kind}.npy').unlink()


main(Path(sys.argv[1]))
