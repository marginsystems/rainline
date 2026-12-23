from __future__ import annotations
from collections.abc import Callable
from pathlib import Path
import numpy as np
from bay_parts import built, packed, pane
from tail_glb import Model, islands

Gone = Callable[[np.ndarray, np.ndarray], bool]

OLD_ENGINE = 'Powertrain'
OLD_PANE = 'Coachwork.022'
OLD_PARTS: dict[str, Gone] = {
    'Coachwork.006': lambda low, high: low[2] < -1.7,
    'Coachwork.013': lambda low, high: low[2] < -1.7 and high[1] > 1.1,
    'Coachwork.001': lambda low, high: high[1] > 1.12 and low[2] < -1.7,
    'TailShell': lambda low, high: low[2] > -1.4,
}
NEAR = ((-.60, .82, -1.80), (.60, 1.16, -.50))
GLASS = dict(colour=(.05, .06, .06), metal=0., rough=.08, alpha=.35)
METAL = dict(colour=(.11, .11, .112), metal=.6, rough=.5)
CLEAR = ('Glass', 'EngineGlass', 'Optic', 'BayGlass')


def without(model: Model, name: str, gone: Gone) -> int:
    lost = 0
    for primitive in model.doc['meshes'][model.node(name)['mesh']]['primitives']:
        points, triangles = model.read(primitive['attributes']['POSITION']), model.read(primitive['indices']).reshape(-1, 3).astype(int)
        label = islands(points, triangles)
        kept = np.ones(len(triangles), bool)
        for piece in np.unique(label):
            mine = label == piece
            spots = points[triangles[mine]].reshape(-1, 3)
            if gone(spots.min(0), spots.max(0)):
                kept[mine] = False
        assert kept.any() and not kept.all(), name
        model.carve(primitive, triangles[kept])
        lost += int((~kept).sum())
    return lost


def cut(model: Model) -> None:
    model.node(OLD_ENGINE).pop('children')
    model.hide({OLD_PANE})
    print('cut', {name: without(model, name, gone) for name, gone in OLD_PARTS.items()}, flush=True)
    low, high = (np.array(corner) for corner in NEAR)
    for _, primitive in model.shown():
        points = model.read(primitive['attributes']['POSITION'])
        if ((points > low) & (points < high)).all(1).any():
            primitive['attributes'].pop('_AO', None)
    model.repack()
    model.remember()


def opened(path: Path) -> Model:
    model = Model(path, 'bay')
    if not model.carved:
        assert 'tail' in model.doc['asset']['extras'], 'run the tail step first'
        cut(model)
    return model


def fitted(model: Model) -> None:
    mesh, edge = pane()
    model.part('EnginePane', model.plain('BayGlass', **GLASS), *mesh, uv=np.c_[edge, np.zeros(len(edge))])
    mesh, notes = packed(built())
    model.part('EngineBay', model.plain('Bay', **METAL), *mesh, uv=notes, parent=OLD_ENGINE)
    print('engine bay', len(mesh[0]), 'points', len(mesh[2]), 'triangles', flush=True)
