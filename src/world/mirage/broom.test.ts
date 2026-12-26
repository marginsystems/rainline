import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BROOM, BROOM_PARS, broomBody, broomColour, broomMaps } from './broom.ts';

const site = { at: 'vDeck', soft: 'deckSoft', inside: 'deckIn', slab: [5.86, 9.3], lanes: [0, 4.45] } as const;

test('the broom lines run across the road in all three pictures', () => {
  const { map, normalMap, roughnessMap } = broomMaps(2);
  for (const picture of [map, normalMap, roughnessMap]) {
    picture.updateMatrix();
    const [across = 0, , , along = 0] = picture.matrix.elements;
    assert.ok(Math.abs(across) < 1e-6 && Math.abs(along) > 0.4);
    assert.deepEqual(picture.matrix.elements, map.matrix.elements);
  }
});

test('the scan carries only grain and the colour is the one that was asked for', () => {
  const [red, green, blue] = BROOM.mean, wanted = [0.24, 0.23, 0.21] as const, { r, g, b } = broomColour(wanted);
  [r * red, g * green, b * blue].forEach((share, i) => assert.ok(Math.abs(share - (wanted[i] ?? 0)) < 1e-9));
});

test('no layer of the concrete is strong enough to draw a blot', () => {
  const { tone, slab, lane, drip, thin, band, least } = BROOM;
  for (const [, most] of [tone.coarse, tone.thin, tone.band]) assert.ok(most < 0.2);
  assert.ok(slab.tone < 0.1 && lane.dark < 0.25 && drip.dark < 0.15 && least > 0.2);
  for (const { metres: [across, along] } of [thin, band]) assert.ok(along / across > 30, 'a streak has to stay long to survive the speed');
});

test('the text is clean, shorter on a phone and never thinner than the pixel it covers', () => {
  const full = broomBody(site), light = broomBody({ ...site, light: true });
  assert.ok(!/NaN|undefined|Infinity/.test(BROOM_PARS + full + light) && light.length < full.length);
  for (const name of ['broomNear', 'broomCoarse', 'broomThin', 'broomBand', 'broomLane', 'broomDrip', 'broomSplit', 'broomTone', 'broomWho']) for (const text of [full, light]) assert.ok(text.includes(`${name} =`), name);
  const reads = (text: string): number => text.split('texture2D(').length - 1;
  assert.deepEqual([full, light, broomBody({ ...site, light: true, mottled: false })].map(reads), [3, 2, 1]);
  assert.ok(BROOM_PARS.includes('/ soft, 0.0, 1.0)') && full.includes('smoothstep(0.2, 0.7, deckSoft.y / 9.3)'));
});
