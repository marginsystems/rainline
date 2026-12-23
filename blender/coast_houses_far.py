from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

from coast_houses_atlas import Field, blur, to_srgb, write_image
from coast_houses_bake import fresh_scene
from coast_houses_build import DOME_PROFILE, PERGOLA_HEIGHT, box_parts, stair_span
from coast_houses_mesh import Face, Solid, Spot, wall_pieces
from coast_houses_mass import SIDES, covers, free_spans, outline, roof_y, slopes_of, terrace, top_y, touches, volume_face
from coast_houses_plans import Plan
from coast_houses_plaster import STOREY
from coast_houses_scene import image_node, merge, solid_object

FAR_ATLAS = 2048
SUPER = 2
GUTTER = 2
ROOF_LIFT = 0.055
LOW_DENSITY = 0.42
HIDDEN_DENSITY = 0.25
CAGE = 0.46
HIT_FLOOR = 0.002
RAY = 1.7
AO_SHARE = 0.55
RECESS_FLOOR = 0.35
RECESS_KNEE = 0.6
COLOR_SAMPLES = 5
AO_SAMPLES = 40
FAR_DOME_SIDES = 8
FAR_DOME: tuple[int, ...] = (0, 1, 3, 5, 9)
UPWARD = Vector((0.0, 1.0, 0.0))


@dataclass
class Chart:
    origin: Vector
    across: Vector
    upward: Vector
    pieces: list[tuple[Spot, ...]]
    density: float
    x: int = 0
    y: int = 0

    @property
    def bounds(self) -> tuple[float, float, float, float]:
        spots = [s for piece in self.pieces for s in piece]
        return min(s[0] for s in spots), max(s[0] for s in spots), min(s[1] for s in spots), max(s[1] for s in spots)

    def pixels(self, scale: float) -> tuple[int, int]:
        a, b, c, d = self.bounds
        return max(2, math.ceil((b - a) * scale * self.density)) + 2 * GUTTER, max(2, math.ceil((d - c) * scale * self.density)) + 2 * GUTTER


@dataclass
class FarDraft:
    charts: list[Chart] = field(default_factory=list)

    def add(self, origin: Vector, across: Vector, upward: Vector, pieces: list[tuple[Spot, ...]], density: float = 1.0) -> None:
        if pieces:
            self.charts.append(Chart(origin, across, upward, pieces, density))

    def quad(self, corners: list[Vector], density: float = 1.0) -> None:
        across = (corners[1] - corners[0]).normalized()
        normal = (corners[1] - corners[0]).cross(corners[-1] - corners[0]).normalized()
        upward = normal.cross(across)
        spots = tuple(((c - corners[0]).dot(across), (c - corners[0]).dot(upward)) for c in corners)
        self.add(corners[0], across, upward, [spots], density)

    def box(self, x: tuple[float, float], y: tuple[float, float], z: tuple[float, float], density: float = 1.0, faces: str = 'tb+z-z+x-x') -> None:
        for side in SIDES:
            if side in faces:
                origin, along, _ = box_parts(x, z, side)
                length = x[1] - x[0] if side[1] == 'z' else z[1] - z[0]
                self.add(origin, along, UPWARD, [((0, y[0]), (length, y[0]), (length, y[1]), (0, y[1]))], density)
        if 't' in faces:
            self.quad([Vector((x[0], y[1], z[1])), Vector((x[1], y[1], z[1])), Vector((x[1], y[1], z[0])), Vector((x[0], y[1], z[0]))], density)
        if 'b' in faces:
            self.quad([Vector((x[0], y[0], z[0])), Vector((x[1], y[0], z[0])), Vector((x[1], y[0], z[1])), Vector((x[0], y[0], z[1]))], HIDDEN_DENSITY)


def far_walls(draft: FarDraft, plan: Plan, index: int) -> None:
    for side in SIDES:
        face = volume_face(plan.volumes[index], side)
        shape = outline(plan, index, side)
        left, right = min(u for u, _ in shape), max(u for u, _ in shape)
        split = [((left, 0.0), (right, 0.0))] if min(y for _, y in shape) < 0 else []
        pieces = wall_pieces(shape, [], covers(plan, index, side), split, [])
        draft.add(face.origin, face.along, UPWARD, [p for p in pieces if sum(y for _, y in p) > 0])
        draft.add(face.origin, face.along, UPWARD, [p for p in pieces if sum(y for _, y in p) <= 0], LOW_DENSITY)


def far_roof(draft: FarDraft, plan: Plan, index: int) -> None:
    volume = plan.volumes[index]
    for side, slope, over, verge in slopes_of(plan, index):
        lift = slope.normal * ROOF_LIFT
        if slope.hip_left:
            flat = math.hypot(slope.rise.x, slope.rise.z)
            a = slope.reach * flat
            top = [(slope.width - a, slope.reach), (a, slope.reach)] if slope.width - 2 * a > 0.05 else [(slope.width / 2, slope.reach)]
            piece: tuple[Spot, ...] = ((0.0, 0.0), (slope.width, 0.0), *top)
        else:
            piece = ((0.0, 0.0), (slope.width, 0.0), (slope.width, slope.reach), (0.0, slope.reach))
        draft.add(slope.left + lift, slope.along, slope.rise, [piece])
        if over <= 0.0:
            continue
        deep = over / math.hypot(slope.rise.x, slope.rise.z)
        inner = slope.rise * deep - slope.normal * 0.04
        low, high = slope.left + lift, slope.right + lift
        draft.quad([high, low, slope.left + inner, slope.right + inner], HIDDEN_DENSITY)
        if verge > 0.0:
            for corner, sign in ((slope.left, 1.0), (slope.right, -1.0)):
                a, b = corner + lift, corner + lift + slope.rise * slope.reach
                inward = slope.along * sign * verge - slope.normal * 0.09
                quad = [a, a + inward, b + inward, b]
                draft.quad(quad[::-1] if sign > 0 else quad, HIDDEN_DENSITY)
    if volume.roof == 'flat':
        x0, x1, z0, z1 = *volume.x, *volume.z
        y = top_y(volume)
        draft.quad([Vector((x0, y, z1)), Vector((x1, y, z1)), Vector((x1, y, z0)), Vector((x0, y, z0))], LOW_DENSITY)
        for side in SIDES:
            if touches(plan, index, side):
                continue
            face = volume_face(volume, side)
            blocks = [(c[0], c[1]) for c in covers(plan, index, side) if c[3] > y + 0.4]
            for low, high in free_spans(face.length, blocks):
                crest = y + volume.parapet
                draft.quad([face.at(low, crest, 0.0), face.at(high, crest, 0.0), face.at(high, crest, -0.2), face.at(low, crest, -0.2)], LOW_DENSITY)
                draft.quad([face.at(high, y, -0.2), face.at(low, y, -0.2), face.at(low, crest, -0.2), face.at(high, crest, -0.2)], LOW_DENSITY)


def far_extras(draft: FarDraft, plan: Plan) -> None:
    for chimney in plan.chimneys:
        half, deep = chimney.size / 2, chimney.size * 0.625
        base = roof_y(plan, chimney.x, chimney.z) - 0.35
        crest = base + 0.35 + chimney.top + (0.34 if chimney.tiled else 0.07)
        draft.box((chimney.x - half, chimney.x + half), (base, crest), (chimney.z - deep, chimney.z + deep), 1.0, 't+z-z+x-x')
    for balcony in plan.balconies:
        volume = plan.volumes[balcony.volume]
        face = volume_face(volume, balcony.side)
        u = volume.columns[balcony.side][balcony.column] * face.length
        y = balcony.storey * STOREY
        a, b, d = u - balcony.width / 2, u + balcony.width / 2, balcony.depth
        draft.quad([face.at(a, y - 0.13, d), face.at(b, y - 0.13, d), face.at(b, y, d), face.at(a, y, d)])
        draft.quad([face.at(a, y, d), face.at(b, y, d), face.at(b, y, 0), face.at(a, y, 0)], LOW_DENSITY)
        draft.quad([face.at(a, y - 0.13, 0), face.at(b, y - 0.13, 0), face.at(b, y - 0.13, d), face.at(a, y - 0.13, d)], LOW_DENSITY)
        draft.quad([face.at(a, y - 0.13, 0), face.at(a, y - 0.13, d), face.at(a, y, d), face.at(a, y, 0)], LOW_DENSITY)
        draft.quad([face.at(b, y - 0.13, d), face.at(b, y - 0.13, 0), face.at(b, y, 0), face.at(b, y, d)], LOW_DENSITY)
    for stairs in plan.stairs:
        face = volume_face(plan.volumes[stairs.volume], stairs.side)
        begin, landing, end = stair_span(plan, stairs)
        w, h = stairs.width, STOREY * stairs.storeys
        outer = Face(face.at(0, 0, w), face.along, face.out, face.length)
        draft.add(outer.origin, outer.along, UPWARD, [((begin, 0), (end, 0), (end, h), (landing, h))])
        draft.add(outer.origin, outer.along, UPWARD, [((begin, -7), (end, -7), (end, 0), (begin, 0))], LOW_DENSITY)
        draft.quad([face.at(begin, 0.1, w), face.at(landing, h, w), face.at(landing, h, 0), face.at(begin, 0.1, 0)], LOW_DENSITY)
        draft.quad([face.at(landing, h, w), face.at(end, h, w), face.at(end, h, 0), face.at(landing, h, 0)], LOW_DENSITY)
        draft.quad([face.at(end, -7, w), face.at(end, -7, 0), face.at(end, h, 0), face.at(end, h, w)], LOW_DENSITY)
        draft.quad([face.at(begin, -7, 0), face.at(begin, -7, w), face.at(begin, 0.1, w), face.at(begin, 0.1, 0)], LOW_DENSITY)
    if plan.pergola >= 0:
        x0, x1, z0, z1 = terrace(plan, plan.pergola)
        floor = top_y(plan.volumes[plan.pergola])
        x0, x1, z1 = x0 + 0.4, x1 - 0.4, z1 - 0.45
        z0 = max(z0 + 0.25, z1 - 3.1)
        y = floor + PERGOLA_HEIGHT + 0.2
        draft.box((x0 - 0.3, x1 + 0.3), (y - 0.16, y), (z0 - 0.2, z1 + 0.2), LOW_DENSITY)
        for x in (x0, x1):
            for z in (z0, z1):
                draft.box((x - 0.07, x + 0.07), (floor, y - 0.16), (z - 0.07, z + 0.07), LOW_DENSITY, '+z-z+x-x')
    for index, side, fraction, width, _ in plan.awnings:
        face = volume_face(plan.volumes[index], side)
        u = fraction * face.length
        a, b = u - width / 2, u + width / 2
        quad = [face.at(a, 2.3, 1.15), face.at(b, 2.3, 1.15), face.at(b, 2.95, 0.03), face.at(a, 2.95, 0.03)]
        draft.quad(quad)
        draft.quad([quad[1], quad[0], quad[3], quad[2]], HIDDEN_DENSITY)


def far_dome(draft: FarDraft, plan: Plan, index: int) -> None:
    volume = plan.volumes[index]
    middle = Vector(((volume.x[0] + volume.x[1]) / 2, top_y(volume) + 0.2, (volume.z[0] + volume.z[1]) / 2))
    reach = (volume.x[1] - volume.x[0]) / 2 + 0.1
    draft.box((middle.x - reach, middle.x + reach), (middle.y - 0.2, middle.y + 0.03), (middle.z - reach, middle.z + reach), LOW_DENSITY, 't+z-z+x-x')
    rings = [DOME_PROFILE[i] for i in FAR_DOME]
    for (r0, y0), (r1, y1) in zip(rings[:-1], rings[1:]):
        for k in range(FAR_DOME_SIDES):
            a, b = math.tau * k / FAR_DOME_SIDES, math.tau * (k + 1) / FAR_DOME_SIDES
            ways = [Vector((math.cos(t), 0, -math.sin(t))) for t in (a, b)]
            points = [middle + ways[0] * r0 + UPWARD * y0, middle + ways[1] * r0 + UPWARD * y0, middle + ways[1] * r1 + UPWARD * y1, middle + ways[0] * r1 + UPWARD * y1]
            draft.quad(points[:3] if r1 < 1e-6 else points, 0.8)


def build_far(plan: Plan) -> FarDraft:
    draft = FarDraft()
    for index, volume in enumerate(plan.volumes):
        far_walls(draft, plan, index)
        far_roof(draft, plan, index)
        if volume.roof == 'dome':
            far_dome(draft, plan, index)
    far_extras(draft, plan)
    return draft


def try_pack(charts: list[Chart], scale: float) -> bool:
    size = FAR_ATLAS
    skyline: list[tuple[int, int, int]] = [(0, 0, size)]
    for chart in sorted(charts, key=lambda c: (-c.pixels(scale)[1], -c.pixels(scale)[0])):
        w, h = chart.pixels(scale)
        best: tuple[int, int, int] | None = None
        for i, (x, _, _) in enumerate(skyline):
            if x + w > size:
                continue
            level, reach, k = 0, 0, i
            while reach < w:
                level = max(level, skyline[k][1])
                reach = skyline[k][0] + skyline[k][2] - x
                k += 1
            if level + h <= size and (best is None or level < best[0]):
                best = (level, x, i)
        if best is None:
            return False
        level, x, _ = best
        chart.x, chart.y = x, level
        fresh: list[tuple[int, int, int]] = []
        for sx, sy, sw in skyline:
            if sx + sw <= x or sx >= x + w:
                fresh.append((sx, sy, sw))
                continue
            if sx < x:
                fresh.append((sx, sy, x - sx))
            if sx + sw > x + w:
                fresh.append((x + w, sy, sx + sw - x - w))
        fresh.append((x, level + h, w))
        skyline = sorted(fresh)
    return True


def pack(drafts: list[FarDraft]) -> float:
    charts = [chart for draft in drafts for chart in draft.charts]
    low, high = 4.0, 40.0
    for _ in range(9):
        middle = (low + high) / 2
        low, high = (middle, high) if try_pack(charts, middle) else (low, middle)
    try_pack(charts, low)
    return low


def far_solid(draft: FarDraft, scale: float) -> Solid:
    position: list[Vector] = []
    normal: list[Vector] = []
    uv: list[tuple[float, float]] = []
    index: list[int] = []
    for chart in draft.charts:
        a, b, c, d = chart.bounds
        w, h = chart.pixels(scale)
        out = chart.across.cross(chart.upward).normalized()
        seen: dict[tuple[int, int], int] = {}
        for piece in chart.pieces:
            spots: list[int] = []
            for u, v in piece:
                key = (round(u * 1000), round(v * 1000))
                if key not in seen:
                    seen[key] = len(position)
                    position.append(chart.origin + chart.across * u + chart.upward * v)
                    normal.append(out)
                    s = chart.x + GUTTER + (u - a) / max(b - a, 1e-6) * (w - 2 * GUTTER)
                    t = chart.y + GUTTER + (v - c) / max(d - c, 1e-6) * (h - 2 * GUTTER)
                    uv.append((s / FAR_ATLAS, t / FAR_ATLAS))
                spots.append(seen[key])
            for i in range(1, len(spots) - 1):
                index += [spots[0], spots[i], spots[i + 1]]
    count = len(position)
    return Solid(
        np.array(position, np.float32), np.array(normal, np.float32), np.array(uv, np.float32), np.ones(count, np.float32), np.zeros(count, np.float32),
        np.ones(count, np.float32), np.array(index, np.uint32),
    )


def source_material(work: Path) -> tuple[bpy.types.Material, dict[str, bpy.types.NodeSocket], bpy.types.NodeSocket, bpy.types.NodeSocket]:
    material = bpy.data.materials.new('source')
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    output = tree.nodes.new('ShaderNodeOutputMaterial')
    glow = tree.nodes.new('ShaderNodeEmission')
    shader = tree.nodes.new('ShaderNodeBsdfDiffuse')
    base = image_node(tree, work / 'house-base.webp', False)
    normal = image_node(tree, work / 'house-normal.webp', True)
    masks = tree.nodes.new('ShaderNodeAttribute')
    masks.attribute_name = 'masks'
    bump = tree.nodes.new('ShaderNodeNormalMap')
    tree.links.new(normal.outputs[0], bump.inputs['Color'])
    tree.links.new(bump.outputs[0], shader.inputs['Normal'])
    tree.links.new(base.outputs[0], glow.inputs['Color'])
    tree.links.new(glow.outputs[0], output.inputs['Surface'])
    return material, {'base': base.outputs[0], 'masks': masks.outputs['Color'], 'glow': glow.outputs[0], 'shader': shader.outputs[0]}, glow.inputs['Color'], output.inputs['Surface']


def fill_gaps(pixels: Field, mask: Field) -> Field:
    out = pixels * mask[..., None]
    weight = mask.copy()
    done, solid = out.copy(), mask.copy()
    for spread in (1.0, 2.5, 7.0, 20.0):
        soft = np.stack([blur(out[..., c], (spread, spread)) for c in range(out.shape[2])], -1)
        share = np.maximum(blur(weight, (spread, spread)), 0.0)
        ready = (solid < 0.5) & (share > 0.02)
        done[ready] = soft[ready] / share[ready][..., None]
        solid[ready] = 1.0
    done[solid < 0.5] = out[mask > 0.5].mean(0)
    return done


def halve(pixels: Field) -> Field:
    h, w = pixels.shape[0] // SUPER, pixels.shape[1] // SUPER
    return pixels.reshape(h, SUPER, w, SUPER, -1).mean((1, 3))


def settle(pixels: Field, hit: Field) -> Field:
    share = halve(hit)[..., 0]
    small = halve(pixels * hit[..., None]) / np.maximum(share, 1e-3)[..., None]
    return fill_gaps(small.astype(np.float32), (share > 0.2).astype(np.float32))


def bake_far(near: list[Solid], far: list[Solid], work: Path) -> None:
    scene = fresh_scene()
    material, sockets, color_in, surface_in = source_material(work)
    tree = material.node_tree
    source = solid_object(merge(near), 'near', material)
    target_material = bpy.data.materials.new('target')
    target_material.use_nodes = True
    target = solid_object(merge(far), 'far', target_material)
    size = FAR_ATLAS * SUPER
    image = bpy.data.images.new('bake', size, size, alpha=True, float_buffer=True, is_data=True)
    node = target_material.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    target_material.node_tree.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    source.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    scene.world.light_settings.distance = 3.0

    def run(kind: str, samples: int) -> Field:
        scene.cycles.samples = samples
        image.pixels.foreach_set(np.zeros(size * size * 4, np.float32))
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=CAGE, max_ray_distance=RAY, margin=0, use_clear=True, normal_space='TANGENT')
        flat = np.empty(size * size * 4, np.float32)
        image.pixels.foreach_get(flat)
        return flat.reshape(size, size, 4)

    raw = run('EMIT', COLOR_SAMPLES)
    hit = (raw[..., :3].max(-1) > HIT_FLOOR).astype(np.float32)
    print('far coverage', float(hit.mean()))
    base = settle(raw[..., :3], hit)
    tree.links.new(sockets['masks'], color_in)
    masks = settle(run('EMIT', COLOR_SAMPLES)[..., :3], hit)
    ao = settle(run('AO', AO_SAMPLES)[..., :1], hit)
    tree.links.new(sockets['shader'], surface_in)
    normal = settle(run('NORMAL', COLOR_SAMPLES)[..., :3], hit) * 2.0 - 1.0
    shade = np.clip(ao[..., 0], 0.0, 1.0)
    deep = RECESS_FLOOR + (1.0 - RECESS_FLOOR) * np.clip(shade / RECESS_KNEE, 0.0, 1.0)
    base = base * ((1.0 - AO_SHARE + AO_SHARE * shade) * deep)[..., None]
    normal = normal / np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-4)
    write_image(work / 'far-base.webp', to_srgb(base), 90)
    write_image(work / 'far-normal.webp', normal * 0.5 + 0.5, 90)
    write_image(work / 'far-mask.webp', np.stack([np.clip(masks[..., 0], 0, 1), shade, np.clip(masks[..., 2], 0, 1)], -1), 90)
