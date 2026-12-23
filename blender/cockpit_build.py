from __future__ import annotations

import sys
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cockpit_dash import Fitting, dash
from cockpit_frame import body
from cockpit_hands import driver, wrist_place
from cockpit_looks import LOOKS
from cockpit_plan import WHEEL, wheel_frame
from cockpit_shape import Floats, Ints, Kit, triangles, unit
from cockpit_wheel import wheel

WELD = 1e-5
CAD_SHARP = 32.0
STILL = np.eye(3)


@dataclass
class Chunk:
    part: str
    material: str
    points: Floats
    normals: Floats
    uv: Floats
    faces: Ints
    extra: dict[str, Floats] = field(default_factory=dict)


@dataclass
class Cabin:
    chunks: list[Chunk]
    places: dict[str, tuple[Floats, Floats]]


def smoothed(points: Floats, faces: Ints, sharp: float) -> Floats:
    _, same = np.unique(np.round(points / WELD).astype(np.int64), axis=0, return_inverse=True)
    same = same.reshape(-1)[faces]
    corners = points[faces]
    flat = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    way = unit(flat)
    angle = np.zeros(faces.shape)
    for k in range(3):
        a, b = unit(corners[:, (k + 1) % 3] - corners[:, k]), unit(corners[:, (k + 2) % 3] - corners[:, k])
        angle[:, k] = np.arccos(np.clip((a * b).sum(1), -1, 1))
    vertex, face, weight = same.reshape(-1), np.repeat(np.arange(len(faces)), 3), angle.reshape(-1)
    order = np.argsort(vertex, kind='stable')
    vertex, face, weight = vertex[order], face[order], weight[order]
    start = np.concatenate([[0], np.flatnonzero(np.diff(vertex)) + 1])
    size = np.diff(np.concatenate([start, [len(vertex)]]))
    group = np.repeat(np.arange(len(start)), size)
    count = size[group]
    first = np.repeat(np.arange(len(vertex)), count)
    step = np.arange(len(first)) - np.repeat(np.cumsum(count) - count, count)
    other = start[group[first]] + step
    share = weight[other] * ((way[face[first]] * way[face[other]]).sum(1) > np.cos(np.radians(sharp)))
    total = np.stack([np.bincount(first, share * way[face[other], k], len(vertex)) for k in range(3)], -1)
    made = np.zeros((len(vertex), 3))
    made[order] = unit(total)
    return made.reshape(-1, 3, 3)


def boxed(points: Floats, normals_: Floats) -> Floats:
    middle = np.abs(normals_.mean(1)).argmax(1)
    pairs = np.array([[1, 2], [0, 2], [0, 1]])[middle]
    return np.take_along_axis(points, pairs[:, None, :].repeat(3, 1), 2)


def solid(faces: Ints, points: Floats) -> Ints:
    corners = points[faces]
    return np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1) > 1e-13


def merged(parts: list[tuple[Floats, Floats, Floats, dict[str, Floats]]]) -> tuple[Floats, Floats, Floats, Ints, dict[str, Floats]]:
    points, normals_, uv = (np.concatenate([p[k] for p in parts]).reshape(-1, w) for k, w in ((0, 3), (1, 3), (2, 2)))
    names = parts[0][3].keys()
    extra = {name: np.concatenate([p[3][name] for p in parts]).reshape(-1, 3) for name in names}
    keys = np.concatenate([np.round(points * 2e5), np.round(normals_ * 500), np.round(uv * 8192)], 1).astype(np.int64)
    _, first, same = np.unique(keys, axis=0, return_index=True, return_inverse=True)
    order = np.argsort(first)
    rank = np.empty(len(order), np.int64)
    rank[order] = np.arange(len(order))
    keep = first[order]
    return points[keep], normals_[keep], uv[keep], rank[same.reshape(-1)].reshape(-1, 3), {name: value[keep] for name, value in extra.items()}


def places_of(fits: list[Fitting]) -> dict[str, tuple[Floats, Floats]]:
    turn, at = wheel_frame(), np.array(WHEEL['at'])
    places = {name: (turn, at) for name in ('Wheel', 'PaddleUp', 'PaddleDown', 'HandRight', 'HandLeft', 'Column')}
    wrist = wrist_place()[1]
    places['ArmRight'], places['ArmLeft'] = (STILL, wrist), (STILL, wrist * np.array([-1.0, 1.0, 1.0]))
    for fit in fits:
        if fit.name.startswith('Needle'):
            places[fit.name] = (fit.turn, np.array(fit.to))
    return places


def build(cad: Path | None) -> Cabin:
    kit = Kit()
    fits = dash(kit) + body(kit) + wheel(kit)
    driver(kit)
    gathered: dict[tuple[str, str], list[tuple[Floats, Floats, Floats, dict[str, Floats]]]] = {}

    def put(part: str, material: str, points: Floats, faces: Ints, uv: Floats | None, sharp: float, extra: dict[str, Floats]) -> None:
        look = LOOKS[material]
        keep = solid(faces, points)
        faces, uv = faces[keep], None if uv is None else uv[keep]
        if not len(faces):
            return
        normals_ = smoothed(points, faces, sharp)
        corners = points[faces]
        marks = boxed(corners, normals_) if uv is None else uv
        marks = marks if look.raw else marks / look.tile
        gathered.setdefault((part, material), []).append((corners, normals_, marks, {name: value[faces] for name, value in extra.items()}))

    for piece in kit.pieces:
        faces, uv = triangles(piece.shape)
        put(piece.part, piece.material, piece.shape.points, faces, uv, piece.sharp, piece.extra)
    if cad is not None and cad.exists():
        solids = np.load(cad)
        for fit in fits:
            for key in solids.files:
                name, material, kind = key.split('|')
                if name == fit.name and kind == 'points':
                    points = solids[key] @ np.asarray(fit.turn).T + np.array(fit.to)
                    faces = solids[f'{name}|{material}|faces']
                    put(fit.part, material, points, faces[:, ::-1] if np.linalg.det(fit.turn) < 0 else faces, None, CAD_SHARP, {})
    chunks = [Chunk(part, material, *merged(parts)[:3], *merged(parts)[3:]) for (part, material), parts in gathered.items()]
    return Cabin(chunks, places_of(fits))


def in_car(cabin: Cabin, chunk: Chunk) -> tuple[Floats, Floats]:
    if chunk.part not in cabin.places:
        return chunk.points, chunk.normals
    turn, at = cabin.places[chunk.part]
    return chunk.points @ np.asarray(turn).T + at, chunk.normals @ np.asarray(turn).T


if __name__ == '__main__':
    made = build(Path(sys.argv[1]) if len(sys.argv) > 1 else None)
    total = 0
    for chunk in made.chunks:
        total += len(chunk.faces)
        print(f'{chunk.part:12s} {chunk.material:14s} {len(chunk.points):7d} points {len(chunk.faces):7d} triangles')
    print('total', total, 'triangles in', len(made.chunks), 'chunks')
