import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { onAnyRoad, ROADS } from '../../../sim/world/roads.ts';
import { TOWN, townCrossings } from '../../../sim/world/town.ts';
import { groundHeight, type Block, type World } from '../../../sim/world/world.ts';
import { thinLines, type LineSegment, type ThinLines } from '../coast/thin-line.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { moundSurfaceHeight } from './lush-grass.ts';
import { planTownPlanting } from './town-planting.ts';

export const CHAIN_LINK = {
  url: 'textures/chain-link.webp',
  seed: 0xc41,
  columns: 3,
  slatShares: [0.25, 0.2],
  gap: [6, 32],
  minOverlap: 8,
  roadProbe: [2, 45],
  probeStep: 1.5,
  groundY: -0.03,
  fabricLift: 0.04,
  height: 1.85,
  postTop: 1.98,
  postRadius: 0.03,
  terminalRadius: 0.045,
  gatePostRadius: 0.05,
  postSpacing: 3,
  railRadius: 0.021,
  frameRadius: 0.024,
  frameBraceFactor: 0.8,
  postSink: 0.1,
  postCapHeight: 0.03,
  postCapRadiusFactor: 1.25,
  armRadius: 0.012,
  gateLowRailLift: 0.02,
  minFabricSpan: 0.05,
  loopEpsilon: 1e-6,
  wallGap: 0.06,
  gateWidth: [6, 9],
  gateShare: 0.75,
  gateOpenShare: 0.35,
  gateMargin: 1.5,
  gateBehind: 0.22,
  barbedShare: 0.5,
  armLength: 0.4,
  armRise: 0.7,
  strands: [0.35, 0.68, 1],
  barbWidth: 0.004,
  tensionHeight: 0.1,
  tensionWidth: 0.004,
  wireColour: [0.16, 0.165, 0.16],
  treeClearance: 1.2,
  bedClearance: 0.6,
  binClearance: 1.0,
  probe: 0.5,
  metal: 0x8d918f,
  metalRoughness: 0.5,
  metalness: 0.55,
  fabricRoughness: 0.62,
  slatAlphaTest: 0.5,
  plainAlphaTest: 0.04,
  chunkMetres: 200,
  showRadius: 320,
} as const;

export interface FenceGate {
  readonly from: number;
  readonly to: number;
  readonly open: boolean;
}

export interface FenceRun {
  readonly ax: number;
  readonly az: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly length: number;
  readonly column: number;
  readonly barbed: boolean;
  readonly gate: FenceGate | null;
}

interface Yard {
  readonly a: Block;
  readonly b: Block;
  readonly axis: 'x' | 'z';
  readonly low: number;
  readonly high: number;
  readonly from: number;
  readonly to: number;
}

const INDUSTRIAL: readonly Block['kind'][] = ['warehouse', 'office', 'shop'];

function yardsBetween(world: World): Yard[] {
  const yards: Yard[] = [];
  const blocks = world.blocks.filter((block) => INDUSTRIAL.includes(block.kind) && !block.streetBuilding && !block.openingLot);
  for (const a of blocks) {
    for (const b of blocks) {
      if (a === b || (a.kind !== 'warehouse' && b.kind !== 'warehouse')) continue;
      const gapX = b.minX - a.maxX, overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
      if (gapX >= CHAIN_LINK.gap[0] && gapX <= CHAIN_LINK.gap[1] && overlapZ >= CHAIN_LINK.minOverlap) {
        yards.push({ a, b, axis: 'x', low: a.maxX, high: b.minX, from: Math.max(a.minZ, b.minZ), to: Math.min(a.maxZ, b.maxZ) });
      }
      const gapZ = b.minZ - a.maxZ, overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
      if (gapZ >= CHAIN_LINK.gap[0] && gapZ <= CHAIN_LINK.gap[1] && overlapX >= CHAIN_LINK.minOverlap) {
        yards.push({ a, b, axis: 'z', low: a.maxZ, high: b.minZ, from: Math.max(a.minX, b.minX), to: Math.min(a.maxX, b.maxX) });
      }
    }
  }
  return yards.filter((yard) => !world.blocks.some((block) => block !== yard.a && block !== yard.b && overlapsYard(block, yard)));
}

function overlapsYard(block: Block, yard: Yard): boolean {
  const [minA, maxA, minB, maxB] = yard.axis === 'x' ? [block.minX, block.maxX, block.minZ, block.maxZ] : [block.minZ, block.maxZ, block.minX, block.maxX];
  return maxA > yard.low && minA < yard.high && maxB > yard.from && minB < yard.to;
}

function point(yard: Yard, across: number, along: number): { x: number; z: number } {
  return yard.axis === 'x' ? { x: across, z: along } : { x: along, z: across };
}

function facesStreet(world: World, yard: Yard, end: number, outward: number): boolean {
  const middle = (yard.low + yard.high) / 2;
  const margin = TOWN.curbWidth + TOWN.sidewalkWidth - ROADS.kerbWidth;
  for (let d = CHAIN_LINK.roadProbe[0]; d <= CHAIN_LINK.roadProbe[1]; d += CHAIN_LINK.probeStep) {
    const { x, z } = point(yard, middle, end + outward * d);
    if (onAnyRoad(world.index, x, z, margin)) return true;
  }
  return false;
}

interface Obstacle { readonly x: number; readonly z: number; readonly radius: number }

function lineClear(world: World, obstacles: readonly Obstacle[], ax: number, az: number, bx: number, bz: number): boolean {
  const length = Math.hypot(bx - ax, bz - az);
  for (let s = 0; s <= length; s += CHAIN_LINK.probe) {
    const x = ax + (bx - ax) * s / length, z = az + (bz - az) * s / length;
    if (onAnyRoad(world.index, x, z, 0) || groundHeight(world, x, z) !== 0) return false;
    if (world.mounds.some((mound) => moundSurfaceHeight(mound, x, z) > 0)) return false;
    if (obstacles.some((obstacle) => Math.hypot(obstacle.x - x, obstacle.z - z) < obstacle.radius)) return false;
  }
  return true;
}

function pickColumn(roll: number): number {
  const [green, beige] = CHAIN_LINK.slatShares;
  if (roll < green) return 1;
  if (roll < green + beige) return 2;
  return 0;
}

export function planChainLinkFences(world: World): FenceRun[] {
  const random = seededRandom(world.map.seed ^ CHAIN_LINK.seed);
  const planting = planTownPlanting(world, townCrossings({ roads: world.roads }));
  const obstacles: Obstacle[] = [
    ...planting.trees.map((tree) => ({ x: tree.x, z: tree.z, radius: CHAIN_LINK.treeClearance })),
    ...planting.beds.map((bed) => ({ x: bed.x, z: bed.z, radius: Math.max(bed.width, bed.height) / 2 + CHAIN_LINK.bedClearance })),
    ...planting.bins.map((bin) => ({ x: bin.x, z: bin.z, radius: CHAIN_LINK.binClearance })),
    ...world.lampPosts.map((lamp) => ({ x: lamp.x, z: lamp.z, radius: CHAIN_LINK.binClearance })),
  ];
  const runs: FenceRun[] = [];
  const seen = new Set<string>();
  for (const yard of yardsBetween(world)) {
    for (const [end, outward] of [[yard.from, -1], [yard.to, 1]] as const) {
      const key = `${yard.axis}:${yard.low.toFixed(2)}:${yard.high.toFixed(2)}:${end.toFixed(2)}`;
      if (seen.has(key) || !facesStreet(world, yard, end, outward)) continue;
      seen.add(key);
      const start = point(yard, yard.low + CHAIN_LINK.wallGap, end), finish = point(yard, yard.high - CHAIN_LINK.wallGap, end);
      if (!lineClear(world, obstacles, start.x, start.z, finish.x, finish.z)) continue;
      const length = Math.hypot(finish.x - start.x, finish.z - start.z);
      const tx = (finish.x - start.x) / length, tz = (finish.z - start.z) / length;
      const normal = point(yard, 0, outward);
      let gate: FenceGate | null = null;
      if (random() < CHAIN_LINK.gateShare && length > CHAIN_LINK.gateWidth[0] + CHAIN_LINK.gateMargin * 2) {
        const width = Math.min(between(random, ...CHAIN_LINK.gateWidth), length - CHAIN_LINK.gateMargin * 2);
        const from = between(random, CHAIN_LINK.gateMargin, length - CHAIN_LINK.gateMargin - width);
        gate = { from, to: from + width, open: random() < CHAIN_LINK.gateOpenShare && Math.max(from, length - from - width) >= width };
      }
      runs.push({
        ax: start.x, az: start.z, tx, tz, nx: normal.x, nz: normal.z, length,
        column: pickColumn(random()), barbed: random() < CHAIN_LINK.barbedShare, gate,
      });
    }
  }
  return runs;
}

export function fabricSpans(run: FenceRun): (readonly [number, number, number])[] {
  const gate = run.gate;
  if (!gate) return [[0, run.length, 0]];
  const spans: (readonly [number, number, number])[] = [[0, gate.from, 0], [gate.to, run.length, 0]];
  if (gate.open) {
    const width = gate.to - gate.from;
    const slide = gate.from > run.length - gate.to ? gate.from - width : gate.to;
    spans.push([Math.max(0, Math.min(slide, run.length - width)), Math.max(0, Math.min(slide, run.length - width)) + width, -CHAIN_LINK.gateBehind]);
  } else {
    spans.push([gate.from, gate.to, 0]);
  }
  return spans.filter(([from, to]) => to - from > CHAIN_LINK.minFabricSpan);
}

export function postStations(run: FenceRun): { readonly at: number; readonly radius: number }[] {
  const ends = [0, run.length, ...(run.gate ? [run.gate.from, run.gate.to] : [])].sort((a, b) => a - b);
  const posts: { at: number; radius: number }[] = [];
  for (let i = 0; i < ends.length; i++) {
    const at = ends[i] ?? 0;
    const gatePost = !!run.gate && (at === run.gate.from || at === run.gate.to);
    posts.push({ at, radius: gatePost ? CHAIN_LINK.gatePostRadius : CHAIN_LINK.terminalRadius });
    const next = ends[i + 1];
    if (next === undefined) continue;
    if (run.gate && at === run.gate.from && next === run.gate.to) continue;
    const count = Math.ceil((next - at) / CHAIN_LINK.postSpacing);
    for (let k = 1; k < count; k++) posts.push({ at: at + (next - at) * k / count, radius: CHAIN_LINK.postRadius });
  }
  return posts;
}

function tube(ax: number, ay: number, az: number, bx: number, by: number, bz: number, radius: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(ax, ay, az), to = new THREE.Vector3(bx, by, bz);
  const length = from.distanceTo(to);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 8, 1, true);
  const direction = to.clone().sub(from).normalize();
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction));
  geometry.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return geometry;
}

function at(run: FenceRun, u: number, offset = 0): { x: number; z: number } {
  return { x: run.ax + run.tx * u + run.nx * offset, z: run.az + run.tz * u + run.nz * offset };
}

export function fenceMetal(run: FenceRun): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const base = CHAIN_LINK.groundY, top = base + CHAIN_LINK.fabricLift + CHAIN_LINK.height;
  for (const post of postStations(run)) {
    const p = at(run, post.at);
    parts.push(tube(p.x, base - CHAIN_LINK.postSink, p.z, p.x, base + CHAIN_LINK.postTop, p.z, post.radius));
    parts.push(tube(p.x, base + CHAIN_LINK.postTop, p.z, p.x, base + CHAIN_LINK.postTop + CHAIN_LINK.postCapHeight, p.z, post.radius * CHAIN_LINK.postCapRadiusFactor));
    if (run.barbed) {
      const tip = at(run, post.at, CHAIN_LINK.armLength * Math.cos(CHAIN_LINK.armRise));
      parts.push(tube(p.x, base + CHAIN_LINK.postTop, p.z, tip.x, base + CHAIN_LINK.postTop + CHAIN_LINK.armLength * Math.sin(CHAIN_LINK.armRise), tip.z, CHAIN_LINK.armRadius));
    }
  }
  for (const [from, to, offset] of fabricSpans(run)) {
    const a = at(run, from, offset), b = at(run, to, offset);
    parts.push(tube(a.x, top, a.z, b.x, top, b.z, CHAIN_LINK.railRadius));
    const gate = run.gate;
    const isGate = !!gate && (offset !== 0 || (!gate.open && from === gate.from && to === gate.to));
    if (isGate) {
      const low = base + CHAIN_LINK.fabricLift + CHAIN_LINK.gateLowRailLift, middle = (low + top) / 2;
      parts.push(tube(a.x, low, a.z, b.x, low, b.z, CHAIN_LINK.frameRadius));
      parts.push(tube(a.x, middle, a.z, b.x, middle, b.z, CHAIN_LINK.frameRadius));
      parts.push(tube(a.x, low, a.z, a.x, top, a.z, CHAIN_LINK.frameRadius));
      parts.push(tube(b.x, low, b.z, b.x, top, b.z, CHAIN_LINK.frameRadius));
      parts.push(tube(a.x, low, a.z, b.x, top, b.z, CHAIN_LINK.frameRadius * CHAIN_LINK.frameBraceFactor));
    }
  }
  return parts;
}

export function fabricQuads(run: FenceRun, positions: number[], normals: number[], uvs: number[], indices: number[]): void {
  const low = CHAIN_LINK.groundY + CHAIN_LINK.fabricLift, high = low + CHAIN_LINK.height;
  const left = run.column / CHAIN_LINK.columns, width = 1 / CHAIN_LINK.columns;
  for (const [from, to, offset] of fabricSpans(run)) {
    for (let s = from; s < to - CHAIN_LINK.loopEpsilon; s += 1) {
      const e = Math.min(s + 1, to);
      const a = at(run, s, offset), b = at(run, e, offset);
      const base = positions.length / 3;
      const u1 = left + width * (e - s);
      for (const [p, y, u, v] of [[a, low, left, 0], [b, low, u1, 0], [a, high, left, 1], [b, high, u1, 1]] as const) {
        positions.push(p.x, y, p.z);
        normals.push(run.nx, 0, run.nz);
        uvs.push(u, v);
      }
      if (run.tx * run.nz - run.tz * run.nx < 0) indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
}

export function fenceWires(run: FenceRun, out: LineSegment[]): void {
  const base = CHAIN_LINK.groundY;
  for (const [from, to, offset] of fabricSpans(run)) {
    const a = at(run, from, offset), b = at(run, to, offset);
    out.push({ from: [a.x, base + CHAIN_LINK.tensionHeight, a.z], to: [b.x, base + CHAIN_LINK.tensionHeight, b.z], width: CHAIN_LINK.tensionWidth });
  }
  if (!run.barbed) return;
  const posts = postStations(run);
  for (let i = 1; i < posts.length; i++) {
    const p = posts[i - 1], q = posts[i];
    if (!p || !q || (run.gate && p.at === run.gate.from && q.at === run.gate.to)) continue;
    for (const share of CHAIN_LINK.strands) {
      const reach = CHAIN_LINK.armLength * share;
      const out1 = at(run, p.at, reach * Math.cos(CHAIN_LINK.armRise)), out2 = at(run, q.at, reach * Math.cos(CHAIN_LINK.armRise));
      const y = base + CHAIN_LINK.postTop + reach * Math.sin(CHAIN_LINK.armRise);
      out.push({ from: [out1.x, y, out1.z], to: [out2.x, y, out2.z], width: CHAIN_LINK.barbWidth });
    }
  }
}

export interface ChainLinkFences {
  readonly group: THREE.Group;
  readonly wires: readonly ThinLines[];
  update(x: number, z: number): void;
}

function fabricGeometry(runs: readonly FenceRun[]): THREE.BufferGeometry | null {
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const run of runs) fabricQuads(run, positions, normals, uvs, indices);
  if (!indices.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function buildChainLinkFences(world: World): ChainLinkFences {
  const runs = planChainLinkFences(world);
  const group = new THREE.Group();
  group.name = 'Chain-link yard fences';
  const texture = new THREE.TextureLoader().load(CHAIN_LINK.url);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const plain = new THREE.MeshStandardMaterial({
    map: texture, transparent: true, depthWrite: false, alphaTest: CHAIN_LINK.plainAlphaTest, side: THREE.DoubleSide,
    roughness: CHAIN_LINK.fabricRoughness, metalness: CHAIN_LINK.metalness,
  });
  const slatted = new THREE.MeshStandardMaterial({
    map: texture, alphaTest: CHAIN_LINK.slatAlphaTest, side: THREE.DoubleSide, roughness: CHAIN_LINK.fabricRoughness,
  });
  const metal = new THREE.MeshStandardMaterial({ color: CHAIN_LINK.metal, roughness: CHAIN_LINK.metalRoughness, metalness: CHAIN_LINK.metalness });
  const cells = new Map<string, FenceRun[]>();
  for (const run of runs) {
    const key = `${Math.floor(run.ax / CHAIN_LINK.chunkMetres)},${Math.floor(run.az / CHAIN_LINK.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), run]);
  }
  const gated: THREE.Object3D[] = [];
  const wires: ThinLines[] = [];
  for (const members of cells.values()) {
    const segments: LineSegment[] = [];
    for (const run of members) fenceWires(run, segments);
    if (segments.length) {
      const lines = thinLines(segments, CHAIN_LINK.wireColour);
      lines.mesh.layers.set(UNREFLECTED_LAYER);
      lines.mesh.geometry.computeBoundingSphere();
      gated.push(lines.mesh);
      wires.push(lines);
    }
    const steel = mergeGeometries(members.flatMap(fenceMetal));
    if (steel) {
      steel.computeBoundingSphere();
      const mesh = new THREE.Mesh(steel, metal);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      gated.push(mesh);
    }
    for (const [runsOf, material, shadows] of [[members.filter((run) => run.column === 0), plain, false], [members.filter((run) => run.column !== 0), slatted, true]] as const) {
      const geometry = fabricGeometry(runsOf);
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = shadows;
      mesh.receiveShadow = true;
      mesh.layers.set(UNREFLECTED_LAYER);
      gated.push(mesh);
    }
  }
  group.add(...gated);
  return {
    group,
    wires,
    update(x, z) {
      for (const mesh of gated) {
        if (!(mesh instanceof THREE.Mesh)) continue;
        const sphere = mesh.geometry.boundingSphere;
        mesh.visible = !!sphere && Math.hypot(sphere.center.x - x, sphere.center.z - z) < CHAIN_LINK.showRadius + sphere.radius;
      }
    },
  };
}
