import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { roadLift, ROOF, STATION } from '../../../sim/mirage/course.ts';
import { nightShare, tilePhase, tunnelShelter, WAVES } from '../../../sim/mirage/world.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { LAMPS } from './finish.ts';
import { archStation, TRAIN } from './train.ts';

export const CAR_LAMPS = {
  range: 34,
  decay: 1.6,
  tunnel: { power: 70, lift: 6.3, sodium: [1, 0.5, 0.16], white: [0.9, 0.97, 1] },
  street: { power: 84, lift: 7.2, lateral: 10.6, colour: [1, 0.68, 0.38], until: STATION.rampFrom + 8, fade: 48 },
  train: { power: 40, colour: [1, 0.74, 0.46], from: STATION.rampFrom + 8, full: STATION.rampTo },
} as const;

export interface CarLamps {
  readonly group: THREE.Group;
  update(station: number): void;
}

export interface LampSpot {
  readonly station: number;
  readonly lateral: number;
  readonly y: number;
  readonly power: number;
  readonly colour: readonly [number, number, number];
}

export function lampNear(station: number, which: 0 | 1): LampSpot {
  const place = (from: number, every: number): { at: number; share: number } => {
    const row = Math.floor((station - from) / every), share = (station - from) / every - row;
    return { at: from + (row + which) * every, share: which === 0 ? 1 - share : share };
  };
  const sheltered = tunnelShelter(station);
  if (sheltered > 0) {
    const { tunnel } = CAR_LAMPS, { at, share } = place(LAMPS.spacing / 2, LAMPS.spacing), turned = tilePhase(WAVES.tunnel, station, at), [r, g, b] = tunnel.sodium, [wr, wg, wb] = tunnel.white;
    return { station: at, lateral: 0, y: tunnel.lift, power: tunnel.power * sheltered * share, colour: [r + (wr - r) * turned, g + (wg - g) * turned, b + (wb - b) * turned] };
  }
  const dark = nightShare(station);
  if (station < CAR_LAMPS.street.until) {
    const { street } = CAR_LAMPS, { at, share } = place(LAMPS.streetFrom, LAMPS.streetSpacing);
    return { station: at, lateral: street.lateral, y: street.lift, power: street.power * share * dark * (1 - smoothstep(street.until - street.fade, street.until, station)), colour: street.colour };
  }
  const { train } = CAR_LAMPS, { at, share } = place(archStation(0), TRAIN.arch.every);
  return { station: at, lateral: 0, y: ROOF.height + TRAIN.arch.top - 2.3, power: train.power * share * dark * smoothstep(train.from, train.full, station) * (1 - smoothstep(STATION.roofTo - 20, STATION.roofTo, station)), colour: train.colour };
}

export function createCarLamps(track: Track): CarLamps {
  const group = new THREE.Group(), lamps = [0, 1].map(() => new THREE.PointLight(0xffffff, 0, CAR_LAMPS.range, CAR_LAMPS.decay)), spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  group.add(...lamps);
  return {
    group,
    update(station) {
      lamps.forEach((lamp, i) => {
        const near = lampNear(station, i === 0 ? 0 : 1);
        frameAlong(track, mod(near.station, track.length), spot);
        lamp.position.set(spot.x + spot.nx * near.lateral, near.y + roadLift(mod(near.station, track.length)), spot.z + spot.nz * near.lateral);
        lamp.intensity = near.power;
        lamp.color.setRGB(...near.colour);
      });
    },
  };
}
