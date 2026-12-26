import type * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { deckPiles, tinted } from './deck-build.ts';
import type { DeckLamp } from './deck-lamps.ts';
import { DRAWBRIDGE } from './draw-plan.ts';
import { DRAW_TRUSS, ring, SIDES, turnedTo, washed, type Shade, type Side } from './draw-truss.ts';
import type { Triple } from './solid.ts';
import { SKIN } from './steel-skin.ts';
import { Steelwork, type MemberShape } from './steelwork.ts';
import { acrossOn, alongOn, railOn, spotOn, waysOf } from './way-deck.ts';

export const DRAW_TOWER = {
  on: [-1.6, 3.8],
  out: [1.95, 5.05],
  laps: 0.05,
  base: { over: 0.22, high: 1.05, cap: 0.28, lip: 0.12, below: 6.2, apron: [1.6, 0.5], metres: 2.2 },
  house: { high: 5.7, strip: 0.9, metres: 0.8, thick: 0.2, corner: 0.52, proud: 0.1, sill: 0.34, lips: 1.6, band: [3.72, 0.2] },
  cabin: { over: [0.16, 0.42], floor: 0.26, wall: 0.92, glass: 1.32, fascia: 0.44, roof: [0.22, 0.2], mullion: 0.14, corner: 0.24, deep: 0.14, panes: [3, 4], blinds: { every: 5, at: 3, turn: 2 } },
  door: { proud: 0.06, wide: 1.02, tall: 2.15, aside: 0.55, frame: 0.13 },
  boom: { on: 0.85, out: 0.46, box: [0.6, 0.62, 1.2], arm: [0.25, 0.16], thick: 0.14, from: 0.75, long: 7.2, bands: 8, lean: 0.03 },
  plant: { size: [1.3, 0.8, 1.5], on: 2.2 },
  mast: { on: -0.4, foot: [0.34, 0.5], post: 0.15, tall: 2.3, head: [0.3, 0.26] },
  bearing: { radius: 1.45, thick: 0.3, sides: 24, block: [2.5, 1.5], back: 0.7, cover: 1.75, plate: 0.12, round: 10 },
  lamp: { box: [0.34, 0.2, 0.3], arm: 0.1, out: 0.72, high: 4.55, inner: { on: -0.35, high: 4.7, deep: 0.13 } },
  beacon: { high: 2.65, out: 1.02, arm: 0.34, box: [0.3, 0.42, 0.24] },
  tone: { base: [0.16, 0.158, 0.152], wall: [0.185, 0.184, 0.18], stone: [0.24, 0.238, 0.23], steel: [0.25, 0.29, 0.35], trim: [0.31, 0.355, 0.42], dark: [0.05, 0.052, 0.058], roof: [0.085, 0.09, 0.1], cover: [0.34, 0.21, 0.05], door: [0.06, 0.085, 0.1], red: [0.4, 0.028, 0.02], white: [0.42, 0.42, 0.41], warm: [2.5, 1.08, 0.24], blind: [1.15, 0.52, 0.13], rest: [0.2, 0.205, 0.215] },
  wash: { gain: 3.4, metres: 2.1, facing: 1.6, above: [-0.2, 0.15], turned: 0.5, least: 0.01, street: [1.35, 0.85, 5.5], away: 0.6, glass: 0.4 },
  glow: { work: { colour: [0.52, 0.4, 0.25], metres: 2.1, beam: 1.6 }, wall: { colour: [0.4, 0.3, 0.19], metres: 1.3, beam: 1.2 }, warning: { colour: [0.62, 0.028, 0.016], metres: 2.2, beam: 2.4 }, beacon: { colour: [0.5, 0.17, 0.012], metres: 1.5, beam: 2, apart: 0.5 } },
  piles: { on: 0.8, inner: 3.2, outer: 9.1 },
} as const;

type Tone = keyof typeof DRAW_TOWER.tone;
type Span = readonly [from: number, to: number];
type Skins = readonly [side: number, top: number, bottom: number];
type Works = (tone: Tone) => Steelwork;

interface Tower {
  readonly works: Works;
  readonly along: Triple;
  readonly across: Triple;
  readonly at: (on: number, out: number, y: number) => Triple;
  readonly block: (tone: Tone, on: Span, out: Span, high: Span, skins?: Skins, metres?: number) => void;
}

interface Face {
  readonly from: readonly [on: number, out: number];
  readonly to: readonly [on: number, out: number];
  readonly on: -1 | 0 | 1;
  readonly out: -1 | 0 | 1;
}

const UP: Triple = [0, 1, 0], { plate, tower: panelled } = SKIN, PLATED: Skins = [plate, plate, plate], PANELLED: Skins = [panelled, panelled, panelled];
const { on: [NEAR, FAR], out: [INNER, OUTER] } = DRAW_TOWER, MIDDLE = (INNER + OUTER) / 2, around = (middle: number, size: number): Span => [middle - size / 2, middle + size / 2];

const facesOf = ([near, far]: Span, [inner, outer]: Span): readonly Face[] => [
  { from: [near, inner], to: [near, outer], on: -1, out: 0 }, { from: [far, inner], to: [far, outer], on: 1, out: 0 },
  { from: [near, inner], to: [far, inner], on: 0, out: -1 }, { from: [near, outer], to: [far, outer], on: 0, out: 1 },
];

function towerOn(main: Track, base: number, side: Side, works: Works): Tower {
  const { track: sky } = waysOf(main).sky, along = alongOn(sky, base), across = acrossOn(sky, base), at = (on: number, out: number, y: number): Triple => spotOn(sky, base + on, side * (railOn(main, base, side) + out), y);
  return {
    works, along, across, at,
    block(tone, [onA, onB], [outA, outB], [low, high], skins, metres) {
      const shape: MemberShape = { wide: outB - outA, deep: onB - onA, up: along, ...(skins ? { skins } : {}), ...(metres ? { metres } : {}) };
      works(tone).member(at((onA + onB) / 2, (outA + outB) / 2, low), at((onA + onB) / 2, (outA + outB) / 2, high), shape);
    },
  };
}

function base({ block }: Tower): void {
  const { laps, base: { over, high, cap, lip, below, apron: [deep, short], metres } } = DRAW_TOWER, inner = INNER - laps;
  for (const [on, out] of [[[NEAR - over, FAR + over], [inner, OUTER + over]], [[NEAR - deep, NEAR - over], [inner, OUTER - short]]] as const) {
    block('base', on, out, [SEA_LEVEL - below, high - cap], undefined, metres);
    block('stone', [on[0] - lip, on[1] + (on[1] > NEAR ? lip : 0)], [out[0] - laps, out[1] + lip], [high - cap, high]);
  }
}

function house({ works, along, across, at, block }: Tower): void {
  const { base: { high: floor }, house: { high, strip, metres, thick, corner, proud, sill, lips, band: [course, tall] }, door, laps } = DRAW_TOWER, room = corner - proud;
  for (const { from: [onA, outA], to: [onB, outB], on: byOn, out: byOut } of facesOf([NEAR, FAR], [INNER, OUTER])) {
    const long = Math.hypot(onB - onA, outB - outA), count = Math.max(1, Math.round(long / strip));
    for (let i = 0; i < count; i++) {
      const share = (i + 0.5) / count, on = lerp(onA, onB, share) - byOn * thick / 2, out = lerp(outA, outB, share) - byOut * thick / 2;
      works('wall').member(at(on, out, floor), at(on, out, high), { wide: long / count, deep: thick, up: byOn === 0 ? across : along, caps: false, metres });
    }
  }
  for (const on of [[NEAR - proud, NEAR + room], [FAR - room, FAR + proud]] as const) for (const out of [[INNER - proud / 2, INNER + room], [OUTER - room, OUTER + proud]] as const) block('stone', on, out, [floor, high], undefined, metres);
  for (const [low, top] of [[floor, floor + sill], [course, course + tall]] as const) block('stone', [NEAR - proud * lips, FAR + proud * lips], [INNER - proud, OUTER + proud * lips], [low, top]);
  const sides = around(MIDDLE + door.aside, door.wide), front: Span = [NEAR - door.proud - laps, NEAR + laps];
  block('door', [NEAR - door.proud, NEAR + laps], sides, [floor, floor + door.tall], undefined, door.tall / 3);
  for (const edge of sides) block('trim', front, around(edge, door.frame), [floor, floor + door.tall]);
  block('trim', front, [sides[0] - door.frame / 2, sides[1] + door.frame / 2], [floor + door.tall, floor + door.tall + door.frame]);
}

const cabinLevels = (): { readonly floor: number; readonly glass: Span; readonly eaves: number; readonly roof: number } => {
  const { cabin: { floor, wall, glass, fascia, roof }, house: { high } } = DRAW_TOWER, sill = high + floor + wall;
  return { floor: high, glass: [sill, sill + glass], eaves: sill + glass + fascia, roof: sill + glass + fascia + roof[0] };
};

function cabin({ works, along, across, at, block }: Tower, side: Side): void {
  const { over: [towards, beyond], floor: slab, wall, roof: [, roofOver], mullion, corner, deep, panes, blinds, glass: tall } = DRAW_TOWER.cabin, { laps } = DRAW_TOWER, { floor, glass: [sill, head], eaves, roof } = cabinLevels(), on: Span = [NEAR - beyond, FAR + beyond], out: Span = [INNER - towards, OUTER + beyond];
  block('trim', on, out, [floor, floor + slab], PLATED);
  block('steel', [on[0] + laps, on[1] - laps], [out[0] + laps, out[1] - laps], [floor + slab, sill], PANELLED, wall / 2);
  block('trim', on, out, [head, eaves], PLATED);
  block('roof', [on[0] - roofOver, on[1] + roofOver], [out[0], out[1] + roofOver], [eaves, roof]);
  facesOf(on, out).forEach(({ from: [onA, outA], to: [onB, outB], on: byOn, out: byOut }, face) => {
    const long = Math.hypot(onB - onA, outB - outA), edge = corner / long, count = panes[byOn === 0 ? 1 : 0], up = byOn === 0 ? across : along;
    const stand = (tone: Tone, share: number, back: number, wide: number, thick: number, metres?: number): void => {
      const middle = lerp(edge / 2, 1 - edge / 2, share), spot = (y: number): Triple => at(lerp(onA, onB, middle) - byOn * back, lerp(outA, outB, middle) - byOut * back, y);
      works(tone).member(spot(sill), spot(head), { wide, deep: thick, up, caps: false, ...(metres ? { metres } : {}) });
    };
    for (let i = 0; i <= count; i++) {
      const ends = i === 0 || i === count;
      if (!ends || byOut === 0) stand('trim', i / count, corner / 2, ends ? corner : mullion, corner);
      if (i < count) stand((i + face * blinds.turn + (side > 0 ? 1 : 0)) % blinds.every === blinds.at ? 'blind' : 'warm', (i + 0.5) / count, corner / 2 + deep, long * (1 - edge) / count, laps, tall / 3);
    }
  });
}

function roofTop({ at, block }: Tower): DeckLamp {
  const { plant: { size: [wide, tall, long], on }, mast, glow: { warning }, laps } = DRAW_TOWER, { roof } = cabinLevels(), [foot, footTall] = mast.foot, [head, headTall] = mast.head, top = roof + mast.tall;
  block('steel', around(on, long), around(MIDDLE, wide), [roof, roof + tall], PLATED);
  block('trim', around(mast.on, mast.post), around(MIDDLE, mast.post), [roof, top]);
  block('dark', around(mast.on, foot), around(MIDDLE, foot), [roof, roof + footTall]);
  block('dark', around(mast.on, head), around(MIDDLE, head), [top, top + headTall]);
  return { at: at(mast.on, MIDDLE, top + headTall + laps), colour: warning.colour, metres: warning.metres, lock: DRAWBRIDGE.wave.trigger, beam: warning.beam };
}

function gear({ works, along, across, at, block }: Tower): void {
  const { radius, thick, sides, block: [wide, tall], back, cover: guard, plate: lid, round } = DRAW_TOWER.bearing, { laps } = DRAW_TOWER, { pinion, out } = DRAW_TRUSS, wheel = (aside: number): Triple => turnedTo(at(0, aside, 0), along, pinion.angle, pinion.away), push = (metres: number): Triple => [across[0] * metres, 0, across[2] * metres];
  works('trim').plate(ring(at(0, INNER - thick / 2, 0), along, radius, sides), push(thick));
  block('steel', around(0, wide), [INNER - thick * back, INNER + laps * 2], [-tall, laps * 2], PLATED);
  works('dark').plate(ring(wheel(out), along, pinion.radius, pinion.sides), push(pinion.thick));
  works('dark').tube([wheel(out), wheel(INNER + laps)], pinion.shaft, round);
  works('cover').plate(ring(wheel(INNER - laps), along, pinion.radius * guard, sides), push(lid));
}

function barrier({ works, along, at, block }: Tower): void {
  const { boom, base: { high: floor }, laps } = DRAW_TOWER, [wide, long, tall] = boom.box, on = NEAR - boom.on, middle = INNER + boom.out, arm = middle - wide / 2 + boom.thick, front = on - long / 2 - boom.thick / 2 - laps / 2;
  block('steel', around(on, long), around(middle, wide), [floor, floor + tall], undefined, tall / 3);
  for (let i = 0; i < boom.bands; i++) {
    const a = i / boom.bands, b = (i + 1) / boom.bands, size = (share: number): number => lerp(boom.arm[0], boom.arm[1], share), up = (share: number): Triple => at(front, arm - Math.sin(boom.lean) * boom.long * share, floor + boom.from + Math.cos(boom.lean) * boom.long * share);
    works(i % 2 === 0 ? 'red' : 'white').member(up(a), up(b), { wide: [size(a), size(b)], deep: boom.thick, up: along, caps: i === 0 || i === boom.bands - 1 });
  }
}

function fittings({ works, at, block }: Tower, side: Side): { readonly lamps: readonly DeckLamp[]; readonly pools: readonly Triple[] } {
  const { lamp: { box: [wide, tall, long], arm, out, high, inner }, beacon, door, glow, laps } = DRAW_TOWER, hangs = NEAR - out, over = MIDDLE + door.aside, lock = DRAWBRIDGE.wave.trigger, post = NEAR - beacon.arm, beside = INNER + beacon.out;
  const hold = (on: number, aside: number, y: number): void => works('dark').member(at(on, aside, y), at(NEAR, aside, y), { wide: arm, deep: arm, up: UP });
  block('dark', around(hangs, long), around(over, wide), [high, high + tall]);
  hold(hangs, over, high + tall / 2);
  block('dark', around(inner.on, long), [INNER - inner.deep, INNER + laps], [inner.high, inner.high + tall]);
  block('dark', around(post, beacon.box[2]), around(beside, beacon.box[0]), [beacon.high, beacon.high + beacon.box[1]]);
  hold(post, beside, beacon.high + beacon.box[1] / 2);
  return {
    pools: [at(hangs, over, high), at(inner.on, INNER - inner.deep * 2, inner.high)],
    lamps: [
      { at: at(hangs, over, high - laps), colour: glow.work.colour, metres: glow.work.metres, lock, beam: glow.work.beam },
      { at: at(inner.on, INNER - inner.deep, inner.high - laps), colour: glow.wall.colour, metres: glow.wall.metres, lock, beam: glow.wall.beam },
      { at: at(post - beacon.box[2] / 2 - laps, beside, beacon.high + beacon.box[1] / 2), colour: glow.beacon.colour, metres: glow.beacon.metres, lock: DRAWBRIDGE.lamps.from, beat: side > 0 ? 0 : glow.beacon.apart, beam: glow.beacon.beam },
    ],
  };
}

function lightOn({ along, across, at }: Tower, side: Side, pools: readonly Triple[]): Shade {
  const { gain, metres, facing: soft, above: [level, up], turned, least, street: [low, high, fall], away: dim } = DRAW_TOWER.wash, [middleX, , middleZ] = at((NEAR + FAR) / 2, MIDDLE, 0);
  return (x, y, z, nx, ny, nz) => {
    const outward = ((x - middleX) * across[0] + (z - middleZ) * across[2]) * side > 0 && (nx * across[0] + nz * across[2]) * side > turned, away = nx * along[0] + nz * along[2] > turned || outward;
    return pools.reduce((light, [lampX, lampY, lampZ]) => {
      const dx = lampX - x, dy = lampY - y, dz = lampZ - z, far = Math.max(least, Math.hypot(dx, dy, dz)), facing = clamp((dx * nx + dy * ny + dz * nz) / far * soft, 0, 1);
      return light + gain * facing / (1 + (far / metres) ** 2) ** 2 * (dy > level ? 1 : up);
    }, lerp(high, low, Math.exp(-Math.max(0, y) / fall)) * (away ? dim : 1));
  };
}

export interface Towers {
  readonly parts: readonly (THREE.BufferGeometry | null)[];
  readonly lamps: readonly DeckLamp[];
}

export function buildTowers(main: Track, along: number): Towers {
  const { track: sky } = waysOf(main).sky, { tone, wash, piles } = DRAW_TOWER, { glass: [sill, head] } = cabinLevels(), rests = new Steelwork();
  const inside: Shade = (_x, y) => lerp(wash.glass, 1, clamp((y - sill) / (head - sill), 0, 1));
  deckPiles(sky, { along: along + piles.on, laterals: [-piles.outer, -piles.inner, piles.inner, piles.outer] }, rests);
  const towers = SIDES.map((side): Towers => {
    const made = new Map<Tone, Steelwork>(), works: Works = (name) => {
      const work = made.get(name) ?? new Steelwork();
      made.set(name, work);
      return work;
    };
    const tower = towerOn(main, along, side, works);
    base(tower);
    house(tower);
    cabin(tower, side);
    gear(tower);
    barrier(tower);
    const warning = roofTop(tower), { lamps, pools } = fittings(tower, side), light = lightOn(tower, side, pools);
    return { lamps: [warning, ...lamps], parts: [...made].map(([name, work]) => washed(tinted(work, tone[name]), name === 'warm' || name === 'blind' ? inside : light)) };
  });
  return { parts: [tinted(rests, tone.rest), ...towers.flatMap(({ parts }) => parts)], lamps: towers.flatMap(({ lamps }) => lamps) };
}
