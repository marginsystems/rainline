from __future__ import annotations

import json
import math
import random
import sys
from dataclasses import replace
from pathlib import Path
from typing import Any, Callable

sys.path.insert(0, str(Path(__file__).resolve().parent))

from landmark_kit import Assembly, Builder, Point, lerp, save_report
from landmark_solids import ball, box, drum, hull, save, save_step, stem, turned

HERE = Path(__file__).resolve().parent
PLAN: dict[str, Any] = json.loads((HERE / "port.json").read_text())
TAU = math.tau
SEED = 7311
DECK = float(PLAN["quay"]["deck"])
Place = Callable[[float, float, float], Point]
GROUNDED = {"workshop", "office", "mast foot", "gantry leg", "gantry sill", "gantry tyre", "trailer", "trailer wheels", "tractor", "leg", "sill beam", "bogie", "wheel"}


class Yard(Builder):
    def __init__(self) -> None:
        super().__init__("port", "port")
        self.lamps: list[dict[str, Any]] = []
        self.boxes: list[list[float]] = []
        self.chance = random.Random(SEED)

    def lamp(self, kind: str, at: Point, way: Point = (0.0, -1.0, 0.0), share: float = 1.0) -> None:
        self.lamps.append({"kind": kind, "at": [round(v, 3) for v in at], "way": [round(v, 3) for v in way], "share": share})

    def crate(self, x: float, y: float, z: float, livery: int | None = None, turn: float = 0.0) -> None:
        shares, same = PLAN["box"]["liveries"], self.boxes[-1][4] if self.boxes and self.chance.random() < PLAN["box"]["again"] else None
        paint = livery if livery is not None else same if same is not None else self.chance.choices(range(len(shares)), shares)[0]
        self.boxes.append([round(x, 3), round(y, 3), round(z, 3), turn, paint, round(self.chance.random(), 3)])


def quay(build: Yard) -> None:
    plan = PLAN["quay"]
    west, east, south, wall = plan["west"], plan["east"], plan["south"], plan["wall"]
    long, middle = west - east, (west + east) / 2
    build.solid("quay", box((middle, DECK - wall / 2, south / 2), (long, wall, -south)), "quay")
    build.solid("concrete", box((middle, DECK - 0.35, -0.42), (long, 1.3, 1.14)), "cope")
    for z in PLAN["crane"]["gauge"]:
        build.bar("steel", (-132.0, DECK + 0.05, z), (west - 3, DECK + 0.05, z), 0.4, 0.14, slim=False)
    count = int(long // plan["fender"])
    for i in range(count):
        x = east + 6 + i * plan["fender"]
        build.solid("dark", box((x, DECK - 2.3, 0.72), (1.9, 2.9, 0.36)), "fender")
        build.solid("dark", drum((x, DECK - 2.0, 0.36), 0.42, 0.5, "z"), "fender cell")
    for i in range(int(long // plan["bollard"])):
        x = east + 9 + i * plan["bollard"]
        build.solid("dark", turned([(0.0, 0.0), (0.42, 0.0), (0.3, 0.16), (0.24, 0.5), (0.4, 0.62), (0.36, 0.82), (0.0, 0.86)], (x, DECK + 0.3, -0.5)), "bollard")
    for z in (-0.9, south + 0.3):
        build.rail([(west - 0.4, DECK, z), (west - 0.4, DECK, (z + south) / 2 if z > -5 else z)], 1.1, 6.0)
    way = PLAN["causeway"]
    build.solid("quay", box(((east + way["to"]) / 2, DECK - 0.6, way["z"]), (east - way["to"], 1.2, way["wide"])), "causeway")
    for side in (-1, 1):
        z = way["z"] + side * (way["wide"] / 2 - 0.2)
        build.solid("concrete", box(((east + way["to"]) / 2, DECK + 0.45, z), (east - way["to"], 0.9, 0.3)), "causeway wall")
    span = int((east - way["to"]) // way["every"])
    for i in range(span):
        x = east - way["every"] * (i + 0.8)
        for z in (-5, 0, 5):
            build.solid("concrete", stem((x, -2.6, way["z"] + z), 0.7, 0.7, 5.6), "pile", True)
        build.solid("concrete", box((x, DECK - 1.7, way["z"]), (1.6, 1.1, way["wide"] - 1)), "pile cap")
        if i % 2 == 0:
            pole(build, (x, DECK, way["z"] + way["wide"] / 2 - 0.5), 9.5)
    shed = (-222.0, -51.0)
    build.solid("shed", box((shed[0], DECK + 4.4, shed[1]), (32, 8.8, 17)), "workshop")
    build.solid("steel", box((shed[0], DECK + 9.0, shed[1]), (32.8, 0.4, 17.8)), "workshop roof")
    for i in range(3):
        build.solid("dark", box((shed[0] - 10 + i * 10, DECK + 2.9, shed[1] + 8.52), (6.4, 5.8, 0.12)), "workshop door")
        build.lamp("wall", (shed[0] - 10 + i * 10, DECK + 7.2, shed[1] + 9.3))
    build.solid("litglass", box((shed[0] + 16.02, DECK + 5.4, shed[1]), (0.12, 1.5, 12)), "workshop window")
    office = (162.0, -112.0)
    build.solid("shed", box((office[0], DECK + 9.0, office[1]), (18, 18, 13)), "office")
    for k in range(5):
        for face in (-1, 1):
            build.solid("litglass", box((office[0], DECK + 2.3 + k * 3.5, office[1] + face * 6.52), (16.4, 1.7, 0.12)), "office window")
            build.solid("litglass", box((office[0] + face * 9.02, DECK + 2.3 + k * 3.5, office[1]), (0.12, 1.7, 11.4)), "office window")
    build.solid("concrete", box((office[0], DECK + 18.25, office[1]), (18.8, 0.5, 13.8)), "office roof")
    build.solid("litglass", box((office[0] - 4, DECK + 20.2, office[1] + 1), (7, 2.4, 6.4)), "control room")
    build.solid("steel", box((office[0] - 4, DECK + 21.6, office[1] + 1), (8.2, 0.4, 7.6)), "control room roof")


def pole(build: Yard, foot: Point, tall: float) -> None:
    build.bar("steel", foot, (foot[0], foot[1] + tall, foot[2]), 0.2, None, True)
    build.bar("steel", (foot[0], foot[1] + tall, foot[2]), (foot[0], foot[1] + tall + 0.2, foot[2] - 1.8), 0.13, None, True)
    build.lamp("street", (foot[0], foot[1] + tall + 0.05, foot[2] - 1.9))


def mast(build: Yard, x: float, z: float, tall: float) -> None:
    build.solid("concrete", drum((x, DECK + 0.6, z), 1.1, 1.2), "mast foot")
    build.solid("steel", stem((x, DECK + 1.2, z), 0.46, 0.2, tall), "mast", True)
    top = DECK + 1.2 + tall
    build.solid("steel", turned([(1.45, -0.12), (1.65, -0.12), (1.65, 0.12), (1.45, 0.12)], (x, top, z)), "mast ring")
    for i in range(4):
        angle = i / 4 * TAU
        build.bar("steel", (x, top + 0.5, z), (x + math.cos(angle) * 1.5, top, z + math.sin(angle) * 1.5), 0.1)
    for i in range(8):
        angle = (i + 0.5) / 8 * TAU
        spot = (x + math.cos(angle) * 1.75, top - 0.25, z + math.sin(angle) * 1.75)
        build.solid("dark", box((spot[0], spot[1] + 0.14, spot[2]), (0.62, 0.34, 0.5), math.pi / 2 - angle, 0.6), "mast lamp")
    build.lamp("mast", (x, top - 0.5, z))
    build.lamp("red", (x, top + 0.9, z), share=0.5)


def lattice(build: Yard, place: Place, near: float, far: float, bay: float, low: float, tall: float, half: float, chord: float, web: float) -> None:
    count = max(1, round((far - near) / bay))
    for x in (-half, half):
        for y, size in ((low, chord), (low + tall, chord * 0.85)):
            build.bar("crane", place(x, y, near), place(x, y, far), size, size, up=place_way(place, (1.0, 0.0, 0.0)), slim=False)
        for i in range(count):
            a, b = lerp(near, far, i / count), lerp(near, far, (i + 1) / count)
            middle = (a + b) / 2
            build.bar("crane", place(x, low, a), place(x, low + tall, middle), web, None, True)
            build.bar("crane", place(x, low + tall, middle), place(x, low, b), web, None, True)
            build.bar("crane", place(x, low, b), place(x, low + tall, b), web * 0.8, None, True)
    for i in range(count + 1):
        z = lerp(near, far, i / count)
        build.bar("crane", place(-half, low + tall, z), place(half, low + tall, z), web * 0.9, None, True)
        if i < count:
            onward = lerp(near, far, (i + 1) / count)
            build.bar("crane", place(-half, low + tall, z), place(half, low + tall, onward), web * 0.7, None, True)
    for x in (-half - 0.75, half + 0.75):
        for level in (0.55, 1.1):
            build.bar("steel", place(x, low + 0.1 + level, near), place(x, low + 0.1 + level, far), 0.08)
        build.bar("steel", place(x - math.copysign(0.36, x), low + 0.05, near), place(x - math.copysign(0.36, x), low + 0.05, far), 0.72, 0.08, up=place_way(place, (0.0, 1.0, 0.0)), slim=False)
        for i in range(count + 1):
            z = lerp(near, far, i / count)
            build.bar("steel", place(x, low + 0.1, z), place(x, low + 1.2, z), 0.08)


def runway(build: Yard, place: Place, near: float, far: float) -> None:
    low, rail = PLAN["crane"]["girder"]["low"], PLAN["crane"]["runway"]
    for side in (-1, 1):
        build.bar("crane", place(side * rail["web"], low - 0.45, near), place(side * rail["web"], low - 0.45, far), 0.14, 0.62, up=place_way(place, (0.0, 1.0, 0.0)), slim=False)
        build.bar("crane", place(side * rail["flange"], low - rail["drop"], near), place(side * rail["flange"], low - rail["drop"], far), 0.9, 0.12, up=place_way(place, (0.0, 1.0, 0.0)), slim=False)


def place_way(place: Place, way: Point) -> Point:
    zero, tip = place(0.0, 0.0, 0.0), place(*way)
    return (tip[0] - zero[0], tip[1] - zero[1], tip[2] - zero[2])


def crane(build: Yard, at: float, boom: float) -> None:
    plan = PLAN["crane"]
    (sea, land), half, (thick, deep), girder = plan["gauge"], plan["half"], plan["leg"], plan["girder"]
    sill, portal, top, low, tall, wide = plan["sill"], plan["portal"], plan["top"], girder["low"], girder["tall"], girder["half"]
    crown = plan["crown"]

    def spot(x: float, y: float, z: float) -> Point:
        return (at + x, DECK + y, z)

    for z in (sea, land):
        build.solid("crane", box(spot(0, sill, z), (half * 2 + 4.4, 1.7, 1.5), edge=0.06), "sill beam")
        build.solid("crane", box(spot(0, crown, z), (half * 2 + 1.7, 1.9, 1.5), edge=0.06), "top beam")
        for side in (-1, 1):
            build.solid("crane", box(spot(side * half, (sill + crown) / 2, z), (thick, crown - sill, deep), edge=0.07), "leg")
            for k in (-1, 1):
                build.solid("dark", box(spot(side * half + k * 2.3, 1.25, z), (3.6, 0.9, 0.8), edge=0.08), "bogie")
                for w in (-1.2, 0, 1.2):
                    build.solid("dark", drum(spot(side * half + k * 2.3 + w, 0.44, z), 0.42, 0.34, "z"), "wheel")
                build.solid("crane", box(spot(side * half + k * 1.2, 1.95, z), (1.0, 0.7, 0.7)), "equaliser")
            build.solid("safety", box(spot(side * (half + 5.0), 1.2, z), (0.5, 0.7, 0.7)), "buffer")
        for side in (-1, 1):
            build.solid("crane", box(spot(side * wide, (low + tall + crown) / 2 - 0.3, z), (0.9, crown - low - tall, 1.3)), "hanger")
            build.bar("crane", spot(side * (half - 0.6), crown - 5.2, z), spot(side * (half - 4.2), crown - 0.8, z), 0.6, 0.7, up=(0.0, 0.0, 1.0), slim=False)
    for side in (-1, 1):
        x = side * half
        build.solid("crane", box(spot(x, portal, (sea + land) / 2), (1.3, 1.9, sea - land - deep), edge=0.06), "portal beam")
        build.solid("crane", box(spot(x, top, (sea + land) / 2), (1.2, 1.6, sea - land - deep), edge=0.06), "side beam")
        build.bar("crane", spot(x, portal + 0.8, land + 0.6), spot(x, top - 0.9, (sea + land) / 2), 0.85, None, True, slim=False)
        build.bar("crane", spot(x, top - 0.9, (sea + land) / 2), spot(x, portal + 0.8, sea - 0.6), 0.85, None, True, slim=False)
        build.bar("crane", spot(x, sill + 0.7, land + 0.5), spot(x, portal - 0.8, (sea + land) / 2), 0.55, None, True, slim=False)
        build.bar("crane", spot(x, sill + 0.7, sea - 0.5), spot(x, portal - 0.8, (sea + land) / 2), 0.55, None, True, slim=False)
    apex_y, apex_z = plan["apex"]
    for side in (-1, 1):
        head = spot(side * 1.7, apex_y, apex_z)
        build.bar("crane", spot(side * 6.2, crown + 0.8, sea), head, 1.15, 1.0, up=(0.0, 0.0, 1.0), slim=False)
        build.bar("crane", spot(side * 6.2, crown + 0.8, land), head, 0.8, None, True, slim=False)
        build.bar("crane", head, spot(side * wide, low + tall, girder["back"] + 3), 0.34, None, True)
    for share in (0.3, 0.62, 0.9):
        y, reach, z = lerp(crown + 0.8, apex_y, share), lerp(6.2, 1.7, share), lerp(sea, apex_z, share)
        build.bar("crane", spot(-reach, y, z), spot(reach, y, z), 0.5, None, True, slim=False)
    build.solid("crane", box(spot(0, apex_y + 0.3, apex_z), (5.4, 1.0, 2.4), edge=0.08), "sheave head")
    build.solid("steel", box(spot(0, apex_y + 0.86, apex_z), (6.6, 0.1, 3.8)), "apex deck")
    build.rail([spot(-3.3, apex_y + 0.9, apex_z - 1.9), spot(3.3, apex_y + 0.9, apex_z - 1.9), spot(3.3, apex_y + 0.9, apex_z + 1.9), spot(-3.3, apex_y + 0.9, apex_z + 1.9)], 1.1, 3.4, True)
    for x in (-0.9, 0.9):
        build.solid("dark", drum(spot(x, apex_y + 1.3, apex_z), 0.8, 0.3, "x"), "sheave")
    build.bar("steel", spot(2.6, apex_y + 0.9, apex_z), spot(2.6, apex_y + 4.6, apex_z), 0.12)
    build.lamp("red", spot(2.6, apex_y + 4.8, apex_z))
    hinge = girder["hinge"]
    lattice(build, spot, girder["back"], sea + 1.5, girder["bay"], low, tall, wide, girder["chord"], girder["web"])

    def lifted(x: float, y: float, z: float) -> Point:
        up, out = y - low, z - hinge
        return spot(x, low + up * math.cos(boom) + out * math.sin(boom), hinge + out * math.cos(boom) - up * math.sin(boom))

    neck, chord = hinge + girder["bay"], girder["chord"] * 0.92
    lattice(build, lifted, neck, girder["front"], girder["bay"], low, tall, wide, chord, girder["web"])
    runway(build, spot, girder["back"] + 1.2, hinge - 0.1)
    runway(build, lifted, hinge + 0.1, girder["front"] - 1.2)
    for x in (-wide, wide):
        build.bar("crane", lifted(x, low, hinge), lifted(x, low, neck), chord, chord, up=place_way(lifted, (1.0, 0.0, 0.0)), slim=False)
        build.bar("crane", lifted(x, low + 0.2, hinge + 0.3), lifted(x, low + tall, neck), chord * 0.85, chord * 0.85, up=place_way(lifted, (1.0, 0.0, 0.0)), slim=False)
        build.bar("crane", spot(x, low, sea + 1.5), spot(x, low, hinge), girder["chord"], girder["chord"], up=(1.0, 0.0, 0.0), slim=False)
        build.solid("crane", drum(spot(math.copysign(wide + 0.95, x), low + 0.25, hinge), 0.62, 0.55, "x"), "boom hinge")
        build.solid("steel", drum(spot(math.copysign(wide + 0.72, x), low + 0.25, hinge), 0.2, 0.96, "x"), "hinge pin")
        build.bar("safety", lifted(x, low, girder["front"] - 3), lifted(x, low, girder["front"] + 0.7), girder["chord"] * 1.12, None, up=place_way(lifted, (1.0, 0.0, 0.0)), slim=False)
    build.bar("safety", lifted(-wide, low, girder["front"] + 0.3), lifted(wide, low, girder["front"] + 0.3), 0.62, None, slim=False)
    for reach in (0.47, 0.88):
        z = lerp(hinge, girder["front"], reach)
        for side in (-1, 1):
            build.bar("crane", spot(side * 1.7, apex_y, apex_z), lifted(side * wide, low + tall, z), 0.3, None, True)
    build.lamp("red", lifted(0, low + 1.2, girder["front"] + 0.9))
    build.lamp("red", spot(0, low + tall + 1.0, girder["back"] - 0.4), share=0.7)
    for share in (0.13, 0.36, 0.64, 0.93):
        z = lerp(hinge, girder["front"], share)
        for side in (-1, 1):
            build.solid("dark", box(lifted(side * (wide + 1.3), low - 0.2, z), (0.7, 0.34, 0.5), 0.0, boom), "boom lamp")
        build.lamp("crane", lifted(0, low - 0.7, z), place_way(lifted, (0.0, -1.0, 0.0)), 1.0 if boom < 0.5 else 0.3)
    for z in (-14.0, -24.0, -44.0):
        for side in (-1, 1):
            build.solid("dark", box(spot(side * (wide + 1.3), low - 0.2, z), (0.7, 0.34, 0.5)), "girder lamp")
        build.lamp("crane", spot(0, low - 0.7, z))
    for side in (-1, 1):
        build.lamp("wall", spot(side * (half - 1.1), portal - 1.3, (sea + land) / 2), share=0.8)
        build.lamp("wall", spot(side * (half + 1.2), portal + 1.6, sea + 1.1), share=0.6)
    house = plan["house"]
    middle, long, base = (house["from"] + house["to"]) / 2, house["to"] - house["from"], low + tall + 0.45
    build.solid("house", box(spot(0, base + house["tall"] / 2, middle), (house["wide"], house["tall"], long), edge=0.08), "machine house")
    build.solid("steel", box(spot(0, base - 0.1, middle), (house["wide"] + 2.0, 0.2, long + 2.0)), "house deck")
    build.solid("steel", box(spot(0, base + house["tall"] + 0.1, middle), (house["wide"] + 0.4, 0.22, long + 0.4)), "house roof")
    edge, out = house["wide"] / 2 + 0.95, long / 2 + 0.95
    build.rail([spot(-edge, base, middle - out), spot(edge, base, middle - out), spot(edge, base, middle + out), spot(-edge, base, middle + out)], 1.1, 3.0, True)
    for side in (-1, 1):
        for k in range(3):
            build.solid("dark", box(spot(side * (house["wide"] / 2 + 0.02), base + 3.6, middle - 4 + k * 4), (0.08, 1.4, 2.2)), "louvre")
        build.solid("litglass", box(spot(side * (house["wide"] / 2 + 0.02), base + 1.6, middle + 5.6), (0.08, 1.0, 1.3)), "house window")
    for x, z in ((-2.2, -3.4), (2.0, 2.2)):
        build.solid("steel", box(spot(x, base + house["tall"] + 0.8, middle + z), (1.9, 1.2, 2.4), edge=0.05), "house vent")
    stairs(build, spot, half + 2.2, land + 1.4, sill + 0.8, crown)
    build.solid("crane", box(spot(-half - 1.9, (sill + crown) / 2 + 1, land), (1.6, crown - sill + 2, 1.7), edge=0.05), "lift shaft")
    build.solid("safety", drum(spot(half + 2.0, sill + 2.7, sea - 0.2), 2.2, 0.5, "x"), "cable reel", True)
    build.solid("dark", drum(spot(half + 2.0, sill + 2.7, sea - 0.2), 1.6, 0.62, "x"), "cable", True)


def stairs(build: Yard, spot: Place, x: float, z: float, low: float, high: float) -> None:
    flights = 9
    for dx in (-0.9, 0.9):
        for dz in (-1.9, 1.9):
            build.bar("steel", spot(x + dx, low, z + dz), spot(x + dx, high + 1.1, z + dz), 0.14)
    for k in range(flights):
        a, b, way = lerp(low, high, k / flights), lerp(low, high, (k + 1) / flights), 1 if k % 2 == 0 else -1
        for dx in ((-0.85, -0.1) if way > 0 else (0.1, 0.85)):
            build.bar("steel", spot(x + dx, a, z - 1.6 * way), spot(x + dx, b, z + 1.6 * way), 0.08, 0.26)
        build.solid("steel", box(spot(x, b, z + 1.75 * way), (1.9, 0.08, 0.9)), "stair landing")
        build.bar("steel", spot(x - 0.9 * way, a + 1.05, z - 1.6 * way), spot(x - 0.9 * way, b + 1.05, z + 1.6 * way), 0.07)


def movers(build: Yard) -> None:
    build.group = "trolley"
    build.solid("crane", box((0, -1.4, 0), (7.0, 0.95, 6.4), edge=0.08), "trolley frame")
    for x in (-2.55, 2.55):
        for z in (-2.5, 2.5):
            build.solid("dark", drum((x, -0.24, z), 0.34, 0.34, "x"), "trolley wheel")
            build.solid("crane", box((x - math.copysign(0.46, x), -0.6, z), (0.3, 0.95, 0.9)), "wheel fork")
    for z in (-1.4, 1.4):
        build.solid("dark", drum((0, -1.75, z), 0.55, 2.8, "x"), "rope sheave")
    for x in (-3.35, 3.35):
        build.solid("dark", box((x, -2.0, 2.2), (0.6, 0.36, 0.6), 0.0, 0.3), "trolley lamp")
    build.bar("crane", (1.6, -1.75, 3.0), (1.6, -2.45, 4.6), 0.24)
    build.bar("crane", (3.0, -1.75, 3.0), (3.0, -2.45, 4.6), 0.24)
    build.solid("house", box((2.3, -2.53, 4.9), (2.5, 0.2, 3.0)), "cabin roof")
    build.solid("litglass", box((2.3, -3.75, 4.95), (2.2, 2.3, 2.7), edge=0.12), "cabin glass")
    build.solid("house", box((2.3, -4.97, 4.75), (2.4, 0.16, 2.5)), "cabin floor")
    for x in (1.2, 3.4):
        for z in (3.6, 6.3):
            build.bar("crane", (x, -4.95, z), (x, -2.55, z), 0.12)
    build.group = "load"
    build.solid("safety", box((0, -0.42, 0), (2.4, 0.84, 1.7), edge=0.1), "head block")
    build.solid("safety", box((0, -1.02, 0), (5.2, 0.4, 2.0), edge=0.05), "spreader middle")
    for z in (-0.62, 0.62):
        build.solid("safety", box((0, -1.08, z), (11.9, 0.3, 0.3)), "spreader beam")
    for x in (-5.98, 5.98):
        build.solid("safety", box((x, -1.1, 0), (0.34, 0.44, 2.44)), "spreader end")
    build.group = "ropes"
    for x in (-0.95, 0.95):
        for z in (-0.66, 0.66):
            build.bar("dark", (x, -1.8, z), (x, PLAN["parts"]["load"]["pivot"][1], z), 0.07)
    build.group = "port"


def ship(build: Yard) -> None:
    plan = PLAN["ship"]
    middle, levels, deck = plan["south"] + plan["beam"] / 2, plan["levels"], plan["deck"]

    def ring(x: float, halves: list[float], heights: list[float]) -> list[Point]:
        right = [(x, y, middle + h) for h, y in zip(halves, heights)]
        left = [(x, y, middle - h) for h, y in zip(reversed(halves), reversed(heights))]
        return right + left

    build.solid("hull", hull([ring(x, halves, levels) for x, halves in plan["sections"]]), "hull", True)
    fore = plan["forecastle"]
    raised = [(x, halves) for x, halves in plan["sections"] if x <= fore["to"] - 4] + [(fore["to"], [6, 7.4, 9.6, 12.2, 14.5])]
    build.solid("hull", hull([ring(x - 0.35 * (1 if x < -100 else 0), [halves[4] * 0.999, halves[4] + (halves[4] - halves[3]) * 0.5], [deck - 0.02, deck + fore["tall"]]) for x, halves in raised]), "forecastle", True)
    build.solid("deckred", box((-92.5, deck + fore["tall"] + 0.03, middle), (9, 0.1, 11)), "forecastle deck")
    for z in (-3.2, 3.2):
        build.solid("deckred", box((-91.5, deck + fore["tall"] + 0.8, middle + z), (3.4, 1.5, 2.0), edge=0.1), "windlass")
        build.solid("dark", drum((-91.5, deck + fore["tall"] + 1.1, middle + z + 1.3), 0.95, 0.5, "z"), "windlass drum")
        build.solid("dark", box((-95.4, 7.6, middle + z * 1.62), (1.5, 2.0, 0.7), 0.42 * math.copysign(1, z)), "anchor")
    foremast = (-87.5, deck + fore["tall"], middle)
    build.bar("white", foremast, (foremast[0], foremast[1] + 13.5, foremast[2]), 0.55, None, True, slim=False)
    build.bar("white", (foremast[0], foremast[1] + 9.0, foremast[2] - 2.0), (foremast[0], foremast[1] + 9.0, foremast[2] + 2.0), 0.22)
    build.lamp("deck", (foremast[0] + 0.6, foremast[1] + 9.0, foremast[2]), (0.62, -0.78, 0.0), 0.24)
    build.lamp("deck", (foremast[0] - 0.6, foremast[1] + 9.0, foremast[2]), (-0.6, -0.8, 0.0), 0.6)
    build.lamp("white", (foremast[0], foremast[1] + 13.9, foremast[2]), share=0.5)
    hold, unit = plan["hold"], PLAN["box"]
    build.solid("deckred", box(((hold["from"] + hold["from"] + hold["pitch"] * hold["bays"]) / 2, (deck + hold["base"]) / 2, middle), (hold["pitch"] * hold["bays"] + 1.0, hold["base"] - deck, plan["beam"] - 3.2)), "hatch covers")
    build.solid("deckred", box((plan["aft"]["from"] + 6.1, (deck + hold["base"]) / 2, middle), (13.6, hold["base"] - deck, plan["beam"] - 3.6)), "aft hatch")
    first = plan["south"] + (plan["beam"] - hold["rows"] * (unit["wide"] + unit["gap"])) / 2 + (unit["wide"] + unit["gap"]) / 2
    tiers_of = [3, 4, 5, 5, 6, 5, 6, 5, 6]
    for bay in range(hold["bays"]):
        x, ground = hold["from"] + unit["long"] / 2 + bay * hold["pitch"], tiers_of[bay]
        for row in range(hold["rows"]):
            edge = min(row, hold["rows"] - 1 - row)
            tiers = ground - (1 if edge == 0 and bay < 2 else 0) - build.chance.choice([0, 0, 0, 1, 1, 2])
            if bay == 7 and row >= 7:
                tiers = [2, 2, 3, 3, 4][row - 7]
            if bay == 0 and edge < 1:
                continue
            for tier in range(max(1, tiers)):
                build.crate(x, hold["base"] + unit["tall"] * (tier + 0.5), first + row * (unit["wide"] + unit["gap"]))
        if bay < hold["bays"]:
            bridge = x + unit["long"] / 2 + 0.75
            for row in range(0, hold["rows"] + 1, 2):
                z = first - (unit["wide"] + unit["gap"]) / 2 + row * (unit["wide"] + unit["gap"])
                build.bar("deckred", (bridge, hold["base"] - 1.6, z), (bridge, hold["base"] + 7.2, z), 0.36, 0.3, slim=False)
            for level in (2.6, 7.1):
                build.solid("deckred", box((bridge, hold["base"] + level, middle), (0.8, 0.24, plan["beam"] - 2.2)), "lashing bridge")
    for row in range(1, plan["aft"]["rows"] - 1):
        for tier in range([4, 4, 3, 2, 2, 3, 4, 5, 5, 4][row - 1]):
            build.crate(plan["aft"]["from"] + unit["long"] / 2, plan["aft"]["base"] + unit["tall"] * (tier + 0.5), first + row * (unit["wide"] + unit["gap"]))
    bridge_house(build, middle)
    for side, z in ((-1, plan["south"] + 0.2), (1, plan["south"] + plan["beam"] - 0.2)):
        build.rail([(plan["aft"]["from"] - 4, deck, z), (102.5, deck, z)], 1.1, 3.2)
        build.rail([(-60.0, deck, z), (54.0, deck, z)], 1.1, 6.4)
        for x in (-74.0, -46.0, -18.0, 10.0, 38.0):
            build.lamp("deck", (x + 6.8, deck + 3.0, z - side * 0.6), (0.0, -0.8, 0.6 * side), 0.16)
    for x, inside, rise in plan["overside"]:
        y, z = deck + rise, middle + plan["beam"] / 2 - inside
        build.bar("white", (x, y + 0.2, z - 0.4), (x, y + 1.3, z + 1.7), 0.16)
        build.solid("dark", box((x, y + 1.3, z + 1.8), (0.5, 0.26, 0.5)), "overside lamp")
        build.lamp("deck", (x, y + 1.05, z + 1.8), (0.0, -0.96, -0.28), 0.22)
    for a, b in (((-99.0, 13.4, middle - 3.6), (-151.0, DECK + 0.9, -0.5)), ((-98.0, 13.2, middle - 4.6), (-133.0, DECK + 0.9, -0.5)), ((-97.0, 13.2, middle - 5.2), (-79.0, DECK + 0.9, -0.5)), ((102.0, 10.8, middle - 13.0), (137.0, DECK + 0.9, -0.5)), ((103.0, 10.8, middle - 11.0), (155.0, DECK + 0.9, -0.5)), ((99.0, 10.8, middle - 15.0), (83.0, DECK + 0.9, -0.5))):
        sag = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 1.1, (a[2] + b[2]) / 2)
        build.bar("rope", a, sag, 0.11, None, True)
        build.bar("rope", sag, b, 0.11, None, True)


def bridge_house(build: Yard, middle: float) -> None:
    plan = PLAN["ship"]
    house, funnel, deck = plan["house"], plan["funnel"], plan["deck"]
    long, centre, top = house["to"] - house["from"], (house["to"] + house["from"]) / 2, deck + house["decks"] * house["storey"]
    build.solid("white", box((centre, (deck + top) / 2, middle), (long, top - deck, house["half"] * 2 - 5)), "bridge house")
    build.solid("white", box((centre, deck + 2.6, middle), (long + 1.2, 5.2, house["half"] * 2)), "house foot")
    for k in range(1, house["decks"] + 1):
        y = deck + k * house["storey"]
        build.solid("white", box((centre, y, middle), (long + 1.6, 0.16, house["half"] * 2 - 2.6)), "deck edge")
        for side in (-1, 1):
            build.rail([(centre - long / 2 - 0.7, y, middle + side * (house["half"] - 1.4)), (centre + long / 2 + 0.7, y, middle + side * (house["half"] - 1.4))], 1.0, 4.4, False, (0.5, 1.0), 0.06)
        if k == house["decks"]:
            continue
        for side in (-1, 1):
            build.solid("portholes", box((centre + side * (long / 2 + 0.02), y + 1.65, middle), (0.08, 0.9, house["half"] * 2 - 7)), "cabin windows")
            build.solid("portholes", box((centre, y + 1.65, middle + side * (house["half"] - 2.48)), (long - 2.4, 0.9, 0.08)), "cabin windows")
    build.solid("white", box((centre - 0.8, top + 1.75, middle), (long - 2.6, 3.5, 17)), "wheel house")
    build.solid("litglass", box((centre - 0.8, top + 2.15, middle), (long - 2.5, 1.35, 17.1)), "wheel house glass")
    build.solid("white", box((centre - 0.8, top + 3.6, middle), (long - 1.8, 0.24, 17.8)), "wheel house roof")
    build.solid("white", box((centre - 2.4, top + 0.6, middle), (3.6, 1.2, house["half"] * 2 + 1.4)), "bridge wing")
    for side in (-1, 1):
        build.solid("litglass", box((centre - 2.4, top + 2.1, middle + side * (house["half"] - 0.6)), (2.8, 1.5, 2.2)), "wing cab")
        build.bar("white", (centre - 2.4, top, middle + side * (house["half"] - 0.4)), (centre - 2.4, top - 4.4, middle + side * (house["half"] - 4.6)), 0.36, slim=False)
        for z in (3.0, 10.5):
            build.lamp("deck", (centre - long / 2 - 0.9, top + 0.4, middle + side * z), (-0.92, -0.38, 0.0), 1.0)
        build.lamp("deck", (centre + long / 2 + 0.9, top - 1.0, middle + side * 8), (0.8, -0.6, 0.0), 0.7)
        build.solid("orange", box((centre + 0.6, deck + 8.4, middle + side * (house["half"] + 0.2)), (7.4, 2.5, 2.6), edge=0.7), "lifeboat")
        for x in (-3.0, 4.2):
            build.bar("white", (centre + x, deck + 6.2, middle + side * (house["half"] - 1.8)), (centre + x, deck + 11.2, middle + side * (house["half"] + 0.4)), 0.3, slim=False)
        build.lamp("green" if side > 0 else "red", (centre - 2.4, top + 3.4, middle + side * (house["half"] + 0.6)), share=0.6)
    mast_x, roof = centre + 1.2, top + 3.7
    build.bar("white", (mast_x, roof, middle), (mast_x, roof + 8.2, middle), 0.7, None, True, slim=False)
    for level, half in ((3.2, 2.6), (5.8, 1.8)):
        build.bar("white", (mast_x, roof + level, middle - half), (mast_x, roof + level, middle + half), 0.3)
    build.solid("steel", box((mast_x - 1.0, roof + 4.0, middle), (0.3, 0.3, 3.8)), "radar")
    build.solid("steel", box((mast_x - 0.8, roof + 6.6, middle), (0.3, 0.26, 2.6)), "radar")
    build.solid("white", ball((mast_x + 2.8, roof + 1.6, middle - 5.0), 1.0), "satellite dome", True)
    build.solid("white", ball((mast_x + 2.8, roof + 1.3, middle + 5.4), 0.75), "satellite dome", True)
    build.lamp("white", (mast_x, roof + 8.6, middle), share=0.8)
    width, begin, end = funnel["half"], funnel["from"], funnel["to"]
    build.solid("white", box(((begin + end) / 2, deck + 4.5, middle), (end - begin + 5, 9, 19), edge=0.1), "engine casing")
    build.solid("funnel", box(((begin + end) / 2, (deck + 9 + funnel["top"]) / 2, middle), (end - begin, funnel["top"] - deck - 9, width * 2), edge=0.9), "funnel")
    build.solid("dark", box(((begin + end) / 2, funnel["top"] + 0.1, middle), (end - begin - 1.2, 0.5, width * 2 - 1.2)), "funnel top")
    for x, z in ((1.8, 0.9), (1.8, -1.1), (-1.2, 0.0), (-2.4, 1.5)):
        build.solid("dark", drum(((begin + end) / 2 + x, funnel["top"] + 1.0, middle + z), 0.42, 2.4), "exhaust")
    build.lamp("deck", (begin - 1.2, funnel["top"] - 3.0, middle + 6.0), (0.55, -0.55, -0.63), 0.5)


def yard(build: Yard) -> None:
    unit = PLAN["box"]
    for block in PLAN["yard"]["blocks"]:
        for bay in range(block["bays"]):
            full = build.chance.choice([0, 0, 1, 1, 2])
            for row in range(block["rows"]):
                tiers = max(0, block["tiers"] - full - build.chance.choice([0, 0, 1, 1, 2]))
                for tier in range(tiers):
                    build.crate(block["x"] + unit["long"] / 2 + bay * (unit["long"] + 0.42), DECK + unit["tall"] * (tier + 0.5), block["z"] - (row + 0.5) * (unit["wide"] + 0.12))
    for x, z in PLAN["yard"]["gantries"]:
        gantry(build, x, z)
    for i, (x, z, loaded) in enumerate(((25.0, -15.0, False), (58.0, -21.0, False), (-8.0, -21.0, True), (91.1, -15.0, False), (-96.0, -62.0, True), (128.0, -60.0, True), (-20.0, -56.0, False))):
        way = 1 if i % 2 == 0 else -1
        build.solid("dark", box((x, DECK + 1.05, z), (13.4, 0.36, 2.3)), "trailer")
        for dx in (-4.9, -3.6, 3.8, 8.4):
            build.solid("dark", box((x + dx * way, DECK + 0.5, z), (1.0, 1.0, 2.5), edge=0.12), "trailer wheels")
        build.solid("house", box((x + 8.5 * way, DECK + 1.9, z), (2.6, 2.4, 2.4), edge=0.15), "tractor")
        build.solid("dark", box((x + 9.0 * way, DECK + 2.4, z), (1.7, 0.9, 2.44)), "tractor glass")
        if loaded:
            build.crate(x, DECK + 1.25 + unit["tall"] / 2, z)


def gantry(build: Yard, x: float, z: float) -> None:
    half, high, reach = 11.9, 21.0, 4.2
    for side in (-1, 1):
        for dx in (-reach, reach):
            build.solid("safety", box((x + dx, DECK + high / 2 + 0.8, z + side * half), (0.8, high - 1.4, 0.8), edge=0.04), "gantry leg")
        build.solid("safety", box((x, DECK + 1.7, z + side * half), (reach * 2 + 3.4, 1.0, 0.9), edge=0.04), "gantry sill")
        for dx in (-reach - 0.9, -reach + 0.9, reach - 0.9, reach + 0.9):
            build.solid("dark", drum((x + dx, DECK + 0.72, z + side * half), 0.72, 0.6, "z"), "gantry tyre")
        build.solid("safety", box((x + side * 3.1, DECK + high, z), (0.9, 1.7, half * 2 + 2.4), edge=0.04), "gantry beam")
        build.lamp("wall", (x + side * 3.6, DECK + high - 1.2, z + side * 5), share=1.2)
    build.solid("house", box((x, DECK + high + 1.7, z + 4.0), (5.6, 1.9, 4.2), edge=0.06), "gantry trolley")
    build.solid("litglass", box((x + 1.6, DECK + high - 2.0, z + 6.6), (2.0, 2.1, 2.2), edge=0.08), "gantry cabin")
    build.lamp("red", (x, DECK + high + 3.2, z), share=0.5)


def assemble() -> Yard:
    build = Yard()
    quay(build)
    for x, z, tall in PLAN["masts"]:
        mast(build, x, z, tall)
    for at, boom in zip(PLAN["crane"]["at"], PLAN["crane"]["boom"]):
        crane(build, at, boom)
    ship(build)
    yard(build)
    movers(build)
    return build


def held_at() -> float:
    return -1.32 - float(PLAN["box"]["tall"]) / 2


def check(build: Yard) -> dict[str, Any]:
    import build123d as bd

    from landmark_solids import MM, bar_solid, smallest_gap

    made, plan = build.made, PLAN["crane"]
    fixed = [(part.label or part.paint, part.solid) for part in made.parts if part.group == "port" and part.label not in {"quay", "cope"}]
    fixed += [(f"{bar.paint} bar", bar_solid(bar)) for bar in made.bars if bar.group == "port" and max(bar.size) > 0.1]
    unit = PLAN["box"]
    stack = [("container", box((x, y, z), (unit["long"], unit["tall"], unit["wide"]))) for x, y, z, *_ in build.boxes]
    moving = {name: [(part.label or part.paint, part.solid) for part in made.parts if part.group == name] + [(f"{bar.paint} bar", bar_solid(bar)) for bar in made.bars if bar.group == name] for name in ("trolley", "load")}
    moving["load"].append(("hanging container", box((0, held_at(), 0), (unit["long"], unit["tall"], unit["wide"]))))
    ropes = [bar for bar in made.bars if bar.group == "ropes"]
    pivot, hung = PLAN["parts"]["trolley"]["pivot"][1], PLAN["parts"]["load"]["pivot"][1]
    (low, high), cycle = PLAN["parts"]["trolley"]["limits"], plan["cycle"]
    rows: dict[str, dict[str, Any]] = {}

    def note(name: str, gap: Any) -> None:
        if name not in rows or gap.metres < rows[name]["metres"]:
            rows[name] = {"metres": round(gap.metres, 3), "first": gap.first, "second": gap.second}

    def held(at: float, z: float, depth: float) -> list[tuple[str, Any]]:
        trolley, load = (bd.Pos(at * MM, -z * MM, height * MM) for height in (pivot, pivot + hung - depth))
        taut = [bar_solid(replace(rope, end=(rope.end[0], hung - depth, rope.end[2]))) for rope in ropes]
        return [(name, load * solid) for name, solid in moving["load"]] + [("hoist rope", trolley * solid) for solid in taut]

    stood = [(name, solid) for name, solid in ((part.label, part.solid) for part in made.parts if part.group == "port") if name in GROUNDED]
    note("stacks and buildings", smallest_gap([item for item, (_, _, z, *_) in zip(stack, build.boxes) if z < -10 and item[1].bounding_box(optimal=False).min.Z / MM < DECK + 0.5], stood))
    for at, work in zip(plan["at"], plan["work"]):
        if work is None:
            continue
        near = [item for item in fixed if abs(item[1].bounding_box(optimal=False).center().X / MM - at) < 26]
        for step in range(15):
            z = lerp(low, high, step / 14)
            place = bd.Pos(at * MM, -z * MM, pivot * MM)
            note("trolley and frame", smallest_gap([(name, place * solid) for name, solid in moving["trolley"]], near))
            hanging = held(at, z, cycle["raised"])
            note("load and frame", smallest_gap(hanging, near))
            note("raised load and stacks", smallest_gap(hanging, stack))
        for z, deep in ((work, cycle["ship"]), (cycle["quay"], cycle["trailer"])):
            for share in (0.25, 0.5, 0.75, 1.0):
                hanging = held(at, z, lerp(cycle["raised"], deep, share))
                note("lowered load and frame", smallest_gap(hanging, [item for item in near if not item[0].startswith("trailer")]))
                note("lowered load and stacks", smallest_gap(hanging, stack))
                note("lowered load and trailer", smallest_gap(hanging, [item for item in near if item[0] == "trailer"]))
    allowed = PLAN["clear"]
    return {"name": made.name, "containers": len(build.boxes), "lamps": len(build.lamps), "gaps": rows, "allowed": allowed, "passed": all(row["metres"] >= allowed.get(name, 0.0) for name, row in rows.items())}


def main(folder: Path) -> None:
    build = assemble()
    save(build.made, folder, {**PLAN, "boxes": build.boxes, "held": [0.0, held_at(), 0.0, 0.0, 0, 0.5], "lamps": build.lamps})
    if "--check" in sys.argv:
        save_report(folder, build.made.name, check(build))
    if "--step" in sys.argv:
        save_step(build.made, folder, build.made.groups())


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE.parent / "out" / "cad")
