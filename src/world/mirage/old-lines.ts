import { smoothstep } from '../../../sim/math.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { DECK_LOOK } from './deck-skin.ts';
import { FORK_MARKS, goreSpread } from './fork-marks.ts';
import { glslNumber as n } from './glsl.ts';
import { settledAt } from './heave.ts';
import { waysOf } from './way-deck.ts';

export const OLD_LINES = {
  edge: { goes: [1195, 1203], back: [-5, -0.5] },
  lanes: { left: 1236, right: 1249, long: 3, soft: 0.25 },
  near: 0.05,
  region: [1190, 1345],
} as const;

export type Leaving = readonly [share: number, lock: number];

const STAYS: Leaving = [0, 0];

export function leavingLines(track: Track): (station: number, lateral: number) => Leaving {
  const { edge, lanes, near, region } = OLD_LINES, { gore, sky } = waysOf(track), returns = gore(SKY.nose).station + FORK_MARKS.gore.back;
  const rightOfGore = (station: number): number => {
    let along = sky.fromMain(station);
    for (let round = 0; round < 3; round++) along += station - gore(along).station;
    return gore(along).at - goreSpread(track, along);
  };
  return (station, lateral) => {
    if (station < region[0] || station > region[1] || lateral < -FORK_MARKS.old + near) return STAYS;
    const lock = settledAt(FORK_MARKS.wave, station);
    if (Math.abs(lateral - FORK_MARKS.old) < near) return [smoothstep(edge.goes[0], edge.goes[1], station) * (1 - smoothstep(returns + edge.back[0], returns + edge.back[1], station)), lock];
    const from = lateral > 0 ? lanes.left : lanes.right;
    return [smoothstep(from - lanes.long, from, station) * smoothstep(-lanes.soft, lanes.soft, lateral - rightOfGore(station)), lock];
  };
}

export const LEAVING_LINE = {
  vertex: { declare: 'attribute vec2 aLeaves;\nvarying vec2 vLeaves;', body: 'vLeaves = aLeaves;' },
  declare: 'uniform float uFork;\nvarying vec2 vLeaves;',
  body: `diffuseColor.a *= 1.0 - vLeaves.x * smoothstep(vLeaves.y - ${n(DECK_LOOK.paint.comes)}, vLeaves.y, uFork);`,
} as const;
