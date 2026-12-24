import { glslNumber as number, glslVector as vector } from '../world/mirage/glsl.ts';

export const CAR_BOX = { half: [0.98, 0.52, 2.24], high: 0.68, behind: 0.4, least: 0.0001 } as const;

const { half, high, behind, least } = CAR_BOX;

export const besideCar = (left: number): string => `float besideCar(vec3 place){
  vec3 from = (uCar * vec4(place, 1.0)).xyz - vec3(0.0, ${number(high)}, 0.0), ray = normalize(place - cameraPosition);
  ray = mat3(uCar) * ray;
  ray = mix(ray, vec3(${number(least)}), lessThan(abs(ray), vec3(${number(least)})));
  vec3 one = (-${vector(half)} - from) / ray, two = (${vector(half)} - from) / ray, enter = min(one, two), leave = max(one, two);
  float through = min(min(leave.x, leave.y), leave.z) - max(max(max(enter.x, enter.y), enter.z), 0.0);
  return mix(1.0, ${number(left)}, smoothstep(0.0, ${number(behind)}, through));
}`;
