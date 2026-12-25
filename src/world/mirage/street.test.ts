import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mirrorBorder } from '../road-material.ts';
import { createMirageUniforms } from './finish.ts';
import { STREET, streetMaterial, WET_ASPHALT, type GroundKind } from './street.ts';

interface Paved {
  readonly text: string;
  readonly kind: unknown;
}

function paved(): Readonly<Record<GroundKind, Paved>> {
  const shared = createMirageUniforms(), kinds = ['asphalt', 'kerb', 'slab'] as const, materials = kinds.map((kind) => streetMaterial(shared, kind));
  const [asphalt, kerb, slab] = materials.map((material): Paved => {
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return { text: shader.fragmentShader, kind: shader.uniforms.uKind?.value };
  });
  assert.ok(asphalt && kerb && slab);
  return { asphalt, kerb, slab };
}

test('water beside the road lies in long broken patches, not in one band', () => {
  const { pools } = WET_ASPHALT;
  for (const [across, along] of [pools.wide, pools.fine]) assert.ok(1 / along > 1 / across * 5, `${across} ${along}`);
  assert.ok(pools.from[0] > pools.kerb && pools.from[0] < pools.from[1]);
  assert.ok(paved().asphalt.text.includes(`step(${STREET.from}.0, vGround.y)`));
});

test('the strip beside the road and the pavement let the edge of their mirror fade like the road does', () => {
  for (const { text } of Object.values(paved())) assert.ok(text.includes(mirrorBorder('streetBorder', 'streetUv')) && !text.includes('lessThan(streetUv'));
});

test('the strip beside the road is as dark as the wet road, and only the asphalt gives up sky for its mirror', () => {
  assert.ok(Math.max(...STREET.asphalt.map((shade, i) => shade * (WET_ASPHALT.soaked[i] ?? 1))) < 0.25);
  assert.ok(WET_ASPHALT.sky[1] < WET_ASPHALT.sky[0] && WET_ASPHALT.sky[0] < 1);
  const { asphalt, kerb, slab } = paved(), [, whose] = /if \(uKind == (\d+)\) \{\nradiance \*= mix\(0\.55, 0\.1, puddle \* min\(uStreetGain, 1\.0\)\);\n\}/.exec(asphalt.text) ?? [];
  assert.equal(Number(whose), asphalt.kind);
  assert.equal(new Set([asphalt.kind, kerb.kind, slab.kind]).size, 3);
});

test('asphalt, kerb and slab are one shader text, and only numbers and three short lines tell them apart', () => {
  const { asphalt, kerb, slab } = paved();
  assert.equal(asphalt.text, kerb.text);
  assert.equal(asphalt.text, slab.text);
  assert.equal(asphalt.text.split('float pools =').length, 2);
});
