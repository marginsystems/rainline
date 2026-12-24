from __future__ import annotations
from collections.abc import Callable, Sequence
from math import cos, pi, radians, sin
import numpy as np
from ostro_kit import Mesh, Skin, both, ease, honeycomb, inset, joined, pierced, rounded, shell, slab, spread, swept, unit

Part = tuple[str, str, Mesh]
AHEAD = np.array([0, 0, 1.])
LAMP_TOP = [(.893, .831, -1.795), (.764, .806, -1.890), (.646, .783, -1.949), (.436, .741, -2.012)]
LAMP_LOW = [(.834, .604, -1.906), (.827, .602, -1.912), (.714, .572, -1.967), (.504, .517, -2.045)]
FRAME = dict(wide=.013, tuck=.004, deep=.085, bevel=.003, flange=.024, inboard=.028, lead=.012, flange_back=.020, inner_back=.016)
SPLIT = (.17, .52)
DIVIDER = dict(tall=.0065, back=.014, deep=.080, run=(.024, .976), steps=15, nose=.45, bevel=.003, root=1.1)
BLADES = [(.105, .040), (.225, .300), (.345, .625)]
BLADE = dict(root=.0052, tip=.0040, back=.016, deep=.055, end=.966, steps=15, nose=.55, bevel=.0025)
CORE = dict(tall=.0030, back=.0195, sink=.0125, bevel=.001)
STOPS = dict(high=.0062, deep=.032, back=.004, last=.115, clear=.02, nose=.003, root=.018)
LAMP_BACK = .052
COVER = .0215
VENT = dict(cell=.028, rib=.0055, deep=.034, thick=.010, back=.082, nearest=4, samples=40, over=.02, under=1.04, side=.006, past=.1, sheet_u=(-.05, 1.05, 45), sheet_v=(-.05, 1.05, 25), box=(.42, .90, .50, .82), back_steps=11)
VENT_FIN = dict(tall=.0045, back=.010, deep=.045, run=(.03, .97, 13), split=.48, low=.52, bevel=.004, root=.7)
CENTRE = [(0, .331, -2.133), (.243, .388, -2.123), (.295, .565, -2.097), (.340, .728, -2.055), (.204, .701, -2.068), (.150, .628, -2.081), (0, .626, -2.083)]
CENTRE_NET = dict(cell=.030, rib=.0058, deep=.022, thick=.012, back=.12, core=.012, edge=.002, box=(-.36, .36, .31, .75), back_thick=.004)
CENTRE_LIP = dict(wide=.012, tuck=.004, deep=.122, bevel=.003, step=.05, lead=.012)
TIP = dict(
    at=(.101, .488), radius=.073, wall=.0034, bead=.0062, end=-2.196, long=.16, shear=.17, sides=56, ease=.10, roll=.55, roll_tall=.62,
    turns=[205, 160, 120, 90, 60, 20, -25], inner=.075, roll_end=.018, neck=.06, look_in=.03, outside=.4,
)
SLEEVE = dict(radius=.058, wall=.003, start=.052, long=.15, inner=.06, nose=.001, flare=.02, flare_out=.004, seat=.024)
BEZEL = dict(corners=[(0, .352), (.178, .393, .014), (.229, .488, .018), (.178, .584, .014), (0, .584)], hole=.0815, face=-2.128, thick=.050, bevel=.004, step=.012, seam_rows=10, seam_steps=12, shear=.35)
BEAK = [(-.150, .2585), (0, .2325), (.150, .2585), (.150, .08), (-.150, .08)]
BEAK_LIP = dict(radius=.007, deep=.045, half=[0, .15], run=(-.112, .112, 13))
CORNER = [(.676, .402), (.972, .384), (.950, .250), (.700, .262)]
CORNER_LIP = dict(radius=.0055, deep=.034, step=.03)
CORNER_NET = dict(cell=.030, rib=.0056, deep=.034, thick=.008, back=.075, spare=.03, grow=.006, columns=7)
CORNER_FINS = [(.30, .010), (.64, .010)]
TRAY = dict(half=.548, front=-1.46, floor=.103, drop=.010, rows=9)
FENCE = dict(thick=.0075, foot=.098, front=-1.50, behind=.026)
FINS = [.105, .262, .412]
FIN = dict(thick=.007, foot=.106, front=-1.62, behind=.050)
RAIN = dict(half=.036, side=.007, slim=.004, low=.367, high=.425, round=.006, proud=.007, deep=.020, rows=(.381, .396, .411))
LIP = dict(rise=.022, back=.021, thick=.0048, half=.872, end=.855, steps=45, calm=.042, taper=.26, least=.12)
WING = dict(half=.872, y=1.088, z=-2.035, chord=.262, tip=.224, lift=8.5, thick=.115, camber=.052, bow=.018, steps=25, around=16)
FLAP = dict(tall=.013, thick=.0035)
PLATE = dict(thick=.0052, corners=[(.176, .034), (.176, -.012), (.120, -.074), (-.150, -.074), (-.168, -.052), (-.168, .048), (-.150, .058)])
STAND = dict(x=.352, thick=.0085, corners=[(-1.690, .868, 0), (-1.690, .893, .02), (-1.795, 1.060, .05), (-1.862, 1.142, .045), (-1.960, 1.142, .018), (-2.050, 1.116, .004), (-2.050, 1.098, .002), (-1.968, 1.106, .012), (-1.888, 1.106, .040), (-1.868, 1.050, .06), (-1.862, .868, 0)])
STAND_FOOT = dict(half=.022, tall=.007, long=(-1.880, -1.672))
THIRD = dict(half=.225, tall=.0042)
BEHIND = 2.6
CREASED = dict(sheet=52, pipe=40, lip=60)
LEAST = dict(way=1e-6, tall=1e-6, gap=1e-4, rise=1e-12, seam=1e-9)
LOOP = dict(across=13, down=(.33, .66), up=(.66, .33))
LAMP = dict(size=(.47, .255), bed=.03)
COVER_SHEET = dict(run=(.018, .982, 13), rows=3, top=.02, clear=.03)
CENTRE_LEAN = dict(high=[.331, .388, .565, .728], back=[-2.133, -2.123, -2.097, -2.055])
BORE = dict(start=.058, clear=.0005, end=.001, close=.0005, sides=40)
LIPPED = dict(turns=(0, 30, 60, 90), probe=.001)
TAIL = dict(back=1.70)
CORNER_CUT = dict(radius=.018, arc=.8, side=.55, high=.47)
BEAK_CUT = dict(side=.30, high=.33)
CORNER_DEEP = dict(steps=13, rows=(.27, .32, .37))
CORNER_BLADE = dict(run=(-.02, 1.02, 11), section=[(.007, 0), (.003, .0045), (-.036, .0035), (-.036, -.0035), (.003, -.0045)])


def along(line: Sequence[Sequence[float]], share: np.ndarray) -> np.ndarray:
    spots = np.array(line, float)
    walked = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(spots, axis=0), axis=1))])
    return np.stack([np.interp(share, walked / walked[-1], spots[:, axis]) for axis in range(3)], -1)


def lamp_at(u: np.ndarray | float, v: np.ndarray | float, deep: np.ndarray | float = 0) -> np.ndarray:
    u, v, deep = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float), np.asarray(deep, float))
    top, low = along(LAMP_TOP, u.ravel()), along(LAMP_LOW, u.ravel())
    return (top + (low - top) * v.ravel()[:, None] + AHEAD * deep.ravel()[:, None]).reshape(*u.shape, 3)


def split_at(u: np.ndarray | float) -> np.ndarray | float:
    return SPLIT[0] + (SPLIT[1] - SPLIT[0]) * np.asarray(u)


def ribbon(rows: Sequence[np.ndarray], crease: float = CREASED['sheet']) -> Mesh:
    return shell(np.array(rows), False, crease=crease)


def facing(mesh: Mesh, way: Sequence[float]) -> Mesh:
    return mesh if (mesh[1] @ np.array(way, float)).sum() >= 0 else (mesh[0], -mesh[1], mesh[2][:, ::-1])


def bar(centre: np.ndarray, section: Sequence[tuple[float, float]]) -> Mesh:
    return swept(centre, np.array(section, float), np.tile(-AHEAD, (len(centre), 1)))


def ring(outer: np.ndarray, inner: np.ndarray, place: Callable[[np.ndarray, float], np.ndarray], tuck: float, bevel: float, deep: float) -> Mesh:
    mid = outer + (inner - outer) * (1 - bevel / np.maximum(np.linalg.norm(inner - outer, axis=1, keepdims=True), LEAST['way']))
    return facing(shell(np.array([place(outer, tuck), place(outer, 0), place(mid, 0), place(inner, bevel), place(inner, deep)]), True), (0, 0, -1))


def tail_lamp() -> list[Part]:
    wide = np.linspace(0, 1, LOOP['across'])
    loop = np.array([*((u, 0) for u in wide), *((1, v) for v in LOOP['down']), *((u, 1) for u in wide[::-1]), *((0, v) for v in LOOP['up'])])
    slim, tall = LAMP['size']
    grow, shrink = FRAME['tuck'], FRAME['wide']
    outer = (loop - .5) * (1 + 2 * grow / slim, 1 + 2 * grow / tall) + .5
    inner = (loop - .5) * (1 - 2 * shrink / slim, 1 - 2 * shrink / tall) + .5
    behind = lambda spots, deep: lamp_at(spots[:, 0], spots[:, 1], deep) + np.column_stack([(spots[:, 0].clip(0, 1) - spots[:, 0]) * slim, np.zeros((len(spots), 2))])
    wing_out = (loop - .5) * (1 + 2 * FRAME['flange'] / slim, 1 + 2 * FRAME['flange'] / tall) + .5 + (loop[:, :1] == 1) * (FRAME['inboard'] / slim, 0)
    frame = joined([ring(outer, inner, behind, FRAME['lead'], FRAME['bevel'], FRAME['deep']), facing(shell(np.array([behind(wing_out, FRAME['flange_back']), behind(inner, FRAME['inner_back'])]), True), (0, 0, -1))])
    u = np.linspace(*DIVIDER['run'], DIVIDER['steps'])
    shelf = bar(lamp_at(u, split_at(u)), [
        (DIVIDER['back'], -DIVIDER['tall'] * DIVIDER['nose']), (DIVIDER['back'], DIVIDER['tall'] * DIVIDER['nose']), (DIVIDER['back'] - DIVIDER['bevel'], DIVIDER['tall']),
        (-DIVIDER['deep'], DIVIDER['tall'] * DIVIDER['root']), (-DIVIDER['deep'], -DIVIDER['tall'] * DIVIDER['root']), (DIVIDER['back'] - DIVIDER['bevel'], -DIVIDER['tall']),
    ])
    bed = facing(ribbon([lamp_at(u, np.full(DIVIDER['steps'], LAMP['bed']), LAMP_BACK), lamp_at(u, split_at(u), LAMP_BACK)]), (0, 0, -1))
    lenses, cores, stops = [], [], []
    for index, (v, start) in enumerate(BLADES):
        u = np.linspace(start, BLADE['end'], BLADE['steps'])
        path = lamp_at(u, v)
        root, tip, back, deep = BLADE['root'], BLADE['tip'], BLADE['back'], BLADE['deep']
        lenses.append(bar(path, [(back, -tip * BLADE['nose']), (back, tip * BLADE['nose']), (back - BLADE['bevel'], tip), (-deep, root), (-deep, -root), (back - BLADE['bevel'], -tip)]))
        tall, rim, sink = CORE['tall'], CORE['back'], CORE['sink']
        cores.append(bar(path, [(rim - CORE['bevel'], -tall), (rim, -tall * .5), (rim, tall * .5), (rim - CORE['bevel'], tall), (sink, tall), (sink, -tall)]))
        below = BLADES[index + 1][0] if index + 1 < len(BLADES) else v + STOPS['last']
        middle, first = (v + below) / 2, max(start, (below + STOPS['clear'] - SPLIT[0]) / (SPLIT[1] - SPLIT[0]))
        u = np.linspace(first, BLADE['end'], BLADE['steps'])
        high, far, near = STOPS['high'], STOPS['deep'], STOPS['back']
        stops.append(bar(lamp_at(u, middle, far), [(near + STOPS['nose'], 0), (0, high), (-STOPS['root'], high), (-STOPS['root'], -high), (0, -high)]))
    u, v = np.linspace(*COVER_SHEET['run']), np.linspace(0, 1, COVER_SHEET['rows'])
    cover = facing(ribbon([lamp_at(u, COVER_SHEET['top'] + (split_at(u) - COVER_SHEET['clear']) * level, -COVER) for level in v]), (0, 0, -1))
    net_box = np.linspace(0, 1, VENT['samples'])

    def inside(spots: np.ndarray) -> np.ndarray:
        across, down = (LAMP_TOP[0][0] - spots[:, 0]) / slim, spots[:, 1]
        top, low = along(LAMP_TOP, net_box), along(LAMP_LOW, net_box)
        x = spots[:, 0]
        high = np.interp(x, top[::-1, 0], top[::-1, 1])
        under = np.interp(x, low[::-1, 0], low[::-1, 1])
        v_here = (high - spots[:, 1]) / np.maximum(high - under, LEAST['tall'])
        u_here = np.clip((LAMP_TOP[0][0] - v_here * (LAMP_TOP[0][0] - LAMP_LOW[0][0]) - x) / slim, 0, 1)
        return (v_here > split_at(u_here) - VENT['over']) & (v_here < VENT['under']) & (x < LAMP_TOP[0][0] - v_here * (LAMP_TOP[0][0] - LAMP_LOW[0][0]) + VENT['side']) & (x > LAMP_TOP[-1][0] + v_here * (LAMP_LOW[-1][0] - LAMP_TOP[-1][0]) - VENT['side']) & (across > -VENT['past']) & (down > 0)

    sheet_u, sheet_v = np.meshgrid(np.linspace(*VENT['sheet_u']), np.linspace(*VENT['sheet_v']))
    sheet = lamp_at(np.clip(sheet_u, 0, 1), sheet_v).reshape(-1, 3)

    def on_sheet(spots: np.ndarray, deep: float) -> np.ndarray:
        made = np.zeros((len(spots), 3))
        for row, spot in enumerate(spots):
            gap = np.hypot(sheet[:, 0] - spot[0], sheet[:, 1] - spot[1])
            near = np.argsort(gap)[:VENT['nearest']]
            share = 1 / (gap[near] + LEAST['gap'])
            made[row] = (*spot, (sheet[near, 2] * share).sum() / share.sum() + VENT['deep'] + deep)
        return made

    net = honeycomb(inside, VENT['box'], VENT['cell'], VENT['rib'], VENT['thick'], on_sheet)
    u = np.linspace(.0, 1, VENT['back_steps'])
    back = facing(ribbon([lamp_at(u, split_at(u), VENT['back']), lamp_at(u, np.full(VENT['back_steps'], 1.), VENT['back'])]), (0, 0, -1))
    u = np.linspace(*VENT_FIN['run'])
    fin = bar(lamp_at(u, split_at(u) * VENT_FIN['split'] + VENT_FIN['low']), [
        (VENT_FIN['back'], 0), (VENT_FIN['back'] - VENT_FIN['bevel'], VENT_FIN['tall']), (-VENT_FIN['deep'], VENT_FIN['tall'] * VENT_FIN['root']),
        (-VENT_FIN['deep'], -VENT_FIN['tall'] * VENT_FIN['root']), (VENT_FIN['back'] - VENT_FIN['bevel'], -VENT_FIN['tall']),
    ])
    return [
        ('LampFrame', 'Shell', both(joined([frame, shelf]))), ('LampBed', 'LampHousing', both(bed)), ('LampBlades', 'Taillight', both(joined(lenses))), ('LampCores', 'TailCore', both(joined(cores))),
        ('LampStops', 'BrakeLens', both(joined(stops))), ('LampCover', 'Optic', both(cover)), ('VentNet', 'Mesh', both(net)), ('VentBack', 'PanelGap', both(back)), ('VentFin', 'Accent', both(fin)),
    ]


def centre_z(y: np.ndarray) -> np.ndarray:
    return np.interp(y, CENTRE_LEAN['high'], CENTRE_LEAN['back'])


def centre_bay() -> list[Part]:
    half = [corner[:2] for corner in CENTRE]
    outline = np.array([*half, *((-x, y) for x, y in half[-2:0:-1])])
    dense = spread(outline, CENTRE_LIP['step'], True)

    def place(spots: np.ndarray, deep: float) -> np.ndarray:
        return np.stack([spots[:, 0], spots[:, 1], centre_z(spots[:, 1]) + deep], 1)

    lip = ring(inset(dense, -CENTRE_LIP['tuck']), inset(dense, CENTRE_LIP['wide']), place, CENTRE_LIP['lead'], CENTRE_LIP['bevel'], CENTRE_LIP['deep'])

    def within(spots: np.ndarray, loop: np.ndarray) -> np.ndarray:
        after = np.roll(loop, -1, 0)
        x, y = spots[:, :1], spots[:, 1:]
        spans = (loop[:, 1] > y) != (after[:, 1] > y)
        rise = np.where(after[:, 1] == loop[:, 1], LEAST['rise'], after[:, 1] - loop[:, 1])
        return (spans & (x < loop[:, 0] + (y - loop[:, 1]) / rise * (after[:, 0] - loop[:, 0]))).sum(1) % 2 == 1

    bezel_line = rounded(BEZEL['corners'], False)
    bezel = np.vstack([bezel_line, (bezel_line * (-1, 1))[-2:0:-1]])
    core = inset(bezel, CENTRE_NET['core'])
    net = honeycomb(lambda spots: within(spots, inset(outline, CENTRE_NET['edge'])) & ~within(spots, core), CENTRE_NET['box'], CENTRE_NET['cell'], CENTRE_NET['rib'], CENTRE_NET['thick'], lambda spots, deep: place(spots, CENTRE_NET['deep'] + deep))
    back = facing(slab(outline, 0, CENTRE_NET['back_thick'], 0, lambda spots, deep: place(spots, CENTRE_NET['back'] + deep)), (0, 0, -1))
    return [('BayLip', 'Shell', lip), ('BayNet', 'Mesh', net), ('BayBack', 'PanelGap', back), *exhaust()]


def spun(profile: Sequence[tuple[float, float]], centre: tuple[float, float], end: float, sides: int, shear: float, crease: float = CREASED['pipe']) -> Mesh:
    angle = np.arange(sides) * 2 * pi / sides
    rows = np.array([np.stack([centre[0] + np.cos(angle) * r, centre[1] + np.sin(angle) * r, end - d - shear * np.sin(angle) * r * float(ease((d + TIP['ease']) / TIP['ease']))], 1) for d, r in profile])
    return shell(rows, True, crease=crease)


def exhaust() -> list[Part]:
    centre, radius, wall, bead = TIP['at'], TIP['radius'], TIP['wall'], TIP['bead']
    roll = [(-bead * TIP['roll'] + bead * TIP['roll'] * sin(a), radius - wall * .5 + bead * TIP['roll_tall'] * cos(a)) for a in np.radians(TIP['turns'])]
    profile = [(-TIP['inner'], radius - wall), (-TIP['roll_end'], radius - wall), *roll, (-TIP['roll_end'], radius), (-TIP['neck'], radius), (-TIP['long'], radius)]
    outer = spun(profile, centre, TIP['end'], TIP['sides'], TIP['shear'])
    start, thin = SLEEVE['start'], SLEEVE['wall']
    inner = spun([
        (-start - SLEEVE['inner'], SLEEVE['radius'] - thin), (-start, SLEEVE['radius'] - thin), (-start + SLEEVE['nose'], SLEEVE['radius']),
        (-start - SLEEVE['flare'], SLEEVE['radius'] + SLEEVE['flare_out']), (-start - SLEEVE['seat'], radius - wall),
    ], centre, TIP['end'], TIP['sides'], TIP['shear'])
    bore = spun([(-start - BORE['start'], SLEEVE['radius'] - thin - BORE['clear']), (-SLEEVE['long'], SLEEVE['radius'] - thin), (-SLEEVE['long'] - BORE['end'], BORE['close'])], centre, TIP['end'], BORE['sides'], 0)

    def looking_in(mesh: Mesh) -> Mesh:
        points, normals, _ = mesh
        ways = np.stack([centre[0] - points[:, 0], centre[1] - points[:, 1], np.full(len(points), -TIP['look_in'])], 1)
        return mesh if (normals * ways).sum() >= 0 else (points, -normals, mesh[2][:, ::-1])

    def looking_out(mesh: Mesh) -> Mesh:
        points, normals, _ = mesh
        far = np.hypot(points[:, 0] - centre[0], points[:, 1] - centre[1]) > radius - wall * TIP['outside']
        ways = np.stack([points[:, 0] - centre[0], points[:, 1] - centre[1], np.zeros(len(points))], 1)
        return mesh if (normals * ways)[far].sum() >= 0 else (points, -normals, mesh[2][:, ::-1])

    line = rounded(BEZEL['corners'], False)
    walk = spread(line, BEZEL['step'])
    walk = np.vstack([walk, np.stack([np.zeros(BEZEL['seam_rows']), np.linspace(line[-1, 1], line[0, 1], BEZEL['seam_steps'])[1:-1]], 1)])
    seam = np.abs(walk[:, 0]) < LEAST['seam']
    around = np.arctan2(walk[:, 1] - centre[1], walk[:, 0] - centre[0])
    order = np.argsort(around)
    walk, around, seam = walk[order], around[order], seam[order]
    hole, bevel, face, thick = BEZEL['hole'], BEZEL['bevel'], BEZEL['face'], BEZEL['thick']
    circle = lambda r: np.stack([centre[0] + np.cos(around) * r, centre[1] + np.sin(around) * r], 1)
    slim = walk + unit(np.array(centre) - walk) * np.where(seam, 0, bevel)[:, None]
    rows = [(walk, thick), (walk, bevel), (slim, 0), (circle(hole + bevel), 0), (circle(hole), bevel), (circle(hole), thick)]
    plate = facing(shell(np.array([np.column_stack([spots, np.full(len(spots), face + deep) + (spots[:, 1] - centre[1]) * TIP['shear'] * -BEZEL['shear']]) for spots, deep in rows]), True), (0, 0, -1))
    return [('Tips', 'TipMetal', both(looking_out(outer))), ('TipSleeves', 'TipHousing', both(looking_in(inner))), ('TipBores', 'Soot', both(looking_in(bore))), ('TipBezel', 'TipHousing', both(plate))]


def lipped(skin: Skin, outline: np.ndarray, closed: bool, inward: np.ndarray, radius: float, deep: float, start: float = -BEHIND) -> Mesh:
    rows: list[np.ndarray] = []
    spots, normals = [], []
    for spot in outline:
        found = skin.hit(spot, 2, 1, start)
        if found is None:
            raise ValueError(f'no skin at {spot}')
        spots.append(found[0])
        normals.append(found[1])
    base, out = np.array(spots), np.array(normals)
    into = np.column_stack([inward, np.zeros(len(inward))])
    into = unit(into - out * (into * out).sum(1)[:, None])
    for angle in LIPPED['turns']:
        a = radians(angle)
        rows.append(base + into * radius * sin(a) - out * radius * (1 - cos(a)))
    rows.append(rows[-1] + AHEAD * deep)
    return shell(np.array(rows), closed, crease=CREASED['lip'])


def inward_of(outline: np.ndarray) -> np.ndarray:
    moved_in = inset(outline, LIPPED['probe'])
    way = unit(moved_in - outline)
    middle = outline.mean(0)
    return way if (way * (middle - outline)).sum() > 0 else -way


def rear_skin(skin: Mesh, seals: Mesh) -> tuple[Mesh, Mesh, list[Part]]:
    behind = lambda mesh: mesh[0][mesh[2]].mean(1)[:, 2] < -TAIL['back']
    whole = Skin(skin)
    made: list[Part] = []
    vents = rounded([(x, y, CORNER_CUT['radius']) for x, y in CORNER], True, CORNER_CUT['arc'])
    for side in (1, -1):
        skin = pierced(skin, vents * (side, 1), lambda mesh: behind(mesh) & (mesh[0][mesh[2]].mean(1)[:, 0] * side > CORNER_CUT['side']) & (mesh[0][mesh[2]].mean(1)[:, 1] < CORNER_CUT['high']))
    dense = spread(vents, CORNER_LIP['step'], True)
    lip = lipped(whole, dense, True, inward_of(dense), CORNER_LIP['radius'], CORNER_LIP['deep'])
    made.append(('CornerLips', 'Paint', both(facing(lip, (0, 0, -1)))))
    low = lambda mesh: behind(mesh) & (np.abs(mesh[0][mesh[2]].mean(1)[:, 0]) < BEAK_CUT['side']) & (mesh[0][mesh[2]].mean(1)[:, 1] < BEAK_CUT['high'])
    beak = np.array(BEAK)
    for part in (0, 1):
        piece = beak[[0, 1, 3, 4]] if part == 0 else beak[[1, 2, 3]]
        skin, seals = pierced(skin, piece, low), pierced(seals, piece, low)
    edge = np.array([(x, np.interp(abs(x), BEAK_LIP['half'], [BEAK[1][1], BEAK[0][1]])) for x in np.linspace(*BEAK_LIP['run'])])
    down = np.tile([0., -1.], (len(edge), 1))
    made.append(('BeakLip', 'Paint', facing(lipped(whole, edge, False, down, BEAK_LIP['radius'], BEAK_LIP['deep']), (0, -1, -1))))
    return skin, seals, [*made, *corner_vents(whole, vents)]


def depth_at(skin: Skin, x: float, y: float) -> float:
    found = skin.hit((x, y), 2, 1, -BEHIND)
    if found is None:
        raise ValueError(f'no skin behind the corner vent at x {x:.3f}, y {y:.3f}')
    return found[0][2]


def corner_vents(whole: Skin, outline: np.ndarray) -> list[Part]:
    low, high = outline.min(0) - CORNER_NET['spare'], outline.max(0) + CORNER_NET['spare']
    across = np.linspace(low[0], high[0], CORNER_DEEP['steps'])
    table = np.array([np.mean([depth_at(whole, x, y) for y in CORNER_DEEP['rows']]) for x in across])
    deep_at = lambda x: np.interp(x, across, table)
    place = lambda spots, deep: np.stack([spots[:, 0], spots[:, 1], deep_at(spots[:, 0]) + deep], 1)
    wide = inset(outline, -CORNER_NET['grow'])
    if np.ptp(wide[:, 0]) < np.ptp(outline[:, 0]):
        wide = inset(outline, CORNER_NET['grow'])
    box = lambda spots: np.all([np.cross(np.roll(wide, -1, 0)[k] - wide[k], spots - wide[k]) * sense > 0 for k in range(len(wide))], axis=0)
    sense = np.sign((wide[:, 0] * np.roll(wide[:, 1], -1) - np.roll(wide[:, 0], -1) * wide[:, 1]).sum())
    net = honeycomb(box, (low[0], high[0], low[1], high[1]), CORNER_NET['cell'], CORNER_NET['rib'], CORNER_NET['thick'], lambda spots, deep: place(spots, CORNER_NET['deep'] + deep))
    columns = np.linspace(wide[:, 0].min(), wide[:, 0].max(), CORNER_NET['columns'])
    back = facing(ribbon([place(np.stack([columns, np.full(CORNER_NET['columns'], level)], 1), CORNER_NET['back']) for level in (wide[:, 1].min(), wide[:, 1].max())]), (0, 0, -1))
    top, foot = np.array(CORNER[:2]), np.array(CORNER[3:1:-1])
    fins = []
    for level, lead in CORNER_FINS:
        ends = top + (foot - top) * level
        path = ends[0] + (ends[1] - ends[0]) * np.linspace(*CORNER_BLADE['run'])[:, None]
        fins.append(bar(place(path, lead), CORNER_BLADE['section']))
    return [('CornerNet', 'Mesh', both(net)), ('CornerBack', 'PanelGap', both(back)), ('CornerFins', 'Accent', both(joined(fins)))]
