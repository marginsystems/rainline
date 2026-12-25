import assert from 'node:assert/strict';
import { test } from 'node:test';
import { balconyColours, COLOURS } from './balcony-colours.ts';
import { TOWN_LIFE } from './town-life.ts';

test('the festival panels tuck into the rail, fit between the posts and hang clear of the floor below', () => {
  const { balconies, laundry } = TOWN_LIFE;
  for (const [phase, palette] of COLOURS.palettes.entries()) {
    const geometry = balconyColours(palette, phase), position = geometry.getAttribute('position');
    const colours = geometry.getAttribute('color'), wind = geometry.getAttribute('aLinen'), uv = geometry.getAttribute('uv');
    const dyes = new Set<number>();
    for (let i = 0; i < position.count; i++) {
      const depth = balconies.deep + balconies.over + position.getZ(i);
      if (uv.getY(i) === 0) assert.ok(Math.abs(depth - (balconies.deep - balconies.inset)) < balconies.rail / 2);
      if (uv.getY(i) >= COLOURS.seam) assert.ok(depth > balconies.deep);
      assert.ok(Math.abs(position.getX(i)) < balconies.wide / 2 - balconies.inset);
      assert.ok(position.getY(i) > -laundry.storey + balconies.tall);
      assert.equal(wind.getX(i), phase);
      dyes.add(colours.getX(i));
    }
    assert.equal(dyes.size, 3);
  }
});
