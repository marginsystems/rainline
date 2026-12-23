from __future__ import annotations

from pathlib import Path

import numpy as np
import numpy.typing as npt

from coast_houses_atlas import (
    CLAY, CLOTHS, COPPER, STONE, STONE_PPM, STRIP_PPM, STRIPS, WALL, WALL_PPM, Field, Region, Sheet, blank_sheet, blur, cloud,
    luma, mix, normal_to_slope, read_image, sample_tiled, slopes, smooth, to_linear,
)

Owners = npt.NDArray[np.int32]

STOREY = 3.1
SILL = 1.0
WALL_MEAN = 0.75
STAIN_COLUMNS: tuple[float, ...] = (1.6, 4.1, 6.2, 9.1, 11.0, 13.7, 15.6, 18.6, 20.7)
CLEAN_SPAN = (22.4, 32.0)
STAIN_WIDTH = 0.94
STAIN_LEVELS = 5
STUCCO_TILE = 3.4
STUCCO_GAIN = 0.9
PATCHES = 30
CRACKS = 22
DIRT = (0.41, 0.43, 0.39)
DAMP = (0.46, 0.51, 0.45)
RENDER_UNDER = (0.54, 0.60, 0.56)
BRICK_UNDER = (0.38, 0.36, 0.31)
STONE_COURSE = 0.31
STONE_LENGTH = 0.46
MORTAR = (0.42, 0.37, 0.30)
STONE_TONES: tuple[tuple[float, float, float], ...] = (
    (0.36, 0.30, 0.23), (0.30, 0.26, 0.21), (0.42, 0.34, 0.25), (0.26, 0.235, 0.205), (0.38, 0.29, 0.20), (0.33, 0.30, 0.26),
)
CLOTH_TONES: tuple[tuple[float, float, float], ...] = (
    (0.80, 0.79, 0.76), (0.72, 0.73, 0.75), (0.30, 0.40, 0.52), (0.58, 0.20, 0.15), (0.74, 0.66, 0.46), (0.78, 0.76, 0.70),
    (0.22, 0.30, 0.25), (0.66, 0.42, 0.36),
)
STRIPED_CLOTHS: tuple[int, ...] = (5, 6)


def stucco(root: Path, h: int, w: int, ppm: float, seed: int) -> tuple[Field, Field]:
    source = to_linear(read_image(root / 'public/textures/stucco_diff.jpg'))
    normal = read_image(root / 'public/textures/stucco_nor_gl.jpg') * 2.0 - 1.0
    tone = luma(source)
    ratio = tone / np.maximum(blur(tone, (40.0, 40.0)), 1e-3) - 1.0
    grain = normal_to_slope(normal)
    tile = STUCCO_TILE * ppm
    pick = smooth(cloud(h, w, seed, (1.1 * ppm, 1.1 * ppm)), -0.35, 0.35)
    first = sample_tiled(ratio, h, w, tile, (0.13, 0.31))
    second = sample_tiled(ratio, h, w, tile * 0.87, (0.57, 0.74), True)
    slope_a = sample_tiled(grain, h, w, tile, (0.13, 0.31))
    slope_b = sample_tiled(grain, h, w, tile * 0.87, (0.57, 0.74), True) * np.array([-1.0, 1.0], np.float32)
    return mix(first, second, pick), mix(slope_a, slope_b, pick)


def blob(h: int, w: int, ppm: float, cx: float, cy: float, rx: float, ry: float, wobble: Field) -> Field:
    x = np.abs((np.arange(w) / ppm - cx + w / ppm / 2) % (w / ppm) - w / ppm / 2)[None, :] / rx
    y = np.abs(np.arange(h) / ppm - cy)[:, None] / ry
    return ((x ** 3.2 + y ** 3.2) ** (1 / 3.2) + wobble).astype(np.float32)


def crack_lines(h: int, w: int, ppm: float, seed: int) -> Field:
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    for _ in range(CRACKS):
        x, y = rng.uniform(0, w), rng.uniform(0.5 * ppm, h)
        heading = lean = rng.choice([-1.0, 1.0]) * rng.uniform(0.7, 2.4)
        strength = rng.uniform(0.35, 1.0)
        for step in range(int(rng.uniform(0.8, 3.6) * ppm)):
            heading += rng.normal(0, 0.17) + 0.07 * (lean - heading)
            x += np.cos(heading)
            y += np.sin(heading) * 0.95
            if not 1 <= y < h - 1:
                break
            out[int(y), int(x) % w] = strength
    return np.clip(blur(out, (0.75, 0.75)) * 3.2, 0.0, 1.0)


def sill_stains(h: int, w: int, ppm: float, seed: int) -> Field:
    rng = np.random.default_rng(seed)
    streak = cloud(h, w, seed + 1, (0.05 * ppm, 2.2 * ppm), 1.2)
    streak = smooth(streak, -0.9, 1.5)
    out = np.zeros((h, w), np.float32)
    xs = np.arange(w) / ppm
    ys = np.arange(h) / ppm
    for column in STAIN_COLUMNS:
        for level in range(STAIN_LEVELS):
            top = STOREY * level + SILL - 0.04
            reach = rng.uniform(0.35, 1.05)
            power = rng.uniform(0.25, 1.0)
            left, right = rng.uniform(0.5, 1.1, 2)
            half = STAIN_WIDTH / 2
            across = 0.42 * np.clip(1.0 - (np.abs(xs - column) / (half + 0.04)) ** 6, 0.0, 1.0)
            across = across + left * np.exp(-((xs - column + half) / 0.055) ** 2) + right * np.exp(-((xs - column - half) / 0.055) ** 2)
            drop = np.where(ys < top, np.exp(-np.maximum(top - ys, 0.0) / reach), 0.0)
            out += power * drop[:, None].astype(np.float32) * across[None, :].astype(np.float32)
    return np.clip(out * (0.25 + 0.95 * streak), 0.0, 1.0).astype(np.float32)


def wall_sheet(root: Path) -> Sheet:
    h, w, ppm = WALL.h, WALL.w, WALL_PPM
    sheet = blank_sheet(h, w)
    ys = (np.arange(h) / ppm)[:, None].astype(np.float32)
    grain, grain_slope = stucco(root, h, w, ppm, 11)
    broad = cloud(h, w, 21, (3.4 * ppm, 2.6 * ppm))
    medium = cloud(h, w, 22, (0.7 * ppm, 0.6 * ppm))
    fine = cloud(h, w, 23, (0.09 * ppm, 0.09 * ppm), 1.1)
    tone = 1.0 + 0.050 * broad + 0.032 * medium + 0.012 * fine + STUCCO_GAIN * grain
    color = np.stack([tone, tone * (0.988 - 0.008 * medium), tone * (0.965 - 0.018 * broad)], -1).astype(np.float32)
    height = 0.0022 * cloud(h, w, 24, (0.9 * ppm, 0.7 * ppm), 1.9) + 0.00035 * fine
    rough = 0.90 + 0.03 * medium

    rng = np.random.default_rng(31)
    wobble = 0.10 * cloud(h, w, 32, (0.35 * ppm, 0.35 * ppm))
    for _ in range(PATCHES):
        distance = blob(h, w, ppm, rng.uniform(0, w / ppm), rng.uniform(0.4, 14.5), rng.uniform(0.25, 1.3), rng.uniform(0.25, 1.1), wobble)
        inside = smooth(-distance, -1.0, -0.93)
        rim = np.exp(-((distance - 1.0) / 0.035) ** 2)
        gain = rng.choice([rng.uniform(0.84, 0.93), rng.uniform(1.04, 1.10)])
        color *= (1.0 + (gain - 1.0) * inside - 0.07 * rim)[..., None]
        height += 0.0018 * inside

    low = np.exp(-ys / 1.1)
    flaking = cloud(h, w, 41, (0.85 * ppm, 0.70 * ppm)) + 0.42 * cloud(h, w, 42, (0.16 * ppm, 0.16 * ppm)) + 0.75 * low
    flaking = flaking + 0.85 * np.minimum(cloud(h, w, 44, (4.2 * ppm, 3.0 * ppm)), 0.9)
    bare = smooth(flaking, 2.72, 2.82)
    deep = smooth(flaking, 3.26, 3.36)
    rock = cloud(h, w, 43, (0.11 * ppm, 0.07 * ppm), 1.3)
    under = np.asarray(RENDER_UNDER, np.float32) * (1.0 + 0.09 * rock + 0.05 * fine)[..., None]
    color = mix(color, under, bare)
    color = mix(color, np.asarray(BRICK_UNDER, np.float32) * (1.0 + 0.14 * rock)[..., None], 0.75 * deep)
    height = height - 0.0045 * bare - 0.006 * deep + 0.0012 * rock * bare
    lip = np.clip(blur(bare, (2.5, 2.5)) - bare, 0.0, 1.0)
    color *= (1.0 + 0.10 * lip)[..., None]
    rough = rough + 0.05 * bare

    cracks = crack_lines(h, w, ppm, 51)
    color *= (1.0 - 0.42 * cracks)[..., None]
    height -= 0.0014 * cracks

    veil = smooth(cloud(h, w, 61, (0.10 * ppm, 3.4 * ppm), 1.3), 0.2, 2.2) * smooth(cloud(h, w, 62, (2.2 * ppm, 3.0 * ppm)), -0.6, 1.4)
    stains = sill_stains(h, w, ppm, 71)
    color = mix(color, color * np.asarray(DIRT, np.float32), 0.46 * veil)
    color = mix(color, color * np.asarray(DIRT, np.float32) * 0.9, 0.70 * stains)
    edge = 0.62 + 0.34 * cloud(1, w, 81, (1.6 * ppm, 1.0))[0] + 0.05 * cloud(1, w, 82, (0.12 * ppm, 1.0))[0]
    damp = smooth(edge[None, :] - ys + 0.05 * medium, -0.10, 0.34)
    salt = np.exp(-((ys - edge[None, :] - 0.08) / 0.06) ** 2) * smooth(medium, -0.4, 1.2)
    splash = smooth(0.34 + 0.08 * medium - ys, -0.05, 0.3)
    color = mix(color, color * np.asarray(DAMP, np.float32), 0.52 * damp)
    color = mix(color, color * np.asarray(DIRT, np.float32), 0.55 * splash)
    color *= (1.0 + 0.09 * salt)[..., None]
    rough = rough - 0.13 * damp

    upper = color[int(1.5 * ppm):]
    color *= WALL_MEAN / float(luma(upper).mean())
    cavity = np.clip(1.0 + 60.0 * (blur(-height, (5.0, 5.0)) + height), 0.55, 1.0)
    sheet.color = np.clip(color, 0.02, 0.93)
    sheet.slope = slopes(height, ppm) + 1.25 * grain_slope
    sheet.rough = np.clip(rough, 0.55, 1.0)
    sheet.ao = cavity.astype(np.float32)
    return sheet


def rubble(h: int, w: int, ppm: float, seed: int, course: float, length: float) -> tuple[Field, Field, Owners]:
    rows = max(2, round(h / ppm / course))
    cols = max(4, round(w / ppm / length))
    rng = np.random.default_rng(seed)
    px = (np.arange(cols)[None, :] + 0.5 + rng.uniform(-0.36, 0.36, (rows + 2, cols)) + 0.5 * (np.arange(rows + 2) % 2)[:, None]) / cols * w
    py = (np.arange(rows + 2)[:, None] - 0.5 + rng.uniform(-0.27, 0.27, (rows + 2, cols))) / rows * h
    warp_x = 0.035 * ppm * cloud(h, w, seed + 1, (0.3 * ppm, 0.3 * ppm))
    warp_y = 0.028 * ppm * cloud(h, w, seed + 2, (0.3 * ppm, 0.3 * ppm))
    gx = np.arange(w)[None, :] + warp_x
    gy = np.arange(h)[:, None] + warp_y
    row = np.clip(np.floor(gy / h * rows).astype(int) + 1, 0, rows + 1)
    col = np.floor(gx / w * cols).astype(int)
    first = np.full((h, w), 1e9, np.float32)
    second = np.full((h, w), 1e9, np.float32)
    owner = np.zeros((h, w), np.int32)
    stretch = length / course * 0.82
    for dr in (-1, 0, 1):
        for dc in (-2, -1, 0, 1, 2):
            r = np.clip(row + dr, 0, rows + 1)
            c = (col + dc) % cols
            dx = np.abs(px[r, c] - gx)
            dx = np.minimum(np.abs(dx % w), w - np.abs(dx % w)) / stretch
            dy = np.abs(py[r, c] - gy)
            d = ((dx ** 2.6 + dy ** 2.6) ** (1 / 2.6)).astype(np.float32)
            closer = d < first
            second = np.where(closer, first, np.minimum(second, d))
            owner = np.where(closer, r * cols + c, owner)
            first = np.where(closer, d, first)
    return (second - first) / ppm, first / ppm, owner


def stone_sheet(root: Path) -> Sheet:
    h, w, ppm = STONE.h, STONE.w, STONE_PPM
    sheet = blank_sheet(h, w)
    gap, _, owner = rubble(h, w, ppm, 101, STONE_COURSE, STONE_LENGTH)
    rough_edge = 0.010 * cloud(h, w, 102, (0.08 * ppm, 0.08 * ppm), 1.2)
    body = smooth(gap + rough_edge, 0.012, 0.055)
    rng = np.random.default_rng(103)
    count = int(owner.max()) + 1
    tones = np.asarray(STONE_TONES, np.float32)[rng.integers(0, len(STONE_TONES), count)] * rng.uniform(0.78, 1.2, (count, 1)).astype(np.float32)
    detail = luma(to_linear(read_image(root / 'public/textures/rock_diff.jpg')))
    detail = detail / np.maximum(blur(detail, (30.0, 30.0)), 1e-3) - 1.0
    speck = sample_tiled(detail, h, w, 2.0 * ppm, (0.0, 0.0))
    fine = cloud(h, w, 104, (0.05 * ppm, 0.05 * ppm), 1.0)
    color = tones[owner] * (1.0 + 0.55 * speck + 0.06 * fine)[..., None]
    mortar = np.asarray(MORTAR, np.float32) * (1.0 + 0.10 * fine)[..., None]
    color = mix(mortar, color, body)
    bulge = rng.uniform(0.6, 1.3, count).astype(np.float32)[owner]
    height = 0.030 * bulge * np.sqrt(np.clip(smooth(gap, 0.0, 0.13), 0.0, 1.0)) + 0.004 * speck + 0.0016 * fine

    ys = (np.arange(h) / ppm)[:, None]
    render = cloud(h, w, 111, (1.5 * ppm, 1.0 * ppm)) + 0.35 * cloud(h, w, 112, (0.2 * ppm, 0.2 * ppm)) + 1.35 * np.clip((ys - 4.6) / 2.4, 0.0, 1.0)
    cover = smooth(render, 0.95, 1.12)
    grain, grain_slope = stucco(root, h, w, ppm, 113)
    tone = (0.52 + 0.030 * cloud(h, w, 114, (0.8 * ppm, 0.8 * ppm))) * (1.0 + grain)
    coat = np.stack([tone, tone * 0.93, tone * 0.82], -1)
    color = mix(color, coat, cover)
    height = height * (1.0 - cover) + cover * (0.040 + 0.0015 * cloud(h, w, 115, (0.5 * ppm, 0.5 * ppm)))
    seep = smooth(cloud(h, w, 121, (0.12 * ppm, 2.4 * ppm), 1.3), 0.1, 2.0)
    color = mix(color, color * np.asarray(DIRT, np.float32), 0.6 * seep)
    moss = smooth(cloud(h, w, 122, (1.2 * ppm, 0.8 * ppm)), 0.7, 2.0) * (1.0 - body)
    color = mix(color, (0.13, 0.14, 0.07), 0.55 * moss)
    sheet.color = np.clip(color, 0.02, 0.9)
    sheet.slope = slopes(height, ppm) + 0.8 * grain_slope * cover[..., None]
    sheet.rough = np.full((h, w), 0.93, np.float32)
    sheet.ao = np.clip(0.42 + 0.58 * np.maximum(smooth(gap, 0.0, 0.07), cover), 0.0, 1.0)
    return sheet


def strip_sheet(name: str, tone: tuple[float, float, float], rough: float, metal: float, seed: int, wear: float, along: float, grit: float) -> Sheet:
    region = STRIPS[name]
    h, w, ppm = region.h, region.w, STRIP_PPM
    pad = 64
    tall = h + pad
    sheet = blank_sheet(h, w)
    streaks = cloud(tall, w, seed, (along * ppm, 0.018 * ppm), 1.1)[:h]
    spots = cloud(tall, w, seed + 1, (0.22 * ppm, 0.16 * ppm))[:h]
    fine = cloud(tall, w, seed + 2, (0.03 * ppm, 0.03 * ppm), 1.0)[:h]
    level = 1.0 + 0.10 * streaks * (along > 0.3) + 0.05 * spots + 0.03 * fine
    color = np.asarray(tone, np.float32) * level[..., None]
    chips = smooth(spots + 0.6 * fine + 0.6 * streaks * (along > 0.3), 1.75 - wear, 2.0 - wear)
    color = mix(color, np.asarray(DIRT, np.float32) * 0.62, 0.75 * chips)
    height = grit * (0.6 * streaks * (along > 0.3) + 0.5 * spots + 0.35 * fine) - 0.0012 * chips
    sheet.color = np.clip(color, 0.01, 0.92)
    sheet.slope = slopes(height.astype(np.float32), ppm)
    sheet.rough = np.clip(rough + 0.10 * chips + 0.03 * spots, 0.2, 1.0)
    sheet.metal = np.clip(metal * (1.0 - chips), 0.0, 1.0)
    return sheet


def flat_strips() -> dict[str, Sheet]:
    pale = strip_sheet('pale', (0.52, 0.450, 0.360), 0.88, 0.0, 201, -0.35, 0.12, 0.0010)
    stone = strip_sheet('stone', (0.33, 0.295, 0.25), 0.80, 0.0, 204, 0.0, 0.16, 0.0014)
    seep = smooth(cloud(STRIPS['pale'].h * 4, 4096, 205, (0.10 * STRIP_PPM, 1.0 * STRIP_PPM), 1.2)[: STRIPS['pale'].h], 0.0, 2.0)
    pale.color = mix(pale.color, pale.color * np.asarray(DIRT, np.float32), 0.55 * seep)
    return {
        'pale': pale, 'stone': stone,
        'zinc': strip_sheet('zinc', (0.33, 0.34, 0.34), 0.52, 0.35, 207, 0.0, 0.9, 0.0006),
        'frame-white': strip_sheet('frame-white', (0.43, 0.385, 0.315), 0.62, 0.0, 210, 0.0, 0.7, 0.0007),
        'frame-brown': strip_sheet('frame-brown', (0.13, 0.072, 0.040), 0.62, 0.0, 213, 0.15, 0.7, 0.0007),
        'frame-green': strip_sheet('frame-green', (0.055, 0.105, 0.080), 0.60, 0.0, 216, 0.18, 0.7, 0.0007),
        'timber': strip_sheet('timber', (0.21, 0.145, 0.095), 0.86, 0.0, 219, 0.0, 1.1, 0.0016),
        'iron': strip_sheet('iron', (0.030, 0.030, 0.031), 0.58, 0.0, 222, 0.0, 0.2, 0.0006),
    }


def cloth_sheet(index: int, region: Region) -> Sheet:
    h, w, ppm = region.h, region.w, region.ppm
    sheet = blank_sheet(h, w, 0.5, 0.95)
    folds = cloud(h, w * 2, 301 + index, (0.09 * ppm, 0.9 * ppm), 1.7)[:, :w]
    tone = np.broadcast_to(np.asarray(CLOTH_TONES[index], np.float32), (h, w, 3)).copy()
    if index in STRIPED_CLOTHS:
        band = (np.arange(w) // 14 % 2).astype(np.float32)[None, :].repeat(h, 0)
        tone = mix(tone, (0.72, 0.68, 0.58), band)
    weave = cloud(h, w, 331 + index, (2.0, 2.0), 1.0)
    sheet.color = np.clip(tone * (1.0 + 0.08 * folds + 0.03 * weave)[..., None], 0.02, 0.9)
    sheet.slope = slopes((0.010 * folds).astype(np.float32), ppm)
    return sheet


def swatches() -> list[tuple[Region, Sheet]]:
    out = [(region, cloth_sheet(i, region)) for i, region in enumerate(CLOTHS.values())]
    copper = blank_sheet(COPPER.h, COPPER.w, 0.5, 0.62)
    drift = cloud(COPPER.h, COPPER.w, 351, (40.0, 60.0))
    speck = cloud(COPPER.h, COPPER.w, 352, (6.0, 9.0), 1.1)
    base = np.asarray((0.215, 0.335, 0.285), np.float32) * (1.0 + 0.12 * drift + 0.07 * speck)[..., None]
    copper.color = np.clip(mix(base, (0.13, 0.12, 0.085), smooth(drift + 0.5 * speck, 0.9, 2.2)), 0.02, 0.9)
    seams = np.exp(-(((np.arange(COPPER.w) % 48) - 24) / 1.6) ** 2)[None, :].repeat(COPPER.h, 0).astype(np.float32)
    copper.slope = slopes(0.012 * seams + 0.0006 * speck, COPPER.ppm)
    copper.color *= (1.0 - 0.22 * seams)[..., None]
    out.append((COPPER, copper))
    clay = blank_sheet(CLAY.h, CLAY.w, 0.5, 0.88)
    drift = cloud(CLAY.h, CLAY.w, 361, (50.0, 40.0))
    speck = cloud(CLAY.h, CLAY.w, 362, (5.0, 5.0), 1.0)
    clay.color = np.clip(np.asarray((0.37, 0.205, 0.135), np.float32) * (1.0 + 0.13 * drift + 0.06 * speck)[..., None], 0.02, 0.9)
    clay.slope = slopes(0.0009 * speck, CLAY.ppm)
    out.append((CLAY, clay))
    return out
