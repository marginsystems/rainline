import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLAT_TERRAIN } from '../../../sim/body.ts';
import type { Track } from '../../../sim/track.ts';
import { MALIBU } from '../../../sim/world/malibu.ts';
import { ROADS, roadIndexAt, roadSample, type Road } from '../../../sim/world/roads.ts';
import { townBridge, townCrossings, TOWN, type Crossing } from '../../../sim/world/town.ts';
import { faultyLamp, townWeather, type TownWeather } from '../../../sim/world/town-weather.ts';
import { buildWorld, sandStartAt, shoreAt, type World } from '../../../sim/world/world.ts';
import { createNightSky } from '../../render/night-sky.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import type { Stage } from '../../render/stage.ts';
import { buildStreetLamps, type LampSpot, type StreetLamps } from '../coast/lamps.ts';
import { type LineSegment, type ThinLines, thinLines } from '../coast/thin-line.ts';
import { seededRandom } from '../random.ts';
import { createRoadSurface, ROAD } from '../road-material.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { bannerTexture, radialGlowTexture } from '../textures.ts';
import { forestOf, type Forest, type TreeSpot } from '../trees.ts';
import type { Venue, VenueInfo } from '../venue.ts';
import { buildTownActivity, type TownActivity } from './town-activity.ts';
import { buildTownBuildings } from './town-buildings.ts';
import { buildTownStreets } from './town-streets.ts';

export const OPEN_WORLD_LOOK = {
  rainColour: [0.5, 0.58, 0.75],
  roadLift: { highway: 0, canyon: 0.002, street: 0.004, pier: 0.006 },
  laneMetres: 3.6,
  shoulderMetres: 7,
  lineLift: 0.012,
  lineWidth: 0.16,
  lineInset: 0.35,
  dashMetres: 6,
  sidewalkMetres: TOWN.sidewalkWidth,
  sidewalkLift: TOWN.curbHeight,
  curbTint: 0xaaa59b,
  centreYellow: 0xba9f57,
  crossingGap: 3.1,
  garageDriveGap: 6,
  lampFailureStride: 21,
  sidewalkTint: 0x8c8f93,
  grassTint: 0x3c4636,
  grassSize: 5200,
  grassTileMetres: 6,
  sandColour: 0x8a7a5e,
  sandTileMetres: 5,
  sandStepMetres: 8,
  sandBeyondShore: 70,
  sandDepth: 1.4,
  seaColour: 0x1a2229,
  seaRoughness: 0.3,
  seaLevel: -0.32,
  seaSize: 9000,
  pierTint: 0x6b5643,
  pilingEveryMetres: 12,
  pilingDepth: 6,
  pilingMetres: 0.5,
  moundSegments: 28,
  moundTint: 0x40493a,
  backdropStep: 230,
  backdropGap: 60,
  backdropRadius: [170, 260],
  backdropHeight: [35, 90],
  backdropTrees: 22,
  backdropShoreGap: 60,
  railPostEvery: 4,
  railPostSize: [0.18, 0.9, 0.18],
  railHeights: [0.55, 0.8],
  railFaceMetres: 0.22,
  railColour: 0x8d939a,
  railLineColour: [0.549, 0.576, 0.604],
  railMarkerEvery: 3,
  railMarkerSize: 0.12,
  railMarkerColour: [2.4, 1.3, 0.3],
  treesPerMound: 60,
  parkTrees: 26,
  lampEveryMetres: 62,
  canyonLampEveryMetres: 140,
  lampBeyondRoad: 1.6,
  lampCrossingClearance: 24,
  rampTint: 0x9a9fa6,
  rampGuideWidth: 0.24,
  rampGuideLipWidth: 0.42,
  rampGuideLift: 0.03,
  rampGuideColour: [2.6, 1.45, 0.35],
  garageSignSize: [12, 3],
  garageSignGain: 2.2,
  garageSignColour: [1, 0.72, 0.32],
  garageDoorSize: [9, 4.4],
  garageDoorColour: 0x2a2d31,
  garageDoorMetalness: 0.6,
  garageDoorRoughness: 0.4,
  garagePadColour: [0.9, 0.62, 0.2],
  garagePadStrength: 0.5,
  garagePadMetres: 22,
  overlayLift: 0.01,
} as const;

interface Strip {
  readonly lateral: number;
  readonly y: number;
  readonly u: number;
}

function roadStrip(road: Road, a: Strip, b: Strip, vScale: number, include: (s: number) => boolean = () => true): THREE.BufferGeometry {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const count = road.samples.length + (road.closed ? 1 : 0);
  for (let i = 0; i < count; i++) {
    const sample = roadSample(road, i);
    const s = i * road.spacing;
    for (const edge of [a, b]) {
      positions.push(sample.x + sample.nx * edge.lateral, edge.y, sample.z + sample.nz * edge.lateral);
      uvs.push(edge.u, s * vScale);
    }
    if (i === count - 1 || !include(s)) continue;
    const k = i * 2;
    if (b.lateral >= a.lateral) indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    else indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const roadTrack = (road: Road): Track => ({ samples: road.samples, length: road.length, spacing: road.spacing, halfWidth: road.halfWidth, kerbWidth: ROADS.kerbWidth, wallOffset: road.halfWidth + OPEN_WORLD_LOOK.sidewalkMetres });

function buildRoads(world: World, stage: Stage, crossings: readonly Crossing[]): { group: THREE.Group; overlays: THREE.Object3D[]; road: ReturnType<typeof createRoadSurface> } {
  const look = OPEN_WORLD_LOOK;
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const surface = createRoadSurface(stage.reflection, look.laneMetres, look.shoulderMetres);
  const asphalt: THREE.BufferGeometry[] = [], deck: THREE.BufferGeometry[] = [], paint: THREE.BufferGeometry[] = [], walks: THREE.BufferGeometry[] = [];
  const curbs: THREE.BufferGeometry[] = [], yellow: THREE.BufferGeometry[] = [];
  const junctions = new Map<string, number>();
  for (const layout of world.map.roads) {
    for (const [x, z] of layout.points) {
      const key = x + ',' + z;
      junctions.set(key, (junctions.get(key) ?? 0) + 1);
    }
  }
  for (const road of world.roads) {
    const hw = road.halfWidth, y = look.roadLift[road.kind];
    const body = roadStrip(road, { lateral: -hw, y, u: -hw / ROAD.tileMetres }, { lateral: hw, y, u: hw / ROAD.tileMetres }, 1 / ROAD.tileMetres);
    (road.kind === 'pier' ? deck : asphalt).push(body);
    if (road.kind === 'pier') continue;
    const line = y + look.lineLift, inner = hw - look.lineInset - look.lineWidth;
    const nearby = crossings.filter((crossing) => crossing.road === road);
    const layout = world.map.roads.find((candidate) => candidate.id === road.id);
    const breaks: (readonly [number, number])[] = (layout?.points ?? []).flatMap(([x, z], index) => {
      const at = road.controlAt[index];
      return (junctions.get(x + ',' + z) ?? 0) > 1 && at !== undefined ? [[at, hw + look.sidewalkMetres]] : [];
    });
    const crossingCuts = nearby.map((crossing) => [crossing.s, look.crossingGap] as const);
    const paintGaps = [...breaks, ...crossingCuts];
    const onSegment = (s: number, gaps: readonly (readonly [number, number])[]): boolean => !gaps.some(([at, span]) => {
      const difference = Math.abs(at - s);
      return (road.closed ? Math.min(difference, road.length - difference) : difference) < span;
    });
    for (const side of [1, -1]) paint.push(roadStrip(road, { lateral: side * inner, y: line, u: 0 }, { lateral: side * (inner + look.lineWidth), y: line, u: 1 }, 1, (s) => onSegment(s, paintGaps)));
    if (road.kind === 'highway') {
      for (const side of [-1, 1]) yellow.push(roadStrip(road, { lateral: side * 0.15, y: line, u: 0 }, { lateral: side * (0.15 + look.lineWidth), y: line, u: 1 }, 1, (s) => onSegment(s, paintGaps)));
    } else paint.push(roadStrip(road, { lateral: -look.lineWidth / 2, y: line, u: 0 }, { lateral: look.lineWidth / 2, y: line, u: 1 }, 1, (s) => onSegment(s, paintGaps) && Math.floor(s / look.dashMetres) % 3 === 0));
    if (road.kind !== 'street') continue;
    const drives = world.garages.flatMap((garage) => {
      const spec = world.map.garages.find((candidate) => candidate.id === garage.id);
      return spec?.road === road.id ? [[roadSample(road, roadIndexAt(road, spec.at)).s, look.garageDriveGap] as const] : [];
    });
    const curbGaps = [...paintGaps, ...drives];
    const raised = (s: number): boolean => onSegment(s, curbGaps);
    for (const side of [1, -1]) {
      walks.push(roadStrip(road, { lateral: side * hw, y: look.sidewalkLift, u: 0 }, { lateral: side * (hw + look.sidewalkMetres), y: look.sidewalkLift, u: 2 }, 1 / 2.5, raised));
      walks.push(roadStrip(road, { lateral: side * hw, y: 0.009, u: 0 }, { lateral: side * (hw + look.sidewalkMetres), y: 0.009, u: 2 }, 1 / 2.5, (s) => !raised(s) && onSegment(s, breaks)));
      const base = { lateral: side * hw, y: y + 0.01, u: 0 }, lip = { lateral: side * hw, y: look.sidewalkLift, u: 0.1 };
      curbs.push(roadStrip(road, side > 0 ? base : lip, side > 0 ? lip : base, 0.5, raised));
      curbs.push(roadStrip(road, lip, { ...lip, lateral: side * (hw + TOWN.curbWidth), u: 0.25 }, 0.5, raised));
    }
  }
  const roads = new THREE.Mesh(mergeGeometries(asphalt), surface.material);
  roads.receiveShadow = true;
  roads.layers.set(UNREFLECTED_LAYER);
  const lines = new THREE.Mesh(mergeGeometries(paint), new THREE.MeshStandardMaterial({ color: 0xb9bab4, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  lines.receiveShadow = true;
  overlays.push(lines);
  const yellowLines = new THREE.Mesh(mergeGeometries(yellow), new THREE.MeshStandardMaterial({ color: look.centreYellow, roughness: 0.72 }));
  yellowLines.receiveShadow = true;
  overlays.push(yellowLines);
  const sidewalks = new THREE.Mesh(mergeGeometries(walks), new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), color: look.sidewalkTint, roughness: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  sidewalks.receiveShadow = true;
  const wood = new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('bark', 'diff'), true, 1, 1), normalMap: tiledTexture(surfaceUrl('bark', 'nor_gl'), false, 1, 1), color: look.pierTint, roughness: 0.9 });
  const pierDeck = new THREE.Mesh(mergeGeometries(deck), wood);
  pierDeck.receiveShadow = true;
  const curbFaces = new THREE.Mesh(mergeGeometries(curbs), new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), color: look.curbTint, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  curbFaces.receiveShadow = true;
  group.add(roads, lines, yellowLines, sidewalks, curbFaces, pierDeck);
  const pier = world.roads.find((road) => road.kind === 'pier');
  if (pier) {
    const pilings: THREE.BufferGeometry[] = [];
    for (let s = 0; s < pier.length; s += look.pilingEveryMetres) {
      const sample = roadSample(pier, Math.round(s / pier.spacing));
      if (sample.z < shoreAt(world.map, sample.x) - 10) continue;
      for (const side of [1, -1]) {
        const lateral = side * (pier.halfWidth - 0.4);
        pilings.push(new THREE.CylinderGeometry(look.pilingMetres / 2, look.pilingMetres / 2, look.pilingDepth, 10).translate(sample.x + sample.nx * lateral, -look.pilingDepth / 2, sample.z + sample.nz * lateral));
      }
    }
    if (pilings.length > 0) {
      const piling = new THREE.Mesh(mergeGeometries(pilings), wood);
      piling.layers.set(UNREFLECTED_LAYER);
      group.add(piling);
    }
  }
  return { group, overlays, road: surface };
}

function buildGround(world: World): THREE.Group {
  const look = OPEN_WORLD_LOOK;
  const group = new THREE.Group();
  const { minX, maxX } = world.map.bounds;
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(look.grassSize, look.grassSize).rotateX(-Math.PI / 2).translate(0, -0.03, world.map.shoreZ - look.grassSize / 2 - 60),
    new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('grass', 'diff'), true, look.grassSize / look.grassTileMetres, look.grassSize / look.grassTileMetres), normalMap: tiledTexture(surfaceUrl('grass', 'nor_gl'), false, look.grassSize / look.grassTileMetres, look.grassSize / look.grassTileMetres), color: look.grassTint, roughness: 1 }),
  );
  grass.receiveShadow = true;
  grass.layers.set(UNREFLECTED_LAYER);
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const reach = 600;
  let columns = 0;
  for (let x = minX - reach; x <= maxX + reach; x += look.sandStepMetres) {
    const from = Math.min(sandStartAt(world, Math.min(Math.max(x, minX), maxX)) - 4, shoreAt(world.map, x) - 12);
    const shore = shoreAt(world.map, x);
    const rows: readonly (readonly [number, number])[] = [[from, -0.015], [shore - 6, -0.04], [shore + 8, -0.6], [shore + look.sandBeyondShore, -look.sandDepth]];
    for (const [z, y] of rows) {
      positions.push(x, y, z);
      uvs.push(x / look.sandTileMetres, z / look.sandTileMetres);
    }
    columns++;
  }
  for (let c = 0; c < columns - 1; c++) {
    for (let r = 0; r < 3; r++) {
      const i = c * 4 + r;
      indices.push(i, i + 1, i + 4, i + 1, i + 5, i + 4);
    }
  }
  const sandGeometry = new THREE.BufferGeometry();
  sandGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sandGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sandGeometry.setIndex(indices);
  sandGeometry.computeVertexNormals();
  const sand = new THREE.Mesh(sandGeometry, new THREE.MeshStandardMaterial({ ...surfaceMaps('gravel', 1, 1), color: look.sandColour, roughness: 1 }));
  sand.receiveShadow = true;
  sand.layers.set(UNREFLECTED_LAYER);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(look.seaSize, look.seaSize).rotateX(-Math.PI / 2).translate(0, look.seaLevel, world.map.shoreZ + look.seaSize / 2 - 20), new THREE.MeshStandardMaterial({ color: look.seaColour, roughness: look.seaRoughness }));
  sea.layers.set(UNREFLECTED_LAYER);
  group.add(grass, sand, sea);
  return group;
}

interface Backdrop {
  readonly x: number;
  readonly z: number;
  readonly rx: number;
  readonly rz: number;
  readonly height: number;
  readonly trees: number;
}

export function backdropHills(world: World): Backdrop[] {
  const look = OPEN_WORLD_LOOK;
  const random = seededRandom(world.map.seed + 11);
  const { minX, maxX, minZ } = world.map.bounds;
  const between = ([low, high]: readonly [number, number]): number => low + (high - low) * random();
  const hills: Backdrop[] = [];
  const add = (x: number, z: number, rx: number, rz: number): void => {
    hills.push({ x, z, rx, rz, height: between(look.backdropHeight), trees: look.backdropTrees });
  };
  for (let x = minX - look.backdropStep; x <= maxX + look.backdropStep; x += look.backdropStep * (0.75 + random() * 0.4)) {
    const rz = between(look.backdropRadius), rx = between(look.backdropRadius);
    add(x, minZ - rz - look.backdropGap - random() * 40, rx, rz);
  }
  for (const side of [-1, 1] as const) {
    const edge = side < 0 ? minX : maxX;
    for (let z = minZ; z <= world.map.shoreZ - look.backdropShoreGap; z += look.backdropStep * (0.75 + random() * 0.4)) {
      const rx = between(look.backdropRadius), rz = between(look.backdropRadius);
      const reach = Math.min(rz, world.map.shoreZ - look.backdropShoreGap - z + rz * 0.4);
      add(edge + side * (rx + look.backdropGap + random() * 40), z, rx, Math.max(look.backdropRadius[0] * 0.6, reach));
    }
  }
  return hills;
}

function buildHills(world: World): { group: THREE.Group; foliage: THREE.Object3D[]; update: Forest['update'] } {
  const look = OPEN_WORLD_LOOK;
  const random = seededRandom(world.map.seed + 3);
  const group = new THREE.Group();
  const pieces: THREE.BufferGeometry[] = [];
  const spots: TreeSpot[] = [];
  const mounds = [...world.mounds.map((mound) => ({ ...mound, trees: look.treesPerMound })), ...backdropHills(world)];
  for (const mound of mounds) {
    const dome = new THREE.SphereGeometry(1, look.moundSegments, look.moundSegments / 2, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(mound.rx, mound.height, mound.rz).translate(mound.x, -0.5, mound.z);
    pieces.push(dome);
    for (let i = 0; i < mound.trees; i++) {
      const angle = random() * Math.PI * 2, r = Math.sqrt(random()) * 0.92;
      const u = Math.cos(angle) * r, v = Math.sin(angle) * r;
      const height = mound.height * Math.sqrt(Math.max(0, 1 - r * r)) - 0.5;
      spots.push({ x: mound.x + u * mound.rx, y: height - 0.4, z: mound.z + v * mound.rz, size: 0.8 + random() * 0.7 });
    }
  }
  for (const [px, pz] of world.map.parks) {
    for (let i = 0; i < look.parkTrees; i++) {
      const x = px + (random() - 0.5) * 150, z = pz + (random() - 0.5) * 150;
      if (world.ramps.some((ramp) => Math.hypot(ramp.x - x, ramp.z - z) < ramp.length * 1.4)) continue;
      spots.push({ x, y: -0.3, z, size: 0.7 + random() * 0.5 });
    }
  }
  const hills = new THREE.Mesh(mergeGeometries(pieces), new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('grass', 'diff'), true, 18, 18), normalMap: tiledTexture(surfaceUrl('rock', 'nor_gl'), false, 18, 18), color: look.moundTint, roughness: 1 }));
  hills.receiveShadow = true;
  hills.castShadow = true;
  const forest = forestOf(spots, 61);
  group.add(hills, forest.group);
  return { group, foliage: forest.foliage, update: forest.update };
}

export function railRuns(world: World): (readonly [number, number, number, number])[] {
  const { minX, maxX, minZ } = world.map.bounds;
  const westShore = shoreAt(world.map, minX) - OPEN_WORLD_LOOK.backdropShoreGap * 0.5;
  const eastShore = shoreAt(world.map, maxX) - OPEN_WORLD_LOOK.backdropShoreGap * 0.5;
  return [[minX, minZ, maxX, minZ], [minX, minZ, minX, westShore], [maxX, minZ, maxX, eastShore]];
}

function buildRails(world: World): { group: THREE.Group; overlays: THREE.Object3D[]; lines: ThinLines } {
  const look = OPEN_WORLD_LOOK;
  const runs = railRuns(world);
  const steel = new THREE.MeshStandardMaterial({ color: look.railColour, metalness: 0.7, roughness: 0.4 });
  const postCount = runs.reduce((sum, [ax, az, bx, bz]) => sum + Math.floor(Math.hypot(bx - ax, bz - az) / look.railPostEvery) + 1, 0);
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(...look.railPostSize).translate(0, look.railPostSize[1] / 2, 0), steel, postCount);
  const markerCount = runs.reduce((sum, [ax, az, bx, bz]) => sum + Math.floor(Math.floor(Math.hypot(bx - ax, bz - az) / look.railPostEvery) / look.railMarkerEvery) + 1, 0);
  const markers = new THREE.InstancedMesh(new THREE.PlaneGeometry(look.railMarkerSize, look.railMarkerSize * 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...look.railMarkerColour), side: THREE.DoubleSide, toneMapped: false }), markerCount);
  const segments: LineSegment[] = [];
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
  let post = 0, marker = 0;
  for (const [ax, az, bx, bz] of runs) {
    const length = Math.hypot(bx - ax, bz - az);
    const yaw = Math.atan2(-(bz - az), bx - ax);
    turn.setFromAxisAngle(up, yaw);
    const steps = Math.floor(length / look.railPostEvery);
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      at.set(ax + (bx - ax) * t, 0, az + (bz - az) * t);
      posts.setMatrixAt(post++, matrix.compose(at, turn, size.set(1, 1, 1)));
      if (i % look.railMarkerEvery !== 0 || marker >= markerCount) continue;
      at.y = look.railPostSize[1] * 0.78;
      markers.setMatrixAt(marker++, matrix.compose(at, turn, size.set(1, 1, 1)));
    }
    for (const height of look.railHeights) segments.push({ from: [ax, height, az], to: [bx, height, bz], width: look.railFaceMetres });
  }
  posts.count = post;
  markers.count = marker;
  posts.castShadow = true;
  const rails = thinLines(segments, look.railLineColour);
  const group = new THREE.Group();
  group.add(posts, rails.mesh, markers);
  return { group, overlays: [markers, rails.mesh], lines: rails };
}

function wedge(width: number, length: number, height: number): THREE.BufferGeometry {
  const w = width / 2, l = length / 2;
  const p: readonly (readonly [number, number, number])[] = [[-w, 0, -l], [w, 0, -l], [w, 0, l], [-w, 0, l], [-w, height, l], [w, height, l]];
  const faces: readonly (readonly number[])[] = [[0, 2, 1], [0, 3, 2], [0, 1, 5], [0, 5, 4], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]];
  const positions: number[] = [];
  for (const face of faces) for (const index of [...face].reverse()) positions.push(...(p[index] ?? [0, 0, 0]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const uvs: number[] = [];
  for (let i = 0; i < positions.length / 3; i++) uvs.push((positions[i * 3] ?? 0) / 2, (positions[i * 3 + 2] ?? 0) / 2);
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export interface RampGuideStrip {
  readonly rampId: string;
  readonly kind: 'left' | 'right' | 'lip';
  readonly corners: readonly [
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
    readonly [number, number, number],
  ];
}

export function rampGuideStrips(world: World): RampGuideStrip[] {
  const look = OPEN_WORLD_LOOK;
  const strips: RampGuideStrip[] = [];
  for (const ramp of world.ramps) {
    const w = ramp.width / 2, l = ramp.length / 2;
    const edgeW = Math.min(look.rampGuideWidth, ramp.width * 0.2);
    const lipW = Math.min(look.rampGuideLipWidth, ramp.length * 0.25);
    const lift = look.rampGuideLift;
    const cos = Math.cos(ramp.yaw), sin = Math.sin(ramp.yaw);
    const toWorld = (lx: number, ly: number, lz: number): readonly [number, number, number] => [
      ramp.x + lx * cos + lz * sin,
      ly,
      ramp.z - lx * sin + lz * cos,
    ];
    const deckY = (lz: number): number => ((lz + l) / ramp.length) * ramp.height + lift;
    const quad = (kind: RampGuideStrip['kind'], x0: number, x1: number, z0: number, z1: number): void => {
      const y0 = deckY(z0), y1 = deckY(z1);
      strips.push({
        rampId: ramp.id,
        kind,
        corners: [toWorld(x0, y0, z0), toWorld(x1, y0, z0), toWorld(x1, y1, z1), toWorld(x0, y1, z1)],
      });
    };
    quad('left', -w, -w + edgeW, -l, l);
    quad('right', w - edgeW, w, -l, l);
    quad('lip', -w + edgeW, w - edgeW, l - lipW, l);
  }
  return strips;
}

function buildRamps(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const look = OPEN_WORLD_LOOK;
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const material = new THREE.MeshStandardMaterial({ ...surfaceMaps('concrete', 1, 1), color: look.rampTint, roughness: 0.95 });
  for (const ramp of world.ramps) {
    const mesh = new THREE.Mesh(wedge(ramp.width, ramp.length, ramp.height), material);
    mesh.position.set(ramp.x, 0, ramp.z);
    mesh.rotation.y = ramp.yaw;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const strips = rampGuideStrips(world);
  if (strips.length > 0) {
    const positions: number[] = [];
    for (const strip of strips) {
      const [p0, p1, p2, p3] = strip.corners;
      positions.push(...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    const guides = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(...look.rampGuideColour),
        side: THREE.DoubleSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    group.add(guides);
    overlays.push(guides);
  }
  return { group, overlays };
}

function buildGarages(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const look = OPEN_WORLD_LOOK;
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const padGeometry = new THREE.PlaneGeometry(look.garagePadMetres, look.garagePadMetres).rotateX(-Math.PI / 2);
  const padMaterial = new THREE.MeshBasicMaterial({ map: radialGlowTexture(), color: new THREE.Color().setRGB(look.garagePadColour[0] * look.garagePadStrength, look.garagePadColour[1] * look.garagePadStrength, look.garagePadColour[2] * look.garagePadStrength), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const signGeometry = new THREE.PlaneGeometry(...look.garageSignSize);
  const signMaterial = new THREE.MeshBasicMaterial({ map: bannerTexture('GARAGE'), color: new THREE.Color().setRGB(look.garageSignColour[0] * look.garageSignGain, look.garageSignColour[1] * look.garageSignGain, look.garageSignColour[2] * look.garageSignGain) });
  const doorGeometry = new THREE.PlaneGeometry(...look.garageDoorSize);
  const doorMaterial = new THREE.MeshStandardMaterial({ color: look.garageDoorColour, metalness: look.garageDoorMetalness, roughness: look.garageDoorRoughness });
  for (const garage of world.garages) {
    const glow = new THREE.Mesh(padGeometry, padMaterial);
    glow.position.set(garage.x, look.overlayLift, garage.z);
    glow.layers.set(UNREFLECTED_LAYER);
    overlays.push(glow);
    const b = garage.building;
    const facing = garage.yaw;
    const front = { x: Math.sin(facing), z: Math.cos(facing) };
    const halfDepth = Math.abs(front.x) * (b.maxX - b.minX) / 2 + Math.abs(front.z) * (b.maxZ - b.minZ) / 2;
    const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
    const sign = new THREE.Mesh(signGeometry, signMaterial);
    sign.position.set(cx + front.x * (halfDepth + 0.2), b.height - 1.2, cz + front.z * (halfDepth + 0.2));
    sign.rotation.y = facing;
    const door = new THREE.Mesh(doorGeometry, doorMaterial);
    door.position.set(cx + front.x * (halfDepth + 0.05), look.garageDoorSize[1] / 2, cz + front.z * (halfDepth + 0.05));
    door.rotation.y = facing;
    group.add(glow, sign, door);
  }
  return { group, overlays };
}

export function lampClearsCrossings(
  roadLength: number,
  closed: boolean,
  s: number,
  crossingPositions: readonly number[],
  clearance: number = OPEN_WORLD_LOOK.lampCrossingClearance,
): boolean {
  for (const at of crossingPositions) {
    const difference = Math.abs(at - s);
    const gap = closed ? Math.min(difference, roadLength - difference) : difference;
    if (gap < clearance) return false;
  }
  return true;
}

function buildLamps(world: World, crossings: readonly Crossing[]): { group: THREE.Group; overlays: THREE.Object3D[]; update(day: number, seconds: number): void } {
  const look = OPEN_WORLD_LOOK;
  const group = new THREE.Group();
  const overlays: THREE.Object3D[] = [];
  const wiring: { lamps: StreetLamps; fault: number | null }[] = [];
  let serial = 0;
  for (const road of world.roads) {
    if (road.kind === 'pier') continue;
    const every = road.kind === 'canyon' ? look.canyonLampEveryMetres : look.lampEveryMetres;
    const crossingPositions = crossings.filter((crossing) => crossing.road === road).map((crossing) => crossing.s);
    const spots: LampSpot[] = [], faulty: LampSpot[] = [];
    let side = 1;
    for (let s = every / 2; s < road.length - 4; s += every) {
      if (!lampClearsCrossings(road.length, road.closed, s, crossingPositions, look.lampCrossingClearance)) {
        side = -side;
        continue;
      }
      const branch = serial++ % look.lampFailureStride === 0 ? faulty : spots;
      branch.push({ index: Math.round(s / road.spacing), lateral: side * (road.halfWidth + (road.kind === 'street' ? look.sidewalkMetres - 0.6 : look.lampBeyondRoad)), base: 0 });
      side = -side;
    }
    for (const [branch, fault] of [[spots, null], [faulty, serial * 0.83]] as const) {
      if (branch.length === 0) continue;
      const lamps = buildStreetLamps(roadTrack(road), branch);
      group.add(lamps.group);
      overlays.push(...lamps.overlays);
      wiring.push({ lamps, fault });
    }
  }
  return {
    group, overlays,
    update(day, seconds) {
      const night = 1 - day;
      for (const { lamps, fault } of wiring) lamps.setOutput(fault === null ? night : night * faultyLamp(seconds, fault));
    },
  };
}

export interface OpenWorldVenue {
  readonly venue: Venue;
  readonly world: World;
  readonly activity: TownActivity;
  weather(seconds: number, forcedRain: number | null): number;
}

export function buildOpenWorldVenue(info: VenueInfo, stage: Stage): OpenWorldVenue {
  const world = buildWorld(MALIBU);
  const crossings = townCrossings(world);
  const sky = createNightSky(stage.scene, stage.renderer);
  const roads = buildRoads(world, stage, crossings);
  const hills = buildHills(world);
  const ramps = buildRamps(world);
  const garages = buildGarages(world);
  const lamps = buildLamps(world, crossings);
  const rails = buildRails(world);
  const buildings = buildTownBuildings(world);
  const streets = buildTownStreets(crossings, townBridge(world));
  const activity = buildTownActivity(world, crossings, (object) => stage.hideFromAo(object));
  const group = new THREE.Group();
  group.add(buildGround(world), roads.group, hills.group, buildings.group, ramps.group, garages.group, lamps.group, rails.group, streets.group, activity.group);
  const atmosphere: TownWeather = townWeather(0);
  const venue: Venue = {
    info,
    track: world.loopTrack,
    sky,
    road: roads.road,
    group,
    overlays: [...roads.overlays, ...hills.foliage, ...ramps.overlays, ...garages.overlays, ...lamps.overlays, ...rails.overlays, ...streets.overlays],
    rainColour: OPEN_WORLD_LOOK.rainColour,
    rainAmount: 1,
    rainDensity: 1,
    terrain: FLAT_TERRAIN,
    update(view) {
      hills.update(view.x, view.z, view.treeDetailMetres);
      rails.lines.setViewport(view.viewportWidth, view.viewportHeight);
      buildings.update(view.x, view.z, view.townDetailMetres ?? 120, atmosphere.day);
      return streets.shelter(view.x, view.z);
    },
  };
  return {
    venue, world, activity,
    weather(seconds, forcedRain) {
      townWeather(seconds, atmosphere);
      if (forcedRain !== null) {
        atmosphere.rain = forcedRain;
        atmosphere.clouds = forcedRain > 0 ? 0.94 : Math.min(atmosphere.clouds, 0.43);
      }
      sky.setTownWeather(atmosphere);
      streets.update(seconds);
      lamps.update(atmosphere.day, seconds);
      return atmosphere.rain;
    },
  };
}
