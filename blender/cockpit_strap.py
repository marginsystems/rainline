from __future__ import annotations

import numpy as np

from cockpit_shape import Floats, ease

Sheet = tuple[Floats, Floats, Floats, Floats]

BLACK, WEB, RED, CREAM = (0.040, 0.040, 0.043), (0.026, 0.026, 0.029), (0.46, 0.026, 0.016), (0.50, 0.428, 0.318)
SIZE = {'strap': (152.0, 24.0), 'tab': (54.0, 21.0), 'label': (19.0, 12.4)}
WEAVE = {'pitch': 1.5, 'lean': 0.62, 'high': 0.13, 'rib': 2.4, 'rib_high': 0.10, 'light': 0.34, 'rough': 0.80}
BOUND = {'wide': 2.6, 'soft': 0.5, 'high': 0.30, 'thread': 1.5, 'pitch': 3.2, 'long': 0.66, 'half': 0.42, 'raise': 0.34}
TAB = {'seam': 2.5, 'groove': 0.45, 'wide': 0.7, 'edge': 1.1, 'drop': 0.5, 'rough': 0.86, 'scuff': 0.22}
LABEL = {'edge': 1.0, 'drop': 0.35, 'frame': 1.7, 'frame_wide': 0.35, 'frame_deep': 0.28, 'rough': 0.46, 'bars': ((-1.0, 1.7), (2.9, 0.45)), 'lean': 0.55, 'tall': 4.3, 'soft': 0.25, 'raise': 0.35}
WORN = {'waves': ((0.21, 0.13, 0.4), (0.09, 0.31, 2.2), (0.37, 0.05, 4.0)), 'span': (-0.6, 1.4)}


def cloud(x: Floats, y: Floats) -> Floats:
    return ease(*WORN['span'], sum(np.sin(x * a + y * b + c) for a, b, c in WORN['waves']))


def thread(off: Floats, along: Floats) -> Floats:
    beat = np.abs((along / BOUND['pitch']) % 1 - 0.5) / (BOUND['long'] / 2)
    return np.sqrt(np.clip(1 - (off / BOUND['half']) ** 2, 0, 1)) * np.sqrt(np.clip(1 - np.clip(beat, 0, 1) ** 4, 0, 1)) * (beat < 1)


def toned(shape: tuple[int, ...], tone: tuple[float, float, float]) -> Floats:
    return np.tile(np.array(tone), (*shape, 1))


def mixed(colour: Floats, tone: tuple[float, float, float], share: Floats) -> Floats:
    return colour * (1 - share[..., None]) + np.array(tone) * share[..., None]


def webbing(x: Floats, y: Floats, wide: float, tall: float) -> Sheet:
    edge = np.minimum(y, tall - y)
    twill = 0.5 + 0.5 * np.sin(2 * np.pi * (x + y * WEAVE['lean']) / WEAVE['pitch'])
    bound = 1 - ease(BOUND['wide'] - BOUND['soft'], BOUND['wide'] + BOUND['soft'], edge)
    sewn = thread(edge - BOUND['thread'], x)
    height = (WEAVE['high'] * twill + WEAVE['rib_high'] * np.sin(np.pi * y / WEAVE['rib']) ** 2) * (1 - bound) + BOUND['high'] * bound + BOUND['raise'] * sewn
    colour = toned(x.shape, WEB) * (1 - WEAVE['light'] / 2 + WEAVE['light'] * twill * (1 - bound))[..., None] * (1 + TAB['scuff'] * cloud(x, y))[..., None]
    return height, mixed(colour, RED, np.clip(sewn * 3, 0, 1)), np.full(x.shape, WEAVE['rough']), 0.6 * (1 - bound)


def rim(x: Floats, y: Floats, wide: float, tall: float) -> tuple[Floats, Floats]:
    left, low = np.minimum(x, wide - x), np.minimum(y, tall - y)
    return np.minimum(left, low), np.where(low < left, x, y)


def flap(x: Floats, y: Floats, wide: float, tall: float) -> Sheet:
    edge, along = rim(x, y, wide, tall)
    sewn = thread(edge - TAB['seam'], along)
    height = -TAB['drop'] * (1 - ease(0, TAB['edge'], edge)) - TAB['groove'] * np.exp(-((edge - TAB['seam']) / TAB['wide']) ** 2) + BOUND['raise'] * 2 * sewn
    colour = toned(x.shape, BLACK) * (1 + TAB['scuff'] * cloud(y, x))[..., None]
    return height, mixed(colour, RED, np.clip(sewn * 3, 0, 1)), np.full(x.shape, TAB['rough']), np.clip(sewn * 3, 0, 1)


def badge(x: Floats, y: Floats, wide: float, tall: float) -> Sheet:
    edge, _ = rim(x, y, wide, tall)
    across, up = x - wide / 2, y - tall / 2
    bar = np.zeros(x.shape)
    for at, wide_ in LABEL['bars']:
        off = np.abs(across - at + up * LABEL['lean'])
        bar = np.maximum(bar, (1 - ease(wide_ - LABEL['soft'], wide_ + LABEL['soft'], off)) * (1 - ease(LABEL['tall'] - LABEL['soft'], LABEL['tall'] + LABEL['soft'], np.abs(up))))
    height = -LABEL['drop'] * (1 - ease(0, LABEL['edge'], edge)) - LABEL['frame_deep'] * np.exp(-((edge - LABEL['frame']) / LABEL['frame_wide']) ** 2) + LABEL['raise'] * bar
    return height, mixed(toned(x.shape, RED), CREAM, bar), np.full(x.shape, LABEL['rough']), np.ones(x.shape)


KINDS = {'strap': webbing, 'tab': flap, 'label': badge}


def drawn(kind: str, cols: int, rows: int) -> Sheet:
    wide, tall = SIZE[kind]
    y, x = np.mgrid[0:rows, 0:cols] + 0.5
    return KINDS[kind](x / cols * wide, y / rows * tall, wide, tall)
