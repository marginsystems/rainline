import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { boxes, type BoxPlacement } from '../coast/ribbon.ts';
import { MASONRY_TILE, townMasonry } from './town-masonry.ts';
import { surfaceMaps } from '../surfaces.ts';
import { radialGlowTexture } from '../textures.ts';
import { roofGeometry } from './town-architecture.ts';
import { garageDesign, type GarageDesign } from './town-garage-design.ts';
import { businessSign } from './town-sign.ts';
import { garageWall, STREET_EDGE } from './town-curbs.ts';

const GARAGE = {
  opening: [8.3, 3.56],
  recess: 0.42,
  plinth: 0.36,
  sillRise: 0.026,
  sillDepth: 0.96,
  sillThickness: 0.13,
  jambWidth: 0.18,
  jambDepth: 0.26,
  sealHeight: 0.10,
  edgeRailHeight: 0.16,
  slats: 16,
  slatPitchOverlap: 0.023,
  slatDepth: 0.09,
  slatLip: 0.035,
  canopy: { metal: 0.18, width: 9.8, fascia: 0.28, end: 0.12, brace: 0.22 },
  signSize: [5.6, 0.91],
  signHeightAboveBay: 0.82,
  signZ: 0.11,
  signNightEmission: 0.14,
  claddingMetres: 4.6,
  roofTile: [4, 5],
  footingHeight: 0.41,
  footingDepth: 0.16,
  glass: {
    panel: [2.54, 1.43, 0.14], reveal: 0.17, face: 0.12, bandHeight: 2.55,
    sideRuns: [0.27, 0.58, 0.78], mullion: 0.09, sill: 0.13, sillProjection: 0.34,
    interior: 0x435452, blind: 0x697264, blindCoverage: 0.54, blindOffset: [0.18, 0.16],
  },
  fixtures: {
    service: [1.06, 2.24, 0.12],
    serviceRise: 1.17,
    handle: [0.19, 0.05, 0.10],
    handlePoint: [0.35, 1.03, 0.119],
    mains: [0.44, 0.63, 0.15],
    mainsY: 1.49,
    mainsZ: 0.06,
    placard: [0.25, 0.12, 0.04],
    placardY: 1.66,
    placardZ: 0.154,
    conduit: [0.08, 0.96, 0.13],
    conduitPoint: [0.62, 0.49, 0.06],
  },
  padColour: [0.14, 0.106, 0.058],
  padDayOpacity: 0.18,
  padNightOpacity: 0.78,
  padMetres: 14,
  padLift: 0.01,
  finish: {
    concrete: 0xa7a397,
    canopy: 0x646967,
    shutter: [0x555e60, 0x5b6466, 0x576063],
    lip: 0x474f50,
    metal: 0x363c3d,
    seal: 0x1e2020,
    service: 0x4b5351,
    placard: 0xc3bfaa,
    rust: 0x74655a,
  },
} as const;

type Batch = GarageDesign['cladding'] | 'concrete' | 'steel' | 'rubber' | 'glass' | 'structure';
type Part = BoxPlacement & { readonly tint: number };
type Parts = Record<Batch, Part[]>;
type GarageWall = ReturnType<typeof garageWall>;

function garageParts(design: GarageDesign, wall: GarageWall, index: number, parts: Parts): void {
  const [width, height] = GARAGE.opening;
  const { x, z, yaw, span, depth } = wall;
  const normalX = Math.sin(yaw), normalZ = Math.cos(yaw);
  const add = (batch: Batch, u: number, y: number, v: number, size: Part['size'], tint: number): void => {
    parts[batch].push({ x: x + u * normalZ + v * normalX, z: z - u * normalX + v * normalZ, y, yaw, size, tint });
  };
  const f = GARAGE.finish;
  const masonry = design.wall;
  const sillY = STREET_EDGE.apronY + GARAGE.sillRise;
  const head = sillY + height;
  const pier = (span - width) / 2;
  const shellHeight = design.height;
  const reveal = GARAGE.recess;
  const shutterZ = -reveal + GARAGE.slatDepth / 2;
  add(design.cladding, 0, shellHeight / 2, -(depth + reveal) / 2, [span, shellHeight, depth - reveal], masonry);
  add(design.cladding, 0, (shellHeight + head) / 2, -reveal / 2, [span, shellHeight - head, reveal], masonry);
  add('concrete', 0, sillY - GARAGE.sillThickness / 2, -reveal * 0.7, [width, GARAGE.sillThickness, GARAGE.sillDepth], f.concrete);
  const canopy = GARAGE.canopy;
  add('structure', 0, head + canopy.metal / 2, design.canopy / 2, [canopy.width, canopy.metal, design.canopy], design.trim);
  add('structure', 0, head - canopy.fascia / 2 + canopy.metal, design.canopy, [canopy.width, canopy.fascia, canopy.end], design.trim);
  add('structure', 0, GARAGE.footingHeight / 2, -depth, [span, GARAGE.footingHeight, GARAGE.footingDepth], f.concrete);
  for (const side of [-1, 1]) {
    const u = side * (width + pier) / 2;
    add(design.cladding, u, head / 2, -reveal / 2, [pier, head, reveal], masonry);
    add('concrete', u, GARAGE.plinth / 2, 0, [pier, GARAGE.plinth, GARAGE.jambWidth], f.concrete);
    add('steel', side * (width - GARAGE.jambWidth) / 2, sillY + height / 2, -reveal + GARAGE.jambDepth / 2, [GARAGE.jambWidth, height, GARAGE.jambDepth], f.metal);
    add('structure', side * (canopy.width / 2 - canopy.brace), head - canopy.brace / 2, design.canopy / 2, [canopy.brace, canopy.brace, design.canopy], f.metal);
    add('structure', side * span / 2, GARAGE.footingHeight / 2, -depth / 2, [GARAGE.footingDepth, GARAGE.footingHeight, depth], f.concrete);
  }
  const bottom = sillY + GARAGE.sealHeight;
  add('rubber', 0, (sillY + bottom) / 2, shutterZ, [width, GARAGE.sealHeight, GARAGE.slatDepth], f.seal);
  add('steel', 0, bottom + GARAGE.edgeRailHeight / 2, shutterZ, [width, GARAGE.edgeRailHeight, GARAGE.slatDepth + GARAGE.slatLip], f.metal);
  const first = bottom + GARAGE.edgeRailHeight;
  const pitch = (head - first) / GARAGE.slats;
  for (let row = 0; row < GARAGE.slats; row++) {
    const y = first + row * pitch;
    const tint = f.shutter[(row + index) % f.shutter.length] ?? f.shutter[0];
    add('steel', 0, y + pitch / 2, shutterZ, [width, pitch - GARAGE.slatPitchOverlap, GARAGE.slatDepth], tint);
    add('steel', 0, y + GARAGE.slatLip / 2, shutterZ + GARAGE.slatLip / 2, [width, GARAGE.slatLip, GARAGE.slatDepth], f.lip);
  }
  const service = (width + pier) / 2;
  const { service: door, serviceRise, handle, handlePoint, mains, mainsY, mainsZ, placard, placardY, placardZ, conduit, conduitPoint } = GARAGE.fixtures;
  add('steel', -service, serviceRise, 0.025, door, f.service);
  add('steel', -service + handlePoint[0], handlePoint[1], handlePoint[2], handle, f.placard);
  add('steel', -service, mainsY, mainsZ, mains, f.service);
  add('steel', -service, placardY, placardZ, placard, f.placard);
  add('steel', -service - conduitPoint[0], conduitPoint[1], conduitPoint[2], conduit, f.rust);

  const glass = GARAGE.glass;
  const [panelWidth, panelHeight, panelDepth] = glass.panel;
  const glazedWall = (u: number, v: number, yaw: number): void => {
    const front = Math.sin(yaw), side = Math.cos(yaw);
    const place = (batch: Batch, across: number, y: number, out: number, size: Part['size'], tint: number): void => {
      const localU = u + across * side + out * front, localV = v + out * side - across * front;
      parts[batch].push({
        x: x + localU * normalZ + localV * normalX, z: z - localU * normalX + localV * normalZ,
        y, yaw: wall.yaw + yaw, size, tint,
      });
    };
    place('steel', 0, glass.bandHeight, glass.face, glass.panel, design.trim);
    place('glass', 0, glass.bandHeight, glass.face + panelDepth / 2, [panelWidth - glass.reveal, panelHeight - glass.reveal, glass.mullion], glass.interior);
    place('glass', panelWidth * glass.blindOffset[0], glass.bandHeight + panelHeight * glass.blindOffset[1], glass.face + panelDepth, [panelWidth * glass.blindCoverage, panelHeight * glass.blindCoverage, glass.mullion], glass.blind);
    place('steel', 0, glass.bandHeight, glass.face + panelDepth, [glass.mullion, panelHeight, glass.mullion], design.trim);
    place('structure', 0, glass.bandHeight - panelHeight / 2, glass.face, [panelWidth + glass.reveal, glass.sill, glass.sillProjection], f.concrete);
  };
  glazedWall(service, 0, 0);
  for (const side of [-1, 1]) {
    for (const location of glass.sideRuns) glazedWall(side * span / 2, -depth * location, side * Math.PI / 2);
  }
}

export function buildGarages(world: World) {
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const parts: Parts = { facade: [], stucco: [], brick: [], concrete: [], steel: [], rubber: [], glass: [], structure: [] };
  const roofMaterials = new Map<string, THREE.MeshStandardMaterial>();
  const signs: ReturnType<typeof businessSign>[] = [];
  const padGeometry = new THREE.PlaneGeometry(GARAGE.padMetres, GARAGE.padMetres).rotateX(-Math.PI / 2);
  const padMaterial = new THREE.MeshBasicMaterial({ map: radialGlowTexture(), color: new THREE.Color().setRGB(...GARAGE.padColour), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const [index, garage] of world.garages.entries()) {
    const wall = garageWall(garage);
    const design = garageDesign(garage.id);
    garageParts(design, wall, index, parts);
    let roofing = roofMaterials.get(design.roofFinish);
    if (!roofing) {
      roofing = new THREE.MeshStandardMaterial({ ...surfaceMaps(design.roofFinish, ...GARAGE.roofTile), roughness: 0.86 });
      roofMaterials.set(design.roofFinish, roofing);
    }
    const roofMaterial = roofing.clone();
    roofMaterial.color.setHex(design.roofColour);
    const roof = new THREE.Mesh(roofGeometry(design.roof), roofMaterial);
    const sin = Math.sin(wall.yaw), cos = Math.cos(wall.yaw);
    roof.name = `Malibu garage roof ${garage.id}`;
    roof.position.set(wall.x - sin * wall.depth / 2, design.height, wall.z - cos * wall.depth / 2);
    roof.scale.set(wall.span + 2 * design.eave, design.rise, wall.depth + 2 * design.eave);
    roof.rotation.y = wall.yaw;
    roof.castShadow = true;
    roof.receiveShadow = true;
    const glow = new THREE.Mesh(padGeometry, padMaterial);
    glow.position.set(garage.x, STREET_EDGE.apronY + GARAGE.padLift, garage.z);
    glow.layers.set(UNREFLECTED_LAYER);
    overlays.push(glow);
    const sign = businessSign(...design.front, ...design.sign, ...GARAGE.signSize);
    sign.position.set(wall.x + sin * GARAGE.signZ, STREET_EDGE.apronY + GARAGE.opening[1] + GARAGE.signHeightAboveBay, wall.z + cos * GARAGE.signZ);
    sign.rotation.y = wall.yaw;
    sign.material.emissiveMap = sign.material.map;
    sign.material.emissive.setHex(0xffffff);
    signs.push(sign);
    group.add(glow, roof, sign);
  }
  const materials: Record<Batch, THREE.Material> = {
    facade: townMasonry(GARAGE.claddingMetres),
    stucco: townMasonry(MASONRY_TILE.stucco, 'stucco'),
    brick: townMasonry(MASONRY_TILE.brick, 'brick'),
    concrete: townMasonry(MASONRY_TILE.stucco, 'stucco'),
    steel: new THREE.MeshStandardMaterial({ metalness: 0.36, roughness: 0.65 }),
    rubber: new THREE.MeshStandardMaterial({ roughness: 0.92 }),
    glass: new THREE.MeshStandardMaterial({ metalness: 0.19, roughness: 0.37 }),
    structure: new THREE.MeshStandardMaterial({ ...surfaceMaps('guardrail', 3, 1), metalness: 0.32, roughness: 0.81 }),
  };
  const tint = new THREE.Color();
  for (const key of Object.keys(parts) as Batch[]) {
    const mesh = boxes(parts[key], materials[key]);
    parts[key].forEach((part, index) => mesh.setColorAt(index, tint.setHex(part.tint)));
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.frustumCulled = true;
    mesh.receiveShadow = true;
    mesh.castShadow = key === 'facade' || key === 'stucco' || key === 'brick' || key === 'structure';
    mesh.name = `Malibu garage ${key}`;
    group.add(mesh);
  }
  return {
    group, overlays,
    setLight(day: number): void {
      for (const sign of signs) sign.material.emissiveIntensity = GARAGE.signNightEmission * (1 - day);
      padMaterial.opacity = lerp(GARAGE.padNightOpacity, GARAGE.padDayOpacity, day);
    },
  };
}
