import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import type { CraftParts } from '../../sim/mirage/craft.ts';
import { CraftBoxes, freshReach, reachOf } from './craft-boxes.ts';
import { screenBounds } from './screen-bounds.ts';

export const SHUTTER = {
  exposureSeconds: 1 / 42,
  turnShare: 0.04,
  maxInterval: 1 / 4,
  cutTravel: 24,
  cutRotation: Math.PI / 7,
  cutFov: 3,
  engageSpeed: [3, 12],
  maxScreenHeights: 0.16,
  trailFadeFrom: 0.05,
  trailFadeTo: 0.3,
  middle: { share: 0.5, from: 0.15, to: 0.46 },
  beside: { half: [1, 2.25], reach: 2.2, share: 0.1, ground: [0.25, 0.6] },
  shade: { margin: 0.4, soft: 0.5, sun: 4 },
  swing: { turning: [0.2, 0.9], gain: 2.4, pivot: [0, 0.6, 1.15], ease: 9, nearest: 2.6, most: 0.036, whole: 3, samples: 16, search: 4, craft: 0.2 },
  multiSamplePixels: 0.65,
  depthTolerance: 0.06,
  velocitySamples: 40,
  nearSearch: 12,
  nearMetres: 4.5,
  longerTrail: 1.002,
  carHalfExtents: [1.14, 0.84, 2.34],
  carCentreY: 0.94,
  tyreReach: 0.62,
  tyreAxle: 1.34,
  tyreRound: 1.45,
  tyreClear: 0.012,
  fireCentre: [0, 0.57, -2.97],
  fireHalfExtents: [0.54, 0.45, 0.7],
  fireBeside: 0.32,
  fireRedder: [0.08, 0.35],
  fireBrighter: [1.2, 3],
  movers: 7,
  moverReach: 80,
  moverEase: 0.2,
  moverCut: 12,
  calm: [0.25, 0.65],
  calmShare: 0.2,
  calmHeights: 0.0013,
  spinShare: 0.05,
  spinMost: 0.11,
  spinRim: [0.7, 0.8],
  spinInside: 0.55,
  leastTravel: 0.000001,
} as const;

export const FOCUS = {
  limit: 0.94,
  blur: 3.5,
  most: 4,
  lines: 1080,
  taps: 16,
  turn: 2.39996,
  ring: 0.9,
  even: 0.35,
  least: 0.1,
  nearer: 0.25,
  eyeLevel: { away: 0.6, from: 0.99, to: 1.045 },
} as const;

export const nearBlur = (metres: number): number => clamp((1 / metres - 1 / FOCUS.limit) * FOCUS.blur, 0, FOCUS.most);

const told = (value: number): string => value.toFixed(6);

export const NEAR_FOCUS_GLSL = `uniform float uNearFocus;
float nearBlur(vec2 spot){
  float depth = texelFetch(uHeatDepth, ivec2(clamp(spot, vec2(0.0), uScreenSize - 1.0)), 0).x;
  return clamp((mix(1.0 / uHeatClip.x, 1.0 / uHeatClip.y, depth) - ${told(1 / FOCUS.limit)}) * ${told(FOCUS.blur)}, 0.0, ${told(FOCUS.most)});
}
vec3 nearFocus(vec2 uv, vec3 colour){
  const vec3 weights = vec3(0.2126, 0.7152, 0.0722);
  float height = vehiclePlace(uv, viewZToPerspectiveDepth(-${told(FOCUS.eyeLevel.away)}, uHeatClip.x, uHeatClip.y)).y;
  float scale = uNearFocus * uScreenSize.y * ${told(1 / FOCUS.lines)} * (1.0 - smoothstep(${told(FOCUS.eyeLevel.from)}, ${told(FOCUS.eyeLevel.to)}, height));
  if(scale <= 0.0) return colour;
  vec2 spot = uv * uScreenSize, ring = vec2(${told(FOCUS.most * FOCUS.ring)}, -${told(FOCUS.most * FOCUS.ring)}) * scale;
  float own = nearBlur(spot) * scale;
  vec4 around = vec4(nearBlur(spot + ring.xx), nearBlur(spot + ring.yy), nearBlur(spot + ring.xy), nearBlur(spot + ring.yx)) * scale;
  float reach = max(own, max(max(around.x, around.y), max(around.z, around.w)));
  float least = min(own, min(min(around.x, around.y), min(around.z, around.w)));
  if(reach <= ${told(FOCUS.least)}) return colour;
  bool even = reach - least < ${told(FOCUS.even)};
  float share = reach * reach * ${told(Math.PI / FOCUS.taps)}, kept = 1.0, covered = 0.0, whole = 0.0;
  vec4 mine = vec4(colour, 1.0) / (1.0 + dot(colour, weights)), before = vec4(0.0);
  vec2 arm = vec2(reach, 0.0);
  for(int i = 0; i < ${FOCUS.taps}; i++){
    float part = sqrt((float(i) + 0.5) * ${told(1 / FOCUS.taps)});
    float away = part * reach;
    vec2 at = spot + arm * part;
    vec3 tap = lensTap(at / uScreenSize);
    float blur = own;
    if(!even) blur = nearBlur(at) * scale;
    float nearer = clamp((blur - own - ${told(FOCUS.nearer)}) * 2.0, 0.0, 1.0);
    float inside = clamp(own - away + 0.5, 0.0, 1.0) * min(own * 2.0, 1.0) * share * (1.0 - nearer);
    float over = clamp(blur - away + 0.5, 0.0, 1.0) * reach * reach / max(blur * blur, 0.25) * nearer;
    vec4 seen = vec4(tap, 1.0) / (1.0 + dot(tap, weights));
    mine += seen * inside;
    before += seen * over;
    kept += inside;
    covered += over;
    whole += clamp(reach - away + 0.5, 0.0, 1.0);
    arm = mat2(${told(Math.cos(FOCUS.turn))}, ${told(Math.sin(FOCUS.turn))}, ${told(-Math.sin(FOCUS.turn))}, ${told(Math.cos(FOCUS.turn))}) * arm;
  }
  float front = min(covered / whole, 1.0);
  vec4 both = mine * ((1.0 - front) / kept) + before * (front / max(covered, 0.0001));
  return both.rgb / both.a;
}`;

export interface Rolling {
  readonly wheels: THREE.Vector4;
  readonly rates: THREE.Vector2;
}

export interface Mover {
  readonly key: object;
  readonly matrix: THREE.Matrix4;
  readonly half: readonly [number, number, number];
  readonly centreY: number;
  readonly treads?: THREE.Vector4 | undefined;
  readonly rolling?: Rolling | undefined;
  readonly craft?: CraftParts | undefined;
}

interface Past {
  readonly matrix: THREE.Matrix4;
  turn: number;
}

const [WIDE, TALL, LONG] = SHUTTER.carHalfExtents;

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
  readonly moverWheels = slots(() => new THREE.Vector4());
  readonly moverCalm = slots(() => new THREE.Vector3());
  readonly sunward = new THREE.Vector4();
  readonly moverSunward = slots(() => new THREE.Vector3());
  readonly swingPreviousClip = new THREE.Matrix4();
  readonly swingBounds = new THREE.Vector4();
  readonly swingPivot = new THREE.Vector2();
  readonly craft = new CraftBoxes({ low: [-WIDE, SHUTTER.carCentreY - TALL, -LONG], high: [WIDE, SHUTTER.carCentreY + TALL, LONG] });
  private readonly reach = freshReach();
  private swung = 0;
  private readonly lastVehicle = new THREE.Matrix4();
  private readonly vehicleTurn = new THREE.Quaternion();
  private readonly seen = new THREE.Quaternion();
  private readonly lastSeen = new THREE.Quaternion();
  private readonly lastTurn = new THREE.Quaternion();
  private readonly seat = new THREE.Vector3();
  private readonly sun = new THREE.Vector3();
  private readonly tracks = new WeakMap<object, Past>();
  private readonly clipFromMover = new THREE.Matrix4();
  private readonly before = new THREE.Matrix4();
  private readonly spareBounds = new THREE.Vector4();
  private readonly spareTreads = new THREE.Vector4();
  private turn = 0;
  private pace = 0;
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

  update(camera: THREE.PerspectiveCamera, vehicle: THREE.Matrix4, seconds: number, speed: number, enabled: boolean, treads?: THREE.Vector4, parts?: CraftParts): number {
    const engaged = enabled && Math.abs(speed) > SHUTTER.engageSpeed[0] && seconds > 0 && seconds <= SHUTTER.maxInterval;
    const continuous = this.active && engaged
      && camera.position.distanceToSquared(this.position) < SHUTTER.cutTravel ** 2
      && camera.quaternion.angleTo(this.rotation) < SHUTTER.cutRotation
      && Math.abs(camera.fov - this.previousFov) < SHUTTER.cutFov;
    this.active = engaged;
    this.worldFromClip.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.vehicleFromClip.copy(vehicle).invert().multiply(this.worldFromClip);
    standOn(this.treads, SHUTTER.carCentreY - SHUTTER.carHalfExtents[1], treads);
    this.craft.follow(vehicle, parts);
    this.seat.copy(this.sun).transformDirection(this.clipFromMover.copy(vehicle).invert());
    this.sunward.set(this.seat.x, this.seat.y, this.seat.z, this.sunward.w);
    this.pace = continuous ? smoothstep(...SHUTTER.engageSpeed, Math.abs(speed)) : 0;
    this.swing(camera, vehicle, seconds, continuous, parts?.tail ?? 0);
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
    return SHUTTER.exposureSeconds / seconds * this.pace;
  }

  get swinging(): number { return this.swung; }

  shine(sun: THREE.Vector3 | undefined, strength: number): void {
    if (sun) this.sun.copy(sun);
    this.sunward.w = sun ? clamp(strength * SHUTTER.shade.sun, 0, 1) : 0;
  }

  private swing(camera: THREE.PerspectiveCamera, vehicle: THREE.Matrix4, seconds: number, continuous: boolean, unfolded: number): void {
    const { turning, pivot, ease, nearest, most, craft } = SHUTTER.swing, aside = most / Math.max(camera.aspect, 1);
    this.seen.copy(camera.quaternion).invert().multiply(this.vehicleTurn.setFromRotationMatrix(vehicle));
    this.clipFromMover.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(vehicle);
    this.craft.seenFrom(camera, vehicle);
    const followed = continuous && camera.position.distanceTo(this.seat.setFromMatrixPosition(vehicle)) > nearest
      && screenBounds(this.clipFromMover, this.craft.least, this.craft.most, this.swingBounds);
    const turned = Math.min(this.seen.angleTo(this.lastSeen), this.vehicleTurn.angleTo(this.lastTurn)) / seconds, { x, y } = this.seat.set(...pivot).applyMatrix4(this.clipFromMover);
    this.swung = followed ? lerp(this.swung, smoothstep(...turning, turned) * lerp(1, craft, unfolded), Math.min(seconds * ease, 1)) : 0;
    this.swingBounds.add(this.spareBounds.set(-aside, -most, aside, most));
    this.moverViewProjection.compose(this.position, this.rotation, this.unit).invert().premultiply(camera.projectionMatrix);
    this.seat.set(...pivot).applyMatrix4(this.swingPreviousClip.multiplyMatrices(this.moverViewProjection, this.lastVehicle));
    this.swingPivot.set(this.seat.x - x, this.seat.y - y).multiplyScalar(0.5);
    this.swingPreviousClip.multiply(this.vehicleFromClip);
    this.lastVehicle.copy(vehicle);
    this.lastSeen.copy(this.seen);
    this.lastTurn.copy(this.vehicleTurn);
  }

  follow(camera: THREE.PerspectiveCamera, movers: readonly Mover[], companions: readonly Mover[] = []): number {
    this.turn++;
    const near = movers.map((mover) => ({ mover, away: Math.hypot(mover.matrix.elements[12] - camera.position.x, mover.matrix.elements[13] - camera.position.y, mover.matrix.elements[14] - camera.position.z) }))
      .filter(({ away }) => away < SHUTTER.moverReach).sort((a, b) => a.away - b.away);
    const room = SHUTTER.movers - companions.length, shown: typeof near = [];
    let edge: number = SHUTTER.moverReach;
    for (const car of near) {
      if (shown.length >= room) {
        if (!this.show(camera, car.mover, this.spareBounds, this.spareTreads)) continue;
        edge = car.away;
        break;
      }
      if (this.show(camera, car.mover, this.moverBounds[shown.length], this.moverTreads[shown.length])) shown.push(car);
    }
    shown.forEach(({ mover, away }, slot) => this.trace(camera, mover, slot, 1 - smoothstep(edge * (1 - SHUTTER.moverEase), edge, away)));
    let seen = shown.length;
    for (const companion of companions) if (this.show(camera, companion, this.moverBounds[seen], this.moverTreads[seen])) this.trace(camera, companion, seen++, 1);
    for (const { key, matrix } of [...movers, ...companions]) {
      const track = this.tracks.get(key);
      if (track) {
        track.matrix.copy(matrix);
        track.turn = this.turn;
      } else this.tracks.set(key, { matrix: matrix.clone(), turn: this.turn });
    }
    return seen;
  }

  private show(camera: THREE.PerspectiveCamera, { matrix, half, centreY, treads, craft }: Mover, bounds?: THREE.Vector4, standing?: THREE.Vector4): boolean {
    const { wide, tall, long, middle } = reachOf(half, centreY, craft, matrix, this.reach), stands = craft && craft.wheels > 0 ? undefined : treads;
    this.clipFromMover.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(matrix);
    return bounds !== undefined && standing !== undefined && screenBounds(this.clipFromMover, [-wide, standOn(standing, middle - tall, stands), -long], [wide, middle + tall, long], bounds);
  }

  private trace(camera: THREE.PerspectiveCamera, { key, matrix, half, centreY, rolling, craft }: Mover, slot: number, known: number): void {
    const fromClip = this.moverFromClip[slot], previousClip = this.moverPreviousClip[slot], sizes = this.moverSizes[slot], wheels = this.moverWheels[slot], calm = this.moverCalm[slot], sunward = this.moverSunward[slot];
    if (!fromClip || !previousClip || !sizes || !wheels || !calm || !sunward) return;
    const track = this.tracks.get(key), now = matrix.elements, then = track?.matrix.elements;
    const steady = track !== undefined && then !== undefined && track.turn === this.turn - 1 && Math.hypot(now[12] - then[12], now[13] - then[13], now[14] - then[14]) < SHUTTER.moverCut;
    const past = this.before.copy(steady ? track.matrix : matrix).elements;
    if (known < 1) past.forEach((value, i) => { past[i] = lerp(now[i] ?? value, value, known); });
    fromClip.copy(matrix).invert().multiply(this.worldFromClip);
    this.moverTravel.set(now[12] - past[12], now[13] - past[13], now[14] - past[14]);
    const together = clamp(this.moverTravel.dot(this.travel) / Math.max(this.travel.lengthSq(), SHUTTER.leastTravel), 0, 1);
    this.moverTurn.copy(camera.quaternion).slerp(this.lastRotation, lerp(SHUTTER.turnShare, 1, together));
    this.moverViewProjection.compose(this.lastPosition, this.moverTurn, this.unit).invert().premultiply(camera.projectionMatrix);
    previousClip.multiplyMatrices(this.moverViewProjection, this.before).multiply(fromClip);
    const { wide, tall, long, middle } = reachOf(half, centreY, craft, matrix, this.reach), wheelsOut = 1 - (craft?.wheels ?? 0);
    sizes.set(wide, tall, long, middle);
    const arc = (rate: number): number => clamp(rate * SHUTTER.exposureSeconds * SHUTTER.spinShare, -SHUTTER.spinMost, SHUTTER.spinMost) * this.pace * known * wheelsOut;
    if (rolling) wheels.copy(rolling.wheels);
    else wheels.setScalar(0);
    sunward.copy(this.sun).transformDirection(this.clipFromMover.copy(matrix).invert());
    calm.set(smoothstep(...SHUTTER.calm, together), arc(rolling?.rates.x ?? 0), arc(rolling?.rates.y ?? 0));
  }

  reset(): void { this.active = false; }
}
