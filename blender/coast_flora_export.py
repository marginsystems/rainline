import json
from pathlib import Path
import shutil
import struct
import subprocess

import numpy as np

from coast_flora_core import Array, CORE, LEVELS, Level, Part, load_level, plant_names, read_image, shrink, write_image, write_webp

EXPORT = {
    'grid': 4096.0,
    'normal_steps': 127.0,
    'cutoff': 0.5,
    'leaf_rough': 0.7,
    'wood_rough': 0.9,
    'sheet': 2048,
    'alpha_gain': 1.35,
}
TEXTURES = ('leaf-colour', 'leaf-normal', 'wood-colour', 'wood-normal')
PRESS = '''
import { readFileSync, writeFileSync } from 'node:fs';
const [, , library, jobFile, rawFile, outFile] = process.argv;
const { MeshoptEncoder } = await import(library);
await MeshoptEncoder.ready;
const raw = new Uint8Array(readFileSync(rawFile));
const jobs = JSON.parse(readFileSync(jobFile, 'utf8'));
const blocks = jobs.map((job) => MeshoptEncoder.encodeGltfBuffer(raw.slice(job.offset, job.offset + job.bytes), job.count, job.stride, job.mode, 0));
writeFileSync(outFile, Buffer.concat(blocks));
writeFileSync(jobFile, JSON.stringify(blocks.map((block) => block.length)));
'''


def press(root: Path, work: Path, jobs: list[dict[str, int | str]], raw: bytes) -> tuple[bytes, list[int]]:
    versions = Path.home() / '.nvm/versions/node'
    node = shutil.which('node') or max(folder / 'bin/node' for folder in versions.iterdir())
    script, job_file, raw_file, out_file = (work / name for name in ('press.mjs', 'press.json', 'press-in.bin', 'press-out.bin'))
    script.write_text(PRESS)
    job_file.write_text(json.dumps(jobs))
    raw_file.write_bytes(raw)
    module = root / 'node_modules/meshoptimizer/index.module.js'
    subprocess.run([str(node), str(script), module.as_uri(), str(job_file), str(raw_file), str(out_file)], check=True)
    return out_file.read_bytes(), json.loads(job_file.read_text())


def to_gltf(vectors: Array) -> Array:
    return np.stack([vectors[:, 0], vectors[:, 2], -vectors[:, 1]], 1)


def tidy(part: Part) -> Part:
    used = np.unique(part.tris)
    remap = np.zeros(len(part.points), np.int64)
    remap[used] = np.arange(len(used))
    return Part(part.points[used], part.normals[used], part.uvs[used], remap[part.tris], part.sway[used], part.shade[used])


def write_glb(root: Path, work: Path, levels: dict[str, dict[str, Level]], target: Path) -> None:
    raw = bytearray()
    jobs: list[dict[str, int | str]] = []
    views: list[dict[str, object]] = []
    accessors: list[dict[str, object]] = []
    meshes: list[dict[str, object]] = []
    nodes: list[dict[str, object]] = []

    def add(data: Array, kind: str, component: int, mode: str, normalized: bool = False, bounds: bool = False) -> int:
        blob = data.tobytes()
        stride = data.dtype.itemsize * (data.shape[1] if data.ndim > 1 else 1)
        while len(raw) % 4:
            raw.append(0)
        jobs.append({'offset': len(raw), 'bytes': len(blob), 'count': len(data), 'stride': stride, 'mode': mode})
        view: dict[str, object] = {'buffer': 1, 'byteOffset': len(raw), 'byteLength': len(blob), 'target': 34963 if mode == 'TRIANGLES' else 34962}
        if mode == 'ATTRIBUTES':
            view['byteStride'] = stride
        raw.extend(blob)
        views.append(view)
        accessor: dict[str, object] = {'bufferView': len(views) - 1, 'componentType': component, 'count': len(data), 'type': kind}
        if normalized:
            accessor['normalized'] = True
        if bounds:
            accessor['min'], accessor['max'] = data.min(0).tolist(), data.max(0).tolist()
        accessors.append(accessor)
        return len(accessors) - 1

    for name in plant_names():
        for step in LEVELS:
            level = levels[name][step]
            primitives: list[dict[str, object]] = []
            for material, part in ((0, tidy(level.leaf)), (1, tidy(level.wood))):
                if not part.count:
                    continue
                count = len(part.points)
                points = (np.round(to_gltf(part.points) * EXPORT['grid']) / EXPORT['grid']).astype(np.float32)
                normals = np.round(to_gltf(part.normals) * EXPORT['normal_steps'])
                normals = (normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1)).astype(np.float32)
                normals = np.round(normals * 16384).astype(np.float32) / 16384
                wrapped = part.uvs.copy()
                wrapped[:, 1] = 1 - wrapped[:, 1]
                paint = np.stack([part.shade, part.sway, np.full(count, 1.0 - material), np.ones(count)], 1)
                attributes = {'POSITION': add(points, 'VEC3', 5126, 'ATTRIBUTES', bounds=True), 'NORMAL': add(normals, 'VEC3', 5126, 'ATTRIBUTES')}
                if material == 0:
                    attributes['TEXCOORD_0'] = add(np.round(np.clip(wrapped, 0, 1) * 65535).astype(np.uint16), 'VEC2', 5123, 'ATTRIBUTES', True)
                else:
                    attributes['TEXCOORD_0'] = add((np.round(wrapped * 8192) / 8192).astype(np.float32), 'VEC2', 5126, 'ATTRIBUTES')
                attributes['COLOR_0'] = add(np.round(np.clip(paint, 0, 1) * 255).astype(np.uint8), 'VEC4', 5121, 'ATTRIBUTES', True)
                wide = count > 65535
                indices = add(part.tris.ravel().astype(np.uint32 if wide else np.uint16), 'SCALAR', 5125 if wide else 5123, 'TRIANGLES')
                primitives.append({'attributes': attributes, 'indices': indices, 'material': material})
            meshes.append({'name': f'{name}-{step}', 'primitives': primitives})
            nodes.append({'name': f'{name}-{step}', 'mesh': len(meshes) - 1})
    packed, sizes = press(root, work, jobs, bytes(raw))
    body, cursor = bytearray(), 0
    for view, job, size in zip(views, jobs, sizes):
        while len(body) % 4:
            body.append(0)
        view['extensions'] = {'EXT_meshopt_compression': {'buffer': 0, 'byteOffset': len(body), 'byteLength': size, 'byteStride': job['stride'], 'count': job['count'], 'mode': job['mode']}}
        body.extend(packed[cursor:cursor + size])
        cursor += size
    while len(body) % 4:
        body.append(0)
    images = [{'uri': f'{name}.webp', 'mimeType': 'image/webp', 'name': name} for name in TEXTURES]
    materials = []
    for index, (name, rough) in enumerate((('leaf', EXPORT['leaf_rough']), ('wood', EXPORT['wood_rough']))):
        material: dict[str, object] = {'name': name, 'pbrMetallicRoughness': {'baseColorTexture': {'index': index * 2}, 'metallicFactor': 0, 'roughnessFactor': rough}, 'normalTexture': {'index': index * 2 + 1}}
        if index == 0:
            material.update({'alphaMode': 'MASK', 'alphaCutoff': EXPORT['cutoff'], 'doubleSided': True})
        materials.append(material)
    document = {
        'asset': {'version': '2.0', 'generator': 'Rainline coast_flora.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'accessors': accessors,
        'bufferViews': views, 'buffers': [{'byteLength': len(body)}, {'byteLength': len(raw), 'extensions': {'EXT_meshopt_compression': {'fallback': True}}}], 'materials': materials,
        'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}], 'images': images,
        'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': index}}} for index in range(4)],
        'extensionsUsed': ['EXT_meshopt_compression', 'EXT_texture_webp'], 'extensionsRequired': ['EXT_meshopt_compression', 'EXT_texture_webp'],
    }
    target.write_bytes(pack_glb(document, bytes(body)))


def pack_glb(document: dict[str, object], body: bytes) -> bytes:
    text = json.dumps(document, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    body += b'\0' * (-len(body) % 4)
    return struct.pack('<4sII', b'glTF', 2, 28 + len(text) + len(body)) + struct.pack('<I4s', len(text), b'JSON') + text + struct.pack('<I4s', len(body), b'BIN\0') + body


def encode_textures(work: Path, out: Path) -> None:
    for name in TEXTURES:
        sheet = read_image(work / f'{name}.png')
        while len(sheet) > EXPORT['sheet']:
            sheet = shrink(sheet, 2)
        if name == 'leaf-colour':
            sheet[..., 3] = np.clip(sheet[..., 3] * EXPORT['alpha_gain'], 0, 1)
        small = work / f'{name}-small.png'
        write_image(small, sheet)
        write_webp(small, out / f'{name}.webp', CORE['webp_normal_quality'] if name.endswith('normal') else CORE['webp_colour_quality'])


def load_all(work: Path) -> dict[str, dict[str, Level]]:
    return {name: {step: load_level(work / f'{name}-{step}.npz') for step in LEVELS} for name in plant_names()}
