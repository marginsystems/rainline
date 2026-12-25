import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createWrapUniforms, FACET, facetFrame, LIVERIES, LIVERY_IDS, loadWrap, NEVER, WRAP, wrapGlsl, type Ink } from './car-livery.ts';

const PLAIN: Ink = { colour: 0x336699, metalness: 0.4, roughness: 0.3, tone: 0 };
const EVEN = 0.08;
const PURPLE = { from: 0.7, to: 0.92, strong: 0.35 } as const;

test('every wrap fits the shader slots and only uses inks it carries', () => {
  for (const id of LIVERY_IDS) {
    const { inks, layers, marks } = LIVERIES[id];
    assert.equal(inks.length, WRAP.inks, id);
    assert.ok(layers.length > 0 && layers.length <= WRAP.layers, id);
    assert.ok(marks.length > 0 && marks.length <= WRAP.marks, id);
    for (const { ink } of [...layers, ...marks]) assert.ok(Number.isInteger(ink) && ink >= 0 && ink < WRAP.inks, id);
  }
});

test('every wrap carries the wordmark on the rear and the number on the side', () => {
  for (const id of LIVERY_IDS) {
    const { marks } = LIVERIES[id];
    assert.ok(marks.some(({ mark, face }) => mark === 'wordmark' && face === 'rear'), id);
    assert.ok(marks.some(({ mark, face }) => mark === 'number' && face === 'side'), id);
  }
});

test('no wrap uses a purple ink', () => {
  for (const id of LIVERY_IDS) for (const { colour } of LIVERIES[id].inks) {
    const { h, s, l } = new THREE.Color(colour).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
    assert.equal(h > PURPLE.from && h < PURPLE.to && s > PURPLE.strong && l > 0.1, false, id + ' ' + colour.toString(16));
  }
});

test('a wrap is one even coat: no shard is so much lighter than its neighbour that a panel looks dented', () => {
  for (const id of LIVERY_IDS) for (const { tone, colour } of LIVERIES[id].inks) assert.ok(tone >= 0 && tone <= EVEN, `${id} ${colour.toString(16)}: ${tone}`);
});

test('the facet planes span space so each shard has one centre', () => {
  const { rows, back } = facetFrame();
  assert.ok(Math.abs(rows.determinant()) > 0.1);
  rows.clone().multiply(back).elements.forEach((value, index) => assert.ok(Math.abs(value - (index % 4 === 0 ? 1 : 0)) < 1e-6));
  assert.ok(FACET.jitter < 1);
});

test('loading a wrap and then a plain paint leaves nothing of the wrap behind', () => {
  const uniforms = createWrapUniforms(), livery = LIVERIES.faultline;
  loadWrap(uniforms, livery, PLAIN);
  assert.equal(uniforms.uWrapLayers.value, livery.layers.length);
  assert.equal(uniforms.uWrapGrain.value, livery.grain);
  loadWrap(uniforms, null, PLAIN);
  const colour = new THREE.Color(PLAIN.colour);
  assert.equal(uniforms.uWrapLayers.value, 0);
  for (const ink of uniforms.uInk.value) assert.deepEqual(ink.toArray(), [colour.r, colour.g, colour.b, 0]);
  for (const cut of uniforms.uCutFrom.value) assert.deepEqual(cut.toArray(), [...NEVER]);
});

test('the wrap shader declares a slot for every ink and layer', () => {
  const source = wrapGlsl();
  assert.match(source, new RegExp(`uInk\\[${WRAP.inks}\\]`));
  assert.match(source, new RegExp(`uCut\\[${WRAP.layers}\\]`));
});

test('the four points of a wrap pixel are read one after another, because a loop rounds the dice of the shards differently and deals other colours', () => {
  const [, blend = ''] = wrapGlsl().split('void wrapAt(');
  assert.equal(blend.match(/wrapTap\(p [+-] across \* 0\.\d+ [+-] down \* 0\.\d+, colour, sheen\);/g)?.length, 4);
  assert.doesNotMatch(blend, /\bfor\b/);
});
