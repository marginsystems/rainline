from __future__ import annotations

from dataclasses import dataclass, field

Side = str


@dataclass(frozen=True)
class Volume:
    x: tuple[float, float]
    z: tuple[float, float]
    storeys: float
    roof: str
    columns: dict[Side, tuple[float, ...]] = field(default_factory=dict)
    start: int = 0
    pitch: float = 16.5
    over: float = 0.42
    parapet: float = 0.95
    raised: float = 0.0


@dataclass(frozen=True)
class Balcony:
    volume: int
    side: Side
    storey: int
    column: int
    width: float
    depth: float = 0.85


@dataclass(frozen=True)
class Portal:
    volume: int
    side: Side
    at: float
    kind: str
    width: float
    height: float
    storey: int = 0


@dataclass(frozen=True)
class Chimney:
    x: float
    z: float
    top: float
    size: float = 0.55
    tiled: bool = True


@dataclass(frozen=True)
class Stairs:
    volume: int
    side: Side
    start: float
    storeys: int = 1
    width: float = 1.1


@dataclass(frozen=True)
class Plan:
    volumes: tuple[Volume, ...]
    seed: int
    roof: str
    stone: bool = False
    surround: bool = False
    courses: tuple[int, ...] = ()
    course_strip: str = 'pale'
    shutters: int = 0
    frame: str = 'frame-white'
    skip: float = 0.12
    balconies: tuple[Balcony, ...] = ()
    portals: tuple[Portal, ...] = ()
    chimneys: tuple[Chimney, ...] = ()
    stairs: tuple[Stairs, ...] = ()
    pergola: int = -1
    laundry: int = -1
    pipes: tuple[tuple[int, Side, float], ...] = ()
    awnings: tuple[tuple[int, Side, float, float, int], ...] = ()
    lines: tuple[tuple[int, Side, float, int, float], ...] = ()
    antenna: tuple[tuple[float, float, float], ...] = ()
    church: bool = False


PLANS: tuple[Plan, ...] = (
    Plan(
        (Volume((-3.3, 3.3), (-4.3, 4.3), 5, 'gable-z', {'+z': (0.28, 0.72), '-z': (0.3, 0.7), '+x': (0.22, 0.52, 0.84), '-x': (0.3, 0.74)}),),
        1001, 'tile', stone=True, shutters=0, lines=((0, '+z', 0.72, 2, 2.3), (0, '-x', 0.52, 3, 2.6)), balconies=(Balcony(0, '+z', 3, 0, 1.7),), portals=(Portal(0, '+z', 0.72, 'door-0', 1.05, 2.3),),
        chimneys=(Chimney(1.6, -1.9, 1.5),), pipes=((0, '+x', 0.03),),
    ),
    Plan(
        (Volume((-6.3, 6.3), (-4.4, 4.4), 3, 'hip', {'+z': (0.10, 0.29, 0.53, 0.70, 0.90), '-z': (0.15, 0.42, 0.8), '+x': (0.28, 0.72), '-x': (0.34, 0.7)}),),
        1002, 'tile', surround=True, awnings=((0, '+z', 0.29, 2.3, 5),), courses=(1, 2), shutters=2, balconies=(Balcony(0, '+z', 1, 2, 2.9),),
        portals=(Portal(0, '+z', 0.53, 'portal-0', 1.9, 2.75), Portal(0, '+z', 0.10, 'door-3', 1.0, 2.2)),
        chimneys=(Chimney(-3.1, 1.0, 1.35), Chimney(2.6, -1.6, 1.25, 0.7)), pipes=((0, '+z', 0.985),),
    ),
    Plan(
        (
            Volume((-4.0, 4.0), (-4.2, 4.2), 4, 'flat', {'+z': (0.18, 0.47, 0.80), '-z': (0.25, 0.7), '+x': (0.3, 0.68), '-x': (0.24, 0.8)}),
            Volume((-3.2, 0.4), (-3.9, -0.6), 5, 'gable-x', {'+z': (0.68,), '+x': (0.5,)}, start=4, over=0.3, raised=-0.35),
        ),
        1003, 'flat', awnings=((0, '+z', 0.325, 3.5, 5),), lines=((0, '+z', 0.80, 3, 2.0),), courses=(4,), shutters=1, portals=(Portal(0, '+z', 0.80, 'portal-2', 2.0, 2.4), Portal(1, '+z', 0.24, 'door-1', 0.9, 2.1, 4)),
        laundry=0, balconies=(Balcony(0, '+z', 2, 1, 2.0),), pipes=((0, '-x', 0.96),), antenna=((-2.9, -3.0, 2.6),),
    ),
    Plan(
        (
            Volume((-5.2, 1.6), (-4.6, 4.2), 4, 'gable-x', {'+z': (0.2, 0.52, 0.82), '-z': (0.3, 0.7), '-x': (0.3, 0.75), '+x': (0.3, 0.72)}),
            Volume((1.6, 5.4), (-2.4, 3.6), 2, 'shed+x', {'+z': (0.52,), '+x': (0.3, 0.74), '-z': (0.5,)}, over=0.35),
        ),
        1004, 'tile', lines=((0, '+z', 0.67, 3, 3.0),), awnings=((1, '+z', 0.52, 2.0, 6),), stone=True, shutters=3, frame='frame-brown', portals=(Portal(0, '+z', 0.52, 'portal-1', 1.7, 2.6),), chimneys=(Chimney(-3.6, -1.6, 1.4), Chimney(0.7, 1.4, 1.2, 0.45)),
        balconies=(Balcony(0, '+z', 2, 0, 1.6),), pipes=((0, '+z', 0.97),),
    ),
    Plan(
        (Volume((-3.05, 3.05), (-3.1, 3.1), 5, 'hip', {'+z': (0.31, 0.73), '-z': (0.5,), '+x': (0.34, 0.75), '-x': (0.5,)}, over=0.48),),
        1005, 'tile', lines=((0, '+z', 0.52, 3, 3.2),), surround=True, courses=(4,), shutters=3, portals=(Portal(0, '+z', 0.31, 'door-2', 1.0, 2.25),), chimneys=(Chimney(-1.4, -1.0, 1.1, 0.5),), pipes=((0, '-x', 0.05),),
    ),
    Plan(
        (Volume((-6.5, 6.5), (-3.9, 3.9), 4, 'gable-x', {'+z': (0.085, 0.25, 0.44, 0.66, 0.88), '-z': (0.2, 0.5, 0.78), '+x': (0.32, 0.72), '-x': (0.4,)}, over=0.5),),
        1006, 'tile', courses=(1, 3), shutters=0, skip=0.08, balconies=(Balcony(0, '+z', 2, 1, 1.7), Balcony(0, '+z', 2, 3, 1.7)),
        portals=(Portal(0, '+z', 0.25, 'portal-1', 2.0, 2.7), Portal(0, '+z', 0.66, 'portal-2', 2.2, 2.4), Portal(0, '+z', 0.88, 'door-1', 1.0, 2.2)),
        chimneys=(Chimney(-4.4, 1.3, 1.2), Chimney(0.6, -1.2, 1.3), Chimney(4.7, 1.0, 1.15, 0.45)), pipes=((0, '+z', 0.345),), awnings=((0, '+z', 0.44, 2.2, 5),),
    ),
    Plan(
        (
            Volume((-4.8, 1.0), (-4.0, 3.2), 3, 'flat', {'+z': (0.24, 0.74), '-z': (0.4, 0.8), '-x': (0.3, 0.74), '+x': (0.4,)}),
            Volume((1.0, 4.8), (-4.0, 4.0), 2, 'flat', {'+z': (0.5,), '+x': (0.24, 0.6), '-z': (0.5,)}, parapet=0.9),
        ),
        1007, 'flat', stone=True, shutters=2, pergola=1, portals=(Portal(0, '+z', 0.24, 'arch-1', 1.9, 2.7), Portal(1, '+z', 0.5, 'arch-0', 2.3, 2.7), Portal(0, '+x', 0.6, 'door-3', 0.95, 2.1, 2)),
        chimneys=(Chimney(-3.6, -2.6, 1.4, 0.6, False),), balconies=(Balcony(0, '+z', 2, 1, 1.8),), pipes=((0, '+z', 0.965),),
    ),
    Plan(
        (
            Volume((-5.6, 0.0), (-4.4, 4.0), 5, 'gable-z', {'+z': (0.27, 0.71), '-z': (0.3, 0.7), '-x': (0.26, 0.7), '+x': (0.3, 0.7)}),
            Volume((0.0, 5.2), (-4.0, 4.5), 4, 'gable-z', {'+z': (0.30, 0.74), '-z': (0.5,), '+x': (0.3, 0.68)}),
        ),
        1008, 'tile', skip=0.22, lines=((1, '+z', 0.52, 2, 2.8),), shutters=3, portals=(Portal(0, '+z', 0.27, 'door-1', 1.0, 2.2), Portal(1, '+z', 0.74, 'arch-0', 1.7, 2.6)), chimneys=(Chimney(-4.0, 1.6, 1.4), Chimney(3.4, -1.0, 1.3)),
        balconies=(Balcony(0, '+z', 2, 1, 1.5),), pipes=((0, '+z', 0.96),),
    ),
    Plan(
        (
            Volume((-6.2, 2.4), (-5.4, 5.0), 3, 'gable-z', {'-z': (0.5,)}, over=0.45, raised=-0.4),
            Volume((2.4, 5.8), (1.2, 4.6), 5, 'dome', {}, raised=0.9),
        ),
        1009, 'tile', surround=True, shutters=2, church=True, portals=(Portal(0, '+z', 0.5, 'arch-1', 1.9, 3.3),),
    ),
    Plan(
        (Volume((-3.2, 3.2), (-3.6, 3.6), 5, 'flat', {'+z': (0.28, 0.74), '-z': (0.5,), '+x': (0.28, 0.7), '-x': (0.5,)}, parapet=0.85),),
        1010, 'flat', lines=((0, '+z', 0.74, 3, 2.0),), courses=(5,), course_strip='stone', shutters=2, balconies=(Balcony(0, '+z', 1, 0, 1.6), Balcony(0, '+z', 3, 0, 1.6)),
        portals=(Portal(0, '+z', 0.74, 'door-0', 1.0, 2.25),), chimneys=(Chimney(2.2, -2.4, 1.6, 0.5, False),), antenna=((-2.0, -2.2, 2.4), (1.2, -2.9, 1.9)), pipes=((0, '+x', 0.95),),
    ),
    Plan(
        (Volume((-5.2, 4.1), (-4.3, 4.3), 4, 'hip', {'+z': (0.13, 0.38, 0.63, 0.87), '-z': (0.24, 0.72), '+x': (0.24, 0.80), '-x': (0.5,)}, over=0.5),),
        1011, 'tile', stone=True, surround=True, shutters=0, stairs=(Stairs(0, '+x', 0.55),),
        portals=(Portal(0, '+z', 0.13, 'arch-0', 1.8, 2.7), Portal(0, '+z', 0.38, 'arch-1', 1.8, 2.7), Portal(0, '+z', 0.63, 'arch-2', 1.8, 2.7)),
        chimneys=(Chimney(-2.6, 0.8, 1.2), Chimney(1.7, -1.8, 1.3, 0.65)), balconies=(Balcony(0, '+z', 2, 3, 1.6),),
    ),
    Plan(
        (
            Volume((-6.0, -1.2), (-4.8, 2.6), 5, 'flat', {'+z': (0.3, 0.73), '-z': (0.5,), '-x': (0.26, 0.72), '+x': (0.4,)}, parapet=0.9),
            Volume((-1.2, 3.0), (-4.8, 3.6), 4, 'flat', {'+z': (0.5,), '-z': (0.3, 0.7), '+x': (0.4,)}, parapet=0.9),
            Volume((3.0, 6.0), (-3.6, 4.8), 2, 'flat', {'+z': (0.5,), '+x': (0.24, 0.52, 0.8), '-z': (0.5,)}, parapet=0.85),
        ),
        1012, 'flat', stone=True, shutters=3, portals=(Portal(0, '+z', 0.3, 'door-2', 1.0, 2.2), Portal(1, '+z', 0.5, 'arch-2', 2.1, 2.6), Portal(2, '+z', 0.5, 'door-3', 1.0, 2.2), Portal(1, '+x', 0.62, 'door-1', 0.95, 2.1, 2)),
        laundry=2, chimneys=(Chimney(-4.6, -3.4, 1.5, 0.55, False), Chimney(2.0, -3.6, 1.3, 0.5, False)), balconies=(Balcony(1, '+z', 2, 0, 2.2),), antenna=((-2.2, -3.6, 2.5),),
    ),
    Plan(
        (Volume((-4.3, 3.1), (-3.6, 3.6), 3, 'gable-x', {'+z': (0.2, 0.52, 0.84), '-z': (0.3, 0.72), '+x': (0.78,), '-x': (0.34, 0.7)}, over=0.4),),
        1013, 'tile', lines=((0, '+z', 0.84, 2, 1.9),), stone=True, shutters=2, frame='frame-brown', stairs=(Stairs(0, '+x', 0.62),), portals=(Portal(0, '+z', 0.52, 'arch-0', 2.0, 2.6),), chimneys=(Chimney(-2.6, -1.2, 1.3, 0.7),),
        balconies=(Balcony(0, '+z', 1, 0, 1.5),),
    ),
    Plan(
        (Volume((-5.0, 5.0), (-4.1, 4.1), 4, 'flat', {'+z': (0.13, 0.38, 0.63, 0.87), '-z': (0.2, 0.5, 0.8), '+x': (0.3, 0.7), '-x': (0.34, 0.74)}, parapet=0.8),),
        1014, 'flat', surround=True, courses=(1, 3, 4), shutters=1, portals=(
            Portal(0, '+z', 0.13, 'loggia', 1.7, 1.85, 3), Portal(0, '+z', 0.38, 'loggia', 1.7, 1.85, 3), Portal(0, '+z', 0.63, 'loggia', 1.7, 1.85, 3), Portal(0, '+z', 0.87, 'loggia', 1.7, 1.85, 3),
            Portal(0, '+z', 0.38, 'portal-0', 1.9, 2.7), Portal(0, '+z', 0.87, 'door-1', 1.0, 2.2),
        ),
        balconies=(Balcony(0, '+z', 1, 1, 2.6),), chimneys=(Chimney(3.6, -2.8, 1.5, 0.6, False),), pipes=((0, '+z', 0.985),), awnings=((0, '+z', 0.63, 2.3, 6),),
    ),
    Plan(
        (
            Volume((-4.4, 4.4), (-4.3, 4.3), 4, 'gable-x', {'+z': (0.15, 0.42, 0.68, 0.88), '-z': (0.25, 0.7), '+x': (0.26, 0.74), '-x': (0.3, 0.7)}),
            Volume((-1.3, 1.7), (-1.5, 1.7), 5, 'hip', {'+z': (0.5,), '-z': (0.5,), '+x': (0.5,), '-x': (0.5,)}, start=4, over=0.32, raised=0.55),
        ),
        1015, 'tile', lines=((0, '+z', 0.15, 2, 1.9),), awnings=((0, '+z', 0.68, 1.9, 3),), shutters=1, courses=(1,), portals=(Portal(0, '+z', 0.42, 'portal-1', 1.9, 2.7), Portal(0, '+z', 0.88, 'door-3', 1.0, 2.2)), chimneys=(Chimney(-3.2, 1.4, 1.2), Chimney(3.3, -1.3, 1.3)),
        balconies=(Balcony(0, '+z', 2, 1, 1.7), Balcony(0, '+z', 3, 2, 1.5)), pipes=((0, '+z', 0.02),),
    ),
    Plan(
        (
            Volume((-3.6, 3.6), (-5.0, 5.0), 2, 'flat', {'+z': (0.24, 0.76), '-z': (0.3, 0.7), '+x': (0.2, 0.5, 0.8), '-x': (0.24, 0.66)}),
            Volume((-3.6, 1.0), (-5.0, -0.8), 3, 'flat', {'+z': (0.72,), '+x': (0.5,), '-z': (0.5,), '-x': (0.5,)}, start=2, parapet=0.6),
        ),
        1016, 'flat', stone=True, shutters=1, laundry=0, pergola=0, portals=(Portal(0, '+z', 0.24, 'arch-1', 2.0, 2.65), Portal(1, '+z', 0.26, 'door-2', 0.95, 2.1, 2)),
        chimneys=(Chimney(-2.7, -4.0, 1.5, 0.6, False),), awnings=((0, '+z', 0.76, 2.0, 3),), antenna=((0.2, -4.2, 2.2),),
    ),
)
