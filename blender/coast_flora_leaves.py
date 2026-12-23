from collections.abc import Callable
from math import cos, pi, radians, sin

import numpy as np

from coast_flora_core import Array, Bit, frame, grid_faces, smoothstep, to_linear, value_noise

PHOTO = {
    'searsia': [((0.140, 0.040, 0.212, 0.155), (0.208, 0.152), (0.185, 0.045), 0.036),
                ((0.418, 0.050, 0.532, 0.214), (0.493, 0.210), (0.448, 0.055), 0.058),
                ((0.070, 0.240, 0.116, 0.328), (0.099, 0.243), (0.092, 0.325), 0.034),
                ((0.227, 0.206, 0.280, 0.374), (0.274, 0.209), (0.250, 0.372), 0.056),
                ((0.354, 0.206, 0.425, 0.246), (0.421, 0.212), (0.358, 0.240), 0.030),
                ((0.407, 0.295, 0.463, 0.365), (0.413, 0.300), (0.448, 0.362), 0.030)],
    'rooibos': [((0.020, 0.022, 0.124, 0.138), (0.120, 0.135), (0.050, 0.040), 0.046),
                ((0.200, 0.032, 0.292, 0.136), (0.287, 0.133), (0.230, 0.042), 0.040),
                ((0.340, 0.022, 0.458, 0.138), (0.453, 0.135), (0.395, 0.035), 0.050),
                ((0.520, 0.044, 0.624, 0.136), (0.620, 0.133), (0.555, 0.055), 0.040)],
    'grid': 6,
    'cup': 0.22,
}
VINE_LEAF = {
    'width': 0.135,
    'lobes': [(0.0, 1.0, 1.72), (52.0, 0.90, 1.86), (-52.0, 0.90, 1.86), (102.0, 0.70, 1.80), (-102.0, 0.70, 1.80),
              (146.0, 0.50, 1.90), (-146.0, 0.50, 1.90)],
    'union': 6.0,
    'point': 0.24,
    'teeth': 40,
    'tooth': 0.13,
    'rings': 48,
    'spokes': 280,
    'petiole': 0.055,
    'veins': [0.16, 0.30, 0.44, 0.58, 0.72],
    'vein_angle': 46.0,
    'groove': 0.0011,
    'quilt': 0.0016,
    'cup': 0.9,
    'tones': {'mature': (72, 102, 40), 'bright': (100, 132, 48), 'young': (142, 160, 70), 'turning': (176, 156, 58), 'dry': (132, 96, 56)},
    'vein_tone': (164, 178, 104),
    'rim_tone': (150, 156, 66),
    'stalk': (150, 128, 70),
}
BRACT = {
    'tones': [(196, 24, 118), (178, 18, 104), (208, 40, 134), (176, 20, 84)],
    'vein': (142, 14, 78),
    'tip': (228, 96, 164),
    'flower': (236, 226, 190),
}
OLIVE = {'top': (96, 110, 72), 'under': (170, 178, 156), 'rib': (150, 158, 118), 'stem': (134, 124, 98)}
PINE = {'needle': (82, 93, 56), 'light': (114, 121, 76), 'dead': (156, 112, 60), 'stem': (124, 88, 58)}
CYPRESS = {'deep': (62, 82, 42), 'light': (112, 132, 66), 'stem': (92, 74, 48), 'dead': (124, 96, 58)}
AGAVE = {'body': (112, 142, 132), 'bloom': (146, 170, 160), 'edge': (222, 214, 150), 'spine': (88, 52, 34),
         'dry': (166, 134, 88), 'dry_dark': (104, 78, 50)}
GRASS = {'straw': (204, 176, 108), 'gold': (184, 148, 74), 'green': (122, 138, 58), 'root': (150, 116, 70), 'seed': (206, 180, 122)}
SHRUB_STEM = (118, 98, 72)
SCRUB_LEAF = 1.70
FOLIAGE = {'spread': 0.13, 'warm': 0.09, 'deep': 0.72, 'fresh': (1.30, 1.26, 0.96)}


def blend(a: Array, b: Array, share: Array) -> Array:
    return a + (b - a) * np.asarray(share)[..., None]


def tone(base: tuple[int, int, int], rng: np.random.Generator, spread: float = 0.12) -> Array:
    gain = 1 + rng.normal(0, spread)
    tilt = 1 + rng.normal(0, spread * 0.35, 3)
    return np.clip(to_linear(base) * gain * tilt, 0.002, 0.98)


def place(bit: Bit, origin: Array, direction: Array, facing: Array, scale: float = 1.0) -> Bit:
    right, along, toward = frame(np.asarray(direction, float), np.asarray(facing, float))
    points = bit.points * scale
    moved = origin + points[:, :1] * right + points[:, 1:2] * along + points[:, 2:3] * toward
    return Bit(moved, bit.faces, bit.colour, bit.kind, bit.uvs)


def varied(rng: np.random.Generator, age: float) -> Array:
    value, warm = 1 + rng.normal(0, FOLIAGE['spread']), rng.normal(0, FOLIAGE['warm'])
    young = np.clip(age, 0, 1) ** 2
    base = FOLIAGE['deep'] * (1 - young) + np.array(FOLIAGE['fresh']) * young
    return np.clip(base * value * np.array([1 + warm, 1, 1 - warm]), 0.3, 1.7)


def photo_leaf(kind: str, index: int, curl: float, tint: Array | float = 1.0) -> Bit:
    rect, base, tip, length = PHOTO[kind][index]
    size = PHOTO['grid']
    fx, fy = np.meshgrid(np.linspace(rect[0], rect[2], size), np.linspace(rect[1], rect[3], size))
    axis = np.array([tip[0] - base[0], base[1] - tip[1]])
    span = np.linalg.norm(axis)
    along, across = axis / span, np.array([axis[1], -axis[0]]) / span
    local = np.stack([fx.ravel() - base[0], base[1] - fy.ravel()], 1) * length / span
    x, y = local @ across, local @ along
    z = PHOTO['cup'] * np.abs(x) - curl * y * y / length
    faces = grid_faces(size, size)[:, ::-1]
    return Bit(np.stack([x, y, z], 1), faces, np.ones((size * size, 3)) * tint, kind, np.stack([fx.ravel(), 1 - fy.ravel()], 1))


def tube(path: Array, radii: Array, colour: Array, sides: int = 6) -> Bit:
    tangent = np.gradient(path, axis=0)
    right, along, toward = frame(tangent, np.broadcast_to(np.array([0.13, 0.05, 1.0]), tangent.shape))
    angle = np.linspace(0, 2 * pi, sides + 1)
    ring = np.cos(angle)[None, :, None] * right[:, None] + np.sin(angle)[None, :, None] * toward[:, None]
    points = path[:, None] + ring * radii[:, None, None]
    tones = np.broadcast_to(colour if colour.ndim == 2 else colour[None], (len(path), 3))
    return Bit(points.reshape(-1, 3), grid_faces(len(path), sides + 1)[:, ::-1], np.repeat(tones, sides + 1, 0))


def wander(length: float, lean: float, bow: float, rng: np.random.Generator, count: int = 14) -> Array:
    t = np.linspace(0, 1, count)
    side = lean * t + bow * t * t + 0.012 * np.sin(t * rng.uniform(5, 9) + rng.uniform(0, 6))
    depth = 0.02 * np.sin(t * rng.uniform(3, 6) + rng.uniform(0, 6))
    path = np.stack([side * length, t * length, depth * length], 1)
    return path - path[0]


def along_path(path: Array, t: float) -> tuple[Array, Array]:
    at = t * (len(path) - 1)
    low = min(int(at), len(path) - 2)
    return path[low] + (path[low + 1] - path[low]) * (at - low), path[low + 1] - path[low]


def turn(direction: Array, angle: float) -> Array:
    x, y, z = direction / max(np.linalg.norm(direction), 1e-9)
    return np.array([x * cos(angle) + y * sin(angle), -x * sin(angle) + y * cos(angle), z])


def tilt(rng: np.random.Generator, amount: float) -> Array:
    return np.array([rng.normal(0, amount), rng.normal(0, amount), 1.0])


def blade(length: float, width: float, shape: tuple[float, float], colours: tuple[Array, Array, Array], rng: np.random.Generator,
          droop: float = 0.4, fold: float = 0.35, veins: int = 7, ripple: float = 0.0, rows: int = 34, columns: int = 13) -> Bit:
    base, rib, tip = colours
    v, s = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, columns), indexing='ij')
    peak = shape[0] / (shape[0] + shape[1])
    profile = (np.maximum(v, 1e-5) ** shape[0] * np.maximum(1 - v, 1e-5) ** shape[1]) / (peak ** shape[0] * (1 - peak) ** shape[1])
    half = width / 2 * profile
    x, y = s * half, v * length
    vein = np.zeros_like(x)
    if veins:
        phase = (v * length - np.abs(x) * 1.1) / length * veins
        vein = np.exp(-((phase - np.round(phase)) / 0.10) ** 2) * (np.abs(s) < 0.94)
    middle = np.exp(-(x / (width * 0.035 + 1e-6)) ** 2)
    wave = ripple * width * np.sin(v * rng.uniform(14, 22) + rng.uniform(0, 6)) * np.abs(s) ** 1.5 * np.sign(s)
    z = fold * np.abs(x) - vein * width * 0.012 + middle * width * 0.02 + wave
    angle = droop * v
    points = np.stack([x, (np.sin(angle) / max(abs(droop), 1e-3) if abs(droop) > 1e-3 else v) * length + z * np.sin(angle),
                       z * np.cos(angle) - ((1 - np.cos(angle)) / droop if abs(droop) > 1e-3 else 0 * v) * length], -1).reshape(-1, 3)
    grain = value_noise(np.stack([x.ravel(), y.ravel()], 1), 22 / length, int(rng.integers(1, 9999)))
    tint = blend(np.broadcast_to(base, (rows * columns, 3)), np.broadcast_to(tip, (rows * columns, 3)), (smoothstep(0.55, 1.0, v) * 0.5).ravel())
    tint = tint * (1 + 0.16 * grain[:, None])
    tint = blend(tint, np.broadcast_to(rib, tint.shape), np.clip(middle * 0.75 + vein * 0.34, 0, 1).ravel())
    return Bit(points, grid_faces(rows, columns), np.clip(tint, 0, 1))


def segment_distance(points: Array, start: Array, end: Array) -> tuple[Array, Array]:
    axis = end - start
    t = np.clip(((points - start) @ axis) / max(axis @ axis, 1e-12), 0, 1)
    return np.linalg.norm(points - start - t[:, None] * axis, axis=1), t


def vine_leaf(kind: str, rng: np.random.Generator, stalk: bool = True) -> list[Bit]:
    size = VINE_LEAF['width'] * 0.62
    theta = np.linspace(-pi, pi, VINE_LEAF['spokes'])
    lobes = [(radians(a + rng.normal(0, 4)), reach * rng.uniform(0.93, 1.06), sharp) for a, reach, sharp in VINE_LEAF['lobes']]
    outline = np.zeros_like(theta)
    for angle, reach, sharp in lobes:
        delta = np.abs((theta - angle + pi) % (2 * pi) - pi)
        outline += (reach * np.maximum(np.cos(np.minimum(delta * sharp, pi / 2)), 0) ** 0.75 * (1 + VINE_LEAF['point'] * np.exp(-(delta / 0.10) ** 2))) ** VINE_LEAF['union']
    outline = outline ** (1 / VINE_LEAF['union'])
    outline = np.maximum(outline, 0.10)
    teeth = theta / (2 * pi) * VINE_LEAF['teeth'] + 0.55 * np.sin(theta * 5 + rng.uniform(0, 6)) + 0.3 * np.sin(theta * 11 + rng.uniform(0, 6))
    saw = np.abs((teeth % 1.0) - 0.5) * 2
    outline = outline * (1 - VINE_LEAF['tooth'] * saw * (0.6 + 0.5 * np.sin(theta * 3 + 1.0) ** 2)) * size
    ring = np.linspace(0, 1, VINE_LEAF['rings']) ** 0.8
    x = (ring[:, None] * outline[None] * np.sin(theta)[None]).ravel()
    y = (ring[:, None] * outline[None] * np.cos(theta)[None]).ravel()
    flat = np.stack([x, y], 1)
    near = np.full(len(flat), 1.0)
    strength = np.zeros(len(flat))
    for angle, reach, _ in lobes:
        tip = np.array([sin(angle), cos(angle)]) * reach * size * 0.97
        distance, t = segment_distance(flat, np.zeros(2), tip)
        thick = 0.0012 * (1 - 0.72 * t)
        strength = np.maximum(strength, np.exp(-(distance / thick) ** 2))
        near = np.minimum(near, distance)
        for step, at in enumerate(VINE_LEAF['veins']):
            for side in (-1, 1):
                start = tip * (at + 0.035 * side)
                heading = angle + side * radians(VINE_LEAF['vein_angle'])
                span = size * reach * (0.52 - 0.40 * at)
                end = start + np.array([sin(heading), cos(heading)]) * span
                bowed = flat + (tip / reach * 0.10) * np.sin(np.clip((flat - start) @ (end - start) / span ** 2, 0, 1) * pi)[:, None]
                distance, t = segment_distance(bowed, start, end)
                thick = 0.00062 * (1 - 0.7 * t)
                strength = np.maximum(strength, 0.75 * np.exp(-(distance / thick) ** 2))
                near = np.minimum(near, distance)
    fine = value_noise(flat, 260, int(rng.integers(1, 9999)))
    wide = value_noise(flat, 34, int(rng.integers(1, 9999)))
    radius = np.hypot(x, y)
    z = np.minimum(near, 0.006) / 0.006 * VINE_LEAF['quilt'] - strength * VINE_LEAF['groove']
    z = z - VINE_LEAF['cup'] * radius ** 2 / size * 0.35 + 0.0035 * wide + 0.004 * np.cos(np.arctan2(x, y) * 5) * (radius / size) ** 2
    base = tone(VINE_LEAF['tones'][kind], rng, 0.05)
    colour = np.broadcast_to(base, (len(flat), 3)) * (1 + 0.10 * fine + 0.14 * wide)[:, None]
    colour = colour * (0.90 + 0.16 * np.minimum(near, 0.006) / 0.006)[:, None]
    rim = np.repeat(ring, len(theta))
    colour = blend(colour, np.broadcast_to(to_linear(VINE_LEAF['rim_tone']), colour.shape), smoothstep(0.82, 1.0, rim) * 0.45)
    colour = blend(colour, np.broadcast_to(to_linear(VINE_LEAF['vein_tone']), colour.shape), np.clip(strength * 0.50, 0, 1))
    faces = grid_faces(len(ring), len(theta))[:, ::-1]
    lift = VINE_LEAF['petiole'] if stalk else 0.0
    bits = [Bit(np.stack([x, y + lift, z], 1), faces, np.clip(colour, 0, 1))]
    if stalk:
        t = np.linspace(0, 1, 8)
        path = np.stack([0.004 * np.sin(t * pi), t * lift, -0.003 + 0 * t], 1)
        bits.append(tube(path, np.full(8, 0.0013), tone(VINE_LEAF['stalk'], rng)))
    return bits


def tagged(bits: list[Bit], origin: Array, direction: Array, facing: Array, scale: float = 1.0) -> list[Bit]:
    return [place(bit, origin, direction, facing, scale) for bit in bits]


def vine_shoot(rng: np.random.Generator, count: int, length: float, scale: tuple[float, float]) -> list[Bit]:
    path = wander(length, rng.normal(0, 0.12), rng.normal(0, 0.25), rng)
    bits = [tube(path, np.linspace(0.0026, 0.0010, len(path)), tone((150, 158, 74), rng))]
    kinds = ['mature', 'mature', 'bright', 'young']
    for i in range(count):
        t = 0.06 + 0.92 * i / max(count - 1, 1)
        spot, heading = along_path(path, t)
        side = 1 if i % 2 else -1
        kind = kinds[min(int(t * 3.2 + rng.uniform(0, 1)), 3)]
        size = scale[0] + (scale[1] - scale[0]) * t
        bits += tagged(vine_leaf(kind, rng), spot, turn(heading, side * radians(rng.uniform(38, 84))),
                       tilt(rng, 0.42), size * rng.uniform(0.85, 1.1))
    return bits


def bract_cluster(rng: np.random.Generator, size: float) -> list[Bit]:
    bits: list[Bit] = []
    base = tone(BRACT['tones'][int(rng.integers(len(BRACT['tones'])))], rng, 0.10)
    start = rng.uniform(0, 2 * pi)
    for i in range(3):
        angle = start + i * 2 * pi / 3 + rng.normal(0, 0.14)
        leaf = blade(size, size * rng.uniform(0.72, 0.86), (0.42, 0.62), (base, to_linear(BRACT['vein']), to_linear(BRACT['tip'])),
                     rng, droop=rng.uniform(-0.9, -0.2), fold=0.18, veins=6, ripple=0.05, rows=30, columns=17)
        bits.append(place(leaf, np.zeros(3), np.array([sin(angle), cos(angle), 0.35]), np.array([-sin(angle) * 0.6, -cos(angle) * 0.6, 1.0])))
    for i in range(3):
        angle = start + (i + 0.5) * 2 * pi / 3
        t = np.linspace(0, 1, 5)
        path = np.stack([sin(angle) * 0.003 * t, cos(angle) * 0.003 * t, 0.004 + 0.014 * t], 1)
        bits.append(tube(path, np.array([0.0010, 0.0010, 0.0011, 0.0022, 0.0030]), to_linear(BRACT['flower'])))
    return bits


def green_leaf(rng: np.random.Generator, length: float) -> Bit:
    base = tone((74, 104, 42), rng)
    return blade(length, length * 0.58, (0.48, 0.80), (base, to_linear((138, 160, 86)), base * 1.25), rng,
                 droop=rng.uniform(0.2, 0.9), fold=0.25, veins=6, rows=24, columns=11)


def bougain_spray(rng: np.random.Generator, length: float, blossoms: int, leaves: int) -> list[Bit]:
    path = wander(length, rng.normal(0, 0.10), rng.normal(0, 0.22), rng)
    bits = [tube(path, np.linspace(0.0030, 0.0012, len(path)), tone((112, 92, 60), rng))]
    for i in range(leaves):
        spot, heading = along_path(path, rng.uniform(0.02, 0.98))
        bits.append(place(green_leaf(rng, rng.uniform(0.034, 0.060)), spot + np.array([0, 0, -0.008]),
                          turn(heading, rng.choice([-1, 1]) * radians(rng.uniform(35, 95))), tilt(rng, 0.5)))
    for i in range(blossoms):
        t = 0.08 + 0.94 * rng.random() ** 0.75
        spot, heading = along_path(path, min(t, 1.0))
        side = turn(heading, rng.choice([-1, 1]) * radians(rng.uniform(20, 100)))
        reach = rng.uniform(0.008, 0.058) * (1.15 - 0.5 * t)
        spot = spot + side * reach + np.array([0, 0, rng.uniform(0.0, 0.03)])
        bits += tagged(bract_cluster(rng, rng.uniform(0.026, 0.037)), spot, side, tilt(rng, 0.55))
    return bits


def shoot_leaves(path: Array, count: int, kind: str, choice: list[int], angle: tuple[float, float], gain: float,
                 rng: np.random.Generator) -> list[Bit]:
    bits: list[Bit] = []
    for i in range(count):
        t = (i + rng.uniform(0.2, 0.8)) / count
        spot, heading = along_path(path, 0.12 + 0.88 * t)
        side = 1 if i % 2 else -1
        spread = radians(rng.uniform(*angle)) * (1.0 - 0.55 * t ** 3)
        leaf = photo_leaf(kind, int(rng.choice(choice)), rng.uniform(0.0, 0.7), varied(rng, 0.35 + 0.6 * t))
        bits.append(place(leaf, spot + np.array([0, 0, rng.uniform(-0.006, 0.01)]), turn(heading, side * spread), tilt(rng, 0.42),
                          gain * rng.uniform(0.8, 1.2)))
    return bits


def forked(length: float, forks: int, rng: np.random.Generator, stem: tuple[int, int, int], radius: float,
           spread: tuple[float, float] = (24, 52)) -> tuple[list[Bit], list[Array]]:
    main = wander(length, rng.normal(0, 0.12), rng.normal(0, 0.2), rng)
    paths = [main]
    bits = [tube(main, np.linspace(radius, radius * 0.4, len(main)), tone(stem, rng))]
    for i in range(forks):
        t = 0.10 + 0.62 * (i + rng.uniform(0.1, 0.9)) / forks
        spot, heading = along_path(main, t)
        side = 1 if i % 2 else -1
        way = turn(heading, side * radians(rng.uniform(*spread)))
        reach = length * (0.80 - 0.62 * t) * rng.uniform(0.8, 1.1)
        limb = wander(reach, rng.normal(0, 0.12), side * -0.2, rng, 9)
        right, along, toward = frame(way, np.array([0.0, 0.0, 1.0]))
        limb = spot + limb[:, :1] * right + limb[:, 1:2] * along + limb[:, 2:3] * toward
        paths.append(limb)
        bits.append(tube(limb, np.linspace(radius * 0.6, radius * 0.3, len(limb)), tone(stem, rng)))
    return bits, paths


def scrub_sprig(rng: np.random.Generator, length: float, forks: int, leaves: int) -> list[Bit]:
    bits, paths = forked(length, forks, rng, SHRUB_STEM, 0.0024)
    spans = np.array([np.linalg.norm(path[-1] - path[0]) for path in paths])
    for path, share in zip(paths, spans / spans.sum()):
        bits += shoot_leaves(path, max(int(leaves * share), 5), 'searsia', [1, 1, 2, 3, 4, 5], (24, 92), SCRUB_LEAF, rng)
        for index in range(5):
            leaf = photo_leaf('searsia', int(rng.choice([0, 1, 3, 5])), 0.3, varied(rng, 1.0))
            bits.append(place(leaf, path[-2], turn(path[-1] - path[-2], radians((index - 2) * 34 + rng.normal(0, 10))), tilt(rng, 0.4), SCRUB_LEAF * rng.uniform(0.8, 1.15)))
    return bits


def heath_sprig(rng: np.random.Generator, length: float, forks: int, tufts: int) -> list[Bit]:
    bits, paths = forked(length, forks, rng, (112, 84, 58), 0.0016, (16, 38))
    spans = np.array([np.linalg.norm(path[-1] - path[0]) for path in paths])
    for path, share in zip(paths, spans / spans.sum()):
        bits += shoot_leaves(path, max(int(tufts * share), 4), 'rooibos', [0, 1, 2, 3], (6, 40), 1.0, rng)
        bits += tagged([photo_leaf('rooibos', 2, 0.1)], path[-1] - (path[-1] - path[-2]), path[-1] - path[-2], tilt(rng, 0.3))
    return bits


def olive_sprig(rng: np.random.Generator, length: float, pairs: int, forks: int) -> list[Bit]:
    bits, paths = forked(length, forks, rng, OLIVE['stem'], 0.0020, (22, 44))
    for order, path in enumerate(paths):
        amount = pairs if order == 0 else int(pairs * 0.62)
        for i in range(amount):
            t = 0.06 + 0.92 * i / amount
            spot, heading = along_path(path, t)
            for side in (-1, 1):
                under = rng.random() < 0.34
                base = tone(OLIVE['under'] if under else OLIVE['top'], rng, 0.14)
                span = rng.uniform(0.045, 0.072) * (1 - 0.35 * t ** 2)
                leaf = blade(span, span * rng.uniform(0.17, 0.23), (0.55, 0.62), (base, to_linear(OLIVE['rib']), base * 1.12), rng,
                             droop=rng.uniform(-0.3, 0.6), fold=0.3, veins=0, rows=20, columns=7)
                bits.append(place(leaf, spot, turn(heading, side * radians(rng.uniform(24, 62) * (1 - 0.4 * t))), tilt(rng, 0.55)))
    return bits


def needle_tuft(path: Array, count: int, length: float, rng: np.random.Generator) -> list[Bit]:
    bits = [tube(path, np.linspace(0.0042, 0.0026, len(path)), tone(PINE['stem'], rng))]
    for i in range(count):
        t = rng.random() ** 0.62
        spot, heading = along_path(path, t)
        heading = heading / np.linalg.norm(heading)
        spin = rng.uniform(0, 2 * pi)
        spread = radians(rng.uniform(22, 78) * (1.12 - 0.62 * t))
        right, along, toward = frame(heading, np.array([0.0, 0.0, 1.0]))
        way = along * cos(spread) + (right * cos(spin) + toward * sin(spin)) * sin(spread)
        reach = length * rng.uniform(0.72, 1.08)
        s = np.linspace(0, 1, 6)[:, None]
        curve = spot + way * s * reach + along * s * s * reach * 0.14 + np.array([0, 0.03, 0]) * s * s * reach
        shade = rng.random()
        base = tone(PINE['dead'] if shade > 0.975 else PINE['light'] if shade > 0.70 else PINE['needle'], rng, 0.16)
        tones = blend(np.broadcast_to(base * 0.82, (6, 3)), np.broadcast_to(base * 1.18, (6, 3)), s[:, 0])
        bits.append(tube(curve, np.array([1.0, 1.0, 1.0, 0.95, 0.8, 0.35]) * 0.00115, tones, 3))
    return bits


def pine_branch(rng: np.random.Generator, length: float, forks: int, needles: int, reach: float) -> list[Bit]:
    bits, paths = forked(length, forks, rng, PINE['stem'], 0.0052, (26, 50))
    for path in paths:
        tail = path[len(path) // 3:]
        bits += needle_tuft(tail, needles, reach, rng)
    return bits


def cypress_spray(rng: np.random.Generator, length: float, limbs: int) -> list[Bit]:
    main = wander(length, rng.normal(0, 0.06), rng.normal(0, 0.12), rng, 18)
    bits = [tube(main, np.linspace(0.0022, 0.0011, 18), tone(CYPRESS['stem'], rng))]
    for i in range(limbs):
        t = (i + 0.5) / limbs
        spot, heading = along_path(main, 0.03 + 0.95 * t)
        side = 1 if i % 2 else -1
        span = length * (0.36 * (1 - t) ** 0.7 + 0.07) * rng.uniform(0.75, 1.15)
        way = turn(heading, side * radians(rng.uniform(20, 38)))
        depth = rng.uniform(-0.45, 0.45)
        s = np.linspace(0, 1, 10)[:, None]
        limb = spot + unit3(way + np.array([0, 0, depth])) * s * span + unit3(heading) * s * s * span * 0.24
        base = tone(CYPRESS['deep'], rng, 0.18)
        bits.append(tube(limb, np.linspace(0.0014, 0.0010, 10), base))
        twigs = max(int(span / 0.0030), 7)
        for k in range(twigs):
            u = (k + 0.5) / twigs
            start, toward = along_path(limb, u)
            flip = 1 if k % 2 else -1
            reach = span * (0.30 * (1 - u) ** 0.8 + 0.09) * rng.uniform(0.7, 1.2)
            course = unit3(turn(toward, flip * radians(rng.uniform(16, 38))) + np.array([0, 0, rng.uniform(-0.7, 0.7)]))
            q = np.linspace(0, 1, 9)
            line = start + course * q[:, None] * reach + unit3(toward) * (q * q)[:, None] * reach * 0.2
            beads = 0.00142 * (1 + 0.32 * np.sin(q * reach / 0.0009)) * (1 - 0.40 * q ** 3)
            hue = blend(np.broadcast_to(base, (9, 3)), np.broadcast_to(tone(CYPRESS['light'], rng, 0.12), (9, 3)), 0.15 + 0.75 * q ** 1.6)
            if rng.random() < 0.012:
                hue = np.broadcast_to(tone(CYPRESS['dead'], rng), (9, 3))
            bits.append(tube(line, beads, hue, 4))
    return bits


def unit3(vector: Array) -> Array:
    return vector / max(float(np.linalg.norm(vector)), 1e-9)


def agave_leaf(rng: np.random.Generator, length: float, width: float, dry: bool) -> list[Bit]:
    rows, columns = 260, 61
    v, s = np.meshgrid(np.linspace(0, 1, rows), np.linspace(-1, 1, columns), indexing='ij')
    half = width / 2 * (0.62 + 0.38 * smoothstep(0.0, 0.42, v)) * np.maximum(1 - v ** 3.4, 0.0) ** 0.80
    half = np.maximum(half, width * 0.012)
    spine = v * 26 + 0.3 * np.sin(v * 21)
    tooth = np.maximum(1 - np.abs((spine % 1.0) - 0.5) * 7, 0) * (v > 0.05) * (v < 0.94)
    edge = smoothstep(0.86, 1.0, np.abs(s))
    x = s * half + np.sign(s) * edge * tooth * width * 0.050
    y = v * length
    z = 0.10 * width * (s * s) - 0.02 * width * tooth * edge
    flat = np.stack([x.ravel(), y.ravel()], 1)
    seed = int(rng.integers(1, 9999))
    cloud = value_noise(flat * np.array([1.0, 0.28]), 26, seed).reshape(v.shape)
    streak = value_noise(flat * np.array([1.0, 0.03]), 190, seed + 3).reshape(v.shape)
    speck = value_noise(flat, 120, seed + 5).reshape(v.shape)
    if dry:
        colour = blend(np.broadcast_to(to_linear(AGAVE['dry']), v.shape + (3,)), np.broadcast_to(to_linear(AGAVE['dry_dark']), v.shape + (3,)),
                       np.clip(0.35 + 0.8 * streak + 0.3 * cloud, 0, 1))
        z = z + 0.05 * width * streak
    else:
        colour = blend(np.broadcast_to(to_linear(AGAVE['body']), v.shape + (3,)), np.broadcast_to(to_linear(AGAVE['bloom']), v.shape + (3,)),
                       np.clip(0.45 + 0.75 * cloud + 0.25 * streak, 0, 1))
        print_line = np.exp(-((np.abs(s) - 0.52 - 0.10 * np.sin(v * 7)) / 0.05) ** 2) * smoothstep(0.12, 0.3, v) * (1 - smoothstep(0.6, 0.86, v))
        colour = colour * (1 - 0.20 * print_line + 0.05 * speck)[..., None]
        colour = blend(colour, np.broadcast_to(to_linear((178, 178, 128)), colour.shape), (1 - smoothstep(0.0, 0.16, v)) * 0.7)
        margin = smoothstep(0.73, 0.80, np.abs(s) + 0.03 * streak)
        colour = blend(colour, np.broadcast_to(to_linear(AGAVE['edge']), colour.shape), margin * 0.9)
    colour = blend(colour, np.broadcast_to(to_linear(AGAVE['spine']), colour.shape), np.clip(edge * tooth * 1.3 + smoothstep(0.955, 0.985, v), 0, 1))
    return [Bit(np.stack([x, y, z], -1).reshape(-1, 3), grid_faces(rows, columns), np.clip(colour, 0, 1).reshape(-1, 3))]


def grass_bunch(rng: np.random.Generator, length: float, width: float, blades: int, green: float, heads: int) -> list[Bit]:
    bits: list[Bit] = []
    root, straw, gold, leaf = (to_linear(GRASS[key]) for key in ('root', 'straw', 'gold', 'green'))
    for i in range(blades + heads):
        head = i >= blades
        reach = length * (rng.uniform(0.80, 0.96) if head else rng.uniform(0.38, 0.92))
        lean = rng.normal(0, 0.55) * width / length
        s = np.linspace(0, 1, 16)
        start = rng.normal(0, 0.10) * width
        arc = lean * s + np.sign(lean) * abs(rng.normal(0, 0.45)) * width / length * s ** 2.6
        path = np.stack([np.tanh((start + arc * reach) / (width * 0.5)) * width * 0.5, s * reach * (1 - 0.10 * s * s), rng.normal(0, 0.01) + 0.03 * s * rng.normal(0, 1)], 1)
        body = leaf if rng.random() < green else (straw if rng.random() < 0.6 else gold)
        body = body * (1 + rng.normal(0, 0.15))
        hue = blend(np.broadcast_to(root * 0.8, (16, 3)), np.broadcast_to(body, (16, 3)), smoothstep(0.02, 0.25, s))
        hue = blend(hue, np.broadcast_to(straw * 1.05, (16, 3)), smoothstep(0.55, 1.0, s) * 0.8)
        girth = rng.uniform(0.0011, 0.0021) if not head else 0.0008
        taper = np.minimum(1, (1 - s) * 2.2 + 0.12) * girth
        right, _, _ = frame(np.gradient(path, axis=0), np.broadcast_to(tilt(rng, 0.7), path.shape))
        edge = np.stack([path - right * taper[:, None], path + np.array([0, 0, -0.35]) * taper[:, None], path + right * taper[:, None]], 1)
        shaded = np.repeat(np.clip(hue, 0, 1), 3, 0)
        shaded[1::3] *= 0.86
        bits.append(Bit(edge.reshape(-1, 3), grid_faces(16, 3), shaded))
        if head:
            for k in range(int(rng.integers(16, 26))):
                t = 0.70 + 0.30 * k / 26
                spot, heading = along_path(path, min(t, 1.0))
                grain = blade(rng.uniform(0.009, 0.016), 0.0032, (0.4, 0.8), (tone(GRASS['seed'], rng), to_linear(GRASS['gold']), straw), rng,
                              veins=0, rows=8, columns=5, fold=0.5)
                way = turn(heading, rng.choice([-1, 1]) * radians(rng.uniform(12, 48)))
                bits.append(place(grain, spot + way * 0.003, way + np.array([0, -0.35, 0]), tilt(rng, 0.4)))
    return bits


def radiate(rng: np.random.Generator, index: int, count: int, low: float, high: float) -> tuple[Array, Array]:
    share = (index + rng.random()) / count
    turn_by = index * 2.39996 + rng.normal(0, 0.25)
    rise = radians(low + (high - low) * share ** 1.2 + rng.normal(0, 7))
    out = np.array([cos(turn_by), sin(turn_by), 0.0])
    way = out * cos(rise) + np.array([0, 0, sin(rise)])
    return way, np.array([0, 0, 1.0]) - out * sin(rise) * 0.6 + rng.normal(0, 0.22, 3)


def buds(rng: np.random.Generator, count: int, radius: float, dome: float) -> list[tuple[Array, Array]]:
    spots: list[tuple[Array, Array]] = []
    for index in range(count):
        away = radius * np.sqrt((index + 0.3) / count)
        angle = index * 2.39996 + rng.normal(0, 0.3)
        spot = np.array([cos(angle) * away, sin(angle) * away, dome * (1 - (away / radius) ** 2) + rng.normal(0, 0.006)])
        spots.append((spot, unit3(np.array([cos(angle) * away * 4.5, sin(angle) * away * 4.5, 1.0]))))
    return spots


def lean_to(way: Array, axis: Array) -> Array:
    right, up, toward = frame(np.array([0.0, 1.0, 0.0]) + axis * 0.001, axis)
    return right * way[0] + up * way[1] + toward * way[2]


def photo_top(rng: np.random.Generator, kind: str, choice: list[int], shoots: int, each: int, radius: float, gain: float, rise: tuple[float, float]) -> list[Bit]:
    bits: list[Bit] = []
    for spot, axis in buds(rng, shoots, radius, radius * 0.5):
        for index in range(each):
            way, facing = radiate(rng, index, each, *rise)
            leaf = photo_leaf(kind, int(rng.choice(choice)), rng.uniform(0.0, 0.7), varied(rng, 0.40 + 0.6 * index / each))
            bits.append(place(leaf, spot + axis * 0.02 * index / each, lean_to(way, axis), lean_to(facing, axis), gain * rng.uniform(0.75, 1.15) * (1.1 - 0.35 * index / each)))
    return bits


def pine_top(rng: np.random.Generator, shoots: int, needles: int, reach: float, radius: float) -> list[Bit]:
    bits: list[Bit] = []
    for spot, axis in buds(rng, shoots, radius, radius * 0.45):
        for index in range(needles):
            way, _ = radiate(rng, index, needles, 8, 84)
            way = lean_to(way, axis)
            shade = rng.random()
            base = tone(PINE['dead'] if shade > 0.985 else PINE['light'] if shade > 0.66 else PINE['needle'], rng, 0.16)
            s = np.linspace(0, 1, 5)[:, None]
            curve = spot + axis * 0.05 * index / needles + way * s * reach * rng.uniform(0.72, 1.08) + axis * s * s * reach * 0.12
            tones = blend(np.broadcast_to(base * 0.7, (5, 3)), np.broadcast_to(base * 1.2, (5, 3)), s[:, 0])
            bits.append(tube(curve, np.array([1.0, 1.0, 1.0, 0.85, 0.35]) * 0.00125, tones, 3))
    return bits


def bougain_top(rng: np.random.Generator, blossoms: int, greens: int, radius: float) -> list[Bit]:
    bits: list[Bit] = []
    for spot, axis in buds(rng, greens, radius * 1.1, radius * 0.25):
        way, facing = radiate(rng, int(rng.integers(20)), 20, 5, 40)
        bits.append(place(green_leaf(rng, rng.uniform(0.036, 0.058)), spot - axis * 0.02, lean_to(way, axis), lean_to(facing, axis)))
    for spot, axis in buds(rng, blossoms, radius, radius * 0.45):
        spin = rng.uniform(0, 2 * pi)
        bits += tagged(bract_cluster(rng, rng.uniform(0.027, 0.038)), spot, np.array([cos(spin), sin(spin), 0.0]), axis + rng.normal(0, 0.40, 3))
    return bits


def clump(rng: np.random.Generator, maker: Callable[[np.random.Generator], list[Bit]], count: int, width: float, height: float, upright: float) -> list[Bit]:
    bits: list[Bit] = []
    for index in range(count):
        away = np.sqrt((index + 0.3) / count)
        angle = index * 2.39996 + rng.normal(0, 0.3)
        radial = np.array([cos(angle) * away, sin(angle) * away, 0.0])
        spot = radial * np.array([width / 2, height / 2, 0]) + np.array([0, 0, 0.35 * width * (1 - away ** 2) + rng.normal(0, 0.02)])
        direction = unit3(radial * (1 - upright) + np.array([0, upright + 0.15, 0.0]) + rng.normal(0, 0.18, 3))
        bits += tagged(maker(rng), spot, direction, np.array([0, 0, 1.0]) + radial * 0.4 + rng.normal(0, 0.28, 3))
    return bits
