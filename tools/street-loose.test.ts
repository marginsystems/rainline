import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { looseParts, surfacesOf, type Surface } from './street-loose.ts';

function block(name: string, size: readonly [number, number, number], at: readonly [number, number, number]): Surface {
  const geometry = new THREE.BoxGeometry(...size).translate(...at);
  return { name, points: geometry.getAttribute('position').array, index: geometry.index?.array ?? [] };
}

test('a lamp that hangs in the air is found, one that sits on the body is not', () => {
  const body = block('Body', [1, 1, 1], [0, 0, 0]), seated = block('Trim', [0.1, 0.1, 0.1], [0.55, 0, 0]), hanging = block('Trim', [0.1, 0.1, 0.1], [0, 0, 0.8]);
  assert.deepEqual(looseParts([body, seated]), []);
  const [found, ...others] = looseParts([body, seated, hanging]);
  assert.ok(found && others.length === 0);
  assert.ok(Math.abs(found.low[2] - 0.75) < 1e-6 && found.gap > 0.03);
});

test('two parts that hold each other but not the body hang free together', () => {
  const body = block('Body', [1, 1, 1], [0, 0, 0]), housing = block('Trim', [0.2, 0.2, 0.05], [0, 0, 0.8]), mirror = block('Trim', [0.1, 0.1, 0.01], [0, 0, 0.83]);
  const [found, ...others] = looseParts([body, housing, mirror]);
  assert.ok(found && others.length === 0 && found.triangles === 24);
});

test('no part of a street car hangs free', () => {
  for (const name of ['lido', 'lido-cross', 'corte', 'corte-estate']) assert.deepEqual(looseParts(surfacesOf(readFileSync(`public/models/traffic/${name}.glb`))), [], name);
});
