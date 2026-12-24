from __future__ import annotations
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
import json
import struct
import numpy as np
from street_kernel import Array, Mesh, unit

GL = dict(byte=5121, long=5125, float=5126, rows=34962, corners=34963)
PACK = dict(byte=255, align=4)
GLB = dict(magic=0x46546C67, version=2, json=0x4E4F534A, bin=0x004E4942, heads=28)
KIND = dict(plain=0, tail=1, brake=2, day=3, turn=4, plate=5, front=6, rear=7, front_tyre=8, rear_tyre=9, paint=10, glass=11)


@dataclass(frozen=True)
class Finish:
    part: str
    colour: tuple[float, float, float]
    rough: float
    metal: float = 0
    kind: str = 'plain'
    alpha: float = 1
    shades: float = .5
    care: float = 1


FINISHES: dict[str, Finish] = {
    'Paint': Finish('Body', (1, 1, 1), .4, shades=1),
    'Gloss': Finish('Trim', (.009, .009, .010), .10, shades=0), 'Frit': Finish('Trim', (.006, .006, .007), .08, care=1.2), 'Plastic': Finish('Trim', (.024, .024, .025), .62, care=1.2), 'Rubber': Finish('Trim', (.012, .012, .012), .70, shades=0),
    'Black': Finish('Trim', (.006, .006, .006), .80, care=2.5), 'Gap': Finish('Trim', (.002, .002, .002), 1, care=.5), 'Well': Finish('Trim', (.007, .007, .007), .95, care=.1, shades=1), 'Liner': Finish('Trim', (.007, .007, .007), .95, care=2, shades=1), 'Pan': Finish('Trim', (.014, .014, .014), .85, care=3, shades=1), 'Pipe': Finish('Trim', (.16, .14, .12), .55, .8, care=2),
    'Housing': Finish('Trim', (.016, .016, .018), .32, care=1.5), 'Satin': Finish('Trim', (.42, .42, .43), .30, 1, shades=0), 'Reflector': Finish('Trim', (.78, .79, .80), .16, 1, care=0.8), 'Crystal': Finish('Trim', (.10, .11, .13), .06, .4, care=0.8), 'Chrome': Finish('Trim', (.72, .72, .73), .12, 1, shades=0, care=1.0), 'Mirror': Finish('Trim', (.62, .64, .66), .04, 1),
    'TailBar': Finish('Trim', (.62, .016, .012), .30, 0, 'tail', care=0.8), 'BrakeBar': Finish('Trim', (.52, .012, .010), .30, 0, 'brake'), 'TailFrame': Finish('Trim', (.16, .010, .010), .22, .3), 'RedReflector': Finish('Trim', (.42, .010, .008), .16),
    'DayBar': Finish('Trim', (.86, .87, .88), .25, 0, 'day', care=0.8), 'TurnBar': Finish('Trim', (.80, .28, .035), .28, 0, 'turn'), 'ClearBar': Finish('Trim', (.70, .71, .72), .22, .2),
    'Plate': Finish('Trim', (.80, .80, .78), .38, 0, 'plate', shades=0),
    'Tyre': Finish('Trim', (.020, .020, .020), .86, care=0.1, shades=1), 'Alloy': Finish('Trim', (.50, .51, .53), .28, 1), 'Machined': Finish('Trim', (.66, .66, .67), .20, 1, care=0.1), 'Graphite': Finish('Trim', (.070, .072, .078), .34, .7, care=0.1), 'Barrel': Finish('Trim', (.09, .09, .095), .45, .8, care=0.1), 'Disc': Finish('Trim', (.40, .39, .38), .34, 1, care=0.1), 'Caliper': Finish('Trim', (.07, .07, .075), .5, .5, care=0.3),
    'Card': Finish('Trim', (.022, .022, .024), .78, care=4), 'Lining': Finish('Trim', (.20, .195, .185), .92, care=6), 'Seat': Finish('Trim', (.036, .037, .040), .82, care=3), 'Dash': Finish('Trim', (.020, .020, .021), .66, care=2.4),
    'Screen': Finish('Glass', (.020, .032, .030), .03, 0, 'plain', .34), 'Window': Finish('Glass', (.016, .026, .025), .03, 0, 'plain', .44), 'Privacy': Finish('Glass', (.006, .008, .009), .03, 0, 'plain', .74),
    'ClearLens': Finish('Glass', (.60, .62, .64), .03, 0, 'plain', .07), 'RedLens': Finish('Glass', (.17, .003, .003), .04, 0, 'plain', .50), 'SmokeLens': Finish('Glass', (.020, .004, .004), .04, 0, 'plain', .42),
    'FarHead': Finish('Trim', (.40, .41, .43), .15, .2, 'day'), 'FarTail': Finish('Trim', (.26, .010, .009), .15, 0, 'tail'), 'FarRim': Finish('Trim', (.30, .30, .31), .35, .9),
}
WHEEL = dict(front=('front', 'front_tyre'), rear=('rear', 'rear_tyre'))


@dataclass(frozen=True)
class Part:
    points: Array
    normals: Array
    uv: Array
    tint: Array
    look: Array
    faces: Array


def gathered(meshes: Sequence[tuple[Mesh, str | None]]) -> dict[str, Part]:
    rows: dict[str, list[tuple[Mesh, Finish, int]]] = {}
    for mesh, axle in meshes:
        finish = FINISHES[mesh.finish]
        kind = KIND[finish.kind] if axle is None else KIND[WHEEL[axle][mesh.finish == 'Tyre']]
        rows.setdefault(finish.part, []).append((mesh, finish, kind))
    out = {}
    for part, held in rows.items():
        offset, faces = 0, []
        for mesh, _, _ in held:
            faces.append(mesh.faces + offset)
            offset += len(mesh.points)
        spread = lambda pick: np.vstack([np.tile(pick(finish, kind), (len(mesh.points), 1)) for mesh, finish, kind in held])
        out[part] = Part(np.vstack([m.points for m, _, _ in held]), np.vstack([m.normals for m, _, _ in held]), np.vstack([m.uv for m, _, _ in held]), spread(lambda f, _: (*f.colour, f.alpha if f.part == 'Glass' else f.care)), spread(lambda f, k: (f.rough, f.metal, f.shades, k / PACK['byte'])), np.vstack(faces))
    return out


def write_glb(path: Path, parts: dict[str, Part]) -> None:
    blob, views, accessors, nodes, shapes = bytearray(), [], [], [], []

    def store(rows: Array, kind: int, wide: str, target: int, exact: bool = False) -> int:
        blob.extend(b'\0' * (-len(blob) % PACK['align']))
        data = rows.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data), 'target': target})
        blob.extend(data)
        entry: dict[str, object] = {'bufferView': len(views) - 1, 'componentType': kind, 'count': len(rows), 'type': wide}
        if kind == GL['byte']:
            entry['normalized'] = True
        if exact:
            entry['min'], entry['max'] = rows.min(0).tolist(), rows.max(0).tolist()
        accessors.append(entry)
        return len(accessors) - 1

    bytes_of = lambda rows: np.clip(np.round(rows * PACK['byte']), 0, PACK['byte']).astype(np.uint8)
    for i, (name, part) in enumerate(parts.items()):
        attributes = {'POSITION': store(part.points.astype(np.float32), GL['float'], 'VEC3', GL['rows'], True), 'NORMAL': store(unit(part.normals).astype(np.float32), GL['float'], 'VEC3', GL['rows']), 'TEXCOORD_0': store(part.uv.astype(np.float32), GL['float'], 'VEC2', GL['rows'])}
        attributes['COLOR_0'] = store(part.tint.astype(np.float32), GL['float'], 'VEC4', GL['rows'])
        attributes['_LOOK'] = store(bytes_of(part.look), GL['byte'], 'VEC4', GL['rows'])
        shapes.append({'name': name, 'primitives': [{'attributes': attributes, 'indices': store(part.faces.reshape(-1).astype(np.uint32), GL['long'], 'SCALAR', GL['corners']), 'material': i}]})
        nodes.append({'name': name, 'mesh': i})
    blob.extend(b'\0' * (-len(blob) % PACK['align']))
    head = {'asset': {'version': '2.0'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': shapes, 'materials': [{'name': name} for name in parts], 'accessors': accessors, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    text = json.dumps(head, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % PACK['align'])
    path.write_bytes(struct.pack('<III', GLB['magic'], GLB['version'], GLB['heads'] + len(text) + len(blob)) + struct.pack('<II', len(text), GLB['json']) + text + struct.pack('<II', len(blob), GLB['bin']) + bytes(blob))
