import { glslNumber as n, glslVector as v } from './glsl.ts';
import { LAUNCH_LIGHT, launchLight } from './launch-light.ts';

export const FIRE = {
  house: [0.72, 1.28],
  patch: { size: [23, 61], shift: [31, 17], over: [0.22, 0.74], share: [0.48, 1.32] },
  relief: { melted: 0.92, jamb: 1.5, least: 0.1, turns: 0.12, soft: 0.2, floor: { dark: 0.42, high: 0.5 } },
  glass: { wide: 85, tight: [6, 90], gain: 0.42, broad: 0.08, loose: 3, vary: [0.45, 1.5] },
  roofs: { ahead: 7, high: [-1.5, 5], dark: 0.86, gain: 0.8 },
} as const;

const { house, patch, relief, glass, roofs } = FIRE;
const pair = (values: readonly [number, number]): string => values.map(n).join(', ');

export const FIRE_START = `vec3 fireWay = uBlazeAt - vMirage, fireFrom = fireWay / max(length(fireWay), 1.0), fireGlass = vec3(0.0);
float fireFaced = max(dot(normal, (viewMatrix * vec4(fireFrom, 0.0)).xyz), 0.0);
if (uBlaze.r > 0.0) totalEmissiveRadiance *= 1.0 - uTurn;`;

export const fireOnWall = (base: string): string => `if (uBlaze.r > 0.0) {
    vec2 fireSlant = vec2(-dot(fireFrom, along), fireFrom.y);
    float fireFront = dot(fireFrom, face), fireSide = deep.y > high.y ? -fireSlant.y : deep.y < low.y ? fireSlant.y : deep.x > high.x ? -fireSlant.x : fireSlant.x;
    float fireIn = inBox(deep + fireSlant / max(fireFront, ${n(relief.least)}) * recess, low, high, soft * (1.0 + recess) + recess * ${n(relief.soft)});
    float fireRise = at.y - size.y * step(0.5, inside.y), fireFloor = 1.0 - ${n(relief.floor.dark)} * smoothstep(-soft.y, soft.y, fireRise) * (1.0 - smoothstep(0.0, ${n(relief.floor.high)} + soft.y, fireRise));
    float fireShown = mix(${pair(house)}, fract(seed * 47.3)) * mix(${pair(patch.share)}, smoothstep(${pair(patch.over)}, mirrorNoise(vFacade / ${v(patch.size)} + seed * ${v(patch.shift)})));
    fireFaced = fireShown * mix(fireFaced * ${n(relief.melted)}, fireFaced * fireFloor * (1.0 - open) + reveal * max(fireSide, 0.0) * smoothstep(0.0, ${n(relief.turns)}, fireFront) * ${n(relief.jamb)} + clear * fireFaced * fireIn, crisp);
    float fireMeets = dot(reflect(ray, leaned), fireFrom) - 1.0, fireGraze = 1.0 - clamp(dot(-ray, leaned), 0.0, 1.0), fireBase = ${base};
    fireGlass = uBlaze * ${v(LAUNCH_LIGHT.tint)} * facadeGlass * own * own * fireShown * (fireBase + (1.0 - fireBase) * fireGraze * fireGraze * fireGraze * fireGraze * fireGraze) * mix(1.0, mix(${pair(glass.vary)}, facadeHash(cell * 2.3 + seed * 29.0)), crisp) * (${n(glass.gain)} * exp(fireMeets * clamp(dot(fireWay, fireWay) / ${n(glass.wide ** 2)}, ${pair(glass.tight)})) + ${n(glass.broad)} * exp(fireMeets * ${n(glass.loose)}));
  }`;

export const FIRE_END = `if (uBlaze.r > 0.0) totalEmissiveRadiance += (diffuseColor.rgb * (1.0 - facadeGlass) * uBlaze * ${launchLight('fireWay')} * fireFaced + fireGlass) * uTurn;`;

export const fireOnTown = (low: number, tall: number): string => `if (uBlaze.r > 0.0) {
  vec3 townFlame = uBlazeAt - vMirage;
  float townFlat = max(length(townFlame.xz), 1.0);
  vec2 townAhead = texture2D(tTownShade, (vMirage.xz + townFlame.xz / townFlat * ${n(roofs.ahead)} - uTownShade.xy) * uTownShade.zw).ba;
  float townOver = townAhead.x * ${n(tall)} + ${n(low)} - vMirage.y - townFlame.y / townFlat * ${n(roofs.ahead)};
  townBlaze *= mix(1.0, ${n(roofs.gain)} * (1.0 - ${n(roofs.dark)} * townAhead.y * smoothstep(${pair(roofs.high)}, townOver)), uTurn);
}`;
