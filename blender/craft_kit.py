from __future__ import annotations

import json
import math
import struct
import sys
import tempfile
import time
import traceback
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

ROOT = Path(__file__).resolve().parent.parent
ARGS = sys.argv[sys.argv.index('--') + 1:]
CAR = ROOT / 'public/models/strada.glb'
SKY = Path('/tmp/sky.hdr')
FINISHES = {'paint': 'Paint', 'carbon': 'Accent', 'metal': 'Titanium'}
SURFACES = {
    'Paint': {'baseColorFactor': [0.55, 0.03, 0.025, 1], 'metallicFactor': 0.25, 'roughnessFactor': 0.3},
    'Accent': {'baseColorFactor': [0.022, 0.023, 0.025, 1], 'metallicFactor': 0.0, 'roughnessFactor': 0.34},
    'Titanium': {'baseColorFactor': [0.43, 0.42, 0.4, 1], 'metallicFactor': 1.0, 'roughnessFactor': 0.33},
}
COATED = ('Paint', 'Accent')
LONGEST = {'full': 0.5, 'light': 0.9}
REFINE = {'full': (0.11, 0.09), 'light': (0.36, 0.2)}
ROUNDS = 4
SHADE = {'rays': 40, 'reach': 0.42, 'lift': 0.002, 'floor': 0.06, 'power': 1.6}
SEA_PARTS = ('hull',)
AIR_PARTS = ('wings',)
FLOAT, BYTE, UBYTE, USHORT, UINT = 5126, 5120, 5121, 5123, 5125
VERTICES, INDICES = 34962, 34963
RENDER = (1280, 720, 40)
STRIP = (640, 400, 24)
SUN = math.radians(-38)
WATER = 0.1
GAME = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
VIEWS: dict[str, tuple[str, tuple[float, float, float], tuple[float, float, float], float, str]] = {
    '01-car': ('car', (0.0, 2.1, -6.4), (0.0, 0.75, 1.0), 46, 'road'),
    '02-half-open': ('open3', (0.0, 2.1, -6.4), (0.0, 0.75, 1.0), 46, 'air'),
    '03-plane': ('plane', (0.0, 2.7, -8.2), (0.0, 0.6, 1.0), 48, 'air'),
    '04-plane-banking': ('bank', (0.6, 2.9, -8.4), (0.0, 0.6, 1.0), 50, 'air'),
    '05-boat': ('boat', (0.0, 2.1, -6.4), (0.0, 0.55, 1.0), 46, 'sea'),
    '06-boat-turning': ('turn', (1.6, 1.5, -6.2), (0.0, 0.4, 0.6), 44, 'sea'),
    '07-hinge': ('plane', (2.0, 1.12, -1.5), (2.55, 0.36, -0.12), 40, 'air'),
    '07-pivot': ('plane', (2.25, 1.2, -1.75), (1.28, 0.3, -0.4), 40, 'air'),
    '07-wing': ('plane', (1.6, 2.5, -2.7), (2.4, 0.35, -0.3), 52, 'air'),
    '07-tip': ('plane', (5.2, 1.25, -2.4), (4.15, 0.6, -0.7), 38, 'air'),
    '08-nozzle': ('plane', (0.95, 0.98, -3.75), (0.0, 0.47, -2.1), 34, 'air'),
    '09-fin': ('plane', (2.3, 1.7, -3.7), (0.6, 1.05, -1.6), 36, 'air'),
    '10-front': ('plane', (4.6, 1.7, 6.2), (0.35, 0.45, 0.0), 42, 'air'),
    '11-above': ('plane', (0.0, 9.5, -3.6), (0.0, 0.3, 0.1), 52, 'air'),
    '12-below': ('plane', (2.6, -4.2, -5.2), (0.2, 0.2, 0.0), 50, 'air'),
    '13-keel': ('boat', (3.3, -1.15, 4.6), (0.15, 0.0, 0.7), 40, 'air'),
    '14-stern': ('boat', (1.5, 0.75, -4.3), (0.25, 0.1, -1.7), 38, 'air'),
    '15-sponson': ('boat', (3.6, 1.15, -2.6), (1.0, 0.05, -0.1), 40, 'air'),
    '16-bow': ('boat', (2.9, 1.05, 5.6), (0.0, 0.2, 1.4), 38, 'sea'),
    '17-half-boat': ('sea3', (0.0, 2.1, -6.4), (0.0, 0.6, 1.0), 48, 'air'),
    '18-back-to-car': ('land3', (0.0, 2.1, -6.4), (0.0, 0.75, 1.0), 46, 'road'),
}
STEPS = ('open1', 'open2', 'open3', 'open4', 'open5', 'plane', 'sea1', 'sea2', 'sea3', 'sea4', 'boat', 'land1', 'land2', 'land3', 'land4', 'land5')
STEP_VIEWS = {'chase': ((0.0, 2.3, -7.4), (0.0, 0.6, 1.0), 50), 'corner': ((4.9, 1.5, -5.2), (0.5, 0.35, -0.1), 46)}
LENSES = {'LampWingL': (1.0, 0.03, 0.02), 'LampWingR': (0.02, 0.9, 0.2), 'LampTailL': (1.0, 0.96, 0.9), 'LampTailR': (1.0, 0.96, 0.9)}
LOOKING = {
    'behind': ((0, 2.1, -6.4), (0, 0.6, 0)), 'behind low': ((0, 0.4, -6), (0, 0.4, 0)), 'behind left': ((4, 1.6, -5), (0, 0.5, 0)), 'behind right': ((-4, 1.6, -5), (0, 0.5, 0)), 'left': ((7, 1, 0), (0, 0.5, 0)), 'right': ((-7, 1, 0), (0, 0.5, 0)),
    'left low': ((6, 0.15, 0.3), (0, 0.4, 0)), 'front left': ((4, 1.5, 5), (0, 0.5, 0)), 'front': ((0, 1, 7), (0, 0.5, 0)), 'front low': ((0, 0.25, 6), (0, 0.4, 0)), 'above': ((0.01, 8, 0), (0, 0, 0)), 'below': ((0.01, -8, 0), (0, 0, 0)),
}


@dataclass
class Part:
    kind: str
    node: str
    finish: str
    name: str
    v: np.ndarray
    n: np.ndarray
    t: np.ndarray


def loaded(folder: Path) -> list[Part]:
    arrays, listed, made = np.load(folder / 'parts.npz'), json.loads((folder / 'parts.json').read_text()), []
    for i, part in enumerate(listed):
        points, normals, corners = arrays[f'{i}.v'].astype(np.float64), arrays[f'{i}.n'].astype(np.float64), arrays[f'{i}.t'].astype(np.int64)
        a, b, c = (points[corners[:, k]] for k in range(3))
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        made.append(Part(part['kind'], part['node'], part['finish'], part['name'], points, normals, corners[area > 1e-10]))
    return made


def split(part: Part, longest: float) -> Part:
    points, normals, corners = part.v, part.n, part.t
    for _ in range(14):
        a, b, c = (points[corners[:, k]] for k in range(3))
        sides = np.stack([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1)], axis=1)
        worst = sides.argmax(axis=1)
        long = sides[np.arange(len(sides)), worst] > longest
        if not long.any():
            break
        turned = np.stack([corners[np.arange(len(corners)), (worst + k) % 3] for k in range(3)], axis=1)
        held, broken = corners[~long], turned[long]
        pairs = np.sort(broken[:, :2], axis=1)
        unique, back = np.unique(pairs, axis=0, return_inverse=True)
        back = back.reshape(-1) + len(points)
        lit = normals[unique[:, 0]] + normals[unique[:, 1]]
        points = np.concatenate([points, (points[unique[:, 0]] + points[unique[:, 1]]) / 2])
        normals = np.concatenate([normals, lit / np.maximum(np.linalg.norm(lit, axis=1, keepdims=True), 1e-9)])
        corners = np.concatenate([held, np.stack([broken[:, 0], back, broken[:, 2]], axis=1), np.stack([back, broken[:, 1], broken[:, 2]], axis=1)])
    return Part(part.kind, part.node, part.finish, part.name, points, normals, corners)


def divided(corners: np.ndarray, middles: np.ndarray, points: np.ndarray) -> np.ndarray:
    held, made = corners[(middles < 0).all(axis=1)], []
    for corner, middle in zip(corners, middles):
        marked = [k for k in range(3) if middle[k] >= 0]
        if not marked:
            continue
        if len(marked) == 3:
            (a, b, c), (p, q, r) = corner, middle
            made += [(a, p, r), (p, b, q), (r, q, c), (p, q, r)]
            continue
        first = marked[0] if len(marked) == 1 else next(k for k in range(3) if middle[(k + 2) % 3] < 0)
        a, b, c = (corner[(first + k) % 3] for k in range(3))
        p, q = middle[first], middle[(first + 1) % 3]
        if len(marked) == 1:
            made += [(a, p, c), (p, b, c)]
        elif np.linalg.norm(points[a] - points[q]) <= np.linalg.norm(points[p] - points[c]):
            made += [(p, b, q), (a, p, q), (a, q, c)]
        else:
            made += [(p, b, q), (a, p, c), (p, q, c)]
    return np.concatenate([held, np.array(made, dtype=np.int64).reshape(-1, 3)])


def refined(part: Part, world: BVHTree) -> Part:
    least, worst = REFINE[part.kind]
    points, normals, corners = part.v, part.n, part.t
    shade = open_shares(points, normals, world)
    for _ in range(ROUNDS):
        spots = np.unique(np.round(points * 1e5).astype(np.int64), axis=0, return_inverse=True)[1].reshape(-1)
        pairs = np.sort(np.stack([corners, np.roll(corners, -1, axis=1)], axis=2).reshape(-1, 2), axis=1)
        unique, back = np.unique(pairs, axis=0, return_inverse=True)
        a, b = unique[:, 0], unique[:, 1]
        middle, lit, found = (points[a] + points[b]) / 2, normals[a] + normals[b], np.zeros(len(unique))
        lit /= np.maximum(np.linalg.norm(lit, axis=1, keepdims=True), 1e-9)
        long = np.linalg.norm(points[a] - points[b], axis=1) > least
        found[long] = open_shares(middle[long], lit[long], world)
        _, twins = np.unique(np.sort(np.stack([spots[a], spots[b]], axis=1), axis=1), axis=0, return_inverse=True)
        twins = twins.reshape(-1)
        broken = np.zeros(twins.max() + 1, dtype=bool)
        np.logical_or.at(broken, twins, long & (np.abs(found - (shade[a] + shade[b]) / 2) > worst))
        off = broken[twins] & long
        if not off.any():
            break
        fresh_ = np.full(len(unique), -1, dtype=np.int64)
        fresh_[off] = len(points) + np.arange(int(off.sum()))
        points, normals, shade = np.concatenate([points, middle[off]]), np.concatenate([normals, lit[off]]), np.concatenate([shade, found[off]])
        corners = divided(corners, fresh_[back.reshape(-1)].reshape(-1, 3), points)
    return Part(part.kind, part.node, part.finish, part.name, points, normals, corners)


def welded(part: Part) -> Part:
    keys = np.concatenate([np.round(part.v * 1e5), np.round(part.n * 60)], axis=1).astype(np.int64)
    _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    corners = back.reshape(-1)[part.t]
    good = (corners[:, 0] != corners[:, 1]) & (corners[:, 1] != corners[:, 2]) & (corners[:, 0] != corners[:, 2])
    return Part(part.kind, part.node, part.finish, part.name, part.v[first], part.n[first], corners[good])


def spin(jet: Sequence[float], angle: float) -> np.ndarray:
    c, s = math.cos(-angle), math.sin(-angle)
    made = np.eye(4)
    made[:2, :2] = [[c, -s], [s, c]]
    made[:2, 3] = np.array(jet) - made[:2, :2] @ np.array(jet)
    return made


def copies(sheet: dict) -> dict[str, tuple[str, np.ndarray]]:
    flip, made, count = np.diag([-1.0, 1.0, 1.0, 1.0]), {}, sheet['craft']['jet']['petals']['count']
    for node in sheet['nodes']:
        name = node['name']
        kind = name.rstrip('0123456789')
        if node['side'] != 0:
            made[name] = (name[:-1], np.eye(4) if node['side'] > 0 else flip)
        elif kind != name:
            made[name] = (f'{kind}0', spin(sheet['craft']['jet']['at'], math.tau * int(name[len(kind):]) / count))
        else:
            made[name] = (name, np.eye(4))
    return made


def moved(points: np.ndarray, by: np.ndarray, direction: bool = False) -> np.ndarray:
    return points @ by[:3, :3].T + (0 if direction else by[:3, 3])


def fresh(samples: int = 1) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    return scene


def chunks(model: Path) -> tuple[dict, bytes]:
    raw = model.read_bytes()
    size = struct.unpack_from('<I', raw, 12)[0]
    return json.loads(raw[20:20 + size]), raw[28 + size:]


def without_shade(model: Path) -> Path:
    doc, data = chunks(model)
    for mesh in doc['meshes']:
        for primitive in mesh['primitives']:
            primitive['attributes'].pop('_AO', None)
    text = json.dumps(doc, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    target = Path(tempfile.mkdtemp()) / model.name
    target.write_bytes(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(data)) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(data), 0x004E4942) + data)
    return target


def with_car() -> tuple[list[bpy.types.Object], dict[str, bpy.types.Object]]:
    bpy.ops.import_scene.gltf(filepath=str(without_shade(CAR)))
    things = [thing for thing in bpy.data.objects if thing.type == 'MESH']
    wheels = {name: bpy.data.objects[name] for name in ('WheelFL', 'WheelFR', 'WheelRL', 'WheelRR')}
    return things, wheels


def on_wheel(thing: bpy.types.Object) -> bool:
    while thing.parent:
        thing = thing.parent
        if thing.name.startswith('Wheel'):
            return True
    return False


def body_shell() -> tuple[np.ndarray, np.ndarray]:
    points, corners, offset = [], [], 0
    things, _ = with_car()
    bpy.context.view_layer.update()
    for thing in things:
        if on_wheel(thing):
            continue
        mesh = thing.data
        mesh.calc_loop_triangles()
        flat, faces = np.empty(len(mesh.vertices) * 3), np.empty(len(mesh.loop_triangles) * 3, dtype=np.int32)
        mesh.vertices.foreach_get('co', flat)
        mesh.loop_triangles.foreach_get('vertices', faces)
        whole = np.array(thing.matrix_world)
        at = moved(flat.reshape(-1, 3), whole)
        points.append(np.stack([at[:, 0], at[:, 2], -at[:, 1]], axis=1))
        corners.append(faces.reshape(-1, 3) + offset)
        offset += len(at)
    return np.concatenate(points), np.concatenate(corners)


def occluder(parts: Sequence[Part], sheet: dict, leave: Sequence[str], shell: tuple[np.ndarray, np.ndarray]) -> BVHTree:
    owner = {node['name']: node['part'] for node in sheet['nodes']}
    points, corners, offset = [shell[0]], [shell[1]], len(shell[0])
    for name, (source, by) in copies(sheet).items():
        if owner[name] in leave:
            continue
        for part in parts:
            if part.kind == 'full' and part.node == source:
                points.append(moved(part.v, by))
                corners.append(part.t + offset)
                offset += len(part.v)
    return BVHTree.FromPolygons(np.concatenate(points).tolist(), np.concatenate(corners).tolist(), all_triangles=True)


def open_shares(points: np.ndarray, normals: np.ndarray, world: BVHTree) -> np.ndarray:
    golden, rays = math.pi * (3 - 5 ** 0.5), SHADE['rays']
    radius = np.sqrt((np.arange(rays) + 0.5) / rays)
    fan = np.stack([radius * np.cos(np.arange(rays) * golden), radius * np.sin(np.arange(rays) * golden), np.sqrt(1 - radius ** 2)], axis=1)
    values = np.empty(len(points))
    for i, (at, way) in enumerate(zip(points, normals)):
        side = np.cross(way, (0, 1, 0) if abs(way[1]) < 0.9 else (1, 0, 0))
        side /= np.linalg.norm(side)
        rays_ = fan @ np.stack([side, np.cross(way, side), way])
        start, open_share = Vector(at + way * SHADE['lift']), 0.0
        for ray in rays_:
            gap = world.ray_cast(start, Vector(ray), SHADE['reach'])[3]
            open_share += 1 if gap is None else min(1.0, gap / SHADE['reach']) ** SHADE['power']
        values[i] = max(SHADE['floor'], open_share / rays)
    return values


def shaded(part: Part, world: BVHTree) -> np.ndarray:
    return np.round(255 * open_shares(part.v, part.n, world)).astype(np.uint8)


class Packer:
    def __init__(self) -> None:
        self.data, self.views, self.accessors = bytearray(), [], []

    def accessor(self, values: np.ndarray, kind: str, target: int, bounds: bool = False, stride: int = 0, normalised: bool = False) -> int:
        while len(self.data) % 4:
            self.data.append(0)
        raw = values.tobytes()
        self.views.append({'buffer': 0, 'byteOffset': len(self.data), 'byteLength': len(raw), 'target': target, **({'byteStride': stride} if stride else {})})
        self.data.extend(raw)
        form = {'f': FLOAT, 'b': BYTE, 'B': UBYTE, 'H': USHORT, 'I': UINT}[values.dtype.char]
        entry = {'bufferView': len(self.views) - 1, 'componentType': form, 'count': len(values), 'type': kind, **({'normalized': True} if normalised else {})}
        if bounds:
            entry |= {'min': values.min(axis=0).tolist(), 'max': values.max(axis=0).tolist()}
        self.accessors.append(entry)
        return len(self.accessors) - 1


def write_glb(target: Path, kind: str, parts: Sequence[Part], shades: Sequence[np.ndarray], sheet: dict) -> None:
    pack, meshes, nodes, shown, stored = Packer(), [], [], 0, 0
    order, drawn = list(SURFACES), {}
    placed = copies(sheet)
    pivots = {node['name']: np.array(node['pivot']) for node in sheet['nodes']}
    for name, (source, by) in placed.items():
        if source not in drawn:
            own = [(part, shade) for part, shade in zip(parts, shades) if part.kind == kind and part.node == source]
            first = pivots[name]
            primitives, count = [], 0
            for finish, material in FINISHES.items():
                chosen = [(part, shade) for part, shade in own if part.finish == finish]
                if not chosen:
                    continue
                offsets = np.cumsum([0, *(len(part.v) for part, _ in chosen)])
                points = (np.concatenate([part.v for part, _ in chosen]) - first).astype(np.float32)
                normals = np.zeros((len(points), 4), dtype=np.int8)
                normals[:, :3] = np.round(np.concatenate([part.n for part, _ in chosen]) * 127)
                corners = np.concatenate([part.t + start for (part, _), start in zip(chosen, offsets)]).reshape(-1)
                entry = pack.accessor(normals, 'VEC3', VERTICES, False, 4, True)
                primitives.append({
                    'attributes': {'POSITION': pack.accessor(points, 'VEC3', VERTICES, True), 'NORMAL': entry, '_AO': pack.accessor(np.concatenate([shade for _, shade in chosen]), 'SCALAR', VERTICES, False, 0, True)},
                    'indices': pack.accessor(corners.astype(np.uint16 if len(points) < 65536 else np.uint32), 'SCALAR', INDICES), 'material': order.index(material),
                })
                count += len(corners) // 3
            stored += count
            if primitives:
                meshes.append({'name': source, 'primitives': primitives})
            drawn[source] = (len(meshes) - 1 if primitives else None, first, count)
        mesh, _, count = drawn[source]
        shown += count
        entry = {'name': name, 'translation': pivots[name].tolist(), **({} if mesh is None else {'mesh': mesh})}
        if by[0, 0] < 0 and by[2, 2] > 0 and by[1, 1] > 0:
            entry['scale'] = [-1, 1, 1]
        elif abs(by[0, 1]) > 1e-9 or by[0, 0] < 0:
            angle = math.atan2(by[1, 0], by[0, 0])
            entry['rotation'] = [0, 0, math.sin(angle / 2), math.cos(angle / 2)]
        nodes.append(entry)
    materials = [{'name': name, 'pbrMetallicRoughness': surface, **({'extensions': {'KHR_materials_clearcoat': {'clearcoatFactor': 1.0, 'clearcoatRoughnessFactor': 0.05}}} if name in COATED else {})} for name, surface in SURFACES.items()]
    nodes.append({'name': 'CraftKit', 'children': list(range(len(nodes)))})
    model = {
        'asset': {'version': '2.0', 'generator': 'Rainline craft kit'}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}], 'nodes': nodes, 'meshes': meshes, 'materials': materials,
        'extensionsUsed': ['KHR_materials_clearcoat', 'KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'accessors': pack.accessors, 'bufferViews': pack.views, 'buffers': [{'byteLength': len(pack.data)}],
    }
    text = json.dumps(model, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    pack.data.extend(b'\0' * (-len(pack.data) % 4))
    whole = 12 + 8 + len(text) + 8 + len(pack.data)
    target.write_bytes(struct.pack('<III', 0x46546C67, 2, whole) + struct.pack('<II', len(text), 0x4E4F534A) + text + struct.pack('<II', len(pack.data), 0x004E4942) + bytes(pack.data))
    print(f'{target.name}: {shown} triangles shown, {stored} stored, {sum(len(part.v) for part in parts if part.kind == kind)} vertices stored, {whole / 1048576:.2f} MB')


def make(folder: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    sheet, begun = json.loads((folder / 'sheet.json').read_text()), time.time()
    raw = [split(part, LONGEST[part.kind]) for part in loaded(folder)]
    fresh()
    shell = body_shell()
    print(f'car shell: {len(shell[1])} triangles, x {shell[0][:, 0].min():.3f} to {shell[0][:, 0].max():.3f}, z {shell[0][:, 2].min():.3f} to {shell[0][:, 2].max():.3f}, {time.time() - begun:.1f} s')
    owner = {node['name'].rstrip('0123456789').removesuffix('L') if node['side'] > 0 else node['name']: node['part'] for node in sheet['nodes'] if node['side'] >= 0}
    air, sea = occluder(raw, sheet, SEA_PARTS, shell), occluder(raw, sheet, AIR_PARTS, shell)
    world = lambda part: sea if owner[part.node] in SEA_PARTS else air
    parts = [welded(refined(part, world(part))) for part in raw]
    shades = [shaded(part, world(part)) for part in parts]
    print(f'occlusion of {sum(len(part.v) for part in parts)} vertices: {time.time() - begun:.1f} s')
    write_glb(out / 'craft-kit.glb', 'full', parts, shades, sheet)
    write_glb(out / 'craft-kit-light.glb', 'light', parts, shades, sheet)


def posed(sheet: dict, state: str) -> dict[str, Matrix | None]:
    flat, made = np.array(sheet['poses'][state]['pose']).reshape(-1, 4, 4), {}
    for node, columns in zip(sheet['nodes'], flat):
        made[node['name']] = None if not columns.any() else GAME @ Matrix(columns.T.tolist()) @ GAME.inverted()
    return made


@dataclass
class Stage:
    scene: bpy.types.Scene
    sheet: dict
    car: list[bpy.types.Object]
    wheels: dict[str, bpy.types.Object]
    rest: dict[str, Matrix]
    kit: dict[str, tuple[bpy.types.Object, Matrix]]
    camera: bpy.types.Object
    grounds: dict[str, bpy.types.Object]


def surface(name: str, colour: tuple[float, float, float], metal: float, rough: float, coat: float = 0.0) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shade = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shade.inputs['Base Color'].default_value = (*colour, 1)
    shade.inputs['Metallic'].default_value = metal
    shade.inputs['Roughness'].default_value = rough
    shade.inputs['Coat Weight'].default_value = coat
    shade.inputs['Coat Roughness'].default_value = 0.04
    return material


def occluded(material: bpy.types.Material, floor: float = 0.25) -> bpy.types.Material:
    nodes, links = material.node_tree.nodes, material.node_tree.links
    shade = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    colour = tuple(shade.inputs['Base Color'].default_value)
    held, mix = nodes.new('ShaderNodeAttribute'), nodes.new('ShaderNodeMix')
    held.attribute_name = '_AO'
    mix.data_type = 'RGBA'
    sockets = [socket for socket in mix.inputs if socket.type == 'RGBA']
    sockets[0].default_value = (*(value * floor for value in colour[:3]), 1)
    sockets[1].default_value = colour
    links.new(held.outputs['Fac'], next(socket for socket in mix.inputs if socket.type == 'VALUE'))
    links.new(next(socket for socket in mix.outputs if socket.type == 'RGBA'), shade.inputs['Base Color'])
    return material


def values_of(doc: dict, data: bytes, index: int) -> np.ndarray:
    entry = doc['accessors'][index]
    view, wide = doc['bufferViews'][entry['bufferView']], {'SCALAR': 1, 'VEC3': 3}[entry['type']]
    form = {FLOAT: np.float32, BYTE: np.int8, UBYTE: np.uint8, USHORT: np.uint16, UINT: np.uint32}[entry['componentType']]
    size = np.dtype(form).itemsize
    stride, start = view.get('byteStride', size * wide), view.get('byteOffset', 0) + entry.get('byteOffset', 0)
    made = np.lib.stride_tricks.as_strided(np.frombuffer(data, dtype=form, offset=start), (entry['count'], wide), (stride, size)).astype(np.float64)
    return made / np.iinfo(form).max if entry.get('normalized') else made


def placed(model: Path, looks: dict[str, bpy.types.Material], scene: bpy.types.Scene) -> dict[str, tuple[bpy.types.Object, Matrix]]:
    doc, data = chunks(model)
    meshes, made = [], {}
    for mesh in doc['meshes']:
        points, normals, shades, corners, slots, offset = [], [], [], [], [], 0
        for slot, primitive in enumerate(mesh['primitives']):
            held = primitive['attributes']
            at = values_of(doc, data, held['POSITION'])
            points.append(at)
            normals.append(values_of(doc, data, held['NORMAL']))
            shades.append(values_of(doc, data, held['_AO'])[:, 0])
            faces = values_of(doc, data, primitive['indices']).astype(np.int64).reshape(-1, 3) + offset
            corners.append(faces)
            slots.append(np.full(len(faces), slot, dtype=np.int32))
            offset += len(at)
        whole, lit, faces = np.concatenate(points), np.concatenate(normals), np.concatenate(corners)
        turn = lambda flat: np.stack([flat[:, 0], -flat[:, 2], flat[:, 1]], axis=1)
        shape = bpy.data.meshes.new(mesh['name'])
        shape.from_pydata(turn(whole).tolist(), [], faces.tolist())
        for primitive in mesh['primitives']:
            shape.materials.append(looks[doc['materials'][primitive['material']]['name']])
        shape.polygons.foreach_set('material_index', np.concatenate(slots))
        shape.normals_split_custom_set_from_vertices(turn(lit / np.maximum(np.linalg.norm(lit, axis=1, keepdims=True), 1e-9)).tolist())
        shape.attributes.new('_AO', 'FLOAT', 'POINT').data.foreach_set('value', np.concatenate(shades).astype(np.float32))
        meshes.append(shape)
    for node in doc['nodes']:
        if 'mesh' not in node:
            continue
        thing = bpy.data.objects.new(node['name'], meshes[node['mesh']])
        angle = 2 * math.atan2(node['rotation'][2], node['rotation'][3]) if 'rotation' in node else 0.0
        own = Matrix.Translation(node['translation']) @ Matrix.Rotation(angle, 4, 'Z') @ Matrix.Diagonal((*node.get('scale', (1, 1, 1)), 1))
        scene.collection.objects.link(thing)
        thing.matrix_world = GAME @ own @ GAME.inverted()
        made[node['name']] = (thing, GAME @ own @ GAME.inverted())
    return made


def staged(folder: Path, model: Path) -> Stage:
    scene = fresh()
    sheet = json.loads((folder / 'sheet.json').read_text())
    car, wheels = with_car()
    for material in bpy.data.materials:
        if material.name == 'Paint':
            shade = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
            for link in list(shade.inputs['Base Color'].links):
                material.node_tree.links.remove(link)
            shade.inputs['Base Color'].default_value = (0.42, 0.012, 0.01, 1)
            shade.inputs['Metallic'].default_value = 0.35
            shade.inputs['Roughness'].default_value = 0.3
            shade.inputs['Coat Weight'].default_value = 1.0
    looks = {'Paint': surface('kit paint', (0.42, 0.012, 0.01), 0.35, 0.3, 1.0), 'Accent': surface('kit carbon', (0.02, 0.021, 0.023), 0.0, 0.36, 0.9), 'Titanium': surface('kit metal', (0.46, 0.45, 0.43), 1.0, 0.3)}
    kit, names = placed(model, looks, scene), {node['name'] for node in sheet['nodes']}
    missing = sorted(names - set(kit))
    print(f'{model.name}: {len(kit)} nodes with a shape, without one: {missing or "none"}')
    for name, colour in LENSES.items():
        for slot in kit[name][0].material_slots:
            slot.link = 'OBJECT'
            slot.material = surface(name, colour, 0.0, 0.2, 1.0)
    lens = bpy.data.cameras.new('camera')
    camera = bpy.data.objects.new('camera', lens)
    scene.collection.objects.link(camera)
    scene.camera = camera
    lens.sensor_fit = 'VERTICAL'
    lens.clip_end = 9000
    lens.clip_start = 0.02
    return Stage(scene, sheet, car, wheels, {name: wheel.matrix_world.copy() for name, wheel in wheels.items()}, kit, camera, {})


def take(stage: Stage, state: str) -> None:
    roll = Matrix.Translation((0, 0, 0.6)) @ Matrix.Rotation(math.radians(stage.sheet['poses'][state]['roll']), 4, 'Y') @ Matrix.Translation((0, 0, -0.6))
    for name, pose in posed(stage.sheet, state).items():
        if name not in stage.kit:
            continue
        thing, rest = stage.kit[name]
        thing.hide_render = pose is None
        if pose is not None:
            thing.matrix_world = roll @ pose @ rest
    for name, wheel in stage.wheels.items():
        rest = stage.rest[name]
        left = rest.translation.x > 0
        fold = stage.sheet['poses'][state]['wheels'][0 if left else 1]
        hub = rest.translation
        there = Matrix.Translation((hub.x - (1 if left else -1) * fold['inward'], hub.y, hub.z + fold['up']))
        wheel.matrix_world = roll @ there @ Matrix.Rotation(-fold['turn'], 4, 'Y') @ Matrix.Translation(-hub) @ rest
    for thing in stage.car:
        if not on_wheel(thing):
            thing.matrix_world = roll @ stage.rest.setdefault(thing.name, thing.matrix_world.copy())
    bpy.context.view_layer.update()


def look_from(stage: Stage, eye: Sequence[float], look: Sequence[float], field: float) -> None:
    here, there = Vector((eye[0], -eye[2], eye[1])), Vector((look[0], -look[2], look[1]))
    stage.camera.location = here
    stage.camera.rotation_euler = (there - here).to_track_quat('-Z', 'Y').to_euler()
    stage.camera.data.angle = math.radians(field)


def daylight(stage: Stage) -> None:
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    back = next(node for node in nodes if node.type == 'BACKGROUND')
    if SKY.exists():
        image = bpy.data.images.load(str(SKY))
        level = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
        image.pixels.foreach_get(level)
        upper = level.reshape(image.size[1], image.size[0], 4)[image.size[1] // 2:, :, :3]
        bright, lit = float(np.mean(np.minimum(upper, 8.0))), upper.sum(axis=2)
        _, column = np.unravel_index(int(np.argmax(lit)), lit.shape)
        picture, place, coord = nodes.new('ShaderNodeTexEnvironment'), nodes.new('ShaderNodeMapping'), nodes.new('ShaderNodeTexCoord')
        picture.image = image
        place.inputs['Rotation'].default_value = (0, 0, math.pi - math.tau * (column / image.size[0] - 0.5) - SUN)
        links.new(coord.outputs['Generated'], place.inputs['Vector'])
        links.new(place.outputs['Vector'], picture.inputs['Vector'])
        links.new(picture.outputs['Color'], back.inputs['Color'])
        back.inputs['Strength'].default_value = 0.8 / max(bright, 1e-3)
    stage.scene.world = world
    for name, level, look in (('road', 0.0, surface('road', (0.09, 0.088, 0.085), 0.0, 0.8)), ('sea', WATER, surface('sea', (0.012, 0.05, 0.065), 0.0, 0.12)), ('air', -30.0, surface('land', (0.16, 0.14, 0.1), 0.0, 0.95))):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([(-4000, -4000, level), (4000, -4000, level), (4000, 4000, level), (-4000, 4000, level)], [], [(0, 1, 2, 3)])
        mesh.materials.append(look)
        stage.grounds[name] = bpy.data.objects.new(name, mesh)
        stage.scene.collection.objects.link(stage.grounds[name])


def quality(scene: bpy.types.Scene, size: tuple[int, int, int]) -> None:
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = size
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.sample_clamp_indirect = 6
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 93
    scene.render.use_persistent_data = True
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError as error:
        print('look stays as it is:', error)


def shoot(stage: Stage, target: Path, state: str, eye: Sequence[float], look: Sequence[float], field: float, ground: str) -> None:
    begun = time.time()
    take(stage, state)
    look_from(stage, eye, look, field)
    for name, thing in stage.grounds.items():
        thing.hide_render = name != ground
    stage.scene.render.filepath = str(target)
    bpy.ops.render.render(write_still=True)
    print(f'picture {target.name}: {time.time() - begun:.1f} s')
    sys.stdout.flush()


def show(folder: Path, model: Path, out: Path, names: Sequence[str]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    stage = staged(folder, model)
    for thing, _ in stage.kit.values():
        for slot in thing.material_slots:
            if not any(node.type == 'ATTRIBUTE' for node in slot.material.node_tree.nodes):
                occluded(slot.material)
    daylight(stage)
    quality(stage.scene, RENDER)
    for name in names:
        shoot(stage, out / f'{name}.jpg', *VIEWS[name])


def steps(folder: Path, model: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    stage = staged(folder, model)
    daylight(stage)
    quality(stage.scene, STRIP)
    for view, (eye, look, field) in STEP_VIEWS.items():
        for i, state in enumerate(STEPS):
            shoot(stage, out / f'{view}-{i:02d}-{state}.jpg', state, eye, look, field, 'air')


def flat(name: str, colour: tuple[float, float, float]) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    glow, end = nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeOutputMaterial')
    glow.inputs['Color'].default_value = (*colour, 1)
    links.new(glow.outputs['Emission'], end.inputs['Surface'])
    return material


def seen(stage: Stage, out: Path, coded: dict[tuple[int, int], str]) -> dict[str, dict[str, int]]:
    found: dict[str, dict[str, int]] = {}
    for view, (eye, look) in LOOKING.items():
        look_from(stage, eye, look, 48)
        stage.scene.render.filepath = str(out / 'coded.png')
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(str(out / 'coded.png'))
        image.colorspace_settings.name = 'Non-Color'
        level = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
        image.pixels.foreach_get(level)
        bpy.data.images.remove(image)
        codes = np.round(level.reshape(-1, 4)[:, :2] * 15).astype(int)
        for code, count in zip(*np.unique(codes, axis=0, return_counts=True)):
            name = coded.get((int(code[0]), int(code[1])))
            if name:
                found.setdefault(name, {})[view] = int(count)
    return found


def hidden(folder: Path, model: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    stage = staged(folder, model)
    scene = stage.scene
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 720, 480, 1
    scene.cycles.use_denoising = False
    scene.cycles.pixel_filter_type = 'BOX'
    scene.cycles.filter_width = 0.01
    scene.cycles.max_bounces = 0
    scene.view_settings.view_transform = 'Raw'
    scene.render.image_settings.file_format = 'PNG'
    scene.render.use_persistent_data = True
    scene.world = bpy.data.worlds.new('black')
    scene.world.color = (0, 0, 0)
    black, coded = flat('black', (0, 0, 0)), {}
    for thing in stage.car:
        clear = any(slot.material and slot.material.name.split('.')[0] in ('Glass', 'EngineGlass', 'BayGlass') for slot in thing.material_slots)
        thing.hide_render = clear
        code = (15, 15) if on_wheel(thing) else None
        look = flat('wheel', (1, 1, 0)) if code else black
        if code:
            coded[code] = 'WHEELS'
        for slot in thing.material_slots:
            slot.material = look
    for i, name in enumerate(sorted({name.rstrip('0123456789') for name in stage.kit}), 1):
        code = (i % 15, i // 15)
        coded[code] = name
        look = flat(name, (code[0] / 15, code[1] / 15, 0))
        for own, (thing, _) in stage.kit.items():
            if own.rstrip('0123456789') == name:
                for slot in thing.material_slots:
                    slot.link = 'OBJECT'
                    slot.material = look
    for state in ('rest', 'plane', 'boat'):
        take(stage, state)
        found = seen(stage, out, coded)
        if state != 'rest':
            found = {name: views for name, views in found.items() if name == 'WHEELS'}
        print(f'SEEN at {state}:', 'nothing' if not found else '')
        for name, views in sorted(found.items(), key=lambda pair: -sum(pair[1].values())):
            print(f'   {name}: {views}')


def main() -> None:
    mode = ARGS[0]
    if mode == 'make':
        make(Path(ARGS[1]), Path(ARGS[2]))
    elif mode == 'show':
        show(Path(ARGS[1]), Path(ARGS[2]), Path(ARGS[3]), ARGS[4].split(',') if len(ARGS) > 4 else list(VIEWS))
    elif mode == 'steps':
        steps(Path(ARGS[1]), Path(ARGS[2]), Path(ARGS[3]))
    elif mode == 'hidden':
        hidden(Path(ARGS[1]), Path(ARGS[2]), Path(ARGS[3]))
    else:
        raise SystemExit('use: blender -b -P blender/craft_kit.py -- make <cad> <out> | show <cad> <glb> <out> [views] | steps <cad> <glb> <out> | hidden <cad> <glb> <out>')


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
