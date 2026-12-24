from __future__ import annotations
from math import pi, radians, tan
import numpy as np
from ostro_kit import Mesh, Skin, both, ease, joined, outward, rounded, shell, slab
from ostro_rear import BEZEL, FENCE, FIN, FINS, FLAP, LIP, PLATE, RAIN, STAND, STAND_FOOT, THIRD, TIP, TRAY, WING, Part, bar, facing

EDGE_X = [0, .113, .253, .392, .506, .550]
EDGE_Y = [.2325, .2520, .2780, .3050, .3300, .3300]
EDGE_Z = [-2.184, -2.184, -2.177, -2.159, -2.144, -2.120]
AIRFOIL = (.2969, -.1260, -.3516, .2843, -.1015)


def edge_at(x: np.ndarray | float) -> tuple[np.ndarray, np.ndarray]:
    return np.interp(np.abs(x), EDGE_X, EDGE_Y), np.interp(np.abs(x), EDGE_X, EDGE_Z)


def roof_at(x: np.ndarray | float, z: np.ndarray | float) -> np.ndarray:
    high, back = edge_at(x)
    share = np.clip((np.asarray(z) - back) / (TRAY['front'] - back), 0, 1)
    top = high - TRAY['drop']
    return TRAY['floor'] + (top - TRAY['floor']) * (1 - share) ** 1.3


def diffuser() -> list[Part]:
    x = np.linspace(-TRAY['half'], TRAY['half'], 25)
    high, back = edge_at(x)
    rows = [np.stack([x, high + .010, back + .016], 1), np.stack([x, high - TRAY['drop'] + .003, back + .008], 1), np.stack([x, high - TRAY['drop'], back + .011], 1)]
    for share in np.linspace(0, 1, TRAY['rows'])[1:]:
        z = back + .011 + (TRAY['front'] - back - .011) * share
        rows.append(np.stack([x, roof_at(x, z), z], 1))
    tray = facing(shell(np.array(rows), False), (0, -1, -.4))
    z = np.linspace(FENCE['front'], -2.095, 9)
    side = [(FENCE['front'], FENCE['foot']), *((float(k), float(roof_at(TRAY['half'], k)) + .006) for k in z), (-2.112, .315), (-2.122, .215), (-2.150, .150), (-2.150, FENCE['foot'] + .012), (-2.138, FENCE['foot'])]
    fence = slab(side, 0, FENCE['thick'], .0018, lambda spots, level: np.stack([np.full(len(spots), TRAY['half'] - .003 + level), spots[:, 1], spots[:, 0]], 1))
    fins = []
    for place in FINS:
        high, back = edge_at(place)
        z = np.linspace(FIN['front'], float(back) + .030, 8)
        side = [(FIN['front'], FIN['foot']), *((float(k), float(roof_at(place, k)) + .004) for k in z), (float(back) - .006, float(high) - .040), (float(back) - .034, FIN['foot'] + .050), (float(back) - .034, FIN['foot'] + .014), (float(back) - .022, FIN['foot'])]
        fins.append(slab(side, -FIN['thick'] / 2, FIN['thick'] / 2, .0018, lambda spots, level: np.stack([np.full(len(spots), place + level), spots[:, 1], spots[:, 0]], 1)))
    return [('Tray', 'Undertray', tray), ('Fences', 'Undertray', both(fence)), ('Fins', 'Undertray', both(joined(fins)))]


def rain_light() -> list[Part]:
    half, low, high, turn = RAIN['half'], RAIN['low'], RAIN['high'], RAIN['round']
    back = lambda y: BEZEL['face'] - RAIN['proud'] - (y - TIP['at'][1]) * TIP['shear'] * BEZEL['shear']
    corners = rounded([(-half - RAIN['side'], high, turn), (half + RAIN['side'], high, turn), (half + RAIN['slim'], low, turn), (-half - RAIN['slim'], low, turn)])
    case = slab(corners, 0, RAIN['deep'], .0025, lambda spots, level: np.column_stack([spots, back(spots[:, 1]) + level]))
    x = np.linspace(-half, half, 3)
    cores = [bar(np.stack([x, np.full(3, y), np.full(3, back(y))], 1), [(.0012, 0), (.0006, .0030), (-.004, .0030), (-.004, -.0030), (.0006, -.0030)]) for y in RAIN['rows']]
    lens = [bar(np.stack([x * 1.03, np.full(3, y), np.full(3, back(y))], 1), [(.0002, .0058), (-.004, .0058), (-.004, -.0058), (.0002, -.0058)]) for y in RAIN['rows']]
    return [('RainCase', 'Shell', case), ('RainCores', 'TailCore', joined(cores)), ('RainLens', 'Taillight', joined(lens))]


def deck_edge(skin: Skin, x: float) -> np.ndarray:
    for z in np.arange(-2.2, -1.7, .003):
        found = skin.hit((x, z), 1, -1, 1.02)
        if found is not None and found[0][1] > .78 and found[1][1] > .6:
            return found[0]
    raise ValueError(f'no deck at {x}')


def deck_lip(skin: Skin) -> list[Part]:
    places = np.linspace(-LIP['half'], LIP['half'], LIP['steps'])
    edge = np.array([deck_edge(skin, float(np.clip(x, -LIP['end'], LIP['end']))) for x in places])
    edge = (edge + edge[::-1] * (-1, 1, 1)) / 2
    calm = np.array([np.average(edge, axis=0, weights=np.exp(-((places - x) / LIP['calm']) ** 2)) for x in places])
    rows = []
    for x, (_, high, deep) in zip(places, calm):
        grow = float(ease((LIP['half'] - abs(x)) / LIP['taper'])) * (1 - LIP['least']) + LIP['least']
        rise, back, thick = LIP['rise'] * grow, LIP['back'] * grow, LIP['thick'] * grow
        rows.append([(x, high + up, deep - out) for out, up in ((-.014 - .032 * grow, -.004), (-.010 - .022 * grow, .0016), (-.006, .0020 + .0035 * grow), (back, rise + .0008), (back + .0015, rise - thick), (.004, -.006), (-.012, -.010))])
    return [('DeckLip', 'Accent', outward(shell(np.array(rows), True, (True, True))))]


def wing_rows(half: float, steps: int, scale: float = 1) -> tuple[np.ndarray, np.ndarray]:
    turn = np.linspace(0, pi, WING['around'] // 2 + 1)
    walk = (1 + np.cos(turn)) / 2
    thick = 5 * WING['thick'] * sum(k * walk ** power for k, power in zip(AIRFOIL, (.5, 1, 2, 3, 4))) + .0035 * walk
    sag = -WING['camber'] * 4 * walk * (1 - walk)
    upper, lower = np.stack([walk, sag + thick], 1), np.stack([walk, sag - thick], 1)[::-1][1:]
    loop = np.vstack([upper, lower])
    rows, tails = [], []
    for x in np.linspace(-half, half, steps):
        share = (x / WING['half']) ** 2
        chord = WING['chord'] + (WING['tip'] - WING['chord']) * share
        y, z = WING['y'] - WING['bow'] * share, WING['z'] + .042 * share - WING['chord'] / 2 + chord / 2
        lift = tan(radians(WING['lift'] - 2.5 * share))
        rows.append(np.stack([np.full(len(loop), x), y + (loop[:, 1] + lift * (loop[:, 0] - .5)) * chord, z + (.5 - loop[:, 0]) * chord], 1))
        tails.append((x, y + lift * .5 * chord, z - .5 * chord))
    return np.array(rows), np.array(tails)


def wing(skin: Skin) -> list[Part]:
    rows, tails = wing_rows(WING['half'], WING['steps'])
    plane = outward(shell(rows, True, (True, True), 60))
    flap = bar(tails + (0, 0, .001), [(.0005, -.003), (FLAP['thick'], -.001), (FLAP['thick'] + .001, FLAP['tall']), (.001, FLAP['tall'] + .001), (-.004, .001)])
    _, middle = wing_rows(THIRD['half'], 9)
    third = bar(middle + (0, FLAP['tall'] * .52, 0), [(FLAP['thick'] + .0022, -THIRD['tall'] * .8), (FLAP['thick'] + .0026, THIRD['tall'] * .8), (FLAP['thick'] + .0012, THIRD['tall']), (.0015, THIRD['tall']), (.0015, -THIRD['tall']), (FLAP['thick'] + .0008, -THIRD['tall'])])
    y, z = tails[-1][1] - .012, WING['z'] + .042
    side = rounded([(z + ahead, y + up, .010) for ahead, up in PLATE['corners']], True, .8)
    plate = slab(side, WING['half'] - .001, WING['half'] + PLATE['thick'], .0014, lambda spots, level: np.stack([np.full(len(spots), level), spots[:, 1], spots[:, 0]], 1))
    stand, foot = stands(skin)
    return [('Wing', 'Accent', joined([plane, flap])), ('EndPlates', 'Accent', both(plate)), ('ThirdLight', 'BrakeLens', third), ('Stands', 'Trim', both(joined([stand, foot])))]


def stands(skin: Skin) -> tuple[Mesh, Mesh]:
    x = STAND['x']

    def deck(z: float) -> float:
        found = skin.hit((x, z), 1, -1, 1.0)
        return float(found[0][1]) if found else .86

    corners = [(z, deck(z) - .003 if y < .87 else y, radius) for z, y, radius in STAND['corners']]
    line = rounded(corners, True, .35)
    stand = slab(line, x - STAND['thick'] / 2, x + STAND['thick'] / 2, .002, lambda spots, level: np.stack([np.full(len(spots), level), spots[:, 1], spots[:, 0]], 1))
    ends = STAND_FOOT['long']
    side = [(ends[0], deck(ends[0]) - .004), (ends[1], deck(ends[1]) - .004), (ends[1] - .006, deck(ends[1]) + STAND_FOOT['tall']), (ends[0] + .006, deck(ends[0]) + STAND_FOOT['tall'])]
    foot = slab(side, x - STAND_FOOT['half'], x + STAND_FOOT['half'], .002, lambda spots, level: np.stack([np.full(len(spots), level), spots[:, 1], spots[:, 0]], 1))
    return stand, foot
