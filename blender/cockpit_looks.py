from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Look:
    colour: tuple[float, float, float]
    rough: float = 1.0
    metal: float = 0.0
    picture: str = ''
    tile: float = 1.0
    bump: float = 1.0
    blend: bool = False
    raw: bool = False
    glow: float = 0.0
    nap: bool = False


RED = (0.50, 0.022, 0.012)
LOOKS: dict[str, Look] = {
    'Suede': Look((0.072, 0.071, 0.076), picture='suede', tile=0.285, nap=True),
    'Headliner': Look((0.165, 0.161, 0.160), picture='suede', tile=0.24, nap=True),
    'Leather': Look((0.400, 0.170, 0.066), picture='leather', tile=0.30, bump=1.3),
    'LeatherDark': Look((0.054, 0.050, 0.049), picture='leather', tile=0.30, bump=1.3),
    'LeatherWheel': Look((0.034, 0.032, 0.032), rough=0.90, picture='leather', tile=0.20, bump=1.3),
    'Carbon': Look((0.060, 0.062, 0.066), picture='carbon', tile=0.0624),
    'CarbonBlade': Look((0.055, 0.057, 0.061), picture='carbon', tile=0.0468),
    'Brushed': Look((0.52, 0.525, 0.54), metal=1.0, picture='brushed', tile=0.16),
    'Metal': Look((0.60, 0.60, 0.62), rough=0.27, metal=1.0),
    'MetalDark': Look((0.115, 0.117, 0.124), rough=0.40, metal=1.0),
    'Accent': Look(RED, rough=0.42),
    'Mark': Look(RED, rough=0.50),
    'CoverRed': Look((0.46, 0.014, 0.008), rough=0.20),
    'Bone': Look((0.62, 0.58, 0.49), rough=0.50),
    'Plastic': Look((0.018, 0.018, 0.019), rough=0.62),
    'VaneBlack': Look((0.016, 0.016, 0.017), rough=0.40),
    'Gloss': Look((0.006, 0.006, 0.007), rough=0.10),
    'Rubber': Look((0.013, 0.013, 0.013), rough=0.74),
    'Carpet': Look((0.030, 0.030, 0.033), picture='cloth', tile=0.10, nap=True),
    'StitchAccent': Look((0.66, 0.045, 0.022), rough=0.72, picture='stitch', blend=True, raw=True),
    'StitchLeather': Look((0.80, 0.68, 0.47), rough=0.72, picture='stitch', blend=True, raw=True),
    'StitchDark': Look((0.115, 0.113, 0.118), rough=0.80, picture='stitch', blend=True, raw=True),
    'StitchCross': Look((0.66, 0.045, 0.022), rough=0.72, picture='cross', blend=True, raw=True),
    'Glove': Look((1.0, 1.0, 1.0), picture='glove', raw=True),
    'GloveCuff': Look((0.60, 0.525, 0.405), picture='leather', tile=0.20, bump=1.3),
    'Strap': Look((0.066, 0.065, 0.070), picture='suede', tile=0.16, nap=True),
    'Sleeve': Look((0.062, 0.062, 0.066), picture='cloth', tile=0.133, nap=True),
    'Led': Look((0.05, 0.045, 0.04), rough=0.30, raw=True, glow=0.5),
    'DialMain': Look((0.78, 0.71, 0.56), rough=0.72, raw=True, glow=0.2),
    'DialLeft': Look((0.78, 0.71, 0.56), rough=0.72, raw=True, glow=0.2),
    'DialRight': Look((0.78, 0.71, 0.56), rough=0.72, raw=True, glow=0.2),
    'Needle': Look((0.72, 0.050, 0.012), rough=0.45, glow=0.3),
    'Screen': Look((0.010, 0.011, 0.013), rough=0.16, raw=True, glow=0.3),
    'MirrorGlass': Look((0.75, 0.78, 0.80), rough=0.03, metal=1.0, raw=True),
    'Paint': Look((0.68, 0.16, 0.035), rough=0.30),
    'PanelGap': Look((0.008, 0.008, 0.008), rough=0.80),
    'Windscreen': Look((1.0, 1.0, 1.0), rough=0.05, raw=True, blend=True),
    'SideWindow': Look((1.0, 1.0, 1.0), rough=0.05, raw=True, blend=True),
}

GAUGES = {'DialMain': (0.0, 0.0, 0.5, 1.0), 'DialLeft': (0.5, 0.0, 0.25, 0.5), 'DialRight': (0.75, 0.0, 0.25, 0.5), 'Screen': (0.5, 0.5, 0.5, 0.328125)}
ALONE = ('Glove', 'MirrorGlass', 'Windscreen', 'SideWindow')
KINDS = {'plain': 0, 'nap': 1, 'lamp': 2, 'needle': 3, 'paint': 4}
FIXED = ('Column',)


def group_of(part: str, material: str) -> tuple[str, str]:
    if material in ALONE:
        return part, material
    if material in GAUGES:
        return part, 'Gauges'
    if part == 'Shell':
        return part, 'Body'
    home = 'Cabin' if part in FIXED else part
    return ('Seams' if home == 'Cabin' else home, 'Stitch') if LOOKS[material].blend else (home, 'Trim')


def kind_of(material: str) -> int:
    named = {'Led': 'lamp', 'Needle': 'needle', 'Paint': 'paint'}
    return KINDS[named.get(material, 'nap' if LOOKS[material].nap else 'plain')]
