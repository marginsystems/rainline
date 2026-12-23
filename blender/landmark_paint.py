from __future__ import annotations

from dataclasses import dataclass
from typing import Callable, Union

import bpy

Tint = tuple[float, float, float]
Socket = bpy.types.NodeSocket
Shade = Union[Socket, float]
Colour = Union[Socket, Tint]
UP = (1.0, 1.0, 0.05)
SOOT: Tint = (0.12, 0.1, 0.08)
RUST: Tint = (0.25, 0.09, 0.032)
RUST_DARK: Tint = (0.1, 0.038, 0.018)


@dataclass(frozen=True)
class Recipe:
    base: Tint
    second: Tint
    rough: float = 0.6
    dirt: float = 0.35
    streak: float = 0.4
    rust: float = 0.0
    joint: tuple[float, float] | None = None
    joint_dark: float = 0.5
    joint_wide: float = 0.05
    tint: float = 0.0
    glow: Tint | None = None
    lit: float = 1.0
    cell: float = 1.7
    scale: float = 1.0


class Paint:
    def __init__(self, name: str) -> None:
        self.material = bpy.data.materials.new(name)
        self.material.use_nodes = True
        self.tree = self.material.node_tree
        self.tree.nodes.clear()
        self.target = self.node("ShaderNodeTexImage")
        self.output = self.node("ShaderNodeOutputMaterial")
        self.emission = self.node("ShaderNodeEmission")
        self.diffuse = self.node("ShaderNodeBsdfDiffuse")
        spots = self.node("ShaderNodeTexCoord")
        self.spot: Socket = spots.outputs["Object"]
        self.way: Socket = spots.outputs["Normal"]
        self.colour: Colour = (0.5, 0.5, 0.5)
        self.rough: Shade = 0.6
        self.glow: Colour = (0.0, 0.0, 0.0)

    def node(self, kind: str) -> bpy.types.Node:
        return self.tree.nodes.new(kind)

    def join(self, value: Shade | Colour, socket: Socket) -> None:
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif isinstance(value, tuple):
            socket.default_value = (*value, 1.0) if len(socket.default_value) == 4 else value
        else:
            socket.default_value = value

    def math(self, kind: str, a: Shade, b: Shade = 0.0, c: Shade = 0.0) -> Socket:
        node = self.node("ShaderNodeMath")
        node.operation = kind
        for value, socket in zip((a, b, c), node.inputs):
            self.join(value, socket)
        return node.outputs[0]

    def times(self, a: Shade, b: Shade) -> Socket:
        return self.math("MULTIPLY", a, b)

    def split(self, vector: Socket) -> tuple[Socket, Socket, Socket]:
        node = self.node("ShaderNodeSeparateXYZ")
        self.join(vector, node.inputs[0])
        return node.outputs[0], node.outputs[1], node.outputs[2]

    def merge(self, x: Shade, y: Shade, z: Shade) -> Socket:
        node = self.node("ShaderNodeCombineXYZ")
        for value, socket in zip((x, y, z), node.inputs):
            self.join(value, socket)
        return node.outputs[0]

    def stretched(self, stretch: Tint, shift: float) -> Socket:
        node = self.node("ShaderNodeVectorMath")
        node.operation = "MULTIPLY_ADD"
        self.join(self.spot, node.inputs[0])
        node.inputs[1].default_value = stretch
        node.inputs[2].default_value = (shift, shift * 1.7, shift * 0.61)
        return node.outputs[0]

    def noise(self, scale: float, detail: float = 3.0, stretch: Tint = (1.0, 1.0, 1.0), shift: float = 0.0, rough: float = 0.55) -> Socket:
        node = self.node("ShaderNodeTexNoise")
        self.join(self.stretched(stretch, shift), node.inputs["Vector"])
        node.inputs["Scale"].default_value = scale
        node.inputs["Detail"].default_value = detail
        node.inputs["Roughness"].default_value = rough
        return node.outputs[0]

    def scatter(self, vector: Socket) -> Socket:
        node = self.node("ShaderNodeTexWhiteNoise")
        node.noise_dimensions = "3D"
        self.join(vector, node.inputs["Vector"])
        return node.outputs["Value"]

    def level(self, value: Shade, low: float, high: float, a: float = 0.0, b: float = 1.0) -> Socket:
        node = self.node("ShaderNodeMapRange")
        node.interpolation_type = "SMOOTHSTEP"
        self.join(value, node.inputs["Value"])
        for name, number in (("From Min", low), ("From Max", high), ("To Min", a), ("To Max", b)):
            node.inputs[name].default_value = number
        return node.outputs["Result"]

    def mix(self, share: Shade, a: Colour, b: Colour, kind: str = "MIX") -> Socket:
        node = self.node("ShaderNodeMix")
        node.data_type = "RGBA"
        node.blend_type = kind
        node.clamp_factor = True
        self.join(share, node.inputs[0])
        self.join(a, node.inputs[6])
        self.join(b, node.inputs[7])
        return node.outputs[2]

    def bright(self, colour: Colour, gain: Shade) -> Socket:
        node = self.node("ShaderNodeVectorMath")
        node.operation = "SCALE"
        self.join(colour, node.inputs[0])
        self.join(gain, node.inputs["Scale"])
        return node.outputs[0]

    def picture(self, image: bpy.types.Image, vector: Socket, repeat: bool = True) -> bpy.types.Node:
        node = self.node("ShaderNodeTexImage")
        node.image = image
        node.extension = "REPEAT" if repeat else "CLIP"
        self.join(vector, node.inputs["Vector"])
        return node

    def layer(self, name: str) -> Socket:
        node = self.node("ShaderNodeUVMap")
        node.uv_map = name
        return node.outputs["UV"]

    def upright(self) -> Socket:
        _, _, z = self.split(self.way)
        return self.math("SUBTRACT", 1.0, self.math("ABSOLUTE", z))

    def across(self) -> Socket:
        x, y, _ = self.split(self.spot)
        nx, ny, _ = self.split(self.way)
        facing = self.math("GREATER_THAN", self.math("ABSOLUTE", nx), self.math("ABSOLUTE", ny))
        return self.math("ADD", self.times(facing, y), self.times(self.math("SUBTRACT", 1.0, facing), x))

    def show(self, kind: str, sun: Tint) -> None:
        surface = self.output.inputs["Surface"]
        if kind == "light":
            self.join(self.colour, self.diffuse.inputs["Color"])
            self.tree.links.new(self.diffuse.outputs[0], surface)
            return
        if kind == "colour":
            value: Colour = self.colour
        elif kind == "glow":
            value = self.glow
        else:
            node = self.node("ShaderNodeVectorMath")
            node.operation = "DOT_PRODUCT"
            geometry = self.node("ShaderNodeNewGeometry")
            self.join(geometry.outputs["Normal"], node.inputs[0])
            node.inputs[1].default_value = sun
            value = self.merge(self.rough, self.math("MAXIMUM", node.outputs["Value"], 0.0), 1.0)
        for link in list(self.emission.inputs["Color"].links):
            self.tree.links.remove(link)
        self.join(value, self.emission.inputs["Color"])
        self.tree.links.new(self.emission.outputs[0], surface)

    def aim(self, image: bpy.types.Image) -> None:
        self.target.image = image
        for node in self.tree.nodes:
            node.select = False
        self.target.select = True
        self.tree.nodes.active = self.target


def weathered(name: str, recipe: Recipe) -> Paint:
    paint = Paint(name)
    s = recipe.scale
    tone = paint.level(paint.noise(0.09 * s, 4.0), 0.36, 0.66)
    colour: Colour = paint.mix(tone, recipe.base, recipe.second)
    colour = paint.bright(colour, paint.level(paint.noise(1.6 * s, 5.0, shift=11.0), 0.25, 0.78, 0.88, 1.1))
    if recipe.joint is not None:
        _, _, z = paint.split(paint.spot)
        along, rise = paint.math("DIVIDE", paint.across(), recipe.joint[0]), paint.math("DIVIDE", z, recipe.joint[1])
        cell = paint.scatter(paint.merge(paint.math("FLOOR", along), paint.math("FLOOR", rise), 3.7))
        colour = paint.bright(colour, paint.math("ADD", 1.0 - recipe.tint / 2, paint.times(cell, recipe.tint)))
        near = [paint.math("LESS_THAN", paint.math("FRACT", value), recipe.joint_wide / size) for value, size in ((along, recipe.joint[0]), (rise, recipe.joint[1]))]
        seam = paint.times(paint.math("MAXIMUM", near[0], near[1]), recipe.joint_dark)
        colour = paint.mix(paint.times(seam, paint.upright()), colour, SOOT)
    upright = paint.upright()
    if recipe.dirt > 0:
        patch = paint.level(paint.noise(0.32 * s, 6.0, shift=5.0, rough=0.66), 0.46, 0.74)
        colour = paint.mix(paint.times(patch, recipe.dirt), colour, paint.bright(colour, 0.42))
    if recipe.streak > 0:
        runs = paint.level(paint.noise(1.9 * s, 4.0, UP, 23.0), 0.5, 0.72)
        where = paint.level(paint.noise(0.16 * s, 3.0, shift=31.0), 0.38, 0.62)
        colour = paint.mix(paint.times(paint.times(paint.times(runs, where), upright), recipe.streak), colour, SOOT)
    if recipe.rust > 0:
        spots = paint.level(paint.noise(1.15 * s, 8.0, shift=41.0, rough=0.7), 0.63, 0.71)
        runs = paint.times(paint.level(paint.noise(2.6 * s, 3.0, UP, 53.0), 0.57, 0.74), paint.level(paint.noise(0.21 * s, 3.0, shift=61.0), 0.48, 0.66))
        share = paint.times(paint.math("MAXIMUM", spots, paint.times(runs, upright)), recipe.rust)
        colour = paint.mix(share, colour, paint.mix(paint.noise(4.0, 4.0, shift=71.0), RUST_DARK, RUST))
        paint.rough = paint.math("ADD", recipe.rough, paint.times(share, 0.85 - recipe.rough))
    else:
        paint.rough = recipe.rough
    paint.rough = paint.math("ADD", paint.rough, paint.level(paint.noise(0.8 * s, 5.0, shift=83.0), 0.2, 0.8, -0.07, 0.09))
    paint.colour = colour
    if recipe.glow is not None:
        x, y, z = paint.split(paint.spot)
        cells = [paint.math("FLOOR", paint.math("DIVIDE", value, recipe.cell)) for value in (x, y, z)]
        chance = paint.scatter(paint.merge(*cells))
        lit = paint.math("LESS_THAN", chance, recipe.lit)
        gain = paint.times(lit, paint.level(paint.scatter(paint.merge(cells[2], cells[0], cells[1])), 0.0, 1.0, 0.45, 1.0))
        paint.glow = paint.bright(recipe.glow, gain)
    return paint


Finish = Callable[[Paint], None]


def mixed_shop(recipes: dict[str, Recipe], special: dict[str, Finish]) -> dict[str, Paint]:
    shop = {name: weathered(name, recipe) for name, recipe in recipes.items()}
    for name, change in special.items():
        if name not in shop:
            shop[name] = Paint(name)
        change(shop[name])
    return shop
