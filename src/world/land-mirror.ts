export const LAND_MIRROR = {
  skyline: { low: -0.015, high: 0.17, round: 0.37, blur: 2 },
  soft: { least: 0.03, rough: 0.75 },
  land: { sharp: 0.34, rough: 0.62 },
  sky: 1.08,
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const { skyline, soft, land, sky } = LAND_MIRROR;

export const LAND_MIRROR_GLSL = `
float landMirror(vec3 ray, float rough){
  vec3 way = (vec4(ray, 0.0) * viewMatrix).xyz;
  float hills = textureLod(tGrime, way.xz / max(length(way.xz), 0.001) * ${glsl(skyline.round)} + 0.5, ${glsl(skyline.blur)}).r;
  float edge = ${glsl(soft.least)} + rough * rough * ${glsl(soft.rough)};
  float seen = smoothstep(-edge, edge, way.y / max(length(way), 0.001) - mix(${glsl(skyline.low)}, ${glsl(skyline.high)}, hills));
  return mix(mix(${glsl(land.sharp)}, ${glsl(land.rough)}, rough), ${glsl(sky)}, seen);
}`;
