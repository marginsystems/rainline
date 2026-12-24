from __future__ import annotations

import json
import struct
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cockpit_build import Cabin, Chunk, build, in_car
from cockpit_glow import graded, sided, touching
from cockpit_looks import FIXED, GAUGES, LOOKS, group_of, kind_of
from cockpit_shape import Floats, Ints, unit
from cockpit_sheet import cell_of, cells, draw

TO_GLTF = np.array([[1.0, 0, 0], [0, 0, 1.0], [0, -1.0, 0]])
WIDE = {'POSITION': 'VEC3', 'NORMAL': 'VEC3', 'TEXCOORD_0': 'VEC2', '_OPEN': 'VEC3', '_PULL': 'VEC3'}
CODED = ('_LIGHT', '_TINT', '_LOOK')
FULL = 255
BUMP = 1.5
OUTSIDE = ('Shell', 'Mirrors', 'Glass')
PLAIN_LIGHT = 0.30
FIELDS = {
    'Trim': ('POSITION', 'NORMAL', 'TEXCOORD_0', '_LIGHT', '_TINT', '_LOOK'),
    'Stitch': ('POSITION', 'NORMAL', 'TEXCOORD_0', '_LIGHT', '_TINT', '_LOOK'),
    'Glove': ('POSITION', 'NORMAL', 'TEXCOORD_0', '_OPEN', '_PULL', '_LIGHT'),
    'Gauges': ('POSITION', 'NORMAL', 'TEXCOORD_0', '_LIGHT'),
    'Body': ('POSITION', 'NORMAL', '_TINT', '_LOOK'),
    'MirrorGlass': ('POSITION', 'NORMAL'),
    'Windscreen': ('POSITION', 'NORMAL', 'TEXCOORD_0'),
    'SideWindow': ('POSITION', 'NORMAL', 'TEXCOORD_0'),
}
MARKED = ('Led',)
Fields = dict[str, Floats]


def quaternion(m: Floats) -> list[float]:
    w = np.sqrt(max(0.0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    x = np.copysign(np.sqrt(max(0.0, 1 + m[0, 0] - m[1, 1] - m[2, 2])) / 2, m[2, 1] - m[1, 2])
    y = np.copysign(np.sqrt(max(0.0, 1 - m[0, 0] + m[1, 1] - m[2, 2])) / 2, m[0, 2] - m[2, 0])
    z = np.copysign(np.sqrt(max(0.0, 1 - m[0, 0] - m[1, 1] + m[2, 2])) / 2, m[1, 0] - m[0, 1])
    q = np.array([x, y, z, w])
    return [float(v) for v in q / np.linalg.norm(q)]


class Writer:
    def __init__(self) -> None:
        self.body = bytearray()
        self.head: dict = {'asset': {'version': '2.0', 'generator': 'rainline cockpit'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'name': 'Cockpit', 'children': []}], 'meshes': [], 'accessors': [], 'bufferViews': [], 'materials': []}
        self.looks: dict[str, int] = {}

    def view(self, data: bytes, target: int) -> int:
        while len(self.body) % 4:
            self.body.append(0)
        self.head['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.body), 'byteLength': len(data), 'target': target})
        self.body.extend(data)
        return len(self.head['bufferViews']) - 1

    def numbers(self, values: Floats, kind: str) -> int:
        data = np.ascontiguousarray(values, np.float32)
        accessor = {'bufferView': self.view(data.tobytes(), 34962), 'componentType': 5126, 'count': len(data), 'type': kind}
        if kind == 'VEC3':
            accessor['min'], accessor['max'] = [float(v) for v in data.min(0)], [float(v) for v in data.max(0)]
        self.head['accessors'].append(accessor)
        return len(self.head['accessors']) - 1

    def codes(self, values: Floats) -> int:
        data = np.ascontiguousarray(values, np.uint8)
        self.head['accessors'].append({'bufferView': self.view(data.tobytes(), 34962), 'componentType': 5121, 'normalized': True, 'count': len(data), 'type': 'VEC4'})
        return len(self.head['accessors']) - 1

    def corners(self, faces: Ints, count: int) -> int:
        kind = (np.uint16, 5123) if count < 65535 else (np.uint32, 5125)
        data = np.ascontiguousarray(faces.reshape(-1), kind[0])
        self.head['accessors'].append({'bufferView': self.view(data.tobytes(), 34963), 'componentType': kind[1], 'count': len(data), 'type': 'SCALAR'})
        return len(self.head['accessors']) - 1

    def look(self, name: str) -> int:
        if name not in self.looks:
            material: dict = {'name': name, 'pbrMetallicRoughness': {'metallicFactor': 0.0, 'roughnessFactor': 1.0}}
            if name in ('Trim', 'Stitch'):
                material['extras'] = {'cells': cells(), 'bump': BUMP}
            if name in ('Stitch', 'Windscreen', 'SideWindow'):
                material['alphaMode'] = 'BLEND'
            self.head['materials'].append(material)
            self.looks[name] = len(self.head['materials']) - 1
        return self.looks[name]

    def mesh(self, name: str, material: str, fields: Fields, faces: Ints) -> int:
        attributes = {field: self.codes(values) if field in CODED else self.numbers(values, WIDE[field]) for field, values in fields.items()}
        self.head['meshes'].append({'name': name, 'primitives': [{'attributes': attributes, 'indices': self.corners(faces, len(fields['POSITION'])), 'material': self.look(material)}]})
        self.head['nodes'].append({'name': name, 'mesh': len(self.head['meshes']) - 1})
        return len(self.head['nodes']) - 1

    def save(self, file: Path) -> None:
        self.head['buffers'] = [{'byteLength': len(self.body)}]
        text = json.dumps(self.head, separators=(',', ':')).encode()
        text += b' ' * (-len(text) % 4)
        data = bytes(self.body) + b'\0' * (-len(self.body) % 4)
        file.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(data)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(data), 0x004E4942) + data)


def calm(chunk: Chunk, light: Floats) -> Floats:
    keys = np.round(chunk.points * 1e5).astype(np.int64)
    _, same = np.unique(keys, axis=0, return_inverse=True)
    same = same.reshape(-1)
    total, count = np.zeros((same.max() + 1, 3)), np.zeros(same.max() + 1)
    np.add.at(total, same, light)
    np.add.at(count, same, 1)
    even = total / count[:, None]
    mean = even[same]
    apart = np.abs(light - mean).max(1, keepdims=True)
    values = np.where(apart < 0.10, mean, light)
    near, weight = values.copy(), np.ones((len(values), 1))
    for a, b in ((0, 1), (1, 2), (2, 0)):
        for i, j in ((a, b), (b, a)):
            alike = (chunk.normals[chunk.faces[:, i]] * chunk.normals[chunk.faces[:, j]]).sum(1, keepdims=True) > 0.8
            np.add.at(near, chunk.faces[:, i], values[chunk.faces[:, j]] * alike)
            np.add.at(weight, chunk.faces[:, i], alike.astype(float))
    return near / weight


def coded(values: Floats) -> Floats:
    return np.clip(np.asarray(values, float) * FULL + 0.5, 0, FULL).astype(np.uint8)


def marks(chunk: Chunk) -> Floats:
    look, uv = LOOKS[chunk.material], chunk.uv.copy()
    if chunk.material in GAUGES:
        left, top, wide, tall = GAUGES[chunk.material]
        return np.stack([left + uv[:, 0] * wide, top + (1 - uv[:, 1]) * tall], -1)
    return uv if look.picture or look.blend or chunk.material in MARKED else np.zeros_like(uv)


def fields_of(chunk: Chunk, group: str, points: Floats, normals: Floats, light: Floats) -> Fields:
    look, count = LOOKS[chunk.material], len(points)
    every: Fields = {
        'POSITION': points, 'NORMAL': unit(normals), 'TEXCOORD_0': marks(chunk),
        '_OPEN': chunk.extra.get('open', np.zeros((count, 3))), '_PULL': chunk.extra.get('pull', np.zeros((count, 3))),
        '_LIGHT': coded(np.c_[np.sqrt(np.clip(light, 0, 1)), chunk.extra['bend'][:, 0] if 'bend' in chunk.extra else np.ones(count)]),
        '_TINT': np.tile(coded(np.array([*np.sqrt(look.colour), look.bump / BUMP])), (count, 1)),
        '_LOOK': np.tile(np.r_[coded(np.array([look.rough, look.metal])), np.array([cell_of(look.picture) if group != 'Glove' else 0, kind_of(chunk.material)], np.uint8)], (count, 1)),
    }
    return {name: every[name] for name in FIELDS[group]}


def welded(fields: Fields, faces: Ints) -> tuple[Fields, Ints]:
    scale = {'POSITION': 2e5, 'NORMAL': 500, 'TEXCOORD_0': 8192}
    keys = np.concatenate([np.round(np.asarray(values, float) * scale.get(name, 1)).astype(np.int64) for name, values in fields.items() if name not in ('_OPEN', '_PULL')], 1)
    _, first, same = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    used = same.reshape(-1)[faces.reshape(-1)]
    seen, start = np.unique(used, return_index=True)
    order = seen[np.argsort(start)]
    rank = np.empty(len(first), np.int64)
    rank[order] = np.arange(len(order))
    return {name: values[first[order]] for name, values in fields.items()}, rank[used].reshape(-1, 3)


def pack(cabin: Cabin, file: Path, lights: Path) -> None:
    writer = Writer()
    baked = np.load(lights) if lights.exists() else None
    groups: dict[tuple[str, str], list[tuple[Fields, Ints]]] = {}
    for at, chunk in enumerate(cabin.chunks):
        group = group_of(chunk.part, chunk.material)
        moves = chunk.part in cabin.places and chunk.part not in FIXED
        still = not moves or np.allclose(cabin.places[chunk.part][0], np.eye(3))
        points, normals = (chunk.points, chunk.normals) if moves else in_car(cabin, chunk)
        light = np.ones((len(points), 3)) * (1.0 if chunk.part in OUTSIDE else PLAIN_LIGHT)
        if baked is not None and f'c{at}' in baked.files and len(baked[f'c{at}']) == len(points):
            light = calm(chunk, baked[f'c{at}'].astype(float))
            if not moves:
                light = graded(*in_car(cabin, chunk), light)
            elif chunk.material == 'Sleeve':
                light = sided(in_car(cabin, chunk)[1], light)
            elif chunk.part.startswith('Hand'):
                light = touching(chunk.points, light)
        turned = [values @ TO_GLTF.T if still else values for values in (points, normals)]
        groups.setdefault(group, []).append((fields_of(chunk, group[1], turned[0], turned[1], light), chunk.faces))
    parts: dict[str, int] = {}
    total = {'points': 0, 'triangles': 0}
    for (part, group), pieces in groups.items():
        if part not in parts:
            node: dict = {'name': part, 'children': []}
            if part in cabin.places:
                turn, place = cabin.places[part]
                node['translation'] = [float(v) for v in TO_GLTF @ place]
                if not np.allclose(turn, np.eye(3)):
                    node['rotation'] = quaternion(TO_GLTF @ np.asarray(turn))
            writer.head['nodes'].append(node)
            parts[part] = len(writer.head['nodes']) - 1
            writer.head['nodes'][0]['children'].append(parts[part])
        start = np.cumsum([0] + [len(fields['POSITION']) for fields, _ in pieces])
        fields = {name: np.concatenate([piece[0][name] for piece in pieces]) for name in FIELDS[group]}
        fields, faces = welded(fields, np.concatenate([piece[1] + start[i] for i, piece in enumerate(pieces)]))
        writer.head['nodes'][parts[part]]['children'].append(writer.mesh(f'{part}{group}', group, fields, faces))
        total['points'] += len(fields['POSITION'])
        total['triangles'] += len(faces)
        print(f'   {part}{group}: {len(fields["POSITION"])} points, {len(faces)} triangles')
    writer.save(file)
    print(f'[PACK] {file} {file.stat().st_size / 1e6:.2f} MB, {total["triangles"]} triangles, {total["points"]} points, {len(writer.head["meshes"])} meshes, {len(writer.looks)} materials, light {"baked" if baked is not None and baked.files else "flat"}')


if __name__ == '__main__':
    out = Path(sys.argv[1] if len(sys.argv) > 1 else 'out')
    pack(build(out / 'cad' / 'parts.npz'), out / 'cockpit-plain.glb', out / 'light.npz')
    draw(out / 'cloth', out / 'cabin')
