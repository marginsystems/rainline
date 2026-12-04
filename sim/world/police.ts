import { strikeCar, type CarState } from '../car.ts';
import { clamp, wrapAngle } from '../math.ts';
import { roadIndexAt, roadSample, type Road } from './roads.ts';
import { nearestRoadTo, pushOutOfBlocks, type World } from './world.ts';

export type CopMode = 'patrol' | 'chase' | 'returning' | 'wrecked';

export interface Cop {
  readonly id: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  mode: CopMode;
  road: Road;
  s: number;
  dir: 1 | -1;
  health: number;
  wreckSeconds: number;
  hitCooldown: number;
  reverseSeconds: number;
  stuckSeconds: number;
  readonly home: { readonly road: Road; readonly s: number };
}

export interface Heat {
  level: number;
  points: number;
  chaseSeconds: number;
  nextEscalation: number;
  evadeSeconds: number;
  bustSeconds: number;
}

export interface Police {
  readonly cops: Cop[];
  readonly heat: Heat;
  nextId: number;
}

export type Crime = 'hit-cop' | 'wrecked-cop' | 'hit-traffic' | 'speeding' | 'jump' | 'chase';

export type PoliceEvent =
  | { readonly kind: 'wanted'; readonly level: number; readonly crime: Crime }
  | { readonly kind: 'heat'; readonly points: number; readonly crime: Crime }
  | { readonly kind: 'cop-hit'; readonly cop: Cop; readonly impact: number }
  | { readonly kind: 'cop-wrecked'; readonly cop: Cop }
  | { readonly kind: 'escaped'; readonly level: number }
  | { readonly kind: 'busted' };

export const POLICE = {
  patrolSpeed: 13,
  laneShare: 0.45,
  chaseSpeeds: [0, 36, 41, 46, 51, 57],
  maxChasers: [0, 2, 3, 4, 5, 6],
  maxCops: 14,
  accel: 16,
  brake: 26,
  cornerSpeed: 16,
  sharpTurn: 1.1,
  turnRate: 2.3,
  lead: 0.5,
  rammingGap: 14,
  rammingExtraSpeed: 1.5,
  backOffShare: 0.8,
  radius: 1.3,
  bodyOffsets: [1.2, -1.2],
  contactGap: 3.3,
  copSeparationGap: 3.2,
  copSeparationShare: 0.5,
  restitution: 0.3,
  shoveShare: 0.4,
  playerPushShare: 0.35,
  hitFrom: 3,
  hardHit: 9,
  health: 3,
  hitCooldownSeconds: 1.2,
  wreckSeconds: 25,
  sightRange: 150,
  sightPerLevel: 15,
  evadeSeconds: 7,
  evadePerLevel: 2,
  bustRadius: 8,
  bustSpeed: 9,
  bustSeconds: 4,
  bustRecovery: 1.2,
  bustMaxCops: 3,
  bustTouchBonus: 1,
  bustTouchGap: 4,
  speedingSpeed: 42,
  speedingRange: 26,
  witnessRange: 70,
  spawnBehind: [170, 260],
  spawnAheadShare: 0.25,
  leashMetres: 420,
  recruitRange: 650,
  stuckSpeed: 2.5,
  stuckSeconds: 1.6,
  reverseSeconds: 1.1,
  reverseSpeed: -8,
  rejoinMetres: 4,
  escalateEverySeconds: 25,
  thresholds: [1, 5, 11, 19, 30],
  points: { 'hit-cop': 1, 'wrecked-cop': 4, 'hit-traffic': 1, speeding: 1, jump: 1, chase: 2 } satisfies Record<Crime, number>,
} as const;

export function levelFor(points: number): number {
  let level = 0;
  for (const threshold of POLICE.thresholds) if (points >= threshold) level++;
  return level;
}

export const sightRange = (level: number): number => POLICE.sightRange + POLICE.sightPerLevel * level;
export const evadeNeeded = (level: number): number => POLICE.evadeSeconds + POLICE.evadePerLevel * level;

function patrolPose(cop: Cop): void {
  const index = roadIndexAt(cop.road, cop.s);
  const sample = roadSample(cop.road, index);
  const lateral = -cop.dir * cop.road.halfWidth * POLICE.laneShare;
  cop.x = sample.x + sample.nx * lateral;
  cop.z = sample.z + sample.nz * lateral;
  cop.yaw = Math.atan2(sample.tx * cop.dir, sample.tz * cop.dir);
}

function makeCop(police: Police, road: Road, s: number, dir: 1 | -1): Cop {
  const cop: Cop = {
    id: police.nextId++, x: 0, z: 0, yaw: 0, speed: POLICE.patrolSpeed, mode: 'patrol', road, s, dir, health: POLICE.health,
    wreckSeconds: 0, hitCooldown: 0, reverseSeconds: 0, stuckSeconds: 0, home: { road, s },
  };
  patrolPose(cop);
  return cop;
}

export function createPolice(world: World): Police {
  const police: Police = { cops: [], heat: { level: 0, points: 0, chaseSeconds: 0, nextEscalation: POLICE.escalateEverySeconds, evadeSeconds: 0, bustSeconds: 0 }, nextId: 1 };
  world.map.patrols.forEach((patrol, i) => {
    const road = world.roads.find((candidate) => candidate.id === patrol.road);
    if (road) police.cops.push(makeCop(police, road, patrol.at, i % 2 === 0 ? 1 : -1));
  });
  return police;
}

export function clearHeat(police: Police, world: World, player: { x: number; z: number }): void {
  const heat = police.heat;
  heat.level = 0;
  heat.points = 0;
  heat.chaseSeconds = 0;
  heat.nextEscalation = POLICE.escalateEverySeconds;
  heat.evadeSeconds = 0;
  heat.bustSeconds = 0;
  for (const cop of police.cops) {
    if (cop.mode !== 'chase') continue;
    const home = roadSample(cop.home.road, roadIndexAt(cop.home.road, cop.home.s));
    const unseen = Math.hypot(cop.x - player.x, cop.z - player.z) > sightRange(0) && Math.hypot(home.x - player.x, home.z - player.z) > sightRange(0);
    if (unseen) sendHome(cop);
    else cop.mode = 'returning';
  }
  police.cops.splice(0, police.cops.length, ...police.cops.filter((cop) => cop.id <= world.map.patrols.length || cop.mode === 'returning' || cop.mode === 'wrecked'));
}

function sendHome(cop: Cop): void {
  cop.mode = 'patrol';
  cop.road = cop.home.road;
  cop.s = cop.home.s;
  cop.speed = POLICE.patrolSpeed;
  cop.health = POLICE.health;
  cop.reverseSeconds = 0;
  cop.stuckSeconds = 0;
  patrolPose(cop);
}

export function reportCrime(police: Police, crime: Crime, witnessed: boolean): PoliceEvent | null {
  const heat = police.heat;
  if (heat.level === 0 && !witnessed) return null;
  heat.points += POLICE.points[crime];
  const level = Math.max(1, levelFor(heat.points));
  if (heat.level === 0) heat.points = Math.max(heat.points, POLICE.thresholds[0]);
  heat.evadeSeconds = 0;
  if (level > heat.level) {
    heat.level = level;
    return { kind: 'wanted', level, crime };
  }
  return { kind: 'heat', points: heat.points, crime };
}

export function copWitnesses(police: Police, x: number, z: number, range: number = POLICE.witnessRange): boolean {
  return police.cops.some((cop) => cop.mode !== 'wrecked' && Math.hypot(cop.x - x, cop.z - z) < range);
}

function stepPatrol(cop: Cop, dt: number): void {
  cop.speed = POLICE.patrolSpeed;
  cop.s += cop.dir * cop.speed * dt;
  if (cop.road.closed) cop.s = ((cop.s % cop.road.length) + cop.road.length) % cop.road.length;
  else if (cop.s > cop.road.length - 2) { cop.s = cop.road.length - 2; cop.dir = -1; }
  else if (cop.s < 2) { cop.s = 2; cop.dir = 1; }
  patrolPose(cop);
}

function drive(cop: Cop, world: World, targetX: number, targetZ: number, targetSpeed: number, pinning: boolean, dt: number): void {
  if (cop.reverseSeconds > 0) {
    cop.reverseSeconds -= dt;
    cop.speed = Math.max(POLICE.reverseSpeed, cop.speed - POLICE.brake * dt);
  } else {
    const want = Math.atan2(targetX - cop.x, targetZ - cop.z);
    const turn = wrapAngle(want - cop.yaw);
    const maxTurn = POLICE.turnRate * dt * clamp(Math.abs(cop.speed) / 8, 0.25, 1);
    cop.yaw = wrapAngle(cop.yaw + clamp(turn, -maxTurn, maxTurn));
    const goal = Math.abs(turn) > POLICE.sharpTurn ? Math.min(targetSpeed, POLICE.cornerSpeed) : targetSpeed;
    cop.speed = cop.speed < goal ? Math.min(goal, cop.speed + POLICE.accel * dt) : Math.max(goal, cop.speed - POLICE.brake * dt);
  }
  const fx = Math.sin(cop.yaw), fz = Math.cos(cop.yaw);
  cop.x += fx * cop.speed * dt;
  cop.z += fz * cop.speed * dt;
  let blocked = false;
  for (const offset of POLICE.bodyOffsets) {
    const push = pushOutOfBlocks(world, cop.x + fx * offset, cop.z + fz * offset, POLICE.radius);
    if (!push) continue;
    cop.x += push.x;
    cop.z += push.z;
    blocked = true;
  }
  if (blocked && Math.abs(cop.speed) > POLICE.stuckSpeed) cop.speed *= 0.6;
  cop.stuckSeconds = Math.abs(cop.speed) < POLICE.stuckSpeed && cop.reverseSeconds <= 0 && !pinning ? cop.stuckSeconds + dt : 0;
  if (cop.stuckSeconds > POLICE.stuckSeconds) {
    cop.stuckSeconds = 0;
    cop.reverseSeconds = POLICE.reverseSeconds;
  }
}

function spawnChaser(police: Police, world: World, car: CarState, random: () => number): Cop | null {
  const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
  for (let attempt = 0; attempt < 12; attempt++) {
    const ahead = random() < POLICE.spawnAheadShare;
    const distance = POLICE.spawnBehind[0] + (POLICE.spawnBehind[1] - POLICE.spawnBehind[0]) * random();
    const angle = (random() - 0.5) * 1.6 + (ahead ? 0 : Math.PI);
    const x = car.x + (fx * Math.cos(angle) + fz * Math.sin(angle)) * distance;
    const z = car.z + (fz * Math.cos(angle) - fx * Math.sin(angle)) * distance;
    const hit = nearestRoadTo(world, x, z);
    if (!hit) continue;
    const sample = roadSample(hit.road, hit.index);
    if (Math.hypot(sample.x - car.x, sample.z - car.z) < POLICE.spawnBehind[0] * 0.8) continue;
    const cop = makeCop(police, hit.road, sample.s, 1);
    cop.mode = 'chase';
    cop.yaw = Math.atan2(car.x - cop.x, car.z - cop.z);
    cop.speed = POLICE.chaseSpeeds[1] ?? POLICE.patrolSpeed;
    police.cops.push(cop);
    return cop;
  }
  return null;
}

function staffChase(police: Police, world: World, car: CarState, random: () => number): void {
  const want = POLICE.maxChasers[police.heat.level] ?? 0;
  let chasing = police.cops.filter((cop) => cop.mode === 'chase').length;
  const idle = police.cops
    .filter((cop) => cop.mode === 'patrol' || cop.mode === 'returning')
    .map((cop) => ({ cop, d: Math.hypot(cop.x - car.x, cop.z - car.z) }))
    .filter((entry) => entry.d < POLICE.recruitRange)
    .sort((a, b) => a.d - b.d);
  for (const { cop } of idle) {
    if (chasing >= want) break;
    cop.mode = 'chase';
    chasing++;
  }
  while (chasing < want && police.cops.length < POLICE.maxCops) {
    if (!spawnChaser(police, world, car, random)) break;
    chasing++;
  }
}

function touchPlayer(cop: Cop, car: CarState): number {
  const dx = car.x - cop.x, dz = car.z - cop.z;
  const d = Math.hypot(dx, dz);
  if (d >= POLICE.contactGap || d < 1e-6) return 0;
  const nx = dx / d, nz = dz / d;
  const overlap = POLICE.contactGap - d;
  car.x += nx * overlap * POLICE.playerPushShare;
  car.z += nz * overlap * POLICE.playerPushShare;
  cop.x -= nx * overlap * (1 - POLICE.playerPushShare);
  cop.z -= nz * overlap * (1 - POLICE.playerPushShare);
  const copVx = Math.sin(cop.yaw) * cop.speed, copVz = Math.cos(cop.yaw) * cop.speed;
  const closing = (copVx - car.vx) * nx + (copVz - car.vz) * nz;
  if (closing <= 0) return 0;
  const exchange = closing * (1 + POLICE.restitution) * 0.5;
  car.vx += nx * exchange * POLICE.shoveShare;
  car.vz += nz * exchange * POLICE.shoveShare;
  const copAlong = Math.sin(cop.yaw) * nx + Math.cos(cop.yaw) * nz;
  cop.speed -= copAlong * exchange;
  if (cop.hitCooldown <= 0) strikeCar(car, closing, -nx, -nz);
  return closing;
}

function separateCops(cops: readonly Cop[], world: World): void {
  const gap = POLICE.copSeparationGap;
  const gapSq = gap * gap;
  for (let i = 0; i < cops.length; i++) {
    const a = cops[i];
    if (!a || (a.mode !== 'chase' && a.mode !== 'returning')) continue;
    for (let j = i + 1; j < cops.length; j++) {
      const b = cops[j];
      if (!b || (b.mode !== 'chase' && b.mode !== 'returning')) continue;
      const dx = b.x - a.x, dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= gapSq) continue;
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-4 ? dx / dist : Math.cos(a.yaw);
      const nz = dist > 1e-4 ? dz / dist : -Math.sin(a.yaw);
      const push = (gap - dist) * POLICE.copSeparationShare;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      for (const cop of [a, b]) {
        const fx = Math.sin(cop.yaw), fz = Math.cos(cop.yaw);
        for (const offset of POLICE.bodyOffsets) {
          const out = pushOutOfBlocks(world, cop.x + fx * offset, cop.z + fz * offset, POLICE.radius);
          if (!out) continue;
          cop.x += out.x;
          cop.z += out.z;
        }
      }
    }
  }
}

export function stepPolice(police: Police, world: World, car: CarState, dt: number, random: () => number): PoliceEvent[] {
  const events: PoliceEvent[] = [];
  const heat = police.heat;
  let leashed: Cop[] | null = null;
  for (const cop of police.cops) {
    cop.hitCooldown = Math.max(0, cop.hitCooldown - dt);
    if (cop.mode === 'wrecked') {
      cop.speed *= Math.exp(-3 * dt);
      cop.x += Math.sin(cop.yaw) * cop.speed * dt;
      cop.z += Math.cos(cop.yaw) * cop.speed * dt;
      cop.wreckSeconds += dt;
      if (cop.wreckSeconds > POLICE.wreckSeconds && Math.hypot(cop.x - car.x, cop.z - car.z) > sightRange(heat.level)) {
        if (cop.id > world.map.patrols.length) {
          if (!leashed) leashed = [cop];
          else leashed.push(cop);
          continue;
        }
        cop.wreckSeconds = 0;
        sendHome(cop);
      }
      continue;
    }
    if (cop.mode === 'patrol') stepPatrol(cop, dt);
    else if (cop.mode === 'returning') {
      const target = roadSample(cop.road, roadIndexAt(cop.road, cop.s));
      drive(cop, world, target.x, target.z, POLICE.patrolSpeed, false, dt);
      if (Math.hypot(target.x - cop.x, target.z - cop.z) < POLICE.rejoinMetres) {
        if (cop.id > world.map.patrols.length) {
          if (!leashed) leashed = [cop];
          else leashed.push(cop);
          continue;
        }
        cop.mode = 'patrol';
      }
    } else {
      const gap = Math.hypot(car.x - cop.x, car.z - cop.z);
      const top = POLICE.chaseSpeeds[heat.level] ?? POLICE.patrolSpeed;
      const closeIn = gap < POLICE.rammingGap ? Math.min(top, car.speed + POLICE.rammingExtraSpeed) : top;
      const speed = cop.hitCooldown > 0 ? Math.min(closeIn, car.speed * POLICE.backOffShare) : closeIn;
      drive(cop, world, car.x + car.vx * POLICE.lead, car.z + car.vz * POLICE.lead, speed, gap < POLICE.bustRadius, dt);
      if (gap > POLICE.leashMetres && cop.id > world.map.patrols.length) {
        if (!leashed) leashed = [cop];
        else leashed.push(cop);
        continue;
      }
    }
    const impact = touchPlayer(cop, car);
    if (impact < POLICE.hitFrom || cop.hitCooldown > 0) continue;
    cop.hitCooldown = POLICE.hitCooldownSeconds;
    events.push({ kind: 'cop-hit', cop, impact });
    if (impact > POLICE.hardHit) cop.health--;
    if (cop.health <= 0) {
      cop.mode = 'wrecked';
      cop.wreckSeconds = 0;
      events.push({ kind: 'cop-wrecked', cop });
      const wrecked = reportCrime(police, 'wrecked-cop', true);
      if (wrecked) events.push(wrecked);
    } else {
      const playerAtFault = car.speed > Math.abs(cop.speed) || heat.level === 0;
      const hit = playerAtFault ? reportCrime(police, 'hit-cop', true) : null;
      if (hit) events.push(hit);
      if (cop.mode === 'patrol' && heat.level > 0) cop.mode = 'chase';
    }
  }
  if (leashed) {
    const drop = new Set(leashed);
    police.cops.splice(0, police.cops.length, ...police.cops.filter((cop) => !drop.has(cop)));
  }
  separateCops(police.cops, world);
  if (heat.level === 0) {
    if (car.speed > POLICE.speedingSpeed && copWitnesses(police, car.x, car.z, POLICE.speedingRange)) {
      const caught = reportCrime(police, 'speeding', true);
      if (caught) events.push(caught);
    }
    return events;
  }
  staffChase(police, world, car, random);
  heat.chaseSeconds += dt;
  if (heat.chaseSeconds >= heat.nextEscalation) {
    heat.nextEscalation += POLICE.escalateEverySeconds;
    const escalated = reportCrime(police, 'chase', true);
    if (escalated) events.push(escalated);
  }
  const range = sightRange(heat.level);
  const chasers = police.cops.filter((cop) => cop.mode === 'chase');
  const seen = chasers.some((cop) => Math.hypot(cop.x - car.x, cop.z - car.z) < range);
  heat.evadeSeconds = seen ? 0 : heat.evadeSeconds + dt;
  const rate = bustRate(chasers, car);
  heat.bustSeconds = rate > 0 ? heat.bustSeconds + rate * dt : Math.max(0, heat.bustSeconds - POLICE.bustRecovery * dt);
  if (heat.bustSeconds >= POLICE.bustSeconds) {
    clearHeat(police, world, car);
    events.push({ kind: 'busted' });
  } else if (heat.evadeSeconds >= evadeNeeded(heat.level)) {
    events.push({ kind: 'escaped', level: heat.level });
    clearHeat(police, world, car);
  }
  return events;
}

export function bustRate(chasers: readonly Cop[], car: CarState): number {
  if (car.speed >= POLICE.bustSpeed) return 0;
  let near = 0, touching = false;
  for (const cop of chasers) {
    const gap = Math.hypot(cop.x - car.x, cop.z - car.z);
    if (gap < POLICE.bustRadius) near++;
    if (gap < POLICE.bustTouchGap) touching = true;
  }
  if (near === 0) return 0;
  return Math.min(near, POLICE.bustMaxCops) + (touching ? POLICE.bustTouchBonus : 0);
}

export function evadeShare(police: Police): number {
  return police.heat.level === 0 ? 0 : clamp(police.heat.evadeSeconds / evadeNeeded(police.heat.level), 0, 1);
}

export function bustShare(police: Police): number {
  return clamp(police.heat.bustSeconds / POLICE.bustSeconds, 0, 1);
}
