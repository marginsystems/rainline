import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lodNearWeight } from '../../render/lod-fade.ts';
import { BUILDINGS, detailEnds, detailUploaded } from './town-buildings.ts';

test('facade detail and rooms fade around the distances they used to switch at', () => {
  for (const reach of [190, 165, 145, 110, 82]) {
    const ends = detailEnds(reach);
    const rooms = Math.min(BUILDINGS.windowReach, reach * BUILDINGS.windowReachShare);
    assert.equal(lodNearWeight(reach, { start: ends.facade - BUILDINGS.detailFadeMetres, end: ends.facade }), 0.5);
    assert.equal(lodNearWeight(rooms, { start: ends.rooms - BUILDINGS.detailFadeMetres, end: ends.rooms }), 0.5);
    assert.ok(ends.rooms < ends.facade);
  }
});

test('a building is uploaded wherever its fade could show it before the next refresh', () => {
  const end = detailEnds(190).facade;
  const range = { start: end - BUILDINGS.detailFadeMetres, end };
  for (let edge = 0; edge < 320; edge += 0.5) {
    const showsSoon = lodNearWeight(Math.max(0, edge - BUILDINGS.refreshMetres + 0.01), range) > 0;
    if (showsSoon) assert.ok(detailUploaded(edge, end), `building ${edge} m away would appear before it is uploaded`);
  }
  assert.ok(!detailUploaded(end + BUILDINGS.refreshMetres, end));
});
