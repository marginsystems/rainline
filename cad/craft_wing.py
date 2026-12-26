from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from build123d import Face, Solid, Wire
from craft_shapes import GAP, GROOVE, INNER_STOPS, LAMPS, LINES, PLAIN, SMALL, WING, Blade, Ring, add, barrel, bevel, both, facing, lerp, ovals, pad, screw, skin, slab, stations_at, tray
from craft_sheets import Pair, Triple, pole, spaced, turnings
from helicopter import MM, plus, rod, spot, unit, way

UPRIGHT = (0.0, 1.0, 0.0)
STRIP = 0.03


def wing_blade(outer: bool) -> Blade:
    stations = WING['stations'][2:] if outer else WING['stations'][:3]
    row = lambda x: stations_at(stations, x)
    return Blade(lambda x, c: (row(x)[2], row(x)[3]), lambda x: row(x)[4], lambda x, c, z, t: (x, row(x)[1] + t, z), WING['camber'])


INNER, OUTER = wing_blade(False), wing_blade(True)


def flat(px: float, py: float, pz: float) -> Triple:
    return (px, py, pz)


def surface(node: str, blade: Blade, near: float, far: float, flap: tuple[str, float, float], pods: Sequence[float], breaks: Sequence[float]) -> None:
    tail, (name, start, end) = WING['tail'], flap
    groove = lambda fine: GROOVE if fine else 0.0
    both(node, 'paint', 'skin', lambda fine: skin(blade, near, far, STRIP + 0.0015, tail, 'box', 11 if fine else 5, groove(fine), breaks))
    both(node, 'metal', 'leading edge', lambda fine: skin(blade, near, far, 0.0, STRIP, 'nose', 7 if fine else 4, groove(fine) * 0.4, breaks))
    for a, b in ((near, start - GAP), (end + GAP, far)):
        if b - a > 0.02:
            both(node, 'paint', 'trailing edge', lambda fine, a=a, b=b: skin(blade, a, b, tail + 0.0015, 1.0, 'tail', 4 if fine else 2, groove(fine), breaks))
    both(name, 'paint', 'moving surface', lambda fine: skin(blade, start, end, tail + 0.007, 1.0, 'flap', 5 if fine else 2, groove(fine) * 0.7))
    for x in pods:
        lead, trail = blade.edges(x, 0.5)
        shares, sizes = (0.64, 0.72, 0.81, 0.92, 1.03, 1.07), ((0.003, 0.004), (0.011, 0.016), (0.015, 0.022), (0.014, 0.019), (0.008, 0.01), (0.002, 0.003))
        rings = [Ring((x, blade.at(x, min(c, 1.0), -1)[1] - high * 0.45, lead - c * (lead - trail)), half, high) for c, (half, high) in zip(shares, sizes)]
        both(node, 'carbon', 'track fairing', lambda fine, rings=rings: ovals(rings, 10 if fine else 5, 9 if fine else 5))


def ribs(node: str, blade: Blade, near: float, far: float) -> None:
    at = lambda c: blade.at(near, c, 0)
    points = [*(blade.at(near, c, 0.97) for c in spaced(0.03, 0.92, 9)), *(blade.at(near, c, -0.97) for c in spaced(0.92, 0.03, 9))]
    plate = Solid.extrude(Face(Wire.make_polygon([spot(*point) for point in points], close=True)), way(far - near, 0, 0) * MM)
    holes = [rod((near - 0.05, at(c)[1], at(c)[2]), (near + 0.05, at(c)[1], at(c)[2]), r) for c, r in ((0.18, 0.017), (0.33, 0.021), (0.5, 0.021), (0.66, 0.016))]
    add(node, 'metal', 'end rib', plate.cut(*holes), (5.0, 0.72))


def covers(node: str, blade: Blade, places: Sequence[tuple[float, float, float]], wide: Pair) -> None:
    for x, start, end in places:
        lead, trail = blade.edges(x, 0.5)
        a, b, (left, right) = lead - start * (lead - trail), lead - end * (lead - trail), wide
        add(node, 'paint', 'access cover', pad(blade, x + left, x + right, a, b, 0.0014, 0.003, 1, 0.0012, 4))
        for z in (lerp(a, b, 0.08), lerp(a, b, 0.92)):
            for s in (x + left + 0.014, x + right - 0.014):
                here, out = facing(blade, s, z)
                add(node, 'metal', 'cover screw', screw(plus(here, out, 0.0014), out, 0.005, 0.0018))


def inner_wing() -> None:
    near, fold, (start, end) = WING['stations'][0][0], WING['hinge'][0], WING['flap']['span']
    surface('WingInner', INNER, near, fold - GAP, ('Flap', start, end), (1.78, 2.36), INNER_STOPS)
    ribs('WingInner', INNER, fold - 0.012, fold - 0.0015)
    covers('WingInner', INNER, ((1.66, 0.44, 0.66), (2.36, 0.2, 0.44)), (-0.11, 0.11))


def outer_wing() -> None:
    fold, (tip, level, lead, *_), (start, end) = WING['hinge'][0], WING['stations'][3], WING['aileron']['span']
    surface('WingOuter', OUTER, fold + GAP, tip - 0.012, ('Aileron', start, end), (3.2, 3.78), ())
    ribs('WingOuter', OUTER, fold + 0.0015, fold + 0.012)
    covers('WingOuter', OUTER, ((3.3, 0.24, 0.6),), (-0.09, 0.09))
    rail = WING['rail']
    rows = ((rail['ahead'], 0.003), (0.07, 0.015), (-0.05, 0.023), (-0.28, 0.0275), (-0.5, 0.0275), (rail['behind'] + 0.03, 0.0235))
    both('WingOuter', 'carbon', 'tip rail', lambda fine: ovals([Ring((tip + 0.004, level + 0.012, lead + z), size, size * 1.05) for z, size in rows], 14 if fine else 7, 11 if fine else 6))
    x, y, _ = WING['winglet']['hinge']
    for z in (-0.38, -0.74):
        add('WingOuter', 'metal', 'winglet hinge', pole((x, y, z + 0.03), (x, y, z - 0.03), 0.0095, 9))
    lamp('WingOuter', 'LampWing', LAMPS['wing'], lead + rail['behind'] + 0.034)


def lamp(node: str, lens: str, sheet: dict, start: float) -> None:
    (x, y, z), radius, long = sheet['at'], sheet['radius'], sheet['long']
    ring = [(radius + 0.0005, start), (radius + 0.0062, start), (radius + 0.0062, z + 0.006), (radius + 0.004, z + 0.001), (radius + 0.0005, z + 0.001)]
    both(node, 'metal', 'lamp bezel', lambda fine: turnings(ring if fine else [ring[0], ring[1], ring[3]], (x, y, 0.0), (0.0, 0.0, 1.0), 18 if fine else 8))
    dome = lambda count, size: [(0.0004, z + 0.012), *((size * math.cos(math.pi / 2 * i / count), z - long * math.sin(math.pi / 2 * i / count)) for i in range(count)), (0.0004, z - long)]
    both(lens, 'carbon', 'lamp lens', lambda fine: turnings(dome(5, radius) if fine else dome(3, radius * 1.3), (x, y, 0.0), (0.0, 0.0, 1.0), 16 if fine else 8))


def fold_joint() -> None:
    hx, hy, _ = WING['hinge']
    for z in WING['lugs']:
        for node, blade, hand in (('WingInner', INNER, 1), ('WingOuter', OUTER, -1)):
            x = lambda away: hx - hand * away
            top = lambda away: blade.at(x(max(away, 0.004)), blade.share(x(max(away, 0.004)), z), 1)[1]
            tall = hy - top(0.02)
            shape = [(x(0.19), top(0.19) - 0.012), (x(0.012), top(0.012) - 0.02), (x(-0.021), hy - 0.012), (x(-0.021), hy + 0.012), (x(-0.006), hy + 0.021), (x(0.02), hy + 0.018), (x(0.085), top(0.085) + tall * 0.42 + 0.004), (x(0.17), top(0.17) + 0.01)]
            for off, wide in (((-0.036, 0.022), (0.036, 0.022)) if hand > 0 else ((0.0, 0.044),)):
                a, b = z + off - wide / 2, z + off + wide / 2
                both(node, 'metal', 'hinge ear', lambda fine, a=a, b=b, shape=shape: slab(shape, flat, a, b, 0.0022, 0.007, 1) if fine else slab(shape, flat, a, b, 0.0022))
                add(node, 'metal', 'hinge eye', barrel((hx, hy, a - 0.0025), (hx, hy, b + 0.0025), 0.0228, 14, 0.0018))
            near, far = sorted((x(0.028), x(0.215)))
            both(node, 'metal', 'hinge foot', lambda fine, near=near, far=far, blade=blade: pad(blade, near, far, z + 0.066, z - 0.066, 0.006, 0.004, 1, 0.0018, 4 if fine else 2))
            for away in (0.052, 0.195):
                for side in (-0.053, 0.053):
                    here, out = facing(blade, x(away), z + side)
                    add(node, 'metal', 'hinge bolt', screw(plus(here, out, 0.006), out, 0.0078, 0.0058))
        add('WingInner', 'metal', 'hinge pin', [screw((hx, hy, z + 0.05), (0, 0, 1), 0.0165, 0.012), screw((hx, hy, z - 0.05), (0, 0, -1), 0.0165, 0.012)])
    for place, pins in LINES['rams'].items():
        a, b = tuple(pins['body']), tuple(pins['rod'])
        ahead, z = unit(tuple(np.subtract(b, a))), a[2]
        add('WingInner', 'carbon', 'ram bed', pad(INNER, a[0] - 0.07, hx - 0.03, z + 0.038, z - 0.038, 0.0035, 0.003))
        for node, blade, at in (('WingInner', INNER, a), ('WingOuter', OUTER, b)):
            top = lambda x: blade.at(x, blade.share(x, z), 1)[1]
            shape = [(at[0] - 0.05, top(at[0] - 0.05) - 0.008), (at[0] + 0.05, top(at[0] + 0.05) - 0.008), (at[0] + 0.015, at[1] + 0.012), (at[0], at[1] + 0.016), (at[0] - 0.015, at[1] + 0.012)]
            for off in (-0.026, 0.026):
                add(node, 'metal', 'ram ear', slab(shape, flat, z + off - 0.006, z + off + 0.006, 0.0014))
            add(node, 'metal', 'ram pin', [screw((at[0], at[1], z + 0.032), (0, 0, 1), 0.0115, 0.006), screw((at[0], at[1], z - 0.032), (0, 0, -1), 0.0115, 0.006)])
        on = lambda along: plus(a, ahead, along)
        over = lambda along, up: plus(on(along), UPRIGHT, up)
        body = [barrel(on(0.05), on(0.385), 0.0185, 12), barrel(on(0.385), on(0.415), 0.0225, 12, 0.002), barrel(on(0.03), on(0.05), 0.0222, 12, 0.002), barrel((a[0], a[1], z - 0.017), (a[0], a[1], z + 0.017), 0.0155, 9)]
        feed = [pole(over(0.07, 0.01), over(0.07, 0.028), 0.0062, 6), pole(over(0.36, 0.01), over(0.36, 0.028), 0.0062, 6), pole(over(0.07, 0.026), over(0.36, 0.026), 0.0042, 5)]
        add(f'FoldRam{place}', 'metal', 'ram body', body, PLAIN, pole(on(0.01), on(0.41), 0.02, 7))
        add(f'FoldRam{place}', 'metal', 'ram feed', feed)
        add(f'FoldRod{place}', 'metal', 'ram rod', [pole(plus(b, ahead, -0.34), plus(b, ahead, -0.016), 0.0105, 10), barrel((b[0], b[1], z - 0.017), (b[0], b[1], z + 0.017), 0.0155, 9), barrel(plus(b, ahead, -0.05), plus(b, ahead, -0.018), 0.0145, 10)], PLAIN, pole(plus(b, ahead, -0.34), b, 0.0115, 6))


def swing_pivot() -> None:
    (x, y, z), drum, yoke = WING['pivot'], WING['drum'], WING['yoke']
    radius, low, high = drum['radius'], drum['low'], drum['high']
    body = [(0.0004, low), (radius - 0.02, low), (radius - 0.013, low + 0.007), (radius - 0.013, high - 0.034), (radius, high - 0.027), (radius, high - 0.006), (radius - 0.005, high), (0.062, high), (0.057, high - 0.006), (0.041, high - 0.006), (0.036, high - 0.0005), (0.0004, high - 0.0005)]
    both('WingInner', 'metal', 'pivot drum', lambda fine: turnings(body if fine else [body[i] for i in (0, 1, 4, 6, 11)], (x, 0.0, z), UPRIGHT, 36 if fine else 14))
    top = INNER.at(x, INNER.share(x, z), 1)[1]
    seat = [(radius - 0.004, top - 0.03), (radius + 0.03, top - 0.03), (radius + 0.03, top + 0.004), (radius + 0.022, top + 0.013), (radius - 0.004, top + 0.013)]
    both('WingInner', 'carbon', 'pivot seat', lambda fine: turnings(seat, (x, 0.0, z), UPRIGHT, 36 if fine else 14))
    for i in range(12):
        turn = math.tau * (i + 0.5) / 12
        add('WingInner', 'metal', 'pivot bolt', screw((x + math.cos(turn) * 0.077, high, z + math.sin(turn) * 0.077), UPRIGHT, 0.0072, 0.0048))
    size, (near, far) = yoke['radius'], yoke['reach']
    eye = [(x + math.cos(turn) * size, z + math.sin(turn) * size) for turn in spaced(-math.radians(112), math.radians(112), 19)]
    outline = [*eye, (x - near, z + 0.062), (x - far, z + 0.055), (x - far, z - 0.055), (x - near, z - 0.062)]
    for (bottom, over), name in ((yoke['top'], 'yoke top'), (yoke['bottom'], 'yoke bottom')):
        plate = tray(outline, 0.004, bottom, over)
        hole = rod((x, bottom - 0.02, z), (x, over + 0.02, z), 0.064)
        add('WingYoke', 'metal', name, bevel(plate.cut(hole), 0.0022), SMALL, slab([(x + math.cos(turn) * size, z + math.sin(turn) * size) for turn in spaced(-math.radians(112), math.radians(112), 7)] + outline[-4:], lambda px, along, py: (px, py, along), bottom, over, 0.002))
    add('WingYoke', 'metal', 'yoke web', slab([(x - 0.16, yoke['bottom'][1] - 0.002), (x - far, yoke['bottom'][1] - 0.002), (x - far, yoke['top'][0] + 0.002), (x - 0.16, yoke['top'][0] + 0.002)], flat, z - 0.012, z + 0.012, 0.003))
    for side in (-0.082, 0.082):
        add('WingYoke', 'metal', 'yoke bolt', screw((x - 0.055, yoke['top'][1], z + side), UPRIGHT, 0.0085, 0.0062))


def winglet() -> None:
    sheet, station = WING['winglet'], WING['stations'][3]
    turn, tall = math.radians(sheet['cant']), sheet['height']
    along, out = (math.cos(turn), math.sin(turn), 0.0), (-math.sin(turn), math.cos(turn), 0.0)
    x, y = station[0] + 0.004, station[1] + 0.014

    def edges(s: float, c: float) -> tuple[float, float]:
        share = s / tall
        return lerp(sheet['root'][0], sheet['tip'][0], share), lerp(sheet['root'][1], sheet['tip'][1], share)

    blade = Blade(edges, lambda s: lerp(sheet['thick'][0], sheet['thick'][1], s / tall), lambda s, c, z, t: plus(plus((x, y, z), along, s), out, t))
    both('Winglet', 'paint', 'winglet skin', lambda fine: skin(blade, 0.012, tall - 0.05, 0.05, 1.0, 'tail', 8 if fine else 4, 0.0012 if fine else 0.0))
    both('Winglet', 'metal', 'winglet edge', lambda fine: skin(blade, 0.012, tall - 0.05, 0.0, 0.048, 'nose', 5 if fine else 3, 0.0))
    both('Winglet', 'carbon', 'winglet cap', lambda fine: skin(blade, tall - 0.048, tall, 0.0, 1.0, 'whole', 9 if fine else 5, 0.0012 if fine else 0.0))


WING_STEPS = (inner_wing, outer_wing, fold_joint, swing_pivot, winglet)
