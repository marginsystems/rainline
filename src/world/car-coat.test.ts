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
  assert.match(lights, /\n {2}radiance = max\(radiance \* bodySheen \* [^;]+ \+ bodyGlow, bodyRoad\);/);
  assert.match(lights, /bodyRoad \*= sunlitRoad\(vRest, bodyMirror\) \* 0\.34;/);
  assert.match(lights, /clearcoatRadiance = max\(clearcoatRadiance \* bodySheen \* [^;]+ \+ bodyLamps, bodyRoad\);/);
  assert.match(lights, /- irradiance - iblIrradiance, vec3\(0\.0\)\);/);
  assert.ok(COAT.road.share * COAT.road.seen < 0.06 && COAT.road.edge[0] < COAT.road.edge[1]);
});

test('at night the wet road below takes over from the sunlit one: dim, warm, and red only behind the car', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), { tint, share, matte, under, pool } = COAT.wet;
  assert.match(lights, /bodyWet = wetRoad\(vRest, bodyMirror\)[^;]+ \* uCarNight \* smoothstep\([^;]+, coatShade\);/);
  assert.ok(lights.indexOf('bodyRoad += bodyWet;') < lights.indexOf('radiance = max(radiance * bodySheen'));
  assert.ok(tint[0] > tint[1] && tint[1] > tint[2] && tint[2] > 0.5);
  assert.ok(share > COAT.road.share * COAT.road.seen && share < 0.3 && matte < share / 3 && under > 0 && under < 1);
  assert.ok(pool.at + pool.size[1] < -1.9 && pool.strength * (1 + pool.braked) < 1);
});

test('the lamps and shop windows run over the paint for ever: after one stretch of road the row looks the same', () => {
  const { street, shops } = COAT, panes = street.spacing / shops.pitch;
  assert.equal(street.spacing % street.pitch, 0);
  assert.equal(panes % 4, 0);
  assert.ok(shops.half * 2 < shops.pitch && street.line.reach * 2 < street.pitch);
  assert.ok(street.rows.every(([side, phase, share]) => side > 2 && phase >= 0 && phase < 1 && share > 0 && share <= 1));
});

test('a lamp on the paint is a bright line, never a neon tube, and only at night', () => {
  const { colour, line, halo, ceiling } = COAT.street, lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), night = lights.slice(lights.indexOf('if (uCarNight > 0.0) {'), lights.indexOf('bodyGlow = bodyLamps;'));
  assert.ok(line.strength > halo.strength * 8 && line.width < halo.width / 3 && ceiling < 1);
  assert.ok(Math.min(...colour) > 0.4 && Math.min(...COAT.shops.colour) > 0.5);
  for (const light of ['streetLamps(vRest', 'shopWindows(vRest', 'wetRoad(vRest']) assert.equal(night.split(light).length, 2, light);
  assert.equal(lights.split('streetLamps(').length, 2);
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

test('every car has its own lacquer, and one that asks for nothing keeps the usual one', () => {
  const { face, graze, blaze, spill } = COAT.gloss, gloss = { face: 0.2, graze: 1, blaze: 2, spill: 0.1 };
  assert.deepEqual(createCoatUniforms().uCarGloss.value.toArray(), [face, graze, blaze, spill]);
  assert.ok(face === 0.04 && blaze === 0 && spill === 1);
  assert.deepEqual(createCoatUniforms(undefined, gloss).uCarGloss.value.toArray(), [0.2, 1, 2, 0.1]);
  const source = coatFragment(fragmentShader, BARE);
  assert.match(source, /material\.clearcoatF0 = vec3\(uCarGloss\.x \* mix\([\d.]+, 1\.0, uCarNight\)\);\n {2}material\.clearcoatF90 = uCarGloss\.y;/);
  assert.ok(source.indexOf('clearcoatRadiance *= 1.0 + uCarGloss.z') < source.indexOf('clearcoatRadiance = max(') && source.includes('* uCarGloss.w * share'));
});

test('by day the sky slides over the metal under the lacquer more than over the lacquer, so a colour stays a colour, and the night is left alone', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), { face, sky, film, rise: [level, up] } = COAT.day;
  assert.ok(face > 1 && face < 2 && sky > film * 2 && film > 0 && level < up && up < 1);
  assert.match(lights, /float bodySky = smoothstep\(0\.0, 0\.4, bodyMirror\.y\) \* \(1\.0 - uCarNight\);/);
  assert.ok(lights.includes(`radiance = max(radiance * bodySheen * (1.0 + ${sky} * bodySky) + bodyGlow, bodyRoad)`));
  assert.ok(lights.includes(`clearcoatRadiance = max(clearcoatRadiance * bodySheen * (1.0 + ${film} * bodySky) + bodyLamps, bodyRoad)`));
});

test('a finish may shade a part of the car, and every light on it follows', () => {
  const source = coatFragment(fragmentShader, { ...BARE, surface: 'coatShade *= 0.5;' }), from = source.indexOf('float coatShade = vShade;');
  assert.ok(from > 0 && from < source.indexOf('coatShade *= 0.5;'));
  assert.equal(source.match(/vShade/g)?.length, 2);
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

test('two pieces cut from one shape share the place they were printed at', () => {
  const whole = new THREE.BoxGeometry(), piece = new THREE.BufferGeometry(), root = new THREE.Group(), material = new THREE.MeshPhysicalMaterial();
  piece.setAttribute('position', whole.getAttribute('position'));
  root.add(new THREE.Mesh(whole, material), new THREE.Mesh(piece, material));
  restBody(root);
  assert.equal(piece.getAttribute('aRest'), whole.getAttribute('aRest'));
  assert.notEqual(piece.getAttribute('aRest'), piece.getAttribute('position'));
});
