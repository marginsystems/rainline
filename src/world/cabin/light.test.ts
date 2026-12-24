import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../../render/direct-lights.ts';
import { cabinDeclare, cabinFragment, CabinLight, cabinLights, cabinVertex, streetLamps } from './light.ts';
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
  assert.ok(!cabinVertex(standard.vertexShader).includes('uOpen'));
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
