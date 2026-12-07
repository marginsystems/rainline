from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.append(str(Path(__file__).parent))

from bake_scan import BAKE_SCAN, bake_shadow, extent, reset_scene, triangles

PACK_SCAN = {
    'anchor_parts': ('connection', 'insulator'),
}


def main() -> None:
    source, prefix, out, shadow_out, target = sys.argv[sys.argv.index('--') + 1:]
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=source)
    keep = [obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.name.startswith(f'{prefix}_')]
    for obj in list(bpy.context.scene.objects):
        if obj not in keep and obj.type == 'MESH':
            bpy.data.objects.remove(obj)
    pole = next(obj for obj in keep if obj.name == f'{prefix}_pole')
    base = pole.matrix_world.translation.copy()
    anchors = []
    for obj in keep:
        if any(part in obj.name for part in PACK_SCAN['anchor_parts']):
            corners = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
            top = max(corner.z for corner in corners)
            centre = sum(corners, Vector()) / len(corners)
            anchors.append((round(centre.x - base.x, 3), round(top - base.z, 3), round(-(centre.y - base.y), 3)))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in keep:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = pole
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    joined.data.transform(Matrix.Translation(-base))
    joined.data.update()
    joined.name = prefix
    modifier = joined.modifiers.new('Decimate', 'DECIMATE')
    modifier.ratio = min(1.0, int(target) / max(triangles(joined), 1))
    bpy.ops.object.modifier_apply(modifier='Decimate')
    for image in bpy.data.images:
        if image.size[0] > BAKE_SCAN['texture_size']:
            image.scale(BAKE_SCAN['texture_size'], BAKE_SCAN['texture_size'])
    size = extent(joined)
    bake_shadow(joined, size, Path(shadow_out))
    bpy.ops.object.select_all(action='DESELECT')
    joined.select_set(True)
    bpy.context.view_layer.objects.active = joined
    print(f'triangles {triangles(joined)} size {size[0]:.3f} {size[1]:.3f} {size[2]:.3f}')
    for anchor in sorted(set(anchors)):
        print(f'anchor {anchor[0]} {anchor[1]} {anchor[2]}')
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB',
                              export_image_format='WEBP', export_image_quality=BAKE_SCAN['image_quality'],
                              export_yup=True, export_cameras=False, export_lights=False)


if __name__ == '__main__':
    main()
