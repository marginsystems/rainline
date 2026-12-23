from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from aqueduct_plan import CORNICE, DECK, GRID, UPPER_CORNICE, Field, Ground, Span, Stone, side_points

GRAIN_SIZE = 65536
GRAIN = np.random.default_rng(77).uniform(-1.0, 1.0, GRAIN_SIZE)
STEPS = (12289, 40499, 28657)
TURNED = np.array([[0.36, 0.48, -0.8], [-0.8, 0.6, 0.0], [0.48, 0.64, 0.6]])
SHEET = 2048
PAD = 2
FINE = 2
ROUND = (0.032, 0.062)
JOINT = (0.045, 0.085)
JOINT_HALF = 0.011
RING_DEEP = 0.2
PROUD_KINDS = ('ring', 'upper-ring')
WAVE = 0.034
RIPPLE = 0.015
SMALL = 0.2
SEAM = 0.07
STEEP = 0.18
BACK_GROW = 0.035
BACK_DEEP = 0.12
SALT = 7919
DRIFT = ((17.31, 0.5), (9.77, 100.2), (31.19, 40.7))
TINY = 1e-9
PICKS = 8
SIDE_PROUD = 0.4
BACK_MOST = 0.42
OCTAVE = dict(gain=0.52, finer=2.03, swing=1.5)
CHIP = dict(
    most=7, per_stone=1.9, at_corner=0.55, lean=(0.5, 1.4), end_lean=(0.3, 1.2), side_lean=(-0.4, 0.4), large=(0.12, 0.27), large_share=0.24, small=(0.03, 0.11), least=0.7,
    worn=0.3, near=1.9, far=3.1, rough=0.02, rough_full=7.0, deep=0.55, rub_over=0.03, rub=0.8,
)
ROOM = dict(top=0.55, level=0.8, under=0.85)
WORN = dict(drift=90.0, start=0.25, span=(0.0, 1.2), joint_fade=0.9)
REACH = dict(least=0.45, more=1.35, most=0.3)
SCALE = dict(
    reach=2.1, joint=0.9, tight=3.7, big=0.8, ripple=2.7, hollow=1.35, grit=11.0, chip=6.0, middle=0.75, fine=5.5, rust=0.55, chalk=1.7, fall=0.29, much=0.95, thread=7.5,
    thread_down=0.22, lime=0.83, ragged=21.0, bound=0.9,
)
SEED = dict(reach=1, joint=2, tight=3, pit=17, pit_fine=18, fall=51, much=52, lime=54)
SWING = dict(reach=1.4, joint=1.3, tight=1.4, fall=1.7, much=1.7, thread=1.4, lime=1.5)
TIGHT = dict(least=0.4, more=1.5)
GROOVE = dict(wide=0.75, least=0.012, full=1.6, rub_wide=0.6, rub=0.7)
LAYERS = dict(
    big=(3, 5), ripple=(3, 9), hollow=(3, 13), grit=(2, 21), chip=(3, 25), broad=(4, 31), middle=(4, 35), fine=(3, 41), rust=(3, 45), chalk=(3, 47), thread=(3, 53),
    ragged=(2, 61), bound=(2, 71),
)
HOLLOW = dict(chance=0.24, least=0.06, more=0.07, start=0.12)
PIT = dict(stretch=[3.1, 3.1, 14.0], first=0.62, finer=2.13, shift=7.0, second=0.38, edge=(0.4, 0.62), least=0.25, more=0.75, dark=0.52)
RELIEF = dict(pit=0.017, scan=0.0085, grit=0.0035)
FACET = dict(inset=0.055, inset_worn=0.03, cut=0.012, most=0.3, lean=0.6, lean_loose=0.4, probe_s=[0.4, 0.6, 0.4], probe_t=[0.4, 0.4, 0.6], flat_deep=0.012)
PACK = dict(least=3, density=(2.0, 400.0), rounds=26)
BLANK = dict(colour=(0.27, 0.235, 0.18), surface=(0.8, 0.92, 0.0))
HASH = dict(x=9973, y=31337, seed=101, draw=4001)
SPOT = dict(least=0.16, more=0.4, ragged=0.55, edge=(-0.03, 0.06))
TONE = dict(drift=60.0, upright=0.6, least=0.66, more=0.42, middle=0.13, fine=0.06, facing=0.6, span=(0.012, 0.85))
BROAD = dict(x=0.16, y=0.3, z=0.27)
RUSTED = dict(share=0.42, edge=(0.12, 0.75))
RUBBED = dict(share=0.5, fine=0.5, edge=(-0.25, 0.5))
CHALKED = dict(share=0.35, edge=(0.42, 0.8))
WEATHER = dict(least=0.4, broad=0.62, middle=0.26, fine=0.24, up=0.5, stone=0.22, above_deck=0.16, top=60.0, loose=0.08)
CRUSTED = dict(share=0.74, edge=(0.12, 0.98), rub=0.4)
SEAMED = dict(dark=0.72, share=0.62, fine=0.8, start=0.3)
ROUGH = dict(stone=0.93, crust=0.05, streak=0.1, sea=0.35, span=(0.5, 0.98))
STREAK = dict(shift=50.0, lip=0.05, least=0.3, thread=1.15, share=1.2)
FALL = dict(least=1.1, more=10.0, deck=3.0, power=1.8)
MUCH = dict(shift=9.0, start=0.12, power=1.6)
LIME = dict(shift=21.0, power=5, fall=3.5, edge=(0.35, 0.8), bright=1.1, share=0.7)
DRIP = dict(aside=1.8, low=0.1, high=2.6, lip=0.03, wide=0.1, fall=0.95, share=0.85, least=0.5, thread=0.7)
DAMP = dict(high=1.9, broad=0.9, fine=0.4, edge=(0.0, 1.9), share=0.62)
TIDE = dict(high=2.2, broad=0.7, edge=(0.0, 1.4), bright=1.1, share=0.85)
LICHEN = dict(least=0.5, broad=0.9, up=0.45, ledge=0.16, span=(0.12, 1.0))
PALE_SPOT = dict(share=0.62, size=0.13, many=0.2, prime=997)
BLACK_SPOT = dict(bright=1.4, share=0.5, shift=7.3, size=0.09, many=0.26, prime=991)
OCHRE_SPOT = dict(share=0.6, shift_a=3.1, shift_b=1.7, size=0.19, many=0.14, prime=983)
FILLER = dict(edge=(0.12, 0.5), least=0.6, fine=0.5, groove=(0.42, 0.85))
SKY = dict(least=0.6, more=0.4)
LEAST = dict(stretch=1e-12, det=1e-6)
SHADE_NEAR = dict(blur=3, deep=0.02, span=(-0.4, 1.0), share=0.45)
SHADE_WIDE = dict(blur=14, deep=0.05, span=(-0.3, 1.0), share=0.5)
SHADE = dict(span=(0.12, 1.0), groove=0.62, edge=(0.35, 0.95), sky_blur=2)
SIDE_SHIFT = dict(end=3.0, axis=11.0)


def noise(place: Field, seed: int) -> Field:
    moved = place + np.array([step * seed + start for step, start in DRIFT])
    cell = np.floor(moved)
    part = moved - cell
    part = part * part * (3.0 - 2.0 * part)
    whole = cell.astype(np.int64)
    at = whole[..., 0] * STEPS[0] + whole[..., 1] * STEPS[1] + whole[..., 2] * STEPS[2] + seed * SALT
    x, y, z = part[..., 0], part[..., 1], part[..., 2]

    def edge(step: int) -> Field:
        low = GRAIN[(at + step) & (GRAIN_SIZE - 1)]
        return low + (GRAIN[(at + step + STEPS[0]) & (GRAIN_SIZE - 1)] - low) * x

    near = edge(0)
    near = near + (edge(STEPS[1]) - near) * y
    far = edge(STEPS[2])
    far = far + (edge(STEPS[1] + STEPS[2]) - far) * y
    return near + (far - near) * z


def layered(place: Field, octaves: int, seed: int) -> Field:
    total, gain, sum_ = np.zeros(place.shape[:-1]), 1.0, 0.0
    for octave in range(octaves):
        total += noise(place, seed + octave) * gain
        sum_ += gain
        gain *= OCTAVE['gain']
        place = place @ TURNED * OCTAVE['finer']
    return total / sum_ * OCTAVE['swing']


def smooth(value: Field, low: float, high: float) -> Field:
    share = np.clip((value - low) / (high - low), 0.0, 1.0)
    return share * share * (3.0 - 2.0 * share)


def half(value: Field) -> Field:
    return np.clip(value * 0.5 + 0.5, 0.0, 1.0)


def unit(value: Field) -> Field:
    return value / np.maximum(np.linalg.norm(value, axis=-1, keepdims=True), TINY)


def dot(a: Field, b: Field) -> Field:
    return np.einsum('...i,...i->...', a, b)


@dataclass
class Edge:
    cut: bool
    loose: Field
    way: Field
    deep: float


@dataclass
class Patch:
    stone: Stone
    axis: int
    end: int
    s: Span
    t: Span
    out: Field
    edges: tuple[Edge, Edge, Edge, Edge]
    size: Span
    weight: float
    rich: bool
    chips: list[tuple[Field, Field, float]]
    x: int = 0
    y: int = 0
    w: int = 0
    h: int = 0
    turned: bool = False


def edge_of(stone: Stone, axis: int, end: int, beside: int, beside_end: int, cut: bool) -> Edge:
    other = 3 - axis - beside
    flags = stone.open[beside, beside_end]
    line = flags[0 if end == 0 else GRID - 1] if axis < other else flags[:, 0 if end == 0 else GRID - 1]
    return Edge(cut, line.astype(float), stone.outward(beside, beside_end), RING_DEEP if stone.kind in PROUD_KINDS and axis == 1 and beside == 2 else 0.0)


def chips_of(stone: Stone) -> list[tuple[Field, Field, float]]:
    rng = np.random.default_rng(stone.who)
    chips: list[tuple[Field, Field, float]] = []
    for _ in range(min(CHIP['most'], int(rng.poisson(CHIP['per_stone'] * stone.wear)))):
        first, second = [int(k) for k in rng.permutation(3)[:2]]
        third = 3 - first - second
        ends = rng.integers(0, 2, 3)
        along = float(rng.uniform(0.0, 1.0))
        if rng.random() < CHIP['at_corner']:
            along = float(ends[third])
        index: list[slice | int] = [0, 0, 0]
        index[first], index[second], index[third] = int(ends[first]), int(ends[second]), slice(None)
        line = stone.corners[tuple(index)]
        point = line[0] * (1.0 - along) + line[1] * along
        way = stone.outward(first, int(ends[first])) * rng.uniform(*CHIP['lean']) + stone.outward(second, int(ends[second])) * rng.uniform(*CHIP['lean'])
        way = way + stone.outward(third, int(ends[third])) * (rng.uniform(*CHIP['end_lean']) if along in (0.0, 1.0) else rng.uniform(*CHIP['side_lean']))
        size = float(rng.uniform(*CHIP['large'])) if rng.random() < CHIP['large_share'] else float(rng.uniform(*CHIP['small']))
        chips.append((point, way / np.linalg.norm(way), size * (CHIP['least'] + CHIP['worn'] * stone.wear)))
    return chips


def patches_of(stone: Stone) -> list[Patch]:
    made: list[Patch] = []
    chips = chips_of(stone)
    lengths = stone.lengths()
    for axis in range(3):
        b, c = [k for k in range(3) if k != axis]
        for end in range(2):
            flags = stone.open[axis, end]
            if flags.sum() < 2:
                continue
            rows, cols = np.flatnonzero(flags.any(1)), np.flatnonzero(flags.any(0))
            s = (max(0.0, (rows[0] - 0.5) / GRID) if rows[0] > 0 else 0.0, min(1.0, (rows[-1] + 1.5) / GRID) if rows[-1] < GRID - 1 else 1.0)
            t = (max(0.0, (cols[0] - 0.5) / GRID) if cols[0] > 0 else 0.0, min(1.0, (cols[-1] + 1.5) / GRID) if cols[-1] < GRID - 1 else 1.0)
            edges = (
                edge_of(stone, axis, end, b, 0, rows[0] > 0), edge_of(stone, axis, end, b, 1, rows[-1] < GRID - 1),
                edge_of(stone, axis, end, c, 0, cols[0] > 0), edge_of(stone, axis, end, c, 1, cols[-1] < GRID - 1),
            )
            out = stone.outward(axis, end)
            weight = stone.weight * (ROOM['top'] if out[2] > ROOM['level'] else ROOM['under'] if out[2] < -ROOM['level'] else 1.0)
            made.append(Patch(stone, axis, end, (float(s[0]), float(s[1])), (float(t[0]), float(t[1])), out, edges, (float(lengths[b] * (s[1] - s[0])), float(lengths[c] * (t[1] - t[0]))), weight, stone.rich, chips))
    return made


@dataclass
class Skin:
    place: Field
    groove: Field
    pit: Field
    worn: Field
    rub: Field
    seam: Field


Relief = tuple[Field, float]


def tiled(sheet: Field, u: Field, v: Field) -> Field:
    high, wide = sheet.shape[:2]
    x, y = (u % 1.0) * wide - 0.5, (v % 1.0) * high - 0.5
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    f, g = x - i, y - j
    if sheet.ndim == 3:
        f, g = f[..., None], g[..., None]
    top = sheet[j % high, i % wide] * (1 - f) + sheet[j % high, (i + 1) % wide] * f
    low = sheet[(j + 1) % high, i % wide] * (1 - f) + sheet[(j + 1) % high, (i + 1) % wide] * f
    return top * (1 - g) + low * g


def surface(patch: Patch, s: Field, t: Field, relief: Relief | None) -> Skin:
    stone = patch.stone
    base = side_points(stone, patch.axis, patch.end, s, t)
    pick = np.random.default_rng(stone.who + 1).uniform(0.0, 1.0, PICKS)
    shift = pick[:3] * WORN['drift']
    p = base + shift
    b, c = [k for k in range(3) if k != patch.axis]
    lengths = stone.lengths()
    long_s, long_t = float(lengths[b]), float(lengths[c])
    softness = (ROUND[0] + ROUND[1] * pick[3]) * stone.wear
    reach = np.minimum(softness * (REACH['least'] + REACH['more'] * half(noise(p * SCALE['reach'], SEED['reach']) * SWING['reach'])), REACH['most'] * min(long_s, long_t))
    lift = np.zeros(s.shape)
    if patch.axis == 1:
        lift = stone.tilt[0] * (s - 0.5) * long_s + stone.tilt[1] * (t - 0.5) * long_t
    proud = (stone.proud if patch.axis == 1 and patch.end == 0 else stone.proud * SIDE_PROUD if patch.axis == 2 else 0.0) + lift
    joint = JOINT[0] + (JOINT[1] - JOINT[0]) * half(noise(base * SCALE['joint'], SEED['joint']) * SWING['joint'])
    way = np.broadcast_to(patch.out, base.shape).copy()
    slide = np.zeros(base.shape)
    groove, share, rub, seam = np.zeros(s.shape), np.zeros(s.shape), np.zeros(s.shape), np.zeros(s.shape)
    marks = (np.arange(GRID) + 0.5) / GRID
    tight = JOINT_HALF * (TIGHT['least'] + TIGHT['more'] * half(noise(p * SCALE['tight'], SEED['tight']) * SWING['tight']))
    for edge, away, along in zip(patch.edges, (s * long_s, (1.0 - s) * long_s, t * long_t, (1.0 - t) * long_t), (t, t, s, s)):
        if edge.cut:
            continue
        loose = np.interp(along, marks, edge.loose)
        near = np.clip(1.0 - away / reach, 0.0, 1.0) * loose
        way += np.tan(near * math.pi / 4)[..., None] * edge.way
        slide -= edge.way * (np.maximum(reach - away, 0.0) * loose)[..., None]
        rub = np.maximum(rub, near)
        seam = np.maximum(seam, (1.0 - loose) * np.exp(-away / SEAM))
        fall = np.clip((away - tight) / (reach * GROOVE['wide']), 0.0, 1.0)
        bend = 1.0 - np.sqrt(np.maximum(0.0, 1.0 - (1.0 - fall) ** 2))
        deep = np.maximum(joint + proud + edge.deep, GROOVE['least'])
        cut = (1.0 - loose) * np.where(away < tight, deep, np.minimum(deep, reach * GROOVE['wide'] * bend))
        groove = np.maximum(groove, cut)
        share = np.maximum(share, (1.0 - loose) * np.where(away < tight * GROOVE['full'], 1.0, np.clip(reach * GROOVE['wide'] * bend / deep, 0.0, 1.0)))
        rub = np.maximum(rub, (1.0 - loose) * np.clip(1.0 - np.abs(away - tight - reach * GROOVE['wide']) / (reach * GROOVE['rub_wide']), 0.0, 1.0) * GROOVE['rub'])
    way = unit(way)
    big = layered(p * SCALE['big'], *LAYERS['big'])
    worn = np.clip(big + WORN['start'], *WORN['span'])
    fade = np.clip(1.0 - share * WORN['joint_fade'], 0.0, 1.0)
    eaten = stone.wear * (WAVE * worn + RIPPLE * np.abs(layered(p * SCALE['ripple'], *LAYERS['ripple'])))
    if pick[4] < HOLLOW['chance']:
        eaten = eaten + (HOLLOW['least'] + HOLLOW['more'] * pick[7]) * np.clip(layered(p * SCALE['hollow'], *LAYERS['hollow']) + HOLLOW['start'], 0.0, 1.0)
    pit = np.zeros(s.shape)
    if relief is not None:
        bed = p * np.array(PIT['stretch'])
        pit = smooth(noise(bed, SEED['pit']) * PIT['first'] + noise(bed * PIT['finer'] + PIT['shift'], SEED['pit_fine']) * PIT['second'], *PIT['edge']) * (PIT['least'] + PIT['more'] * pick[5])
        turn = pick[6] > 0.5
        u, v = (t * long_t, s * long_s) if turn else (s * long_s, t * long_t)
        height = tiled(relief[0], u / relief[1] + pick[0], v / relief[1] + pick[1])
        eaten = eaten + RELIEF['pit'] * pit - RELIEF['scan'] * height + RELIEF['grit'] * layered(p * SCALE['grit'], *LAYERS['grit'])
    place = base + slide + reach[..., None] * (way - patch.out) - way * (groove + eaten * fade)[..., None] + patch.out * lift[..., None]
    for point, facing, size in patch.chips:
        near = 1.0 - smooth(np.linalg.norm(place - point, axis=-1), size * CHIP['near'], size * CHIP['far'])
        if not bool(np.any(near > 0.0)):
            continue
        rough = CHIP['rough'] * layered(p * SCALE['chip'], *LAYERS['chip']) * min(1.0, size * CHIP['rough_full']) if relief is not None else 0.0
        over = np.maximum(0.0, dot(place - point, facing) + size * CHIP['deep'] + rough) * near
        place = place - facing * over[..., None]
        rub = np.maximum(rub, np.clip(over / CHIP['rub_over'], 0.0, 1.0) * CHIP['rub'])
    return Skin(place, share, pit, worn, rub, seam)


@dataclass
class Facet:
    s: Field
    t: Field
    place: Field
    way: Field
    faces: NDArray[np.int64]


def facet_of(patch: Patch) -> Facet:
    b, c = [k for k in range(3) if k != patch.axis]
    lengths = patch.stone.lengths()
    (s0, s1), (t0, t1) = patch.s, patch.t
    inset = FACET['inset'] + FACET['inset_worn'] * patch.stone.wear
    es = [FACET['cut'] if edge.cut else min(inset / float(lengths[b]), FACET['most'] * (s1 - s0)) for edge in patch.edges[:2]]
    et = [FACET['cut'] if edge.cut else min(inset / float(lengths[c]), FACET['most'] * (t1 - t0)) for edge in patch.edges[2:]]
    small = min(patch.size) < SMALL
    ring: list[tuple[float, float]] = [(0, 0), (1, 0), (1, 1), (0, 1)] if small or not patch.rich else [(0, 0), (0.5, 0), (1, 0), (1, 0.5), (1, 1), (0.5, 1), (0, 1), (0, 0.5)]
    count = len(ring)
    s = [s0 + (s1 - s0) * a for a, _ in ring]
    t = [t0 + (t1 - t0) * b_ for _, b_ in ring]
    ways = []
    for a, b_ in ring:
        way = patch.out.copy()
        for edge, on, along in zip(patch.edges, (a == 0, a == 1, b_ == 0, b_ == 1), (b_, b_, a, a)):
            if on and not edge.cut:
                way = way + edge.way * (FACET['lean'] + FACET['lean_loose'] * float(np.interp(along, (np.arange(GRID) + 0.5) / GRID, edge.loose)))
        ways.append(way / np.linalg.norm(way))
    faces: list[tuple[int, int, int]] = []
    if small:
        faces = [(0, 1, 2), (0, 2, 3)]
        ways = [patch.out] * 4
    else:
        for a, b_ in ring:
            s.append(s0 + es[0] + (s1 - s0 - es[0] - es[1]) * a)
            t.append(t0 + et[0] + (t1 - t0 - et[0] - et[1]) * b_)
            ways.append(patch.out)
        for i in range(count):
            j = (i + 1) % count
            faces += [(i, j, count + j), (i, count + j, count + i)]
        if patch.rich:
            s.append((s0 + s1) / 2)
            t.append((t0 + t1) / 2)
            ways.append(patch.out)
            faces += [(count + i, count + (i + 1) % count, 2 * count) for i in range(count)]
        else:
            faces += [(count, count + 1, count + 2), (count, count + 2, count + 3)]
    at_s, at_t = np.array(s), np.array(t)
    place = surface(patch, at_s, at_t, None).place
    order = np.array(faces)
    across = side_points(patch.stone, patch.axis, patch.end, np.array(FACET['probe_s']), np.array(FACET['probe_t']))
    if float(np.cross(across[1] - across[0], across[2] - across[0]) @ patch.out) < 0.0:
        order = order[:, ::-1]
    return Facet(at_s, at_t, place, np.array(ways), order)


def flat_facet(patch: Patch) -> Facet:
    (s0, s1), (t0, t1) = patch.s, patch.t
    s, t = np.array([s0, s1, s1, s0]), np.array([t0, t0, t1, t1])
    place = side_points(patch.stone, patch.axis, patch.end, s, t) - patch.out * FACET['flat_deep']
    order = np.array([(0, 1, 2), (0, 2, 3)])
    if float(np.cross(place[1] - place[0], place[2] - place[0]) @ patch.out) < 0.0:
        order = order[:, ::-1]
    return Facet(s, t, place, np.broadcast_to(patch.out, (4, 3)).copy(), order)


def backing_of(patch: Patch) -> Facet:
    b, c = [k for k in range(3) if k != patch.axis]
    lengths = patch.stone.lengths()
    joints = [not edge.cut and float(edge.loose.mean()) < 0.5 for edge in patch.edges]
    grow_s, grow_t = BACK_GROW / float(lengths[b]), BACK_GROW / float(lengths[c])
    s0, s1 = patch.s[0] - (grow_s if joints[0] else -grow_s), patch.s[1] + (grow_s if joints[1] else -grow_s)
    t0, t1 = patch.t[0] - (grow_t if joints[2] else -grow_t), patch.t[1] + (grow_t if joints[3] else -grow_t)
    deep = BACK_DEEP + max(0.0, patch.stone.proud) + max(edge.deep for edge in patch.edges)
    place = side_points(patch.stone, patch.axis, patch.end, np.array([s0, s1, s1, s0]), np.array([t0, t0, t1, t1])) - patch.out * min(deep, BACK_MOST * float(lengths[patch.axis]))
    order = np.array([(0, 1, 2), (0, 2, 3)])
    if float(np.cross(place[1] - place[0], place[2] - place[0]) @ patch.out) < 0.0:
        order = order[:, ::-1]
    corner_s = patch.s[0] if joints[0] or not joints[1] else patch.s[1]
    corner_t = patch.t[0] if joints[2] or not joints[3] else patch.t[1]
    return Facet(np.full(4, corner_s), np.full(4, corner_t), place, np.broadcast_to(patch.out, (4, 3)).copy(), order)


def pack(patches: Sequence[Patch], size: int) -> float:
    def attempt(density: float, keep: bool) -> bool:
        boxes = []
        for patch in patches:
            wide, tall = (max(PACK['least'], round(length * density * patch.weight)) + PAD * 2 for length in patch.size)
            boxes.append((max(wide, tall), min(wide, tall), tall > wide, patch))
        boxes.sort(key=lambda box: (-box[1], -box[0]))
        x, y, shelf = 0, 0, 0
        for wide, tall, turned, patch in boxes:
            if x + wide > size:
                x, y, shelf = 0, y + shelf, 0
            if y + tall > size:
                return False
            if keep:
                patch.x, patch.y, patch.w, patch.h, patch.turned = x, y, wide, tall, turned
            x += wide
            shelf = max(shelf, tall)
        return True

    low, high = PACK['density']
    for _ in range(PACK['rounds']):
        middle = (low + high) / 2
        if attempt(middle, False):
            low = middle
        else:
            high = middle
    attempt(low, True)
    return low


def sheet_place(patch: Patch, s: Field, t: Field) -> tuple[Field, Field]:
    a, b = (s - patch.s[0]) / (patch.s[1] - patch.s[0]), (t - patch.t[0]) / (patch.t[1] - patch.t[0])
    if patch.turned:
        a, b = b, a
    return patch.x + PAD + a * (patch.w - PAD * 2), patch.y + PAD + b * (patch.h - PAD * 2)


def blurred(value: Field, times: int) -> Field:
    for _ in range(times):
        padded = np.pad(value, 1, mode='edge')
        value = (padded[1:-1, :-2] + 2 * padded[1:-1, 1:-1] + padded[1:-1, 2:]) / 4
        padded = np.pad(value, 1, mode='edge')
        value = (padded[:-2, 1:-1] + 2 * padded[1:-1, 1:-1] + padded[2:, 1:-1]) / 4
    return value


def shrink(value: Field) -> Field:
    high, wide = value.shape[0] // FINE, value.shape[1] // FINE
    return value.reshape(high, FINE, wide, FINE, *value.shape[2:]).mean((1, 3))


@dataclass
class Scan:
    colour: Field
    height: Field
    metres: float


@dataclass
class Sheets:
    colour: Field = field(default_factory=lambda: np.full((SHEET, SHEET, 3), BLANK['colour'], np.float32))
    normal: Field = field(default_factory=lambda: np.full((SHEET, SHEET, 3), (0.5, 0.5, 1.0), np.float32))
    surface: Field = field(default_factory=lambda: np.full((SHEET, SHEET, 3), BLANK['surface'], np.float32))


STONES: tuple[tuple[float, float, float], ...] = ((0.46, 0.385, 0.275), (0.41, 0.345, 0.25), (0.52, 0.455, 0.35), (0.36, 0.31, 0.235), (0.47, 0.37, 0.24), (0.43, 0.385, 0.315))
SOIL = np.array([0.07, 0.054, 0.038])
MORTAR = np.array([0.27, 0.235, 0.185])
RUST = np.array([0.4, 0.245, 0.11])
CRUST = np.array([0.105, 0.1, 0.09])
BLACK = np.array([0.047, 0.044, 0.038])
CHALK = np.array([0.56, 0.52, 0.44])
ALGAE = np.array([0.1, 0.108, 0.06])
OCHRE = np.array([0.42, 0.26, 0.065])
PALE = np.array([0.45, 0.45, 0.385])


def spots(a: Field, b: Field, size: float, share: float, seed: int, ragged: Field) -> Field:
    x, y = a / size, b / size
    i, j = np.floor(x), np.floor(y)
    best = np.zeros(a.shape)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            ci, cj = (i + di).astype(np.int64), (j + dj).astype(np.int64)
            at = ci * HASH['x'] + cj * HASH['y'] + seed * HASH['seed']
            keep = GRAIN[at & (GRAIN_SIZE - 1)] * 0.5 + 0.5
            ox, oy, reach = (GRAIN[(at + k * HASH['draw']) & (GRAIN_SIZE - 1)] * 0.5 + 0.5 for k in (1, 2, 3))
            away = np.hypot(x - ci - ox, y - cj - oy)
            radius = SPOT['least'] + SPOT['more'] * reach
            best = np.maximum(best, np.where(keep < share, smooth(radius * (1.0 + SPOT['ragged'] * ragged) - away, *SPOT['edge']), 0.0))
    return best


def mixed(colour: Field, other: Field, share: Field) -> Field:
    return colour + (other - colour) * np.clip(share, 0.0, 1.0)[..., None]


def tone(patch: Patch, skin: Skin, a: Field, b: Field, ratio: Field, sky: Field, ground: Ground, holes: Field) -> tuple[Field, Field]:
    stone, p = patch.stone, skin.place
    pick = np.random.default_rng(stone.who + 2).uniform(0.0, 1.0, PICKS)
    q = p + pick[:3] * TONE['drift']
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    upright = abs(float(patch.out[2])) < TONE['upright']
    loose = stone.kind == 'loose'
    colour = np.array(STONES[int(pick[3] * len(STONES))]) * (TONE['least'] + TONE['more'] * pick[4]) * ratio
    broad = layered(np.stack([x * BROAD['x'], y * BROAD['y'], z * BROAD['z']], -1), *LAYERS['broad'])
    middle = layered(q * SCALE['middle'], *LAYERS['middle'])
    fine = layered(q * SCALE['fine'], *LAYERS['fine'])
    colour = colour * (1.0 + TONE['middle'] * middle + TONE['fine'] * fine)[..., None]
    colour = mixed(colour, RUST * ratio, RUSTED['share'] * smooth(layered(q * SCALE['rust'], *LAYERS['rust']), *RUSTED['edge']))
    colour = mixed(colour, CHALK * ratio, RUBBED['share'] * skin.rub * smooth(middle + RUBBED['fine'] * fine, *RUBBED['edge']) + CHALKED['share'] * smooth(layered(q * SCALE['chalk'], *LAYERS['chalk']), *CHALKED['edge']))
    up = max(0.0, float(patch.out[2]))
    weather = WEATHER['least'] + WEATHER['broad'] * broad + WEATHER['middle'] * middle + WEATHER['fine'] * fine + WEATHER['up'] * up + WEATHER['stone'] * (pick[5] - 0.5) + (WEATHER['above_deck'] if DECK < float(z.mean()) < WEATHER['top'] else 0.0) + (WEATHER['loose'] if loose else 0.0)
    colour = mixed(colour, CRUST * ratio, CRUSTED['share'] * smooth(weather, *CRUSTED['edge']) * (1.0 - CRUSTED['rub'] * skin.rub))
    colour = mixed(colour, CRUST * SEAMED['dark'], SEAMED['share'] * skin.seam * half(middle + SEAMED['fine'] * fine + SEAMED['start']))
    rough = ROUGH['stone'] - ROUGH['crust'] * smooth(weather, *CRUSTED['edge'])
    if upright and not loose:
        line = np.where(np.abs(patch.out[1]) > TONE['facing'], x, y + STREAK['shift'])
        ledge = np.where(z > DECK, UPPER_CORNICE, CORNICE)
        drop = ledge - z
        flat = np.zeros(line.shape)
        fall = FALL['least'] + FALL['more'] * half(noise(np.stack([line * SCALE['fall'], flat, flat + np.where(z > DECK, FALL['deck'], 0.0)], -1), SEED['fall']) * SWING['fall']) ** FALL['power']
        much = half(noise(np.stack([line * SCALE['much'], flat, flat + MUCH['shift']], -1), SEED['much']) * SWING['much'] + MUCH['start']) ** MUCH['power']
        thread = half(layered(np.stack([line * SCALE['thread'], flat, z * SCALE['thread_down']], -1), *LAYERS['thread']) * SWING['thread'])
        streak = np.where(drop > -STREAK['lip'], much * np.exp(-np.maximum(drop, 0.0) / fall) * (STREAK['least'] + STREAK['thread'] * thread), 0.0)
        colour = mixed(colour, BLACK, STREAK['share'] * streak)
        rough = rough - ROUGH['streak'] * np.clip(streak, 0.0, 1.0)
        lime = half(noise(np.stack([line * SCALE['lime'], flat, flat + LIME['shift']], -1), SEED['lime']) * SWING['lime']) ** LIME['power'] * np.exp(-np.maximum(drop, 0.0) / LIME['fall']) * smooth(thread, *LIME['edge'])
        colour = mixed(colour, CHALK * LIME['bright'], LIME['share'] * np.where(drop > -STREAK['lip'], lime, 0.0))
        if abs(float(patch.out[1])) > TONE['facing'] and len(holes) > 0:
            near = holes[(np.abs(holes[:, 0] - float(x.mean())) < DRIP['aside']) & (holes[:, 1] > float(z.min()) - DRIP['low']) & (holes[:, 1] < float(z.max()) + DRIP['high'])]
            for hx, hz in near:
                under = hz + DRIP['lip'] - z
                drip = np.exp(-((x - hx) / DRIP['wide']) ** 2) * np.where(under > 0.0, np.exp(-np.maximum(under, 0.0) / DRIP['fall']), 0.0)
                colour = mixed(colour, BLACK, DRIP['share'] * drip * (DRIP['least'] + DRIP['thread'] * thread))
        above = z - ground.height(x, y)
        damp = smooth(DAMP['high'] + DAMP['broad'] * broad + DAMP['fine'] * fine - above, *DAMP['edge'])
        colour = mixed(colour, ALGAE, DAMP['share'] * damp)
        sea = smooth(ground.sea + TIDE['high'] + TIDE['broad'] * broad - z, *TIDE['edge'])
        colour = mixed(colour, BLACK * TIDE['bright'], TIDE['share'] * sea)
        rough = rough - ROUGH['sea'] * sea
    ragged = layered(q * SCALE['ragged'], *LAYERS['ragged'])
    much = float(np.clip(LICHEN['least'] + LICHEN['broad'] * broad.mean() + LICHEN['up'] * up + (LICHEN['ledge'] if stone.kind.startswith(('upper', 'channel', 'lid', 'cornice')) else 0.0), *LICHEN['span']))
    colour = mixed(colour, PALE, PALE_SPOT['share'] * spots(a, b, PALE_SPOT['size'], PALE_SPOT['many'] * much, stone.who % PALE_SPOT['prime'], ragged))
    colour = mixed(colour, BLACK * BLACK_SPOT['bright'], BLACK_SPOT['share'] * spots(a + BLACK_SPOT['shift'], b, BLACK_SPOT['size'], BLACK_SPOT['many'] * much, stone.who % BLACK_SPOT['prime'], ragged))
    colour = mixed(colour, OCHRE, OCHRE_SPOT['share'] * spots(a + OCHRE_SPOT['shift_a'], b + OCHRE_SPOT['shift_b'], OCHRE_SPOT['size'], OCHRE_SPOT['many'] * much, stone.who % OCHRE_SPOT['prime'], ragged))
    colour = colour * (1.0 - PIT['dark'] * skin.pit)[..., None]
    bound = smooth(layered(p * SCALE['bound'], *LAYERS['bound']), *FILLER['edge'])
    filler = SOIL + (MORTAR - SOIL) * (bound * (FILLER['least'] + FILLER['fine'] * half(fine)))[..., None]
    colour = mixed(colour, filler, smooth(skin.groove, *FILLER['groove']))
    colour = colour * (SKY['least'] + SKY['more'] * sky)[..., None]
    return np.clip(colour, *TONE['span']), np.clip(rough, *ROUGH['span'])


@dataclass
class Woven:
    window: tuple[slice, slice]
    colour: Field
    normal: Field
    surface: Field


def weave(patch: Patch, facet: Facet, scan: Scan, sky: Field, ground: Ground, holes: Field) -> Woven:
    wide, tall = patch.w - PAD * 2, patch.h - PAD * 2
    across, down = np.meshgrid((np.arange(wide * FINE) + 0.5) / (wide * FINE), (np.arange(tall * FINE) + 0.5) / (tall * FINE))
    a, b = (down, across) if patch.turned else (across, down)
    s, t = patch.s[0] + a * (patch.s[1] - patch.s[0]), patch.t[0] + b * (patch.t[1] - patch.t[0])
    skin = surface(patch, s, t, (scan.height, scan.metres))
    place = skin.place
    right, below = np.gradient(place, axis=1), np.gradient(place, axis=0)
    way = unit(np.cross(right, below))
    way = np.where(dot(way, patch.out)[..., None] < 0.0, -way, way)

    corners_x, corners_y = sheet_place(patch, facet.s, facet.t)
    px, py = patch.x + PAD + across * wide, patch.y + PAD + down * tall
    faces = facet.faces
    ax, ay = corners_x[faces], corners_y[faces]
    area = (ax[:, 1] - ax[:, 0]) * (ay[:, 2] - ay[:, 0]) - (ax[:, 2] - ax[:, 0]) * (ay[:, 1] - ay[:, 0])
    area = np.where(np.abs(area) < TINY, TINY, area)
    flat_x, flat_y = px.ravel()[None, :], py.ravel()[None, :]
    second = ((flat_x - ax[:, :1]) * (ay[:, 2:] - ay[:, :1]) - (ax[:, 2:] - ax[:, :1]) * (flat_y - ay[:, :1])) / area[:, None]
    third = ((ax[:, 1:2] - ax[:, :1]) * (flat_y - ay[:, :1]) - (flat_x - ax[:, :1]) * (ay[:, 1:2] - ay[:, :1])) / area[:, None]
    first = 1.0 - second - third
    owner = np.argmax(np.minimum(np.minimum(first, second), third), axis=0)
    pick = np.arange(owner.size)
    weights = np.stack([first[owner, pick], second[owner, pick], third[owner, pick]], -1)
    low = unit(np.einsum('pk,pkc->pc', weights, facet.way[faces[owner]]))
    e1, e2 = facet.place[faces[:, 1]] - facet.place[faces[:, 0]], facet.place[faces[:, 2]] - facet.place[faces[:, 0]]
    du1, dv1, du2, dv2 = ax[:, 1] - ax[:, 0], ay[:, 1] - ay[:, 0], ax[:, 2] - ax[:, 0], ay[:, 2] - ay[:, 0]
    along_u = ((e1 * dv2[:, None] - e2 * dv1[:, None]) / area[:, None])[owner]
    along_v = ((e2 * du1[:, None] - e1 * du2[:, None]) / area[:, None])[owner]
    sign = np.where(dot(np.cross(along_u, along_v), low) < 0.0, -1.0, 1.0)[:, None]
    tangent, binormal = np.cross(along_v, low) * sign, np.cross(low, along_u) * sign
    scale = 1.0 / np.sqrt(np.maximum(np.maximum(dot(tangent, tangent), dot(binormal, binormal)), LEAST['stretch']))[:, None]
    tangent, binormal = tangent * scale, binormal * scale
    high = way.reshape(-1, 3)
    tt, tb, bb = dot(tangent, tangent), dot(tangent, binormal), dot(binormal, binormal)
    ht, hb = dot(high, tangent), dot(high, binormal)
    det = np.maximum(tt * bb - tb * tb, LEAST['det'])
    out = unit(np.stack([(ht * bb - hb * tb) / det, (hb * tt - ht * tb) / det, np.maximum(dot(high, low), STEEP)], -1)).reshape(*place.shape)
    normal = unit(shrink(out))

    height = dot(place - side_points(patch.stone, patch.axis, patch.end, s, t), patch.out)
    close = np.clip((blurred(height, SHADE_NEAR['blur']) - height) / SHADE_NEAR['deep'], *SHADE_NEAR['span']) * SHADE_NEAR['share'] + np.clip((blurred(height, SHADE_WIDE['blur']) - height) / SHADE_WIDE['deep'], *SHADE_WIDE['span']) * SHADE_WIDE['share']
    hollow = np.clip(1.0 - np.maximum(close, 0.0), *SHADE['span']) * (1.0 - SHADE['groove'] * smooth(skin.groove, *SHADE['edge']))
    window = (slice(patch.y + PAD, patch.y + PAD + tall), slice(patch.x + PAD, patch.x + PAD + wide))
    calm_sky = blurred(sky[window], SHADE['sky_blur'])
    open_sky = np.repeat(np.repeat(calm_sky, FINE, 0), FINE, 1)
    lengths = patch.stone.lengths()
    first_axis, second_axis = [k for k in range(3) if k != patch.axis]
    metres_a, metres_b = s * float(lengths[first_axis]), t * float(lengths[second_axis])
    lot = np.random.default_rng(patch.stone.who + 1).uniform(0.0, 1.0, PICKS)
    u, v = (metres_b, metres_a) if lot[6] > 0.5 else (metres_a, metres_b)
    ratio = tiled(scan.colour, u / scan.metres + lot[0], v / scan.metres + lot[1])
    colour, rough = tone(patch, skin, metres_a + patch.end * SIDE_SHIFT['end'] + patch.axis * SIDE_SHIFT['axis'], metres_b, ratio, open_sky * hollow, ground, holes)
    colour, rough, hollow = shrink(colour), shrink(rough), shrink(hollow)

    frame = ((PAD, PAD), (PAD, PAD), (0, 0))
    surface_of = np.stack([np.clip(calm_sky * hollow, 0.0, 1.0), rough, np.zeros(rough.shape)], -1)
    return Woven(
        (slice(patch.y, patch.y + patch.h), slice(patch.x, patch.x + patch.w)),
        np.pad(colour, frame, mode='edge').astype(np.float32), np.pad(normal * 0.5 + 0.5, frame, mode='edge').astype(np.float32), np.pad(surface_of, frame, mode='edge').astype(np.float32),
    )
