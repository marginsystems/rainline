import type * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { mergeAll, tinted } from './deck-build.ts';
import { washed, type Shade } from './draw-truss.ts';
import type { Triple } from './solid.ts';
import { Steelwork } from './steelwork.ts';
import { acrossOn, alongOn, railOn, spotOn, waysOf } from './way-deck.ts';

export const DRAW_FOOT = {
  lies: 0.32,
  turns: 0.7,
  comb: { reach: 0.42, every: 0.5, gap: 0.04, laps: 0.03, under: 0.002 },
  high: 0.018,
  thick: 0.05,
  bed: { high: 0.006, laps: 0.02 },
  kerb: 0.06,
  sheet: 2.5,
  edge: { flat: 0.5, dark: 0.25 },
  tone: { sheet: [0.13, 0.135, 0.145], tooth: [0.15, 0.155, 0.165], bed: [0.014, 0.014, 0.015] },
} as const;

const UP: Triple = [0, 1, 0], shaded: Shade = (_x, _y, _z, _nx, ny) => (ny > DRAW_FOOT.edge.flat ? 1 : DRAW_FOOT.edge.dark);

export interface DrawFoot {
  readonly lies: THREE.BufferGeometry | null;
  readonly turns: THREE.BufferGeometry | null;
}

export function buildFoot(main: Track, base: number): DrawFoot {
  const { track: sky } = waysOf(main).sky, { lies, turns, comb, high, thick, bed, kerb, sheet, tone } = DRAW_FOOT, left = railOn(main, base, 1) + kerb, right = -railOn(main, base, -1) - kerb;
  const [x, y, z] = spotOn(sky, base, 0), across = acrossOn(sky, base), along = alongOn(sky, base), at = (on: number, lateral: number, top: number): Triple => [x + along[0] * on + across[0] * lateral, y + top - thick / 2, z + along[2] * on + across[2] * lateral];
  const over = (work: Steelwork, from: number, to: number, top: number): void => {
    work.member(at((from + to) / 2, left, top), at((from + to) / 2, right, top), { wide: to - from, deep: thick, up: UP, metres: sheet });
  };
  const teeth = (work: Steelwork, from: number, to: number, first: number): void => {
    for (let lateral = left - first * comb.every; lateral > right + comb.every / 4; lateral -= comb.every) work.member(at(from, lateral, high - comb.under), at(to, lateral, high - comb.under), { wide: comb.every / 2 - comb.gap, deep: thick, up: UP });
  };
  const still = { sheet: new Steelwork(), tooth: new Steelwork(), bed: new Steelwork() }, moves = { sheet: new Steelwork(), tooth: new Steelwork() };
  over(still.sheet, -comb.reach - lies, -comb.reach, high);
  over(still.bed, -comb.reach - bed.laps, 0, bed.high);
  teeth(still.tooth, -comb.reach - comb.laps, -comb.gap, 0.25);
  over(moves.sheet, 0, turns, high);
  teeth(moves.tooth, comb.laps, comb.gap - comb.reach, 0.75);
  return { lies: washed(mergeAll([tinted(still.sheet, tone.sheet), tinted(still.tooth, tone.tooth), tinted(still.bed, tone.bed)]), shaded), turns: washed(mergeAll([tinted(moves.sheet, tone.sheet), tinted(moves.tooth, tone.tooth)]), shaded) };
}
