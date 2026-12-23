import json
import sys
from functools import lru_cache
from math import cos, pi, radians, sin, tau
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np
import trimesh
from build123d import Axis, Box, Cylinder, Plane, Polyline, Pos, Sphere, chamfer, extrude, loft, make_face, revolve

MM = 1000.0
Point = Sequence[float]
Mesh = trimesh.Trimesh

FINISHES = ('hull', 'ship', 'wing', 'dark', 'bell', 'leg', 'deck', 'concrete', 'frame', 'mast', 'tank', 'pipe', 'house', 'crane', 'lamp', 'soot', 'galv', 'arm', 'cabin')

PLAN = {
    'units': 'metres and radians, y up, x to the right of the driver on the bridge, z towards that driver, origin on the sea under the ship',
    'levels': {'sea': 0.0, 'deck': 20.0, 'table': 24.2, 'base': 26.1, 'ship': 96.1, 'tower': 158.0},
    'nodes': {
        'site': {'parent': None, 'pivot': [0.0, 0.0, 0.0]},
        'arms': {'parent': 'site', 'pivot': [17.5, 0.0, -6.0], 'axis': 'y', 'open': -1.55},
        'walkway': {'parent': 'site', 'pivot': [17.5, 0.0, -6.0], 'axis': 'y', 'open': -1.62},
        'booster': {'parent': 'site', 'pivot': [0.0, 26.1, 0.0]},
        'leg': {'parent': 'booster', 'pivot': [5.5, 1.4, 0.0], 'axis': 'z', 'open': -radians(126.0), 'turns': [45, 135, 225, 315]},
        'strut': {'parent': 'booster', 'pivot': [5.05, 8.4, 0.0]},
        'ship': {'parent': 'booster', 'pivot': [0.0, 70.0, 0.0]},
    },
    'groups': {'stack': ['booster', 'ship', 'leg', 'strut'], 'site': ['site', 'arms', 'walkway']},
    'clearance': {'armGap': [0.0, 1.4], 'tower': 2.0, 'swing': 0.35},
}

DECK, TABLE, BASE, TOWER = PLAN['levels']['deck'], PLAN['levels']['table'], PLAN['levels']['base'], PLAN['levels']['tower']
SHIP_AT = PLAN['nodes']['ship']['pivot'][1]
HINGE = np.array(PLAN['nodes']['arms']['pivot'])
LEG_OPEN = radians(126.0)
LEG_LONG = (BASE + 1.4 - DECK) / -cos(LEG_OPEN)

BOOSTER_HULL = [(0, 0.9), (4.95, 0.9), (5.48, 0.0), (5.62, 0.0), (5.56, 1.3), (5.32, 4.2), (5.2, 6.0), (5.2, 63.3), (4.95, 65.2), (4.95, 66.0), (0, 66.0)]
SHIP_HULL = [(0, 0), (4.5, 0), (4.75, 0.7), (4.8, 2), (4.8, 24), (4.74, 27), (4.56, 30), (4.22, 33), (3.72, 36), (3.05, 38.8), (2.25, 41.2), (1.4, 43.1), (0.65, 44.4), (0, 45)]
WING = [(3.2, 0.4, 37.5, 1.9, -1.6), (5.6, 0.4, 25.5, 1.45, -1.5), (11.5, 0.9, 8.2, 0.5, -1.2)]
WINGLET = [(0.0, 0.3, 7.7, 0.42), (5.4, -1.7, 1.7, 0.24)]
WINGLET_CANT = radians(35.0)
BELL = [(0, 1.3), (0.3, 1.3), (0.3, 0.8), (0.42, 0.5), (0.6, 0.0), (0.74, -0.7), (0.83, -1.6), (0.79, -1.6), (0.7, -0.7), (0.56, 0.0), (0.38, 0.5), (0, 0.56)]

kit: dict[str, dict[str, list[Mesh]]] = {name: {} for name in PLAN['nodes']}
lamps: list[list[float]] = []
LAMP_KINDS = ('flood', 'red', 'work', 'white')


def mesh_of(shape: object, tolerance: float, angle: float) -> Mesh:
    assert shape.is_valid and shape.volume > 0
    vertices, faces = shape.tessellate(tolerance, angle)
    points = np.array([(v.X, v.Z, -v.Y) for v in vertices]) / MM
    mesh = trimesh.Trimesh(points, np.array(faces), process=False)
    mesh.merge_vertices(digits_vertex=4)
    return mesh


@lru_cache(None)
def block(wide: float, tall: float, deep: float, cut: float = 0.0) -> Mesh:
    shape = Box(wide * MM, deep * MM, tall * MM)
    return mesh_of(chamfer(shape.edges(), cut * MM) if cut else shape, 20, 0.5)


@lru_cache(None)
def rod(radius: float, sides: int) -> Mesh:
    return mesh_of(Cylinder(radius * MM, MM), radius * MM * (1 - cos(pi / sides)) * 1.3, tau / sides * 1.02)


@lru_cache(None)
def ball(radius: float, sides: int) -> Mesh:
    return mesh_of(Sphere(radius * MM), radius * MM * (1 - cos(pi / sides)) * 1.3, tau / sides * 1.02)


def lathe(outline: Iterable[Point], sides: int = 48) -> Mesh:
    points = [(r * MM, y * MM) for r, y in outline]
    widest = max(r for r, _ in points)
    return mesh_of(revolve(make_face(Plane.XZ * Polyline(*points, close=True)), Axis.Z), widest * (1 - cos(pi / sides)) * 1.3, tau / sides * 1.02)


def place(x: float = 0, y: float = 0, z: float = 0, yaw: float = 0) -> np.ndarray:
    matrix = np.eye(4)
    matrix[:3, :3] = [[cos(yaw), 0, sin(yaw)], [0, 1, 0], [-sin(yaw), 0, cos(yaw)]]
    matrix[:3, 3] = (x, y, z)
    return matrix


def along(a: Point, b: Point, roll: Point = (0, 0, 1)) -> tuple[np.ndarray, float]:
    start, end = np.array(a, float), np.array(b, float)
    long = float(np.linalg.norm(end - start))
    way = (end - start) / long
    side = np.cross(way, roll)
    if np.linalg.norm(side) < 1e-3:
        side = np.cross(way, (1, 0, 0))
    side /= np.linalg.norm(side)
    matrix = np.eye(4)
    matrix[:3, 0], matrix[:3, 1], matrix[:3, 2], matrix[:3, 3] = side, way, np.cross(side, way), (start + end) / 2
    return matrix, long


def put(node: str, finish: str, mesh: Mesh, matrix: np.ndarray | None = None) -> None:
    assert finish in FINISHES, finish
    copy = mesh.copy()
    if matrix is not None:
        copy.apply_transform(matrix)
        if np.linalg.det(matrix[:3, :3]) < 0 and copy.volume < 0:
            copy.invert()
    kit[node].setdefault(finish, []).append(copy)


def box(node: str, finish: str, at: Point, size: Point, cut: float = 0.0, yaw: float = 0.0) -> None:
    put(node, finish, block(*size, cut), place(*at, yaw))


def strut(node: str, finish: str, a: Point, b: Point, wide: float, deep: float | None = None, roll: Point = (0, 0, 1)) -> None:
    matrix, long = along(a, b, roll)
    put(node, finish, block(1, 1, 1), matrix @ np.diag([wide, long, deep if deep is not None else wide, 1]))


def tube(node: str, finish: str, a: Point, b: Point, radius: float, sides: int = 8) -> None:
    matrix, long = along(a, b)
    put(node, finish, rod(radius, sides), matrix @ np.diag([1, long, 1, 1]))


def corners(centre: Point, side: np.ndarray, front: np.ndarray, wide: float, deep: float) -> list[np.ndarray]:
    return [np.array(centre) + side * wide / 2 * sx + front * deep / 2 * sz for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def lattice(node: str, finish: str, a: Point, b: Point, near: Point, far: Point, bays: int, chord: float, brace: float, roll: Point = (0, 0, 1), cross: bool = False) -> None:
    matrix, _ = along(a, b, roll)
    side, front = matrix[:3, 0], matrix[:3, 2]
    rings = []
    for i in range(bays + 1):
        share = i / bays
        centre = np.array(a, float) * (1 - share) + np.array(b, float) * share
        rings.append(corners(centre, side, front, near[0] + (far[0] - near[0]) * share, near[1] + (far[1] - near[1]) * share))
    for k in range(4):
        strut(node, finish, rings[0][k], rings[-1][k], chord, roll=front)
    for i in range(bays + 1):
        for k in range(4):
            strut(node, finish, rings[i][k], rings[i][(k + 1) % 4], brace, roll=matrix[:3, 1])
            if i < bays:
                strut(node, finish, rings[i][(k + i % 2) % 4], rings[i + 1][(k + 1 - (i % 2)) % 4], brace, roll=np.cross(front, side))
                if cross:
                    strut(node, finish, rings[i][(k + 1 - (i % 2)) % 4], rings[i + 1][(k + (i % 2)) % 4], brace, roll=np.cross(front, side))


def lamp(kind: str, at: Point, aim: Point = (0, 0, 0), size: float = 1.0) -> None:
    lamps.append([LAMP_KINDS.index(kind), *[round(float(v), 3) for v in at], *[round(float(v), 3) for v in aim], size])


def polar(radius: float, degrees: float) -> tuple[float, float]:
    return radius * cos(radians(degrees)), -radius * sin(radians(degrees))


def ring(radius: float, y: float, thick: float, tall: float) -> Mesh:
    return lathe([(radius - thick, y - tall / 2), (radius, y - tall / 2), (radius, y + tall / 2), (radius - thick, y + tall / 2)])


def build_booster() -> None:
    put('booster', 'hull', lathe(BOOSTER_HULL, 56))
    for y in (6.0, 26.4, 44.2, 58.6):
        put('booster', 'hull', ring(5.3, y, 0.22, 0.4))
    for degrees in (-28, 152):
        x, z = polar(5.34, degrees)
        box('booster', 'hull', (x, 32.4, z), (0.5, 52.0, 0.86), 0.1, radians(degrees))
    bell = lathe(BELL, 16)
    for count, radius in ((1, 0.0), (6, 2.02), (12, 3.96)):
        for i in range(count):
            x, z = polar(radius, 360 / count * i + (15 if count == 12 else 0))
            put('booster', 'bell', bell, place(x, 0, z))
    for degrees in (0, 90, 180, 270):
        yaw = place(yaw=radians(degrees))
        put('booster', 'dark', block(1.5, 1.9, 2.2, 0.28), yaw @ place(5.5, 61.6, 0))
        low, high, half = 6.2, 10.4, 2.15
        for x in (low, high):
            put('booster', 'dark', block(0.18, 0.85, half * 2 + 0.18), yaw @ place(x, 61.6, 0))
        for z in (-half, half):
            put('booster', 'dark', block(high - low, 0.85, 0.18), yaw @ place((low + high) / 2, 61.6, z))
        for turn in (-1, 1):
            for k in range(-7, 8):
                shift = k * 0.86
                ends = [(x, z) for x in np.linspace(low, high, 85) for z in [turn * (x - (low + high) / 2) + shift] if abs(z) <= half]
                if len(ends) < 6:
                    continue
                matrix, long = along((ends[0][0], 61.6, ends[0][1]), (ends[-1][0], 61.6, ends[-1][1]), (0, 1, 0))
                put('booster', 'dark', block(1, 1, 1), yaw @ matrix @ np.diag([0.075, long, 0.72, 1]))
    put('booster', 'dark', lathe([(4.4, 65.9), (4.98, 65.9), (4.98, 66.5), (4.4, 66.5)]))
    put('booster', 'dark', lathe([(4.25, 69.45), (4.8, 69.45), (4.8, 69.95), (4.25, 69.95)]))
    put('booster', 'dark', lathe([(0, 65.9), (4.35, 65.9), (3.7, 67.0), (2.3, 67.8), (0, 68.2)]))
    for i in range(12):
        for turn in (-1, 1):
            a, b = polar(4.68, 30 * i), polar(4.52, 30 * i + 15 * turn)
            tube('booster', 'dark', (a[0], 66.4, a[1]), (b[0], 69.6, b[1]), 0.15, 8)
    for degrees in (22, 158, 202, 338):
        x, z = polar(5.25, degrees)
        box('booster', 'dark', (x, 57.2, z), (0.5, 1.3, 1.0), 0.12, radians(degrees))


def build_leg() -> None:
    long = LEG_LONG
    outline = [(-1.65, -0.7), (1.65, -0.7), (1.5, 1.6), (0.78, long - 0.4), (-0.78, long - 0.4), (-1.5, 1.6)]
    face = make_face(Plane.YZ * Polyline(*[(a * MM, b * MM) for a, b in outline], close=True))
    put('leg', 'leg', mesh_of(chamfer(extrude(face, amount=0.42 * MM, both=True).edges(), 0.1 * MM), 20, 0.5))
    strut('leg', 'dark', (0.5, 0.6, 0), (0.42, long - 1.6, 0), 0.5, 0.24, (1, 0, 0))
    matrix = np.eye(4)
    matrix[:3, :3] = [[cos(LEG_OPEN), sin(LEG_OPEN), 0], [-sin(LEG_OPEN), cos(LEG_OPEN), 0], [0, 0, 1]]
    matrix[:3, 3] = (0, long, 0)
    put('leg', 'dark', rod(1.25, 16), matrix @ np.diag([1, 0.34, 1, 1]) @ place(y=0.5))
    put('strut', 'dark', rod(0.24, 10), place(y=0.5))


def wing_section(at: float, low: float, high: float, thick: float, centre: float, plane: Plane) -> object:
    chord = high - low
    points = [(-centre, high), (-centre - thick / 2, high - 0.2 * chord), (-centre - thick / 2, low + 0.26 * chord), (-centre - 0.05, low), (-centre + 0.05, low), (-centre + thick / 2, low + 0.26 * chord), (-centre + thick / 2, high - 0.2 * chord)]
    return make_face(plane * Polyline(*[(a * MM, b * MM) for a, b in points], close=True))


def build_ship() -> None:
    put('ship', 'ship', lathe(SHIP_HULL, 56))
    wing = mesh_of(loft([wing_section(x, low, high, thick, z, Plane(origin=(x * MM, 0, 0), x_dir=(0, 1, 0), z_dir=(1, 0, 0))) for x, low, high, thick, z in WING], ruled=True), 20, 0.3)
    way, across = (sin(WINGLET_CANT), -cos(WINGLET_CANT), 0), (cos(WINGLET_CANT), sin(WINGLET_CANT), 0)
    root = np.array((11.42, 1.2, 0.0))
    winglet = mesh_of(loft([wing_section(0, low, high, thick, 0, Plane(origin=tuple((root + np.array(way) * out) * MM), x_dir=across, z_dir=way)) for out, low, high, thick in WINGLET], ruled=True), 20, 0.3)
    for side in (1, -1):
        for part in (wing, winglet):
            put('ship', 'wing', part, np.diag([side, 1, 1, 1]).astype(float))
        pod = lathe([(0, 0.3), (1.05, 0.3), (1.2, 1.2), (1.2, 7.4), (1.02, 9.1), (0.6, 10.3), (0, 10.9)], 20)
        put('ship', 'ship', pod, place(side * 2.7, 0, 3.8))
        put('ship', 'bell', lathe([(r * 0.85, y * 0.8) for r, y in BELL], 14), place(side * 2.7, 0, 3.8))
    box('ship', 'wing', (0, -0.9, -3.7), (8.2, 3.2, 0.6), 0.2)
    bell = lathe([(r * 1.5, y * 1.05) for r, y in BELL], 20)
    for i in range(3):
        x, z = polar(2.35, 120 * i + 90)
        put('ship', 'bell', bell, place(x, 0, z))
    for degrees in (76, 104):
        x, z = polar(4.78, -degrees)
        box('ship', 'dark', (x, 21.2, z), (0.3, 1.1, 1.1), 0.08, radians(-degrees))


def build_platform() -> None:
    half, back, front, cut = 42.0, -32.0, 30.0, 9.0
    outline = [(-half + cut, back), (half - cut, back), (half, back + cut), (half, front - cut), (half - cut, front), (-half + cut, front), (-half, front - cut), (-half, back + cut)]
    slab = extrude(make_face(Plane.XY * Polyline(*[(x * MM, -z * MM) for x, z in outline], close=True)), amount=3 * MM)
    if slab.bounding_box().min.Z < -1:
        slab = Pos(0, 0, 3 * MM) * slab
    put('site', 'deck', mesh_of(slab - Pos(0, 0, 1.5 * MM) * Cylinder(6 * MM, 6 * MM), 20, 0.3), place(y=17))
    for a, b in zip(outline, outline[1:] + outline[:1]):
        middle, long = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), float(np.hypot(b[0] - a[0], b[1] - a[1]))
        yaw = float(np.arctan2(-(b[1] - a[1]), b[0] - a[0]))
        box('site', 'deck', (middle[0], 18.5, middle[1]), (long + 0.5, 2.2, 0.8), 0.1, yaw)
        box('site', 'galv', (middle[0], 20.65, middle[1]), (long + 0.1, 1.3, 0.12), 0, yaw)
    for z in (-27, -16, 15, 25):
        box('site', 'deck', (0, 15.9, z), (76, 2.2, 1.1))
    for x in (-37, -25, -13, 13, 25, 37):
        for z0, z1 in ((-30, -11), (11, 28)):
            box('site', 'deck', (x, 16.2, (z0 + z1) / 2), (0.9, 1.6, z1 - z0))
    for x in (-33.5, -11.5, 11.5, 33.5):
        for z in (-21.5, 20.5):
            put('site', 'concrete', rod(3.1, 28), place(x, 6.5, z) @ np.diag([1, 21, 1, 1]))
            put('site', 'concrete', rod(3.55, 28), place(x, 2.4, z) @ np.diag([1, 1.6, 1, 1]))
            put('site', 'concrete', rod(3.7, 28), place(x, 15.4, z) @ np.diag([1, 2.4, 1, 1]))
    for z in (-21.5, 20.5):
        for x in (-33.5, -11.5, 11.5):
            tube('site', 'frame', (x, 3.4, z), (x + 22, 14.6, z), 0.6, 12)
            tube('site', 'frame', (x, 14.6, z), (x + 22, 3.4, z), 0.6, 12)
            tube('site', 'frame', (x, 3.4, z), (x + 22, 3.4, z), 0.5, 12)
    for z in (-9.9, 9.9):
        box('site', 'soot', (0, 11, z), (88, 12.4, 1.1))
        for x in range(-40, 41, 8):
            box('site', 'soot', (x, 11, z + np.sign(z) * 0.85), (0.5, 12, 0.7))
        for y in (7.5, 13.5):
            tube('site', 'pipe', (-43, y, z + np.sign(z) * 1.5), (43, y, z + np.sign(z) * 1.5), 0.42, 10)
    box('site', 'soot', (0, 4.6, 0), (88, 1.3, 20.8))
    wedge = make_face(Plane.XZ * Polyline((-9.5 * MM, 5 * MM), (9.5 * MM, 5 * MM), (0, 15.6 * MM), close=True))
    put('site', 'soot', mesh_of(extrude(wedge, amount=9.3 * MM, both=True), 20, 0.5))
    for x in (-44, 44):
        box('site', 'soot', (x, 17.3, 0), (2.2, 2.4, 24.5), 0.3)
        box('site', 'soot', (x, 4.3, 0), (2.2, 2.2, 24.5), 0.3)
        for z in (-11.3, 11.3):
            box('site', 'soot', (x, 10.8, z), (2.2, 14.8, 2), 0.3)
    put('site', 'soot', lathe([(6.0, 20), (8.6, 20), (8.6, 23.6), (8.2, TABLE), (6.0, TABLE)], 24))
    put('site', 'pipe', lathe([(8.5, 22.0), (9.1, 22.0), (9.1, 22.6), (8.5, 22.6)], 24))
    for degrees in (0, 90, 180, 270):
        x, z = polar(6.1, degrees)
        box('site', 'soot', (x, TABLE + 1.0, z), (1.3, 2.1, 1.7), 0.18, radians(degrees))
    for degrees in range(20, 380, 40):
        a, b = polar(10.6, degrees), polar(8.8, degrees)
        tube('site', 'pipe', (a[0], DECK, a[1]), (b[0], 22.3, b[1]), 0.3, 8)


def build_stores() -> None:
    for x, z in ((-31, -20), (-14.6, -23.4)):
        put('site', 'tank', ball(6.4, 28), place(x, 30, z))
        put('site', 'tank', lathe([(6.2, 29.8), (6.75, 29.8), (6.75, 30.2), (6.2, 30.2)], 28), place(x, 0, z))
        for i in range(8):
            a = polar(6.5, 45 * i + 22)
            tube('site', 'frame', (x + a[0], DECK, z + a[1]), (x + a[0], 30, z + a[1]), 0.28, 8)
        tube('site', 'pipe', (x, 35.6, z), (x, 39.6, z), 0.24, 8)
        strut('site', 'galv', (x - 6.8, DECK, z + 1), (x - 1.5, 36.4, z + 1), 0.9, 0.2)
    lattice('site', 'frame', (-34, DECK, 7), (-34, 43.6, 7), (8.6, 8.6), (5.6, 5.6), 3, 0.55, 0.32, cross=True)
    put('site', 'tank', lathe([(0, 42.8), (3.1, 43.4), (4.7, 45.4), (4.7, 51.4), (3.1, 53.3), (0, 54.1)], 28), place(-34, 0, 7))
    tube('site', 'pipe', (-34, DECK, 7), (-34, 43.4, 7), 0.62, 12)
    tube('site', 'pipe', (-34, 21.4, 7), (-9, 21.4, 5), 0.62, 12)
    for i in range(4):
        x = -25.5 + i * 4.5
        put('site', 'tank', lathe([(0, 21), (1.5, 21.2), (1.95, 22), (1.95, 34.6), (1.5, 35.7), (0, 36.2)], 20), place(x, 0, 25))
        box('site', 'concrete', (x, 20.6, 25), (3, 1.2, 3), 0.1)
        tube('site', 'pipe', (x, 36, 25), (x, 37.4, 25), 0.16, 6)
    tube('site', 'pipe', (-26, 37.2, 25), (-11.5, 37.2, 25), 0.16, 6)
    for z, y in ((15.6, 22.9), (21.2, 22.9), (18.4, 27.6)):
        put('site', 'tank', rod(2.15, 20), along((22.5, y, z), (36.5, y, z))[0] @ np.diag([1, 14, 1, 1]))
        for x in (22.5, 36.5):
            put('site', 'tank', ball(2.15, 20), place(x, y, z) @ np.diag([0.55, 1, 1, 1]))
        for x in (25, 34):
            box('site', 'concrete', (x, y - 2.2, z), (0.9, 1.6, 3.4))
    box('site', 'house', (32, 25, 4.4), (14, 10, 12), 0.15)
    box('site', 'house', (28.4, 31.3, 3), (6, 2.8, 7), 0.12)
    for x, z in ((35, 7.4), (35, 3.2), (37.4, -0.4)):
        box('site', 'galv', (x, 30.8, z), (2.2, 1.5, 2.6), 0.1)
    tube('site', 'galv', (28.4, 32.6, 3), (28.4, 41, 3), 0.18, 8)
    put('site', 'tank', lathe([(0, 0), (0.5, 0.05), (1.3, 0.5), (1.85, 1.15), (1.75, 1.2), (1.2, 0.62), (0.45, 0.2), (0, 0.16)], 18), place(36.6, 32.4, 8.4))
    tube('site', 'galv', (36.6, 30, 8.4), (36.6, 32.6, 8.4), 0.22, 8)
    rng = np.random.default_rng(41)
    for x, z, size, yaw in ((-20, -8, (6, 2.6, 2.5), 0), (-24, 14.6, (6, 2.6, 2.5), 0.05), (-24, 14.7, (6, 2.6, 2.5), 0.05), (12, 26, (6, 2.6, 2.5), 0.02), (3.6, 26.4, (4, 2.2, 2.6), 0), (13, -27, (6, 2.6, 2.5), 1.57), (-4, -28, (4, 2.8, 3), 0), (34, -26, (7, 3.2, 4), 0), (-39, -10, (2.6, 2.4, 6), 0), (15, 14.4, (3, 2.2, 2.4), 0.1)):
        box('site', 'galv' if rng.random() < 0.5 else 'crane', (x, DECK + size[1] / 2, z), size, 0.08, yaw)
    for i, z in enumerate((-29.6, -28.7, -27.8)):
        tube('site', 'pipe', (-24, 21.3 + (i % 2) * 0.5, z), (19, 21.3 + (i % 2) * 0.5, z), 0.3, 8)
    for x in range(-22, 20, 6):
        box('site', 'galv', (x, 20.6, -28.7), (0.4, 1.2, 3))
    for z in (-13.4, -12.4):
        tube('site', 'pipe', (-24, 21.6, z), (-7, 21.6, z), 0.34, 8)


def build_tower() -> None:
    x0, x1, z0, z1, bays = 17.5, 28.5, -17.0, -6.0, 20
    step = (TOWER - DECK) / bays
    for x in (x0, x1):
        for z in (z0, z1):
            box('site', 'frame', (x, (DECK + TOWER) / 2, z), (1.05, TOWER - DECK, 1.05))
    for i in range(bays + 1):
        y = DECK + i * step
        for z in (z0, z1):
            box('site', 'frame', ((x0 + x1) / 2, y, z), (x1 - x0, 0.7, 0.55))
        for x in (x0, x1):
            box('site', 'frame', (x, y, (z0 + z1) / 2), (0.55, 0.7, z1 - z0))
        if i:
            box('site', 'galv', ((x0 + x1) / 2, y + 0.3, (z0 + z1) / 2), (x1 - x0 + 1.6, 0.16, z1 - z0 + 1.6))
        if i == bays:
            continue
        flip = i % 2 == 0
        for z in (z0, z1):
            strut('site', 'frame', (x0 if flip else x1, y, z), (x1 if flip else x0, y + step, z), 0.5, 0.42)
        for x in (x0, x1):
            strut('site', 'frame', (x, y, z0 if flip else z1), (x, y + step, z1 if flip else z0), 0.42, 0.5)
        strut('site', 'galv', (19.4 if flip else 26.6, y + 0.3, -7.4), (26.6 if flip else 19.4, y + step + 0.2, -7.4), 0.28, 1.1)
        if i % 2 == 1:
            lamp('work', (x0 - 0.5, y + 3.2, z1 + 0.5), size=0.8)
            lamp('work', (x1 + 0.4, y + 3.2, z1 + 0.5), size=0.7)
    box('site', 'galv', (24.4, (DECK + TOWER) / 2 + 2, -12.6), (3.6, TOWER - DECK + 4, 3.6), 0.1)
    for i in range(4):
        tube('site', 'pipe', (x0 - 0.75, DECK, -8 - i * 0.9), (x0 - 0.75, 118 - i * 9, -8 - i * 0.9), 0.24, 8)
    box('site', 'frame', (23, TOWER + 0.5, -11.5), (13.6, 0.8, 13.6), 0.1)
    for z in (-18.2, -4.8):
        box('site', 'galv', (23, TOWER + 1.5, z), (13.4, 1.2, 0.12))
    for x in (16.3, 29.7):
        box('site', 'galv', (x, TOWER + 1.5, -11.5), (0.12, 1.2, 13.4))
    box('site', 'crane', (24.4, TOWER + 5, -12.6), (2.4, 9, 2.4), 0.1)
    box('site', 'crane', (24.6, TOWER + 9.6, -10.9), (2.6, 2.4, 2.2), 0.15)
    lattice('site', 'crane', (23.6, TOWER + 11.3, -12.6), (52, TOWER + 13.4, -21), (1.8, 1.8), (0.9, 0.9), 13, 0.3, 0.17, (0, 1, 0))
    lattice('site', 'crane', (24.4, TOWER + 11.3, -12.6), (14, TOWER + 11.3, -9.5), (1.8, 1.8), (1.6, 1.6), 4, 0.3, 0.17, (0, 1, 0))
    box('site', 'concrete', (15.2, TOWER + 10, -9.9), (2.6, 2.6, 2.2), 0.1)
    strut('site', 'crane', (24.4, TOWER + 9, -12.6), (24.4, TOWER + 19, -12.6), 0.8)
    for end in ((44, TOWER + 13, -18.6), (15, TOWER + 11.8, -9.8)):
        strut('site', 'galv', (24.4, TOWER + 18.6, -12.6), end, 0.2)
    tube('site', 'mast', (24.4, TOWER + 18, -12.6), (24.4, TOWER + 27, -12.6), 0.22, 8)
    lamp('red', (24.4, TOWER + 27.4, -12.6), size=1.3)
    lamp('red', (52, TOWER + 14.6, -21))
    for y in (68, 113):
        for x in (x0, x1):
            lamp('red', (x, y, z1 + 0.7), size=0.8)


def build_arms() -> None:
    root, tip = np.array((17.3, 0.0, -6.0)), np.array((4.75, 0.0, -2.75))
    way = (tip - root) / np.linalg.norm(tip - root)
    side = np.array((way[2], 0, -way[0]))
    for level, reach in ((71.0, 1.0), (103.0, 0.965), (117.5, 0.965)):
        lift = np.array((0.0, level, 0.0))
        a, b = root + lift, root + (tip - root) * reach + lift
        lattice('arms', 'arm', a, b - way * 0.8, (2.1, 2.6), (1.5, 1.7), 6, 0.3, 0.19, (0, 1, 0))
        box('arms', 'arm', tuple(b - way * 0.5), (0.9, 2.2, 2.2), 0.15, float(np.arctan2(-way[2], way[0])))
        for k in (-0.55, 0, 0.55):
            tube('arms', 'pipe', tuple(a + side * k + (0, 1.35, 0)), tuple(b + side * k * 0.7 + (0, 0.7, 0) - way * 0.4), 0.17, 8)
        box('arms', 'arm', tuple(a + (0, 0, 0)), (1.1, 4.2, 1.5), 0.1)
        lamp('work', tuple(b + (0, 1.5, 0) - way * 2), size=0.7)
    level = BASE + SHIP_AT + 33.4
    lift = np.array((0.0, level, 0.0))
    a, b = root + lift, root + (tip - root) * 1.02 + lift
    yaw = float(np.arctan2(-way[2], way[0]))
    middle, long = (a + b) / 2, float(np.linalg.norm(b - a))
    box('walkway', 'cabin', tuple(middle), (long, 2.7, 2.3), 0.12, yaw)
    box('walkway', 'cabin', tuple(b - way * 1.5), (3.2, 3.5, 3.6), 0.2, yaw)
    lattice('walkway', 'arm', a - (0, 2.2, 0), b - (0, 2.0, 0) - way * 2.4, (1.6, 1.8), (1.0, 1.6), 5, 0.26, 0.17, (0, 1, 0))
    box('walkway', 'arm', tuple(a - (0, 0.8, 0)), (1.1, 5.4, 1.6), 0.1)
    lamp('white', tuple(b + (0, 2.1, 0) - way * 1.5), size=0.8)


def aim(at: Point, target: Point) -> np.ndarray:
    front = np.array(target, float) - np.array(at, float)
    front /= np.linalg.norm(front)
    side = np.cross((0, 1, 0), front)
    side /= np.linalg.norm(side)
    matrix = np.eye(4)
    matrix[:3, 0], matrix[:3, 1], matrix[:3, 2], matrix[:3, 3] = side, np.cross(front, side), front, at
    return matrix


def build_masts() -> None:
    for x, z in ((-54, -27), (55, -31)):
        put('site', 'concrete', rod(4.6, 24), place(x, 0.5, z) @ np.diag([1, 9, 1, 1]))
        lattice('site', 'mast', (x, 5, z), (x, 170, z), (5.4, 5.4), (1.5, 1.5), 24, 0.52, 0.27)
        tube('site', 'mast', (x, 170, z), (x, 181, z), 0.2, 8)
        lamp('red', (x, 181.4, z), size=1.3)
        for y in (62, 118):
            lamp('red', (x, y, z + 2.4), size=0.8)
    for x, z, high in ((-39.5, 26, 45), (39.5, 26, 45), (-40, -30, 52), (40.5, -29.5, 52)):
        lattice('site', 'galv', (x, DECK, z), (x, high, z), (2.4, 2.4), (1.5, 1.5), 5, 0.3, 0.17)
        head = aim((x, high + 2.6, z), (0, 88, 0))
        put('site', 'galv', block(7.6, 5.2, 0.3), head)
        for i in range(4):
            for k in range(3):
                spot = head @ place((i - 1.5) * 1.8, (k - 1) * 1.6, 0.35)
                turned = np.eye(4)
                turned[:3, :3] = [[1, 0, 0], [0, 0, -1], [0, 1, 0]]
                put('site', 'galv', rod(0.72, 12), spot @ turned @ np.diag([1, 0.5, 1, 1]))
                put('site', 'lamp', rod(0.6, 12), spot @ turned @ np.diag([1, 0.56, 1, 1]))
        front = head[:3, 2]
        lamp('flood', tuple(np.array((x, high + 2.6, z)) + front * 0.8), tuple(front), 3.4)
        lamp('red', (x, high + 6, z), size=0.7)
    tube('site', 'crane', (-37.5, DECK, 21), (-37.5, 31, 21), 1.5, 16)
    box('site', 'crane', (-37.5, 32.6, 21), (3.6, 3.4, 3.6), 0.2)
    lattice('site', 'crane', (-38.4, 33.4, 21), (-63, 57, 25), (1.8, 1.8), (0.8, 0.8), 11, 0.3, 0.17, (0, 1, 0))
    strut('site', 'crane', (-37, 34, 21), (-35.6, 41.5, 20.8), 0.6)
    strut('site', 'galv', (-35.6, 41.4, 20.8), (-62, 57, 24.8), 0.16)
    strut('site', 'galv', (-62.6, 56.4, 24.9), (-62.6, 38, 24.9), 0.14)
    lamp('red', (-63, 58.4, 25), size=0.8)


def build_trestle() -> None:
    z = -20.0
    box('site', 'concrete', (62, 19.3, z), (42, 1.4, 8))
    for side in (-1, 1):
        box('site', 'deck', (62, 17.8, z + side * 2.8), (42, 2, 0.8))
        box('site', 'galv', (62, 20.7, z + side * 3.9), (42, 1.3, 0.14))
    for x in (52, 64, 74):
        for side in (-1, 1):
            put('site', 'concrete', rod(0.95, 16), place(x, 7, z + side * 2.8) @ np.diag([1, 22, 1, 1]))
        box('site', 'concrete', (x, 16.4, z), (2.2, 1.4, 8.4), 0.15)
    for k in range(3):
        tube('site', 'pipe', (43, 20.4 + k * 0.62, z + 4.6), (84, 20.4 + k * 0.62, z + 4.6), 0.26, 8)
    box('site', 'concrete', (85, 19, z), (7, 22, 15), 0.4)
    box('site', 'soot', (81.6, 23.2, z), (0.5, 6.2, 7.4))
    for x in (48, 60, 72):
        tube('site', 'galv', (x, 20, z + 3.6), (x, 27, z + 3.6), 0.14, 8)
        strut('site', 'galv', (x, 27, z + 3.7), (x, 27.2, z + 1.4), 0.2)
        lamp('work', (x, 26.9, z + 1.6), size=1.0)
    for x in range(-36, 37, 12):
        lamp('work', (x, 16.4, 29.2), size=0.9)
    for x, y, at in ((-20, 24.6, 12), (22, 24.6, 27.4), (-8, 23.4, -12.6), (12, 24.6, 12.4)):
        tube('site', 'galv', (x, DECK, at), (x, y + 2.6, at), 0.14, 8)
        lamp('work', (x, y + 2.8, at), size=1.0)


def outline_radius(profile: Sequence[Point], y: np.ndarray) -> np.ndarray:
    outer = [(h, r) for r, h in profile if r > 0]
    heights, radii = zip(*sorted(outer))
    return np.interp(y, heights, radii, left=0, right=0)


def stack_radius(y: np.ndarray) -> np.ndarray:
    return np.maximum(outline_radius(BOOSTER_HULL, y - BASE), outline_radius(SHIP_HULL, y - BASE - SHIP_AT))


def turned_points(points: np.ndarray, angle: float) -> np.ndarray:
    turn = place(yaw=angle)[:3, :3]
    return (points - HINGE) @ turn.T + HINGE


def check_clearance(joined: dict[str, Mesh]) -> dict[str, float]:
    rules, report = PLAN['clearance'], {}
    wing = np.concatenate([m.vertices for m in kit['ship']['wing']]) + (0, BASE + SHIP_AT, 0)
    for name in ('arms', 'walkway'):
        points, opened = joined[name].vertices, PLAN['nodes'][name]['open']
        for share in (0.0, 0.25, 0.5, 0.75, 1.0):
            moved = turned_points(points, opened * share)
            gap = float((np.hypot(moved[:, 0], moved[:, 2]) - stack_radius(moved[:, 1])).min())
            near = moved[(moved[:, 1] > wing[:, 1].min()) & (np.abs(moved[:, 0]) < 11.5) & (np.abs(moved[:, 0]) > 3.2)]
            behind = float((-2.55 - near[:, 2]).min()) if len(near) else 99.0
            report[f'{name} {share:.2f}'] = round(gap, 2)
            report[f'{name} {share:.2f} behind wing'] = round(behind, 2)
            if share == 0:
                assert rules['armGap'][0] < gap < rules['armGap'][1], (name, gap)
            else:
                assert gap > rules['swing'], (name, share, gap)
    stack = np.concatenate([joined['booster'].vertices + (0, BASE, 0), joined['ship'].vertices + (0, BASE + SHIP_AT, 0)])
    tower = joined['site'].vertices
    beside = tower[(tower[:, 1] > BASE) & (tower[:, 1] < TOWER) & (np.abs(tower[:, 2]) < 7) & (tower[:, 0] > 10) & (tower[:, 0] < 30)]
    report['tower beside rising stack'] = round(float(beside[:, 0].min() - stack[np.abs(stack[:, 2]) < 7][:, 0].max()), 2)
    assert report['tower beside rising stack'] > rules['tower'], report
    legs = LEG_LONG * np.array((sin(LEG_OPEN), cos(LEG_OPEN))) + (5.5, BASE + 1.4)
    report['foot radius'], report['foot height above deck'] = round(float(legs[0]), 2), round(float(legs[1] - DECK), 3)
    report['stack height'] = round(float(stack[:, 1].max() - BASE), 2)
    return report


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for build in (build_booster, build_leg, build_ship, build_platform, build_stores, build_tower, build_arms, build_masts, build_trestle):
        build()
    for name in ('arms', 'walkway'):
        assert all(np.isfinite(m.vertices).all() for parts in kit[name].values() for m in parts)
    joined = {name: trimesh.util.concatenate([m for parts in kit[name].values() for m in parts]) for name in kit}
    report = check_clearance(joined)
    arrays: dict[str, np.ndarray] = {}
    counts: dict[str, int] = {}
    for name, finishes in kit.items():
        shift = HINGE if name in ('arms', 'walkway') else np.zeros(3)
        points, faces, looks, solids, at, solid = [], [], [], [], 0, 0
        for finish, meshes in finishes.items():
            for mesh in meshes:
                points.append(mesh.vertices - shift)
                faces.append(mesh.faces + at)
                looks.append(np.full(len(mesh.faces), FINISHES.index(finish)))
                solids.append(np.full(len(mesh.faces), solid))
                at += len(mesh.vertices)
                solid += 1
        arrays[f'{name}_points'], arrays[f'{name}_faces'] = np.concatenate(points).astype(np.float32), np.concatenate(faces).astype(np.int32)
        arrays[f'{name}_looks'], arrays[f'{name}_solids'] = np.concatenate(looks).astype(np.int32), np.concatenate(solids).astype(np.int32)
        counts[name] = int(len(arrays[f'{name}_faces']))
        print(name, solid, 'solids', counts[name], 'triangles')
    np.savez_compressed(out / 'parts.npz', **arrays)
    note = {**PLAN, 'finishes': FINISHES, 'lampKinds': LAMP_KINDS, 'lamps': lamps, 'triangles': counts, 'clearances': report}
    (out / 'manifest.json').write_text(json.dumps(note, indent=1))
    print(json.dumps(report, indent=1))


if __name__ == '__main__':
    main(Path(sys.argv[1]))
