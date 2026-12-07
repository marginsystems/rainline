import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { fieldBareShare, fieldHash, fieldNoise, HILL_TERRAIN, patchHillShader, planarHillUvs, type HillShader } from './hill-terrain.ts';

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
  patchHillShader(shader, new THREE.Texture(), new THREE.Texture(), new THREE.Texture());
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
  patchHillShader(shader, new THREE.Texture(), new THREE.Texture(), new THREE.Texture());
  return shader;
}

test('chaparral covers the raised slopes with domed shrub crowns', () => {
  const fragment = patched().fragmentShader;
  assert.ok(fragment.includes('vec4 hillCrowns(vec2 p, float grow)'));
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

test('shrub crowns are warped, clustered into thickets and lit from the sun side', () => {
  const { warp, thicket, sun, sideShade, leafShade, rustShare } = HILL_TERRAIN.chaparral;
  assert.ok(warp > 0.3 && warp < 1, 'warp breaks the grid without tearing crowns apart');
  assert.ok(thicket[0] < 1 && thicket[1] > 1);
  assert.ok(Math.abs(Math.hypot(...sun) - 1) < 0.01);
  assert.ok(sideShade[0] < 1 && sideShade[1] > 1 && leafShade[0] < 1 && leafShade[1] > 1);
  assert.ok(rustShare > 0 && rustShare < 0.5);
  const [deepGap, filledGap] = HILL_TERRAIN.chaparral.gapFloor;
  assert.ok(deepGap < 0.3 && filledGap > 0.7, 'only some gaps between crowns read as deep shadow');
  const fragment = patched().fragmentShader;
  assert.ok(fragment.includes('hillCrown = hillCrowns(hillCrownAt, hillThicket);'));
  assert.ok(!fragment.includes('(1.0 - hillCrown.x * 0.5)'), 'no radial ring that turns crowns into cobbles');
});

test('crown detail fades before it drops below a pixel', () => {
  const [sharp, soft] = HILL_TERRAIN.chaparral.crownFade;
  assert.ok(sharp < soft && soft < 1);
  assert.ok(HILL_TERRAIN.chaparral.clumpMetres * soft < HILL_TERRAIN.chaparral.patchMetres);
});

test('the flat field gets bare dirt patches and two-track ruts from the soil scan', () => {
  const shader = patched();
  assert.ok('uHillSoil' in shader.uniforms);
  const fragment = shader.fragmentShader;
  const branch = fragment.indexOf('if (fieldFlat > 0.0) {');
  assert.ok(branch > 0);
  assert.ok(fragment.indexOf('fwidth(fieldLevel)') < branch, 'derivatives stay outside the branch');
  assert.ok(fragment.indexOf('texture2D(uHillSoil') < branch, 'soil is sampled outside the branch');
  assert.ok(fragment.indexOf('hillGround = mix(hillGround, fieldDirt, fieldSoil);') < fragment.indexOf('float hillScrub ='));
  const { gauge, rutHalfWidth } = HILL_TERRAIN.field;
  assert.ok(gauge / 2 > rutHalfWidth * 2, 'ruts leave a grassy crown between them');
});

test('the field noise is sine-free so the grass mask can mirror it', () => {
  for (let i = 0; i < 500; i++) {
    const value = fieldHash(i * 1.7 - 300, i * -2.3 + 41);
    assert.ok(value >= 0 && value < 1);
  }
  assert.ok(Math.abs(fieldNoise(3, 7) - fieldHash(3, 7)) < 1e-12);
});

test('bare patches cover part of the flat field and none of the hills', () => {
  let bare = 0, total = 0;
  for (let x = -2000; x <= 2000; x += 13) {
    for (let z = -2000; z <= 2000; z += 17) {
      total++;
      if (fieldBareShare(x, z, 0) > 0.4) bare++;
      assert.equal(fieldBareShare(x, z, HILL_TERRAIN.field.flat[1] + 0.01), 0);
    }
  }
  const share = bare / total;
  assert.ok(share > 0.04 && share < 0.35, `bare share ${share}`);
});

test('bare field dirt is a scanned field soil, sampled twice to hide its tiling', () => {
  const { soilUrl, soilMetres, soilBroadMetres, soilBroadTurn } = HILL_TERRAIN.field;
  assert.ok(existsSync(new URL(`../../../public/${soilUrl}`, import.meta.url)));
  assert.ok(existsSync(new URL(`../../../public/${HILL_TERRAIN.field.soilNormalUrl}`, import.meta.url)));
  assert.ok(soilBroadMetres > soilMetres * 2);
  assert.ok(Math.abs(Math.hypot(...soilBroadTurn) - 1) < 0.01);
  const fragment = patched().fragmentShader;
  assert.ok(fragment.includes('texture2D(uHillSoil, fieldSoilBroad)'));
  assert.ok(fragment.includes('normal = normalize(mix(normal, normalize(tbn * fieldSoilNormal), fieldSoilShare));'));
});
