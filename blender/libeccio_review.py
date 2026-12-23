from __future__ import annotations
import json
import struct
import sys
import tempfile
from math import radians
from pathlib import Path
import bpy
from mathutils import Vector

FINISHES = {
    'Rim': ((.102, .046, .019), .88, .34, .35),
    'Lip': ((.485, .468, .434), .94, .26, 0),
    'Petal': ((.147, .109, .078), .90, .40, 0),
    'Caliper': ((.578, .238, .005), .20, .32, .70),
    'TipMetal': ((0.617, 0.597, 0.571), .95, .24, 0),
    'TipTint': ((.434, .254, .122), .95, .28, 0),
}
CANDY = ((.255, .003, .005), .52, .21, .94)
SILVER = ((.195, .235, .296), .56, .22, .94)
SAMPLES, SIZE = 48, (1280, 720)
SUN = dict(way=(.62, .50, -.60), power=3.4, colour=(1, .86, .70), angle=.9)
SKY = dict(power=.75, turn=140)
STRADA_AT = -2.55
SHOTS = {
    'behind': ((0, 1.30, -8.20), (0, .62, -2.0), 30),
    'chase': ((.55, 2.05, -7.40), (0, .62, -.9), 40),
    'rear': ((2.70, 1.40, -5.60), (.05, .58, -.9), 38),
    'side': ((7.40, .95, .05), (0, .58, .05), 40),
    'front': ((2.90, 1.30, 5.90), (0, .55, .8), 38),
    'lamp': ((1.20, 1.02, -3.45), (.60, .77, -2.1), 28),
    'diffuser': ((1.35, .50, -4.10), (.30, .34, -2.0), 28),
    'wheel': ((2.75, .62, -2.35), (.95, .40, -1.36), 26),
    'pair': ((STRADA_AT / 2, 1.45, -8.30), (STRADA_AT / 2, .55, -1.6), 40),
    'pairside': ((-6.40, 1.70, -6.60), (STRADA_AT / 2, .5, -.4), 38),
}


def placed(point: tuple[float, float, float]) -> Vector:
    x, y, z = point
    return Vector((x, -z, y))


def principled(material: bpy.types.Material) -> bpy.types.Node:
    return next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')


def finish(name: str, look: tuple[tuple[float, float, float], float, float, float]) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    node, (colour, metal, rough, coat) = principled(material), look
    node.inputs['Base Color'].default_value = (*colour, 1)
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    node.inputs['Coat Weight'].default_value = coat
    node.inputs['Coat Roughness'].default_value = .03
    return material


def unshaded(path: Path) -> Path:
    data = path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    head = json.loads(data[20:20 + size])
    for mesh in head['meshes']:
        for primitive in mesh['primitives']:
            primitive['attributes'].pop('_AO', None)
    copy = Path(tempfile.mkdtemp()) / path.name
    copy.write_bytes(data[:20] + json.dumps(head, separators=(',', ':')).encode().ljust(size) + data[20 + size:])
    return copy


def brought(path: Path) -> list[bpy.types.Object]:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(unshaded(path)))
    return [item for item in bpy.data.objects if item not in before]


def scenery(sky: Path) -> None:
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new('World')
    scene.world = world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    out, back, picture, turn, place = (nodes.new(kind) for kind in ('ShaderNodeOutputWorld', 'ShaderNodeBackground', 'ShaderNodeTexEnvironment', 'ShaderNodeMapping', 'ShaderNodeTexCoord'))
    picture.image = bpy.data.images.load(str(sky))
    turn.inputs['Rotation'].default_value[2] = radians(SKY['turn'])
    back.inputs['Strength'].default_value = SKY['power']
    links.new(place.outputs['Generated'], turn.inputs['Vector'])
    links.new(turn.outputs['Vector'], picture.inputs['Vector'])
    links.new(picture.outputs['Color'], back.inputs['Color'])
    links.new(back.outputs['Background'], out.inputs['Surface'])
    lamp = bpy.data.lights.new('Sun', 'SUN')
    lamp.energy, lamp.angle, lamp.color = SUN['power'], radians(SUN['angle']), SUN['colour']
    item = bpy.data.objects.new('Sun', lamp)
    item.rotation_euler = (-placed(SUN['way'])).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(item)
    bpy.ops.mesh.primitive_plane_add(size=120)
    road = finish('Road', ((.050, .050, .052), 0, .78, 0))
    tree, node = road.node_tree, principled(road)
    noise, blend = tree.nodes.new('ShaderNodeTexNoise'), tree.nodes.new('ShaderNodeBump')
    noise.inputs['Scale'].default_value, noise.inputs['Detail'].default_value = 900, 4
    blend.inputs['Strength'].default_value, blend.inputs['Distance'].default_value = .35, .004
    tree.links.new(noise.outputs[0], blend.inputs['Height'])
    tree.links.new(blend.outputs['Normal'], node.inputs['Normal'])
    bpy.context.object.data.materials.append(road)


def main(car: Path, strada: Path, sky: Path, out: Path, names: list[str]) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scenery(sky)
    other = brought(strada)
    known = {item.name: item for item in bpy.data.materials}
    for item in other:
        if item.parent is None:
            item.location.x += STRADA_AT
    silver = known['Paint']
    node = principled(silver)
    for name, value in (('Base Color', (*SILVER[0], 1)), ('Metallic', SILVER[1]), ('Roughness', SILVER[2])):
        for link in list(node.inputs[name].links):
            silver.node_tree.links.remove(link)
        node.inputs[name].default_value = value
    own = {name: finish(f'Own {name}', look) for name, look in {**FINISHES, 'Paint': CANDY}.items()}
    for item in brought(car):
        for slot in item.material_slots:
            name = slot.material.name.split('.')[0]
            slot.material = own.get(name) or known.get(name) or slot.material
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device, scene.cycles.samples, scene.cycles.use_denoising = 'CPU', SAMPLES, True
    scene.cycles.use_adaptive_sampling = True
    scene.render.resolution_x, scene.render.resolution_y = SIZE
    scene.view_settings.view_transform, scene.view_settings.look = 'AgX', 'AgX - Medium High Contrast'
    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.use_persistent_data = True
    for name in names or SHOTS:
        at, to, wide = SHOTS[name]
        camera.location = placed(at)
        camera.rotation_euler = (placed(to) - placed(at)).to_track_quat('-Z', 'Y').to_euler()
        camera.data.angle = radians(wide)
        for item in other:
            item.hide_render = not name.startswith('pair')
        scene.render.filepath = str(out / f'{name}.png')
        bpy.ops.render.render(write_still=True)
        print('drawn', name, flush=True)


if __name__ == '__main__':
    given = sys.argv[sys.argv.index('--') + 1:]
    main(*(Path(item) for item in given[:4]), given[4:])
