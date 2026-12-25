import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DUSK, MIRAGE_SKY, SKY_GLSL } from './sky.ts';
import { heldSky, SUNSET_SKY, sunsetAir, sunsetHeld, sunsetSkyGlsl } from './sunset-sky.ts';

const luma = ([red, green, blue]: readonly [number, number, number]): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;

test('the evening sky never burns out: clouds keep their light and dark sides, and only the sun itself is brighter than white', () => {
  const [knee, room] = SUNSET_SKY.knee;
  let last = 0;
  for (let light = 0.1; light < 30; light *= 1.2) {
    const held = sunsetHeld(light, 3);
    assert.ok(held >= last && held < knee + room, `${light.toFixed(2)} is shown as ${held.toFixed(3)}`);
    last = held;
  }
  assert.ok(sunsetHeld(5, 3) > sunsetHeld(1.6, 3) * 2, 'a lit cloud beside its own shadow');
  assert.ok(sunsetHeld(0.5, 0.5) < 0.25, 'the open sky away from the sun is deep');
});

test('the air over the horizon is orange towards the sun and cool behind the car, and the haze over the land lies in between', () => {
  const near = sunsetAir(1), far = sunsetAir(-1), [red, green, blue] = DUSK.fog;
  assert.ok(near[0] > near[2] * 3 && far[0] < far[2] * 1.15);
  assert.ok(luma(near) > luma(far) * 2);
  assert.ok(luma(DUSK.fog) > luma(far) && luma(DUSK.fog) < luma(near) && red > green && green > blue);
});

test('while the city rises the eye opens up for the street, and the sky is held back by the same amount', () => {
  const lift = MIRAGE_SKY.turnLift, text = heldSky(lift), at = (turn: number): number => 1 + lift * 4 * turn * (1 - turn);
  assert.ok(text.includes('uTurn * (1.0 - uTurn)') && Math.abs(at(0.5) - 1 - lift) < 1e-9 && at(0) === 1 && at(1) === 1);
  assert.ok(sunsetSkyGlsl(0.1, lift).includes(text) && SKY_GLSL.fragment.includes(text));
});

test('the light on the land still comes from the sky the city was lit with, only the eye sees the new one', () => {
  assert.match(SKY_GLSL.fragment, /eveningLook\(vec3 dir\)\{ return uProbe > 0\.5 \? duskLook\(dir\) : sunsetLook\(dir\); \}/);
});
