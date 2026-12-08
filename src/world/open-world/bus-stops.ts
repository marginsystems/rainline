import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import { STREET_CROSSING, TOWN, townCrossings } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { streetProps } from './street-props.ts';
import { garageApronDistance, STREET_EDGE } from './town-curbs.ts';

export const BUS_STOPS = {
  url: 'models/scenery/bus-stops.glb',
  shadowUrl: 'models/scenery/bus-stop-shadow.png',
  grimeUrl: 'models/scenery/bus-glass-grime.webp',
  seed: 0xb05,
  variants: 2,
  spacing: [260, 420],
  firstStop: [60, 160],
  shelterFromCurb: 2.45,
  poleFromCurb: 0.6,
  poleAhead: 3.6,
  shelterReach: 2.2,
  junctionClearance: 6,
  crossingClearance: 10,
  drivewayClearance: 2,
  lampClearance: 2.4,
  hydrantClearance: 2.4,
  minSpacing: 80,
  yawJitter: 0.015,
  sink: 0.015,
  shadowReach: 6,
  shadowLift: 0.006,
  shadowOpacity: 0.72,
  glassColour: 0x6d7573,
  glassRoughness: 0.08,
  chunkMetres: 200,
} as const;

export interface BusStopPart {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly variant: number;
}

export interface BusStop {
  readonly shelter: BusStopPart;
  readonly pole: BusStopPart;
}

export function sidewalkHeight(fromCurb: number): number {
  const flat = STREET_CROSSING.landingEnd + STREET_EDGE.landingMetres;
  const shoulder = TOWN.sidewalkWidth - STREET_EDGE.grassShoulder;
  const t = Math.min(1, Math.max(0, (fromCurb - flat) / (shoulder - flat)));
  return STREET_CROSSING.walkY + (TOWN.curbHeight - STREET_EDGE.backfall - STREET_CROSSING.walkY) * t;
}

function blocked(world: World, others: ReturnType<typeof indexRoads>, hydrants: readonly { x: number; z: number }[], x: number, z: number, reach: number): boolean {
  const stop = BUS_STOPS;
  if (onAnyRoad(others, x, z, stop.junctionClearance + reach)) return true;
  if (townCrossings(world).some((crossing) => Math.hypot(crossing.x - x, crossing.z - z) < stop.crossingClearance + reach)) return true;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < stop.drivewayClearance + reach)) return true;
  if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < stop.lampClearance + reach)) return true;
  return hydrants.some((hydrant) => Math.hypot(hydrant.x - x, hydrant.z - z) < stop.hydrantClearance + reach);
}

function stopAt(road: Road, s: number, side: number, random: () => number): BusStop {
  const sample = roadSample(road, roadIndexAt(road, s));
  const rightward = side * (sample.nx * -sample.tz + sample.nz * sample.tx) > 0 ? 1 : -1;
  const hx = rightward * sample.tx, hz = rightward * sample.tz;
  const shelterLateral = side * (road.halfWidth + BUS_STOPS.shelterFromCurb);
  const poleLateral = side * (road.halfWidth + BUS_STOPS.poleFromCurb);
  const jitter = (): number => between(random, -BUS_STOPS.yawJitter, BUS_STOPS.yawJitter);
  return {
    shelter: {
      x: sample.x + sample.nx * shelterLateral, z: sample.z + sample.nz * shelterLateral,
      y: sidewalkHeight(BUS_STOPS.shelterFromCurb) - BUS_STOPS.sink, yaw: Math.atan2(-side * sample.nx, -side * sample.nz) + jitter(), variant: 0,
    },
    pole: {
      x: sample.x + sample.nx * poleLateral + hx * BUS_STOPS.poleAhead, z: sample.z + sample.nz * poleLateral + hz * BUS_STOPS.poleAhead,
      y: STREET_CROSSING.walkY - BUS_STOPS.sink, yaw: Math.atan2(-hx, -hz) + jitter(), variant: 1,
    },
  };
}

export function planBusStops(world: World): BusStop[] {
  const random = seededRandom(world.map.seed ^ BUS_STOPS.seed);
  const hydrants = streetProps(world).filter((spot) => spot.model === 'hydrant');
  const stops: BusStop[] = [];
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    for (let s = between(random, ...BUS_STOPS.firstStop); s < road.length; s += between(random, ...BUS_STOPS.spacing)) {
      const stop = stopAt(road, s, random() < 0.5 ? -1 : 1, random);
      if (blocked(world, others, hydrants, stop.shelter.x, stop.shelter.z, BUS_STOPS.shelterReach)) continue;
      if (blocked(world, others, hydrants, stop.pole.x, stop.pole.z, 0)) continue;
      if (stops.some((other) => Math.hypot(other.shelter.x - stop.shelter.x, other.shelter.z - stop.shelter.z) < BUS_STOPS.minSpacing)) continue;
      stops.push(stop);
    }
  }
  return stops;
}

export function busShadowGeometry(variant: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (variant + uv.getX(i)) / BUS_STOPS.variants);
  return geometry;
}

export function chunkParts(parts: readonly BusStopPart[]): BusStopPart[][] {
  const cells = new Map<string, BusStopPart[]>();
  for (const part of parts) {
    const key = `${Math.floor(part.x / BUS_STOPS.chunkMetres)},${Math.floor(part.z / BUS_STOPS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), part]);
  }
  return [...cells.values()];
}

function placement(part: BusStopPart, target: THREE.Matrix4, lift = 0, scale = 1): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), part.yaw);
  return target.compose(new THREE.Vector3(part.x, part.y + lift, part.z), spin, new THREE.Vector3(scale, 1, scale));
}

function glassMaterial(): THREE.MeshStandardMaterial {
  const grime = new THREE.TextureLoader().load(BUS_STOPS.grimeUrl);
  return new THREE.MeshStandardMaterial({
    color: BUS_STOPS.glassColour, roughness: BUS_STOPS.glassRoughness, metalness: 0,
    alphaMap: grime, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
}

export function buildBusStops(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const stops = planBusStops(world);
  const group = new THREE.Group();
  group.name = 'Bus stops';
  const overlays: THREE.Object3D[] = [];
  if (!stops.length) return { group, overlays };
  const matrix = new THREE.Matrix4();
  const byVariant = [stops.map((stop) => stop.shelter), stops.map((stop) => stop.pole)].map((parts) => chunkParts(parts));
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(BUS_STOPS.shadowUrl), transparent: true,
    opacity: BUS_STOPS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  byVariant.forEach((cells, variant) => {
    for (const members of cells) {
      const shadows = new THREE.InstancedMesh(busShadowGeometry(variant), shadowMaterial, members.length);
      members.forEach((part, index) => shadows.setMatrixAt(index, placement(part, matrix, BUS_STOPS.sink + BUS_STOPS.shadowLift, BUS_STOPS.shadowReach)));
      shadows.computeBoundingSphere();
      shadows.layers.set(UNREFLECTED_LAYER);
      group.add(shadows);
      overlays.push(shadows);
    }
  });
  const glass = glassMaterial();
  void new GLTFLoader().loadAsync(BUS_STOPS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /BusStop\d$/.test(part.parent.name) ? part.parent.name : part.name;
      const glazed = owner.startsWith('BusGlass');
      for (const members of byVariant[Number(/(\d+)$/.exec(owner)?.[1] ?? '-1')] ?? []) {
        const batch = new THREE.InstancedMesh(part.geometry, glazed ? glass : part.material, members.length);
        members.forEach((stop, index) => batch.setMatrixAt(index, placed.multiplyMatrices(placement(stop, matrix), part.matrixWorld)));
        batch.computeBoundingSphere();
        batch.castShadow = !glazed;
        batch.receiveShadow = !glazed;
        group.add(batch);
      }
    });
  }).catch((error: unknown) => {
    group.clear();
    overlays.splice(0);
    console.warn('Could not load bus stops.', error);
  });
  return { group, overlays };
}
