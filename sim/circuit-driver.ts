import { CAR, IDLE_INPUT, type CarInput, type CarState } from './car.ts';
import { wrapAngle } from './math.ts';
import { DRIFT_BEND, sampleAt, type Track } from './track.ts';

export const DRIVER = {
  lookSeconds: 0.85,
  lookMinMetres: 12,
  corneringAccel: 13.8,
  brakingAccel: 9,
  scanMetres: 220,
  scanStep: 5,
  pressShare: 0.12,
  pressGap: 0.18,
  releaseGap: 0.12,
  maxYawRate: 1.6,
  minSpeed: 6,
  brakeMargin: 2.5,
  aimWander: 3,
  aimSeconds: 0.5,
  driftAccel: 39,
  tapWindowMetres: 12,
  settledSlip: 0.08,
  straightenAngle: 0.5,
  driftMinSpeed: 24,
  driftRestSeconds: 3,
} as const;

export interface DriverHabits {
  readonly reactionSeconds: number;
  readonly pace: number;
  readonly drifts: boolean;
  readonly tapSeconds: number;
  readonly tapPastMetres: number;
  readonly random: () => number;
}

interface DriftBend {
  readonly start: number;
  readonly side: number;
  readonly exit: number;
}

export function createKeyboardDriver(track: Track, habits: DriverHabits): (car: CarState, dt: number) => CarInput {
  const delayed: number[] = [];
  let seconds = 0, wander = 0, wanderDue = 0, steer = 0, tapUntil = -1, tapped = -DRIVER.driftRestSeconds;
  const bendAt = (car: CarState, metres: number): number => sampleAt(track, car.trackIndex + Math.round(metres / track.spacing)).curvature;

  function wantedYaw(car: CarState): number {
    const reach = Math.max(DRIVER.lookMinMetres, car.speed * DRIVER.lookSeconds);
    const aim = sampleAt(track, car.trackIndex + Math.round(reach / track.spacing));
    const path = car.speed > DRIVER.minSpeed ? Math.atan2(car.vx, car.vz) : car.yaw;
    const bearing = Math.atan2(aim.x + aim.nx * wander - car.x, aim.z + aim.nz * wander - car.z) - path;
    return 2 * car.speed * Math.sin(bearing) / reach;
  }

  function pressSteer(car: CarState, wanted: number): number {
    const limit = Math.min(DRIVER.maxYawRate, DRIVER.corneringAccel / Math.max(car.speed, DRIVER.minSpeed));
    const short = (wanted - car.yawRate) / limit;
    if (steer !== 0) return short * steer < -DRIVER.releaseGap ? 0 : steer;
    const turning = Math.abs(wanted) > DRIVER.pressShare * limit && short * Math.sign(wanted) > DRIVER.pressGap;
    return turning ? Math.sign(wanted) : 0;
  }

  function driftBends(): DriftBend[] {
    const count = track.samples.length;
    const tight = (index: number): boolean => Math.abs(sampleAt(track, index).curvature) > 1 / DRIFT_BEND.radius;
    const found: DriftBend[] = [];
    for (let i = 0; i < count; i++) {
      if (!tight(i) || tight(i - 1)) continue;
      let length = 1;
      while (tight(i + length)) length++;
      const exit = sampleAt(track, i + length + Math.round(DRIFT_BEND.exitMetres / track.spacing));
      found.push({ start: i, side: Math.sign(sampleAt(track, i).curvature), exit: Math.atan2(exit.tx, exit.tz) });
    }
    return found;
  }

  const bends = driftBends();
  let held: DriftBend | null = null, catching = false;

  return (car, dt) => {
    if (seconds >= wanderDue) {
      wander = (habits.random() - 0.5) * DRIVER.aimWander;
      wanderDue += DRIVER.aimSeconds;
    }
    delayed.push(wantedYaw(car));
    const seen = delayed.length > habits.reactionSeconds / dt ? delayed.shift() ?? 0 : 0;
    let target = Number.POSITIVE_INFINITY;
    for (let metres = 0; metres < DRIVER.scanMetres; metres += DRIVER.scanStep) {
      const curvature = Math.abs(bendAt(car, metres));
      const accel = habits.drifts && curvature > 1 / DRIFT_BEND.radius ? DRIVER.driftAccel : DRIVER.corneringAccel;
      const room = Math.max(0, metres - car.speed * habits.reactionSeconds);
      target = Math.min(target, Math.sqrt(accel * habits.pace / Math.max(curvature, CAR.nearZero) + 2 * DRIVER.brakingAccel * room));
    }
    let waiting = false;
    if (habits.drifts && held === null && car.speed > DRIVER.driftMinSpeed && seconds - tapped > DRIVER.driftRestSeconds) {
      const near = bends.find((bend) => {
        const past = (car.trackIndex - bend.start) * track.spacing;
        return past >= -car.speed * DRIVER.lookSeconds && past < habits.tapPastMetres + DRIVER.tapWindowMetres;
      });
      waiting = near !== undefined && (car.trackIndex - near.start) * track.spacing < habits.tapPastMetres;
      if (near && !waiting) {
        held = near;
        tapped = seconds;
        tapUntil = seconds + habits.tapSeconds;
      }
    }
    if (held && wrapAngle(held.exit - Math.atan2(car.vx, car.vz)) * held.side < DRIVER.straightenAngle) {
      held = null;
      catching = true;
    }
    if (Math.abs(car.slip) < DRIVER.settledSlip) catching = false;
    steer = held ? held.side : waiting || catching ? 0 : pressSteer(car, seen);
    const throttle = car.speed < target || held ? 1 : 0;
    const input: CarInput = {
      ...IDLE_INPUT, steer, throttle,
      brake: throttle === 0 && car.speed > target + DRIVER.brakeMargin ? 1 : 0,
      handbrake: seconds < tapUntil,
    };
    seconds += dt;
    return input;
  };
}
