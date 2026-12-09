import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { fixtureBox, registerFixture } from '../../../sim/world/roadside-impacts.ts';
import { lampClearsCrossings } from '../../../sim/world/town-fixtures.ts';
import { onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN, townCrossings } from '../../../sim/world/town.ts';
import { blocksNear, groundHeight, sandStartAt, type Block, type World } from '../../../sim/world/world.ts';
import { thinLines, type LineSegment, type ThinLines } from '../coast/thin-line.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { moundSurfaceHeight } from './lush-grass.ts';
import { garageApronDistance } from './town-curbs.ts';

export const TOWN_POLES = {
  url: 'models/scenery/town-utility-poles.glb',
  seed: 0x9013,
  variants: 3,
  colliderWidth: 0.33,
  colliderHeight: 6.4,
  spacing: [36, 44],
  start: [6, 20],
  endClearance: 6,
  curbSetback: 0.62,
  crossingClearance: 13,
  nudges: [0, 4, -4, 8, -8],
  laneMargin: -0.9,
  crossStreetClearance: 1.6,
  lampClearance: 5,
  drivewayClearance: 2,
  sandMargin: 4,
  transformerShare: 0.28,
  spliceShare: 0.2,
  lean: 0.012,
  maxSpan: 56,
  primaries: [[-1, 10.58, 0.158], [-0.35, 10.58, 0.158], [1, 10.58, 0.158]],
  rack: [[0.244, 8.9, 0], [0.244, 8.55, 0]],
  comm: [[0.262, 6.2, 0], [0.262, 5.8, 0]],
  primaryWidth: 0.014,
  rackWidth: 0.024,
  commWidth: 0.034,
  dropWidth: 0.02,
  primarySag: [0.35, 0.6],
  rackSag: [0.55, 0.95],
  commSag: [0.6, 1.1],
  dropSag: [0.25, 0.55],
  dropShare: 0.55,
  dropReach: [4, 30],
  dropKinds: ['house', 'shop', 'cafe', 'warehouse'],
  dropEave: [3.2, 5.2],
  pieces: 12,
  colour: [0.03, 0.031, 0.033],
  chunkMetres: 200,
} as const;

export type PoleVariant = 0 | 1 | 2;
type Attach = readonly [number, number, number];

export interface TownPole {
  readonly variant: PoleVariant;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly across: readonly [number, number];
  readonly lean: readonly [number, number];
  readonly road: string;
  readonly order: number;
}

export function clearOfCrossStreets(world: World, own: Road, x: number, z: number): boolean {
  return world.roads.every((road) => road === own || road.samples.every((sample) => {
    const reach = road.halfWidth + TOWN.curbWidth + TOWN_POLES.crossStreetClearance;
    return (sample.x - x) ** 2 + (sample.z - z) ** 2 > reach * reach;
  }));
}

function standingOpen(world: World, road: Road, x: number, z: number): boolean {
  if (onAnyRoad(world.index, x, z, TOWN_POLES.laneMargin) || !clearOfCrossStreets(world, road, x, z)) return false;
  if (z > sandStartAt(world, x) - TOWN_POLES.sandMargin) return false;
  if (groundHeight(world, x, z) !== 0) return false;
  if (world.mounds.some((mound) => moundSurfaceHeight(mound, x, z) > 0)) return false;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < TOWN_POLES.drivewayClearance)) return false;
  if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < TOWN_POLES.lampClearance)) return false;
  return !blocksNear(world, x, z, 1).some((index) => {
    const block = world.blocks[index];
    return !!block && x > block.minX - 0.4 && x < block.maxX + 0.4 && z > block.minZ - 0.4 && z < block.maxZ + 0.4;
  });
}

function pickVariant(roll: number): PoleVariant {
  if (roll < TOWN_POLES.transformerShare) return 1;
  if (roll < TOWN_POLES.transformerShare + TOWN_POLES.spliceShare) return 2;
  return 0;
}

function roadPoles(world: World, road: Road, random: () => number, stops: readonly number[]): TownPole[] {
  const poles: TownPole[] = [];
  const side = random() < 0.5 ? 1 : -1;
  const lateral = side * (road.halfWidth + TOWN.curbWidth + TOWN_POLES.curbSetback);
  for (let s = between(random, ...TOWN_POLES.start); s < road.length - TOWN_POLES.endClearance; s += between(random, ...TOWN_POLES.spacing)) {
    for (const nudge of TOWN_POLES.nudges) {
      const at = s + nudge;
      if (at < 0 || at > road.length || !lampClearsCrossings(road.length, road.closed, at, stops, TOWN_POLES.crossingClearance)) continue;
      const sample = roadSample(road, Math.round(at / road.spacing));
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      if (!standingOpen(world, road, x, z)) continue;
      poles.push({
        variant: pickVariant(random()), x, y: STREET_CROSSING.walkY, z,
        across: [-side * sample.nx, -side * sample.nz],
        lean: [(random() - 0.5) * 2 * TOWN_POLES.lean, (random() - 0.5) * 2 * TOWN_POLES.lean],
        road: road.id, order: poles.length,
      });
      s = at;
      break;
    }
  }
  return poles;
}

export function planTownPoles(world: World): TownPole[] {
  const random = seededRandom(world.map.seed ^ TOWN_POLES.seed);
  const crossings = townCrossings({ roads: world.roads });
  return world.roads.filter((road) => road.kind === 'street').flatMap((road) =>
    roadPoles(world, road, random, crossings.filter((crossing) => crossing.road === road).map((crossing) => crossing.s)));
}

export function poleMatrix(pole: TownPole, target: THREE.Matrix4): THREE.Matrix4 {
  const across = new THREE.Vector3(pole.across[0], 0, pole.across[1]).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.Vector3().crossVectors(across, up);
  target.makeBasis(across, up, along);
  const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pole.lean[0], 0, pole.lean[1]));
  return target.multiply(tilt).setPosition(pole.x, pole.y, pole.z);
}

function attachPoint(pole: TownPole, local: Attach, matrix: THREE.Matrix4): THREE.Vector3 {
  return new THREE.Vector3(...local).applyMatrix4(poleMatrix(pole, matrix));
}

function sagLine(a: THREE.Vector3, b: THREE.Vector3, sag: number, width: number, out: LineSegment[]): void {
  const at = (t: number): [number, number, number] => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t];
  for (let piece = 0; piece < TOWN_POLES.pieces; piece++) {
    out.push({ from: at(piece / TOWN_POLES.pieces), to: at((piece + 1) / TOWN_POLES.pieces), width });
  }
}

export function spanned(a: TownPole, b: TownPole): boolean {
  return a.road === b.road && b.order === a.order + 1 && Math.hypot(b.x - a.x, b.z - a.z) <= TOWN_POLES.maxSpan;
}

function dropTarget(world: World, pole: TownPole, random: () => number): THREE.Vector3 | null {
  let best: { block: Block; x: number; z: number; distance: number } | null = null;
  for (const index of blocksNear(world, pole.x, pole.z, TOWN_POLES.dropReach[1])) {
    const block = world.blocks[index];
    if (!block || !TOWN_POLES.dropKinds.some((kind) => kind === block.kind) || block.streetBuilding) continue;
    const x = Math.min(Math.max(pole.x, block.minX), block.maxX), z = Math.min(Math.max(pole.z, block.minZ), block.maxZ);
    const distance = Math.hypot(x - pole.x, z - pole.z);
    if ((x - pole.x) * pole.across[0] + (z - pole.z) * pole.across[1] > -TOWN_POLES.dropReach[0]) continue;
    if (distance < TOWN_POLES.dropReach[0] || distance > TOWN_POLES.dropReach[1]) continue;
    if (!best || distance < best.distance) best = { block, x, z, distance };
  }
  if (!best) return null;
  const eave = Math.min(between(random, ...TOWN_POLES.dropEave), best.block.height - 0.4);
  return eave > 2.5 ? new THREE.Vector3(best.x, eave, best.z) : null;
}

export function planTownWires(world: World, poles: readonly TownPole[]): LineSegment[] {
  const random = seededRandom(world.map.seed ^ TOWN_POLES.seed ^ 0x77);
  const lines: LineSegment[] = [];
  const matrix = new THREE.Matrix4();
  const groups: readonly (readonly [readonly Attach[], readonly [number, number], number])[] = [
    [TOWN_POLES.primaries, TOWN_POLES.primarySag, TOWN_POLES.primaryWidth],
    [TOWN_POLES.rack, TOWN_POLES.rackSag, TOWN_POLES.rackWidth],
    [TOWN_POLES.comm, TOWN_POLES.commSag, TOWN_POLES.commWidth],
  ];
  poles.forEach((pole, i) => {
    const next = poles[i + 1];
    if (next && spanned(pole, next)) {
      for (const [points, sag, width] of groups) {
        const slack = between(random, ...sag);
        for (const local of points) sagLine(attachPoint(pole, local, matrix), attachPoint(next, local, matrix), slack, width, lines);
      }
    }
    if (random() < TOWN_POLES.dropShare) {
      const target = dropTarget(world, pole, random);
      const [rack] = TOWN_POLES.rack;
      if (target) sagLine(attachPoint(pole, rack, matrix), target, between(random, ...TOWN_POLES.dropSag), TOWN_POLES.dropWidth, lines);
    }
  });
  return lines;
}

export interface TownPoles {
  readonly group: THREE.Group;
  readonly wires: ThinLines;
}

export function buildTownPoles(world: World): TownPoles {
  const poles = planTownPoles(world);
  const group = new THREE.Group();
  group.name = 'Town utility poles';
  const wires = thinLines(planTownWires(world, poles), TOWN_POLES.colour);
  wires.mesh.layers.set(UNREFLECTED_LAYER);
  group.add(wires.mesh);
  const cells = new Map<string, TownPole[]>();
  for (const pole of poles) {
    const key = `${pole.variant}:${Math.floor(pole.x / TOWN_POLES.chunkMetres)},${Math.floor(pole.z / TOWN_POLES.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), pole]);
  }
  void new GLTFLoader().loadAsync(TOWN_POLES.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const parts = new Map<number, THREE.Mesh>();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /Pole\d$/.test(part.parent.name) ? part.parent.name : part.name;
      parts.set(Number(/(\d+)$/.exec(owner)?.[1] ?? '-1'), part);
    });
    const matrix = new THREE.Matrix4();
    for (const members of cells.values()) {
      const [first] = members;
      const part = first ? parts.get(first.variant) : undefined;
      if (!part) continue;
      const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld);
      const mesh = new THREE.InstancedMesh(geometry, part.material, members.length);
      members.forEach((pole, i) => {
        mesh.setMatrixAt(i, poleMatrix(pole, matrix));
        const collider = fixtureBox(pole.x, pole.y, pole.z, 0, TOWN_POLES.colliderWidth, TOWN_POLES.colliderHeight);
        registerFixture(world.roadside, 'support', [collider]);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }).catch((error: unknown) => console.warn('Could not load utility poles.', error));
  return { group, wires };
}
