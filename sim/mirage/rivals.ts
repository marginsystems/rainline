import type { CarState } from '../car.ts';
import { strikeCar } from '../coastline/drive.ts';
import { clamp, damp, mod } from '../math.ts';
import { launch, type Relief } from '../relief.ts';
import { frameAlong, sampleAt, type Track, type TrackFrame } from '../track.ts';
import { ramTraffic, vehicleBox, type Traffic } from '../traffic.ts';
import { exchangeMomentum, obbOverlap } from '../world/vehicle-contact.ts';
import { COURSE_RELIEF, STATION } from './course.ts';
import { planRaceLine, RACE_LINE } from './race-line.ts';

export const RIVALS = {
  grid: [
    { ahead: 25, lateral: -2.6, wish: 24, bias: -1.6, jump: -4.4 },
    { ahead: 17, lateral: -6.1, wish: 9, bias: 1.6, jump: 4.4 },
    { ahead: 9, lateral: -3.4, wish: -6, bias: 0.1, jump: -4 },
  ],
  halfWidth: 0.96,
  halfLength: 2.24,
  mass: 1450,
  accel: 12,
  accelTop: 104,
  brake: 17,
  leash: { ahead: 260, behind: 240, slowest: 0.8, fastest: 1.34 },
  form: { start: 0.92, rate: 0.3, range: [0.72, 1.2], fromSpeed: 18 },
  topSpeed: 62,
  catchUp: 13,
  aimSeconds: 0.1,
  aimReach: 7,
  aimStep: 0.5,
  bridgeReach: 5.4,
  aheadSeconds: 2.4,
  aheadMetres: 14,
  yieldSeconds: 1.5,
  besideGap: 1.6,
  besideSeconds: 0.45,
  besideRoom: 2.15,
  wallRoom: 0.1,
  railOffset: 8.8,
  wantedCost: 0.12,
  changeCost: 0.1,
  moveCost: 0.05,
  dangerCost: 9,
  dangerNear: 1.4,
  followWidth: 0.2,
  followBrakeShare: 0.8,
  sideRoom: 0.75,
  aimPull: 1.7,
  swervePerSpeed: 0.17,
  swerveMax: 7.5,
  swerveRate: 6.5,
  staggerRate: 1.3,
  followGap: 7,
  slideYaw: 0.0045,
  slideMax: 0.14,
  spinSpring: 34,
  spinDamping: 7.5,
  spinPerPush: 0.32,
  spinMax: 2.4,
  staggerBase: 0.35,
  staggerPerPush: 0.09,
  staggerMax: 1.4,
  gravity: 9.81,
  fallScale: 1.65,
  liftOff: 0.02,
  pitchRate: 11,
  leanPerPull: 0.0032,
  leanRate: 7,
  settleRate: 9,
  touchHeight: 1.25,
  hitCap: 11.5,
  scrapeFrom: 0.4,
  ramMass: 3.4,
  halfHeight: 0.64,
  rubApart: 1.96,
  leastClosing: 0.5,
  lineSeconds: 0.5,
  paceSeconds: 0.2,
  staggerGain: 0.4,
  brakeLampFrom: 2.5,
  wallBounce: 0.2,
  leastStep: 0.0001,
  noseSpeed: 12,
  airNose: 0.7,
  airPitchShare: 0.3,
  pitchReach: 1.2,
  pitchMax: 0.6,
  yawSpeed: 8,
  leanMax: 0.06,
  ramPush: 8,
  ramTurn: 2,
  touchLengths: 3,
} as const;

export interface Rival {
  readonly seat: number;
  distance: number;
  lateral: number;
  speed: number;
  cruise: number;
  latVel: number;
  aim: number;
  yaw: number;
  spin: number;
  spinRate: number;
  height: number;
  climb: number;
  fall: number;
  airborne: boolean;
  pitch: number;
  roll: number;
  braking: boolean;
  stagger: number;
  readonly direction: 1;
}

export interface Rider {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
}

export interface Bump {
  readonly rival: Rival;
  readonly closing: number;
}

interface Obstacle {
  readonly keen: boolean;
  readonly gap: number;
  readonly lateral: number;
  readonly speed: number;
  readonly halfWidth: number;
  readonly halfLength: number;
}

const onBridge = (station: number): boolean => station > RACE_LINE.bridgeFrom && station < RACE_LINE.bridgeTo;

export function placeOf(rivals: readonly Rival[], distance: number): number {
  return 1 + rivals.filter((rival) => rival.distance > distance).length;
}

export function createRivals(track: Track, relief: Relief = COURSE_RELIEF) {
  const line = planRaceLine(track), frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const heightAt = (distance: number, lateral: number): number => relief.height(mod(distance, track.length), lateral, 0);
  const seatOf = (rival: Rival): (typeof RIVALS.grid)[number] => RIVALS.grid[rival.seat] ?? RIVALS.grid[0];
  let aimDue = 0, form: number = RIVALS.form.start;
  const rivals: readonly Rival[] = RIVALS.grid.map((_, seat) => ({
    seat, distance: 0, lateral: 0, speed: 0, cruise: 0, latVel: 0, aim: 0, yaw: 0, spin: 0, spinRate: 0, height: 0, climb: 0, fall: 0, airborne: false, pitch: 0, roll: 0, braking: false, stagger: 0, direction: 1,
  }));

  function reset(riderDistance: number, riderSpeed: number): void {
    aimDue = 0;
    form = RIVALS.form.start;
    for (const rival of rivals) {
      const seat = seatOf(rival), rolling = riderSpeed > 1;
      rival.distance = riderDistance + seat.ahead;
      rival.lateral = rival.aim = rolling && onBridge(mod(rival.distance, track.length)) ? seat.jump : seat.lateral;
      rival.speed = riderSpeed;
      rival.latVel = rival.yaw = rival.spin = rival.spinRate = rival.climb = rival.fall = rival.roll = rival.stagger = 0;
      rival.airborne = rival.braking = false;
      rival.height = Math.max(0, heightAt(rival.distance, rival.lateral));
      rival.pitch = -Math.atan(heightAt(rival.distance + 1, rival.lateral) - heightAt(rival.distance, rival.lateral));
    }
  }

  function obstacles(rival: Rival, rider: Rider, traffic: Traffic | null): Obstacle[] {
    const found: Obstacle[] = [], reach = RIVALS.aheadMetres + rival.speed * RIVALS.aheadSeconds * 2;
    const offer = (distance: number, lateral: number, speed: number, halfWidth: number, halfLength: number, keen = false): void => {
      const gap = distance - rival.distance;
      if (gap > (keen ? -reach : -halfLength - RIVALS.halfLength - RIVALS.besideGap) && gap < reach) found.push({ keen, gap, lateral, speed, halfWidth, halfLength });
    };
    offer(rider.distance, rider.lateral, rider.speed, RIVALS.halfWidth, RIVALS.halfLength, true);
    for (const other of rivals) if (other !== rival) offer(other.distance, other.lateral, other.speed, RIVALS.halfWidth, RIVALS.halfLength);
    for (const vehicle of traffic?.vehicles ?? []) {
      if (vehicle.hidden) continue;
      const box = vehicleBox(vehicle);
      offer(vehicle.distance, vehicle.lateral, vehicle.flying ? 0 : vehicle.pace * vehicle.direction, box.width / 2, box.length / 2);
    }
    return found;
  }

  function dangerAt(rival: Rival, lateral: number, ahead: readonly Obstacle[]): number {
    let danger = 0;
    for (const { keen, gap, lateral: at, speed, halfWidth, halfLength } of ahead) {
      const room = Math.abs(lateral - at) - halfWidth - RIVALS.halfWidth - RIVALS.sideRoom, behind = gap < 0;
      if (room >= 0 || (behind && !keen)) continue;
      const pace = Math.max(rival.speed, rival.cruise), closing = behind ? speed - rival.speed : pace - speed, within = behind ? RIVALS.yieldSeconds : RIVALS.aheadSeconds;
      const seconds = Math.max(0, Math.abs(gap) - halfLength - RIVALS.halfLength) / Math.max(closing, RIVALS.leastClosing);
      if (seconds < within) danger += (RIVALS.dangerNear - seconds / within) * Math.min(1, -room);
    }
    return danger;
  }

  function choose(rival: Rival, ahead: readonly Obstacle[]): void {
    const bridge = onBridge(mod(rival.distance + rival.speed, track.length)), seat = seatOf(rival);
    const wanted = bridge ? seat.jump : line.offsetAt(rival.distance + rival.speed * RIVALS.lineSeconds) + seat.bias;
    const reach = bridge ? RIVALS.bridgeReach : RIVALS.aimReach;
    let best = clamp(wanted, -reach, reach), least = Number.POSITIVE_INFINITY;
    for (let aim = -reach - RIVALS.aimStep; aim <= reach; aim += RIVALS.aimStep) {
      const lateral = aim < -reach ? clamp(wanted, -reach, reach) : aim;
      const cost = Math.abs(lateral - wanted) * RIVALS.wantedCost + Math.abs(lateral - rival.aim) * RIVALS.changeCost + Math.abs(lateral - rival.lateral) * RIVALS.moveCost + dangerAt(rival, lateral, ahead) * RIVALS.dangerCost;
      if (cost < least) { least = cost; best = lateral; }
    }
    rival.aim = best;
  }

  function clearOf(rival: Rival, beside: readonly Obstacle[]): number {
    let low = Number.NEGATIVE_INFINITY, high = Number.POSITIVE_INFINITY;
    for (const { gap, lateral, speed, halfWidth, halfLength } of beside) {
      const closing = Math.max(0, gap > 0 ? rival.speed - speed : speed - rival.speed);
      if (Math.abs(gap) > halfLength + RIVALS.halfLength + RIVALS.besideGap + closing * RIVALS.besideSeconds) continue;
      const room = halfWidth + RIVALS.besideRoom - RIVALS.halfWidth, apart = rival.lateral - lateral;
      if (Math.abs(gap) > halfLength + RIVALS.halfLength && Math.abs(apart) < halfWidth + RIVALS.halfWidth) continue;
      if (apart > 0) low = Math.max(low, lateral + room);
      else high = Math.min(high, lateral - room);
    }
    return low > high ? (low + high) / 2 : clamp(rival.aim, low, high);
  }

  function drive(rival: Rival, rider: Rider, traffic: Traffic | null, thinking: boolean, dt: number): void {
    const ahead = obstacles(rival, rider, traffic), seat = seatOf(rival), { leash } = RIVALS, station = mod(rival.distance, track.length);
    if (thinking) choose(rival, ahead);
    const lead = rival.distance - rider.distance - seat.wish, pull = clamp(1 - lead / (lead > 0 ? leash.ahead : leash.behind), leash.slowest, leash.fastest);
    let wanted = Math.min(Math.max(RIVALS.topSpeed, rider.speed + RIVALS.catchUp), line.speedAt(rival.distance + rival.speed * RIVALS.paceSeconds) * form * pull);
    if (station > RACE_LINE.rampFrom && station < STATION.rampTo) wanted = clamp(wanted, RACE_LINE.rampSpeed[0], Math.max(RACE_LINE.rampSpeed[1], rider.speed));
    rival.cruise = wanted;
    for (const { gap, lateral, speed, halfWidth, halfLength } of ahead) {
      if (gap < 0 || Math.abs(lateral - rival.lateral) > halfWidth + RIVALS.halfWidth + RIVALS.followWidth) continue;
      const room = Math.max(0, gap - halfLength - RIVALS.halfLength - RIVALS.followGap), pace = Math.max(0, speed);
      wanted = Math.min(wanted, Math.sqrt(pace * pace + 2 * RIVALS.brake * RIVALS.followBrakeShare * room));
    }
    const before = rival.speed;
    if (!rival.airborne) {
      const gain = RIVALS.accel * Math.max(0, 1 - (rival.speed / RIVALS.accelTop) ** 2) * (rival.stagger > 0 ? RIVALS.staggerGain : 1);
      rival.speed = wanted > rival.speed ? Math.min(wanted, rival.speed + gain * dt) : Math.max(wanted, rival.speed - RIVALS.brake * dt);
      const most = Math.min(RIVALS.swerveMax, rival.speed * RIVALS.swervePerSpeed);
      const across = clamp((clearOf(rival, ahead) - rival.lateral) * RIVALS.aimPull, -most, most);
      rival.latVel = damp(rival.latVel, across, rival.stagger > 0 ? RIVALS.staggerRate : RIVALS.swerveRate, dt);
    }
    rival.braking = rival.speed < before - RIVALS.brakeLampFrom * dt;
    rival.stagger = Math.max(0, rival.stagger - dt);
    rival.distance += rival.speed * dt;
    rival.lateral += rival.latVel * dt;
    const limit = (onBridge(station) ? RIVALS.railOffset : track.wallOffset) - RIVALS.halfWidth - RIVALS.wallRoom;
    if (Math.abs(rival.lateral) > limit) {
      rival.lateral = Math.sign(rival.lateral) * limit;
      rival.latVel *= -RIVALS.wallBounce;
    }
  }

  function ride(rival: Rival, dt: number): void {
    const from = rival.height, ground = heightAt(rival.distance, rival.lateral);
    if (!rival.airborne) {
      const coasting = from + rival.climb * dt - RIVALS.gravity * RIVALS.fallScale * dt * dt / 2;
      if (ground < coasting - RIVALS.liftOff) {
        const flight = launch(relief, mod(rival.distance, track.length), rival.speed, from, rival.climb, RIVALS.gravity);
        rival.airborne = true;
        rival.climb = flight?.climb ?? rival.climb;
        rival.fall = RIVALS.gravity * (flight?.gravityScale ?? RIVALS.fallScale);
      } else {
        rival.climb = (ground - from) / Math.max(dt, RIVALS.leastStep);
        rival.height = ground;
      }
    }
    if (rival.airborne) {
      rival.climb -= rival.fall * dt;
      rival.height += rival.climb * dt;
      if (rival.height <= ground) {
        rival.height = ground;
        rival.airborne = false;
        rival.climb = 0;
      }
    }
    const nose = -Math.atan2(rival.climb, Math.max(rival.speed, RIVALS.noseSpeed));
    rival.pitch = damp(rival.pitch, rival.airborne ? nose * RIVALS.airNose : -Math.atan((heightAt(rival.distance + RIVALS.pitchReach, rival.lateral) - heightAt(rival.distance - RIVALS.pitchReach, rival.lateral)) / (RIVALS.pitchReach * 2)), rival.airborne ? RIVALS.pitchRate * RIVALS.airPitchShare : RIVALS.pitchRate, dt);
    if (!Number.isFinite(rival.pitch) || Math.abs(rival.pitch) > RIVALS.pitchMax) rival.pitch = nose;
    const curvature = sampleAt(track, Math.round(rival.distance / track.spacing)).curvature, pull = curvature * rival.speed * rival.speed;
    rival.spinRate += (-rival.spin * RIVALS.spinSpring - rival.spinRate * RIVALS.spinDamping) * dt;
    rival.spin += rival.spinRate * dt;
    rival.yaw = Math.atan2(rival.latVel, Math.max(rival.speed, RIVALS.yawSpeed)) + clamp(pull * RIVALS.slideYaw, -RIVALS.slideMax, RIVALS.slideMax) + rival.spin;
    rival.roll = damp(rival.roll, clamp(-pull * RIVALS.leanPerPull, -RIVALS.leanMax, RIVALS.leanMax), RIVALS.leanRate, dt);
  }

  function shake(rival: Rival, push: number, turn: number): void {
    rival.stagger = Math.min(RIVALS.staggerMax, Math.max(rival.stagger, RIVALS.staggerBase + push * RIVALS.staggerPerPush));
    rival.spinRate = clamp(rival.spinRate + turn, -RIVALS.spinMax, RIVALS.spinMax);
  }

  function ram(rival: Rival, traffic: Traffic, dt: number): void {
    if (rival.airborne) return;
    frameAlong(track, rival.distance, frame);
    const body = {
      distance: rival.distance, lateral: rival.lateral, tx: frame.tx, tz: frame.tz, mass: RIVALS.ramMass, halfWidth: RIVALS.halfWidth, halfLength: RIVALS.halfLength, halfHeight: RIVALS.halfHeight, yawOffset: rival.yaw, speedFloor: true,
      vx: frame.tx * rival.speed + frame.nx * rival.latVel, vz: frame.tz * rival.speed + frame.nz * rival.latVel,
    };
    const hit = ramTraffic(traffic, body, false, dt);
    if (!hit) return;
    rival.speed = Math.max(0, body.vx * frame.tx + body.vz * frame.tz);
    rival.latVel = body.vx * frame.nx + body.vz * frame.nz;
    rival.distance += hit.pushX * frame.tx + hit.pushZ * frame.tz;
    rival.lateral += hit.pushX * frame.nx + hit.pushZ * frame.nz;
    shake(rival, Math.min(hit.impact, RIVALS.ramPush), hit.yawKick * RIVALS.ramTurn);
  }

  function rub(): void {
    for (const [i, a] of rivals.entries()) {
      for (const b of rivals.slice(i + 1)) {
        const across = a.lateral - b.lateral, over = RIVALS.rubApart - Math.abs(across);
        if (over <= 0 || Math.abs(a.distance - b.distance) > RIVALS.halfLength * 2 || Math.abs(a.height - b.height) > RIVALS.touchHeight) continue;
        const side = Math.sign(across) || 1;
        a.lateral += side * over / 2;
        b.lateral -= side * over / 2;
        const closing = Math.max(0, (b.latVel - a.latVel) * side);
        a.latVel += side * closing / 2;
        b.latVel -= side * closing / 2;
      }
    }
  }

  function step(rider: Rider, traffic: Traffic | null, dt: number): void {
    aimDue -= dt;
    const thinking = aimDue <= 0;
    if (thinking) aimDue += RIVALS.aimSeconds;
    if (rider.speed > RIVALS.form.fromSpeed) form = damp(form, clamp(rider.speed / line.speedAt(rider.distance), ...RIVALS.form.range), RIVALS.form.rate, dt);
    for (const rival of rivals) {
      drive(rival, rider, traffic, thinking, dt);
      ride(rival, dt);
      if (traffic) ram(rival, traffic, dt);
    }
    rub();
  }

  function bump(car: CarState, height: number): Bump | null {
    let worst: Bump | null = null;
    for (const rival of rivals) {
      if (Math.abs(rival.distance - car.distance) > RIVALS.halfLength * RIVALS.touchLengths || Math.abs(rival.height - height) > RIVALS.touchHeight) continue;
      frameAlong(track, rival.distance, frame);
      const body = {
        x: frame.x + frame.nx * rival.lateral, z: frame.z + frame.nz * rival.lateral,
        vx: frame.tx * rival.speed + frame.nx * rival.latVel, vz: frame.tz * rival.speed + frame.nz * rival.latVel,
      };
      const facing = Math.atan2(frame.tx, frame.tz) + rival.yaw;
      const hit = obbOverlap(car.x, car.z, car.yaw, RIVALS.halfWidth, RIVALS.halfLength, body.x, body.z, facing, RIVALS.halfWidth, RIVALS.halfLength);
      if (!hit) continue;
      const { x, z } = body, closing = exchangeMomentum(car, body, RIVALS.mass, RIVALS.mass, hit);
      rival.distance += (body.x - x) * frame.tx + (body.z - z) * frame.tz;
      rival.lateral += (body.x - x) * frame.nx + (body.z - z) * frame.nz;
      rival.speed = Math.max(0, body.vx * frame.tx + body.vz * frame.tz);
      rival.latVel = body.vx * frame.nx + body.vz * frame.nz;
      const lever = car.distance - rival.distance, sideways = -(hit.nx * frame.nx + hit.nz * frame.nz);
      if (closing > RIVALS.scrapeFrom) shake(rival, closing, sideways * Math.sign(lever || 1) * closing * RIVALS.spinPerPush);
      strikeCar(car, Math.min(closing, RIVALS.hitCap), -hit.nx, -hit.nz);
      if (!worst || closing > worst.closing) worst = { rival, closing };
    }
    return worst;
  }

  return { rivals, line, reset, step, bump };
}

export type Rivals = ReturnType<typeof createRivals>;
