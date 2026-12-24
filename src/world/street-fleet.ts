import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';
import { closeRims, dressStreet, openStreetCar, STREET_CAR, streetMaterial, streetUniforms, type StreetPart, type StreetUniforms } from './street-car.ts';

export const STREET_FLEET = {
  ahead: [78, 88],
  behind: [36, 44],
  fastestSpin: 18,
  leastRadius: 0.1,
  brakeRate: 22,
  melt: { from: [12, 36], rate: 7 },
  longestStep: 0.1,
  blink: { hertz: 1.45, soft: 0.22 },
} as const;

const NEAR: readonly StreetPart[] = ['Body', 'Trim', 'Glass'];
const FULL_TURN = Math.PI * 2;

export interface StreetRide {
  readonly key: object;
  readonly ahead: number;
  readonly speed: number;
  readonly braking: boolean;
  readonly hurt: boolean;
  readonly plate: number;
}

export interface RideState {
  near: boolean;
  turn: number;
  brake: number;
  melt: number;
}

export interface NearReach {
  readonly ahead: readonly [enter: number, leave: number];
  readonly behind: readonly [enter: number, leave: number];
}

export function isNear({ ahead, behind }: NearReach, before: boolean, along: number): boolean {
  const slack = before ? 1 : 0;
  return along < ahead[slack] && along > -behind[slack];
}

export function spun(turn: number, speed: number, radius: number, dt: number): number {
  return (turn + Math.min(Math.abs(speed) / Math.max(radius, STREET_FLEET.leastRadius), STREET_FLEET.fastestSpin) * dt) % FULL_TURN;
}

export const meltAt = (speed: number, radius: number): number => smoothstep(...STREET_FLEET.melt.from, Math.abs(speed) / Math.max(radius, STREET_FLEET.leastRadius));

export const turnWith = (turn: number, melt: number): number => turn + FULL_TURN * Math.round(melt * STREET_CAR.wheel.steps);

export function blinkAt(seconds: number): number {
  const { hertz, soft } = STREET_FLEET.blink;
  return Math.min(1, Math.max(0, Math.sin(seconds * FULL_TURN * hertz) / soft * 0.5 + 0.5));
}

class Row {
  readonly meshes: THREE.InstancedMesh[] = [];
  private readonly matrices: THREE.InstancedBufferAttribute;
  private readonly paints: THREE.InstancedBufferAttribute;
  private readonly cars: THREE.InstancedBufferAttribute;
  private count = 0;
  private before = -1;

  constructor(parts: readonly StreetPart[], shapes: ReadonlyMap<StreetPart, THREE.BufferGeometry>, uniforms: StreetUniforms, most: number) {
    const moving = (wide: number): THREE.InstancedBufferAttribute => new THREE.InstancedBufferAttribute(new Float32Array(most * wide), wide).setUsage(THREE.DynamicDrawUsage);
    this.matrices = moving(16);
    this.paints = moving(3);
    this.cars = moving(4);
    for (const part of parts) {
      const shape = shapes.get(part);
      if (!shape) continue;
      const material = streetMaterial(part), mesh = new THREE.InstancedMesh(shape, material, most);
      dressStreet(material, part, uniforms);
      shape.setAttribute('aCar', this.cars);
      mesh.instanceMatrix = this.matrices;
      if (part === 'Body' || part === 'Far') mesh.instanceColor = this.paints;
      mesh.name = `street-${part.toLowerCase()}`;
      mesh.castShadow = mesh.receiveShadow = part !== 'Glass';
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes.push(mesh);
    }
  }

  begin(): void {
    this.count = 0;
  }

  put(matrix: THREE.Matrix4, paint: THREE.Color, plate: number, brake: number, hurt: number, turn: number): void {
    matrix.toArray(this.matrices.array, this.count * 16);
    paint.toArray(this.paints.array, this.count * 3);
    this.cars.setXYZW(this.count, plate, brake, hurt, turn);
    this.count += 1;
  }

  end(): void {
    if (this.count > 0 || this.before !== 0) {
      for (const mesh of this.meshes) {
        mesh.count = this.count;
        mesh.visible = this.count > 0;
      }
      this.matrices.needsUpdate = this.paints.needsUpdate = this.cars.needsUpdate = true;
    }
    this.before = this.count;
  }
}

export interface StreetFleet {
  readonly bounds: THREE.Box3;
  readonly meshes: readonly THREE.InstancedMesh[];
  readonly glass: readonly THREE.InstancedMesh[];
  begin(seconds: number, night: number): void;
  put(matrix: THREE.Matrix4, paint: THREE.Color, ride: StreetRide): boolean;
  end(): void;
}

export function createStreetFleet(scene: THREE.Object3D, most: number): StreetFleet | null {
  const car = openStreetCar(scene);
  if (!car) return null;
  closeRims(car.parts.get('Trim'), car.axles);
  const uniforms = streetUniforms(car.axles, true), near = new Row(NEAR, car.parts, uniforms, most), far = new Row(['Far'], car.parts, uniforms, most), states = new WeakMap<object, RideState>();
  const meshes = [...near.meshes, ...far.meshes];
  let last = 0, dt = 0;
  return {
    bounds: car.bounds,
    meshes,
    glass: meshes.filter(({ material }) => material instanceof THREE.Material && material.name === STREET_CAR.parts[2]),
    begin(seconds, night) {
      dt = Math.min(STREET_FLEET.longestStep, Math.max(0, seconds - last));
      last = seconds;
      uniforms.uStreet.value.x = night;
      uniforms.uStreet.value.y = blinkAt(seconds);
      near.begin();
      far.begin();
    },
    put(matrix, paint, { key, ahead, speed, braking, hurt, plate }) {
      const melt = meltAt(speed, car.axles.x), state = states.get(key) ?? { near: false, turn: 0, brake: 0, melt };
      state.near = isNear(STREET_FLEET, state.near, ahead);
      state.turn = spun(state.turn, speed, car.axles.x, dt);
      state.brake += ((braking ? 1 : 0) - state.brake) * (1 - Math.exp(-dt * STREET_FLEET.brakeRate));
      state.melt += (melt - state.melt) * (1 - Math.exp(-dt * STREET_FLEET.melt.rate));
      states.set(key, state);
      (state.near ? near : far).put(matrix, paint, plate, state.brake, hurt ? 1 : 0, turnWith(state.turn, state.melt));
      return state.near;
    },
    end() {
      near.end();
      far.end();
    },
  };
}
