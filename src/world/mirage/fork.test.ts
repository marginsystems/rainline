import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { BAKE_WORLD } from '../../../tools/mirage-plan.ts';
import { DIVIDER } from './divider.ts';
import { buildFork, FORK } from './fork.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';
import { nearestOn, railOn, waysOf } from './way-deck.ts';

const { track, shared } = BAKE_WORLD, site = { track, shared, stage: {} } as unknown as LandmarkSite, { sky } = waysOf(track);
const seen = (station: number, split = 0): LandmarkView => ({ station, night: 1, route: { split } }) as unknown as LandmarkView;

test('the quay that lies bare under the old pavement never stands in the new way', () => {
  const fork = buildFork(site), quay = fork.group.getObjectByName('fork-quay'), spot = new THREE.Vector3();
  assert.ok(quay instanceof THREE.Mesh);
  fork.update(seen(FORK.wave.trigger - 1));
  assert.equal(quay.visible, false);
  fork.update(seen(FORK.wave.trigger + 1));
  assert.equal(quay.visible, true);
  const position: THREE.BufferAttribute = quay.geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    spot.fromBufferAttribute(position, i);
    if (spot.y < 0.025) continue;
    const { progress, lateral } = nearestOn(sky.track, spot.x, spot.z, SKY.parts - 20, SKY.climbs);
    assert.ok(lateral > railOn(track, progress, 1) - 0.02, `${progress.toFixed(1)} ${lateral.toFixed(2)} ${spot.y.toFixed(3)}`);
  }
});

test('the ground of the fork lies where the place on the lap puts it, however often it is drawn', () => {
  const heights = (station: number, split: number, frames: number): number[] => {
    const fork = buildFork(site), laid = ['fork-quay', 'fork-apron'].map((name) => fork.group.getObjectByName(name));
    for (let i = 0; i < frames; i++) fork.update(seen(station, split));
    return laid.map((ground) => ground?.position.y ?? Number.NaN);
  };
  for (const [station, split] of [[FORK.wave.trigger + 1, 0], [FORK.wave.trigger + 40, 10], [SKY.parts + 30, 40], [SKY.climbs, 60]] as const) assert.deepEqual(heights(station, split, 50), heights(station, split, 1), `${station}`);
});

test('the arrows of the divider are lit and look at the driver', () => {
  const fork = buildFork(site), lenses = fork.group.children.flatMap(({ children }) => children).filter(({ name }) => name === 'fork-lenses');
  assert.ok(lenses.length > 0);
  assert.equal(fork.overlays?.length, 2);
});

test('the divider carries small reflector lamps with room between them', () => {
  const { size: [wide, tall], house, every } = FORK.lamp, apart = DIVIDER.metres * every;
  assert.ok(wide <= 0.13 && tall <= 0.1 && house[0] > wide && house[1] > tall);
  assert.ok(apart > 5 && apart < 7.5, `${apart}`);
});
