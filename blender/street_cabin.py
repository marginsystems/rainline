from __future__ import annotations
from dataclasses import dataclass, replace
import numpy as np
from street_kernel import Array, Block, Mesh, blocks, box, cast, clip, lathe, moved, netted, settle, swept, turned
from street_skin import Skin

LOW, SOFT, BACK, BENCH_BACK = .44, 1.3, -.36, -.40
LINER = dict(thick=.034, cell=.045, dash=.04, across=(-.12, 1.), up=(.36, 1.6), past=(.1, .2), shy=.006, arch=.03, side=.49, seam=.01)
SEAT = (
    Block('Seat', (.50, .15, .50), (0, .56, .22), .045, -.12, SOFT), Block('Seat', (.47, .60, .13), (0, .88, -.11), .045, BACK, SOFT),
    Block('Seat', (.10, .50, .17), (-.20, .86, -.07), .035, BACK, SOFT), Block('Seat', (.10, .50, .17), (.20, .86, -.07), .035, BACK, SOFT),
    Block('Seat', (.27, .17, .085), (0, 1.265, -.245), .034, BACK, SOFT), Block('Chrome', (.012, .10, .012), (-.05, 1.16, -.215), .003, BACK), Block('Chrome', (.012, .10, .012), (.05, 1.16, -.215), .003, BACK),
)
SEATS = (.36, -.36)
FLOOR = (Block('Card', (1.36, .02, 2.75), (0, LOW + .01, -.28)), Block('Card', (.20, .24, .80), (0, .62, .30), .03))
BENCH = (
    Block('Seat', (1.22, .16, .46), (0, .60, .24), .045, -.12, SOFT), Block('Seat', (1.24, .56, .13), (0, .88, -.10), .045, BENCH_BACK, SOFT),
    *(Block('Seat', (.25, .13, .08), (x, 1.195, -.235), .03, BENCH_BACK, SOFT) for x in (-.40, 0, .40)), Block('Card', (1.16, .56 - LOW, .38), (0, LOW + (.56 - LOW) / 2, .24)),
)
SHELF = dict(wide=1.26, thick=.018)
DASH = dict(half=.72, rows=9, bow=-.10, crease=.5, profile=((.46, -.045), (.20, .005), (.03, .010), (-.015, -.015), (-.010, -.10), (.05, -.16), (.06, -.42), (.46, -.42)))
HOOD, SCREEN = Block('Dash', (.34, .075, .16), (0, .035, .05), .025, crease=1.), Block('Gloss', (.27, .145, .012), (0, .045, -.012), .003, -.10)
STEERING = dict(aside=.37, at=(-.035, -.20), lean=-.42, ring=.182, tube=.0145, round=7, steps=26, crease=1.3)
SPOKES = (Block('Dash', (.05, .11, .15), (0, -.01, 0), .02, crease=1.2), Block('Dash', (.018, .032, .34), (0, .005, 0), .006), Block('Dash', (.018, .16, .040), (0, -.09, 0), .006))
SHAFT = Block('Dash', (.27, .062, .062), (-.135, -.006, 0), .016, crease=1.2)
MIRROR = dict(roof=.10, down=.105, ahead=.015, above=.4, beside=.02, reach=.9, short=.004, stem=(.020, .014), stem_ahead=.013)
GLASS = Block('Gloss', (.23, .062, .022), bevel=.008, lean=-.15)


@dataclass(frozen=True)
class Cabin:
    seat: float
    bench: float
    dash: float
    shelf: tuple[float, float, float] | None
    wheel_side: int = 1


def lining(skin: Skin) -> list[Mesh]:
    form, dash = skin.form, skin.cuts.windscreen.foot + LINER['dash']
    inner = lambda points: form(points) - LINER['thick']
    (left, right), (bottom, top), (behind, ahead), shy = LINER['across'], LINER['up'], LINER['past'], LINER['shy']
    points, faces = netted(inner, (left, bottom, form.tail.a.min() - behind), (right, top, dash + ahead), LINER['cell'])
    points, normals = settle(inner, points)
    shell = Mesh('Card', points, normals, np.zeros((len(points), 2)), faces)
    for field in (lambda p: p[:, 0], lambda p: p[:, 1] - LOW, lambda p: dash - p[:, 2], lambda p: -skin.windscreen(p) - shy, lambda p: -skin.daylight(p) - shy, lambda p: -skin.rear_screen(p) - shy):
        shell, _ = clip(shell, field(shell.points))
    base, seam = form.base, LINER['seam']
    for axle in (base.front, base.rear):
        x, y, z = shell.points.T
        shell, _ = clip(shell, np.maximum(np.hypot(y - base.radius, z - axle) - base.arch - LINER['arch'], LINER['side'] - x))
    low, high = clip(shell, form.belt + seam - shell.points[:, 1])[0], clip(shell, shell.points[:, 1] - form.belt - seam)[0]
    turned_in = lambda mesh, finish: replace(mesh, finish=finish, normals=-mesh.normals, faces=mesh.faces[:, ::-1])
    return [turned_in(low, 'Card'), turned_in(high, 'Lining')]


def dash(skin: Skin, plan: Cabin) -> list[Mesh]:
    z, y, half, rows = plan.dash, skin.form.belt, DASH['half'], DASH['rows']
    across = np.linspace(-half, half, rows)
    path = np.stack([across, np.zeros(rows), DASH['bow'] * (across / half) ** 2], 1)
    pad = swept('Dash', path, np.array([0, 0, 1.]), np.array([0, 1., 0]), [(z + along, y + up) for along, up in DASH['profile']], DASH['crease'])
    x, lean, (up, along), ring, tube = STEERING['aside'] * plan.wheel_side, turned(0, STEERING['lean']), STEERING['at'], STEERING['ring'], STEERING['tube']
    column = np.stack([-lean[:, 2], lean[:, 1], np.array([1., 0, 0])], 1)
    hoop = [(np.cos(a) * tube, ring + np.sin(a) * tube) for a in np.linspace(0, 2 * np.pi, STEERING['round'])]
    shaft, wheel = blocks([SHAFT]), [lathe('Dash', hoop, STEERING['steps'], STEERING['crease']), *blocks(SPOKES)]
    return [pad, *blocks([HOOD], (x, y, z)), *blocks([SCREEN], (0, y, z)), *(moved(part, column, np.array([x, y + up, z + along])) for part in [*shaft, *wheel])]


def mirror(skin: Skin) -> list[Mesh]:
    form, top = skin.form, skin.cuts.windscreen.top
    roof = float(form.roof(np.full(1, top + MIRROR['roof']))[0])
    low, ahead, (wide, deep) = roof - MIRROR['down'], top + MIRROR['ahead'], MIRROR['stem']
    above = float(cast(form, np.array([[0, roof + MIRROR['above'], ahead + MIRROR['beside']]]), np.array([[0, -1., 0]]), MIRROR['reach'])[0][0, 1]) - MIRROR['short']
    return [*blocks([GLASS], (0, low, ahead)), box('Gloss', (wide, above - low, deep), (0, (above + low) / 2, ahead + MIRROR['stem_ahead']))]


def cabin(skin: Skin, plan: Cabin) -> tuple[list[Mesh], list[Mesh]]:
    centre = [part for x in SEATS for part in blocks(SEAT, (x, 0, plan.seat))]
    centre += [*dash(skin, plan), *blocks(FLOOR, (0, 0, plan.seat)), *blocks(BENCH, (0, 0, plan.bench))]
    if plan.shelf:
        start, end, y = plan.shelf
        centre.append(box('Card', (SHELF['wide'], SHELF['thick'], start - end), (0, y, (start + end) / 2)))
    return lining(skin), [*centre, *mirror(skin)]
