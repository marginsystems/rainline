from __future__ import annotations

import json
import math
import sys
import time
import traceback
from collections.abc import Sequence
from pathlib import Path

import numpy as np
from build123d import Shape, SkipClean
from craft_shapes import ARCH, BOW, CANARD, COARSE, FIN, GROOVE, INTAKE, JET, KEEL, LAMPS, PIECES, PLAIN, SHEET, SPONSON, TRANSOM, Blade, Ring, add, bar, barrel, both, faired, lerp, outline, ovals, screw, skin, slab, stack
from craft_sheets import Pair, Sheet, Triple, arced, chamfered, loft, pole, pushed, shaded, spaced, turnings
from craft_wing import WING_STEPS, lamp
from helicopter import faces_of, plus, unit

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'out/cad')


def fins() -> None:
    turn, (bx, by), top, foot = math.radians(FIN['cant']), FIN['base'], FIN['height'], FIN['foot']
    up, out = (math.sin(turn), math.cos(turn), 0.0), (math.cos(turn), -math.sin(turn), 0.0)
    height = lambda s, c: lerp(lerp(foot[0], foot[1], c), top, s)

    def edges(s: float, c: float) -> tuple[float, float]:
        share = height(s, c) / top
        return lerp(FIN['lead'][0], FIN['lead'][1], share), lerp(FIN['trail'][0], FIN['trail'][1], share)

    blade = Blade(edges, lambda s: lerp(FIN['thick'][0], FIN['thick'][1], s), lambda s, c, z, t: plus(plus((bx, by, z), up, height(s, c)), out, t), 0.0, top)
    rudder, share, crown = FIN['rudder'], FIN['rudder']['share'], 0.94
    at = lambda h: (h - lerp(foot[0], foot[1], share)) / (top - lerp(foot[0], foot[1], share))
    low, high = at(rudder['from']), at(rudder['to'])
    groove = lambda fine: GROOVE if fine else 0.0
    both('Fin', 'paint', 'fin skin', lambda fine: skin(blade, 0.0, crown, 0.075, share, 'box', 7 if fine else 3, groove(fine)))
    both('Fin', 'carbon', 'fin edge', lambda fine: skin(blade, 0.0, crown, 0.0, 0.0735, 'nose', 7 if fine else 3, 0.0))
    both('Fin', 'carbon', 'fin cap', lambda fine: skin(blade, crown + 0.004, 1.0, 0.0, 1.0, 'whole', 10 if fine else 5, groove(fine)))
    for a, b in ((0.0, low - 0.006), (high + 0.006, crown)):
        both('Fin', 'paint', 'fin trailing edge', lambda fine, a=a, b=b: skin(blade, a, b, share + 0.0015, 1.0, 'tail', 4 if fine else 2, groove(fine)))
    both('Rudder', 'carbon', 'rudder', lambda fine: skin(blade, low, high, share + 0.013, 1.0, 'flap', 5 if fine else 2, 0.0016 if fine else 0.0))
    for h in (lerp(low, high, 0.16), lerp(low, high, 0.84)):
        for side in (-1, 1):
            run = [blade.at(h, c, side, side * 0.0025) for c in (share - 0.09, share - 0.03, share + 0.03, share + 0.12)]
            for piece in zip(run, run[1:]):
                add('Fin', 'metal', 'rudder hinge', bar(piece[0], piece[1], up, 0.007, 0.02))
    boot = (0.075, 0.095, 0.115)
    level = lambda h: (h - lerp(foot[0], foot[1], 0.5)) / (top - lerp(foot[0], foot[1], 0.5))
    both('Fin', 'metal', 'fin boot', lambda fine: loft([outline(blade, level(h), 0.0, 1.0, 'whole', 9 if fine else 5, 0.0, -grow) for h, grow in ((boot[0], 0.007), (boot[1], 0.006), (boot[2], 0.0005))], False, False))
    x, y, z = LAMPS['tail']['at']
    pod = [Ring((x, y, z + away), size, size) for away, size in ((0.26, 0.002), (0.2, 0.011), (0.11, 0.0195), (0.03, 0.0222), (0.006, 0.0222))]
    both('Fin', 'carbon', 'light pod', lambda fine: ovals(pod, 14 if fine else 7, 9 if fine else 5))
    lamp('Fin', 'LampTail', LAMPS['tail'], z + 0.02)


def canards() -> None:
    near, far, rise, (x0, y0, z0) = CANARD['root'], CANARD['tip'], CANARD['rise'], CANARD['at']

    def edges(x: float, c: float) -> tuple[float, float]:
        share = (x - x0) / (far - x0)
        return lerp(CANARD['lead'][0], CANARD['lead'][1], share), lerp(CANARD['trail'][0], CANARD['trail'][1], share)

    blade = Blade(edges, lambda x: lerp(CANARD['thick'][0], CANARD['thick'][1], (x - x0) / (far - x0)), lambda x, c, z, t: (x, y0 + (x - x0) * rise + t, z))
    both('Canard', 'paint', 'canard skin', lambda fine: skin(blade, near, far - 0.04, 0.1, 1.0, 'tail', 8 if fine else 3, 0.0014 if fine else 0.0))
    both('Canard', 'carbon', 'canard edge', lambda fine: skin(blade, near, far - 0.04, 0.0, 0.098, 'nose', 6 if fine else 3, 0.0))
    both('Canard', 'carbon', 'canard cap', lambda fine: skin(blade, far - 0.037, far, 0.0, 1.0, 'whole', 9 if fine else 4, 0.0012 if fine else 0.0))
    line = unit((1.0, rise, 0.0))
    both('Canard', 'metal', 'canard spindle', lambda fine: barrel(plus((x0, y0, z0), line, -0.05), plus((x0, y0, z0), line, 0.075), 0.034, 18 if fine else 9, 0.004))


SCOOP = ((-0.3, 0.485, 0.805, 1.1), (-0.5, 0.482, 0.81, 1.118), (-0.72, 0.49, 0.806, 1.116), (-0.9, 0.51, 0.785, 1.1), (-1.03, 0.54, 0.75, 1.068))


def intakes() -> None:
    def loop(row: Sequence[float], by: float, inside: float, steps: int) -> list[Triple]:
        z, low, high, wide = row
        flat = [(inside, low + by), (wide - 0.03 - by, low + by), (wide - by, low + 0.07), (wide - by, high - 0.08), (wide - 0.045 - by, high - by), (inside, high - by)]
        return [(x, y, z) for x, y in arced(flat, 0.03, steps)]

    front = SCOOP[0]
    rows = lambda fine: faired(SCOOP, 9 if fine else 4)
    steps = lambda fine: 3 if fine else 1
    ahead = lambda row, by: (row[0] + by, *row[1:])
    both('Intake', 'paint', 'intake shell', lambda fine: loft([loop(row, 0.0, 0.84, steps(fine)) for row in rows(fine)]))
    both('Intake', 'carbon', 'intake lip', lambda fine: loft([loop(ahead(front, -0.002), 0.0, 0.84, steps(fine)), loop(ahead(front, 0.008), 0.0, 0.84, steps(fine)), loop(ahead(front, 0.016), 0.004, 0.836, steps(fine)), loop(ahead(front, 0.016), 0.01, 0.832, steps(fine)), loop(ahead(front, 0.008), 0.0145, 0.83, steps(fine)), loop(ahead(front, 0.001), 0.015, 0.83, steps(fine))], False, False))
    both('Intake', 'carbon', 'intake duct', lambda fine: loft([loop(ahead(front, 0.002), 0.015, 0.83, steps(fine)), loop(ahead(front, 0.0008), 0.024, 0.83, steps(fine)), loop(ahead(front, 0.0005), 0.03, 0.83, steps(fine))], False, True))
    for y in (0.555, 0.615, 0.675, 0.735):
        add('Intake', 'metal', 'intake vane', bar((0.86, y, -0.292), (1.085, y, -0.292), (0, 1, 0), 0.02, 0.006, 0.0012))


def around(turn: float, radius: float, z: float) -> Triple:
    return (JET['at'][0] + math.sin(turn) * radius, JET['at'][1] + math.cos(turn) * radius, z)


def nozzle() -> None:
    centre, collar, tube, petals, rods = JET['at'], JET['collar'], JET['tube'], JET['petals'], JET['rods']
    (inner, outer), front, back = collar['radius'], collar['from'], collar['to']
    whole = lambda profile, count: turnings(profile, (centre[0], centre[1], 0.0), (0.0, 0.0, 1.0), count)
    ring = [(inner, front), (outer, front), (outer, back + 0.03), (outer - 0.004, back + 0.013), (outer - 0.014, back), (inner + 0.01, back), (inner, back + 0.01)]
    both('Collar', 'carbon', 'collar', lambda fine: whole(ring if fine else [ring[i] for i in (0, 1, 2, 4, 5)], 44 if fine else 18))
    add('Collar', 'metal', 'collar rim', whole([(inner - 0.005, back + 0.05), (inner + 0.006, back + 0.05), (inner + 0.006, back - 0.004), (inner + 0.002, back - 0.007), (inner - 0.005, back - 0.004)], 44))
    for i in range(18):
        add('Collar', 'metal', 'collar bolt', screw(around(math.tau * (i + 0.5) / 18, (inner + outer) / 2 + 0.004, back + 0.002), (0, 0, -1), 0.0066, 0.0055))
    radius, start, end, floor = tube['radius'], tube['from'], tube['to'], JET['floor']
    pipe = [(radius - 0.016, start), (radius, start), (radius, end + 0.02), (radius - 0.004, end), (radius - 0.016, end)]
    both('Nozzle', 'metal', 'jet pipe', lambda fine: whole(pipe if fine else [pipe[i] for i in (0, 1, 3, 4)], 44 if fine else 18))
    for z in (end + 0.03, end + 0.06):
        add('Nozzle', 'metal', 'pipe rib', whole([(radius - 0.002, z - 0.006), (radius + 0.005, z), (radius - 0.002, z + 0.006)], 36))
    both('Nozzle', 'carbon', 'pipe floor', lambda fine: whole([(0.0005, floor + 0.012), (radius - 0.012, floor + 0.012), (radius - 0.012, floor), (0.0005, floor)], 28 if fine else 12))
    cone = [(0.0005, end - 0.075), (0.014, end - 0.062), (0.029, end - 0.028), (0.041, end + 0.012), (0.05, end + 0.06), (0.054, floor), (0.054, floor + 0.01), (0.0005, floor + 0.01)]
    both('Nozzle', 'metal', 'tail cone', lambda fine: whole(cone if fine else [cone[i] for i in (0, 2, 4, 6, 7)], 20 if fine else 9))
    for size in (0.105, 0.158, 0.21):
        z = floor - 0.04
        add('Nozzle', 'metal', 'flame holder', whole([(size - 0.011, z - 0.013), (size, z + 0.013), (size + 0.011, z - 0.013), (size, z + 0.004)], 28))
    for i in range(10):
        turn = math.tau * i / 10
        add('Nozzle', 'metal', 'flame strut', bar(around(turn, 0.048, floor - 0.03), around(turn, radius - 0.016, floor - 0.03), (0, 0, 1), 0.007, 0.02))
    slope, (hub, hinge), long, thick = math.tan(math.radians(petals['drawn'])), petals['hinge'], petals['length'], petals['thick']

    def leaf(rows: Sequence[Pair], lower: float, thin: float, steps: int, soft: float) -> Sheet:
        def row(away: float, half: float, shrink: float) -> list[Triple]:
            size, turn = hub - away * slope - lower, math.radians(half)
            e = soft / size
            over = [around(t, size + thin / 2 - shrink, hinge - away) for t in spaced(-turn + e, turn - e, steps)]
            under = [around(t, size - thin / 2 + shrink, hinge - away) for t in spaced(turn - e, -turn + e, steps)]
            return over + ([around(turn, size, hinge - away)] if soft > 0 else []) + under + ([around(-turn, size, hinge - away)] if soft > 0 else [])
        last = len(rows) - 1
        return loft([row(away, half, thin * 0.25 if i == last and soft > 0 else 0.0) for i, (away, half) in enumerate(rows)])

    both('Petal0', 'metal', 'petal', lambda fine: leaf(((0.0, 12.6), (long * 0.4, 12.3), (long * 0.78, 11.9), (long * 0.985, 7.4), (long, 6.6)) if fine else ((0.0, 13.0), (long * 0.78, 12.2), (long, 6.6)), 0.0, thick, 5 if fine else 2, 0.0025 if fine else 0.0))
    for half in (-7.6, 7.6):
        turn = math.radians(half)
        at = lambda away: around(turn, hub - away * slope + thick / 2 + 0.004, hinge - away)
        add('Petal0', 'metal', 'petal rib', bar(at(0.015), at(long * 0.74), (math.sin(turn), math.cos(turn), 0), 0.005, 0.012, 0.0014))
    for away in (long * 0.24, long * 0.5, long * 0.73):
        at = lambda half: around(math.radians(half), hub - away * slope + thick / 2 + 0.002, hinge - away)
        add('Petal0', 'metal', 'petal stiffener', bar(at(-7.6), at(7.6), (0, 1, 0), 0.005, 0.007))
    tie = around(0.0, rods['to'][0], rods['to'][1])
    under = hub - (hinge - rods['to'][1]) * slope
    for off in (-0.012, 0.012):
        add('Petal0', 'metal', 'petal ear', bar((off, centre[1] + under, tie[2]), (off, tie[1] + 0.007, tie[2]), (0, 0, 1), 0.006, 0.026, 0.0012))
    add('Petal0', 'metal', 'petal pin', pole((-0.02, tie[1], tie[2]), (0.02, tie[1], tie[2]), 0.0048, 7))
    add('Petal0', 'metal', 'petal knuckle', pole((-0.045, centre[1] + hub, hinge), (0.045, centre[1] + hub, hinge), 0.0075, 8))
    seal = lambda fine: leaf(((0.0, 6.0), (long * 0.72, 6.4), (long * 0.9, 3.4)), 0.0085, 0.005, 3 if fine else 2, 0.0)
    turn = math.tau / petals['count'] / 2
    c, q = math.cos(-turn), math.sin(-turn)

    def beside(made: Sheet) -> Sheet:
        x, y = made.v[:, 0] - centre[0], made.v[:, 1] - centre[1]
        return Sheet(np.stack([centre[0] + x * c - y * q, centre[1] + x * q + y * c, made.v[:, 2]], axis=1), made.t)

    both('Seal0', 'metal', 'seal', lambda fine: beside(seal(fine)))
    first = around(0.0, rods['from'][0], rods['from'][1])
    ahead = unit(tuple(np.subtract(tie, first)))
    add('PetalRod0', 'metal', 'petal ram', [pole(first, plus(first, ahead, 0.12), 0.0078, 8), pole(first, tie, 0.0046, 6), pole((-0.014, first[1], first[2]), (0.014, first[1], first[2]), 0.0085, 8), pole((-0.008, tie[1], tie[2]), (0.008, tie[1], tie[2]), 0.0085, 8)])


def arches() -> None:
    (low, high), half, inside = ARCH['level'], ARCH['half'], ARCH['inside']
    for node, z, wide in (('ArchDoorFront', ARCH['ahead'], ARCH['outside'][0]), ('ArchDoorRear', ARCH['behind'], ARCH['outside'][1])):
        flat = [(inside, z - half), (wide - 0.05, z - half), (wide, z - half + 0.09), (wide, z + half - 0.09), (wide - 0.05, z + half), (inside, z + half)]
        both(node, 'carbon', 'arch door', lambda fine, flat=flat: pushed(arced(flat, 0.045, 3) if fine else flat, lambda x, along, y: (x, y, along), low, high, 0.003 if fine else 0.0))
        for x in (inside + 0.12, inside + 0.3):
            add(node, 'metal', 'door rail', bar((x, low - 0.002, z - half + 0.03), (x, low - 0.002, z + half - 0.03), (0, 1, 0), 0.016, 0.006, 0.0012))


def hull_half(wide: float, deep: float, chine: float, deck: float, top: float | None = None) -> list[Pair]:
    skeg, rail, step = min(0.022, wide * 0.3), min(0.034, wide * 0.1), min(0.02, wide * 0.05)
    slope = (chine - deep) / max(wide - skeg, 1e-3)
    level = lambda x: deep + (x - skeg) * slope
    points = [(skeg, deep)]
    for share in (0.4, 0.72):
        x = wide * share
        points += [(x, level(x)), (x + step, level(x) - step * 0.12), (x + step, level(x + step))]
    return [*points, (wide - rail, level(wide - rail) - 0.004), (wide, level(wide - rail) - 0.004), (wide - 0.004, chine + 0.012), ((top if top is not None else wide - 0.012), deck)]


def mirrored(half: Sequence[Pair]) -> list[Pair]:
    return [*half, *((-x, y) for x, y in reversed(half))]


BOW_ROWS = ((1.42, 0.544, -0.19, 0.05, 0.112, 0.53), (1.8, 0.5, -0.172, 0.058, 0.112, 0.48), (2.12, 0.43, -0.13, 0.07, 0.113, 0.4), (2.4, 0.33, -0.066, 0.092, 0.128, 0.3), (2.62, 0.225, 0.0, 0.125, 0.172, 0.19), (2.8, 0.125, 0.07, 0.165, 0.222, 0.09), (2.91, 0.055, 0.135, 0.205, 0.252, 0.036), (2.96, 0.018, 0.195, 0.235, 0.268, 0.01))


def hull() -> None:
    wide, chine, deck, deep = KEEL['half'], KEEL['chine'], KEEL['deck'], KEEL['deep']
    rise = lambda z: deep + 0.05 * max(0.0, min(1.0, (z - 0.52) / 0.98)) ** 2
    for name, (back, front) in KEEL['sections'].items():
        shape = lambda fine, z: mirrored(hull_half(wide, rise(z), chine, deck))
        both(f'Keel{name}', 'carbon', 'hull section', lambda fine, back=back, front=front, name=name: stack([(z, shape(fine, z)) for z in spaced(back + 0.002, front - 0.002, (7 if fine else 3) if name == 'Fore' else 2)], 0.004 if fine else 0.0))
        add(f'Keel{name}', 'metal', 'keel shoe', bar((0, rise(back) - 0.001, back + 0.01), (0, rise(front) - 0.001, front - 0.01), (0, 1, 0), 0.03, 0.01, 0.002))
        for z in (back + 0.06, front - 0.06):
            for side in (-1, 1):
                add(f'Keel{name}', 'metal', 'lock', [barrel((side * (wide - 0.03), 0.095, z), (side * (wide + 0.008), 0.095, z), 0.016, 12, 0.003), screw((side * (wide + 0.008), 0.095, z), (side, 0, 0), 0.009, 0.004)])
    rows = lambda fine: faired(BOW_ROWS, 15 if fine else 8)
    both('Bow', 'carbon', 'bow hull', lambda fine: stack([(z, mirrored([*hull_half(half, low, side, side + 0.02)[:-1], (half - 0.003, side + 0.014)])) for z, half, low, side, _, _ in rows(fine)]))
    both('Bow', 'paint', 'bow deck', lambda fine: stack([(z, mirrored([(half - 0.003, side + 0.0155), (half - 0.006, lerp(side, high, 0.72)), (top, high)])) for z, half, _, side, high, top in rows(fine)]))
    keel = lambda z: next(row for row in faired(BOW_ROWS, 61) if row[0] >= z - 1e-6)[2]
    stops = (2.3, 2.45, 2.6, 2.72, 2.82, 2.9, 2.955)
    add('Bow', 'metal', 'stem band', loft([[(-0.012, keel(z) - 0.004, z + 0.004), (0.012, keel(z) - 0.004, z + 0.004), (0.012, keel(z) + 0.012, z - 0.004), (-0.012, keel(z) + 0.012, z - 0.004)] for z in stops]))
    for side in (-1, 1):
        add('Bow', 'metal', 'bow slide', bar((side * 0.42, 0.116, BOW['from'] + 0.02), (side * 0.36, 0.116, 2.2), (0, 1, 0), 0.03, 0.012, 0.002))


def stern() -> None:
    z, jets, side_on = TRANSOM['at'][2], TRANSOM['jets'], (0.0, 0.0, 1.0)
    wide, chine, deck, deep = KEEL['half'], KEEL['chine'], KEEL['deck'], KEEL['deep']
    both('Transom', 'carbon', 'transom plate', lambda fine: stack([(z + 0.018, mirrored(hull_half(wide, deep, chine, deck))), (z - 0.05, mirrored(hull_half(wide - 0.012, deep + 0.012, chine + 0.004, deck)))], 0.005 if fine else 0.0))
    flat = [(-0.44, z - 0.05), (0.44, z - 0.05), (0.4, z - 0.12), (-0.4, z - 0.12)]
    both('Transom', 'carbon', 'jet frame', lambda fine: slab(flat, lambda x, along, y: (x, y, along), -0.05, 0.146, 0.005, 0.012, 2) if fine else pushed(flat, lambda x, along, y: (x, y, along), -0.05, 0.146))
    radius, start, end = jets['radius'], jets['from'], jets['to']
    for side in (-1, 1):
        at = (side * jets['x'], jets['y'], 0.0)
        housing = [(radius - 0.026, z - 0.1), (radius, z - 0.1), (radius, z - 0.135), (radius - 0.01, z - 0.145), (radius - 0.01, start - 0.1), (radius - 0.004, start - 0.11), (radius - 0.004, start - 0.13), (radius - 0.02, start - 0.135), (radius - 0.026, start - 0.13)]
        both('Transom', 'metal', 'jet housing', lambda fine, at=at: turnings([housing[i] for i in ((0, 1, 2, 3, 4, 5, 6, 8) if fine else (0, 1, 6, 8))], at, side_on, 22 if fine else 10))
        for i in range(10):
            turn = math.tau * (i + 0.5) / 10
            add('Transom', 'metal', 'housing bolt', screw((at[0] + math.sin(turn) * (radius - 0.005), at[1] + math.cos(turn) * (radius - 0.005), z - 0.133), (0, 0, -1), 0.0055, 0.007))
        add('Transom', 'metal', 'steering ram', [pole((side * 0.07, 0.085, z - 0.1), (side * 0.12, 0.085, z - 0.24), 0.011, 10), pole((side * 0.12, 0.085, z - 0.24), (side * 0.165, 0.085, z - 0.34), 0.006, 8)])
    at = (jets['x'], jets['y'], 0.0)
    cone = [(0.06, start - 0.1), (0.069, start - 0.1), (0.069, start - 0.16), (0.06, end + 0.03), (0.063, end + 0.024), (0.063, end), (0.052, end), (0.05, end + 0.03)]
    both('WaterJet', 'metal', 'steering nozzle', lambda fine: turnings(cone if fine else [cone[i] for i in (0, 2, 5, 6)], at, side_on, 22 if fine else 10))
    bucket = [(0.076, end + 0.1), (0.084, end + 0.1), (0.092, end + 0.03), (0.088, end - 0.03), (0.08, end - 0.03), (0.084, end + 0.03)]
    both('WaterJet', 'carbon', 'bucket', lambda fine: turnings(bucket if fine else [bucket[i] for i in (0, 1, 3, 4)], at, side_on, 16 if fine else 7, math.radians(150), math.radians(-165)))
    for side in (-1, 1):
        add('WaterJet', 'metal', 'bucket pivot', barrel((at[0] + side * 0.06, at[1] + 0.004, end + 0.07), (at[0] + side * 0.093, at[1] + 0.004, end + 0.07), 0.013, 10, 0.002))
    add('WaterJet', 'metal', 'jet hub', turnings([(0.0005, start - 0.06), (0.018, start - 0.05), (0.022, start + 0.03), (0.0005, start + 0.03)], at, side_on, 12))


UPPER = ((-0.13, 0.004), (-0.13, 0.07), (-0.108, 0.13), (-0.092, 0.145), (0.052, 0.145), (0.086, 0.13), (0.13, 0.062), (0.13, 0.004))
LOWER = ((0.13, 0.0), (0.152, -0.006), (0.152, -0.018), (0.122, -0.026), (0.05, -0.086), (0.06, -0.098), (0.034, -0.1), (-0.028, -0.145), (-0.052, -0.145), (-0.122, -0.055), (-0.13, 0.0))


def beside(outline: Sequence[Pair], wide: float, tall: float, drift: float = 0.0, rise: float = 0.0) -> list[Pair]:
    x, y, _ = SPONSON['at']
    return [(x + px * wide + drift, y + py * tall + rise) for px, py in outline]


def sponsons() -> None:
    (back, front), nose, tail, (x, y, _) = SPONSON['main'], SPONSON['nose'], SPONSON['tail'], SPONSON['at']
    ahead = ((front - 0.12, 0.93, 0.93, 0.0, 0.0), (front + 0.1, 0.93, 0.93, 0.0, 0.0), (front + 0.36, 0.84, 0.88, -0.004, 0.006), (front + 0.58, 0.62, 0.7, -0.014, 0.03), (front + 0.74, 0.34, 0.42, -0.03, 0.062), (nose, 0.05, 0.08, -0.045, 0.088))
    behind = ((back + 0.14, 0.93, 0.93, 0.0, 0.0), (back - 0.35, 0.93, 0.93, 0.0, 0.0), (back - 0.8, 0.86, 0.8, -0.004, 0.022), (tail, 0.74, 0.62, -0.008, 0.05))
    for finish, shape, name in (('paint', UPPER, 'deck'), ('carbon', LOWER, 'hull')):
        cross = lambda fine, shape=shape: chamfered(shape, 0.004) if fine else shape
        both('Sponson', finish, f'sponson {name}', lambda fine, cross=cross: stack([(back, beside(cross(fine), 1, 1)), (front, beside(cross(fine), 1, 1))], 0.003 if fine else 0.0))
        both('SponsonNose', finish, f'nose {name}', lambda fine, shape=shape: stack([(row[0], beside(shape, *row[1:])) for row in faired(ahead, 11 if fine else 6)]))
        both('SponsonTail', finish, f'tail {name}', lambda fine, shape=shape: stack([(row[0], beside(shape, *row[1:])) for row in faired(behind, 6 if fine else 4)], 0.003 if fine else 0.0))
    around_ = [*UPPER, *LOWER[1:-1]]
    for z in (front - 0.03, back + 0.03):
        add('Sponson', 'metal', 'sponson band', stack([(z - 0.02, beside(around_, 1.02, 1.02)), (z + 0.02, beside(around_, 1.02, 1.02))], 0.0025))
    for z in (-0.72, -0.6, -0.2, 0.2, 0.6, 0.72):
        for side in (-0.082, 0.042):
            add('Sponson', 'metal', 'deck bolt', screw((x + side, y + 0.145, z), (0, 1, 0), 0.0068, 0.004))
    cover = [(x - 0.068, -0.5), (x + 0.028, -0.5), (x + 0.028, 0.14), (x - 0.068, 0.14)]
    add('Sponson', 'carbon', 'deck cover', pushed(arced(cover, 0.02, 3), lambda px, along, py: (px, py, along), y + 0.14, y + 0.149, 0.0018))
    add('SponsonTail', 'carbon', 'tail plate', stack([(tail - 0.01, beside(around_, 0.7, 0.58, -0.008, 0.05)), (tail + 0.006, beside(around_, 0.7, 0.58, -0.008, 0.05))], 0.0022))
    skeg = [(tail - 0.045, -0.12), (tail + 0.02, -0.02), (tail + 0.3, -0.05), (tail + 0.14, -0.13)]
    both('SponsonTail', 'carbon', 'skeg', lambda fine: pushed(skeg, lambda z, py, px: (px, y + py, z), x - 0.014, x + 0.004, 0.003 if fine else 0.0))
    for place, pins in SPONSON['arms'].items():
        a, b = tuple(pins['body']), tuple(pins['rod'])
        way_, z = unit(tuple(np.subtract(b, a))), a[2]
        add(f'Arm{place}', 'metal', 'arm tube', [barrel(a, plus(a, way_, 0.13), 0.026, 14, 0.002), barrel(plus(a, way_, 0.118), plus(a, way_, 0.14), 0.031, 14, 0.002), barrel((a[0], a[1], z - 0.045), (a[0], a[1], z + 0.045), 0.02, 10)], PLAIN, pole(a, plus(a, way_, 0.14), 0.028, 7))
        add(f'ArmRod{place}', 'metal', 'arm rod', [pole(plus(b, way_, -0.17), b, 0.0175, 12), barrel((b[0], b[1], z - 0.04), (b[0], b[1], z + 0.04), 0.021, 12), screw((b[0], b[1], z + 0.04), (0, 0, 1), 0.012, 0.006), screw((b[0], b[1], z - 0.04), (0, 0, -1), 0.012, 0.006)], PLAIN, pole(plus(b, way_, -0.17), b, 0.0185, 6))
        for off in (-0.054, 0.054):
            ear = [(b[0] - 0.022, b[1] - 0.026), (b[0] + 0.03, b[1] - 0.05), (b[0] + 0.03, b[1] + 0.05), (b[0] - 0.022, b[1] + 0.026)]
            add('Sponson', 'metal', 'arm ear', slab(ear, lambda px, py, pz: (px, py, pz), z + off - 0.009, z + off + 0.009, 0.002, 0.012, 1))


def write() -> None:
    made: list[dict] = []
    arrays: dict[str, np.ndarray] = {}
    for kind in ('light', 'full'):
        total, names = 0, {}
        for piece in PIECES:
            shapes, detail = (piece.shapes, piece.detail) if kind == 'full' else (piece.light, COARSE)
            points, normals, corners, offset = [], [], [], 0
            for shape in shapes:
                try:
                    for at, lit, faces in [shaded(shape)] if isinstance(shape, Sheet) else faces_of(shape, detail):
                        points.append(at)
                        normals.append(lit)
                        corners.append(faces + offset)
                        offset += len(at)
                except Exception:
                    print('   no triangles for', piece.node, piece.name)
                    traceback.print_exc(limit=2)
            if not points:
                continue
            index = len(made)
            arrays[f'{index}.v'], arrays[f'{index}.n'], arrays[f'{index}.t'] = np.concatenate(points).astype(np.float32), np.concatenate(normals).astype(np.float32), np.concatenate(corners).astype(np.int32)
            count = len(arrays[f'{index}.t'])
            total += count
            made.append({'kind': kind, 'node': piece.node, 'finish': piece.finish, 'name': piece.name, 'triangles': count})
            key = f'{piece.node} {piece.name} ({piece.finish})'
            names[key] = names.get(key, 0) + count
        print(kind, total, 'triangles for one side and one petal')
        for key, count in sorted(names.items(), key=lambda pair: -pair[1])[:30]:
            print(f'   {count:6d}  {key}')
    np.savez(OUT / 'parts.npz', **arrays)
    (OUT / 'parts.json').write_text(json.dumps(made, indent=1))
    (OUT / 'sheet.json').write_text(json.dumps(SHEET))


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    failed = []
    with SkipClean():
        for step in (*WING_STEPS, fins, canards, intakes, nozzle, arches, hull, stern, sponsons):
            begun = time.time()
            try:
                step()
                print(f'{step.__name__}: {time.time() - begun:.1f} s')
            except Exception:
                failed.append(step.__name__)
                print(f'{step.__name__}: FAILED after {time.time() - begun:.1f} s')
                traceback.print_exc()
            sys.stdout.flush()
        broken = sorted({f'{piece.node} {piece.name}' for piece in PIECES for shape in piece.shapes if isinstance(shape, Shape) and not shape.is_valid})
        print('solids that do not check:', broken or 'none', '| failed steps:', failed or 'none')
        write()


if __name__ == '__main__':
    main()
