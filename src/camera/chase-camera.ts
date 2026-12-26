import * as THREE from 'three';
import type { CarState } from '../../sim/car.ts';
import { clamp, damp, dampAngle, lerp, smoothstep, wrapAngle } from '../../sim/math.ts';
import type { Craft } from '../../sim/mirage/craft.ts';
import { frameAlong, type Track, type TrackFrame } from '../../sim/track.ts';
import type { Route } from '../road-route.ts';
import { createBoostPunch, PUNCH } from './boost-punch.ts';
import { CABIN, CabinView, headUp } from './cabin-view.ts';
import type { AirTime, Flight } from './air-time.ts';
import { aboveFloor, craftTurn, createCraftView } from './craft-view.ts';
import { FinishShot } from './finish-shot.ts';
import { createFreeLook, freeLookYaw, resetFreeLook, stepFreeLook, turnFreeLook } from './free-look.ts';
import { OpeningShot } from './opening-shot.ts';
import { createRoadMoments, MOMENTS } from './road-moments.ts';

export const CHASE = {
  distance: 4.55,
  maxGrade: 0.2,
  gradeRate: 4.5,
  gradeShare: 0.9,
  banked: { share: 0.6, rate: 5 },
  distancePerSpeed: 0.007,
  farExtraDistance: 2.48,
  farExtraHeight: 0.81,
  height: 1.72,
  heightPerSpeed: 0.005,
  lookAhead: 3.4,
  lookHeight: 1.16,
  turnLookSeconds: 0.19,
  turnLookMax: 0.24,
  turnLookSpeed: [5, 15],
  turnLookDampRate: 6.5,
  turnLookReleaseYaw: 0.26,
  bend: { seconds: 1.4, reach: 66, share: 0.38, limit: 0.17, speed: [12, 32], alignment: [0.55, 0.94], slip: [0.12, 0.52] },
  hoodForward: 1.3,
  hoodHeight: 1.06,
  hoodBankRise: 0.1,
  hoodLookAhead: 18,
  hoodLookHeight: 0.42,
  hoodFov: 68,
  hoodFovMinSpeed: 10,
  hoodFovMaxSpeed: 72,
  hoodFovSpeedShare: 0.6,
  hoodFovDampRate: 5,
  yawRate: 5.8,
  lowSpeedYawRate: 3.8,
  crawlYawRate: 2.3,
  crawlMaxSpeed: 6,
  reverseSpeedThreshold: -0.5,
  velocityYawMinSpeed: 4,
  velocityBlend: 0.64,
  velocityBlendMinSpeed: 10,
  velocityBlendFullSpeed: 24,
  distanceMinSpeed: 12,
  distanceFullSpeed: 48,
  distanceDampRate: 4.5,
  heavePerAccel: 0.006,
  maxHeave: 0.065,
  heaveRate: 4,
  accelDistanceGain: 0.018,
  accelDistanceMin: -0.2,
  accelDistanceMax: 0.22,
  accelDistanceMinSpeed: 12,
  accelDistanceFullSpeed: 30,
  driftBankPerSlip: 0.055,
  maxDriftBank: 0.042,
  bankDampRate: 6,
  driftLookOffset: 1.15,
  driftLookMinSpeed: 10,
  driftLookRate: 5.5,
  driftClose: { slip: [0.1, 0.5], nearer: 0.85, lower: 0.46, wider: 4, rate: 3.4 },
  freeLookNeutralYaw: 0.05,
  fov: 54,
  fovAtSpeed: 8,
  fovMinSpeed: 14,
  fovMaxSpeed: 78,
  fovDampRate: 4.5,
  shiftKickMinSpeed: 16,
  shiftKickDistance: 0.22,
  shiftKickFov: 1.35,
  shiftKickDecay: 9.5,
  shiftShake: 0.055,
  shiftShakeMinAccel: 2,
  boostShake: 0.36,
  cornerLagMinSpeed: 12,
  cornerLagFullSpeed: 36,
  cornerLagPerAccel: 0.022,
  maxCornerLag: 0.42,
  cornerLagRate: 4.5,
  speedShakeFrom: 46,
  speedShakeTopSpeed: 68,
  speedShakeMax: 0.022,
  shakeDecay: 2.4,
  shakeRise: 26,
  shakeMetres: 0.3,
  orbitRadius: 7.4,
  orbitHeight: 1.55,
  orbitFov: 40,
  orbitTurnsPerSecond: 0.035,
  orbitOffsetMetres: 2.0,
  orbitTargetHeight: 0.68,
  uprightOrbitRadius: 10.4,
  uprightOrbitTargetHeight: -0.95,
  confinedLiftPerMetre: 0.7,
  confinedLiftMax: 3,
  liftDampRate: 5,
  floatRate: 5.5,
  floatLookRate: 11,
  floatMaxBelow: 1.1,
  floatMaxAbove: 2.6,
  blendSeconds: 0.85,
  cabinShakeShare: 0.35,
  landingShake: 0.42,
  waterShake: 0.62,
  cabinWaterShare: 0.55,
  rollRate: 6,
  hoodCraftFov: 0.5,
  cabinCraftFov: 0.3,
  hoodMomentShare: 0.45,
  hoodGive: 0.04,
  cabinMomentShare: 0.4,
  cabinCraftSink: 0.25,
  momentLookShare: 0.75,
  viewParameter: 'view',
  reducedMotion: '(prefers-reduced-motion: reduce)',
} as const;

interface Pose {
  readonly position: THREE.Vector3;
  readonly target: THREE.Vector3;
  fov: number;
}

const createPose = (): Pose => ({ position: new THREE.Vector3(), target: new THREE.Vector3(), fov: CHASE.fov });

export type CameraMode = 'orbit' | 'chase' | 'finish';
export type ChaseView = 'chase' | 'far' | 'hood' | 'cockpit';

const VIEWS: readonly ChaseView[] = ['chase', 'far', 'hood', 'cockpit'];
const VIEW_LABELS: Record<ChaseView, string> = { chase: 'Chase', far: 'Far Chase', hood: 'Hood', cockpit: 'Cockpit' };

export const chaseViewLabel = (view: ChaseView): string => VIEW_LABELS[view];

export const viewAsked = (search: string): ChaseView | undefined => VIEWS.find((view) => view === new URLSearchParams(search).get(CHASE.viewParameter));

const flownBank = (craft: Craft | null | undefined): number => (craft ? craft.roll * craft.lead : 0);

export class ChaseCamera {
  private yaw = 0;
  private distance: number = CHASE.distance;
  private fov: number = CHASE.fov;
  private bank = 0;
  private trauma = 0;
  private struck = 0;
  private seconds = 0;
  private mode: CameraMode = 'orbit';
  private view: ChaseView = 'far';
  private picked = false;
  private seated = false;
  private blend = 1;
  private placed = false;
  private readonly wanted = createPose();
  private readonly from = createPose();
  private readonly shown = createPose();
  confine: ((position: THREE.Vector3) => number) | null = null;
  course: Track | null = null;
  private readonly roadHere: TrackFrame = { x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  private readonly roadAhead: TrackFrame = { ...this.roadHere };
  floor: ((x: number, z: number) => number) | null = null;
  floats = false;
  ride: Flight | null = null;
  route: Route | null = null;
  private readonly moments = createRoadMoments();
  private readonly craft = createCraftView();
  private readonly tilt = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly up = new THREE.Vector3(0, 1, 0);
  private rolls = 1;
  private thumbs = false;
  private readonly opening = new OpeningShot();
  private readonly finish = new FinishShot();
  private calm = 1;
  private grade = 0;
  private leaning = 0;
  groundBank = 0;
  cabin: THREE.Object3D | null = null;
  private readonly inside = new CabinView();
  private readonly outside = new THREE.Vector3();
  private readonly outsideTarget = new THREE.Vector3();
  private lastAltitude = 0;
  private floatY = 0;
  private floatLookY = 0;
  private lift = 0;
  private driftLookX = 0;
  private driftLookZ = 0;
  private driftClose = 0;
  private lastGear = 0;
  private shiftKick = 0;
  private readonly punch = createBoostPunch();
  private heave = 0;
  private cornerLag = 0;
  private turnLook = 0;
  private readonly look = createFreeLook();
  private lookingBack = false;

  turn(pixelsX: number, pixelsY: number): void {
    if (this.mode === 'chase') turnFreeLook(this.look, pixelsX, pixelsY);
  }

  lookBack(held: boolean): void {
    this.lookingBack = held;
  }

  startView(view: ChaseView): void {
    if (!this.picked) this.view = view;
  }

  get air(): AirTime { return this.moments.air; }

  get pace(): number { return this.moments.pace; }

  get aside(): number { return this.finish.share; }

  get spray(): number { return this.craft.spray; }

  film(search: string, thumbs = false): void {
    this.thumbs = thumbs;
    const wanted = viewAsked(search);
    if (!wanted || this.picked) return;
    this.picked = true;
    this.view = wanted;
    this.seated = wanted === 'cockpit';
  }

  open(target: Window): void {
    if (!this.floats || !this.placed || target.matchMedia(CHASE.reducedMotion).matches) return;
    this.opening.play(this.from);
    this.opening.skipOn(target);
    this.blend = 1;
  }

  get boarding(): boolean {
    return this.cabin !== null && this.inside.active;
  }

  get currentView(): ChaseView { return this.view; }

  chooseView(view: ChaseView): ChaseView {
    this.picked = true;
    this.view = view === 'cockpit' && !this.cabin ? 'chase' : view;
    return this.view;
  }

  cycleView(): ChaseView {
    return this.chooseView(VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length] ?? 'chase');
  }

  setMode(mode: CameraMode, car: CarState): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'finish') {
      this.finish.play(car.yaw);
      return;
    }
    this.finish.stop();
    if (this.placed) {
      this.from.position.copy(this.shown.position);
      this.from.target.copy(this.shown.target);
      this.from.fov = this.shown.fov;
      this.blend = 0;
    } else {
      this.blend = 1;
    }
    resetFreeLook(this.look);
    if (mode !== 'chase') return;
    this.resetChase(car);
    if (this.seated && this.view === 'cockpit') this.inside.sit();
  }

  snapAfterRespawn(car: CarState): void {
    this.resetChase(car);
    resetFreeLook(this.look);
    this.trauma = this.struck = 0;
    this.blend = this.calm = 1;
  }

  private resetChase(car: CarState): void {
    this.yaw = car.yaw;
    this.finish.anchor(car.yaw);
    this.distance = CHASE.distance + (this.view === 'far' ? CHASE.farExtraDistance : 0);
    this.fov = CHASE.fov;
    this.bank = 0;
    this.driftLookX = 0;
    this.driftLookZ = 0;
    this.driftClose = 0;
    this.lastGear = car.gear;
    this.shiftKick = 0;
    this.punch.reset(car.boosting);
    this.heave = 0;
    this.cornerLag = 0;
    this.turnLook = 0;
    this.lift = 0;
    this.grade = 0;
    this.leaning = 0;
    this.moments.reset();
    this.craft.reset();
    this.opening.stop();
    this.floatY = this.floatLookY = Number.NaN;
  }

  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(camera: THREE.PerspectiveCamera, car: CarState, x: number, z: number, yaw: number, dt: number, altitude = 0, grade = 0): void {
    this.placed = true;
    this.seconds += dt;
    if (this.view === 'cockpit' && !this.cabin && !this.seated) this.view = 'chase';
    const { moments, finish, craft } = this, { air } = moments, following = this.mode !== 'orbit', calm = finish.active ? 1 - finish.share : Math.min(1, this.calm + dt / CHASE.blendSeconds), felt = (this.view === 'hood' ? CHASE.hoodMomentShare : 1) * calm;
    this.calm = calm;
    const route = following ? this.route : null;
    moments.step(car, following ? this.ride : null, altitude, grade, this.seconds, dt, route);
    craft.step(route, car.speed, camera.aspect, this.seconds, dt, this.thumbs);
    if (air.landed > 0) this.shake(CHASE.landingShake * air.landed);
    if (moments.slammed > 0) this.shake(CHASE.waterShake * moments.slammed * (this.inside.active ? CHASE.cabinWaterShare : 1));
    if (following) this.chase(car, x, z, yaw, dt, camera.aspect);
    else this.orbit(x, z, yaw, camera.aspect < 1);
    this.blend = Math.min(1, this.blend + dt / CHASE.blendSeconds);
    const mix = smoothstep(0, 1, this.blend);
    this.shown.position.lerpVectors(this.from.position, this.wanted.position, mix);
    this.shown.target.lerpVectors(this.from.target, this.wanted.target, mix);
    this.shown.fov = lerp(this.from.fov, this.wanted.fov, mix);
    if (this.opening.active) this.opening.step(this.wanted, x, z, yaw, dt, this.shown);
    if (finish.active) {
      finish.step(this.shown, x, z, yaw, camera.aspect, dt, this.shown);
      this.shown.position.y += finish.riseOver(this.confine?.(this.shown.position) ?? 0, dt);
    }

    const floating = this.floats && following && this.view !== 'hood' && Number.isFinite(this.floatY);
    this.floatY = floating ? clamp(damp(this.floatY, altitude, craft.floatRate(moments.floatRate(CHASE.floatRate)), dt), altitude - CHASE.floatMaxBelow, altitude + CHASE.floatMaxAbove) : altitude;
    this.floatLookY = floating ? damp(this.floatLookY, altitude, craft.floatRate(CHASE.floatLookRate), dt) : altitude;
    this.trauma = Math.max(0, this.trauma - CHASE.shakeDecay * dt);
    this.struck = Math.min(this.trauma, damp(this.struck, this.trauma, CHASE.shakeRise, dt));
    const speedRumble = following ? smoothstep(CHASE.speedShakeFrom, CHASE.speedShakeTopSpeed, car.speed) * CHASE.speedShakeMax : 0;
    const nitro = following ? this.punch : null;
    const shake = (this.struck * this.struck * CHASE.shakeMetres + speedRumble + (nitro?.tremble ?? 0)) * calm;
    const t = this.seconds, climb = dt > 0 ? clamp((altitude - this.lastAltitude) / dt, -20, 20) : 0;
    this.lastAltitude = altitude;
    this.grade = following ? damp(this.grade, air.seconds > 0 ? 0 : clamp(grade, -CHASE.maxGrade, CHASE.maxGrade), air.seconds > 0 ? MOMENTS.airGradeRate : CHASE.gradeRate, dt) : 0;
    const hood = this.view === 'hood', slope = hood ? this.grade * CHASE.gradeShare * (1 - craft.lead) : lerp(this.grade, craft.slope, craft.lead) * CHASE.gradeShare;
    const uphill = (at: THREE.Vector3): number => ((at.x - x) * Math.sin(yaw) + (at.z - z) * Math.cos(yaw)) * slope;
    const bob = Math.sin(t * 47 + 1.3) * shake, drift = this.rolls * calm, moved = (moments.dip + moments.rattle + moments.lift) * felt + craft.lift * drift, aside = moments.sway * felt + craft.sway * drift;
    const give = (metres: number): number => (hood ? CHASE.hoodGive * Math.tanh(metres / CHASE.hoodGive) : metres), jump = give(hood ? moved + bob : moved);
    this.outside.set(this.shown.position.x + Math.cos(yaw) * aside, this.shown.position.y + this.floatY + uphill(this.shown.position) + jump, this.shown.position.z - Math.sin(yaw) * aside);
    if (finish.active && this.floor) this.outside.y += finish.liftOver(this.outside.y, this.floor(this.outside.x, this.outside.z), dt);
    else if (craft.lead > 0 && !hood && this.floor) this.outside.y = lerp(this.outside.y, aboveFloor(this.outside.y, this.floor(this.outside.x, this.outside.z)), craft.lead);
    this.outsideTarget.set(this.shown.target.x, this.shown.target.y + this.floatLookY + uphill(this.shown.target) + jump * CHASE.momentLookShare, this.shown.target.z);
    if (this.opening.active && !this.opening.boards) this.inside.leave();
    else if (this.cabin || !this.seated) this.inside.step(this.cabin !== null && this.mode === 'chase' && this.view === 'cockpit', dt);
    const riding = this.cabin && this.inside.active ? this.inside.update(this.cabin, { longAccel: car.longAccel, latAccel: car.latAccel, yawRate: car.yawRate, climb: climb * lerp(1, CHASE.cabinCraftSink, craft.lead), jolt: moments.seat, flying: craft.lead, bank: flownBank(route?.craft) }, this.outside, this.outsideTarget, this.lookingBack, dt) : null;
    const { position, target } = riding ?? { position: this.outside, target: this.outsideTarget }, jolt = riding ? shake * CHASE.cabinShakeShare : give(shake);
    camera.position.set(position.x + Math.sin(t * 61) * jolt, position.y + (riding ? bob * CHASE.cabinShakeShare : hood ? 0 : bob), position.z + Math.sin(t * 53 + 2.1) * jolt);
    camera.up.copy(riding?.up ?? (hood ? this.up : THREE.Object3D.DEFAULT_UP));
    camera.lookAt(target);
    const targetBank = this.mode === 'chase' && this.view !== 'hood' && this.view !== 'cockpit' ? clamp(-car.slip * CHASE.driftBankPerSlip, -CHASE.maxDriftBank, CHASE.maxDriftBank) : 0;
    this.bank = damp(this.bank, targetBank, CHASE.bankDampRate, dt);
    this.rolls = damp(this.rolls, hood || this.view === 'cockpit' ? 0 : 1, CHASE.rollRate, dt);
    this.leaning = damp(this.leaning, following ? this.groundBank * (hood ? 1 : CHASE.banked.share * this.rolls * calm) : 0, CHASE.banked.rate, dt);
    camera.rotateX((moments.nod + (nitro?.nod ?? 0)) * felt);
    camera.rotateZ(this.bank - this.leaning - (hood ? 0 : craft.roll * this.rolls * calm) + moments.lean * felt + Math.sin(t * 39) * shake * 0.06);
    if (Math.abs(camera.fov - this.shown.fov) > 0.01) {
      camera.fov = this.shown.fov;
      camera.updateProjectionMatrix();
    }
  }

  private bendLook(car: CarState, aspect: number): number {
    const { course } = this, bend = CHASE.bend;
    if (!course || this.mode !== 'chase' || this.view === 'cockpit' || this.lookingBack || this.ride?.grounded === false || car.forwardSpeed <= bend.speed[0]) return 0;
    const here = frameAlong(course, car.progress, this.roadHere);
    const along = car.vx * here.tx + car.vz * here.tz;
    const pace = smoothstep(...bend.speed, Math.min(along, car.forwardSpeed));
    if (pace === 0) return 0;
    const ahead = frameAlong(course, car.progress + Math.min(bend.reach, along * bend.seconds), this.roadAhead);
    const angle = Math.atan2(here.tz * ahead.tx - here.tx * ahead.tz, here.tx * ahead.tx + here.tz * ahead.tz);
    const aligned = smoothstep(...bend.alignment, along / Math.max(1, car.speed));
    const grip = 1 - smoothstep(...bend.slip, Math.abs(car.slip)), wheels = 1 - (this.route?.craft?.lead ?? 0);
    return clamp(angle * bend.share, -bend.limit, bend.limit) * pace * aligned * grip * wheels * Math.min(aspect, 1);
  }

  private chase(car: CarState, x: number, z: number, yaw: number, dt: number, aspect: number): void {
    if (car.gear > this.lastGear && car.forwardSpeed > CHASE.shiftKickMinSpeed) {
      this.shiftKick = Math.min(1, this.shiftKick + 1);
      if (car.longAccel > CHASE.shiftShakeMinAccel) this.shake(CHASE.shiftShake);
    }
    this.lastGear = car.gear;
    const { punch } = this;
    if (punch.step(car, dt)) this.shake(CHASE.boostShake);
    this.shiftKick = damp(this.shiftKick, 0, CHASE.shiftKickDecay, dt);
    const kickFov = this.shiftKick * CHASE.shiftKickFov, kickDistance = this.shiftKick * CHASE.shiftKickDistance;
    if (this.view === 'hood') {
      const lookYaw = yaw + (this.lookingBack ? Math.PI : 0);
      const sin = Math.sin(lookYaw), cos = Math.cos(lookYaw);
      const carSin = Math.sin(yaw), carCos = Math.cos(yaw);
      const wantedFov = CHASE.hoodFov + CHASE.fovAtSpeed * CHASE.hoodFovSpeedShare * smoothstep(CHASE.hoodFovMinSpeed, CHASE.hoodFovMaxSpeed, car.speed) + kickFov;
      this.fov = damp(this.fov, wantedFov, CHASE.hoodFovDampRate, dt);
      this.cornerLag = damp(this.cornerLag, 0, CHASE.cornerLagRate, dt);
      this.turnLook = damp(this.turnLook, 0, CHASE.turnLookDampRate, dt);
      this.wanted.position.set(x + carSin * CHASE.hoodForward, CHASE.hoodHeight, z + carCos * CHASE.hoodForward);
      this.wanted.target.set(x + sin * CHASE.hoodLookAhead, CHASE.hoodLookHeight, z + cos * CHASE.hoodLookAhead);
      this.wanted.fov = this.fov + this.moments.fov * CHASE.hoodMomentShare + punch.fov + this.craft.shot.fov * CHASE.hoodCraftFov;
      this.leanHood(x, z, yaw);
      return;
    }
    const reversing = car.forwardSpeed < CHASE.reverseSpeedThreshold;
    const velocityYaw = car.speed > CHASE.velocityYawMinSpeed && !reversing ? Math.atan2(car.vx, car.vz) : yaw;
    const speedBlend = smoothstep(CHASE.velocityBlendMinSpeed, CHASE.velocityBlendFullSpeed, car.speed);
    const crawlBlend = smoothstep(0, CHASE.crawlMaxSpeed, car.speed);
    const target = yaw + wrapAngle(velocityYaw - yaw) * speedBlend * CHASE.velocityBlend;
    const followRate = reversing ? CHASE.crawlYawRate : lerp(CHASE.crawlYawRate, lerp(CHASE.lowSpeedYawRate, CHASE.yawRate, speedBlend), crawlBlend);
    this.yaw = dampAngle(this.yaw, target, followRate, dt);
    const extraDist = this.view === 'far' ? CHASE.farExtraDistance : 0;
    const extraHeight = this.view === 'far' ? CHASE.farExtraHeight : 0;
    const accelPull = clamp(car.longAccel * CHASE.accelDistanceGain, CHASE.accelDistanceMin, CHASE.accelDistanceMax) * smoothstep(CHASE.accelDistanceMinSpeed, CHASE.accelDistanceFullSpeed, car.speed);
    const speedStretch = car.speed * CHASE.distancePerSpeed * smoothstep(CHASE.distanceMinSpeed, CHASE.distanceFullSpeed, car.speed);
    const wantedDistance = CHASE.distance + extraDist + speedStretch + accelPull + kickDistance;
    this.distance = damp(this.distance, wantedDistance, CHASE.distanceDampRate, dt);
    const wantedFov = CHASE.fov + CHASE.fovAtSpeed * smoothstep(CHASE.fovMinSpeed, CHASE.fovMaxSpeed, car.speed) + kickFov;
    this.fov = damp(this.fov, wantedFov, CHASE.fovDampRate, dt);
    stepFreeLook(this.look, this.lookingBack, car.speed, dt);
    const viewYaw = this.yaw + freeLookYaw(this.look);
    const sin = Math.sin(viewYaw), cos = Math.cos(viewYaw);
    const { slip, nearer, lower, wider, rate } = CHASE.driftClose, { shot } = this.craft;
    this.driftClose = damp(this.driftClose, car.drifting && !this.lookingBack ? smoothstep(...slip, Math.abs(car.slip)) * speedBlend : 0, rate, dt);
    const reach = (this.distance + shot.distance + this.moments.distance + punch.distance - this.driftClose * nearer) * Math.cos(this.look.pitch);
    const wantCornerLag = !this.lookingBack && Math.abs(this.look.yaw) < CHASE.freeLookNeutralYaw
      ? clamp(car.latAccel * CHASE.cornerLagPerAccel, -CHASE.maxCornerLag, CHASE.maxCornerLag) * smoothstep(CHASE.cornerLagMinSpeed, CHASE.cornerLagFullSpeed, car.speed)
      : 0;
    this.cornerLag = damp(this.cornerLag, wantCornerLag, CHASE.cornerLagRate, dt);
    const heave = clamp(-car.longAccel * CHASE.heavePerAccel, -CHASE.maxHeave, CHASE.maxHeave) * speedBlend;
    this.heave = damp(this.heave, heave, CHASE.heaveRate, dt);
    const beside = shot.side - this.cornerLag;
    this.wanted.position.set(x - sin * reach + cos * beside, CHASE.height + shot.height + extraHeight + this.heave - punch.drop - this.driftClose * lower + car.speed * CHASE.heightPerSpeed + (this.distance + shot.distance) * Math.sin(this.look.pitch), z - cos * reach - sin * beside);
    const pushed = this.confine ? this.confine(this.wanted.position) : 0;
    this.lift = damp(this.lift, Math.min(CHASE.confinedLiftMax, pushed * CHASE.confinedLiftPerMetre), CHASE.liftDampRate, dt);
    this.wanted.position.y += this.lift;
    let wantDriftX = 0, wantDriftZ = 0;
    if (car.drifting && car.speed > CHASE.driftLookMinSpeed && !this.lookingBack && Math.abs(this.look.yaw) < CHASE.freeLookNeutralYaw) {
      const driftWeight = clamp(Math.abs(car.slip), 0, 1) * CHASE.driftLookOffset;
      wantDriftX = (car.vx / car.speed - sin) * driftWeight;
      wantDriftZ = (car.vz / car.speed - cos) * driftWeight;
    }
    this.driftLookX = damp(this.driftLookX, wantDriftX, CHASE.driftLookRate, dt);
    this.driftLookZ = damp(this.driftLookZ, wantDriftZ, CHASE.driftLookRate, dt);
    const turn = !this.lookingBack && !reversing && !car.drifting
      ? clamp(car.yawRate * (CHASE.turnLookSeconds + shot.turn), -CHASE.turnLookMax, CHASE.turnLookMax) * smoothstep(...CHASE.turnLookSpeed, car.forwardSpeed)
      : 0;
    const lead = clamp(turn + this.bendLook(car, aspect), -CHASE.turnLookMax, CHASE.turnLookMax);
    this.turnLook = damp(this.turnLook, lead, CHASE.turnLookDampRate, dt);
    const lookShare = this.lookingBack ? 0 : 1 - smoothstep(CHASE.freeLookNeutralYaw, CHASE.turnLookReleaseYaw, Math.abs(this.look.yaw));
    const aimYaw = viewYaw + this.turnLook * lookShare, far = CHASE.lookAhead + shot.ahead;
    this.wanted.target.set(x + Math.sin(aimYaw) * far + cos * shot.aim + this.driftLookX, CHASE.lookHeight + shot.look, z + Math.cos(aimYaw) * far - sin * shot.aim + this.driftLookZ);
    this.wanted.fov = this.view === 'cockpit' ? CABIN.fov + CABIN.fovAtSpeed * smoothstep(CHASE.fovMinSpeed, CHASE.fovMaxSpeed, car.speed) + kickFov + this.moments.fov * CHASE.cabinMomentShare + punch.fov * PUNCH.cabinShare + shot.fov * CHASE.cabinCraftFov : this.fov + this.moments.fov + punch.fov + this.driftClose * wider + shot.fov;
  }

  private leanHood(x: number, z: number, yaw: number): void {
    const flown = this.route?.craft ?? null, bank = flownBank(flown), { tilt, up, wanted } = this;
    headUp(bank, up);
    if (!flown || flown.lead <= 0) return;
    tilt.set(flown.pitch * flown.lead, yaw, craftTurn(flown) * flown.lead);
    up.applyEuler(tilt);
    wanted.position.set(0, CHASE.hoodHeight + CHASE.hoodBankRise * Math.abs(Math.sin(bank)), CHASE.hoodForward).applyEuler(tilt);
    wanted.target.set(0, CHASE.hoodLookHeight, CHASE.hoodLookAhead * (this.lookingBack ? -1 : 1)).applyEuler(tilt);
    wanted.position.x += x;
    wanted.position.z += z;
    wanted.target.x += x;
    wanted.target.z += z;
  }

  private orbit(x: number, z: number, yaw: number, upright: boolean): void {
    const radius = upright ? CHASE.uprightOrbitRadius : CHASE.orbitRadius, aside = upright ? 0 : CHASE.orbitOffsetMetres;
    const angle = yaw + Math.PI * 0.8 + this.seconds * CHASE.orbitTurnsPerSecond * Math.PI * 2;
    this.wanted.position.set(x + Math.sin(angle) * radius, CHASE.orbitHeight + Math.sin(this.seconds * 0.21) * 0.5, z + Math.cos(angle) * radius);
    const towardX = x - this.wanted.position.x, towardZ = z - this.wanted.position.z;
    const reach = Math.hypot(towardX, towardZ) || 1;
    this.wanted.target.set(x + (towardZ / reach) * aside, upright ? CHASE.uprightOrbitTargetHeight : CHASE.orbitTargetHeight, z - (towardX / reach) * aside);
    this.wanted.fov = CHASE.orbitFov;
  }
}
