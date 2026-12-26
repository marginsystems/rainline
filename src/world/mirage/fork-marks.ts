import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { DIVIDER, onMain } from './divider.ts';
import { onAsphalt } from './fork-apron.ts';
import { HEAVE, settledAt } from './heave.ts';
import { besideMain, DECK, railOn, waysOf } from './way-deck.ts';

export const FORK_MARKS = {
  wave: { ...HEAVE.waves.wall, flipMetres: 26 },
  lift: 0.009,
  step: 2,
  wide: 0.2,
  old: 6.6,
  edge: { from: 1196, leaves: 1244, inside: 8.2 },
  centre: { from: 1240, wide: 0.17, dash: 4.5, every: 12 },
  gore: { apex: 1252, beside: 0.6, back: 24 },
  hatch: { every: 2.1, thick: 0.42, lean: 0.75, ends: DIVIDER.wall - DIVIDER.cushion.long - 0.4 },
  arrows: { stations: [1206, 1231], long: 4.2, wide: 0.34, head: [1.5, 1.1], bend: 0.9 },
} as const;

type Flat = readonly [station: number, lateral: number];

class Marks {
  private readonly positions: number[] = [];
  private readonly locks: number[] = [];
  private readonly track: Track;

  constructor(track: Track) {
    this.track = track;
  }

  quad(corners: readonly [Flat, Flat, Flat, Flat]): void {
    const placed = corners.map(([station, lateral]) => onMain(this.track, station, lateral, FORK_MARKS.lift)), lock = settledAt(FORK_MARKS.wave, corners[0][0]);
    const [a, b, c, d] = placed;
    if (!a || !b || !c || !d) return;
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0;
    for (const corner of up ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) {
      this.positions.push(...corner);
      this.locks.push(lock);
    }
  }

  line(from: number, to: number, wide: number, lateralAt: (at: number) => Flat): void {
    const steps = Math.max(1, Math.ceil((to - from) / FORK_MARKS.step));
    for (let k = 0; k < steps; k++) {
      const [a, la] = lateralAt(lerp(from, to, k / steps)), [b, lb] = lateralAt(lerp(from, to, (k + 1) / steps));
      this.quad([[a, la - wide / 2], [b, lb - wide / 2], [b, lb + wide / 2], [a, la + wide / 2]]);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry(), count = this.positions.length / 3;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    geometry.setAttribute('aLock', new THREE.Float32BufferAttribute(this.locks, 1));
    return geometry;
  }
}

export const goreSpread = (track: Track, along: number): number => (waysOf(track).gore(along).half + FORK_MARKS.gore.beside) * smoothstep(FORK_MARKS.gore.apex - 6, SKY.parts + 14, along);

export function forkMarks(track: Track): THREE.BufferGeometry {
  const { wide, old, edge, centre, gore, hatch, arrows } = FORK_MARKS, ways = waysOf(track), marks = new Marks(track);
  const sky = (along: number, lateral: number): Flat => {
    const found = besideMain(track, along, lateral);
    return [found.station, found.lateral];
  };
  const untilDeck = (from: number, to: number, lateral: number): number => {
    let along = from;
    while (along < to && onAsphalt(track, Math.min(to, along + 0.25), lateral, wide / 2)) along += 0.25;
    return Math.min(to, along);
  };
  const leaves = untilDeck(edge.leaves, SKY.nose, edge.inside);
  marks.line(edge.from, leaves, wide, (along) => {
    const [station, lateral] = sky(along, edge.inside);
    return [station, lerp(old, lateral, smoothstep(edge.from, edge.leaves, along))];
  });
  for (let at = Math.ceil(centre.from / centre.every) * centre.every; at < SKY.nose; at += centre.every) {
    const starts = at - centre.dash / 2, ends = untilDeck(starts, at + centre.dash / 2, 0);
    if (ends - starts > wide) marks.line(starts, ends, centre.wide, (along) => sky(along, 0));
  }
  const spread = (along: number): number => goreSpread(track, along);
  const beside = (along: number, side: number): Flat => {
    const { station, at } = ways.gore(along);
    return [station, at + side * spread(along)];
  };
  marks.line(gore.apex, SKY.nose, wide, (along) => beside(along, 1));
  marks.line(gore.apex, SKY.nose, wide, (along) => beside(along, -1));
  const past = (along: number): Flat => sky(along, gore.beside - railOn(track, along, -1));
  let ends: number = SKY.nose;
  while (ends < SKY.climbs && past(ends)[1] + wide / 2 < DECK.road) ends += 0.25;
  marks.line(SKY.nose, ends, wide, past);
  const [nose, noseAt] = beside(SKY.nose, -1);
  marks.line(nose, nose + gore.back, wide, (station) => [station, lerp(noseAt, old, smoothstep(nose, nose + gore.back, station))]);
  for (let along: number = gore.apex + 5; along < hatch.ends; along += hatch.every) for (const side of [1, -1]) {
    const middle = ways.gore(along), after = ways.gore(along + hatch.thick), [outer, outerAt] = beside(along - spread(along) * hatch.lean, side), [next, nextAt] = beside(along - spread(along) * hatch.lean + hatch.thick, side);
    marks.quad([[middle.station, middle.at], [after.station, after.at], [next, nextAt], [outer, outerAt]]);
  }
  const { stations, long, wide: stem, head: [headLong, headWide], bend } = arrows;
  for (const station of stations) for (const [lateral, turn] of [[besideMain(track, station + 10, 0).lateral + 3, bend], [-8.6, -bend * 0.4]] as const) {
    marks.quad([[station, lateral - stem / 2], [station + long, lateral + turn - stem / 2], [station + long, lateral + turn + stem / 2], [station, lateral + stem / 2]]);
    const tip = lateral + turn * (long + headLong) / long;
    marks.quad([[station + long, lateral + turn - headWide / 2], [station + long + headLong, tip - 0.02], [station + long + headLong, tip + 0.02], [station + long, lateral + turn + headWide / 2]]);
  }
  return marks.geometry();
}
