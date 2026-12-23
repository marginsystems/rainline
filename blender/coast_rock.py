import json
import sys
from dataclasses import dataclass
from pathlib import Path

import bpy
from mathutils import Matrix, Vector


@dataclass(frozen=True)
class Scan:
    name: str
    folder: str
    near: int
    mid: int
    far: int
    mirrored: bool


SCANS: tuple[Scan, ...] = (
    Scan('long', 'namaqualand_cliff_02', 64000, 11000, 1500, True),
    Scan('round', 'cliff', 36000, 7000, 900, True),
    Scan('layer', 'rock_face_01', 19000, 4500, 600, True),
    Scan('ledge', 'rock_face_02', 14000, 3000, 400, False),
)
DETAIL_ANGLE = 1.2


def fresh() -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path: Path) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    found = [thing for thing in bpy.data.objects if thing not in before and thing.type == 'MESH']
    rock = found[0]
    rock.data.transform(rock.matrix_world)
    rock.parent = None
    rock.matrix_world = Matrix.Identity(4)
    return rock


def settle(rock: bpy.types.Object) -> Vector:
    points = [vertex.co for vertex in rock.data.vertices]
    low = Vector(tuple(min(point[i] for point in points) for i in range(3)))
    high = Vector(tuple(max(point[i] for point in points) for i in range(3)))
    rock.data.transform(Matrix.Translation((-(low.x + high.x) / 2, -low.y, -low.z)))
    return high - low


def reduced(rock: bpy.types.Object, name: str, faces: int, mirror: bool) -> bpy.types.Object:
    copy = rock.copy()
    copy.data = rock.data.copy()
    copy.name = copy.data.name = name
    bpy.context.collection.objects.link(copy)
    share = min(1.0, faces / len(rock.data.polygons))
    if share < 1.0:
        thin = copy.modifiers.new('thin', 'DECIMATE')
        thin.ratio = share
        bpy.context.view_layer.objects.active = copy
        bpy.ops.object.modifier_apply(modifier=thin.name)
    if mirror:
        copy.data.transform(Matrix.Diagonal((-1, 1, 1, 1)))
        copy.data.flip_normals()
    for polygon in copy.data.polygons:
        polygon.use_smooth = True
    copy.data.materials.clear()
    copy.data.materials.append(bpy.data.materials.get(name.split('-')[0]) or bpy.data.materials.new(name.split('-')[0]))
    return copy


def main(scans: Path, out: Path) -> None:
    fresh()
    notes: list[dict[str, object]] = []
    kept: list[bpy.types.Object] = []
    for scan in SCANS:
        rock = load(scans / scan.folder / 'model.glb')
        size = settle(rock)
        for variant, mirror in (('a', False), ('b', True)) if scan.mirrored else (('a', False),):
            counts = []
            for level, faces in (('near', scan.near), ('mid', scan.mid), ('far', scan.far)):
                made = reduced(rock, f'{scan.name}-{variant}-{level}', faces, mirror)
                counts.append(len(made.data.polygons))
                kept.append(made)
            notes.append({'name': f'{scan.name}-{variant}', 'set': scan.name, 'width': round(size.x, 3), 'depth': round(size.y, 3), 'height': round(size.z, 3), 'faces': counts})
        bpy.data.objects.remove(rock)
    bpy.ops.object.select_all(action='DESELECT')
    for thing in kept:
        thing.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(out / 'rocks.glb'), export_format='GLB', use_selection=True, export_materials='PLACEHOLDER', export_tangents=False, export_yup=True)
    (out / 'rocks.json').write_text(json.dumps(notes, separators=(',', ':')))
    print('ROCKS', json.dumps(notes))


main(*[Path(arg) for arg in sys.argv[sys.argv.index('--') + 1:]])
