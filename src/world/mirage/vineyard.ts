import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { LAND, layeredNoise, smoothNoise } from './ground-plan.ts';
import { GROUND_PARS, type LandAssets } from './land.ts';
import { extrude, type ProfilePoint } from './place.ts';

export const VINEYARD = {
  rise: 1.16,
  run: 2.05,
  steps: 17,
  along: 0.7,
  face: [0.02, 0.3, 0.62, 0.9, 1],
  faceLean: 0.42,
  bulge: 0.34,
  chip: 0.16,
  tread: [0.3, 0.68],
  heap: 0.12,
  earth: [0.98, 0.9, 0.8],
} as const;

export function terraceEdge(station: number, step: number): ProfilePoint {
  const sway = (smoothNoise(station * 0.03, step * 0.6) - 0.5) * 2.4 + (smoothNoise(station * 0.16, step * 3.7) - 0.5) * 0.7, settled = Math.min(1, step / 3);
  return { lateral: 15.4 + step * VINEYARD.run + sway, y: LAND.terraceTop + step * VINEYARD.rise + (smoothNoise(station * 0.05, step * 0.9) - 0.5) * 0.6 * settled };
}

export function terraceProfile(station: number): ProfilePoint[] {
  const points: ProfilePoint[] = [{ lateral: 13.4, y: LAND.terraceTop - 0.6 }, { lateral: 13.75, y: LAND.terraceTop + 0.04 }];
  for (let step = 0; step < VINEYARD.steps; step++) {
    const { lateral, y } = terraceEdge(station, step), next = terraceEdge(station, step + 1), fade = Math.min(1, step + 0.4);
    for (const share of VINEYARD.face) {
      const belly = Math.sin(share * Math.PI) * VINEYARD.bulge * (layeredNoise(station * 0.55, step * 4.1 + share * 2.2, 3) - 0.3), chip = (smoothNoise(station * 1.9, step * 7.3 + share * 9) - 0.5) * VINEYARD.chip;
      points.push({ lateral: lateral + share * VINEYARD.faceLean - (belly + chip) * fade, y: y + share * VINEYARD.rise * 0.98 });
    }
    for (const share of VINEYARD.tread) points.push({ lateral: lateral + VINEYARD.faceLean + share * (next.lateral - lateral - VINEYARD.faceLean), y: y + VINEYARD.rise + (next.y - y - VINEYARD.rise) * share + (smoothNoise(station * 1.3, step * 5.7 + share * 3) - 0.3) * VINEYARD.heap });
  }
  return points;
}

export function buildVineyard(track: Track, assets: LandAssets, shared: MirageUniforms): THREE.Mesh {
  const material = finish(new THREE.MeshStandardMaterial({ roughness: 0.97, side: THREE.DoubleSide }), shared, 'terraces', {
    uniforms: assets.ground,
    declare: GROUND_PARS,
    normal: `vec3 terraceUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
terraceUp *= terraceUp.y < 0.0 ? -1.0 : 1.0;
float terraceWall = 1.0 - smoothstep(0.5, 0.86, terraceUp.y);
Ground terrace = groundAt(vMirage, terraceUp, vec3(terraceWall * 0.6, 0.62, 0.0), length(vViewPosition));
diffuseColor.rgb = terrace.colour * vec3(${VINEYARD.earth.join(', ')});
normal = normalize((viewMatrix * vec4(terrace.up, 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(terraceUp, 0.0)).xyz);`,
  });
  const mesh = new THREE.Mesh(extrude(track, LAND.terracesFrom - 1, LAND.terracesTo + 1, VINEYARD.along, terraceProfile), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
