from __future__ import annotations

from pathlib import Path

import bpy
import numpy as np

from coast_houses_mesh import Solid

AO_REACH = 3.5
AO_SAMPLES = 256
SHRINK = 0.045
SHRINK_SHARE = 0.22
PUSH = 0.004
SPACING = 60.0
AO_FLOOR = 0.12


def to_blender(points: np.ndarray) -> np.ndarray:
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], -1)


def merge(solids: list[Solid]) -> Solid:
    count = 0
    index: list[np.ndarray] = []
    positions: list[np.ndarray] = []
    for i, solid in enumerate(solids):
        index.append(solid.index + count)
        positions.append(solid.position + np.array([i * SPACING, 0, 0], np.float32))
        count += len(solid.position)
    return Solid(
        np.concatenate(positions), np.concatenate([s.normal for s in solids]), np.concatenate([s.uv for s in solids]), np.concatenate([s.paint for s in solids]),
        np.concatenate([s.glass for s in solids]), np.concatenate([s.ao for s in solids]), np.concatenate(index),
    )


def solid_object(solid: Solid, name: str, material: bpy.types.Material | None) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    count = len(solid.position)
    faces = len(solid.index) // 3
    mesh.vertices.add(count)
    mesh.vertices.foreach_set('co', to_blender(solid.position).astype(np.float32).ravel())
    mesh.loops.add(faces * 3)
    mesh.loops.foreach_set('vertex_index', solid.index.astype(np.int32))
    mesh.polygons.add(faces)
    mesh.polygons.foreach_set('loop_start', np.arange(faces, dtype=np.int32) * 3)
    mesh.polygons.foreach_set('loop_total', np.full(faces, 3, np.int32))
    mesh.polygons.foreach_set('use_smooth', np.ones(faces, bool))
    layer = mesh.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', solid.uv[solid.index].ravel())
    colors = mesh.color_attributes.new('masks', 'FLOAT_COLOR', 'POINT')
    colors.data.foreach_set('color', np.stack([solid.paint, solid.ao, solid.glass, np.ones(count, np.float32)], -1).ravel())
    if material:
        mesh.materials.append(material)
    mesh.update(calc_edges=True)
    mesh.normals_split_custom_set_from_vertices(to_blender(solid.normal))
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def bake_vertex_ao(solids: list[Solid]) -> None:
    scene = bpy.context.scene
    scene.world.light_settings.distance = AO_REACH
    scene.cycles.samples = AO_SAMPLES
    whole = merge(solids)
    solid_object(whole, 'occluder', None)
    corners = to_blender(whole.position)[whole.index].reshape(-1, 3, 3)
    center = corners.mean(1, keepdims=True)
    inward = center - corners
    length = np.linalg.norm(inward, axis=2, keepdims=True)
    step = np.minimum(SHRINK, SHRINK_SHARE * length) / np.maximum(length, 1e-6)
    flat = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    flat /= np.maximum(np.linalg.norm(flat, axis=1, keepdims=True), 1e-9)
    points = (corners + inward * step + flat[:, None] * PUSH).reshape(-1, 3)
    faces = len(corners)
    mesh = bpy.data.meshes.new('target')
    mesh.vertices.add(faces * 3)
    mesh.vertices.foreach_set('co', points.astype(np.float32).ravel())
    mesh.loops.add(faces * 3)
    mesh.loops.foreach_set('vertex_index', np.arange(faces * 3, dtype=np.int32))
    mesh.polygons.add(faces)
    mesh.polygons.foreach_set('loop_start', np.arange(faces, dtype=np.int32) * 3)
    mesh.polygons.foreach_set('loop_total', np.full(faces, 3, np.int32))
    mesh.update(calc_edges=True)
    layer = mesh.color_attributes.new('ao', 'FLOAT_COLOR', 'CORNER')
    mesh.color_attributes.active_color = layer
    mesh.uv_layers.new(name='UVMap')
    mesh.materials.append(bpy.data.materials.new('blank'))
    target = bpy.data.objects.new('target', mesh)
    scene.collection.objects.link(target)
    bpy.ops.object.select_all(action='DESELECT')
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    baked = np.empty(faces * 12, np.float32)
    mesh.color_attributes['ao'].data.foreach_get('color', baked)
    value = baked.reshape(-1, 4)[:, 0]
    total = np.bincount(whole.index, value, len(whole.position))
    share = np.bincount(whole.index, minlength=len(whole.position))
    ao = np.clip(total / np.maximum(share, 1), AO_FLOOR, 1.0).astype(np.float32)
    at = 0
    for solid in solids:
        solid.ao = ao[at:at + len(solid.position)]
        at += len(solid.position)
    for thing in list(scene.objects):
        bpy.data.objects.remove(thing)


def save_solids(solids: list[Solid], path: Path) -> None:
    packed: dict[str, np.ndarray] = {}
    for i, solid in enumerate(solids):
        for name in ('position', 'normal', 'uv', 'paint', 'glass', 'ao', 'index'):
            packed[f'{i}-{name}'] = getattr(solid, name)
    np.savez(path, **packed)


def load_solids(path: Path) -> list[Solid]:
    with np.load(path) as data:
        count = len(data.files) // 7
        return [Solid(*[data[f'{i}-{name}'] for name in ('position', 'normal', 'uv', 'paint', 'glass', 'ao', 'index')]) for i in range(count)]


def image_node(tree: bpy.types.NodeTree, path: Path, data: bool) -> bpy.types.Node:
    node = tree.nodes.new('ShaderNodeTexImage')
    node.image = bpy.data.images.load(str(path), check_existing=True)
    if data:
        node.image.colorspace_settings.name = 'Non-Color'
    return node
