import { glslNumber as glsl } from './glsl.ts';

export const CLOUD_SHADE = {
  metres: 56.4,
  at: [6.28, 0.52, 2.23, 5.24],
  bend: [1.3, 1.1],
  skew: [0.83, 0.71],
  stretch: 1.17,
  edge: [-0.56, 0.19],
  left: 0.3,
  lowSun: 0.2,
} as const;

const smooth = (from: number, to: number, value: number): number => {
  const share = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return share * share * (3 - 2 * share);
};

export function cloudSunAt(x: number, y: number, z: number, sun: { readonly x: number; readonly y: number; readonly z: number }): number {
  const { metres, at, bend, skew, stretch, edge, left, lowSun } = CLOUD_SHADE, back = y / Math.max(sun.y, lowSun);
  const across = (x - sun.x * back) / metres, along = (z - sun.z * back) / metres;
  const puff = Math.sin(across + at[0] + bend[0] * Math.sin(along * skew[0] + at[1])) + Math.sin(along * stretch + at[2] + bend[1] * Math.sin(across * skew[1] + at[3]));
  return left + (1 - left) * smooth(edge[0], edge[1], puff / 2);
}

export const CLOUD_SHADE_GLSL = `float cloudSun(vec3 place, vec3 sunWay){
  vec2 at = (place.xz - sunWay.xz * (place.y / max(sunWay.y, ${glsl(CLOUD_SHADE.lowSun)}))) / ${glsl(CLOUD_SHADE.metres)};
  float puff = sin(at.x + ${glsl(CLOUD_SHADE.at[0])} + ${glsl(CLOUD_SHADE.bend[0])} * sin(at.y * ${glsl(CLOUD_SHADE.skew[0])} + ${glsl(CLOUD_SHADE.at[1])})) + sin(at.y * ${glsl(CLOUD_SHADE.stretch)} + ${glsl(CLOUD_SHADE.at[2])} + ${glsl(CLOUD_SHADE.bend[1])} * sin(at.x * ${glsl(CLOUD_SHADE.skew[1])} + ${glsl(CLOUD_SHADE.at[3])}));
  return mix(${glsl(CLOUD_SHADE.left)}, 1.0, smoothstep(${CLOUD_SHADE.edge.map(glsl).join(', ')}, puff * 0.5));
}`;
