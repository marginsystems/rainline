import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { buildTrack } from '../../../sim/track.ts';
import { deckTop } from './deck-build.ts';
import { acrossTo, besideMain, DECK, floorAt, rampSections, slipSections, slipTo, waysOf } from './way-deck.ts';

const main = buildTrack(MIRAGE_COAST), { track: sky } = waysOf(main).sky, ramp = rampSections(main), slip = slipSections(main);

test('the decks follow each other without a gap and reach from the road to the lip and from the sea to the road', () => {
  for (const sections of [ramp, slip]) sections.slice(1).forEach((section, i) => assert.ok(Math.abs(section.from - (sections[i]?.to ?? 0)) < 0.01));
  assert.ok(Math.abs((ramp.at(-1)?.to ?? 0) - SKY.leaps) < 0.01);
  assert.ok(Math.abs((slip[0]?.from ?? 0) - SKY.slipFrom) < 0.01);
  assert.ok(slipTo(main) > SKY.merges);
});

test('the driven surface lies on the height the car drives on, inside every face', () => {
  for (const sections of [ramp, slip]) {
    const ends = [sections[0]?.from ?? 0, sections.at(-1)?.to ?? 0] as const;
    for (const section of sections) {
      const top = deckTop(sky, section, ends), position = top.getAttribute('position'), uv = top.getAttribute('uv'), index = top.getIndex();
      assert.ok(index);
      for (let i = 0; i < index.count; i += 3) for (const [a, b, c] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]] as const) {
        const mix = (read: (corner: number) => number): number => a * read(index.getX(i)) + b * read(index.getX(i + 1)) + c * read(index.getX(i + 2));
        const lateral = mix((k) => uv.getX(k)), along = mix((k) => uv.getY(k)), y = mix((k) => position.getY(k));
        assert.ok(Math.abs(y - floorAt(sky, along, lateral)) < 0.01, `${along} ${lateral}: ${y} on ${floorAt(sky, along, lateral)}`);
      }
    }
  }
});

test('every deck knows how far each point lies from the edge of the asphalt, for the joint between them', () => {
  const shore = waysOf(main).sky.fromMain(DECK.street.until);
  for (const [sections, edge] of [[ramp, DECK.road], [slip, -DECK.road]] as const) {
    const rows = sections.flatMap(({ rows: some }) => some).filter((row) => row.edge !== null);
    assert.ok(rows.length > 8);
    for (const { along, left, right, edge: found } of rows) {
      assert.ok(found && Math.abs(besideMain(main, along, found.lateral).lateral - (along < shore + DECK.short / 2 ? DECK.street.kerb : edge)) < 0.02, `${along}`);
      const meets = Math.min(Math.abs(left - found.lateral), Math.abs(right - found.lateral)) < 0.01;
      assert.ok(found.straight > (meets ? 0.9 : 0.6) && found.straight <= 1.0001, `${along} ${found.straight}`);
    }
  }
  const row = ramp.flatMap(({ rows }) => rows).find(({ along, edge }) => edge && along > 1296 && along < 1310), section = ramp.find(({ rows }) => row && rows.includes(row));
  assert.ok(row && section);
  const away = deckTop(sky, section, [0, SKY.leaps]).getAttribute('aEdge'), at = section.rows.indexOf(row) * 3;
  assert.ok(away.getX(at) < 0.02 && away.getX(at + 2) > 5, 'the joint starts at the right side of the deck');
});

test('a deck begins at the edge of the road and never lies on it', () => {
  for (const { rows } of ramp) for (const { along, left, right } of rows) if (left > right) assert.ok(along > SKY.nose + 8 || besideMain(main, along, right).lateral > DECK.road - 0.02, `${along}`);
  for (const { rows } of slip) for (const { along, left } of rows) if (along > SKY.closes) assert.ok(Math.abs(besideMain(main, along, left).lateral + DECK.road) < 0.02, `${along}`);
  assert.ok(Math.abs(besideMain(main, 1290, acrossTo(main, 1290, 12.5)).lateral - 12.5) < 0.01);
});

test('the deck beside the street ends square at the shore, where the next one reaches over to the road', () => {
  const shore = waysOf(main).sky.fromMain(DECK.street.until), next = ramp.findIndex(({ from }) => from > shore), before = ramp[next - 1]?.rows.at(-1), after = ramp[next]?.rows[0];
  assert.ok(before && after && after.along - before.along < DECK.short * 2);
  assert.ok(Math.abs(besideMain(main, before.along, before.right).lateral - DECK.street.kerb) < 0.02);
  assert.ok(Math.abs(besideMain(main, after.along, after.right).lateral - DECK.road) < 0.02);
});
