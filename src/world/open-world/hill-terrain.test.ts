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
