import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import type { KitNote } from '../../src/world/mirage/kit.ts';
import { openPack } from '../../src/world/mirage/pack.ts';
import type { GlbPart } from './kit.ts';
import { writeKit } from './kit.ts';

type Pair = readonly [number, number];
type Triple = readonly [number, number, number];
type Cell = readonly [number, number, number, number];

export interface CrownForm {
  readonly middle: Pair;
  readonly radius: number;
  readonly top: number;
  readonly rim: number;
  readonly cushions: number;
  readonly thick: Pair;
  readonly wide: Pair;
  readonly loose: number;
  readonly seed: number;
}

export interface Cushion {
  readonly at: Triple;
  readonly half: Triple;
}

interface Step {
  readonly cards: number;
  readonly size: Pair;
  readonly stray: number;
  readonly fans: readonly Cell[];
}

interface Growth {
  readonly drawn: { readonly base: number; readonly sink: number; readonly thick: number };
  readonly forms: Readonly<Record<FormName, CrownForm>>;
  readonly steps: Readonly<Record<StepName, Step>>;
  readonly tops: readonly Cell[];
  readonly fanShare: number;
  readonly canopy: number;
  readonly up: number;
}

export const FORMS = ['a', 'b'] as const;
export const STEPS = ['near', 'mid', 'far', 'speck'] as const;
export type FormName = typeof FORMS[number];
export type StepName = typeof STEPS[number];

const PINE_TUFTS: readonly Cell[] = [[0.3008, 0.4775, 0.4376, 0.6182], [0.3789, 0.2949, 0.5116, 0.4356]], OLIVE_TWIGS: readonly Cell[] = [[0.0654, 0, 0.1748, 0.1797], [0.0654, 0.1826, 0.1748, 0.3623], [0.0686, 0.3652, 0.1716, 0.5449]], OLIVE_MASS: Cell = [0.5313, 0.2813, 0.6563, 0.4219];

export const CUSHIONS = {
  folder: 'public/mirage/flora',
  grown: {
    umbrella: {
      drawn: { base: 6.6, sink: 0.15, thick: 0.45 },
      forms: {
        a: { middle: [0.7, 0.1], radius: 4.9, top: 11, rim: 9.5, cushions: 24, thick: [0.7, 1.05], wide: [1, 1.65], loose: 0.38, seed: 11 },
        b: { middle: [-0.95, -0.2], radius: 4.1, top: 10, rim: 8, cushions: 19, thick: [0.75, 1.15], wide: [1, 1.55], loose: 0.42, seed: 29 },
      },
      steps: {
        near: { cards: 4000, size: [0.5, 0.78], stray: 0.1, fans: PINE_TUFTS },
        mid: { cards: 2890, size: [0.47, 0.72], stray: 0.1, fans: PINE_TUFTS },
        far: { cards: 755, size: [0.82, 1.12], stray: 0.03, fans: PINE_TUFTS },
        speck: { cards: 92, size: [2.2, 2.8], stray: 0, fans: PINE_TUFTS },
      },
      tops: [[0.405, 0.6237, 0.5325, 0.7512], [0.447, 0.4411, 0.5745, 0.5686]], fanShare: 0.6, canopy: 0.45, up: 0.35,
    },
    olive: {
      drawn: { base: 0, sink: 0, thick: 0 },
      forms: {
        a: { middle: [0.15, 0], radius: 2.1, top: 3.85, rim: 2.2, cushions: 15, thick: [0.5, 0.78], wide: [0.6, 0.95], loose: 0.3, seed: 5 },
        b: { middle: [-0.1, -0.1], radius: 1.85, top: 3.3, rim: 1.95, cushions: 13, thick: [0.46, 0.72], wide: [0.58, 0.9], loose: 0.3, seed: 17 },
      },
      steps: {
        near: { cards: 3650, size: [0.34, 0.56], stray: 0.1, fans: OLIVE_TWIGS },
        mid: { cards: 1180, size: [0.48, 0.74], stray: 0.08, fans: [...OLIVE_TWIGS, OLIVE_MASS, OLIVE_MASS] },
        far: { cards: 280, size: [0.86, 1.22], stray: 0.03, fans: [OLIVE_MASS] },
        speck: { cards: 37, size: [1.5, 2], stray: 0, fans: [OLIVE_MASS] },
      },
      tops: [OLIVE_MASS], fanShare: 0.85, canopy: 0.35, up: 0.3,
    },
  } satisfies Readonly<Record<string, Growth>>,
  layout: { spiral: 2.39996, stir: 0.7, reach: 0.84, first: 0.4, fall: 2.1, narrow: [1.08, 0.82], flat: [1.12, 0.85], oval: [0.85, 1.1], squeeze: 0.94 },
  place: { low: -0.55, crowd: 0.8, strays: [1, 1.16], shell: [0.68, 1.02], buried: 0.72, tries: 12 },
  stance: { fan: [0.55, 0.4, 0.55], top: 0.8, lift: 0.25 },
  roof: { up: 0.32, out: 2.2 },
  shade: { dark: 0.05, sink: 0.8, sides: [0.05, 0.95], beside: { from: 1.35, to: 0.7, share: 0.58 }, above: { deep: 1.6, from: 1.15, to: 0.4, share: 0.34 }, inner: { from: 0.6, to: 1, least: 0.75 } },
  sway: 0.8,
} as const;

export type GrownName = keyof typeof CUSHIONS.grown;
const isGrown = (name: string): name is GrownName => name in CUSHIONS.grown, isForm = (name: string): name is FormName => FORMS.some((form) => form === name), isStep = (name: string): name is StepName => STEPS.some((step) => step === name);
export const grownNames = (): GrownName[] => Object.keys(CUSHIONS.grown).filter(isGrown);

const LOTS = { add: 0x6d2b79f5, whole: 4294967296, each: 97 } as const;

function lots(seed: number): () => number {
  let state = seed;
  return () => {
    state = state + LOTS.add | 0;
    let mixed = Math.imul(state ^ state >>> 15, 1 | state);
    mixed = mixed + Math.imul(mixed ^ mixed >>> 7, 61 | mixed) ^ mixed;
    return ((mixed ^ mixed >>> 14) >>> 0) / LOTS.whole;
  };
}

const unit = ([x, y, z]: Triple): Triple => {
  const long = Math.hypot(x, y, z) || 1;
  return [x / long, y / long, z / long];
};
const cross = ([ax, ay, az]: Triple, [bx, by, bz]: Triple): Triple => [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
const between = ([from, to]: Pair, share: number): number => lerp(from, to, share);

export function asStored(species: GrownName, height: number): number {
  const { base, sink, thick } = CUSHIONS.grown[species].drawn, low = base * (1 - sink);
  return height > low ? base + (height - low) / (1 + thick) : height / (1 - sink);
}

export function cushionsOf(form: CrownForm): Cushion[] {
  const draw = lots(form.seed), { spiral, stir, reach, first, fall, narrow, flat, oval, squeeze } = CUSHIONS.layout;
  return Array.from({ length: form.cushions }, (_, i): Cushion => {
    const share = Math.sqrt((i + first) / form.cushions), away = form.radius * reach * share, angle = i * spiral + (draw() - 0.5) * stir;
    const wide = between(form.wide, draw()) * between(narrow, share), tall = between(form.thick, draw()) * between(flat, share), high = lerp(form.top, form.rim, share ** fall) + (draw() - 0.5) * form.loose * 2;
    return { at: [form.middle[0] + Math.cos(angle) * away, high, form.middle[1] + Math.sin(angle) * away * squeeze], half: [wide, tall, wide * between(oval, draw())] };
  });
}

const depthIn = ([x, y, z]: Triple, { at, half }: Cushion): number => Math.hypot((x - at[0]) / half[0], (y - at[1]) / half[1], (z - at[2]) / half[2]);

export function openTo(spot: Triple, own: number, cushions: readonly Cushion[]): number {
  const { beside, above } = CUSHIONS.shade;
  return cushions.reduce((open, cushion, i) => {
    if (i === own) return open;
    const { at, half } = cushion, over = clamp((at[1] - spot[1]) / (half[1] * above.deep), 0, 1), across = Math.hypot((spot[0] - at[0]) / half[0], (spot[2] - at[2]) / half[2]);
    return open * (1 - beside.share * (1 - smoothstep(beside.to, beside.from, depthIn(spot, cushion)))) * (1 - above.share * over * (1 - smoothstep(above.to, above.from, across)));
  }, 1);
}

export function growCrown(species: GrownName, name: FormName, step: StepName): GlbPart {
  const { forms, steps, tops, fanShare, canopy, up }: Growth = CUSHIONS.grown[species], form = forms[name], { cards, size, stray, fans } = steps[step], { place, stance, roof: above, shade } = CUSHIONS, cushions = cushionsOf(form);
  const draw = lots(form.seed * LOTS.each + STEPS.indexOf(step)), weights = cushions.map(({ half }) => half[0] * half[2] + (half[0] + half[2]) * half[1]), whole = weights.reduce((sum, weight) => sum + weight, 0);
  const position: number[] = [], normals: number[] = [], uv: number[] = [], colour: number[] = [], index: number[] = [];
  for (let made = 0, tries = 0; made < cards && tries < cards * place.tries; tries++) {
    let left = draw() * whole, own = 0;
    while (own < cushions.length - 1 && left > (weights[own] ?? 0)) left -= weights[own++] ?? 0;
    const cushion = cushions[own];
    if (!cushion) continue;
    const { at, half } = cushion, high = lerp(place.low, 1, draw() ** place.crowd), turn = draw() * Math.PI * 2, flat = Math.sqrt(1 - high * high), way: Triple = [Math.cos(turn) * flat, high, Math.sin(turn) * flat];
    const reach = draw() < stray ? between(place.strays, draw()) : between(place.shell, Math.sqrt(draw())), spot: Triple = [at[0] + way[0] * half[0] * reach, at[1] + way[1] * half[1] * reach, at[2] + way[2] * half[2] * reach];
    if (cushions.some((other, i) => i !== own && depthIn(spot, other) < place.buried)) continue;
    const out = unit([way[0] / half[0], way[1] / half[1], way[2] / half[2]]), wide = between(size, draw()), fan = draw() < fanShare, kinds = fan ? fans : tops, cell = kinds[Math.floor(draw() * kinds.length)];
    const wild = unit([draw() - 0.5, draw() - 0.5, draw() - 0.5]);
    if (!cell) continue;
    const face = fan ? wild : unit([out[0] + wild[0] * stance.top, out[1] + wild[1] * stance.top, out[2] + wild[2] * stance.top]);
    const tall = fan ? unit([out[0] + wild[0] * stance.fan[0], out[1] + wild[1] * stance.fan[1] + up, out[2] + wild[2] * stance.fan[2]]) : unit(cross(face, wild));
    const side = unit(cross(tall, face)), ratio = (cell[2] - cell[0]) / (cell[3] - cell[1]), across = wide / 2 * Math.min(1, ratio), along = wide / 2 * Math.min(1, 1 / ratio), lift = fan ? along * stance.lift : 0, first = position.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const x = spot[0] + side[0] * a * across + tall[0] * (b * along + lift), y = spot[1] + side[1] * a * across + tall[1] * (b * along + lift), z = spot[2] + side[2] * a * across + tall[2] * (b * along + lift);
      const puff = unit([(x - at[0]) / half[0] ** 2, (y - at[1]) / half[1] ** 2, (z - at[2]) / half[2] ** 2]), roof = unit([(x - form.middle[0]) / form.radius ** 2 * above.out, above.up, (z - form.middle[1]) / form.radius ** 2 * above.out]);
      const level = clamp((y - at[1]) / half[1] * 0.5 + 0.5, 0, 1), open = lerp(shade.dark, 1, clamp(lerp(1 - shade.sink, 1, smoothstep(...shade.sides, level)) * openTo([x, y, z], own, cushions) * lerp(shade.inner.least, 1, smoothstep(shade.inner.from, shade.inner.to, reach)), 0, 1));
      position.push(x, asStored(species, y), z);
      normals.push(...unit([lerp(puff[0], roof[0], canopy), lerp(puff[1], roof[1], canopy), lerp(puff[2], roof[2], canopy)]));
      uv.push(a < 0 ? cell[0] : cell[2], b > 0 ? cell[1] : cell[3]);
      colour.push(open, CUSHIONS.sway, 1, 1);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    made++;
  }
  return { name: `${species}-${name}-${step}`, material: 'leaf', index: Uint32Array.from(index), position: Float32Array.from(position), normal: Float32Array.from(normals), uv: Float32Array.from(uv), colour: Float32Array.from(colour) };
}

export function withCushions(parts: readonly GlbPart[]): GlbPart[] {
  return parts.map((part) => {
    const [species = '', form = '', step = ''] = part.name.split('-');
    return isGrown(species) && part.material === 'leaf' && isForm(form) && isStep(step) ? growCrown(species, form, step) : part;
  });
}

export function readKit(path: string): GlbPart[] {
  const file = readFileSync(path), pack = openPack<KitNote>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
  return pack.note.pieces.map(({ name, material, low, high, uvLow, uvHigh, toned }, i): GlbPart => {
    const place = pack.part(`${i}p`), way = pack.part(`${i}n`), flat = pack.part(`${i}t`), count = place.length / 4, open = (value: number, from = 0, to = 0): number => from + value / 65535 * (to - from);
    return {
      name, material, index: Uint32Array.from(pack.part(`${i}i`)),
      position: Float32Array.from({ length: count * 3 }, (_, at) => open(place[Math.floor(at / 3) * 4 + at % 3] ?? 0, low[at % 3], high[at % 3])),
      normal: Float32Array.from({ length: count * 3 }, (_, at) => (way[Math.floor(at / 3) * 4 + at % 3] ?? 0) / 127),
      uv: Float32Array.from({ length: count * 2 }, (_, at) => open(flat[at] ?? 0, uvLow[at % 2], uvHigh[at % 2])),
      colour: toned ? Float32Array.from(pack.part(`${i}c`), (value) => value / 255) : null,
    };
  });
}

const [, script] = process.argv;
if (script?.endsWith('coast/cushions.ts')) {
  await MeshoptDecoder.ready;
  for (const name of grownNames()) console.log(name, JSON.stringify(await writeKit(withCushions(readKit(join(CUSHIONS.folder, `${name}.bin`))), join(CUSHIONS.folder, `${name}.bin`))));
}
