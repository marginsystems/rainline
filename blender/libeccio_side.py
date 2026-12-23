from __future__ import annotations
from dataclasses import replace
import numpy as np
from libeccio_form import FRONT, REAR, cabin, cast, netted, refined, roof, settle
from libeccio_kernel import Array, Mesh, chains, clip, frame, lathe, moved, quads, ramp, shaped, spaced, swept, unit
from libeccio_skin import belt, shifted

SKIRT = [(-.12, -.0050), (.022, -.0050), (.0300, -.0020), (.0320, .0020), (.0290, .0050), (.012, .0080), (-.12, .0080)]
LOUVRE = [(.004, -.0012), (.0055, .0016), (.018, .0028), (.040, .0008), (.040, -.0010), (.018, -.0022)]
POD = dict(wide=.112, tall=.052, nose=.112, tail=.26, cut=.034)
POD_AT, POD_FOOT = (1.005, .948, .335), (.868, .375)
ARM = [(-.034, 0), (-.024, .0042), (.004, .0062), (.026, .0040), (.036, 0), (.026, -.0040), (.004, -.0062), (-.024, -.0042)]
CAP = [(-.004, .0530), (.0022, .0530), (.0040, .0515), (.0044, .0480), (.0030, .0462), (.0030, .0200), (.0052, .0185), (.0056, 0)]
CAP_AT = (.800, -1.010)
BED, FLOOR = .119, .300


def beside(y: Array | float, z: Array) -> tuple[Array, Array]:
    y, z = np.broadcast_arrays(np.asarray(y, float), np.asarray(z, float))
    return cast(np.stack([np.full(len(z), 1.25), y, z], 1), np.array([[-1., 0, 0]]), .8)


def gill(hole: Mesh) -> list[Mesh]:
    out = [shifted(hole, .046, 'PanelGap', 'Gill floor')]
    for share in (.16, .39, .62, .85):
        y = .375 + share * .270
        points, _ = beside(np.linspace(y - .012, y + .006, 6), np.linspace(.925, .745 + abs(share - .55) * .10, 6))
        out.append(swept('Gill slats', 'Shell', points, np.array([-.93, -.36, 0]), np.array([-.36, .93, 0]), LOUVRE, .8))
    return out


def skirt() -> list[Mesh]:
    z = np.linspace(.945, -.930, 40)
    points, _ = beside(.150, z)
    line = points * [1, 0, 1] + [0, .126, 0]
    size = np.minimum(ramp(.99, .80, z), 1) * .5 + .5
    return [swept('Side skirt', 'Accent', line, np.array([1., 0, 0]), np.array([0, 1., 0]), SKIRT, .5, scale=size)]


def liners() -> list[Mesh]:
    out = []
    for wheel in (FRONT, REAR):
        radius = wheel['arch'] + .010
        dip = np.arcsin((BED - wheel['y']) / radius)
        turn = np.linspace(dip, np.pi - dip, 34)
        y, z = wheel['y'] + np.sin(turn) * radius, wheel['z'] + np.cos(turn) * radius
        edge, _ = beside(np.clip(y, .13, None), z)
        rows = [np.stack([edge[:, 0] - .018, y, z], 1), np.stack([np.full(34, .600), y, z], 1)]
        points = np.vstack([*rows, [[.600, wheel['y'], wheel['z']]]])
        fan = np.stack([np.append(np.arange(33) + 35, 34), np.arange(34) + 34, np.full(34, 68)], 1)
        out.append(shaped('Arch liners', 'Soot', points, np.vstack([quads(2, 34), fan]), .6))
    return out


def tub() -> list[Mesh]:
    z = np.concatenate([np.linspace(.46, -1.60, 22)])
    top = belt(z) - .012
    wide = np.minimum(cabin(top, z) - .020, .80)
    low = np.minimum(wide, .74)
    wall = np.stack([np.stack([wide, top, z], 1), np.stack([low, np.full(22, FLOOR), z], 1)]).reshape(-1, 3)
    base = np.stack([np.stack([low, np.full(22, FLOOR), z], 1), np.stack([np.zeros(22), np.full(22, FLOOR), z], 1)]).reshape(-1, 3)
    out = [shaped('Cabin walls', 'Trim', wall, quads(2, 22), .6), shaped('Cabin floor', 'Trim', base, quads(2, 22), .6)]
    for at, flip in ((0, True), (21, False)):
        square = np.array([[0, top[at], z[at]], [wide[at], top[at], z[at]], [0, FLOOR, z[at]], [low[at], FLOOR, z[at]]])
        out.append(shaped('Cabin ends', 'Trim', square, quads(2, 2, flip=flip), .6))
    z = np.linspace(-.10, -1.00, 10)
    x = np.linspace(0, 1, 6)
    grid = np.stack([np.outer(cabin(np.full(10, 1.08), z) - .05, x), np.zeros((10, 6)), np.repeat(z[:, None], 6, 1)], -1).reshape(-1, 3)
    grid[:, 1] = roof(grid[:, 0], grid[:, 2]) - .028
    out.append(shaped('Cabin lining', 'Trim', grid, quads(10, 6, flip=True), .8))
    return out


def pod(points: Array) -> Array:
    x, y, z = points.T
    lean = z + .26 * x
    long = np.where(lean > 0, POD['nose'], POD['tail'])
    tall = POD['tall'] * (1 + .22 * np.clip(x / POD['wide'], -1, 1))
    share = (np.abs(x / POD['wide']) ** 3 + np.abs((y - .10 * x) / tall) ** 2.6 + np.abs(lean / long) ** 2.2 + 1e-9) ** (1 / 2.6)
    return (1 - share) * POD['tall']


def mirror() -> list[Mesh]:
    points, faces = netted(pod, (-.13, -.08, -.10), (.13, .08, .16), .020)
    points, normals = settle(pod, points)
    points, normals, faces = refined(pod, points, normals, faces, bend=.08, gap=.0009, least=.008)
    shell, rim = clip(Mesh('Mirrors', 'Paint', points, normals, points[:, :2] * 0, faces), points[:, 2] + .26 * points[:, 0] + POD['cut'])
    split = shell.points[:, 1] - .10 * shell.points[:, 0] + .013
    parts = [clip(shell, split)[0], replace(clip(shell, -split)[0], material='Shell')]
    loop = spaced(max(chains(rim), key=len), .008)[:-1]
    middle = loop.mean(0)
    rows = [loop, middle + (loop - middle) * .955 - [0, 0, .0022], middle + (loop - middle) * .925 - [0, 0, .0010], middle + (loop - middle) * .900 + [0, 0, .0075]]
    parts.append(shaped('Mirrors', 'Shell', np.vstack(rows), quads(4, len(loop), closed=True), .7))
    glass, count = middle + (loop - middle) * .905 + [0, 0, .0070], len(loop)
    around = np.arange(count)
    parts.append(shaped('Mirrors', 'Chrome', np.vstack([glass, glass.mean(0)]), np.stack([around, (around + 1) % count, np.full(count, count)], 1), .7))
    hand = parts[-2].normals[:, 2].mean() < 0, parts[-1].normals[:, 2].mean() < 0
    parts[-2:] = [part if right else replace(part, faces=part.faces[:, ::-1], normals=-part.normals) for part, right in zip(parts[-2:], hand)]
    parts = [moved(part, shift=POD_AT) for part in parts]
    (foot,), _ = cast(np.array([[POD_FOOT[0], 1.3, POD_FOOT[1]]]), np.array([[0, -1., 0]]), .8)
    head = np.array(POD_AT) + [-.030, -POD['tall'] * .84, .018]
    share = np.linspace(0, 1, 10)[:, None]
    path = foot - [0, .006, 0] + (head - foot + [0, .010, 0]) * np.hstack([share ** .8, ramp(0, 1, share) * .7 + share * .3, share])
    way = unit(np.gradient(path, axis=0))
    ahead = np.array([0, 0, 1.])
    size = (1.25 - .45 * ramp(0, .45, share) + .20 * ramp(.7, 1, share))[:, 0]
    parts.append(swept('Mirror arms', 'Shell', path, ahead, unit(np.cross(way, ahead)), ARM, .8, scale=size))
    return parts


def fuel_cap() -> list[Mesh]:
    points, normals = cast(np.array([[CAP_AT[0], 1.3, CAP_AT[1]]]), np.array([[0, -1., 0]]), .8)
    turn = frame(normals[0], (0, 0, 1))
    out = [moved(lathe('Fuel cap', 'Slat', CAP, 28), turn, points[0])]
    for k in range(6):
        angle = k * np.pi / 3
        out.append(moved(moved(lathe('Fuel cap bolts', 'Slat', [(.002, .0042), (.0052, .0042), (.0060, .0034), (.0060, 0)], 8), shift=(np.cos(angle) * .034, np.sin(angle) * .034, 0)), turn, points[0]))
    return out


def floor() -> list[Mesh]:
    z = np.concatenate([np.linspace(2.26, 1.80, 6), [1.76, .96, .94], np.linspace(.4, -.90, 5), [-.94, -1.46]])
    edge, _ = cast(np.stack([np.zeros(len(z)), np.full(len(z), .150), z], 1), np.array([[1., 0, 0]]), 1.3)
    wide = np.where((z < 1.77) & (z > .95) | (z < -.93), .62, edge[:, 0] - .01)
    points = np.stack([np.stack([np.zeros(len(z)), np.full(len(z), .120), z], 1), np.stack([wide, np.full(len(z), .120), z], 1)]).reshape(-1, 3)
    return [shaped('Under floor', 'Undertray', points, quads(2, len(z), flip=True), .5)]


def side(skin: dict[str, list[Mesh]]) -> list[Mesh]:
    out = skirt() + liners() + tub() + mirror() + fuel_cap() + floor()
    for hole in skin.pop('gill'):
        out += gill(hole)
    for hole in skin.pop('handle'):
        out.append(shifted(hole, .006, 'Shell', 'Door handles'))
    return out
