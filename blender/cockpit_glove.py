from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from cockpit_hands import ART, WRIST, knuckle_line, reach, stub_frame, thumb_back, thumb_pad
from cockpit_shape import Floats, ease
from cockpit_skeleton import FINGERS, Hand, load_hand, outward
from cockpit_strap import drawn

SIZE = 2048
CREAM, PAD, RED, THREAD = (0.44, 0.360, 0.254), (0.050, 0.050, 0.053), (0.50, 0.030, 0.018), (0.30, 0.225, 0.145)
GRIME = np.array([0.105, 0.082, 0.060])
SEAM = {'deep': 0.62, 'wide': 0.72, 'lip': 0.27, 'far': 1.8, 'spread': 1.0}
PAD_EDGE = 12.0
STITCH = {'pitch': 3.7, 'long': 0.66, 'half': 0.52, 'high': 0.42, 'blunt': 4, 'sink': 0.6, 'cover': 3, 'rough': 0.78}
PERFORATE = {'pitch': 4.4, 'radius': 0.80, 'row': 0.866, 'v_start': (3.5, 5.0), 'v_stop': (20.0, 21.5), 'u_start': (-14, -12), 'u_stop': (30, 32), 'soft_in': 0.25, 'soft_out': 0.2, 'deep': 0.75}
BLEED = 14
TINY = 1e-9
MM = 1000
FILL = {'edge': 1e-3, 'digits': 5}
NOISE = {'octaves': 3, 'waves': 7, 'finer': 1.9, 'turn': 6.28, 'fade': 1.7, 'swing': 3.2}
CREASE = {
    'wide': 0.060, 'octaves': 2, 'wide_bend': 2.6, 'fine': 0.021, 'fine_bend': 0.55, 'sharp': 24, 'edge': (-0.30, 0.85), 'patch': 0.030,
    'first': ((0.10, 0.94, 0.30), 0.0098, 31), 'second_share': 0.85, 'second': ((0.20, 0.52, -0.80), 0.0135, 51), 'web': 0.024, 'bend': 0.0125,
    'small': ((0.05, 0.86, 0.50), 0.0046, 71), 'small_cuff': 0.8, 'small_start': (0.026, 0.046), 'deep': 0.44, 'deep_web': 0.60, 'deep_cuff': 0.34, 'cuff': (0.022, 0.044),
    'small_deep': 0.36,
}
GLOVE = {'top': (-0.05, 0.40), 'border': 26, 'wrist': (0.050, 0.056), 'border_seam': 1.15, 'rough': 0.56, 'pad_rough': 0.90, 'rough_span': (0.3, 1)}
SIDE_SEAM = {'along': 0.8, 'across': 0.75, 'off': 2.5}
KNUCKLE = {'soft_in': 0.6, 'soft_out': 0.2, 'thread': 2.1, 'end': 0.3, 'split': 0.55, 'split_wide': 0.8, 'split_start': 4.5, 'split_stop': 2.5}
FINGER_PAD = {'first_start': 0.50, 'first_stop': 0.74, 'first_wide': 5.8, 'second_start': 0.40, 'second_stop': 0.66, 'second_wide': 5.0, 'soft_in': 0.5, 'soft_out': 0.3, 'seam': 0.7}
JOINT_RIB = {'long': 5.2, 'blunt': 4, 'aside': (7.5, 10.5), 'high': 0.34, 'pitch': 2.5, 'fold': 0.80, 'fold_wide': 1.3}
THUMB_RIB = {'high': 0.36, 'pitch': 2.6, 'long': 5.6, 'blunt': 4, 'off': (13, 18)}
BACK_SEAM = {'runs': (((0.047, -0.001), (-0.0185, -0.0035)), ((0.047, 0.021), (-0.0165, 0.0325))), 'steps': 14, 'bow': 0.0022, 'threads': (-1.9, 1.9)}
THUMB_PATCH = {'soft_in': 0.5, 'soft_out': 0.3, 'seam': 0.8}
THUMB_HOLES = {'from': 0.12, 'to': 0.78, 'wide': 9.5, 'soft': 1.5, 'pitch': 4.0, 'radius': 0.72, 'deep': 0.7}
GATHER = {'counts': ((15, 1.7, 0.6), (10, 1.2, 0.5)), 'noise': (0.034, 61, 2), 'sharp': 5, 'deep': 0.95, 'puff': 0.55, 'reach': (9.0, 15.0), 'runs': (5, 1.3), 'end': 4.0, 'dirt': 0.42}
LUMPS = {'high': 0.16, 'noise': (0.013, 33, 2)}
DYE = {'mottle': 0.05, 'noise': (0.05, 35, 2), 'warm': [1.0, 0.992, 0.975]}
GRIP = {'palm': (0.05, 0.55), 'edge': (-0.5, 0.7), 'noise': (0.030, 41), 'smooth': 0.07}
BETWEEN = {'facing': (0.40, 0.88), 'from': (0.028, 0.046), 'dirt': 0.55}
WORN = {'knuckle': 0.34, 'knuckle_wide': 7.0, 'side': 0.36, 'side_facing': (0.20, 0.62), 'side_from': (-0.035, -0.015), 'edge': (-0.55, 0.65), 'noise': (0.022, 83, 3)}
DIRT = {
    'border': 0.72, 'border_wide': 2.3, 'crease': 0.72, 'crease_least': 0.42, 'wrinkle': 0.62, 'holes': 0.80, 'pad': 0.50, 'pad_wide': 1.4, 'patch': 0.20,
    'patch_edge': (0.0, 1.1), 'patch_noise': (0.044, 43), 'grip': 0.34, 'bends': 0.34, 'span': (0, 0.90), 'dark': 0.30, 'light': 0.70, 'rough': 0.12, 'rough_full': 1.4,
}
LEATHER = {'size': 1024, 'wide': 300, 'white': 1.7, 'red': 1.6, 'level': 40, 'calm_pad': 0.5, 'calm': 0.8, 'tone': 0.6}
RELIEF = {'soft': 0.7, 'share': 0.92, 'open_soft': 9, 'open': 0.55, 'open_span': (0.35, 1), 'shade': 0.72, 'light': 0.28}
SRGB = {'knee': 0.0031308, 'slope': 12.92, 'scale': 1.055, 'power': 2.4, 'drop': 0.055}


def fill(hand: Hand) -> tuple[Floats, Floats, Floats]:
    place, face = np.zeros((SIZE, SIZE, 3)), np.zeros((SIZE, SIZE, 3))
    cover = np.zeros((SIZE, SIZE), bool)
    out = outward(hand.points, hand.faces)
    for tri, uv in zip(hand.faces, hand.uv * SIZE):
        low, high = np.floor(uv.min(0)).astype(int), np.ceil(uv.max(0)).astype(int) + 1
        x0, y0, x1, y1 = max(low[0], 0), max(low[1], 0), min(high[0], SIZE), min(high[1], SIZE)
        if x1 <= x0 or y1 <= y0:
            continue
        y, x = np.mgrid[y0:y1, x0:x1] + 0.5
        a, b, c = uv
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(area) < TINY:
            continue
        w1 = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area
        w2 = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area
        w0 = 1 - w1 - w2
        inside = (w0 >= -FILL['edge']) & (w1 >= -FILL['edge']) & (w2 >= -FILL['edge'])
        share = np.stack([w0, w1, w2], -1)[inside]
        place[y0:y1, x0:x1][inside] = share @ hand.points[tri]
        face[y0:y1, x0:x1][inside] = share @ out[tri]
        cover[y0:y1, x0:x1] |= inside
    return place, face, cover


def edges(hand: Hand) -> list[tuple[Floats, Floats]]:
    count: dict[tuple, list] = {}
    for uv in hand.uv.round(FILL['digits']):
        for i in range(3):
            a, b = tuple(uv[i]), tuple(uv[(i + 1) % 3])
            count.setdefault((min(a, b), max(a, b)), []).append((np.array(a), np.array(b)))
    return [pair[0] for pair in count.values() if len(pair) == 1]


def edge_distance(lines: list[tuple[Floats, Floats]], most: int, scale: float) -> Floats:
    big = Image.new('F', (SIZE, SIZE), float(most))
    pen = ImageDraw.Draw(big)
    for wide in range(most * 2, 0, -1):
        for a, b in lines:
            pen.line([tuple(a * SIZE), tuple(b * SIZE)], fill=wide / 2, width=wide)
            r = wide / 2
            pen.ellipse([a[0] * SIZE - r, a[1] * SIZE - r, a[0] * SIZE + r, a[1] * SIZE + r], fill=wide / 2)
    return np.asarray(big, float) * scale


def groove(far: Floats, share: float | Floats = 1.0) -> Floats:
    return share * (-SEAM['deep'] * np.exp(-(far / SEAM['wide']) ** 2) + SEAM['lip'] * np.exp(-((far - SEAM['far']) / SEAM['spread']) ** 2))


def sewn(off: Floats, along: Floats, share: float | Floats = 1.0) -> Floats:
    beat = np.abs((along / STITCH['pitch']) % 1 - 0.5) / (STITCH['long'] / 2)
    end = np.sqrt(np.clip(1 - np.clip(beat, 0, 1) ** STITCH['blunt'], 0, 1))
    return np.sqrt(np.clip(1 - (off / STITCH['half']) ** 2, 0, 1)) * end * (beat < 1) * share


def noise(place: Floats, size: float, seed: int, octaves: int = NOISE['octaves']) -> Floats:
    rng, total = np.random.default_rng(seed), np.zeros(place.shape[:-1])
    for k in range(octaves):
        for _ in range(NOISE['waves']):
            way = rng.normal(size=3)
            total += np.sin(place @ (way / np.linalg.norm(way)) * 2 * np.pi / (size / NOISE['finer'] ** k) + rng.uniform(0, NOISE['turn'])) / NOISE['fade'] ** k
    return total / NOISE['swing']


def wrinkles(place: Floats, way: tuple[float, float, float], pitch: float, seed: int) -> Floats:
    lean = np.array(way) / np.linalg.norm(way)
    bend = noise(place, CREASE['wide'], seed, CREASE['octaves']) * CREASE['wide_bend'] + noise(place, CREASE['fine'], seed + 1, CREASE['octaves']) * CREASE['fine_bend']
    line = np.clip(np.cos(place @ lean * 2 * np.pi / pitch + bend), 0, 1) ** CREASE['sharp']
    return line * ease(*CREASE['edge'], noise(place, CREASE['patch'], seed + 2, CREASE['octaves']))


def run_along(points: Floats, line: Floats) -> Floats:
    far, best, made = 0.0, np.full(len(points), np.inf), np.zeros(len(points))
    for a, b in zip(line[:-1], line[1:]):
        way = b - a
        size = float(np.linalg.norm(way))
        raw = (points - a) @ way / size
        d = np.linalg.norm(points - a - np.clip(raw, 0, size)[:, None] * way / size, axis=1)
        made = np.where(d < best, far + np.clip(raw, 0, size), made)
        best = np.minimum(best, d)
        far += size
    return made


def spread(picture: Floats, cover: Floats) -> Floats:
    made, known = picture.copy(), cover.copy()
    for _ in range(BLEED):
        total, count = np.zeros_like(made), np.zeros(known.shape)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(known, step, axis)
            total += np.roll(made, step, axis) * near[..., None]
            count += near
        fresh = ~known & (count > 0)
        made[fresh] = total[fresh] / count[fresh][:, None]
        known |= fresh
    return made


def thumb_holes(hand: Hand, thumb: list[Floats], points: Floats) -> Floats:
    back, base, way = hand.rest['thumb-phalanx-proximal'][:3, 1], thumb[0], thumb[1] - thumb[0]
    long = float(np.linalg.norm(way))
    along = way / long
    side = np.cross(along, back)
    u, v = (points - base) @ along * MM, (points - base) @ (side / np.linalg.norm(side)) * MM
    row = np.round(u / (THUMB_HOLES['pitch'] * PERFORATE['row']))
    dv = v / THUMB_HOLES['pitch'] - 0.5 * (row % 2)
    hole = np.hypot(u - row * THUMB_HOLES['pitch'] * PERFORATE['row'], (dv - np.round(dv)) * THUMB_HOLES['pitch'])
    start, stop, soft = THUMB_HOLES['from'] * long * MM, THUMB_HOLES['to'] * long * MM, THUMB_HOLES['soft']
    field_ = ease(start - soft, start + soft, u) * (1 - ease(stop - soft, stop + soft, u)) * (1 - ease(THUMB_HOLES['wide'] - soft, THUMB_HOLES['wide'] + soft, np.abs(v)))
    return (1 - ease(THUMB_HOLES['radius'] - PERFORATE['soft_in'], THUMB_HOLES['radius'] + PERFORATE['soft_out'], hole)) * field_


def gathers(points: Floats) -> tuple[Floats, Floats]:
    side, up, way = stub_frame()
    off = points - np.array(WRIST['at'])
    turn, away = np.arctan2(off @ up, off @ side), -(off @ way) * MM
    drift = noise(points, *GATHER['noise'])
    short, more = GATHER['reach']
    count, phase = GATHER['runs']
    window = 1 - ease(-GATHER['end'], short + more * (0.5 + 0.5 * np.sin(turn * count + phase)), away)
    valley = np.zeros(len(points))
    for waves, bend, share in GATHER['counts']:
        valley = np.maximum(valley, share * np.clip(np.cos(turn * waves + drift * bend), 0, 1) ** GATHER['sharp'])
    top = max(share for _, _, share in GATHER['counts'])
    return valley / top * window, (1 - valley / top) * window


def dressed(sheets: dict[str, Floats], cover: Floats) -> None:
    for kind, (left, high, right, low) in ART.items():
        x0, y0, x1, y1 = (int(round(v * SIZE)) for v in (left, high, right, low))
        place = np.s_[y0 - BLEED // 2:y1 + BLEED // 2, x0 - BLEED // 2:x1 + BLEED // 2]
        made = drawn(kind, x1 - x0, y1 - y0)
        for name, values in zip(('height', 'colour', 'rough', 'calm'), made):
            grown = np.pad(values, ((BLEED // 2, BLEED // 2), (BLEED // 2, BLEED // 2), *((0, 0),) * (values.ndim - 2)), mode='edge')
            sheets[name][place] = grown.reshape(sheets[name][place].shape)
        cover[place] = True


def paint(scans: dict[str, Floats], to: Path) -> None:
    from cockpit_cloth import level, normal, packed, save, slopes, soft, tilt
    hand = load_hand()
    place, face, cover = fill(hand)
    where = np.flatnonzero(cover.reshape(-1))
    p, n = place.reshape(-1, 3)[where], face.reshape(-1, 3)[where]
    n = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), TINY)
    mm = p * MM
    flat = p[:, 1:3]
    area = np.linalg.norm(np.cross(hand.points[hand.faces[:, 1]] - hand.points[hand.faces[:, 0]], hand.points[hand.faces[:, 2]] - hand.points[hand.faces[:, 0]]), axis=1).sum() / 2
    first, second = hand.uv[:, 1] - hand.uv[:, 0], hand.uv[:, 2] - hand.uv[:, 0]
    drawn = np.abs(first[:, 0] * second[:, 1] - first[:, 1] * second[:, 0]).sum() / 2
    scale = float(np.sqrt(area / drawn)) / SIZE * MM
    top = ease(*GLOVE['top'], n[:, 0])
    border = edge_distance(edges(hand), GLOVE['border'], scale).reshape(-1)[where]
    wrist = ease(*GLOVE['wrist'], p[:, 1])

    height = groove(border, GLOVE['border_seam']) * (1 - wrist)
    colour = np.tile(np.array(CREAM), (len(p), 1))
    rough = np.full(len(p), GLOVE['rough'])
    line = np.where(n[:, 0] > 0, mm[:, 1] * SIDE_SEAM['along'] + mm[:, 2] * SIDE_SEAM['across'], mm[:, 1] * SIDE_SEAM['along'] - mm[:, 2] * SIDE_SEAM['across'])
    side_thread = sewn(border - SIDE_SEAM['off'], line) * (1 - wrist)
    cream_thread, red_thread = side_thread, np.zeros(len(p))

    knuckles = knuckle_line(hand)
    near = reach(flat, knuckles) * MM
    way = run_along(flat, knuckles) * MM
    pad = (1 - ease(PAD_EDGE - KNUCKLE['soft_in'], PAD_EDGE + KNUCKLE['soft_out'], near)) * top
    height += groove(np.abs(near - PAD_EDGE), top)
    red_thread = np.maximum(red_thread, sewn(near - PAD_EDGE + KNUCKLE['thread'], way + np.where((way < KNUCKLE['end']) | (way > run_along(knuckles[-1:], knuckles)[0] * MM - KNUCKLE['end']), mm[:, 1], 0), top))
    joints = [run_along(hand.rest[f'{f}-finger-phalanx-proximal'][None, 1:3, 3], knuckles)[0] * MM for f in FINGERS]
    for a, b in zip(joints[:-1], joints[1:]):
        height -= KNUCKLE['split'] * np.exp(-((way - (a + b) / 2) / KNUCKLE['split_wide']) ** 2) * pad * (1 - ease(PAD_EDGE - KNUCKLE['split_start'], PAD_EDGE - KNUCKLE['split_stop'], near))

    for f in FINGERS:
        knee, joint, last = (hand.rest[f'{f}-finger-phalanx-{k}'][1:3, 3] for k in ('proximal', 'intermediate', 'distal'))
        for a, b, wide in ((knee + (joint - knee) * FINGER_PAD['first_start'], knee + (joint - knee) * FINGER_PAD['first_stop'], FINGER_PAD['first_wide']), (joint + (last - joint) * FINGER_PAD['second_start'], joint + (last - joint) * FINGER_PAD['second_stop'], FINGER_PAD['second_wide'])):
            d = reach(flat, np.stack([a, b])) * MM
            pad = np.maximum(pad, (1 - ease(wide - FINGER_PAD['soft_in'], wide + FINGER_PAD['soft_out'], d)) * top)
            height += groove(np.abs(d - wide), FINGER_PAD['seam'] * top)
        for at, ahead in ((joint, joint - knee), (last, last - joint)):
            axis = ahead / np.linalg.norm(ahead)
            s, aside = (flat - at) @ axis * MM, np.abs((flat - at) @ np.array([-axis[1], axis[0]])) * MM
            window = np.exp(-(s / JOINT_RIB['long']) ** JOINT_RIB['blunt']) * (1 - ease(*JOINT_RIB['aside'], aside))
            height += window * (JOINT_RIB['high'] * np.sin(np.pi * s / JOINT_RIB['pitch']) ** 2 * top - JOINT_RIB['fold'] * np.exp(-(s / JOINT_RIB['fold_wide']) ** 2) * (1 - top))
    thumb = [hand.rest[f'thumb-{k}'][:3, 3] for k in ('metacarpal', 'phalanx-proximal', 'phalanx-distal', 'tip')]
    for at, ahead in ((thumb[1], thumb[1] - thumb[0]), (thumb[2], thumb[2] - thumb[1])):
        axis = ahead / np.linalg.norm(ahead)
        rel = p - at
        s = rel @ axis * MM
        off = np.linalg.norm(rel - (rel @ axis)[:, None] * axis, axis=1) * MM
        height += THUMB_RIB['high'] * np.sin(np.pi * s / THUMB_RIB['pitch']) ** 2 * np.exp(-(s / THUMB_RIB['long']) ** THUMB_RIB['blunt']) * (1 - ease(*THUMB_RIB['off'], off))

    for start, stop in BACK_SEAM['runs']:
        seam = np.stack([np.linspace(start[0], stop[0], BACK_SEAM['steps']), np.linspace(start[1], stop[1], BACK_SEAM['steps']) + BACK_SEAM['bow'] * np.sin(np.linspace(0, np.pi, BACK_SEAM['steps']))], -1)
        d, s = reach(flat, seam) * MM, run_along(flat, seam) * MM
        height += groove(d, top * (1 - pad))
        for off in BACK_SEAM['threads']:
            signed = np.where((flat - seam[0]) @ np.array([-(stop[1] - start[1]), stop[0] - start[0]]) > 0, d, -d)
            cream_thread = np.maximum(cream_thread, sewn(signed - off, s, top * (1 - pad)))
    u, v = mm[:, 1], mm[:, 2]
    row = np.round(u / (PERFORATE['pitch'] * PERFORATE['row']))
    dv = v / PERFORATE['pitch'] - 0.5 * (row % 2)
    hole = np.hypot(u - row * PERFORATE['pitch'] * PERFORATE['row'], (dv - np.round(dv)) * PERFORATE['pitch'])
    middle = ease(*PERFORATE['v_start'], v) * (1 - ease(*PERFORATE['v_stop'], v)) * ease(*PERFORATE['u_start'], u) * (1 - ease(*PERFORATE['u_stop'], u)) * top * (1 - pad)
    pierced = (1 - ease(PERFORATE['radius'] - PERFORATE['soft_in'], PERFORATE['radius'] + PERFORATE['soft_out'], hole)) * middle
    height -= PERFORATE['deep'] * pierced
    back, patch = thumb_back(hand, n), thumb_pad(hand, p) * MM
    pad = np.maximum(pad, (1 - ease(-THUMB_PATCH['soft_in'], THUMB_PATCH['soft_out'], patch)) * back)
    height += groove(np.abs(patch), THUMB_PATCH['seam'] * back)
    pierced = np.maximum(pierced, thumb_holes(hand, thumb, p) * back * (1 - pad))
    height -= THUMB_HOLES['deep'] * thumb_holes(hand, thumb, p) * back * (1 - pad)
    cream_thread = cream_thread * (1 - pad)
    valley, puff = gathers(p)
    height += (GATHER['puff'] * puff - GATHER['deep'] * valley) * (1 - pad)

    crease = np.maximum(wrinkles(p, *CREASE['first']), CREASE['second_share'] * wrinkles(p, *CREASE['second']))
    web = np.exp(-(np.linalg.norm(p - (thumb[1] + hand.rest['index-finger-phalanx-proximal'][:3, 3]) / 2, axis=1) / CREASE['web']) ** 2)
    bends = np.zeros(len(p))
    for at in [thumb[1], thumb[2], *(hand.rest[f'{f}-finger-phalanx-{k}'][:3, 3] for f in FINGERS for k in ('intermediate', 'distal'))]:
        bends = np.maximum(bends, np.exp(-(np.linalg.norm(p - at, axis=1) / CREASE['bend']) ** 2))
    wrinkle = wrinkles(p, *CREASE['small']) * np.clip(web + bends + CREASE['small_cuff'] * ease(*CREASE['small_start'], p[:, 1]), 0, 1) * (1 - pad)
    height -= crease * (CREASE['deep'] + CREASE['deep_web'] * web + CREASE['deep_cuff'] * ease(*CREASE['cuff'], p[:, 1])) * (1 - pad) + CREASE['small_deep'] * wrinkle
    height += LUMPS['high'] * noise(p, *LUMPS['noise']) * (1 - pad)

    threads = np.maximum(cream_thread, red_thread)
    height = height * (1 - STITCH['sink'] * (threads > 0)) + STITCH['high'] * threads
    colour = colour * (1 + DYE['mottle'] * noise(p, *DYE['noise']))[:, None] * np.array(DYE['warm'])
    colour = colour * (1 - pad[:, None]) + np.array(PAD) * pad[:, None]
    rough = rough * (1 - pad) + GLOVE['pad_rough'] * pad
    grip = ease(*GRIP['palm'], -n[:, 0]) * ease(*GRIP['edge'], noise(p, *GRIP['noise']))
    dirt = DIRT['border'] * np.exp(-(border / DIRT['border_wide']) ** 2) * (1 - wrist) + DIRT['crease'] * crease * (DIRT['crease_least'] + web) + DIRT['wrinkle'] * wrinkle + DIRT['holes'] * pierced + GATHER['dirt'] * valley + DIRT['pad'] * np.exp(-(np.abs(near - PAD_EDGE) / DIRT['pad_wide']) ** 2) * top
    dirt += (DIRT['patch'] * ease(*DIRT['patch_edge'], noise(p, *DIRT['patch_noise'])) + DIRT['grip'] * grip + DIRT['bends'] * bends) * (1 - pad)
    used = ease(*WORN['edge'], noise(p, *WORN['noise']))
    dirt += BETWEEN['dirt'] * ease(*BETWEEN['facing'], np.abs(n[:, 2])) * ease(*BETWEEN['from'], -p[:, 1]) * (1 - pad)
    dirt += WORN['knuckle'] * np.exp(-((near - PAD_EDGE) / WORN['knuckle_wide']) ** 2) * top * used * (1 - pad)
    dirt += WORN['side'] * (1 - ease(*WORN['side_facing'], np.abs(n[:, 0]))) * ease(*WORN['side_from'], p[:, 1]) * used * (1 - pad)
    dirt = np.clip(dirt, *DIRT['span'])[:, None]
    colour = colour * (1 - dirt) + GRIME * (DIRT['dark'] + DIRT['light'] * (1 - dirt)) * dirt * (1 - pad[:, None])
    rough = rough + DIRT['rough'] * np.clip(dirt[:, 0] * DIRT['rough_full'], 0, 1) - GRIP['smooth'] * grip
    for mask, tone in ((cream_thread, THREAD), (red_thread, RED)):
        share = np.clip(mask * STITCH['cover'], 0, 1)[:, None]
        colour, rough = colour * (1 - share) + np.array(tone) * share, rough * (1 - share[:, 0]) + STITCH['rough'] * share[:, 0]

    sheets = {'height': np.zeros((SIZE, SIZE, 1)), 'colour': np.zeros((SIZE, SIZE, 3)), 'rough': np.zeros((SIZE, SIZE, 1)), 'calm': np.zeros((SIZE, SIZE, 1))}
    for name, values in (('height', height), ('colour', colour), ('rough', rough), ('calm', np.clip(threads * STITCH['cover'], 0, 1) + pad * LEATHER['calm_pad'])):
        sheets[name].reshape(SIZE * SIZE, -1)[where] = values.reshape(len(where), -1)
    dressed(sheets, cover)
    relief = spread(sheets['height'], cover)[..., 0]
    size = LEATHER['size']
    rows, cols = np.mgrid[0:SIZE, 0:SIZE]
    step = scale / (LEATHER['wide'] / size)
    grain = slopes(scans['leather_white_nor_gl'], LEATHER['white']) + slopes(scans['leather_red_03_nor_gl'], LEATHER['red'])
    grain = grain[(rows * step).astype(int) % size, (cols * step).astype(int) % size]
    tone = level(scans['leather_white_diff'], LEATHER['level'])[(rows * step).astype(int) % size, (cols * step).astype(int) % size]
    save(to, 'glove_normal', normal(tilt(soft(relief, RELIEF['soft']), scale) * RELIEF['share'] + grain * (1 - LEATHER['calm'] * np.clip(sheets['calm'], 0, 1))))
    open_ = np.clip(1 + (relief - soft(relief, RELIEF['open_soft'])) * RELIEF['open'], *RELIEF['open_span'])
    linear = spread(sheets['colour'], cover) * (tone ** LEATHER['tone'])[..., None] * (RELIEF['shade'] + RELIEF['light'] * open_)[..., None]
    save(to, 'glove_colour', np.where(linear < SRGB['knee'], linear * SRGB['slope'], SRGB['scale'] * np.maximum(linear, 0) ** (1 / SRGB['power']) - SRGB['drop']))
    save(to, 'glove_orm', packed(np.clip(spread(sheets['rough'], cover)[..., 0], *GLOVE['rough_span']), 0.0, open_))
