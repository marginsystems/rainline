import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp } from '../../../sim/math.ts';
import { roadLift, STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import type { MirageAssets } from './assets.ts';
import { takesLight } from './baked.ts';
import { buildBarrier } from './barrier.ts';
import type { Facing } from './facing.ts';
import { finish, type MirageUniforms } from './finish.ts';
import { DAY_FILL_GLSL } from './day-fill.ts';
import { buildFlora } from './flora.ts';
import { headlandHeight, LAND, layeredNoise, VERGE, vergeHeight } from './ground-plan.ts';
import { buildLand, GROUND_PARS } from './land.ts';
import { muralTexture, MURALS } from './murals.ts';
import { extrude, type ProfilePoint } from './place.ts';
import { buildRoadside } from './roadside.ts';
import { withEdgePlants } from './roadside-plants.ts';
import { withSlopePlants } from './slope-plants.ts';
import { buildRocks } from './rocks.ts';
import { tunnelProfile } from './tunnel.ts';
import { buildPoles } from './poles.ts';
import { buildTown } from './town.ts';
import { buildTownLife } from './town-life.ts';
import { buildVineyard } from './vineyard.ts';
import { ROCK_WALL, wallTop } from './wall.ts';

const LAP = 2595.64;

export const COAST = {
  harbourUntil: 1868,
  plaster: [1.34, 1.04, 0.74],
  stone: [1.42, 1.2, 0.94],
  wall: { lateral: 12.98, lean: 0.05, thick: 0.62, coping: [0.12, 0.13], step: 1.5 },
  verge: { ...VERGE, step: 1.2, points: 9, ragged: 0.8 },
  headland: [44, 30, 20, 15, 11, 6, 0, -6, -11, -15, -20, -28, -38],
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

export function turnedOut(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const attribute of Object.values(geometry.attributes)) {
    const held = Array.from({ length: attribute.itemSize }, () => 0);
    for (let i = 0; i < attribute.count; i += 3) {
      held.forEach((_, k) => { held[k] = attribute.getComponent(i + 1, k); });
      held.forEach((_, k) => attribute.setComponent(i + 1, k, attribute.getComponent(i + 2, k)));
      held.forEach((value, k) => attribute.setComponent(i + 2, k, value));
    }
  }
  return geometry;
}

export function headwall(track: Track, station: number, facing: number): THREE.BufferGeometry {
  const lift = roadLift(station), outline = new THREE.Shape(), laterals = COAST.headland.filter((lateral) => lateral <= 40);
  outline.moveTo(laterals[0] ?? 0, -4);
  for (const lateral of laterals) outline.lineTo(lateral, headlandHeight(lateral, station) + 0.2);
  outline.lineTo(laterals[laterals.length - 1] ?? 0, -27);
  outline.lineTo(-16, -27);
  outline.lineTo(-16, -4);
  const mouth = new THREE.Path();
  tunnelProfile(0.1).forEach((point, i) => i === 0 ? mouth.moveTo(point.lateral, lift - 1) : mouth.lineTo(point.lateral, Math.max(-1, point.y) + lift));
  outline.holes.push(mouth);
  const face = new THREE.ExtrudeGeometry(outline, { depth: 1.3, bevelEnabled: false });
  const at = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(at.nx, 0, at.nz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(at.tx * facing, 0, at.tz * facing)).setPosition(at.x, 0, at.z);
  return basis.determinant() < 0 ? turnedOut(face.applyMatrix4(basis)) : face.applyMatrix4(basis);
}

function strip(track: Track, from: number, to: number, lateral: number, low: number, high: number, atlas: readonly [number, number]): THREE.BufferGeometry {
  const geometry = extrude(track, from, to, 2, [{ lateral, y: low }, { lateral, y: high }]), uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, clamp((uv.getY(i) - from) / (to - from), 0, 1), i % 2 === 0 ? atlas[0] : atlas[1]);
  return geometry;
}

export const HEADWALL = { colour: 'mirage/roadside/wall-colour.webp', normal: 'mirage/roadside/wall-normal.webp', metres: 3.6, relief: 1.7, tint: [1.06, 0.92, 0.76], leaf: [[0.026, 0.038, 0.012], [0.082, 0.1, 0.034]], drip: [0.12, 0.095, 0.07] } as const;

const HEADWALL_WEAR = `vec2 facePlan = vMapUv * ${HEADWALL.metres.toFixed(1)};
float faceCloud = texture2D(map, facePlan * 0.031 + 0.2).g, facePatch = texture2D(tIvy, facePlan * vec2(0.021, 0.012) + 0.7).g, faceFine = texture2D(tIvy, facePlan * 0.42).g, faceStreak = texture2D(map, vec2(facePlan.x * 0.17, facePlan.y * 0.009)).g;
diffuseColor.rgb *= 0.56 + 1.0 * faceCloud;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${HEADWALL.drip.join(', ')}), smoothstep(0.24, 0.42, faceStreak) * 0.62);
float faceIvy = smoothstep(0.0, 0.14, (facePatch - 0.3) * 1.1 + (faceFine - 0.3) * 0.6 - 0.2 + 0.3 * smoothstep(9.0, 32.0, facePlan.y));
diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(${HEADWALL.leaf[0].join(', ')}), vec3(${HEADWALL.leaf[1].join(', ')}), clamp(faceFine * 2.2, 0.0, 1.0)), faceIvy * 0.94);
${DAY_FILL_GLSL}`;

const WALL_WEAR = `float wallBase = vMapUv.x * 4.0;
float wallCloud = texture2D(map, vMapUv * 0.11).g, wallPatch = texture2D(map, vMapUv * 0.37 + 0.4).g, wallStreak = texture2D(map, vec2(vMapUv.y * 0.9, vMapUv.x * 0.06)).g;
diffuseColor.rgb *= 0.74 + 0.5 * wallCloud;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.25, 0.17) * (0.7 + 0.6 * wallPatch), clamp(smoothstep(0.52, 0.7, wallStreak) * 0.5 + (1.0 - smoothstep(0.0, 1.1, vMirage.y - wallFoot + (wallPatch - 0.5) * 1.4)) * 0.62, 0.0, 0.85));`;

function wallProfile(): ProfilePoint[] {
  const { lateral, lean, thick, coping } = COAST.wall, top = LAND.terraceTop, [out, tall] = coping;
  return [{ lateral, y: -0.4 }, { lateral: lateral + lean, y: top - tall }, { lateral: lateral + lean - out, y: top - tall + 0.01 }, { lateral: lateral + lean - out, y: top - 0.03 }, { lateral: lateral + lean - out + 0.03, y: top }, { lateral: lateral + thick, y: top + 0.02 }, { lateral: lateral + thick + 0.02, y: top - 0.7 }];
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
  const land = buildLand(assets.land, shared, { ...frameAlong(track, STATION.tunnelFrom, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), lift: roadLift(STATION.tunnelFrom) }), rocks = buildRocks(assets.rocks, assets.land, assets.dress, shared), barrier = buildBarrier(track, shared), flora = buildFlora(assets.flora, withSlopePlants(track, assets.land.geometry, withEdgePlants(track, assets.dress)), shared), town = buildTown(assets.town, assets.dress, shared), life = buildTownLife(assets.town, assets.dress, shared), poles = buildPoles(assets.poles, assets.dress, shared), roadside = buildRoadside(track, shared, assets);
  group.add(land, rocks.group, barrier, flora.group, town.group, life.group, poles.group, roadside.group);
  unshaded.push(land, rocks.group, barrier, flora.group, town.group, life.group, poles.group, roadside.group);
  add(buildVineyard(track, assets.land, shared), 'terraces');

  const plaster = finish(new THREE.MeshStandardMaterial({ ...surfaceMaps('stucco', 1 / 4), color: shade(COAST.plaster), roughness: 1, side: THREE.DoubleSide }), shared, 'plaster', {
    baked: true, vertex: { declare: 'attribute float aFoot;\nvarying float vFoot;', body: 'vFoot = aFoot;' }, declare: 'varying float vFoot;', fragment: `float wallFoot = vFoot;\n${WALL_WEAR}`,
  });
  const wall = extrude(track, LAND.terracesFrom - 1, LAND.terracesTo + 1, COAST.wall.step, wallProfile()), foot = new Float32Array(wall.getAttribute('position').count), stationOf = wall.getAttribute('uv');
  for (let i = 0; i < foot.length; i++) foot[i] = roadLift(stationOf.getY(i));
  wall.setAttribute('aFoot', new THREE.BufferAttribute(foot, 1));
  const flat = wall.toNonIndexed();
  flat.computeVertexNormals();
  add(new THREE.Mesh(flat, plaster), 'plaster');

  const paintings: THREE.BufferGeometry[] = [];
  let next: number = LAND.terracesFrom + 3;
  MURALS.forEach((mural, i) => {
    paintings.push(strip(track, next, next + mural.metres, COAST.wall.lateral - 0.012, 0.36, LAND.terraceTop - 0.34, [1 - (i + 1) / MURALS.length, 1 - i / MURALS.length]));
    next += mural.metres + 1.2;
  });
  add(new THREE.Mesh(mergeGeometries(paintings), finish(new THREE.MeshStandardMaterial({ map: muralTexture(), normalMap: surfaceMaps('stucco', 1).normalMap, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), shared, 'murals', { baked: true })), 'murals', false);


  const bank = (station: number): ProfilePoint[] => {
    const top = wallTop(station) - ROCK_WALL.lip;
    return BANK.shares.map((share, k) => {
      const crag = (layeredNoise(station * 0.16, k * 1.7, 3) - 0.5) * BANK.rough * Math.sin(share * Math.PI);
      return { lateral: BANK.from + (BANK.to - BANK.from) * share + crag, y: -0.6 + (top + 0.6) * Math.min(1, share * 1.06) + crag * 0.6 };
    });
  };
  add(new THREE.Mesh(mergeGeometries(BANK.spans.map(([from, to]) => extrude(track, from, to, BANK.step, bank))), finish(new THREE.MeshStandardMaterial({ roughness: 0.97, side: THREE.DoubleSide }), shared, 'bank', {
    world: 'both', probes: true, uniforms: assets.land.ground, declare: GROUND_PARS,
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
  add(new THREE.Mesh(mergeGeometries(spans.flatMap(([from, to]) => [verged(from, to, slope), verged(from, to, seaward)])), finish(new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), shared, 'verge', {
    world: 'both', probes: true, uniforms: assets.land.ground, vertex: { declare: 'attribute float aAcross;\nvarying float vAcross;', body: 'vAcross = aAcross;' }, declare: `varying float vAcross;\n${GROUND_PARS}`,
    normal: `Ground edge = groundAt(vMirage, vec3(0.0, 1.0, 0.0), vec3(0.0, 0.62, 0.26), length(vViewPosition));
float edgeGrain = groundLuma(texture2D(tGrass, vMirage.xz / 2.1).rgb) * 2.2 + groundLuma(texture2D(tSoil, vMirage.xz / 9.0).rgb) * 1.6;
if (vAcross < ${float(verge.from)} + edgeGrain * ${float(verge.ragged)}) discard;
diffuseColor.rgb = edge.colour;
normal = normalize((viewMatrix * vec4(edge.up, 0.0)).xyz);
nonPerturbedNormal = normalize(viewMatrix[1].xyz);`,
  })), 'verge', false);

  add(new THREE.Mesh(mergeGeometries([headwall(track, STATION.tunnelFrom, 1), headwall(track, STATION.tunnelTo, -1)]), finish(new THREE.MeshStandardMaterial({ map: tiledTexture(HEADWALL.colour, true, 1 / HEADWALL.metres, 1 / HEADWALL.metres), normalMap: tiledTexture(HEADWALL.normal, false, 1 / HEADWALL.metres, 1 / HEADWALL.metres), normalScale: new THREE.Vector2(HEADWALL.relief, HEADWALL.relief), color: shade(HEADWALL.tint), roughness: 1 }), shared, 'headwall', { baked: true, uniforms: { tIvy: { value: tiledTexture(surfaceUrl('grass', 'diff'), true, 1, 1) } }, declare: 'uniform sampler2D tIvy;', fragment: HEADWALL_WEAR })), 'headwall');

  return {
    group, unshaded,
    update(_station, visible, at) {
      barrier.visible = poles.group.visible = roadside.group.visible = visible;
      rocks.update(at);
      flora.update(at);
      town.update(at);
      life.group.visible = shared.uTurn.value < 1;
      if (life.group.visible) life.update(at);
      poles.update(at);
      if (visible) roadside.update(at);
    },
  };
}
