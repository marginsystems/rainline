import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { WILD_NOISE } from './flora-wild.ts';
import { glslNumber, glslVector } from './glsl.ts';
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
  earth: { damp: [0.54, 0.42, 0.34], dusty: [0.92, 0.78, 0.68], patch: 5.5, streak: [0.55, 2.4], shares: [0.62, 0.38], spread: [0.25, 0.75], calm: 0.42, foot: 0.94, tread: 0.84 },
  weeds: { metres: [1.7, 0.42], shares: [0.55, 0.45], spread: [0.5, 0.72], wall: 0.42, colour: [1.02, 0.96, 0.5], share: 0.62 },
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

const { earth, weeds } = VINEYARD;

export const EARTH_GLSL = `float earthPatch = wildNoise(vMirage.xz / ${glslNumber(earth.patch)}), earthStreak = wildNoise(vec2(vMirage.x / ${glslNumber(earth.streak[0])}, (vMirage.y - vMirage.z) / ${glslNumber(earth.streak[1])})), earthFine = 1.0 - smoothstep(0.25, 1.0, fwidth(vMirage.x) / ${glslNumber(earth.streak[0])});
float earthDry = smoothstep(${earth.spread.map(glslNumber).join(', ')}, ${glslNumber(earth.shares[0])} * earthPatch + ${glslNumber(earth.shares[1])} * mix(0.5, earthStreak, earthFine));
vec3 earthColour = mix(terrace.colour, vec3(dot(terrace.colour, vec3(0.2126, 0.7152, 0.0722))), ${glslNumber(earth.calm)}) * mix(${glslVector(earth.damp)}, ${glslVector(earth.dusty)}, earthDry);
float earthTuft = mix(0.5, wildNoise(vMirage.xz / ${glslNumber(weeds.metres[1])} + vMirage.y * 1.7), 1.0 - smoothstep(0.25, 1.0, fwidth(vMirage.x) / ${glslNumber(weeds.metres[1])}));
float earthWeeds = smoothstep(${weeds.spread.map(glslNumber).join(', ')}, ${glslNumber(weeds.shares[0])} * wildNoise(vMirage.xz / ${glslNumber(weeds.metres[0])} + vMirage.y * 0.6 + 31.0) + ${glslNumber(weeds.shares[1])} * earthTuft) * mix(1.0, ${glslNumber(weeds.wall)}, terraceWall) * ${glslNumber(weeds.share)};
earthColour = mix(earthColour, dot(earthColour, vec3(0.2126, 0.7152, 0.0722)) * ${glslVector(weeds.colour)}, earthWeeds);`;

export function buildVineyard(track: Track, assets: Pick<LandAssets, 'ground'>, shared: MirageUniforms): THREE.Mesh {
  const material = finish(new THREE.MeshStandardMaterial({ roughness: 0.97, side: THREE.DoubleSide }), shared, 'terraces', {
    uniforms: assets.ground,
    declare: `${GROUND_PARS}\n${WILD_NOISE}`,
    normal: `vec3 terraceUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
terraceUp *= terraceUp.y < 0.0 ? -1.0 : 1.0;
float terraceWall = 1.0 - smoothstep(0.5, 0.86, terraceUp.y);
Ground terrace = groundAt(vMirage, terraceUp, vec3(terraceWall * 0.6, 0.62, 0.0), length(vViewPosition));
${EARTH_GLSL}
diffuseColor.rgb = earthColour * mix(${glslNumber(earth.tread)}, ${glslNumber(earth.foot)}, terraceWall);
normal = normalize((viewMatrix * vec4(terrace.up, 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(terraceUp, 0.0)).xyz);`,
  });
  const mesh = new THREE.Mesh(extrude(track, LAND.terracesFrom - 1, LAND.terracesTo + 1, VINEYARD.along, terraceProfile), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
