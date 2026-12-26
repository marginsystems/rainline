import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import type { Edges } from './deck-build.ts';
import { hazeAt, type MirageUniforms } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { dustLightAt } from './rise-dust-skin.ts';
import { TURN_GLSL } from './turning.ts';
import { spotOn, type DeckRow, type DeckSection } from './way-deck.ts';

export const POUR = {
  lasts: 92,
  begins: -8,
  under: 0.26,
  beside: 0.1,
  sunk: 0.6,
  falls: 9.81,
  drift: 0.34,
  steps: 6,
  apart: { right: 61.3, end: 17.7 },
  sheets: {
    mouth: [0.31, 0.42], sway: [0.83, 1.3, 0.72], stream: [1.27, 0.71], strand: [3.3, 1.9], drops: [12.5, 11], share: [0.34, 0.29, 0.22, 0.15],
    need: [0.8, 0.31], thins: 0.11, soft: 0.27, far: [0.35, 1.1], dries: 0.16,
  },
  look: { alpha: [0.3, 0.78], veil: { from: [0.2, 1.3], left: 0.55 }, key: [0.2, 0.46], air: 1.5, lamp: 1.25, colour: [0.86, 0.93, 0.96], edge: 0.3, spray: [0.6, 0.42] },
  runs: { lasts: 58, begins: -30, pace: 5.2, bends: [0.41, 0.13, 1.7], strands: [2.3, 0.2], threads: [7.4, 0.62], need: [1.02, 0.52], soft: 0.24, colour: [0.72, 0.76, 0.77], share: [0.62, 0.24], rough: 0.5 },
} as const;

const { sheets, look, runs } = POUR;

const fallen = (seconds: number): number => POUR.falls * seconds * seconds / 2;

export interface PourFlow {
  readonly joint?: number;
  readonly inside?: number;
}

export function pourCurtain(track: Track, { rows, to }: DeckSection, free: (row: DeckRow) => Edges, { joint = POUR.lasts, inside = 1 }: PourFlow = {}): THREE.BufferGeometry | null {
  const { under, beside, sunk, drift, steps, falls, apart } = POUR, positions: number[] = [], drops: number[] = [], flows: number[] = [], index: number[] = [];
  const hang = (edge: readonly { readonly along: number; readonly lateral: number; readonly run: number; readonly out: readonly [number, number] }[], life: number, turned: boolean): void => {
    const first = positions.length / 3;
    for (const { along, lateral, run, out: [aside, ahead] } of edge) {
      const [, high] = spotOn(track, along, lateral, -under), lasts = Math.sqrt(2 * Math.max(high - SEA_LEVEL + sunk, 0.1) / falls);
      for (let k = 0; k <= steps; k++) {
        const seconds = lasts * k / steps, [x, , z] = spotOn(track, along + ahead * (beside + drift * seconds), lateral + aside * (beside + drift * seconds));
        positions.push(x, high - fallen(seconds), z);
        drops.push(run, fallen(seconds));
        flows.push(life, inside);
      }
    }
    for (let i = 0; i < edge.length - 1; i++) for (let k = 0; k < steps; k++) {
      const a = first + i * (steps + 1) + k, b = a + steps + 1;
      index.push(...(turned ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1]));
    }
  };
  for (const side of ['left', 'right'] as const) {
    const open = rows.filter((row) => free(row)[side] && row.left - row.right > 0.5);
    if (open.length > 1) hang(open.map((row) => ({ along: row.along, lateral: row[side], run: row.along + (side === 'left' ? 0 : apart.right), out: [side === 'left' ? 1 : -1, 0] })), POUR.lasts, side === 'left');
  }
  const last = rows.at(-1);
  if (last && last.left - last.right > 0.5) hang([last.left, (last.left + last.right) / 2, last.right].map((lateral) => ({ along: to - beside, lateral, run: to + apart.end + lateral, out: [0, 1] })), joint, true);
  if (index.length === 0) return null;
  const curtain = new THREE.BufferGeometry();
  curtain.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  curtain.setAttribute('uv', new THREE.Float32BufferAttribute(drops, 2));
  curtain.setAttribute('aFlow', new THREE.Float32BufferAttribute(flows, 2));
  curtain.setIndex(index);
  return curtain;
}

const NOISE = `float pourNoise(vec2 at){
  vec2 cell = floor(at), inside = fract(at);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(shardHash(cell), shardHash(cell + vec2(1.0, 0.0)), inside.x), mix(shardHash(cell + vec2(0.0, 1.0)), shardHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

const layer = (scale: readonly [number, number], shift: number): string => `mix(pourNoise(vec2(swayed, born) * ${v(scale)} + ${n(shift)}), 0.5, smoothstep(${sheets.far.map(n).join(', ')}, max(soft.x * ${n(scale[0])}, soft.y * ${n(scale[1])})))`;

const VERTEX = `attribute float aLock;
attribute vec2 aFlow;
varying vec2 vPour;
varying vec4 vPlace;
varying vec2 vFlow;
void main(){
  vPour = uv;
  vFlow = aFlow;
  vPlace = vec4((modelMatrix * vec4(position, 1.0)).xyz, aLock);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace.xyz, 1.0);
}`;

const FRAGMENT = `varying vec2 vPour;
varying vec4 vPlace;
varying vec2 vFlow;
uniform float uTime; uniform float uNow;
uniform vec3 uKey; uniform vec3 uAir; uniform vec3 uLamp;
uniform vec3 fogColor; uniform float fogDensity; uniform float uShade; uniform vec3 uDayWay;
${TURN_GLSL}
${NOISE}
void main(){
  float left = 1.0 - smoothstep(${n(POUR.begins)}, vFlow.x, uNow - vPlace.w), high = vPlace.y - (${n(SEA_LEVEL)});
  if (left <= 0.0 || high < 0.0) discard;
  float inAir = sqrt(max(vPour.y, 0.0) * ${n(Number((2 / POUR.falls).toFixed(5)))}), born = uTime - inAir;
  vec2 soft = vec2(fwidth(vPour.x), fwidth(inAir));
  float swayed = vPour.x + (pourNoise(vec2(vPour.x, born) * ${v([sheets.sway[0], sheets.sway[1]])} + 29.0) - 0.5) * ${n(sheets.sway[2])}, mouth = pourNoise(vec2(swayed, born) * ${v(sheets.mouth)} + 13.0);
  float stream = ${layer(sheets.stream, 47)};
  float strand = ${layer(sheets.strand, 5)};
  float drop = ${layer(sheets.drops, 0)};
  float body = mouth * ${n(sheets.share[0])} + stream * ${n(sheets.share[1])} + strand * ${n(sheets.share[2])} + drop * ${n(sheets.share[3])}, need = mix(${n(sheets.need[0])}, ${n(sheets.need[1])}, left) + inAir * ${n(sheets.thins)};
  float cover = smoothstep(need, need + ${n(sheets.soft)}, body) * smoothstep(0.0, ${n(look.edge)}, vPour.y);
  cover = max(cover, smoothstep(0.3, 0.75, mouth * left + strand * 0.25) * exp(-high / ${n(look.spray[0])}) * ${n(look.spray[1])} * left) * smoothstep(0.0, ${n(sheets.dries)}, left);
  float alpha = cover * mix(${look.alpha.map(n).join(', ')}, strand) * mix(1.0, ${n(look.veil.left)}, smoothstep(${look.veil.from.map(n).join(', ')}, inAir)) * (gl_FrontFacing ? 1.0 : vFlow.y);
  if (alpha < 0.004) discard;
  gl_FragColor = vec4((uKey * mix(${look.key.map(n).join(', ')}, drop) + uAir * ${n(look.air)} + uLamp * ${n(look.lamp)}) * ${v(look.colour)}, alpha);
  ${hazeAt('vPlace.xyz')}
  gl_FragColor.rgb *= alpha;
}`;

export interface PourSkin {
  readonly material: THREE.ShaderMaterial;
  update(now: number, night: number): void;
}

export function pourSkin(shared: MirageUniforms, name: string): PourSkin {
  const uNow = { value: 0 }, uKey = { value: new THREE.Vector3() }, uAir = { value: new THREE.Vector3() }, uLamp = { value: new THREE.Vector3() };
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTurn: shared.uTurn, uShade: shared.uShade, uDayWay: shared.uDayWay, uTime: shared.uTime, uNow, uKey, uAir, uLamp };
  return {
    material: new THREE.ShaderMaterial({ name, uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    update(now, night) {
      const { key, air, lamp } = dustLightAt(night);
      uNow.value = now;
      uKey.value.set(...key);
      uAir.value.set(...air);
      uLamp.value.set(...lamp);
    },
  };
}

export const RUNS_OFF = `float runLeft = 1.0 - smoothstep(${n(runs.begins)}, ${n(runs.lasts)}, uStation - vLock);
if (runLeft > 0.0) {
  vec2 runAt = vec2(vDeck.x + (deckNoise(vDeck * ${v([runs.bends[0], runs.bends[1]])} + 3.0) - 0.5) * ${n(runs.bends[2])}, vDeck.y + uTime * ${n(runs.pace)});
  float runBody = deckNoise(runAt * ${v(runs.strands)}) * 0.58 + deckCloud(runAt * ${v(runs.threads)} + 9.0, deckSoft * ${v(runs.threads)}) * 0.42, runNeed = mix(${runs.need.map(n).join(', ')}, runLeft);
  float runFoam = smoothstep(runNeed, runNeed + ${n(runs.soft)}, runBody) * mix(${runs.share.map(n).join(', ')}, uTurn);
  diffuseColor.rgb = mix(diffuseColor.rgb, ${v(runs.colour)}, runFoam);
  roughnessFactor = mix(roughnessFactor, ${n(runs.rough)}, runFoam);
}`;
