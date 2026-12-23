import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { screenBounds, type Corner } from './screen-bounds.ts';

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
  fireCentre: [0, 0.47, -2.97],
  fireHalfExtents: [0.5, 0.36, 0.7],
  fireBeside: 0.32,
  movers: 6,
  moverReach: 80,
  moverCut: 12,
  leastTravel: 0.000001,
} as const;

export interface Mover {
  readonly key: object;
  readonly matrix: THREE.Matrix4;
  readonly half: readonly [number, number, number];
  readonly centreY: number;
}

interface Past {
  readonly matrix: THREE.Matrix4;
  turn: number;
}

const slots = <T>(make: () => T): T[] => Array.from({ length: SHUTTER.movers }, make);
const [carWide, carTall, carLong] = SHUTTER.carHalfExtents, [fireWide, fireTall, fireLong] = SHUTTER.fireHalfExtents, [fireX, fireY, fireZ] = SHUTTER.fireCentre;

export const VEHICLE_BOX: { readonly low: Corner; readonly high: Corner } = {
  low: [Math.min(-carWide, fireX - fireWide), Math.min(SHUTTER.carCentreY - carTall, fireY - fireTall), Math.min(-carLong, fireZ - fireLong)],
  high: [Math.max(carWide, fireX + fireWide), Math.max(SHUTTER.carCentreY + carTall, fireY + fireTall), Math.max(carLong, fireZ + fireLong)],
};

export class CameraShutter {
  readonly previousClipFromClip = new THREE.Matrix4();
  readonly vehicleFromClip = new THREE.Matrix4();
  readonly vehicleBounds = new THREE.Vector4(0, 0, 1, 1);
  readonly screenSize = new THREE.Vector2(1, 1);
  readonly moverFromClip = slots(() => new THREE.Matrix4());
  readonly moverPreviousClip = slots(() => new THREE.Matrix4());
  readonly moverBounds = slots(() => new THREE.Vector4());
  readonly moverSizes = slots(() => new THREE.Vector4());
  private readonly tracks = new WeakMap<object, Past>();
  private readonly clipFromBox = new THREE.Matrix4();
  private turn = 0;
  private readonly worldFromClip = new THREE.Matrix4();
  private readonly previousViewProjection = new THREE.Matrix4();
  private readonly previousTurn = new THREE.Quaternion();
  private readonly unit = new THREE.Vector3(1, 1, 1);
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly lastPosition = new THREE.Vector3();
  private readonly lastRotation = new THREE.Quaternion();
  private readonly travel = new THREE.Vector3();
  private readonly moverTravel = new THREE.Vector3();
  private readonly moverTurn = new THREE.Quaternion();
  private readonly moverViewProjection = new THREE.Matrix4();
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
    screenBounds(this.clipFrom(camera, vehicle), VEHICLE_BOX.low, VEHICLE_BOX.high, this.vehicleBounds);
    if (!engaged) return 0;
    this.previousTurn.copy(camera.quaternion).slerp(this.rotation, SHUTTER.turnShare);
    this.previousViewProjection.compose(this.position, this.previousTurn, this.unit).invert().premultiply(camera.projectionMatrix);
    this.previousClipFromClip.multiplyMatrices(this.previousViewProjection, this.worldFromClip);
    this.lastPosition.copy(this.position);
    this.lastRotation.copy(this.rotation);
    this.travel.subVectors(camera.position, this.position);
    this.position.copy(camera.position);
    this.rotation.copy(camera.quaternion);
    this.previousFov = camera.fov;
    return continuous ? SHUTTER.exposureSeconds / seconds * smoothstep(...SHUTTER.engageSpeed, Math.abs(speed)) : 0;
  }

  follow(camera: THREE.PerspectiveCamera, movers: readonly Mover[]): number {
    this.turn++;
    const near = movers.map((mover) => ({ mover, away: Math.hypot(mover.matrix.elements[12] - camera.position.x, mover.matrix.elements[13] - camera.position.y, mover.matrix.elements[14] - camera.position.z) }))
      .filter(({ away }) => away < SHUTTER.moverReach).sort((a, b) => a.away - b.away);
    let seen = 0;
    for (const { mover } of near) {
      if (seen >= SHUTTER.movers) break;
      if (this.place(camera, mover, seen)) seen++;
    }
    for (const { key, matrix } of movers) {
      const track = this.tracks.get(key);
      if (track) {
        track.matrix.copy(matrix);
        track.turn = this.turn;
      } else this.tracks.set(key, { matrix: matrix.clone(), turn: this.turn });
    }
    return seen;
  }

  private clipFrom(camera: THREE.PerspectiveCamera, box: THREE.Matrix4): THREE.Matrix4 {
    return this.clipFromBox.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(box);
  }

  private place(camera: THREE.PerspectiveCamera, { key, matrix, half: [wide, tall, long], centreY }: Mover, slot: number): boolean {
    const fromClip = this.moverFromClip[slot], previousClip = this.moverPreviousClip[slot], bounds = this.moverBounds[slot], sizes = this.moverSizes[slot];
    if (!fromClip || !previousClip || !bounds || !sizes || !screenBounds(this.clipFrom(camera, matrix), [-wide, centreY - tall, -long], [wide, centreY + tall, long], bounds)) return false;
    const track = this.tracks.get(key), now = matrix.elements, then = track?.matrix.elements;
    const steady = track !== undefined && then !== undefined && track.turn === this.turn - 1 && Math.hypot(now[12] - then[12], now[13] - then[13], now[14] - then[14]) < SHUTTER.moverCut;
    fromClip.copy(matrix).invert().multiply(this.worldFromClip);
    if (steady) this.moverTravel.set(now[12] - then[12], now[13] - then[13], now[14] - then[14]);
    else this.moverTravel.set(0, 0, 0);
    const together = clamp(this.moverTravel.dot(this.travel) / Math.max(this.travel.lengthSq(), SHUTTER.leastTravel), 0, 1);
    this.moverTurn.copy(camera.quaternion).slerp(this.lastRotation, lerp(SHUTTER.turnShare, 1, together));
    this.moverViewProjection.compose(this.lastPosition, this.moverTurn, this.unit).invert().premultiply(camera.projectionMatrix);
    previousClip.multiplyMatrices(this.moverViewProjection, steady ? track.matrix : matrix).multiply(fromClip);
    sizes.set(wide, tall, long, centreY);
    return true;
  }

  reset(): void { this.active = false; }
}
