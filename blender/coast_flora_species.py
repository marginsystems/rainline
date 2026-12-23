from collections.abc import Callable
from dataclasses import dataclass
from math import cos, pi, sin

import numpy as np

from coast_flora_atlas import ATLAS
from coast_flora_core import Array, Level, Part, grid_faces, join, split_quads, surface_normals, unit, value_noise
from coast_flora_grow import Cells, Lobe, Outward, Picks, Tree, cards, colonise, in_lobes, limbs, lobe_outward, relax, rosettes, sprout, sweep

THIN = {'growth': 0.38, 'sink': 0.85, 'inset': 0.28, 'loose': {'mid': 0.45, 'far': 0.45, 'speck': 0.6}, 'spread': (0.62, 1.22)}
BUDGET = {'mid': 2500, 'far': 600, 'speck': 90}
LEAN = {'umbrella': {'mid': 6000, 'far': 1600, 'speck': 200}, 'vine': {'mid': 1500}, 'scrub': {'mid': 1500}}
LONGEST = {'scrub': 0.55, 'cypress': 1.3, 'vine': 0.3, 'bougain': 0.7, 'olive': 1.0}
SCRUB = {
    'width': [1.95, 1.45], 'height': [1.30, 0.92], 'lobes': [9, 8], 'goals': [560, 480], 'sprigs': [1330, 1500], 'scale': [(0.62, 1.05), (0.62, 0.98)],
    'tops': [430, 330], 'top_scale': [(0.95, 1.50), (0.80, 1.25)], 'push': [0.15, 0.11], 'step': 0.075, 'reach': 0.6, 'kill': 0.12, 'twig': 0.0030, 'thinnest': 0.0074, 'whips': [44, 30], 'family': ['scrub', 'heath'],
}
VINE = {
    'leaves': [560, 520], 'canes': [16, 15], 'post': (0.10, 0.045, 1.60), 'post_radius': 0.036, 'wires': [0.74, 1.26],
    'wire_radius': 0.003, 'wire_half': 0.62, 'head': 0.66, 'trunk_radius': 0.036, 'arm': 0.40, 'leaf_scale': (0.90, 1.40),
    'stations': [0.0, 0.20, 1.0], 'fold': 0.24, 'petiole': 0.07, 'hang': (0.05, 1.25), 'shoots': 26,
}
BOUGAIN = {
    'width': [3.15, 2.45], 'depth': [1.5, 1.25], 'height': [1.45, 1.15], 'drop': [0.0, 0.80], 'edge': 0.50, 'goals': [900, 700],
    'sprays': 1330, 'bracts': 760, 'greens': 400, 'scale': (0.50, 0.84), 'tops': 760, 'top_scale': (0.76, 1.24), 'whips': [46, 34], 'step': 0.075, 'reach': 0.8, 'kill': 0.13,
    'twig': 0.0026, 'thinnest': 0.0052,
}
AGAVE = {
    'leaves': [30, 28], 'dry': [4, 3], 'length': [1.12, 0.90], 'width': [1.34, 1.26], 'spread': [1.40, 1.18], 'thick': 0.030,
    'trough': 0.34, 'crown': 0.18, 'heart': 0.075,
}
AGAVE_STEPS: dict[str, tuple[int, tuple[int, ...], float, int]] = {'near': (7, (5, 3), 1.0, 1), 'mid': (4, (3, 3), 1.0, 1), 'far': (3, (3,), 1.05, 1), 'speck': (2, (2,), 1.45, 2)}
UMBRELLA = {
    'height': [10.8, 9.4], 'radius': [5.0, 4.3], 'fork': [0.46, 0.40], 'lean': [0.7, -0.9], 'lobes': [24, 20], 'goals': [1150, 960], 'clumps': 3000,
    'scale': (0.85, 1.40), 'tops': 1060, 'top_scale': (1.0, 1.75), 'step': 0.27, 'reach': 6.0, 'kill': 0.50, 'twig': 0.0130, 'thinnest': 0.022, 'thick': (0.66, 0.40), 'dome': 1.75, 'trunk': [0.235, 0.21],
}
CYPRESS = {'height': [9.1, 7.4], 'radius': [0.74, 0.62], 'sprays': 3900, 'scale': (1.25, 2.05), 'trunk': 0.13, 'inner': 0.24, 'boughs': 34}
OLIVE = {
    'height': [4.7, 4.1], 'radius': [2.15, 1.85], 'fork': [1.05, 0.85], 'lobes': [9, 8], 'goals': [780, 680], 'sprigs': 3700, 'scale': (0.82, 1.26),
    'step': 0.13, 'reach': 2.4, 'kill': 0.23, 'twig': 0.0060, 'thinnest': 0.0125, 'trunk': [0.23, 0.20], 'twist': 2.3,
}


GRASS = {
    'tall': [0.68, 0.88, 0.54], 'width': [0.30, 0.34, 0.38], 'mixes': [[0.5, 0.2, 0.3], [0.3, 0.1, 0.6], [0.4, 0.5, 0.1]], 'splay': 0.62, 'uneven': (0.60, 1.10),
}
GRASS_STEPS: dict[str, tuple[int, int, list[str], float]] = {
    'near': (170, 2, ['grass-0', 'grass-1', 'grass-2'], 0.70), 'mid': (128, 1, ['grass-0', 'grass-1', 'grass-2'], 0.70), 'far': (40, 1, ['grass-mass-0'], 0.55), 'speck': (12, 1, ['grass-mass-0'], 0.42),
}


@dataclass
class Mass:
    family: str
    size: dict[str, float]
    sway: float


MASS = {
    'umbrella': Mass('pine-mass', {'mid': 0.66, 'far': 0.98, 'speck': 1.9}, 1.0),
    'cypress': Mass('cypress-mass', {'far': 1.25, 'speck': 2.4}, 0.12),
    'vine': Mass('vine-mass', {'far': 0.38, 'speck': 0.66}, 0.5),
    'bougain': Mass('bougain-mass', {'far': 0.62, 'speck': 1.2}, 0.6),
    'olive': Mass('olive-mass', {'far': 1.0, 'speck': 1.9}, 0.5),
    'scrub': Mass('scrub-mass', {'far': 0.46, 'speck': 0.85}, 0.6),
    'heath': Mass('heath-mass', {'far': 0.36, 'speck': 0.62}, 0.5),
}


def pick(cells: Cells, names: list[str], weights: list[float], placed: tuple[Array, Array, Array], scale: tuple[float, float], sway: Array,
         rng: np.random.Generator) -> Picks:
    share = np.array(weights, float)
    count = len(placed[0])
    size = scale[0] + (scale[1] - scale[0]) * rng.random(count)
    return Picks(names, rng.choice(len(names), count, p=share / share.sum()), placed[0], placed[1], placed[2], size, sway)


def merged(groups: list[Picks]) -> Picks:
    names = [name for picks in groups for name in picks.names]
    starts = np.cumsum([0, *[len(picks.names) for picks in groups]])
    choice = np.concatenate([picks.choice + start for picks, start in zip(groups, starts)])
    fields = [np.concatenate([getattr(picks, key) for picks in groups]) for key in ('origin', 'direction', 'facing', 'scale', 'sway')]
    return Picks(names, choice, *fields)


def spread_out(points: Array, count: int) -> Array:
    chosen = [int(np.argmax(points[:, 2]))]
    gap = np.linalg.norm(points - points[chosen[0]], axis=1)
    while len(chosen) < count:
        chosen.append(int(np.argmax(gap)))
        gap = np.minimum(gap, np.linalg.norm(points - points[chosen[-1]], axis=1))
    return np.sort(np.array(chosen))


def thinned(cells: Cells, picks: Picks, count: int, longest: float) -> Picks:
    total = len(picks.choice)
    if count >= total:
        return picks
    few = picks.subset(spread_out(picks.origin, count), 1.0)
    books = [cells.book[name] for name in few.names]
    tall = np.array([float(book['h']) * float(book['ratio']) for book in books])[few.choice]
    reach = np.array([(float(book['h']) - float(book['root'][1])) * float(book['ratio']) for book in books])[few.choice]
    before = few.scale
    few.scale = np.maximum(np.minimum(before * (total / count) ** THIN['growth'], longest / tall), before)
    few.origin = few.origin - unit(few.direction) * (reach * (few.scale - before) * THIN['sink'])[:, None]
    return few


def massed(cells: Cells, picks: Picks, count: int, mass: Mass, step: str, outward: Outward, rng: np.random.Generator) -> Picks:
    origin = picks.origin[spread_out(picks.origin, count)]
    away = outward(origin)
    size = mass.size[step] * rng.uniform(*THIN['spread'], count)
    names = cells.family(mass.family)
    cell = cells.book[names[0]]
    direction = np.array([0, 0, 1.0]) + rng.normal(0, mass.sway, (count, 3))
    facing = unit(away + rng.normal(0, THIN['loose'][step], (count, 3)))
    return Picks(names, rng.integers(0, len(names), count), origin - away * size[:, None] * THIN['inset'], direction, facing, size / (float(cell['h']) * float(cell['ratio'])), np.zeros(count))


@dataclass
class Growth:
    near: Level
    crowd: Picks
    outward: Outward
    wood: dict[str, Part]
    mass: str = ''


def bow(extent: float, power: float = 1.5, floor: float = 0.0) -> Callable[[Array], Array]:
    def sway(points: Array) -> Array:
        return np.clip((np.linalg.norm(points, axis=1) - floor) / (extent - floor), 0, 1) ** power * 0.88
    return sway


def base_stems(count: int, spread: float, height: float, reach: float, rng: np.random.Generator) -> list[Array]:
    stems: list[Array] = []
    for index in range(count):
        angle = index * 2.39996 + rng.normal(0, 0.3)
        out = np.array([cos(angle), sin(angle), 0.0])
        root = out * spread * rng.uniform(0.2, 1.0)
        lean = rng.uniform(0.25, 1.0) * reach
        stems.append(np.array([root + out * lean * t ** 1.2 + np.array([0, 0, height * t - 0.03 * (t == 0)]) for t in np.linspace(0, 1, 4)]))
    return stems


def shrub_lobes(width: float, height: float, count: int, rng: np.random.Generator, inset: float) -> list[Lobe]:
    lobes = [Lobe(np.array([0, 0, height * 0.52]), np.array([width * 0.31, width * 0.29, height * 0.48]) - inset)]
    for index in range(count - 1):
        angle = index * 2 * pi / (count - 1) + rng.normal(0, 0.35)
        away = width * rng.uniform(0.23, 0.33)
        size = width * rng.uniform(0.17, 0.25)
        tall = height * rng.uniform(0.24, 0.42)
        rest = tall * (0.80 if rng.random() < 0.6 else rng.uniform(1.0, 1.5))
        lobes.append(Lobe(np.array([cos(angle) * away, sin(angle) * away, rest]), np.array([size, size, tall]) - inset))
    return lobes


def crown_tops(cells: Cells, family: str, tree: Tree, count: int, scale: tuple[float, float], outward: Outward, sway: Callable[[Array], Array], rng: np.random.Generator,
               push: float, lift: float = 0.0) -> Picks:
    origin, _, _, _ = sprout(tree, count, outward, rng, 3, 0.4, 0.5, 0.2)
    away = outward(origin)
    origin = origin + away * push * rng.uniform(0.35, 1.0, (count, 1))
    facing = unit(away + np.array([0, 0, 0.22 + lift]) + rng.normal(0, 0.46, (count, 3)))
    names = cells.family(family)
    return pick(cells, names, [1] * len(names), (origin, rng.normal(size=(count, 3)), facing), scale, sway(origin), rng)


def vine_canes(variant: int, rng: np.random.Generator) -> tuple[list[Array], list[Array]]:
    head = np.array([rng.normal(0, 0.02), rng.normal(0, 0.02), VINE['head']])
    t = np.linspace(0, 1, 9)
    kink = np.stack([0.035 * np.sin(t * 7 + rng.uniform(0, 6)) * (t > 0) * (1 - t * 0.6), 0.030 * np.sin(t * 6 + rng.uniform(0, 6)) * (t > 0), 0 * t], 1)
    trunk = head * t[:, None] * np.array([1, 1, 1]) + kink - np.array([0, 0, 0.04]) * (t == 0)[:, None]
    wood = [trunk]
    for side in (-1, 1):
        s = np.linspace(0, 1, 7)
        lift = VINE['wires'][0] + 0.02 - trunk[-1][2]
        wood.append(trunk[-1] + np.stack([side * s * VINE['arm'] * rng.uniform(0.85, 1.1), 0.02 * np.sin(s * 8 + rng.uniform(0, 6)), lift * np.minimum(s * 2.4, 1) + 0.012 * np.sin(s * 11)], 1))
    canes: list[Array] = []
    count = VINE['canes'][variant]
    for index in range(count):
        along = (index + rng.uniform(0.15, 0.85)) / count * 2 - 1
        arm = wood[2] if along > 0 else wood[1]
        at = min(int(abs(along) * 6), 6)
        root = arm[at]
        hanging = index % 7 == 3
        length = rng.uniform(0.42, 0.60) if hanging else rng.uniform(0.70, 1.08)
        lean = np.array([along * 0.12 + rng.normal(0, 0.17), rng.normal(0, 0.36), 1.0])
        if hanging:
            lean = np.array([along * 0.4, rng.choice([-1.0, 1.0]) * rng.uniform(0.6, 1.0), 0.35])
        s = np.linspace(0, 1, 8)
        fall = np.array([lean[0] * 0.3, np.sign(lean[1]) * 0.42, 0.0]) * rng.uniform(0.6, 1.3)
        path = root + unit(lean) * s[:, None] * length + fall * (s ** 2.4)[:, None] * length * 0.55 - np.array([0, 0, 0.44]) * (s ** 3)[:, None] * length * rng.uniform(0.3, 1.2)
        path[:, 2] = np.minimum(path[:, 2], 1.70 + 0.05 * s)
        canes.append(path + 0.012 * np.stack([np.sin(s * 9 + index), np.cos(s * 8 + index), 0 * s], 1))
    return wood, canes


def vine(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    wood, canes = vine_canes(variant, rng)
    axis = np.array([0.0, 0.0, 1.02])

    def outward(points: Array) -> Array:
        return unit((points - axis) * np.array([0.5, 1.5, 1.0]) + np.array([0, 0, 0.16]))

    def sway(points: Array) -> Array:
        return np.clip((points[:, 2] - 0.7) / 1.0, 0, 1) * 0.6 + 0.15 * np.clip(np.abs(points[:, 1]) * 2, 0, 1)

    count = VINE['leaves'][variant]
    host = rng.integers(0, len(canes), count)
    t = rng.random(count) ** 0.86
    path = np.array(canes)[host]
    at = t * 7
    low = np.minimum(at.astype(int), 6)
    rows = np.arange(count)
    heading = unit(path[rows, low + 1] - path[rows, low])
    origin = path[rows, low] + (path[rows, low + 1] - path[rows, low]) * (at - low)[:, None]
    side = rng.choice([-1.0, 1.0], count) * rng.uniform(0.35, 1.0, count) + np.sign(origin[:, 1]) * 0.4
    away = unit(np.stack([rng.normal(0, 0.75, count), side, rng.uniform(-0.1, 0.5, count)], 1))
    origin = origin + away * rng.uniform(0.0, VINE['petiole'], (count, 1))
    hang = rng.uniform(*VINE['hang'], (count, 1))
    direction = unit(away * (1 - 0.45 * hang) + heading * 0.18 - np.array([0, 0, 1.0]) * hang + rng.normal(0, 0.22, (count, 3)))
    facing = unit(np.array([0, 0, 0.75]) + away * (0.35 + 0.75 * hang) + rng.normal(0, 0.30, (count, 3)))
    size = (VINE['leaf_scale'][0] + (VINE['leaf_scale'][1] - VINE['leaf_scale'][0]) * rng.random(count)) * (1.12 - 0.5 * t ** 2)
    ripeness = t + rng.normal(0, 0.18, count)
    choice = np.select([rng.random(count) < 0.035, rng.random(count) < 0.10, ripeness > 1.0, ripeness > 0.55], [4, 3, 2, 1], 0)
    picks = Picks([f'vine-leaf-{i}' for i in range(5)], choice, origin, direction, facing, size, sway(origin))
    leaf = cards(cells, picks, outward, 2, rng.uniform(0.5, 1.7, count), VINE['fold'], stations=VINE['stations'], fan=True)
    tips = rng.integers(0, len(canes), VINE['shoots'])
    ends = np.array(canes)[tips]
    spot = ends[:, 5] + (ends[:, 7] - ends[:, 5]) * rng.random((len(tips), 1))
    along = unit(ends[:, 7] - ends[:, 5] + rng.normal(0, 0.12, (len(tips), 3)))
    shoots = Picks(cells.family('vine-shoot'), rng.integers(0, 2, len(tips)), spot, along, rng.normal(0, 1, (len(tips), 3)) + np.array([0, 0, 0.6]), rng.uniform(0.6, 0.95, len(tips)), sway(spot))
    leaf = join([leaf, cards(cells, shoots, outward, 2, 0.6)])
    post_x, post_y, tall = VINE['post']
    lean = np.array([rng.normal(0, 0.025), rng.normal(0, 0.02), 1.0])
    post = np.array([post_x, post_y, 0]) + lean * np.array([-0.06, tall * 0.5, tall - 0.012, tall, tall + 0.001])[:, None]
    radius = VINE['post_radius'] * np.array([1.05, 1.0, 0.97, 0.85, 0.02])
    still = np.zeros(5)
    timber = [sweep(post, radius, 8, 'post', still, 0.55, (0.05, 2, 0.0), variant + 3)]
    slim = [sweep(post[[0, 2, 4]], radius[[0, 2, 4]], 5, 'post', still[:3], 0.55)]
    for height in VINE['wires']:
        wire = np.array([[x, post_y - 0.04, height - 0.012 * (1 - (x / VINE['wire_half']) ** 2)] for x in np.linspace(-VINE['wire_half'], VINE['wire_half'], 4)])
        timber.append(sweep(wire, np.full(4, VINE['wire_radius']), 3, 'metal', np.zeros(4)))
    girth = [VINE['trunk_radius'] * np.array([1.5, 1.12, 1.0, 0.98, 1.0, 0.92, 0.96, 1.05, 1.12]), np.linspace(0.026, 0.011, 7), np.linspace(0.026, 0.010, 7)]
    for index, (limb, thick) in enumerate(zip(wood, girth)):
        timber.append(sweep(limb, thick, 9 if index == 0 else 6, 'vine', np.zeros(len(limb)), 0.42, (0.24, 3, 6.0) if index == 0 else (0.14, 2, 5.0), index * 7 + variant))
        if index == 0:
            slim.append(sweep(limb[::2], thick[::2] * 1.05, 5, 'vine', np.zeros(5), 0.42))
        else:
            slim.append(sweep(limb[::3], thick[::3] * 1.1, 3, 'vine', np.zeros(3), 0.42))
    for cane in canes:
        timber.append(sweep(cane[[0, 2, 3, 5, 6, 7]], np.linspace(0.0052, 0.0022, 6), 3, 'shrub', sway(cane[[0, 2, 3, 5, 6, 7]])))
    near = Level(leaf, join(timber))
    bare = join([sweep(post[[0, 3]], np.full(2, VINE['post_radius']), 3, 'post', still[:2], 0.55), sweep(wood[0][::4], girth[0][::4], 3, 'vine', np.zeros(3), 0.42)])
    picks.direction = unit(picks.direction - unit(picks.facing) * 0.5)
    return Growth(near, merged([picks, shoots]), outward, {'mid': join(slim), 'far': join(slim[:2]), 'speck': bare})


def bougain(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    width, depth, height, drop = (BOUGAIN[key][variant] for key in ('width', 'depth', 'height', 'drop'))
    edge = BOUGAIN['edge']
    lobes: list[Lobe] = []
    count = 7 - variant
    for index in range(count):
        x = (index / (count - 1) - 0.5) * width * 0.72 + rng.normal(0, 0.06)
        tall = height * (1 - 0.46 * abs(x / width * 2) ** 1.6) * rng.uniform(0.74, 1.08)
        lobes.append(Lobe(np.array([x, rng.normal(-0.05, 0.10), tall * 0.5]), np.array([width * 0.16, depth * rng.uniform(0.32, 0.42), tall * 0.46])))
    falls = 5 if drop > 0 else 0
    for index in range(falls):
        x = (index / (falls - 1) - 0.5) * width * 0.70 + rng.normal(0, 0.12)
        reach = drop * rng.uniform(0.55, 1.0)
        lobes.append(Lobe(np.array([x, -edge - 0.10, 0.16 - reach * 0.42]), np.array([width * rng.uniform(0.10, 0.14), 0.16, reach * 0.5 + 0.10])))
    goals = in_lobes(lobes, BOUGAIN['goals'][variant], 0.30, rng, -drop)
    behind = (goals[:, 2] < 0.06) & ((goals[:, 1] > -edge) | (drop <= 0))
    goals = goals[~behind]
    outward = lobe_outward(lobes, 0.2, 0.16)
    crest = goals[rng.permutation(len(goals))[:BOUGAIN['whips'][variant]]]
    whips = crest + outward(crest) * rng.uniform(0.18, 0.52, (len(crest), 1)) + np.array([0, -0.05, 0.06])
    whips = whips[(whips[:, 2] > 0.1) | ((whips[:, 1] < -edge) & (drop > 0))]
    stems = base_stems(6, 0.16, 0.30, 0.30, rng)
    tree = relax(colonise(np.concatenate([goals, whips]), stems, BOUGAIN['step'], BOUGAIN['reach'], BOUGAIN['kill'], 0.10, rng), 2, 24)
    tree.radius *= BOUGAIN['twig']
    sway = bow(float(np.hypot(width / 2, height)))
    groups: list[tuple[Picks, int, int]] = []
    for names, amount, scale, segments in ((cells.family('bougain'), BOUGAIN['sprays'], BOUGAIN['scale'], 1), (cells.family('bract'), BOUGAIN['bracts'], (0.9, 1.5), 1),
                                           (cells.family('bougain-leaf'), BOUGAIN['greens'], (0.7, 1.05), 1)):
        origin, direction, facing, _ = sprout(tree, amount, outward, rng, 4, 0.40, 0.75 if names[0].startswith('bract') else 0.55, 0.10)
        if names[0].startswith('bract'):
            origin = origin + outward(origin) * rng.uniform(0.10, 0.26, (amount, 1))
        groups.append((pick(cells, names, [1] * len(names), (origin, direction, facing), scale, sway(origin), rng), amount, segments))
    leaf = join([cards(cells, picks, outward, segments, rng.uniform(0.0, 1.0, amount)) for picks, amount, segments in groups])
    tops = crown_tops(cells, 'bougain-top', tree, BOUGAIN['tops'], BOUGAIN['top_scale'], outward, sway, rng, 0.20)
    near = Level(join([leaf, rosettes(cells, tops, outward, 0.22)]), limbs(tree, 'shrub', sway, BOUGAIN['thinnest'], (3, 6), 0.11))
    empty = join([])
    return Growth(near, merged([groups[0][0], groups[2][0], tops]), outward, {'mid': limbs(tree, 'shrub', sway, BOUGAIN['thinnest'] * 2.4, (3, 3), 0.3), 'far': empty, 'speck': empty})


def agave_blade(cells: Cells, name: str, origin: Array, azimuth: float, pitch: float, length: float, breadth: float, curl: float, roll: float,
                segments: int, columns_by_face: tuple[int, ...]) -> list[Part]:
    cell = cells.book[name]
    width, height, ratio, size = float(cell['w']), float(cell['h']), float(cell['ratio']), ATLAS['size']
    t = np.linspace(0, 1, segments + 1) ** 0.86
    heading = pitch + curl * (t - 0.35 * t * t)
    step = np.diff(t, prepend=0) * length
    radial, rise = np.cumsum(np.sin(heading) * step), np.cumsum(np.cos(heading) * step)
    out = np.array([cos(azimuth), sin(azimuth), 0.0])
    spine = origin + radial[:, None] * out + rise[:, None] * np.array([0, 0, 1.0])
    tangent = np.sin(heading)[:, None] * out + np.cos(heading)[:, None] * np.array([0, 0, 1.0])
    inner = -np.cos(heading)[:, None] * out + np.sin(heading)[:, None] * np.array([0, 0, 1.0])
    side = np.cross(tangent, inner)
    twist = roll * t
    side, inner = side * np.cos(twist)[:, None] + inner * np.sin(twist)[:, None], inner * np.cos(twist)[:, None] - side * np.sin(twist)[:, None]
    parts: list[Part] = []
    edges = np.array(cell['outline'], float)
    knots = np.linspace(0, 1, len(edges))
    half = np.interp(t, knots, (edges[:, 1] - edges[:, 0]) / 2)
    for face, columns in zip((1.0, -1.0), columns_by_face):
        s = np.linspace(-1, 1, columns)
        reach = np.minimum(half + 0.03, 0.5)[:, None] * s[None] if face > 0 else half[:, None] * 0.86 * s[None]
        x = reach * width * ratio * breadth * length
        cup = AGAVE['trough'] * (1 - 0.55 * t)[:, None] * x * x / (0.08 * breadth * length)
        body = AGAVE['thick'] * (1 - 0.82 * t ** 1.5)[:, None] * length * (1 - s[None] ** 2)
        z = cup if face > 0 else cup - body - 0.002
        points = (spine[:, None] + side[:, None] * x[..., None] + inner[:, None] * z[..., None]).reshape(-1, 3)
        tris = split_quads(grid_faces(segments + 1, columns))
        normals = surface_normals(points, tris)
        if (normals * np.repeat(inner, columns, 0)).sum() * face < 0:
            tris, normals = tris[:, ::-1], -normals
        u = (cell['x'] + (0.5 + reach) * width) / size
        v = 1 - (cell['y'] + (1 - np.repeat(t[:, None] * 0.985 + 0.007, columns, 1)) * height) / size
        away = unit(points - np.array([0, 0, 0.1]))
        normals = unit(normals * (1 - AGAVE['crown']) + away * AGAVE['crown'])
        parts.append(Part(points, normals, np.stack([u.ravel(), v.ravel()], 1), tris, np.repeat(t ** 2 * 0.25, columns), np.ones(len(points))))
    return parts


def agave(cells: Cells, variant: int, rng: np.random.Generator) -> dict[str, Level]:
    count, dry = AGAVE['leaves'][variant], AGAVE['dry'][variant]
    built: dict[str, list[Part]] = {step: [] for step in AGAVE_STEPS}
    for index in range(count + dry):
        withered = index >= count
        share = 1.0 if withered else (index + 0.5) / count
        azimuth = index * 2.39996 + rng.normal(0, 0.10)
        pitch = 0.05 + AGAVE['spread'][variant] * share ** 0.82 + rng.normal(0, 0.06)
        curl = rng.normal(0.06, 0.12) + (0.35 * share if rng.random() < 0.5 else -0.35 * share)
        length = AGAVE['length'][variant] * (0.60 + 0.46 * np.sin(min(share * 1.25 + 0.22, 1.35))) * rng.uniform(0.88, 1.06)
        if withered:
            pitch, curl, length = rng.uniform(1.45, 1.62), rng.uniform(0.25, 0.6), length * 0.72
        breadth = AGAVE['width'][variant] * (0.72 + 0.34 * share) * (0.8 if withered else 1.0)
        name = 'agave-dry-0' if withered else f'agave-{index % 2}'
        origin = np.array([cos(azimuth), sin(azimuth), 0.0]) * AGAVE['heart'] * share + np.array([0, 0, 0.12 * (1 - share) + 0.015])
        roll = rng.normal(0, 0.18)
        for step, (segments, columns_by_face, widen, every) in AGAVE_STEPS.items():
            if index % every == 0 and not (withered and every > 1):
                built[step] += agave_blade(cells, name, origin, azimuth, pitch, length, breadth * widen, curl, roll, segments, columns_by_face)
    return {step: Level(join(parts), join([])) for step, parts in built.items()}


def umbrella(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    height, radius, lean = UMBRELLA['height'][variant], UMBRELLA['radius'][variant], UMBRELLA['lean'][variant]
    fork = height * UMBRELLA['fork'][variant]
    count = UMBRELLA['lobes'][variant]
    lobes: list[Lobe] = []
    base = height - UMBRELLA['dome'] - 0.75
    for index in range(count):
        away = radius * 0.80 * np.sqrt((index + 0.35) / count)
        angle = index * 2.39996 + rng.normal(0, 0.16)
        size = radius * rng.uniform(0.22, 0.32)
        z = base + UMBRELLA['dome'] * (1 - (away / radius) ** 2.2) + rng.normal(0, 0.12)
        lobes.append(Lobe(np.array([lean + cos(angle) * away, sin(angle) * away * 0.94, z]), np.array([size, size, UMBRELLA['thick'][0] + UMBRELLA['thick'][1] * rng.random()])))
    goals = in_lobes(lobes, UMBRELLA['goals'][variant], 0.40, rng)
    t = np.linspace(0, 1, 12)
    trunk = np.stack([lean * t ** 1.6 * 0.72 + 0.10 * np.sin(t * 5.2), 0.09 * np.sin(t * 4.1 + 1.0), fork * t - 0.10 * (t == 0)], 1)
    trunk[:, :2] -= trunk[0, :2]
    tree = relax(colonise(goals, [trunk], UMBRELLA['step'], UMBRELLA['reach'], UMBRELLA['kill'], 0.05, rng), 4, 12)
    tree.radius *= UMBRELLA['twig']
    thicken(tree, 12, UMBRELLA['trunk'][variant], fork * 0.25, 4.5)
    dome = np.array([lean, 0.0, base - radius * 0.55])
    local = lobe_outward(lobes, 0.6, 0.25)

    def outward(points: Array) -> Array:
        return unit(local(points) * 0.55 + unit(points - dome) * 0.65)

    sway = bow(float(np.hypot(radius, height)), 2.2, fork * 0.8)
    origin, direction, facing, _ = sprout(tree, UMBRELLA['clumps'], outward, rng, 5, 0.34, 0.45, 0.62)
    facing = unit(facing + np.array([0, 0, 0.35]))
    picks = pick(cells, cells.family('pine'), [1, 1, 1], (origin - direction * 0.16, direction, facing), UMBRELLA['scale'], sway(origin), rng)
    tops = crown_tops(cells, 'pine-top', tree, UMBRELLA['tops'], UMBRELLA['top_scale'], outward, sway, rng, 0.34, 0.25)
    leaf = join([cards(cells, picks, outward, 1, 0.0), rosettes(cells, tops, outward, 0.24)])
    wood = limbs(tree, 'pine', sway, UMBRELLA['thinnest'], (4, 14), 0.24, (0.035, 5, 0.2), 0.12, 6.0, 0.30)
    slim = limbs(tree, 'pine', sway, UMBRELLA['thinnest'] * 1.9, (3, 7), 0.62, metres=6.0, flare=0.30)
    crown = np.array([lean * 0.9, 0.0, base + 0.5])
    path = np.concatenate([trunk[[0, 5, 11]], crown[None]])
    girth = np.array([*tree.radius[[0, 5, 11]], tree.radius[11] * 0.6])
    pole = sweep(path[[0, 2, 3]], girth[[0, 2, 3]], 3, 'pine', np.zeros(3), 6.0)
    ends = [lobe.centre for lobe in lobes[count // 3::max(count // 6, 1)]]
    forks = [sweep(np.stack([trunk[11], trunk[11] * 0.45 + end * 0.55 - np.array([0, 0, 0.25]), end]), girth[2] * np.array([0.55, 0.4, 0.2]), 3, 'pine', np.zeros(3), 6.0) for end in ends]
    boughs = join([sweep(path, girth, 5, 'pine', np.zeros(4), 6.0), *forks])
    return Growth(Level(leaf, wood), merged([picks, tops]), outward, {'mid': slim, 'far': boughs, 'speck': pole})


def cypress(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    height, girth, count = CYPRESS['height'][variant], CYPRESS['radius'][variant], CYPRESS['sprays']

    def profile(t: Array) -> Array:
        return girth * np.clip(t * 9 + 0.42, 0, 1) * (1 - t ** 1.75) ** 0.78 * (1 - 0.12 * np.cos(t * 5)) + 0.02

    draw = rng.random(count * 4)
    t = draw[rng.random(count * 4) < profile(draw) / girth][:count]
    angle = rng.uniform(0, 2 * pi, count)
    lump = value_noise(np.stack([np.cos(angle), np.sin(angle), t * height * 0.55], 1), 1.5, 19)
    inner = rng.random(count) < CYPRESS['inner']
    radius = profile(t) * (1 + 0.20 * lump) * np.where(inner, rng.uniform(0.30, 0.62, count), rng.uniform(0.66, 0.94, count))
    ring = np.stack([np.cos(angle), np.sin(angle), 0 * angle], 1)
    origin = ring * radius[:, None] + np.array([0, 0, 1.0]) * (0.24 + t * (height - 0.70))[:, None]
    direction = unit(np.array([0, 0, 1.0]) + ring * (0.34 * (1 - t) + 0.10)[:, None] + rng.normal(0, 0.15, (count, 3)))
    facing = unit(ring + rng.normal(0, 0.62, (count, 3)))

    def outward(points: Array) -> Array:
        flat = points * np.array([1, 1, 0])
        return unit(unit(flat) + np.array([0, 0, 0.22]) + np.array([0, 0, 1.0]) * np.clip((points[:, 2:3] - height * 0.9) / (height * 0.1), 0, 1))

    def sway(points: Array) -> Array:
        return np.clip(points[:, 2] / height, 0, 1) ** 1.7 * 0.8 + 0.06 * np.clip(np.hypot(points[:, 0], points[:, 1]) / girth, 0, 1)

    picks = pick(cells, cells.family('cypress'), [1, 1, 1], (origin, direction, facing), CYPRESS['scale'], sway(origin), rng)
    picks.scale *= 1 - 0.38 * t ** 3
    leaf = cards(cells, picks, outward, 1, 0.0)
    spine = np.array([[0.02 * sin(z * 1.3), 0.02 * cos(z * 1.1) - 0.02, z] for z in np.linspace(-0.05, height * 0.94, 9)])
    taper = CYPRESS['trunk'] * (1 - np.linspace(0, 0.93, 9)) * np.array([1.5, *[1.0] * 8])
    wood = [sweep(spine, taper, 9, 'vine', sway(spine), 1.6, (0.12, 4, 0.4), 3)]
    for index in range(CYPRESS['boughs']):
        z = 0.3 + (height * 0.75) * (index + 0.5) / CYPRESS['boughs']
        turn = index * 2.39996
        out = np.array([cos(turn), sin(turn), 0.0])
        s = np.linspace(0, 1, 4)[:, None]
        reach = float(profile(np.array([z / height]))[0]) * 0.8
        wood.append(sweep(np.array([0, 0, z]) + out * s * reach + np.array([0, 0, 1.0]) * s ** 1.6 * reach * 1.3, np.linspace(0.026, 0.008, 4), 4, 'vine', sway(np.array([[0, 0, z]] * 4)), 0.8))
    near = Level(leaf, join(wood))
    slim = [sweep(spine[::step], taper[::step], sides, 'vine', sway(spine[::step]), 1.6) for step, sides in ((2, 5), (4, 4), (8, 3))]
    return Growth(near, picks, outward, dict(zip(('mid', 'far', 'speck'), slim)))


def thicken(tree: Tree, stem: int, girth: float, hold: float, fade: float) -> None:
    swell = np.exp(-np.maximum(tree.depth - hold, 0) / fade)
    tree.radius *= 1 + (girth / tree.radius[:stem].max() - 1) * swell * (tree.tips > 12)


def olive(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    height, radius, fork = OLIVE['height'][variant], OLIVE['radius'][variant], OLIVE['fork'][variant]
    count = OLIVE['lobes'][variant]
    lobes = [Lobe(np.array([0.1, 0, height * 0.74]), np.array([radius * 0.42, radius * 0.42, height * 0.20]))]
    for index in range(count - 1):
        angle = index * 2.39996 + rng.normal(0, 0.2)
        away = radius * rng.uniform(0.42, 0.66)
        size = radius * rng.uniform(0.26, 0.38)
        lobes.append(Lobe(np.array([cos(angle) * away, sin(angle) * away, height * rng.uniform(0.46, 0.76)]), np.array([size, size, size * rng.uniform(0.75, 0.95)])))
    goals = in_lobes(lobes, OLIVE['goals'][variant], 0.34, rng)
    t = np.linspace(0, 1, 9)
    trunk = np.stack([0.16 * np.sin(t * 3.4) * t, 0.12 * np.sin(t * 4.4 + 0.6) * t, fork * t - 0.08 * (t == 0)], 1)
    stems = [trunk]
    tree = relax(colonise(goals, stems, OLIVE['step'], OLIVE['reach'], OLIVE['kill'], 0.10, rng), 2, 9)
    tree.radius *= OLIVE['twig']
    thicken(tree, 9, OLIVE['trunk'][variant], fork * 0.8, 0.75)
    outward = lobe_outward(lobes, 0.5, 0.12)
    sway = bow(float(np.hypot(radius, height)), 1.8, 0.9)
    origin, direction, facing, _ = sprout(tree, OLIVE['sprigs'], outward, rng, 5, 0.45, 0.62, 0.02)
    picks = pick(cells, cells.family('olive'), [1, 1, 1], (origin, direction, facing), OLIVE['scale'], sway(origin), rng)
    leaf = cards(cells, picks, outward, 1, 0.0)
    wood = limbs(tree, 'grey', sway, OLIVE['thinnest'] * 1.1, (4, 18), 0.12, (0.30, 3, OLIVE['twist']), 0.05, 2.2, 0.35)
    slim = limbs(tree, 'grey', sway, OLIVE['thinnest'] * 2.2, (3, 7), 0.32, (0.14, 3, OLIVE['twist']), 0.09, 2.2, 0.35)
    boughs = limbs(tree, 'grey', sway, OLIVE['thinnest'] * 4.2, (3, 6), 0.6, metres=2.2, flare=0.35)
    pole = sweep(trunk[[0, 4, 8]], tree.radius[[0, 4, 8]], 4, 'grey', np.zeros(3), 2.2)
    return Growth(Level(leaf, wood), picks, outward, {'mid': slim, 'far': boughs, 'speck': pole})


def scrub(cells: Cells, variant: int, rng: np.random.Generator) -> Growth:
    width, height, family = SCRUB['width'][variant], SCRUB['height'][variant], SCRUB['family'][variant]
    lobes = shrub_lobes(width, height, SCRUB['lobes'][variant], rng, 0.08)
    outward = lobe_outward(lobes, 0.3, 0.12)
    goals = in_lobes(lobes, SCRUB['goals'][variant], 0.30, rng, 0.03)
    crest = goals[rng.permutation(len(goals))[:SCRUB['whips'][variant]]]
    whips = crest + (outward(crest) + np.array([0, 0, 0.5])) * rng.uniform(0.08, 0.24, (len(crest), 1))
    stems = base_stems(8, 0.12, 0.20, 0.18, rng)
    tree = relax(colonise(np.concatenate([goals, whips[whips[:, 2] > 0.25]]), stems, SCRUB['step'], SCRUB['reach'], SCRUB['kill'], 0.12, rng), 2, 32)
    tree.radius *= SCRUB['twig']
    sway = bow(float(np.hypot(width / 2, height)))
    origin, direction, facing, _ = sprout(tree, SCRUB['sprigs'][variant], outward, rng, 5, 0.42, 0.55, 0.30)
    names = cells.family(family)
    picks = pick(cells, names, [1] * len(names), (origin, direction, facing), SCRUB['scale'][variant], sway(origin), rng)
    tops = crown_tops(cells, f'{family}-top', tree, SCRUB['tops'][variant], SCRUB['top_scale'][variant], outward, sway, rng, SCRUB['push'][variant])
    near = Level(join([cards(cells, picks, outward, 1, 0.0), rosettes(cells, tops, outward, 0.24)]), limbs(tree, 'shrub', sway, SCRUB['thinnest'], (3, 6), 0.12))
    empty = join([])
    return Growth(near, merged([picks, tops]), outward, {'mid': limbs(tree, 'shrub', sway, SCRUB['thinnest'] * 1.8, (3, 3), 0.3), 'far': empty, 'speck': empty}, family)


def grass(cells: Cells, variant: int, rng: np.random.Generator) -> dict[str, Level]:
    tall, width = GRASS['tall'][variant], GRASS['width'][variant]

    def outward(points: Array) -> Array:
        return unit(points * np.array([1.2, 1.2, 0.3]) + np.array([0, 0, 0.42]))

    levels: dict[str, Level] = {}
    for step, (count, segments, names, spread) in GRASS_STEPS.items():
        angle, away = np.arange(count) * 2.39996 + rng.normal(0, 0.4, count), np.sqrt((np.arange(count) + 0.4) / count)
        ring = np.stack([np.cos(angle), np.sin(angle), 0 * angle], 1)
        origin = ring * (away * width * spread)[:, None] - np.array([0, 0, 1.0]) * rng.uniform(0.0, 0.04, (count, 1))
        direction = unit(np.array([0, 0, 1.0]) + ring * (away * GRASS['splay'])[:, None] + rng.normal(0, 0.13, (count, 3)))
        native = float(cells.book[names[0]]['h']) * float(cells.book[names[0]]['ratio'])
        size = tall / native * rng.uniform(*GRASS['uneven'], count) * (1.08 - 0.30 * away)
        choice = rng.choice(len(names), count, p=GRASS['mixes'][variant] if len(names) > 1 else None)
        tufts = Picks(names, choice, origin, direction, ring + rng.normal(0, 0.8, (count, 3)), size, np.zeros(count))
        levels[step] = Level(cards(cells, tufts, outward, segments, rng.uniform(-1.0, 0.1, count) if segments > 1 else 0.0, crown=0.8), join([]))
    return levels


BUILDERS: dict[str, Callable[[Cells, int, np.random.Generator], Growth]] = {'umbrella': umbrella, 'cypress': cypress, 'vine': vine, 'bougain': bougain, 'olive': olive, 'scrub': scrub}
WHOLE: dict[str, Callable[[Cells, int, np.random.Generator], dict[str, Level]]] = {'agave': agave, 'grass': grass}
SEEDS = {'vine': 1401, 'bougain': 1501, 'agave': 1601, 'umbrella': 1701, 'cypress': 1801, 'olive': 1901, 'grass': 2001, 'scrub': 1201}


def grounded(level: Level, hangs: bool, tall: float) -> Level:
    for part in (level.leaf, level.wood):
        if not hangs:
            part.points[:, 2] = np.maximum(part.points[:, 2], 0)
        part.sway = np.clip(part.points[:, 2] / tall, 0, 1)
    return level


def grow_plant(name: str, cells: Cells) -> dict[str, Level]:
    species, letter = name.split('-')
    variant = ord(letter) - ord('a')
    rng = np.random.default_rng(SEEDS[species] + variant * 17)
    if species in WHOLE:
        levels = WHOLE[species](cells, variant, rng)
    else:
        growth = BUILDERS[species](cells, variant, rng)
        levels = {'near': growth.near}
        for step in ('mid', 'far', 'speck'):
            wood = growth.wood[step]
            count = (LEAN.get(species, BUDGET).get(step, BUDGET[step]) - wood.count) // 2
            mass = MASS[growth.mass or species]
            few = massed(cells, growth.crowd, count, mass, step, growth.outward, rng) if step in mass.size else thinned(cells, growth.crowd, count, LONGEST[species])
            levels[step] = Level(cards(cells, few, growth.outward, 1, 0.0), wood)
    tall = float(max(levels['near'].leaf.points[:, 2].max(), 0.1))
    hangs = species == 'bougain' and BOUGAIN['drop'][variant] > 0
    return {step: grounded(level, hangs, tall) for step, level in levels.items()}
