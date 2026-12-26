from __future__ import annotations

import json
import math
import subprocess
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from build123d import Edge, Face, Shape, Solid
from craft_sheets import Pair, Sheet, Triple, arced, chamfered, frame, loft, shrunk, spaced
from helicopter import MM, plus, rounded, spot, way
from helicopter_form import Curve

ROOT = Path(__file__).resolve().parent.parent
READ = """
import { CRAFT, CRAFT_NODES, foldWheel, freshPose, poseCraft, WING_LINES } from './src/world/craft-pose.ts';
import { craftParts, freshParts } from './sim/mirage/craft.ts';
import { SKY } from './sim/mirage/sky-way.ts';
const { leaps, splashes, wheels } = SKY, states = {
  car: [leaps - 10], rest: [], open1: [leaps + 4], open2: [leaps + 8], open3: [leaps + 14], open4: [leaps + 22], open5: [leaps + 34], plane: [leaps + 90, 0, 0, 0, 0.55], boost: [leaps + 90, 0, 0, 0, 1], bank: [leaps + 90, 0.8, 0.5, 34, 0.7],
  sea1: [splashes - 58], sea2: [splashes - 46], sea3: [splashes - 36], sea4: [splashes - 24], boat: [splashes + 90, 0, 0, 0, 0.4], turn: [splashes + 90, 0.7, 0, 9, 0.4],
  land1: [wheels - 26], land2: [wheels - 8], land3: [wheels + 8], land4: [wheels + 20], land5: [wheels + 34], again: [wheels + 70],
};
const poses = {};
for (const [name, [along, steer = 0, climb = 0, roll = 0, thrust = 0.35]] of Object.entries(states)) {
  const parts = along === undefined ? { wheels: 0.001, tail: 0.001, wings: 0.001, jet: 0.001, hull: 0.001 } : craftParts(along, freshParts()), pose = freshPose();
  poseCraft(parts, thrust, { steer, climb }, pose);
  poses[name] = { parts: { ...parts }, roll, wheels: [1, -1].map((side) => foldWheel(parts.wheels, side, { turn: 0, inward: 0, up: 0 })), pose: [...pose] };
}
console.log(JSON.stringify({ craft: CRAFT, lines: WING_LINES, nodes: CRAFT_NODES, poses }));
"""
SHEET = json.loads(subprocess.run(['node', '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', READ], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
WING, FIN, CANARD, JET, INTAKE, ARCH, KEEL, BOW, TRANSOM, SPONSON, LAMPS = (SHEET['craft'][name] for name in ('wing', 'fin', 'canard', 'jet', 'intake', 'arch', 'keel', 'bow', 'transom', 'sponson', 'lamps'))
LINES = SHEET['lines']
SMOOTH = (1.0, 0.22)
PLAIN = (1.0, 0.36)
SMALL = (0.8, 0.62)
ROUGH = (5.0, 0.6)
COARSE = (4.0, 0.8)
BLUNT = 0.0022
GROOVE = 0.0024
GAP = 0.004
SIDES = 6
INNER_STOPS = [station[0] for station in WING['stations'][1:2]]


def lerp(a: float, b: float, share: float) -> float:
    return a + (b - a) * share


def half_foil(c: float, thick: float, chord: float) -> float:
    c = min(max(c, 0.0), 1.0)
    return 5 * thick * (0.2969 * math.sqrt(c) - 0.126 * c - 0.3516 * c ** 2 + 0.2843 * c ** 3 - 0.1036 * c ** 4) + BLUNT * c


def mean_line(c: float, camber: float) -> float:
    return camber / 0.16 * (0.8 * c - c * c) if c < 0.4 else camber / 0.36 * (0.2 + 0.8 * c - c * c)


@dataclass(frozen=True)
class Blade:
    edges: Callable[[float, float], tuple[float, float]]
    thick: Callable[[float], float]
    seat: Callable[[float, float, float, float], Triple]
    camber: float = 0.0
    span: float = 1.0

    def at(self, s: float, c: float, side: float, lift: float = 0.0) -> Triple:
        lead, trail = self.edges(s, c)
        chord = lead - trail
        return self.seat(s, c, lead - c * chord, mean_line(c, self.camber) * chord + side * half_foil(c, self.thick(s), chord) + lift)

    def share(self, s: float, z: float) -> float:
        lead, trail = self.edges(s, 0.5)
        return (lead - z) / (lead - trail)


def outline(blade: Blade, s: float, start: float, end: float, form: str, count: int, groove: float, shrink: float) -> list[Triple]:
    lead, trail = blade.edges(s, (start + end) / 2)
    chord, whole = lead - trail, form in ('nose', 'whole')
    least = half_foil(end if form == 'nose' else (start + end) / 2, blade.thick(s), chord)
    squash, a, b = 1 - min(shrink / max(least, 1e-4), 0.6), start + shrink / chord * (0.5 if whole else 1), end - shrink / chord
    sunk = lambda c: min(groove, 0.5 * half_foil(c, blade.thick(s), chord))
    over, under = lambda c, by=0.0: blade.at(s, c, squash, -by), lambda c, by=0.0: blade.at(s, c, -squash, by)
    g = groove / chord
    behind = b if form in ('tail', 'whole', 'flap') else b - g
    edge = [] if form in ('tail', 'whole', 'flap') or groove <= 0 else [over(b, sunk(b)), under(b, sunk(b))]
    if whole:
        shares = [a + (behind - a) * share for share in spaced(0.0, 1.0, count, True)][1:]
        return [blade.at(s, a, 0.0), *(over(c) for c in shares), *edge, *(under(c) for c in reversed(shares))]
    if form == 'flap':
        back = 0.42 * half_foil(a, blade.thick(s), chord) / chord
        shares = spaced(a + back * 2, behind, count)
        return [*(over(c) for c in shares), *(under(c) for c in reversed(shares)), *(blade.at(s, a + back * along, squash * side) for along, side in ((0.55, -0.74), (0.0, 0.0), (0.55, 0.74)))]
    shares = spaced(a + g, behind, count)
    front = [under(a, sunk(a)), over(a, sunk(a))] if groove > 0 else []
    return [*(over(c) for c in shares), *edge, *(under(c) for c in reversed(shares)), *front]


def skin(blade: Blade, near: float, far: float, start: float, end: float, form: str = 'box', count: int = 9, groove: float = GROOVE, breaks: Sequence[float] = ()) -> Sheet:
    inside = [s for s in breaks if near + 0.004 < s < far - 0.004]
    if groove <= 0:
        return loft([outline(blade, s, start, end, form, count, 0.0, 0.0) for s in (near, *inside, far)])
    step = groove / blade.span
    stops = [(near, groove), (near + step, 0.0), *((s, 0.0) for s in inside), (far - step, 0.0), (far, groove)]
    return loft([outline(blade, s, start, end, form, count, groove, shrink) for s, shrink in stops])


def pad(blade: Blade, near: float, far: float, ahead: float, behind: float, up: float, down: float, side: float = 1, soft: float = 0.0012, count: int = 5) -> Sheet:
    def row(s: float, sink: float) -> list[Triple]:
        a, b = blade.share(s, ahead), blade.share(s, behind)
        e = soft / (blade.edges(s, 0.5)[0] - blade.edges(s, 0.5)[1])
        at = lambda c, lift: blade.at(s, c, side, side * lift)
        return [*(at(c, up - sink) for c in spaced(a + e, b - e, count)), at(b, up - soft - sink), at(b, -down), at(a, -down), at(a, up - soft - sink)]
    return loft([row(near, soft), row(near + soft, 0.0), row(far - soft, 0.0), row(far, soft)])


def bevel(shape: Shape, size: float = GROOVE, edges: Sequence[Edge] | None = None) -> Shape:
    whole = list(shape.edges()) if edges is None else list(edges)
    for chosen, note in ((whole, ''), ([edge for edge in whole if edge.length > 0.03 * MM], 'long edges only')):
        try:
            made = shape.chamfer(size * MM, None, chosen)
            if made.is_valid and made.volume > 0:
                if note:
                    print('   bevelled', note)
                return made
        except Exception as error:
            print('   no bevel:', type(error).__name__, str(error)[:70])
    return shape


def facing(blade: Blade, s: float, z: float, side: float = 1) -> tuple[Triple, Triple]:
    c, step = blade.share(s, z), 0.004
    here, along, over = blade.at(s, c, side), blade.at(s, c + step, side), blade.at(s + step, blade.share(s + step, z), side)
    u, v = np.subtract(along, here), np.subtract(over, here)
    out = np.cross(u, v)
    out = out / np.linalg.norm(out)
    centre = blade.at(s, c, 0)
    if float(np.dot(out, np.subtract(here, centre))) < 0:
        out = -out
    return here, (float(out[0]), float(out[1]), float(out[2]))


def barrel(a: Triple, b: Triple, radius: float, count: int = 10, soft: float = 0.0015) -> Sheet:
    run = np.subtract(b, a)
    long = float(np.linalg.norm(run))
    ahead = run / long
    side, up = frame((float(ahead[0]), float(ahead[1]), float(ahead[2])))
    soft = min(soft, long * 0.3, radius * 0.4)
    ring = lambda along, size: [tuple(np.array(a) + ahead * along + (side * math.cos(math.tau * i / count) + up * math.sin(math.tau * i / count)) * size) for i in range(count)]
    return loft([ring(0.0, radius - soft), ring(soft, radius), ring(long - soft, radius), ring(long, radius - soft)])


def slab(outline: Sequence[Pair], place: Callable[[float, float, float], Triple], near: float, far: float, soft: float = 0.0015, radius: float = 0.0, steps: int = 1) -> Sheet:
    shape = arced(outline, radius, steps) if radius > 0 else list(outline)
    small, lean = shrunk(shape, soft), math.copysign(soft, far - near)
    return loft([[place(x, y, depth) for x, y in ring] for ring, depth in ((small, near), (shape, near + lean), (shape, far - lean), (small, far))])


def screw(at: Triple, normal: Triple, radius: float = 0.0062, tall: float = 0.0045) -> Sheet:
    side, up = frame(normal)
    ring = lambda along, size: [tuple(np.array(at) + np.array(normal) * along + (side * math.cos(math.tau * i / SIDES) + up * math.sin(math.tau * i / SIDES)) * size) for i in range(SIDES)]
    return loft([ring(-0.002, radius), ring(tall - 0.0012, radius), ring(tall, radius - 0.0012)], False)


def bar(a: Triple, b: Triple, up: Triple, wide: float, tall: float, soft: float = 0.0) -> Sheet:
    run = np.subtract(b, a)
    long = float(np.linalg.norm(run))
    ahead = run / long
    side = np.cross(up, ahead)
    side /= np.linalg.norm(side)
    rise = np.cross(ahead, side)
    flat = [(-wide / 2, -tall / 2), (wide / 2, -tall / 2), (wide / 2, tall / 2), (-wide / 2, tall / 2)]
    ring = lambda along, shape: [tuple(np.array(a) + ahead * along + side * x + rise * y) for x, y in shape]
    if soft <= 0:
        return loft([ring(0.0, flat), ring(long, flat)])
    return loft([ring(0.0, chamfered(flat, soft)), ring(long, chamfered(flat, soft))])


def tray(outline: Sequence[Pair], radius: float, low: float, high: float) -> Shape:
    return Solid.extrude(Face(rounded(outline, radius, lambda x, z: spot(x, low, z))), way(0, high - low, 0) * MM)


@dataclass(frozen=True)
class Ring:
    at: Triple
    half: float
    high: float
    low: float | None = None
    power: float = 2.0


def ovals(rings: Sequence[Ring], count: int, rows: int) -> Sheet:
    run = [0.0]
    for a, b in zip(rings, rings[1:]):
        run.append(run[-1] + math.dist(a.at, b.at))
    fields = [Curve(run, [pick(ring) for ring in rings]) for pick in (lambda r: r.at[0], lambda r: r.at[1], lambda r: r.at[2], lambda r: r.half, lambda r: r.high, lambda r: r.high if r.low is None else r.low)]
    bow = lambda value: math.copysign(abs(value) ** (2 / rings[0].power), value)
    made = []
    for i in range(rows):
        along = run[-1] * (1 - math.cos(math.pi * i / (rows - 1))) / 2
        x, y, z, half, high, low = (field(along) for field in fields)
        made.append([(x + half * bow(math.cos(math.tau * k / count)), y + (high if math.sin(math.tau * k / count) >= 0 else low) * bow(math.sin(math.tau * k / count)), z) for k in range(count)])
    return loft(made)


def stack(sections: Sequence[tuple[float, Sequence[Pair]]], soft: float = 0.0) -> Sheet:
    rows = [(z, list(shape)) for z, shape in sections]
    if soft > 0:
        way = math.copysign(soft, rows[-1][0] - rows[0][0])
        (a, first), (b, last) = rows[0], rows[-1]
        rows = [(a, shrunk(first, soft)), (a + way, first), *rows[1:-1], (b - way, last), (b, shrunk(last, soft))]
    return loft([[(x, y, z) for x, y in shape] for z, shape in rows])


def faired(rows: Sequence[Sequence[float]], count: int) -> list[list[float]]:
    ordered = sorted(rows)
    curves = [Curve([row[0] for row in ordered], [row[i] for row in ordered]) for i in range(1, len(ordered[0]))]
    return [[z, *(curve(z) for curve in curves)] for z in spaced(ordered[0][0], ordered[-1][0], count)]


Form = Shape | Sheet


@dataclass
class Piece:
    node: str
    finish: str
    name: str
    shapes: list[Form]
    detail: Pair
    light: list[Form]


PIECES: list[Piece] = []


def listed(shapes: Form | Sequence[Form]) -> list[Form]:
    return [shapes] if isinstance(shapes, (Shape, Sheet)) else list(shapes)


def add(node: str, finish: str, name: str, shapes: Form | Sequence[Form], detail: Pair = PLAIN, light: bool | Form | Sequence[Form] = False) -> None:
    made = listed(shapes)
    PIECES.append(Piece(node, finish, name, made, detail, (made if light else []) if isinstance(light, bool) else listed(light)))


def both(node: str, finish: str, name: str, make: Callable[[bool], Form | Sequence[Form]]) -> None:
    add(node, finish, name, make(True), PLAIN, make(False))


def stations_at(stations: Sequence[Sequence[float]], x: float) -> list[float]:
    at = next((i for i in range(len(stations) - 1) if x <= stations[i + 1][0]), len(stations) - 2)
    a, b = stations[at], stations[at + 1]
    share = (x - a[0]) / (b[0] - a[0])
    return [lerp(p, q, share) for p, q in zip(a, b)]
