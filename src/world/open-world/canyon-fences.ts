import * as THREE from 'three';
import { onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { LineSegment } from '../coast/thin-line.ts';
import { between, seededRandom } from '../random.ts';
import { tiledTexture } from '../surfaces.ts';
import { hillsHeightAt } from './lush-grass.ts';

export const CANYON_FENCES = {
  seed: 907,
  diffUrl: 'textures/fence_post_diff.jpg',
  normalUrl: 'textures/fence_post_nor_gl.jpg',
  textureMetres: 0.5,
  postEvery: [2.7, 3.3],
  offset: [8.5, 12],
  offsetWander: 1.4,
  wanderPeriod: 37,
  run: [40, 170],
  gap: [25, 110],
  startMetres: 30,
  post: [0.095, 0.095],
  postHeight: [1.22, 1.38],
  postSink: 0.35,
  postLean: 0.07,
  yawJitter: 0.3,
  braceEvery: 9,
  braceScale: 1.45,
  missingPost: 0.04,
  strands: [0.42, 0.78, 1.12],
  wireMetres: 0.0095,
  sag: [0.025, 0.07],
  sagParabola: 4,
  slack: { chance: 0.06, sag: [0.18, 0.4] },
  droppedStrand: 0.05,
  pieces: 4,
  roadMargin: 2.2,
  blockMargin: 3,
  maxGround: 1.6,
  maxStep: 0.6,
  maxSpan: 8,
  wireColour: [0.17, 0.168, 0.16],
  postTint: 0xf2ede4,
  roughness: 0.96,
} as const;

export interface FencePost {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly leanX: number;
  readonly leanZ: number;
  readonly height: number;
  readonly girth: number;
}

export interface FenceRun {
  readonly posts: readonly FencePost[];
  readonly slack: readonly boolean[];
}

function insideBlock(world: World, x: number, z: number): boolean {
  const margin = CANYON_FENCES.blockMargin;
  return world.blocks.some((block) => x > block.minX - margin && x < block.maxX + margin && z > block.minZ - margin && z < block.maxZ + margin);
}

function standing(world: World, x: number, z: number): number | null {
  if (onAnyRoad(world.index, x, z, CANYON_FENCES.roadMargin) || insideBlock(world, x, z)) return null;
  const ground = hillsHeightAt(world.mounds, x, z);
  return ground > CANYON_FENCES.maxGround ? null : ground;
}

function roadRuns(world: World, road: Road, side: number, random: () => number): FenceRun[] {
  const runs: FenceRun[] = [];
  const phase = random() * Math.PI * 2;
  let s = CANYON_FENCES.startMetres + random() * CANYON_FENCES.gap[1];
  while (s < road.length - CANYON_FENCES.startMetres) {
    const end = Math.min(road.length - CANYON_FENCES.startMetres, s + between(random, ...CANYON_FENCES.run));
    const offset = between(random, ...CANYON_FENCES.offset);
    let posts: FencePost[] = [];
    const flush = (): void => {
      if (posts.length >= 3) runs.push({ posts, slack: posts.slice(1).map(() => random() < CANYON_FENCES.slack.chance) });
      posts = [];
    };
    for (let at = s, count = 0; at < end; at += between(random, ...CANYON_FENCES.postEvery), count++) {
      const sample = roadSample(road, Math.round(at / road.spacing));
      const lateral = side * (road.halfWidth + offset + Math.sin(at / CANYON_FENCES.wanderPeriod + phase) * CANYON_FENCES.offsetWander);
      const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
      const ground = standing(world, x, z);
      const last = posts[posts.length - 1];
      if (ground === null || (last && Math.abs(last.y + CANYON_FENCES.postSink - ground) > CANYON_FENCES.maxStep)) {
        flush();
        continue;
      }
      if (random() < CANYON_FENCES.missingPost) continue;
      if (last && Math.hypot(last.x - x, last.z - z) > CANYON_FENCES.maxSpan) flush();
      const brace = count % CANYON_FENCES.braceEvery === 0;
      posts.push({
        x, z, y: ground - CANYON_FENCES.postSink,
        yaw: Math.atan2(sample.tx, sample.tz) + (random() - 0.5) * CANYON_FENCES.yawJitter,
        leanX: (random() - 0.5) * CANYON_FENCES.postLean,
        leanZ: (random() - 0.5) * CANYON_FENCES.postLean,
        height: between(random, ...CANYON_FENCES.postHeight) + CANYON_FENCES.postSink,
        girth: brace ? CANYON_FENCES.braceScale : 1,
      });
    }
    flush();
    s = end + between(random, ...CANYON_FENCES.gap);
  }
  return runs;
}

export function planCanyonFences(world: World): FenceRun[] {
  const random = seededRandom(world.map.seed + CANYON_FENCES.seed);
  return world.roads.filter((road) => road.kind === 'canyon').flatMap((road) => [-1, 1].flatMap((side) => roadRuns(world, road, side, random)));
}

export function postMatrix(post: FencePost, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(post.leanX, post.yaw, post.leanZ, 'YXZ'));
  const [width, depth] = CANYON_FENCES.post;
  return target.compose(new THREE.Vector3(post.x, post.y, post.z), rotation, new THREE.Vector3(width * post.girth, post.height, depth * post.girth));
}

export function postTop(post: FencePost, rise: number): THREE.Vector3 {
  return new THREE.Vector3(0, CANYON_FENCES.postSink + rise, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(post.leanX, post.yaw, post.leanZ, 'YXZ'))).add(new THREE.Vector3(post.x, post.y, post.z));
}

export function fenceWires(runs: readonly FenceRun[], seed: number): LineSegment[] {
  const random = seededRandom(seed + CANYON_FENCES.seed);
  const segments: LineSegment[] = [];
  for (const run of runs) {
    const dropped = CANYON_FENCES.strands.map(() => random() < CANYON_FENCES.droppedStrand);
    for (let i = 1; i < run.posts.length; i++) {
      const a = run.posts[i - 1], b = run.posts[i];
      if (!a || !b) continue;
      const sag = run.slack[i - 1] ? between(random, ...CANYON_FENCES.slack.sag) : between(random, ...CANYON_FENCES.sag);
      CANYON_FENCES.strands.forEach((rise, strand) => {
        if (dropped[strand]) return;
        const from = postTop(a, rise), to = postTop(b, rise);
        let previous = from;
        for (let piece = 1; piece <= CANYON_FENCES.pieces; piece++) {
          const t = piece / CANYON_FENCES.pieces;
          const point = from.clone().lerp(to, t);
          point.y -= sag * CANYON_FENCES.sagParabola * t * (1 - t);
          segments.push({ from: previous.toArray(), to: point.toArray(), width: CANYON_FENCES.wireMetres });
          previous = point;
        }
      });
    }
  }
  return segments;
}

function postMaterial(): THREE.MeshStandardMaterial {
  const across = CANYON_FENCES.post[0] / CANYON_FENCES.textureMetres;
  const up = (CANYON_FENCES.postHeight[1] + CANYON_FENCES.postSink) / CANYON_FENCES.textureMetres;
  return new THREE.MeshStandardMaterial({
    map: tiledTexture(CANYON_FENCES.diffUrl, true, across, up),
    normalMap: tiledTexture(CANYON_FENCES.normalUrl, false, across, up),
    color: CANYON_FENCES.postTint,
    roughness: CANYON_FENCES.roughness,
  });
}

export function buildCanyonFences(world: World): { group: THREE.Group; wires: LineSegment[] } {
  const runs = planCanyonFences(world);
  const posts = runs.flatMap((run) => run.posts);
  const group = new THREE.Group();
  group.name = 'Latigo ranch fences';
  if (!posts.length) return { group, wires: [] };
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), postMaterial(), posts.length);
  const matrix = new THREE.Matrix4();
  posts.forEach((post, index) => mesh.setMatrixAt(index, postMatrix(post, matrix)));
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  group.add(mesh);
  return { group, wires: fenceWires(runs, world.map.seed) };
}
