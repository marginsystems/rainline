import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { beachHeightAt, sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { between, seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import type { BeachAccess } from './beachfront.ts';
import { lodShadowDecals, type ShadowSpot } from './shadow-decals.ts';

export const BEACH_PROP_MODELS = ['driftwood-a', 'cobbles-a', 'shore-rock-a'] as const;

export type BeachPropModel = typeof BEACH_PROP_MODELS[number];

export interface BeachPropRule {
  readonly chance: number;
  readonly band: readonly [number, number];
  readonly scale: readonly [number, number];
  readonly yawJitter: number;
  readonly sinkShare: number;
}

export const BEACH_DRESSING = {
  seed: 571,
  stationMetres: 14,
  dryLift: -0.03,
  wetMetres: 6,
  minDryMetres: 4,
  towelClearance: 4,
  accessClearance: 3,
  blockMargin: 3,
  roadMargin: 2,
  shoreSlopeHalfSpan: 1,
  shoreSlopeSpan: 2,
  halfWidthShare: 0.5,
  shadowOpacity: 0.55,
  shadowLift: 0.02,
  heights: { 'driftwood-a': 1.055, 'cobbles-a': 0.535, 'shore-rock-a': 1.398 },
  shadowReach: { 'driftwood-a': 7.698 },
  rules: {
    'driftwood-a': { chance: 0.17, band: [7, 24], scale: [0.55, 1.05], yawJitter: 0.7, sinkShare: 0.22 },
    'cobbles-a': { chance: 0.11, band: [1.5, 8], scale: [0.7, 1.3], yawJitter: Math.PI, sinkShare: 0.3 },
    'shore-rock-a': { chance: 0.035, band: [-3, 2.5], scale: [0.85, 1.35], yawJitter: 0.35, sinkShare: 0.18 },
  },
  alongShore: { 'driftwood-a': 0, 'cobbles-a': 0, 'shore-rock-a': Math.PI / 2 },
} as const;

export interface BeachProp {
  readonly model: BeachPropModel;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

export interface BeachKeepOut {
  readonly towels: readonly { readonly x: number; readonly z: number }[];
  readonly access: readonly BeachAccess[];
}

export function sandHeight(world: World, x: number, z: number, seaLevel: number): number {
  const shore = shoreAt(world.map, x);
  if (z >= shore) return seaLevel;
  const wetFrom = shore - BEACH_DRESSING.wetMetres;
  const dry = (at: number): number => beachHeightAt(world, x, at) + BEACH_DRESSING.dryLift;
  if (z <= wetFrom) return dry(z);
  return lerp(dry(wetFrom), seaLevel, (z - wetFrom) / BEACH_DRESSING.wetMetres);
}

function shoreYaw(world: World, x: number): number {
  const half = BEACH_DRESSING.shoreSlopeHalfSpan;
  return -Math.atan((shoreAt(world.map, x + half) - shoreAt(world.map, x - half)) / BEACH_DRESSING.shoreSlopeSpan);
}

function blocked(world: World, x: number, z: number, keepOut: BeachKeepOut): boolean {
  const margin = BEACH_DRESSING.blockMargin;
  if (world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin)) return true;
  if (keepOut.access.some((path) => Math.abs(x - path.x) < path.width * BEACH_DRESSING.halfWidthShare + BEACH_DRESSING.accessClearance)) return true;
  if (keepOut.towels.some((towel) => Math.hypot(towel.x - x, towel.z - z) < BEACH_DRESSING.towelClearance)) return true;
  return onAnyRoad(world.index, x, z, BEACH_DRESSING.roadMargin) !== null;
}

export function planBeachProps(world: World, keepOut: BeachKeepOut): BeachProp[] {
  const random = seededRandom(world.map.seed + BEACH_DRESSING.seed);
  const props: BeachProp[] = [];
  const { minX, maxX } = world.map.bounds;
  for (let base = minX; base <= maxX; base += BEACH_DRESSING.stationMetres) {
    for (const model of BEACH_PROP_MODELS) {
      const rule: BeachPropRule = BEACH_DRESSING.rules[model];
      const roll = random(), x = base + random() * BEACH_DRESSING.stationMetres;
      const back = between(random, ...rule.band), scale = between(random, ...rule.scale), turn = between(random, -rule.yawJitter, rule.yawJitter);
      if (roll > rule.chance) continue;
      const shore = shoreAt(world.map, x), verge = sandStartAt(world, x);
      const z = shore - back;
      if (x > maxX || z < verge + BEACH_DRESSING.minDryMetres || blocked(world, x, z, keepOut)) continue;
      props.push({ model, x, z, yaw: shoreYaw(world, x) + BEACH_DRESSING.alongShore[model] + turn, scale });
    }
  }
  return props;
}

export function beachPropPlacements(world: World, props: readonly BeachProp[], seaLevel: number): SceneryPlacement[] {
  return props.map((prop) => ({
    model: prop.model,
    x: prop.x,
    y: sandHeight(world, prop.x, prop.z, seaLevel) - BEACH_DRESSING.heights[prop.model] * prop.scale * BEACH_DRESSING.rules[prop.model].sinkShare,
    z: prop.z,
    yaw: prop.yaw,
    width: prop.scale,
  }));
}

export function beachPropShadows(world: World, props: readonly BeachProp[], seaLevel: number): ShadowSpot[] {
  const spots: ShadowSpot[] = [];
  for (const prop of props) {
    if (prop.model !== 'driftwood-a') continue;
    spots.push({
      model: prop.model,
      x: prop.x,
      y: sandHeight(world, prop.x, prop.z, seaLevel) + BEACH_DRESSING.shadowLift,
      z: prop.z,
      yaw: prop.yaw,
      reach: BEACH_DRESSING.shadowReach[prop.model] * prop.scale,
    });
  }
  return spots;
}

export function buildBeachDressing(world: World, keepOut: BeachKeepOut, seaLevel: number): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const props = planBeachProps(world, keepOut);
  const group = new THREE.Group();
  group.name = 'Malibu beach driftwood and rocks';
  const placements = beachPropPlacements(world, props, seaLevel);
  const driftwood = placements.filter((placement) => placement.model === 'driftwood-a');
  const placed = beachPropShadows(world, props, seaLevel).flatMap((shadow, i) => {
    const placement = driftwood[i];
    return placement ? [{ placement, shadow }] : [];
  });
  const shadows = lodShadowDecals(placed, BEACH_DRESSING.shadowOpacity);
  group.add(sceneryModels(placements), shadows.group);
  return { group, overlays: shadows.overlays };
}
