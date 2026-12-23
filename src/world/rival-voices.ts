import * as THREE from 'three';
import type { SoundName } from '../audio/sounds.ts';
import { FLEET } from './rival-fleet.ts';

export const RIVAL_VOICE = {
  seats: 3,
  engine: { near: 8, reach: 300 },
  skid: { near: 13, reach: 420, loud: 0.95, rate: [0.86, 0.34], fast: 60, rise: 16, fall: 5 },
  hit: { near: 16, reach: 520, loud: [0.35, 1.25], full: 14, medium: 5, heavy: 11, rate: [0.92, 0.16], from: 1.2, apart: 0.09 },
} as const;

export interface RivalVoice {
  readonly sound: SoundName;
  readonly place: THREE.Vector3;
  loud: number;
  rate: number;
  readonly near: number;
  readonly reach: number;
  takes: number;
  shelter: number;
}

const voice = (sound: SoundName, { near, reach }: { readonly near: number; readonly reach: number }): RivalVoice => ({ sound, place: new THREE.Vector3(), loud: 0, rate: 1, near, reach, takes: 0, shelter: 0 });

export interface RivalVoices {
  readonly all: readonly RivalVoice[];
  readonly engines: readonly RivalVoice[];
  readonly skids: readonly RivalVoice[];
  readonly light: RivalVoice;
  readonly medium: RivalVoice;
  readonly heavy: RivalVoice;
  readonly splash: RivalVoice;
}

export function createRivalVoices(): RivalVoices {
  const { engine, skid, hit } = RIVAL_VOICE, engines = FLEET.map((car) => voice(car.engine, engine)), skids = Array.from({ length: RIVAL_VOICE.seats }, () => voice('skid-loop', skid)), light = voice('impact-light', hit), medium = voice('impact', hit), heavy = voice('impact-heavy', hit), splash = voice('splash', hit);
  return { all: [...engines, ...skids, light, medium, heavy, splash], engines, skids, light, medium, heavy, splash };
}

export const RIVAL_VOICES = createRivalVoices();
