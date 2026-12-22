from math import cos, pi, radians, sin
from pathlib import Path
import sys
import bpy
import numpy as np
from mathutils import Matrix, Vector

out = Path(sys.argv[-1])
preview = sys.argv[-2] if sys.argv[-2].endswith('.png') else None
MID, LEFT, RIGHT = .36, -.6, 1.32
WHEEL = {'at': (0, .47, -.315), 'lean': radians(24), 'radius': .182, 'thick': .0165}
DIAL = {'y': .735, 'z': -.243, 'lean': radians(14)}
COLOURS = {
    'LeatherRed': ((.088, .022, .021), .56, 0), 'LeatherDark': ((.016, .014, .013), .62, 0), 'Cream': ((.62, .53, .38), .5, 0), 'Metal': ((.36, .35, .33), .42, 1),
    'Glove': ((.66, .55, .39), .66, 0), 'Sleeve': ((.03, .034, .045), .85, 0), 'Stitch': ((.7, .56, .36), .8, 0), 'Orange': ((.85, .16, .015), .55, 0),
    'Paint': ((.05, .3, .33), .3, 0), 'Rubber': ((.012, .012, .012), .8, 0), 'MirrorGlass': ((.5, .52, .54), .05, 1), 'Liner': ((.3, .27, .22), .95, 0),
    'DialRpm': ((.75, .68, .52), .5, 0), 'DialSpeed': ((.75, .68, .52), .5, 0), 'DialFuel': ((.75, .68, .52), .5, 0), 'Needle': ((.9, .1, .02), .5, 0), 'Radio': ((.02, .02, .02), .3, 0),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
cards = bpy.context.preferences.addons['cycles'].preferences
try:
    cards.compute_device_type = 'METAL'
    cards.get_devices()
    for card in cards.devices:
        card.use = card.type == 'METAL'
    scene.cycles.device = 'GPU'
except TypeError:
    scene.cycles.device = 'CPU'
materials = {}
for name, (colour, rough, metal) in COLOURS.items():
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*colour, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    materials[name] = material


def link(name: str, data: bpy.types.Mesh, material: str) -> bpy.types.Object:
    data.materials.append(materials[material])
    thing = bpy.data.objects.new(name, data)
    scene.collection.objects.link(thing)
    return thing


def mesh(name: str, verts: list, faces: list, material: str, smooth: bool = True) -> bpy.types.Object:
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(v) for v in verts], [], faces)
    data.update()
    data.polygons.foreach_set('use_smooth', [smooth] * len(data.polygons))
    return link(name, data, material)


def apply(thing: bpy.types.Object) -> bpy.types.Object:
    shaped = thing.evaluated_get(bpy.context.evaluated_depsgraph_get())
    data = bpy.data.meshes.new_from_object(shaped)
    thing.modifiers.clear()
    thing.data = data
    return thing


def bevel(thing: bpy.types.Object, width: float, segments: int = 3, soft: int = 0) -> bpy.types.Object:
    edge = thing.modifiers.new('Bevel', 'BEVEL')
    edge.width, edge.segments, edge.limit_method, edge.angle_limit = width, segments, 'ANGLE', radians(30)
    if soft:
        thing.modifiers.new('Soft', 'SUBSURF').levels = soft
    normal = thing.modifiers.new('Normal', 'WEIGHTED_NORMAL')
    normal.keep_sharp = False
    return apply(thing)


def box(name: str, at: tuple, size: tuple, material: str, turn: tuple = (0, 0, 0), width: float = .006) -> bpy.types.Object:
    x, y, z = (value / 2 for value in size)
    verts = [Vector((sx * x, sy * y, sz * z)) for sz in (-1, 1) for sy in (-1, 1) for sx in (-1, 1)]
    spin = Matrix.Rotation(turn[2], 3, 'Z') @ Matrix.Rotation(turn[1], 3, 'Y') @ Matrix.Rotation(turn[0], 3, 'X')
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    return bevel(mesh(name, [spin @ v + Vector(at) for v in verts], faces, material), min(width, min(size) * .45))


def sweep(name: str, path: list, radius: list, material: str, sides: int = 14, closed: bool = False, flat: float = 1) -> bpy.types.Object:
    points = [Vector(p) for p in path]
    verts, faces, count = [], [], len(points)
    up = Vector((0, 0, 1))
    for i, point in enumerate(points):
        ahead = points[(i + 1) % count] if closed or i < count - 1 else point
        behind = points[i - 1] if closed or i > 0 else point
        along = (ahead - behind).normalized()
        side = along.cross(up)
        side = side.normalized() if side.length > .05 else along.cross(Vector((0, 1, 0))).normalized()
        over = side.cross(along).normalized()
        for k in range(sides):
            angle = k / sides * 2 * pi
            verts.append(point + side * cos(angle) * radius[i] + over * sin(angle) * radius[i] * flat)
    for i in range(count if closed else count - 1):
        for k in range(sides):
            a, b, c, d = i * sides + k, i * sides + (k + 1) % sides, ((i + 1) % count) * sides + k, ((i + 1) % count) * sides + (k + 1) % sides
            faces.append((a, b, d, c))
    if not closed:
        faces += [tuple(reversed(range(sides))), tuple((count - 1) * sides + k for k in range(sides))]
    return mesh(name, verts, faces, material)


def loft(name: str, rows: list, material: str, soft: int = 1, thick: float = 0) -> bpy.types.Object:
    width, verts = len(rows[0]), [v for row in rows for v in row]
    faces = [(i * width + k, i * width + k + 1, (i + 1) * width + k + 1, (i + 1) * width + k) for i in range(len(rows) - 1) for k in range(width - 1)]
    thing = mesh(name, verts, faces, material)
    if thick:
        solid = thing.modifiers.new('Solid', 'SOLIDIFY')
        solid.thickness, solid.offset = thick, 0
    if soft:
        thing.modifiers.new('Soft', 'SUBSURF').levels = soft
    return apply(thing)


def disc(name: str, at: Vector, radius: float, frame: Matrix, material: str, sides: int = 48) -> bpy.types.Object:
    verts, faces = [at] + [at + frame @ Vector((cos(k / sides * 2 * pi) * radius, 0, sin(k / sides * 2 * pi) * radius)) for k in range(sides)], [(0, k + 1, (k + 1) % sides + 1) for k in range(sides)]
    thing = mesh(name, verts, faces, material)
    layer = thing.data.uv_layers.new(name='UVMap')
    for loop in thing.data.loops:
        k = loop.vertex_index
        layer.data[loop.index].uv = (.5, .5) if k == 0 else (.5 + .5 * cos((k - 1) / sides * 2 * pi), .5 + .5 * sin((k - 1) / sides * 2 * pi))
    return thing


def ring(name: str, at: Vector, radius: float, thick: float, frame: Matrix, material: str, sides: int = 56, start: float = 0, end: float = 2 * pi) -> bpy.types.Object:
    whole = end - start > 6.28
    count = sides if whole else max(4, int(sides * (end - start) / (2 * pi)))
    path = [at + frame @ Vector((cos(start + (end - start) * k / count) * radius, 0, sin(start + (end - start) * k / count) * radius)) for k in range(count if whole else count + 1)]
    centre, side = at, frame @ Vector((0, 1, 0))
    verts, faces = [], []
    for point in path:
        away = (point - centre).normalized()
        verts += [point + (away * cos(j / 12 * 2 * pi) + side * sin(j / 12 * 2 * pi)) * thick for j in range(12)]
    for i in range(len(path) if whole else len(path) - 1):
        for j in range(12):
            a, b, c, d = i * 12 + j, i * 12 + (j + 1) % 12, (i + 1) % len(path) * 12 + j, (i + 1) % len(path) * 12 + (j + 1) % 12
            faces.append((a, c, d, b))
    return mesh(name, verts, faces, material)


def join(name: str, things: list) -> bpy.types.Object:
    bpy.ops.object.select_all(action='DESELECT')
    for thing in things:
        thing.select_set(True)
    bpy.context.view_layer.objects.active = things[0]
    bpy.ops.object.join()
    things[0].name = name
    return things[0]


def spread(a: float, b: float, count: int) -> list:
    return [a + (b - a) * i / (count - 1) for i in range(count)]


fixed, shell, spinning = [], [], []

crown = [(.52, -.72), (.535, -.52), (.55, -.4), (.53, -.335), (.525, -.3), (.56, -.262), (.66, -.232), (.82, -.212), (1.02, -.205), (1.24, -.222)]
rows = []
for x in spread(LEFT, RIGHT, 49):
    share = min(1, max(0, (.285 - abs(x)) / .035))
    recess = share * share * (3 - 2 * share)
    swell = .022 * cos((x - MID) / (RIGHT - LEFT) * pi) - .03 * max(0, abs(x - MID) - .78)
    rows.append([(x, y + .02 * abs(x - MID) + max(0, .79 - y) * recess * (z > -.37), z + (swell if z > -.36 else 0)) for y, z in crown])
fixed.append(loft('Dash', rows, 'LeatherRed', 1))
for y, z, lift in [(.72, -.222, .004)]:
    fixed.append(sweep('Seam', [(x, y + .02 * abs(x - MID), z + .022 * cos((x - MID) / (RIGHT - LEFT) * pi) - .03 * max(0, abs(x - MID) - .78) + lift) for x in spread(LEFT + .02, RIGHT - .02, 60)], [.0016] * 60, 'Stitch', 6))

cowl = []
for y, wide, high in [(.6, .242, .098), (.62, .25, .106), (.7, .247, .104), (.86, .22, .075)]:
    cowl.append([(cos(angle) * wide, y, -.262 + max(0, sin(angle)) ** .72 * high - (.02 if sin(angle) < .02 else 0)) for angle in spread(pi, 0, 23)])
fixed.append(loft('Cowl', cowl, 'LeatherRed', 1, .014))
fixed.append(sweep('CowlSeam', [(cos(a) * .247, .609, -.261 + max(0, sin(a)) ** .72 * .111) for a in spread(pi * .97, pi * .03, 50)], [.0015] * 50, 'Stitch', 6))
face = Matrix.Rotation(-DIAL['lean'], 3, 'X')
fixed.append(box('Panel', (0, DIAL['y'] + .016, DIAL['z'] - .022), (.37, .012, .135), 'LeatherDark', (-DIAL['lean'], 0, 0), .004))
for name, x, z, radius in [('DialRpm', -.098, 0, .066), ('DialSpeed', .098, 0, .066), ('DialFuel', 0, -.052, .029)]:
    centre = Vector((x, DIAL['y'], DIAL['z'] + z))
    fixed += [disc(name, centre, radius, face, name), ring('Bezel', centre, radius + .002, .0045, face, 'Metal')]
    long = radius * .84
    needle = mesh('Needle' + name[4:], [face @ Vector(v) for v in [(-.0022, -.004, -radius * .2), (.0022, -.004, -radius * .2), (.0009, -.004, long), (-.0009, -.004, long)]], [(0, 1, 2, 3)], 'Needle', False)
    needle.location = centre
    spinning.append(needle)
    fixed.append(disc('Cap', centre + face @ Vector((0, -.0055, 0)), radius * .11, face, 'LeatherDark', 20))


def vent(at: tuple, wide: float, high: float, turn: float = 0) -> None:
    x, y, z = at
    fixed.append(box('VentHole', (x, y + .016, z), (wide, .02, high), 'Rubber', (0, 0, turn), .003))
    for side, size in [((0, high / 2), (wide + .014, .016, .009)), ((0, -high / 2), (wide + .014, .016, .009)), ((wide / 2, 0), (.009, .016, high + .012)), ((-wide / 2, 0), (.009, .016, high + .012))]:
        fixed.append(box('VentFrame', (x + side[0] * cos(turn), y + side[0] * sin(turn), z + side[1]), size, 'Cream', (0, 0, turn), .003))
    for k in range(4):
        fixed.append(box('Slat', (x, y + .004, z + (k - 1.5) * high / 4.4), (wide - .006, .02, .0032), 'LeatherDark', (radians(24), 0, turn), .001))


vent((MID - .075, .528, -.375), .115, .058)
vent((MID + .075, .528, -.375), .115, .058)
vent((RIGHT - .16, .545, -.372), .12, .058, .06)
vent((LEFT + .12, .545, -.372), .1, .058, -.06)
fixed.append(box('Tray', (.86, .545, -.4), (.42, .02, .012), 'Cream', (0, 0, 0), .004))
fixed.append(box('Glovebox', (.86, .535, -.49), (.44, .016, .14), 'LeatherRed', (0, 0, 0), .006))
fixed.append(box('GloveCatch', (.86, .523, -.44), (.05, .012, .016), 'Metal', (0, 0, 0), .003))
fixed.append(box('RadioFace', (MID, .527, -.468), (.25, .018, .074), 'Radio', (0, 0, 0), .003))
for side in (-1, 1):
    fixed.append(sweep('Knob', [(MID + side * .1, .52, -.468), (MID + side * .1, .5, -.468)], [.0145, .0125], 'Cream', 20))
for k in range(5):
    fixed.append(box('Key', (MID - .056 + k * .028, .516, -.488), (.022, .008, .012), 'Cream', (0, 0, 0), .002))
fixed.append(loft('Console', [[(MID - .13, y, z - .12), (MID - .125, y, z - .012), (MID - .09, y, z), (MID + .09, y, z), (MID + .125, y, z - .012), (MID + .13, y, z - .12)] for y, z in [(.56, -.52), (.42, -.545), (.2, -.57), (-.2, -.58)]], 'LeatherDark', 1))
fixed.append(sweep('Lever', [(MID, .3, -.57), (MID - .004, .305, -.47), (MID - .01, .3, -.43)], [.007, .0065, .006], 'Metal', 12))
fixed.append(sweep('LeverKnob', [(MID - .01, .3, z) for z in (-.442, -.436, -.422, -.405, -.394, -.391)], [.008, .019, .025, .023, .012, .002], 'Cream', 20))

for sign, sill in [(-1, LEFT), (1, RIGHT)]:
    rows = []
    for y in spread(-.5, 1.1, 14):
        rows.append([(sill + sign * a, y, z) for a, z in [(-.02, -.9), (-.02, -.62), (-.075, -.6), (-.08, -.52), (-.02, -.49), (.0, -.36), (-.018, -.262), (.015, -.236), (.06, -.232)]])
    fixed.append(loft('Door', rows if sign > 0 else [row[::-1] for row in rows], 'LeatherRed', 1))
    fixed.append(sweep('DoorSeam', [(sill - sign * .016, y, -.25) for y in spread(-.4, 1.05, 30)], [.0015] * 30, 'Stitch', 6))
    foot, head = Vector((sill + sign * .05, 1.16, -.24)), Vector((sill - sign * .115, .4, .262))
    middle = foot.lerp(head, .5) + Vector((sign * .025, .02, .035))
    path = [foot.lerp(middle, t).lerp(middle.lerp(head, t), t) for t in spread(0, 1, 12)]
    shell.append(sweep('Pillar', path, spread(.04, .033, 12), 'Liner', 14, False, .7))
    shell.append(sweep('RoofRail', [head, head + Vector((-sign * .01, -.35, .03)), head + Vector((-sign * .01, -.9, .02))], [.036, .036, .036], 'Liner', 14))
    shell.append(sweep('Gasket', [p + Vector((sign * .03, .035, .012)) for p in path], [.009] * 12, 'Rubber', 8))
    glass = sill + sign * .3
    shell.append(sweep('MirrorArm', [(sill + sign * .05, .86, -.225), (glass - sign * .08, .88, -.15)], [.016, .013], 'Paint', 12))
    shell.append(box('MirrorShell', (glass, .9, -.13), (.18, .07, .105), 'Paint', (0, 0, -sign * .24), .03))
    shell.append(box('MirrorFace', (glass - sign * .008, .862, -.13), (.155, .006, .083), 'MirrorGlass', (0, 0, -sign * .24), .003))

shell.append(loft('Roof', [[(x, y, z + .03 * cos((x - MID) / .9 * 1.4)) for x in spread(LEFT + .11, RIGHT - .11, 11)] for y, z in [(.42, .255), (.34, .29), (.1, .32), (-.6, .32)]], 'Liner', 1, .012))
shell.append(sweep('Header', [(x, .41 + .02 * cos((x - MID) / .9 * 1.4), .25 + .03 * cos((x - MID) / .9 * 1.4)) for x in spread(LEFT + .11, RIGHT - .11, 16)], [.028] * 16, 'Liner', 14, False, .75))
for x in (.02, .76):
    shell.append(box('Visor', (x, .345, .262), (.36, .12, .014), 'Liner', (radians(-8), 0, 0), .007))
shell.append(sweep('MirrorStem', [(MID, .41, .26), (MID, .43, .2)], [.008, .008], 'Rubber', 10))
shell.append(box('MirrorBack', (MID, .43, .163), (.235, .03, .062), 'Rubber', (radians(7), 0, radians(16)), .013))
shell.append(box('MirrorFace', (MID - .0045, .4135, .163), (.218, .004, .048), 'MirrorGlass', (radians(7), 0, radians(16)), .0018))
shell.append(sweep('Scuttle', [(x, 1.235 - .1 * ((x - MID) / .96) ** 2, -.232) for x in spread(LEFT - .03, RIGHT + .03, 24)], [.03] * 24, 'Rubber', 10, False, .4))
for x in (-.28, .48):
    shell.append(sweep('Wiper', [(x, 1.24, -.21), (x + .3, 1.19, -.187), (x + .62, 1.16, -.193)], [.007, .006, .005], 'Rubber', 8))
bonnet = []
for y, drop in [(1.27, 0), (1.5, .012), (1.75, .035), (2.0, .075), (2.2, .13), (2.32, .2)]:
    bonnet.append([(x, y, -.246 - drop + .05 * max(0, 1 - ((abs(x - MID) - .74) / .2) ** 2) - .03 * max(0, 1 - (abs(x - MID) / .42) ** 2) * min(1, (y - 1.27) * 4) - .3 * max(0, abs(x - MID) - .92)) for x in spread(MID - 1.02, MID + 1.02, 25)])
shell.append(loft('Bonnet', [row[::-1] for row in bonnet], 'Paint', 1))

hub = Vector(WHEEL['at'])
tilt = Matrix.Rotation(-WHEEL['lean'], 3, 'X')
flat = Matrix.Identity(3)
origin = Vector((0, 0, 0))
mark = radians(7)
wheel = [ring('Rim', origin, WHEEL['radius'], WHEEL['thick'], flat, 'LeatherDark', 72, pi / 2 + mark, pi / 2 - mark + 2 * pi), ring('Marker', origin, WHEEL['radius'], WHEEL['thick'] * 1.015, flat, 'Orange', 72, pi / 2 - mark, pi / 2 + mark)]
wheel.append(ring('RimSeam', origin, WHEEL['radius'] - WHEEL['thick'] * .96, .0014, flat, 'Stitch', 90))
for angle in (0, pi, pi * 1.5):
    rows = []
    for radius, wide, deep in [(.03, .03, .034), (.07, .022, .032), (.12, .015, .02), (.172, .017, .006)]:
        a, across = Vector((cos(angle), 0, sin(angle))), Vector((-sin(angle), 0, cos(angle)))
        rows.append([a * radius + across * wide * s + Vector((0, deep, 0)) for s in (-1, -.5, 0, .5, 1)])
    spoke = loft('Spoke', rows, 'Metal', 2, .005)
    wheel.append(spoke)
    for radius in (.085, .105, .125):
        a = Vector((cos(angle), 0, sin(angle)))
        wheel.append(disc('SpokeHole', a * radius + Vector((0, .0318 - (radius - .07) * .26 - .0036, 0)), .0068, flat, 'Rubber', 18))
wheel.append(sweep('Boss', [(0, y, 0) for y in (.06, .03, .012, .004, .0025)], [.045, .047, .044, .032, .002], 'LeatherDark', 36))
wheel += [ring('BossRing', Vector((0, .008, 0)), .034, .0022, flat, 'Metal', 40), disc('Badge', Vector((0, .0012, 0)), .017, flat, 'Orange', 30)]


def hand(side: int) -> list:
    angle = radians(18) if side > 0 else radians(162)
    out_way, along = Vector((cos(angle), 0, sin(angle))), Vector((-sin(angle), 0, cos(angle))) * side
    near = Vector((0, -1, 0))
    at = lambda r, n, t: out_way * (WHEEL['radius'] + r) + near * n + along * t
    parts = []

    def limb(points: list, sizes: list) -> None:
        path = [at(*p) for p in points]
        dense, thick = [], []
        for i in range(len(path) - 1):
            for t in spread(0, 1, 15)[:-1]:
                dense.append(path[i].lerp(path[i + 1], t))
                thick.append(sizes[i] + (sizes[i + 1] - sizes[i]) * t)
        for point, size in zip(dense + [path[-1]], thick + [sizes[-1]]):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=8, radius=size, location=point)
            parts.append(bpy.context.active_object)

    for k, (t, reach) in enumerate([(.038, .93), (.0165, 1), (-.0055, .97), (-.026, .86)]):
        limb([(.05, .012, t * .82), (.044, -.008, t), (.024, -.032, t), (-.004, -.034, t * 1.02), (-.0205 * reach, -.029, t * 1.0), (-.0245 * reach, -.0175, t * .98)], [.0145, .0138, .0128, .0122, .0118, .0112])
    limb([(.062, .016, .024), (.066, .018, -.004), (.07, .02, -.03), (.082, .026, -.056)], [.0165, .021, .0225, .0215])
    limb([(.046, .02, .02), (.05, .024, -.008), (.056, .026, -.034)], [.0155, .019, .0205])
    limb([(.058, .034, -.036), (.036, .036, -.012), (.018, .0315, .016), (.004, .0275, .041), (-.004, .025, .053)], [.0185, .0165, .0135, .0118, .0095])
    glove = join('Glove', parts)
    glove.data.materials.clear()
    glove.data.materials.append(materials['Glove'])
    glove.data.remesh_voxel_size = .0018
    bpy.ops.object.select_all(action='DESELECT')
    glove.select_set(True)
    bpy.context.view_layer.objects.active = glove
    bpy.ops.object.voxel_remesh()
    ease = glove.modifiers.new('Ease', 'SMOOTH')
    ease.factor, ease.iterations = .5, 14
    thin = glove.modifiers.new('Thin', 'DECIMATE')
    thin.ratio = .3
    apply(glove)
    glove.data.polygons.foreach_set('use_smooth', [True] * len(glove.data.polygons))
    wrist, elbow = at(.088, .03, -.066), Vector((side * .33, -.3, -.3))
    away = (elbow - wrist).normalized()
    arm = [sweep('Cuff', [wrist + away * d for d in (-.012, 0, .02, .04, .052)], [.027, .0305, .034, .0385, .0395], 'Glove', 26), sweep('CuffStrap', [wrist + away * d for d in (.004, .008, .018, .022)], [.031, .0345, .0355, .034], 'LeatherDark', 26)]
    folds = spread(.03, .42, 40)
    arm.append(sweep('Sleeve', [wrist + away * d for d in folds], [.035 + d * .055 + .0016 * sin(d * 150) * (1 - d) for d in folds], 'Sleeve', 26))
    for t in (.027, .006, -.0155):
        arm.append(sweep('Vein', [at(.072, .03, t - .03), at(.064, .0335, t - .008), at(.056, .026, t)], [.0011] * 3, 'Stitch', 6))
    return [glove, *arm]


wheel += hand(-1) + hand(1)
steering = join('Wheel', wheel)
steering.matrix_world = Matrix.Translation(hub) @ tilt.to_4x4()
bpy.context.view_layer.update()
cabin = join('Cabin', fixed)
shell = join('Shell', shell)

helpers = [box('Back', (MID, -.75, -.3), (2.2, .1, 1.6), 'LeatherDark'), box('Floor', (MID, .1, -.98), (2.2, 2.2, .1), 'LeatherDark'), box('Seat', (0, -.2, -.55), (.5, .25, .8), 'LeatherDark'), box('Lap', (0, .12, -.62), (.42, .6, .16), 'Sleeve')]
scene.world = bpy.data.worlds.new('Sky')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.diffuse_bounces, scene.cycles.use_auto_tile = 96, 4, 3, False
scene.render.bake.target = 'VERTEX_COLORS'
for thing in (cabin, shell, steering):
    layer = thing.data.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
    thing.data.color_attributes.active_color = layer
    if not thing.data.uv_layers:
        thing.data.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT')
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, target='VERTEX_COLORS', use_clear=True)
    values = np.zeros(len(thing.data.vertices) * 4, dtype=np.float32)
    layer.data.foreach_get('color', values)
    light = values.reshape(-1, 4)
    grey = np.clip(light[:, :3].mean(axis=1), 0, 1)
    metal = np.zeros(len(grey), dtype=bool)
    shiny = {i for i, slot in enumerate(thing.material_slots) if slot.material.name in ('Metal', 'MirrorGlass')}
    for polygon in thing.data.polygons:
        if polygon.material_index in shiny:
            metal[list(polygon.vertices)] = True
    print('LIGHT', thing.name, len(grey), len(thing.data.polygons), np.percentile(grey, [5, 25, 50, 75, 95]).round(3), flush=True)
    grey = np.where(metal, .75, .1 + .9 * np.clip(grey * 1.35, 0, 1))
    light[:, :3], light[:, 3] = grey[:, None], 1
    layer.data.foreach_set('color', light.ravel())

if preview:
    camera = bpy.data.objects.new('Eye', bpy.data.cameras.new('Eye'))
    camera.data.angle, camera.data.clip_start = radians(82), .02
    camera.rotation_euler = (radians(83), 0, radians(-6))
    scene.collection.objects.link(camera)
    scene.camera = camera
    sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
    sun.data.energy, sun.data.angle, sun.rotation_euler = 4, .03, (radians(48), radians(-24), 0)
    scene.collection.objects.link(sun)
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.5, .62, .8, 1)
    scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples = 1280, 720, 48
    scene.view_settings.view_transform = 'AgX'
    scene.render.filepath = preview
    bpy.ops.render.render(write_still=True)

for helper in helpers:
    bpy.data.objects.remove(helper, do_unlink=True)
bpy.ops.object.select_all(action='DESELECT')
for thing in [cabin, shell, steering, *spinning]:
    thing.select_set(True)
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True, export_animations=False)
print('SAVED', out, out.stat().st_size)
