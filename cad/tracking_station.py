from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

from landmark_kit import Assembly, Builder, Flat, Point, lerp, polar, save_report
from landmark_solids import ball, box, cone, drum, hull, minus, plate, save, save_step, turned

HERE = Path(__file__).resolve().parent
PLAN: dict[str, Any] = json.loads((HERE / "tracking-station.json").read_text())
TAU = math.tau
POSES = {"lifts": 8, "turns": 12}


def terrace_outline(grow: float = 0.0) -> list[Flat]:
    plan = PLAN["terrace"]
    radius, (west, east, north, south), corner = plan["radius"] + grow, plan["lobe"], plan["corner"]
    west, east, north, south = west - grow, east + grow, north - grow, south + grow
    first, last = math.atan2(-math.sqrt(radius**2 - east**2), east), math.atan2(south, -math.sqrt(radius**2 - south**2))
    if last < first:
        last += TAU
    steps = 40
    ring = [(radius * math.cos(first + (last - first) * i / steps), radius * math.sin(first + (last - first) * i / steps)) for i in range(steps + 1)]
    return ring + [(west + corner, south), (west, south - corner), (west, north + corner), (west + corner, north), (east - corner, north), (east, north + corner)]


def terrace(build: Builder) -> None:
    plan = PLAN["terrace"]
    outer, inner = terrace_outline(), terrace_outline(-plan["thick"])
    build.solid("concrete", plate(outer, plan["down"], "xz", -plan["down"] / 2), "terrace")
    build.solid("concrete", minus(plate(outer, plan["wall"], "xz", plan["wall"] / 2), plate(inner, plan["wall"] + 1, "xz", plan["wall"] / 2)), "parapet")
    cap = terrace_outline(0.09)
    build.solid("concrete", minus(plate(cap, 0.14, "xz", plan["wall"] + 0.07), plate(terrace_outline(-plan["thick"] - 0.09), 1, "xz", plan["wall"])), "coping")
    band = terrace_outline(0.22)
    build.solid("concrete", minus(plate(band, 0.4, "xz", -0.42), plate(inner, 2, "xz", -0.4)), "band")
    middle = terrace_outline(-plan["thick"] / 2)
    build.rail([(x, plan["wall"] + 0.14, z) for x, z in middle], plan["fence"] - plan["wall"], 2.4, True, (0.36, 0.68, 1.0), 0.08)
    west, _, north, south = plan["lobe"]
    for i in range(6):
        z = lerp(north + 3.4, south - 3.4, i / 5)
        build.solid("concrete", plate([(z - 0.35, -0.65), (z + 0.35, -0.65), (z + 0.35, -13), (z - 0.35, -13)], 1.1, "yz", west - 0.4), "buttress")
    for i in range(8):
        x = lerp(west + 3.4, -9.4, i / 7)
        build.solid("concrete", plate([(x - 0.35, -0.65), (x + 0.35, -0.65), (x + 0.35, -13), (x - 0.35, -13)], 1.1, "xy", north - 0.4), "buttress")
    for i in range(7):
        build.solid("dark", drum((west - 0.02, -1.45, lerp(north + 5.2, south - 5.2, i / 6)), 0.11, 0.5, "x"), "weep")


def radius_at(rise: float) -> float:
    profile = PLAN["shaft"]["profile"]
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        if y1 > y0 and y0 <= rise <= y1:
            return lerp(r0, r1, (rise - y0) / (y1 - y0))
    return float(profile[-1][0])


def shaft(build: Builder) -> None:
    plan = PLAN["shaft"]
    build.solid("concrete", turned([(0.0, -1.0), (9.3, -1.0), *[(r, y) for r, y in plan["profile"]], (0.0, 19.0)]), "shaft", True)
    for low, high, count in [*plan["windows"], *plan["slots"]]:
        middle, narrow = (low + high) / 2, count == 7
        wide = 0.55 if narrow else 1.5
        for i in range(count):
            angle = (i + 0.5) / count * TAU
            reach, lean = radius_at(middle), math.atan2(radius_at(low) - radius_at(high), high - low)
            yaw = math.pi / 2 - angle
            at = polar(reach, angle, middle)
            build.solid("glass", box(at, (wide, high - low, 0.3), yaw, -lean), "window")
            for side in (-1, 1):
                offset = side * (wide / 2 + 0.08)
                spot = (at[0] + math.cos(yaw) * offset, at[1], at[2] - math.sin(yaw) * offset)
                build.solid("frame", box(spot, (0.16, high - low + 0.34, 0.62), yaw, -lean), "jamb")
            for level in (low - 0.09, high + 0.09):
                build.solid("frame", box(polar(radius_at(level), angle, level), (wide + 0.36, 0.18, 0.78), yaw, -lean), "sill")
            if not narrow:
                build.solid("frame", box(at, (0.08, high - low, 0.4), yaw, -lean), "mullion")
    for level in (5.55, 10.4, 15.5):
        reach = radius_at(level) + 0.09
        build.solid("concrete", minus(turned([(reach - 0.6, level - 0.16), (reach, level - 0.16), (reach, level + 0.16), (reach - 0.6, level + 0.16)])), "string course", True)
    gallery = PLAN["gallery"]
    build.solid("concrete", turned([(5.0, gallery["low"]), (gallery["radius"], gallery["low"]), (gallery["radius"], gallery["high"]), (5.0, gallery["high"])]), "gallery")
    build.solid("steel", turned([(gallery["radius"] - 0.06, gallery["low"] - 0.12), (gallery["radius"] + 0.05, gallery["low"] - 0.12), (gallery["radius"] + 0.05, gallery["high"] + 0.16), (gallery["radius"] - 0.06, gallery["high"] + 0.16)]), "toe board")
    ring = [polar(gallery["radius"] - 0.1, i / 32 * TAU, gallery["high"]) for i in range(32)]
    build.rail(ring, 1.12, 9.0, True, (0.48, 1.0), 0.075)
    for i in range(gallery["brackets"]):
        angle = (i + 0.5) / gallery["brackets"] * TAU
        build.bar("steel", polar(radius_at(17.2), angle, 17.2), polar(gallery["radius"] - 0.5, angle, 18.95), 0.2, 0.3)
    rail = PLAN["rail"]
    build.solid("dark", turned([(rail["radius"] - rail["wide"] / 2, rail["low"]), (rail["radius"] + rail["wide"] / 2, rail["low"]), (rail["radius"] + rail["wide"] / 2, rail["high"] - 0.02), (rail["radius"] - rail["wide"] / 2, rail["high"] - 0.02)]), "azimuth rail")
    tray = -2.02
    for side in (-1, 1):
        for k in range(10):
            low, high = 0.9 + k * 1.72, 0.9 + (k + 1) * 1.72
            a, b = polar(radius_at(low) + 0.22, tray + side * 0.055, low), polar(radius_at(high) + 0.22, tray + side * 0.047, high)
            build.bar("steel", a, b, 0.34, 0.16)
    top = 15.6
    for angle, inward in ((-2.62, 0.0),):
        away = radius_at(0.9) + 2.1
        centre = polar(away, angle)
        yaw = math.pi / 2 - angle
        right, out = (math.cos(yaw), -math.sin(yaw)), (math.cos(angle), math.sin(angle))
        spot = lambda a, b, y: (centre[0] + right[0] * a + out[0] * b, y, centre[2] + right[1] * a + out[1] * b)
        for a in (-1.7, 1.7):
            for b in (-1.35, 1.35):
                build.bar("steel", spot(a, b, 0), spot(a, b, top + 1.1), 0.18)
        flights = 5
        for k in range(flights):
            low, high, way = top * k / flights, top * (k + 1) / flights, 1 if k % 2 == 0 else -1
            for b in (-0.75, 0.75):
                build.bar("steel", spot(-1.35 * way, b * way * 0.5 + (0.62 if way > 0 else -0.62), low), spot(1.35 * way, b * way * 0.5 + (0.62 if way > 0 else -0.62), high), 0.07, 0.26)
            for step in range(1, 9):
                share = step / 9
                build.solid("steel", box(spot(lerp(-1.35, 1.35, share) * way, 0.62 if way > 0 else -0.62, lerp(low, high, share)), (0.26, 0.05, 0.74), yaw), "tread")
            build.solid("steel", box(spot(1.55 * way, 0, high), (0.62, 0.08, 2.6), yaw), "landing")
            build.rail([spot(-1.7, 1.35, high), spot(1.7, 1.35, high)], 1.05, 3.4, False, (0.5, 1.0), 0.06)
            build.rail([spot(1.7 * way, -1.35, high), spot(1.7 * way, 1.35, high)], 1.05, 2.7, False, (0.5, 1.0), 0.06)
            build.bar("steel", spot(-1.7, 1.35, low), spot(1.7, 1.35, high), 0.09)
        door = radius_at(top) - 0.1
        build.solid("steel", box((math.cos(angle) * (door + 1.6), top - 0.06, math.sin(angle) * (door + 1.6)), (1.5, 0.12, 3.4), yaw), "bridge")
        build.solid("dark", box((math.cos(angle) * door, top + 1.05, math.sin(angle) * door), (1.1, 2.1, 0.4), yaw), "upper door")
    entry = -2.98
    build.solid("dark", box(polar(9.25, entry, 1.2), (2.4, 2.4, 0.3), math.pi / 2 - entry), "door")
    build.solid("concrete", box(polar(10.1, entry, 2.75), (4.2, 0.24, 2.6), math.pi / 2 - entry), "canopy")


def house(build: Builder) -> None:
    plan = PLAN["house"]
    (cx, cz), (long, tall, deep) = plan["centre"], plan["size"]
    west, east, north, south = cx - long / 2, cx + long / 2, cz - deep / 2, cz + deep / 2
    ground, slab = 3.35, 0.38
    build.solid("render", box((cx + 0.4, ground / 2, cz + 0.4), (long - 2.4, ground, deep - 2.2)), "ground floor")
    build.solid("concrete", box((cx, ground + slab / 2, cz), (long, slab, deep)), "floor slab")
    build.solid("render", box((cx, (ground + slab + tall) / 2, cz), (long - 0.5, tall - ground - slab, deep - 0.5)), "upper floor")
    build.solid("concrete", box((cx, tall + plan["roof"] / 2, cz), (long + 0.7, plan["roof"], deep + 0.7)), "roof")
    curb = plan["roof"] + tall
    for x0, x1, z0, z1 in ((west - 0.35, east + 0.35, north - 0.35, north - 0.1), (west - 0.35, east + 0.35, south + 0.1, south + 0.35), (west - 0.35, west - 0.1, north - 0.1, south + 0.1), (east + 0.1, east + 0.35, north - 0.1, south + 0.1)):
        build.solid("concrete", box(((x0 + x1) / 2, curb + 0.14, (z0 + z1) / 2), (x1 - x0, 0.28, z1 - z0)), "curb")
    build.rail([(west, curb + 0.25, north), (east, curb + 0.25, north), (east, curb + 0.25, south), (west, curb + 0.25, south)], 0.9, 2.3, True, (0.5, 1.0), 0.06)
    low, high = 4.75, 6.75
    middle, bay = (low + high) / 2, 1.55
    for side, face in ((-1, north + 0.25), (1, south - 0.25)):
        build.solid("glass", box((cx, middle, face), (long - 1.7, high - low, 0.12)), "ribbon")
        build.solid("frame", box((cx, low - 0.08, face + side * 0.12), (long - 1.3, 0.16, 0.5)), "sill")
        build.solid("concrete", box((cx, high + 0.1, face + side * 0.35), (long - 1.0, 0.16, 1.0)), "shade")
        count = round((long - 1.7) / bay)
        for i in range(count + 1):
            build.solid("frame", box((west + 0.85 + i * (long - 1.7) / count, middle, face + side * 0.22), (0.09, high - low, 0.42)), "fin")
    for side, face in ((-1, west + 0.25), (1, east - 0.25)):
        build.solid("glass", box((face, middle, cz), (0.12, high - low, deep - 1.7)), "ribbon")
        build.solid("frame", box((face + side * 0.12, low - 0.08, cz), (0.5, 0.16, deep - 1.3)), "sill")
        build.solid("concrete", box((face + side * 0.35, high + 0.1, cz), (1.0, 0.16, deep - 1.0)), "shade")
        count = round((deep - 1.7) / bay)
        for i in range(count + 1):
            build.solid("frame", box((face + side * 0.22, middle, north + 0.85 + i * (deep - 1.7) / count), (0.42, high - low, 0.09)), "fin")
    for i in range(7):
        build.solid("concrete", box((lerp(west + 0.45, east - 0.45, i / 6), ground / 2, north + 0.45), (0.36, ground, 0.36)), "column")
    for i in range(1, 4):
        build.solid("concrete", box((west + 0.45, ground / 2, lerp(north + 0.45, south - 0.45, i / 3)), (0.36, ground, 0.36)), "column")
    for i in range(5):
        x = lerp(west + 3.2, east - 2.4, i / 4)
        build.solid("glass" if i != 2 else "dark", box((x, 1.55 if i != 2 else 1.2, north + 1.48), (2.1, 1.5 if i != 2 else 2.4, 0.14)), "ground window")
        build.solid("frame", box((x, 2.4 if i != 2 else 2.48, north + 1.44), (2.34, 0.12, 0.26)), "lintel")
    top = curb
    for x, z, size in ((cx + 4.6, cz + 1.4, (3.0, 1.35, 1.9)), (cx + 1.0, cz + 1.7, (1.9, 1.1, 1.6)), (cx + 6.4, cz - 2.2, (1.5, 0.95, 1.2))):
        build.solid("steel", box((x, top + 0.18 + size[1] / 2, z), size, edge=0.05), "cooler")
        build.solid("dark", box((x, top + 0.2 + size[1] * 0.55, z - size[2] / 2 - 0.01), (size[0] * 0.8, size[1] * 0.6, 0.06)), "louvre")
        build.solid("dark", drum((x, top + 0.22 + size[1], z), size[2] * 0.33, 0.12), "fan")
    for i in range(3):
        x = cx + 7.6 - i * 0.55
        build.bar("steel", (x, top + 0.45, cz + 3.4), (cx - 3.0, top + 0.45, cz + 3.4), 0.18, 0.12)
    build.bar("steel", (east - 0.2, top + 0.5, cz + 3.4), (-10.2, top + 0.5, cz + 3.4), 0.6, 0.18)
    build.bar("steel", (-10.2, top + 0.5, cz + 3.4), polar(7.0, -2.31, top + 0.5), 0.6, 0.18)
    build.bar("steel", (-13.4, 0, cz + 3.4), (-13.4, top + 0.45, cz + 3.4), 0.24)
    for i, (x, z, size, yaw, tilt) in enumerate(((cx - 0.6, cz - 2.4, 1.25, 2.6, 0.62), (cx - 3.2, cz + 1.8, 0.95, 3.5, 0.4))):
        build.bar("steel", (x, top, z), (x, top + 1.5 + size * 0.3, z), 0.16)
        rim = [(size * math.cos(k / 24 * TAU), size * math.sin(k / 24 * TAU)) for k in range(24)]
        front, back = [], []
        for a, b in rim:
            y, zz = b * math.cos(tilt), -b * math.sin(tilt)
            front.append((x + a * math.cos(yaw) + (zz + 0.34) * math.sin(yaw), top + 1.7 + size * 0.5 + y, z - a * math.sin(yaw) + (zz + 0.34) * math.cos(yaw)))
            back.append((x + a * 0.3 * math.cos(yaw) + (zz * 0.3) * math.sin(yaw), top + 1.7 + size * 0.5 + y * 0.3 - 0.12, z - a * 0.3 * math.sin(yaw) + (zz * 0.3) * math.cos(yaw)))
        build.solid("paint", hull([back, front]), "small dish")
    mast = (west + 0.9, top, south - 1.0)
    build.bar("steel", mast, (mast[0], top + 7.6, mast[2]), 0.2, None, True)
    build.bar("steel", (mast[0] - 1.0, top + 5.2, mast[2]), (mast[0] + 1.0, top + 5.2, mast[2]), 0.09)
    for way in (-1, -0.35, 0.35, 1):
        build.bar("steel", (mast[0] + way, top + 4.6, mast[2]), (mast[0] + way, top + 6.6, mast[2]), 0.07)
    build.solid("lamp", ball((mast[0], top + 7.8, mast[2]), 0.24), "warning lamp")
    for x, z in PLAN["soffit"]:
        build.solid("steel", drum((x, ground - 0.07, z), 0.19, 0.14), "soffit lamp")


def radomes(build: Builder) -> None:
    for x, z, radius, low in PLAN["radomes"]:
        build.solid("concrete" if low < 2 else "steel", turned([(0.0, 0.0), (radius * 0.82, 0.0), (radius * 0.82, 0.5), (radius * 0.76, 0.6), (radius * 0.76, 1.15), (0.0, 1.15)], (x, low - 1.0, z)), "radome ring")
        build.solid("radome", ball((x, low + radius * 0.8, z), radius), "radome", True)
        build.solid("dark", box((x - radius * 0.66, low + 0.5, z - radius * 0.5), (0.2, 1.7, 0.8), 0.65), "radome door")


def turret(build: Builder) -> None:
    build.group = "turret"
    ring, arms, bearing, cabin = PLAN["ring"], PLAN["arms"], PLAN["bearing"], PLAN["cabin"]
    lift = PLAN["parts"]["dish"]["pivot"][1]
    build.solid("paint", turned([(ring["inner"], ring["low"]), (ring["outer"], ring["low"]), (ring["outer"], ring["high"]), (ring["inner"], ring["high"])]), "ring beam", True)
    build.solid("steel", turned([(2.4, ring["high"] - 0.35), (ring["inner"] + 0.05, ring["high"] - 0.35), (ring["inner"] + 0.05, ring["high"] - 0.22), (2.4, ring["high"] - 0.22)]), "turret deck")
    for i in range(12):
        angle = i / 12 * TAU
        yaw = math.pi / 2 - angle
        build.solid("steel", box(polar(PLAN["rail"]["radius"], angle, 0.6), (1.5, 0.5, 0.8), yaw, edge=0.06), "bogie")
        for way in (-0.46, 0.46):
            spot = (PLAN["rail"]["radius"] * math.cos(angle) + math.cos(yaw) * way, 0.33, PLAN["rail"]["radius"] * math.sin(angle) - math.sin(yaw) * way)
            wheel = [(0.33 * math.cos(k / 14 * TAU), 0.33 * math.sin(k / 14 * TAU)) for k in range(14)]
            faces = [[(spot[0] + math.cos(yaw) * a + math.cos(angle) * out, spot[1] + b, spot[2] - math.sin(yaw) * a + math.sin(angle) * out) for a, b in wheel] for out in (-0.19, 0.19)]
            build.solid("dark", hull(faces), "wheel")
    build.rail([polar(ring["outer"] - 0.08, i / 28 * TAU, ring["high"]) for i in range(28)], 1.05, 9.0, True, (0.5, 1.0), 0.07)
    for side in (-1, 1):
        x = side * arms["x"]
        top, front, rear = (x, lift - 0.4, 0.0), (x, arms["foot"], arms["front"]), (x, arms["foot"], arms["rear"])
        for foot in (front, rear):
            build.bar("paint", foot, top, arms["leg"][0], arms["leg"][1], up=(1.0, 0.0, 0.0), slim=False)
            build.solid("paint", box((foot[0], arms["foot"] + 0.12, foot[2]), (1.5, 0.26, 1.7)), "foot plate")
        share = (arms["tie"] - arms["foot"]) / (lift - 0.4 - arms["foot"])
        a, b = lerp(arms["front"], 0, share), lerp(arms["rear"], 0, share)
        build.bar("paint", (x, arms["tie"], a), (x, arms["tie"], b), 0.5, 0.6, up=(1.0, 0.0, 0.0), slim=False)
        low = 0.12
        build.bar("paint", (x, arms["foot"] + low, 0.0), (x, arms["tie"], a * 0.96), 0.34, None, True)
        build.bar("paint", (x, arms["foot"] + low, 0.0), (x, arms["tie"], b * 0.96), 0.34, None, True)
        build.bar("paint", (x, arms["tie"], 0.0), (x, lift - 1.2, 0.0), 0.3, None, True)
        for face in (-0.5, 0.5):
            build.solid("paint", plate([(-2.05, lift - 3.6), (1.75, lift - 3.6), (1.15, lift + 0.2), (0.7, lift + 1.0), (-0.7, lift + 1.0), (-1.15, lift + 0.2)], 0.08, "yz", x + face), "gusset")
        build.solid("paint", drum((x, lift, 0), bearing["radius"], bearing["wide"], "x"), "bearing", True)
        build.solid("steel", drum((x + side * (bearing["wide"] / 2 + 0.12), lift, 0), bearing["radius"] * 0.72, 0.26, "x"), "bearing cap", True)
        for i in range(10):
            angle = i / 10 * TAU
            build.solid("dark", drum((x + side * (bearing["wide"] / 2 + 0.03), lift + math.sin(angle) * 0.98, math.cos(angle) * 0.98), 0.075, 0.12, "x"), "bolt")
        deck, outside = lift - 1.55, x + side * 1.62
        build.solid("steel", box((outside, deck, 0), (1.5, 0.1, 3.6)), "bearing deck")
        for z in (-1.7, 0, 1.7):
            build.bar("steel", (x + side * 0.5, deck - 1.2, z * 0.5), (outside + side * 0.6, deck - 0.08, z), 0.12)
        edge = outside + side * 0.72
        build.rail([(x + side * 0.95, deck + 0.05, -1.75), (edge, deck + 0.05, -1.75), (edge, deck + 0.05, 1.75), (x + side * 0.95, deck + 0.05, 1.75)], 1.08, 1.75, False, (0.5, 1.0), 0.06)
        build.ladder((x + side * 0.62, arms["foot"], arms["rear"] - 0.25), (x + side * 0.62, deck + 1.1, -1.55), (1.0, 0.0, 0.0))
        build.bar("steel", (x - side * 0.05, arms["foot"], arms["front"] + 0.62), (x - side * 0.05, lift - 1.3, 1.02), 0.42, 0.12, up=(1.0, 0.0, 0.0))
    build.bar("paint", (-arms["x"], arms["foot"] + 0.3, arms["rear"]), (arms["x"], arms["foot"] + 0.3, arms["rear"]), 0.7, 0.7, slim=False)
    build.bar("paint", (-arms["x"], arms["foot"] + 0.3, arms["front"]), (arms["x"], arms["foot"] + 0.3, arms["front"]), 0.7, 0.7, slim=False)
    size, centre = cabin["size"], cabin["centre"]
    build.solid("cabin", box((centre[0], centre[1], centre[2]), (size[0], size[1], size[2]), edge=0.09), "machine cabin")
    build.solid("steel", box((centre[0], centre[1] - size[1] / 2 - 0.14, centre[2] + 0.5), (size[0] + 0.7, 0.26, size[2] + 1.9)), "cabin floor")
    build.solid("steel", box((centre[0], centre[1] + size[1] / 2 + 0.05, centre[2]), (size[0] + 0.3, 0.12, size[2] + 0.3)), "cabin roof")
    for x in (-2.9, 2.9):
        build.bar("paint", (x, ring["low"] + 0.2, -6.9), (x, centre[1] - size[1] / 2 - 0.3, centre[2] - size[2] / 2 + 0.3), 0.3, 0.42)
    for x in (-2.3, 0, 2.3):
        build.solid("glass", box((x, centre[1] + 0.35, centre[2] - size[2] / 2 - 0.01), (1.5, 1.0, 0.08)), "cabin window")
    for side in (-1, 1):
        build.solid("glass", box((side * (size[0] / 2 + 0.01), centre[1] + 0.35, centre[2] - 0.7), (0.08, 1.0, 1.6)), "cabin window")
        build.solid("dark", box((side * (size[0] / 2 + 0.02), centre[1] - 0.2, centre[2] + 1.3), (0.08, 1.9, 0.9)), "louvre")
    build.rail([(-size[0] / 2, centre[1] + size[1] / 2 + 0.1, centre[2] + size[2] / 2), (-size[0] / 2, centre[1] + size[1] / 2 + 0.1, centre[2] - size[2] / 2), (size[0] / 2, centre[1] + size[1] / 2 + 0.1, centre[2] - size[2] / 2), (size[0] / 2, centre[1] + size[1] / 2 + 0.1, centre[2] + size[2] / 2)], 1.0, 2.2, False, (0.5, 1.0), 0.06)
    build.solid("steel", box((1.7, centre[1] + size[1] / 2 + 0.62, centre[2] - 0.4), (1.9, 1.0, 1.4), edge=0.05), "cooler")
    build.solid("steel", box((0.0, centre[1] + size[1] / 2 - 0.35, centre[2] - size[2] / 2 - 0.13), (0.42, 0.2, 0.26)), "cabin lamp")
    drive, sector = PLAN["drive"], PLAN["sector"]
    mesh = sector["radius"] + drive["pinion"] - 0.06
    spot = (0.0, lift - mesh * math.sin(drive["below"]), -mesh * math.cos(drive["below"]))
    build.solid("dark", drum(spot, drive["pinion"], sector["thick"] + 0.1, "x"), "pinion", True)
    for side in (-1, 1):
        build.solid("paint", box((side * 0.85, spot[1] - 0.05, spot[2] - 0.05), (0.7, 1.3, 1.25), edge=0.08), "gearbox")
        build.solid("steel", drum((side * 1.36, spot[1], spot[2] - 0.1), 0.3, 0.44, "x"), "motor", True)
        build.bar("paint", (side * 0.85, ring["high"] - 0.3, spot[2] - 0.9), (side * 0.85, spot[1] - 0.6, spot[2] - 0.3), 0.5, 0.6, slim=False)
        build.bar("paint", (side * 0.85, ring["high"] - 0.3, spot[2] + 1.3), (side * 0.85, spot[1] - 0.6, spot[2] + 0.1), 0.34, 0.4, slim=False)


def skin_rise(radius: float) -> float:
    mirror = PLAN["reflector"]
    return mirror["vertex"] + radius * radius / (4 * mirror["focus"])


def truss_deep(radius: float) -> float:
    rings, deep = PLAN["truss"]["rings"], PLAN["truss"]["deep"]
    share = max(0.0, min(1.0, (radius - rings[0]) / (rings[-1] - rings[0])))
    return lerp(deep[0], deep[1], share**0.85)


def dish(build: Builder) -> None:
    build.group = "dish"
    mirror, truss, hub, yoke, ballast, sector, feed = (PLAN[name] for name in ("reflector", "truss", "hub", "yoke", "ballast", "sector", "feed"))
    build.solid("paint", turned([(hub["inner"], hub["low"]), (hub["outer"], hub["low"]), (hub["outer"], hub["low"] + 0.35), (hub["outer"] - 0.35, hub["low"] + 0.5), (hub["outer"] - 0.35, hub["high"] - 0.4), (hub["outer"], hub["high"] - 0.2), (hub["outer"], hub["high"]), (hub["inner"], hub["high"])]), "hub", True)
    build.solid("steel", turned([(0.0, hub["low"] + 0.6), (hub["inner"] + 0.05, hub["low"] + 0.6), (hub["inner"] + 0.05, hub["low"] + 0.7), (0.0, hub["low"] + 0.7)]), "hub floor")
    skin = 0.24 + mirror["skin"] / 2
    rings = truss["rings"]
    for i in range(truss["ribs"]):
        angle = (i + 0.5) / truss["ribs"] * TAU
        side = (-math.sin(angle), 0.0, math.cos(angle))
        tops = [polar(r, angle, skin_rise(r) - skin) for r in rings]
        lows = [polar(r, angle, skin_rise(r) - skin - truss_deep(r)) for r in rings]
        for k in range(len(rings) - 1):
            build.bar("paint", tops[k], tops[k + 1], truss["chord"] * 0.8, truss["chord"], up=side)
            build.bar("paint", lows[k], lows[k + 1], truss["chord"], truss["chord"], up=side)
            middle = tuple(lerp(tops[k][j], tops[k + 1][j], 0.5) for j in range(3))
            build.bar("paint", lows[k], (middle[0], middle[1], middle[2]), truss["web"], None, True)
            build.bar("paint", (middle[0], middle[1], middle[2]), lows[k + 1], truss["web"], None, True)
            build.bar("paint", lows[k + 1], tops[k + 1], truss["web"], None, True)
    for k, radius in enumerate(rings[1:], 1):
        for i in range(truss["ribs"]):
            a, b = (i + 0.5) / truss["ribs"] * TAU, (i + 1.5) / truss["ribs"] * TAU
            low = skin_rise(radius) - skin - truss_deep(radius)
            build.bar("paint", polar(radius, a, low), polar(radius, b, low), truss["ring"], None, True)
            build.bar("paint", polar(radius, a, skin_rise(radius) - skin), polar(radius, b, skin_rise(radius) - skin), truss["ring"] * 0.8, None, True)
            if k < len(rings) - 1:
                build.bar("paint", polar(radius, a, low), polar(radius, b, skin_rise(radius) - skin), truss["web"] * 0.8, None, True)
                outer = rings[k + 1]
                build.bar("paint", polar(radius, a, low), polar(outer, b, skin_rise(outer) - skin - truss_deep(outer)), truss["web"] * 0.8, None, True)
    for side in (-1, 1):
        x = side * yoke["x"]
        build.solid("paint", plate([(-3.1, hub["low"] + 0.5), (3.1, hub["low"] + 0.5), (2.6, 1.6), (1.1, -0.9), (-1.1, -0.9), (-2.6, 1.6)], yoke["thick"], "yz", x), "yoke")
        build.solid("steel", drum((side * 5.6, 0, 0), yoke["axle"], 2.2, "x"), "axle", True)
        build.solid("paint", drum((side * 5.02, 0, 0), 0.95, 0.12, "x"), "axle flange", True)
        build.bar("paint", (side * 3.7, hub["low"] + 0.3, -2.2), (x, 0.4, -1.2), 0.3, 0.4, slim=False)
        build.bar("paint", (side * 3.7, hub["low"] + 0.3, 2.2), (x, 0.4, 1.2), 0.3, 0.4, slim=False)
        centre = side * (ballast["inner"] + ballast["outer"]) / 2
        for z in (-1.5, 1.5):
            build.bar("paint", (side * 3.9, hub["low"] + 0.2, z * 1.5), (centre, -ballast["near"] - 0.2, z), 0.42, 0.56, slim=False)
        build.bar("paint", (side * 3.95, -0.6, -1.5), (side * 3.3, -3.3, 1.5), 0.24, None, True)
        build.bar("paint", (side * 3.95, -0.6, 1.5), (side * 3.3, -3.3, -1.5), 0.24, None, True)
        slabs = 5
        for i in range(slabs):
            low, high = lerp(ballast["near"], ballast["far"], i / slabs), lerp(ballast["near"], ballast["far"], (i + 1) / slabs)
            half = min(ballast["half"], math.sqrt(8.55**2 - high**2))
            build.solid("weight", box((centre, -(low + high) / 2, 0), (ballast["outer"] - ballast["inner"], high - low - 0.05, half * 2), edge=0.05), "counterweight")
    outline: list[Flat] = []
    inner, outer, half, teeth = sector["radius"] - sector["deep"], sector["radius"], sector["half"], sector["teeth"]
    for i in range(teeth):
        for share, reach in ((0.0, outer - 0.12), (0.22, outer), (0.5, outer), (0.72, outer - 0.12)):
            angle = -half + (i + share) / teeth * half * 2
            outline.append((math.sin(angle) * reach, -math.cos(angle) * reach))
    for i in range(17):
        angle = half - i / 16 * half * 2
        outline.append((math.sin(angle) * inner, -math.cos(angle) * inner))
    build.solid("dark", plate(outline, sector["thick"], "yz", 0.0), "gear sector")
    for angle in (-half * 0.92, -half * 0.45, 0.0, half * 0.45, half * 0.92):
        build.bar("paint", (0.0, hub["low"] + 0.3, math.sin(angle) * 3.4), (0.0, -math.cos(angle) * (inner + 0.08), math.sin(angle) * (inner + 0.08)), 0.36, 0.3, up=(1.0, 0.0, 0.0), slim=False)
    for side in (-1, 1):
        build.bar("paint", (side * 2.6, hub["low"] + 0.4, 0.0), (0.0, -inner * 0.86, 0.0), 0.24, None, True)
    crown, ring = feed["crown"], feed["ring"]
    for i in range(4):
        angle = (i + 0.5) / 4 * TAU
        side = (-math.sin(angle), 0.0, math.cos(angle))
        foot, head = polar(feed["foot"], angle, skin_rise(feed["foot"])), polar(ring + 0.1, angle, crown)
        along = tuple((head[j] - foot[j]) for j in range(3))
        long = math.sqrt(sum(part * part for part in along))
        way = tuple(part / long for part in along)
        out = (way[1] * side[2] - way[2] * side[1], way[2] * side[0] - way[0] * side[2], way[0] * side[1] - way[1] * side[0])
        def chord(share: float, which: int) -> Point:
            deep = lerp(feed["deep"][0], feed["deep"][1], share)
            across, lift_ = ((-0.5, 0.0), (0.5, 0.0), (0.0, 0.86))[which]
            base = tuple(lerp(foot[j], head[j], share) + side[j] * across * deep - out[j] * lift_ * deep for j in range(3))
            return (base[0], base[1], base[2])
        for which in range(3):
            build.bar("paint", chord(0, which), chord(1, which), feed["chord"], None, True)
        for k in range(feed["bays"]):
            low, high = k / feed["bays"], (k + 1) / feed["bays"]
            for which in range(3):
                build.bar("paint", chord(low, which), chord(high, (which + 1) % 3), feed["lace"], None, True)
                build.bar("paint", chord(high, which), chord(high, (which + 1) % 3), feed["lace"], None, True)
        build.solid("steel", box(polar(feed["foot"], angle, skin_rise(feed["foot"]) + 0.16), (1.9, 0.26, 1.5), math.pi / 2 - angle, -math.atan(feed["foot"] / (2 * mirror["focus"]))), "leg shoe")
    build.solid("paint", turned([(ring - 0.2, crown - 0.2), (ring + 0.18, crown - 0.2), (ring + 0.18, crown + 0.24), (ring - 0.2, crown + 0.24)]), "crown ring", True)
    shape = [(feed["mirror"] * i / 8, crown - 0.95 + 0.62 * (i / 8) ** 2) for i in range(9)]
    build.solid("skin", turned([*shape, (feed["mirror"], crown - 0.2), (1.3, crown + 0.55), (0.0, crown + 0.55)]), "second mirror", True)
    build.solid("paint", turned([(0.0, crown + 0.5), (1.25, crown + 0.5), (1.25, crown + 1.5), (0.8, crown + 1.9), (0.0, crown + 1.9)]), "focus drive", True)
    for i in range(8):
        angle = i / 8 * TAU
        build.bar("paint", polar(ring, angle, crown + 0.1), polar(1.2, angle + 0.25, crown + 1.1), 0.12, None, True)
    build.bar("steel", (0.0, crown + 1.8, 0.0), (0.0, crown + 3.4, 0.0), 0.1)
    build.solid("lamp", ball((0.55, crown + 2.15, 0.0), 0.26), "warning lamp")
    for i in range(4):
        build.solid("lamp", ball(polar(mirror["radius"] + 0.06, (i + 0.5) / 4 * TAU, skin_rise(mirror["radius"]) + 0.2), 0.2), "rim lamp")
    low, high, tall = feed["cone"]
    base = mirror["vertex"] - 0.25
    build.solid("paint", cone((0.0, base + tall / 2, 0.0), low, high, tall), "feed cone", True)
    build.solid("steel", turned([(low - 0.05, base + 0.1), (low + 0.22, base + 0.1), (low + 0.22, base + 0.42), (low - 0.05, base + 0.42)]), "cone flange", True)
    for x, z, size in ((0.62, 0.35, 0.52), (-0.62, 0.35, 0.44), (0.0, -0.68, 0.5)):
        build.solid("steel", cone((x, base + tall + 0.32, z), size * 0.72, size, 0.7), "feed horn", True)
        build.solid("dark", drum((x, base + tall + 0.685, z), size * 0.86, 0.04), "horn window")
    build.rail([polar(low + 0.95, i / 14 * TAU, skin_rise(low + 0.95) + 0.05) for i in range(14)], 1.0, 9.0, True, (0.5, 1.0), 0.06)
    walk = [polar(5.2, i / 20 * TAU, 2.3) for i in range(20)]
    build.solid("steel", turned([(4.45, 2.22), (5.35, 2.22), (5.35, 2.3), (4.45, 2.3)]), "hub walk")
    build.rail(walk, 1.0, 9.0, True, (0.5, 1.0), 0.06)


def assemble() -> Assembly:
    build = Builder('tracking-station')
    terrace(build)
    shaft(build)
    house(build)
    radomes(build)
    turret(build)
    dish(build)
    return build.made


def check(made: Assembly) -> dict[str, Any]:
    import build123d as bd

    from landmark_solids import DEGREES, MM, Gap, bar_solid, smallest_gap

    skip = {"axle", "axle flange", "gear sector", "bearing", "pinion", "terrace", "azimuth rail", "weep", "buttress"}
    limits, mirror, chord = PLAN["parts"]["dish"], PLAN["reflector"], PLAN["truss"]["chord"] * 0.8
    lift, sit = PLAN["parts"]["dish"]["pivot"][1], PLAN["parts"]["turret"]["pivot"][1]

    def named(group: str, down: float, near: bool = True, far: bool = True) -> list[tuple[str, Any]]:
        place = bd.Pos(0, 0, -down * MM)
        found = [(part.label or part.paint, place * part.solid) for part in made.parts if part.group == group and part.label not in skip]
        for bar in made.bars:
            out = max(math.hypot(end[0], end[2]) for end in (bar.start, bar.end))
            if bar.group == group and ((near and out <= 13.0) or (far and out > 13.0 and max(bar.size) >= chord)):
                found.append((f"{bar.paint} bar", place * bar_solid(bar)))
        return found

    bowl = [(mirror["radius"] * i / 9, skin_rise(mirror["radius"] * i / 9)) for i in range(10)]
    rim = [("reflector", turned([*[(r, y - 0.1) for r, y in bowl], *[(r, y + 0.1) for r, y in reversed(bowl)]]))]
    inner, outer = named("dish", 0.0, True, False) + rim, named("dish", 0.0, False, True) + rim
    frame, ground = named("turret", lift), named("station", sit + lift, True, True)
    worst = {"dish and turret": Gap(math.inf, "", ""), "dish and station": Gap(math.inf, "", ""), "turret and station": Gap(math.inf, "", "")}
    poses: dict[str, float] = {}
    for step in range(POSES["lifts"] + 1):
        rise = lerp(limits["lowest"], limits["highest"], step / POSES["lifts"])
        tilt = bd.Rot((math.pi / 2 - rise) * DEGREES, 0, 0)
        gap = smallest_gap([(name, tilt * solid) for name, solid in inner], frame)
        if gap.metres < worst["dish and turret"].metres:
            worst["dish and turret"], poses["dish and turret"] = gap, round(rise * DEGREES, 1)
        leaned = [(name, tilt * solid) for name, solid in outer]
        for turn in range(POSES["turns"]):
            spin = bd.Rot(0, 0, turn / POSES["turns"] * 360)
            near = smallest_gap([(name, spin * solid) for name, solid in leaned], ground)
            if near.metres < worst["dish and station"].metres:
                worst["dish and station"], poses["dish and station"] = near, round(rise * DEGREES, 1)
    turning = [(name, solid) for name, solid in named("turret", -sit) if name in {"machine cabin", "cabin floor", "bearing deck", "ring beam", "wheel", "bogie"}]
    base = named("station", 0.0)
    for turn in range(POSES["turns"]):
        gap = smallest_gap([(name, bd.Rot(0, 0, turn / POSES["turns"] * 360) * solid) for name, solid in turning], base)
        if gap.metres < worst["turret and station"].metres:
            worst["turret and station"] = gap
    rows = {name: {"metres": round(gap.metres, 3), "first": gap.first, "second": gap.second, "lift": poses.get(name)} for name, gap in worst.items()}
    return {"name": made.name, "gaps": rows, "allowed": PLAN["clear"], "passed": all(row["metres"] >= PLAN["clear"][name] for name, row in rows.items())}


def main(folder: Path) -> None:
    made = assemble()
    save(made, folder, PLAN)
    if "--check" in sys.argv:
        save_report(folder, made.name, check(made))
    if "--step" in sys.argv:
        save_step(made, folder, made.groups())


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "out" / "cad")
