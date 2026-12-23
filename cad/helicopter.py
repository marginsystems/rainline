from __future__ import annotations

import json
import math
import sys
import time
import traceback
from collections.abc import Callable, Iterable, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from build123d import Axis, Compound, Edge, Face, Plane, Shape, SkipClean, Solid, Vector, Wire, export_step
from helicopter_form import COWL, POD, SPEC, Curve, Pod
from nanocct import TopoDS
from nanocct.BRep import BRep_Tool
from nanocct.BRepAlgoAPI import BRepAlgoAPI_Common
from nanocct.BRepMesh import BRepMesh_IncrementalMesh
from nanocct.BRepOffsetAPI import BRepOffsetAPI_ThruSections
from nanocct.TopAbs import TopAbs_Orientation
from nanocct.TopLoc import TopLoc_Location

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'out/cad')
MM = 1000.0
FINE = (1.6, 0.2)
PLAIN = (1.2, 0.34)
ROUGH = (1.6, 0.5)
OUTWARD = 0.35
SEAL_DEPTH = (0.0015, 0.015)
WINDOW_REACH = 1.25

Triple = tuple[float, float, float]
Pair = tuple[float, float]


def spot(x: float, y: float, z: float) -> Vector:
    return Vector(x * MM, -z * MM, y * MM)


def way(x: float, y: float, z: float) -> Vector:
    return Vector(x, -z, y)


def plus(a: Sequence[float], b: Sequence[float], by: float = 1.0) -> Triple:
    return (a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by)


def unit(a: Sequence[float]) -> Triple:
    size = math.hypot(*a)
    return (a[0] / size, a[1] / size, a[2] / size)


def between(a: float, b: float, share: float) -> float:
    return a + (b - a) * share


def stand(at: Triple, axis: Triple) -> Plane:
    return Plane(origin=spot(*at), z_dir=way(*axis))


@dataclass(frozen=True)
class Ring:
    at: Triple
    half: float
    high: float
    low: float | None = None
    upper: float = 2.0
    lower: float | None = None
    across: Triple = (1.0, 0.0, 0.0)
    up: Triple = (0.0, 1.0, 0.0)


def bow(value: float, power: float) -> float:
    return math.copysign(abs(value) ** (2 / power), value)


def loop(ring: Ring, count: int) -> Wire:
    points = []
    for i in range(count):
        turn = math.tau * i / count + math.pi / 2
        side, rise = math.cos(turn), math.sin(turn)
        power = ring.upper if rise >= 0 else ring.lower or ring.upper
        reach = ring.high if rise >= 0 or ring.low is None else ring.low
        points.append(spot(*plus(plus(ring.at, ring.across, ring.half * bow(side, power)), ring.up, reach * bow(rise, power))))
    return Wire([Edge.make_spline(points, periodic=True)])


def through(wires: Sequence[Wire]) -> Solid:
    made = Solid.loft(wires)
    if made.is_valid and made.volume > 0:
        return made
    print('   loft again without matching the sections')
    maker = BRepOffsetAPI_ThruSections(True, False)
    maker.CheckCompatibility(False)
    for wire in wires:
        maker.AddWire(wire.wrapped)
    maker.Build()
    return Solid(TopoDS.Solid(maker.Shape()))


def blend(rings: Iterable[Ring], count: int = 20) -> Solid:
    return through([loop(ring, count) for ring in rings])


def ring(pod: Pod, z: float, inset: float) -> Ring:
    s = pod.at(z, inset)
    return Ring((0.0, s.mid, z), s.half, s.top - s.mid, s.mid - s.low, s.upper, s.lower)


def skin(pod: Pod, start: float, end: float, count: int, inset: float = 0.0, points: int = 28) -> Solid:
    depths = np.linspace(math.sqrt(pod.nose - inset - start), math.sqrt(pod.nose - inset - end), count)
    return blend([ring(pod, pod.nose - inset - depth * depth, inset) for depth in depths], points)


def rod(a: Triple, b: Triple, radius: float, end: float | None = None) -> Solid:
    along = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
    long, plane = math.hypot(*along), stand(a, unit(along))
    return Solid.make_cylinder(radius * MM, long * MM, plane) if end is None else Solid.make_cone(radius * MM, end * MM, long * MM, plane)


def ball(at: Triple, radius: float) -> Solid:
    return Solid.make_sphere(radius * MM, stand(at, (0.0, 1.0, 0.0)))


def limb(a: Triple, b: Triple, radius: float, end: float | None = None) -> list[Solid]:
    return [rod(a, b, radius, end), ball(a, radius), ball(b, radius if end is None else end)]


def tube(a: Triple, b: Triple, outer: float, inner: float) -> Shape:
    along = unit((b[0] - a[0], b[1] - a[1], b[2] - a[2]))
    return rod(a, b, outer).cut(rod(plus(a, along, -0.01), plus(b, along, 0.01), inner))


def softened(solid: Shape, radius: float, edges: Sequence[Edge] | None = None) -> Shape:
    try:
        return solid.fillet(radius * MM, edges if edges is not None else solid.edges())
    except Exception as error:
        print('   edges stay sharp:', type(error).__name__, str(error)[:80])
        return solid


def slab(low: Triple, high: Triple, soft: float = 0.0) -> Shape:
    box = Solid.make_box((high[0] - low[0]) * MM, (high[2] - low[2]) * MM, (high[1] - low[1]) * MM, Plane(origin=spot(low[0], low[1], high[2])))
    return softened(box, soft) if soft > 0 else box


def pipe(points: Sequence[Triple], radius: float, rings: int = 0) -> Solid:
    path = np.array(points, dtype=float)
    run = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))])
    lines = [Curve(run, path[:, i]) for i in range(3)]
    stops = np.linspace(0, run[-1], rings or max(5, 2 * len(points)))
    at = np.array([[line(float(stop)) for line in lines] for stop in stops])
    ahead = np.gradient(at, axis=0)
    ahead /= np.linalg.norm(ahead, axis=1, keepdims=True)
    side = np.cross(ahead[0], (0.0, 1.0, 0.0) if abs(ahead[0][1]) < 0.9 else (1.0, 0.0, 0.0))
    wires = []
    for place, along in zip(at, ahead):
        side = side - along * float(side @ along)
        side /= np.linalg.norm(side)
        wires.append(Wire.make_circle(radius * MM, Plane(origin=spot(*place), x_dir=way(*side), z_dir=way(*along))))
    return through(wires)


def area(outline: Sequence[Pair]) -> float:
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, [*outline[1:], outline[0]])) / 2


def inset(outline: Sequence[Pair], by: float) -> list[Pair]:
    sign, count, made = math.copysign(1, area(outline)), len(outline), []
    lines = []
    for i in range(count):
        a, b = outline[i], outline[(i + 1) % count]
        size = math.hypot(b[0] - a[0], b[1] - a[1])
        dx, dy = (b[0] - a[0]) / size, (b[1] - a[1]) / size
        lines.append((a[0] - dy * sign * by, a[1] + dx * sign * by, dx, dy))
    for i in range(count):
        ax, ay, adx, ady = lines[i - 1]
        bx, by_, bdx, bdy = lines[i]
        cross = adx * bdy - ady * bdx
        t = ((bx - ax) * bdy - (by_ - ay) * bdx) / cross
        made.append((ax + adx * t, ay + ady * t))
    return made


def rounded(outline: Sequence[Pair], radius: float, place: Callable[[float, float], Vector]) -> Wire:
    count, stops = len(outline), []
    for i in range(count):
        p, a, b = outline[i], outline[i - 1], outline[(i + 1) % count]
        la, lb = math.hypot(a[0] - p[0], a[1] - p[1]), math.hypot(b[0] - p[0], b[1] - p[1])
        u, v = ((a[0] - p[0]) / la, (a[1] - p[1]) / la), ((b[0] - p[0]) / lb, (b[1] - p[1]) / lb)
        half = math.acos(max(-1.0, min(1.0, u[0] * v[0] + u[1] * v[1]))) / 2
        back = min(radius / math.tan(half), la * 0.46, lb * 0.46)
        r = back * math.tan(half)
        mid = (u[0] + v[0], u[1] + v[1])
        size = math.hypot(*mid)
        reach = r / math.sin(half) - r
        stops.append(((p[0] + u[0] * back, p[1] + u[1] * back), (p[0] + mid[0] / size * reach, p[1] + mid[1] / size * reach), (p[0] + v[0] * back, p[1] + v[1] * back)))
    edges = []
    for i, (enter, middle, leave) in enumerate(stops):
        edges.append(Edge.make_three_point_arc(place(*enter), place(*middle), place(*leave)))
        edges.append(Edge.make_line(place(*leave), place(*stops[(i + 1) % count][0])))
    return Wire(edges)


def side_prism(outline: Sequence[Pair], radius: float, near: float, far: float) -> Solid:
    face = Face(rounded(outline, radius, lambda z, y: spot(near, y, z)))
    return Solid.extrude(face, way(far - near, 0, 0) * MM)


def common(a: Shape, b: Shape) -> Shape:
    return a._bool_op((a,), (b,), BRepAlgoAPI_Common())


def foil(chord: float, thick: float, blunt: float, count: int = 12) -> list[Pair]:
    upper = []
    for i in range(count + 1):
        c = (1 - math.cos(math.pi * i / count)) / 2
        upper.append((c * chord, 5 * thick * chord * (0.2969 * math.sqrt(c) - 0.126 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1015 * c ** 4) + blunt * c))
    return [*reversed(upper), *((c, -half) for c, half in upper[1:])]


def foil_wire(points: Sequence[Pair], place: Callable[[float, float], Triple]) -> Wire:
    at = [spot(*place(c, t)) for c, t in points]
    return Wire([Edge.make_spline(at), Edge.make_line(at[-1], at[0])])


@dataclass
class Piece:
    node: str
    finish: str
    region: str
    name: str
    shapes: list[Shape]
    detail: Pair
    keep: str
    copies: int


PIECES: list[Piece] = []
SOLIDS: dict[str, Shape] = {}


def add(node: str, finish: str, region: str, name: str, shapes: Shape | Sequence[Shape], detail: Pair = PLAIN, keep: str = 'all', copies: int = 1) -> None:
    PIECES.append(Piece(node, finish, region, name, [shapes] if isinstance(shapes, Shape) else list(shapes), detail, keep, copies))


def fuselage() -> None:
    body, windows = SPEC['body'], SPEC['windows']
    outer = skin(POD, POD.nose - 0.0016, body['rows'][-1][0], body['sections'])
    inner = skin(POD, body['hollowFrom'], body['hollowTo'], 26, body['skin'])
    SOLIDS['hull'], SOLIDS['room'] = outer, inner
    print('   hull', outer.is_valid, round(outer.volume / 1e9, 3), 'm3, room', inner.is_valid, round(inner.volume / 1e9, 3), 'm3')
    seal, gap, corner = windows['seal'], windows['gap'], windows['corner']
    openings, frames, holes = [], [], []
    for name, window in windows.items():
        if not isinstance(window, dict):
            continue
        near = window.get('post', 0.3)
        for side in (-1, 1):
            openings.append(side_prism(window['outline'], corner, side * near, side * WINDOW_REACH))
            tight = inset(window['outline'], gap)
            frames.append((name, side_prism(tight, corner - gap, side * (near + gap), side * WINDOW_REACH)))
            holes.append(side_prism(inset(window['outline'], seal), corner - seal, side * (near + seal), side * (WINDOW_REACH + 0.01)))
    shell = outer.cut(inner)
    SOLIDS['shell'] = shell.cut(*openings)
    add('Body', 'paint', 'pod', 'hull', SOLIDS['shell'], FINE, 'hull')
    front, back = POD.nose - 0.02, -1.62
    rubber = skin(POD, front, back, 24, SEAL_DEPTH[0]).cut(skin(POD, front - 0.004, back - 0.03, 24, SEAL_DEPTH[1]))
    pane = skin(POD, front, back, 24, windows['glass'][0]).cut(skin(POD, front - 0.004, back - 0.03, 24, windows['glass'][1]))
    for i, ((name, frame), hole) in enumerate(zip(frames, holes)):
        side = 'right' if i % 2 == 0 else 'left'
        add('Body', 'seal', 'pod', f'seal {name} {side}', common(rubber, frame).cut(hole), FINE, 'outside')
        add('Body', 'glass', 'glass', f'pane {name} {side}', common(pane, hole), FINE, 'outside')


def cowling() -> None:
    cowl, intake, exhaust = SPEC['cowl'], SPEC['intake'], SPEC['exhaust']
    shape = skin(COWL, COWL.nose - 0.0016, cowl['rows'][-1][0], cowl['sections'])
    shape = shape.cut(SOLIDS['hull'])
    (ax, ay, az), (long, tall) = intake['at'], intake['size']
    slot = [(az + long / 2, ay - tall * 0.2), (az + long * 0.36, ay + tall / 2), (az - long / 2, ay + tall / 2), (az - long * 0.42, ay - tall / 2), (az + long * 0.36, ay - tall / 2)]
    cuts = []
    for side in (-1, 1):
        cuts.append(side_prism(slot, 0.045, side * (ax - intake['deep']), side * 1.0))
        turn, rise = exhaust['turn'], exhaust['rise']
        aim = (side * math.sin(turn) * math.cos(rise), math.sin(rise), -math.cos(turn) * math.cos(rise))
        x, y, z = exhaust['at']
        root = plus((side * x, y, z), aim, -0.2)
        tip = plus(root, aim, exhaust['length'] + 0.2)
        cuts.append(rod(plus(root, aim, 0.02), plus(root, aim, 1.0), exhaust['radius'] + 0.018))
        add('Body', 'hot', 'works', 'exhaust', [tube(root, tip, exhaust['radius'], exhaust['radius'] - exhaust['wall']), Solid.make_torus((exhaust['radius'] - 0.002) * MM, 0.009 * MM, stand(tip, aim))])
        add('Body', 'soot', 'works', 'exhaust end', rod(plus(root, aim, 0.3), plus(root, aim, 0.31), exhaust['radius'] - 0.006))
        depth = side * (ax - intake['deep'])
        flat = inset(slot, -0.004)
        add('Body', 'dark', 'works', 'intake mesh', side_prism(flat, 0.045, depth, depth + side * 0.012), ROUGH)
        for i in range(6):
            level = ay - tall / 2 + tall * (i + 0.5) / 6
            add('Body', 'dark', 'works', 'intake bar', slab((min(depth, depth + side * 0.05), level - 0.006, az - long * 0.46), (max(depth, depth + side * 0.05), level + 0.006, az + long * 0.4)), ROUGH)
    SOLIDS['cowl'] = shape.cut(*cuts)
    add('Body', 'paint', 'cowl', 'cowling', SOLIDS['cowl'], FINE, 'cowl')


def mast() -> None:
    swash = SPEC['rotor']['swash']
    add('Body', 'rubber', 'works', 'mast boot', [rod((0, 1.12, 0), (0, 1.27, 0), 0.215, 0.12), rod((0, 1.27, 0), (0, 1.33, 0), 0.12, 0.105)])
    add('Body', 'steel', 'works', 'fixed ring', tube((0, swash['y'] - 0.045, 0), (0, swash['y'] - 0.008, 0), swash['radius'] - 0.012, 0.075))
    for i in range(3):
        turn = math.tau * i / 3 + 0.5
        out = (math.sin(turn), 0.0, math.cos(turn))
        add('Body', 'steel', 'works', 'actuator', [rod(plus((0, 1.1, 0), out, 0.235), plus((0, swash['y'] - 0.03, 0), out, 0.165), 0.014), rod(plus((0, 1.1, 0), out, 0.24), plus((0, 1.26, 0), out, 0.2), 0.024)], ROUGH)


def tail() -> None:
    fin, rows = SPEC['fin'], np.array(SPEC['fin']['rows'], dtype=float)
    duct = fin['duct']
    front, back, half = (Curve(rows[:, 0], rows[:, i]) for i in (1, 2, 3))
    levels = [*np.linspace(rows[0, 0], rows[-1, 0], 17), rows[-1, 0] + 0.022]
    levels.insert(0, rows[0, 0] - 0.018)
    wires = []
    for i, y in enumerate(levels):
        held = min(max(y, rows[0, 0]), rows[-1, 0])
        end = i in (0, len(levels) - 1)
        lead, trail, thick = front(held) - (0.05 if end else 0), back(held) + (0.03 if end else 0), half(held) * (0.45 if end else 1)
        chord = lead - trail
        wires.append(foil_wire(foil(chord, 2 * thick / chord, 0.004), lambda c, t, y=y, lead=lead: (t, y, lead - c)))
    solid = through(wires)
    centre = (0.0, duct['y'], duct['z'])
    left, right = plus(centre, (1, 0, 0), 0.6), plus(centre, (-1, 0, 0), 0.6)
    SOLIDS['fin'] = solid.cut(rod(right, left, duct['cut']))
    add('Body', 'paint', 'fin', 'fin', SOLIDS['fin'], FINE)
    ring = tube(plus(centre, (-1, 0, 0), duct['half']), plus(centre, (1, 0, 0), duct['half']), duct['outer'], duct['inner'])
    SOLIDS['duct'] = softened(ring, duct['lip'], [edge for edge in ring.edges() if edge.length > 100 and abs(edge.center().X) > duct['half'] * MM * 0.9])
    add('Body', 'paint', 'duct', 'duct', SOLIDS['duct'], (1.6, 0.26))
    house = softened(rod(plus(centre, (-1, 0, 0), 0.165), plus(centre, (-1, 0, 0), 0.055), 0.112), 0.03)
    add('Body', 'grey', 'works', 'tail gearbox', house)
    for i in range(10):
        turn = math.tau * (i + 0.3) / 10
        out, lean = (0.0, math.sin(turn), math.cos(turn)), (0.0, math.sin(turn + 0.16), math.cos(turn + 0.16))
        add('Body', 'grey', 'works', 'stator', rod(plus(plus(centre, (-1, 0, 0), 0.115), out, 0.1), plus(plus(centre, (-1, 0, 0), 0.115), lean, duct['inner'] + 0.01), 0.013), ROUGH)
    add('Body', 'dark', 'works', 'tail bumper', pipe([(0, -0.2, -6.72), (0, -0.42, -6.86), (0, -0.56, -7.12), (0, -0.6, -7.36)], 0.021))


def stabiliser() -> None:
    s, plate = SPEC['stabiliser'], SPEC['stabiliser']['plate']
    wires = []
    for x in np.linspace(-s['span'], s['span'], 5):
        chord = between(s['chord'][0], s['chord'][1], abs(x) / s['span'])
        wires.append(foil_wire(foil(chord, s['thick'], 0.004), lambda c, t, x=x, chord=chord: (x, s['y'] + t, s['z'] + chord * 0.45 - c)))
    add('Body', 'paint', 'stabiliser', 'stabiliser', through(wires), FINE)
    for side in (-1, 1):
        solid = side_prism(plate['outline'], plate['corner'], side * s['span'] - plate['half'], side * s['span'] + plate['half'])
        SOLIDS[f'plate {side}'] = softened(solid, plate['round'], [edge for edge in solid.edges() if abs(edge.center().X - side * s['span'] * MM) > plate['half'] * MM * 0.9])
        add('Body', 'paint', f'plate {side}', 'end plate', SOLIDS[f'plate {side}'], (1.0, 0.3))
        lamp = 'lamp-red' if side > 0 else 'lamp-green'
        add('Body', lamp, 'works', lamp, limb((side * (s['span'] + 0.024), 0.66, -5.04), (side * (s['span'] + 0.024), 0.66, -5.13), 0.02), ROUGH)
    add('Body', 'lamp-red', 'works', 'beacon', limb((0, 2.3, -7.36), (0, 2.36, -7.37), 0.04), ROUGH)
    add('Body', 'lamp-white', 'works', 'tail light', limb((0, 1.36, -7.49), (0, 1.4, -7.5), 0.022), ROUGH)
    add('Body', 'lamp-white', 'works', 'belly strobe', limb((0, POD.under(0, -1.02) + 0.01, -1.02), (0, POD.under(0, -1.02) - 0.03, -1.02), 0.04), ROUGH)
    cover, rings = SPEC['driveCover'], []
    for i, z in enumerate(np.linspace(cover['from'], cover['to'], 9)):
        size = 0.45 if i == 0 else 1.0
        rings.append(Ring((0.0, POD.at(z).top - 0.03, z), cover['half'] * size, (cover['high'] + 0.03) * (0.3 if i == 0 else 1.0), 0.05, 2.6, 2.0))
    add('Body', 'paint', 'boom', 'drive cover', blend(rings), FINE)


def skids() -> None:
    k = SPEC['skids']
    cross, step = k['cross'], k['step']
    legs: list[Shape] = []
    for side in (-1, 1):
        x, y = side * k['x'], k['y']
        (toe_z, toe_y), front = k['toe'], k['front']
        rise = [(x, y + (toe_y - y) * share ** 2.2, between(front, toe_z, share)) for share in (0.0, 0.17, 0.34, 0.5, 0.66, 0.84, 1.0)]
        legs.append(rod((x, y, k['back']), (x, y, front + 0.01), k['tube']))
        legs.append(pipe([(x, y, front - 0.16), (x, y, front - 0.08), *rise], k['tube'] - 0.0004, 12))
        legs += [ball((x, y, k['back']), k['tube'] * 0.985), ball((x, toe_y, toe_z), k['tube'] * 0.985)]
        for z in cross['at']:
            legs.append(rod((x, y, z - 0.075), (x, y, z + 0.075), k['tube'] + 0.011))
        sx = side * step['x']
        add('Body', 'dark', 'works', 'step', slab((sx - step['wide'] / 2, step['y'] - step['thick'], step['from']), (sx + step['wide'] / 2, step['y'], step['to']), 0.008))
        for z in cross['at']:
            legs.append(rod((sx, step['y'] - 0.012, z), (side * 0.86, step['y'] - 0.02, z), 0.017))
        add('Body', 'rubber', 'works', 'wear shoe', [slab((x - 0.03, y - 0.056, z - 0.16), (x + 0.03, y - 0.03, z + 0.16), 0.006) for z in (*cross['at'], 0.1)], ROUGH)
    for z in cross['at']:
        belly = POD.under(0, z) - 0.045
        fall = k['y'] - belly
        points = []
        for share in np.linspace(-1, 1, 15):
            reach = max(0.0, (abs(share) * k['x'] - cross['belly']) / (k['x'] - cross['belly']))
            points.append((share * k['x'], belly + fall * (1 - math.sqrt(max(0.0, 1 - (reach * 0.985) ** 2.1))), z))
        legs.append(pipe(points, cross['tube']))
        for side in (-1, 1):
            add('Body', 'dark', 'works', 'cross tube saddle', slab((side * 0.42 - 0.05, belly - 0.044, z - 0.06), (side * 0.42 + 0.05, POD.under(0.42, z) + 0.02, z + 0.06), 0.01), ROUGH)
    SOLIDS['skids'] = Compound(legs)
    add('Body', 'grey', 'works', 'skids', legs, (1.2, 0.36))


def blade_aerial(base: Triple, high: float, chord: float, sweep: float) -> Shape:
    x, y, z = base
    outline = [(z + chord / 2, y), (z + chord / 2 - sweep, y + high), (z + chord / 2 - sweep - chord * 0.45, y + high), (z - chord / 2, y)]
    solid = side_prism(outline, abs(high) * 0.12, x - 0.011, x + 0.011)
    return softened(solid, 0.005, [edge for edge in solid.edges() if abs(edge.center().X - x * MM) > 10])


def fittings() -> None:
    cx, cy, cz = SPEC['camera']['pivot']
    under = POD.under(0, cz)
    SOLIDS['collar'] = Compound([rod((cx, under + 0.06, cz), (cx, under - 0.045, cz), 0.15), rod((cx, under - 0.045, cz), (cx, under - 0.075, cz), 0.15, 0.118)])
    add('Body', 'dark', 'works', 'camera collar', SOLIDS['collar'])
    lx, ly, lz = SPEC['lamp']['pivot']
    radius, top = SPEC['lamp']['radius'], POD.under(lx, lz)
    yoke: list[Shape] = [slab((lx - radius - 0.045, ly + 0.17, lz - 0.05), (lx + radius + 0.045, ly + 0.195, lz + 0.05), 0.008), rod((lx, ly + 0.19, lz), (lx, top + 0.05, lz), 0.045)]
    for side in (-1, 1):
        yoke.append(slab((lx + side * (radius + 0.033) - 0.01, ly - 0.035, lz - 0.035), (lx + side * (radius + 0.033) + 0.01, ly + 0.185, lz + 0.035), 0.006))
    SOLIDS['yoke'] = Compound(yoke)
    add('Body', 'dark', 'works', 'lamp yoke', yoke)
    add('Body', 'white', 'works', 'downlink pod', [softened(rod((0, POD.under(0, 1.55) + 0.03, 1.55), (0, POD.under(0, 1.55) - 0.12, 1.55), 0.125), 0.045)])
    add('Body', 'lamp-white', 'works', 'landing light', [ball((0, SPEC['body']['rows'][0][2], POD.nose - 0.018), 0.036)], ROUGH)
    add('Body', 'white', 'works', 'aerials', [blade_aerial((0, POD.over(0, -3.42) + 0.07, -3.42), 0.24, 0.2, 0.13), blade_aerial((0, POD.over(0, -4.3) + 0.07, -4.3), 0.17, 0.16, 0.09)])
    add('Body', 'dark', 'works', 'belly aerials', [blade_aerial((0.24, POD.under(0.24, -1.3) + 0.01, -1.3), -0.2, 0.17, 0.1), blade_aerial((-0.24, POD.under(-0.24, 0.55) + 0.01, 0.55), -0.12, 0.15, 0.05)])
    cutter = [(1.5, POD.over(0, 1.5) - 0.02), (1.42, POD.over(0, 1.42) + 0.15), (1.36, POD.over(0, 1.36) + 0.15), (1.22, POD.over(0, 1.22) - 0.02)]
    add('Body', 'dark', 'works', 'wire cutter', side_prism(cutter, 0.012, -0.009, 0.009), ROUGH)
    for side in (-1, 1):
        arm = []
        for share in np.linspace(0, 1, 7):
            x, y = side * (0.085 + 0.09 * share), -0.2 + 0.52 * share
            z = POD.front(x, y)
            ahead, rise = POD.front(x, y - 0.01) - POD.front(x, y + 0.01), 0.02
            out = unit((side * 0.12, ahead, rise))
            arm.append(plus((x, y, z), out, 0.016))
        add('Body', 'rubber', 'works', 'wiper', [pipe(arm, 0.0085), rod(plus(arm[0], (0, 0, 1), -0.05), plus(arm[0], (0, 0, 1), 0.018), 0.02)], ROUGH)
        for z, y in ((0.79, -0.43), (0.45, -0.43)):
            x = POD.side(y, z)
            add('Body', 'dark', 'works', 'door handle', slab((side * x - 0.012, y - 0.016, z - 0.065), (side * x + 0.012, y + 0.016, z + 0.065), 0.007), ROUGH)
        for z, y in ((1.97, -0.36), (1.97, -0.68), (1.93, 0.13)):
            x = POD.side(y, z)
            add('Body', 'grey', 'works', 'hinge', limb((side * (x + 0.002), y - 0.03, z), (side * (x + 0.002), y + 0.03, z), 0.012), ROUGH)
        rail = [(side * (POD.side(-0.33, z) + 0.002), -0.33, z) for z in np.linspace(-0.5, -1.5, 7)]
        add('Body', 'dark', 'works', 'door rail', pipe(rail, 0.012), ROUGH)


def pilot(x: float) -> None:
    torso = [Ring((x, y, z), half, deep, None, 2.6, None, (1, 0, 0), (0, 0, 1)) for y, z, half, deep in ((-0.42, 0.88, 0.17, 0.12), (-0.24, 0.85, 0.158, 0.115), (-0.02, 0.82, 0.19, 0.13), (0.1, 0.82, 0.2, 0.108), (0.165, 0.825, 0.1, 0.075), (0.2, 0.835, 0.06, 0.06))]
    add('Body', 'cloth', 'works', 'pilot', blend(torso, 16), ROUGH)
    for side in (-1, 1):
        shoulder, elbow, hand = (x + side * 0.2, 0.085, 0.83), (x + side * 0.235, -0.16, 1.0), (x + side * 0.08, -0.17, 1.32)
        hip, knee, foot = (x + side * 0.09, -0.37, 0.95), (x + side * 0.15, -0.31, 1.38), (x + side * 0.11, -0.7, 1.62)
        add('Body', 'cloth', 'works', 'pilot limbs', [*limb(shoulder, elbow, 0.056, 0.047), *limb(elbow, hand, 0.045, 0.036), *limb(hip, knee, 0.083, 0.064), *limb(knee, foot, 0.06, 0.05)], (2.0, 0.6))
        add('Body', 'dark', 'works', 'pilot harness', pipe([(x + side * 0.03, -0.3, 0.98), (x + side * 0.085, -0.02, 0.962), (x + side * 0.105, 0.13, 0.905), (x + side * 0.1, 0.165, 0.8)], 0.014), ROUGH)
    head = (x, 0.335, 0.85)
    add('Body', 'white', 'works', 'helmet', [ball(head, 0.142)], (1.6, 0.4))
    add('Body', 'visor', 'works', 'visor', [ball(plus(head, (0, -0.012, 0.026)), 0.128)], (1.6, 0.4))
    add('Body', 'dark', 'works', 'headset', [rod(plus(head, (-0.15, -0.02, -0.005)), plus(head, (0.15, -0.02, -0.005)), 0.05)], ROUGH)


def cabin() -> None:
    room = SOLIDS['room']
    add('Body', 'floor', 'works', 'floor', common(slab((-0.9, -0.83, -1.48), (0.9, -0.79, 2.3)), room), PLAIN)
    add('Body', 'trim', 'works', 'bulkhead', common(slab((-0.95, -0.9, -1.52), (0.95, 0.9, -1.47)), room), PLAIN)
    for x in (-0.38, 0.38):
        add('Body', 'seat', 'works', 'seat', [slab((x - 0.23, -0.55, 0.72), (x + 0.23, -0.43, 1.2), 0.03), slab((x - 0.22, -0.46, 0.56), (x + 0.22, 0.17, 0.69), 0.035), slab((x - 0.12, 0.19, 0.58), (x + 0.12, 0.38, 0.67), 0.03)], ROUGH)
        add('Body', 'dark', 'works', 'seat base', slab((x - 0.17, -0.8, 0.76), (x + 0.17, -0.54, 1.12)), ROUGH)
        pilot(x)
        add('Body', 'dark', 'works', 'stick', [rod((x, -0.79, 1.42), (x + 0.02, -0.14, 1.33), 0.013), rod((x - 0.25, -0.6, 0.8), (x - 0.25, -0.38, 1.2), 0.013)], ROUGH)
        for dx in (-0.115, 0.115):
            add('Body', 'screen', 'works', 'screen', slab((x + dx - 0.098, -0.41, 1.632), (x + dx + 0.098, -0.255, 1.648)), ROUGH)
    panel = [(1.65, -0.5), (1.65, -0.22), (1.61, -0.185), (1.72, -0.15), (2.02, -0.185), (2.2, -0.31), (2.02, -0.5)]
    add('Body', 'trim', 'works', 'instrument panel', softened(side_prism(panel, 0.014, -0.46, 0.46), 0.02), PLAIN)
    add('Body', 'trim', 'works', 'console', slab((-0.105, -0.8, 0.95), (0.105, -0.47, 1.7), 0.02), ROUGH)
    add('Body', 'seat', 'works', 'bench', [slab((-0.62, -0.54, -0.86), (0.62, -0.42, -0.38), 0.03), slab((-0.62, -0.44, -1.0), (0.62, 0.2, -0.87), 0.035)], ROUGH)
    add('Body', 'dark', 'works', 'rack', slab((-0.3, -0.79, -0.2), (0.3, -0.12, 0.2), 0.015), ROUGH)
    for i in range(2):
        add('Body', 'screen', 'works', 'monitor', slab((-0.26 + i * 0.27, -0.36, -0.215), (-0.01 + i * 0.27, -0.18, -0.2)), ROUGH)


def rotor() -> None:
    r = SPEC['rotor']
    count, rim, root = r['blades'], r['radius'], r['root']
    swash = r['swash']['y'] - r['pivot'][1]

    def flap(at: float) -> float:
        return r['cone'] * at - r['droop'] * (at / rim) ** 2

    stops = [(0.8, 0.17, 0.4), (0.93, 0.2, 0.28), (1.12, 0.265, 0.155), (1.35, r['chord'], 0.122), *((at, r['chord'], r['thick']) for at in (1.9, 2.6, 3.3, 4.0, 4.6)), (4.9, r['chord'] * 0.985, 0.108), (5.07, r['chord'] * 0.93, 0.1), (5.17, r['chord'] * 0.82, 0.095), (rim - 0.018, r['chord'] * 0.62, 0.09), (rim, r['chord'] * 0.44, 0.085)]
    wires = []
    for at, chord, thick in stops:
        share = (at - root) / (rim - root)
        pitch, back = r['pitch'] + r['twist'] * max(0.0, share), r['sweep'] * max(0.0, (at - 4.88) / (rim - 4.88)) ** 2
        c, s = math.cos(pitch), math.sin(pitch)
        wires.append(foil_wire(foil(chord, thick, 0.0022, 10), lambda q, t, at=at, chord=chord, c=c, s=s, back=back: ((0.27 * chord - q - back) * c - t * s, flap(at) + (0.27 * chord - q - back) * s + t * c, at)))
    SOLIDS['blade'] = through(wires)
    add('Rotor', 'blade', 'works', 'blade', SOLIDS['blade'], (1.6, 0.3), 'all', count)
    grip = [Ring((0.0, flap(at) * 0.6 + 0.0, at), half, high, None, 3.0) for at, half, high in ((0.3, 0.05, 0.034), (0.36, 0.078, 0.05), (0.48, 0.088, 0.056), (0.66, 0.092, 0.05), (0.8, 0.094, 0.043), (0.9, 0.07, 0.034))]
    add('Rotor', 'composite', 'works', 'grip', blend(grip), PLAIN, 'all', count)
    lug = swash + 0.012
    horn, link = (0.185, 0.004, 0.42), (0.1, lug, 0.19)
    add('Rotor', 'steel', 'works', 'arm', slab((-0.066, -0.036, 0.1), (0.066, 0.036, 0.37), 0.012), PLAIN, 'all', count)
    add('Rotor', 'steel', 'works', 'pitch horn', [slab((0.06, -0.018, 0.37), (0.205, 0.022, 0.47), 0.01)], ROUGH, 'all', count)
    add('Rotor', 'steel', 'works', 'pitch link', [rod(link, horn, 0.0125), ball(link, 0.022), ball(horn, 0.022)], ROUGH, 'all', count)
    add('Rotor', 'steel', 'works', 'swash lug', rod((0.06, lug, 0.12), link, 0.018), ROUGH, 'all', count)
    add('Rotor', 'dark', 'works', 'damper', [rod((-0.125, 0.012, 0.2), (-0.118, 0.018, 0.5), 0.03), rod((-0.125, 0.012, 0.17), (-0.117, 0.018, 0.54), 0.014)], ROUGH, 'all', count)
    add('Rotor', 'steel', 'works', 'blade bolts', [rod((x, flap(0.76) * 0.6 - 0.066, 0.76), (x, flap(0.76) * 0.6 + 0.066, 0.76), 0.017) for x in (-0.042, 0.042)], ROUGH, 'all', count)
    add('Rotor', 'steel', 'works', 'plate bolts', rod((0.0, 0.06, 0.155), (0.0, 0.088, 0.155), 0.013), ROUGH, 'all', count)
    add('Rotor', 'steel', 'works', 'mast', rod((0, r['mast']['from'] - r['pivot'][1], 0), (0, 0.02, 0), r['mast']['radius']), PLAIN)
    add('Rotor', 'steel', 'works', 'turning ring', tube((0, swash - 0.004, 0), (0, swash + 0.034, 0), r['swash']['radius'] - 0.028, r['mast']['radius'] + 0.012), PLAIN)
    add('Rotor', 'steel', 'works', 'hub plates', [softened(rod((0, 0.04, 0), (0, 0.066, 0), 0.2), 0.008), softened(rod((0, -0.066, 0), (0, -0.04, 0), 0.2), 0.008), rod((0, -0.05, 0), (0, 0.05, 0), 0.115)], PLAIN)
    add('Rotor', 'grey', 'works', 'hub cap', [softened(rod((0, 0.06, 0), (0, 0.13, 0), 0.105, 0.075), 0.02)], PLAIN)


def fan() -> None:
    t = SPEC['tail']
    count, rim, root = t['blades'], t['radius'], t['root']
    wires = []
    for share in (0.0, 0.35, 0.7, 1.0):
        at, pitch = between(root * 0.8, rim, share), between(0.72, 0.36, share)
        c, s = math.cos(pitch), math.sin(pitch)
        wires.append(foil_wire(foil(t['chord'], 0.12, 0.001, 8), lambda q, h, at=at, c=c, s=s: ((0.4 * t['chord'] - q) * s + h * c, at, (0.4 * t['chord'] - q) * c - h * s)))
    SOLIDS['fan blade'] = through(wires)
    add('TailRotor', 'composite', 'works', 'fan blade', SOLIDS['fan blade'], ROUGH, 'all', count)
    add('TailRotor', 'grey', 'works', 'fan hub', [softened(rod((-0.045, 0, 0), (0.05, 0, 0), root), 0.018), softened(rod((0.045, 0, 0), (0.1, 0, 0), 0.085, 0.05), 0.012)], PLAIN)


def camera() -> None:
    radius = SPEC['camera']['radius']
    face = radius * 0.86
    shape: Shape = ball((0, 0, 0), radius).cut(slab((-0.3, -0.3, face), (0.3, 0.3, 0.4)))
    lenses = ((-0.032, 0.012, 0.058), (0.056, 0.03, 0.026), (0.055, -0.034, 0.02))
    shape = shape.cut(*[rod((x, y, face - 0.012), (x, y, face + 0.05), size) for x, y, size in lenses])
    for side in (-1, 1):
        shape = shape.cut(tube((side * 0.118, 0, 0), (side * 0.124, 0, 0), 0.3, 0.151))
    SOLIDS['camera'] = shape
    add('Camera', 'white', 'works', 'camera ball', shape, (0.8, 0.22), 'camera')
    add('Camera', 'lens', 'works', 'camera lenses', [rod((x, y, face - 0.014), (x, y, face - 0.004), size - 0.003) for x, y, size in lenses], (0.8, 0.3))
    add('Camera', 'dark', 'works', 'camera rims', [Solid.make_torus((size + 0.003) * MM, 0.004 * MM, stand((x, y, face), (0.0, 0.0, 1.0))) for x, y, size in lenses], ROUGH)


def lamp() -> None:
    radius, long = SPEC['lamp']['radius'], SPEC['lamp']['length']
    back, front = -long * 0.48, long * 0.52
    housing = tube((0, 0, back + 0.03), (0, 0, front), radius, radius - 0.01)
    SOLIDS['lamp'] = Compound([housing, rod((0, 0, back), (0, 0, back + 0.05), radius * 0.7, radius)])
    add('Lamp', 'dark', 'works', 'lamp housing', [housing, rod((0, 0, back), (0, 0, back + 0.05), radius * 0.7, radius), Solid.make_torus((radius - 0.004) * MM, 0.009 * MM, stand((0, 0, front), (0, 0, 1)))])
    add('Lamp', 'dark', 'works', 'lamp fins', [rod((0, 0, back + 0.075 + i * 0.024), (0, 0, back + 0.081 + i * 0.024), radius + 0.012) for i in range(4)], ROUGH)
    add('Lamp', 'dark', 'works', 'lamp pins', rod((-radius - 0.03, 0, 0), (radius + 0.03, 0, 0), 0.018), ROUGH)
    add('Lamp', 'beam', 'beam', 'lamp glass', rod((0, 0, front - 0.022), (0, 0, front - 0.012), radius - 0.011), PLAIN)


def turned(shape: Shape, axis: Axis, turn: float) -> Shape:
    return shape.rotate(axis, math.degrees(turn))


def placed(shape: Shape, pivot: Sequence[float]) -> Shape:
    return shape.translate(spot(*pivot))


def clearances() -> list[dict]:
    need, r, report = SPEC['clearance'], SPEC['rotor'], []

    def note(name: str, limit: float, poses: Iterable[tuple[str, Shape, Shape]]) -> None:
        gaps = [(pose, Compound(a.faces()).distance_to(Compound(b.faces())) / MM) for pose, a, b in poses]
        pose, gap = min(gaps, key=lambda item: item[1])
        report.append({'pair': name, 'gap': round(gap, 4), 'pose': pose, 'need': limit, 'tested': len(gaps), 'ok': gap >= limit})
        print(f"   {name}: {gap * MM:.0f} mm at {pose}, needs {limit * MM:.0f}")

    drop = (r['restDroop'] + r['cone'] * r['radius'] - r['droop']) / r['radius']
    low = turned(SOLIDS['blade'], Axis((0, 0, 0), way(1, 0, 0)), drop)
    aft = [(f'{math.degrees(turn):.0f} deg from aft, {name}', placed(turned(turned(low, Axis((0, 0, 0), way(0, 1, 0)), math.pi + turn), Axis((0, 0, 0), way(1, 0, 0)), tilt), r['pivot'])) for turn in (-0.3, -0.12, 0.0, 0.12, 0.3) for name, tilt in (('level', 0.0), ('disc back', -r['tilt']))]
    print('   volumes', {name: round(shape.volume / 1e9, 5) for name, shape in SOLIDS.items() if isinstance(shape, Solid)})
    note('blade to boom and fin', need['bladeBoom'], [(f'{pose}, {name}', blade, SOLIDS[name]) for pose, blade in aft for name in ('hull', 'fin')])
    around = [(f'{turn} deg, disc tilted', placed(turned(turned(low, Axis((0, 0, 0), way(0, 1, 0)), math.radians(turn)), Axis((0, 0, 0), way(1, 0, 0)), tilt), r['pivot'])) for turn in range(0, 360, 45) for tilt in (-r['tilt'], r['tilt'])]
    note('blade to cowling', need['bladeCowl'], [(pose, blade, SOLIDS['cowl']) for pose, blade in around])
    fan_blade = SOLIDS['fan blade']
    note('tail blade to duct', need['tailDuct'], [(f'{turn} deg', placed(turned(fan_blade, Axis((0, 0, 0), way(1, 0, 0)), math.radians(turn)), SPEC['tail']['pivot']), SOLIDS['duct']) for turn in (0, 10, 20, 30)])
    camera_at, ground = SPEC['camera']['pivot'], slab((-3, SPEC['ground'] - 0.1, -4), (3, SPEC['ground'], 4))
    eye = placed(ball((0, 0, 0), SPEC['camera']['radius']), camera_at)
    note('camera to ground', need['cameraGround'], [('any', eye, ground)])
    note('camera to belly and skids', need['cameraBody'], [('any', eye, SOLIDS[name]) for name in ('hull', 'skids')])
    lamps = [(f'yaw {yaw} pitch {pitch}', placed(turned(turned(SOLIDS['lamp'], Axis((0, 0, 0), way(1, 0, 0)), math.radians(pitch)), Axis((0, 0, 0), way(0, 1, 0)), math.radians(yaw)), SPEC['lamp']['pivot'])) for yaw in (0,) for pitch in (-10, 0, 30, 60, 90)]
    note('lamp to ground', need['lampGround'], [(pose, shape, ground) for pose, shape in lamps])
    note('lamp to belly and skids', need['lampBody'], [(pose, shape, SOLIDS[name]) for pose, shape in lamps for name in ('hull', 'skids')])
    return report


def outside(points: np.ndarray, normals: np.ndarray, pod: Pod) -> float:
    ahead = np.minimum(points[:, 2], pod.nose - 0.75)
    core = np.stack([np.zeros(len(points)), np.interp(ahead, pod.stops, pod.middles), ahead], axis=1)
    out = points - core
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    return float(np.mean(np.sum(out * normals, axis=1)))


def faces_of(shape: Shape, detail: Pair) -> Iterable[tuple[np.ndarray, np.ndarray, np.ndarray]]:
    BRepMesh_IncrementalMesh(shape.wrapped, detail[0], False, detail[1], True)
    for face in shape.faces():
        place = TopLoc_Location()
        poly = BRep_Tool.Triangulation_s(face.wrapped, place)
        if poly is None:
            print('   a face has no triangles')
            continue
        trsf = place.Transformation()
        turn, move = trsf.VectorialPart(), trsf.TranslationPart()
        rotation = np.array([[turn.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)])
        points = np.array(poly.InternalNodes(), dtype=np.float64).reshape(-1, 3) @ rotation.T + np.array([move.X(), move.Y(), move.Z()])
        if not poly.HasNormals():
            poly.ComputeNormals()
        normals = np.array(poly.InternalNormals(), dtype=np.float64).reshape(-1, 3) @ rotation.T
        corners = np.array(poly.InternalTriangles(), dtype=np.int64).reshape(-1, 3) - 1
        if face.wrapped.Orientation() == TopAbs_Orientation.TopAbs_REVERSED:
            normals, corners = -normals, corners[:, [0, 2, 1]]
        points = np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1) / MM
        normals = np.stack([normals[:, 0], normals[:, 2], -normals[:, 1]], axis=1)
        a, b, c = (points[corners[:, i]] for i in range(3))
        flat = np.cross(b - a, c - a)
        size = np.linalg.norm(flat, axis=1)
        corners, flat, size = corners[size > 1e-12], flat[size > 1e-12], size[size > 1e-12]
        length = np.linalg.norm(normals, axis=1)
        for i in np.nonzero(~np.isfinite(length) | (length < 0.5))[0]:
            touching = np.any(corners == i, axis=1)
            normals[i] = flat[touching].sum(axis=0) if touching.any() else (0, 1, 0)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
        yield points, normals, corners


def gather(piece: Piece) -> dict[str, list[tuple[np.ndarray, np.ndarray, np.ndarray]]]:
    found: dict[str, list[tuple[np.ndarray, np.ndarray, np.ndarray]]] = {}
    for shape in piece.shapes:
        for points, normals, corners in faces_of(shape, piece.detail):
            finish = piece.finish
            if piece.keep in ('hull', 'outside', 'cowl'):
                facing = outside(points, normals, COWL if piece.keep == 'cowl' else POD)
                if facing < -OUTWARD:
                    if piece.keep != 'hull':
                        continue
                    finish = 'lining'
                elif facing < OUTWARD:
                    if piece.finish == 'glass':
                        continue
                    finish = 'edge'
                elif piece.keep == 'hull' and points[:, 2].min() > POD.nose - 0.01:
                    finish = 'lamp-white'
            if piece.keep == 'camera' and np.mean(np.linalg.norm(points, axis=1)) < SPEC['camera']['radius'] * 0.985:
                finish = 'dark'
            found.setdefault(finish, []).append((points, normals, corners))
    return found


def write() -> None:
    arrays: dict[str, np.ndarray] = {}
    listed, total = [], 0
    for piece in PIECES:
        try:
            found = gather(piece)
        except Exception:
            print('   no triangles for', piece.name)
            traceback.print_exc(limit=2)
            continue
        for finish, parts in found.items():
            index, offset, corners = len(listed), 0, []
            for points, _, triangles in parts:
                corners.append(triangles + offset)
                offset += len(points)
            arrays[f'{index}.v'] = np.concatenate([part[0] for part in parts]).astype(np.float32)
            arrays[f'{index}.n'] = np.concatenate([part[1] for part in parts]).astype(np.float32)
            arrays[f'{index}.t'] = np.concatenate(corners).astype(np.int32)
            count = len(arrays[f'{index}.t'])
            total += count * piece.copies
            listed.append({'node': piece.node, 'finish': finish, 'region': 'lining' if finish == 'lining' else piece.region, 'name': piece.name, 'copies': piece.copies, 'triangles': count})
    np.savez(OUT / 'parts.npz', **arrays)
    (OUT / 'parts.json').write_text(json.dumps(listed, indent=1))
    names: dict[str, int] = {}
    for item in listed:
        key = f"{item['node']} {item['name']} ({item['finish']})"
        names[key] = names.get(key, 0) + item['triangles'] * item['copies']
    for key, count in sorted(names.items(), key=lambda pair: -pair[1])[:40]:
        print(f'   {count:7d}  {key}')
    print('triangles in all', total, 'from', len(PIECES), 'pieces')


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    failed = []
    with SkipClean():
        for step in (fuselage, cowling, mast, tail, stabiliser, skids, fittings, cabin, rotor, fan, camera, lamp):
            begun = time.time()
            try:
                step()
                print(f'{step.__name__}: {time.time() - begun:.1f} s')
            except Exception:
                failed.append(step.__name__)
                print(f'{step.__name__}: FAILED after {time.time() - begun:.1f} s')
                traceback.print_exc()
            sys.stdout.flush()
        begun = time.time()
        write()
        print(f'triangles: {time.time() - begun:.1f} s')
        broken = [f'{piece.node} {piece.name}' for piece in PIECES for shape in piece.shapes if not shape.is_valid]
        print('solids that do not check:', broken or 'none')
        try:
            report = clearances()
        except Exception:
            traceback.print_exc()
            report = []
        (OUT / 'clearance.json').write_text(json.dumps({'gaps': report, 'failed': failed, 'broken': broken}, indent=1))
        print('clearances', 'all kept' if report and all(item['ok'] for item in report) else 'NOT ALL KEPT', '| failed steps:', failed or 'none')
        try:
            begun = time.time()
            export_step(Compound([shape for piece in PIECES for shape in piece.shapes if piece.node == 'Body']), str(OUT / 'helicopter-body.step'))
            export_step(Compound([shape for piece in PIECES for shape in piece.shapes if piece.node == 'Rotor']), str(OUT / 'helicopter-rotor.step'))
            print(f'STEP: {time.time() - begun:.1f} s')
        except Exception:
            traceback.print_exc()


if __name__ == '__main__':
    main()
