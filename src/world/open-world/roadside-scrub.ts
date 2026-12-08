import * as THREE from 'three';
import { onAnyRoad, roadSample } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { between, seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { grassMaskAt } from './lush-grass.ts';
import { lodShadowDecals, type ShadowSpot } from './shadow-decals.ts';

export const SCRUB_MODELS = ['scrub-a', 'scrub-b', 'scrub-c'] as const;

export type ScrubModel = typeof SCRUB_MODELS[number];

export const ROADSIDE_SCRUB = {
  seed: 613,
  stationMetres: 9,
  stationChance: 0.82,
  edgeOffset: [4.5, 46],
  edgeBias: 1.8,
  cluster: [2, 6],
  clusterSpread: 3.8,
  scale: [0.6, 1.15],
  followerScale: 0.8,
  patchMetres: 47,
  patchBase: 0.5,
  patchWave: 0.25,
  patchWarpScale: 1.7,
  patchDriftScale: 0.83,
  patchCrossScale: 2.3,
  patchCutoff: 0.3,
  minDensity: 0.55,
  roadMargin: 2.2,
  sinkShare: 0.04,
  shadowLift: 0.02,
  shadowOpacity: 0.6,
  shadowRadius: 0.5,
  heights: { 'scrub-a': 3.239, 'scrub-b': 2.587, 'scrub-c': 1.936 },
  shadowReach: { 'scrub-a': 9.592, 'scrub-b': 6.793, 'scrub-c': 4.319 },
  weights: { 'scrub-a': 0.22, 'scrub-b': 0.33, 'scrub-c': 0.45 },
} as const;

export interface ScrubPlacement extends SceneryPlacement {
  readonly model: ScrubModel;
}

function pickModel(roll: number): ScrubModel {
  let total = 0;
  for (const model of SCRUB_MODELS) {
    total += ROADSIDE_SCRUB.weights[model];
    if (roll < total) return model;
  }
  return 'scrub-c';
}

function patchiness(x: number, z: number): number {
  const { patchMetres: p, patchBase, patchWave, patchWarpScale, patchDriftScale, patchCrossScale } = ROADSIDE_SCRUB;
  return patchBase + patchWave * Math.sin(x / p + Math.cos(z / (p * patchWarpScale))) + patchWave * Math.sin(z / (p * patchDriftScale) - x / (p * patchCrossScale));
}

export function planRoadsideScrub(world: World): ScrubPlacement[] {
  const random = seededRandom(world.map.seed + ROADSIDE_SCRUB.seed);
  const scrub: ScrubPlacement[] = [];
  for (const road of world.roads) {
    if (road.kind !== 'highway' && road.kind !== 'canyon') continue;
    for (let s = ROADSIDE_SCRUB.stationMetres; s < road.length - ROADSIDE_SCRUB.stationMetres; s += ROADSIDE_SCRUB.stationMetres) {
      for (const side of [-1, 1]) {
        if (random() > ROADSIDE_SCRUB.stationChance) continue;
        const sample = roadSample(road, Math.round(s / road.spacing));
        const [near, far] = ROADSIDE_SCRUB.edgeOffset;
        const lateral = side * (road.halfWidth + near + (far - near) * random() ** ROADSIDE_SCRUB.edgeBias);
        const count = Math.round(between(random, ...ROADSIDE_SCRUB.cluster));
        for (let i = 0; i < count; i++) {
          const along = (random() - 0.5) * ROADSIDE_SCRUB.clusterSpread * 2;
          const across = (random() - 0.5) * ROADSIDE_SCRUB.clusterSpread * 2;
          const x = sample.x + sample.nx * (lateral + across) + sample.tx * along;
          const z = sample.z + sample.nz * (lateral + across) + sample.tz * along;
          const width = between(random, ...ROADSIDE_SCRUB.scale) * (i === 0 ? 1 : ROADSIDE_SCRUB.followerScale);
          const yaw = random() * Math.PI * 2;
          const model = pickModel(random());
          if (patchiness(x, z) < ROADSIDE_SCRUB.patchCutoff) continue;
          if (onAnyRoad(world.index, x, z, ROADSIDE_SCRUB.roadMargin + ROADSIDE_SCRUB.shadowReach[model] * width * ROADSIDE_SCRUB.shadowRadius)) continue;
          const ground = grassMaskAt(world, x, z);
          if (ground.density < ROADSIDE_SCRUB.minDensity) continue;
          scrub.push({ model, x, y: ground.height - ROADSIDE_SCRUB.heights[model] * width * ROADSIDE_SCRUB.sinkShare, z, yaw, width });
        }
      }
    }
  }
  return scrub;
}

export function scrubShadow(spot: ScrubPlacement): ShadowSpot {
  return {
    model: spot.model,
    x: spot.x,
    y: spot.y + ROADSIDE_SCRUB.heights[spot.model] * spot.width * ROADSIDE_SCRUB.sinkShare + ROADSIDE_SCRUB.shadowLift,
    z: spot.z,
    yaw: spot.yaw,
    reach: ROADSIDE_SCRUB.shadowReach[spot.model] * spot.width,
  };
}

export function scrubShadows(scrub: readonly ScrubPlacement[]): ShadowSpot[] {
  return scrub.map(scrubShadow);
}

export function buildRoadsideScrub(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const scrub = planRoadsideScrub(world);
  const group = new THREE.Group();
  const shadows = lodShadowDecals(scrub.map((placement) => ({ placement, shadow: scrubShadow(placement) })), ROADSIDE_SCRUB.shadowOpacity);
  group.name = 'Malibu roadside scrub';
  group.add(sceneryModels(scrub), shadows.group);
  return { group, overlays: shadows.overlays };
}
