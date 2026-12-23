import { flatFill } from './day-fill.ts';
import { ROAD } from '../road-material.ts';

export const ROAD_WEAR = {
  lane: 4.45,
  wheel: 0.86,
  track: { wide: 0.44, bright: 0.3, smooth: 0.1 },
  oil: { wide: 0.55, dark: 0.26 },
  tar: { grain: 6.3, jag: 0.15, swell: [0.3, 1.25], worn: [0.22, 0.34, 0.6], share: 0.74 },
  seal: { every: 13, share: 0.5, wide: 0.019, sway: 0.9, colour: [0.02, 0.02, 0.022], rough: 0.86 },
  long: { lateral: [-6.7, 2.35], wide: 0.02, sway: 0.5, share: 0.5 },
  patch: { every: 31, share: 0.5, size: [1.5, 5.5], dark: 0.62, edge: 0.05 },
  rubber: { every: 57, share: 0.6, dark: 0.42, wide: 0.17 },
  dust: { from: 9.6, to: 12.3, colour: [0.26, 0.2, 0.135], share: 0.72 },
  cloud: 0.34,
  bleached: { tint: [1.62, 1.55, 1.44], worn: 0.34 },
  snakes: { spacing: 3.7, run: 37, wide: 0.024, sway: [1.3, 0.4], on: 0.38, colour: [0.026, 0.026, 0.028], share: 0.7 },
  craze: { metres: 0.62, wide: 0.016, share: 0.5, patch: [0.62, 0.78] },
  stains: { metres: [1.1, 4.6], dark: 0.24, from: [0.6, 0.86] },
  drains: { every: 41, lateral: 9.62, size: [0.3, 0.62], bars: 9, colour: [0.024, 0.022, 0.02], rim: 0.05 },
} as const;

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const triple = (value: readonly number[]): string => `vec3(${value.map(float).join(', ')})`;
const { lane, wheel, track, oil, tar, seal, long, patch, rubber, dust, cloud, bleached, snakes, craze, stains, drains } = ROAD_WEAR;

export const ROAD_WEAR_PARS = `
float wearHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wearNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(wearHash(cell), wearHash(cell + vec2(1.0, 0.0)), inside.x), mix(wearHash(cell + vec2(0.0, 1.0)), wearHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}
float wearLine(float away, float wide, float soft){ return (1.0 - smoothstep(wide * 0.5, wide * 0.5 + soft, abs(away))) * min(1.0, wide / soft); }`;

export const ROAD_WEAR_BODY = `vec2 wearAt = vMapUv * ${float(ROAD.tileMetres)};
vec2 wearSoft = max(fwidth(wearAt), vec2(0.004));
float wearCloud = wearNoise(wearAt * vec2(0.22, 0.045)) * 0.6 + wearNoise(wearAt * vec2(0.9, 0.31) + 7.0) * 0.4;
float wearFine = wearNoise(wearAt * vec2(2.6, 1.1) + 3.0);
float tarJag = (wearNoise(wearAt * ${float(tar.grain)} + 13.0) - 0.5) * ${float(tar.jag)}, tarSwell = ${float(tar.swell[0])} + ${float(tar.swell[1])} * wearFine, tarWorn = mix(${float(tar.worn[0])}, 1.0, smoothstep(${float(tar.worn[1])}, ${float(tar.worn[2])}, (wearFine + wearCloud) * 0.5));
diffuseColor.rgb *= 1.0 + (wearCloud - 0.5) * ${float(cloud * 2)};
float laneAway = abs(abs(wearAt.x) - ${float(lane)});
float wheelAway = (laneAway - ${float(wheel)}) / ${float(track.wide)};
float wheelTrack = exp(-wheelAway * wheelAway) * (0.55 + 0.6 * wearCloud);
float oilAway = laneAway / ${float(oil.wide)};
float oilLine = exp(-oilAway * oilAway) * smoothstep(0.3, 0.75, wearNoise(wearAt * vec2(0.7, 0.05) + 19.0));
diffuseColor.rgb *= 1.0 + wheelTrack * ${float(track.bright)} - oilLine * ${float(oil.dark)};
roughnessFactor = clamp(roughnessFactor - wheelTrack * ${float(track.smooth)}, 0.3, 1.0);
vec2 patchCell = vec2(step(0.0, wearAt.x), floor(wearAt.y / ${float(patch.every)}));
float patchWho = wearHash(patchCell + 5.1);
vec2 patchSize = mix(vec2(${float(patch.size[0])}), vec2(${float(patch.size[1] * 0.72)}, ${float(patch.size[1] * 2)}), vec2(wearHash(patchCell + 1.7), wearHash(patchCell + 9.2))) * 0.5;
vec2 patchPlace = vec2(abs(wearAt.x) - ${float(lane)} - (wearHash(patchCell + 2.3) - 0.5) * 3.0, (fract(wearAt.y / ${float(patch.every)}) - 0.5) * ${float(patch.every)});
vec2 patchIn = patchSize - abs(patchPlace) + (wearFine - 0.5) * 0.05;
float patchEdge = min(patchIn.x, patchIn.y), patchOn = step(1.0 - ${float(patch.share)}, patchWho) * smoothstep(-wearSoft.y, wearSoft.y, patchEdge);
diffuseColor.rgb *= mix(1.0, ${float(patch.dark)} + 0.2 * wearFine, patchOn);
float sealed = step(1.0 - ${float(patch.share)}, patchWho) * wearLine(patchEdge, ${float(patch.edge * 2)}, max(wearSoft.x, wearSoft.y));
float crackSway = (wearNoise(vec2(wearAt.x * 0.55, floor(wearAt.y / ${float(seal.every)}) * 3.1)) - 0.5) * ${float(seal.sway * 2)} + (wearNoise(vec2(wearAt.x * 3.1, wearAt.y * 0.1)) - 0.5) * 0.24 + tarJag;
float crackRow = floor((wearAt.y + crackSway) / ${float(seal.every)}), crackWho = wearHash(vec2(crackRow, 3.3));
float crackSpan = smoothstep(0.0, 0.3, wearAt.x - mix(-14.0, 1.0, wearHash(vec2(crackRow, 8.1)))) * smoothstep(0.0, 0.3, mix(0.0, 14.0, wearHash(vec2(crackRow, 4.4))) - wearAt.x);
sealed = max(sealed, step(1.0 - ${float(seal.share)}, crackWho) * crackSpan * wearLine((fract((wearAt.y + crackSway) / ${float(seal.every)}) - 0.5) * ${float(seal.every)}, ${float(seal.wide * 2)} * tarSwell, wearSoft.y));
float longSway = (wearNoise(vec2(wearAt.y * 0.16, 2.0)) - 0.5) * ${float(long.sway * 2)} + (wearNoise(vec2(wearAt.y * 1.7, 6.0)) - 0.5) * 0.16 + tarJag, longOn = smoothstep(${float(1 - long.share)}, ${float(1 - long.share + 0.06)}, wearNoise(vec2(wearAt.y * 0.021, 11.0)));
sealed = max(sealed, longOn * max(wearLine(wearAt.x - ${float(long.lateral[0])} - longSway, ${float(long.wide * 2)} * tarSwell, wearSoft.x), wearLine(wearAt.x - ${float(long.lateral[1])} - longSway * 1.3, ${float(long.wide * 2)} * tarSwell, wearSoft.x)));
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(seal.colour)}, sealed * tarWorn * ${float(tar.share)});
roughnessFactor = mix(roughnessFactor, ${float(seal.rough)}, sealed * tarWorn * 0.8);
float rubberRow = floor(wearAt.y / ${float(rubber.every)}), rubberWho = wearHash(vec2(rubberRow, 21.0)), rubberAlong = fract(wearAt.y / ${float(rubber.every)});
float rubberLane = mix(-${float(lane)}, ${float(lane)}, step(0.5, wearHash(vec2(rubberRow, 31.0)))) + (wearHash(vec2(rubberRow, 41.0)) - 0.5) * 2.4 + rubberAlong * (wearHash(vec2(rubberRow, 51.0)) - 0.5) * 3.0;
float rubberMark = step(1.0 - ${float(rubber.share)}, rubberWho) * wearLine(abs(wearAt.x - rubberLane) - 0.82, ${float(rubber.wide * 2)}, max(wearSoft.x, 0.05)) * smoothstep(0.12, 0.3, rubberAlong) * (1.0 - smoothstep(0.42, 0.8, rubberAlong)) * (0.6 + 0.4 * wearFine);
diffuseColor.rgb *= 1.0 - rubberMark * ${float(rubber.dark)};
float dustOn = smoothstep(${float(dust.from)}, ${float(dust.to)}, abs(wearAt.x) + (wearCloud - 0.5) * 1.8 + (wearFine - 0.5) * 0.9) * (1.0 - mirageInside) * (1.0 - uTurn);
diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(dust.colour)} * (0.7 + 0.6 * wearFine), dustOn * ${float(dust.share)});
roughnessFactor = mix(roughnessFactor, 1.0, dustOn);
float wearDay = (1.0 - uTurn) * (1.0 - uDusk) * (1.0 - mirageInside);
if (wearDay > 0.0) {
  diffuseColor.rgb *= mix(vec3(1.0), ${triple(bleached.tint)} * (1.0 + (wearNoise(wearAt * vec2(0.13, 0.028) + 31.0) - 0.5) * ${float(bleached.worn * 2)}), wearDay);
  float stained = smoothstep(${stains.from.map(float).join(', ')}, wearNoise(wearAt / vec2(${stains.metres.map(float).join(', ')}) + 71.0) * 0.7 + wearFine * 0.3);
  diffuseColor.rgb *= 1.0 - stained * ${float(stains.dark)} * wearDay;
  float snakeLane = floor(wearAt.x / ${float(snakes.spacing)} + 0.5), snakeRun = wearAt.y / ${float(snakes.run)} + wearHash(vec2(snakeLane, 2.0)), snakeWho = wearHash(vec2(snakeLane * 3.0 + 1.7, floor(snakeRun)));
  float snakeSway = (wearNoise(vec2(wearAt.y * 0.23, snakeLane * 7.3 + 40.0)) - 0.5) * ${float(snakes.sway[0])} + (wearNoise(vec2(wearAt.y * 1.4, snakeLane * 3.1 + 40.0)) - 0.5) * ${float(snakes.sway[1])} + tarJag;
  float snake = step(${float(1 - snakes.on)}, snakeWho) * wearLine(wearAt.x - snakeLane * ${float(snakes.spacing)} - snakeSway, ${float(snakes.wide * 2)} * tarSwell, wearSoft.x) * tarWorn * smoothstep(0.0, 0.08, fract(snakeRun)) * (1.0 - smoothstep(0.86, 1.0, fract(snakeRun)));
  vec2 crazeAt = wearAt / ${float(craze.metres)} + (vec2(wearNoise(wearAt * 1.9), wearNoise(wearAt * 2.1 + 9.0)) - 0.5) * 1.3;
  float crazeField = abs(wearNoise(crazeAt) - 0.5) * ${float(craze.metres)} * 0.7, crazed = (1.0 - smoothstep(${float(craze.wide * 0.5)}, ${float(craze.wide * 0.5)} + max(wearSoft.x, wearSoft.y), crazeField)) * min(1.0, ${float(craze.wide * 2)} / max(wearSoft.x, wearSoft.y)) * smoothstep(${craze.patch.map(float).join(', ')}, wearNoise(wearAt * vec2(0.21, 0.07) + 47.0));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${triple(snakes.colour)}, max(snake * ${float(snakes.share)}, crazed * ${float(craze.share)}) * wearDay);
  vec2 drainAt = vec2(abs(wearAt.x) - ${float(drains.lateral)}, (fract(wearAt.y / ${float(drains.every)}) - 0.5) * ${float(drains.every)}), drainIn = vec2(${drains.size.map(float).join(', ')}) - abs(drainAt);
  float drainEdge = min(drainIn.x, drainIn.y), drainOn = smoothstep(-wearSoft.y, wearSoft.y, drainEdge) * wearDay;
  float drainBar = mix(0.5, smoothstep(0.3, 0.42, abs(fract(drainAt.y / ${float(drains.size[1] * 2)} * ${float(drains.bars)}) - 0.5)), 1.0 - smoothstep(0.02, 0.12, wearSoft.y));
  vec3 drainColour = mix(${triple(drains.colour)} * 0.25, vec3(0.12, 0.1, 0.085), max(drainBar, 1.0 - smoothstep(0.0, ${float(drains.rim)}, drainEdge)));
  diffuseColor.rgb = mix(diffuseColor.rgb, drainColour, drainOn);
  ${flatFill('wearDay')}
}`;
