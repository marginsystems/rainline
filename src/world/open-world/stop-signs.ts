import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { indexRoads, nearestRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import { STREET_CROSSING } from '../../../sim/world/town.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { bindFixtureInstance, breakawayPost } from './fixture-view.ts';

export const STOP_SIGNS = {
  postWidth: 0.09,
  panelWidth: 0.72,
  url: 'models/scenery/stop-signs.glb',
  shadowUrl: 'models/scenery/stop-sign-shadow.png',
  bladesUrl: 'textures/street-blades.webp',
  names: [
    'Cross Creek Ave', 'Webb Way', 'Main St', 'Civic Center Way', 'Rambla Ave', 'Surfrider St',
    'Colony Rd', 'Sunset Blvd', 'Topanga St', 'Canyon Crest Dr', 'Harbor Blvd', 'Pacific Coast Hwy',
  ],
  abbreviations: [[' Highway', ' Hwy'], [' Street', ' St'], [' Boulevard', ' Blvd'], [' Avenue', ' Ave'], [' Road', ' Rd'], [' Drive', ' Dr']],
  bladeRow: 168,
  bladeAtlasHeight: 2048,
  bladeSpareV: 2032 / 2048,
  bladeSpareU: 0.5,
  boxFaceVertexStart: 16,
  blade: [0.91, 0.15, 0.012],
  poleTop: 3.3,
  bladeLift: [0.1, 0.27],
  variants: 2,
  junctionReach: 15,
  junctionSpread: 20,
  setback: 2.1,
  roadClearance: 1,
  fromCurb: 0.72,
  sink: 0.01,
  shadowReach: 2.4,
  shadowLift: 0.006,
  shadowOpacity: 0.6,
  chunkMetres: 200,
} as const;

export interface Junction {
  readonly road: Road;
  readonly other: Road;
  readonly index: number;
}

export interface StopSign {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly variant: number;
  readonly blades: readonly (readonly [number, number])[];
}

export function bladeRow(name: string): number {
  const short = STOP_SIGNS.abbreviations.reduce((text, [long, abbreviation]) => text.replace(long, abbreviation), name);
  return STOP_SIGNS.names.findIndex((entry) => entry === short);
}

export function streetJunctions(world: World, road: Road): Junction[] {
  const others = indexRoads(world.roads.filter((other) => other !== road && other.kind !== 'pier'));
  const junctions: { other: Road; index: number; lateral: number }[] = [];
  road.samples.forEach((sample, index) => {
    const hit = nearestRoad(others, sample.x, sample.z, STOP_SIGNS.junctionReach);
    if (!hit || Math.abs(hit.lateral) >= hit.road.halfWidth) return;
    const last = junctions.at(-1);
    const near = last && Math.abs(index - last.index) * road.spacing < STOP_SIGNS.junctionSpread;
    if (!near) junctions.push({ other: hit.road, index, lateral: Math.abs(hit.lateral) });
    else if (last.other === hit.road && Math.abs(hit.lateral) < last.lateral) junctions[junctions.length - 1] = { other: hit.road, index, lateral: Math.abs(hit.lateral) };
  });
  return junctions.map(({ other, index }) => ({ road, other, index }));
}

export function planStopSigns(world: World): StopSign[] {
  const signs: StopSign[] = [];
  for (const road of world.roads.filter((candidate) => candidate.kind === 'street')) {
    const neighbours = indexRoads(world.roads.filter((candidate) => candidate !== road));
    const blocked = (x: number, z: number): boolean => {
      const hit = nearestRoad(neighbours, x, z, STOP_SIGNS.junctionReach);
      return !!hit && Math.abs(hit.lateral) < hit.road.halfWidth + STOP_SIGNS.roadClearance;
    };
    for (const { other, index } of streetJunctions(world, road)) {
      const centre = roadSample(road, index);
      const crossing = nearestRoad(indexRoads([other]), centre.x, centre.z, STOP_SIGNS.junctionReach);
      const across = crossing ? roadSample(other, crossing.index) : centre;
      const own = bladeRow(road.name), cross = bladeRow(other.name);
      let named = false;
      for (const direction of [1, -1]) {
        const s = centre.s - direction * (other.halfWidth + STOP_SIGNS.setback);
        if (s < 0 || s > road.length) continue;
        const frame = roadSample(road, Math.round(s / road.spacing));
        const hx = direction * frame.tx, hz = direction * frame.tz;
        const lateral = road.halfWidth + STOP_SIGNS.fromCurb;
        const x = frame.x - hz * lateral, z = frame.z + hx * lateral;
        if (blocked(x, z)) continue;
        const blades: (readonly [number, number])[] = !named && own >= 0 && cross >= 0
          ? [[own, Math.atan2(-frame.tz, frame.tx)], [cross, Math.atan2(-across.tz, across.tx)]]
          : [];
        named = named || blades.length > 0;
        signs.push({ x, z, y: STREET_CROSSING.walkY - STOP_SIGNS.sink, yaw: Math.atan2(-hx, -hz), variant: signs.length % STOP_SIGNS.variants, blades });
      }
    }
  }
  return signs;
}

export function bladeGeometry(row: number): THREE.BufferGeometry {
  const [length, height, depth] = STOP_SIGNS.blade;
  const geometry = new THREE.BoxGeometry(length, height, depth);
  const uv = geometry.getAttribute('uv');
  const bottom = (row * STOP_SIGNS.bladeRow) / STOP_SIGNS.bladeAtlasHeight;
  const top = ((row + 1) * STOP_SIGNS.bladeRow) / STOP_SIGNS.bladeAtlasHeight;
  for (let i = 0; i < uv.count; i++) {
    if (i >= STOP_SIGNS.boxFaceVertexStart) uv.setXY(i, uv.getX(i), bottom + (top - bottom) * uv.getY(i));
    else uv.setXY(i, STOP_SIGNS.bladeSpareU, STOP_SIGNS.bladeSpareV);
  }
  return geometry;
}

function placement(sign: StopSign, target: THREE.Matrix4, lift = 0, scale = 1): THREE.Matrix4 {
  const spin = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), sign.yaw);
  return target.compose(new THREE.Vector3(sign.x, sign.y + lift, sign.z), spin, new THREE.Vector3(scale, 1, scale));
}

export function chunkSigns(signs: readonly StopSign[]): StopSign[][] {
  const cells = new Map<string, StopSign[]>();
  for (const sign of signs) {
    const key = `${Math.floor(sign.x / STOP_SIGNS.chunkMetres)},${Math.floor(sign.z / STOP_SIGNS.chunkMetres)}`;
    cells.set(key, [...(cells.get(key) ?? []), sign]);
  }
  return [...cells.values()];
}

export function buildStopSigns(world: World): { group: THREE.Group; overlays: THREE.Object3D[] } {
  const signs = planStopSigns(world);
  const group = new THREE.Group();
  group.name = 'Stop signs';
  if (!signs.length) return { group, overlays: [] };
  const groundShadows = new Map<StopSign, { mesh: THREE.InstancedMesh; index: number }>();
  const matrix = new THREE.Matrix4();
  const shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({
    color: 0x000000, map: new THREE.TextureLoader().load(STOP_SIGNS.shadowUrl), transparent: true,
    opacity: STOP_SIGNS.shadowOpacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }), signs.length);
  signs.forEach((sign, index) => {
    shadows.setMatrixAt(index, placement(sign, matrix, STOP_SIGNS.sink + STOP_SIGNS.shadowLift, STOP_SIGNS.shadowReach));
    groundShadows.set(sign, { mesh: shadows, index });
  });
  shadows.computeBoundingSphere();
  shadows.layers.set(UNREFLECTED_LAYER);
  group.add(shadows);
  const atlas = new THREE.TextureLoader().load(STOP_SIGNS.bladesUrl);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  const bladeMaterial = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.45 });
  const cells = chunkSigns(signs);
  const byVariant = Array.from({ length: STOP_SIGNS.variants }, (_, variant) => cells.map((cell) => cell.filter((sign) => sign.variant === variant)).filter((cell) => cell.length));
  void new GLTFLoader().loadAsync(STOP_SIGNS.url).then(({ scene }) => {
    scene.updateMatrixWorld(true);
    const placed = new THREE.Matrix4();
    const fixtures = new Map<StopSign, ReturnType<typeof breakawayPost>>();
    const fixtureFor = (sign: StopSign) => {
      let pair = fixtures.get(sign);
      if (!pair) {
        pair = breakawayPost(world.roadside, sign, STOP_SIGNS.postWidth, STOP_SIGNS.poleTop, STOP_SIGNS.panelWidth);
        fixtures.set(sign, pair);
        const shadow = groundShadows.get(sign);
        if (shadow) bindFixtureInstance(pair.fixture, null, shadow.mesh, shadow.index);
      }
      return pair;
    };

    scene.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const owner = part.parent && /StopPost\d$/.test(part.parent.name) ? part.parent.name : part.name;
      for (const members of byVariant[Number(/(\d+)$/.exec(owner)?.[1] ?? '-1')] ?? []) {
        const batch = new THREE.InstancedMesh(part.geometry, part.material, members.length);
        members.forEach((sign, index) => {
          batch.setMatrixAt(index, placed.multiplyMatrices(placement(sign, matrix), part.matrixWorld));
          const { fixture, part: body } = fixtureFor(sign);
          bindFixtureInstance(fixture, body, batch, index);
        });
        batch.computeBoundingSphere();
        batch.castShadow = true;
        batch.receiveShadow = true;
        group.add(batch);
      }
    });
    const blades = new Map<number, { sign: StopSign; yaw: number; level: number }[]>();
    for (const sign of signs) {
      sign.blades.forEach(([row, yaw], level) => {
        const placements = blades.get(row) ?? [];
        placements.push({ sign, yaw, level });
        blades.set(row, placements);
      });
    }
    for (const [row, placements] of blades) {
      const mesh = new THREE.InstancedMesh(bladeGeometry(row), bladeMaterial, placements.length);
      placements.forEach(({ sign, yaw, level }, index) => {
        const y = sign.y + STOP_SIGNS.poleTop + (STOP_SIGNS.bladeLift[level] ?? 0);
        mesh.setMatrixAt(index, placed.makeRotationY(yaw).setPosition(sign.x, y, sign.z));
        const { fixture, part } = fixtureFor(sign);
        bindFixtureInstance(fixture, part, mesh, index);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }).catch((error: unknown) => console.warn('Could not load stop signs.', error));
  return { group, overlays: [shadows] };
}
