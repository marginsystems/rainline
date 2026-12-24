import * as THREE from 'three';
import { standingStreetCar } from './street-car.ts';
import { PARKED_CAR } from './traffic-lamps.ts';
import { loadModel as loadFile } from '../render/models.ts';
import { UNREFLECTED_LAYER } from '../render/reflection.ts';

const VIEW_DISTANCE = {
  'mountain-road': 1200, 'beacon-reef': 960, 'night-building': 720, 'abandoned-building': 420,
  'brick-shop': 360, 'brno-saucer': 240, 'parked-sedan': 175, pine: 260,
  'ponderosa-mature': 260, 'ponderosa-young': 195, 'ponderosa-seedling': 100,
  'boulder-a': 260, 'boulder-b': 320, 'boulder-c': 170, 'pole-a': 420, 'pole-b': 420,
  'driftwood-a': 180, 'cobbles-a': 140, 'shore-rock-a': 360,
  'bush-a': 130, 'bush-b': 120, 'bush-c': 110, 'bush-d': 100,
  'scrub-a': 150, 'scrub-b': 130, 'scrub-c': 100,
  hydrant: 65, 'refuse-bin': 70, cone: 55, 'delivery-box': 45, register: 44,
} as const;

export type SceneryModel = keyof typeof VIEW_DISTANCE;

export const sceneryViewDistance = (model: SceneryModel): number => VIEW_DISTANCE[model];

const UNREFLECTED_MODELS = new Set<SceneryModel>([
  'beacon-reef', 'pine', 'ponderosa-mature', 'ponderosa-young', 'ponderosa-seedling', 'bush-a', 'bush-b', 'bush-c', 'bush-d',
  'scrub-a', 'scrub-b', 'scrub-c',
]);

const SHADOW_CASTERS = new Set<SceneryModel>(['boulder-a', 'boulder-b', 'boulder-c', 'pole-a', 'pole-b', 'driftwood-a', 'cobbles-a', 'shore-rock-a', 'bush-a', 'bush-b', 'bush-c', 'bush-d', 'scrub-a', 'scrub-b', 'scrub-c']);

const CUTOUT_MODELS = new Set<SceneryModel>(['bush-a', 'bush-b', 'bush-c', 'bush-d', 'scrub-a', 'scrub-b', 'scrub-c']);

const CUTOUT_ALPHA_TEST = 0.12;

function cutOut(material: THREE.Material | THREE.Material[]): void {
  for (const finish of Array.isArray(material) ? material : [material]) {
    if (!finish.transparent) continue;
    finish.transparent = false;
    finish.alphaTest = CUTOUT_ALPHA_TEST;
    finish.alphaToCoverage = true;
    finish.depthWrite = true;
  }
}

export interface SceneryPlacement {
  readonly model: SceneryModel;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly width: number;
}

export const SCENERY_CELL_METRES = 80;
const assets = new Map<SceneryModel, Promise<THREE.Group>>();

function loadModel(model: SceneryModel): Promise<THREE.Group> {
  const existing = assets.get(model);
  if (existing) return existing;
  const url = model === 'parked-sedan' ? PARKED_CAR.url : `models/scenery/${model}.glb`;
  const loading = loadFile(url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    if (CUTOUT_MODELS.has(model)) scene.traverse((part) => { if (part instanceof THREE.Mesh) cutOut(part.material); });
    return model === 'parked-sedan' ? standingStreetCar(scene, PARKED_CAR.paint) : scene;
  }).catch((error: unknown) => {
    assets.delete(model);
    throw error;
  });
  assets.set(model, loading);
  return loading;
}

export const sceneryCellKey = (x: number, z: number): string => Math.floor(x / SCENERY_CELL_METRES) + ',' + Math.floor(z / SCENERY_CELL_METRES);

export function sceneryModels(placements: readonly SceneryPlacement[], castsShadow = false): THREE.Group {
  const group = new THREE.Group();
  const models = new Map<SceneryModel, Map<string, SceneryPlacement[]>>();
  for (const spot of placements) {
    let cells = models.get(spot.model);
    if (!cells) {
      cells = new Map();
      models.set(spot.model, cells);
    }
    const key = sceneryCellKey(spot.x, spot.z);
    const spots = cells.get(key) ?? [];
    spots.push(spot);
    cells.set(key, spots);
  }
  for (const [model, cells] of models) {
    const sourceWidth = model === 'parked-sedan' ? PARKED_CAR.length : 1;
    void loadModel(model).then((scene) => {
      for (const spots of cells.values()) {
        const first = spots[0];
        if (!first) continue;
        const detail = new THREE.Group(), lod = new THREE.LOD();
        lod.name = model;
        lod.position.set(first.x, first.y, first.z);
        let spread = 0;
        const matrices = spots.map((spot) => {
          spread = Math.max(spread, Math.hypot(spot.x - first.x, spot.z - first.z));
          return new THREE.Matrix4().makeRotationY(spot.yaw).scale(new THREE.Vector3().setScalar(spot.width / sourceWidth))
            .setPosition(spot.x - first.x, spot.y - first.y, spot.z - first.z);
        });
        scene.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return;
          const batch = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
          const matrix = new THREE.Matrix4();
          matrices.forEach((placement, index) => batch.setMatrixAt(index, matrix.multiplyMatrices(placement, part.matrixWorld)));
          batch.computeBoundingSphere();
          batch.receiveShadow = true;
          batch.castShadow = castsShadow || SHADOW_CASTERS.has(model);
          if (UNREFLECTED_MODELS.has(model)) batch.layers.set(UNREFLECTED_LAYER);
          detail.add(batch);
        });
        lod.addLevel(detail, 0);
        lod.addLevel(new THREE.Group(), VIEW_DISTANCE[model] + spread);
        group.add(lod);
      }
    }).catch((error: unknown) => console.warn(`Could not load scenery model ${model}.`, error));
  }
  return group;
}
