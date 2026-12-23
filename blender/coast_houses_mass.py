from __future__ import annotations

import math

from mathutils import Vector

from coast_houses_mesh import FOUNDATION, Face, Outline, Rect, Slope, box_face
from coast_houses_plans import Plan, Volume
from coast_houses_plaster import STOREY

SIDES: tuple[str, ...] = ('+z', '-z', '+x', '-x')
VERGE = 0.17
TOUCH = 0.02


def base_y(volume: Volume) -> float:
    return volume.start * STOREY if volume.start else -FOUNDATION


def top_y(volume: Volume) -> float:
    return volume.storeys * STOREY + volume.raised


def slant(volume: Volume) -> float:
    return math.tan(math.radians(volume.pitch))


def volume_face(volume: Volume, side: str) -> Face:
    return box_face(volume.x[0], volume.x[1], volume.z[0], volume.z[1], side)


def plane(volume: Volume, side: str) -> float:
    return {'+z': volume.z[1], '-z': volume.z[0], '+x': volume.x[1], '-x': volume.x[0]}[side]


def span(volume: Volume, side: str) -> tuple[float, float]:
    return volume.x if side[1] == 'z' else volume.z


def cross(volume: Volume, side: str) -> tuple[float, float]:
    return volume.z if side[1] == 'z' else volume.x


def local_range(volume: Volume, side: str, low: float, high: float) -> tuple[float, float]:
    a, b = span(volume, side)
    if side in ('+z', '-x'):
        return low - a, high - a
    return b - high, b - low


def ridge_rise(volume: Volume) -> float:
    if volume.roof == 'gable-z':
        return (volume.x[1] - volume.x[0]) / 2 * slant(volume)
    if volume.roof == 'gable-x':
        return (volume.z[1] - volume.z[0]) / 2 * slant(volume)
    if volume.roof == 'hip':
        return min(volume.x[1] - volume.x[0], volume.z[1] - volume.z[0]) / 2 * slant(volume)
    if volume.roof.startswith('shed'):
        return (volume.x[1] - volume.x[0]) * slant(volume)
    return 0.0


def covers(plan: Plan, index: int, side: str, with_flush: bool = True) -> list[Rect]:
    volume = plan.volumes[index]
    at = plane(volume, side)
    step = TOUCH if side[0] == '+' else -TOUCH
    out: list[Rect] = []
    for k, other in enumerate(plan.volumes):
        if k == index:
            continue
        low, high = cross(other, side)
        flush = abs(plane(other, side) - at) < 1e-4
        if not (low < at + step < high) and not (flush and with_flush and k > index and other.start):
            continue
        a, b = local_range(volume, side, *span(other, side))
        length = span(volume, side)[1] - span(volume, side)[0]
        a, b = max(a, 0.0), min(b, length)
        if b - a < 0.05:
            continue
        rise = ridge_rise(other) - 0.05 if other.roof.startswith('shed') and other.roof[4:] != side else 0.0
        if other.roof == 'flat' and not other.start and not flush:
            rise = 0.0
        out.append((a, b, base_y(other), top_y(other) + max(rise, 0.0)))
    return out


def touches(plan: Plan, index: int, side: str) -> bool:
    here = top_y(plan.volumes[index])
    return any(high > here + 0.3 for _, _, _, high in covers(plan, index, side, False))


def outline(plan: Plan, index: int, side: str) -> Outline:
    volume = plan.volumes[index]
    length = span(volume, side)[1] - span(volume, side)[0]
    low, high = base_y(volume), top_y(volume)
    if volume.roof == 'flat' and not touches(plan, index, side):
        high += volume.parapet
    rise = ridge_rise(volume)
    if volume.roof[:5] == 'gable' and volume.roof[-1] == side[1]:
        return (0.0, low), (length, low), (length, high), (length / 2, high + rise), (0.0, high)
    if volume.roof == 'shed+x' and side == '-x':
        return (0.0, low), (length, low), (length, high + rise), (0.0, high + rise)
    if volume.roof == 'shed+x' and side == '+z':
        return (0.0, low), (length, low), (length, high), (0.0, high + rise)
    if volume.roof == 'shed+x' and side == '-z':
        return (0.0, low), (length, low), (length, high + rise), (0.0, high)
    return (0.0, low), (length, low), (length, high), (0.0, high)


def slopes_of(plan: Plan, index: int) -> list[tuple[str, Slope, float, float]]:
    volume = plan.volumes[index]
    kind = volume.roof
    if kind in ('flat', 'dome'):
        return []
    eaves = {'gable-z': ('+x', '-x'), 'gable-x': ('+z', '-z'), 'hip': SIDES, 'shed+x': ('+x',)}[kind]
    angle = math.radians(volume.pitch)
    out: list[tuple[str, Slope, float, float]] = []
    for side in eaves:
        face = volume_face(volume, side)
        over = 0.0 if touches(plan, index, side) else volume.over
        ends = {'+z': ('-x', '+x'), '-z': ('+x', '-x'), '+x': ('+z', '-z'), '-x': ('-z', '+z')}[side]
        hip = kind == 'hip'
        left = over if hip else (0.0 if touches(plan, index, ends[0]) else VERGE)
        right = over if hip else (0.0 if touches(plan, index, ends[1]) else VERGE)
        y = top_y(volume) - over * math.tan(angle)
        rise = -face.out * math.cos(angle) + Vector((0.0, math.sin(angle), 0.0))
        deep = cross(volume, side)[1] - cross(volume, side)[0]
        run = min(deep, face.length) / 2 if hip else (deep if kind == 'shed+x' else deep / 2)
        out.append((side, Slope(face.at(-left, y, over), face.at(face.length + right, y, over), rise, (run + over) / math.cos(angle), hip, hip), over, 0.0 if hip else VERGE))
    return out


def ridges_of(plan: Plan, index: int) -> list[tuple[Vector, Vector]]:
    volume = plan.volumes[index]
    x0, x1, z0, z1 = *volume.x, *volume.z
    y = top_y(volume) + ridge_rise(volume)
    mx, mz = (x0 + x1) / 2, (z0 + z1) / 2
    if volume.roof == 'gable-z':
        a = z0 - (0.0 if touches(plan, index, '-z') else VERGE)
        b = z1 + (0.0 if touches(plan, index, '+z') else VERGE)
        return [(Vector((mx, y, a)), Vector((mx, y, b)))]
    if volume.roof == 'gable-x':
        a = x0 - (0.0 if touches(plan, index, '-x') else VERGE)
        b = x1 + (0.0 if touches(plan, index, '+x') else VERGE)
        return [(Vector((a, y, mz)), Vector((b, y, mz)))]
    if volume.roof == 'hip':
        half = min(x1 - x0, z1 - z0) / 2
        ends = [Vector((x0 + half, y, mz)), Vector((x1 - half, y, mz))] if x1 - x0 >= z1 - z0 else [Vector((mx, y, z0 + half)), Vector((mx, y, z1 - half))]
        drop = top_y(volume) - volume.over * slant(volume)
        o = volume.over
        corners = [Vector((x0 - o, drop, z0 - o)), Vector((x1 + o, drop, z0 - o)), Vector((x1 + o, drop, z1 + o)), Vector((x0 - o, drop, z1 + o))]
        out = [(corner, min(ends, key=lambda e: (e - corner).length)) for corner in corners]
        if (ends[1] - ends[0]).length > 0.2:
            out.append((ends[0], ends[1]))
        return out
    return []


def roof_y(plan: Plan, x: float, z: float) -> float:
    best = -FOUNDATION
    for volume in plan.volumes:
        x0, x1, z0, z1 = *volume.x, *volume.z
        if not (x0 <= x <= x1 and z0 <= z <= z1):
            continue
        run = {'gable-z': min(x - x0, x1 - x), 'gable-x': min(z - z0, z1 - z), 'hip': min(x - x0, x1 - x, z - z0, z1 - z), 'shed+x': x1 - x}.get(volume.roof, 0.0)
        best = max(best, top_y(volume) + run * slant(volume))
    return best


def terrace(plan: Plan, index: int) -> tuple[float, float, float, float]:
    volume = plan.volumes[index]
    z0 = volume.z[0]
    for other in plan.volumes:
        if other is not volume and other.start and other.z[0] >= volume.z[0] and other.x[0] >= volume.x[0] and other.x[1] <= volume.x[1]:
            z0 = max(z0, other.z[1])
    return volume.x[0], volume.x[1], z0, volume.z[1]


def free_spans(length: float, blocks: list[tuple[float, float]]) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    at = 0.0
    for low, high in sorted(blocks):
        if low > at + 0.05:
            out.append((at, low))
        at = max(at, high)
    if length > at + 0.05:
        out.append((at, length))
    return out


def footprint(plan: Plan) -> tuple[float, float, float]:
    extra = {side: max((s.width for s in plan.stairs if s.side == side), default=0.0) for side in SIDES}
    width = max(v.x[1] for v in plan.volumes) + extra['+x'] - min(v.x[0] for v in plan.volumes) + extra['-x']
    depth = max(v.z[1] for v in plan.volumes) - min(v.z[0] for v in plan.volumes)
    height = max(top_y(v) + ridge_rise(v) + (v.parapet if v.roof == 'flat' else 0.0) for v in plan.volumes)
    return width, depth, height
