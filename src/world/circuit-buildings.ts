import * as THREE from 'three';
import { boxes, type BoxPlacement } from './coast/ribbon.ts';
import { seededRandom } from './random.ts';
import { surfaceMaps } from './surfaces.ts';
import { towerFacadeStyle, type TowerBox } from './skyline.ts';

const CIRCUIT_BUILDING = {
  fronts: [
    { podium: 4.6, upper: [0.90, 0.83], bay: 4.25, pier: 0.58, glass: 0.60, brick: false },
    { podium: 5.2, upper: [0.94, 0.91], bay: 5.9, pier: 0.37, glass: 0.85, brick: false },
    { podium: 4.1, upper: [0.82, 0.88], bay: 3.95, pier: 0.74, glass: 0.35, brick: true },
    { podium: 4.8, upper: [0.88, 0.78], bay: 5.1, pier: 0.47, glass: 0.68, brick: false },
  ],
  level: 3.35, rail: 0.06, fascia: 0.17, shelf: 0.72, railHeight: 1, post: 0.045,
  frontInset: 0.56,
  minBays: 3,
  roofUnitLeftChance: 0.5,
  lobbyDepth: 2.6,
  sill: 0.48,
  lintel: 0.65,
  slab: 0.31,
  corner: 1.02,
  glassInset: 0.24,
  glassDepth: 0.09,
  mullion: 0.19,
  metalDepth: 0.25,
  pillarDepth: 0.68,
  roomDepthSkin: 0.19,
  roomWall: 0.27,
  closedShare: 0.24,
  canopyDepth: 0.5,
  canopyWidth: 4.5,
  roofLip: 0.27,
  roofWall: 0.38,
  roofUnitHeight: [1.1, 1.7, 1.3, 2.05],
  roofUnitSize: [0.26, 0.32],
  roofUnitOffset: 0.18,
  lightBoxHeight: 0.21,
  lightBoxDepth: 0.33,
  lightBoxInset: 0.72,
  lightBoxWidth: 0.54,
  roughness: { concrete: 0.91, brick: 0.95, metal: 0.56, glass: 0.25, room: 0.9 },
  colours: { concrete: 0xa39b91, brick: 0x968478, metal: 0x555c64, glass: 0x697d90, room: 0x857d72, litRoom: 0xcbbeab, lamp: 0xf9ddad },
  glassOpacity: 0.32,
  roomEmission: 0.53,
  lampEmission: 2.2,
  surfaceTile: 2.2,
  seedScale: 0x7fffffff,
  bayCentreShift: 0.5,
} as const;

type BuildingMaterial = 'concrete' | 'brick' | 'metal' | 'glass' | 'room' | 'litRoom' | 'lamp';
type BuildingPieces = Record<BuildingMaterial, BoxPlacement[]>;

export interface CircuitBuildings {
  readonly upper: TowerBox[];
  readonly pieces: BuildingPieces;
}

export function planCircuitBuildings(blocks: readonly TowerBox[]): CircuitBuildings {
  const upper: TowerBox[] = [];
  const pieces: BuildingPieces = { concrete: [], brick: [], metal: [], glass: [], room: [], litRoom: [], lamp: [] };
  const c = CIRCUIT_BUILDING;
  for (const block of blocks) {
    const { x, z, yaw, width, depth, height } = block;
    const random = seededRandom(Math.floor(block.seed * c.seedScale));
    const style = towerFacadeStyle(x, z);
    const design = c.fronts[style] ?? c.fronts[0];
    const wall = design.brick ? 'brick' : 'concrete';
    const front = depth / 2 - c.frontInset;
    const back = -depth / 2;
    const backOfRooms = front - c.lobbyDepth;
    const roof = design.podium;
    const cosine = Math.cos(yaw), sine = Math.sin(yaw);
    const place = (material: BuildingMaterial, across: number, y: number, forward: number, size: BoxPlacement['size']): void => {
      pieces[material].push({ x: x + across * cosine + forward * sine, y, z: z - across * sine + forward * cosine, yaw, size });
    };

    upper.push({
      ...block, base: roof, height: height - roof, width: width * design.upper[0], depth: depth * design.upper[1],
      facadeForm: style, punched: design.brick || style === 0,
    });

    const head = roof - c.lintel;
    const wallHeight = head - c.slab;
    const wallMiddle = (head + c.slab) / 2;
    const roomMiddle = (backOfRooms + front) / 2;
    const pierPosition = front - c.pillarDepth / 2;
    const dividerDepth = c.lobbyDepth - c.pillarDepth;
    place(wall, 0, roof / 2, (back + backOfRooms) / 2, [width, roof, backOfRooms - back]);
    place(wall, 0, roof - c.lintel / 2, roomMiddle, [width, c.lintel, c.lobbyDepth]);
    place(wall, 0, c.slab / 2, roomMiddle, [width, c.slab, c.lobbyDepth]);

    const span = width - c.corner * 2;
    const bayCount = Math.max(c.minBays, Math.round(span / design.bay));
    const pitch = span / bayCount;
    const middle = Math.floor(bayCount / 2);
    const bayCentre = (bay: number) => -span / 2 + pitch * (bay + c.bayCentreShift);
    const pier = design.pier;
    const opening = pitch - pier;
    const cornerWidth = c.corner + pier / 2;
    for (const side of [-1, 1]) {
      place(wall, side * (width - cornerWidth) / 2, wallMiddle, roomMiddle, [cornerWidth, wallHeight, c.lobbyDepth]);
    }
    for (let edge = 1; edge < bayCount; edge++) {
      const across = -span / 2 + pitch * edge;
      place(wall, across, wallMiddle, pierPosition, [pier, wallHeight, c.pillarDepth]);
      place(wall, across, wallMiddle, backOfRooms + dividerDepth / 2, [c.roomWall, wallHeight, dividerDepth]);
    }
    for (let bay = 0; bay < bayCount; bay++) {
      const across = bayCentre(bay);
      const entry = bay === middle;
      const open = entry || random() < design.glass;
      const lit = entry || random() > c.closedShare;
      if (!open) {
        place(wall, across, wallMiddle, pierPosition, [opening, wallHeight, c.pillarDepth]);
        continue;
      }
      const sill = entry ? c.slab : c.sill;
      const paneHeight = head - sill;
      const paneY = sill + paneHeight / 2;
      if (sill > c.slab) place(wall, across, (sill + c.slab) / 2, pierPosition, [opening, sill - c.slab, c.pillarDepth]);
      place('glass', across, paneY, front - c.glassInset, [opening, paneHeight, c.glassDepth]);
      place('metal', across, paneY, front - c.glassInset, [c.mullion, paneHeight, c.metalDepth]);
      place(lit ? 'litRoom' : 'room', across, wallMiddle, backOfRooms + c.roomDepthSkin / 2, [opening, wallHeight, c.roomDepthSkin]);
      if (lit) place('lamp', across, head - c.lightBoxHeight, front - c.lightBoxInset,
        [opening * c.lightBoxWidth, c.lightBoxHeight, c.lightBoxDepth]);
    }
    if (style !== 2) place('metal', bayCentre(middle), head + c.slab / 2, front + c.canopyDepth / 2,
      [c.canopyWidth, c.slab, c.canopyDepth]);

    const upperWidth = width * design.upper[0];
    const upperDepth = depth * design.upper[1];
    const ledge = Math.min(c.shelf, (depth - upperDepth) / 2);
    for (let level = roof + c.level; level < height - c.railHeight; level += c.level) {
      const edge = upperDepth / 2 + ledge;
      const balcony = style === 0 || style === 2;
      place('metal', 0, level, upperDepth / 2 + ledge / 2, [upperWidth, c.fascia, ledge]);
      if (balcony) {
        place('metal', 0, level + c.railHeight, edge - c.rail, [upperWidth, c.rail, c.rail]);
        for (let i = 0; i < bayCount; i++) {
          const centre = (i + c.bayCentreShift) * upperWidth / bayCount - upperWidth / 2;
          place('glass', centre, level + c.railHeight / 2, edge - c.rail, [upperWidth / bayCount - c.post, c.railHeight, c.post]);
          place('metal', centre, level + c.railHeight / 2, edge - c.rail, [c.post, c.railHeight, c.rail]);
        }
      }
    }
    const unitHeight = c.roofUnitHeight[style] ?? c.roofUnitHeight[0];
    place(wall, upperWidth * c.roofUnitOffset * (random() < c.roofUnitLeftChance ? -1 : 1), height + unitHeight / 2, -upperDepth * c.roofUnitOffset,
      [upperWidth * c.roofUnitSize[0], unitHeight, upperDepth * c.roofUnitSize[1]]);
    for (const side of [-1, 1]) {
      place(wall, 0, height + c.roofLip / 2, side * (upperDepth - c.roofWall) / 2, [upperWidth, c.roofLip, c.roofWall]);
      place(wall, side * (upperWidth - c.roofWall) / 2, height + c.roofLip / 2, 0, [c.roofWall, c.roofLip, upperDepth - c.roofWall * 2]);
    }
  }
  return { upper, pieces };
}

export function buildCircuitBuildings(plan: CircuitBuildings): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const c = CIRCUIT_BUILDING;
  const group = new THREE.Group();
  group.name = 'Night Circuit building fronts';
  const materials: Record<BuildingMaterial, THREE.MeshStandardMaterial> = {
    concrete: new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', c.surfaceTile), color: c.colours.concrete, roughness: c.roughness.concrete }),
    brick: new THREE.MeshStandardMaterial({ ...surfaceMaps('brick', c.surfaceTile), color: c.colours.brick, roughness: c.roughness.brick }),
    metal: new THREE.MeshStandardMaterial({ color: c.colours.metal, roughness: c.roughness.metal, metalness: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ color: c.colours.glass, roughness: c.roughness.glass, transparent: true, opacity: c.glassOpacity, depthWrite: false }),
    room: new THREE.MeshStandardMaterial({ color: c.colours.room, roughness: c.roughness.room }),
    litRoom: new THREE.MeshStandardMaterial({ color: c.colours.room, emissive: c.colours.litRoom, emissiveIntensity: c.roomEmission, roughness: c.roughness.room }),
    lamp: new THREE.MeshStandardMaterial({ color: c.colours.lamp, emissive: c.colours.lamp, emissiveIntensity: c.lampEmission }),
  };
  const overlays: THREE.Object3D[] = [];
  for (const kind of Object.keys(materials) as BuildingMaterial[]) {
    const part = boxes(plan.pieces[kind], materials[kind]);
    part.name = kind;
    part.receiveShadow = kind !== 'glass' && kind !== 'lamp';
    part.castShadow = kind === 'concrete' || kind === 'brick' || kind === 'metal';
    if (kind === 'glass' || kind === 'lamp') overlays.push(part);
    group.add(part);
  }
  return { group, overlays };
}
