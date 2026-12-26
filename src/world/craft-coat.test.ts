import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { freshParts, type CraftParts } from '../../sim/mirage/craft.ts';
import { createBayUniforms } from './car-bay.ts';
import { BARE, coatFragment, coatVertex, type Dressing } from './car-coat.ts';
import { FACE_CODE } from './car-livery.ts';
import { CAR_LOOK } from './car-model.ts';
import { createPaintShop } from './car-paint.ts';
import { stradaWardrobe } from './car-wardrobe.ts';
import { CRAFT_COAT, craftDressing, createCraftLight, flashAt, lightCraft, slipped, wingMarks, wrapped, wrapPlace } from './craft-coat.ts';
import { CRAFT_PLACES } from './craft-pose.ts';

const PLANE: CraftParts = { wheels: 1, tail: 1, wings: 1, jet: 1, hull: 0 }, BOAT: CraftParts = { wheels: 1, tail: 1, wings: 0, jet: 1, hull: 1 }, { flash } = CRAFT_COAT;
const shop = createPaintShop(new THREE.Texture()), wardrobe = stradaWardrobe(shop.dressing, { value: 0 }, createBayUniforms(), CAR_LOOK), { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
const GLSL_WORDS = 'float bool vec2 vec3 uniform return if else ifdef endif USE_CLEARCOAT abs clamp cross dFdx dFdy dot floor fract length max min mix normalize smoothstep step p cell at far pixel'.split(' ');
const cutFor = (name: string): Dressing => {
  const plain = wardrobe.dressing(name);
  return wardrobe.suit(new THREE.MeshPhysicalMaterial({ name, clearcoat: 1, map: new THREE.Texture() }))?.cut(plain) ?? plain;
};
const lit = (parts: CraftParts, thrust: number, metres: number): number[] => {
  const light = createCraftLight();
  lightCraft(light, parts, thrust, metres);
  return light.uCraftLight.value.toArray();
};

test('the white lamps flash twice and stay dark for the rest of the way', () => {
  const step = 0.25, values = Array.from({ length: flash.metres * 3 / step }, (_, i) => flashAt(i * step));
  assert.ok(Math.max(...values) > 0.99 && Math.min(...values) === 0);
  assert.ok(values.filter((value) => value === 0).length > values.length * 0.7);
  for (const [i, value] of values.entries()) if (i > 0) assert.ok(Math.abs(value - (values[i - 1] ?? 0)) < 0.1, `at ${i * step} m`);
  assert.ok(Math.abs(flashAt(4) - flashAt(4 + flash.metres * 7)) < 1e-9);
});

test('a lamp only burns once its part is out, and the fire follows the thrust', () => {
  assert.deepEqual(lit(freshParts(), 1, flash.wide), [0, 0, 0]);
  const [fire = 0, wings = 0, strobe = 0] = lit(PLANE, 1, flash.wide);
  assert.ok(fire > 0.99 && wings === 1 && strobe > 0.99);
  assert.ok((lit(PLANE, 0.4, 0)[0] ?? 0) < fire && (lit(PLANE, 0, 0)[0] ?? 1) === 0);
  assert.equal(lit(BOAT, 0.3, 0)[0], 0);
  assert.deepEqual(lit({ ...PLANE, wings: 0.5, tail: 0.5, jet: 0.4 }, 1, flash.wide), [0, 0, 0]);
});

test('the fire sits where a rival wears its nozzle', () => {
  const [x, y, z] = CRAFT_PLACES.burner;
  assert.deepEqual(createCraftLight([0, 0.1, -0.24]).uCraftJet.value.toArray(), [x, y + 0.1, z - 0.24]);
});

test('paint, carbon and metal of the kit share one text', () => {
  const texts = ['Paint', 'Accent', 'Titanium'].map((name) => {
    const { uniforms: _, ...text } = craftDressing(cutFor(name), createCraftLight());
    return JSON.stringify(text);
  });
  assert.equal(new Set(texts.slice(1)).size, 1);
  assert.ok(texts.every((text) => text.includes('craftKind')));
});

test('the coat reads the place a part has now and gives the names back afterwards', () => {
  for (const name of ['Paint', 'Accent', 'Titanium']) {
    const dressing = craftDressing(cutFor(name), createCraftLight()), fragment = coatFragment(fragmentShader, dressing), vertex = coatVertex(vertexShader, dressing.vertex);
    for (const swapped of ['vRest', 'vRestNormal', 'vRestView']) {
      const from = fragment.indexOf(`#define ${swapped} `), to = fragment.indexOf(`#undef ${swapped}\n`);
      assert.ok(from > fragment.indexOf('float craftKind') && to > from, `${name} ${swapped}`);
      assert.equal(fragment.split(`#define ${swapped} `).length, 2, `${name} ${swapped}`);
    }
    assert.equal(vertex.split('varying vec4 vCraft;').length, 2, name);
    assert.equal(fragment.split('varying vec4 vCraft;').length, 2, name);
    assert.ok(vertex.indexOf('vCraft = aCraft;') > vertex.indexOf('#include <begin_vertex>'), name);
  }
});

test('only the paint of a full kit shows panel lines, rivets, soot and water, and the texts stay valid without them', () => {
  const paint = cutFor('Paint'), plain = craftDressing(paint, createCraftLight()), full = craftDressing(paint, createCraftLight(), true);
  assert.notEqual(plain.key, full.key);
  assert.ok(!plain.surface.includes('craftSeam') && !plain.declare.includes('craftNoise'));
  assert.ok(full.surface.includes('craftSeam') && full.surface.startsWith(plain.surface) && full.declare.startsWith(plain.declare));
  const text = coatFragment(fragmentShader, full);
  assert.ok(text.indexOf('craftMoveX = dFdx(vRest)') > 0 && text.indexOf('craftMoveX = dFdx(vRest)') < text.indexOf('craftX = craftMoveX') && text.indexOf('vec3 clearcoatNormal') < text.indexOf('clearcoatNormal = nonPerturbedNormal;\n#endif\n    float craftDim'));
  for (const [open, close] of [['{', '}'], ['(', ')']] as const) assert.equal(full.surface.split(open).length, full.surface.split(close).length, open);
});

test('the details of the paint use no name that only some paints bring along', () => {
  const plain = craftDressing(BARE, createCraftLight()), full = craftDressing(BARE, createCraftLight(), true), added = `${full.declare.slice(plain.declare.length)}\n${full.surface.slice(plain.surface.length)}`;
  const words = new Set([...added.matchAll(/(?<![.\w])[A-Za-z_]\w*/g)].map(([word]) => word)), foreign = [...words].filter((word) => !word.startsWith('craft') && !GLSL_WORDS.includes(word)).sort();
  assert.deepEqual(foreign, ['clearcoatNormal', 'coatShade', 'diffuseColor', 'nonPerturbedNormal', 'normal', 'roughnessFactor', 'uCraftJet', 'uCraftWear', 'vRest', 'vViewPosition']);
});

test('no panel line, rivet or bead is drawn thinner than a pixel', () => {
  const { surface, declare } = craftDressing(cutFor('Paint'), createCraftLight(), true), { line, rivet, wet } = CRAFT_COAT.skin;
  assert.ok(declare.includes(`min(${line.width} / max(pixel, 0.0001), 1.0)`));
  assert.ok(surface.includes(`craftPixel / ${rivet.radius}`) && surface.includes(`craftPixel / ${wet.bead.size}`));
  assert.ok(rivet.seen[1] * rivet.radius < rivet.radius * 2 && 0.55 * wet.bead.size < wet.bead.size);
});

test('soot comes with the jet and water with the hull', () => {
  const worn = (parts: CraftParts): number[] => {
    const light = createCraftLight();
    lightCraft(light, parts, 0.5, 0);
    return light.uCraftWear.value.toArray();
  };
  assert.deepEqual(worn(freshParts()), [0, 0]);
  assert.deepEqual(worn(PLANE), [0, 1]);
  assert.deepEqual(worn(BOAT), [1, 1]);
});

test('the taut fender starts as the body looks and only its light is changed', () => {
  const text = coatVertex(vertexShader, craftDressing(cutFor('Paint'), createCraftLight()).vertex), from = text.indexOf('float craftTaut'), taut = text.slice(from, text.indexOf('} else if', from));
  assert.ok(from > text.indexOf('#include <begin_vertex>') && from > text.indexOf('#include <defaultnormal_vertex>'));
  assert.ok(taut.includes('normalize(mix(aCraft.xyz, normal.xyz, craftTaut))') && taut.includes('vNormal = normalize(normalMatrix * vRestNormal);'));
  assert.ok(taut.includes('craftSlip = craftTaut *') && !taut.includes('transformed'));
  const moved = slipped(text);
  assert.ok(moved.indexOf('gl_Position.z = craftSlid.z') > moved.indexOf('#include <project_vertex>') && moved.indexOf('gl_Position.z = craftSlid.z') < moved.indexOf('#include <worldpos_vertex>'));
  assert.throws(() => slipped('void main() {}'));
});

test('how open an opening is never reaches the place the eye is measured from', () => {
  const text = coatVertex(vertexShader, craftDressing(cutFor('Accent'), createCraftLight()).vertex);
  assert.ok(text.includes('modelMatrix * vec4((boneMatX * vec4(position, 1.0)).xyz, 1.0)') && !text.includes('modelMatrix * boneMatX'));
});

test('the wrap of the paint lies on the wing where the wing lies on the paint', () => {
  const paint = cutFor('Paint'), { surface } = craftDressing(paint, createCraftLight());
  assert.ok(wrapped(paint) && !surface.includes('wrapAt(vRest,') && surface.includes('wrapAt(vCraft.xyz,'));
  assert.deepEqual(wrapPlace('Bow', 0.1, 0.2, 0.3), [0.1, 0.2, 0.3]);
  for (const name of ['WingInnerL', 'WingOuterR', 'FinL', 'RudderR', 'CanardL', 'SponsonNoseR', 'WingletL']) {
    const [x, y, z] = wrapPlace(name, 1.4, 0.4, -0.2);
    assert.ok(x === 1 && y > 0 && y < 1.4 && Math.abs(z) < 2.4, `${name} ${x} ${y} ${z}`);
    assert.deepEqual(wrapPlace(name, -1.4, 0.4, -0.2), [x, y, z], name);
  }
});

test('a race livery writes its name on the left wing and its number on the right one', () => {
  const paint = shop.dressing, wings = wingMarks(paint), car = paint.uniforms;
  assert.ok(wings);
  shop.spray({ colour: 0xff5500, metalness: 0.2, roughness: 0.3, livery: 'faultline' });
  wings.follow();
  const own = car['uMarks']?.value as number, { uMarks, uMarkAt, uMarkKind, uMarkCell } = wings.uniforms;
  assert.equal(uMarks.value, own + CRAFT_COAT.marks.length);
  for (const [i, { at: [x, z] }] of CRAFT_COAT.marks.entries()) {
    const place = uMarkAt.value[own + i];
    assert.ok(place && Math.abs(place.x - x) < 1e-9 && Math.abs(place.y - z - CRAFT_COAT.aside[2]) < 1e-9);
    assert.equal(uMarkKind.value[own + i]?.x, FACE_CODE.deck);
  }
  assert.ok(!uMarkCell.value[own]?.equals(uMarkCell.value[own + 1] ?? new THREE.Vector4()));
  assert.equal(uMarkAt.value[0]?.equals((car['uMarkAt']?.value as THREE.Vector4[])[0] ?? new THREE.Vector4()), true);
  shop.spray({ colour: 0xff5500, metalness: 0.2, roughness: 0.3 });
  wings.follow();
  assert.equal(uMarks.value, 0);
});
