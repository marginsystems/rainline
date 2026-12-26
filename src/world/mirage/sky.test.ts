import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../../sim/mirage/course.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { BLAZE } from './finish.ts';
import { LAUNCH_SITE } from './launch-site.ts';
import { NIGHT_HILLS } from './night-hills.ts';
import { DAY_SKY } from './day-sky.ts';
import { bayDark, DAY, DUSK, fogDensityAt, fogTurnAt, handOver, loadSkyPhotos, MIRAGE_SKY, NIGHT, NIGHT_SKY, skiesAt, SKY_GLSL, SKY_SHOT, skyMaterial, streetShade } from './sky.ts';
import { nightAt } from './turning.ts';

test('sky photos ready before the scene supply the first capture without another capture', async () => {
  const photos = loadSkyPhotos(async (file) => Object.assign(new THREE.Texture(), { name: file }));
  await photos.loaded;
  const { tDay, tDusk, tView, uPhotos } = photos.uniforms;
  assert.deepEqual([tDay.value.name, tDusk.value.name, tView.value.name, uPhotos.value], [SKY_SHOT.day.file, SKY_SHOT.dusk.file, DAY_SKY.file, 1]);
  let captures = 1;
  photos.refreshIfLate(() => { captures++; });
  await Promise.resolve();
  assert.equal(captures, 1);
  photos.dispose();
});

test('late sky photos refresh the lighting once and a missing view falls back to the day photo', async () => {
  const photos = loadSkyPhotos(async (file) => file === DAY_SKY.file ? null : new THREE.Texture());
  let updates = 0;
  photos.refreshIfLate(() => { updates++; });
  assert.equal(photos.uniforms.uPhotos.value, 0);
  await photos.loaded;
  assert.equal(updates, 1);
  assert.equal(photos.uniforms.tView.value, photos.uniforms.tDay.value);
  photos.dispose();
});

test('retiring a sky leaves the next one free to use the same photos', async () => {
  const photos = loadSkyPhotos(async () => new THREE.Texture()), updates: string[] = [];
  const retire = photos.refreshIfLate(() => { updates.push('old'); });
  retire();
  photos.refreshIfLate(() => { updates.push('new'); });
  await photos.loaded;
  assert.deepEqual(updates, ['new']);
  assert.equal(photos.uniforms.uPhotos.value, 1);
  photos.dispose();
});

test('an incomplete or abandoned sky keeps the fallback and releases every photo that arrives', async () => {
  for (const abandoned of [false, true]) {
    let updates = 0, released = 0;
    const photos = loadSkyPhotos(async (file) => {
      if (!abandoned && file === SKY_SHOT.dusk.file) return null;
      const texture = new THREE.Texture();
      texture.addEventListener('dispose', () => { released++; });
      return texture;
    });
    photos.refreshIfLate(() => { updates++; });
    if (abandoned) photos.dispose();
    await photos.loaded;
    if (!abandoned) photos.dispose();
    assert.deepEqual([updates, photos.uniforms.uPhotos.value, released], [0, 0, abandoned ? 4 : 3]);
  }
});

test('the sun is out while it hands over to the moon, so no shadow turns in a lit frame', () => {
  assert.equal(handOver(MIRAGE_SKY.nightTurn), 0);
  assert.equal(handOver(0), 1);
  assert.equal(handOver(1), 1);
  for (let night = 0; night < 1; night += 0.008) assert.ok(Math.abs(handOver(night + 0.008) - handOver(night)) < 0.05, String(night));
});

test('the hills never drown in haze while the night gives way to the day', () => {
  const HILL = 1500, light = (night: number): number => {
    const colour = lerp(DAY.fog[1], NIGHT.fog[1], fogTurnAt(night, 0)), exposure = lerp(DAY.exposure, NIGHT.exposure, night);
    return (1 - Math.exp(-((fogDensityAt(night, 0) * HILL) ** 2))) * colour * exposure;
  };
  for (let night = 0; night <= 1; night += 0.02) assert.ok(light(night) < light(0) * 1.25, `${night.toFixed(2)}: ${(light(night) / light(0)).toFixed(2)}`);
  for (const [night, dusk, act] of [[0, 0, DAY], [0, 1, DUSK], [1, 0, NIGHT], [1, 1, NIGHT]] as const) assert.ok(Math.abs(fogDensityAt(night, dusk) - act.fogDensity) < 1e-12, `${night} ${dusk}`);
  for (let night = 0; night < 1; night += 0.01) assert.ok(fogDensityAt(night + 0.01, 0) >= fogDensityAt(night, 0));
});

test('at dawn the haze on the far hills brightens with the sky behind their ridge, never ahead of it', () => {
  const { ridge } = MIRAGE_SKY, open = [0.52, 0.085] as const, step = 0.01;
  for (let night = 0; night <= 1; night += step) {
    const dark = nightAt(night, ridge), sky = open[0] * (1 - dark) ** 2 + open[1] * dark, haze = lerp(DAY.fog[1], NIGHT.fog[1], fogTurnAt(night, 0));
    assert.ok(haze < sky * 1.05, `${night.toFixed(2)}: ${(haze / sky).toFixed(2)}`);
    assert.ok(Math.abs(fogTurnAt(night + step, 0) - fogTurnAt(night, 0)) < step * 3.5 && fogTurnAt(night + step, 0) >= fogTurnAt(night, 0));
  }
  for (const dusk of [0, 1]) assert.deepEqual([fogTurnAt(0, dusk), fogTurnAt(1, dusk)], [0, 1]);
});

test('the shaded harbour street gets warm light back from its sunny side, and both that and the eye come and go without a step', () => {
  const { lift, fill, from, until } = MIRAGE_SKY.street, metre = 0.9, [warm, middle, cool] = fill, most = Math.max(lift, warm - 1);
  assert.ok(warm > middle && middle > cool && cool > 1);
  assert.equal(streetShade((from[1] + until[0]) / 2), 1);
  for (let station = 0; station < COURSE_METRES; station += metre) {
    const { night, dusk, shelter } = worldAt(station), share = streetShade(station);
    if (share > 0) assert.deepEqual([night, dusk, shelter], [0, 0, 0], `${station}`);
    if (station < STATION.spanTo || station > until[1]) assert.equal(share, 0, `${station}`);
    assert.ok(Math.abs(streetShade(station + metre) - share) * most < 0.02, `${station}`);
  }
});

test('the sky in reflections turns from one light into the next in small steps', () => {
  const light = { day: [1, 0, 0], dusk: [0, 1, 0], night: [0, 0, 1] } as const, step = 1 / 132;
  const shown = (night: number, dusk: number): number[] => {
    const { from, to, share } = skiesAt(night, dusk);
    return light[from].map((part, i) => part + ((light[to][i] ?? 0) - part) * share);
  };
  const walk: (readonly [number, number])[] = [];
  for (let dusk = 0; dusk < 1; dusk += step) walk.push([0, dusk]);
  for (let night = 0; night < 1; night += step) walk.push([night, 1]);
  for (let dusk = 1; dusk > 0; dusk -= step) walk.push([1, dusk]);
  for (let night = 1; night > 0; night -= step) walk.push([night, 0]);
  walk.push([0, 0]);
  let before = shown(0, 0);
  for (const [night, dusk] of walk) {
    const now = shown(night, dusk);
    for (const [i, part] of now.entries()) assert.ok(Math.abs(part - (before[i] ?? 0)) < 0.04, `${night} ${dusk}: ${before} to ${now}`);
    before = now;
  }
  assert.deepEqual([shown(0, 0), shown(0, 1), shown(1, 1), shown(1, 0)], [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 1]]);
});

const FIRE = LAUNCH_SITE.blaze.colour;
const besideFire = (degrees: number, sky: readonly [number, number, number]): readonly [number, number, number] => {
  const { wide, wideCurve, pale, air, airCurve, veil, veilCurve } = BLAZE.sky, toward = Math.max(Math.cos(degrees * Math.PI / 180), 0);
  const lit = (i: 0 | 1 | 2): number => sky[i] * (1 + (veil[i] - 1) * toward ** veilCurve) + FIRE[i] * (pale[i] * wide * toward ** wideCurve + air * toward ** airCurve);
  return [lit(0), lit(1), lit(2)];
};

test('the launch glow runs from warm to blue in small steps and never through violet', () => {
  for (const sky of [NIGHT_SKY.high, NIGHT_SKY.low, NIGHT_HILLS.sky.high, NIGHT_HILLS.sky.low]) {
    let before = besideFire(0, sky);
    assert.ok(before[0] > before[1] && before[1] > before[2]);
    for (let degrees = 1; degrees <= 100; degrees++) {
      const now = besideFire(degrees, sky), [red, green, blue] = now;
      assert.ok(green > Math.min(red, blue) * 0.88, `${degrees}: ${now}`);
      for (const [i, part] of now.entries()) assert.ok(Math.abs(part - (before[i] ?? 0)) < 0.012, `${degrees}: ${before} to ${now}`);
      before = now;
    }
    assert.ok(before[2] > before[1] && before[1] > before[0]);
    const aside = besideFire(40, sky);
    assert.ok(aside[0] + aside[1] + aside[2] < (sky[0] + sky[1] + sky[2]) * 1.3, `the launch lights the sky far beside it like day: ${aside}`);
  }
});

test('the launch warms the clouds behind it but never turns them into clouds of the day', () => {
  const { cloud } = BLAZE.sky, { open, most, curve } = NIGHT_SKY.form, lit = FIRE.map((part) => part * cloud * open * most ** curve);
  assert.ok((lit[0] ?? 0) > 0.1 && (lit[0] ?? 1) < 0.3, `${lit}`);
});

test('a night cloud fades out over a wide band and takes its shape from the photo, not from a flat mask', () => {
  const { edge, form } = NIGHT_SKY;
  assert.ok(edge.to - edge.from > 0.5 && edge.share > 0 && edge.share < 1);
  assert.ok(form.least < 0.5 && form.most > 1.5 && form.behind < form.open);
  assert.ok(SKY_GLSL.fragment.includes('blazeSky(dir, cloud * pow(max(form, 0.0)'));
});

test('the sky dome and the sky in reflections are one program, because three.js adds no lines of its own to a raw text', () => {
  const dome = skyMaterial({}), probe = skyMaterial({});
  assert.ok(dome.isRawShaderMaterial && dome.glslVersion === '300 es');
  assert.equal(dome.fragmentShader, probe.fragmentShader);
  assert.equal(dome.vertexShader, probe.vertexShader);
  for (const text of [dome.vertexShader, dome.fragmentShader]) {
    const own = text.replace(/^(?:#define|precision) .*$/gm, '');
    assert.doesNotMatch(own, /#include|texture2D\(|attribute |toneMapping|isOrthographic|viewMatrix\b/);
  }
  assert.match(dome.fragmentShader, /uniform vec3 cameraPosition;/);
});

test('the night grows darker out over the bay, slowly, and the harbour town by day gets none of it', () => {
  const { dim, from, until } = MIRAGE_SKY.bay;
  assert.ok(dim > 0.1 && dim < 0.35, `${dim}`);
  assert.equal(bayDark(from[0]), 0);
  assert.equal(bayDark(1420), 1);
  assert.equal(bayDark(until[1]), 0);
  for (let station: number = from[0] - 5; station < until[1] + 5; station++) assert.ok(Math.abs(bayDark(station + 1) - bayDark(station)) * dim < 0.005, `${station}`);
});
