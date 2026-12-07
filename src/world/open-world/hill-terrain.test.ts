import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HILL_TERRAIN, patchHillShader, planarHillUvs, type HillShader } from './hill-terrain.ts';

test('hillsides are textured in world metres so every hill shares one ground scale', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 4, 0, HILL_TERRAIN.groundMetres, 9, -2 * HILL_TERRAIN.groundMetres], 3));
  planarHillUvs(geometry);
  const uv = geometry.getAttribute('uv');
  assert.deepEqual([uv.getX(0), uv.getY(0), uv.getX(1), uv.getY(1)], [0, 0, 1, -2]);
});

test('the hillside shader blends scanned ground and rock by slope', () => {
  const shader: HillShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>',
  };
  patchHillShader(shader, new THREE.Texture());
  assert.ok('uHillRock' in shader.uniforms);
  assert.ok(shader.fragmentShader.includes('hillRockShare'));
  assert.ok(shader.vertexShader.includes('vHillNormal'));
});

function patched(): HillShader {
  const shader: HillShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
    fragmentShader: '#include <common>\n#include <map_fragment>\n#include <normal_fragment_maps>',
  };
  patchHillShader(shader, new THREE.Texture());
  return shader;
}

test('chaparral covers the raised slopes with domed shrub crowns', () => {
  const fragment = patched().fragmentShader;
  assert.ok(fragment.includes('vec4 hillCrowns(vec2 p)'));
  assert.ok(fragment.includes('hillScrub * (1.0 - hillRockShare'));
  assert.ok(fragment.includes('normal = normalize(normal + (viewMatrix * vec4(hillCrownTilt.x, 0.0, hillCrownTilt.y, 0.0)).xyz);'));
  assert.ok(fragment.indexOf('hillScrub') < fragment.indexOf('normal = normalize(normal + '));
});

test('chaparral stays off the flat field and skips crown work where there is none', () => {
  const [low, high] = HILL_TERRAIN.chaparral.rise;
  assert.ok(low > 0 && high > low);
  const fragment = patched().fragmentShader;
  assert.ok(fragment.includes('vHillWorld.y);'));
  const branch = fragment.indexOf('if (hillScrub > 0.0) {');
  assert.ok(branch > 0);
  assert.ok(fragment.indexOf('hillCrown = hillCrowns(') > branch);
  assert.ok(fragment.indexOf('fwidth(vHillWorld.xz)') < branch);
});

test('crown detail fades before it drops below a pixel', () => {
  const [sharp, soft] = HILL_TERRAIN.chaparral.crownFade;
  assert.ok(sharp < soft && soft < 1);
  assert.ok(HILL_TERRAIN.chaparral.clumpMetres * soft < HILL_TERRAIN.chaparral.patchMetres);
});

test('flat ground hands off to the grass canopy colour where the blades thin out', () => {
  const fragment = patched().fragmentShader;
  const canopy = HILL_TERRAIN.canopy;
  assert.ok(fragment.includes(`hillNoise(vHillWorld.xz * ${canopy.fieldScale} + ${canopy.fieldOffset.toFixed(1)})`));
  assert.ok(fragment.includes('distance(cameraPosition.xz, vHillWorld.xz)'));
  assert.ok(fragment.includes('hillGround = mix(hillGround, canopyColour, canopyShare);'));
  assert.ok(canopy.reach[0] > 0 && canopy.reach[1] > canopy.reach[0] && canopy.share <= 1);
  assert.ok(canopy.flat[1] < HILL_TERRAIN.chaparral.rise[1]);
});
