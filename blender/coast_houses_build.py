from __future__ import annotations

import math

import numpy as np
from mathutils import Vector

from coast_houses_atlas import CLOTHS, COPPER, FLOOR, REED, ROOF, STRIPS, Region
from coast_houses_mesh import Draft, Face, Hole, Rect, Skin, Solid, arch_hole, beam, choose_skin, cover_wall, lay_ridge, lay_soffit, lay_tiles, rod, slab
from coast_houses_mass import SIDES, covers, free_spans, outline, ridges_of, roof_y, slopes_of, terrace, top_y, touches, volume_face
from coast_houses_openings import Gate, balcony_at, gates_of, lay_awning, lay_balcony, lay_cloth, lay_gate, lay_glazing, lay_line, lay_window, reveal, ring_band, windows_of
from coast_houses_plans import Chimney, Plan, Portal, Stairs
from coast_houses_plaster import STOREY

PARAPET_THICK = 0.2
COPING = 0.055
CORNICE = (0.16, 0.13)
TREAD = 0.25
RISERS = 17
PERGOLA_HEIGHT = 2.35
DOME_SIDES = 12
CIRCLE_STEPS = 12
BELFRY = (1.35, 13.1, 2.7)
DOME_PROFILE: tuple[tuple[float, float], ...] = ((1.40, 0.0), (1.40, 1.05), (1.52, 1.10), (1.46, 1.45), (1.24, 1.95), (0.86, 2.36), (0.42, 2.60), (0.13, 2.70), (0.10, 3.05), (0.0, 3.12))
DRUM_RINGS = 2


def lay_quad(draft: Draft, corners: list[Vector], region: Region, a: tuple[float, float], b: tuple[float, float], paint: float = 0.0) -> None:
    draft.polygon(corners, [region.uv(a[0], a[1]), region.uv(b[0], a[1]), region.uv(b[0], b[1]), region.uv(a[0], b[1])], paint)


def lay_flat_roof(draft: Draft, plan: Plan, index: int, rng: np.random.Generator) -> None:
    volume = plan.volumes[index]
    x0, x1, z0, z1 = *volume.x, *volume.z
    y = top_y(volume)
    shift = float(rng.uniform(0, FLOOR.width - (x1 - x0) - 0.1))
    depth = min(z1 - z0, FLOOR.height - 0.1)
    zs = [z1, z1 - depth] if z1 - z0 <= depth + 1e-6 else [z1, z1 - depth, z0]
    for a, b in zip(zs[:-1], zs[1:]):
        lay_quad(draft, [Vector((x0, y, a)), Vector((x1, y, a)), Vector((x1, y, b)), Vector((x0, y, b))], FLOOR, (shift, 0.05), (shift + x1 - x0, 0.05 + a - b))
    for side in SIDES:
        if touches(plan, index, side):
            continue
        face = volume_face(volume, side)
        blocks = [(c[0], c[1]) for c in covers(plan, index, side) if c[3] > y + 0.4]
        skin = choose_skin([], face.length, False, 1.0, rng)
        for low, high in free_spans(face.length, blocks):
            edge = 0.03
            slab(draft, face, (low - (edge if low < 0.01 else 0.0), high + (edge if high > face.length - 0.01 else 0.0)), (y + volume.parapet, y + volume.parapet + COPING), (-PARAPET_THICK - edge, edge), plan.course_strip, 0.0, float(rng.uniform(0, 20)), '')
            back = [face.at(high, y, -PARAPET_THICK), face.at(low, y, -PARAPET_THICK), face.at(low, y + volume.parapet, -PARAPET_THICK), face.at(high, y + volume.parapet, -PARAPET_THICK)]
            draft.polygon(back, [skin.uv(high, 0.9), skin.uv(low, 0.9), skin.uv(low, 0.9 + volume.parapet), skin.uv(high, 0.9 + volume.parapet)], 1.0)


def lay_roof(draft: Draft, plan: Plan, index: int, rng: np.random.Generator) -> None:
    volume = plan.volumes[index]
    for side, slope, over, verge in slopes_of(plan, index):
        lay_tiles(draft, slope, rng, side != '-z' and over > 0.0)
        if over > 0.0:
            lay_soffit(draft, slope, over, verge, rng)
            face = volume_face(volume, side)
            top = top_y(volume) - 0.10
            slab(draft, face, (-0.05, face.length + 0.05), (top - CORNICE[0], top), (0.0, CORNICE[1]), 'pale', 0.0, float(rng.uniform(0, 20)), 'k')
    for start, end in ridges_of(plan, index):
        lay_ridge(draft, start, end, rng, 3 if abs(start.y - end.y) < 0.01 else 2)


def lay_courses(draft: Draft, plan: Plan, index: int, side: str, holes: list[Hole], rng: np.random.Generator) -> None:
    volume = plan.volumes[index]
    face = volume_face(volume, side)
    if volume.start:
        return
    for level in plan.courses:
        y = level * STOREY
        if y > top_y(volume) + 0.05:
            continue
        blocks = [(c[0], c[1]) for c in covers(plan, index, side) if c[2] < y < c[3]]
        blocks += [(h.rect[0], h.rect[1]) for h in holes if h.rect[2] - 0.02 < y + 0.05 and h.rect[3] > y - 0.05]
        for low, high in free_spans(face.length, blocks):
            slab(draft, face, (low - (0.05 if low < 0.01 else 0.0), high + (0.05 if high > face.length - 0.01 else 0.0)), (y - 0.05, y + 0.09), (-0.01, 0.055), plan.course_strip, 0.0, float(rng.uniform(0, 20)), 'k')


def lay_chimney(draft: Draft, plan: Plan, chimney: Chimney, rng: np.random.Generator) -> None:
    half = chimney.size / 2
    base = roof_y(plan, chimney.x, chimney.z) - 0.35
    top = base + 0.35 + chimney.top
    skin = choose_skin([], 1.0, False, 1.0, rng)
    deep = half * 1.25
    for side, w in (('+z', half), ('-z', half), ('+x', deep), ('-x', deep)):
        x = (chimney.x - half, chimney.x + half)
        z = (chimney.z - deep, chimney.z + deep)
        face = Face(*box_parts(x, z, side), 2 * w)
        corners = [face.at(0, base), face.at(2 * w, base), face.at(2 * w, top), face.at(0, top)]
        draft.polygon(corners, [skin.uv(0, 4.0), skin.uv(2 * w, 4.0), skin.uv(2 * w, 4.0 + top - base), skin.uv(0, 4.0 + top - base)], 1.0)
    face = Face(Vector((chimney.x - half, 0, chimney.z + deep)), Vector((1, 0, 0)), Vector((0, 0, 1)), 2 * half)
    slab(draft, face, (-0.05, 2 * half + 0.05), (top, top + 0.07), (-2 * deep - 0.05, 0.05), 'stone', 0.0, float(rng.uniform(0, 20)))
    if chimney.tiled:
        for d in (0.0, -2 * deep + 0.09):
            slab(draft, face, (0.0, 2 * half), (top + 0.07, top + 0.25), (d - 0.09, d), 'pale', 0.0, float(rng.uniform(0, 20)), 'tb')
        eave, crest = top + 0.22, top + 0.22 + half * 0.62
        z0, z1 = chimney.z - deep - 0.09, chimney.z + deep + 0.09
        for sign in (1.0, -1.0):
            a, b = Vector((chimney.x + sign * (half + 0.10), eave, z1 if sign > 0 else z0)), Vector((chimney.x + sign * (half + 0.10), eave, z0 if sign > 0 else z1))
            c, d = Vector((chimney.x, crest, b.z)), Vector((chimney.x, crest, a.z))
            at = float(rng.uniform(1, 10))
            lay_quad(draft, [a, b, c, d], ROOF, (at, 0.02), (at + z1 - z0, 0.42))
            lay_quad(draft, [d, c, b, a], STRIPS['timber'], (at, 0.02), (at + 0.6, 0.2))
        return
    for dx in ((-0.12, 0.12) if chimney.size > 0.52 else (0.0,)):
        rod(draft, Vector((chimney.x + dx, top + 0.07, chimney.z)), Vector((chimney.x + dx * 1.05, top + 0.45, chimney.z)), 0.085, 'ridge', 6, 2.0)


def box_parts(x: tuple[float, float], z: tuple[float, float], side: str) -> tuple[Vector, Vector, Vector]:
    return {
        '+z': (Vector((x[0], 0, z[1])), Vector((1, 0, 0)), Vector((0, 0, 1))),
        '-z': (Vector((x[1], 0, z[0])), Vector((-1, 0, 0)), Vector((0, 0, -1))),
        '+x': (Vector((x[1], 0, z[1])), Vector((0, 0, -1)), Vector((1, 0, 0))),
        '-x': (Vector((x[0], 0, z[0])), Vector((0, 0, 1)), Vector((-1, 0, 0))),
    }[side]


def stair_span(plan: Plan, stairs: Stairs) -> tuple[float, float, float]:
    face = volume_face(plan.volumes[stairs.volume], stairs.side)
    middle = stairs.start * face.length
    return middle - 0.62 - TREAD * RISERS, middle - 0.62, middle + 0.75


def lay_stairs(draft: Draft, plan: Plan, stairs: Stairs, rng: np.random.Generator) -> None:
    face = volume_face(plan.volumes[stairs.volume], stairs.side)
    begin, landing, end = stair_span(plan, stairs)
    rise = STOREY * stairs.storeys / RISERS
    w = stairs.width
    profile: list[tuple[float, float]] = []
    region = STRIPS['stone']
    for i in range(RISERS):
        u, y = begin + i * TREAD, i * rise
        over = u + TREAD if i < RISERS - 1 else end
        profile += [(u, y), (u, y + rise)]
        shift = float(rng.uniform(0, 25))
        riser = [face.at(u, y, 0.0), face.at(u, y, w), face.at(u, y + rise, w), face.at(u, y + rise, 0.0)]
        tread = [face.at(u, y + rise, w), face.at(over, y + rise, w), face.at(over, y + rise, 0.0), face.at(u, y + rise, 0.0)]
        draft.polygon(riser, [region.uv(shift, 0.02), region.uv(shift + w, 0.02), region.uv(shift + w, 0.02 + rise), region.uv(shift, 0.02 + rise)], 0.0)
        draft.strip(tread, 'stone', 0.0, shift + 3)
    outer = Face(face.origin + face.out * w, face.along, face.out, face.length)
    ring = ((begin, -7.0), (end, -7.0), (end, STOREY * stairs.storeys), *reversed(profile))
    cover_wall(draft, outer, ring, [], [], choose_skin([], 6.0, plan.stone, 1.0, rng))
    for u, way in ((begin, -1.0), (end, 1.0)):
        high = 0.0 if way < 0 else STOREY * stairs.storeys
        gate = Face(face.at(u, 0, 0.0 if way < 0 else w), face.out * -way, face.along * way, w)
        cover_wall(draft, gate, ((0.0, -7.0), (w, -7.0), (w, high), (0.0, high)), [], [], choose_skin([], 2.0, plan.stone, 1.0, rng))
    up = Vector((0, 1, 0))
    foot, head, last = face.at(begin + 0.1, rise, w - 0.06), face.at(landing, STOREY * stairs.storeys, w - 0.06), face.at(end - 0.06, STOREY * stairs.storeys, w - 0.06)
    for a, b in ((foot, head), (head, last)):
        beam(draft, a + up * 0.92, b + up * 0.92, 0.045, 0.02, 'iron', 1.0)
        beam(draft, a + up * 0.45, b + up * 0.45, 0.02, 0.02, 'iron', 4.0)
        for i in range(4 if a is foot else 2):
            spot = a.lerp(b, i / (4 if a is foot else 1))
            rod(draft, spot, spot + up * 0.92, 0.012, 'iron', 4, 6.0)


def lay_pergola(draft: Draft, plan: Plan, index: int, rng: np.random.Generator) -> None:
    x0, x1, z0, z1 = terrace(plan, index)
    floor = top_y(plan.volumes[index])
    x0, x1, z1 = x0 + 0.4, x1 - 0.4, z1 - 0.45
    z0 = max(z0 + 0.25, z1 - 3.1)
    top = floor + PERGOLA_HEIGHT
    for x in (x0, x1):
        for z in (z0, z1):
            rod(draft, Vector((x, floor, z)), Vector((x, top, z)), 0.075, 'timber', 5, float(rng.uniform(0, 20)))
        beam(draft, Vector((x, top + 0.05, z0 - 0.25)), Vector((x, top + 0.05, z1 + 0.25)), 0.09, 0.12, 'timber', float(rng.uniform(0, 20)), True)
    count = 6
    for i in range(count):
        z = z0 + (z1 - z0) * i / (count - 1)
        beam(draft, Vector((x0 - 0.3, top + 0.15, z)), Vector((x1 + 0.3, top + 0.15, z + float(rng.normal(0, 0.03)))), 0.07, 0.08, 'timber', float(rng.uniform(0, 20)), True)
    bays = max(1, round((x1 - x0) / 2.6))
    y = top + 0.205
    for i in range(bays):
        a, b = x0 - 0.15 + (x1 - x0 + 0.3) * i / bays, x0 - 0.15 + (x1 - x0 + 0.3) * (i + 1) / bays
        for k in range(3):
            c, d = z1 - (z1 - z0) * k / 3, z1 - (z1 - z0) * (k + 1) / 3
            quad = [Vector((a, y, c)), Vector((b, y, c)), Vector((b, y, d)), Vector((a, y, d))]
            draft.cell(quad, REED)
            draft.cell([p - Vector((0, 0.012, 0)) for p in (quad[1], quad[0], quad[3], quad[2])], REED)


def lay_laundry(draft: Draft, plan: Plan, index: int, rng: np.random.Generator) -> None:
    x0, x1, _, z1 = terrace(plan, index)
    floor = top_y(plan.volumes[index])
    a, b, z = x0 + 0.45, x1 - 0.45, z1 - 0.8
    top = floor + 1.95
    for x in (a, b):
        rod(draft, Vector((x, floor, z)), Vector((x, top + 0.06, z)), 0.025, 'zinc', 5)
    rod(draft, Vector((a, top, z)), Vector((b, top, z)), 0.006, 'iron', 3)
    x = a + 0.3
    for index_cloth in rng.permutation(7)[:6]:
        width, drop = float(rng.uniform(0.45, 1.15)), float(rng.uniform(0.55, 1.05))
        if x + width > b - 0.2:
            break
        sway = float(rng.uniform(0.02, 0.14))
        region = CLOTHS[f'cloth-{int(index_cloth)}']
        quad = [Vector((x, top - drop, z + sway)), Vector((x + width, top - drop, z + sway * 0.4)), Vector((x + width, top, z)), Vector((x, top, z))]
        lay_cloth(draft, quad, region)
        x += width + float(rng.uniform(0.05, 0.3))


def lay_antenna(draft: Draft, plan: Plan, x: float, z: float, height: float, rng: np.random.Generator) -> None:
    foot = Vector((x, roof_y(plan, x, z), z))
    head = foot + Vector((0, height, 0))
    rod(draft, foot, head, 0.017, 'zinc', 4)
    turn = float(rng.uniform(0, math.pi))
    way = Vector((math.cos(turn), 0, math.sin(turn)))
    side = Vector((-way.z, 0, way.x))
    boom = head - Vector((0, 0.12, 0))
    rod(draft, boom - way * 0.55, boom + way * 0.55, 0.010, 'zinc', 3)
    for i in range(5):
        spot = boom + way * (-0.5 + 0.25 * i)
        rod(draft, spot - side * (0.40 - 0.05 * i), spot + side * (0.40 - 0.05 * i), 0.006, 'zinc', 3)


def lathe(draft: Draft, center: Vector, profile: tuple[tuple[float, float], ...], sides: int, region: Region, paint: float = 0.0) -> None:
    lengths = [0.0]
    for (r0, y0), (r1, y1) in zip(profile[:-1], profile[1:]):
        lengths.append(lengths[-1] + math.hypot(r1 - r0, y1 - y0))
    for i in range(len(profile) - 1):
        (r0, y0), (r1, y1) = profile[i], profile[i + 1]
        slope = Vector((y1 - y0, r0 - r1)).normalized()
        for k in range(sides):
            a, b = math.tau * k / sides, math.tau * (k + 1) / sides
            ways = [Vector((math.cos(t), 0, -math.sin(t))) for t in (a, b)]
            points = [center + ways[0] * r0 + Vector((0, y0, 0)), center + ways[1] * r0 + Vector((0, y0, 0)), center + ways[1] * r1 + Vector((0, y1, 0)), center + ways[0] * r1 + Vector((0, y1, 0))]
            norms = [(w * slope.x + Vector((0, slope.y, 0))).normalized() for w in (ways[0], ways[1], ways[1], ways[0])]
            u0, u1 = (k % 4) * 0.62, (k % 4 + 1) * 0.62
            v0, v1 = min(lengths[i] * 0.25, region.height - 0.06), min(lengths[i + 1] * 0.25, region.height - 0.02)
            uvs = [region.uv(u0 + 0.01, v0), region.uv(u1, v0), region.uv(u1, v1), region.uv(u0 + 0.01, v1)]
            if r1 < 1e-6:
                draft.triangle((points[0], points[1], points[2]), (uvs[0], uvs[1], uvs[2]), paint, 0.0, (norms[0], norms[1], norms[2]))
            else:
                draft.polygon(points, uvs, paint, 0.0, norms)


def circle_hole(u: float, y: float, radius: float) -> Hole:
    return Hole(tuple((u + radius * math.cos(math.tau * i / CIRCLE_STEPS), y + radius * math.sin(math.tau * i / CIRCLE_STEPS)) for i in range(CIRCLE_STEPS)))


def lay_church(draft: Draft, plan: Plan, index: int, side: str, face: Face, skin: Skin, holes: list[Hole], rng: np.random.Generator) -> None:
    volume = plan.volumes[index]
    for hole in holes:
        ring = [*hole.outline, hole.outline[0]]
        u0, u1, y0, y1 = hole.rect
        round_window = len(hole.outline) == CIRCLE_STEPS
        belfry = index == 1 and y0 > 12.0
        middle = ((u0 + u1) / 2, (y0 + y1) / 2)
        if round_window:
            inner = [(middle[0] + (p[0] - middle[0]) * 0.8, middle[1] + (p[1] - middle[1]) * 0.8) for p in ring]
            ring_band(draft, face, inner, ring, 'pale', 3.0)
            ring = inner
        depth = 0.55 if belfry else 0.24
        reveal(draft, face, ring, depth + 0.03, skin, 0.0 if round_window else 1.0, 'pale')
        if belfry:
            region = STRIPS['iron']
            draft.polygon([face.at(u, y, -depth) for u, y in hole.outline], [region.uv(4.0 + u, 0.06) for u, _ in hole.outline], 0.0)
            lathe(draft, face.at(middle[0], y0 + 0.85, -0.30), ((0.36, 0.0), (0.30, 0.12), (0.22, 0.5), (0.12, 0.66), (0.0, 0.7)), 8, COPPER)
            beam(draft, face.at(u0, y0 + 1.6, -0.3), face.at(u1, y0 + 1.6, -0.3), 0.09, 0.09, 'timber', 2.0)
        else:
            lay_glazing(draft, face, (u0, u1, y0, y1), depth, 'frame-brown', rng)
    if index == 0 and side == '+z':
        for u in (0.0, 1.55, face.length - 1.95, face.length - 0.4):
            slab(draft, face, (u, u + 0.4), (-1.5, top_y(volume) - 0.05), (0.0, 0.10), 'pale', 0.0, float(rng.uniform(0, 14)), 'k')
        slab(draft, face, (-0.06, face.length + 0.06), (top_y(volume) - 0.05, top_y(volume) + 0.22), (0.0, 0.22), 'pale', 0.0, 2.0, 'k')
        slab(draft, face, (0.4, face.length - 0.4), (4.55, 4.72), (0.0, 0.09), 'pale', 0.0, 7.0, 'k')
        peak = Vector((face.at(face.length / 2, 0).x, top_y(volume) + face.length / 2 * math.tan(math.radians(volume.pitch)) + 0.1, volume.z[1]))
        rod(draft, peak, peak + Vector((0, 1.15, 0)), 0.028, 'iron', 4)
        rod(draft, peak + Vector((-0.3, 0.8, 0)), peak + Vector((0.3, 0.8, 0)), 0.024, 'iron', 4)
    if index == 1:
        for y, high, out in ((8.7, 0.16, 0.10), (12.35, 0.2, 0.14), (top_y(volume) - 0.02, 0.26, 0.2)):
            slab(draft, face, (-out, face.length + out), (y, y + high), (-0.02, out), 'pale', 0.0, float(rng.uniform(0, 14)), 'k')


def church_holes(index: int, side: str, face: Face) -> list[Hole]:
    if index == 0 and side == '+z':
        return [circle_hole(face.length / 2, 6.9, 0.85)]
    if index == 0 and side in ('+x', '-x'):
        fractions = (0.2, 0.42) if side == '+x' else (0.2, 0.5, 0.8)
        return [arch_hole(f * face.length - 0.5, f * face.length + 0.5, 4.3, 6.2, 6) for f in fractions]
    if index == 1:
        w, y, h = BELFRY
        out = [arch_hole(face.length / 2 - w / 2, face.length / 2 + w / 2, y, y + h - w / 2, 8)]
        if side in ('+z', '+x'):
            out.append(arch_hole(face.length / 2 - 0.22, face.length / 2 + 0.22, 9.9, 10.9, 4))
        return out
    return []


def build_near(plan: Plan) -> Solid:
    draft = Draft()
    rng = np.random.default_rng(plan.seed)
    for index, volume in enumerate(plan.volumes):
        for side in SIDES:
            face = volume_face(volume, side)
            blocked: list[Rect] = []
            gates = gates_of(plan, index, side)
            for stairs in plan.stairs:
                if stairs.volume == index and stairs.side == side:
                    begin, landing, end = stair_span(plan, stairs)
                    blocked.append((begin - 0.2, end + 0.1, -1.0, STOREY * stairs.storeys + 0.05))
                    gates.append(Gate(Portal(index, side, stairs.start, 'door-1', 0.95, 2.1, stairs.storeys), stairs.start * face.length, STOREY * stairs.storeys + 0.02, 0.26))
            windows = windows_of(plan, index, side, gates, blocked, rng)
            special = church_holes(index, side, face) if plan.church else []
            holes = [*[w.hole for w in windows], *[g.hole for g in gates], *special]
            columns = sorted({round(w.u, 1): w.u for w in windows if w.width > 0.7}.values())
            spaced: list[float] = []
            for u in columns:
                if not spaced or u - spaced[-1] > 0.9:
                    spaced.append(u)
            skin = choose_skin(spaced, face.length, plan.stone, 1.0, rng)
            shape = outline(plan, index, side)
            cover_wall(draft, face, shape, holes, covers(plan, index, side), skin)
            for window in windows:
                lay_window(draft, face, window, plan, skin, rng)
            for gate in gates:
                lay_gate(draft, face, gate, skin, rng)
            if special:
                lay_church(draft, plan, index, side, face, skin, special, rng)
            lay_courses(draft, plan, index, side, [g.hole for g in gates] + [w.hole for w in windows if w.french], rng)
            for column, fraction in enumerate(volume.columns.get(side, ())):
                for storey in range(volume.start, math.ceil(volume.storeys)):
                    balcony = balcony_at(plan, index, side, storey, column)
                    if balcony:
                        lay_balcony(draft, face, fraction * face.length, balcony, float(rng.uniform(0, 20)))
        if volume.roof == 'flat':
            lay_flat_roof(draft, plan, index, rng)
        elif volume.roof == 'dome':
            middle = Vector(((volume.x[0] + volume.x[1]) / 2, top_y(volume), (volume.z[0] + volume.z[1]) / 2))
            reach = (volume.x[1] - volume.x[0]) / 2 + 0.05
            deck = [middle + Vector((sx * reach, 0.2, sz * reach)) for sx, sz in ((-1, 1), (1, 1), (1, -1), (-1, -1))]
            lay_quad(draft, deck, FLOOR, (1.0, 1.0), (1.0 + 2 * reach, 1.0 + 2 * reach))
            lathe(draft, middle + Vector((0, 0.2, 0)), DOME_PROFILE[:DRUM_RINGS], DOME_SIDES, wall_patch(), 1.0)
            lathe(draft, middle + Vector((0, 0.2, 0)), DOME_PROFILE[DRUM_RINGS - 1:], DOME_SIDES, COPPER)
            rod(draft, middle + Vector((0, 3.2, 0)), middle + Vector((0, 4.3, 0)), 0.02, 'iron', 4)
        else:
            lay_roof(draft, plan, index, rng)
    for chimney in plan.chimneys:
        lay_chimney(draft, plan, chimney, rng)
    for stairs in plan.stairs:
        lay_stairs(draft, plan, stairs, rng)
    if plan.pergola >= 0:
        lay_pergola(draft, plan, plan.pergola, rng)
    if plan.laundry >= 0:
        lay_laundry(draft, plan, plan.laundry, rng)
    for index, side, fraction in plan.pipes:
        face = volume_face(plan.volumes[index], side)
        high = top_y(plan.volumes[index]) - 0.25
        rod(draft, face.at(fraction * face.length, -7.0, 0.09), face.at(fraction * face.length, high, 0.09), 0.048, 'zinc', 6, float(rng.uniform(0, 10)))
    for index, side, fraction, width, cloth in plan.awnings:
        face = volume_face(plan.volumes[index], side)
        lay_awning(draft, face, fraction * face.length, width, cloth)
    for index, side, fraction, storey, width in plan.lines:
        face = volume_face(plan.volumes[index], side)
        lay_line(draft, face, fraction * face.length, storey, width, rng)
    for x, z, height in plan.antenna:
        lay_antenna(draft, plan, x, z, height, rng)
    return draft.solid()


def wall_patch() -> Region:
    return Region(2900, 2048 + 640, 330, 200, 128.0)
