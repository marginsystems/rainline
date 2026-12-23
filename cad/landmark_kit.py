from __future__ import annotations

import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

Point = tuple[float, float, float]
Flat = tuple[float, float]


@dataclass
class Part:
    group: str
    paint: str
    solid: Any
    smooth: bool = False
    label: str = ""


@dataclass
class Bar:
    group: str
    paint: str
    start: Point
    end: Point
    size: Flat
    round: bool = False
    up: Point = (0.0, 1.0, 0.0)
    slim: bool = True


@dataclass
class Assembly:
    name: str
    parts: list[Part] = field(default_factory=list)
    bars: list[Bar] = field(default_factory=list)

    def groups(self) -> list[str]:
        return sorted({part.group for part in self.parts} | {bar.group for bar in self.bars})


def polar(radius: float, angle: float, rise: float = 0.0) -> Point:
    return (radius * math.cos(angle), rise, radius * math.sin(angle))


def lerp(a: float, b: float, share: float) -> float:
    return a + (b - a) * share


class Builder:
    def __init__(self, name: str, group: str = "station") -> None:
        self.made = Assembly(name)
        self.group = group

    def solid(self, paint: str, shape: Any, label: str = "", smooth: bool = False) -> None:
        self.made.parts.append(Part(self.group, paint, shape, smooth, label))

    def bar(self, paint: str, start: Point, end: Point, wide: float, tall: float | None = None, round_: bool = False, up: Point = (0.0, 1.0, 0.0), slim: bool = True) -> None:
        self.made.bars.append(Bar(self.group, paint, start, end, (wide, tall if tall is not None else wide), round_, up, slim))

    def rail(self, spots: list[Point], tall: float, every: float, closed: bool = False, bars: tuple[float, ...] = (0.5, 1.0), thick: float = 0.07) -> None:
        legs = list(zip(spots, spots[1:] + ([spots[0]] if closed else [])))[: None if closed else len(spots) - 1]
        for a, b in legs:
            long = math.dist(a, b)
            count = max(1, round(long / every))
            for i in range(count):
                share = i / count
                at = (lerp(a[0], b[0], share), lerp(a[1], b[1], share), lerp(a[2], b[2], share))
                self.bar("steel", at, (at[0], at[1] + tall, at[2]), thick)
            for level in bars:
                self.bar("steel", (a[0], a[1] + tall * level, a[2]), (b[0], b[1] + tall * level, b[2]), thick * 0.8)

    def ladder(self, low: Point, high: Point, side: Point, wide: float = 0.62, every: float = 0.6) -> None:
        half = (side[0] * wide / 2, side[1] * wide / 2, side[2] * wide / 2)
        for way in (-1, 1):
            self.bar("steel", (low[0] + half[0] * way, low[1] + half[1] * way, low[2] + half[2] * way), (high[0] + half[0] * way, high[1] + half[1] * way, high[2] + half[2] * way), 0.08)
        count = max(2, round(math.dist(low, high) / every))
        for i in range(1, count):
            share = i / count
            at = (lerp(low[0], high[0], share), lerp(low[1], high[1], share), lerp(low[2], high[2], share))
            self.bar("steel", (at[0] - half[0], at[1] - half[1], at[2] - half[2]), (at[0] + half[0], at[1] + half[1], at[2] + half[2]), 0.05)


def save_report(folder: Path, name: str, report: dict[str, Any]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / f"{name}-report.json").write_text(json.dumps(report, indent=1))
    print(json.dumps(report, indent=1))
