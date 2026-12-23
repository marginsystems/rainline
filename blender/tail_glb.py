from __future__ import annotations
from pathlib import Path
import copy
import json
import struct
import numpy as np

KINDS = {5126: ('<f4', 4), 5125: ('<u4', 4), 5123: ('<u2', 2), 5121: ('u1', 1)}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
STEPS = ('tail', 'bay')
LISTS = ('accessors', 'bufferViews', 'materials')
SURFACE = {'POSITION': 'VEC3', 'NORMAL': 'VEC3', 'TEXCOORD_0': 'VEC2'}
WRAP = np.array([[.89, .34], [-.51, .76], [.38, -.63]])


class Model:
    def __init__(self, path: Path, step: str = 'tail') -> None:
        self.step = step
        raw = path.read_bytes()
        size = struct.unpack_from('<I', raw, 12)[0]
        self.doc: dict = json.loads(raw[20:20 + size])
        self.data = bytearray(raw[28 + size:28 + size + self.doc['buffers'][0]['byteLength']])
        self.carved = False
        self.restore()

    def restore(self) -> None:
        extras = self.doc['asset'].setdefault('extras', {})
        later = [step for step in STEPS[STEPS.index(self.step) + 1:] if step in extras]
        assert not later, f'the {later[0]} step is already in this file: start from the last one without it'
        kept = extras.pop(self.step, None)
        self.carved = kept is not None
        if kept:
            for name in LISTS:
                del self.doc[name][kept[name]:]
            self.doc['nodes'], self.doc['meshes'] = kept['nodes'], kept['meshes']
            del self.data[kept['bytes']:]
            self.remember()

    def remember(self) -> None:
        self.mark: dict = {name: len(self.doc[name]) for name in LISTS}
        self.mark['bytes'] = len(self.data)
        self.mark['nodes'], self.mark['meshes'] = copy.deepcopy(self.doc['nodes']), copy.deepcopy(self.doc['meshes'])

    def repack(self) -> None:
        for step in STEPS:
            self.doc['asset']['extras'].pop(step, None)
        held = [node for node in self.doc['nodes']]
        reached: set[int] = set()
        queue = list(self.doc['scenes'][0]['nodes'])
        while queue:
            index = queue.pop()
            reached.add(index)
            queue.extend(held[index].get('children', []))
        order = sorted(reached)
        place = {old: new for new, old in enumerate(order)}
        self.doc['nodes'] = [held[old] for old in order]
        for node in self.doc['nodes']:
            if 'children' in node:
                node['children'] = [place[child] for child in node['children']]
        self.doc['scenes'][0]['nodes'] = [place[index] for index in self.doc['scenes'][0]['nodes']]
        meshes = sorted({node['mesh'] for node in self.doc['nodes'] if 'mesh' in node})
        for node in self.doc['nodes']:
            if 'mesh' in node:
                node['mesh'] = meshes.index(node['mesh'])
        self.doc['meshes'] = [self.doc['meshes'][index] for index in meshes]
        accessors, views, data = self.doc['accessors'], self.doc['bufferViews'], self.data
        self.doc['accessors'], self.doc['bufferViews'], self.data = [], [], bytearray()
        moved_views: dict[int, int] = {}
        moved: dict[int, int] = {}

        def view(old: int) -> int:
            if old not in moved_views:
                source = dict(views[old])
                start = source.get('byteOffset', 0)
                self.data.extend(bytes(-len(self.data) % 4))
                source['byteOffset'] = len(self.data)
                self.data.extend(data[start:start + source['byteLength']])
                self.doc['bufferViews'].append(source)
                moved_views[old] = len(self.doc['bufferViews']) - 1
            return moved_views[old]

        def accessor(old: int) -> int:
            if old not in moved:
                source = dict(accessors[old])
                source['bufferView'] = view(source['bufferView'])
                self.doc['accessors'].append(source)
                moved[old] = len(self.doc['accessors']) - 1
            return moved[old]

        for image in self.doc['images']:
            image['bufferView'] = view(image['bufferView'])
        for mesh in self.doc['meshes']:
            for primitive in mesh['primitives']:
                primitive['indices'] = accessor(primitive['indices'])
                primitive['attributes'] = {name: accessor(index) for name, index in primitive['attributes'].items()}

    def surface(self, primitive: dict) -> list[np.ndarray]:
        return [self.read(primitive['attributes'][name]) for name in SURFACE]

    def carve(self, primitive: dict, triangles: np.ndarray, surface: list[np.ndarray] | None = None) -> None:
        used, fresh = np.unique(triangles, return_inverse=True)
        values = surface or self.surface(primitive)
        primitive['attributes'] = {name: self.append(value[used].astype('<f4'), kind, 34962) for (name, kind), value in zip(SURFACE.items(), values)}
        primitive['indices'] = self.indices(fresh.reshape(-1, 3))

    def read(self, index: int) -> np.ndarray:
        accessor = self.doc['accessors'][index]
        view = self.doc['bufferViews'][accessor['bufferView']]
        kind, size = KINDS[accessor['componentType']]
        width = WIDTHS[accessor['type']]
        assert view.get('byteStride', size * width) == size * width
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        return np.frombuffer(bytes(self.data[start:start + accessor['count'] * width * size]), kind).reshape(-1, width)

    def overwrite(self, index: int, values: np.ndarray) -> None:
        accessor = self.doc['accessors'][index]
        view = self.doc['bufferViews'][accessor['bufferView']]
        start = view.get('byteOffset', 0) + accessor.get('byteOffset', 0)
        raw = values.astype('<f4').tobytes()
        self.data[start:start + len(raw)] = raw

    def append(self, values: np.ndarray, kind: str, target: int, normalized: bool = False) -> int:
        self.data.extend(bytes(-len(self.data) % 4))
        flat = values.reshape(len(values), -1)
        width = flat.shape[1]
        code = next(code for code, (name, _) in KINDS.items() if np.dtype(name) == values.dtype)
        view: dict = dict(buffer=0, byteOffset=len(self.data), target=target)
        if target == 34962 and values.dtype == np.uint8 and width < 4:
            padded = np.zeros((len(flat), 4), np.uint8)
            padded[:, :width] = flat
            flat = padded
            view['byteStride'] = 4
        raw = flat.tobytes()
        view['byteLength'] = len(raw)
        self.data.extend(raw)
        self.doc['bufferViews'].append(view)
        accessor: dict = dict(bufferView=len(self.doc['bufferViews']) - 1, componentType=code, count=len(values), type=kind)
        if normalized:
            accessor['normalized'] = True
        if kind == 'VEC3':
            accessor['min'], accessor['max'] = values.min(0).tolist(), values.max(0).tolist()
        self.doc['accessors'].append(accessor)
        return len(self.doc['accessors']) - 1

    def indices(self, triangles: np.ndarray) -> int:
        flat = triangles.reshape(-1)
        return self.append(flat.astype('<u2' if flat.max(initial=0) < 65535 else '<u4'), 'SCALAR', 34963)

    def material(self, name: str) -> int:
        return next(index for index, item in enumerate(self.doc['materials']) if item['name'] == name)

    def finish(self, name: str, like: str, colour: tuple[float, float, float], metal: float, rough: float, coat: float, glow: float = 0) -> int:
        made = copy.deepcopy(self.doc['materials'][self.material(like)])
        made['name'] = name
        surface = made['pbrMetallicRoughness']
        surface['baseColorFactor'] = [*colour, 1]
        surface['metallicFactor'], surface['roughnessFactor'] = metal, rough
        made.pop('alphaMode', None)
        made.pop('emissiveFactor', None)
        made['extensions'] = {'KHR_materials_clearcoat': {'clearcoatFactor': coat, 'clearcoatRoughnessFactor': .08}}
        used = self.doc.setdefault('extensionsUsed', [])
        if 'KHR_materials_clearcoat' not in used:
            used.append('KHR_materials_clearcoat')
        if glow:
            made['emissiveFactor'] = [value / max(colour) for value in colour]
        self.doc['materials'].append(made)
        return len(self.doc['materials']) - 1

    def plain(self, name: str, colour: tuple[float, float, float], metal: float, rough: float, alpha: float = 1) -> int:
        made: dict = dict(name=name, pbrMetallicRoughness=dict(baseColorFactor=[*colour, alpha], metallicFactor=metal, roughnessFactor=rough))
        if alpha < 1:
            made['alphaMode'] = 'BLEND'
        self.doc['materials'].append(made)
        return len(self.doc['materials']) - 1

    def node(self, name: str) -> dict:
        return next(node for node in self.doc['nodes'] if node['name'] == name)

    def body(self) -> dict:
        return self.node('Body')

    def part(self, name: str, material: int, points: np.ndarray, normals: np.ndarray, triangles: np.ndarray, colours: np.ndarray | None = None, uv: np.ndarray | None = None, parent: str = 'Body') -> int:
        attributes = dict(
            POSITION=self.append(points.astype('<f4'), 'VEC3', 34962),
            NORMAL=self.append(normals.astype('<f4'), 'VEC3', 34962),
            TEXCOORD_0=self.append((np.einsum('ij,jk->ik', points, WRAP) if uv is None else uv).astype('<f4'), 'VEC2', 34962),
        )
        if colours is not None:
            attributes['COLOR_0'] = self.append(np.rint(np.clip(colours, 0, 1) * 255).astype(np.uint8), 'VEC4', 34962, True)
        self.doc['meshes'].append(dict(name=name, primitives=[dict(attributes=attributes, indices=self.indices(triangles), material=material)]))
        self.doc['nodes'].append(dict(name=name, mesh=len(self.doc['meshes']) - 1))
        self.node(parent).setdefault('children', []).append(len(self.doc['nodes']) - 1)
        return len(self.doc['meshes']) - 1

    def hide(self, names: set[str]) -> None:
        body = self.body()
        body['children'] = [child for child in body['children'] if self.doc['nodes'][child]['name'] not in names]

    def shown(self, parent: str = 'Body') -> list[tuple[int, dict]]:
        found = []
        for child in self.node(parent).get('children', []):
            mesh = self.doc['nodes'][child].get('mesh')
            if mesh is not None:
                found.extend((mesh, primitive) for primitive in self.doc['meshes'][mesh]['primitives'])
        return found

    def save(self, path: Path) -> None:
        self.doc['asset']['extras'][self.step] = self.mark
        self.data.extend(bytes(-len(self.data) % 4))
        self.doc['buffers'][0]['byteLength'] = len(self.data)
        text = json.dumps(self.doc, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        head = struct.pack('<4sIII4s', b'glTF', 2, 28 + len(text) + len(self.data), len(text), b'JSON')
        path.write_bytes(head + text + struct.pack('<I4s', len(self.data), b'BIN\0') + self.data)


def welded(points: np.ndarray) -> np.ndarray:
    return np.unique(np.round(points, 4), axis=0, return_inverse=True)[1].reshape(-1)


def islands(points: np.ndarray, triangles: np.ndarray) -> np.ndarray:
    corner = welded(points)[triangles]
    label = np.arange(corner.max() + 1)
    while True:
        low = label[corner].min(1)
        fresh = label.copy()
        for side in range(3):
            np.minimum.at(fresh, corner[:, side], low)
        fresh = fresh[fresh]
        if np.array_equal(fresh, label):
            return label[corner[:, 0]]
        label = fresh


def compact(points: np.ndarray, normals: np.ndarray, triangles: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    used, fresh = np.unique(triangles, return_inverse=True)
    return points[used], normals[used], fresh.reshape(-1, 3)


def cleaved(surface: list[np.ndarray], triangles: np.ndarray, side: np.ndarray) -> tuple[list[np.ndarray], np.ndarray]:
    made: dict[tuple[int, int], int] = {}
    fresh: list[tuple[int, int, int]] = []

    def between(a: int, b: int) -> int:
        return made.setdefault((min(a, b), max(a, b)), len(side) + len(made))

    crossed = (side[triangles].min(1) < 0) & (side[triangles].max(1) > 0)
    for triangle in triangles[crossed]:
        signs = np.sign(side[triangle])
        lone = int(np.flatnonzero(signs == 0 if (signs == 0).any() else signs == -np.sign(signs.sum()))[0])
        a, b, c = (int(corner) for corner in np.roll(triangle, -lone))
        if side[a] == 0:
            fresh += [(a, b, between(b, c)), (a, between(b, c), c)]
        else:
            fresh += [(a, between(a, b), between(a, c)), (between(a, b), b, c), (between(a, b), c, between(a, c))]
    ends = np.array(list(made), int).reshape(-1, 2)
    share = (side[ends[:, 0]] / (side[ends[:, 0]] - side[ends[:, 1]]))[:, None]
    grown = [np.vstack([value, value[ends[:, 0]] * (1 - share) + value[ends[:, 1]] * share]) for value in surface]
    return grown, np.vstack([triangles[~crossed], np.array(fresh, int).reshape(-1, 3)])


def smooth(points: np.ndarray, normals: np.ndarray, triangles: np.ndarray, crease: float) -> np.ndarray:
    a, b, c = (points[triangles[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    area = np.linalg.norm(across, axis=1, keepdims=True)
    face = across / np.maximum(area, 1e-12)
    corner = welded(points)
    order = np.argsort(corner[triangles].reshape(-1), kind='stable')
    faces = np.repeat(np.arange(len(triangles)), 3)[order]
    starts = np.searchsorted(corner[triangles].reshape(-1)[order], np.arange(corner.max() + 2))
    guide = normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    result = guide.copy()
    for vertex in range(len(points)):
        near = faces[starts[corner[vertex]]:starts[corner[vertex] + 1]]
        kept = near[face[near] @ guide[vertex] > crease]
        if len(kept):
            total = (face[kept] * area[kept]).sum(0)
            length = np.linalg.norm(total)
            if length > 1e-12:
                result[vertex] = total / length
    return result
