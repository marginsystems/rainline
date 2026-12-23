from __future__ import annotations

import sys
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cockpit_shape import Floats, ease, unit

SITE = 'https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k'
AGENT = {'User-Agent': 'texture-browser/1.0'}
SCANS = ('leather_red_03/leather_red_03_coll1', 'leather_red_03/leather_red_03_nor_gl', 'leather_red_03/leather_red_03_rough', 'leather_white/leather_white_nor_gl', 'leather_white/leather_white_diff', 'scuba_suede/scuba_suede_diff', 'scuba_suede/scuba_suede_nor_gl', 'scuba_suede/scuba_suede_rough', 'knitted_fleece/knitted_fleece_diff', 'knitted_fleece/knitted_fleece_nor_gl', 'knitted_fleece/knitted_fleece_rough')
SIZE = 1024
CARBON = {'size': 480, 'finer': 3, 'tows': 24, 'over': 2}
BRUSHED = 480
STITCH = {'size': (1024, 256), 'count': 9, 'rows': (0.30, 0.70), 'thick': 0.050, 'long': 0.66, 'tile': 0.054, 'wide': 0.0135}
CROSS = {'size': (768, 256), 'count': 6, 'thick': 0.062}


def scan(folder: Path, name: str) -> Floats:
    file = folder / f'{name.split("/")[-1]}_1k.jpg'
    if not file.exists():
        folder.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(f'{SITE}/{name}_1k.jpg', headers=AGENT), timeout=120) as answer:
            file.write_bytes(answer.read())
    return np.asarray(Image.open(file).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), float) / 255


def save(folder: Path, name: str, picture: Floats) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).save(folder / f'{name}.png')


def soft(field: Floats, sigma: float) -> Floats:
    rows, cols = field.shape
    fy, fx = np.fft.fftfreq(rows)[:, None], np.fft.fftfreq(cols)[None]
    return np.fft.ifft2(np.fft.fft2(field) * np.exp(-2 * (np.pi * sigma) ** 2 * (fx ** 2 + fy ** 2))).real


def clouds(shape: tuple[int, int], sigma: float, seed: int) -> Floats:
    made = soft(np.random.default_rng(seed).normal(size=shape), sigma)
    return (made - made.mean()) / made.std()


def level(picture: Floats, sigma: float = 90) -> Floats:
    grey = picture @ np.array([0.2126, 0.7152, 0.0722])
    return grey / np.maximum(soft(grey, sigma), 1e-3)


def slopes(picture: Floats, boost: float) -> Floats:
    n = picture * 2 - 1
    flat = n[..., :2] / np.maximum(n[..., 2:], 0.2)
    return (flat - flat.mean((0, 1))) * boost


def tilt(height: Floats, step: float) -> Floats:
    right = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * step)
    down = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * step)
    return np.stack([-right, down], -1)


def normal(slope: Floats) -> Floats:
    return unit(np.concatenate([slope, np.ones((*slope.shape[:2], 1))], -1)) * 0.5 + 0.5


def packed(rough: Floats, metal: float = 0.0, open_: Floats | None = None) -> Floats:
    return np.stack([np.ones_like(rough) if open_ is None else open_, rough, np.full_like(rough, metal)], -1)


def grey(field: Floats) -> Floats:
    return np.repeat(field[..., None], 3, -1)


def suede(scans: dict[str, Floats], to: Path) -> None:
    nap = clouds((SIZE, SIZE), 26, 3) * 0.5 + clouds((SIZE, SIZE), 9, 4) * 0.35 + clouds((SIZE, SIZE), 70, 5) * 0.5
    grain = level(scans['scuba_suede_diff'], 30)
    fine = clouds((SIZE, SIZE), 0.8, 6)
    save(to, 'suede_colour', grey(np.clip(0.80 * (grain ** 0.8) * (1 + 0.045 * nap + 0.05 * fine), 0, 1)))
    save(to, 'suede_normal', normal(slopes(scans['scuba_suede_nor_gl'], 1.35) + tilt(nap * 0.00030 + fine * 0.00006, 0.285 / SIZE) * 0.5))
    save(to, 'suede_orm', packed(np.clip(0.93 + 0.05 * nap * 0.5, 0.80, 1.0)))


def leather(scans: dict[str, Floats], to: Path) -> None:
    tone = level(scans['leather_red_03_coll1'], 60)
    wear = clouds((SIZE, SIZE), 60, 11)
    save(to, 'leather_colour', grey(np.clip(0.80 * tone ** 0.85 * (1 + 0.035 * wear), 0, 1)))
    grain = slopes(scans['leather_white_nor_gl'], 1.9)
    save(to, 'leather_normal', normal(slopes(scans['leather_red_03_nor_gl'], 2.6) + np.roll(grain, (311, 97), (0, 1))))
    rough = level(scans['leather_red_03_rough'], 60)
    save(to, 'leather_orm', packed(np.clip(0.50 * rough ** 1.3 + 0.022 * wear, 0.34, 0.80)))


def smaller(field: Floats, by: int) -> Floats:
    rows, cols = field.shape[0] // by, field.shape[1] // by
    return field.reshape(rows, by, cols, by, *field.shape[2:]).mean((1, 3))


def carbon(to: Path) -> None:
    size, tows, over, finer = CARBON['size'] * CARBON['finer'], CARBON['tows'], CARBON['over'], CARBON['finer']
    y, x = (np.mgrid[0:size, 0:size] + 0.5) / size * tows
    warp = (np.floor(x) - np.floor(y)) % (over * 2) < over
    across, along = np.where(warp, x % 1, y % 1), np.where(warp, y, x)
    run = np.where(warp, (np.floor(x) - y) % (over * 2), (x - np.floor(y) - over) % (over * 2)) / over
    bow = np.sin(np.pi * np.clip(run, 0, 1)) ** 0.6
    height = (1 - (across * 2 - 1) ** 2) * 0.10 + bow * 0.16
    slope = tilt(soft(height, 1.2), tows / size) * 0.34
    fibres = np.random.default_rng(8).normal(size=64)
    thread = fibres[((across * 32).astype(int) + np.where(warp, np.floor(x), np.floor(y) + 31).astype(int) * 7) % 64] * 0.035
    tone = np.where(warp, 0.80, 0.56) * (0.80 + 0.30 * bow) + thread
    save(to, 'carbon_colour', grey(smaller(np.clip(tone, 0.12, 1), finer)))
    save(to, 'carbon_normal', normal(smaller(slope, finer)))
    save(to, 'carbon_orm', packed(smaller(np.where(warp, 0.30, 0.36) + 0 * along, finer)))


def brushed(to: Path) -> None:
    size, rng = BRUSHED, np.random.default_rng(12)
    lines = np.zeros((size, size))
    for long, share in ((160, 1.0), (60, 0.7), (20, 0.4)):
        noise = rng.normal(size=(size, size))
        spread = np.exp(-0.5 * (np.minimum(np.arange(size), size - np.arange(size)) / long) ** 2)
        streak = np.fft.ifft(np.fft.fft(noise, axis=1) * np.fft.fft(spread)[None], axis=1).real
        lines += share * streak / streak.std()
    lines /= lines.std()
    save(to, 'brushed_colour', grey(np.clip(0.86 + 0.045 * lines, 0, 1)))
    save(to, 'brushed_normal', normal(np.stack([0 * lines, 0.055 * lines], -1)))
    save(to, 'brushed_orm', packed(np.clip(0.36 + 0.045 * lines, 0.2, 0.6), 1.0))


def thread(x: Floats, y: Floats, at: tuple[float, float], way: tuple[float, float], half: float, thick: float) -> tuple[Floats, Floats]:
    dx, dy = x - at[0], y - at[1]
    size = np.hypot(*way)
    ux, uy = way[0] / size, way[1] / size
    s, d = dx * ux + dy * uy, -dx * uy + dy * ux
    over = np.maximum(np.abs(s) - (half - thick), 0)
    far = np.hypot(over, d) / thick
    round_ = np.sqrt(np.clip(1 - far ** 2, 0, 1))
    twist = 0.5 + 0.5 * np.sin(s / thick * 3.1 + d / thick * 2.2)
    sink = 0.55 + 0.45 * np.cos(np.clip(s / half, -1, 1) * np.pi / 2)
    return round_ * sink * (0.86 + 0.14 * twist), np.clip((1.06 - far) / 0.12, 0, 1)


def seam_picture(to: Path, name: str, cross: bool) -> None:
    wide, tall = (CROSS if cross else STITCH)['size']
    unit_m = STITCH['tile'] / STITCH['size'][0]
    y, x = np.mgrid[0:tall, 0:wide] + 0.5
    x, y = x / tall, y / tall
    long = wide / tall
    height, cover = np.zeros((tall, wide)), np.zeros((tall, wide))
    pitch = long / (CROSS if cross else STITCH)['count']
    valley = np.exp(-(((y - 0.5) / 0.045) ** 2))
    lips = np.exp(-(((np.abs(y - 0.5) - 0.13) / 0.085) ** 2))
    pits = np.zeros((tall, wide))
    for i in range(-1, int(round(long / pitch)) + 2):
        rows = ((0.5, 1.0),) if cross else tuple((row, 0.0) for row in STITCH['rows'])
        for row, lean in rows:
            at = ((i + 0.5) * pitch, row)
            way = (pitch * 0.62, 0.56 * (1 if row == 0.5 else 0)) if lean else (1.0, 0.0)
            half = float(np.hypot(*way) / 2) if lean else pitch * STITCH['long'] / 2
            thick = CROSS['thick'] if cross else STITCH['thick']
            for shift in (0.0,):
                h, c = thread(x + shift, y, at, way, half, thick)
                height, cover = np.maximum(height, h), np.maximum(cover, c)
            for sign in (-1, 1):
                size = np.hypot(*way)
                hole = (at[0] + sign * way[0] / size * half, at[1] + sign * way[1] / size * half)
                pits = np.maximum(pits, np.exp(-(((x - hole[0]) ** 2 + (y - hole[1]) ** 2) / 0.0021)))
    puff = -0.62 * valley + 0.26 * lips - 0.30 * pits * (1 - cover)
    relief = puff * 0.0011 + height * 0.00085
    shade = np.clip(1 - 0.86 * valley - 0.62 * pits * (1 - cover), 0.0, 1)
    alpha = np.maximum(np.clip(1 - shade, 0, 1) * 1.15, cover)
    alpha = np.clip(np.maximum(alpha, 0.42 * lips), 0, 1) * ease(0.0, 0.10, y) * (1 - ease(0.90, 1.0, y))
    twist = 0.82 + 0.18 * height
    colour = np.where(cover > 0.5, twist, 0.030)
    save(to, f'{name}_colour', np.concatenate([grey(colour), alpha[..., None]], -1))
    save(to, f'{name}_normal', normal(tilt(relief, unit_m)))


def cloth(scans: dict[str, Floats], to: Path) -> None:
    tone = level(scans['knitted_fleece_diff'], 40)
    wear = clouds((SIZE, SIZE), 50, 21)
    save(to, 'cloth_colour', grey(np.clip(0.80 * tone ** 0.55 * (1 + 0.05 * wear), 0, 1)))
    save(to, 'cloth_normal', normal(slopes(scans['knitted_fleece_nor_gl'], 0.55) + tilt(clouds((SIZE, SIZE), 16, 22) * 0.00016, 0.133 / SIZE)))
    save(to, 'cloth_orm', packed(np.clip(0.86 + 0.03 * wear, 0.7, 1)))


def make(to: Path, folder: Path) -> None:
    scans = {name.split('/')[-1]: scan(folder, name) for name in SCANS}
    suede(scans, to)
    leather(scans, to)
    carbon(to)
    brushed(to)
    seam_picture(to, 'stitch', False)
    seam_picture(to, 'cross', True)
    cloth(scans, to)
    from cockpit_glove import paint
    paint(scans, to)


if __name__ == '__main__':
    make(Path(sys.argv[1] if len(sys.argv) > 1 else 'out/cloth'), Path(sys.argv[2] if len(sys.argv) > 2 else 'out/scan'))
