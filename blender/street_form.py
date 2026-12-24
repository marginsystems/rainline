from __future__ import annotations
from dataclasses import dataclass
import numpy as np
from street_kernel import Array, Spline, bump, crest, joined, ramp, rounded

FLARE = (-.4, -.1)
SWEEP = dict(screen=(-.35, .25), rear=(-.55, -1.15))
CABIN = .16
MIDDLE = 1e-8
MEET = dict(near=(.02, .16), least=.0015)
ENDS = 9


@dataclass(frozen=True)
class Line:
    at: Spline
    size: Spline
    above: float
    below: float
    soft: float = .006


@dataclass(frozen=True)
class Flare:
    size: float
    reach: float
    lip: float = .020


@dataclass(frozen=True)
class Wheelbase:
    front: float
    rear: float
    radius: float
    arch: float
    tyre: float
    face: float
    outer: float = 0

    @property
    def rolling(self) -> float:
        return self.outer or self.radius

    @property
    def lift(self) -> float:
        return self.rolling - self.radius


@dataclass(frozen=True)
class Spoiler:
    end: float
    sweep: float
    half: float
    thick: float = .018
    grow: float = .20
    corner: float = .012
    side: float = .07
    blend: float = .018


@dataclass(frozen=True)
class Form:
    base: Wheelbase
    waist: Spline
    widest: float
    over: float
    under: float
    scoop: tuple[float, float, float, tuple[float, float, float, float]]
    flares: tuple[Flare, Flare]
    hood: Spline
    hood_crown: float
    roof: Spline
    roof_crown: float
    screen_sweep: float
    rear_sweep: float
    cabin: Spline
    belt: float
    lean: tuple[float, float]
    tail: Spline
    tail_sweep: tuple[float, float]
    nose: Spline
    nose_sweep: tuple[float, float]
    corner_front: Spline
    corner_rear: Spline
    shoulder: Spline
    roof_edge: Spline
    blend: Spline
    foot: Spline
    side_lines: tuple[Line, ...] = ()
    hood_lines: tuple[Line, ...] = ()
    tail_lines: tuple[Line, ...] = ()
    nose_lines: tuple[Line, ...] = ()
    spoiler: Spoiler | None = None

    def flank(self, y: Array, z: Array) -> tuple[Array, Array]:
        lift = y - self.widest
        bow = np.where(lift > 0, self.over, self.under)
        half, along = self.waist.steep(z)
        half = half - bow * lift ** 2
        size, middle, wide, reach = self.scoop
        half = half - size * bump(z, *reach) * np.exp(-((y - middle) / wide) ** 2)
        for line in self.side_lines:
            half = half + line.size(z) * crest(y - line.at(z), line.above, line.below, line.soft)
        for axle, flare in zip((self.base.front, self.base.rear), self.flares):
            away = np.hypot(y - self.base.radius, z - axle) - self.base.arch
            half = half + flare.size * (1 - ramp(flare.lip, flare.reach, away)) * ramp(*FLARE, away)
        return half, np.sqrt(1 + along ** 2 + (2 * bow * lift) ** 2)

    def deck(self, x: Array, z: Array) -> tuple[Array, Array]:
        high, along = self.hood.steep(z)
        high = high - self.hood_crown * x ** 2
        for line in self.hood_lines:
            high = high + line.size(z) * crest(line.at(z) - x, line.above, line.below, line.soft)
        return high, np.sqrt(1 + along ** 2 + (2 * self.hood_crown * x) ** 2)

    def top(self, x: Array, z: Array) -> tuple[Array, Array]:
        sweep = self.screen_sweep * ramp(*SWEEP['screen'], z) - self.rear_sweep * ramp(*SWEEP['rear'], z)
        high, along = self.roof.steep(z + sweep * x ** 2)
        return high - self.roof_crown * x ** 2, np.sqrt(1 + along ** 2 + (2 * x * (along * sweep - self.roof_crown)) ** 2)

    def house(self, y: Array, z: Array) -> tuple[Array, Array]:
        lift = y - self.belt
        half, along = self.cabin.steep(z)
        return half - self.lean[0] * lift - self.lean[1] * np.maximum(lift, 0) ** 2, np.sqrt(1 + along ** 2 + (self.lean[0] + 2 * self.lean[1] * np.maximum(lift, 0)) ** 2)

    def back(self, x: Array, y: Array) -> tuple[Array, Array]:
        reach, along = self.tail.steep(y)
        for line in self.tail_lines:
            reach = reach - line.size(x) * crest(y - line.at(x), line.above, line.below, line.soft)
        return reach + self.tail_sweep[0] * x ** 2 + self.tail_sweep[1] * x ** 4, np.sqrt(1 + along ** 2 + (2 * self.tail_sweep[0] * x + 4 * self.tail_sweep[1] * x ** 3) ** 2)

    def snout(self, x: Array, y: Array) -> tuple[Array, Array]:
        reach, along = self.nose.steep(y)
        for line in self.nose_lines:
            reach = reach + line.size(x) * crest(y - line.at(x), line.above, line.below, line.soft)
        return reach - self.nose_sweep[0] * x ** 2 - self.nose_sweep[1] * x ** 4, np.sqrt(1 + along ** 2 + (2 * self.nose_sweep[0] * x + 4 * self.nose_sweep[1] * x ** 3) ** 2)

    def lower(self, x: Array, y: Array, z: Array) -> Array:
        wide, wide_slope = self.flank(y, z)
        high, high_slope = self.deck(x, z)
        rear, rear_slope = self.back(x, y)
        ahead, ahead_slope = self.snout(x, y)
        side = (wide - x) / wide_slope
        corner = rounded(rounded(side, (z - rear) / rear_slope, self.corner_rear(y)), (ahead - z) / ahead_slope, self.corner_front(y))
        return rounded(corner, (high - y) / high_slope, self.shoulder(z))

    def upper(self, x: Array, y: Array, z: Array) -> Array:
        wide, wide_slope = self.house(y, z)
        high, high_slope = self.top(x, z)
        rear, rear_slope = self.back(x, y)
        shell = rounded((wide - x) / wide_slope, (z - rear) / rear_slope, self.corner_rear(y))
        shell = rounded(shell, (high - y) / high_slope, self.roof_edge(z))
        return np.minimum(shell, y - self.belt + CABIN)

    def __call__(self, points: Array) -> Array:
        x, y, z = np.sqrt(points[:, 0] ** 2 + MIDDLE), points[:, 1], points[:, 2]
        away = ramp(*MEET['near'], z - self.back(x, y)[0])
        value = joined(self.lower(x, y, z), self.upper(x, y, z), MEET['least'] + self.blend(z) * away)
        return value if self.spoiler is None else self.winged(self.spoiler, value, x, y, z)

    def winged(self, plan: Spoiler, value: Array, x: Array, y: Array, z: Array) -> Array:
        high = self.top(x, z)[0]
        end = z - plan.end - plan.sweep * x ** 2
        blade = rounded(rounded(high - y, y - high + plan.thick + plan.grow * np.maximum(end, 0), plan.corner), end, plan.corner)
        return np.where(z < self.base.rear, joined(value, rounded(blade, plan.half - x, plan.side), plan.blend), value)


def level(value: float) -> Spline:
    return Spline([(-ENDS, value), (ENDS, value)])
