from __future__ import annotations

import numpy as np

from cockpit_shape import Floats, ease, frame, normals, spin, spline, unit

MID = 0.34
SILL = 0.925
FRONT = -1.0
LEFT_SILL, RIGHT_SILL = MID - SILL, MID + SILL

GLASS = {
    'low': {'half': 0.905, 'y': 1.50, 'sweep': 0.34, 'bend': 2.2, 'z': -0.272, 'rise': 0.045},
    'high': {'half': 0.70, 'y': 0.500, 'sweep': 0.070, 'bend': 2.0, 'z': 0.205, 'drop': 0.034},
    'bulge': 0.026,
}
WHEEL = {'at': (0.0, 0.62, -0.305), 'lean': np.radians(24), 'radius': 0.178, 'flat': 0.150, 'wide': 0.0165, 'deep': 0.0150}
DIAL = {'at': (0.0, 0.945, -0.312), 'lean': np.radians(17), 'radius': 0.070, 'small': 0.034, 'aside': 0.128, 'drop': 0.008}
HOOD = {'half': 0.226, 'middle': -0.302, 'top': 0.101, 'low': 0.094, 'front': 0.806, 'back': 1.12, 'lip': 0.014}
STACK = {'at': (0.366, 0.757, -0.2915), 'back': np.radians(17), 'turn': np.radians(7), 'size': (0.268, 0.104), 'screen': (0.232, 0.076)}
BENCH = {'top': (0.768, -0.350), 'foot': (0.640, -0.452), 'left': 0.226, 'right': 0.506, 'end': (0.40, -0.515)}
VENTS = ((-0.372, 0.0), (0.592, 0.0), (1.086, 0.0))
VENT = {'radius': 0.043, 'y': 0.7480, 'z': -0.3065, 'back': np.radians(15), 'aim': 0.35, 'hole': 0.0425}
STRIP = {'z': -0.3555, 'tall': 0.0085, 'y': 0.7655}
SEAT_LINE = -0.70
EYE = (0.030, 0.090, -0.020)

PAD = ((1.56, -0.300), (1.42, -0.268), (1.24, -0.246), (1.05, -0.229), (0.92, -0.2225), (0.845, -0.2235), (0.806, -0.2325), (0.7885, -0.2475), (0.7895, -0.2620), (0.8010, -0.2690))
PANEL = ((0.8000, -0.2660), (0.7855, -0.2690), (0.7755, -0.2800), (0.7670, -0.3000), (0.7635, -0.3220), (0.7655, -0.3400), (0.7740, -0.3510))
UNDER = ((0.7760, -0.3590), (0.7690, -0.3650), (0.7680, -0.3820), (0.7800, -0.4250), (0.8150, -0.4900), (0.8700, -0.5700), (0.9600, -0.7200))


def across(side: float | Floats) -> Floats:
    return np.asarray(side, float)


def glass_low(s: Floats) -> Floats:
    k = GLASS['low']
    far = np.abs(s)
    return np.stack([MID + s * k['half'], k['y'] - k['sweep'] * far ** k['bend'], k['z'] + k['rise'] * far ** 2.5], -1)


def glass_high(s: Floats) -> Floats:
    k = GLASS['high']
    far = np.abs(s)
    return np.stack([MID + s * k['half'], k['y'] - k['sweep'] * far ** k['bend'], k['z'] - k['drop'] * far ** 2.4], -1)


def glass(s: Floats, t: Floats) -> Floats:
    low, high = glass_low(s), glass_high(s)
    way = unit(np.cross(np.array([1.0, 0, 0]), high - low))
    t = np.asarray(t, float)[..., None]
    return low + (high - low) * t + way * GLASS['bulge'] * np.sin(np.pi * t) * (1 - 0.6 * np.abs(s)[..., None] ** 3)


def wrap(x: Floats) -> Floats:
    far = np.abs(np.asarray(x, float) - MID)
    return -0.055 * ease(0.66, SILL, far)


def crown(x: Floats) -> Floats:
    far = (np.asarray(x, float) - MID) / SILL
    return 0.007 * (1 - far ** 2)


def sheet(profile: tuple[tuple[float, float], ...], xs: Floats, count: int, bend: float = 1.0) -> Floats:
    line = spline(np.array(profile), count)
    y = line[None, :, 0] + wrap(xs)[:, None] * bend
    far = np.abs(xs - MID) / SILL
    y = y - ((GLASS['low']['sweep'] * far ** GLASS['low']['bend'])[:, None] * ease(0.86, 1.50, line[:, 0])[None])
    z = line[None, :, 1] + crown(xs)[:, None] * ease(-0.40, -0.25, line[:, 1])[None]
    return np.stack([np.repeat(xs[:, None], count, 1), y, z], -1)


def along(points: Floats, column: float) -> tuple[Floats, Floats]:
    n = normals(points)
    n = np.where(n[..., 2:] + n[..., 1:2] * -0.3 < 0, -n, n)
    low = int(np.floor(column))
    share = column - low
    high = min(low + 1, points.shape[1] - 1)
    return points[:, low] * (1 - share) + points[:, high] * share, unit(n[:, low] * (1 - share) + n[:, high] * share)


def wheel_frame() -> Floats:
    lean = WHEEL['lean']
    return frame((1, 0, 0), (0, np.sin(lean), np.cos(lean)))


def dial_frame() -> Floats:
    lean = DIAL['lean']
    return frame((1, 0, 0), (0, np.sin(lean), np.cos(lean)))


def stack_frame() -> Floats:
    tilt = frame((1, 0, 0), (0, np.sin(STACK['back']), np.cos(STACK['back'])))
    return spin((0, 0, 1), -STACK['turn']) @ tilt


def vent_frame(x: float) -> Floats:
    tilt = frame((1, 0, 0), (0, np.sin(VENT['back']), np.cos(VENT['back'])))
    aim = np.arctan2(x, VENT['y']) * VENT['aim']
    return spin((0, 0, 1), -aim) @ tilt


def bench_frame() -> Floats:
    (y, z), (fy, fz) = BENCH['top'], BENCH['foot']
    return frame((1, 0, 0), (0, y - fy, z - fz))
