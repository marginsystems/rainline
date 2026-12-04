import math

import bpy
from mathutils import Vector

from car_lights import FRONT_PLATE, PLATE_BORDER, UP
from car_materials import Mats
from car_parts import cylinder, empty, hull
from car_shape import ARCH_RADIUS, COWL, FRONT_AXLE, NOSE, REAR_AXLE, ROCKER, SHOULDER, TAIL, TOP, WHEEL_RADIUS, WIDTH, at, lin
from car_surface import Frame, Surface, frame_on, prism, project, rounded_rect, strip

RUB_Z = 0.39
RUB_WIDTH = 0.042
RUB_HEIGHT = 0.013
RUB_ARCH_GAP = 0.06
RUB_SAMPLES = 44
RUB_DOOR_SAMPLES = 24
NOSE_CENTRE = 1.44
TAIL_CENTRE = -1.32
ARCH_REACH_AT_RUB = math.sqrt(max(0.01, ARCH_RADIUS ** 2 - (RUB_Z - WHEEL_RADIUS) ** 2))
DOOR_FRONT = ((0.84, 0.22), (0.82, 0.84))
DOOR_REAR = ((-0.54, 0.22), (-0.52, 0.86))
DOOR_LINE_WIDTH = 0.013
HOOD_LINE_X = 0.72
HOOD_LINE_SPAN = (COWL + 0.04, 1.88)
HOOD_LINE_WIDTH = 0.012
HANDLE = (-0.36, 0.77, 0.135, 0.03)
BELT_SPAN = (COWL - 0.03, -1.36)
BELT_DROP = 0.014
BELT_WIDTH = 0.014
EXHAUST_X = 0.48
EXHAUST_Z = 0.225
EXHAUST_TIP = -2.24
EXHAUST_LENGTH = 0.28
EXHAUST_RADIUS = 0.05
EXHAUST_WALL = 0.013
FLAP = (-1.66, 0.8, 0.15, 0.11)
FLAP_SEAM_WIDTH = 0.012
SPLITTER_OUT = 0.04
SPLITTER_THICK = 0.02
SKIRT_OUT = 0.022
SKIRT_THICK = 0.022
DIFFUSER_STRAKES = (-0.28, -0.1, 0.1, 0.28)
DIFFUSER_FIN_THICK = 0.016
WING_X = 0.78
WING_STRUT_X = 0.44
WING_U_FRONT = TAIL + 0.26
WING_U_REAR = TAIL + 0.02
WING_LIFT = 0.165
WING_THICK = 0.026
WING_STRUT_THICK = 0.026
WING_PLATE_THICK = 0.016
HOOD_VENT_X = 0.32
HOOD_VENT_U = 1.15
HOOD_VENT_SIZE = (0.24, 0.14)


def contour(s: Surface, centre_u: float, z: float, start: float, end: float, count: int) -> list[Vector]:
    out: list[Vector] = []
    for k in range(count):
        angle = start + (end - start) * k / (count - 1)
        dx, du = math.sin(angle), math.cos(angle)
        origin = Vector(at(3.0 * dx, centre_u + 3.0 * du, z))
        hit = s.cast(origin, Vector(at(-dx, -du, 0.0)))
        if hit is not None:
            out.append(hit[0])
    return out


def end_angle(centre_u: float, edge_u: float, x: float) -> float:
    return math.atan2(x, edge_u - centre_u)


def rubbing_strips(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    half = lin(WIDTH, 0.0)
    front_edge = FRONT_AXLE + ARCH_REACH_AT_RUB + RUB_ARCH_GAP
    rear_edge = REAR_AXLE - ARCH_REACH_AT_RUB - RUB_ARCH_GAP
    nose_side = end_angle(NOSE_CENTRE, front_edge, half)
    plate_gap = math.atan2(FRONT_PLATE[2] / 2.0 + PLATE_BORDER + 0.015, NOSE - NOSE_CENTRE)
    for start, end in ((-nose_side, -plate_gap), (plate_gap, nose_side)):
        pts = contour(s, NOSE_CENTRE, RUB_Z, start, end, RUB_SAMPLES // 2)
        if len(pts) > 3:
            parts.append(strip(s, "RubStrip", [m.trim], pts, RUB_WIDTH, height=RUB_HEIGHT, offset=0.0))
    tail_side = end_angle(TAIL_CENTRE, rear_edge, half)
    pts = contour(s, TAIL_CENTRE, RUB_Z, tail_side, math.tau - tail_side, RUB_SAMPLES)
    if len(pts) > 3:
        parts.append(strip(s, "RubStrip", [m.trim], pts, RUB_WIDTH, height=RUB_HEIGHT, offset=0.0))
    door = (FRONT_AXLE - ARCH_REACH_AT_RUB - RUB_ARCH_GAP, REAR_AXLE + ARCH_REACH_AT_RUB + RUB_ARCH_GAP)
    for side in (-1.0, 1.0):
        line = [Vector(at(side * 3.0, door[0] + (door[1] - door[0]) * k / (RUB_DOOR_SAMPLES - 1), RUB_Z)) for k in range(RUB_DOOR_SAMPLES)]
        projected = project(s, line, (-side, 0.0, 0.0))
        if len(projected) > 3:
            parts.append(strip(s, "RubStrip", [m.trim], projected, RUB_WIDTH, height=RUB_HEIGHT, offset=0.0))
    return parts


def door_lines(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    for side in (-1.0, 1.0):
        for (u0, z0), (u1, z1) in (DOOR_FRONT, DOOR_REAR):
            pts = [Vector(at(side * 3.0, u0 + (u1 - u0) * k / 11, z0 + (z1 - z0) * k / 11)) for k in range(12)]
            projected = project(s, pts, (-side, 0.0, 0.0))
            if len(projected) > 3:
                parts.append(strip(s, "DoorLine", [m.trim], projected, DOOR_LINE_WIDTH, offset=0.0014))
        frame = frame_on(s, at(side * 3.0, HANDLE[0], HANDLE[1]), (-side, 0.0, 0.0), UP)
        if frame is not None:
            parts.append(prism(frame, "Handle", [m.trim], rounded_rect(HANDLE[2], HANDLE[3], 0.01), -0.004, 0.005, 0, 0, inset=0.06))
    return parts


def hood_lines(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    u0, u1 = HOOD_LINE_SPAN
    for side in (-1.0, 1.0):
        pts = project(s, [Vector(at(side * HOOD_LINE_X, u0 + (u1 - u0) * k / 15, 3.0)) for k in range(16)], (0.0, 0.0, -1.0))
        if len(pts) > 3:
            parts.append(strip(s, "HoodLine", [m.trim], pts, HOOD_LINE_WIDTH, offset=0.0014))
    return parts


def hood_vents(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    vw, vl = HOOD_VENT_SIZE
    for side in (-1.0, 1.0):
        frame = frame_on(s, at(side * HOOD_VENT_X, HOOD_VENT_U, 3.0), (0.0, 0.0, -1.0), (0.0, -1.0, 0.0))
        if frame is None:
            continue
        parts.append(prism(frame, "HoodVent", [m.trim], rounded_rect(vw, vl, 0.02, steps=3), -0.006, 0.006, 0, 0, inset=0.08))
    return parts


def belt_mouldings(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    u0, u1 = BELT_SPAN
    for side in (-1.0, 1.0):
        line = [Vector(at(side * 3.0, u, lin(SHOULDER, u) - BELT_DROP)) for u in (u0 + (u1 - u0) * k / 23 for k in range(24))]
        projected = project(s, line, (-side, 0.0, 0.0))
        if len(projected) > 3:
            parts.append(strip(s, "BeltMoulding", [m.accent], projected, BELT_WIDTH, offset=0.0022))
    return parts


def front_splitter(m: Mats) -> list[bpy.types.Object]:
    z_bot = 0.152
    z_top = z_bot + SPLITTER_THICK
    pts = [
        at(-0.62, NOSE + SPLITTER_OUT, z_bot),
        at(0.62, NOSE + SPLITTER_OUT, z_bot),
        at(-0.6, NOSE + SPLITTER_OUT - 0.012, z_top),
        at(0.6, NOSE + SPLITTER_OUT - 0.012, z_top),
        at(-0.82, 2.04, z_bot),
        at(0.82, 2.04, z_bot),
        at(-0.8, 2.04, z_top),
        at(0.8, 2.04, z_top),
        at(-0.86, 1.84, z_bot),
        at(0.86, 1.84, z_bot),
        at(-0.84, 1.84, z_top + 0.01),
        at(0.84, 1.84, z_top + 0.01),
    ]
    return [hull("FrontSplitter", pts, m.trim, angle=math.radians(30))]


def intercooler(m: Mats) -> list[bpy.types.Object]:
    core_u = NOSE - 0.1
    core = hull(
        "Intercooler",
        [
            at(-0.44, core_u, 0.215), at(0.44, core_u, 0.215),
            at(-0.44, core_u, 0.33), at(0.44, core_u, 0.33),
            at(-0.44, core_u - 0.05, 0.215), at(0.44, core_u - 0.05, 0.215),
            at(-0.44, core_u - 0.05, 0.33), at(0.44, core_u - 0.05, 0.33),
        ],
        m.disc,
    )
    return [core]


def side_skirts(m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    u_front = FRONT_AXLE - ARCH_RADIUS - 0.05
    u_rear = REAR_AXLE + ARCH_RADIUS + 0.05
    z_bot = 0.135
    z_top = z_bot + SKIRT_THICK
    for side in (-1.0, 1.0):
        inner = lin(WIDTH, 0.0) - 0.08
        outer = lin(WIDTH, 0.0) + SKIRT_OUT
        pts = [
            at(side * inner, u_front, z_bot), at(side * outer, u_front, z_bot),
            at(side * inner, u_front, z_top + 0.03), at(side * (outer - 0.01), u_front, z_top),
            at(side * inner, u_rear, z_bot), at(side * outer, u_rear, z_bot),
            at(side * inner, u_rear, z_top + 0.03), at(side * (outer - 0.01), u_rear, z_top),
        ]
        parts.append(hull("SideSkirt", pts, m.trim, angle=math.radians(30)))
    return parts


def rear_diffuser(m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    tray = hull(
        "DiffuserTray",
        [
            at(-0.64, TAIL + 0.01, 0.195), at(0.64, TAIL + 0.01, 0.195),
            at(-0.66, TAIL + 0.02, 0.315), at(0.66, TAIL + 0.02, 0.315),
            at(-0.6, TAIL + 0.24, 0.15), at(0.6, TAIL + 0.24, 0.15),
            at(-0.6, TAIL + 0.24, 0.27), at(0.6, TAIL + 0.24, 0.27),
        ],
        m.trim,
    )
    parts.append(tray)
    half_t = DIFFUSER_FIN_THICK / 2.0
    for fx in DIFFUSER_STRAKES:
        fin = hull(
            "DiffuserFin",
            [
                at(fx - half_t, TAIL - 0.02, 0.19), at(fx + half_t, TAIL - 0.02, 0.19),
                at(fx - half_t, TAIL + 0.01, 0.295), at(fx + half_t, TAIL + 0.01, 0.295),
                at(fx - half_t, TAIL + 0.22, 0.15), at(fx + half_t, TAIL + 0.22, 0.15),
                at(fx - half_t, TAIL + 0.22, 0.25), at(fx + half_t, TAIL + 0.22, 0.25),
            ],
            m.trim,
        )
        parts.append(fin)
    return parts


def exhausts(m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    centre_u = EXHAUST_TIP + EXHAUST_LENGTH / 2
    for side, label in ((-1.0, "ExhaustL"), (1.0, "ExhaustR")):
        parts.append(cylinder("Exhaust", EXHAUST_RADIUS, EXHAUST_LENGTH, at(side * EXHAUST_X, centre_u, EXHAUST_Z), m.chrome, vertices=24))
        parts.append(cylinder("ExhaustCore", EXHAUST_RADIUS - EXHAUST_WALL, EXHAUST_LENGTH + 0.004, at(side * EXHAUST_X, centre_u - 0.002, EXHAUST_Z), m.trim, vertices=24))
        empty(label, at(side * EXHAUST_X, EXHAUST_TIP, EXHAUST_Z))
    return parts


def fuel_flap(s: Surface, m: Mats) -> list[bpy.types.Object]:
    u, z, width, height = FLAP
    frame = frame_on(s, at(3.0, u, z), (-1.0, 0.0, 0.0), UP)
    if frame is None:
        return []
    ring = [frame.pt(a, b, 0.0) for a, b in rounded_rect(width, height, 0.018, steps=4)]
    return [strip(s, "FlapSeam", [m.trim], ring, FLAP_SEAM_WIDTH, offset=0.0014, closed=True)]


def gt_wing(m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    deck_z = lin(TOP, WING_U_FRONT)
    blade_z = deck_z + WING_LIFT
    blade_pts = [
        at(-WING_X, WING_U_FRONT, blade_z - 0.006), at(WING_X, WING_U_FRONT, blade_z - 0.006),
        at(-WING_X, WING_U_FRONT - 0.03, blade_z + WING_THICK), at(WING_X, WING_U_FRONT - 0.03, blade_z + WING_THICK),
        at(-WING_X, WING_U_REAR, blade_z + 0.018), at(WING_X, WING_U_REAR, blade_z + 0.018),
        at(-WING_X, WING_U_REAR, blade_z + 0.018 + WING_THICK * 0.7), at(WING_X, WING_U_REAR, blade_z + 0.018 + WING_THICK * 0.7),
    ]
    parts.append(hull("WingBlade", blade_pts, m.paint, angle=math.radians(32)))
    half_s = WING_STRUT_THICK / 2.0
    half_p = WING_PLATE_THICK / 2.0
    for side in (-1.0, 1.0):
        sx = side * WING_STRUT_X
        strut_pts = [
            at(sx - half_s, WING_U_FRONT + 0.03, deck_z - 0.03), at(sx + half_s, WING_U_FRONT + 0.03, deck_z - 0.03),
            at(sx - half_s, WING_U_REAR + 0.09, deck_z - 0.03), at(sx + half_s, WING_U_REAR + 0.09, deck_z - 0.03),
            at(sx - half_s, WING_U_FRONT - 0.02, blade_z + 0.008), at(sx + half_s, WING_U_FRONT - 0.02, blade_z + 0.008),
            at(sx - half_s, WING_U_REAR + 0.03, blade_z + 0.016), at(sx + half_s, WING_U_REAR + 0.03, blade_z + 0.016),
        ]
        parts.append(hull("WingStrut", strut_pts, m.trim, angle=math.radians(24)))
        ex = side * WING_X
        plate_pts = [
            at(ex - half_p, WING_U_FRONT + 0.02, blade_z - 0.035), at(ex + half_p, WING_U_FRONT + 0.02, blade_z - 0.035),
            at(ex - half_p, WING_U_FRONT - 0.01, blade_z + 0.065), at(ex + half_p, WING_U_FRONT - 0.01, blade_z + 0.065),
            at(ex - half_p, WING_U_REAR - 0.02, blade_z - 0.02), at(ex + half_p, WING_U_REAR - 0.02, blade_z - 0.02),
            at(ex - half_p, WING_U_REAR - 0.02, blade_z + 0.075), at(ex + half_p, WING_U_REAR - 0.02, blade_z + 0.075),
        ]
        parts.append(hull("WingEndplate", plate_pts, m.trim, angle=math.radians(24)))
    return parts


def trim_features() -> list[tuple[str, float]]:
    return [
        ("accentBelt", BELT_WIDTH),
        ("rubStrip", min(RUB_WIDTH, RUB_HEIGHT)),
        ("doorLine", DOOR_LINE_WIDTH),
        ("hoodLine", HOOD_LINE_WIDTH),
        ("doorHandle", HANDLE[3]),
        ("exhaustWall", EXHAUST_WALL),
        ("fuelFlapSeam", FLAP_SEAM_WIDTH),
        ("splitter", SPLITTER_THICK),
        ("sideSkirt", SKIRT_THICK),
        ("diffuserFin", DIFFUSER_FIN_THICK),
        ("wingBlade", WING_THICK),
        ("wingStrut", WING_STRUT_THICK),
        ("wingEndplate", WING_PLATE_THICK),
    ]


def trim(s: Surface, m: Mats) -> list[bpy.types.Object]:
    return (
        rubbing_strips(s, m)
        + door_lines(s, m)
        + hood_lines(s, m)
        + hood_vents(s, m)
        + belt_mouldings(s, m)
        + front_splitter(m)
        + intercooler(m)
        + side_skirts(m)
        + rear_diffuser(m)
        + exhausts(m)
        + fuel_flap(s, m)
        + gt_wing(m)
    )
