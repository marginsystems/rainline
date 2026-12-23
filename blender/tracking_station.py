from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import numpy as np
from mathutils import Matrix

from landmark_bake import Bench, air, bar_light, filled, fresh, solid_object, strip_rows, tree_of, turned
from landmark_charts import Shape, Vec, measured, unit
from landmark_export import Glb, Hung, Node, encoded, webp
from landmark_mesh import Model, read_model
from landmark_paint import RUST, SOOT, Paint, Recipe, mixed_shop
from landmark_show import dressed, final_material, ground, kept, lattice_object, shoot, sky

SIZE = 2048
SUN: Vec = (0.55, 0.4, 0.73)
SKY = Path("/tmp/sky.hdr")
POSE = {"yaw": -0.95, "rise": 0.62}
AIR = {"occlusion": 9.0, "floor": 0.12}
DOME = {"between": -22.0, "apart": 0.58, "seam": 0.032, "dark": 0.34, "tint": 0.07}
HILL = ((46.0, -9.5), (62.0, -12.0), (100.0, -24.0), (160.0, -38.0), (420.0, -44.0), (1400.0, -46.0))
SKIN = {"around": 96, "along": 2, "tilt": 0.011, "seam": 0.045, "deep": 0.24}
QUALITY = {"base": 90, "surface": 84}
NAME = "tracking-station"

RECIPES: dict[str, Recipe] = {
    "concrete": Recipe((0.44, 0.41, 0.355), (0.33, 0.305, 0.262), 0.86, 0.34, 0.72, 0.1, (2.5, 1.22), 0.42, 0.055, 0.13),
    "render": Recipe((0.6, 0.55, 0.455), (0.5, 0.445, 0.355), 0.88, 0.22, 0.46, 0.05),
    "paint": Recipe((0.7, 0.685, 0.64), (0.6, 0.585, 0.54), 0.52, 0.4, 0.45, 0.62),
    "cabin": Recipe((0.68, 0.665, 0.61), (0.59, 0.575, 0.52), 0.5, 0.32, 0.5, 0.5, (1.05, 9.0), 0.3, 0.035, 0.05),
    "steel": Recipe((0.4, 0.405, 0.4), (0.3, 0.3, 0.292), 0.5, 0.3, 0.25, 0.3),
    "dark": Recipe((0.055, 0.053, 0.05), (0.085, 0.078, 0.068), 0.62, 0.25, 0.2, 0.25),
    "glass": Recipe((0.022, 0.03, 0.034), (0.045, 0.055, 0.056), 0.07, 0.1, 0.12),
    "frame": Recipe((0.12, 0.12, 0.118), (0.17, 0.165, 0.155), 0.5, 0.2, 0.25, 0.1),
    "radome": Recipe((0.7, 0.69, 0.645), (0.61, 0.595, 0.545), 0.55, 0.26, 0.5, 0.0),
    "weight": Recipe((0.27, 0.275, 0.26), (0.2, 0.2, 0.188), 0.6, 0.35, 0.4, 0.5),
    "skin": Recipe((0.74, 0.725, 0.685), (0.68, 0.665, 0.62), 0.46, 0.2, 0.0, 0.05),
    "back": Recipe((0.56, 0.55, 0.52), (0.47, 0.46, 0.43), 0.55, 0.3, 0.0, 0.14),
    "lamp": Recipe((0.32, 0.018, 0.012), (0.26, 0.015, 0.01), 0.3, 0.0, 0.0),
}


def skins(plan: dict[str, Any]) -> list[Shape]:
    mirror, chance = plan["reflector"], random.Random(77)
    around, along = int(SKIN["around"]), int(SKIN["along"])

    def rise(radius: float) -> float:
        return float(mirror["vertex"]) + radius * radius / (4 * float(mirror["focus"]))

    made: list[Shape] = []
    for paint, down, way in (("skin", 0.0, 1), ("back", SKIN["deep"], -1)):
        corners: list[Vec] = []
        faces: list[tuple[int, int, int]] = []
        bent: list[tuple[Vec, Vec, Vec]] = []
        for inner, outer, count in mirror["panels"]:
            step = around // count
            for panel in range(count):
                lean = (chance.gauss(0, SKIN["tilt"]), chance.gauss(0, SKIN["tilt"]))
                for i in range(along):
                    for k in range(step):
                        base = len(corners)
                        normals: list[Vec] = []
                        for a, b in ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)):
                            radius, angle = inner + (outer - inner) * a / along, (panel * step + b) / around * math.tau
                            corners.append((radius * math.cos(angle), rise(radius) - down, radius * math.sin(angle)))
                            slope = -radius / (2 * float(mirror["focus"])) + lean[0]
                            flat = unit((slope * math.cos(angle) - lean[1] * math.sin(angle), 1.0, slope * math.sin(angle) + lean[1] * math.cos(angle)))
                            normals.append((flat[0] * way, flat[1] * way, flat[2] * way))
                        for trio in ((0, 2, 1), (0, 3, 2)):
                            order = trio if way > 0 else (trio[0], trio[2], trio[1])
                            faces.append((base + order[0], base + order[1], base + order[2]))
                            bent.append((normals[order[0]], normals[order[1]], normals[order[2]]))
        made.append(measured(Shape("dish", paint, True, corners, faces, paint, 1.0, None, bent, True)))
    edge = float(mirror["radius"])
    rim: list[Vec] = []
    ring: list[tuple[int, int, int]] = []
    for k in range(around):
        angle = k / around * math.tau
        for reach, height in ((edge, rise(edge) + 0.03), (edge + 0.16, rise(edge) - 0.08), (edge + 0.12, rise(edge) - 0.36), (edge - 0.1, rise(edge) - 0.3)):
            rim.append((reach * math.cos(angle), height, reach * math.sin(angle)))
        for j in range(3):
            a, b, c, d = k * 4 + j, k * 4 + j + 1, ((k + 1) % around) * 4 + j + 1, ((k + 1) % around) * 4 + j
            ring += [(a, d, c), (a, c, b)]
    made.append(measured(Shape("dish", "paint", True, rim, ring, "rim")))
    return made


def panel_centres() -> list[Vec]:
    golden = (1 + math.sqrt(5)) / 2
    tips = [unit(tip) for a in (-1.0, 1.0) for b in (-golden, golden) for tip in ((0.0, a, b), (a, b, 0.0), (b, 0.0, a))]
    middles = [unit((a[0] + b[0], a[1] + b[1], a[2] + b[2])) for i, a in enumerate(tips) for b in tips[i + 1 :] if a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.4]
    return tips + middles


def panelled(plan: dict[str, Any]) -> dict[str, Any]:
    panels = plan["reflector"]["panels"]

    def seams(dark: float, tint: float) -> Any:
        def change(paint: Paint) -> None:
            x, y, _ = paint.split(paint.spot)
            radius = paint.math("SQRT", paint.math("ADD", paint.times(x, x), paint.times(y, y)))
            angle = paint.math("DIVIDE", paint.math("ARCTAN2", y, x), math.tau)
            line: Any = paint.math("COMPARE", radius, panels[0][0], SKIN["seam"])
            ring: Any = 0.0
            for inner, _, _ in panels[1:]:
                line = paint.math("MAXIMUM", line, paint.math("COMPARE", radius, inner, SKIN["seam"]))
                ring = paint.math("ADD", ring, paint.math("GREATER_THAN", radius, inner))
            fine = paint.math("GREATER_THAN", radius, panels[2][0])
            share = paint.times(angle, paint.math("ADD", panels[0][2], paint.times(fine, panels[2][2] - panels[0][2])))
            part = paint.math("FRACT", paint.math("ADD", share, 200.0))
            gap = paint.math("MINIMUM", part, paint.math("SUBTRACT", 1.0, part))
            arc = paint.times(gap, paint.math("DIVIDE", paint.times(radius, math.tau), paint.math("ADD", panels[0][2], paint.times(fine, panels[2][2] - panels[0][2]))))
            line = paint.math("MAXIMUM", line, paint.math("LESS_THAN", arc, SKIN["seam"]))
            cell = paint.scatter(paint.merge(paint.math("FLOOR", paint.math("ADD", share, 200.0)), ring, 5.3))
            colour = paint.bright(paint.colour, paint.math("ADD", 1.0 - tint, paint.times(cell, tint * 1.6)))
            low = paint.level(paint.math("MULTIPLY", y, -1.0), -4.0, 27.0)
            wash = paint.level(paint.noise(0.5, 5.0, (1.0, 0.16, 0.16), 9.0), 0.44, 0.72)
            colour = paint.mix(paint.times(paint.times(wash, low), 0.42), colour, SOOT)
            runs = paint.times(paint.level(paint.noise(1.5, 4.0, (1.0, 0.075, 0.075), 19.0), 0.58, 0.74), paint.level(paint.noise(0.17, 3.0, shift=47.0), 0.46, 0.62))
            colour = paint.mix(paint.times(paint.times(runs, low), 0.5), colour, RUST)
            paint.colour = paint.mix(paint.times(line, dark), colour, SOOT)
            paint.rough = paint.math("ADD", paint.rough, paint.times(cell, 0.06))
        return change

    def domed(paint: Paint) -> None:
        near, far = [((x, -z, low + radius * 0.8), radius) for x, z, radius, low in plan["radomes"]]
        spot = paint.split(paint.spot)
        pick = paint.math("LESS_THAN", spot[0], DOME["between"])
        size = paint.math("ADD", near[1], paint.times(pick, far[1] - near[1]))
        way = paint.merge(*[paint.math("DIVIDE", paint.math("SUBTRACT", value, paint.math("ADD", a, paint.times(pick, b - a))), size) for value, a, b in zip(spot, near[0], far[0])])
        first: Any = -1.0
        second: Any = -1.0
        panel: Any = 0.0
        for index, centre in enumerate(panel_centres()):
            node = paint.node("ShaderNodeVectorMath")
            node.operation = "DOT_PRODUCT"
            paint.join(way, node.inputs[0])
            node.inputs[1].default_value = centre
            close = node.outputs["Value"]
            wins = paint.math("GREATER_THAN", close, first)
            panel = paint.math("ADD", panel, paint.times(wins, paint.math("SUBTRACT", float(index), panel)))
            second = paint.math("MAXIMUM", second, paint.math("MINIMUM", first, close))
            first = paint.math("MAXIMUM", first, close)
        gap = paint.times(paint.math("SUBTRACT", first, second), paint.math("DIVIDE", size, DOME["apart"]))
        cell = paint.scatter(paint.merge(panel, pick, 4.1))
        colour = paint.bright(paint.colour, paint.math("ADD", 1.0 - DOME["tint"] / 2, paint.times(cell, DOME["tint"])))
        paint.colour = paint.mix(paint.times(paint.math("LESS_THAN", gap, DOME["seam"]), DOME["dark"]), colour, SOOT)

    def blinds(paint: Paint) -> None:
        cell = paint.scatter(paint.merge(paint.math("FLOOR", paint.math("DIVIDE", paint.across(), 1.55)), 2.0, 7.0))
        paint.colour = paint.mix(paint.times(paint.math("GREATER_THAN", cell, 0.62), 0.5), paint.colour, (0.2, 0.19, 0.16))

    return {"skin": seams(0.62, 0.05), "back": seams(0.5, 0.05), "radome": domed, "glass": blinds}


def weigh(shape: Shape, way: Vec, centre: Vec) -> float:
    if way[1] < -0.9 and (centre[1] < -12.5 or shape.label in {"ground floor", "curb", "parapet", "roof", "cooler", "column"}):
        return 0.0
    if shape.label in {"terrace", "buttress"}:
        return 0.42 if way[1] > 0.7 else 0.6
    if shape.label in {"bolt", "tread", "wheel", "weep", "fan", "horn window"}:
        return 0.6
    if shape.label in {"skin", "back"}:
        return 0.92
    return 0.75 if shape.paint in {"dark", "weight"} else 1.0


def posed(things: dict[str, bpy.types.Object], plan: dict[str, Any], yaw: float, rise: float) -> None:
    sit, lift = plan["parts"]["turret"]["pivot"], plan["parts"]["dish"]["pivot"]
    turret = Matrix.Translation(turned(tuple(sit))) @ Matrix.Rotation(yaw, 4, "Z")
    dish = turret @ Matrix.Translation(turned(tuple(lift))) @ Matrix.Rotation(math.pi / 2 - rise, 4, "X")
    for name, place in (("turret", turret), ("dish", dish)):
        for key in (name, f"{name}-lattice"):
            if key in things:
                things[key].matrix_world = place
    bpy.context.view_layer.update()


def bake(scene: bpy.types.Scene, model: Model, shop: dict[str, Paint], things: dict[str, bpy.types.Object]) -> tuple[np.ndarray, np.ndarray]:
    groups, bench = list(things), Bench(scene, model, shop, things, SUN)
    colour = bench.bake("colour", "colour", groups, "EMIT", set())
    rough = bench.bake("rough", "rough", groups, "EMIT", set())
    mask = rough[..., 2] > 0.5
    air(scene, (1.0, 1.0, 1.0), 1.0)
    scene.world.light_settings.distance = AIR["occlusion"]
    shut = bench.bake("occlusion", "light", groups, "AO", set())[..., :1].repeat(3, 2)
    air(scene, (0.0, 0.0, 0.0), 0.0)
    bench.light(True, False)
    star = bench.bake("sun", "light", ["station"], "DIFFUSE", {"DIRECT"}, ["station"])
    bench.light(False, False)
    shut = bench.smoothed(shut, mask, 1)
    lean = rough[..., 1]
    raw = star[..., 0] / np.maximum(lean, 0.04)
    top = float(np.percentile(raw[(lean > 0.3) & (raw > 0)], 80))
    seen = np.clip(raw / top, 0.0, 1.0)
    size = model.size
    station = model.solids["station"]
    owners = np.zeros(int(bench.ids.max()) + 1, bool)
    spots = np.clip((station.uv.reshape(-1, 3, 2).mean(1) * size).astype(np.int32), 0, size - 1)
    owners[np.unique(bench.ids[spots[:, 1], spots[:, 0]])] = True
    alone = owners[bench.ids]
    seen = np.where(alone & (lean > 0.02), seen, 1.0)
    print(f"sun reaches {float(seen[mask & alone & (lean > 0.02)].mean()):.2f} of the lit side, top {top:.3f}", flush=True)
    paper, orm = filled(colour, mask), np.stack([AIR["floor"] + (1 - AIR["floor"]) * shut[..., 0], rough[..., 0], seen], -1)
    orm = filled(orm, mask)
    grain = orm[..., 1].copy()
    strip_rows(model, RECIPES, paper, grain)
    orm[..., 1] = grain
    floor = len(model.strips) * 32
    orm[:floor, :, 0], orm[:floor, :, 2] = 1.0, 1.0
    return paper, np.clip(orm, 0.0, 1.0)


def main(source: Path, folder: Path, target: Path) -> None:
    scene = fresh()
    plan = json.loads(source.read_text())["notes"]
    model = read_model(source, skins(plan), weigh, SIZE, {})
    shop = mixed_shop({name: RECIPES[name] for name in {*model.paints}}, {name: change for name, change in panelled(plan).items() if name in model.paints})
    things = {group: solid_object(group, solid, model, shop) for group, solid in model.solids.items()}
    posed(things, plan, POSE["yaw"], POSE["rise"])
    base, orm = bake(scene, model, shop, things)
    tree = tree_of(list(things.values()))
    lights = {group: bar_light(tree, lattice, [], 0.0, AIR["occlusion"], (0.0, 0.0, 0.0), things[group].matrix_world.copy()) for group, lattice in model.lattices.items()}
    target.mkdir(parents=True, exist_ok=True)
    glb = Glb(NAME)
    webp(target, f"{NAME}-base", encoded(base), QUALITY["base"])
    webp(target, f"{NAME}-surface", np.round(orm * 255).astype(np.uint8), QUALITY["surface"])
    solid, lattice = glb.material("solid"), glb.material("bars")
    pivots = {name: tuple(part["pivot"]) for name, part in plan["parts"].items()}
    parents = {name: part["parent"] for name, part in plan["parts"].items()}
    nodes = [Node(name, parents[name], pivots[name], [Hung(model.solids[name])], [(model.lattices[name], lights[name])] if name in model.lattices else []) for name in ("station", "turret", "dish")]
    glb.save(target / f"{NAME}.glb", nodes, solid, lattice)
    count = {name: len(part.faces) for name, part in model.solids.items()}
    print(f"triangles: {count}, bars: { {name: len(part.face) for name, part in model.lattices.items()} }", flush=True)
    show(scene, plan, model, things, lights, base, orm, folder)


def show(scene: bpy.types.Scene, plan: dict[str, Any], model: Model, things: dict[str, bpy.types.Object], lights: dict[str, np.ndarray], base: np.ndarray, orm: np.ndarray, folder: Path) -> None:
    pictures = kept("final-base", base, False), kept("final-orm", orm, True)
    material = final_material("final", pictures[0], pictures[1], None, False)
    for thing in list(things.values()):
        dressed(thing, material)
    for group, lattice in model.lattices.items():
        things[f"{group}-lattice"] = lattice_object(f"{group}-lattice", lattice, lights[group], material)
    ground(900.0, -9.5, (0.16, 0.15, 0.075), 0.95, 0.0, HILL)
    sky(scene, SKY, 0.9, 1.1)
    star = scene.objects["sun"]
    star.hide_render = False
    star.data.energy, star.data.color, star.data.angle = 4.2, (1.0, 0.86, 0.68), 0.009
    views: list[tuple[str, Vec, Vec, float, float, float]] = [
        ("a-road", (-190.0, -30.0, -140.0), (0.0, 22.0, 0.0), 19.0, -0.95, 0.62), ("b-near", (-72.0, 9.0, -54.0), (-4.0, 25.0, 0.0), 47.0, -0.95, 0.62), ("c-back", (64.0, 26.0, -52.0), (0.0, 28.0, 0.0), 46.0, -0.5, 0.8),
        ("d-bowl", (-64.0, 60.0, 58.0), (0.0, 34.0, 0.0), 40.0, -0.8, 0.5), ("e-house", (-58.0, 9.0, -36.0), (-20.0, 6.0, -8.0), 40.0, -0.95, 0.62), ("f-low", (-34.0, 4.0, -46.0), (0.0, 24.0, 0.0), 58.0, -0.7, 0.384), ("g-far", (-370.0, -36.0, -204.0), (0.0, 20.0, 0.0), 13.0, -0.95, 0.62), ("h-start", (-190.0, -30.0, -140.0), (-60.0, -6.0, -60.0), 52.0, -0.95, 0.62),
    ]
    for name, eye, look, fov, yaw, rise in views:
        posed(things, plan, yaw, rise)
        shoot(scene, folder / f"station-{name}.jpg", eye, look, fov)


if __name__ == "__main__":
    given = sys.argv[sys.argv.index("--") + 1 :]
    main(Path(given[0]), Path(given[1]), Path(given[2]))
