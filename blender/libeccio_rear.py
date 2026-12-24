from __future__ import annotations
from dataclasses import replace
import numpy as np
from libeccio_form import body, cast, deck, gradient, roof, tail
from libeccio_kernel import Array, Mesh, chains, clip, frame, lathe, moved, plate, quads, ramp, shaped, spaced, swept, unit
from libeccio_skin import KEEL, SUNK, TIPS, TUNNEL, banded, edged, face, outline, shifted, stadium, trued, within

PANEL = .044
LAMPS = [((.738, .778), 1.0), ((.508, .784), .735)]
LEAN = .45
BEZEL = [(-.100, .0985), (-.0125, .0985), (-.0086, .0962), (-.0082, .0918), (-.0135, .0876)]
PETALS = dict(rows=[(-.0128, .0893), (-.030, .0812), (-.052, .0726), (-.076, .0648)], count=22, fold=.0034, steps=4)
RING = [(-.082, .0668), (-.0695, .0638), (-.0660, .0560), (-.0695, .0482), (-.082, .0452)]
SLEEVE = [(-.082, .0452), (-.055, .0438), (-.0508, .0420), (-.0545, .0396), (-.088, .0340)]
CORE = [(-.088, .0340), (-.0815, .0290), (-.0780, .0190), (-.0765, .0090), (-.0760, 0)]
COVER = [(-.0112, .0892), (-.0078, .0640), (-.0060, .0340), (-.0055, 0)]
GRILLE = dict(half=.374, middle=.788, tall=.050, corner=.022, deep=.040, rows=(.7535, .7765, .7995, .8225))
SLAT = [(0, -.0008), (.0012, .0022), (.014, .0040), (.034, .0024), (.042, 0), (.034, -.0020), (.014, -.0030), (.0012, -.0026)]
THIRD = dict(y=.917, half=.185)
LIP = [(-.052, .0008), (-.030, .0040), (-.006, .0125), (.0085, .0205), (.0118, .0210), (.0130, .0188), (.0095, .0080), (.0050, -.0060), (.0015, -.0150), (-.0040, -.0175), (-.0200, -.0060)]
LIP_END = .800
LOUVRES = dict(count=5, front=-1.020, pitch=.118, half=.500, taper=.034, bow=.10, tilt=.05)
LOUVRE = [(0, .0060), (.004, .0095), (.050, .0115), (.090, .0105), (.094, .0085), (.090, .0068), (.050, .0070), (.006, .0040)]
TIP = dict(apart=.0680, proud=.024, way=(.03, .015, -1), steps=34)
TIP_PARTS = (
    ('Tail pipes', 'TipMetal', [(-.150, .0505), (-.0320, .0518)]),
    ('Tail pipe tint', 'TipTint', [(-.0320, .0518), (-.0080, .0566)]),
    ('Tail pipe rims', 'TipMetal', [(-.0080, .0566), (-.0032, .0560), (-.0002, .0525), (-.0002, .0480), (-.0032, .0445), (-.0080, .0436)]),
    ('Tail pipe tint', 'TipTint', [(-.0080, .0436), (-.0360, .0408)]),
    ('Tail pipe liners', 'TipMetal', [(-.0360, .0408), (-.0338, .0390), (-.0360, .0372)]),
    ('Tail pipe bores', 'Soot', [(-.0366, .0400), (-.0368, .0372), (-.1120, .0352), (-.1120, 0)]),
)
HOUSING = [(-.0095, -.0005), (-.0090, .0036), (-.0050, .0058), (.0005, .0056), (.0034, .0030), (.0040, -.0040), (.0050, -.106)]
RAMP = dict(front=-1.46, back=-2.150, low=.120, high=.346, bend=1.45, half=.412, narrow=.86)
FIN = [(-1.56, .116, 0), (-1.60, .098, .01), (-2.08, .098, .03), (-2.176, .170, .05), (-2.196, .300, .03), (-2.168, .350, 0), (-1.90, .280, 0)]
KEEL_FIN = [(-1.56, .116, 0), (-1.60, .098, .01), (-2.08, .098, .03), (-2.168, .160, .04), (-2.172, .214, .02), (-2.08, .226, .02), (-1.86, .220, 0)]
WALL = [(-1.47, .122, 0), (-1.52, .098, .01), (-2.08, .098, .03), (-2.166, .165, .04), (-2.178, .300, .03), (-2.158, .345, 0), (-1.95, .268, .3), (-1.70, .170, .3)]
FINS, SILL = (0, .140, .280), -1.702
RAIN = dict(y=.418, half=.052, tall=.030, round=.008, proud=.004, deep=.040, edge=.012, bar=.0055, rows=(-.0165, 0, .0165))


def onto(x: Array, y: Array) -> tuple[Array, Array]:
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    points = np.stack([x, y, tail(np.abs(x), y)], -1).reshape(-1, 3)
    for _ in range(8):
        points[:, 2] -= np.clip(body(points) / np.maximum(gradient(body, points)[:, 2], .15), -.03, .03)
    return points, -unit(gradient(body, points))


def folded(points: Array, turn: Array) -> Array:
    share = turn * PETALS['count'] / 2 / np.pi % 1
    return points * (1 + (PETALS['fold'] * (share - .5) / np.linalg.norm(points[:, :2], axis=1))[:, None] * np.array([1, 1, 0]))


def lamp(at: tuple[float, float], size: float) -> tuple[list[Mesh], Array, Array]:
    (point,), (normal,) = onto(*at)
    axis = unit(normal * LEAN + np.array([0, .03, -1]) * (1 - LEAN))
    turn, steps = frame(axis), PETALS['count'] * PETALS['steps']
    parts = [lathe('Lamp barrel', 'Slat', BEZEL, 48), lathe('Lamp petals', 'Petal', PETALS['rows'], steps, .30, folded), lathe('Lamp ring', 'TailCore', RING, 44, 1.2), lathe('Lamp sleeve', 'Petal', SLEEVE, 40), lathe('Lamp core', 'BrakeLens', CORE, 32, .9), lathe('Lamp cover', 'Optic', COVER, 40, .9)]
    return [moved(replace(part, points=part.points * size, uv=part.uv), turn, point) for part in parts], point, axis


def squared(x: Array, y: Array) -> Array:
    a, b = np.abs(x) - GRILLE['half'] + GRILLE['corner'], np.abs(y - GRILLE['middle']) - GRILLE['tall'] + GRILLE['corner']
    return GRILLE['corner'] - np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - np.minimum(np.maximum(a, b), 0)


def mask(hole: Mesh) -> list[Mesh]:
    out, panel = [], hole
    for at, size in LAMPS:
        parts, point, axis = lamp(at, size)
        out += parts
        around = lambda part, point=point, axis=axis, size=size: np.linalg.norm(np.cross(part.points + unit(gradient(body, part.points)) * PANEL - point, axis), axis=1) - .094 * size
        panel = trued(panel, around, lambda x, y, z: z < -1.75)
        panel, _ = clip(panel, around(panel))
    panel = trued(panel, lambda part: squared(*face(part).T), lambda x, y, z: z < -1.9)
    vent, _ = clip(panel, squared(*face(panel).T))
    panel, rim = clip(panel, -squared(*face(panel).T))
    out += [shifted(panel, PANEL, 'Shell', 'Mask panel'), shifted(vent, PANEL + GRILLE['deep'], 'PanelGap', 'Grille floor'), *edged('Grille walls', [(GRILLE['deep'], 'Shell')], rim, .003, sunk=PANEL)]
    x = np.linspace(0, GRILLE['half'] - .0045, 8)
    for y in GRILLE['rows']:
        points, normals = onto(x, y)
        out.append(swept('Grille slats', 'Slat', points - normals * (PANEL + .003), np.array([0, -.30, .954]), np.array([0, .954, .30]), SLAT, .8))
    return out


def third() -> list[Mesh]:
    x = np.linspace(0, THIRD['half'], 9)
    points, normals = onto(x, THIRD['y'])
    up = np.array([0, 1., 0])
    grown = points.copy()
    grown[-1, 0] += .006
    return [swept('Third lamp housing', 'LampHousing', grown, normals, up, [(-.006, -.0105), (.0012, -.0100), (.0022, -.0088), (.0022, .0088), (.0012, .0100), (-.006, .0105)], .5), swept('Third lamp', 'BrakeLens', points, normals, up, [(-.002, -.0058), (.0040, -.0050), (.0056, -.0020), (.0056, .0020), (.0040, .0050), (-.002, .0058)], .7)]


def edge_of_tail(x: Array) -> tuple[Array, Array]:
    y = np.full_like(x, .93)
    for _ in range(40):
        y = .5 * y + .5 * deck(x, tail(x, y))
    sharp = np.stack([x, y, tail(x, y)], 1)
    way = np.gradient(sharp, axis=0)
    out = unit(np.stack([-way[:, 2], np.zeros(len(x)), way[:, 0]], 1))
    out = np.where(out[:, 2:] > 0, -out, out)
    slant = unit(out + np.array([0, .8, 0]))
    points, _ = cast(sharp + slant * .06, -slant, .20)
    return points, out


def lip() -> list[Mesh]:
    x = np.concatenate([np.linspace(0, .56, 19), np.linspace(.56, LIP_END, 13)[1:]])
    path, out = edge_of_tail(x)
    size = 1 - .80 * ramp(LIP_END - .16, LIP_END, x)
    return [swept('Tail lip', 'Accent', path - (1 - size)[:, None] * .004 * np.array([0, 1., 0]), out, np.array([0, 1., 0]), LIP, .5, scale=size)]


def louvres() -> list[Mesh]:
    out = []
    for k in range(LOUVRES['count']):
        z = LOUVRES['front'] - k * LOUVRES['pitch']
        half = LOUVRES['half'] - k * LOUVRES['taper']
        x = np.linspace(0, half, 11)
        z = z + LOUVRES['bow'] * x ** 2
        points = np.stack([x, roof(x, z), z], 1)
        out.append(swept('Rear louvres', 'Shell', points, np.array([0, -LOUVRES['tilt'], -(1 - LOUVRES['tilt'] ** 2) ** .5]), np.array([0, (1 - LOUVRES['tilt'] ** 2) ** .5, -LOUVRES['tilt']]), LOUVRE, .7))
    z = np.linspace(LOUVRES['front'] + .010, LOUVRES['front'] - LOUVRES['count'] * LOUVRES['pitch'] + .02, 14)
    for share in (.50, .97):
        x = (LOUVRES['half'] - LOUVRES['taper'] * (LOUVRES['front'] - z) / LOUVRES['pitch']) * share
        points = np.stack([x, roof(x, z) + .004, z], 1)
        out.append(swept('Louvre rails', 'Shell', points, np.array([1., 0, 0]), np.array([0, 1., 0]), [(-.004, -.006), (.004, -.006), (.004, .010), (-.004, .010)], .5))
    return out


def exhausts() -> list[Mesh]:
    out = []
    for side in (-1, 1):
        (point,), _ = onto(TIPS['middle'][0] + side * TIP['apart'], TIPS['middle'][1])
        turn = frame(TIP['way'])
        out += [moved(lathe(name, material, rows, TIP['steps'], .9), turn, point - np.array([0, 0, TIP['proud']])) for name, material, rows in TIP_PARTS]
    return out


def apron(shell: Mesh) -> list[Mesh]:
    x, y = face(shell).T
    shell, rim = clip(shell, np.where(shell.points[:, 2] < -1.9, stadium(x, y), .5))
    out = banded('Pipe housing', 'TipHousing', rim, HOUSING, SUNK['apron'], cap='Soot', dive=np.array([0, 0, 1.]))
    x, y = face(shell).T
    shell, tunnel = clip(shell, np.where(shell.points[:, 2] < -1.9, -within(face(shell), outline(TUNNEL)), .5))
    out += [clip(edge, edge.points[:, 1] - KEEL)[0] for edge in edged('Tunnel edge', [(.050, 'Undertray')], tunnel, .004, np.array([0, 0, 1.]), sunk=SUNK['apron'])]
    shell, foot = clip(shell, shell.points[:, 1] - KEEL)
    out += edged('Apron foot', [(.020, 'Undertray')], foot, .004, sunk=SUNK['apron'])
    out.append(shifted(shell, SUNK['apron'], 'Bumper', 'Apron'))
    return out + exhausts() + outer_diffuser(max(chains(foot), key=len))


def outer_diffuser(foot: Array) -> list[Mesh]:
    foot = spaced(foot if foot[0, 0] < foot[-1, 0] else foot[::-1], count=26)
    inward = unit(np.array([.70, KEEL, -1.75]) - foot)
    behind = foot + inward * (SUNK['apron'] + .012) + np.array([0, .003, 0])
    ahead = spaced(np.array([[.352, .120, RAMP['front']], [.620, .120, RAMP['front']], [.620, .120, SILL], [behind[-1, 0], .120, SILL]]), count=26)
    share = np.linspace(0, 1, 9)
    points = np.stack([ahead + (behind - ahead) * [t, ramp(.30, 1, t), t] for t in share]).reshape(-1, 3)
    return [shaped('Outer diffuser', 'Undertray', points, quads(9, 26), .8)]


def climb(z: Array) -> Array:
    share = np.clip((RAMP['front'] - z) / (RAMP['front'] - RAMP['back']), 0, 1)
    return RAMP['low'] + (RAMP['high'] - RAMP['low']) * share ** RAMP['bend']


def tunnel(z: Array) -> Array:
    return RAMP['half'] * (RAMP['narrow'] + (1 - RAMP['narrow']) * ramp(RAMP['front'], RAMP['back'], z))


def slanted(y: Array, z: Array) -> Array:
    return tunnel(z) + (climb(z) - y) * .205


def diffuser() -> list[Mesh]:
    z = np.linspace(RAMP['front'], RAMP['back'], 16)
    points = np.stack([np.outer(tunnel(z), np.linspace(0, 1, 8)), np.repeat(climb(z)[:, None], 8, 1), np.repeat(z[:, None], 8, 1)], -1).reshape(-1, 3)
    out = [shaped('Tunnel roof', 'Undertray', points, quads(16, 8), .8)]
    for at in FINS:
        out.append(plate('Diffuser fins', 'Undertray', outline(FIN if at else KEEL_FIN, 5), .0065, .0016, lambda row, level, at=at: np.stack([np.full(len(row), at + level), row[:, 1], row[:, 0]], 1)))
    out.append(plate('Tunnel walls', 'Undertray', outline(WALL, 5), .0070, .0016, lambda row, level: np.stack([slanted(row[:, 1], row[:, 0]) + level, row[:, 1], row[:, 0]], 1)))
    fence = outline([(-1.80, .128, 0), (-1.84, .104, .01), (-2.08, .104, .03), (-2.150, .172, .03), (-2.140, .200, .01), (-1.95, .150, 0)], 5)
    out.append(plate('Diffuser fences', 'Undertray', fence, .0065, .0016, lambda row, level: np.stack([.690 + level + (row[:, 0] + 2.0) * -.05, row[:, 1], row[:, 0]], 1)))
    return out


def rain_light() -> list[Mesh]:
    half, tall = RAIN['half'], RAIN['tall']
    points, _ = onto(np.zeros(3), RAIN['y'] + tall * np.array([-1, 0, 1]))
    at = np.array([0, RAIN['y'], points[:, 2].min() + SUNK['apron'] - RAIN['proud']])
    flat = lambda row, level, rise=0.: np.column_stack([row[:, 0], row[:, 1] + rise, np.full(len(row), level)]) + at
    out = [plate('Rain light housing', 'LampHousing', oblong(half, tall, RAIN['round'], 5), RAIN['deep'], .003, lambda row, level: flat(row, level + RAIN['deep'] / 2))]
    bar = oblong(half - RAIN['edge'], RAIN['bar'], .002, 3)
    return out + [plate('Rain light', 'BrakeLens', bar, .008, .0015, lambda row, level, rise=rise: flat(row, level, rise)) for rise in RAIN['rows']]


def oblong(half: float, tall: float, corner: float, steps: int) -> Array:
    return outline([(-half, -tall, corner), (half, -tall, corner), (half, tall, corner), (-half, tall, corner)], steps)


def outlet(hole: Mesh) -> list[Mesh]:
    out = [shifted(hole, .044, 'PanelGap', 'Outlet floor')]
    for share in (.22, .5, .78):
        y = .398 + share * .178
        z = np.linspace(-1.832 - .02 * share, -1.950 + .03 * share, 7)
        points = np.stack([np.full(7, .99), np.full(7, y), z], 1)
        for _ in range(6):
            points[:, 0] -= np.clip(body(points) / np.minimum(gradient(body, points)[:, 0], -.2), -.03, .03)
        out.append(swept('Outlet slats', 'Slat', points, np.array([-.94, -.34, 0]), np.array([-.34, .94, 0]), [(.006, -.0012), (.0075, .0016), (.018, .0026), (.036, .0010), (.036, -.0010), (.018, -.0022)], .8))
    return out


def rear(skin: dict[str, list[Mesh]]) -> tuple[list[Mesh], list[Mesh]]:
    half, whole = [], []
    for hole in skin.pop('mask'):
        half += mask(hole)
    for shell in skin.pop('apron'):
        half += apron(shell)
    for hole in skin.pop('outlet'):
        half += outlet(hole)
    parts = diffuser()
    middle = [part for part in parts if part.name == 'Diffuser fins' and abs(part.points[:, 0].mean()) < .01]
    half += [part for part in parts if part is not middle[0]] + third() + lip() + louvres()
    return half, whole + middle + rain_light()
