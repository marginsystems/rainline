import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { BAY, BAY_KINDS, bayDressing, chillBay, createBayUniforms, glaze, PANE, paneDressing, warmBay } from './car-bay.ts';
import { coat, coatFragment, coatVertex, createCoatUniforms } from './car-coat.ts';
import { glintShader } from './car-glint.ts';

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
const PARTS = readFileSync(new URL('../../blender/bay_parts.py', import.meta.url), 'utf8');
const FRAME = 1 / 60;

test('the shader knows every kind of surface in the order the model numbers them', () => {
  const kinds = /KINDS = \(([^)]+)\)/.exec(PARTS)?.[1]?.match(/\w+/g);
  assert.deepEqual(BAY_KINDS, kinds);
});

test('the engine and the pane fit the physical shader and its glint ceiling, each under its own key', () => {
  const uniforms = createBayUniforms(), bay = bayDressing(uniforms), pane = paneDressing(uniforms);
  assert.notEqual(bay.key, pane.key);
  for (const dressing of [bay, pane]) {
    const fragment = glintShader(coatFragment(fragmentShader, dressing)), vertex = coatVertex(vertexShader, dressing.vertex);
    assert.ok(fragment.includes(dressing.surface), dressing.key);
    assert.match(fragment, /varying vec2 vBay;/);
    assert.match(vertex, /varying vec2 vBay;/);
    assert.match(vertex, /vBay = uv;/);
    assert.equal(dressing.uniforms['uBayHeat'], uniforms.uBayHeat);
    assert.doesNotMatch(fragment, /lampSpill\(vRest, normalize/);
  }
  assert.ok(pane.finish && coatFragment(fragmentShader, pane).includes(`#include <opaque_fragment>\n${pane.finish}`));
});

test('the grain of the engine and the ripple of the pane turn with the car, not only with the camera', () => {
  const uniforms = createBayUniforms();
  for (const [dressing, tilt] of [[bayDressing(uniforms), 'normalMatrix * bayTilt'], [paneDressing(uniforms), 'normalMatrix * vec3(paneTilt.x, 0.0, paneTilt.y)']] as const) {
    assert.ok(dressing.surface.includes(`normal = normalize(normal + ${tilt});`) && !dressing.surface.includes('viewMatrix'), dressing.key);
    assert.equal(coatFragment(fragmentShader, dressing).split('uniform mat3 normalMatrix;').length, 2, dressing.key);
  }
});

test('coating the pane hands its heat and clock to the shader', () => {
  const material = new THREE.MeshStandardMaterial(), uniforms = createBayUniforms(), shader = { uniforms: {}, vertexShader, fragmentShader };
  coat(material, createCoatUniforms(), paneDressing(uniforms));
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.ok('uBayHeat' in shader.uniforms && 'uBayTime' in shader.uniforms && 'uCarNight' in shader.uniforms);
});

test('the pane adds its reflections in full and only dims what lies under it', () => {
  const material = new THREE.MeshStandardMaterial({ opacity: 0.35 });
  glaze(material);
  assert.ok(material.transparent && !material.depthWrite && material.opacity === 1);
  assert.equal(material.side, THREE.FrontSide);
  assert.equal(material.blending, THREE.CustomBlending);
  assert.deepEqual([material.blendSrc, material.blendDst], [THREE.OneFactor, THREE.OneMinusSrcAlphaFactor]);
  assert.equal(material.clone().blendDst, THREE.OneMinusSrcAlphaFactor);
});

test('the black border of the shader follows the glass that was built', () => {
  const [, x, z, spread] = /FLANK = dict\(x=([\d.]+), z=(-[\d.]+), spread=([\d.]+)\)/.exec(PARTS) ?? [];
  assert.deepEqual([Number(x), Number(z), Number(spread)], [PANE.flank.x, PANE.flank.z, PANE.flank.spread]);
  assert.ok(Math.abs(PANE.flank.slant - 1 / Math.hypot(1, PANE.flank.spread)) < 1e-3);
  assert.ok(PANE.border.front < PANE.flank.z && PANE.border.rear < PANE.border.front && PANE.border.round < PANE.border.inset);
});

test('the pipes warm up under boost, cool slowly and go fully dark, never in a jump', () => {
  const uniforms = createBayUniforms(), heat = uniforms.uBayHeat;
  const drive = (seconds: number, burn: number, throttle: number): number => {
    let step = 0;
    for (let t = 0; t < seconds; t += FRAME) {
      const before = heat.value;
      warmBay(uniforms, burn, throttle, FRAME);
      step = Math.max(step, Math.abs(heat.value - before));
      assert.ok(heat.value >= 0 && heat.value <= 1);
    }
    return step;
  };
  assert.ok(drive(12, 0, 1) < 0.02);
  const cruising = heat.value;
  assert.ok(Math.abs(cruising - BAY.heat.cruise) < 0.01);
  assert.ok(drive(3, 1, 1) < 0.02);
  const hot = heat.value;
  assert.ok(hot > 0.85);
  assert.ok(drive(2, 0, 0) < 0.02);
  assert.ok(heat.value > hot * 0.45 && heat.value < hot);
  assert.ok(drive(40, 0, 0) < 0.02);
  assert.equal(heat.value, 0);
  warmBay(uniforms, 3, 3, 100);
  assert.ok(heat.value <= 1);
  chillBay(uniforms);
  assert.equal(heat.value, 0);
});

test('the glow is a dull red that only boost brings out, not a lamp', () => {
  const [red, green, blue] = BAY.glow.colour;
  assert.ok(green < red * 0.12 && blue < green * 0.2);
  assert.ok(BAY.heat.cruise ** 3 * BAY.glow.gain < 0.03 && BAY.glow.gain < 0.5);
  assert.ok(BAY.heat.fall < BAY.heat.rise);
});

test('the clock of the shimmer wraps after whole waves', () => {
  const uniforms = createBayUniforms();
  for (const speed of PANE.boil.speeds) {
    const waves = speed * PANE.seconds / (Math.PI * 2);
    assert.ok(Math.abs(waves - Math.round(waves)) < 1e-6);
  }
  warmBay(uniforms, 0, 0, PANE.seconds * 2.5);
  assert.ok(uniforms.uBayTime.value >= 0 && uniforms.uBayTime.value < PANE.seconds);
});

test('the bright edge is never thinner than a pixel', () => {
  assert.ok(PANE.rim.pixels > 1 && PANE.rim.width < PANE.rim.inner);
});

test('by day a filter keeps the bright sky from covering the engine, at night every light shows in full', () => {
  const { filter, both } = PANE, seen = (light: number, night: number): number => {
    const kept = light * both * (filter.share + (1 - filter.share) * night);
    return kept / (1 + kept * (1 - night) / filter.most);
  };
  for (const light of [0.05, 0.4, 3]) assert.equal(seen(light, 1), light * both);
  assert.ok(seen(3, 0) < filter.most && seen(0.4, 0) < 0.4 * both * 0.3 && seen(0.4, 0) > seen(0.05, 0) * 3);
  const text = paneDressing(createBayUniforms()).finish ?? '';
  assert.ok(text.includes(`* ${both} * mix(${filter.share}, 1.0, uCarNight)`) && text.includes(`(1.0 - uCarNight) / ${filter.most}`));
});
