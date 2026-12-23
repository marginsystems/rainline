from __future__ import annotations
from math import cos, pi, sin
from pathlib import Path
import json
import sys
import time
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import ponente_front as front
import ponente_kit as kit
import ponente_tail as tail
import ponente_wheels as wheels
from ponente_rear import Piece

SHADE = dict(rays=40, reach=.42, sight=4.0, lift=.002, floor=.06, bend=1.6, ground=8.0)
CLEAR = ('Glass',)
LIT = ('Taillight', 'TailCore', 'BrakeLens', 'Headlight')
HIDDEN_EDGE = .16
FRINGE = 2
WHOLE = ('ArchLiner', 'TunnelWall', 'Caliper', 'Fence')
UNPARTED = ('Mesh', 'Tyre', 'Taillight', 'TailCore', 'BrakeLens', 'Headlight', 'Seam')
STAGE = {'front': 'Front', 'rear': 'Rear'}


def build(donor_folder: Path) -> tuple[list[Piece], dict[str, list[Piece]]]:
    parts = front.donor(kit.read_model(donor_folder / 'scene.gltf'))
    skins = kit.joined([mesh for name, mesh in parts.items() if not name.startswith('blocker')])
    roof = tail.Canopy(skins[0], skins[2])
    body = [*front.front(parts), *front.cabin(), *front.cameras(), *tail.rear(parts['FC_049.012_silver_0'], roof)]
    return body, {name: wheels.wheel(name) for name in wheels.WHEELS}


def fan() -> list[tuple[float, float, float]]:
    golden = pi * (3 - 5 ** .5)
    ways = []
    for i in range(SHADE['rays']):
        share = (i + .5) / SHADE['rays']
        ways.append((share ** .5 * cos(i * golden), share ** .5 * sin(i * golden), (1 - share) ** .5))
    return ways


class Light:
    def __init__(self, solids: list[kit.Mesh]) -> None:
        cloud = np.vstack([mesh[0] for mesh in solids])
        starts = np.cumsum([0, *(len(mesh[0]) for mesh in solids[:-1])])
        faces = np.vstack([mesh[2] + start for mesh, start in zip(solids, starts)])
        self.tree = BVHTree.FromPolygons(cloud.tolist(), faces.tolist())
        self.ways = np.array(fan())
        self.seen: dict[bytes, tuple[float, int]] = {}

    def at(self, points: np.ndarray, normals: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        shade, sight = np.ones(len(points)), np.zeros(len(points), int)
        helper = np.where((np.abs(normals[:, 2]) < .9)[:, None], np.array([0, 0, 1.]), np.array([1., 0, 0]))
        side = kit.unit(np.cross(normals, helper))
        other = np.cross(normals, side)
        starts = points + normals * SHADE['lift']
        keys = np.concatenate([np.round(points, 4), np.round(normals, 1)], 1) + 0.
        cast, reach, far = self.tree.ray_cast, SHADE['reach'], SHADE['sight']
        for i in range(len(points)):
            key = keys[i].tobytes()
            known = self.seen.get(key)
            if known is None:
                rays = self.ways @ np.stack([side[i], other[i], normals[i]])
                start = Vector(starts[i])
                total, free = 0., 0
                for ray in rays.tolist():
                    gap = cast(start, ray, far)[3]
                    if gap is None:
                        free += 1
                        total += 1
                    else:
                        total += min(1, gap / reach) ** SHADE['bend']
                known = max(SHADE['floor'], total / SHADE['rays']), free
                self.seen[key] = known
            shade[i], sight[i] = known
        return shade, sight


def drum(name: str) -> list[kit.Mesh]:
    spec = wheels.WHEELS[name]
    x, y = spec['hub']
    solid = kit.spun([(-spec['half'], 0), (-spec['half'], spec['radius'] * .98), (spec['half'], spec['radius'] * .98), (spec['half'], 0)], (x, y, spec['radius']), (1, 0, 0), 40)
    return kit.both(solid)


def shaded(pieces: list[Piece], light: Light, drop: bool) -> list[tuple[str, str, kit.Mesh, np.ndarray | None]]:
    made = []
    gone = 0
    for name, material, mesh in pieces:
        points, normals, triangles = mesh
        if material in CLEAR:
            made.append((name, material, mesh, None))
            continue
        shade, sight = light.at(points, normals)
        if drop and name not in WHOLE:
            corners = points[triangles]
            longest = np.linalg.norm(corners - np.roll(corners, 1, 1), axis=2).max(1)
            near = sight > 0
            for _ in range(FRINGE):
                near[triangles[near[triangles].any(1)]] = True
            keep = near[triangles].any(1) | (longest > HIDDEN_EDGE)
            gone += int((~keep).sum())
            triangles = triangles[keep]
            if not len(triangles):
                continue
        used, turned = np.unique(triangles, return_inverse=True)
        made.append((name, material, (points[used], normals[used], turned.reshape(-1, 3)), None if material in LIT else shade[used]))
    print('hidden triangles dropped', gone, flush=True)
    return made


def main() -> None:
    donor_folder, out = (Path(item) for item in sys.argv[sys.argv.index('--') + 1:][:2])
    out.mkdir(parents=True, exist_ok=True)
    began = time.time()
    body, sets = build(donor_folder)
    print('built', round(time.time() - began, 1), flush=True)
    ground = SHADE['ground']
    floor = (np.array([[-ground, -ground, 0], [ground, -ground, 0], [ground, ground, 0], [-ground, ground, 0.]]), np.tile((0, 0, 1.), (4, 1)), np.array([[0, 1, 2], [0, 2, 3]]))
    solids = [mesh for _, material, mesh in body if material not in CLEAR]
    light = Light([*solids, *drum('front'), *drum('rear'), floor])
    model = shaded(body, light, True)
    rolling = Light([mesh for name in wheels.WHEELS for _, _, mesh in wheels.placed(name)])
    model += shaded(wheels.clamps(), rolling, False)
    print('shaded body', round(time.time() - began, 1), flush=True)
    hubs = {}
    for name, pieces in sets.items():
        spec = wheels.WHEELS[name]
        place = np.array([-spec['hub'][0], spec['hub'][1], spec['radius']])
        near = Light([mesh for _, _, mesh in pieces])
        for part, material, mesh, shade in shaded(pieces, near, True):
            model.append((f'{STAGE[name]}{part}', material, mesh, shade))
        hubs[name] = [round(float(place[0]), 4), round(float(place[2]), 4), round(float(-place[1]), 4)]
    print('shaded wheels', round(time.time() - began, 1), flush=True)
    model = [(part, material, mesh, shade) if material in UNPARTED else (part, material, *kit.parted(mesh, shade, part.endswith('Edge'))) for part, material, mesh, shade in model]
    kit.write_model(out / 'ponente.glb', model, {})
    cloud = np.vstack([mesh[0] for _, _, mesh, _ in model])
    print('model', sum(len(mesh[2]) for _, _, mesh, _ in model), 'triangles', np.round(cloud.min(0), 3).tolist(), np.round(cloud.max(0), 3).tolist(), json.dumps(hubs), flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
main()
