import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { limewash, TOWN } from './town.ts';

const { paints } = JSON.parse(readFileSync('public/mirage/houses/houses.json', 'utf8')) as { paints: string[] };
const warmth = (colour: THREE.Color): number => colour.r / colour.b;

test('the washes turn an orange street into lime white, rose and ochre houses', () => {
  const seeds = Array.from({ length: 300 }, (_, row) => (row * 0.6180339887) % 1), counts = { lime: 0, rose: 0, ochre: 0 };
  for (const [row, seed] of seeds.entries()) {
    const before = new THREE.Color(paints[row % paints.length]), after = limewash(before.clone(), seed), pick = (seed * TOWN.wash.spread) % 1;
    counts[pick < TOWN.wash.lime.share ? 'lime' : pick < TOWN.wash.rose.share ? 'rose' : 'ochre']++;
    assert.ok(Math.max(after.r, after.g, after.b) <= 1, `${before.getHexString()} glows`);
    if (warmth(before) > 1.6) assert.ok(warmth(after) < warmth(before) * 0.9, `${before.getHexString()} stays orange`);
  }
  for (const [name, count] of Object.entries(counts)) assert.ok(count > seeds.length * 0.15, `only ${count} ${name} houses`);
});

test('the same house always gets the same wash', () => {
  assert.deepEqual(limewash(new THREE.Color('#e4b3a9'), 0.37).toArray(), limewash(new THREE.Color('#e4b3a9'), 0.37).toArray());
});
