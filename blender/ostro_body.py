from __future__ import annotations
from collections.abc import Sequence
from pathlib import Path
import numpy as np
from ostro_kit import Mesh, compact, faced, islands, joined, read_glb, read_png, unit

LENGTH = 4.62
SLIM = .985
CLEARANCE = dict(below=.30, share=.17)
SPECULAR, SPECKS = 4, 36
MESH_AREA = (.785, .895, .335, .65)
FUEL_CAP = 150
Box = tuple[tuple[float, float, float], tuple[float, float, float]]

GONE: list[tuple[str, Box]] = [
    ('rear badge', ((0, .68, -2.12), (.06, .77, -2.05))),
    ('front badge', ((0, .28, 2.20), (.06, .38, 2.26))),
    ('side badges', ((.93, .46, .78), (1.0, .53, .90))),
    ('plate', ((0, .38, -2.16), (.17, .60, -2.05))),
    ('plate bolts', ((.06, .53, -2.14), (.11, .59, -2.08))),
    ('exhausts', ((.14, .54, -2.16), (.37, .74, -1.62))),
    ('tail mesh', ((0, .31, -2.16), (.33, .65, -2.04))),
    ('tail lamps', ((.40, .47, -2.13), (.95, .87, -1.74))),
    ('diffuser', ((0, .10, -2.24), (.60, .34, -1.55))),
    ('diffuser fins', ((.18, .10, -2.24), (.44, .32, -1.55))),
    ('corner skirts', ((.53, .10, -2.2), (1.10, .21, -1.60))),
    ('parking sensors', ((.30, .30, -2.20), (.40, .38, -2.12))),
    ('parking sensors', ((.72, .48, -2.08), (.82, .55, -1.98))),
    ('front sensors', ((.34, .12, 2.28), (.42, .20, 2.34))),
    ('front sensors', ((.60, .20, 2.18), (.70, .29, 2.24))),
    ('ducktail', ((0, .84, -2.16), (.96, .94, -1.76))),
    ('ducktail stands', ((.36, .82, -2.08), (.42, .93, -1.93))),
    ('seats', ((.12, .20, -.22), (.64, 1.04, .10))),
]
KEPT: list[tuple[str, str, str, Box]] = [
    ('FuelCap', 'Trim', 'patch', ((.50, .92, -.64), (.64, 1.05, -.47))),
    ('Scoop', 'Accent', 'patch', ((0, .89, -1.20), (.26, 1.20, -.42))),
    ('ScoopMouth', 'Soot', 'piece', ((0, 1.06, -.56), (.22, 1.18, -.48))),
    ('Louvres', 'Accent', 'piece', ((.17, .99, -.90), (.47, 1.12, -.42))),
    ('LidEdge', 'Accent', 'piece', ((0, .92, -1.20), (.46, 1.03, -.84))),
    ('LidBed', 'PanelGap', 'patch', ((0, .90, -1.20), (.42, 1.02, -.40))),
    ('ScoopLip', 'Accent', 'patch', ((0, 1.07, -.54), (.22, 1.19, -.43))),
    ('LidFloor', 'PanelGap', 'piece', ((.03, .81, -1.86), (.34, .88, -1.14))),
    ('DeckSlots', 'PanelGap', 'patch', ((.05, .83, -1.32), (.35, .94, -1.14))),
    ('DeckSlots', 'PanelGap', 'patch', ((.51, .77, -1.63), (.90, .90, -1.24))),
    ('HoodBlades', 'Accent', 'piece', ((0, .71, 1.12), (.60, .81, 1.68))),
    ('HoodBed', 'Accent', 'patch', ((0, .64, 1.0), (.70, .81, 1.74))),
    ('Wipers', 'Bumper', 'piece', ((0, .76, 1.0), (.64, .84, 1.26))),
    ('Skirts', 'Accent', 'piece', ((.84, .07, -.98), (1.10, .13, 1.07))),
    ('Splitter', 'Accent', 'piece', ((0, .08, 1.58), (1.0, .15, 2.44))),
    ('DoorCards', 'PanelGap', 'piece', ((.60, .21, -.40), (.81, .92, .92))),
    ('Cabin', 'PanelGap', 'piece', ((0, .22, -.46), (.76, 1.13, 1.14))),
    ('IntakeMesh', 'Mesh', 'piece', ((.86, .31, -.85), (1.08, .76, -.61))),
    ('IntakeBed', 'PanelGap', 'patch', ((.95, .30, -.84), (1.08, .77, -.50))),
    ('SillMesh', 'Mesh', 'piece', ((.88, .10, .74), (.97, .40, .88))),
    ('GrilleMesh', 'Mesh', 'patch', ((0, .15, 2.15), (.37, .44, 2.25))),
    ('GrilleFrame', 'Bumper', 'piece', ((0, .13, 2.15), (.37, .44, 2.25))),
    ('HeadMirrors', 'Chrome', 'patch', ((.39, .42, 2.05), (.66, .59, 2.26))),
    ('HeadMesh', 'Mesh', 'patch', ((.39, .23, 2.04), (.66, .59, 2.29))),
    ('HeadFrames', 'Shell', 'piece', ((.39, .23, 2.04), (.66, .59, 2.29))),
    ('HeadBeds', 'LampHousing', 'piece', ((.39, .42, 1.97), (.66, .59, 2.26))),
    ('HeadBeds', 'LampHousing', 'piece', ((.63, .53, 1.92), (.79, .64, 2.10))),
    ('MirrorCaps', 'Paint', 'piece', ((.75, .74, .64), (.99, .90, .83))),
    ('Arches', 'Soot', 'piece', ((.50, .08, .84), (1.0, .72, 1.84))),
    ('Arches', 'Soot', 'piece', ((.60, .12, -1.80), (1.10, .79, -.92))),
    ('Floor', 'PanelGap', 'piece', ((0, .08, -1.70), (1.08, .67, 2.24))),
    ('ArchLips', 'Trim', 'patch', ((.09, .15, -2.22), (.60, .36, -2.0))),
]
WHOLE = ('MirrorCaps',)
ONLY = {'Scoop': 'paint', 'GrilleMesh': 'mesh', 'HeadMesh': 'mesh', 'HeadMirrors': 'bright'}
SOLID = ('MirrorCaps', 'Splitter', 'Skirts', 'HoodBlades', 'Louvres', 'Wipers')


class Donor:
    def __init__(self, path: Path) -> None:
        doc, parts = read_glb(path)
        body = next(part for part in parts if part['name'].startswith('car_body'))
        tyres = [part['points'] for part in parts if part['material'] == 'car_tire']
        low, high = body['points'].min(0), body['points'].max(0)
        centre = np.array([(low[0] + high[0]) / 2, min(tyre[:, 1].min() for tyre in tyres), np.mean([(tyre[:, 2].min() + tyre[:, 2].max()) / 2 for tyre in tyres])])
        scale = LENGTH / (high[2] - low[2])
        self.glass = self.placed(next(part for part in parts if part['name'].startswith('car_glass')), centre, scale)
        self.mesh = self.placed(body, centre, scale)
        view = doc['bufferViews'][doc['images'][SPECULAR]['bufferView']]
        start = view.get('byteOffset', 0)
        self.kind = self.kinds(body['uv'][body['tris']].mean(1), read_png(doc['data'][start:start + view['byteLength']]))
        self.piece = np.unique(islands(self.mesh[0], self.mesh[2]), return_inverse=True)[1]
        for piece in range(self.piece.max() + 1):
            mine = self.piece == piece
            if (self.kind[mine] == 'paint').mean() > .5:
                for kind in ('bright', 'mid', 'red', 'mesh'):
                    odd = mine & (self.kind == kind)
                    if odd.sum() < FUEL_CAP:
                        self.kind[odd] = 'paint'
        self.patch = np.zeros(len(self.piece), int)
        for kind in np.unique(self.kind):
            mine = self.kind == kind
            self.patch[mine] = np.unique(islands(self.mesh[0], self.mesh[2][mine]), return_inverse=True)[1] + self.patch.max() + 1
        self.free = np.ones(len(self.piece), bool)
        self.boxes = {name: self.bounds(getattr(self, name)) for name in ('piece', 'patch')}

    @staticmethod
    def placed(part: dict, centre: np.ndarray, scale: float) -> Mesh:
        points, normals = (part['points'] - centre) * scale * (-SLIM, 1, -1), part['normals'] * (-1 / SLIM, 1, -1)
        under = points[:, 1] < CLEARANCE['below']
        normals[under, 1] /= 1 - CLEARANCE['share']
        points[under, 1] += (CLEARANCE['below'] - points[under, 1]) * CLEARANCE['share']
        return faced((points, unit(normals), part['tris']))

    @staticmethod
    def kinds(uv: np.ndarray, picture: np.ndarray) -> np.ndarray:
        high, wide = picture.shape[:2]
        across, down = (uv[:, 0] % 1 * wide).astype(int).clip(0, wide - 1), (uv[:, 1] % 1 * high).astype(int).clip(0, high - 1)
        red, green, blue = picture[down, across, :3].astype(int).T
        found = np.full(len(uv), 'red', dtype='<U6')
        found[(green > red + 20) & (green > blue + 20)] = 'paint'
        grey = (abs(red - green) < 12) & (abs(green - blue) < 12)
        for name, least, most in (('dark', 0, 90), ('mid', 90, 180), ('bright', 180, 256)):
            found[grey & (red >= least) & (red < most)] = name
        left, right, top, bottom = MESH_AREA
        found[(uv[:, 0] > left) & (uv[:, 0] < right) & (uv[:, 1] > top) & (uv[:, 1] < bottom)] = 'mesh'
        return found

    def bounds(self, label: np.ndarray) -> np.ndarray:
        corner = self.mesh[0][self.mesh[2]]
        corner = np.stack([np.abs(corner[..., 0]), corner[..., 1], corner[..., 2]], -1)
        low, high = np.full((label.max() + 1, 3), np.inf), np.full((label.max() + 1, 3), -np.inf)
        np.minimum.at(low, label, corner.min(1))
        np.maximum.at(high, label, corner.max(1))
        return np.stack([low, high], 1)

    def within(self, box: Box, by: str) -> np.ndarray:
        bounds, label = self.boxes[by], getattr(self, by)
        return ((bounds[:, 0] >= np.array(box[0])).all(1) & (bounds[:, 1] <= np.array(box[1])).all(1))[label] & self.free

    def sides(self) -> list[np.ndarray]:
        across = self.mesh[0][self.mesh[2]].mean(1)[:, 0]
        return [across < 0, across >= 0]

    def take(self, mine: np.ndarray) -> Mesh:
        self.free &= ~mine
        return compact(self.mesh, mine)


def outside(mesh: Mesh) -> Mesh:
    points, normals, tris = mesh
    if not len(tris):
        return mesh
    label = np.unique(islands(points, tris), return_inverse=True)[1]
    corner = points[tris]
    area = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    middle, turned = corner.mean(1), np.zeros(len(tris), bool)
    for piece in range(label.max() + 1):
        mine = label == piece
        turned[mine] = (area[mine] * (middle[mine] - middle[mine].mean(0))).sum() < 0
    parts = [compact(mesh, ~turned), compact(mesh, turned)]
    return joined([parts[0], (parts[1][0], -parts[1][1], parts[1][2][:, ::-1])])


def body_parts(donor: Donor, report: bool = False) -> list[tuple[str, str, Mesh]]:
    found: list[tuple[str, str, Mesh]] = []
    for name, box in GONE:
        mine = donor.within(box, 'piece')
        if report:
            print('gone', name, int(mine.sum()))
        donor.free &= ~mine
    for name, material, by, box in KEPT:
        mine = donor.within(box, by)
        if name in ONLY:
            mine &= donor.kind == ONLY[name]
        elif name not in WHOLE:
            mine &= donor.kind != 'paint'
        if report:
            print('kept', name, by, int(mine.sum()))
        if mine.any():
            found += [(name, material, outside(part) if name in SOLID else part) for part in ([donor.take(mine & sided) for sided in donor.sides()] if name in SOLID else [donor.take(mine)])]
    for kind, name, material in (('paint', 'Skin', 'Paint'), ('dark', 'Seals', 'Trim'), ('mesh', 'Nets', 'Mesh'), ('bright', 'Bright', 'Chrome'), ('mid', 'Mid', 'Trim'), ('red', 'Odd', 'Trim')):
        mine = donor.free & (donor.kind == kind)
        if mine.any():
            if report:
                for patch in np.unique(donor.patch[mine]):
                    low, high = donor.boxes['patch'][patch]
                    if kind != 'paint':
                        print('left', kind, int((mine & (donor.patch == patch)).sum()), np.round(low, 2), np.round(high, 2))
            found.append((name, material, donor.take(mine)))
    glass = donor.glass
    label = islands(glass[0], glass[2])
    for piece in np.unique(label):
        mine = compact(glass, label == piece)
        low, high = mine[0].min(0), mine[0].max(0)
        if high[2] < -1.7:
            continue
        found.append(('HeadGlass', 'Optic', mine) if low[2] > 1.8 else ('Windows', 'Glass', mine))
    return found


def merged(parts: Sequence[tuple[str, str, Mesh]]) -> list[tuple[str, str, Mesh]]:
    groups: dict[tuple[str, str], list[Mesh]] = {}
    for name, material, mesh in parts:
        groups.setdefault((name, material), []).append(mesh)
    return [(name, material, joined(meshes)) for (name, material), meshes in groups.items()]
