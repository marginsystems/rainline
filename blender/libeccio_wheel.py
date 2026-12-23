from __future__ import annotations
from dataclasses import replace
import numpy as np
from libeccio_form import FRONT, REAR
from libeccio_kernel import Array, Mesh, lathe, moved, plate, quads, shaped, solid, triangulate, unit
from libeccio_skin import outline

TREAD = dict(deep=.0070, drawn=.170, centre=.0150, count=46, ribs=((.0235, .0660, .0004, .80, 2.3), (.0750, .1240, .0016, .74, 2.0), (.1240, .1560, .0085, .74, 1.1)))
WHEELS = {
    'Front': dict(at=FRONT, hub=.852, width=.285, rim=.2830, dish=.034, face=.050, disc=.192),
    'Rear': dict(at=REAR, hub=.868, width=.340, rim=.2970, dish=.072, face=.098, disc=.186),
}
SPOKES = dict(count=10, hub=.050, fork=.52, spread=.135, stations=8)
CALIPER = dict(turn=2.86, thick=.078, mean=.158, pistons=(-.40, 0, .40), shape=[(-.66, .118, .010), (.66, .118, .010), (.72, .150, .010), (.60, .212, .012), (.20, .219, .02), (-.20, .219, .02), (-.60, .212, .012), (-.72, .150, .010)], boss=[(-.002, .0265), (.0035, .0258), (.0055, .0235), (.0045, .0165), (.0035, .0150)])
SECTION = [(-.5, -1), (-.5, -.42), (-.34, 0), (.34, 0), (.5, -.42), (.5, -1)]


def outward(mesh: Mesh) -> Mesh:
    return moved(mesh, np.array([[0, 0, -1.], [0, 1, 0], [1, 0, 0]]))


def walls(wheel: dict) -> list[tuple[float, float]]:
    half, edge, top = wheel['width'] / 2, wheel['rim'], wheel['at']['radius']
    tall, floor = top - edge, top - TREAD['deep']
    inner = [(-half + .018, edge - .002), (-half + .005, edge + .010), (-half, edge + .42 * tall), (-half + .004, top - .022), (-half + .013, top - .0095), (-half + .026, floor)]
    outer = [(half - .026, floor), (half - .013, top - .0095), (half - .004, top - .022), (half - .0006, edge + .60 * tall), (half - .0016, edge + .585 * tall), (half - .0012, edge + .42 * tall), (half - .0002, edge + .405 * tall), (half + .0004, edge + .0165), (half + .0030, edge + .0130), (half + .0030, edge + .0085), (half - .004, edge + .0055), (half - .018, edge - .002)]
    return inner + [(-half * .3, floor), (half * .3, floor)] + outer


def block(low: float, high: float, turn: float, long: float, slant: float, tops: tuple[float, float], floor: float) -> tuple[Array, Array]:
    side = np.array([low, high])
    along = turn + np.linspace(0, long, 3)[:, None] + slant * np.array([0, abs(high - low)])[None]
    rings = []
    for radius in (np.full(2, floor), np.asarray(tops)):
        rings.append(np.stack([radius * np.cos(along), radius * np.sin(along), np.broadcast_to(side, along.shape)], -1).reshape(-1, 3))
    faces = [(6, 8, 7), (7, 8, 9), (8, 10, 9), (9, 10, 11)]
    border = [0, 2, 4, 5, 3, 1]
    for a, b in zip(border, border[1:] + border[:1]):
        faces += [(a, b, b + 6), (a, b + 6, a + 6)]
    return np.vstack(rings), np.array(faces)


def tyre(wheel: dict) -> list[Mesh]:
    size, top = wheel['width'] / 2 / TREAD['drawn'], wheel['at']['radius']
    floor, step = top - TREAD['deep'] - .002, 2 * np.pi / TREAD['count']
    parts = [lathe('Tyre walls', 'Tyre', walls(wheel), 80, .5)]
    middle = TREAD['centre'] * size
    parts.append(lathe('Tyre centre rib', 'Tyre', [(-middle, floor), (-middle, top - .0012), (-middle + .0014, top), (middle - .0014, top), (middle, top - .0012), (middle, floor)], 80, .5))
    points, faces, offset = [], [], 0
    for sign in (-1, 1):
        for order, (low, high, drop, share, slant) in enumerate(TREAD['ribs']):
            for k in range(TREAD['count']):
                rows, mesh = block(sign * low * size, sign * high * size, (k + .5 * (sign > 0) + .31 * order) * step, step * share, slant / size, (top, top - drop), floor)
                points.append(rows)
                faces.append(mesh + offset)
                offset += len(rows)
    cloud, mesh = np.vstack(points), np.vstack(faces)
    a, b, c = (cloud[mesh[:, k]] for k in range(3))
    volume = np.einsum('ij,ij->i', a, np.cross(b, c)).reshape(len(points), -1).sum(1)
    turned = np.repeat(volume < 0, len(mesh) // len(points))
    mesh[turned] = mesh[turned][:, ::-1]
    parts.append(shaped('Tyre blocks', 'Tyre', cloud, mesh, .5))
    return [outward(part) for part in parts]


def rim(wheel: dict) -> list[Mesh]:
    half, edge, dish = wheel['width'] / 2, wheel['rim'], wheel['dish']
    lip = [(half - .020, edge + .004), (half - .002, edge + .0045), (half + .0025, edge + .0025), (half + .0035, edge - .0010), (half + .0015, edge - .0050), (half - .008, edge - .0095), (half - dish + .006, edge - .0125), (half - dish, edge - .0150)]
    barrel = [(half - dish, edge - .0150), (half - dish - .003, edge - .0230), (half - dish - .018, edge - .0290), (half - dish - .060, edge - .0400), (-half + .06, edge - .0400), (-half + .02, edge - .0140), (-half, edge - .0040)]
    parts = [lathe('Rim lip', 'Lip', lip, 72, .5), lathe('Rim barrel', 'Rim', barrel, 60, .5)]
    face = half - wheel['face']
    hub = [(face - .060, .070), (face - .006, .070), (face - .001, .0660), (face, .0600), (face, .0400)]
    parts += [lathe('Rim hub', 'Rim', hub, 40, .5)]
    nut = [(face - .004, .0400), (face + .014, .0372), (face + .017, .0345), (face + .017, .0270), (face + .012, .0255), (face + .012, 0)]
    hexed = lambda points, turn: points * np.where(np.abs(points[:, 2] - face - .008) < .012, 1 - .035 * np.cos(6 * turn), 1)[:, None] ** np.array([1, 1, 0])
    parts.append(lathe('Rim nut', 'Lip', nut, 48, .5, hexed))
    return [outward(part) for part in parts]


def spokes(wheel: dict) -> list[Mesh]:
    half, edge, out = wheel['width'] / 2, wheel['rim'], []
    share = np.linspace(0, 1, SPOKES['stations'])
    radius = SPOKES['hub'] + (edge - .019 - SPOKES['hub']) * share
    face = half - wheel['face'] + (wheel['face'] - wheel['dish'] - .004) * share ** 1.7
    apart = SPOKES['spread'] * np.maximum(share - SPOKES['fork'] * .55, 0) ** 1.25 / (1 - SPOKES['fork'] * .55) ** 1.25
    wide = np.interp(share, [0, .30, SPOKES['fork'], .72, 1], [.0300, .0215, .0190, .0145, .0210])
    thick = np.interp(share, [0, .5, 1], [.044, .032, .024])
    section = np.asarray(SECTION)
    count = len(section)
    for spoke in range(SPOKES['count']):
        for sign in (-1, 1):
            turn = 2 * np.pi * spoke / SPOKES['count'] + sign * apart
            along = np.stack([radius * np.cos(turn), radius * np.sin(turn), face], 1)
            way = unit(np.gradient(along, axis=0) * [1, 1, 0])
            across = np.stack([-way[:, 1], way[:, 0], np.zeros(len(way))], 1)
            points = (along[:, None] + across[:, None] * (section[None, :, :1] * wide[:, None, None]) + np.array([0, 0, 1.]) * (section[None, :, 1:] * thick[:, None, None])).reshape(-1, 3)
            faces = np.vstack([quads(len(share), count, closed=True), triangulate(range(count)), triangulate(range(len(points) - 1, len(points) - count - 1, -1))])
            out.append(outward(solid('Rim spokes', 'Rim', points, faces, .45)))
    return out


def disc(wheel: dict) -> list[Mesh]:
    size = wheel['disc']
    level = wheel['width'] / 2 - wheel['face'] - .070
    return [outward(lathe('Brake disc', 'Lip', [(level - .030, size), (level - .001, size), (level, size - .002), (level, .104), (level + .004, .100), (level + .022, .092), (level + .024, .060)], 60, .5))]


def wheels() -> dict[str, list[Mesh]]:
    return {name: [replace(part, name=f'{name} {part.name.lower()}') for part in tyre(wheel) + rim(wheel) + spokes(wheel) + disc(wheel)] for name, wheel in WHEELS.items()}


def calipers() -> list[Mesh]:
    out = []
    for wheel in WHEELS.values():
        size, level = wheel['disc'] / .192, wheel['width'] / 2 - wheel['face'] - .085
        hub = np.array([-wheel['hub'], wheel['at']['y'], wheel['at']['z']])

        def seat(turn: Array, radius: Array, out_by: Array | float) -> Array:
            return hub + np.stack([np.broadcast_to(-level - out_by, turn.shape), np.sin(turn) * radius * size, np.cos(turn) * radius * size], 1)

        block = outline([(turn + CALIPER['turn'], radius, corner) for turn, radius, corner in CALIPER['shape']], 4)
        parts = [plate('Calipers', 'Caliper', block, CALIPER['thick'], .006, lambda row, height: seat(row[:, 0], row[:, 1], height), .6)]
        for turn in CALIPER['pistons']:
            middle, spin = turn + CALIPER['turn'], np.arange(18) / 18 * 2 * np.pi
            rows = [seat(middle + np.cos(spin) * r / CALIPER['mean'], CALIPER['mean'] + np.sin(spin) * r, CALIPER['thick'] / 2 + h) for h, r in CALIPER['boss']]
            points = np.vstack([*rows, seat(np.array([middle]), np.array([CALIPER['mean']]), CALIPER['thick'] / 2 + CALIPER['boss'][-1][0])])
            last = (len(rows) - 1) * 18
            fan = np.stack([np.arange(18) + last, (np.arange(18) + 1) % 18 + last, np.full(18, len(points) - 1)], 1)
            ahead = np.cross(points[fan[0, 1]] - points[fan[0, 0]], points[fan[0, 2]] - points[fan[0, 0]])[0] < 0
            parts.append(shaped('Caliper bosses', 'Caliper', points, np.vstack([quads(len(rows), 18, closed=True, flip=ahead), fan if ahead else fan[:, ::-1]]), .5))
        out += parts
    return out
