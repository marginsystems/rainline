from __future__ import annotations

import sys
import time
import traceback
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cockpit_build import Cabin, Chunk, build, in_car
from cockpit_looks import LOOKS
from cockpit_plan import EYE
from cockpit_shape import Floats, unit

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = Path(ARGS[0] if ARGS else 'out')
SKY = Path(ARGS[1] if len(ARGS) > 1 else '/tmp/sky.hdr')
BAKE = {'samples': 160, 'bounces': 4}
FILM = {'samples': 44, 'size': (1280, 720)}
PANES = ('Windscreen', 'SideWindow')
OUTSIDE = ('Shell', 'Mirrors', 'Glass')
VIEWS = (
    ('eye', EYE, (0.03, 1.09, -0.0825), 59, 'day'),
    ('eye-low-sun', EYE, (0.03, 1.09, -0.0825), 59, 'low'),
    ('wheel', (0.02, 0.16, -0.10), (0.0, 0.66, -0.300), 44, 'day'),
    ('dials', (0.0, 0.34, -0.19), (0.0, 0.95, -0.312), 30, 'day'),
    ('console', (0.20, 0.30, -0.12), (0.40, 0.76, -0.345), 34, 'day'),
    ('hand', (0.10, 0.22, -0.06), (0.165, 0.58, -0.23), 32, 'low'),
    ('door', (0.10, 0.05, 0.02), (-0.62, 0.86, -0.28), 52, 'day'),
    ('right', (0.0, 0.0, 0.0), (0.80, 0.90, -0.16), 56, 'day'),
    ('back', EYE, (0.03, -0.91, -0.0825), 59, 'day'),
    ('night', EYE, (0.03, 1.09, -0.0825), 59, 'night'),
)


def fresh() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.view_settings.view_transform = 'AgX'
    return scene


def mesh_of(name: str, points: Floats, normals: Floats, faces: Floats, uv: Floats | None) -> bpy.types.Mesh:
    mesh, corners = bpy.data.meshes.new(name), faces.reshape(-1).astype(np.int32)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.astype(np.float32).reshape(-1))
    mesh.loops.add(len(corners))
    mesh.loops.foreach_set('vertex_index', corners)
    mesh.polygons.add(len(faces))
    mesh.polygons.foreach_set('loop_start', np.arange(0, len(corners), 3, dtype=np.int32))
    mesh.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    if uv is not None:
        layer = mesh.uv_layers.new(name='UVMap')
        layer.data.foreach_set('uv', uv[corners].astype(np.float32).reshape(-1))
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set_from_vertices(unit(normals).tolist())
    return mesh


def shown(name: str, mesh: bpy.types.Mesh, material: bpy.types.Material) -> bpy.types.Object:
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def glowing(name: str, colour: tuple[float, float, float]) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    lamp, end = tree.nodes.new('ShaderNodeEmission'), tree.nodes.new('ShaderNodeOutputMaterial')
    lamp.inputs['Color'].default_value = (*colour, 1)
    tree.links.new(lamp.outputs[0], end.inputs['Surface'])
    return material


def plain(name: str, colour: tuple[float, float, float]) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    surface.inputs['Base Color'].default_value = (*colour, 1)
    surface.inputs['Roughness'].default_value = 1
    return material


def bake(cabin: Cabin) -> None:
    scene = fresh()
    scene.world = bpy.data.worlds.new('Dark')
    scene.world.use_nodes = True
    next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (0, 0, 0, 1)
    scene.cycles.samples = BAKE['samples']
    scene.cycles.max_bounces = scene.cycles.diffuse_bounces = BAKE['bounces']
    scene.cycles.use_denoising = False
    front, left, right = glowing('Front', (1, 0, 0)), glowing('Left', (0, 1, 0)), glowing('Right', (0, 0, 1))
    receivers: list[tuple[int, bpy.types.Object]] = []
    for at, chunk in enumerate(cabin.chunks):
        points, normals = in_car(cabin, chunk)
        if chunk.material == 'Windscreen':
            shown('Front', mesh_of('Front', points, normals, chunk.faces, None), front)
        elif chunk.material == 'SideWindow':
            for lamp, side in ((left, points[chunk.faces][..., 0].mean(1) < 0.34), (right, points[chunk.faces][..., 0].mean(1) >= 0.34)):
                shown(lamp.name, mesh_of(lamp.name, points, normals, chunk.faces[side], None), lamp)
        elif chunk.part not in OUTSIDE:
            look = LOOKS[chunk.material]
            grey = float(np.clip(np.mean(look.colour) * (0.8 if look.picture else 1.0), 0.02, 0.75))
            thing = shown(f'c{at}', mesh_of(f'c{at}', points, normals, chunk.faces, chunk.uv), plain(f'c{at}', (grey, grey, grey)))
            layer = thing.data.color_attributes.new(name='Light', type='FLOAT_COLOR', domain='POINT')
            thing.data.color_attributes.active_color = layer
            receivers.append((at, thing))
            if look.blend:
                thing.visible_diffuse = thing.visible_shadow = False
    start, made = time.time(), {}
    scene.render.bake.target = 'VERTEX_COLORS'
    for at, thing in receivers:
        bpy.ops.object.select_all(action='DESELECT')
        thing.select_set(True)
        bpy.context.view_layer.objects.active = thing
        try:
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS')
            data = np.empty(len(thing.data.vertices) * 4, np.float32)
            thing.data.color_attributes['Light'].data.foreach_get('color', data)
            made[f'c{at}'] = data.reshape(-1, 4)[:, :3].copy()
        except Exception:
            traceback.print_exc()
    np.savez_compressed(OUT / 'light.npz', **made)
    print(f'[BAKE] {len(made)} of {len(receivers)} parts in {time.time() - start:.0f} s')
    for at, thing in receivers[:4]:
        print(f'   {cabin.chunks[at].part}{cabin.chunks[at].material}: mean {made.get(f"c{at}", np.zeros((1, 3))).mean(0).round(3)}, most {made.get(f"c{at}", np.zeros((1, 3))).max(0).round(3)}')


def picture(tree: bpy.types.NodeTree, name: str, data: bool) -> bpy.types.Node | None:
    file = OUT / 'cloth' / f'{name}.png'
    if not file.exists():
        return None
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(str(file.resolve()), check_existing=True)
    if data:
        node.image.colorspace_settings.name = 'Non-Color'
    return node


def dressed(name: str, night: bool) -> bpy.types.Material:
    look = LOOKS[name]
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    surface = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    surface.inputs['Base Color'].default_value = (*look.colour, 1)
    surface.inputs['Roughness'].default_value, surface.inputs['Metallic'].default_value = look.rough, look.metal
    if look.glow:
        surface.inputs['Emission Color'].default_value = (*look.colour, 1)
        surface.inputs['Emission Strength'].default_value = look.glow * (4 if night else 0.4)
    colour = picture(tree, f'{look.picture}_colour', False) if look.picture else None
    if colour is None:
        return material
    mix = tree.nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    sockets = [s for s in mix.inputs if s.type == 'RGBA']
    mix.inputs[0].default_value = 1
    sockets[1].default_value = (*look.colour, 1)
    tree.links.new(colour.outputs['Color'], sockets[0])
    tree.links.new(next(s for s in mix.outputs if s.type == 'RGBA'), surface.inputs['Base Color'])
    if look.blend:
        tree.links.new(colour.outputs['Alpha'], surface.inputs['Alpha'])
    relief = picture(tree, f'{look.picture}_normal', True)
    if relief is not None:
        bump = tree.nodes.new('ShaderNodeNormalMap')
        bump.inputs['Strength'].default_value = look.bump
        tree.links.new(relief.outputs['Color'], bump.inputs['Color'])
        tree.links.new(bump.outputs['Normal'], surface.inputs['Normal'])
    matte = picture(tree, f'{look.picture}_orm', True)
    if matte is not None:
        split = tree.nodes.new('ShaderNodeSeparateColor')
        scale = tree.nodes.new('ShaderNodeMath')
        scale.operation = 'MULTIPLY'
        scale.inputs[1].default_value = look.rough
        tree.links.new(matte.outputs['Color'], split.inputs[0])
        tree.links.new(split.outputs['Green'], scale.inputs[0])
        tree.links.new(scale.outputs[0], surface.inputs['Roughness'])
        tree.links.new(split.outputs['Blue'], surface.inputs['Metallic'])
    return material


def sky(scene: bpy.types.Scene, mood: str) -> None:
    world = bpy.data.worlds.new('Sky')
    scene.world = world
    world.use_nodes = True
    tree = world.node_tree
    back = next(n for n in tree.nodes if n.type == 'BACKGROUND')
    back.inputs[1].default_value = {'day': 1.0, 'low': 0.7, 'night': 0.02}[mood]
    if SKY.exists():
        node, place, turn = tree.nodes.new('ShaderNodeTexEnvironment'), tree.nodes.new('ShaderNodeTexCoord'), tree.nodes.new('ShaderNodeMapping')
        node.image = bpy.data.images.load(str(SKY), check_existing=True)
        turn.inputs['Rotation'].default_value = (0, 0, 2.2)
        tree.links.new(place.outputs['Generated'], turn.inputs[0])
        tree.links.new(turn.outputs[0], node.inputs[0])
        tree.links.new(node.outputs[0], back.inputs[0])
    else:
        back.inputs[0].default_value = (0.45, 0.62, 0.90, 1)
    lamp = bpy.data.lights.new('Sun', 'SUN')
    lamp.energy, lamp.angle = {'day': 4.2, 'low': 4.6, 'night': 0.0}[mood], 0.009
    lamp.color = (1.0, 0.93, 0.82) if mood == 'day' else (1.0, 0.76, 0.50)
    sun = bpy.data.objects.new('Sun', lamp)
    way = Vector((-0.42, 0.62, 0.66) if mood == 'day' else (-0.36, 0.86, 0.27))
    sun.rotation_euler = way.to_track_quat('Z', 'Y').to_euler()
    scene.collection.objects.link(sun)
    if mood == 'night':
        for x, y, z, power, tint in ((-3.2, 5.5, 4.4, 900, (1, 0.72, 0.42)), (3.6, 11, 4.4, 700, (1, 0.72, 0.42)), (0.4, 24, 5, 1200, (0.75, 0.85, 1))):
            bulb = bpy.data.lights.new('Lamp', 'POINT')
            bulb.energy, bulb.color, bulb.shadow_soft_size = power, tint, 0.18
            spot = bpy.data.objects.new('Lamp', bulb)
            spot.location = (x, y, z)
            scene.collection.objects.link(spot)


def ground(scene: bpy.types.Scene) -> None:
    mesh = bpy.data.meshes.new('Road')
    mesh.from_pydata([(-60, -30, -1.075), (60, -30, -1.075), (60, 400, -1.075), (-60, 400, -1.075)], [], [(0, 1, 2, 3)])
    shown('Road', mesh, plain('Road', (0.10, 0.10, 0.105)))
    del scene


def film(cabin: Cabin) -> None:
    for mood in ('day', 'low', 'night'):
        views = [view for view in VIEWS if view[4] == mood]
        scene = fresh()
        scene.cycles.samples = FILM['samples']
        scene.cycles.use_denoising = True
        scene.cycles.max_bounces = 6
        scene.render.resolution_x, scene.render.resolution_y = FILM['size']
        scene.render.image_settings.file_format = 'JPEG'
        scene.render.image_settings.quality = 93
        scene.view_settings.exposure = 0.5 if mood == 'day' else 0.3 if mood == 'low' else 0.9
        sky(scene, mood)
        ground(scene)
        made: dict[str, bpy.types.Material] = {}
        for at, chunk in enumerate(cabin.chunks):
            if chunk.part == 'Glass':
                continue
            if chunk.material not in made:
                made[chunk.material] = dressed(chunk.material, mood == 'night')
            points, normals = in_car(cabin, chunk)
            flat = np.c_[chunk.uv[:, 0], 1 - chunk.uv[:, 1]] if chunk.material not in ('DialMain', 'DialLeft', 'DialRight', 'Screen') else chunk.uv
            shown(f'v{at}', mesh_of(f'v{at}', points, normals, chunk.faces, flat), made[chunk.material])
        eye = bpy.data.cameras.new('Eye')
        eye.sensor_fit, eye.clip_start = 'VERTICAL', 0.02
        holder = bpy.data.objects.new('Eye', eye)
        scene.collection.objects.link(holder)
        scene.camera = holder
        for name, at, to, fov, _ in views:
            start = time.time()
            eye.angle_y = np.radians(fov)
            way = (Vector(to) - Vector(at)).normalized()
            side = way.cross(Vector((0, 0, 1))).normalized()
            up = side.cross(way)
            holder.matrix_world = Matrix.Translation(Vector(at)) @ Matrix((side, up, -way)).transposed().to_4x4()
            scene.render.filepath = str((OUT / 'views' / f'{name}.jpg').resolve())
            try:
                bpy.ops.render.render(write_still=True)
                print(f'[VIEW] {name} {time.time() - start:.0f} s')
            except Exception:
                traceback.print_exc()


def main() -> None:
    (OUT / 'views').mkdir(parents=True, exist_ok=True)
    cabin = build(OUT / 'cad' / 'parts.npz')
    print(f'[BUILD] {len(cabin.chunks)} chunks, {sum(len(c.faces) for c in cabin.chunks)} triangles')
    try:
        bake(cabin)
    except Exception:
        traceback.print_exc()
    film(cabin)


if __name__ == '__main__':
    main()
