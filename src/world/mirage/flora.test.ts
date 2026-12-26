import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { FLORA, LEAF_BODY, LEAF_LIGHT, LEAF_SHEEN, LEAF_WAY, leafRound, loadFlora, speciesNames } from './flora.ts';
import type { Kit } from './kit.ts';
import { DUSK } from './sky.ts';

const SOURCE = readFileSync(new URL('./flora.ts', import.meta.url), 'utf8');

test('foliage textures start while the plant shapes are pending and shared sheets load once', async () => {
  let finish = (_kit: Kit): void => undefined;
  const pending = new Promise<Kit>((resolve) => { finish = resolve; }), files: string[] = [];
  const ready = loadFlora(() => pending, async (file) => {
    files.push(file);
    return new THREE.Texture();
  });
  assert.ok(files.includes('mirage/flora/leaf-colour.webp'));
  assert.ok(files.includes('mirage/scans/straw-leaf-normal.webp'));
  assert.equal(files.length, new Set(files).size);
  finish(new Map());
  const { kits, sheets } = await ready;
  assert.equal(kits.size, speciesNames().length);
  assert.ok(sheets.has('olive-leaf'));
  assert.equal(sheets.get('olive-leaf'), sheets.get('vine-leaf'));
});

test('a leaf smaller than a pixel cannot flash, because what its corners send is held between 0 and 1', () => {
  assert.ok(SOURCE.includes('vec3 leafSent = clamp(vLeaf.xyz, 0.0, 1.0);'));
  assert.deepEqual(SOURCE.match(/vLeaf\.[xyz]+/g), ['vLeaf.xyz']);
  assert.ok(SOURCE.includes('* leafSent.z * leafSent.y;'));
});

test('dry tufts beside the road stay straw brown in full sun instead of burning out to cream', () => {
  for (const name of ['grass', 'rooibos', 'straw'] as const) assert.equal(FLORA.species[name].light, 'dry');
  const { sun, cap } = LEAF_LIGHT.dry;
  assert.ok(Math.max(...sun) < 0.85 && cap[0] < cap[1] && cap[1] < 0.35);
});

test('leaves stay green in every light: they mirror little of the sun, the sky, the moon and the lamps', () => {
  for (const share of [...LEAF_SHEEN.sun, ...LEAF_SHEEN.sky]) assert.ok(share > 0 && share < 0.3, 'crowns with a full shine look covered in snow at night');
  for (const line of ["reflectedLight.directSpecular *= mix(${LEAF_SHEEN.sun.map(glslNumber).join(', ')}, uTurn);", "radiance *= mix(${LEAF_SHEEN.sky.map(glslNumber).join(', ')}, uTurn);"]) assert.ok(SOURCE.includes(line), line);
});

test('a leaf is lit the same from both sides, because its crown is one body and not a pile of cards', () => {
  assert.ok(LEAF_WAY.includes('vec3 leafOut = normalize(vNormal)') && LEAF_WAY.includes('nonPerturbedNormal = leafOut;'));
  assert.ok(!LEAF_WAY.includes('gl_FrontFacing') && !LEAF_WAY.includes('faceDirection'));
  assert.ok(LEAF_WAY.includes(`max(length(leafLean), ${LEAF_BODY.least})`), 'a normal of no length would paint a black square');
  assert.ok(LEAF_BODY.relief[0] < LEAF_BODY.relief[1] && LEAF_BODY.relief[1] < 1 && LEAF_BODY.wrap > 0 && LEAF_BODY.wrap < 0.6);
});

test('every leaf card catches the light in its own way, so a cushion of leaves is speckled and not a smooth ball', () => {
  const { card, wrap } = LEAF_BODY;
  assert.ok(card.tree > 0.7 && card.tree < 1 && card.bush < card.tree && card.gives < 1, 'the crown keeps some of its own roundness');
  assert.ok(LEAF_WAY.includes('cross(dFdx(vViewPosition), dFdy(vViewPosition))') && LEAF_WAY.includes('clamp(dot(leafFace, leafOut) * 2.5, -1.0, 1.0)'), 'a card seen from behind shades like its front, with no hard line where it turns');
  assert.ok(LEAF_WAY.includes('(1.0 - smoothstep(max(uCoatReach.x, 45.0), max(uCoatReach.y, 150.0), length(vViewPosition)))'), 'far away the cards are too small to be seen one by one');
  assert.ok(wrap < 0.3);
});

test('bark is brown in the shade and in the evening sun, and less orange in that sun than the bare scan would be', () => {
  const scan = [0.17, 0.121, 0.078], sun = new THREE.Color(DUSK.sunColour).toArray(), times = (colour: readonly number[], by: readonly number[]): number[] => colour.map((part, i) => part * (by[i] ?? 1)), orange = ([red = 0, , blue = 1]: readonly number[]): number => red / blue;
  for (const name of ['umbrella', 'olive'] as const) {
    const shade = times(scan, FLORA.species[name].bark), lit = times(times(shade, LEAF_LIGHT.wood.sun), sun);
    for (const [red = 0, green = 0, blue = 0] of [shade, lit]) assert.ok(red > green * 1.2 && green > blue * 1.2, name);
    assert.ok(orange(lit) * 1.4 < orange(times(scan, sun)), name);
  }
});

test('dry tufts are no round crown: they keep the light of single blades, every green plant is lit as one body', () => {
  assert.ok(LEAF_WAY.startsWith('if (uLeafRound > 0.5) {') && LEAF_WAY.trimEnd().endsWith('}'));
  for (const name of speciesNames()) assert.equal(leafRound(name).value, FLORA.species[name].light === 'dry' ? 0 : 1, name);
});

test('the sun shines through a crown that stands between it and the eye, most at its rim', () => {
  const { spread, against } = LEAF_BODY, through = (faced: number, towards: number, rim: number): number => spread.share * Math.exp(spread.fall * (faced - 1)) + against.share * towards ** 2 * (1 + against.rim * rim);
  assert.ok(through(-0.5, 1, 1) > through(-0.5, 1, 0) * 1.8, 'the rim is brighter than the middle');
  assert.ok(through(-0.5, 1, 0) > through(-0.5, 0, 0) * 3, 'against the sun it glows');
  assert.ok(through(1, 0, 0) > through(-1, 0, 0) * 5, 'the far side of a crown stays dark');
  assert.ok(SOURCE.includes('dot(-leafEye, directionalLights[0].direction)'));
});

test('the sun shines through a leaf as strongly as it reaches that leaf, not as it reaches the car, so no hill pulses while the car drives through the shade of a cloud', () => {
  assert.ok(SOURCE.includes('mix(1.0, cloudSun(vMirage, uDayWay) / uCloud.x, uCloud.y)'));
  assert.ok(SOURCE.includes('directionalLights[0].color * leafCloud * leafBack'));
});
