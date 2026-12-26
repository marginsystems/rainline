import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evened, foamPlanes, layered, openingOf, packed, sampled, slopesOf, sprayPlanes, wrappedNoise } from './sea-pictures.ts';

const SIZE = 96;

test('every pattern of the sea repeats without a seam', () => {
  for (const field of [wrappedNoise(3, 6, 4), layered(5, 5, 5, 4, 0.5), openingOf(7, { cells: [9, 4], late: [0, 0.5], pace: 0.6 })]) for (const place of [0.03, 0.31, 0.77]) {
    assert.ok(Math.abs(field(place, 0) - field(place, 1)) < 1e-4);
    assert.ok(Math.abs(field(0, place) - field(1, place)) < 1e-4);
  }
});

test('an evened picture lets any share of the water through: the cut is the share', () => {
  const plane = evened(Float32Array.from({ length: 4096 }, (_, i) => (i / 4096) ** 3 * 7 - 2));
  for (const cut of [0.1, 0.35, 0.6, 0.9]) {
    const share = plane.filter((value) => value > cut).length / plane.length;
    assert.ok(Math.abs(share - (1 - cut)) < 0.02, `${cut}: ${share}`);
  }
});

test('foam and spray keep their share at every cut, and their edges meet', () => {
  const { cover, height } = foamPlanes(SIZE), [tear, bright, soft] = sprayPlanes(SIZE);
  for (const plane of [cover, tear]) for (const cut of [0.2, 0.5, 0.8]) {
    const share = plane.filter((value) => value > cut).length / plane.length;
    assert.ok(Math.abs(share - (1 - cut)) < 0.03, `${cut}: ${share}`);
  }
  for (const plane of [cover, height, tear, bright, soft]) {
    let seam = 0, inside = 0;
    for (let i = 0; i < SIZE; i++) {
      seam += Math.abs((plane[i * SIZE] ?? 0) - (plane[i * SIZE + SIZE - 1] ?? 0));
      inside += Math.abs((plane[i * SIZE + 40] ?? 0) - (plane[i * SIZE + 41] ?? 0));
    }
    assert.ok(seam < inside * 2 + SIZE * 0.05, `${seam} against ${inside}`);
  }
});

test('a slope to the right is bright in the first picture, a flat place is grey in both', () => {
  const height = Float32Array.from({ length: SIZE * SIZE }, (_, i) => Math.abs(i % SIZE - SIZE / 2)), [across, along] = slopesOf(height, SIZE, 3.4);
  assert.ok((across[SIZE * 5 + 70] ?? 0) > 0.6 && (across[SIZE * 5 + 20] ?? 1) < 0.4);
  assert.ok(along.every((value) => Math.abs(value - 0.5) < 1e-6));
  assert.ok(Math.abs(sampled(height, SIZE, 70.5 / SIZE, 0.5) - 22) < 1e-6);
  assert.deepEqual([...packed([Float32Array.of(0, 1), Float32Array.of(0.5, 2)], 1)].slice(0, 2), [0, 128]);
});
