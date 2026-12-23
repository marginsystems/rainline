from __future__ import annotations

import math
import time
from dataclasses import dataclass, field
from pathlib import Path

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

from coast_houses_atlas import Field, Sheet, blank_sheet, normal_to_slope, read_image

SAMPLES = 24
AO_SAMPLES = 256
BEVEL_SEGMENTS = 2
CAMERA_HEIGHT = 6.0
Tint = tuple[float, float, float]


@dataclass
class HighMesh:
    verts: list[tuple[float, float, float]] = field(default_factory=list)
    faces: list[tuple[int, ...]] = field(default_factory=list)
    tints: list[Tint] = field(default_factory=list)

    def add(self, verts: list[Vector], faces: list[tuple[int, ...]], tint: Tint) -> None:
        base = len(self.verts)
        self.verts.extend((v.x, v.y, v.z) for v in verts)
        self.tints.extend([tint] * len(verts))
        self.faces.extend(tuple(base + i for i in face) for face in faces)

    def box(self, center: tuple[float, float, float], size: tuple[float, float, float], tint: Tint, turn: tuple[float, float, float] = (0.0, 0.0, 0.0)) -> None:
        place = Matrix.Translation(center) @ Euler(turn).to_matrix().to_4x4()
        corners = [place @ Vector((sx * size[0] / 2, sy * size[1] / 2, sz * size[2] / 2)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
        self.add(corners, [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)], tint)

    def grid(self, points: list[list[Vector]], tint: Tint) -> None:
        rows, cols = len(points), len(points[0])
        faces = [(r * cols + c, r * cols + c + 1, (r + 1) * cols + c + 1, (r + 1) * cols + c) for r in range(rows - 1) for c in range(cols - 1)]
        self.add([p for row in points for p in row], faces, tint)

    def rod(self, start: Vector, end: Vector, radius: float, tint: Tint, sides: int = 10) -> None:
        axis = (end - start).normalized()
        side = axis.orthogonal().normalized()
        other = axis.cross(side)
        rings = [[p + (side * math.cos(a) + other * math.sin(a)) * radius for a in [2 * math.pi * i / sides for i in range(sides + 1)]] for p in (start, end)]
        self.grid([rings[1], rings[0]], tint)

    def build(self, name: str, material: bpy.types.Material, bevel: float = 0.0, smooth: bool = False) -> bpy.types.Object:
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        layer = mesh.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        flat = np.ones((len(self.verts), 4), np.float32)
        flat[:, :3] = np.asarray(self.tints, np.float32)
        layer.data.foreach_set('color', flat.ravel())
        mesh.materials.append(material)
        if smooth:
            mesh.polygons.foreach_set('use_smooth', np.ones(len(mesh.polygons), bool))
        thing = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(thing)
        if bevel > 0.0:
            modifier = thing.modifiers.new('bevel', 'BEVEL')
            modifier.width = bevel
            modifier.segments = BEVEL_SEGMENTS
            modifier.limit_method = 'ANGLE'
        return thing


def fresh_scene(threads: int = 4) -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'METAL'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == 'METAL'
    scene.cycles.device = 'GPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = threads
    scene.cycles.use_denoising = False
    scene.cycles.seed = 7
    scene.view_settings.view_transform = 'Standard'
    world = bpy.data.worlds.new('air')
    world.use_nodes = True
    scene.world = world
    set_world(scene, (1.0, 1.0, 1.0), 1.0)
    return scene


def set_world(scene: bpy.types.Scene, color: Tint, strength: float) -> None:
    node = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    node.inputs['Color'].default_value = (*color, 1.0)
    node.inputs['Strength'].default_value = strength


class Bench:
    def __init__(self, work: Path) -> None:
        self.scene = fresh_scene()
        self.work = work
        self.material = bpy.data.materials.new('pass')
        self.material.use_nodes = True
        tree = self.material.node_tree
        tree.nodes.clear()
        self.output = tree.nodes.new('ShaderNodeOutputMaterial')
        self.glow = tree.nodes.new('ShaderNodeEmission')
        self.tint = tree.nodes.new('ShaderNodeAttribute')
        self.tint.attribute_name = 'tint'
        geometry = tree.nodes.new('ShaderNodeNewGeometry')
        shift = tree.nodes.new('ShaderNodeVectorMath')
        shift.operation = 'MULTIPLY_ADD'
        shift.inputs[1].default_value = (0.5, 0.5, 0.5)
        shift.inputs[2].default_value = (0.5, 0.5, 0.5)
        tree.links.new(geometry.outputs['Normal'], shift.inputs[0])
        self.shift = shift
        self.chalk = tree.nodes.new('ShaderNodeBsdfDiffuse')
        self.chalk.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
        tree.links.new(self.glow.outputs[0], self.output.inputs['Surface'])
        camera = bpy.data.cameras.new('ortho')
        camera.type = 'ORTHO'
        self.camera = bpy.data.objects.new('ortho', camera)
        self.scene.collection.objects.link(self.camera)
        self.scene.camera = self.camera
        self.scene.render.image_settings.file_format = 'OPEN_EXR'
        self.scene.render.image_settings.color_depth = '32'
        self.scene.render.image_settings.color_mode = 'RGB'
        self.scene.cycles.pixel_filter_type = 'BOX'
        self.scene.cycles.filter_width = 1.0

    def clear(self) -> None:
        for thing in [o for o in self.scene.objects if o != self.camera]:
            bpy.data.objects.remove(thing)

    def frame(self, width: float, height: float, px_w: int, px_h: int) -> None:
        self.camera.location = (width / 2, height / 2, CAMERA_HEIGHT)
        self.camera.data.ortho_scale = max(width, height)
        self.camera.data.sensor_fit = 'AUTO'
        self.scene.render.resolution_x = px_w
        self.scene.render.resolution_y = px_h
        self.scene.render.pixel_aspect_x = 1.0
        self.scene.render.pixel_aspect_y = 1.0

    def render(self, name: str, samples: int) -> Field:
        self.scene.cycles.samples = samples
        path = self.work / f'{name}.exr'
        self.scene.render.filepath = str(path)
        begun = time.time()
        bpy.ops.render.render(write_still=True)
        print(f'pass {name} {time.time() - begun:.1f} s', flush=True)
        return read_image(path)

    def shoot(self, name: str, width: float, height: float, px_w: int, px_h: int) -> tuple[Field, Field, Field]:
        self.frame(width, height, px_w, px_h)
        tree = self.material.node_tree
        tree.links.new(self.glow.outputs[0], self.output.inputs['Surface'])
        tree.links.new(self.tint.outputs['Color'], self.glow.inputs['Color'])
        color = self.render(f'{name}-tint', SAMPLES)
        tree.links.new(self.shift.outputs[0], self.glow.inputs['Color'])
        normal = self.render(f'{name}-normal', SAMPLES) * 2.0 - 1.0
        tree.links.new(self.chalk.outputs[0], self.output.inputs['Surface'])
        bounces = self.scene.cycles.max_bounces
        self.scene.cycles.max_bounces = 0
        ao = self.render(f'{name}-ao', AO_SAMPLES)[..., 0]
        self.scene.cycles.max_bounces = bounces
        return color, normal, ao


def bake_part(color: Field, normal: Field, ao: Field, rough: float) -> Sheet:
    sheet = blank_sheet(ao.shape[0], ao.shape[1], 0.5, rough)
    sheet.color = np.clip(color, 0.01, 0.95)
    sheet.slope = normal_to_slope(normal)
    sheet.ao = np.clip(ao, 0.0, 1.0)
    return sheet
