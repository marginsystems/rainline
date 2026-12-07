import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sampleAt, type Track } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { OCEAN, oceanSurface, oceanWash } from '../ocean.ts';
import { between, seededRandom } from '../random.ts';
import { surfaceMaps, surfaceUrl, tiledTexture } from '../surfaces.ts';
import { forestOf, type Forest, type TreeSpot } from '../trees.ts';
import { COAST, hillHeight, shoreHeight, stations, type Span } from './plan.ts';
import { coastFirGrove } from './fir-grove.ts';
import { beside, boxes, ribbon, type BoxPlacement, type Edge } from './ribbon.ts';
import type { LineSegment } from './thin-line.ts';

export const LAND = {
  groundTileMetres: 5,
  rockTileMetres: 7,
  hillTint: 0x59624f,
  rockTint: 0x6f716d,
  vergeTint: 0x74767a,
  seaSize: 7000,
  shoreSandTint: 0xdeceb0,
  shoreTileMetres: 5.8,
  washLift: 0.016,
  washArcTile: 8,
  treeEveryMetres: 2.6,
  treeNearest: 4.5,
  treeBandMetres: 150,
  treeSize: [0.85, 1.6],
  treeSink: 0.4,
  poleEveryMetres: 46,
  poleBeyondWall: 2.1,
  poleHeight: 10.4,
  poleHeightVariation: 0.82,
  poleLean: 0.17,
  potEvery: 9,
  potY: 7.63,
  potRadius: 0.34,
  potHeight: 0.86,
  potOffset: 0.39,
  potColour: 0x757a76,
  braceSize: [0.32, 0.13, 0.72],
  porcelain: [0.14, 0.22, 0.14],
  porcelainTint: 0x92918a,
  poleRadius: [0.12, 0.17],
  poleColour: 0x4a4038,
  crossarmAt: 9.6,
  crossarmSize: [2.3, 0.12, 0.12],
  wireOffsets: [-1, 0, 1],
  lowWireAt: 7.8,
  wireSag: [0.53, 1.35],
  serviceSagEvery: 13,
  serviceSlump: 0.42,
  wirePieces: 6,
  wireMetres: 0.035,
  wireColour: [0.035, 0.037, 0.04],
} as const;

export interface CoastLand {
  readonly group: THREE.Group;
  readonly forest: Forest;
  readonly wires: LineSegment[];
  readonly overlays: readonly THREE.Object3D[];
}

const profile = (wall: number, side: number, points: readonly (readonly [number, number])[], tileMetres: number): Edge[] => {
  let travelled = 0;
  return points.map((point, i) => {
    const before = points[i - 1];
    if (before) travelled += Math.hypot(point[0] - before[0], point[1] - before[1]);
    return { lateral: side * (wall + point[0]), y: point[1], u: travelled / tileMetres };
  });
};

function hillsideMaterial(): THREE.MeshStandardMaterial {
  const grass = {
    map: tiledTexture(surfaceUrl('grass', 'diff'), true, 1, 1),
    normalMap: tiledTexture(surfaceUrl('grass', 'nor_gl'), false, 1, 1),
  };
  const rock = surfaceMaps('rock');
  const material = new THREE.MeshStandardMaterial({ ...grass, color: LAND.hillTint, roughness: 0.98, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uCliffMap'] = { value: rock.map };
    shader.uniforms['uCliffNormal'] = { value: rock.normalMap };
    shader.uniforms['uCliffRoughness'] = { value: rock.roughnessMap };
    shader.uniforms['uCliffTint'] = { value: new THREE.Color(LAND.rockTint) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vHillsideUp;\nvarying vec3 vHillside;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHillside = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvHillsideUp = abs(normal.y);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vHillsideUp;
varying vec3 vHillside;
uniform sampler2D uCliffMap;
uniform sampler2D uCliffNormal;
uniform sampler2D uCliffRoughness;
uniform vec3 uCliffTint;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
float bands = sin(vHillside.x * 0.14 + vHillside.y * 0.41 + sin(vHillside.z * 0.22) * 2.2) * 0.11;
float rockShare = (1.0 - smoothstep(0.71, 0.85, vHillsideUp + bands)) * 0.9;
vec2 cliffUv = vMapUv * 0.73;
diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 + bands), texture2D(uCliffMap, cliffUv).rgb * uCliffTint, rockShare);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, texture2D(uCliffRoughness, cliffUv).g * 0.95, rockShare);')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace(
        'vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
        'vec3 mapN = mix(texture2D(normalMap, vNormalMapUv).xyz, texture2D(uCliffNormal, cliffUv).xyz, rockShare) * 2.0 - 1.0;',
      ));
  };
  return material;
}

export function buildCoastLand(track: Track, coast: Span, trialFirs = false): CoastLand {
  const group = new THREE.Group();
  const wall = track.wallOffset;
  const random = seededRandom(53);

  const verge = new THREE.Mesh(
    mergeGeometries([1, -1].map((side) => ribbon(track, coast, 4, [{ lateral: side * (wall - 0.1), y: -0.01, u: 0 }, { lateral: side * (wall + 1.7), y: -0.01, u: 0.6 }], 1 / 3))),
    new THREE.MeshStandardMaterial({ ...surfaceMaps('gravel'), color: LAND.vergeTint, roughness: 1, side: THREE.DoubleSide }),
  );
  verge.receiveShadow = true;
  verge.layers.set(UNREFLECTED_LAYER);

  const hill = new THREE.Mesh(
    ribbon(track, coast, 8, profile(wall, 1, COAST.hill, LAND.groundTileMetres), 1 / LAND.groundTileMetres),
    hillsideMaterial(),
  );
  hill.name = 'Hillside';
  verge.name = 'Verge';
  hill.receiveShadow = true;

  const shore = new THREE.Mesh(
    ribbon(track, coast, 8, profile(wall, -1, COAST.shore.filter(([at]) => at <= COAST.beachFrom), LAND.rockTileMetres), 1 / LAND.rockTileMetres),
    new THREE.MeshStandardMaterial({ ...surfaceMaps('rock'), color: LAND.rockTint, roughness: 1, side: THREE.DoubleSide }),
  );
  const beach = new THREE.Mesh(
    ribbon(track, coast, 8, profile(wall, -1, COAST.shore.filter(([at]) => at >= COAST.beachFrom), LAND.shoreTileMetres), 1 / LAND.shoreTileMetres),
    new THREE.MeshStandardMaterial({ ...surfaceMaps('beach_sand'), color: LAND.shoreSandTint, roughness: 0.89, side: THREE.DoubleSide }),
  );
  for (const strip of [shore, beach]) strip.layers.set(UNREFLECTED_LAYER);
  const waterline = wall + COAST.waterline, waterY = COAST.seaLevel + LAND.washLift;
  const wetEdge = Array.from({ length: OCEAN.washRows }, (_, row): Edge => {
    const t = row / (OCEAN.washRows - 1);
    return { lateral: -(waterline + COAST.waveReach * t), y: waterY, u: t };
  });
  const wash = oceanWash(ribbon(track, coast, 8, wetEdge, 1 / LAND.washArcTile));
  const sea = oceanSurface(LAND.seaSize, COAST.seaLevel);
  group.add(verge, hill, shore, beach, sea, wash);

  const spots: TreeSpot[] = [];
  for (const index of stations(track, coast, LAND.treeEveryMetres, 0)) {
    const sample = sampleAt(track, index);
    const outside = LAND.treeNearest + LAND.treeBandMetres * random() * random();
    const lateral = wall + outside;
    spots.push({ x: sample.x + sample.nx * lateral, y: hillHeight(outside) - LAND.treeSink, z: sample.z + sample.nz * lateral, size: between(random, LAND.treeSize[0], LAND.treeSize[1]) });
  }
  const forest = forestOf(spots, 71, trialFirs ? coastFirGrove(spots) : undefined);
  group.add(forest.group);

  const wood = new THREE.MeshStandardMaterial({ map: tiledTexture(surfaceUrl('bark', 'diff'), true, 1, 4), normalMap: tiledTexture(surfaceUrl('bark', 'nor_gl'), false, 1, 4), color: LAND.poleColour, roughness: 1 });
  const poleAt = stations(track, coast, LAND.poleEveryMetres, 20);
  const base = shoreHeight(LAND.poleBeyondWall) - 0.5;
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(LAND.poleRadius[0], LAND.poleRadius[1], 1, 8), wood, poleAt.length);
  const arms: BoxPlacement[] = [], braces: BoxPlacement[] = [], insulators: BoxPlacement[] = [];
  const tops: { x: number; z: number; nx: number; nz: number; offset: number }[] = [];
  const pots: THREE.Vector3[] = [];
  const matrix = new THREE.Matrix4(), origin = new THREE.Vector3(), rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), scale = new THREE.Vector3();
  const utilityRandom = seededRandom(913);
  poleAt.forEach((index, i) => {
    const sample = sampleAt(track, index);
    const lateral = -(wall + LAND.poleBeyondWall);
    const x = sample.x + sample.nx * lateral, z = sample.z + sample.nz * lateral;
    const offset = (utilityRandom() - 0.5) * LAND.poleHeightVariation;
    const height = LAND.poleHeight + offset - base;
    const lean = (utilityRandom() - 0.5) * LAND.poleLean;
    const dx = sample.nx * lean, dz = sample.nz * lean;
    rotation.setFromUnitVectors(up, axis.set(dx, height, dz).normalize());
    poles.setMatrixAt(i, matrix.compose(origin.set(x + dx / 2, base + height / 2, z + dz / 2), rotation, scale.set(1, Math.hypot(height, lean), 1)));
    const toArm = (LAND.crossarmAt + offset - base) / height;
    const arm = beside(sample, lateral, LAND.crossarmAt + offset, LAND.crossarmSize);
    arms.push({ ...arm, x: arm.x + dx * toArm, z: arm.z + dz * toArm });
    tops.push({ x: x + dx * toArm, z: z + dz * toArm, nx: sample.nx, nz: sample.nz, offset });
    for (const wire of LAND.wireOffsets) {
      insulators.push({ ...beside(sample, lateral + wire, LAND.crossarmAt + offset + LAND.porcelain[1] / 2, LAND.porcelain), x: arm.x + dx * toArm + sample.nx * wire, z: arm.z + dz * toArm + sample.nz * wire });
    }
    if (i % LAND.potEvery === 4) {
      braces.push(beside(sample, lateral, LAND.potY + offset, LAND.braceSize));
      const px = x + sample.nx * LAND.potOffset, pz = z + sample.nz * LAND.potOffset;
      pots.push(new THREE.Vector3(px, LAND.potY + offset + LAND.potHeight / 2, pz));
      insulators.push({ x: px, z: pz, y: LAND.potY + offset + LAND.potHeight + LAND.porcelain[1] / 2, size: LAND.porcelain, yaw: 0 });
    }
  });
  poles.instanceMatrix.needsUpdate = true;
  poles.frustumCulled = false;
  poles.castShadow = true;
  const metal = new THREE.MeshStandardMaterial({ color: LAND.potColour, roughness: 0.83, metalness: 0.26 });
  const transformers = new THREE.InstancedMesh(new THREE.CylinderGeometry(LAND.potRadius, LAND.potRadius, LAND.potHeight, 12), metal, pots.length);
  pots.forEach((at, i) => transformers.setMatrixAt(i, matrix.makeTranslation(at.x, at.y, at.z)));
  transformers.instanceMatrix.needsUpdate = true;
  group.add(poles, boxes(arms, wood), boxes(braces, metal), transformers,
    boxes(insulators, new THREE.MeshStandardMaterial({ color: LAND.porcelainTint, roughness: 0.47 })));

  const wires: LineSegment[] = [];
  const strands: readonly (readonly [number, number])[] = [...LAND.wireOffsets.map((offset): [number, number] => [offset, LAND.crossarmAt + 0.12]), [0.2, LAND.lowWireAt]];
  for (let i = 1; i < tops.length; i++) {
    const a = tops[i - 1], b = tops[i];
    if (!a || !b) continue;
    const slack = between(utilityRandom, ...LAND.wireSag);
    for (const [offset, height] of strands) {
      const sag = slack + (height === LAND.lowWireAt && i % LAND.serviceSagEvery === 0 ? LAND.serviceSlump : 0);
      for (let piece = 0; piece < LAND.wirePieces; piece++) {
        const t0 = piece / LAND.wirePieces, t1 = (piece + 1) / LAND.wirePieces;
        const at = (t: number): [number, number, number] => [
          a.x + a.nx * offset + (b.x + b.nx * offset - a.x - a.nx * offset) * t,
          height + a.offset + (b.offset - a.offset) * t - sag * 4 * t * (1 - t),
          a.z + a.nz * offset + (b.z + b.nz * offset - a.z - a.nz * offset) * t,
        ];
        wires.push({ from: at(t0), to: at(t1), width: LAND.wireMetres });
      }
    }
  }
  return { group, forest, wires, overlays: [wash] };
}
