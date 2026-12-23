from __future__ import annotations
from collections.abc import Sequence
from math import cos, pi, radians, sin
import numpy as np
from bay_shapes import Mesh, block, bolt, curve, drawn, ease, faced, faceted, frame, joined, lathe, mirrored, plate, ribbed, rounded, sheet, tube, unit

KINDS = ('carbon', 'crackle', 'cast', 'bright', 'rubber', 'iron', 'foil', 'silicone', 'cap', 'satin', 'void', 'pipe')
Part = tuple[str, float | np.ndarray, Mesh]

SPINE = ((-1.75, .935), (-1.62, .9655), (-1.5, .992), (-1.4, 1.0145), (-1.2, 1.0535), (-1.0, 1.089), (-.8, 1.1225), (-.6, 1.154))
CROWN = np.polyfit([z for z, _ in SPINE], [y for _, y in SPINE], 3)
SAG = .10
FLANK = dict(x=.2525, z=-.597, spread=.09965)
PANE = [(.2525, -.597, .006), (.338, -1.455, .030), (.434, -1.573, .010), (.4185, -1.743, .006), (.262, -1.637, .030), (.150, -1.620, 0)]
PANE_EDGE = dict(round=.004, deep=.006, pitch=.012)
PANE_COLUMNS = (0, .0012, .004, .009, .016, .024, .034, .05)
PANE_ROWS = (0, .0012, .004, .009, .016, .026, .038, .055, .08)
PANE_BOW = dict(across=.22, along=.06, middle=-1.1, half=.5)

SHOULDER = ((-.594, .256, 1.141), (-.639, .313, 1.137), (-.685, .369, 1.132), (-.749, .446, 1.123), (-.799, .502, 1.113), (-.827, .521, 1.105), (-.853, .539, 1.096))
SILL = ((-.853, .5395, 1.096), (-.94, .5365, 1.086), (-1.02, .530, 1.074), (-1.10, .523, 1.059), (-1.18, .5155, 1.044), (-1.26, .508, 1.030), (-1.34, .5005, 1.017), (-1.437, .490, 1.001), (-1.47, .4875, .994))
CORNER = ((-1.437, .490, .987), (-1.506, .484, .974), (-1.576, .477, .961), (-1.631, .472, .950), (-1.685, .468, .939), (-1.725, .464, .931), (-1.770, .459, .921))
ARM = ((-1.40, .3325), (-1.455, .339), (-1.470, .3465), (-1.573, .434), (-1.743, .4185), (-1.80, .4135))
ARM_FOOT = ((-1.62, .250), (-1.637, .262), (-1.743, .4185), (-1.80, .47))
PLATE = dict(front=-1.430, back=-1.766, rise=.013, gap=.0045, bow=.004, rows=26)
FRAME = dict(gap=.004, wide=.021, lift=.001, round=.0045, skirt=.075, back=-1.424, end=.03, dip=.005, run=.032)
SILL_BAR = dict(gap=.0035, wide=.013, front=.038, turn=(-.79, -.90), low=.0015, inner=.05, outer=.03, stop=.006)
SLATS = dict(count=7, inner=(-.690, -1.428), outer=(-.893, -1.428), drop=.029, tuck=.034, thick=.0055, under=.055, columns=9)
BACKING = dict(slats=.064, glass=.013)

ENGINE = dict(front=-1.02, back=-1.42)
RUNNERS = dict(z=(-1.385, -1.305, -1.225, -1.145, -1.065), radius=.0205, path=((.066, .900), (.096, .923), (.140, .934), (.182, .921), (.212, .885), (.224, .835), (.226, .790)))
TURBO = dict(x=.122, y=.962, z=-.905, turbine=-.812)
SNAIL = dict(turns=325, core=(.045, .059), bore=(.0105, .0265), steps=54, sides=16)
SCROLL = dict(turns=330, core=(.048, .058), bore=(.015, .029), steps=44, sides=14)
WHEEL = dict(blades=12, hub=.0085, tip=.0315, deep=(.004, .027), twist=1.0)
WALL = dict(gap=.003, foot=.60, back=-1.60, lip=.016)
SHIELD = dict(z=-.672, foot=.60, top=1.046, pitch=.052, deep=.0014, lean=.030)


def crest(z: np.ndarray | float) -> np.ndarray:
    return np.polyval(CROWN, z)


def glass(x: np.ndarray | float, z: np.ndarray | float) -> np.ndarray:
    return crest(z) - SAG * np.square(x)


def flank(z: np.ndarray | float) -> np.ndarray:
    return FLANK['x'] + FLANK['spread'] * (FLANK['z'] - np.asarray(z, float))


def spun(degrees: float) -> np.ndarray:
    a = radians(degrees)
    return np.array([[cos(a), -sin(a), 0], [sin(a), cos(a), 0], [0, 0, 1.]])


def tilted(z: float) -> np.ndarray:
    return frame((0, float(np.polyval(np.polyder(CROWN), z)), 1), (0, 1, 0))


def spaced(path: np.ndarray, pitch: float) -> np.ndarray:
    travel = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    spots = np.linspace(0, travel[-1], max(2, round(travel[-1] / pitch) + 1))
    return np.stack([np.interp(spots, travel, path[:, k]) for k in range(path.shape[1])], 1)


def outline() -> np.ndarray:
    return rounded([*PANE, *((-x, z, radius) for x, z, radius in PANE[::-1])], 6)


def rim(spots: np.ndarray, loop: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    a, b = loop, np.roll(loop, -1, 0)
    way = b - a
    share = np.clip(((spots[:, None] - a) * way).sum(-1) / np.maximum((way * way).sum(-1), 1e-12), 0, 1)
    gap = spots[:, None] - (a + way * share[..., None])
    far = np.linalg.norm(gap, axis=-1)
    near = far.argmin(1)
    out = unit(np.c_[way[:, 1], -way[:, 0]])
    out *= np.where(((a + way / 2 - np.array([0, -1.15])) * out).sum(1, keepdims=True) < 0, -1, 1)
    return far[np.arange(len(spots)), near], out[near]


def pane() -> tuple[Mesh, np.ndarray]:
    loop = outline()
    front, back = FLANK['z'], PANE[-1][1]
    rows = np.unique(np.round(np.r_[[front - d for d in PANE_ROWS], np.linspace(front - PANE_ROWS[-1], -1.42, 13), np.linspace(-1.42, back + PANE_ROWS[-1], 9), [back + d for d in PANE_ROWS]], 5))[::-1]
    wide = np.array([max(x for x in hits(loop, z)) for z in np.clip(rows, back + 1e-4, front - 1e-4)])
    inner = np.linspace(1, 0, 8)[1:]
    columns = np.array([[*(w - d for d in PANE_COLUMNS), *((w - PANE_COLUMNS[-1]) * inner)] for w in wide])
    across = np.hstack([columns, -columns[:, -2::-1]])
    main = grid_of(across, np.repeat(rows[:, None], across.shape[1], 1))
    low = np.linspace(back, float(loop[:, 1].min()) + .0004, 14)
    ends = np.array([(min(x for x in hits(loop, z) if x > 0), max(hits(loop, z))) for z in np.clip(low, None, back - 1e-4)])
    ends[0, 0] = PANE[-1][0]
    border = np.minimum(1, (ends[:, 1:] - ends[:, :1]) / PANE_COLUMNS[-1] * .4) * np.array(PANE_COLUMNS)
    left, right = ends[:, :1] + border, ends[:, 1:] - border[:, ::-1]
    across = np.hstack([left, left[:, -1:] + (right[:, :1] - left[:, -1:]) * np.array([1 / 3, 2 / 3]), right])
    arm = grid_of(across, np.repeat(low[:, None], across.shape[1], 1))
    spots = [main[0], arm[0], arm[0] * np.array([-1, 1])]
    meshes, edges = [], []
    for spot, faces in zip(spots, (main[1], arm[1], arm[1])):
        gap, out = rim(spot, loop)
        turn = np.clip(1 - gap / PANE_EDGE['round'], 0, 1)
        bend = np.where(turn > 0, turn, 0)
        slope = np.polyval(np.polyder(CROWN), spot[:, 1]) - PANE_BOW['along'] * (spot[:, 1] - PANE_BOW['middle']) / PANE_BOW['half']
        up = unit(np.c_[2 * PANE_BOW['across'] * spot[:, 0], np.ones(len(spot)), -slope])
        points = np.c_[spot[:, 0], glass(spot[:, 0], spot[:, 1]) - PANE_EDGE['deep'] * (1 - np.sqrt(np.maximum(1 - bend * bend, 0))), spot[:, 1]]
        normals = unit(up * (1 - bend)[:, None] + np.c_[out[:, 0], np.zeros(len(out)), out[:, 1]] * bend[:, None] * 1.4)
        meshes.append((points, normals, faced(points, np.tile([0., 1, 0], (len(points), 1)), faces)[2]))
        edges.append(gap)
    return joined(meshes), np.concatenate(edges)


def hits(loop: np.ndarray, z: float) -> list[float]:
    a, b = loop, np.roll(loop, -1, 0)
    crossed = (a[:, 1] - z) * (b[:, 1] - z) < 0
    share = (z - a[crossed, 1]) / (b[crossed, 1] - a[crossed, 1])
    return list(a[crossed, 0] + (b[crossed, 0] - a[crossed, 0]) * share)


def grid_of(x: np.ndarray, z: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    rows, columns = x.shape
    index = np.arange(rows * columns).reshape(rows, columns)
    a, b, c, d = index[:-1, :-1].ravel(), index[1:, :-1].ravel(), index[1:, 1:].ravel(), index[:-1, 1:].ravel()
    return np.c_[x.ravel(), z.ravel()], np.vstack([np.c_[a, b, c], np.c_[a, c, d]])


def lapped(points: np.ndarray, normals: np.ndarray, radius: float, drop: float) -> tuple[np.ndarray, np.ndarray]:
    up = np.array([0, 1., 0])
    for end, near in ((0, 1), (-1, -2)):
        way = unit((points[:, end] - points[:, near]).mean(0) * np.array([1, 0, 1]))
        spots, ways = [], []
        for t in np.linspace(0, pi / 2, 4)[1:]:
            spots.append(points[:, end] + way * radius * sin(t) - up * radius * (1 - cos(t)))
            ways.append(unit(normals[:, end] * cos(t) + way * sin(t)))
        spots.append(spots[-1] - up * drop)
        ways.append(np.broadcast_to(way, spots[-1].shape))
        extra, facing = np.stack(spots, 1), np.stack(ways, 1)
        points = np.concatenate([extra[:, ::-1], points] if end == 0 else [points, extra], 1)
        normals = np.concatenate([facing[:, ::-1], normals] if end == 0 else [normals, facing], 1)
    return points, normals


def bar(path: np.ndarray, out: np.ndarray, wide: float | np.ndarray, radius: float, inner: float, outer: float) -> Mesh:
    curl = [(radius * (1 - sin(a)), -radius * (1 - cos(a)), -sin(a), cos(a)) for a in np.linspace(0, pi / 2, 4)]
    left = [(-.5, 0., -inner, -1., 0.), *((-.5, *spot) for spot in curl[::-1])]
    right = [*((.5, -x, y, -across, over) for x, y, across, over in curl), (.5, 0., -outer, 1., 0.)]
    span, up = np.broadcast_to(np.asarray(wide, float), len(path))[:, None], np.array([0, 1., 0])
    points = np.array([path + out * (side * span + inset) + up * rise for side, inset, rise, _, _ in left + right])
    normals = np.array([unit(out) * across + up * over for _, _, _, across, over in left + right])
    return sheet(*lapped(points, normals, radius, FRAME['end']))


def fine(path: np.ndarray, pitch: float) -> np.ndarray:
    rows = [np.linspace(a, b, max(2, round(float(np.linalg.norm(b - a)) / pitch) + 1))[:-1] for a, b in zip(path[:-1], path[1:])]
    return np.vstack([*rows, path[-1:]])


def beside(path: np.ndarray) -> np.ndarray:
    way = unit(np.diff(path, axis=0) * np.array([1, 0, 1]))
    side = np.c_[-way[:, 2], np.zeros(len(way)), way[:, 0]]
    before, after = np.vstack([side[:1], side]), np.vstack([side, side[-1:]])
    return (before + after) / np.maximum(1 + (before * after).sum(1, keepdims=True), .2)


def level(inner: np.ndarray, outer: np.ndarray, share: np.ndarray) -> np.ndarray:
    return inner[None] + (outer - inner)[None] * share[:, None]


def sill(z: np.ndarray | float) -> np.ndarray:
    table = np.array(SILL)[::-1]
    return np.stack([np.interp(z, table[:, 0], table[:, 1]), np.interp(z, table[:, 0], table[:, 2]), np.asarray(z, float)], -1)


def corner_plate() -> Mesh:
    z = np.linspace(PLATE['front'], PLATE['back'], PLATE['rows'])
    arm, edge = np.array(ARM)[::-1], np.array(CORNER)[::-1]
    a = np.interp(z, arm[:, 0], arm[:, 1]) + PLATE['gap']
    b = np.interp(z, edge[:, 0], edge[:, 1]) - SILL_BAR['gap']
    low, high = glass(a, z) + FRAME['lift'], np.interp(z, edge[:, 0], edge[:, 2]) + PLATE['rise']
    lean = np.linspace(0, pi / 2, 4)
    radius = FRAME['round']
    rows = [(0, 0, -.035, -1, 0)] + [(0, radius * (1 - cos(t)), -radius * (1 - sin(t)), -cos(t), sin(t)) for t in lean]
    rows += [(share, 0, 0, 0, 1) for share in (.2, .4, .6, .8)]
    rows += [(1, -radius * (1 - cos(t)), -radius * (1 - sin(t)), cos(t), sin(t)) for t in lean[::-1]] + [(1, 0, -.05, 1, 0)]
    points, normals = [], []
    for share, inset, down, across, up in rows:
        crown = PLATE['bow'] * 4 * share * (1 - share)
        points.append(np.c_[a + (b - a) * share + inset, low + (high - low) * share + crown + down, z])
        normals.append(np.c_[np.full(len(z), across + PLATE['bow'] * 4 * (2 * share - 1) / .1 * up), np.full(len(z), float(up)), np.full(len(z), -.18 * up)])
    return sheet(*lapped(np.array(points), np.array(normals), FRAME['round'], FRAME['end']))


def louvre() -> list[Part]:
    parts: list[Part] = []
    reach = FRAME['gap'] + FRAME['wide'] / 2
    z = np.linspace(FLANK['z'] - .010, FRAME['back'], 26)
    x = flank(z) + reach
    ridge = np.c_[x, glass(flank(z), z) + FRAME['lift'] - FRAME['dip'] * (1 - ease((z[0] - z) / FRAME['run'])), z]
    parts.append(('satin', 0, bar(ridge, np.tile([1., 0, 0], (len(z), 1)), FRAME['wide'], FRAME['round'], .03, FRAME['skirt'])))
    lines = np.linspace(0, 1, SLATS['count'] + 1)
    share = np.linspace(0, 1, SLATS['columns'])

    def seam(k: float) -> np.ndarray:
        a = SLATS['inner'][0] + (SLATS['inner'][1] - SLATS['inner'][0]) * k
        b = SLATS['outer'][0] + (SLATS['outer'][1] - SLATS['outer'][0]) * k
        start = np.array([flank(a) + FRAME['gap'] + FRAME['wide'] - .002, glass(flank(a), a) - .002, a])
        end = sill(b) - np.array([SILL_BAR['gap'] + SILL_BAR['wide'] - .002, .003, 0])
        return level(start, end, share)

    for before, after in zip(lines[:-1], lines[1:]):
        head, tail = seam(before), seam(after)
        way = unit(tail - head)
        thick, drop, tuck, under = SLATS['thick'], SLATS['drop'], SLATS['tuck'], SLATS['under']
        front = head - way * tuck
        rows = []
        for s, dip in ((0, 1), (.2, .80), (.42, .52), (.64, .26), (.82, .09), (.93, .02), (.985, 0)):
            rows.append(front + (tail - front) * s - np.array([0, drop * dip, 0]))
        nose = tail - np.array([0, thick / 2, 0])
        rows += [nose + way * thick * .42 + np.array([0, thick * .28, 0]), nose + way * thick * .5, nose + way * thick * .42 - np.array([0, thick * .28, 0])]
        rows += [tail - way * thick * .4 - np.array([0, thick, 0]), tail - way * under - np.array([0, thick + drop * .35, 0])]
        points = np.array(rows)
        along, across = np.gradient(points, axis=0), np.gradient(points, axis=1)
        normals = unit(np.cross(along, across))
        normals *= np.where(normals[3:4, :, 1:2] < 0, -1, 1)
        parts.append(('satin', 0, sheet(points, normals)))
    edge = np.array([(x, y, z) for z, x, y in (*SHOULDER, *SILL[1:])])
    line = fine(np.vstack([edge[edge[:, 2] > PLATE['front'] + .01], sill(PLATE['front'] + SILL_BAR['stop'])]), .02)
    out = beside(line)
    wide = np.interp(line[:, 2], SILL_BAR['turn'][::-1], (SILL_BAR['wide'], SILL_BAR['front']))
    middle = line - out * (SILL_BAR['gap'] + wide / 2)[:, None] - np.array([0, SILL_BAR['low'], 0])
    parts.append(('satin', 0, bar(middle, out, wide, FRAME['round'], SILL_BAR['inner'], SILL_BAR['outer'])))
    parts.append(('satin', 0, corner_plate()))
    lead = spaced(np.array([(x, y, z) for z, x, y in SHOULDER]), .04)
    first = np.stack([np.interp(share, np.linspace(0, 1, len(lead)), lead[:, k]) for k in range(3)], 1) - np.array([0, SILL_BAR['inner'], 0])
    floor = np.array([first, *(seam(k) - np.array([0, BACKING['slats'], 0]) for k in np.linspace(.02, 1, 9))])
    parts.append(('void', 0, drawn(floor, (0, 1, 0))))
    z = np.linspace(-1.44, PLATE['back'] + .004, 15)
    foot, edge = np.array(ARM_FOOT)[::-1], np.array(CORNER)[::-1]
    start = np.where(z > -1.6, .322, np.interp(z, foot[:, 0], foot[:, 1]) + .004)
    limit = np.interp(z, edge[:, 0], edge[:, 1]) - .010
    x = start + (limit - start) * np.linspace(0, 1, 7)[:, None]
    parts.append(('void', 0, drawn(np.stack([x, glass(np.minimum(x, .43), z) - BACKING['glass'], np.broadcast_to(z, x.shape)], -1), (0, 1, 0))))
    for s in (.06, .28, .5, .72, .94):
        z0 = FLANK['z'] + (FRAME['back'] - FLANK['z']) * s
        parts.append(('bright', 0, bolt((float(flank(z0)) + reach, float(glass(flank(z0), z0)) + FRAME['lift'], z0), tilted(z0)[:, 1], .0042)))
    return parts


def band(path: np.ndarray, share: float, radius: float, wide: float, screw: bool = True) -> list[Part]:
    travel = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    spot = np.array([np.interp(share * travel[-1], travel, path[:, k]) for k in range(3)])
    beyond = np.array([np.interp(min(1, share + .02) * travel[-1], travel, path[:, k]) for k in range(3)])
    before = np.array([np.interp(max(0, share - .02) * travel[-1], travel, path[:, k]) for k in range(3)])
    way = unit(beyond - before)
    ring = lathe([[(-wide / 2, radius - .002), (-wide / 2, radius)], [(-wide / 2, radius), (wide / 2, radius)], [(wide / 2, radius), (wide / 2, radius - .002)]], spot, way, 18)
    turn = frame(way)
    lug = spot + turn[:, 1] * (radius + .004)
    parts: list[Part] = [('bright', 0, ring), ('bright', 0, faceted([[(-.008, .0036), (.008, .0036)], [(.008, .0036), (.008, 0)], [(-.008, 0), (-.008, .0036)]], lug, turn[:, 0], 6))]
    return [*parts, ('bright', 0, block((.007, .008, wide * .8), .0018, lug, turn, 1))] if screw else parts


def piece(path: np.ndarray, start: float, end: float) -> np.ndarray:
    travel = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    spots = np.linspace(start * travel[-1], end * travel[-1], 9)
    return np.stack([np.interp(spots, travel, path[:, k]) for k in range(3)], 1)


def intake() -> list[Part]:
    middle, long = (ENGINE['front'] + ENGINE['back']) / 2, ENGINE['front'] - ENGINE['back']
    parts: list[Part] = [('crackle', 0, block((.164, .132, long), .024, (0, .866, middle), rings=3))]
    for x in (-.066, -.046, .046, .066):
        parts.append(('crackle', 0, block((.0075, .014, long - .06), .0034, (x, .932, middle), rings=1)))
    parts.append(('bright', 0, block((.070, .008, long - .075), .0025, (0, .9335, middle), rings=1)))
    top, size = .9375, .046
    for lean, x in ((14, .0290), (-14, .0175), (0, .0010)):
        turn = np.array([[cos(radians(lean)), 0, sin(radians(lean))], [0, 1, 0], [-sin(radians(lean)), 0, cos(radians(lean))]])
        parts.append(('crackle', 0, block((.0058, .003, size), .001, (x, top + .001, middle), turn, 1)))
    ring = np.c_[np.cos(np.linspace(0, 2 * pi, 25)) * .0088 - .0190, np.full(25, top + .001), np.sin(np.linspace(0, 2 * pi, 25)) * .0202 + middle]
    parts.append(('crackle', 0, tube(ring, .0029, 6, False, .55)))
    for x in (-.026, .026):
        for z in (ENGINE['front'] - .052, ENGINE['back'] + .052):
            parts.append(('cast', 0, bolt((x, top, z), (0, 1, 0), .0042)))
    for side in (-1, 1):
        for z in np.linspace(ENGINE['back'] + .035, ENGINE['front'] - .035, 6):
            parts.append(('bright', 0, bolt((side * .0765, .9265, z), unit(np.array([side * .5, 1, 0])), .0040)))
    return parts


def bank() -> list[Part]:
    parts: list[Part] = []
    line = np.array(RUNNERS['path'])
    for z in RUNNERS['z']:
        path = curve([(x, y, z) for x, y in line], 4)
        share = np.linspace(0, 1, len(path))
        parts.append(('cast', 0, tube(path, RUNNERS['radius'] * (1 + .10 * (1 - ease(share / .16)) + .08 * ease((share - .75) / .25)), 14, False)))
        parts += band(path, .30, RUNNERS['radius'] + .0024, .011, False)
        parts.append(('cast', 0, lathe([[(-.010, .027), (.002, .027)], [(.002, .027), (.004, .025), (.004, .015)]], path[1], unit(path[2] - path[0]), 18)))
    tilt = spun(-42)
    middle, long = (ENGINE['front'] + ENGINE['back']) / 2, ENGINE['front'] - ENGINE['back']
    face = tilt @ np.array([0, 1., 0])
    base = np.array([.258, .822, middle])
    parts.append(('crackle', 0, block((.104, .052, long + .02), .015, base, tilt, 2)))
    for i in range(3):
        parts.append(('crackle', 0, block((.006, .012, long - .04), .0028, base + tilt @ np.array([-.030 + i * .010, .029, 0]), tilt, 1)))
    for z in RUNNERS['z']:
        seat = np.array([*(base + tilt @ np.array([.014, .026, 0]))[:2], z])
        parts.append(('rubber', 0, block((.034, .030, .040), .006, seat + face * .010, tilt, 1)))
        parts.append(('rubber', 0, block((.018, .018, .022), .004, seat + face * .012 + tilt @ np.array([.024, 0, 0]), tilt, 1)))
        parts.append(('bright', 0, bolt(seat + face * .012 + np.array([0, 0, .025]), face, .0036)))
    rail = np.array([(.2115, .913, ENGINE['back'] + .008), (.2115, .913, ENGINE['front'] - .008)])
    parts.append(('bright', 0, tube(spaced(rail, .05), .0074, 12)))
    for z in RUNNERS['z']:
        parts.append(('bright', 0, block((.016, .016, .018), .003, (.2115, .906, z + .03), None, 1)))
        parts.append(('cap', 0, lathe([[(0, .0062), (.012, .0062)], [(.012, .0062), (.014, .004), (.014, 0)]], (.2115, .913, z + .03), unit(np.array([.25, 1, 0])), 12)))
    loom = curve([(.0905, .934, ENGINE['back'] - .01), (.0895, .942, -1.33), (.0895, .942, -1.16), (.0915, .942, -1.05), (.075, .935, -.99), (.052, .90, -.97)], 14)
    share, wave = ribbed(float(np.linalg.norm(np.diff(loom, axis=0), axis=1).sum()), .0100, .0054, .0074, 4)
    parts.append(('rubber', 0, tube(np.stack([np.interp(share, np.linspace(0, 1, len(loom)), loom[:, k]) for k in range(3)], 1), wave, 7)))
    return parts


def snail(spec: dict, z: float, start: float) -> tuple[np.ndarray, np.ndarray]:
    share = np.linspace(0, 1, spec['steps'])
    turn = np.radians(start - spec['turns'] * (1 - share))
    core = spec['core'][0] + (spec['core'][1] - spec['core'][0]) * share
    bore = spec['bore'][0] + (spec['bore'][1] - spec['bore'][0]) * share ** .85
    return np.c_[TURBO['x'] + np.sin(turn) * core, TURBO['y'] + np.cos(turn) * core, np.full(len(share), z)], bore


def blade(at: np.ndarray, turn: float) -> Mesh:
    radial, deep = np.meshgrid(np.linspace(0, 1, 5), np.linspace(0, 1, 6), indexing='ij')
    low, high = WHEEL['deep']
    reach = WHEEL['hub'] + (WHEEL['tip'] * (1 - .16 * deep) - WHEEL['hub']) * radial
    angle = turn + WHEEL['twist'] * (1 - deep) ** 1.6 * (.55 + .45 * radial)
    points = np.stack([at[0] + np.cos(angle) * reach, at[1] + np.sin(angle) * reach, at[2] - low - (high - low) * deep], -1)
    front = drawn(points, (cos(turn + 1.6), sin(turn + 1.6), -.4))
    back = drawn(points - np.array([0, 0, 1e-4]), (-cos(turn + 1.6), -sin(turn + 1.6), .4))
    return joined([front, back])


def turbo() -> list[Part]:
    parts: list[Part] = []
    path, bore = snail(SNAIL, TURBO['z'], 0)
    out = np.array([[TURBO['x'] + reach, path[-1, 1], TURBO['z']] for reach in (.012, .026, .040)])
    parts.append(('cast', 0, tube(np.vstack([path, out]), np.r_[bore, np.repeat(bore[-1], 3)], SNAIL['sides'], True, 1, (0, 0, 1))))
    at, back = np.array([TURBO['x'], TURBO['y'], TURBO['z']]), (0, 0, -1)
    parts.append(('cast', 0, lathe([[(-.020, .052), (-.004, .053), (.012, .049), (.022, .041), (.030, .0372), (.044, .0372), (.050, .0405), (.0525, .0440)], [(.0525, .0440), (.0550, .0432), (.0552, .0415), (.0535, .0400)], [(.0535, .0400), (.046, .0360), (.034, .0338), (.004, .0328)]], at, back, 40)))
    parts.append(('void', 0, lathe([[(.004, .034), (.004, .001)]], at, back, 24)))
    parts.append(('bright', 0, lathe([[(.003, .0125), (.012, .0098), (.022, .0082), (.030, .0064)], [(.030, .0064), (.034, .0052), (.036, .003), (.036, 0)]], at, back, 16)))
    parts.append(('bright', 0, joined([blade(at, k * 2 * pi / WHEEL['blades']) for k in range(WHEEL['blades'])])))
    parts.append(('bright', 0, lathe([[(-.026, .055), (-.026, .060)], [(-.026, .060), (-.022, .062), (-.018, .060)], [(-.018, .060), (-.018, .055)]], at, back, 32)))
    for k in range(6):
        a = radians(k * 60 + 20)
        parts.append(('bright', 0, bolt(at + np.array([cos(a) * .0475, sin(a) * .0475, -.012]), (cos(a) * .35, sin(a) * .35, -1), .0034)))
    parts.append(('iron', .22, lathe([[(0, .050), (.006, .036), (.014, .030), (.046, .030), (.056, .038), (.062, .050)]], (TURBO['x'], TURBO['y'], TURBO['z'] + .024), (0, 0, 1), 28)))
    path, bore = snail(SCROLL, TURBO['turbine'], -40)
    warm = .62 + .38 * np.linspace(0, 1, len(path))
    scroll = tube(path, bore, SCROLL['sides'], True, 1, (0, 0, 1))
    parts.append(('iron', np.r_[np.repeat(warm, SCROLL['sides']), np.full(SCROLL['sides'] + 1, warm[0]), np.full(SCROLL['sides'] + 1, warm[-1])], scroll))
    parts.append(('iron', .7, lathe([[(-.024, .052), (0, .055), (.018, .048), (.026, .036)], [(.026, .036), (.050, .034)]], (TURBO['x'], TURBO['y'], TURBO['turbine']), (0, 0, 1), 32)))
    branch = curve([(.000, .905, -.838), (.004, .950, -.834), (.022, .992, -.826), (.056, 1.018, -.818), (.094, 1.0225, TURBO['turbine']), (.122, 1.0205, TURBO['turbine'])], 5)
    hot = np.interp(np.linspace(0, 1, len(branch)), (0, .35, 1), (.92, 1, .9))
    parts.append(('iron', np.repeat(hot, 14), tube(branch, .0205, 14, False)))
    parts.append(('iron', .8, lathe([[(-.005, .021), (-.005, .029)], [(-.005, .029), (.005, .029)], [(.005, .029), (.005, .021)]], branch[14], unit(branch[15] - branch[13]), 20)))
    over = curve([(.168, .975, -.775), (.168, 1.015, -.775), (.160, 1.045, -.775), (.138, 1.061, -.775), (.105, 1.065, -.775), (.060, 1.065, -.775), (.018, 1.065, -.775)], 5)
    parts.append(('iron', np.repeat(np.linspace(.5, .9, len(over)), 12), tube(over, .0118, 12, False)))
    parts.append(('iron', .7, lathe([[(-.004, .012), (-.004, .0185)], [(-.004, .0185), (.004, .0185)], [(.004, .0185), (.004, .012)]], (.046, 1.065, -.775), (1, 0, 0), 16)))
    return parts


def charge() -> list[Part]:
    top = TURBO['y'] + SNAIL['core'][1]
    path = curve([(TURBO['x'] + .036, top, TURBO['z']), (.188, top, TURBO['z'] - .001), (.226, 1.000, TURBO['z'] - .012), (.2445, .966, TURBO['z'] - .045), (.2500, .944, -1.005), (.2570, .934, -1.12), (.2680, .925, -1.29), (.2740, .902, -1.40), (.2750, .850, -1.475)], 7)
    parts: list[Part] = [('pipe', 0, tube(path, .0245, 18))]
    for start, end in ((.02, .115), (.335, .425)):
        parts.append(('silicone', 0, tube(piece(path, start, end), np.r_[.0262, np.full(7, .0284), .0262], 18, False)))
        parts += band(path, start + .016, .0298, .0095) + band(path, end - .016, .0298, .0095)
    return parts


def hoses() -> list[Part]:
    parts: list[Part] = []
    coolant = curve([(.236, .800, -.735), (.232, .905, -.735), (.222, .985, -.738), (.198, 1.020, -.742), (.176, 1.005, -.748), (.168, .940, -.752)], 6)
    parts.append(('rubber', 0, tube(coolant, .0135, 12)))
    parts += band(coolant, .30, .0150, .008) + band(coolant, .86, .0150, .008)
    lean = curve([(.052, .82, -.715), (.056, .93, -.715), (.066, 1.000, -.716), (.060, 1.030, -.722), (.044, 1.020, -.735)], 6)
    parts.append(('rubber', 0, tube(lean, .0075, 10)))
    drain = curve([(.236, .872, -1.44), (.232, .885, -1.36), (.234, .880, -1.20), (.232, .884, -1.05), (.215, .870, -.98)], 6)
    parts.append(('rubber', 0, tube(drain, .0085, 10)))
    return parts


def lone() -> list[Part]:
    neck, cap = (-.1815, .850, -.985), (-.1815, .944, -.985)
    parts: list[Part] = [('cast', 0, lathe([[(0, .0165), (.092, .0165)]], neck, (0, 1, 0), 20))]
    parts.append(('cap', 0, faceted([[(0, .0235), (.013, .0235), (.0165, .0205), (.0165, 0)]], cap, (0, 1, 0), 14)))
    parts.append(('cap', 0, block((.034, .012, .0075), .003, (cap[0], cap[1] + .020, cap[2]), None, 1)))
    stick = curve([(.1815, .84, -.99), (.1815, .93, -.99), (.1815, .945, -.992)], 5)
    parts.append(('bright', 0, tube(stick, .0032, 8)))
    turn = np.linspace(0, 2 * pi, 19)
    parts.append(('cap', 0, tube(np.c_[.1815 + np.sin(turn) * .0095, .957 - np.cos(turn) * .0115, np.full(len(turn), -.992)], .0030, 8, False)))
    span = np.linspace(-.312, .312, 27)
    height = np.array([float(glass(0, -1.472)) - .0285] * len(span)) - .16 * span ** 2
    parts.append(('carbon', 0, tube(np.c_[span, height, np.full(len(span), -1.472)], .0205, 20, True, .68, (0, 1, 0))))
    for side in (-1, 1):
        x = side * .288
        parts.append(('bright', 0, block((.050, .030, .046), .006, (x, float(height[1]) + .001, -1.472), None, 2)))
        parts.append(('cast', 0, bolt((x - .012, float(height[1]) + .016, -1.472), (0, 1, 0), .0056)))
        parts.append(('cast', 0, bolt((x + .012, float(height[1]) + .016, -1.472), (0, 1, 0), .0056)))
    cover = rounded([(-.312, -.076, .012), (.312, -.076, .012), (.312, .076, .012), (-.312, .076, .012)], 5)
    base = np.stack([np.array([1., 0, 0]), np.array([0, 0, 1.]), np.array([0, 1., 0])], 1)
    parts.append(('carbon', 0, plate(cover, .010, .004, (0, .934, -1.522), base, 3)))
    return parts


def shell() -> list[Part]:
    parts: list[Part] = []
    z = np.linspace(-.605, WALL['back'], 24)
    x = np.minimum(flank(z), .338) - WALL['gap']
    top = glass(x, z) - .012
    for side in (-1, 1):
        steps = np.array([(0, 0), (.022, 0), (.030, .004), (.044, .004), (.052, 0), (1, 0)])
        rows = np.array([np.c_[side * (x - inset), np.where(down < 1, top - down, WALL['foot']), z] for down, inset in steps])
        parts.append(('crackle', 0, drawn(rows, (-side, 0, 0))))
        lip = np.array([np.c_[side * (x + .006), top + .003, z], np.c_[side * (x - WALL['lip']), top + .003, z], np.c_[side * (x - WALL['lip'] - .002), top - .001, z], np.c_[side * (x - WALL['lip'] - .002), top - .012, z]])
        parts.append(('rubber', 0, drawn(lip, (-side * .3, 1, 0))))
    rows = []
    for x0, height in ((-.36, .60), (.36, .60)):
        rows.append(np.c_[np.full(5, x0), np.full(5, height), np.linspace(-.66, -1.60, 5)])
    parts.append(('void', 0, drawn(np.array(rows), (0, 1, 0))))
    parts.append(('void', 0, drawn(np.array([[(-.43, .79, z) for z in (-1.44, -1.6, -1.79)], [(.43, .79, z) for z in (-1.44, -1.6, -1.79)]]), (0, 1, 0))))
    ends = np.linspace(-.335, .335, 9)
    parts.append(('void', 0, drawn(np.array([np.c_[ends, np.full(9, .60), np.full(9, -1.598)], np.c_[ends, glass(ends, -1.598) - .010, np.full(9, -1.598)]]), (0, 0, -1))))
    half, count = float(flank(SHIELD['z'])) - .002, 41
    u, v = np.meshgrid(np.linspace(-half, half, count), np.linspace(SHIELD['foot'], SHIELD['top'], 37), indexing='ij')
    wave = np.cos(u / SHIELD['pitch'] * 2 * pi) * np.cos(v / SHIELD['pitch'] * 2 * pi)
    fade = ease(np.minimum(half - np.abs(u), SHIELD['top'] - v) / .02)
    parts.append(('foil', 0, drawn(np.stack([u, v, SHIELD['z'] - SHIELD['deep'] * wave * fade], -1), (0, 0, -1))))
    span = np.linspace(-half, half, 21)
    parts.append(('satin', 0, bar(np.c_[span, np.full(21, SHIELD['top'] + .010), np.full(21, SHIELD['z'] + .004)], np.tile([0, 0, -1.], (21, 1)), .022, .005, .012, .020)))
    rise = np.linspace(0, 1, 5)[:, None]
    low, high = SHIELD['top'] + .008, glass(span, SHIELD['z'] + SHIELD['lean'] + .010) - .007
    window = np.stack([np.broadcast_to(span, (5, 21)), low + (high - low) * rise, np.broadcast_to(SHIELD['z'] + .010 + SHIELD['lean'] * rise, (5, 21))], -1)
    parts.append(('satin', 0, drawn(window, (0, 0, -1))))
    lintel = np.stack([np.c_[span, glass(span, z0) - .007, np.full(21, z0)] for z0 in (SHIELD['z'] + SHIELD['lean'] + .010, FLANK['z'] + .004)])
    parts.append(('void', 0, drawn(lintel, (0, 1, 0))))
    for x0 in np.linspace(-half + .03, half - .03, 6):
        parts.append(('bright', 0, bolt((x0, SHIELD['top'] - .010, SHIELD['z'] - .001), (0, 0, -1), .0046)))
    return parts


def built() -> list[Part]:
    twins = louvre() + bank() + turbo() + charge() + hoses()
    parts = [*twins, *((kind, heat, mirrored(mesh)) for kind, heat, mesh in twins)]
    stem = np.c_[np.zeros(6), np.linspace(.72, .915, 6), np.full(6, -.838)]
    gate: list[Part] = [
        ('iron', .55, lathe([[(-.034, .017), (-.012, .017)], [(-.012, .017), (-.012, .028)], [(-.012, .028), (-.004, .028)]], (0, 1.063, -.775), (0, .55, -1), 20)),
        ('cast', 0, lathe([[(-.004, .028), (-.004, .0240)], [(-.004, .0240), (.012, .0236), (.0155, .0212)], [(.0155, .0212), (.0155, .0105)], [(.0155, .0105), (.0205, .0100)], [(.0205, .0100), (.0205, .0045)], [(.0205, .0045), (.0165, .0040), (.0165, 0)]], (0, 1.063, -.775), (0, .55, -1), 28)),
    ]
    turn = frame((0, .55, -1))
    for k in range(6):
        a = radians(k * 60 + 30)
        gate.append(('bright', 0, bolt(np.array([0, 1.063, -.775]) + turn @ np.array([cos(a) * .0262, sin(a) * .0262, -.004]), turn[:, 2], .0028)))
    return [*parts, *intake(), *lone(), *shell(), *gate, ('iron', .92, tube(stem, .0235, 16, False))]


def packed(parts: Sequence[Part]) -> tuple[Mesh, np.ndarray]:
    notes = [np.c_[np.full(len(mesh[0]), KINDS.index(kind) + .5), np.broadcast_to(np.asarray(heat, float), len(mesh[0]))] for kind, heat, mesh in parts]
    return joined([mesh for _, _, mesh in parts]), np.vstack(notes)
