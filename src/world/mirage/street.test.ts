import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createMirageUniforms } from './finish.ts';
import { STREET, streetMaterial, WET_ASPHALT, type GroundKind } from './street.ts';

function fragmentOf(kind: GroundKind): string {
  const material = streetMaterial(createMirageUniforms(), kind), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
}

test('water beside the road lies in long broken patches, not in one band', () => {
  const { pools } = WET_ASPHALT;
  for (const [across, along] of [pools.wide, pools.fine]) assert.ok(1 / along > 1 / across * 5, `${across} ${along}`);
  assert.ok(pools.from[0] > pools.kerb && pools.from[0] < pools.from[1]);
  assert.ok(fragmentOf('asphalt').includes(`step(${STREET.from}.0, vGround.y)`));
});

test('the strip beside the road is as dark as the wet road, and only the asphalt gives up sky for its mirror', () => {
  assert.ok(Math.max(...STREET.asphalt.map((shade, i) => shade * (WET_ASPHALT.soaked[i] ?? 1))) < 0.25);
  assert.ok(WET_ASPHALT.sky[1] < WET_ASPHALT.sky[0] && WET_ASPHALT.sky[0] < 1);
  assert.match(fragmentOf('asphalt'), /radiance \*= mix\(0\.55, 0\.1, puddle \* min\(uStreetGain, 1\.0\)\);/);
  for (const kind of ['kerb', 'slab'] as const) assert.ok(!fragmentOf(kind).includes('puddle * min(uStreetGain'), kind);
});
