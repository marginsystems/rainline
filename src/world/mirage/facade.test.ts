import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { POINT_SCALE } from '../../render/point-size.ts';
import { FACADE, facadeMaterial } from './facade.ts';
import { FACADE_LIGHT } from './facade-light.ts';
import { STYLES } from './facade-styles.ts';
import { createMirageUniforms } from './finish.ts';
import { riseLift, sinkLift } from './turning.ts';

test('a lit window blurs into its wall at the same distance in a smaller mirror as in a full one', () => {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night' }), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(shader.uniforms.uPointScale, POINT_SCALE);
  assert.match(shader.fragmentShader, /fwidth\(vFacade\) \* 0\.75 \* uPointScale/);
});

test('a tower stands on a ground floor at the street while its storeys still rise out of the ground', () => {
  const { below, plinth, glass, storeys } = FACADE.foot, { storey } = STYLES.curtain;
  assert.ok(glass[1] < below && glass[0] > 0, 'the shop window ends under the cornice');
  assert.ok(below + plinth > 6 && below + plinth < FACADE.foot.footing, 'the plinth ends before the windows of the footing begin');
  assert.ok(storey * storeys > below, 'a shaft on a podium hides its own ground floor in the podium');
  assert.ok(FACADE.foot.unknown > below + plinth, 'a setback high up has no ground floor');
});

test('the ground floor is gone from a tower before the land under it has sunk away', () => {
  const { rooted } = FACADE.foot, steps = 200;
  for (let away = 100; away <= 900; away += 100) {
    assert.equal(smoothstep(...rooted, -riseLift(1, away)), 0, `at rest ${away}`);
    for (let i = 0; i <= steps; i++) {
      const turned = i / steps, shown = smoothstep(...rooted, -riseLift(turned, away));
      assert.ok(shown * -sinkLift(turned, away) < 9, `${away} ${turned}`);
    }
  }
});

test('street light on a tower fades upwards from the street over about twenty metres', () => {
  const { level, fade } = FACADE_LIGHT.street, left = (metres: number): number => Math.exp(-Math.max(metres - level, 0) / fade);
  assert.equal(left(level), 1);
  assert.ok(left(level + 20) < 0.4 && left(level + 20) > 0.3 && left(level + 60) < 0.06);
});
