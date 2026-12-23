from __future__ import annotations

import math
import random
import time
from dataclasses import dataclass
from typing import Any, Sequence

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from landmark_charts import Vec
from landmark_mesh import STRIP, Lattice, Model, Solid
from landmark_paint import Paint, Recipe

SAMPLES = {"colour": 12, "rough": 4, "glow": 12, "occlusion": 80, "sun": 40, "lamps": 110}
RANGE = {"night": 2.5, "lattice": 4.0}
RAYS = {"count": 26, "inset": 0.03, "share": (0.14, 0.86), "faint": 0.012}
SPOT = {"wide": 2.62, "blend": 0.55}
STEEL = {"step": 5, "rust": (0.21, 0.08, 0.03)}


@dataclass(frozen=True)
class Lamp:
    at: Vec
    way: Vec
    colour: Vec
    power: float
    radius: float = 0.4


def flipped(points: np.ndarray) -> np.ndarray:
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], -1)


def turned(spot: Vec) -> Vector:
    return Vector((spot[0], -spot[2], spot[1]))


def fresh() -> bpy.types.Scene:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.seed = 5
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("air")
    scene.world.use_nodes = True
    return scene


def air(scene: bpy.types.Scene, colour: Vec, strength: float) -> None:
    node = next(item for item in scene.world.node_tree.nodes if item.type == "BACKGROUND")
    for link in list(node.inputs["Color"].links):
        scene.world.node_tree.links.remove(link)
    node.inputs["Color"].default_value = (*colour, 1.0)
    node.inputs["Strength"].default_value = strength


def solid_object(name: str, solid: Solid, model: Model, shop: dict[str, Paint]) -> bpy.types.Object:
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(flipped(solid.corners).tolist(), [], solid.faces.tolist())
    mesh.polygons.foreach_set("use_smooth", np.ones(len(solid.faces), bool))
    for paint in model.paints:
        mesh.materials.append(shop[paint].material)
    mesh.polygons.foreach_set("material_index", solid.paint)
    for layer, data in (("atlas", solid.uv), ("sheet", solid.sheet)):
        mesh.uv_layers.new(name=layer).data.foreach_set("uv", data.ravel())
    mesh.normals_split_custom_set(flipped(solid.normals).tolist())
    mesh.uv_layers.active = mesh.uv_layers["atlas"]
    mesh.update()
    thing = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(thing)
    return thing


class Bench:
    def __init__(self, scene: bpy.types.Scene, model: Model, shop: dict[str, Paint], things: dict[str, bpy.types.Object], sun: Vec) -> None:
        self.scene, self.model, self.shop, self.things, self.sun = scene, model, shop, things, turned(sun).normalized()
        self.ids = np.zeros((model.size, model.size), np.int32)
        for index, (x, y, wide, tall) in enumerate(model.rects):
            self.ids[max(y - 1, 0):y + tall + 1, max(x - 1, 0):x + wide + 1] = index + 1
        self.lamps: list[bpy.types.Object] = []
        light = bpy.data.lights.new("sun", "SUN")
        light.energy, light.angle = math.pi, 0.02
        self.star = bpy.data.objects.new("sun", light)
        self.star.rotation_mode = "QUATERNION"
        self.star.rotation_quaternion = self.sun.to_track_quat("Z", "Y")
        scene.collection.objects.link(self.star)
        self.star.hide_render = True

    def bake(self, name: str, show: str, groups: Sequence[str], kind: str, passes: set[str], near: Sequence[str] | None = None) -> np.ndarray:
        begun = time.time()
        size = self.model.size
        image = bpy.data.images.new(name, size, size, alpha=True, float_buffer=True)
        image.colorspace_settings.name = "Non-Color"
        image.generated_color = (0.0, 0.0, 0.0, 0.0)
        for paint in self.shop.values():
            paint.show(show, tuple(self.sun))
            paint.aim(image)
        self.scene.cycles.samples = SAMPLES[name]
        seen = set(near if near is not None else self.things)
        for group, thing in self.things.items():
            thing.hide_render = group not in seen
        for group in groups:
            thing = self.things[group]
            for other in self.scene.objects:
                other.select_set(False)
            thing.select_set(True)
            bpy.context.view_layer.objects.active = thing
            bpy.ops.object.bake(type=kind, pass_filter=passes, margin=0, use_clear=False, target="IMAGE_TEXTURES", uv_layer="atlas")
        flat = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(flat)
        bpy.data.images.remove(image)
        print(f"{self.model.name} {name} {','.join(groups)}: {time.time() - begun:.0f} s", flush=True)
        return flat.reshape(size, size, 4)[..., :3].copy()

    def hang(self, lamps: Sequence[Lamp]) -> None:
        for index, lamp in enumerate(lamps):
            light = bpy.data.lights.new(f"lamp-{index}", "SPOT")
            light.energy, light.color, light.shadow_soft_size = lamp.power, lamp.colour, lamp.radius
            light.spot_size, light.spot_blend = SPOT["wide"], SPOT["blend"]
            thing = bpy.data.objects.new(f"lamp-{index}", light)
            thing.location = turned(lamp.at)
            thing.rotation_mode = "QUATERNION"
            thing.rotation_quaternion = turned(lamp.way).to_track_quat("-Z", "Y")
            self.scene.collection.objects.link(thing)
            self.lamps.append(thing)

    def light(self, star: bool, lamps: bool) -> None:
        self.star.hide_render = not star
        for lamp in self.lamps:
            lamp.hide_render = not lamps

    def smoothed(self, picture: np.ndarray, mask: np.ndarray, rounds: int) -> np.ndarray:
        for _ in range(rounds):
            total, weight = picture * mask[..., None] * 2.0, mask.astype(np.float32) * 2.0
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
                same = (np.roll(self.ids, (dy, dx), (0, 1)) == self.ids) & np.roll(mask, (dy, dx), (0, 1)) & mask
                share = same * (1.0 if dy == 0 or dx == 0 else 0.7)
                total += np.roll(picture, (dy, dx), (0, 1)) * share[..., None]
                weight += share
            picture = np.where(mask[..., None], total / np.maximum(weight, 1e-6)[..., None], picture).astype(np.float32)
        return picture


def filled(picture: np.ndarray, mask: np.ndarray) -> np.ndarray:
    levels: list[tuple[np.ndarray, np.ndarray]] = [(picture * mask[..., None], mask.astype(np.float32))]
    while levels[-1][1].shape[0] > 1:
        value, weight = levels[-1]
        half = value.shape[0] // 2
        levels.append((value.reshape(half, 2, half, 2, 3).sum((1, 3)), weight.reshape(half, 2, half, 2).sum((1, 3))))
    value, weight = levels[-1]
    current = value / np.maximum(weight, 1e-6)[..., None]
    for value, weight in reversed(levels[:-1]):
        wide = np.repeat(np.repeat(current, 2, 0), 2, 1)
        current = np.where(weight[..., None] > 0, value / np.maximum(weight, 1e-6)[..., None], wide)
    return current.astype(np.float32)


def strip_rows(model: Model, recipes: dict[str, Recipe], colour: np.ndarray, rough: np.ndarray) -> None:
    chance = np.random.default_rng(31)
    for index, paint in enumerate(model.strips):
        recipe, low = recipes[paint], index * STRIP["tall"]
        coarse = np.interp(np.arange(model.size), np.arange(0, model.size + STEEL["step"], STEEL["step"]), chance.random(model.size // STEEL["step"] + 2)[: len(np.arange(0, model.size + STEEL["step"], STEEL["step"]))])
        slow = np.interp(np.arange(model.size), np.linspace(0, model.size, 90), chance.random(90))
        share = np.clip(slow * 0.7 + coarse * 0.3, 0, 1)[:, None]
        row = np.array(recipe.base) * (1 - share) + np.array(recipe.second) * share
        rust = (np.clip((coarse * 0.6 + slow * 0.7 - 0.86) / 0.16, 0, 1) * recipe.rust)[:, None]
        row = row * (1 - rust) + np.array(STEEL["rust"]) * rust
        colour[low : low + STRIP["tall"]] = row[None]
        rough[low : low + STRIP["tall"]] = np.clip(recipe.rough + rust[:, 0] * 0.25, 0, 1)[None]


def tree_of(things: Sequence[bpy.types.Object]) -> BVHTree:
    points: list[Vector] = []
    faces: list[tuple[int, ...]] = []
    for thing in things:
        base = len(points)
        points += [thing.matrix_world @ corner.co for corner in thing.data.vertices]
        faces += [tuple(base + corner for corner in face.vertices) for face in thing.data.polygons]
    return BVHTree.FromPolygons(points, faces, all_triangles=True)


def falloff(way: Vector, lamp: Lamp) -> float:
    lean = way.dot(turned(lamp.way).normalized())
    edge = math.cos(SPOT["wide"] / 2)
    share = max(0.0, min(1.0, (lean - edge) / max((1 - edge) * SPOT["blend"], 1e-6)))
    return share * share * (3 - 2 * share)


def shine(tree: BVHTree, spot: Vector, way: Vector, lamps: Sequence[Lamp]) -> Vector:
    found: list[tuple[float, Lamp, Vector, float]] = []
    for lamp in lamps:
        reach = turned(lamp.at) - spot
        far = reach.length
        if far < 0.2:
            continue
        reach /= far
        lean = max(0.0, way.dot(reach))
        value = lamp.power / (4 * math.pi) * lean / (far * far) * falloff(-reach, lamp) / math.pi
        if value > 0:
            found.append((value, lamp, reach, far))
    total = Vector((0.0, 0.0, 0.0))
    if not found:
        return total
    best = max(item[0] for item in found)
    for value, lamp, reach, far in found:
        if value < best * RAYS["faint"] or tree.ray_cast(spot, reach, far - 1.2)[0] is not None:
            continue
        total += Vector(lamp.colour) * value
    return total


def bar_light(tree: BVHTree, lattice: Lattice, lamps: Sequence[Lamp], gain: float, metres: float, ambient: Vec, place: Any) -> np.ndarray:
    begun, chance = time.time(), random.Random(19)
    fan: list[tuple[float, float, float]] = []
    for i in range(int(RAYS["count"])):
        high, spin = (i + 0.5) / RAYS["count"], i * 2.399963
        fan.append((math.cos(spin) * math.sqrt(high), math.sin(spin) * math.sqrt(high), math.sqrt(1 - high)))
    made = np.ones((len(lattice.position), 4), np.float32)
    for index, (start, end, flat, half) in enumerate(lattice.span):
        a, b, way = place @ turned(start), place @ turned(end), (place.to_3x3() @ turned(flat)).normalized()
        side = way.orthogonal().normalized()
        over = way.cross(side)
        for pair, share in enumerate(RAYS["share"]):
            spot = a.lerp(b, share) + way * (half + RAYS["inset"])
            open_ = sum(1 for x, y, z in fan if tree.ray_cast(spot, side * x + over * y + way * z, metres * (0.6 + 0.4 * chance.random()))[0] is None) / len(fan)
            light = shine(tree, spot, way, lamps) * gain + Vector(ambient) * open_ if lamps else Vector((0.0, 0.0, 0.0))
            for corner in (0, 1):
                made[index * 4 + pair * 2 + corner] = (*(math.sqrt(min(1.0, light[i] / RANGE["lattice"])) for i in range(3)), open_)
    print(f"bars: {len(lattice.span)} faces, {time.time() - begun:.0f} s", flush=True)
    return made


def compare(tree: BVHTree, solid: Solid, paints: set[int], picture: np.ndarray, lamps: Sequence[Lamp]) -> float:
    chance, size = np.random.default_rng(3), picture.shape[0]
    pool = np.nonzero(np.isin(solid.paint, list(paints)))[0]
    ratios: list[float] = []
    for at in chance.permutation(pool)[:900]:
        middle = solid.corners[solid.faces[at]].mean(0)
        way = turned(tuple(solid.normals[at * 3])).normalized()
        guess = shine(tree, turned(tuple(middle)) + way * 0.04, way, lamps)
        u, v = solid.uv[at * 3 : at * 3 + 3].mean(0)
        real = picture[min(int(v * size), size - 1), min(int(u * size), size - 1)]
        if guess[0] > 0.02 and real[0] > 0.0:
            ratios.append(float(real[0] / guess[0]))
    value = float(np.median(ratios)) if ratios else 1.0
    print(f"baked light against the sum of lamps: {value:.3f} from {len(ratios)} places", flush=True)
    return value
