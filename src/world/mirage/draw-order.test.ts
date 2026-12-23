import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PlanarReflection } from '../../render/reflection.ts';
import { PLANT_ROW } from './dress.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFlora } from './flora.ts';
import { buildLand } from './land.ts';
import { buildWater, WATER } from './water.ts';

test('plants, hills and sea are drawn in that order, after everything solid in front of them and before the overlays', () => {
  const shared = createMirageUniforms(), map = new THREE.Texture(), none = new Float32Array();
  const land = buildLand({ geometry: new THREE.BufferGeometry(), shore: new Uint8Array(), note: { half: 10, cells: 1, low: 0, high: 1, side: 20 }, normal: map, mask: map, ground: {} }, shared, { x: 0, z: 0, tx: 0, tz: 1, lift: 0 });
  const plants = new Float32Array(Object.keys(PLANT_ROW).length).fill(1);
  plants[PLANT_ROW.piece] = 0;
  const flora = buildFlora(
    { kits: new Map([['agave', new Map([['agave-a-near', [{ material: 'leaf', geometry: new THREE.PlaneGeometry() }]]])]]), sheets: new Map([['agave-leaf', { map, normalMap: map }]]) },
    { rocks: none, plants, houses: none, poles: none, note: { rocks: [], plants: ['agave-a'], houses: [], paints: [], poles: [] } },
    shared,
  );
  const sea = buildWater(buildTrack(MIRAGE_COAST), new PlanarReflection(0), shared, new Uint8Array(WATER.shoreTexture ** 2)).mesh, [plant] = flora.group.children;
  assert.ok(plant);
  const orders = [0, plant.renderOrder, land.renderOrder, sea.renderOrder, 1];
  assert.deepEqual(orders, [...new Set(orders)].sort((a, b) => a - b));
});
