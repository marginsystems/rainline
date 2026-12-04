import math

import bpy
from mathutils import Vector

import car_textures
from car_materials import Mats
from car_parts import hull
from car_shape import NOSE, TAIL, TOP, Vec3, at, lin
from car_surface import Frame, Surface, decal, flat_quad, frame_on, prism, rounded_rect

FRONT: Vec3 = (0.0, 1.0, 0.0)
BACK: Vec3 = (0.0, -1.0, 0.0)
UP: Vec3 = (0.0, 0.0, 1.0)
DOWN: Vec3 = (0.0, 0.0, -1.0)
POD_X = (0.39, 0.71)
POD_FACE_U = 1.98
POD_REAR_U = 1.64
POD_BOTTOM = 0.59
POD_TOP = 0.772
POD_EDGE_RADIUS = 0.018
LENS_INSET = 0.06
LENS_ROUNDNESS = 0.008
LAMP_SIZE = (0.25, 0.084)
LAMP_Z = 0.715
LAMP_PROUD = 0.005
LAMP_BEZEL = 0.014
FOG_LAMP = (0.62, 0.275, 0.125, 0.052)
FOG_LENS_DEPTH = 0.005
FOG_UNDERCUT = 0.018
INDICATOR = (0.62, 0.46, 0.2, 0.036)
SIDE_MARKER = (1.98, 0.47, 0.075, 0.028)
TAIL_LAMP_X = (0.28, 0.78)
TAIL_LAMP_Z = (0.645, 0.795)
TAIL_LAMP_ROUND = 0.012
TAIL_INNER_WIDTH = 0.115
TAIL_DIVIDER = 0.016
TAIL_RIB_COUNT = 2
TAIL_PANEL_INSET = 0.008
LAMP_HEIGHT = 0.006
THIRD_BRAKE = (0.34, 0.022)
PLATE_BORDER = 0.014
FRONT_PLATE = (0.0, 0.385, car_textures.PLATE_SIZE[0], car_textures.PLATE_SIZE[1])
REAR_PLATE = (0.0, 0.495, car_textures.PLATE_SIZE[0], car_textures.PLATE_SIZE[1])
NOSE_BADGE = (0.0, 2.09, 0.07)
WORDMARK_Z = 0.72
MODEL_BADGE_AT = (0.55, 0.579)


def uv_rect(key: str) -> tuple[float, float, float, float]:
    x, y, w, h = car_textures.ATLAS[key]
    size = car_textures.ATLAS_SIZE
    return (x / size, 1.0 - (y + h) / size, (x + w) / size, 1.0 - y / size)


def put_decal(s: Surface, name: str, m: Mats, key: str, origin: Vec3, direction: Vec3, up: Vec3, width: float, nu: int = 14, nv: int = 3, offset: float = 0.003) -> list[bpy.types.Object]:
    frame = frame_on(s, origin, direction, up)
    if frame is None:
        return []
    height = width * car_textures.ATLAS[key][3] / car_textures.ATLAS[key][2]
    made = decal(s, name, [m.decal], frame, width, height, uv_rect(key), nu, nv, offset)
    return [made] if made is not None else []


def badge(s: Surface, m: Mats, origin: Vec3, direction: Vec3, up: Vec3, height: float) -> list[bpy.types.Object]:
    frame = frame_on(s, origin, direction, up)
    if frame is None:
        return []
    k = height / 2.0 / car_textures.EMBLEM_EXTENT
    outline = [(a * k, b * k) for a, b in car_textures.emblem_outline()]
    return [prism(frame, "Badge", [m.chrome, m.emblem], outline, -0.004, 0.006, 0, 1, inset=0.05, uv_scale=k)]


def licence_plate(s: Surface, m: Mats, spec: tuple[float, float, float, float], direction: Vec3, front: bool) -> list[bpy.types.Object]:
    x, z, width, height = spec
    origin = (x, -3.5 if front else 3.5, z)
    base = frame_on(s, origin, direction, UP)
    if base is None:
        return []
    lift = 0.0
    for da in (-width / 2, 0.0, width / 2):
        for db in (-height / 2, 0.0, height / 2):
            hit = s.cast(base.pt(da, db, 0.3), -base.n)
            if hit is not None:
                lift = max(lift, (hit[0] - base.o).dot(base.n))
    frame = Frame(base.o + base.n * (lift + 0.004), base.n, UP)
    back = -(lift + 0.004) - 0.02
    slab = prism(frame, "PlateFrame", [m.trim], rounded_rect(width + 2.0 * PLATE_BORDER, height + 2.0 * PLATE_BORDER, 0.012), back, 0.007, 0, 0, inset=0.02)
    face = flat_quad(frame, "Plate", [m.plate_front if front else m.plate_rear], width, height, 0.0074, (0.0, 0.0, 1.0, 1.0))
    return [slab, face]


def popup_lamp(s: Surface, m: Mats, side: float) -> list[bpy.types.Object]:
    x0, x1 = side * POD_X[0], side * POD_X[1]
    centre_x = (x0 + x1) / 2.0
    rear_z = lin(TOP, POD_REAR_U) - 0.01
    front_bot = POD_BOTTOM
    pts = [
        Vector(at(x0, POD_FACE_U, front_bot)),
        Vector(at(x1, POD_FACE_U, front_bot)),
        Vector(at(x0, POD_FACE_U - 0.02, POD_TOP)),
        Vector(at(x1, POD_FACE_U - 0.02, POD_TOP)),
        Vector(at(x0, POD_REAR_U, rear_z - 0.02)),
        Vector(at(x1, POD_REAR_U, rear_z - 0.02)),
        Vector(at(x0, POD_REAR_U, rear_z + 0.015)),
        Vector(at(x1, POD_REAR_U, rear_z + 0.015)),
    ]
    shroud = hull("PopupPod", pts, m.paint, angle=math.radians(32), bevel=POD_EDGE_RADIUS)
    lamp_frame = Frame(at(centre_x, POD_FACE_U - 0.006, LAMP_Z), (0.0, -1.0, 0.08), UP)
    recess = prism(lamp_frame, "LampRecess", [m.trim], rounded_rect(LAMP_SIZE[0] + LAMP_BEZEL * 2.4, LAMP_SIZE[1] + LAMP_BEZEL * 2.4, 0.012, steps=2), -0.024, LAMP_PROUD * 0.3, 0, 0)
    bezel = prism(lamp_frame, "LampBezel", [m.chrome], rounded_rect(LAMP_SIZE[0] + LAMP_BEZEL * 1.4, LAMP_SIZE[1] + LAMP_BEZEL * 1.4, 0.01, steps=2), -0.016, LAMP_PROUD * 0.65, 0, 0)
    lamp = prism(lamp_frame, "Headlamp", [m.trim, m.headlight], rounded_rect(LAMP_SIZE[0], LAMP_SIZE[1], LENS_ROUNDNESS), -0.012, LAMP_PROUD, 0, 1, inset=LENS_INSET, uv_scale=(LAMP_SIZE[0] / 2, LAMP_SIZE[1] / 2))
    return [shroud, recess, bezel, lamp]


def flat_lamp(s: Surface, name: str, mat: bpy.types.Material, origin: Vec3, direction: Vec3, width: float, height: float, radius: float, proud: float = LAMP_HEIGHT) -> list[bpy.types.Object]:
    frame = frame_on(s, origin, direction, UP)
    if frame is None:
        return []
    return [prism(frame, name, [mat], rounded_rect(width, height, radius, steps=2), -0.014, proud, 0, 0)]


def red_lens(s: Surface, m: Mats, name: str, x: float, z: float, width: float, height: float) -> list[bpy.types.Object]:
    frame = frame_on(s, at(x, TAIL - 1.0, z), BACK, UP)
    if frame is None:
        return []
    outline = rounded_rect(width, height, LENS_ROUNDNESS)
    return [prism(frame, name, [m.trim, m.taillight], outline, -0.014, LAMP_HEIGHT * 2, 0, 1, inset=LENS_INSET, uv_scale=(width / 2, height / 2))]


def side_marker(s: Surface, m: Mats, side: float) -> list[bpy.types.Object]:
    u, z, width, height = SIDE_MARKER
    frame = frame_on(s, at(side * 3.0, u, z), (-side, 0.0, 0.0), UP)
    if frame is None:
        return []
    return [prism(frame, "SideMarker", [m.marker], rounded_rect(width, height, 0.008, steps=2), -0.008, 0.004, 0, 0)]


def nose_details(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    x, u, height = NOSE_BADGE
    parts += badge(s, m, at(x, u, 3.0), DOWN, (0.0, -1.0, 0.0), height)
    parts += licence_plate(s, m, FRONT_PLATE, FRONT, True)
    for side in (-1.0, 1.0):
        parts += popup_lamp(s, m, side)
        ix, iz, iw, ih = INDICATOR
        parts += flat_lamp(s, "Indicator", m.marker, at(side * ix, NOSE + 1.0, iz), FRONT, iw, ih, 0.008)
        fx, fz, fw, fh = FOG_LAMP
        fog_frame = Frame(at(side * fx, NOSE - 0.10, fz), (side * 0.13, -1.0, 0.0), UP)
        parts.append(prism(fog_frame, "FogLamp", [m.trim, m.headlight], rounded_rect(fw, fh, LENS_ROUNDNESS), -FOG_UNDERCUT, FOG_LENS_DEPTH, 0, 1, inset=LENS_INSET, uv_scale=(fw / 2, fh / 2)))
        parts += side_marker(s, m, side)
    return parts


def tail_lamp(s: Surface, m: Mats, side: float) -> list[bpy.types.Object]:
    x0, x1 = TAIL_LAMP_X
    z0, z1 = TAIL_LAMP_Z
    zc, h = (z0 + z1) / 2.0, z1 - z0
    parts: list[bpy.types.Object] = []
    parts += flat_lamp(s, "TailHousing", m.trim, at(side * (x0 + x1) / 2.0, TAIL - 1.0, zc), BACK, x1 - x0, h, TAIL_LAMP_ROUND, proud=0.005)
    inner_x = x0 + TAIL_DIVIDER + TAIL_INNER_WIDTH / 2.0
    parts += flat_lamp(s, "TailAmber", m.marker, at(side * inner_x, TAIL - 1.0, zc + h / 4.0 - TAIL_DIVIDER / 4.0), BACK, TAIL_INNER_WIDTH, h / 2.0 - TAIL_DIVIDER * 1.4, 0.006, proud=0.009)
    parts += flat_lamp(s, "TailReverse", m.reverse_light, at(side * inner_x, TAIL - 1.0, zc - h / 4.0 + TAIL_DIVIDER / 4.0), BACK, TAIL_INNER_WIDTH, h / 2.0 - TAIL_DIVIDER * 1.4, 0.006, proud=0.009)
    red_x0 = x0 + 2.0 * TAIL_DIVIDER + TAIL_INNER_WIDTH
    red_w = x1 - TAIL_DIVIDER - red_x0
    rib = (h - TAIL_DIVIDER * (TAIL_RIB_COUNT + 1)) / TAIL_RIB_COUNT
    for k in range(TAIL_RIB_COUNT):
        rz = z0 + TAIL_DIVIDER + rib / 2.0 + k * (rib + TAIL_DIVIDER)
        parts += red_lens(s, m, "TailLamp", side * (red_x0 + red_w / 2.0), rz, red_w, rib)
    return parts


def tail_details(s: Surface, m: Mats) -> list[bpy.types.Object]:
    parts: list[bpy.types.Object] = []
    z0, z1 = TAIL_LAMP_Z
    panel_w = 2.0 * (TAIL_LAMP_X[0] - TAIL_PANEL_INSET)
    parts += flat_lamp(s, "TailPanel", m.trim, at(0.0, TAIL - 1.0, (z0 + z1) / 2.0), BACK, panel_w, z1 - z0, 0.006, proud=0.005)
    parts += put_decal(s, "Wordmark", m, "wordmark", at(0.0, TAIL - 1.0, WORDMARK_Z), BACK, UP, car_textures.WORDMARK_WIDTH, nu=20, nv=2, offset=0.007)
    parts += put_decal(s, "ModelBadge", m, "model", at(MODEL_BADGE_AT[0], TAIL - 1.0, MODEL_BADGE_AT[1]), BACK, UP, car_textures.MODEL_WIDTH, nu=16, nv=4, offset=0.006)
    parts += red_lens(s, m, "ThirdBrake", 0.0, z1 + 0.075, *THIRD_BRAKE)
    parts += licence_plate(s, m, REAR_PLATE, BACK, False)
    for side in (-1.0, 1.0):
        parts += tail_lamp(s, m, side)
    return parts


def badge_peak(height: float) -> float:
    return car_textures.EMBLEM_PEAK_TOP * height / 2.0 / car_textures.EMBLEM_EXTENT


def light_features() -> list[tuple[str, float]]:
    return [
        ("popupLampBezel", LAMP_BEZEL),
        ("indicator", INDICATOR[3]),
        ("fogLamp", FOG_LAMP[3]),
        ("tailDivider", TAIL_DIVIDER),
        ("tailRib", (TAIL_LAMP_Z[1] - TAIL_LAMP_Z[0] - TAIL_DIVIDER * (TAIL_RIB_COUNT + 1)) / TAIL_RIB_COUNT),
        ("thirdBrake", THIRD_BRAKE[1]),
        ("sideMarker", min(SIDE_MARKER[2:])),
        ("plateFrame", PLATE_BORDER),
        ("noseBadgePeak", badge_peak(NOSE_BADGE[2])),
    ]


def lights(s: Surface, m: Mats) -> list[bpy.types.Object]:
    return nose_details(s, m) + tail_details(s, m)
