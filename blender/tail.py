from __future__ import annotations
from collections.abc import Sequence
from math import cos, pi, radians, sin
from pathlib import Path
import sys
import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tail_glb import Model, cleaved, compact, islands, smooth

TARGET = Path(__file__).resolve().parents[1] / 'public/models/strada.glb'
Point = tuple[float, float, float]
Mesh = tuple[np.ndarray, np.ndarray, np.ndarray]
Line = tuple[np.ndarray, np.ndarray, np.ndarray]
Corner = tuple[float, float, float]

CREASE = cos(radians(38))
MEND_REACH = .0006
REAR_BAND = ((0, .76, -2.04), (.50, .89, -1.8))
WING_BASE = ((0, .835, -2.04), (.85, .93, -1.77))
LAMP_PODS = ((.42, .70, -2.0), (.94, .86, -1.7))
OLD_PIPES = ((.60, .30, -2.0), (.90, .53, -1.70))
ENGINE_LID = ((0, .82, -1.86), (.35, .94, -1.2))
TAIL_FRAME = ((0, .24, -2.12), (1.04, .545, -1.7))
OLD_DIFFUSER = ((0, .12, -2.02), (1.0, .29, -1.7))
OLD_LINER = ((0, .22, -2.02), (.95, .53, -1.74))
OLD_WINGS = ((.3, .28, -1.95), (.6, .39, -1.75))
OLD_FLOOR = dict(behind=-1.42, half=.75, below=.27, facing=-.5)
OLD_FOOT = dict(behind=-1.42, half=.97, below=.24)
GRILLE_FRAME = ((0, .57, -2.03), (.95, .775, -1.7))
DECK_PATCH = ((.78, .85, -1.86), (.85, .92, -1.80))
SHROUD = ((.40, .80, -2.06), (.765, .93, -1.77))
SHROUD_SEAM = [(.34, -1.900), (.4515, -1.892), (.5045, -1.892), (.5328, -1.882), (.5613, -1.873), (.5996, -1.860), (.6382, -1.847), (.6807, -1.8325), (.7236, -1.818), (.7565, -1.807), (.7895, -1.796)]
SEAM_SNAP = 2e-5
BACKING_NUDGES = (0, .006, -.006, .012, -.012, .03, -.03)
BACKING = dict(half=.70, rows=(.55, .58, .62, .65), depth=.016, steps=61)
TWIN = dict(gap=.0016, align=.94)
SHADE = dict(rays=40, reach=.42, lift=.002, floor=.06, ground=(1.02, 2.2))
PLAN = [(0, -2.056), (.3, -2.052), (.5, -2.040), (.6, -2.022), (.7, -1.988), (.8, -1.943), (.9, -1.885), (.97, -1.828), (1.02, -1.768), (1.06, -1.705), (1.2, -1.46)]
BROW = [(0, .528), (.42, .527), (.56, .521), (.64, .511), (.72, .496), (.8, .477), (.88, .453), (.96, .416), (1.0, .396), (1.06, .366), (1.2, .296)]
EASE = dict(reach=1.10, count=881, spread=11, span=33)
LIP_STEP = dict(start=.012, end=.023, deep=.011, lean=.045, bow=.25)
SKIN_GRID = dict(along=.022, drops=(.012, .0148, .0175, .0202, .023, .034, .055, .08, .105, .13, .155, .18, .205, .23, .255, .28), clear=.0045, probe=.0005)
LINE = dict(pitch=.018, arc=.17)
SHELL_LEG = (1.032, .264, .030)
SHELL_TIP = (.757, .204, .012)
ARCH = [(.700, .322, .024), (.238, .322, .022), (.196, .277, .022)]
SHELL_EDGE = dict(radius=.0065, deep=.048)
HOLE_EDGE = dict(radius=.0035, deep=.06)
TUNNEL = dict(front=-1.44, floor=.122, knee=(.050, .236), soft=.62, reach=.16, rows=10, tuck=.45, narrow=.852)
TRAY_WALL = dict(side=.115, front=.24)
UNDERLEG = dict(back=-1.735, lift=.006, inset=.025, level=3, rows=9)
VENT = [(.292, .372, .010), (.662, .372, .010), (.690, .447, .010), (.346, .468, .010)]
VENT_BOX = dict(deep=.052, slats=(.27, .52, .77), sink=.012, steps=22, reach=.006)
VENT_SLAT = [(0, -.0030), (.0006, 0), (0, .0030), (-.0045, .0056), (-.030, .0135), (-.030, .0075), (-.0045, -.0056)]
HOUSING = [(-.165, .306, .036), (.165, .306, .036), (.240, .401, .036), (.165, .496, .036), (-.165, .496, .036), (-.240, .401, .036)]
HOUSING_GAP = .0028
HOUSING_RIM = [(-.014, .030, 0), (0, .030, .001), (0, -.0035, .0035), (.0165, -.0005, .0025), (.0265, .0125, .003), (.0315, .118, 0)]
HOUSING_WALL = dict(inset=.0315, deep=.116)
TIPS = [(.091, .401)]
TIP = dict(end=-2.024, tube=.0478, bead=.0052, wall=.0026, long=.118, shade=.055, deep=.185, sides=64, roll=(235, -55, 15), steps=9, neck=2.25, crown=.35)
TIP_HEAT = [(-.13, (.10, .10, .105)), (-.095, (.15, .165, .20)), (-.062, (.20, .27, .38)), (-.042, (.32, .35, .42)), (-.026, (.52, .39, .26)), (-.012, (.66, .54, .36)), (-.004, (.66, .62, .55)), (.002, (.66, .63, .59))]
TIP_SOOT = [(0, .85), (.008, .5), (.022, .22), (.055, .09)]
SLEEVE = dict(start=-.046, radius=.0350, wall=.0030, shade=.22)
COLLAR = dict(radius=.0545, deep=.020, edge=.003)
SPLITTER = dict(half=.748, sink=(.014, .040), front=-1.65, high=(.2115, .1643), snug=.014, chord=.36, steps=61, end=.006, cap=5, pitch=.03)
SPLITTER_EDGE = [(0, -.0036, .0034), (.10, -.006, 0), (.36, -.003, .0028), (.36, .003, .0028), (.10, .006, 0), (0, .0036, .0034)]
RIBS = [(.158, .03), (.440, .10)]
RIB = dict(root=.006, foot=.005, edge=.013, rings=4, grid=.022, soft=.0156, toe=-.004, front=-1.70, rise=.05, tuck=(.045, .016), shoulder=(.003, .002, .024))
GRILLE_TOP = ((0, .766, -1.862), 1.02, .075, .012, .002)
SLAT_CURVE = dict(reach=1.984, bow=.245, bend=.40, drop=.008, over=.26, steps=25)
SLATS = dict(rows=(.697, .7235, .750), half=.735, thick=.0105, deep=.030)
LIP = dict(half=.745, end=.76, fade=.16, steps=41, rise=.026, back=.020, thick=.0055)
CORE = dict(tall=.0056, deep=.004, lift=.0025)
LEG = ((.786, .806, -1.8335), (.797, .797, -1.8275), (.812, .776, -1.814), (.827, .755, -1.801), (.836, .742, -1.793))
BAR_ENDS = (.455, .765, 18)
BAR_RISE = ([.449, .503, .575, .631, .687, .748, .77], [.785, .787, .788, .790, .794, .798, .802])
BAR_REACH = ([.449, .476, .503, .547, .575, .602, .631, .659, .687, .715, .748, .77], [-1.954, -1.945, -1.935, -1.918, -1.907, -1.896, -1.885, -1.874, -1.864, -1.854, -1.843, -1.836])
THIRD = dict(below=.022, half=.262, y=.849, tall=.0085, deep=.006, steps=25)
BADGE_NUDGES = (0, .002, -.002, .006, -.006)
BADGE = dict(text='S T R A D A', y=.806, size=.047, depth=.002)

for item in list(bpy.data.objects):
    bpy.data.objects.remove(item)


def exported(mesh: bpy.types.Mesh) -> Mesh:
    mesh.calc_loop_triangles()
    corners = np.array([loop for tri in mesh.loop_triangles for loop in tri.loops])
    vertex = np.array([mesh.loops[loop].vertex_index for loop in corners])
    points = np.array([vert.co for vert in mesh.vertices])[vertex]
    normals = np.array([mesh.corner_normals[loop].vector for loop in corners])
    rows, fresh = np.unique(np.round(np.hstack([points, normals]), 5), axis=0, return_inverse=True)
    return rows[:, :3], rows[:, 3:], fresh.reshape(-1, 3)


def shaped(points: Sequence[Point | Vector], faces: Sequence[Sequence[int]], bevel: float = 0, angle: float = .6, steps: int = 2) -> Mesh:
    mesh = bpy.data.meshes.new('part')
    mesh.from_pydata([tuple(point) for point in points], [], [tuple(face) for face in faces])
    edit = bmesh.new()
    edit.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(edit, faces=edit.faces)
    edit.to_mesh(mesh)
    edit.free()
    for face in mesh.polygons:
        face.use_smooth = True
    mesh.set_sharp_from_angle(angle=angle)
    item = bpy.data.objects.new('part', mesh)
    bpy.context.collection.objects.link(item)
    if bevel:
        edge = item.modifiers.new('edge', 'BEVEL')
        edge.width, edge.segments, edge.harden_normals = bevel, steps, True
        edge.limit_method, edge.angle_limit = 'ANGLE', .5
    result = exported(item.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh())
    bpy.data.objects.remove(item)
    return result


def joined(parts: Sequence[Mesh]) -> Mesh:
    offset, points, normals, triangles = 0, [], [], []
    for point, normal, triangle in parts:
        points.append(point)
        normals.append(normal)
        triangles.append(triangle + offset)
        offset += len(point)
    return np.vstack(points), np.vstack(normals), np.vstack(triangles)


def slab(outline: Sequence[tuple[float, float]], low: float, high: float, axis: int, bevel: float) -> Mesh:
    def at(pair: tuple[float, float], level: float) -> Point:
        a, b = pair
        return (level, b, a) if axis == 0 else (a, b, level)
    count = len(outline)
    points = [at(pair, low) for pair in outline] + [at(pair, high) for pair in outline]
    sides = [(i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count)]
    return shaped(points, [tuple(range(count)), tuple(range(count, count * 2)), *sides], bevel)


def box(centre: Point, wide: float, tall: float, deep: float, bevel: float) -> Mesh:
    x, y, z = centre
    w, h = wide / 2, tall / 2
    return slab([(x - w, y - h), (x + w, y - h), (x + w, y + h), (x - w, y + h)], z - deep / 2, z + deep / 2, 2, bevel)


def lathe(profile: Sequence[tuple[float, float]], centre: tuple[float, float, float], sides: int = 56) -> Mesh:
    x, y, z = centre
    points = [(x + cos(2 * pi * i / sides) * r, y + sin(2 * pi * i / sides) * r, z - d) for d, r in profile for i in range(sides)]
    faces = [(row * sides + i, row * sides + (i + 1) % sides, (row + 1) * sides + (i + 1) % sides, (row + 1) * sides + i) for row in range(len(profile) - 1) for i in range(sides)]
    return shaped(points, faces, angle=1.1)


def swept(path: Sequence[Vector], section: Sequence[tuple[float, float]], closed_ends: bool = True, angle: float = .7) -> Mesh:
    points: list[Vector] = []
    for i, here in enumerate(path):
        along = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        out = along.cross(Vector((0, 1, 0))).normalized()
        if out.z > 0:
            out = -out
        up = out.cross(along).normalized()
        if up.y < 0:
            up = -up
        points.extend(here + out * a + up * b for a, b in section)
    count = len(section)
    faces: list[tuple[int, ...]] = [(row * count + i, row * count + (i + 1) % count, (row + 1) * count + (i + 1) % count, (row + 1) * count + i) for row in range(len(path) - 1) for i in range(count)]
    if closed_ends:
        faces += [tuple(range(count)), tuple(range(len(points) - count, len(points)))]
    return shaped(points, faces, angle=angle)


def oval(wide: float, tall: float, sides: int = 10) -> list[tuple[float, float]]:
    return [(cos(2 * pi * i / sides) * wide, sin(2 * pi * i / sides) * tall) for i in range(sides)]


def mirrored(mesh: Mesh) -> Mesh:
    flip = np.array([-1, 1, 1])
    return mesh[0] * flip, mesh[1] * flip, mesh[2][:, ::-1]


def both(mesh: Mesh) -> list[Mesh]:
    return [mesh, mirrored(mesh)]


def lettering(text: str, size: float, depth: float) -> Mesh:
    font = bpy.data.curves.new('letters', 'FONT')
    font.body, font.size, font.extrude, font.resolution_u = text, size, depth, 3
    font.align_x, font.align_y = 'CENTER', 'CENTER'
    item = bpy.data.objects.new('letters', font)
    bpy.context.collection.objects.link(item)
    mesh = bpy.data.meshes.new_from_object(item.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(item)
    return exported(mesh)


def unit(ways: np.ndarray) -> np.ndarray:
    return ways / np.maximum(np.linalg.norm(ways, axis=-1, keepdims=True), 1e-12)


def ease(share: np.ndarray) -> np.ndarray:
    held = np.clip(share, 0, 1)
    return held * held * (3 - 2 * held)


def eased(table: Sequence[tuple[float, float]]) -> np.ndarray:
    span = EASE['span']
    bell = np.exp(-.5 * (np.arange(-span, span + 1) / EASE['spread']) ** 2)
    return np.convolve(np.pad(np.interp(np.abs(ACROSS), *np.array(table).T), span, 'reflect', reflect_type='odd'), bell / bell.sum(), 'valid')


ACROSS = np.linspace(-EASE['reach'], EASE['reach'], EASE['count'])
BACK, EDGE = eased(PLAN), eased(BROW)
SLOPE = np.gradient(BACK, ACROSS)
RUN = np.concatenate([[0], np.cumsum(np.hypot(np.diff(ACROSS), np.diff(BACK)))])
RUN -= RUN[EASE['count'] // 2]


def on(corner: Corner) -> Corner:
    return float(np.interp(corner[0], ACROSS, RUN)), corner[1], corner[2]


def skin(spots: np.ndarray) -> np.ndarray:
    along, high = spots[:, 0], spots[:, 1]
    slope, drop = np.interp(along, RUN, SLOPE), np.interp(along, RUN, EDGE) - high
    deep = LIP_STEP['deep'] * ease((drop - LIP_STEP['start']) / (LIP_STEP['end'] - LIP_STEP['start'])) + LIP_STEP['lean'] * drop + LIP_STEP['bow'] * drop * drop
    out = np.stack([slope, -np.ones(len(slope))], 1) / np.hypot(slope, 1)[:, None]
    return np.stack([np.interp(along, RUN, ACROSS) - out[:, 0] * deep, high, np.interp(along, RUN, BACK) - out[:, 1] * deep], 1)


def heading(spots: np.ndarray, ways: np.ndarray) -> np.ndarray:
    return unit(skin(spots + ways * SKIN_GRID['probe']) - skin(spots - ways * SKIN_GRID['probe']))


def facing(spots: np.ndarray) -> np.ndarray:
    return unit(np.cross(heading(spots, np.array([[0., 1.]])), heading(spots, np.array([[1., 0.]]))))


def rounded(corners: Sequence[Corner], closed: bool, pitch: float = LINE['pitch'], arc: float = LINE['arc']) -> Line:
    spots, count = np.array([corner[:2] for corner in corners], float), len(corners)
    found: list[tuple[np.ndarray, np.ndarray, float]] = []
    for i, here in enumerate(spots):
        into = unit(here - spots[i - 1]) if closed or i else unit(spots[1] - here)
        away = unit(spots[(i + 1) % count] - here) if closed or i < count - 1 else into
        turn, radius = float(np.arctan2(into[0] * away[1] - into[1] * away[0], into @ away)), corners[i][2]
        if radius <= 0 or abs(turn) < .02:
            found.append((here, unit(into + away), i))
            continue
        sense, steps = np.sign(turn), max(2, int(np.ceil(abs(turn) / arc)))
        centre = here - into * radius * np.tan(abs(turn) / 2) + np.array([-into[1], into[0]]) * radius * sense
        for step in range(steps + 1):
            angle = turn * step / steps
            way = np.array([into[0] * cos(angle) - into[1] * sin(angle), into[0] * sin(angle) + into[1] * cos(angle)])
            found.append((centre - np.array([-way[1], way[0]]) * radius * sense, way, i + (step / steps - .5) * .8))
    result: list[tuple[np.ndarray, np.ndarray, float]] = []
    for i, (point, way, owner) in enumerate(found):
        if not closed and i == len(found) - 1:
            result.append((point, way, owner))
            break
        after = found[(i + 1) % len(found)][0] - point
        gap = float(np.hypot(*after))
        if gap < 1e-6:
            continue
        result.append((point, way, owner))
        pieces = int(np.ceil(gap / pitch))
        result.extend((point + after * piece / pieces, after / gap, owner + .05) for piece in range(1, pieces))
    points, ways, owners = (np.array([item[k] for item in result]) for k in range(3))
    return points, np.stack([ways[:, 1], -ways[:, 0]], 1), owners


def shifted(line: Line, by: float) -> np.ndarray:
    return line[0] + line[1] * by


def flipped(corners: Sequence[Corner]) -> list[Corner]:
    return [(-x, y, radius) for x, y, radius in reversed(corners)]


def faced(points: np.ndarray, normals: np.ndarray, triangles: np.ndarray) -> Mesh:
    a, b, c = (points[triangles[:, side]] for side in range(3))
    across = np.cross(b - a, c - a)
    solid = np.linalg.norm(across, axis=1) > 1e-10
    wrong = (across * normals[triangles].sum(1)).sum(1) < 0
    turned = np.where(wrong[:, None], triangles[:, ::-1], triangles)
    return points, unit(normals), turned[solid]


def lofted(points: np.ndarray, normals: np.ndarray, closed: bool) -> Mesh:
    rows, count = points.shape[:2]
    row, column = np.meshgrid(np.arange(rows - 1), np.arange(count if closed else count - 1), indexing='ij')
    near, far = (row * count + column).ravel(), (row * count + (column + 1) % count).ravel()
    return faced(points.reshape(-1, 3), normals.reshape(-1, 3), np.vstack([np.stack([near, far, far + count], 1), np.stack([near, far + count, near + count], 1)]))


def draped(points: np.ndarray, toward: np.ndarray) -> Mesh:
    normals = unit(np.cross(np.gradient(points, axis=1), np.gradient(points, axis=0)))
    return lofted(points, normals * np.sign((normals[1] * toward).sum()), False)


def spun(points: np.ndarray, ways: np.ndarray, centre: Point, sides: int) -> Mesh:
    angle = np.arange(sides) * 2 * pi / sides
    ring = np.stack([np.cos(angle), np.sin(angle), np.zeros(sides)], 1)
    axis = np.array([0, 0, -1.])
    return lofted(np.array(centre) + ring[None] * points[:, 1, None, None] + axis * points[:, 0, None, None], ring[None] * ways[:, 1, None, None] + axis * ways[:, 0, None, None], True)


def rim(loop: Line, profile: Line, side: float) -> Mesh:
    points, normals = [], []
    for (across, deep), (lean, sink) in zip(profile[0], profile[1]):
        spots = shifted(loop, side * across)
        out = facing(spots)
        points.append(skin(spots) - out * deep)
        normals.append(heading(spots, loop[1] * side) * lean - out * sink)
    return lofted(np.array(points), np.array(normals), True)


def inside(spots: np.ndarray, loop: np.ndarray) -> np.ndarray:
    after = np.roll(loop, -1, 0)
    x, y = spots[:, :1], spots[:, 1:]
    spans = (loop[:, 1] > y) != (after[:, 1] > y)
    rise = np.where(after[:, 1] == loop[:, 1], 1e-12, after[:, 1] - loop[:, 1])
    return (spans & (x < loop[:, 0] + (y - loop[:, 1]) / rise * (after[:, 0] - loop[:, 0]))).sum(1) % 2 == 1


def fill(outer: np.ndarray, holes: Sequence[np.ndarray], inner: np.ndarray, strands: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    loops = [outer, *holes]
    rims = np.vstack(loops)
    apart = np.array([np.hypot(*(rims - spot).T).min() for spot in inner])
    held = np.flatnonzero(apart > SKIN_GRID['clear'])
    spots = np.vstack([rims, inner[held]])
    edges, start = [], 0
    for loop in loops:
        edges += [(start + i, start + (i + 1) % len(loop)) for i in range(len(loop))]
        start += len(loop)
    if strands is not None:
        edges += [(start + i, start + i + 1) for i in range(len(held) - 1) if held[i + 1] == held[i] + 1 and strands[held[i]] == strands[held[i + 1]]]
    cut = delaunay_2d_cdt([Vector(spot) for spot in spots], edges, [], 0, 1e-7)
    made, triangles = np.array([tuple(vertex) for vertex in cut[0]]), np.array(cut[2])
    middle = made[triangles].mean(1)
    kept = inside(middle, outer)
    for hole in holes:
        kept &= ~inside(middle, hole)
    return made, triangles[kept]


def grid(loop: np.ndarray, pitch: float) -> np.ndarray:
    (left, low), (right, high) = loop.min(0), loop.max(0)
    return np.stack(np.meshgrid(np.arange(left, right, pitch), np.arange(low, high, pitch)), -1).reshape(-1, 2)


def panel(outer: np.ndarray, holes: Sequence[np.ndarray], inner: np.ndarray, deep: float = 0, strands: np.ndarray | None = None) -> Mesh:
    spots, triangles = fill(outer, holes, inner, strands)
    out = facing(spots)
    return faced(skin(spots) - out * deep, out, triangles)


model = Model(TARGET)
doc = model.doc


def donor(name: str) -> tuple[int, dict]:
    mesh = next(node['mesh'] for node in doc['nodes'] if node['name'] == name)
    return mesh, doc['meshes'][mesh]['primitives'][0]


def triangles_of(primitive: dict) -> np.ndarray:
    return model.read(primitive['indices']).reshape(-1, 3).astype(int)


loose: dict[tuple[str, int], list[Mesh]] = {}


def add(title: str, material: int, *meshes: Mesh) -> None:
    loose.setdefault((title, material), []).extend(meshes)


def flush() -> None:
    for (title, material), meshes in loose.items():
        model.part(title, material, *joined(meshes))
    loose.clear()


def finishes() -> dict[str, int]:
    return dict(
        gloss=model.finish('Shell', 'Ceramic', (.012, .013, .016), .1, .2, 1),
        housing=model.finish('LampHousing', 'Ceramic', (.010, .008, .010), .2, .24, 1),
    )


def split(name: str, rules: Sequence[tuple[str, int | None, tuple[Point, Point]]], keep: np.ndarray | None = None) -> None:
    _, primitive = donor(name)
    points, normals, tris = model.read(primitive['attributes']['POSITION']), model.read(primitive['attributes']['NORMAL']), triangles_of(primitive)
    if keep is not None:
        tris = tris[keep]
    label = islands(points, tris)
    left = np.ones(len(tris), bool)
    picked: dict[tuple[str, int], np.ndarray] = {}
    for island in np.unique(label):
        mine = label == island
        cloud = points[tris[mine].reshape(-1)]
        cloud = np.stack([np.abs(cloud[:, 0]), cloud[:, 1], cloud[:, 2]], 1)
        for title, material, (least, most) in rules:
            if (cloud.min(0) >= least).all() and (cloud.max(0) <= most).all():
                if title:
                    left &= ~mine
                if material is not None:
                    key = (title, material)
                    picked[key] = picked.get(key, np.zeros(len(tris), bool)) | mine
                break
    model.carve(primitive, tris[left])
    for (title, material), mine in picked.items():
        add(title, material, compact(points, normals, tris[mine]))
    print(name, 'left', int(left.sum()), {title: int(mine.sum()) for (title, _), mine in picked.items()}, flush=True)


def twins() -> np.ndarray:
    _, first = donor('Coachwork.004')
    _, second = donor('Coachwork.005')
    main = BVHTree.FromPolygons([Vector(p) for p in model.read(first['attributes']['POSITION'])], [tuple(t) for t in triangles_of(first).tolist()])
    points = model.read(second['attributes']['POSITION'])
    keep = []
    for triangle in triangles_of(second):
        a, b, c = (Vector(points[i]) for i in triangle)
        way = (b - a).cross(c - a)
        _, normal, _, gap = main.find_nearest((a + b + c) / 3)
        keep.append(gap > TWIN['gap'] or way.length < 1e-10 or abs(normal.dot(way.normalized())) < TWIN['align'])
    return np.array(keep)


def mend() -> None:
    _, first = donor('Coachwork.004')
    _, second = donor('Coachwork.005')
    points, normals = model.read(first['attributes']['POSITION']), model.read(first['attributes']['NORMAL'])
    skin = KDTree(len(points))
    for index, point in enumerate(points):
        skin.insert(point, index)
    skin.balance()
    patch, facing = model.read(second['attributes']['POSITION']), model.read(second['attributes']['NORMAL']).copy()
    tris = triangles_of(second)
    turned = 0
    for row, triangle in enumerate(tris):
        a, b, c = (Vector(patch[i]) for i in triangle)
        way = (b - a).cross(c - a)
        near = [skin.find(patch[i]) for i in triangle]
        if way.length < 1e-10 or max(gap for _, _, gap in near) > MEND_REACH:
            continue
        way.normalize()
        shared = sum((Vector(normals[index]) for _, index, _ in near), Vector())
        if way.dot(shared) < 0:
            tris[row] = triangle[::-1]
            way = -way
            turned += 1
        for corner, (point, _, _) in zip(triangle, near):
            close = [Vector(normals[index]) for _, index, _ in skin.find_range(point, 1e-4)]
            facing[corner] = max(close, key=way.dot)
    second['indices'] = model.indices(tris)
    model.overwrite(second['attributes']['NORMAL'], facing)
    print('mended, turned', turned, flush=True)


def shroud(name: str) -> None:
    _, primitive = donor(name)
    surface, tris = model.surface(primitive), triangles_of(primitive)
    corner = np.abs(surface[0][tris] * (1, 0, 0)) + surface[0][tris] * (0, 1, 1)
    near = (corner.max(1) >= SHROUD[0]).all(1) & (corner.min(1) <= SHROUD[1]).all(1)
    ahead = surface[0][:, 2] - np.interp(np.abs(surface[0][:, 0]), *np.array(SHROUD_SEAM).T)
    ahead[np.abs(ahead) < SEAM_SNAP] = 0
    surface, cut = cleaved(surface, tris[near], ahead)
    ahead = np.pad(ahead, (0, len(surface[0]) - len(ahead)))
    corner = np.abs(surface[0][cut] * (1, 0, 0)) + surface[0][cut] * (0, 1, 1)
    inside = ((corner >= SHROUD[0]) & (corner <= SHROUD[1])).all((1, 2)) & (ahead[cut] <= 0).all(1)
    add('TailShell', model.material('Shell'), compact(surface[0], surface[1], cut[inside]))
    model.carve(primitive, np.vstack([tris[~near], cut[~inside]]), surface)
    print('brow', name, int(inside.sum()), flush=True)


def trim_floor() -> None:
    _, primitive = donor('Coachwork')
    points, tris = model.read(primitive['attributes']['POSITION']), triangles_of(primitive)
    corner = points[tris]
    middle = corner.mean(1)
    way = unit(np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0]))
    under = (middle[:, 2] < OLD_FLOOR['behind']) & (np.abs(middle[:, 0]) < OLD_FLOOR['half']) & (middle[:, 1] < OLD_FLOOR['below']) & (way[:, 1] < OLD_FLOOR['facing'])
    under |= (middle[:, 2] < OLD_FOOT['behind']) & (np.abs(middle[:, 0]) < OLD_FOOT['half']) & (middle[:, 1] < OLD_FOOT['below'])
    model.carve(primitive, tris[~under])
    print('floor', int(under.sum()), flush=True)


def carve_donor() -> None:
    kinds = finishes()
    gloss, housing = kinds['gloss'], kinds['housing']
    model.hide({'Graphite', 'PanelGap', 'RL  610', 'S T R A D A'})
    for name in ('Coachwork.004', 'Coachwork.005', 'Coachwork.025', 'Coachwork.026', 'HoodSkin'):
        _, primitive = donor(name)
        attributes = primitive['attributes']
        model.overwrite(attributes['NORMAL'], smooth(model.read(attributes['POSITION']), model.read(attributes['NORMAL']), triangles_of(primitive), CREASE))
    mend()
    lone = twins()
    split('Coachwork.005', [
        ('', None, DECK_PATCH),
        ('TailPanel', gloss, REAR_BAND),
        ('TailShell', gloss, WING_BASE),
    ], lone)
    split('Coachwork.004', [
        ('LampPods', housing, LAMP_PODS),
        ('OldPipes', None, OLD_PIPES),
        ('TailPanel', gloss, REAR_BAND),
        ('TailShell', gloss, ENGINE_LID),
    ])
    split('Coachwork.001', [
        ('OldFrame', None, TAIL_FRAME),
        ('OldDiffuser', None, OLD_DIFFUSER),
        ('TailShell', gloss, GRILLE_FRAME),
    ])
    split('Coachwork', [('OldLiner', None, OLD_LINER)])
    split('Coachwork.012', [('OldWings', None, OLD_WINGS)])
    trim_floor()
    for name in ('Coachwork.004', 'Coachwork.005'):
        shroud(name)
    flush()
    model.repack()


if not model.carved:
    carve_donor()
    model.remember()
slat = model.finish('Slat', 'Graphite', (.17, .178, .19), .5, .36, .6)
metal = model.finish('TipMetal', 'Titanium', (1, 1, 1), .95, .34, 0)
bumper = model.finish('Bumper', 'Ceramic', (.0135, .0145, .017), 0, .36, .6)
undertray = model.finish('Undertray', 'Accent', (.024, .025, .028), 0, .34, .6)
forged = model.finish('TipHousing', 'Titanium', (.20, .205, .215), .85, .40, .15)
grime = model.finish('Soot', 'PanelGap', (.006, .006, .0065), 0, .85, 0)
core = model.finish('TailCore', 'Taillight', (1, .03, .012), 0, .3, .6, 1)
badge = model.finish('Badge', 'Titanium', (.74, .75, .77), .9, .26, 0)
gloss, soot, red = (model.material(name) for name in ('Shell', 'PanelGap', 'BrakeLens'))

brows = [(float(x), float(np.interp(x, ACROSS, EDGE)), 0) for x in np.linspace(SHELL_LEG[0], -SHELL_LEG[0], 103)]
brows[0], brows[-1] = (*brows[0][:2], SHELL_TIP[2]), (*brows[-1][:2], SHELL_TIP[2])
under = [SHELL_TIP, *ARCH]
outline = rounded([on(corner) for corner in [*flipped([SHELL_LEG]), *flipped(under)[::-1], *under[::-1], SHELL_LEG, *brows]], True)
hatches = [rounded([on(corner) for corner in shape], True) for shape in (HOUSING, VENT, flipped(VENT))]
stride = max(1, round(SKIN_GRID['along'] / (ACROSS[1] - ACROSS[0])))
sheet = np.vstack([np.stack([RUN, EDGE - drop], 1)[::stride] for drop in SKIN_GRID['drops']])
strands = np.repeat(np.arange(len(SKIN_GRID['drops'])), len(RUN[::stride]))
bend, crisp = SHELL_EDGE['radius'], HOLE_EDGE['radius']
field = shifted(outline, -bend)
openings = [shifted(hatch, crisp) for hatch in hatches]
strands[~inside(sheet, field) | np.any([inside(sheet, opening) for opening in openings], 0)] = -1
shell = [panel(field, openings, sheet[strands >= 0], 0, strands[strands >= 0])]
shell.append(rim(outline, rounded([(-bend, 0, 0), (0, 0, bend), (0, SHELL_EDGE['deep'], 0)], False, arc=.3), 1))
shell += [rim(hatch, rounded([(-crisp, 0, 0), (0, 0, crisp), (0, HOLE_EDGE['deep'], 0)], False, arc=.4), -1) for hatch in hatches]

lipped = skin(outline[0]) - facing(outline[0]) * bend
arched = (outline[2] >= 1) & (outline[2] <= len(under) * 2)
brink = lipped[arched]
span = TUNNEL['front'] - brink[:, 2]
start, knee, stop = (np.stack([ahead, high], -1) for ahead, high in ((span * 0, brink[:, 1]), (span * 0 + TUNNEL['knee'][0], np.minimum(brink[:, 1], TUNNEL['knee'][1])), (span, span * 0 + TUNNEL['floor'])))
enter, leave = knee + (start - knee) * TUNNEL['soft'], knee + (stop - knee) * TUNNEL['reach']
bow = np.linspace(0, 1, TUNNEL['rows'])[:, None, None]
line = np.concatenate([start[None], enter * (1 - bow) ** 2 + knee * 2 * bow * (1 - bow) + leave * bow ** 2, (leave + (stop - leave) * bow)[1:]])
squeeze = 1 + (TUNNEL['narrow'] - 1) * ease(line[..., 0] / span / TUNNEL['tuck'])
roof = np.stack([brink[:, 0] * squeeze, line[..., 1], brink[:, 2] + line[..., 0]], -1)
trays = [draped(roof, np.array([0, -1., 0]))]
trays += both(draped(np.stack([roof[:, -1], roof[:, -1] + (0, TRAY_WALL['side'], 0)]), np.array([1., 0, 0])))
trays.append(draped(np.stack([roof[-1], roof[-1] + (0, TRAY_WALL['front'], 0)]), np.array([0, 0, -1.])))
legged = (outline[2] >= len(under) * 2) & (outline[2] <= len(under) * 2 + 2)
hem = lipped[legged]
step = np.linspace(0, 1, UNDERLEG['rows'])[:, None]
outer = ease((hem[:, 0] - SHELL_TIP[0]) / (SHELL_LEG[0] - SHELL_TIP[0]))
depth = hem[:, 2] + (UNDERLEG['back'] - hem[:, 2]) * step
wall = [np.interp(depth, roof[:, -1, 2], roof[:, -1, axis]) for axis in range(2)]
valance = np.stack([wall[0] + (hem[:, 0] - wall[0]) * outer - UNDERLEG['inset'] * step * outer, wall[1] + (hem[:, 1] - wall[1]) * ease(outer * UNDERLEG['level']) + UNDERLEG['lift'] * step * outer, depth], -1)
shell += both(draped(valance, np.array([1., -1., 0])))
add('TailFrame', bumper, *shell)


order = np.argsort(brink[:, 0])


def lip_at(x: np.ndarray | float, axis: int) -> np.ndarray:
    return np.interp(x, brink[order, 0], brink[order, axis])


def trail_at(x: np.ndarray | float) -> np.ndarray:
    middle, end = SPLITTER['sink']
    return np.interp(x, ACROSS, BACK) + middle + (end - middle) * (np.abs(x) / SPLITTER['half']) ** 4


def chord_at(x: float, z: float) -> float:
    start, (back, front) = float(trail_at(x)), SPLITTER['high']
    return back + (front - back) * (z - start) / (SPLITTER['front'] - start)


def splitter() -> Mesh:
    spots, ways, _ = rounded(SPLITTER_EDGE, True, SPLITTER['pitch'], .5)
    turn, straight = np.linspace(pi / 2, 0, SPLITTER['cap']), SPLITTER['half'] - SPLITTER['end']
    turns = np.concatenate([-turn, np.zeros(SPLITTER['steps'] - 2), turn[::-1]])
    sides = np.concatenate([-straight - SPLITTER['end'] * np.sin(turn), np.linspace(-straight, straight, SPLITTER['steps'])[1:-1], straight + SPLITTER['end'] * np.sin(turn[::-1])])
    start = trail_at(sides)[:, None]
    stretch, fall = (SPLITTER['front'] - start) / SPLITTER['chord'], (SPLITTER['high'][1] - SPLITTER['high'][0]) / SPLITTER['chord']
    along, thick = spots[None, :, 0] * stretch, np.cos(turns)[:, None]
    narrow = 1 + (TUNNEL['narrow'] + SPLITTER['snug'] - 1) * ease(along / (TUNNEL['front'] - start) / TUNNEL['tuck'])
    points = np.stack([sides[:, None] * narrow, SPLITTER['high'][0] + fall * spots[None, :, 0] + spots[None, :, 1] * thick, start + along], -1)
    lean = np.broadcast_to(np.sin(turns)[:, None], along.shape)
    return lofted(points, np.stack([lean, ways[None, :, 1] * thick, (ways[None, :, 0] - fall * ways[None, :, 1]) / stretch * thick], -1), True)


def rib(x: float, lean: float) -> Mesh:
    soft, top, lip = RIB['soft'], float(lip_at(x, 1)), float(lip_at(x, 2))
    toe, front = lip + RIB['toe'], RIB['front']
    corners = [(toe, chord_at(x, toe), 0), (front, chord_at(x, front), 0), (front, chord_at(x, front) + RIB['rise'], soft), (lip + RIB['tuck'][0], top + RIB['tuck'][1], soft), (lip + RIB['shoulder'][0], top + RIB['shoulder'][1], RIB['shoulder'][2])]
    side = rounded(corners, True)
    foot = min(corner[1] for corner in corners)

    def placed(spots: np.ndarray, share: float) -> np.ndarray:
        half = RIB['foot'] + (RIB['root'] - RIB['foot']) * np.clip((spots[:, 1] - foot) / (top - foot), 0, 1)
        return np.stack([x + lean * (top - spots[:, 1]) + half * share, spots[:, 1], spots[:, 0]], 1)

    points, normals = [], []
    for angle in np.linspace(-pi / 2, pi / 2, RIB['rings'] * 2 + 1):
        spots = shifted(side, -RIB['edge'] * (1 - cos(angle)))
        points.append(placed(spots, sin(angle)))
        normals.append(np.stack([np.full(len(spots), sin(angle) / RIB['root']), side[1][:, 1] * cos(angle) / RIB['edge'], side[1][:, 0] * cos(angle) / RIB['edge']], 1))
    core = shifted(side, -RIB['edge'])
    spots, triangles = fill(core, [], grid(core, RIB['grid']))
    flats = [faced(placed(spots, way), np.tile([way, way * lean, 0.], (len(spots), 1)), triangles) for way in (-1., 1.)]
    return joined([lofted(np.array(points), np.array(normals), True), *flats])


trays.append(splitter())
for x, lean in RIBS:
    trays += both(rib(x, lean))
add('Diffuser', undertray, *trays)

socket = (shifted(hatches[0], -HOUSING_GAP), *hatches[0][1:])
add('TipHousing', forged, rim(socket, rounded(HOUSING_RIM, False, arc=.35), -1))
voids = []
for hatch, deep in ((shifted(socket, -HOUSING_WALL['inset']), HOUSING_WALL['deep']), *((shifted(vent, 0), VENT_BOX['deep']) for vent in hatches[1:])):
    voids.append(panel(hatch, [], grid(hatch, SKIN_GRID['along']), deep))
louvres = []
for level in VENT_BOX['slats']:
    inner, outer = (np.array(on(VENT[a])[:2]) * (1 - level) + np.array(on(VENT[b])[:2]) * level for a, b in ((0, 3), (1, 2)))
    past = unit(outer - inner) * VENT_BOX['reach']
    spots = np.linspace(inner - past, outer + past, VENT_BOX['steps'])
    louvres += both(swept([Vector(point) for point in skin(spots) - facing(spots) * VENT_BOX['sink']], VENT_SLAT, angle=.9))


def pipe(radius: float, wall: float, bead: float, start: float, back: float, long: float) -> tuple[np.ndarray, np.ndarray]:
    middle, neck = radius - wall / 2 + bead * TIP['crown'], start - bead * TIP['neck']
    inner = [((d, radius - wall), (0, -1)) for d in np.linspace(-back, neck, 5)]
    roll = [((start - bead + bead * sin(a), middle + bead * cos(a)), (sin(a), cos(a))) for a in np.linspace(*np.radians(TIP['roll'][:2]), TIP['roll'][2])]
    outer = [((d, radius), (0, 1)) for d in np.linspace(neck, -long, TIP['steps'])]
    rows = [*inner, *roll, *outer]
    return np.array([row[0] for row in rows]), np.array([row[1] for row in rows], float)


rings, tints = [], []
for x, y in TIPS:
    centre = (x, y, TIP['end'])
    points, ways = pipe(TIP['tube'], TIP['wall'], TIP['bead'], 0, TIP['shade'], TIP['long'])
    stops = np.array([stop for stop, _ in TIP_HEAT])
    heat = np.stack([np.interp(points[:, 0], stops, [colour[i] for _, colour in TIP_HEAT]) for i in range(3)], 1)
    sooted = (points[:, 1] < TIP['tube'] - TIP['wall'] / 2) & (points[:, 0] < -TIP['bead'] / 2)
    heat[sooted] *= np.interp(-points[sooted, 0], *np.array(TIP_SOOT).T)[:, None]
    tube = spun(points, ways, centre, TIP['sides'])
    points, ways = pipe(SLEEVE['radius'], SLEEVE['wall'], SLEEVE['wall'] / 2, SLEEVE['start'], TIP['deep'], TIP['deep'])
    sleeve = spun(points, ways, centre, TIP['sides'])
    collar = rounded([(-TIP['long'] + COLLAR['deep'], TIP['tube'] - TIP['wall'], 0), (-TIP['long'] + COLLAR['deep'], COLLAR['radius'], COLLAR['edge']), (-TIP['long'], COLLAR['radius'], 0)], False, arc=.35)
    flange = spun(collar[0], collar[1], centre, TIP['sides'])
    for ring, tint in ((tube, np.repeat(heat, TIP['sides'], 0)), (sleeve, np.full((len(sleeve[0]), 3), SLEEVE['shade'] * TIP_HEAT[0][1][0])), (flange, np.full((len(flange[0]), 3), TIP_HEAT[1][1][0]))):
        for copy in both(ring):
            rings.append(copy)
            tints.append(tint)
    inner = TIP['tube'] - TIP['wall'] - .0002
    bore = np.array([(-TIP['shade'] + .001, inner), (-TIP['deep'] * .5, inner), (-TIP['deep'], inner)])
    cap = np.array([(-TIP['deep'] + .001, inner), (-TIP['deep'] + .001, 0)])
    voids += both(spun(bore, np.tile([0., -1.], (3, 1)), centre, TIP['sides'])) + both(spun(cap, np.tile([1., 0.], (2, 1)), centre, TIP['sides']))
tint = np.vstack(tints)
model.part('TailPipes', metal, *joined(rings), np.hstack([tint, np.ones((len(tint), 1))]))
add('TipVoids', grime, *voids)
for name, side in (('ExhaustL', -1), ('ExhaustR', 1)):
    outlet = next(node for node in doc['nodes'] if node['name'] == name)
    outlet['translation'] = [side * TIPS[0][0], TIPS[0][1], TIP['end']]

_, wing = donor('Coachwork.020')
blade = model.read(wing['attributes']['POSITION'])
blade = blade[blade[:, 2] < -1.75]
crest = []
for x in np.linspace(-LIP['half'], LIP['half'], LIP['steps']):
    near = blade[np.abs(blade[:, 0] - x) < .06]
    top = near[near[:, 1] > near[:, 1].max() - .012]
    crest.append((x, float(np.interp(x, *map(np.array, zip(*sorted((p[0], p[1]) for p in top))))), float(top[:, 2].min())))
ridge = np.array(crest)
for column in (1, 2):
    ridge[:, column] = np.polyval(np.polyfit(ridge[:, 0], ridge[:, column], 6), ridge[:, 0])
lip = []
for x, y, z in ridge:
    fade = min(1, (LIP['end'] - abs(x)) / LIP['fade'])
    lip.append((x, y, z, fade * fade * (3 - 2 * fade)))
rail: list[Point] = []
for x, y, z, grow in lip:
    rise, back, thick = LIP['rise'] * grow, LIP['back'] * grow, LIP['thick']
    rail += [(x, y - .006, z + .05), (x, y + rise * .30, z + .012), (x, y + rise, z - back), (x, y + rise - thick, z - back - .003), (x, y - .010, z + .002)]
rows = 5
model.part('TailLip', bumper, *shaped(rail, [(i * rows + k, i * rows + (k + 1) % rows, (i + 1) * rows + (k + 1) % rows, (i + 1) * rows + k) for i in range(len(lip) - 1) for k in range(rows)], angle=.5))

slats = []
for row in SLATS['rows']:
    line = [Vector((x, row - SLAT_CURVE['drop'] * max(0, abs(x) - SLAT_CURVE['bend']) / SLAT_CURVE['over'], SLAT_CURVE['bow'] * x * x - SLAT_CURVE['reach'])) for x in np.linspace(-SLATS['half'], SLATS['half'], SLAT_CURVE['steps'])]
    slats.append(swept(line, [(.004, -SLATS['thick'] / 2), (.004, SLATS['thick'] / 2 - .002), (0, SLATS['thick'] / 2), (-SLATS['deep'], SLATS['thick'] / 2 + .004), (-SLATS['deep'], -SLATS['thick'] / 2 + .004)], angle=.5))
add('TailBlades', slat, *slats, *louvres)
add('GrilleHood', gloss, box(*GRILLE_TOP))
bar = [(x, float(np.interp(x, *BAR_RISE)), float(np.interp(x, *BAR_REACH))) for x in np.linspace(*BAR_ENDS)]
path = [Vector((x, y, z - CORE['lift'])) for x, y, z in bar]
leg = [Vector(p) for p in LEG]
cores = both(swept(path, oval(CORE['deep'], CORE['tall']))) + both(swept(leg, oval(CORE['deep'], CORE['tall'])))
model.part('TailCores', core, *joined(cores))

hide = donor('Coachwork.004')[1]
behind = BVHTree.FromPolygons([Vector(p) for p in model.read(hide['attributes']['POSITION'])], [tuple(t) for t in triangles_of(hide).tolist()])
sealed: list[Point] = []
for x in np.linspace(-BACKING['half'], BACKING['half'], BACKING['steps']):
    for y in BACKING['rows']:
        hits = [found.z for nudge in BACKING_NUDGES if (found := behind.ray_cast(Vector((x + nudge, y, -2.4)), Vector((0, 0, 1)))[0])]
        sealed.append((float(x), y, min(max(hits), -1.6) + BACKING['depth']))
deep = len(BACKING['rows'])
add('TailVoids', soot, shaped(sealed, [(i * deep + k, i * deep + k + 1, (i + 1) * deep + k + 1, (i + 1) * deep + k) for i in range(BACKING['steps'] - 1) for k in range(deep - 1)], angle=1.2))

letters = lettering(BADGE['text'], BADGE['size'], BADGE['depth'])
panel = donor('TailPanel')[1]
tree = BVHTree.FromPolygons([Vector(p) for p in model.read(panel['attributes']['POSITION'])], [tuple(t) for t in triangles_of(panel).tolist()])
high = []
for x in np.linspace(-THIRD['half'], THIRD['half'], THIRD['steps']):
    under = [found.z for nudge in BADGE_NUDGES if (found := tree.ray_cast(Vector((float(x) + nudge, THIRD['y'] - THIRD['below'], -2.4)), Vector((0, 0, 1)))[0])]
    high.append(Vector((float(x), THIRD['y'], min(under) - THIRD['deep'] / 2)))
third = swept(high, [(-THIRD['deep'], -THIRD['tall']), (THIRD['deep'], -THIRD['tall']), (THIRD['deep'], THIRD['tall']), (-THIRD['deep'], THIRD['tall'])], angle=.5)
add('BrakeLights', red, third)
sheet = []
for x, y, z in letters[0]:
    hit = next((found for nudge in BADGE_NUDGES if (found := tree.ray_cast(Vector((nudge - x, BADGE['y'] + y, -2.4)), Vector((0, 0, 1)))[0])), None)
    sheet.append((-x, BADGE['y'] + y, (hit.z if hit else -2.0) - .0022 - (BADGE['depth'] + z)))
model.part('TailBadge', badge, np.array(sheet), letters[1] * np.array([-1, 1, -1]), letters[2])
flush()

solids: list[tuple[np.ndarray, np.ndarray]] = []
clear = {model.material(name) for name in ('Glass', 'EngineGlass', 'Optic')}
for _, primitive in model.shown():
    if primitive['material'] not in clear:
        solids.append((model.read(primitive['attributes']['POSITION']), triangles_of(primitive)))
for wheel in [node for node in doc['nodes'] if node['name'] in ('WheelFL', 'WheelFR', 'WheelRL', 'WheelRR')]:
    x, y, z = wheel['translation']
    drum = lathe([(-.15, 0), (-.15, y * .98), (.15, y * .98), (.15, 0)], (0, 0, 0), 40)
    turned = np.stack([drum[0][:, 2], drum[0][:, 1], drum[0][:, 0]], 1)
    solids.append((turned + np.array([x, y, z]), drum[2]))
wide, long = SHADE['ground']
solids.append((np.array([[-wide, 0, -long], [wide, 0, -long], [wide, 0, long], [-wide, 0, long]]), np.array([[0, 1, 2], [0, 2, 3]])))
cloud, stack, offset = [], [], 0
for point, triangle in solids:
    cloud.append(point)
    stack.append(triangle + offset)
    offset += len(point)
world = BVHTree.FromPolygons([Vector(p) for p in np.vstack(cloud)], [tuple(t) for t in np.vstack(stack).tolist()])
golden = pi * (3 - 5 ** .5)
fan = [(((i + .5) / SHADE['rays']) ** .5, i * golden) for i in range(SHADE['rays'])]
seen: dict[tuple[float, ...], int] = {}


def exposure(point: np.ndarray, normal: np.ndarray) -> int:
    key = (*np.round(point, 4), *np.round(normal, 1))
    if key in seen:
        return seen[key]
    way = Vector(normal).normalized()
    side = way.cross(Vector((0, 1, 0)) if abs(way.y) < .9 else Vector((1, 0, 0))).normalized()
    other = way.cross(side)
    start = Vector(point) + way * SHADE['lift']
    open_share = 0.
    for radius, turn in fan:
        ray = side * (radius * cos(turn)) + other * (radius * sin(turn)) + way * (1 - radius * radius) ** .5
        gap = world.ray_cast(start, ray, SHADE['reach'])[3]
        open_share += 1 if gap is None else min(1, gap / SHADE['reach']) ** 1.6
    seen[key] = round(255 * max(SHADE['floor'], open_share / SHADE['rays']))
    return seen[key]


for _, primitive in model.shown():
    attributes = primitive['attributes']
    point, normal = model.read(attributes['POSITION']), model.read(attributes['NORMAL'])
    if primitive['material'] in clear or point[:, 2].min() > 0:
        continue
    used = np.zeros(len(point), bool)
    used[triangles_of(primitive).reshape(-1)] = True
    shade = np.array([exposure(p, n) if on else 255 for p, n, on in zip(point, normal, used)], np.uint8)
    attributes['_AO'] = model.append(shade, 'SCALAR', 34962, True)
print('shaded', len(seen), flush=True)
model.save(TARGET)
print('saved', TARGET.stat().st_size, flush=True)
