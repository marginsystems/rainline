from __future__ import annotations
from collections.abc import Callable
import numpy as np
from libeccio_kernel import Array, curve, ramp

FRONT, REAR = dict(z=1.36, y=.345, radius=.345, arch=.392), dict(z=-1.36, y=.362, radius=.362, arch=.410)
WAIST = [(-2.40, .840), (-2.10, .935), (-1.75, 1.005), (-1.36, 1.036), (-1.00, 1.018), (-.60, .968), (-.10, .928), (.40, .922), (.90, .952), (1.36, .986), (1.75, .962), (2.10, .872), (2.45, .730)]
WIDEST = .60
CREASE = [(-1.30, .770), (-.80, .742), (-.20, .700), (.40, .664), (.95, .640)]
BONNET = [(-2.40, .905), (-1.90, .896), (-1.30, .892), (-.40, .890), (.50, .880), (1.00, .852), (1.36, .818), (1.75, .756), (2.10, .664), (2.45, .528)]
ROOF = [(-2.30, .480), (-2.12, .720), (-1.90, .892), (-1.60, .988), (-1.25, 1.082), (-.90, 1.152), (-.50, 1.178), (-.16, 1.142), (.14, 1.036), (.50, .876), (.80, .690), (1.10, .420)]
CABIN = [(-2.10, .420), (-1.70, .512), (-1.20, .648), (-.70, .752), (-.25, .792), (.20, .778), (.60, .720), (1.10, .600)]
TAIL = [(.05, -2.070), (.20, -2.120), (.34, -2.172), (.48, -2.196), (.60, -2.180), (.74, -2.146), (.88, -2.142), (.98, -2.172), (1.10, -2.230)]
NOSE = [(.05, 2.300), (.18, 2.345), (.32, 2.372), (.46, 2.388), (.56, 2.372), (.66, 2.300), (.80, 2.140)]
TAIL_CREASE = .592
DUCK = dict(start=-1.80, end=-2.20, rise=.062, half=.66, fade=.26)


def bump(value: Array, low: float, middle_low: float, middle_high: float, high: float) -> Array:
    return ramp(low, middle_low, value) * (1 - ramp(middle_high, high, value))


def bell(value: Array, centre: float | Array, width: float) -> Array:
    return np.exp(-((value - centre) / width) ** 2)


def rounded(a: Array, b: Array, radius: Array | float, power: float = 2.4) -> Array:
    u, v = np.maximum(radius - a, 0), np.maximum(radius - b, 0)
    near = radius - (u ** power + v ** power + 1e-18) ** (1 / power)
    return np.where((u > 0) & (v > 0), near, np.minimum(a, b))


def joined(a: Array, b: Array, radius: Array | float, power: float = 2.4) -> Array:
    return -rounded(-a, -b, radius, power)


def slope(field: Callable[..., Array], *at: Array) -> tuple[Array, Array]:
    value, step = field(*at), 1e-4
    steep = np.zeros_like(value)
    for k in range(len(at)):
        moved = [axis + step if i == k else axis for i, axis in enumerate(at)]
        steep += ((field(*moved) - value) / step) ** 2
    return value, np.sqrt(1 + steep)


def flank(y: Array, z: Array) -> Array:
    half = curve(WAIST, np.clip(z, -2.40, 2.45))
    lift = y - WIDEST
    half = half - np.where(lift > 0, .95 * lift ** 2, .30 * lift ** 2)
    doors = bump(z, -1.02, -.42, .30, .98)
    half = half - .050 * doors * bell(y, .405, .150)
    line = curve(CREASE, np.clip(z, -1.30, .95))
    over = y - line
    ledge = np.where(over > 0, np.exp(-(over / .115) ** 2), np.exp(-(over / .026) ** 2))
    half = half + .0125 * bump(z, -1.24, -.62, .62, 1.02) * ledge
    for wheel, swell, reach in ((FRONT, .027, .112), (REAR, .036, .135)):
        away = np.hypot(y - wheel['y'], z - wheel['z']) - wheel['arch']
        half = half + swell * (1 - ramp(.022, reach, away)) * ramp(-.55, -.2, away)
    return half


def deck(x: Array, z: Array) -> Array:
    high = curve(BONNET, np.clip(z, -2.40, 2.45)) - .050 * x ** 2
    high = high + .072 * bell(x, .800, .165) * bump(z, .10, 1.10, 1.52, 2.36)
    high = high + .084 * bell(x, .835 + .02 * ramp(-1.2, -2.0, z), .175) * bump(-z, .42, 1.14, 1.50, 2.46)
    dome = .245 + .120 * ramp(2.05, .70, z)
    high = high + .020 * (1 - ramp(dome - .028, dome + .028, x)) * bump(z, .30, .62, 1.50, 2.12)
    tail = np.clip((DUCK['start'] - z) / (DUCK['start'] - DUCK['end']), 0, 1.4)
    return high + DUCK['rise'] * tail ** 2 * (1 - ramp(DUCK['half'], DUCK['half'] + DUCK['fade'], x))


def roof(x: Array, z: Array) -> Array:
    ahead = z + (.30 * ramp(-.55, .15, z) - .10 * ramp(-.60, -1.20, z)) * x ** 2
    crown = .100 + .06 * ramp(-.9, -1.6, z)
    return curve(ROOF, np.clip(ahead, -2.30, 1.10)) - crown * x ** 2 - .010 * bell(x, 0, .13) * bump(z, -1.05, -.75, -.30, .0)


def cabin(y: Array, z: Array) -> Array:
    lift = y - .87
    return curve(CABIN, np.clip(z, -2.10, 1.10)) - .52 * lift - .55 * np.maximum(lift, 0) ** 2


def tail(x: Array, y: Array) -> Array:
    over = y - TAIL_CREASE
    ledge = np.where(over > 0, np.exp(-(over / .060) ** 2), np.exp(-(over / .020) ** 2))
    return curve(TAIL, np.clip(y, .05, 1.10)) + .115 * x ** 2 + .035 * x ** 4 - .0105 * ledge * (1 - ramp(.50, .86, x))


def nose(x: Array, y: Array) -> Array:
    return curve(NOSE, np.clip(y, .05, .80)) - .250 * x ** 2 - .10 * x ** 4


def lower(x: Array, y: Array, z: Array) -> Array:
    wide, wide_slope = slope(flank, y, z)
    high, high_slope = slope(deck, x, z)
    back, back_slope = slope(tail, x, y)
    front, front_slope = slope(nose, x, y)
    side, top, rear, ahead = (wide - x) / wide_slope, (high - y) / high_slope, (z - back) / back_slope, (front - z) / front_slope
    shoulder = .066 + .040 * bump(z, .55, 1.05, 1.75, 2.2) + .038 * bump(-z, .70, 1.20, 1.75, 2.1)
    corner = rounded(rounded(side, rear, .105), ahead, .20)
    edge = np.where(z < 0, .016, .050)
    return rounded(corner, top, np.where(np.abs(z) < 1.8, shoulder, edge + (shoulder - edge) * (1 - ramp(1.8, 2.12, np.abs(z)))))


def upper(x: Array, y: Array, z: Array) -> Array:
    wide, wide_slope = slope(cabin, y, z)
    high, high_slope = slope(roof, x, z)
    shell = rounded((wide - x) / wide_slope, (high - y) / high_slope, .055 + .030 * ramp(-.6, -1.3, z))
    return np.minimum(np.minimum(shell, y - .70), z + 1.98)


def body(points: Array) -> Array:
    x, y, z = np.sqrt(points[:, 0] ** 2 + 1e-8), points[:, 1], points[:, 2]
    blend = .010 + .100 * ramp(-.72, -1.35, z)
    return joined(lower(x, y, z), upper(x, y, z), blend)


def gradient(field: Callable[[Array], Array], points: Array, step: float = 4e-4) -> Array:
    out = np.empty_like(points)
    for k in range(3):
        move = np.zeros(3)
        move[k] = step
        out[:, k] = field(points + move) - field(points - move)
    return out / (2 * step)


def settle(field: Callable[[Array], Array], points: Array, rounds: int = 4) -> tuple[Array, Array]:
    for _ in range(rounds):
        way = gradient(field, points)
        points = points - np.clip(field(points) / np.maximum((way ** 2).sum(1), .05), -.01, .01)[:, None] * way
    way = gradient(field, points)
    return points, -way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)


def split(faces: Array, marked: Array, index: Array, fresh: Array) -> Array:
    marks = marked[index]
    count = marks.sum(1)
    turn = np.where(count == 1, np.argmax(marks, 1), np.where(count == 2, (np.argmin(marks, 1) + 1) % 3, 0))
    order = (np.arange(3)[None] + turn[:, None]) % 3
    corner, middle = np.take_along_axis(faces, order, 1), np.take_along_axis(fresh[index], order, 1)
    a, b, c = corner.T
    p, q, r = middle.T
    one, two, three = count == 1, count == 2, count == 3
    return np.vstack([faces[count == 0], *(np.stack(rows, 1)[one] for rows in ((a, p, c), (p, b, c))), *(np.stack(rows, 1)[two] for rows in ((p, b, q), (a, p, q), (a, q, c))), *(np.stack(rows, 1)[three] for rows in ((a, p, r), (p, b, q), (r, q, c), (p, q, r)))])


def refined(field: Callable[[Array], Array], points: Array, normals: Array, faces: Array, bend: float, gap: float, least: float, rounds: int = 4) -> tuple[Array, Array, Array]:
    for _ in range(rounds):
        pairs = np.sort(np.stack([faces, np.roll(faces, -1, 1)], -1).reshape(-1, 2), 1)
        edges, index = np.unique(pairs, axis=0, return_inverse=True)
        index = index.reshape(-1, 3)
        a, b = edges.T
        middle, mean = (points[a] + points[b]) / 2, normals[a] + normals[b]
        spot, normal = settle(field, middle, 3)
        turn = np.linalg.norm(np.cross(mean, normal), axis=1) / np.maximum(np.linalg.norm(mean, axis=1), 1e-9)
        marked = ((turn > bend) | (np.linalg.norm(spot - middle, axis=1) > gap)) & (np.linalg.norm(points[a] - points[b], axis=1) > least)
        if not marked.any():
            break
        fresh = np.full(len(edges), -1)
        fresh[marked] = np.arange(marked.sum()) + len(points)
        faces = split(faces, marked, index, fresh)
        points, normals = np.vstack([points, spot[marked]]), np.vstack([normals, normal[marked]])
    return points, normals, faces


def cast(start: Array, way: Array, reach: float, steps: int = 48) -> tuple[Array, Array]:
    start, way = np.broadcast_arrays(np.asarray(start, float), np.asarray(way, float))
    way = way / np.linalg.norm(way, axis=1, keepdims=True)
    t = np.linspace(0, reach, steps)
    value = np.stack([body(start + way * k) for k in t], 1)
    turn = (value[:, 1:] > 0) != (value[:, :1] > 0)
    first = np.where(turn.any(1), np.argmax(turn, 1), steps - 2)
    low, high, begin = t[first], t[first + 1], value[:, 0] > 0
    for _ in range(22):
        middle = (low + high) / 2
        same = (body(start + way * middle[:, None]) > 0) == begin
        low, high = np.where(same, middle, low), np.where(same, high, middle)
    points = start + way * ((low + high) / 2)[:, None]
    steep = gradient(body, points)
    return points, -steep / np.maximum(np.linalg.norm(steep, axis=1, keepdims=True), 1e-9)


def netted(field: Callable[[Array], Array], low: tuple[float, float, float], high: tuple[float, float, float], cell: float, coarse: int = 5) -> tuple[Array, Array]:
    low_, size = np.asarray(low, float), np.ceil((np.asarray(high, float) - np.asarray(low, float)) / (cell * coarse)).astype(int)
    axes = [np.arange(n) for n in size]
    blocks = np.stack(np.meshgrid(*axes, indexing='ij'), -1).reshape(-1, 3)
    middle = low_ + (blocks + .5) * cell * coarse
    blocks = blocks[np.abs(field(middle)) < cell * coarse * 1.25]
    span = coarse + 1
    corner = np.stack(np.meshgrid(*[np.arange(span)] * 3, indexing='ij'), -1).reshape(-1, 3)
    grid = (blocks[:, None] * coarse + corner[None]).reshape(-1, 3)
    wide = size * coarse + 2
    key = (grid[:, 0] * wide[1] + grid[:, 1]) * wide[2] + grid[:, 2]
    keys, first = np.unique(key, return_index=True)
    nodes = grid[first]
    value = field(low_ + nodes * cell)
    find = lambda k: np.minimum(np.searchsorted(keys, k), len(keys) - 1)
    steps = np.array([wide[1] * wide[2], wide[2], 1])
    corners = np.stack(np.meshgrid(*[[0, 1]] * 3, indexing='ij'), -1).reshape(-1, 3)
    offset = corners @ steps
    around = np.stack([find(keys + o) for o in offset], 1)
    present = np.all(keys[around] == keys[:, None] + offset, 1)
    inside = value > 0
    marks = inside[around]
    active = present & marks.any(1) & ~marks.all(1)
    cells = np.nonzero(active)[0]
    index = np.full(len(keys), -1)
    index[cells] = np.arange(len(cells))
    held = value[around[cells]]
    total, weight = np.zeros((len(cells), 3)), np.zeros(len(cells))
    for a in range(8):
        for b in range(a + 1, 8):
            if np.abs(corners[a] - corners[b]).sum() != 1:
                continue
            fa, fb = held[:, a], held[:, b]
            crossing = (fa > 0) != (fb > 0)
            t = np.where(crossing, fa / np.where(crossing, fa - fb, 1), 0)
            total += np.where(crossing[:, None], corners[a] + (corners[b] - corners[a]) * t[:, None], 0)
            weight += crossing
    points = low_ + (nodes[cells] + total / weight[:, None]) * cell
    faces = []
    for k in range(3):
        u, v = (k + 1) % 3, (k + 2) % 3
        ahead = find(keys + steps[k])
        real = keys[ahead] == keys + steps[k]
        crossing = np.nonzero(real & (inside != inside[ahead]))[0]
        ring = [index[find(keys[crossing] - du * steps[u] - dv * steps[v])] for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1))]
        good = np.all([keys[find(keys[crossing] - du * steps[u] - dv * steps[v])] == keys[crossing] - du * steps[u] - dv * steps[v] for du, dv in ((0, 0), (1, 0), (1, 1), (0, 1))], 0) & np.all(np.stack(ring) >= 0, 0)
        a, b, c, d = (r[good] for r in ring)
        out = inside[crossing][good]
        faces += [np.where(out[:, None], np.stack([a, b, c], 1), np.stack([a, c, b], 1)), np.where(out[:, None], np.stack([a, c, d], 1), np.stack([a, d, c], 1))]
    return points, np.vstack(faces)
