from __future__ import annotations

import json
import math
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np

SPEC = json.loads(Path(__file__).with_name('helicopter.json').read_text())
STATIONS = 240
TURNS = 181


class Curve:
    def __init__(self, xs: Sequence[float], ys: Sequence[float]) -> None:
        x, y = np.asarray(xs, dtype=float), np.asarray(ys, dtype=float)
        step, count = np.diff(x), len(x)
        system, right = np.eye(count), np.zeros(count)
        for i in range(1, count - 1):
            system[i, i - 1: i + 2] = step[i - 1], 2 * (step[i - 1] + step[i]), step[i]
            right[i] = 3 * ((y[i + 1] - y[i]) / step[i] - (y[i] - y[i - 1]) / step[i - 1])
        bend = np.linalg.solve(system, right)
        self.x, self.y, self.c = x, y, bend
        self.b = np.diff(y) / step - step * (bend[1:] + 2 * bend[:-1]) / 3
        self.d = np.diff(bend) / (3 * step)

    def __call__(self, at: float) -> float:
        i = int(np.clip(np.searchsorted(self.x, at) - 1, 0, len(self.x) - 2))
        t = at - self.x[i]
        return float(self.y[i] + t * (self.b[i] + t * (self.c[i] + t * self.d[i])))


@dataclass(frozen=True)
class Section:
    half: float
    top: float
    low: float
    mid: float
    upper: float
    lower: float


class Pod:
    def __init__(self, group: dict, nose: float) -> None:
        rows = np.array(group['rows'], dtype=float)
        depth = np.sqrt(np.maximum(0, nose - rows[:, 0]))
        self.nose, self.end = nose, float(rows[-1, 0])
        self.curves = [Curve(depth, rows[:, i]) for i in range(1, 7)]
        self.stops = np.linspace(self.end, nose - 0.01, STATIONS)
        self.middles = np.array([self.at(float(z)).mid for z in self.stops])

    def at(self, z: float, inset: float = 0.0) -> Section:
        depth = math.sqrt(max(1e-6, self.nose - z - inset))
        half, top, low, mid, upper, lower = (curve(depth) for curve in self.curves)
        return Section(max(0.002, half - inset), max(mid + 0.002, top - inset), min(mid - 0.002, low + inset), mid, upper, lower)

    def side(self, y: float, z: float) -> float:
        s = self.at(z)
        rise, power = (abs(y - s.mid) / (s.top - s.mid), s.upper) if y >= s.mid else (abs(y - s.mid) / (s.mid - s.low), s.lower)
        return s.half * max(0.0, 1 - min(1.0, rise) ** power) ** (1 / power)

    def under(self, x: float, z: float) -> float:
        s = self.at(z)
        return s.mid - (s.mid - s.low) * max(0.0, 1 - min(1.0, abs(x) / s.half) ** s.lower) ** (1 / s.lower)

    def over(self, x: float, z: float) -> float:
        s = self.at(z)
        return s.mid + (s.top - s.mid) * max(0.0, 1 - min(1.0, abs(x) / s.half) ** s.upper) ** (1 / s.upper)

    def front(self, x: float, y: float) -> float:
        inside, outside = 0.0, self.nose - 1e-4
        for _ in range(40):
            z = (inside + outside) / 2
            s = self.at(z)
            held = s.low < y < s.top and self.side(y, z) > abs(x)
            inside, outside = (z, outside) if held else (inside, z)
        return inside

    def unrolled(self, points: np.ndarray, side: np.ndarray) -> np.ndarray:
        depths = np.linspace(0.0, math.sqrt(self.nose - self.end), STATIONS)
        sections = [self.at(self.nose - depth * depth) for depth in depths]
        table = np.array([[s.half, s.top - s.mid, s.mid - s.low, s.mid, s.upper, s.lower] for s in sections])
        turns = np.linspace(0, math.pi / 2, TURNS)
        high, low = [], []
        for s in sections:
            for reach, power, rows in ((s.top - s.mid, s.upper, high), (s.mid - s.low, s.lower, low)):
                x, y = s.half * np.cos(turns) ** (2 / power), reach * np.sin(turns) ** (2 / power)
                rows.append(np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(x), np.diff(y)))]))
        z = self.nose - depths * depths
        run = np.concatenate([[0.0], np.cumsum(np.sqrt(np.diff(z) ** 2 + np.diff(table[:, 0]) ** 2 + np.diff(table[:, 3]) ** 2))])
        place = np.sqrt(np.clip(self.nose - points[:, 2], 0, self.nose - self.end)) / depths[-1] * (STATIONS - 1)
        row = np.minimum(place.astype(int), STATIONS - 2)
        share = place - row
        here = table[row] * (1 - share[:, None]) + table[row + 1] * share[:, None]
        across, rise = points[:, 0] * side, points[:, 1] - here[:, 3]
        above = rise >= 0
        power = np.where(above, here[:, 4], here[:, 5])
        reach = np.where(above, here[:, 1], here[:, 2])
        level = np.clip(np.abs(rise) / np.maximum(reach, 1e-6), 0, 2) ** (power / 2)
        wide = np.clip(np.abs(across) / np.maximum(here[:, 0], 1e-6), 0, 2) ** (power / 2)
        turn = np.arctan2(level, wide) / (math.pi / 2) * (TURNS - 1)
        column = np.minimum(turn.astype(int), TURNS - 2)
        part = turn - column
        arcs = np.where(above[:, None, None], np.stack([np.array(high)[row], np.array(high)[row + 1]], axis=1), np.stack([np.array(low)[row], np.array(low)[row + 1]], axis=1))
        count = np.arange(len(points))
        near = arcs[count, 0, column] * (1 - part) + arcs[count, 0, column + 1] * part
        far = arcs[count, 1, column] * (1 - part) + arcs[count, 1, column + 1] * part
        long = near * (1 - share) + far * share
        full = arcs[:, 0, -1] * (1 - share) + arcs[:, 1, -1] * share
        long = np.where(across < 0, 2 * full - long, long)
        return np.stack([run[row] * (1 - share) + run[row + 1] * share, np.where(above, long, -long)], axis=1)


POD = Pod(SPEC['body'], SPEC['nose'])
COWL = Pod(SPEC['cowl'], SPEC['cowl']['nose'])
