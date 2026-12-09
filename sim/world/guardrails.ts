import { indexRoads, onAnyRoad, type Road, type RoadIndex } from './roads.ts';
import { hullReach, type Footprint } from './vehicle-contact.ts';
import type { World } from './world.ts';

export const RAIL_BEAM = { low: 0.46, height: 0.345, halfWidth: 0.045 } as const;

export const CANYON_RAIL = {
  minCurvature: 1 / 70,
  turnReachSamples: 3,
  leadMetres: 18,
  minRunMetres: 30,
  offset: 0.55,
  blockMargin: 1.5,
  roadMargin: 1,
  endFlareMetres: 7.6,
  endFlareOut: 0.9,
  endDrop: 0.18,
  flareFloor: 0.35,
} as const;

export interface GuardrailRun {
  readonly road: Road;
  readonly side: -1 | 1;
  readonly from: number;
  readonly to: number;
}

function outsideOfTurn(road: Road, i: number): -1 | 1 | 0 {
  const reach = CANYON_RAIL.turnReachSamples;
  const before = road.samples[Math.max(0, i - reach)];
  const after = road.samples[Math.min(road.samples.length - 1, i + reach)];
  const here = road.samples[i];
  if (!before || !after || !here || Math.abs(here.curvature) < CANYON_RAIL.minCurvature) return 0;
  const bend = (after.tx - before.tx) * here.nx + (after.tz - before.tz) * here.nz;
  if (bend === 0) return 0;
  return bend > 0 ? -1 : 1;
}

function clear(world: Pick<World, 'blocks'>, others: RoadIndex, x: number, z: number): boolean {
  const margin = CANYON_RAIL.blockMargin;
  if (world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin)) return false;
  return onAnyRoad(others, x, z, CANYON_RAIL.roadMargin) === null;
}

export function railPoint(road: Road, side: -1 | 1, i: number): { x: number; z: number } | null {
  const sample = road.samples[i];
  if (!sample) return null;
  const lateral = side * (road.halfWidth + CANYON_RAIL.offset);
  return { x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral };
}

export function planGuardrails(world: Pick<World, 'roads' | 'blocks'>): GuardrailRun[] {
  const runs: GuardrailRun[] = [];
  for (const road of world.roads) {
    if (road.kind !== 'canyon') continue;
    const others = indexRoads(world.roads.filter((other) => other !== road));
    const lead = Math.round(CANYON_RAIL.leadMetres / road.spacing);
    const minRun = Math.round(CANYON_RAIL.minRunMetres / road.spacing);
    for (const side of [-1, 1] as const) {
      const wanted = new Array<boolean>(road.samples.length).fill(false);
      road.samples.forEach((_, i) => {
        if (outsideOfTurn(road, i) !== side) return;
        for (let j = Math.max(0, i - lead); j <= Math.min(road.samples.length - 1, i + lead); j++) wanted[j] = true;
      });
      let start = -1;
      for (let i = 0; i <= road.samples.length; i++) {
        const point = i < road.samples.length ? railPoint(road, side, i) : null;
        const keep = wanted[i] === true && point !== null && clear(world, others, point.x, point.z);
        if (keep && start < 0) start = i;
        if (!keep && start >= 0) {
          if (i - start >= minRun) runs.push({ road, side, from: start, to: i - 1 });
          start = -1;
        }
      }
    }
  }
  return runs;
}

export function railEndShare(run: GuardrailRun, i: number): number {
  const metres = Math.min(i - run.from, run.to - i) * run.road.spacing;
  const t = Math.min(1, metres / CANYON_RAIL.endFlareMetres);
  return t * t * (3 - 2 * t);
}

export function railFlareHeight(share: number): number {
  return CANYON_RAIL.flareFloor + (1 - CANYON_RAIL.flareFloor) * share;
}

export function railBeamLift(share: number): number {
  return RAIL_BEAM.low * share - CANYON_RAIL.endDrop * (1 - share);
}

export interface RailBarrier {
  readonly x: number; readonly z: number; readonly yaw: number;
  readonly halfWidth: number; readonly halfLength: number;
  readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number;
  readonly minY: number; readonly maxY: number;
}

export interface RailSweep {
  readonly fromX: number; readonly fromZ: number; readonly fromY: number;
  readonly toX: number; readonly toZ: number; readonly toY: number;
}

export interface RailHit { readonly time: number; readonly nx: number; readonly nz: number }

const RAIL_COLLISION = { seam: 0.025, minHeight: 0.02, epsilon: 1e-8 } as const;

function railStation(run: GuardrailRun, i: number): { x: number; z: number; low: number; high: number } | null {
  const sample = run.road.samples[i];
  if (!sample) return null;
  const share = railEndShare(run, i);
  const offset = run.side * (run.road.halfWidth + CANYON_RAIL.offset + (1 - share) * CANYON_RAIL.endFlareOut);
  const low = railBeamLift(share);
  return { x: sample.x + sample.nx * offset, z: sample.z + sample.nz * offset, low, high: low + RAIL_BEAM.height * railFlareHeight(share) };
}

export function guardrailBarriers(runs: readonly GuardrailRun[]): RailBarrier[] {
  const barriers: RailBarrier[] = [];
  for (const run of runs) for (let i = run.from; i < run.to; i++) {
    const from = railStation(run, i), to = railStation(run, i + 1);
    if (!from || !to) continue;
    const maxY = Math.max(from.high, to.high);
    if (maxY < RAIL_COLLISION.minHeight) continue;
    const dx = to.x - from.x, dz = to.z - from.z;
    const pad = RAIL_BEAM.halfWidth + RAIL_COLLISION.seam;
    barriers.push({
      x: (from.x + to.x) / 2, z: (from.z + to.z) / 2, yaw: Math.atan2(dx, dz),
      halfWidth: RAIL_BEAM.halfWidth, halfLength: Math.hypot(dx, dz) / 2 + RAIL_COLLISION.seam,
      minY: Math.max(0, Math.min(from.low, to.low)), maxY,
      minX: Math.min(from.x, to.x) - pad, maxX: Math.max(from.x, to.x) + pad,
      minZ: Math.min(from.z, to.z) - pad, maxZ: Math.max(from.z, to.z) + pad,
    });
  }
  return barriers;
}

export function sweepRailBarrier(rail: RailBarrier, sweep: RailSweep, body: Footprint, height: number): RailHit | null {
  const { fromX, fromY, fromZ, toX, toY, toZ } = sweep;
  let time = 0, end = 1, nx = 0, nz = 0;
  const intersect = (value: number, motion: number, min: number, max: number, ux: number, uz: number): boolean => {
    if (Math.abs(motion) < RAIL_COLLISION.epsilon) return value > min && value < max;
    const one = (min - value) / motion, two = (max - value) / motion;
    const entry = Math.min(one, two);
    if (entry >= time) {
      time = entry;
      const sign = motion > 0 ? -1 : 1;
      nx = sign * ux;
      nz = sign * uz;
    }
    end = Math.min(end, Math.max(one, two));
    return time < end;
  };
  if (!intersect(fromY, toY - fromY, rail.minY - height, rail.maxY, 0, 0)) return null;
  for (const yaw of [rail.yaw, body.yaw]) {
    const x = Math.sin(yaw), z = Math.cos(yaw);
    for (const [ux, uz] of [[x, z], [z, -x]] as const) {
      const reach = hullReach(rail, ux, uz) + hullReach(body, ux, uz);
      const start = (fromX - rail.x) * ux + (fromZ - rail.z) * uz;
      const motion = (toX - fromX) * ux + (toZ - fromZ) * uz;
      if (!intersect(start, motion, -reach, reach, ux, uz)) return null;
    }
  }
  return nx === 0 && nz === 0 ? null : { time, nx, nz };
}
