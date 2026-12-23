from __future__ import annotations
import numpy as np
import ponente_kit as kit
import ponente_shape as shape
from ponente_rear import WAIST, Piece, seam_at

DONOR = dict(front=-1.6785, rear=1.144)
ROOF_LINE = dict(at=-.405, bow=.10, gap=.004)
SPLIT_GAP = .003
SKIN = {
    'FC_049_silver_0': 'Paint', 'FC_049.014_silver_0': 'Paint', 'FC_049.012_silver_0': 'Paint', 'FC_049.013_silver_0': 'Graphite', 'FC_049.001_glass_0': 'Graphite',
    'FC_049.015_glass_0': 'Glass', 'FC_049.016_plastic_smooth_0': 'Trim', 'FC_049.011_plastic_smooth_0': 'Trim', 'FC_049.003_turnlights_0': 'LampHousing',
    'Cube.001_chrome_0': 'LampHousing', 'FC_049.004_silver_0': 'Accent', 'FC_049.005_plastic_smooth_0': 'Undertray', 'FC_049.006_silver_0': 'Accent',
    'FC_049.007_plastic_smooth_0': 'Undertray', 'blocker_blocker_0': 'PanelGap', 'blocker.001_blocker_0': 'PanelGap',
}
WAISTED = ('FC_049_silver_0', 'FC_049.014_silver_0', 'FC_049.012_silver_0')
CUT = ('FC_049.013_silver_0', 'FC_049.001_glass_0')
FLOOR_END = .56
OLD_SIDE = dict(below=.874, inset=.012)
SCOOP = dict(part='FC_049.004_silver_0', corners=((-.752, .352), (-.690, .386), (-.590, .366), (-.485, .306), (-.470, .270), (-.520, .232), (-.620, .206), (-.735, .214)), soft=.016, sink=.026, void=.085, cell=.034, bar=.0046, deep=.011)
STRIPS = {'FC_049.003_turnlights_0': .30, 'Cube.001_chrome_0': -.55}
BLADE = dict(tall=.0058, thick=.004, proud=.0012, end=.012)
EYES = dict(at=(-.800, -.732, -.664), drop=.0285, back=.012, way=(-.28, -.96, 0), wide=.066, tall=.027, deep=.050, bowl=.0112, core=.0048, sink=.0100)
CABIN = dict(front=-.985, back=.66, belt=.752, floor=.30, half=.795, foot=.62)


def moved(mesh: kit.Mesh) -> kit.Mesh:
    points, normals, triangles = mesh
    stretch = 2 * shape.HUB / (DONOR['rear'] - DONOR['front'])
    middle = (DONOR['rear'] + DONOR['front']) / 2
    return np.stack([points[:, 0], (points[:, 1] - middle) * stretch, points[:, 2]], 1), kit.unit(normals / np.array([1, stretch, 1])), triangles


def donor(parts: list[tuple[str, str, kit.Mesh]]) -> dict[str, kit.Mesh]:
    return {name: moved(mesh) for name, _, mesh in parts if name in SKIN}


def edged(name: str, material: str, mesh: kit.Mesh, field: np.ndarray, deep: float = .012, radius: float = .003) -> list[Piece]:
    kept, loops = kit.trimmed(mesh, field)
    return [(name, material, kept), *((name + 'Edge', material, kit.rim(edge, radius, deep, 2, 3, tongue=material == 'Paint')) for loop in loops for edge in kit.unfolded(loop))]


def front(parts: dict[str, kit.Mesh]) -> list[Piece]:
    pieces: list[Piece] = []
    for name, mesh in parts.items():
        material = SKIN[name]
        x, y, z = mesh[0].T
        if name in WAISTED:
            waist = z - np.interp(y, WAIST[:, 0], WAIST[:, 1])
            pieces += edged('FrontSkin', material, mesh, -waist)
            pieces += edged('FrontSill', 'Accent', mesh, waist + SPLIT_GAP)
        elif name in CUT:
            field = y - shape.cut_at(z)
            if name == 'FC_049.001_glass_0':
                line = y - ROOF_LINE['at'] - ROOF_LINE['bow'] * (x / .6) ** 2
                pieces += edged('Screen', 'Glass', mesh, line)
                pieces += edged('RoofSkin', 'Graphite', mesh, np.maximum(field, ROOF_LINE['gap'] - line))
            else:
                old = np.minimum(OLD_SIDE['below'] - z, y - seam_at(z) + OLD_SIDE['inset'])
                pieces += edged('CabinFrame', material, mesh, np.maximum(field, old))
        elif name.startswith('blocker'):
            inside = np.minimum(z - CABIN['belt'] + .05, y - CABIN['front'] + .06)
            pieces.append(('Well', material, kit.trimmed(mesh, np.maximum(y - FLOOR_END, inside))[0]))
        elif name == 'FC_049.007_plastic_smooth_0':
            pieces.append(('Sole', material, kit.trimmed(mesh, y - FLOOR_END - .02)[0]))
        elif name == SCOOP['part']:
            pieces += scoops(mesh)
        elif name == 'FC_049.016_plastic_smooth_0':
            pieces.append(('Pillar', material, kit.trimmed(mesh, np.minimum(OLD_SIDE['below'] - z, y - seam_at(z) + OLD_SIDE['inset']))[0]))
        else:
            pieces.append(('Front', material, mesh))
    return [*pieces, *headlamps(parts)]


def scoops(mesh: kit.Mesh) -> list[Piece]:
    points = mesh[0]
    ring = np.array(SCOOP['corners'])

    depth = kit.pierced(mesh, (0, 2, 1), -1, np.min)

    def field(x: np.ndarray, z: np.ndarray) -> np.ndarray:
        return kit.outline_field(-np.abs(x), z, ring) - SCOOP['soft']

    pieces = edged('Scoop', 'Accent', mesh, -field(points[:, 0], points[:, 2]), .022, .0035)
    keep = lambda x, z: float(field(np.array([x]), np.array([z]))[0]) < .004
    area = (ring[:, 0].min() - .02, ring[:, 0].max() + .02, ring[:, 1].min() - .02, ring[:, 1].max() + .02)
    half = kit.honeycomb(keep, lambda x, z: depth(x, z) + SCOOP['sink'], area, SCOOP['cell'], SCOOP['bar'], SCOOP['deep'], -1)
    x, z = np.meshgrid(np.linspace(area[0], area[1], 9), np.linspace(area[2], area[3], 7))
    known = np.array([depth(p, q) for p, q in zip(x.ravel(), z.ravel())]).reshape(x.shape)
    void = np.stack([x, np.where(np.isnan(known), np.nanmean(known), known) + SCOOP['void'], z], -1)
    pieces += [('ScoopMesh', 'Mesh', part) for part in kit.both(half)]
    return [*pieces, *(('ScoopVoid', 'PanelGap', part) for part in kit.both(kit.draped(void, (0, -1, 0))))]


def strip_line(mesh: kit.Mesh, start: float) -> np.ndarray:
    points = mesh[0][mesh[0][:, 0] < 0]
    out = kit.unit(np.array([-.62, -.78, 0]))
    spots = []
    for low in np.arange(points[:, 0].min(), points[:, 0].max(), .030):
        near = points[(points[:, 0] >= low - .002) & (points[:, 0] < low + .032)]
        if len(near) < 8:
            continue
        face = near[near @ out > (near @ out).max() - .010]
        spots.append((face[:, 0].mean(), face[:, 1].mean(), (near[:, 2].min() + near[:, 2].max()) / 2))
    line = np.array(spots)
    line = np.vstack([line[0] + (line[0] - line[1]) * start, line, line[-1] + (line[-1] - line[-2]) * .30])
    return kit.smoothed(kit.spline(np.arange(len(line)), line, np.linspace(0, len(line) - 1, 22)), False, 3)


def headlamps(parts: dict[str, kit.Mesh]) -> list[Piece]:
    pieces: list[Piece] = []
    lines = [strip_line(parts[name], start) for name, start in STRIPS.items()]
    for line in lines:
        way = kit.unit(np.gradient(line, axis=0))
        out = kit.unit(np.stack([way[:, 1], -way[:, 0], np.zeros(len(line))], 1))
        out = out * np.sign(out @ np.array([-.6, -.8, 0]))[:, None]
        run = np.linspace(0, 1, len(line))
        thin = np.sqrt(np.clip(np.minimum(run, 1 - run) / BLADE['end'], .15, 1))
        path = line + out * (BLADE['proud'] + .002)
        pieces.append(('LightBlade', 'Headlight', kit.swept(path, kit.rounded_box(BLADE['thick'], BLADE['tall'], .0014, 2), (0, 0, 1), np.stack([np.ones(len(line)), thin], 1))))
    lower = lines[1][np.argsort(lines[1][:, 0])]
    way = kit.unit(np.array(EYES['way']))
    x = np.linspace(EYES['at'][0] - .040, EYES['at'][-1] + .040, 9)
    rail = np.stack([x, np.interp(x, lower[:, 0], lower[:, 1]), np.interp(x, lower[:, 0], lower[:, 2]) - EYES['drop']], 1) - way * (EYES['back'] + .010)
    pieces.append(('EyeRail', 'LampHousing', kit.swept(rail, kit.rounded_box(.014, EYES['tall'] * 1.12, .005, 2), (0, 0, 1))))
    for x in EYES['at']:
        spot = np.array([x, np.interp(x, lower[:, 0], lower[:, 1]), np.interp(x, lower[:, 0], lower[:, 2]) - EYES['drop']]) - way * EYES['back']
        body = kit.swept(np.linspace(spot - way * EYES['deep'], spot, 3), kit.rounded_box(EYES['wide'], EYES['tall'], .006, 3), (0, 0, 1))
        r, core, sink = EYES['bowl'], EYES['core'], EYES['sink']
        ring = kit.spun([(.0002, r + .0022), (.0014, r + .0016), (.0014, r + .0004), (.0002, r)], spot, way, 28, .6)
        bowl = kit.spun([(.0004, r), (-sink * .35, r * .93), (-sink * .75, r * .70), (-sink, core)], spot + way * .0006, way, 28, .9)
        lamp = kit.spun([(.0009, r * .62), (.0021, r * .36), (.0025, 0)], spot, way, 24, .9)
        pieces += [('EyeBody', 'LampHousing', body), ('EyeRing', 'Chrome', ring), ('EyeBowl', 'Chrome', bowl), ('EyeLamp', 'Headlight', lamp)]
    return [(name, material, part) for name, material, mesh in pieces for part in kit.both(mesh)]


def cameras() -> list[Piece]:
    foot, tip = np.array([.835, -.640, .772]), np.array([1.018, -.585, .812])
    share = np.linspace(0, 1, 12)[:, None]
    path = foot + (tip - foot) * share + np.array([0, 0, .014]) * np.sin(share * np.pi)
    arm = kit.swept(path, kit.oval(.5, .5, 14), (0, 0, 1), np.stack([np.linspace(.072, .046, 12), np.linspace(.017, .012, 12)], 1))
    run = np.linspace(0, 1, 13)
    pod_path = np.stack([np.full(13, 1.030), -.668 + .150 * run, .814 + .004 * run], 1)
    grow = np.sin(np.clip(run * 1.05 + .06, 0, 1) * np.pi * .62) ** .6
    pod = kit.swept(pod_path, kit.oval(.5, .5, 18), (0, 0, 1), np.stack([.062 * grow, .040 * grow], 1))
    eye = kit.spun([(.0008, .0), (.0008, .0105)], (1.030, -.517, .818), (0, 1, 0), 18)
    return [(name, material, part) for name, material, mesh in (('CameraArm', 'Accent', arm), ('CameraPod', 'Accent', pod), ('CameraEye', 'Glass', eye)) for part in kit.both(mesh)]


def cabin() -> list[Piece]:
    c = CABIN
    side = np.concatenate([np.linspace(0, .5, 5), [.75, 1.]])
    ring_x, ring_z = [], []
    for share in side:
        ring_x.append(c['half'] - (c['half'] - c['foot']) * share ** 2)
        ring_z.append(c['belt'] + (c['floor'] - c['belt']) * share)
    wall = np.array([*zip(ring_x, ring_z)])
    section = np.vstack([wall, np.stack([np.linspace(c['foot'], -c['foot'], 9)[1:-1], np.full(7, c['floor'])], 1), wall[::-1] * np.array([-1, 1])])
    rows = np.linspace(c['front'] + .10, c['back'], 7)
    tub = np.stack([np.stack([section[:, 0] * (1 - .10 * np.clip((-.45 - y) / .5, 0, 1)), np.full(len(section), y), section[:, 1]], 1) for y in rows])
    pieces: list[Piece] = [('Tub', 'Trim', kit.draped(tub, lambda p: np.stack([-p[:, 0], p[:, 1] * 0, .62 - p[:, 2]], 1)))]
    across = np.linspace(-1, 1, 21)
    profile = np.array([(c['front'], .748), (-.86, .778), (-.70, .792), (-.58, .788), (-.52, .765), (-.50, .72), (-.50, .55)])
    half = np.array([.62, .70, .76, .775, .78, .78, .78])
    dash = np.stack([np.stack([across * h, y + .10 * across ** 2 * (.8 if i < 1 else .25), z - .010 * across ** 2], 1) for i, (h, (y, z)) in enumerate(zip(half, np.broadcast_to(profile[:, :, None], (*profile.shape, 21))))])
    pieces.append(('Dash', 'Trim', kit.draped(dash, (0, .35, 1))))
    x, z = np.meshgrid(np.linspace(-.78, .78, 9), np.linspace(c['floor'], 1.05, 8))
    bulk = np.stack([x * (1 - .28 * np.clip((z - .75) / .3, 0, 1)), np.full(x.shape, c['back'] - .03) - .10 * np.clip((z - .80) / .3, 0, 1), z], -1)
    pieces.append(('Bulkhead', 'Trim', kit.draped(bulk, (0, -1, 0))))
    return pieces
