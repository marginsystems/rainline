import { mod } from '../../../sim/math.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import type { Spot } from './place.ts';
import type { Tile } from './tiles.ts';

export const VIADUCT = {
  joinAt: STATION.roofFrom - 6,
  leaveAt: STATION.roofTo + 4,
  backRadius: 150,
  backSweep: 0.86,
  aheadRadius: 95,
  aheadSweep: 1.3,
  from: STATION.roofFrom - 300,
  to: STATION.roofTo + 260,
} as const;

export interface ViaductPoint {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
}

export type ViaductPath = (metres: number) => ViaductPoint;

function bendAway(run: number, radius: number, sweep: number): { along: number; across: number; turn: number } {
  const turn = Math.min(run / radius, sweep), rest = Math.max(0, run - radius * sweep);
  return { along: radius * Math.sin(turn) + rest * Math.cos(turn), across: radius * (1 - Math.cos(turn)) + rest * Math.sin(turn), turn };
}

export function viaductPath(track: Track): ViaductPath {
  const start = frameAlong(track, mod(VIADUCT.joinAt, track.length), { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const at = (along: number, across: number, turn: number): ViaductPoint => {
    const cos = Math.cos(turn), sin = Math.sin(turn), tx = start.tx * cos + start.nx * sin, tz = start.tz * cos + start.nz * sin;
    return { x: start.x + start.tx * along + start.nx * across, z: start.z + start.tz * along + start.nz * across, tx, tz, nx: start.nx * cos - start.tx * sin, nz: start.nz * cos - start.tz * sin };
  };
  return (metres) => {
    if (metres < VIADUCT.joinAt) {
      const back = bendAway(VIADUCT.joinAt - metres, VIADUCT.backRadius, VIADUCT.backSweep);
      return at(-back.along, -back.across, back.turn);
    }
    const straight = VIADUCT.leaveAt - VIADUCT.joinAt;
    if (metres <= VIADUCT.leaveAt) return at(metres - VIADUCT.joinAt, 0, 0);
    const ahead = bendAway(metres - VIADUCT.leaveAt, VIADUCT.aheadRadius, VIADUCT.aheadSweep);
    return at(straight + ahead.along, -ahead.across, -ahead.turn);
  };
}

export function tileOnViaduct(path: ViaductPath, spot: Spot): Tile {
  const at = path(spot.station);
  return {
    x: at.x + at.nx * spot.lateral, y: spot.y, z: at.z + at.nz * spot.lateral, yaw: Math.atan2(at.tx, at.tz) + (spot.turn ?? 0), lean: spot.lean ?? 0, pitch: spot.pitch ?? 0, size: spot.size,
    station: spot.station, delay: spot.delay ?? 0, seed: spot.seed ?? 0.5, side: spot.side ?? (Math.sign(spot.lateral) || 1), place: spot.place ?? [0, 0, spot.size[0], spot.size[2]],
  };
}
