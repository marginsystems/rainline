from __future__ import annotations

import json
import struct
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from coast_houses_mesh import Solid
from coast_houses_mass import footprint
from coast_houses_plans import PLANS

POSITION_BITS = 16
UV_BITS = 17
GLB_MAGIC = 0x46546C67
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
REPEAT, CLAMP = 10497, 33071
LINEAR, TRILINEAR = 9729, 9987
FLOAT, BYTE, UBYTE, USHORT = 5126, 5120, 5121, 5123
FAR_ROUGHNESS = 0.9

PACK_SCRIPT = r'''
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptEncoder as E } from 'meshoptimizer';
await E.ready;
const [manifest, input, output, result] = process.argv.slice(1);
const plan = JSON.parse(readFileSync(manifest, 'utf8'));
const raw = readFileSync(input);
const cut = (s) => new Uint8Array(raw.buffer.slice(raw.byteOffset + s.offset, raw.byteOffset + s.offset + s.count * s.stride));
const chunks = [];
let at = 0;
const push = (bytes) => { const offset = at; const pad = (4 - (bytes.length % 4)) % 4; chunks.push(Buffer.from(bytes), Buffer.alloc(pad)); at += bytes.length + pad; return { offset, length: bytes.length }; };
for (const mesh of plan) {
  const index = new Uint32Array(cut(mesh.index).buffer);
  const [remap, unique] = E.reorderMesh(index, true, true);
  mesh.vertices = unique;
  for (const stream of mesh.streams) {
    const source = cut(stream);
    const moved = new Uint8Array(unique * stream.stride);
    for (let i = 0; i < stream.count; i++) if (remap[i] !== 0xffffffff) moved.set(source.subarray(i * stream.stride, (i + 1) * stream.stride), remap[i] * stream.stride);
    const ready = stream.bits ? E.encodeFilterExp(new Float32Array(moved.buffer), unique, stream.stride, stream.bits) : moved;
    Object.assign(stream, push(E.encodeGltfBuffer(ready, unique, stream.stride, 'ATTRIBUTES')), { packed: true });
  }
  const short = new Uint16Array(index);
  Object.assign(mesh.index, push(E.encodeGltfBuffer(new Uint8Array(short.buffer), short.length, 2, 'TRIANGLES')), { count: short.length });
}
writeFileSync(output, Buffer.concat(chunks));
writeFileSync(result, JSON.stringify(plan));
'''

PLAIN_SCRIPT = r'''
import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder as D } from 'meshoptimizer';
await D.ready;
const [input, output] = process.argv.slice(1);
const file = readFileSync(input);
const size = file.readUInt32LE(12);
const json = JSON.parse(file.subarray(20, 20 + size).toString('utf8'));
const bin = file.subarray(28 + size);
const chunks = [];
let at = 0;
for (const view of json.bufferViews) {
  const packed = view.extensions?.EXT_meshopt_compression;
  let bytes;
  if (packed) {
    bytes = new Uint8Array(packed.count * packed.byteStride);
    D.decodeGltfBuffer(bytes, packed.count, packed.byteStride, bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), packed.mode, packed.filter);
    delete view.extensions;
  } else bytes = bin.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  const pad = (4 - (bytes.length % 4)) % 4;
  Object.assign(view, { buffer: 0, byteOffset: at, byteLength: bytes.length });
  chunks.push(Buffer.from(bytes), Buffer.alloc(pad));
  at += bytes.length + pad;
}
json.buffers = [{ byteLength: at }];
json.extensionsUsed = json.extensionsUsed.filter((name) => name !== 'EXT_meshopt_compression');
json.extensionsRequired = json.extensionsRequired.filter((name) => name !== 'EXT_meshopt_compression');
let text = Buffer.from(JSON.stringify(json));
text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
const head = Buffer.alloc(20);
head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + at, 8); head.writeUInt32LE(text.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
const mid = Buffer.alloc(8);
mid.writeUInt32LE(at, 0); mid.writeUInt32LE(0x004e4942, 4);
writeFileSync(output, Buffer.concat([head, text, mid, ...chunks]));
'''


@dataclass(frozen=True)
class Named:
    name: str
    solid: Solid
    material: int


def run_node(root: Path, script: str, args: list[str]) -> None:
    subprocess.run(['node', '--input-type=module', '-e', script, *args], cwd=root, check=True)


def streams_of(solid: Solid) -> list[tuple[str, bytes, int, int]]:
    count = len(solid.position)
    normal = np.zeros((count, 4), np.int8)
    normal[:, :3] = np.round(np.clip(solid.normal, -1, 1) * 127)
    color = np.full((count, 4), 255, np.uint8)
    color[:, 0] = np.round(solid.paint * 255)
    color[:, 1] = np.round(np.clip(solid.ao, 0, 1) * 255)
    color[:, 2] = np.round(solid.glass * 255)
    flipped = np.stack([solid.uv[:, 0], 1.0 - solid.uv[:, 1]], -1).astype(np.float32)
    return [
        ('POSITION', solid.position.astype(np.float32).tobytes(), 12, POSITION_BITS), ('NORMAL', normal.tobytes(), 4, 0),
        ('TEXCOORD_0', flipped.tobytes(), 8, UV_BITS), ('COLOR_0', color.tobytes(), 4, 0),
    ]


def pack_meshes(root: Path, work: Path, meshes: list[Named]) -> tuple[list[dict[str, Any]], bytes]:
    blob = bytearray()
    plan: list[dict[str, Any]] = []
    for mesh in meshes:
        streams: list[dict[str, Any]] = []
        for name, data, stride, bits in streams_of(mesh.solid):
            streams.append({'name': name, 'offset': len(blob), 'count': len(mesh.solid.position), 'stride': stride, 'bits': bits})
            blob += data
        index = mesh.solid.index.astype(np.uint32)
        plan.append({'streams': streams, 'index': {'offset': len(blob), 'count': len(index), 'stride': 4}})
        blob += index.tobytes()
    paths = [work / name for name in ('pack.json', 'raw.bin', 'packed.bin', 'packed.json')]
    paths[0].write_text(json.dumps(plan))
    paths[1].write_bytes(bytes(blob))
    run_node(root, PACK_SCRIPT, [str(p) for p in paths])
    return json.loads(paths[3].read_text()), paths[2].read_bytes()


def write_glb(path: Path, document: dict[str, Any], payload: bytes) -> None:
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    payload += b'\0' * (-len(payload) % 4)
    head = struct.pack('<III', GLB_MAGIC, 2, 28 + len(text) + len(payload))
    path.write_bytes(head + struct.pack('<II', len(text), JSON_CHUNK) + text + struct.pack('<II', len(payload), BIN_CHUNK) + payload)


def material_json(name: str, base: int, normal: int, orm: int | None) -> dict[str, Any]:
    surface: dict[str, Any] = {'baseColorTexture': {'index': base}, 'metallicFactor': 0.0, 'roughnessFactor': FAR_ROUGHNESS}
    out: dict[str, Any] = {'name': name, 'pbrMetallicRoughness': surface, 'normalTexture': {'index': normal}}
    if orm is not None:
        surface.update({'metallicFactor': 1.0, 'roughnessFactor': 1.0, 'metallicRoughnessTexture': {'index': orm}})
        out['occlusionTexture'] = {'index': orm}
    return out


def export_kit(root: Path, work: Path, target: Path, near: list[Solid], far: list[Solid], paints: tuple[str, ...]) -> None:
    meshes = [Named(f'house-{i:02d}-near', solid, 0) for i, solid in enumerate(near)] + [Named(f'house-{i:02d}-far', solid, 1) for i, solid in enumerate(far)]
    packed, payload = pack_meshes(root, work, meshes)
    views: list[dict[str, Any]] = []
    accessors: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = []
    shapes: list[dict[str, Any]] = []
    loose = 0

    def add_view(entry: dict[str, Any], count: int, stride: int, mode: str, exponent: bool) -> int:
        nonlocal loose
        extension: dict[str, Any] = {'buffer': 0, 'byteOffset': entry['offset'], 'byteLength': entry['length'], 'byteStride': stride, 'count': count, 'mode': mode}
        if exponent:
            extension['filter'] = 'EXPONENTIAL'
        view: dict[str, Any] = {'buffer': 1, 'byteOffset': loose, 'byteLength': count * stride, 'target': 34962 if mode == 'ATTRIBUTES' else 34963, 'extensions': {'EXT_meshopt_compression': extension}}
        if mode == 'ATTRIBUTES':
            view['byteStride'] = stride
        loose += count * stride + (-count * stride) % 4
        views.append(view)
        return len(views) - 1

    kinds = {'POSITION': (FLOAT, 'VEC3', False), 'NORMAL': (BYTE, 'VEC3', True), 'TEXCOORD_0': (FLOAT, 'VEC2', False), 'COLOR_0': (UBYTE, 'VEC4', True)}
    for mesh, entry in zip(meshes, packed):
        attributes: dict[str, int] = {}
        for stream in entry['streams']:
            component, shape, normalized = kinds[stream['name']]
            accessor: dict[str, Any] = {'bufferView': add_view(stream, entry['vertices'], stream['stride'], 'ATTRIBUTES', bool(stream['bits'])), 'componentType': component, 'count': entry['vertices'], 'type': shape}
            if normalized:
                accessor['normalized'] = True
            if stream['name'] == 'POSITION':
                accessor['min'] = [float(v) for v in mesh.solid.position.min(0)]
                accessor['max'] = [float(v) for v in mesh.solid.position.max(0)]
            attributes[stream['name']] = len(accessors)
            accessors.append(accessor)
        accessors.append({'bufferView': add_view(entry['index'], entry['index']['count'], 2, 'TRIANGLES', False), 'componentType': USHORT, 'count': entry['index']['count'], 'type': 'SCALAR'})
        shapes.append({'name': mesh.name, 'primitives': [{'attributes': attributes, 'indices': len(accessors) - 1, 'material': mesh.material}]})
        nodes.append({'name': mesh.name, 'mesh': len(shapes) - 1})
    images: list[dict[str, Any]] = []
    for name in ('house-base', 'house-normal', 'house-orm', 'far-base', 'far-normal'):
        data = (work / f'{name}.webp').read_bytes()
        payload += b'\0' * (-len(payload) % 4)
        views.append({'buffer': 0, 'byteOffset': len(payload), 'byteLength': len(data)})
        payload += data
        images.append({'name': name, 'mimeType': 'image/webp', 'bufferView': len(views) - 1})
    document: dict[str, Any] = {
        'asset': {'version': '2.0', 'generator': 'rainline coast_houses.py'}, 'scene': 0, 'scenes': [{'name': 'houses', 'nodes': list(range(len(nodes)))}],
        'nodes': nodes, 'meshes': shapes, 'materials': [material_json('house', 0, 1, 2), material_json('house-far', 3, 4, None)],
        'textures': [{'sampler': 0 if i < 3 else 1, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(5)],
        'samplers': [{'magFilter': LINEAR, 'minFilter': TRILINEAR, 'wrapS': REPEAT, 'wrapT': CLAMP}, {'magFilter': LINEAR, 'minFilter': TRILINEAR, 'wrapS': CLAMP, 'wrapT': CLAMP}],
        'images': images, 'accessors': accessors, 'bufferViews': views,
        'buffers': [{'byteLength': len(payload) + (-len(payload) % 4)}, {'byteLength': loose, 'extensions': {'EXT_meshopt_compression': {'fallback': True}}}],
        'extensionsUsed': ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_mesh_quantization'],
    }
    target.mkdir(parents=True, exist_ok=True)
    write_glb(target / 'houses.glb', document, payload)
    (target / 'far-mask.webp').write_bytes((work / 'far-mask.webp').read_bytes())
    houses: list[dict[str, Any]] = []
    for i, plan in enumerate(PLANS):
        width, depth, height = footprint(plan)
        houses.append({
            'name': f'house-{i:02d}', 'width': round(width, 2), 'depth': round(depth, 2), 'height': round(height, 2),
            'storeys': max(round(v.storeys) for v in plan.volumes), 'roof': plan.roof, 'near': near[i].triangles, 'far': far[i].triangles,
        })
    (target / 'houses.json').write_text(json.dumps({'houses': houses, 'paints': list(paints)}, indent=2) + '\n')
    run_node(root, PLAIN_SCRIPT, [str(target / 'houses.glb'), str(work / 'plain.glb')])
