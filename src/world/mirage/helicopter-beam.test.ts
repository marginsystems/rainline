import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod, smoothstep } from '../../../sim/math.ts';
import { courseHeight, MIRAGE_COAST, STATION, VOID } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { coarseLocator } from './ground-plan.ts';
import { buildSearchlight, SEARCH, searchSpot, type Searchlight } from './helicopter-beam.ts';

const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), FRAME = 1 / 60, OVER = 19, PACE = 60, ROAD_HALF = 8;
const isRoad = (station: number, lateral: number): boolean => courseHeight(mod(station, track.length), lateral, 0) > VOID / 2;

function lit(light: Searchlight, station: number, night: number, seconds: number): void {
  light.follow(FRAME, mod(station, track.length), night, seconds);
  light.shine(new THREE.Vector3(light.aim.x + 40, light.aim.y + OVER, light.aim.z), seconds);
}

test('the light sweeps the road before the car and waits on the far deck while the car jumps', () => {
  for (let station = 700; station < 1700; station += 1.7) for (let seconds = 0; seconds < 30; seconds += 1.1) {
    const { ahead, lateral } = searchSpot(station, seconds);
    assert.ok(isRoad(station + ahead, lateral), `it falls into the gap from ${station.toFixed(0)}`);
    assert.ok(ahead > SEARCH.ahead.metres - SEARCH.ahead.sway - 1e-9 && Math.abs(lateral) < 4);
  }
});

test('its spot moves over the road without a jump', () => {
  const light = buildSearchlight(track), before = new THREE.Vector3();
  for (let i = 0; i < 60 * 18; i++) {
    lit(light, 700 + i * PACE * FRAME, 1, i * FRAME);
    if (i > 60) assert.ok(Math.hypot(light.aim.x - before.x, light.aim.z - before.z) < PACE * FRAME * 5.5, `at ${(700 + i * PACE * FRAME).toFixed(0)}`);
    before.copy(light.aim);
  }
});

test('the pool lies on the asphalt, breaks off over the gap and is gone by day', () => {
  const light = buildSearchlight(track), place = light.pool.geometry.getAttribute('position'), solid = light.pool.geometry.getAttribute('aSolid');
  let open = 0;
  for (let station = 860; station < 1500; station += PACE * FRAME) {
    lit(light, station, 1, station / PACE);
    if (Math.floor(station) % 9 > 0) continue;
    for (let i = 0; i < place.count; i++) {
      const at = locate(place.getX(i), place.getZ(i)), under = courseHeight(at.station, at.lateral, 0), edge = Math.min(Math.abs(at.station - STATION.rampTo), Math.abs(at.station - STATION.spanFrom));
      if (edge < 3 || Math.abs(at.lateral) > ROAD_HALF) continue;
      assert.equal(solid.getX(i), under > VOID / 2 ? 1 : 0, `${at.station.toFixed(0)}, ${at.lateral.toFixed(1)}`);
      if (under < VOID / 2) open++;
      else assert.ok(Math.abs(place.getY(i) - under) < 0.12, `${(place.getY(i) - under).toFixed(2)} m over the road at ${at.station.toFixed(0)}`);
    }
  }
  assert.deepEqual([open > 0, light.power, light.shaft.visible, light.pool.visible], [true, 1, true, true]);
  lit(light, 1900, 0, 0);
  assert.deepEqual([light.power, light.shaft.visible, light.pool.visible], [0, false, false]);
});

test('the shaft dies out on its way down, has no edge and never burns out what stands behind it', () => {
  const { shaft } = buildSearchlight(track), { ends, falls, dies } = SEARCH.shaft, material = shaft.material;
  assert.ok(material instanceof THREE.ShaderMaterial);
  assert.deepEqual([material.blending, material.blendSrc, material.blendDst], [THREE.CustomBlending, THREE.OneMinusDstColorFactor, THREE.OneFactor]);
  assert.ok(ends[1] < 1, 'nothing is left where it meets the road');
  assert.ok(Math.exp(-dies / 2) * (1 - smoothstep(...ends, 0.5)) < 0.4, 'half way down most of it is gone');
  assert.ok(Math.exp(-falls) < 0.05);
  assert.deepEqual(material.fragmentShader.match(/(?:[(,]|[-+*/<>?:])\s*-?\d+(?![\d.eE])\b/g), null);
});
