from __future__ import annotations

import io
import json
import math
import sys
import time
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
sys.path.append(str(ROOT / 'cad'))
from helicopter_form import COWL, POD, SPEC  # noqa: E402
from helicopter_glb import write_glb  # noqa: E402

IN, MODEL, SEEN = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
FONTS = ROOT / 'src/styles/fonts'
SIZES = {'skin': 2048, 'works': 1024}
QUALITY = {'colour': 93, 'normal': 94, 'surface': 90}
BUCKETS = (4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048)
SPREAD = 1.6
CHUNK = 4_000_000

WHITE, RED, INK = (238, 233, 222), (178, 22, 20), (36, 37, 41)
DUCT_GREY, YELLOW, DIRT, SOOT = (74, 76, 80), (214, 160, 22), (98, 84, 64), (20, 18, 17)
SWEEP = (-0.62, 0.02, 1.0, 1.15, 4.2, 1.7, -2.6, 0.45)
STRIPE = (0.032, 0.026)
GROOVE = (0.0034, 0.0021)
RIVET = (0.0042, 0.0009)
LATCH = (0.0075, 0.0011)
WAVE = 0.00022
LETTERS = 640.0
FRONT_DOOR = ((2.42, -0.33), (1.53, 0.478), (1.215, 0.568), (0.65, 0.578), (0.65, -0.77), (1.88, -0.76), (1.98, -0.56))
REAR_DOOR = ((0.632, 0.578), (-0.525, 0.578), (-0.525, -0.77), (0.632, -0.77))
COWL_RINGS = (0.66, -0.36, -1.24, -2.22)
COWL_SPLIT = 0.71
BOOM_RINGS = (-2.94, -4.22, -5.52)
BELLY_RUNS, BELLY_RINGS = 0.46, (1.28, 0.62, -0.42, -1.3)
FIN_LINES = (1.18, 1.9)
EXHAUST_REACH = 2.9
EMBLEM = 0.27
GRIME = 0.7

FINISHES: dict[str, tuple[tuple[int, int, int], float, float]] = {
    'white': (WHITE, 0.0, 0.34), 'steel': ((178, 176, 172), 1.0, 0.36), 'hot': ((150, 134, 118), 1.0, 0.42), 'soot': (SOOT, 0.0, 0.95),
    'grey': ((146, 149, 152), 0.0, 0.42), 'dark': ((46, 47, 50), 0.0, 0.5), 'rubber': ((34, 34, 35), 0.0, 0.84), 'seal': ((27, 27, 28), 0.0, 0.62),
    'edge': ((30, 30, 31), 0.0, 0.6), 'lining': ((132, 130, 124), 0.0, 0.8), 'blade': ((58, 60, 63), 0.0, 0.44), 'composite': ((66, 68, 71), 0.0, 0.42),
    'cloth': ((52, 66, 84), 0.0, 0.88), 'seat': ((58, 57, 58), 0.0, 0.78), 'trim': ((44, 44, 46), 0.0, 0.7), 'floor': ((70, 70, 71), 0.0, 0.85),
    'visor': ((16, 17, 20), 0.0, 0.08), 'lens': ((12, 14, 26), 0.0, 0.05), 'screen': ((8, 10, 13), 0.0, 0.12), 'beam': ((236, 238, 240), 0.0, 0.12),
    'lamp-red': ((206, 24, 18), 0.0, 0.12), 'lamp-green': ((24, 170, 72), 0.0, 0.12), 'lamp-white': ((236, 238, 240), 0.0, 0.12),
}
GLOWS = ('screen', 'beam', 'lamp-red', 'lamp-green', 'lamp-white')

Rows = np.ndarray


def linear(colour: Sequence[float] | Rows) -> Rows:
    c = np.asarray(colour, dtype=np.float32) / 255
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4).astype(np.float32)


def shown(light: Rows) -> Rows:
    c = np.clip(light, 0, 1)
    return np.round(255 * np.where(c <= 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - 0.055)).astype(np.uint8)


def ease(low: float, high: float, at: Rows) -> Rows:
    t = np.clip((at - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def noise(points: Rows, scale: float | Sequence[float], seed: int) -> Rows:
    q = points * np.asarray(scale, dtype=np.float32)
    cell = np.floor(q)
    f = q - cell
    f = f * f * (3 - 2 * f)
    i = cell.astype(np.int64)
    total = np.zeros(len(points), dtype=np.float32)
    for corner in range(8):
        step = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
        h = (i[:, 0] + step[0]) * 374761393 + (i[:, 1] + step[1]) * 668265263 + (i[:, 2] + step[2]) * 2147483647 + seed * 1274126177
        h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
        value = ((h ^ (h >> 16)) & 0xffff).astype(np.float32) / 65535
        total += value * np.prod(np.where(step == 1, f, 1 - f), axis=1).astype(np.float32)
    return total


def cloudy(points: Rows, scale: float | Sequence[float], seed: int, octaves: int = 3) -> Rows:
    base, total, weight = np.asarray(scale, dtype=np.float32), np.zeros(len(points), dtype=np.float32), 0.0
    for i in range(octaves):
        share = 0.5 ** i
        total += share * noise(points, base * 2.03 ** i, seed + i)
        weight += share
    return total / weight


class Lettering:
    fonts: dict[str, bytes] = {}

    def __init__(self, text: str, high: float, weight: str = '800', space: float = 0.0) -> None:
        if weight not in self.fonts:
            font, held = TTFont(FONTS / f'barlow-condensed-{weight}.woff2'), io.BytesIO()
            font.flavor = None
            font.save(held)
            self.fonts[weight] = held.getvalue()
        size = 240
        face = ImageFont.truetype(io.BytesIO(self.fonts[weight]), size)
        box = face.getbbox('H')
        cap = box[3] - box[1]
        advance = [face.getlength(letter) + space * cap for letter in text]
        picture = Image.new('L', (int(sum(advance)) + 40, int(cap * 1.5)), 0)
        pen, x = ImageDraw.Draw(picture), 20.0
        for letter, step in zip(text, advance):
            pen.text((x, cap * 0.25 - box[1]), letter, fill=255, font=face)
            x += step
        scale = high * LETTERS / cap
        small = picture.resize((max(2, round(picture.width * scale)), max(2, round(picture.height * scale))), Image.Resampling.LANCZOS)
        self.ink = np.pad(np.asarray(small, dtype=np.float32) / 255, 2)
        self.wide, self.tall = (small.width - 40 * scale) / LETTERS, high
        self.left, self.base = 20 * scale + 2, small.height - cap * 0.25 * scale + 2

    def at(self, along: Rows, up: Rows, centred: bool = True) -> Rows:
        x = (along + (self.wide / 2 if centred else 0)) * LETTERS + self.left - 0.5
        y = self.base - (up + (self.tall / 2 if centred else 0)) * LETTERS - 0.5
        high, wide = self.ink.shape
        x, y = np.clip(x, 0, wide - 1.001), np.clip(y, 0, high - 1.001)
        i, j = x.astype(np.int32), y.astype(np.int32)
        a, b = (x - i).astype(np.float32), (y - j).astype(np.float32)
        return (self.ink[j, i] * (1 - a) + self.ink[j, i + 1] * a) * (1 - b) + (self.ink[j + 1, i] * (1 - a) + self.ink[j + 1, i + 1] * a) * b


@dataclass
class Sheet:
    size: int
    rows: Rows
    columns: Rows
    triangle: Rows
    points: Rows
    normals: Rows
    right: Rows
    above: Rows
    texel: Rows


def covered(uv: Rows, size: int) -> tuple[Rows, Rows]:
    at = uv.astype(np.float64) * size
    at[..., 1] = size - at[..., 1]
    owner, weights = np.full((size, size), -1, dtype=np.int32), np.zeros((size, size, 3), dtype=np.float32)
    a, b, c = at[:, 0], at[:, 1], at[:, 2]
    double = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    low, high = np.floor(at.min(axis=1) - SPREAD).astype(int), np.ceil(at.max(axis=1) + SPREAD).astype(int)
    span = (high - low).max(axis=1)
    edges = np.stack([np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1), np.linalg.norm(b - a, axis=1)], axis=1)
    slack = SPREAD * edges / np.maximum(np.abs(double), 1e-9)[:, None]
    sane = np.abs(double) > 1e-7
    for wider in (True, False):
        smallest = 0
        for bucket in BUCKETS:
            chosen = np.nonzero(sane & (span > smallest) & (span <= bucket))[0]
            smallest = bucket
            if len(chosen) == 0:
                continue
            gy, gx = (grid.reshape(-1) for grid in np.mgrid[0:bucket, 0:bucket])
            for start in range(0, len(chosen), max(1, CHUNK // (bucket * bucket))):
                part = chosen[start: start + max(1, CHUNK // (bucket * bucket))]
                x, y = low[part, 0][:, None] + gx + 0.5, low[part, 1][:, None] + gy + 0.5
                pa, pb, pc, d = a[part], b[part], c[part], double[part][:, None]
                l1 = ((x - pa[:, :1]) * (pc[:, 1:] - pa[:, 1:]) - (pc[:, :1] - pa[:, :1]) * (y - pa[:, 1:])) / d
                l2 = ((pb[:, :1] - pa[:, :1]) * (y - pa[:, 1:]) - (x - pa[:, :1]) * (pb[:, 1:] - pa[:, 1:])) / d
                l0 = 1 - l1 - l2
                give = slack[part] if wider else np.full((len(part), 3), 1e-6)
                inside = (l0 >= -give[:, :1]) & (l1 >= -give[:, 1:2]) & (l2 >= -give[:, 2:]) & (x > 0) & (y > 0) & (x < size) & (y < size)
                which, cell = np.nonzero(inside)
                row, column = y[which, cell].astype(int), x[which, cell].astype(int)
                owner[row, column] = part[which]
                weights[row, column] = np.stack([l0[which, cell], l1[which, cell], l2[which, cell]], axis=1)
    return owner, weights


def sheet(uv: Rows, points: Rows, normals: Rows, corners: Rows, size: int) -> Sheet:
    owner, weights = covered(uv, size)
    rows, columns = np.nonzero(owner >= 0)
    triangle, share = owner[rows, columns], weights[rows, columns]
    place = np.einsum('ij,ijk->ik', share, points[corners[triangle]]).astype(np.float32)
    facing = np.einsum('ij,ijk->ik', np.clip(share, 0, 1), normals[corners[triangle]])
    facing /= np.maximum(np.linalg.norm(facing, axis=1, keepdims=True), 1e-9)
    p, q = points[corners], uv.astype(np.float64)
    e1, e2, d1, d2 = p[:, 1] - p[:, 0], p[:, 2] - p[:, 0], q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]
    det = d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1]
    det = np.where(np.abs(det) < 1e-14, 1e-14, det)[:, None]
    along, up = (e1 * d2[:, 1:] - e2 * d1[:, 1:]) / det, (e2 * d1[:, :1] - e1 * d2[:, :1]) / det
    long = np.maximum(np.linalg.norm(along, axis=1), 1e-9)
    right, above = along / long[:, None], up / np.maximum(np.linalg.norm(up, axis=1, keepdims=True), 1e-9)
    return Sheet(size, rows, columns, triangle, place, facing.astype(np.float32), right[triangle].astype(np.float32), above[triangle].astype(np.float32), (long / size)[triangle].astype(np.float32))


def filled(values: Rows, page: Sheet) -> Rows:
    size, layers = page.size, values.shape[1]
    colour, weight = np.zeros((size, size, layers), dtype=np.float32), np.zeros((size, size, 1), dtype=np.float32)
    colour[page.rows, page.columns], weight[page.rows, page.columns] = values, 1
    levels = [(colour, weight)]
    while levels[-1][0].shape[0] > 1:
        c, w = levels[-1]
        half = c.shape[0] // 2
        summed, held = (c * w).reshape(half, 2, half, 2, layers).sum(axis=(1, 3)), w.reshape(half, 2, half, 2, 1).sum(axis=(1, 3))
        levels.append((summed / np.maximum(held, 1e-6), np.minimum(held, 1)))
    full = levels[-1][0]
    for c, w in reversed(levels[:-1]):
        full = c * w + full.repeat(2, axis=0).repeat(2, axis=1) * (1 - w)
    return full


def outline(z: Rows, y: Rows, shape: Sequence[tuple[float, float]], corner: float, normal: Rows) -> tuple[Rows, Rows]:
    best, inside = np.full(len(z), 1e9, dtype=np.float32), np.zeros(len(z), dtype=bool)
    tilt = np.zeros(len(z), dtype=np.float32)
    middle = np.mean(shape, axis=0)
    held = [(p[0] + np.sign(middle[0] - p[0]) * corner, p[1] + np.sign(middle[1] - p[1]) * corner) for p in shape] if corner > 0 else list(shape)
    for (az, ay), (bz, by) in zip(held, [*held[1:], held[0]]):
        dz, dy = bz - az, by - ay
        t = np.clip(((z - az) * dz + (y - ay) * dy) / (dz * dz + dy * dy), 0, 1)
        gz, gy = z - az - dz * t, y - ay - dy * t
        gap = np.hypot(gz, gy)
        nearer = gap < best
        size = np.maximum(gap, 1e-6)
        tilt = np.where(nearer, (gz * normal[:, 2] + gy * normal[:, 1]) / size, tilt)
        best = np.where(nearer, gap, best)
        inside ^= ((ay > y) != (by > y)) & (z < (bz - az) * (y - ay) / (by - ay if by != ay else 1e-9) + az)
    signed = np.where(inside, -best, best) - corner
    return signed / np.sqrt(np.maximum(1 - tilt * tilt, 0.12)), inside


def sweep(z: Rows) -> Rows:
    low, lean, start, rise, run, power, turn, flare = SWEEP
    back = np.clip((start - z) / run, 0, 1.4)
    return low + lean * np.maximum(z - start, 0) + rise * back ** power + flare * np.maximum(turn - z, 0) ** 2


def groove(gap: Rows) -> Rows:
    return -GROOVE[1] * np.exp(-(gap / GROOVE[0]) ** 2)


def studs(across: Rows, along: Rows, pitch: float, kind: tuple[float, float] = RIVET) -> Rows:
    step = (along / pitch - np.floor(along / pitch) - 0.5) * pitch
    return kind[1] * np.exp(-((across * across + step * step) / (kind[0] * kind[0])) ** 2)


class Skin:
    def __init__(self, page: Sheet, regions: Rows, names: list[str]) -> None:
        self.page, self.region, self.names = page, regions, names

    def of(self, *names: str) -> Rows:
        return np.isin(self.region, [self.names.index(name) for name in names if name in self.names])

    def rolled(self, points: Rows, form: object, chosen: Rows) -> Rows:
        out = np.zeros((len(points), 2), dtype=np.float32)
        side = np.where(points[chosen, 0] >= 0, 1.0, -1.0)
        out[chosen] = form.unrolled(points[chosen].astype(np.float64), side)
        return out

    def relief(self, points: Rows, whole: bool = True) -> tuple[Rows, Rows]:
        n, x, y, z = self.page.normals, points[:, 0], points[:, 1], points[:, 2]
        flank, belly = ease(0.25, 0.45, np.abs(n[:, 0])), ease(0.35, 0.6, -n[:, 1])
        height, lines = np.zeros(len(points), dtype=np.float32), np.zeros(len(points), dtype=np.float32)

        def cut(gap: Rows, where: Rows, line: float = 1.0) -> None:
            nonlocal height, lines
            height += groove(gap) * where
            lines = np.maximum(lines, np.exp(-(gap / (GROOVE[0] * 1.15)) ** 2) * where * line)

        def stud(across: Rows, along: Rows, pitch: float, where: Rows, kind: tuple[float, float] = RIVET) -> None:
            nonlocal height
            height += studs(across, along, pitch, kind) * where

        pod, cowl, boom, fin = self.of('pod'), self.of('cowl'), self.of('boom'), self.of('fin')
        roll = self.rolled(points, POD, pod)
        for shape in (FRONT_DOOR, REAR_DOOR):
            gap, _ = outline(z, y, shape, 0.05, n)
            cut(np.abs(gap), pod * flank)
        cabin = pod & (z > -1.62) & (z < 1.7)
        cut(np.abs(z + 1.5), pod * flank * (y < 0.6))
        for run in BELLY_RINGS:
            cut(np.abs(z - run), cabin * belly * (np.abs(x) < BELLY_RUNS + 0.002))
            for by in (-0.017, 0.017):
                stud(z - run - by, x, 0.055, cabin * belly * (np.abs(x) < BELLY_RUNS))
        cut(np.abs(np.abs(x) - BELLY_RUNS), cabin * belly * (z < BELLY_RINGS[0]) * (z > BELLY_RINGS[-1]))
        for by in (-0.017, 0.017):
            stud(np.abs(x) - BELLY_RUNS - by, z, 0.055, cabin * belly * (z < BELLY_RINGS[0]) * (z > BELLY_RINGS[-1]))
        for run in BOOM_RINGS:
            cut(np.abs(z - run), pod * 1.0)
            for by in (-0.016, 0.016):
                stud(z - run - by, roll[:, 1], 0.042, pod * 1.0)
        for run in np.linspace(BOOM_RINGS[0], BOOM_RINGS[2], 7)[1:-1]:
            stud(z - run, roll[:, 1], 0.05, pod * 0.8)
        aft = pod & (z < BOOM_RINGS[0]) & (z > -6.0)
        for level in (-0.13, 0.12):
            stud(roll[:, 1] - level, z, 0.05, aft * 0.8)
        for run in COWL_RINGS:
            cut(np.abs(z - run), cowl * 1.0)
            for by in (-0.03, 0.03):
                stud(z - run - by, y + np.abs(x), 0.17, cowl * 1.0, LATCH)
        split = np.abs(y - COWL_SPLIT) / np.sqrt(np.maximum(1 - n[:, 1] ** 2, 0.12))
        length = (z < COWL_RINGS[0]) & (z > COWL_RINGS[-1])
        cut(split, cowl * length)
        stud(split - 0.03, z, 0.2, cowl * length, LATCH)
        slot = SPEC['intake']['at'], SPEC['intake']['size']
        frame = [(slot[0][2] + slot[1][0] / 2 + 0.05, slot[0][1] - slot[1][1] / 2 - 0.05), (slot[0][2] + slot[1][0] / 2 + 0.05, slot[0][1] + slot[1][1] / 2 + 0.05), (slot[0][2] - slot[1][0] / 2 - 0.05, slot[0][1] + slot[1][1] / 2 + 0.05), (slot[0][2] - slot[1][0] / 2 - 0.05, slot[0][1] - slot[1][1] / 2 - 0.05)]
        gap, _ = outline(z, y, frame, 0.06, n)
        cut(np.abs(gap), cowl * flank)
        stud(gap - 0.02, z + y, 0.09, cowl * flank * (np.abs(gap - 0.02) < 0.02))
        for run in np.arange(-3.25, -5.95, -0.45):
            cut(np.abs(z - run), boom * 1.0)
        stud(np.abs(x) - 0.078, z, 0.15, boom * 1.0, LATCH)
        for level in FIN_LINES:
            cut(np.abs(y - level), fin * 1.0)
            for by in (-0.017, 0.017):
                stud(y - level - by, z, 0.05, fin * 1.0)
        lead = z + 5.93 + 0.95 * np.maximum(y - 0.62, 0) + 0.55 * np.maximum(0.62 - y, 0) + 0.24
        stud(lead, y, 0.05, fin * (y > 1.18))
        flat = self.of('stabiliser')
        for run in (0.34, 0.9):
            cut(np.abs(np.abs(x) - run), flat * 1.0)
            stud(np.abs(x) - run - 0.017, z, 0.045, flat * 1.0)
        stud(z + 5.2, x, 0.05, flat * 1.0)
        if whole:
            height += WAVE * (cloudy(points, 2.6, 5, 2) - 0.5) * 2
        return height, lines

    def livery(self) -> tuple[Rows, Rows]:
        page = self.page
        p, n = page.points, page.normals
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        side, soft = np.where(x >= 0, 1.0, -1.0).astype(np.float32), np.maximum(page.texel, 0.0025)
        white, red, ink = linear(WHITE), linear(RED), linear(INK)
        light = np.tile(white, (len(p), 1))

        def lay(colour: Rows, share: Rows) -> None:
            nonlocal light
            light += (colour - light) * np.clip(share, 0, 1)[:, None]

        def edge(gap: Rows) -> Rows:
            return np.clip(0.5 - gap / soft, 0, 1)

        hull = self.of('pod', 'cowl', 'boom')
        line = sweep(z)
        slope = (sweep(z - 0.01) - sweep(z + 0.01)) / 0.02
        over = (y - line) / np.sqrt(1 + slope * slope)
        lay(ink, hull * edge(np.abs(over - STRIPE[0] - STRIPE[1] / 2) - STRIPE[1] / 2))
        lay(red, hull * edge(over))
        lay(red, self.of('fin', 'stabiliser', 'duct') * 1.0)
        around = np.hypot(y - SPEC['fin']['duct']['y'], z - SPEC['fin']['duct']['z'])
        lay(linear(DUCT_GREY), self.of('duct') * edge(around - SPEC['fin']['duct']['inner'] - 0.018))
        lay(white, self.of('fin') * edge(np.abs(around - SPEC['fin']['duct']['outer'] - 0.035) - 0.016))
        plates = self.of(*[name for name in self.names if name.startswith('plate')])
        lay(red, plates * np.maximum(edge(1.03 - y), edge(y - 0.32)))
        lay(ink, plates * np.maximum(edge(np.abs(y - 0.995) - 0.012), edge(np.abs(y - 0.355) - 0.012)))
        flank = np.abs(n[:, 0]) > 0.3
        roll = self.rolled(p, POD, self.of('pod'))
        name = Lettering('TELE GOLFO', 0.215, '800', 0.06)
        lay(white, (self.of('pod') & flank & (z < -3.3)) * name.at(-side * (z + 4.18), roll[:, 1] - 0.005))
        cowl = self.of('cowl') & flank
        lift = np.sqrt(np.maximum(1 - n[:, 1] ** 2, 0.2))
        up = (y - 0.905) / lift
        lay(red, cowl * edge(np.hypot(z + EMBLEM, up) - 0.15))
        lay(white, cowl * Lettering('9', 0.195).at(-side * (z + EMBLEM), up))
        lay(ink, cowl * Lettering('TELE GOLFO', 0.13, '800', 0.05).at(-side * (z + EMBLEM + 0.63), up))
        lay(white, (self.of('pod') & (n[:, 1] < -0.4) & (np.abs(x) < 0.8) & (z < 0.95) & (z > -0.8)) * Lettering('TG9', 0.66, '800', 0.04).at(-x, -(z - 0.1)))
        fin = self.of('fin')
        lay(white, fin * Lettering('9', 0.5).at(-side * (z + 7.0), y - 1.62))
        lay(white, fin * Lettering('I-TG09', 0.105, '600', 0.08).at(-side * (z + 6.72), y + 0.12))
        door = self.of('pod') & flank
        lay(ink, door * Lettering('I-TG09', 0.12, '600', 0.08).at(-side * (z + 1.95), y - 0.42))
        lay(red, door * Lettering('RIPRESE AEREE', 0.056, '600', 0.12).at(-side * (z - 0.05), y + 0.365))
        for z0, words in ((0.62, 'APRIRE'), (0.79, 'TIRARE')):
            lay(ink, door * Lettering(words, 0.026, '600', 0.1).at(-side * (z - z0), y + 0.49))
        cap = np.hypot(z + 1.0, (y + 0.5) / lift)
        fuel = self.of('pod') & (x < 0) & flank
        lay(ink, fuel * edge(np.abs(cap - 0.062) - 0.004))
        lay(linear(YELLOW), fuel * edge(np.abs(cap - 0.078) - 0.006))
        lay(ink, fuel * Lettering('JET A-1', 0.028, '600', 0.1).at(-side * (z + 1.0), y + 0.62))
        rough = np.full(len(p), 0.3, dtype=np.float32)
        return light, rough

    def weather(self, light: Rows, rough: Rows, lines: Rows, shade: Rows) -> tuple[Rows, Rows]:
        p, n = self.page.points, self.page.normals
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        light *= (1 - 0.72 * lines)[:, None]
        light *= (0.965 + 0.05 * cloudy(p, 1.4, 11))[:, None]
        exhaust = SPEC['exhaust']
        turn, rise = exhaust['turn'], exhaust['rise']
        aim = np.array([math.sin(turn) * math.cos(rise), math.sin(rise), -math.cos(turn) * math.cos(rise)])
        tip = np.array(exhaust['at']) + aim * exhaust['length']
        streaks = cloudy(p, (9.0, 9.0, 1.1), 23)
        behind = np.maximum(tip[2] + 0.35 - z, 0)
        reach = 0.19 + 0.13 * behind
        off = np.hypot(np.abs(x) - tip[0] * np.exp(-behind * 0.55), y - (tip[1] - 0.24 * behind))
        soot = np.exp(-(off / reach) ** 2) * ease(0.0, 0.4, behind) * np.exp(-behind / EXHAUST_REACH) * (0.45 + 0.9 * streaks) * ~self.of('fin', 'duct')
        mouth = np.array(exhaust['at'])
        near = np.sqrt((np.abs(x) - mouth[0] - 0.05) ** 2 + (y - mouth[1]) ** 2 + (z - mouth[2]) ** 2)
        soot = np.clip(np.maximum(soot, self.of('cowl') * np.exp(-((near - 0.12) / 0.09) ** 2) * (0.25 + 0.6 * streaks) * (near > 0.05)), 0, 0.88)
        light += (linear(SOOT) - light) * (soot * 0.82)[:, None]
        under = ease(0.2, 0.8, -n[:, 1])
        drips = cloudy(p, (14.0, 3.0, 0.9), 41)
        grime = under * ease(0.42, 0.75, drips) * 0.34 * self.of('pod') + (1 - shade) ** 1.4 * 0.3 + ease(-0.55, -0.95, y) * 0.1 * self.of('pod')
        light += (linear(DIRT) * 0.5 - light) * np.clip(grime * GRIME, 0, 0.5)[:, None]
        rough = rough + 0.5 * soot + 0.3 * GRIME * np.clip(grime, 0, 1) + 0.06 * (cloudy(p, 5.0, 7) - 0.5)
        return light, np.clip(rough, 0.16, 0.95)

    def normal(self) -> Rows:
        page = self.page
        step = np.maximum(page.texel, 0.001)[:, None] * 0.75
        slopes = []
        for way in (page.right, page.above):
            ahead, _ = self.relief(page.points + way * step)
            back, _ = self.relief(page.points - way * step)
            slopes.append((ahead - back) / (2 * step[:, 0]))
        facing = np.stack([-slopes[0], -slopes[1], np.ones(len(step))], axis=1)
        return facing / np.linalg.norm(facing, axis=1, keepdims=True)


def machinery(page: Sheet, parts: list[dict], owner: Rows, shade: Rows) -> tuple[Rows, Rows, Rows]:
    p, n = page.points, page.normals
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    kinds = sorted({part['finish'] for part in parts})
    table = np.array([[*linear(FINISHES[kind][0]), FINISHES[kind][1], FINISHES[kind][2]] for kind in kinds], dtype=np.float32)
    kind = np.array([kinds.index(part['finish']) for part in parts])[owner]
    rows = table[kind]
    light, metal, rough = rows[:, :3].copy(), rows[:, 3].copy(), rows[:, 4].copy()
    names = np.array([part['name'] for part in parts])[owner]

    def lay(colour: Rows, share: Rows, shine: float | None = None, dull: float | None = None) -> None:
        nonlocal light, metal, rough
        share = np.clip(share, 0, 1).astype(np.float32)
        light += (colour - light) * share[:, None]
        metal = metal if shine is None else metal + (shine - metal) * share
        rough = rough if dull is None else rough + (dull - rough) * share

    grain, broad = cloudy(p, 34.0, 3), cloudy(p, 6.0, 9)
    light *= (0.86 + 0.28 * broad)[:, None]
    rough = rough + 0.14 * (grain - 0.5) * (rough > 0.2)
    blade = names == 'blade'
    lead = x - (-SPEC['rotor']['sweep'] * np.clip((z - 4.88) / (SPEC['rotor']['radius'] - 4.88), 0, 1) ** 2)
    lay(linear((186, 186, 184)), blade * ease(0.05, 0.056, lead) * ease(1.28, 1.32, z), 1.0, 0.3)
    lay(linear(YELLOW), blade * ease(4.78, 4.785, z) * (1 - ease(4.98, 4.985, z)), 0.0, 0.42)
    lay(linear((44, 45, 47)), blade * ease(0.0, 0.6, grain) * 0.25)
    skids = names == 'skids'
    lay(linear((198, 196, 190)), skids * ease(0.62, 0.8, broad * 0.6 + grain * 0.4 + 0.3 * (n[:, 1] < -0.5)) * (y < -1.5), 1.0, 0.4)
    lay(linear(DIRT) * 0.6, skids * ease(-1.3, -1.62, y) * 0.35 * grain, 0.0, 0.8)
    pipes = names == 'exhaust'
    turn, rise = SPEC['exhaust']['turn'], SPEC['exhaust']['rise']
    along = (np.abs(x) - SPEC['exhaust']['at'][0]) * math.sin(turn) * math.cos(rise) + (y - SPEC['exhaust']['at'][1]) * math.sin(rise) - (z - SPEC['exhaust']['at'][2]) * math.cos(turn) * math.cos(rise)
    lay(linear((118, 92, 66)), pipes * ease(0.1, 0.3, along + 0.12 * broad) * 0.7)
    lay(linear((74, 78, 96)), pipes * ease(0.3, 0.44, along + 0.1 * broad) * 0.6)
    lay(linear(SOOT), pipes * ease(0.42, 0.53, along + 0.08 * grain) * 0.8, 0.2, 0.8)
    helmet = names == 'helmet'
    lay(linear(RED), helmet * ease(0.032, 0.026, np.abs(np.abs(x) - 0.38)))
    screens = names == 'screen'
    up, across = (y + 0.332) / 0.0775, (np.abs(np.abs(x) - 0.38) - 0.115) / 0.098
    front = screens * (n[:, 2] < -0.5)
    lay(linear((38, 92, 150)), front * (up > 0.1 * across) * (np.abs(across) < 0.86) * (np.abs(up) < 0.8))
    lay(linear((112, 76, 40)), front * (up <= 0.1 * across) * (np.abs(across) < 0.86) * (np.abs(up) < 0.8))
    lay(linear((220, 230, 226)), front * (np.abs(up - 0.1 * across) < 0.05) * (np.abs(across) < 0.86))
    lay(linear((90, 220, 130)), front * (np.abs(np.abs(across) - 0.7) < 0.05) * (np.abs(up) < 0.55))
    watch = (names == 'monitor') * (n[:, 2] < -0.5)
    lay(linear((60, 74, 86)), watch * ease(0.35, 0.7, cloudy(p, 40.0, 77)))
    dash = (names == 'instrument panel') * (n[:, 2] < -0.6)
    dial = np.hypot((x + 0.022) % 0.088 - 0.044, (y + 0.47) % 0.088 - 0.044)
    lay(linear((150, 152, 150)), dash * (np.abs(x) < 0.2) * (np.abs(dial - 0.031) < 0.003))
    ball = np.isin(names, ['camera ball', 'downlink pod', 'aerials'])
    lay(linear((206, 206, 202)), ball * 0.6)
    painted = metal < 0.5
    light *= (1 - 0.55 * (1 - shade) * painted)[:, None]
    lay(linear(DIRT) * 0.4, np.isin(names, ['step', 'cross tube saddle', 'wear shoe', 'fixed ring', 'mast boot']) * ease(0.45, 0.8, grain) * 0.4, None, 0.8)
    return light, metal, np.clip(rough, 0.04, 0.97)


def jpeg(picture: Rows, kind: str) -> bytes:
    held = io.BytesIO()
    Image.fromarray(picture).save(held, 'JPEG', quality=QUALITY[kind], subsampling=0, optimize=True)
    return held.getvalue()


def occlusion(name: str, page: Sheet) -> Rows:
    picture = Image.open(IN / f'occlusion-{name}.png').convert('L')
    level = np.asarray(picture, dtype=np.float32) / 255
    buried = level == 0
    level = np.where(buried, 1.0, level)
    soft = (level + np.roll(level, 1, 0) + np.roll(level, -1, 0) + np.roll(level, 1, 1) + np.roll(level, -1, 1)) / 5
    return soft[page.rows, page.columns]


def main() -> None:
    arrays, listed = np.load(IN / 'atlas.npz'), json.loads((IN / 'atlas.json').read_text())
    SEEN.mkdir(parents=True, exist_ok=True)
    pictures: dict[str, bytes] = {}
    for name, size in SIZES.items():
        begun = time.time()
        points, normals, corners = arrays[f'{name}.v'].astype(np.float64), arrays[f'{name}.n'].astype(np.float64), arrays[f'{name}.t']
        page = sheet(arrays[f'{name}.uv'], points, normals, corners, size)
        owner, parts = arrays[f'{name}.owner'][page.triangle], listed[name]
        shade = occlusion(name, page)
        print(f'{name}: {len(page.rows) / size ** 2:.2f} covered, texel {np.median(page.texel) * 1000:.1f} mm, occlusion {shade.mean():.2f}, {time.time() - begun:.1f} s')
        if name == 'skin':
            names = sorted({part['region'] for part in parts})
            skin = Skin(page, np.array([names.index(part['region']) for part in parts])[owner], names)
            light, rough = skin.livery()
            _, lines = skin.relief(page.points, False)
            light, rough = skin.weather(light, rough, lines, shade)
            metal = np.zeros(len(rough), dtype=np.float32)
            pictures['skin normal'] = jpeg(np.round(127.5 + 127.5 * filled(skin.normal(), page)).clip(0, 255).astype(np.uint8), 'normal')
        else:
            light, metal, rough = machinery(page, parts, owner, shade)
        pictures[f'{name} colour'] = jpeg(shown(filled(light, page)), 'colour')
        pictures[f'{name} surface'] = jpeg(np.round(255 * filled(np.stack([shade, rough, metal], axis=1), page)).clip(0, 255).astype(np.uint8), 'surface')
        print(f'{name} painted: {time.time() - begun:.1f} s')
    for name, data in pictures.items():
        (SEEN / f'{name.replace(" ", "-")}.jpg').write_bytes(data)
        print(f'   {name}: {len(data) / 1024:.0f} KB')
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    write_glb(MODEL, arrays, listed, pictures, GLOWS)


if __name__ == '__main__':
    main()
