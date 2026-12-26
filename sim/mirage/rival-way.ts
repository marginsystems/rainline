import type { CarInput } from '../car.ts';
import { clamp, damp, lerp, smoothstep } from '../math.ts';
import { railOffset } from '../relief.ts';
import { sampleAt, type Track, type TrackFrame } from '../track.ts';
import type { Corridor } from '../world/car-contact.ts';
import { carHull, hullOfPieces, pieceOf, type CarHull } from '../world/car-hull.ts';
import { clearParts, craftKindAt, craftParts, craftRoom, createCraft, FLOAT, FLY, freshParts, glide, seaRide, SPECK, stepBoat, stepPlane, type Craft, type CraftParts, type CraftPlace } from './craft.ts';
import { RACE_LINE, type RaceLine } from './race-line.ts';
import { flightHeight, GORE, SKY, type WayName, type Ways } from './sky-way.ts';

export const RIVAL_WAY = {
  lines: 200,
  picks: 116,
  shows: 45,
  settles: 72,
  decides: 46,
  firm: { fork: 0.5, craft: 0.32, join: 0.4 },
  company: 160,
  bodyHalf: 1.109,
  noseRoom: 0.4,
  tailRoom: 2.4,
  laneRoom: 0.35,
  wallRoom: 1.9,
  bridgeLanes: [-2.3, 0, -0.4],
  skyLanes: [
    { fork: -1, leap: 0.4, air: 1.5, sea: 0.6, slip: 0.4, join: -4.4 },
    { fork: 1.2, leap: 4.6, air: 11, sea: 7, slip: 3.3, join: -2.9 },
    { fork: -2.8, leap: -4.6, air: -11, sea: -7, slip: -3.3, join: -5.7 },
  ],
  weave: { metres: 170, air: 2.4, sea: 1.2, apart: 2.1 },
  mainJoin: { lane: 4.3, spread: 0.35, from: 95, eases: 60, holds: 24, fades: 70 },
  sees: 36,
  looks: 0.7,
  spreads: 24,
  wing: { half: 4.5, front: 0.35, back: -1.25 },
  float: { half: 1.6, front: 2.4, back: -2.3 },
  steps: 40,
  steer: { plane: { pull: 1.4, most: 15 }, boat: { pull: 1.2, most: 9 } },
  pace: { plane: [0.76, 1.17], boat: [0.74, 1.19], road: [0.72, 1.19] },
  boostFrom: 1.09,
  slowestLeap: 46,
  rise: { eases: 60, ends: 30, seats: [0.5, 1.3, -0.9] },
  yawRate: 9,
  leadRate: 7,
  leanRate: 6,
  shake: { perForce: 0.035, most: 0.11, turns: 2.6, fades: 4.2, seconds: 1.4, heave: 1.6 },
  roll: { seat: 1, from: SKY.leaps + 118, to: SKY.leaps + 150, room: 9 },
  timetable: { step: 1 / 60, accel: 9, least: 1.2 },
} as const;

export const LEASH = {
  ahead: 160, behind: 240, slowest: 0.8, fastest: 1.34, easing: 0.045, rising: [0.24, 0.09], risen: [0.5, 0.8],
  gather: { metres: 500, eases: 120, ahead: 100, slowest: 0.66, tuck: 7 },
  far: { from: 75, to: 150, slowest: 0.3, easing: 0.42 },
  coast: [2.4, 13],
  plain: { ahead: 260, slowest: 0.8 },
  beside: { within: 7, easing: 0.18 },
} as const;

export const SQUEEZE = { from: 90, slower: 9, quicker: 6, level: 1.5, slack: 0.3, along: 6.1, across: 5.7 } as const;

export interface Obstacle {
  readonly keen: boolean;
  readonly gap: number;
  readonly lateral: number;
  readonly lane: number;
  readonly speed: number;
  readonly halfWidth: number;
  readonly halfLength: number;
}

export interface Lane {
  readonly wanted: number;
  readonly low: number;
  readonly high: number;
  readonly firm: number;
}

export interface Placed {
  readonly way: WayName;
  readonly metres: number;
  readonly lateral: number;
}

export interface Footing {
  readonly track: Track;
  readonly metres: number;
}

export const footingOf = ({ way, along, distance }: { readonly way: WayName; readonly along: number; readonly distance: number }, road: Track, ways: Ways | null | undefined): Footing => (ways && way === 'sky' ? { track: ways.sky.track, metres: along } : { track: road, metres: distance });

export interface Sighting {
  readonly gap: number;
  readonly lateral: number;
  readonly lane: number;
}

export const GATE = SKY.parts - GORE.early;

const around = (gap: number, lap: number): number => gap - Math.round(gap / lap) * lap;

export const isSplit = (ways: Ways, { way, metres }: Pick<Placed, 'way' | 'metres'>, early = 0): boolean => {
  const along = way === 'sky' ? metres : ways.sky.fromMain(metres);
  return along >= GATE && along < SKY.closes - early;
};

export function sightOf(ways: Ways, from: Placed, other: Placed): Sighting | null {
  const { sky, bridge } = ways, { track } = ways[from.way];
  if (from.way === other.way) return { gap: around(other.metres - from.metres, track.length), lateral: other.lateral, lane: other.lateral };
  if (isSplit(ways, other, RIVAL_WAY.sees)) return null;
  const along = other.way === 'sky' ? other.metres : sky.fromMain(other.metres), joining = along >= SKY.nose, aside = ways.aside(along), lateral = other.lateral + (other.way === 'sky' ? aside : -aside);
  const metres = other.way === 'sky' ? sky.toMain(other.metres) : along;
  return Number.isFinite(lateral) ? { gap: around(metres - from.metres, (from.way === 'sky' ? sky : bridge).track.length), lateral, lane: joining ? other.lateral : lateral } : null;
}

export function bridgeLimit(ways: Ways, station: number): number {
  const along = clamp(ways.sky.fromMain(station), GATE, SKY.nose), { at, half } = ways.gore(along);
  return at - half - RIVAL_WAY.bodyHalf - RIVAL_WAY.noseRoom;
}

export function skyLimit(ways: Ways, along: number): number {
  const over = clamp(along, GATE, SKY.nose), { at, half } = ways.gore(over);
  return at - ways.aside(over) + half + RIVAL_WAY.bodyHalf + RIVAL_WAY.noseRoom;
}

export type Heading = WayName | 'player';

export const headsFor = (fork: Heading, ahead: number): Heading => (ahead > RIVAL_WAY.shows ? 'bridge' : fork);

export const waitingLane = (ways: Ways): number => ways.gore(GATE).at;

export function bridgeLane(ways: Ways, seat: number, station: number, jump: number): Lane | null {
  if (station < SKY.parts - RIVAL_WAY.settles || station >= ways.sky.toMain(SKY.nose)) return null;
  const { track } = ways.bridge, high = bridgeLimit(ways, station - RIVAL_WAY.tailRoom), low = -(railOffset(track, track.relief ?? NO_RELIEF, station, -1) - RIVAL_WAY.wallRoom);
  return { wanted: Math.max(low, Math.min(jump, high - RIVAL_WAY.laneRoom + (RIVAL_WAY.bridgeLanes[seat] ?? 0) * (1 - smoothstep(SKY.parts, SKY.nose, station)))), low, high, firm: RIVAL_WAY.firm.fork };
}

export const linesUp = (station: number): boolean => station >= SKY.parts - RIVAL_WAY.lines && station < GATE;

const NO_RELIEF = { rails: [], railBounce: 0, jumps: [], rescues: [], hardLanding: 0, height: () => 0, base: () => 0 };

export function mainJoinShare(ways: Ways, station: number): number {
  const { from, eases, holds, fades } = RIVAL_WAY.mainJoin, begins = ways.sky.toMain(SKY.closes) - from, ends = ways.sky.toMain(SKY.merges) + holds;
  return smoothstep(begins, begins + eases, station) * (1 - smoothstep(ends, ends + fades, station));
}

export function skyLane(ways: Ways, seat: number, along: number, speed: number, craft: Craft): Lane {
  const { skyLanes, weave, spreads, wallRoom } = RIVAL_WAY, lanes = skyLanes[seat] ?? skyLanes[0];
  let wanted: number = lerp(lanes.fork, lanes.leap, smoothstep(SKY.parts, SKY.climbs + spreads, along));
  wanted = lerp(wanted, lanes.air, smoothstep(SKY.leaps - spreads, SKY.leaps + spreads * 2, along));
  wanted = lerp(wanted, lanes.sea, smoothstep(SKY.dives, SKY.splashes, along));
  wanted = lerp(wanted, lanes.slip, smoothstep(SKY.slipFrom - spreads * 5, SKY.slipFrom - spreads, along));
  wanted = lerp(wanted, lanes.join, smoothstep(SKY.wheels + spreads, SKY.closes + spreads, along));
  const swing = weave.air * smoothstep(SKY.leaps + spreads, SKY.leaps + spreads * 4, along) * (1 - smoothstep(SKY.dives, SKY.splashes, along)) + weave.sea * smoothstep(SKY.splashes, SKY.splashes + spreads, along) * (1 - smoothstep(SKY.slipFrom - spreads * 4, SKY.slipFrom - spreads, along));
  wanted += swing * Math.sin(along / weave.metres * Math.PI * 2 + seat * weave.apart);
  if (craftKindAt(along) !== 'car') {
    const room = Math.min(craftRoom(along, craft.parts.wings), craftRoom(along + speed * RIVAL_WAY.looks, wingsAt(along + speed * RIVAL_WAY.looks))) - RIVAL_WAY.noseRoom;
    return { wanted: clamp(wanted, -room, room), low: -room, high: room, firm: RIVAL_WAY.firm.craft };
  }
  const { track } = ways.sky, relief = track.relief ?? NO_RELIEF, high = Math.min(railOffset(track, relief, along, 1), railOffset(track, relief, SKY.climbs, 1)) - wallRoom, low = along < SKY.nose ? skyLimit(ways, along) : -high;
  return { wanted: clamp(wanted, low, high), low, high, firm: along < SKY.nose ? RIVAL_WAY.firm.fork : RIVAL_WAY.firm.join };
}

const spare = freshParts();

export const wingsAt = (along: number): number => craftParts(along, spare).wings;

export function widthAt(along: number): number {
  const { wings, hull } = craftParts(along, spare), { bodyHalf, wing, float } = RIVAL_WAY;
  return Math.max(lerp(bodyHalf, wing.half, wings), lerp(bodyHalf, float.half, hull));
}

export const roomAhead = (along: number): number => (craftKindAt(along) === 'car' && craftKindAt(along + RIVAL_WAY.spreads) === 'car' ? RIVAL_WAY.bodyHalf : Math.max(widthAt(along), widthAt(along + RIVAL_WAY.spreads)));

const hulls = new Map<string, CarHull>();
const slab = (half: number, back: number, front: number) => pieceOf([[half, back], [half, front], [-half, front], [-half, back]]);

export function craftHull(id: string, { wings, hull }: Pick<CraftParts, 'wings' | 'hull'>): CarHull {
  const { steps, bodyHalf, wing, float } = RIVAL_WAY, open = Math.round(wings * steps), keel = Math.round(hull * steps), base = carHull(id);
  if (open === 0 && keel === 0) return base;
  const key = `${id} ${open} ${keel}`, ready = hulls.get(key);
  if (ready) return ready;
  const made = hullOfPieces([
    ...base.pieces,
    ...(open > 0 ? [slab(lerp(bodyHalf, wing.half, open / steps), wing.back, wing.front)] : []),
    ...(keel > 0 ? [slab(lerp(bodyHalf, float.half, keel / steps), float.back, float.front)] : []),
  ], base.tall);
  hulls.set(key, made);
  return made;
}

export const channelCorridor = ({ x, z, tx, tz }: TrackFrame, along: number, wings: number, lateral: number): Corridor => ({ x, z, tx, tz, bend: 0, room: Math.max(craftRoom(along, wings), Math.abs(lateral)), outline: false });

const riseShare = (along: number): number => {
  const { eases, ends } = RIVAL_WAY.rise;
  return smoothstep(SKY.leaps, SKY.leaps + eases, along) * (1 - smoothstep(SKY.dives, SKY.splashes - ends, along));
};

export const riseOf = (seat: number, along: number): number => (RIVAL_WAY.rise.seats[seat] ?? 0) * riseShare(along);

export interface Shake {
  strength: number;
  seconds: number;
}

export function shakeAngle({ strength, seconds }: Shake): number {
  const { turns, fades } = RIVAL_WAY.shake;
  return strength * Math.sin(seconds * turns * Math.PI * 2) * Math.exp(-seconds * fades);
}

export function shakeFrom(shake: Shake, force: number, side: number): void {
  const { perForce, most, seconds } = RIVAL_WAY.shake, wanted = Math.min(most, force * perForce);
  if (shake.seconds < seconds && Math.abs(shake.strength) * Math.exp(-shake.seconds * RIVAL_WAY.shake.fades) > wanted * 0.5) return;
  shake.strength = wanted * (side < 0 ? -1 : 1);
  shake.seconds = 0;
}

export interface Pilot {
  readonly craft: Craft;
  readonly place: CraftPlace;
  readonly shake: Shake;
}

export interface Command {
  readonly aim: number;
  readonly pace: number;
  readonly rolls: boolean;
}

const input: { -readonly [Key in keyof CarInput]: CarInput[Key] } = { throttle: 1, brake: 0, steer: 0, handbrake: false, boost: false };

export function craftPace(along: number, pace: number): number {
  const [least, most] = craftKindAt(along) === 'plane' ? RIVAL_WAY.pace.plane : RIVAL_WAY.pace.boat;
  return clamp(pace, least, most);
}

export function sail({ craft, place }: Pick<Pilot, 'craft' | 'place'>, track: Track, { aim, pace, rolls }: Command, dt: number): number {
  const { curvature } = sampleAt(track, Math.round(place.along / track.spacing)), kind = craftKindAt(place.along), flown = kind === 'plane', { pull, most } = flown ? RIVAL_WAY.steer.plane : RIVAL_WAY.steer.boat;
  craft.kind = kind;
  craftParts(place.along, craft.parts);
  const wanted = clamp((aim - place.lateral) * pull, -most, most), full = flown ? FLY.drift : Math.max(FLOAT.forward, place.speed) * FLOAT.driftShare;
  input.steer = clamp(wanted / full, -1, 1);
  input.handbrake = false;
  if (rolls && craft.spin === 0 && craft.parts.wings === 1) craft.spin = (aim < 0 ? -1 : 1) * Number.EPSILON;
  const steady = flown ? FLY.speed : FLOAT.speed, rate = flown ? FLY.speedRate : FLOAT.speedRate, share = craftPace(place.along, pace), boosting = share > RIVAL_WAY.boostFrom;
  if (flown) stepPlane(craft, place, curvature, input, false, dt);
  else {
    const relief = track.relief ?? NO_RELIEF, floor = place.along < SKY.slipFrom ? Number.NEGATIVE_INFINITY : relief.base(place.along);
    stepBoat(craft, place, curvature, floor, input, false, dt);
    if (craft.y <= floor + SPECK) craft.climb = Math.max(craft.climb, (relief.base(place.along + 1) - floor) * place.speed);
  }
  place.speed += steady * (share - 1) * (1 - Math.exp(-rate * dt));
  if (boosting) craft.thrust = damp(craft.thrust, craft.parts.jet, FLOAT.leanRate, dt);
  glide(place, curvature, dt);
  craft.lead = damp(craft.lead, 1, RIVAL_WAY.leadRate, dt);
  return Math.atan2(place.drift, Math.max(place.speed, 1)) * (flown ? FLY.crab : FLOAT.crab) + (flown ? 0 : input.steer * FLOAT.lead);
}

export function restCraft(craft: Craft, along: number | null, dt: number): void {
  craft.kind = 'car';
  craft.spin = 0;
  for (const key of ['lead', 'thrust', 'afloat'] as const) craft[key] = damp(craft[key], 0, RIVAL_WAY.leadRate, dt);
  craft.splash = damp(craft.splash, 0, FLOAT.splashFade, dt);
  if (along === null) clearParts(craft.parts);
  else craftParts(along, craft.parts);
}

export function setCraft(craft: Craft, along: number | null): void {
  Object.assign(craft, createCraft(), { parts: craft.parts });
  clearParts(craft.parts);
  if (along === null) return;
  craftParts(along, craft.parts);
  craft.kind = craftKindAt(along);
  if (craft.kind === 'car') return;
  craft.lead = 1;
  craft.y = craft.kind === 'plane' ? flightHeight(along) : seaRide(FLOAT.speed);
  craft.afloat = craft.kind === 'boat' ? 1 : 0;
  craft.thrust = craft.parts.jet * (FLY.thrust.idle + FLY.thrust.throttle);
}

export function plainLeash(ahead: number, wish: number): number {
  const lead = ahead - wish;
  return clamp(1 - lead / (lead > 0 ? LEASH.plain.ahead : LEASH.behind), LEASH.plain.slowest, LEASH.fastest);
}

export function leash(ahead: number, wish: number, station: number, tucks: boolean): number {
  const { gather, far } = LEASH, begins = SKY.parts - gather.metres, near = station < SKY.parts ? smoothstep(begins, begins + gather.eases, station) : 0;
  const lead = ahead - wish + (tucks ? near * gather.tuck : 0), slowest = lerp(lerp(LEASH.slowest, gather.slowest, near), far.slowest, smoothstep(far.from, far.to, ahead));
  return clamp(1 - lead / (lead > 0 ? lerp(LEASH.ahead, gather.ahead, near) : LEASH.behind), slowest, LEASH.fastest);
}

export const coastAt = (ahead: number): number => lerp(...LEASH.coast, smoothstep(LEASH.far.from, LEASH.far.to, ahead));

export const risingAt = (ease: number): number => lerp(...LEASH.rising, smoothstep(...LEASH.risen, ease));

export const easingAt = (ahead: number): number => (ahead < LEASH.beside.within ? LEASH.beside.easing : lerp(LEASH.easing, LEASH.far.easing, smoothstep(LEASH.far.from, LEASH.far.to, ahead)));

export function squeezed({ lateral: here }: { readonly lateral: number }, along: number, { low, high }: Lane, beside: readonly Obstacle[], wanted: number): number {
  const { from, slower, quicker, level, slack } = SQUEEZE, off = here > high + slack ? -1 : here < low - slack ? 1 : 0;
  if (off === 0 || along < SKY.parts - from) return wanted;
  const blocker = beside.find(({ gap, lateral }) => (lateral - here) * off > 0 && Math.abs(gap) < SQUEEZE.along && Math.abs(lateral - here) < SQUEEZE.across);
  if (!blocker) return wanted;
  return blocker.gap > -level ? Math.min(wanted, blocker.speed - slower) : Math.max(wanted, blocker.speed + quicker);
}

export interface Timetable {
  toJoin(way: WayName, metres: number, form: number): number;
}

interface Hours {
  readonly from: number;
  readonly road: Float64Array;
  readonly craft: Float64Array;
}

function hoursOf(from: number, to: number, walk: (metres: number) => { readonly seconds: number; readonly aloft: boolean }): Hours {
  const count = Math.ceil(to - from) + 1, road = new Float64Array(count), craft = new Float64Array(count);
  for (let i = count - 2; i >= 0; i--) {
    const { seconds, aloft } = walk(from + i);
    road[i] = (road[i + 1] ?? 0) + (aloft ? 0 : seconds);
    craft[i] = (craft[i + 1] ?? 0) + (aloft ? seconds : 0);
  }
  return { from, road, craft };
}

function flownSpeeds(ways: Ways): Float64Array {
  const { track } = ways.sky, { step, accel } = RIVAL_WAY.timetable, craft = createCraft(), place: CraftPlace = { along: SKY.parts, lateral: 0, speed: RACE_LINE.top, drift: 0 }, speeds = new Float64Array(Math.ceil(SKY.closes - SKY.parts) + 2);
  let filled = 0;
  while (filled < speeds.length) {
    if (craftKindAt(place.along) === 'car') {
      place.speed = Math.min(RACE_LINE.top, place.speed + accel * step);
      place.along += place.speed * step;
      craft.y = track.relief?.height(place.along, 0, 0) ?? 0;
    } else sail({ craft, place }, track, { aim: 0, pace: 1, rolls: false }, step);
    while (filled < speeds.length && SKY.parts + filled <= place.along) speeds[filled++] = place.speed;
  }
  return speeds;
}

export function createTimetable(ways: Ways, line: RaceLine): Timetable {
  const speeds = flownSpeeds(ways), { sky } = ways, parts = sky.toMain(SKY.parts), closes = sky.toMain(SKY.closes);
  const tables: Readonly<Record<WayName, Hours>> = {
    sky: hoursOf(SKY.parts, SKY.closes, (along) => ({ seconds: 1 / Math.max(1, speeds[Math.round(along - SKY.parts)] ?? RACE_LINE.top), aloft: craftKindAt(along) !== 'car' })),
    bridge: hoursOf(parts, closes, (station) => ({ seconds: 1 / line.speedAt(station), aloft: false })),
  };
  return {
    toJoin(way, metres, form) {
      const { from, road, craft } = tables[way], at = clamp(metres - from, 0, road.length - 1), low = Math.floor(at), high = Math.min(road.length - 1, low + 1), read = (values: Float64Array): number => lerp(values[low] ?? 0, values[high] ?? 0, at - low);
      return (read(road) + Math.max(0, from - metres) / RACE_LINE.top) / form + read(craft);
    },
  };
}

export function paceToMeet(own: number, other: number, wishSeconds: number): number {
  const { least } = RIVAL_WAY.timetable;
  return Math.max(own, least) / Math.max(other - wishSeconds, least);
}
