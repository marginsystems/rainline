import * as THREE from 'three';
import { indexRoads, onAnyRoad, type Road, type RoadIndex } from '../../../sim/world/roads.ts';
import { sandStartAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { surfaceMaps } from '../surfaces.ts';
import { TRACK_LOOK } from '../track-mesh.ts';

export const SAND_DRIFT = {
  step: 1,
  probe: 2.5,
  reach: [0.6, 3.2],
  fanMetres: [41, 13, 5.3],
  fanWeights: [0.55, 0.3, 0.15],
  fanStart: 0.2,
  fanShape: 1.4,
  rows: [[1.1, 0], [0.4, 1], [0, 1], [-0.3, 0.92], [-0.65, 0.55], [-1, 0]],
  lift: 0.017,
  blockMargin: 1,
  tileMetres: 7.2,
  grainScale: 9,
  edgeSoftness: 0.06,
  dustScale: 31,
  dust: 0.55,
  thinShade: 0.82,
  colour: 0xe2d5be,
  roughness: 0.96,
} as const;

export interface DriftStation {
  readonly x: number;
  readonly z: number;
  readonly nx: number;
  readonly nz: number;
  readonly tx: number;
  readonly tz: number;
  readonly reach: number;
  readonly run: number;
}

function fan(s: number, phase: number): number {
  let total = 0;
  SAND_DRIFT.fanMetres.forEach((metres, index) => {
    const weight = SAND_DRIFT.fanWeights[index] ?? 0;
    total += weight * (0.5 + 0.5 * Math.sin((s / metres) * Math.PI * 2 + phase * (index + 1.7)));
  });
  return total;
}

function beachSide(world: World, others: RoadIndex, x: number, z: number): boolean {
  if (z < sandStartAt(world, x)) return false;
  const margin = SAND_DRIFT.blockMargin;
  if (world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin)) return false;
  return onAnyRoad(others, x, z) === null;
}

export function planSandDrift(world: World): DriftStation[] {
  const stations: DriftStation[] = [];
  let run = 0;
  for (const road of world.roads.filter((candidate: Road) => candidate.kind === 'highway')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    for (const side of [-1, 1]) {
      let open = false;
      const phase = side * 2.3 + road.length * 0.001;
      for (let s = 0; s < road.length; s += SAND_DRIFT.step) {
        const sample = road.samples[Math.min(road.samples.length - 1, Math.round(s / road.spacing))];
        if (!sample) continue;
        const nx = sample.nx * side, nz = sample.nz * side;
        const x = sample.x + nx * road.halfWidth, z = sample.z + nz * road.halfWidth;
        const sandy = beachSide(world, others, x + nx * SAND_DRIFT.probe, z + nz * SAND_DRIFT.probe) && onAnyRoad(others, x, z, 1) === null;
        if (!sandy) {
          open = false;
          continue;
        }
        if (!open) run += 1;
        open = true;
        const strength = Math.max(0, (fan(s, phase) - SAND_DRIFT.fanStart) / (1 - SAND_DRIFT.fanStart));
        const reach = SAND_DRIFT.reach[0] + (SAND_DRIFT.reach[1] - SAND_DRIFT.reach[0]) * strength ** SAND_DRIFT.fanShape;
        stations.push({ x, z, nx, nz, tx: sample.tx, tz: sample.tz, reach, run });
      }
    }
  }
  return stations;
}

export function sandDriftGeometry(stations: readonly DriftStation[], height: number): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], cover: number[] = [], indices: number[] = [];
  const rows = SAND_DRIFT.rows.length;
  stations.forEach((station, index) => {
    for (const [offset, coverage] of SAND_DRIFT.rows) {
      const lateral = offset < 0 ? offset * station.reach : offset;
      const x = station.x + station.nx * lateral, z = station.z + station.nz * lateral;
      positions.push(x, height, z);
      uvs.push(x / SAND_DRIFT.tileMetres, z / SAND_DRIFT.tileMetres);
      cover.push(coverage);
    }
    const next = stations[index + 1];
    if (!next || next.run !== station.run) return;
    const a = index * rows, b = a + rows;
    for (let row = 0; row < rows - 1; row++) indices.push(a + row, b + row, a + row + 1, a + row + 1, b + row, b + row + 1);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aDriftCover', new THREE.Float32BufferAttribute(cover, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  let flipped = false;
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < normals.count; i++) if (normals.getY(i) < 0) flipped = true;
  if (flipped) {
    for (let i = 0; i < indices.length; i += 3) {
      const second = indices[i + 1] ?? 0;
      indices[i + 1] = indices[i + 2] ?? 0;
      indices[i + 2] = second;
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
  }
  return geometry;
}

export function buildSandDrift(world: World): THREE.Mesh {
  const geometry = sandDriftGeometry(planSandDrift(world), TRACK_LOOK.overlayHeight + SAND_DRIFT.lift);
  const material = new THREE.MeshStandardMaterial({
    ...surfaceMaps('beach_sand'), color: SAND_DRIFT.colour, roughness: SAND_DRIFT.roughness,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  material.customProgramCacheKey = () => 'malibu-sand-drift';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aDriftCover;\nvarying float vDriftCover;\nvarying vec2 vDriftUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDriftCover = aDriftCover;\nvDriftUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vDriftCover;
varying vec2 vDriftUv;
float driftHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float driftNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(driftHash(i), driftHash(i + vec2(1.0, 0.0)), u.x), mix(driftHash(i + vec2(0.0, 1.0)), driftHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
vec2 driftPoint = vDriftUv * ${SAND_DRIFT.tileMetres.toFixed(2)};
float driftGrain = driftNoise(driftPoint * ${SAND_DRIFT.grainScale.toFixed(2)}) * 0.35 + driftNoise(driftPoint * 0.9 + 17.3) * 0.4 + driftNoise(vec2(driftPoint.x * 0.35, driftPoint.y * 1.6) + 4.1) * 0.25;
float driftSoft = ${SAND_DRIFT.edgeSoftness.toFixed(2)} + length(fwidth(driftPoint)) * 0.6;
float driftAlpha = smoothstep(1.0 - vDriftCover - driftSoft, 1.0 - vDriftCover + driftSoft, driftGrain);
diffuseColor.rgb *= mix(${SAND_DRIFT.thinShade.toFixed(2)}, 1.0, smoothstep(0.3, 1.0, vDriftCover));
float driftDust = smoothstep(0.58, 0.86, driftNoise(driftPoint * ${SAND_DRIFT.dustScale.toFixed(2)} + 9.7)) * smoothstep(0.0, 0.45, vDriftCover) * ${SAND_DRIFT.dust.toFixed(2)};
diffuseColor.a *= max(driftAlpha, driftDust);`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Sand drift on the shoulder';
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}
