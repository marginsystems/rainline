import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../../render/direct-lights.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { cabinDeclare, cabinFragment, CABIN_LIGHT, CabinLight, cabinLights, cabinVertex, passing, streetLamps } from './light.ts';
import { paneThrough } from './openings.ts';

const at = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const panes = [
  paneThrough('front', [at(-0.57, -0.24, -1.16), at(1.25, -0.24, -1.16), at(1.04, 0.18, -0.44), at(-0.36, 0.18, -0.44)]),
  paneThrough('left', [at(-0.59, -0.2, -1.06), at(-0.59, -0.2, 0.36), at(-0.43, 0.17, 0.43), at(-0.43, 0.15, -0.47)]),
  paneThrough('right', [at(1.27, -0.2, -1.06), at(1.27, -0.2, 0.36), at(1.11, 0.17, 0.43), at(1.11, 0.15, -0.47)]),
];
const wheel = { at: at(0, -0.305, -0.62), axis: at(0, 0.4067, 0.9135) }, { standard } = THREE.ShaderLib;

test('a lamp that no window lets in costs nothing, before and after the shared change to the lights', () => {
  for (const chunk of [THREE.ShaderChunk.lights_fragment_begin, skipUnlitDirectLights(THREE.ShaderChunk.lights_fragment_begin)]) {
    const next = cabinLights(chunk);
    assert.equal(next.split('directLight.visible = cabinOpen > ').length, 3);
    assert.match(next, /getSpotLightInfo\( spotLight, geometryPosition, directLight \);\s*directLight\.color = vec3\( 0\.0 \);\s*directLight\.visible = false;/);
  }
});

test('nothing is declared twice when the loops over the lamps are written out', () => {
  const loops = cabinLights(THREE.ShaderChunk.lights_fragment_begin).split('#pragma unroll_loop_start').slice(1).map((text) => text.split('#pragma unroll_loop_end')[0] ?? '');
  assert.ok(loops.length > 3);
  for (const loop of loops) for (const line of loop.split('\n')) if (/^\s*(float|vec[234]) /.test(line)) assert.fail(line);
});

test('the shaders carry the light of three windows and the glow of the gauges', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin };
  const text = cabinFragment(standard.fragmentShader, parts, { key: 'test', nap: 'vNap', declare: 'varying float vNap;', surface: 'totalEmissiveRadiance += 1.0;', swaps: { '#include <color_fragment>': 'diffuseColor.rgb *= 0.5;' } });
  for (let i = 0; i < panes.length; i++) assert.ok(text.includes(`uCabinSky[${i}]`));
  assert.ok(text.includes('panes.x *= cabinDash('));
  assert.ok(text.includes('varying float vNap;') && text.includes('(vNap)') && text.includes('diffuseColor.rgb *= 0.5;') && !text.includes('#include <color_fragment>'));
  assert.doesNotMatch(text, /NaN|undefined/);
  const hand = cabinVertex(standard.vertexShader, { hand: true, vertex: { declare: '\nvarying float vNap;', place: '\nvNap = 1.0;' } });
  assert.ok(hand.includes('transformed += _open * uOpen + _pull * uPull;') && hand.includes('vNap = 1.0;'));
  assert.ok(hand.indexOf('objectNormal = wristTurned(objectNormal);') < hand.indexOf('transformed = uWrist + wristTurned(transformed - uWrist);') && hand.indexOf('attribute vec4 _light;') < hand.indexOf('vec3 wristTurned(vec3 way)'));
  assert.doesNotMatch(cabinVertex(standard.vertexShader), /uOpen|wristTurned/);
});

test('the way out of the picture into the cabin is worked out once for every point, and a window it cannot see is never asked', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, text = cabinFragment(standard.fragmentShader, parts, { key: 'test' }), [, main = ''] = text.split('void main() {');
  const turned = main.indexOf('cabinFromView = uCabinTurn * transpose(mat3(viewMatrix));'), wanted = main.indexOf('cabinWanted = smoothstep(');
  assert.ok(turned > 0 && wanted > 0 && Math.max(turned, wanted) < main.indexOf('cabinWay('));
  assert.ok(parts.declare.includes('return cabinFromView * way;') && !parts.declare.includes('transformDirectionByInverseViewMatrix'));
  assert.ok(parts.declare.includes('cabinPanes(vCabinPlace, way, soft, cabinWanted)') && parts.declare.includes('if (panes.x > 0.0) panes.x *= cabinDash('));
  assert.ok(main.includes('if (uCabinGauge.x > 0.0) cabinFill += uCabinGauge * cabinGlow('));
});

test('a street lamp reaches the front edge of the dash whole and the depth of the cabin only in part', () => {
  const { depth: { least, from }, calm } = CABIN_LIGHT, declare = cabinDeclare(panes, wheel), text = cabinFragment(standard.fragmentShader, { panes, declare, chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(least > 0.2 && least < 1 && from[0] < from[1] && from[1] <= 1);
  assert.ok(text.includes(`cabinDepth = mix(${least}, 1.0, smoothstep(`) && declare.includes(' * cabinDepth; }') && declare.split('cabinDepth').length === 3);
  assert.ok(calm.share > 0 && calm.share < 1 && calm.colour[0] > calm.colour[1] && calm.colour[1] > calm.colour[2]);
  assert.ok(text.indexOf('cabinFill = mix(cabinFill, ') < text.indexOf('cabinFill += uCabinGauge * cabinGlow('));
});

test('suede swallows most of the glare that smooth trim gives back', () => {
  const parts = { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { sun, sky } = CABIN_LIGHT.felt;
  const soft = cabinFragment(standard.fragmentShader, parts, { key: 'test', nap: 'vNap' }), smooth = cabinFragment(standard.fragmentShader, parts, { key: 'test' });
  const swallow = `reflectedLight.directSpecular *= mix(1.0, ${sun}, vNap);`;
  assert.ok(soft.includes(swallow) && soft.includes(`radiance *= mix(1.0, ${sky}, vNap);`));
  assert.ok(soft.indexOf(swallow) < soft.indexOf('reflectedLight.directSpecular /= '));
  assert.ok(sun < 0.5 && sky < 0.6 && !smooth.includes(', vNap)'));
});

test('a street lamp lights the seats through the window it stands at, and only while it is near', () => {
  const world = new THREE.Scene(), car = new THREE.Group(), holder = new THREE.Group(), lamp = new THREE.PointLight(0xffffff, 900, 0, 2), own = new THREE.PointLight(0xffffff, 900), light = new CabinLight(panes, wheel);
  holder.rotation.y = Math.PI;
  car.add(holder, own);
  world.add(car, lamp);
  lamp.position.set(8, 4, 0);
  world.updateMatrixWorld(true);
  assert.deepEqual(streetLamps(car), [lamp]);
  light.follow(holder, car);
  const [front, left, right] = light.uniforms.uCabinSky.value.map((sky) => sky.x);
  assert.ok((left ?? 0) > 0 && (left ?? 0) > (front ?? 0) && right === 0, `${front} ${left} ${right}`);
  lamp.position.set(300, 4, 0);
  world.updateMatrixWorld(true);
  light.follow(holder, car);
  assert.ok(light.uniforms.uCabinSky.value.every((sky) => sky.length() === 0));
});

test('at night the lit street puts a little warm light into every window, by day none', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel);
  car.add(holder);
  light.setNight(1);
  light.follow(holder, car);
  for (const { x, y, z } of light.uniforms.uCabinSky.value) assert.ok(x > y && y > z && z > 0 && x < 0.15, `${x} ${y} ${z}`);
  light.setNight(0);
  light.follow(holder, car);
  assert.ok(light.uniforms.uCabinSky.value.every((sky) => sky.length() === 0));
});

test('a street lamp comes into reach without a jump of the light', () => {
  const world = new THREE.Scene(), car = new THREE.Group(), holder = new THREE.Group(), lamp = new THREE.PointLight(0xffffff, 900, 0, 2), light = new CabinLight(panes, wheel), { reach, least } = CABIN_LIGHT.lamp, step = 0.8;
  holder.rotation.y = Math.PI;
  car.add(holder);
  world.add(car, lamp);
  let last = 0, most = 0;
  for (let away = reach + step; away > least * 4; away -= step) {
    lamp.position.set(away, 0, 0);
    world.updateMatrixWorld(true);
    light.follow(holder, car);
    const now = light.uniforms.uCabinSky.value[1]?.x ?? 0;
    assert.ok(now >= last && (last > 0 || now < 0.001), `${last} to ${now} at ${away} m`);
    last = now;
    most = Math.max(most, now);
  }
  assert.ok(most > 0.1);
});

test('daylight fills the cabin more than the night does and bounces into its deepest shade', () => {
  const light = new CabinLight(panes, wheel), { value } = light.uniforms.uCabinFill;
  light.setNight(0);
  const [fill, bounce] = value.toArray();
  light.setNight(1);
  assert.ok(fill > value.x && value.x > 1 && bounce > value.y && value.y > 0);
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.ok(text.includes('uniform vec2 uCabinFill;') && text.includes('cabinOutside(vec3(0.0, 1.0, 0.0)) * uCabinFill.y') && text.includes('PI * uCabinFill.x'));
});

test('the sun is strong in the cabin by day, a street lamp by night, and a lamp of the tunnel is held back', () => {
  const car = new THREE.Group(), holder = new THREE.Group(), light = new CabinLight(panes, wheel), { value } = light.uniforms.uCabinGain, { gain } = CABIN_LIGHT;
  car.add(holder);
  light.setNight(0);
  light.follow(holder, car, 60);
  assert.deepEqual(value.toArray(), [gain.sun.day, gain.lamp.day]);
  light.setNight(1);
  light.follow(holder, car, 926);
  assert.deepEqual(value.toArray(), [gain.sun.night, gain.lamp.night]);
  assert.ok(gain.sun.day > gain.sun.night && gain.lamp.night > gain.lamp.day);
  let last = Number.NaN, least = Infinity;
  for (let station = STATION.tunnelFrom - 40; station < STATION.tunnelTo + 60; station += 0.5) {
    light.follow(holder, car, station);
    if (Number.isFinite(last)) assert.ok(Math.abs(value.y - last) < gain.lamp.night * 0.04, `${last} to ${value.y} at ${station}`);
    last = value.y;
    least = Math.min(least, last);
  }
  assert.ok(Math.abs(least - gain.lamp.night * gain.tunnel) < 1e-6 && Math.abs(last - gain.lamp.night) < 1e-6);
});

test('the light of the street rises and falls along the way without a step, and not at every window at once', () => {
  const { deep, apart } = CABIN_LIGHT.passing;
  let low = Infinity, high = 0, unlike = 0, last = passing(900, 0);
  for (let station = 900; station < 1200; station += 0.25) {
    const now = passing(station, 0);
    assert.ok(now > 1 - deep - 1e-9 && now < 1 + deep + 1e-9 && Math.abs(now - last) < 0.04, `${last} to ${now} at ${station}`);
    assert.ok(Math.abs(passing(station, 1) - passing(station + apart, 0)) < 1e-9);
    [low, high, unlike, last] = [Math.min(low, now), Math.max(high, now), Math.max(unlike, Math.abs(now - passing(station, 1))), now];
  }
  assert.ok(high - low > deep && unlike > deep / 2);
});

test('the dashboard, the dials and the screen light what faces them', () => {
  const text = cabinFragment(standard.fragmentShader, { panes, declare: cabinDeclare(panes, wheel), chunk: THREE.ShaderChunk.lights_fragment_begin }, { key: 'test' });
  assert.equal(text.split('cabinGlow(').length, 5);
  assert.ok(text.includes('uniform vec2 uCabinGain;') && text.includes('cabinOpen * uCabinGain.x;') && text.includes('( uCabinGain.y / ( 1.0 + '));
  assert.ok(text.indexOf('radiance.gb = min(') > text.indexOf('radiance = mix(radiance, getIBLRadiance('));
});

test('a shape is moved before it is put into the picture, after the hand has bent', () => {
  const vertex = { declare: '', shape: '\ntransformed.x += 1.0;', place: '\nvCabinPlace.x += 1.0;' };
  for (const hand of [false, true]) {
    const text = cabinVertex(standard.vertexShader, { hand, vertex }), moved = text.indexOf('transformed.x += 1.0;');
    assert.ok(moved > text.indexOf('#include <begin_vertex>') && moved < text.indexOf('#include <project_vertex>') && text.indexOf('vCabinPlace.x += 1.0;') > text.indexOf('#include <project_vertex>'));
    if (hand) assert.ok(moved > text.indexOf('transformed = uWrist + '));
  }
});

test('the gauges glow only at night', () => {
  const light = new CabinLight(panes, wheel);
  light.setNight(0);
  assert.equal(light.uniforms.uCabinGauge.value.length(), 0);
  light.setNight(1);
  assert.ok(light.uniforms.uCabinGauge.value.x > light.uniforms.uCabinGauge.value.z);
});
