import { clamp, damp, lerp, mod, smoothstep, wrapAngle } from '../math.ts';
import { gradeOf, launch, type Relief } from '../relief.ts';
import { frameAlong, sampleAt, type Track } from '../track.ts';
import { vehicleBox, type Traffic } from '../traffic.ts';
import { keepInside, type Corridor, type RoadBody } from '../world/car-contact.ts';
import { carHull, reachAlong, type CarHull } from '../world/car-hull.ts';
import type { Lift } from '../world/car-landing.ts';
import { COURSE_RELIEF, STATION } from './course.ts';
import { craftKindAt, createCraft, type Craft } from './craft.ts';
import { paradeSpeed } from './race-end.ts';
import { planRaceLine, RACE_LINE } from './race-line.ts';
import { freshHarm, mendHarm, slowdown, type Harm } from './rival-harm.ts';
import { gatherUp, letGo, offTheRail, slideOn, type Graze, type Loose } from './rival-loose.ts';
import {
  bridgeLane, channelCorridor, coastAt, craftHull, craftPace, createTimetable, easingAt, GATE, headsFor, isSplit, leash, linesUp, mainJoinShare, paceToMeet, plainLeash, restCraft, risingAt, RIVAL_WAY, riseOf, roomAhead, sail, setCraft, shakeAngle, shakeFrom, sightOf, skyLane, squeezed, waitingLane, widthAt,
  type Heading, type Lane, type Obstacle, type Placed, type Shake, type Timetable,
} from './rival-way.ts';
import { blankFrame, corridorAt, headingAt, nearTurn, spotOf } from './road-place.ts';
import { SKY, type WayName, type Ways } from './sky-way.ts';

export const RIVALS = {
  grid: [
    { ahead: 25, lateral: -2.6, wish: 24, bias: -1.6, jump: -4.4, fork: 'bridge' },
    { ahead: 17, lateral: -6.1, wish: 9, bias: 1.6, jump: 4.4, fork: 'sky' },
    { ahead: 9, lateral: -3.4, wish: -6, bias: 0.1, jump: -4, fork: 'player' },
  ],
  halfWidth: 1.109,
  halfLength: 2.25,
  mass: 1450,
  spinInertia: 1.76,
  ramMass: 3400,
  accel: 12,
  accelTop: 104,
  brake: 17,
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
  craftBeside: 1,
  craftSide: 1.6,
  craftStep: 1.5,
  craftInertia: 400,
  craftLoss: 0.2,
  slipped: 0.5,
  frontMost: 400,
  forkPull: 2.6,
  bendReach: 14,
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
  way: WayName;
  along: number;
  bound: WayName | null;
  heads: Heading | null;
  shift: number | null;
  ease: number;
  readonly shake: Shake;
  readonly craft: Craft;
  returns: number;
  retired: number;
  readonly harm: Harm;
  readonly body: RivalBody;
  readonly direction: 1;
}

export interface RivalBody extends RoadBody {
  inertia: number;
  low: number;
  corridor: Corridor | null;
}

export interface Rider {
  readonly distance: number;
  readonly lateral: number;
  readonly speed: number;
  readonly way?: WayName | undefined;
}

interface Leader extends Placed {
  readonly distance: number;
  readonly speed: number;
  readonly pace: number;
  readonly aloft: boolean;
}

const shiftOf = (seen: { readonly lateral: number } | null, lateral: number): number | null => seen && seen.lateral - lateral;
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

export function createRivals(track: Track, relief: Relief = COURSE_RELIEF, models: readonly string[] = [], waysOf: () => Ways | null = () => null) {
  const line = planRaceLine(track), frame = blankFrame();
  const trackOf = (rival: Rival): Track => waysOf()?.[rival.way].track ?? track;
  const reliefOf = (rival: Rival): Relief => waysOf()?.[rival.way].track.relief ?? relief;
  const metresOf = (rival: Rival): number => (rival.way === 'sky' ? rival.along : rival.distance);
  const aloft = (rival: Rival): boolean => rival.way === 'sky' && craftKindAt(rival.along) !== 'car';
  const heightAt = (rival: Rival, metres: number, lateral: number): number => reliefOf(rival).height(mod(metres, trackOf(rival).length), lateral, 0);
  const slopeAt = (rival: Rival, metres = metresOf(rival)): number => gradeOf(heightAt(rival, metres - RIVALS.pitchReach, rival.lateral), heightAt(rival, metres, rival.lateral), heightAt(rival, metres + RIVALS.pitchReach, rival.lateral), RIVALS.pitchReach);
  const bankOf = (rival: Rival): number => Math.atan(reliefOf(rival).bank?.(mod(metresOf(rival), trackOf(rival).length), rival.lateral) ?? 0);
  const seatOf = (rival: Rival): (typeof RIVALS.grid)[number] => RIVALS.grid[rival.seat] ?? RIVALS.grid[0];
  const modelOf = (rival: Rival): string => models[rival.seat] ?? '';
  const grazes: (Graze & { readonly rival: Rival })[] = [];
  const around = (gap: number): number => gap - Math.round(gap / track.length) * track.length;
  const placed = ({ way, along, distance, lateral }: Rival): Placed => ({ way, metres: way === 'sky' ? along : mod(distance, track.length), lateral });
  let aimDue = 0, form: number = RIVALS.form.start, goal = Number.POSITIVE_INFINITY, table: { readonly ways: Ways; readonly times: Timetable } | null = null, front = 0, split = 0, rode = 0;
  const rivals: readonly Rival[] = RIVALS.grid.map((_, seat) => ({
    seat, distance: 0, lateral: 0, speed: 0, cruise: 0, latVel: 0, aim: 0, yaw: 0, spin: 0, spinRate: 0, height: 0, climb: 0, fall: 0, airborne: false, pitch: 0, roll: 0, braking: false, stagger: 0, direction: 1,
    halfWidth: RIVALS.halfWidth, halfLength: RIVALS.halfLength, loose: null, bank: 0, sunk: false, way: 'bridge', along: 0, bound: null, heads: null, shift: 0, ease: 1, shake: { strength: 0, seconds: 9 }, craft: createCraft(), returns: 0, retired: 0, harm: freshHarm(),
    body: { hull: carHull(models[seat] ?? ''), mass: RIVALS.mass, inertia: RIVALS.mass * RIVALS.spinInertia, heft: RIVALS.ramMass, low: 0, corridor: null, from: { x: 0, z: 0, yaw: 0 }, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, turn: 0 },
  }));

  const heading = ({ way, heads, bound }: Rival): boolean => way === 'sky' || ((heads === 'sky' || heads === 'player') && bound !== 'bridge');

  function runAhead(from: number): void {
    const furthest = (was: number, field: readonly Rival[]): number => {
      const now = field.reduce((most, { distance }) => Math.max(most, distance), from);
      return was - from > RIVALS.frontMost ? now : Math.max(was, now);
    };
    front = furthest(front, rivals);
    split = furthest(split, rivals.filter(heading));
    rode = from;
  }

  function timesOf(ways: Ways): Timetable {
    if (table?.ways !== ways) table = { ways, times: createTimetable(ways, line) };
    return table.times;
  }

  function put(rival: Rival, metres: number): void {
    const sky = rival.way === 'sky' ? waysOf()?.sky : null;
    if (sky) {
      const station = sky.toMain(metres);
      rival.along = metres;
      rival.distance = station + track.length * Math.round((rival.distance - station) / track.length);
      return;
    }
    rival.distance = metres;
    rival.along = mod(metres, track.length);
  }

  function align(rival: Rival): void {
    const sky = rival.way === 'sky' ? waysOf()?.sky : null;
    if (sky && Math.abs(around(rival.distance - sky.toMain(rival.along))) > RIVALS.slipped) rival.along = sky.fromMain(mod(rival.distance, track.length));
  }

  const roadCorridor = (rival: Rival, margin: number): Corridor => corridorAt(trackOf(rival), reliefOf(rival), metresOf(rival), frame, margin, true, rival.lateral);

  function fit(rival: Rival): void {
    const { body, craft } = rival, flown = aloft(rival);
    body.hull = flown ? craftHull(modelOf(rival), craft.parts) : carHull(modelOf(rival));
    body.inertia = RIVALS.mass * (flown ? RIVALS.craftInertia : RIVALS.spinInertia);
  }

  const equip = ({ craft, way, along }: Rival): void => setCraft(craft, way === 'sky' ? along : null);

  function stand(rival: Rival): void {
    const { body } = rival, flown = aloft(rival), metres = metresOf(rival), ground = flown ? 0 : heightAt(rival, metres, rival.lateral);
    equip(rival);
    rival.height = flown ? rival.craft.y + riseOf(rival.seat, rival.along) : rival.way === 'sky' ? ground : Math.max(0, ground);
    rival.climb = rival.fall = 0;
    rival.airborne = flown;
    rival.shake.strength = 0;
    fit(rival);
    frameAlong(trackOf(rival), metres, frame);
    body.x = body.from.x = frame.x + frame.nx * rival.lateral;
    body.z = body.from.z = frame.z + frame.nz * rival.lateral;
    body.yaw = body.from.yaw = headingAt(frame) + rival.yaw;
    body.vx = frame.tx * rival.speed + frame.nx * rival.latVel;
    body.vz = frame.tz * rival.speed + frame.nz * rival.latVel;
    body.turn = 0;
    body.low = rival.height;
    body.corridor = flown ? channelCorridor(frame, metres, rival.craft.parts.wings, rival.lateral) : roadCorridor(rival, 0);
  }

  function enter(rival: Rival, distance: number, riderWay: WayName | undefined): void {
    const ways = waysOf(), station = mod(distance, track.length), { fork } = seatOf(rival);
    rival.way = 'bridge';
    rival.bound = rival.heads = null;
    put(rival, distance);
    if (!ways) return;
    const along = ways.sky.fromMain(station);
    if (along < SKY.parts - RIVAL_WAY.settles || along >= SKY.merges) return;
    rival.bound = fork === 'player' ? (along < SKY.parts - RIVAL_WAY.decides ? null : riderWay ?? 'bridge') : fork;
    if (rival.bound !== 'sky') return;
    rival.way = 'sky';
    put(rival, along);
  }

  function reset(riderDistance: number, riderSpeed: number, riderWay?: WayName): void {
    aimDue = 0;
    form = RIVALS.form.start;
    goal = Number.POSITIVE_INFINITY;
    for (const rival of rivals) {
      const seat = seatOf(rival), rolling = riderSpeed > 1, distance = riderDistance + seat.ahead;
      rival.distance = distance;
      if (rolling) enter(rival, distance, riderWay);
      else {
        rival.way = 'bridge';
        rival.bound = rival.heads = null;
        put(rival, distance);
      }
      equip(rival);
      rival.speed = riderSpeed;
      const lane = rolling && (rival.way === 'sky' || rival.bound === 'bridge') ? laneFor(rival) : null;
      rival.lateral = rival.aim = lane?.wanted ?? (rolling && onBridge(mod(distance, track.length)) ? seat.jump : seat.lateral);
      rival.latVel = rival.yaw = rival.spin = rival.spinRate = rival.roll = rival.stagger = 0;
      rival.braking = false;
      rival.pitch = aloft(rival) ? 0 : -Math.atan(slopeAt(rival));
      rival.halfWidth = RIVALS.halfWidth;
      rival.halfLength = RIVALS.halfLength;
      rival.loose = null;
      rival.sunk = false;
      rival.bank = rival.retired = 0;
      rival.ease = 1;
      rival.shift = 0;
      rival.returns += 1;
      mendHarm(rival.harm);
      stand(rival);
    }
    front = split = riderDistance;
    runAhead(riderDistance);
  }

  function leaderOf({ distance, lateral, speed, way = 'bridge' }: Rider): Leader {
    const ways = waysOf(), station = mod(distance, track.length), sky = ways !== null && way === 'sky', metres = sky ? ways.sky.fromMain(station) : ways ? station : distance, flown = sky && craftKindAt(metres) !== 'car';
    return { way: sky ? 'sky' : 'bridge', metres, lateral, distance, speed, aloft: flown, pace: flown ? Math.min(speed, RIVALS.topSpeed) : speed };
  }

  const halfOf = (rival: Rival): number => (rival.way === 'sky' ? Math.max(RIVALS.halfWidth, roomAhead(rival.along)) : RIVALS.halfWidth);

  function obstacles(rival: Rival, rider: Leader, traffic: Traffic | null): Obstacle[] {
    const found: Obstacle[] = [], reach = RIVALS.aheadMetres + rival.speed * RIVALS.aheadSeconds * 2, ways = waysOf(), mine = ways && placed(rival);
    const offer = (distance: number, other: () => Placed, speed: number, halfWidth: number, halfLength: number, keen = false): void => {
      const near = around(distance - rival.distance);
      if (near > reach || near < -reach) return;
      const place = other(), seen = ways && mine ? sightOf(ways, mine, place) : { gap: near, lateral: place.lateral, lane: place.lateral };
      if (seen && seen.gap > (keen ? -reach : -halfLength - RIVALS.halfLength - RIVALS.besideGap) && seen.gap < reach) found.push({ keen, gap: seen.gap, lateral: seen.lateral, lane: seen.lane, speed, halfWidth, halfLength });
    };
    offer(rider.distance, () => rider, rider.speed, rider.way === 'sky' ? roomAhead(rider.metres) : RIVALS.halfWidth, RIVALS.halfLength, true);
    for (const other of rivals) if (other !== rival) offer(other.distance, () => placed(other), other.speed, Math.max(other.halfWidth, halfOf(other)), other.halfLength);
    for (const vehicle of traffic?.vehicles ?? []) {
      if (vehicle.hidden) continue;
      const box = vehicleBox(vehicle);
      offer(vehicle.distance, () => ({ way: 'bridge', metres: mod(vehicle.distance, track.length), lateral: vehicle.lateral }), vehicle.flying ? 0 : vehicle.pace * vehicle.direction, box.width / 2, box.length / 2);
    }
    return found;
  }

  function dangerAt(rival: Rival, lateral: number, ahead: readonly Obstacle[]): number {
    const half = halfOf(rival), sideRoom = aloft(rival) ? RIVALS.craftSide : RIVALS.sideRoom;
    let danger = 0;
    for (const { keen, gap, lane, speed, halfWidth, halfLength } of ahead) {
      const room = Math.abs(lateral - lane) - halfWidth - half - sideRoom, behind = gap < 0;
      if (room >= 0 || (behind && !keen)) continue;
      const pace = Math.max(rival.speed, rival.cruise), closing = behind ? speed - rival.speed : pace - speed, within = behind ? RIVALS.yieldSeconds : RIVALS.aheadSeconds;
      const seconds = Math.max(0, Math.abs(gap) - halfLength - RIVALS.halfLength) / Math.max(closing, RIVALS.leastClosing);
      if (seconds < within) danger += (RIVALS.dangerNear - seconds / within) * Math.min(1, -room);
    }
    return danger;
  }

  function laneFor(rival: Rival): Lane {
    const ways = waysOf(), seat = seatOf(rival), station = mod(rival.distance, track.length), { retired } = RIVALS, resting = smoothstep(0, 1, rival.retired);
    if (ways && rival.way === 'sky') return skyLane(ways, rival.seat, rival.along, rival.speed, rival.craft);
    const bridge = onBridge(mod(rival.distance + rival.speed, track.length)), reach = bridge ? RIVALS.bridgeReach : RIVALS.aimReach, fork = ways && bridgeLane(ways, rival.seat, station, seat.jump);
    if (fork && rival.bound === 'bridge') return fork;
    const wanted = bridge ? seat.jump : lerp(line.offsetAt(rival.distance + rival.speed * RIVALS.lineSeconds) + seat.bias, retired.lane + seat.bias * retired.spread, resting);
    const heads = rival.heads ?? seat.fork;
    if (ways && goal === Number.POSITIVE_INFINITY && heads !== 'sky' && linesUp(station)) return { wanted: Math.max(-RIVALS.aimReach, heads === 'player' ? waitingLane(ways) : Math.min(wanted, waitingLane(ways))), low: -RIVALS.aimReach, high: RIVALS.aimReach, firm: RIVAL_WAY.firm.fork };
    const { lane, spread } = RIVAL_WAY.mainJoin, joined = ways ? mainJoinShare(ways, station) * (1 - resting) : 0;
    return { wanted: joined > 0 ? lerp(wanted, lane + seat.bias * spread, joined) : wanted, low: -reach, high: reach, firm: joined > 0 ? RIVAL_WAY.firm.join : 0 };
  }

  function choose(rival: Rival, ahead: readonly Obstacle[]): void {
    const { wanted, low, high, firm } = laneFor(rival), { retired } = RIVALS, resting = smoothstep(0, 1, rival.retired), wantedCost = Math.max(firm, lerp(RIVALS.wantedCost, retired.wantedCost, resting)), stride = aloft(rival) ? RIVALS.craftStep : RIVALS.aimStep;
    let best = clamp(wanted, low, high), least = Number.POSITIVE_INFINITY;
    for (let aim = low - stride; aim <= high; aim += stride) {
      const lateral = aim < low ? clamp(wanted, low, high) : aim;
      const cost = Math.abs(lateral - wanted) * wantedCost + Math.abs(lateral - rival.aim) * RIVALS.changeCost + Math.abs(lateral - rival.lateral) * RIVALS.moveCost + dangerAt(rival, lateral, ahead) * RIVALS.dangerCost;
      if (cost < least) { least = cost; best = lateral; }
    }
    rival.aim = best;
  }

  function clearOf(rival: Rival, beside: readonly Obstacle[]): number {
    const half = halfOf(rival), extra = aloft(rival) ? RIVALS.craftBeside : RIVALS.besideRoom - RIVALS.halfWidth * 2;
    let low = Number.NEGATIVE_INFINITY, high = Number.POSITIVE_INFINITY;
    for (const { gap, lateral, speed, halfWidth, halfLength } of beside) {
      const closing = Math.max(0, gap > 0 ? rival.speed - speed : speed - rival.speed);
      if (Math.abs(gap) > halfLength + RIVALS.halfLength + RIVALS.besideGap + closing * RIVALS.besideSeconds) continue;
      const room = halfWidth + half + extra, apart = rival.lateral - lateral;
      if (Math.abs(gap) > halfLength + RIVALS.halfLength && Math.abs(apart) < halfWidth + half) continue;
      if (apart > 0) low = Math.max(low, lateral + room);
      else high = Math.min(high, lateral - room);
    }
    return low > high ? (low + high) / 2 : clamp(rival.aim, low, high);
  }

  function leashOf(rival: Rival, rider: Leader): number {
    if (goal < Number.POSITIVE_INFINITY) return 1;
    const { wish, fork } = seatOf(rival), ways = waysOf(), ahead = rival.distance - rider.distance;
    if (!ways) return plainLeash(ahead, wish);
    const mine = placed(rival);
    if (mine.way === rider.way || Math.abs(ahead) > RIVALS.lostBehind || !isSplit(ways, mine) || !isSplit(ways, rider)) return leash(ahead, wish, mod(rival.distance, track.length), fork === 'player');
    const times = timesOf(ways);
    return clamp(paceToMeet(times.toJoin(mine.way, mine.metres, form), times.toJoin(rider.way, rider.metres, form), wish / RACE_LINE.top), ...RIVAL_WAY.pace.road);
  }

  function ease(rival: Rival, rider: Leader, dt: number): number {
    if (!waysOf()) return leashOf(rival, rider);
    if (rival.airborne && !aloft(rival)) return rival.ease;
    rival.ease += clamp(leashOf(rival, rider) - rival.ease, -easingAt(rival.distance - rider.distance) * dt, risingAt(rival.ease) * dt);
    return rival.ease;
  }

  function parade(rival: Rival, rider: Leader): number {
    const { nearest, apart, leash, slowest, fastest } = RIVALS.retired, lead = around(rival.distance - rider.distance), side = lead < 0 ? -1 : 1;
    const nearer = rivals.filter((other) => around(other.distance - rider.distance) * side > 0 && Math.abs(around(other.distance - rider.distance)) < Math.abs(lead)).length;
    return paradeSpeed(mod(rival.distance, track.length)) * clamp(1 - (lead - side * (nearest + nearer * apart)) / leash, slowest, fastest);
  }

  function heldUp(rival: Rival, ahead: readonly Obstacle[], wanted: number): number {
    const half = aloft(rival) ? halfOf(rival) : RIVALS.halfWidth;
    let held = wanted;
    for (const { gap, lateral, speed, halfWidth, halfLength } of ahead) {
      if (gap < 0 || Math.abs(lateral - rival.lateral) > halfWidth + half + RIVALS.followWidth) continue;
      const room = Math.max(0, gap - halfLength - RIVALS.halfLength - RIVALS.followGap), pace = Math.max(0, speed);
      held = Math.min(held, Math.sqrt(pace * pace + 2 * RIVALS.brake * RIVALS.followBrakeShare * room));
    }
    return held;
  }

  function drive(rival: Rival, rider: Leader, traffic: Traffic | null, thinking: boolean, dt: number): void {
    const ahead = obstacles(rival, rider, traffic), station = mod(rival.distance, track.length), sky = rival.way === 'sky', ways = waysOf();
    if (thinking) choose(rival, ahead);
    const quickest = sky && rival.along >= SKY.parts ? RACE_LINE.top : line.speedAt(rival.distance + rival.speed * RIVALS.paceSeconds);
    let wanted = Math.min(Math.max(RIVALS.topSpeed, rider.pace + RIVALS.catchUp), quickest * form * ease(rival, rider, dt)) * slowdown(rival.harm);
    if (rival.distance >= goal) rival.retired = Math.min(1, rival.retired + dt / RIVALS.retired.seconds);
    if (rival.retired > 0) wanted = lerp(wanted, Math.min(wanted, parade(rival, rider)), smoothstep(0, 1, rival.retired));
    if (sky) wanted = rival.along >= SKY.parts && rival.along < SKY.leaps ? Math.max(wanted, RIVAL_WAY.slowestLeap) : wanted;
    else if (station > RACE_LINE.rampFrom && station < STATION.rampTo) wanted = clamp(wanted, RACE_LINE.rampSpeed[0], Math.max(RACE_LINE.rampSpeed[1], rider.pace));
    rival.cruise = wanted;
    const free = wanted, before = rival.speed, at = rival.distance + rival.speed * RIVALS.paceSeconds, eases = ways !== null && line.speedAt(at) >= line.speedAt(rival.distance);
    wanted = heldUp(rival, ahead, ways && rival.bound && rival.along < SKY.nose ? squeezed(rival, rival.along, laneFor(rival), ahead, wanted) : wanted);
    if (!rival.airborne) {
      const gain = RIVALS.accel * Math.max(0, 1 - (rival.speed / RIVALS.accelTop) ** 2) * (rival.stagger > 0 ? RIVALS.staggerGain : 1);
      rival.speed = wanted > rival.speed ? Math.min(wanted, rival.speed + gain * dt) : Math.max(wanted, rival.speed - (eases && wanted === free && rival.retired === 0 ? coastAt(rival.distance - rider.distance) : RIVALS.brake) * dt);
      const most = lerp(Math.min(RIVALS.swerveMax, rival.speed * RIVALS.swervePerSpeed), RIVALS.retired.sideways, rival.retired), pull = rival.bound && rival.along < SKY.nose ? RIVALS.forkPull : RIVALS.aimPull;
      const across = clamp((clearOf(rival, ahead) - rival.lateral) * pull, -most, most);
      rival.latVel = damp(rival.latVel, across, rival.stagger > 0 ? RIVALS.staggerRate : RIVALS.swerveRate, dt);
    }
    rival.braking = rival.speed < before - RIVALS.brakeLampFrom * dt;
    rival.stagger = Math.max(0, rival.stagger - dt);
    put(rival, metresOf(rival) + rival.speed * dt);
    rival.lateral += rival.latVel * dt;
  }

  const bendAt = (rival: Rival): number => {
    const road = trackOf(rival), metres = metresOf(rival), at = (reach: number): number => sampleAt(road, Math.round((metres + reach) / road.spacing)).curvature;
    return rival.way === 'sky' ? (at(-RIVALS.bendReach) + at(-RIVALS.bendReach / 2) + at(0) + at(RIVALS.bendReach / 2) + at(RIVALS.bendReach)) / 5 : at(0);
  };
  const steadyYaw = (rival: Rival): number => Math.atan2(rival.latVel, Math.max(rival.speed, RIVALS.yawSpeed)) + clamp(bendAt(rival) * rival.speed * rival.speed * RIVALS.slideYaw, -RIVALS.slideMax, RIVALS.slideMax);

  function board(rival: Rival): void {
    const { craft } = rival;
    rival.loose = null;
    rival.speed = Math.max(rival.speed, RIVALS.returnSpeed);
    rival.latVel = clamp(rival.latVel, -RIVALS.swerveMax, RIVALS.swerveMax);
    rival.spin = rival.spinRate = rival.stagger = 0;
    Object.assign(craft, { lead: 0, y: rival.height, climb: rival.climb, pitch: rival.pitch, roll: rival.bank, spin: 0, afloat: 0, splash: 0 });
  }

  const place = { along: 0, lateral: 0, speed: 0, drift: 0 };

  function fly(rival: Rival, rider: Leader, thinking: boolean, dt: number): void {
    const { body, craft, shake } = rival, { track: road } = waysOf()?.sky ?? { track }, before = rival.height, ahead = obstacles(rival, rider, null), { roll } = RIVAL_WAY;
    if (craft.kind === 'car') board(rival);
    if (thinking) choose(rival, ahead);
    const pace = craftPace(rival.along, ease(rival, rider, dt)), aim = clearOf(rival, ahead);
    Object.assign(place, { along: rival.along, lateral: rival.lateral, speed: rival.speed, drift: rival.latVel });
    const slower = heldUp(rival, ahead, Number.POSITIVE_INFINITY) / Math.max(1, rival.speed);
    const free = rival.seat === roll.seat && rival.along > roll.from && rival.along < roll.to && ahead.every(({ gap, lateral }) => Math.abs(gap) > RIVALS.aheadMetres * 2 || (lateral - rival.lateral) * Math.sign(rival.lateral) < 0);
    const heading = sail({ craft, place }, road, { aim, pace: Math.min(pace, slower * pace), rolls: free }, dt);
    put(rival, place.along);
    rival.lateral = place.lateral;
    rival.speed = rival.cruise = place.speed;
    rival.latVel = place.drift;
    rival.yaw = damp(rival.yaw, heading, RIVAL_WAY.yawRate, dt);
    shake.seconds += dt;
    rival.height = craft.y + riseOf(rival.seat, rival.along);
    rival.climb = (rival.height - before) / dt;
    rival.airborne = true;
    rival.braking = false;
    rival.pitch = craft.pitch;
    rival.bank = craft.roll + shakeAngle(shake);
    rival.roll = damp(rival.roll, 0, RIVAL_WAY.leanRate, dt);
    frameAlong(road, rival.along, frame);
    body.x = frame.x + frame.nx * rival.lateral;
    body.z = frame.z + frame.nz * rival.lateral;
    body.yaw = nearTurn(headingAt(frame) + rival.yaw, body.from.yaw);
    body.vx = (body.x - body.from.x) / dt;
    body.vz = (body.z - body.from.z) / dt;
    body.turn = (body.yaw - body.from.yaw) / dt;
    body.corridor = channelCorridor(frame, rival.along, craft.parts.wings, rival.lateral);
    fit(rival);
    if (!aloft(rival)) land(rival);
  }

  function land(rival: Rival): void {
    rival.airborne = false;
    rival.climb = rival.craft.climb;
    rival.spin = wrapAngle(rival.yaw - steadyYaw(rival));
    rival.spinRate = 0;
    rival.aim = rival.lateral;
    restCraft(rival.craft, rival.along, 0);
  }

  function turnInto(rival: Rival, next: WayName, ways: Ways): void {
    if (rival.way === next) return;
    const { body } = rival, before = steadyYaw(rival) + rival.spin, near = next === 'sky' ? ways.sky.fromMain(mod(rival.distance, track.length)) : rival.distance;
    frameAlong(trackOf(rival), metresOf(rival), frame);
    const vx = frame.tx * rival.speed + frame.nx * rival.latVel, vz = frame.tz * rival.speed + frame.nz * rival.latVel, heading = headingAt(frame), was = rival.lateral;
    const spot = spotOf(ways[next].track, body.x, body.z, near);
    rival.way = next;
    put(rival, spot.distance);
    rival.lateral = spot.lateral;
    rival.aim += spot.lateral - was;
    frameAlong(ways[next].track, spot.distance, frame);
    rival.speed = vx * frame.tx + vz * frame.tz;
    rival.latVel = vx * frame.nx + vz * frame.nz;
    const turned = wrapAngle(heading - headingAt(frame));
    rival.yaw = wrapAngle(rival.yaw + turned);
    if (!rival.loose) rival.spin = wrapAngle(before + turned - steadyYaw(rival));
  }

  function takeFork(rival: Rival, rider: Leader, ways: Ways): void {
    if (rival.way === 'sky' && rival.along >= SKY.merges) turnInto(rival, 'bridge', ways);
    const { picks, settles, decides, company } = RIVAL_WAY, along = rival.way === 'sky' ? rival.along : ways.sky.fromMain(mod(rival.distance, track.length));
    rival.heads = along < SKY.parts - picks || along >= SKY.nose ? null : rival.heads ?? headsFor(seatOf(rival).fork, rival.distance - rider.distance);
    if (along < SKY.parts - settles || along >= SKY.nose) {
      rival.bound = rival.way === 'sky' ? 'sky' : null;
      return;
    }
    if (along >= GATE) {
      const across = rival.lateral + (rival.way === 'sky' ? ways.aside(along) : 0);
      turnInto(rival, across > ways.gore(along).at ? 'sky' : 'bridge', ways);
      rival.bound = rival.way;
      return;
    }
    if (goal < Number.POSITIVE_INFINITY) rival.bound = 'bridge';
    else if (rival.heads !== 'player') rival.bound = rival.heads;
    else if (rival.bound === null && along >= SKY.parts - decides) {
      const near = Math.abs(around(rival.distance - rider.distance)) < company, chosen = isSplit(ways, rider) ? rider.way : rider.lateral + (rider.way === 'sky' ? ways.aside(rider.metres) : 0) > waitingLane(ways) ? 'sky' : 'bridge';
      rival.bound = near ? chosen : 'sky';
    }
    turnInto(rival, rival.bound ?? 'bridge', ways);
  }

  function hitTheLedge(rival: Rival): void {
    const { body } = rival;
    frameAlong(trackOf(rival), metresOf(rival), frame);
    const along = (body.vx * frame.tx + body.vz * frame.tz) * (1 + RIVALS.ledgeBounce);
    rival.loose ??= letGo(1, false);
    rival.sunk = true;
    body.vx -= frame.tx * along;
    body.vz -= frame.tz * along;
  }

  function ride(rival: Rival, dt: number): void {
    const from = rival.height, ground = heightAt(rival, metresOf(rival), rival.lateral);
    if (!rival.airborne) {
      const coasting = from + rival.climb * dt - RIVALS.gravity * RIVALS.fallScale * dt * dt / 2;
      if (ground < coasting - RIVALS.liftOff) {
        const flight = rival.loose || rival.way === 'sky' ? null : launch(relief, mod(rival.distance, track.length), rival.speed, from, rival.climb, RIVALS.gravity);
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
    const nose = -Math.atan2(rival.climb, Math.max(rival.speed, RIVALS.noseSpeed)), slope = slopeAt(rival), facing = rival.loose ? Math.cos(rival.yaw) : 1;
    rival.pitch = damp(rival.pitch, rival.airborne ? nose * RIVALS.airNose * facing : -Math.atan(slope * facing), rival.airborne ? RIVALS.pitchRate * RIVALS.airPitchShare : RIVALS.pitchRate, dt);
    rival.bank = damp(rival.bank, (rival.loose && !rival.airborne && Math.abs(slope) < 1 ? -Math.atan(slope * Math.sin(rival.yaw)) : 0) + bankOf(rival) * facing, RIVALS.pitchRate, dt);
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
    const { body } = rival, outward = Math.abs(rival.latVel), road = trackOf(rival);
    frameAlong(road, metresOf(rival), frame);
    body.x = frame.x + frame.nx * rival.lateral;
    body.z = frame.z + frame.nz * rival.lateral;
    body.yaw = nearTurn(headingAt(frame) + rival.yaw, body.from.yaw);
    body.corridor = roadCorridor(rival, RIVALS.wallRoom);
    if (keepInside(body)) {
      const spot = spotOf(road, body.x, body.z, metresOf(rival)), side = Math.sign(spot.lateral - rival.lateral) * -1 || 1;
      put(rival, spot.distance);
      rival.lateral = spot.lateral;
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
    const { body } = rival, road = trackOf(rival), { distance, lateral } = spotOf(road, body.x, body.z, metresOf(rival));
    frameAlong(road, distance, frame);
    put(rival, distance);
    rival.lateral = lateral;
    rival.speed = body.vx * frame.tx + body.vz * frame.tz;
    rival.latVel = body.vx * frame.nx + body.vz * frame.nz;
    rival.yaw = wrapAngle(body.yaw - headingAt(frame));
    body.corridor = roadCorridor(rival, RIVALS.wallRoom);
  }

  function tumble(rival: Rival, loose: Loose, dt: number): void {
    const { body } = rival, before = Math.hypot(body.vx, body.vz);
    let gathered = false;
    if (!rival.airborne) {
      if (loose.phase === 'slide') slideOn(body, loose, dt);
      else {
        const { low, high } = laneFor(rival);
        frameAlong(trackOf(rival), metresOf(rival), frame);
        const lane = { tx: frame.tx, tz: frame.tz, lateral: rival.lateral, aim: clamp(rival.lateral, low, high), cruise: RIVALS.topSpeed };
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
    const { returnApart: apart, returnClear: clear } = RIVALS, last = waysOf() ? SKY.parts - RIVAL_WAY.settles : STATION.rampFrom - clear * 2;
    const free = (distance: number): boolean => {
      const station = mod(distance, track.length);
      return (station < last || station > STATION.spanFrom + clear) && rivals.every((other) => other === rival || Math.abs(other.distance - distance) > apart) && !traffic?.vehicles.some((vehicle) => !vehicle.hidden && Math.abs(vehicle.distance - distance) < apart);
    };
    let distance = wanted;
    for (let tries = 0; tries < RIVALS.returnTries && !free(distance); tries++) distance -= apart / 2;
    return distance;
  }

  function comeBack(rival: Rival, rider: Rider, distance: number): void {
    rival.way = 'bridge';
    rival.bound = rival.heads = null;
    put(rival, distance);
    rival.lateral = rival.aim = onBridge(mod(distance, track.length)) ? seatOf(rival).jump : clamp(line.offsetAt(distance) + seatOf(rival).bias, -RIVALS.aimReach, RIVALS.aimReach);
    rival.speed = Math.max(RIVALS.returnSpeed, Math.min(rider.speed, line.speedAt(distance)));
    rival.latVel = rival.yaw = rival.spin = rival.spinRate = rival.roll = rival.pitch = rival.stagger = rival.bank = 0;
    rival.sunk = false;
    rival.loose = null;
    rival.ease = 1;
    rival.returns += 1;
    stand(rival);
  }

  function step(given: Rider, traffic: Traffic | null, dt: number): void {
    const rider = leaderOf(given), ways = waysOf();
    aimDue -= dt;
    grazes.length = 0;
    const thinking = aimDue <= 0;
    if (thinking) aimDue += RIVALS.aimSeconds;
    if (rider.speed > RIVALS.form.fromSpeed && goal === Number.POSITIVE_INFINITY && !rider.aloft) form = damp(form, clamp(rider.speed / line.speedAt(rider.distance), ...RIVALS.form.range), RIVALS.form.rate, dt);
    for (const rival of rivals) {
      const { body } = rival, { from } = body;
      align(rival);
      frameAlong(trackOf(rival), metresOf(rival), frame);
      if (Math.hypot(frame.x + frame.nx * rival.lateral - body.x, frame.z + frame.nz * rival.lateral - body.z) > RIVALS.jumpMetres) stand(rival);
      from.x = body.x;
      from.z = body.z;
      from.yaw = body.yaw;
      if (ways && !rival.sunk) takeFork(rival, rider, ways);
      if (aloft(rival)) fly(rival, rider, thinking, dt);
      else {
        if (rival.loose) tumble(rival, rival.loose, dt);
        else drive(rival, rider, traffic, thinking, dt);
        ride(rival, dt);
        if (!rival.loose) follow(rival, dt);
        restCraft(rival.craft, rival.way === 'sky' ? rival.along : null, dt);
      }
      body.low = rival.height;
      if (aloft(rival)) Object.assign(rival, { halfWidth: widthAt(rival.along), halfLength: RIVALS.halfLength });
      else Object.assign(rival, roomOf(body.hull, rival.yaw));
      if (rival.airborne && rival.way === 'bridge' && rival.height < RIVALS.lostBelow) comeBack(rival, given, freeSpot(rival, traffic, given.distance - (goal < Number.POSITIVE_INFINITY ? RIVALS.retired.returnBehind : RIVALS.returnBehind)));
      else if (given.distance - rival.distance > RIVALS.lostBehind && goal === Number.POSITIVE_INFINITY) {
        const distance = freeSpot(rival, traffic, given.distance - RIVALS.followBehind);
        if (distance > rival.distance + RIVALS.returnGain) comeBack(rival, given, distance);
      }
      if (ways) rival.shift = shiftOf(sightOf(ways, rider, placed(rival)), rival.lateral);
    }
    runAhead(given.distance);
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
    const { body } = rival, road = trackOf(rival), { distance, lateral } = spotOf(road, body.x, body.z, metresOf(rival)), dx = body.vx - start.vx, dz = body.vz - start.vz;
    frameAlong(road, distance, frame);
    put(rival, distance);
    rival.lateral = lateral;
    rival.speed = Math.max(0, rival.speed + dx * frame.tx + dz * frame.tz);
    rival.latVel += dx * frame.nx + dz * frame.nz;
    rival.yaw = wrapAngle(body.yaw - headingAt(frame));
    rival.spin = wrapAngle(rival.yaw - steadyYaw(rival));
    rival.spinRate = clamp(rival.spinRate + body.turn - start.turn, -RIVALS.spinMax, RIVALS.spinMax);
    if (force > RIVALS.scrapeFrom) rival.stagger = Math.min(RIVALS.staggerMax, Math.max(rival.stagger, RIVALS.staggerBase + force * RIVALS.staggerPerPush));
  }

  function nudge(rival: Rival, start: Pick<RoadBody, 'vx' | 'vz'>, force: number): void {
    const { body } = rival, road = trackOf(rival), was = rival.lateral, { distance, lateral } = spotOf(road, body.x, body.z, metresOf(rival)), dx = body.vx - start.vx, dz = body.vz - start.vz;
    frameAlong(road, distance, frame);
    put(rival, distance);
    rival.lateral = lateral;
    rival.speed = Math.max(rival.speed * (1 - RIVALS.craftLoss), rival.speed + dx * frame.tx + dz * frame.tz);
    rival.latVel += dx * frame.nx + dz * frame.nz;
    body.yaw = body.from.yaw = nearTurn(headingAt(frame) + rival.yaw, body.from.yaw);
    if (force > RIVALS.scrapeFrom) shakeFrom(rival.shake, force, lateral - was);
  }

  function lift(rival: Rival, { y, climb }: Lift): void {
    if (!rival.airborne || aloft(rival)) return;
    rival.height = rival.body.low = y;
    rival.climb = climb;
  }

  function retire(metres: number): void {
    goal = metres;
  }

  return { rivals, line, reset, step, retire, project, letLoose, absorb, nudge, aloft, lift, grazes, get lead(): number { return front - rode; }, get split(): number { return split - rode; } };
}

export type Rivals = ReturnType<typeof createRivals>;
