import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RENDER } from '../../render/stage.ts';
import { speedIn } from '../../units.ts';
import { COURSE_SCREEN } from './course-screen.ts';
import { GLYPHS } from './dial-face.ts';
import { engineSpeed, gearGlyph, GAUGES, GLASS, NO_GEAR, SCREEN, shiftLamp, speedDigits } from './gauges.ts';

test('the speed is written with as many figures as it has', () => {
  assert.deepEqual(speedDigits(0), [0, 0, 0, 1]);
  assert.deepEqual(speedDigits(7.4), [7, 0, 0, 1]);
  assert.deepEqual(speedDigits(86), [8, 6, 0, 2]);
  assert.deepEqual(speedDigits(speedIn('mph', 257.5)), [1, 6, 0, 3]);
  assert.deepEqual(speedDigits(-3), [0, 0, 0, 1]);
});

test('in the air and on the sea the plane or the boat stands where the gear was', () => {
  assert.deepEqual([0, 3, 5].map((gear) => gearGlyph(gear, 'car')), [1, 4, 6]);
  assert.deepEqual([gearGlyph(5, 'plane'), gearGlyph(2, 'boat')], [10, 11]);
  const { gear: { at, tall }, label, size: [wide, high] } = COURSE_SCREEN, sign = tall * GLYPHS.sign.grows * GLYPHS.sign.wide * GLYPHS.cell[0] / GLYPHS.cell[1] / 2;
  assert.ok(at[1] - sign > label.gear && at[1] + sign < label.mode - 0.05 && at[0] - sign * high / wide > COURSE_SCREEN.line.across && at[0] + sign * high / wide < 1, String(sign));
  assert.ok(NO_GEAR.includes('step(9.5, uGear.x)') && !/NaN|undefined/.test(NO_GEAR));
});

test('the engine idles above zero and never passes its most', () => {
  assert.equal(engineSpeed(0), GAUGES.rpm.idle);
  assert.equal(engineSpeed(1), GAUGES.rpm.most);
  assert.equal(engineSpeed(4), GAUGES.rpm.most);
});

test('the shift lamps light one pair after another, from the ends to the middle', () => {
  for (let rpm = 0; rpm <= 1; rpm += 0.01) {
    const lit = [0, 1, 2, 3].map((lamp) => shiftLamp(lamp, rpm));
    lit.forEach((share, i) => assert.ok(i === 0 || share <= (lit[i - 1] ?? 0)));
  }
  assert.equal(shiftLamp(0, 0.3), 0);
  assert.equal(shiftLamp(3, 1), 1);
});

test('the figures and the course stay under the bloom, so they are sharp by day and by night', () => {
  const light = ([red, green, blue]: readonly [number, number, number]): number => 0.2126 * red + 0.7152 * green + 0.0722 * blue, white = [1, 1, 1] as const;
  for (const { day, night, colour } of [GAUGES.figures, GAUGES.face, { ...GAUGES.screen, colour: white }]) assert.ok(Math.max(day, night) * light(colour) < RENDER.bloomThreshold);
});

test('the glass over a dial gives back a little of what stands outside, never enough to hide the figures', () => {
  const { glass, face, paper } = GAUGES;
  assert.ok(glass.most <= 0.2 && glass.least < 0.1 && face.day + glass.most < RENDER.bloomThreshold);
  assert.ok(paper.dark > 0.2 && Math.min(...paper.tone) > 0.4 && paper.tone[0] > paper.tone[2]);
  assert.ok(GLASS.includes('cabinPanes(vCabinPlace, glassWay, ') && GLASS.includes('glassOpen.x *= cabinDash(') && GLASS.includes(`max3(shine) / ${glass.most})`));
  assert.doesNotMatch(GLASS, /NaN|undefined|texture2D|texture\(/);
});

test('by day the screen is dimmer than the road outside, and its glass gives back a soft part of the sky', () => {
  const { screen, figures } = GAUGES, { least, most, across, edge } = screen.veil;
  assert.ok(screen.day < 0.6 && figures.day < 0.6 && screen.night > 0.15 && figures.night > 0.25);
  assert.ok(least > 0 && least < most && most < 0.08 && edge[0] < edge[1] && Math.hypot(...across) < 1.2);
  assert.ok(SCREEN.includes('cabinOutside(veilWay) + uCabinSky[ 2 ]') && SCREEN.includes(`mix(${least}, ${most}, smoothstep(`));
  assert.doesNotMatch(SCREEN, /NaN|undefined/);
});
