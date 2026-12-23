from __future__ import annotations

import numpy as np

from cockpit_dash import DASH, Fitting
from cockpit_plan import WHEEL
from cockpit_shape import Floats, Kit, ease, fan, grid, join, moved, oval, plate, resampled, ribbon, rounded, sweep, unit

RIM = {'count': 256, 'round': 26, 'soften': 0.012, 'power': 2.25, 'welt': 0.0007}
ZONES = (('Carbon', 65.0, 115.0), ('LeatherWheel', 115.0, 219.0), ('Suede', 219.0, 321.0), ('LeatherWheel', 321.0, 425.0))
MARK = 1.95
LAMPS = {'count': 8, 'from': 4.7, 'step': 3.05, 'size': (0.0064, 0.0036), 'bar': 16.6, 'tall': 0.0078}
HUB = {'wide': 0.052, 'tall': 0.047, 'deep': -0.034, 'top': -0.0045, 'power': 2.5, 'shift': -0.004}
FLAT = np.eye(3)


def rim_line() -> Floats:
    a = np.linspace(0, 2 * np.pi, 2880) + np.pi / 4
    x, y = WHEEL['radius'] * np.cos(a), -WHEEL['radius'] * np.sin(a)
    low = (y + WHEEL['flat'] - np.sqrt((y - WHEEL['flat']) ** 2 + RIM['soften'] ** 2)) / 2
    return resampled(np.stack([x, -low, np.zeros(len(a))], -1), RIM['count'] * 4 + 1)[:-1]


def angle_of(line: Floats) -> Floats:
    return np.degrees(np.unwrap(np.arctan2(line[:, 1], line[:, 0])))


def stretch(line: Floats, start: float, stop: float, count: int) -> Floats:
    whole = np.concatenate([line, line, line[:1]])
    turn = angle_of(whole)
    turn -= 360 * np.floor(turn[0] / 360)
    at = np.linspace(start if start >= turn[0] else start + 360, stop if start >= turn[0] else stop + 360, count)
    return np.stack([np.interp(at, turn, whole[:, k]) for k in range(3)], -1)


def swell(turn: Floats) -> Floats:
    side = np.abs((turn - 90 + 180) % 360 - 180)
    grip = ease(26, 44, side) * (1 - ease(104, 126, side))
    rest = np.exp(-((side - 58) / 9) ** 2)
    return np.stack([1 + 0.085 * grip + 0.05 * rest, 1 + 0.12 * grip + 0.07 * rest], -1)


def section(grow: float = 0.0) -> Floats:
    return oval(WHEEL['wide'] + grow, WHEEL['deep'] + grow, RIM['round'], RIM['power'])


def skin(path: Floats, turn: Floats, around: float, lift: float) -> tuple[Floats, Floats]:
    way = unit(np.gradient(path, axis=0))
    side = np.cross(way, np.array([0, 0, 1.0]))
    size = swell(turn)
    c, s = np.cos(np.radians(around)), np.sin(np.radians(around))
    power = 2 / RIM['power']
    wide, deep = WHEEL['wide'] * np.sign(c) * abs(c) ** power, WHEEL['deep'] * np.sign(s) * abs(s) ** power
    at = path + side * (wide * size[:, :1]) + np.array([0, 0, 1.0]) * (deep * size[:, 1:])
    out = unit(side * (np.sign(wide) * abs(wide / WHEEL['wide']) ** (RIM['power'] - 1) / WHEEL['wide']) + np.array([0, 0, 1.0]) * (np.sign(deep) * abs(deep / WHEEL['deep']) ** (RIM['power'] - 1) / WHEEL['deep']))
    return at + out * lift, out


def rim(kit: Kit) -> None:
    line = rim_line()
    for material, start, stop in ZONES:
        count = int((stop - start) / 360 * RIM['count']) + 2
        turn = np.linspace(start, stop, count)
        path = stretch(line, start, stop, count)
        kit.add('Wheel', material, sweep(path, section(), (0, 0, 1), swell(turn), caps=False))
        near = np.linspace(start - 0.55, start + 0.55, 5)
        welt = np.stack([np.interp(np.arange(5), [0, 1, 2, 3, 4], [0, 0.8, 1, 0.8, 0]) * 0.055 + 1.0] * 2, -1) * swell(near)
        kit.add('Wheel', 'LeatherDark', sweep(stretch(line, start - 0.55, start + 0.55, 5), section(), (0, 0, 1), welt, caps=False))
        if material == 'Carbon':
            continue
        inner = np.linspace(start + 1.4, stop - 1.4, count)
        seam, out = skin(stretch(line, start + 1.4, stop - 1.4, count), inner, 152.0, 0.0)
        kit.add('Wheel', 'StitchCross', ribbon(seam, out, 0.0098, 0.0005, 0.036))
    band = np.linspace(90 - MARK, 90 + MARK, 9)
    raised = np.stack([1.0 + 0.045 * np.minimum(1, np.sin(np.linspace(0, np.pi, 9)) * 4)] * 2, -1)
    kit.add('Wheel', 'Mark', sweep(stretch(line, 90 - MARK, 90 + MARK, 9), section(), (0, 0, 1), raised, caps=False))


def lamps(kit: Kit) -> None:
    line = rim_line()
    for sign in (-1, 1):
        turn = np.linspace(90 + sign * (MARK + 0.7), 90 + sign * LAMPS['bar'], 26)
        turn = turn if sign > 0 else turn[::-1]
        path = stretch(line, float(turn[0]), float(turn[-1]), 26)
        at, out = skin(path, turn, 96.0, 0.0002)
        kit.add('Wheel', 'Gloss', sweep(at, rounded(np.array([[-LAMPS['tall'] / 2, -0.002], [LAMPS['tall'] / 2, -0.002], [LAMPS['tall'] / 2, 0.0013], [-LAMPS['tall'] / 2, 0.0013]]), 0.0009, 3), out), sharp=50)
    for i in range(LAMPS['count']):
        side = -1 if i < LAMPS['count'] // 2 else 1
        step = LAMPS['count'] // 2 - 1 - i if side < 0 else i - LAMPS['count'] // 2
        turn = 90 - side * (LAMPS['from'] + step * LAMPS['step'])
        path = stretch(line, turn - 0.5, turn + 0.5, 3)
        at, out = skin(path, np.full(3, turn), 96.0, 0.0013)
        way = unit(path[2] - path[0])
        basis = np.stack([-way, np.cross(out[1], -way), out[1]], 1)
        wide, tall = LAMPS['size']
        lens = plate(rounded(np.array([[-wide / 2, -tall / 2], [wide / 2, -tall / 2], [wide / 2, tall / 2], [-wide / 2, tall / 2]]), 0.0014, 5), 0.0012, 0.0007, 3)
        lens.uv = np.full_like(lens.uv, (i + 0.5) / LAMPS['count'])
        kit.add('Wheel', 'Led', moved(lens, basis, at[1]))


def hub(kit: Kit) -> None:
    ring = oval(HUB['wide'], HUB['tall'], 72, HUB['power'])
    ring = ring * (1 - 0.10 * ease(0, -0.045, ring[:, 1]))[:, None] + np.array([0, HUB['shift']])
    rows = []
    for far, lift in ((1.0, 0.0), (1.0, 0.42), (0.985, 0.62), (0.955, 0.76), (0.90, 0.865), (0.82, 0.92), (0.70, 0.955), (0.55, 0.978), (0.38, 0.992), (0.20, 1.0)):
        rows.append(np.c_[ring * far, np.full(72, HUB['deep'] + (HUB['top'] - HUB['deep']) * lift)])
    stack = np.stack(rows)
    kit.add('Wheel', 'LeatherWheel', join(grid(stack, True), fan(stack[-1])), sharp=70)
    seam = np.c_[ring * 0.80, np.full(72, HUB['deep'] + (HUB['top'] - HUB['deep']) * 0.9275)]
    kit.add('Wheel', 'StitchAccent', ribbon(seam, np.c_[ring * 1.6, np.full(72, 1.0)], DASH['seam'] * 0.62, 0.0006, DASH['seam_tile'], closed=True))
    a = np.linspace(0, 2 * np.pi, 6, endpoint=False) + np.pi / 6
    six = np.stack([np.cos(a), np.sin(a)], -1)
    badge = rounded(six * 0.0150, 0.0022, 4) + np.array([0, HUB['shift'] + 0.004])
    kit.add('Wheel', 'Metal', moved(plate(badge, 0.0032, 0.0009, 3), None, (0, 0, HUB['top'] - 0.0010)), sharp=30)
    face = rounded(six * 0.0118, 0.0018, 4) + np.array([0, HUB['shift'] + 0.004])
    kit.add('Wheel', 'Mark', moved(plate(face, 0.0014, 0.0004, 2), None, (0, 0, HUB['top'] + 0.0014)), sharp=30)
    column = [(0.040, -0.052), (0.047, -0.060), (0.052, -0.10), (0.052, -0.36)]
    a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
    tube = np.stack([np.stack([r * 1.12 * np.cos(a), r * np.sin(a) - 0.004, np.full(48, z)], -1) for r, z in column])
    kit.add('Column', 'Plastic', grid(tube, True, flip=True))


def wheel(kit: Kit) -> list[Fitting]:
    rim(kit)
    lamps(kit)
    hub(kit)
    fits = [Fitting('WheelFrame', 'Wheel', FLAT, (0.0, 0.0, 0.0), 0.05)]
    for side in (-1, 1):
        fits += [
            Fitting('WheelPod', 'Wheel', FLAT if side > 0 else np.diag([-1.0, 1.0, 1.0]), (side * 0.0800, -0.0170, -0.0045), 0.016),
            Fitting('WheelButtonRed' if side < 0 else 'WheelButton', 'Wheel', FLAT, (side * 0.0690, -0.0090, -0.0010), 0.006),
            Fitting('WheelButton' if side < 0 else 'WheelButtonRed', 'Wheel', FLAT, (side * 0.0690, -0.0260, -0.0010), 0.006),
            Fitting('WheelRocker', 'Wheel', FLAT, (side * 0.0910, -0.0175, -0.0010), 0.006),
        ]
    for x, y in ((-0.036, -0.040), (0.036, -0.040), (-0.050, 0.016), (0.050, 0.016)):
        fits.append(Fitting('Bolt', 'Wheel', FLAT, (x * 0.98, y, -0.0172), 0.003))
    fits.append(Fitting('WheelRotary', 'Wheel', FLAT, (0.0, -0.0790, -0.0110), 0.013))
    fits.append(Fitting('PaddleUp', 'PaddleUp', FLAT, (0.0, 0.0, 0.0), 0.004))
    fits.append(Fitting('PaddleDown', 'PaddleDown', FLAT, (0.0, 0.0, 0.0), 0.004))
    return fits
