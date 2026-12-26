import * as THREE from 'three';
import { channelHalf, SKY } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { seaTextures } from '../../fx/sea-textures.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber as number, glslVector as vector } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import { HARBOUR } from './harbour.ts';
import { buildLampPoints, type LampSpot } from './lamp-points.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { besideLine, seaLine } from './sea-line.ts';
import { buildMarkFoam, type MarkFloat } from './sea-mark-foam.ts';
import { hullHalf, lampHeight, MARK_ZONES, markShape, type LitKind, type MarkKind } from './sea-mark-shapes.ts';

type Sway = readonly [size: number, pace: number, shift: number];
type Tone = readonly [number, number, number];

export const SEA_MARKS = {
  name: 'sea-marks',
  gates: { along: [SKY.splashes - 84, SKY.splashes - 50, SKY.splashes - 16], clear: 2.6 },
  buoys: { along: [SKY.splashes + 20, SKY.splashes + 66, SKY.splashes + 112, SKY.splashes + 158, SKY.slipFrom - 12], clear: 2.3 },
  beads: { from: SKY.splashes - 84, to: SKY.slipFrom - 12, apart: 8.5, clear: 2.3 },
  lean: 0.062,
  sway: { roll: [0.045, 1.35, 0], pitch: [0.038, 1.08, 1.7], heave: [0.1, 0.96, 3.1], key: [0.173, 0.317], spread: Math.PI * 14 },
  slim: 0.62,
  coat: { can: [0.15, 0.018, 0.012], cone: [0.013, 0.072, 0.039], cross: [0.235, 0.12, 0.01], bead: [0.31, 0.105, 0.01] },
  paint: { steel: [0.03, 0.032, 0.034], panel: [0.008, 0.012, 0.022], deck: [0.045, 0.042, 0.036] },
  wear: { chalk: [0.66, 1.22], pale: 0.3, rust: [0.062, 0.024, 0.01], rusts: [0.48, 0.68], most: 0.68, hull: 0.4, salt: [0.17, 0.17, 0.16], salted: [0.24, 1.15], deck: [0.5, 0.86], weed: [0.008, 0.013, 0.005], wet: [0.1, 0.36] },
  rough: { paint: 0.55, wet: 0.16, glass: 0.18, panel: 0.2 },
  lamp: { can: [2.6, 0.16, 0.08], cone: [0.16, 2.1, 0.55], cross: [2.5, 1.75, 0.8], metres: 2.6, glow: 1.6, day: 0.12, beat: [0.35, 0.8] },
  tone: 0x9a8468,
} as const;

export interface SeaMark {
  readonly kind: MarkKind;
  readonly along: number;
  readonly side: 1 | -1;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
}

const SIDES = [1, -1] as const;

export function planMarks(track: Track): readonly SeaMark[] {
  const line = seaLine(track), { gates, buoys, beads } = SEA_MARKS, taken = [...gates.along, ...buoys.along];
  const pairs = (places: readonly number[], clear: number, kindOf: (side: 1 | -1) => MarkKind): SeaMark[] => places.flatMap((along) => SIDES.map((side): SeaMark => ({ kind: kindOf(side), along, side, ...besideLine(line, along, side * (channelHalf(along) + clear)) })));
  const strung = Array.from({ length: Math.floor((beads.to - beads.from) / beads.apart) + 1 }, (_, i) => beads.from + i * beads.apart).filter((along) => taken.every((at) => Math.abs(at - along) > beads.apart / 2));
  return [...pairs(gates.along, gates.clear, () => 'cross'), ...pairs(buoys.along, buoys.clear, (side) => (side > 0 ? 'can' : 'cone')), ...pairs(strung, beads.clear, () => 'bead')];
}

const { sway, paint, wear, rough, lamp } = SEA_MARKS, pair = (values: readonly number[]): string => values.map(number).join(', '), part = (value: number): number => value - Math.floor(value);

export const markKey = ({ x, z }: Pick<SeaMark, 'x' | 'z'>): number => part(x * sway.key[0] + z * sway.key[1]);

export function markLean(mark: Pick<SeaMark, 'x' | 'z'>): readonly [roll: number, pitch: number] {
  const turn = markKey(mark) * Math.PI * 2 * 5, size = SEA_MARKS.lean * (0.35 + 0.65 * part(markKey(mark) * 7.7));
  return [Math.cos(turn) * size, Math.sin(turn) * size];
}

const waveAt = ([size, pace, shift]: Sway, seconds: number, key: number): number => Math.sin(seconds * pace + key * sway.spread + shift) * size;
const wave = ([size, pace, shift]: Sway): string => `sin(uTime * ${number(pace)} + _own.x * ${number(sway.spread)} + ${number(shift)}) * ${number(size)}`;

export function lampPlace(mark: SeaMark, seconds: number, into: THREE.Vector3): THREE.Vector3 {
  if (mark.kind === 'bead') return into.set(mark.x, LAND.seaLevel, mark.z);
  const key = markKey(mark), [leanRoll, leanPitch] = markLean(mark), high = lampHeight(mark.kind), c = Math.cos(mark.yaw), s = Math.sin(mark.yaw);
  const x = -high * (leanRoll + waveAt(sway.roll, seconds, key)), z = high * (leanPitch + waveAt(sway.pitch, seconds, key));
  return into.set(mark.x + c * x + s * z, LAND.seaLevel + high + waveAt(sway.heave, seconds, key), mark.z - s * x + c * z);
}

const { painted, hull, dark, glass, panel, plastic } = MARK_ZONES;
const zoneIs = (zone: number): string => `(1.0 - step(0.5, abs(vZone.x - ${number(zone)})))`;

export const MARK_VERTEX = {
  declare: 'attribute vec2 _zone;\nattribute vec3 _lamp;\nattribute vec3 _coat;\nattribute vec3 _own;\nvarying vec4 vMark;\nvarying vec2 vZone;\nvarying vec3 vMarkLamp;\nvarying vec3 vMarkCoat;\nuniform float uTime;\nuniform float uTall;',
  body: `vMark = vec4(position, _own.x);
vZone = vec2(_zone.x, objectNormal.y);
vMarkLamp = _lamp * (0.5 + 0.5 * smoothstep(${pair(lamp.beat)}, sin(uTime * 2.4 + _own.x * 6.2831853) * 0.5 + 0.5));
vMarkCoat = _coat;
float markAway = max(-(modelViewMatrix * instanceMatrix * vec4(transformed, 1.0)).z, 0.1);
transformed += objectNormal * max(${number(SEA_MARKS.slim)} * 2.0 * markAway / max(projectionMatrix[1][1] * uTall, 1.0) - _zone.y, 0.0) * step(0.001, _zone.y);
float markRoll = _own.y + ${wave(sway.roll)}, markPitch = _own.z + ${wave(sway.pitch)};
transformed.xy += vec2(-transformed.y, transformed.x) * markRoll;
transformed.yz += vec2(-transformed.z, transformed.y) * markPitch;
transformed.y += ${wave(sway.heave)};`,
} as const;

export const MARK_PARS = `varying vec4 vMark;
varying vec2 vZone;
varying vec3 vMarkLamp;
varying vec3 vMarkCoat;
float markNoise(vec2 at){
  vec2 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  vec4 found = fract(sin(vec4(dot(cell, vec2(127.1, 311.7)), dot(cell + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(cell + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(cell + vec2(1.0, 1.0), vec2(127.1, 311.7)))) * 43758.5453);
  return mix(mix(found.x, found.y, part.x), mix(found.z, found.w, part.x), part.y);
}
float markAround(vec2 pace, float shift){
  vec2 way = abs(vMark.xz) / max(abs(vMark.x) + abs(vMark.z), 0.001);
  return markNoise(vec2(vMark.x * pace.x + shift, vMark.y * pace.y)) * way.y + markNoise(vec2(vMark.z * pace.x + shift + 7.3, vMark.y * pace.y)) * way.x;
}`;

export const MARK_FRAGMENT = `float markUp = vMark.y, markGrain = vMark.w * 40.0;
float isPaint = ${zoneIs(painted)}, isHull = ${zoneIs(hull)}, isDark = ${zoneIs(dark)}, isGlass = ${zoneIs(glass)}, isPanel = ${zoneIs(panel)}, isPlastic = ${zoneIs(plastic)};
float markBlot = markAround(vec2(1.7), markGrain), markRuns = markAround(vec2(9.5, 0.6), markGrain + 3.0), markFine = markAround(vec2(13.0, 9.0), markGrain + 9.0);
vec3 markCoat = vMarkCoat * mix(${pair(wear.chalk)}, markBlot * 0.7 + markFine * 0.3);
markCoat = mix(markCoat, vec3(dot(markCoat, vec3(0.4, 0.45, 0.15))) * 1.5 + 0.012, ${number(wear.pale)} * smoothstep(0.35, 0.8, markBlot));
markCoat = mix(markCoat, ${vector(wear.rust)} * (0.6 + 0.8 * markFine), ${number(wear.most)} * (1.0 - isPlastic) * mix(1.0, ${number(wear.hull)}, isHull) * smoothstep(${pair(wear.rusts)}, markRuns * 0.62 + markFine * 0.38 + 0.1 * isPaint * smoothstep(1.4, 0.7, markUp)));
markCoat = mix(markCoat, ${vector(wear.salt)}, (1.0 - smoothstep(${pair(wear.salted)}, markUp + markRuns * 0.8)) * mix(0.34, 0.08, isPlastic));
markCoat = mix(markCoat, ${vector(paint.deck)} * (0.55 + 0.9 * markBlot), 0.88 * isHull * smoothstep(${pair(wear.deck)}, vZone.y));
float markWet = 1.0 - smoothstep(${pair(wear.wet)}, markUp + 0.14 * isPlastic + (markBlot - 0.5) * 0.24 + (markFine - 0.5) * 0.16);
markCoat = mix(markCoat, ${vector(wear.weed)} * (0.5 + 1.1 * markFine), markWet * 0.92);
vec3 markMetal = mix(mix(${vector(paint.steel)} * (0.6 + 0.8 * markBlot), ${vector(wear.weed)}, markWet * 0.7), ${vector(paint.panel)}, isPanel);
diffuseColor.rgb = mix(mix(markCoat, markMetal, isDark + isPanel), vMarkLamp * 0.2, isGlass);
roughnessFactor = mix(mix(mix(${number(rough.paint)}, ${number(rough.wet)}, markWet * 0.8), ${number(rough.panel)}, isPanel), ${number(rough.glass)}, isGlass);
totalEmissiveRadiance += vMarkLamp * isGlass * ${number(lamp.glow)} * mix(${number(lamp.day)}, 1.0, uTurn);`;

export function markMatrix({ x, z, yaw }: Pick<SeaMark, 'x' | 'z' | 'yaw'>): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(yaw).setPosition(x, LAND.seaLevel, z);
}

const UNLIT: Tone = [0, 0, 0], isLit = (mark: SeaMark): mark is SeaMark & { readonly kind: LitKind } => mark.kind !== 'bead';
const toneOf = ({ kind }: SeaMark): Tone => (kind === 'bead' ? UNLIT : lamp[kind]);

function marksMesh(marks: readonly SeaMark[], kind: MarkKind, material: THREE.Material): THREE.InstancedMesh {
  const own = marks.filter((mark) => mark.kind === kind), geometry = markShape(kind), mesh = new THREE.InstancedMesh(geometry, material, own.length);
  const give = (name: string, valueOf: (mark: SeaMark) => readonly number[]): void => { geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(own.flatMap((mark) => [...valueOf(mark)])), 3)); };
  give('_lamp', toneOf);
  give('_coat', () => SEA_MARKS.coat[kind]);
  give('_own', (mark) => [markKey(mark), ...markLean(mark)]);
  own.forEach((mark, i) => { mesh.setMatrixAt(i, markMatrix(mark)); });
  mesh.name = `${SEA_MARKS.name}-${kind}`;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.computeBoundingSphere();
  return mesh;
}

export function markMaterial(shared: MirageUniforms): THREE.MeshStandardMaterial {
  return finish(new THREE.MeshStandardMaterial({ color: SEA_MARKS.tone, roughness: rough.paint }), shared, SEA_MARKS.name, { probes: true, vertex: MARK_VERTEX, declare: MARK_PARS, fragment: MARK_FRAGMENT });
}

const floatOf = (mark: SeaMark): MarkFloat => ({ x: mark.x, z: mark.z, half: hullHalf(mark.kind), key: markKey(mark) });

export const buildSeaMarks: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), marks = planMarks(track), lit = marks.filter(isLit), material = markMaterial(shared), foam = buildMarkFoam(marks.map(floatOf), shared, seaTextures()), place = new THREE.Vector3();
  const lamps = buildLampPoints(lit.map((mark): LampSpot => ({ at: lampPlace(mark, 0, place).toArray(), colour: toneOf(mark), metres: lamp.metres })));
  group.name = SEA_MARKS.name;
  group.add(...(['cross', 'can', 'cone', 'bead'] as const).map((kind) => marksMesh(marks, kind, material)), foam.mesh, lamps.points);
  return {
    group,
    overlays: [foam.mesh, lamps.points],
    update({ station, night }) {
      group.visible = station < HARBOUR.hidden[0] || station > HARBOUR.hidden[1];
      if (!group.visible) return;
      const seconds = shared.uTime.value;
      foam.update(night);
      lamps.update(night, seconds, stage.drawnSize().height);
      if (!lamps.points.visible) return;
      for (let i = 0; i < lit.length; i++) {
        const mark = lit[i];
        if (mark) lamps.move(i, lampPlace(mark, seconds, place));
      }
    },
  };
};
