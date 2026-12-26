import type { Craft } from './craft.ts';
import { SKY, type WayName } from './sky-way.ts';

export interface CraftCall {
  readonly text: string;
  readonly tone: 'good' | 'best';
}

export type ForkSide = 'left' | 'right';

export const CRAFT_CALLS = {
  places: [
    { along: SKY.leaps + 24, call: { text: 'Wings out', tone: 'good' } },
    { along: SKY.crosses - 16, call: { text: 'Over the bridge', tone: 'best' } },
    { along: SKY.splashes + 6, call: { text: 'Splashdown', tone: 'best' } },
    { along: SKY.wheels + 4, call: { text: 'Wheels down', tone: 'good' } },
  ],
  roll: { text: 'Barrel roll', tone: 'best' },
  rolled: 0.5,
  farthest: 24,
  fork: { lane: -4.6, from: SKY.parts - 250, until: SKY.nose - 6, laps: 1, sign: [SKY.parts - 112, SKY.parts - 25] },
  tip: { from: SKY.leaps + 74, until: SKY.crosses - 60, flights: 1 },
} as const satisfies { readonly places: readonly { readonly along: number; readonly call: CraftCall }[]; readonly roll: CraftCall; readonly [name: string]: unknown };

export interface CallPlace {
  readonly way: WayName;
  readonly along: number;
  readonly lateral: number;
  readonly craft: Pick<Craft, 'kind' | 'spin'> | null;
}

export function headedFor({ way, along, lateral }: Pick<CallPlace, 'way' | 'along' | 'lateral'>): ForkSide {
  return (along >= SKY.parts ? way === 'sky' : lateral > CRAFT_CALLS.fork.lane) ? 'left' : 'right';
}

export function forkSide(place: CallPlace, lap: number): ForkSide | null {
  const { from, until, laps, sign } = CRAFT_CALLS.fork;
  if (lap > laps || place.along < from || place.along >= until || (place.along >= sign[0] && place.along < sign[1])) return null;
  return headedFor(place);
}

export function passed(before: number, now: number): CraftCall | null {
  if (now <= before || now - before > CRAFT_CALLS.farthest) return null;
  return CRAFT_CALLS.places.find(({ along }) => before < along && now >= along)?.call ?? null;
}

export function createCraftCalls() {
  let along = Number.NaN, spun = 0, flights = 0;
  return {
    tips(place: CallPlace): boolean {
      const { from, until, flights: most } = CRAFT_CALLS.tip;
      return place.way === 'sky' && flights < most && place.along >= from && place.along < until;
    },
    step(place: CallPlace): CraftCall | null {
      const { way, craft } = place, before = along, turned = Math.abs(craft?.spin ?? 0), rolled = craft?.kind === 'plane' && turned === 0 && spun > CRAFT_CALLS.rolled;
      along = way === 'sky' ? place.along : Number.NaN;
      spun = turned;
      if (before < SKY.splashes && along >= SKY.splashes) flights++;
      return passed(before, along) ?? (rolled ? CRAFT_CALLS.roll : null);
    },
  };
}
