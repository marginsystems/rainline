from __future__ import annotations

import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable, Sequence

import build123d as bd
import numpy as np

from landmark_kit import Assembly, Bar, Flat, Point

MM = 1000.0
DEGREES = 180.0 / math.pi
TESSELLATION = {"linear": 30.0, "fine": 0.19, "coarse": 0.62, "whole": 4.0}
NEARBY = 4.0


def cad(point: Point) -> bd.Vector:
    return bd.Vector(point[0] * MM, -point[2] * MM, point[1] * MM)


def spun(solid: Any, centre: Point, yaw: float = 0.0, pitch: float = 0.0, roll: float = 0.0) -> Any:
    turned = bd.Rot(0, 0, yaw * DEGREES) * bd.Rot(pitch * DEGREES, 0, 0) * bd.Rot(0, -roll * DEGREES, 0) * solid
    return bd.Pos(cad(centre)) * turned


def box(centre: Point, size: Point, yaw: float = 0.0, pitch: float = 0.0, roll: float = 0.0, edge: float = 0.0) -> Any:
    solid = bd.Box(size[0] * MM, size[2] * MM, size[1] * MM)
    if edge > 0:
        solid = bd.chamfer(solid.edges(), min(edge, min(size) * 0.45) * MM)
    return spun(solid, centre, yaw, pitch, roll)


def turned(profile: Sequence[Flat], centre: Point = (0.0, 0.0, 0.0)) -> Any:
    outline = bd.Polyline(*[(radius * MM, 0, rise * MM) for radius, rise in profile], close=True)
    return bd.Pos(cad(centre)) * bd.revolve(bd.make_face(outline), bd.Axis.Z)


def drum(centre: Point, radius: float, long: float, axis: str = "y") -> Any:
    solid = bd.Cylinder(radius * MM, long * MM)
    turn = {"y": bd.Rot(0, 0, 0), "x": bd.Rot(0, 90, 0), "z": bd.Rot(90, 0, 0)}[axis]
    return bd.Pos(cad(centre)) * (turn * solid)


def cone(centre: Point, low: float, high: float, tall: float) -> Any:
    return bd.Pos(cad(centre)) * bd.Cone(low * MM, high * MM, tall * MM)


def stem(foot: Point, low: float, high: float, tall: float, sides: int = 12) -> Any:
    turn = math.tau / sides
    return hull([[(foot[0] + math.cos(i * turn) * radius, foot[1] + rise, foot[2] + math.sin(i * turn) * radius) for i in range(sides)] for rise, radius in ((0.0, low), (tall, high))])


def ball(centre: Point, radius: float) -> Any:
    return bd.Pos(cad(centre)) * bd.Sphere(radius * MM)


def plate(outline: Sequence[Flat], thick: float, plane: str, at: float = 0.0) -> Any:
    spots: dict[str, Any] = {
        "xz": lambda a, b: (a * MM, -b * MM, (at - thick / 2) * MM),
        "yz": lambda a, b: ((at - thick / 2) * MM, -a * MM, b * MM),
        "xy": lambda a, b: (a * MM, -(at + thick / 2) * MM, b * MM),
    }
    way = {"xz": (0, 0, 1), "yz": (1, 0, 0), "xy": (0, 1, 0)}[plane]
    face = bd.make_face(bd.Polyline(*[spots[plane](a, b) for a, b in outline], close=True))
    return bd.extrude(face, amount=thick * MM, dir=way)


def ruled(first: Sequence[Point], second: Sequence[Point]) -> Any:
    return hull([first, second])


def hull(sections: Sequence[Sequence[Point]]) -> Any:
    wires = [bd.Wire.make_polygon([cad(point) for point in section], close=True) for section in sections]
    return bd.Solid.make_loft(wires, ruled=True)


def minus(solid: Any, *tools: Any) -> Any:
    for tool in tools:
        solid = solid - tool
    return solid


def bar_solid(bar: Bar) -> Any:
    start, end = cad(bar.start), cad(bar.end)
    along = end - start
    plane = bd.Plane(origin=(start + end) * 0.5, x_dir=across(bar), z_dir=along.normalized())
    wide, tall = bar.size
    solid = bd.Cylinder(wide * MM / 2, along.length) if bar.round else bd.Box(wide * MM, tall * MM, along.length)
    return plane.location * solid


def across(bar: Bar) -> bd.Vector:
    along = (cad(bar.end) - cad(bar.start)).normalized()
    up = (cad(bar.up) - cad((0.0, 0.0, 0.0))).normalized()
    if abs(along.dot(up)) > 0.985:
        up = bd.Vector(1, 0, 0) if abs(along.X) < 0.9 else bd.Vector(0, 1, 0)
    return along.cross(up).normalized()


def three(vector: Any) -> list[float]:
    return [round(vector.X / MM, 4), round(vector.Z / MM, 4), round(-vector.Y / MM, 4)]


def mesh_of(solid: Any) -> tuple[list[list[float]], list[list[int]]]:
    low, high = reach(solid)
    size = max(high.X - low.X, high.Y - low.Y, high.Z - low.Z) / MM
    share = min(1.0, size / TESSELLATION["whole"])
    corners, faces = solid.tessellate(TESSELLATION["linear"], TESSELLATION["coarse"] + (TESSELLATION["fine"] - TESSELLATION["coarse"]) * share)
    return [three(corner) for corner in corners], [list(face) for face in faces]


def solids_of(assembly: Assembly, group: str, bars: bool = True) -> list[Any]:
    found = [part.solid for part in assembly.parts if part.group == group]
    return found + [bar_solid(bar) for bar in assembly.bars if bars and bar.group == group]


def save(assembly: Assembly, folder: Path, notes: dict[str, Any]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    parts: list[dict[str, Any]] = []
    for part in assembly.parts:
        corners, faces = mesh_of(part.solid)
        parts.append({"group": part.group, "paint": part.paint, "smooth": part.smooth, "label": part.label, "corners": corners, "faces": faces})
    bars = [{"group": bar.group, "paint": bar.paint, "start": bar.start, "end": bar.end, "size": bar.size, "round": bar.round, "up": bar.up, "slim": bar.slim} for bar in assembly.bars]
    (folder / f"{assembly.name}.json").write_text(json.dumps({"name": assembly.name, "notes": notes, "parts": parts, "bars": bars}))


def save_step(assembly: Assembly, folder: Path, groups: Iterable[str]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    for group in groups:
        bd.export_step(bd.Compound(solids_of(assembly, group)), str(folder / f"{assembly.name}-{group}.step"))


@dataclass(frozen=True)
class Gap:
    metres: float
    first: str
    second: str


def reach(solid: Any) -> tuple[Any, Any]:
    bounds = solid.bounding_box(optimal=False)
    return bounds.min, bounds.max


def boxes(solids: Sequence[tuple[str, Any]]) -> np.ndarray:
    rows = []
    for _, solid in solids:
        low, high = reach(solid)
        rows.append((low.X, low.Y, low.Z, high.X, high.Y, high.Z))
    return np.array(rows, dtype=np.float64) / MM


def smallest_gap(moving: Sequence[tuple[str, Any]], fixed: Sequence[tuple[str, Any]]) -> Gap:
    first, second = boxes(moving)[:, None, :], boxes(fixed)[None, :, :]
    apart = np.linalg.norm(np.maximum(np.maximum(first[..., :3] - second[..., 3:], second[..., :3] - first[..., 3:]), 0.0), axis=-1)
    best = Gap(NEARBY, "", "")
    for flat in np.argsort(apart, axis=None):
        i, k = divmod(int(flat), apart.shape[1])
        if apart[i, k] >= best.metres:
            break
        distance = moving[i][1].distance_to(fixed[k][1]) / MM
        if distance < best.metres:
            best = Gap(distance, moving[i][0], fixed[k][0])
    return best
