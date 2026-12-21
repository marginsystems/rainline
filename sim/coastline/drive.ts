import type { CarInput, CarState } from '../car.ts';
import { M } from './dmath.ts';
import { DRAFT } from '../drafting.ts';
import { clamp, damp, lerp, smoothstep, wrapAngle } from '../math.ts';
import { CAR_TUNES, type CarTune } from './tuning.ts';
export function roadYaw(speed: number, steer: number, wheelbase: number): number {
  return speed / wheelbase * (M.sin(steer) / Math.max(0.2, M.cos(steer)));
}

export interface CarHandling {
  readonly slideControl?: {
    readonly selfAlign: number;
    readonly poweredDecel: number;
    readonly cornerAssist: number;
    readonly recoverySlip: number;
    readonly soften: readonly [number, number];
    readonly catchRate: number;
    readonly holdGain: number;
    readonly maxCorrection: number;
  };
  readonly handbrakeDecel: number;
  readonly handbrakeGrip: number;
  readonly powerSlideGrip: number;
  readonly slideSpeedKeep: number;
  readonly driftYawRate: number;
  readonly driftLateralLimit: number;
  readonly carveYawRate: number;
  readonly handbrakeYawRate: number;
  readonly handbrakeYawLimit: number;
  readonly steerInRate?: number;
  readonly steerHighSpeedRate?: number;
  readonly steerOutRate?: number;
  readonly yawResponse?: number;
  readonly driftYawResponse?: number;
  readonly handbrakeYawResponse?: number;
  readonly maxYawRate?: number;
  readonly driftEnterSlip?: number;
  readonly driftExitSlip?: number;
  readonly gripLossRate?: number;
  readonly gripRecoveryRate?: number;
  readonly slideCatchRate?: number;
  readonly selfAlign?: number;
  readonly driftThrust?: number;
  readonly loadShiftYawGain?: number;
  readonly loadShiftGripLoss?: number;
  readonly kickThrottle?: number;
  readonly kickSteer?: number;
  readonly kickSeconds?: number;
}

export interface VehicleGrip {
  readonly slideCorneringScale: number;
  readonly tyreAcceleration: number;
  readonly wheelbase: number;
  readonly steerAngle: number;
  readonly rollingAcceleration: number;
  readonly dragFactor: number;
  readonly topSpeed?: number;
  readonly boostTopSpeed?: number;
}

export interface StepCarOptions {
  readonly draft?: number;
  readonly tune?: CarTune;
  readonly roughDrag?: number;
  readonly handling?: CarHandling;
  readonly vehicleGrip?: VehicleGrip;
}

export interface CarDrive {
  readonly pathTurn: number;
  readonly boosting: boolean;
  readonly steerCurve: number;
  readonly traction: number;
  readonly draft: number;
}

export const COASTING: CarDrive = { pathTurn: 0, boosting: false, steerCurve: 0, traction: 1, draft: 0 };

export const CAR = {
  gearOverlap: 0.55,
  idleRpm: 0.28,
  rpmRange: 0.72,
  minRpm: 0.2,
  directionThreshold: 0.5,
  boostTopGain: 4.5,
  slipThreshold: 2,
  powerSteer: 0.85,
  powerThrottle: 0.8,
  powerSpeed: 1.5,
  flickBrake: 0.5,
  flickSteer: 0.6,
  driftStop: 1.2,
  handbrakeSpeed: 3,
  minGripSpan: 0.5,
  boostPedal: 0.1,
  accelerationRate: 8,
  fullSlip: 0.6,
  spinPedal: 0.2,
  spinBase: 0.72,
  spinGain: 0.2,
  revRate: 9,
  spinRate: 6,
  engineAccel: 12,
  boostAccel: 11,
  topSpeed: 52,
  boostTopSpeed: 68,
  reverseAccel: 8,
  reverseTopSpeed: 14,
  brakeDecel: 26,
  handbrakeDecel: 8,
  handbrakeYawRate: 2.9,
  handbrakeYawLimit: 64,
  handbrakeYawResponse: 9,
  carveYawRate: 1.2,
  carveLateralLimit: 36,
  handbrakePull: 2.4,
  engineBrake: 1.6,
  drag: 0.035,
  offRoadDrag: 0.9,
  offRoadGrip: 0.6,
  gripFull: 12.5,
  gripPowerSlide: 1.35,
  gripHandbrake: 0.55,
  gripLossRate: 10.5,
  gripRecoveryRate: 2.2,
  slideCatchRate: 7,
  slideSteerRange: [0.15, 0.45],
  handbrakeCarveSteerRange: [0.15, 0.75],
  slidePedalRange: [0.2, 0.8],
  driftHoldAngle: [0.18, 0.4],
  driftHoldGain: 0.35,
  driftYawReserve: 0.3,
  driftEnterSlip: 0.32,
  driftExitSlip: 0.08,
  driftMinSpeed: 5,
  powerOverMaxSpeed: 6,
  powerOverKickSeconds: 0.22,
  kickThrottle: 0.95,
  kickSteer: 0.98,
  kickMinSpeed: 18,
  kickMaxSpeed: 28,
  kickSeconds: 1.8,
  brakeFlickMinSpeed: 18,
  wheelbase: 2.5,
  maxSteerAngle: 0.62,
  highSpeedWheelAngle: 0.3,
  wheelVisualRate: 24,
  wheelSpeedLow: 14,
  wheelSpeedHigh: 56,
  wheelSlideSlipLow: 0.12,
  wheelSlideSlipHigh: 0.55,
  wheelDriftSlipShare: 0.75,
  wheelDriftSteerShare: 0.55,
  maxYawRate: 2.85,
  lateralAccelLimit: 32,
  gripBlendPower: 4,
  minKinematicYaw: 1e-4,
  slideRollSpeed: 4,
  driftYawRate: 2.15,
  driftLateralLimit: 44,
  selfAlign: 0.55,
  yawResponse: 15,
  driftYawResponse: 7.5,
  steerInRate: 12,
  steerHighSpeedRate: 9.5,
  steerSpeedLow: 14,
  steerSpeedHigh: 52,
  steerOutRate: 15,
  steerLinearShare: 0.92,
  slideSpeedKeep: 0.93,
  sidewaysSpeedKeep: 0.65,
  gripSpeedKeep: 0.97,
  boostDrain: 0.34,
  boostMinToFire: 0.25,
  boostReleaseCooldown: 0.75,
  boostEmptyCooldown: 1.75,
  boostRechargeBase: 0.14,
  boostRechargeSpeedBonus: 0.26,
  boostRechargeMinSpeed: 14,
  boostRechargeSpeedRef: 42,
  boostRechargeRampSeconds: 1.1,
  boostRechargeRampMin: 0.4,
  boostRechargeRampMax: 1.35,
  boostDriftGain: 0.28,
  boostDriftCooldownTrim: 0.6,
  bodyRadius: 1.12,
  halfLength: 2.28,
  halfWidth: 0.98,
  driftThrust: 0.5,
  donutThrust: 0.22,
  donutYawRate: 3.1,
  gearTopSpeeds: [13, 22, 31, 40, 49, 72],
  gridMetresBeforeLine: 14,
  damageFreeImpact: 6,
  damagePerImpactSpeed: 0.0145,
  damagedPullLoss: 0.15,
  launchRevSpeed: 4,
  launchRevBoost: 0.48,
  nearZero: 1e-4,
  loadShiftDecel: 9,
  loadShiftGripLoss: 0.75,
  loadShiftYawGain: 0.6,
  loadShiftSpeedRange: [12, 22],
  loadShiftSteerRange: [0.1, 0.7],
} as const;

export const STOCK_HANDLING: CarHandling = {
  handbrakeDecel: CAR.handbrakeDecel,
  handbrakeGrip: CAR.gripHandbrake,
  powerSlideGrip: CAR.gripPowerSlide,
  slideSpeedKeep: CAR.slideSpeedKeep,
  driftYawRate: CAR.driftYawRate,
  driftLateralLimit: CAR.driftLateralLimit,
  carveYawRate: CAR.carveYawRate,
  handbrakeYawRate: CAR.handbrakeYawRate,
  handbrakeYawLimit: CAR.handbrakeYawLimit,
};

export const BOOST_FULL = 1;
const DOWNSHIFT_MARGIN = 3;

export function gearFor(forwardSpeed: number, current: number): number {
  const tops = CAR.gearTopSpeeds;
  const speed = Math.abs(forwardSpeed);
  let gear = clamp(current, 0, tops.length - 1);
  while (gear < tops.length - 1 && speed > (tops[gear] ?? 0)) gear++;
  while (gear > 0 && speed < (tops[gear - 1] ?? 0) - DOWNSHIFT_MARGIN) gear--;
  return gear;
}

function rpmFor(forwardSpeed: number, gear: number): number {
  const tops = CAR.gearTopSpeeds;
  const low = gear === 0 ? 0 : (tops[gear - 1] ?? 0) * CAR.gearOverlap;
  const high = tops[gear] ?? CAR.boostTopSpeed;
  return clamp(CAR.idleRpm + CAR.rpmRange * (Math.abs(forwardSpeed) - low) / (high - low), CAR.minRpm, 1);
}

function driveAcceleration(
  input: CarInput,
  forwardSpeed: number,
  boosting: boolean,
  thrust: number,
  draft: number,
  accelScale: number,
  handbrakeDecel: number,
  dt: number,
  brakeScale = 1,
  boostScale = 1,
  topSpeed: number = CAR.topSpeed,
  boostTopSpeed: number = CAR.boostTopSpeed,
): number {
  let next = forwardSpeed;
  if (input.throttle > 0) {
    if (next < -CAR.directionThreshold) next = Math.min(0, next + CAR.brakeDecel * brakeScale * input.throttle * dt);
    else {
      const boostTopBonus = boostScale > 1 ? CAR.boostTopGain * (boostScale - 1) : 0;
      const top = (boosting ? boostTopSpeed + boostTopBonus : topSpeed) + draft * DRAFT.topSpeedBonus;
      const pull = (CAR.engineAccel * accelScale * (1 + draft * DRAFT.accelBonus)) + (boosting ? CAR.boostAccel * boostScale : 0);
      next += input.throttle * pull * thrust * Math.max(0, 1 - (Math.max(next, 0) / top) ** 2) * dt;
    }
  }
  if (input.brake > 0) {
    if (next > CAR.directionThreshold) next = Math.max(0, next - CAR.brakeDecel * brakeScale * input.brake * dt);
    else next -= input.brake * CAR.reverseAccel * Math.max(0, 1 - (Math.abs(Math.min(next, 0)) / CAR.reverseTopSpeed) ** 2) * dt;
  }
  if (input.throttle === 0 && input.brake === 0) next -= Math.sign(next) * Math.min(CAR.engineBrake * dt, Math.abs(next));
  if (input.handbrake) next -= Math.sign(next) * Math.min(handbrakeDecel * dt, Math.abs(next));
  return next;
}

export function driveCar(car: CarState, input: CarInput, offRoad: boolean, dt: number, options: StepCarOptions = {}): CarDrive {
  const tune = options.tune ?? CAR_TUNES.street;
  car.armorScale = tune.armorScale ?? 1;
  const vehicle = options.vehicleGrip;
  const handling = options.handling ?? STOCK_HANDLING;
  const control = handling.slideControl;
  const draft = clamp(options.draft ?? 0, 0, 1);
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  const lx = fz, lz = -fx;
  let forward = car.vx * fx + car.vz * fz;
  let lateral = car.vx * lx + car.vz * lz;
  const speed = Math.hypot(forward, lateral);

  const steerInRate = handling.steerInRate ?? CAR.steerInRate;
  const steerHighSpeedRate = handling.steerHighSpeedRate ?? CAR.steerHighSpeedRate;
  const steerOutRate = handling.steerOutRate ?? CAR.steerOutRate;
  const steerIn = lerp(steerInRate, steerHighSpeedRate, smoothstep(CAR.steerSpeedLow, CAR.steerSpeedHigh, speed));
  car.steer = damp(car.steer, input.steer, Math.abs(input.steer) > Math.abs(car.steer) ? steerIn : steerOutRate, dt);
  const steerCurve = Math.sign(car.steer) * (CAR.steerLinearShare * Math.abs(car.steer) + (1 - CAR.steerLinearShare) * car.steer * car.steer);

  const slip = speed > CAR.slipThreshold ? Math.atan2(lateral, Math.abs(forward)) : 0;
  const kickThrottle = handling.kickThrottle ?? CAR.kickThrottle;
  const kickSteer = handling.kickSteer ?? CAR.kickSteer;
  const kickSeconds = handling.kickSeconds ?? CAR.kickSeconds;
  const driftEnterSlip = handling.driftEnterSlip ?? CAR.driftEnterSlip;
  const driftExitSlip = handling.driftExitSlip ?? CAR.driftExitSlip;
  const pushingLow = input.throttle > CAR.powerThrottle && Math.abs(car.steer) > CAR.powerSteer && speed > CAR.powerSpeed && speed < CAR.powerOverMaxSpeed;
  const pushingHigh = input.throttle > kickThrottle && Math.abs(car.steer) > kickSteer && speed > CAR.kickMinSpeed && speed < CAR.kickMaxSpeed;
  car.kick = pushingHigh ? car.kick + dt : 0;
  car.powerOverHold = pushingLow ? car.powerOverHold + dt : 0;
  const powerOver = pushingLow && car.powerOverHold > CAR.powerOverKickSeconds;
  const brakeFlick = input.brake > CAR.flickBrake && Math.abs(car.steer) > CAR.flickSteer && speed > CAR.brakeFlickMinSpeed;
  const provoked = powerOver || brakeFlick || (pushingHigh && car.kick > kickSeconds) || (input.handbrake && speed > CAR.driftMinSpeed);
  if (!car.drifting) car.drifting = provoked || (speed > CAR.driftMinSpeed && Math.abs(slip) > driftEnterSlip);
  else if (speed < CAR.driftStop || (!provoked && Math.abs(slip) < driftExitSlip)) car.drifting = false;

  const steeringIntoSlide = Math.abs(slip) < driftExitSlip ? Math.abs(car.steer) : -Math.sign(slip) * car.steer;
  const slidePedal = Math.max(input.throttle, brakeFlick ? input.brake : 0);
  const sustaining = smoothstep(...CAR.slideSteerRange, steeringIntoSlide) * smoothstep(...CAR.slidePedalRange, slidePedal);
  const fullGrip = CAR.gripFull * tune.gripScale;
  const loadShift = clamp(-car.longAccel / CAR.loadShiftDecel, 0, 1) * smoothstep(...CAR.loadShiftSpeedRange, speed) * (offRoad ? 0 : 1);
  const tuckIn = car.drifting ? 0 : loadShift * smoothstep(...CAR.loadShiftSteerRange, Math.abs(car.steer));
  const loadShiftGripLoss = handling.loadShiftGripLoss ?? CAR.loadShiftGripLoss;
  let gripTarget = fullGrip * (1 - loadShiftGripLoss * tuckIn);
  if (input.handbrake && speed > CAR.handbrakeSpeed) gripTarget = handling.handbrakeGrip;
  else if (car.drifting) gripTarget = lerp(fullGrip, handling.powerSlideGrip * tune.slideGripScale, sustaining);
  const gripLossRate = handling.gripLossRate ?? CAR.gripLossRate;
  const gripRecoveryRate = handling.gripRecoveryRate ?? CAR.gripRecoveryRate;
  const slideCatchRate = handling.slideCatchRate ?? CAR.slideCatchRate;
  const recoveryRate = lerp(slideCatchRate, gripRecoveryRate, sustaining);
  car.grip = damp(car.grip, gripTarget, gripTarget < car.grip ? gripLossRate : recoveryRate, dt);
  const gripSpan = Math.max(CAR.minGripSpan, fullGrip - handling.handbrakeGrip);
  const traction = clamp((car.grip - handling.handbrakeGrip) / gripSpan, 0, 1);

  const canIgnite = car.boostCooldown <= 0 && car.boost >= CAR.boostMinToFire;
  const canContinue = car.boosting && car.boost > CAR.nearZero;
  const boosting = input.boost && input.throttle > CAR.boostPedal && (canContinue || canIgnite);
  const slideBlend = car.drifting ? (control && !powerOver ? Math.max(1 - traction, smoothstep(0, control.recoverySlip, Math.abs(slip))) : 1) : 0;
  const slideThrust = lerp(1, handling.driftThrust ?? CAR.driftThrust, slideBlend);
  const thrust = (powerOver ? CAR.donutThrust : slideThrust) * (1 - CAR.damagedPullLoss * car.damage);
  const handbrakeDecel = control && car.drifting && !powerOver
    ? lerp(handling.handbrakeDecel, control.poweredDecel, input.throttle)
    : handling.handbrakeDecel;
  const wantedSpeed = driveAcceleration(
    input, forward, boosting, thrust, draft, tune.accelScale, handbrakeDecel, dt,
    tune.brakeScale ?? 1, tune.boostScale ?? 1, vehicle?.topSpeed, vehicle?.boostTopSpeed,
  );
  const damping = 1 - Math.exp(-car.grip * (offRoad ? CAR.offRoadGrip : 1) * dt);
  const lateralAssist = vehicle ? lerp(1, vehicle.slideCorneringScale, slideBlend) : 1;
  const requested = Math.hypot(wantedSpeed - forward, lateral * damping / lateralAssist);
  const tyreScale = boosting ? (tune.boostScale ?? 1) : (input.brake > 0 && forward > CAR.directionThreshold ? (tune.brakeScale ?? 1) : 1);
  const available = vehicle ? Math.min(1, vehicle.tyreAcceleration * tyreScale * dt / Math.max(requested, CAR.nearZero)) : 1;
  const driven = vehicle ? lerp(forward, wantedSpeed, available) : wantedSpeed;
  car.longAccel = damp(car.longAccel, (driven - forward) / dt, CAR.accelerationRate, dt);
  forward = driven;
  const beforeGrip = Math.hypot(forward, lateral);
  lateral *= 1 - damping * available;
  const afterGrip = Math.hypot(forward, lateral);
  if (afterGrip > CAR.nearZero) {
    const keep = lerp(handling.slideSpeedKeep, CAR.gripSpeedKeep, traction) * (CAR.sidewaysSpeedKeep + (1 - CAR.sidewaysSpeedKeep) * Math.abs(Math.cos(slip)));
    const scale = (afterGrip + (beforeGrip - afterGrip) * keep) / afterGrip;
    forward *= scale;
    lateral *= scale;
  }
  const slipNow = Math.atan2(lateral, Math.abs(forward));
  const carving = car.drifting && forward > 0 && speed > CAR.driftMinSpeed && Math.abs(slipNow) > driftExitSlip;
  const carveShare = input.handbrake ? smoothstep(...CAR.handbrakeCarveSteerRange, steeringIntoSlide) : sustaining;
  if (carving && input.handbrake) {
    const travel = Math.hypot(forward, lateral);
    const pull = Math.min(CAR.handbrakePull * Math.abs(slipNow), CAR.carveLateralLimit / Math.max(speed, 1)) * dt;
    const pulled = slipNow - Math.sign(slipNow) * Math.min(Math.abs(slipNow), pull);
    forward = travel * Math.cos(pulled);
    lateral = travel * Math.sin(pulled);
  }
  const carveTurn = carving ? -Math.sign(slipNow) * Math.min(handling.carveYawRate, CAR.carveLateralLimit / Math.max(speed, 1)) * carveShare * dt : 0;
  const pathTurn = carving && control && !offRoad
    ? -Math.sign(slipNow) * control.cornerAssist * carveShare * smoothstep(driftExitSlip, control.recoverySlip, Math.abs(slipNow)) * dt : 0;
  const baseDrag = vehicle ? vehicle.dragFactor * speed : CAR.drag;
  const dragScale = Math.exp(-(baseDrag + (offRoad ? options.roughDrag ?? CAR.offRoadDrag : 0)) * dt);
  if (vehicle) forward -= Math.sign(forward) * Math.min(Math.abs(forward), vehicle.rollingAcceleration * dt);
  forward *= dragScale;
  lateral *= dragScale;

  const bodyVx = fx * forward + lx * lateral;
  const bodyVz = fz * forward + lz * lateral;
  const carveCos = Math.cos(carveTurn + pathTurn), carveSin = Math.sin(carveTurn + pathTurn);
  car.vx = bodyVx * carveCos + bodyVz * carveSin;
  car.vz = bodyVz * carveCos - bodyVx * carveSin;

  const direction = forward < -CAR.directionThreshold ? -1 : 1;
  const kinematicYaw = roadYaw(speed, vehicle?.steerAngle ?? CAR.maxSteerAngle, vehicle?.wheelbase ?? CAR.wheelbase);
  const lateralYaw = ((vehicle?.tyreAcceleration ?? CAR.lateralAccelLimit) * tune.lateralLimitScale) / Math.max(speed, 1);
  const blendPow = CAR.gripBlendPower;
  const smoothGripYaw = kinematicYaw > CAR.minKinematicYaw ? 1 / Math.pow(Math.pow(1 / kinematicYaw, blendPow) + Math.pow(1 / lateralYaw, blendPow), 1 / blendPow) : 0;
  const maxYawRate = handling.maxYawRate ?? CAR.maxYawRate;
  const loadShiftYawGain = handling.loadShiftYawGain ?? CAR.loadShiftYawGain;
  const gripYaw = Math.min(maxYawRate * tune.lateralLimitScale, smoothGripYaw) * (1 + loadShiftYawGain * tuckIn);
  const driftYaw = Math.min(handling.driftYawRate, handling.driftLateralLimit / Math.max(speed, 1));
  const slideRolling = clamp(speed / CAR.slideRollSpeed, 0, 1);
  const handbrakeYaw = Math.min(handling.handbrakeYawRate, handling.handbrakeYawLimit / Math.max(speed, 1));
  const pivoting = input.handbrake && car.drifting && !powerOver;
  const slideYaw = (powerOver ? CAR.donutYawRate : pivoting ? Math.max(driftYaw, handbrakeYaw) : driftYaw) * tune.driftYawScale * slideRolling;
  const supportedYaw = vehicle ? lateralYaw * lateralAssist + CAR.driftYawReserve : slideYaw;
  const slideYawBound = car.drifting ? (pivoting ? slideYaw : Math.min(slideYaw, supportedYaw)) : Math.min(slideYaw, gripYaw);
  let yawTarget = steerCurve * lerp(slideYawBound, gripYaw, traction) * direction;
  const selfAlign = car.drifting && control ? control.selfAlign : handling.selfAlign ?? CAR.selfAlign;
  if (forward > 0 && !powerOver) yawTarget += slip * selfAlign * (1 - traction);
  if (car.drifting && forward > 0 && !powerOver && !input.handbrake && Math.abs(slip) > driftExitSlip) {
    const holdAngle = lerp(...CAR.driftHoldAngle, clamp((steeringIntoSlide - CAR.slideSteerRange[0]) / (1 - CAR.slideSteerRange[0]), 0, 1));
    const correction = (holdAngle - Math.abs(slip)) * (control?.holdGain ?? CAR.driftHoldGain) * slideBlend;
    yawTarget -= Math.sign(slip) * (control ? clamp(correction, -control.maxCorrection, control.maxCorrection) : correction) * sustaining;
  }
  if (!car.drifting) yawTarget = clamp(yawTarget, -gripYaw, gripYaw);
  const yawResponse = handling.yawResponse ?? CAR.yawResponse;
  const driftYawResponse = handling.driftYawResponse ?? CAR.driftYawResponse;
  const handbrakeYawResponse = handling.handbrakeYawResponse ?? CAR.handbrakeYawResponse;
  const response = pivoting ? handbrakeYawResponse : driftYawResponse;
  let rate = lerp(response, yawResponse, traction);
  if (control && car.drifting && forward > 0 && !powerOver) {
    const addingAngle = yawTarget * slip < 0;
    if (addingAngle) {
      const fade = smoothstep(...control.soften, Math.abs(slip));
      const supported = clamp(yawTarget, -gripYaw, gripYaw);
      yawTarget = lerp(yawTarget, supported, fade);
    }
    const catching = car.yawRate * yawTarget < 0 || Math.abs(yawTarget) < Math.abs(car.yawRate);
    rate = catching ? control.catchRate : response;
  }
  car.yawRate = damp(car.yawRate, yawTarget, rate, dt);
  car.yaw = wrapAngle(car.yaw + car.yawRate * dt + carveTurn + pathTurn);

  car.x += car.vx * dt;
  car.z += car.vz * dt;
  return { boosting, steerCurve, traction, draft, pathTurn };
}

export function finishCarStep(car: CarState, input: CarInput, offRoad: boolean, drive: CarDrive, dt: number, grounded = true, tune?: CarTune): void {
  const { boosting, steerCurve, traction, draft } = drive;

  car.speed = Math.hypot(car.vx, car.vz);
  car.forwardSpeed = car.vx * Math.sin(car.yaw) + car.vz * Math.cos(car.yaw);
  car.slip = car.speed > CAR.slipThreshold ? Math.atan2(car.vx * Math.cos(car.yaw) - car.vz * Math.sin(car.yaw), Math.abs(car.forwardSpeed)) : 0;
  car.onRoad = !offRoad;
  car.latAccel = damp(car.latAccel, car.yawRate * car.speed, CAR.accelerationRate, dt);

  const wasBoosting = car.boosting;
  car.boosting = boosting;
  if (boosting) {
    car.boostRechargeTime = 0;
    car.boost = Math.max(0, car.boost - CAR.boostDrain * (tune?.boostDrainScale ?? 1) * dt);
    if (car.boost <= CAR.nearZero) {
      car.boost = 0;
      car.boosting = false;
      car.boostCooldown = CAR.boostEmptyCooldown;
    }
  } else {
    if (wasBoosting) {
      car.boostRechargeTime = 0;
      car.boostCooldown = car.boost <= CAR.nearZero ? CAR.boostEmptyCooldown : CAR.boostReleaseCooldown;
    }
    const earning = car.drifting && grounded && car.speed > CAR.driftMinSpeed ? CAR.boostDriftGain * clamp(Math.abs(car.slip) / CAR.fullSlip, 0, 1) : 0;
    const draftGain = draft * DRAFT.boostGainPerSecond;
    if (car.boostCooldown > 0) {
      const trim = earning > 0 || draftGain > 0 ? 1 + CAR.boostDriftCooldownTrim : 1;
      car.boostCooldown = Math.max(0, car.boostCooldown - dt * trim);
      if (earning + draftGain > 0) car.boost = Math.min(BOOST_FULL, car.boost + (earning + draftGain) * dt);
    } else {
      car.boostRechargeTime = Math.min(CAR.boostRechargeRampSeconds, car.boostRechargeTime + dt);
      const ramp = lerp(CAR.boostRechargeRampMin, CAR.boostRechargeRampMax, car.boostRechargeTime / CAR.boostRechargeRampSeconds);
      const speedShare = smoothstep(CAR.boostRechargeMinSpeed, CAR.boostRechargeSpeedRef, car.speed);
      const recharge = (CAR.boostRechargeBase + CAR.boostRechargeSpeedBonus * speedShare) * ramp * (tune?.boostRechargeScale ?? 1);
      car.boost = Math.min(BOOST_FULL, car.boost + (recharge + earning + draftGain) * dt);
    }
  }

  car.gear = gearFor(car.forwardSpeed, car.gear);
  const spinning = car.drifting && input.throttle > CAR.spinPedal;
  let rpmTarget = rpmFor(car.forwardSpeed, car.gear);
  if (spinning) rpmTarget = Math.max(rpmTarget, CAR.spinBase + CAR.spinGain * input.throttle);
  if (input.throttle > 0) rpmTarget = Math.max(rpmTarget, input.throttle * CAR.launchRevBoost * smoothstep(0, CAR.launchRevSpeed, car.speed));
  car.rpm = damp(car.rpm, rpmTarget, CAR.revRate, dt);
  car.wheelSpin = damp(car.wheelSpin, spinning ? 1 : 0, CAR.spinRate, dt);

  const movingSpeed = Math.abs(car.forwardSpeed);
  const visualLock = lerp(CAR.maxSteerAngle, CAR.highSpeedWheelAngle, smoothstep(CAR.wheelSpeedLow, CAR.wheelSpeedHigh, movingSpeed));
  const steerWheel = steerCurve * visualLock;
  const slideBias = smoothstep(CAR.wheelSlideSlipLow, CAR.wheelSlideSlipHigh, Math.abs(car.slip)) * (1 - traction);
  const driftWheel = clamp(car.slip * CAR.wheelDriftSlipShare + steerCurve * CAR.maxSteerAngle * CAR.wheelDriftSteerShare, -CAR.maxSteerAngle, CAR.maxSteerAngle);
  const wheelTarget = lerp(steerWheel, driftWheel, slideBias);
  car.wheelAngle = damp(car.wheelAngle, wheelTarget, CAR.wheelVisualRate, dt);
}
