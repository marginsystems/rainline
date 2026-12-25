import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import { TOWN_SKIN } from './town-skin.ts';

export const QUAY = {
  brick: [0.58, 0.27],
  tide: [0.3, 2.7],
  algae: [0.3, 0.335, 0.25],
  wet: { from: 0.32, to: 0.86, dark: 0.42, rough: 0.3, salt: { to: 1.22, colour: [0.5, 0.48, 0.43], share: 0.3 } },
  faces: 0.6,
  weathered: [0.58, 0.635, 0.78],
  stones: [0.62, 0.56],
  joint: 0.74,
  melt: { from: 0.02, to: 0.15, joint: 0.86 },
  patches: { metres: [6.4, 3.3], tone: [0.7, 1.18] },
  arch: { every: 8.6, half: 2.6, spring: 3.8, sill: 0.62, deep: 0.85, ring: 0.46, stones: 0.56 },
  ringStone: [0.45, 0.435, 0.415],
  reveal: [0.3, 0.255, 0.2],
  doors: { green: [0.04, 0.086, 0.063], blue: [0.052, 0.09, 0.126], wood: [0.125, 0.082, 0.055], plank: 0.27, shares: [0.28, 0.52, 0.72] },
  vault: { dark: [0.02, 0.018, 0.017], glow: [0.95, 0.46, 0.16], lamp: 3.5, reach: 0.17 },
  shade: { under: 0.5, soft: 1.5 },
  coping: { deep: 0.42, colour: [0.5, 0.49, 0.47], shadow: [0.2, 0.62] },
  streaks: { metres: [0.7, 7.5], from: [0.42, 0.86], share: 0.66, colour: [0.135, 0.126, 0.112] },
  end: { brick: [0.94, 0.41], stones: [0.84, 0.28], tint: [1.16, 1.02, 0.84], splash: { road: 0, metres: 0.8, dark: 0.66 } },
  above: 0.1,
} as const;

export interface Terrace {
  readonly foot: number;
  readonly top: number;
}

export interface QuayWall {
  readonly along: readonly [number, number];
  readonly inland: readonly [number, number];
  readonly start: number;
  readonly top: number;
  readonly terraces: readonly Terrace[];
}

export function archEdge(across: number, up: number): number {
  const { half, spring, sill } = QUAY.arch, high = up - spring;
  return Math.max(high > 0 ? Math.hypot(across, high) - half : Math.abs(across) - half, sill - up);
}

const { arch, brick, doors, vault, shade, coping, streaks, tide, patches, end, wet } = QUAY, { lamp, street, sky } = TOWN_SKIN.night;

const terraceFoot = (terraces: readonly Terrace[]): string => terraces.reduceRight((above, { foot, top }) => `vMirage.y < ${number(top + QUAY.above)} ? ${number(foot)} : ${above}`, number(terraces.at(-1)?.top ?? 0));

export const QUAY_PARS = `float quayArch(vec2 at){
  float high = at.y - ${number(arch.spring)};
  return max(high > 0.0 ? length(vec2(at.x, high)) - ${number(arch.half)} : abs(at.x) - ${number(arch.half)}, ${number(arch.sill)} - at.y);
}
float quayNoise(vec2 at){
  vec2 cell = floor(at), inside = fract(at);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), inside.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

export function quayFragment({ along, inland, start, top, terraces }: QuayWall): string {
  return `vec3 quayWay = inverseTransformDirection(normal, viewMatrix);
bool quaySea = -dot(quayWay.xz, ${vector(inland)}) > ${number(QUAY.faces)}, quayEnd = abs(dot(quayWay.xz, ${vector(along)})) > ${number(QUAY.faces)};
vec2 quaySize = quayEnd ? ${vector(end.brick)} : ${vector(brick)}, quayBrick = vec2(quayEnd ? dot(vMirage.xz, ${vector(inland)}) : vMirage.x + vMirage.z, vMirage.y) / quaySize;
quayBrick.x += 0.5 * mod(floor(quayBrick.y), 2.0);
vec2 quayJoint = min(fract(quayBrick), 1.0 - fract(quayBrick)) * quaySize, quayBlur = vec2(max(fwidth(vMirage.y), 0.01)), quayTone = quayEnd ? ${vector(end.stones)} : ${vector(QUAY.stones)};
float quayFar = smoothstep(${number(QUAY.melt.from)}, ${number(QUAY.melt.to)}, quayBlur.x);
diffuseColor.rgb *= ${vector(QUAY.weathered)} * (quayTone.x + quayTone.y * mix(shardHash(floor(quayBrick)), 0.5, quayFar)) * mix(mix(${number(QUAY.joint)}, 1.0, smoothstep(0.012, 0.03 + quayBlur.x, min(quayJoint.x, quayJoint.y))), ${number(QUAY.melt.joint)}, quayFar);
float quayUp = vMirage.y - ${number(LAND.seaLevel)}, quaySoft = quayBlur.x * 1.4;
if (quayEnd) diffuseColor.rgb *= ${vector(end.tint)} * mix(${number(end.splash.dark)}, 1.0, smoothstep(${number(end.splash.road)}, ${number(end.splash.road + end.splash.metres)}, vMirage.y));
if ((quaySea || quayEnd) && vMirage.y < ${number(top)}) {
  float quayRun = quayEnd ? dot(vMirage.xz, ${vector(inland)}) : dot(vMirage.xz, ${vector(along)}) - ${number(start)};
  diffuseColor.rgb *= mix(${number(patches.tone[0])}, ${number(patches.tone[1])}, quayNoise(vec2(quayRun / ${number(patches.metres[0])} + 7.3, quayUp / ${number(patches.metres[1])})));
  float quayStreak = smoothstep(${streaks.from.map(number).join(', ')}, quayNoise(vec2(quayRun / ${number(streaks.metres[0])}, quayUp / ${number(streaks.metres[1])})));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(streaks.colour)}, quayStreak * ${number(streaks.share)});
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(coping.colour)}, smoothstep(${number(top - LAND.seaLevel - coping.deep)} - quaySoft, ${number(top - LAND.seaLevel - coping.deep)} + quaySoft, quayUp) * 0.8);
  diffuseColor.rgb *= 1.0 - ${number(coping.shadow[1])} * smoothstep(${number(top - LAND.seaLevel - coping.deep - coping.shadow[0])} - quaySoft, ${number(top - LAND.seaLevel - coping.deep)}, quayUp) * (1.0 - smoothstep(${number(top - LAND.seaLevel - coping.deep)}, ${number(top - LAND.seaLevel - coping.deep)} + quaySoft, quayUp));
}
if (quaySea && vMirage.y < ${number(top)}) {
  float quayBay = (dot(vMirage.xz, ${vector(along)}) - ${number(start)}) / ${number(arch.every)}, quayNumber = floor(quayBay), quayKind = shardHash(vec2(quayNumber, 4.7));
  vec2 quayAt = vec2((quayBay - quayNumber - 0.5) * ${number(arch.every)}, quayUp);
  float quayEdge = quayArch(quayAt), quayInside = 1.0 - smoothstep(-quaySoft, quaySoft, quayEdge);
  float quayRing = (1.0 - smoothstep(${number(arch.ring)} - quaySoft, ${number(arch.ring)} + quaySoft, quayEdge)) * step(${number(arch.sill)}, quayUp);
  float quayTurn = quayAt.y > ${number(arch.spring)} ? atan(quayAt.y - ${number(arch.spring)}, quayAt.x) * ${number(arch.half)} : quayAt.y, quayStone = quayTurn / ${number(arch.stones)};
  float quayGap = smoothstep(0.03, 0.06 + quaySoft, min(fract(quayStone), 1.0 - fract(quayStone)) * ${number(arch.stones)});
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(QUAY.ringStone)} * (0.84 + 0.3 * shardHash(vec2(floor(quayStone), quayNumber))) * mix(0.68, 1.0, quayGap), quayRing);
  if (quayInside > 0.0) {
    vec3 quayLook = normalize(vMirage - cameraPosition);
    vec2 quayDeep = quayAt + vec2(dot(quayLook.xz, ${vector(along)}), quayLook.y) / max(dot(quayLook.xz, ${vector(inland)}), 0.08) * ${number(arch.deep)};
    float quayDoor = quayArch(quayDeep), quayPlank = quayDeep.x / ${number(doors.plank)};
    vec3 quayPaint = quayKind < ${number(doors.shares[0])} ? ${vector(doors.green)} : quayKind < ${number(doors.shares[1])} ? ${vector(doors.blue)} : ${vector(doors.wood)};
    quayPaint *= (0.78 + 0.44 * shardHash(vec2(floor(quayPlank), quayNumber))) * mix(0.5, 1.0, smoothstep(0.02, 0.05 + quaySoft, min(fract(quayPlank), 1.0 - fract(quayPlank)) * ${number(doors.plank)}));
    quayPaint *= mix(0.35, 1.0, smoothstep(0.03, 0.06 + quaySoft, abs(quayDeep.x)));
    float quayOpen = step(${number(doors.shares[2])}, quayKind);
    quayPaint = mix(quayPaint, ${vector(vault.dark)}, quayOpen) * mix(${number(shade.under)}, 1.0, smoothstep(0.0, ${number(shade.soft)}, -quayDoor));
    vec3 quayBehind = mix(quayPaint, ${vector(QUAY.reveal)} * (0.8 + 0.3 * shardHash(floor(vec2(quayStone, quayNumber)))), smoothstep(-quaySoft, quaySoft, quayDoor));
    diffuseColor.rgb = mix(diffuseColor.rgb, quayBehind, quayInside);
    totalEmissiveRadiance += ${vector(vault.glow)} * quayInside * quayOpen * uTurn * (1.0 - smoothstep(-0.2, 0.4, quayDoor) * 0.6) * exp(-dot(quayDeep - vec2(0.0, ${number(vault.lamp)}), quayDeep - vec2(0.0, ${number(vault.lamp)})) * ${number(vault.reach)});
    roughnessFactor = mix(roughnessFactor, 0.85, quayInside);
  }
}
diffuseColor.rgb *= mix(${vector(QUAY.algae)}, vec3(1.0), smoothstep(${tide.map(number).join(', ')}, quayUp));
if ((quaySea || quayEnd) && vMirage.y < ${number(top)}) {
  float quayLap = quayUp + (quayNoise(vec2(dot(vMirage.xz, quayEnd ? ${vector(inland)} : ${vector(along)}) * 0.9, 2.3)) - 0.5) * 0.5, quayWet = 1.0 - smoothstep(${number(wet.from)} - quaySoft, ${number(wet.to)} + quaySoft, quayLap);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(wet.salt.colour)}, (1.0 - quayWet) * (1.0 - smoothstep(${number(wet.to)} - quaySoft, ${number(wet.salt.to)} + quaySoft, quayLap)) * ${number(wet.salt.share)});
  diffuseColor.rgb *= mix(1.0, ${number(wet.dark)}, quayWet);
  roughnessFactor = mix(roughnessFactor, ${number(wet.rough)}, quayWet);
}
float quayStreet = vMirage.y > ${number(top + QUAY.above)} ? exp(-max(vMirage.y - (${terraceFoot(terraces)}), 0.0) / ${number(street.metres)}) * ${number(street.bright)} : 0.0;
totalEmissiveRadiance += diffuseColor.rgb * uTurn * (${vector(lamp.colour)} * quayStreet + ${vector(sky.wall)});`;
}
