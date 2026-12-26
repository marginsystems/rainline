import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../../sim/math.ts';

export const CABIN = {
  seat: [0.34, 1.075, -0.12],
  eye: [0.31, 1.08, -0.075],
  beside: [2.5, 1.3, -0.5],
  doorway: [1.25, 1.12, 0.02],
  lookAhead: 24,
  lookDrop: 1.9,
  lookIn: [0.25, 0.9],
  fov: 59,
  fovAtSpeed: 7,
  seconds: 0.95,
  bodyHiddenWithin: 0.86,
  cabinShownWithin: 0.94,
  surge: 0.0026,
  sway: 0.0034,
  sink: 0.004,
  maxShift: 0.05,
  shiftRate: 7,
  turnLook: 0.16,
  turnRate: 5,
  level: 0.42,
  levelRate: 7.5,
  maxLevel: 0.2,
  maxTip: 0.055,
  joltShare: 0.34,
  tilt: 0.0011,
  maxTilt: 0.016,
  headLevel: 0.4,
} as const;

export interface CabinPose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  readonly up: THREE.Vector3;
}

export interface CabinMotion {
  readonly longAccel: number;
  readonly latAccel: number;
  readonly yawRate: number;
  readonly climb: number;
  readonly jolt?: number;
  readonly flying?: number;
  readonly bank?: number;
}

export interface CabinFeel {
  surge: number;
  sway: number;
  sink: number;
  jolt: number;
  road: number;
}

export const CABIN_FEEL: CabinFeel = { surge: 0, sway: 0, sink: 0, jolt: 0, road: 1 };

export const headUp = (bank: number, out: THREE.Vector3, tilt = 0): THREE.Vector3 => out.set(Math.sin(bank * CABIN.headLevel) + tilt, Math.cos(bank * CABIN.headLevel), 0);

export function eyesOver(tip: number, flying: number): number {
  const held = CABIN.maxTip * Math.tanh(tip / CABIN.maxTip);
  return tip > 0 ? held : lerp(tip, held, flying);
}

export function cabinPath(share: number, start: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const t = clamp(share, 0, 1), u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  const [bx, by, bz] = CABIN.beside, [cx, cy, cz] = CABIN.doorway, [ex, ey, ez] = CABIN.eye;
  return out.set(start.x * a + bx * b + cx * c + ex * d, start.y * a + by * b + cy * c + ey * d, start.z * a + bz * b + cz * c + ez * d);
}

export class CabinView {
  private share = 0;
  private surge = 0;
  private sway = 0;
  private sink = 0;
  private turn = 0;
  private tilt = 0;
  private slope = Number.NaN;
  private readonly local = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();
  readonly pose: CabinPose = { position: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };

  get active(): boolean {
    return this.share > 0;
  }

  get settled(): boolean {
    return this.share >= 1;
  }

  sit(): void {
    this.share = 1;
  }

  leave(): void {
    this.share = 0;
  }

  step(inside: boolean, dt: number): void {
    this.share = clamp(this.share + (inside ? dt : -dt) / CABIN.seconds, 0, 1);
    if (this.share === 0) this.slope = Number.NaN;
  }

  update(car: THREE.Object3D, motion: CabinMotion, outside: THREE.Vector3, outsideTarget: THREE.Vector3, lookingBack: boolean, dt: number): CabinPose {
    const { maxShift: most } = CABIN, eased = smoothstep(0, 1, this.share), { position, target, up } = this.pose;
    this.surge = damp(this.surge, clamp(-motion.longAccel * CABIN.surge, -most, most), CABIN.shiftRate, dt);
    this.sway = damp(this.sway, clamp(motion.latAccel * CABIN.sway, -most, most), CABIN.shiftRate, dt);
    this.sink = damp(this.sink, clamp(-motion.climb * CABIN.sink, -most, most), CABIN.shiftRate, dt);
    Object.assign(CABIN_FEEL, { surge: this.surge / most, sway: this.sway / most, sink: this.sink / most, jolt: motion.jolt ?? 0, road: 1 - (motion.flying ?? 0) });
    this.turn = damp(this.turn, clamp(motion.yawRate * CABIN.turnLook, -CABIN.turnLook, CABIN.turnLook), CABIN.turnRate, dt);
    this.tilt = damp(this.tilt, clamp(motion.latAccel * CABIN.tilt, -CABIN.maxTilt, CABIN.maxTilt), CABIN.turnRate, dt);
    const pitch = clamp(Math.asin(clamp(car.matrixWorld.elements[9] ?? 0, -1, 1)), -CABIN.maxLevel, CABIN.maxLevel);
    this.slope = Number.isFinite(this.slope) && this.share > 0 ? damp(this.slope, pitch, CABIN.levelRate, dt) : pitch;
    this.inverse.copy(car.matrixWorld).invert();
    cabinPath(eased, this.local.copy(outside).applyMatrix4(this.inverse), position);
    position.x += this.sway * eased;
    position.y += (this.sink + (motion.jolt ?? 0) * CABIN.joltShare) * eased;
    position.z += this.surge * eased;
    const way = lookingBack ? -1 : 1, reach = CABIN.lookAhead;
    target.set(CABIN.eye[0] + Math.sin(this.turn) * reach * way, CABIN.eye[1] - CABIN.lookDrop, Math.cos(this.turn) * reach * way).applyMatrix4(car.matrixWorld);
    target.y += eyesOver(Math.tan(this.slope * (1 - CABIN.level)) - Math.tan(pitch), motion.flying ?? 0) * reach * way;
    target.lerpVectors(outsideTarget, target, smoothstep(CABIN.lookIn[0], CABIN.lookIn[1], this.share));
    position.applyMatrix4(car.matrixWorld);
    headUp((motion.bank ?? 0) * eased, up, this.tilt * eased).transformDirection(car.matrixWorld).lerp(THREE.Object3D.DEFAULT_UP, 1 - eased).normalize();
    return this.pose;
  }
}

export interface CabinShows {
  readonly body: boolean;
  readonly cabin: boolean;
}

export function cabinShows(eyeDistance: number, boarding: boolean): CabinShows {
  if (!boarding) return { body: true, cabin: false };
  return { body: eyeDistance > CABIN.bodyHiddenWithin, cabin: eyeDistance < CABIN.cabinShownWithin };
}
