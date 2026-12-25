import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { glslNumber, glslVector } from './glsl.ts';
import { CLOTH_SHEET, clothTexture, type Cell } from './festa-art.ts';

export const CLOTH = {
  turns: [2.3, 4.7, 9.1],
  speeds: [4.1, 7.3, 11.9],
  shares: [0.6, 0.3, 0.1],
  phases: [6.3, 10.7, 17.9],
  push: 0.35,
  gust: [0.72, 0.28, 0.47, 6.3],
  wake: { reach: 90, gain: 1.4, settle: 6, full: 60, jump: 70 },
  through: { glow: 0.62, dyed: 0.45, spread: 0.31831 },
  roughness: 0.92,
  inset: 2,
  step: 0.002,
} as const;

export type Hold = (across: number, down: number) => number;

export interface Cloth {
  readonly place: THREE.Matrix4;
  readonly size: readonly [wide: number, tall: number];
  readonly cell: Cell;
  readonly steps: readonly [columns: number, rows: number];
  readonly hold: Hold;
  readonly run: readonly [across: number, down: number];
  readonly strength: number;
  readonly phase: number;
  readonly taper?: number;
  readonly sag?: number;
}

export function wavy(geometry: THREE.BufferGeometry, free: (vertex: number) => readonly [number, number, number], run: (vertex: number) => readonly [number, number, number], strength: number, phase: number): THREE.BufferGeometry {
  const { count } = geometry.getAttribute('position'), frees = new Float32Array(count * 3), runs = new Float32Array(count * 3), winds = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    frees.set(free(i), i * 3);
    runs.set(run(i), i * 3);
    winds.set([strength, phase], i * 2);
  }
  geometry.setAttribute('aFree', new THREE.BufferAttribute(frees, 3));
  geometry.setAttribute('aRun', new THREE.BufferAttribute(runs, 3));
  geometry.setAttribute('aWind', new THREE.BufferAttribute(winds, 2));
  return geometry;
}

export function onSheet([left, top, wide, tall]: Cell, across: number, down: number): readonly [number, number] {
  const [width, height] = CLOTH_SHEET.size, { inset } = CLOTH;
  return [(left + inset + across * (wide - inset * 2)) / width, 1 - (top + inset + down * (tall - inset * 2)) / height];
}

export function clothGeometry({ place, size: [wide, tall], cell, steps: [columns, rows], hold, run, strength, phase, taper = 0, sag = 0 }: Cloth): THREE.BufferGeometry {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [], spots: (readonly [number, number])[] = [], { step } = CLOTH;
  for (let row = 0; row <= rows; row++) for (let column = 0; column <= columns; column++) {
    const across = column / columns, down = row / rows, i = spots.length;
    spots.push([across, down]);
    positions.push((across - 0.5) * (1 - taper * down) * wide, -down * tall - sag * 4 * across * (1 - across), 0);
    normals.push(0, 0, 1);
    uvs.push(...onSheet(cell, across, down));
    if (row < rows && column < columns) indices.push(i, i + columns + 1, i + 1, i + 1, i + columns + 1, i + columns + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const at = (vertex: number): readonly [number, number] => spots[vertex] ?? [0, 0];
  return wavy(geometry, (vertex) => {
    const [across, down] = at(vertex);
    return [hold(across, down), (hold(across + step, down) - hold(across - step, down)) / (2 * step * wide), -(hold(across, down + step) - hold(across, down - step)) / (2 * step * tall)];
  }, (vertex) => {
    const [across, down] = at(vertex);
    return [across * wide * run[0] + down * tall * run[1], run[0], -run[1]];
  }, strength, phase).applyMatrix4(place);
}

export const clothReach = (hold: number, strength: number): number => hold * strength * (CLOTH.push + CLOTH.shares.reduce((sum, share) => sum + share, 0)) * (CLOTH.gust[0] + CLOTH.gust[1]) * (1 + CLOTH.wake.gain);

const WIND_PARS = 'attribute vec3 aFree; attribute vec3 aRun; attribute vec2 aWind; uniform float uTime; uniform vec3 uWake;';

const WIND = `vec3 windAt = aRun.x * ${glslVector(CLOTH.turns)} - uTime * ${glslVector(CLOTH.speeds)} + aWind.y * ${glslVector(CLOTH.phases)};
vec2 windWake = (modelMatrix * vec4(position, 1.0)).xz - uWake.xy;
float windGust = aWind.x * (${glslNumber(CLOTH.gust[0])} + ${glslNumber(CLOTH.gust[1])} * sin(uTime * ${glslNumber(CLOTH.gust[2])} + aWind.y * ${glslNumber(CLOTH.gust[3])})) * (1.0 + uWake.z * exp(-dot(windWake, windWake) / ${glslNumber(CLOTH.wake.reach)}));
float windWave = dot(sin(windAt), ${glslVector(CLOTH.shares)}) + ${glslNumber(CLOTH.push)};
transformed += normal * aFree.x * windWave * windGust;`;

const WIND_NORMAL = `float windSlope = dot(cos(windAt), ${glslVector(CLOTH.shares.map((share, i) => share * (CLOTH.turns[i] ?? 0)))});
vec2 windLean = (aFree.yz * windWave + aFree.x * aRun.yz * windSlope) * windGust;
vNormal = normalize(normalMatrix * (normal - vec3(normal.z, 0.0, -normal.x) * windLean.x - vec3(0.0, windLean.y, 0.0)));
vMirage = (modelMatrix * vec4(transformed, 1.0)).xyz;`;

const THROUGH = `#if NUM_DIR_LIGHTS > 0
  totalEmissiveRadiance += (uCloud.y > 0.0 ? mix(1.0, cloudSun(vMirage, uDayWay) / uCloud.x, uCloud.y) : 1.0) * diffuseColor.rgb * mix(vec3(1.0), diffuseColor.rgb, ${glslNumber(CLOTH.through.dyed)}) * directionalLights[0].color * max(dot(-normal, directionalLights[0].direction), 0.0) * ${glslNumber(CLOTH.through.glow)} * ${glslNumber(CLOTH.through.spread)};
#endif`;

export interface ClothView {
  readonly mesh: THREE.Mesh;
  follow(dt: number, car: { readonly x: number; readonly z: number }, speed: number): void;
}

export function buildCloth(pieces: readonly THREE.BufferGeometry[], shared: MirageUniforms): ClothView {
  const wake: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3() }, { settle, full, gain, jump } = CLOTH.wake;
  const mesh = new THREE.Mesh(mergeGeometries([...pieces]), finish(new THREE.MeshStandardMaterial({ map: clothTexture(), roughness: CLOTH.roughness, side: THREE.DoubleSide }), shared, 'festa-cloth', {
    family: 'sheets', world: 'day', probes: true, open: 1, uniforms: { uWake: wake }, vertex: { declare: WIND_PARS, body: `${WIND}\n${WIND_NORMAL}` }, fragment: `${THROUGH}\n${DAY_FILL_GLSL}`,
  }));
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.customProgramCacheKey = () => 'festa-cloth-depth';
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime: shared.uTime, uWake: wake });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${WIND_PARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${WIND}`);
  };
  mesh.name = 'festa-cloth';
  mesh.customDepthMaterial = depth;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.layers.set(UNREFLECTED_LAYER);
  return {
    mesh,
    follow(dt, car, speed) {
      const share = 1 - Math.exp(-dt * settle), at = wake.value, far = Math.hypot(car.x - at.x, car.z - at.y) > jump;
      at.x += (car.x - at.x) * (far ? 1 : share);
      at.y += (car.z - at.y) * (far ? 1 : share);
      at.z = far ? 0 : at.z + (Math.min(1, Math.abs(speed) / full) * gain - at.z) * share;
    },
  };
}
