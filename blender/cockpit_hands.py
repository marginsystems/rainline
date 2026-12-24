from __future__ import annotations

from functools import lru_cache

import numpy as np

from cockpit_grip import GROWN, SLEEVE, Hold, held, joints, rim_gap
from cockpit_plan import WHEEL, wheel_frame
from cockpit_shape import NONE, Floats, Ints, Kit, Shape, ease, grid, moved, unit
from cockpit_skeleton import BONES, FINGERS, Hand, Turns, eased, ends_of, load_hand, outward, posed, shares

WRIST = {'at': (0.0362, 0.0480, 0.0107), 'way': (0.11, 1.0, 0.0), 'bend': (0.024, 0.060)}
ELBOW = (0.250, 0.040, -0.560)
SKIN = {'pad': 0.0022, 'finger': 0.0012, 'thumb': 0.0012, 'cut': 0.0690}
PAD = {'back': (-0.05, 0.45), 'knuckle': (0.0088, 0.0124), 'first': (0.50, 0.74, 0.0058), 'second': (0.40, 0.66, 0.0050), 'edge': (-0.0014, 0.0012)}
THUMB_PAD = {'from': 0.30, 'to': 0.70, 'wide': 0.0062, 'back': (0.10, 0.60)}
BUMP = {'proximal': (0.0015, 0.0090), 'intermediate': (0.0016, 0.0068), 'distal': (0.0008, 0.0054), 'thumb': ((0.0016, 0.0105), (0.0015, 0.0078)), 'back': (0.0, 0.7)}
FINE = {'step': 0.00042, 'thumb': 0.6}
PART = {'mine': 0.6, 'most': 0.0030, 'share': 0.5}
PRESS = {'keep': 0.0002, 'rounds': 2, 'share': 0.5}
RING = {'count': 56, 'near': (0.050, 0.070), 'open': np.radians(75), 'waves': 5}
STRAP = {
    'from': 0.0030, 'to': 0.0270, 'rows': ((0.0006, -0.0012), (0.0, 0.0008), (0.0005, 0.0016), (0.0016, 0.0020), (0.0065, 0.0021)),
    'tab': {'at': (np.radians(92), np.radians(212)), 'across': (0.0045, 0.0255), 'lift': 0.0020, 'high': 0.0018, 'steps': (22, 7), 'corner': 0.12},
    'label': {'at': (np.radians(150), np.radians(194)), 'across': (0.0088, 0.0212), 'lift': 0.0036, 'high': 0.0011, 'steps': (10, 6), 'corner': 0.22},
}
ART = {'strap': (0.6560, 0.7050, 0.9900, 0.7700), 'tab': (0.6560, 0.7900, 0.8400, 0.8500), 'label': (0.8600, 0.7900, 0.9300, 0.8400)}
CUFF = {'wide': 0.0300, 'deep': 0.0275, 'from': 0.0200, 'to': 0.0460, 'rows': 12, 'snug': 0.0006, 'open': (0.0240, 0.0520), 'waves': ((7, 0.0010, 0.4), (11, 0.0005, 2.1), (4, 0.0007, 4.4)), 'calm': (0.030, 0.060), 'swell': (-0.003, 0.006), 'settle': 0.55}
PATCH = {'sink': 0.0004, 'round': 0.98}
SLEEVE_SIZE = {
    'from': 0.030, 'fine': 0.330, 'to': 0.540, 'rows': (110, 10), 'count': 68,
    'wide': ((0.030, 0.0300), (0.0325, 0.0338), (0.036, 0.0360), (0.048, 0.0408), (0.075, 0.0440), (0.130, 0.0470), (0.230, 0.0525), (0.330, 0.0565), (0.540, 0.0600)),
    'deep': ((0.030, 0.92), (0.108, 0.95), (0.338, 0.98)),
}
CREASES = (
    (0.056, 152, 0.0085, 0.060, 0.22, 0.0044), (0.077, 240, -0.0100, 0.074, -0.30, 0.0064), (0.098, 128, 0.0120, 0.062, 0.42, 0.0056),
    (0.152, 198, 0.0140, 0.115, 1.16, 0.0058), (0.168, 118, -0.0150, 0.120, -1.22, 0.0050), (0.182, 285, 0.0150, 0.120, 1.05, 0.0046),
    (0.226, 214, -0.0165, 0.100, -0.36, 0.0078), (0.262, 138, 0.0185, 0.110, 0.48, 0.0084), (0.306, 238, 0.0190, 0.110, 0.26, 0.0076),
    (0.070, 30, 0.0065, 0.050, 0.20, 0.0026), (0.116, 330, 0.0080, 0.060, -0.50, 0.0030), (0.206, 60, 0.0110, 0.080, -0.80, 0.0036), (0.345, 170, 0.0200, 0.110, -0.46, 0.0066), (0.430, 150, 0.0240, 0.130, 0.40, 0.0056),
)
VALLEY = {'deep': 0.90, 'off': 1.45, 'wide': 0.85}
PUCKER = {'at': 0.041, 'long': 0.012, 'waves': ((7, 0.0010, 0.7), (11, 0.0008, 2.4))}
HANG = {'from': (0.070, 0.200), 'low': 0.0026, 'turn': np.radians(-30)}
SEAM = {'at': np.radians(172), 'half': 0.0036, 'edge': 0.0008, 'high': 0.0009, 'from': (0.036, 0.044)}


@lru_cache(maxsize=1)
def gripped() -> tuple[Hand, Hold]:
    hand = load_hand()
    return hand, held(hand)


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
        far, ring = np.zeros((len(edges), points.shape[1])), np.zeros_like(points)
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


def nearest(points: Floats, line: Floats, flesh: tuple[float, ...]) -> tuple[Floats, Floats]:
    best, way = np.full(len(points), np.inf), np.zeros((len(points), points.shape[1]))
    for a, b, thick in zip(line[:-1], line[1:], flesh):
        along = b - a
        t = np.clip((points - a) @ along / (along @ along), 0, 1)
        off = points - a - t[:, None] * along
        far = np.linalg.norm(off, axis=1) - thick
        nearer, best = far < best, np.minimum(best, far)
        way[nearer] = off[nearer]
    return best, unit(way)


def reach(points: Floats, line: Floats) -> Floats:
    return nearest(points, line, (0.0,) * (len(line) - 1))[0]


def knuckle_line(hand: Hand) -> Floats:
    line = np.array([hand.rest[f'{f}-finger-phalanx-proximal'][1:3, 3] for f in FINGERS])
    return np.concatenate([line[:1] + (line[0] - line[1]) * 0.20, line, line[-1:] + (line[-1] - line[-2]) * 0.16]) + np.array([0.0035, 0.0])


def finger_pads(hand: Hand) -> list[tuple[Floats, float]]:
    made = []
    for finger in FINGERS:
        joint = [hand.rest[bone][1:3, 3] for bone in BONES[finger]]
        for (start, stop, wide), a, b in zip((PAD['first'], PAD['second']), joint[:-1], joint[1:]):
            made.append((np.stack([a + (b - a) * start, a + (b - a) * stop]), wide))
    return made


def thumb_pad(hand: Hand, points: Floats) -> Floats:
    first, last = (hand.rest[bone][:3, 3] for bone in BONES['thumb'][1:])
    back = hand.rest[BONES['thumb'][1]][:3, 1]
    flat = lambda p: p - (p @ back)[..., None] * back
    return reach(flat(points), flat(np.stack([first + (last - first) * THUMB_PAD['from'], first + (last - first) * THUMB_PAD['to']]))) - THUMB_PAD['wide']


def thumb_back(hand: Hand, out: Floats) -> Floats:
    return ease(*THUMB_PAD['back'], out @ hand.rest[BONES['thumb'][1]][:3, 1])


def padding(hand: Hand, rest: Floats, out: Floats) -> Floats:
    top, flat = ease(*PAD['back'], out[:, 0]), rest[:, 1:3]
    pads = SKIN['pad'] * (1 - ease(*PAD['knuckle'], reach(flat, knuckle_line(hand)))) * top
    for line, wide in finger_pads(hand):
        pads = np.maximum(pads, SKIN['finger'] * (1 - ease(wide + PAD['edge'][0], wide + PAD['edge'][1], reach(flat, line))) * top)
    pads = np.maximum(pads, SKIN['thumb'] * (1 - ease(*PAD['edge'], thumb_pad(hand, rest))) * thumb_back(hand, out))
    bumps = np.zeros(len(rest))
    spots = [(f'{f}-finger-phalanx-{kind}', BUMP[kind]) for f in FINGERS for kind in ('proximal', 'intermediate', 'distal')] + list(zip(BONES['thumb'][1:], BUMP['thumb']))
    for bone, (high, wide) in spots:
        frame = hand.rest[bone]
        off = rest - frame[:3, 3]
        aside = np.linalg.norm(off - (off @ frame[:3, 1])[:, None] * frame[:3, 1], axis=1)
        bumps = np.maximum(bumps, high * np.exp(-(aside / wide) ** 2) * ease(*BUMP['back'], out @ frame[:3, 1]))
    return SLEEVE['thick'] + pads + bumps


def swung(points: Floats, base: Floats, axis: Floats, angles: Floats) -> Floats:
    off, c, s = points - base, np.cos(angles)[:, None], np.sin(angles)[:, None]
    return base + off * c + np.cross(axis, off) * s + axis * (off @ axis)[:, None] * (1 - c)


def wrist_place() -> tuple[Floats, Floats]:
    spot = gripped()[1].place(np.array([WRIST['at']]))[0] * GROWN
    return spot, wheel_frame() @ spot + np.array(WHEEL['at'])


def forearm() -> Floats:
    return unit(np.array(ELBOW) - wrist_place()[1])


def wrist_bend() -> tuple[Floats, float]:
    way = gripped()[1].place.turn.T @ wheel_frame().T @ forearm()
    stub = unit(np.array(WRIST['way']))
    axis = np.cross(stub, way)
    return unit(axis), float(np.arctan2(np.linalg.norm(axis), stub @ way))


def follow(rest: Floats) -> Floats:
    return ease(*WRIST['bend'], rest[:, 1])


def bent(rest: Floats, points: Floats) -> Floats:
    axis, angle = wrist_bend()
    return swung(points, np.array(WRIST['at']), axis, angle * follow(rest))


def parted(hand: Hand, points: Floats, turns: Turns, own: dict[str, Floats]) -> Floats:
    made = points.copy()
    for a, b in zip(FINGERS[:-1], FINGERS[1:]):
        for here, other in ((a, b), (b, a)):
            mine = own[here] > PART['mine']
            far, way = nearest(points[mine], joints(hand, turns, other), tuple(f + SLEEVE['thick'] for f in SLEEVE['flesh'][other]))
            made[mine] += way * np.clip(-far, 0, PART['most'])[:, None] * PART['share']
    return made


def pressed(points: Floats, ends: Ints) -> Floats:
    gap, out = rim_gap(points)
    points = points + eased(np.maximum(PRESS['keep'] - gap, 0)[:, None] * out, ends, PRESS['rounds'], PRESS['share'])
    gap, out = rim_gap(points)
    return points + np.maximum(PRESS['keep'] - gap, 0)[:, None] * out


def surfaces() -> tuple[Floats, list[Floats], Ints, Floats]:
    hand, hold = gripped()
    poses = (hold.shut, hold.open, hold.pull)
    owned = np.stack([shares(hand, BONES[f]).sum(1) for f in ('thumb', *FINGERS)], -1)
    layers, faces, uv = finer([hand.points, owned] + [bent(hand.points, posed(hand, turns)) for turns in poses], hand.faces, hand.uv)
    grow, ends = padding(hand, layers[0], outward(layers[0], faces)), ends_of(faces)
    steep = np.abs(grow[ends[:, 0]] - grow[ends[:, 1]]) > FINE['step']
    marked = layers[1][:, 0] > FINE['thumb']
    marked[ends[steep].reshape(-1)] = True
    layers, faces, uv = closer(layers, faces, uv, marked)
    rest, share, ends = layers[0], layers[1], ends_of(faces)
    own = {f: share[:, i] for i, f in enumerate(('thumb', *FINGERS))}
    thick = padding(hand, rest, outward(rest, faces))[:, None]
    skins = [pressed(hold.place(parted(hand, points + outward(points, faces) * thick, turns, own)), ends) * GROWN for points, turns in zip(layers[2:], poses)]
    return rest, skins, faces, uv


def extras(rest: Floats, shut: Floats, wide: Floats, pull: Floats) -> dict[str, Floats]:
    return {'open': wide - shut, 'pull': pull - shut, 'bend': np.repeat(follow(rest)[:, None], 3, 1)}


def glove() -> tuple[Shape, dict[str, Floats]]:
    rest, (shut, wide, pull), faces, uv = surfaces()
    keep = (rest[faces][:, :, 1] < SKIN['cut']).all(1)
    quads = np.c_[faces, np.full(len(faces), NONE)][keep]
    return Shape(shut, quads, np.concatenate([uv, uv[:, :1]], 1)[keep]), extras(rest, shut, wide, pull)


def stub_frame() -> tuple[Floats, Floats, Floats]:
    way = unit(np.array(WRIST['way']))
    side = unit(np.array([0, 0, 1.0]) - way[2] * way)
    return side, np.cross(way, side), way


@lru_cache(maxsize=1)
def girth() -> Floats:
    hand, _ = gripped()
    side, up, _ = stub_frame()
    low, high = RING['near']
    skin = (hand.points + outward(hand.points, hand.faces) * SLEEVE['thick'])[(hand.points[:, 1] > low) & (hand.points[:, 1] < high)] - np.array(WRIST['at'])
    a = np.linspace(0, 2 * np.pi, RING['count'], endpoint=False)
    most = (skin @ side * np.cos(a)[:, None] + skin @ up * np.sin(a)[:, None]).max(1)
    apart = np.abs((a[:, None] - a[None] + np.pi) % (2 * np.pi) - np.pi)
    far = np.where(apart < RING['open'], most[None] / np.maximum(np.cos(apart), np.cos(RING['open'])), np.inf).min(1)
    tones = np.fft.rfft(far)
    tones[RING['waves']:] = 0
    return np.fft.irfft(tones, RING['count'])


def around(angles: Floats) -> Floats:
    far = girth()
    return np.interp(angles % (2 * np.pi), np.linspace(0, 2 * np.pi, len(far) + 1), np.r_[far, far[:1]])


def on_wrist(angles: Floats, along: Floats, lift: Floats) -> Floats:
    side, up, way = stub_frame()
    far = around(angles) + lift
    return np.array(WRIST['at']) + (far * np.cos(angles))[..., None] * side + (far * np.sin(angles))[..., None] * up + along[..., None] * way


def drawn(shape: Shape, u: Floats, v: Floats, art: tuple[float, float, float, float]) -> Shape:
    left, top, right, low = art
    marks = np.stack([left + (right - left) * u, top + (low - top) * v], -1).reshape(-1, 2)
    return Shape(shape.points, shape.faces, marks[shape.faces])


def band() -> Shape:
    half = np.array(STRAP['rows'])
    along = np.r_[STRAP['from'] + half[:, 0], STRAP['to'] - half[::-1, 0]]
    lift = np.r_[half[:, 1], half[::-1, 1]]
    a = np.linspace(0, 2 * np.pi, RING['count'] + 1)
    angles, far = np.meshgrid(a, along)
    points = on_wrist(angles, far, np.repeat(lift[:, None], len(a), 1))
    return drawn(grid(points), angles / (2 * np.pi), (far - STRAP['from']) / (STRAP['to'] - STRAP['from']), ART['strap'])


def patch(kind: str) -> Shape:
    size = STRAP[kind]
    (start, stop), (near, far), (cols, rows) = size['at'], size['across'], size['steps']
    slope = lambda count: np.r_[-1.0, np.linspace(-0.985, 0.985, count - 2), 1.0]
    u, v = np.meshgrid(slope(cols), slope(rows))
    edge = np.clip((np.abs(u) - 1 + size['corner']) / size['corner'], 0, 1)
    wide = v * (1 - size['corner'] * (1 - np.sqrt(1 - (edge * PATCH['round']) ** 2)))
    lift = np.full(u.shape, size['lift'] + size['high'])
    lift[[0, -1]], lift[:, [0, -1]] = size['lift'] - PATCH['sink'], size['lift'] - PATCH['sink']
    angles, along = start + (stop - start) * (u + 1) / 2, near + (far - near) * (wide + 1) / 2
    return drawn(grid(on_wrist(angles, along, lift)), (u + 1) / 2, (wide + 1) / 2, ART[kind])


def worn(shape: Shape) -> tuple[Shape, dict[str, Floats]]:
    points = gripped()[1].place(bent(shape.points, shape.points)) * GROWN
    return Shape(points, shape.faces, shape.uv), extras(shape.points, points, points, points)


def hoop(path: Floats, rings: Floats, side: Floats) -> Shape:
    way = unit(np.gradient(path, axis=0))
    x = unit(side - (way @ side)[:, None] * way)
    y = np.cross(way, x)
    return grid(path[:, None] + x[:, None] * rings[..., :1] + y[:, None] * rings[..., 1:], True)


def ellipse(wide: Floats, deep: Floats, count: int) -> Floats:
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)[None]
    return np.stack([np.cos(a) * np.asarray(wide)[:, None], np.sin(a) * np.asarray(deep)[:, None]], -1)


def creases(far: Floats, angles: Floats, wide: Floats) -> Floats:
    total = np.zeros((len(far), len(angles)))
    for at, turn, thick, long, lean, high in CREASES:
        along = far[:, None] - at
        around = ((angles[None] - np.radians(turn) + np.pi) % (2 * np.pi) - np.pi) * wide[:, None]
        down, across = around * np.cos(lean) + along * np.sin(lean), along * np.cos(lean) - around * np.sin(lean)
        across = (across - down ** 2 / (long * 4)) / abs(thick)
        total += high * (np.exp(-across ** 2) - VALLEY['deep'] * np.exp(-((across - np.sign(thick) * VALLEY['off']) / VALLEY['wide']) ** 2)) * np.exp(-(down / long) ** 2)
    return total


def seamed(count: int) -> Floats:
    side = SEAM['half'] / SLEEVE_SIZE['wide'][3][1]
    step = SEAM['edge'] / SLEEVE_SIZE['wide'][3][1]
    around = np.linspace(side + step, 2 * np.pi - side - step, count - 2)
    return SEAM['at'] + np.r_[-side, side, around]


def sleeve_rings(far: Floats) -> Floats:
    size = SLEEVE_SIZE
    wide, deep = np.interp(far, *np.array(size['wide']).T), np.interp(far, *np.array(size['deep']).T)
    angles = seamed(size['count'])
    lift = creases(far, angles, wide) + HANG['low'] * ease(*HANG['from'], far)[:, None] * np.maximum(np.cos(angles - HANG['turn']), 0)[None] ** 2
    lift += sum(high * np.sin(angles * count + turn) for count, high, turn in PUCKER['waves'])[None] * np.exp(-((far - PUCKER['at']) / PUCKER['long']) ** 2)[:, None]
    seam = np.zeros(size['count'])
    seam[:2] = SEAM['high']
    lift += seam[None] * ease(*SEAM['from'], far)[:, None]
    way = np.stack([np.cos(angles)[None] * wide[:, None], np.sin(angles)[None] * (wide * deep)[:, None]], -1)
    return way + unit(way) * lift[..., None]


def cuff_rings(along: Floats) -> Floats:
    a, far = np.linspace(0, 2 * np.pi, RING['count'], endpoint=False), girth() * GROWN + CUFF['snug']
    snug = np.stack([far * np.cos(a), far * np.sin(a)], -1)[None]
    loose = ellipse(np.full(len(along), CUFF['wide']), np.full(len(along), CUFF['deep']), RING['count'])
    share = ease(*CUFF['open'], along)[:, None, None]
    waves = sum(high * np.sin(a * count + turn + along[:, None] * count * 3) for count, high, turn in CUFF['waves'])
    start, stop = CUFF['swell']
    grow = 1 + waves * (ease(STRAP['to'] + start, STRAP['to'] + stop, along) * (1 - CUFF['settle'] * ease(*CUFF['calm'], along)))[:, None] / CUFF['wide']
    return (snug * (1 - share) + loose * share) * grow[..., None]


def arm(kit: Kit, part: str, flip: bool) -> None:
    way, (axis, angle) = forearm(), wrist_bend()
    side = wheel_frame() @ gripped()[1].place.turn @ swung(stub_frame()[0][None], np.zeros(3), axis, np.array([angle]))[0]
    line = lambda s: np.asarray(s)[:, None] * way
    long = np.linspace(CUFF['from'], CUFF['to'], CUFF['rows'])
    cuff = hoop(line(long), cuff_rings(long), side)
    size = SLEEVE_SIZE
    fine, coarse = size['rows']
    far = np.r_[np.linspace(size['from'], size['fine'], fine), np.linspace(size['fine'], size['to'], coarse + 1)[1:]]
    sleeve = hoop(line(far), sleeve_rings(far), side)
    for shape, material in ((cuff, 'GloveCuff'), (sleeve, 'Sleeve')):
        kit.add(part, material, mirrored_x(shape) if flip else shape, sharp=70)


def mirrored_x(shape: Shape) -> Shape:
    return moved(shape, None, (0, 0, 0), (-1, 1, 1))


def driver(kit: Kit) -> None:
    pieces = [(*glove(), 180), *((*worn(shape), 50) for shape in (band(), patch('tab'), patch('label')))]
    for part, flip in (('HandRight', False), ('HandLeft', True)):
        way = np.array([-1.0, 1.0, 1.0]) if flip else np.ones(3)
        for shape, more, sharp in pieces:
            kit.add(part, 'Glove', mirrored_x(shape) if flip else shape, sharp=sharp)
            kit.pieces[-1].extra = {'open': more['open'] * way, 'pull': more['pull'] * way, 'bend': more['bend']}
    arm(kit, 'ArmRight', False)
    arm(kit, 'ArmLeft', True)
