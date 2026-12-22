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
from mathutils.kdtree import KDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
from tail_glb import Model, compact, islands, smooth

TARGET = Path(__file__).resolve().parents[1] / 'public/models/strada.glb'
Point = tuple[float, float, float]
Mesh = tuple[np.ndarray, np.ndarray, np.ndarray]

CREASE = cos(radians(38))
MEND_REACH = .0006
REAR_BAND = ((0, .76, -2.04), (.50, .89, -1.8))
WING_BASE = ((0, .835, -2.04), (.85, .93, -1.77))
LAMP_PODS = ((.42, .70, -2.0), (.94, .86, -1.7))
OLD_PIPES = ((.60, .30, -2.0), (.90, .53, -1.70))
ENGINE_LID = ((0, .82, -1.86), (.35, .94, -1.2))
TAIL_FRAME = ((0, .24, -2.12), (1.04, .545, -1.7))
OLD_DIFFUSER = ((0, .12, -2.02), (1.0, .285, -1.7))
GRILLE_FRAME = ((0, .57, -2.03), (.95, .775, -1.7))
SHROUD = ((.40, .80, -2.06), (.765, .905, -1.80))
BACKING_NUDGES = (0, .006, -.006, .012, -.012, .03, -.03)
BACKING = dict(half=.70, rows=(.55, .58, .62, .65), depth=.016, steps=61)
TWIN = dict(gap=.0016, align=.94)
SHADE = dict(rays=40, reach=.42, lift=.002, floor=.06, ground=(1.02, 2.2))
TIPS = [(.706, .36, .070, -2.070), (.846, .36, .060, -2.014)]
TIP_WALL = [(-.24, -.010), (-.06, -.002), (-.02, 0), (-.007, .0025), (-.002, .0015), (0, -.002), (0, -.008), (-.003, -.012), (-.012, -.0135), (-.05, -.0145)]
TIP_HEAT = [(-.24, (.16, .15, .15)), (-.105, (.20, .24, .32)), (-.070, (.30, .40, .52)), (-.034, (.70, .47, .22)), (-.014, (.88, .72, .47)), (-.004, (.90, .86, .79)), (0, (.92, .90, .86))]
TIP_BORE = [(-.03, -.0142), (-.17, -.018), (-.17, -.055)]
TIP_CORE = dict(depth=-.055, share=.56, wall=.007)
FIN = [(-1.90, .190), (-1.94, .290), (-2.045, .305), (-2.110, .286), (-2.134, .206), (-2.122, .176), (-1.92, .172)]
FIN_SPOTS = [-.36, -.15, .15, .36]
FIN_WIDTH = .017
RAMP = [(-1.30, .150), (-1.90, .165), (-1.935, .185), (-1.985, .310)]
RAMP_HALF = .57
BLADE = [(-1.90, .183), (-2.090, .185), (-2.128, .197), (-2.131, .211), (-2.085, .201), (-1.90, .197)]
CHEEK = [(-1.62, .170), (-1.80, .300), (-2.05, .312), (-2.116, .286), (-2.144, .208), (-2.128, .166), (-1.66, .160)]
PLATE = dict(y=.409, z=-2.055, wide=.36, tall=.092)
GRILLE_TOP = ((0, .766, -1.862), 1.02, .075, .012, .002)
RECESS = dict(wide=.50, tall=.128, deep=.012)
LAMPS = dict(x=.115, y=.468, z=-2.066, wide=.05)
SLAT_CURVE = dict(reach=1.984, bow=.245, bend=.40, drop=.008, over=.26, steps=25)
SLATS = dict(rows=(.697, .7235, .750), half=.66, thick=.0105, deep=.030)
RAIN = dict(y=.250, z=-2.095, wide=.13, tall=.042)
CASE = dict(top=.084, foot=.062, half=.034)
HOOK = dict(x=-.50, y=.515, z=-2.10, radius=.026, wire=.0065)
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


def shroud() -> None:
    _, primitive = donor('Coachwork.004')
    points, normals, tris = model.read(primitive['attributes']['POSITION']), model.read(primitive['attributes']['NORMAL']), triangles_of(primitive)
    corner = points[tris]
    corner[:, :, 0] = np.abs(corner[:, :, 0])
    inside = ((corner >= SHROUD[0]) & (corner <= SHROUD[1])).all((1, 2))
    add('TailShell', model.material('Shell'), compact(points, normals, tris[inside]))
    model.carve(primitive, tris[~inside])
    print('brow', int(inside.sum()), flush=True)


def carve_donor() -> None:
    kinds = finishes()
    gloss, housing, carbon = kinds['gloss'], kinds['housing'], model.material('Accent')
    model.hide({'Graphite', 'PanelGap', 'RL  610', 'S T R A D A'})
    for name in ('Coachwork.004', 'Coachwork.005', 'Coachwork.025', 'Coachwork.026', 'HoodSkin'):
        _, primitive = donor(name)
        attributes = primitive['attributes']
        model.overwrite(attributes['NORMAL'], smooth(model.read(attributes['POSITION']), model.read(attributes['NORMAL']), triangles_of(primitive), CREASE))
    mend()
    lone = twins()
    split('Coachwork.005', [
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
        ('TailFrame', carbon, TAIL_FRAME),
        ('OldDiffuser', None, OLD_DIFFUSER),
        ('TailShell', gloss, GRILLE_FRAME),
    ])
    shroud()
    flush()
    model.repack()


if not model.carved:
    carve_donor()
    model.remember()
slat = model.finish('Slat', 'Graphite', (.17, .178, .19), .5, .36, .6)
metal = model.finish('TipMetal', 'Titanium', (1, 1, 1), .95, .24, 0)
plate = model.finish('Plate', 'Caliper', (.82, .82, .78), .05, .42, .35)
lamp = model.finish('PlateLamp', 'Caliper', (.34, .316, .272), 0, .4, 0, 1)
core = model.finish('TailCore', 'Taillight', (1, .03, .012), 0, .3, .6, 1)
badge = model.finish('Badge', 'Titanium', (.74, .75, .77), .9, .26, 0)
gloss, carbon, soot, red, anodised = (model.material(name) for name in ('Shell', 'Accent', 'PanelGap', 'BrakeLens', 'Caliper'))

tips, bores = [], []
for x, y, radius, end in TIPS:
    wall = lathe([(d, radius + step) for d, step in TIP_WALL], (x, y, end))
    sleeve = radius * TIP_CORE['share']
    depth, thick = TIP_CORE['depth'], TIP_CORE['wall']
    inner = lathe([(depth - .12, sleeve), (depth - .004, sleeve), (depth, sleeve - .002), (depth, sleeve - thick), (depth - .006, sleeve - thick - .002)], (x, y, end))
    for ring in both(joined([wall, inner])):
        tips.append(ring)
    for ring in both(lathe([(d, radius + step) for d, step in TIP_BORE], (x, y, end))):
        bores.append(ring)
points, normals, tris = joined(tips)
ends = np.where(np.abs(points[:, 0]) > sum(tip[0] for tip in TIPS) / 2, TIPS[1][3], TIPS[0][3])
distance = np.minimum(ends - points[:, 2], 0)
stops = np.array([stop for stop, _ in TIP_HEAT])
heat = np.stack([np.interp(distance, stops, np.array([colour[i] for _, colour in TIP_HEAT])) for i in range(3)] + [np.ones(len(points))], 1)
model.part('TailPipes', metal, points, normals, tris, heat)

fins = [slab(FIN, spot - FIN_WIDTH / 2, spot + FIN_WIDTH / 2, 0, .003) for spot in FIN_SPOTS]
half = RAMP_HALF
fins.append(slab(BLADE, -half, half, 0, .0015))
fins += both(slab(CHEEK, half - FIN_WIDTH, half + FIN_WIDTH * .3, 0, .003))
carbons: list[Mesh] = []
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
carbons.append(shaped(rail, [(i * rows + k, i * rows + (k + 1) % rows, (i + 1) * rows + (k + 1) % rows, (i + 1) * rows + k) for i in range(len(lip) - 1) for k in range(rows)], angle=.5))
model.part('TailLip', carbon, *joined(carbons))
add('TailBlades', slat, *fins)

slats = []
for row in SLATS['rows']:
    line = [Vector((x, row - SLAT_CURVE['drop'] * max(0, abs(x) - SLAT_CURVE['bend']) / SLAT_CURVE['over'], SLAT_CURVE['bow'] * x * x - SLAT_CURVE['reach'])) for x in np.linspace(-SLATS['half'], SLATS['half'], SLAT_CURVE['steps'])]
    slats.append(swept(line, [(.004, -SLATS['thick'] / 2), (.004, SLATS['thick'] / 2 - .002), (0, SLATS['thick'] / 2), (-SLATS['deep'], SLATS['thick'] / 2 + .004), (-SLATS['deep'], -SLATS['thick'] / 2 + .004)], angle=.5))
add('TailBlades', slat, *slats)
add('TailVoids', soot, shaped([(side * half, y, z) for z, y in RAMP for side in (-1, 1)], [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(len(RAMP) - 1)]))

recess = [box((0, PLATE['y'], PLATE['z'] + .012), RECESS['wide'], RECESS['tall'], RECESS['deep'], .004)]
recess.append(box(*GRILLE_TOP))
recess += both(box((LAMPS['x'], LAMPS['y'] + .006, LAMPS['z'] + .006), LAMPS['wide'] + .024, .020, .03, .004))
add('PlateRecess', gloss, *recess)
model.part('LicencePlate', plate, *box((0, PLATE['y'], PLATE['z']), PLATE['wide'], PLATE['tall'], .006, .0022))
model.part('PlateLamps', lamp, *joined(both(box((LAMPS['x'], LAMPS['y'] - .005, LAMPS['z'] - .004), LAMPS['wide'], .008, .014, .002))))

bar = [(x, float(np.interp(x, *BAR_RISE)), float(np.interp(x, *BAR_REACH))) for x in np.linspace(*BAR_ENDS)]
path = [Vector((x, y, z - CORE['lift'])) for x, y, z in bar]
leg = [Vector(p) for p in LEG]
cores = both(swept(path, oval(CORE['deep'], CORE['tall']))) + both(swept(leg, oval(CORE['deep'], CORE['tall'])))
model.part('TailCores', core, *joined(cores))

lenses = [slab([(-RAIN['wide'] / 2, RAIN['y'] + RAIN['tall'] / 2), (RAIN['wide'] / 2, RAIN['y'] + RAIN['tall'] / 2), (RAIN['wide'] * .34, RAIN['y'] - RAIN['tall'] / 2), (-RAIN['wide'] * .34, RAIN['y'] - RAIN['tall'] / 2)], RAIN['z'] - .008, RAIN['z'] + .012, 2, .003)]
add('BrakeLights', red, *lenses)
case = slab([(-CASE['top'], RAIN['y'] + CASE['half']), (CASE['top'], RAIN['y'] + CASE['half']), (CASE['foot'], RAIN['y'] - CASE['half']), (-CASE['foot'], RAIN['y'] - CASE['half'])], RAIN['z'] + .004, RAIN['z'] + .06, 2, .004)
add('PlateRecess', gloss, case)

ring = [Vector((HOOK['x'] + cos(2 * pi * i / 28) * HOOK['radius'], HOOK['y'] + sin(2 * pi * i / 28) * HOOK['radius'], HOOK['z'] - .030)) for i in range(28)]
hoop: list[Vector] = []
for i, here in enumerate(ring):
    way = (here - Vector((HOOK['x'], HOOK['y'], HOOK['z'] - .030))).normalized()
    hoop.extend(here + way * a * 1.15 + Vector((0, 0, 1)) * b for a, b in oval(HOOK['wire'], HOOK['wire'] * .8))
torus = shaped(hoop, [(i * 10 + k, i * 10 + (k + 1) % 10, ((i + 1) % 28) * 10 + (k + 1) % 10, ((i + 1) % 28) * 10 + k) for i in range(28) for k in range(10)], angle=1.2)
shank = lathe([(-.08, .009), (.012, .009), (.018, .006), (.018, 0)], (HOOK['x'], HOOK['y'] - HOOK['radius'] * .2, HOOK['z']), 16)
model.part('TowHook', anodised, *joined([torus, shank]))

skin = donor('Coachwork.004')[1]
bumper = BVHTree.FromPolygons([Vector(p) for p in model.read(skin['attributes']['POSITION'])], [tuple(t) for t in triangles_of(skin).tolist()])
sealed: list[Point] = []
for x in np.linspace(-BACKING['half'], BACKING['half'], BACKING['steps']):
    for y in BACKING['rows']:
        hits = [found.z for nudge in BACKING_NUDGES if (found := bumper.ray_cast(Vector((x + nudge, y, -2.4)), Vector((0, 0, 1)))[0])]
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
add('TailVoids', soot, *bores)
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
