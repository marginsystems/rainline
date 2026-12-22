import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { DataUtils } from 'three';
import { buildTrack, MIDNIGHT_LOOP } from '../../sim/track.ts';
import { rgbPixels, VOLUME } from './circuit-light.ts';
import { planSkyline } from './skyline.ts';

const track = buildTrack(MIDNIGHT_LOOP);
test('the street and skyline bakes cover every section of the circuit', () => {
  const plan = planSkyline(track);
  const { sides, width, height } = VOLUME;
  const wall = rgbPixels(Uint8Array.from(readFileSync('public/circuit/facades.bin')).buffer);
  assert.equal(wall.length, (plan.boxes.length+plan.streetBlocks.length)*sides*width*height*3);
  const road = rgbPixels(Uint8Array.from(readFileSync('public/circuit/road.bin')).buffer);
  assert.equal(road.length, track.samples.length*48*3);
  assert.ok(road.some(value => value > 60));
});

test('the padded atlas contains finite directional lighting across the playable width', () => {
  const [w,h,d] = VOLUME.cells;
  const bytes = readFileSync('public/circuit/night.sh.bin');
  assert.equal(bytes.length, (d+2)*h*w*28*2);
  const data = new Uint16Array(bytes.buffer,bytes.byteOffset,bytes.length/2);
  assert.ok(data.every(value => Number.isFinite(DataUtils.fromHalfFloat(value))));
  assert.ok(data.some(value => DataUtils.fromHalfFloat(value)<-0.01));
  for (const sample of track.samples) {
    assert.ok(Math.abs(sample.x-VOLUME.centre[0])+track.wallOffset<VOLUME.extent[0]/2);
    assert.ok(Math.abs(sample.z-VOLUME.centre[2])+track.wallOffset<VOLUME.extent[2]/2);
  }
});
