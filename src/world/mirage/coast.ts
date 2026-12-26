import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, mod } from '../../../sim/math.ts';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { surfaceMaps } from '../surfaces.ts';
import type { MirageAssets } from './assets.ts';
import { takesLight } from './baked.ts';
import { buildBarrier } from './barrier.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { buildFlora } from './flora.ts';
import { glslVector } from './glsl.ts';
import { withFlowerBanks } from './flower-banks.ts';
import { clearHill } from './clearings.ts';
import { LAND, layeredNoise, VERGE, vergeHeight } from './ground-plan.ts';
import { buildLand, GROUND_PARS, groundLaid, horizonOf } from './land.ts';
import { mouthBanks, withMouthDress } from './mouth-slope.ts';
import { muralTexture, MURALS } from './murals.ts';
import { mayOpen } from './openings.ts';
import { extrude, type ProfilePoint } from './place.ts';
import { buildRoadside } from './roadside.ts';
import { withEdgePlants } from './roadside-plants.ts';
import { withSlopePlants } from './slope-plants.ts';
import { buildRocks } from './rocks.ts';
import { buildScree } from './scree.ts';
import { buildPoles } from './poles.ts';
import { buildTown } from './town.ts';
import { buildTownLife } from './town-life.ts';
import { withTownPlants } from './town-plants.ts';
import { buildTunnelFront } from './tunnel-front.ts';
import { buildVineyard } from './vineyard.ts';
import { ROCK_WALL, wallTop } from './wall.ts';

const LAP = 2595.64;

export const COAST = {
  harbourUntil: 1868,
  plaster: [1.34, 1.04, 0.74],
  weathered: [0.67, 0.76, 0.89],
  stone: [1.42, 1.2, 0.94],
  wall: { lateral: 12.98, lean: 0.05, thick: 0.62, coping: [0.12, 0.13], step: 1.5, rises: [-0.4, 0.2, 0.5, 1, 1.75, 2.7, 3.6] },
  verge: { ...VERGE, step: 1.2, points: 9, ragged: 0.8 },
} as const;

export const BANK = {
  spans: [[1872, LAP + LAND.terracesFrom + 4], [LAP + LAND.terracesTo - 4, LAP + STATION.tunnelFrom], [STATION.tunnelTo, 930]],
  from: 14.7, to: 17.9, rough: 1.5, step: 1.4,
  shares: [0, 0.18, 0.36, 0.54, 0.7, 0.86, 1],
} as const;

type Tint = readonly [number, number, number];
const shade = (tint: Tint): THREE.Color => new THREE.Color().setRGB(...tint);
const float = (value: number): string => Number.isInteger(value) ? value.toFixed(1) : String(value);

export interface CoastView {
  readonly group: THREE.Group;
  readonly unshaded: THREE.Object3D[];
  update(station: number, visible: boolean, at: Facing): void;
}

function strip(track: Track, from: number, to: number, lateral: number, low: number, high: number, atlas: readonly [number, number]): THREE.BufferGeometry {
  const geometry = extrude(track, from, to, 2, [{ lateral, y: low }, { lateral, y: high }]), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp((uv.getY(i) - from) / (to - from), 0, 1), i % 2 === 0 ? atlas[0] : atlas[1]);
  return geometry;
}

const WALL_WEAR = `float wallBase = vMapUv.x * 4.0;
float wallCloud = texture2D(map, vMapUv * 0.11).g, wallPatch = texture2D(map, vMapUv * 0.37 + 0.4).g, wallStreak = texture2D(map, vec2(vMapUv.y * 0.9, vMapUv.x * 0.06)).g;
diffuseColor.rgb *= ${glslVector(COAST.weathered)} * (0.74 + 0.5 * wallCloud);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.25, 0.17) * (0.7 + 0.6 * wallPatch), clamp(smoothstep(0.52, 0.7, wallStreak) * 0.5 + (1.0 - smoothstep(0.0, 1.1, vMirage.y - wallFoot + (wallPatch - 0.5) * 1.4)) * 0.62, 0.0, 0.85));`;

export function wallFace(): ProfilePoint[] {
  const { lateral, lean, coping: [, tall], rises } = COAST.wall, foot = rises[0], top = LAND.terraceTop - tall;
  return [...rises, top].map((y) => ({ lateral: lateral + lean * (y - foot) / (top - foot), y }));
}

function wallCoping(): ProfilePoint[] {
  const { lateral, lean, thick, coping: [out, tall] } = COAST.wall, top = LAND.terraceTop;
  return [{ lateral: lateral + lean, y: top - tall }, { lateral: lateral + lean - out, y: top - tall + 0.01 }, { lateral: lateral + lean - out, y: top - 0.03 }, { lateral: lateral + lean - out + 0.03, y: top }, { lateral: lateral + thick, y: top + 0.02 }, { lateral: lateral + thick + 0.02, y: top - 0.7 }];
}

export function plasterWall(track: Track): THREE.BufferGeometry {
  const { step } = COAST.wall, from = LAND.terracesFrom - 1, to = LAND.terracesTo + 1, coping = extrude(track, from, to, step, wallCoping()).toNonIndexed();
  coping.computeVertexNormals();
  coping.setIndex(Array.from({ length: coping.getAttribute('position').count }, (_, i) => i));
  const wall = mergeGeometries([extrude(track, from, to, step, wallFace()), coping]), along = wall.getAttribute('uv');
  return wall.setAttribute('aFoot', new THREE.BufferAttribute(Float32Array.from({ length: along.count }, (_, i) => roadLift(along.getY(i))), 1));
}

export function bankProfile(station: number): ProfilePoint[] {
  const top = wallTop(mod(station, LAP)) - ROCK_WALL.lip;
  return BANK.shares.map((share, k) => {
    const crag = (layeredNoise(station * 0.16, k * 1.7, 3) - 0.5) * BANK.rough * Math.sin(share * Math.PI);
    return { lateral: BANK.from + (BANK.to - BANK.from) * share + crag, y: -0.6 + (top + 0.6) * Math.min(1, share * 1.06) + crag * 0.6 };
  });
}

export function buildCoast(track: Track, shared: MirageUniforms, assets: MirageAssets): CoastView {
  const group = new THREE.Group(), unshaded: THREE.Object3D[] = [];
  const add = (mesh: THREE.Mesh, key: string, shadow = true): THREE.Mesh => {
    takesLight(mesh, { key });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.layers.set(UNREFLECTED_LAYER);
    mesh.layers.enable(WATER_LAYER);
    group.add(mesh);
    unshaded.push(mesh);
    return mesh;
  };
  const dress = withMouthDress(track, assets.land.geometry, assets.dress);
  const mouth = { ...frameAlong(track, STATION.tunnelFrom, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), lift: roadLift(STATION.tunnelFrom) }, horizon = horizonOf(track, assets.land.geometry, mouth);
  const land = buildLand(assets.land, shared, mouth), rocks = buildRocks(assets.rocks, assets.land, dress, shared, horizon), barrier = buildBarrier(track, shared), flora = buildFlora(assets.flora, clearHill(track, withTownPlants(track, withSlopePlants(track, assets.land.geometry, withFlowerBanks(track, withEdgePlants(track, dress))))), shared, horizon), town = buildTown(assets.town, assets.dress, shared, track), life = buildTownLife(assets.town, assets.dress, shared), poles = buildPoles(assets.poles, assets.dress, shared), roadside = buildRoadside(track, shared, assets), scree = buildScree(track, assets.land, shared);
  group.add(land, scree, rocks.group, barrier, flora.group, town.group, life.group, poles.group, roadside.group);
  unshaded.push(land, scree, rocks.group, barrier, flora.group, town.group, life.group, poles.group, roadside.group);
  add(buildVineyard(track, assets.land, shared), 'terraces');

  const plaster = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('stucco', 1 / 4), color: shade(COAST.plaster), roughness: 1, side: THREE.DoubleSide }), shared, 'plaster', {
    family: 'walls', baked: true, vertex: { declare: 'attribute float aFoot;\nvarying float vFoot;', body: 'vFoot = aFoot;' }, declare: 'varying float vFoot;', fragment: `float wallFoot = vFoot;\n${WALL_WEAR}`,
  });
  add(new THREE.Mesh(plasterWall(track), plaster), 'plaster');

  const paintings: THREE.BufferGeometry[] = [];
  let next: number = LAND.terracesFrom + 3;
  MURALS.forEach((mural, i) => {
    paintings.push(strip(track, next, next + mural.metres, COAST.wall.lateral - 0.012, 0.36, LAND.terraceTop - 0.34, [1 - (i + 1) / MURALS.length, 1 - i / MURALS.length]));
    next += mural.metres + 1.2;
  });
  add(new THREE.Mesh(mergeGeometries(paintings), finish(new THREE.MeshStandardMaterial({ map: muralTexture(), normalMap: surfaceMaps('stucco', 1).normalMap, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), shared, 'murals', { family: 'painted', baked: true })), 'murals', false);

  add(new THREE.Mesh(mergeGeometries([...BANK.spans.map(([from, to]) => extrude(track, from, to, BANK.step, bankProfile)), ...mouthBanks(track, assets.land.geometry)]), finish(new THREE.MeshStandardMaterial({ roughness: 0.97, side: THREE.DoubleSide }), shared, 'bank', {
    family: 'slopes', world: 'both', probes: true, uniforms: assets.land.ground, declare: GROUND_PARS,
    normal: `vec3 bankUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
bankUp *= bankUp.y < 0.0 ? -1.0 : 1.0;
Ground face = groundAt(vMirage, bankUp, vec3(0.8 * (1.0 - smoothstep(0.7, 0.95, bankUp.y)), 0.5, 0.2), length(vViewPosition));
diffuseColor.rgb = face.colour;
normal = normalize((viewMatrix * vec4(face.up, 0.0)).xyz);
nonPerturbedNormal = normalize((viewMatrix * vec4(bankUp, 0.0)).xyz);
${DAY_FILL_GLSL}`,
  })), 'bank');

  const { verge } = COAST, spans: readonly (readonly [number, number])[] = [[COAST.harbourUntil, LAP + STATION.tunnelFrom], [STATION.tunnelTo, 930]];
  const slope = Array.from({ length: verge.points }, (_, i) => {
    const lateral = verge.from + (verge.to - verge.from) * i / (verge.points - 1);
    return { lateral, y: vergeHeight(lateral) };
  });
  const seaward = [{ lateral: -13.6, y: -0.06 }, { lateral: -12.4, y: 0.05 }, { lateral: -11.6, y: 0.03 }, { lateral: -verge.from, y: verge.lift }];
  const verged = (from: number, to: number, profile: readonly ProfilePoint[]): THREE.BufferGeometry => {
    const made = extrude(track, from, to, verge.step, profile), across = new Float32Array(made.getAttribute('position').count);
    for (let i = 0; i < across.length; i++) across[i] = Math.abs(profile[i % profile.length]?.lateral ?? 0);
    return made.setAttribute('aAcross', new THREE.BufferAttribute(across, 1));
  };
  const shoulder = add(new THREE.Mesh(mergeGeometries(spans.flatMap(([from, to]) => [verged(from, to, slope), verged(from, to, seaward)])), finish(new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), shared, 'verge', {
    family: 'grounds', world: 'both', probes: true, uniforms: assets.land.ground, vertex: { declare: 'attribute float aAcross;\nvarying float vAcross;', body: 'vAcross = aAcross;' }, declare: `varying float vAcross;\n${GROUND_PARS}`,
    normal: groundLaid({ found: 'groundMask = vec3(0.0, 0.62, 0.26);', dressed: `float edgeGrain = groundLuma(texture2D(tGrass, vMirage.xz / 2.1).rgb) * 2.2 + groundLuma(texture2D(tSoil, vMirage.xz / 9.0).rgb) * 1.6;
if (vAcross < ${float(verge.from)} + edgeGrain * ${float(verge.ragged)}) discard;` }),
  })), 'verge', false);
  mayOpen(track, shoulder, 'coast');

  const front = buildTunnelFront(track, shared, assets.land);
  add(front.stone, 'headwall');
  add(front.plates, 'front-plates');

  return {
    group, unshaded,
    update(station, visible, at) {
      barrier.visible = roadside.group.visible = visible;
      poles.group.visible = life.group.visible = visible || station > STATION.rampTo;
      rocks.update(at);
      flora.update(at);
      town.update(at);
      if (life.group.visible) life.update(at);
      poles.update(at);
      if (visible) roadside.update(at);
    },
  };
}
