import * as THREE from 'three';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';
import { mod } from '../../../sim/math.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { COAST, terraceEdge } from './coast.ts';
import { takesLight, TOP_FACES } from './baked.ts';
import { finish, type FinishOptions, type MirageUniforms } from './finish.ts';
import { coarseLocator, groundAt, inHeadland, LAND, layeredNoise, overWater, terraced } from './ground-plan.ts';
import { paintedTexture } from './signs.ts';

export const PLANTS = {
  hillside: 3200,
  roadside: 300,
  vineMetres: 1.7,
  cards: 16,
  greens: [0x7d8a48, 0x647a3a, 0x8c9450, 0x566c3a, 0x9c9a58, 0x6c8044],
  blossom: 0x9a3550,
  vine: 0xa6bb4e,
  vineGold: 0xc2b858,
  leaf: { leaves: 760, sheet: 256, spread: 116 },
  weeds: 420,
  pine: 0x3f5630,
  trunk: 0x6a4f3a,
} as const;

export const PLANTING = {
  bushes: { from: 1800, beyond: 900, upShare: 0.7, up: [26, 190], down: [-118, 40], wet: 0.02, clear: 26, headland: 16, terraceClear: 50, noise: 0.032, noiseShift: 40, sparse: [0.34, 0.24], width: [2.4, 7], pineShare: 0.16, pineWidth: 0.42, pineHeight: 2.1, height: [0.7, 1.05], sink: 0.5 },
  verge: { duskEvery: 5, duskAfter: 6, duskUntil: 900, from: 1830, lowShare: 0.34, terraceShare: 0.35, terraceLateral: 14.3, terraceWidth: [1.6, 3], terraceHeight: [1.2, 2.2], blossomShare: 0.45, low: [-17, -13.8], high: [16.5, 27], lowShelf: -5.4, highShelf: 10.7, slope: 0.62, width: [1.8, 4.6], height: [0.75, 1.3], lowLift: 2.6, sink: 0.4 },
  pines: { count: 34, duskEvery: 4, duskAfter: 14, duskUntil: 880, from: 1850, beyond: 90, lateral: [18, 30], shelf: 11.6, shelfFrom: 17, height: [5.5, 9], sink: 1, trunk: 0.34, crownAt: 0.72, crownWidth: 0.95, crownHeight: 0.46 },
  vines: { gapShare: 0.16, stagger: 0.8, inset: 1.05, riseShare: 0.94, lift: 0.34, width: [1.3, 2.3], height: [0.7, 1.25], greenShare: 0.6, goldShare: 0.4 },
  weeds: { from: 1874, before: 8, width: [0.4, 1], lateral: [11.9, 12.8], y: 0.05, height: [0.34, 0.62], goldShare: 0.5 },
  turns: 6,
} as const;

export interface Plant {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly width: number;
  readonly height: number;
  readonly colour: number;
  readonly turn: number;
  readonly fleeting: boolean;
}

function leafTexture(): THREE.CanvasTexture {
  const random = seededRandom(3), { leaves, sheet, spread } = PLANTS.leaf;
  return paintedTexture(sheet, sheet, (context) => {
    context.clearRect(0, 0, sheet, sheet);
    for (let i = 0; i < leaves; i++) {
      const angle = random() * Math.PI * 2, reach = random() ** 0.62 * spread, depth = i / leaves, light = 96 + depth * 104 + random() * 55, length = 9 + random() * 9;
      context.save();
      context.translate(sheet / 2 + Math.cos(angle) * reach, sheet / 2 + Math.sin(angle) * reach);
      context.rotate(angle + (random() - 0.5) * 2.4);
      context.fillStyle = `rgb(${light},${light},${light * 0.84})`;
      context.beginPath();
      context.ellipse(0, 0, length, length * (0.26 + random() * 0.16), 0, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  });
}

function clumpGeometry(): THREE.BufferGeometry {
  const random: Random = seededRandom(8), positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const centre = new THREE.Vector3(), out = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), corner = new THREE.Vector3();
  for (let card = 0; card < PLANTS.cards; card++) {
    const angle = card * 2.399, rise = (card + 0.5) / PLANTS.cards;
    out.set(Math.cos(angle) * Math.sqrt(1 - rise * rise * 0.7), rise * 1.1 - 0.05, Math.sin(angle) * Math.sqrt(1 - rise * rise * 0.7)).normalize();
    centre.copy(out).multiplyScalar(0.25).setY(0.24 + rise * 0.42);
    side.set(-out.z, (random() - 0.5) * 0.7, out.x).normalize();
    up.crossVectors(out, side).normalize();
    const size = 0.34 + random() * 0.12, first = positions.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      corner.copy(centre).addScaledVector(side, a * size).addScaledVector(up, b * size);
      positions.push(corner.x, corner.y, corner.z);
      const lit = corner.clone().sub(new THREE.Vector3(0, 0.12, 0)).normalize();
      normals.push(lit.x, lit.y, lit.z);
      uvs.push((a + 1) / 2, (b + 1) / 2);
    }
    indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

const pick = (random: Random): number => PLANTS.greens[Math.floor(random() * PLANTS.greens.length)] ?? PLANTS.greens[0];

export function planPlants(track: Track): { readonly clumps: Plant[]; readonly vines: Plant[]; readonly trunks: Plant[] } {
  const random: Random = seededRandom(77), locate = coarseLocator(track), clumps: Plant[] = [], vines: Plant[] = [], trunks: Plant[] = [];
  const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const beside = (station: number, lateral: number): { x: number; z: number } => {
    const at = frameAlong(track, mod(station, track.length), frame);
    return { x: at.x + at.nx * lateral, z: at.z + at.nz * lateral };
  };
  const { bushes, verge, pines, turns } = PLANTING, rows = PLANTING.vines, weeds = PLANTING.weeds;
  for (let attempt = 0; attempt < PLANTS.hillside * 5 && clumps.length < PLANTS.hillside; attempt++) {
    const station = between(random, bushes.from, track.length + bushes.beyond), lateral = random() < bushes.upShare ? between(random, ...bushes.up) : between(random, ...bushes.down);
    const { x, z } = beside(station, lateral), at = locate(x, z);
    if (overWater(at.station) > bushes.wet || (at.lateral < bushes.clear && !(inHeadland(at.station) && Math.abs(at.lateral) > bushes.headland)) || (terraced(at.station) && at.lateral < bushes.terraceClear)) continue;
    const y = groundAt(at, x, z);
    if (y < LAND.seaLevel + 1 || layeredNoise(x * bushes.noise + bushes.noiseShift, z * bushes.noise) < bushes.sparse[0] + random() * bushes.sparse[1]) continue;
    const width = between(random, ...bushes.width), tall = random() < bushes.pineShare;
    clumps.push({ x, y: y - bushes.sink, z, width: tall ? width * bushes.pineWidth : width, height: tall ? width * bushes.pineHeight : width * between(random, ...bushes.height), colour: tall ? PLANTS.pine : pick(random), turn: random() * turns, fleeting: at.lateral < COAST.nightCut && at.station > STATION.tunnelTo && at.station < STATION.funnelFrom });
  }
  for (let i = 0; i < PLANTS.roadside; i++) {
    const dusk = i % verge.duskEvery === 0, station = dusk ? between(random, STATION.tunnelTo + verge.duskAfter, verge.duskUntil) : between(random, verge.from, track.length + STATION.tunnelFrom - verge.duskAfter), low = random() < verge.lowShare, on = mod(station, track.length);
    if (terraced(on)) {
      if (random() < verge.terraceShare) clumps.push({ ...beside(station, verge.terraceLateral), y: LAND.terraceTop, width: between(random, ...verge.terraceWidth), height: between(random, ...verge.terraceHeight), colour: random() < verge.blossomShare ? PLANTS.blossom : pick(random), turn: random() * turns, fleeting: false });
      continue;
    }
    const lateral = low ? between(random, ...verge.low) : between(random, ...verge.high);
    const shelf = low ? verge.lowShelf : verge.highShelf + (lateral - verge.high[0]) * verge.slope, width = between(random, ...verge.width);
    clumps.push({ ...beside(station, lateral), y: shelf - verge.sink, width, height: width * between(random, ...verge.height) + (low ? verge.lowLift : 0), colour: pick(random), turn: random() * turns, fleeting: dusk });
  }
  for (let i = 0; i < pines.count; i++) {
    const dusk = i % pines.duskEvery === 0, station = dusk ? between(random, STATION.tunnelTo + pines.duskAfter, pines.duskUntil) : between(random, pines.from, track.length + pines.beyond), lateral = between(random, ...pines.lateral), { x, z } = beside(station, lateral);
    const y = pines.shelf + (lateral - pines.shelfFrom) * verge.slope, height = between(random, ...pines.height);
    trunks.push({ x, y: y - pines.sink, z, width: pines.trunk, height: height + pines.sink, colour: PLANTS.trunk, turn: random() * turns, fleeting: dusk });
    clumps.push({ x, y: y + height * pines.crownAt, z, width: height * pines.crownWidth, height: height * pines.crownHeight, colour: PLANTS.pine, turn: random() * turns, fleeting: dusk });
  }
  for (let step = 0; step < COAST.terraceSteps - 1; step++) for (let station: number = LAND.terracesFrom + 2; station < LAND.terracesTo - 1; station += PLANTS.vineMetres) {
    if (random() < rows.gapShare) continue;
    const at = station + random() * rows.stagger, edge = terraceEdge(at, step), spot = beside(at, edge.lateral + rows.inset);
    vines.push({ ...spot, y: edge.y + COAST.terraceRise * rows.riseShare + rows.lift, width: between(random, ...rows.width), height: between(random, ...rows.height), colour: random() < rows.greenShare ? PLANTS.vine : random() < rows.goldShare ? PLANTS.vineGold : pick(random), turn: random() * turns, fleeting: false });
  }
  for (let i = 0; i < PLANTS.weeds; i++) {
    const station = between(random, weeds.from, track.length + STATION.tunnelFrom - weeds.before), width = between(random, ...weeds.width);
    vines.push({ ...beside(station, between(random, ...weeds.lateral)), y: weeds.y, width, height: width * between(random, ...weeds.height), colour: random() < weeds.goldShare ? PLANTS.vineGold : pick(random), turn: random() * turns, fleeting: false });
  }
  return { clumps, vines, trunks };
}

export function buildPlants(track: Track, shared: MirageUniforms): THREE.Group {
  const group = new THREE.Group(), plan = planPlants(track);
  const leafy = leafTexture(), leaves = (key: string, options: FinishOptions): THREE.Material => finish(new THREE.MeshStandardMaterial({ map: leafy, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1 }), shared, key, { ...options, baked: true });
  const bark = (key: string, options: FinishOptions): THREE.Material => finish(new THREE.MeshStandardMaterial({ roughness: 1 }), shared, key, { ...options, baked: true });
  const place = (plants: readonly Plant[], geometry: THREE.BufferGeometry, material: THREE.Material, shadow: boolean): void => {
    const mesh = takesLight(new THREE.InstancedMesh(geometry.clone(), material, plants.length), { key: shadow ? 'plant' : 'vine', faces: TOP_FACES }), matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
    plants.forEach((plant, i) => {
      mesh.setMatrixAt(i, matrix.compose(position.set(plant.x, plant.y, plant.z), rotation.setFromAxisAngle(up, plant.turn), scale.set(plant.width, plant.height, plant.width)));
      mesh.setColorAt(i, colour.setHex(plant.colour).multiplyScalar(0.85 + (plant.turn % 1) * 0.4));
    });
    mesh.frustumCulled = false;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  const clump = clumpGeometry();
  const trunk = (): THREE.BufferGeometry => new THREE.CylinderGeometry(0.5, 0.8, 1, 7).translate(0, 0.5, 0);
  const lasting = (plant: Plant): boolean => !plant.fleeting, fleeting = (plant: Plant): boolean => plant.fleeting;
  place(plan.clumps.filter(lasting), clump, leaves('leaves', {}), true);
  place(plan.clumps.filter(fleeting), clump, leaves('leaves-dusk', { world: 'day' }), true);
  place(plan.vines, clump, leaves('leaves', {}), false);
  place(plan.trunks.filter(lasting), trunk(), bark('bark', {}), true);
  place(plan.trunks.filter(fleeting), trunk(), bark('bark-dusk', { world: 'day' }), true);
  return group;
}
