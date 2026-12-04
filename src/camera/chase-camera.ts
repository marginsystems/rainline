import * as THREE from 'three';
import type { CarState } from '../../sim/car.ts';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../../sim/math.ts';
import { createFreeLook, freeLookYaw, resetFreeLook, stepFreeLook, turnFreeLook } from './free-look.ts';

export const CHASE = {
  distance: 5.75,
  distancePerSpeed: 0.022,
  farExtraDistance: 1.55,
  farExtraHeight: 0.48,
  height: 1.72,
  heightPerSpeed: 0.005,
  lookAhead: 3.4,
  lookHeight: 0.88,
  hoodForward: 0.32,
  hoodHeight: 1.08,
  hoodLookAhead: 18,
  hoodLookHeight: 0.92,
  hoodFov: 68,
  yawRate: 5.8,
  lowSpeedYawRate: 4.2,
  velocityBlend: 0.64,
  velocityBlendMinSpeed: 10,
  velocityBlendFullSpeed: 24,
  distanceMinSpeed: 12,
  distanceFullSpeed: 48,
  accelDistanceGain: 0.018,
  accelDistanceMin: -0.2,
  accelDistanceMax: 0.34,
  accelDistanceMinSpeed: 12,
  accelDistanceFullSpeed: 30,
  driftBankPerSlip: 0.055,
  maxDriftBank: 0.042,
  fov: 60,
  fovAtSpeed: 17,
  boostFov: 7.5,
  boostDistance: 0.95,
  speedShakeFrom: 46,
  speedShakeMax: 0.022,
  shakeDecay: 2.4,
  shakeMetres: 0.3,
  orbitRadius: 7.4,
  orbitHeight: 1.55,
  orbitFov: 40,
  orbitTurnsPerSecond: 0.035,
  orbitOffsetMetres: 2.0,
  confinedLiftPerMetre: 0.7,
  confinedLiftMax: 3,
  blendSeconds: 0.85,
} as const;

interface Pose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  fov: number;
}

const createPose = (): Pose => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), fov: CHASE.fov });

export type CameraMode = 'orbit' | 'chase';
export type ChaseView = 'chase' | 'far' | 'hood';

const VIEWS: readonly ChaseView[] = ['chase', 'far', 'hood'];
const VIEW_LABELS: Record<ChaseView, string> = { chase: 'Chase', far: 'Far Chase', hood: 'Hood' };

export const chaseViewLabel = (view: ChaseView): string => VIEW_LABELS[view];

export class ChaseCamera {
  private yaw = 0;
  private distance: number = CHASE.distance;
  private fov: number = CHASE.fov;
  private bank = 0;
  private trauma = 0;
  private seconds = 0;
  private mode: CameraMode = 'orbit';
  private view: ChaseView = 'far';
  private blend = 1;
  private readonly wanted = createPose();
  private readonly from = createPose();
  private readonly shown = createPose();
  confine: ((position: THREE.Vector3) => number) | null = null;
  private lift = 0;
  private readonly look = createFreeLook();
  private lookingBack = false;

  turn(pixelsX: number, pixelsY: number): void {
    if (this.mode === 'chase') turnFreeLook(this.look, pixelsX, pixelsY);
  }

  lookBack(held: boolean): void {
    this.lookingBack = held;
  }

  cycleView(): ChaseView {
    const next = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length] ?? 'chase';
    this.view = next;
    return next;
  }

  setMode(mode: CameraMode, car: CarState): void {
    if (mode === this.mode) return;
    this.mode = mode;
    this.from.position.copy(this.shown.position);
    this.from.target.copy(this.shown.target);
    this.from.fov = this.shown.fov;
    this.blend = 0;
    resetFreeLook(this.look);
    if (mode === 'chase') {
      this.yaw = car.yaw;
      this.distance = CHASE.distance + (this.view === 'far' ? CHASE.farExtraDistance : 0);
      this.fov = CHASE.fov;
      this.bank = 0;
    }
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(camera: THREE.PerspectiveCamera, car: CarState, x: number, z: number, yaw: number, dt: number): void {
    this.seconds += dt;
    if (this.mode === 'chase') this.chase(car, x, z, yaw, dt);
    else this.orbit(x, z, yaw);
    this.blend = Math.min(1, this.blend + dt / CHASE.blendSeconds);
    const mix = smoothstep(0, 1, this.blend);
    this.shown.position.lerpVectors(this.from.position, this.wanted.position, mix);
    this.shown.target.lerpVectors(this.from.target, this.wanted.target, mix);
    this.shown.fov = lerp(this.from.fov, this.wanted.fov, mix);

    this.trauma = Math.max(0, this.trauma - CHASE.shakeDecay * dt);
    const speedRumble = this.mode === 'chase' ? smoothstep(CHASE.speedShakeFrom, 68, car.speed) * CHASE.speedShakeMax : 0;
    const shake = this.trauma * this.trauma * CHASE.shakeMetres + speedRumble;
    const t = this.seconds;
    camera.position.set(
      this.shown.position.x + Math.sin(t * 61) * shake,
      this.shown.position.y + Math.sin(t * 47 + 1.3) * shake,
      this.shown.position.z + Math.sin(t * 53 + 2.1) * shake,
    );
    camera.lookAt(this.shown.target);
    const targetBank = this.mode === 'chase' && this.view !== 'hood' ? clamp(-car.slip * CHASE.driftBankPerSlip, -CHASE.maxDriftBank, CHASE.maxDriftBank) : 0;
    this.bank = damp(this.bank, targetBank, 6, dt);
    camera.rotateZ(this.bank + Math.sin(t * 39) * shake * 0.06);
    if (Math.abs(camera.fov - this.shown.fov) > 0.01) {
      camera.fov = this.shown.fov;
      camera.updateProjectionMatrix();
    }
  }

  private chase(car: CarState, x: number, z: number, yaw: number, dt: number): void {
    if (this.view === 'hood') {
      const lookYaw = yaw + (this.lookingBack ? Math.PI : 0);
      const sin = Math.sin(lookYaw), cos = Math.cos(lookYaw);
      const carSin = Math.sin(yaw), carCos = Math.cos(yaw);
      const wantedFov = CHASE.hoodFov + CHASE.fovAtSpeed * 0.6 * smoothstep(10, 72, car.speed) + (car.boosting ? CHASE.boostFov : 0);
      this.fov = damp(this.fov, wantedFov, 5, dt);
      this.wanted.position.set(x + carSin * CHASE.hoodForward, CHASE.hoodHeight, z + carCos * CHASE.hoodForward);
      this.wanted.target.set(x + sin * CHASE.hoodLookAhead, CHASE.hoodLookHeight, z + cos * CHASE.hoodLookAhead);
      this.wanted.fov = this.fov;
      return;
    }
    const velocityYaw = car.speed > 4 && car.forwardSpeed > 0 ? Math.atan2(car.vx, car.vz) : yaw;
    const speedBlend = smoothstep(CHASE.velocityBlendMinSpeed, CHASE.velocityBlendFullSpeed, car.speed);
    const target = yaw + wrapAngle(velocityYaw - yaw) * speedBlend * CHASE.velocityBlend;
    const followRate = lerp(CHASE.lowSpeedYawRate, CHASE.yawRate, speedBlend);
    this.yaw = dampAngle(this.yaw, target, followRate, dt);
    const extraDist = this.view === 'far' ? CHASE.farExtraDistance : 0;
    const extraHeight = this.view === 'far' ? CHASE.farExtraHeight : 0;
    const accelPull = clamp(car.longAccel * CHASE.accelDistanceGain, CHASE.accelDistanceMin, CHASE.accelDistanceMax) * smoothstep(CHASE.accelDistanceMinSpeed, CHASE.accelDistanceFullSpeed, car.speed);
    const speedStretch = car.speed * CHASE.distancePerSpeed * smoothstep(CHASE.distanceMinSpeed, CHASE.distanceFullSpeed, car.speed);
    const wantedDistance = CHASE.distance + extraDist + speedStretch + accelPull + (car.boosting ? CHASE.boostDistance : 0);
    this.distance = damp(this.distance, wantedDistance, 4.5, dt);
    const wantedFov = CHASE.fov + CHASE.fovAtSpeed * smoothstep(14, 78, car.speed) + (car.boosting ? CHASE.boostFov : 0);
    this.fov = damp(this.fov, wantedFov, 4.5, dt);
    stepFreeLook(this.look, this.lookingBack, car.speed, dt);
    const viewYaw = this.yaw + freeLookYaw(this.look);
    const sin = Math.sin(viewYaw), cos = Math.cos(viewYaw);
    const reach = this.distance * Math.cos(this.look.pitch);
    this.wanted.position.set(x - sin * reach, CHASE.height + extraHeight + car.speed * CHASE.heightPerSpeed + this.distance * Math.sin(this.look.pitch), z - cos * reach);
    const pushed = this.confine ? this.confine(this.wanted.position) : 0;
    this.lift = damp(this.lift, Math.min(CHASE.confinedLiftMax, pushed * CHASE.confinedLiftPerMetre), 5, dt);
    this.wanted.position.y += this.lift;
    this.wanted.target.set(x + sin * CHASE.lookAhead, CHASE.lookHeight, z + cos * CHASE.lookAhead);
    this.wanted.fov = this.fov;
  }

  private orbit(x: number, z: number, yaw: number): void {
    const angle = yaw + Math.PI * 0.8 + this.seconds * CHASE.orbitTurnsPerSecond * Math.PI * 2;
    this.wanted.position.set(x + Math.sin(angle) * CHASE.orbitRadius, CHASE.orbitHeight + Math.sin(this.seconds * 0.21) * 0.5, z + Math.cos(angle) * CHASE.orbitRadius);
    const towardX = x - this.wanted.position.x, towardZ = z - this.wanted.position.z;
    const reach = Math.hypot(towardX, towardZ) || 1;
    this.wanted.target.set(x + (towardZ / reach) * CHASE.orbitOffsetMetres, 0.68, z - (towardX / reach) * CHASE.orbitOffsetMetres);
    this.wanted.fov = CHASE.orbitFov;
  }
}
