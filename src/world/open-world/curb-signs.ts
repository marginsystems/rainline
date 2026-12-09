import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample } from '../../../sim/world/roads.ts';
import { STREET_CROSSING } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { streetProps } from './street-props.ts';
import { garageApronDistance } from './town-curbs.ts';
import { bindFixtureInstance, breakawayPost } from './fixture-view.ts';

export const CURB_SIGNS = {
  postWidth: 0.09,
  postHeight: 2.9,
  panelWidth: 0.61,
  url: 'models/scenery/curb-signs.glb',
  shadowUrl: 'models/scenery/curb-sign-shadow.png',
  seed: 0xc5b,
  variants: 3,
  weights: [0.26, 0.37, 0.37],
  spacing: [50, 105],
  fromCurb: 0.55,
  junctionClearance: 16,
  lampClearance: 1.5,
  hydrantClearance: 2.2,
  drivewayClearance: 1.5,
  minSpacing: 12,
  yawJitter: 0.05,
  lean: 0.03,
  sink: 0.01,
  shadowReach: 2.4,
  shadowLift: 0.006,
  shadowOpacity: 0.55,
  chunkMetres: 200,
} as const;

export interface CurbSign {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly leanX: number;
  readonly leanZ: number;
  readonly variant: number;
}

export function pickVariant(roll: number): number {
  let total = 0;
  for (const [index, weight] of CURB_SIGNS.weights.entries()) {
    total += weight;
    if (roll < total) return index;
  }
  return CURB_SIGNS.variants - 1;
}

export function planCurbSigns(world: World): CurbSign[] {
  const random = seededRandom(world.map.seed ^ CURB_SIGNS.seed);
  const hydrants = streetProps(world).filter((spot) => spot.model === 'hydrant');
  const signs: CurbSign[] = [];
  const [near, far] = CURB_SIGNS.spacing;
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    for (let s = between(random, near, far) / 2; s < road.length; s += between(random, near, far)) {
      const side = random() < 0.5 ? -1 : 1;
      const variant = pickVariant(random());
      const sample = roadSample(road, roadIndexAt(road, s));
      const lateral = side * (road.halfWidth + CURB_SIGNS.fromCurb);
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      if (onAnyRoad(others, x, z, CURB_SIGNS.junctionClearance)) continue;
      if (world.lampPosts.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < CURB_SIGNS.lampClearance)) continue;
      if (hydrants.some((hydrant) => Math.hypot(hydrant.x - x, hydrant.z - z) < CURB_SIGNS.hydrantClearance)) continue;
      if (world.garages.some((garage) => garageApronDistance(garage, x, z) < CURB_SIGNS.drivewayClearance)) continue;
      if (signs.some((other) => Math.hypot(other.x - x, other.z - z) < CURB_SIGNS.minSpacing)) continue;
      const rightward = (side * sample.nx) * -sample.tz + (side * sample.nz) * sample.tx > 0 ? 1 : -1;
      const hx = rightward * sample.tx, hz = rightward * sample.tz;
      signs.push({
        x, z, variant, y: STREET_CROSSING.walkY - CURB_SIGNS.sink,
        yaw: Math.atan2(-hx, -hz) + between(random, -CURB_SIGNS.yawJitter, CURB_SIGNS.yawJitter),
        leanX: between(random, -CURB_SIGNS.lean, CURB_SIGNS.lean), leanZ: between(random, -CURB_SIGNS.lean, CURB_SIGNS.lean),
      });
    }
  }
  return signs;
}

export function chunkSigns(signs: readonly CurbSign[]): CurbSign[][] {
  const cells = new Map<string, CurbSign[]>();
  for (const sign of signs) {
    const key = `${Math.floor(sign.x / CURB_SIGNS.chunkMetres)},${Math.floor(sign.z / CURB_SIGNS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), sign]);
  }
  return [...cells.values()];
}

function placement(sign: CurbSign, target: THREE.Matrix4, upright: boolean, lift = 0, scale = 1): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sign.yaw);
  const tilt = new THREE.Vector3(sign.leanZ, 0, -sign.leanX);
  const lean = !upright && tilt.lengthSq() > 0 ? new THREE.Quaternion().setFromAxisAngle(tilt.clone().normalize(), tilt.length()) : new THREE.Quaternion();
  return target.compose(new THREE.Vector3(sign.x, sign.y + lift, sign.z), lean.multiply(spin), new THREE.Vector3(scale, 1, scale));
}

export function buildCurbSigns(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const signs = planCurbSigns(world);
  const group = new THREE.Group();
  group.name = 'Curbside signs';
  const overlays: THREE.Object3D[] = [];
  if (!signs.length) return { group, overlays };
  const groundShadows = new Map<CurbSign, { mesh: THREE.InstancedMesh; index: number }>();
  const matrix = new THREE.Matrix4();
  const cells = chunkSigns(signs);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(CURB_SIGNS.shadowUrl), transparent: true,
    opacity: CURB_SIGNS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  for (const cell of cells) {
    const shadows = new THREE.InstancedMesh(shadowGeometry, shadowMaterial, cell.length);
    cell.forEach((sign, index) => {
      shadows.setMatrixAt(index, placement(sign, matrix, true, CURB_SIGNS.sink + CURB_SIGNS.shadowLift, CURB_SIGNS.shadowReach));
      groundShadows.set(sign, { mesh: shadows, index });
    });
    shadows.computeBoundingSphere();
    shadows.layers.set(UNREFLECTED_LAYER);
    group.add(shadows);
    overlays.push(shadows);
  }
  const byVariant = Array.from({ length: CURB_SIGNS.variants }, (_, variant) => cells.map((cell) => cell.filter((sign) => sign.variant === variant)).filter((cell) => cell.length));
  void new GLTFLoader().loadAsync(CURB_SIGNS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    const fixtures = new Map<CurbSign, ReturnType<typeof breakawayPost>>();
    const fixtureFor = (sign: CurbSign) => {
      let pair = fixtures.get(sign);
      if (!pair) {
        pair = breakawayPost(world.roadside, sign, CURB_SIGNS.postWidth, CURB_SIGNS.postHeight, CURB_SIGNS.panelWidth);
        fixtures.set(sign, pair);
        const shadow = groundShadows.get(sign);
        if (shadow) bindFixtureInstance(pair.fixture, null, shadow.mesh, shadow.index);
      }
      return pair;
    };

    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /CurbPost\d$/.test(part.parent.name) ? part.parent.name : part.name;
      for (const members of byVariant[Number(/(\d+)$/.exec(owner)?.[1] ?? '-1')] ?? []) {
        const batch = new THREE.InstancedMesh(part.geometry, part.material, members.length);
        members.forEach((sign, index) => {
          batch.setMatrixAt(index, placed.multiplyMatrices(placement(sign, matrix, false), part.matrixWorld));
          const { fixture, part: body } = fixtureFor(sign);
          bindFixtureInstance(fixture, body, batch, index);
        });
        batch.computeBoundingSphere();
        batch.castShadow = true;
        batch.receiveShadow = true;
        group.add(batch);
      }
    });
  }).catch((error: unknown) => console.warn('Could not load curbside signs.', error));
  return { group, overlays };
}
