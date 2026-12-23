from __future__ import annotations
from collections.abc import Callable
from math import cos, pi, sin
import numpy as np
import ponente_kit as kit
import ponente_shape as shape
from ponente_rear import ARCH, HOLE_EDGE, Piece, crossing, seam_at, shell
from ponente_side import intake, intake_field, markings

LID = dict(
    front=1.00, back=1.68, wide=.66, soft=.035, slats=6, chord=.140, rise=.012, sink=.016, thick=.0055, deep=.085, share=.72, edge=(.003, .016, 2), section=(1, 1, .3, 2),
    overlap=.012, past=.004, rows=9, side=.004, columns=41, crease=.5,
)
RING = dict(edge=.0045, ledge=.052, steps=150, calm=4, test=(.001, 1), turned=1e-4, middle=[0, 2.0, .60], lean=.004, rim=(.012, 3), ledge_edge=.6, ledge_steps=3)
LAMP = dict(drop=.0205, back=-.013, tall=.0145, thick=.012, taper=.10, end=.800)
CORE = dict(tall=.0056, thick=.0075, out=.0052)
HOUSING = dict(drop=.0215, back=-.030, tall=.043, thick=.022)
BRAKES = dict(
    count=9, start=.405, pitch=.0345, long=.0275, drop=.0395, back=-.0185, tall=.0088, thick=.006, bed=.0165, bed_back=-.0265, bed_start=.010, bed_end=.002, bed_steps=30,
    bed_deep=.016, bed_round=(.004, 2), steps=4, round=(.0016, 2),
)
PLATE = dict(sink=.052, lean=.10, top=.742, low=.468, pitch=.006, start=.3985, half=.78, gap=.006, high=.81, wide=.84, edge=.0045, edge_deep=[0, -.034, 0], edge_steps=3)
EXIT = [(.412, .712), (.700, .712), (.768, .682), (.780, .560), (.752, .512), (.452, .506)]
WINDOW = [(-.352, .714), (.352, .714), (.392, .506), (-.392, .506)]
SOFT = dict(exit=.026, window=.022, sharpest=.2)
MESH = dict(cell=.021, bar=.0036, deep=.012, sink=.030, over=.004, shroud=.004, box=(-.40, .40, .50, .72), void_x=(-.41, .41, 9), void_z=(.49, .73, 5), void=.115)
PIPE = dict(x=.160, z=.612, out=.018, tube=.0565, bead=.0074, wall=.0046, long=.16, shroud=.0745, shroud_edge=.0042, sides=56, set_in=.018, roll=.9, turn=(-80, 250, 14), inner=.052, inner_steps=4, outer_steps=6, crease=1.2)
BEAM = dict(
    high=.452, half=.835, chord=.112, thick=.024, columns=81, back=.010, sweep=.030, sweep_power=4, calm=12, drop=.020, drop_at=(.45, .84), crown=.006, crown_at=(.30, 0),
    turns=15, upper=.62, blunt=.8, tail=.35, lower=.38, lean=.16, crease=.7,
)
DIFFUSER = dict(front=1.50, fence=1.63, back=2.215, low=.118, high=.418, power=1.75, narrow=.640, wide=.742, curve=.8, flat=.2, rows=26, columns=41, flare=1.75, flare_wide=.01, bow=.03, fence_thick=.012, fence_in=.004)
FINS = dict(
    at=(.128, .372), lean=(.0, .02), thick=.0095, foot=(.112, .245), back=.012, start=.04, nose=.02, rows=22, nose_start=.3, nose_rows=5, into=.012, power=1.8, tail=.0008,
    taper=.010, thinnest=(.05, 1), foot_steps=7, side_steps=5, crease=.7,
)
FLAP = dict(
    front=2.066, back=2.352, half=.668, soft=.050, rise=.058, front_lift=.007, thick=(.012, .016, .0065), camber=.010, rows=30, columns=95, high=.8625, crown=.006,
    crown_half=.7, fall=.004, rise_power=1.12, camber_share=.6, bow=.040, bow_power=2.4, thick_at=(0, .25, 1), nose=.035, thinnest=(.02, 1), tail=.012, tail_blunt=.35,
    side=.012,
)
TUNNEL = dict(
    wheel=.43, hem=.03, back=2.215, roof=.733, far=.772, rows=22, lip_away=.005, lip_deep=.005, lip_up=.002, turn=(.35, .92), wall_in=.004, wall_back=.01, wall_up=.004,
    under_wide=1.03, under_out=.004, spine=(.40, .30), spine_drop=[0, .004, -.05], wheel_power=4, bend=[.12, .10, .52], bend_wheel=[.95, .10, .30], bend_under=[.2, .16, 0],
    bend_drop=[0, 0, -.034],
)
DUCT = dict(front=1.78, inlet=((.345, .800), (.640, .800), (.700, .770), (.690, .640), (.660, .612), (.370, .606)), points=64, rows=12, calm=3, swell=.03, swell_power=6, back=.028)
BEACON = dict(front=1.90, back=-.045, low=.272, high=.350, thick=.026, wide=.013, out=.0005, steps=5, section=(.008, .003, 3))
BELLY = dict(front=.50, high=.112, rows=(.70, .86, .94, .985, 1.02, 1.25), past=.06, half=[.925, .930, .930, .900, .780, .664, .660, .660], columns=13)
CORNER = dict(
    foot=.222, rise=.085, clear=.753, start=.30, step=.016, calm=3, tuck=.018, tuck_late=.050, back=.012, level=.30, follow=.55, rows=7, bow=[.010, .004, 0],
    lap=[-.004, 0, .010], inner_back=.02, inner_up=.035, hem=[-.006, 0, -.004], crease=.5, facing=(1, .3, 0), edge=.6, edge_deep=[-.030, 0, 0], edge_steps=3, end_in=.05,
    end_back=.03,
)
LINER = dict(across=(.955, .90, .80, .70, .668), swell=(.006, .006, .004, -.002, -.014), low=.105, turn=(-22, 214), tuck=.045, turns=44, tuck_at=(.42, .22), wall_turns=49, wall_in=.04, wall_rows=5)
SEAL = dict(back=.72, rows=57, reach=(-.065, -.02, .02), deep=.011)
RAM = dict(
    x=.36, radius=.0085, foot=(2.135, .842), head=(2.250, .8895), hinge=((2.222, .8850), (2.278, .8975)), wide=.026, tall=.015, hinge_steps=4, steps=5, sides=14, sleeve=1.55,
    round=(.004, 2), sleeve_long=.45, sleeve_steps=4,
)
TINY = 1e-9
PROFILE = dict(at=.06, low=21, short=.004, lip=.0004, keys=15, steps=140, skirt=.36, skirt_steps=40, upper=39, bow=.060)
VOID = dict(past=.02, rows=24, side=.02, columns=13, flat=.6)
GLOW = dict(fade=(.004, 1), round=.42, round_steps=3, least=.30, more=.70, full=1.1)
SLEEVE = dict(profile=((-.17, .0105), (-.055, .0105), (-.050, .009), (-.050, .0045)), lip=-.055, crease=.9)
BORE = dict(start=.052, wall=.0108, end=.20, crease=.5)
SHROUD = dict(behind=.004, long=.075, bevel=.3, turn=1.7, inner=.060, inner_wall=2.3, crease=.9)
THROAT = dict(deep=.055, wall=2.2, gap=.001, crease=.9)
STRIP = dict(half=.30, out=[0, .0012, 0], section=(.003, .0042, .0012, 2))
BRINK = dict(high=.795, back=2.03, arch=.02, seam=.012, least=20, step=.012, calm=8)
LOOK = dict(side=.4, ahead=.1, up=.25, behind=1.7, down=.9)
BED = dict(front=.58, past=.02, rows=84, canopy=2.1, gap=.012, least=.004, late=(1.75, 2.15), inner=.405, columns=15, lift=.030, lift_wide=.28, lift_full=.12)
INNER = dict(front=1.72, rows=14, foot=.006, sink=.004, top=.012, high=.80)
VANE = dict(levels=(.611,), run=(.405, .785, 25), back=.012, rise=.010, rise_start=.40, rise_long=.38, turns=11, size=(.120, .0135), blunt=.7, lean=.10, crease=.8)
VALANCE = dict(run=(-.80, .80), columns=61, top_in=.004, top_up=.004, low_out=.001, bow=.03, bow_half=.75, low_sink=.002, rows=5)


def profile(points: np.ndarray, triangles: np.ndarray) -> np.ndarray:
    rows = crossing(points, triangles, shape.CANOPY['front'] + PROFILE['at'])
    pivot = np.array([0, shape.CANOPY['pivot']])
    a, b = rows[:, 0] - pivot, rows[:, 1] - pivot
    spots = []
    for angle in np.linspace(np.radians(PROFILE['low']), pi / 2 - PROFILE['short'], shape.CANOPY['angles']):
        way = np.array([cos(angle), sin(angle)])
        one, two = way[0] * a[:, 1] - way[1] * a[:, 0], way[0] * b[:, 1] - way[1] * b[:, 0]
        hit = one * two < 0
        if hit.any():
            share = (one[hit] / (one[hit] - two[hit]))[:, None]
            spots.append(pivot + way * ((a[hit] + share * (b[hit] - a[hit])) @ way).max())
    line = np.array([*spots, (0, spots[-1][1] + PROFILE['lip'])])
    run = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    keys = np.linspace(0, run[-1], PROFILE['keys'])
    knots = np.stack([np.interp(keys, run, line[:, k]) for k in range(2)], 1)
    fine = np.linspace(0, run[-1], PROFILE['steps'])
    upper = kit.spline(keys, knots, fine)
    start, lean = upper[0], (upper[6] - upper[0]) / (upper[6][1] - upper[0][1])
    drop = np.linspace(PROFILE['skirt'], 0, PROFILE['skirt_steps'])[:-1]
    bow = PROFILE['bow']
    lower = np.stack([start[0] + bow * (1 - np.exp(lean[0] * drop / bow)), start[1] - drop], 1)
    return np.vstack([lower, upper])


class Canopy:
    def __init__(self, points: np.ndarray, triangles: np.ndarray) -> None:
        self.line = profile(points, triangles)
        self.top = float(self.line[-1, 1])

    def section(self, back: np.ndarray) -> np.ndarray:
        back = np.asarray(back, float)[:, None]
        wide, high = shape.along(shape.CANOPY_WIDE, back), shape.along(shape.CANOPY_TOP, back)
        return np.stack([self.line[None, :, 0] * wide, np.broadcast_to(back, (len(back), len(self.line))), self.line[None, :, 1] - self.top + high], -1)

    def height(self, x: np.ndarray, back: np.ndarray) -> np.ndarray:
        wide, high = shape.along(shape.CANOPY_WIDE, back), shape.along(shape.CANOPY_TOP, back)
        order = np.argsort(self.line[PROFILE['upper']:, 0])
        return np.interp(np.abs(x) / wide, self.line[PROFILE['upper']:, 0][order], self.line[PROFILE['upper']:, 1][order], right=0) - self.top + high

    def side(self, back: float, high: float) -> float:
        section = self.section(np.array([back]))[0]
        return float(np.interp(high, section[:, 2], section[:, 0]))


def canopy_half(roof: Canopy) -> list[Piece]:
    rows = np.linspace(shape.CANOPY['front'], shape.CANOPY['back'], shape.CANOPY['rows'])
    grid = roof.section(rows)
    skin = kit.draped(grid, lambda p: np.stack([p[:, 0], p[:, 1] * 0, p[:, 2] - .5], 1))
    x, y, z = skin[0].T
    front = shape.cut_at(z) + shape.CUT['gap'] - y
    half = LID['wide'] * shape.along(shape.CANOPY_WIDE, y) * LID['share']
    lid = kit.within(kit.within(LID['front'] - y, y - LID['back'], LID['soft']), x - half, LID['soft'])
    keep = np.maximum(front, -lid)
    mesh, loops = kit.trimmed(skin, keep)
    pieces: list[Piece] = [('CanopySkin', 'Graphite', mesh)]
    for edge in loops:
        pieces.append(('CanopyEdge', 'Graphite', kit.rim(edge, *LID['edge'])))
    return pieces


def seal(roof: Canopy) -> list[Piece]:
    rows = np.linspace(shape.CANOPY['front'], SEAL['back'], SEAL['rows'])
    grid = roof.section(rows)
    lines = []
    for shift in SEAL['reach']:
        line = []
        for column in np.swapaxes(grid, 0, 1):
            past = column[:, 1] - shape.cut_at(column[:, 2])
            at = float(np.interp(0, past, rows)) + shift
            line.append([np.interp(at, rows, column[:, k]) for k in range(3)])
        spots = np.array(line)
        lines.append(spots - kit.unit(spots * np.array([1, 0, 1]) - np.array([0, 0, shape.CANOPY['pivot']])) * SEAL['deep'])
    return [('RoofSeal', 'PanelGap', part) for part in kit.both(kit.draped(np.array(lines), lambda p: p - np.array([0, 0, shape.CANOPY['pivot']])))]


def louvres(roof: Canopy) -> list[Piece]:
    pieces: list[Piece] = []
    step = (LID['back'] - LID['front']) / LID['slats']
    section = kit.rounded_box(*LID['section'])
    for i in range(LID['slats']):
        start, end = LID['front'] + step * i - LID['overlap'], LID['front'] + step * (i + 1) + (LID['chord'] - step)
        rows = np.linspace(start, min(end, LID['back'] + LID['past']), LID['rows'])
        share = np.linspace(0, 1, len(rows))
        half = LID['wide'] * shape.along(shape.CANOPY_WIDE, rows) * LID['share'] + LID['side']
        across = np.linspace(-1, 1, LID['columns'])
        x = half[:, None] * across[None]
        lift = -LID['sink'] + (LID['sink'] + LID['rise']) * share
        top = np.stack([x, np.broadcast_to(rows[:, None], x.shape), roof.height(x, rows[:, None]) + lift[:, None]], -1)
        low = top - np.array([0, 0, LID['thick']])
        closed = np.concatenate([top, low[::-1]], 0)
        pieces.append(('Louvre', 'Graphite', kit.creased(closed.reshape(-1, 3), kit.grid_faces(len(closed), closed.shape[1]), LID['crease'])))
        nose = np.stack([top[-1], low[-1]])
        pieces.append(('Louvre', 'Graphite', kit.draped(nose, (0, 1, 0))))
    rows = np.linspace(LID['front'] - VOID['past'], LID['back'] + VOID['past'], VOID['rows'])
    half = LID['wide'] * shape.along(shape.CANOPY_WIDE, rows) * LID['share'] + VOID['side']
    x = half[:, None] * np.linspace(-1, 1, VOID['columns'])[None]
    floor = np.stack([x, np.broadcast_to(rows[:, None], x.shape), roof.height(x * VOID['flat'], rows[:, None]) - LID['deep']], -1)
    pieces.append(('LidVoid', 'PanelGap', kit.draped(floor, (0, 0, 1))))
    return pieces


def ring_line(grid: np.ndarray, reach: float, steps: int) -> tuple[np.ndarray, np.ndarray]:
    ring = grid[-1, ::-1]
    run = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    spots = np.linspace(0, reach, steps)
    line = np.stack([np.interp(spots, run, ring[:, k]) for k in range(3)], 1)
    line = kit.smoothed(line, False, RING['calm'])
    way = kit.unit(np.gradient(line, axis=0) * np.array([1, 0, 1]))
    inward = np.stack([way[:, 2], np.zeros(steps), -way[:, 0]], 1)
    return line, inward


def whole(line: np.ndarray) -> np.ndarray:
    flip = np.array([-1., 1, 1])
    return np.vstack([line[:0:-1] * flip, line])


def lamps(grid: np.ndarray) -> list[Piece]:
    line, inward = ring_line(grid, LAMP['end'], RING['steps'])
    run = np.linspace(0, LAMP['end'], RING['steps'])
    fade = np.sqrt(np.clip((LAMP['end'] - run) / LAMP['taper'], *GLOW['fade']))
    fade = np.minimum(1, fade)
    sizes = np.concatenate([fade[:0:-1], fade])
    inner = whole(inward)
    pieces: list[Piece] = []
    for name, material, spec, out in (('LampHousing', 'LampHousing', HOUSING, 0), ('LampLens', 'Taillight', LAMP, 0), ('LampCore', 'TailCore', CORE, CORE['out'])):
        drop, back = spec.get('drop', LAMP['drop']), spec.get('back', LAMP['back']) + out
        path = whole(line + inward * drop + np.array([0, back, 0]))
        section = kit.rounded_box(spec['thick'], spec['tall'], min(spec['thick'], spec['tall']) * GLOW['round'], GLOW['round_steps'])
        scale = np.stack([np.ones(len(path)), sizes if material != 'LampHousing' else GLOW['least'] + GLOW['more'] * np.minimum(1, sizes * GLOW['full'])], 1)
        pieces.append((name, material, kit.swept(path, section, inner, scale)))
    return pieces


def brakes(grid: np.ndarray) -> list[Piece]:
    line, inward = ring_line(grid, LAMP['end'], RING['steps'])
    run = np.linspace(0, LAMP['end'], RING['steps'])

    def path(start: float, end: float, back: float, steps: int) -> np.ndarray:
        spots = np.linspace(start, end, steps)
        at = line + inward * BRAKES['drop'] + np.array([0, back, 0])
        return np.stack([np.interp(spots, run, at[:, k]) for k in range(3)], 1)

    up = np.array([0, 0, 1.])
    end = BRAKES['start'] + BRAKES['pitch'] * BRAKES['count']
    pieces: list[Piece] = [('BrakeBed', 'LampHousing', kit.swept(path(BRAKES['start'] - BRAKES['bed_start'], end + BRAKES['bed_end'], BRAKES['bed_back'], BRAKES['bed_steps']), kit.rounded_box(BRAKES['bed_deep'], BRAKES['bed'], *BRAKES['bed_round']), up))]
    for i in range(BRAKES['count']):
        start = BRAKES['start'] + BRAKES['pitch'] * i
        pieces.append(('BrakeBlock', 'BrakeLens', kit.swept(path(start, start + BRAKES['long'], BRAKES['back'], BRAKES['steps']), kit.rounded_box(BRAKES['thick'], BRAKES['tall'], *BRAKES['round']), up)))
    return [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]


def ring_edge(grid: np.ndarray, normals: np.ndarray) -> list[Piece]:
    line, ways = grid[-1], normals.reshape(grid.shape)[-1]
    edge = (line[::-1], ways[::-1], False)
    test = kit.rim(edge, RING['edge'], *RING['test'])
    if test[0][:, 1].max() < line[:, 1].max() + RING['turned']:
        edge = (line, ways, False)
    middle = np.array(RING['middle'])

    def wall(points: np.ndarray, _: np.ndarray) -> np.ndarray:
        sink = np.tile(np.array([0, -RING['ledge'], 0]), (len(points), 1))
        return sink + kit.unit((middle - points) * np.array([1, 0, 1])) * RING['lean']

    return [('RingEdge', 'Paint', kit.rim(edge, RING['edge'], *RING['rim'], tongue=True)), ('RingLedge', 'LampHousing', kit.rim(edge, RING['edge'] * RING['ledge_edge'], wall, RING['ledge_steps']))]


def back_at(grid: np.ndarray, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    ring = grid[-1, 48:]
    order = np.argsort(ring[:, 0])
    return np.interp(np.abs(x), ring[order, 0], ring[order, 1]) - PLATE['sink'] - PLATE['lean'] * (PLATE['top'] - z)


def sheet(grid: np.ndarray, field: Callable[[np.ndarray, np.ndarray], np.ndarray], low: float, high: float, half: float, sink: float, pitch: float) -> tuple[kit.Mesh, list]:
    x, z = np.meshgrid(np.arange(-half, half + pitch, pitch), np.arange(low, high + pitch, pitch))
    points = np.stack([x, back_at(grid, x, z) - sink, z], -1)
    return kit.trimmed(kit.draped(points, (0, 1, 0)), field(x, z).reshape(-1))


def fascia(grid: np.ndarray) -> list[Piece]:
    ring = grid[-1]
    loop = np.vstack([ring[:, [0, 2]], ring[::-1][1:, [0, 2]] * np.array([-1, 1])])
    outline = np.vstack([loop, [(-PLATE['half'], PLATE['low']), (PLATE['half'], PLATE['low'])]])

    def plate(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        body = np.maximum(kit.outline_field(x, z, outline[::3]) - PLATE['gap'], PLATE['low'] - z)
        ways = kit.outline_field(np.abs(x), z, inset(EXIT, SOFT['exit'])) - SOFT['exit']
        window = kit.outline_field(x, z, inset(WINDOW, SOFT['window'])) - SOFT['window']
        return np.maximum(body, -np.minimum(ways, window))

    skin, loops = sheet(grid, plate, PLATE['start'], PLATE['high'], PLATE['wide'], 0, PLATE['pitch'])
    pieces: list[Piece] = [('Fascia', 'Accent', skin)]
    for edge in loops:
        pieces.append(('FasciaEdge', 'Accent', kit.rim(edge, PLATE['edge'], np.array(PLATE['edge_deep']), PLATE['edge_steps'])))
    return pieces


def inset(corners: list[tuple[float, float]], by: float) -> np.ndarray:
    ring = np.array(corners, float)
    before, after = kit.unit(ring - np.roll(ring, 1, 0)), kit.unit(np.roll(ring, -1, 0) - ring)
    turn = np.sign((before[:, 0] * after[:, 1] - before[:, 1] * after[:, 0]).sum())
    left, right = np.stack([-before[:, 1], before[:, 0]], 1) * turn, np.stack([-after[:, 1], after[:, 0]], 1) * turn
    bisect = kit.unit(left + right)
    return ring + bisect * (by / np.maximum((bisect * left).sum(1), SOFT['sharpest']))[:, None]


def grille(grid: np.ndarray) -> list[Piece]:
    shut = inset(WINDOW, -MESH['over'])

    def shown(x: float, z: float) -> bool:
        return float(kit.outline_field(np.array([x]), np.array([z]), shut)[0]) < 0 and np.hypot(abs(x) - PIPE['x'], z - PIPE['z']) > PIPE['shroud'] - MESH['shroud']

    mesh = kit.honeycomb(shown, lambda x, z: float(back_at(grid, np.array(x), np.array(z))) - MESH['sink'], MESH['box'], MESH['cell'], MESH['bar'], MESH['deep'], 1)
    void_x, void_z = np.meshgrid(np.linspace(*MESH['void_x']), np.linspace(*MESH['void_z']))
    void = np.stack([void_x, back_at(grid, void_x, void_z) - MESH['void'], void_z], -1)
    return [('Grille', 'Mesh', mesh), ('GrilleVoid', 'PanelGap', kit.draped(void, (0, 1, 0)))]


def exhausts(grid: np.ndarray) -> list[Piece]:
    tip = float(back_at(grid, np.array(PIPE['x']), np.array(PIPE['z']))) + PLATE['sink'] - PIPE['set_in'] + PIPE['out']
    centre = (PIPE['x'], tip, PIPE['z'])
    r, wall, bead = PIPE['tube'], PIPE['wall'], PIPE['bead']
    roll = [(-bead + bead * sin(a), r - wall / 2 + bead * .5 * (1 + cos(a)) * PIPE['roll']) for a in np.radians(np.linspace(*PIPE['turn']))]
    inner = [(d, r - wall) for d in np.linspace(-PIPE['inner'], -bead * 2, PIPE['inner_steps'])]
    outer = [(d, r) for d in np.linspace(-bead * 2, -PIPE['long'], PIPE['outer_steps'])]
    pieces: list[Piece] = []
    tube = kit.spun([*outer[::-1], *roll, *inner[::-1]], centre, (0, 1, 0), PIPE['sides'], PIPE['crease'])
    sleeve = kit.spun([*((d, r - thin) for d, thin in SLEEVE['profile']), (SLEEVE['lip'], r - wall)], centre, (0, 1, 0), PIPE['sides'], SLEEVE['crease'])
    bore = kit.spun([(-BORE['start'], r - BORE['wall']), (-BORE['end'], r - BORE['wall']), (-BORE['end'], 0)], centre, (0, 1, 0), PIPE['sides'], BORE['crease'])
    s, e = PIPE['shroud'], PIPE['shroud_edge']
    back = -PIPE['out'] - SHROUD['behind']
    shroud = kit.spun([
        (back - SHROUD['long'], s), (back - e, s), (back - e * SHROUD['bevel'], s - e * SHROUD['bevel']), (back, s - e), (back - e * SHROUD['bevel'], s - e * SHROUD['turn']),
        (back - e, s - e * 2), (back - SHROUD['inner'], s - e * SHROUD['inner_wall']),
    ], centre, (0, 1, 0), PIPE['sides'], SHROUD['crease'])
    throat = kit.spun([(back - THROAT['deep'], s - e * THROAT['wall']), (back - THROAT['deep'], r + THROAT['gap'])], centre, (0, 1, 0), PIPE['sides'], THROAT['crease'])
    for name, material, mesh in (('Tip', 'TipMetal', tube), ('TipSleeve', 'TipHousing', sleeve), ('TipBore', 'PanelGap', bore), ('TipShroud', 'TipHousing', shroud), ('TipThroat', 'PanelGap', throat)):
        pieces += [(name, material, part) for part in kit.both(mesh)]
    return pieces


def beam(grid: np.ndarray) -> list[Piece]:
    x = np.linspace(-BEAM['half'], BEAM['half'], BEAM['columns'])
    ring = grid[-1, 16:]
    order = np.argsort(ring[:, 0])
    y = np.interp(np.abs(x), ring[order, 0], ring[order, 1]) - BEAM['back'] - BEAM['sweep'] * (np.abs(x) / BEAM['half']) ** BEAM['sweep_power']
    y = kit.smoothed(np.stack([x, y], 1), False, BEAM['calm'])[:, 1]
    z = BEAM['high'] - BEAM['drop'] * kit.ramp(*BEAM['drop_at'], np.abs(x)) + BEAM['crown'] * kit.ramp(*BEAM['crown_at'], np.abs(x))
    chord, thick = BEAM['chord'], BEAM['thick']
    turn = np.linspace(0, pi, BEAM['turns'])
    top = [(-chord * (.5 - .5 * cos(a)), thick * (BEAM['upper'] * (sin(a) ** BEAM['blunt']) * (1 - BEAM['tail'] * (.5 - .5 * cos(a))))) for a in turn]
    low = [(-chord * (.5 - .5 * cos(a)), -thick * BEAM['lower'] * (sin(a) ** BEAM['blunt'])) for a in turn[::-1]]
    section = np.array(top[:-1] + low[:-1])
    points = np.stack([np.stack([np.full(len(section), sx), sy + section[:, 0], sz + section[:, 1] - section[:, 0] * -BEAM['lean']], 1) for sx, sy, sz in zip(x, y, z)])
    return [('Beam', 'Accent', kit.creased(points.reshape(-1, 3), kit.grid_faces(len(x), len(section), True), BEAM['crease']))]


def ramp_at(back: np.ndarray) -> np.ndarray:
    share = np.clip((back - DIFFUSER['front']) / (DIFFUSER['back'] - DIFFUSER['front']), 0, 1)
    return DIFFUSER['low'] + (DIFFUSER['high'] - DIFFUSER['low']) * (share ** DIFFUSER['power'] * DIFFUSER['curve'] + share * DIFFUSER['flat'] * share)


def diffuser() -> list[Piece]:
    rows, across = np.linspace(DIFFUSER['front'], DIFFUSER['back'], DIFFUSER['rows']), np.linspace(-1, 1, DIFFUSER['columns'])
    wide = np.interp(rows, (DIFFUSER['front'], DIFFUSER['flare'], DIFFUSER['back']), (DIFFUSER['narrow'], DIFFUSER['narrow'] + DIFFUSER['flare_wide'], DIFFUSER['wide']))
    x = wide[:, None] * across[None]
    points = np.stack([x, np.broadcast_to(rows[:, None], x.shape) - DIFFUSER['bow'] * across[None] ** 2, np.broadcast_to(ramp_at(rows)[:, None], x.shape)], -1)
    pieces: list[Piece] = [('Diffuser', 'Undertray', kit.draped(points, (0, 0, -1)))]
    for at, lean in zip(FINS['at'], FINS['lean']):
        pieces += [('Fin', 'Accent', part) for part in kit.both(fin(at, lean, FINS['thick']))]
    side = fin(.0, .0, DIFFUSER['fence_thick'], DIFFUSER['fence'], .0)
    shifted = side[0].copy()
    shifted[:, 0] += np.interp(shifted[:, 1], rows, wide) - DIFFUSER['fence_in']
    pieces += [('Fence', 'Accent', part) for part in kit.both((shifted, side[1], side[2]))]
    return pieces


def fin(at: float, lean: float, thick: float, front: float = DIFFUSER['front'] + FINS['start'], back: float = FINS['back']) -> kit.Mesh:
    rows = np.concatenate([np.linspace(front, DIFFUSER['back'] + back - FINS['nose'], FINS['rows']), DIFFUSER['back'] + back - FINS['nose'] + FINS['nose'] * np.sin(np.linspace(FINS['nose_start'], pi / 2, FINS['nose_rows']))])
    share = (rows - front) / (rows[-1] - front)
    high = ramp_at(np.minimum(rows, DIFFUSER['back'])) + FINS['into']
    low = FINS['foot'][0] + (FINS['foot'][1] - FINS['foot'][0]) * share ** FINS['power']
    nose = np.concatenate([np.zeros(FINS['rows']), FINS['nose'] * (1 - np.cos(np.linspace(FINS['nose_start'], pi / 2, FINS['nose_rows'])))])
    high, low = high - nose, low + nose
    half = thick / 2 * np.sqrt(np.clip(np.minimum(1, (rows[-1] + FINS['tail'] - rows) / FINS['taper']), *FINS['thinnest']))
    ring = []
    for y, top, foot, h in zip(rows, high, low, half):
        turn = np.linspace(0, pi, FINS['foot_steps'])
        base = [(h * cos(a), foot + h - h * sin(a)) for a in turn]
        middle = [(-h, z) for z in np.linspace(foot + h, top, FINS['side_steps'])[1:]] + [(h, z) for z in np.linspace(top, foot + h, FINS['side_steps'])[:-1]]
        ring.append([(at + dx + lean * (z - foot), y, z) for dx, z in base + middle])
    points = np.array(ring)
    body = kit.creased(points.reshape(-1, 3), kit.grid_faces(len(points), points.shape[1], True), FINS['crease'])
    last = points[-1]
    middle = last.mean(0, keepdims=True)
    count = len(last)
    cap = kit.faced(np.vstack([last, middle]), np.tile((0, 1., 0), (count + 1, 1)), np.stack([np.full(count, count), np.arange(count), (np.arange(count) + 1) % count], 1))
    return kit.joined([body, cap])


def flap() -> list[Piece]:
    rows = FLAP['rows']
    share = np.linspace(0, 1, rows)
    turn = np.linspace(0, 1, FLAP['columns']) * 2 - 1
    y = FLAP['front'] + (FLAP['back'] - FLAP['front']) * share
    corner = FLAP['soft']
    tuck = np.where(share < .5, np.maximum(0, corner - share * (FLAP['back'] - FLAP['front'])), np.maximum(0, corner - (1 - share) * (FLAP['back'] - FLAP['front'])))
    half = FLAP['half'] - (corner - np.sqrt(np.maximum(corner ** 2 - tuck ** 2, 0)))
    x = half[:, None] * turn[None]
    deck = FLAP['high'] + FLAP['crown'] * (np.abs(x) / FLAP['crown_half']) ** 2 - FLAP['fall'] * share[:, None]
    lift = FLAP['front_lift'] + FLAP['rise'] * share[:, None] ** FLAP['rise_power'] + FLAP['camber'] * np.sin(pi * share[:, None]) * FLAP['camber_share']
    bow = -FLAP['bow'] * (np.abs(x) / FLAP['half']) ** FLAP['bow_power']
    top = np.stack([x, y[:, None] + bow * share[:, None], deck + lift], -1)
    front, middle, tail = FLAP['thick']
    thick = np.interp(share, FLAP['thick_at'], (front, middle, tail))
    edge = np.sqrt(np.clip(np.minimum(share / FLAP['nose'], 1), *FLAP['thinnest'])) * np.sqrt(np.clip(np.minimum((1 - share) / FLAP['tail'] + FLAP['tail_blunt'], 1), *FLAP['thinnest']))
    side = np.sqrt(np.clip((1 - np.abs(turn)) / FLAP['side'], *FLAP['thinnest']))
    body = thick[:, None] * edge[:, None] * side[None]
    low = top - np.stack([np.zeros_like(body), np.zeros_like(body), body], -1)
    upper = kit.draped(top, (0, 0, 1))
    under = kit.draped(low, (0, 0, -1))
    ends = []
    for a, b, way in ((top[0], low[0], (0, -1, 0)), (top[-1], low[-1], (0, 1, 0)), (top[:, 0], low[:, 0], (-1, 0, 0)), (top[:, -1], low[:, -1], (1, 0, 0))):
        ends.append(kit.draped(np.stack([a, b]), way))
    line = (top[-1] + low[-1]) / 2
    keep = np.abs(line[:, 0]) < STRIP['half']
    strip = kit.swept(line[keep] + np.array(STRIP['out']), kit.rounded_box(*STRIP['section']), (0, 0, 1))
    pieces: list[Piece] = [('FlapTop', 'Paint', upper), ('FlapUnder', 'Paint', under), *(('FlapEdge', 'Accent', end) for end in ends), ('FlapBrake', 'BrakeLens', strip)]
    a, b = np.array([RAM['x'], *RAM['foot']]), np.array([RAM['x'], *RAM['head']])
    hinge = np.linspace((RAM['x'], *RAM['hinge'][0]), (RAM['x'], *RAM['hinge'][1]), RAM['hinge_steps'])
    path = np.linspace(a, b, RAM['steps'])
    ring = kit.oval(RAM['radius'], RAM['radius'], RAM['sides'])
    sleeve = kit.oval(RAM['radius'] * RAM['sleeve'], RAM['radius'] * RAM['sleeve'], RAM['sides'])
    pieces += [('RamHinge', 'Trim', part) for part in kit.both(kit.swept(hinge, kit.rounded_box(RAM['wide'], RAM['tall'], *RAM['round']), (0, 0, 1)))]
    pieces += [('Ram', 'Chrome', part) for part in kit.both(kit.swept(path, ring, (0, 0, 1)))]
    pieces += [('RamSleeve', 'Trim', part) for part in kit.both(kit.swept(np.linspace(a, a + (b - a) * RAM['sleeve_long'], RAM['sleeve_steps']), sleeve, (0, 0, 1)))]
    return pieces


def channel(roof: Canopy, info: dict) -> list[Piece]:
    pieces: list[Piece] = []
    for line, normals, closed in info['brinks']:
        x, y, z = line.T
        arch = np.abs(np.hypot(y - shape.HUB, z - ARCH['high']) - ARCH['radius'])
        open_edge = (z > BRINK['high']) & (y < BRINK['back']) & (arch > BRINK['arch']) & (y > seam_at(z) + BRINK['seam'])
        runs = np.flatnonzero(open_edge)
        if len(runs) < BRINK['least']:
            continue
        if closed:
            turn = int(np.flatnonzero(~open_edge)[0])
            line, normals, open_edge = (np.roll(item, -turn, 0) for item in (line, normals, open_edge))
            runs = np.flatnonzero(open_edge)
        run = np.arange(runs[0], runs[-1] + 1)
        spots, ways = kit.spaced(line[run], normals[run], False, BRINK['step'])
        spots = kit.smoothed(spots, False, 2)
        if spots[0, 1] > spots[-1, 1]:
            spots, ways = spots[::-1], ways[::-1]
        calm = kit.smoothed(spots, False, BRINK['calm'])
        tangent = kit.unit(np.gradient(calm, axis=0))
        away = kit.unit(np.cross(tangent, ways))
        inward = np.array([-1, 0, 0]) * np.sign(spots[:, :1])
        away = away * np.sign((away * (inward + np.array([0, -1, 0]))).sum(1, keepdims=True))
        lip = spots + away * TUNNEL['lip_away'] - ways * TUNNEL['lip_deep'] + np.array([0, 0, -HOLE_EDGE['deep'] + TUNNEL['lip_up']])
        turn = kit.ramp(*TUNNEL['turn'], np.abs(tangent[:, 0]))[:, None]
        side_y = lip[:, 1]
        floor = shape.along(shape.FLOOR, side_y)
        shoulder = np.stack([np.minimum(shape.along(shape.WALL, side_y), lip[:, 0] - TUNNEL['wall_in']), side_y + TUNNEL['wall_back'], floor + TUNNEL['wall_up']], 1)
        under = np.stack([np.minimum(lip[:, 0] * TUNNEL['under_wide'] + TUNNEL['under_out'], TUNNEL['far']), np.full(len(lip), TUNNEL['back']), np.full(len(lip), TUNNEL['roof'])], 1)
        spine = kit.ramp(*TUNNEL['spine'], np.abs(lip[:, 0]))[:, None]
        turn = turn * (1 - spine)
        target = (shoulder * (1 - turn) + under * turn) * (1 - spine) + (lip + np.array(TUNNEL['spine_drop'])) * spine
        close = np.exp(-((side_y - shape.HUB) / TUNNEL['wheel']) ** TUNNEL['wheel_power'])[:, None]
        bend = lip + (target - lip) * (np.array(TUNNEL['bend']) * (1 - close) + np.array(TUNNEL['bend_wheel']) * close) * (1 - turn) + turn * ((target - lip) * np.array(TUNNEL['bend_under']) + np.array(TUNNEL['bend_drop']))
        share = np.linspace(0, 1, TUNNEL['rows'])[:, None, None]
        wall = lip * (1 - share) ** 2 + 2 * bend * share * (1 - share) + target * share ** 2
        wall = np.concatenate([wall, (target + np.array([0, 0, -TUNNEL['hem']]))[None]])
        pieces.append(('TunnelWall', 'Paint', kit.draped(wall, lambda p: np.stack([-p[:, 0] * LOOK['side'], p[:, 1] * 0 - LOOK['ahead'], LOOK['up'] - (p[:, 1] > LOOK['behind']) * LOOK['down']], 1))))
    rows = np.linspace(BED['front'], TUNNEL['back'] + BED['past'], BED['rows'])
    level = shape.along(shape.FLOOR, rows)
    inner = np.array([roof.side(min(back, BED['canopy']), high) for back, high in zip(rows, level)]) - BED['gap']
    outer = np.maximum(shape.along(shape.WALL, rows), inner + BED['least'])
    late = kit.ramp(*BED['late'], rows)
    inner = inner * (1 - late) + BED['inner'] * late
    share = np.linspace(0, 1, BED['columns'])
    lift = BED['lift'] * ((1 - np.clip(share / BED['lift_wide'], 0, 1)) ** 2 + (1 - np.clip((1 - share) / BED['lift_wide'], 0, 1)) ** 2)
    floor = np.stack([inner[:, None] + (outer - inner)[:, None] * share, np.broadcast_to(rows[:, None], (len(rows), len(share))), level[:, None] + lift * np.clip((outer - inner) / BED['lift_full'], 0, 1)[:, None]], -1)
    pieces.append(('TunnelFloor', 'Undertray', kit.draped(floor, (0, 0, 1))))
    back = np.linspace(INNER['front'], TUNNEL['back'] + BED['past'], INNER['rows'])
    late = kit.ramp(*BED['late'], back)
    foot = np.array([roof.side(min(b, BED['canopy']), h) for b, h in zip(back, shape.along(shape.FLOOR, back))]) * (1 - late) + BED['inner'] * late
    side = np.stack([np.stack([foot - INNER['foot'], back, shape.along(shape.FLOOR, back) - INNER['sink']], 1), np.stack([foot - INNER['top'], back, np.full(len(back), INNER['high'])], 1)])
    pieces.append(('TunnelInner', 'Graphite', kit.draped(side, (1, 0, 0))))
    return pieces


def vanes(grid: np.ndarray) -> list[Piece]:
    pieces: list[Piece] = []
    for level in VANE['levels']:
        x = np.linspace(*VANE['run'])
        y = back_at(grid, x, np.full(len(x), level)) - VANE['back']
        z = level + VANE['rise'] * (x - VANE['rise_start']) / VANE['rise_long']
        turn = np.linspace(0, pi, VANE['turns'])
        chord, thick = VANE['size']
        top = [(-chord * (.5 - .5 * cos(a)), thick * .5 * sin(a) ** VANE['blunt']) for a in turn]
        section = np.array(top[:-1] + [(d, -h) for d, h in top[::-1]][:-1])
        points = np.stack([np.stack([np.full(len(section), sx), sy + section[:, 0], sz + section[:, 1] + section[:, 0] * VANE['lean']], 1) for sx, sy, sz in zip(x, y, z)])
        pieces.append(('Vane', 'Paint', kit.creased(points.reshape(-1, 3), kit.grid_faces(len(x), len(section), True), VANE['crease'])))
    return [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]


def ducts(grid: np.ndarray) -> list[Piece]:
    turn = np.linspace(0, 2 * pi, DUCT['points'], endpoint=False)

    def loop(corners: np.ndarray) -> np.ndarray:
        middle = corners.mean(0)
        edge = corners - middle
        ahead = np.roll(edge, -1, 0)
        spots = []
        for angle in turn:
            way = np.array([cos(angle), sin(angle)])
            one, two = way[0] * edge[:, 1] - way[1] * edge[:, 0], way[0] * ahead[:, 1] - way[1] * ahead[:, 0]
            share = one / np.where(np.abs(one - two) < TINY, TINY, one - two)
            spot = edge + share[:, None] * (ahead - edge)
            along = np.where((one * two <= 0), spot @ way, -1)
            spots.append(middle + way * along.max())
        ring = np.array(spots)
        for _ in range(DUCT['calm']):
            ring = (np.roll(ring, 1, 0) + 2 * ring + np.roll(ring, -1, 0)) / 4
        return ring

    outlet, inlet = loop(np.array(EXIT)), loop(np.array(DUCT['inlet']))
    rows = []
    for share in np.linspace(0, 1, DUCT['rows']):
        blend = kit.ease(np.array(share))
        ring = outlet * (1 - blend) + inlet * blend
        ring = ring.mean(0) + (ring - ring.mean(0)) * (1 + DUCT['swell'] * (1 - share) ** DUCT['swell_power'])
        start = back_at(grid, ring[:, 0], ring[:, 1]) - DUCT['back']
        rows.append(np.stack([ring[:, 0], start * (1 - share) + DUCT['front'] * share, ring[:, 1]], 1))
    points = np.array(rows)
    centre = points.mean(1)
    mesh = kit.draped(points, lambda p: centre[np.argmin(np.abs(p[:, 1:2] - centre[None, :, 1]), 1)] - p, True)
    return [('Duct', 'Accent', part) for part in kit.both(mesh)]


def beacon() -> list[Piece]:
    low, high, back = BEACON['low'], BEACON['high'], DIFFUSER['back'] + BEACON['back']
    line = np.array([(0, back + BEACON['out'], z) for z in np.linspace(low, high, BEACON['steps'])])
    return [('Fin', 'Accent', fin(0, 0, BEACON['thick'], BEACON['front'], BEACON['back'])), ('Beacon', 'BrakeLens', kit.swept(line, kit.rounded_box(BEACON['wide'], *BEACON['section']), (0, 1, 0)))]


def liner() -> list[Piece]:
    turn = np.linspace(np.radians(LINER['turn'][0]), np.radians(LINER['turn'][1]), LINER['turns'])
    radii = ARCH['radius'] + np.array(LINER['swell'])
    points = np.stack([np.stack([np.full(len(turn), x), shape.HUB + r * np.cos(turn), ARCH['high'] + r * np.sin(turn)], 1) for x, r in zip(LINER['across'], radii)])
    points[0, :, 0] -= LINER['tuck'] * kit.ramp(*LINER['tuck_at'], points[0, :, 2])
    roof = kit.draped(points, lambda p: np.stack([p[:, 0] * 0, shape.HUB - p[:, 1], ARCH['high'] - p[:, 2]], 1))
    around = np.linspace(0, 2 * pi, LINER['wall_turns'])
    wall = np.stack([np.stack([np.full(len(around), LINER['across'][-1]), shape.HUB + s * np.cos(around), np.maximum(LINER['low'], ARCH['high'] + s * np.sin(around))], 1) for s in np.linspace(LINER['wall_in'], radii[-1], LINER['wall_rows'])])
    return [('ArchLiner', 'PanelGap', part) for mesh in (roof, kit.draped(wall, (1, 0, 0))) for part in kit.both(mesh)]


def belly() -> list[Piece]:
    rows = np.array([BELLY['front'], *BELLY['rows'], DIFFUSER['front'] + BELLY['past']])
    half = np.array(BELLY['half'])
    points = np.stack([np.stack([h * np.linspace(-1, 1, BELLY['columns']), np.full(BELLY['columns'], y), np.full(BELLY['columns'], BELLY['high'])], 1) for y, h in zip(rows, half)])
    return [('Belly', 'Undertray', kit.draped(points, (0, 0, -1)))]


def corner(grid: np.ndarray) -> list[Piece]:
    edge = grid[:, 0]
    late = edge[edge[:, 1] > shape.HUB + CORNER['start']]
    line, _ = kit.spaced(late, np.tile((0, 0, 1.), (len(late), 1)), False, CORNER['step'])
    line = kit.smoothed(line, False, CORNER['calm'])
    share = np.linspace(0, 1, len(line))
    foot = np.stack([np.maximum(line[:, 0] - CORNER['tuck'] - CORNER['tuck_late'] * share, CORNER['clear']), line[:, 1] - CORNER['back'] * share, CORNER['foot'] + CORNER['rise'] * share + (line[:, 2] - CORNER['level']) * CORNER['follow']], 1)
    row = np.linspace(0, 1, CORNER['rows'])[:, None, None]
    bow = np.array(CORNER['bow']) * np.sin(row * pi)
    skirt = line * (1 - row) + foot * row + bow + np.array(CORNER['lap']) * (1 - row)
    inner = np.stack([np.full(len(line), CORNER['clear']), foot[:, 1] - CORNER['inner_back'], foot[:, 2] + CORNER['inner_up']], 1)
    under = np.stack([foot, foot + np.array(CORNER['hem']), inner])
    opened = lambda mesh: kit.trimmed(mesh, ARCH['radius'] - np.hypot(mesh[0][:, 1] - shape.HUB, mesh[0][:, 2] - ARCH['high']))
    points, normals, triangles = kit.creased(under.reshape(-1, 3), kit.grid_faces(3, len(line)), CORNER['crease'])
    skin, cuts = opened(kit.draped(skirt, CORNER['facing']))
    pieces: list[Piece] = [('CornerSkirt', 'Accent', skin), ('CornerUnder', 'Undertray', opened(kit.faced(points, np.where(normals[:, 2:] > 0, -normals, normals), triangles))[0])]
    pieces += [('CornerEdge', 'Accent', kit.rim(cut, ARCH['edge'] * CORNER['edge'], np.array(CORNER['edge_deep']), CORNER['edge_steps'])) for cut in cuts]
    end = skirt[:, -1]
    tail = np.stack([end, np.stack([np.maximum(end[:, 0] - CORNER['end_in'], CORNER['clear']), end[:, 1] - CORNER['end_back'], end[:, 2]], 1)])
    pieces.append(('CornerEnd', 'Accent', kit.draped(tail, (0, 1, 0))))
    return [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]


def valance(grid: np.ndarray) -> list[Piece]:
    x = np.linspace(*VALANCE['run'], VALANCE['columns'])
    top = np.stack([x, back_at(grid, x, np.full(VALANCE['columns'], PLATE['low'])) - VALANCE['top_in'], np.full(VALANCE['columns'], PLATE['low'] + VALANCE['top_up'])], 1)
    low = np.stack([x, np.full(VALANCE['columns'], DIFFUSER['back'] + VALANCE['low_out']) - VALANCE['bow'] * (x / VALANCE['bow_half']) ** 2, np.full(VALANCE['columns'], DIFFUSER['high'] - VALANCE['low_sink'])], 1)
    share = np.linspace(0, 1, VALANCE['rows'])[:, None, None]
    return [('Valance', 'Undertray', kit.draped(top * (1 - share) + low * share, (0, 1, 0)))]


def rear(door: kit.Mesh, roof: Canopy) -> list[Piece]:
    pieces, info = shell(door, roof, intake_field)
    grid = info['grid']
    made: list[Piece] = [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]
    made += [(name, material, part) for name, material, mesh in [*canopy_half(roof), *channel(roof, info), *ring_edge(grid, info['normals'])] for part in kit.both(mesh)]
    made += [*seal(roof), *louvres(roof), *lamps(grid), *brakes(grid), *fascia(grid), *grille(grid), *exhausts(grid), *beam(grid), *vanes(grid), *diffuser(), *flap(), *liner(), *belly(), *corner(grid), *valance(grid), *intake(grid), *markings(door, grid), *ducts(grid), *beacon()]
    return made
