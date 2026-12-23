import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CarInput, CarState } from '../../sim/car.ts';
import { clamp, damp } from '../../sim/math.ts';
import { createBoostFeel } from '../boost-feel.ts';
import { CarDamage } from './car-damage.ts';
import type { CarVisual } from './car-model.ts';
import { createExhaustBackfire } from './exhaust-backfire.ts';

export const RIDER = {
  bikeUrl: 'models/rider/motorcycle.glb',
  bikeScale: 1,
  wheelRadius: 0.32,
  frontWheelZ: 0.8,
  rearWheelZ: -0.71,
  leanPerLateralAccel: 0.03,
  maxLean: 0.62,
  steerAngle: 0.4,
  kickDecay: 4.5,
  kickLeanAway: 0.2,
  debris: [0x1f4fa8, 0x2a2c30, 0x8d8f94],
  exhaust: [0.2, 0.45, -1.2],
} as const;

export interface Rider extends CarVisual {
  kick(side: 1 | -1): void;
}

export async function loadRider(): Promise<Rider> {
  const loader = new GLTFLoader();
  const bikeFile = await loader.loadAsync(RIDER.bikeUrl);
  const root = new THREE.Group();
  const lean = new THREE.Group();
  root.add(lean);

  const bike = bikeFile.scene;
  bike.scale.setScalar(RIDER.bikeScale);
  bike.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.castShadow = true;
    child.receiveShadow = true;
  });
  const frontWheel = bike.getObjectByName('wheel-front') ?? new THREE.Group();
  const rearWheel = bike.getObjectByName('wheel-back') ?? new THREE.Group();
  const fork = bike.getObjectByName('fork') ?? new THREE.Group();

  lean.add(bike);
  const outlet = new THREE.Object3D();
  outlet.position.set(...RIDER.exhaust);
  lean.add(outlet);
  const fire = createExhaustBackfire([outlet]), feel = createBoostFeel();

  const kicks = [0, 0];
  let leaning = 0;

  return {
    root,
    overlays: [...fire.flames],
    damage: new CarDamage(new THREE.Group()),
    wheels: [{ x: 0, z: RIDER.frontWheelZ, rear: false }, { x: 0, z: RIDER.rearWheelZ, rear: true }],
    exhausts: [outlet.position.clone()],
    debrisColours: RIDER.debris.map((colour) => new THREE.Color(colour)),
    place(x, z, yaw) {
      root.position.set(x, 0, z);
      root.rotation.y = yaw;
    },
    resetRide() {
      fire.reset();
      feel.reset();
    },
    kick(side) {
      kicks[side > 0 ? 1 : 0] = 1;
    },
    update(car: CarState, _input: CarInput, _wallAheadMetres: number, dt: number) {
      const kickLean = ((kicks[1] ?? 0) - (kicks[0] ?? 0)) * RIDER.kickLeanAway;
      leaning = damp(leaning, clamp(car.latAccel * RIDER.leanPerLateralAccel, -RIDER.maxLean, RIDER.maxLean), 8, dt);
      lean.rotation.z = -leaning + kickLean;
      fork.rotation.y = clamp(car.wheelAngle, -RIDER.steerAngle, RIDER.steerAngle);
      const turn = (car.forwardSpeed / RIDER.wheelRadius) * dt;
      frontWheel.rotation.x += turn;
      rearWheel.rotation.x += turn + car.wheelSpin * dt * 30;
      feel.step(car.boosting, car.boost, dt);
      fire.update(null, dt, feel, { speed: car.speed, aside: 0 });
      kicks.forEach((amount, i) => {
        const next = damp(amount, 0, RIDER.kickDecay, dt);
        kicks[i] = next < 0.01 ? 0 : next;
      });
    },
    localToWorld(x, y, z, out) {
      return root.localToWorld(out.set(x, y, z));
    },
  };
}
