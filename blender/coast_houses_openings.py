from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from mathutils import Vector

from coast_houses_atlas import CLOTHS, DOORS, PANES, PORTALS, SHUTTERS, STRIPS, Region
from coast_houses_mesh import Draft, Face, Hole, Rect, Skin, Uv, arch_hole, arch_points, beam, rect_hole, rod, slab
from coast_houses_mass import covers, volume_face
from coast_houses_plans import Balcony, Plan, Portal
from coast_houses_plaster import SILL, STOREY

RING = 0.115
FRAME = 0.062
LEAF_THICK = 0.036
CLOTH_THICK = 0.012
LINE_REACH = 0.34
LINE_CLOTHS: tuple[int, ...] = (0, 1, 2, 3, 4, 7)
GLASS_BACK = 0.03
FRENCH_HEIGHT = 2.18
RAIL_HEIGHT = 0.96
BAR_GAP = 0.16
BAR_RADIUS = 0.0095
ARCH_STEPS = 8
LOGGIA_DEPTH = 1.15
FULL_TURN = math.pi


@dataclass(frozen=True)
class Window:
    u: float
    sill: float
    width: float
    height: float
    depth: float
    shutters: str
    surround: bool
    french: bool

    @property
    def hole(self) -> Hole:
        b = RING if self.surround else 0.0
        return rect_hole(self.u - self.width / 2 - b, self.u + self.width / 2 + b, self.sill, self.sill + self.height + b)


@dataclass(frozen=True)
class Gate:
    portal: Portal
    u: float
    y: float
    depth: float

    @property
    def arched(self) -> bool:
        return self.portal.kind[:4] in ('arch', 'logg')

    @property
    def hole(self) -> Hole:
        b = RING + 0.05
        half = self.portal.width / 2
        if self.arched:
            return arch_hole(self.u - half - b, self.u + half + b, self.y, self.y + self.portal.height - half, ARCH_STEPS)
        return rect_hole(self.u - half - b, self.u + half + b, self.y, self.y + self.portal.height + b)


def collides(a: Rect, b: Rect, gap: float) -> bool:
    return a[0] - gap < b[1] and a[1] + gap > b[0] and a[2] - gap < b[3] and a[3] + gap > b[2]


def gates_of(plan: Plan, index: int, side: str) -> list[Gate]:
    length = volume_face(plan.volumes[index], side).length
    out: list[Gate] = []
    for portal in plan.portals:
        if portal.volume != index or portal.side != side:
            continue
        floor = portal.storey * STOREY + 0.02
        if portal.kind == 'loggia':
            floor += 0.95
        out.append(Gate(portal, portal.at * length, floor, LOGGIA_DEPTH if portal.kind == 'loggia' else 0.26))
    return out


def balcony_at(plan: Plan, index: int, side: str, storey: int, column: int) -> Balcony | None:
    return next((b for b in plan.balconies if (b.volume, b.side, b.storey, b.column) == (index, side, storey, column)), None)


def windows_of(plan: Plan, index: int, side: str, gates: list[Gate], blocked: list[Rect], rng: np.random.Generator) -> list[Window]:
    volume = plan.volumes[index]
    face = volume_face(volume, side)
    taken: list[Rect] = [*blocked, *[gate.hole.rect for gate in gates], *covers(plan, index, side)]
    columns = volume.columns.get(side, ())
    widths = [float(rng.uniform(0.84, 0.98)) for _ in columns]
    out: list[Window] = []
    for storey in range(volume.start, math.ceil(volume.storeys)):
        last = storey == math.ceil(volume.storeys) - 1
        for column, fraction in enumerate(columns):
            u = fraction * face.length + float(rng.uniform(-0.05, 0.05))
            balcony = balcony_at(plan, index, side, storey, column)
            french = balcony is not None
            if not french and rng.random() < plan.skip * (1.6 if storey == 0 else 1.0):
                continue
            height = 1.38 if storey == 0 else (1.12 if last and volume.start == 0 else 1.46)
            width = widths[column]
            sill = storey * STOREY + SILL + (0.10 if storey == 0 else 0.0)
            if not french and rng.random() < 0.08:
                width, height, sill = 0.62, 0.72, sill + 0.55
            if french:
                height, sill = FRENCH_HEIGHT, storey * STOREY + 0.03
            style = str(rng.choice(['open', 'half', 'closed', 'none', 'one'], p=[0.32, 0.26, 0.29, 0.04, 0.09]))
            if storey == 0 and style in ('open', 'half', 'one'):
                style = 'closed' if rng.random() < 0.72 else 'none'
            surround = plan.surround and width > 0.7 and side != '-z'
            window = Window(u, sill, width, height, float(rng.uniform(0.17, 0.23)), style if width > 0.7 else 'none', surround, french)
            rect = window.hole.rect
            wing = width / 2 + 0.04 if window.shutters in ('open', 'one') else 0.0
            wide = (rect[0] - wing, rect[1] + wing, rect[2], rect[3])
            if any(collides(rect, other, 0.14) for other in taken) or rect[0] < 0.18 or rect[1] > face.length - 0.18 or rect[3] > top_limit(plan, index):
                continue
            if wing and (any(collides(wide, other, 0.03) for other in taken) or wide[0] < 0.06 or wide[1] > face.length - 0.06):
                window = Window(u, sill, width, height, window.depth, 'closed' if rng.random() < 0.5 else 'half', surround, french)
                wide = rect
            taken.append(wide)
            out.append(window)
    return out


def top_limit(plan: Plan, index: int) -> float:
    volume = plan.volumes[index]
    return volume.storeys * STOREY + volume.raised - 0.22


def ring_band(draft: Draft, face: Face, inner: list[tuple[float, float]], outer: list[tuple[float, float]], strip: str, shift: float) -> None:
    region = STRIPS[strip]
    run = shift
    for i in range(len(inner) - 1):
        step = math.dist(outer[i], outer[i + 1])
        a, b, c, d = outer[i], outer[i + 1], inner[i + 1], inner[i]
        uvs = [region.uv(run, 0.02), region.uv(run + step, 0.02), region.uv(run + step, 0.02 + RING + 0.05), region.uv(run, 0.02 + RING + 0.05)]
        draft.polygon([face.at(*a), face.at(*b), face.at(*c), face.at(*d)], uvs, 0.0)
        run += step


def reveal(draft: Draft, face: Face, ring: list[tuple[float, float]], depth: float, skin: Skin, paint: float, strip: str) -> None:
    run = 0.0
    for (u0, y0), (u1, y1) in zip(ring[:-1], ring[1:]):
        corners = [face.at(u0, y0), face.at(u1, y1), face.at(u1, y1, -depth), face.at(u0, y0, -depth)]
        if paint > 0.5:
            step = math.dist((u0, y0), (u1, y1))
            s = skin.s(u0)
            uvs: list[Uv] = [skin.uv_at(s, y0), skin.uv_at(s + (u1 - u0), y1), skin.uv_at(s + (u1 - u0) + depth * abs(y1 - y0) / step, y1 + depth * abs(u1 - u0) / step), skin.uv_at(s + depth * abs(y1 - y0) / step, y0 + depth * abs(u1 - u0) / step)]
            draft.polygon(corners, uvs, 1.0)
        else:
            draft.strip(corners, strip, 0.0, run + u0)
        run += 1.7


def lay_leaf(draft: Draft, face: Face, hinge: float, sign: float, sill: float, height: float, width: float, angle: float, tile: str, lift: float) -> None:
    way = face.along * (sign * math.cos(angle)) + face.out * math.sin(angle)
    thick = way.cross(Vector((0.0, 1.0, 0.0))) * sign
    if thick.dot(face.out) < -0.2:
        thick = -thick
    foot = face.at(hinge, sill + 0.015, lift)
    tall = Vector((0.0, height - 0.03, 0.0))
    region = SHUTTERS[tile]
    near, far = foot, foot + way * width
    push = thick * LEAF_THICK
    front = [near + push, far + push, far + push + tall, near + push + tall]
    back = [far, near, near + tall, far + tall]
    outward = (front[1] - front[0]).cross(front[3] - front[0]).dot(thick) > 0
    flat = angle > FULL_TURN - 0.2
    if outward:
        draft.cell(front, region)
        if not flat:
            draft.cell(back, region)
    else:
        draft.cell([front[1], front[0], front[3], front[2]], region, mirror=True)
        if not flat:
            draft.cell([back[1], back[0], back[3], back[2]], region, mirror=True)
    edges = [[far, far + push, far + push + tall, far + tall], [near + push, near, near + tall, near + push + tall], [near + tall, far + tall, far + tall + push, near + tall + push], [far, near, near + push, far + push]]
    center = (near + far + push + tall) / 2
    for edge in edges:
        middle = (edge[0] + edge[2]) / 2
        if (edge[1] - edge[0]).cross(edge[3] - edge[0]).dot(middle - center) < 0:
            edge = [edge[1], edge[0], edge[3], edge[2]]
        a, b = region.uv(0.012, 0.03), region.uv(0.045, 1.45)
        draft.polygon(edge, [a, (b[0], a[1]), b, (a[0], b[1])], 0.0)


def lay_window(draft: Draft, face: Face, window: Window, plan: Plan, skin: Skin, rng: np.random.Generator) -> None:
    u0, u1 = window.u - window.width / 2, window.u + window.width / 2
    y0, y1 = window.sill, window.sill + window.height
    trim = plan.course_strip
    ring = [(u0, y0), (u0, y1), (u1, y1), (u1, y0)]
    if window.surround:
        outer = [(u0 - RING, y0), (u0 - RING, y1 + RING), (u1 + RING, y1 + RING), (u1 + RING, y0)]
        ring_band(draft, face, ring[::-1], outer[::-1], 'pale', float(rng.uniform(0, 25)))
    shut = window.shutters == 'closed'
    inner = 0.10 if shut else window.depth
    reveal(draft, face, [*ring[::-1], (u1, y0)], inner + GLASS_BACK, skin, 0.0 if window.surround else 1.0, 'pale')
    tiles = [f'shutter-{plan.shutters * 6 + int(k)}' for k in rng.choice([0, 0, 1, 2, 3, 4, 5] if plan.shutters != 3 else [0, 1, 2, 5], 2)]
    tiles[1] = tiles[0] if rng.random() < 0.8 else tiles[1]
    half = window.width / 2
    if shut:
        back = -inner - 0.01
        for low, high, tile, mirror in ((u0, window.u, tiles[0], False), (window.u, u1, tiles[1], True)):
            draft.cell([face.at(low, y0, back), face.at(high, y0, back), face.at(high, y1, back), face.at(low, y1, back)], SHUTTERS[tile], mirror=mirror)
    else:
        lay_glazing(draft, face, (u0, u1, y0, y1), window.depth, plan.frame, rng)
    if not window.french:
        extra = (RING if window.surround else 0.0) + 0.05
        slab(draft, face, (u0 - extra, u1 + extra), (y0 - 0.062, y0 + 0.004), (-0.02 if window.surround else -0.05, 0.065), 'stone' if trim == 'stone' or not window.surround else 'pale', 0.0, float(rng.uniform(0, 20)), 'k')
    if window.shutters in ('open', 'half', 'one'):
        for side, hinge, tile in ((1.0, u0, tiles[0]), (-1.0, u1, tiles[1])):
            if window.shutters == 'one' and side < 0:
                angle = 0.0
            elif window.shutters == 'half':
                angle = float(rng.uniform(0.35, 1.9))
            else:
                angle = FULL_TURN - float(abs(rng.normal(0, 0.05)))
            lift = 0.022 if angle > 0.2 else -0.085
            lay_leaf(draft, face, hinge, side, y0, window.height, half - 0.004, angle, tile, lift)


def lay_glazing(draft: Draft, face: Face, rect: Rect, depth: float, frame: str, rng: np.random.Generator) -> None:
    u0, u1, y0, y1 = rect
    f = FRAME
    inner = [(u0 + f, y0 + f), (u1 - f, y0 + f), (u1 - f, y1 - f), (u0 + f, y1 - f)]
    outer = [(u0, y0), (u1, y0), (u1, y1), (u0, y1)]
    for i in range(4):
        a, b, c, d = outer[i], outer[(i + 1) % 4], inner[(i + 1) % 4], inner[i]
        draft.strip([face.at(*a, -depth), face.at(*b, -depth), face.at(*c, -depth), face.at(*d, -depth)], frame, 0.0, float(rng.uniform(0, 25)))
    middle = (u0 + u1) / 2
    bars = [(middle - 0.042, middle + 0.042, y0 + f, y1 - f)]
    cross = y0 + (y1 - y0) * (0.68 if y1 - y0 < 1.9 else 0.42)
    bars += [(u0 + f, middle - 0.042, cross - 0.018, cross + 0.018), (middle + 0.042, u1 - f, cross - 0.018, cross + 0.018)]
    for a, b, c, d in bars:
        draft.strip([face.at(a, c, -depth), face.at(b, c, -depth), face.at(b, d, -depth), face.at(a, d, -depth)], frame, 0.0, float(rng.uniform(0, 25)))
    pane = PANES[f'pane-{int(rng.integers(0, 11))}']
    back = -depth - GLASS_BACK
    draft.cell([face.at(u0, y0, back), face.at(u1, y0, back), face.at(u1, y1, back), face.at(u0, y1, back)], pane, 0.0, 1.0, bool(rng.random() < 0.5))


def lay_gate(draft: Draft, face: Face, gate: Gate, skin: Skin, rng: np.random.Generator) -> None:
    half = gate.portal.width / 2
    u0, u1, y0 = gate.u - half, gate.u + half, gate.y
    b = RING + 0.05
    if gate.arched:
        spring = y0 + gate.portal.height - half
        outer = [(u1 + b, y0), *arch_points(u0 - b, u1 + b, spring, ARCH_STEPS), (u0 - b, y0)]
        inner = [(u1, y0), *arch_points(u0, u1, spring, ARCH_STEPS), (u0, y0)]
    else:
        top = y0 + gate.portal.height
        outer = [(u1 + b, y0), (u1 + b, top + b), (u0 - b, top + b), (u0 - b, y0)]
        inner = [(u1, y0), (u1, top), (u0, top), (u0, y0)]
    strip = 'pale' if gate.portal.kind == 'loggia' else 'stone'
    ring_band(draft, face, inner, outer, strip, float(rng.uniform(0, 20)))
    if gate.portal.kind == 'loggia':
        reveal(draft, face, [*inner, (u1, y0)], gate.depth, skin, 1.0, strip)
        back = [face.at(u, y, -gate.depth) for u, y in inner]
        draft.polygon(back, [skin.uv(u, y) for u, y in inner], 1.0)
        slab(draft, face, (u0 - 0.03, u1 + 0.03), (y0 - 0.07, y0 + 0.004), (-0.24, 0.05), 'stone', 0.0, 3.0, 'k')
        return
    reveal(draft, face, inner, gate.depth, skin, 0.0, strip)
    region = {**DOORS, **PORTALS}[gate.portal.kind.replace('arch', 'portal')]
    height = gate.portal.height
    uvs = [region.uv((0.01 + 0.98 * (u - u0) / (u1 - u0)) * region.width, (0.005 + 0.985 * (y - y0) / height) * region.height) for u, y in inner]
    draft.polygon([face.at(u, y, -gate.depth) for u, y in inner], uvs, 0.0)
    if gate.portal.storey == 0:
        slab(draft, face, (u0 - 0.12, u1 + 0.12), (-0.25, y0 + 0.005), (-gate.depth, 0.22), 'stone', 0.0, 5.0, 'kb')


def lay_railing(draft: Draft, path: list[Vector], height: float, shift: float) -> None:
    up = Vector((0.0, 1.0, 0.0))
    for a, b in zip(path[:-1], path[1:]):
        beam(draft, a + up * height, b + up * height, 0.044, 0.018, 'iron', shift)
        beam(draft, a + up * 0.09, b + up * 0.09, 0.026, 0.016, 'iron', shift + 2.0)
        count = max(2, round((b - a).length / BAR_GAP))
        for i in range(count):
            foot = a.lerp(b, (i + 0.5) / count)
            rod(draft, foot + up * 0.09, foot + up * height, BAR_RADIUS, 'iron', 3, shift + i * 0.31)


def lay_balcony(draft: Draft, face: Face, center: float, balcony: Balcony, shift: float) -> None:
    floor = balcony.storey * STOREY
    u0, u1 = center - balcony.width / 2, center + balcony.width / 2
    slab(draft, face, (u0, u1), (floor - 0.13, floor), (0.0, balcony.depth), 'stone', 0.0, shift, 'k')
    for u in (u0 + 0.18, u1 - 0.30):
        low, high, reach = floor - 0.42, floor - 0.13, balcony.depth * 0.62
        a, b = face.at(u, low, 0.0), face.at(u + 0.12, low, 0.0)
        c, d = face.at(u + 0.12, high, reach), face.at(u, high, reach)
        draft.strip([a, b, c, d], 'pale', 0.0, shift)
        e, f = face.at(u, high, 0.0), face.at(u + 0.12, high, 0.0)
        region = STRIPS['pale']
        uvs: tuple[Uv, Uv, Uv] = (region.uv(shift, 0.05), region.uv(shift + 0.5, 0.35), region.uv(shift, 0.35))
        draft.triangle((a, d, e), uvs, 0.0)
        draft.triangle((b, f, c), (uvs[0], uvs[2], uvs[1]), 0.0)
    inset = 0.045
    path = [face.at(u0 + inset, floor, 0.0), face.at(u0 + inset, floor, balcony.depth - inset), face.at(u1 - inset, floor, balcony.depth - inset), face.at(u1 - inset, floor, 0.0)]
    lay_railing(draft, path, RAIL_HEIGHT, shift)


def lay_cloth(draft: Draft, quad: list[Vector], region: Region) -> None:
    lining = (quad[1] - quad[0]).cross(quad[3] - quad[0]).normalized() * CLOTH_THICK
    draft.cell(quad, region)
    draft.cell([quad[i] - lining for i in (1, 0, 3, 2)], region)


def lay_line(draft: Draft, face: Face, center: float, storey: int, width: float, rng: np.random.Generator) -> None:
    height = storey * STOREY + SILL - 0.14
    ends = (center - width / 2, center + width / 2)
    for u in ends:
        rod(draft, face.at(u, height - 0.16, 0.0), face.at(u, height, LINE_REACH), 0.012, 'iron', 3)
    rod(draft, face.at(ends[0], height, LINE_REACH), face.at(ends[1], height, LINE_REACH), 0.006, 'iron', 3)
    u = ends[0] + 0.08
    for cloth in rng.permutation(LINE_CLOTHS):
        wide, drop = float(rng.uniform(0.36, 0.72)), float(rng.uniform(0.45, 0.88))
        if u + wide > ends[1] - 0.04:
            break
        sway = float(rng.uniform(0.0, 0.05))
        quad = [face.at(u, height - drop, LINE_REACH + sway), face.at(u + wide, height - drop, LINE_REACH + sway * 0.5), face.at(u + wide, height, LINE_REACH), face.at(u, height, LINE_REACH)]
        lay_cloth(draft, quad, CLOTHS[f'cloth-{int(cloth)}'])
        u += wide + float(rng.uniform(0.03, 0.12))


def lay_awning(draft: Draft, face: Face, center: float, width: float, cloth: int) -> None:
    u0, u1 = center - width / 2, center + width / 2
    top, low, reach = 2.95, 2.42, 1.15
    region = CLOTHS[f'cloth-{cloth}']
    a, b, c, d = face.at(u0, low, reach), face.at(u1, low, reach), face.at(u1, top, 0.03), face.at(u0, top, 0.03)
    e, f = face.at(u0, low - 0.2, reach), face.at(u1, low - 0.2, reach)
    for quad in ([a, b, c, d], [e, f, b, a]):
        lay_cloth(draft, quad, region)
    for foot, high in ((a, d), (b, c)):
        rod(draft, foot, Vector((high.x, foot.y, high.z)), 0.014, 'iron', 3)

