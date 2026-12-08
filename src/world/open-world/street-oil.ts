import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { indexRoads, onAnyRoad, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';

export const STREET_OIL = {
  dripsUrl: 'textures/oil-drips.webp',
  laneUrl: 'textures/lane-grime.webp',
  seed: 0x0117,
  laneCentre: 2.4,
  laneWidth: 1.6,
  tileLength: 40,
  laneLift: 0.02,
  laneOpacity: 0.38,
  junctionGap: 0.5,
  approach: [9, 24],
  dripSpacing: [12, 34],
  dripsPerApproach: [3, 6],
  dripSize: [0.7, 1.5],
  dripJitter: 0.35,
  dripLift: 0.0205,
  dripOpacity: 0.62,
  variants: 4,
  chunkMetres: 200,
} as const;

export interface Drip {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly yaw: number;
  readonly variant: number;
}

function chunkKey(x: number, z: number): string {
  return `${Math.floor(x / STREET_OIL.chunkMetres)},${Math.floor(z / STREET_OIL.chunkMetres)}`;
}

function ribbon(road: Road, side: number, from: number, to: number): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const half = STREET_OIL.laneWidth / 2;
  for (let i = from; i <= to; i++) {
    const sample = roadSample(road, i);
    const centre = side * STREET_OIL.laneCentre;
    for (const edge of [-half, half]) {
      positions.push(sample.x + sample.nx * (centre + edge), STREET_OIL.laneLift, sample.z + sample.nz * (centre + edge));
      uvs.push(edge < 0 ? 0 : 1, sample.s / STREET_OIL.tileLength);
    }
    const base = (i - from) * 2;
    if (i > from) indices.push(base - 2, base, base - 1, base - 1, base, base + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

export function laneRuns(world: World, road: Road): (readonly [number, number])[] {
  const others = indexRoads(world.roads.filter((other) => other !== road));
  const runs: [number, number][] = [];
  let start = -1;
  const reach = STREET_OIL.laneCentre + STREET_OIL.laneWidth / 2 + STREET_OIL.junctionGap;
  road.samples.forEach((sample, index) => {
    const blocked = !!onAnyRoad(others, sample.x, sample.z, reach);
    const cut = start >= 0 && (index - start) * road.spacing >= STREET_OIL.chunkMetres;
    if ((blocked || cut) && start >= 0) {
      if (index - 1 > start) runs.push([start, index - 1]);
      start = blocked ? -1 : index - 1;
    } else if (!blocked && start < 0) start = index;
  });
  if (start >= 0 && road.samples.length - 1 > start) runs.push([start, road.samples.length - 1]);
  return runs;
}

export function planDrips(world: World): Drip[] {
  const random = seededRandom(world.map.seed ^ STREET_OIL.seed);
  const drips: Drip[] = [];
  const drop = (road: Road, s: number, side: number): void => {
    const sample = roadSample(road, roadIndexAt(road, s));
    const lateral = side * STREET_OIL.laneCentre + between(random, -STREET_OIL.dripJitter, STREET_OIL.dripJitter);
    drips.push({
      x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral,
      size: between(random, ...STREET_OIL.dripSize), yaw: random() * Math.PI * 2, variant: Math.floor(random() * STREET_OIL.variants),
    });
  };
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const others = indexRoads(world.roads.filter((other) => other !== road));
    const reach = STREET_OIL.laneCentre + STREET_OIL.laneWidth / 2 + STREET_OIL.junctionGap;
    const clear = (s: number): boolean => {
      const sample = roadSample(road, roadIndexAt(road, s));
      return s > 0 && s < road.length && !onAnyRoad(others, sample.x, sample.z, reach);
    };
    const [near, far] = STREET_OIL.dripSpacing;
    for (let s = between(random, near, far); s < road.length; s += between(random, near, far)) {
      if (clear(s)) drop(road, s, random() < 0.5 ? -1 : 1);
    }
    let previous = false;
    road.samples.forEach((sample, index) => {
      const blocked = !!onAnyRoad(others, sample.x, sample.z, reach);
      if (blocked !== previous && index > 0) {
        const direction = blocked ? 1 : -1;
        const count = Math.round(between(random, ...STREET_OIL.dripsPerApproach));
        for (let k = 0; k < count; k++) {
          const s = sample.s - direction * between(random, ...STREET_OIL.approach);
          if (clear(s)) drop(road, s, direction);
        }
      }
      previous = blocked;
    });
  }
  return drips;
}

export function dripGeometry(variant: number): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const uv = geometry.getAttribute('uv');
  const column = variant % 2, row = Math.floor(variant / 2);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (column + uv.getX(i)) / 2, (row + uv.getY(i)) / 2);
  return geometry;
}

function decalMaterial(url: string, opacity: number, repeat: boolean): THREE.MeshBasicMaterial {
  const texture = new THREE.TextureLoader().load(url);
  texture.anisotropy = 8;
  if (repeat) texture.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshBasicMaterial({
    color: 0x000000, alphaMap: texture, transparent: true, opacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });
}

export function buildStreetOil(world: World): THREE.Group {
  const group = new THREE.Group();
  group.name = 'Street oil';
  const laneMaterial = decalMaterial(STREET_OIL.laneUrl, STREET_OIL.laneOpacity, true);
  const cells = new Map<string, THREE.BufferGeometry[]>();
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    for (const [from, to] of laneRuns(world, road)) {
      const middle = roadSample(road, Math.round((from + to) / 2));
      const key = chunkKey(middle.x, middle.z);
      const list = cells.get(key) ?? [];
      list.push(ribbon(road, -1, from, to), ribbon(road, 1, from, to));
      cells.set(key, list);
    }
  }
  for (const list of cells.values()) {
    const merged = mergeGeometries(list);
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, laneMaterial);
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  const drips = planDrips(world);
  const dripMaterial = decalMaterial(STREET_OIL.dripsUrl, STREET_OIL.dripOpacity, false);
  const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (let variant = 0; variant < STREET_OIL.variants; variant++) {
    const members = drips.filter((drip) => drip.variant === variant);
    if (!members.length) continue;
    const mesh = new THREE.InstancedMesh(dripGeometry(variant), dripMaterial, members.length);
    members.forEach((drip, index) => mesh.setMatrixAt(index, matrix.compose(
      new THREE.Vector3(drip.x, STREET_OIL.dripLift, drip.z), spin.setFromAxisAngle(up, drip.yaw), new THREE.Vector3(drip.size, 1, drip.size))));
    mesh.computeBoundingSphere();
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  return group;
}
