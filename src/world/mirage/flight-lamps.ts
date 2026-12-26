import type * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { nightShare } from '../../../sim/mirage/world.ts';

export const FLIGHT_LAMPS = {
  takes: [1316, 1341],
  away: 20,
  range: 42,
  tower: { at: [75.8, 54, 291.6], power: 300, colour: [0.86, 0.93, 1] },
  port: { at: [72, 34, 468], power: 130, colour: [1, 0.64, 0.32] },
  blaze: { full: 4.8, power: 360, colour: [1, 0.625, 0.333] },
} as const;

type Triple = readonly [number, number, number];

export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Blaze {
  readonly uBlaze: { readonly value: Pick<THREE.Color, 'r'> };
  readonly uBlazeAt: { readonly value: Place };
}

export interface FlightLamp {
  readonly at: Triple;
  readonly power: number;
  readonly colour: Triple;
}

const towards = (car: Place, [x, y, z]: Triple): Triple => {
  const way = [x - car.x, y - car.y, z - car.z] as const, far = Math.max(Math.hypot(...way), 1e-6);
  return [way[0] / far, way[1] / far, way[2] / far];
};

export const inFlightLight = (along: number): number => smoothstep(...FLIGHT_LAMPS.takes, along);

export function flightLamp(which: 0 | 1, station: number, car: Place, { uBlaze, uBlazeAt }: Blaze): FlightLamp {
  const { away, tower, port, blaze } = FLIGHT_LAMPS, night = nightShare(station), { x, y, z } = uBlazeAt.value;
  const sources = which === 0 ? [{ way: towards(car, tower.at), power: tower.power, colour: tower.colour }] : [
    { way: towards(car, port.at), power: port.power, colour: port.colour },
    { way: towards(car, [x, y, z]), power: blaze.power * Math.max(0, uBlaze.value.r) / blaze.full, colour: blaze.colour },
  ];
  const power = sources.reduce((sum, source) => sum + source.power, 0), mixed = (read: (source: (typeof sources)[number]) => number): number => sources.reduce((sum, source) => sum + read(source) * source.power / power, 0);
  const way: Triple = [mixed(({ way }) => way[0]), mixed(({ way }) => way[1]), mixed(({ way }) => way[2])], long = away / Math.max(Math.hypot(...way), 0.25);
  return { at: [car.x + way[0] * long, car.y + way[1] * long, car.z + way[2] * long], power: power * night, colour: [mixed(({ colour }) => colour[0]), mixed(({ colour }) => colour[1]), mixed(({ colour }) => colour[2])] };
}
