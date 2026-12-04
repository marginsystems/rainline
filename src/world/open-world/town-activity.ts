import * as THREE from 'three';
import type { CarState } from '../../../sim/car.ts';
import { smoothstep } from '../../../sim/math.ts';
import { bumpPedestrian, bumpTownTraffic, createPedestrian, createTownTraffic, signalAt, stepPedestrian, stepTownTraffic, TOWN, type Crossing, type Pedestrian } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { loadFleetView, type FleetCar, type FleetView } from './fleet-view.ts';

const LIFE = {
  pedestrianParts: 15,
  pedestrianReach: 102,
  pedestrianLowReach: 64,
  bodyModel: 'models/traffic/sedan.glb',
  vehicleReach: 240,
  skin: [0xb48466, 0x885940, 0xcdab89, 0xa16d52],
  jacket: [0x6c4140, 0x777e6a, 0x574858, 0x4c5e72, 0x957855],
  pants: [0x434650, 0x484740, 0x38434a],
  hair: 0x2e2620,
  shoes: 0x37322c,
  torsoHeight: 1.2,
  hipHeight: 0.89,
  upperLeg: 0.43,
  lowerLeg: 0.41,
  upperArm: 0.31,
  lowerArm: 0.29,
  strideLength: 1.34,
  walkSwing: 0.56,
  fallRadians: 1.47,
  getUpSeconds: 0.52,
  fallInSeconds: 0.34,
} as const;

export interface TownActivity {
  readonly group: THREE.Group;
  readonly pedestrianMesh: THREE.InstancedMesh;
  step(seconds: number, dt: number, player: CarState): void;
  draw(x: number, z: number, detail: number, seconds: number, camera: THREE.Camera): void;
  bump(car: CarState, fromX: number, fromZ: number, bottom: number): { pedestrian: boolean; impact: number };
}

export function buildTownActivity(world: World, crossings: readonly Crossing[], hideFromAo: (object: THREE.Object3D) => void): TownActivity {
  const group = new THREE.Group();
  const people = crossings.flatMap((crossing) => Array.from({ length: TOWN.pedestriansPerCrossing }, (_, i) => createPedestrian(crossing, i)));
  const cars = createTownTraffic(world);
  const vehicleViews: FleetCar[] = [];
  let fleet: FleetView | null = null;
  if (cars.length > 0) {
    void loadFleetView(LIFE.bodyModel, cars.length, { lightbar: false }).then((view) => {
      fleet = view;
      group.add(view.group);
      for (const overlay of [...view.glass, ...view.overlays]) hideFromAo(overlay);
    }).catch((error: unknown) => console.warn('Malibu ambient traffic could not load.', error));
  }
  const mesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.5, 9, 7),
    new THREE.MeshStandardMaterial({ roughness: 0.87, metalness: 0 }),
    people.length * LIFE.pedestrianParts,
  );
  mesh.name = 'Malibu articulated pedestrians';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.count = 0;
  mesh.layers.set(UNREFLECTED_LAYER);
  group.add(mesh);
  hideFromAo(mesh);

  const yAxis = new THREE.Vector3(0, 1, 0), xAxis = new THREE.Vector3(1, 0, 0);
  const translate = new THREE.Vector3(), scale = new THREE.Vector3();
  const unit = new THREE.Vector3(1, 1, 1), rootAt = new THREE.Vector3();
  const facing = new THREE.Quaternion(), rotate = new THREE.Quaternion();
  const root = new THREE.Matrix4(), part = new THREE.Matrix4(), worldPart = new THREE.Matrix4();
  const colour = new THREE.Color();
  const append = (x: number, y: number, z: number, width: number, height: number, depth: number, pitch: number, tint: number): void => {
    part.compose(translate.set(x, y, z), rotate.setFromAxisAngle(xAxis, pitch), scale.set(width, height, depth));
    mesh.setMatrixAt(mesh.count, worldPart.multiplyMatrices(root, part));
    mesh.setColorAt(mesh.count, colour.setHex(tint));
    mesh.count++;
  };
  const pose = (ped: Pedestrian, index: number): void => {
    const fallAge = TOWN.fallSeconds - ped.down;
    const fallen = ped.down > 0 ? smoothstep(0, LIFE.fallInSeconds, fallAge) * smoothstep(0, LIFE.getUpSeconds, ped.down) : 0;
    const spin = ped.stride * Math.PI * 2 / LIFE.strideLength;
    const swing = ped.walking ? Math.sin(spin) * LIFE.walkSwing : 0;
    const bob = ped.walking ? Math.abs(Math.sin(spin)) * 0.035 : 0;
    const origin = LIFE.hipHeight;
    facing.setFromAxisAngle(yAxis, ped.yaw);
    facing.multiply(rotate.setFromAxisAngle(xAxis, -fallen * LIFE.fallRadians));
    root.compose(rootAt.set(ped.x, ped.y + origin * (1 - fallen) + fallen * 0.22 + bob, ped.z), facing, unit);
    const skin = LIFE.skin[index % LIFE.skin.length] ?? LIFE.skin[0];
    const jacket = LIFE.jacket[index % LIFE.jacket.length] ?? LIFE.jacket[0];
    const pants = LIFE.pants[index % LIFE.pants.length] ?? LIFE.pants[0];
    append(0, LIFE.torsoHeight - origin, 0, 0.44, 0.61, 0.28, -0.045, jacket);
    append(0, 0, 0, 0.38, 0.23, 0.25, 0, pants);
    append(0, 0.58, 0, 0.12, 0.16, 0.13, 0, skin);
    append(0, 0.72, 0.01, 0.205, 0.25, 0.2, 0, skin);
    append(0, 0.785, -0.019, 0.223, 0.158, 0.207, 0, LIFE.hair);
    for (const side of [-1, 1]) {
      const leg = side * swing;
      const knee = leg + Math.max(0, -leg) * -0.52 - 0.11;
      const upperY = -Math.cos(leg) * LIFE.upperLeg, upperZ = -Math.sin(leg) * LIFE.upperLeg;
      const lowerY = -Math.cos(knee) * LIFE.lowerLeg, lowerZ = -Math.sin(knee) * LIFE.lowerLeg;
      append(side * 0.11, upperY / 2, upperZ / 2, 0.17, 0.5, 0.175, leg, pants);
      append(side * 0.11, upperY + lowerY / 2, upperZ + lowerZ / 2, 0.13, 0.46, 0.135, knee, pants);
      append(side * 0.11, upperY + lowerY - 0.015, upperZ + lowerZ + 0.063, 0.14, 0.105, 0.25, leg * 0.18, LIFE.shoes);
      const arm = -side * swing * 0.74 + fallen * 0.76;
      const elbow = arm - 0.21;
      const handY = -Math.cos(arm) * LIFE.upperArm, handZ = -Math.sin(arm) * LIFE.upperArm;
      append(side * 0.23, 0.43 + handY / 2, handZ / 2, 0.126, 0.38, 0.132, arm, jacket);
      append(side * 0.25, 0.43 + handY - Math.cos(elbow) * LIFE.lowerArm * 0.55, handZ - Math.sin(elbow) * LIFE.lowerArm * 0.55, 0.099, 0.31, 0.107, elbow, skin);
    }
  };

  return {
    group, pedestrianMesh: mesh,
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
      stepTownTraffic(cars, crossings, signals, dt, player);
    },
    draw(x, z, detail, seconds, camera) {
      const limit = detail >= 70 ? LIFE.pedestrianReach : LIFE.pedestrianLowReach;
      const hadPeople = mesh.count > 0;
      mesh.count = 0;
      people.forEach((ped, index) => {
        if ((ped.x - x) ** 2 + (ped.z - z) ** 2 < limit ** 2) pose(ped, index);
      });
      mesh.visible = mesh.count > 0;
      if (hadPeople || mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
      if (!fleet) return;
      vehicleViews.length = 0;
      for (const car of cars) {
        if ((car.x - x) ** 2 + (car.z - z) ** 2 >= LIFE.vehicleReach ** 2) continue;
        vehicleViews.push({ x: car.x, y: 0, z: car.z, yaw: car.yaw, pitch: 0, paint: car.paint, strobe: false, dim: false, braking: car.braking });
      }
      fleet.update(vehicleViews, seconds, camera);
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
      if (fleet) for (const vehicle of cars) impact = Math.max(impact, bumpTownTraffic(car, vehicle, bottom));
      return { pedestrian, impact };
    },
  };
}
