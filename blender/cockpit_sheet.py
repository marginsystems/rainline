from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cockpit_shape import Floats

SHEET = 2176
CELLS = {
    'leather': (32, 32, 1024, 1024), 'suede': (1120, 32, 1024, 1024), 'cloth': (32, 1120, 1024, 1024),
    'carbon': (1120, 1120, 480, 480), 'brushed': (1664, 1120, 480, 480), 'stitch': (1120, 1656, 1024, 224), 'cross': (1120, 1928, 1024, 224),
}
SEAMS = ('stitch', 'cross')
GUTTER = {'wide': 32, 'seam': 24}
QUALITY = {'colour': 90, 'surface': 90, 'orm': 88, 'normal': 93}


def cell_of(name: str) -> int:
    return list(CELLS).index(name) + 1 if name else 0


def cells() -> list[list[float]]:
    return [[0.0, 0.0, 0.0, 0.0]] + [[value / SHEET for value in cell] for cell in CELLS.values()]


def read(file: Path, size: tuple[int, int], fill: tuple[float, ...]) -> Floats:
    if not file.exists():
        return np.broadcast_to(np.array(fill), (size[1], size[0], len(fill))).copy()
    picture = Image.open(file)
    picture = picture if picture.size == size else picture.resize(size, Image.LANCZOS)
    return np.asarray(picture, float).reshape(size[1], size[0], -1) / 255


def to_light(tone: Floats) -> Floats:
    return np.where(tone <= 0.04045, tone / 12.92, ((tone + 0.055) / 1.055) ** 2.4)


def framed(picture: Floats, name: str) -> Floats:
    across = np.pad(picture, ((0, 0), (GUTTER['wide'], GUTTER['wide']), (0, 0)), mode='wrap')
    room = GUTTER['seam'] if name in SEAMS else GUTTER['wide']
    return np.pad(across, ((room, room), (0, 0), (0, 0)), mode='edge' if name in SEAMS else 'wrap')


def sheets(cloth: Path) -> dict[str, Floats]:
    made = {'normal': np.tile(np.array([0.5, 0.5, 1.0]), (SHEET, SHEET, 1)), 'surface': np.ones((SHEET, SHEET, 3))}
    for name, (left, top, wide, tall) in CELLS.items():
        colour = read(cloth / f'{name}_colour.png', (wide, tall), (0.8, 0.8, 0.8))
        relief = read(cloth / f'{name}_normal.png', (wide, tall), (0.5, 0.5, 1.0))[..., :3] * 2 - 1
        relief = relief / np.maximum(np.linalg.norm(relief, axis=-1, keepdims=True), 1e-6) * 0.5 + 0.5
        rough = read(cloth / f'{name}_orm.png', (wide, tall), (1.0, 1.0, 0.0))[..., 1]
        cover = colour[..., 3] if colour.shape[-1] > 3 else np.ones((tall, wide))
        surface = np.stack([np.sqrt(to_light(colour[..., 0])), rough, cover], -1)
        for kind, picture in (('normal', relief), ('surface', surface)):
            whole = framed(picture, name)
            room = (whole.shape[0] - tall) // 2, (whole.shape[1] - wide) // 2
            made[kind][top - room[0]:top + tall + room[0], left - room[1]:left + wide + room[1]] = whole
    return made


def draw(cloth: Path, to: Path) -> int:
    to.mkdir(parents=True, exist_ok=True)
    pictures = {f'sheet-{kind}': (kind, Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8))) for kind, picture in sheets(cloth).items()}
    for kind in ('colour', 'normal', 'orm'):
        source = cloth / f'glove_{kind}.png'
        if source.exists():
            pictures[f'glove-{kind}'] = (kind, Image.open(source).convert('RGB'))
    for name, (kind, picture) in pictures.items():
        picture.save(to / f'{name}.webp', 'WEBP', quality=QUALITY[kind], method=6)
        print(f'[SHEET] {name} {picture.size[0]} x {picture.size[1]}, {(to / f"{name}.webp").stat().st_size / 1e6:.2f} MB')
    return len(pictures)


if __name__ == '__main__':
    draw(Path(sys.argv[1]), Path(sys.argv[2]))
