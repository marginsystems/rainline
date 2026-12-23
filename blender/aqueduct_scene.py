from __future__ import annotations

import json
import math
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from numpy.typing import NDArray

sys.path.insert(0, str(Path(__file__).resolve().parent))

from aqueduct_plan import LOOSE_AT, LOOSE_SIZES, LOOSE_STEP, Field, load_ground

HERE = Path(__file__).resolve().parent
SHEET = 2048
PAD = 2
SKY_REACH = 16.0
SKY_SAMPLES = 72
VIEW_SAMPLES = 48
SUN_WAY = (0.415, -0.809, 0.401)
SUN = {'strength': 5.0, 'colour': (1.0, 0.83, 0.66), 'wide': 0.009}
SKY = {'strength': 0.75, 'most': 5.0}
EYE = 2.05
VIEWS: tuple[tuple[str, tuple[float, float, float], tuple[float, float, float], float], ...] = (
    ('1-crest', (-1.5, -138.0, EYE), (0.0, 0.0, 7.0), 30.0),
    ('2-dip', (-1.5, -58.0, EYE), (0.0, 0.0, 9.5), 24.0),
    ('3-near', (-2.0, -25.0, EYE), (1.0, 4.0, 9.0), 20.0),
    ('4-under', (-3.0, -7.0, EYE), (-9.0, 4.0, 11.0), 17.0),
    ('5-pier', (8.8, -9.0, EYE), (15.4, -2.6, 2.6), 30.0),
    ('6-back', (-2.5, 34.0, EYE), (1.0, 0.0, 9.0), 24.0),
    ('7-bay', (58.0, -42.0, -6.0), (8.0, 0.0, 5.0), 30.0),
    ('8-upper', (-3.0, -46.0, EYE), (-8.0, 0.0, 20.5), 70.0),
)


def fresh_scene() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.seed = 5
    world = bpy.data.worlds.new('air')
    world.use_nodes = True
    scene.world = world
    return scene


def mesh_from(name: str, place: Field, faces: NDArray[np.int64], way: Field | None = None, uv: Field | None = None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(place.tolist(), [], faces.tolist())
    if uv is not None:
        layer = mesh.uv_layers.new(name='uv')
        layer.data.foreach_set('uv', uv[faces.ravel()].astype(np.float32).ravel())
    if way is not None:
        mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
        mesh.normals_split_custom_set_from_vertices(way.tolist())
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def pieces(work: Path, names: tuple[str, ...]) -> dict[str, bpy.types.Object]:
    with np.load(work / 'shape.npz') as shape:
        return {name: mesh_from(name, shape[f'{name}-place'], shape[f'{name}-faces'], shape[f'{name}-way'], shape[f'{name}-uv']) for name in names}


def grid_faces(rows: int, cols: int) -> NDArray[np.int64]:
    r, c = np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing='ij')
    at = (r * cols + c).ravel()
    return np.stack([at, at + 1, at + cols + 1, at + cols], -1)


def lay_ground() -> tuple[bpy.types.Object, bpy.types.Object]:
    ground = load_ground(HERE / 'aqueduct_ground.json')
    xs = np.concatenate([np.arange(-84.0, -14.6, 1.0), [-14.6, -13.9, -12.62], np.arange(12.62, 44.0, 0.9)])
    ys = np.arange(-140.0, 84.0, 1.5)
    x, y = np.meshgrid(xs, ys)
    drift = np.interp(y, ground.road[:, 0], ground.road[:, 1]) - np.interp(np.clip(y, -43.0, 43.0), ground.road[:, 0], ground.road[:, 1])
    z = ground.height(x, np.clip(y, -43.0, 43.0)) + drift
    bumps = 0.28 * np.sin(x * 1.3 + np.sin(y * 0.8)) * np.sin(y * 1.1 + 0.6 * x) + 0.12 * np.sin(x * 3.1 + y * 2.2)
    z = z + bumps * np.clip((np.abs(x) - 13.4) / 2.0, 0.0, 1.0)
    faces = grid_faces(len(ys), len(xs))
    over_road = np.abs(x.ravel()[faces]).max(1) < 12.7
    land = mesh_from('land', np.stack([x, y, z], -1).reshape(-1, 3), faces[~over_road])
    land.data.polygons.foreach_set('use_smooth', np.ones(len(land.data.polygons), bool))
    along = np.arange(-160.0, 84.0, 2.0)
    lift = np.interp(along, ground.road[:, 0], ground.road[:, 1])
    road = np.stack([np.stack([np.full(len(along), side), along, lift], -1) for side in (-12.62, 12.62)], 1).reshape(-1, 3)
    return land, mesh_from('road', road, grid_faces(len(along), 2))


def light(work: Path) -> None:
    begun = time.time()
    scene = fresh_scene()
    things = pieces(work, ('near', 'rubble', 'loose'))
    twin = bpy.data.objects.new('twin', things['near'].data)
    twin.scale = (1.0, -1.0, 1.0)
    scene.collection.objects.link(twin)
    lay_ground()
    bed = np.array([(LOOSE_AT - 8.0, -8.0, 0.0), (LOOSE_AT + LOOSE_STEP * len(LOOSE_SIZES) + 4.0, -8.0, 0.0), (LOOSE_AT + LOOSE_STEP * len(LOOSE_SIZES) + 4.0, 8.0, 0.0), (LOOSE_AT - 8.0, 8.0, 0.0)])
    mesh_from('bed', bed, np.array([(0, 1, 2, 3)]))
    sheet = bpy.data.images.new('sky', SHEET, SHEET, alpha=False, float_buffer=True, is_data=True)
    material = bpy.data.materials.new('sky')
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output, glow, sky, target = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeEmission'), nodes.new('ShaderNodeAmbientOcclusion'), nodes.new('ShaderNodeTexImage')
    sky.samples = 1
    sky.inputs['Distance'].default_value = SKY_REACH
    target.image = sheet
    nodes.active = target
    links.new(sky.outputs['AO'], glow.inputs['Color'])
    links.new(glow.outputs[0], output.inputs['Surface'])
    scene.cycles.samples = SKY_SAMPLES
    scene.cycles.use_denoising = False
    scene.render.bake.margin = PAD
    for at, name in enumerate(('near', 'loose')):
        thing = things[name]
        thing.data.materials.append(material)
        bpy.ops.object.select_all(action='DESELECT')
        thing.select_set(True)
        bpy.context.view_layer.objects.active = thing
        bpy.ops.object.bake(type='EMIT', margin=PAD, use_clear=at == 0)
    flat = np.empty(SHEET * SHEET * 4, np.float32)
    sheet.pixels.foreach_get(flat)
    values = flat.reshape(SHEET, SHEET, 4)[..., 0]
    np.save(work / 'sky.npy', values)
    print(json.dumps({'sky mean': round(float(values.mean()), 3), 'seconds': round(time.time() - begun)}), flush=True)


@dataclass
class Shader:
    material: bpy.types.Material

    def __post_init__(self) -> None:
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.skin = next(node for node in self.tree.nodes if node.type == 'BSDF_PRINCIPLED')

    def add(self, kind: str) -> bpy.types.Node:
        return self.tree.nodes.new(kind)

    def link(self, start: bpy.types.NodeSocket, end: bpy.types.NodeSocket) -> None:
        self.tree.links.new(start, end)


def plain(name: str, colour: tuple[float, float, float], rough: float) -> Shader:
    shader = Shader(bpy.data.materials.new(name))
    shader.skin.inputs['Base Color'].default_value = (*colour, 1.0)
    shader.skin.inputs['Roughness'].default_value = rough
    return shader


def mottled(name: str, first: tuple[float, float, float], second: tuple[float, float, float], size: float, rough: float) -> Shader:
    shader = plain(name, first, rough)
    noise, blend, place, bump = shader.add('ShaderNodeTexNoise'), shader.add('ShaderNodeValToRGB'), shader.add('ShaderNodeNewGeometry'), shader.add('ShaderNodeBump')
    noise.inputs['Scale'].default_value = size
    noise.inputs['Detail'].default_value = 9.0
    blend.color_ramp.elements[0].position, blend.color_ramp.elements[1].position = 0.38, 0.64
    blend.color_ramp.elements[0].color, blend.color_ramp.elements[1].color = (*first, 1.0), (*second, 1.0)
    bump.inputs['Strength'].default_value = 0.7
    shader.link(place.outputs['Position'], noise.inputs['Vector'])
    shader.link(noise.outputs[0], blend.inputs[0])
    shader.link(blend.outputs[0], shader.skin.inputs['Base Color'])
    shader.link(noise.outputs[0], bump.inputs['Height'])
    shader.link(bump.outputs[0], shader.skin.inputs['Normal'])
    return shader


def stone_shader(pictures: Path, grain: float) -> Shader:
    shader = Shader(bpy.data.materials.new('stone'))

    def picture(name: str, colour: bool, scaled: bool) -> bpy.types.Node:
        node = shader.add('ShaderNodeTexImage')
        node.image = bpy.data.images.load(str(pictures / f'{name}.webp'))
        node.image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
        if scaled:
            uv, scale = shader.add('ShaderNodeUVMap'), shader.add('ShaderNodeVectorMath')
            uv.uv_map = 'uv'
            scale.operation = 'SCALE'
            scale.inputs['Scale'].default_value = grain
            shader.link(uv.outputs[0], scale.inputs[0])
            shader.link(scale.outputs[0], node.inputs[0])
        return node

    colour, normal, surface = picture('stone-colour', True, False), picture('stone-normal', False, False), picture('stone-surface', False, False)
    fine_colour, fine_normal = picture('detail-colour', False, True), picture('detail-normal', False, True)
    double, tint, sum_, less, bend, split = shader.add('ShaderNodeVectorMath'), shader.add('ShaderNodeVectorMath'), shader.add('ShaderNodeVectorMath'), shader.add('ShaderNodeVectorMath'), shader.add('ShaderNodeNormalMap'), shader.add('ShaderNodeSeparateColor')
    double.operation, tint.operation, sum_.operation, less.operation = 'SCALE', 'MULTIPLY', 'ADD', 'SUBTRACT'
    double.inputs['Scale'].default_value = 2.0
    less.inputs[1].default_value = (0.5, 0.5, 1.0)
    bend.uv_map = 'uv'
    shader.link(fine_colour.outputs[0], double.inputs[0])
    shader.link(colour.outputs[0], tint.inputs[0])
    shader.link(double.outputs[0], tint.inputs[1])
    shader.link(tint.outputs[0], shader.skin.inputs['Base Color'])
    shader.link(normal.outputs[0], sum_.inputs[0])
    shader.link(fine_normal.outputs[0], sum_.inputs[1])
    shader.link(sum_.outputs[0], less.inputs[0])
    shader.link(less.outputs[0], bend.inputs['Color'])
    shader.link(bend.outputs[0], shader.skin.inputs['Normal'])
    shader.link(surface.outputs[0], split.inputs[0])
    shader.link(split.outputs[1], shader.skin.inputs['Roughness'])
    return shader


def lit_sky(scene: bpy.types.Scene, file: Path) -> None:
    nodes, links = scene.world.node_tree.nodes, scene.world.node_tree.links
    back = next(node for node in nodes if node.type == 'BACKGROUND')
    image = bpy.data.images.load(str(file))
    wide, high = image.size
    flat = np.empty(wide * high * image.channels, np.float32)
    image.pixels.foreach_get(flat)
    bright = flat.reshape(high, wide, image.channels)[..., :3].sum(-1)
    column = int(np.argmax(bright)) % wide
    place = (column + 0.5) / wide
    picture, turn, coordinate, most = nodes.new('ShaderNodeTexEnvironment'), nodes.new('ShaderNodeMapping'), nodes.new('ShaderNodeTexCoord'), nodes.new('ShaderNodeVectorMath')
    picture.image = image
    away = (0.5 - place) * math.tau
    wanted = math.atan2(SUN_WAY[1], SUN_WAY[0])
    turn.inputs['Rotation'].default_value = (0.0, 0.0, away - wanted)
    most.operation = 'MINIMUM'
    most.inputs[1].default_value = (SKY['most'],) * 3
    links.new(coordinate.outputs['Generated'], turn.inputs['Vector'])
    links.new(turn.outputs[0], picture.inputs[0])
    links.new(picture.outputs[0], most.inputs[0])
    links.new(most.outputs[0], back.inputs['Color'])
    back.inputs['Strength'].default_value = SKY['strength']
    sun = bpy.data.lights.new('sun', 'SUN')
    sun.energy, sun.color, sun.angle = SUN['strength'], SUN['colour'], SUN['wide']
    lamp = bpy.data.objects.new('sun', sun)
    lamp.rotation_euler = Vector(SUN_WAY).to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(lamp)


def dressing() -> None:
    ground = load_ground(HERE / 'aqueduct_ground.json')
    along = np.arange(-160.0, 60.0, 2.0)
    lift = np.interp(along, ground.road[:, 0], ground.road[:, 1])
    for side in (-1.0, 1.0):
        rows = [np.stack([np.full(len(along), side * at), along, lift + tall], -1) for at, tall in ((12.4, 0.0), (12.4, 0.98), (12.8, 0.98), (12.8, -1.2))]
        wall = mesh_from('parapet', np.stack(rows, 1).reshape(-1, 3), grid_faces(len(along), 4))
        wall.data.materials.append(mottled('stucco', (0.52, 0.43, 0.32), (0.62, 0.54, 0.42), 1.4, 0.9).material)
    line = [np.stack([np.full(len(along), at), along, lift + 0.012], -1) for at in (-0.08, 0.08)]
    paint = mesh_from('line', np.stack(line, 1).reshape(-1, 3), grid_faces(len(along), 2))
    paint.data.materials.append(plain('paint', (0.62, 0.56, 0.42), 0.7).material)
    sea = np.array([(-400.0, -900.0, ground.sea), (900.0, -900.0, ground.sea), (900.0, 900.0, ground.sea), (-400.0, 900.0, ground.sea)])
    water = mottled('water', (0.012, 0.05, 0.06), (0.02, 0.07, 0.08), 0.5, 0.12)
    mesh_from('sea', sea, np.array([(0, 1, 2, 3)])).data.materials.append(water.material)


def views(work: Path, pictures: Path, shown: Path) -> None:
    scene = fresh_scene()
    shown.mkdir(parents=True, exist_ok=True)
    grain = float(json.loads((pictures / 'aqueduct.json').read_text())['grain'])
    stone = stone_shader(pictures, grain)
    things = pieces(work, ('near', 'rubble'))
    for thing in things.values():
        thing.data.materials.append(stone.material)
    twin = bpy.data.objects.new('twin', things['near'].data)
    twin.scale = (1.0, -1.0, 1.0)
    scene.collection.objects.link(twin)
    land, road = lay_ground()
    land.data.materials.append(mottled('land', (0.2, 0.135, 0.078), (0.125, 0.12, 0.052), 0.34, 0.95).material)
    road.data.materials.append(mottled('tar', (0.052, 0.05, 0.048), (0.082, 0.078, 0.073), 1.2, 0.82).material)
    dressing()
    lit_sky(scene, Path('/tmp/sky.hdr'))
    camera = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    camera.data.clip_end = 3000.0
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.cycles.samples = VIEW_SAMPLES
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
    scene.cycles.max_bounces = 5
    scene.render.resolution_x, scene.render.resolution_y = 1280, 720
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 93
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    ground = load_ground(HERE / 'aqueduct_ground.json')
    for name, eye, target, lens in VIEWS:
        begun = time.time()
        lift = float(np.interp(eye[1], ground.road[:, 0], ground.road[:, 1])) if abs(eye[0]) < 13.0 else 0.0
        camera.location = (eye[0], eye[1], eye[2] + lift)
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.lens = lens
        scene.render.filepath = str(shown / f'{name}.jpg')
        bpy.ops.render.render(write_still=True)
        print(f'view {name} {time.time() - begun:.0f} s', flush=True)


if __name__ == '__main__':
    step, *rest = sys.argv[sys.argv.index('--') + 1:]
    if step == 'light':
        light(Path(rest[0]))
    elif step == 'views':
        views(Path(rest[0]), Path(rest[1]), Path(rest[2]))
