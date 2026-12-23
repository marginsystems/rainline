from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from cockpit_plan import (BENCH, DIAL, HOOD, LEFT_SILL, MID, PAD, PANEL, RIGHT_SILL, STACK, STRIP, UNDER, VENT, VENTS,
                          along, bench_frame, dial_frame, sheet, stack_frame, vent_frame, wrap)
from cockpit_shape import Floats, Kit, Shape, block, ease, fan, grid, join, lathe, moved, oval, pierced, plate, ribbon, rounded, sweep, unit

DASH = {
    'columns': 63, 'pad': 42, 'panel': 24, 'under': 20, 'pad_cut': 0.198, 'cut': 0.2335, 'trim_cut': 0.2345, 'cut_from': 0.955, 'pad_edge': 0.172, 'edge_from': 0.835,
    'seam': 0.0135, 'seam_tile': 0.054, 'lift': 0.0005,
    'pad_seams': (0.262, 0.546, 1.04), 'edge_seam': 0.853, 'panel_seams': (0.17,), 'under_seam': 0.27,
    'band': ((0.7622, -0.3265), (0.7618, -0.3340), (0.7628, -0.3420), (0.7650, -0.3500)),
}


@dataclass(frozen=True)
class Fitting:
    name: str
    part: str
    turn: Floats
    to: tuple[float, float, float]
    span: float = 0.02


def spot(turn: Floats, at: tuple[float, float, float], x: float, y: float, z: float = 0.0) -> tuple[float, float, float]:
    place = np.asarray(at) + turn @ np.array([x, y, z])
    return (float(place[0]), float(place[1]), float(place[2]))


def vent_place(x: float) -> tuple[Floats, tuple[float, float, float]]:
    return vent_frame(x), (x, VENT['y'] + float(wrap(np.array([x]))[0]), VENT['z'])


def vented(shape: Shape) -> Shape:
    a = np.linspace(0, 2 * np.pi, 6, endpoint=False)
    hole = np.stack([np.cos(a), np.sin(a)], -1) * VENT['hole']
    for x, _ in VENTS:
        turn, at = vent_place(x)
        if np.abs(shape.points[:, 0] - x).min() < VENT['hole']:
            shape = pierced(shape, turn, at, hole)
    return shape


def spans(cut: float) -> tuple[Floats, Floats, Floats]:
    n = DASH['columns']
    return np.linspace(LEFT_SILL + 0.012, -cut, n // 3), np.linspace(-cut, cut, n // 3), np.linspace(cut, RIGHT_SILL - 0.012, n)


def outline(grow: float, count: int = 72) -> Floats:
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    power = 2 / 2.75
    tall = np.where(s > 0, HOOD['top'] + grow, HOOD['low'] + grow)
    return np.stack([(HOOD['half'] + grow) * np.sign(c) * np.abs(c) ** power, HOOD['middle'] + tall * np.sign(s) * np.abs(s) ** power], -1)


def ring_at(line: Floats, y: float | Floats) -> Floats:
    return np.stack([line[:, 0], np.broadcast_to(np.asarray(y, float), len(line)), line[:, 1]], -1)


def lip_y(line: Floats) -> Floats:
    low, high = HOOD['middle'] - HOOD['low'], HOOD['middle'] + HOOD['top']
    return 0.742 + (line[:, 1] - low) / (high - low) * (HOOD['front'] - 0.742)


def hood(kit: Kit) -> None:
    lip = HOOD['lip']
    inner = outline(0.0)
    wall = np.stack([ring_at(inner, 0.985), ring_at(inner, lip_y(inner) + 0.05), ring_at(inner, lip_y(inner) + lip / 2)])
    kit.add('Cabin', 'Plastic', grid(wall, True, flip=True))
    rows = []
    for q in np.linspace(0, np.pi, 11):
        line = outline(lip / 2 - lip / 2 * np.cos(q))
        rows.append(ring_at(line, lip_y(line) + lip / 2 - lip / 2 * np.sin(q)))
    for far in np.linspace(0.03, 1, 22):
        line = outline(lip)
        y = lip_y(line) + lip / 2 + far * (HOOD['back'] - lip_y(line) - lip / 2)
        line[:, 1] -= 0.050 * far ** 1.7 * (line[:, 1] > HOOD['middle'])
        line[:, 0] *= 1 + 0.10 * far ** 1.5
        rows.append(ring_at(line, y))
    points = np.stack(rows)
    kit.add('Cabin', 'Suede', grid(points, True, flip=True))
    crest = points[14:16].mean(0)
    top = crest[:, 2] > HOOD['middle'] + 0.045
    path = crest[top]
    path = path[np.argsort(path[:, 0])]
    out = unit(np.stack([(path[:, 0]) * 0.35, np.full(len(path), -0.05), path[:, 2] - HOOD['middle']], -1))
    kit.add('Seams', 'StitchAccent', ribbon(path, out, DASH['seam'], DASH['lift'] + 0.0004, DASH['seam_tile']))


def below_hood(xs: Floats) -> Floats:
    lip = HOOD['lip']
    far = np.clip(np.abs(xs) / (HOOD['half'] + lip), 0, 1)
    return HOOD['middle'] - (HOOD['low'] + lip) * (1 - far ** 2.75) ** (1 / 2.75)


def pads(kit: Kit) -> None:
    left, middle, right = spans(DASH['pad_cut'])
    shapes = [grid(sheet(PAD, left, DASH['pad'])), grid(sheet(PAD, right, DASH['pad']))]
    edge = DASH['pad_edge']
    for xs, start in ((np.linspace(-DASH['pad_cut'], -edge, 6), DASH['edge_from']), (np.linspace(-edge, edge, len(middle)), DASH['cut_from']), (np.linspace(edge, DASH['pad_cut'], 6), DASH['edge_from'])):
        pad = sheet(PAD, xs, DASH['pad'])
        shapes.append(grid(pad[:, pad[len(xs) // 2, :, 1] > start]))
    kit.add('Cabin', 'Suede', *shapes)
    left, middle, right = spans(DASH['cut'])
    kit.add('Cabin', 'Leather', vented(grid(sheet(PANEL, left, DASH['panel']))), vented(grid(sheet(PANEL, right, DASH['panel']))))
    under = sheet(UNDER, middle, DASH['under'] * 4)
    tops, rows = below_hood(middle) + 0.006, []
    for column, top in zip(under, tops):
        at = np.linspace(float(np.interp(-top, -column[:, 2], np.arange(len(column)))), len(column) - 1, DASH['under'])
        rows.append(np.stack([np.interp(at, np.arange(len(column)), column[:, k]) for k in range(3)], -1))
    kit.add('Cabin', 'LeatherDark', grid(sheet(UNDER, left, DASH['under'])), grid(np.stack(rows)), grid(sheet(UNDER, right, DASH['under'])))


def seams(kit: Kit) -> None:
    for wide, xs in zip(spans(DASH['pad_cut'])[::2], spans(DASH['cut'])[::2]):
        pad, panel = sheet(PAD, wide, DASH['pad']), sheet(PANEL, xs, DASH['panel'])
        flat = pad[len(wide) // 2]
        column = float(np.interp(-DASH['edge_seam'], -flat[:, 1], np.arange(len(flat))))
        path, up = along(pad, column)
        kit.add('Seams', 'StitchAccent', ribbon(path, up, DASH['seam'], DASH['lift'], DASH['seam_tile']))
        for share in DASH['panel_seams']:
            path, up = along(panel, share * (DASH['panel'] - 1))
            up = np.where((up[:, 1:2] > 0), -up, up)
            kit.add('Seams', 'StitchLeather', vented(ribbon(path, up, DASH['seam'] * 0.8, DASH['lift'], DASH['seam_tile'])))
        under = sheet(UNDER, xs, DASH['under'])
        path, up = along(under, DASH['under_seam'] * (DASH['under'] - 1))
        up = np.where((up[:, 1:2] > 0), -up, up)
        kit.add('Seams', 'StitchAccent', ribbon(path, up, DASH['seam'] * 0.8, DASH['lift'], DASH['seam_tile']))
    for x in DASH['pad_seams']:
        near = np.linspace(x - 0.01, x + 0.01, 5)
        pad = sheet(PAD, near, DASH['pad'])
        path, up = pad[2], along(pad.transpose(1, 0, 2), 2.0)[1]
        keep = slice(3, int(np.argmin(np.abs(path[:, 1] - 0.80))) + 3)
        up = np.where(up[:, 2:] < 0, -up, up)
        kit.add('Seams', 'StitchAccent', ribbon(path[keep], up[keep], DASH['seam'], DASH['lift'], DASH['seam_tile']))


def trims(kit: Kit) -> None:
    left = np.linspace(LEFT_SILL + 0.014, -DASH['trim_cut'], 24)
    right = np.linspace(BENCH['right'] - 0.012, RIGHT_SILL - 0.014, 48)
    bar = rounded(np.array([[-0.006, -STRIP['tall'] / 2], [0.0045, -STRIP['tall'] / 2], [0.0045, STRIP['tall'] / 2], [-0.006, STRIP['tall'] / 2]]), 0.0022, 4)
    line = rounded(np.array([[-0.004, -0.0009], [0.0036, -0.0009], [0.0036, 0.0009], [-0.004, 0.0009]]), 0.0006, 2)
    for xs in (left, right):
        base = sheet(PANEL, xs, DASH['panel'])[:, -3]
        path = np.stack([xs, base[:, 1] - 0.0035, np.full(len(xs), STRIP['z']) + base[:, 2] * 0], -1)
        kit.add('Cabin', 'Brushed', sweep(path, bar, (0, 0, 1)))
        kit.add('Cabin', 'Accent', sweep(path + [0, 0.0006, -0.0062], line, (0, 0, 1)))
        band = sheet(DASH['band'], xs, 9)
        kit.add('Cabin', 'Carbon', vented(grid(band)))
    xs = np.linspace(MID - 0.52, MID + 0.52, 60)
    slot = sheet(((1.335, -0.2555), (1.290, -0.2505)), xs, 5)
    kit.add('Cabin', 'Plastic', grid(slot + [0, 0, 0.0012]))


def gauges(kit: Kit) -> list[Fitting]:
    turn, at = dial_frame(), DIAL['at']
    line = outline(0.004)
    face = np.stack([line[:, 0], np.full(len(line), at[1]) + (line[:, 1] - at[2]) * np.tan(DIAL['lean']), line[:, 1]], -1)
    kit.add('Cabin', 'Carbon', fan(face, rings=3))
    fits = [Fitting('Bolt', 'Cabin', turn, spot(turn, at, x, y, 0.0006), 0.003) for x in (-0.196, 0.196) for y in (-0.030, 0.026)]
    fits += [Fitting('Bolt', 'Cabin', turn, spot(turn, at, x, -0.072, 0.0006), 0.003) for x in (-0.082, 0.082)]
    for name, x, y, radius in (('Main', 0.0, 0.0, DIAL['radius']), ('Left', -DIAL['aside'], -DIAL['drop'], DIAL['small']), ('Right', DIAL['aside'], -DIAL['drop'], DIAL['small'])):
        centre = spot(turn, at, x, y)
        deep, wall = 0.015 if name == 'Main' else 0.010, 0.0075 if name == 'Main' else 0.0052
        ring = [(radius + wall, 0.0), (radius + wall, deep * 0.62), (radius + wall * 0.62, deep), (radius + wall * 0.34, deep), (radius + 0.0006, deep * 0.80)]
        kit.add('Cabin', 'Metal', lathe(ring, 96, turn, centre), sharp=30)
        kit.add('Cabin', 'Plastic', lathe([(radius + 0.0006, deep * 0.80), (radius - 0.0004, 0.0012)], 96, turn, centre))
        a = np.linspace(0, 2 * np.pi, 96, endpoint=False)
        flat = np.stack([radius * np.cos(a), radius * np.sin(a), np.full(96, 0.0016)], -1)
        disc = fan(flat)
        disc.uv = (disc.points[np.where(disc.faces < 0, 0, disc.faces)][..., :2] / radius) * 0.5 + 0.5
        kit.add('Cabin', f'Dial{name}', moved(disc, turn, centre))
        fits.append(Fitting(f'Needle{name}', f'Needle{name}', turn, spot(turn, at, x, y, 0.0062 if name == 'Main' else 0.0045), radius))
    return fits


def needle(length: float, start: float, wide: float, tail: float) -> Shape:
    shape = np.array([[-wide / 2, start], [wide / 2, start], [wide * 0.22, length], [-wide * 0.22, length]])
    blade = plate(shape, 0.0011, 0.0004, 2)
    if tail <= 0:
        return blade
    cap = lathe([(tail, 0.0), (tail, 0.0028), (tail * 0.62, 0.0042), (0.0, 0.0042)], 40)
    return join(blade, cap)


def stack(kit: Kit) -> None:
    turn, at = stack_frame(), STACK['at']
    wide, tall = STACK['size']
    base = rounded(np.array([[-wide / 2, -tall / 2], [wide / 2, -tall / 2], [wide / 2 - 0.006, tall / 2], [-wide / 2 + 0.006, tall / 2]]), 0.012, 6)
    kit.add('Cabin', 'Carbon', moved(plate(base, 0.052, 0.0030, 4), turn, spot(turn, at, 0, 0, -0.034)), sharp=30)
    wide, tall = STACK['screen']
    glass = rounded(np.array([[-wide / 2, -tall / 2], [wide / 2, -tall / 2], [wide / 2, tall / 2], [-wide / 2, tall / 2]]), 0.0055, 6)
    rim = np.c_[glass, np.zeros(len(glass))]
    kit.add('Cabin', 'Metal', moved(sweep(rim, oval(0.0019, 0.0019, 10), (0, 0, 1), closed=True), turn, spot(turn, at, 0, 0.003, 0.0186)))
    face = fan(np.c_[glass, np.zeros(len(glass))])
    face.uv = face.points[np.where(face.faces < 0, 0, face.faces)][..., :2] / np.array([wide, tall]) + 0.5
    kit.add('Cabin', 'Screen', moved(face, turn, spot(turn, at, 0, 0.003, 0.0189)))


def bench(kit: Kit) -> list[Fitting]:
    left, right = BENCH['left'], BENCH['right']
    middle, half = (left + right) / 2, (right - left) / 2
    path = np.array([[middle, y, z] for y, z in (BENCH['top'], BENCH['foot'], BENCH['end'])])
    path = np.concatenate([np.linspace(path[0], path[1], 14), np.linspace(path[1], path[2], 12)[1:]])
    turn = bench_frame()
    way = unit(np.gradient(path, axis=0))
    up = np.cross(np.array([1.0, 0, 0]), way)
    up = np.where(up[:, 2:] < 0, -up, up)
    arc = np.linspace(0, np.pi / 2, 7)
    bend = 0.016
    shoulder = np.stack([half - bend + bend * np.sin(arc), -bend + bend * np.cos(arc)], -1)
    profile = np.concatenate([[[half, -0.11]], shoulder[::-1], shoulder * [-1, 1], [[-half, -0.11]]])
    kit.add('Cabin', 'Leather', sweep(path, profile, up, ring=False), sharp=60)
    size = float(np.linalg.norm(path[13] - path[0]))
    inlay = rounded(np.array([[-half + 0.022, -size * 0.93], [half - 0.022, -size * 0.93], [half - 0.022, -0.004], [-half + 0.022, -0.004]]), 0.009, 5)
    top = (middle, *BENCH['top'])
    kit.add('Cabin', 'Carbon', moved(plate(inlay, 0.0032, 0.0012, 3), turn, spot(turn, top, 0, 0, -0.0012)), sharp=30)
    for side in (-1, 1):
        edge = np.stack([np.full(14, side * (half - 0.0125)), np.linspace(-0.004, -size, 14), np.full(14, 0.0)], -1)
        kit.add('Seams', 'StitchLeather', moved(ribbon(edge, (0, 0, 1), DASH['seam'] * 0.8, DASH['lift'], DASH['seam_tile']), turn, top))
    row = -0.026
    bar = rounded(np.array([[-0.110, -0.0145], [0.110, -0.0145], [0.110, 0.0145], [-0.110, 0.0145]]), 0.005, 5)
    kit.add('Cabin', 'Brushed', moved(plate(bar, 0.0030, 0.0009, 3), turn, spot(turn, top, 0, row, 0.0018)), sharp=30)
    fits = [Fitting(name, 'Cabin', turn, spot(turn, top, -0.092 + i * 0.031, row, 0.0048), 0.011) for i, name in enumerate(('ToggleUp', 'ToggleUp', 'ToggleDown', 'ToggleUp', 'ToggleDown'))]
    fits += [Fitting('ToggleGuard', 'Cabin', turn, spot(turn, top, -0.1075 + i * 0.031, row, 0.0048), 0.008) for i in range(6)]
    fits.append(Fitting('StartBase', 'Cabin', turn, spot(turn, top, 0.083, row, 0.0048), 0.014))
    fits.append(Fitting('StartCover', 'Cabin', turn, spot(turn, top, 0.083, row, 0.0048), 0.016))
    fits += [Fitting('Knob', 'Cabin', turn, spot(turn, top, x, row - 0.047, 0.0020), 0.014) for x in (-0.078, 0.078)]
    fits += [Fitting('Rocker', 'Cabin', turn, spot(turn, top, x, row - 0.047, 0.0020), 0.012) for x in (-0.030, 0.0, 0.030)]
    fits += [Fitting('Bolt', 'Cabin', turn, spot(turn, top, side * (half - 0.029), y, 0.0018), 0.003) for side in (-1, 1) for y in (-0.0095, -size * 0.93 + 0.007)]
    return fits


def vents(kit: Kit) -> list[Fitting]:
    fits: list[Fitting] = []
    for x, _ in VENTS:
        turn, at = vent_place(x)
        for name in ('VentRim', 'VentBody', 'VentVanes', 'VentKnob'):
            fits.append(Fitting(name, 'Cabin', turn, at, VENT['radius']))
    return fits


def dash(kit: Kit) -> list[Fitting]:
    pads(kit)
    seams(kit)
    hood(kit)
    trims(kit)
    stack(kit)
    fits = gauges(kit) + bench(kit) + vents(kit)
    kit.add('NeedleMain', 'Needle', needle(0.0605, 0.0360, 0.0042, 0.0))
    for name in ('NeedleLeft', 'NeedleRight'):
        kit.add(name, 'Needle', needle(0.0250, -0.0060, 0.0026, 0.0052))
    plug = block((0.05, 0.02, 0.02), 0.004)
    kit.add('Cabin', 'Plastic', moved(plug, None, (MID, 1.32, -0.244)))
    return fits
