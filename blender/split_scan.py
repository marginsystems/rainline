from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.append(str(Path(__file__).parent))

from bake_scan import BAKE_SCAN, bake_shadow, extent, pixels, reset_scene, triangles

SPLIT_SCAN = {
    'no_alpha': '-',
    'cutout_suffixes': ('_leaves', '_twigs'),
}


def cut_out(obj: bpy.types.Object, alpha_path: Path) -> None:
    mask = pixels(bpy.data.images.load(str(alpha_path)))[:, :, 0]
    cut: dict[str, bpy.types.Image] = {}
    cut_nodes = 0
    slots = [slot for slot in obj.material_slots if slot.material.name.endswith(SPLIT_SCAN['cutout_suffixes'])]
    for slot in slots:
        tree = slot.material.node_tree
        principled = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED')
        if not principled.inputs['Alpha'].links:
            colour = next(link.from_node for link in principled.inputs['Base Color'].links if link.from_node.type == 'TEX_IMAGE')
            tree.links.new(colour.outputs['Alpha'], principled.inputs['Alpha'])
        slot.material.surface_render_method = 'BLENDED'
        for link in principled.inputs['Alpha'].links:
            node = link.from_node
            if node.type != 'TEX_IMAGE' or node.image is None:
                continue
            source = node.image
            if source.name not in cut:
                width, height = source.size
                image = bpy.data.images.new(f'{source.name}_cutout', width, height, alpha=True)
                rgba = pixels(source).copy()
                rows = np.arange(height) * mask.shape[0] // height
                cols = np.arange(width) * mask.shape[1] // width
                rgba[:, :, 3] = mask[np.ix_(rows, cols)]
                image.pixels.foreach_set(rgba.ravel())
                image.alpha_mode = 'STRAIGHT'
                image.update()
                cut[source.name] = image
            node.image = cut[source.name]
            cut_nodes += 1
    if not cut_nodes:
        raise ValueError(f'{obj.name} has no alpha-textured material ending in {SPLIT_SCAN["cutout_suffixes"]} to cut out')


def isolate(source: Path, name: str) -> bpy.types.Object:
    reset_scene()
    bpy.ops.import_scene.gltf(filepath=str(source))
    keep = next(obj for obj in bpy.context.scene.objects if obj.type == 'MESH' and obj.name == name)
    for obj in list(bpy.context.scene.objects):
        if obj.type == 'MESH' and obj is not keep:
            bpy.data.objects.remove(obj)
    bpy.ops.object.select_all(action='DESELECT')
    keep.select_set(True)
    bpy.context.view_layer.objects.active = keep
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    xyz = np.zeros(len(keep.data.vertices) * 3, dtype=np.float32)
    keep.data.vertices.foreach_get('co', xyz)
    xyz = xyz.reshape(-1, 3)
    base = Vector(((xyz[:, 0].min() + xyz[:, 0].max()) / 2, (xyz[:, 1].min() + xyz[:, 1].max()) / 2, xyz[:, 2].min()))
    keep.data.transform(Matrix.Translation(-base))
    keep.data.update()
    keep.location = (0, 0, 0)
    return keep


def main() -> None:
    source, out_dir, prefix, alpha, *names = sys.argv[sys.argv.index('--') + 1:]
    for index, name in enumerate(names):
        label = f'{prefix}-{chr(ord("a") + index)}'
        obj = isolate(Path(source), name)
        if alpha != SPLIT_SCAN['no_alpha']:
            cut_out(obj, Path(alpha))
        size = extent(obj)
        bake_shadow(obj, size, Path(out_dir) / f'{label}-shadow.png')
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        print(f'{label} triangles {triangles(obj)} size {size[0]:.3f} {size[1]:.3f} {size[2]:.3f}')
        bpy.ops.export_scene.gltf(filepath=str(Path(out_dir) / f'{label}.glb'), use_selection=True, export_format='GLB',
                                  export_image_format='WEBP', export_image_quality=BAKE_SCAN['image_quality'],
                                  export_yup=True, export_cameras=False, export_lights=False)


if __name__ == '__main__':
    main()
