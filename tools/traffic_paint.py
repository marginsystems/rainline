from __future__ import annotations

import io
import json
import math
import struct
import sys
from collections.abc import Sequence
from pathlib import Path

import matplotlib
import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
MODELS, FONTS, OUT = ROOT / 'public/models/traffic', ROOT / 'src/styles/fonts', ROOT / 'public/mirage/traffic'

SHADE = json.loads('''{
  "size": 2048,
  "scale": 170,
  "views": {
    "bus-left": [0, 0, 1802, 405, 5.3, 2.622],
    "bus-right": [0, 405, 1802, 405, -5.3, 2.622],
    "truck-left": [0, 810, 1037, 459, 3.05, 2.88],
    "van-left": [1037, 810, 850, 313, 2.5, 1.96],
    "truck-front": [0, 1269, 449, 459, -1.32, 2.88],
    "truck-rear": [449, 1269, 449, 459, 1.32, 2.88],
    "bus-front": [898, 1269, 442, 405, -1.3, 2.622],
    "bus-rear": [1340, 1269, 442, 405, 1.3, 2.622],
    "van-front": [0, 1728, 340, 313, -1.0, 1.96],
    "van-rear": [340, 1728, 340, 313, 1.0, 1.96]
  }
}''')
LETTERS = json.loads('''{
  "size": 2048,
  "cell": [1024, 432],
  "title": [140, 300],
  "strips": { "top": 1728, "high": 104, "name": [0, 1024], "advert": [1024, 820], "route": [1844, 104], "disc": [1948, 100] }
}''')

FINER = 2
SKIPPED = ('Interior', '1616862037160')
AXIS = {'left': (2, -1, 0, 1), 'right': (2, 1, 0, -1), 'front': (0, 1, 2, 1), 'rear': (0, -1, 2, -1)}
AROUND = {'ways': 16, 'reaches': (0.005, 0.01, 0.02, 0.04, 0.08, 0.16, 0.32), 'deepest': 0.42, 'strength': 0.94}
STREAK = {'reach': (0.05, 0.62), 'from': (0.16, 0.5), 'jump': 0.02, 'over': 0.25, 'strength': 0.42, 'columns': 0.017}
SEAM = {'dark': 0.8, 'halo': 0.012, 'soft': 0.3}
RIVET = {'radius': 0.0055, 'dark': 0.34}
QUALITY = 86

GAPS: dict[str, Sequence[tuple[float, float, float, float, float, float]]] = {
    'truck-left': [*((z, 0.99, z, 2.73, 0.005, 0.5) for z in (-0.02, -0.97, -1.91))],
    'truck-rear': [(0, 0.9, 0, 2.73, 0.012, 1), (-1.0, 0.9, 1.0, 0.9, 0.008, 0.8), (-1.0, 2.73, 1.0, 2.73, 0.008, 0.9), (-1.0, 0.9, -1.0, 2.73, 0.008, 0.9), (1.0, 0.9, 1.0, 2.73, 0.008, 0.9)],
    'van-rear': [(0, 0.58, 0, 1.82, 0.01, 1)],
    'bus-left': [
        *((z, 0.46, z, 1.05, 0.006, 0.7) for z in (4.62, 1.92, 0.72, -0.5, -1.42, -2.72, -3.9)), *((z, 2.2, z, 2.4, 0.004, 0.45) for z in (3.42, 2.14, 0.8, -0.48, -1.5, -2.8, -4.02)),
        (1.86, 0.5, 0.78, 0.5, 0.005, 0.46), (1.86, 0.84, 0.78, 0.84, 0.005, 0.46), (1.86, 0.5, 1.86, 0.84, 0.005, 0.46), (0.78, 0.5, 0.78, 0.84, 0.005, 0.46),
        (0.66, 0.5, -0.44, 0.5, 0.005, 0.46), (0.66, 0.84, -0.44, 0.84, 0.005, 0.46), (0.66, 0.5, 0.66, 0.84, 0.005, 0.46), (-0.44, 0.5, -0.44, 0.84, 0.005, 0.46),
        (-2.8, 0.55, -3.84, 0.55, 0.005, 0.46), (-2.8, 0.84, -3.84, 0.84, 0.005, 0.46), (-2.8, 0.55, -2.8, 0.84, 0.005, 0.46), (-3.84, 0.55, -3.84, 0.84, 0.005, 0.46),
        (-4.02, 0.72, -4.86, 0.72, 0.005, 0.46), (-4.02, 1.02, -4.86, 1.02, 0.005, 0.46), (-4.02, 0.72, -4.02, 1.02, 0.005, 0.46), (-4.86, 0.72, -4.86, 1.02, 0.005, 0.46),
    ],
    'bus-right': [
        *((z, 0.46, z, 1.05, 0.006, 0.7) for z in (1.92, 0.72, -0.5, -1.42, -2.72)), *((z, 2.2, z, 2.4, 0.004, 0.45) for z in (3.42, 2.14, 0.8, -0.48, -1.5, -2.8)),
        *((z, 0.34, z, 2.18, 0.014, 1) for z in (3.47, 4.55, -2.87, -4.0)), (3.47, 2.18, 4.55, 2.18, 0.014, 1), (-2.87, 2.18, -4.0, 2.18, 0.014, 1),
        (1.86, 0.5, 0.78, 0.5, 0.005, 0.46), (1.86, 0.84, 0.78, 0.84, 0.005, 0.46), (1.86, 0.5, 1.86, 0.84, 0.005, 0.46), (0.78, 0.5, 0.78, 0.84, 0.005, 0.46),
        (0.66, 0.5, -0.44, 0.5, 0.005, 0.46), (0.66, 0.84, -0.44, 0.84, 0.005, 0.46), (0.66, 0.5, 0.66, 0.84, 0.005, 0.46), (-0.44, 0.5, -0.44, 0.84, 0.005, 0.46),
    ],
    'bus-rear': [
        (-0.88, 0.6, 0.88, 0.6, 0.01, 1), (-0.88, 1.49, 0.88, 1.49, 0.01, 1), (-0.88, 0.6, -0.88, 1.49, 0.01, 1), (0.88, 0.6, 0.88, 1.49, 0.01, 1),
        (-0.68, 0.655, -0.6, 0.655, 0.022, 0.9), (0.68, 0.655, 0.6, 0.655, 0.022, 0.9), (-0.9, 2.3, -0.2, 2.3, 0.005, 0.5), (0.2, 2.3, 0.9, 2.3, 0.005, 0.5),
    ],
    'bus-front': [(-0.95, 1.075, 0.95, 1.075, 0.005, 0.6)],
}
RIVETS: dict[str, Sequence[tuple[float, float, float, float, float]]] = {
    'truck-left': [(0.9, 1.02, -2.82, 1.02, 0.075), (0.9, 2.7, -2.82, 2.7, 0.075), *((z + side, 1.08, z + side, 2.66, 0.11) for z in (-0.02, -0.97, -1.91) for side in (-0.022, 0.022))],
    'truck-rear': [(-0.94, 0.95, -0.94, 2.68, 0.11), (0.94, 0.95, 0.94, 2.68, 0.11)],
    'bus-left': [(4.6, 1.035, -4.9, 1.035, 0.09)],
    'bus-right': [(3.4, 1.035, -2.8, 1.035, 0.09)],
}
SOOT: dict[str, Sequence[tuple[float, float, float, float, float]]] = {
    'bus-rear': [(0.62, 0.42, 0.3, 0.55, 0.62), (0, 1.36, 0.8, 0.12, 0.3)],
    'truck-left': [(-1.35, 0.98, 0.7, 0.16, 0.24), (1.79, 0.98, 0.5, 0.14, 0.16)],
    'truck-rear': [(-0.7, 0.9, 0.5, 0.35, 0.3), (0.7, 0.9, 0.5, 0.25, 0.2)],
    'van-left': [(-2.1, 0.62, 0.5, 0.35, 0.22)],
    'van-rear': [(0.5, 0.6, 0.4, 0.4, 0.4), (-0.4, 0.6, 0.5, 0.25, 0.2)],
}

Rows = np.ndarray
SHAPES = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def triangles(name: str) -> Rows:
    data = (MODELS / f'{name}.glb').read_bytes()
    size = struct.unpack('<I', data[12:16])[0]
    head, body = json.loads(data[20:20 + size]), data[28 + size:]

    def read(index: int) -> Rows:
        accessor = head['accessors'][index]
        view, kind, wide = head['bufferViews'][accessor['bufferView']], np.dtype(SHAPES[accessor['componentType']]), WIDE[accessor['type']]
        start, item = view.get('byteOffset', 0) + accessor.get('byteOffset', 0), kind.itemsize * wide
        step = view.get('byteStride') or item
        raw = np.frombuffer(body, dtype=np.uint8, count=(accessor['count'] - 1) * step + item, offset=start)
        rows = np.lib.stride_tricks.as_strided(raw, (accessor['count'], item), (step, 1)).copy().view(kind).reshape(accessor['count'], wide)
        return rows.astype(np.float32) / np.iinfo(kind).max if accessor.get('normalized') else rows

    found = []
    for mesh in (head['meshes'][node['mesh']] for node in head['nodes'] if 'mesh' in node):
        for part in mesh['primitives']:
            if head['materials'][part['material']]['name'] not in SKIPPED:
                found.append(read(part['attributes']['POSITION'])[read(part['indices']).reshape(-1).astype(np.int64)].reshape(-1, 3, 3))
    return np.concatenate(found).astype(np.float64)


def nearest(corners: Rows, side: str, window: Sequence[float], scale: float) -> Rows:
    along, way, deep, toward = AXIS[side]
    wide, high, start, top = int(window[2]) * FINER, int(window[3]) * FINER, window[4], window[5]
    x, y, z = (corners[:, :, along] - start) * way * scale, (top - corners[:, :, 1]) * scale, corners[:, :, deep] * toward
    depth = np.full((high, wide), -9.0)
    double = (x[:, 1] - x[:, 0]) * (y[:, 2] - y[:, 0]) - (x[:, 2] - x[:, 0]) * (y[:, 1] - y[:, 0])
    low_x, high_x = np.clip(np.floor(x.min(axis=1)), 0, wide).astype(int), np.clip(np.ceil(x.max(axis=1)) + 1, 0, wide).astype(int)
    low_y, high_y = np.clip(np.floor(y.min(axis=1)), 0, high).astype(int), np.clip(np.ceil(y.max(axis=1)) + 1, 0, high).astype(int)
    for i in np.nonzero((np.abs(double) > 1e-9) & (high_x > low_x) & (high_y > low_y))[0]:
        a, b, c, d, area = low_x[i], high_x[i], low_y[i], high_y[i], double[i]
        gx, gy = np.arange(a, b)[None, :] + 0.5, np.arange(c, d)[:, None] + 0.5
        first = ((x[i, 1] - gx) * (y[i, 2] - gy) - (x[i, 2] - gx) * (y[i, 1] - gy)) / area
        second = ((x[i, 2] - gx) * (y[i, 0] - gy) - (x[i, 0] - gx) * (y[i, 2] - gy)) / area
        third = 1 - first - second
        inside = (first >= -1e-6) & (second >= -1e-6) & (third >= -1e-6)
        if inside.any():
            held = depth[c:d, a:b]
            np.maximum(held, np.where(inside, first * z[i, 0] + second * z[i, 1] + third * z[i, 2], -9.0), out=held)
    return depth


def shifted(field: Rows, x: int, y: int) -> Rows:
    out, (high, wide) = np.full_like(field, -9.0), field.shape
    out[max(0, -y):min(high, high - y), max(0, -x):min(wide, wide - x)] = field[max(0, y):min(high, high + y), max(0, x):min(wide, wide + x)]
    return out


def buried(depth: Rows, scale: float, reaches: Sequence[float]) -> Rows:
    half, total = AROUND['ways'] // 2, np.zeros_like(depth)
    for way in range(half):
        turn = way * math.pi / half
        steepest = [np.zeros_like(depth), np.zeros_like(depth)]
        for reach in reaches:
            step = max(1.0, reach * scale)
            x, y = round(math.cos(turn) * step), round(math.sin(turn) * step)
            ends = [shifted(depth, x, y), shifted(depth, -x, -y)]
            rises = [np.where(end > -8, end - depth, 0) for end in ends]
            for i in (0, 1):
                rise = rises[i] + np.minimum(rises[1 - i], 0)
                held = np.where(rise > 0.0008, rise * np.clip(1.4 - 1.4 * rise / AROUND['deepest'], 0, 1), 0)
                steepest[i] = np.maximum(steepest[i], held / (step / scale))
        for best in steepest:
            total += best / np.sqrt(1 + best * best)
    return total / AROUND['ways']


def clouds(wide: int, high: int, across: float, down: float, seed: int, octaves: int = 4) -> Rows:
    dice, total, weight = np.random.default_rng(seed), np.zeros((high, wide)), 0.0
    for octave in range(octaves):
        cells = max(2, round(wide / across * 2 ** octave)), max(2, round(high / down * 2 ** octave))
        grid = Image.fromarray(dice.random((cells[1] + 1, cells[0] + 1)).astype(np.float32), 'F')
        total += np.asarray(grid.resize((wide, high), Image.Resampling.BICUBIC)) * 0.5 ** octave
        weight += 0.5 ** octave
    return total / weight


def ease(low: float, high: float, at: Rows) -> Rows:
    t = np.clip((at - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def drips(source: Rows, depth: Rows, scale: float, seed: int) -> Rows:
    high, wide = source.shape
    column = clouds(wide, 1, STREAK['columns'] * scale, 1, seed, 3)[0]
    shortest, longest = STREAK['reach']
    keep, run, out = np.exp(-1 / ((shortest + (longest - shortest) * ease(0.35, 0.75, column) ** 2) * scale)), np.zeros(wide), np.zeros_like(source)
    fed = source * (0.25 + 0.75 * ease(0.42, 0.66, clouds(wide, 1, STREAK['columns'] * 1.7 * scale, 1, seed + 40, 3)[0]))
    for row in range(high):
        jumps = np.abs(depth[row] - depth[max(0, row - 1)]) > STREAK['jump']
        run = np.maximum(np.where(jumps, run * STREAK['over'], run * keep), fed[row])
        out[row] = run
    return out


def drawn(size: tuple[int, int], paint: Sequence[tuple[float, ...]], place: object, scale: float) -> Rows:
    picture = Image.new('F', size, 0)
    pen = ImageDraw.Draw(picture)
    for a0, y0, a1, y1, wide, dark in paint:
        (x0, high0), (x1, high1) = place(a0, y0), place(a1, y1)
        half = max(wide * scale / 2, 0.75)
        pen.rectangle([min(x0, x1) - half, min(high0, high1) - half, max(x0, x1) + half, max(high0, high1) + half], fill=dark)
    return np.asarray(picture)


def blurred(field: Rows, radius: float) -> Rows:
    out, reach = field.astype(np.float64), max(1, round(radius))
    for axis in (0, 1):
        for _ in range(2):
            padded = np.pad(out, [(reach + 1, reach) if i == axis else (0, 0) for i in range(2)], mode='edge').cumsum(axis=axis)
            size = out.shape[axis]
            out = (np.take(padded, np.arange(size) + 2 * reach + 1, axis=axis) - np.take(padded, np.arange(size), axis=axis)) / (2 * reach + 1)
    return out


def shaded(name: str, corners: Rows, seed: int) -> Rows:
    window, side = SHADE['views'][name], name.split('-')[1]
    scale, (along, way, _, _) = SHADE['scale'] * FINER, AXIS[side]
    depth = nearest(corners, side, window, scale)
    high, wide = depth.shape
    solid = depth > -8

    def place(a: float, y: float) -> tuple[float, float]:
        return (a - window[4]) * way * scale, (window[5] - y) * scale

    hidden = buried(depth, scale, AROUND['reaches'])
    crevice = buried(depth, scale, AROUND['reaches'][:3])
    gaps = drawn((wide, high), GAPS.get(name, ()), place, scale)
    dots = Image.new('F', (wide, high), 0)
    pen = ImageDraw.Draw(dots)
    for a0, y0, a1, y1, step in RIVETS.get(name, ()):
        count = max(1, round(math.hypot(a1 - a0, y1 - y0) / step))
        for i in range(count + 1):
            x, y = place(a0 + (a1 - a0) * i / count, y0 + (y1 - y0) * i / count)
            radius = RIVET['radius'] * scale
            pen.ellipse([x - radius, y - radius, x + radius, y + radius], fill=1.0)
    rivets = np.asarray(dots)
    low, full = STREAK['from']
    source = np.maximum(ease(low, full, crevice), np.maximum(gaps * 0.8, rivets * 0.5)) * solid
    streak = blurred(drips(source, depth, scale, seed), 0.0025 * scale)
    halo = blurred(np.maximum(gaps, ease(low, full, crevice)), SEAM['halo'] * scale)
    light = (1 - AROUND['strength'] * np.clip(hidden, 0, 1)) * (1 - STREAK['strength'] * streak) * (1 - SEAM['dark'] * gaps) * (1 - SEAM['soft'] * halo) * (1 - RIVET['dark'] * rivets)
    y, a = np.mgrid[0:high, 0:wide]
    soot = clouds(wide, high, 0.12 * scale, 0.16 * scale, seed + 9)
    for middle, level, across, up, dark in SOOT.get(name, ()):
        x, row = place(middle, level)
        light *= 1 - dark * np.exp(-((a - x) / (across * scale)) ** 2 - ((y - row) / (up * scale)) ** 2) * (0.45 + 1.1 * soot)
    stained = ease(0.4, 0.85, clouds(wide, high, 0.42 * scale, 0.3 * scale, seed + 3, 5))
    light = np.where(solid, light * (1 - 0.1 * stained), 1)
    return light.reshape(high // FINER, FINER, wide // FINER, FINER).mean(axis=(1, 3))


def shade_sheet() -> Image.Image:
    size = SHADE['size']
    sheet = np.ones((size, size))
    held: dict[str, Rows] = {}
    for seed, (name, (x, y, wide, high, _, _)) in enumerate(SHADE['views'].items()):
        model = name.split('-')[0]
        if model not in held:
            held[model] = triangles(model)
        sheet[y:y + high, x:x + wide] = shaded(name, held[model], 11 + seed * 7)
        print(name, 'mean', round(float(sheet[y:y + high, x:x + wide].mean()), 3))
    return Image.fromarray(np.round(np.clip(sheet, 0, 1) * 255).astype(np.uint8), 'L')


SUPER = 3
FACES = {
    'plain': ('repo', 'barlow-condensed-800.woff2'), 'slim': ('repo', 'barlow-condensed-600.woff2'),
    'book': ('mpl', 'STIXGeneralBol.ttf'), 'script': ('mpl', 'STIXGeneralBolIta.ttf'), 'light': ('mpl', 'STIXGeneralItalic.ttf'),
    'sans': ('mpl', 'DejaVuSans-Bold.ttf'), 'lean': ('mpl', 'DejaVuSans-BoldOblique.ttf'), 'slab': ('mpl', 'DejaVuSerif-Bold.ttf'),
}
DOTS_8 = ('01110', '10001', '10001', '01110', '10001', '10001', '01110')


def face_of(name: str, size: int, held: dict[str, bytes] = {}) -> ImageFont.FreeTypeFont:
    if name not in held:
        home, file = FACES[name]
        if home == 'mpl':
            held[name] = (Path(matplotlib.get_data_path()) / 'fonts/ttf' / file).read_bytes()
        else:
            font, buffer = TTFont(FONTS / file), io.BytesIO()
            font.flavor = None
            font.save(buffer)
            held[name] = buffer.getvalue()
    return ImageFont.truetype(io.BytesIO(held[name]), size)


class Art:
    def __init__(self, wide: int, high: int) -> None:
        self.wide, self.high = wide, high
        self.inks = [Image.new('L', (wide * SUPER, high * SUPER), 0) for _ in range(2)]

    def pen(self, ink: int) -> ImageDraw.ImageDraw:
        return ImageDraw.Draw(self.inks[ink])

    def text(self, ink: int, face: str, words: str, x: float, y: float, tall: float, fit: float = 0, stretch: float = 1, lean: float = 0, space: float = 0, cut: bool = False) -> float:
        size = 300
        font = face_of(face, size)
        box = font.getbbox('H')
        cap = box[3] - box[1]
        steps = [font.getlength(letter) + space * cap for letter in words]
        picture = Image.new('L', (int(sum(steps)) + 2 * cap, cap * 3), 0)
        pen, at = ImageDraw.Draw(picture), float(cap)
        for letter, step in zip(words, steps):
            pen.text((at, cap - box[1]), letter, fill=255, font=font)
            at += step
        long = sum(steps) - space * cap
        scale_y = tall * SUPER / cap
        scale_x = min(scale_y * stretch, fit * SUPER / long) if fit else scale_y * stretch
        whole = picture.resize((max(1, round(picture.width * scale_x)), max(1, round(picture.height * scale_y))), Image.Resampling.LANCZOS)
        if lean:
            extra = int(abs(lean) * whole.height) + 2
            whole = whole.transform((whole.width + extra * 2, whole.height), Image.Transform.AFFINE, (1, lean, -extra - lean * (2 * cap * scale_y), 0, 1, 0), Image.Resampling.BICUBIC)
            shift = extra
        else:
            shift = 0
        left, top = round(x * SUPER - (cap + long / 2) * scale_x - shift), round(y * SUPER - 1.5 * cap * scale_y)
        self.stamp(ink, whole, left, top, cut)
        return long * scale_x / SUPER

    def stamp(self, ink: int, picture: Image.Image, left: int, top: int, cut: bool = False) -> None:
        whole = Image.new('L', self.inks[ink].size, 0)
        whole.paste(picture, (left, top))
        here = np.asarray(self.inks[ink], dtype=np.int16)
        there = np.asarray(whole, dtype=np.int16)
        self.inks[ink] = Image.fromarray((np.minimum(here, 255 - there) if cut else np.maximum(here, there)).astype(np.uint8), 'L')

    def shape(self, ink: int, points: Sequence[tuple[float, float]], fill: int = 255) -> None:
        self.pen(ink).polygon([(x * SUPER, y * SUPER) for x, y in points], fill=fill)

    def bar(self, ink: int, x0: float, y0: float, x1: float, y1: float, lean: float = 0, fill: int = 255) -> None:
        self.shape(ink, [(x0 + lean * (y1 - y0), y0), (x1 + lean * (y1 - y0), y0), (x1, y1), (x0, y1)], fill)

    def disc(self, ink: int, x: float, y: float, radius: float, fill: int = 255) -> None:
        self.pen(ink).ellipse([(x - radius) * SUPER, (y - radius) * SUPER, (x + radius) * SUPER, (y + radius) * SUPER], fill=fill)

    def wave(self, ink: int, x0: float, x1: float, y: float, tall: float, long: float, thick: float, fill: int = 255) -> None:
        steps = np.linspace(x0, x1, 240)
        line = y + tall * np.sin((steps - x0) / long * math.tau)
        self.shape(ink, [*zip(steps, line - thick / 2), *zip(steps[::-1], line[::-1] + thick / 2)], fill)

    def leaf(self, ink: int, x: float, y: float, long: float, wide: float, turn: float) -> None:
        t = np.linspace(0, math.pi, 24)
        along, off = (1 - np.cos(t)) / 2 * long, np.sin(t) ** 1.3 * wide / 2
        c, s = math.cos(turn), math.sin(turn)
        self.shape(ink, [*((x + a * c - o * s, y + a * s + o * c) for a, o in zip(along, off)), *((x + a * c + o * s, y + a * s - o * c) for a, o in zip(along[::-1], off[::-1]))])

    def rays(self, ink: int, x: float, y: float, inner: float, outer: float, count: int, start: float, end: float, share: float = 0.5) -> None:
        for i in range(count):
            middle, half = start + (end - start) * (i + 0.5) / count, (end - start) / count * share / 2
            corners = [(inner, middle - half), (outer, middle - half), (outer, middle + half), (inner, middle + half)]
            self.shape(ink, [(x + r * math.cos(turn), y - r * math.sin(turn)) for r, turn in corners])

    def done(self) -> Rows:
        return np.stack([np.asarray(ink.resize((self.wide, self.high), Image.Resampling.LANCZOS)) for ink in self.inks], axis=-1)


def golfo(art: Art) -> None:
    for i, thick in enumerate((26, 17, 10)):
        art.bar(1, 60 + i * 26, 58 + i * 28, 964, 58 + i * 28 + thick, 0.35)
    art.text(0, 'plain', 'GOLFO TRASPORTI', 512, 220, 116, 912, 1.6, 0.2)
    art.bar(0, 60, 326, 964, 396, 0.35)
    art.text(0, 'slim', 'PORTO MIRAGGIO  ·  TEL. 4 17 26', 512, 361, 40, 800, 1.35, 0.2, 0.05, True)


def olio(art: Art) -> None:
    for side in (-1, 1):
        for i in range(5):
            x = 512 + side * (28 + i * 31)
            art.leaf(0, x, 92 - i * 3, 58, 17, math.radians(-38 if side > 0 else 218))
            art.leaf(0, x, 92 - i * 3, 50, 15, math.radians(30 if side > 0 else 150))
        art.wave(0, 512 if side > 0 else 340, 684 if side > 0 else 512, 90, 4, 344, 4)
    for x, y in ((468, 78), (556, 76), (430, 104), (594, 102), (512, 100)):
        art.disc(1, x, y, 15)
    art.text(0, 'book', 'OLIO SERENA', 512, 220, 122, 900, 1.15, 0, 0.04)
    art.bar(1, 90, 312, 934, 318)
    art.bar(1, 90, 324, 934, 327)
    art.text(1, 'light', 'dal frantoio alla tavola, dal 1931', 512, 372, 42, 760, 1.15)


def vermut(art: Art) -> None:
    art.disc(1, 512, 122, 74)
    art.rays(1, 512, 122, 82, 108, 15, 0.08, math.pi - 0.08, 0.42)
    art.bar(1, 380, 116, 644, 240, 0, 0)
    for i in range(3):
        art.wave(0 if i == 1 else 1, 250 + i * 40, 774 - i * 40, 116 + i * 15, 5, 74, 8)
    art.text(0, 'script', 'Vermut Marea', 512, 232, 122, 920, 1.25)
    art.text(1, 'slim', "L'APERITIVO DEL GOLFO", 512, 352, 46, 860, 1.4, 0, 0.32)
    art.bar(0, 60, 392, 964, 402)


def aurora(art: Art) -> None:
    art.rays(1, 512, 142, 60, 124, 17, 0, math.pi, 0.5)
    art.disc(1, 512, 142, 48)
    art.bar(1, 340, 138, 684, 260, 0, 0)
    art.text(0, 'sans', 'LAVANDERIA AURORA', 512, 224, 92, 936, 1.0)
    art.bar(1, 44, 312, 980, 324)
    art.text(0, 'slim', 'BIANCHERIA PER ALBERGHI  ·  TEL. 2 08 93', 512, 366, 42, 900, 1.35, 0, 0.06)


def luna(art: Art) -> None:
    art.disc(1, 512, 78, 58)
    art.disc(1, 534, 66, 50, 0)
    for x, y, size in ((600, 56, 12), (636, 96, 8), (572, 108, 7), (420, 66, 9), (392, 104, 6)):
        art.shape(1, [(x + math.cos(i * math.pi / 5 - math.pi / 2) * size * (1 if i % 2 == 0 else 0.42), y + math.sin(i * math.pi / 5 - math.pi / 2) * size * (1 if i % 2 == 0 else 0.42)) for i in range(10)])
    art.text(0, 'slab', 'PASTIFICIO LUNA', 512, 222, 98, 916, 0.95)
    art.text(1, 'script', 'pasta fresca ogni mattina', 512, 346, 58, 760, 1.15)
    art.bar(0, 60, 398, 964, 406)


def gelati(art: Art) -> None:
    for i in range(6):
        art.bar(1, 0, 30 + i * 18, 1024, 30 + i * 18 + 12 - i)
    mask = Image.new('L', art.inks[1].size, 0)
    ImageDraw.Draw(mask).pieslice([(512 - 118) * SUPER, 20 * SUPER, (512 + 118) * SUPER, 256 * SUPER], 180, 360, fill=255)
    art.inks[1] = Image.fromarray(np.minimum(np.asarray(art.inks[1]), np.asarray(mask)), 'L')
    art.text(0, 'script', 'Gelati Tramonto', 512, 226, 116, 920, 1.2)
    for x in (118, 906):
        art.shape(1, [(x - 24, 340), (x + 24, 340), (x, 412)])
        art.disc(0, x, 326, 27)
    art.text(0, 'slim', 'SPIAGGIA · PORTO · LUNGOMARE', 512, 362, 44, 660, 1.35, 0, 0.08)


def traslochi(art: Art) -> None:
    art.shape(1, [(70, 100), (250, 100), (250, 62), (330, 118), (250, 174), (250, 136), (70, 136)])
    art.shape(1, [(954, 100), (774, 100), (774, 62), (694, 118), (774, 174), (774, 136), (954, 136)])
    art.text(1, 'slim', 'PREVENTIVI', 512, 92, 36, 300, 1.3, 0, 0.1)
    art.text(1, 'slim', 'GRATUITI', 512, 138, 36, 300, 1.3, 0, 0.1)
    art.text(0, 'plain', 'TRASLOCHI', 512, 234, 122, 930, 2.3)
    art.bar(0, 44, 320, 980, 404)
    art.text(0, 'plain', 'MIRAGGIO & FIGLI   TEL. 3 14 72', 512, 362, 52, 880, 1.35, 0, 0.04, True)


def tele(art: Art) -> None:
    art.shape(1, [(508, 26), (516, 26), (542, 146), (532, 146), (512, 52), (492, 146), (482, 146)])
    for y, half in ((68, 9), (96, 15), (124, 21)):
        art.bar(1, 512 - half, y, 512 + half, y + 5)
    for i in range(3):
        radius = 26 + i * 20
        for start in (-38, 142):
            art.pen(1).arc([(512 - radius) * SUPER, (34 - radius) * SUPER, (512 + radius) * SUPER, (34 + radius) * SUPER], start, start + 76, fill=255, width=7 * SUPER)
    art.bar(1, 90, 92, 430, 100)
    art.bar(1, 594, 92, 934, 100)
    art.text(0, 'lean', 'TELE GOLFO', 512, 222, 112, 900, 1.05)
    art.shape(1, [(70, 330), (954, 306), (954, 322), (70, 336)])
    art.text(1, 'plain', 'CANALE 61  LA TV DELLA COSTA', 512, 372, 46, 830, 1.45, 0.16, 0.05)


COMPANIES = (golfo, olio, vermut, aurora, luna, gelati, traslochi, tele)
NAMES = (('plain', 'AUTOLINEE DEL GOLFO', 1.7, 0.2), ('slab', 'CORRIERE MIRAGGIO', 0.95, 0), ('lean', 'LITORANEA AZZURRA', 0.95, 0))


def adverts(row: int, art: Art) -> None:
    middle = art.high / 2
    if row == 0:
        art.text(0, 'book', 'OLIO SERENA', 296, middle, 56, 400, 1.05)
        art.disc(1, 48, middle + 4, 19)
        art.leaf(0, 56, middle - 10, 36, 13, -0.6)
        art.text(1, 'script', 'il sole in tavola', 668, middle, 40, 256, 1.05)
    elif row == 1:
        art.text(0, 'script', 'Vermut Marea', 260, middle, 56, 430, 1.1)
        art.wave(1, 540, 790, middle - 26, 5, 50, 6)
        art.wave(1, 540, 790, middle + 28, 5, 50, 6)
        art.text(1, 'slim', "L'ORA DEL GOLFO", 665, middle + 1, 27, 236, 1.35, 0, 0.08)
    else:
        art.shape(1, [(34, middle + 24), (58, middle - 8), (98, middle - 34), (80, middle + 10), (54, middle + 30)])
        art.text(0, 'plain', 'VIVA AURORA', 290, middle, 58, 330, 1.5, 0.18)
        art.text(1, 'slim', 'STASERA SI PARTE', 648, middle, 42, 270, 1.3, 0.18)


def letter_sheet() -> Image.Image:
    size, (wide, high), strips = LETTERS['size'], LETTERS['cell'], LETTERS['strips']
    sheet = np.zeros((size, size, 3), dtype=np.uint8)
    for i, paint in enumerate(COMPANIES):
        art = Art(wide, high)
        paint(art)
        x, y = i % 2 * wide, i // 2 * high
        sheet[y:y + high, x:x + wide, :2] = art.done()
    tall = strips['high']
    for row, (face, words, stretch, lean) in enumerate(NAMES):
        y = strips['top'] + row * tall
        name = Art(strips['name'][1], tall)
        name.text(0, face, words, name.wide / 2, tall / 2, 68, name.wide - 30, stretch, lean)
        advert = Art(strips['advert'][1], tall)
        adverts(row, advert)
        route = Art(strips['route'][1], tall)
        for down, line in enumerate(DOTS_8):
            for across, dot in enumerate(line):
                if dot == '1':
                    route.disc(0, 24 + across * 14, 10 + down * 14, 6.2)
        disc = Art(strips['disc'][1], tall)
        disc.disc(0, 50, 52, 46)
        disc.disc(1, 50, 52, 46)
        disc.disc(1, 50, 52, 38, 0)
        disc.text(0, 'plain', '80', 50, 52, 38, 58, 1.35, 0, 0, True)
        for key, art in (('name', name), ('advert', advert), ('route', route), ('disc', disc)):
            left = strips[key][0]
            sheet[y:y + tall, left:left + art.wide, :2] = art.done()
    return Image.fromarray(sheet, 'RGB')


def save(picture: Image.Image, name: str, lossless: bool) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    picture.save(path, 'WEBP', quality=100 if lossless else QUALITY, method=6, lossless=lossless)
    print(path.name, picture.size, path.stat().st_size)


if __name__ == '__main__':
    wanted = sys.argv[1:] or ['letters', 'shade']
    if 'letters' in wanted:
        save(letter_sheet(), 'letters.webp', True)
    if 'shade' in wanted:
        save(shade_sheet(), 'shade.webp', False)
