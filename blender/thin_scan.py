from pathlib import Path
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.append(str(Path(__file__).parent))

from bake_scan import BAKE_SCAN, bake_shadow, extent, pixels, triangles
from split_scan import cut_out, isolate

THIN_SCAN = {
    'seed': 41,
    'leaf_suffix': '_leaves',
    'wood_ratio': 0.08,
    'twig_ratio': 0.25,
    'roughness': 0.82,
    'albedo_gain': 1.4,
    'srgb_gamma': 2.2,
}


def islands(bm: bmesh.types.BMesh, faces: list[bmesh.types.BMFace]) -> list[list[bmesh.types.BMFace]]:
    pending = set(faces)
    groups: list[list[bmesh.types.BMFace]] = []
    for start in faces:
        if start not in pending:
            continue
        pending.remove(start)
        group, stack = [start], [start]
        while stack:
            face = stack.pop()
            for edge in face.edges:
                for other in edge.link_faces:
                    if other in pending:
                        pending.remove(other)
                        group.append(other)
                        stack.append(other)
        groups.append(group)
    return groups


def thin_leaves(obj: bpy.types.Object, keep: float) -> None:
    rng = np.random.default_rng(THIN_SCAN['seed'])
    leaf_slots = {index for index, slot in enumerate(obj.material_slots) if slot.material and slot.material.name.endswith(THIN_SCAN['leaf_suffix'])}
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    leaves = [face for face in bm.faces if face.material_index in leaf_slots]
    grow = 1.0 / np.sqrt(keep)
    doomed: list[bmesh.types.BMFace] = []
    moved: set[bmesh.types.BMVert] = set()
    original = {vert: vert.co.copy() for face in leaves for vert in face.verts}
    for group in islands(bm, leaves):
        if rng.random() > keep:
            doomed.extend(group)
            continue
        verts = {vert for face in group for vert in face.verts}
        centre = sum((original[vert] for vert in verts), Vector()) / len(verts)
        for vert in verts - moved:
            vert.co.x = centre.x + (vert.co.x - centre.x) * grow
            vert.co.y = centre.y + (vert.co.y - centre.y) * grow
        moved |= verts
    bmesh.ops.delete(bm, geom=doomed, context='FACES')
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def decimate_slots(obj: bpy.types.Object, ratios: dict[str, float]) -> None:
    for name, ratio in ratios.items():
        group = obj.vertex_groups.new(name=name)
        slot = next(index for index, slot in enumerate(obj.material_slots) if slot.material and slot.material.name == name)
        members = {vert for poly in obj.data.polygons if poly.material_index == slot for vert in poly.vertices}
        group.add(list(members), 1.0, 'REPLACE')
        modifier = obj.modifiers.new(f'Decimate {name}', 'DECIMATE')
        modifier.ratio = ratio
        modifier.vertex_group = name
        modifier.use_symmetry = False
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)


def matte(obj: bpy.types.Object) -> None:
    for slot in obj.material_slots:
        if slot.material is None or not slot.material.name.endswith(THIN_SCAN['leaf_suffix']):
            continue
        tree = slot.material.node_tree
        principled = next(node for node in tree.nodes if node.type == 'BSDF_PRINCIPLED')
        for socket, value in (('Metallic', 0.0), ('Roughness', THIN_SCAN['roughness'])):
            for link in list(principled.inputs[socket].links):
                tree.links.remove(link)
            principled.inputs[socket].default_value = value


def brighten(obj: bpy.types.Object) -> None:
    done: set[str] = set()
    scale = THIN_SCAN['albedo_gain'] ** (1.0 / THIN_SCAN['srgb_gamma'])
    for slot in obj.material_slots:
        if slot.material is None or not slot.material.name.endswith(THIN_SCAN['leaf_suffix']):
            continue
        principled = next(node for node in slot.material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
        for link in principled.inputs['Base Color'].links:
            image = getattr(link.from_node, 'image', None)
            if image is None or image.name in done:
                continue
            rgba = pixels(image).copy()
            rgba[:, :, :3] = np.clip(rgba[:, :, :3] * scale, 0.0, 1.0)
            image.pixels.foreach_set(rgba.ravel())
            image.update()
            done.add(image.name)


def main() -> None:
    source, out_dir, prefix, alpha, wood, twigs, *specs = sys.argv[sys.argv.index('--') + 1:]
    for index, spec in enumerate(specs):
        name, keep = spec.split('=')
        label = f'{prefix}-{chr(ord("a") + index)}'
        obj = isolate(Path(source), name)
        cut_out(obj, Path(alpha))
        matte(obj)
        brighten(obj)
        size = extent(obj)
        bake_shadow(obj, size, Path(out_dir) / f'{label}-shadow.png')
        thin_leaves(obj, float(keep))
        decimate_slots(obj, {wood: THIN_SCAN['wood_ratio'], twigs: THIN_SCAN['twig_ratio']})
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        final = extent(obj)
        print(f'{label} triangles {triangles(obj)} size {final[0]:.3f} {final[1]:.3f} {final[2]:.3f}')
        bpy.ops.export_scene.gltf(filepath=str(Path(out_dir) / f'{label}.glb'), use_selection=True, export_format='GLB',
                                  export_image_format='WEBP', export_image_quality=BAKE_SCAN['image_quality'],
                                  export_yup=True, export_cameras=False, export_lights=False)


if __name__ == '__main__':
    main()
