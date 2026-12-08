import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { indexRoads, onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';

export const GUTTER_DEBRIS = {
  url: 'textures/gutter-debris.webp',
  seed: 0x6a7,
  width: 0.6,
  tileLength: 16,
  variants: 2,
  lift: 0.021,
  junctionMargin: 3,
  chunkMetres: 200,
  roughness: 0.92,
  anisotropy: 8,
  polygonOffsetFactor: -3,
  polygonOffsetUnits: -3,
} as const;

export interface GutterRun {
  readonly road: Road;
  readonly side: number;
  readonly from: number;
  readonly to: number;
}

export function gutterRuns(world: World): GutterRun[] {
  const runs: GutterRun[] = [];
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    for (const side of [-1, 1]) {
      let start = -1;
      const lateral = side * (road.halfWidth - GUTTER_DEBRIS.width / 2);
      road.samples.forEach((sample, index) => {
        const blocked = !!onAnyRoad(others, sample.x + sample.nx * lateral, sample.z + sample.nz * lateral, GUTTER_DEBRIS.junctionMargin);
        const cut = start >= 0 && (index - start) * road.spacing >= GUTTER_DEBRIS.chunkMetres;
        if ((blocked || cut) && start >= 0) {
          if (index - 1 > start) runs.push({ road, side, from: start, to: index - 1 });
          start = blocked ? -1 : index - 1;
        } else if (!blocked && start < 0) start = index;
      });
      if (start >= 0 && road.samples.length - 1 > start) runs.push({ road, side, from: start, to: road.samples.length - 1 });
    }
  }
  return runs;
}

export function gutterGeometry(run: GutterRun, variant: number, offset: number): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const { road, side } = run;
  for (let i = run.from; i <= run.to; i++) {
    const sample = roadSample(road, i);
    for (const [lateral, u] of [[road.halfWidth - GUTTER_DEBRIS.width, 0], [road.halfWidth, 1]] as const) {
      positions.push(sample.x + sample.nx * side * lateral, GUTTER_DEBRIS.lift, sample.z + sample.nz * side * lateral);
      uvs.push((variant + u) / GUTTER_DEBRIS.variants, (sample.s * side + offset) / GUTTER_DEBRIS.tileLength);
    }
    const base = (i - run.from) * 2;
    if (i > run.from) {
      if (side > 0) indices.push(base - 2, base, base - 1, base - 1, base, base + 1);
      else indices.push(base - 2, base - 1, base, base - 1, base + 1, base);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildGutterDebris(world: World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Gutter debris';
  const random = seededRandom(world.map.seed ^ GUTTER_DEBRIS.seed);
  const texture = new THREE.TextureLoader().load(GUTTER_DEBRIS.url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = GUTTER_DEBRIS.anisotropy;
  const material = new THREE.MeshStandardMaterial({
    map: texture, transparent: true, depthWrite: false, roughness: GUTTER_DEBRIS.roughness,
    polygonOffset: true, polygonOffsetFactor: GUTTER_DEBRIS.polygonOffsetFactor, polygonOffsetUnits: GUTTER_DEBRIS.polygonOffsetUnits,
  });
  const cells = new Map<string, THREE.BufferGeometry[]>();
  for (const run of gutterRuns(world)) {
    const middle = roadSample(run.road, Math.round((run.from + run.to) / 2));
    const key = `${Math.floor(middle.x / GUTTER_DEBRIS.chunkMetres)},${Math.floor(middle.z / GUTTER_DEBRIS.chunkMetres)}`;
    const geometry = gutterGeometry(run, Math.floor(random() * GUTTER_DEBRIS.variants), random() * GUTTER_DEBRIS.tileLength);
    cells.set(key, [...(cells.get(key) ?? []), geometry]);
  }
  for (const list of cells.values()) {
    const merged = mergeGeometries(list);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  return group;
}
