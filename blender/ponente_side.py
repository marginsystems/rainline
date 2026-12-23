from __future__ import annotations
from collections.abc import Callable
from math import cos, pi, sin
import numpy as np
import ponente_kit as kit
from ponente_rear import Piece, seam_at

INTAKE = dict(low=.350, high=.640, soft=.016, start=.004, levels=(.350, .400, .470, .550, .610, .640), wide=(.062, .118, .142, .118, .070, .044))
RAMP = dict(rows=9, long=.30, deep=.150, power=1.5, sunk=.006, over=.030)
VANE = dict(levels=(.448, .545), thick=.0075, front=.020, back=.055, clear=.010)
BACKING = dict(x=.790, front=.42, back=.955, low=.24, high=.74)
HANDLE = dict(at=(.360, .694), half=(.074, .0115), soft=.0095, lean=.02)
FUEL = dict(at=(.905, .742), half=(.060, .060), soft=.044, lean=0)
LINE = dict(wide=.0026, deep=.0014, proud=.0003, pitch=.006, step=.012)


def mouth() -> np.ndarray:
    levels, wide = np.array(INTAKE['levels']), np.array(INTAKE['wide'])
    fine = np.linspace(INTAKE['low'], INTAKE['high'], 40)
    front = np.stack([seam_at(fine) + INTAKE['start'] - INTAKE['soft'], fine], 1)
    back = np.stack([seam_at(fine) + kit.spline(levels, wide, fine) - INTAKE['soft'], fine], 1)
    return np.vstack([front, back[::-1]])


def intake_field(y: np.ndarray, z: np.ndarray) -> np.ndarray:
    return INTAKE['soft'] - kit.outline_field(y, z, mouth())


def skin_at(grid: np.ndarray, y: np.ndarray, z: np.ndarray) -> np.ndarray:
    side = grid[:, :150]
    found = []
    for back, high in zip(np.ravel(y), np.ravel(z)):
        near = np.abs(side[..., 1] - back) + np.abs(side[..., 2] - high)
        r, c = np.unravel_index(int(np.argmin(near)), near.shape)
        r, c = np.clip(r, 1, len(side) - 2), np.clip(c, 1, side.shape[1] - 2)
        across, down = (side[r, c + 1] - side[r, c - 1]) / 2, (side[r + 1, c] - side[r - 1, c]) / 2
        a = np.array([[across[1], down[1]], [across[2], down[2]]])
        share = np.linalg.lstsq(a, np.array([back - side[r, c, 1], high - side[r, c, 2]]), rcond=None)[0]
        found.append(side[r, c, 0] + share @ np.array([across[0], down[0]]))
    return np.array(found).reshape(np.shape(y))


def marked(surface: Callable[[float, float], float], spec: dict) -> kit.Mesh:
    corner, _ = kit.rounded_box(2 * spec['half'][0], 2 * spec['half'][1], spec['soft'], 6)
    flat = np.column_stack([corner, np.zeros(len(corner))])
    loop, _ = kit.spaced(flat, np.tile((0, 0, 1.), (len(flat), 1)), True, LINE['pitch'])
    y, z = spec['at'][0] + loop[:, 0], spec['at'][1] + loop[:, 1] + spec['lean'] * loop[:, 0]
    seen = np.array([[surface(b, h), surface(b + LINE['step'], h) - surface(b - LINE['step'], h), surface(b, h + LINE['step']) - surface(b, h - LINE['step'])] for b, h in zip(y, z)])
    normals = kit.unit(np.stack([np.ones(len(y)), -seen[:, 1] / (2 * LINE['step']), -seen[:, 2] / (2 * LINE['step'])], 1))
    path = np.stack([seen[:, 0], y, z], 1) + normals * LINE['proud']
    return kit.swept(np.vstack([path, path[:1]]), kit.rounded_box(LINE['wide'], LINE['deep'], .0004, 1), np.vstack([normals, normals[:1]]), None, False)


def markings(door: kit.Mesh, grid: np.ndarray) -> list[Piece]:
    panel = kit.pierced(door, (1, 2, 0), -1, np.min)
    handle = marked(lambda y, z: -panel(y, z), HANDLE)
    fuel = marked(lambda y, z: float(skin_at(grid, np.array([y]), np.array([z]))[0]), FUEL)
    return [*(('DoorHandle', 'Seam', part) for part in kit.both(handle)), ('FuelFlap', 'Seam', kit.mirrored(fuel))]


def intake(grid: np.ndarray) -> list[Piece]:
    pieces: list[Piece] = []
    levels = np.linspace(INTAKE['low'] - RAMP['over'], INTAKE['high'] + RAMP['over'], 24)
    start = seam_at(levels)
    x = skin_at(grid, start + .006, levels)
    share = np.linspace(0, 1, RAMP['rows'])[:, None]
    ramp = np.stack([x - RAMP['sunk'] - RAMP['deep'] * share ** RAMP['power'], start + .001 + RAMP['long'] * share, np.broadcast_to(levels, (len(share), len(levels)))], -1)
    pieces.append(('IntakeRamp', 'Accent', kit.draped(ramp, (1, .3, 0))))
    wide = np.interp(levels, INTAKE['levels'], INTAKE['wide'])
    for level in VANE['levels']:
        reach = float(np.interp(level, levels, wide))
        run = np.linspace(VANE['front'], reach + VANE['back'], 14)
        back = float(seam_at(level)) + run
        outer = skin_at(grid, back, np.full(14, level)) - VANE['clear']
        inner = np.interp(run, share[:, 0] * RAMP['long'], np.interp(level, levels, x) - RAMP['sunk'] - RAMP['deep'] * share[:, 0] ** RAMP['power']) - .012
        turn = np.linspace(0, pi, 7)
        rows = []
        for y, a, b in zip(back, outer, inner):
            half = VANE['thick'] / 2
            nose = [(a - half + half * sin(t), half * cos(t)) for t in turn]
            rows.append([(b, y, level + half), *((px, y, level + pz) for px, pz in nose), (b, y, level - half)])
        points = np.array(rows)
        pieces.append(('IntakeVane', 'Accent', kit.creased(points.reshape(-1, 3), kit.grid_faces(len(points), points.shape[1]), .8)))
    b = BACKING
    y, z = np.meshgrid(np.linspace(b['front'], b['back'], 5), np.linspace(b['low'], b['high'], 4))
    pieces.append(('IntakeVoid', 'PanelGap', kit.draped(np.stack([np.full(y.shape, b['x']), y, z], -1), (1, 0, 0))))
    return [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]
