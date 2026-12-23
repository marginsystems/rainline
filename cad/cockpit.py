from __future__ import annotations

import sys
import time
import traceback
from collections.abc import Callable
from pathlib import Path

import numpy as np
from build123d import Align, Axis, Box, Cone, Cylinder, Plane, Polygon, Pos, RectangleRounded, RegularPolygon, Rot, Shape, SlotOverall, Solid, Sphere, extrude, fillet

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'out/cad')
MM = 0.001
FINE = {'plain': (0.15, 0.52), 'near': (0.09, 0.33)}
NEAR = ('WheelFrame', 'WheelRotary', 'WheelButton', 'WheelButtonRed', 'Knob', 'StartCover', 'VentRim')
LOW = (Align.CENTER, Align.CENTER, Align.MIN)
CLEAR_MM3 = 0.5

VENT = {'rim': 45.0, 'hole': 39.6, 'corner': 5.0, 'back': -27.0, 'front': 5.0, 'tube': 38.4, 'deep': -40.0, 'vane': 17.0, 'thick': 2.0, 'tilt': 14.0}
TOGGLE = {'nut': 7.2, 'collar': 5.2, 'ball': 3.7, 'root': 1.6, 'tip': 2.9, 'long': 15.5, 'lean': 17.0}
GUARD = {'wide': 32.0, 'tall': 44.0, 'bar': 2.7, 'thick': 2.4, 'corner': 9.0}
COVER = {'wide': 25.0, 'long': 31.0, 'tall': 17.0, 'wall': 1.7, 'corner': 5.0}
PADDLE = ((52, -16), (84, -13), (107, 3), (125, 31), (133, 63), (128, 76), (116, 74), (107, 52), (93, 28), (76, 14), (52, 8))
PULL_DEGREES = 6.5
PADDLE_BACK = -37.0
PADDLE_THICK = 4.4

Parts = dict[str, list[Shape]]


def smooth(shape: Shape, edges: list, radius: float) -> Shape:
    for size in (radius, radius * 0.6, radius * 0.3):
        try:
            made = fillet(edges, size)
            if made.is_valid and made.volume > 0:
                return made
        except Exception:
            continue
    print('   no fillet of', radius)
    return shape


def crown(shape: Shape, radius: float) -> Shape:
    return smooth(shape, list(shape.edges().group_by(Axis.Z)[-1]), radius)


def rounded(sketch, radius: float):
    return fillet(sketch.vertices(), radius)


def raised(sketch, low: float, high: float):
    return Pos(0, 0, low) * extrude(sketch, high - low)


def vent_rim() -> Parts:
    ring = raised(rounded(RegularPolygon(VENT['rim'], 6), VENT['corner']), VENT['back'], VENT['front']) - raised(rounded(RegularPolygon(VENT['hole'], 6), VENT['corner'] - 1), VENT['back'] - 1, VENT['front'] + 1)
    return {'MetalDark': [crown(ring, 1.5)]}


def vent_body() -> Parts:
    outer, inner = rounded(RegularPolygon(VENT['hole'] + 0.6, 6), 4), rounded(RegularPolygon(VENT['tube'], 6), 3.4)
    tube = raised(outer, VENT['deep'], 1.2) - raised(inner, VENT['deep'] + 2.4, 2)
    fins = [Pos(x, 0, -30) * Box(1.6, 62, 9) for x in (-19.5, -6.5, 6.5, 19.5)]
    return {'Plastic': [tube, *[fin & raised(inner, VENT['deep'], 2) for fin in fins]]}


def vent_vanes() -> Parts:
    slats = []
    for y in (-25.6, -12.8, 0.0, 12.8, 25.6):
        half = VENT['tube'] - abs(y) * 0.5774 - 1.6
        slat = Box(half * 2, VENT['thick'], VENT['vane'])
        slats.append(Pos(0, y, -11.5) * Rot(VENT['tilt'], 0, 0) * smooth(slat, list(slat.edges().filter_by(Axis.X)), 0.9))
    return {'VaneBlack': slats}


def vent_knob() -> Parts:
    body = Box(15, 7.2, 11)
    slot = [Pos(x, 0, 5.4) * Box(1.0, 9, 1.4) for x in (-3.6, 0, 3.6)]
    made = smooth(body, list(body.edges()), 1.5)
    for cut in slot:
        made = made - cut
    return {'Metal': [Pos(0, 0, -5.5) * Rot(VENT['tilt'], 0, 0) * made]}


def toggle(lean: float) -> Parts:
    nut = crown(raised(RegularPolygon(TOGGLE['nut'], 6), 0, 3.2), 0.6)
    collar = crown(Pos(0, 0, 3.0) * Cylinder(TOGGLE['collar'], 3.2, align=LOW), 0.6)
    lever = Cone(TOGGLE['root'], TOGGLE['tip'], TOGGLE['long'], align=LOW) + Pos(0, 0, TOGGLE['long']) * Sphere(TOGGLE['tip'])
    ball = Pos(0, 0, 5.6) * Sphere(TOGGLE['ball'])
    return {'MetalDark': [nut, collar], 'Metal': [ball, Pos(0, 0, 6.2) * Rot(-lean, 0, 0) * lever]}


def toggle_guard() -> Parts:
    arch = RectangleRounded(GUARD['wide'], GUARD['tall'], GUARD['corner']) - RectangleRounded(GUARD['wide'] - GUARD['bar'] * 2, GUARD['tall'] - GUARD['bar'] * 2, GUARD['corner'] - GUARD['bar'] + 0.4)
    bar = extrude(Plane.YZ * arch, GUARD['thick'] / 2, both=True)
    bar = smooth(bar, list(bar.edges()), 0.85)
    return {'MetalDark': [bar & (Pos(0, 0, -0.6) * Box(20, 60, 40, align=LOW))]}


def start_base() -> Parts:
    ring = Cylinder(15.5, 3.0, align=LOW) - Pos(0, 0, -1) * Cylinder(11.6, 6, align=LOW)
    button = crown(Cylinder(11.0, 5.2, align=LOW), 1.2) - Pos(0, 0, 42.6) * Sphere(38)
    return {'Metal': [crown(ring, 0.8)], 'Mark': [button]}


def start_cover() -> Parts:
    wide, long, tall, wall = COVER['wide'], COVER['long'], COVER['tall'], COVER['wall']
    outer = extrude(RectangleRounded(wide, long, 3.2), tall)
    outer = crown(outer, COVER['corner'])
    inner = Pos(0, 0, -1) * extrude(RectangleRounded(wide - wall * 2, long - wall * 2, 2.2), tall - wall + 1)
    shell = outer - inner
    for y in (-8, -4, 0, 4, 8):
        shell = shell - Pos(0, y, tall) * Box(wide - 11, 1.3, 1.3)
    lip = Pos(0, -long / 2 - 1.4, 3.2) * Box(12, 5, 2.2)
    lip = smooth(lip, list(lip.edges()), 0.9)
    hinge = Pos(0, long / 2 + 1.6, 3.0) * Rot(0, 90, 0) * Cylinder(2.7, wide + 3.4)
    ears = [Pos(x, long / 2 + 1.6, 1.5) * Box(2.2, 5.4, 3.4) for x in (-wide / 2 - 1.6, wide / 2 + 1.6)]
    return {'CoverRed': [shell + lip], 'Metal': [hinge], 'MetalDark': ears}


def flutes(radius: float, count: int, deep: float):
    a = np.linspace(0, 2 * np.pi, count * 6, endpoint=False)
    r = radius - deep * (0.5 + 0.5 * np.cos(a * count)) ** 2
    return Polygon(*[(float(x), float(y)) for x, y in zip(r * np.cos(a), r * np.sin(a))])


def knob() -> Parts:
    skirt = crown(Cylinder(14.2, 2.6, align=LOW), 0.8)
    body = extrude(flutes(11.2, 30, 0.9), 12.5) & crown(Cylinder(11.4, 12.5, align=LOW), 1.2)
    top = Pos(0, 0, 12.2) * crown(Cylinder(8.8, 1.0, align=LOW), 0.4)
    line = Pos(0, 6.6, 12.9) * Box(1.5, 7.4, 1.0)
    return {'MetalDark': [skirt, body], 'Metal': [top], 'Bone': [line]}


def rocker() -> Parts:
    frame = crown(raised(RectangleRounded(24, 17, 3), 0, 3.0), 0.7) - Pos(0, 0, 1) * extrude(RectangleRounded(20.4, 13.4, 1.8), 6)
    profile = Polygon((-6.4, 0), (6.4, 0), (6.4, 6.0), (0, 3.4), (-6.4, 3.0), align=None)
    body = extrude(Plane.YZ * profile, 10, both=True)
    body = smooth(body, list(body.edges().filter_by(Axis.X)), 0.7)
    dot = Pos(0, 3.6, 4.9) * Rot(22, 0, 0) * Box(5.4, 1.1, 0.7)
    return {'Plastic': [frame], 'VaneBlack': [body], 'Bone': [dot]}


def bolt() -> Parts:
    head = crown(Cylinder(3.4, 2.6, align=LOW), 0.5) - Pos(0, 0, 1.0) * extrude(RegularPolygon(1.95, 6), 3)
    return {'Metal': [head]}


def tweeter() -> Parts:
    ring = crown(Cylinder(17.2, 3.2, align=LOW) - Pos(0, 0, -1) * Cylinder(14.4, 7, align=LOW), 0.9)
    waves = [Pos(0, 0, 0.6) * (Cylinder(radius, 0.7, align=LOW) - Pos(0, 0, -1) * Cylinder(radius - 1.1, 3, align=LOW)) for radius in (13.6, 11.2, 8.8, 6.4)]
    dome = Pos(0, 0, -5.2) * Sphere(7.6) & Pos(0, 0, 0.4) * Cylinder(5.0, 4, align=LOW)
    return {'Metal': [ring], 'MetalDark': [*waves, dome], 'Plastic': [Cylinder(14.8, 0.5, align=LOW)]}


def handle() -> Parts:
    plate = crown(raised(RectangleRounded(138, 42, 15), 0, 3.0), 1.0) - Pos(4, 0, 1.0) * extrude(RectangleRounded(116, 30, 11), 6)
    rows = ((-48, 19, 11.5, 15.0), (-20, 16, 10.0, 17.0), (20, 13.5, 8.5, 17.5), (56, 10.5, 6.5, 15.5))
    grip = Solid.loft([(Plane(origin=(x, 0, z), x_dir=(0, 1, 0), z_dir=(1, 0, 0)) * RectangleRounded(tall, deep, min(tall, deep) * 0.42)).wires()[0] for x, tall, deep, z in rows])
    post = crown(Pos(-44, 0, 0) * Cylinder(9.8, 17.5, align=LOW), 2.0)
    return {'MetalDark': [plate], 'Metal': [grip, post]}


def spoke(rows: tuple[tuple[float, float, float, float, float], ...], across: bool, side: int = 1) -> Shape:
    wires = []
    for at, middle, z, tall, thick in rows:
        plane = Plane(origin=(side * at, middle, z), x_dir=(0, 1, 0), z_dir=(1, 0, 0)) if across else Plane(origin=(middle, at, z), x_dir=(1, 0, 0), z_dir=(0, 1, 0))
        wires.append((plane * RectangleRounded(tall, thick, thick * 0.34)).wires()[0])
    return Solid.loft(wires)


def wheel_frame() -> Parts:
    side_rows = ((34, -18, -21.5, 50, 9.0), (62, -17.5, -19.5, 35, 7.6), (100, -17, -12.5, 29, 7.0), (135, -16, -5.0, 30, 7.4), (168, -14, -1.0, 40, 9.0))
    low_rows = ((-150, 0, -1.0, 78, 9.0), (-120, 0, -6.0, 58, 7.4), (-88, 0, -14.0, 44, 7.4), (-60, 0, -19.5, 46, 8.0), (-32, 0, -21.5, 56, 9.0))
    holes = [Pos(side * 121, -16.6, -40) * extrude(SlotOverall(46, 11.5), 80) for side in (-1, 1)]
    holes.append(Pos(0, -121, -40) * extrude(rounded(Polygon((-9, 17), (9, 17), (17, -15), (-17, -15), align=None), 4), 80))
    made = []
    for piece, cuts in ((spoke(side_rows, True, -1), holes[:1]), (spoke(side_rows, True, 1), holes[1:2]), (spoke(low_rows, False), holes[2:])):
        for cut in cuts:
            piece = piece - cut
        made.append(piece)
    boss = crown(Pos(0, -2, -34) * Cylinder(47, 16, align=LOW), 2.0)
    return {'MetalDark': [*made, boss]}


def wheel_pod() -> Parts:
    body = extrude(rounded(Polygon((-19, 17), (13, 15), (19, 4), (19, -9), (11, -17), (-19, -19), align=None), 4.5), 6.0)
    return {'Carbon': [Pos(0, 0, -5.0) * crown(body, 1.6)]}


def button(cap: str) -> Parts:
    ring = crown(Cylinder(6.7, 3.0, align=LOW) - Pos(0, 0, -1) * Cylinder(5.3, 6, align=LOW), 0.7)
    return {'Metal': [ring], cap: [crown(Cylinder(5.0, 4.8, align=LOW), 1.1)]}


def wheel_rocker() -> Parts:
    body = extrude(Plane.YZ * Polygon((-11, 0), (11, 0), (11, 6.4), (0, 3.6), (-11, 6.4), align=None), 4.2, both=True)
    body = smooth(body, list(body.edges()), 0.9)
    for y in (-8.6, -6.4, 6.4, 8.6):
        body = body - Pos(0, y, 6.2) * Box(10, 0.8, 1.6)
    return {'Metal': [body]}


def wheel_rotary() -> Parts:
    ring = crown(Cylinder(16.0, 3.6, align=LOW) - Pos(0, 0, 1.6) * Cylinder(12.4, 6, align=LOW), 0.9)
    body = crown(Pos(0, 0, 1.4) * extrude(flutes(11.0, 26, 0.7), 6.6), 0.5)
    bar = Pos(0, 0, 7.4) * extrude(SlotOverall(25, 7.4, rotation=62), 6.8)
    ticks = [Rot(0, 0, a) * Pos(0, 14.2, 3.4) * Box(1.0, 2.4, 0.7) for a in (-62, -28, 6, 40)]
    return {'Metal': [ring], 'MetalDark': [body], 'Mark': [crown(bar, 1.5)], 'Bone': ticks}


def paddle(side: int) -> Parts:
    outline = rounded(Polygon(*[(side * x, y) for x, y in PADDLE], align=None), 4.0)
    blade = raised(outline, PADDLE_BACK, PADDLE_BACK + PADDLE_THICK)
    blade = smooth(blade, list(blade.edges().group_by(Axis.Z)[-1]) + list(blade.edges().group_by(Axis.Z)[0]), 1.3)
    stem = Pos(side * 58, -4, PADDLE_BACK - 5) * Box(30, 17, 6)
    marks = [Pos(side * 121, 62, PADDLE_BACK + PADDLE_THICK) * Box(9.5, 2.1, 0.8)]
    if side > 0:
        marks.append(Pos(side * 121, 62, PADDLE_BACK + PADDLE_THICK) * Box(2.1, 9.5, 0.8))
    return {'CarbonBlade': [blade], 'MetalDark': [smooth(stem, list(stem.edges()), 1.2)], 'Bone': marks}


MAKERS: dict[str, Callable[[], Parts]] = {
    'VentRim': vent_rim, 'VentBody': vent_body, 'VentVanes': vent_vanes, 'VentKnob': vent_knob,
    'ToggleUp': lambda: toggle(TOGGLE['lean']), 'ToggleDown': lambda: toggle(-TOGGLE['lean']), 'ToggleGuard': toggle_guard,
    'StartBase': start_base, 'StartCover': start_cover, 'Knob': knob, 'Rocker': rocker, 'Bolt': bolt, 'Tweeter': tweeter, 'Handle': handle,
    'WheelFrame': wheel_frame, 'WheelPod': wheel_pod, 'WheelButton': lambda: button('Bone'), 'WheelButtonRed': lambda: button('Mark'), 'WheelRocker': wheel_rocker, 'WheelRotary': wheel_rotary,
    'PaddleUp': lambda: paddle(1), 'PaddleDown': lambda: paddle(-1),
}


def meshed(shapes: list[Shape], fine: tuple[float, float]) -> tuple[np.ndarray, np.ndarray]:
    points, faces, at = [], [], 0
    for shape in shapes:
        vertices, triangles = shape.tessellate(*fine)
        points.append(np.array([(v.X, v.Y, v.Z) for v in vertices]) * MM)
        faces.append(np.array(triangles, dtype=np.int64) + at)
        at += len(vertices)
    return np.concatenate(points), np.concatenate(faces)


def shared(a: Shape, b: Shape) -> float | None:
    try:
        both = a & b
        solids = both.solids() if hasattr(both, 'solids') else []
        return float(sum(s.volume for s in solids))
    except Exception:
        traceback.print_exc()
        return None


def clearance(made: dict[str, Parts]) -> bool:
    good = True

    def look(name: str, first: list[Shape], second: list[Shape]) -> None:
        nonlocal good
        volumes = [shared(a, b) for a in first for b in second]
        known = [volume for volume in volumes if volume is not None]
        state = 'NOT CHECKED' if not volumes or len(known) < len(volumes) else 'ok' if sum(known) < CLEAR_MM3 else 'TOUCHES'
        good = good and state == 'ok'
        print(f'   clearance {name}: {sum(known):.2f} mm3 {state}')

    whole = lambda name: [shape for shapes in made.get(name, {}).values() for shape in shapes]
    for way in ('ToggleUp', 'ToggleDown'):
        look(f'{way} beside its guard', whole(way), [Pos(15.5, 0, 0) * s for s in whole('ToggleGuard')])
    look('red cover beside the last guard', whole('StartCover'), [Pos(-17.0, 0, 0) * s for s in whole('ToggleGuard')])
    look('vanes inside the vent', whole('VentVanes'), whole('VentRim'))
    for name, side in (('PaddleUp', 1), ('PaddleDown', -1)):
        blade = made.get(name, {}).get('CarbonBlade', [])
        for turn in (0.0, PULL_DEGREES):
            swung = [s.rotate(Axis((side * 52, 0, PADDLE_BACK), (0, 1, 0)), -side * turn) for s in blade]
            look(f'{name} at {turn} degrees behind the spokes', swung, whole('WheelFrame'))
    return good


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    made, arrays, failed = {}, {}, []
    for name, maker in MAKERS.items():
        start = time.time()
        try:
            parts, meshes = maker(), {}
            for material, shapes in parts.items():
                meshes[f'{name}|{material}|points'], meshes[f'{name}|{material}|faces'] = meshed(shapes, FINE['near' if name in NEAR else 'plain'])
            count = sum(len(meshes[f'{name}|{material}|faces']) for material in parts)
            valid = all(shape.is_valid for shapes in parts.values() for shape in shapes)
            made[name] = parts
            arrays.update(meshes)
            print(f'[CAD] {name:16s} {count:6d} triangles  valid {valid}  {time.time() - start:5.1f} s')
        except Exception:
            failed.append(name)
            print(f'[CAD] {name} FAILED')
            traceback.print_exc()
    np.savez_compressed(OUT / 'parts.npz', **arrays)
    try:
        print('[CAD] clearance', 'all clear' if clearance(made) else 'LOOK ABOVE')
    except Exception:
        traceback.print_exc()
    print(f'[CAD] {len(made)} parts, failed: {failed or "none"}')


if __name__ == '__main__':
    main()
