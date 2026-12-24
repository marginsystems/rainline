import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { roadLift } from '../../../sim/mirage/course.ts';
import type { Track } from '../../../sim/track.ts';
import { POINT_GLSL, POINT_SCALE } from '../../render/point-size.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { cityAir, cityThick, lowAir, THIN_AIR } from './finish.ts';
import { glslNumber as glsl } from './glsl.ts';
import { coarseLocator, inHeadland, LAND, layeredNoise, overWater } from './ground-plan.ts';
import type { Triple } from './solid.ts';
import { planBulbs, STREET_BULBS } from './street-bulbs.ts';

export const GLIMMER = {
  lamps: 8200,
  tries: 60,
  within: [1240, 960],
  quarters: { scale: 0.012, least: 0.3, full: 0.62, alone: 0.16 },
  lanes: { climb: 0.21, along: 0.011, share: 0.16 },
  thins: { from: 24, half: 34 },
  bare: [640, 1290],
  shoreEvery: 24,
  kerb: 13.4,
  reach: { city: 44, coast: 21, until: 720 },
  lift: 5.5,
  tones: [[1, 0.56, 0.23], [1, 0.7, 0.39], [1, 0.84, 0.62], [1, 0.95, 0.84], [0.88, 0.95, 1]],
  street: [0, 2],
  patches: { scale: 0.4, shift: 7, octaves: 1, share: 0.5 },
  mix: [0.16, 0.5, 0.78, 0.93],
  levels: { street: [0.85, 1.25], house: { from: -2.3, span: 3.9, curve: 2.4 } },
  wakes: { from: 0.55, until: 0.95, takes: 0.16, street: [0, 0.4], house: [0.2, 1] },
  order: -6,
  gain: 1.5,
  metres: 1.3,
  near: [14, 60],
  least: 1.5,
  most: 9,
  soft: { from: 2.2, to: 6, core: [0.95, 26], halo: [0.13, 4.5] },
} as const;

export interface GlimmerView {
  readonly points: THREE.Points;
  update(night: number): void;
}

export interface GlimmerPlan {
  readonly places: Triple[];
  readonly tones: number[];
  readonly levels: number[];
  readonly wakes: number[];
}

export interface Slope {
  readonly corners: ArrayLike<number>;
  readonly faces: ArrayLike<number>;
}

export function lampShare(wakes: number, night: number): number {
  const { from, until, takes } = GLIMMER.wakes, begins = lerp(from, until - takes, wakes);
  return smoothstep(begins, begins + takes, night);
}

function slopeSampler({ corners, faces }: Slope, [wide, long]: readonly [number, number], random: () => number): () => Triple | undefined {
  const count = Math.floor(faces.length / 3), sums = new Float64Array(count), part = (face: number, corner: number, axis: number): number => corners[(faces[face * 3 + corner] ?? 0) * 3 + axis] ?? 0;
  let whole = 0;
  for (let face = 0; face < count; face++) {
    const ax = part(face, 0, 0), az = part(face, 0, 2);
    if (Math.abs(ax) < wide && Math.abs(az) < long && part(face, 0, 1) > LAND.seaLevel) whole += Math.abs((part(face, 1, 0) - ax) * (part(face, 2, 2) - az) - (part(face, 2, 0) - ax) * (part(face, 1, 2) - az)) / 2;
    sums[face] = whole;
  }
  return () => {
    const goal = random() * whole, first = Math.sqrt(random()), b = first * (1 - random()), c = first - b;
    if (whole === 0) return undefined;
    let low = 0, high = count - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((sums[middle] ?? 0) > goal) high = middle;
      else low = middle + 1;
    }
    const at = (axis: number): number => part(low, 0, axis) * (1 - first) + part(low, 1, axis) * b + part(low, 2, axis) * c;
    return [at(0), at(1), at(2)];
  };
}

export function planGlimmer(track: Track, land: Slope): GlimmerPlan {
  const random = seededRandom(303), waking = seededRandom(304), locate = coarseLocator(track), pick = slopeSampler(land, GLIMMER.within, random), places: Triple[] = [], tones: number[] = [], brights: number[] = [], wakes: number[] = [], { quarters, lanes, thins, reach, bare, street, patches, mix, levels: { street: steady, house } } = GLIMMER;
  const put = (x: number, y: number, z: number, onStreet: boolean): void => {
    const hue = random(), strong = random(), known = mix.findIndex((until) => hue < until), [first, last] = onStreet ? GLIMMER.wakes.street : GLIMMER.wakes.house;
    places.push([x, y + GLIMMER.lift, z]);
    tones.push(onStreet ? street[layeredNoise(x * quarters.scale * patches.scale + patches.shift, z * quarters.scale * patches.scale, patches.octaves) < patches.share ? 0 : 1] : known < 0 ? mix.length : known);
    brights.push(onStreet ? lerp(steady[0], steady[1], strong) : 2 ** (house.from + house.span * strong ** house.curve));
    wakes.push(lerp(first, last, waking()));
  };
  const inCity = (station: number): boolean => station > bare[0] && station < bare[1];
  for (let attempt = 0; attempt < GLIMMER.lamps * GLIMMER.tries && places.length < GLIMMER.lamps; attempt++) {
    const [x, y, z] = pick() ?? [0, LAND.seaLevel, 0], chance = 2 ** (-Math.max(y - thins.from, 0) / thins.half), draw = random();
    if (y < LAND.seaLevel + 1 || draw > chance) continue;
    const onStreet = Math.abs(Math.sin(y * lanes.climb + (x + z) * lanes.along)) < lanes.share, quarter = smoothstep(quarters.least, quarters.full, layeredNoise(x * quarters.scale, z * quarters.scale, 2));
    if (draw > chance * (onStreet ? 1 : lerp(quarters.alone, 1, quarter) * quarter)) continue;
    const at = locate(x, z);
    if (at.lateral > (inCity(at.station) ? reach.city : reach.coast) && at.lateral < reach.until && overWater(at.station) < 0.02 && !inHeadland(at.station)) put(x, y, z, onStreet);
  }
  for (const sample of track.samples) {
    if (Math.round(sample.s) % GLIMMER.shoreEvery !== 0 || overWater(sample.s) > 0.02 || inHeadland(sample.s) || inCity(sample.s)) continue;
    put(sample.x + sample.nx * GLIMMER.kerb, roadLift(sample.s), sample.z + sample.nz * GLIMMER.kerb, true);
  }
  return { places, tones, levels: brights, wakes };
}

const VERTEX = `attribute vec4 aTone;
attribute float aSize;
varying vec3 vTone;
varying float vFade;
varying float vSoft;
uniform float uHeight;
uniform float uNight;
uniform float fogDensity;
${POINT_GLSL}
void main(){
  float begins = mix(${glsl(GLIMMER.wakes.from)}, ${glsl(GLIMMER.wakes.until - GLIMMER.wakes.takes)}, aTone.w);
  vec4 seen = modelViewMatrix * vec4(position, 1.0);
  float air = max(-seen.z - ${glsl(THIN_AIR.clearMetres)}, 0.0) * fogDensity;
  vTone = aTone.rgb * smoothstep(begins, begins + ${glsl(GLIMMER.wakes.takes)}, uNight) * exp(-air * (air + ${glsl(THIN_AIR.near)} * (1.0 - uNight) + ${cityThick(lowAir('position.y'))} * ${cityAir('cameraPosition.xz', 'uNight')}));
  float size = aSize * uHeight * projectionMatrix[1][1] * 0.5 / max(-seen.z, 0.1);
  vFade = min(1.0, max(size, 0.32) / ${GLIMMER.least.toFixed(1)}) * mix(1.0, smoothstep(${GLIMMER.near.map(glsl).join(', ')}, -seen.z), step(1.0, aSize)) * pointSize(clamp(size, ${GLIMMER.least.toFixed(1)}, ${GLIMMER.most.toFixed(1)}));
  vSoft = smoothstep(${GLIMMER.soft.from.toFixed(1)}, ${GLIMMER.soft.to.toFixed(1)}, size);
  gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `varying vec3 vTone;
varying float vFade;
varying float vSoft;
void main(){
  float away = length(gl_PointCoord - 0.5) * 2.0, rim = 1.0 - smoothstep(0.35, 1.0, away);
  float glow = ${GLIMMER.soft.core[0].toFixed(2)} * exp(-away * away * ${GLIMMER.soft.core[1].toFixed(1)}) + ${GLIMMER.soft.halo[0].toFixed(2)} * exp(-away * away * ${GLIMMER.soft.halo[1].toFixed(1)}) * rim;
  gl_FragColor = vec4(vTone * ${GLIMMER.gain.toFixed(2)} * vFade * mix(rim, glow, vSoft), 1.0);
}`;

export function buildGlimmer(track: Track, land: THREE.BufferGeometry, height: () => number): GlimmerView {
  const plan = planGlimmer(track, { corners: land.getAttribute('position').array, faces: land.getIndex()?.array ?? [] }), geometry = new THREE.BufferGeometry(), bulbs = planBulbs(track), bulb = [...STREET_BULBS.tone.map((part) => part * STREET_BULBS.level), STREET_BULBS.wakes];
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([...plan.places, ...bulbs].flat(), 3));
  geometry.setAttribute('aSize', new THREE.Float32BufferAttribute([...plan.places.map(() => GLIMMER.metres), ...bulbs.map(() => STREET_BULBS.metres)], 1));
  geometry.setAttribute('aTone', new THREE.Float32BufferAttribute([...plan.tones.flatMap((tone, i) => [...(GLIMMER.tones[tone] ?? GLIMMER.tones[0]).map((part) => part * (plan.levels[i] ?? 1)), plan.wakes[i] ?? 1]), ...bulbs.flatMap(() => bulb)], 4));
  const uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uNight: { value: 0 }, uHeight: { value: 720 }, uPointScale: POINT_SCALE };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  points.renderOrder = GLIMMER.order;
  points.layers.set(UNREFLECTED_LAYER);
  points.layers.enable(WATER_LAYER);
  return {
    points,
    update(night) {
      uniforms.uNight.value = night;
      uniforms.uHeight.value = height();
      points.visible = night > GLIMMER.wakes.from;
    },
  };
}
