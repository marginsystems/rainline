from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from cockpit_plan import WHEEL
from cockpit_shape import Floats, unit
from cockpit_skeleton import BONES, FINGERS, TIPS, Hand, Turns, bones, outward, posed, shares
from cockpit_wheel import RIM, swell

GROWN = 1.12
ROUND = {name: WHEEL[name] / GROWN for name in ('radius', 'wide', 'deep')}
HOLD = {'around': np.radians(8), 'roll': np.radians(12), 'way': (-0.10, 0.47, 0.93), 'inset': (-0.0040, -0.0180, 0.0120), 'sit': 0.014}
SPOKE = {'front': 0.0045 / GROWN, 'near': 0.168 / GROWN, 'fall': 0.145, 'loose': 0.0165 / GROWN}
PADDLE = {'tip': (0.1290 / GROWN, 0.0600 / GROWN, -0.0420 / GROWN), 'press': 0.35, 'clear': 0.0010, 'off': 1.0, 'follow': 0.4}
SLEEVE = {'thick': 0.0016, 'flesh': {'thumb': (0.0135, 0.0105, 0.0095), 'index': (0.0100, 0.0092, 0.0085), 'middle': (0.0102, 0.0094, 0.0086), 'ring': (0.0098, 0.0088, 0.0080), 'pinky': (0.0088, 0.0078, 0.0072)}}
MM = 1000
STEP = {'try': 0.004, 'most': 0.16, 'calm': 1e-3, 'tighter': 4.0, 'looser': 0.4, 'done': 1e-5, 'digits': 4, 'rounds': 24}
TOUCH = {'share': 0.5, 'count': 5, 'tip': 4, 'press': 0.9, 'over': 0.06, 'loose': 0.0030}
FINGER = {
    'start': (0.85, 1.10, 0.70), 'least': (-0.10, 0.10, 0.02, -0.30), 'most': (1.60, 1.90, 1.30, 0.30), 'follow': (0.62, 0.06), 'together': 0.55,
    'aside': {'index': 0.02, 'middle': 0.0, 'ring': -0.05, 'pinky': -0.08}, 'spread': 5.0, 'beside': {'index': 'middle', 'ring': 'middle', 'pinky': 'ring'}, 'overlap': 0.0010, 'apart': 0.7,
}
THUMB = {
    'start': (1.36, 0.66, 0.94, 0.07, 0.35, 0.96), 'loosen': (0.0, 0.15, 0.0, -0.10, 0.0, -0.40), 'lean': {'shut': (np.radians(105), np.radians(145)), 'open': (np.radians(100), np.radians(130))},
    'turn': 1.5, 'nail': 1.0, 'press': (0.5, 0.6, 1.2), 'front': 1.2, 'calm': (0.40, 0.40, 0.30, 0.60, 0.60, 0.40), 'rounds': 30,
}
GAPS = {'finger': (0.0003, 0.0004, 0.0002), 'shut': (0.0, 0.0004, 0.0002), 'open': (0.0, 0.0100, 0.0120)}
LOOSEN = (-0.16, -0.34, -0.24)
BENT = 0.05


@dataclass
class Place:
    turn: Floats
    at: Floats

    def __call__(self, points: Floats) -> Floats:
        return points @ self.turn.T + self.at


@dataclass
class Hold:
    place: Place
    shut: Turns
    open: Turns
    pull: Turns


def placed() -> Place:
    way, start = unit(np.array(HOLD['way'])), np.array(HOLD['inset'])
    base = start + way * ((HOLD['sit'] - start[2]) / way[2])
    side = unit(np.array([1.0, 0, 0]) - way[0] * way)
    ahead = np.cross(way, side)
    ahead = ahead * np.sign(ahead[1])
    around, roll = HOLD['around'], HOLD['roll']
    er, et, out = np.array([np.cos(around), np.sin(around), 0]), np.array([-np.sin(around), np.cos(around), 0]), np.array([0, 0, 1.0])
    dorsal, toward = np.cos(roll) * er + np.sin(roll) * out, -np.sin(roll) * er + np.cos(roll) * out
    turn = np.outer(-et, way) + np.outer(dorsal, side) + np.outer(toward, ahead)
    return Place(turn, ROUND['radius'] * er - turn @ base)


def rim_gap(points: Floats) -> tuple[Floats, Floats]:
    far, power = np.hypot(points[:, 0], points[:, 1]), RIM['power']
    size = swell(np.degrees(np.arctan2(points[:, 1], points[:, 0])))
    r, z = far - ROUND['radius'], points[:, 2]
    a, b = ROUND['wide'] * size[:, 0], ROUND['deep'] * size[:, 1]
    level = np.maximum(((np.abs(r) / a) ** power + (np.abs(z) / b) ** power) ** (1 / power), 1e-6)
    slope = np.stack([np.sign(r) * (np.abs(r) / a) ** (power - 1) / a, np.sign(z) * (np.abs(z) / b) ** (power - 1) / b], -1)
    slope = unit(slope)
    out = np.stack([slope[:, 0] * points[:, 0] / far, slope[:, 0] * points[:, 1] / far, slope[:, 1]], -1)
    return (1 - 1 / level) * np.hypot(r, z), out


def spoke_front(points: Floats) -> Floats:
    return SPOKE['front'] - np.maximum(SPOKE['near'] - np.hypot(points[:, 0], points[:, 1]), 0) * SPOKE['fall']


def settled(miss: Callable[[Floats], Floats], start: Floats, rounds: int, least: Floats | None = None, most: Floats | None = None) -> Floats:
    x, calm = np.array(start, float), STEP['calm']
    now = miss(x)
    for _ in range(rounds):
        slope = np.stack([(miss(x + STEP['try'] * way) - now) / STEP['try'] for way in np.eye(len(x))], -1)
        square, better = slope.T @ slope, False
        while not better and calm < 1 / STEP['calm']:
            step = -np.linalg.solve(square + calm * np.diag(np.diag(square) + STEP['calm']), slope.T @ now)
            tried = x + np.clip(step, -STEP['most'], STEP['most'])
            if least is not None and most is not None:
                tried = np.clip(tried, least, most)
            made = miss(tried)
            better = bool(made @ made < now @ now)
            calm *= STEP['looser'] if better else STEP['tighter']
        if not better:
            break
        moved, x, now = float(np.abs(tried - x).max()), tried, made
        if moved < STEP['done']:
            break
    return np.round(x, STEP['digits'])


def nearest(values: Floats, count: int) -> float:
    return float(np.sort(values)[:count].mean())


def joints(hand: Hand, turns: Turns, finger: str) -> Floats:
    now = bones(hand, turns)
    return np.stack([now[name][:3, 3] for name in (*BONES[finger], TIPS[finger])])


def beside(points: Floats, line: Floats, flesh: tuple[float, ...]) -> Floats:
    best = np.full(len(points), np.inf)
    for a, b, thick in zip(line[:-1], line[1:], flesh):
        way = b - a
        t = np.clip((points - a) @ way / (way @ way), 0, 1)
        best = np.minimum(best, np.linalg.norm(points - a - t[:, None] * way, axis=1) - thick - SLEEVE['thick'])
    return best


def gloved(hand: Hand, turns: Turns) -> Floats:
    points = posed(hand, turns)
    return points + outward(points, hand.faces) * SLEEVE['thick']


def with_finger(turns: Turns, finger: str, x: Floats) -> Turns:
    first, second, last = BONES[finger]
    return {**turns, first: (float(x[0]), float(x[3]), 0.0), second: (float(x[1]), 0.0, 0.0), last: (float(x[2]), 0.0, 0.0)}


def finger(hand: Hand, place: Place, turns: Turns, name: str, gaps: tuple[float, float, float]) -> Turns:
    own = shares(hand, BONES[name])
    near, whole = FINGER['beside'].get(name), own.sum(1) > 0.8
    follow, extra = FINGER['follow']

    def miss(x: Floats) -> Floats:
        now = with_finger(turns, name, x)
        points = gloved(hand, now)
        gap = rim_gap(place(points))[0]
        a, b, c = (nearest(gap[own[:, k] > TOUCH['share']], TOUCH['count']) for k in range(3))
        rows = [min(a - gaps[0], 0) * TOUCH['press'] * MM, max(a - gaps[0] - TOUCH['loose'], 0) * TOUCH['over'] * MM, (b - gaps[1]) * TOUCH['press'] * MM, (c - gaps[2]) * MM, (x[2] - follow * x[1] - extra) * FINGER['together'], (x[3] - FINGER['aside'][name]) * FINGER['spread']]
        if near is not None:
            rows.append(min(nearest(beside(points[whole], joints(hand, now, near), SLEEVE['flesh'][near]), TOUCH['count']) + FINGER['overlap'], 0) * FINGER['apart'] * MM)
        return np.array(rows)

    return with_finger(turns, name, settled(miss, np.r_[FINGER['start'], FINGER['aside'][name]], STEP['rounds'], np.array(FINGER['least']), np.array(FINGER['most'])))


def with_thumb(turns: Turns, x: Floats) -> Turns:
    first, second, last = BONES['thumb']
    return {**turns, first: (float(x[0]), float(x[1]), float(x[2])), second: (float(x[3]), float(x[4]), 0.0), last: (float(x[5]), 0.0, 0.0)}


def inward(point: Floats) -> Floats:
    middle = unit(np.r_[point[:2], 0.0]) * ROUND['radius']
    return unit(middle - point)


def round_rim(point: Floats) -> Floats:
    return unit(np.array([-point[1], point[0], 0.0]))


def thumb(hand: Hand, place: Place, turns: Turns, first: Floats, how: str, front: float) -> Turns:
    own, calm, gaps = shares(hand, BONES['thumb']), np.array(THUMB['calm']), GAPS[how]
    lean, press = THUMB['lean'][how], THUMB['press']
    over = own[:, 1:].sum(1) > TOUCH['share']

    def miss(x: Floats) -> Floats:
        now = with_thumb(turns, x)
        points = place(gloved(hand, now))
        gap, line, frame = rim_gap(points)[0], place(joints(hand, now, 'thumb')), bones(hand, now)
        near = [nearest(gap[own[:, k] > TOUCH['share']], TOUCH['count']) - gaps[k] for k in range(3)]
        rows = [min(near[0], 0) * press[0] * MM, near[1] * press[1] * MM, near[2] * press[2] * MM]
        for k, (a, b, at) in enumerate(((line[1], line[2], (line[1] + line[2]) / 2), (line[2], line[3], line[3]))):
            rows.append((unit(b - a) @ round_rim(at) - np.cos(lean[k])) * THUMB['turn'])
            rows.append((1 + (place.turn @ frame[BONES['thumb'][k + 1]][:3, 1]) @ inward(at)) * THUMB['nail'])
        rows.append(min(nearest(points[over, 2] - spoke_front(points[over]) + SPOKE['front'] - front, TOUCH['tip']), 0) * THUMB['front'] * MM)
        return np.r_[rows, (x - first) * calm]

    return with_thumb(turns, settled(miss, first, THUMB['rounds']))


def loosened(turns: Turns) -> Turns:
    made = dict(turns)
    for name in FINGERS:
        for bone, less in zip(BONES[name], LOOSEN):
            bend, aside, twist = turns[bone]
            made[bone] = (max(bend + less, BENT), aside, twist)
    return made


def pulled(hand: Hand, place: Place, turns: Turns) -> Turns:
    own, target = shares(hand, BONES['index']), np.array(PADDLE['tip'])
    first = np.array([*(turns[bone][0] for bone in BONES['index']), turns[BONES['index'][0]][1]])

    def miss(x: Floats) -> Floats:
        now = with_finger(turns, 'index', x)
        gap = rim_gap(place(gloved(hand, now)))[0]
        clear = [min(nearest(gap[own[:, k] > TOUCH['share']], TOUCH['tip']) - PADDLE['clear'], 0) * PADDLE['off'] * MM for k in range(3)]
        return np.r_[(place(joints(hand, now, 'index'))[-1] - target) * PADDLE['press'] * MM, clear, (x - first) * PADDLE['follow']]

    return with_finger(turns, 'index', settled(miss, first, THUMB['rounds'], np.array(FINGER['least']), np.array(FINGER['most'])))


def held(hand: Hand) -> Hold:
    place = placed()
    turns: Turns = {bone: (0.0, 0.0, 0.0) for line in BONES.values() for bone in line}
    for name in ('middle', 'index', 'ring', 'pinky'):
        turns = finger(hand, place, turns, name, GAPS['finger'])
    shut = thumb(hand, place, turns, np.array(THUMB['start']), 'shut', SPOKE['front'])
    first, second, last = (shut[bone] for bone in BONES['thumb'])
    wide = thumb(hand, place, loosened(shut), np.array([*first, *second[:2], last[0]]) + np.array(THUMB['loosen']), 'open', SPOKE['loose'])
    gap = rim_gap(place(gloved(hand, shut)))[0] * MM
    least = {name: [f'{gap[own > TOUCH["share"]].min():.1f}' for own in shares(hand, BONES[name]).T] for name in BONES}
    print('[GRIP] millimetres from the rim, first to last bone:', ', '.join(f'{name} {" / ".join(row)}' for name, row in least.items()))
    return Hold(place, shut, wide, pulled(hand, place, shut))
