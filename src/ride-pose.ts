import type * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../sim/math.ts';
import { wheelRoadOffset, type RideSample, type WheelFootprint } from '../sim/suspension.ts';
import type { Track } from '../sim/track.ts';
import { wheelSurface } from '../sim/track-surface.ts';

export const RIDE_POSE = {
  wheelbase: 1.32,
  groundRate: 16,
  airRate: 2.6,
  airPitchShare: 0.42,
  maxAirPitch: 0.16,
  ledge: 1.2,
  squat: 0.03,
  liftFade: [0.6, 1.2],
  liftSpeed: 20,
} as const;

export interface RidePose {
  readonly height: number;
  readonly grade: number;
  settle(ride: RideSample): void;
  reset(ride: RideSample): void;
  pose(root: THREE.Object3D, track: Track, index: number, ride: RideSample, speed: number, alpha: number, dt: number): void;
  sample(track: Track, index: number, root: THREE.Object3D, wheels: readonly WheelFootprint[], ride: RideSample): RideSample;
}

export function createRidePose(): RidePose {
  let before = 0, height = 0, pitch = 0, climb = 0, lift = 0, grade = 0;
  const offsets = new Float32Array(4);
  return {
    get height() { return height; },
    get grade() { return grade; },
    settle(ride) { before = ride.bodyY ?? 0; },
    reset(ride) {
      before = height = ride.bodyY ?? 0;
      pitch = climb = lift = grade = 0;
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
      const arc = Math.max(-RIDE_POSE.maxAirPitch, Math.min(RIDE_POSE.maxAirPitch, Math.atan2(climb, Math.max(speed, 1)) * RIDE_POSE.airPitchShare));
      pitch = ride.grounded && Math.abs(rise) < RIDE_POSE.ledge ? damp(pitch, -slope, RIDE_POSE.groundRate, dt) : damp(pitch, -arc, RIDE_POSE.airRate, dt);
      if (ride.grounded && Math.abs(rise) < RIDE_POSE.ledge) grade = rise / (2 * RIDE_POSE.wheelbase);
      root.rotation.order = 'YXZ';
      root.position.y = height;
      root.rotation.x = pitch;
    },
    sample(track, index, root, wheels, ride) {
      const { x, y, z } = root.position, yaw = root.rotation.y, sine = Math.sin(yaw), cosine = Math.cos(yaw);
      for (const [i, wheel] of wheels.entries()) {
        const ground = wheelSurface(track, index, x + wheel.x * cosine + wheel.z * sine, z - wheel.x * sine + wheel.z * cosine);
        offsets[i] = wheelRoadOffset(wheel.z, y, root.rotation.x, ground);
      }
      return { grounded: ride.grounded, landingSpeed: ride.landingSpeed, sport: ride.sport, bodyY: 0, offsets };
    },
  };
}
