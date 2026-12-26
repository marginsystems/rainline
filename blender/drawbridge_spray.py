from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from PIL import Image

Floats = NDArray[np.float32]

GRAVITY = 9.81
DRAG = 0.22
CELL = 256
TALL = 320
DEEP = 18
COLUMNS = 8
FRAMES = 16
FIRST = 0.05
CURVE = 1.5
SHUTTER = 0.015
STEPS = 8
SPREADS = 0.008
THINS = (1.0, 0.9, 0.8)
MARGIN = 0.07
BELOW = 0.05
STARTS = 0.6
HANGS = 2.6
DIFFUSE = 0.16
RELIEF = (10, 0.25, 2.6, 0.6)
COVER = (0.24, 0.76)
LIGHT = 0.13
QUALITY = 58


@dataclass(frozen=True)
class Burst:
    seed: int
    drops: int
    last: float
    fast: float
    wide: float
    deep: float
    foot: tuple[float, float]
    plumes: tuple[tuple[float, float, float, float], ...]
    strands: int
    loose: float
    narrow: float
    body: float
    veil: float
    mist: float
    lumps: float
    thick: float
    sends: float
    boils: float


BURSTS: tuple[Burst, ...] = (
    Burst(seed=11, drops=1_300_000, last=3.2, fast=18.5, wide=3.8, deep=2.6, foot=(1.6, 0.9), plumes=((0.9, 0.1, 1.0, 1.1), (-0.6, -0.4, 0.9, 1.0), (2.1, 0.5, 0.8, 0.9), (-1.9, 0.3, 0.7, 0.9), (1.3, -0.7, 0.62, 1.0), (3.0, -0.2, 0.5, 0.6), (-2.9, 0.2, 0.42, 0.6)), strands=44, loose=0.98, narrow=0.05, body=0.3, veil=0.22, mist=0.1, lumps=0.5, thick=235.0, sends=0.34, boils=0.9),
    Burst(seed=29, drops=1_300_000, last=3.0, fast=16.5, wide=4.4, deep=2.8, foot=(1.9, 1.0), plumes=((-1.3, 0.2, 1.0, 1.0), (1.5, -0.3, 0.86, 1.0), (-3.0, 0.4, 0.72, 0.8), (3.2, 0.3, 0.6, 0.8), (0.2, 0.6, 0.66, 1.0), (-2.1, -0.6, 0.5, 0.8), (3.9, -0.1, 0.36, 0.5)), strands=42, loose=0.98, narrow=0.05, body=0.3, veil=0.24, mist=0.1, lumps=0.5, thick=235.0, sends=0.3, boils=0.9),
    Burst(seed=53, drops=1_300_000, last=2.3, fast=11.0, wide=4.4, deep=2.8, foot=(2.8, 1.2), plumes=((-2.6, 0.2, 0.74, 0.8), (-1.2, 0.5, 0.95, 1.0), (0.3, -0.2, 0.8, 1.0), (1.4, 0.3, 1.0, 1.0), (2.8, -0.3, 0.66, 0.8), (-0.4, 0.8, 0.6, 1.0), (3.4, 0.4, 0.5, 0.6), (-3.5, -0.4, 0.46, 0.6)), strands=30, loose=0.62, narrow=0.12, body=0.42, veil=0.24, mist=0.08, lumps=0.62, thick=215.0, sends=0.45, boils=0.75),
)


def flown(age: Floats | float, drag: Floats | float) -> Floats:
    return np.asarray((1.0 - np.exp(-np.asarray(drag) * np.asarray(age))) / np.asarray(drag), dtype=np.float32)


def moment(burst: Burst, frame: int) -> float:
    return FIRST + (burst.last - FIRST) * (frame / (FRAMES - 1)) ** CURVE


@dataclass(frozen=True)
class Window:
    half: float
    tall: float
    fall: float
    low: float
    back: float


def window(burst: Burst, now: float) -> Window:
    gone = float(flown(now, DRAG))
    fall = GRAVITY / DRAG * (now - gone)
    tall = max(burst.fast * gone + STARTS, fall + HANGS)
    return Window(burst.foot[0] + burst.wide * gone, tall, fall, max(fall / tall - BELOW, 0.0), burst.foot[1] + burst.deep * gone)


@dataclass(frozen=True)
class Drops:
    start: Floats
    speed: Floats
    born: Floats
    drag: Floats
    weight: Floats


def ball(random: np.random.Generator, count: int) -> Floats:
    way = random.normal(size=(count, 3)).astype(np.float32)
    way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6)
    return way * (random.random((count, 1)).astype(np.float32) ** 0.42)


def throw(burst: Burst) -> Drops:
    random = np.random.default_rng(burst.seed)
    plumes = np.array(burst.plumes)
    many = len(plumes) * burst.strands
    of = np.repeat(np.arange(len(plumes)), burst.strands)
    strand = ball(random, many)
    reach = (0.42 + 0.58 * random.random(many) ** 0.65) * (1.0 - 0.34 * np.linalg.norm(strand[:, [0, 2]], axis=1) ** 1.5)
    reach[:: burst.strands] = 1.0
    aim_x = plumes[of, 0] + strand[:, 0] * burst.loose * (0.6 + np.abs(plumes[of, 0]) * 0.25)
    aim_z = plumes[of, 1] + strand[:, 2] * burst.loose
    tip = burst.fast * plumes[of, 2] * reach
    root = np.stack([np.clip(aim_x / burst.wide, -1, 1) * burst.foot[0] * 0.9, np.zeros(many), np.clip(aim_z, -1, 1) * burst.foot[1] * 0.7], axis=1)
    counts = (burst.drops * np.array([1.0 - burst.body - burst.veil - burst.mist, burst.veil, burst.mist, burst.body])).astype(int)
    share = plumes[of, 3] * (0.3 + random.random(many)) * (0.35 + 0.65 * tip / burst.fast)
    share /= share.sum()
    places: list[Floats] = []
    speeds: list[Floats] = []
    borns: list[Floats] = []
    drags: list[Floats] = []
    weights: list[Floats] = []

    def add(start: NDArray[np.generic], speed: NDArray[np.generic], born: NDArray[np.generic], drag: NDArray[np.generic], weight: NDArray[np.generic]) -> None:
        for into, what in ((places, start), (speeds, speed), (borns, born), (drags, drag), (weights, weight)):
            into.append(what.astype(np.float32))

    n = int(counts[0])
    who = random.choice(many, n, p=share)
    along = random.random(n) ** 0.6
    beads = random.random((many, 34)) ** 1.8 + 0.08
    slot = along * 33
    low = slot.astype(int)
    bead = beads[who, low] * (1 - (slot - low)) + beads[who, np.minimum(low + 1, 33)] * (slot - low)
    spread = burst.narrow * (0.45 + 3.2 * (1.0 - along) ** 1.6)
    jitter = ball(random, n)
    add(root[who] + ball(random, n) * np.array([0.3, 0.1, 0.3]),
        np.stack([aim_x[who] * (0.45 + 0.55 * along) + jitter[:, 0] * spread * 2.0, tip[who] * (0.14 + 0.86 * along) + jitter[:, 1] * spread * 3.0, aim_z[who] * (0.5 + 0.5 * along) + jitter[:, 2] * spread * 2.0], axis=1),
        random.random(n) ** 1.4 * burst.sends * (1.0 - 0.8 * along), DRAG * random.uniform(0.8, 2.2, n), bead * (0.3 + 0.9 * along) * np.where(random.random(n) < 0.06 * along, 7.0, 1.0))

    n = int(counts[1])
    one = random.choice(many, n, p=share)
    two = (one // burst.strands) * burst.strands + random.integers(0, 5, n) + (one % burst.strands) // 5 * 5
    two = np.minimum(two, many - 1)
    mix = random.random(n)
    along = random.random(n) ** 0.9
    x = aim_x[one] * (1 - mix) + aim_x[two] * mix
    z = aim_z[one] * (1 - mix) + aim_z[two] * mix
    top = (tip[one] * (1 - mix) + tip[two] * mix) * (0.72 + 0.16 * np.cos(mix * 6.283))
    add(root[one] * (1 - mix)[:, None] + root[two] * mix[:, None] + ball(random, n) * 0.2,
        np.stack([x * (0.45 + 0.55 * along), top * (0.12 + 0.88 * along), z * (0.5 + 0.5 * along)], axis=1) + ball(random, n) * 0.16,
        random.random(n) * burst.sends * (1.0 - 0.7 * along), random.uniform(0.25, 0.7, n), np.full(n, 0.55))

    n = int(counts[2])
    who = random.choice(many, n, p=share)
    along = random.random(n) ** 0.8
    add(root[who] + ball(random, n) * 0.7,
        np.stack([aim_x[who] * (0.6 + 0.6 * along), tip[who] * (0.1 + 1.0 * along), aim_z[who] * (0.6 + 0.6 * along)], axis=1) + ball(random, n) * np.array([1.0, 1.6, 0.9]),
        random.random(n) * burst.sends * 1.2, random.uniform(0.6, 1.7, n), np.full(n, 0.4))

    n = int(counts[3])
    lumps = 330
    where = random.normal(0.0, 1.0, (lumps, 3))
    size = 0.24 + 0.72 * random.random(lumps) ** 1.5
    rise = burst.fast * (0.08 + burst.lumps * random.random(lumps) ** 1.25) * np.exp(-0.5 * (where[:, 0] / 1.7) ** 2)
    lump = np.stack([where[:, 0] * burst.wide * 0.38, rise, where[:, 2] * 0.85], axis=1)
    inside = random.choice(lumps, n, p=size**2 / (size**2).sum())
    since = random.random(lumps) ** 1.6 * burst.boils
    since[: lumps * 3 // 5] *= 0.08
    lump[lumps * 3 // 5 :] *= np.array([1.3, 0.72, 1.0])
    add(np.stack([np.clip(where[inside, 0] * 0.6, -1.25, 1.25) * burst.foot[0] * 0.75, np.zeros(n), np.clip(where[inside, 2] * 0.6, -1, 1) * burst.foot[1] * 0.8], axis=1) + ball(random, n) * 0.22,
        lump[inside] + ball(random, n) * size[inside][:, None] * np.array([1.15, 1.6, 1.0]),
        since[inside] + random.random(n) * 0.08, random.uniform(0.3, 2.4, n), np.full(n, 1.35))

    weight = np.concatenate(weights)
    return Drops(np.concatenate(places), np.concatenate(speeds), np.concatenate(borns), np.concatenate(drags), weight * (burst.thick / float(weight.sum())))


def swirl(random: np.random.Generator, speed: Floats, now: float) -> Floats:
    out = np.zeros_like(speed)
    for scale, much in ((0.55, 0.34), (1.25, 0.2), (2.9, 0.1)):
        for _ in range(4):
            wave = random.normal(size=3).astype(np.float32) * scale * np.array([1.0, 0.45, 1.0], dtype=np.float32)
            push = np.cross(wave, random.normal(size=3)).astype(np.float32)
            push /= max(float(np.linalg.norm(push)), 1e-6)
            phase = speed @ wave + float(random.random()) * 6.283 + now * float(random.normal()) * 0.7
            out += np.sin(phase)[:, None] * push * much
    return out


def shifted(sheet: Floats, x: float, z: float) -> Floats:
    padded = np.pad(sheet, ((4, 4), (4, 4)), constant_values=1.0)
    across, back = np.floor(x), np.floor(z)
    fx, fz = x - across, z - back
    rolled = np.roll(padded, (int(back), int(across)), (0, 1))
    side = rolled * (1 - fx) + np.roll(rolled, 1, 1) * fx
    whole = side * (1 - fz) + np.roll(side, 1, 0) * fz
    return whole[4:-4, 4:-4]


def soften(sheet: Floats, much: float) -> Floats:
    padded = np.pad(sheet, 1, mode="edge")
    near = (padded[1:-1, :-2] + padded[1:-1, 2:] + padded[:-2, 1:-1] + padded[2:, 1:-1]) * 0.25
    return sheet * (1 - much) + near * much


def lit(depth: Floats, cell: tuple[float, float, float], towards: float) -> Floats:
    high, back, across = depth.shape
    wide, tall, deep = cell
    out = np.zeros_like(depth)
    way = np.array([-0.66 * towards, 0.62, 0.34])
    way /= np.linalg.norm(way)
    per = tall / way[1]
    for share, thin in ((0.7, 1.0), (0.3, 0.13)):
        through = np.ones((back, across), dtype=np.float32)
        for row in range(high - 1, -1, -1):
            out[row] += through * share
            through = shifted(through * np.exp(-depth[row] * per * thin), way[0] * per / wide, way[2] * per / deep)
            through = soften(through, DIFFUSE)
    return out


def blurred(sheet: Floats, times: int) -> Floats:
    for _ in range(times):
        sheet = soften(sheet, 0.8)
    return sheet


def picture(burst: Burst, drops: Drops, now: float) -> tuple[Floats, Floats, Floats]:
    frame = window(burst, now)
    age = now - drops.born
    out = age > 0
    age, drag = age[out], drops.drag[out]
    gone = flown(age, drag)
    slows = np.exp(-drag * age)
    launch = drops.speed[out]
    curl = swirl(np.random.default_rng(burst.seed + 1), launch, now) * (0.25 + 0.75 * np.minimum(age, 1.6))[:, None]
    place = drops.start[out] + launch * gone[:, None] + curl * np.minimum(gone, 1.2)[:, None]
    place[:, 1] -= GRAVITY / drag * (age - gone)
    speed = launch * slows[:, None]
    speed[:, 1] -= GRAVITY / drag * (1.0 - slows)
    weight = drops.weight[out] * min(0.55 + 0.6 * now, 1.5)
    cloud = np.zeros(TALL * CELL * DEEP, dtype=np.float32)
    inner = 1.0 - 2.0 * MARGIN
    random = np.random.default_rng(burst.seed + 2)
    starts, takes, most = THINS
    texel = frame.tall * (1.0 - frame.low) / (1.0 - MARGIN) / TALL
    apart = random.normal(size=(STEPS, 3)).astype(np.float32) * max(SPREADS * min(0.3 + now, 1.4), texel * most * min(max((now - starts) / takes, 0.0), 1.0))
    for step in range(STEPS):
        at = place + speed * SHUTTER * ((step + 0.5) / STEPS - 0.5) + apart[step]
        across = (at[:, 0] / frame.half * inner * 0.5 + 0.5) * CELL
        rise = ((at[:, 1] + frame.fall) / frame.tall - frame.low) / (1.0 - frame.low)
        down = (1.0 - rise * (1.0 - MARGIN)) * TALL
        back = (at[:, 2] / frame.back * 0.5 + 0.5) * DEEP
        seen = (across >= 0) & (across < CELL) & (down >= 0) & (down < TALL) & (back >= 0) & (back < DEEP)
        index = (down[seen].astype(np.int64) * DEEP + back[seen].astype(np.int64)) * CELL + across[seen].astype(np.int64)
        cloud += np.bincount(index, weights=weight[seen] / STEPS, minlength=len(cloud)).astype(np.float32)
    cell = (2.0 * frame.half / inner / CELL, frame.tall * (1.0 - frame.low) / (1.0 - MARGIN) / TALL, 2.0 * frame.back / DEEP)
    depth = cloud.reshape(TALL, DEEP, CELL) / (cell[0] * cell[1] * cell[2])
    thickness = depth * cell[2]
    ahead = np.cumsum(thickness, axis=1) - thickness
    seen_share = np.exp(-ahead) * (1.0 - np.exp(-thickness))
    whole = blurred(thickness.sum(axis=1), 1)
    cover = 1.0 - np.exp(-thickness.sum(axis=1))
    around, least, most, much = RELIEF
    relief = np.clip((whole + 0.4) / (blurred(whole, around) + 0.4), least, most) ** much
    sides: list[Floats] = []
    held = blurred(seen_share.sum(axis=1), 1)
    wide_held = blurred(held, 40) + 1e-4
    for towards in (1.0, -1.0):
        light = lit(depth, cell, towards)
        carried = (light * seen_share).sum(axis=1)
        near = blurred(carried, 1) / (held + 1e-4)
        far = blurred(carried, 40) / wide_held
        trust = np.clip(held * 6.0, 0, 1)
        sides.append(((near * trust + far * (1.0 - trust)) * relief).astype(np.float32))
    return cover.astype(np.float32), sides[0], sides[1]


def packed(cover: Floats, right: Floats, left: Floats) -> NDArray[np.uint8]:
    tone = COVER[0] + (COVER[1] - COVER[0]) * np.clip(cover, 0, 1)
    blue = (np.clip(right, 0, 1) - 0.5) * 2 * LIGHT
    red = (np.clip(left, 0, 1) - 0.5) * 2 * LIGHT
    rgb = np.stack([tone + 1.402 * red, tone - 0.344136 * blue - 0.714136 * red, tone + 1.772 * blue], axis=-1)
    return np.clip(np.round(rgb * 255), 0, 255).astype(np.uint8)


def main() -> None:
    target = Path(sys.argv[1])
    frames = [(burst, frame) for burst in BURSTS for frame in range(FRAMES)]
    rows = -(-len(frames) // COLUMNS)
    sheet = np.zeros((rows * TALL, COLUMNS * CELL, 3), dtype=np.uint8)
    thrown = {burst.seed: throw(burst) for burst in BURSTS}
    for place, (burst, frame) in enumerate(frames):
        row, column = divmod(place, COLUMNS)
        sheet[row * TALL : (row + 1) * TALL, column * CELL : (column + 1) * CELL] = packed(*picture(burst, thrown[burst.seed], moment(burst, frame)))
    Image.fromarray(sheet).save(target, "WEBP", quality=QUALITY, method=6)
    print(target, target.stat().st_size)


if __name__ == "__main__":
    main()
