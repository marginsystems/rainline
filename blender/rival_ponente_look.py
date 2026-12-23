from __future__ import annotations
from math import radians
from pathlib import Path
import json
import re
import struct
import sys
import tempfile
import bpy
from mathutils import Vector

VIEWS = {
    'behind': ((0, 8.0, 1.3), (0, 0, .62), 50),
    'rear-left': ((-3.9, 6.2, 1.45), (0, .5, .55), 50),
    'rear-right-low': ((3.0, 5.0, .75), (.1, .9, .5), 45),
    'side': ((-9.0, 0, 1.05), (0, 0, .56), 62),
    'front-left': ((-4.1, -6.2, 1.5), (0, -.4, .5), 50),
    'front': ((0, -8.5, 1.0), (0, 0, .55), 55),
    'top': ((0, .01, 11), (0, 0, 0), 60),
    'top-rear': ((-2.2, 5.4, 3.6), (0, .6, .55), 45),
    'tail-close': ((-1.5, 4.0, 1.05), (-.2, 1.6, .6), 50),
    'diffuser-close': ((1.0, 4.0, .45), (.1, 1.7, .42), 50),
    'lamp-close': ((-1.02, 3.05, .98), (-.56, 2.27, .73), 62),
    'corner-close': ((-1.55, 3.05, .52), (-.80, 2.10, .36), 70),
    'door-close': ((-3.4, .95, .95), (-.95, .62, .66), 62),
    'arch-close': ((-1.75, -2.75, .50), (-.86, -1.84, .33), 70),
    'wheel-close': ((-3.0, 1.9, .55), (-.9, 1.3, .36), 60),
    'nose-close': ((-2.3, -4.3, .95), (-.55, -1.9, .42), 55),
    'pair': ((-1.0, 9.0, 1.55), (1.3, 0, .52), 44),
    'pair-side': ((-5.2, 7.2, 1.7), (1.2, .1, .5), 44),
}
WHEEL_NAME = re.compile(r'(Front|Rear)(Tyre|Barrel|Spokes|Nut|Rotor)$')
DRESS = {
    'Paint': dict(base=(.687, .723, .768), metal=.22, rough=.22, coat=1),
    'Accent': dict(base=(.016, .017, .019), metal=.2, rough=.34, coat=.8),
    'Graphite': dict(base=(.0065, .0070, .0082), rough=.15),
    'Glass': dict(base=(.010, .012, .014), rough=.03, coat=1, alpha=.80),
    'Headlight': dict(base=(.8, .8, .8), rough=.3, glow=(1, .97, .92), power=3.0),
    'Taillight': dict(base=(.30, .006, .008), rough=.10, coat=1, glow=(1, .02, .012), power=.55),
    'TailCore': dict(base=(.8, .1, .06), rough=.3, glow=(1, .085, .035), power=7.0),
    'BrakeLens': dict(base=(.17, .004, .006), rough=.12, coat=1, glow=(1, .02, .01), power=.05),
    'LampHousing': dict(base=(.010, .010, .012), rough=.16, coat=1),
    'Trim': dict(base=(.020, .021, .023), rough=.52),
    'Undertray': dict(base=(.017, .018, .020), rough=.50),
    'PanelGap': dict(base=(.004, .004, .005), rough=.9),
    'Seam': dict(base=(.004, .004, .005), rough=.9),
    'Mesh': dict(base=(.030, .031, .034), metal=.7, rough=.38),
    'Chrome': dict(base=(.72, .72, .74), metal=1, rough=.14),
    'TipMetal': dict(base=(.60, .56, .52), metal=1, rough=.20),
    'TipHousing': dict(base=(.075, .075, .08), metal=.9, rough=.34),
    'Tyre': dict(base=(.017, .017, .018), rough=.72),
    'Rim': dict(base=(.144, .150, .162), metal=.85, rough=.30, coat=.4),
    'BrakeRotor': dict(base=(.105, .105, .11), metal=.5, rough=.38),
    'Caliper': dict(base=(.235, .115, .048), metal=.55, rough=.34, coat=.5),
}


def plain(path: Path) -> Path:
    file = path.read_bytes()
    length = struct.unpack_from('<I', file, 12)[0]
    head = json.loads(file[20:20 + length])
    for mesh in head['meshes']:
        for primitive in mesh['primitives']:
            primitive['attributes'].pop('_AO', None)
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    rest = file[20 + length:]
    copy = Path(tempfile.mkdtemp()) / path.name
    copy.write_bytes(struct.pack('<4sIII4s', b'glTF', 2, 20 + len(text) + len(rest), len(text), b'JSON') + text + rest)
    return copy


def dress() -> None:
    for name, look in DRESS.items():
        made = bpy.data.materials.get(name)
        if made is None:
            continue
        made.use_nodes = True
        shader = next(node for node in made.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        for key, socket in (('metal', 'Metallic'), ('rough', 'Roughness'), ('coat', 'Coat Weight'), ('alpha', 'Alpha'), ('power', 'Emission Strength')):
            if key in look:
                shader.inputs[socket].default_value = look[key]
        shader.inputs['Coat Roughness'].default_value = .03
        shader.inputs['Base Color'].default_value = (*look['base'], 1)
        if 'glow' in look:
            shader.inputs['Emission Color'].default_value = (*look['glow'], 1)


def aim(camera: bpy.types.Object, place: tuple, target: tuple, lens: float) -> None:
    camera.location = place
    camera.data.lens = lens
    camera.rotation_euler = (Vector(target) - Vector(place)).to_track_quat('-Z', 'Y').to_euler()


def roll_out(fresh: list[bpy.types.Object], hubs: dict[str, list[float]]) -> None:
    for item in fresh:
        found = WHEEL_NAME.match(item.name)
        if found is None:
            continue
        across, high, ahead = hubs[found[1].lower()]
        for side in (-1, 1):
            wheel = item if side < 0 else item.copy()
            if side > 0:
                bpy.context.scene.collection.objects.link(wheel)
            wheel.rotation_mode = 'XYZ'
            wheel.rotation_euler = (0, 0, 0 if side < 0 else radians(180))
            wheel.location = (abs(across) * side, -ahead, high)


def ground() -> None:
    bpy.ops.mesh.primitive_plane_add(size=120)
    plane = bpy.context.active_object
    made = bpy.data.materials.new('Asphalt')
    made.use_nodes = True
    tree = made.node_tree
    shader = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED')
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 900
    noise.inputs['Detail'].default_value = 4
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (.035, .035, .037, 1)
    ramp.color_ramp.elements[1].color = (.16, .16, .165, 1)
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .5
    bump.inputs['Distance'].default_value = .004
    tree.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], shader.inputs['Base Color'])
    tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'], shader.inputs['Normal'])
    shader.inputs['Roughness'].default_value = .82
    plane.data.materials.append(made)


def world(sky: Path, turn: float, strength: float) -> None:
    made = bpy.data.worlds.new('Sky')
    bpy.context.scene.world = made
    made.use_nodes = True
    tree = made.node_tree
    back = next(node for node in tree.nodes if node.type == 'BACKGROUND')
    picture = tree.nodes.new('ShaderNodeTexEnvironment')
    picture.image = bpy.data.images.load(str(sky))
    where = tree.nodes.new('ShaderNodeTexCoord')
    turned = tree.nodes.new('ShaderNodeMapping')
    turned.inputs['Rotation'].default_value = (0, 0, radians(turn))
    tree.links.new(where.outputs['Generated'], turned.inputs['Vector'])
    tree.links.new(turned.outputs['Vector'], picture.inputs['Vector'])
    tree.links.new(picture.outputs['Color'], back.inputs['Color'])
    back.inputs['Strength'].default_value = strength


def main() -> None:
    settings = json.loads(sys.argv[sys.argv.index('--') + 1])
    out = Path(settings['out'])
    out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for model in settings['models']:
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=str(plain(Path(model['file']).resolve())))
        if model.get('dress'):
            dress()
        if 'hubs' in model:
            roll_out([item for item in bpy.data.objects if item not in before], model['hubs'])
        fresh = [item for item in bpy.data.objects if item not in before]
        for item in fresh:
            if item.parent is None:
                item.location = Vector(item.location) + Vector(model.get('at', (0, 0, 0)))
    scene = bpy.context.scene
    bpy.context.view_layer.update()
    for item in scene.objects:
        if item.type != 'MESH':
            continue
        corners = [item.matrix_world @ Vector(corner) for corner in item.bound_box]
        low = [round(min(corner[axis] for corner in corners), 3) for axis in range(3)]
        high = [round(max(corner[axis] for corner in corners), 3) for axis in range(3)]
        if settings.get('parts'):
            print('part', item.name, [slot.name for slot in item.data.materials], len(item.data.polygons), low, high, flush=True)
    ground()
    world(Path(settings['sky']), settings.get('turn', 0), settings.get('strength', 1))
    camera = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = settings.get('samples', 48)
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.render.resolution_x, scene.render.resolution_y = settings.get('size', (1280, 720))
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = settings.get('exposure', 0)
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.image_settings.quality = 92
    for name in settings['views']:
        place, target, lens = VIEWS[name]
        aim(camera, place, target, lens)
        scene.render.filepath = str(out / f"{settings.get('mark', '')}{name}.jpg")
        bpy.ops.render.render(write_still=True)
        print('picture', name, flush=True)


main()
