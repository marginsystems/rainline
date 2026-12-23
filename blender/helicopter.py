from __future__ import annotations

import json
import math
import sys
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
sys.path.append(str(ROOT / 'cad'))
from helicopter_form import COWL, POD, SPEC  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1:]
MODE = ARGS[0]
SKY = Path('/tmp/sky.hdr')
SIZES = {'skin': 2048, 'works': 1024}
GAP = 0.0035
MARGIN = 3
OCCLUSION = {'skin': (1.4, 128), 'works': (0.7, 128)}
SHARE = {'lining': 0.3, 'floor': 0.4, 'trim': 0.6, 'cloth': 0.6, 'seat': 0.5, 'soot': 0.4, 'white': 1.4, 'lens': 2.0, 'beam': 0.6, 'dark': 0.9, 'hot': 1.4, 'visor': 0.8}
CLEAR = ('glass',)
TRIANGLES: dict[str, int] = {
    'hull paint': 13000, 'hull lining': 1900, 'hull edge': 760, 'cowling paint': 5200, 'cowling edge': 260, 'stabiliser': 900, 'drive cover': 900, 'fin': 1800, 'duct': 2300, 'end plate': 460,
    'blade': 1240, 'grip': 460, 'fan blade': 150, 'pilot limbs': 560, 'pilot': 700, 'pilot harness': 150, 'exhaust': 820, 'arm': 190, 'wiper': 360, 'door rail': 150, 'hub plates': 1200, 'hinge': 84,
    'camera rims': 860, 'aerials': 460, 'belly aerials': 380, 'seat': 360, 'pitch link': 170, 'lamp yoke': 620, 'lamp housing': 1000, 'tail bumper': 380, 'pitch horn': 110, 'fan hub': 800, 'camera ball white': 1500, 'camera ball dark': 620,
    'door handle': 120, 'helmet': 420, 'visor': 380, 'tail gearbox': 640, 'downlink pod': 560, 'hub cap': 560, 'instrument panel': 380, 'bench': 320, 'floor': 110, 'stator': 56, 'damper': 110, 'blade bolts': 110, 'lamp-red': 220, 'lamp-green': 220,
    'beacon': 260, 'tail light': 180, 'belly strobe': 220, 'console': 110, 'rack': 140, 'skids': 3400, 'step': 130, 'wear shoe': 200, 'cross tube saddle': 90, 'windscreen': 640, 'landing light': 160,
}
FEWER = 0.6
SMALL = 200
CREASE = 0.94
NODES = ('Body', 'Rotor', 'TailRotor', 'Camera', 'Lamp')
LOOKS: dict[str, tuple[tuple[float, float, float], float, float, float]] = {
    'paint': ((0.82, 0.78, 0.69), 0.0, 0.32, 1.0),
    'white': ((0.82, 0.78, 0.69), 0.0, 0.35, 0.5),
    'steel': ((0.42, 0.41, 0.39), 1.0, 0.36, 0.0),
    'hot': ((0.3, 0.24, 0.19), 1.0, 0.45, 0.0),
    'grey': ((0.2, 0.21, 0.22), 0.0, 0.42, 0.3),
    'visor': ((0.01, 0.01, 0.012), 0.0, 0.06, 0.0),
    'lamp-red': ((0.5, 0.02, 0.01), 0.0, 0.1, 0.0),
    'lamp-green': ((0.02, 0.3, 0.08), 0.0, 0.1, 0.0),
    'lamp-white': ((0.8, 0.8, 0.8), 0.0, 0.1, 0.0),
    'beam': ((0.8, 0.8, 0.8), 0.0, 0.1, 0.0),
    'cloth': ((0.03, 0.05, 0.07), 0.0, 0.85, 0.0),
    'lining': ((0.12, 0.12, 0.13), 0.0, 0.8, 0.0),
}
DARK = ((0.022, 0.022, 0.025), 0.0, 0.5, 0.0)
RENDER = (1280, 720, 48)
SUN = math.radians(-36)
VIEWS: dict[str, tuple[tuple[float, float, float], tuple[float, float, float], float]] = {
    'low': ((9.5, -5.4, 13.0), (0.0, 0.3, -1.6), 34),
    'near': ((4.9, -0.7, 6.6), (0.0, 0.15, 0.5), 40),
    'side': ((21.0, 0.6, -2.0), (0.0, 0.5, -2.2), 29),
    'rear': ((8.5, -4.2, -16.0), (0.0, 0.4, -1.9), 32),
    'hub': ((2.5, 2.7, 2.7), (0.0, 1.45, 0.0), 38),
    'under': ((2.1, -2.3, 4.7), (0.0, -0.8, 1.2), 42),
    'tail': ((4.6, 1.3, -4.0), (0.0, 0.8, -6.2), 44),
    'cowl': ((4.4, 1.7, -3.2), (0.0, 0.75, -0.7), 38),
}


@dataclass
class Batch:
    parts: list[dict]
    points: np.ndarray
    normals: np.ndarray
    corners: np.ndarray
    owner: np.ndarray


def clean(folder: Path) -> list[dict]:
    arrays, listed, made = np.load(folder / 'parts.npz'), json.loads((folder / 'parts.json').read_text()), []
    for i, part in enumerate(listed):
        points, normals, corners = arrays[f'{i}.v'].astype(np.float64), arrays[f'{i}.n'].astype(np.float64), arrays[f'{i}.t'].astype(np.int64)
        _, first, welded = np.unique(np.round(points * 1e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
        welded = welded.reshape(-1)[corners]
        good = (welded[:, 0] != welded[:, 1]) & (welded[:, 1] != welded[:, 2]) & (welded[:, 0] != welded[:, 2])
        _, once = np.unique(np.sort(welded, axis=1), axis=0, return_index=True)
        single = np.zeros(len(corners), dtype=bool)
        single[once] = True
        keep = good & single
        if keep.any():
            made.append({**part, 'v': points, 'n': normals, 't': corners[keep], 'weld': points[first], 'faces': welded[keep]})
    return made


def batch(parts: Sequence[dict], welded: bool) -> Batch:
    points, normals, corners, owner, offset = [], [], [], [], 0
    for i, part in enumerate(parts):
        source = part['weld'] if welded else part['v']
        points.append(source)
        normals.append(np.zeros_like(source) if welded else part['n'])
        corners.append((part['faces'] if welded else part['t']) + offset)
        owner.append(np.full(len(part['t']), i))
        offset += len(source)
    return Batch(list(parts), np.concatenate(points), np.concatenate(normals), np.concatenate(corners), np.concatenate(owner))


def turned(points: np.ndarray) -> np.ndarray:
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], axis=1)


def unturned(points: np.ndarray) -> np.ndarray:
    return np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1)


def wanted(part: dict) -> int:
    have = len(part['faces'])
    name = 'windscreen' if part['name'].startswith('pane windscreen') else part['name']
    limit = TRIANGLES.get(f"{name} {part['finish']}", TRIANGLES.get(name, max(SMALL, round(have * FEWER))))
    return min(have, limit)


def lit_like(part: dict, points: np.ndarray, corners: np.ndarray) -> np.ndarray:
    tree = BVHTree.FromPolygons(part['weld'].tolist(), part['faces'].tolist(), all_triangles=True)
    a, b, c = (points[corners[:, k]] for k in range(3))
    flat = np.cross(b - a, c - a)
    flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-12)
    middle, found = (a + b + c) / 3, np.zeros((len(corners), 3, 3))
    for k, held in enumerate((a, b, c)):
        for i, at in enumerate(held + (middle - held) * 0.04):
            best = flat[i]
            for lift in (0.0, 0.002, -0.002):
                spot, _, face, _ = tree.find_nearest(at + flat[i] * lift)
                if face is None:
                    continue
                p = part['weld'][part['faces'][face]]
                u, v, w = p[1] - p[0], p[2] - p[0], np.array(spot) - p[0]
                uu, uv, vv, wu, wv = u @ u, u @ v, v @ v, w @ u, w @ v
                under = uu * vv - uv * uv
                if under < 1e-18:
                    continue
                s, t = (vv * wu - uv * wv) / under, (uu * wv - uv * wu) / under
                way = (1 - s - t) * part['n'][part['t'][face, 0]] + s * part['n'][part['t'][face, 1]] + t * part['n'][part['t'][face, 2]]
                size = np.linalg.norm(way)
                if size > 1e-6 and way @ flat[i] / size > 0.25:
                    best = way / size
                    break
            found[i, k] = best
    return found


def lighter(part: dict) -> dict:
    have, limit = len(part['faces']), wanted(part)
    if have <= limit * 1.12:
        return part
    thing = solid('lighter', part['weld'], part['faces'])
    try:
        fewer = thing.modifiers.new('fewer', 'DECIMATE')
        fewer.decimate_type = 'COLLAPSE'
        fewer.ratio = limit / have
        fewer.use_collapse_triangulate = True
        bpy.context.view_layer.update()
        whole = thing.evaluated_get(bpy.context.evaluated_depsgraph_get())
        mesh = whole.to_mesh()
        flat, loops = np.empty(len(mesh.vertices) * 3), np.empty(len(mesh.loops), dtype=np.int32)
        mesh.vertices.foreach_get('co', flat)
        mesh.loops.foreach_get('vertex_index', loops)
        if len(loops) != 3 * len(mesh.polygons):
            raise RuntimeError(f'{len(loops)} corners for {len(mesh.polygons)} faces')
        whole.to_mesh_clear()
        points, corners = unturned(flat.reshape(-1, 3)), loops.reshape(-1, 3).astype(np.int64)
        lit = lit_like(part, points, corners).reshape(-1, 3)
        held = corners.reshape(-1)
        mean = np.zeros_like(points)
        np.add.at(mean, held, lit)
        mean /= np.maximum(np.linalg.norm(mean, axis=1, keepdims=True), 1e-9)
        level = np.ones(len(points))
        np.minimum.at(level, held, np.sum(lit * mean[held], axis=1))
        smooth = level[held] > CREASE
        keys = np.concatenate([held[:, None], np.where(smooth[:, None], 0, np.round(lit * 6).astype(np.int64))], axis=1)
        _, first, back = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        back = back.reshape(-1)
        normals = np.zeros((len(first), 3))
        np.add.at(normals, back, lit)
        normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
        return {**part, 'v': points[held[first]], 'n': normals, 't': back.reshape(-1, 3), 'weld': points, 'faces': corners, 'triangles': len(corners)}
    except Exception:
        print('   stays heavy:', part['name'], part['finish'])
        traceback.print_exc(limit=2)
        return part
    finally:
        bpy.data.objects.remove(thing, do_unlink=True)


def solid(name: str, points: np.ndarray, corners: np.ndarray, normals: np.ndarray | None = None, uv: np.ndarray | None = None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(turned(points).tolist(), [], corners.tolist())
    mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), dtype=bool))
    if uv is not None:
        mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.astype(np.float32).reshape(-1))
    mesh.update()
    if normals is not None:
        mesh.normals_split_custom_set_from_vertices(turned(normals).tolist())
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def only(thing: bpy.types.Object) -> None:
    bpy.context.view_layer.update()
    for other in list(bpy.context.view_layer.objects):
        if other:
            other.select_set(False)
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing


def corner_uv(thing: bpy.types.Object) -> np.ndarray:
    data = thing.data.uv_layers.active.data
    flat = np.empty(len(data) * 2, dtype=np.float32)
    data.foreach_get('uv', flat)
    return flat.reshape(-1, 3, 2).astype(np.float64)


def set_uv(thing: bpy.types.Object, uv: np.ndarray) -> None:
    thing.data.uv_layers.active.data.foreach_set('uv', uv.astype(np.float32).reshape(-1))
    thing.data.update()


def doubled(a: np.ndarray, b: np.ndarray, c: np.ndarray) -> np.ndarray:
    u, v = b - a, c - a
    return np.linalg.norm(np.cross(u, v), axis=1) if a.shape[1] == 3 else np.abs(u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0])


def unwrap(name: str, made: Batch) -> np.ndarray:
    begun = time.time()
    thing = solid(f'{name} uv', made.points, made.corners, None, np.zeros((len(made.corners), 3, 2)))
    only(thing)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, area_weight=0.0, correct_aspect=False, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = corner_uv(thing)
    if len(uv) != len(made.corners):
        raise RuntimeError(f'{name}: {len(uv)} faces came back for {len(made.corners)}')
    for i, part in enumerate(made.parts):
        mine = made.owner == i
        corners = made.corners[mine]
        middle = made.points[corners].mean(axis=1)
        if name == 'skin' and part['region'] in ('pod', 'cowl'):
            form = POD if part['region'] == 'pod' else COWL
            side = np.where(middle[:, 0] >= 0, 1.0, -1.0)
            flat = np.stack([form.unrolled(made.points[corners[:, c]], side) for c in range(3)], axis=1)
            flat[..., 0] *= side[:, None]
            flat[..., 0] += np.where(side > 0, 0.0, 40.0)[:, None] + 100.0 * i
            uv[mine] = flat
            continue
        a, b, c = (made.points[corners[:, k]] for k in range(3))
        real, drawn = doubled(a, b, c).sum(), doubled(*(uv[mine][:, k] for k in range(3))).sum()
        uv[mine] *= math.sqrt(real / max(drawn, 1e-12)) * SHARE.get(part['finish'], 1.0)
    set_uv(thing, uv)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='CARDINAL', scale=True, merge_overlap=False, margin_method='FRACTION', margin=GAP * 2048 / SIZES[name] * 0.75, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    packed = corner_uv(thing)
    bpy.data.objects.remove(thing, do_unlink=True)
    real = doubled(*(made.points[made.corners[:, k]] for k in range(3)))
    drawn = doubled(*(packed[:, k] for k in range(3)))
    full = real > 1e-7
    density = np.sqrt(drawn[full] / real[full]) * SIZES[name]
    print(f'{name}: {len(packed)} triangles, filled {drawn.sum() / 2:.2f}, {np.median(density):.0f} pixels a metre, box {packed.min():.3f} to {packed.max():.3f}, {time.time() - begun:.1f} s')
    return packed


def flat_material(name: str, image: bpy.types.Image, reach: float) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    shade, glow, end, target = (nodes.new(kind) for kind in ('ShaderNodeAmbientOcclusion', 'ShaderNodeEmission', 'ShaderNodeOutputMaterial', 'ShaderNodeTexImage'))
    shade.samples = 4
    shade.inputs['Distance'].default_value = reach
    links.new(shade.outputs['AO'], glow.inputs['Color'])
    links.new(glow.outputs['Emission'], end.inputs['Surface'])
    target.image = image
    nodes.active = target
    return material


def pose(node: str, copy: int = 0, copies: int = 1, turn: float = 0.0) -> Matrix:
    pivot = {'Rotor': SPEC['rotor'], 'TailRotor': SPEC['tail'], 'Camera': SPEC['camera'], 'Lamp': SPEC['lamp']}.get(node, {}).get('pivot', [0, 0, 0])
    angle = math.tau * copy / copies + turn
    axis = 'X' if node == 'TailRotor' else 'Z'
    return Matrix.Translation((pivot[0], -pivot[2], pivot[1])) @ Matrix.Rotation(angle, 4, axis)


def start(samples: int) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = samples
    return scene


def bake(parts: list[dict], uvs: dict[str, np.ndarray], batches: dict[str, Batch], out: Path) -> None:
    scene = start(1)
    scene.render.bake.margin = MARGIN
    scene.render.bake.use_clear = False
    placed: list[tuple[str, str, bool, bpy.types.Object]] = []
    images, materials = {}, {}
    for name, size in SIZES.items():
        images[name] = bpy.data.images.new(f'occlusion {name}', size, size, alpha=False, float_buffer=False, is_data=True)
        images[name].generated_color = (1, 1, 1, 1)
        materials[name] = flat_material(name, images[name], OCCLUSION[name][0])
    for name, made in batches.items():
        for node in NODES:
            chosen = np.array([part['node'] == node for part in made.parts])[made.owner]
            if not chosen.any():
                continue
            count = max((part['copies'] for part in made.parts if part['node'] == node), default=1)
            whole = np.array([part['copies'] == 1 for part in made.parts])[made.owner]
            for copy in range(count):
                mine = chosen if copy == 0 else chosen & ~whole
                used, corners = np.unique(made.corners[mine], return_inverse=True)
                thing = solid(f'{name} {node} {copy}', made.points[used], corners.reshape(-1, 3), made.normals[used], uvs[name][mine])
                thing.matrix_world = pose(node, copy, count)
                thing.data.materials.append(materials[name])
                placed.append((name, node, copy == 0, thing))
    for name, (_, samples) in OCCLUSION.items():
        for node in NODES:
            for target, kind, first, thing in placed:
                if target != name or kind != node or not first:
                    continue
                begun = time.time()
                scene.cycles.samples = samples
                for _, other, _, blocker in placed:
                    blocker.hide_render = other != node and not (node == 'Body' and other in ('Camera', 'Lamp'))
                only(thing)
                bpy.ops.object.bake(type='EMIT', margin=MARGIN, use_clear=False)
                print(f'occlusion {name} {node}: {time.time() - begun:.1f} s')
        images[name].filepath_raw = str(out / f'occlusion-{name}.png')
        images[name].file_format = 'PNG'
        images[name].save()


def plain(finish: str) -> bpy.types.Material:
    held = bpy.data.materials.get(finish)
    if held:
        return held
    colour, metal, rough, coat = LOOKS.get(finish, DARK)
    material = bpy.data.materials.new(finish)
    material.use_nodes = True
    shade = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shade.inputs['Base Color'].default_value = (*colour, 1)
    shade.inputs['Metallic'].default_value = metal
    shade.inputs['Roughness'].default_value = rough
    shade.inputs['Coat Weight'].default_value = coat
    if finish in CLEAR:
        shade.inputs['Base Color'].default_value = (0.35, 0.38, 0.38, 1)
        shade.inputs['Roughness'].default_value = 0.02
        shade.inputs['Alpha'].default_value = 0.3
    return material


def sunlit(scene: bpy.types.Scene) -> None:
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    back = next(node for node in nodes if node.type == 'BACKGROUND')
    if SKY.exists():
        image = bpy.data.images.load(str(SKY))
        level = np.empty(image.size[0] * image.size[1] * 4, dtype=np.float32)
        image.pixels.foreach_get(level)
        level = level.reshape(image.size[1], image.size[0], 4)[..., :3]
        upper = level[image.size[1] // 2:]
        bright = float(np.mean(np.minimum(upper, 8.0)))
        lit = upper.sum(axis=2)
        row, column = np.unravel_index(int(np.argmax(lit)), lit.shape)
        print(f'sky level {bright:.3f}, sun at column {column / image.size[0]:.2f}, {90 * row / upper.shape[0]:.0f} degrees up')
        picture, place, coord = nodes.new('ShaderNodeTexEnvironment'), nodes.new('ShaderNodeMapping'), nodes.new('ShaderNodeTexCoord')
        picture.image = image
        place.inputs['Rotation'].default_value = (0, 0, math.pi - math.tau * (column / image.size[0] - 0.5) - SUN)
        links.new(coord.outputs['Generated'], place.inputs['Vector'])
        links.new(place.outputs['Vector'], picture.inputs['Vector'])
        links.new(picture.outputs['Color'], back.inputs['Color'])
        back.inputs['Strength'].default_value = 0.85 / max(bright, 1e-3)
    scene.world = world
    mesh = bpy.data.meshes.new('ground')
    mesh.from_pydata([(-4000, -4000, -22), (4000, -4000, -22), (4000, 4000, -22), (-4000, 4000, -22)], [], [(0, 1, 2, 3)])
    ground = bpy.data.objects.new('ground', mesh)
    material = bpy.data.materials.new('ground')
    material.use_nodes = True
    shade = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shade.inputs['Base Color'].default_value = (0.17, 0.155, 0.12, 1)
    shade.inputs['Roughness'].default_value = 0.95
    mesh.materials.append(material)
    scene.collection.objects.link(ground)


def shoot(scene: bpy.types.Scene, folder: Path, names: Sequence[str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = RENDER
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 6
    scene.cycles.transparent_max_bounces = 12
    scene.cycles.sample_clamp_indirect = 6
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 93
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError as error:
        print('look stays as it is:', error)
    lens = bpy.data.cameras.new('camera')
    camera = bpy.data.objects.new('camera', lens)
    scene.collection.objects.link(camera)
    scene.camera = camera
    for name in names:
        eye, look, field = VIEWS[name]
        begun = time.time()
        here, there = Vector((eye[0], -eye[2], eye[1])), Vector((look[0], -look[2], look[1]))
        camera.location = here
        camera.rotation_euler = (there - here).to_track_quat('-Z', 'Y').to_euler()
        lens.sensor_fit = 'VERTICAL'
        lens.angle = math.radians(field)
        lens.clip_end = 9000
        scene.render.filepath = str(folder / f'{name}.jpg')
        bpy.ops.render.render(write_still=True)
        print(f'picture {name}: {time.time() - begun:.1f} s')
        sys.stdout.flush()


def make(folder: Path, out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    start(1)
    begun = time.time()
    whole = clean(folder)
    parts = [lighter(part) for part in whole]
    count = [sum(len(part['faces']) * part['copies'] for part in group) for group in (whole, parts)]
    print(f'triangles: {count[0]} from the CAD, {count[1]} kept, {time.time() - begun:.1f} s')
    for part in sorted(parts, key=lambda each: -len(each['faces']) * each['copies'])[:24]:
        print(f"   {len(part['faces']) * part['copies']:6d}  {part['name']} ({part['finish']})")
    groups = {'skin': [part for part in parts if part['finish'] == 'paint'], 'works': [part for part in parts if part['finish'] not in ('paint', *CLEAR)], 'glass': [part for part in parts if part['finish'] in CLEAR]}
    uvs, batches, arrays, listed = {}, {}, {}, {}
    for name, chosen in groups.items():
        made = batch(chosen, False)
        if name != 'glass':
            uvs[name], batches[name] = unwrap(name, batch(chosen, True)), made
            arrays[f'{name}.uv'] = uvs[name].astype(np.float32)
        arrays[f'{name}.v'], arrays[f'{name}.n'] = made.points.astype(np.float32), made.normals.astype(np.float32)
        arrays[f'{name}.t'], arrays[f'{name}.owner'] = made.corners.astype(np.int32), made.owner.astype(np.int32)
        listed[name] = [{key: value for key, value in part.items() if key not in ('v', 'n', 't', 'weld', 'faces')} for part in chosen]
    np.savez(out / 'atlas.npz', **arrays)
    (out / 'atlas.json').write_text(json.dumps(listed))
    sys.stdout.flush()
    bake(parts, uvs, batches, out)


def draft(folder: Path, out: Path, names: Sequence[str]) -> None:
    scene = start(16)
    for part in clean(folder):
        for copy in range(part['copies']):
            thing = solid(part['name'], part['v'], part['t'], part['n'])
            thing.matrix_world = pose(part['node'], copy, part['copies'], 0.35 if part['node'] == 'Rotor' else 0.0)
            thing.data.materials.append(plain(part['finish']))
    sunlit(scene)
    shoot(scene, out, names)


def checked(model: Path) -> None:
    pivots = {'Rotor': SPEC['rotor']['pivot'], 'TailRotor': SPEC['tail']['pivot'], 'Camera': SPEC['camera']['pivot'], 'Lamp': SPEC['lamp']['pivot']}
    for name, pivot in pivots.items():
        found = next((thing for thing in bpy.data.objects if thing.name.split('.')[0] == name), None)
        if found is None:
            print('CHECK missing node', name)
            continue
        at = found.matrix_world.translation
        off = math.dist((at.x, at.z, -at.y), pivot)
        print(f'CHECK {name} pivot is off by {off * 1000:.2f} mm')
    corners = [thing.matrix_world @ Vector(corner) for thing in bpy.data.objects if thing.type == 'MESH' for corner in thing.bound_box]
    low, high = [min(c[i] for c in corners) for i in range(3)], [max(c[i] for c in corners) for i in range(3)]
    print(f'CHECK {model.name}: x {low[0]:.2f} to {high[0]:.2f}, up {low[2]:.2f} to {high[2]:.2f}, ahead {-high[1]:.2f} to {-low[1]:.2f}')


def show(model: Path, out: Path, names: Sequence[str]) -> None:
    scene = start(16)
    bpy.ops.import_scene.gltf(filepath=str(model))
    checked(model)
    sunlit(scene)
    rotor = next((thing for thing in bpy.data.objects if thing.name.split('.')[0] == 'Rotor'), None)
    if rotor:
        rotor.rotation_mode = 'XYZ'
        rotor.rotation_euler = (0, 0, 0.35)
    shoot(scene, out, names)


def main() -> None:
    names = ARGS[3].split(',') if len(ARGS) > 3 else list(VIEWS)
    if MODE == 'make':
        make(Path(ARGS[1]), Path(ARGS[2]))
    elif MODE == 'draft':
        draft(Path(ARGS[1]), Path(ARGS[2]), names)
    elif MODE == 'show':
        show(Path(ARGS[1]), Path(ARGS[2]), names)
    else:
        raise SystemExit('use: blender -b -P blender/helicopter.py -- make|draft|show <in> <out> [views]')


try:
    main()
except Exception:
    traceback.print_exc()
    sys.exit(1)
