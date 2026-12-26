import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { finiteRgb } from '../../render/lens-pass.ts';
import type { PlanarReflection } from '../../render/reflection.ts';
import { mirrorBorder, WET_MIRROR } from '../road-material.ts';
import { BROOM_PARS, broomBody, broomColour, broomMaps } from './broom.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { DECK_NOISE, JOINT_GLOW, JOINT_STEEL, jointWear, type JointStep } from './deck-joint.ts';
import { DECK_BANDS, DECK_LOCK, DECK_LOCKED, DECK_LOOK, deckLit, type DeckClock } from './deck-skin.ts';
import { finish, LAMPS, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { RUNS_OFF } from './pour.ts';

export const RAMP_SKIN = {
  albedo: [0.07, 0.077, 0.086],
  relief: 1.1,
  wet: { broad: [2.9, 31], middle: [0.95, 12.5], fine: [0.34, 3.4], share: [0.46, 0.34, 0.2], from: [0.02, 0.6], dark: 0.66, lane: 0.16, kerb: [0.24, 0.7], seam: [0.15, 0.22], day: 0.25, fresh: [6, 78] },
  rough: { damp: 0.55, wet: 0.34, far: 0.5, grain: 0.07 },
  flat: { damp: 0.3, wet: 0.45, far: [0.02, 0.32], most: 0.97 },
  spark: { gain: 0.6, range: [-0.55, 0.9], mirror: 0.4 },
  seam: { across: 2.93, wide: 0.009, joint: 0.02, dark: 0.5 },
  shine: { damp: 0.5, wet: 0.72, steel: 1, sky: [0.42, 0.78], shown: 0.75 },
  mirror: { gain: 4.6, film: 0.85, share: [0.42, 0.95], high: [0.03, 0.4], along: [SKY.nose - 6, SKY.climbs], bend: 0.02, probes: 8 },
  glow: { warm: [1, 0.9, 0.78], floor: 0.24, pool: 1.25, along: 4.6, across: 3.1, every: 4.7, last: SKY.leaps - 2.4, grows: [0.55, 1.5] },
  arrows: { at: SKY.leaps - 24, every: 8, count: 3, lean: 0.85, wide: 0.42, out: 4.6 },
  lip: { deep: 1.1, block: 1.1, red: [0.42, 0.035, 0.02] },
} as const;

const { albedo, relief, wet, rough, flat, spark, seam, shine, mirror, glow, arrows, lip } = RAMP_SKIN, { lines } = DECK_LOOK;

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
  return `vec2 deckSoft = max(fwidth(vDeck), vec2(0.0005)), deckIn = vDeck - ${v([-seam.across / 2, from])};
float deckOut = abs(vDeck.x), deckNear = min(vRails.x - vDeck.x, vRails.y + vDeck.x), deckRush = smoothstep(${flat.far.map(n).join(', ')}, deckSoft.y);
${deckLit}
${broomBody({ at: 'vDeck', soft: 'deckSoft', inside: 'deckIn', slab: [seam.across, long], lanes: [0], light, mottled: !light })}
float deckGrain = clamp(broomNear, ${spark.range.map(n).join(', ')}), deckSpark = 1.0 + deckGrain * ${n(spark.gain)};
float deckSeamAway = deckOff(deckIn.x, ${n(seam.across)}), deckJointAway = deckOff(deckIn.y, ${n(long)});
float deckHeld = exp(-max(deckNear, 0.0) / ${n(wet.kerb[1])}) * ${n(wet.kerb[0])} + exp(-min(abs(deckSeamAway), abs(deckJointAway)) / ${n(wet.seam[1])}) * ${n(wet.seam[0])};
float deckDamp = ${dampness(light)};
float deckFresh = (1.0 - smoothstep(vLock + ${n(wet.fresh[0])}, vLock + ${n(wet.fresh[1])}, uStation)) * (0.55 + 0.45 * deckDamp);
float deckWet = max(smoothstep(${wet.from.map(n).join(', ')}, deckDamp + deckHeld + broomLane * ${n(wet.lane)}) * mix(${n(wet.day)}, 1.0, uTurn), deckFresh);
float deckGap = max(deckBand(deckJointAway, ${n(seam.joint)}, deckSoft.y), deckBand(deckSeamAway, ${n(seam.wide)}, deckSoft.x) * (0.5 + 0.5 * deckNoise(vec2(vDeck.y * 0.8, 3.0))));
diffuseColor.rgb *= broomTone * mix(1.0, ${n(wet.dark)}, deckWet) * (1.0 - ${n(seam.dark)} * deckGap);
roughnessFactor = clamp(max(mix(${n(rough.damp)}, ${n(rough.wet)}, deckWet), ${n(rough.far)} * deckRush) - deckGrain * ${n(rough.grain)} * (1.0 - deckRush), ${n(rough.wet)}, 1.0);
normal = normalize(mix(normal, nonPerturbedNormal, clamp(${n(flat.damp)} + ${n(flat.wet)} * deckWet + deckRush, 0.0, ${n(flat.most)})));
${jointWear(step)}`;
}

const PAINT = `float deckDash = deckBand(deckOff(vDeck.y, ${n(lines.every)}), ${n(lines.dash)}, deckSoft.y), deckMark = max(deckBand(deckNear - ${n(lines.inside)}, ${n(lines.wide)}, deckSoft.x), deckBand(vDeck.x, ${n(lines.centre)}, deckSoft.x) * deckDash);
float deckVee = vDeck.y + deckOut * ${n(arrows.lean)} - ${n(arrows.at)}, deckArrow = deckBand(deckOff(deckVee, ${n(arrows.every)}), ${n(arrows.wide)}, max(deckSoft.y, deckSoft.x)) * step(${n(-arrows.every / 2)}, deckVee) * step(deckVee, ${n(arrows.every * (arrows.count - 0.5))}) * (1.0 - smoothstep(${n(arrows.out)}, ${n(arrows.out + 0.05)}, deckOut));
deckMark = max(deckMark * (1.0 - step(${n(-arrows.every / 2)}, deckVee) * step(deckOut, 1.0)), deckArrow);
float deckLip = smoothstep(${n(SKY.leaps - lip.deep)} - deckSoft.y, ${n(SKY.leaps - lip.deep)}, vDeck.y), deckBlock = step(0.5, fract(vDeck.x / ${n(lip.block * 2)} + 0.25));
vec3 deckPaint = mix(${v(lines.paint)}, ${v(lip.red)}, deckLip * deckBlock);
deckMark = max(deckMark, deckLip) * (1.0 - 0.28 * smoothstep(0.52, 0.8, deckNoise(vDeck * vec2(3.7, 1.9)) * 0.5 + 0.32 + broomNear * 0.32)) * (1.0 - 0.3 * deckRubber) * (1.0 - joinOn);
diffuseColor.rgb = mix(diffuseColor.rgb, deckPaint * (1.0 + 0.2 * broomNear), deckMark * (1.0 - deckGap));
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
  totalEmissiveRadiance += ${finiteRgb('deckSeen')} * wetShare(deckEye, deckFilm) * mix(${mirror.share.map(n).join(', ')}, deckWet) * (1.0 - 0.6 * deckMark) * (1.0 + deckGrain * ${n(spark.mirror)}) * deckShown * uMirror;
}`;

const SHINES = `float deckPeak = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
reflectedLight.directSpecular *= mix(1.0, mix(min(mix(${n(shine.damp)}, ${n(shine.wet)}, deckWet) * deckSpark, 1.0), ${n(shine.steel)}, joinOn) / (1.0 + max(deckPeak - ${n(LAMPS.sheen.from[1])}, 0.0) * ${n(LAMPS.sheen.soft[1])}), uTurn);
radiance *= mix(1.0, mix(min(mix(${shine.sky.map(n).join(', ')}, deckWet) * deckSpark, 1.0), 1.0, joinOn) * (1.0 - ${n(shine.shown)} * deckShown), uTurn);`;

export interface RampSite {
  readonly from: number;
  readonly long: number;
  readonly step: JointStep;
  readonly mirror?: PlanarReflection | undefined;
  readonly probes?: number | undefined;
  readonly light?: boolean;
}

export function rampSkin(shared: MirageUniforms, clock: DeckClock, { from, long, step, mirror: seen, probes = 1, light = false }: RampSite): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ ...broomMaps(), color: broomColour(albedo), roughness: 1, normalScale: new THREE.Vector2(relief, relief) }), shared, 'ramp-deck', {
    probes: true,
    keepsHue: true,
    uniforms: { ...clock, tReflection: { value: seen?.target.texture ?? null }, uReflectionMatrix: { value: seen?.textureMatrix ?? new THREE.Matrix4() }, uMirror: seen?.strength ?? { value: 0 }, uMirrorGain: { value: mirror.gain }, uMirrorStretch: { value: light ? 1 : Math.max(1, Math.min(mirror.probes, probes)) } },
    vertex: { declare: `${DECK_LOCK.declare}\nattribute vec2 aRails;\nattribute float aEdge;\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;`, body: `${DECK_LOCK.body}\nvDeck = uv;\nvRails = aRails;\nvEdge = aEdge;` },
    declare: `${DECK_LOCKED}\nvarying vec2 vDeck;\nvarying vec2 vRails;\nvarying float vEdge;\n${DECK_BANDS}\n${DECK_NOISE}\n${BROOM_PARS}\n${MIRROR_PARS}`,
    fragment: `${surface(from, long, step, light)}\n${PAINT}\n${RUNS_OFF}\n${JOINT_STEEL}\n${POOLS}\n${REFLECTS}\n${DAY_FILL_GLSL}`,
    lit: SHINES,
  });
}
