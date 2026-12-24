import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { LOD_FADE, lodGlide } from '../../render/lod-fade.ts';
import type { Facing } from './facing.ts';
import type { MirageUniforms } from './finish.ts';
import { glslNumber } from './glsl.ts';
import { LAND } from './ground-plan.ts';

export const CROSSFADE = {
  share: 0.15,
  least: 3,
  leaving: 0.88,
  glidePerSecond: 0.4,
  shadowCell: 0.07,
  shadowWrap: 256,
  cutStep: 4,
} as const;

export type FadeMeasure = 'detail' | 'metres';

export interface Fade {
  readonly from: number;
  readonly to: number;
  readonly size: number;
}

export const fadeWidth = (edge: number): number => Math.max(CROSSFADE.least, Math.abs(edge) * CROSSFADE.share);
export const fadeEnd = (edge: number): number => Math.abs(edge) + fadeWidth(edge);

export function fadeShare(edge: number, away: number): number {
  const share = clamp((away - Math.abs(edge)) / fadeWidth(edge), 0, 1);
  return share * share * (3 - 2 * share);
}

export function fadeOf(inner: number, outer: number, away: number, detail = 1): Fade {
  const leaving = outer < 0, gone = outer === 0 ? 0 : fadeShare(outer, leaving ? away : away / detail);
  return { from: leaving ? 0 : gone, to: inner === 0 ? 1 : fadeShare(inner, away / detail), size: leaving ? 1 - gone : 1 };
}

export const fadeKeeps = ({ from, to, size }: Fade, noise: number): boolean => size > 0 && noise >= from && noise < to;

export const fadeSent = ({ from, to }: Fade): number => (from > 0 ? from : to - 1);
export const sentKeeps = (sent: number, noise: number): boolean => noise >= sent && noise < 1 + sent;
export const fadesApart = (inner: number, outer: number): boolean => inner === 0 || outer === 0 || fadeEnd(inner) <= Math.abs(outer);

export function fadeHolds(inner: number, outer: number, away: number, detail: number, room: number): boolean {
  if (inner > 0 && away + room <= inner * detail) return false;
  return outer === 0 || away - room < fadeEnd(outer) * (outer < 0 ? 1 : detail);
}

export function fadeWhole(inner: number, outer: number, away: number, detail: number, room: number): boolean {
  return (inner === 0 || away - room >= fadeEnd(inner) * detail) && (outer === 0 || away + room <= Math.abs(outer) * (outer < 0 ? 1 : detail));
}

export function watch({ uWatch, uTime }: Pick<MirageUniforms, 'uWatch' | 'uTime'>, at: Facing): Facing {
  const held = uWatch.value, seconds = uTime.value, elapsed = held.w < 0 ? Infinity : clamp(seconds - held.w, 0, LOD_FADE.maxGlideSeconds);
  held.set(at.x, at.z, lodGlide(held.z, at.detail, elapsed * CROSSFADE.glidePerSecond), seconds);
  return { x: at.x, z: at.z, yaw: at.yaw, detail: held.z };
}

const noiseGlsl = (spot: string): string => `fract(${glslNumber(LOD_FADE.noiseScale)} * fract(dot(${spot}, vec2(${LOD_FADE.noiseStep.map(glslNumber).join(', ')}))))`;

const FADE_PARS = `attribute vec4 aFade;
uniform vec4 uWatch;
uniform float uTurn;
varying float vFade;
float fadeShare(float edge, float away){
  float begins = abs(edge), share = clamp((away - begins) / max(${glslNumber(CROSSFADE.least)}, begins * ${glslNumber(CROSSFADE.share)}), 0.0, 1.0);
  return share * share * (3.0 - 2.0 * share);
}`;

const fadeWeights = (measure: FadeMeasure): string => `float fadeAway = distance(instanceMatrix[3].xz, uWatch.xy), fadeSeen = ${measure === 'detail' ? 'fadeAway / uWatch.z' : 'fadeAway'};
float fadeTo = aFade.x == 0.0 ? 1.0 : fadeShare(aFade.x, fadeSeen), fadeFrom = aFade.y == 0.0 ? 0.0 : fadeShare(aFade.y, aFade.y < 0.0 ? fadeAway : fadeSeen);`;

const leave = (shrunk: string): string => `if (aFade.y < 0.0) {
  ${shrunk} *= 1.0 - fadeFrom;
  fadeFrom = step(1.0, fadeFrom);
}
if (fadeTo <= fadeFrom) transformed = vec3(0.0);`;

const CUT_STEP = glslNumber(CROSSFADE.cutStep), SENT = 'fadeFrom > 0.0 ? fadeFrom : fadeTo - 1.0', gone = (noise: string, sent: string): string => `if (${noise} < ${sent} || ${noise} >= 1.0 + ${sent}) discard;`;

export const FADE_GLSL = {
  vertexPars: FADE_PARS,
  vertex: (measure: FadeMeasure, slim: boolean): string => `${fadeWeights(measure)}
if (cameraPosition.y < ${glslNumber(LAND.seaLevel)}) fadeTo = 1.0;
if (aFade.w > 0.5 ? uTurn >= 1.0 : aFade.w < -0.5 && uTurn <= 0.0) fadeTo = 0.0;
${leave(slim ? 'vSlim' : 'transformed')}
vFade = (${SENT}) + ${CUT_STEP} * aFade.w;`,
  fragmentPars: 'varying float vFade;',
  fragment: `float fadeCut = floor(vFade / ${CUT_STEP} + 0.5), fadeKept = vFade - ${CUT_STEP} * fadeCut, fadeNoise = ${noiseGlsl('floor(gl_FragCoord.xy)')};
${gone('fadeNoise', 'fadeKept')}`,
} as const;

export interface ShadeOptions {
  readonly fade: FadeMeasure;
  readonly world?: 'day' | 'night' | 'both';
  readonly declare?: string;
  readonly body?: string;
  readonly pars?: string;
  readonly cutout?: string;
  readonly uniforms?: Readonly<Record<string, THREE.IUniform>>;
}

const PRESENT = {
  day: '1.0 - uTurn',
  night: 'uTurn',
  both: 'aFade.w > 0.5 ? 1.0 - uTurn : aFade.w < -0.5 ? uTurn : 1.0',
} as const;

export function fadedDepth(source: THREE.MeshStandardMaterial, shared: Pick<MirageUniforms, 'uWatch' | 'uTurn'>, options: ShadeOptions): THREE.MeshDepthMaterial {
  const holed = source.alphaTest > 0 || source.alphaToCoverage, depth = new THREE.MeshDepthMaterial({ map: source.map, alphaTest: source.alphaTest, side: source.side }), { fade, world, declare = '', body = '', pars = '', cutout = '' } = options;
  const recipe = `mirage-shade-${JSON.stringify([holed, fade, world, declare, body, pars, cutout])}`;
  depth.customProgramCacheKey = () => recipe;
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uWatch: shared.uWatch, uTurn: shared.uTurn }, options.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
${FADE_PARS}
varying vec3 vShade;
${declare}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${body}
${fadeWeights(fade)}
if (aFade.z > 0.0) fadeFrom = max(fadeFrom, fadeShare(aFade.z, fadeSeen));
float shadePresent = ${world ? PRESENT[world] : '1.0'};
if (shadePresent <= 0.0) fadeTo = 0.0;
${leave('transformed')}
vFade = ${SENT};
vShade = vec3((mat3(viewMatrix) * (modelMatrix * (instanceMatrix * vec4(transformed, 1.0))).xyz).xy, shadePresent);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vFade;
varying vec3 vShade;
${pars}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
float shadeNoise = ${noiseGlsl(`mod(floor(vShade.xy / ${glslNumber(CROSSFADE.shadowCell)}), ${glslNumber(CROSSFADE.shadowWrap)})`)};
if (shadeNoise >= vShade.z) discard;
shadeNoise /= max(vShade.z, 0.001);
${gone('shadeNoise', 'vFade')}`)
      .replace('#include <map_fragment>', holed ? '#include <map_fragment>' : '')
      .replace('#include <alphatest_fragment>', `${cutout}\n#include <alphatest_fragment>`);
  };
  source.addEventListener('dispose', () => depth.dispose());
  return depth;
}
