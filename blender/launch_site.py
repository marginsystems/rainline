from __future__ import annotations

import json
import sys
import time
from math import log2, radians
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))
from launch_layout import Charts, chart_faces, lay_out
from launch_paint import PAINTS, Graph, booster_card, picture, ship_card

SIDE = 2048
DENSITY = {'bell': 0.55, 'dark': 0.7, 'deck': 0.5, 'soot': 0.4, 'concrete': 0.6, 'galv': 0.75, 'pipe': 0.7, 'lamp': 0.6, 'crane': 0.8, 'house': 0.8}
CREASE = radians(34)
FLOOD = {'watts': 30000.0, 'wide': 7.4, 'tall': 5.0, 'spread': radians(80), 'colour': (1.0, 0.93, 0.82)}
WORK = {'watts': 2600.0, 'colour': (1.0, 0.80, 0.56)}
WASH = {'watts': 15000.0, 'wide': 4.4, 'tall': 3.0, 'spread': radians(118), 'colour': (1.0, 0.92, 0.80)}
WASHES = ((-39.0, 47.0, 26.4, -20.0, 22.0, -2.0), (-38.0, 46.6, 26.4, -2.0, 33.0, 0.0), (39.0, 47.0, 26.4, 4.0, 31.0, 0.0), (38.0, 46.6, 26.4, 24.0, 23.0, -8.0), (-39.0, 53.0, -28.0, -8.0, 27.0, -8.0), (39.6, 53.0, -28.0, 12.0, 30.0, -8.0))
WHITE = {'watts': 900.0, 'colour': (0.92, 0.97, 1.0)}
RED = {'watts': 160.0, 'colour': (1.0, 0.05, 0.02)}
GOAL = 1.25
AMBIENT = {'reach': 34.0, 'night': (0.0042, 0.0058, 0.0092)}
SPREAD = {'draft': {'ao': 24, 'night': 48, 'view': 32, 'mid': 1024}, 'final': {'ao': 28, 'night': 56, 'view': 48, 'mid': 2048}}
RAMP = (26.0, 16.0, 652.0)
VIEWS: list[tuple[str, str, str, tuple[float, float, float], tuple[float, float, float], float]] = [
    ('night-ramp-long', 'night', 'stand', RAMP, (2, 84, 0), 17.0),
    ('night-ramp-game', 'night', 'stand', RAMP, (150, 40, 0), 58.0),
    ('night-base', 'night', 'stand', (96, 46, 176), (0, 40, 0), 34.0),
    ('night-ship', 'night', 'stand', (-46, 104, 92), (4, 119, 0), 32.0),
    ('night-land', 'night', 'land', (60, 34, 190), (0, 52, 0), 34.0),
    ('day-long', 'day', 'stand', (-80, 40, 560), (4, 84, 0), 20.0),
    ('day-base', 'day', 'stand', (-84, 38, 128), (0, 34, 0), 38.0),
    ('day-ship', 'day', 'stand', (36, 128, 84), (2, 118, 0), 34.0),
]
Bakes = dict[str, bpy.types.Image]


def turned(points: np.ndarray) -> np.ndarray:
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], 1)


def at(point: tuple[float, float, float] | list[float]) -> Vector:
    return Vector((point[0], -point[2], point[1]))


class Site:
    def __init__(self, folder: Path, quality: str) -> None:
        self.folder, self.budget = folder, SPREAD[quality]
        self.parts = np.load(folder / 'parts.npz')
        self.plan = json.loads((folder / 'manifest.json').read_text())
        self.scene = bpy.context.scene
        self.objects: dict[str, bpy.types.Object] = {}
        self.copies: list[bpy.types.Object] = []
        self.graphs: dict[str, tuple[Graph, dict[str, object]]] = {}
        self.targets: dict[str, bpy.types.Node] = {}
        self.lights: list[bpy.types.Object] = []
        self.started = time.time()

    def say(self, *words: object) -> None:
        print('LAUNCH', round(time.time() - self.started, 1), *words, flush=True)

    def build(self) -> None:
        cards = {'hull': picture('booster card', booster_card()), 'ship': picture('ship card', ship_card())}
        for finish in self.plan['finishes']:
            material = bpy.data.materials.new(finish)
            graph = Graph(material)
            paint = {'glow': (0.0, 0.0, 0.0), 'power': 0.0, **PAINTS[finish](graph, cards.get(finish))}
            self.graphs[finish] = (graph, paint)
            self.targets[finish] = graph.node('ShaderNodeTexImage')
        for group, names in self.plan['groups'].items():
            charts = [chart_faces(self.parts[f'{k}_points'].astype(float), self.parts[f'{k}_faces'], self.parts[f'{k}_solids']) for k in names]
            weights = [self.weigh(name, chart) for name, chart in zip(names, charts)]
            uvs, density = lay_out(charts, weights, SIDE)
            self.say(group, 'charts', sum(len(c.size) for c in charts), 'pixels per metre', round(density, 2))
            for name, uv in zip(names, uvs):
                self.add(name, uv)
        for name, node in self.plan['nodes'].items():
            obj = self.objects[name]
            if node['parent']:
                obj.parent = self.objects[node['parent']]
            obj.location = at(node['pivot'])
        self.stand()

    def weigh(self, name: str, chart: Charts) -> np.ndarray:
        look = np.zeros(len(chart.size), int)
        look[chart.owner] = self.parts[f'{name}_looks']
        return np.array([DENSITY.get(self.plan['finishes'][i], 1.0) for i in look])

    def add(self, name: str, uv: np.ndarray) -> None:
        mesh = bpy.data.meshes.new(name)
        faces, looks = self.parts[f'{name}_faces'], self.parts[f'{name}_looks']
        mesh.from_pydata(turned(self.parts[f'{name}_points']).tolist(), [], faces.tolist())
        used = np.unique(looks)
        for look in used:
            mesh.materials.append(bpy.data.materials[self.plan['finishes'][look]])
        mesh.polygons.foreach_set('material_index', np.searchsorted(used, looks).astype(np.int32))
        mesh.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
        layer = mesh.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', uv.astype(np.float32).ravel())
        mesh.update()
        mesh.set_sharp_from_angle(angle=CREASE)
        obj = bpy.data.objects.new(name, mesh)
        self.scene.collection.objects.link(obj)
        self.objects[name] = obj

    def leg_place(self, degrees: float, opened: float) -> Matrix:
        node = self.plan['nodes']['leg']
        way = Matrix.Rotation(radians(degrees), 4, 'Z')
        return way @ Matrix.Translation(at(node['pivot'])) @ Matrix.Rotation(opened, 4, 'Y')

    def stand(self) -> None:
        turns = self.plan['nodes']['leg']['turns']
        front = turns[-1]
        self.objects['leg'].matrix_local = self.leg_place(front, 0.0)
        for degrees in turns[:-1]:
            copy = bpy.data.objects.new(f'leg {degrees}', self.objects['leg'].data)
            self.scene.collection.objects.link(copy)
            copy.parent = self.objects['booster']
            copy.matrix_local = self.leg_place(degrees, 0.0)
            copy['turn'] = degrees
            self.copies.append(copy)
        self.objects['leg']['turn'] = front

    def pose(self, name: str) -> None:
        landed = name == 'land'
        self.objects['ship'].hide_render = landed
        for obj in (self.objects['leg'], *self.copies):
            obj.matrix_local = self.leg_place(obj['turn'], -self.plan['nodes']['leg']['open'] if landed else 0.0)
        for arm in ('arms', 'walkway'):
            self.objects[arm].rotation_euler = (0, 0, self.plan['nodes'][arm]['open'] if landed else 0.0)
        bpy.context.view_layer.update()

    def wire(self, mode: str) -> None:
        for finish, (graph, paint) in self.graphs.items():
            output = graph.node('ShaderNodeOutputMaterial')
            for node in [n for n in graph.tree.nodes if n.type in ('OUTPUT_MATERIAL', 'BSDF_PRINCIPLED', 'EMISSION', 'BUMP') and n != output]:
                graph.tree.nodes.remove(node)
            if mode in ('colour', 'orm'):
                emit = graph.node('ShaderNodeEmission')
                graph.set(emit.inputs['Color'], paint['colour'] if mode == 'colour' else graph.join(1.0, paint['rough'], paint['metal']))
                emit.inputs['Strength'].default_value = 1.0
                graph.set(output.inputs['Surface'], emit.outputs[0])
                continue
            shade = graph.node('ShaderNodeBsdfPrincipled')
            graph.set(shade.inputs['Base Color'], paint['colour'])
            graph.set(shade.inputs['Roughness'], paint['rough'])
            graph.set(shade.inputs['Metallic'], paint['metal'] if mode == 'view' else 0.0)
            graph.set(shade.inputs['Emission Color'], paint['glow'])
            shade.inputs['Emission Strength'].default_value = paint['power']
            if mode == 'view' and paint['bump']:
                bump = graph.node('ShaderNodeBump')
                bump.inputs['Strength'].default_value = 0.5
                bump.inputs['Distance'].default_value = paint['bump']
                graph.set(bump.inputs['Height'], paint['height'])
                graph.set(shade.inputs['Normal'], bump.outputs[0])
            graph.set(output.inputs['Surface'], shade.outputs[0])

    def light(self) -> None:
        kinds = self.plan['lampKinds']
        settings = {'work': WORK, 'white': WHITE, 'red': RED}
        for index, (kind, x, y, z, ax, ay, az, size) in enumerate(self.plan['lamps']):
            name = kinds[int(kind)]
            if name == 'flood':
                data = bpy.data.lights.new(f'flood {index}', 'AREA')
                data.shape, data.size, data.size_y = 'RECTANGLE', FLOOD['wide'], FLOOD['tall']
                data.spread, data.energy, data.color = FLOOD['spread'], FLOOD['watts'], FLOOD['colour']
            else:
                data = bpy.data.lights.new(f'{name} {index}', 'POINT')
                data.energy, data.color, data.shadow_soft_size = settings[name]['watts'] * size, settings[name]['colour'], 0.25
            obj = bpy.data.objects.new(data.name, data)
            obj.location = at((x, y, z))
            if name == 'flood':
                obj.rotation_euler = at((ax, ay, az)).to_track_quat('-Z', 'Y').to_euler()
            self.scene.collection.objects.link(obj)
            self.lights.append(obj)
        for index, (x, y, z, *aim) in enumerate(WASHES):
            data = bpy.data.lights.new(f'wash {index}', 'AREA')
            data.shape, data.size, data.size_y = 'RECTANGLE', WASH['wide'], WASH['tall']
            data.spread, data.energy, data.color = WASH['spread'], WASH['watts'], WASH['colour']
            obj = bpy.data.objects.new(data.name, data)
            obj.location = at((x, y, z))
            obj.rotation_euler = (at(aim) - at((x, y, z))).to_track_quat('-Z', 'Y').to_euler()
            self.scene.collection.objects.link(obj)
            self.lights.append(obj)

    def setup(self) -> None:
        scene = self.scene
        scene.render.engine = 'CYCLES'
        scene.cycles.device = 'CPU'
        scene.cycles.use_denoising = False
        scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.glossy_bounces = 4, 3, 3
        scene.cycles.sample_clamp_indirect = 6.0
        scene.cycles.use_adaptive_sampling = True
        scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
        scene.world = bpy.data.worlds.new('air')
        scene.world.use_nodes = True
        scene.world.light_settings.distance = AMBIENT['reach']

    def sky(self, name: str) -> None:
        tree = self.scene.world.node_tree
        tree.nodes.clear()
        output, back = tree.nodes.new('ShaderNodeOutputWorld'), tree.nodes.new('ShaderNodeBackground')
        tree.links.new(back.outputs[0], output.inputs[0])
        back.inputs[0].default_value = (*AMBIENT['night'], 1.0)
        back.inputs[1].default_value = 1.0
        shot = Path('/tmp/sky.hdr')
        if name == 'day' and shot.exists():
            image, coordinate, turn = tree.nodes.new('ShaderNodeTexEnvironment'), tree.nodes.new('ShaderNodeTexCoord'), tree.nodes.new('ShaderNodeMapping')
            image.image = bpy.data.images.load(str(shot))
            turn.inputs['Rotation'].default_value[2] = radians(120)
            tree.links.new(coordinate.outputs['Generated'], turn.inputs[0])
            tree.links.new(turn.outputs[0], image.inputs[0])
            tree.links.new(image.outputs[0], back.inputs[0])
        for obj in self.lights:
            obj.hide_render = name == 'day'
        sun = bpy.data.objects.get('sun')
        if sun is None:
            data = bpy.data.lights.new('sun', 'SUN')
            data.angle, data.energy, data.color = radians(0.6), 3.6, (1.0, 0.86, 0.70)
            sun = bpy.data.objects.new('sun', data)
            sun.rotation_euler = at((-0.62, 0.42, 0.66)).to_track_quat('Z', 'Y').to_euler()
            self.scene.collection.objects.link(sun)
        sun.hide_render = name != 'day'

    def bake(self, group: str, kind: str, side: int, samples: int) -> np.ndarray:
        scene = self.scene
        image = bpy.data.images.new(f'{group} {kind}', side, side, alpha=True, float_buffer=True)
        image.colorspace_settings.name = 'Non-Color'
        for finish, node in self.targets.items():
            node.image = image
            self.graphs[finish][0].tree.nodes.active = node
        bpy.ops.object.select_all(action='DESELECT')
        for name in self.plan['groups'][group]:
            self.objects[name].select_set(True)
            bpy.context.view_layer.objects.active = self.objects[name]
        scene.cycles.samples = samples
        call = {'type': 'AO'} if kind == 'ao' else {'type': 'COMBINED', 'pass_filter': {'DIRECT', 'INDIRECT', 'DIFFUSE', 'EMIT'}} if kind == 'night' else {'type': 'EMIT'}
        bpy.ops.object.bake(**call, margin=0, use_clear=False)
        pixels = np.empty(side * side * 4, np.float32)
        image.pixels.foreach_get(pixels)
        bpy.data.images.remove(image)
        found = pixels.reshape(side, side, 4)[::-1, :, :3].astype(np.float16)
        np.save(self.folder / f'{group}-{kind}.npy', found)
        self.say('baked', group, kind, side, 'mean', round(float(found.astype(np.float32).mean()), 4))
        return found

    def bakes(self) -> float:
        bright = 1.0
        self.wire('colour')
        for group in self.plan['groups']:
            self.bake(group, 'colour', SIDE, 4)
        self.wire('orm')
        for group in self.plan['groups']:
            self.bake(group, 'orm', SIDE, 1)
        self.wire('night')
        self.sky('night')
        for group in self.plan['groups']:
            self.bake(group, 'ao', self.budget['mid'], self.budget['ao'])
            night = self.bake(group, 'night', self.budget['mid'], self.budget['night']).astype(np.float32)
            if group == 'stack':
                shown = night.max(-1)
                bright = float(np.percentile(shown[shown > 0.02], 90))
        (self.folder / 'bright.json').write_text(json.dumps({'bright': bright, 'goal': GOAL}))
        self.say('floodlit white', round(bright, 3))
        return bright

    def export(self) -> None:
        bpy.ops.object.select_all(action='DESELECT')
        self.objects['site']['lamps'] = [float(v) for row in self.plan['lamps'] for v in row]
        for name in self.plan['nodes']:
            if 'turn' in self.objects[name]:
                self.objects[name].matrix_local = Matrix.Translation(at(self.plan['nodes'][name]['pivot']))
                del self.objects[name]['turn']
            self.objects[name].select_set(True)
        bpy.ops.export_scene.gltf(filepath=str(self.folder / 'launch.glb'), export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE', export_normals=True, export_texcoords=True, export_extras=True, export_animations=False)
        self.objects['leg']['turn'] = self.plan['nodes']['leg']['turns'][-1]
        self.say('model', (self.folder / 'launch.glb').stat().st_size)

    def glow(self, shown: bool) -> None:
        for graph, paint in self.graphs.values():
            for node in graph.tree.nodes:
                if node.type == 'BSDF_PRINCIPLED':
                    node.inputs['Emission Strength'].default_value = paint['power'] if shown else 0.0

    def water(self) -> None:
        bpy.ops.mesh.primitive_plane_add(size=6000)
        sea = bpy.context.active_object
        material = bpy.data.materials.new('sea')
        graph = Graph(material)
        shade, output, bump = graph.node('ShaderNodeBsdfPrincipled'), graph.node('ShaderNodeOutputMaterial'), graph.node('ShaderNodeBump')
        graph.set(shade.inputs['Base Color'], (0.006, 0.014, 0.018))
        shade.inputs['Roughness'].default_value = 0.12
        bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = 0.4, 0.6
        graph.set(bump.inputs['Height'], graph.noise((0.16, 0.07, 1.0), 6.0))
        graph.set(shade.inputs['Normal'], bump.outputs[0])
        graph.set(output.inputs['Surface'], shade.outputs[0])
        sea.data.materials.append(material)

    def views(self, bright: float, names: set[str]) -> None:
        scene = self.scene
        self.wire('view')
        self.water()
        camera = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
        scene.collection.objects.link(camera)
        scene.camera = camera
        camera.data.clip_end, camera.data.sensor_fit = 5000, 'VERTICAL'
        scene.cycles.samples = self.budget['view']
        scene.cycles.use_denoising = True
        scene.cycles.denoiser = 'OPENIMAGEDENOISE'
        scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = 1280, 720, 100
        scene.render.image_settings.file_format, scene.render.image_settings.quality = 'JPEG', 92
        scene.view_settings.view_transform = 'AgX'
        for name, sky, pose, eye, look, lens in VIEWS:
            if names and name not in names:
                continue
            self.sky(sky)
            self.glow(sky == 'night')
            self.pose(pose)
            scene.view_settings.exposure = log2(0.95 / bright) if sky == 'night' else 0.0
            camera.location = at(eye)
            camera.rotation_euler = (at(look) - at(eye)).to_track_quat('-Z', 'Y').to_euler()
            camera.data.angle_y = radians(lens)
            scene.render.filepath = str(self.folder / f'{name}.jpg')
            bpy.ops.render.render(write_still=True)
            self.say('view', name)


def main() -> None:
    folder, quality, *names = sys.argv[sys.argv.index('--') + 1:]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    site = Site(Path(folder), quality)
    site.setup()
    site.build()
    site.light()
    bright = site.bakes()
    site.export()
    site.views(bright, set(names))


main()
