import * as THREE from 'three';
import { onAnyRoad, roadSample } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { hillsHeightAt } from './lush-grass.ts';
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
  shadowColour: 0x000000,
  shadowPolygonFactor: -4,
  shadowPolygonUnits: -4,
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

function shadowDecals(world: World, rocks: readonly CanyonRock[]): THREE.InstancedMesh[] {
  const decals: THREE.InstancedMesh[] = [];
  const loader = new THREE.TextureLoader();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const matrix = new THREE.Matrix4(), rotation = new THREE.Quaternion(), position = new THREE.Vector3(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const model of CANYON_ROCK_MODELS) {
    const spots = rocks.filter((rock) => rock.model === model);
    if (!spots.length) continue;
    const map = loader.load(`models/scenery/${model}-shadow.png`);
    const material = new THREE.MeshBasicMaterial({ color: CANYON_ROCKS.shadowColour, map, transparent: true, opacity: CANYON_ROCKS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: CANYON_ROCKS.shadowPolygonFactor, polygonOffsetUnits: CANYON_ROCKS.shadowPolygonUnits });
    const mesh = new THREE.InstancedMesh(plane, material, spots.length);
    spots.forEach((rock, index) => {
      const reach = CANYON_ROCKS.shadowReach[model] * rock.scale;
      position.set(rock.x, hillsHeightAt(world.mounds, rock.x, rock.z) + CANYON_ROCKS.shadowLift, rock.z);
      rotation.setFromAxisAngle(up, rock.yaw);
      mesh.setMatrixAt(index, matrix.compose(position, rotation, size.set(reach, 1, reach)));
    });
    mesh.computeBoundingSphere();
    mesh.layers.set(UNREFLECTED_LAYER);
    decals.push(mesh);
  }
  return decals;
}

export function buildCanyonRocks(world: World): { group: THREE.Group; overlays: THREE.InstancedMesh[] } {
  const rocks = planCanyonRocks(world);
  const group = new THREE.Group();
  group.name = 'Latigo roadside rocks';
  const overlays = shadowDecals(world, rocks);
  group.add(sceneryModels(canyonRockPlacements(world, rocks)), ...overlays);
  return { group, overlays };
}
