import * as THREE from 'three';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { deckHeight, roadLift, STATION } from '../../../sim/mirage/course.ts';
import { nightShare, tilePhase, tunnelShelter, WAVES } from '../../../sim/mirage/world.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { BRIDGE } from './bridge-plan.ts';
import { LAMPS } from './finish.ts';
import { FLIGHT_LAMPS, flightLamp, inFlightLight, type Blaze, type Place } from './flight-lamps.ts';

export const CAR_LAMPS = {
  range: 34,
  decay: 1.6,
  tunnel: { power: 62, lift: 6.3, trail: 0.45, stays: 0.3, comes: 0.7, sodium: [1, 0.5, 0.16], white: [0.9, 0.97, 1] },
  street: { power: 84, lift: 7.2, lateral: 10.6, colour: [1, 0.68, 0.38], until: STATION.rampFrom + 8, fade: 48 },
  bridge: { power: 128, colour: [1, 0.93, 0.82], from: STATION.rampFrom + 8, full: STATION.rampFrom + 28, dark: [STATION.spanTo + 40, STATION.shoreFrom - 20] },
} as const;

const SURFACE = { road: roadLift, deck: deckHeight } as const;

export interface CarLamps {
  readonly group: THREE.Group;
  update(station: number, flight?: Flight | null): void;
}

export interface Flight extends Place {
  readonly along: number;
}

export interface LampSpot {
  readonly station: number;
  readonly lateral: number;
  readonly stands: keyof typeof SURFACE;
  readonly y: number;
  readonly power: number;
  readonly colour: readonly [number, number, number];
}

export function lampNear(station: number, which: 0 | 1): LampSpot {
  const place = (from: number, every: number, { trail, stays, comes } = { trail: 0, stays: 1, comes: 1 }): { at: number; share: number } => {
    const past = (station - from) / every - trail, row = Math.floor(past), share = past - row;
    return { at: from + (row + which) * every, share: which === 0 ? (1 - share) ** stays : share ** comes };
  };
  const sheltered = tunnelShelter(station);
  if (sheltered > 0) {
    const { tunnel } = CAR_LAMPS, { at, share } = place(LAMPS.spacing / 2, LAMPS.spacing, tunnel), turned = tilePhase(WAVES.tunnel, station, at), [r, g, b] = tunnel.sodium, [wr, wg, wb] = tunnel.white;
    return { station: at, lateral: 0, stands: 'road', y: tunnel.lift, power: tunnel.power * sheltered * share, colour: [r + (wr - r) * turned, g + (wg - g) * turned, b + (wb - b) * turned] };
  }
  const dark = nightShare(station);
  if (station < CAR_LAMPS.street.until) {
    const { street } = CAR_LAMPS, { at, share } = place(LAMPS.streetFrom, LAMPS.streetSpacing);
    return { station: at, lateral: street.lateral, stands: 'road', y: street.lift, power: street.power * share * dark * (1 - smoothstep(street.until - street.fade, street.until, station)), colour: street.colour };
  }
  const { bridge } = CAR_LAMPS, { at, share } = place(BRIDGE.lamps.from, BRIDGE.lamps.every);
  return { station: at, lateral: 0, stands: 'deck', y: BRIDGE.lamps.height, power: bridge.power * share * dark * smoothstep(bridge.from, bridge.full, station) * (1 - smoothstep(...bridge.dark, station)), colour: bridge.colour };
}

export function createCarLamps(track: Track, blaze: Blaze): CarLamps {
  const group = new THREE.Group(), lamps = [0, 1].map(() => new THREE.PointLight(0xffffff, 0, CAR_LAMPS.range, CAR_LAMPS.decay)), spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const sky = new THREE.Vector3(), tint = new THREE.Color();
  group.add(...lamps);
  return {
    group,
    update(station, flight = null) {
      const taken = flight ? inFlightLight(flight.along) : 0;
      lamps.forEach((lamp, i) => {
        const which = i === 0 ? 0 : 1, near = lampNear(station, which), at = mod(near.station, track.length);
        frameAlong(track, at, spot);
        lamp.position.set(spot.x + spot.nx * near.lateral, near.y + SURFACE[near.stands](at), spot.z + spot.nz * near.lateral);
        lamp.intensity = near.power;
        lamp.color.setRGB(...near.colour);
        lamp.distance = lerp(CAR_LAMPS.range, FLIGHT_LAMPS.range, taken);
        if (!flight || taken === 0) return;
        const aloft = flightLamp(which, station, flight, blaze);
        lamp.position.lerp(sky.set(...aloft.at), taken);
        lamp.color.lerp(tint.setRGB(...aloft.colour), taken);
        lamp.intensity = lerp(near.power, aloft.power, taken);
      });
    },
  };
}
