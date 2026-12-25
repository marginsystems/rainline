import type { Triple } from './solid.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';

export const SUNSET_SKY = {
  encodeGain: 4,
  encodeStops: 6.7,
  tint: [1.12, 0.96, 0.84],
  calm: { mip: 6, floor: 0.02 },
  gain: 0.5,
  bend: 1.25,
  detail: { power: 1.15, most: 2 },
  knee: [0.62, 0.42],
  sun: { disc: [0.9992, 0.99988], bright: 4.5, glow: [1, 0.6, 0.28], tight: 320, wide: 9, gain: [0.5, 0.2] },
  haze: { near: [0.95, 0.5, 0.22], far: [0.27, 0.235, 0.25], fall: 8.5, share: 0.82, curve: 2.6 },
} as const;

const { calm, detail, sun, haze } = SUNSET_SKY;

export const heldSky = (lift: number): string => `(1.0 + ${n(lift * 4)} * uTurn * (1.0 - uTurn))`;

export function sunsetSkyGlsl(turn: number, lift: number): string {
  return `vec3 sunsetPhoto(vec3 rgb){ return (exp2(rgb * ${n(SUNSET_SKY.encodeStops)}) - 1.0) / ${n(SUNSET_SKY.encodeGain)}; }
vec3 sunsetLook(vec3 dir){
  vec2 at = skyAt(dir, ${turn.toFixed(4)});
  vec3 photo = sunsetPhoto(texture2DGradEXT(tDusk, at, skyEast, skyNorth).rgb) * ${v(SUNSET_SKY.tint)};
  float calm = max(skyLuma(sunsetPhoto(textureLod(tDusk, at, ${n(calm.mip)}).rgb)), ${n(calm.floor)}), bright = max(skyLuma(photo), 0.0001), lit = calm * ${n(SUNSET_SKY.gain)};
  float held = lit / (1.0 + lit * ${n(SUNSET_SKY.bend)}) * min(pow(max(bright / calm, 0.0), ${n(detail.power)}), ${n(detail.most)});
  held = held > ${n(SUNSET_SKY.knee[0])} ? ${n(SUNSET_SKY.knee[0])} + ${n(SUNSET_SKY.knee[1])} * (1.0 - exp((${n(SUNSET_SKY.knee[0])} - held) / ${n(SUNSET_SKY.knee[1])})) : held;
  float toward = dot(dir, uDuskSun), near = max(toward, 0.0);
  vec3 colour = photo / bright * held * mix(1.0, ${n(sun.bright)}, smoothstep(${sun.disc.map(n).join(', ')}, toward));
  colour += ${v(sun.glow)} * (pow(max(near, 0.0), ${n(sun.tight)}) * ${n(sun.gain[0])} + pow(max(near, 0.0), ${n(sun.wide)}) * ${n(sun.gain[1])});
  float ahead = max(dot(normalize(vec3(dir.x, 0.0001, dir.z)), normalize(vec3(uDuskSun.x, 0.0001, uDuskSun.z))), 0.0);
  vec3 air = mix(${v(haze.far)}, ${v(haze.near)}, pow(max(ahead, 0.0), ${n(haze.curve)}));
  return mix(colour, air, exp(-max(dir.y, 0.0) * ${n(haze.fall)}) * ${n(haze.share)}) / ${heldSky(lift)};
}`;
}

export function sunsetHeld(light: number, around: number): number {
  const lit = Math.max(around, calm.floor) * SUNSET_SKY.gain, [knee, room] = SUNSET_SKY.knee;
  const held = lit / (1 + lit * SUNSET_SKY.bend) * Math.min((light / Math.max(around, calm.floor)) ** detail.power, detail.most);
  return held > knee ? knee + room * (1 - Math.exp((knee - held) / room)) : held;
}

export function sunsetAir(ahead: number): Triple {
  const share = Math.max(ahead, 0) ** haze.curve, part = (i: 0 | 1 | 2): number => haze.far[i] + (haze.near[i] - haze.far[i]) * share;
  return [part(0), part(1), part(2)];
}
