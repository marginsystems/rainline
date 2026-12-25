import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import type { PlanarReflection } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { mirrorBorder } from '../road-material.ts';
import { surfaceMaps } from '../surfaces.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { FRONTAGE, type StreetPlan } from './frontage.ts';
import { glslNumber, glslVector } from './glsl.ts';
import type { Part } from './parts.ts';
import { placeAt, standBeside } from './retaining.ts';
import { POSTERS } from './signs.ts';
import type { Triple } from './solid.ts';
import { treeStations, STREET_TREES } from './street-trees.ts';

export const STREET = {
  from: 931, kerb: 15.5,
  parking: [{ lateral: 12.9, y: 0.03 }, { lateral: 14.2, y: 0.015 }, { lateral: 15.5, y: -0.015 }],
  edge: [{ lateral: 15.5, y: -0.02 }, { lateral: 15.52, y: 0.145 }, { lateral: 15.52, y: 0.145 }, { lateral: 15.8, y: 0.16 }],
  pavement: [{ lateral: 15.8, y: 0.16 }, { lateral: 18, y: 0.17 }, { lateral: 20, y: 0.18 }, { lateral: 21.4, y: 0.185 }, { lateral: 26, y: 0.19 }, { lateral: 58, y: 0.2 }],
  apron: { land: [10.06, 10.7, 11.4, 12.1, 12.6], sea: [-13.7, -12.9, -12, -11, -10.06], over: 0.035 },
  gutter: [{ lateral: 12.9, y: 0.1 }, { lateral: 14.6, y: 0.1 }],
  asphalt: [0.3, 0.298, 0.295],
  stone: [0.98, 0.95, 0.9],
  slab: [0.62, 0.61, 0.59],
  spill: [0.4, 0.29, 0.18],
  street: [0.24, 0.195, 0.145],
  bollards: { every: 2.6, lateral: 16.05, height: 0.92, runs: [[1002, 1030], [1096, 1118], [1184, 1206]] },
  bins: { every: 41, lateral: 16.3 },
  benches: { every: 39, lateral: 17.9 },
  plates: { from: 948, every: 47, lateral: 15.95, high: 2.35, disc: 0.6, red: [0.3, 0.028, 0.02], face: [0.5, 0.49, 0.46] },
  shelters: [989, 1163],
  posters: [957, 1062, 1131, 1229],
  poster: { proud: 0.09, size: [1.24, 1.86], low: 0.62, glow: 0.17 },
  terrace: { lateral: 18.6, chance: 0.75, rooms: [0, 1, 4, 5, 9, 13] },
  steel: [0.075, 0.077, 0.08],
  green: [0.05, 0.075, 0.062],
  wood: [0.22, 0.14, 0.08],
  canvas: [[0.62, 0.55, 0.43], [0.36, 0.12, 0.09], [0.16, 0.22, 0.18]],
} as const;

export const WET_ASPHALT = {
  soaked: [0.667, 0.711, 0.773],
  pools: { wide: [0.42, 0.058], fine: [1.6, 0.24], share: [0.6, 0.4], from: [0.45, 0.68], kerb: 0.14 },
  tone: { scale: [2.1, 0.071], range: [0.66, 1.12], stain: 0.3, wet: 0.45 },
  rough: [1.2, 0.085],
  mirror: [0.85, 3.9],
  blur: [3.9, 0.7],
  sky: [0.55, 0.1],
} as const;

const WET_PAVING = { pools: { wide: [0.8, 0.34], fine: [2.3, 1.1], share: [0.62, 0.28], from: [0.55, 0.6] }, tone: { scale: [0.7, 0.7], range: [0.74, 1.08], stain: 0.45, wet: 0.45 }, soaked: [1, 1, 1], rough: [0.72, 0.05], mirror: [0.22, 0.9], blur: [4.2, 1] } as const;

const MIRROR_PARS = `uniform sampler2D tStreetMirror; uniform mat4 uStreetMirror; uniform float uStreetGain, uStreetLevel;
uniform vec4 uPavedPools, uPavedPuddle, uPavedTone, uPavedWet, uPavedMirror; uniform vec3 uPavedSoaked;
varying vec2 vGround;
float groundHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float groundNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(groundHash(cell), groundHash(cell + vec2(1.0, 0.0)), inside.x), mix(groundHash(cell + vec2(0.0, 1.0)), groundHash(cell + 1.0), inside.x), inside.y);
}`;

export type GroundKind = 'asphalt' | 'kerb' | 'slab';

const PUDDLE = 'float puddle = 0.0;', GATHERS: Readonly<Record<GroundKind, string>> = {
  asphalt: `pools += smoothstep(1.2, 2.45, vGround.x) * step(${glslNumber(STREET.from)}, vGround.y) * ${glslNumber(WET_ASPHALT.pools.kerb)};`,
  kerb: 'pools -= 0.2;',
  slab: 'pools += 0.12 - smoothstep(0.0, 1.4, vGround.x) * 0.16;',
};

function pavedUniforms({ pools, tone, soaked, rough, mirror, blur }: typeof WET_ASPHALT | typeof WET_PAVING): Readonly<Record<string, THREE.IUniform>> {
  const four = (values: number[]): THREE.IUniform<THREE.Vector4> => ({ value: new THREE.Vector4().fromArray(values) });
  return {
    uPavedPools: four([...pools.wide, ...pools.fine]), uPavedPuddle: four([...pools.share, ...pools.from]), uPavedTone: four([...tone.scale, ...tone.range]),
    uPavedWet: four([tone.stain, tone.wet, ...rough]), uPavedMirror: four([...mirror, ...blur]), uPavedSoaked: { value: new THREE.Vector3(...soaked) },
  };
}

export function streetMaterial(shared: MirageUniforms, kind: GroundKind, mirror?: PlanarReflection): THREE.MeshStandardMaterial {
  const maps = kind === 'asphalt' ? surfaceMaps('asphalt', 1 / 3) : kind === 'kerb' ? surfaceMaps('concrete', 1 / 1.6) : surfaceMaps('sidewalk', 1 / 3.2), tint: Triple = kind === 'asphalt' ? STREET.asphalt : kind === 'kerb' ? STREET.stone : STREET.slab;
  const road = kind === 'asphalt', { sky } = WET_ASPHALT;
  return finish(new THREE.MeshStandardMaterial({ ...maps, color: new THREE.Color().setRGB(...tint), roughness: 0.72, side: THREE.DoubleSide, polygonOffset: road, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), shared, `street-${kind}`, {
    family: 'walls', world: 'night', baked: true, carry: PUDDLE,
    uniforms: { tStreetMirror: { value: mirror?.target.texture ?? null }, uStreetMirror: { value: mirror?.textureMatrix ?? new THREE.Matrix4() }, uStreetGain: mirror?.strength ?? { value: 0 }, uStreetLevel: mirror?.level ?? { value: 0 }, ...pavedUniforms(road ? WET_ASPHALT : WET_PAVING) },
    vertex: { declare: 'varying vec2 vGround;', body: 'vGround = uv;' }, declare: MIRROR_PARS,
    ...(road ? { lit: `radiance *= mix(${sky.map(glslNumber).join(', ')}, puddle * min(uStreetGain, 1.0));` } : {}),
    fragment: [
      `float groundStep = length(fwidth(vGround)), stain = groundNoise(vGround * vec2(1.4, 0.6) + 31.0) * groundNoise(vGround * 0.31 + 3.0);
float pools = groundNoise(vGround * uPavedPools.xy) * uPavedPuddle.x + groundNoise(vGround * uPavedPools.zw + 7.0) * uPavedPuddle.y;`,
      GATHERS[kind],
      `puddle = smoothstep(uPavedPuddle.z, uPavedPuddle.w + min(groundStep, 0.2), pools);
diffuseColor.rgb *= uPavedSoaked * mix(uPavedTone.z, uPavedTone.w, groundNoise(vGround * uPavedTone.xy + 11.0)) * (1.0 - uPavedWet.x * smoothstep(0.35, 0.7, stain)) * mix(1.0, uPavedWet.y, puddle);`,
      kind === 'kerb' ? 'diffuseColor.rgb *= 1.0 - 0.6 * (1.0 - smoothstep(0.012, 0.012 + groundStep, abs(fract(vGround.y) - 0.5) )) * (1.0 - smoothstep(0.05, 0.3, groundStep));' : '',
      `roughnessFactor = mix(min(roughnessFactor * uPavedWet.z, 1.0), uPavedWet.w, puddle);
normal = normalize(mix(normal, nonPerturbedNormal, puddle * 0.96));
if (uStreetGain > 0.0) {
  vec4 streetAt = uStreetMirror * vec4(vMirage, 1.0);
  vec3 streetEye = normalize(cameraPosition - vMirage);
  float streetFlat = 1.0 - clamp(streetEye.y, 0.0, 1.0), streetShare = 0.03 + 0.97 * streetFlat * streetFlat * streetFlat * streetFlat * streetFlat;
  vec2 streetUv = streetAt.xy / max(streetAt.w, 0.0001) + (normal.xy - nonPerturbedNormal.xy) * 0.03;
  vec3 streetSeen = min(textureLod(tStreetMirror, streetUv, mix(uPavedMirror.z, uPavedMirror.w, puddle) + uStreetLevel).rgb, vec3(4.0));
  ${mirrorBorder('streetBorder', 'streetUv')}
  if (streetAt.w > 0.0) totalEmissiveRadiance += streetSeen * streetShare * mix(uPavedMirror.x, uPavedMirror.y, puddle) * uStreetGain * streetBorder.x * streetBorder.y;
}`,
      kind === 'slab' ? `totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(STREET.spill)} * exp(-abs(vGround.x - ${glslNumber(FRONTAGE.lateral - 15.8)}) * 0.62) * (0.35 + 0.65 * groundNoise(vec2(3.0, vGround.y * 0.19))) * (1.0 - uBaked);` : '',
      `totalEmissiveRadiance += diffuseColor.rgb * ${glslVector(STREET.street)} * (1.0 - uBaked);`,
    ],
  });
}

export interface Furniture {
  readonly stone: Part[];
  readonly metal: Part[];
  readonly round: Part[];
  readonly cones: Part[];
  readonly posters: { readonly corners: Triple[]; readonly index: number }[];
}

export function planFurniture(track: Track, street: StreetPlan): Furniture {
  const random = seededRandom(240), made: Furniture = { stone: [], metal: [], round: [], cones: [], posters: [] }, near = { near: true }, { steel, green, wood } = STREET, floor = 0.16;
  const beside = (station: number, lateral: number): ReturnType<typeof standBeside>['stand'] => standBeside(track, station, lateral).stand;
  const poster = (station: number, lateral: number, index: number, facing: number, shift = 0): void => {
    const behind = placeAt(track, station - 0.5, lateral, 0), ahead = placeAt(track, station + 0.5, lateral, 0);
    const out = (facing * STREET.poster.proud + shift) / Math.hypot(ahead[0] - behind[0], ahead[2] - behind[2]);
    const [wide, high] = STREET.poster.size, low = floor + STREET.poster.low, corner = (across: number, y: number): Triple => placeAt(track, station + out, lateral + across, low + y);
    const half = -wide / 2 * facing;
    made.posters.push({ index, corners: [corner(half, 0), corner(-half, 0), corner(-half, high), corner(half, high)] });
  };
  treeStations().forEach((station) => {
    const stand = beside(station, STREET_TREES.pavement.lateral);
    made.metal.push(stand.part(0, 0, floor + 0.015, [1.3, 0.03, 1.3], steel, near));
    for (const [a, b] of [[-1, -1], [1, 1]] as const) made.metal.push(stand.part(a * 0.24, b * 0.24, floor + 0.75, [0.05, 1.5, 0.05], wood, near));
  });
  for (const [from, to] of STREET.bollards.runs) for (let station: number = from; station < to; station += STREET.bollards.every) {
    const stand = beside(station, STREET.bollards.lateral), { height } = STREET.bollards;
    made.round.push(stand.part(0, 0, floor + height / 2, [0.13, height, 0.13], steel, near), stand.part(0, 0, floor + height + 0.02, [0.17, 0.07, 0.17], steel, near));
  }
  for (let station = 953; station < 1280; station += STREET.bins.every) {
    const stand = beside(station, STREET.bins.lateral);
    made.round.push(stand.part(0, 0, floor + 0.55, [0.46, 0.82, 0.46], green, near), stand.part(0, 0, floor + 1.02, [0.52, 0.1, 0.52], green, near));
  }
  for (let station = 966; station < 1280; station += STREET.benches.every) {
    const stand = beside(station, STREET.benches.lateral);
    for (const k of [0, 1, 2]) made.stone.push(stand.part(0, k * 0.15 - 0.15, floor + 0.45, [1.8, 0.05, 0.12], wood, near));
    for (const k of [0, 1]) made.stone.push(stand.part(0, -0.3, floor + 0.62 + k * 0.17, [1.8, 0.12, 0.05], wood, near));
    for (const side of [-1, 1]) made.metal.push(stand.part(side * 0.72, -0.08, floor + 0.22, [0.06, 0.44, 0.46], steel, near), stand.part(side * 0.72, -0.33, floor + 0.62, [0.06, 0.5, 0.05], steel, near));
  }
  const { plates } = STREET, turned = { near: true, lean: Math.PI / 2 };
  for (let station: number = plates.from; station < 1280; station += plates.every) {
    const stand = beside(station, plates.lateral), high = floor + plates.high;
    made.round.push(stand.part(0, 0, floor + plates.high / 2 + 0.2, [0.07, plates.high + 0.4, 0.07], steel, near), stand.part(-0.05, 0, high, [plates.disc, 0.03, plates.disc], plates.red, turned), stand.part(-0.07, 0, high, [plates.disc * 0.76, 0.03, plates.disc * 0.76], plates.face, turned));
  }
  STREET.shelters.forEach((station, i) => {
    const stand = beside(station, 17.1), roof = floor + 2.55;
    made.metal.push(stand.part(0, 0, roof, [4.6, 0.1, 1.75], steel, near), stand.part(0, 0.86, roof - 0.02, [4.6, 0.2, 0.05], steel, near), stand.part(0, -0.74, floor + 0.42, [4.2, 0.06, 0.05], steel, near), stand.part(0, -0.74, floor + 1.5, [4.2, 0.04, 0.05], steel, near));
    for (let k = 0; k <= 3; k++) made.metal.push(stand.part(-2.1 + k * 1.4, -0.74, floor + 1.27, [0.07, 2.54, 0.07], steel, near));
    made.metal.push(stand.part(2.1, 0.7, floor + 1.27, [0.07, 2.54, 0.07], steel, near));
    made.stone.push(stand.part(0.2, -0.46, floor + 0.48, [2.6, 0.05, 0.36], wood, near));
    made.metal.push(stand.part(-2.16, 0.02, floor + 1.55, [0.13, 2.06, 1.4], steel, near));
    for (const facing of [-1, 1]) poster(station, 17.1, i, facing, -2.16);
  });
  STREET.posters.forEach((station, i) => {
    const stand = beside(station, 16.9);
    made.metal.push(stand.part(0, 0, floor + 1.55, [0.13, 2.06, 1.42], steel, near), stand.part(0, 0, floor + 0.28, [0.2, 0.56, 0.5], steel, near));
    for (const facing of [-1, 1]) poster(station, 16.9, i + 2, facing);
  });
  for (const front of street.shops) {
    if (!front.open || !(STREET.terrace.rooms as readonly number[]).includes(front.shop.room) || random() > STREET.terrace.chance) continue;
    const canvas = STREET.canvas[Math.floor(random() * STREET.canvas.length)] ?? STREET.canvas[0];
    for (const side of [-1, 1]) {
      const across = front.across + side * front.width * 0.25, out = front.front + 2.35;
      made.round.push(front.stand.part(across, out, floor + 1.3, [0.06, 2.6, 0.06], steel, near), front.stand.part(across, out, floor + 0.05, [0.6, 0.1, 0.6], steel, near), front.stand.part(across, out, floor + 0.73, [0.72, 0.04, 0.72], wood, near));
      made.cones.push(front.stand.part(across, out, floor + 2.55, [2.7, 0.62, 2.7], canvas, { ...near, yaw: Math.PI / 4 }));
      for (const chair of [-1, 1]) {
        const seat = across + chair * 0.72, turn = between(random, -0.3, 0.3);
        made.metal.push(front.stand.part(seat, out, floor + 0.45, [0.42, 0.04, 0.42], green, { ...near, yaw: turn }), front.stand.part(seat + chair * 0.2, out, floor + 0.68, [0.04, 0.42, 0.42], green, { ...near, yaw: turn }));
        for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) made.metal.push(front.stand.part(seat + a * 0.17, out + b * 0.17, floor + 0.22, [0.03, 0.44, 0.03], green, near));
      }
    }
  }
  return made;
}

export const posterCell = (index: number): readonly [number, number] => [(index % POSTERS.columns) / POSTERS.columns, (index % POSTERS.columns + 1) / POSTERS.columns];
export const coneShape = (): THREE.BufferGeometry => new THREE.ConeGeometry(0.7071, 1, 4, 1, true).toNonIndexed();
