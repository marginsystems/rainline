import { LAMPS } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';

export const STREET_LIGHT = {
  wall: { low: [0.56, 0.47, 0.36], high: [0.31, 0.355, 0.41], climb: [5, 15] },
  lamp: { colour: [1, 0.67, 0.37], power: 42, away: 10.4, height: 7.2, lies: [-0.35, 0.25], above: 0.1, under: 0.3, over: 0.7 },
  shop: { colour: [1, 0.66, 0.36], top: 4.3, fall: 1.6, rise: 4.6, under: 3, over: 0.15 },
} as const;

const { wall, lamp, shop } = STREET_LIGHT, pair = (values: readonly number[]): string => values.map(number).join(', ');

export function lampPool(along: number, high: number): number {
  const { power, away, height, lies, above } = lamp, rise = high - height, near = Math.abs(along), light = (off: number): number => power * away / (away * away + rise * rise + off * off) ** 1.5;
  const share = Math.min(Math.max((rise / Math.hypot(away, rise, near) - lies[0]) / (lies[1] - lies[0]), 0), 1), cut = share * share * (3 - 2 * share);
  return (light(near) + light(LAMPS.streetSpacing - near)) * (1 - (1 - above) * cut);
}

export const streetLight = (near: string, seat: string): string => `vec3 seat = ${seat};
  float seatShare = darkShare * ${near}, seatUnder = max(-eveningWay.y, 0.0), seatOver = max(eveningWay.y, 0.0), seatRise = vMirage.y - ${number(lamp.height)};
  vec2 seatAlong = vec2(abs(fract((seat.x - ${number(LAMPS.streetFrom)}) / ${number(LAMPS.streetSpacing)} + 0.5) - 0.5) * ${number(LAMPS.streetSpacing)});
  seatAlong.y = ${number(LAMPS.streetSpacing)} - seatAlong.x;
  vec2 seatReach = seatAlong * seatAlong + ${number(Number((lamp.away ** 2).toFixed(3)))} + seatRise * seatRise, seatLamp = ${number(Number((lamp.power * lamp.away).toFixed(3)))} / (seatReach * sqrt(seatReach));
  float seatPool = (seatLamp.x + seatLamp.y) * seat.y * mix(1.0, ${number(lamp.above)}, smoothstep(${pair(lamp.lies)}, seatRise / sqrt(seatReach.x))) * mix(1.0, ${number(lamp.under)}, seatUnder) * mix(1.0, ${number(lamp.over)}, seatOver);
  float seatSpill = seat.z * exp(-max(vMirage.y - ${number(shop.top)}, 0.0) / mix(${number(shop.fall)}, ${number(shop.rise)}, seatUnder)) * mix(1.0, ${number(shop.under)}, seatUnder) * mix(1.0, ${number(shop.over)}, seatOver);
  irradiance *= mix(vec3(1.0), mix(${vector(wall.low)}, ${vector(wall.high)}, smoothstep(${pair(wall.climb)}, vMirage.y)), seatShare);
  irradiance += PI * seatShare * (${vector(lamp.colour)} * seatPool + ${vector(shop.colour)} * seatSpill);`;
