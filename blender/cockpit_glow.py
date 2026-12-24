from __future__ import annotations

import numpy as np

from cockpit_frame import side_lines
from cockpit_grip import GROWN, rim_gap
from cockpit_plan import MID, WHEEL, glass, glass_high, glass_low, wheel_frame
from cockpit_shape import Floats, ease, unit

FRONT = {'reach': 0.12, 'near': 2.10, 'deep': 0.44, 'add': 0.20}
SIDE = {'reach': 0.09, 'near': 1.70, 'deep': 0.70, 'add': 0.09}
SLEEVE = {'way': (0.0, 0.80, 0.60), 'turn': (-0.70, 0.80), 'dark': 0.45, 'lit': 1.90}
CONTACT = {'reach': 0.0040, 'dark': 0.66}
SHADOW = {'off': (0.012, 0.120, -0.062), 'wide': 0.042, 'dark': 0.46, 'ahead': (0.70, 0.76)}
UNDER = (0.35, 0.65)
SEEN = 0.08
ROUNDS = 4


def front_gap(points: Floats) -> Floats:
    s, t = np.zeros(len(points)), np.full(len(points), 0.5)
    for _ in range(ROUNDS):
        half = glass_low(np.ones(1))[0, 0] * (1 - t) + glass_high(np.ones(1))[0, 0] * t - MID
        s = np.clip((points[:, 0] - MID) / half, -1, 1)
        low, high = glass_low(s), glass_high(s)
        way = high - low
        t = np.clip(((points - low) * way).sum(1) / (way * way).sum(1), 0, 1)
    return np.linalg.norm(points - glass(s, t), axis=1)


def side_gap(points: Floats) -> Floats:
    low, high = side_lines(points[:, 1])
    way = high - low
    t = np.clip(((points - low) * way).sum(1) / (way * way).sum(1), 0, 1)
    return np.linalg.norm(points - low - way * t[:, None], axis=1)


def wheel_shadow(points: Floats) -> Floats:
    local = (points - np.array(WHEEL['at']) - np.array(SHADOW['off'])) @ wheel_frame()
    far = np.hypot(np.hypot(local[:, 0], local[:, 1]) - WHEEL['radius'], local[:, 2])
    return 1 - SHADOW['dark'] * np.exp(-(far / SHADOW['wide']) ** 2) * ease(*SHADOW['ahead'], points[:, 1])


def sided(normals: Floats, light: Floats) -> Floats:
    share = ease(*SLEEVE['turn'], normals @ unit(np.array(SLEEVE['way'])))
    return np.clip(light * (SLEEVE['dark'] + (SLEEVE['lit'] - SLEEVE['dark']) * share)[:, None], 0, 1)


def touching(points: Floats, light: Floats) -> Floats:
    gap = np.maximum(rim_gap(points / GROWN)[0] * GROWN, 0)
    return light * (1 - CONTACT['dark'] * np.exp(-gap / CONTACT['reach']))[:, None]


def graded(points: Floats, normals: Floats, light: Floats) -> Floats:
    mirrored = np.stack([2 * MID - points[:, 0], points[:, 1], points[:, 2]], -1)
    under = UNDER[0] + UNDER[1] * np.clip(-normals[:, 2], 0, 1)
    seen = np.clip(light.sum(1) / SEEN, 0, 1)
    made = light.copy()
    for pane, (gap, rule) in enumerate(((front_gap(points), FRONT), (side_gap(points), SIDE), (side_gap(mirrored), SIDE))):
        near = np.exp(-gap / rule['reach'])
        made[:, pane] = light[:, pane] * (rule['deep'] + (rule['near'] - rule['deep']) * near) + rule['add'] * near * under * seen
    return np.clip(made * wheel_shadow(points)[:, None], 0, 1)
