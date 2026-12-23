from __future__ import annotations

from collections.abc import Callable, Sequence

import bpy
import numpy as np

Value = float | tuple[float, ...] | bpy.types.NodeSocket
Paint = dict[str, Value]
Line = Sequence[tuple[float, float]]

LETTERS: dict[str, list[Line]] = {
    'A': [[(0.04, 0), (0.44, 1), (0.56, 1), (0.96, 0)], [(0.2, 0.3), (0.8, 0.3)]],
    'U': [[(0.09, 1), (0.09, 0.36), (0.14, 0.17), (0.28, 0.04), (0.5, 0), (0.72, 0.04), (0.86, 0.17), (0.91, 0.36), (0.91, 1)]],
    'R': [[(0.09, 0), (0.09, 1), (0.6, 1), (0.8, 0.94), (0.89, 0.75), (0.8, 0.56), (0.6, 0.5), (0.09, 0.5)], [(0.5, 0.5), (0.92, 0)]],
    'O': [[(0.5, 1), (0.24, 0.94), (0.1, 0.78), (0.06, 0.5), (0.1, 0.22), (0.24, 0.06), (0.5, 0), (0.76, 0.06), (0.9, 0.22), (0.94, 0.5), (0.9, 0.78), (0.76, 0.94), (0.5, 1)]],
}
NAME = 'AURORA'
LETTER = {'wide': 5.0, 'tall': 4.7, 'step': 5.72, 'half': 0.43, 'top': 60.0}
BOOSTER_CARD = {'left': -5.4, 'low': 0.0, 'wide': 10.8, 'tall': 66.0, 'density': 31.0}
SHIP_CARD = {'left': -5.0, 'low': 0.0, 'wide': 10.0, 'tall': 45.0, 'density': 45.0}
FLAG = ((0.02, 0.24, 0.09), (0.78, 0.78, 0.75), (0.5, 0.03, 0.03))


def strokes(card: dict[str, float], lines: Sequence[Line], half: float) -> np.ndarray:
    columns, rows = round(card['wide'] * card['density']), round(card['tall'] * card['density'])
    x = card['left'] + (np.arange(columns) + 0.5) / card['density']
    y = card['low'] + (np.arange(rows) + 0.5) / card['density']
    found = np.zeros((rows, columns), np.float32)
    for line in lines:
        for (ax, ay), (bx, by) in zip(line, line[1:]):
            near_x = (x > min(ax, bx) - half * 2) & (x < max(ax, bx) + half * 2)
            near_y = (y > min(ay, by) - half * 2) & (y < max(ay, by) + half * 2)
            if not near_x.any() or not near_y.any():
                continue
            gx, gy = np.meshgrid(x[near_x], y[near_y])
            long = max((bx - ax) ** 2 + (by - ay) ** 2, 1e-9)
            share = np.clip(((gx - ax) * (bx - ax) + (gy - ay) * (by - ay)) / long, 0, 1)
            away = np.hypot(gx - ax - share * (bx - ax), gy - ay - share * (by - ay))
            block = np.ix_(near_y, near_x)
            found[block] = np.maximum(found[block], np.clip((half - away) * card['density'] + 0.5, 0, 1))
    return found


def patch(card: dict[str, float], left: float, low: float, wide: float, tall: float) -> np.ndarray:
    columns, rows = round(card['wide'] * card['density']), round(card['tall'] * card['density'])
    x = card['left'] + (np.arange(columns) + 0.5) / card['density']
    y = card['low'] + (np.arange(rows) + 0.5) / card['density']
    inside = np.minimum(np.minimum(x - left, left + wide - x)[None], np.minimum(y - low, low + tall - y)[:, None])
    return np.clip(inside * card['density'] + 0.5, 0, 1).astype(np.float32)


def booster_card() -> np.ndarray:
    lines = [[(LETTER['wide'] * (x - 0.5), LETTER['top'] - LETTER['step'] * i - LETTER['tall'] * (1 - y)) for x, y in line] for i, letter in enumerate(NAME) for line in LETTERS[letter]]
    dark = strokes(BOOSTER_CARD, lines, LETTER['half'])
    marks = np.zeros_like(dark)
    for x, y in ((-3.6, 6.4), (3.4, 9.6), (-3.3, 15.4), (3.5, 19.1)):
        marks = np.maximum(marks, patch(BOOSTER_CARD, x - 0.35, y, 0.7, 0.5) - patch(BOOSTER_CARD, x - 0.27, y + 0.08, 0.54, 0.34))
    return np.stack([dark, marks, np.zeros_like(dark), np.ones_like(dark)], -1)


def ship_card() -> np.ndarray:
    lit = np.zeros((round(SHIP_CARD['tall'] * SHIP_CARD['density']), round(SHIP_CARD['wide'] * SHIP_CARD['density'])), np.float32)
    dark = lit.copy()
    for k in range(-2, 3):
        x = k * 1.02
        lit = np.maximum(lit, patch(SHIP_CARD, x - 0.42, 36.3 - abs(k) * 0.14, 0.84, 1.15))
        dark = np.maximum(dark, patch(SHIP_CARD, x - 0.54, 36.18 - abs(k) * 0.14, 1.08, 1.4))
    for y in (27.6, 30.4):
        for k in range(-4, 5):
            spot = [(k * 0.82, y), (k * 0.82, y + 0.12)]
            lit = np.maximum(lit, strokes(SHIP_CARD, [spot], 0.21))
            dark = np.maximum(dark, strokes(SHIP_CARD, [spot], 0.29))
    for x, y in ((-1.35, 40.3), (-1.0, 40.75), (1.0, 40.75), (1.35, 40.3), (-1.7, 39.5), (1.7, 39.5), (-3.1, 4.2), (-3.1, 3.5), (3.1, 4.2), (3.1, 3.5)):
        dark = np.maximum(dark, strokes(SHIP_CARD, [[(x, y), (x, y + 0.1)]], 0.15))
    door = patch(SHIP_CARD, 2.35, 32.3, 1.5, 2.3) - patch(SHIP_CARD, 2.45, 32.4, 1.3, 2.1)
    seams = [[(-0.05, 6.0), (-0.05, 25.4)], [(-2.9, 6.0), (2.9, 6.0)], [(-2.9, 25.4), (2.9, 25.4)], [(-2.9, 6.0), (-2.9, 25.4)], [(2.9, 6.0), (2.9, 25.4)], [(-2.9, 15.7), (2.9, 15.7)]]
    return np.stack([np.maximum(dark, door), lit, strokes(SHIP_CARD, seams, 0.045), np.ones_like(dark)], -1)


def picture(name: str, pixels: np.ndarray) -> bpy.types.Image:
    image = bpy.data.images.new(name, pixels.shape[1], pixels.shape[0], alpha=True, float_buffer=True)
    image.colorspace_settings.name = 'Non-Color'
    image.pixels.foreach_set(pixels.astype(np.float32).ravel())
    image.update()
    return image


class Graph:
    def __init__(self, material: bpy.types.Material) -> None:
        material.use_nodes = True
        self.tree = material.node_tree
        self.tree.nodes.clear()
        coordinate = self.node('ShaderNodeTexCoord')
        self.place = coordinate.outputs['Object']
        self.x, self.back, self.up = self.split(self.place)
        self.lean_x, self.lean_back, self.lean_up = self.split(coordinate.outputs['Normal'])
        world = self.split(self.node('ShaderNodeNewGeometry').outputs['Position'])
        self.sea = world[2]

    def node(self, kind: str) -> bpy.types.Node:
        return self.tree.nodes.new(kind)

    def set(self, socket: bpy.types.NodeSocket, value: Value) -> None:
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        elif isinstance(value, tuple) and len(value) == 3 and socket.type == 'RGBA':
            socket.default_value = (*value, 1.0)
        else:
            socket.default_value = value

    def split(self, vector: Value) -> tuple[bpy.types.NodeSocket, bpy.types.NodeSocket, bpy.types.NodeSocket]:
        node = self.node('ShaderNodeSeparateXYZ')
        self.set(node.inputs[0], vector)
        return node.outputs[0], node.outputs[1], node.outputs[2]

    def join(self, x: Value, y: Value, z: Value) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeCombineXYZ')
        for socket, value in zip(node.inputs, (x, y, z)):
            self.set(socket, value)
        return node.outputs[0]

    def math(self, operation: str, *values: Value) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeMath')
        node.operation = operation
        for socket, value in zip(node.inputs, values):
            self.set(socket, value)
        return node.outputs[0]

    def add(self, a: Value, b: Value) -> bpy.types.NodeSocket:
        return self.math('ADD', a, b)

    def times(self, a: Value, b: Value) -> bpy.types.NodeSocket:
        return self.math('MULTIPLY', a, b)

    def most(self, a: Value, b: Value) -> bpy.types.NodeSocket:
        return self.math('MAXIMUM', a, b)

    def ramp(self, value: Value, low: float, high: float, start: float = 0.0, end: float = 1.0) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeMapRange')
        node.interpolation_type = 'SMOOTHSTEP'
        for socket, each in zip(node.inputs, (value, low, high, start, end)):
            self.set(socket, each)
        return node.outputs[0]

    def mix(self, share: Value, a: Value, b: Value) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeMixRGB')
        for socket, value in zip(node.inputs, (share, a, b)):
            self.set(socket, value)
        return node.outputs[0]

    def blend(self, share: Value, a: Value, b: Value) -> bpy.types.NodeSocket:
        return self.add(self.times(a, self.math('SUBTRACT', 1.0, share)), self.times(b, share))

    def stretch(self, scale: tuple[float, float, float], vector: Value | None = None) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeVectorMath')
        node.operation = 'MULTIPLY'
        self.set(node.inputs[0], self.place if vector is None else vector)
        self.set(node.inputs[1], scale)
        return node.outputs[0]

    def noise(self, scale: tuple[float, float, float], detail: float = 4.0, vector: Value | None = None) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeTexNoise')
        self.set(node.inputs['Vector'], self.stretch(scale, vector))
        node.inputs['Scale'].default_value = 1.0
        node.inputs['Detail'].default_value = detail
        node.inputs['Roughness'].default_value = 0.6
        return node.outputs[0]

    def chance(self, x: Value, y: Value) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeTexWhiteNoise')
        node.noise_dimensions = '3D'
        self.set(node.inputs['Vector'], self.join(self.math('FLOOR', x), self.math('FLOOR', y), 3.3))
        return node.outputs[0]

    def line(self, value: Value, share: float) -> bpy.types.NodeSocket:
        away = self.math('ABSOLUTE', self.math('SUBTRACT', self.math('FRACT', value), 0.5))
        return self.ramp(away, 0.5 - share, 0.5 - share * 0.4)

    def card(self, image: bpy.types.Image, card: dict[str, float]) -> tuple[bpy.types.NodeSocket, bpy.types.NodeSocket, bpy.types.NodeSocket]:
        node = self.node('ShaderNodeTexImage')
        node.image = image
        node.extension = 'CLIP'
        across = self.math('DIVIDE', self.math('SUBTRACT', self.x, card['left']), card['wide'])
        up = self.math('DIVIDE', self.math('SUBTRACT', self.up, card['low']), card['tall'])
        self.set(node.inputs[0], self.join(across, up, 0.0))
        shown = self.ramp(self.back, 0.3, -0.3)
        split = self.node('ShaderNodeSeparateColor')
        self.set(split.inputs[0], node.outputs[0])
        return self.times(split.outputs[0], shown), self.times(split.outputs[1], shown), self.times(split.outputs[2], shown)

    def corners(self, reach: float) -> bpy.types.NodeSocket:
        node = self.node('ShaderNodeAmbientOcclusion')
        node.samples = 6
        node.inputs['Distance'].default_value = reach
        return self.ramp(node.outputs['AO'], 0.35, 0.95, 1.0, 0.0)


def hull(g: Graph, card: bpy.types.Image) -> Paint:
    angle = g.math('ARCTAN2', g.x, g.back)
    ring = g.math('DIVIDE', g.up, 1.86)
    panel = g.add(g.times(angle, 0.955), g.times(g.math('FLOOR', ring), 0.5))
    tone = g.chance(panel, ring)
    steel = g.mix(tone, (0.40, 0.395, 0.38), (0.56, 0.55, 0.53))
    steel = g.mix(g.times(g.noise((0.9, 0.9, 0.09)), 0.5), steel, (0.34, 0.33, 0.31))
    welds = g.most(g.line(ring, 0.035), g.times(g.line(panel, 0.012), 0.6))
    steel = g.mix(g.times(welds, 0.62), steel, (0.17, 0.155, 0.14))
    heat = g.times(g.ramp(g.up, 7.5, 0.6), g.ramp(g.noise((0.5, 0.5, 0.22)), 0.3, 0.7, 0.55, 1.0))
    steel = g.mix(g.times(heat, 0.75), steel, (0.30, 0.195, 0.10))
    frost = g.times(g.times(g.ramp(g.up, 8.0, 10.2), g.ramp(g.up, 21.4, 20.0)), g.ramp(g.noise((0.7, 0.7, 0.16), 7.0), 0.36, 0.62))
    paint = g.ramp(g.up, 22.0, 22.08)
    white = g.mix(g.times(g.ramp(g.noise((1.3, 1.3, 0.05), 6.0), 0.5, 0.78), 0.4), (0.80, 0.80, 0.775), (0.52, 0.51, 0.48))
    white = g.mix(g.times(g.line(g.math('DIVIDE', g.up, 7.44), 0.008), 0.55), white, (0.30, 0.30, 0.29))
    letters, marks, _ = g.card(card, BOOSTER_CARD)
    band = g.times(g.ramp(g.up, 22.7, 22.74), g.ramp(g.up, 23.9, 23.86))
    red = g.times(g.ramp(g.up, 24.3, 24.34), g.ramp(g.up, 24.9, 24.86))
    crown = g.ramp(g.up, 63.3, 63.36)
    colour = g.mix(g.times(frost, 0.86), steel, (0.80, 0.83, 0.85))
    colour = g.mix(paint, colour, white)
    colour = g.mix(g.most(g.most(letters, g.times(marks, 0.8)), g.most(band, crown)), colour, (0.028, 0.031, 0.038))
    colour = g.mix(red, colour, (0.42, 0.036, 0.022))
    soot = g.times(g.ramp(g.up, 24.0, 0.0), g.ramp(g.noise((1.7, 1.7, 0.045), 7.0), 0.42, 0.8))
    colour = g.mix(g.times(soot, 0.62), colour, (0.045, 0.040, 0.036))
    bare = g.times(g.math('SUBTRACT', 1.0, paint), g.math('SUBTRACT', 1.0, g.most(frost, soot)))
    rough = g.blend(bare, 0.46, g.add(0.24, g.times(tone, 0.16)))
    height = g.add(g.times(welds, 0.6), g.times(g.noise((0.45, 0.45, 0.3), 2.0), 0.5))
    return {'colour': colour, 'rough': rough, 'metal': g.times(bare, 0.92), 'height': height, 'bump': 0.05}


def tiles(g: Graph) -> bpy.types.NodeSocket:
    row = g.math('DIVIDE', g.up, 0.62)
    column = g.add(g.math('DIVIDE', g.math('ADD', g.x, g.times(g.back, 0.7)), 0.62), g.times(g.math('FLOOR', row), 0.5))
    tone = g.mix(g.chance(column, row), (0.018, 0.018, 0.021), (0.046, 0.045, 0.047))
    return g.mix(g.times(g.most(g.line(row, 0.06), g.line(column, 0.06)), 0.7), tone, (0.095, 0.092, 0.088))


def quilt(g: Graph, white: Value) -> bpy.types.NodeSocket:
    row = g.math('DIVIDE', g.up, 0.96)
    column = g.add(g.math('DIVIDE', g.math('ADD', g.x, g.times(g.back, 0.7)), 1.28), g.times(g.math('FLOOR', row), 0.5))
    toned = g.mix(g.times(g.chance(column, row), 0.34), white, (0.58, 0.575, 0.55))
    return g.mix(g.times(g.most(g.line(row, 0.035), g.line(column, 0.028)), 0.34), toned, (0.27, 0.265, 0.25))


def ship(g: Graph, card: bpy.types.Image) -> Paint:
    front = g.math('ABSOLUTE', g.math('ARCTAN2', g.x, g.math('MULTIPLY', g.back, -1.0)))
    edge = g.add(1.62, g.times(g.ramp(g.up, 30.0, 44.0), -0.72))
    belly = g.ramp(g.math('SUBTRACT', front, edge), -0.008, 0.008)
    white = g.mix(g.times(g.ramp(g.noise((1.4, 1.4, 0.07), 6.0), 0.48, 0.78), 0.32), (0.83, 0.83, 0.81), (0.56, 0.55, 0.52))
    dark, lit, seams = g.card(card, SHIP_CARD)
    white = g.mix(g.times(seams, 0.55), quilt(g, white), (0.25, 0.25, 0.25))
    red = g.times(g.ramp(g.up, 23.9, 23.94), g.ramp(g.up, 24.5, 24.46))
    stripes = white
    for k, tint in enumerate(FLAG):
        left = -4.05 + k * 0.62
        inside = g.times(g.times(g.ramp(g.x, left, left + 0.02), g.ramp(g.x, left + 0.64, left + 0.62)), g.times(g.ramp(g.up, 20.4, 20.42), g.ramp(g.up, 21.7, 21.68)))
        stripes = g.mix(g.times(inside, g.ramp(g.back, 0.0, -0.2)), stripes, tint)
    colour = g.mix(g.most(dark, g.ramp(g.up, 42.55, 42.6)), g.mix(red, stripes, (0.42, 0.036, 0.022)), (0.025, 0.026, 0.03))
    colour = g.mix(lit, colour, (0.045, 0.05, 0.058))
    skirt = g.ramp(g.up, 1.5, 1.44)
    colour = g.mix(g.math('MAXIMUM', belly, skirt), colour, tiles(g))
    glow = g.times(lit, g.math('SUBTRACT', 1.0, belly))
    return {'colour': colour, 'rough': g.blend(belly, 0.36, 0.62), 'metal': 0.0, 'height': g.times(seams, 0.5), 'bump': 0.03, 'glow': g.mix(glow, (0.0, 0.0, 0.0), (1.0, 0.72, 0.44)), 'power': 7.5}


def wing(g: Graph, _: bpy.types.Image) -> Paint:
    across = g.math('ABSOLUTE', g.x)
    inner = g.math('SUBTRACT', 37.5, g.times(g.math('SUBTRACT', across, 3.2), 5.0))
    outer = g.math('SUBTRACT', 25.5, g.times(g.math('SUBTRACT', across, 5.6), 2.932))
    lead = g.math('MINIMUM', g.most(inner, -50.0), outer)
    edge = g.ramp(g.math('SUBTRACT', g.up, lead), -1.75, -1.68)
    under = g.ramp(g.lean_back, -0.02, 0.04)
    white = g.mix(g.times(g.ramp(g.noise((0.8, 0.8, 0.12), 6.0), 0.48, 0.8), 0.35), (0.81, 0.81, 0.79), (0.54, 0.53, 0.50))
    white = quilt(g, white)
    flaps = g.times(g.most(g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', g.up, 3.1)), 0.10, 0.05), g.times(g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', across, 8.1)), 0.10, 0.05), g.ramp(g.up, 3.1, 3.0))), g.ramp(across, 11.6, 11.5))
    colour = g.mix(g.times(flaps, 0.85), white, (0.06, 0.06, 0.065))
    stripe = g.times(g.ramp(g.math('SUBTRACT', g.up, lead), -2.62, -2.58), g.ramp(g.math('SUBTRACT', g.up, lead), -2.18, -2.22))
    colour = g.mix(stripe, colour, (0.42, 0.036, 0.022))
    colour = g.mix(g.most(edge, under), colour, tiles(g))
    return {'colour': colour, 'rough': g.blend(g.most(edge, under), 0.38, 0.6), 'metal': 0.0, 'height': g.times(flaps, -0.5), 'bump': 0.04}


def worn(base: tuple[float, float, float], dirt: tuple[float, float, float], rust: float, rough: float, metal: float = 0.0, reach: float = 1.4) -> Callable[[Graph, bpy.types.Image], Paint]:
    def paint(g: Graph, _: bpy.types.Image) -> Paint:
        blotch = g.noise((0.35, 0.35, 0.12), 6.0)
        colour = g.mix(g.ramp(blotch, 0.3, 0.75), base, tuple(v * 0.74 for v in base))
        colour = g.mix(g.times(g.ramp(g.noise((2.1, 2.1, 0.16), 6.0), 0.5, 0.8), 0.45), colour, dirt)
        colour = g.mix(g.times(g.corners(reach), 0.62), colour, dirt)
        if rust > 0:
            spots = g.times(g.ramp(g.noise((1.1, 1.1, 0.5), 8.0), 0.62 - rust * 0.25, 0.8), min(1.0, 0.4 + rust))
            colour = g.mix(spots, colour, g.mix(blotch, (0.10, 0.040, 0.018), (0.26, 0.115, 0.045)))
        return {'colour': colour, 'rough': rough, 'metal': metal, 'height': blotch, 'bump': 0.02}
    return paint


def concrete(g: Graph, _: bpy.types.Image) -> Paint:
    blotch = g.noise((0.3, 0.3, 0.3), 7.0)
    colour = g.mix(blotch, (0.27, 0.26, 0.235), (0.44, 0.43, 0.395))
    colour = g.mix(g.times(g.ramp(g.noise((1.6, 1.6, 0.06), 7.0), 0.46, 0.76), 0.5), colour, (0.14, 0.13, 0.115))
    ragged = g.add(g.sea, g.times(g.noise((0.7, 0.7, 0.7), 5.0), 2.2))
    colour = g.mix(g.times(g.ramp(ragged, 5.4, 4.2), 0.55), colour, (0.16, 0.155, 0.13))
    colour = g.mix(g.ramp(ragged, 3.5, 2.6), colour, (0.030, 0.034, 0.022))
    return {'colour': colour, 'rough': g.blend(g.ramp(ragged, 3.8, 2.6), 0.86, 0.42), 'metal': 0.0, 'height': blotch, 'bump': 0.05}


def mast(g: Graph, _: bpy.types.Image) -> Paint:
    band = g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.math('DIVIDE', g.up, 33.0)), 0.5)), 0.2492, 0.2508)
    colour = g.mix(band, (0.46, 0.045, 0.022), (0.72, 0.715, 0.69))
    colour = g.mix(g.times(g.ramp(g.noise((1.4, 1.4, 0.12), 6.0), 0.48, 0.8), 0.4), colour, (0.24, 0.17, 0.12))
    return {'colour': colour, 'rough': 0.55, 'metal': 0.0, 'height': 0.0, 'bump': 0.0}


def house(g: Graph, _: bpy.types.Image) -> Paint:
    along = g.add(g.x, g.back)
    column, row = g.math('DIVIDE', along, 1.9), g.math('DIVIDE', g.math('SUBTRACT', g.up, 21.4), 3.1)
    window = g.times(g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', column), 0.5)), 0.36, 0.33), g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', row), 0.55)), 0.25, 0.22))
    window = g.times(g.times(window, g.ramp(g.lean_up, 0.4, 0.3)), g.ramp(g.up, 30.2, 30.0))
    walls = worn((0.50, 0.485, 0.44), (0.22, 0.20, 0.175), 0.12, 0.7)(g, _)
    lit = g.times(window, g.ramp(g.chance(column, row), 0.34, 0.36))
    warm = g.mix(g.chance(g.add(column, 40.0), row), (1.0, 0.60, 0.28), (0.95, 0.88, 0.72))
    return {**walls, 'colour': g.mix(window, walls['colour'], (0.05, 0.055, 0.06)), 'glow': g.mix(lit, (0.0, 0.0, 0.0), warm), 'power': 5.0}


def cabin(g: Graph, _: bpy.types.Image) -> Paint:
    walls = worn((0.68, 0.68, 0.655), (0.34, 0.32, 0.29), 0.05, 0.5)(g, _)
    away = g.math('ABSOLUTE', g.math('SUBTRACT', g.sea, 129.9))
    window = g.times(g.ramp(away, 0.62, 0.56), g.ramp(g.math('ABSOLUTE', g.lean_up), 0.4, 0.3))
    posts = g.ramp(g.math('ABSOLUTE', g.math('SUBTRACT', g.math('FRACT', g.math('DIVIDE', g.add(g.x, g.back), 1.3)), 0.5)), 0.44, 0.42)
    window = g.times(window, posts)
    return {**walls, 'colour': g.mix(window, walls['colour'], (0.06, 0.065, 0.07)), 'glow': g.mix(window, (0.0, 0.0, 0.0), (0.95, 0.86, 0.68)), 'power': 5.0}


def bell(g: Graph, _: bpy.types.Image) -> Paint:
    colour = g.mix(g.ramp(g.up, -1.6, 0.9), (0.20, 0.135, 0.085), (0.34, 0.31, 0.28))
    colour = g.mix(g.times(g.noise((2.0, 2.0, 0.7), 5.0), 0.6), colour, (0.09, 0.075, 0.065))
    return {'colour': colour, 'rough': 0.38, 'metal': 0.85, 'height': 0.0, 'bump': 0.0}


def lamp(_: Graph, __: bpy.types.Image) -> Paint:
    return {'colour': (0.7, 0.7, 0.68), 'rough': 0.3, 'metal': 0.0, 'height': 0.0, 'bump': 0.0, 'glow': (1.0, 0.95, 0.86), 'power': 12.0}


PAINTS: dict[str, Callable[[Graph, bpy.types.Image], Paint]] = {
    'hull': hull, 'ship': ship, 'wing': wing, 'concrete': concrete, 'mast': mast, 'house': house, 'cabin': cabin, 'bell': bell, 'lamp': lamp,
    'dark': worn((0.030, 0.030, 0.032), (0.075, 0.068, 0.060), 0.0, 0.52),
    'leg': worn((0.66, 0.66, 0.64), (0.16, 0.145, 0.13), 0.0, 0.42),
    'deck': worn((0.155, 0.162, 0.168), (0.075, 0.066, 0.056), 0.42, 0.72),
    'frame': worn((0.47, 0.48, 0.48), (0.19, 0.155, 0.125), 0.30, 0.56),
    'tank': worn((0.76, 0.765, 0.75), (0.33, 0.30, 0.265), 0.14, 0.42),
    'pipe': worn((0.56, 0.565, 0.56), (0.21, 0.19, 0.165), 0.12, 0.38, 0.35),
    'crane': worn((0.60, 0.335, 0.030), (0.17, 0.115, 0.055), 0.30, 0.5),
    'soot': worn((0.060, 0.054, 0.047), (0.022, 0.020, 0.018), 0.22, 0.86),
    'galv': worn((0.40, 0.415, 0.425), (0.17, 0.155, 0.14), 0.18, 0.5, 0.45),
    'arm': worn((0.43, 0.44, 0.45), (0.15, 0.13, 0.11), 0.26, 0.55),
}
