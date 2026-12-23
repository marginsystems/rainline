from __future__ import annotations
import sys
from collections.abc import Sequence
from math import cos, pi, radians, sin
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, str(Path(__file__).resolve().parent))
from ostro_car import car_of, seated
from ostro_kit import Mesh, Skin, compact, read_glb, refined, unit, write_glb
from ostro_wheels import WHEELS

ARGS = sys.argv[sys.argv.index('--') + 1:]
DONOR, OUT, STRADA = Path(ARGS[0]) / 'goblin.glb', Path(ARGS[1]), Path(ARGS[2])
WANTED = ARGS[3].split(',') if len(ARGS) > 3 else []
FINER = {'Paint': dict(step=.075, least=.034, more=.20), 'Accent': dict(step=.11, least=.05, more=.14), 'Undertray': dict(step=.10, least=.05, more=.30), 'Shell': dict(step=.16, least=.05, more=.08)}
ROUND = .55
SHADE = dict(rays=56, reach=.46, lift=.0025, floor=.05, bend=1.5, ground=(1.05, 2.35))
BURIED = dict(dark=.32, far=20)
LAMPS = ('TailCore', 'Taillight', 'BrakeLens', 'Headlight', 'Optic', 'Glass', 'ReverseLight')
LOOKS: dict[str, dict] = {
    'Paint': dict(colour=(.0030, .0780, .0190), metal=.58, rough=.22, coat=1), 'Accent': dict(colour=(.028, .033, .045), metal=.6, rough=.26, coat=.4),
    'Glass': dict(colour=(.018, .038, .054), metal=.46, rough=.09, coat=1, alpha=.72), 'Optic': dict(colour=(.10, .13, .16), metal=.26, rough=.085, coat=.9, alpha=.18),
    'Trim': dict(colour=(.009, .011, .015), metal=.25, rough=.39), 'Graphite': dict(colour=(.052, .068, .078), metal=.57, rough=.37), 'Bumper': dict(colour=(.0135, .0145, .017), metal=0, rough=.36, coat=.6),
    'Shell': dict(colour=(.012, .013, .016), metal=.1, rough=.2, coat=1), 'Mesh': dict(colour=(.018, .021, .023), metal=.55, rough=.37), 'Chrome': dict(colour=(.52, .47, .41), metal=.96, rough=.21),
    'PanelGap': dict(colour=(.002, .003, .004), metal=.03, rough=.49), 'Undertray': dict(colour=(.024, .025, .028), metal=0, rough=.34, coat=.6), 'LampHousing': dict(colour=(.010, .008, .010), metal=.2, rough=.24, coat=1),
    'Headlight': dict(colour=(.8, .94, 1), metal=.1, rough=.2, glow=(1, .96, .88), power=2.2), 'Taillight': dict(colour=(1, .006, .002), metal=.1, rough=.2, coat=.9, glow=(1, .009, .003), power=.2),
    'TailCore': dict(colour=(1, .03, .012), metal=0, rough=.3, glow=(1, .03, .012), power=2.1), 'BrakeLens': dict(colour=(.75, .005, .002), metal=.1, rough=.2, coat=.8, glow=(1, .009, .003), power=0),
    'TipHousing': dict(colour=(.20, .205, .215), metal=.85, rough=.4, coat=.15), 'TipMetal': dict(colour=(.62, .57, .52), metal=.95, rough=.30), 'Soot': dict(colour=(.006, .006, .0065), metal=0, rough=.85),
    'Titanium': dict(colour=(.63, .66, .68), metal=.74, rough=.3), 'BrakeRotor': dict(colour=(.22, .22, .21), metal=.88, rough=.46), 'Rim': dict(colour=(.235, .135, .062), metal=.92, rough=.33), 'Tyre': dict(colour=(.019, .021, .024), metal=.02, rough=.68),
    'Caliper': dict(colour=(.55, .25, .018), metal=.4, rough=.30, coat=.6),
}
BESIDE_LOOKS: dict[str, dict] = {
    'StradaPaint': dict(colour=(.83, .896, .94), metal=.31, rough=.21, coat=.94), 'EngineGlass': dict(colour=(.21, .32, .39), metal=.22, rough=.09, coat=.85, alpha=.22), 'Slat': dict(colour=(.17, .178, .19), metal=.5, rough=.36, coat=.6),
    'Badge': dict(colour=(.74, .75, .77), metal=.9, rough=.26), 'Brass': dict(colour=(.72, .40, .08), metal=.74, rough=.31), 'Ceramic': dict(colour=(.025, .15, .18), metal=.42, rough=.24, coat=.5), 'ReverseLight': dict(colour=(.6, .71, .78), metal=.24, rough=.18, coat=.4),
}
VIEWS: dict[str, tuple] = {
    'rear': ((0, 1.30, -8.2), (0, .56, -1.2), 50), 'rear34': ((3.3, 1.35, -5.9), (.05, .50, -.75), 46), 'side': ((-8.6, 1.05, 0), (0, .56, .02), 55), 'front34': ((-3.5, 1.25, 5.8), (0, .47, .70), 46),
    'lamp': ((1.10, 1.02, -3.25), (.63, .66, -1.95), 60), 'tail': ((.62, .52, -3.75), (.02, .36, -2.1), 50), 'wheel': ((-2.75, .72, -2.15), (-.98, .37, -1.30), 60), 'pair': ((0, 1.5, -9.4), (0, .52, -1.2), 46), 'night': ((.9, 1.25, -7.0), (0, .55, -1.4), 46),
    'high': ((-3.6, 3.4, -5.4), (0, .5, -.4), 46), 'shade': ((3.0, 1.5, -5.4), (.05, .45, -.75), 46), 'under': ((1.4, .34, -5.2), (0, .36, -1.6), 50),
}
SUN = dict(energy=3.2, angle=.6, turn=(48, 0, -140))
SKY, NIGHT = 1.3, .035
POSTS = dict(at=[(-4.6, 7, -8.5), (4.8, 7, -2.5), (-4.6, 7, 4)], energy=150, colour=(1, .80, .56), size=.6)
BESIDE = 1.32
SIZE, SAMPLES = (1280, 720), 48


class Shade:
    def __init__(self, meshes: Sequence[Mesh]) -> None:
        points, faces, start = [], [], 0
        for spots, _, tris in meshes:
            points += [Vector(spot) for spot in spots.tolist()]
            faces += (tris + start).tolist()
            start += len(spots)
        golden = pi * (3 - 5 ** .5)
        self.fan = [(((i + .5) / SHADE['rays']) ** .5, i * golden) for i in range(SHADE['rays'])]
        self.world, self.seen, self.floor = BVHTree.FromPolygons(points, faces), {}, len(faces) - 2

    def one(self, point: np.ndarray, normal: np.ndarray) -> float:
        key = (*np.round(point, 4), *np.round(normal, 1))
        if key not in self.seen:
            way = Vector(normal).normalized()
            side = way.cross(Vector((0, 1, 0)) if abs(way.y) < .9 else Vector((1, 0, 0))).normalized()
            other, start, open_share = way.cross(side), Vector(point) + way * SHADE['lift'], 0.
            for radius, turn in self.fan:
                ray = side * (radius * cos(turn)) + other * (radius * sin(turn)) + way * (1 - radius * radius) ** .5
                gap = self.world.ray_cast(start, ray, SHADE['reach'])[3]
                open_share += 1 if gap is None else min(1, gap / SHADE['reach']) ** SHADE['bend']
            self.seen[key] = max(SHADE['floor'], open_share / SHADE['rays'])
        return self.seen[key]

    def of(self, points: np.ndarray, normals: np.ndarray) -> np.ndarray:
        return np.array([self.one(point, normal) for point, normal in zip(points, normals)])

    def finer(self, mesh: Mesh, step: float, least: float, more: float) -> Mesh:
        limit = len(mesh[2]) * (1 + more)

        def wanted(now: Mesh, ends: np.ndarray) -> np.ndarray:
            points, normals, tris = now
            span = np.linalg.norm(points[ends[:, 0]] - points[ends[:, 1]], axis=1)
            long = span > least
            a, b = ends[long].T
            middle = self.of((points[a] + points[b]) / 2, unit(normals[a] + normals[b]))
            off = np.zeros(len(ends))
            off[long] = np.abs(middle - (self.of(points[a], normals[a]) + self.of(points[b], normals[b])) / 2)
            worth, room = np.where(off > step, off * span, 0), int(max(0, limit - len(tris)) / 2 * ROUND)
            return worth > (np.sort(worth)[-room - 1] if room < len(worth) else 0)

        return refined(mesh, wanted)

    def buried(self, mesh: Mesh, shade: np.ndarray) -> np.ndarray:
        points, _, tris = mesh
        corner = points[tris]
        ways, middle = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]), corner.mean(1)
        hidden = shade[tris].max(1) < BURIED['dark']
        for face in np.flatnonzero(hidden):
            way = Vector(ways[face]).normalized()
            side = way.cross(Vector((0, 1, 0)) if abs(way.y) < .9 else Vector((1, 0, 0))).normalized()
            other = way.cross(side)
            for spot in (middle[face], *(corner[face] * .8 + middle[face] * .2)):
                start = Vector(spot) + way * SHADE['lift'] * .4
                for radius, turn in self.fan:
                    index = self.world.ray_cast(start, side * (radius * cos(turn)) + other * (radius * sin(turn)) + way * (1 - radius * radius) ** .5, BURIED['far'])[2]
                    if index is None or index >= self.floor:
                        hidden[face] = False
                        break
                if not hidden[face]:
                    break
        return hidden


def baked(body: Sequence[tuple[str, str, Mesh]], wheels: dict[str, list[tuple[str, str, Mesh]]]) -> tuple[list[tuple[str, str, Mesh]], list[np.ndarray], dict[str, list[np.ndarray]]]:
    wide, long = SHADE['ground']
    ground = (np.array([[-wide, 0, -long], [wide, 0, -long], [wide, 0, long], [-wide, 0, long]]), np.zeros((4, 3)), np.array([[0, 1, 2], [0, 2, 3]]))
    solid = [mesh for _, material, mesh in body if material not in ('Glass', 'Optic')]
    stood = [seated(mesh, WHEELS[name]['hub'], side) for name, parts in wheels.items() for _, _, mesh in parts for side in (-1, 1)]
    world = Shade([*solid, *stood, ground])
    finer = [(name, material, world.finer(mesh, **FINER[material]) if material in FINER else mesh) for name, material, mesh in body]
    shaded = [np.ones(len(mesh[0])) if material in LAMPS else world.of(mesh[0], mesh[1]) for _, material, mesh in finer]
    for row, ((name, material, mesh), shade) in enumerate(zip(finer, shaded)):
        if material in LAMPS:
            continue
        shown_here = ~world.buried(mesh, shade)
        used = np.unique(mesh[2][shown_here])
        print('buried', name, int((~shown_here).sum()), 'of', len(shown_here), flush=True)
        finer[row], shaded[row] = (name, material, compact(mesh, shown_here)), shade[used]
    rolled = {}
    for name, parts in wheels.items():
        alone = Shade([mesh for _, _, mesh in parts])
        rolled[name] = [alone.of(mesh[0], mesh[1]) for _, _, mesh in parts]
    kept = [row for row, (_, _, mesh) in enumerate(finer) if len(mesh[2])]
    return [finer[row] for row in kept], [shaded[row] for row in kept], rolled


def material_of(name: str, shade: bool = False) -> bpy.types.Material:
    look, made = {**LOOKS, **BESIDE_LOOKS}[name], bpy.data.materials.new(name)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    if shade:
        ink, light = nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeEmission')
        ink.layer_name = 'shade'
        links.new(ink.outputs[0], light.inputs[0])
        links.new(light.outputs[0], next(node for node in nodes if node.type == 'OUTPUT_MATERIAL').inputs[0])
        return made
    for socket, value in (('Base Color', (*look['colour'], 1)), ('Metallic', look['metal']), ('Roughness', look['rough']), ('Coat Weight', look.get('coat', 0)), ('Coat Roughness', .06), ('Alpha', look.get('alpha', 1))):
        surface.inputs[socket].default_value = value
    if 'glow' in look:
        surface.inputs['Emission Color'].default_value = (*look['glow'], 1)
        surface.inputs['Emission Strength'].default_value = look['power']
    return made


def shown(name: str, material: bpy.types.Material, mesh: Mesh, shade: np.ndarray) -> bpy.types.Object:
    turn = lambda ways: np.stack([ways[:, 0], -ways[:, 2], ways[:, 1]], 1)
    made = bpy.data.meshes.new(name)
    made.from_pydata(turn(mesh[0]).tolist(), [], mesh[2].tolist())
    ink = made.color_attributes.new('shade', 'FLOAT_COLOR', 'POINT')
    ink.data.foreach_set('color', np.column_stack([shade, shade, shade, np.ones(len(shade))]).astype(np.float32).reshape(-1))
    made.normals_split_custom_set_from_vertices(turn(mesh[1]).tolist())
    made.materials.append(material)
    thing = bpy.data.objects.new(name, made)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def stage() -> tuple[bpy.types.Object, bpy.types.Node, bpy.types.Object]:
    scene = bpy.context.scene
    for thing in list(bpy.data.objects):
        bpy.data.objects.remove(thing)
    scene.render.engine, scene.cycles.device, scene.cycles.samples = 'CYCLES', 'CPU', SAMPLES
    scene.cycles.use_denoising, scene.cycles.max_bounces = True, 7
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.view_settings.view_transform = 'AgX'
    scene.render.image_settings.file_format, scene.render.image_settings.quality = 'JPEG', 93
    world = scene.world or bpy.data.worlds.new('sky')
    scene.world, world.use_nodes = world, True
    picture, back = world.node_tree.nodes.new('ShaderNodeTexEnvironment'), next(node for node in world.node_tree.nodes if node.type == 'BACKGROUND')
    picture.image = bpy.data.images.load('/tmp/sky.hdr')
    world.node_tree.links.new(picture.outputs[0], back.inputs[0])
    lamp = bpy.data.lights.new('sun', 'SUN')
    lamp.energy, lamp.angle = SUN['energy'], radians(SUN['angle'])
    sun = bpy.data.objects.new('sun', lamp)
    sun.rotation_euler = [radians(angle) for angle in SUN['turn']]
    scene.collection.objects.link(sun)
    bpy.ops.mesh.primitive_plane_add(size=160)
    road = bpy.data.materials.new('road')
    road.use_nodes = True
    surface = next(node for node in road.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    surface.inputs['Base Color'].default_value, surface.inputs['Roughness'].default_value = (.09, .09, .092, 1), .8
    bpy.context.object.data.materials.append(road)
    eye = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    scene.collection.objects.link(eye)
    scene.camera = eye
    return eye, back, sun


def pictures(body: list, shaded: list, wheels: dict, rolled: dict) -> None:
    eye, back, sun = stage()
    looks = {name: material_of(name) for name in {**LOOKS, **BESIDE_LOOKS}}
    ink = material_of('Paint', True)
    things = [(shown(name, looks[material], mesh, shade), looks[material]) for (name, material, mesh), shade in zip(body, shaded)]
    for name, parts in wheels.items():
        for side in (-1, 1):
            things += [(shown(f'{title}{side}', looks[material], seated(mesh, WHEELS[name]['hub'], side), shade), looks[material]) for (title, material, mesh), shade in zip(parts, rolled[name])]
    posts = [bpy.data.objects.new('post', bpy.data.lights.new('post', 'AREA')) for _ in POSTS['at']]
    for post, (x, y, z) in zip(posts, POSTS['at']):
        post.data.energy, post.data.color, post.data.size, post.location = POSTS['energy'], POSTS['colour'], POSTS['size'], (x, -z, y)
        bpy.context.scene.collection.objects.link(post)
    strada = []
    for part in read_glb(STRADA)[1]:
        look = {'Paint': 'StradaPaint'}.get(part['material'], part['material'])
        strada.append(shown(f"strada {part['name']}", looks.get(look, looks['Graphite']), (part['points'], part['normals'], part['tris']), np.ones(len(part['points']))))
    for name, (place, target, lens) in VIEWS.items():
        if WANTED and name not in WANTED:
            continue
        beside = name == 'pair'
        for thing in strada:
            thing.hide_render, thing.location.x = not beside, BESIDE
        for thing, look in things:
            thing.location.x = -BESIDE if beside else 0
            thing.data.materials[0] = ink if name == 'shade' else look
        dark = name == 'night'
        for post in posts:
            post.hide_render = not dark
        back.inputs[1].default_value, sun.data.energy = (NIGHT, 0) if dark else (SKY, SUN['energy'])
        start, end = (Vector((x, -z, y)) for x, y, z in (place, target))
        eye.location, eye.rotation_euler, eye.data.lens = start, (end - start).to_track_quat('-Z', 'Y').to_euler(), lens
        bpy.context.scene.render.filepath = str(OUT / f'ostro-{name}.jpg')
        bpy.ops.render.render(write_still=True)
        print('drawn', name, flush=True)


OUT.mkdir(parents=True, exist_ok=True)
body, wheels = car_of(DONOR)
print('built', sum(len(mesh[2]) for _, _, mesh in body), {name: sum(len(mesh[2]) for _, _, mesh in parts) for name, parts in wheels.items()}, flush=True)
skin = Skin(next(mesh for name, _, mesh in body if name == 'Skin'))
print('roof', [(z, round(float(found[0][1]), 3)) for z in (-.3, -.1, .1, .3) if (found := skin.hit((.36, z), 1, -1, 2)) is not None], flush=True)
body, shaded, rolled = baked(body, wheels)
counts: dict[str, int] = {}
for _, material, mesh in body:
    counts[material] = counts.get(material, 0) + len(mesh[2])
print('shaded', counts, flush=True)
nodes = [(f'Body-{name}', material, mesh, shade) for (name, material, mesh), shade in zip(body, shaded)]
nodes += [(f'{name.capitalize()}-{title}', material, mesh, shade) for name, parts in wheels.items() for (title, material, mesh), shade in zip(parts, rolled[name])]
write_glb(OUT / 'ostro.glb', nodes, LOOKS)
print('saved', (OUT / 'ostro.glb').stat().st_size, flush=True)
pictures(body, shaded, wheels, rolled)
