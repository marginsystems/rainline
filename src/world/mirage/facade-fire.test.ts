import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { facadeMaterial } from './facade.ts';
import { FIRE, FIRE_END, FIRE_START, fireOnTown, fireOnWall } from './facade-fire.ts';
import { createMirageUniforms, finish } from './finish.ts';
import { launchLight } from './launch-light.ts';

const { house, patch, relief, glass, roofs } = FIRE;
const texts = { start: FIRE_START, wall: fireOnWall('0.25'), end: FIRE_END, town: fireOnTown(-24, 180) };

const compiled = (material: THREE.Material): string => {
  const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader.fragmentShader;
};

test('no tower is lit like the next and no wall evenly, but the changes are wider than its windows', () => {
  assert.ok(house[0] < house[1] * 0.6 && patch.share[0] < patch.share[1] / 2 && (house[0] + house[1]) * (patch.share[0] + patch.share[1]) / 4 < 1.1 && patch.over[1] - patch.over[0] > 0.4);
  assert.ok(patch.size[0] > 15 && patch.size[1] > patch.size[0] * 2, 'they stand upright like the shadow of a neighbour');
  assert.ok(relief.floor.dark < 0.6 && relief.jamb > 1 && relief.melted < 1);
});

test('panes show the glow as a mirror does and never as bright as the wall of a lamp-lit room', () => {
  assert.ok(glass.tight[0] < glass.tight[1] && glass.broad < glass.gain / 5 && glass.loose < glass.tight[0]);
  assert.match(texts.wall, /fireGlass = uBlaze \* .* \* facadeGlass \* own \* own \* fireShown/);
  assert.match(texts.end, /diffuseColor\.rgb \* \(1\.0 - facadeGlass\) \* uBlaze/);
});

test('by day the light of the launch stays what it was', () => {
  assert.ok(texts.start.endsWith('totalEmissiveRadiance *= 1.0 - uTurn;') && texts.end.endsWith('+ fireGlass) * uTurn;'));
  assert.match(texts.town, /\*= mix\(1\.0, .*, uTurn\);/);
});

test('it comes and goes with the flame: everything it changes is the light of the flame itself', () => {
  const material = facadeMaterial(createMirageUniforms(), 'facade', { world: 'night', baked: true }), fragment = compiled(material);
  assert.equal(material.emissive.getHex(), 0);
  assert.ok(fragment.indexOf('vec3 blazeWay') < fragment.indexOf('vec3 fireWay') && fragment.includes(texts.end));
  for (const [name, text] of Object.entries(texts)) assert.ok(text.includes('if (uBlaze.r > 0.0)'), name);
});

test('rock, road and steel stand in the same light as the towers at night', () => {
  const fragment = compiled(finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'fire', {}));
  assert.ok(fragment.includes(`${launchLight('blazeWay')}, uTurn);`));
});

test('a house behind another stays in its shadow until the rocket stands above the roofs', () => {
  assert.ok(roofs.dark > 0.6 && roofs.dark < 1 && roofs.high[1] - roofs.high[0] > 4 && roofs.ahead > 5);
  assert.match(texts.town, /- townFlame\.y \/ townFlat \* /);
});

test('every number in the text is written as a decimal and every bracket closes', () => {
  for (const [name, text] of Object.entries(texts)) {
    assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.])/g), null, name);
    for (const [open, close] of [['(', ')'], ['{', '}']] as const) assert.equal(text.split(open).length, text.split(close).length, name);
  }
});
