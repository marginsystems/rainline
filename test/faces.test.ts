import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../sim/mirage/sky-way.ts';
import { buildFork } from '../src/world/mirage/fork.ts';
import type { LandmarkSite } from '../src/world/mirage/landmarks.ts';
import { buildSkyRamp } from '../src/world/mirage/sky-ramp.ts';
import { buildSlipway } from '../src/world/mirage/slipway.ts';
import { Steelwork } from '../src/world/mirage/steelwork.ts';
import { buildSwell } from '../src/world/mirage/swell.ts';
import { BAKE_WORLD } from '../tools/mirage-plan.ts';

const SPECK = 1e-6, { track, shared } = BAKE_WORLD, site = { track, shared, stage: {} } as unknown as LandmarkSite;

function blindFaces(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), index = geometry.getIndex(), [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], turned = new THREE.Vector3();
  const corners = index ? index.count : position.count;
  if (!normal) return corners / 3;
  let blind = 0;
  for (let i = 0; i + 2 < corners; i += 3) {
    const face = [i, i + 1, i + 2].map((k) => (index ? index.getX(k) : k)), [p = 0, q = 0, r = 0] = face;
    a.fromBufferAttribute(position, p);
    const area = b.fromBufferAttribute(position, q).sub(a).cross(c.fromBufferAttribute(position, r).sub(a)).length() / 2;
    if (!Number.isFinite(area) || (area > SPECK && face.some((corner) => !(turned.fromBufferAttribute(normal, corner).length() > 0.5)))) blind++;
  }
  return blind;
}

const ownLight = ({ material }: THREE.Mesh): boolean => [material].flat().every((each) => each instanceof THREE.ShaderMaterial);

test('every face of the world knows which way it looks, because light on one that does not is a white flash', () => {
  let meshes = 0;
  const seen = new Set<THREE.BufferGeometry>();
  for (const root of [BAKE_WORLD.root, ...[buildFork, buildSkyRamp, buildSlipway, buildSwell].map((build) => build(site).group)]) root.traverse((mesh) => {
    if (!(mesh instanceof THREE.Mesh) || !(mesh.geometry instanceof THREE.BufferGeometry) || seen.has(mesh.geometry)) return;
    seen.add(mesh.geometry);
    meshes++;
    if (ownLight(mesh) && !mesh.geometry.getAttribute('normal')) return;
    assert.equal(blindFaces(mesh.geometry), 0, mesh.name || mesh.parent?.name);
  });
  assert.ok(meshes > 300, `${meshes}`);
});

test('a plate that starts as a point is lit like the rest of it', () => {
  const steel = new Steelwork();
  steel.plate([[0, 0, 0], [0, 0, 0], [1, 0, SKY.climbs - SKY.nose], [-1, 0, SKY.climbs - SKY.nose]], [0, 0.3, 0]);
  const made = steel.geometry(new THREE.Matrix4());
  assert.ok(made.getAttribute('position').count > 0);
  assert.equal(blindFaces(made), 0);
  const nothing = new Steelwork();
  nothing.plate([[0, 0, 0], [0, 0, 0], [1, 0, 0], [2, 0, 0]], [0, 0.3, 0]);
  assert.equal(nothing.corners, 0);
});
