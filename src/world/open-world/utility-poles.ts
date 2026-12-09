import * as THREE from 'three';
import { fixtureBox, registerFixture } from '../../../sim/world/roadside-impacts.ts';
import { TOWN_LAMPS } from '../../../sim/world/town-fixtures.ts';
import { onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { thinLines, type LineSegment, type ThinLines } from '../coast/thin-line.ts';
import { hillsHeightAt } from './lush-grass.ts';

export const UTILITY_POLE_MODELS = ['pole-a', 'pole-b'] as const;

export type UtilityPoleModel = typeof UTILITY_POLE_MODELS[number];

export const UTILITY_POLES = {
  seed: 433,
  spacing: 45,
  jitter: 4,
  beyondRoad: 3.4,
  scale: 1.75,
  colliderWidth: 0.39,
  colliderHeight: 6.5,
  lampClearance: 6,
  roadMargin: 1.5,
  blockMargin: 2.5,
  maxSpan: 72,
  wireHeights: [5.84, 4.74, 3.9],
  wireSag: 0.022,
  sagParabola: 4,
  wireWidth: 0.028,
  wireSegments: 14,
  wireColour: [0.106, 0.106, 0.102],
  yawJitter: 0.3,
  transformerShare: 0.3,
  coastAlongShare: 0.8,
  coastFrom: 400,
} as const;

export interface UtilityPole {
  readonly model: UtilityPoleModel;
  readonly road: string;
  readonly s: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

function nearLamp(road: Road, s: number): boolean {
  const spacing = road.kind === 'canyon' ? TOWN_LAMPS.canyonSpacing : TOWN_LAMPS.spacing;
  const phase = ((s - spacing / 2) % spacing + spacing) % spacing;
  return Math.min(phase, spacing - phase) < UTILITY_POLES.lampClearance;
}

function insideBlock(world: World, x: number, z: number): boolean {
  const margin = UTILITY_POLES.blockMargin;
  return world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function poleSide(road: Road, s: number): number | null {
  if (road.kind === 'canyon') return 1;
  if (road.kind !== 'highway') return null;
  const sample = roadSample(road, Math.round(s / road.spacing));
  if (Math.abs(sample.tx) < UTILITY_POLES.coastAlongShare || sample.z < UTILITY_POLES.coastFrom) return null;
  return sample.nz > 0 ? -1 : 1;
}

export function planUtilityPoles(world: World): UtilityPole[] {
  const random = seededRandom(world.map.seed + UTILITY_POLES.seed);
  const poles: UtilityPole[] = [];
  for (const road of world.roads) {
    for (let base = UTILITY_POLES.spacing / 2; base < road.length - UTILITY_POLES.spacing / 2; base += UTILITY_POLES.spacing) {
      const s = base + (random() - 0.5) * 2 * UTILITY_POLES.jitter;
      const model: UtilityPoleModel = random() < UTILITY_POLES.transformerShare ? 'pole-a' : 'pole-b';
      const yawJitter = (random() - 0.5) * UTILITY_POLES.yawJitter;
      const side = poleSide(road, s);
      if (side === null || nearLamp(road, s)) continue;
      const sample = roadSample(road, Math.round(s / road.spacing));
      const lateral = side * (road.halfWidth + UTILITY_POLES.beyondRoad);
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      if (onAnyRoad(world.index, x, z, UTILITY_POLES.roadMargin) || insideBlock(world, x, z)) continue;
      poles.push({ model, road: road.id, s, x, y: hillsHeightAt(world.mounds, x, z), z, yaw: Math.atan2(sample.tx, sample.tz) + Math.PI / 2 + yawJitter });
    }
  }
  return poles;
}

export function wireSpans(poles: readonly UtilityPole[]): (readonly [UtilityPole, UtilityPole])[] {
  const spans: (readonly [UtilityPole, UtilityPole])[] = [];
  for (let i = 1; i < poles.length; i++) {
    const a = poles[i - 1], b = poles[i];
    if (!a || !b || a.road !== b.road || b.s - a.s > UTILITY_POLES.spacing + 2 * UTILITY_POLES.jitter) continue;
    if (Math.hypot(b.x - a.x, b.z - a.z) <= UTILITY_POLES.maxSpan) spans.push([a, b]);
  }
  return spans;
}

export function wireSag(t: number, span: number): number {
  return UTILITY_POLES.sagParabola * UTILITY_POLES.wireSag * span * t * (1 - t);
}

function wireLines(spans: readonly (readonly [UtilityPole, UtilityPole])[]): LineSegment[] {
  const { wireSegments: segments, wireWidth: width, scale } = UTILITY_POLES;
  const lines: LineSegment[] = [];
  for (const [a, b] of spans) {
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    for (const height of UTILITY_POLES.wireHeights) {
      const at = (t: number): [number, number, number] => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + height * scale - wireSag(t, span), a.z + (b.z - a.z) * t];
      for (let i = 0; i < segments; i++) lines.push({ from: at(i / segments), to: at((i + 1) / segments), width });
    }
  }
  return lines;
}

export function polePlacements(poles: readonly UtilityPole[]): SceneryPlacement[] {
  return poles.map((pole) => ({ model: pole.model, x: pole.x, y: pole.y, z: pole.z, yaw: pole.yaw, width: UTILITY_POLES.scale }));
}

export function buildUtilityPoles(world: World): { group: THREE.Group; lines: ThinLines } {
  const poles = planUtilityPoles(world);
  const group = new THREE.Group();
  group.name = 'Utility poles';
  for (const pole of poles) {
    const collider = fixtureBox(pole.x, pole.y, pole.z, pole.yaw, UTILITY_POLES.colliderWidth, UTILITY_POLES.colliderHeight);
    registerFixture(world.roadside, 'support', [collider]);
  }
  const wires = thinLines(wireLines(wireSpans(poles)), UTILITY_POLES.wireColour);
  wires.mesh.name = 'Utility wires';
  wires.mesh.layers.set(UNREFLECTED_LAYER);
  group.add(sceneryModels(polePlacements(poles)), wires.mesh);
  return { group, lines: wires };
}
