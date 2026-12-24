import { Matrix4 } from 'three';
import type { CarHull } from '../../sim/world/car-hull.ts';
import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';

export const CAR_BOX = { half: [0.98, 0.52, 2.24], high: 0.68, behind: 0.4, least: 0.0001, round: [0.92, 1.3] } as const;

export type SmokedHull = Pick<CarHull, 'halfWidth' | 'front' | 'rear' | 'tall'>;

const { half, high, behind, least, round } = CAR_BOX;

export const besideCar = (left: number): string => `float besideCar(vec3 place, vec3 way){
  vec3 from = place - vec3(0.0, ${number(high)}, 0.0), ray = normalize(way);
  ray = mix(ray, vec3(${number(least)}), lessThan(abs(ray), vec3(${number(least)})));
  vec3 one = (-${vector(half)} - from) / ray, two = (${vector(half)} - from) / ray, enter = min(one, two), leave = max(one, two);
  float through = min(min(leave.x, leave.y), leave.z) - max(max(max(enter.x, enter.y), enter.z), 0.0);
  return mix(1.0, ${number(left)}, smoothstep(0.0, ${number(behind)}, through));
}`;

export const besideBody = (left: number): string => `float besideCar(vec3 place, vec3 way){
  vec3 from = vec3(place.x, place.y * 2.0 - 1.0, place.z), ray = vec3(way.x, way.y * 2.0, way.z);
  vec3 past = from + ray * max(-dot(from, ray) / max(dot(ray, ray), ${number(least)}), 0.0);
  past *= past;
  return mix(${number(left)}, 1.0, smoothstep(${round.map(number).join(', ')}, sqrt(length(past))));
}`;

export const bodyBox = ({ halfWidth, front, rear, tall }: SmokedHull): Matrix4 => new Matrix4().makeScale(halfWidth, tall, (front - rear) / 2).setPosition(0, 0, (front + rear) / 2);
