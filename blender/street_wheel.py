from __future__ import annotations
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
import numpy as np
from street_form import Form, Wheelbase
from street_kernel import Block, Mesh, blocks, clip, fan, lathe, mirrored, moved, quads, shaped, solid, swept, turned, unit

Profile = Sequence[tuple[int, float, str, float]]


@dataclass(frozen=True)
class Rim:
    arms: int
    pair: float
    splay: float
    width: tuple[float, float, float]
    twist: float
    face: str
    side: str
    size: float
    dish: float = .012


SECTION = np.array([(-.5, -1), (-.5, -.28), (-.38, 0), (.38, 0), (.5, -.28), (.5, -1)])
STEPS = dict(tyre=36, rim=36, small=16, arm=6, far=18, disc=24, bolt=6)
CREASE = dict(tyre=.9, far=.8, bolt=.4)
TYRE: Profile = ((-1, .012, 'rim', 0), (-1, .001, 'road', -.040), (-1, .022, 'road', -.003), (0, 0, 'road', 0), (1, -.024, 'road', -.003), (1, -.008, 'road', -.015), (1, -.001, 'road', -.042), (1, -.001, 'rim', .038), (1, -.004, 'rim', .020), (1, -.0015, 'rim', .015), (1, -.018, 'rim', -.004))
FAR_TYRE: Profile = ((-1, .02, 'rim', 0), (-1, 0, 'rim', .03), (-1, .004, 'road', -.02), (-1, .02, 'road', 0), (1, -.02, 'road', 0), (1, -.004, 'road', -.02), (1, 0, 'rim', .03), (1, -.01, 'rim', 0))
FAR_RIM: Profile = ((1, -.010, 'rim', 0), (1, -.022, 'dish', 0), (1, -.018, 'hub', 0))
LIP: Profile = ((1, -.008, 'rim', .0050), (1, -.0025, 'rim', .0040), (1, -.0035, 'rim', -.0030), (1, -.015, 'rim', -.0085), (1, -.022, 'rim', -.0150))
BARREL: Profile = ((1, -.022, 'rim', -.0150), (1, -.050, 'rim', -.024), (-1, .03, 'rim', -.030), (-1, .01, 'rim', -.004))
HUB: Profile = ((1, -.040, 'hub', .056), (1, -.013, 'hub', .055), (1, -.010, 'hub', .051), (1, -.010, 'hub', .030))
CAP: Profile = ((1, -.010, 'hub', .030), (1, -.004, 'hub', .0285), (1, -.0012, 'hub', 0))
BOLT: Profile = ((1, -.016, 'hub', .0085), (1, -.006, 'hub', .0080), (1, -.006, 'hub', 0))
DISC: Profile = ((1, -.022, 'disc', 0), (1, 0, 'disc', -.001), (1, 0, 'hat', 0), (1, .020, 'hat', -.006))
SHIELD: Profile = ((1, -.024, 'rim', -.03), (1, -.024, 'hub', .02))
RINGS = dict(disc=.146, hat=.074, hub=0)
FACE = dict(back=.014, brake=.052, dish=.55, edge=.013)
BOLTS = dict(count=5, ring=.040)
ARM = dict(root=.046, back=.010, belly=.012, bend=.9, along=(0, .4, 1), thick=(.034, .026, .022), splay=1.3, twist=1.5, crease=.35, flat=.80)
CALIPER = dict(half=.42, steps=6, section=((-.040, .152), (.016, .152), (.022, .144), (.022, .100), (.014, .092), (-.040, .092)))
PARKED = dict(front=.35, rear=1.1)
WELL = dict(over=.012, steps=(7, 14), past=.42, side=.014, inner=.50, down=.16, shy=(.008, .010))
PAN = dict(cell=(.12, .05), past=.05, up=.014, shy=.004, arch=.010, side=.505)
PIPE = dict(level=.205, path=((.02, -.01, .9), (.02, -.015, -.6), (.10, -.01, -1.0)), end=(.22, .005, -.32), radius=.028, steps=8, crease=1.2)
SILENCER = Block('Pipe', (.62, .15, .24), (.05, .035, .30), .05, crease=1.2)
AXLES = dict(rear=Block('Pan', (1.30, .07, .07), (0, -.02, 0), .02), front=Block('Pan', (1.30, .06, .08), (0, -.03, 0), .02))


def profiled(rows: Profile, half: float, rings: Mapping[str, float]) -> list[tuple[float, float]]:
    return [(side * half + x, rings[ring] + r) for side, x, ring, r in rows]


def tyre(base: Wheelbase, rim: Rim) -> Mesh:
    mesh = lathe('Tyre', np.array(profiled(TYRE, base.tyre / 2, dict(rim=rim.size, road=base.rolling))), STEPS['tyre'], CREASE['tyre'])
    return replace(mesh, uv=np.stack([mesh.uv[:, 0], mesh.points[:, 0]], 1))


def faced(mesh: Mesh, face: str) -> list[Mesh]:
    p = mesh.points[mesh.faces]
    flat = unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))[:, 0] > ARM['flat']
    return [replace(mesh, finish=face, faces=mesh.faces[flat]), replace(mesh, faces=mesh.faces[~flat])]


def arms(rim: Rim, edge: float, face: float) -> list[Mesh]:
    share, root = np.linspace(0, 1, STEPS['arm']), ARM['root']
    radius = root + (edge - root) * share
    level = face - ARM['back'] - ARM['belly'] * np.sin(np.pi * share * ARM['bend']) + rim.dish * share ** 2
    wide = np.interp(share, [0, .5, 1], rim.width) if len(rim.width) == 3 else np.full(len(share), rim.width[0])
    thick = np.interp(share, ARM['along'], ARM['thick'])
    out: list[Mesh] = []
    for arm in range(rim.arms):
        for sign in (-1, 1) if rim.pair > 0 else (0,):
            turn = 2 * np.pi * arm / rim.arms + sign * (rim.pair + rim.splay * share ** ARM['splay']) + rim.twist * share ** ARM['twist']
            path = np.stack([level, radius * np.cos(turn), radius * np.sin(turn)], 1)
            way = unit(np.gradient(path, axis=0) * (0, 1, 1))
            across = np.stack([np.zeros(len(way)), -way[:, 2], way[:, 1]], 1)
            points = (path[:, None] + across[:, None] * (SECTION[None, :, :1] * wide[:, None, None]) + np.array([1., 0, 0]) * (SECTION[None, :, 1:] * thick[:, None, None])).reshape(-1, 3)
            out += faced(shaped(rim.side, points, quads(len(share), len(SECTION)), ARM['crease']), rim.face)
    return out


def caliper(level: float) -> Mesh:
    half, steps, section = CALIPER['half'], CALIPER['steps'], CALIPER['section']
    turn, firsts = np.linspace(-half, half, steps), np.arange(len(section)) * steps
    points = np.vstack([np.stack([np.full(steps, level + x), r * np.sin(turn), -r * np.cos(turn)], 1) for x, r in section])
    return solid('Caliper', points, np.vstack([quads(len(section), steps), fan(firsts), fan((firsts + steps - 1)[::-1])]), .5)


def wheel(base: Wheelbase, rim: Rim, detail: bool = True) -> list[Mesh]:
    h, edge = base.tyre / 2, rim.size
    face, level, rings = h - FACE['back'], h - FACE['brake'], dict(RINGS, rim=edge, road=base.rolling, dish=edge * FACE['dish'])
    if not detail:
        return [lathe('Tyre', profiled(FAR_TYRE, h, rings), STEPS['far'], CREASE['far']), lathe('FarRim', profiled(FAR_RIM, h, rings), STEPS['far'], CREASE['far'])]
    out = [tyre(base, rim), lathe(rim.face, profiled(LIP, h, rings), STEPS['rim'], .5), lathe('Barrel', profiled(BARREL, h, rings), STEPS['rim'], .5), lathe(rim.side, profiled(HUB, face, rings), STEPS['small'], .5), lathe('Gloss', profiled(CAP, face, rings), STEPS['small'], .5), *arms(rim, edge - FACE['edge'], face)]
    for bolt in range(BOLTS['count']):
        turn = 2 * np.pi * (bolt + .5) / BOLTS['count']
        out.append(moved(lathe('Barrel', profiled(BOLT, face, rings), STEPS['bolt'], CREASE['bolt']), shift=(0, BOLTS['ring'] * np.cos(turn), BOLTS['ring'] * np.sin(turn))))
    return [*out, lathe('Disc', profiled(DISC, level, rings), STEPS['disc'], .5), lathe('Black', profiled(SHIELD, level, rings), STEPS['small'], .5), caliper(level)]


def wheels(base: Wheelbase, rim: Rim, detail: bool = True) -> dict[str, list[Mesh]]:
    one = wheel(base, rim, detail)
    out: dict[str, list[Mesh]] = {}
    for name, z in (('front', base.front), ('rear', base.rear)):
        left = [moved(part, None if part.finish == 'Caliper' else turned(0, PARKED[name]), (base.face - base.tyre / 2, base.radius, z)) for part in one]
        out[name] = [*left, *[mirrored(part) for part in left]]
    return out


def wells(form: Form, detail: bool = True) -> list[Mesh]:
    base, out, inner, (low, close) = form.base, [], WELL['inner'], WELL['shy']
    size, steps = base.arch + WELL['over'], WELL['steps'][detail]
    turn = np.linspace(-WELL['past'], np.pi + WELL['past'], steps)
    for z in (base.front, base.rear):
        ring = lambda x: np.stack([np.full(steps, x), base.radius + size * np.sin(turn), z + size * np.cos(turn)], 1)
        out.append(Mesh('Well', np.vstack([ring(base.face - WELL['side']), ring(inner)]), np.vstack([np.stack([np.zeros(steps), -np.sin(turn), -np.cos(turn)], 1)] * 2), np.zeros((2 * steps, 2)), quads(2, steps)))
        wall = np.vstack([ring(inner), [[inner, base.radius - WELL['down'], z]]])
        out.append(Mesh('Well', wall, np.tile((1., 0, 0), (len(wall), 1)), np.zeros((len(wall), 2)), np.stack([np.arange(steps - 1), np.arange(1, steps), np.full(steps - 1, steps)], 1)))
    return [clip(mesh, np.minimum(mesh.points[:, 1] - form.foot(mesh.points[:, 2]) - low, form(mesh.points) - close))[0] for mesh in out]


def under(form: Form, detail: bool = True) -> list[Mesh]:
    base, cell, past = form.base, PAN['cell'][detail], PAN['past']
    x, z = np.arange(0, 1.0, cell), np.arange(form.tail.a.min() - past, form.nose.a.max() + past + cell, cell)
    across, along = (rows.reshape(-1) for rows in np.meshgrid(x, z))
    points = np.stack([across, form.foot(along) + PAN['up'], along], 1)
    pan = Mesh('Pan', points, np.tile((0, -1., 0), (len(points), 1)), np.zeros((len(points), 2)), quads(len(z), len(x)))
    pan, _ = clip(pan, form(pan.points) - PAN['shy'])
    for axle in (base.front, base.rear):
        pan, _ = clip(pan, np.maximum(np.abs(pan.points[:, 2] - axle) - base.arch - PAN['arch'], PAN['side'] - pan.points[:, 0]))
    return [pan]


def beneath(base: Wheelbase, rear: float) -> list[Mesh]:
    level, (x, up, back), radius = PIPE['level'], PIPE['end'], PIPE['radius']
    path = np.array([*((aside, level + high, z) for aside, high, z in PIPE['path']), (x, level + up, base.rear + back)])
    ring = [(np.cos(a) * radius, np.sin(a) * radius) for a in np.linspace(0, 2 * np.pi, PIPE['steps'], endpoint=False)]
    return [swept('Pipe', path, np.array([1., 0, 0]), np.array([0, 1., 0]), ring, PIPE['crease']), *blocks([SILENCER], (0, level, rear)), *blocks([AXLES['rear']], (0, base.radius, base.rear)), *blocks([AXLES['front']], (0, base.radius, base.front))]
