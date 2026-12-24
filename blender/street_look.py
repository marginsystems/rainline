from __future__ import annotations
from collections.abc import Callable
from pathlib import Path
import json
import math
import os
import struct
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

SIZE = dict(zip(('wide', 'tall', 'samples'), map(int, os.environ.get('LOOK_SIZE', '1280x720x48').split('x'))))
PAINTS = dict(silver=(.52, .53, .54), blue=(.020, .050, .125), white=(.74, .74, .72), red=(.30, .012, .014), graphite=(.045, .048, .054), sage=(.16, .20, .17))
KINDS = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5121: '<u1'}
WIDE = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)
GLB = dict(size=12, text=20, heads=28)
QUARTER = dict(reach=(5.2, 1.25), aside=.53, along=.85, up=(1.2, .11), aim=(.35, .07), angle=30)
MIX = dict(colour=6, grey=7)
KIND = dict(byte=255, plate=5, paint=10, glow=((1, .55), (2, .12), (3, .8)))
SHEET = dict(cell=(.5, .125), white=(.80, .80, .77), ink=(.012, .012, .014), byte=255, rough=.35)
PAINT = {'Metallic': .12, 'Roughness': .42, 'Coat Weight': 1, 'Coat Roughness': .06}
GLASS_ROUGH = .02
RENDER = dict(bounces=6, clear=12, quality=93, near=.02)
SKY = dict(turn=125, strength=1.15)
GROUND = dict(size=160, scale=900, detail=6, dark=(.030, .030, .031, 1), light=(.115, .112, .108, 1), rough=.82, bump=.35, deep=.004)
BESIDE = -2.35
Row = np.ndarray
View = tuple[tuple[float, float, float], tuple[float, float, float], float]
Shot = Callable[[float, float], View]


def quarter(rear: float, front: float, way: int, room: float = 1., lift: float = 0.) -> View:
    middle, long, (least, more), (up, taller), (low, higher) = (rear + front) / 2, front - rear, QUARTER['reach'], QUARTER['up'], QUARTER['aim']
    reach = (least + more * long) * room
    return (QUARTER['aside'] * reach, up + taller * long + lift, middle + way * QUARTER['along'] * reach), (0, low + higher * long + lift, middle), QUARTER['angle']


SHOTS: dict[str, Shot] = {
    'behind': lambda rear, front: ((0, 1.3, rear - 4), (0, .74, rear), 40), 'rear': lambda rear, front: ((2.7, 1.35, rear - 3.1), (.15, .70, rear + 1.3), 40),
    'side': lambda rear, front: ((6.6, 1.15, (rear + front) / 2), (0, .70, (rear + front) / 2), 46), 'front': lambda rear, front: ((2.9, 1.30, front + 3.3), (.05, .64, front - 1.3), 40),
    'lamp': lambda rear, front: ((1.45, 1.12, rear - 1.05), (.66, .84, rear + .16), 30), 'headlamp': lambda rear, front: ((1.50, .98, front + 1.15), (.62, .66, front - .20), 30),
    'wheel': lambda rear, front: ((2.35, .72, rear - .10), (.86, .36, rear + .85), 27), 'pass': lambda rear, front: ((2.30, 1.10, rear - 1.0), (.55, .78, rear + 1.5), 62),
    'pair': lambda rear, front: ((-1.17, 1.35, rear - 5.0), (-1.17, .72, rear), 48),
    'quarter-behind': lambda rear, front: quarter(rear, front, -1), 'quarter-front': lambda rear, front: quarter(rear, front, 1),
    'tall-behind': lambda rear, front: quarter(rear, front, -1, 1.25, .55), 'tall-front': lambda rear, front: quarter(rear, front, 1, 1.25, .55),
    'far-behind': lambda rear, front: ((1.6, 1.45, rear - 9), (.1, .72, rear + 1), 17), 'far-front': lambda rear, front: ((-2.4, 1.45, front + 9), (0, .70, front - 1), 17),
}


def turn(row: Row) -> Row:
    return np.stack([row[:, 0], -row[:, 2], row[:, 1]], 1)


def read(file: Path) -> dict[str, dict[str, Row]]:
    raw = file.read_bytes()
    size = struct.unpack_from('<I', raw, GLB['size'])[0]
    head, start = json.loads(raw[GLB['text']:GLB['text'] + size]), GLB['heads'] + size

    def rows(at: int) -> Row:
        entry = head['accessors'][at]
        view, wide = head['bufferViews'][entry['bufferView']], WIDE[entry['type']]
        data = np.frombuffer(raw, KINDS[entry['componentType']], entry['count'] * wide, start + view.get('byteOffset', 0) + entry.get('byteOffset', 0)).reshape(-1, wide)
        return data / np.iinfo(data.dtype).max if entry.get('normalized') else data

    out = {}
    for node in head['nodes']:
        shape = head['meshes'][node['mesh']]['primitives'][0]
        out[node['name']] = {key: rows(at) for key, at in shape['attributes'].items()} | {'index': rows(shape['indices']).reshape(-1, 3)}
    return out


def node(tree: bpy.types.NodeTree, kind: str, **values: object) -> bpy.types.Node:
    made = tree.nodes.new(kind)
    for name, value in values.items():
        setattr(made, name, value)
    return made


def fresh(name: str) -> tuple[bpy.types.Material, bpy.types.NodeTree, bpy.types.Node]:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.node_tree.nodes.clear()
    return material, material.node_tree, node(material.node_tree, 'ShaderNodeOutputMaterial')


def shaded(tree: bpy.types.NodeTree, colour: bpy.types.NodeSocket) -> bpy.types.NodeSocket:
    look = node(tree, 'ShaderNodeSeparateColor')
    tree.links.new(node(tree, 'ShaderNodeAttribute', attribute_name='look').outputs['Color'], look.inputs[0])
    mixed = node(tree, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY')
    mixed.inputs['Factor'].default_value = 1
    grey = node(tree, 'ShaderNodeCombineColor')
    for i in range(3):
        tree.links.new(look.outputs[2], grey.inputs[i])
    tree.links.new(colour, mixed.inputs[MIX['colour']])
    tree.links.new(grey.outputs[0], mixed.inputs[MIX['grey']])
    return mixed.outputs[2]


def paint_of(name: str) -> bpy.types.Material:
    material, tree, out = fresh(f'Paint {name}')
    body, rgb = node(tree, 'ShaderNodeBsdfPrincipled'), node(tree, 'ShaderNodeRGB')
    rgb.outputs[0].default_value = (*PAINTS[name], 1)
    for key, value in PAINT.items():
        body.inputs[key].default_value = value
    tree.links.new(shaded(tree, rgb.outputs[0]), body.inputs['Base Color'])
    tree.links.new(body.outputs[0], out.inputs[0])
    return material


def trim_of() -> bpy.types.Material:
    material, tree, out = fresh('Trim')
    body, tint, look = node(tree, 'ShaderNodeBsdfPrincipled'), node(tree, 'ShaderNodeAttribute', attribute_name='tint'), node(tree, 'ShaderNodeSeparateColor')
    tree.links.new(node(tree, 'ShaderNodeAttribute', attribute_name='look').outputs['Color'], look.inputs[0])
    tree.links.new(shaded(tree, tint.outputs['Color']), body.inputs['Base Color'])
    tree.links.new(look.outputs[0], body.inputs['Roughness'])
    tree.links.new(look.outputs[1], body.inputs['Metallic'])
    tree.links.new(tint.outputs['Color'], body.inputs['Emission Color'])
    tree.links.new(node(tree, 'ShaderNodeAttribute', attribute_name='glow').outputs['Fac'], body.inputs['Emission Strength'])
    tree.links.new(body.outputs[0], out.inputs[0])
    return material


def glass_of() -> bpy.types.Material:
    material, tree, out = fresh('Glass')
    tint = node(tree, 'ShaderNodeAttribute', attribute_name='tint')
    clear, dark, gloss, fresnel, inner, outer = (node(tree, kind) for kind in ('ShaderNodeBsdfTransparent', 'ShaderNodeBsdfDiffuse', 'ShaderNodeBsdfGlossy', 'ShaderNodeFresnel', 'ShaderNodeMixShader', 'ShaderNodeMixShader'))
    gloss.inputs['Roughness'].default_value = GLASS_ROUGH
    tree.links.new(tint.outputs['Color'], dark.inputs['Color'])
    for source, target in ((tint.outputs['Alpha'], inner.inputs[0]), (clear.outputs[0], inner.inputs[1]), (dark.outputs[0], inner.inputs[2]), (fresnel.outputs[0], outer.inputs[0]), (inner.outputs[0], outer.inputs[1]), (gloss.outputs[0], outer.inputs[2]), (outer.outputs[0], out.inputs[0])):
        tree.links.new(source, target)
    return material


def plate_of(sheet: Path) -> bpy.types.Material:
    raw = sheet.read_bytes()
    _, size, _, data = raw.split(b'\n', 3)
    wide, tall = map(int, size.split())
    ink = np.frombuffer(data, np.uint8).reshape(tall, wide)[::-1, :, None] / SHEET['byte']
    pixels = np.concatenate([np.array(SHEET['white']) * (1 - ink) + np.array(SHEET['ink']) * ink, np.ones_like(ink)], 2).astype(np.float32)
    image = bpy.data.images.new('Plates', wide, tall, float_buffer=True, is_data=True)
    image.pixels.foreach_set(pixels.reshape(-1))
    material, tree, out = fresh('Plate')
    body, picture = node(tree, 'ShaderNodeBsdfPrincipled'), node(tree, 'ShaderNodeTexImage', image=image)
    body.inputs['Roughness'].default_value = SHEET['rough']
    tree.links.new(picture.outputs['Color'], body.inputs['Base Color'])
    tree.links.new(body.outputs[0], out.inputs[0])
    return material


def built(name: str, part: dict[str, Row], materials: list[bpy.types.Material], cell: int) -> bpy.types.Object:
    mesh, index = bpy.data.meshes.new(name), part['index'].astype(np.int32)
    points = turn(part['POSITION']).astype(np.float32)
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.reshape(-1))
    mesh.loops.add(index.size)
    mesh.loops.foreach_set('vertex_index', index.reshape(-1))
    mesh.polygons.add(len(index))
    mesh.polygons.foreach_set('loop_start', np.arange(0, index.size, 3, dtype=np.int32))
    mesh.polygons.foreach_set('loop_total', np.full(len(index), 3, dtype=np.int32))
    for material in materials:
        mesh.materials.append(material)
    kind = np.round(part['_LOOK'][:, 3] * KIND['byte']).astype(int)
    if len(materials) > 1:
        mesh.polygons.foreach_set('material_index', (kind[index[:, 0]] == KIND['plate']).astype(np.int32))
    mesh.update()
    mesh.normals_split_custom_set_from_vertices(turn(part['NORMAL']).astype(np.float32))
    look = mesh.color_attributes.new('look', 'FLOAT_COLOR', 'POINT')
    look.data.foreach_set('color', np.column_stack([part['_LOOK'][:, :3], np.ones(len(points))]).astype(np.float32).reshape(-1))
    glow = mesh.attributes.new('glow', 'FLOAT', 'POINT')
    glow.data.foreach_set('value', np.select([kind == lamp for lamp, _ in KIND['glow']], [strength for _, strength in KIND['glow']], 0).astype(np.float32))
    if 'COLOR_0' in part:
        tint = mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        tint.data.foreach_set('color', part['COLOR_0'].astype(np.float32).reshape(-1))
        uv = mesh.uv_layers.new(name='UVMap')
        wide, tall = SHEET['cell']
        flat = part['TEXCOORD_0'][index.reshape(-1)] * (wide, -tall) + (cell % 2 * wide, 1 - cell // 2 * tall)
        uv.data.foreach_set('uv', flat.astype(np.float32).reshape(-1))
    made = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(made)
    return made


def street(file: Path, paint: str, sheet: Path, cell: int, level: str) -> tuple[list[bpy.types.Object], float, float]:
    parts = read(file)
    trims, glass = [trim_of(), plate_of(sheet)], [glass_of()]
    if level == 'far':
        far = parts['Far']
        kind = np.round(far['_LOOK'][:, 3] * KIND['byte']).astype(int)
        far['COLOR_0'] = np.where((kind == KIND['paint'])[:, None], np.array([*PAINTS[paint], 1]), far['COLOR_0'])
        objects = [built('Far', far, trims, cell)]
    else:
        objects = [built('Body', parts['Body'], [paint_of(paint)], cell), built('Trim', parts['Trim'], trims, cell), built('Glass', parts['Glass'], glass, cell)]
    z = parts['Body']['POSITION'][:, 2]
    return objects, float(z.min()), float(z.max())


def old(file: Path, paint: str) -> tuple[list[bpy.types.Object], float, float]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(file))
    objects = [made for made in bpy.data.objects if made not in before]
    bpy.context.view_layer.update()
    along = [-(made.matrix_world @ Vector(corner)).y for made in objects if made.type == 'MESH' for corner in made.bound_box]
    for made in objects:
        for slot in made.material_slots:
            tree = slot.material.node_tree if slot.material and slot.material.use_nodes else None
            body = next((each for each in tree.nodes if each.type == 'BSDF_PRINCIPLED'), None) if tree else None
            if body and slot.material.name.split('.')[0] == 'Body' and not body.inputs['Base Color'].is_linked:
                body.inputs['Base Color'].default_value = (*PAINTS[paint], 1)
    return objects, min(along), max(along)


def scene(sky: Path) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = bpy.context.scene
    made.render.engine = 'CYCLES'
    made.cycles.device, made.cycles.samples, made.cycles.use_denoising, made.cycles.max_bounces, made.cycles.transparent_max_bounces = 'CPU', SIZE['samples'], True, RENDER['bounces'], RENDER['clear']
    made.render.resolution_x, made.render.resolution_y = SIZE['wide'], SIZE['tall']
    made.render.image_settings.file_format, made.render.image_settings.quality = 'JPEG', RENDER['quality']
    made.render.use_persistent_data = True
    made.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('Sky')
    made.world = world
    world.use_nodes = True
    tree = world.node_tree
    picture = node(tree, 'ShaderNodeTexEnvironment', image=bpy.data.images.load(str(sky)))
    place, where = node(tree, 'ShaderNodeMapping'), node(tree, 'ShaderNodeTexCoord')
    place.inputs['Rotation'].default_value = (0, 0, math.radians(SKY['turn']))
    back = next(each for each in tree.nodes if each.type == 'BACKGROUND')
    back.inputs['Strength'].default_value = SKY['strength']
    tree.links.new(where.outputs['Generated'], place.inputs[0])
    tree.links.new(place.outputs[0], picture.inputs[0])
    tree.links.new(picture.outputs[0], back.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=GROUND['size'])
    ground, tree, out = fresh('Asphalt')
    body, grain, ramp, bump = (node(tree, kind) for kind in ('ShaderNodeBsdfPrincipled', 'ShaderNodeTexNoise', 'ShaderNodeValToRGB', 'ShaderNodeBump'))
    grain.inputs['Scale'].default_value, grain.inputs['Detail'].default_value = GROUND['scale'], GROUND['detail']
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = GROUND['dark'], GROUND['light']
    body.inputs['Roughness'].default_value, bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = GROUND['rough'], GROUND['bump'], GROUND['deep']
    for source, target in ((grain.outputs[0], ramp.inputs[0]), (ramp.outputs[0], body.inputs['Base Color']), (grain.outputs[0], bump.inputs['Height']), (bump.outputs[0], body.inputs['Normal']), (body.outputs[0], out.inputs[0])):
        tree.links.new(source, target)
    bpy.context.object.data.materials.append(ground)
    made.camera = bpy.data.objects.new('Eye', bpy.data.cameras.new('Eye'))
    bpy.context.collection.objects.link(made.camera)
    return made


def shoot(made: bpy.types.Scene, shot: str, rear: float, front: float, file: Path) -> None:
    at, to, wide = SHOTS[shot](rear, front)
    eye, aim = (Vector((x, -z, y)) for x, y, z in (at, to))
    made.camera.location, made.camera.rotation_euler = eye, (aim - eye).to_track_quat('-Z', 'Y').to_euler()
    made.camera.data.angle, made.camera.data.clip_start = math.radians(wide), RENDER['near']
    made.render.filepath = str(file)
    bpy.ops.render.render(write_still=True)


def is_street(file: Path) -> bool:
    raw = file.read_bytes()
    return 'Far' in [each.get('name') for each in json.loads(raw[GLB['text']:GLB['text'] + struct.unpack_from('<I', raw, GLB['size'])[0]])['nodes']]


def series(made: bpy.types.Scene, sheet: Path, out: Path, job: str) -> None:
    first, paint, cell, level, shots, *beside = job.split(':')
    before = set(bpy.data.objects)
    ends: list[float] = []
    try:
        for i, name in enumerate([first, *beside]):
            found, low, high = street(Path(name), paint, sheet, int(cell), level) if is_street(Path(name)) else old(Path(name), paint)
            for each in found:
                if i and each.parent is None:
                    each.matrix_world = Matrix.Translation((BESIDE * i, 0, 0)) @ each.matrix_world
            ends += [low, high]
        for shot in shots.split(','):
            shoot(made, shot, min(ends), max(ends), out / f"{Path(first).stem}{'-far' if level == 'far' else ''}{'-pair' if beside else ''}-{shot}.jpg")
    finally:
        for each in set(bpy.data.objects) - before:
            bpy.data.objects.remove(each, do_unlink=True)


def main(sky: Path, sheet: Path, out: Path, jobs: list[str]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    made = scene(sky)
    for job in jobs:
        try:
            series(made, sheet, out, job)
        except (RuntimeError, KeyError, ValueError, TypeError, AttributeError) as error:
            print('LOOK FAILED', job, repr(error), flush=True)


if __name__ == '__main__':
    given = sys.argv[sys.argv.index('--') + 1:]
    main(Path(given[0]), Path(given[1]), Path(given[2]), given[3:])
