from __future__ import annotations
from math import cos, pi, sin
import numpy as np
import ponente_kit as kit
from ponente_rear import Piece

WHEELS = {
    'front': dict(radius=.350, half=.1325, rim=.2600, face=.118, sides=88, disc=.196, hub=(.853, -1.36)),
    'rear': dict(radius=.362, half=.1625, rim=.2720, face=.146, sides=88, disc=.196, hub=(.846, 1.36)),
}
GROOVES = dict(at=(-.60, -.21, .21, .60), half=.0052, deep=.0065)
SPOKES = dict(count=10, fork=.150, spread=.0400, root=.050, dish=.040, stem=(.0125, .0100), arm=(.0085, .0072), depth=(.040, .026), chamfer=.0035)
NUT = dict(radius=.026, long=.026, sides=6)
CLAMP = dict(span=(26, 104), low=.128, high=.216, half=.046, soft=.010)


def tyre(spec: dict) -> kit.Mesh:
    r, w, rim = spec['radius'], spec['half'], spec['rim']
    crown = lambda x: r - .0045 * (abs(x) / (w * .80)) ** 2.6
    tread = []
    for at in GROOVES['at']:
        c, g = at * w * .80, GROOVES['half']
        tread += [(c - g - .0012, crown(c)), (c - g, crown(c) - .0010), (c - g + .0014, crown(c) - GROOVES['deep']), (c + g - .0014, crown(c) - GROOVES['deep']), (c + g, crown(c) - .0010), (c + g + .0012, crown(c))]
    side = r - rim
    wall = [(w * .82, r - .0052), (w * .90, r - .0105), (w * .955, r - .0190), (w * .985, r - .031), (w * .997, r - side * .50), (w, r - side * .58), (w * .992, r - side * .74), (w * .985, r - side * .80), (w * 1.004, r - side * .83), (w * 1.006, r - side * .90), (w * .975, r - side * .95), (w * .93, r - side * 1.0), (w * .90, r - side * 1.03)]
    line = [(-x, y) for x, y in wall[::-1]] + tread + wall
    return kit.spun(line, (0, 0, 0), (1, 0, 0), spec['sides'], .55)


def barrel(spec: dict) -> kit.Mesh:
    w, rim, face = spec['half'], spec['rim'], -spec['face']
    line = [(-w * .93, rim + .002), (-w * .985, rim + .001), (-w * .992, rim - .003), (-w * .97, rim - .0075), (face, rim - .0085), (face + .004, rim - .013), (face + .018, rim - .016), (face + .060, rim - .030), (w * .55, rim - .032), (w * .90, rim - .010), (w * .93, rim + .002)]
    return kit.flipped(kit.spun(line, (0, 0, 0), (1, 0, 0), spec['sides'], .6))


def bar(path: np.ndarray, wide: np.ndarray, deep: np.ndarray, across: np.ndarray) -> kit.Mesh:
    c = SPOKES['chamfer']
    points = []
    for spot, w, d in zip(path, wide, deep):
        ring = [(-w, d), (-w * 1.12, c * 1.4), (-w + c * .55, 0), (w - c * .55, 0), (w * 1.12, c * 1.4), (w, d)]
        points.append([spot + across * a + np.array([b, 0, 0]) for a, b in ring])
    stack = np.array(points)
    return kit.outward(kit.creased(stack.reshape(-1, 3), kit.grid_faces(len(stack), stack.shape[1], True), .5))


def spokes(spec: dict) -> kit.Mesh:
    face, end = -spec['face'] + .006, spec['rim'] - .010
    fork, root = SPOKES['fork'], SPOKES['root']

    def sunk(radius: np.ndarray) -> np.ndarray:
        share = np.clip((radius - root) / (end - root), 0, 1)
        return face + SPOKES['dish'] * (1 - share) ** 1.7 + .0025 * np.sin(pi * share)

    parts = []
    for i in range(SPOKES['count']):
        turn = 2 * pi * i / SPOKES['count']
        out, across = np.array([0, sin(turn), cos(turn)]), np.array([0, cos(turn), -sin(turn)])
        r = np.linspace(root - .012, fork + .010, 6)
        share = (r - root) / (fork - root)
        path = np.stack([sunk(r), out[1] * r, out[2] * r], 1)
        parts.append(bar(path, np.interp(share, (0, 1), SPOKES['stem']), np.interp(share, (0, 1), (SPOKES['depth'][0], .032)), across))
        for side in (-1, 1):
            share = np.linspace(0, 1, 8)
            r = fork - .012 + (end + .004 - fork + .012) * share
            slide = side * (.0030 + SPOKES['spread'] * share ** 1.06)
            path = np.stack([sunk(r), out[1] * r + across[1] * slide, out[2] * r + across[2] * slide], 1)
            parts.append(bar(path, np.interp(share, (0, 1), SPOKES['arm']), np.interp(share, (0, 1), (.031, SPOKES['depth'][1])), across))
    hub = face + SPOKES['dish']
    parts.append(kit.outward(kit.spun([(hub + .05, .058), (hub + .004, .060), (hub, .056), (hub - .001, .040), (hub - .004, .037), (hub - .004, .0)], (0, 0, 0), (1, 0, 0), 48, .5)))
    return kit.joined(parts)


def nut(spec: dict) -> kit.Mesh:
    hub = -spec['face'] + .006 + SPOKES['dish'] - .004
    r, long = NUT['radius'], NUT['long']
    body = kit.spun([(hub, r * 1.25), (hub - .004, r * 1.25), (hub - .0052, r * 1.18), (hub - .0052, r)], (0, 0, 0), (1, 0, 0), 36, .5)
    hexagon = kit.spun([(hub - .005, r), (hub - long + .003, r), (hub - long, r * .90), (hub - long, r * .56), (hub - long + .006, r * .52), (hub - long + .006, 0)], (0, 0, 0), (1, 0, 0), NUT['sides'], .1)
    return kit.joined([kit.outward(body), kit.outward(kit.creased(hexagon[0], hexagon[2], .4))])


def rotor(spec: dict) -> kit.Mesh:
    r = spec['disc']
    disc = kit.spun([(.020, .118), (.020, r - .002), (.018, r), (-.012, r), (-.014, r - .002), (-.014, .118), (-.012, .112)], (0, 0, 0), (1, 0, 0), 72, .5)
    hat = kit.spun([(-.010, .114), (-.030, .098), (-.034, .092), (-.034, .050)], (0, 0, 0), (1, 0, 0), 48, .5)
    return kit.joined([kit.outward(disc), kit.outward(hat)])


def clamp(spec: dict, forward: float) -> kit.Mesh:
    start, end = np.radians(CLAMP['span'][0]), np.radians(CLAMP['span'][1])
    turn = np.linspace(start, end, 15)
    pinch = np.minimum(np.minimum(turn - start, end - turn) / .10, 1)
    low, high, half, soft = CLAMP['low'], CLAMP['high'], CLAMP['half'], CLAMP['soft']
    section, _ = kit.rounded_box(2 * half, high - low, soft, 2)
    middle = (low + high) / 2
    points = []
    for angle, p in zip(turn, pinch):
        grow = .80 + .20 * np.sqrt(max(p, 0))
        points.append([(.003 + a * grow, forward * cos(angle - pi / 2 + pi / 2 - .35) * (middle + b * grow), sin(angle - .35) * (middle + b * grow)) for a, b in section])
    stack = np.array(points)
    body = kit.creased(stack.reshape(-1, 3), kit.grid_faces(len(stack), stack.shape[1], True), .6)
    caps = []
    for row, way in ((stack[0], stack[0].mean(0) - stack[1].mean(0)), (stack[-1], stack[-1].mean(0) - stack[-2].mean(0))):
        count = len(row)
        caps.append(kit.faced(np.vstack([row, row.mean(0, keepdims=True)]), np.tile(kit.unit(way), (count + 1, 1)), np.stack([np.full(count, count), np.arange(count), (np.arange(count) + 1) % count], 1)))
    return kit.joined([kit.outward(body), *caps])


def wheel(name: str) -> list[Piece]:
    spec = WHEELS[name]
    return [('Tyre', 'Tyre', tyre(spec)), ('Barrel', 'Rim', barrel(spec)), ('Spokes', 'Rim', spokes(spec)), ('Nut', 'BrakeRotor', nut(spec)), ('Rotor', 'BrakeRotor', rotor(spec))]


def clamps() -> list[Piece]:
    pieces: list[Piece] = []
    for spec, forward in ((WHEELS['front'], 1.), (WHEELS['rear'], -1.)):
        points, normals, triangles = clamp(spec, forward)
        left = points * np.array([1, 1, 1]) + np.array([-spec['hub'][0], spec['hub'][1], spec['radius']])
        pieces += [('Caliper', 'Caliper', part) for part in kit.both((left, normals, triangles))]
    return pieces


def placed(name: str) -> list[Piece]:
    spec = WHEELS[name]
    x, y = spec['hub']
    made: list[Piece] = []
    for part, material, (points, normals, triangles) in wheel(name):
        made.append((part, material, (points + np.array([-x, y, spec['radius']]), normals, triangles)))
        turn = np.array([-1., -1, 1])
        made.append((part, material, (points * turn + np.array([x, y, spec['radius']]), normals * turn, triangles)))
    return made
