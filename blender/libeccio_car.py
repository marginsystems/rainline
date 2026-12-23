from __future__ import annotations
from dataclasses import replace
import numpy as np
from libeccio_front import front
from libeccio_kernel import Mesh, mirrored, moved
from libeccio_rear import rear
from libeccio_side import side
from libeccio_skin import WEAVE, build
from libeccio_wheel import WHEELS, calipers, wheels

HALF_TURN = np.diag([-1., 1., -1.])


def woven(parts: list[Mesh]) -> list[Mesh]:
    return [replace(part, uv=part.points @ WEAVE) for part in parts if len(part.faces)]


def assemble(cell: float) -> tuple[list[Mesh], dict[str, list[Mesh]]]:
    skin = build(cell)
    half, whole = rear(skin)
    half += front(skin) + side(skin) + [part for group in skin.values() for part in group]
    left = calipers()
    body = half + [mirrored(part) for part in half] + whole + left + [mirrored(part) for part in left]
    return woven(body), {name: woven(parts) for name, parts in wheels().items()}


def hub_of(name: str) -> np.ndarray:
    wheel = WHEELS[name]
    return np.array([-wheel['hub'], wheel['at']['y'], wheel['at']['z']])


def seated(turning: dict[str, list[Mesh]]) -> list[Mesh]:
    out = []
    for name, parts in turning.items():
        hub = hub_of(name)
        for part in parts:
            out += [moved(part, shift=hub), moved(part, HALF_TURN, hub * [-1, 1, 1])]
    return out
