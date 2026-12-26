import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { finiteRgb } from '../../render/lens-pass.ts';
import type { PlanarReflection } from '../../render/reflection.ts';
import { mirrorBorder, WET_MIRROR } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { DECK_NOISE, JOINT_GLOW, JOINT_STEEL, jointWear, type JointStep } from './deck-joint.ts';
import { DECK_BANDS, DECK_LOCK, DECK_LOCKED, DECK_LOOK, deckLit, type DeckClock } from './deck-skin.ts';
import { finish, LAMPS, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { RUNS_OFF } from './pour.ts';

export const RAMP_SKIN = {
  scan: 2.7,
  mean: [0.254, 0.235, 0.193],
  albedo: [0.1, 0.101, 0.103],
  second: { scale: 0.71, turn: 0.64, shift: [0.31, 0.77], cells: [3.1, 4.3], share: [0.3, 0.7], least: 0.72, grain: 0.75 },
  wet: { broad: [4.6, 12.5], middle: [1.35, 4.4], fine: [0.37, 1.05], share: [0.5, 0.32, 0.18], from: [0.22, 0.78], dark: 0.5, kerb: [0.24, 0.7], seam: [0.15, 0.22], day: 0.25, fresh: [6, 78] },
  rough: { damp: 0.55, wet: 0.34, far: 0.5, grain: 0.06 },
  flat: { damp: 0.35, wet: 0.45, far: [0.02, 0.32], most: 0.97 },
  tracks: { away: 0.92, wide: 0.52, dark: 0.13 },
  seam: { across: 2.93, wide: 0.01, joint: 0.024, dark: 0.6 },
  shine: { damp: 0.5, wet: 0.72, steel: 1, sky: [0.42, 0.78], shown: 0.75 },
  mirror: { gain: 4.6, film: 0.85, share: [0.42, 0.95], high: [0.03, 0.4], along: [SKY.nose - 6, SKY.climbs], bend: 0.02, probes: 8 },
  glow: { warm: [1, 0.76, 0.5], floor: 0.24, pool: 1.25, along: 4.6, across: 3.1, every: 4.7, last: SKY.leaps - 2.4, grows: [0.55, 1.5] },
  arrows: { at: SKY.leaps - 24, every: 8, count: 3, lean: 0.85, wide: 0.42, out: 4.6 },
  lip: { deep: 1.1, block: 1.1, red: [0.42, 0.035, 0.02] },
} as const;

const { scan, mean, albedo, second, wet, rough, flat, tracks, seam, shine, mirror, glow, arrows, lip } = RAMP_SKIN, { lines } = DECK_LOOK;

const turned = `mat2(${[Math.cos(second.turn), Math.sin(second.turn), -Math.sin(second.turn), Math.cos(second.turn)].map((part) => n(Number((part * second.scale).toFixed(4)))).join(', ')})`;
const cloud = (cells: readonly [number, number], shift: number): string => `deckCloud(vDeck / ${v(cells)} + ${n(shift)}, deckSoft / ${v(cells)})`;

export const lampGrows = (along: number): number => {
  const share = Math.min(1, Math.max(0, (along - SKY.nose) / (SKY.leaps - SKY.nose)));
  return glow.grows[0] + (glow.grows[1] - glow.grows[0]) * share * share;
};

const MIRROR_PARS = `uniform sampler2D tReflection;
uniform mat4 uReflectionMatrix;
uniform float uMirror;
uniform float uMirrorGain;
${WET_MIRROR}`;

const dampness = (light: boolean): string => {
  const [broad, middle, fine] = wet.share, all = light ? broad + middle : 1;
  return [`${cloud(wet.broad, 0)} * ${n(Number((broad / all).toFixed(4)))}`, `${cloud(wet.middle, 17)} * ${n(Number((middle / all).toFixed(4)))}`, ...(light ? [] : [`${cloud(wet.fine, 5)} * ${n(fine)}`])].join(' + ');
};

function surface(from: number, long: number, step: JointStep, light: boolean): string {
  return `vec2 deckSoft = max(fwidth(vDeck), vec2(0.0005));
float deckOut = abs(vDeck.x), deckNear = min(vRails.x - vDeck.x, vRails.y + vDeck.x), deckRush = smoothstep(${flat.far.map(n).join(', ')}, deckSoft.y);
${deckLit}
vec3 deckScan = mix(sampledDiffuseColor.rgb, texture2D(map, ${turned} * vMapUv + ${v(second.shift)}).rgb, smoothstep(${second.share.map(n).join(', ')}, deckNoise(vDeck / ${v(second.cells)} + 40.0))) / ${v(mean)};
deckScan = mix(vec3(1.0), max(deckScan, vec3(${n(second.least)})), ${n(second.grain)});
float deckSeamAway = deckOff(vDeck.x - ${n(seam.across / 2)}, ${n(seam.across)}), deckJointAway = deckOff(vDeck.y - ${n(from)}, ${n(long)});
float deckHeld = exp(-max(deckNear, 0.0) / ${n(wet.kerb[1])}) * ${n(wet.kerb[0])} + exp(-min(abs(deckSeamAway), abs(deckJointAway)) / ${n(wet.seam[1])}) * ${n(wet.seam[0])};
float deckDamp = ${dampness(light)};
float deckFresh = (1.0 - smoothstep(vLock + ${n(wet.fresh[0])}, vLock + ${n(wet.fresh[1])}, uStation)) * (0.55 + 0.45 * deckDamp);
float deckWet = max(smoothstep(${wet.from.map(n).join(', ')}, deckDamp + deckHeld) * mix(${n(wet.day)}, 1.0, uTurn), deckFresh);
float deckTrack = (abs(vDeck.x + (deckNoise(vec2(vDeck.y / 31.0, 7.0)) - 0.5) * 1.6) - ${n(tracks.away)}) / ${n(tracks.wide)}, deckUsed = exp(-deckTrack * deckTrack);
float deckGap = max(deckBand(deckJointAway, ${n(seam.joint)}, deckSoft.y), deckBand(deckSeamAway, ${n(seam.wide)}, deckSoft.x) * (0.5 + 0.5 * deckNoise(vec2(vDeck.y * 0.8, 3.0))));
diffuseColor.rgb = diffuse * ${v(mean)} * deckScan * mix(1.0, ${n(wet.dark)}, deckWet) * (1.0 - ${n(tracks.dark)} * deckUsed) * (1.0 - ${n(seam.dark)} * deckGap);
roughnessFactor = clamp(max(mix(${n(rough.damp)}, ${n(rough.wet)}, deckWet), ${n(rough.far)} * deckRush) + (deckScan.g - 1.0) * ${n(rough.grain)} * (1.0 - deckRush), ${n(rough.wet)}, 1.0);
normal = normalize(mix(normal, nonPerturbedNormal, clamp(${n(flat.damp)} + ${n(flat.wet)} * deckWet + deckRush, 0.0, ${n(flat.most)})));
${jointWear(step)}`;
}

const PAINT = `float deckDash = deckBand(deckOff(vDeck.y, ${n(lines.every)}), ${n(lines.dash)}, deckSoft.y), deckMark = max(deckBand(deckNear - ${n(lines.inside)}, ${n(lines.wide)}, deckSoft.x), deckBand(vDeck.x, ${n(lines.centre)}, deckSoft.x) * deckDash);
float deckVee = vDeck.y + deckOut * ${n(arrows.lean)} - ${n(arrows.at)}, deckArrow = deckBand(deckOff(deckVee, ${n(arrows.every)}), ${n(arrows.wide)}, max(deckSoft.y, deckSoft.x)) * step(${n(-arrows.every / 2)}, deckVee) * step(deckVee, ${n(arrows.every * (arrows.count - 0.5))}) * (1.0 - smoothstep(${n(arrows.out)}, ${n(arrows.out + 0.05)}, deckOut));
deckMark = max(deckMark * (1.0 - step(${n(-arrows.every / 2)}, deckVee) * step(deckOut, 1.0)), deckArrow);
float deckLip = smoothstep(${n(SKY.leaps - lip.deep)} - deckSoft.y, ${n(SKY.leaps - lip.deep)}, vDeck.y), deckBlock = step(0.5, fract(vDeck.x / ${n(lip.block * 2)} + 0.25));
vec3 deckPaint = mix(${v(lines.paint)}, ${v(lip.red)}, deckLip * deckBlock);
deckMark = max(deckMark, deckLip) * (1.0 - 0.28 * smoothstep(0.52, 0.8, deckNoise(vDeck * vec2(3.7, 1.9)) * 0.5 + deckScan.g * 0.32)) * (1.0 - 0.3 * deckRubber) * (1.0 - joinOn);
diffuseColor.rgb = mix(diffuseColor.rgb, deckPaint * (0.8 + 0.2 * deckScan.g), deckMark * (1.0 - deckGap));
roughnessFactor = mix(roughnessFactor, ${n(lines.rough)}, deckMark);`;

const POOLS = `float deckLampOff = deckOff(vDeck.y - ${n(glow.last)}, ${n(glow.every)}), deckClimb = clamp((vDeck.y - ${n(SKY.nose)}) / ${n(SKY.leaps - SKY.nose)}, 0.0, 1.0);
float deckPool = ${n(glow.pool)} * mix(${n(glow.grows[0])}, ${n(glow.grows[1])}, deckClimb * deckClimb) * deckLit * exp(-deckLampOff * deckLampOff / ${n(glow.along)} - max(deckNear, 0.0) / ${n(glow.across)});
totalEmissiveRadiance += diffuseColor.rgb * ${v(glow.warm)} * (${n(glow.floor)} + deckPool) * mix(1.0, ${n(lines.night)}, deckMark) * ${JOINT_GLOW} * uTurn;`;

const REFLECTS = `float deckShown = 0.0;
if (uMirror * uTurn > 0.0) {
  vec4 deckAt = uReflectionMatrix * vec4(vMirage, 1.0);
  vec3 deckEye = cameraPosition - vMirage;
  vec2 deckUv = deckAt.xy / max(deckAt.w, 0.0001) + (normal.xy - nonPerturbedNormal.xy) * ${n(mirror.bend)};
  float deckFilm = mix(deckWet, 0.7, joinOn) * ${n(mirror.film)};
  ${mirrorBorder('deckBorder', 'deckUv')}
  deckShown = step(0.0001, deckAt.w) * deckBorder.x * deckBorder.y * (1.0 - smoothstep(${mirror.high.map(n).join(', ')}, abs(vMirage.y))) * (1.0 - smoothstep(${mirror.along.map(n).join(', ')}, vDeck.y)) * uTurn;
  vec3 deckSeen = wetMirror(deckUv, deckEye, deckAt.w, deckFilm, 0.0);
  totalEmissiveRadiance += ${finiteRgb('deckSeen')} * wetShare(deckEye, deckFilm) * mix(${mirror.share.map(n).join(', ')}, deckWet) * (1.0 - 0.6 * deckMark) * deckShown * uMirror;
}`;

const SHINES = `float deckPeak = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
reflectedLight.directSpecular *= mix(1.0, mix(mix(${n(shine.damp)}, ${n(shine.wet)}, deckWet), ${n(shine.steel)}, joinOn) / (1.0 + max(deckPeak - ${n(LAMPS.sheen.from[1])}, 0.0) * ${n(LAMPS.sheen.soft[1])}), uTurn);
radiance *= mix(1.0, mix(mix(${shine.sky.map(n).join(', ')}, deckWet), 1.0, joinOn) * (1.0 - ${n(shine.shown)} * deckShown), uTurn);`;

export interface RampSite {
  readonly from: number;
  readonly long: number;
  readonly step: JointStep;
  readonly mirror?: PlanarReflection | undefined;
  readonly probes?: number | undefined;
  readonly light?: boolean;
}

export function rampSkin(shared: MirageUniforms, clock: DeckClock, { from, long, step, mirror: seen, probes = 1, light = false }: RampSite): THREE.MeshStandardMaterial {
  const [red, green, blue] = albedo.map((share, i) => share / (mean[i] ?? 1));
  return finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1 / scan), color: new THREE.Color().setRGB(red ?? 1, green ?? 1, blue ?? 1), roughness: 1 }), shared, 'ramp-deck', {
    probes: true,
    uniforms: { ...clock, tReflection: { value: seen?.target.texture ?? null }, uReflectionMatrix: { value: seen?.textureMatrix ?? new THREE.Matrix4() }, uMirror: seen?.strength ?? { value: 0 }, uMirrorGain: { value: mirror.gain }, uMirrorStretch: { value: light ? 1 : Math.max(1, Math.min(mirror.probes, probes)) } },
    vertex: { declare: `${DECK_LOCK.declare}\nattribute vec2 aRails;\nattribute float aEdge;\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;`, body: `${DECK_LOCK.body}\nvDeck = uv;\nvRails = aRails;\nvEdge = aEdge;` },
    declare: `${DECK_LOCKED}\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;\n${DECK_BANDS}\n${DECK_NOISE}\n${MIRROR_PARS}`,
    fragment: `${surface(from, long, step, light)}\n${PAINT}\n${RUNS_OFF}\n${JOINT_STEEL}\n${POOLS}\n${REFLECTS}\n${DAY_FILL_GLSL}`,
    lit: SHINES,
  });
}
