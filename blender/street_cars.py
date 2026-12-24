from __future__ import annotations
from importlib import import_module
from pathlib import Path
import os
import sys
import numpy as np
from street_cabin import cabin
from street_finish import gathered, write_glb
from street_fit import fittings
from street_kernel import Mesh, mirrored, moved
from street_skin import Skin
from street_wheel import beneath, under, wells, wheels

CELL = dict(near=.013, far=.040)
NAMES = ('lido', 'lido-cross', 'corte', 'corte-estate')


def built(name: str, detail: bool) -> list[tuple[Mesh, str | None]]:
    plan = import_module(f"street_{name.replace('-', '_')}")
    base = plan.FORM.base
    skin = Skin(plan.FORM, plan.CUTS, float(os.environ.get('STREET_CELL', CELL['near'])) if detail else CELL['far'], detail)
    skin.cut()
    half, centre = fittings(skin, plan.FIT)
    left, right = skin.halves()
    half += [*wells(plan.FORM, detail), *under(plan.FORM, detail)]
    if detail:
        inner, room = cabin(skin, plan.CABIN_PLAN)
        half, centre = [*half, *inner], [*centre, *room, *beneath(base, plan.FORM.tail.a.min())]
    parts: list[tuple[Mesh, str | None]] = [(mesh, None) for mesh in [*left, *half, *(mirrored(mesh) for mesh in [*right, *half]), *centre]]
    for axle, meshes in wheels(base, plan.RIM, detail).items():
        parts += [(mesh, axle) for mesh in meshes]
    return [(moved(mesh, shift=(0, base.lift, 0)), axle) for mesh, axle in parts] if base.lift else parts


def main(out: Path, names: tuple[str, ...]) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for name in names:
        for level in ('near', 'far'):
            parts = gathered(built(name, level == 'near'))
            write_glb(out / f'{name}-{level}.glb', parts)
            points = np.vstack([part.points for part in parts.values()])
            print(name, level, {key: len(part.faces) for key, part in parts.items()}, points.min(0).round(3), points.max(0).round(3))


if __name__ == '__main__':
    main(Path(sys.argv[1]), tuple(sys.argv[2:]) or NAMES)
