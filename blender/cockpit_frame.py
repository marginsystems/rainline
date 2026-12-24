from __future__ import annotations

import numpy as np

from cockpit_dash import DASH, Fitting, spot
from cockpit_plan import EYE, GLASS, LEFT_SILL, MID, SILL, glass, glass_high, glass_low
from cockpit_shape import Floats, Kit, Shape, block, ease, fan, frame, grid, join, lathe, mirrored, moved, oval, plate, ribbon, rounded, spin, spline, sweep, unit

ROLL = ((-0.016, -0.2140), (-0.010, -0.2065), (0.002, -0.2035), (0.016, -0.2065), (0.028, -0.2155), (0.0335, -0.2290), (0.0315, -0.2420), (0.0255, -0.2495))
CARD = ((0.0255, -0.2495), (0.0300, -0.2580), (0.0320, -0.2700), (0.0290, -0.3000), (0.0280, -0.3350), (0.0350, -0.3680), (0.0500, -0.3830))
REST = ((0.0480, -0.3850), (0.0820, -0.3880), (0.1040, -0.3990), (0.1090, -0.4200), (0.0960, -0.4470), (0.0620, -0.4700), (0.0400, -0.5200), (0.0300, -0.7200))
DOOR = {'from': 1.10, 'to': -0.36, 'count': 46}
PANE = {'from': 1.06, 'to': -0.36, 'low': -0.204, 'count': 25}
PILLAR = {'wide': 0.0142, 'deep': 0.026, 'out': 0.013, 'rail': (0.020, 0.025), 'count': 64, 'flare': 0.055, 'swell': (0.008, 0.006)}
RAIL = ((0.0, 0.0, 0.0), (-0.020, -0.16, 0.022), (-0.046, -0.44, 0.030), (-0.056, -0.86, 0.022))
MIRROR = {'at': (MID, 0.548, 0.146), 'size': (0.236, 0.060), 'normal': (-0.255, -0.955, -0.085)}
SIDE = {'at': (-0.695, 0.880, -0.122), 'size': (0.168, 0.108), 'corner': 0.030, 'normal': (0.17, -0.980, 0.02), 'deep': 0.085, 'right': (0.0, 0.28, 0.004)}
ROOF = {'behind': 0.030, 'long': 0.92, 'rise': 0.032, 'under': 0.0125, 'visor': (-0.127, 0.0165), 'puck': (-0.185, 0.0295)}
BONNET = {
    'line': ((1.600, -0.2290), (1.640, -0.2395), (1.700, -0.2560), (1.800, -0.2900), (1.900, -0.3290), (2.000, -0.3720), (2.100, -0.4200), (2.200, -0.4760), (2.320, -0.5600), (2.420, -0.6600)),
    'half': 0.970, 'rows': 42, 'columns': 97, 'crown': 0.040, 'fender': 0.135, 'inner': (0.44, 0.70), 'outer': (0.77, 0.985), 'fall': 0.20, 'gap': 0.425, 'gap_wide': 0.0050,
}
REAR = {'edge': (0.905, -0.700, 0.250), 'hole': (0.500, -0.120, 0.130), 'from': -0.350, 'to': -0.440, 'lip': 0.050, 'count': 112}
SLATS = {'count': 4, 'from': (-0.62, 0.105), 'to': (-1.12, 0.020), 'size': (0.94, 0.110, 0.009), 'lean': 0.07}
DECK = ((-0.470, -0.150), (-0.700, -0.158), (-1.000, -0.176), (-1.350, -0.206), (-1.700, -0.248), (-1.930, -0.292), (-1.960, -0.330))
WIPERS = ((-0.90, -0.04, -0.46, -0.30), (0.02, 0.86, 0.40, 0.18))


def pillar(kit: Kit) -> None:
    t = np.linspace(-0.10, 0.93, 36)
    edge = glass(np.full(36, -1.0), np.clip(t, 0, 1)) + (glass_high(np.array([-1.0])) - glass_low(np.array([-1.0]))) * (t - np.clip(t, 0, 1))[:, None]
    post = edge + np.array([-PILLAR['out'], 0.0, 0.004])
    start = glass_high(np.array([-1.0]))[0] + np.array([-PILLAR['out'], 0.0, 0.004])
    rail = np.array(RAIL) + start
    path = spline(np.concatenate([post[::5], rail]), PILLAR['count'])
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    corner = far[int(np.argmin(np.linalg.norm(path - start, axis=1)))]
    share = ease(corner - 0.16, corner + 0.05, far)
    view = unit(path - np.array(EYE))
    up = unit(view * (1 - share[:, None]) + np.array([0, 0, 1.0]) * share[:, None])
    flare = np.exp(-((far - corner) / PILLAR['flare']) ** 2)
    size = np.stack([
        PILLAR['wide'] * (1.30 - 0.32 * ease(0.0, 0.30, far)) * (1 - share) + PILLAR['rail'][0] * share + PILLAR['swell'][0] * flare,
        PILLAR['deep'] * (1 - share) + PILLAR['rail'][1] * share + PILLAR['swell'][1] * flare,
    ], -1)
    body_ = sweep(path, oval(1.0, 1.0, 24, 2.7), up, size)
    straight = slice(2, int(np.argmin(np.abs(far - corner + 0.05))))
    inner = path - view * size[:, 1:] * 0.985
    seam = ribbon(inner[straight], -view[straight], DASH['seam'] * 0.72, 0.0006, DASH['seam_tile'])
    seal = sweep(edge + np.array([0.0065, -0.006, 0.0]), oval(0.0042, 0.0075, 10), unit(edge))
    line = spline(rail, 34)
    rubber = sweep(line + np.array([-0.012, 0.0, -0.025]), oval(0.006, 0.007, 10), (0, 0, 1))
    for shape, part, material in ((body_, 'Cabin', 'Suede'), (seam, 'Seams', 'StitchAccent'), (seal, 'Cabin', 'Rubber'), (rubber, 'Cabin', 'Rubber')):
        kit.add(part, material, shape, mirrored(shape, MID))


def roof(kit: Kit) -> None:
    s = np.linspace(-1.02, 1.02, 61)
    brow = glass_high(s)
    lip = sweep(brow + np.array([0.0, -0.016, 0.006]), oval(0.0085, 0.024, 22, 2.4)[::-1, ::-1], (0, 0.35, 1.0))
    kit.add('Cabin', 'Suede', lip)
    frit = sweep(brow + np.array([0.0, 0.004, -0.001]), oval(0.004, 0.008, 10)[::-1, ::-1], (0, 0.35, 1.0))
    kit.add('Cabin', 'Rubber', frit)
    ys = np.concatenate([[0.0], np.linspace(0.04, ROOF['long'], 26)])
    rows, top, front = [], GLASS['high']['z'], GLASS['high']['y'] - 0.025
    for back in ys:
        wide = 1 + 0.105 * ease(0.0, 0.5, back)
        line = brow.copy()
        line[:, 0] = MID + (brow[:, 0] - MID) * wide
        line[:, 1] = brow[:, 1] * (1 - ease(0, 0.4, back)) + front * ease(0, 0.4, back) - ROOF['behind'] - back
        line[:, 2] = brow[:, 2] * (1 - ease(0, 0.3, back)) + top * ease(0, 0.3, back) + ROOF['under'] + ROOF['rise'] * ease(0, 0.30, back) - 0.040 * np.abs(s) ** 4 * ease(0, 0.3, back)
        rows.append(line)
    points = np.stack(rows)
    kit.add('Cabin', 'Headliner', grid(points))
    for share in (0.27, 0.73):
        path = points[1:, int(share * 60)]
        kit.add('Seams', 'StitchDark', ribbon(path, (0, 0, -1), DASH['seam'] * 0.8, 0.0007, DASH['seam_tile']))
    cross = points[11, 3:-3]
    kit.add('Seams', 'StitchDark', ribbon(cross, (0, 0, -1), DASH['seam'] * 0.8, 0.0007, DASH['seam_tile']))


def visor(kit: Kit, x: float, wide: float) -> None:
    size = (wide, 0.092)
    base = rounded(np.array([[-size[0] / 2, -size[1] / 2], [size[0] / 2, -size[1] / 2], [size[0] / 2 - 0.010, size[1] / 2], [-size[0] / 2 + 0.010, size[1] / 2]]), 0.014, 6)
    turn = frame((1, 0, 0), (0, 0.985, -0.17))
    turn = np.stack([turn[:, 0], -turn[:, 1], -turn[:, 2]], 1)
    at = (x, GLASS['high']['y'] + ROOF['visor'][0], GLASS['high']['z'] + ROOF['visor'][1])
    board = plate(base, 0.0095, 0.0042, 5)
    kit.add('Cabin', 'Suede', moved(board, turn, at), sharp=70)
    inner = (base - base.mean(0)) * (1 - 0.013 / np.array([size[0] / 2, size[1] / 2]))
    edge = np.c_[inner, np.full(len(inner), 0.0097)]
    kit.add('Seams', 'StitchDark', moved(ribbon(edge, (0, 0, 1), DASH['seam'] * 0.7, 0.0003, DASH['seam_tile'], closed=True), turn, at))


def pane(size: tuple[float, float], radius: float) -> Floats:
    wide, tall = size
    return rounded(np.array([[-wide / 2, -tall / 2], [wide / 2, -tall / 2], [wide / 2, tall / 2], [-wide / 2, tall / 2]]), radius, 8)


def facing(normal: tuple[float, float, float]) -> Floats:
    out = unit(np.asarray(normal, float))
    right = unit(np.cross(np.array([0, 0, 1.0]), out))
    return np.stack([right, np.cross(out, right), out], 1)


def inside_mirror(kit: Kit) -> None:
    turn, at, size = facing(MIRROR['normal']), MIRROR['at'], MIRROR['size']
    shell = pane(size, 0.0145)
    kit.add('Cabin', 'Plastic', moved(join(plate(shell, 0.0070, 0.0022, 4), moved(plate(shell * 0.985, 0.0110, 0.0085, 6), np.diag([1.0, -1.0, -1.0]))), turn, at), sharp=50)
    glass_face = pane((size[0] - 0.0070, size[1] - 0.0070), 0.0118)
    face = fan(np.c_[glass_face, np.full(len(glass_face), 0.0074)])
    kit.add('Mirrors', 'MirrorGlass', moved(face, turn, at))
    foot = np.asarray(at) + turn @ np.array([0, 0.004, -0.012])
    top = glass(np.array([0.0]), np.array([0.955]))[0] + np.array([0, -0.006, -0.006])
    path = spline(np.stack([foot, foot * 0.55 + top * 0.45 + np.array([0, 0.006, -0.004]), top]), 14)
    kit.add('Cabin', 'Plastic', sweep(path, oval(0.0075, 0.0095, 16), (1, 0, 0)))
    kit.add('Cabin', 'Plastic', moved(lathe([(0.021, 0.0), (0.0195, 0.004), (0.013, 0.009), (0.0, 0.010)], 32), frame((1, 0, 0), (0, -0.9, 0.4)), (float(top[0]), float(top[1]), float(top[2]))))


def side_mirror() -> tuple[Shape, Shape, Shape, Shape]:
    turn, at, size = facing(SIDE['normal']), SIDE['at'], SIDE['size']
    rear = pane(size, SIDE['corner'])
    rows = []
    for q in np.linspace(0, 1, 15):
        shrink = np.sqrt(max(1 - (q * 0.985) ** 2.6, 0.0))
        rows.append(np.c_[rear * np.array([0.30 + 0.70 * shrink, 0.22 + 0.78 * shrink]) + np.array([-0.030 * q ** 2, -0.008 * q ** 2]), np.full(len(rear), -q * SIDE['deep'])])
    stack = np.stack(rows)
    cap = join(grid(stack, True, flip=True), fan(stack[-1], flip=True))
    rim = sweep(np.c_[rear, np.zeros(len(rear))], oval(0.0040, 0.0055, 12), (0, 0, 1), closed=True)
    glass_face = rear * (1 - 0.003 / np.array([size[0] / 2, size[1] / 2]))
    face = fan(np.c_[glass_face, np.full(len(glass_face), -0.0018)])
    root = np.array([LEFT_SILL + 0.006, 0.945, -0.198])
    hip = np.asarray(at) + turn @ np.array([0.056, -0.036, -0.036])
    arm = sweep(spline(np.stack([root, root * 0.5 + hip * 0.5 + np.array([0, 0.012, -0.010]), hip]), 12), oval(0.0115, 0.021, 18), (0, 0, 1))
    return moved(cap, turn, at), moved(rim, turn, at), moved(face, turn, at), arm


def side_mirrors(kit: Kit) -> None:
    cap, rim, face, arm = side_mirror()
    shift = SIDE['right']
    for shape, part, material in ((cap, 'Shell', 'Paint'), (rim, 'Shell', 'Rubber'), (face, 'Mirrors', 'MirrorGlass'), (arm, 'Shell', 'Rubber')):
        kit.add(part, material, shape, moved(mirrored(shape, MID), None, shift))


def door(kit: Kit) -> list[Fitting]:
    ys = np.linspace(DOOR['from'], DOOR['to'], DOOR['count'])
    for profile, material, count in ((ROLL, 'Suede', 22), (CARD, 'Leather', 20), (REST, 'LeatherDark', 28)):
        line = spline(np.array(profile), count)
        x = LEFT_SILL + line[None, :, 0]
        z = line[None, :, 1] - 0.012 * ease(0.55, 1.1, ys)[:, None] * (line[None, :, 1] > -0.26)
        points = np.stack([np.repeat(x, len(ys), 0), np.repeat(ys[:, None], count, 1), np.broadcast_to(z, (len(ys), count))], -1)
        shape = grid(points, flip=True)
        kit.add('Cabin', material, shape, mirrored(shape, MID))
        if material == 'Suede':
            continue
        column = 2 if material == 'Leather' else 5
        path = points[:, column]
        side = unit(np.array([1.0, 0, 0.25]) if material == 'Leather' else np.array([0.3, 0, 1.0]))
        seam = ribbon(path, side, DASH['seam'] * 0.8, 0.0009, DASH['seam_tile'])
        kit.add('Seams', 'StitchLeather' if material == 'Leather' else 'StitchAccent', seam, mirrored(seam, MID))
    seal = sweep(np.stack([np.full(24, LEFT_SILL - 0.012), np.linspace(1.12, -0.36, 24), np.full(24, -0.2065)], -1), oval(0.006, 0.0055, 10), (0, 0, 1))
    kit.add('Cabin', 'Rubber', seal, mirrored(seal, MID))
    inlay = rounded(np.array([[-0.19, -0.030], [0.13, -0.034], [0.15, 0.022], [-0.19, 0.026]]), 0.011, 6)
    turn = np.stack([np.array([0, -1.0, 0]), np.array([0, 0, 1.0]), np.array([-1.0, 0, 0])], 1) @ np.diag([1.0, 1.0, 1.0])
    turn = np.stack([np.array([0, 1.0, 0]), np.array([0, 0, 1.0]), np.array([1.0, 0, 0])], 1)
    at = (LEFT_SILL + 0.0268, 0.52, -0.316)
    card = moved(plate(inlay, 0.0052, 0.0018, 4), turn, at)
    kit.add('Cabin', 'Carbon', card, mirrored(card, MID), sharp=30)
    near, ahead, peak = (np.array([LEFT_SILL + out, y, z]) for out, y, z in ((0.004, 0.835, -0.2075), (0.004, 1.130, -0.2220), (0.040, 0.915, -0.1120)))
    along_y = unit(ahead - near)
    out = unit(np.cross(along_y, peak - near))
    basis = np.stack([along_y, np.cross(out, along_y), out], 1)
    long, (far, tall) = float(np.linalg.norm(ahead - near)), (peak - near) @ basis[:, :2]
    piece = moved(plate(rounded(np.array([[0.0, 0.0], [long, 0.0], [far, tall]]), 0.012, 5), 0.008, 0.0025, 3), basis, tuple(near))
    kit.add('Cabin', 'Plastic', piece, mirrored(piece, MID))
    fits = [
        Fitting('Tweeter', 'Cabin', basis, spot(basis, tuple(near), 0.105, 0.036, 0.0078), 0.017),
        Fitting('Handle', 'Cabin', turn, spot(turn, at, 0.02, -0.002, 0.0050), 0.05),
    ]
    return fits + [Fitting(fit.name, fit.part, np.diag([-1.0, 1.0, 1.0]) @ fit.turn, (2 * MID - fit.to[0], fit.to[1], fit.to[2]), fit.span) for fit in fits]


def side_lines(ys: Floats) -> tuple[Floats, Floats]:
    ys = np.clip(ys, PANE['to'], PANE['from'])
    low = np.stack([np.full(len(ys), LEFT_SILL - 0.004), ys, np.full(len(ys), PANE['low'])], -1)
    top = glass_high(np.array([-1.0]))[0] + np.array([-PILLAR['out'], 0, 0.004])
    rail = spline(np.array(RAIL) + top, 60)
    order = np.argsort(rail[:, 1])
    ahead = np.clip((ys - top[1]) / (PANE['from'] - top[1]), 0, 1)
    x = np.where(ys > top[1], top[0] + (LEFT_SILL - top[0]) * ahead, np.interp(ys, rail[order, 1], rail[order, 0]))
    z = np.where(ys > top[1], top[2] + (PANE['low'] - top[2]) * ahead, np.interp(ys, rail[order, 1], rail[order, 2]) - 0.02)
    return low, np.stack([x, ys, z], -1)


def screen(kit: Kit) -> None:
    s, t = np.meshgrid(np.linspace(-1, 1, 49), np.linspace(0, 1, 25))
    shape = grid(glass(s, t))
    flat = np.stack([s * 0.5 + 0.5, t], -1).reshape(-1, 2)
    shape.uv = flat[shape.faces]
    kit.add('Glass', 'Windscreen', shape)
    low, high = side_lines(np.linspace(PANE['from'], PANE['to'], PANE['count']))
    share = np.linspace(0, 1, 9)[:, None, None]
    pane_points = low[None] * (1 - share) + high[None] * share
    side = grid(pane_points)
    flat = np.stack(np.meshgrid(np.linspace(0, 1, 25), np.linspace(0, 1, 9)), -1).reshape(-1, 2)
    side.uv = flat[side.faces]
    kit.add('Glass', 'SideWindow', side, mirrored(side, MID))


def scuttle(kit: Kit) -> None:
    s = np.linspace(-1.03, 1.03, 61)
    base = glass_low(s)
    rows = [base + np.array([0, dy, dz]) for dy, dz in ((-0.012, 0.0045), (0.004, 0.0065), (0.020, 0.0020), (0.030, -0.010), (0.075, -0.020), (0.15, -0.035), (0.26, -0.060))]
    kit.add('Shell', 'Rubber', grid(np.stack(rows)))
    for from_s, to_s, joint, pivot in WIPERS:
        line = np.linspace(from_s, to_s, 26)
        t = 0.030 + 0.030 * np.sin(np.linspace(0, np.pi, 26)) * 0.5 + np.linspace(0.0, 0.012, 26)
        out = unit(np.array([0, -0.40, 0.92]))
        blade = glass(line, t) + out * 0.012
        kit.add('Shell', 'Rubber', sweep(blade, oval(0.0030, 0.0058, 10), out, np.stack([np.sin(np.linspace(0.12, np.pi - 0.12, 26)) ** 0.35] * 2, -1)))
        hub = glass_low(np.array([pivot]))[0] + np.array([0, 0.055, 0.004])
        hold = glass(np.array([joint]), np.array([0.052]))[0] + out * 0.020
        arm = spline(np.stack([hub, hub * 0.6 + hold * 0.4 + out * 0.012, hold]), 14)
        kit.add('Shell', 'Rubber', sweep(arm, oval(0.0052, 0.0036, 10), out, np.stack([np.linspace(1.5, 0.75, 14)] * 2, -1)))


def bonnet(kit: Kit) -> None:
    line = spline(np.array(BONNET['line']), BONNET['rows'])
    xs = np.linspace(-1, 1, BONNET['columns']) * BONNET['half']
    far, v = np.abs(xs), np.linspace(0, 1, BONNET['rows'])[:, None]
    swell = BONNET['fender'] * np.sin(np.pi * np.clip(0.13 + 0.82 * v, 0, 1)) ** 1.25
    sweep_back = GLASS['low']['sweep'] * (far / GLASS['low']['half']) ** GLASS['low']['bend'] * (1 - ease(0.15, 0.85, v))
    rise, fall = ease(*BONNET['inner'], far), ease(*BONNET['outer'], far)
    y = line[:, :1] - sweep_back
    z = line[:, 1:] - BONNET['crown'] * far ** 2 + swell * rise - (swell * 0.8 + BONNET['fall']) * fall ** 1.5
    points = np.stack([np.broadcast_to(MID + xs, y.shape), y, z], -1)
    lip = [points[0] + np.array([0.0, dy, dz]) for dy, dz in ((0.030, -0.090), (0.012, -0.030), (-0.001, -0.010), (-0.001, -0.003))]
    shape = grid(np.concatenate([np.stack(lip), points]))
    kit.add('Shell', 'Paint', shape, sharp=50)
    for side in (-1, 1):
        column = int(np.argmin(np.abs(xs - side * BONNET['gap'])))
        kit.add('Shell', 'PanelGap', ribbon(points[1:, column], (0, 0.2, 1.0), BONNET['gap_wide'], 0.0008, 1.0))


def loop(half: float, low: float, high: float, y: float, power: float) -> Floats:
    ring = oval(half, (high - low) / 2, REAR['count'], power)
    return np.stack([MID + ring[:, 0], np.full(len(ring), y), (low + high) / 2 + ring[:, 1]], -1)


def rear(kit: Kit) -> None:
    (wide, low, high), (hole, sill, top) = REAR['edge'], REAR['hole']
    outer, inner = loop(wide, low, high, REAR['from'], 9.0), loop(hole, sill, top, REAR['to'], 5.0)
    rows = [outer * (1 - k) + inner * k for k in ease(0, 1, np.linspace(0, 1, 14))]
    rows += [loop(hole - 0.006, sill + 0.006, top - 0.006, REAR['to'] - deep, 5.0) for deep in (0.006, REAR['lip'])]
    kit.add('Cabin', 'Suede', grid(np.stack(rows), True, flip=True))
    kit.add('Seams', 'StitchAccent', ribbon(rows[11], (0, 1.0, 0), DASH['seam'] * 0.8, 0.0020, DASH['seam_tile'], closed=True))
    x, y = np.meshgrid(np.linspace(LEFT_SILL - 0.02, 2 * MID - LEFT_SILL + 0.02, 9), np.linspace(REAR['from'] - 0.10, 1.04, 12))
    floor = np.stack([x, y, np.full(x.shape, low)], -1)
    kit.add('Cabin', 'Carpet', grid(floor))
    for k in np.linspace(0, 1, SLATS['count']):
        y, z = (np.array(SLATS['from']) * (1 - k) + np.array(SLATS['to']) * k)
        kit.add('Shell', 'Paint', moved(block(SLATS['size'], 0.004), spin((1, 0, 0), SLATS['lean'] - float(np.arctan2(z, -y))), (MID, float(y), float(z))))
    line, xs = spline(np.array(DECK), 24), np.linspace(-0.90, 0.90, 41)
    drop = 0.10 * ease(0.55, 0.90, np.abs(xs)) - 0.075 * ease(0.42, 0.62, np.abs(xs)) * (1 - ease(0.70, 0.90, np.abs(xs)))
    deck = np.stack([np.repeat((MID + xs)[None], 24, 0), np.repeat(line[:, :1], 41, 1), line[:, 1:] - drop[None]], -1)
    kit.add('Shell', 'Paint', grid(deck, flip=True))


def body(kit: Kit) -> list[Fitting]:
    pillar(kit)
    roof(kit)
    visor(kit, 0.0, 0.360)
    visor(kit, 2 * MID, 0.360)
    inside_mirror(kit)
    side_mirrors(kit)
    fits = door(kit)
    screen(kit)
    scuttle(kit)
    bonnet(kit)
    rear(kit)
    puck = block((0.11, 0.055, 0.014), 0.006)
    kit.add('Cabin', 'Plastic', moved(puck, None, (MID, GLASS['high']['y'] + ROOF['puck'][0], GLASS['high']['z'] + ROOF['puck'][1])))
    return fits
