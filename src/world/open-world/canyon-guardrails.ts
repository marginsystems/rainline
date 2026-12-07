import * as THREE from 'three';
import { indexRoads, onAnyRoad, type Road, type RoadIndex } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { HIGHWAY, RAIL_PROFILE } from '../coast/road.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';

export const GUARDRAILS = {
  minCurvature: 1 / 70,
  turnReachSamples: 3,
  leadMetres: 18,
  minRunMetres: 30,
  offset: 0.55,
  blockMargin: 1.5,
  roadMargin: 1,
  endFlareMetres: 7.6,
  endFlareOut: 0.9,
  endDrop: 0.18,
  flareFloor: 0.35,
  postMinShare: 0.5,
  postClearance: 0.05,
  postEveryMetres: 1.905,
  postSize: [0.15, 0.2],
  postTop: 0.72,
  postSink: 0.05,
  blockSize: [0.15, 0.36, 0.2],
  blockCentre: 0.6,
  postColour: 0xf2ece4,
  beamColour: 0xb9bec0,
  beamMetalness: 0.45,
  beamRoughness: 0.75,
  postRoughness: 0.95,
} as const;

export interface GuardrailRun {
  readonly road: Road;
  readonly side: -1 | 1;
  readonly from: number;
  readonly to: number;
}

function outsideOfTurn(road: Road, i: number): -1 | 1 | 0 {
  const reach = GUARDRAILS.turnReachSamples;
  const before = road.samples[Math.max(0, i - reach)];
  const after = road.samples[Math.min(road.samples.length - 1, i + reach)];
  const here = road.samples[i];
  if (!before || !after || !here || Math.abs(here.curvature) < GUARDRAILS.minCurvature) return 0;
  const bend = (after.tx - before.tx) * here.nx + (after.tz - before.tz) * here.nz;
  if (bend === 0) return 0;
  return bend > 0 ? -1 : 1;
}

function clear(world: World, others: RoadIndex, x: number, z: number): boolean {
  const margin = GUARDRAILS.blockMargin;
  if (world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin)) return false;
  return onAnyRoad(others, x, z, GUARDRAILS.roadMargin) === null;
}

export function railPoint(road: Road, side: -1 | 1, i: number): { x: number; z: number } | null {
  const sample = road.samples[i];
  if (!sample) return null;
  const lateral = side * (road.halfWidth + GUARDRAILS.offset);
  return { x: sample.x + sample.nx * lateral, z: sample.z + sample.nz * lateral };
}

export function planGuardrails(world: World): GuardrailRun[] {
  const runs: GuardrailRun[] = [];
  for (const road of world.roads) {
    if (road.kind !== 'canyon') continue;
    const others = indexRoads(world.roads.filter((other) => other !== road));
    const lead = Math.round(GUARDRAILS.leadMetres / road.spacing);
    const minRun = Math.round(GUARDRAILS.minRunMetres / road.spacing);
    for (const side of [-1, 1] as const) {
      const wanted = new Array<boolean>(road.samples.length).fill(false);
      road.samples.forEach((_, i) => {
        if (outsideOfTurn(road, i) !== side) return;
        for (let j = Math.max(0, i - lead); j <= Math.min(road.samples.length - 1, i + lead); j++) wanted[j] = true;
      });
      let start = -1;
      for (let i = 0; i <= road.samples.length; i++) {
        const point = i < road.samples.length ? railPoint(road, side, i) : null;
        const keep = wanted[i] === true && point !== null && clear(world, others, point.x, point.z);
        if (keep && start < 0) start = i;
        if (!keep && start >= 0) {
          if (i - start >= minRun) runs.push({ road, side, from: start, to: i - 1 });
          start = -1;
        }
      }
    }
  }
  return runs;
}

function endShare(run: GuardrailRun, i: number): number {
  const metres = Math.min(i - run.from, run.to - i) * run.road.spacing;
  const t = Math.min(1, metres / GUARDRAILS.endFlareMetres);
  return t * t * (3 - 2 * t);
}

function flareHeight(share: number): number {
  return GUARDRAILS.flareFloor + (1 - GUARDRAILS.flareFloor) * share;
}

function beamLift(share: number): number {
  return HIGHWAY.railLow * share - GUARDRAILS.endDrop * (1 - share);
}

export function beamGeometry(runs: readonly GuardrailRun[]): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const rows = RAIL_PROFILE.length;
  for (const run of runs) {
    const first = positions.length / 3;
    let along = 0;
    for (let i = run.from; i <= run.to; i++) {
      const sample = run.road.samples[i];
      if (!sample) continue;
      const share = endShare(run, i);
      const out = (1 - share) * GUARDRAILS.endFlareOut;
      const lift = beamLift(share);
      if (i > run.from) along += run.road.spacing;
      for (const [offset, height] of RAIL_PROFILE) {
        const lateral = run.side * (run.road.halfWidth + GUARDRAILS.offset + out + offset);
        positions.push(sample.x + sample.nx * lateral, lift + height * flareHeight(share), sample.z + sample.nz * lateral);
        uvs.push(height * HIGHWAY.railUScale, along * HIGHWAY.railVScale);
      }
    }
    const columns = (positions.length / 3 - first) / rows;
    for (let c = 0; c < columns - 1; c++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = first + c * rows + r, b = a + rows;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface GuardrailPost {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly top: number;
  readonly share: number;
  readonly bx: number;
  readonly bz: number;
}

export function guardrailPosts(runs: readonly GuardrailRun[]): GuardrailPost[] {
  const posts: GuardrailPost[] = [];
  for (const run of runs) {
    let bay = 0;
    for (let i = run.from; i <= run.to; i++) {
      const reached = Math.floor(((i - run.from) * run.road.spacing + run.road.spacing / 2) / GUARDRAILS.postEveryMetres);
      if (reached === bay) continue;
      bay = reached;
      const sample = run.road.samples[i];
      const share = endShare(run, i);
      if (!sample || share < GUARDRAILS.postMinShare) continue;
      const beam = run.road.halfWidth + GUARDRAILS.offset + (1 - share) * GUARDRAILS.endFlareOut;
      const block = run.side * (beam + GUARDRAILS.blockSize[2] / 2 + GUARDRAILS.postClearance);
      const post = run.side * (beam + GUARDRAILS.blockSize[2] + GUARDRAILS.postClearance + GUARDRAILS.postSize[1] / 2);
      posts.push({
        x: sample.x + sample.nx * post,
        z: sample.z + sample.nz * post,
        bx: sample.x + sample.nx * block,
        bz: sample.z + sample.nz * block,
        yaw: Math.atan2(sample.tx, sample.tz),
        top: GUARDRAILS.postTop * share,
        share,
      });
    }
  }
  return posts;
}

function timber(posts: readonly GuardrailPost[], material: THREE.Material, kind: 'post' | 'block'): THREE.InstancedMesh {
  const [along, tall, deep] = kind === 'post' ? [GUARDRAILS.postSize[0], 1, GUARDRAILS.postSize[1]] : GUARDRAILS.blockSize;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(deep, tall, along), material, posts.length);
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  posts.forEach((post, index) => {
    turn.setFromAxisAngle(up, post.yaw);
    if (kind === 'post') {
      const height = post.top + GUARDRAILS.postSink;
      at.set(post.x, post.top - height / 2, post.z);
      size.set(1, height, 1);
    } else {
      const flare = flareHeight(post.share);
      at.set(post.bx, beamLift(post.share) + HIGHWAY.railHeight * GUARDRAILS.blockCentre * flare, post.bz);
      size.set(1, flare, 1);
    }
    mesh.setMatrixAt(index, matrix.compose(at, turn, size));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCanyonGuardrails(world: World): THREE.Group {
  const runs = planGuardrails(world);
  const normalMap = tiledTexture(surfaceUrl('guardrail', 'nor_gl'), false, 1, 1);
  const roughnessMap = tiledTexture(surfaceUrl('guardrail', 'rough'), false, 1, 1);
  const metal = new THREE.MeshStandardMaterial({
    normalMap, roughnessMap, color: GUARDRAILS.beamColour, metalness: GUARDRAILS.beamMetalness, roughness: GUARDRAILS.beamRoughness,
    normalScale: new THREE.Vector2(HIGHWAY.railNormalScale, HIGHWAY.railNormalScale), side: THREE.DoubleSide,
  });
  const wood = new THREE.MeshStandardMaterial({ ...surfaceMaps('guardrail_post', 0.3, 1), color: GUARDRAILS.postColour, roughness: GUARDRAILS.postRoughness });
  const beam = new THREE.Mesh(beamGeometry(runs), metal);
  beam.castShadow = true;
  beam.receiveShadow = true;
  const posts = guardrailPosts(runs);
  const group = new THREE.Group();
  group.name = 'Latigo canyon guardrails';
  group.add(beam, timber(posts, wood, 'post'), timber(posts, wood, 'block'));
  return group;
}
