import type * as THREE from 'three';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../sim/math.ts';
import { wheelRoadOffset, type RideSample, type WheelFootprint } from '../sim/suspension.ts';
import type { Track } from '../sim/track.ts';
import { surfaceBank, wheelSurface } from '../sim/track-surface.ts';
import { craftTurn } from './camera/craft-view.ts';

export const RIDE_POSE = {
  wheelbase: 1.32,
  groundRate: 16,
  airRate: 4.5,
  airPitchShare: 1.2,
  maxAirPitch: 0.16,
  airRoll: { least: 0.036, most: 0.09, rate: 13, quickest: 0.4, climb: [2, 5], level: 0.55, turnRate: 7 },
  touchdown: [0, 0.4],
  ledge: 1.2,
  squat: 0.03,
  liftFade: [0.6, 1.2],
  liftSpeed: 20,
} as const;

export interface RidePose {
  readonly height: number;
  readonly grade: number;
  readonly bank: number;
  settle(ride: RideSample): void;
  reset(ride: RideSample): void;
  pose(root: THREE.Object3D, track: Track, index: number, ride: RideSample, speed: number, alpha: number, dt: number): void;
  sample(track: Track, index: number, root: THREE.Object3D, wheels: readonly WheelFootprint[], ride: RideSample): RideSample;
}

export function createRidePose(): RidePose {
  let before = 0, height = 0, pitch = 0, roll = 0, climb = 0, lift = 0, grade = 0, bank = 0, flying = false, leap = 0, side = 1, turning = 0, heading: number | null = null;
  const offsets = new Float32Array(4), held = { pitch: 0, turn: 0 };
  const hold = ({ bodyY, craft }: RideSample): void => {
    before = bodyY ?? 0;
    held.pitch = craft?.pitch ?? 0;
    held.turn = craft ? craftTurn(craft) : 0;
  };
  return {
    get height() { return height; },
    get grade() { return grade; },
    get bank() { return bank; },
    settle(ride) { hold(ride); },
    reset(ride) {
      hold(ride);
      height = before;
      pitch = roll = climb = lift = grade = bank = leap = turning = 0;
      flying = false;
      heading = null;
    },
    pose(root, track, index, ride, speed, alpha, dt) {
      const body = lerp(before, ride.bodyY ?? 0, alpha), road = wheelSurface(track, index, root.position.x, root.position.z);
      const wanted = ride.grounded ? Math.max(0, road - RIDE_POSE.squat - body) * (1 - smoothstep(...RIDE_POSE.liftFade, road - body)) : 0, step = RIDE_POSE.liftSpeed * dt;
      lift += clamp(wanted - lift, -step, step);
      const shown = body + lift;
      if (dt > 0) climb = damp(climb, (shown - height) / dt, RIDE_POSE.groundRate, dt);
      height = shown;
      const { x, z } = root.position, yaw = root.rotation.y, sine = Math.sin(yaw) * RIDE_POSE.wheelbase, cosine = Math.cos(yaw) * RIDE_POSE.wheelbase;
      const rise = wheelSurface(track, index, x + sine, z + cosine) - wheelSurface(track, index, x - sine, z - cosine), slope = Math.atan2(rise, 2 * RIDE_POSE.wheelbase);
      const { airRoll, airRate, groundRate, maxAirPitch } = RIDE_POSE, level = Math.abs(rise) < RIDE_POSE.ledge;
      if (dt > 0) turning = damp(turning, heading === null ? 0 : wrapAngle(yaw - heading) / dt, airRoll.turnRate, dt);
      heading = yaw;
      if (!ride.grounded && !flying) {
        leap = Math.max(climb, 0);
        side = turning < 0 ? -1 : 1;
      }
      flying = !ride.grounded;
      const free = !flying && level ? 0 : !flying || climb >= 0 ? 1 : smoothstep(...RIDE_POSE.touchdown, (height - road) / Math.max(-climb, 0.1));
      const arc = clamp(Math.atan2(climb, Math.max(speed, 1)) * RIDE_POSE.airPitchShare, -maxAirPitch, maxAirPitch);
      const share = climb / Math.max(leap, 1), swell = Math.max(0, (1 - share) * (share + airRoll.level)) / ((1 + airRoll.level) / 2) ** 2;
      const lean = free * smoothstep(...airRoll.climb, leap) * Math.max(swell * airRoll.most, airRoll.least) * side;
      pitch = ride.grounded && level ? damp(pitch, -slope, groundRate, dt) : damp(pitch, lerp(level ? -slope : 0, -arc, free), lerp(groundRate, airRate, free), dt);
      roll += clamp(damp(roll, lean, flying ? lerp(groundRate, airRoll.rate, free) : groundRate, dt) - roll, -airRoll.quickest * dt, airRoll.quickest * dt);
      if (ride.grounded && Math.abs(rise) < RIDE_POSE.ledge) grade = rise / (2 * RIDE_POSE.wheelbase);
      bank = damp(bank, surfaceBank(track, index, x, z, yaw), flying ? airRate : groundRate, dt);
      root.rotation.order = 'YXZ';
      root.position.y = height;
      const { craft } = ride, lead = craft?.lead ?? 0;
      root.rotation.x = craft ? lerp(pitch, lerp(held.pitch, craft.pitch, alpha), lead) : pitch;
      root.rotation.z = craft ? lerp(roll + bank, held.turn + wrapAngle(craftTurn(craft) - held.turn) * alpha, lead) : roll + bank;
    },
    sample(track, index, root, wheels, ride) {
      const { x, y, z } = root.position, yaw = root.rotation.y, sine = Math.sin(yaw), cosine = Math.cos(yaw);
      for (const [i, wheel] of wheels.entries()) {
        const ground = wheelSurface(track, index, x + wheel.x * cosine + wheel.z * sine, z - wheel.x * sine + wheel.z * cosine);
        offsets[i] = wheelRoadOffset(wheel.z, y + wheel.x * Math.sin(bank), root.rotation.x, ground);
      }
      return { grounded: ride.grounded, landingSpeed: ride.landingSpeed, sport: ride.sport, bodyY: 0, offsets, craft: ride.craft ?? null };
    },
  };
}
