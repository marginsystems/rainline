import type * as THREE from 'three';
import type { CarState } from '../sim/car.ts';
import { mod } from '../sim/math.ts';
import type { CourseDrive } from '../sim/mirage/course-drive.ts';
import type { Craft } from '../sim/mirage/craft.ts';
import { atSea, inFlight, SEA_LEVEL, SKY, type WayName } from '../sim/mirage/sky-way.ts';
import { locate, sampleAt } from '../sim/track.ts';
import { debrisFloor } from './fx/debris-floor.ts';

export const ROAD_ROUTE = { cameraRoom: 1, slipMetres: 40 } as const;

export interface Route {
  readonly way: WayName;
  readonly along: number;
  readonly station: number;
  readonly index: number;
  readonly lateral: number;
  readonly height: number;
  readonly craft: Craft | null;
  readonly ahead: number;
  readonly split: number;
}

export interface Fronts {
  readonly lead: number;
  readonly split: number;
}

const ALONE: Fronts = { lead: 0, split: 0 };

export const wayAsked = (search: string): WayName => (new URLSearchParams(search).get('route') === 'sky' ? 'sky' : 'bridge');

const overWater = ({ way }: CourseDrive, along: number): boolean => way.name === 'sky' && (inFlight(along) || atSea(along));

export function routeOf(drive: CourseDrive, car: CarState, x: number, z: number, { lead, split }: Fronts = ALONE): Route {
  const { way, circuit, home } = drive, sample = sampleAt(circuit, car.trackIndex);
  const along = mod(sample.s + (x - sample.x) * sample.tx + (z - sample.z) * sample.tz, circuit.length), station = way.toMain(along);
  return { way: way.name, along, station, index: way === home ? car.trackIndex : Math.round(station / home.track.spacing), lateral: car.lateral, height: drive.ride.bodyY, craft: drive.ride.craft, ahead: lead, split };
}

export function confineToRoad(position: THREE.Vector3, drive: CourseDrive, car: CarState): number {
  if (overWater(drive, car.progress)) return 0;
  const { circuit } = drive, location = locate(circuit, position.x, position.z, car.trackIndex), over = Math.abs(location.lateral) - (circuit.wallOffset - ROAD_ROUTE.cameraRoom);
  if (over <= 0) return 0;
  const sample = sampleAt(circuit, location.index), side = Math.sign(location.lateral);
  position.x -= sample.nx * side * over;
  position.z -= sample.nz * side * over;
  return over;
}

export function floorUnder(x: number, z: number, drive: CourseDrive, car: CarState): number {
  const floor = debrisFloor(drive.circuit, car.trackIndex)(x, z), slipping = drive.way.name === 'sky' && car.progress >= SKY.wheels && car.progress < SKY.wheels + ROAD_ROUTE.slipMetres;
  return overWater(drive, car.progress) || slipping ? Math.max(floor, SEA_LEVEL) : floor;
}
