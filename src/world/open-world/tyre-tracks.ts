import * as THREE from 'three';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';

export const TYRE_TRACKS = {
  url: 'textures/tyre-rut.png',
  seed: 1511,
  passes: 9,
  length: [260, 900],
  fromShore: [16, 44],
  wander: [[310, 6], [97, 1.6], [37, 0.35]],
  track: 1.72,
  rutWidth: 0.56,
  tileMetres: 2,
  step: 1,
  fadeMetres: 14,
  swash: 12,
  verge: 3,
  blockMargin: 2.5,
  roadMargin: 2,
  strength: [0.55, 0.95],
  lift: 0.03,
  rows: 3,
} as const;

export interface TrackPoint {
  readonly x: number;
  readonly z: number;
  readonly tx: number;
  readonly tz: number;
  readonly fade: number;
}

export interface TyrePass {
  readonly points: readonly TrackPoint[];
  readonly strength: number;
}

function sandy(world: World, x: number, z: number): boolean {
  if (z > shoreAt(world.map, x) - TYRE_TRACKS.swash || z < sandStartAt(world, x) + TYRE_TRACKS.verge) return false;
  if (onAnyRoad(world.index, x, z, TYRE_TRACKS.roadMargin)) return false;
  const margin = TYRE_TRACKS.blockMargin;
  return !world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

export function planTyreTracks(world: World): TyrePass[] {
  const random = seededRandom(world.map.seed + TYRE_TRACKS.seed);
  const { minX, maxX } = world.map.bounds;
  const passes: TyrePass[] = [];
  for (let pass = 0; pass < TYRE_TRACKS.passes; pass++) {
    const length = between(random, ...TYRE_TRACKS.length);
    const start = between(random, minX, maxX - length);
    const setback = between(random, ...TYRE_TRACKS.fromShore);
    const phases = TYRE_TRACKS.wander.map(() => random() * Math.PI * 2);
    const strength = between(random, ...TYRE_TRACKS.strength);
    const offset = (x: number): number => TYRE_TRACKS.wander.reduce((total, [metres, amplitude], index) => total + amplitude * Math.sin((x / metres) * Math.PI * 2 + (phases[index] ?? 0)), setback);
    let run: { x: number; z: number }[] = [];
    const flush = (): void => {
      if (run.length > TYRE_TRACKS.fadeMetres * 2) {
        const points = run.map((point, index) => {
          const previous = run[Math.max(0, index - 1)] ?? point, next = run[Math.min(run.length - 1, index + 1)] ?? point;
          const dx = next.x - previous.x, dz = next.z - previous.z, span = Math.hypot(dx, dz) || 1;
          const edge = Math.min(index, run.length - 1 - index) * TYRE_TRACKS.step;
          return { x: point.x, z: point.z, tx: dx / span, tz: dz / span, fade: Math.min(1, edge / TYRE_TRACKS.fadeMetres) };
        });
        passes.push({ points, strength });
      }
      run = [];
    };
    for (let x = start; x < start + length; x += TYRE_TRACKS.step) {
      const z = shoreAt(world.map, x) - offset(x);
      const half = TYRE_TRACKS.track / 2 + TYRE_TRACKS.rutWidth;
      if (sandy(world, x, z - half) && sandy(world, x, z + half)) run.push({ x, z });
      else flush();
    }
    flush();
  }
  return passes;
}

export function tyreTrackGeometry(world: World, passes: readonly TyrePass[]): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], fades: number[] = [], indices: number[] = [];
  const rows = TYRE_TRACKS.rows;
  for (const pass of passes) {
    for (const side of [-1, 1]) {
      let travelled = 0;
      pass.points.forEach((point, index) => {
        const previous = pass.points[index - 1];
        if (previous) travelled += Math.hypot(point.x - previous.x, point.z - previous.z);
        const nx = -point.tz, nz = point.tx;
        const centre = side * TYRE_TRACKS.track / 2;
        const base = positions.length / 3;
        for (let row = 0; row < rows; row++) {
          const u = row / (rows - 1);
          const lateral = centre + (u - 0.5) * TYRE_TRACKS.rutWidth;
          const x = point.x + nx * lateral, z = point.z + nz * lateral;
          positions.push(x, sandSurfaceHeight(world, x, z) + TYRE_TRACKS.lift, z);
          uvs.push(u, travelled / TYRE_TRACKS.tileMetres);
          fades.push(point.fade * pass.strength);
        }
        if (index === 0) return;
        for (let row = 0; row < rows - 1; row++) {
          const a = base - rows + row, b = base + row;
          indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      });
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aTrackFade', new THREE.Float32BufferAttribute(fades, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function buildTyreTracks(world: World): THREE.Mesh {
  const texture = new THREE.TextureLoader().load(TYRE_TRACKS.url);
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({
    map: texture, transparent: true,
    depthWrite: false, toneMapped: false, fog: false, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
  material.customProgramCacheKey = () => 'malibu-tyre-tracks';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aTrackFade;\nvarying float vTrackFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrackFade = aTrackFade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTrackFade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor = vec4(0.0, 0.0, 0.0, (1.0 - diffuseColor.g) * vTrackFade);');
  };
  const mesh = new THREE.Mesh(tyreTrackGeometry(world, planTyreTracks(world)), material);
  mesh.name = 'Lifeguard truck tracks';
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.renderOrder = 1;
  return mesh;
}
