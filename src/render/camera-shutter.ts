import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { screenBounds } from './screen-bounds.ts';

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
  longerTrail: 1.002,
  carHalfExtents: [1.14, 0.84, 2.34],
  carCentreY: 0.94,
  tyreReach: 0.62,
  tyreAxle: 1.34,
  tyreRound: 1.45,
  tyreClear: 0.012,
  fireCentre: [0, 0.47, -2.97],
  fireHalfExtents: [0.5, 0.36, 0.7],
  fireBeside: 0.32,
  movers: 7,
  moverReach: 80,
  moverCut: 12,
  leastTravel: 0.000001,
} as const;

export interface Mover {
  readonly key: object;
  readonly matrix: THREE.Matrix4;
  readonly half: readonly [number, number, number];
  readonly centreY: number;
  readonly treads?: THREE.Vector4 | undefined;
}

interface Past {
  readonly matrix: THREE.Matrix4;
  turn: number;
}

const slots = <T>(make: () => T): T[] => Array.from({ length: SHUTTER.movers }, make);

export function standOn(into: THREE.Vector4, underside: number, treads?: THREE.Vector4): number {
  if (treads) into.copy(treads);
  else into.setScalar(underside);
  return Math.min(underside, into.x, into.y, into.z, into.w);
}

export class CameraShutter {
  readonly previousClipFromClip = new THREE.Matrix4();
  readonly vehicleFromClip = new THREE.Matrix4();
  readonly screenSize = new THREE.Vector2(1, 1);
  readonly moverFromClip = slots(() => new THREE.Matrix4());
  readonly moverPreviousClip = slots(() => new THREE.Matrix4());
  readonly moverBounds = slots(() => new THREE.Vector4());
  readonly moverSizes = slots(() => new THREE.Vector4());
  readonly treads = new THREE.Vector4();
  readonly moverTreads = slots(() => new THREE.Vector4());
  private readonly tracks = new WeakMap<object, Past>();
  private readonly clipFromMover = new THREE.Matrix4();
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

  update(camera: THREE.PerspectiveCamera, vehicle: THREE.Matrix4, seconds: number, speed: number, enabled: boolean, treads?: THREE.Vector4): number {
    const engaged = enabled && Math.abs(speed) > SHUTTER.engageSpeed[0] && seconds > 0 && seconds <= SHUTTER.maxInterval;
    const continuous = this.active && engaged
      && camera.position.distanceToSquared(this.position) < SHUTTER.cutTravel ** 2
      && camera.quaternion.angleTo(this.rotation) < SHUTTER.cutRotation
      && Math.abs(camera.fov - this.previousFov) < SHUTTER.cutFov;
    this.active = engaged;
    this.worldFromClip.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.vehicleFromClip.copy(vehicle).invert().multiply(this.worldFromClip);
    standOn(this.treads, SHUTTER.carCentreY - SHUTTER.carHalfExtents[1], treads);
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

  follow(camera: THREE.PerspectiveCamera, movers: readonly Mover[], companions: readonly Mover[] = []): number {
    this.turn++;
    const near = movers.map((mover) => ({ mover, away: Math.hypot(mover.matrix.elements[12] - camera.position.x, mover.matrix.elements[13] - camera.position.y, mover.matrix.elements[14] - camera.position.z) }))
      .filter(({ away }) => away < SHUTTER.moverReach).sort((a, b) => a.away - b.away);
    let seen = 0;
    for (const { mover } of near) {
      if (seen >= SHUTTER.movers - companions.length) break;
      if (this.place(camera, mover, seen)) seen++;
    }
    for (const companion of companions) if (this.place(camera, companion, seen)) seen++;
    for (const { key, matrix } of [...movers, ...companions]) {
      const track = this.tracks.get(key);
      if (track) {
        track.matrix.copy(matrix);
        track.turn = this.turn;
      } else this.tracks.set(key, { matrix: matrix.clone(), turn: this.turn });
    }
    return seen;
  }

  private place(camera: THREE.PerspectiveCamera, { key, matrix, half: [wide, tall, long], centreY, treads }: Mover, slot: number): boolean {
    const fromClip = this.moverFromClip[slot], previousClip = this.moverPreviousClip[slot], bounds = this.moverBounds[slot], sizes = this.moverSizes[slot], standing = this.moverTreads[slot];
    this.clipFromMover.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(matrix);
    if (!fromClip || !previousClip || !bounds || !sizes || !standing || !screenBounds(this.clipFromMover, [-wide, standOn(standing, centreY - tall, treads), -long], [wide, centreY + tall, long], bounds)) return false;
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
