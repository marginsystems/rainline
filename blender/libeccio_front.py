from __future__ import annotations
import numpy as np
from libeccio_form import cast
from libeccio_kernel import Array, Mesh, frame, lathe, moved, plate, spaced, swept, unit
from libeccio_skin import INTAKE, MOUTH, SCOOP, outline, shifted

BLADE = [(0, -.0012), (.0014, .0024), (.014, .0040), (.034, .0024), (.042, 0), (.034, -.0022), (.014, -.0032), (.0014, -.0030)]
MOUTH_ROWS = (.232, .276, .320, .364)
INTAKE_ROWS = (.285, .330, .375)
SPLITTER = [(-.17, -.0040), (.026, -.0040), (.0345, -.0010), (.0360, .0024), (.0330, .0050), (.018, .0068), (-.17, .0068)]
LENSES = ((.668, .598), (.752, .621))


def crossing(loop: Array, level: float) -> tuple[float, float]:
    a, b = loop, np.roll(loop, -1, 0)
    hit = (a[:, 1] > level) != (b[:, 1] > level)
    x = a[hit, 0] + (level - a[hit, 1]) / (b[hit, 1] - a[hit, 1]) * (b[hit, 0] - a[hit, 0])
    return float(x.min()), float(x.max())


def ahead(x: Array, y: Array | float) -> tuple[Array, Array]:
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
    return cast(np.stack([x, y, np.full(len(x), 2.62)], 1), np.array([[0, 0, -1.]]), 1.2)


def blades(name: str, loop: Array, rows: tuple[float, ...], sunk: float) -> list[Mesh]:
    out = []
    for y in rows:
        low, high = crossing(loop, y)
        x = np.linspace(max(low, 0), high, 10 if low < 0 else 5)
        points, normals = ahead(x, y)
        out.append(swept(name, 'Shell', points - normals * sunk, np.array([0, .16, -.987]), np.array([0, .987, .16]), BLADE, .8))
    return out


def splitter() -> list[Mesh]:
    turn = np.radians(np.linspace(0, 74, 40))
    way = np.stack([np.sin(turn), np.zeros(40), np.cos(turn)], 1)
    points, _ = cast(np.tile([0, .150, 1.30], (40, 1)), way, 1.5)
    line = spaced(points[points[:, 2] > 1.755], .03)
    along = unit(np.gradient(line, axis=0))
    out = np.stack([-along[:, 2], np.zeros(len(line)), along[:, 0]], 1)
    out = np.where((out * (line - [0, .150, 1.30])).sum(1, keepdims=True) < 0, -out, out)
    line = line * [1, 0, 1] + [0, .118, 0]
    parts = [swept('Splitter', 'Accent', line, out, np.array([0, 1., 0]), SPLITTER, .5)]
    fence = outline([(1.80, .112, 0), (2.02, .112, .01), (2.05, .165, .02), (1.96, .215, .03), (1.80, .235, .02)], 5)
    foot = line[np.argmin(np.abs(line[:, 2] - 1.95))][0]
    parts.append(plate('Splitter fences', 'Accent', fence, .006, .0015, lambda row, level: np.stack([foot + .022 + level - (row[:, 0] - 1.95) * .42, row[:, 1], row[:, 0]], 1)))
    return parts


def headlamp(hole: Mesh) -> list[Mesh]:
    out = [shifted(hole, .052, 'LampHousing', 'Headlamp floor'), shifted(hole, .0015, 'Optic', 'Headlamp cover')]
    x = np.linspace(.575, .872, 16)
    y = np.interp(x, [.548, .80, .893], [.588, .655, .672]) - .0135
    points, normals = ahead(x, y)
    out.append(swept('Headlamp bar', 'Headlight', points - normals * .017, normals, np.array([0, 1., 0]), [(-.006, -.0036), (.002, -.0036), (.0036, -.0014), (.0036, .0014), (.002, .0036), (-.006, .0036)], .7))
    points, normals = ahead(np.array([at[0] for at in LENSES]), np.array([at[1] for at in LENSES]))
    for point, normal in zip(points, normals):
        turn = frame(unit(normal * .25 + np.array([0, 0, 1]) * .75))
        for part in (lathe('Headlamp rings', 'Chrome', [(-.044, .0175), (-.026, .0175), (-.0245, .0165), (-.0255, .0145), (-.034, .0138)], 28), lathe('Headlamp lenses', 'Headlight', [(-.034, .0138), (-.0285, .0110), (-.0262, .0060), (-.0255, 0)], 24, .9)):
            out.append(moved(part, turn, point))
    return out


def scoop(hole: Mesh) -> list[Mesh]:
    out = [shifted(hole, .034, 'PanelGap', 'Bonnet vent floor')]
    for share in (.12, .34, .56, .78):
        z = 1.285 - share * .29
        low, high = crossing(outline(SCOOP), z)
        points, normals = cast(np.stack([np.linspace(low, high, 5), np.full(5, 1.3), np.full(5, z)], 1), np.array([[0, -1., 0]]), .8)
        out.append(swept('Bonnet vent slats', 'Shell', points - normals * .003, np.array([0, -.38, .925]), np.array([0, .925, .38]), [(-.014, -.0010), (-.004, .0016), (.022, .0016), (.034, 0), (.022, -.0014), (-.004, -.0014)], .8))
    return out


def front(skin: dict[str, list[Mesh]]) -> list[Mesh]:
    out = splitter()
    for hole in skin.pop('mouth'):
        out += [shifted(hole, .066, 'PanelGap', 'Mouth floor'), *blades('Mouth blades', outline(MOUTH), MOUTH_ROWS, .012)]
    for hole in skin.pop('intake'):
        out += [shifted(hole, .066, 'PanelGap', 'Intake floor'), *blades('Intake blades', outline(INTAKE), INTAKE_ROWS, .012)]
    for hole in skin.pop('eye'):
        out += headlamp(hole)
    for hole in skin.pop('scoop'):
        out += scoop(hole)
    return out
