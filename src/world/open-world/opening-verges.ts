import * as THREE from 'three';
import { LATIGO_FRONTAGE, openingFrontPoint } from '../../../sim/world/latigo-opening.ts';
import { onAnyRoad, roadPointAt, type Road } from '../../../sim/world/roads.ts';
import { TOWN, type Crossing } from '../../../sim/world/town.ts';
import { blocksNear, sandStartAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { boxes, type BoxPlacement } from '../coast/ribbon.ts';
import { between, seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { shrubGeometry, shrubMaterial } from '../shrubs.ts';
import { surfaceMaps } from '../surfaces.ts';
import type { TreeSpot } from '../trees.ts';
import { hillsHeightAt } from './lush-grass.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

type District = 'canyon' | 'harbor' | 'beach' | 'main';
type Side = -1 | 1;
type Run = readonly [road: string, start: number, end: number, district: District];

const VERGE = {
  runs: [
    ['canyon', 448, 935, 'canyon'],
    ['harbor', 399, 856, 'harbor'],
    ['street-320', 101, 200, 'beach'],
    ['avenue--200', 201, 542, 'beach'],
    ['avenue-0', 276, 400, 'main'],
    ['street-120', 68, 399, 'main'],
  ] as readonly Run[],
  fence: [
    ['canyon', 482, 520, -1],
    ['canyon', 535, 573, 1],
    ['canyon', 646, 680, 1],
    ['canyon', 713, 771, -1],
    ['canyon', 835, 890, 1],
    ['harbor', 468, 506, -1],
    ['harbor', 573, 640, -1],
    ['harbor', 682, 741, 1],
  ] as readonly (readonly [string, number, number, Side])[],
  parking: [
    ['canyon', 551, -1], ['canyon', 607, 1], ['canyon', 691, 1], ['canyon', 751, 1],
    ['harbor', 452, 1], ['harbor', 497, -1], ['harbor', 546, 1], ['harbor', 622, -1], ['harbor', 714, 1],
    ['street-320', 159, 1], ['avenue--200', 263, -1], ['avenue--200', 476, 1],
    ['avenue-0', 357, -1], ['street-120', 258, 1],
  ] as readonly (readonly [string, number, Side])[],
  frontageTrees: [
    ['avenue-0', 314, -1, 17], ['avenue-0', 321, 1, 17],
  ] as readonly (readonly [string, number, Side, number])[],
  quietSides: [-1, 1] as const,
  seed: 20341,
  clear: { shoulder: 2.05, sightline: 17.2, apron: 1.55, blockMargin: 0.5, ramp: 4.5, maxHill: 0.48, frontageMargin: 5.2 },
  grove: {
    offset: { canyon: 8.5, harbor: 9.2, beach: 8.25, main: 6.25 },
    spacing: { canyon: [19, 32], harbor: [29, 52], beach: [26, 46], main: [27, 53] },
    size: { canyon: [0.79, 1.18], harbor: [0.54, 0.87], beach: [0.58, 0.95], main: [0.59, 0.89] },
    canopy: { canyon: 4.7, harbor: 3.5, beach: 3.8, main: 3.25 },
    treeSpacing: 7.6, forwardJitter: 6, depthJitter: 4.8, secondOffset: 7.9, extraGroveEvery: 2,
    crownTint: { canyon: [0.88, 0.94, 0.76], harbor: [0.93, 0.98, 0.87], beach: [0.94, 0.99, 0.84], main: [0.92, 0.97, 0.83] },
  },
  brush: {
    offset: 3.5, streetExtra: 1.1, across: [1.75, 3.45], tall: [0.54, 1.21],
    cluster: [-4.3, -1.6, 1.2, 4.12, 7.1], jitter: 1.2, depth: [0, 7.2],
    colours: [0x7c815e, 0x8d9270, 0x6f7750, 0x9b9d72, 0x61734d],
  },
  rails: {
    offset: 4.65, step: 3.7, post: 0.19, height: 1.14, board: 0.17, thickness: 0.122,
    gradeDifference: 0.32, levels: [0.46, 0.9], wood: 0x8b7961, metal: 0x697776,
  },
  park: {
    offset: 6.55, width: 11.2, depth: 5.5, edge: 1.6, minimumSite: 6.08, collisionReserve: 0.9, flatTolerance: 0.04,
    tall: 0.03, lift: 0.013, entrance: [4.8, 1.25, 0.14], car: 4.08, skipGap: 2.15, tint: 0x8c8678,
  },
} as const;

interface Spot { readonly x: number; readonly z: number }
type Ground = Spot & { readonly y: number };
type Brush = BoxPlacement & { readonly tint: number };
interface VergePlan {
  readonly trees: TreeSpot[];
  readonly shrubs: Brush[];
  readonly wood: BoxPlacement[];
  readonly steel: BoxPlacement[];
  readonly pads: BoxPlacement[];
  readonly cars: SceneryPlacement[];
}

function pointAt(road: Road, metres: number, side: Side, offset: number): Spot {
  const sample = roadPointAt(road, metres);
  const lateral = side * (road.halfWidth + offset);
  return { x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral };
}

export function grade(world: World, x: number, z: number): number {
  return Math.max(STREET_EDGE.gradeY, hillsHeightAt(world.mounds, x, z));
}

function site(world: World, crossings: readonly Crossing[], spot: Spot, radius: number, roadMargin: number): Ground | null {
  const { x, z } = spot;
  const { clear } = VERGE;
  if (z + radius >= sandStartAt(world, x) || onAnyRoad(world.index, x, z, roadMargin)) return null;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < radius + clear.apron)) return null;
  if (crossings.some((corner) => Math.hypot(corner.x - x, corner.z - z) < clear.sightline + radius)) return null;
  if (world.map.openingLots?.some((lot) => {
    const front = openingFrontPoint(lot, 0, 0);
    const depth = (x - front.x) * (lot.facing ?? 1);
    const approach = LATIGO_FRONTAGE.lots[lot.use].apron + clear.frontageMargin;
    return depth >= -radius && depth <= approach + radius && Math.abs(z - front.z) < lot.width / 2 + radius;
  })) return null;
  if (world.ramps.some((ramp) => Math.hypot(ramp.x - x, ramp.z - z) < Math.hypot(ramp.length, ramp.width) / 2 + clear.ramp + radius)) return null;
  for (const id of blocksNear(world, x, z, radius + clear.blockMargin)) {
    const block = world.blocks[id];
    if (!block) continue;
    const dx = Math.max(block.minX - x, 0, x - block.maxX), dz = Math.max(block.minZ - z, 0, z - block.maxZ);
    if (Math.hypot(dx, dz) < radius + clear.blockMargin) return null;
  }
  const y = grade(world, x, z);
  return y <= clear.maxHill ? { x, z, y } : null;
}

export function planOpeningVerges(world: World, crossings: readonly Crossing[], existing: readonly TreeSpot[]): VergePlan {
  const plan: VergePlan = { trees: [], shrubs: [], wood: [], steel: [], pads: [], cars: [] };
  const { park, rails, brush, grove } = VERGE;
  const parkingAccess: BoxPlacement[] = [];
  const roads = new Map(world.roads.map((road) => [road.id, road]));
  const random = seededRandom(world.map.seed + VERGE.seed);
  for (const [id, at, side] of VERGE.parking) {
    const road = roads.get(id);
    if (!road) continue;
    const street = road.kind === 'street' ? TOWN.sidewalkWidth : 0;
    const spot = site(world, crossings, pointAt(road, at, side, park.offset + street), park.minimumSite, park.edge + street + park.depth / 2);
    if (!spot || spot.y > park.flatTolerance) continue;
    if (existing.some((tree) => Math.hypot(spot.x - tree.x, spot.z - tree.z) < park.minimumSite + park.collisionReserve)) continue;
    const frame = roadPointAt(road, at);
    const yaw = Math.atan2(frame.tz, -frame.tx);
    const y = Math.max(0, spot.y) + park.lift;
    plan.pads.push({ ...spot, y, yaw, size: [park.width, park.tall, park.depth] });
    if (!street) {
      const [width, roadGap, overlap] = park.entrance;
      const back = park.offset - park.depth / 2 + overlap;
      const access = pointAt(road, at, side, (roadGap + back) / 2);
      if (!onAnyRoad(world.index, access.x, access.z, roadGap)) parkingAccess.push({
        ...access, y, yaw, size: [width, park.tall, back - roadGap],
      });
    }
    const direction = Math.atan2(frame.tx, frame.tz);
    for (const offset of [-park.skipGap, park.skipGap]) {
      plan.cars.push({ model: 'parked-sedan', x: spot.x + frame.tx * offset, z: spot.z + frame.tz * offset, y: y + park.tall / 2, yaw: direction, width: park.car });
    }
  }
  const avoidsParking = (spot: Spot, margin: number): boolean =>
    plan.pads.every((pad) => Math.hypot(spot.x - pad.x, spot.z - pad.z) > park.minimumSite + margin);
  for (const [id, start, end, side] of VERGE.fence) {
    const road = roads.get(id);
    if (!road) continue;
    const fence = id === 'harbor' ? plan.steel : plan.wood;
    let previous: Ground | null = null;
    for (let s = start; s <= end; s += rails.step) {
      const ground = site(world, crossings, pointAt(road, s, side, rails.offset), rails.post, VERGE.clear.shoulder);
      if (!ground || !avoidsParking(ground, rails.step)) {
        previous = null;
        continue;
      }
      fence.push({ ...ground, y: ground.y + rails.height / 2, yaw: 0, size: [rails.post, rails.height, rails.post] });
      if (previous && Math.abs(ground.y - previous.y) <= rails.gradeDifference) {
        const dx = ground.x - previous.x, dz = ground.z - previous.z;
        const mid = { x: (ground.x + previous.x) / 2, z: (ground.z + previous.z) / 2 };
        if (site(world, crossings, mid, rails.post, VERGE.clear.shoulder)) {
          for (const level of rails.levels) fence.push({
            ...mid, y: (ground.y + previous.y) / 2 + level, yaw: Math.atan2(-dz, dx),
            size: [Math.hypot(dx, dz), rails.board, rails.thickness],
          });
        }
      }
      previous = ground;
    }
  }
  const treeSites = [...existing];
  for (const [id, at, side, offset] of VERGE.frontageTrees) {
    const road = roads.get(id);
    if (!road) continue;
    const canopyRadius = grove.canopy.main;
    const ground = site(world, crossings, pointAt(road, at, side, offset), canopyRadius, VERGE.clear.shoulder + TOWN.sidewalkWidth);
    if (!ground || treeSites.some((tree) => Math.hypot(tree.x - ground.x, tree.z - ground.z) < grove.treeSpacing)) continue;
    const tree: TreeSpot = { ...ground, size: grove.size.main[1], canopyRadius, kind: 'broadleaf-compact', tint: grove.crownTint.main };
    plan.trees.push(tree);
    treeSites.push(tree);
  }
  for (const [id, start, end, district] of VERGE.runs) {
    const road = roads.get(id);
    if (!road) continue;
    const street = road.kind === 'street' ? TOWN.sidewalkWidth : 0;
    const roadMargin = VERGE.clear.shoulder + street;
    const [minSpacing, maxSpacing] = grove.spacing[district];
    const [small, large] = grove.size[district];
    for (const side of VERGE.quietSides) {
      let groveIndex = 0;
      for (let s = start + random() * grove.forwardJitter; s < end; s += between(random, minSpacing, maxSpacing)) {
        const secondRow = district === 'canyon' && groveIndex++ % grove.extraGroveEvery === 0;
        for (const setback of secondRow ? [0, grove.secondOffset] : [0]) {
          const centre = pointAt(road, s + between(random, -grove.forwardJitter, grove.forwardJitter), side, grove.offset[district] + setback + random() * grove.depthJitter);
          const canopy = grove.canopy[district];
          const ground = site(world, crossings, centre, canopy, roadMargin);
          if (!ground || !avoidsParking(ground, canopy) || treeSites.some((tree) => Math.hypot(tree.x - ground.x, tree.z - ground.z) < grove.treeSpacing)) continue;
          const tree: TreeSpot = {
            ...ground, size: between(random, small, large), canopyRadius: canopy,
            kind: random() < 0.52 ? 'broadleaf-compact' : 'broadleaf', tint: grove.crownTint[district],
          };
          plan.trees.push(tree);
          treeSites.push(tree);
        }
        for (const lag of brush.cluster) {
          const width = between(random, ...brush.across);
          const clear = width / 2 + roadMargin;
          const ground = site(world, crossings, pointAt(road, s + lag + random() * brush.jitter, side,
            brush.offset + street + between(random, ...brush.depth) + (street > 0 ? brush.streetExtra : 0)), width / 2, clear);
          if (!ground || !avoidsParking(ground, width / 2)) continue;
          if ([...plan.wood, ...plan.steel].some((rail) => Math.hypot(rail.x - ground.x, rail.z - ground.z) < width / 2)) continue;
          const tall = between(random, ...brush.tall);
          const tint = brush.colours[Math.floor(random() * brush.colours.length)] ?? brush.colours[0];
          plan.shrubs.push({ ...ground, y: ground.y + tall / 2, yaw: random() * Math.PI, size: [width, tall, width], tint });
        }
      }
    }
  }
  plan.pads.push(...parkingAccess);
  return plan;
}

export function buildOpeningVerges(world: World, crossings: readonly Crossing[], existing: readonly TreeSpot[]) {
  const plan = planOpeningVerges(world, crossings, existing);
  const group = new THREE.Group();
  const wood = boxes(plan.wood, new THREE.MeshStandardMaterial({ ...surfaceMaps('bark', 3, 1), color: VERGE.rails.wood, roughness: 0.95 }));
  const steel = boxes(plan.steel, new THREE.MeshStandardMaterial({ ...surfaceMaps('guardrail', 2, 1), color: VERGE.rails.metal, roughness: 0.84 }));
  const pads = boxes(plan.pads, new THREE.MeshStandardMaterial({ ...surfaceMaps('gravel', 2, 1), color: VERGE.park.tint, roughness: 0.99 }));
  for (const prop of [wood, steel, pads]) {
    prop.receiveShadow = true;
    prop.castShadow = prop !== pads;
    prop.computeBoundingSphere();
    prop.frustumCulled = true;
  }
  const shrubs = new THREE.InstancedMesh(shrubGeometry(), shrubMaterial(), plan.shrubs.length);
  const matrix = new THREE.Matrix4(), tint = new THREE.Color();
  for (const [index, plant] of plan.shrubs.entries()) {
    matrix.makeRotationY(plant.yaw).scale(new THREE.Vector3(...plant.size)).setPosition(plant.x, plant.y, plant.z);
    shrubs.setMatrixAt(index, matrix);
    shrubs.setColorAt(index, tint.setHex(plant.tint));
  }
  shrubs.layers.set(UNREFLECTED_LAYER);
  shrubs.receiveShadow = true;
  shrubs.computeBoundingSphere();
  group.add(wood, steel, pads, shrubs, sceneryModels(plan.cars, true));
  return { group, trees: plan.trees, foliage: [shrubs] };
}
