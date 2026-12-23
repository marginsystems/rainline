from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from numpy.typing import NDArray

Field = NDArray[np.float64]
Flags = NDArray[np.bool_]
Span = tuple[float, float]
Line = tuple[Span, ...]

SEED = 2238
GRID = 8
LEFT_END = -77.0
HALF = 2.6
CORE = 1.35
BATTER = 0.006
CORNICE = 18.75
DECK = 19.3
UPPER_HALF = 1.8
UPPER_CORE = 0.88
UPPER_SPRING = 21.15
UPPER_CORNICE = 24.1
CHANNEL = 24.4
LID = 25.6
TOP = 25.86
IMPOST: Span = (3.1, 3.6)
LIP = 0.22
SEA_FOOT = -19.0
PROBE = 0.05
BURIED = {'hill': 1.3, 'bay': 0.8}
VERGE: Span = (-14.5, 12.6)


@dataclass(frozen=True)
class Arch:
    middle: float
    spring: float
    radius: float
    depth: float
    count: int
    foot: float = -60.0
    kept: Span = (0.0, 1.0)

    def gap(self, z: float) -> float:
        if z < self.foot:
            return 0.0
        up = z - self.spring
        reach = self.radius + self.depth / 2
        if up <= 0.0:
            return self.radius
        return math.sqrt(reach * reach - up * up) if up < reach else 0.0


MAIN = Arch(0.2, 3.6, 13.4, 1.5, 63)
SECOND = Arch(-26.2, 7.6, 5.0, 1.1, 25)
EYE = Arch(-17.4, 11.3, 1.25, 0.6, 9, foot=8.85)
BROKEN = Arch(25.2, 5.6, 5.6, 1.15, 27, kept=(0.0, 0.29))
BROKEN_FAR = Arch(25.2, 5.6, 5.6, 1.15, 27, kept=(0.84, 1.0))
PITCH = 5.6
UPPER: tuple[Arch, ...] = tuple(Arch(0.2 + PITCH * at, UPPER_SPRING, 1.85, 0.66, 13, kept=(0.0, 0.34) if at == 2 else (0.0, 1.0)) for at in range(-13, 3))
LOWER_BREAK: Line = ((-30.0, 19.6), (8.0, 19.7), (9.4, 20.7), (10.6, 21.3), (12.2, 20.5), (13.6, 19.0), (15.2, 17.9), (17.0, 16.5), (18.75, 15.3), (19.4, 14.7))
PILLAR: Span = (30.8, 35.0)
PILLAR_BREAK: Line = ((-30.0, 35.0), (2.0, 35.0), (3.5, 34.2), (5.2, 33.5), (7.0, 32.9), (8.4, 32.3), (9.2, 31.4), (9.5, 30.0))
UPPER_BREAK: Line = ((19.3, 16.3), (20.1, 15.3), (20.62, 14.6), (20.7, 11.6), (21.2, 10.6), (22.0, 10.4), (22.8, 9.7), (23.6, 8.8), (24.1, 7.3), (24.4, 3.4), (25.0, 1.5), (25.6, -0.9), (26.0, -3.4))
BITES: tuple[tuple[float, float, float, float], ...] = ((-11.0, 24.5, 2.9, 1.85), (-33.6, 25.6, 3.4, 1.0), (3.6, 25.0, 1.5, 0.5))
SCARS: tuple[tuple[float, float, float, float], ...] = ((-15.7, 15.6, 1.7, 0.72), (16.6, 9.1, 1.6, 1.05), (9.8, 17.0, 1.1, 0.5), (-36.5, 16.4, 2.4, 0.9), (15.0, -2.0, 1.0, 0.8))
HOLE_ROWS: tuple[float, ...] = (6.3, 10.0, 13.8, 16.6)
HOLE_STEP = 2.9
HOLE = (0.13, 0.29)
BOSSES: tuple[Span, ...] = ((14.75, 7.6), (18.3, 7.6), (14.75, 12.9), (17.9, 12.9), (-14.6, 7.9), (-20.3, 13.4), (-11.6, 15.3), (12.0, 15.3), (-20.6, 16.9), (-4.7, 18.1), (5.1, 18.1))
BOSS = 0.2
LINING = {'deep': 0.05, 'grow': 0.06, 'inset': 0.12, 'longest': 9.0, 'sunk': 0.4, 'close': 0.2}


@dataclass(frozen=True)
class Ground:
    lift: float
    sea: float
    road: Field
    step: float
    left: float
    back: float
    rows: Field

    def height(self, x: Field, y: Field) -> Field:
        u = np.clip((np.where((x < VERGE[0]) & (x > VERGE[0] - 1.6), VERGE[0] - 1.6, x) - self.left) / self.step, 0.0, self.rows.shape[1] - 1.001)
        v = np.clip((y - self.back) / self.step, 0.0, self.rows.shape[0] - 1.001)
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        f, g = u - i, v - j
        land = (self.rows[j, i] * (1 - f) + self.rows[j, i + 1] * f) * (1 - g) + (self.rows[j + 1, i] * (1 - f) + self.rows[j + 1, i + 1] * f) * g
        middle = int(round(-self.left / self.step))
        road = self.rows[j, middle] * (1 - g) + self.rows[j + 1, middle] * g
        return np.where((x >= VERGE[0]) & (x <= VERGE[1]), road, land)

    def at(self, x: float, y: float) -> float:
        return float(self.height(np.array([x]), np.array([y]))[0])


def load_ground(path: Path) -> Ground:
    data = json.loads(path.read_text())
    road = data['road']
    along = road['from'] + road['step'] * np.arange(len(road['lifts']))
    return Ground(data['lift'], data['sea'], np.stack([along, np.array(road['lifts'], float)], -1), data['step'], data['x'][0], data['y'][0], np.array(data['rows'], float))


@dataclass
class Stone:
    corners: Field
    kind: str
    who: int
    proud: float
    wear: float
    rich: bool
    weight: float
    tilt: Span
    open: Flags = field(default_factory=lambda: np.zeros((3, 2, GRID, GRID), bool))

    @property
    def middle(self) -> Field:
        return self.corners.reshape(8, 3).mean(0)

    def lengths(self) -> Field:
        c = self.corners
        return np.array([np.linalg.norm(c[1] - c[0], axis=-1).mean(), np.linalg.norm(c[:, 1] - c[:, 0], axis=-1).mean(), np.linalg.norm(c[:, :, 1] - c[:, :, 0], axis=-1).mean()])

    def side(self, axis: int, end: int) -> Field:
        return np.take(self.corners, end, axis)

    def outward(self, axis: int, end: int) -> Field:
        q = self.side(axis, end)
        way = np.cross((q[1, 0] + q[1, 1] - q[0, 0] - q[0, 1]) / 2, (q[0, 1] + q[1, 1] - q[0, 0] - q[1, 0]) / 2)
        way = way / np.linalg.norm(way)
        return way if float(way @ (q.reshape(4, 3).mean(0) - self.middle)) > 0 else -way


def limit(line: Line, z: float) -> float:
    return float(np.interp(z, [low for low, _ in line], [x for _, x in line]))


def without(spans: list[Span], low: float, high: float) -> list[Span]:
    kept: list[Span] = []
    for a, b in spans:
        if high <= a or low >= b:
            kept.append((a, b))
            continue
        if low - a > 0.12:
            kept.append((a, low))
        if b - high > 0.12:
            kept.append((high, b))
    return kept


def bitten(marks: tuple[tuple[float, float, float, float], ...], x: float, z: float) -> bool:
    return any(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 < 1.0 for cx, cz, rx, rz in marks)


class Mason:
    def __init__(self, ground: Ground) -> None:
        self.rng = np.random.default_rng(SEED)
        self.ground = ground
        self.stones: list[Stone] = []
        self.holes: list[Span] = []

    def lay(self, corners: Field, kind: str, proud: float, wear: float, rich: bool, weight: float) -> None:
        settled = settle(corners)
        top = settled.reshape(8, 3)
        if kind != 'loose' and bool(np.all(top[:, 2] < self.ground.height(top[:, 0], top[:, 1]) - BURIED['hill'] - 0.3)):
            return
        tilt = self.rng.normal(0.0, 0.011, 2)
        self.stones.append(Stone(settled, kind, int(self.rng.integers(1, 1 << 30)), proud, wear, rich, weight, (float(tilt[0]), float(tilt[1]))))

    def brick(self, x: Span, y: Span, z: Span, kind: str, proud: float = 0.0, wear: float = 1.0, rich: bool = False, weight: float = 1.0) -> None:
        corners = np.empty((2, 2, 2, 3))
        for i in range(2):
            for j in range(2):
                for k in range(2):
                    corners[i, j, k] = (x[i], y[j] - (proud if j == 0 else 0.0), z[k])
        self.lay(corners, kind, proud, wear, rich, weight)

    def wedge(self, arch: Arch, index: int, y: Span, kind: str, proud: float, wear: float, rich: bool, weight: float, depth: float) -> None:
        turn = [math.pi * (1.0 - (index + i) / arch.count) for i in range(2)]
        corners = np.empty((2, 2, 2, 3))
        for i in range(2):
            for j in range(2):
                for k in range(2):
                    reach = arch.radius + depth * k - (proud * 0.4 if k == 0 else 0.0)
                    corners[i, j, k] = (arch.middle + reach * math.cos(turn[i]), y[j] - (proud if j == 0 else 0.0), arch.spring + reach * math.sin(turn[i]))
        self.lay(corners, kind, proud, wear, rich, weight)

    def step(self) -> float:
        proud = float(np.clip(self.rng.normal(0.0, 0.017), -0.04, 0.045))
        return proud - float(self.rng.uniform(0.03, 0.085)) if self.rng.random() < 0.08 else proud

    def split(self, span: Span, size: Span) -> list[Span]:
        low, high = span
        cuts = [low]
        while high - cuts[-1] > size[1] * 1.35:
            cuts.append(cuts[-1] + float(self.rng.uniform(*size)))
        rest = high - cuts[-1]
        if rest > size[1]:
            cuts.append(cuts[-1] + rest * float(self.rng.uniform(0.42, 0.58)))
        elif rest < size[0] * 0.6 and len(cuts) > 1:
            cuts.pop()
        return list(zip(cuts, [*cuts[1:], high]))

    def levels(self, low: float, high: float, step: float) -> list[Span]:
        parts = self.rng.uniform(0.86, 1.14, max(1, round((high - low) / step)))
        cuts = low + np.concatenate([[0.0], np.cumsum(parts)]) / parts.sum() * (high - low)
        return [(float(a), float(b)) for a, b in zip(cuts, cuts[1:])]

    def course(self, spans: list[Span], z: Span, front: Span, inner: Span, size: Span, kind: str, wear: float, holed: bool, missing: float) -> None:
        middle = (z[0] + z[1]) / 2
        for span in spans:
            for low, high in self.split(span, size):
                self.brick((low, high), inner, z, 'inner', wear=1.25, weight=0.5)
            pieces = [span]
            if holed:
                first = math.ceil((span[0] + 0.7) / HOLE_STEP)
                for at in range(first, math.floor((span[1] - 0.7) / HOLE_STEP) + 1):
                    x = at * HOLE_STEP + 0.31 * math.sin(at * 7.3 + middle)
                    if span[0] + 0.55 < x < span[1] - 0.55 and self.rng.random() < 0.82:
                        pieces = without(pieces, x - HOLE[0], x + HOLE[0])
                        self.brick((x - HOLE[0], x + HOLE[0]), front, (z[0] + HOLE[1], z[1]), 'filler', self.step(), wear)
                        self.holes.append((x, z[0]))
            for piece in pieces:
                for low, high in self.split(piece, size):
                    x = (low + high) / 2
                    if bitten(SCARS, x, middle) or self.rng.random() < missing:
                        continue
                    self.brick((low, high), front, z, kind, self.step(), wear, rich=kind == 'wall', weight=1.0 if x > -36.0 else 0.7)

    def ring(self, arch: Arch, front: Span, inner: Span, kind: str, rich: bool, weight: float, guard: bool) -> None:
        for index in range(arch.count):
            share = (index + 0.5) / arch.count
            turn = math.pi * (1.0 - share)
            reach = arch.radius + arch.depth / 2
            x, z = arch.middle + reach * math.cos(turn), arch.spring + reach * math.sin(turn)
            if not arch.kept[0] <= share <= arch.kept[1] or guard and bitten(BITES, x, z):
                continue
            depth = arch.depth * float(self.rng.uniform(0.96, 1.1))
            self.wedge(arch, index, front, kind, self.step() * 0.7, 0.9, rich, weight, depth)
            self.wedge(arch, index, inner, f'{kind}-inner', self.step() * 0.7, 0.9, rich, weight * 0.9, depth)

    def lower(self) -> None:
        front, inner = (-HALF, -CORE + 0.02), (-CORE, 0.0)
        courses = [*self.levels(SEA_FOOT, IMPOST[0], 0.63), IMPOST, *self.levels(IMPOST[1], CORNICE, 0.63)]
        for z in courses:
            middle, impost = (z[0] + z[1]) / 2, z == IMPOST
            holed = any(z[0] <= row < z[1] for row in HOLE_ROWS)
            wall: list[Span] = [(LEFT_END, limit(LOWER_BREAK, middle))]
            for arch in (MAIN, SECOND, EYE, BROKEN):
                gap = arch.gap(middle)
                if gap > 0.0:
                    wall = without(wall, arch.middle - gap, arch.middle + gap)
            if impost:
                wall = [(low - (LIP if abs(low - MAIN.middle - MAIN.radius) < 0.1 else 0.0), high + (LIP if abs(high - MAIN.middle + MAIN.radius) < 0.1 else 0.0)) for low, high in wall]
            wear = 1.0 + 0.5 * float(np.clip((2.0 - middle) / 6.0, 0.0, 1.0))
            self.course(wall, z, (front[0] - (0.24 if impost else 0.0), front[1]), inner, (0.95, 1.95), 'wall', wear, holed, 0.0 if impost else 0.014)
            lone = without([(PILLAR[0], limit(PILLAR_BREAK, middle))], BROKEN.middle - BROKEN.gap(middle), BROKEN.middle + BROKEN.gap(middle)) if middle < PILLAR_BREAK[-1][0] else []
            self.course([span for span in lone if span[1] - span[0] > 0.3], z, front, inner, (0.95, 1.95), 'pillar', 1.5, holed, 0.02)
        proud = (-HALF - 0.07, -CORE)
        self.ring(MAIN, proud, inner, 'ring', True, 1.0, False)
        for arch in (SECOND, EYE, BROKEN, BROKEN_FAR):
            self.ring(arch, proud, inner, 'ring', arch is BROKEN, 0.9, False)
        for low, high in self.split((LEFT_END, limit(LOWER_BREAK, DECK)), (0.95, 1.7)):
            self.brick((low, high), (-1.5, 0.0), (CORNICE, DECK), 'inner', wear=1.2, weight=0.5)
            if self.rng.random() > 0.1:
                self.brick((low + 0.01, high), (-HALF - 0.36, -1.5), (CORNICE, DECK), 'cornice', self.step(), 1.35, True)
        for x, z in BOSSES:
            self.brick((x - BOSS, x + BOSS), (-HALF - 0.42, -HALF + 0.12), (z - BOSS, z + BOSS), 'boss', self.step(), 1.5)

    def upper(self) -> None:
        front, inner = (-UPPER_HALF, -UPPER_CORE), (-UPPER_CORE, 0.0)
        for z in [*self.levels(DECK, UPPER_SPRING, 0.46), *self.levels(UPPER_SPRING, UPPER_CORNICE, 0.48)]:
            middle = (z[0] + z[1]) / 2
            wall: list[Span] = [(LEFT_END, limit(UPPER_BREAK, middle))]
            for arch in UPPER:
                gap = arch.gap(middle)
                if gap > 0.0:
                    wall = without(wall, arch.middle - gap, arch.middle + gap)
            for low, high in wall:
                for a, b in self.split((low, high), (0.62, 1.3)):
                    if not bitten(BITES, (a + b) / 2, middle):
                        self.brick((a, b), inner, z, 'inner', wear=1.2, weight=0.4)
                for a, b in self.split((low, high), (0.62, 1.3)):
                    if not bitten(BITES, (a + b) / 2, middle) and self.rng.random() > 0.018:
                        self.brick((a, b), front, z, 'upper', self.step(), 1.1, weight=0.86 if a > -40.0 else 0.6)
        for arch in UPPER:
            self.ring(arch, (-UPPER_HALF - 0.05, -UPPER_CORE), inner, 'upper-ring', False, 0.8 if arch.middle > -40.0 else 0.55, True)
        for a, b in self.split((LEFT_END, limit(UPPER_BREAK, UPPER_CORNICE + 0.1)), (0.8, 1.5)):
            if bitten(BITES, (a + b) / 2, CHANNEL):
                continue
            self.brick((a, b), (-1.0, 0.0), (UPPER_CORNICE, CHANNEL), 'inner', wear=1.2, weight=0.4)
            if self.rng.random() > 0.09:
                self.brick((a, b), (-UPPER_HALF - 0.24, -1.0), (UPPER_CORNICE, CHANNEL), 'upper-cornice', self.step(), 1.3, weight=0.8)
        for z in self.levels(CHANNEL, LID, 0.6):
            middle = (z[0] + z[1]) / 2
            for a, b in self.split((LEFT_END, limit(UPPER_BREAK, middle)), (0.7, 1.45)):
                x = (a + b) / 2
                worn = 0.5 + 0.5 * math.sin(x * 0.43 + 1.2) * math.sin(x * 0.171 + 0.4)
                if bitten(BITES, x, middle) or z[0] > CHANNEL + 0.1 and (worn < 0.27 or self.rng.random() < 0.08):
                    continue
                self.brick((a, b), (-1.52, -0.72), z, 'channel', self.step(), 1.35, weight=0.75)
        for a, b in self.split((LEFT_END, limit(UPPER_BREAK, TOP)), (0.85, 1.35)):
            x = (a + b) / 2
            worn = 0.5 + 0.5 * math.sin(x * 0.43 + 1.2) * math.sin(x * 0.171 + 0.4)
            if worn < 0.46 or bitten(BITES, x, LID) or self.rng.random() < 0.18:
                continue
            self.brick((a, b), (-1.74, 0.0), (LID, TOP), 'lid', self.step(), 1.5, weight=0.6)


def settle(corners: Field) -> Field:
    x, y, z = corners[..., 0], corners[..., 1], corners[..., 2]
    thick = 1.0 + BATTER * np.maximum(0.0, DECK - z)
    sag = 0.045 * np.sin(x * 0.21 + 1.0) + 0.028 * np.sin(x * 0.57 + 0.3) + 0.012 * np.sin(x * 1.7 + z)
    lean = 0.03 * np.sin(z * 0.33 + x * 0.05)
    return np.stack([x + lean, y * thick, z + sag], -1)


def planes(stone: Stone) -> tuple[Field, Field]:
    ways, places = [], []
    for axis in range(3):
        for end in range(2):
            ways.append(stone.outward(axis, end))
            places.append(stone.side(axis, end).reshape(4, 3).mean(0))
    return np.array(ways), np.array(places)


def side_points(stone: Stone, axis: int, end: int, s: Field, t: Field) -> Field:
    q = stone.side(axis, end)
    s, t = s[..., None], t[..., None]
    return (q[0, 0] * (1 - s) + q[1, 0] * s) * (1 - t) + (q[0, 1] * (1 - s) + q[1, 1] * s) * t


def expose(stones: list[Stone], ground: Ground) -> None:
    lows = np.array([stone.corners.reshape(8, 3).min(0) for stone in stones])
    highs = np.array([stone.corners.reshape(8, 3).max(0) for stone in stones])
    walls = [planes(stone) for stone in stones]
    ways = np.array([way for way, _ in walls])
    offsets = np.einsum('ijk,ijk->ij', ways, np.array([place for _, place in walls]))
    marks = (np.arange(GRID) + 0.5) / GRID
    s, t = np.meshgrid(marks, marks, indexing='ij')
    for at, stone in enumerate(stones):
        low, high = lows[at] - 0.2, highs[at] + 0.2
        near = np.flatnonzero(np.all((highs > low) & (lows < high), axis=1))
        mirrored = high[1] > 0.0
        for axis in range(3):
            for end in range(2):
                points = side_points(stone, axis, end, s, t) + stone.outward(axis, end) * PROBE
                flipped = points[..., 1] > 0.0
                points = np.where(flipped[..., None] if mirrored else False, points * np.array([1.0, -1.0, 1.0]), points).reshape(-1, 3)
                floor = ground.height(points[:, 0], points[:, 1]) - np.where(points[:, 0] < 0.0, BURIED['hill'], BURIED['bay'])
                covered = points[:, 2] < floor
                others = near if mirrored else near[near != at]
                inside = np.all(np.einsum('ijk,pk->ipj', ways[others], points) < offsets[others][:, None, :] - 1e-4, axis=2)
                stone.open[axis, end] = ~(covered | inside.any(0)).reshape(GRID, GRID)


def line_core(stones: list[Stone], ground: Ground) -> list[Field]:
    strips: list[tuple[Field, tuple[bool, ...]]] = []
    for stone in stones:
        if not stone.kind.endswith('inner'):
            continue
        face, bare = stone.side(1, 0), tuple(bool(stone.open[axis, end].any()) for axis in (0, 2) for end in (0, 1))
        if strips and stone.kind == 'inner':
            before, ends = strips[-1]
            if np.allclose(before[1], face[0]) and ends[1:] == (False, *bare[2:]) and face[1, 0, 0] - before[0, 0, 0] < LINING['longest']:
                strips[-1] = (np.stack([before[0], face[1]]), (ends[0], *bare[1:]))
                continue
        strips.append((face, bare))
    panels: list[Field] = []
    for face, bare in strips:
        along, up = face[1] - face[0], face[:, 1] - face[:, 0]
        along, up = along / np.linalg.norm(along, axis=-1, keepdims=True), up / np.linalg.norm(up, axis=-1, keepdims=True)
        grow = [-LINING['inset'] if edge else LINING['grow'] for edge in bare]
        if abs(float(face[:, 0, 2].mean()) - DECK) < LINING['close']:
            grow[2] = LINING['sunk']
        if abs(float(face[:, 1, 2].mean()) - CHANNEL) < LINING['close']:
            grow[3] = LINING['sunk']
        panel = face.copy()
        panel[0] -= along * grow[0]
        panel[1] += along * grow[1]
        panel[:, 0] -= up * grow[2]
        panel[:, 1] += up * grow[3]
        panel[..., 1] += LINING['deep']
        if bool(np.any(panel[:, 1, 2] > ground.height(panel[:, 1, 0], panel[:, 1, 1]) - BURIED['hill'] - 0.3)):
            panels.append(panel)
    return panels


def build_ruin(ground: Ground) -> tuple[list[Stone], list[Span], list[Field]]:
    mason = Mason(ground)
    mason.lower()
    mason.upper()
    expose(mason.stones, ground)
    return [stone for stone in mason.stones if stone.open.any()], mason.holes, line_core(mason.stones, ground)


LOOSE_SIZES: tuple[tuple[float, float, float], ...] = ((1.5, 0.74, 0.62), (1.15, 0.86, 0.6), (0.92, 0.7, 0.58), (1.72, 0.66, 0.64), (0.68, 0.52, 0.46), (1.3, 0.95, 0.5), (0.5, 0.44, 0.36), (1.02, 0.6, 0.66))
LOOSE_AT = 300.0
LOOSE_STEP = 5.0


def build_loose() -> list[Stone]:
    rng = np.random.default_rng(SEED + 5)
    made: list[Stone] = []
    for at, (wide, deep, tall) in enumerate(LOOSE_SIZES):
        corners = np.empty((2, 2, 2, 3))
        taper = rng.uniform(0.88, 1.0, 4)
        for i in range(2):
            for j in range(2):
                for k in range(2):
                    share = taper[i * 2 + j] if k else 1.0
                    corners[i, j, k] = (LOOSE_AT + at * LOOSE_STEP + (i - 0.5) * wide * share, (j - 0.5) * deep * share, tall * k - tall * 0.16)
        tilt = rng.normal(0.0, 0.02, 2)
        stone = Stone(corners, 'loose', int(rng.integers(1, 1 << 30)), 0.0, 2.1, True, 0.85, (float(tilt[0]), float(tilt[1])))
        stone.open[:] = True
        made.append(stone)
    return made


@dataclass(frozen=True)
class Drop:
    which: int
    place: tuple[float, float, float]
    turn: tuple[float, float, float]
    size: float


DROPS: tuple[tuple[float, float, float, float, int, float], ...] = (
    (14.4, 23.5, -13.0, -3.4, 13, 0.0),
    (14.4, 24.0, 3.4, 13.0, 11, 0.0),
    (20.4, 29.5, -7.0, 7.0, 15, 0.0),
    (27.5, 39.0, -9.0, 9.0, 14, 0.0),
    (-34.5, -20.5, -11.0, -3.6, 11, 0.0),
    (-34.0, -21.0, 3.6, 9.0, 6, 0.0),
    (-23.6, -19.0, -7.4, -3.2, 4, 0.0),
    (9.6, 14.6, -2.3, 2.3, 8, DECK),
    (12.4, 14.4, -1.2, 1.2, 3, DECK + 0.45),
)
ROADSIDE = 13.55


def scatter(ground: Ground) -> list[Drop]:
    rng = np.random.default_rng(SEED + 9)
    drops: list[Drop] = []
    for low, high, back, front, count, level in DROPS:
        placed: list[tuple[float, float, float]] = []
        for _ in range(count * 30):
            if len(placed) >= count:
                break
            which = int(rng.integers(0, len(LOOSE_SIZES)))
            size = float(rng.uniform(0.72, 1.18))
            reach = LOOSE_SIZES[which][0] * size * 0.55
            x, y = float(rng.uniform(low, high)), float(rng.uniform(back, front))
            if abs(x) - reach < ROADSIDE and level == 0.0 or any(math.hypot(x - a, y - b) < (reach + c) * 0.72 for a, b, c in placed):
                continue
            placed.append((x, y, reach))
            floor = level if level > 0.0 else ground.at(x, y)
            lying = float(rng.choice([0.0, 0.0, math.pi / 2, math.pi]))
            spread = 0.12 if level > 0.0 else 0.34
            drops.append(Drop(which, (x, y, floor - (0.02 if level > 0.0 else float(rng.uniform(0.0, 0.2)))), (lying + float(rng.normal(0.0, spread)), float(rng.normal(0.0, spread)), float(rng.uniform(0.0, math.tau))), size))
    return drops
