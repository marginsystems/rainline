import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { buildLandmarks, type LandmarkMaker, type LandmarkSite, type LandmarkView } from './landmarks.ts';

test('every landmark joins the scene, moves each frame and brings its glow and its voice', () => {
  const seen: number[] = [], glow = new THREE.Object3D(), voice = { sound: 'thunder-1', place: new THREE.Vector3(), loud: 1, rate: 1, near: 10, reach: 100, takes: 0 } as const;
  const make = (extra: object): LandmarkMaker => () => ({ group: new THREE.Group(), update: ({ station }) => { seen.push(station); }, ...extra });
  const built = buildLandmarks({} as LandmarkSite, [make({ overlays: [glow] }), make({ voices: [voice] }), make({})]);
  built.update({ station: 12 } as LandmarkView);
  assert.equal(built.group.children.length, 3);
  assert.deepEqual([built.overlays, built.voices, seen], [[glow], [voice], [12, 12, 12]]);
});
