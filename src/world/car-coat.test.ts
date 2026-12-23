import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../render/direct-lights.ts';
import { BARE, COAT, coat, coatFragment, coatLights, coatVertex, createCoatUniforms, restBody, tuckedLights } from './car-coat.ts';

const { vertexShader, fragmentShader } = THREE.ShaderLib.physical;

test('the coat finds every place it needs in the current physical shader', () => {
  assert.match(coatVertex(vertexShader), /vRest = aRest;/);
  const source = coatFragment(fragmentShader, { ...BARE, surface: 'float probe = 1.0;' });
  assert.match(source, /float probe = 1\.0;/);
  assert.match(source, /lampSpill\(vRest, normalize\(vRestNormal\)\)/);
  assert.match(coatLights(THREE.ShaderChunk.lights_fragment_maps), /clearcoatRadiance = max\(clearcoatRadiance \* bodySheen/);
});

test('a shader without those places is refused instead of drawn wrong', () => {
  assert.throws(() => coatVertex('void main() {}'), /the car shader has no/);
  assert.throws(() => coatLights('void main() {}'), /the car shader has no/);
});

test('a sunlit road is the least a low panel can reflect, and it is gone at night and in the tunnel', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), sun = lights.slice(lights.indexOf('bodyRoad = vec3(1.0,'), lights.indexOf('#endif', lights.indexOf('bodyRoad = vec3(1.0,')));
  assert.match(sun, /\(1\.0 - uCarNight\)/);
  assert.match(sun, /directionalLights\[0\]\.color/);
  assert.match(lights, /\n {2}radiance = max\(radiance \* bodySheen \+ bodyLamps, bodyRoad \* mix\(1\.0, 0\.35, material\.metalness\)\);/);
  assert.match(lights, /clearcoatRadiance = max\(clearcoatRadiance \* bodySheen \+ bodyLamps, bodyRoad\);/);
  assert.match(lights, /- irradiance - iblIrradiance, vec3\(0\.0\)\);/);
  assert.ok(COAT.road.share < 0.4 && COAT.road.edge[0] < COAT.road.edge[1]);
});

test('no light shines through the bodywork onto the parts below it, and the rest of the car is left alone', () => {
  const [clear, blocked] = COAT.tucked.ahead, [turned, flat] = COAT.tucked.flat, [low, raised] = COAT.tucked.raised, [shut, open] = COAT.tucked.open;
  assert.ok(clear < blocked && blocked < 0.5 && turned < flat && flat < 1 && low < raised && raised < turned && shut < open && open < 1);
  for (const chunk of [THREE.ShaderChunk.lights_fragment_begin, skipUnlitDirectLights(THREE.ShaderChunk.lights_fragment_begin)]) {
    assert.match(tuckedLights(chunk, 'behind'), /getDirectionalLightInfo\( directionalLight, directLight \);\s+directLight\.color \*= tuckedLight\( directLight\.direction, 0\.0 \);/);
    assert.equal(tuckedLights(chunk, 'behind').match(/tuckedLight\(/g)?.length, 1);
    assert.equal(tuckedLights(chunk, 'under').match(/get(Directional|Point|Spot)LightInfo\([^;]+;\s+directLight\.color \*= tuckedLight\( directLight\.direction, tuckedFloor\( 0\.4, 0\.7 \) \);/g)?.length, 3);
  }
  assert.equal(coatFragment(fragmentShader, { ...BARE, tucked: 'under' }).match(/\) \* \(1\.0 - tuckedFloor\(0\.8, 0\.97\)\);/g)?.length, 2);
  assert.doesNotMatch(coatFragment(fragmentShader, { ...BARE, tucked: 'behind' }), /\* \(1\.0 - tuckedFloor/);
  assert.match(coatFragment(fragmentShader, BARE), /#include <lights_fragment_begin>/);
});

test('a finish may hand its own notes to the pixels and have the last word on the colour', () => {
  const dressing = { ...BARE, finish: 'gl_FragColor.a = 0.5;', vertex: { declare: 'varying vec2 vNote;', body: 'vNote = uv;' } };
  assert.match(coatFragment(fragmentShader, dressing), /#include <opaque_fragment>\ngl_FragColor\.a = 0\.5;/);
  const vertex = coatVertex(vertexShader, dressing.vertex);
  assert.ok(vertex.indexOf('varying vec2 vNote;') < vertex.indexOf('void main()') && vertex.indexOf('vNote = uv;') > vertex.indexOf('vRest = aRest;'));
  assert.doesNotMatch(coatVertex(vertexShader), /vNote/);
  assert.match(coatFragment(fragmentShader, BARE), /#include <opaque_fragment>\n(?!gl_FragColor)/);
});

test('the glow of the tail lamps sits where the lamps of that car are', () => {
  const { uCarLampFrom, uCarLampTo } = createCoatUniforms({ from: [0, 0.7, -2.3], to: [0.7, 0.8, -2.2] });
  assert.deepEqual([uCarLampFrom.value.toArray(), uCarLampTo.value.toArray()], [[0, 0.7, -2.3], [0.7, 0.8, -2.2]]);
  assert.deepEqual(createCoatUniforms().uCarLampFrom.value.toArray(), [...COAT.lamp.from]);
  assert.match(coatFragment(fragmentShader, BARE), /uniform vec3 uCarLampFrom;\nuniform vec3 uCarLampTo;/);
});

test('a lamp takes no spill from itself', () => {
  assert.doesNotMatch(coatFragment(fragmentShader, { ...BARE, spill: false }), /diffuseColor\.rgb \* lampSpill/);
});

test('coating a material keeps an earlier shader change and its cache key', () => {
  const material = new THREE.MeshPhysicalMaterial();
  let earlier = 0;
  material.onBeforeCompile = () => { earlier++; };
  material.customProgramCacheKey = () => 'earlier';
  const shared = createCoatUniforms();
  coat(material, shared, BARE);
  const shader = { uniforms: {}, vertexShader, fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  assert.equal(earlier, 1);
  assert.equal(material.customProgramCacheKey(), 'earlier|coat-bare');
  assert.ok('uCarNight' in shader.uniforms);
});

test('the art stays where it was printed when a panel is dented', () => {
  const geometry = new THREE.BoxGeometry(), material = new THREE.MeshPhysicalMaterial(), root = new THREE.Group();
  root.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry.clone(), material));
  assert.deepEqual(restBody(root), [material]);
  const before = geometry.getAttribute('aRest').getX(0);
  geometry.getAttribute('position').setX(0, 9);
  assert.equal(geometry.getAttribute('aRest').getX(0), before);
  assert.equal(geometry.getAttribute('_ao').getX(0), 1);
});
