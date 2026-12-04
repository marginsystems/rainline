import math

import bmesh

import car_textures
from car_materials import Mats
from car_parts import join
from car_shape import WHEEL_RADIUS, Point, at, tyre_half, wheel_x
from car_surface import Frame, object_from, prism, smooth_by_angle

RIM_RADIUS = 0.228
BEAD_RADIUS = 0.214
LIP_INNER = 0.21
LIP_SETBACK = 0.005
LIP_DEPTH = 0.032
BARREL_WALL = 0.014
SPOKE_COUNT = 6
SPOKE_WIDTH_INNER = 0.032
SPOKE_WIDTH_OUTER = 0.04
SPOKE_DEPTH = 0.03
SPOKE_FACE_SETBACK = 0.03
SPOKE_CONCAVE_DROP = 0.036
SPOKE_INNER_RADIUS = 0.078
SPOKE_OUTER_RADIUS = 0.208
HUB_RADIUS = 0.08
CAP_RADIUS = 0.048
CAP_RISE = 0.014
CAP_BADGE_HEIGHT = 0.056
DISC_INNER = 0.072
DISC_OUTER = 0.184
DISC_THICKNESS = 0.018
DISC_DEPTH = 0.112
BACKING_DEPTH = 0.21
CALIPER_INNER = 0.122
CALIPER_OUTER = 0.194
CALIPER_WIDTH = 0.056
CALIPER_DEPTH = 0.128
CALIPER_START = 140.0
CALIPER_SWEEP = 62.0
TYRE_STEPS = 48
SHOULDER_INSET = 0.024
BULGE = 0.006


def tyre_profile(half: float) -> list[Point]:
    r = WHEEL_RADIUS
    outer = [
        (half - SHOULDER_INSET, r),
        (half - 0.008, r - 0.007),
        (half + BULGE * 0.7, r - 0.028),
        (half + BULGE, r - 0.052),
        (half + BULGE * 0.4, RIM_RADIUS + 0.024),
        (half - 0.005, RIM_RADIUS + 0.002),
        (half - 0.008, BEAD_RADIUS),
    ]
    inner = [(-x, rr) for x, rr in reversed(outer)]
    return inner + outer


def lathe(bm: bmesh.types.BMesh, profile: list[Point], side: float, mat: int, steps: int = 48, start: float = 0.0, sweep: float = math.tau, closed: bool = False) -> None:
    full = abs(sweep - math.tau) < 1e-6
    count = steps if full else steps + 1
    rings = [[bm.verts.new((side * x, r * math.cos(start + sweep * k / steps), r * math.sin(start + sweep * k / steps))) for x, r in profile] for k in range(count)]
    n = len(profile)
    for k in range(steps):
        a, b = rings[k], rings[(k + 1) % count]
        for j in range(n if closed else n - 1):
            j2 = (j + 1) % n
            face = bm.faces.new((a[j], a[j2], b[j2], b[j]))
            face.material_index = mat
            face.smooth = True
    if closed and not full:
        bm.faces.new(rings[0]).material_index = mat
        bm.faces.new(list(reversed(rings[-1]))).material_index = mat


def spoke(bm: bmesh.types.BMesh, angle: float, side: float, hub_back: float, hub_front: float, outer_back: float, outer_front: float, mat: int) -> None:
    ends = [
        (SPOKE_INNER_RADIUS, SPOKE_WIDTH_INNER / 2, hub_back, hub_front),
        (SPOKE_OUTER_RADIUS, SPOKE_WIDTH_OUTER / 2, outer_back, outer_front),
    ]
    corners: list[list[bmesh.types.BMVert]] = []
    for r, half, xb, xf in ends:
        for sign in (-1.0, 1.0):
            y = r * math.cos(angle) - sign * half * math.sin(angle)
            z = r * math.sin(angle) + sign * half * math.cos(angle)
            corners.append([bm.verts.new((side * x, y, z)) for x in (xb, xf)])
    (a0, a1), (b0, b1), (c0, c1), (d0, d1) = corners
    for quad in ((a0, b0, d0, c0), (a1, c1, d1, b1), (a0, c0, c1, a1), (b0, b1, d1, d0), (a0, a1, b1, b0), (c0, d0, d1, c1)):
        bm.faces.new(quad).material_index = mat


def wheel_planes(half: float) -> dict[str, float]:
    lip = half - LIP_SETBACK
    outer_front = lip - SPOKE_FACE_SETBACK
    outer_back = outer_front - SPOKE_DEPTH
    hub_front = outer_front - SPOKE_CONCAVE_DROP
    hub_back = hub_front - SPOKE_DEPTH
    return {
        "lip": lip,
        "outer_front": outer_front,
        "outer_back": outer_back,
        "hub_front": hub_front,
        "hub_back": hub_back,
        "disc": half - DISC_DEPTH,
        "backing": half - BACKING_DEPTH,
        "caliper": half - CALIPER_DEPTH,
    }


def wheel_features() -> list[tuple[str, float]]:
    return [
        ("wheelSpoke", SPOKE_WIDTH_INNER),
        ("wheelSpokeDepth", SPOKE_DEPTH),
        ("wheelSpokeGap", 0.5 * (2.0 * math.pi * SPOKE_INNER_RADIUS / SPOKE_COUNT - SPOKE_WIDTH_INNER)),
        ("accentRimLip", RIM_RADIUS - LIP_INNER),
        ("wheelHubCap", CAP_RADIUS * 2.0),
        ("brakeDisc", DISC_THICKNESS),
        ("brakeCaliper", CALIPER_OUTER - CALIPER_INNER),
        ("tyreSidewall", RIM_RADIUS - BEAD_RADIUS),
    ]


def build_wheel(name: str, side: float, axle: float, m: Mats) -> None:
    half = tyre_half(axle)
    planes = wheel_planes(half)
    static = bmesh.new()
    lathe(static, [(planes["caliper"], CALIPER_INNER), (planes["caliper"], CALIPER_OUTER), (planes["caliper"] + CALIPER_WIDTH, CALIPER_OUTER), (planes["caliper"] + CALIPER_WIDTH, CALIPER_INNER)], side, 0, steps=12, start=math.radians(CALIPER_START), sweep=math.radians(CALIPER_SWEEP), closed=True)
    pivot = object_from(static, name, [m.caliper])
    pivot.location = at(side * wheel_x(axle), axle, WHEEL_RADIUS)
    smooth_by_angle(pivot)

    bm = bmesh.new()
    lathe(bm, tyre_profile(half), side, 0, steps=TYRE_STEPS, closed=True)
    lip = planes["lip"]
    outer_front, outer_back = planes["outer_front"], planes["outer_back"]
    hub_front, hub_back = planes["hub_front"], planes["hub_back"]
    lathe(bm, [(lip - LIP_DEPTH, LIP_INNER), (lip, LIP_INNER), (lip, RIM_RADIUS), (lip - LIP_DEPTH, RIM_RADIUS)], side, 4, steps=TYRE_STEPS, closed=True)
    lathe(bm, [(-half + 0.03, LIP_INNER - BARREL_WALL), (lip - LIP_DEPTH, LIP_INNER - BARREL_WALL), (lip - LIP_DEPTH, LIP_INNER), (-half + 0.03, LIP_INNER)], side, 1, steps=TYRE_STEPS, closed=True)
    lathe(bm, [(hub_back, 0.004), (hub_back, HUB_RADIUS), (hub_front, HUB_RADIUS), (hub_front + CAP_RISE, CAP_RADIUS), (hub_front + CAP_RISE, 0.004)], side, 1, steps=32, closed=True)
    lathe(bm, [(planes["disc"], DISC_INNER), (planes["disc"], DISC_OUTER), (planes["disc"] + DISC_THICKNESS, DISC_OUTER), (planes["disc"] + DISC_THICKNESS, DISC_INNER)], side, 3, steps=TYRE_STEPS, closed=True)
    lathe(bm, [(planes["backing"], 0.004), (planes["backing"], LIP_INNER), (planes["backing"] + 0.01, LIP_INNER), (planes["backing"] + 0.01, 0.004)], side, 2, steps=TYRE_STEPS, closed=True)
    for k in range(SPOKE_COUNT):
        spoke(bm, k * math.tau / SPOKE_COUNT, side, hub_back, hub_front, outer_back, outer_front, 1)
    spin = object_from(bm, f"{name}_Spin", [m.tyre, m.rim, m.trim, m.disc, m.accent])
    smooth_by_angle(spin)

    cap = Frame((side * (hub_front + CAP_RISE), 0.0, 0.0), (side, 0.0, 0.0), (0.0, 0.0, 1.0))
    k = CAP_BADGE_HEIGHT / 2.0 / car_textures.EMBLEM_EXTENT
    outline = [(a * k, b * k) for a, b in car_textures.emblem_outline(4)]
    badge = prism(cap, "CapBadge", [m.chrome, m.emblem], outline, -0.003, 0.0045, 0, 1, inset=0.05, uv_scale=k)
    spin = join([spin, badge], f"{name}_Spin")
    spin.parent = pivot
