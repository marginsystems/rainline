import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SWELL, swollen } from '../../../sim/mirage/swell.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { planSwell, SWELL_DECK, swellSections } from './swell-plan.ts';

const track = buildTrack(MIRAGE_COAST), road = swollen(track), plan = planSwell(track), marks = plan.sections.map(({ from, to }) => Math.round((from + to) / 2 / track.spacing));

function find(x: number, z: number): ReturnType<typeof locate> {
  const away = (index: number): number => Math.hypot((track.samples[index]?.x ?? 0) - x, (track.samples[index]?.z ?? 0) - z);
  return locate(track, x, z, marks.reduce((best, index) => (away(index) < away(best) ? index : best), marks[0] ?? 0));
}

test('the sections follow each other from one end of the bend to the other', () => {
  const sections = swellSections(track);
  assert.equal(sections[0]?.from, SWELL.from);
  assert.ok(Math.abs((sections.at(-1)?.to ?? 0) - SWELL.to) < 1e-6);
  sections.slice(1).forEach(({ from }, i) => { assert.ok(Math.abs(from - (sections[i]?.to ?? 0)) < 1e-6); });
});

test('the raised slabs lie where the tyres roll, and the lowered ones flat on the old road', () => {
  const { slab } = plan.layers, place = slab.geometry.getAttribute('position'), way = slab.geometry.getAttribute('normal'), uv = slab.geometry.getAttribute('uv');
  let tops = 0;
  const each = (check: (y: number, station: number, lateral: number) => void): void => {
    for (let i = 0; i < place.count; i++) {
      if (way.getY(i) < 0.8) continue;
      tops += 1;
      const { lateral } = find(place.getX(i), place.getZ(i));
      check(place.getY(i), uv.getY(i), lateral);
    }
  };
  each((y, station, lateral) => {
    const gap = y - (road.relief?.height(station, lateral, 0) ?? 0);
    assert.ok(gap > 0 && gap < SWELL_DECK.lift * 2, `${station} ${lateral}: ${gap}`);
  });
  assert.equal(slab.update(() => 0), true);
  each((y, station, lateral) => {
    const gap = y - (track.relief?.height(station, lateral, 0) ?? 0);
    assert.ok(gap > 0.004 && gap < 0.03 && lateral < 11.2, `${station} ${lateral}: ${gap}`);
  });
  assert.ok(tops > 4000);
  slab.update(() => 1);
});

test('nothing under the lowered slabs shows above the old road but the rail and its boards', () => {
  for (const layer of ['steel', 'board'] as const) {
    const { geometry, update } = plan.layers[layer], place = geometry.getAttribute('position');
    update(() => 0);
    for (let i = 0; i < place.count; i++) {
      const { lateral, progress } = find(place.getX(i), place.getZ(i)), above = place.getY(i) - (track.relief?.height(progress, lateral, 0) ?? 0);
      if (lateral < SWELL.rail.offset) assert.ok(above < 0, `${layer} ${progress} ${lateral}: ${above}`);
      assert.ok(above < 1.95 && lateral < 11.6, `${layer} ${progress} ${lateral}: ${above}`);
    }
    update(() => 1);
  }
});
