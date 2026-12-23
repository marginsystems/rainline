from __future__ import annotations

import json
import math
import pickle
import struct
import sys
import time
from collections.abc import Sequence
from dataclasses import dataclass
from multiprocessing import get_context
from pathlib import Path

import numpy as np
from numpy.typing import NDArray
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from aqueduct_plan import LOOSE_AT, LOOSE_SIZES, LOOSE_STEP, Drop, Field, Ground, Span, build_loose, build_ruin, load_ground, scatter
from aqueduct_stone import SHEET, Facet, Patch, Scan, Sheets, Woven, backing_of, facet_of, flat_facet, pack, patches_of, sheet_place, weave

HERE = Path(__file__).resolve().parent
GROUND = HERE / 'aqueduct_ground.json'
CLEAR_WIDE = 12.9
CLEAR_TALL = 8.0
CLEAR_ZONES: tuple[tuple[float, float, float], ...] = ((-1.5, 4.5, CLEAR_WIDE), (4.5, CLEAR_TALL, 12.42))
FAR_AREA = 0.05
BACKED = 0.12
SUNK = 0.07
DROWNED = 1.4
WORKERS = 4
SKY_DEEP = 0.9
SCAN_PIXELS = 256
SCANS: tuple[tuple[str, float], ...] = (('rock_2', 1.5), ('worn_rock_natural_01', 2.0), ('marble_rock_02', 2.0))
SCAN_SHARES: tuple[float, ...] = (0.5, 0.78, 1.0)
DETAIL = 'rock_2'
DETAIL_METRES = 1.5
DETAIL_PIXELS = 1024
QUALITY = {'stone-colour': 90, 'stone-normal': 92, 'stone-surface': 88, 'detail-colour': 88, 'detail-normal': 90}


@dataclass
class Sheaf:
    place: Field
    way: Field
    uv: Field
    faces: NDArray[np.int64]


@dataclass
class Plot:
    patches: list[Patch]
    facets: list[Facet]
    holes: list[Span]
    density: float


def sheaf_of(pairs: Sequence[tuple[Patch, Facet]]) -> Sheaf:
    places, ways, uvs, faces, base = [], [], [], [], 0
    for patch, facet in pairs:
        x, y = sheet_place(patch, facet.s, facet.t)
        places.append(facet.place)
        ways.append(facet.way)
        uvs.append(np.stack([x, y], -1) / SHEET)
        faces.append(facet.faces + base)
        base += len(facet.s)
    return Sheaf(np.concatenate(places), np.concatenate(ways), np.concatenate(uvs), np.concatenate(faces))


def turning(turn: tuple[float, float, float]) -> Field:
    (cx, sx), (cy, sy), (cz, sz) = ((math.cos(a), math.sin(a)) for a in turn)
    about_x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    about_y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    about_z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return about_z @ about_y @ about_x


def rubble_of(loose: Sequence[Sheaf], drops: Sequence[Drop], ground: Ground) -> Sheaf:
    placed: list[Sheaf] = []
    for drop in drops:
        if drop.place[2] < ground.sea - DROWNED:
            continue
        shape, tall = loose[drop.which], LOOSE_SIZES[drop.which][2]
        turn = turning(drop.turn)
        place = (shape.place - np.array([LOOSE_AT + drop.which * LOOSE_STEP, 0.0, tall * 0.34])) @ turn.T * drop.size
        rest = np.array([drop.place[0], drop.place[1], drop.place[2] - float(place[:, 2].min()) - SUNK])
        placed.append(Sheaf(place + rest, shape.way @ turn.T, shape.uv, shape.faces))
    return joined(placed)


def joined(parts: Sequence[Sheaf]) -> Sheaf:
    starts = np.cumsum([0, *[len(part.place) for part in parts]])
    return Sheaf(np.concatenate([p.place for p in parts]), np.concatenate([p.way for p in parts]), np.concatenate([p.uv for p in parts]), np.concatenate([p.faces + start for p, start in zip(parts, starts)]))


def check_clear(sheaves: dict[str, Sheaf]) -> dict[str, float]:
    found: dict[str, float] = {}
    for name in ('near', 'rubble'):
        place = sheaves[name].place
        for floor, top, wide in CLEAR_ZONES:
            beside = np.abs(place[(place[:, 2] > floor) & (place[:, 2] < top), 0])
            found[f'{name} up to {top}'] = float(beside.min()) if len(beside) > 0 else 99.0
            if found[f'{name} up to {top}'] < wide:
                raise RuntimeError(f'The {name} stands in the road: {found}')
    middle = sheaves['near'].place
    over = middle[(np.abs(middle[:, 0]) < 8.6) & (middle[:, 2] > 0.0)]
    found['clear height over 17 m'] = float(over[:, 2].min())
    if found['clear height over 17 m'] < CLEAR_TALL:
        raise RuntimeError(f'The arch hangs too low: {found}')
    return found


Socket = tuple[float, float, float, str, float]
LEDGE_PLANTS: tuple[tuple[str, float, float, float], ...] = (('grass-a', 0.34, 0.62, 0.3), ('grass-c', 0.4, 0.8, 0.28), ('grass-b', 0.3, 0.56, 0.14), ('rooibos-a', 0.7, 1.25, 0.12), ('lucida-e', 0.35, 0.75, 0.08), ('scrub-b', 0.28, 0.55, 0.08))
JOINT_PLANTS: tuple[tuple[str, float, float, float], ...] = (('lucida-e', 0.42, 0.95, 0.34), ('lucida-d', 0.32, 0.66, 0.2), ('rooibos-b', 0.9, 1.6, 0.16), ('grass-c', 0.36, 0.66, 0.2), ('scrub-b', 0.25, 0.5, 0.1))
LEDGE_SHARE = 0.42
JOINT_SHARE = 0.05
JOINT_KINDS = ('wall', 'upper', 'cornice', 'pillar', 'channel')
BACK_SHARE = 0.55


def picked(rng: np.random.Generator, choices: tuple[tuple[str, float, float, float], ...]) -> tuple[str, float]:
    share = float(rng.uniform(0.0, sum(weight for _, _, _, weight in choices)))
    for name, low, high, weight in choices:
        share -= weight
        if share <= 0.0:
            return name, float(rng.uniform(low, high))
    return choices[0][0], choices[0][1]


def sockets_of(patches: Sequence[Patch], ground: Ground) -> list[Socket]:
    rng = np.random.default_rng(431)
    found: list[Socket] = []
    for patch in patches:
        stone, (long, wide) = patch.stone, patch.size
        if stone.kind == 'loose' or patch.stone.middle[2] < ground.sea + 2.5:
            continue
        quad = stone.side(patch.axis, patch.end)

        def spot(s: float, t: float) -> Field:
            a, b = patch.s[0] + (patch.s[1] - patch.s[0]) * s, patch.t[0] + (patch.t[1] - patch.t[0]) * t
            return (quad[0, 0] * (1 - a) + quad[1, 0] * a) * (1 - b) + (quad[0, 1] * (1 - a) + quad[1, 1] * a) * b

        if patch.out[2] > 0.8 and long * wide > 0.12:
            for _ in range(int(rng.poisson(LEDGE_SHARE * long * wide))):
                place = spot(float(rng.uniform(0.08, 0.92)), float(rng.uniform(0.08, 0.92)))
                name, size = picked(rng, LEDGE_PLANTS)
                found.append((float(place[0]), float(place[1]), float(place[2]) - 0.05, name, size))
        elif patch.out[1] < -0.8 and stone.kind in JOINT_KINDS and rng.random() < JOINT_SHARE * (2.0 if stone.kind == 'cornice' else 1.0):
            name, size = picked(rng, JOINT_PLANTS)
            place = spot(float(rng.choice([0.0, 1.0])), float(rng.uniform(0.0, 0.2)))
            if abs(place[0]) > CLEAR_WIDE + 0.9 or place[2] > CLEAR_TALL:
                found.append((float(place[0]), float(place[1]) + 0.04, float(place[2]) - 0.08, name, size))
    backs = [(x + float(rng.normal(0.0, 0.2)), -y, z, name, size * float(rng.uniform(0.8, 1.15))) for x, y, z, name, size in found if y < -0.1 and rng.random() < BACK_SHARE]
    return [*found, *backs]


def core_note(core: Sequence[Field]) -> list[list[float]]:
    return [[round(float(value), 2) for i, k in ((0, 0), (1, 0), (1, 1), (0, 1)) for value in (panel[i, k, 0], panel[i, k, 2], -panel[i, k, 1])] for panel in core]


def plan(work: Path) -> None:
    begun = time.time()
    ground = load_ground(GROUND)
    stones, holes, core = build_ruin(ground)
    patches = [patch for stone in [*stones, *build_loose()] for patch in patches_of(stone)]
    density = pack(patches, SHEET)
    facets = [facet_of(patch) for patch in patches]
    pairs = list(zip(patches, facets))
    loose = [sheaf_of([(patch, facet) for patch, facet in pairs if patch.stone.kind == 'loose' and round((patch.stone.middle[0] - LOOSE_AT) / LOOSE_STEP) == at]) for at in range(len(LOOSE_SIZES))]
    standing = [(patch, facet) for patch, facet in pairs if patch.stone.kind != 'loose']
    sheaves = {
        'near': sheaf_of([*standing, *((patch, backing_of(patch)) for patch, _ in standing if min(patch.size) > BACKED)]),
        'far': sheaf_of([(patch, flat_facet(patch)) for patch, _ in standing if patch.size[0] * patch.size[1] > FAR_AREA]),
        'rubble': rubble_of(loose, scatter(ground), ground),
        'loose': joined(loose),
    }
    clear = check_clear(sheaves)
    sockets = sockets_of(patches, ground)
    work.mkdir(parents=True, exist_ok=True)
    (work / 'plot.pkl').write_bytes(pickle.dumps(Plot(patches, facets, holes, density)))
    np.savez(work / 'shape.npz', **{f'{name}-{part}': getattr(sheaf, part) for name, sheaf in sheaves.items() for part in ('place', 'way', 'uv', 'faces')})
    (work / 'sockets.json').write_text(json.dumps(sockets))
    (work / 'core.json').write_text(json.dumps(core_note(core)))
    print(json.dumps({'stones': len(stones), 'patches': len(patches), 'texels per metre': round(density, 1), 'triangles': {name: len(sheaf.faces) for name, sheaf in sheaves.items()}, 'sockets': len(sockets), 'clear': {name: round(value, 2) for name, value in clear.items()}, 'seconds': round(time.time() - begun)}), flush=True)


def to_linear(c: Field) -> Field:
    return np.where(c <= 0.04045, c / 12.92, ((np.maximum(c, 0.0) + 0.055) / 1.055) ** 2.4)


def to_srgb(c: Field) -> Field:
    safe = np.clip(c, 0.0, 1.0)
    return np.where(safe <= 0.0031308, safe * 12.92, 1.055 * np.maximum(safe, 0.0031308) ** (1 / 2.4) - 0.055)


def tile_blur(value: Field, share: float) -> Field:
    high, wide = value.shape
    gain = np.exp(-2.0 * np.pi ** 2 * ((np.fft.fftfreq(high)[:, None] * high * share) ** 2 + (np.fft.rfftfreq(wide)[None, :] * wide * share) ** 2))
    return np.fft.irfft2(np.fft.rfft2(value) * gain, s=(high, wide))


def picture(path: Path, pixels: int) -> Field:
    with Image.open(path) as image:
        deep = image.mode.startswith('I')
        grey = np.asarray(image, dtype=np.float64) / 65535.0 if deep else np.asarray(image.convert('RGB'), dtype=np.float64) / 255.0
    sheet = grey if grey.ndim == 3 else grey[..., None]
    step = sheet.shape[0] // pixels
    side = pixels * step
    return sheet[:side, :side].reshape(pixels, step, pixels, step, sheet.shape[2]).mean((1, 3))


def ratio_of(path: Path, pixels: int, wide: float) -> Field:
    with Image.open(path) as image:
        colour = to_linear(np.asarray(image.convert('RGB'), dtype=np.float64) / 255.0)
    step = colour.shape[0] // pixels
    small = colour[:pixels * step, :pixels * step].reshape(pixels, step, pixels, step, 3).mean((1, 3))
    level = np.stack([0.35 * small[..., k].mean() + 0.65 * tile_blur(small[..., k], wide) for k in range(3)], -1)
    ratio = np.clip(small / np.maximum(level, 1e-3), 0.25, 1.95)
    return ratio / ratio.mean((0, 1), keepdims=True)


def load_scan(folder: Path, name: str, metres: float) -> Scan:
    height = picture(folder / f'{name}_disp_2k.png', SCAN_PIXELS)[..., 0]
    height = height - tile_blur(height, 0.12)
    return Scan(ratio_of(folder / f'{name}_diff_2k.jpg', SCAN_PIXELS, 0.16), np.clip(height / (float(height.std()) + 1e-9), -2.2, 1.6), metres)


def save_picture(path: Path, pixels: Field) -> None:
    Image.fromarray((np.clip(pixels, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)).save(path, quality=QUALITY[path.stem], method=6)


@dataclass
class Loom:
    plot: Plot
    scans: list[Scan]
    sky: Field
    ground: Ground
    holes: Field


LOOM: list[Loom] = []


def woven(at: int) -> list[Woven]:
    loom = LOOM[0]
    made: list[Woven] = []
    for index in range(at, len(loom.plot.patches), WORKERS * 8):
        patch, facet = loom.plot.patches[index], loom.plot.facets[index]
        share = (patch.stone.who % 1009) / 1009
        scan = loom.scans[next(k for k, top in enumerate(SCAN_SHARES) if share < top)]
        made.append(weave(patch, facet, scan, loom.sky, loom.ground, loom.holes))
    return made


def write_glb(path: Path, sheaves: dict[str, Sheaf]) -> None:
    body = bytearray()
    views: list[dict[str, int]] = []
    accessors: list[dict[str, object]] = []

    def put(values: NDArray[np.generic], kind: int, shape: str) -> int:
        views.append({'buffer': 0, 'byteOffset': len(body), 'byteLength': values.nbytes})
        accessors.append({'bufferView': len(views) - 1, 'componentType': kind, 'count': len(values), 'type': shape})
        body.extend(values.tobytes())
        return len(accessors) - 1

    meshes = []
    for sheaf in sheaves.values():
        place, way = (np.stack([v[:, 0], v[:, 2], -v[:, 1]], -1).astype('<f4') for v in (sheaf.place, sheaf.way))
        uv = np.stack([sheaf.uv[:, 0], 1.0 - sheaf.uv[:, 1]], -1).astype('<f4')
        attributes = {'POSITION': put(place, 5126, 'VEC3'), 'NORMAL': put(way, 5126, 'VEC3'), 'TEXCOORD_0': put(uv, 5126, 'VEC2')}
        meshes.append({'primitives': [{'attributes': attributes, 'indices': put(sheaf.faces.ravel().astype('<u4'), 5125, 'SCALAR'), 'material': 0}]})
    head = json.dumps({
        'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(meshes)))}], 'nodes': [{'name': name, 'mesh': at} for at, name in enumerate(sheaves)],
        'meshes': meshes, 'materials': [{'name': 'stone'}], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(body)}],
    }).encode()
    head += b' ' * (-len(head) % 4)
    path.write_bytes(struct.pack('<4sIIII', b'glTF', 2, 28 + len(head) + len(body), len(head), 0x4E4F534A) + head + struct.pack('<II', len(body), 0x004E4942) + bytes(body))


def weave_all(work: Path, scans: Path, to: Path) -> None:
    begun = time.time()
    plot: Plot = pickle.loads((work / 'plot.pkl').read_bytes())
    sky = 1.0 - SKY_DEEP * (1.0 - np.clip(np.load(work / 'sky.npy').astype(np.float64), 0.0, 1.0))
    LOOM.append(Loom(plot, [load_scan(scans, name, metres) for name, metres in SCANS], sky, load_ground(GROUND), np.array(plot.holes)))
    sheets = Sheets()
    with get_context('fork').Pool(WORKERS) as pool:
        for part in pool.imap_unordered(woven, range(WORKERS * 8)):
            for piece in part:
                sheets.colour[piece.window], sheets.normal[piece.window], sheets.surface[piece.window] = piece.colour, piece.normal, piece.surface
    print(f'woven in {time.time() - begun:.0f} s', flush=True)
    to.mkdir(parents=True, exist_ok=True)
    save_picture(to / 'stone-colour.webp', to_srgb(sheets.colour[::-1]))
    save_picture(to / 'stone-normal.webp', sheets.normal[::-1])
    save_picture(to / 'stone-surface.webp', sheets.surface[::-1])
    save_picture(to / 'detail-colour.webp', ratio_of(scans / f'{DETAIL}_diff_2k.jpg', DETAIL_PIXELS, 0.1) * 0.5)
    save_picture(to / 'detail-normal.webp', picture(scans / f'{DETAIL}_nor_gl_2k.jpg', DETAIL_PIXELS))
    with np.load(work / 'shape.npz') as shape:
        write_glb(work / 'aqueduct.glb', {name: Sheaf(*(shape[f'{name}-{part}'] for part in ('place', 'way', 'uv', 'faces'))) for name in ('near', 'far', 'rubble')})
    note = {'grain': round(SHEET / plot.density / DETAIL_METRES, 3), 'plants': [[round(x, 2), round(z, 2), round(-y, 2), name, round(size, 2)] for x, y, z, name, size in json.loads((work / 'sockets.json').read_text())], 'core': json.loads((work / 'core.json').read_text())}
    (to / 'aqueduct.json').write_text(json.dumps(note, separators=(',', ':')) + '\n')
    means = {'colour': sheets.colour.mean((0, 1)).round(3).tolist(), 'occlusion': round(float(sheets.surface[..., 0].mean()), 3), 'rough': round(float(sheets.surface[..., 1].mean()), 3), 'grain': note['grain']}
    print(json.dumps({**means, 'seconds': round(time.time() - begun), 'megabytes': {path.name: round(path.stat().st_size / 1048576, 2) for path in sorted(to.iterdir())}}), flush=True)


if __name__ == '__main__':
    step, folder, *rest = sys.argv[1:]
    if step == 'plan':
        plan(Path(folder))
    elif step == 'weave':
        weave_all(Path(folder), Path(rest[0]), Path(rest[1]))
