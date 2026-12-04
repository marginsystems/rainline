import * as THREE from 'three';
import type { CarInput, CarState } from '../../sim/car.ts';
import { clamp, smoothstep } from '../../sim/math.ts';
import { frameAlong, type Track, type TrackFrame } from '../../sim/track.ts';
import type { Traffic } from '../../sim/traffic.ts';
import { CAR_LOOK, type CarVisual } from '../world/car-model.ts';
import type { Particles } from './particles.ts';
import type { SkidMarks } from './skid-marks.ts';

export const CAR_FX = {
  tyreSmokePerSecond: 110,
  dirtPerSecond: 26,
  sprayPerSecond: 16,
  flamesPerSecond: 140,
  wreckSmokePerSecond: 22,
  wreckSmokeFromDamage: 0.45,
  smokeColour: [0.3, 0.3, 0.32],
  dirtColour: [0.24, 0.2, 0.15],
  sprayColour: [0.34, 0.38, 0.46],
  exhaustColour: [0.42, 0.42, 0.46],
  exhaustIdlePerSecond: 7,
  exhaustThrottlePerSecond: 34,
  exhaustAlpha: 0.22,
  exhaustShiftPuffs: 7,
  wreckColour: [0.06, 0.06, 0.07],
  smokeAlpha: 0.3,
  sprayAlpha: 0.07,
  wreckAlpha: 0.4,
  trafficSprayRange: 85,
  trafficSprayPerSecond: 28,
} as const;

export interface CarFxScene {
  readonly carVisual: CarVisual;
  readonly skids: SkidMarks;
  readonly smoke: Particles;
  readonly sparks: Particles;
}

export interface CarFx {
  shift(): void;
  emit(dt: number, input: CarInput, car: CarState, racing: boolean, rainStrength: number, traffic: Traffic | null, track: Track): void;
}

export function createCarFx(scene: CarFxScene): CarFx {
  const { carVisual, skids, smoke, sparks } = scene;
  const point = new THREE.Vector3();
  const sprayFrame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const debt = { smoke: 0, spray: 0, flame: 0, wreck: 0, exhaust: 0, trafficSpray: 0 };
  return {
    shift() {
      debt.exhaust += CAR_FX.exhaustShiftPuffs;
    },
    emit(dt, input, car, racing, rainStrength, traffic, track) {
        const sliding = car.drifting && car.speed > 4 ? clamp((Math.abs(car.slip) - 0.1) * 2.2, 0, 1) : 0;
        const spinning = car.wheelSpin > 0.4 ? 0.6 : 0;
        const smokeRate = car.onRoad ? Math.max(sliding, spinning) * CAR_FX.tyreSmokePerSecond : 0;
        const dirtRate = !car.onRoad ? clamp(car.speed / 20, 0, 1) * CAR_FX.dirtPerSecond : 0;
        debt.smoke += (smokeRate + dirtRate) * dt;
        debt.spray += (car.onRoad ? smoothstep(12, 45, car.speed) * CAR_FX.sprayPerSecond * rainStrength : 0) * dt;
        const rear = carVisual.wheels.filter((wheel) => wheel.rear);
        carVisual.wheels.forEach((wheel, i) => {
          carVisual.localToWorld(wheel.x, 0.05, wheel.z, point);
          const marking = car.onRoad && car.speed > 3 && (sliding > 0.15 || (wheel.rear && (input.handbrake || spinning > 0)));
          if (marking && racing) skids.mark(i, point.x, point.z, wheel.rear ? Math.max(sliding, 0.5) : sliding * 0.8);
          else skids.lift(i);
        });
        const behindRearWheel = (back: number, height: number): void => {
          const wheel = rear[Math.floor(Math.random() * rear.length)];
          if (wheel) carVisual.localToWorld(wheel.x, height, wheel.z - back, point);
        };
        while (debt.smoke >= 1) {
          debt.smoke -= 1;
          behindRearWheel(0.2, 0.2);
          smoke.spawn({
            x: point.x, y: point.y, z: point.z,
            vx: car.vx * 0.34 + (Math.random() - 0.5) * 3, vy: 0.9 + Math.random() * 1.6, vz: car.vz * 0.34 + (Math.random() - 0.5) * 3,
            life: 1.2 + Math.random() * 1.1, startSize: 1.3, endSize: 4.6 + Math.random() * 2,
            colour: car.onRoad ? CAR_FX.smokeColour : CAR_FX.dirtColour, alpha: CAR_FX.smokeAlpha,
          });
        }
        while (debt.spray >= 1) {
          debt.spray -= 1;
          behindRearWheel(0.5, 0.15);
          smoke.spawn({
            x: point.x, y: point.y, z: point.z,
            vx: car.vx * 0.55 + (Math.random() - 0.5) * 1.5, vy: 0.8 + Math.random() * 1.2, vz: car.vz * 0.55 + (Math.random() - 0.5) * 1.5,
            life: 0.5 + Math.random() * 0.4, startSize: 0.8, endSize: 2.6, colour: CAR_FX.sprayColour, alpha: CAR_FX.sprayAlpha,
          });
        }
        debt.wreck += (car.damage > CAR_FX.wreckSmokeFromDamage ? car.damage * CAR_FX.wreckSmokePerSecond : 0) * dt;
        while (debt.wreck >= 1) {
          debt.wreck -= 1;
          carVisual.localToWorld(CAR_LOOK.hood[0] + (Math.random() - 0.5) * 0.8, CAR_LOOK.hood[1], CAR_LOOK.hood[2], point);
          smoke.spawn({
            x: point.x, y: point.y, z: point.z,
            vx: car.vx * 0.4 + (Math.random() - 0.5), vy: 1.4 + Math.random() * 1.4, vz: car.vz * 0.4 + (Math.random() - 0.5),
            life: 1 + Math.random() * 0.8, startSize: 0.7, endSize: 3.2, colour: CAR_FX.wreckColour, alpha: CAR_FX.wreckAlpha,
          });
        }
        debt.exhaust += (car.boosting ? 0 : CAR_FX.exhaustIdlePerSecond + input.throttle * CAR_FX.exhaustThrottlePerSecond) * dt;
        while (debt.exhaust >= 1) {
          debt.exhaust -= 1;
          const pipe = carVisual.exhausts[Math.floor(Math.random() * carVisual.exhausts.length)];
          if (!pipe) break;
          carVisual.localToWorld(pipe.x, pipe.y, pipe.z - 0.1, point);
          const back = 1.2 + Math.random() * 1.6 + input.throttle * 2;
          smoke.spawn({
            x: point.x, y: point.y, z: point.z,
            vx: car.vx * 0.7 - Math.sin(car.yaw) * back + (Math.random() - 0.5) * 0.5, vy: 0.3 + Math.random() * 0.7, vz: car.vz * 0.7 - Math.cos(car.yaw) * back + (Math.random() - 0.5) * 0.5,
            life: 0.5 + Math.random() * 0.5, startSize: 0.22, endSize: 1 + Math.random() * 0.7, colour: CAR_FX.exhaustColour, alpha: CAR_FX.exhaustAlpha,
          });
        }
        if (traffic && rainStrength > 0.25) {
          debt.trafficSpray += CAR_FX.trafficSprayPerSecond * rainStrength * dt;
          while (debt.trafficSpray >= 1) {
            debt.trafficSpray -= 1;
            const vehicle = traffic.vehicles[Math.floor(Math.random() * traffic.vehicles.length)];
            if (!vehicle || vehicle.flying || vehicle.pace < 10 || Math.abs(vehicle.distance - car.distance) > CAR_FX.trafficSprayRange) continue;
            frameAlong(track, vehicle.distance - vehicle.body.half.z * vehicle.direction, sprayFrame);
            const side = (Math.random() < 0.5 ? -1 : 1) * vehicle.body.half.x * 0.72;
            const driftSpeed = vehicle.pace * vehicle.direction * 0.35;
            smoke.spawn({
              x: sprayFrame.x + sprayFrame.nx * (vehicle.lateral + side), y: 0.22, z: sprayFrame.z + sprayFrame.nz * (vehicle.lateral + side),
              vx: sprayFrame.tx * driftSpeed + (Math.random() - 0.5) * 1.4, vy: 0.7 + Math.random() * 1.1, vz: sprayFrame.tz * driftSpeed + (Math.random() - 0.5) * 1.4,
              life: 0.45 + Math.random() * 0.35, startSize: 0.85, endSize: 2.5, colour: CAR_FX.sprayColour, alpha: CAR_FX.sprayAlpha * 0.9,
            });
          }
        }
        debt.flame += (car.boosting ? CAR_FX.flamesPerSecond : 0) * dt;
        while (debt.flame >= 1) {
          debt.flame -= 1;
          const exhaust = carVisual.exhausts[Math.floor(Math.random() * carVisual.exhausts.length)];
          if (!exhaust) break;
          carVisual.localToWorld(exhaust.x, exhaust.y, exhaust.z, point);
          const back = 6 + Math.random() * 5;
          sparks.spawn({
            x: point.x, y: point.y, z: point.z,
            vx: car.vx - Math.sin(car.yaw) * back, vy: (Math.random() - 0.3) * 0.8, vz: car.vz - Math.cos(car.yaw) * back,
            life: 0.1 + Math.random() * 0.12, startSize: 0.55, endSize: 0.1, colour: Math.random() < 0.5 ? [0.5, 1.6, 4] : [4, 1.6, 0.4], alpha: 1,
          });
        }
    },
  };
}
