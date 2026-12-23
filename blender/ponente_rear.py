from __future__ import annotations
from collections.abc import Callable
from typing import Protocol
import numpy as np
import ponente_kit as kit
import ponente_shape as shape

Piece = tuple[str, str, kit.Mesh]


class Roof(Protocol):
    def height(self, x: np.ndarray, back: np.ndarray) -> np.ndarray: ...

    def side(self, back: float, high: float) -> float: ...


SHELL_GRID = (330, 210)
DOOR_SEAM = np.array([(.09, .001), (.10, .010), (.12, .044), (.14, .065), (.16, .085), (.18, .105), (.20, .125), (.24, .159), (.28, .193), (.32, .227), (.36, .261), (.40, .294), (.44, .325), (.48, .354), (.52, .384), (.56, .412), (.60, .439), (.64, .466), (.68, .491), (.72, .515), (.76, .539), (.80, .561), (.84, .582), (.86, .591), (.92, .616)])
SEAM = dict(gap=.0045, fade=.34, edge=.0025, deep=.014)
BLADE = dict(keys=(.30, .62, .90, 1.36, 1.70, 2.00), share=(.842, .846, .852, .858, .850, .845))
DECK = dict(middle=1.80, bow=.13, half=.72, soft=.085)
HOLE_EDGE = dict(radius=.011, deep=.030)
POCKET = dict(front=2.050, back=2.300, half=.700, soft=.045, sink=.013)
ARCH = dict(radius=.392, high=.366, edge=.006, deep=.055)
WAIST = np.array([(-2.4, .20), (-1.0, .225), (-.4, .236), (.1, .246), (.5, .262), (.8, .292), (1.0, .322), (1.4, .350), (2.4, .350)])


def seam_at(high: np.ndarray) -> np.ndarray:
    return np.interp(high, DOOR_SEAM[:, 0], DOOR_SEAM[:, 1])


def crossing(points: np.ndarray, triangles: np.ndarray, back: float) -> np.ndarray:
    tri = points[triangles]
    side = tri[:, :, 1] - back
    hit = (side.min(1) < 0) & (side.max(1) > 0)
    rows = []
    for corners, d in zip(tri[hit], side[hit]):
        ends = []
        for k in range(3):
            a, b = d[k], d[(k + 1) % 3]
            if a * b < 0:
                share = a / (a - b)
                ends.append((corners[k] * (1 - share) + corners[(k + 1) % 3] * share)[[0, 2]])
        if len(ends) == 2:
            rows.append(ends)
    return np.array(rows)


def outer_at(points: np.ndarray, triangles: np.ndarray, back: float, high: float) -> float | None:
    rows = crossing(points, triangles, back)
    if not len(rows):
        return None
    a, b = rows[:, 0], rows[:, 1]
    hit = (a[:, 1] - high) * (b[:, 1] - high) < 0
    if not hit.any():
        return None
    share = (high - a[hit, 1]) / (b[hit, 1] - a[hit, 1])
    return float((a[hit, 0] + share * (b[hit, 0] - a[hit, 0])).max())


def shell_surface(donor: kit.Mesh | None) -> tuple[np.ndarray, np.ndarray]:
    grid, across = shape.shell_grid(*SHELL_GRID)
    if donor is None:
        return grid, across
    levels = np.linspace(.115, .84, 30)
    gaps = []
    for level in levels:
        back = float(seam_at(level))
        want = outer_at(donor[0], donor[2], back - .006, level)
        row = int(np.argmin(np.abs(grid[:, 48, 1] - back)))
        column = grid[row, :160]
        order = np.argsort(column[:, 2])
        have = float(np.interp(level, column[order, 2], column[order, 0]))
        gaps.append(0 if want is None else want - have)
    calm = kit.smoothed(np.array(gaps)[:, None], False, 2)[:, 0]
    late = grid[..., 1] - seam_at(grid[..., 2])
    shift = np.interp(grid[..., 2], levels, calm) * (1 - kit.ramp(0, SEAM['fade'], late))
    grid = grid.copy()
    grid[..., 0] += shift * (1 - kit.ramp(172, 204, np.arange(grid.shape[1])))
    print('seam gaps', np.round(calm, 4).tolist(), flush=True)
    return grid, across


def shell_fields(grid: np.ndarray, across: np.ndarray, roof: Roof | None) -> dict[str, np.ndarray]:
    run = np.concatenate([np.zeros((len(grid), 1)), np.cumsum(np.linalg.norm(np.diff(grid, axis=1), axis=2), axis=1)], axis=1)
    share = kit.spline(BLADE['keys'], BLADE['share'], np.clip(grid[:, 162, 1], BLADE['keys'][0], BLADE['keys'][-1]))
    start = np.array([np.interp(cut, across, row) for cut, row in zip(share, run)])
    past = run - start[:, None]
    x, y, z = grid[..., 0], grid[..., 1], grid[..., 2]
    ahead = DECK['middle'] - DECK['bow'] * (x / DECK['half']) ** 2 - y
    hole = -kit.within(-past, -ahead, DECK['soft'])
    if roof is not None:
        stands = np.where((y > 1.5) & (y < 2.04) & (x < .5), (roof.height(x, np.clip(y, .5, 2.12)) - z + .004) * 4, -1)
        hole = -kit.either(-hole, -stands, .09)
    arch = ARCH['radius'] - np.hypot(y - shape.HUB, z - ARCH['high'])
    seam = seam_at(z) + SEAM['gap'] - y
    waist = z - np.interp(y, WAIST[:, 0], WAIST[:, 1])
    pocket = kit.within(kit.within(POCKET['front'] - y, y - POCKET['back'], POCKET['soft']), np.where(z > .78, x - POCKET['half'], 1), POCKET['soft'])
    return dict(hole=hole, arch=arch, seam=seam, waist=waist, pocket=pocket)


def sinks(points: np.ndarray, normals: np.ndarray, side: np.ndarray) -> np.ndarray:
    x, y, z = points.T
    arch = np.abs(np.hypot(y - shape.HUB, z - ARCH['high']) - ARCH['radius'])
    waist = np.abs(z - np.interp(y, WAIST[:, 0], WAIST[:, 1]))
    seam = np.abs(seam_at(z) + SEAM['gap'] - y)
    kind = np.argmin(np.stack([arch, waist, seam, np.full(len(x), .009), np.where(z < .75, np.abs(side), 1)], 1), 1)
    ways = np.array([(-ARCH['deep'], 0, 0), (-.012, 0, 0), (-SEAM['deep'], -.002, 0), (0, 0, 0), (-.060, .012, 0)])[kind]
    ways = np.where((kind == 3)[:, None], np.where((z > .6)[:, None], np.array([0, 0, -HOLE_EDGE['deep']]), np.array([-.012, 0, 0])), ways)
    return kit.smoothed(ways, False, 4)


def shell(donor: kit.Mesh | None, roof: Roof | None, opening: Callable[[np.ndarray, np.ndarray], np.ndarray]) -> tuple[list[Piece], dict[str, np.ndarray]]:
    grid, across = shell_surface(donor)
    fields = shell_fields(grid, across, roof)
    skin = kit.draped(grid, lambda p: np.stack([p[:, 0], p[:, 1] * .3, p[:, 2] - .3], 1))
    flat = {name: field.reshape(-1) for name, field in fields.items()}
    side = np.where(skin[0][:, 2] < .75, opening(skin[0][:, 1], skin[0][:, 2]), -1)
    side = np.where(np.arange(len(side)) % grid.shape[1] < 160, side, -1)
    keep = np.maximum(np.maximum(np.maximum(flat['hole'], flat['arch']), flat['seam']), side)
    pieces: list[Piece] = []
    brinks: list[tuple[np.ndarray, np.ndarray, bool]] = []
    split = {'Paint': np.maximum(np.maximum(keep, -flat['waist']), -flat['pocket']), 'Accent': np.maximum(keep, flat['waist'] + .003)}
    for material, field in split.items():
        mesh, loops = kit.trimmed(skin, field)
        pieces.append(('ShellSkin', material, mesh))
        for edge in loops:
            line = edge[0]
            inner = line[:, 1].min() > POCKET['front'] - .02 and line[:, 2].min() > .78
            pieces.append(('ShellEdge', material, kit.rim(edge, .0035 if inner else .005, POCKET['sink'] if inner else (lambda p, n: sinks(p, n, opening(p[:, 1], p[:, 2]))), 3, tongue=material == 'Paint')))
            if material == 'Paint' and not inner:
                brinks.append(edge)
    sunk = kit.draped(grid - np.array([0, 0, POCKET['sink']]), (0, 0, 1))
    pieces.append(('Pocket', 'Accent', kit.trimmed(sunk, np.maximum(flat['pocket'] - .006, flat['hole'] - .006))[0]))
    return pieces, dict(grid=grid, across=across, normals=skin[1], brinks=brinks)
