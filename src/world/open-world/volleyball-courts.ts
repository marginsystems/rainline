import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { onAnyRoad } from '../../../sim/world/roads.ts';
import { sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { sandSurfaceHeight } from './kelp-wrack.ts';

export const VOLLEYBALL_COURTS = {
  url: 'models/scenery/volleyball-net.glb',
  shadowUrl: 'models/scenery/volleyball-shadow.png',
  seed: 1301,
  firstStation: 285,
  stationSpacing: 660,
  stationJitter: 25,
  perCluster: [2, 3],
  courtGap: [17, 21],
  fromShore: [30, 46],
  setbackJitter: 1.5,
  minBeach: 58,
  yawJitter: 0.06,
  roadMargin: 6,
  blockMargin: 6,
  verge: 3,
  swash: 10,
  sink: 0.03,
  alphaTest: 0.02,
  anisotropy: 8,
  shadowSize: [15, 7.5],
  shadowLift: 0.01,
  shadowOffset: -1,
  shadowOpacity: 0.7,
  lines: { length: 16, width: 8, band: 0.05, lift: 0.02, offset: -2, colour: [0.11, 0.24, 0.55], gaps: 0.25, roughness: 0.85 },
} as const;

export interface VolleyballCourt {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly slopeX: number;
  readonly slopeZ: number;
}

function clear(world: World, x: number, z: number, yaw: number): boolean {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const halfWidth = VOLLEYBALL_COURTS.lines.width / 2, halfLength = VOLLEYBALL_COURTS.lines.length / 2;
  for (const along of [-halfWidth, 0, halfWidth]) {
    for (const across of [-halfLength, halfLength]) {
      const px = x + along * cos + across * sin, pz = z - along * sin + across * cos;
      if (onAnyRoad(world.index, px, pz, VOLLEYBALL_COURTS.roadMargin)) return false;
      const margin = VOLLEYBALL_COURTS.blockMargin;
      if (world.blocks.some((block) => px > block.minX - margin && px < block.maxX + margin && pz > block.minZ - margin && pz < block.maxZ + margin)) return false;
      if (pz < sandStartAt(world, px) + VOLLEYBALL_COURTS.verge || pz > shoreAt(world.map, px) - VOLLEYBALL_COURTS.swash) return false;
    }
  }
  return true;
}

function sandSlope(world: World, x: number, z: number, yaw: number): { slopeX: number; slopeZ: number } {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const halfWidth = VOLLEYBALL_COURTS.lines.width / 2, halfLength = VOLLEYBALL_COURTS.lines.length / 2;
  const height = (along: number, across: number): number => sandSurfaceHeight(world, x + along * cos + across * sin, z - along * sin + across * cos);
  const pp = height(halfWidth, halfLength), pm = height(halfWidth, -halfLength);
  const mp = height(-halfWidth, halfLength), mm = height(-halfWidth, -halfLength);
  return { slopeX: (pp + pm - mp - mm) / (4 * halfWidth), slopeZ: (pp + mp - pm - mm) / (4 * halfLength) };
}

export function planVolleyballCourts(world: World): VolleyballCourt[] {
  const random = seededRandom(world.map.seed + VOLLEYBALL_COURTS.seed);
  const { minX, maxX } = world.map.bounds;
  const courts: VolleyballCourt[] = [];
  for (let station = minX + VOLLEYBALL_COURTS.firstStation; station < maxX; station += VOLLEYBALL_COURTS.stationSpacing) {
    const centre = station + between(random, -VOLLEYBALL_COURTS.stationJitter, VOLLEYBALL_COURTS.stationJitter);
    const count = Math.round(between(random, ...VOLLEYBALL_COURTS.perCluster));
    const setback = between(random, ...VOLLEYBALL_COURTS.fromShore);
    let x = centre - ((count - 1) * VOLLEYBALL_COURTS.courtGap[0]) / 2;
    for (let i = 0; i < count; i++) {
      const shore = shoreAt(world.map, x);
      const z = shore - setback + between(random, -VOLLEYBALL_COURTS.setbackJitter, VOLLEYBALL_COURTS.setbackJitter);
      const yaw = Math.PI / 2 + between(random, -VOLLEYBALL_COURTS.yawJitter, VOLLEYBALL_COURTS.yawJitter);
      if (shore - sandStartAt(world, x) >= VOLLEYBALL_COURTS.minBeach && clear(world, x, z, yaw)) {
        const { slopeX, slopeZ } = sandSlope(world, x, z, yaw);
        courts.push({ x, y: sandSurfaceHeight(world, x, z) - VOLLEYBALL_COURTS.sink, z, yaw, slopeX, slopeZ });
      }
      x += between(random, ...VOLLEYBALL_COURTS.courtGap);
    }
  }
  return courts;
}

export function courtMatrix(court: VolleyballCourt, scale: THREE.Vector3 = new THREE.Vector3(1, 1, 1), lift: number = 0, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const up = new THREE.Vector3(0, 1, 0);
  const tilt = new THREE.Quaternion().setFromUnitVectors(up, new THREE.Vector3(-court.slopeX, 1, -court.slopeZ).normalize());
  const rotation = new THREE.Quaternion().setFromAxisAngle(up, court.yaw).multiply(tilt);
  return target.compose(new THREE.Vector3(court.x, court.y + lift, court.z), rotation, scale);
}

export function courtShadowMatrix(court: VolleyballCourt, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  const [across, along] = VOLLEYBALL_COURTS.shadowSize;
  return courtMatrix(court, new THREE.Vector3(across, 1, along), VOLLEYBALL_COURTS.sink + VOLLEYBALL_COURTS.shadowLift, target);
}

export function courtLinesMatrix(court: VolleyballCourt, target: THREE.Matrix4 = new THREE.Matrix4()): THREE.Matrix4 {
  return courtMatrix(court, new THREE.Vector3(1, 1, 1), VOLLEYBALL_COURTS.sink + VOLLEYBALL_COURTS.lines.lift, target);
}

export function courtLineGeometry(seed: number): THREE.BufferGeometry {
  const { length, width, band, gaps } = VOLLEYBALL_COURTS.lines;
  const random = seededRandom(seed);
  const strips: THREE.BufferGeometry[] = [];
  const segment = 1;
  const edges: [number, number, number, number][] = [
    [-width / 2, -length / 2, width / 2, -length / 2], [-width / 2, length / 2, width / 2, length / 2],
    [-width / 2, -length / 2, -width / 2, length / 2], [width / 2, -length / 2, width / 2, length / 2],
  ];
  for (const [ax, az, bx, bz] of edges) {
    const span = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s < span; s += segment) {
      if (random() < gaps) continue;
      const t0 = s / span, t1 = Math.min(s + segment, span) / span;
      const x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
      const piece = new THREE.PlaneGeometry(Math.hypot(x1 - x0, z1 - z0) + band, band).rotateX(-Math.PI / 2);
      piece.rotateY(-Math.atan2(z1 - z0, x1 - x0));
      piece.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
      strips.push(piece);
    }
  }
  const positions: number[] = [], indices: number[] = [];
  for (const strip of strips) {
    const base = positions.length / 3;
    const points = strip.getAttribute('position');
    for (let i = 0; i < points.count; i++) positions.push(points.getX(i), points.getY(i), points.getZ(i));
    const index = strip.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function buildVolleyballCourts(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const courts = planVolleyballCourts(world);
  const group = new THREE.Group();
  group.name = 'Zuma volleyball courts';
  if (!courts.length) return { group, overlays: [] };
  const matrix = new THREE.Matrix4();
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(VOLLEYBALL_COURTS.shadowUrl), transparent: true,
    opacity: VOLLEYBALL_COURTS.shadowOpacity, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: VOLLEYBALL_COURTS.shadowOffset, polygonOffsetUnits: VOLLEYBALL_COURTS.shadowOffset,
  }), courts.length);
  const lines = new THREE.InstancedMesh(courtLineGeometry(VOLLEYBALL_COURTS.seed), new THREE.MeshStandardMaterial({
    color: new THREE.Color(...VOLLEYBALL_COURTS.lines.colour), roughness: VOLLEYBALL_COURTS.lines.roughness, polygonOffset: true, polygonOffsetFactor: VOLLEYBALL_COURTS.lines.offset, polygonOffsetUnits: VOLLEYBALL_COURTS.lines.offset,
  }), courts.length);
  courts.forEach((court, index) => {
    shadows.setMatrixAt(index, courtShadowMatrix(court, matrix));
    lines.setMatrixAt(index, courtLinesMatrix(court, matrix));
  });
  for (const mesh of [shadows, lines]) {
    mesh.computeBoundingSphere();
    mesh.layers.set(UNREFLECTED_LAYER);
    group.add(mesh);
  }
  lines.receiveShadow = true;
  void new GLTFLoader().loadAsync(VOLLEYBALL_COURTS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const material = part.material;
      if (material instanceof THREE.MeshStandardMaterial && material.map) {
        material.transparent = true;
        material.depthWrite = false;
        material.alphaTest = VOLLEYBALL_COURTS.alphaTest;
        material.side = THREE.DoubleSide;
        material.map.anisotropy = VOLLEYBALL_COURTS.anisotropy;
      }
      const batch = new THREE.InstancedMesh(part.geometry, material, courts.length);
      courts.forEach((court, index) => batch.setMatrixAt(index, placed.multiplyMatrices(courtMatrix(court, new THREE.Vector3(1, 1, 1), 0, matrix), part.matrixWorld)));
      batch.computeBoundingSphere();
      batch.castShadow = true;
      batch.receiveShadow = true;
      group.add(batch);
    });
  }).catch((error: unknown) => console.warn('Could not load volleyball nets.', error));
  return { group, overlays: [shadows, lines] };
}
