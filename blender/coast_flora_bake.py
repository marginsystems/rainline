from pathlib import Path

import bpy
import numpy as np

from coast_flora_core import Array, Level, build_mesh, fresh_scene, level_object

SHADE = {
    'samples': 96,
    'distance': {'vine': 0.55, 'bougain': 0.9, 'agave': 0.6, 'umbrella': 2.6, 'cypress': 0.9, 'olive': 1.5, 'grass': 0.3, 'scrub': 0.8},
    'low': 4.0,
    'high': 88.0,
    'gamma': 0.80,
    'wood_gamma': 0.80,
    'floor': {'vine': 0.30, 'bougain': 0.20, 'agave': 0.22, 'umbrella': 0.16, 'cypress': 0.16, 'olive': 0.20, 'grass': 0.30, 'scrub': 0.12},
    'spread': 0.45,
    'cut': 0.5,
    'neighbours': 24,
    'batch': 256,
}


def shade_material(name: str, image: Path, wood: bool) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    output, surface = nodes.new('ShaderNodeOutputMaterial'), nodes.new('ShaderNodeBsdfDiffuse')
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = bpy.data.images.load(str(image), check_existing=True)
    texture.image.alpha_mode = 'CHANNEL_PACKED'
    if wood:
        links.new(surface.outputs[0], output.inputs['Surface'])
        return material
    clear, cut = nodes.new('ShaderNodeBsdfTransparent'), nodes.new('ShaderNodeMixShader')
    edge, ray, keep, solid = (nodes.new(kind) for kind in ('ShaderNodeMath', 'ShaderNodeLightPath', 'ShaderNodeMath', 'ShaderNodeMath'))
    edge.operation, keep.operation, solid.operation = 'GREATER_THAN', 'SUBTRACT', 'MAXIMUM'
    edge.inputs[1].default_value = SHADE['cut']
    keep.inputs[0].default_value = 1.0
    links.new(texture.outputs['Alpha'], edge.inputs[0])
    links.new(ray.outputs['Is Shadow Ray'], keep.inputs[1])
    links.new(edge.outputs[0], solid.inputs[0])
    links.new(keep.outputs[0], solid.inputs[1])
    links.new(solid.outputs[0], cut.inputs[0])
    links.new(clear.outputs[0], cut.inputs[1])
    links.new(surface.outputs[0], cut.inputs[2])
    links.new(cut.outputs[0], output.inputs['Surface'])
    return material


def bake_shade(species: str, level: Level, work: Path) -> None:
    scene = fresh_scene(SHADE['samples'])
    scene.world.light_settings.distance = SHADE['distance'][species]
    obj = level_object('Plant', level)
    slots = np.empty(len(obj.data.polygons), np.int32)
    obj.data.polygons.foreach_get('material_index', slots)
    obj.data.materials.clear()
    for kind in ('leaf', 'wood'):
        obj.data.materials.append(shade_material(kind, work / f'{kind}-colour.png', kind == 'wood'))
    obj.data.polygons.foreach_set('material_index', slots)
    if species != 'bougain':
        build_mesh('Ground', np.array([[-30.0, -30, 0], [30, -30, 0], [30, 30, 0], [-30, 30, 0]]), np.array([[0, 1, 2, 3]]))
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    target = obj.data.color_attributes.new(name='Shade', type='FLOAT_COLOR', domain='POINT')
    obj.data.color_attributes.active_color = target
    scene.render.bake.target = 'VERTEX_COLORS'
    bpy.ops.object.bake(type='AO')
    values = np.empty(len(obj.data.vertices) * 4, np.float32)
    obj.data.color_attributes['Shade'].data.foreach_get('color', values)
    raw = values[::4].astype(np.float64)
    leaves = len(level.leaf.points)
    outer = np.percentile(raw[:leaves], SHADE['high'])
    inner = np.percentile(raw[:leaves], SHADE['low'])
    floor = SHADE['floor'][species]
    open_leaf = np.clip((raw[:leaves] - inner) / max(outer - inner, 1e-4), 0, 1) ** SHADE['gamma']
    level.leaf.shade = floor + (1 - floor) * smooth_islands(open_leaf, level.leaf.tris, len(level.leaf.points))
    if len(level.wood.points):
        level.wood.shade = floor + (1 - floor) * np.clip(raw[leaves:] / max(outer, 1e-4), 0, 1) ** SHADE['wood_gamma']


def smooth_islands(values: Array, tris: Array, count: int) -> Array:
    label = np.arange(count)
    for _ in range(24):
        low = label[tris].min(1)
        before = label.copy()
        for corner in range(3):
            np.minimum.at(label, tris[:, corner], low)
        label = label[label]
        if (label == before).all():
            break
    total, size = np.zeros(count), np.zeros(count)
    np.add.at(total, label, values)
    np.add.at(size, label, 1)
    mean = (total / np.maximum(size, 1))[label]
    return values * SHADE['spread'] + mean * (1 - SHADE['spread'])


def borrow_shade(near: Level, far: Level) -> None:
    for source, target in ((near.leaf, far.leaf), (near.wood, far.wood)):
        if len(source.points) <= SHADE['neighbours']:
            continue
        for start in range(0, len(target.points), SHADE['batch']):
            block = target.points[start:start + SHADE['batch']]
            gap = ((block[:, None] - source.points[None]) ** 2).sum(-1)
            close = np.argpartition(gap, SHADE['neighbours'], axis=1)[:, :SHADE['neighbours']]
            target.shade[start:start + SHADE['batch']] = source.shade[close].mean(1)
