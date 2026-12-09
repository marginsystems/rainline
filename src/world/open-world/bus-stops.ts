import { vec } from '../../../sim/body.ts';
import { registerFixture, type Fixture } from '../../../sim/world/roadside-impacts.ts';
import { bindFixtureInstance, breakawayPost, fixturePart, localFixtureBox } from './fixture-view.ts';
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
  frameHeight: 2.45,
  postAt: [-1.8, 1.8],
  frontPost: 0.5,
  backPost: -0.65,
  postWidth: 0.22,
  glazingStart: 1.15,
  glazingHeight: 1.22,
  roofSplit: 2.385,
  poleHeight: 2.92,
  poleWidth: 0.13,
  panelWidth: 0.46,
  panelHeight: 0.73,
  benchStart: 0.42,
  benchWidth: 2.52,
  benchDepth: 0.52,
  frameMass: 180,
  roofMass: 42,
  glassMass: 31,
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

function shelterFixture(world: World, stop: BusStopPart): Fixture {
  const b = BUS_STOPS;
  const posts = b.postAt.flatMap((x) => [b.frontPost, b.backPost].map((z) =>
    localFixtureBox(stop, x, 0, z, b.postWidth, b.frameHeight, b.postWidth)));
  return registerFixture(world.roadside, 'shelter', [
    ...posts,
    localFixtureBox(stop, 0, b.glazingStart, b.backPost, b.postAt[1] * 2, b.glazingHeight, b.postWidth),
    localFixtureBox(stop, b.postAt[0], b.glazingStart, (b.frontPost + b.backPost) / 2, b.postWidth, b.glazingHeight, b.frontPost - b.backPost),
    localFixtureBox(stop, 0, 0, b.backPost + b.benchDepth / 2, b.benchWidth, b.benchStart, b.benchDepth),
  ]);
}

function splitShelter(geometry: THREE.BufferGeometry, worldMatrix: THREE.Matrix4): THREE.BufferGeometry[] {
  const baked = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  baked.applyMatrix4(worldMatrix);
  const points = baked.getAttribute('position');
  const subsets: number[][] = [[], []];
  for (let i = 0; i < points.count; i += 3) {
    const y = (points.getY(i) + points.getY(i + 1) + points.getY(i + 2)) / 3;
    const subset = subsets[y >= BUS_STOPS.roofSplit ? 1 : 0];
    subset?.push(i, i + 1, i + 2);
  }
  const pieces = subsets.filter((vertices) => vertices.length > 0).map((vertices) => {
    const result = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(baked.attributes)) {
      const values = new Float32Array(vertices.length * attribute.itemSize);
      for (const [index, vertex] of vertices.entries()) {
        for (let item = 0; item < attribute.itemSize; item++) values[index * attribute.itemSize + item] = attribute.getComponent(vertex, item);
      }
      result.setAttribute(name, new THREE.BufferAttribute(values, attribute.itemSize));
    }
    result.computeBoundingBox();
    return result;
  });
  baked.dispose();
  return pieces;
}

export function buildBusStops(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const stops = planBusStops(world);
  const group = new THREE.Group();
  group.name = 'Bus stops';
  const overlays: THREE.Object3D[] = [];
  if (!stops.length) return { group, overlays };
  const matrix = new THREE.Matrix4(), transform = new THREE.Matrix4();
  const byVariant = [stops.map((stop) => stop.shelter), stops.map((stop) => stop.pole)].map((parts) => chunkParts(parts));
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(BUS_STOPS.shadowUrl), transparent: true,
    opacity: BUS_STOPS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const groundShadows = new Map<BusStopPart, { mesh: THREE.InstancedMesh; index: number }>();
  byVariant.forEach((cells, variant) => {
    for (const members of cells) {
      const shadows = new THREE.InstancedMesh(busShadowGeometry(variant), shadowMaterial, members.length);
      members.forEach((part, index) => {
        shadows.setMatrixAt(index, placement(part, matrix, BUS_STOPS.sink + BUS_STOPS.shadowLift, BUS_STOPS.shadowReach));
        groundShadows.set(part, { mesh: shadows, index });
      });
      shadows.computeBoundingSphere();
      shadows.layers.set(UNREFLECTED_LAYER);
      group.add(shadows);
      overlays.push(shadows);
    }
  });
  const glass = glassMaterial();
  void new GLTFLoader().loadAsync(BUS_STOPS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const shelters = new Map<BusStopPart, Fixture>();
    const signs = new Map<BusStopPart, ReturnType<typeof breakawayPost>>();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /BusStop\d$/.test(part.parent.name) ? part.parent.name : part.name;
      const variant = Number(/(\d+)$/.exec(owner)?.[1] ?? '-1');
      const glazed = owner.startsWith('BusGlass');
      if (!byVariant[variant]?.length) return;
      const split = variant === 0 && !glazed;
      const pieces = split ? splitShelter(part.geometry, part.matrixWorld) : [part.geometry];
      const bodyLocal = split ? new THREE.Matrix4() : part.matrixWorld;
      for (const members of byVariant[variant] ?? []) {
        for (const [pieceIndex, geometry] of pieces.entries()) {
          const batch = new THREE.InstancedMesh(geometry, glazed ? glass : part.material, members.length);
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          const bounds = geometry.boundingBox;
          if (!bounds) continue;
          members.forEach((stop, index) => {
            placement(stop, matrix);
            batch.setMatrixAt(index, transform.multiplyMatrices(matrix, bodyLocal));
            if (variant === 1) {
              let sign = signs.get(stop);
              if (!sign) {
                sign = breakawayPost(world.roadside, stop, BUS_STOPS.poleWidth, BUS_STOPS.poleHeight, BUS_STOPS.panelWidth, BUS_STOPS.panelHeight);
                signs.set(stop, sign);
                const shadow = groundShadows.get(stop);
                if (shadow) bindFixtureInstance(sign.fixture, null, shadow.mesh, shadow.index);
              }
              bindFixtureInstance(sign.fixture, sign.part, batch, index);
            } else {
              let fixture = shelters.get(stop);
              if (!fixture) {
                fixture = shelterFixture(world, stop);
                shelters.set(stop, fixture);
                const shadow = groundShadows.get(stop);
                if (shadow) bindFixtureInstance(fixture, null, shadow.mesh, shadow.index);
              }
              const local = bounds.clone().applyMatrix4(bodyLocal);
              const centre = local.getCenter(new THREE.Vector3()).applyMatrix4(matrix);
              const half = local.getSize(new THREE.Vector3()).multiplyScalar(0.5);
              const mass = glazed ? BUS_STOPS.glassMass : pieceIndex === 0 ? BUS_STOPS.frameMass : BUS_STOPS.roofMass;
              const fragment = fixturePart(fixture, vec(centre.x, centre.y, centre.z), vec(half.x, half.y, half.z), stop.yaw, mass);
              bindFixtureInstance(fixture, fragment, batch, index);
            }
          });
          batch.computeBoundingSphere();
          batch.castShadow = !glazed;
          batch.receiveShadow = !glazed;
          group.add(batch);
        }
      }
    });
  }).catch((error: unknown) => {
    group.clear();
    overlays.splice(0);
    console.warn('Could not load bus stops.', error);
  });
  return { group, overlays };
}
