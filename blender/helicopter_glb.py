from __future__ import annotations

import json
import math
import struct
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path

import numpy as np
from helicopter_form import SPEC

NODES = ('Body', 'Rotor', 'TailRotor', 'Camera', 'Lamp')
PIVOTS = {'Rotor': SPEC['rotor']['pivot'], 'TailRotor': SPEC['tail']['pivot'], 'Camera': SPEC['camera']['pivot'], 'Lamp': SPEC['lamp']['pivot']}
SPINNING = {'Rotor': ('Blades', ('blade',)), 'TailRotor': ('Fan', ('fan blade',))}
MATERIALS = ('Skin', 'Works', 'Lit', 'Glass')
FLOAT, UINT, USHORT = 5126, 5125, 5123
VERTICES, INDICES = 34962, 34963
LIMIT = 65535
LIT = 1.0
GLASS = (0.035, 0.045, 0.05, 0.46)


def turned(points: np.ndarray, node: str, turn: float) -> np.ndarray:
    c, s = math.cos(turn), math.sin(turn)
    x, y, z = points[:, 0], points[:, 1], points[:, 2]
    if node == 'TailRotor':
        return np.stack([x, y * c - z * s, y * s + z * c], axis=1)
    return np.stack([x * c + z * s, y, z * c - x * s], axis=1)


class Packer:
    def __init__(self) -> None:
        self.data, self.views, self.accessors = bytearray(), [], []

    def view(self, data: bytes, target: int | None = None) -> int:
        while len(self.data) % 4:
            self.data.append(0)
        self.views.append({'buffer': 0, 'byteOffset': len(self.data), 'byteLength': len(data), **({'target': target} if target else {})})
        self.data.extend(data)
        return len(self.views) - 1

    def accessor(self, values: np.ndarray, kind: str, target: int, bounds: bool = False) -> int:
        form = {np.dtype('float32'): FLOAT, np.dtype('uint32'): UINT, np.dtype('uint16'): USHORT}[values.dtype]
        entry = {'bufferView': self.view(values.tobytes(), target), 'componentType': form, 'count': len(values), 'type': kind}
        if bounds:
            entry |= {'min': values.min(axis=0).tolist(), 'max': values.max(axis=0).tolist()}
        self.accessors.append(entry)
        return len(self.accessors) - 1


def gathered(arrays: Mapping[str, np.ndarray], group: str, chosen: Sequence[int], parts: Sequence[dict], node: str) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    points, normals, uvs, corners, offset = [], [], [], [], 0
    owner, triangles = arrays[f'{group}.owner'], arrays[f'{group}.t']
    for part in chosen:
        mine = np.nonzero(owner == part)[0]
        flat = triangles[mine].reshape(-1)
        uv = arrays[f'{group}.uv'][mine].reshape(-1, 2) if f'{group}.uv' in arrays else np.zeros((len(flat), 2), dtype=np.float32)
        keys = np.concatenate([flat[:, None], np.round(uv * 65536).astype(np.int64)], axis=1)
        _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        at, facing, spot = arrays[f'{group}.v'][flat[first]], arrays[f'{group}.n'][flat[first]], uv[first]
        for copy in range(parts[part]['copies']):
            turn = math.tau * copy / parts[part]['copies']
            points.append(turned(at, node, turn))
            normals.append(turned(facing, node, turn))
            uvs.append(np.stack([spot[:, 0], 1 - spot[:, 1]], axis=1))
            corners.append(back.reshape(-1) + offset)
            offset += len(first)
    return np.concatenate(points).astype(np.float32), np.concatenate(normals).astype(np.float32), np.concatenate(uvs).astype(np.float32), np.concatenate(corners)


def write_glb(path: Path, arrays: Mapping[str, np.ndarray], listed: Mapping[str, list[dict]], pictures: Mapping[str, bytes], glows: Sequence[str]) -> None:
    pack, meshes, nodes, total = Packer(), [], [], 0
    groups = {'Skin': 'skin', 'Works': 'works', 'Lit': 'works', 'Glass': 'glass'}

    def body(node: str, name: str, wanted: Callable[[dict], bool]) -> dict:
        nonlocal total
        primitives = []
        for index, material in enumerate(MATERIALS):
            group = groups[material]
            parts = listed[group]
            chosen = [i for i, part in enumerate(parts) if part['node'] == node and wanted(part) and (group != 'works' or (part['finish'] in glows) == (material == 'Lit'))]
            if not chosen:
                continue
            points, normals, uvs, corners = gathered(arrays, group, chosen, parts, node)
            normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
            attributes = {'POSITION': pack.accessor(points, 'VEC3', VERTICES, True), 'NORMAL': pack.accessor(normals, 'VEC3', VERTICES)}
            if material != 'Glass':
                attributes['TEXCOORD_0'] = pack.accessor(uvs, 'VEC2', VERTICES)
            packed = corners.astype(np.uint16 if len(points) <= LIMIT else np.uint32)
            primitives.append({'attributes': attributes, 'indices': pack.accessor(packed, 'SCALAR', INDICES), 'material': index})
            total += len(corners) // 3
            print(f'   {name} {material}: {len(corners) // 3} triangles, {len(points)} vertices')
        meshes.append({'name': name, 'primitives': primitives})
        return {'name': name, 'mesh': len(meshes) - 1}

    for node in NODES:
        _, spun = SPINNING.get(node, ('', ()))
        entry = body(node, node, lambda part, spun=spun: part['name'] not in spun)
        if node in PIVOTS:
            entry['translation'] = PIVOTS[node]
        nodes.append(entry)
    for node, (inner, spun) in SPINNING.items():
        nodes[NODES.index(node)]['children'] = [len(nodes)]
        nodes.append(body(node, inner, lambda part, spun=spun: part['name'] in spun))
    names = ('skin colour', 'skin normal', 'skin surface', 'works colour', 'works surface')
    images = [{'name': name.replace(' ', '-'), 'mimeType': 'image/jpeg', 'bufferView': pack.view(pictures[name])} for name in names]
    works = {'baseColorTexture': {'index': 3}, 'metallicRoughnessTexture': {'index': 4}}
    materials = [
        {'name': 'Skin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}}, 'normalTexture': {'index': 1}, 'occlusionTexture': {'index': 2}, 'extensions': {'KHR_materials_clearcoat': {'clearcoatFactor': 1.0, 'clearcoatRoughnessFactor': 0.05}}},
        {'name': 'Works', 'pbrMetallicRoughness': works, 'occlusionTexture': {'index': 4}},
        {'name': 'Lit', 'pbrMetallicRoughness': works, 'emissiveTexture': {'index': 3}, 'emissiveFactor': [LIT, LIT, LIT]},
        {'name': 'Glass', 'pbrMetallicRoughness': {'baseColorFactor': GLASS, 'metallicFactor': 0.0, 'roughnessFactor': 0.03}, 'alphaMode': 'BLEND'},
    ]
    nodes.append({'name': 'Helicopter', 'children': list(range(len(NODES)))})
    model = {
        'asset': {'version': '2.0', 'generator': 'Rainline helicopter'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes, 'materials': materials,
        'textures': [{'source': i, 'sampler': 0} for i in range(len(images))], 'images': images, 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}],
        'extensionsUsed': ['KHR_materials_clearcoat'], 'accessors': pack.accessors, 'bufferViews': pack.views, 'buffers': [{'byteLength': len(pack.data)}],
    }
    text = json.dumps(model, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    pack.data.extend(b'\0' * (-len(pack.data) % 4))
    whole = 12 + 8 + len(text) + 8 + len(pack.data)
    path.write_bytes(struct.pack('<III', 0x46546C67, 2, whole) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(pack.data), 0x004E4942) + bytes(pack.data))
    print(f'{path.name}: {total} triangles, {whole / 1048576:.2f} MB')
