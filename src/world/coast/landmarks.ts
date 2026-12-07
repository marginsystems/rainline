import { locate, sampleAt, type Track } from '../../../sim/track.ts';
import type { SceneryPlacement } from '../scenery-models.ts';
import { COAST, hillHeight, type Span } from './plan.ts';

const LANDMARKS = {
  ridge: { fraction: 0.44, offset: 161, width: 225, turn: 0.48, halfX: 0.47807416, halfZ: 0.5 },
  reef: { fraction: 0.68, offset: -157, width: 102, submerged: 0.62, turn: 0.36 },
  pineGroves: [0.16, 0.33, 0.69, 0.86],
  pines: [
    { model: 'ponderosa-young', along: -14, offset: 13, width: 4.5, turn: 1.1 },
    { model: 'ponderosa-mature', along: 0, offset: 17, width: 8.3, turn: 2.2 },
    { model: 'ponderosa-seedling', along: 9, offset: 9, width: 3.5, turn: -0.8 },
    { model: 'pine', along: 16, offset: 23, width: 5.6, turn: -1.2 },
    { model: 'ponderosa-seedling', along: 21, offset: 15, width: 2.8, turn: 0.4 },
  ],
  rootSink: 0.15,
} as const;

export function coastLandmarks(track: Track, coast: Span): SceneryPlacement[] {
  const spot = (model: SceneryPlacement['model'], fraction: number, along: number, offset: number, width: number, y: number, turn: number): SceneryPlacement => {
    const index = Math.round(coast.from + fraction * (coast.to - coast.from) + along / track.spacing);
    const frame = sampleAt(track, index), lateral = offset + Math.sign(offset) * track.wallOffset;
    return { model, x: frame.x + frame.nx * lateral, z: frame.z + frame.nz * lateral,
      y, yaw: Math.atan2(frame.tx, frame.tz) + turn, width };
  };
  const { ridge, reef } = LANDMARKS;
  const mountain = spot('mountain-road', ridge.fraction, 0, ridge.offset, ridge.width, 0, ridge.turn);
  const cos = Math.cos(mountain.yaw), sin = Math.sin(mountain.yaw);
  let base = Infinity;
  for (const x of [-ridge.halfX, ridge.halfX]) {
    for (const z of [-ridge.halfZ, ridge.halfZ]) {
      const worldX = mountain.x + ridge.width * (x * cos + z * sin);
      const worldZ = mountain.z + ridge.width * (z * cos - x * sin);
      const corner = locate(track, worldX, worldZ, null);
      base = Math.min(base, hillHeight(corner.lateral - track.wallOffset));
    }
  }
  const placements = [
    { ...mountain, y: base },
    spot('beacon-reef', reef.fraction, 0, reef.offset, reef.width, COAST.seaLevel - reef.submerged, reef.turn),
  ];
  for (const fraction of LANDMARKS.pineGroves) {
    for (const { model, along, offset, width, turn } of LANDMARKS.pines) {
      placements.push(spot(model, fraction, along, offset, width, hillHeight(offset) - LANDMARKS.rootSink, turn + fraction * Math.PI));
    }
  }
  return placements;
}
