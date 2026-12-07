import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { test } from 'node:test';
import { buildTrack, COAST_HIGHWAY, locate, sampleAt } from '../../../sim/track.ts';
import { coastLandmarks } from './landmarks.ts';
import { COAST, hillHeight, sectionOf, spansOf } from './plan.ts';

interface SceneryFile {
  meshes: { primitives: { attributes: { POSITION: number }; indices: number }[] }[];
  accessors: { min: [number, number, number]; max: [number, number, number]; count: number }[];
}

function readScenery(model: string): { model: SceneryFile; bytes: number } {
  const file = readFileSync(new URL(`../../../public/models/scenery/${model}.glb`, import.meta.url));
  return { model: JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12))), bytes: file.length };
}

test('the scans clear the highway and the pines meet the hillside', () => {
  const track = buildTrack(COAST_HIGHWAY);
  const coast = spansOf(track).find(({ section }) => section === 'coast');
  assert.ok(coast);
  for (const spot of coastLandmarks(track, coast)) {
    const hit = locate(track, spot.x, spot.z, null);
    assert.equal(sectionOf(sampleAt(track, hit.index)), 'coast');
    if (spot.model === 'beacon-reef') {
      assert.ok(-hit.lateral - spot.width / 2 > track.wallOffset + COAST.waterline);
      assert.ok(spot.y < COAST.seaLevel);
    } else if (spot.model === 'mountain-road') {
      const { model: document } = readScenery(spot.model);
      const heights: number[] = [];
      for (const { primitives } of document.meshes) {
        for (const { attributes } of primitives) {
          const bounds = document.accessors[attributes.POSITION];
          assert.ok(bounds);
          for (const x of [bounds.min[0], bounds.max[0]]) {
            for (const z of [bounds.min[2], bounds.max[2]]) {
              const corner = new Vector3(x, 0, z).multiplyScalar(spot.width).applyAxisAngle(new Vector3(0, 1, 0), spot.yaw);
              const edge = locate(track, spot.x + corner.x, spot.z + corner.z, null);
              assert.ok(edge.lateral > track.wallOffset);
              heights.push(hillHeight(edge.lateral - track.wallOffset));
            }
          }
        }
      }
      assert.ok(Math.abs(spot.y - Math.min(...heights)) < 0.001);
    } else {
      assert.ok(Math.abs(hillHeight(hit.lateral - track.wallOffset) - spot.y) < 0.25);
    }
  }
});

test('the four coastal groves use all three rooted ponderosas within the scenery budget', () => {
  const track = buildTrack(COAST_HIGHWAY);
  const coast = spansOf(track).find(({ section }) => section === 'coast');
  assert.ok(coast);
  const placements = coastLandmarks(track, coast);
  let bytes = 0;
  for (const [variant, instances, triangleBudget] of [['mature', 4, 4800], ['young', 4, 1900], ['seedling', 8, 1000]] as const) {
    const name = `ponderosa-${variant}`;
    const data = readScenery(name);
    bytes += data.bytes;
    const primitives = data.model.meshes.flatMap((mesh) => mesh.primitives);
    const triangles = primitives.reduce((total, primitive) => total + (data.model.accessors[primitive.indices]?.count ?? 0) / 3, 0);
    assert.ok(triangles > 0 && triangles <= triangleBudget, name);
    const bounds = primitives.map((primitive) => data.model.accessors[primitive.attributes.POSITION]);
    const roots = Math.min(...bounds.map((box) => box?.min[1] ?? Infinity));
    assert.ok(roots >= -0.1 && roots <= 0.01, name);
    const canopyRadius = Math.max(...bounds.map((box) => {
      assert.ok(box);
      return Math.hypot(Math.max(-box.min[0], box.max[0]), Math.max(-box.min[2], box.max[2]));
    }));
    const trees = placements.filter(({ model }) => model === name);
    assert.equal(trees.length, instances);
    for (const tree of trees) {
      const { lateral } = locate(track, tree.x, tree.z, null);
      assert.ok(lateral - track.wallOffset - tree.width * canopyRadius > 2, name);
    }
  }
  assert.ok(bytes <= 1_200_000);
});
