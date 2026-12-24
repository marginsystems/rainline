import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../render/direct-lights.ts';
import { BARE, COAT, coat, coatFragment, coatLights, coatVertex, createCoatUniforms, metallic, restBody, tuckedLights } from './car-coat.ts';
import { CAR_LOOK } from './car-model.ts';
import { CLEAR } from './car-rear.ts';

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

test('a dim sunlit road is the least a low panel can reflect, so the road in the live reflection is the one that shows, and it is gone at night and in the tunnel', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), sun = lights.slice(lights.indexOf('bodyRoad = vec3(1.0,'), lights.indexOf('#endif', lights.indexOf('bodyRoad = vec3(1.0,')));
  assert.match(sun, /\(1\.0 - uCarNight\)/);
  assert.match(sun, /directionalLights\[0\]\.color/);
  assert.match(lights, /\n {2}radiance = max\(radiance \* bodySheen \+ bodyGlow, bodyRoad\);/);
  assert.match(lights, /bodyRoad \*= sunlitRoad\(vRest, bodyMirror\) \* 0\.34;/);
  assert.match(lights, /clearcoatRadiance = max\(clearcoatRadiance \* bodySheen \+ bodyLamps, bodyRoad\);/);
  assert.match(lights, /- irradiance - iblIrradiance, vec3\(0\.0\)\);/);
  assert.ok(COAT.road.share * COAT.road.seen < 0.02 && COAT.road.edge[0] < COAT.road.edge[1]);
});

test('at night the wet road below takes over from the sunlit one: dim, warm, and red only behind the car', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), { tint, share, matte, under, pool } = COAT.wet;
  assert.match(lights, /bodyWet = wetRoad\(vRest, bodyMirror\)[^;]+ \* uCarNight \* smoothstep\([^;]+, coatShade\);/);
  assert.ok(lights.indexOf('bodyRoad += bodyWet;') < lights.indexOf('radiance = max(radiance * bodySheen'));
  assert.ok(tint[0] > tint[1] && tint[1] > tint[2] && tint[2] > 0.5);
  assert.ok(share > COAT.road.share * COAT.road.seen && share < 0.05 && matte < share / 3 && under > 0 && under < 1);
  assert.ok(pool.at + pool.size[1] < -1.9 && pool.strength * (1 + pool.braked) < 0.25);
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

test('the sky on the paint is the one the live reflection sees, never one that is turned up, and only the sun itself may blaze', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), { day: { face }, blaze: [from, to] } = COAT;
  assert.ok(face >= 1 && face < 1.2 && from > 1.2 && to > from);
  assert.doesNotMatch(lights, /bodySky/);
});

test('what lies under lacquer is not seen at a grazing angle, where the lacquer takes over: only a bare finish keeps its own sheen', () => {
  const { open, lacquered } = COAT.baseGraze, source = coatFragment(fragmentShader, BARE);
  assert.ok(lacquered < 0.1 && open > lacquered * 5 && open < 1);
  assert.ok(source.includes(`#ifdef USE_CLEARCOAT\n  material.specularF90 *= mix(${open}, ${lacquered}, material.clearcoat);`));
  assert.ok(source.includes(`#else\n  material.specularF90 *= ${open};\n#endif`));
});

test('a metallic paint mirrors the sharp picture of its lacquer in the metal below and keeps its own hue in it, and no other finish does', () => {
  const paint = metallic(BARE, { clear: 0.6, hue: 0.4, lift: 5 }), source = coatFragment(fragmentShader, paint), plain = coatFragment(fragmentShader, BARE);
  const mirrored = source.indexOf('radiance = mix(radiance, clearcoatRadiance, coatClear);'), tinted = source.indexOf('clearcoatRadiance *= mix(vec3(1.0), diffuseColor.rgb');
  for (const [name, share] of [['coatClear', '0.6'], ['coatHue', '0.4'], ['coatLift', '5.0']] as const) {
    assert.ok(source.includes(`\nfloat ${name} = 0.0;\n`) && source.includes(`\n${name} = ${share};`), name);
    assert.ok(!plain.includes(`\n${name} = `), name);
  }
  assert.ok(mirrored > 0 && mirrored < source.indexOf('radiance = max(radiance * bodySheen') && tinted > source.indexOf('clearcoatRadiance = max('));
  assert.notEqual(paint.key, BARE.key);
});

test('at night a dim place still shows the colour of the paint: weak light is lifted, strong light hardly, and more light never looks darker', () => {
  const { below, tint } = COAT.lift, { lift } = CAR_LOOK.metal, lifted = (light: number): number => light * (1 + lift / (1 + (light / below) ** 2));
  assert.ok(lifted(below / 3) > below / 3 * 2.5 && lifted(below * 6) < below * 6 * 1.12);
  for (let light = 0.01; light < 2; light += 0.01) assert.ok(lifted(light) > lifted(light - 0.01));
  assert.ok(tint[2] < tint[1] && Math.max(...tint) === 1);
  const source = coatFragment(fragmentShader, BARE);
  assert.match(source, /return 1\.0 \+ vec3\(1\.0, 1\.0, 0\.45\) \* coatLift \* uCarNight \/ \(1\.0 \+ bright \* bright\);/);
  assert.ok(source.indexOf('radiance *= placeLift(radiance);') < source.indexOf('radiance = max(radiance * bodySheen') && source.includes('irradiance *= bodyLift;\n  iblIrradiance *= bodyLift;'));
});

test('a finish may dull its lacquer, and change what the lights will see once the surface is known', () => {
  const settled = '\nmaterial.clearcoat *= 0.5;', source = coatFragment(fragmentShader, { ...BARE, settled });
  const known = source.indexOf('#include <lights_physical_fragment>'), changed = source.indexOf(settled), lit = source.indexOf('#include <lights_fragment_begin>');
  assert.ok(known > 0 && changed > source.indexOf('material.clearcoatF90 = uCarGloss.y;') && changed > known && changed < lit);
  assert.ok(!coatFragment(fragmentShader, CLEAR).includes('undefined'));
  assert.match(source, /\nfloat coatDull = 0\.0;\n/);
  assert.ok(source.includes(`geometryClearcoatNormal, max( ${COAT.mirror}, geometryRoughness ) + coatDull )`));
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
