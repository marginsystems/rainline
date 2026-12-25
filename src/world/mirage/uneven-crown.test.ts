import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FLORA, speciesNames } from './flora.ts';
import { UNEVEN, UNEVEN_GLSL, unevenOf, unevenUniforms } from './uneven-crown.ts';

test('trees grow unevenly, bushes and tufts keep their shape', () => {
  for (const name of speciesNames()) assert.equal(unevenOf(name).stretch > 0, name in UNEVEN.species, name);
  for (const { stretch, lean, bump, ripple, tall } of Object.values(UNEVEN.species)) {
    assert.ok(stretch <= 0.35 && ripple <= 0.2 && bump < tall * 0.1 && lean < tall * 0.12);
    assert.ok(1 + UNEVEN.least * stretch > 0.7, 'no crown is squeezed flat');
  }
});

test('a tree and its trunk bend by the same lines, by lot and never by the clock, and the foot stays where it was planted', () => {
  const body = UNEVEN_GLSL.body('aGrow');
  assert.ok(body.includes('fract(aGrow') && body.includes('treeUp * treeUp * uUneven.y'));
  assert.doesNotMatch(body, /uTime|cameraPosition|uWatch|gl_/);
  assert.ok(body.startsWith('if (uUneven.x > 0.0) {') && body.trimEnd().endsWith('}'));
});

test('the shader text holds no whole numbers, which a browser refuses beside a decimal', () => {
  assert.deepEqual(UNEVEN_GLSL.body('aGrow').match(/(?<![\w.])\d+(?![\w.\]])/g), null);
});

test('every plant hands its shape to the shader', () => {
  const { uUneven, uUnevenTall } = unevenUniforms('umbrella');
  assert.deepEqual([uUneven?.value.x, uUnevenTall?.value.toArray()], [UNEVEN.species.umbrella.stretch, [UNEVEN.species.umbrella.tall, UNEVEN.species.umbrella.dome]]);
  assert.equal(unevenUniforms('agave').uUneven?.value.x, 0);
  assert.ok(FLORA.species.umbrella.crown.base < UNEVEN.species.umbrella.tall);
});

test('an umbrella pine has a dome and no flat lid, highest over its trunk and level at its rim', () => {
  const { dome, stretch } = UNEVEN.species.umbrella;
  assert.ok(dome > 0.6 && dome < 2 && stretch > 0);
  assert.ok(UNEVEN_GLSL.body('aGrow').includes(`dot(transformed.xz, transformed.xz) / ${UNEVEN.wide ** 2}`));
});
