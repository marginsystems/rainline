import { CAR, collideWithWalls, followTrack, type CarState, type CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import type { Track } from '../track.ts';
import { driveCar, finishCarStep } from './drive.ts';
import { profile } from './garage.ts';

const RACE = { roughDrag: 0.22, wetGrip: 0.81 } as const;

export function raceDrive(car: CarState, input: CarInput, dt: number, wetness: number, offRoad: boolean, draft = 0) {
  const grip = offRoad ? profile.grass : profile.road;
  const pressure = input.throttle * smoothstep(...CAR.compressorBand, car.rpm);
  car.turbo = damp(car.turbo, pressure, pressure > car.turbo ? CAR.spoolRate : CAR.ventRate, dt);
  return driveCar(car, input, offRoad, dt, {
    tune: profile.tune, handling: profile.handling, draft, roughDrag: RACE.roughDrag,
    vehicleGrip: { ...grip, tyreAcceleration: grip.tyreAcceleration * lerp(1, RACE.wetGrip, clamp(wetness, 0, 1)) },
  });
}

export function stepCircuitCar(car: CarState, input: CarInput, track: Track, dt: number, wetness: number, draft: number): void {
  const offRoad = Math.abs(car.lateral) > track.halfWidth + track.kerbWidth;
  const drive = raceDrive(car, input, dt, wetness, offRoad, draft);
  followTrack(car, track, car.trackIndex);
  collideWithWalls(car, track, dt);
  finishCarStep(car, input, offRoad, drive, dt, true, profile.tune);
}
