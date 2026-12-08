import * as THREE from 'three';
import { onAnyRoad, roadSample } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { between, seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { hillsHeightAt } from './lush-grass.ts';
import { lodShadowDecals, type ShadowSpot } from './shadow-decals.ts';
import { planUtilityPoles } from './utility-poles.ts';

export const CANYON_ROCK_MODELS = ['boulder-a', 'boulder-b', 'boulder-c'] as const;

export type CanyonRockModel = typeof CANYON_ROCK_MODELS[number];

export const CANYON_ROCKS = {
  seed: 907,
  stationMetres: 11,
  stationChance: 0.56,
  cluster: [1, 4],
  clusterSpread: 2.6,
  clusterExtraScale: 0.7,
  edgeOffset: [1.6, 8.5],
  scale: [0.75, 1.65],
  sinkShare: 0.14,
  roadMargin: 1.2,
  blockMargin: 3.5,
  poleClearance: 0.6,
  shadowOpacity: 0.62,
  shadowLift: 0.03,
  heights: { 'boulder-a': 0.883, 'boulder-b': 1.9, 'boulder-c': 0.538 },
  footprints: { 'boulder-a': 1.41, 'boulder-b': 1.78, 'boulder-c': 0.78 },
  shadowReach: { 'boulder-a': 4.811, 'boulder-b': 4.792, 'boulder-c': 2.592 },
  weights: { 'boulder-a': 0.4, 'boulder-b': 0.15, 'boulder-c': 0.45 },
} as const;

export interface CanyonRock {
  readonly model: CanyonRockModel;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

function pickModel(roll: number): CanyonRockModel {
  let total = 0;
  for (const model of CANYON_ROCK_MODELS) {
    total += CANYON_ROCKS.weights[model];
    if (roll < total) return model;
  }
  return CANYON_ROCK_MODELS[CANYON_ROCK_MODELS.length - 1] ?? 'boulder-c';
}

function insideBlock(world: World, x: number, z: number): boolean {
  const margin = CANYON_ROCKS.blockMargin;
  return world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

export function planCanyonRocks(world: World): CanyonRock[] {
  const random = seededRandom(world.map.seed + CANYON_ROCKS.seed);
  const rocks: CanyonRock[] = [];
  const poles = planUtilityPoles(world);
  for (const road of world.roads) {
    if (road.kind !== 'canyon') continue;
    for (let s = CANYON_ROCKS.stationMetres; s < road.length - CANYON_ROCKS.stationMetres; s += CANYON_ROCKS.stationMetres) {
      for (const side of [-1, 1]) {
        if (random() > CANYON_ROCKS.stationChance) continue;
        const sample = roadSample(road, Math.round(s / road.spacing));
        const lateral = side * (road.halfWidth + between(random, ...CANYON_ROCKS.edgeOffset));
        const count = Math.round(between(random, ...CANYON_ROCKS.cluster));
        for (let i = 0; i < count; i++) {
          const along = (random() - 0.5) * CANYON_ROCKS.clusterSpread * 2;
          const across = side * random() * CANYON_ROCKS.clusterSpread;
          const x = sample.x + sample.nx * (lateral + across) + sample.tx * along;
          const z = sample.z + sample.nz * (lateral + across) + sample.tz * along;
          const model = pickModel(random());
          const scale = between(random, ...CANYON_ROCKS.scale) * (i === 0 ? 1 : CANYON_ROCKS.clusterExtraScale);
          const yaw = random() * Math.PI * 2;
          if (onAnyRoad(world.index, x, z, CANYON_ROCKS.roadMargin + CANYON_ROCKS.footprints[model] * scale) || insideBlock(world, x, z)) continue;
          const clearance = CANYON_ROCKS.poleClearance + CANYON_ROCKS.footprints[model] * scale;
          if (poles.some((pole) => Math.hypot(pole.x - x, pole.z - z) < clearance)) continue;
          rocks.push({ model, x, z, yaw, scale });
        }
      }
    }
  }
  return rocks;
}

export function canyonRockPlacements(world: World, rocks: readonly CanyonRock[]): SceneryPlacement[] {
  return rocks.map((rock) => ({
    model: rock.model,
    x: rock.x,
    y: hillsHeightAt(world.mounds, rock.x, rock.z) - CANYON_ROCKS.heights[rock.model] * rock.scale * CANYON_ROCKS.sinkShare,
    z: rock.z,
    yaw: rock.yaw,
    width: rock.scale,
  }));
}

export function canyonRockShadows(world: World, rocks: readonly CanyonRock[]): ShadowSpot[] {
  return rocks.map((rock) => ({
    model: rock.model,
    x: rock.x,
    y: hillsHeightAt(world.mounds, rock.x, rock.z) + CANYON_ROCKS.shadowLift,
    z: rock.z,
    yaw: rock.yaw,
    reach: CANYON_ROCKS.shadowReach[rock.model] * rock.scale,
  }));
}

export function buildCanyonRocks(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const rocks = planCanyonRocks(world);
  const group = new THREE.Group();
  group.name = 'Latigo roadside rocks';
  const placements = canyonRockPlacements(world, rocks);
  const placed = canyonRockShadows(world, rocks).flatMap((shadow, i) => {
    const placement = placements[i];
    return placement ? [{ placement, shadow }] : [];
  });
  const shadows = lodShadowDecals(placed, CANYON_ROCKS.shadowOpacity);
  group.add(sceneryModels(placements), shadows.group);
  return { group, overlays: shadows.overlays };
}
