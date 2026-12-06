import * as THREE from 'three';
import type { CarState } from '../../../sim/car.ts';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { damp, smoothstep } from '../../../sim/math.ts';
import { bumpPedestrian, bumpTownTraffic, createPedestrian, createTownTraffic, signalAt, stepPedestrian, stepTownTraffic, TOWN, type Crossing } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { footPose, GAIT, walkingFoot } from './town-gait.ts';
import type { OfferExhaust } from '../../fx/near-exhaust.ts';
import type { CoastalPose, CoastalVisitor } from './coastal-people.ts';
import { loadFleetView, type FleetCar, type FleetView } from './fleet-view.ts';

const LIFE = {
  pedestrianParts: 24,
  pedestrianReach: 102,
  pedestrianLowReach: 64,
  bodyModel: 'models/traffic/sedan.glb',
  vehicleReach: 240,
  beachTops: [0x8c624f, 0xb3bfbd, 0x938470, 0x576b66, 0xd2b197],
  beachShorts: [0x5e686b, 0xb0a184, 0x6e6659],
  seatedHip: 0.25,
  beachCollar: 0.162,
  beachSleeve: 0.113,
  skin: [0xb48466, 0x885940, 0xcdab89, 0xa16d52],
  jacket: [0x6c4140, 0x777e6a, 0x574858, 0x4c5e72, 0x957855],
  pants: [0x434650, 0x484740, 0x38434a],
  hair: 0x2e2620,
  shoes: 0x37322c,
  torsoHeight: 1.2,
  upperArm: 0.31,
  lowerArm: 0.29,
  walkSwing: 0.56,
  fallRadians: 1.47,
  getUpSeconds: 0.52,
  fallInSeconds: 0.34,
  insideStep: 0.107,
  sole: 0x666159,
  collar: 0x9d9585,
  bag: 0x464739,
  seams: 0x343637,
  scale: [1, 0.94, 1.04, 0.975, 1.015],
  lookByLane: 0.55,
  lookSeconds: 3.5,
} as const;

export interface TownActivity {
  readonly group: THREE.Group;
  readonly pedestrianMesh: THREE.InstancedMesh;
  readonly overlays: readonly THREE.Object3D[];
  step(seconds: number, dt: number, player: CarState): void;
  draw(x: number, z: number, detail: number, seconds: number, camera: THREE.Camera, exhaust?: OfferExhaust, visitors?: (offer: CoastalVisitor) => void): void;
  bump(car: CarState, fromX: number, fromZ: number, bottom: number): { pedestrian: boolean; impact: number };
  dispose(): void;
}

export function buildTownActivity(world: World, crossings: readonly Crossing[], hideFromAo: (object: THREE.Object3D) => void, prepare: (object: THREE.Object3D) => Promise<void>, coastalCapacity = 0): TownActivity {
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const registerOverlay = (object: THREE.Object3D): void => {
    overlays.push(object);
    hideFromAo(object);
  };
  const people = crossings.flatMap((crossing) => Array.from({ length: TOWN.pedestriansPerCrossing }, (_, i) => createPedestrian(crossing, i)));
  const cars = createTownTraffic(world);
  const vehicleViews: FleetCar[] = [];
  let fleet: FleetView | null = null;
  let disposed = false;
  if (cars.length > 0) {
    void loadFleetView(LIFE.bodyModel, cars.length, { lightbar: false, prepare }).then((view) => {
      if (disposed) {
        view.dispose();
        return;
      }
      fleet = view;
      group.add(view.group);
      for (const overlay of [...view.glass, ...view.overlays]) registerOverlay(overlay);
    }).catch((error: unknown) => console.warn('Malibu ambient traffic could not load.', error));
  }
  const fabric = new THREE.MeshStandardMaterial({ roughness: 0.87, metalness: 0 });
  const make = (geometry: THREE.BufferGeometry, name: string): THREE.InstancedMesh => {
    const batch = new THREE.InstancedMesh(geometry, fabric, (people.length + coastalCapacity) * LIFE.pedestrianParts);
    batch.name = name;
    batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    batch.frustumCulled = false;
    batch.receiveShadow = true;
    batch.count = 0;
    batch.layers.set(UNREFLECTED_LAYER);
    group.add(batch);
    registerOverlay(batch);
    return batch;
  };
  const mesh = make(new THREE.SphereGeometry(0.5, 9, 7), 'Malibu articulated pedestrians');
  const structured = make(new RoundedBoxGeometry(1, 1, 1, 1, 0.19), 'Malibu jackets, footwear, and bags');
  const batches = [mesh, structured];
  const movements = new Float32Array(people.length);
  const visitorPaces = new Map<number, number>();
  const leg = footPose();
  let previousDraw: number | null = null;

  const yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
  const translate = new THREE.Vector3(), scale = new THREE.Vector3();
  const unit = new THREE.Vector3(1, 1, 1), rootAt = new THREE.Vector3();
  const facing = new THREE.Quaternion(), rotate = new THREE.Quaternion();
  const root = new THREE.Matrix4(), part = new THREE.Matrix4(), worldPart = new THREE.Matrix4();
  const colour = new THREE.Color();
  const append = (x: number, y: number, z: number, width: number, height: number, depth: number, pitch: number, tint: number, batch = mesh): void => {
    part.compose(translate.set(x, y, z), rotate.setFromAxisAngle(xAxis, pitch), scale.set(width, height, depth));
    batch.setMatrixAt(batch.count, worldPart.multiplyMatrices(root, part));
    batch.setColorAt(batch.count, colour.setHex(tint));
    batch.count++;
  };
  const pose = (ped: CoastalPose, index: number, seconds: number, pace: number, fallen: number, style: 'street' | 'beach' | 'seated' | 'balcony'): void => {
    const seated = style === 'seated';
    const swim = seated || style === 'beach';
    const spin = ped.stride * Math.PI * 2 / GAIT.stride;
    const swing = Math.sin(spin) * LIFE.walkSwing * pace;
    const bob = Math.abs(Math.sin(spin)) * GAIT.bounce * pace;
    const origin = GAIT.hipHeight;
    facing.setFromAxisAngle(yAxis, ped.yaw);
    facing.multiply(rotate.setFromAxisAngle(xAxis, -fallen * LIFE.fallRadians));
    const stature = LIFE.scale[index % LIFE.scale.length] ?? 1;
    root.compose(rootAt.set(ped.x, ped.y + ((seated ? LIFE.seatedHip : origin) * (1 - fallen) + fallen * 0.22 + bob) * stature, ped.z), facing, unit.setScalar(stature));
    const skin = LIFE.skin[index % LIFE.skin.length] ?? LIFE.skin[0];
    const tops = swim ? LIFE.beachTops : LIFE.jacket;
    const bottoms = swim ? LIFE.beachShorts : LIFE.pants;
    const jacket = tops[index % tops.length] ?? tops[0];
    const pants = bottoms[index % bottoms.length] ?? bottoms[0];
    const watch = ped.waiting ? Math.sin(seconds * Math.PI * 2 / LIFE.lookSeconds + index) * LIFE.lookByLane : 0;
    const breath = Math.sin(seconds * 2.1 + index) * 0.016 * (1 - pace);
    const head = Math.sin(watch) * 0.043;
    const coat = index % 3 === 0;
    append(0, LIFE.torsoHeight - origin + breath, 0, swim ? 0.38 : coat ? 0.43 : 0.4, coat && !swim ? 0.55 : 0.51, swim ? 0.235 : 0.263, seated ? -0.11 : -0.045, jacket, swim ? mesh : structured);
    append(0, 0, 0, 0.38, 0.23, 0.25, 0, pants);
    if (swim) append(0, 0.56 + breath, 0, LIFE.beachCollar, 0.14, 0.146, 0, skin);
    else append(0, 0.55 + breath, 0, 0.22, 0.095, 0.21, 0, LIFE.collar, structured);
    append(head, 0.71 + breath, 0.019, 0.205, 0.24, 0.19, 0, skin);
    append(head * 0.73, 0.772 + breath, -0.025, 0.215, 0.149, 0.2, 0, LIFE.hair);
    append(head + Math.sin(watch) * 0.058, 0.697 + breath, 0.102 - Math.abs(watch) * 0.041, 0.072, 0.067, 0.067, 0, skin);
    if (index % 3 === 1 && !swim) {
      append(0.014, 0.295, -0.169, 0.291, 0.371, 0.164, -0.085, LIFE.bag, structured);
      append(0.114, 0.36, 0.139, 0.039, 0.39, 0.052, -0.13, LIFE.bag, structured);
    } else if (index % 3 === 2) {
      append(head, 0.806, 0.016, 0.23, 0.106, 0.217, 0, LIFE.seams);
      append(head, 0.792, 0.126, 0.189, 0.031, 0.125, 0, LIFE.seams, structured);
    }
    for (const side of [-1, 1]) {
      walkingFoot(ped.stride, side, pace, bob, leg);
      if (seated) {
        leg.kneeY = 0.13;
        leg.kneeZ = 0.36;
        leg.y = -0.18;
        leg.z = 0.65;
      }
      const thigh = Math.atan2(-leg.kneeZ, -leg.kneeY);
      const shin = Math.atan2(leg.kneeZ - leg.z, leg.kneeY - leg.y);
      const hip = side * LIFE.insideStep;
      append(hip, leg.kneeY / 2, leg.kneeZ / 2, 0.165, GAIT.femur + 0.075, 0.175, thigh, pants);
      append(hip, (leg.kneeY + leg.y) / 2, (leg.kneeZ + leg.z) / 2, 0.125, GAIT.shin + 0.061, 0.128, shin, swim ? skin : pants);
      append(hip, leg.y, leg.z + 0.064, 0.135, 0.105, 0.251, 0, LIFE.shoes, structured);
      append(hip, leg.y - 0.052, leg.z + 0.062, 0.141, 0.023, 0.256, 0, LIFE.sole, structured);
      const arm = seated ? -0.57 : -side * swing * 0.74 + fallen * 0.76 + (side > 0 && ped.waiting ? 0.14 * Math.sin(seconds * 1.8 + index) : 0);
      const elbow = arm - 0.21;
      const handY = -Math.cos(arm) * LIFE.upperArm, handZ = -Math.sin(arm) * LIFE.upperArm;
      append(side * 0.23, 0.43 + handY / 2, handZ / 2, 0.126, 0.38, 0.132, arm, swim ? skin : jacket);
      if (swim) append(side * 0.21, 0.43 + handY * 0.18, handZ * 0.18, 0.138, LIFE.beachSleeve * 1.65, 0.14, arm, jacket);
      append(side * 0.25, 0.43 + handY - Math.cos(elbow) * LIFE.lowerArm * 0.55, handZ - Math.sin(elbow) * LIFE.lowerArm * 0.55, 0.099, 0.31, 0.107, elbow, skin);
    }
  };

  return {
    group, pedestrianMesh: mesh, overlays,
    step(seconds, dt, player) {
      const signals = crossings.map((crossing) => signalAt(seconds, crossing.offset));
      for (let i = 0; i < crossings.length; i++) {
        const state = signals[i];
        if (!state) continue;
        for (let j = 0; j < TOWN.pedestriansPerCrossing; j++) {
          const person = people[i * TOWN.pedestriansPerCrossing + j];
          if (person) stepPedestrian(person, state, dt);
        }
      }
      stepTownTraffic(cars, crossings, signals, dt, player, world);
    },
    draw(x, z, detail, seconds, camera, exhaust, visitors) {
      const limit = detail >= 70 ? LIFE.pedestrianReach : LIFE.pedestrianLowReach;
      const dt = Math.min(0.1, seconds - (previousDraw ?? seconds));
      previousDraw = seconds;
      for (const batch of batches) batch.count = 0;
      people.forEach((ped, index) => {
        if ((ped.x - x) ** 2 + (ped.z - z) ** 2 >= limit ** 2) return;
        const fallAge = TOWN.fallSeconds - ped.down;
        const fallen = ped.down > 0 ? smoothstep(0, LIFE.fallInSeconds, fallAge) * smoothstep(0, LIFE.getUpSeconds, ped.down) : 0;
        const pace = damp(movements[index] ?? 0, ped.walking ? 1 : 0, GAIT.stopDamping, dt);
        movements[index] = pace;
        pose(ped, index, seconds, pace, fallen, 'street');
      });
      visitors?.((person, seed, style, key) => {
        const visitorPace = damp(visitorPaces.get(key) ?? 0, person.walking ? 1 : 0, GAIT.stopDamping, dt);
        visitorPaces.set(key, visitorPace);
        pose(person, seed, seconds, visitorPace, 0, style);
      });
      for (const batch of batches) {
        batch.visible = batch.count > 0;
        if (!batch.visible) continue;
        batch.instanceMatrix.clearUpdateRanges();
        batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
        batch.instanceMatrix.needsUpdate = true;
        const colors = batch.instanceColor;
        if (colors) {
          colors.clearUpdateRanges();
          colors.addUpdateRange(0, batch.count * 3);
          colors.needsUpdate = true;
        }
      }
      if (!fleet) return;
      vehicleViews.length = 0;
      for (const car of cars) {
        if ((car.x - x) ** 2 + (car.z - z) ** 2 >= LIFE.vehicleReach ** 2) continue;
        vehicleViews.push({ x: car.x, y: 0, z: car.z, yaw: car.yaw, pitch: 0, paint: car.paint, strobe: false, dim: false, braking: car.braking, exhaust: { key: car, speed: car.speed } });
      }
      fleet.update(vehicleViews, seconds, camera, exhaust);
    },
    bump(car, fromX, fromZ, bottom) {
      let pedestrian = false, impact = 0;
      for (const person of people) {
        if ((person.x - car.x) ** 2 + (person.z - car.z) ** 2 > 25) continue;
        if (bumpPedestrian(person, car, fromX, fromZ, bottom)) {
          person.yaw = Math.atan2(person.vx, person.vz);
          pedestrian = true;
        }
      }
      for (const vehicle of cars) impact = Math.max(impact, bumpTownTraffic(car, vehicle, bottom));
      return { pedestrian, impact };
    },
    dispose() {
      disposed = true;
    },
  };
}
