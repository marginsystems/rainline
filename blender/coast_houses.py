from __future__ import annotations

import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np

from coast_houses_atlas import ATLAS, ROOF, STONE, WALL, Field, load_sheet, paste, slope_to_normal, to_srgb, write_image
from coast_houses_bake import fresh_scene
from coast_houses_build import build_near
from coast_houses_export import export_kit
from coast_houses_far import bake_far, build_far, far_solid, pack
from coast_houses_parts import finish_masonry, finish_parts
from coast_houses_plans import PLANS
from coast_houses_scene import bake_vertex_ao, load_solids, save_solids

KIT = ROOT / 'public/mirage/houses'
NORMAL_LIMIT = 3.0
NEAR_LIMIT = 4500
FAR_LIMIT = 320
PAINTS: tuple[str, ...] = (
    '#e4b3a9', '#ebc2a9', '#dca59d', '#f0d8c1', '#dfb88b', '#ebc6bb', '#e4ac97', '#da9c87', '#e9cba9', '#d1aeaa', '#f0ddcc', '#e9bb99', '#c98978', '#c18e80',
)


def join_atlas(work: Path) -> None:
    atlas = load_sheet(work / 'parts.npz')
    paste(atlas, WALL, load_sheet(work / 'wall.npz'))
    paste(atlas, STONE, load_sheet(work / 'stone.npz'))
    normal = slope_to_normal(np.clip(atlas.slope, -NORMAL_LIMIT, NORMAL_LIMIT)) * 0.5 + 0.5
    packed: Field = np.stack([atlas.ao, atlas.rough, atlas.metal], -1)
    for name, pixels, quality in (('base', to_srgb(atlas.color), 88), ('normal', normal, 88), ('orm', packed, 86)):
        write_image(work / f'house-{name}.webp', pixels, quality)
    wall = atlas.color[WALL.y:]
    print('wall mean linear', wall.mean((0, 1)), 'roof', atlas.color[ROOF.window()].mean((0, 1)), 'size', ATLAS)


def make_near(work: Path) -> None:
    fresh_scene()
    solids = [build_near(plan) for plan in PLANS]
    for i, solid in enumerate(solids):
        print(f'house-{i:02d}-near {solid.triangles} tris {len(solid.position)} verts glass {int(solid.glass.sum())}', '' if solid.triangles <= NEAR_LIMIT else 'OVER')
    bake_vertex_ao(solids)
    save_solids(solids, work / 'near.npz')


def make_far(work: Path) -> None:
    fresh_scene()
    drafts = [build_far(plan) for plan in PLANS]
    scale = pack(drafts)
    solids = [far_solid(draft, scale) for draft in drafts]
    print('far texels per metre', scale)
    for i, solid in enumerate(solids):
        print(f'house-{i:02d}-far {solid.triangles} tris {len(solid.position)} verts', '' if solid.triangles <= FAR_LIMIT else 'OVER')
    bake_vertex_ao(solids)
    save_solids(solids, work / 'far.npz')
    bake_far(load_solids(work / 'near.npz'), solids, work)


def run(stage: str, work: Path) -> None:
    if stage == 'masonry':
        finish_masonry(ROOT, work)
    elif stage == 'parts':
        finish_parts(ROOT, work)
    elif stage == 'atlas':
        join_atlas(work)
    elif stage == 'near':
        make_near(work)
    elif stage == 'far':
        make_far(work)
    elif stage == 'export':
        export_kit(ROOT, work, KIT, load_solids(work / 'near.npz'), load_solids(work / 'far.npz'), PAINTS)
    else:
        raise SystemExit(f'unknown stage {stage}')


def main() -> None:
    args = sys.argv[sys.argv.index('--') + 1:]
    work = Path(args[0])
    work.mkdir(parents=True, exist_ok=True)
    for stage in args[1:]:
        begun = time.time()
        run(stage, work)
        print(f'stage {stage} took {time.time() - begun:.1f} s')


main()
