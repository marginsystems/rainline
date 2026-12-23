from __future__ import annotations

import json
import struct
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from cockpit_plan import WHEEL, wheel_frame
from cockpit_shape import NONE, Floats, Ints, Kit, Shape, ease, fan, grid, join, moved, oval, plate, ribbon, rounded, spin, spline, sweep, unit

SOURCE = Path(__file__).resolve().parent / 'models' / 'hand.glb'
KINDS = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
FINGERS = ('index', 'middle', 'ring', 'pinky')
TURNS = {
    'index-finger-phalanx-proximal': (0.66, 0.02, 0.0), 'index-finger-phalanx-intermediate': (1.14, 0.0, 0.0), 'index-finger-phalanx-distal': (0.70, 0.0, 0.0),
    'middle-finger-phalanx-proximal': (0.92, 0.0, 0.0), 'middle-finger-phalanx-intermediate': (0.96, 0.0, 0.0), 'middle-finger-phalanx-distal': (0.92, 0.0, 0.0),
    'ring-finger-phalanx-proximal': (0.92, -0.05, 0.0), 'ring-finger-phalanx-intermediate': (0.84, 0.0, 0.0), 'ring-finger-phalanx-distal': (0.92, 0.0, 0.0),
    'pinky-finger-phalanx-proximal': (0.80, -0.08, 0.0), 'pinky-finger-phalanx-intermediate': (0.74, 0.0, 0.0), 'pinky-finger-phalanx-distal': (0.74, 0.0, 0.0),
    'thumb-metacarpal': (-0.207, -0.042, -1.387), 'thumb-phalanx-proximal': (0.278, 0.360, 0.0), 'thumb-phalanx-distal': (-0.056, 0.0, 0.0),
}
OPEN = {
    'index-finger-phalanx-proximal': (0.30, 0.03, 0.0), 'index-finger-phalanx-intermediate': (0.52, 0.0, 0.0), 'index-finger-phalanx-distal': (0.34, 0.0, 0.0),
    'middle-finger-phalanx-proximal': (0.36, 0.0, 0.0), 'middle-finger-phalanx-intermediate': (0.56, 0.0, 0.0), 'middle-finger-phalanx-distal': (0.40, 0.0, 0.0),
    'ring-finger-phalanx-proximal': (0.40, -0.05, 0.0), 'ring-finger-phalanx-intermediate': (0.54, 0.0, 0.0), 'ring-finger-phalanx-distal': (0.44, 0.0, 0.0),
    'pinky-finger-phalanx-proximal': (0.40, -0.10, 0.0), 'pinky-finger-phalanx-intermediate': (0.50, 0.0, 0.0), 'pinky-finger-phalanx-distal': (0.40, 0.0, 0.0),
    'thumb-metacarpal': (-0.520, -0.050, -1.470), 'thumb-phalanx-proximal': (0.120, 0.300, 0.0), 'thumb-phalanx-distal': (0.060, 0.0, 0.0),
}
PULL = {
    'index-finger-phalanx-proximal': (0.80, 0.0, 0.0), 'index-finger-phalanx-intermediate': (1.34, 0.0, 0.0), 'index-finger-phalanx-distal': (0.80, 0.0, 0.0),
    'middle-finger-phalanx-proximal': (1.00, 0.0, 0.0), 'middle-finger-phalanx-intermediate': (1.10, 0.0, 0.0), 'middle-finger-phalanx-distal': (0.98, 0.0, 0.0),
}
BAR = {'way': (-0.10, 0.34, 0.93), 'inset': (0.0083 - 0.0170 - 0.0015, -0.0265, 0.012), 'sit': 0.014}
GRIP = {'around': np.radians(22), 'roll': np.radians(45), 'back': np.radians(-30), 'aside': np.radians(41)}
WRIST = (0.0391, 0.0558, 0.0092)
WRIST_BLEND = (0.030, 0.068)
ELBOW = (0.352, 0.105, -0.470)
SKIN = {'thick': 0.0013, 'pad': 0.0024, 'finger': 0.0013, 'cut': 0.0690}
STEP = 0.0004
CUFF = {'wide': 0.0325, 'deep': 0.0262}
FOLDS = ((0.150, 0.026, 1.10, 2, (0.120, 0.090), 2.2), (0.085, 0.017, -1.50, -2, (0.080, 0.050), 2.0), (0.120, 0.048, 1.60, 2, (0.300, 0.300), 2.4))


@dataclass
class Hand:
    points: Floats
    faces: Ints
    uv: Floats
    joints: Ints
    weights: Floats
    names: list[str]
    rest: dict[str, Floats]
    back: Floats


def reader(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + size]), data[28 + size:]


def values(head: dict, body: bytes, index: int) -> Floats:
    accessor = head['accessors'][index]
    view = head['bufferViews'][accessor['bufferView']]
    kind, wide = KINDS[accessor['componentType']], WIDTHS[accessor['type']]
    start, count = view.get('byteOffset', 0) + accessor.get('byteOffset', 0), accessor['count']
    step = view.get('byteStride', 0) or wide * np.dtype(kind).itemsize
    raw = np.frombuffer(body, np.uint8)[start:start + step * (count - 1) + wide * np.dtype(kind).itemsize]
    rows = np.lib.stride_tricks.as_strided(raw, (count, wide * np.dtype(kind).itemsize), (step, 1))
    return np.ascontiguousarray(rows).view(kind).reshape(count, wide).astype(float)


def turn_of(q: list[float]) -> Floats:
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def load_hand(path: Path = SOURCE) -> Hand:
    head, body = reader(path)
    part = head['meshes'][0]['primitives'][0]
    get = lambda name: values(head, body, part['attributes'][name])
    raw, faces, uv = get('POSITION'), values(head, body, part['indices']).reshape(-1, 3).astype(int), get('TEXCOORD_0')
    skin = head['skins'][0]
    back = values(head, body, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [head['nodes'][j]['name'] for j in skin['joints']]
    rest = {}
    for name, j in zip(names, skin['joints']):
        node, m = head['nodes'][j], np.eye(4)
        m[:3, :3] = turn_of(node['rotation'])
        m[:3, 3] = node['translation']
        rest[name] = m
    _, first, same = np.unique(raw.round(6), axis=0, return_index=True, return_inverse=True)
    return Hand(raw[first], same.reshape(-1)[faces], uv[faces], get('JOINTS_0')[first].astype(int), get('WEIGHTS_0')[first], names, rest, back)


def chains() -> list[list[str]]:
    made = [['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip']]
    return made + [[f'{f}-finger-{k}' for k in ('metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip')] for f in FINGERS]


def posed(hand: Hand, turns: dict[str, tuple[float, float, float]]) -> Floats:
    now = {'wrist': hand.rest['wrist']}
    for chain in chains():
        carry = np.eye(4)
        for name in chain:
            m = carry @ hand.rest[name]
            t = turns.get(name)
            if t is not None:
                r = np.eye(4)
                r[:3, :3] = m[:3, :3] @ spin((1, 0, 0), -t[0]) @ spin((0, 1, 0), t[1]) @ spin((0, 0, 1), t[2]) @ m[:3, :3].T
                r[:3, 3] = m[:3, 3] - r[:3, :3] @ m[:3, 3]
                carry, m = r @ carry, r @ m
            now[name] = m
    mats = np.stack([now[n] @ hand.back[i] for i, n in enumerate(hand.names)])
    each = np.einsum('nkij,nj->nki', mats[hand.joints], np.c_[hand.points, np.ones(len(hand.points))])[..., :3]
    return (each * hand.weights[..., None]).sum(1)


def finer(layers: list[Floats], faces: Ints, uv: Floats) -> tuple[list[Floats], Ints, Floats]:
    count = len(layers[0])
    a, b, c = faces.T
    ends = np.sort(np.concatenate([np.c_[a, b], np.c_[b, c], np.c_[c, a]]), 1)
    across = np.concatenate([c, a, b])
    edges, which = np.unique(ends, axis=0, return_inverse=True)
    which = which.reshape(-1)
    sides = np.zeros(len(edges))
    np.add.at(sides, which, 1)
    degree = np.zeros(count)
    np.add.at(degree, edges.reshape(-1), 1)
    beta = np.where(degree > 3, 3 / (8 * np.maximum(degree, 1)), 3 / 16)[:, None]
    made = []
    for points in layers:
        far, ring = np.zeros((len(edges), 3)), np.zeros((count, 3))
        np.add.at(far, which, points[across])
        np.add.at(ring, edges[:, 0], points[edges[:, 1]])
        np.add.at(ring, edges[:, 1], points[edges[:, 0]])
        middle = points[edges].sum(1)
        inner = (sides == 2)[:, None]
        made.append(np.concatenate([points * (1 - degree[:, None] * beta) + ring * beta, np.where(inner, middle * 3 / 8 + far / 8, middle / 2)]))
    ab, bc, ca = (which[i * len(faces):(i + 1) * len(faces)] + count for i in range(3))
    ua, ub, uc = uv[:, 0], uv[:, 1], uv[:, 2]
    uab, ubc, uca = (ua + ub) / 2, (ub + uc) / 2, (uc + ua) / 2
    tris = np.concatenate([np.c_[a, ab, ca], np.c_[ab, b, bc], np.c_[ca, bc, c], np.c_[ab, bc, ca]])
    marks = np.concatenate([np.stack(t, 1) for t in ((ua, uab, uca), (uab, ub, ubc), (uca, ubc, uc), (uab, ubc, uca))])
    return made, tris, marks


def outward(points: Floats, faces: Ints) -> Floats:
    flat = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], flat)
    return unit(out)


def reach(points: Floats, line: Floats) -> Floats:
    best = np.full(len(points), np.inf)
    for a, b in zip(line[:-1], line[1:]):
        way = b - a
        t = np.clip((points - a) @ way / (way @ way), 0, 1)
        best = np.minimum(best, np.linalg.norm(points - a - t[:, None] * way, axis=1))
    return best


def knuckle_line(hand: Hand) -> Floats:
    line = np.array([hand.rest[f'{f}-finger-phalanx-proximal'][1:3, 3] for f in FINGERS])
    return np.concatenate([line[:1] + (line[0] - line[1]) * 0.20, line, line[-1:] + (line[-1] - line[-2]) * 0.16]) + np.array([0.0035, 0.0])


def padding(hand: Hand, rest: Floats, out: Floats) -> Floats:
    top = ease(-0.05, 0.45, out[:, 0])
    pads = SKIN['pad'] * (1 - ease(0.0088, 0.0124, reach(rest[:, 1:3], knuckle_line(hand)))) * top
    for f in FINGERS:
        knee, joint = hand.rest[f'{f}-finger-phalanx-proximal'][1:3, 3], hand.rest[f'{f}-finger-phalanx-intermediate'][1:3, 3]
        last = hand.rest[f'{f}-finger-phalanx-distal'][1:3, 3]
        for a, b, wide in ((knee + (joint - knee) * 0.50, knee + (joint - knee) * 0.74, 0.0058), (joint + (last - joint) * 0.40, joint + (last - joint) * 0.66, 0.0050)):
            pads = np.maximum(pads, SKIN['finger'] * (1 - ease(wide - 0.0014, wide + 0.0012, reach(rest[:, 1:3], np.stack([a, b])))) * top)
    return SKIN['thick'] + pads


def bent(rest: Floats, points: Floats) -> Floats:
    share, made = ease(*WRIST_BLEND, rest[:, 1]), points.copy()
    base = np.array(WRIST)
    for k in np.flatnonzero(share > 0):
        turn = spin((0, 0, 1), GRIP['back'] * share[k]) @ spin((1, 0, 0), GRIP['aside'] * share[k])
        made[k] = base + turn @ (points[k] - base)
    return made


def on_rim(points: Floats) -> Floats:
    way = unit(np.array(BAR['way']))
    start = np.array(BAR['inset'])
    base = start + way * ((BAR['sit'] - start[2]) / way[2])
    side = unit(np.array([1.0, 0, 0]) - way[0] * way)
    ahead = np.cross(way, side)
    ahead = ahead * np.sign(ahead[1])
    around, roll = GRIP['around'], GRIP['roll']
    er, et, out = np.array([np.cos(around), np.sin(around), 0]), np.array([-np.sin(around), np.cos(around), 0]), np.array([0, 0, 1.0])
    dorsal, toward = np.cos(roll) * er + np.sin(roll) * out, -np.sin(roll) * er + np.cos(roll) * out
    rel = points - base
    return WHEEL['radius'] * er + (rel @ way)[:, None] * -et + (rel @ side)[:, None] * dorsal + (rel @ ahead)[:, None] * toward


def wrist_place() -> tuple[Floats, Floats]:
    spot = on_rim(np.array([WRIST]))[0]
    return spot, wheel_frame() @ spot + np.array(WHEEL['at'])


def closer(layers: list[Floats], faces: Ints, uv: Floats, marked: Floats) -> tuple[list[Floats], Ints, Floats]:
    ends = np.sort(np.concatenate([faces[:, (0, 1)], faces[:, (1, 2)], faces[:, (2, 0)]]), 1)
    edges, which = np.unique(ends, axis=0, return_inverse=True)
    sides = which.reshape(3, -1).T
    split, before = marked[edges].any(1), -1
    while before != split.sum():
        before = split.sum()
        split[sides[split[sides].sum(1) >= 2]] = True
    fine, _, _ = finer(layers, faces, uv)
    count, used = len(layers[0]), np.flatnonzero(split)
    place = np.full(len(edges), -1)
    place[used] = count + np.arange(len(used))
    made = [np.concatenate([points[:count], points[count + used]]) for points in fine]
    tris, marks = [], []
    cut = split[sides]
    for keep, corners in ((~cut.any(1), ((0, 1, 2),)), (cut.all(1), ((0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)))):
        whole = np.c_[faces, place[sides]][keep]
        at = np.concatenate([uv, (uv + np.roll(uv, -1, 1)) / 2], 1)[keep]
        for a, b, c in corners:
            tris.append(whole[:, (a, b, c)])
            marks.append(at[:, (a, b, c)])
    for k in range(3):
        keep = cut[:, k] & (cut.sum(1) == 1)
        whole, at = np.c_[faces, place[sides]][keep], np.concatenate([uv, (uv + np.roll(uv, -1, 1)) / 2], 1)[keep]
        for corners in ((k, 3 + k, (k + 2) % 3), (3 + k, (k + 1) % 3, (k + 2) % 3)):
            tris.append(whole[:, corners])
            marks.append(at[:, corners])
    return made, np.concatenate(tris), np.concatenate(marks)


def glove(hand: Hand) -> tuple[Shape, dict[str, Floats]]:
    layers = [hand.points] + [bent(hand.points, posed(hand, turns)) for turns in (TURNS, {**TURNS, **OPEN}, {**TURNS, **PULL})]
    layers, faces, uv = finer(layers, hand.faces, hand.uv)
    grow = padding(hand, layers[0], outward(layers[0], faces))
    ends = np.concatenate([faces[:, (0, 1)], faces[:, (1, 2)], faces[:, (2, 0)]])
    steep = np.abs(grow[ends[:, 0]] - grow[ends[:, 1]]) > STEP
    marked = np.zeros(len(grow), bool)
    marked[ends[steep].reshape(-1)] = True
    layers, faces, uv = closer(layers, faces, uv, marked)
    rest = layers[0]
    thick = padding(hand, rest, outward(rest, faces))[:, None]
    shut, wide, pull = (on_rim(points + outward(points, faces) * thick) for points in layers[1:])
    keep = (rest[faces][:, :, 1] < SKIN['cut']).all(1)
    quads = np.c_[faces, np.full(len(faces), NONE)][keep]
    marks = np.concatenate([uv, uv[:, :1]], 1)[keep]
    return Shape(shut, quads, marks), {'open': wide - shut, 'pull': pull - shut, 'rest': rest}


def tube(path: Floats, wide: Floats, deep: Floats, side: Floats, count: int, wrinkle: Floats | None = None) -> Shape:
    way = unit(np.gradient(path, axis=0))
    x = unit(side - (way @ side)[:, None] * way)
    y = np.cross(way, x)
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    grow = np.ones((len(path), count)) if wrinkle is None else wrinkle
    points = path[:, None] + x[:, None] * (np.cos(a)[None] * wide[:, None] * grow)[..., None] + y[:, None] * (np.sin(a)[None] * deep[:, None] * grow)[..., None]
    return grid(points, True)


def folds(far: Floats, count: int, seed: int) -> Floats:
    rng = np.random.default_rng(seed)
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)[None]
    s = far[:, None]
    total = np.zeros((len(far), count))
    for size, long, lean, spiral, near, sharp in FOLDS:
        drift = 0.55 * np.sin(a * 2 + rng.uniform(0, 6)) + 0.40 * np.sin(a * 3 + s * 21 + rng.uniform(0, 6))
        phase = np.pi * (s - 0.050) / (long * (1 + 0.9 * (s - 0.05))) + lean * np.cos(a - rng.uniform(0, 6)) + spiral * a / 2 + drift
        puff = 1 - (1 - np.abs(np.sin(phase))) ** sharp
        side = 0.30 + 0.70 * np.cos(0.5 * (a - rng.uniform(0, 6) - s * 6)) ** 2
        total += size * (puff - 0.62) * side * np.exp(-np.clip(s - near[0], 0, None) / near[1])
    return 1 + total * ease(0.050, 0.078, s)


def arm(kit: Kit, part: str, flip: bool) -> None:
    _, at = wrist_place()
    way = unit(np.array(ELBOW) - at)
    side = unit(np.cross(way, np.array([0.30, 0.0, 1.0])))
    far = np.concatenate([[-0.0150, -0.0140, -0.0115], np.linspace(-0.0085, 0.0165, 8), [0.0190, 0.0205]])
    swell = np.interp(far, [-0.0150, -0.0140, -0.0115, 0.0165, 0.0190, 0.0205], [0.955, 0.995, 1.012, 1.018, 1.0, 0.965])
    wide, deep = CUFF['wide'] + 0.012 * np.maximum(far, 0), CUFF['deep'] + 0.012 * np.maximum(far, 0)
    line = lambda s: np.asarray(s)[:, None] * way
    strap = tube(line(far), (wide + 0.0022) * swell, (deep + 0.0022) * swell, side, 56)
    long = np.linspace(-0.004, 0.0500, 20)
    flare = 1 + 0.10 * ease(0.018, 0.050, long)
    cuff = tube(line(long), (CUFF['wide'] + 0.0004) * flare, (CUFF['deep'] + 0.0004) * flare, side, 56, 1 + 0.012 * np.sin(np.linspace(0, 2 * np.pi, 56, endpoint=False)[None] * 7 + long[:, None] * 60) * ease(0.02, 0.05, long)[:, None])
    edge = np.array([0.0494, 0.0512, 0.0528, 0.0528, 0.0508, 0.0480])
    hem = np.array([1.100, 1.128, 1.120, 1.080, 1.040, 1.020])
    piping = tube(line(edge), (CUFF['wide'] + 0.0004) * hem, (CUFF['deep'] + 0.0004) * hem, side, 56)
    reachable = np.linspace(0.042, 0.330, 112)
    thick = CUFF['wide'] - 0.0010 + np.interp(reachable, [0.042, 0.075, 0.150, 0.330], [0.0, 0.0050, 0.0125, 0.0225])
    sleeve = tube(line(reachable), thick, thick * np.interp(reachable, [0.042, 0.10, 0.330], [0.84, 0.92, 0.97]), side, 64, folds(reachable, 64, 5))
    pieces = [(strap, 'Strap'), (cuff, 'GloveCuff'), (piping, 'Accent'), (sleeve, 'Sleeve')]
    out = unit(np.cross(way, side))
    out = out if out[2] > 0 else -out
    basis = np.stack([np.cross(way, out), way, out], 1)
    tab = plate(rounded(np.array([[-0.016, -0.0085], [0.013, -0.0085], [0.013, 0.0085], [-0.016, 0.0085]]), 0.0035, 5), 0.0016, 0.0006, 3)
    bow = tab.points.copy()
    bow[:, 2] -= bow[:, 0] ** 2 * 14
    lift = CUFF['deep'] + 0.0026
    pieces.append((moved(Shape(bow, tab.faces, tab.uv), basis, tuple(way * 0.004 + out * lift)), 'Mark'))
    for shape, material in pieces:
        kit.add(part, material, mirrored_x(shape) if flip else shape, sharp=70)


def mirrored_x(shape: Shape) -> Shape:
    return moved(shape, None, (0, 0, 0), (-1, 1, 1))


def driver(kit: Kit) -> None:
    shape, more = glove(load_hand())
    for part, flip in (('HandRight', False), ('HandLeft', True)):
        kit.add(part, 'Glove', mirrored_x(shape) if flip else shape, sharp=180)
        way = np.array([-1.0, 1.0, 1.0]) if flip else np.ones(3)
        kit.pieces[-1].extra = {'open': more['open'] * way, 'pull': more['pull'] * way, 'rest': more['rest']}
    arm(kit, 'ArmRight', False)
    arm(kit, 'ArmLeft', True)
