import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../sim/math.ts';
import { COURSE_METRES, STATION } from '../../sim/mirage/course.ts';
import { stableShadowReceivers } from '../render/stable-shadows.ts';
import { BARE, coatFragment, coatLights } from './car-coat.ts';
import { CAR_SHADE, CAR_SHADE_DECLARE, carShade, smearedSun, TRAFFIC_MIRROR } from './car-shade.ts';
import { BAKED } from './mirage/baked.ts';
import { GROUND } from './mirage/ground.ts';
import { rigFragment } from './rig-skin.ts';
import { streetFragment } from './street-car.ts';

const { edge: [dark, bright], smear, left, above, taps } = CAR_SHADE, { fragmentShader } = THREE.ShaderLib.physical, { lerp } = THREE.MathUtils;
const ACROSS = [-GROUND.edge, -11, -10, -7, -4.6, -2.3, 0, 2.3, 4.6, 7, 10, 11, GROUND.edge], LANES = [-2.3, 0, 2.3], FULL = 255;
const LONG = STATION.rampFrom + COURSE_METRES - STATION.shoreFrom, ROWS = Math.ceil(LONG / GROUND.step), FRAME = 150 / 3.6 / 60;
const file = readFileSync(`public/${BAKED.file}`), lit = file.subarray(BAKED.header);
const slot = (row: number, column: number): number => (lit[(Math.min(Math.max(row, 0), ROWS) * ACROSS.length + column) * 4 + 3] ?? 0) / FULL;

function roadSun(station: number, lateral: number): number {
  const along = mod(station - STATION.shoreFrom, COURSE_METRES) / LONG * ROWS, row = Math.floor(along), column = Math.max(ACROSS.findIndex((at) => at >= lateral), 1);
  const from = ACROSS[column - 1] ?? 0, share = (lateral - from) / ((ACROSS[column] ?? 0) - from), at = (line: number): number => lerp(slot(line, column - 1), slot(line, column), share);
  return lerp(at(row), at(row + 1), along - row);
}

const carSun = (station: number, lateral: number): number => smearedSun((along, across) => roadSun(station + along, lateral + across));
const stretch = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) }, (_, i) => from + i * step);
const byDay = (step: number): number[][] => [stretch(0, STATION.tunnelFrom, step), stretch(STATION.shoreFrom + 2, COURSE_METRES, step)];

test('where the road around the car lies in the sun the car keeps all of its light, and where the road lies in the shade the car is in the shade', () => {
  let sunny = 0, shaded = 0;
  for (const station of byDay(1).flat()) for (const lateral of LANES) {
    const around = taps.map(([along, across]) => roadSun(station + along * smear.along, lateral + across * smear.across)), car = carSun(station, lateral);
    if (Math.min(...around) >= bright) assert.equal(car, 1, `${station} ${lateral}`);
    if (Math.max(...around) <= dark) assert.equal(car, 0, `${station} ${lateral}`);
    if (car === 1) sunny++;
    if (car === 0) shaded++;
    assert.ok(Math.abs(car - roadSun(station, lateral)) < 0.3, `${station} ${lateral}: ${car}`);
  }
  assert.ok(sunny > 2000 && shaded > 150, `${sunny} ${shaded}`);
});

test('the shade runs over the car in several frames, never in one', () => {
  for (const part of byDay(FRAME)) for (const lateral of LANES) part.forEach((station, i) => assert.ok(i === 0 || Math.abs(carSun(station, lateral) - carSun(station - FRAME, lateral)) < 0.25, `${station} ${lateral}`));
  const wall = (station: number): number => smearedSun((along) => (station + along < 0 ? 1 : 0)), crossing = stretch(-3, 3, FRAME).map(wall);
  crossing.forEach((share, i) => assert.ok(i === 0 || (share <= (crossing[i - 1] ?? 1) && (crossing[i - 1] ?? 1) - share < 0.35), `${i}`));
  assert.ok(crossing[0] === 1 && crossing.at(-1) === 0 && crossing.filter((share) => share > 0 && share < 1).length >= 4);
});

test('in the shade a car keeps the light of the sky, a little cooler, and loses most of the light of the sunny road', () => {
  const [red, green, blue] = left.sky;
  assert.ok(red < green && green < blue && blue - red < 0.2 && red > 0.35 && blue < 0.8);
  assert.ok(left.bounce < red && left.mirror > red && left.mirror < 0.95, 'the sky a car mirrors in the shade stays bright');
  assert.ok(smearedSun(() => 1) === 1 && smearedSun(() => 0) === 0 && smear.along * 2 < 4.4 && smear.across < 0.5);
  const [ahead, aside] = [0, 1].map((k) => taps.reduce((sum, tap) => sum + (tap[k] ?? 0), 0));
  assert.ok(Math.abs(ahead ?? 1) < 0.01 && Math.abs(aside ?? 1) < 0.2, 'the taps lie evenly around the point');
});

test('all cars read the shadow of the scenery, never their own, and nothing changes at night', () => {
  const shaders = { coat: coatFragment(fragmentShader, BARE), rig: rigFragment(fragmentShader, 'paint'), street: streetFragment(fragmentShader, 'Body') }, nights = { coat: 'uCarNight', rig: 'uRig.y', street: 'uStreet.x' } as const;
  for (const [name, source] of Object.entries(shaders)) {
    const night = nights[name as keyof typeof nights];
    assert.ok(source.includes(CAR_SHADE_DECLARE) && source.includes(`if (${night} < 1.0) {`) && source.includes(`* (1.0 - ${night}));`), name);
    assert.equal(source.split('float carSun = 1.0;').length, 2, name);
    assert.equal(source.split('uniform mat4 directionalShadowMatrix').length, 2, name);
    assert.ok(source.indexOf('#include <shadowmap_pars_fragment>') < source.indexOf('texture(directionalShadowMap[0]'), name);
  }
  assert.ok(above.car > 4.7 && above.rig > above.car && shaders.rig.includes(`viewMatrix).xyz * ${above.rig}.0;`) && shaders.coat.includes(`viewMatrix).xyz * ${above.car}.0;`));
  assert.ok(stableShadowReceivers(THREE.ShaderChunk.shadowmap_pars_fragment).includes('float shadowCover( vec4 shadowCoord )'));
});

test('the light of the road and the mirror fall with the shade before they are put together, and glass, which takes no shadow, loses the glint of the sun', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), shade = lights.indexOf('float carSun = 1.0;');
  assert.ok(shade > lights.indexOf('bodyLeast = vec3(1.0') && shade < lights.indexOf('irradiance *= coatShade;') && lights.indexOf('bodyLeast *= carBounce;') < lights.indexOf('max(bodyLeast *'));
  assert.ok(lights.indexOf('bodyDeep *= carMirror;') < lights.indexOf('* bodySheen * bodyDeep'));
  assert.match(carShade('way', 'night'), /if \(!receiveShadow\) \{\s+reflectedLight\.directDiffuse \*= carSun;\s+reflectedLight\.directSpecular \*= carSun;\s+#ifdef USE_CLEARCOAT\s+clearcoatSpecularDirect \*= carSun;/);
  for (const text of [carShade('way', 'night'), TRAFFIC_MIRROR, CAR_SHADE_DECLARE]) {
    assert.equal(text.split('{').length, text.split('}').length);
    assert.equal(text.split('#if').length, text.split('#endif').length);
    assert.doesNotMatch(text, /undefined|NaN|[*+(,] ?\d+[,)]/);
  }
});
