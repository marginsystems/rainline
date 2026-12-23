from __future__ import annotations

import math
import time
from pathlib import Path
from typing import Sequence

import bpy
import numpy as np
from mathutils import Vector

from landmark_bake import RANGE, turned
from landmark_charts import Vec
from landmark_mesh import Lattice

VIEW = {"wide": 1280, "tall": 720, "samples": 44}


def kept(name: str, picture: np.ndarray, plain: bool) -> bpy.types.Image:
    size = picture.shape[0]
    image = bpy.data.images.new(name, size, size, alpha=False, float_buffer=True)
    image.colorspace_settings.name = "Non-Color"
    flat = np.ones((size, size, 4), np.float32)
    flat[..., :3] = picture
    image.pixels.foreach_set(flat.ravel())
    image.update()
    image.pack()
    return image


def final_material(name: str, base: bpy.types.Image, orm: bpy.types.Image, night: bpy.types.Image | None, lattice: bool) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    output, surface = tree.nodes.new("ShaderNodeOutputMaterial"), tree.nodes.new("ShaderNodeBsdfPrincipled")
    tree.links.new(surface.outputs[0], output.inputs["Surface"])
    colour, rough = tree.nodes.new("ShaderNodeTexImage"), tree.nodes.new("ShaderNodeTexImage")
    colour.image, rough.image = base, orm
    tree.links.new(colour.outputs["Color"], surface.inputs["Base Color"])
    split = tree.nodes.new("ShaderNodeSeparateColor")
    tree.links.new(rough.outputs["Color"], split.inputs[0])
    tree.links.new(split.outputs[1], surface.inputs["Roughness"])
    if night is None:
        return material
    glow, gain = tree.nodes.new("ShaderNodeTexImage"), tree.nodes.new("ShaderNodeVectorMath")
    glow.image, gain.operation = night, "SCALE"
    gain.inputs["Scale"].default_value = RANGE["night"]
    tree.links.new(glow.outputs["Color"], gain.inputs[0])
    value = gain.outputs[0]
    if lattice:
        light, square, wide, total = tree.nodes.new("ShaderNodeAttribute"), tree.nodes.new("ShaderNodeVectorMath"), tree.nodes.new("ShaderNodeVectorMath"), tree.nodes.new("ShaderNodeVectorMath")
        light.attribute_name = "light"
        square.operation, wide.operation, total.operation = "MULTIPLY", "SCALE", "MULTIPLY"
        wide.inputs["Scale"].default_value = RANGE["lattice"]
        for socket in (square.inputs[0], square.inputs[1]):
            tree.links.new(light.outputs["Color"], socket)
        tree.links.new(square.outputs[0], wide.inputs[0])
        tree.links.new(wide.outputs[0], total.inputs[0])
        tree.links.new(value, total.inputs[1])
        value = total.outputs[0]
    tree.links.new(value, surface.inputs["Emission Color"])
    surface.inputs["Emission Strength"].default_value = 0.0
    return material


def lit(materials: Sequence[bpy.types.Material], strength: float) -> None:
    for material in materials:
        node = next(item for item in material.node_tree.nodes if item.type == "BSDF_PRINCIPLED")
        node.inputs["Emission Strength"].default_value = strength


def lattice_object(name: str, lattice: Lattice, light: np.ndarray, material: bpy.types.Material) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(turned(spot)) for spot in lattice.position], [], lattice.face)
    uv = np.array(lattice.uv, np.float32)[np.array(lattice.face, np.int32).reshape(-1)]
    mesh.uv_layers.new(name="atlas").data.foreach_set("uv", uv.ravel())
    layer = mesh.color_attributes.new("light", "FLOAT_COLOR", "POINT")
    layer.data.foreach_set("color", light.astype(np.float32).ravel())
    mesh.materials.append(material)
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def dressed(thing: bpy.types.Object, material: bpy.types.Material) -> None:
    thing.data.materials.clear()
    thing.data.materials.append(material)
    thing.data.polygons.foreach_set("material_index", np.zeros(len(thing.data.polygons), np.int32))
    thing.hide_render = False


def ground(size: float, height: float, colour: Vec, rough: float, wave: float, slope: Sequence[tuple[float, float]] = ()) -> bpy.types.Object:
    half, around = size / 2, 72
    mesh = bpy.data.meshes.new("ground")
    corners = [(-half, -half, height), (half, -half, height), (half, half, height), (-half, half, height)]
    faces: list[tuple[int, ...]] = [(0, 1, 2, 3)]
    if slope:
        corners = [(reach * math.cos(k / around * math.tau), reach * math.sin(k / around * math.tau), rise) for reach, rise in slope for k in range(around)]
        faces = [tuple(range(around))] + [(row * around + k, row * around + (k + 1) % around, (row + 1) * around + (k + 1) % around, (row + 1) * around + k) for row in range(len(slope) - 1) for k in range(around)]
    mesh.from_pydata(corners, [], faces)
    material = bpy.data.materials.new("ground")
    material.use_nodes = True
    tree = material.node_tree
    surface = next(item for item in tree.nodes if item.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = (*colour, 1.0)
    surface.inputs["Roughness"].default_value = rough
    if wave > 0:
        noise, bump, spots = tree.nodes.new("ShaderNodeTexNoise"), tree.nodes.new("ShaderNodeBump"), tree.nodes.new("ShaderNodeTexCoord")
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 0.35, 5.0
        bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = wave, 1.0
        tree.links.new(spots.outputs["Object"], noise.inputs["Vector"])
        tree.links.new(noise.outputs[0], bump.inputs["Height"])
        tree.links.new(bump.outputs[0], surface.inputs["Normal"])
    mesh.materials.append(material)
    thing = bpy.data.objects.new("ground", mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def bulbs(spots: Sequence[tuple[Vec, Vec, float]], strength: float) -> list[bpy.types.Object]:
    made: list[bpy.types.Object] = []
    for index, (spot, colour, size) in enumerate(spots):
        material = bpy.data.materials.new(f"bulb-{index}")
        material.use_nodes = True
        tree = material.node_tree
        tree.nodes.clear()
        glow, output = tree.nodes.new("ShaderNodeEmission"), tree.nodes.new("ShaderNodeOutputMaterial")
        glow.inputs["Color"].default_value, glow.inputs["Strength"].default_value = (*colour, 1.0), strength
        tree.links.new(glow.outputs[0], output.inputs["Surface"])
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=size, location=turned(spot))
        thing = bpy.context.object
        thing.data.materials.append(material)
        made.append(thing)
    return made


def sky(scene: bpy.types.Scene, path: Path, strength: float, turn: float) -> None:
    tree = scene.world.node_tree
    background = next(item for item in tree.nodes if item.type == "BACKGROUND")
    picture, place, spots = tree.nodes.new("ShaderNodeTexEnvironment"), tree.nodes.new("ShaderNodeMapping"), tree.nodes.new("ShaderNodeTexCoord")
    picture.image = bpy.data.images.load(str(path))
    place.inputs["Rotation"].default_value = (0.0, 0.0, turn)
    tree.links.new(spots.outputs["Generated"], place.inputs["Vector"])
    tree.links.new(place.outputs[0], picture.inputs["Vector"])
    tree.links.new(picture.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = strength


def shoot(scene: bpy.types.Scene, path: Path, eye: Vec, look: Vec, fov: float, exposure: float = 0.0) -> None:
    begun = time.time()
    if scene.camera is None:
        scene.camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
        scene.collection.objects.link(scene.camera)
    camera = scene.camera
    camera.data.sensor_fit, camera.data.angle, camera.data.clip_end = "VERTICAL", math.radians(fov), 6000.0
    camera.location = turned(eye)
    camera.rotation_mode = "QUATERNION"
    camera.rotation_quaternion = (Vector(turned(look)) - Vector(turned(eye))).to_track_quat("-Z", "Y")
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = VIEW["wide"], VIEW["tall"], 100
    scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.use_adaptive_sampling = VIEW["samples"], True, True
    scene.view_settings.view_transform, scene.view_settings.exposure = "AgX", exposure
    scene.render.image_settings.file_format, scene.render.image_settings.quality = "JPEG", 90
    scene.render.filepath = str(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print(f"{path.name}: {time.time() - begun:.0f} s", flush=True)
