from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy
import numpy as np
from mathutils import Matrix

from landmark_bake import RANGE, Bench, Lamp, air, bar_light, compare, filled, fresh, solid_object, strip_rows, tree_of, turned
from landmark_charts import Shape, Vec
from landmark_export import Glb, Hung, Node, encoded, webp
from landmark_mesh import STRIP, Model, crates_of, read_model
from landmark_paint import SOOT, Paint, Recipe, mixed_shop
from landmark_show import bulbs, dressed, final_material, ground, kept, lattice_object, lit, shoot, sky

SIZE = 2048
SUN: Vec = (0.55, 0.4, 0.73)
SKY = Path("/tmp/sky.hdr")
AIR = {"occlusion": 14.0, "floor": 0.1}
NIGHT = {"target": 0.9, "share": 96.0, "ambient": (0.0085, 0.0088, 0.0095), "glow": 1.0}
QUALITY = {"base": 88, "surface": 82, "night": 88}
NAME = "port"
WARM: Vec = (1.0, 0.7, 0.4)
LAMPS: dict[str, tuple[Vec, float, float]] = {
    "mast": ((1.0, 0.57, 0.24), 40000.0, 0.9), "crane": ((1.0, 0.75, 0.47), 15000.0, 0.5), "wall": ((1.0, 0.62, 0.3), 900.0, 0.2), "street": ((1.0, 0.6, 0.27), 3000.0, 0.25), "deck": ((1.0, 0.78, 0.53), 17000.0, 0.4),
}

RECIPES: dict[str, Recipe] = {
    "crane": Recipe((0.64, 0.62, 0.555), (0.54, 0.515, 0.45), 0.5, 0.42, 0.55, 0.66),
    "safety": Recipe((0.6, 0.29, 0.032), (0.5, 0.235, 0.03), 0.5, 0.4, 0.5, 0.55),
    "house": Recipe((0.62, 0.61, 0.555), (0.53, 0.515, 0.46), 0.55, 0.35, 0.6, 0.5),
    "hull": Recipe((0.205, 0.05, 0.034), (0.15, 0.038, 0.027), 0.5, 0.42, 0.62, 0.7, scale=0.6),
    "white": Recipe((0.66, 0.64, 0.575), (0.57, 0.545, 0.48), 0.5, 0.3, 0.62, 0.56),
    "deckred": Recipe((0.2, 0.072, 0.045), (0.145, 0.055, 0.037), 0.7, 0.45, 0.4, 0.5),
    "orange": Recipe((0.66, 0.15, 0.02), (0.56, 0.12, 0.018), 0.45, 0.2, 0.3),
    "funnel": Recipe((0.045, 0.085, 0.14), (0.035, 0.065, 0.11), 0.45, 0.3, 0.5, 0.3),
    "shed": Recipe((0.41, 0.41, 0.385), (0.33, 0.325, 0.3), 0.65, 0.35, 0.6, 0.4, (1.1, 40.0), 0.25, 0.05, 0.12),
    "quay": Recipe((0.165, 0.158, 0.146), (0.12, 0.114, 0.105), 0.8, 0.5, 0.75, 0.05),
    "concrete": Recipe((0.4, 0.375, 0.33), (0.29, 0.27, 0.235), 0.86, 0.45, 0.75, 0.12),
    "steel": Recipe((0.37, 0.37, 0.36), (0.27, 0.268, 0.255), 0.5, 0.3, 0.3, 0.35),
    "dark": Recipe((0.05, 0.048, 0.045), (0.075, 0.069, 0.06), 0.66, 0.3, 0.3, 0.25),
    "rope": Recipe((0.42, 0.36, 0.25), (0.33, 0.28, 0.19), 0.9, 0.2, 0.0),
    "crate": Recipe((0.5, 0.5, 0.5), (0.45, 0.45, 0.45), 0.6, 0.0, 0.0),
    "litglass": Recipe((0.05, 0.048, 0.042), (0.06, 0.056, 0.05), 0.12, 0.1, 0.0, 0.0, None, 0.5, 0.05, 0.0, (1.7, 0.98, 0.44), 0.86, 1.5),
    "portholes": Recipe((0.05, 0.048, 0.042), (0.06, 0.056, 0.05), 0.12, 0.1, 0.0, 0.0, None, 0.5, 0.05, 0.0, (1.55, 0.76, 0.27), 0.58, 1.3),
}


def specials(sheets: Path) -> dict[str, Any]:
    pictures = {name: bpy.data.images.load(str(sheets / f"{name}.png")) for name in ("crates", "hull")}

    def crate(paint: Paint) -> None:
        colour: Any = paint.picture(pictures["crates"], paint.layer("sheet")).outputs["Color"]
        x, y, z = paint.split(paint.spot)
        each = paint.scatter(paint.merge(paint.math("ROUND", paint.math("DIVIDE", x, 12.6)), paint.math("ROUND", paint.math("DIVIDE", y, 2.55)), paint.math("ROUND", paint.math("DIVIDE", z, 2.59))))
        colour = paint.bright(colour, paint.math("ADD", 0.72, paint.times(each, 0.42)))
        worn = paint.level(paint.noise(0.5, 6.0, shift=5.0, rough=0.66), 0.45, 0.72)
        colour = paint.mix(paint.times(worn, 0.32), colour, SOOT)
        rust = paint.times(paint.level(paint.noise(1.5, 6.0, (1.0, 1.0, 0.3), 43.0, 0.7), 0.6, 0.72), paint.math("GREATER_THAN", each, 0.45))
        paint.colour = paint.mix(paint.times(rust, 0.6), colour, (0.2, 0.08, 0.034))
        paint.rough = paint.math("ADD", 0.5, paint.times(rust, 0.3))

    def hull(paint: Paint) -> None:
        x, y, z = paint.split(paint.spot)
        _, ny, _ = paint.split(paint.way)
        place = paint.merge(paint.math("DIVIDE", paint.math("SUBTRACT", x, -34.0), 78.0), paint.math("DIVIDE", paint.math("SUBTRACT", z, 3.6), 5.3), 0.0)
        name = paint.picture(pictures["hull"], place, False).outputs["Color"]
        ink, _, _ = paint.split(name)
        colour: Any = paint.mix(paint.times(paint.times(ink, 0.86), paint.math("LESS_THAN", ny, -0.4)), paint.colour, (0.6, 0.57, 0.5))
        edge = paint.math("ADD", z, paint.times(paint.noise(0.12, 4.0), 0.5))
        below = paint.math("LESS_THAN", edge, 1.9)
        colour = paint.mix(paint.times(paint.math("MULTIPLY", paint.math("GREATER_THAN", edge, 1.9), paint.math("LESS_THAN", edge, 2.25)), 0.85), colour, (0.55, 0.52, 0.45))
        colour = paint.mix(below, colour, paint.mix(paint.level(paint.noise(0.7, 5.0), 0.4, 0.7), (0.075, 0.022, 0.018), (0.045, 0.04, 0.026)))
        plates = paint.times(paint.math("LESS_THAN", paint.math("FRACT", paint.math("DIVIDE", x, 9.6)), 0.012), 0.35)
        paint.colour = paint.mix(plates, colour, SOOT)

    def quay(paint: Paint) -> None:
        x, y, z = paint.split(paint.spot)
        _, _, nz = paint.split(paint.way)
        top = paint.math("GREATER_THAN", nz, 0.7)
        slabs = [paint.math("LESS_THAN", paint.math("FRACT", paint.math("DIVIDE", value, 8.0)), 0.014) for value in (x, y)]
        colour: Any = paint.mix(paint.times(paint.times(paint.math("MAXIMUM", slabs[0], slabs[1]), top), 0.5), paint.colour, SOOT)
        tyres = paint.level(paint.noise(0.8, 4.0, (0.03, 1.0, 1.0), 17.0), 0.52, 0.7)
        colour = paint.mix(paint.times(paint.times(tyres, top), 0.5), colour, (0.035, 0.033, 0.031))
        lines: Any = 0.0
        for at in (2.6, 38.5, 43.0, 47.5, 56.5, 61.0, 74.0):
            lines = paint.math("MAXIMUM", lines, paint.math("COMPARE", y, at, 0.12))
        dash = paint.math("GREATER_THAN", paint.math("FRACT", paint.math("DIVIDE", x, 9.0)), 0.3)
        colour = paint.mix(paint.times(paint.times(paint.times(lines, dash), top), 0.6), colour, (0.5, 0.35, 0.07))
        wet = paint.times(paint.level(z, 1.9, 0.4), paint.math("SUBTRACT", 1.0, top))
        paint.colour = paint.mix(wet, colour, paint.mix(paint.noise(1.2, 4.0), (0.02, 0.026, 0.016), (0.05, 0.048, 0.036)))

    def funnel(paint: Paint) -> None:
        _, _, z = paint.split(paint.spot)
        band = paint.math("MULTIPLY", paint.math("GREATER_THAN", z, 29.0), paint.math("LESS_THAN", z, 33.4))
        paint.colour = paint.mix(band, paint.colour, (0.58, 0.55, 0.48))

    return {"crate": crate, "hull": hull, "quay": quay, "funnel": funnel}


def weigh(shape: Shape, way: Vec, centre: Vec) -> float:
    if way[1] < -0.9 and (centre[1] < 4.6 or shape.label in {"hatch covers", "aft hatch", "house foot", "bridge house", "engine casing", "trailer", "cabin floor", "office", "workshop"}):
        return 0.0
    if shape.group != "port":
        return 1.3
    away = 0.3 if way[2] < -0.6 else 1.0
    if shape.label in {"quay", "causeway"}:
        return 0.24 if way[1] > 0.7 else 0.55 * away
    if shape.label in {"hull", "forecastle", "deck edge"} and abs(way[1]) > 0.7:
        return 0.22
    if shape.label == "crate":
        if centre[2] < 0:
            return (0.28 if way[1] > 0.7 else 0.62) * (0.6 if away < 1 else 1.0)
        return 0.62 if way[1] > 0.7 else 0.85 * away
    if shape.label in {"workshop", "office", "workshop roof", "office roof", "causeway wall", "pile", "pile cap", "hatch covers", "forecastle deck", "bollard", "fender", "fender cell", "cope"}:
        return 0.45 * away
    if shape.label in {"wheel", "gantry tyre", "bogie", "windlass", "windlass drum"}:
        return 0.6
    return away * (1.0 if shape.paint in {"crane", "hull", "white", "house"} else 0.8)


def sun_of(site: dict[str, float]) -> Vec:
    along, across = site["alongX"], site["alongZ"]
    return (SUN[0] * along + SUN[2] * across, SUN[1], SUN[2] * along - SUN[0] * across)


def lamps_of(notes: dict[str, Any]) -> list[Lamp]:
    return [Lamp(tuple(entry["at"]), tuple(entry["way"]), LAMPS[entry["kind"]][0], LAMPS[entry["kind"]][1] * entry["share"], LAMPS[entry["kind"]][2]) for entry in notes["lamps"] if entry["kind"] in LAMPS]


def hung(things: dict[str, bpy.types.Object], notes: dict[str, Any], at: float, z: float, drop: float) -> None:
    pivot, rest = notes["parts"]["trolley"]["pivot"][1], notes["parts"]["load"]["pivot"][1]
    for name, height in (("trolley", pivot), ("load", pivot + rest - drop), ("ropes", pivot)):
        for key in (name, f"{name}-lattice"):
            if key in things:
                things[key].matrix_world = Matrix.Translation(turned((at, height, z)))
    bpy.context.view_layer.update()


def bake(scene: bpy.types.Scene, model: Model, shop: dict[str, Paint], things: dict[str, bpy.types.Object], lamps: list[Lamp], sun: Vec) -> tuple[np.ndarray, np.ndarray, np.ndarray, float]:
    movers, bench = [group for group in things if group != "port"], Bench(scene, model, shop, things, sun)
    colour = bench.bake("colour", "colour", list(things), "EMIT", set())
    rough = bench.bake("rough", "rough", list(things), "EMIT", set())
    glow = bench.bake("glow", "glow", list(things), "EMIT", set())
    mask = rough[..., 2] > 0.5
    air(scene, (1.0, 1.0, 1.0), 1.0)
    scene.world.light_settings.distance = AIR["occlusion"]
    shut = bench.bake("occlusion", "light", ["port"], "AO", set(), ["port"]) + bench.bake("occlusion", "light", movers, "AO", set())
    air(scene, (0.0, 0.0, 0.0), 0.0)
    bench.light(True, False)
    star = bench.bake("sun", "light", ["port"], "DIFFUSE", {"DIRECT"}, ["port"])
    bench.hang(lamps)
    bench.light(False, True)
    shone = bench.bake("lamps", "light", ["port"], "DIFFUSE", {"DIRECT", "INDIRECT"}, ["port"]) + bench.bake("lamps", "light", movers, "DIFFUSE", {"DIRECT", "INDIRECT"})
    bench.light(False, False)
    shut, shone = bench.smoothed(shut, mask, 1), bench.smoothed(shone, mask, 2)
    lean = rough[..., 1]
    raw = star[..., 0] / np.maximum(lean, 0.04)
    top = float(np.percentile(raw[(lean > 0.3) & (raw > 0)], 80))
    seen = np.where((lean > 0.02) & (star[..., 0] >= 0), np.clip(raw / top, 0.0, 1.0), 1.0)
    tree = tree_of([things["port"]])
    match = compare(tree, model.solids["port"], {model.paints.index("crane")}, shone, lamps)
    bright = (shone * colour).max(-1)[mask]
    gain = NIGHT["target"] / max(float(np.percentile(bright, NIGHT["share"])), 1e-6)
    print(f"sun top {top:.3f}; night gain {gain:.3f}, levels {[round(float(np.percentile(bright, at)) * gain, 3) for at in (25, 50, 75, 90, 96, 99, 99.8)]}", flush=True)
    night = colour * (shone * gain + np.array(NIGHT["ambient"]) * math.pi * shut[..., :1]) + glow * NIGHT["glow"]
    paper, dark = filled(colour, mask), filled(np.clip(night / RANGE["night"], 0.0, 1.0), mask)
    orm = filled(np.stack([AIR["floor"] + (1 - AIR["floor"]) * shut[..., 0], rough[..., 0], seen], -1), mask)
    grain, floor = orm[..., 1].copy(), len(model.strips) * STRIP["tall"]
    strip_rows(model, RECIPES, paper, grain)
    orm[..., 1] = grain
    orm[:floor, :, 0], orm[:floor, :, 2] = 1.0, 1.0
    dark[:floor] = paper[:floor] / RANGE["night"]
    return paper, np.clip(orm, 0.0, 1.0), dark, gain * match


def main(source: Path, sheets: Path, folder: Path, target: Path) -> None:
    scene = fresh()
    notes = json.loads(source.read_text())["notes"]
    model = read_model(source, crates_of(notes) + crates_of({**notes, "boxes": [notes["held"]]}, "load"), weigh, SIZE, {"ropes": 1.0})
    shop = mixed_shop({name: RECIPES[name] for name in model.paints}, {name: change for name, change in specials(sheets).items() if name in model.paints})
    things = {group: solid_object(group, solid, model, shop) for group, solid in model.solids.items()}
    lamps, crane = lamps_of(notes), notes["crane"]["at"][1]
    hung(things, notes, crane, 21.0, 4.0)
    base, orm, night, gain = bake(scene, model, shop, things, lamps, sun_of(notes["site"]))
    everything = tree_of(list(things.values()))
    places = {group: things[group].matrix_world.copy() if group in things else Matrix.Translation(turned((crane, notes["parts"]["trolley"]["pivot"][1], 21.0))) for group in model.lattices}
    ambient = tuple(value * math.pi for value in NIGHT["ambient"])
    lights = {group: bar_light(everything, lattice, lamps, gain, AIR["occlusion"], (ambient[0], ambient[1], ambient[2]), places[group]) for group, lattice in model.lattices.items()}
    target.mkdir(parents=True, exist_ok=True)
    glb = Glb(NAME)
    webp(target, f"{NAME}-base", encoded(base), QUALITY["base"])
    webp(target, f"{NAME}-surface", np.round(orm * 255).astype(np.uint8), QUALITY["surface"])
    webp(target, f"{NAME}-night", encoded(night), QUALITY["night"])
    solid, lattice = glb.material("solid"), glb.material("bars")
    hang = tuple(notes["parts"]["load"]["pivot"])
    mover = Node("mover", "port", (0.0, 0.0, 0.0), [Hung(model.solids["trolley"], (0.0, 0.0, 0.0), 0.0), Hung(model.solids["load"], hang, 1.0)], [(model.lattices[name], lights[name]) for name in ("trolley", "ropes")])
    root = Node("port", None, (0.0, 0.0, 0.0), [Hung(model.solids["port"])], [(model.lattices["port"], lights["port"])], {"lamps": [[entry["kind"], *entry["at"], entry["share"]] for entry in notes["lamps"]], "crates": len(notes["boxes"])})
    glb.save(target / f"{NAME}.glb", [root, mover], solid, lattice)
    print(f"triangles: { {name: len(part.faces) for name, part in model.solids.items()} }, bars: { {name: len(part.face) for name, part in model.lattices.items()} }", flush=True)
    show(scene, notes, model, things, lights, base, orm, night, folder)


def show(scene: bpy.types.Scene, notes: dict[str, Any], model: Model, things: dict[str, bpy.types.Object], lights: dict[str, np.ndarray], base: np.ndarray, orm: np.ndarray, night: np.ndarray, folder: Path) -> None:
    pictures = [kept("final-base", base, False), kept("final-orm", orm, True), kept("final-night", night, True)]
    whole, thin = final_material("final", pictures[0], pictures[1], pictures[2], False), final_material("final-lattice", pictures[0], pictures[1], pictures[2], True)
    for thing in list(things.values()):
        dressed(thing, whole)
    for group, lattice in model.lattices.items():
        things[f"{group}-lattice"] = lattice_object(f"{group}-lattice", lattice, lights[group], thin)
    hung(things, notes, notes["crane"]["at"][1], 21.0, 4.0)
    sea = ground(6000.0, 0.0, (0.004, 0.006, 0.0075), 0.09, 0.35)
    glows = bulbs([(tuple(entry["at"]), LAMPS[entry["kind"]][0] if entry["kind"] in LAMPS else (1.0, 0.05, 0.02) if entry["kind"] == "red" else (1.0, 0.9, 0.75), 0.3 * math.sqrt(entry["share"])) for entry in notes["lamps"]], 60.0)
    lit([whole, thin], 1.0)
    air(scene, (0.006, 0.0065, 0.0085), 1.0)
    views: list[tuple[str, Vec, Vec, float, float]] = [
        ("a-night-road", (-382.0, 9.4, 95.0), (20.0, 30.0, -18.0), 44.0, 0.3), ("b-night-close", (-190.0, 12.0, 92.0), (0.0, 26.0, 0.0), 44.0, 0.3), ("c-night-jump", (-200.0, 24.0, 170.0), (40.0, 28.0, 0.0), 40.0, 0.3), ("d-night-side", (30.0, 16.0, 150.0), (30.0, 26.0, 0.0), 52.0, 0.3),
    ]
    for name, eye, look, fov, exposure in views:
        shoot(scene, folder / f"port-{name}.jpg", eye, look, fov, exposure)
    lit([whole, thin], 0.0)
    for thing in glows:
        thing.hide_render = True
    sky(scene, SKY, 0.9, 1.1)
    star = scene.objects["sun"]
    star.hide_render = False
    star.data.energy, star.data.color, star.data.angle = 4.2, (1.0, 0.86, 0.68), 0.009
    sea.data.materials[0].node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.01, 0.03, 0.035, 1.0)
    for name, eye, look, fov in (("e-day-bow", (-250.0, 30.0, 150.0), (10.0, 28.0, 0.0), 40.0), ("f-day-stern", (190.0, 40.0, 150.0), (50.0, 26.0, 0.0), 46.0)):
        shoot(scene, folder / f"port-{name}.jpg", eye, look, fov)


if __name__ == "__main__":
    given = sys.argv[sys.argv.index("--") + 1 :]
    main(Path(given[0]), Path(given[1]), Path(given[2]), Path(given[3]))
