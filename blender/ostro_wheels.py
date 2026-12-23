from __future__ import annotations
from math import cos, pi, radians, sin
import numpy as np
from ostro_kit import Mesh, dressed, joined, lathe, outward, shell, slab

Part = tuple[str, str, Mesh]
WHEELS = {
    'front': dict(hub=(-.8125, .350, 1.322), wide=.285, flange=.281, concave=.052, grooves=(-.30, 0, .30), disc=.196),
    'rear': dict(hub=(-.8795, .368, -1.322), wide=.365, flange=.294, concave=.088, grooves=(-.32, -.11, .11, .32), disc=.192),
}
SIDES = dict(tyre=72, barrel=72, hub=40, disc=64)
GROOVE = dict(wide=.0095, deep=.0060, bevel=.0008)
SPOKES = dict(pairs=5, root=.052, tip=.0135, near=8.2, far=13.2, wide=(.0215, .0135, .0225), deep=(.040, .030, .024), chamfer=.0032, rows=8)
HUB = dict(radius=.071, bore=.040, back=.052, chamfer=.004, proud=.003, lip=.004, seat=.012, crease=40)
NUT = dict(radius=.031, tall=.022, notches=6, notch=.84, skew=.18, sunk=.012, bevel=.002)
BOLTS = dict(count=10, ring=.056, radius=.0052, tall=.004, sunk=.001, bevel=.0008)
DISC = dict(
    inner=.112, thick=.034, behind=.034, slots=30, slot=(.0036, .046), near=.55, bevel=.0015, vent_start=.38, vent_in=.40, vent_deep=.006, vent_out=.60, vent_stop=.62,
    crease=40, rim=.001, stagger=.012, slot_reach=.30, slot_lean=.06, slot_half=.7, slot_proud=.0006,
)
CALIPER = dict(low=.118, over=.019, half=.043, span=66, bevel=.005, front=196, rear=-14)
TYRE = dict(bead=((.024, -.010), (.012, .001), (.0035, .006), (.0025, .013), (.0055, .0155)), wall=.0015, wall_at=.45, widest=.58, shoulder=((.0025, .024), (.009, .0105), (.020, .0035), (.036, .0008)), crease=46)
RIM = dict(
    face=.013, lip_out=((.012, .0045), (.002, .0040)), lip_front=(.0015, -.0060), lip_in=((.003, -.0085), (.010, -.0100), (.026, -.0155)), look_in=.03, crease=60,
    barrel_front=((.026, -.0155), (.050, -.0290)), waist=.020, waist_deep=.0340, barrel_back=((.030, -.0230), (.012, -.0080), (.012, .0040)),
)
CAP = dict(profile=((.0125, .0), (.0095, .0165), (.0125, .0195)), sides=20, crease=40)
BELL = dict(edge=((.004, .001), (-.001, -.004), (-.012, -.016)), deep=.014, bore=.050, crease=60)
SPOKE_CUT = dict(into_rim=.006, behind=.006, dish=1.7, fan=.8, heel=.36, slope=1.4, crease=40)
CALIPER_CUT = dict(top=(-.86, .86, 9), foot_cut=.010, foot=.92, low_run=(-.6, .6, 5), top_cut=.014, radius=.16, outer=.010, clear=.004, inner=.012)
BRIDGE = dict(wide=.84, low=.016, high=.002, run=(.84, -.84, 7), over=.006)
PADS = dict(low=.016, high=.020, thick=.014, bevel=.0035, far=.74, near=.10)


def oriented(mesh: Mesh) -> Mesh:
    points, normals, tris = mesh
    away = np.stack([points[:, 0] * 0, points[:, 1], points[:, 2]], 1)
    return mesh if (normals * away).sum() >= 0 else (points, -normals, tris[:, ::-1])


def tyre(wheel: dict) -> Mesh:
    half, outer, bead = wheel['wide'] / 2, wheel['hub'][1], wheel['flange']
    tall = outer - bead
    side = [*((-half + x, bead + r) for x, r in TYRE['bead']), (-half + TYRE['wall'], bead + tall * TYRE['wall_at']), (-half, bead + tall * TYRE['widest']), *((-half + x, outer - r) for x, r in TYRE['shoulder'])]
    tread = []
    for place in wheel['grooves']:
        x, wide, deep = place * wheel['wide'], GROOVE['wide'] / 2, GROOVE['deep']
        tread += [(x - wide - GROOVE['bevel'], outer), (x - wide + GROOVE['bevel'], outer - deep), (x + wide - GROOVE['bevel'], outer - deep), (x + wide + GROOVE['bevel'], outer)]
    profile = [*side, *tread, *((-x, r) for x, r in side[::-1])]
    return oriented(lathe(profile, SIDES['tyre'], TYRE['crease']))


def rim(wheel: dict) -> tuple[Mesh, Mesh]:
    half, flange = wheel['wide'] / 2, wheel['flange']
    face = -half + RIM['face']
    lip = [*((face + x, flange + r) for x, r in RIM['lip_out']), *((face, flange + r) for r in RIM['lip_front']), *((face + x, flange + r) for x, r in RIM['lip_in'])]
    barrel = [*((face + x, flange + r) for x, r in RIM['barrel_front']), (RIM['waist'], flange - RIM['waist_deep']), *((half - x, flange + r) for x, r in RIM['barrel_back'])]

    def inward(mesh: Mesh) -> Mesh:
        points, normals, tris = mesh
        ways = np.stack([np.full(len(points), -RIM['look_in']), -points[:, 1], -points[:, 2]], 1)
        return mesh if (normals * ways).sum() >= 0 else (points, -normals, tris[:, ::-1])

    return inward(lathe(lip, SIDES['barrel'], RIM['crease'])), inward(lathe(barrel, SIDES['barrel'], RIM['crease']))


def spokes(wheel: dict) -> Mesh:
    half, flange = wheel['wide'] / 2, wheel['flange']
    face, made = -half + RIM['face'], []
    share = np.linspace(0, 1, SPOKES['rows'])
    radius = SPOKES['root'] + (flange - SPOKES['tip'] + SPOKE_CUT['into_rim'] - SPOKES['root']) * share
    front = face + SPOKE_CUT['behind'] + wheel['concave'] * (1 - share) ** SPOKE_CUT['dish']
    wide, deep = (np.interp(share, [0, .5, 1], SPOKES[name]) for name in ('wide', 'deep'))
    cut = SPOKES['chamfer']
    for pair in range(SPOKES['pairs']):
        for side in (-1, 1):
            angle = 2 * pi * pair / SPOKES['pairs'] + side * np.radians(SPOKES['near'] + (SPOKES['far'] - SPOKES['near']) * share ** SPOKE_CUT['fan'])
            rows = []
            for r, x, w, d, a in zip(radius, front, wide, deep, angle):
                out, across = np.array([0, cos(a), sin(a)]), np.array([0, -sin(a), cos(a)])
                section = [(-w * SPOKE_CUT['heel'], x + d), (-w / 2, x + cut * SPOKE_CUT['slope']), (-w / 2 + cut, x), (w / 2 - cut, x), (w / 2, x + cut * SPOKE_CUT['slope']), (w * SPOKE_CUT['heel'], x + d)]
                rows.append([out * r + across * t + np.array([depth, 0, 0]) for t, depth in section])
            made.append(outward(shell(np.array(rows), True, crease=SPOKE_CUT['crease'])))
    return joined(made)


def hub(wheel: dict) -> tuple[Mesh, Mesh, Mesh]:
    front = -wheel['wide'] / 2 + RIM['face'] + SPOKE_CUT['behind'] + wheel['concave'] - HUB['proud']
    radius, cut = HUB['radius'], HUB['chamfer']
    plate = lathe([(front + HUB['back'], radius), (front + cut, radius), (front, radius - cut), (front, HUB['bore'] + HUB['lip']), (front + HUB['lip'], HUB['bore']), (front + HUB['seat'], HUB['bore'])], SIDES['hub'], HUB['crease'])
    plate = plate if (plate[1][:, 0] < -.5).sum() > (plate[1][:, 0] > .5).sum() else (plate[0], -plate[1], plate[2][:, ::-1])
    count = NUT['notches'] * 4
    ring = [(NUT['radius'] * (1 if k % 4 < 2 else NUT['notch']), 2 * pi * (k + (NUT['skew'] if k % 2 else -NUT['skew'])) / count) for k in range(count)]
    nut = slab([(r * cos(a), r * sin(a)) for r, a in ring], front - NUT['tall'] + NUT['sunk'], front + NUT['sunk'], NUT['bevel'], lambda spots, level: np.stack([np.full(len(spots), level), spots[:, 0], spots[:, 1]], 1))
    cap = lathe([(front - NUT['tall'] + x, r) for x, r in CAP['profile']], CAP['sides'], CAP['crease'])
    cap = cap if cap[1][:, 0].sum() < 0 else (cap[0], -cap[1], cap[2][:, ::-1])
    bolts = []
    for k in range(BOLTS['count']):
        a = 2 * pi * (k + .5) / BOLTS['count']
        spot = np.array([cos(a), sin(a)]) * BOLTS['ring']
        outline = [(spot[0] + cos(b) * BOLTS['radius'], spot[1] + sin(b) * BOLTS['radius']) for b in np.arange(6) * pi / 3]
        bolts.append(slab(outline, front - BOLTS['tall'], front + BOLTS['sunk'], BOLTS['bevel'], lambda spots, level: np.stack([np.full(len(spots), level), spots[:, 0], spots[:, 1]], 1)))
    return plate, joined([nut, cap]), joined(bolts)


def disc_face(wheel: dict) -> float:
    return -wheel['wide'] / 2 + RIM['face'] + SPOKE_CUT['behind'] + wheel['concave'] + SPOKES['deep'][0] + DISC['behind'] * DISC['near']


def disc(wheel: dict) -> tuple[Mesh, Mesh, Mesh]:
    front, inner, outer, thick = disc_face(wheel), DISC['inner'], wheel['disc'], DISC['thick']
    profile = [
        (front + DISC['bevel'], inner), (front, inner + DISC['bevel']), (front, outer - DISC['bevel']), (front + DISC['bevel'], outer),
        (front + thick * DISC['vent_start'], outer), (front + thick * DISC['vent_in'], outer - DISC['vent_deep']),
        (front + thick * DISC['vent_out'], outer - DISC['vent_deep']), (front + thick * DISC['vent_stop'], outer), (front + thick - DISC['bevel'], outer),
        (front + thick, outer - DISC['bevel']), (front + thick, inner),
    ]
    ring = lathe(profile, SIDES['disc'], DISC['crease'])
    ring = ring if (ring[1] * np.stack([ring[0][:, 0] * 0, ring[0][:, 1], ring[0][:, 2]], 1))[np.hypot(ring[0][:, 1], ring[0][:, 2]) > outer - DISC['rim']].sum() > 0 else (ring[0], -ring[1], ring[2][:, ::-1])
    bell = lathe([*((front + x, inner + r) for x, r in BELL['edge']), (front - BELL['deep'], BELL['bore'])], SIDES['hub'], BELL['crease'])
    bell = bell if bell[1][:, 0].sum() < 0 else (bell[0], -bell[1], bell[2][:, ::-1])
    wide, long = DISC['slot']
    rows, faces = [], []
    middle = (inner + outer) / 2
    for k in range(DISC['slots']):
        a = 2 * pi * k / DISC['slots']
        shift = (k % 3 - 1) * DISC['stagger']
        for step in (-1, 1):
            r, lean = middle + shift + step * long * DISC['slot_reach'], a + step * DISC['slot_lean']
            out, across = np.array([0, cos(lean), sin(lean)]), np.array([0, -sin(lean), cos(lean)])
            rows += [out * r - across * wide * DISC['slot_half'] + (front - DISC['slot_proud'], 0, 0), out * r + across * wide * DISC['slot_half'] + (front - DISC['slot_proud'], 0, 0)]
        faces.append((k * 4, k * 4 + 1, k * 4 + 3, k * 4 + 2))
    slots = dressed(rows, faces)
    slots = slots if slots[1][:, 0].sum() < 0 else (slots[0], -slots[1], slots[2][:, ::-1])
    return ring, bell, slots


def caliper(name: str) -> Mesh:
    wheel = WHEELS[name]
    front, low, high = disc_face(wheel), CALIPER['low'], wheel['disc'] + CALIPER['over']
    middle, half = radians(CALIPER[name]), radians(CALIPER['span'] / 2)
    top = [(half * k, high) for k in np.linspace(*CALIPER_CUT['top'])]
    outline = [
        (-half, low + CALIPER_CUT['foot_cut']), (-half * CALIPER_CUT['foot'], low), *((half * k, low) for k in np.linspace(*CALIPER_CUT['low_run'])),
        (half * CALIPER_CUT['foot'], low), (half, low + CALIPER_CUT['foot_cut']), (half, high - CALIPER_CUT['top_cut']), *top[::-1], (-half, high - CALIPER_CUT['top_cut']),
    ]

    def place(spots: np.ndarray, level: float) -> np.ndarray:
        r, a = spots[:, 1], middle + spots[:, 0] / CALIPER_CUT['radius']
        return np.stack([np.full(len(spots), level), r * np.sin(a), r * np.cos(a)], 1)

    flat = [(a * CALIPER_CUT['radius'], r) for a, r in outline]
    thick = DISC['thick']
    outside = slab(flat, front - CALIPER['half'] + CALIPER_CUT['outer'], front - CALIPER_CUT['clear'], CALIPER['bevel'], place)
    inside = slab(flat, front + thick + CALIPER_CUT['clear'], front + thick + CALIPER['half'] - CALIPER_CUT['inner'], CALIPER['bevel'], place)
    bridge = slab(
        [(a * CALIPER_CUT['radius'], r) for a, r in [(-half * BRIDGE['wide'], high - BRIDGE['low']), (half * BRIDGE['wide'], high - BRIDGE['low']), *((half * k, high - BRIDGE['high']) for k in np.linspace(*BRIDGE['run']))]],
        front - BRIDGE['over'], front + thick + BRIDGE['over'], 0, place,
    )
    pads = [
        slab([(a * CALIPER_CUT['radius'], r) for a, r in ((from_, low + PADS['low']), (to, low + PADS['low']), (to, high - PADS['high']), (from_, high - PADS['high']))], front - CALIPER['half'], front - CALIPER['half'] + PADS['thick'], PADS['bevel'], place)
        for from_, to in ((-half * PADS['far'], -half * PADS['near']), (half * PADS['near'], half * PADS['far']))
    ]
    made = joined([outside, inside, bridge, *pads])
    hub_at = np.array(wheel['hub'])
    return made[0] + hub_at, made[1], made[2]


def wheel_parts(name: str) -> list[Part]:
    wheel = WHEELS[name]
    lip, barrel = rim(wheel)
    plate, nut, bolts = hub(wheel)
    ring, bell, slots = disc(wheel)
    title = name.capitalize()
    return [
        (f'{title}Tyre', 'Tyre', tyre(wheel)), (f'{title}Rim', 'Rim', joined([lip, spokes(wheel), plate])), (f'{title}Barrel', 'Graphite', barrel), (f'{title}Nut', 'Titanium', joined([nut, bolts])),
        (f'{title}Disc', 'BrakeRotor', ring), (f'{title}Bell', 'Graphite', bell), (f'{title}Slots', 'PanelGap', slots),
    ]
