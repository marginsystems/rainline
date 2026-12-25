import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { skipUnlitDirectLights } from '../render/direct-lights.ts';
import { BARE, bounced, COAT, coat, coatFragment, coatLights, coatVertex, createCoatUniforms, metallic, restBody, TUCK, tuckedLights } from './car-coat.ts';
import { CAR_LOOK } from './car-model.ts';
import { CLEAR } from './car-rear.ts';
import { glsl } from './car-seams.ts';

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
  assert.match(lights, /\n {2}radiance = max\(radiance \* bodySheen \* bodyDeep \+ bodyGlow, bodyRoad\);/);
  assert.match(lights, /bodyRoad \*= sunlitRoad\(vRest, bodyMirror\) \* 0\.34;/);
  assert.match(lights, /clearcoatRadiance = max\(clearcoatRadiance \* bodySheen \* bodyDeep \+ bodyLamps, bodyRoad\);/);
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
    const [behind, under] = [tuckedLights(chunk, 'behind'), tuckedLights(chunk, 'under')].map((text) => text.slice(0, text.indexOf('#if ( NUM_SUN_LIGHTS > 0 )')));
    assert.match(behind ?? '', /getDirectionalLightInfo\( directionalLight, directLight \);\s+directLight\.color \*= tuckedLight\( directLight\.direction, 0\.0 \);/);
    assert.equal(behind?.match(/tuckedLight\(/g)?.length, 1);
    assert.equal(under?.match(/(directionalLight, directLight \)|directLight\.color != vec3\( 0\.0 \) \));\s+directLight\.color \*= tuckedLight\( directLight\.direction, tuckedFloor\( 0\.4, 0\.7 \) \);/g)?.length, 2);
  }
  assert.equal(coatFragment(fragmentShader, { ...BARE, tucked: 'under' }).match(/\) \* \(1\.0 - tuckedFloor\(0\.8, 0\.97\)\);/g)?.length, 2);
  assert.doesNotMatch(coatFragment(fragmentShader, { ...BARE, tucked: 'behind' }), /\* \(1\.0 - tuckedFloor/);
  assert.match(coatFragment(fragmentShader, BARE), /#include <lights_fragment_begin>/);
  const steered = tuckedLights(THREE.ShaderChunk.lights_fragment_begin, 'either');
  assert.match(steered, /getDirectionalLightInfo\( directionalLight, directLight \);\s+if \( uSuit\.z > 0\.5 \) directLight\.color \*= tuckedLight\( directLight\.direction, uSuit\.z > 1\.5 \? tuckedFloor\( 0\.4, 0\.7 \) : 0\.0 \);/);
  assert.equal(steered.match(/directLight\.visible = [^;]+;\s+if \( uSuit\.z > 1\.5 \) directLight\.color \*= tuckedLight\( directLight\.direction, tuckedFloor\( 0\.4, 0\.7 \) \);/g)?.length, 1);
  assert.ok(TUCK.behind > 0.5 && TUCK.behind < 1.5 && TUCK.under > 1.5);
  assert.equal(coatFragment(fragmentShader, { ...BARE, tucked: 'either' }).match(/ \* bodyOpen;/g)?.length, 2);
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
  assert.match(source, /material\.clearcoatF0 = vec3\(min\(uCarGloss\.x \* mix\(mix\([\d.]+, [\d.]+, coatWorld\), 1\.0, uCarNight\), [\d.]+\)\);\n {2}material\.clearcoatF90 = min\(uCarGloss\.y \* mix\(1\.0, [\d.]+, coatWorld\), 1\.0\);/);
  assert.ok(source.indexOf('clearcoatRadiance *= 1.0 + uCarGloss.z') < source.indexOf('clearcoatRadiance = max(') && source.includes('* uCarGloss.w * share'));
});

test('the sky on glass and trim is the one the live reflection sees, never one that is turned up, and only the sun itself may blaze', () => {
  const lights = coatLights(THREE.ShaderChunk.lights_fragment_maps), { day: { face }, blaze: [from, to] } = COAT;
  assert.ok(face >= 1 && face < 1.2 && from > 1.2 && to > from);
  assert.doesNotMatch(lights, /bodySky/);
});

test('by day the lacquer of the paint tells sky from ground: the ground gets darker, the sky brighter, more light never looks darker, and nothing changes at night', () => {
  const { pivot, power, least, most, skimmed, brightest } = COAT.mirrored, { paint, most: strongest } = COAT.day, shown = (light: number, limit: number = most): number => light * Math.min(Math.min(Math.max((light / pivot) ** power, least), limit), Math.max(brightest / light, 1));
  assert.ok(shown(0.09) < 0.09 * 0.6 && shown(0.5) > 0.5 * 1.4 && Math.abs(shown(pivot) - pivot) < 1e-9);
  for (let light = 0.01; light < 4; light += 0.01) assert.ok(shown(light) >= shown(light - 0.005) - 1e-9 && shown(light, skimmed.most) >= shown(light - 0.005, skimmed.most) - 1e-9 && shown(light) <= Math.max(light, brightest) + 1e-9, `${light}`);
  assert.ok(skimmed.least > least && skimmed.most < most && skimmed.facing[0] > 0.1 && skimmed.facing[1] < 1 && coatFragment(fragmentShader, BARE).includes(`mix(${glsl(skimmed.least)}, ${glsl(least)}, turned), mix(${glsl(skimmed.most)}, ${glsl(most)}, turned)), max(`), 'at a flat angle lacquer mirrors enough by itself, so there it is turned up less');
  assert.ok(CAR_LOOK.gloss.face * paint.face < strongest && strongest <= 0.3 && CAR_LOOK.gloss.graze * paint.graze > 0.95);
  const source = coatFragment(fragmentShader, BARE), sun = source.indexOf('float bodyCast = dayCast(vRest, bodyMirror, directionalLights[0].direction) * bodyLine;\n      clearcoatRadiance *= dayMirror(clearcoatRadiance, bodyMirror, bodyFacing, bodyCast);\n      bodyBroad *= dayMirror(bodyBroad, bodyMirror, bodyFacing, bodyCast);'), { rise, share } = COAT.mirrored.zenith;
  assert.ok(source.includes('\nfloat coatWorld = 0.0;\n') && source.includes(`return mix(1.0, gain * lit * mix(1.0, ${share}, smoothstep(${rise.join(', ')}, way.y)), coatWorld);`) && !source.includes('coatWorld = 1.0'));
  assert.ok(share > 0.6 && share < 1 && rise[0] >= 0.15 && rise[1] < 1, 'what looks up shows a deeper sky than the horizon, so the colour of the paint stays');
  assert.ok(sun > source.indexOf('#if NUM_DIR_LIGHTS > 0') && sun < source.indexOf('radiance = mix(radiance, bodyBroad'));
});

test('the paint shows a clear horizon in every light: dark ground below, the brightest sky just above it, and a line that is never finer than a pixel', () => {
  const { soft, ground: { near, far, fall }, sky: { brink, rise }, night } = COAT.skyline, source = coatFragment(fragmentShader, BARE), ease = (from: number, to: number, at: number): number => THREE.MathUtils.smoothstep(at, from, to);
  const shown = (up: number, blur = 0): number => THREE.MathUtils.lerp(THREE.MathUtils.lerp(far, near, ease(0, fall, -up)), THREE.MathUtils.lerp(brink, 1, ease(0, rise, up)), ease(-soft - blur, soft + blur, up));
  assert.ok(near < far && far < 1.2 && brink > far * 1.4 && brink < 2.2 && soft > 0 && soft < 0.08 && night > 0 && night < 1);
  assert.ok(shown(soft) > shown(-soft) * 1.3 && shown(-fall) < shown(-soft) * 0.6 && Math.abs(shown(rise) - 1) < 1e-9);
  assert.ok(source.includes(`float bodyUp = dot(reflect(-geometryViewDir, nonPerturbedNormal), viewMatrix[1].xyz), bodyBrink = ${soft} + fwidth(bodyUp), bodyOver = smoothstep(-bodyBrink, bodyBrink, bodyUp), bodyLine = skyline(bodyUp, bodyOver)`) && source.includes(`float bodyDusk = mix(1.0, bodyLine, ${night} * (1.0 - coatWorld));\n      clearcoatRadiance *= bodyDusk;\n      bodyBroad *= bodyDusk;`));
  for (let up = -1; up < 1; up += 0.01) assert.ok(Math.abs(shown(up + 0.01, 0.2) - shown(up, 0.2)) < 0.05, `${up}`);
});

test('at night metallic paint scatters a part of its light from all sides, so a panel in deep shade keeps its colour, while by day it shows nothing but what it mirrors', () => {
  const source = coatFragment(fragmentShader, BARE), spread = source.indexOf(`radiance = mix(radiance, (irradiance + iblIrradiance) * RECIPROCAL_PI, coatFlake * ${COAT.broad} * (1.0 - coatWorld));`);
  assert.ok(COAT.broad > 0 && COAT.broad < 0.5, 'a flat share of light by day makes metal look like painted plastic');
  assert.ok(spread > source.indexOf('iblIrradiance *= bodyUnder * bodyDim;') && spread < source.indexOf(`radiance = mix(radiance, bodyBroad, mix(coatClear, coatCandy * ${COAT.mirrored.crisp}, coatWorld));`));
  assert.ok(source.includes('\nfloat coatFlake = 0.0;\n') && !source.includes('coatFlake = 1.0'));
});

test('a car in the air turns dark from below and leaves its shadow and the light of the road behind, and on the road nothing of that shows', () => {
  const { most, full, dark, under: [below, side], mirror, below: [deep, level], bounce } = COAT.aloft, source = coatFragment(fragmentShader, BARE);
  assert.equal(createCoatUniforms().uCarAloft.value, 0);
  assert.ok(full > 1 && full <= most && most < COAT.street.height - 2 && below < side && deep < level && Math.max(dark, mirror, bounce) < 0.8 && Math.min(dark, mirror, bounce) > 0.2);
  assert.ok(source.includes(`bodyAir = smoothstep(0.0, ${full}, uCarAloft);`) && source.includes('bodyRoad *= 1.0 - bodyAir;') && source.includes('irradiance *= bodyUnder * bodyDim;\n  iblIrradiance *= bodyUnder * bodyDim;'));
  assert.equal(source.match(/groundReach\(p, way, /g)?.length, 3);
});

test('the paint mirrors the world crisply by day and as one calm picture at night, always from the smooth shape of the body, so no grain and no dent crumples it', () => {
  const { rough: { day, night }, lean, share } = COAT.calm, source = coatFragment(fragmentShader, BARE), across = source.indexOf(`vec3 bodyAcross = normalize(reflect(-geometryViewDir, nonPerturbedNormal) + viewMatrix[1].xyz * mix(-${lean}, ${lean}, bodyOver) * (1.0 - coatWorld));`);
  assert.ok(day <= 0.12 && night > day * 2 && night < 0.6 && lean > 0 && lean < 0.7 && share > 0.4 && share < 0.9, 'a blurred mirror picture by day reads as plastic');
  assert.ok(across > source.indexOf('bodyOver = smoothstep(') && source.indexOf(`bodyBroad = getIBLRadiance( bodyAcross, bodyAcross, mix(${night}, ${day}, coatWorld) );`) > across && source.indexOf(`mix(clearcoatRadiance, bodyBroad, ${share} * (1.0 - coatWorld));`) > across);
  assert.equal(source.slice(0, across).split('#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )\n  if (coatFlake > 0.0) {').length, 2, 'only the paint pays for it');
  assert.ok(source.slice(0, across).includes('#if defined( RE_IndirectSpecular ) && defined( USE_CLEARCOAT )\n  bodyBroad = clearcoatRadiance;\n#endif'), 'a finish without that picture keeps its own and never turns black');
});

test('at night the light of all sides and the lamps over the road leave the sides of a car dark, darker still in the air, and by day nothing changes', () => {
  const { lamp, shine, side, top, facing, mirror, aloft } = COAT.dark, source = coatFragment(fragmentShader, BARE);
  assert.ok(side > 0.4 && side < top && top < 0.8 && facing[0] < 0 && facing[1] > 0 && lamp > 0.3 && lamp < 0.6 && shine > lamp && shine < 1 && mirror > side && mirror < 0.8 && aloft > 0.5 && aloft < 0.8);
  assert.ok(source.includes(`* bodyHigh, uCarNight);\nbodyDeep *= mix(1.0, ${mirror}, uCarNight);\nreflectedLight.directDiffuse *= mix(1.0, ${lamp} * bodyHigh, uCarNight);\nreflectedLight.directSpecular *= mix(1.0, ${shine}, uCarNight);`));
  assert.ok(source.includes('(1.0 - bodyAir) * shopWindows(') && source.includes('streetLamps(vRest, bodyMirror, bodyRough) * (1.0 - bodyAir);'), 'over the water no shop window and no row of street lamps stands beside the car');
});

test('the dark ground under the reflected horizon is the shadow of the car itself: as long as the car, and soft at its edge', () => {
  const { half: [wide, long], tall, soft, dark, lowest } = COAT.cast;
  assert.ok(wide > 0.85 && wide < 1.05 && long > 2 && long < 2.35 && tall < 1.25 && soft > 0.2 && dark > 0.2 && dark < 0.6 && lowest > 0.1);
});

test('a sunlit road throws light up at the black parts by day only', () => {
  const lit = bounced(BARE, 3), source = coatFragment(fragmentShader, lit);
  const { rise: [ground, waist], low } = COAT.bounce;
  assert.ok(source.includes(`\ncoatBounce = 3.0 * (1.0 - uCarNight) * mix(${low}, 1.0, smoothstep(${ground}, ${waist}, vRest.y));`) && source.includes('\nfloat coatBounce = 0.0;\n'));
  assert.ok(low >= 0.4 && low < 0.8 && ground > 0.05 && ground < waist && waist < 0.7, 'the parts next to the ground lie in the shade of the car itself');
  assert.ok(bounced(BARE, 3, true).surface.endsWith('\ncoatBounce = 3.0 * (1.0 - uCarNight);') && bounced(BARE, 3, true).key !== lit.key, 'a shade that is tied to a height would turn round with a wheel');
  const { gain, floor, facing: [level, upward], cave, high } = COAT.bounce, raised = source.indexOf(`  irradiance *= 1.0 + coatBounce * ${gain};`);
  assert.ok(raised > source.indexOf('iblIrradiance *= bodyLift;'));
  assert.notEqual(lit.key, bounced(BARE, 2).key);
  const least = source.indexOf(`irradiance += max(bodyLeast * (${level} - ${upward} * bodyWay.y) - irradiance - iblIrradiance, vec3(0.0));`), sun = source.indexOf('  bodyLeast = vec3(');
  assert.ok(least > raised && sun > source.indexOf('#if NUM_DIR_LIGHTS > 0') && sun < least && source.slice(sun, least).includes(`directionalLights[0].direction) / ${high}, 0.0, 1.0)`), 'the lower the sun, the darker the road and what it lights');
  assert.ok(level - upward > 0 && level + upward <= 1 && cave > 0.3 && cave < 1 && gain < 1 && floor * COAT.road.share < 1, 'most of it comes from below, and it only fills up what is darker');
});

test('what lies under lacquer is not seen at a grazing angle, where the lacquer takes over: only a bare finish keeps its own sheen', () => {
  const { open, lacquered } = COAT.baseGraze, source = coatFragment(fragmentShader, BARE);
  assert.ok(lacquered < 0.1 && open > lacquered * 5 && open < 1);
  assert.ok(source.includes(`#ifdef USE_CLEARCOAT\n  material.specularF90 *= mix(${open}, ${lacquered}, material.clearcoat);`));
  assert.ok(source.includes(`#else\n  material.specularF90 *= ${open};\n#endif`));
});

test('a dark paint may mirror as brightly as it likes, while a light one gives way softly, so orange never burns out to peach in full sun', () => {
  const { reach } = COAT.mirrored, source = coatFragment(fragmentShader, BARE), shown = (light: number, ink: number): number => ink * light / (1 + light * ink / reach), [orange, teal] = [0xe25616, 0x0c7f86].map((colour) => new THREE.Color(colour)).map(({ r, g, b }) => Math.max(r, g, b));
  assert.ok(orange && teal && shown(2.2, orange) < 1 && shown(2.2, teal) > 2.2 * teal * 0.65);
  for (let light = 0.1; light < 6; light += 0.1) assert.ok(shown(light + 0.1, orange) > shown(light, orange) && shown(light, orange) < reach, `${light}`);
  assert.ok(source.indexOf(`radiance /= 1.0 + coatFlake * coatWorld * dot(radiance, vec3(0.2126, 0.7152, 0.0722)) * max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) / ${glsl(reach)};`) > source.indexOf('radiance = mix(radiance, bodyBroad,'));
});

test('a metallic paint mirrors a calm picture in the metal below its lacquer, and at night it alone keeps its own hue in it', () => {
  const paint = metallic(BARE, { clear: 0.6, hue: 0.4, lift: 5 }), source = coatFragment(fragmentShader, paint), plain = coatFragment(fragmentShader, BARE);
  const mirrored = source.indexOf(`radiance = mix(radiance, bodyBroad, mix(coatClear, coatCandy * ${COAT.mirrored.crisp}, coatWorld));`), tinted = source.indexOf('clearcoatRadiance *= mix(vec3(1.0), pow(max(diffuseColor.rgb / bodyMost, 0.0), ');
  for (const [name, share] of [['coatClear', '0.6'], ['coatHue', '0.4'], ['coatLift', '5.0']] as const) {
    assert.ok(source.includes(`\nfloat ${name} = 0.0;\n`) && source.includes(`\n${name} = ${share};`), name);
    assert.ok(!plain.includes(`\n${name} = `), name);
  }
  assert.ok(mirrored > 0 && mirrored < source.indexOf('radiance = max(radiance * bodySheen') && tinted > source.indexOf('clearcoatRadiance = max('));
  assert.notEqual(paint.key, BARE.key);
});

test('by day the sky in any warm paint, metallic or solid, takes on its colour, so orange stays orange in full sun, and at a flat angle the sky is white again', () => {
  const { tinted, pale, sheen, warm: [cool, hot] } = COAT.mirrored, source = coatFragment(fragmentShader, metallic(BARE, CAR_LOOK.metal));
  assert.ok(tinted > CAR_LOOK.metal.hue && tinted < 1 && pale > 0.3 && pale < 1 && cool > 0.1 && hot < 1 && sheen > 0.3 && sheen < 0.7);
  assert.ok(source.includes(`pow(max(diffuseColor.rgb / bodyMost, 0.0), vec3(mix(1.0, ${sheen}, coatWorld)))`), 'the sheen on orange is golden, neither white nor as deep as the paint');
  assert.ok(source.includes(`mix(coatHue, ${tinted} * smoothstep(${cool}, ${hot}, (diffuseColor.r - diffuseColor.b) / bodyMost) * (1.0 - ${pale} * bodyPale * bodyPale * bodyPale), coatWorld)`));
});

test('at night a dim place still shows the colour of the paint: weak light is lifted, strong light hardly, and more light never looks darker', () => {
  const { below, tint } = COAT.lift, { lift } = CAR_LOOK.metal, lifted = (light: number): number => light * (1 + lift / (1 + (light / below) ** 2));
  assert.ok(lifted(below / 3) > below / 3 * 2 && lifted(below * 6) < below * 6 * 1.12);
  for (let light = 0.01; light < 2; light += 0.01) assert.ok(lifted(light) > lifted(light - 0.01));
  assert.ok(tint[2] < tint[1] && Math.max(...tint) === 1);
  const source = coatFragment(fragmentShader, BARE);
  assert.match(source, /return 1\.0 \+ vec3\(1\.0, 1\.0, 0\.45\) \* coatLift \* uCarNight \/ \(1\.0 \+ bright \* bright\);/);
  assert.ok(source.indexOf('radiance *= placeLift(radiance);') < source.indexOf('radiance = max(radiance * bodySheen') && source.includes('irradiance *= bodyLift;\n  iblIrradiance *= bodyLift;'));
});

test('a finish may dull its lacquer, and change what the lights will see once the surface is known', () => {
  const settled = '\nmaterial.clearcoat *= 0.5;', source = coatFragment(fragmentShader, { ...BARE, settled });
  const known = source.indexOf('#include <lights_physical_fragment>'), changed = source.indexOf(settled), lit = source.indexOf('#include <lights_fragment_begin>');
  assert.ok(known > 0 && changed > source.indexOf('material.clearcoatF90 = min(uCarGloss.y') && changed > known && changed < lit);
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
