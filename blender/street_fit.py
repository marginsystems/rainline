from __future__ import annotations
from collections.abc import Sequence
from dataclasses import dataclass, replace
import numpy as np
from street_kernel import Array, Block, Mesh, blocks, box, cast, clip, fan, lathe, moved, netted, outline, quads, refined, rounded, settle, shaped, solid, spaced, swept, turned, unit
from street_skin import DIVE, VIEWS, Loop, Skin, edged, inside, parted, pushed, relief, shifted

PLATE = dict(width=.52, height=.112, corner=.008, steps=4, frame=1.022, edge=.005, face=.0065, rear=.018, rear_far=-.002, front=-.004, root=.045)
FINE = dict(lamp=.0042, slats=.008, handle=.004, rounds=5)
LENS = dict(seam=.0022, sunk=.0012)
EYE = dict(way=(.35, .3, 1), deep=.036, steps=22, ring=((.002, .007), (.012, .006), (.013, .002), (.006, 0)), crease=.4, bulge=.62, ahead=.002, rows=5, smooth=1.2)
OPENING = dict(back=(0, 0, -.046), far=.012, slat=(.010, .034), bevel=.002)
HANDLE = dict(cup=(.088, .021, .018), bar=(.080, .0115, .010), near=(.2, .1), side=.5, least=12, hollow=1.5, deep=.016, crease=1.2, proud=(-.012, -.002), bevel=.005)
EGG = dict(half=(.088, .058, .072), taper=(.22, .10), narrow=.16, skew=.012, lean=.10, corner=.042, edge=.062, room=.03, cell=.011, cut=.022, lower=.036)
PANE = dict(size=.93, deep=.007, lip=.97, proud=.002, aim=(.18, .02, -1.))
STALK = dict(path=((-.150, -.098, .012), (-.105, -.078, .010), (-.055, -.055, .004)), size=(.034, .014), steps=10, crease=1.2, scale=((1.15, 1.5), (1, 1.1), (1, 1)))
STAND = .03
INLAY = dict(walls=.004, least=12, sure=.003, under=.002)
RECESS = dict(low=(-1, .3, -9), high=(2, 1.2), deep=.020)
REFLECTOR = dict(low=(.3, .25, -9), high=(2, .6), behind=.3, deep=.0005, walls=.002)
FLUSH = dict(far=2.9, reach=1.6)
WORD = dict(size=.030, stroke=.0042, wide=.95, gap=.42, step=.012, lift=.0005, shoulder=.0022, top=.0032, ridge=.25, touch=1e-9)
BADGE = dict(radius=.036, lift=.001, wide=1.28, steps=26, ring=((0, 0), (.0055, -.0010), (.0060, -.0055), (.0035, -.008)), crease=.6, crown=.0045, smooth=1.2)
BAR = dict(size=(.0035, .0075), long=1.62, ahead=.0060, apart=.0105, lean=.42, bevel=.001)
STEM = Block('Gloss', (.024, .030, .030), (-.0095, 0, 0), .003)
WIPERS = ((.50, .62, .02), (-.12, .02, -.60))
BLADE = dict(above=1.75, reach=1.4, rows=9, ahead=(-.022, -.070), lift=.007, crease=.6, profile=((-.004, -.007), (-.0065, .003), (-.003, .009), (.003, .009), (.0065, .003), (.004, -.007)))
ARM = dict(rows=7, start=.040, past=.046, lift=.012, bow=.010, scale=(1.15, .55), profile=((-.008, -.004), (-.007, .004), (.007, .004), (.008, -.004)))
PIVOT = dict(steps=14, profile=((-.012, .016), (.010, .015), (.014, .010), (.015, 0)))
RAIL = dict(rows=15, bow=.012, above=1.75, reach=.8, lift=.034, rise=5, sunk=.002, crease=.7, profile=((-.011, -.006), (-.012, .002), (-.007, .008), (.007, .008), (.012, .002), (.011, -.006)))
RAIL_FOOT = dict(at=(1, 7, 13), deep=.004, profile=((-.009, -.045), (-.009, .045), (.009, .045), (.009, -.045)))
REAR_WIPER = dict(above=.040, rows=9, out=(.55, -.83), crease=.6, steps=16, pivot=((-.010, .021), (.012, .020), (.018, .013), (.019, 0)))
REAR_STROKES = (
    ('Rubber', (.10, .008), (-.30, .020), .008, ((-.004, -.007), (-.006, .003), (0, .008), (.006, .003), (.004, -.007))),
    ('Plastic', (.02, -.012), (-.10, .016), .018, ((-.009, -.006), (-.007, .004), (.007, .004), (.009, -.006))),
)
FIN = dict(above=1.8, reach=.8, steps=14, sharp=.35, crease=.7, rows=((-.004, .030, .092, -.080), (.012, .024, .066, -.078), (.030, .013, .026, -.074), (.043, .0055, -.014, -.070)))
EXHAUST = dict(root=(-.10, .86), lip=((-.004, 0), (0, -.0020), (-.006, -.0042), (-.06, -.006)), steps=18, wide=1.24, out=.012)
STOP = dict(sunk=.009, thick=.005, bevel=.001, frame=(.030, .018, .026), back=-.0118, frame_bevel=.003)
LETTERS: dict[str, list[list[tuple[float, float]]]] = {
    'L': [[(0, 1), (0, 0), (.62, 0)]], 'I': [[(0, 0), (0, 1)]], 'D': [[(0, 0), (0, 1), (.42, 1), (.70, .74), (.70, .26), (.42, 0), (0, 0)]],
    'O': [[(.20, 0), (0, .24), (0, .76), (.20, 1), (.54, 1), (.74, .76), (.74, .24), (.54, 0), (.20, 0)]], 'C': [[(.72, .84), (.54, 1), (.20, 1), (0, .76), (0, .24), (.20, 0), (.54, 0), (.72, .16)]],
    'R': [[(0, 0), (0, 1), (.46, 1), (.64, .86), (.64, .62), (.46, .48), (0, .48)], [(.36, .48), (.68, 0)]], 'T': [[(0, 1), (.70, 1)], [(.35, 1), (.35, 0)]], 'E': [[(.62, 1), (0, 1), (0, 0), (.62, 0)], [(0, .52), (.52, .52)]],
}
WIDTHS = dict(L=.62, I=0., D=.70, O=.74, C=.72, R=.68, T=.70, E=.62)


@dataclass(frozen=True)
class Relief:
    loop: Loop
    top: float
    deep: float
    finish: str
    wall: str | None = None
    band: tuple[float, float] | None = None


@dataclass(frozen=True)
class Lamp:
    view: str
    lens: str
    deep: float
    parts: tuple[Relief, ...]
    eyes: tuple[tuple[float, float, float], ...] = ()


@dataclass(frozen=True)
class Fit:
    headlamp: Lamp
    taillamp: Lamp
    slats: dict[str, tuple[float, ...]]
    slat: float
    handles: tuple[tuple[float, float, float], ...]
    mirror: tuple[float, float, float]
    plate_rear: float
    recess: Loop
    plate_front: float
    reflector: Loop
    exhausts: tuple[tuple[float, float, float], ...]
    word: str
    word_at: tuple[float, float]
    badge_front: float
    badge_rear: float
    rear_wiper: bool
    fin: float
    stop: tuple[float, float, float]
    rails: tuple[float, float, float] | None = None


def fine(skin: Skin, piece: Mesh, size: float = FINE['lamp']) -> Mesh:
    mesh = refined(piece, lambda points: np.full(len(points), size), FINE['rounds'])
    points, normals = settle(skin.form, mesh.points, 1)
    return replace(mesh, points=points, normals=normals)


def lamp(skin: Skin, name: str, plan: Lamp) -> list[Mesh]:
    piece = fine(skin, skin.pieces[name])
    if not skin.detail:
        return [shifted(piece, 0, 'FarHead' if name == 'headlamp' else 'FarTail')]
    view, everywhere = VIEWS[plan.view], np.ones(len(piece.points), bool)
    dive, lens = DIVE[name], skin.pieces[name]
    out = [pushed(lens, dive * plan.deep, 'Housing')]
    panes = [lens] if name == 'headlamp' else parted(lens, skin.gate(lens.points), LENS['seam'])[:2]
    out += [shifted(pane, LENS['sunk'], plan.lens) for pane in panes if len(pane.faces)]
    rim = inside(piece.points, skin.cuts.headlamp if name == 'headlamp' else skin.cuts.taillamp, view, everywhere)
    for part in plan.parts:
        field = inside(piece.points, part.loop, view, everywhere)
        if part.band:
            field = np.minimum(field, np.minimum(rim - part.band[0], part.band[1] - rim))
        out += relief(piece, field, part.top, part.deep, part.finish, part.wall, dive=dive)
    for t, y, radius in plan.eyes:
        spot = np.argmin(np.linalg.norm(view(piece.points) - (t, y), axis=1))
        way = unit(piece.normals[spot] * EYE['way'])
        r = unit(np.cross((0, 1, 0), way))
        frame = np.stack([way, np.cross(way, r), r], 1)
        at = piece.points[spot] + dive * EYE['deep']
        ring = lathe('Reflector', [(ahead, radius + wide) for ahead, wide in EYE['ring']], EYE['steps'], EYE['crease'])
        ball = lathe('Crystal', [(radius * EYE['bulge'] * np.sin(a) + EYE['ahead'], radius * np.cos(a)) for a in np.linspace(0, np.pi / 2, EYE['rows'])], EYE['steps'], EYE['smooth'])
        out += [moved(ring, frame, at), moved(ball, frame, at)]
    return out


def openings(skin: Skin, plan: Fit) -> list[Mesh]:
    out = []
    for name in ('grille', 'intake', 'pocket'):
        piece = skin.pieces[name]
        out.append(pushed(piece, np.array(OPENING['back']), 'Black') if skin.detail else shifted(piece, OPENING['far'], 'Black'))
        if not skin.detail:
            continue
        mesh = fine(skin, piece, FINE['slats'])
        for level in plan.slats.get(name, ()):
            out += relief(mesh, plan.slat - np.abs(mesh.points[:, 1] - level), *OPENING['slat'], 'Gloss' if name == 'grille' else 'Plastic', bevel=OPENING['bevel'])
    return out


def handle(skin: Skin, z: float, y: float, lean: float) -> list[Mesh]:
    loop = lambda wide, tall, radius: [(z - wide, y + lean * wide - tall, radius), (z - wide, y + lean * wide + tall, radius), (z + wide, y - lean * wide + tall, radius), (z + wide, y - lean * wide - tall, radius)]
    cut, bar, (along, up), out = loop(*HANDLE['cup']), loop(*HANDLE['bar']), HANDLE['near'], []
    for i, leaf in enumerate(skin.parts):
        if leaf.finish != 'Paint' or not len(leaf.points):
            continue
        near = (np.abs(leaf.points[:, 2] - z) < along) & (np.abs(leaf.points[:, 1] - y) < up) & (leaf.points[:, 0] > HANDLE['side'])
        field = inside(leaf.points, cut, VIEWS['side'], near)
        if (field > 0).sum() < HANDLE['least']:
            continue
        cup, rest, _, rim = parted(leaf, field)
        skin.parts[i] = rest
        dish = fine(skin, cup, FINE['handle'])
        everywhere = np.ones(len(dish.points), bool)
        depth = np.clip(inside(dish.points, cut, VIEWS['side'], everywhere) * HANDLE['hollow'], 0, HANDLE['deep'])
        bowl = shaped('Paint', dish.points - dish.normals * depth[:, None], dish.faces, HANDLE['crease'])
        out += [bowl, *relief(dish, inside(dish.points, bar, VIEWS['side'], everywhere), *HANDLE['proud'], 'Paint', bevel=HANDLE['bevel'])]
        break
    return out


def mirror(at: Sequence[float]) -> list[Mesh]:
    half, middle, (behind, aside) = np.array(EGG['half']), np.asarray(at, float), EGG['taper']

    def egg(points: Array) -> Array:
        x, y, z = (points - middle).T
        taper = 1 - behind * np.clip(-z / half[2], 0, 1) - aside * np.clip(x / half[0], 0, 1)
        flat = rounded(half[0] * (1 - EGG['narrow'] * np.clip(z / half[2], -1, 1)) - np.abs(x + EGG['skew'] * z / half[2]), half[1] * taper - np.abs(y - EGG['lean'] * x), EGG['corner'])
        return rounded(flat, half[2] - np.abs(z), EGG['edge'])

    points, faces = netted(egg, middle - half - EGG['room'], middle + half + EGG['room'], EGG['cell'])
    points, normals = settle(egg, points, 3)
    shell = Mesh('Paint', points, normals, np.zeros((len(points), 2)), faces)
    shell, rim = clip(shell, points[:, 2] - middle[2] + half[2] - EGG['cut'])
    plane = shell.points[np.unique(rim)]
    ring = plane[np.argsort(np.arctan2(plane[:, 1] - middle[1], plane[:, 0] - middle[0]))]
    count = len(ring)
    centre = ring.mean(0)
    inner = centre + (ring - centre) * PANE['size'] + (0, 0, PANE['deep'])
    lip = shaped('Plastic', np.vstack([ring, centre + (ring - centre) * PANE['lip'] - (0, 0, PANE['proud']), inner]), quads(3, count, closed=True, flip=True), .5)
    glass = Mesh('Mirror', np.vstack([inner, inner.mean(0)]), np.tile(unit(np.array(PANE['aim'])), (count + 1, 1)), np.zeros((count + 1, 2)), np.stack([np.roll(np.arange(count), -1), np.arange(count), np.full(count, count)], 1))
    lower, upper = parted(shell, middle[1] - EGG['lower'] - shell.points[:, 1])[:2]
    foot, (long, thick) = middle + np.array(STALK['path']), STALK['size']
    way = unit(np.gradient(foot, axis=0))
    profile = [(np.cos(a) * long, np.sin(a) * thick) for a in np.linspace(0, 2 * np.pi, STALK['steps'], endpoint=False)]
    stalk = swept('Plastic', foot, np.array([0, 0, 1.]), unit(np.cross(way, (0, 0, 1.))), profile, STALK['crease'], scale=np.array(STALK['scale']))
    return [replace(lower, finish='Plastic'), upper, lip, glass, stalk]


def stand(skin: Skin, y: float, back: bool, lift: float = 0) -> tuple[Array, Array]:
    low, middle, high = flush(skin, np.zeros(3), np.array([y - STAND, y, y + STAND]), back, 0)
    up = unit(high - low)
    out = np.cross((1., 0, 0), up) * (-1 if np.cross((1., 0, 0), up)[2] * (-1 if back else 1) < 0 else 1)
    return middle + out * lift, np.stack([(1., 0, 0), up, out], 1)


def plate(skin: Skin, y: float, back: bool, depth: float, root: float = 0) -> list[Mesh]:
    wide, tall, corner = PLATE['width'] / 2, PLATE['height'] / 2, PLATE['corner']
    loop = outline([(-wide, -tall, corner), (wide, -tall, corner), (wide, tall, corner), (-wide, tall, corner)], PLATE['steps'])
    at, frame = stand(skin, y, back, -depth)
    flat, count = lambda ring, deep: np.column_stack([ring, np.full(len(ring), deep)]), len(loop)
    holder = shaped('Plastic', np.vstack([flat(loop * PLATE['frame'], -root), flat(loop * PLATE['frame'], PLATE['edge']), flat(loop, PLATE['face'])]), quads(3, count, closed=True), .5)
    uv = np.stack([.5 + loop[:, 0] / PLATE['width'] * (-1 if back else 1), .5 - loop[:, 1] / PLATE['height']], 1)
    front = Mesh('Plate', flat(loop, PLATE['face']), np.tile((0, 0, 1.), (count, 1)), uv, fan(np.arange(count)))
    return [moved(part, frame, at) for part in (holder, front)]


def inlay(skin: Skin, loop: Loop, view: str, where: Array, deep: float, finish: str, walls: float = INLAY['walls'], wall: str = 'Paint') -> list[Mesh]:
    low, high = where
    for i, leaf in enumerate(skin.parts):
        if leaf.finish not in ('Paint', 'Plastic'):
            continue
        field = inside(leaf.points, loop, VIEWS[view], np.all((leaf.points > low) & (leaf.points < high), 1))
        if (field > INLAY['sure']).sum() < INLAY['least']:
            continue
        cup, rest, _, rim = parted(leaf, field)
        skin.parts[i] = rest
        return [shifted(cup, deep, finish), *edged(rest, rim, [(max(deep, INLAY['sure']) + INLAY['under'], wall)], walls)]
    return []


def flush(skin: Skin, x: Array, y: Array, back: bool, lift: float) -> Array:
    start = np.stack([x, y, np.full(len(x), -FLUSH['far'] if back else FLUSH['far'])], 1)
    points, normals = cast(skin.form, start, np.array([[0, 0, 1. if back else -1.]]), FLUSH['reach'])
    return points + normals * lift


def lettering(skin: Skin, word: str, at: tuple[float, float]) -> list[Mesh]:
    out, pen, size, half, ridge = [], at[0], WORD['size'], WORD['stroke'] / 2, WORD['stroke'] * WORD['ridge']
    profile = [(-half, 0), (-half, WORD['shoulder']), (-ridge, WORD['top']), (ridge, WORD['top']), (half, WORD['shoulder']), (half, 0)]
    for letter in word:
        for line in LETTERS[letter]:
            row = np.asarray(line, float) * (size * WORD['wide'], size)
            flat = spaced(row, WORD['step']) if len(line) == 2 else row
            on = flush(skin, pen - flat[:, 0], at[1] + flat[:, 1], True, WORD['lift'])
            closed = bool(np.linalg.norm(row[0] - row[-1]) < WORD['touch'])
            on = on[:-1] if closed else on
            way = unit(np.roll(on, -1, 0) - np.roll(on, 1, 0)) if closed else unit(np.gradient(on, axis=0))
            up = np.array([0, 0, -1.])
            out.append(swept('Chrome', on, unit(np.cross(way, up)), up, profile, .5, closed=closed, ends=False))
        pen -= size * (WORD['wide'] * WIDTHS[letter] + WORD['gap'])
    return out


def badge(skin: Skin, y: float, back: bool) -> list[Mesh]:
    radius, steps = BADGE['radius'], BADGE['steps']
    at, (across, up, out) = (lambda place, frame: (place, frame.T))(*stand(skin, y, back, BADGE['lift']))
    frame = np.stack([out, up, across * BADGE['wide']], 1)
    rows = [(ahead, radius + wide) for ahead, wide in BADGE['ring']]
    ring, disc = lathe('Chrome', rows, steps, BADGE['crease']), lathe('Gloss', [rows[-1], (BADGE['crown'], 0)], steps, BADGE['smooth'])
    bars = [box('Chrome', (*BAR['size'], radius * BAR['long']), (BAR['ahead'], k * BAR['apart'], 0), BAR['bevel'], turned(0, BAR['lean'])) for k in (-1, 1)]
    return [moved(part, frame, at) for part in (ring, disc, *blocks([STEM]), *bars)]


def wipers(skin: Skin) -> list[Mesh]:
    form, foot, out = skin.form, skin.cuts.windscreen.foot, []

    def on(x: Array, ahead: Array, lift: Array | float) -> tuple[Array, Array]:
        z = ahead - form.screen_sweep * x ** 2
        points, normals = cast(form, np.stack([x, np.full(len(x), BLADE['above']), z], 1), np.array([[0, -1., 0]]), BLADE['reach'])
        return points + normals * np.reshape(np.broadcast_to(lift, len(x)), (-1, 1)), normals

    (behind, ahead), rows, t = BLADE['ahead'], BLADE['rows'], np.linspace(0, 1, ARM['rows'])
    for pivot, near, far in WIPERS:
        row, normal = on(np.linspace(near, far, rows), np.linspace(foot + behind, foot + ahead, rows), BLADE['lift'])
        way = unit(np.gradient(row, axis=0))
        out.append(swept('Rubber', row, unit(np.cross(way, normal)), normal, BLADE['profile'], BLADE['crease']))
        middle = (near + far) / 2
        row, normal = on(pivot + (middle - pivot) * t, foot + ARM['start'] - (ARM['start'] + ARM['past']) * t, ARM['lift'] + ARM['bow'] * np.sin(np.pi * t))
        way = unit(np.gradient(row, axis=0))
        out.append(swept('Plastic', row, unit(np.cross(way, normal)), normal, ARM['profile'], .5, scale=np.linspace(*ARM['scale'], ARM['rows'])))
        out.append(moved(lathe('Plastic', PIVOT['profile'], PIVOT['steps'], .5), np.stack([normal[0], unit(np.cross((1., 0, 0), normal[0])), (1., 0, 0)], 1), row[0]))
    return out


def rails(skin: Skin, start: float, end: float, half: float) -> list[Mesh]:
    count = RAIL['rows']
    t = np.linspace(0, 1, count)
    points, _ = cast(skin.form, np.stack([half + RAIL['bow'] * np.sin(np.pi * t), np.full(count, RAIL['above']), start + (end - start) * t], 1), np.array([[0, -1., 0]]), RAIL['reach'])
    lift = RAIL['lift'] * np.minimum(1, np.sin(np.pi * t) * RAIL['rise']) ** .5
    row = points + np.stack([np.zeros(count), lift - RAIL['sunk'], np.zeros(count)], 1)
    feet = [swept('Plastic', np.stack([points[i] - (0, RAIL_FOOT['deep'], 0), row[i]]), np.array([1., 0, 0]), np.array([0, 0, 1.]), RAIL_FOOT['profile'], .5) for i in RAIL_FOOT['at']]
    return [swept('Satin', row, np.array([1., 0, 0]), np.array([0, 1., 0]), RAIL['profile'], RAIL['crease']), *feet]


def rear_wiper(skin: Skin) -> list[Mesh]:
    y, (up, back) = min(row[1] for row in skin.cuts.rear_screen) + REAR_WIPER['above'], REAR_WIPER['out']
    t, normal, out = np.linspace(0, 1, REAR_WIPER['rows']), np.array([0, up, back]), []
    for finish, (x0, low), (x1, high), lift, profile in REAR_STROKES:
        row = flush(skin, x0 + (x1 - x0) * t, y + low + (y + high - (y + low)) * t, True, lift)
        way = unit(np.gradient(row, axis=0))
        out.append(swept(finish, row, unit(np.cross(way, normal)), normal, profile, REAR_WIPER['crease']))
    out.append(moved(lathe('Plastic', REAR_WIPER['pivot'], REAR_WIPER['steps'], .5), np.stack([(0, up, back), (1., 0, 0), (0, -back, up)], 1), row[0]))
    return out


def fin(skin: Skin, z: float) -> list[Mesh]:
    base, _ = cast(skin.form, np.array([[0, FIN['above'], z]]), np.array([[0, -1., 0]]), FIN['reach'])
    count, steps, rows = len(FIN['rows']), FIN['steps'], []
    t = np.linspace(0, 2 * np.pi, steps, endpoint=False)
    for up, wide, start, end in FIN['rows']:
        along = (start + end) / 2 + (start - end) / 2 * np.cos(t)
        rows.append(np.stack([wide * np.sin(t) * np.where(np.cos(t) > 0, 1 - FIN['sharp'] * np.cos(t), 1), np.full(steps, up), along], 1))
    top = np.arange((count - 1) * steps, count * steps)
    return [solid('Gloss', np.vstack(rows) + base[0], np.vstack([quads(count, steps, closed=True), fan(np.arange(steps)), fan(top[::-1])]), FIN['crease'])]


def exhaust(at: Sequence[float]) -> list[Mesh]:
    (x, y, radius), (root, narrow), steps = at, EXHAUST['root'], EXHAUST['steps']
    rows = [(root, radius * narrow), *((ahead, radius + wide) for ahead, wide in EXHAUST['lip'])]
    pipe, dark = lathe('Chrome', rows, steps, .5), lathe('Black', [rows[-1], (rows[-1][0], 0)], steps, .5)
    turn = np.array([[0, 0, EXHAUST['wide']], [0, 1, 0], [-1., 0, 0]])
    return [moved(part, turn, (x, y, 0)) for part in (pipe, dark)]


def fittings(skin: Skin, plan: Fit) -> tuple[list[Mesh], list[Mesh]]:
    half = [*lamp(skin, 'headlamp', plan.headlamp), *lamp(skin, 'taillamp', plan.taillamp), *openings(skin, plan)]
    if not skin.detail:
        return [*half, *mirror(plan.mirror)], [*plate(skin, plan.plate_rear, True, PLATE['rear_far']), *plate(skin, plan.plate_front, False, PLATE['front'], PLATE['root'])]
    rear = skin.form.base.rear
    half += inlay(skin, plan.recess, 'face', np.array([RECESS['low'], (*RECESS['high'], rear)]), RECESS['deep'], 'Paint')
    half += inlay(skin, plan.reflector, 'around_rear', np.array([REFLECTOR['low'], (*REFLECTOR['high'], rear - REFLECTOR['behind'])]), REFLECTOR['deep'], 'RedReflector', REFLECTOR['walls'])
    for z, y, lean in plan.handles:
        half += handle(skin, z, y, lean)
    half += mirror(plan.mirror)
    if plan.rails:
        half += rails(skin, *plan.rails)
    centre = [*plate(skin, plan.plate_rear, True, PLATE['rear']), *plate(skin, plan.plate_front, False, PLATE['front'], PLATE['root']), *badge(skin, plan.badge_front, False), *badge(skin, plan.badge_rear, True), *wipers(skin), *fin(skin, plan.fin), *lettering(skin, plan.word, plan.word_at)]
    if plan.rear_wiper:
        centre += rear_wiper(skin)
    for x, y, radius in plan.exhausts:
        z = float(skin.form.back(np.array([abs(x)]), np.array([y]))[0][0])
        centre += [moved(part, shift=(0, 0, z + EXHAUST['out'])) for part in exhaust((x, y, radius))]
    (y, wide, tall), (more, above, deep) = plan.stop, STOP['frame']
    at, frame = stand(skin, y, True, -STOP['sunk'])
    centre += [moved(box('BrakeBar', (wide * 2, tall, STOP['thick']), (0, 0, 0), STOP['bevel']), frame, at), moved(box('Gloss', (wide * 2 + more, tall + above, deep), (0, 0, STOP['back']), STOP['frame_bevel']), frame, at)]
    return half, centre
