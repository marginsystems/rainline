from __future__ import annotations
from collections.abc import Callable, Sequence
from dataclasses import replace
import numpy as np
from libeccio_form import CREASE, FRONT, REAR, TAIL_CREASE, body, cabin, deck, lower, netted, refined, roof, rounded, settle, slope, split
from libeccio_kernel import Array, Mesh, chains, clip, curve, quads, ramp, scored, shaped, spaced, steady, unit

WEAVE = np.array([[.89, .34], [-.51, .76], [.38, -.63]])
THRIFT = dict(gap=.00060, longest=.085, bend=.985, least=.0008)
UNDER, WIDER = dict(back=.0025, down=.0004), 1.03
NET = dict(bend=.043, gap=.0018, least=.012)
TRUE, SLIM = dict(gap=.0009, least=.006), .020
GAP = dict(half=.0020, bevel=.0015, deep=.016, floor=.0085)
KEEL = .166
SUNK = dict(blade=.007, apron=.009, under=.012)
BLADE = [(-1.40, .490), (-1.00, .474), (-.70, .420), (-.35, .336), (0, .276), (.45, .236), (1.05, .216)]
DOOR = [(.66, 1.4, 0), (.63, .80, .10), (.600, .42, .30), (.52, .262, .08), (-.46, .262, .09), (-.665, .42, .28), (-.660, .74, .20), (-.600, .90, .05), (-.600, 1.4, 0)]
HOOD = [(-.30, .535, 0), (.665, .400, .02), (.700, 1.20, 1.2), (.640, 1.92, .40), (.520, 2.150, .14), (-.30, 2.235, 0)]
BOOT = [(-.30, -1.730, 0), (.47, -1.730, .05), (.600, -1.90, .30), (.650, -2.082, 0), (.33, -2.126, .9), (-.30, -2.138, 0)]
MASK = [(-.38, .862, 0), (.30, .862, .60), (.52, .878, .60), (.74, .890, .30), (.955, .872, .075), (.945, .690, .085), (.76, .660, .22), (.52, .672, .30), (.36, .716, .16), (-.38, .716, 0)]
SKIRT = [(0, .478), (.36, .478), (.47, .462), (.62, .446), (.80, .430), (.92, .408), (1.10, .372)]
TIPS = dict(middle=(.640, .338), half=.072, radius=.078)
TUNNEL = [(-.30, .345, 0), (.413, .345, .035), (.463, .08, 0), (-.30, .08, 0)]
OUTLET = [(-1.812, .575, .018), (-1.925, .590, .020), (-1.962, .430, .018), (-1.838, .395, .022)]
GILL = [(.925, .655, .02), (.800, .672, .02), (.735, .530, .05), (.770, .372, .02), (.905, .352, .02)]
MOUTH = [(-.30, .408, 0), (.400, .408, .05), (.560, .372, .05), (.610, .250, .035), (.500, .188, .04), (-.30, .188, 0)]
INTAKE = [(.700, .400, .025), (.850, .436, .025), (.862, .252, .030), (.690, .214, .030)]
EYE = [(.548, .588, .012), (.80, .655, .20), (.893, .672, .010), (.880, .634, .014), (.79, .600, .16), (.606, .551, .014)]
SCOOP = [(.372, 1.310, .022), (.520, 1.270, .022), (.480, 1.000, .022), (.402, 1.000, .022)]
HANDLE = [(-.495, .757, .012), (-.375, .751, .012), (-.375, .727, .012), (-.495, .733, .012)]
SEAM_REAR = [(-1.60, .600), (-1.76, .604), (-1.92, .640), (-2.06, .700), (-2.40, .860)]
SEAM_FRONT = [(1.60, .560), (1.74, .572), (1.90, .612), (2.05, .650), (2.40, .700)]
DOOR_LINES, TAIL_LINES = (.004, -.016, -.042), (.030, .003, -.012, -.026, -.046)
SCREEN = dict(top=-.140, foot=.485, side=.058, corner=.045, foot_corner=.03)
QUARTER = dict(rail=.052, foot=.014, back=-1.090, lean=.42, corner=.030, post=-.640, width=.020, foot_corner=.012, level=.95, inside=.40, ahead=.55, under=.002, post_lean=.10)
REAR_SCREEN = dict(top=-.930, foot=-1.655, side=.070, corner=.055, ahead=.6)
BATCH = 16384
SAME_SPOT = 1e6
AWAY = .5
ARC = dict(steps=9, reach=.49)
LEAST = dict(way=1e-18, loop=1e-6, chord=1e-12)
ROUNDS = dict(trued=6, settled=3)
EDGE = dict(step=.012, crease=.7)
BELT = dict(start=.88, rounds=12)
SWEEP = dict(share=.30, along=(-.55, .15))
TUCK = dict(share=.10, along=(-.60, -1.20))
ARCHED = dict(side=.5, lip=.003, deep=.010, soot=.016)
CABIN = dict(low=.80)
AROUND = dict(screen=.81, screen_back=.5, side=.82, inside=.42, side_ahead=.5, under=.006, post_back=.8, post_ahead=.5, rear_ahead=.65, wheels=.55, tips=1.9)
BOX = dict(spare=2.5, floor=.118, back=2.32, far=(1.12, 1.24, 2.46), cut=.126)
SCORED = dict(side=.6, long=1.3, span=(-1.30, .95), tail=1.9)
PANE = dict(gap=.003, sunk=.0035, screen_deep=.010, bevel=.002, edge_deep=.008, edge_bevel=.001, frame_deep=.012, post_over=.002, post_sunk=.0025, rear_sunk=.0045)
LAYERS = dict(mask=[(.010, 'Paint'), (.034, 'Shell')], skirt=[(.016, 'Paint')], gill=[(.008, 'Paint'), (.040, 'Shell')], outlet=[(.008, 'Paint'), (.040, 'Shell')])
HOLES = (
    ('mouth', [(.008, 'Paint'), (.060, 'Shell')]), ('intake', [(.008, 'Paint'), (.060, 'Shell')]), ('eye', [(.004, 'Paint'), (.048, 'LampHousing')]),
    ('scoop', [(.005, 'Paint'), (.030, 'Shell')]), ('handle', [(.006, 'Paint')]),
)
BEVEL = dict(mask=.004, skirt=.003, arch=.003, gill=.003, outlet=.003, hole=.0025)
HEM = dict(rear=1.62, blade=1.36, span=(-1.40, 1.05), gap=.0015, behind=1.5)
BUMPER = dict(rear=1.70, front=1.70)
WHERE = dict(
    mask=1.75, side=.6, outlet=1.7, mouth=1.9, intake=1.75, eye=1.7, scoop=.7, handle=.7, door=.55, door_over=.02, hood=.2, hood_high=.45, boot=1.5, boot_high=.86,
    boot_rise=.045, boot_along=(-1.95, -2.08),
)


def outline(corners: Sequence[tuple[float, float, float]], steps: int = ARC['steps']) -> Array:
    rows, count = np.asarray(corners, float), len(corners)
    out = []
    for i in range(count):
        at, radius = rows[i, :2], rows[i, 2]
        back, ahead = rows[i - 1, :2] - at, rows[(i + 1) % count, :2] - at
        if radius <= 0:
            out.append(at[None])
            continue
        long_back, long_ahead = np.linalg.norm(back), np.linalg.norm(ahead)
        back, ahead = back / long_back, ahead / long_ahead
        half = np.arccos(np.clip(back @ ahead, -1, 1)) / 2
        reach = min(radius / np.tan(half), ARC['reach'] * long_back, ARC['reach'] * long_ahead)
        true = reach * np.tan(half)
        centre = at + unit(back + ahead) * true / np.sin(half)
        first, last = at + back * reach - centre, at + ahead * reach - centre
        turn = np.arctan2(first[0] * last[1] - first[1] * last[0], first @ last)
        t = np.linspace(0, turn, steps)
        out.append(centre + np.stack([first[0] * np.cos(t) - first[1] * np.sin(t), first[0] * np.sin(t) + first[1] * np.cos(t)], 1))
    return np.vstack(out)


def within(points: Array, loop: Array) -> Array:
    start, end = loop, np.roll(loop, -1, 0)
    way = end - start
    square = np.maximum((way ** 2).sum(1), LEAST['way'])
    out = np.empty(len(points))
    for at in range(0, len(points), BATCH):
        p = points[at:at + BATCH, None]
        gap = p - start
        t = np.clip((gap * way).sum(2) / square, 0, 1)
        far = ((gap - way * t[..., None]) ** 2).sum(2).min(1) ** .5
        y, x = p[..., 1], p[..., 0]
        cross = ((start[:, 1] > y) != (end[:, 1] > y)) & (x < start[:, 0] + (y - start[:, 1]) * way[:, 0] / np.where(way[:, 1] == 0, 1, way[:, 1]))
        out[at:at + BATCH] = np.where(cross.sum(1) % 2 == 1, far, -far)
    return out


def trued(mesh: Mesh, field: Callable[[Mesh], Array], where: Callable[[Array, Array, Array], Array], most: float = 1., rounds: int = ROUNDS['trued']) -> Mesh:
    at = lambda points: field(replace(mesh, points=points))
    for _ in range(rounds):
        faces, value = mesh.faces, field(mesh)
        edges, index = np.unique(np.sort(np.stack([faces, np.roll(faces, -1, 1)], -1).reshape(-1, 2), 1), axis=0, return_inverse=True)
        index = index.reshape(-1, 3)
        a, b = edges.T
        start, end = mesh.points[a], mesh.points[b]
        long, middle = np.linalg.norm(start - end, axis=1), (start + end) / 2
        marked = np.zeros(len(edges), bool)
        near = np.nonzero((value[a] * value[b] > 0) & (np.minimum(np.abs(value[a]), np.abs(value[b])) < long / 2) & where(*middle.T))[0]
        marked[near[at(middle[near]) * value[a[near]] < 0]] = True
        marked |= (long > most) & (np.minimum(np.abs(value[a]), np.abs(value[b])) < most / 2) & where(*middle.T)
        cut = value[a] * value[b] < 0
        share = np.where(cut, value[a] / np.where(cut, value[a] - value[b], 1), .5)[:, None]
        root = start + (end - start) * share
        rows = np.nonzero(cut[index].sum(1) == 2)[0]
        pair = index[rows][cut[index[rows]]].reshape(-1, 2)
        chord = (root[pair[:, 0]] + root[pair[:, 1]]) / 2
        inside = where(*chord.T)
        rows, pair, chord = rows[inside], pair[inside], chord[inside]
        off = np.maximum(np.abs(at(chord)), np.abs(at(root[pair.reshape(-1)])).reshape(-1, 2).max(1))
        marked[index[rows[off > TRUE['gap']]].reshape(-1)] = True
        spot = np.unique(np.round(mesh.points * SAME_SPOT).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        twin = np.unique(np.sort(spot[edges], 1), axis=0, return_inverse=True)[1].reshape(-1)
        marked = np.bincount(twin, marked)[twin] > 0
        marked &= long > TRUE['least']
        if not marked.any():
            break
        added, normal = settle(body, middle[marked], ROUNDS['settled'])
        fresh = np.full(len(edges), -1)
        fresh[marked] = np.arange(marked.sum()) + len(mesh.points)
        points = np.vstack([mesh.points, added])
        mesh = replace(mesh, points=points, normals=np.vstack([mesh.normals, normal]), uv=np.zeros((len(points), 2)), faces=split(faces, marked, index, fresh))
    return mesh


def side(mesh: Mesh) -> Array:
    return mesh.points[:, [2, 1]]


def plan(mesh: Mesh) -> Array:
    return mesh.points[:, [0, 2]]


def face(mesh: Mesh) -> Array:
    return mesh.points[:, [0, 1]]


def parted(mesh: Mesh, field: Array, gap: float = 0) -> tuple[Mesh, Mesh, Array, Array]:
    kept, kept_rim = clip(mesh, field - gap)
    rest, rest_rim = clip(mesh, -field - gap)
    return kept, rest, kept_rim, rest_rim


def edged(name: str, layers: Sequence[tuple[float, str]], rim: Array, bevel: float = GAP['bevel'], dive: Array | None = None, step: float = EDGE['step'], floor: str | None = None, sunk: float = 0) -> list[Mesh]:
    out = []
    for line in chains(rim):
        closed = np.linalg.norm(line[0] - line[-1]) < LEAST['loop']
        if np.linalg.norm(np.diff(line, axis=0), axis=1).sum() < step * 2:
            continue
        row, way = traced(line, step, closed)
        normal = settle(body, row, ROUNDS['settled'])[1]
        away = unit(np.cross(way, normal))
        thrift = sparse(row, normal, closed)
        row, normal, away = row[thrift], normal[thrift], away[thrift]
        sink = -normal if dive is None else np.tile(unit(dive), (len(row), 1))
        row = row - normal * sunk
        count, rows, normals = len(row), [row - away * UNDER['back'] - normal * UNDER['down'], row + away * bevel - normal * bevel], [normal, away]
        for deep, material in layers:
            rows.append(rows[-1] + sink * deep)
            normals.append(normals[-1])
            points = np.vstack(rows)
            out.append(Mesh(name, material, points, np.vstack(normals), points @ WEAVE, quads(len(rows), count, closed=closed)))
            rows, normals = rows[-1:], normals[-1:]
        if floor:
            across = np.vstack([rows[-1], rows[-1] + away * GAP['floor']])
            out.append(Mesh(name + ' floor', floor, across, np.vstack([normal, normal]), across @ WEAVE, quads(2, count, closed=closed)))
    return out


def banded(name: str, material: str, rim: Array, profile: Sequence[tuple[float, float]], sunk: float = 0, step: float = EDGE['step'], crease: float = EDGE['crease'], cap: str | None = None, dive: Array | None = None) -> list[Mesh]:
    out = []
    for line in chains(rim):
        closed = np.linalg.norm(line[0] - line[-1]) < LEAST['loop']
        row = spaced(line, step)
        row, normal = settle(body, row[:-1] if closed else row, ROUNDS['settled'])
        way = unit(np.roll(row, -1, 0) - np.roll(row, 1, 0)) if closed else unit(np.gradient(row, axis=0))
        away = unit(np.cross(way, normal))
        points = np.vstack([row + away * a - normal * sunk + (normal * b if b > 0 or dive is None else -dive * b) for a, b in profile])
        out.append(shaped(name, material, points, quads(len(profile), len(row), closed=closed), crease))
        if cap:
            ring, count = points[-len(row):], len(row)
            ring = ring.mean(0) + (ring - ring.mean(0)) * WIDER
            out.append(shaped(name + ' floor', cap, np.vstack([ring, ring.mean(0)]), np.stack([np.roll(np.arange(count), -1), np.arange(count), np.full(count, count)], 1), crease))
    return out


def traced(line: Array, step: float, closed: bool) -> tuple[Array, Array]:
    even = spaced(line, step)
    if closed:
        way = np.roll(even[:-1], -1, 0) - np.roll(even[:-1], 1, 0)
        way = np.vstack([way, way[:1]])
    else:
        way = np.gradient(even, axis=0)
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    keep = [0]
    for at in range(1, len(line) - 1):
        if along[at] - along[keep[-1]] > THRIFT['least'] and along[-1] - along[at] > THRIFT['least']:
            keep.append(at)
    keep = np.array(keep if closed else [*keep, len(line) - 1])
    at = np.linspace(0, along[-1], len(even))
    return line[keep], unit(np.stack([np.interp(along[keep], at, way[:, k]) for k in range(3)], 1))


def sparse(row: Array, normal: Array, closed: bool) -> Array:
    if closed:
        row, normal = np.vstack([row, row[:1]]), np.vstack([normal, normal[:1]])
    keep, last, at = [0], len(row) - 1, 0
    while at < last:
        ahead = at + 1
        while ahead < last:
            chord = row[ahead + 1] - row[at]
            size = np.linalg.norm(chord)
            between = row[at + 1:ahead + 1] - row[at]
            off = np.linalg.norm(between - np.outer(between @ chord, chord) / max(size ** 2, LEAST['chord']), axis=1).max()
            if off > THRIFT['gap'] or size > THRIFT['longest'] or normal[ahead + 1] @ normal[at] < THRIFT['bend']:
                break
            ahead += 1
        keep.append(ahead)
        at = ahead
    return np.array(keep[:-1] if closed else keep)


def shifted(mesh: Mesh, depth: Array | float, material: str | None = None, name: str | None = None) -> Mesh:
    push = np.broadcast_to(np.asarray(depth, float), (len(mesh.points),))[:, None]
    return replace(mesh, points=mesh.points - mesh.normals * push, material=material or mesh.material, name=name or mesh.name)


def seamed(mesh: Mesh, field: Array, name: str) -> tuple[Mesh, Mesh, list[Mesh]]:
    a, b, rim_a, rim_b = parted(mesh, field, GAP['half'] + GAP['bevel'])
    return a, b, edged(name, [(GAP['deep'], mesh.material)], rim_a, floor='PanelGap') + edged(name, [(GAP['deep'], mesh.material)], rim_b)


def belt(z: Array) -> Array:
    y = np.full_like(z, BELT['start'])
    for _ in range(BELT['rounds']):
        y = .5 * y + .5 * deck(np.maximum(cabin(y, z), 0), z)
    return y


def swept_back(x: Array, z: Array) -> Array:
    return z + SWEEP['share'] * ramp(*SWEEP['along'], z) * x ** 2


def tucked(x: Array, z: Array) -> Array:
    return z - TUCK['share'] * ramp(*TUCK['along'], z) * x ** 2


def arch(mesh: Mesh) -> Array:
    x, y, z = mesh.points.T
    return np.where(x > ARCHED['side'], np.minimum(np.hypot(y - FRONT['y'], z - FRONT['z']) - FRONT['arch'], np.hypot(y - REAR['y'], z - REAR['z']) - REAR['arch']), AWAY)


def windscreen(mesh: Mesh) -> Array:
    x, y, z = mesh.points.T
    screen = rounded(rounded(cabin(y, z) - SCREEN['side'] - x, swept_back(x, z) - SCREEN['top'], SCREEN['corner']), SCREEN['foot'] - swept_back(x, z), SCREEN['foot_corner'])
    return np.where(y > CABIN['low'], screen, -AWAY)


def quarter(mesh: Mesh) -> Array:
    x, y, z = mesh.points.T
    high, steep = slope(roof, x, z)
    window = rounded(rounded((high - y) / steep - QUARTER['rail'], y - belt(z) - QUARTER['foot'], QUARTER['foot_corner']), z - QUARTER['back'] - QUARTER['lean'] * (y - QUARTER['level']), QUARTER['corner'])
    return np.where((y > CABIN['low']) & (x > QUARTER['inside']) & (z < QUARTER['ahead']) & (lower(x, y, z) < -QUARTER['under']), window, -AWAY)


def post(mesh: Mesh) -> Array:
    return np.abs(mesh.points[:, 2] - QUARTER['post'] - QUARTER['post_lean'] * (mesh.points[:, 1] - QUARTER['level'])) - QUARTER['width']


def backlight(mesh: Mesh) -> Array:
    x, y, z = mesh.points.T
    back = tucked(x, z)
    screen = rounded(rounded(cabin(y, z) - REAR_SCREEN['side'] - x, REAR_SCREEN['top'] - back, REAR_SCREEN['corner']), back - REAR_SCREEN['foot'], REAR_SCREEN['corner'])
    return np.where((y > CABIN['low']) & (z < -REAR_SCREEN['ahead']), screen, -AWAY)


def stadium(x: Array, y: Array) -> Array:
    return np.hypot(np.maximum(np.abs(x - TIPS['middle'][0]) - TIPS['half'], 0), y - TIPS['middle'][1]) - TIPS['radius']


LOOPS: dict[str, tuple[Callable[[Mesh], Array], list[tuple[float, float, float]], Callable[[Array, Array, Array], Array]]] = {
    'mask': (face, MASK, lambda x, y, z: z < -WHERE['mask']),
    'gill': (side, GILL, lambda x, y, z: (x > WHERE['side']) & (z > 0)),
    'outlet': (side, OUTLET, lambda x, y, z: (x > WHERE['side']) & (z < -WHERE['outlet'])),
    'mouth': (face, MOUTH, lambda x, y, z: z > WHERE['mouth']),
    'intake': (face, INTAKE, lambda x, y, z: z > WHERE['intake']),
    'eye': (face, EYE, lambda x, y, z: z > WHERE['eye']),
    'scoop': (plan, SCOOP, lambda x, y, z: y > WHERE['scoop']),
    'handle': (side, HANDLE, lambda x, y, z: x > WHERE['handle']),
    'door': (side, DOOR, lambda x, y, z: (x > WHERE['door']) & (y < belt(z) + WHERE['door_over'])),
    'hood': (plan, HOOD, lambda x, y, z: (z > WHERE['hood']) & (y > WHERE['hood_high'])),
    'boot': (plan, BOOT, lambda x, y, z: (z < -WHERE['boot']) & (y > WHERE['boot_high'] + WHERE['boot_rise'] * ramp(*WHERE['boot_along'], z))),
}


def looped(mesh: Mesh, key: str) -> Array:
    view, loop, where = LOOPS[key]
    return np.where(where(*mesh.points.T), within(view(mesh), outline(loop)), -AWAY)


def outlined(mesh: Mesh) -> Mesh:
    for key, (view, loop, where) in LOOPS.items():
        line = outline(loop)
        mesh = trued(mesh, lambda part, view=view, line=line: within(view(part), line), where, SLIM if key == 'handle' else 1.)
    mesh = trued(mesh, windscreen, lambda x, y, z: (y > AROUND['screen']) & (z > -AROUND['screen_back']))
    mesh = trued(mesh, quarter, lambda x, y, z: (y > AROUND['side']) & (x > AROUND['inside']) & (z < AROUND['side_ahead']) & (lower(x, y, z) < -AROUND['under']))
    mesh = trued(mesh, post, lambda x, y, z: (y > AROUND['side']) & (x > AROUND['inside']) & (z > -AROUND['post_back']) & (z < -AROUND['post_ahead']), SLIM)
    mesh = trued(mesh, backlight, lambda x, y, z: (y > AROUND['screen']) & (z < -AROUND['rear_ahead']))
    mesh = trued(mesh, lambda part: arch(part) - ARCHED['lip'], lambda x, y, z: x > AROUND['wheels'])
    return trued(mesh, lambda part: stadium(*face(part).T), lambda x, y, z: z < -AROUND['tips'])


def build(cell: float) -> dict[str, list[Mesh]]:
    points, faces = netted(body, (-cell * BOX['spare'], BOX['floor'] - cell, -BOX['back']), BOX['far'], cell)
    points, normals = settle(body, points)
    whole = Mesh('Body', 'Paint', points, normals, np.zeros((len(points), 2)), faces)
    whole, _ = clip(whole, whole.points[:, 0])
    whole, _ = clip(whole, whole.points[:, 1] - BOX['cut'])
    for level in DOOR_LINES:
        x, y, z = whole.points.T
        near = (x > SCORED['side']) & (np.abs(z) < SCORED['long'])
        whole = scored(whole, np.where(near, y - curve(CREASE, np.clip(z, *SCORED['span'])) - level, 1.))
    for level in TAIL_LINES:
        x, y, z = whole.points.T
        whole = scored(whole, np.where(z < -SCORED['tail'], y - TAIL_CREASE - level, 1.))
    points, normals = settle(body, whole.points, 2)
    points, normals, faces = refined(body, points, normals, whole.faces, **NET)
    whole = outlined(Mesh('Body', 'Paint', points, normals, np.zeros((len(points), 2)), faces))
    out: dict[str, list[Mesh]] = {}
    keep = lambda key, *meshes: out.setdefault(key, []).extend(meshes)

    pane, whole, pane_rim, rim = parted(whole, windscreen(whole), PANE['gap'])
    keep('glass', shifted(pane, PANE['sunk'], 'Glass', 'Windscreen'))
    keep('frames', *edged('Screen edges', [(PANE['screen_deep'], 'Paint')], rim, PANE['bevel'], floor='PanelGap'), *edged('Screen glass edges', [(PANE['edge_deep'], 'Trim')], pane_rim, PANE['edge_bevel'], sunk=PANE['sunk']))

    pane, whole, pane_rim, rim = parted(whole, quarter(whole), PANE['gap'])
    keep('frames', *edged('Window edges', [(PANE['frame_deep'], 'Trim')], rim, PANE['bevel'], floor='PanelGap'))
    panes, strip, _, _ = parted(pane, post(pane), -PANE['post_over'])
    keep('glass', shifted(panes, PANE['sunk'], 'Glass', 'Side windows'))
    keep('frames', shifted(strip, PANE['post_sunk'], 'Shell', 'Window posts'), *edged('Window glass edges', [(PANE['edge_deep'], 'Trim')], pane_rim, PANE['edge_bevel'], sunk=PANE['sunk']))

    pane, whole, pane_rim, rim = parted(whole, backlight(whole), PANE['gap'])
    keep('glass', shifted(pane, PANE['rear_sunk'], 'Glass', 'Rear screen'))
    keep('frames', *edged('Rear screen edges', [(PANE['frame_deep'], 'Paint')], rim, PANE['bevel'], floor='PanelGap'), *edged('Rear glass edges', [(PANE['edge_deep'], 'Trim')], pane_rim, PANE['edge_bevel'], sunk=PANE['rear_sunk']))

    hole, whole, _, rim = parted(whole, looped(whole, 'mask'), 0)
    keep('mask', hole)
    keep('mask rim', *edged('Mask lip', LAYERS['mask'], rim, BEVEL['mask']))

    x, y, z = whole.points.T
    skirt = np.where(z < -HEM['rear'], y - steady(SKIRT, x), np.where(np.abs(z) < HEM['blade'], y - curve(BLADE, np.clip(z, *HEM['span'])), AWAY))
    skirt = np.where((z >= -HEM['rear']) & (z < -HEM['blade']), AWAY, skirt)
    dark, _ = clip(whole, SUNK['under'] - skirt)
    whole, rim = clip(whole, skirt - HEM['gap'])
    keep('skirt rim', *(clip(edge, arch(edge) - ARCHED['lip'])[0] for edge in edged('Skirt edges', LAYERS['skirt'], rim, BEVEL['skirt'])))
    rear = dark.points[:, 2] < -HEM['behind']
    behind, blade = clip(dark, np.where(rear, 1., -1.))[0], clip(dark, np.where(rear, -1., 1.))[0]
    pieces = []
    for shell, material, sunk in ((whole, 'Paint', 0), (blade, 'Accent', SUNK['blade']), (behind, 'Bumper', SUNK['apron'])):
        shell, rim = clip(shell, arch(shell) - ARCHED['lip'])
        lips = edged('Arch lips', [(ARCHED['deep'], material), (ARCHED['soot'], 'Soot')], rim, BEVEL['arch'], np.array([-1., 0, 0]), sunk=sunk)
        keep('arches', *(clip(lip, lip.points[:, 1] - (KEEL if material == 'Bumper' else 0))[0] for lip in lips))
        pieces.append(shell)
    whole, blade, behind = pieces
    keep('blade', shifted(blade, SUNK['blade'], 'Accent', 'Blade'))
    keep('apron', behind)

    hole, whole, _, rim = parted(whole, looped(whole, 'gill'), 0)
    keep('gill', hole)
    keep('gill rim', *edged('Gill edges', LAYERS['gill'], rim, BEVEL['gill']))
    hole, whole, _, rim = parted(whole, looped(whole, 'outlet'), 0)
    keep('outlet', hole)
    keep('outlet rim', *edged('Outlet edges', LAYERS['outlet'], rim, BEVEL['outlet']))

    for key, layers in HOLES:
        hole, whole, _, rim = parted(whole, looped(whole, key), 0)
        keep(key, hole)
        keep('hole rims', *edged(key.capitalize() + ' edges', layers, rim, BEVEL['hole']))

    leaf, whole, edges = seamed(whole, looped(whole, 'door'), 'Door gap')
    keep('panels', replace(leaf, name='Door'), *edges)
    leaf, whole, edges = seamed(whole, looped(whole, 'hood'), 'Bonnet gap')
    keep('panels', replace(leaf, name='Bonnet'), *edges)
    leaf, whole, edges = seamed(whole, looped(whole, 'boot'), 'Boot gap')
    keep('panels', replace(leaf, name='Boot'), *edges)
    x, y, z = whole.points.T
    seam = np.where(z < -BUMPER['rear'], y - steady(SEAM_REAR[::-1], z), AWAY)
    leaf, bumper, edges = seamed(whole, seam, 'Rear bumper gap')
    keep('panels', replace(bumper, name='Rear bumper'), *edges)
    x, y, z = leaf.points.T
    seam = np.where(z > BUMPER['front'], y - steady(SEAM_FRONT, z), AWAY)
    leaf, bumper, edges = seamed(leaf, seam, 'Front bumper gap')
    keep('panels', replace(leaf, name='Fenders and roof'), replace(bumper, name='Front bumper'), *edges)
    return out
