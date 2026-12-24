import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { courseHeight, deckHeight, RAMP, STATION, VOID } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { stepSpring, type SpringState } from '../../ui-spring.ts';

export const SEARCH = {
  ahead: { metres: 21, sway: 6, pace: 0.41 },
  across: { metres: 2.2, pace: 0.57, second: 0.9, secondPace: 1.31, calm: 0.3 },
  gap: { from: STATION.rampTo - 5, landing: STATION.spanFrom + 17 },
  spring: { response: 1.3, dampingFraction: 1 },
  night: [0.35, 0.85],
  lens: 0.13,
  spread: 0.068,
  tint: [0.94, 0.97, 1],
  shaft: {
    pieces: 24, strength: 0.33, soft: 0.62, halo: 1.8, falls: 3.6, heart: { tight: 15, share: 0.45, dies: 6 }, dies: 1.9, ends: [0.4, 0.98], clear: [3, 16], order: 4,
    mist: { metres: [0.42, 0.62], drift: [0.55, 0.17], finer: 2.7, weight: 0.42, soft: [0.15, 0.85], range: [0.68, 1.3] },
  },
  pool: { rows: 30, columns: 14, long: 32, half: 8.6, lift: 0.03, edge: [0.62, 1.04], from: 58, most: 1.3, add: 0.2, gain: 1.1, order: 1 },
} as const;

export interface SearchSpot {
  readonly ahead: number;
  readonly lateral: number;
}

export function searchSpot(station: number, seconds: number): SearchSpot {
  const { ahead, across, gap } = SEARCH, wanted = ahead.metres + ahead.sway * Math.sin(seconds * ahead.pace), landing = station + wanted > gap.from && station + wanted < gap.landing;
  return { ahead: landing ? gap.landing - station : wanted, lateral: (landing ? across.calm : 1) * (across.metres * Math.sin(seconds * across.pace) + across.second * Math.sin(seconds * across.secondPace + 1)) };
}

const float = (value: number): string => (Number.isInteger(value) ? value.toFixed(1) : String(value));
const floats = (values: readonly number[]): string => values.map(float).join(', ');
const { shaft: SHAFT, pool: POOL } = SEARCH;

const NOISE = `float beamHash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float beamNoise(vec2 p){
  vec2 cell = floor(p), inside = fract(p);
  inside = inside * inside * (3.0 - 2.0 * inside);
  return mix(mix(beamHash(cell), beamHash(cell + vec2(1.0, 0.0)), inside.x), mix(beamHash(cell + vec2(0.0, 1.0)), beamHash(cell + vec2(1.0, 1.0)), inside.x), inside.y);
}`;

const SHAFT_VERTEX = `attribute vec2 aSpot;
uniform vec3 uLens; uniform vec3 uAim;
varying vec2 vAcross; varying float vShare; varying vec3 vPlace;
void main(){
  vec3 axis = uAim - uLens;
  float metres = max(length(axis), 0.1);
  axis /= metres;
  vec3 side = cross(axis, cameraPosition - uLens);
  side /= max(length(side), 0.01);
  float along = aSpot.y * metres, girth = (${float(SEARCH.lens)} + along * ${float(SEARCH.spread)}) * ${float(SHAFT.halo)};
  vPlace = uLens + axis * along + side * aSpot.x * girth;
  vAcross = vec2(aSpot.x * girth, girth);
  vShare = aSpot.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const SHAFT_FRAGMENT = `uniform float uPower; uniform float uTime;
varying vec2 vAcross; varying float vShare; varying vec3 vPlace;
${NOISE}
void main(){
  float across = min(abs(vAcross.x) / max(vAcross.y, 0.001), 1.0), rim = ${float(Math.exp(-SHAFT.falls))};
  float body = (exp(-across * across * ${float(SHAFT.falls)}) - rim) / (1.0 - rim), heart = exp(-across * across * ${float(SHAFT.heart.tight)} - vShare * ${float(SHAFT.heart.dies)}) * ${float(SHAFT.heart.share)};
  float light = uPower * ${float(SHAFT.strength)} * (body + heart * (1.0 - across)) * exp(-vShare * ${float(SHAFT.dies)}) / (vAcross.y / ${float(SHAFT.halo)} + ${float(SHAFT.soft)});
  light *= (1.0 - smoothstep(${floats(SHAFT.ends)}, vShare)) * smoothstep(${floats(SHAFT.clear)}, length(vPlace - cameraPosition));
  vec2 drift = vec2(vPlace.x * 0.8 + vPlace.z * 0.6, vPlace.y) * vec2(${floats(SHAFT.mist.metres)}) + uTime * vec2(${floats(SHAFT.mist.drift)});
  float wisp = mix(beamNoise(drift), beamNoise(drift * ${float(SHAFT.mist.finer)} + 7.3), ${float(SHAFT.mist.weight)});
  light *= mix(${floats(SHAFT.mist.range)}, smoothstep(${floats(SHAFT.mist.soft)}, wisp));
  gl_FragColor = vec4(min(vec3(${floats(SEARCH.tint)}) * light, vec3(0.95)), 1.0);
}`;

const POOL_VERTEX = `attribute float aSolid;
varying vec3 vPlace; varying float vSolid;
void main(){
  vPlace = (modelMatrix * vec4(position, 1.0)).xyz;
  vSolid = aSolid;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const POOL_FRAGMENT = `uniform vec3 uLens; uniform vec3 uAim; uniform float uPower;
varying vec3 vPlace; varying float vSolid;
${NOISE}
void main(){
  vec3 way = vPlace - uLens;
  float metres = max(length(way), 0.1);
  way /= metres;
  float straight = max(dot(way, normalize(uAim - uLens)), 0.001);
  float aside = sqrt(max(1.0 - straight * straight, 0.0)) / (straight * ${float(SEARCH.spread)});
  float light = (1.0 - smoothstep(${floats(POOL.edge)}, aside)) * (0.7 + 0.3 * exp(-aside * aside * 3.5));
  light *= uPower * vSolid * max(-way.y, 0.0) * min(${float(POOL.from * POOL.from)} / (metres * metres), ${float(POOL.most)});
  float grain = 0.66 + 0.42 * beamNoise(vPlace.xz * 0.9) + 0.26 * beamNoise(vPlace.xz * 5.3);
  gl_FragColor = vec4(vec3(${floats(SEARCH.tint)}) * light * grain * ${float(POOL.add)}, 1.0 + light * ${float(POOL.gain)});
}`;

function shaftGeometry(): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry(), spots: number[] = [], faces: number[] = [];
  for (let i = 0; i <= SHAFT.pieces; i++) {
    spots.push(-1, i / SHAFT.pieces, 1, i / SHAFT.pieces);
    if (i > 0) faces.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((SHAFT.pieces + 1) * 6), 3));
  geometry.setAttribute('aSpot', new THREE.Float32BufferAttribute(spots, 2));
  geometry.setIndex(faces);
  return geometry;
}

function poolGeometry(): THREE.BufferGeometry {
  const { rows, columns } = POOL, wide = columns + 1, count = (rows + 1) * wide, geometry = new THREE.BufferGeometry(), faces: number[] = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
    const at = i * wide + j;
    faces.push(at, at + wide, at + 1, at + 1, at + wide, at + wide + 1);
  }
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('aSolid', new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(faces);
  return geometry;
}

const underfoot = (station: number, lateral: number): { readonly y: number; readonly solid: boolean } => {
  const y = courseHeight(station, lateral, 0), solid = y > VOID / 2;
  return { solid, y: solid ? y : station < (STATION.rampTo + STATION.spanFrom) / 2 ? RAMP.height : deckHeight(STATION.spanFrom) };
};

export interface Searchlight {
  readonly shaft: THREE.Mesh;
  readonly pool: THREE.Mesh;
  readonly aim: THREE.Vector3;
  readonly power: number;
  follow(dt: number, station: number, night: number, seconds: number): void;
  shine(lens: THREE.Vector3, seconds: number): void;
}

export function buildSearchlight(track: Track): Searchlight {
  const uniforms = { uLens: { value: new THREE.Vector3(0, 1, 0) }, uAim: { value: new THREE.Vector3() }, uPower: { value: 0 }, uTime: { value: 0 } };
  const shaft = new THREE.Mesh(shaftGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: SHAFT_VERTEX, fragmentShader: SHAFT_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  const pool = new THREE.Mesh(poolGeometry(), new THREE.ShaderMaterial({
    uniforms, vertexShader: POOL_VERTEX, fragmentShader: POOL_FRAGMENT, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  const ahead: SpringState = { x: SEARCH.ahead.metres, v: 0 }, lateral: SpringState = { x: 0, v: 0 }, frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, aim = uniforms.uAim.value;
  const place = pool.geometry.getAttribute('position'), solid = pool.geometry.getAttribute('aSolid');
  let centre = 0;
  for (const mesh of [shaft, pool]) mesh.frustumCulled = mesh.visible = false;
  shaft.renderOrder = SHAFT.order;
  pool.renderOrder = POOL.order;
  pool.layers.set(UNREFLECTED_LAYER);
  const spread = (): void => {
    const { rows, columns, long, half, lift } = POOL;
    for (let i = 0, v = 0; i <= rows; i++) {
      const at = mod(centre + (i / rows - 0.5) * long, track.length), { x, z, nx, nz } = frameAlong(track, at, frame);
      for (let j = 0; j <= columns; j++, v++) {
        const across = (j / columns - 0.5) * 2 * half, under = underfoot(at, across);
        place.setXYZ(v, x + nx * across, under.y + lift, z + nz * across);
        solid.setX(v, under.solid ? 1 : 0);
      }
    }
    place.needsUpdate = solid.needsUpdate = true;
  };
  return {
    shaft, pool, aim,
    get power() { return uniforms.uPower.value; },
    follow(dt, station, night, seconds) {
      const spot = searchSpot(station, seconds);
      stepSpring(ahead, spot.ahead, SEARCH.spring, dt);
      stepSpring(lateral, spot.lateral, SEARCH.spring, dt);
      centre = mod(station + ahead.x, track.length);
      uniforms.uPower.value = smoothstep(...SEARCH.night, night);
      const { x, z, nx, nz } = frameAlong(track, centre, frame);
      aim.set(x + nx * lateral.x, underfoot(centre, lateral.x).y, z + nz * lateral.x);
    },
    shine(lens, seconds) {
      shaft.visible = pool.visible = uniforms.uPower.value > 0;
      if (!shaft.visible) return;
      uniforms.uLens.value.copy(lens);
      uniforms.uTime.value = mod(seconds, 600);
      spread();
    },
  };
}
