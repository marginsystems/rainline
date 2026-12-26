import type { CarState } from '../car.ts';
import { strikeCar } from '../coastline/drive.ts';
import { Fixtures } from '../coastline/fixtures.ts';
import { VEHICLES } from '../coastline/spec.ts';
import { clamp, mod, wrapAngle } from '../math.ts';
import type { Relief } from '../relief.ts';
import { sampleAt, type Track } from '../track.ts';
import type { Traffic, Vehicle } from '../traffic.ts';
import { exchange, meetAll, partAll, type Knock, type RoadBody } from '../world/car-contact.ts';
import { carHull, overlapOf, touchingMiddle, wayOut } from '../world/car-hull.ts';
import { climbOf, heightGap, LANDING, landOn } from '../world/car-landing.ts';
import { COURSE_RELIEF } from './course.ts';
import type { Craft } from './craft.ts';
import { hurt } from './rival-harm.ts';
import { kickTurn, LOOSE, strengthOf } from './rival-loose.ts';
import { channelCorridor, craftHull, RIVAL_WAY } from './rival-way.ts';
import { RIVALS, type Rival, type Rivals } from './rivals.ts';
import { corridorAt } from './road-place.ts';
import type { WayName } from './sky-way.ts';
import { createTrafficBodies, type TrafficBodies, type TrafficBody } from './traffic-bodies.ts';

export const ROAD_CONTACT = {
  heavier: 1.2,
  steadier: 3,
  spread: 0.36,
  turnMost: 1.1,
  reach: 17,
  aware: 1,
  jumped: 3,
  stacked: 0.2,
  brushed: 0.02,
  partSpeed: 6,
  hazardYaw: 0.5,
  slide: { sliding: 2.5, force: 0.02 },
  heard: 0.3,
  craft: { heavier: 1.8, near: 3, bob: 0.22, bobMost: 1.4 },
} as const;

export interface RoadField {
  readonly track: Track;
  readonly circuit?: Track;
  readonly traffic: Traffic | null;
  readonly rivals: Rivals | null;
  readonly bodyY: number | null;
  readonly craft?: Craft | null | undefined;
  readonly way?: WayName | undefined;
  readonly advance?: (car: CarState, dt: number) => void;
}

export interface RoadHit {
  readonly rival: Rival | null;
  readonly other: Rival | null;
  readonly vehicle: Vehicle | null;
  readonly player: boolean;
  readonly rail: boolean;
  readonly x: number;
  readonly z: number;
  readonly ground: number;
  readonly nx: number;
  readonly nz: number;
  readonly vx: number;
  readonly vz: number;
  readonly force: number;
  readonly sliding: number;
}

export interface Contacts {
  readonly ram: { readonly vehicle: Vehicle; readonly impact: number } | null;
  readonly bump: { readonly rival: Rival; readonly closing: number } | null;
  readonly spun: readonly Rival[];
  readonly hits: readonly RoadHit[];
}

type Start = Pick<RoadBody, 'x' | 'z' | 'yaw' | 'vx' | 'vz' | 'turn'>;

function stopInside(a: RoadBody, b: RoadBody): Knock | null {
  const out = wayOut(a.hull, a, b.hull, b);
  if (!out) return null;
  const { x, z } = touchingMiddle(a.hull, a, b.hull, b, { ...out, depth: 0 }), knock = exchange(a, b, out, x, z);
  return knock.force > 0 ? knock : null;
}

export class RoadContacts extends Fixtures {
  private readonly field: () => RoadField | null;
  private readonly me: RoadBody & { low: number; mass: number; inertia: number; corridor: RoadBody['corridor'] };
  private readonly weight: { readonly mass: number; readonly inertia: number };
  private bodies: { readonly track: Track; readonly relief: Relief; readonly traffic: TrafficBodies } | null = null;
  private ram: Contacts['ram'] = null;
  private bump: Contacts['bump'] = null;
  private spun: Rival[] = [];
  private hits: RoadHit[] = [];
  private lows: ReadonlyMap<RoadBody, number> = new Map();

  constructor(field: () => RoadField | null) {
    super([]);
    this.field = field;
    const { mass, halfWidth, halfLength } = VEHICLES.supercar;
    this.weight = { mass: mass * ROAD_CONTACT.heavier, inertia: mass * (halfWidth * halfWidth + halfLength * halfLength) * ROAD_CONTACT.spread * ROAD_CONTACT.steadier };
    this.me = {
      hull: carHull('player'), ...this.weight, heft: RIVALS.ramMass, low: 0, corridor: null,
      from: { x: Number.NaN, z: 0, yaw: 0 }, x: 0, z: 0, yaw: 0, vx: 0, vz: 0, turn: 0,
    };
  }

  override step(car: CarState, dt: number): boolean {
    const field = this.field();
    this.lift = null;
    if (!field) return false;
    field.advance?.(car, dt);
    const { track, traffic, rivals } = field, relief = track.relief ?? COURSE_RELIEF;
    if (this.bodies?.track !== track) this.bodies = { track, relief, traffic: createTrafficBodies(track, relief) };
    const { me } = this, sailing = field.craft && field.craft.kind !== 'car' ? field.craft : null;
    this.placePlayer(me, car, field, relief, sailing, dt);
    const racers: RoadBody[] = [me], riders = new Map<RoadBody, Rival>(), others: TrafficBody[] = [];
    for (const rival of rivals?.rivals ?? []) {
      if (rival.sunk) continue;
      racers.push(rival.body);
      riders.set(rival.body, rival);
    }
    const stations = [car.distance, ...[...riders.values()].map(({ distance }) => distance)];
    for (const vehicle of traffic?.vehicles ?? []) {
      if (vehicle.hidden || !stations.some((distance) => Math.abs(distance - vehicle.distance) < ROAD_CONTACT.reach)) continue;
      const body = this.bodies.traffic.bodyOf(vehicle, dt);
      if (body) others.push(body);
    }
    const flown = new Set<RoadBody>(sailing ? [me] : []);
    for (const [body, rival] of riders) if (rivals?.aloft(rival)) flown.add(body);
    const all = [...racers, ...others], starts = new Map<RoadBody, Start>(all.map((body) => [body, { x: body.x, z: body.z, yaw: body.yaw, vx: body.vx, vz: body.vz, turn: body.turn }])), stacks: (readonly [RoadBody, RoadBody])[] = [], { lows } = this;
    const knocks = meetAll(all, (a, b) => {
      if (!racers.includes(a) || Math.hypot(a.x - b.x, a.z - b.z) > a.hull.radius + b.hull.radius + ROAD_CONTACT.aware + Math.hypot(a.x - a.from.x - b.x + b.from.x, a.z - a.from.z - b.z + b.from.z)) return false;
      if (flown.has(a) && flown.has(b)) return Math.abs(a.low - b.low) < ROAD_CONTACT.craft.near;
      const gap = heightGap(a, b);
      if (gap > LANDING.near) return false;
      if (gap < 0 && (overlapOf(a.hull, a.from, b.hull, b.from)?.depth ?? 0) < (gap > -LANDING.deepest ? ROAD_CONTACT.brushed : ROAD_CONTACT.stacked)) return true;
      stacks.push([a, b]);
      return false;
    }, dt);
    this.level(flown, starts);
    for (const [a, b] of stacks) {
      const landed = landOn(a, b, (body) => climbOf(body.low, lows.get(body), dt)), rider = landed && riders.get(landed.over);
      if (landed?.lift && landed.over === me) this.lift = landed.lift;
      if (landed?.lift && rider) rivals?.lift(rider, landed.lift);
      const knock = landed ? landed.knock : stopInside(a, b);
      if (knock) knocks.push(knock);
      this.part(a, b, dt);
    }
    this.lows = new Map(all.map((body) => [body, body === me ? this.lift?.y ?? body.low : body.low]));
    const touched = (body: RoadBody): boolean => {
      const start = starts.get(body);
      return start !== undefined && (start.x !== body.x || start.z !== body.z || start.vx !== body.vx || start.vz !== body.vz || start.yaw !== body.yaw);
    };
    for (const [body, rival] of riders) {
      const start = starts.get(body);
      if (!rivals || !start || !touched(body)) continue;
      const mine = knocks.filter(({ a, b }) => a === body || b === body);
      if (flown.has(body)) rivals.nudge(rival, start, mine.reduce((most, { force }) => Math.max(most, force), 0));
      else this.answer(rivals, rival, start, mine);
    }
    for (const body of others) {
      const start = starts.get(body);
      if (start && touched(body)) this.bodies.traffic.settle(body, start, knocks.filter(({ a, b }) => a === body || b === body));
    }
    for (const knock of knocks) this.note(knock, riders, others);
    if (rivals) this.watch(rivals, traffic);
    const moved = touched(me) || this.lift !== null;
    if (moved) this.handBack(car, me, knocks, sailing);
    Object.assign(me.from, { x: me.x, z: me.z, yaw: me.yaw });
    return moved;
  }

  private level(flown: ReadonlySet<RoadBody>, starts: ReadonlyMap<RoadBody, Start>): void {
    for (const body of flown) body.yaw = starts.get(body)?.yaw ?? body.yaw;
    partAll([...flown].flatMap((a, i, all) => all.slice(i + 1).filter((b) => Math.abs(a.low - b.low) < ROAD_CONTACT.craft.near).map((b): readonly [RoadBody, RoadBody] => [a, b])));
  }

  private placePlayer(me: RoadContacts['me'], car: CarState, { track: road, circuit: track = road, bodyY }: RoadField, main: Relief, sailing: Craft | null, dt: number): void {
    const { from } = me, sample = sampleAt(track, car.trackIndex), relief = track.relief ?? main;
    me.x = car.x;
    me.z = car.z;
    me.vx = car.vx;
    me.vz = car.vz;
    me.turn = car.yawRate;
    me.low = bodyY ?? Math.max(0, relief.height(car.progress, car.lateral, 0));
    me.corridor = sailing ? channelCorridor(sample, sample.s, sailing.parts.wings, car.lateral) : corridorAt(track, relief, sample.s, sample, VEHICLES.supercar.halfWidth, false, car.lateral);
    me.hull = sailing ? craftHull('player', sailing.parts) : carHull('player');
    me.mass = sailing ? RIVALS.mass * ROAD_CONTACT.craft.heavier : this.weight.mass;
    me.inertia = sailing ? me.mass * RIVALS.craftInertia : this.weight.inertia;
    if (!(Math.hypot(from.x - car.x, from.z - car.z) < ROAD_CONTACT.jumped)) Object.assign(from, { x: car.x, z: car.z, yaw: car.yaw });
    from.yaw = car.yaw + wrapAngle(from.yaw - car.yaw);
    me.yaw = car.yaw;
    if (sailing) me.turn = (car.yaw - from.yaw) / dt;
  }

  private part(a: RoadBody, b: RoadBody, dt: number): void {
    const out = wayOut(a.hull, a, b.hull, b);
    if (!out) return;
    const step = Math.min(out.depth, ROAD_CONTACT.partSpeed * dt), share = b.mass / (a.mass + b.mass);
    a.x += out.nx * step * share;
    a.z += out.nz * step * share;
    b.x -= out.nx * step * (1 - share);
    b.z -= out.nz * step * (1 - share);
  }

  private answer(rivals: Rivals, rival: Rival, start: Start, knocks: readonly Knock[]): void {
    const { body } = rival, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
    let force = 0, behind = 0, aside = 0, byPlayer = false;
    for (const knock of knocks) {
      const mine = knock.a === body, x = mine ? knock.ax : knock.bx, z = mine ? knock.az : knock.bz, way = mine ? 1 : -1, nx = knock.nx * way, nz = knock.nz * way, along = x * sin + z * cos, across = Math.abs(nx * cos - nz * sin) * knock.force;
      hurt(rival.harm, body.hull, { x: x * cos - z * sin, z: along, nx: nx * cos - nz * sin, nz: nx * sin + nz * cos, force: knock.force, sliding: Math.abs(knock.sliding) });
      byPlayer ||= knock.a === this.me || knock.b === this.me;
      if (knock.force <= force) continue;
      force = knock.force;
      behind = along;
      aside = across;
    }
    const jolt = { turn: body.turn - start.turn, force, behind, aside }, strength = strengthOf(jolt), leaning = !rival.loose && Math.abs(rival.spin) > LOOSE.twitchLean;
    if (strength * LOOSE.fromTurn >= LOOSE.twitchTurn || leaning) {
      const fresh = !rival.loose || rival.loose.phase === 'gather';
      rivals.letLoose(rival, leaning ? Math.max(1, strength) : strength, byPlayer);
      if (fresh && strength >= 1) body.turn = start.turn + kickTurn(jolt.turn, jolt);
    }
    if (rival.loose) {
      rivals.project(rival);
      return;
    }
    rivals.absorb(rival, start, force);
  }

  private note(knock: Knock, riders: ReadonlyMap<RoadBody, Rival>, others: readonly TrafficBody[]): void {
    const { a, b, bx, bz, nx, nz, force, sliding } = knock, rival = riders.get(a) ?? riders.get(b) ?? null, other = riders.get(a) ? riders.get(b) ?? null : null, vehicle = others.find((body) => body === b)?.vehicle ?? null, player = a === this.me;
    this.hits.push({ rival, other, vehicle, player, rail: false, x: b.x + bx, z: b.z + bz, ground: b.low, nx, nz, vx: (a.vx + b.vx) / 2, vz: (a.vz + b.vz) / 2, force, sliding: Math.abs(sliding) });
    if (!player) return;
    if (vehicle && force > (this.ram?.impact ?? 0)) this.ram = { vehicle, impact: force };
    if (rival && force > (this.bump?.closing ?? 0)) this.bump = { rival, closing: force };
  }

  private watch(rivals: Rivals, traffic: Traffic | null): void {
    for (const { rival, x, z, nx, nz, force, sliding } of rivals.grazes) {
      const { body } = rival, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), dx = x - body.x, dz = z - body.z;
      if (force > ROAD_CONTACT.heard) hurt(rival.harm, body.hull, { x: dx * cos - dz * sin, z: dx * sin + dz * cos, nx: nx * cos - nz * sin, nz: nx * sin + nz * cos, force, sliding: 0 });
      this.hits.push({ rival, other: null, vehicle: null, player: false, rail: true, x, z, ground: body.low, nx, nz, vx: body.vx, vz: body.vz, force, sliding });
    }
    for (const rival of rivals.rivals) {
      const { loose } = rival;
      if (!loose?.byPlayer || loose.called || loose.most < LOOSE.called) continue;
      loose.called = true;
      this.spun.push(rival);
    }
    if (traffic) traffic.hazards = rivals.rivals.filter(({ loose, yaw, speed }) => loose && (Math.abs(yaw) > ROAD_CONTACT.hazardYaw || Math.abs(speed) < LOOSE.slow * 2));
  }

  private handBack(car: CarState, me: RoadBody, knocks: readonly Knock[], sailing: Craft | null): void {
    const { slide, turnMost, craft: { bob, bobMost } } = ROAD_CONTACT;
    car.x = me.x;
    car.z = me.z;
    car.vx = me.vx;
    car.vz = me.vz;
    if (sailing) {
      const force = knocks.reduce((most, { a, force: hard }) => (a === me ? Math.max(most, hard) : most), 0);
      if (force > RIVALS.scrapeFrom) sailing.climb += Math.min(bobMost, force * bob);
      return;
    }
    car.yaw = me.yaw;
    car.yawRate = clamp(me.turn, Math.min(car.yawRate, -turnMost), Math.max(car.yawRate, turnMost));
    for (const { a, ax, az, nx, nz, force, sliding } of knocks) {
      if (a !== me) continue;
      const long = Math.hypot(ax, az) || 1;
      if (force > RIVALS.scrapeFrom) strikeCar(car, Math.min(force, RIVALS.hitCap), ax / long, az / long);
      if (Math.abs(sliding) < slide.sliding || force < slide.force) continue;
      car.wallContact = true;
      car.wallNx = -nx;
      car.wallNz = -nz;
    }
  }

  take(): Contacts {
    const { ram, bump, spun, hits } = this;
    this.ram = this.bump = null;
    this.spun = [];
    this.hits = [];
    return { ram, bump, spun, hits };
  }

  forget(): void {
    this.take();
    this.me.from.x = Number.NaN;
  }
}
