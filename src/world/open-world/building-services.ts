import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { onAnyRoad, ROADS } from '../../../sim/world/roads.ts';
import { TOWN } from '../../../sim/world/town.ts';
import { blocksNear, groundHeight, sandStartAt, type Block, type World } from '../../../sim/world/world.ts';
import { CHASE_VIEW, metresPerPixel, NATIVE_HEIGHT_PIXELS } from '../../render/pixel-footprint.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { between, seededRandom } from '../random.ts';
import { moundSurfaceHeight } from './lush-grass.ts';
import { garageApronDistance } from './town-curbs.ts';

export const SERVICE_PARTS = { pipe: 0, pipeBase: 1, pipeHead: 2, meters: 3, gas: 4, condenser: 5 } as const;
export type ServicePart = (typeof SERVICE_PARTS)[keyof typeof SERVICE_PARTS];

export const BUILDING_SERVICES = {
  url: 'models/scenery/building-services.glb',
  shadowUrl: 'models/scenery/building-services-shadow.png',
  seed: 0x5e7,
  parts: 6,
  groundY: -0.03,
  baseTop: 0.45,
  headDrop: 0.3,
  roofInset: 0.06,
  cornerInset: 0.32,
  spoutSpacing: [16, 24],
  probe: 0.7,
  walkClearance: TOWN.curbWidth + TOWN.sidewalkWidth + 0.5,
  drivewayMargin: 1.2,
  sandMargin: 4,
  meterInset: 2.2,
  gasGap: [1.3, 2.2],
  gasShare: 0.6,
  condensers: [1, 3],
  condenserGap: 2.6,
  condenserReach: 0.42,
  condenserEdgeInset: 1.2,
  condenserMinFace: 3,
  condenserTries: 4,
  meterTries: 6,
  gasEdgeMargin: 0.5,
  gasSideOdds: 0.5,
  meterMinFace: 1,
  minStretch: 1,
  footprints: { 0: 0, 1: 0.45, 2: 0, 3: 0.55, 4: 0.3, 5: 0.75 },
  spoutKinds: ['warehouse', 'shop', 'cafe'],
  meterKinds: ['warehouse', 'shop', 'cafe', 'office', 'tower'],
  condenserKinds: ['shop', 'cafe', 'office'],
  spoutTints: [0xf4f1e8, 0xa08c74, 0xd2d2cc, 0xe8dcc4],
  shadowParts: [1, 4, 5],
  shadowSpan: 2.4,
  shadowOpacity: 0.62,
  shadowLift: 0.012,
  chunkMetres: 100,
  showRadius: 220,
  spoutWidth: 0.075,
  spoutParts: [0, 1, 2],
} as const;

export const spoutShowRadius = (heightPixels: number = NATIVE_HEIGHT_PIXELS): number =>
  BUILDING_SERVICES.spoutWidth / metresPerPixel(1, CHASE_VIEW.widestFovDegrees, heightPixels);

const isSpoutPart = (part: ServicePart): boolean => BUILDING_SERVICES.spoutParts.some((spout) => spout === part);

export interface ServiceItem {
  readonly part: ServicePart;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly stretch: number;
  readonly tint: number;
}

interface Face {
  readonly ax: number;
  readonly az: number;
  readonly tx: number;
  readonly tz: number;
  readonly nx: number;
  readonly nz: number;
  readonly length: number;
  readonly corners: boolean;
}

export function serviceGroundOpen(world: World, x: number, z: number): boolean {
  if (onAnyRoad(world.index, x, z, BUILDING_SERVICES.walkClearance - ROADS.kerbWidth)) return false;
  if (z > sandStartAt(world, x) - BUILDING_SERVICES.sandMargin) return false;
  if (groundHeight(world, x, z) !== 0) return false;
  if (world.mounds.some((mound) => moundSurfaceHeight(mound, x, z) > 0)) return false;
  if (world.garages.some((garage) => garageApronDistance(garage, x, z) < BUILDING_SERVICES.drivewayMargin)) return false;
  return !blocksNear(world, x, z).some((index) => {
    const block = world.blocks[index];
    return !!block && x > block.minX && x < block.maxX && z > block.minZ && z < block.maxZ;
  });
}

function faces(block: Block): Face[] {
  const w = block.maxX - block.minX, d = block.maxZ - block.minZ;
  return [
    { ax: block.minX, az: block.minZ, tx: 1, tz: 0, nx: 0, nz: -1, length: w, corners: true },
    { ax: block.maxX, az: block.maxZ, tx: -1, tz: 0, nx: 0, nz: 1, length: w, corners: true },
    { ax: block.minX, az: block.maxZ, tx: 0, tz: -1, nx: -1, nz: 0, length: d, corners: false },
    { ax: block.maxX, az: block.minZ, tx: 0, tz: 1, nx: 1, nz: 0, length: d, corners: false },
  ];
}

function onFace(face: Face, s: number, out = 0): { x: number; z: number } {
  return { x: face.ax + face.tx * s + face.nx * out, z: face.az + face.tz * s + face.nz * out };
}

const yawOf = (face: Face): number => Math.atan2(face.nx, face.nz);

function kindIn(block: Block, kinds: readonly string[]): boolean {
  return kinds.includes(block.kind);
}

export function planBuildingServices(world: World): ServiceItem[] {
  const random = seededRandom(world.map.seed ^ BUILDING_SERVICES.seed);
  const items: ServiceItem[] = [];
  const { groundY, probe } = BUILDING_SERVICES;
  for (const block of world.blocks) {
    if (block.streetBuilding || block.openingLot) continue;
    const taken: { x: number; z: number; r: number }[] = [];
    const free = (x: number, z: number, r: number): boolean => taken.every((spot) => Math.hypot(spot.x - x, spot.z - z) > spot.r + r);
    const place = (face: Face, s: number, part: ServicePart, y: number, stretch = 1, tint = 0xffffff): void => {
      const at = onFace(face, s);
      items.push({ part, y, stretch, tint, x: at.x, z: at.z, yaw: yawOf(face) });
      const radius = BUILDING_SERVICES.footprints[part];
      if (radius > 0) taken.push({ ...onFace(face, s, radius), r: radius });
    };
    const open = (face: Face, s: number): boolean => {
      const at = onFace(face, s, probe);
      return serviceGroundOpen(world, at.x, at.z);
    };
    const sides = faces(block);
    if (kindIn(block, BUILDING_SERVICES.spoutKinds)) {
      const tint = BUILDING_SERVICES.spoutTints[Math.floor(random() * BUILDING_SERVICES.spoutTints.length)] ?? 0xffffff;
      const roof = block.height - BUILDING_SERVICES.roofInset;
      const bottom = groundY + BUILDING_SERVICES.baseTop;
      const stretch = roof - BUILDING_SERVICES.headDrop - bottom;
      if (stretch > BUILDING_SERVICES.minStretch) {
        for (const face of sides) {
          const spots: number[] = face.corners ? [BUILDING_SERVICES.cornerInset, face.length - BUILDING_SERVICES.cornerInset] : [];
          for (let s = between(random, ...BUILDING_SERVICES.spoutSpacing); s < face.length - BUILDING_SERVICES.spoutSpacing[0] / 2; s += between(random, ...BUILDING_SERVICES.spoutSpacing)) spots.push(s);
          for (const s of spots) {
            const at = onFace(face, s, BUILDING_SERVICES.footprints[1]);
            if (!open(face, s) || !free(at.x, at.z, BUILDING_SERVICES.footprints[1])) continue;
            place(face, s, SERVICE_PARTS.pipeBase, groundY, 1, tint);
            place(face, s, SERVICE_PARTS.pipe, bottom, stretch, tint);
            place(face, s, SERVICE_PARTS.pipeHead, roof, 1, tint);
          }
        }
      }
    }
    const usable = sides.filter((face) => face.length > BUILDING_SERVICES.meterInset * 2 + BUILDING_SERVICES.meterMinFace);
    for (let attempt = 0; kindIn(block, BUILDING_SERVICES.meterKinds) && usable.length && attempt < BUILDING_SERVICES.meterTries; attempt++) {
      const face = usable[Math.floor(random() * usable.length)];
      const s = face ? between(random, BUILDING_SERVICES.meterInset, face.length - BUILDING_SERVICES.meterInset) : 0;
      const at = face ? onFace(face, s, BUILDING_SERVICES.footprints[3]) : null;
      if (face && at && open(face, s) && free(at.x, at.z, BUILDING_SERVICES.footprints[3])) {
        place(face, s, SERVICE_PARTS.meters, groundY);
        const gas = s + between(random, ...BUILDING_SERVICES.gasGap) * (random() < BUILDING_SERVICES.gasSideOdds ? -1 : 1);
        const gasAt = onFace(face, gas, BUILDING_SERVICES.footprints[4]);
        if (random() < BUILDING_SERVICES.gasShare && gas > BUILDING_SERVICES.gasEdgeMargin && gas < face.length - BUILDING_SERVICES.gasEdgeMargin && open(face, gas) && free(gasAt.x, gasAt.z, BUILDING_SERVICES.footprints[4])) {
          place(face, gas, SERVICE_PARTS.gas, groundY);
        }
        break;
      }
    }
    if (kindIn(block, BUILDING_SERVICES.condenserKinds)) {
      const wanted = Math.round(between(random, ...BUILDING_SERVICES.condensers));
      for (let attempt = 0, placed = 0; attempt < wanted * BUILDING_SERVICES.condenserTries && placed < wanted; attempt++) {
        const face = sides[Math.floor(random() * sides.length)];
        if (!face || face.length < BUILDING_SERVICES.condenserMinFace) continue;
        const s = between(random, BUILDING_SERVICES.condenserEdgeInset, face.length - BUILDING_SERVICES.condenserEdgeInset);
        const at = onFace(face, s, BUILDING_SERVICES.footprints[5] + BUILDING_SERVICES.condenserReach);
        if (!open(face, s) || !serviceGroundOpen(world, at.x, at.z) || !free(at.x, at.z, BUILDING_SERVICES.condenserGap / 2)) continue;
        place(face, s, SERVICE_PARTS.condenser, groundY);
        placed++;
      }
    }
  }
  return items;
}

export const spoutVisible = (spouts: readonly ServiceItem[], x: number, z: number, radius: number): boolean =>
  spouts.some((spout) => Math.hypot(spout.x - x, spout.z - z) < radius);

export function serviceMatrix(item: ServiceItem, target: THREE.Matrix4, lift = 0): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.yaw);
  return target.compose(new THREE.Vector3(item.x, item.y + lift, item.z), spin, new THREE.Vector3(1, item.stretch, 1));
}

export function serviceShadowGeometry(slot: number): THREE.BufferGeometry {
  const { shadowSpan, shadowParts } = BUILDING_SERVICES;
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5).scale(shadowSpan, 1, shadowSpan);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, (slot + uv.getX(i)) / shadowParts.length);
  return geometry;
}

function chunk(items: readonly ServiceItem[]): ServiceItem[][] {
  const cells = new Map<string, ServiceItem[]>();
  for (const item of items) {
    const key = `${Math.floor(item.x / BUILDING_SERVICES.chunkMetres)},${Math.floor(item.z / BUILDING_SERVICES.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), item]);
  }
  return [...cells.values()];
}

function placedGeometry(source: THREE.BufferGeometry, transform: THREE.Matrix4, tint: THREE.Color): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const attribute = source.getAttribute(name);
    if (attribute) geometry.setAttribute(name, attribute.clone());
  }
  const index = source.getIndex();
  if (index) geometry.setIndex(index.clone());
  geometry.applyMatrix4(transform);
  const count = geometry.getAttribute('position').count;
  const colours = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

export interface BuildingServices {
  readonly group: THREE.Group;
  readonly overlays: THREE.Object3D[];
  update(x: number, z: number): void;
}

export function buildBuildingServices(world: World): BuildingServices {
  const items = planBuildingServices(world);
  const group = new THREE.Group();
  group.name = 'Building services';
  const overlays: THREE.Object3D[] = [];
  const cells = chunk(items);
  const gated: { readonly mesh: THREE.Mesh; readonly radius: number; readonly spouts: readonly ServiceItem[] | null }[] = [];
  const white = new THREE.Color(1, 1, 1);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(BUILDING_SERVICES.shadowUrl), transparent: true,
    opacity: BUILDING_SERVICES.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  });
  const shadowShapes = BUILDING_SERVICES.shadowParts.map((_, slot) => serviceShadowGeometry(slot));
  for (const members of cells) {
    const pieces = members.flatMap((item) => {
      const slot = BUILDING_SERVICES.shadowParts.findIndex((part) => part === item.part);
      const shape = shadowShapes[slot];
      return shape ? [placedGeometry(shape, serviceMatrix(item, new THREE.Matrix4(), BUILDING_SERVICES.shadowLift), white)] : [];
    });
    const merged = pieces.length ? mergeGeometries(pieces) : null;
    if (!merged) continue;
    merged.computeBoundingSphere();
    const shadows = new THREE.Mesh(merged, shadowMaterial);
    shadows.layers.set(UNREFLECTED_LAYER);
    gated.push({ mesh: shadows, radius: BUILDING_SERVICES.showRadius, spouts: null });
    group.add(shadows);
    overlays.push(shadows);
  }
  void new GLTFLoader().loadAsync(BUILDING_SERVICES.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const parts = new Map<number, THREE.Mesh>();
    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /Service\d$/.test(part.parent.name) ? part.parent.name : part.name;
      parts.set(Number(/(\d+)$/.exec(owner)?.[1] ?? '-1'), part);
    });
    const first = parts.get(0);
    if (!first || !(first.material instanceof THREE.MeshStandardMaterial)) return;
    const material = first.material.clone();
    material.vertexColors = true;
    const tint = new THREE.Color(), placed = new THREE.Matrix4();
    for (const members of cells.flatMap((cell) => [cell.filter((item) => isSpoutPart(item.part)), cell.filter((item) => !isSpoutPart(item.part))])) {
      const pieces = members.flatMap((item) => {
        const part = parts.get(item.part);
        return part ? [placedGeometry(part.geometry, placed.multiplyMatrices(serviceMatrix(item, new THREE.Matrix4()), part.matrixWorld), tint.setHex(item.tint))] : [];
      });
      const merged = pieces.length ? mergeGeometries(pieces) : null;
      if (!merged) continue;
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const spout = members.some((item) => isSpoutPart(item.part));
      gated.push({ mesh, radius: spout ? Math.min(spoutShowRadius(), BUILDING_SERVICES.showRadius) : BUILDING_SERVICES.showRadius, spouts: spout ? members : null });
      group.add(mesh);
    }
  }).catch((error: unknown) => console.warn('Could not load building services.', error));
  return {
    group,
    overlays,
    update(x, z) {
      for (const { mesh, radius, spouts } of gated) {
        if (spouts) {
          mesh.visible = spoutVisible(spouts, x, z, radius);
          continue;
        }
        const sphere = mesh.geometry.boundingSphere;
        mesh.visible = !!sphere && Math.hypot(sphere.center.x - x, sphere.center.z - z) < radius + sphere.radius;
      }
    },
  };
}
