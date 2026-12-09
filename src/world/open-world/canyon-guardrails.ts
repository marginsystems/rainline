import * as THREE from 'three';
import { CANYON_RAIL, railBeamLift, railEndShare, railFlareHeight, type GuardrailRun } from '../../../sim/world/guardrails.ts';
import type { World } from '../../../sim/world/world.ts';
import { HIGHWAY, RAIL_PROFILE } from '../coast/road.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';

export const GUARDRAILS = {
  ...CANYON_RAIL,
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

export function beamGeometry(runs: readonly GuardrailRun[]): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const rows = RAIL_PROFILE.length;
  for (const run of runs) {
    const first = positions.length / 3;
    let along = 0;
    for (let i = run.from; i <= run.to; i++) {
      const sample = run.road.samples[i];
      if (!sample) continue;
      const share = railEndShare(run, i);
      const out = (1 - share) * GUARDRAILS.endFlareOut;
      const lift = railBeamLift(share);
      if (i > run.from) along += run.road.spacing;
      for (const [offset, height] of RAIL_PROFILE) {
        const lateral = run.side * (run.road.halfWidth + GUARDRAILS.offset + out + offset);
        positions.push(sample.x + sample.nx * lateral, lift + height * railFlareHeight(share), sample.z + sample.nz * lateral);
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
      const share = railEndShare(run, i);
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
      const flare = railFlareHeight(post.share);
      at.set(post.bx, railBeamLift(post.share) + HIGHWAY.railHeight * GUARDRAILS.blockCentre * flare, post.bz);
      size.set(1, flare, 1);
    }
    mesh.setMatrixAt(index, matrix.compose(at, turn, size));
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function buildCanyonGuardrails(world: World): THREE.Group {
  const runs = world.guardrailRuns;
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
