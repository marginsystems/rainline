import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { deckFrame, deckPiles, deckRams, disc, FRAME, guardRail, lensBoxes, mergeAll, pilesUnder, sideWall, tinted } from './deck-build.ts';
import { Steelwork } from './steelwork.ts';
import { floorAt, nearestOn, railOn, rampSections, slipSections, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), { track: sky } = waysOf(main).sky;

test('rails and walls stand outside the line a car can touch and rest on the deck', () => {
  for (const side of [1, -1] as const) {
    const kerb = new Steelwork(), beams = new Steelwork(), wall = new Steelwork(), offset = (along: number): number => railOn(main, along, side);
    guardRail(sky, SKY.nose + 4, SKY.leaps - 8, offset, side, kerb, beams);
    sideWall(sky, SKY.wheels, SKY.closes - 8, offset, side, wall);
    for (const made of [kerb, beams, wall]) {
      const position = tinted(made, [1, 1, 1])?.getAttribute('position');
      assert.ok(position);
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i), x = position.getX(i), { progress, lateral } = nearestOn(sky, x, z, made === wall ? 1980 : 1290, made === wall ? 2160 : 1430);
        assert.ok(side * lateral > offset(progress) - 0.01, `${progress} ${lateral}`);
        const up = position.getY(i) - floorAt(sky, made === wall ? progress : Math.min(progress, SKY.leaps - 0.1), 0);
        assert.ok(up > -0.4 && up < 1.3, `${progress} ${up}`);
      }
    }
  }
});

test('the piles stand under the deck, never further apart than it can carry', () => {
  for (const section of [...rampSections(main), ...slipSections(main)]) {
    const row = section.rows[Math.floor(section.rows.length / 2)], laterals = pilesUnder(section);
    assert.ok(row && laterals.every((lateral) => lateral > row.right + 1 && lateral < row.left - 1));
    laterals.slice(1).forEach((lateral, i) => assert.ok(lateral - (laterals[i] ?? 0) < FRAME.piles.apart * 1.5));
  }
});

test('no pile stands higher than the deck it carries, also where the ramp lies under the sea', () => {
  for (const section of slipSections(main).slice(0, 5)) {
    const work = new Steelwork(), along = (section.from + section.to) / 2;
    deckPiles(sky, { along, laterals: pilesUnder(section) }, work);
    const geometry = work.geometry(new THREE.Matrix4());
    geometry.computeBoundingBox();
    assert.ok((geometry.boundingBox?.max.y ?? 0) < floorAt(sky, along, 0) - FRAME.slab.thick, `${along}`);
  }
});

test('a cross beam closes both ends of a section', () => {
  const { beam } = FRAME;
  for (const section of [...rampSections(main).slice(8, 10), ...slipSections(main).slice(5, 7)]) {
    const work = new Steelwork();
    deckFrame(sky, section, () => ({ left: true, right: true }), work);
    const position = work.geometry(new THREE.Matrix4()).getAttribute('position'), found = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      const { progress, lateral } = nearestOn(sky, position.getX(i), position.getZ(i), section.from - 4, section.to + 4);
      if (Math.abs(lateral) > 5 || position.getY(i) > floorAt(sky, progress, 0) - beam.below - beam.deep * 0.8) continue;
      for (const end of [section.from, section.to]) if (Math.abs(progress - end) < beam.wide) found.add(end);
    }
    assert.equal(found.size, 2, `${section.from}`);
  }
});

test('the slabs of a deck can take a tone of their own without a part getting lost', () => {
  const [section] = slipSections(main).slice(6), corners = (work: Steelwork): number => work.geometry(new THREE.Matrix4()).getAttribute('position').count, free = (): { left: boolean; right: boolean } => ({ left: true, right: true });
  assert.ok(section);
  const [whole, steel, slabs] = [new Steelwork(), new Steelwork(), new Steelwork()];
  deckFrame(sky, section, free, whole);
  deckFrame(sky, section, free, steel, slabs);
  assert.ok(corners(slabs) > 0 && corners(steel) > 0);
  assert.equal(corners(slabs) + corners(steel), corners(whole));
});

test('every face of the steelwork looks outward, the round piles and rams too', () => {
  const work = new Steelwork(), along = SKY.leaps - 20;
  deckPiles(sky, { along, laterals: [-5, 0, 5] }, work);
  deckRams(sky, along, work, work);
  guardRail(sky, along - 6, along, () => 9, 1, work, work);
  disc(work, [0, 4, 0], 0.5, 12, 0.1);
  const geometry = tinted(work, [1, 1, 1]), index = geometry?.getIndex();
  assert.ok(geometry && index);
  const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), out = new THREE.Vector3(), one = new THREE.Vector3();
  let inside = 0;
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(position, index.getX(i));
    b.fromBufferAttribute(position, index.getX(i + 1)).sub(a).cross(c.fromBufferAttribute(position, index.getX(i + 2)).sub(a));
    out.set(0, 0, 0);
    for (let k = 0; k < 3; k++) out.add(one.fromBufferAttribute(normal, index.getX(i + k)));
    if (b.length() > 1e-5 && b.dot(out) < 0) inside++;
  }
  assert.equal(inside, 0);
});

test('nothing to draw gives no geometry', () => {
  assert.equal(tinted(new Steelwork(), [1, 1, 1]), null);
  assert.equal(mergeAll([null, null]), null);
  assert.equal(lensBoxes([], [1, 1, 1]), null);
  assert.equal(lensBoxes([{ at: [0, 1, 0], colour: [1, 0.5, 0] }], [0.2, 0.1, 0.2])?.getAttribute('color').getY(0), 0.5);
});
