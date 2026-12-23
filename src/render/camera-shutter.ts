import * as THREE from 'three';
import { smoothstep } from '../../sim/math.ts';

export const SHUTTER = {
  exposureSeconds: 1 / 30,
  turnShare: 0.04,
  maxInterval: 1 / 4,
  cutTravel: 24,
  cutRotation: Math.PI / 7,
  cutFov: 3,
  engageSpeed: [3, 12],
  maxScreenHeights: 0.16,
  trailFadeFrom: 0.05,
  trailFadeTo: 0.3,
  multiSamplePixels: 0.65,
  depthTolerance: 0.06,
  velocitySamples: 40,
  nearSearch: 5,
  nearMetres: 4.5,
  carHalfExtents: [1.12, 0.84, 2.34],
  carCentreY: 0.94,
} as const;

export class CameraShutter {
  readonly previousClipFromClip = new THREE.Matrix4();
  readonly vehicleFromClip = new THREE.Matrix4();
  readonly screenSize = new THREE.Vector2(1, 1);
  private readonly worldFromClip = new THREE.Matrix4();
  private readonly previousViewProjection = new THREE.Matrix4();
  private readonly previousTurn = new THREE.Quaternion();
  private readonly unit = new THREE.Vector3(1, 1, 1);
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private previousFov = 0;
  private active = false;

  update(camera: THREE.PerspectiveCamera, vehicle: THREE.Matrix4, seconds: number, speed: number, enabled: boolean): number {
    const engaged = enabled && Math.abs(speed) > SHUTTER.engageSpeed[0] && seconds > 0 && seconds <= SHUTTER.maxInterval;
    const continuous = this.active && engaged
      && camera.position.distanceToSquared(this.position) < SHUTTER.cutTravel ** 2
      && camera.quaternion.angleTo(this.rotation) < SHUTTER.cutRotation
      && Math.abs(camera.fov - this.previousFov) < SHUTTER.cutFov;
    this.active = engaged;
    this.worldFromClip.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.vehicleFromClip.copy(vehicle).invert().multiply(this.worldFromClip);
    if (!engaged) return 0;
    this.previousTurn.copy(camera.quaternion).slerp(this.rotation, SHUTTER.turnShare);
    this.previousViewProjection.compose(this.position, this.previousTurn, this.unit).invert().premultiply(camera.projectionMatrix);
    this.previousClipFromClip.multiplyMatrices(this.previousViewProjection, this.worldFromClip);
    this.position.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.previousFov = camera.fov;
    return continuous ? SHUTTER.exposureSeconds / seconds * smoothstep(...SHUTTER.engageSpeed, Math.abs(speed)) : 0;
  }

  reset(): void { this.active = false; }
}
