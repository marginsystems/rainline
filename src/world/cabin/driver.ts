import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../../../sim/math.ts';
import { stepSpring, type SpringState } from '../../ui-spring.ts';
import { Grip, wheelTurn, type Hand, type Side } from './grip.ts';

export const DRIVER = {
  elbow: [0.352, -0.47, -0.105],
  lift: { out: 0.017, toward: 0.021 },
  follow: 0.5,
  twist: 0.8,
  paddle: { hinge: 0.052, swing: 0.113, hold: 0.085 },
  pull: { response: 0.13, dampingFraction: 0.86 },
  shake: { share: 0.0021, fromKmh: 70, toKmh: 260, rates: [71, 113, 167], jolt: 0.55, most: 0.03, calm: 14, apart: 1.7, halfTurns: 200 },
} as const;

export interface HandUniforms {
  readonly uOpen: THREE.IUniform<number>;
  readonly uPull: THREE.IUniform<number>;
}

export const handUniforms = (): HandUniforms => ({ uOpen: { value: 0 }, uPull: { value: 0 } });

export interface DriverState {
  readonly steer: number;
  readonly speedKmh: number;
  readonly gear: number;
  readonly jolt: number;
}

interface Limb {
  readonly side: Side;
  readonly state: Hand;
  readonly hand: THREE.Object3D;
  readonly arm: THREE.Object3D;
  readonly paddle: THREE.Object3D;
  readonly wrist: THREE.Vector3;
  readonly rest: THREE.Vector3;
  readonly elbow: THREE.Vector3;
  readonly along: THREE.Vector3;
  readonly pull: SpringState;
  readonly uniforms: HandUniforms;
  held: number;
}

const AXIS = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);

function find(scene: THREE.Object3D, name: string): THREE.Object3D {
  const found = scene.getObjectByName(name);
  if (!found) throw new Error(`the cabin has no ${name}`);
  return found;
}

export function buzz(seconds: number, kmh: number): number {
  const { share, fromKmh, toKmh, rates } = DRIVER.shake;
  return share * smoothstep(fromKmh, toKmh, kmh) * rates.reduce((sum, rate, i) => sum + Math.sin(seconds * rate + i * DRIVER.shake.apart), 0) / rates.length;
}

export class Driver {
  readonly hands: Readonly<Record<'right' | 'left', HandUniforms>> = { right: handUniforms(), left: handUniforms() };
  readonly grip = new Grip();
  private readonly wheel: THREE.Object3D;
  private readonly centre: THREE.Vector3;
  private readonly tilt: THREE.Quaternion;
  private readonly axis = new THREE.Vector3();
  private readonly limbs: readonly Limb[];
  private readonly turned = new THREE.Quaternion();
  private readonly aim = new THREE.Quaternion();
  private readonly spot = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private seconds = 0;
  private knock = 0;
  private gear = 0;

  constructor(scene: THREE.Object3D) {
    this.wheel = find(scene, 'Wheel');
    this.centre = this.wheel.position.clone();
    this.tilt = this.wheel.quaternion.clone();
    this.axis.copy(AXIS).applyQuaternion(this.tilt);
    this.limbs = [this.limb(scene, 1), this.limb(scene, -1)];
  }

  update({ steer, speedKmh, gear, jolt }: DriverState, dt: number): void {
    const { shake, paddle } = DRIVER;
    this.seconds = (this.seconds + dt) % (Math.PI * DRIVER.shake.halfTurns);
    this.knock = damp(this.knock, clamp(jolt * shake.jolt, -shake.most, shake.most), shake.calm, dt);
    this.grip.step(wheelTurn(steer, speedKmh), dt);
    const extra = this.knock + buzz(this.seconds, speedKmh), shifted = gear - this.gear;
    this.gear = gear;
    this.wheel.quaternion.copy(this.tilt).multiply(this.turned.setFromAxisAngle(AXIS, this.grip.turn + extra));
    for (const limb of this.limbs) {
      if (Math.sign(shifted) === limb.side) limb.held = paddle.hold;
      stepSpring(limb.pull, limb.held > 0 ? 1 : 0, DRIVER.pull, dt);
      limb.held = Math.max(limb.held - dt, 0);
      this.place(limb, extra);
    }
  }

  private limb(scene: THREE.Object3D, side: Side): Limb {
    const name = side > 0 ? 'Right' : 'Left', arm = find(scene, `Arm${name}`), rest = arm.position.clone(), [x, y, z] = DRIVER.elbow, elbow = new THREE.Vector3(x * side, y, z);
    return {
      side, arm, rest, elbow,
      state: side > 0 ? this.grip.right : this.grip.left,
      hand: find(scene, `Hand${name}`),
      paddle: find(scene, side > 0 ? 'PaddleUp' : 'PaddleDown'),
      wrist: rest.clone().sub(this.centre).applyQuaternion(this.tilt.clone().invert()),
      along: elbow.clone().sub(rest).normalize(),
      pull: { x: 0, v: 0 },
      uniforms: side > 0 ? this.hands.right : this.hands.left,
      held: 0,
    };
  }

  private place({ side, state, hand, arm, paddle, wrist, elbow, along, pull, uniforms }: Limb, extra: number): void {
    const { lift, follow, twist } = DRIVER, open = clamp(state.lift.x, 0, 1), drawn = clamp(pull.x, 0, 1) * (1 - open), angle = state.place.x + extra * (1 - open);
    uniforms.uOpen.value = open;
    uniforms.uPull.value = drawn;
    hand.quaternion.copy(this.tilt).multiply(this.turned.setFromAxisAngle(AXIS, angle));
    hand.position.set(side * lift.out * open, 0, lift.toward * open).applyQuaternion(hand.quaternion).add(this.centre);
    arm.position.copy(wrist).applyQuaternion(hand.quaternion).add(hand.position);
    const { spot, way } = this;
    way.copy(along).applyAxisAngle(this.axis, angle);
    spot.copy(elbow).sub(arm.position).normalize().lerp(way, follow).normalize();
    this.aim.setFromUnitVectors(along, spot);
    arm.quaternion.setFromAxisAngle(spot, angle * twist * this.axis.dot(spot)).multiply(this.aim);
    const { hinge, swing } = DRIVER.paddle, pulled = lerp(0, -side * swing, drawn);
    paddle.quaternion.copy(this.wheel.quaternion);
    paddle.position.set(side * hinge, 0, 0).sub(spot.set(side * hinge, 0, 0).applyAxisAngle(UP, pulled)).applyQuaternion(paddle.quaternion).add(this.centre);
    paddle.quaternion.multiply(this.turned.setFromAxisAngle(UP, pulled));
  }
}
