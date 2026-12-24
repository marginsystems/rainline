import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../../../sim/math.ts';
import { stepSpring, type SpringState } from '../../ui-spring.ts';
import { Grip, wheelTurn, type Hand, type Side } from './grip.ts';
import { grasp, RIM, type Grasp } from './rim.ts';
import { restingPalms, TOUCH } from './touch.ts';

export const DRIVER = {
  elbow: [0.25, -0.56, -0.04],
  lift: { out: 0.0055, toward: 0.0028 },
  wrist: 0.56,
  straight: 1e-6,
  paddle: { hinge: 0.052, swing: 0.113, hold: 0.085, near: [0.06, 0.2] },
  pull: { response: 0.13, dampingFraction: 0.86 },
  shake: { share: 0.0021, fromKmh: 70, toKmh: 260, rates: [71, 113, 167], jolt: 0.55, most: 0.03, calm: 14, apart: 1.7, halfTurns: 200 },
  nudge: { share: 0.012, fromKmh: 35, toKmh: 130, rates: [0.83, 2.21, 4.9], apart: 1.3 },
  ease: {
    fromKmh: 12,
    toKmh: 75,
    right: { up: -0.055, roll: 0.1, loose: 0.13 },
    left: { up: 0.085, roll: -0.05, loose: 0.05 },
    tight: { from: 0.35, to: 1.5, close: 11, relax: 2.2 },
    breath: { share: 0.035, rates: [0.43, 0.71], apart: 2.4 },
  },
} as const;

export interface HandUniforms {
  readonly uOpen: THREE.IUniform<number>;
  readonly uPull: THREE.IUniform<number>;
  readonly uBend: THREE.IUniform<THREE.Vector4>;
  readonly uWrist: THREE.IUniform<THREE.Vector3>;
}

export const handUniforms = (): HandUniforms => ({ uOpen: { value: 0 }, uPull: { value: 0 }, uBend: { value: new THREE.Vector4(1, 0, 0, 0) }, uWrist: { value: new THREE.Vector3() } });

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
  readonly palm: THREE.Vector3;
  readonly wrist: THREE.Vector3;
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

interface Waves {
  readonly share: number;
  readonly rates: readonly number[];
  readonly apart: number;
}

const waves = (seconds: number, { share, rates, apart }: Waves): number => share * rates.reduce((sum, rate, i) => sum + Math.sin(seconds * rate + i * apart), 0) / rates.length;

export const buzz = (seconds: number, kmh: number): number => waves(seconds, DRIVER.shake) * smoothstep(DRIVER.shake.fromKmh, DRIVER.shake.toKmh, kmh);

export const nudge = (seconds: number, kmh: number): number => waves(seconds, DRIVER.nudge) * smoothstep(DRIVER.nudge.fromKmh, DRIVER.nudge.toKmh, kmh);

export class Driver {
  readonly hands: Readonly<Record<'right' | 'left', HandUniforms>> = { right: handUniforms(), left: handUniforms() };
  readonly grip = new Grip();
  readonly palms: THREE.Vector3[] = restingPalms();
  private readonly wheel: THREE.Object3D;
  private readonly centre: THREE.Vector3;
  private readonly tilt: THREE.Quaternion;
  private readonly level: THREE.Quaternion;
  private readonly axis = new THREE.Vector3();
  private readonly limbs: readonly Limb[];
  private readonly turned = new THREE.Quaternion();
  private readonly carried = new THREE.Quaternion();
  private readonly spot = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private readonly fold = new THREE.Vector3();
  private readonly grasp: Grasp = { x: 0, y: 0, lean: 0, loose: 0 };
  private seconds = 0;
  private knock = 0;
  private gear = 0;
  private eased = 0;
  private firm = 0;

  constructor(scene: THREE.Object3D) {
    this.wheel = find(scene, 'Wheel');
    this.centre = this.wheel.position.clone();
    this.tilt = this.wheel.quaternion.clone();
    this.level = this.tilt.clone().invert();
    this.axis.copy(AXIS).applyQuaternion(this.tilt);
    this.limbs = [this.limb(scene, 1), this.limb(scene, -1)];
  }

  update({ steer, speedKmh, gear, jolt }: DriverState, dt: number): void {
    const { shake, paddle, ease } = DRIVER;
    this.seconds = (this.seconds + dt) % (Math.PI * DRIVER.shake.halfTurns);
    this.knock = damp(this.knock, clamp(jolt * shake.jolt, -shake.most, shake.most), shake.calm, dt);
    this.grip.step(wheelTurn(steer, speedKmh), dt);
    const extra = this.knock + buzz(this.seconds, speedKmh) + nudge(this.seconds, speedKmh), shifted = gear - this.gear, turning = smoothstep(ease.tight.from, ease.tight.to, Math.abs(this.grip.rate));
    this.eased = smoothstep(ease.fromKmh, ease.toKmh, speedKmh);
    this.firm = damp(this.firm, turning, turning > this.firm ? ease.tight.close : ease.tight.relax, dt);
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
    const name = side > 0 ? 'Right' : 'Left', arm = find(scene, `Arm${name}`), rest = arm.position, [x, y, z] = DRIVER.elbow, elbow = new THREE.Vector3(x * side, y, z);
    const uniforms = side > 0 ? this.hands.right : this.hands.left, wrist = uniforms.uWrist.value.copy(rest).sub(this.centre).applyQuaternion(this.level);
    return {
      side, arm, elbow, wrist, uniforms,
      state: side > 0 ? this.grip.right : this.grip.left,
      hand: find(scene, `Hand${name}`),
      paddle: find(scene, side > 0 ? 'PaddleUp' : 'PaddleDown'),
      palm: this.palms[side > 0 ? 0 : 1] ?? new THREE.Vector3(),
      along: elbow.clone().sub(rest).normalize(),
      pull: { x: 0, v: 0 },
      held: 0,
    };
  }

  private place(limb: Limb, extra: number): void {
    const { side, state, hand, wrist, pull, uniforms } = limb, { lift, paddle: { near }, ease } = DRIVER, own = side > 0 ? ease.right : ease.left, { eased, spot } = this;
    const open = clamp(state.lift.x, 0, 1), angle = state.place.x + side * own.up * eased + extra * (1 - open);
    const past = angle - this.grip.turn - extra, { x, y, lean, loose } = grasp(side, past, this.grasp), drawn = clamp(pull.x, 0, 1) * (1 - open);
    const slack = Math.max(own.loose + waves(this.seconds + side, ease.breath), 0) * eased * (1 - this.firm) * (1 - drawn);
    uniforms.uOpen.value = lerp(lerp(loose, 1, slack), 1, open);
    uniforms.uPull.value = drawn * (1 - smoothstep(near[0], near[1], Math.abs(past)));
    hand.quaternion.copy(this.tilt).multiply(this.turned.setFromAxisAngle(AXIS, angle + lean));
    hand.position.set(x, y, 0).applyQuaternion(this.wheel.quaternion).add(spot.set(side * (RIM.radius + lift.out * open), 0, lift.toward * open).applyQuaternion(hand.quaternion)).add(this.centre);
    hand.quaternion.multiply(this.turned.setFromAxisAngle(UP, side * own.roll * eased));
    hand.position.sub(spot.set(side * RIM.radius, 0, 0).applyQuaternion(hand.quaternion));
    limb.arm.position.copy(wrist).applyQuaternion(hand.quaternion).add(hand.position);
    limb.palm.set(TOUCH.palm[0] * side, TOUCH.palm[1], TOUCH.palm[2]).applyQuaternion(hand.quaternion).add(hand.position);
    this.swing(limb);
    this.click(limb, drawn);
  }

  private swing({ hand, arm, elbow, along, uniforms }: Limb): void {
    const { way, spot, fold, carried } = this;
    way.copy(along).applyQuaternion(carried.copy(hand.quaternion).multiply(this.level));
    spot.copy(elbow).sub(arm.position).normalize();
    fold.crossVectors(way, spot);
    const bend = DRIVER.wrist * Math.tanh(Math.atan2(fold.length(), way.dot(spot)) / DRIVER.wrist);
    if (bend > DRIVER.straight) fold.normalize();
    else fold.copy(this.axis);
    arm.quaternion.setFromAxisAngle(fold, bend).multiply(carried);
    fold.applyQuaternion(this.turned.copy(hand.quaternion).invert());
    uniforms.uBend.value.set(fold.x, fold.y, fold.z, bend);
  }

  private click({ side, paddle }: Limb, drawn: number): void {
    const { hinge, swing } = DRIVER.paddle, pulled = lerp(0, -side * swing, drawn);
    paddle.quaternion.copy(this.wheel.quaternion);
    paddle.position.set(side * hinge, 0, 0).sub(this.spot.set(side * hinge, 0, 0).applyAxisAngle(UP, pulled)).applyQuaternion(paddle.quaternion).add(this.centre);
    paddle.quaternion.multiply(this.turned.setFromAxisAngle(UP, pulled));
  }
}
