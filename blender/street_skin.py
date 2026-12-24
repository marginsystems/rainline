from __future__ import annotations
from collections.abc import Callable, Sequence
from dataclasses import dataclass, replace
import numpy as np
from street_form import Form
from street_kernel import Array, Mesh, Spline, calm, chains, clip, netted, outline, quads, refined, rounded, scored, settle, unit, within

Loop = Sequence[tuple[float, float, float]]
View = Callable[[Array], Array]
Layers = Sequence[tuple[float, str]]

GAP = dict(half=.0021, bevel=.0016, deep=.016)
DIVE = dict(headlamp=np.array([-.60, 0, -.80]), taillamp=np.array([-.55, 0, .835]))
FAR = -.5
TANGENT = dict(reach=.006, touch=1e-9)
ROUND = (0, np.pi / 4, np.pi / 2)
RELIEF = .0015
NET = dict(cells=2.5, low=.10, wide=1.12, high=1.66, past=.15)
CREASE = dict(side=.35, least=.0015, near=.08)
DENSE = dict(size=.006, far=9., grow=.45)
ARCH = dict(side=.45, walls=((.012, None), (.020, 'Liner')), bevel=.004)
SCREEN = dict(slope=.55, corner=.025, above=.25, below=.12)
DAYLIGHT = dict(corner=.010, side=.40, below=.08)
REAR = dict(below=.06)
GATE = dict(ahead=.3, above=.55)
DOOR = dict(side=.40, above=.15, along=1.7)
HOLE = .003
TONE = dict(sunk=.004, gap=.001, deep=.010, bevel=.002)
CLAD = dict(proud=.006, gap=.0012, deep=.006, shell_bevel=.0015, root=.004, bevel=.003, side=.60, above=.02)
PANES = dict(walls=.010, bevel=.002, sunk=.0035)
WINDOWS = dict(walls=.012, bevel=.0025, rubber=.009, flush=.0015, sunk=.0045)
LAMPS = dict(edge=.004, walls=.050, bevel=.0025, head=(.1, .42), tail=(.12, .50))
OPENINGS = dict(edge=.006, walls=.050, behind=.55)
APRON = dict(ahead=.3, below=.6, sunk=.006)
SILL = dict(front=.62, sunk=.006)
COWL = dict(below=.16, near=.72, side=.70, slope=.8, sunk=.007)
HOOD = dict(ahead=.55, above=.55)
BUMPER = .15
FLAP = dict(side=.5, above=.5, deep=.004)


@dataclass(frozen=True)
class Screen:
    top: float
    foot: float
    side: float
    corner: float
    band: float


@dataclass(frozen=True)
class Day:
    rail: float
    foot: float
    back: tuple[float, float]
    corner: float
    posts: tuple[tuple[float, float, float], ...]


@dataclass(frozen=True)
class Cuts:
    windscreen: Screen
    day: Day
    rear_screen: Loop
    rear_view: str
    rear_from: float
    rear_band: float
    frame: float
    doors: tuple[Loop, ...]
    hood: Loop
    cowl: float
    gate: Loop
    gate_view: str
    gate_top: float
    bumper_front: Spline
    bumper_rear: Spline
    headlamp: Loop
    taillamp: Loop
    grille: Loop
    intake: Loop
    pocket: Loop
    apron: Loop
    lip: float
    sill: float
    flap: Loop
    fine: tuple[tuple[float, float, float, float], ...]
    clad: float = 0


def side(points: Array) -> Array:
    return points[:, [2, 1]]


def plan(points: Array) -> Array:
    return points[:, [0, 2]]


def face(points: Array) -> Array:
    return points[:, [0, 1]]


def over(points: Array) -> Array:
    return np.stack([points[:, 0], points[:, 1] + points[:, 2]], 1)


def around_rear(points: Array) -> Array:
    return np.stack([points[:, 0] + points[:, 2], points[:, 1]], 1)


def around_front(points: Array) -> Array:
    return np.stack([points[:, 0] - points[:, 2], points[:, 1]], 1)


VIEWS: dict[str, View] = dict(side=side, plan=plan, face=face, over=over, around_rear=around_rear, around_front=around_front)


def inside(points: Array, loop: Loop, view: View, where: Array) -> Array:
    out = np.full(len(points), FAR)
    out[where] = within(view(points[where]), outline(loop))
    return out


def tangents(row: Array, closed: bool, reach: float = TANGENT['reach']) -> Array:
    ring = np.vstack([row, row[:1]]) if closed else row
    along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))])
    if closed:
        total = along[-1]
        ring, long = np.vstack([ring[:-1], ring[:-1], ring[:-1], ring[:1]]), np.concatenate([along[:-1] - total, along[:-1], along[:-1] + total, [2 * total]])
        at = along[:-1]
    else:
        long, at = along, along
    keep = np.concatenate([[True], np.diff(long) > TANGENT['touch']])
    pick = lambda s: np.stack([np.interp(s, long[keep], ring[keep, k]) for k in range(3)], 1)
    return unit(pick(at + reach) - pick(at - reach))


def edged(mesh: Mesh, rim: Array, layers: Layers, bevel: float = GAP['bevel'], dive: Sequence[float] | Array | None = None, floor: str | None = None, sunk: float = 0) -> list[Mesh]:
    out = []
    for line in chains(rim):
        closed = bool(line[0] == line[-1])
        line = line[:-1] if closed else line
        row, normal = mesh.points[line] - mesh.normals[line] * sunk, mesh.normals[line]
        way = tangents(row, closed)
        away = unit(np.cross(way, normal))
        sink = -normal if dive is None else np.broadcast_to(unit(np.asarray(dive, float)), row.shape)
        count, rows, normals = len(row), [], []
        for angle in ROUND:
            rows.append(row + away * bevel * np.sin(angle) - normal * bevel * (1 - np.cos(angle)))
            normals.append(unit(normal * np.cos(angle) + away * np.sin(angle)))
        for deep, finish in layers:
            rows.append(rows[-1] + sink * deep)
            normals.append(normals[-1])
            out.append(Mesh(finish, np.vstack(rows), np.vstack(normals), np.zeros((count * len(rows), 2)), quads(len(rows), count, closed=closed)))
            rows, normals = rows[-1:], normals[-1:]
        if floor:
            across = np.vstack([rows[-1] - away * GAP['half'], rows[-1] + away * GAP['half'] * 3])
            out.append(Mesh(floor, across, np.vstack([normal, normal]), np.zeros((count * 2, 2)), quads(2, count, closed=closed)))
    return out


def shifted(mesh: Mesh, depth: Array | float, finish: str | None = None) -> Mesh:
    push = np.broadcast_to(np.asarray(depth, float), (len(mesh.points),))[:, None]
    return replace(mesh, points=mesh.points - mesh.normals * push, finish=finish or mesh.finish)


def pushed(mesh: Mesh, way: Array, finish: str | None = None) -> Mesh:
    return replace(mesh, points=mesh.points + way, finish=finish or mesh.finish)


def parted(mesh: Mesh, field: Array, gap: float = 0) -> tuple[Mesh, Mesh, Array, Array]:
    kept, kept_rim = clip(mesh, field - gap)
    rest, rest_rim = clip(mesh, -field - gap)
    return kept, rest, kept_rim, rest_rim


def relief(piece: Mesh, field: Array, top: float, deep: float, finish: str, wall: str | None = None, bevel: float = RELIEF, dive: Array | None = None) -> list[Mesh]:
    patch, _, rim, _ = parted(piece, field)
    if dive is None:
        return [shifted(patch, top, finish), *edged(patch, rim, [(deep - top, wall or finish)], bevel, sunk=top)]
    sunk = pushed(patch, dive * top, finish)
    return [sunk, *edged(sunk, rim, [(deep - top, wall or finish)], bevel, dive)]


class Skin:
    def __init__(self, form: Form, cuts: Cuts, cell: float, detail: bool = True) -> None:
        self.form, self.cuts, self.detail = form, cuts, detail
        points, faces = netted(form, (-cell * NET['cells'], NET['low'], form.tail.a.min() - NET['past']), (NET['wide'], NET['high'], form.nose.a.max() + NET['past']), cell)
        points, normals = settle(form, points)
        shell = Mesh('Paint', points, normals, np.zeros((len(points), 2)), faces)
        shell, _ = clip(shell, shell.points[:, 0])
        shell, _ = clip(shell, shell.points[:, 1] - form.foot(shell.points[:, 2]))
        self.shell = self.dense(self.creased(shell), cuts.fine) if detail else shell
        self.parts: list[Mesh] = []
        self.pieces: dict[str, Mesh] = {}

    def creased(self, mesh: Mesh) -> Mesh:
        form = self.form
        for lines, line_of, height_of, sign in ((form.side_lines, 2, 1, 1), (form.hood_lines, 2, 0, 1), (form.tail_lines, 0, 1, 1), (form.nose_lines, 0, 1, 1)):
            for line in lines:
                points, normals = mesh.points, mesh.normals
                facing = normals[:, 0] > CREASE['side'] if lines is form.side_lines else normals[:, 1] > .5 if lines is form.hood_lines else normals[:, 2] < -.5 if lines is form.tail_lines else normals[:, 2] > .5
                field = points[:, height_of] - line.at(points[:, line_of])
                strong = facing & (line.size(points[:, line_of]) > CREASE['least']) & (np.abs(field) < CREASE['near'])
                mesh = scored(mesh, np.where(strong, field, .5))
        return mesh

    def dense(self, mesh: Mesh, spots: Sequence[tuple[float, float, float, float]]) -> Mesh:
        size, grow = DENSE['size'], DENSE['grow']

        def wanted(points: Array) -> Array:
            near = np.full(len(points), DENSE['far'])
            for x, y, z, reach in spots:
                near = np.minimum(near, np.linalg.norm(points - (x, y, z), axis=1) - reach)
            return np.maximum(size, size + grow * near)

        mesh = refined(mesh, wanted)
        points, normals = settle(self.form, mesh.points, 1)
        return replace(mesh, points=points, normals=calm(points, normals, mesh.faces))

    def keep(self, *meshes: Mesh) -> None:
        self.parts.extend(mesh for mesh in meshes if len(mesh.faces))

    def rail(self, points: Array) -> Array:
        high, steep = self.form.top(points[:, 0], points[:, 2])
        return (high - points[:, 1]) / steep

    def arch(self, points: Array) -> Array:
        base, (x, y, z) = self.form.base, points.T
        away = np.minimum(np.hypot(y - base.radius, z - base.front), np.hypot(y - base.radius, z - base.rear)) - base.arch
        return np.where(x > ARCH['side'], away, .5)

    def swept(self, points: Array) -> Array:
        return points[:, 2] + self.form.screen_sweep * points[:, 0] ** 2

    def windscreen(self, points: Array) -> Array:
        cut, (x, y, z) = self.cuts.windscreen, points.T
        wide, steep = self.form.house(y, z)
        ahead = self.swept(points)
        field = rounded(rounded((wide - x) / steep - cut.side, (ahead - cut.top) * SCREEN['slope'], cut.corner), (cut.foot - ahead) * SCREEN['slope'], SCREEN['corner'])
        return np.where((z > cut.top - SCREEN['above']) & (y > self.form.belt - SCREEN['below']), field, FAR)

    def daylight(self, points: Array) -> Array:
        day, (x, y, z) = self.cuts.day, points.T
        high, _ = self.form.deck(x, z)
        behind, lean = day.back
        field = rounded(rounded(self.rail(points) - day.rail, y - high - day.foot, DAYLIGHT['corner']), (z - behind - lean * (y - self.form.belt)) / np.sqrt(1 + lean ** 2), day.corner)
        return np.where((x > DAYLIGHT['side']) & (y > self.form.belt - DAYLIGHT['below']) & (z < self.cuts.windscreen.foot), field, FAR)

    def rear_screen(self, points: Array) -> Array:
        return inside(points, self.cuts.rear_screen, VIEWS[self.cuts.rear_view], (points[:, 2] < self.cuts.rear_from) & (points[:, 1] > self.form.belt - REAR['below']))

    def gate(self, points: Array) -> Array:
        cut = self.cuts
        return np.minimum(inside(points, cut.gate, VIEWS[cut.gate_view], (points[:, 2] < self.form.base.rear + GATE['ahead']) & (points[:, 1] > GATE['above'])), cut.gate_top - points[:, 2])

    def door(self, points: Array, loop: Loop) -> Array:
        x, y, z = points.T
        day, frame = self.cuts.day, self.cuts.frame
        field = inside(points, loop, side, (x > DOOR['side']) & (y > DOOR['above']) & (np.abs(z) < DOOR['along']))
        behind, lean = day.back
        steep = np.sqrt(1 + lean ** 2)
        round_window = rounded(self.rail(points) - day.rail + frame, (z - behind - lean * (y - self.form.belt)) / steep + frame, day.corner + frame)
        return np.where(y > self.form.belt, np.minimum(field, round_window), field)

    def hole(self, name: str, field: Array, layers: Layers, bevel: float = HOLE, dive: Sequence[float] | Array | None = None) -> Mesh:
        piece, self.shell, _, rim = parted(self.shell, field)
        self.pieces[name] = piece
        if self.detail:
            self.keep(*edged(self.shell, rim, layers, bevel, dive))
        return piece

    def seam(self, field: Array, layers: Layers = ((GAP['deep'], 'Paint'),)) -> None:
        if not self.detail:
            return
        leaf, self.shell, leaf_rim, rim = parted(self.shell, field, GAP['half'] + GAP['bevel'])
        self.keep(leaf, *edged(leaf, leaf_rim, layers, floor='Gap'), *edged(self.shell, rim, layers))

    def tone(self, field: Array, finish: str, sunk: float = TONE['sunk']) -> Mesh:
        piece, self.shell, _, rim = parted(self.shell, field, TONE['gap'] if self.detail else 0)
        if self.detail:
            self.keep(*edged(self.shell, rim, [(TONE['deep'], 'Paint')], TONE['bevel']))
        self.keep(shifted(piece, sunk if self.detail else 0, finish))
        return piece

    def clad(self, field: Array) -> None:
        proud = CLAD['proud']
        piece, self.shell, piece_rim, rim = parted(self.shell, field, CLAD['gap'] if self.detail else 0)
        if self.detail:
            self.keep(*edged(self.shell, rim, [(CLAD['deep'], 'Paint')], CLAD['shell_bevel']), *edged(piece, piece_rim, [(proud + CLAD['root'], 'Plastic')], CLAD['bevel'], sunk=-proud))
        self.keep(shifted(piece, -proud if self.detail else 0, 'Plastic'))

    def glaze(self) -> None:
        cuts = self.cuts
        for name, field, band, finish in (('windscreen', self.windscreen, cuts.windscreen.band, 'Screen'), ('rear_screen', self.rear_screen, cuts.rear_band, 'Privacy')):
            values = field(self.shell.points)
            pane = self.hole(name, values, [(PANES['walls'], 'Rubber')], PANES['bevel'])
            inner = field(pane.points)
            clear, frit, _, _ = parted(pane, inner - band)
            self.keep(shifted(clear, PANES['sunk'], finish), shifted(frit, PANES['sunk'], 'Frit'))
        pane = self.hole('daylight', self.daylight(self.shell.points), [(WINDOWS['walls'], 'Rubber')], WINDOWS['bevel'])
        rubber, pane, _, _ = parted(pane, WINDOWS['rubber'] - self.daylight(pane.points))
        self.keep(shifted(rubber, WINDOWS['flush'], 'Rubber'))
        for middle, lean, half in cuts.day.posts:
            z, y = pane.points[:, 2], pane.points[:, 1]
            post, pane, _, _ = parted(pane, half - np.abs(z - middle - lean * (y - self.form.belt)))
            self.keep(shifted(post, WINDOWS['flush'], 'Gloss'))
        split = min(middle for middle, _, _ in cuts.day.posts[:1])
        ahead, behind, _, _ = parted(pane, pane.points[:, 2] - split)
        self.keep(shifted(ahead, WINDOWS['sunk'], 'Window'), shifted(behind, WINDOWS['sunk'], 'Privacy'))

    def panel(self) -> None:
        cuts, form = self.cuts, self.form
        near, (ahead, high), (behind, up) = lambda: self.shell.points, LAMPS['head'], LAMPS['tail']
        housing = [(LAMPS['edge'], 'Paint'), (LAMPS['walls'], 'Housing')]
        front, rear = form.nose.a.max(), form.tail.a.min()
        self.hole('headlamp', inside(near(), cuts.headlamp, around_front, (near()[:, 2] > form.base.front + ahead) & (near()[:, 1] > high)), housing, LAMPS['bevel'], DIVE['headlamp'])
        self.hole('taillamp', inside(near(), cuts.taillamp, around_rear, (near()[:, 2] < form.base.rear - behind) & (near()[:, 1] > up)), housing, LAMPS['bevel'], DIVE['taillamp'])
        for name, loop in (('grille', cuts.grille), ('intake', cuts.intake), ('pocket', cuts.pocket)):
            self.hole(name, inside(near(), loop, face, near()[:, 2] > front - OPENINGS['behind']), [(OPENINGS['edge'], 'Paint'), (OPENINGS['walls'], 'Gloss' if name == 'grille' else 'Plastic')], HOLE, (0, 0, -1))
        self.tone(inside(near(), cuts.apron, face, (near()[:, 2] < form.base.rear - APRON['ahead']) & (near()[:, 1] < APRON['below'])), 'Plastic', APRON['sunk'])
        x, y, z = near().T
        self.tone(np.where(((z > form.base.rear) & (z < form.base.front)) | (z > front - SILL['front']), form.foot(z) + np.where(z > form.base.front, cuts.lip, cuts.sill) - y, FAR), 'Plastic', SILL['sunk'])
        ahead = self.swept(near())
        cowl = np.where((near()[:, 1] > form.belt - COWL['below']) & (near()[:, 0] < COWL['near']), np.minimum(np.minimum(ahead - cuts.windscreen.foot, cuts.cowl - ahead) * COWL['slope'], COWL['side'] - near()[:, 0]), FAR)
        self.tone(cowl, 'Plastic', COWL['sunk'])
        if cuts.clad:
            self.clad(np.where((near()[:, 0] > CLAD['side']) & (near()[:, 1] < form.base.radius + form.base.arch + cuts.clad + CLAD['above']), cuts.clad - self.arch(near()), FAR))
        self.wheels()
        self.seam(inside(near(), cuts.hood, plan, (near()[:, 2] > HOOD['ahead']) & (near()[:, 1] > HOOD['above'])))
        x, y, z = near().T
        self.seam(np.where(z > form.base.front + BUMPER, cuts.bumper_front(z) - y, FAR))
        x, y, z = near().T
        self.seam(np.where(z < form.base.rear - BUMPER, cuts.bumper_rear(z) - y, FAR))
        self.seam(self.gate(near()))
        for loop in cuts.doors:
            self.seam(self.door(near(), loop))

    def wheels(self) -> None:
        shells = [self.shell, *[mesh for mesh in self.parts if mesh.finish == 'Plastic']]
        others = [mesh for mesh in self.parts if mesh.finish != 'Plastic']
        self.parts = []
        self.keep(*[clip(mesh, self.arch(mesh.points))[0] for mesh in others])
        for i, mesh in enumerate(shells):
            kept, rim = clip(mesh, self.arch(mesh.points))
            if self.detail:
                self.keep(*edged(kept, rim, [(deep, finish or mesh.finish) for deep, finish in ARCH['walls']], ARCH['bevel'], (-1, 0, 0)))
            if i == 0:
                self.shell = kept
            else:
                self.keep(kept)

    def cut(self) -> None:
        self.glaze()
        self.panel()

    def halves(self) -> tuple[list[Mesh], list[Mesh]]:
        left = [self.shell, *self.parts]
        if not self.detail:
            return left, left
        plain, count = self.shell, len(self.parts)
        self.seam(inside(plain.points, self.cuts.flap, side, (plain.points[:, 0] > FLAP['side']) & (plain.points[:, 1] > FLAP['above'])), ((FLAP['deep'], 'Paint'),))
        right = [self.shell, *self.parts]
        self.shell, self.parts = plain, self.parts[:count]
        return left, right
