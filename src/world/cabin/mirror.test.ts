import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { readModel } from '../../render/models.ts';
import { MIRROR, MIRROR_DECLARE, MIRROR_SURFACE, MirrorGlass, mirrorShare, rimOf } from './mirror.ts';

const { scene } = await readModel(new Uint8Array(readFileSync('public/models/cockpit.glb')).buffer, ''), glasses: THREE.BufferGeometry[] = [];
scene.traverse((object) => {
  if (object instanceof THREE.Mesh && object.material instanceof THREE.Material && object.material.name === 'MirrorGlass' && object.geometry instanceof THREE.BufferGeometry) glasses.push(object.geometry);
});
const held = (light: number, most: number): number => light / (1 + light / most);

test('every mirror darkens from its own middle to its own edge', () => {
  assert.ok(glasses.length > 0);
  let middles = 0;
  for (const geometry of glasses) {
    const position = geometry.getAttribute('position'), index = geometry.getIndex(), rim = rimOf(position, index);
    assert.equal(rim.count, position.count);
    middles += Array.from(rim.array).filter((value) => value === 0).length;
    assert.ok(index);
    for (let i = 0; i < index.count; i += 3) assert.equal([0, 1, 2].reduce((sum: number, k: number): number => sum + rim.getX(index.getX(i + k)), 0), 2, `face ${i / 3}`);
  }
  assert.equal(middles, 3);
});

test('at night a lamp in the mirror never outshines the road ahead, and the dark keeps its brightness', () => {
  const { day, night } = MIRROR.most, [red, green, blue] = MIRROR.tint;
  assert.ok(night < 0.25 && day > night * 3);
  for (let light = 0; light < 20; light += 0.05) assert.ok(held(light + 0.05, night) > held(light, night) && held(light, night) < night);
  assert.ok(held(0.02, night) > 0.02 * 0.88 && held(0.3, day) > 0.3 * 0.8);
  assert.ok(red < green && green < blue && red > 0.75 && blue < 0.92, 'a little darker than the view ahead, a little cooler');
});

test('the picture in the mirror goes from day to night without a jump', () => {
  const glass = new MirrorGlass(new THREE.Texture()), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader };
  glass.material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
  let last: number = MIRROR.most.day;
  for (let night = 0; night <= 1; night += 0.01) {
    glass.setNight(night);
    const now: unknown = shader.uniforms['uMirrorMost']?.value;
    assert.ok(typeof now === 'number' && now <= last && last - now < 0.02);
    last = now;
  }
  assert.ok(shader.vertexShader.includes('attribute float aRim;') && shader.fragmentShader.includes(MIRROR_SURFACE) && !shader.fragmentShader.includes('#include <map_fragment>'));
});

test('bright points are held back before they are blended, and a point keeps its light wherever it falls between the sixteen reads', () => {
  assert.equal(MIRROR_DECLARE.split('mirrorTap(near + ').length, 17);
  assert.ok(MIRROR_DECLARE.indexOf('/ uMirrorMost') < MIRROR_DECLARE.indexOf('vec3 mirrorSeen'));
  const summed = (part: number): number => [-1, 0, 1, 2].reduce((sum: number, tap: number): number => sum + mirrorShare(part - tap), 0), middle = summed(0.5);
  for (let part = 0; part <= 1; part += 0.05) assert.ok(Math.abs(summed(part) / middle - 1) < 0.03, `at ${part}`);
  assert.ok(mirrorShare(2) < 0.03);
  assert.doesNotMatch(`${MIRROR_DECLARE}${MIRROR_SURFACE}`, /NaN|undefined/);
});
