import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { CHASE_VIEW, NATIVE_HEIGHT_PIXELS, pixelsAcross } from '../render/pixel-footprint.ts';
import { createRain, RAIN, rainShown } from './rain.ts';
import { STORM } from './storm.ts';

test('the first drops stay faint, so they do not lie over a sunset road like scratches, and the weakest squall of a night is as thick as ever', () => {
  const night = Number(/rainAmount: ([\d.]+)/.exec(readFileSync('src/world/mirage/venue.ts', 'utf8'))?.[1]), least = night * STORM.squallMinShare;
  assert.equal(rainShown(0), 0);
  for (const strength of [least, night, 1, 1.15]) assert.equal(rainShown(strength), strength);
  assert.ok(rainShown(least * 0.4) * RAIN.opacity < 0.012);
});

test('rain grows with the weather and never jumps', () => {
  for (let strength = 0; strength < 1.15; strength += 0.01) {
    const step = rainShown(strength + 0.01) - rainShown(strength);
    assert.ok(step >= 0 && step < 0.035, String(strength));
  }
});

test('a streak never gets thinner than a pixel, a far one is fainter instead, and it follows the size of the picture', () => {
  const { object } = createRain([1, 1, 1]), { vertexShader, uniforms } = object.material as THREE.ShaderMaterial;
  const glsl = (name: string): string => (vertexShader.split(`float ${name} = `)[1]?.split(';')[0] ?? '').replaceAll('projectionMatrix[1][1]', 'zoom').replaceAll('-view.z', 'away');
  const streak = new Function('away', 'zoom', 'uTall', `const { max } = Math, least = ${glsl('least')}, wide = ${glsl('wide')}, held = ${glsl('held')}; return [wide, held];`) as (away: number, zoom: number, tall: number) => [number, number];
  const { widestFovDegrees } = CHASE_VIEW, zoom = 1 / Math.tan(widestFovDegrees * Math.PI / 360);
  for (const tall of [360, 1080, NATIVE_HEIGHT_PIXELS]) {
    let before = Infinity;
    for (const away of [RAIN.near[0], 3, 8, ...RAIN.far]) {
      const [wide, held] = streak(away, zoom, tall);
      assert.ok(pixelsAcross(wide, away, widestFovDegrees, tall) > 1.2, `${away} m on ${tall} lines`);
      assert.ok(Math.abs(wide * held - RAIN.widthMetres) < 1e-9 && held <= before);
      before = held;
    }
    assert.ok(before < 0.4, 'the farthest rain is a veil, not scratches');
  }
  Reflect.apply(object.onBeforeRender, object, [{ getCurrentViewport: (into: THREE.Vector4) => into.set(0, 0, 1280, 720) }]);
  assert.equal(uniforms['uTall']?.value, 720);
});

test('every drop is one small sheet with soft ends and sides, and a thinner rain draws fewer of them', () => {
  const { object } = createRain([1, 1, 1]), { geometry } = object, place = geometry.getAttribute('position'), corner = geometry.getAttribute('aCorner'), seed = geometry.getAttribute('aSeed'), order: readonly number[] = [...(geometry.getIndex()?.array ?? [])];
  assert.ok(order.length === RAIN.drops * 6 && place.count === RAIN.drops * 4 && place.count < 2 ** 16);
  for (const drop of [0, 1, RAIN.drops - 1]) {
    const corners = [0, 1, 2, 3].map((i) => drop * 4 + i);
    assert.equal(new Set(corners.map((i) => [place.getX(i), place.getY(i), place.getZ(i), seed.getX(i)].join())).size, 1);
    assert.deepEqual(corners.map((i) => [corner.getX(i), corner.getY(i)]), [[0, -1], [0, 1], [1, -1], [1, 1]]);
    assert.deepEqual([...new Set(order.slice(drop * 6, drop * 6 + 6))].sort((a, b) => a - b), corners);
  }
  const soft = new Function('side', 'end', `return ${(/float soft = ([^;]+);/.exec((object.material as THREE.ShaderMaterial).fragmentShader)?.[1] ?? '').replaceAll('vStreak.y', 'side').replaceAll('vStreak.x', 'end')};`) as (side: number, end: number) => number;
  assert.equal(soft(0, 0.5), 1);
  for (const [side, end] of [[-1, 0.5], [1, 0.5], [0, 0], [0, 1]] as const) assert.equal(soft(side, end), 0);
  assert.equal(createRain([1, 1, 1], 0.5).object.geometry.drawRange.count, RAIN.drops * 3);
});

test('rain shows where light falls through it: nearly nothing on a dark sky, and no two streaks alike', () => {
  const { object } = createRain([1, 1, 1]), { vertexShader, fragmentShader } = object.material as THREE.ShaderMaterial, { sky, length, bright, lamps, headlights, broken } = RAIN;
  assert.ok(sky.share <= 0.15 && sky.from < sky.to);
  for (const [least, most] of [length, bright]) assert.ok(most / least > 5);
  assert.ok(lamps.dim < 1 && lamps.lit > 1 && headlights.gain > 0);
  assert.ok(vertexShader.includes('fract(aSeed *') && vertexShader.includes('slant'));
  assert.ok(broken.deep < 1 && fragmentShader.includes('fwidth(along)'));
});

test('lamps, headlights and the dark sky shape the rain by night only: by day every drop is lit alike', () => {
  const rain = createRain([1, 1, 1]), { uniforms, vertexShader } = rain.object.material as THREE.ShaderMaterial, camera = new THREE.PerspectiveCamera();
  rain.update(camera, 0, 1);
  assert.equal(uniforms['uNight']?.value, 1);
  rain.update(camera, 0.02, 1, 0.25);
  assert.equal(uniforms['uNight']?.value, 0.25);
  for (const line of ['float lit =', 'float beam =', 'float against =']) assert.match(vertexShader.split('\n').find((text) => text.includes(line)) ?? '', /uNight \*/, line);
});

test('a drop close to the lens or far off is wider and much fainter than one in focus', () => {
  const { defocus, veil, keeps, widthMetres } = RAIN;
  for (const blur of [defocus.metres, veil.metres]) assert.ok((widthMetres / (widthMetres + blur)) ** keeps < 0.35);
  assert.ok(defocus.from < defocus.to && defocus.to < veil.from && veil.from < veil.to);
});
