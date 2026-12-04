import * as THREE from 'three';
import { nearestRoad, roadSample } from '../../../sim/world/roads.ts';
import type { Block, BlockKind, World } from '../../../sim/world/world.ts';
import { seededRandom } from '../random.ts';
import { buildSkyline, stack, type SkylinePlan } from '../skyline.ts';
import { surfaceMaps } from '../surfaces.ts';
import { balconyProps, windowRoom } from './town-rooms.ts';
import { coastalHome, coastalRoof, entrance, porch, roofGeometry, type AddPart, type ArchitecturePart as Piece, type MaterialKey } from './town-architecture.ts';

const BUILDINGS = {
  studioHeight: 3.25,
  podium: 14,
  broadReach: 180,
  refreshMetres: 19,
  bayWidth: 5.2,
  maxBays: 10,
  maxFloors: 5,
  windowShare: 0.65,
  balconyDepth: 1.65,
  railHeight: 1.04,
  recessDepth: 0.19,
  warehouseRoof: 2.5,
  warehouseBays: 5,
  maxDetailedBlocks: 24,
  maxWindowBlocks: 8,
  windowReach: 68,
  claddingMetres: 2.45,
  walls: { house: [0xb4a38e, 0x9aa9a1, 0xd0bd9e], shop: [0x9c7866, 0xb2aa94, 0x849a91], office: [0x73797b, 0x9d9284, 0x8d9497], tower: [0x8c8d83, 0x757e85, 0x837770], warehouse: [0x738086, 0x9e8e73, 0x866e63], garage: [0x867e70] },
  trim: [0xaaaba2, 0x363b3e, 0x696760],
  hoods: [0x424f46, 0x653d32, 0x364957],
  windowDark: 0x28353c,
  litWindow: [0xead5a3, 0xb8c6ca, 0xd4bb99],
  asphalt: 0x414147,
  roof: 0x555c5c,
} as const;

interface BuildingDetail {
  readonly centreX: number; readonly centreZ: number; readonly radius: number;
  readonly pieces: readonly Piece[];
  readonly near: readonly Piece[];
}
type Pieces = Record<MaterialKey, Piece[]>;
const empty = (): Pieces => ({ wall: [], metal: [], glass: [], lit: [], roof: [], 'hip-roof': [], 'shed-roof': [], window: [], paving: [] });

const palette = (kind: BlockKind, tone: number): number => {
  const colours = BUILDINGS.walls[kind];
  return colours[Math.min(colours.length - 1, Math.floor(tone * colours.length))] ?? colours[0];
};

function facingRoad(world: World, x: number, z: number): number {
  const hit = nearestRoad(world.index, x, z, BUILDINGS.broadReach);
  if (!hit) return 0;
  const target = roadSample(hit.road, hit.index);
  const dx = target.x - x, dz = target.z - z;
  return Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) * Math.PI / 2 : (dz < 0 ? Math.PI : 0);
}

function facade(
  out: Piece[], near: Piece[], block: Block, x: number, z: number, yaw: number, appliedHeight: number,
  span: number, depth: number, front: boolean, tone: number,
): void {
  const sine = Math.sin(yaw), cosine = Math.cos(yaw);
  const facadeParts = (parts: Piece[]): AddPart => (kind, u, y, outset, size, tint) => {
    const v = depth / 2 + outset;
    parts.push({ kind, x: x + u * cosine + v * sine, y, z: z - u * sine + v * cosine, yaw, size, tint });
  };
  const add = facadeParts(out), addNear = facadeParts(near);
  const [stone, rail, fascia] = BUILDINGS.trim;
  const hood = BUILDINGS.hoods[Math.floor(tone * BUILDINGS.hoods.length)] ?? BUILDINGS.hoods[0];
  const lit = (): number => BUILDINGS.litWindow[Math.floor(tone * BUILDINGS.litWindow.length)] ?? BUILDINGS.litWindow[0];
  const { kind } = block;
  const home = kind === 'house' ? coastalHome(tone) : null;
  add('wall', 0, appliedHeight - 0.12, 0.11, [span + 0.3, 0.32, 0.38], stone);
  add('wall', 0, 0.32, 0.09, [span, 0.64, 0.24], fascia);
  if (kind === 'garage') {
    if (front) {
      const sides = span * 0.36;
      add('wall', 0, 4.74, 0.45, [span, 0.5, 0.9], stone);
      for (const side of [-1, 1]) add('metal', side * sides, 2.19, 0.32, [0.44, 4.38, 0.54], rail);
      for (let row = 1; row <= 8; row++) add('metal', 0, row * 0.48, 0.1, [span * 0.52, 0.055, 0.1], fascia);
    }
    return;
  }
  if (kind === 'warehouse') {
    const bays = front ? Math.min(BUILDINGS.warehouseBays, Math.max(2, Math.round(span / 8))) : 0;
    add('metal', 0, appliedHeight * 0.61, 0.09, [span, 0.24, 0.23], fascia);
    for (let i = 0; i < bays; i++) {
      const gap = span / (bays + 1), u = -span / 2 + (i + 1) * gap, wide = gap * 0.74;
      add('metal', u, 2.2, 0.13, [wide, 4.2, 0.2], rail);
      add('wall', u, 0.2, 0.85, [wide + 0.72, 0.4, 1.7], stone);
      for (let band = 1; band <= 5; band++) add('metal', u, band * 0.65, 0.26, [wide, 0.07, 0.08], fascia);
      add('metal', u, 4.5, 0.8, [wide + 0.5, 0.16, 1.6], rail);
      add(i % 2 === 0 ? 'lit' : 'glass', u, appliedHeight * 0.73, 0.14, [wide, 0.9, 0.12], i % 2 === 0 ? lit() : BUILDINGS.windowDark);
    }
    return;
  }
  if (!front && (kind === 'shop' || kind === 'house')) {
    add('glass', 0, appliedHeight * 0.53, 0.05, [span * 0.18, 1.18, 0.08], BUILDINGS.windowDark);
    return;
  }
  const bays = Math.max(2, Math.min(BUILDINGS.maxBays, Math.round(span / BUILDINGS.bayWidth)));
  const floors = Math.max(1, Math.min(BUILDINGS.maxFloors, Math.floor(appliedHeight / BUILDINGS.studioHeight)));
  const bay = span / bays;
  const floorHeight = appliedHeight / floors;
  for (let floor = 0; floor < floors; floor++) {
    const base = floor * floorHeight;
    const retail = front && floor === 0 && (kind === 'shop' || kind === 'tower');
    if (retail) add('metal', 0, floorHeight * 0.89, 0.68, [span * 0.94, 0.18, 1.4], hood);
    if (front) add('wall', 0, base + 0.36, BUILDINGS.recessDepth, [span, 0.17, 0.39], stone);
    for (let column = 0; column < bays; column++) {
      const u = -span / 2 + bay * (column + 0.5);
      const w = bay * (retail ? 0.86 : BUILDINGS.windowShare);
      const h = floorHeight * (retail ? 0.7 : 0.51);
      const y = base + floorHeight * 0.5;
      const doorway = front && floor === 0 && column === Math.floor(bays / 2) && (home !== null || retail || kind === 'office');
      if (doorway) {
        entrance(add, u, base, home ? 1.1 : Math.min(w * 0.7, 2.3), home?.door ?? hood, home?.trim ?? stone, !home);
        continue;
      }
      const warm = (column + floor * 5 + Math.floor(tone * 9)) % 5 === 0 || retail;
      add(warm ? 'lit' : 'glass', u, y, 0.065, [w, h, 0.08], warm ? lit() : BUILDINGS.windowDark);
      add('wall', u, y - h / 2, 0.22, [w + 0.26, 0.16, 0.47], stone);
      if (front && (retail || kind !== 'office')) {
        add('metal', u, y, 0.15, [0.084, h, 0.12], rail);
        add('wall', u, y + h / 2, 0.15, [w + 0.26, 0.13, 0.34], fascia);
      }
      if (front && home?.shutters && !retail && w > 1.65) for (const side of [-1, 1]) {
        const shutter = u + side * (w / 2 + 0.24);
        add('metal', shutter, y, 0.13, [0.42, h, 0.103], home.door);
        for (let slat = -2; slat <= 2; slat++) add('metal', shutter, y + slat * h * 0.16, 0.196, [0.34, 0.067, 0.042], home.trim);
      }
      const variant = Math.floor(tone * 100) + column * 3 + floor;
      if (front && floor === 0 && w > 1.5 && ((home && column % 2 === 0) || (retail && column % 3 !== 1))) {
        windowRoom(addNear, { x: u, y, width: w, height: h, retail, variant });
      }
      const balcony = front && floor > 0 && (kind === 'house' || kind === 'shop' || (kind === 'tower' && floor <= 2))
        && (column + Math.floor(tone * 7)) % 3 !== 0;
      if (balcony) {
        const d = BUILDINGS.balconyDepth;
        const deck = y - h / 2 - 0.13;
        add('wall', u, deck, d / 2, [w + 0.55, 0.23, d], stone);
        add('metal', u, deck + BUILDINGS.railHeight, d, [w + 0.42, 0.09, 0.11], rail);
        for (const railU of [-0.48, -0.24, 0, 0.24, 0.48]) add('metal', u + railU * w, deck + BUILDINGS.railHeight / 2, d, [0.085, BUILDINGS.railHeight, 0.087], rail);
        for (const side of [-1, 1]) {
          add('metal', u + side * (w / 2 + 0.1), deck + BUILDINGS.railHeight, d / 2, [0.105, 0.09, d], rail);
          add('metal', u + side * (w / 2 + 0.1), deck + BUILDINGS.railHeight * 0.55, d / 2, [0.086, 0.78, 0.078], rail);
        }
        if (variant % 3 !== 0) balconyProps(addNear, u, deck, w, d, variant);
      }
    }
  }
  if (front && home) porch(add, home, span, floorHeight, bay);
}

export function buildTownBuildings(world: World): { group: THREE.Group; update(x: number, z: number, reach: number, daylight: number): void } {
  const group = new THREE.Group(), shell = empty(), detail: BuildingDetail[] = [];
  const plan: SkylinePlan = { boxes: [], streetBlocks: [], spires: [], billboards: [] };
  const random = seededRandom(world.map.seed + 7);
  for (const block of world.blocks) {
    const { kind, tone, minX, maxX, minZ, maxZ } = block;
    const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2, w = maxX - minX, d = maxZ - minZ;
    const high = kind === 'tower' || kind === 'office';
    const height = high ? Math.min(BUILDINGS.podium, block.height) : block.height;
    const home = kind === 'house' ? coastalHome(tone) : null;
    const tint = home?.walls ?? palette(kind, tone);
    const face = facingRoad(world, x, z);
    shell.wall.push({ kind: 'wall', x, y: height / 2, z, yaw: 0, size: [w, height, d], tint });
    if (high && block.height > height) {
      const upper = stack(random, x, z, 0, block.height - height, w * 0.95, d * 0.95);
      plan.boxes.push(...upper.map((box) => ({ ...box, base: box.base + height })));
      const width = Math.min(w * 0.22, 9), depth = Math.min(d * 0.3, 10);
      shell.metal.push({ kind: 'metal', x: x + w * 0.29, y: height + 1.3, z, yaw: 0, size: [width, 2.6, depth], tint: BUILDINGS.roof });
    }
    if (home) {
      const parts: Piece[] = [];
      coastalRoof(parts, home, x, z, height, face, w, d);
      for (const part of parts) shell[part.kind].push(part);
    } else if (kind === 'warehouse' && tone > 0.44) shell.roof.push({ kind: 'roof', x, y: height - 0.08, z, yaw: w > d ? Math.PI / 2 : 0, size: [Math.min(w, d) + 0.55, BUILDINGS.warehouseRoof, Math.max(w, d) + 0.55], tint: BUILDINGS.roof });
    else shell.metal.push({ kind: 'metal', x, y: height - 0.02, z, yaw: 0, size: [w + 0.3, 0.22, d + 0.3], tint: BUILDINGS.roof });
    if (kind === 'warehouse' || kind === 'shop') {
      const side = Math.abs(Math.sin(face)) > 0.5 ? w : d;
      shell.paving.push({ kind: 'paving', x: x + Math.sin(face) * (side / 2), y: 0.027, z: z + Math.cos(face) * (side / 2), yaw: face, size: [Math.abs(Math.sin(face)) > 0.5 ? d : w, 0.055, 4.8], tint: BUILDINGS.asphalt });
    }
    const pieces: Piece[] = [], near: Piece[] = [];
    for (let quarter = 0; quarter < 4; quarter++) {
      const yaw = face + quarter * Math.PI / 2;
      const side = Math.abs(Math.sin(yaw)) > 0.5;
      facade(pieces, near, block, x, z, yaw, height, side ? d : w, side ? w : d, quarter === 0, tone);
    }
    detail.push({ centreX: x, centreZ: z, radius: Math.hypot(w, d) / 2, pieces, near });
  }
  const skyline = plan.boxes.length > 0 ? buildSkyline(plan) : null;
  if (skyline) group.add(skyline);
  const lit = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xc8ab82, emissiveIntensity: 0.18, roughness: 0.26, metalness: 0.13 });
  const roofing = new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), roughness: 0.88 });
  const mats: Record<MaterialKey, THREE.Material> = {
    wall: new THREE.MeshStandardMaterial({ ...surfaceMaps('facade', 1, 1), roughness: 0.94 }),
    metal: new THREE.MeshStandardMaterial({ roughness: 0.58, metalness: 0.44 }),
    glass: new THREE.MeshStandardMaterial({ roughness: 0.2, metalness: 0.45 }),
    lit,
    roof: roofing, 'hip-roof': roofing, 'shed-roof': roofing,
    window: new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.21, depthWrite: false, roughness: 0.22, metalness: 0.35 }),
    paving: new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), roughness: 0.9 }),
  };
  mats.wall.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
#ifdef USE_INSTANCING
  vec3 span = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vec2 courses = (abs(normal.x) > 0.5 ? span.zy : (abs(normal.y) > 0.5 ? span.xz : span.xy)) / ${BUILDINGS.claddingMetres};
  #ifdef USE_MAP
    vMapUv *= courses;
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv *= courses;
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv *= courses;
  #endif
#endif`);
  };
  const box = new THREE.BoxGeometry();
  const roofs = { roof: roofGeometry('roof'), 'hip-roof': roofGeometry('hip-roof'), 'shed-roof': roofGeometry('shed-roof') };
  const mat = new THREE.Matrix4(), point = new THREE.Vector3(), scale = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), tint = new THREE.Color();
  const make = (kind: MaterialKey, count: number, distant: boolean): THREE.InstancedMesh => {
    const geometry = kind === 'roof' || kind === 'hip-roof' || kind === 'shed-roof' ? roofs[kind] : box;
    const mesh = new THREE.InstancedMesh(geometry, mats[kind], count);
    mesh.name = `Town ${distant ? 'shell' : 'detail'} ${kind}`;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.castShadow = distant && (kind === 'wall' || geometry !== box);
    if (!distant) mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  };
  const set = (mesh: THREE.InstancedMesh, index: number, piece: Piece): void => {
    mesh.setMatrixAt(index, mat.compose(point.set(piece.x, piece.y, piece.z), turn.setFromAxisAngle(up, piece.yaw), scale.set(...piece.size)));
    mesh.setColorAt(index, tint.setHex(piece.tint));
  };
  const keys = Object.keys(shell) as MaterialKey[];
  const batches = new Map<MaterialKey, THREE.InstancedMesh>();
  for (const key of keys) {
    const pieces = shell[key];
    if (pieces.length > 0) {
      const mesh = make(key, pieces.length, true);
      pieces.forEach((piece, index) => set(mesh, index, piece));
    }
    const counts = detail.map((building) => building.pieces.filter((piece) => piece.kind === key).length).sort((a, b) => b - a);
    const roomCounts = detail.map((building) => building.near.filter((piece) => piece.kind === key).length).sort((a, b) => b - a);
    const capacity = counts.slice(0, BUILDINGS.maxDetailedBlocks).reduce((sum, count) => sum + count, 0)
      + roomCounts.slice(0, BUILDINGS.maxWindowBlocks).reduce((sum, count) => sum + count, 0);
    if (capacity > 0) batches.set(key, make(key, capacity, false));
  }
  const skylineFacade = skyline?.getObjectByName('Skyline facades');
  const towerMaterial = skylineFacade instanceof THREE.InstancedMesh && skylineFacade.material instanceof THREE.ShaderMaterial ? skylineFacade.material : null;
  let lastX = Infinity, lastZ = Infinity, lastReach = -1;
  const close: { building: BuildingDetail; distance: number }[] = [];
  return {
    group,
    update(x, z, reach, daylight) {
      lit.emissiveIntensity = (1 - daylight) * 0.44;
      if (towerMaterial) {
        const day = towerMaterial.uniforms.uDaylight;
        if (day) day.value = daylight;
      }
      if (reach === lastReach && (x - lastX) ** 2 + (z - lastZ) ** 2 < BUILDINGS.refreshMetres ** 2) return;
      lastX = x; lastZ = z; lastReach = reach;
      close.length = 0;
      for (const building of detail) {
        const distance = Math.hypot(building.centreX - x, building.centreZ - z) - building.radius;
        if (distance < reach) close.push({ building, distance });
      }
      close.sort((a, b) => a.distance - b.distance);
      for (const mesh of batches.values()) mesh.count = 0;
      const upload = (parts: readonly Piece[]): void => {
        for (const piece of parts) {
          const mesh = batches.get(piece.kind);
          if (mesh) set(mesh, mesh.count++, piece);
        }
      };
      let windows = 0;
      for (const { building, distance } of close.slice(0, BUILDINGS.maxDetailedBlocks)) {
        upload(building.pieces);
        if (windows < BUILDINGS.maxWindowBlocks && building.near.length && distance < Math.min(BUILDINGS.windowReach, reach * 0.82)) {
          upload(building.near);
          windows++;
        }
      }
      for (const mesh of batches.values()) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.clearUpdateRanges();
          mesh.instanceColor.addUpdateRange(0, mesh.count * 3);
          mesh.instanceColor.needsUpdate = true;
        }
      }
    },
  };
}
