from __future__ import annotations

import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

from coast_houses_atlas import (
    DOORS, FLOOR, PANES, PORTALS, REED, ROOF, SHUTTERS, STRIPS, TILE_PITCH, TILE_ROW, Field, Region, Sheet, blank_sheet,
    cloud, mix, paste, profile_normals, ridge_points, save_sheet, slopes, smooth, tile_points,
)
from coast_houses_bake import Bench, HighMesh, Tint, bake_part, set_world
from coast_houses_plaster import flat_strips, stone_sheet, swatches, wall_sheet

TILE_TONES: tuple[Tint, ...] = (
    (0.400, 0.238, 0.158), (0.350, 0.190, 0.120), (0.455, 0.305, 0.215), (0.285, 0.162, 0.110), (0.415, 0.268, 0.195), (0.375, 0.225, 0.140),
    (0.330, 0.215, 0.155), (0.445, 0.262, 0.165),
)
COVER_HALF = (0.084, 0.070)
COVER_RISE = 0.074
PAN_HALF = 0.088
TILE_LAP = 0.075
TILE_STEP = 0.022
ARC_STEPS = 12
PAINTS: tuple[Tint, ...] = ((0.040, 0.082, 0.058), (0.150, 0.205, 0.165), (0.115, 0.062, 0.036), (0.155, 0.180, 0.190))
LEAF = (0.5, 1.5)
SLAT_PITCH = 0.046
SLAT_TILT = 0.72
WOODS: tuple[Tint, ...] = ((0.155, 0.080, 0.042), (0.048, 0.092, 0.066), (0.200, 0.205, 0.190), (0.120, 0.075, 0.048))
PORTAL_WOODS: tuple[Tint, ...] = ((0.140, 0.078, 0.045), (0.052, 0.098, 0.074), (0.260, 0.275, 0.265))
ROOM_DEPTH = 2.4
ROOM_SAMPLES = 192
GLASS_ROUGH = 0.10
SOFFIT_PITCH = 0.5


def arc_tile(mesh: HighMesh, x: float, y: float, length: float, half: tuple[float, float], rise: float, base: float, sign: float, tint: Tint, yaw: float, lift: float) -> None:
    rows: list[list[Vector]] = []
    for step in range(5):
        s = step / 4
        radius = half[0] + (half[1] - half[0]) * s
        row: list[Vector] = []
        for i in range(ARC_STEPS + 1):
            angle = math.pi * (1.0 - i / ARC_STEPS)
            dx = radius * math.cos(angle)
            dz = sign * rise * (radius / half[0]) * math.sin(angle)
            along = s * length
            row.append(Vector((x + dx - yaw * (along - length / 2), y + along + yaw * dx, base + dz + lift * (1.0 - s))))
        rows.append(row)
    mesh.grid(rows, tint)


def vary(rng: np.random.Generator, tone: Tint, low: float, high: float) -> Tint:
    gain = float(rng.uniform(low, high))
    return tone[0] * gain, tone[1] * gain, tone[2] * gain


def low_normal_u(width: int, ppm: float) -> tuple[Field, Field]:
    points = tile_points()
    normals = profile_normals(points, True)
    x = ((np.arange(width) + 0.5) / ppm) % TILE_PITCH
    nx = np.interp(x, points[:, 0], normals[:, 0])
    nz = np.interp(x, points[:, 0], normals[:, 1])
    scale = np.hypot(nx, nz)
    return (nx / scale).astype(np.float32)[None, :], (nz / scale).astype(np.float32)[None, :]


def tile_roof(bench: Bench) -> Sheet:
    rng = np.random.default_rng(401)
    mesh = HighMesh()
    mesh.grid([[Vector((-1, -1, -0.03)), Vector((ROOF.width + 1, -1, -0.03))], [Vector((-1, ROOF.height + 1, -0.03)), Vector((ROOF.width + 1, ROOF.height + 1, -0.03))]], (0.07, 0.05, 0.04))
    columns = round(ROOF.width / TILE_PITCH)
    rows = round(ROOF.height / TILE_ROW)
    column_tone = rng.uniform(0.92, 1.08, columns + 2)
    for c in range(-1, columns + 1):
        for r in range(-1, rows + 1):
            tone = vary(rng, TILE_TONES[int(rng.integers(len(TILE_TONES)))], 0.84, 1.14)
            tone = vary(rng, tone, float(column_tone[c + 1]), float(column_tone[c + 1]) + 0.01)
            y = r * TILE_ROW + float(rng.normal(0, 0.012))
            arc_tile(mesh, (c + 0.5) * TILE_PITCH + float(rng.normal(0, 0.0035)), y, TILE_ROW + TILE_LAP, COVER_HALF, COVER_RISE, 0.004, 1.0, tone, float(rng.normal(0, 0.016)), TILE_STEP + float(rng.uniform(0, 0.006)))
            shade = vary(rng, TILE_TONES[int(rng.integers(len(TILE_TONES)))], 0.62, 0.86)
            arc_tile(mesh, c * TILE_PITCH, y + 0.10, TILE_ROW + TILE_LAP, (PAN_HALF, PAN_HALF * 0.9), 0.052, 0.052, -1.0, shade, 0.0, TILE_STEP * 0.7)
    mesh.build('roof', bench.material, smooth=True)
    color, normal, ao = bench.shoot('roof', ROOF.width, ROOF.height, ROOF.w, ROOF.h)
    bench.clear()
    nx, nz = low_normal_u(ROOF.w, ROOF.ppm)
    local = np.stack([normal[..., 0] * nz - normal[..., 2] * nx, normal[..., 1], normal[..., 0] * nx + normal[..., 2] * nz], -1)
    h, w, ppm = ROOF.h, ROOF.w, ROOF.ppm
    drift = cloud(h, w, 411, (1.3 * ppm, 1.6 * ppm))
    spots = cloud(h, w, 412, (0.045 * ppm, 0.05 * ppm), 1.2)
    grit = cloud(h, w, 413, (0.02 * ppm, 0.02 * ppm), 1.0)
    color = color * (1.0 + 0.07 * drift + 0.05 * grit)[..., None]
    lichen = smooth(spots + 0.55 * drift, 1.35, 1.9)
    color = mix(color, (0.42, 0.38, 0.28), 0.55 * lichen)
    soot = smooth(cloud(h, w, 414, (0.10 * ppm, 1.4 * ppm), 1.3) + 0.4 * drift, 0.5, 2.3)
    color = mix(color, color * 0.52, 0.6 * soot)
    color = mix(color, (0.10, 0.085, 0.055), 0.5 * smooth(0.55 - ao, 0.0, 0.4) * smooth(spots, -0.5, 1.0))
    sheet = bake_part(color, local, ao, 0.88)
    sheet.slope = np.clip(sheet.slope, -2.4, 2.4) + slopes((0.0007 * grit + 0.0010 * lichen).astype(np.float32), ppm)
    return sheet


def ridge_strip(bench: Bench) -> Sheet:
    region = STRIPS['ridge']
    rng = np.random.default_rng(421)
    mesh = HighMesh()
    pitch = 0.4
    middle = region.height / 2
    mesh.grid([[Vector((-1, -1, -0.004)), Vector((region.width + 1, -1, -0.004))], [Vector((-1, 1.4, -0.004)), Vector((region.width + 1, 1.4, -0.004))]], (0.40, 0.35, 0.28))
    for i in range(-1, round(region.width / pitch) + 1):
        tone = vary(rng, TILE_TONES[int(rng.integers(len(TILE_TONES)))], 0.86, 1.12)
        rows: list[list[Vector]] = []
        jitter = float(rng.normal(0, 0.004))
        for step in range(5):
            s = step / 4
            radius = 0.158 - 0.018 * s
            rows.append([Vector((i * pitch + s * (pitch + 0.06), middle + jitter + radius * math.cos(math.pi * k / 14), 0.104 * math.sin(math.pi * k / 14) + 0.018 * (1 - s))) for k in range(15)])
        mesh.grid([list(row) for row in zip(*rows)][::-1], tone)
    mesh.build('ridge', bench.material, smooth=True)
    color, normal, ao = bench.shoot('ridge', region.width, region.height, region.w, region.h)
    bench.clear()
    normal = np.where(normal[..., 2:3] < 0.0, -normal, normal)
    points = ridge_points()
    normals = profile_normals(points, False)
    y = (np.arange(region.h) + 0.5) / region.ppm - middle
    ny = np.interp(y, points[:, 0], normals[:, 0])
    nz = np.interp(y, points[:, 0], normals[:, 1])
    scale = np.hypot(ny, nz)
    ny, nz = (ny / scale)[:, None], (nz / scale)[:, None]
    local = np.stack([normal[..., 0], normal[..., 1] * nz - normal[..., 2] * ny, normal[..., 1] * ny + normal[..., 2] * nz], -1).astype(np.float32)
    grit = cloud(region.h * 2, region.w, 422, (4.0, 4.0), 1.0)[: region.h]
    sheet = bake_part(color * (1.0 + 0.07 * grit)[..., None], local, ao, 0.88)
    sheet.slope = np.clip(sheet.slope, -2.0, 2.0)
    return sheet


def soffit_strip(bench: Bench) -> Sheet:
    region = STRIPS['soffit']
    rng = np.random.default_rng(431)
    mesh = HighMesh()
    for i in range(round(region.width / 0.5) + 1):
        for k in range(4):
            mesh.box((i * 0.5 + 0.25, 0.0625 + 0.125 * k, -0.02), (0.497, 0.119, 0.03), vary(rng, (0.225, 0.158, 0.108), 0.75, 1.15))
    for i in range(round(region.width / SOFFIT_PITCH)):
        mesh.box((i * SOFFIT_PITCH + 0.2, 0.22, 0.045), (0.085, 0.5, 0.10), vary(rng, (0.185, 0.125, 0.083), 0.8, 1.15))
    mesh.build('soffit', bench.material, 0.006)
    color, normal, ao = bench.shoot('soffit', region.width, region.height, region.w, region.h)
    bench.clear()
    grain = cloud(region.h * 2, region.w, 432, (30.0, 3.0), 1.1)[: region.h]
    return bake_part(color * (1.0 + 0.08 * grain)[..., None], normal, ao, 0.86)


def floor_sheet(bench: Bench) -> Sheet:
    rng = np.random.default_rng(441)
    mesh = HighMesh()
    mesh.box((FLOOR.width / 2, FLOOR.height / 2, -0.03), (FLOOR.width + 2, FLOOR.height + 2, 0.04), (0.26, 0.22, 0.17))
    for i in range(int(FLOOR.width / 0.3) + 2):
        for k in range(int(FLOOR.height / 0.3) + 2):
            tone = vary(rng, ((0.36, 0.205, 0.14), (0.40, 0.25, 0.175), (0.32, 0.18, 0.125))[int(rng.integers(3))], 0.8, 1.15)
            mesh.box((i * 0.3, k * 0.3, 0.0), (0.284, 0.284, 0.03), tone, (float(rng.normal(0, 0.012)), float(rng.normal(0, 0.012)), 0.0))
    mesh.build('floor', bench.material, 0.006)
    color, normal, ao = bench.shoot('floor', FLOOR.width, FLOOR.height, FLOOR.w, FLOOR.h)
    bench.clear()
    dirt = smooth(cloud(FLOOR.h, FLOOR.w, 442, (60.0, 60.0)), -0.2, 2.2)
    return bake_part(mix(color, (0.17, 0.15, 0.115), 0.55 * dirt), normal, ao, 0.85)


def leaf_louvre(mesh: HighMesh, x: float, rng: np.random.Generator, rails: tuple[float, ...], broken: int) -> None:
    w, h = LEAF
    gap = 0.006
    grey: Tint = (1.0, 1.0, 1.0)
    for side in (0.031 + gap, w - 0.031 - gap):
        mesh.box((x + side, h / 2, 0.0), (0.058, h - gap, 0.036), vary(rng, grey, 0.92, 1.04))
    edges = [0.045, *rails, h - 0.04]
    for y in edges:
        mesh.box((x + w / 2, y, -0.001), (w - 0.12, 0.078, 0.032), vary(rng, grey, 0.92, 1.04))
    lost = {int(rng.integers(3, 28)) for _ in range(broken)}
    index = 0
    for low, high in zip(edges[:-1], edges[1:]):
        count = int((high - low - 0.085) / SLAT_PITCH)
        for i in range(count):
            index += 1
            y = low + 0.0425 + (high - low - 0.085) * (i + 0.5) / count
            if index in lost:
                continue
            tilt = SLAT_TILT + float(rng.normal(0, 0.03)) + (0.7 if broken and rng.random() < 0.05 else 0.0)
            mesh.box((x + w / 2, y, -0.004), (w - 0.115, 0.050, 0.008), vary(rng, grey, 0.86, 1.08), (-tilt, 0.0, float(rng.normal(0, 0.003))))
    mesh.box((x + w / 2, h / 2, -0.04), (w - 0.02, h - 0.02, 0.006), (0.10, 0.10, 0.10))


def leaf_plank(mesh: HighMesh, x: float, rng: np.random.Generator) -> None:
    w, h = LEAF
    for i in range(5):
        mesh.box((x + (i + 0.5) * w / 5, h / 2, -0.006), (w / 5 - 0.006, h - 0.01, 0.022), vary(rng, (1.0, 1.0, 1.0), 0.84, 1.08))
    for y in (0.24, 0.75, 1.27):
        mesh.box((x + w / 2, y, 0.014), (w - 0.05, 0.085, 0.022), vary(rng, (1.0, 1.0, 1.0), 0.9, 1.05))
    for y in (0.24, 1.27):
        mesh.box((x + w / 2 - 0.05, y, 0.028), (w - 0.12, 0.03, 0.006), (0.35, 0.33, 0.31))


def shutter_set(bench: Bench) -> list[Sheet]:
    rng = np.random.default_rng(451)
    mesh = HighMesh()
    leaf_louvre(mesh, 0.0, rng, (0.72,), 0)
    leaf_louvre(mesh, 0.5, rng, (0.72,), 1)
    leaf_louvre(mesh, 1.0, rng, (0.52,), 0)
    leaf_louvre(mesh, 1.5, rng, (0.50, 0.98), 2)
    leaf_louvre(mesh, 2.0, rng, (), 0)
    leaf_plank(mesh, 2.5, rng)
    mesh.build('leaves', bench.material, 0.003)
    region = SHUTTERS['shutter-0']
    color, normal, ao = bench.shoot('leaves', 3.0, LEAF[1], region.w * 6, region.h)
    bench.clear()
    h, w = ao.shape
    sheets: list[Sheet] = []
    for index, paint in enumerate(PAINTS):
        grain = cloud(h, w, 460 + index, (2.0, 40.0), 1.1)
        fade = cloud(h, w, 470 + index, (30.0, 70.0))
        chips = smooth(cloud(h, w, 480 + index, (5.0, 11.0), 1.1) + 0.5 * fade, 1.85, 2.1) * smooth(ao, 0.45, 0.8)
        coat = np.asarray(paint, np.float32) * (color * (1.0 + 0.06 * grain[..., None])) * (1.0 + 0.14 * fade)[..., None]
        coat = mix(coat, coat * 0.6 + 0.055, 0.45 * smooth(fade, 0.1, 1.8))
        coat = mix(coat, np.asarray((0.30, 0.25, 0.19), np.float32), 0.8 * chips)
        coat *= (0.45 + 0.55 * ao)[..., None]
        part = bake_part(coat, normal, ao, 0.66)
        part.slope = np.clip(part.slope, -1.8, 1.8)
        for k in range(6):
            cut = slice(k * region.w, (k + 1) * region.w)
            sheets.append(Sheet(part.color[:, cut], part.slope[:, cut], part.rough[:, cut], part.ao[:, cut], part.metal[:, cut]))
    return sheets


def plank_door(mesh: HighMesh, x: float, w: float, h: float, tone: Tint, planks: int, rng: np.random.Generator) -> None:
    for i in range(planks):
        mesh.box((x + (i + 0.5) * w / planks, h / 2, 0.0), (w / planks - 0.007, h, 0.03), vary(rng, tone, 0.78, 1.14))
    for y in (0.28, h * 0.5, h - 0.34):
        mesh.box((x + w / 2, y, 0.026), (w - 0.04, 0.11, 0.026), vary(rng, tone, 0.85, 1.05))
        for i in range(planks):
            mesh.box((x + (i + 0.5) * w / planks, y, 0.042), (0.016, 0.016, 0.01), (0.05, 0.05, 0.05))


def panel_door(mesh: HighMesh, x: float, w: float, h: float, tone: Tint, tiers: tuple[float, ...], rng: np.random.Generator, glazed: bool) -> None:
    for side in (0.055, w - 0.055):
        mesh.box((x + side, h / 2, 0.0), (0.105, h, 0.05), vary(rng, tone, 0.9, 1.06))
    edges = (0.09, *tiers, h - 0.07)
    for y in edges:
        mesh.box((x + w / 2, y, -0.001), (w - 0.2, 0.13, 0.046), vary(rng, tone, 0.9, 1.06))
    for i, (low, high) in enumerate(zip(edges[:-1], edges[1:])):
        if glazed and i == len(edges) - 2:
            mesh.box((x + w / 2, (low + high) / 2, -0.03), (w - 0.2, high - low, 0.004), (0.035, 0.040, 0.042))
            mesh.box((x + w / 2, (low + high) / 2, -0.012), (0.03, high - low, 0.03), tone)
            continue
        mesh.box((x + w / 2, (low + high) / 2, -0.024), (w - 0.2, high - low, 0.02), vary(rng, tone, 0.86, 1.0))
        mesh.box((x + w / 2, (low + high) / 2, -0.010), (w - 0.32, high - low - 0.24, 0.022), vary(rng, tone, 0.92, 1.08))


def door_set(bench: Bench) -> list[Sheet]:
    rng = np.random.default_rng(501)
    region = DOORS['door-0']
    pitch = 200 / region.ppm
    w, h = region.width, region.height
    mesh = HighMesh()
    panel_door(mesh, 0.0, w, h, WOODS[0], (0.78, 1.35), rng, False)
    plank_door(mesh, pitch, w, h, WOODS[1], 6, rng)
    panel_door(mesh, 2 * pitch, w, h, WOODS[2], (0.95,), rng, True)
    plank_door(mesh, 3 * pitch, w, h, WOODS[3], 5, rng)
    for i in range(4):
        mesh.box((i * pitch + (0.12 if i % 2 else w - 0.12), 1.05, 0.05), (0.035, 0.12, 0.03), (0.12, 0.10, 0.06))
    mesh.box((2 * pitch, h / 2, -0.05), (4 * pitch + 0.2, h + 0.2, 0.01), (0.012, 0.011, 0.010))
    mesh.build('doors', bench.material, 0.005)
    color, normal, ao = bench.shoot('doors', 4 * pitch, h, 800, region.h)
    bench.clear()
    return cut_doors(color, normal, ao, [i * 200 for i in range(4)], region.w, 511)


def cut_doors(color: Field, normal: Field, ao: Field, starts: list[int], width: int, seed: int) -> list[Sheet]:
    h, w = ao.shape
    grain = cloud(h, w, seed, (2.0, 46.0), 1.1)
    fade = cloud(h, w, seed + 1, (40.0, 60.0))
    ys = np.arange(h)[:, None] / h
    color = color * (1.0 + 0.10 * grain + 0.10 * fade)[..., None]
    color = mix(color, (0.22, 0.19, 0.15), 0.6 * smooth(0.13 + 0.035 * fade - ys, 0.0, 0.12))
    color *= (0.45 + 0.55 * ao)[..., None]
    part = bake_part(color, normal, ao, 0.68)
    part.slope = np.clip(part.slope, -1.8, 1.8)
    return [Sheet(part.color[:, x:x + width], part.slope[:, x:x + width], part.rough[:, x:x + width], part.ao[:, x:x + width], part.metal[:, x:x + width]) for x in starts]


def portal_set(bench: Bench) -> list[Sheet]:
    rng = np.random.default_rng(521)
    region = PORTALS['portal-0']
    pitch = 416 / region.ppm
    w, h = region.width, region.height
    mesh = HighMesh()
    plank_door(mesh, 0.0, w / 2 - 0.004, h, PORTAL_WOODS[0], 6, rng)
    plank_door(mesh, w / 2 + 0.004, w / 2 - 0.004, h, PORTAL_WOODS[0], 6, rng)
    panel_door(mesh, pitch, w / 2 - 0.004, h, PORTAL_WOODS[1], (0.92,), rng, True)
    panel_door(mesh, pitch + w / 2 + 0.004, w / 2 - 0.004, h, PORTAL_WOODS[1], (0.92,), rng, True)
    slats = int(h / 0.085)
    for i in range(slats):
        y = (i + 0.5) * h / slats
        mesh.box((2 * pitch + w / 2, y, 0.0), (w, h / slats * 0.96, 0.02), vary(rng, PORTAL_WOODS[2], 0.9, 1.06), (0.22, 0.0, 0.0))
    mesh.box((2 * pitch + w / 2, 0.05, 0.02), (w, 0.10, 0.04), (0.14, 0.14, 0.135))
    mesh.box((1.5 * pitch, h / 2, -0.05), (3 * pitch + 0.2, h + 0.2, 0.01), (0.012, 0.011, 0.010))
    mesh.build('portals', bench.material, 0.005)
    color, normal, ao = bench.shoot('portals', 3 * pitch, h, 1248, region.h)
    bench.clear()
    return cut_doors(color, normal, ao, [i * 416 for i in range(3)], region.w, 531)


def plain_material(name: str, color: Tint, rough: float = 0.9, through: float = 0.0) -> bpy.types.Material:
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    node = next(n for n in material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*color, 1.0)
    node.inputs['Roughness'].default_value = rough
    if through > 0.0:
        node.inputs['Alpha'].default_value = 1.0 - through
    return material


def curtain(x0: float, x1: float, y0: float, y1: float, z: float, waves: float, depth: float, phase: float) -> HighMesh:
    mesh = HighMesh()
    cols = 90
    rows: list[list[Vector]] = []
    for r in range(8):
        v = r / 7
        row: list[Vector] = []
        for c in range(cols + 1):
            u = c / cols
            swing = math.sin(u * waves * math.tau + phase) + 0.45 * math.sin(u * waves * 2.3 * math.tau + phase * 2.1 + v)
            row.append(Vector((x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, z + depth * swing * (1.0 - 0.45 * v))))
        rows.append(row)
    mesh.grid(rows, (1.0, 1.0, 1.0))
    return mesh


def pane_set(bench: Bench) -> list[Sheet]:
    region = PANES['pane-0']
    pitch = 184 / region.ppm
    w, h = region.width, region.height
    rng = np.random.default_rng(551)
    walls = [plain_material(f'wall-{i}', tone) for i, tone in enumerate(((0.35, 0.30, 0.22), (0.22, 0.25, 0.22), (0.42, 0.36, 0.30), (0.20, 0.16, 0.12)))]
    lace = plain_material('lace', (0.78, 0.74, 0.66), 0.9, 0.22)
    cream = plain_material('cream', (0.66, 0.58, 0.45))
    rust = plain_material('rust', (0.40, 0.17, 0.10))
    wood = plain_material('wood', (0.10, 0.06, 0.035))
    slat = plain_material('slat', (0.52, 0.48, 0.38))
    for i in range(11):
        x = i * pitch
        room = HighMesh()
        room.box((x + w / 2, h / 2, -ROOM_DEPTH), (w + 0.02, h + 0.02, 0.02), (1, 1, 1))
        for side in (x - 0.009, x + w + 0.009):
            room.box((side, h / 2, -ROOM_DEPTH / 2), (0.018, h + 0.02, ROOM_DEPTH), (1, 1, 1))
        for level in (-0.009, h + 0.009):
            room.box((x + w / 2, level, -ROOM_DEPTH / 2), (w + 0.02, 0.018, ROOM_DEPTH), (1, 1, 1))
        room.build(f'room-{i}', walls[i % 4])
        shelf = HighMesh()
        shelf.box((x + float(rng.uniform(0.2, 0.7)), 0.35, -1.5), (0.5, 0.7, 0.4), (1, 1, 1))
        shelf.build(f'shelf-{i}', wood)
        phase = float(rng.uniform(0, 6))
        if i in (0, 5, 8):
            reach = float(rng.uniform(0.16, 0.26))
            for a, b in ((x, x + reach), (x + w - reach, x + w)):
                curtain(a, b, 0.0, h, -0.10, 3, 0.018, phase).build(f'side-{i}', cream if i != 5 else rust, smooth=True)
        if i in (1, 6):
            curtain(x, x + w, 0.0, h, -0.09, 9, 0.014, phase).build(f'full-{i}', lace, smooth=True)
        if i == 3:
            curtain(x, x + w * 0.55, 0.0, h, -0.09, 6, 0.016, phase).build('half', cream, smooth=True)
        if i in (4, 9):
            low = h * (0.35 if i == 4 else 0.62)
            blind = HighMesh()
            for k in range(int((h - low) / 0.03)):
                blind.box((x + w / 2, low + 0.03 * k, -0.07), (w, 0.027, 0.004), (1, 1, 1), (0.5, 0.0, 0.0))
            blind.build(f'blind-{i}', slat)
        if i == 7:
            curtain(x, x + w, 0.0, h * 0.55, -0.09, 8, 0.012, phase).build('cafe', lace, smooth=True)
    set_world(bench.scene, (0.80, 0.86, 1.0), 1.0)
    bench.scene.cycles.use_denoising = True
    bench.scene.cycles.max_bounces = 6
    bench.frame(11 * pitch, h, 184 * 11, region.h)
    lit = bench.render('panes', ROOM_SAMPLES)
    bench.scene.cycles.use_denoising = False
    set_world(bench.scene, (1.0, 1.0, 1.0), 1.0)
    bench.clear()
    sheets: list[Sheet] = []
    for i in range(11):
        part = blank_sheet(region.h, region.w, 0.03, GLASS_ROUGH)
        smear = cloud(region.h, region.w, 560 + i, (30.0, 40.0))
        dust = smooth(smear + cloud(region.h, region.w, 575 + i, (4.0, 6.0), 1.1) * 0.4, 0.2, 2.4)
        view = lit[:, i * 184:i * 184 + region.w]
        view = view * 0.60 + 0.9 * np.minimum(view, 0.03)
        part.color = np.clip(mix(view, (0.17, 0.155, 0.135), 0.05 * dust + 0.015), 0.014, 0.8)
        part.slope = slopes((0.0010 * smear).astype(np.float32), region.ppm)
        part.rough = np.clip(GLASS_ROUGH + 0.10 * dust, 0.05, 0.6)
        sheets.append(part)
    return sheets


def reed_sheet() -> Sheet:
    sheet = blank_sheet(REED.h, REED.w, 0.3, 0.9)
    rng = np.random.default_rng(591)
    canes = REED.h // 3
    row = np.minimum(np.arange(REED.h) // 3, canes - 1)
    tone = rng.uniform(0.62, 1.15, (canes, 12))[row][:, np.arange(REED.w) * 12 // REED.w]
    round_off = np.array([0.7, 1.0, 0.78])[np.arange(REED.h) % 3][:, None]
    sheet.color = (np.asarray((0.38, 0.29, 0.175))[None, None, :] * (tone * round_off)[..., None]).astype(np.float32)
    sheet.slope = slopes(np.broadcast_to((0.004 * round_off).astype(np.float32), (REED.h, REED.w)).copy(), REED.ppm)
    return sheet


def build_atlas(root: Path, work: Path) -> Sheet:
    atlas = blank_sheet(4096, 4096, 0.4)
    for name, sheet in flat_strips().items():
        paste(atlas, STRIPS[name], sheet)
    for region, sheet in swatches():
        paste(atlas, region, sheet, 2)
    bench = Bench(work)
    paste(atlas, ROOF, tile_roof(bench))
    paste(atlas, STRIPS['ridge'], ridge_strip(bench))
    paste(atlas, STRIPS['soffit'], soffit_strip(bench))
    paste(atlas, FLOOR, floor_sheet(bench))
    groups: list[tuple[dict[str, Region], list[Sheet]]] = [
        (SHUTTERS, shutter_set(bench)), (DOORS, door_set(bench)), (PORTALS, portal_set(bench)), (PANES, pane_set(bench)),
    ]
    for regions, sheets in groups:
        for region, sheet in zip(regions.values(), sheets):
            paste(atlas, region, sheet, 0 if regions is SHUTTERS else 2)
    paste(atlas, REED, reed_sheet(), 2)
    return atlas


def build_masonry(root: Path) -> tuple[Sheet, Sheet]:
    return wall_sheet(root), stone_sheet(root)


def finish_parts(root: Path, work: Path) -> None:
    save_sheet(build_atlas(root, work), work / 'parts.npz')


def finish_masonry(root: Path, work: Path) -> None:
    wall, stone = build_masonry(root)
    save_sheet(wall, work / 'wall.npz')
    save_sheet(stone, work / 'stone.npz')
