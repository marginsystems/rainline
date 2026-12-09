import * as THREE from 'three';
import { onAnyRoad, roadSample, type Road } from '../../../sim/world/roads.ts';
import type { World } from '../../../sim/world/world.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { seededRandom } from '../random.ts';
import { bindFixtureInstance, breakawayPost } from './fixture-view.ts';
import { hillsHeightAt } from './lush-grass.ts';

export const CANYON_SIGNS = {
  seed: 941,
  curveUrl: 'textures/sign-curve.png',
  speedUrl: 'textures/sign-speed.png',
  window: 22,
  turnAt: 0.42,
  lead: [55, 75],
  minGap: 90,
  setback: 2.3,
  sign: 1.08,
  plaque: 0.47,
  signCentre: 2.05,
  plaqueCentre: 1.3,
  postSize: [0.055, 0.032],
  postSink: 0.45,
  postGap: 0.03,
  backGap: 0.004,
  fadeBlue: 0.97,
  lean: 0.035,
  twist: 0.12,
  fade: [0.78, 1],
  postColour: 0x8b8e8a,
  backColour: [0.15, 0.155, 0.155],
  roadMargin: 0.4,
} as const;

export interface CurveSign {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly lean: number;
  readonly right: boolean;
  readonly fade: number;
}

function headingAt(road: Road, s: number): readonly [number, number] {
  const sample = roadSample(road, Math.round(s / road.spacing));
  return [sample.tx, sample.tz];
}

export function turnOver(road: Road, s: number): number {
  const [ax, az] = headingAt(road, s - CANYON_SIGNS.window);
  const [bx, bz] = headingAt(road, s + CANYON_SIGNS.window);
  return Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
}

export interface Bend {
  readonly from: number;
  readonly to: number;
  readonly right: boolean;
}

export function bendsOf(road: Road): Bend[] {
  const bends: Bend[] = [];
  let open: { from: number; sign: number } | null = null;
  const step = road.spacing * 2;
  for (let s = CANYON_SIGNS.window; s <= road.length - CANYON_SIGNS.window; s += step) {
    const turn = turnOver(road, s);
    const sign = Math.abs(turn) >= CANYON_SIGNS.turnAt ? Math.sign(turn) : 0;
    if (open && sign !== open.sign) {
      bends.push({ from: open.from, to: s, right: open.sign > 0 });
      open = null;
    }
    if (!open && sign !== 0) open = { from: s, sign };
  }
  if (open) bends.push({ from: open.from, to: road.length - CANYON_SIGNS.window, right: open.sign > 0 });
  return bends;
}

function signFor(world: World, road: Road, at: number, travel: number, right: boolean, random: () => number): CurveSign | null {
  if (at < 0 || at > road.length) return null;
  const sample = roadSample(road, Math.round(at / road.spacing));
  const fx = sample.tx * travel, fz = sample.tz * travel;
  const lateral = road.halfWidth + CANYON_SIGNS.setback;
  const x = sample.x - fz * lateral, z = sample.z + fx * lateral;
  if (onAnyRoad(world.index, x, z, CANYON_SIGNS.roadMargin)) return null;
  return {
    x, z,
    y: hillsHeightAt(world.mounds, x, z),
    yaw: Math.atan2(-fx, -fz) + (random() - 0.5) * CANYON_SIGNS.twist,
    lean: (random() - 0.5) * CANYON_SIGNS.lean,
    right,
    fade: CANYON_SIGNS.fade[0] + random() * (CANYON_SIGNS.fade[1] - CANYON_SIGNS.fade[0]),
  };
}

export function planCanyonSigns(world: World): CurveSign[] {
  const random = seededRandom(world.map.seed + CANYON_SIGNS.seed);
  const signs: CurveSign[] = [];
  const lead = (): number => CANYON_SIGNS.lead[0] + random() * (CANYON_SIGNS.lead[1] - CANYON_SIGNS.lead[0]);
  for (const road of world.roads.filter((candidate) => candidate.kind === 'canyon')) {
    const bends = bendsOf(road);
    bends.forEach((bend, index) => {
      const before = bends[index - 1], after = bends[index + 1];
      if (!before || bend.from - before.to > CANYON_SIGNS.minGap) {
        const sign = signFor(world, road, bend.from - lead(), 1, bend.right, random);
        if (sign) signs.push(sign);
      }
      if (!after || after.from - bend.to > CANYON_SIGNS.minGap) {
        const sign = signFor(world, road, bend.to + lead(), -1, !bend.right, random);
        if (sign) signs.push(sign);
      }
    });
  }
  return signs;
}

function frame(sign: CurveSign): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(sign.x, sign.y, sign.z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(sign.lean, sign.yaw, 0, 'YXZ')),
    new THREE.Vector3(1, 1, 1),
  );
}

function panelTexture(url: string): THREE.Texture {
  const map = new THREE.TextureLoader().load(url);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

function panelMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.5, metalness: 0 });
}

function backMaterial(map: THREE.Texture): THREE.MeshStandardMaterial {
  const material = panelMaterial(map);
  material.roughness = 0.62;
  material.metalness = 0.3;
  material.customProgramCacheKey = () => 'malibu-sign-back';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
diffuseColor.rgb = vec3(${CANYON_SIGNS.backColour.join(', ')});`);
  };
  return material;
}

function mirrored(geometry: THREE.PlaneGeometry): THREE.PlaneGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
  return geometry;
}

function batch(geometry: THREE.BufferGeometry, material: THREE.Material, matrices: readonly THREE.Matrix4[], colours?: readonly number[]): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  matrices.forEach((matrix, index) => {
    mesh.setMatrixAt(index, matrix);
    const fade = colours?.[index];
    if (fade !== undefined) mesh.setColorAt(index, new THREE.Color(fade, fade, fade * CANYON_SIGNS.fadeBlue));
  });
  mesh.computeBoundingSphere();
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  return mesh;
}

export function buildCanyonSigns(world: World): THREE.Group {
  const signs = planCanyonSigns(world);
  const group = new THREE.Group();
  group.name = 'Latigo curve signs';
  if (!signs.length) return group;
  const { sign: size, plaque, signCentre, plaqueCentre, postSize, postSink, postGap, backGap } = CANYON_SIGNS;
  const at = (sign: CurveSign, y: number, z: number, turn = 0): THREE.Matrix4 =>
    frame(sign).multiply(new THREE.Matrix4().makeTranslation(0, y, z)).multiply(new THREE.Matrix4().makeRotationY(turn));
  const height = signCentre + size * 0.3 + postSink;
  const fixtures = new Map(signs.map((sign) => [sign, breakawayPost(world.roadside, sign, postSize[0], height - postSink, size, size, signCentre - size / 2)]));
  const add = (members: readonly CurveSign[], mesh: THREE.InstancedMesh): void => {
    members.forEach((sign, index) => {
      const pair = fixtures.get(sign);
      if (pair) bindFixtureInstance(pair.fixture, pair.part, mesh, index);
    });
    group.add(mesh);
  };
  const fronts = (right: boolean): CurveSign[] => signs.filter((sign) => sign.right === right);
  const curveMap = panelTexture(CANYON_SIGNS.curveUrl);
  const speedMap = panelTexture(CANYON_SIGNS.speedUrl);
  for (const right of [true, false]) {
    const chosen = fronts(right);
    if (!chosen.length) continue;
    const face = new THREE.PlaneGeometry(size, size);
    add(chosen, batch(right ? face : mirrored(face), panelMaterial(curveMap), chosen.map((sign) => at(sign, signCentre, postGap)), chosen.map((sign) => sign.fade)));
  }
  add(signs, batch(new THREE.PlaneGeometry(plaque, plaque), panelMaterial(speedMap), signs.map((sign) => at(sign, plaqueCentre, postGap)), signs.map((sign) => sign.fade)));
  add(signs, batch(new THREE.PlaneGeometry(size, size), backMaterial(curveMap), signs.map((sign) => at(sign, signCentre, postGap - backGap, Math.PI))));
  add(signs, batch(new THREE.PlaneGeometry(plaque, plaque), backMaterial(speedMap), signs.map((sign) => at(sign, plaqueCentre, postGap - backGap, Math.PI))));
  const post = new THREE.BoxGeometry(postSize[0], height, postSize[1]).translate(0, height / 2 - postSink, 0);
  add(signs, batch(post, new THREE.MeshStandardMaterial({ color: CANYON_SIGNS.postColour, metalness: 0.6, roughness: 0.5 }), signs.map((sign) => frame(sign))));
  return group;
}
