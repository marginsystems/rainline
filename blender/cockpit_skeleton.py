from __future__ import annotations

import json
import struct
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from cockpit_shape import Floats, Ints, spin, unit

SOURCE = Path(__file__).resolve().parent / 'models' / 'hand.glb'
KINDS = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTHS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
FINGERS = ('index', 'middle', 'ring', 'pinky')
BONES = {'thumb': ('thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal'), **{f: tuple(f'{f}-finger-phalanx-{k}' for k in ('proximal', 'intermediate', 'distal')) for f in FINGERS}}
TIPS = {'thumb': 'thumb-tip', **{f: f'{f}-finger-tip' for f in FINGERS}}
CALM = {'rounds': 6, 'share': 0.5}

Turns = dict[str, tuple[float, float, float]]


@dataclass
class Hand:
    points: Floats
    faces: Ints
    uv: Floats
    joints: Ints
    weights: Floats
    names: list[str]
    rest: dict[str, Floats]
    back: Floats
    ends: Ints
    mate: Ints
    lift: Floats


def reader(path: Path) -> tuple[dict, bytes]:
    data = path.read_bytes()
    size = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + size]), data[28 + size:]


def values(head: dict, body: bytes, index: int) -> Floats:
    accessor = head['accessors'][index]
    view = head['bufferViews'][accessor['bufferView']]
    kind, wide = KINDS[accessor['componentType']], WIDTHS[accessor['type']]
    start, count = view.get('byteOffset', 0) + accessor.get('byteOffset', 0), accessor['count']
    step = view.get('byteStride', 0) or wide * np.dtype(kind).itemsize
    raw = np.frombuffer(body, np.uint8)[start:start + step * (count - 1) + wide * np.dtype(kind).itemsize]
    rows = np.lib.stride_tricks.as_strided(raw, (count, wide * np.dtype(kind).itemsize), (step, 1))
    return np.ascontiguousarray(rows).view(kind).reshape(count, wide).astype(float)


def turn_of(q: list[float]) -> Floats:
    x, y, z, w = q
    return np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])


def outward(points: Floats, faces: Ints) -> Floats:
    flat = np.cross(points[faces[:, 1]] - points[faces[:, 0]], points[faces[:, 2]] - points[faces[:, 0]])
    out = np.zeros_like(points)
    for k in range(3):
        np.add.at(out, faces[:, k], flat)
    return unit(out)


def ends_of(faces: Ints) -> Ints:
    return np.unique(np.sort(np.concatenate([faces[:, (0, 1)], faces[:, (1, 2)], faces[:, (2, 0)]]), 1), axis=0)


def eased(field: Floats, ends: Ints, rounds: int, share: float) -> Floats:
    count = np.bincount(ends.reshape(-1), minlength=len(field)).astype(float)[:, None]
    made = field
    for _ in range(rounds):
        near = np.zeros_like(made)
        np.add.at(near, ends[:, 0], made[ends[:, 1]])
        np.add.at(near, ends[:, 1], made[ends[:, 0]])
        made = made * (1 - share) + near / count * share
    return made


def frames(points: Floats, faces: Ints, mate: Ints) -> Floats:
    out = outward(points, faces)
    along = points[mate] - points
    along = unit(along - (along * out).sum(1, keepdims=True) * out)
    return np.stack([out, along, np.cross(out, along)], -1)


def load_hand(path: Path = SOURCE) -> Hand:
    head, body = reader(path)
    part = head['meshes'][0]['primitives'][0]
    get = lambda name: values(head, body, part['attributes'][name])
    raw, faces, uv = get('POSITION'), values(head, body, part['indices']).reshape(-1, 3).astype(int), get('TEXCOORD_0')
    skin = head['skins'][0]
    back = values(head, body, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [head['nodes'][j]['name'] for j in skin['joints']]
    rest = {}
    for name, j in zip(names, skin['joints']):
        node, m = head['nodes'][j], np.eye(4)
        m[:3, :3] = turn_of(node['rotation'])
        m[:3, 3] = node['translation']
        rest[name] = m
    _, first, same = np.unique(raw.round(6), axis=0, return_index=True, return_inverse=True)
    points, sides = raw[first], same.reshape(-1)[faces]
    ends = ends_of(sides)
    mate = np.zeros(len(points), int)
    mate[ends[:, 0]], mate[ends[:, 1]] = ends[:, 1], ends[:, 0]
    calm = eased(points, ends, CALM['rounds'], CALM['share'])
    lift = np.einsum('nji,nj->ni', frames(calm, sides, mate), points - calm)
    return Hand(points, sides, uv[faces], get('JOINTS_0')[first].astype(int), get('WEIGHTS_0')[first], names, rest, back, ends, mate, lift)


def shares(hand: Hand, names: tuple[str, ...]) -> Floats:
    made = np.zeros((len(hand.points), len(names)))
    for i, name in enumerate(names):
        made[:, i] = (hand.weights * (hand.joints == hand.names.index(name))).sum(1)
    return made


def bones(hand: Hand, turns: Turns) -> dict[str, Floats]:
    now = {'wrist': hand.rest['wrist']}
    for finger, moving in BONES.items():
        carry = np.eye(4)
        for name in ((f'{finger}-finger-metacarpal',) if finger != 'thumb' else ()) + moving + (TIPS[finger],):
            m = carry @ hand.rest[name]
            t = turns.get(name)
            if t is not None:
                r = np.eye(4)
                r[:3, :3] = m[:3, :3] @ spin((1, 0, 0), -t[0]) @ spin((0, 1, 0), t[1]) @ spin((0, 0, 1), t[2]) @ m[:3, :3].T
                r[:3, 3] = m[:3, 3] - r[:3, :3] @ m[:3, 3]
                carry, m = r @ carry, r @ m
            now[name] = m
    return now


def posed(hand: Hand, turns: Turns) -> Floats:
    now = bones(hand, turns)
    mats = np.stack([now[n] @ hand.back[i] for i, n in enumerate(hand.names)])
    each = np.einsum('nkij,nj->nki', mats[hand.joints], np.c_[hand.points, np.ones(len(hand.points))])[..., :3]
    calm = eased((each * hand.weights[..., None]).sum(1), hand.ends, CALM['rounds'], CALM['share'])
    return calm + np.einsum('nij,nj->ni', frames(calm, hand.faces, hand.mate), hand.lift)
