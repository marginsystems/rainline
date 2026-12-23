from __future__ import annotations
from collections.abc import Callable
import numpy as np
from ostro_kit import Mesh, cleaved, compact, honeycomb, islands, joined, shell, unit

Part = tuple[str, str, Mesh]
NETS = {
    'GrilleMesh': dict(cell=.036, rib=.0064, deep=.011, back=.045, grow=1, slack=.004),
    'HeadMesh': dict(cell=.027, rib=.0050, deep=.009, back=.030, grow=1.15, slack=.004),
    'IntakeMesh': dict(cell=.042, rib=.0074, deep=.012, back=.040, grow=1, slack=-.007),
    'SillMesh': dict(cell=.022, rib=.0042, deep=.008, back=.020, grow=1, slack=0),
}
SMALLEST_NET = .0008
LIGHT_BLADE = dict(area=.00060, facing=(.38, .45, .81), least=.93, grow=.0011)
SILL = dict(z=(-1.0, -.60, -.48, -.36, -.24, -.12, 0, .12, .24, .36, .48, .60, .72, .90), y=(.300, .302, .296, .286, .276, .266, .256, .241, .226, .206, .181, .161, .141, .120), under=.006)
REAR_BAND = dict(z=-1.60, high=.236)
CHIN = dict(z=1.50, x=(0, .345, .40), high=(.212, .212, .168))
BOARD = dict(half=.385, low=.166, high=.47, z=2.150, front=2.203, curve=.42, steps=9)
MIRROR = dict(facing=.96, band=.012)
CLAD = dict(lift=.0045, tuck=.006)


def spans(points: np.ndarray, tris: np.ndarray, spots: np.ndarray, slack: float) -> np.ndarray:
    if slack < 0:
        return np.all([spans(points, tris, spots + np.array([np.cos(turn), np.sin(turn)]) * -slack, 0) for turn in np.arange(8) * np.pi / 4], axis=0)
    held = np.zeros(len(spots), bool)
    for corner in points[tris]:
        a, b, c = corner
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < 1e-10:
            continue
        sides = []
        for p, q in ((a, b), (b, c), (c, a)):
            way = unit(q - p)
            sides.append((way[0] * (spots[:, 1] - p[1]) - way[1] * (spots[:, 0] - p[0])) * np.sign(area))
        held |= np.min(sides, axis=0) > -slack
    return held


def netted(name: str, flat: Mesh) -> list[Part]:
    look, nets, backs = NETS[name], [], []
    label = np.unique(islands(flat[0], flat[2]), return_inverse=True)[1]
    for piece in range(label.max() + 1):
        points, normals, tris = compact(flat, label == piece)
        corner = points[tris]
        area = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
        if np.linalg.norm(area, axis=1).sum() / 2 < SMALLEST_NET:
            continue
        out = unit(area.sum(0))
        right = unit(np.cross((0., 1., 0.), out))
        up, middle = np.cross(out, right), points.mean(0)
        away = points - middle
        spots, high = np.stack([away @ right, away @ up], 1), away @ out
        terms = lambda s: np.stack([np.ones(len(s)), s[:, 0], s[:, 1], s[:, 0] ** 2, s[:, 0] * s[:, 1], s[:, 1] ** 2], 1)
        curve = np.linalg.lstsq(terms(spots), high, rcond=None)[0]

        def place(at: np.ndarray, deep: float) -> np.ndarray:
            return middle + at[:, :1] * right + at[:, 1:] * up + (terms(at) @ curve - deep)[:, None] * out

        box = (spots[:, 0].min(), spots[:, 0].max(), spots[:, 1].min(), spots[:, 1].max())
        nets.append(honeycomb(lambda at: spans(spots, tris, at, look['slack']), box, look['cell'], look['rib'], look['deep'], place))
        wider = middle + (away - (away @ out)[:, None] * out) * look['grow'] + (away @ out)[:, None] * out
        backs.append((wider - out * look['back'], normals, tris))
    return [(name, 'Mesh', joined(nets)), (f'{name}Back', 'PanelGap', joined(backs))]


def light_blades(mirrors: Mesh) -> tuple[Mesh, Mesh]:
    points, normals, tris = mirrors
    label = np.unique(islands(points, tris), return_inverse=True)[1]
    corner = points[tris]
    area = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    lit = np.zeros(len(tris), bool)
    for piece in range(label.max() + 1):
        mine = label == piece
        way, facing = unit(area[mine].sum(0)), np.array(LIGHT_BLADE['facing'])
        side = np.sign(points[tris[mine]][..., 0].mean())
        lit[mine] = np.linalg.norm(area[mine], axis=1).sum() / 2 < LIGHT_BLADE['area'] and way @ (facing * (side, 1, 1)) > LIGHT_BLADE['least']
    return compact(mirrors, ~lit), compact(mirrors, lit)


def clad(skin: Mesh, side: Callable[[np.ndarray], np.ndarray], picked: Callable[[Mesh], np.ndarray]) -> tuple[Mesh, Mesh]:
    cut = cleaved(skin, side(skin[0]), picked(skin))
    values = side(cut[0])
    below = (values[cut[2]].mean(1) > 0) & picked(cut)
    points, normals, tris = compact(cut, below)
    lifted = points + normals * CLAD['lift']
    on_edge = np.abs(side(points)) < 2e-4
    keys = np.unique(np.round(points, 4), axis=0, return_inverse=True)[1].reshape(-1)
    seen: dict[tuple[int, int], int] = {}
    ends = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    for a, b in ends:
        key = (min(keys[a], keys[b]), max(keys[a], keys[b]))
        seen[key] = seen.get(key, 0) + 1
    rows, ways, faces = [], [], []
    for a, b in ends:
        if seen[(min(keys[a], keys[b]), max(keys[a], keys[b]))] > 1 or not (on_edge[a] and on_edge[b]):
            continue
        quad = np.array([lifted[b], lifted[a], points[a] - normals[a] * CLAD['tuck'], points[b] - normals[b] * CLAD['tuck']])
        way = unit(np.cross(quad[1] - quad[0], quad[2] - quad[0]))
        base = len(rows)
        rows += [*quad]
        ways += [unit(way + normals[b] * .8), unit(way + normals[a] * .8), way, way]
        faces += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
    band = (lifted, normals, tris)
    if rows:
        band = joined([band, (np.array(rows), np.array(ways), np.array(faces))])
    return compact(cut, ~below), band


def carbon_bands(skin: Mesh) -> tuple[Mesh, Mesh]:
    line = lambda points: np.interp(points[:, 2], SILL['z'], SILL['y']) - SILL['under'] - points[:, 1]
    middle = lambda mesh: mesh[0][mesh[2]].mean(1)
    skin, sill = clad(skin, line, lambda mesh: (np.abs(middle(mesh)[:, 0]) > .80) & (middle(mesh)[:, 2] > -1.02) & (middle(mesh)[:, 2] < .86) & (middle(mesh)[:, 1] < .36))
    skin, rear = clad(skin, lambda points: REAR_BAND['high'] - points[:, 1], lambda mesh: (np.abs(middle(mesh)[:, 0]) > .545) & (middle(mesh)[:, 2] < REAR_BAND['z']) & (middle(mesh)[:, 1] < .30))
    skin, chin = clad(skin, lambda points: np.interp(np.abs(points[:, 0]), CHIN['x'], CHIN['high']) - points[:, 1], lambda mesh: (middle(mesh)[:, 2] > CHIN['z']) & (middle(mesh)[:, 1] < .30))
    return skin, joined([sill, rear, chin])


def side_mirrors(caps: Mesh) -> list[Part]:
    points, _, tris = caps
    corner = points[tris]
    way = unit(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]))
    flat = way[:, 2] < -MIRROR['facing']
    deep = np.median(corner.mean(1)[flat][:, 2])
    glass = flat & (np.abs(corner.mean(1)[:, 2] - deep) < MIRROR['band'])
    return [('MirrorCaps', 'Accent', compact(caps, ~glass)), ('MirrorGlass', 'Chrome', compact(caps, glass))]


def front_parts(found: dict[str, Mesh]) -> list[Part]:
    made: list[Part] = side_mirrors(found['MirrorCaps'])
    for name in NETS:
        made += netted(name, found[name])
    mirrors, blades = light_blades(found['HeadMirrors'])
    across = np.linspace(-BOARD['half'], BOARD['half'], BOARD['steps'])
    rows = np.array([[(x, y, z - BOARD['curve'] * x * x) for x in across] for y, z in ((BOARD['low'], BOARD['front']), (BOARD['low'], BOARD['z']), (BOARD['high'], BOARD['z']))])
    board = shell(rows, False)
    if board[1][:, 2].sum() < 0:
        board = (board[0], -board[1], board[2][:, ::-1])
    return [*made, ('GrilleBoard', 'PanelGap', board), ('HeadMirrors', 'Chrome', mirrors), ('HeadBlades', 'Headlight', blades)]
