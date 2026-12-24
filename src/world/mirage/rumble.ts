import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import type { FarVoice } from '../../audio/far-voices.ts';
import type { Landmark, LandmarkView } from './landmarks.ts';

export const RUMBLE = {
  rise: { sound: 'far-rise', loud: 0.95 },
  sink: { sound: 'far-sink', loud: 0.6 },
  begins: 0.015,
  leap: 0.2,
  above: 10,
  near: 40,
  reach: 400,
  pace: 54,
  rate: [0.8, 1.12],
} as const;

export type Quake = 'rise' | 'sink';

interface Rumble extends FarVoice {
  takes: number;
  rate: number;
}

export function createQuakeWatch(): (night: number) => Quake | null {
  let last = Number.NaN;
  return (night) => {
    const before = last, { begins, leap } = RUMBLE;
    last = night;
    if (!(Math.abs(night - before) < leap)) return null;
    if (before <= begins && night > begins) return 'rise';
    return before >= 1 - begins && night < 1 - begins ? 'sink' : null;
  };
}

export function buildRumble(): Landmark {
  const place = new THREE.Vector3(), watch = createQuakeWatch(), { near, reach, rate, pace, above } = RUMBLE;
  const voice = (quake: Quake): Rumble => ({ ...RUMBLE[quake], place, rate: 1, near, reach, takes: 0 }), voices = { rise: voice('rise'), sink: voice('sink') };
  return {
    group: new THREE.Group(),
    voices: [voices.rise, voices.sink],
    update({ night, speed, eye }: LandmarkView) {
      place.set(eye.x, eye.y + above, eye.z);
      const quake = watch(night);
      if (!quake) return;
      voices[quake].takes += 1;
      voices[quake].rate = clamp(speed / pace, ...rate);
    },
  };
}
