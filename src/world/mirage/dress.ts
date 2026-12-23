import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { openPack } from './pack.ts';

export const ROCK_ROW = { piece: 0, x: 1, y: 2, z: 3, yaw: 4, pitch: 5, scale: 6, tall: 7, station: 8, seed: 9, wide: 10 } as const;

export const PLANT_ROW = { piece: 0, x: 1, y: 2, z: 3, yaw: 4, lean: 5, scale: 6, station: 7, seed: 8 } as const;
export const HOUSE_ROW = { piece: 0, x: 1, y: 2, z: 3, yaw: 4, paint: 5, seed: 6 } as const;
export const POLE_ROW = { piece: 0, x: 1, y: 2, z: 3, yaw: 4, lean: 5 } as const;

export interface DressNote {
  readonly rocks: readonly string[];
  readonly plants: readonly string[];
  readonly houses: readonly string[];
  readonly paints: readonly string[];
  readonly poles: readonly string[];
}

export const DRESS = { file: 'mirage/coast/dress.bin' } as const;

export interface Dress {
  readonly note: DressNote;
  readonly rocks: Float32Array;
  readonly plants: Float32Array;
  readonly houses: Float32Array;
  readonly poles: Float32Array;
}

export async function loadDress(): Promise<Dress> {
  const response = await fetch(DRESS.file);
  if (!response.ok) throw new Error(`Missing ${DRESS.file}`);
  await MeshoptDecoder.ready;
  const pack = openPack<DressNote>(await response.arrayBuffer(), MeshoptDecoder);
  return { note: pack.note, rocks: new Float32Array(pack.part('rocks')), plants: new Float32Array(pack.part('plants')), houses: new Float32Array(pack.part('houses')), poles: new Float32Array(pack.part('poles')) };
}
