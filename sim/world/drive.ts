import { CAR, COASTING, driveCar, finishCarStep, followTrack, strikeCar, type CarDrive, type CarHandling, type CarInput, type CarState } from '../car.ts';
import { clamp, damp, wrapAngle } from '../math.ts';
import { CAR_TUNES, type CarTune } from '../tuning.ts';
import { groundHeight, pushOutOfBlocks, surfaceAt, type Push, type Surface, type World } from './world.ts';

export interface Air {
  y: number;
  vy: number;
  airborne: boolean;
  airSeconds: number;
  landed: number;
  surface: Surface;
  waterSeconds: number;
  pitch: number;
}

export const DRIVE = {
  gravity: 22,
  stepUp: 0.7,
  takeOffDrop: 0.06,
  airYawDamping: 0.6,
  airSteerYawRate: 0.5,
  airDrag: 0.02,
  airAccelRate: 8,
  hardLanding: 7,
  waterDrag: 2.6,
  sandDrag: 0.16,
  grassDrag: 0.22,
  bodyOffsets: [1.25, -1.25],
  bodyRadius: 1.05,
  wallRestitution: 0.25,
  wallScrub: 0.02,
  spinFromImpact: 0.05,
  maxBounceYawKick: 1.8,
  loopReach: 30,
  pitchPerClimb: 0.9,
  pitchDampRate: 12,
  maxPitch: 0.45,
} as const;

export const CITY_HANDLING: CarHandling = {
  handbrakeDecel: 16,
  handbrakeGrip: 2.4,
  slideSpeedKeep: 0.82,
  driftYawRate: 2.5,
  driftLateralLimit: 64,
};

export function createAir(): Air {
  return { y: 0, vy: 0, airborne: false, airSeconds: 0, landed: 0, surface: 'road', waterSeconds: 0, pitch: 0 };
}

export function placeCar(car: CarState, air: Air, x: number, z: number, yaw: number): void {
  car.x = x;
  car.z = z;
  car.yaw = yaw;
  car.vx = 0;
  car.vz = 0;
  car.yawRate = 0;
  car.steer = 0;
  car.wheelAngle = 0;
  car.kick = 0;
  car.powerOverHold = 0;
  car.grip = CAR.gripFull;
  car.drifting = false;
  car.slip = 0;
  car.speed = 0;
  car.forwardSpeed = 0;
  car.boosting = false;
  car.boostCooldown = 0;
  car.boostRechargeTime = 0;
  car.impact = 0;
  car.wallContact = false;
  car.longAccel = 0;
  car.latAccel = 0;
  air.y = 0;
  air.vy = 0;
  air.airborne = false;
  air.airSeconds = 0;
  air.waterSeconds = 0;
  air.pitch = 0;
}

function bounce(car: CarState, push: Push): void {
  car.x += push.x;
  car.z += push.z;
  car.wallContact = true;
  const into = -(car.vx * push.nx + car.vz * push.nz);
  if (into <= 0) return;
  strikeCar(car, into, -push.nx, -push.nz);
  car.vx += push.nx * into * (1 + DRIVE.wallRestitution);
  car.vz += push.nz * into * (1 + DRIVE.wallRestitution);
  const scrub = clamp(1 - into * DRIVE.wallScrub, 0.55, 1);
  car.vx *= scrub;
  car.vz *= scrub;
  const side = Math.sin(car.yaw) * push.nz - Math.cos(car.yaw) * push.nx;
  car.yawRate += clamp(side * into * DRIVE.spinFromImpact, -DRIVE.maxBounceYawKick, DRIVE.maxBounceYawKick);
}

export function collideCar(car: CarState, world: World, bottom: number): void {
  car.wallContact = false;
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  for (const offset of DRIVE.bodyOffsets) {
    const push = pushOutOfBlocks(world, car.x + fx * offset, car.z + fz * offset, DRIVE.bodyRadius, bottom);
    if (push) bounce(car, push);
  }
}

function fly(car: CarState, input: CarInput, dt: number): void {
  car.yawRate *= Math.exp(-DRIVE.airYawDamping * dt);
  car.yawRate += input.steer * DRIVE.airSteerYawRate * dt;
  car.yaw = wrapAngle(car.yaw + car.yawRate * dt);
  const keep = Math.exp(-DRIVE.airDrag * dt);
  car.vx *= keep;
  car.vz *= keep;
  car.longAccel = damp(car.longAccel, 0, DRIVE.airAccelRate, dt);
  car.x += car.vx * dt;
  car.z += car.vz * dt;
}

export function stepFreeCar(car: CarState, air: Air, input: CarInput, world: World, dt: number, tune: CarTune = CAR_TUNES.street): void {
  const x0 = car.x, z0 = car.z;
  const groundBefore = groundHeight(world, x0, z0);
  car.impact = 0;
  air.surface = surfaceAt(world, car.x, car.z);
  const offRoad = air.surface !== 'road';
  let drive: CarDrive = COASTING;
  air.landed = 0;
  if (air.airborne) {
    fly(car, input, dt);
    air.airSeconds += dt;
  } else {
    drive = driveCar(car, input, offRoad, dt, { tune, handling: CITY_HANDLING, roughDrag: air.surface === 'sand' ? DRIVE.sandDrag : DRIVE.grassDrag });
    if (air.surface === 'water') {
      const keep = Math.exp(-DRIVE.waterDrag * dt);
      car.vx *= keep;
      car.vz *= keep;
    }
  }
  const ground = groundHeight(world, car.x, car.z);
  if (!air.airborne && ground - groundBefore > DRIVE.stepUp) {
    car.x = x0;
    car.z = z0;
    const nx = car.vx, nz = car.vz, n = Math.hypot(nx, nz) || 1;
    bounce(car, { x: 0, z: 0, nx: -nx / n, nz: -nz / n, depth: 0 });
  } else if (air.airborne) {
    air.vy -= DRIVE.gravity * dt;
    air.y += air.vy * dt;
    if (air.y <= ground) {
      air.landed = Math.max(0, -air.vy);
      if (air.landed > DRIVE.hardLanding) strikeCar(car, air.landed * 0.5, 0, 0);
      air.y = ground;
      air.vy = 0;
      air.airborne = false;
    }
  } else if (ground < air.y - DRIVE.takeOffDrop && air.vy > 0.5) {
    air.airborne = true;
    air.airSeconds = dt;
    air.y += air.vy * dt;
  } else {
    air.vy = (ground - air.y) / dt;
    air.y = ground;
  }
  const climb = car.speed > 1 ? air.vy / Math.max(car.speed, 1) : 0;
  const targetPitch = clamp(-climb * DRIVE.pitchPerClimb, -DRIVE.maxPitch, DRIVE.maxPitch);
  air.pitch = damp(air.pitch, targetPitch, DRIVE.pitchDampRate, dt);
  collideCar(car, world, air.y);
  air.waterSeconds = air.surface === 'water' && !air.airborne ? air.waterSeconds + dt : 0;
  const hint = Math.abs(car.lateral) < DRIVE.loopReach ? car.trackIndex : null;
  followTrack(car, world.loopTrack, hint);
  if (air.airborne) car.drifting = false;
  finishCarStep(car, input, offRoad, drive, dt, !air.airborne && air.surface !== 'water');
  if (air.airborne || air.surface === 'sand' || air.surface === 'grass') car.onRoad = false;
}
