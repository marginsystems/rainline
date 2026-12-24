from __future__ import annotations
from pathlib import Path
import numpy as np
from ostro_aero import deck_lip, diffuser, rain_light, wing
from ostro_body import Donor, body_parts, merged
from ostro_front import carbon_bands, front_parts
from ostro_kit import Mesh, Skin, both
from ostro_rear import centre_bay, rear_skin, tail_lamp
from ostro_wheels import WHEELS, caliper, wheel_parts

Part = tuple[str, str, Mesh]


def body_of(sorted_parts: list[Part]) -> list[Part]:
    found = {name: mesh for name, _, mesh in sorted_parts}
    whole = Skin(found['Skin'])
    skin, seals, tail = rear_skin(found['Skin'], found['Seals'])
    skin, bands = carbon_bands(skin)
    front = front_parts(found)
    fresh = {name for name, _, _ in front}
    kept = [(name, material, skin if name == 'Skin' else seals if name == 'Seals' else mesh) for name, material, mesh in sorted_parts if name not in fresh]
    brakes = [(f'{name.capitalize()}Caliper', 'Caliper', both(caliper(name))) for name in WHEELS]
    return [*kept, *front, *tail, ('Bands', 'Accent', bands), *tail_lamp(), *centre_bay(), *rain_light(), *diffuser(), *deck_lip(whole), *wing(whole), *brakes]


def car_of(donor: Path) -> tuple[list[Part], dict[str, list[Part]]]:
    return body_of(merged(body_parts(Donor(donor)))), {name: wheel_parts(name) for name in WHEELS}


def seated(mesh: Mesh, hub: tuple[float, float, float], side: int) -> Mesh:
    points, normals, tris = mesh
    turn = np.array([1, 1, 1] if side < 0 else [-1, 1, -1])
    return points * turn + np.array(hub) * (1 if side < 0 else -1, 1, 1), normals * turn, tris
