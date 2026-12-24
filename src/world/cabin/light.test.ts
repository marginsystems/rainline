import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../../render/direct-lights.ts';
import { cabinDeclare, cabinFragment, CABIN_LIGHT, CabinLight, cabinLights, cabinVertex, streetLamps } from './light.ts';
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

test('the gauges glow only at night', () => {
  const light = new CabinLight(panes, wheel);
  light.setNight(0);
  assert.equal(light.uniforms.uCabinGauge.value.length(), 0);
  light.setNight(1);
  assert.ok(light.uniforms.uCabinGauge.value.x > light.uniforms.uCabinGauge.value.z);
});
