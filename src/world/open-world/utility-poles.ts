import * as THREE from 'three';
import { TOWN_LAMPS } from '../../../sim/world/town-fixtures.ts';
import { onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { seededRandom } from '../random.ts';
import { sceneryModels, type SceneryPlacement } from '../scenery-models.ts';
import { hillsHeightAt } from './lush-grass.ts';

export const UTILITY_POLE_MODELS = ['pole-a', 'pole-b'] as const;

export type UtilityPoleModel = typeof UTILITY_POLE_MODELS[number];

export const UTILITY_POLES = {
  seed: 433,
  spacing: 45,
  jitter: 4,
  beyondRoad: 3.4,
  scale: 1.75,
  lampClearance: 6,
  roadMargin: 1.5,
  blockMargin: 2.5,
  maxSpan: 72,
  wireHeights: [5.84, 4.74, 3.9],
  wireSag: 0.022,
  wireRadius: 0.014,
  wireSegments: 14,
  wireSides: 5,
  wireColour: 0x1b1b1a,
  wireRoughness: 0.55,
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
      const yawJitter = (random() - 0.5) * 0.3;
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
    if (!a || !b || a.road !== b.road) continue;
    if (Math.hypot(b.x - a.x, b.z - a.z) <= UTILITY_POLES.maxSpan) spans.push([a, b]);
  }
  return spans;
}

export function wireSag(t: number, span: number): number {
  return 4 * UTILITY_POLES.wireSag * span * t * (1 - t);
}

function wireGeometry(spans: readonly (readonly [UtilityPole, UtilityPole])[]): THREE.BufferGeometry {
  const { wireSegments: segments, wireSides: sides, wireRadius: radius, scale } = UTILITY_POLES;
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  const point = new THREE.Vector3(), next = new THREE.Vector3(), tangent = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), ring = new THREE.Vector3();
  for (const [a, b] of spans) {
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    for (const height of UTILITY_POLES.wireHeights) {
      const first = positions.length / 3;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, u = Math.min(1, (i + 1) / segments);
        point.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t + height * scale - wireSag(t, span), a.z + (b.z - a.z) * t);
        next.set(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u + height * scale - wireSag(u, span), a.z + (b.z - a.z) * u);
        if (i === segments) next.set(b.x - a.x, b.y - a.y, b.z - a.z).add(point);
        tangent.subVectors(next, point).normalize();
        side.set(-tangent.z, 0, tangent.x).normalize();
        up.crossVectors(side, tangent).normalize();
        for (let k = 0; k < sides; k++) {
          const angle = (k / sides) * Math.PI * 2;
          ring.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle));
          positions.push(point.x + ring.x * radius, point.y + ring.y * radius, point.z + ring.z * radius);
          normals.push(ring.x, ring.y, ring.z);
        }
      }
      for (let i = 0; i < segments; i++) {
        for (let k = 0; k < sides; k++) {
          const a0 = first + i * sides + k, a1 = first + i * sides + (k + 1) % sides;
          const b0 = a0 + sides, b1 = a1 + sides;
          indices.push(a0, b0, a1, a1, b0, b1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function polePlacements(poles: readonly UtilityPole[]): SceneryPlacement[] {
  return poles.map((pole) => ({ model: pole.model, x: pole.x, y: pole.y, z: pole.z, yaw: pole.yaw, width: UTILITY_POLES.scale }));
}

export function buildUtilityPoles(world: World): THREE.Group {
  const poles = planUtilityPoles(world);
  const group = new THREE.Group();
  group.name = 'Utility poles';
  const wires = new THREE.Mesh(wireGeometry(wireSpans(poles)), new THREE.MeshStandardMaterial({ color: UTILITY_POLES.wireColour, roughness: UTILITY_POLES.wireRoughness }));
  wires.castShadow = true;
  wires.name = 'Utility wires';
  group.add(sceneryModels(polePlacements(poles)), wires);
  return group;
}
