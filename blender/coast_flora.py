from pathlib import Path
import sys

import numpy as np

sys.path.append(str(Path(__file__).parent))

import coast_flora_atlas as atlas
import coast_flora_bake as bake
import coast_flora_export as export
from coast_flora_core import LEVELS, Level, plant_names, save_level
from coast_flora_grow import load_cells
from coast_flora_species import grow_plant

FLORA = {'stages': ['atlas', 'plants', 'export']}


def grow_all(work: Path) -> None:
    cells = load_cells(work)
    for name in plant_names():
        levels = grow_plant(name, cells)
        bake.bake_shade(name.split('-')[0], levels['near'], work)
        for step in LEVELS:
            if step != 'near':
                bake.borrow_shade(levels['near'], levels[step])
            save_level(work / f'{name}-{step}.npz', levels[step])


def describe(levels: dict[str, dict[str, Level]]) -> None:
    for name, steps in levels.items():
        points = np.concatenate([steps['near'].leaf.points, steps['near'].wood.points])
        size, low = np.ptp(points, axis=0), points[:, 2].min()
        print(f'PLANT {name}', *(f'{step} {level.count}' for step, level in steps.items()), f'size {size[0]:.2f} {size[1]:.2f} {size[2]:.2f} low {low:.2f}', flush=True)


def main() -> None:
    arguments = sys.argv[sys.argv.index('--') + 1:]
    work, out, stages = Path(arguments[0]).resolve(), Path(arguments[1]).resolve(), arguments[2:] or FLORA['stages']
    root = Path(__file__).resolve().parent.parent
    work.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    if 'atlas' in stages:
        atlas.bake_leaf_atlas(root, work)
        atlas.bake_wood_atlas(root, work)
    if 'plants' in stages:
        grow_all(work)
    if 'export' in stages:
        levels = export.load_all(work)
        describe(levels)
        export.encode_textures(work, out)
        export.write_glb(root, work, levels, out / 'flora.glb')


if __name__ == '__main__':
    main()
