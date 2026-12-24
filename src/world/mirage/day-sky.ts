import * as THREE from 'three';

type Triple = readonly [number, number, number];

export const DAY_SKY = {
  file: 'mirage/sky/breaking.webp',
  sunAt: 0.602,
  sunHigh: 15.6,
  gain: 0.62,
  tint: [1.05, 0.98, 0.95],
  encodeGain: 4,
  encodeStops: 6.7,
  calmMip: 6.4,
  calmFloor: 0.02,
  tone: { bend: 1.02, knee: 0.74, most: 1.12 },
  detail: 1.62,
  detailMost: 2.2,
  sun: { disc: [0.9992, 0.99988], bright: 4.2, glow: [1, 0.8, 0.56], tight: 420, wide: 22, tightGain: 0.4, wideGain: 0.05 },
  rays: { taps: 12, reach: 0.9, mip: 3.2, from: 1.1, to: 5, cone: [0.52, 0.93], colour: [1, 0.86, 0.68], gain: 0.25, fade: 0.9, power: 1.7 },
  haze: { near: [0.75, 0.64, 0.545], far: [0.52, 0.535, 0.55], fall: 15, share: 0.84, curve: 3 },
} as const;

const glsl = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: Triple, gain = 1): string => `vec3(${value.map((n) => (n * gain).toFixed(4)).join(', ')})`;

export function visibleSun([x, , z]: Triple): THREE.Vector3 {
  const high = DAY_SKY.sunHigh * Math.PI / 180, flat = Math.hypot(x, z) || 1;
  return new THREE.Vector3(x / flat * Math.cos(high), Math.sin(high), z / flat * Math.cos(high));
}

export const viewTurn = ([x, , z]: Triple): number => DAY_SKY.sunAt - Math.atan2(z, x) / (Math.PI * 2) - 0.5;

const { tone, sun, rays, haze } = DAY_SKY;

export const daySkyGlsl = (sunWay: Triple): string => `uniform sampler2D tView; uniform vec3 uViewSun;
vec2 viewAt(vec3 dir){ return vec2(atan(dir.z, dir.x) * 0.15915494 + 0.5 + ${viewTurn(sunWay).toFixed(4)}, asin(clamp(dir.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
vec3 viewDecode(vec3 rgb){ return (exp2(rgb * ${glsl(DAY_SKY.encodeStops)}) - 1.0) / ${glsl(DAY_SKY.encodeGain)}; }
float viewLuma(vec3 rgb){ return dot(rgb, vec3(0.2126, 0.7152, 0.0722)); }
float viewRays(vec3 dir, float toward){
  float cone = smoothstep(${rays.cone.map(glsl).join(', ')}, toward);
  if (cone <= 0.0) return 0.0;
  float sum = 0.0, weight = 1.0, total = 0.0;
  for (int i = 1; i <= ${rays.taps}; i++) {
    vec3 at = normalize(mix(dir, uViewSun, float(i) / ${glsl(rays.taps)} * ${glsl(rays.reach)}));
    float open = smoothstep(${glsl(rays.from)}, ${glsl(rays.to)}, viewLuma(viewDecode(textureLod(tView, viewAt(at), ${glsl(rays.mip)}).rgb)));
    sum += open * weight;
    total += weight;
    weight *= ${glsl(rays.fade)};
  }
  return pow(max(sum / total, 0.0), ${glsl(rays.power)}) * cone;
}
vec3 viewLook(vec3 dir){
  vec2 at = viewAt(dir), east = dFdx(at), north = dFdy(at);
  east.x = fract(east.x + 0.5) - 0.5;
  north.x = fract(north.x + 0.5) - 0.5;
  vec3 photo = viewDecode(texture2DGradEXT(tView, at, east, north).rgb) * ${triple(DAY_SKY.tint)};
  float calm = max(viewLuma(viewDecode(textureLod(tView, at, ${glsl(DAY_SKY.calmMip)}).rgb)), ${glsl(DAY_SKY.calmFloor)}), bright = max(viewLuma(photo), 0.0001);
  float base = calm * ${glsl(DAY_SKY.gain)} / (1.0 + calm * ${glsl(DAY_SKY.gain)} * ${glsl(tone.bend)});
  float detail = min(pow(max(bright / calm, 0.0), ${glsl(DAY_SKY.detail)}), ${glsl(DAY_SKY.detailMost)});
  float held = base * detail;
  held = held > ${glsl(tone.knee)} ? ${glsl(tone.knee)} + ${glsl(Number((tone.most - tone.knee).toFixed(3)))} * (1.0 - exp((${glsl(tone.knee)} - held) / ${glsl(Number((tone.most - tone.knee).toFixed(3)))})) : held;
  vec3 colour = photo / bright * held;
  float toward = dot(dir, uViewSun), near = max(toward, 0.0);
  colour += ${triple(sun.glow)} * (pow(max(near, 0.0), ${glsl(sun.tight)}) * ${glsl(sun.tightGain)} + pow(max(near, 0.0), ${glsl(sun.wide)}) * ${glsl(sun.wideGain)}) * smoothstep(0.35, 1.1, detail);
  colour *= mix(1.0, ${glsl(sun.bright)}, smoothstep(${sun.disc.map(glsl).join(', ')}, toward));
  colour += ${triple(rays.colour)} * viewRays(dir, toward) * ${glsl(rays.gain)};
  float ahead = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(uViewSun.x, 0.0001, uViewSun.z))), 0.0);
  vec3 air = mix(${triple(haze.far)}, ${triple(haze.near)}, pow(max(ahead, 0.0), ${glsl(haze.curve)}));
  return mix(colour, air, exp(-max(dir.y, 0.0) * ${glsl(haze.fall)}) * ${glsl(haze.share)});
}`;
