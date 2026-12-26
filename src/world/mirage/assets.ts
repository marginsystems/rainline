import type * as THREE from 'three';
import { loadDress, type Dress } from './dress.ts';
import { loadFlora, type FloraAssets } from './flora.ts';
import { loadHelicopter } from './helicopter-model.ts';
import { loadLand, type LandAssets } from './land.ts';
import { loadLandmark, type LandmarkModel } from './landmark-skin.ts';
import { loadPoles, type PoleAssets } from './poles.ts';
import { loadRocks, type RockAssets } from './rocks.ts';
import { loadSkyPhotos } from './sky.ts';
import { clearedForStation } from './station-ground.ts';
import { loadTown, type TownAssets } from './town.ts';

export interface MirageAssets {
  readonly sky: ReturnType<typeof loadSkyPhotos>;
  readonly land: LandAssets;
  readonly rocks: RockAssets;
  readonly dress: Dress;
  readonly flora: FloraAssets;
  readonly town: TownAssets;
  readonly poles: PoleAssets;
  readonly station: LandmarkModel;
  readonly boat: LandmarkModel;
  readonly helicopter: THREE.Object3D;
}

let pending: Promise<MirageAssets> | null = null;
let ready: MirageAssets | null = null;

export async function prepareMirage(): Promise<MirageAssets> {
  if (pending) return pending;
  const sky = loadSkyPhotos();
  pending = Promise.all([loadLand(), loadRocks(), loadDress(), loadFlora(), loadTown(), loadPoles(), loadLandmark('tracking-station', ['base', 'surface']), loadLandmark('fishing-boat', []), loadHelicopter()]).then(([land, rocks, dress, flora, town, poles, station, boat, helicopter]) => {
    ready = { sky, land, rocks, dress: clearedForStation(dress), flora, town, poles, station, boat, helicopter };
    return ready;
  }).catch((error: unknown) => {
    sky.dispose();
    pending = null;
    throw error;
  });
  return pending;
}

export function mirageAssets(): MirageAssets {
  if (!ready) throw new Error('Load the Mirage Coast before building it');
  return ready;
}
