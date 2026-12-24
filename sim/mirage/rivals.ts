import { clamp, damp, lerp, mod, smoothstep, wrapAngle } from '../math.ts';
import { gradeOf, launch, type Relief } from '../relief.ts';
import { frameAlong, sampleAt, type Track } from '../track.ts';
import { vehicleBox, type Traffic } from '../traffic.ts';
import { keepInside, type Corridor, type RoadBody } from '../world/car-contact.ts';
import { carHull, reachAlong, type CarHull } from '../world/car-hull.ts';
import type { Lift } from '../world/car-landing.ts';
import { COURSE_RELIEF, STATION } from './course.ts';
import { paradeSpeed } from './race-end.ts';
import { planRaceLine, RACE_LINE } from './race-line.ts';
import { freshHarm, mendHarm, slowdown, type Harm } from './rival-harm.ts';
import { gatherUp, letGo, offTheRail, slideOn, type Graze, type Loose } from './rival-loose.ts';
import { blankFrame, corridorAt, headingAt, nearTurn, spotOf } from './road-place.ts';

export const RIVALS = {
  grid: [
    { ahead: 25, lateral: -2.6, wish: 24, bias: -1.6, jump: -4.4 },
    { ahead: 17, lateral: -6.1, wish: 9, bias: 1.6, jump: 4.4 },
    { ahead: 9, lateral: -3.4, wish: -6, bias: 0.1, jump: -4 },
  ],
  halfWidth: 1.109,
  halfLength: 2.25,
  mass: 1450,
  spinInertia: 1.76,
  ramMass: 3400,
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
  besideRoom: 2.42,
  wallRoom: 0.02,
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
  hitCap: 11.5,
  scrapeFrom: 0.4,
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
  crooked: [0.14, 0.3],
  jumpMetres: 3,
  looseLean: 0.05,
  looseLeanPer: 0.0045,
  rejoinStagger: 0.7,
  ledge: 0.9,
  ledgeBounce: 0.12,
  lostBelow: -9,
  returnBehind: 150,
  returnApart: 26,
  returnTries: 40,
  returnGain: 60,
  lostBehind: 520,
  followBehind: 330,
  returnSpeed: 34,
  returnClear: 60,
  retired: { seconds: 6, lane: -4.3, spread: 0.4, wantedCost: 0.2, sideways: 3, nearest: 55, apart: 45, leash: 150, slowest: 0.74, fastest: 1.2, returnBehind: 440 },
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
  halfWidth: number;
  halfLength: number;
  loose: Loose | null;
  bank: number;
  sunk: boolean;
  returns: number;
  retired: number;
  readonly harm: Harm;
  readonly body: RivalBody;
  readonly direction: 1;
}

export interface RivalBody extends RoadBody {
  low: number;
  corridor: Corridor | null;
}

export interface Rider {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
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

export function roomOf(hull: CarHull, yaw: number): Pick<Rival, 'halfWidth' | 'halfLength'> {
  const { halfWidth, halfLength, crooked: [from, to] } = RIVALS, share = smoothstep(from, to, Math.abs(yaw));
  if (share === 0) return { halfWidth, halfLength };
  return {
    halfWidth: lerp(halfWidth, Math.max(reachAlong(hull, yaw, 1, 0), reachAlong(hull, yaw, -1, 0)), share),
    halfLength: lerp(halfLength, Math.max(reachAlong(hull, yaw, 0, 1), reachAlong(hull, yaw, 0, -1)), share),
  };
}

export function createRivals(track: Track, relief: Relief = COURSE_RELIEF, models: readonly string[] = []) {
  const line = planRaceLine(track), frame = blankFrame();
  const heightAt = (distance: number, lateral: number): number => relief.height(mod(distance, track.length), lateral, 0);
  const slopeAt = (distance: number, lateral: number): number => gradeOf(heightAt(distance - RIVALS.pitchReach, lateral), heightAt(distance, lateral), heightAt(distance + RIVALS.pitchReach, lateral), RIVALS.pitchReach);
  const seatOf = (rival: Rival): (typeof RIVALS.grid)[number] => RIVALS.grid[rival.seat] ?? RIVALS.grid[0];
  const grazes: (Graze & { readonly rival: Rival })[] = [];
  const around = (gap: number): number => gap - Math.round(gap / track.length) * track.length;
  let aimDue = 0, form: number = RIVALS.form.start, goal = Number.POSITIVE_INFINITY;
  const rivals: readonly Rival[] = RIVALS.grid.map((_, seat) => ({
    seat, distance: 0, lateral: 0, speed: 0, cruise: 0, latVel: 0, aim: 0, yaw: 0, spin: 0, spinRate: 0, height: 0, climb: 0, fall: 0, airborne: false, pitch: 0, roll: 0, braking: false, stagger: 0, direction: 1,
    halfWidth: RIVALS.halfWidth, halfLength: RIVALS.halfLength, loose: null, bank: 0, sunk: false, returns: 0, retired: 0, harm: freshHarm(),
    body: { hull: carHull(models[seat] ?? ''), mass: RIVALS.mass, inertia: RIVALS.mass * RIVALS.spinInertia, heft: RIVALS.ramMass, low: 0, corridor: null, from: { x: 0, z: 0, yaw: 0 }, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, turn: 0 },
  }));

  function stand(rival: Rival): void {
    const { body } = rival;
    rival.height = Math.max(0, heightAt(rival.distance, rival.lateral));
    rival.climb = rival.fall = 0;
    rival.airborne = false;
    frameAlong(track, rival.distance, frame);
    body.x = body.from.x = frame.x + frame.nx * rival.lateral;
    body.z = body.from.z = frame.z + frame.nz * rival.lateral;
    body.yaw = body.from.yaw = headingAt(frame) + rival.yaw;
    body.vx = frame.tx * rival.speed + frame.nx * rival.latVel;
    body.vz = frame.tz * rival.speed + frame.nz * rival.latVel;
    body.turn = 0;
    body.low = rival.height;
    body.corridor = corridorAt(track, relief, rival.distance, frame, 0, true);
  }

  function reset(riderDistance: number, riderSpeed: number): void {
    aimDue = 0;
    form = RIVALS.form.start;
    goal = Number.POSITIVE_INFINITY;
    for (const rival of rivals) {
      const seat = seatOf(rival), rolling = riderSpeed > 1;
      rival.distance = riderDistance + seat.ahead;
      rival.lateral = rival.aim = rolling && onBridge(mod(rival.distance, track.length)) ? seat.jump : seat.lateral;
      rival.speed = riderSpeed;
      rival.latVel = rival.yaw = rival.spin = rival.spinRate = rival.roll = rival.stagger = 0;
      rival.braking = false;
      rival.pitch = -Math.atan(slopeAt(rival.distance, rival.lateral));
      rival.halfWidth = RIVALS.halfWidth;
      rival.halfLength = RIVALS.halfLength;
      rival.loose = null;
      rival.sunk = false;
      rival.bank = rival.retired = 0;
      rival.returns += 1;
      mendHarm(rival.harm);
      stand(rival);
    }
  }

  function obstacles(rival: Rival, rider: Rider, traffic: Traffic | null): Obstacle[] {
    const found: Obstacle[] = [], reach = RIVALS.aheadMetres + rival.speed * RIVALS.aheadSeconds * 2;
    const offer = (distance: number, lateral: number, speed: number, halfWidth: number, halfLength: number, keen = false): void => {
      const gap = around(distance - rival.distance);
      if (gap > (keen ? -reach : -halfLength - RIVALS.halfLength - RIVALS.besideGap) && gap < reach) found.push({ keen, gap, lateral, speed, halfWidth, halfLength });
    };
    offer(rider.distance, rider.lateral, rider.speed, RIVALS.halfWidth, RIVALS.halfLength, true);
    for (const other of rivals) if (other !== rival) offer(other.distance, other.lateral, other.speed, other.halfWidth, other.halfLength);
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
    const bridge = onBridge(mod(rival.distance + rival.speed, track.length)), seat = seatOf(rival), { retired } = RIVALS, resting = smoothstep(0, 1, rival.retired), wantedCost = lerp(RIVALS.wantedCost, retired.wantedCost, resting);
    const wanted = bridge ? seat.jump : lerp(line.offsetAt(rival.distance + rival.speed * RIVALS.lineSeconds) + seat.bias, retired.lane + seat.bias * retired.spread, resting);
    const reach = bridge ? RIVALS.bridgeReach : RIVALS.aimReach;
    let best = clamp(wanted, -reach, reach), least = Number.POSITIVE_INFINITY;
    for (let aim = -reach - RIVALS.aimStep; aim <= reach; aim += RIVALS.aimStep) {
      const lateral = aim < -reach ? clamp(wanted, -reach, reach) : aim;
      const cost = Math.abs(lateral - wanted) * wantedCost + Math.abs(lateral - rival.aim) * RIVALS.changeCost + Math.abs(lateral - rival.lateral) * RIVALS.moveCost + dangerAt(rival, lateral, ahead) * RIVALS.dangerCost;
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

  function leashOf(rival: Rival, rider: Rider): number {
    const { leash } = RIVALS, lead = rival.distance - rider.distance - seatOf(rival).wish;
    return goal < Number.POSITIVE_INFINITY ? 1 : clamp(1 - lead / (lead > 0 ? leash.ahead : leash.behind), leash.slowest, leash.fastest);
  }

  function parade(rival: Rival, rider: Rider): number {
    const { nearest, apart, leash, slowest, fastest } = RIVALS.retired, lead = around(rival.distance - rider.distance), side = lead < 0 ? -1 : 1;
    const nearer = rivals.filter((other) => around(other.distance - rider.distance) * side > 0 && Math.abs(around(other.distance - rider.distance)) < Math.abs(lead)).length;
    return paradeSpeed(mod(rival.distance, track.length)) * clamp(1 - (lead - side * (nearest + nearer * apart)) / leash, slowest, fastest);
  }

  function drive(rival: Rival, rider: Rider, traffic: Traffic | null, thinking: boolean, dt: number): void {
    const ahead = obstacles(rival, rider, traffic), station = mod(rival.distance, track.length);
    if (thinking) choose(rival, ahead);
    let wanted = Math.min(Math.max(RIVALS.topSpeed, rider.speed + RIVALS.catchUp), line.speedAt(rival.distance + rival.speed * RIVALS.paceSeconds) * form * leashOf(rival, rider)) * slowdown(rival.harm);
    if (rival.distance >= goal) rival.retired = Math.min(1, rival.retired + dt / RIVALS.retired.seconds);
    if (rival.retired > 0) wanted = lerp(wanted, Math.min(wanted, parade(rival, rider)), smoothstep(0, 1, rival.retired));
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
      const most = lerp(Math.min(RIVALS.swerveMax, rival.speed * RIVALS.swervePerSpeed), RIVALS.retired.sideways, rival.retired);
      const across = clamp((clearOf(rival, ahead) - rival.lateral) * RIVALS.aimPull, -most, most);
      rival.latVel = damp(rival.latVel, across, rival.stagger > 0 ? RIVALS.staggerRate : RIVALS.swerveRate, dt);
    }
    rival.braking = rival.speed < before - RIVALS.brakeLampFrom * dt;
    rival.stagger = Math.max(0, rival.stagger - dt);
    rival.distance += rival.speed * dt;
    rival.lateral += rival.latVel * dt;
  }

  const bendAt = (rival: Rival): number => sampleAt(track, Math.round(rival.distance / track.spacing)).curvature;
  const steadyYaw = (rival: Rival): number => Math.atan2(rival.latVel, Math.max(rival.speed, RIVALS.yawSpeed)) + clamp(bendAt(rival) * rival.speed * rival.speed * RIVALS.slideYaw, -RIVALS.slideMax, RIVALS.slideMax);

  function hitTheLedge(rival: Rival): void {
    const { body } = rival;
    frameAlong(track, rival.distance, frame);
    const along = (body.vx * frame.tx + body.vz * frame.tz) * (1 + RIVALS.ledgeBounce);
    rival.loose ??= letGo(1, false);
    rival.sunk = true;
    body.vx -= frame.tx * along;
    body.vz -= frame.tz * along;
  }

  function ride(rival: Rival, dt: number): void {
    const from = rival.height, ground = heightAt(rival.distance, rival.lateral);
    if (!rival.airborne) {
      const coasting = from + rival.climb * dt - RIVALS.gravity * RIVALS.fallScale * dt * dt / 2;
      if (ground < coasting - RIVALS.liftOff) {
        const flight = rival.loose ? null : launch(relief, mod(rival.distance, track.length), rival.speed, from, rival.climb, RIVALS.gravity);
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
      if (!rival.sunk && ground > 0 && ground - rival.height > RIVALS.ledge) hitTheLedge(rival);
      if (!rival.sunk && rival.height <= ground) {
        rival.height = ground;
        rival.airborne = false;
        rival.climb = 0;
      }
    }
    const nose = -Math.atan2(rival.climb, Math.max(rival.speed, RIVALS.noseSpeed)), slope = slopeAt(rival.distance, rival.lateral), facing = rival.loose ? Math.cos(rival.yaw) : 1;
    rival.pitch = damp(rival.pitch, rival.airborne ? nose * RIVALS.airNose * facing : -Math.atan(slope * facing), rival.airborne ? RIVALS.pitchRate * RIVALS.airPitchShare : RIVALS.pitchRate, dt);
    rival.bank = damp(rival.bank, rival.loose && !rival.airborne && Math.abs(slope) < 1 ? -Math.atan(slope * Math.sin(rival.yaw)) : 0, RIVALS.pitchRate, dt);
    if (!Number.isFinite(rival.pitch) || Math.abs(rival.pitch) > RIVALS.pitchMax) rival.pitch = nose;
    const pull = bendAt(rival) * rival.speed * rival.speed;
    if (rival.loose) {
      const { body } = rival, aside = body.vx * Math.cos(body.yaw) - body.vz * Math.sin(body.yaw);
      rival.roll = damp(rival.roll, clamp(aside * RIVALS.looseLeanPer, -RIVALS.looseLean, RIVALS.looseLean), RIVALS.leanRate, dt);
      return;
    }
    rival.spinRate += (-rival.spin * RIVALS.spinSpring - rival.spinRate * RIVALS.spinDamping) * dt;
    rival.spin += rival.spinRate * dt;
    rival.yaw = steadyYaw(rival) + rival.spin;
    rival.roll = damp(rival.roll, clamp(-pull * RIVALS.leanPerPull, -RIVALS.leanMax, RIVALS.leanMax), RIVALS.leanRate, dt);
  }

  function follow(rival: Rival, dt: number): void {
    const { body } = rival, outward = Math.abs(rival.latVel);
    frameAlong(track, rival.distance, frame);
    body.x = frame.x + frame.nx * rival.lateral;
    body.z = frame.z + frame.nz * rival.lateral;
    body.yaw = nearTurn(headingAt(frame) + rival.yaw, body.from.yaw);
    body.corridor = corridorAt(track, relief, rival.distance, frame, RIVALS.wallRoom, true);
    const { x, z } = body;
    if (keepInside(body)) {
      const side = Math.sign(rival.lateral) || 1;
      rival.lateral += (body.x - x) * frame.nx + (body.z - z) * frame.nz;
      if (rival.latVel * side > 0) {
        rival.latVel *= -RIVALS.wallBounce;
        rival.spin = wrapAngle(rival.yaw - steadyYaw(rival));
      }
      if (outward > RIVALS.scrapeFrom) grazes.push({ rival, x: body.x + frame.nx * side * rival.halfWidth, z: body.z + frame.nz * side * rival.halfWidth, nx: -frame.nx * side, nz: -frame.nz * side, force: outward, sliding: rival.speed });
    }
    const along = rival.speed * (1 - bendAt(rival) * rival.lateral);
    body.vx = frame.tx * along + frame.nx * rival.latVel;
    body.vz = frame.tz * along + frame.nz * rival.latVel;
    body.turn = (body.yaw - body.from.yaw) / dt;
  }

  function project(rival: Rival): void {
    const { body } = rival, { distance, lateral } = spotOf(track, body.x, body.z, rival.distance);
    frameAlong(track, distance, frame);
    rival.distance = distance;
    rival.lateral = lateral;
    rival.speed = body.vx * frame.tx + body.vz * frame.tz;
    rival.latVel = body.vx * frame.nx + body.vz * frame.nz;
    rival.yaw = wrapAngle(body.yaw - headingAt(frame));
    body.corridor = corridorAt(track, relief, distance, frame, RIVALS.wallRoom, true);
  }

  function tumble(rival: Rival, loose: Loose, dt: number): void {
    const { body } = rival, before = Math.hypot(body.vx, body.vz);
    let gathered = false;
    if (!rival.airborne) {
      if (loose.phase === 'slide') slideOn(body, loose, dt);
      else {
        const bridge = onBridge(mod(rival.distance, track.length)), reach = bridge ? RIVALS.bridgeReach : RIVALS.aimReach;
        frameAlong(track, rival.distance, frame);
        const lane = { tx: frame.tx, tz: frame.tz, lateral: rival.lateral, aim: clamp(rival.lateral, -reach, reach), cruise: RIVALS.topSpeed };
        gathered = gatherUp(body, loose, lane, dt);
      }
    }
    body.x += body.vx * dt;
    body.z += body.vz * dt;
    body.yaw += body.turn * dt;
    project(rival);
    const graze = offTheRail(body);
    if (graze) {
      grazes.push({ ...graze, rival });
      project(rival);
    }
    rival.braking = loose.phase === 'slide' && Math.hypot(body.vx, body.vz) < before - RIVALS.brakeLampFrom * dt;
    if (gathered) rejoin(rival);
  }

  function rejoin(rival: Rival): void {
    rival.loose = null;
    rival.aim = clamp(rival.lateral, -RIVALS.aimReach, RIVALS.aimReach);
    rival.stagger = RIVALS.rejoinStagger;
    rival.spin = wrapAngle(rival.yaw - steadyYaw(rival));
    rival.spinRate = rival.body.turn;
  }

  function freeSpot(rival: Rival, traffic: Traffic | null, wanted: number): number {
    const { returnApart: apart, returnClear: clear } = RIVALS;
    const free = (distance: number): boolean => {
      const station = mod(distance, track.length);
      return (station < STATION.rampFrom - clear * 2 || station > STATION.spanFrom + clear) && rivals.every((other) => other === rival || Math.abs(other.distance - distance) > apart) && !traffic?.vehicles.some((vehicle) => !vehicle.hidden && Math.abs(vehicle.distance - distance) < apart);
    };
    let distance = wanted;
    for (let tries = 0; tries < RIVALS.returnTries && !free(distance); tries++) distance -= apart / 2;
    return distance;
  }

  function comeBack(rival: Rival, rider: Rider, distance: number): void {
    rival.distance = distance;
    rival.lateral = rival.aim = onBridge(mod(distance, track.length)) ? seatOf(rival).jump : clamp(line.offsetAt(distance) + seatOf(rival).bias, -RIVALS.aimReach, RIVALS.aimReach);
    rival.speed = Math.max(RIVALS.returnSpeed, Math.min(rider.speed, line.speedAt(distance)));
    rival.latVel = rival.yaw = rival.spin = rival.spinRate = rival.roll = rival.pitch = rival.stagger = rival.bank = 0;
    rival.sunk = false;
    rival.loose = null;
    rival.returns += 1;
    stand(rival);
  }

  function step(rider: Rider, traffic: Traffic | null, dt: number): void {
    aimDue -= dt;
    grazes.length = 0;
    const thinking = aimDue <= 0;
    if (thinking) aimDue += RIVALS.aimSeconds;
    if (rider.speed > RIVALS.form.fromSpeed && goal === Number.POSITIVE_INFINITY) form = damp(form, clamp(rider.speed / line.speedAt(rider.distance), ...RIVALS.form.range), RIVALS.form.rate, dt);
    for (const rival of rivals) {
      const { body } = rival, { from } = body;
      frameAlong(track, rival.distance, frame);
      if (Math.hypot(frame.x + frame.nx * rival.lateral - body.x, frame.z + frame.nz * rival.lateral - body.z) > RIVALS.jumpMetres) stand(rival);
      from.x = body.x;
      from.z = body.z;
      from.yaw = body.yaw;
      if (rival.loose) tumble(rival, rival.loose, dt);
      else drive(rival, rider, traffic, thinking, dt);
      ride(rival, dt);
      if (!rival.loose) follow(rival, dt);
      body.low = rival.height;
      Object.assign(rival, roomOf(body.hull, rival.yaw));
      if (rival.airborne && rival.height < RIVALS.lostBelow) comeBack(rival, rider, freeSpot(rival, traffic, rider.distance - (goal < Number.POSITIVE_INFINITY ? RIVALS.retired.returnBehind : RIVALS.returnBehind)));
      else if (rider.distance - rival.distance > RIVALS.lostBehind && goal === Number.POSITIVE_INFINITY) {
        const distance = freeSpot(rival, traffic, rider.distance - RIVALS.followBehind);
        if (distance > rival.distance + RIVALS.returnGain) comeBack(rival, rider, distance);
      }
    }
  }

  function letLoose(rival: Rival, strength: number, byPlayer: boolean): Loose {
    const { loose } = rival;
    if (loose?.phase === 'slide') {
      loose.strength = Math.max(loose.strength, strength);
      loose.byPlayer ||= byPlayer;
      return loose;
    }
    const again = letGo(strength, byPlayer || loose !== null && loose.byPlayer && !loose.called);
    if (loose) Object.assign(again, { rear: loose.rear, front: loose.front, steer: loose.steer });
    rival.loose = again;
    return again;
  }

  function absorb(rival: Rival, start: Pick<RoadBody, 'vx' | 'vz' | 'turn'>, force: number): void {
    const { body } = rival, { distance, lateral } = spotOf(track, body.x, body.z, rival.distance), dx = body.vx - start.vx, dz = body.vz - start.vz;
    frameAlong(track, distance, frame);
    rival.distance = distance;
    rival.lateral = lateral;
    rival.speed = Math.max(0, rival.speed + dx * frame.tx + dz * frame.tz);
    rival.latVel += dx * frame.nx + dz * frame.nz;
    rival.yaw = wrapAngle(body.yaw - headingAt(frame));
    rival.spin = wrapAngle(rival.yaw - steadyYaw(rival));
    rival.spinRate = clamp(rival.spinRate + body.turn - start.turn, -RIVALS.spinMax, RIVALS.spinMax);
    if (force > RIVALS.scrapeFrom) rival.stagger = Math.min(RIVALS.staggerMax, Math.max(rival.stagger, RIVALS.staggerBase + force * RIVALS.staggerPerPush));
  }

  function lift(rival: Rival, { y, climb }: Lift): void {
    if (!rival.airborne) return;
    rival.height = rival.body.low = y;
    rival.climb = climb;
  }

  function retire(metres: number): void {
    goal = metres;
  }

  return { rivals, line, reset, step, retire, project, letLoose, absorb, lift, grazes };
}

export type Rivals = ReturnType<typeof createRivals>;
