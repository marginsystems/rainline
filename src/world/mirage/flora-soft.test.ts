import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOFT_CUT } from './finish.ts';
import { FLORA, LEAF_LIGHT, LEAF_WAY, speciesNames } from './flora.ts';
import { SOFT, softEdge, SOFT_GLSL, softOf } from './flora-soft.ts';

const TEXTS = Object.entries(SOFT_GLSL), { bough, card, flat, speckle, cover, through } = SOFT;
const between = (from: number, to: number, value: number): number => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };

test('the shader text of a soft crown is whole, writes decimals and sticks to the tree, never to the screen or the clock', () => {
  for (const [name, text] of TEXTS) {
    assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.\]])/g), null, name);
    assert.doesNotMatch(text, /undefined|NaN|uTime|gl_FragCoord|instanceMatrix/, name);
    for (const [open, close] of [['(', ')'], ['{', '}']] as const) assert.equal(text.split(open).length, text.split(close).length, name);
  }
});

test('trees and bushes are soft, and flowers, vines, agaves and dry tufts stay as they are', () => {
  for (const name of speciesNames()) {
    const { x, y, z, w } = softOf(name).value, { light } = FLORA.species[name];
    assert.equal(x > 0.5, light === 'needle' || light === 'bush', name);
    assert.ok(x >= 0 && x <= 1 && y >= 1 && z >= 0 && z < 1 && w > 0.75 && w <= 1, name);
  }
});

test('the night keeps its crowns: every change is multiplied with how much day it is', () => {
  assert.ok(SOFT_GLSL.held.startsWith('float softOn = uSoft.x * (1.0 - uTurn)'));
  for (const name of ['flat', 'cover', 'relief', 'bent', 'lump', 'tone', 'through'] as const) assert.ok(SOFT_GLSL[name].includes('softOn'), name);
  assert.ok(LEAF_WAY.includes(`mix(mix(0.5, 0.9, uCoatReach.w), ${SOFT_GLSL.card}, softOn)`));
});

test('single leaves melt into the crown over a long way and never at one distance', () => {
  for (const [near, far] of [card.at, flat.at, speckle.at, cover.at, bough.gone]) assert.ok(near > 0 && far > near * 2.5);
  assert.ok(card.own[1] < card.own[0] && card.own[0] < 0.6 && speckle.share[1] < speckle.share[0] && speckle.share[0] < 1 && flat.share[1] > flat.share[0]);
});

test('an edge thins out over several pixels, from nothing to a closed crown, and is no wider than the picture of the leaf allows', () => {
  for (const [below, above] of cover.below.map((width, i) => [width, cover.above[i] ?? 0] as const)) {
    assert.ok(below > 0 && below < 0.5 && above > 0 && above < 0.5);
    assert.deepEqual([softEdge(0.5 - below, below, above), softEdge(0.5 + above, below, above)].map((share) => +share.toFixed(6)), [0, 1]);
    for (let alpha = 0; alpha < 1; alpha += 0.05) assert.ok(softEdge(alpha + 0.05, below, above) >= softEdge(alpha, below, above));
  }
  assert.ok(cover.least ** 2 * (3 - 2 * cover.least) < 1 / 8, 'only what would not fill one of eight samples is dropped');
  assert.ok(SOFT_GLSL.cover.includes(`if (softCover <= ${cover.least}) discard;`) && SOFT_GLSL.cover.includes(`(softCover * 2.0 - 1.0) * ${SOFT_CUT.least}`), 'what is left is written into the narrowest cut there is, which hands it on as it is');
});

test('boughs are wider than a leaf, differ from tree to tree and leave the crown nearly as bright as it was', () => {
  for (const { boughs } of Object.values(SOFT.species)) for (const wave of bough.wave) assert.ok(Math.PI / (wave * boughs) > 0.4);
  const steps = 24, wave = (k: number): number => Math.sin((k + 0.5) / steps * Math.PI * 2);
  let sum = 0;
  for (let i = 0; i < steps; i++) for (let j = 0; j < steps; j++) for (let k = 0; k < steps; k++) sum += bough.tone[0] + (bough.tone[1] - bough.tone[0]) * between(-bough.reach, bough.reach, -wave(i) * wave(j) * wave(k));
  assert.ok(Math.abs(sum / steps ** 3 - 1) < 0.16, `${sum / steps ** 3}`);
  assert.ok(SOFT_GLSL.held.includes('vCoat.w'));
});

test('sunlight spreads inside a crown, so its shaded side is dim and warm and never black', () => {
  const lit = (faced: number): number => through.share * Math.exp(through.fall * (faced - 1));
  assert.ok(lit(-1) > lit(1) * 0.05 && lit(-1) < lit(1) * 0.5);
  const [red, green, blue] = SOFT.under;
  assert.ok(red > green && green > blue && blue > 0.35 && through.least > 0.2);
  for (const light of [LEAF_LIGHT.needle, LEAF_LIGHT.bush]) assert.ok(light.sun.every((part, i) => part < (LEAF_LIGHT.green.sun[i] ?? 0) * 0.7), 'what the hard shadows no longer switch on and off is given back by the scattered light');
});
