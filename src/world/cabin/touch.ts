import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { glsl, pair } from './glsl.ts';

export const TOUCH = {
  palm: [0.184, 0.02, 0.004],
  round: 0.052,
  most: 0.78,
  side: 0.5,
  least: 0.000001,
  cast: { edge: 0.004, clear: [0.035, 0.08] },
} as const;

export const restingPalms = (): THREE.Vector3[] => [1, -1].map((side) => new THREE.Vector3(TOUCH.palm[0] * side, TOUCH.palm[1], TOUCH.palm[2]));

export function besideHands(at: THREE.Vector3, facing: THREE.Vector3, palms: readonly THREE.Vector3[]): number {
  const { round, most, side, least } = TOUCH;
  return palms.reduce((kept, palm) => {
    const way = palm.clone().sub(at), near = way.lengthSq();
    return kept * (1 - most * (round ** 2 / Math.max(near, round ** 2)) * clamp(side + (1 - side) * facing.dot(way) / Math.sqrt(Math.max(near, least)), 0, 1));
  }, 1);
}

export function pastHands(at: THREE.Vector3, way: THREE.Vector3, soft: number, palms: readonly THREE.Vector3[]): number {
  const { round, cast: { edge, clear } } = TOUCH;
  return palms.reduce((kept, palm) => {
    const to = palm.clone().sub(at), reach = to.dot(way), blur = edge + soft * Math.max(reach, 0), miss = Math.sqrt(Math.max(to.lengthSq() - reach * reach, 0));
    return kept * (1 - (1 - smoothstep(-blur, blur, miss - round)) * smoothstep(clear[0], clear[1], reach));
  }, 1);
}

export const TOUCH_GLSL = `
uniform vec3 uCabinHands[ 2 ];
float cabinBeside(vec3 at, vec3 facing, vec3 palm){
  vec3 way = palm - at;
  float near = dot(way, way);
  return 1.0 - ${glsl(TOUCH.most)} * (${glsl(TOUCH.round ** 2)} / max(near, ${glsl(TOUCH.round ** 2)})) * clamp(${glsl(TOUCH.side)} + ${glsl(1 - TOUCH.side)} * dot(facing, way) / sqrt(max(near, ${glsl(TOUCH.least)})), 0.0, 1.0);
}
float cabinBesideHands(vec3 at, vec3 facing){ return cabinBeside(at, facing, uCabinHands[ 0 ]) * cabinBeside(at, facing, uCabinHands[ 1 ]); }
float cabinPast(vec3 at, vec3 way, float soft, vec3 palm){
  vec3 to = palm - at;
  float reach = dot(to, way), blur = ${glsl(TOUCH.cast.edge)} + soft * max(reach, 0.0), miss = sqrt(max(dot(to, to) - reach * reach, 0.0));
  return 1.0 - (1.0 - smoothstep(-blur, blur, miss - ${glsl(TOUCH.round)})) * smoothstep(${pair(TOUCH.cast.clear)}, reach);
}
float cabinPastHands(vec3 at, vec3 way, float soft){ return cabinPast(at, way, soft, uCabinHands[ 0 ]) * cabinPast(at, way, soft, uCabinHands[ 1 ]); }`;
